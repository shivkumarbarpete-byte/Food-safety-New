const mongoose = require('mongoose');

const VALIDATION_STATUSES = [
  'Within configured reference range',
  'Outside configured reference range',
  'Requires review',
  'Not evaluated',
];

const labTestSchema = new mongoose.Schema({
  sampleRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LabSample',
    required: true,
    index: true,
  },
  sampleId: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  parameterName: {
    type: String,
    required: true,
    trim: true,
  },
  parameterGroup: {
    type: String,
    enum: ['Physical', 'Nutritional', 'Microbiological/Chemical'],
    default: 'Physical',
  },
  measuredValue: {
    type: mongoose.Schema.Types.Mixed, // Number for quantitative, String for qualitative (e.g., Absent/Present)
    default: null,
  },
  unit: {
    type: String,
    trim: true,
    default: '',
  },
  testingMethod: {
    type: String,
    trim: true,
    default: '',
  },
  instrumentUsed: {
    type: String,
    trim: true,
    default: '',
  },
  instrumentId: {
    type: String,
    trim: true,
    default: null,
  },
  testDate: {
    type: Date,
    default: Date.now,
  },
  technicianId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  technicianName: {
    type: String,
    trim: true,
    default: 'Lab Technician',
  },
  referenceStandard: {
    standardId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodStandard', default: null },
    regulation: { type: String, default: null },
    minValue: { type: Number, default: null },
    maxValue: { type: Number, default: null },
    unit: { type: String, default: null },
  },
  validationStatus: {
    type: String,
    enum: VALIDATION_STATUSES,
    default: 'Not evaluated',
    index: true,
  },
  status: {
    type: String,
    enum: ['Pending', 'In Progress', 'Completed'],
    default: 'Pending',
    index: true,
  },
  isSimulated: {
    type: Boolean,
    default: false,
  },
  remarks: {
    type: String,
    trim: true,
    default: '',
  },
  flags: {
    type: [String],
    default: [],
  },
});

labTestSchema.index({ sampleId: 1, parameterName: 1 });

module.exports = mongoose.model('LabTest', labTestSchema);
module.exports.VALIDATION_STATUSES = VALIDATION_STATUSES;
