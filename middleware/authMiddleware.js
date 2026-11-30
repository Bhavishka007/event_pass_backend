const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');

// Protects a route: requires a valid access token in the "Authorization: Bearer <token>" header.
const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError('Not authorized, no token provided.', 401);
    }

    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET); // throws if invalid / expired

    // Attach the user (without password) so controllers and RBAC middleware can use it
    const user = await User.findById(decoded.id).select('-password');
    if (!user) throw new AppError('User no longer exists.', 401);

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { protect };
