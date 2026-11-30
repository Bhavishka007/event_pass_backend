const mongoose = require('mongoose');
const Event = require('../models/Event');
const Booking = require('../models/Booking');
const AppError = require('../utils/AppError');
const { emitSeatUpdate, emitEventDeleted } = require('../config/socket');

// ---------- helpers ----------

// Escape regex special characters so user input is searched literally
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Validates the categories array coming from the client; returns a clean array
const parseCategories = (categories) => {
  if (!Array.isArray(categories) || categories.length === 0) {
    throw new AppError('At least one ticket category is required.', 400);
  }
  return categories.map((c) => {
    const categoryName = typeof c.categoryName === 'string' ? c.categoryName.trim() : '';
    const price = Number(c.price);
    const capacity = Number(c.capacity);
    if (!categoryName) throw new AppError('Every category needs a name.', 400);
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError(`Invalid price for category '${categoryName}'.`, 400);
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new AppError(`Capacity for '${categoryName}' must be a whole number of at least 1.`, 400);
    }
    return { categoryName, price, capacity };
  });
};

const ensureOwnerOrAdmin = (event, user) => {
  if (event.organiserId.toString() !== user._id.toString() && user.role !== 'admin') {
    throw new AppError('Not authorized to modify this event.', 403);
  }
};

// ---------- controllers ----------

// @desc    Get all events (with optional search/filter)
// @route   GET /api/events
// @access  Public
const getAllEvents = async (req, res, next) => {
  try {
    const { search, date } = req.query;
    const filter = {};

    if (search && typeof search === 'string') {
      const rx = escapeRegex(search.trim());
      filter.$or = [
        { title: { $regex: rx, $options: 'i' } },
        { location: { $regex: rx, $options: 'i' } },
      ];
    }
    if (date && typeof date === 'string') {
      const start = new Date(date);
      if (isNaN(start)) throw new AppError('Invalid date filter.', 400);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setHours(23, 59, 59, 999);
      filter.date = { $gte: start, $lte: end };
    }

    const events = await Event.find(filter).populate('organiserId', 'name email').sort({ date: 1 });

    res.status(200).json({ success: true, count: events.length, events });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single event by ID
// @route   GET /api/events/:id
// @access  Public
const getEventById = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id).populate('organiserId', 'name email');
    if (!event) throw new AppError('Event not found.', 404);
    res.status(200).json({ success: true, event });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new event
// @route   POST /api/events
// @access  Private (organiser, admin)
const createEvent = async (req, res, next) => {
  try {
    const { title, description, location, date } = req.body;

    if (!title || !description || !location || !date) {
      throw new AppError('Title, description, location, date and categories are required.', 400);
    }

    const eventDate = new Date(date);
    if (isNaN(eventDate)) throw new AppError('Invalid event date.', 400);
    if (eventDate <= new Date()) throw new AppError('Event date must be in the future.', 400);

    const cleanCategories = parseCategories(req.body.categories);

    // totalSeats is derived; availableSeats starts equal to capacity
    const totalSeats = cleanCategories.reduce((sum, c) => sum + c.capacity, 0);
    const categories = cleanCategories.map((c) => ({ ...c, availableSeats: c.capacity }));

    const event = await Event.create({
      title,
      description,
      location,
      date: eventDate,
      organiserId: req.user._id, // taken from the token, never from the request body
      categories,
      totalSeats,
    });

    res.status(201).json({ success: true, message: 'Event created successfully.', event });
  } catch (error) {
    next(error);
  }
};

// @desc    Update an event
// @route   PUT /api/events/:id
// @access  Private (organiser who owns event, admin)
const updateEvent = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) throw new AppError('Event not found.', 404);
    ensureOwnerOrAdmin(event, req.user);

    // Only these fields may be changed (organiserId, totalSeats etc. cannot be tampered with)
    const { title, description, location, date, categories } = req.body;
    if (title !== undefined) event.title = title;
    if (description !== undefined) event.description = description;
    if (location !== undefined) event.location = location;
    if (date !== undefined) {
      const d = new Date(date);
      if (isNaN(d)) throw new AppError('Invalid event date.', 400);
      event.date = d;
    }

    const changedCategories = [];

    if (categories !== undefined) {
      const incoming = parseCategories(categories);
      const oldByName = new Map(event.categories.map((c) => [c.categoryName.toLowerCase(), c]));

      const merged = incoming.map((c) => {
        const old = oldByName.get(c.categoryName.toLowerCase());
        if (!old) return { ...c, availableSeats: c.capacity }; // brand-new category

        const sold = old.capacity - old.availableSeats; // tickets already booked
        if (c.capacity < sold) {
          throw new AppError(
            `Cannot reduce '${c.categoryName}' capacity below ${sold} (tickets already sold).`,
            409
          );
        }
        oldByName.delete(c.categoryName.toLowerCase());
        return { ...c, availableSeats: c.capacity - sold };
      });

      // Categories that were removed in the edit: only allowed if no tickets were sold in them
      for (const removed of oldByName.values()) {
        if (removed.capacity - removed.availableSeats > 0) {
          throw new AppError(`Cannot remove '${removed.categoryName}': tickets already sold.`, 409);
        }
      }

      event.categories = merged;
      event.totalSeats = merged.reduce((sum, c) => sum + c.capacity, 0);
      changedCategories.push(...merged);
    }

    await event.save(); // runs schema validators

    // Push new seat counts to everyone currently viewing this event
    changedCategories.forEach((c) => emitSeatUpdate(event._id, c.categoryName, c.availableSeats));

    res.status(200).json({ success: true, message: 'Event updated.', event });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete an event (its confirmed bookings are cancelled)
// @route   DELETE /api/events/:id
// @access  Private (organiser who owns event, admin)
const deleteEvent = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) throw new AppError('Event not found.', 404);
    ensureOwnerOrAdmin(event, req.user);

    const result = await Booking.updateMany(
      { eventId: event._id, status: 'confirmed' },
      { $set: { status: 'cancelled' } }
    );
    await event.deleteOne();
    emitEventDeleted(event._id);

    res.status(200).json({
      success: true,
      message: 'Event deleted successfully.',
      cancelledBookings: result.modifiedCount,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Organiser analytics: tickets sold and revenue per event (aggregation pipeline)
// @route   GET /api/events/organiser/analytics
// @access  Private (organiser sees own events, admin sees all)
const getOrganiserAnalytics = async (req, res, next) => {
  try {
    const matchStage =
      req.user.role === 'admin' ? {} : { organiserId: new mongoose.Types.ObjectId(req.user._id) };

    const analytics = await Event.aggregate([
      // Stage 1: events of the logged-in organiser (admin: all events)
      { $match: matchStage },

      // Stage 2: join each event with its bookings (Booking.eventId -> Event._id)
      {
        $lookup: {
          from: 'bookings',
          localField: '_id',
          foreignField: 'eventId',
          as: 'bookings',
        },
      },

      // Stage 3: one document per booking; keep events that have NO bookings yet
      { $unwind: { path: '$bookings', preserveNullAndEmptyArrays: true } },

      // Stage 4: group back per event, summing only CONFIRMED bookings
      {
        $group: {
          _id: '$_id',
          title: { $first: '$title' },
          date: { $first: '$date' },
          location: { $first: '$location' },
          totalSeats: { $first: '$totalSeats' },
          totalTicketsSold: {
            $sum: { $cond: [{ $eq: ['$bookings.status', 'confirmed'] }, '$bookings.ticketsBooked', 0] },
          },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$bookings.status', 'confirmed'] }, '$bookings.totalAmount', 0] },
          },
        },
      },

      // Stage 5: final shape
      {
        $project: {
          _id: 1,
          title: 1,
          date: 1,
          location: 1,
          totalSeats: 1,
          totalTicketsSold: 1,
          totalRevenue: 1,
        },
      },

      // Stage 6: soonest event first
      { $sort: { date: 1 } },
    ]);

    res.status(200).json({ success: true, analytics });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  getOrganiserAnalytics,
};
