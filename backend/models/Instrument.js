const mongoose = require('mongoose');

const instrumentSchema = new mongoose.Schema({
  instrumentId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  type: {
    type: String,
    enum: [
      'Digital pH Meter',
      'Halogen Moisture Analyzer',
      'Digital Temperature Probe / RTD',
      'ESP32 IoT Gateway',
      'Analytical Instrument',
    ],
    required: true,
  },
  supportedParameters: {
    type: [String],
    default: [],
  },
  calibrationStatus: {
    type: String,
    enum: ['Calibrated', 'Calibration Due', 'Out of Calibration'],
    default: 'Calibrated',
  },
  lastCalibratedAt: {
    type: Date,
    default: Date.now,
  },
  nextCalibrationDue: {
    type: Date,
    default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
  notes: {
    type: String,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
});

module.exports = mongoose.model('Instrument', instrumentSchema);
