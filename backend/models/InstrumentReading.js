const mongoose = require('mongoose');

const instrumentReadingSchema = new mongoose.Schema({
  instrumentId: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  sampleId: {
    type: String,
    trim: true,
    default: null,
    index: true,
  },
  parameterName: {
    type: String,
    required: true,
    trim: true,
  },
  value: {
    type: Number,
    required: true,
  },
  unit: {
    type: String,
    required: true,
    trim: true,
  },
  isSimulated: {
    type: Boolean,
    default: false,
  },
  calibrationStatusAtRead: {
    type: String,
    default: 'Unknown',
  },
  validationStatus: {
    type: String,
    default: 'Not evaluated',
  },
  flags: {
    type: [String],
    default: [],
  },
  recordedAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

module.exports = mongoose.model('InstrumentReading', instrumentReadingSchema);
