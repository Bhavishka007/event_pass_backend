const User = require('../models/User');
const Event = require('../models/Event');
const Booking = require('../models/Booking');
const AppError = require('../utils/AppError');

// @desc    List all users
// @route   GET /api/admin/users
// @access  Private (admin)
const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: users.length, users });
  } catch (error) {
    next(error);
  }
};

// @desc    Change a user's role
// @route   PATCH /api/admin/users/:id/role
// @access  Private (admin)
const updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['attendee', 'organiser', 'admin'].includes(role)) {
      throw new AppError('Role must be attendee, organiser or admin.', 400);
    }
    if (req.params.id === req.user._id.toString()) {
      throw new AppError('You cannot change your own role.', 400);
    }
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true, runValidators: true }
    ).select('-password');
    if (!user) throw new AppError('User not found.', 404);
    res.status(200).json({ success: true, message: 'Role updated.', user });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a user
// @route   DELETE /api/admin/users/:id
// @access  Private (admin)
const deleteUser = async (req, res, next) => {
  try {
    if (req.params.id === req.user._id.toString()) {
      throw new AppError('You cannot delete your own account.', 400);
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) throw new AppError('User not found.', 404);
    res.status(200).json({ success: true, message: 'User deleted.' });
  } catch (error) {
    next(error);
  }
};

// @desc    Platform statistics (aggregation pipelines)
// @route   GET /api/admin/stats
// @access  Private (admin)
const getStats = async (req, res, next) => {
  try {
    // Users per role
    const usersByRole = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);

    // Confirmed bookings: tickets + revenue for the whole platform
    const [sales] = await Booking.aggregate([
      { $match: { status: 'confirmed' } },
      {
        $group: {
          _id: null,
          bookings: { $sum: 1 },
          ticketsSold: { $sum: '$ticketsBooked' },
          revenue: { $sum: '$totalAmount' },
        },
      },
    ]);

    const totalEvents = await Event.countDocuments();

    res.status(200).json({
      success: true,
      stats: {
        usersByRole,
        totalEvents,
        bookings: sales?.bookings || 0,
        ticketsSold: sales?.ticketsSold || 0,
        revenue: sales?.revenue || 0,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAllUsers, updateUserRole, deleteUser, getStats };
