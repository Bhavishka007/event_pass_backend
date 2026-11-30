const crypto = require('crypto'); // Node.js core module

// Cryptographically-secure random booking code, e.g. EP-9F3A21C7
// 4 random bytes -> 8 hex characters (4+ billion combinations).
// The unique index on Booking.bookingCode guarantees no duplicates in the DB.
const generateBookingCode = () =>
  'EP-' + crypto.randomBytes(4).toString('hex').toUpperCase();

module.exports = generateBookingCode;
