import logger from '#config/logger.js';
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

  if (err.code === 11000) statusCode = 409;

  // Log the error using the configured logger
  const level = statusCode >= 500 ? 'error' : 'warn';
  logger.log(level, err.message, {
    method: req.method,
    url: req.originalUrl,
    statusCode,
    ...(statusCode >= 500 && { stack: err.stack }),
  });

  let message = err.message;
  if (err.code === 11000) {
    message = 'A record with that value already exists';
  } else if (err.name === 'CastError') {
    message = 'Invalid value';
  }
  if (statusCode >= 500 && process.env.NODE_ENV === 'production') {
    message = 'Internal Server Error';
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
