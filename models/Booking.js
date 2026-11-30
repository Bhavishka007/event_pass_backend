const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    // Unique index for this field is declared once below (schema.index)
    bookingCode: {
      type: String,
      required: true,
      uppercase: true,
    },
    // Relationships: Booking -> User and Booking -> Event
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    categoryName: {
      type: String,
      required: true,
    },
    ticketsBooked: {
      type: Number,
      required: true,
      min: [1, 'Book at least 1 ticket'],
      validate: { validator: Number.isInteger, message: 'Tickets must be a whole number' },
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['confirmed', 'cancelled'],
      default: 'confirmed',
    },
  },
  { timestamps: true }
);

// Indexes
bookingSchema.index({ bookingCode: 1 }, { unique: true });   // guarantees unique booking codes
bookingSchema.index({ userId: 1, createdAt: -1 });           // "My bookings" (newest first)
bookingSchema.index({ eventId: 1, status: 1 });              // organiser analytics ($lookup on eventId)

module.exports = mongoose.model('Booking', bookingSchema);
