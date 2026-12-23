const mongoose = require('mongoose');
const deploymentSchema = new mongoose.Schema({
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true, index: true },
  version: { type: String, required: true, trim: true }, commitHash: { type: String, default: '', trim: true },
  environment: { type: String, enum: ['development', 'staging', 'production'], required: true },
  status: { type: String, enum: ['pending', 'success', 'failed', 'rolled_back'], default: 'pending', index: true },
  failureReason: { type: String, default: '', trim: true, maxlength: 1000 }, deployedAt: { type: Date, default: Date.now }, deployedBy: { type: String, default: 'Demo User' }
}, { timestamps: true });
deploymentSchema.index({ service: 1, environment: 1, createdAt: -1 });
deploymentSchema.index({ service: 1, environment: 1, deployedAt: -1 });
module.exports = mongoose.model('Deployment', deploymentSchema);
