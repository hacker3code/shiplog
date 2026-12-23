const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { rateLimit } = require('express-rate-limit');
const connectDB = require('./config/database');
const api = require('./routes/api');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const app = express();
app.use(helmet());
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin is not allowed by Shiplog CORS configuration'));
} }));
app.use(express.json({ limit: '20kb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('tiny'));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 200 }));
app.use('/api', api);
app.use(notFound);
app.use(errorHandler);
async function startServer() { await connectDB(); const port = process.env.PORT || 5000; app.listen(port, () => console.log(`Shiplog API listening on ${port}`)); }
if (require.main === module) startServer().catch((error) => { console.error(`Startup failed: ${error.message}`); process.exit(1); });
module.exports = app;
