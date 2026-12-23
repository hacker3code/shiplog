const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const Service = require('../models/Service');
const Deployment = require('../models/Deployment');
const Incident = require('../models/Incident');
const Activity = require('../models/Activity');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const logActivity = require('../utils/logActivity');

const router = express.Router();
const objectId = z.string().regex(/^[\da-f]{24}$/i, 'Must be a valid MongoDB ID');
const environment = z.enum(['development', 'staging', 'production']);
const serviceInput = z.object({
  name: z.string().trim().min(1).max(100), description: z.string().trim().max(500).optional(),
  environment: environment.optional(), status: z.enum(['operational', 'degraded', 'down']).optional(), repository: z.string().trim().max(250).optional(),
});
const deploymentInput = z.object({
  service: objectId, version: z.string().trim().min(1).max(80), commitHash: z.string().trim().max(100).optional(), environment,
  status: z.enum(['pending', 'success', 'failed', 'rolled_back']).optional(), failureReason: z.string().trim().max(1000).optional(),
  deployedAt: z.coerce.date().optional(), deployedBy: z.string().trim().max(100).optional(),
});
const incidentInput = z.object({
  title: z.string().trim().min(1).max(150), description: z.string().trim().min(1).max(2000), service: objectId,
  deployment: objectId.nullable().optional(), severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  status: z.enum(['open', 'investigating', 'resolved']).optional(), errorCategory: z.enum(['database', 'network', 'configuration', 'application', 'other']).optional(),
  resolution: z.string().trim().max(2000).optional(), reportedBy: z.string().trim().max(100).optional(),
});
const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(150).optional(), status: z.enum(['operational', 'degraded', 'down', 'pending', 'success', 'failed', 'rolled_back', 'open', 'investigating', 'resolved']).optional(), environment: environment.optional(),
  service: objectId.optional(), severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  errorCategory: z.enum(['database', 'network', 'configuration', 'application', 'other']).optional(),
});
const daysQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });
const configs = {
  services: { model: Service, schema: serviceInput, populate: '', type: 'service', sort: { createdAt: -1 }, search: ['name', 'description', 'repository'] },
  deployments: { model: Deployment, schema: deploymentInput, populate: 'service', type: 'deployment', sort: { deployedAt: -1 }, search: ['version', 'commitHash', 'failureReason'] },
  incidents: { model: Incident, schema: incidentInput, populate: 'service deployment', type: 'incident', sort: { createdAt: -1 }, search: ['title', 'description', 'resolution'] },
};

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const populate = (query, fields) => fields ? query.populate(fields) : query;
const getById = async (model, id, fields = '') => {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid resource ID');
  const doc = await populate(model.findById(id), fields);
  if (!doc) throw httpError(404, 'Record not found');
  return doc;
};
const ensureRefs = async ({ service, deployment }) => {
  if (service && !await Service.exists({ _id: service })) throw httpError(404, 'Service not found');
  if (deployment) {
    const deploymentRecord = await Deployment.findById(deployment).select('service');
    if (!deploymentRecord) throw httpError(404, 'Deployment not found');
    if (service && String(deploymentRecord.service) !== String(service)) throw httpError(400, 'Incident deployment must belong to the selected service');
  }
};
const entityName = (type) => type[0].toUpperCase() + type.slice(1);

router.get('/health', (req, res) => res.json({
  success: true,
  message: 'Shiplog API is running',
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
}));

function registerResource(resource, config) {
  const base = `/${resource}`;

  router.get(base, validate(listQuery, 'query'), asyncHandler(async (req, res) => {
    const { page, limit, search, ...filters } = req.validatedQuery;
    const query = { ...filters };
    if (search) query.$or = config.search.map((field) => ({ [field]: { $regex: escapeRegex(search), $options: 'i' } }));
    const [data, total] = await Promise.all([
      populate(config.model.find(query).sort(config.sort).skip((page - 1) * limit).limit(limit), config.populate),
      config.model.countDocuments(query),
    ]);
    res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  }));

  router.post(base, validate(config.schema), asyncHandler(async (req, res) => {
    if (config.type !== 'service') await ensureRefs(req.body);
    const payload = config.type === 'incident' && req.body.status === 'resolved' ? { ...req.body, resolvedAt: new Date() } : req.body;
    const doc = await config.model.create(payload);
    await logActivity({ action: 'created', entityType: config.type, entityId: doc._id, description: `${entityName(config.type)} ${doc.name || doc.version || doc.title} created` });
    res.status(201).json({ success: true, data: await populate(config.model.findById(doc._id), config.populate) });
  }));

  router.get(`${base}/:id`, asyncHandler(async (req, res) => {
    res.json({ success: true, data: await getById(config.model, req.params.id, config.populate) });
  }));

  router.patch(`${base}/:id`, validate(config.schema.partial()), asyncHandler(async (req, res) => {
    if (Object.keys(req.body).length === 0) throw httpError(400, 'At least one field is required');
    const existing = await getById(config.model, req.params.id);
    if (config.type !== 'service') await ensureRefs({
      service: req.body.service || existing.service?._id || existing.service,
      deployment: Object.hasOwn(req.body, 'deployment') ? req.body.deployment : existing.deployment?._id || existing.deployment,
    });
    const update = { ...req.body };
    if (config.type === 'incident') {
      if (update.status === 'resolved') update.resolvedAt = new Date();
      else if (update.status) update.resolvedAt = null;
    }
    const doc = await config.model.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after', runValidators: true }).populate(config.populate);
    await logActivity({ action: 'updated', entityType: config.type, entityId: doc._id, description: `${entityName(config.type)} ${doc.name || doc.version || doc.title} updated` });
    res.json({ success: true, data: doc });
  }));

  router.delete(`${base}/:id`, asyncHandler(async (req, res) => {
    const doc = await getById(config.model, req.params.id);
    if (config.type === 'service') {
      const [hasDeployments, hasIncidents] = await Promise.all([Deployment.exists({ service: doc._id }), Incident.exists({ service: doc._id })]);
      if (hasDeployments || hasIncidents) throw httpError(409, 'Cannot delete a service with deployment or incident history');
    }
    await config.model.findByIdAndDelete(doc._id);
    await logActivity({ action: 'deleted', entityType: config.type, entityId: doc._id, description: `${entityName(config.type)} ${doc.name || doc.version || doc.title} deleted` });
    res.json({ success: true, data: doc });
  }));
}

for (const [resource, config] of Object.entries(configs)) registerResource(resource, config);

router.get('/incidents/:id/similar', asyncHandler(async (req, res) => {
  const incident = await getById(Incident, req.params.id);
  const data = await Incident.find({
    _id: { $ne: incident._id }, service: incident.service, errorCategory: incident.errorCategory,
  }).populate('service', 'name').populate('deployment', 'version').sort({ createdAt: -1 }).limit(10);
  res.json({ success: true, data });
}));

router.get('/activities', validate(listQuery, 'query'), asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const [data, total] = await Promise.all([
    Activity.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Activity.countDocuments(),
  ]);
  res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

router.get(['/overview', '/dashboard/analytics'], validate(daysQuery, 'query'), asyncHandler(async (req, res) => {
  const now = new Date();
  const from = new Date(now.getTime() - req.validatedQuery.days * 86400000);
  const recentFailureFrom = new Date(now.getTime() - 7 * 86400000);
  const [services, recentDeployments, failedDeployments, unresolvedIncidents, activities, allSuccessful] = await Promise.all([
    Service.find().sort({ name: 1 }),
    Deployment.find({ deployedAt: { $gte: from } }).populate('service', 'name').sort({ deployedAt: -1 }),
    Deployment.find({ status: 'failed', deployedAt: { $gte: recentFailureFrom } }).select('service'),
    Incident.find({ status: { $ne: 'resolved' } }).populate('service', 'name'),
    Activity.find().sort({ createdAt: -1 }).limit(8),
    Deployment.find({ status: 'success' }).populate('service', 'name').sort({ deployedAt: -1 }).select('service version environment deployedAt deployedBy'),
  ]);

  const failureCounts = new Map();
  const unresolvedByService = new Map();
  for (const deployment of failedDeployments) failureCounts.set(String(deployment.service), (failureCounts.get(String(deployment.service)) || 0) + 1);
  for (const incident of unresolvedIncidents) {
    const key = String(incident.service?._id || incident.service);
    unresolvedByService.set(key, [...(unresolvedByService.get(key) || []), incident]);
  }
  const riskAssessments = services.map((service) => {
    const failures = failureCounts.get(String(service._id)) || 0;
    const incidents = unresolvedByService.get(String(service._id)) || [];
    const failurePoints = Math.min(failures * 15, 45);
    const incidentPoints = Math.min(incidents.reduce((sum, incident) => sum + ({ low: 5, medium: 10, high: 20, critical: 25 }[incident.severity] || 10), 0), 50);
    const score = Math.min(failurePoints + incidentPoints, 95);
    const reasons = [];
    if (failures) reasons.push(`${failures} failed deployment${failures === 1 ? '' : 's'} in the last 7 days (+${failurePoints})`);
    if (incidents.length) reasons.push(`${incidents.length} unresolved incident${incidents.length === 1 ? '' : 's'} by severity (+${incidentPoints})`);
    if (!reasons.length) reasons.push('No recent failed deployments or unresolved incidents');
    return { service: { _id: service._id, name: service.name }, score, level: score >= 75 ? 'critical' : score >= 50 ? 'high' : score >= 25 ? 'moderate' : 'low', recentFailures: failures, unresolvedIncidents: incidents.length, reasons };
  });

  const rollbackMap = new Map();
  for (const deployment of allSuccessful) {
    const key = `${deployment.service?._id || deployment.service}:${deployment.environment}`;
    if (!rollbackMap.has(key)) rollbackMap.set(key, deployment);
  }
  const rollbackRecommendations = [...rollbackMap.values()];
  const total = recentDeployments.length;
  const successes = recentDeployments.filter((item) => item.status === 'success').length;
  const failures = recentDeployments.filter((item) => item.status === 'failed').length;
  const finished = recentDeployments.filter((item) => ['success', 'failed', 'rolled_back'].includes(item.status)).length;
  const history = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() - (6 - index));
    const dayStart = new Date(date); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
    const items = recentDeployments.filter((deployment) => new Date(deployment.deployedAt) >= dayStart && new Date(deployment.deployedAt) < dayEnd);
    return { label: dayStart.toLocaleDateString('en', { weekday: 'short' }), success: items.filter((item) => item.status === 'success').length, failed: items.filter((item) => item.status === 'failed').length };
  });

  res.json({ success: true, data: {
    metrics: { serviceCount: services.length, deployments: total, finishedDeployments: finished, successful: successes, failureRate: finished ? Math.round(failures / finished * 100) : 0, incidentsOpen: unresolvedIncidents.length },
    services, deployments: recentDeployments.slice(0, 8), incidents: unresolvedIncidents.slice(0, 8), activities, history,
    riskAssessments, rollbackRecommendations, riskRules: { failureWindowDays: 7, failurePointsEach: 15, maxFailurePoints: 45, severityPoints: { low: 5, medium: 10, high: 20, critical: 25 }, maxIncidentPoints: 50, maxScore: 95 },
  } });
}));

module.exports = router;
