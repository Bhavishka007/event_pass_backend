// Custom error with an HTTP status code.
// Throw it anywhere (controllers/middleware) -> the central errorHandler turns it into a JSON response.
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

module.exports = AppError;
