const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../server');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const dbTest = process.env.MONGODB_TEST_URI ? test : test.skip;
const hasTestDatabase = Boolean(process.env.MONGODB_TEST_URI);

let serviceId;
let deploymentId;
let incidentId;

beforeAll(async () => {
  if (hasTestDatabase) {
    await mongoose.connect(process.env.MONGODB_TEST_URI);
    if (!mongoose.connection.name.toLowerCase().includes('test')) {
      throw new Error('MONGODB_TEST_URI must use a database name containing "test"; this suite drops that database.');
    }
    await mongoose.connection.dropDatabase();
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

describe('Shiplog API workflows', () => {
  test('reports API readiness when MongoDB is not configured', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.body).toMatchObject({ success: true, message: 'Shiplog API is running' });
    expect(response.body.database).toBe(hasTestDatabase ? 'connected' : 'disconnected');
  });

  test('validates request bodies before writing', async () => {
    const response = await request(app).post('/api/services').send({ name: '  ' }).expect(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'name' })]));
    await request(app).get('/api/services?page=0').expect(400);
    await request(app).patch('/api/services/not-a-mongodb-id').send({ status: 'down' }).expect(400);
  });

  dbTest('creates, lists, updates and deletes services', async () => {
    const created = await request(app).post('/api/services').send({ name: 'Gateway API', environment: 'production', repository: 'acme/gateway' }).expect(201);
    serviceId = created.body.data._id;
    expect(created.body.data.name).toBe('Gateway API');
    expect((await request(app).get('/api/services?search=Gateway').expect(200)).body.data).toHaveLength(1);
    const page = await request(app).get('/api/services?page=1&limit=1').expect(200);
    expect(page.body.pagination).toMatchObject({ page: 1, limit: 1, total: 1, pages: 1 });

    const updated = await request(app).patch(`/api/services/${serviceId}`).send({ status: 'degraded' }).expect(200);
    expect(updated.body.data.status).toBe('degraded');
    await request(app).delete(`/api/services/${serviceId}`).expect(200);
    expect((await request(app).get('/api/services').expect(200)).body.data).toHaveLength(0);

    const restored = await request(app).post('/api/services').send({ name: 'Gateway API', environment: 'production' }).expect(201);
    serviceId = restored.body.data._id;
  }, 30000);

  dbTest('records a deployment and related incidents, finds similar history, and resolves it', async () => {
    await request(app).post('/api/deployments').send({ service: serviceId, version: 'v2.3.9', environment: 'production', status: 'success' }).expect(201);
    const deployment = await request(app).post('/api/deployments').send({ service: serviceId, version: 'v2.4.0', environment: 'production', status: 'failed', failureReason: 'Health check timed out' }).expect(201);
    deploymentId = deployment.body.data._id;
    expect(deployment.body.data.service).toMatchObject({ _id: serviceId, name: 'Gateway API' });
    const disposableDeployment = await request(app).post('/api/deployments').send({ service: serviceId, version: 'v2.4.1-rc', environment: 'staging', status: 'pending' }).expect(201);
    const updatedDeployment = await request(app).patch(`/api/deployments/${disposableDeployment.body.data._id}`).send({ commitHash: 'testabc' }).expect(200);
    expect(updatedDeployment.body.data.commitHash).toBe('testabc');
    await request(app).delete(`/api/deployments/${disposableDeployment.body.data._id}`).expect(200);

    const incident = await request(app).post('/api/incidents').send({ title: 'Elevated 5xx errors', description: 'Requests are failing after release.', service: serviceId, deployment: deploymentId, severity: 'high', errorCategory: 'application' }).expect(201);
    incidentId = incident.body.data._id;
    await request(app).post('/api/incidents').send({ title: 'Previous API errors', description: 'Resolved after a rollback.', service: serviceId, severity: 'medium', status: 'resolved', errorCategory: 'application', resolution: 'Rolled back to the previous version.' }).expect(201);

    const similar = await request(app).get(`/api/incidents/${incidentId}/similar`).expect(200);
    expect(similar.body.data).toHaveLength(1);
    expect(similar.body.data[0].title).toBe('Previous API errors');

    const disposable = await request(app).post('/api/incidents').send({ title: 'Disposable record', description: 'Used to verify incident deletion.', service: serviceId, errorCategory: 'other' }).expect(201);
    await request(app).delete(`/api/incidents/${disposable.body.data._id}`).expect(200);

    const persisted = await Incident.findById(incidentId);
    expect(persisted).toBeTruthy();
    expect(String(persisted.service)).toBe(serviceId);

    const resolved = await request(app).patch(`/api/incidents/${incidentId}`).send({ status: 'resolved', resolution: 'Reverted the release and verified health checks.', deployment: null }).expect(200);
    expect(resolved.body.data.resolvedAt).toBeTruthy();
    expect(resolved.body.data.resolution).toMatch(/Reverted/);
  }, 30000);

  dbTest('returns overview metrics and records activity for successful mutations', async () => {
    const overview = await request(app).get('/api/overview').expect(200);
    expect(overview.body.data.metrics).toMatchObject({ serviceCount: 1, incidentsOpen: 0 });
    expect(overview.body.data.riskAssessments[0]).toMatchObject({ recentFailures: 1, score: 15, level: 'low' });
    expect(overview.body.data.rollbackRecommendations[0]).toMatchObject({ version: 'v2.3.9', environment: 'production' });
    const activities = await request(app).get('/api/activities').expect(200);
    expect(activities.body.data.length).toBeGreaterThanOrEqual(5);
  });

  dbTest('returns consistent not-found responses for missing records', async () => {
    await request(app).patch('/api/services/507f1f77bcf86cd799439011').send({ status: 'down' }).expect(404);
    await request(app).delete('/api/incidents/507f1f77bcf86cd799439011').expect(404);
    await request(app).get('/api/services/not-a-mongodb-id').expect(400);
    await request(app).get('/api/unknown').expect(404);
  });

  dbTest('keeps saved records after reconnecting to MongoDB', async () => {
    const before = await Service.findById(serviceId).lean();
    expect(before).toBeTruthy();
    await mongoose.disconnect();
    await mongoose.connect(process.env.MONGODB_TEST_URI);
    const after = await Service.findById(serviceId).lean();
    expect(after).toMatchObject({ name: 'Gateway API', environment: 'production' });
  });
});
