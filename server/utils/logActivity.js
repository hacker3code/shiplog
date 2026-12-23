const Activity = require('../models/Activity');
module.exports = (entry) => Activity.create({ ...entry, performedBy: 'Demo User' });
