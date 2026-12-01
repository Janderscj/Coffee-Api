import logger from '../config/logger.js';
// Custom error handler middleware
const errorHandler = (err, req, res, _next) => {
  // Status priority: err.statusCode (set by services) > res.statusCode (set by middleware
  // via res.status() before throwing) > 500 when neither was set.
  let statusCode;
  if (err.statusCode && err.statusCode >= 400) {
    statusCode = err.statusCode;
  } else {
    statusCode = res.statusCode !== 200 ? res.statusCode : 500;
  }

  if (err.name === 'ValidationError' || err.name === 'CastError') {
    statusCode = 400;
  }

  // Log the error using the configured logger
  logger.error(err.message, {
    stack: err.stack,
    statusCode,
    method: req.method,
    url: req.originalUrl,
  });
  let message;
  if (statusCode >= 500 && process.env.NODE_ENV === 'production') {
    message = 'Internal Server Error';
  } else {
    message = err.message;
  }

  // Respond with status code, error message, and stack trace if not in production
  res.status(statusCode).json({
    message,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};

// Wrapper to catch async errors in route handlers
export const handleAsyncErrors = fn => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export default errorHandler;
