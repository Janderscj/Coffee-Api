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

  console.error(err);

  // Respond with status code, error message, and stack trace if not in production
  res.status(statusCode).json({
    message: err.message,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};

// Wrapper to catch async errors in route handlers
export const handleAsyncErrors = fn => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export default errorHandler;
