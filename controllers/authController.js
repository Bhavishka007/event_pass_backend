const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { generateAccessToken, generateRefreshToken, hashToken } = require('../utils/tokens');

const SALT_ROUNDS = 10;
const MAX_SESSIONS = 5;

const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
});

// Creates both tokens, stores the HASH of the refresh token in the DB, returns the response body
const issueTokens = async (user, message, statusCode, res) => {
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);

  await User.updateOne(
    { _id: user._id },
    { $push: { refreshTokenHashes: { $each: [hashToken(refreshToken)], $slice: -MAX_SESSIONS } } }
  );

  res.status(statusCode).json({
    success: true,
    message,
    accessToken,
    refreshToken,
    user: publicUser(user),
  });
};

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
const register = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      throw new AppError('Please provide name, email, and password.', 400);
    }
    // Reject objects such as {"$gt": ""} (NoSQL injection) – only plain strings allowed
    if ([name, email, password].some((v) => typeof v !== 'string')) {
      throw new AppError('Name, email and password must be text.', 400);
    }
    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters.', 400);
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      throw new AppError('Email already registered.', 409);
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    // Public registration can only create attendee / organiser. Admin is created via `npm run seed`.
    const allowedRoles = ['attendee', 'organiser'];
    const userRole = allowedRoles.includes(role) ? role : 'attendee';

    const user = await User.create({ name, email, password: hashedPassword, role: userRole });

    await issueTokens(user, 'User registered successfully.', 201, res);
  } catch (error) {
    next(error);
  }
};

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Please provide email and password.', 400);
    }
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new AppError('Email and password must be text.', 400);
    }

    // password is `select: false` in the schema, so we ask for it explicitly
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    const isMatch = user ? await bcrypt.compare(password, user.password) : false;
    if (!isMatch) {
      // Same message for "no such user" and "wrong password" (do not reveal which emails exist)
      throw new AppError('Invalid credentials.', 401);
    }

    await issueTokens(user, 'Login successful.', 200, res);
  } catch (error) {
    next(error);
  }
};

// @desc    Get a new access token using a valid refresh token
// @route   POST /api/auth/refresh
// @access  Public (requires valid refresh token)
const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken: token } = req.body;
    if (!token || typeof token !== 'string') {
      throw new AppError('Refresh token required.', 401);
    }

    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET); // throws if invalid/expired

    const user = await User.findById(decoded.id).select('+refreshTokenHashes');
    if (!user || !user.refreshTokenHashes.includes(hashToken(token))) {
      throw new AppError('Refresh token revoked or user not found. Please log in again.', 401);
    }

    res.status(200).json({
      success: true,
      accessToken: generateAccessToken(user._id),
      user: publicUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Logout: revoke the refresh token so it can never be used again
// @route   POST /api/auth/logout
// @access  Public (the refresh token itself proves who is logging out)
const logout = async (req, res, next) => {
  try {
    const { refreshToken: token } = req.body;
    if (token && typeof token === 'string') {
      try {
        const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
        await User.updateOne({ _id: decoded.id }, { $pull: { refreshTokenHashes: hashToken(token) } });
      } catch (e) {
        // Token already expired/invalid – nothing to revoke, logout still succeeds
      }
    }
    res.status(200).json({ success: true, message: 'Logged out.' });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current logged-in user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, user: publicUser(req.user) });
  } catch (error) {
    next(error);
  }
};

module.exports = { register, login, refreshToken, logout, getMe };
