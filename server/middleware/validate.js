module.exports = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) return res.status(400).json({ success: false, message: 'Invalid request data', errors: result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })) });
  if (source === 'query') req.validatedQuery = result.data;
  else req[source] = result.data;
  next();
};
