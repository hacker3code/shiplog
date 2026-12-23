const mongoose = require('mongoose');
const activitySchema = new mongoose.Schema({
  action: { type: String, required: true }, entityType: { type: String, enum: ['service', 'deployment', 'incident'], required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true }, description: { type: String, required: true, maxlength: 500 }, performedBy: { type: String, default: 'Demo User' }
}, { timestamps: true });
activitySchema.index({ createdAt: -1 });
module.exports = mongoose.model('Activity', activitySchema);
