// Run with:  npm run seed
// Creates the admin account (admin cannot self-register) + demo users and events.
// Safe to run again: it only creates what does not exist yet.
const dotenv = require('dotenv');
dotenv.config();
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('./models/User');
const Event = require('./models/Event');

const ensureUser = async (name, email, password, role) => {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({ name, email, password: await bcrypt.hash(password, 10), role });
    console.log(`✅ Created ${role}: ${email}  /  ${password}`);
  } else {
    console.log(`ℹ️  ${role} already exists: ${email}`);
  }
  return user;
};

const daysFromNow = (d, hour = 18) => {
  const date = new Date();
  date.setDate(date.getDate() + d);
  date.setHours(hour, 0, 0, 0);
  return date;
};

const makeEvent = (organiserId, title, description, location, date, cats) => {
  const categories = cats.map(([categoryName, price, capacity]) => ({
    categoryName, price, capacity, availableSeats: capacity,
  }));
  return { title, description, location, date, organiserId, categories,
           totalSeats: categories.reduce((s, c) => s + c.capacity, 0) };
};

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    await ensureUser('Admin', 'admin@eventpass.com', 'Admin@123', 'admin');
    const org = await ensureUser('Demo Organiser', 'organiser@eventpass.com', 'Organiser@123', 'organiser');
    await ensureUser('Demo Attendee', 'attendee@eventpass.com', 'Attendee@123', 'attendee');

    if ((await Event.countDocuments({ organiserId: org._id })) === 0) {
      await Event.insertMany([
        makeEvent(org._id, 'Sunburn Music Festival', 'A full day of live DJs and performances.', 'Gurugram, Haryana',
          daysFromNow(20), [['VIP', 5000, 20], ['General', 1500, 100]]),
        makeEvent(org._id, 'Tech Talk: Building with MERN', 'Hands-on talks from industry engineers.', 'Delhi, NCR',
          daysFromNow(10, 10), [['Student', 200, 50], ['Professional', 800, 30]]),
        makeEvent(org._id, 'Stand-up Comedy Night', 'An evening of laughs with top comedians.', 'Noida, UP',
          daysFromNow(5, 20), [['Standard', 600, 8]]),
      ]);
      console.log('✅ Created 3 demo events');
    }
    console.log('Done.');
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
