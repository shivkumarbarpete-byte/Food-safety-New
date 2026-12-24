const mongoose = require('mongoose');

const foodRecallSchema = new mongoose.Schema({
  product_name: {
    type: String,
    required: [true, 'Product name is required for recall records'],
    trim: true,
    index: true,
  },
  brand: {
    type: String,
    required: [true, 'Brand name is required'],
    trim: true,
    index: true,
  },
  batch_number: {
    type: String,
    trim: true,
    default: 'ALL_BATCHES', // Or specific batch identifier e.g., 'B240301'
    index: true,
  },
  reason: {
    type: String,
    required: [true, 'Recall reason is required'],
    trim: true,
  },
  authority: {
    type: String,
    required: true,
    default: 'FSSAI', // FSSAI, FDA, EFSA, State Food Safety Department
    trim: true,
  },
  alert_date: {
    type: Date,
    required: true,
    default: Date.now,
  },
  risk_level: {
    type: String,
    enum: ['Critical', 'High', 'Moderate', 'Low'],
    default: 'High',
  },
  status: {
    type: String,
    enum: ['Active Recall', 'Banned', 'Warning Issued', 'Investigation', 'Resolved'],
    default: 'Active Recall',
  },
  banned_ingredients: {
    type: [String],
    default: [],
  },
  affected_regions: {
    type: [String],
    default: ['Pan-India'],
  },
  action_required: {
    type: String,
    default: 'Immediate stop-sale, consumer return, and product destruction under statutory supervision.',
  },
  reference_notice_url: {
    type: String,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Text index for fuzzy product name and brand searches
foodRecallSchema.index({ product_name: 'text', brand: 'text', reason: 'text' });

module.exports = mongoose.model('FoodRecall', foodRecallSchema);

