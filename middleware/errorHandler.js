const AppError = require('../utils/AppError');

// 404 for any route that does not exist (placed after all routes)
const notFound = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

// Centralised error-handling middleware (must be the LAST middleware)
// Converts every kind of error into a consistent JSON response with the right HTTP status code.
const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  // Mongoose: invalid ObjectId (e.g. /api/events/abc)  -> 400
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // Mongoose: schema validation failed -> 400
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  }

  // MongoDB: duplicate key (unique index) -> 409 Conflict
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'Value';
    message = `${field.charAt(0).toUpperCase() + field.slice(1)} already exists.`;
  }

  // JWT problems -> 401
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token.';
  }
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expired.';
  }

  // Malformed JSON body -> 400
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body.';
  }

  if (statusCode >= 500) {
    console.error('❌ Error:', err.stack || err.message);
    // Do not leak internal details to the client in production
    if (process.env.NODE_ENV === 'production') message = 'Internal Server Error';
  }

  res.status(statusCode).json({ success: false, message });
};

module.exports = errorHandler;
module.exports.notFound = notFound;
