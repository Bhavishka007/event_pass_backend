const express = require('express');
const http = require('http');
const dotenv = require('dotenv');
const dns=require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);
dotenv.config();

const connectDB = require('./config/db');
const { initSocket } = require('./config/socket');
const authRoutes = require('./routes/authRoutes');
const eventRoutes = require('./routes/eventRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const errorHandler = require('./middleware/errorHandler');
const { notFound } = require('./middleware/errorHandler');

// Fail fast with a clear message if .env is incomplete
['MONGO_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET'].forEach((key) => {
  if (!process.env[key]) {
    console.error(`❌ Missing ${key} in backend/.env (copy .env.example to .env and fill it in)`);
    process.exit(1);
  }
});

// Connect to MongoDB
connectDB();

const app = express();

// Body parser
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/', (req, res) => {
  res.json({ success: true, message: 'EventPass API is running' });
});

// Unknown route -> 404, then the centralised error handler (must be last)
app.use(notFound);
app.use(errorHandler);

// Create HTTP server and attach Socket.IO to it
const server = http.createServer(app);
initSocket(server);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 EventPass server running on http://localhost:${PORT}`);
});
