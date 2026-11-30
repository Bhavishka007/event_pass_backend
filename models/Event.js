const mongoose = require('mongoose');

// Embedded sub-document: one ticket category of an event (e.g. VIP, General)
const categorySchema = new mongoose.Schema(
  {
    categoryName: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      maxlength: [40, 'Category name cannot exceed 40 characters'],
    },
    price: {
      type: Number,
      required: [true, 'Category price is required'],
      min: [0, 'Price cannot be negative'],
    },
    capacity: {
      type: Number,
      required: [true, 'Category capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      validate: { validator: Number.isInteger, message: 'Capacity must be a whole number' },
    },
    availableSeats: {
      type: Number,
      required: true,
      min: [0, 'Available seats cannot be negative'],
      validate: {
        validator: function (v) {
          return v <= this.capacity;
        },
        message: 'Available seats cannot exceed capacity',
      },
    },
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Event title is required'],
      trim: true,
      maxlength: [100, 'Title cannot exceed 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Event description is required'],
      trim: true,
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
    },
    date: {
      type: Date,
      required: [true, 'Event date is required'],
    },
    // Relationship: Event -> User (the organiser who created it)
    organiserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    categories: {
      type: [categorySchema],
      validate: [
        {
          validator: (arr) => arr.length > 0,
          message: 'At least one ticket category is required',
        },
        {
          validator: (arr) => {
            const names = arr.map((c) => (c.categoryName || '').trim().toLowerCase());
            return new Set(names).size === names.length;
          },
          message: 'Category names must be unique within an event',
        },
      ],
    },
    totalSeats: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { timestamps: true }
);

// Indexes
eventSchema.index({ date: 1 });          // home page sorts/filters by date
eventSchema.index({ organiserId: 1 });   // organiser dashboard looks up own events

module.exports = mongoose.model('Event', eventSchema);
