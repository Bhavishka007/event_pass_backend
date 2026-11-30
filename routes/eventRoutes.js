const express = require('express');
const router = express.Router();
const {
  getAllEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  getOrganiserAnalytics,
} = require('../controllers/eventController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/rbacMiddleware');

// Public routes
router.get('/', getAllEvents);

// Organiser analytics (RBAC) – must come BEFORE /:id so "organiser" is not read as an id
router.get('/organiser/analytics', protect, authorize('organiser', 'admin'), getOrganiserAnalytics);

router.get('/:id', getEventById);

// Organiser / admin only (ownership is checked inside the controller)
router.post('/', protect, authorize('organiser', 'admin'), createEvent);
router.put('/:id', protect, authorize('organiser', 'admin'), updateEvent);
router.delete('/:id', protect, authorize('organiser', 'admin'), deleteEvent);

module.exports = router;
