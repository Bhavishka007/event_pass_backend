const express = require('express');
const router = express.Router();
const { getAllUsers, updateUserRole, deleteUser, getStats } = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/rbacMiddleware');

// Every route here: logged in AND role === admin
router.use(protect, authorize('admin'));

router.get('/users', getAllUsers);
router.patch('/users/:id/role', updateUserRole);
router.delete('/users/:id', deleteUser);
router.get('/stats', getStats);

module.exports = router;
