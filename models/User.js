const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true, // creates a unique index on email
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    // Stores the bcrypt HASH (never the plain password). Hidden from queries by default.
    password: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    role: {
      type: String,
      enum: { values: ['attendee', 'organiser', 'admin'], message: 'Invalid role' },
      default: 'attendee',
    },
    // SHA-256 hashes of the user's active refresh tokens (one per logged-in device, max 5).
    // Lets us revoke a refresh token on logout.
    refreshTokenHashes: {
      type: [String],
      select: false,
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
