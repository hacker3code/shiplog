function notFound(req, res) { res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` }); }
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (process.env.NODE_ENV !== 'test' && (err.statusCode || err.status || 500) >= 500) console.error(err);
  if (err.name === 'ValidationError' || err.name === 'CastError') return res.status(400).json({ success: false, message: err.name === 'CastError' ? 'Invalid resource ID' : 'Validation failed', errors: err.name === 'ValidationError' ? Object.values(err.errors).map((e) => e.message) : undefined });
  if (err.code === 11000) return res.status(409).json({ success: false, message: 'A record with this value already exists' });
  const statusCode = err.statusCode || err.status || 500;
  res.status(statusCode).json({ success: false, message: statusCode < 500 ? err.message : 'Internal server error' });
}
module.exports = { notFound, errorHandler };
