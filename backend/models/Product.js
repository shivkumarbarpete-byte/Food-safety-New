const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  brand: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    index: true, // e.g., 'biscuits', 'beverages', 'snacks', 'cereals', 'dairy', 'noodles', 'sauces'
  },
  sub_category: {
    type: String,
    default: 'general',
  },
  nutritional_profile: {
    sugar_g_per_100g: { type: Number, default: 0 },
    sodium_mg_per_100g: { type: Number, default: 0 },
    calories_kcal: { type: Number, default: 0 },
    protein_g: { type: Number, default: 0 },
    fat_g: { type: Number, default: 0 },
    fiber_g: { type: Number, default: 0 },
  },
  key_benefits: {
    type: [String],
    default: [], // e.g., ["Zero Added Sugar", "100% Whole Millets", "No Preservatives"]
  },
  health_score: {
    type: Number,
    min: 0,
    max: 100,
    default: 85,
  },
  certifications: {
    type: [String],
    default: ['FSSAI Approved'], // e.g. ["Organic India", "Non-GMO", "Gluten-Free"]
  },
  dietary_tags: {
    type: [String],
    default: [], // e.g. ["vegan", "gluten_free", "low_sugar", "low_sodium"]
  },
  approx_price_inr: {
    type: Number,
    default: 100,
  },
  image_url: {
    type: String,
    default: '',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Text index for search
productSchema.index({ name: 'text', brand: 'text', category: 'text' });

module.exports = mongoose.model('Product', productSchema);

