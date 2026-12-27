const mongoose = require('mongoose');

const FOOD_CATEGORIES = [
  'Dairy',
  'Bakery',
  'Snacks',
  'Beverages',
  'Grains and Pulses',
  'Spices',
  'Frozen and Ready-to-Eat',
  'Oils and Fats',
];

const labSampleSchema = new mongoose.Schema({
  sampleId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true,
  },
  sampleName: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    required: true,
    enum: FOOD_CATEGORIES,
    index: true,
  },
  brand: {
    type: String,
    trim: true,
    default: '',
  },
  batchNumber: {
    type: String,
    required: true,
    trim: true,
  },
  manufacturingDate: {
    type: Date,
    default: null,
  },
  expiryDate: {
    type: Date,
    default: null,
  },
  collectionDate: {
    type: Date,
    required: true,
    default: Date.now,
  },
  receivedDate: {
    type: Date,
    required: true,
    default: Date.now,
  },
  technicianId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  technicianName: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    trim: true,
    default: '',
  },
  status: {
    type: String,
    enum: ['Registered', 'In Testing', 'Completed', 'Rejected'],
    default: 'Registered',
    index: true,
  },
  assignedParameters: {
    type: [String],
    default: [],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('LabSample', labSampleSchema);
module.exports.FOOD_CATEGORIES = FOOD_CATEGORIES;
