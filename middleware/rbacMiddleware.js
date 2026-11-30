const AppError = require('../utils/AppError');

// Role-Based Access Control middleware (must run AFTER protect)
// Usage: router.get('/x', protect, authorize('admin', 'organiser'), handler)
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(new AppError('Not authenticated.', 401));
  if (!roles.includes(req.user.role)) {
    return next(
      new AppError(`Access denied. Role '${req.user.role}' is not permitted to perform this action.`, 403)
    );
  }
  next();
};

module.exports = { authorize };
