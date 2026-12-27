const mongoose = require('mongoose');

const foodStandardSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  parameterName: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  minValue: {
    type: Number,
    default: null,
  },
  maxValue: {
    type: Number,
    default: null,
  },
  unit: {
    type: String,
    required: true,
    trim: true,
  },
  applicableRegulation: {
    type: String,
    required: true,
    trim: true,
  },
  sourceUrl: {
    type: String,
    trim: true,
    default: '',
  },
  version: {
    type: String,
    trim: true,
    default: '1.0',
  },
  effectiveDate: {
    type: Date,
    default: null,
  },
  verificationStatus: {
    type: String,
    enum: ['Verified', 'Unverified / Pending'],
    default: 'Unverified / Pending',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

foodStandardSchema.index({ category: 1, parameterName: 1 });

module.exports = mongoose.model('FoodStandard', foodStandardSchema);
