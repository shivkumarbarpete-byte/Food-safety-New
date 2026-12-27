const mongoose = require('mongoose');

const labReportSchema = new mongoose.Schema({
  reportId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true,
  },
  sampleRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LabSample',
    required: true,
  },
  sampleId: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  sampleName: {
    type: String,
    required: true,
  },
  category: {
    type: String,
    required: true,
  },
  overallStatus: {
    type: String,
    enum: [
      'Within Configured Reference Limits',
      'Outside Configured Reference Limits',
      'Requires Review',
      'Not Evaluated',
    ],
    default: 'Not Evaluated',
  },
  includesSimulatedData: {
    type: Boolean,
    default: false,
  },
  testsSnapshot: {
    type: [mongoose.Schema.Types.Mixed],
    default: [],
  },
  technicianName: {
    type: String,
    required: true,
  },
  generatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  generatedAt: {
    type: Date,
    default: Date.now,
  },
  remarks: {
    type: String,
    default: '',
  },
  disclaimer: {
    type: String,
    default: 'This laboratory report is generated for internal/academic testing documentation and is NOT an officially NABL/FSSAI-accredited certificate unless issued by an authorized accredited laboratory.',
  },
});

module.exports = mongoose.model('LabReport', labReportSchema);
