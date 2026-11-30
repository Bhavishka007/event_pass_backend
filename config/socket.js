const { Server } = require('socket.io');

let io;

// Room names
const eventRoom = (eventId) => `event:${eventId}`; // everyone viewing ONE event
const LIST_ROOM = 'events:list';                    // everyone viewing the home page list

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    // Client opens an event page -> joins that event's room
    socket.on('joinEvent', (eventId) => socket.join(eventRoom(eventId)));
    socket.on('leaveEvent', (eventId) => socket.leave(eventRoom(eventId)));

    // Client opens the home page -> receives seat updates for all event cards
    socket.on('joinList', () => socket.join(LIST_ROOM));
    socket.on('leaveList', () => socket.leave(LIST_ROOM));
  });

  return io;
};

const getIO = () => {
  if (!io) throw new Error('Socket.IO not initialized. Call initSocket first.');
  return io;
};

// Broadcast the new seat count of one category to everybody who is looking at that event.
// A socket that is in both rooms still receives the message only once.
const emitSeatUpdate = (eventId, categoryName, availableSeats) => {
  getIO()
    .to([eventRoom(String(eventId)), LIST_ROOM])
    .emit('seatUpdated', { eventId: String(eventId), categoryName, availableSeats });
};

// Tell everybody looking at an event (or the list) that it has been deleted.
const emitEventDeleted = (eventId) => {
  getIO().to([eventRoom(String(eventId)), LIST_ROOM]).emit('eventDeleted', { eventId: String(eventId) });
};

module.exports = { initSocket, getIO, emitSeatUpdate, emitEventDeleted };
