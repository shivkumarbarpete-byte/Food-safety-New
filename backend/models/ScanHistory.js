const mongoose = require('mongoose');

const scanHistorySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  product_name: {
    type: String,
    required: true,
    trim: true,
  },
  brand: {
    type: String,
    default: 'Unspecified Brand',
  },
  category: {
    type: String,
    default: 'Packaged Food',
    trim: true,
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true,
  },
  nutritional_values: {
    sugar_g: { type: Number, default: 0 },
    sodium_mg: { type: Number, default: 0 },
    calories_kcal: { type: Number, default: 0 },
    fat_g: { type: Number, default: 0 },
    trans_fat_g: { type: Number, default: 0 },
  },
  flagged_additives: {
    type: [String],
    default: [],
  },
  flagged_additives_count: {
    type: Number,
    default: 0,
  },
  health_risk_tags: {
    type: [String],
    default: [], // e.g. ['high_sugar', 'high_sodium', 'preservative_heavy', 'ultra_processed', 'safe']
  },
  diet_risk_rating: {
    type: String,
    enum: ['Safe', 'Moderate Risk', 'High Risk', 'Critical Risk'],
    default: 'Moderate Risk',
  },
  scan_score: {
    type: Number,
    min: 0,
    max: 100,
    default: 70,
  },
  scan_source: {
    type: String,
    default: 'Label Scan', // 'Label Scan', 'Barcode Scan', 'Produce Detection'
  },
});

// Index for efficient 7-day user querying
scanHistorySchema.index({ userId: 1, timestamp: -1 });

module.exports = mongoose.model('ScanHistory', scanHistorySchema);

