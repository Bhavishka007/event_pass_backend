const Booking = require('../models/Booking');
const Event = require('../models/Event');
const AppError = require('../utils/AppError');
const generateBookingCode = require('../utils/generateBookingCode');
const { emitSeatUpdate } = require('../config/socket');

const MAX_TICKETS_PER_BOOKING = 10;

// Seat count of one category, read from an event document
const seatsOf = (event, categoryName) =>
  event.categories.find((c) => c.categoryName === categoryName)?.availableSeats;

// Puts seats back (used by cancellation and by rollback if booking creation fails)
const restoreSeats = (eventId, categoryName, qty) =>
  Event.findOneAndUpdate(
    { _id: eventId, 'categories.categoryName': categoryName },
    { $inc: { 'categories.$.availableSeats': qty } },
    { new: true }
  );

// @desc    Create a new booking
// @route   POST /api/bookings
// @access  Private (attendee)
const createBooking = async (req, res, next) => {
  try {
    const { eventId, categoryName, ticketsBooked } = req.body;

    if (!eventId || !categoryName || !ticketsBooked) {
      throw new AppError('eventId, categoryName, and ticketsBooked are required.', 400);
    }

    const tickets = Number(ticketsBooked);
    if (!Number.isInteger(tickets) || tickets < 1) {
      throw new AppError('ticketsBooked must be a whole number of at least 1.', 400);
    }
    if (tickets > MAX_TICKETS_PER_BOOKING) {
      throw new AppError(`You can book at most ${MAX_TICKETS_PER_BOOKING} tickets at a time.`, 400);
    }

    // ATOMIC availability check + seat deduction in ONE database operation.
    // The filter only matches if enough seats are still left, so two people clicking
    // "book" at the same moment can never both get the last seat (no overselling).
    const event = await Event.findOneAndUpdate(
      {
        _id: eventId,
        date: { $gt: new Date() },
        categories: { $elemMatch: { categoryName, availableSeats: { $gte: tickets } } },
      },
      { $inc: { 'categories.$.availableSeats': -tickets } },
      { new: true }
    );

    if (!event) {
      // Nothing matched – find out why, to return the right status code
      const existing = await Event.findById(eventId);
      if (!existing) throw new AppError('Event not found.', 404);
      if (existing.date <= new Date()) throw new AppError('This event has already taken place.', 400);
      const cat = existing.categories.find((c) => c.categoryName === categoryName);
      if (!cat) throw new AppError(`Category '${categoryName}' not found in this event.`, 404);
      throw new AppError(`Only ${cat.availableSeats} seat(s) available in '${categoryName}'.`, 409);
    }

    const category = event.categories.find((c) => c.categoryName === categoryName);
    const totalAmount = category.price * tickets;

    // Create the booking with a unique code (retry in the very unlikely case of a collision)
    let booking;
    try {
      for (let attempt = 0; attempt < 3 && !booking; attempt++) {
        try {
          booking = await Booking.create({
            bookingCode: generateBookingCode(),
            userId: req.user._id,
            eventId: event._id,
            categoryName,
            ticketsBooked: tickets,
            totalAmount,
            status: 'confirmed',
          });
        } catch (err) {
          const isCodeCollision = err.code === 11000 && err.keyValue && err.keyValue.bookingCode;
          if (!isCodeCollision || attempt === 2) throw err;
        }
      }
    } catch (err) {
      await restoreSeats(event._id, categoryName, tickets); // roll back the seats we took
      throw err;
    }

    // Live update for everybody viewing this event
    emitSeatUpdate(event._id, categoryName, category.availableSeats);

    res.status(201).json({ success: true, message: 'Booking confirmed!', booking });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user's booking history
// @route   GET /api/bookings/my
// @access  Private
const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await Booking.find({ userId: req.user._id })
      .populate('eventId', 'title location date')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel a booking (seats are restored)
// @route   PUT /api/bookings/:id/cancel
// @access  Private (booking owner or admin)
const cancelBooking = async (req, res, next) => {
  try {
    const existing = await Booking.findById(req.params.id);
    if (!existing) throw new AppError('Booking not found.', 404);

    if (existing.userId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      throw new AppError('Not authorized to cancel this booking.', 403);
    }

    // Flip confirmed -> cancelled atomically. If two cancel requests arrive together,
    // only ONE succeeds, so seats can never be restored twice.
    const booking = await Booking.findOneAndUpdate(
      { _id: existing._id, status: 'confirmed' },
      { $set: { status: 'cancelled' } },
      { new: true }
    );
    if (!booking) throw new AppError('Booking is already cancelled.', 400);

    // Give the seats back and tell everyone watching the event
    const event = await restoreSeats(booking.eventId, booking.categoryName, booking.ticketsBooked);
    if (event) {
      emitSeatUpdate(event._id, booking.categoryName, seatsOf(event, booking.categoryName));
    }

    res.status(200).json({ success: true, message: 'Booking cancelled.', booking });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all bookings for a specific event (organiser/admin)
// @route   GET /api/bookings/event/:eventId
// @access  Private (organiser who owns the event, admin)
const getEventBookings = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.eventId);
    if (!event) throw new AppError('Event not found.', 404);

    if (req.user.role === 'organiser' && event.organiserId.toString() !== req.user._id.toString()) {
      throw new AppError('Not authorized to view bookings of this event.', 403);
    }

    const bookings = await Booking.find({ eventId: req.params.eventId })
      .populate('userId', 'name email')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
};

module.exports = { createBooking, getMyBookings, cancelBooking, getEventBookings };
