const express = require('express');
const router = express.Router();
const {
  createBooking,
  getMyBookings,
  cancelBooking,
  getEventBookings,
} = require('../controllers/bookingController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/rbacMiddleware');

// All booking routes need a logged-in user
router.use(protect);

// Attendees book tickets
router.post('/', authorize('attendee'), createBooking);
router.get('/my', getMyBookings);

// Owner (or admin) cancels – ownership is checked inside the controller
router.put('/:id/cancel', cancelBooking);

// Organiser / admin: view all bookings for an event
router.get('/event/:eventId', authorize('organiser', 'admin'), getEventBookings);

module.exports = router;
