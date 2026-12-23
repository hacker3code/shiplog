const mongoose = require('mongoose');
const serviceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: '', trim: true, maxlength: 500 },
  environment: { type: String, enum: ['development', 'staging', 'production'], default: 'production' },
  status: { type: String, enum: ['operational', 'degraded', 'down'], default: 'operational' },
  repository: { type: String, default: '', trim: true }
}, { timestamps: true });
serviceSchema.index({ name: 1 }, { unique: true });
module.exports = mongoose.model('Service', serviceSchema);
