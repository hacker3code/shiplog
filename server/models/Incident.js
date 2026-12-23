const mongoose = require('mongoose');
const incidentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 150 }, description: { type: String, required: true, trim: true, maxlength: 2000 },
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true }, deployment: { type: mongoose.Schema.Types.ObjectId, ref: 'Deployment', default: null },
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' }, status: { type: String, enum: ['open', 'investigating', 'resolved'], default: 'open' },
  errorCategory: { type: String, enum: ['database', 'network', 'configuration', 'application', 'other'], default: 'other' },
  resolution: { type: String, default: '', maxlength: 2000 }, resolvedAt: { type: Date, default: null }, reportedBy: { type: String, default: 'Demo User' }
}, { timestamps: true });
incidentSchema.index({ service: 1, errorCategory: 1, status: 1 });
module.exports = mongoose.model('Incident', incidentSchema);
