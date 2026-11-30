const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const generateAccessToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '15m' });

const generateRefreshToken = (id) =>
  jwt.sign({ id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' });

// We never store the raw refresh token in the DB, only its SHA-256 hash.
// (If the DB leaks, the attacker still cannot use the tokens.)
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

module.exports = { generateAccessToken, generateRefreshToken, hashToken };
