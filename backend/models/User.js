const mongoose = require('mongoose');

const allergenItemSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
  },
  severity: {
    type: String,
    enum: ['mild', 'moderate', 'severe', 'anaphylactic'],
    default: 'severe',
  },
}, { _id: false });

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ['consumer', 'lab_technician', 'admin'],
    default: 'consumer',
  },
  labDetails: {
    technicianCode: { type: String, default: null },
    department: { type: String, default: null },
  },
  // Personalized Allergens (e.g. Peanuts, Dairy, Gluten, Soy, Shellfish)
  allergens: {
    type: [allergenItemSchema],
    default: [],
  },
  // Dietary Preferences (e.g. Vegan, Keto, Vegetarian, Halal, etc.)
  dietaryPreferences: {
    type: [
      {
        type: String,
        trim: true,
        lowercase: true,
        enum: [
          'vegan',
          'vegetarian',
          'keto',
          'paleo',
          'gluten_free',
          'dairy_free',
          'halal',
          'kosher',
          'low_sodium',
          'low_sugar',
        ],
      },
    ],
    default: [],
  },
  // Specific custom ingredients to flag (e.g., 'palm oil', 'high fructose corn syrup')
  customBlockedIngredients: {
    type: [String],
    default: [],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('User', userSchema);
