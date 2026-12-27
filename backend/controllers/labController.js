/**
 * labController.js
 * ----------------
 * Controllers for Laboratory Management System:
 *   - Dashboard KPIs
 *   - Sample registration & listing
 *   - Test parameter assignment & validated result entry
 *   - Instrument status & calibration management
 *   - ESP32 / IoT sensor reading ingestion & simulation
 *   - Verified FSSAI reference standards management
 *   - Laboratory report generation
 */

const LabSample = require('../models/LabSample');
const LabTest = require('../models/LabTest');
const Instrument = require('../models/Instrument');
const InstrumentReading = require('../models/InstrumentReading');
const FoodStandard = require('../models/FoodStandard');
const LabReport = require('../models/LabReport');
const {
  PARAMETER_CATALOG,
  CATEGORY_DEFAULT_PARAMETERS,
  validateTestReading,
} = require('../services/labValidationService');

const INITIAL_INSTRUMENTS = [
  {
    instrumentId: 'PH-METER-01',
    name: 'Benchtop Digital pH Meter',
    type: 'Digital pH Meter',
    supportedParameters: ['pH'],
    calibrationStatus: 'Calibrated',
    notes: 'Requires 2-point buffer calibration (pH 4.0 and 7.0) prior to liquid sample measurement.',
  },
  {
    instrumentId: 'HALOGEN-MOIST-01',
    name: 'Halogen Moisture Analyzer',
    type: 'Halogen Moisture Analyzer',
    supportedParameters: ['Moisture'],
    calibrationStatus: 'Calibrated',
    notes: 'Gravimetric thermal loss-on-drying analyzer for food moisture content.',
  },
  {
    instrumentId: 'RTD-TEMP-01',
    name: 'PT100 Digital RTD Temperature Probe',
    type: 'Digital Temperature Probe / RTD',
    supportedParameters: ['Temperature'],
    calibrationStatus: 'Calibrated',
    notes: 'Calibrated digital/RTD probe for core and storage temperature checks.',
  },
  {
    instrumentId: 'ESP32-LAB-01',
    name: 'ESP32 Lab IoT Telemetry Gateway',
    type: 'ESP32 IoT Gateway',
    supportedParameters: ['Temperature', 'pH'],
    calibrationStatus: 'Calibrated',
    notes: 'Supports DS18B20/RTD temperature and signal-conditioned pH probe telemetry over HTTPS REST.',
  },
];

// Initial verified reference standards (strictly citing official FSSAI Food Products Standards Regulations)
const INITIAL_VERIFIED_STANDARDS = [
  {
    category: 'Dairy',
    parameterName: 'pH',
    minValue: 6.5,
    maxValue: 6.8,
    unit: 'pH',
    applicableRegulation: 'FSSAI Food Products Standards (Raw/Pasteurized Cow Milk Reference)',
    sourceUrl: 'https://www.fssai.gov.in/cms/food-safety-and-standards-regulations.php',
    version: '2011 (Amended)',
    verificationStatus: 'Verified',
  },
  {
    category: 'Spices',
    parameterName: 'Moisture',
    minValue: 0,
    maxValue: 12,
    unit: '%',
    applicableRegulation: 'FSSAI Regulation 2.9 (Spices & Condiments — General Max Moisture Reference)',
    sourceUrl: 'https://www.fssai.gov.in/cms/food-safety-and-standards-regulations.php',
    version: '2011 (Amended)',
    verificationStatus: 'Verified',
  },
  {
    category: 'Frozen and Ready-to-Eat',
    parameterName: 'Temperature',
    minValue: -25,
    maxValue: -18,
    unit: '°C',
    applicableRegulation: 'FSSAI Cold Chain / Frozen Food Storage Standard (-18°C or below)',
    sourceUrl: 'https://www.fssai.gov.in/cms/food-safety-and-standards-regulations.php',
    version: '2011 (Amended)',
    verificationStatus: 'Verified',
  },
];

async function ensureLabSeeds() {
  try {
    const instCount = await Instrument.countDocuments();
    if (instCount === 0) {
      await Instrument.insertMany(INITIAL_INSTRUMENTS);
    }
    const stdCount = await FoodStandard.countDocuments();
    if (stdCount === 0) {
      await FoodStandard.insertMany(INITIAL_VERIFIED_STANDARDS);
    }
  } catch (err) {
    console.warn('Lab seed notice:', err.message);
  }
}

function generateSampleId() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SMP-${ymd}-${rand}`;
}

function generateReportId() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RPT-${ymd}-${rand}`;
}

// 1. GET /api/v1/lab/dashboard
exports.getDashboard = async (req, res) => {
  try {
    await ensureLabSeeds();
    const [
      totalSamples,
      pendingTests,
      inProgressTests,
      completedTests,
      abnormalReadings,
      recentReports,
    ] = await Promise.all([
      LabSample.countDocuments(),
      LabTest.countDocuments({ status: 'Pending' }),
      LabTest.countDocuments({ status: 'In Progress' }),
      LabTest.countDocuments({ status: 'Completed' }),
      LabTest.countDocuments({
        validationStatus: { $in: ['Outside configured reference range', 'Requires review'] },
      }),
      LabReport.find().sort({ generatedAt: -1 }).limit(5),
    ]);

    return res.status(200).json({
      success: true,
      dashboard: {
        totalSamples,
        pendingTests,
        inProgressTests,
        completedTests,
        abnormalReadings,
        recentReports,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 2. POST /api/v1/lab/samples
exports.registerSample = async (req, res) => {
  try {
    const {
      sampleId,
      sampleName,
      category,
      brand,
      batchNumber,
      manufacturingDate,
      expiryDate,
      collectionDate,
      receivedDate,
      technicianName,
      description,
    } = req.body;

    if (!sampleName || !category || !batchNumber) {
      return res.status(400).json({
        success: false,
        message: 'sampleName, category, and batchNumber are required.',
      });
    }

    const finalSampleId = (sampleId && sampleId.trim()) || generateSampleId();
    const existing = await LabSample.findOne({ sampleId: finalSampleId });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Duplicate Sample ID "${finalSampleId}" already exists.`,
      });
    }

    const sample = await LabSample.create({
      sampleId: finalSampleId,
      sampleName,
      category,
      brand: brand || '',
      batchNumber,
      manufacturingDate: manufacturingDate || null,
      expiryDate: expiryDate || null,
      collectionDate: collectionDate || Date.now(),
      receivedDate: receivedDate || Date.now(),
      technicianId: req.userId || null,
      technicianName: technicianName || (req.user && req.user.username) || 'Lab Technician',
      description: description || '',
      status: 'Registered',
    });

    return res.status(201).json({
      success: true,
      message: `Sample ${sample.sampleId} registered successfully.`,
      sample,
      recommendedParameters: CATEGORY_DEFAULT_PARAMETERS[category] || ['pH', 'Moisture', 'Temperature'],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 3. GET /api/v1/lab/samples
exports.listSamples = async (req, res) => {
  try {
    const { category, status } = req.query;
    const filter = {};
    if (category) filter.category = category;
    if (status) filter.status = status;

    const samples = await LabSample.find(filter).sort({ createdAt: -1 }).limit(100);
    return res.status(200).json({ success: true, count: samples.length, samples });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 4. GET /api/v1/lab/samples/:sampleId
exports.getSampleDetails = async (req, res) => {
  try {
    const sample = await LabSample.findOne({ sampleId: req.params.sampleId });
    if (!sample) {
      return res.status(404).json({ success: false, message: 'Sample not found.' });
    }
    const [tests, readings, report] = await Promise.all([
      LabTest.find({ sampleId: sample.sampleId }).sort({ testDate: -1 }),
      InstrumentReading.find({ sampleId: sample.sampleId }).sort({ recordedAt: -1 }).limit(20),
      LabReport.findOne({ sampleId: sample.sampleId }).sort({ generatedAt: -1 }),
    ]);

    return res.status(200).json({
      success: true,
      sample,
      tests,
      readings,
      report,
      parameterCatalog: PARAMETER_CATALOG,
      recommendedParameters: CATEGORY_DEFAULT_PARAMETERS[sample.category] || [],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 5. POST /api/v1/lab/tests/assign
exports.assignTests = async (req, res) => {
  try {
    const { sampleId, parameters } = req.body;
    if (!sampleId || !Array.isArray(parameters) || parameters.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'sampleId and non-empty parameters array are required.',
      });
    }

    const sample = await LabSample.findOne({ sampleId });
    if (!sample) {
      return res.status(404).json({ success: false, message: 'Sample not found.' });
    }

    const createdTests = [];
    for (const param of parameters) {
      const existing = await LabTest.findOne({ sampleId, parameterName: param });
      if (existing) continue;

      const meta = PARAMETER_CATALOG[param] || { group: 'Physical', defaultMethod: 'Standard Lab Method' };
      const t = await LabTest.create({
        sampleRef: sample._id,
        sampleId: sample.sampleId,
        parameterName: param,
        parameterGroup: meta.group,
        testingMethod: meta.defaultMethod,
        technicianId: req.userId || null,
        technicianName: (req.user && req.user.username) || sample.technicianName,
        status: 'Pending',
        validationStatus: 'Not evaluated',
      });
      createdTests.push(t);
    }

    sample.assignedParameters = Array.from(new Set([...(sample.assignedParameters || []), ...parameters]));
    if (sample.status === 'Registered') sample.status = 'In Testing';
    await sample.save();

    return res.status(201).json({
      success: true,
      message: `Assigned ${createdTests.length} test(s) to sample ${sampleId}.`,
      tests: createdTests,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 6. POST /api/v1/lab/tests/result
exports.enterTestResult = async (req, res) => {
  try {
    await ensureLabSeeds();
    const {
      sampleId,
      parameterName,
      measuredValue,
      unit,
      testingMethod,
      instrumentUsed,
      instrumentId,
      remarks,
      isSimulated = false,
      allowOverwrite = false,
    } = req.body;

    if (!sampleId || !parameterName) {
      return res.status(400).json({
        success: false,
        message: 'sampleId and parameterName are required.',
      });
    }

    const sample = await LabSample.findOne({ sampleId });
    if (!sample) {
      return res.status(404).json({ success: false, message: 'Sample not found.' });
    }

    const instrument = instrumentId ? await Instrument.findOne({ instrumentId }) : null;
    const existingCompleted = await LabTest.findOne({
      sampleId,
      parameterName,
      status: 'Completed',
    });

    const foodStandard = await FoodStandard.findOne({
      category: sample.category,
      parameterName,
      unit,
      verificationStatus: 'Verified',
    });

    const validation = validateTestReading({
      parameterName,
      measuredValue,
      unit,
      instrument,
      hasDuplicate: Boolean(existingCompleted && !allowOverwrite),
      foodStandard,
      isSimulated: Boolean(isSimulated),
    });

    if (!validation.isValidInput) {
      return res.status(400).json({
        success: false,
        message: validation.error,
        validation,
      });
    }

    const meta = PARAMETER_CATALOG[parameterName] || { group: 'Physical', defaultMethod: 'Validated Lab Method' };

    // Update existing pending test if present, else create new record
    let testDoc = await LabTest.findOne({ sampleId, parameterName, status: { $ne: 'Completed' } });
    if (!testDoc) {
      testDoc = new LabTest({
        sampleRef: sample._id,
        sampleId: sample.sampleId,
        parameterName,
        parameterGroup: meta.group,
      });
    }

    testDoc.measuredValue = validation.parsedValue;
    testDoc.unit = unit;
    testDoc.testingMethod = testingMethod || meta.defaultMethod;
    testDoc.instrumentUsed = instrumentUsed || (instrument ? instrument.name : 'Manual Lab Instrument');
    testDoc.instrumentId = instrumentId || null;
    testDoc.testDate = new Date();
    testDoc.technicianId = req.userId || null;
    testDoc.technicianName = (req.user && req.user.username) || sample.technicianName;
    testDoc.referenceStandard = foodStandard
      ? {
          standardId: foodStandard._id,
          regulation: foodStandard.applicableRegulation,
          minValue: foodStandard.minValue,
          maxValue: foodStandard.maxValue,
          unit: foodStandard.unit,
        }
      : { standardId: null, regulation: null, minValue: null, maxValue: null, unit: null };
    testDoc.validationStatus = validation.validationStatus;
    testDoc.status = 'Completed';
    testDoc.isSimulated = Boolean(isSimulated);
    testDoc.remarks = remarks || '';
    testDoc.flags = validation.flags;

    await testDoc.save();

    // Update sample status
    const pendingCount = await LabTest.countDocuments({ sampleId, status: { $ne: 'Completed' } });
    sample.status = pendingCount === 0 ? 'Completed' : 'In Testing';
    await sample.save();

    return res.status(200).json({
      success: true,
      test: testDoc,
      validation,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 7. GET /api/v1/lab/instruments & PATCH calibration
exports.listInstruments = async (req, res) => {
  try {
    await ensureLabSeeds();
    const instruments = await Instrument.find().sort({ instrumentId: 1 });
    return res.status(200).json({ success: true, instruments });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateCalibration = async (req, res) => {
  try {
    const { calibrationStatus, notes } = req.body;
    if (!['Calibrated', 'Calibration Due', 'Out of Calibration'].includes(calibrationStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid calibrationStatus.' });
    }
    const inst = await Instrument.findOneAndUpdate(
      { instrumentId: req.params.instrumentId },
      {
        $set: {
          calibrationStatus,
          ...(calibrationStatus === 'Calibrated' ? { lastCalibratedAt: new Date() } : {}),
          ...(notes !== undefined ? { notes } : {}),
        },
      },
      { new: true }
    );
    if (!inst) return res.status(404).json({ success: false, message: 'Instrument not found.' });
    return res.status(200).json({ success: true, instrument: inst });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 8. POST /api/v1/lab/readings (ESP32 IoT or Simulated Sensor Ingestion)
exports.ingestInstrumentReading = async (req, res) => {
  try {
    await ensureLabSeeds();
    const { instrumentId, sampleId, parameterName, value, unit, isSimulated = false } = req.body;

    if (!instrumentId || !parameterName) {
      return res.status(400).json({
        success: false,
        message: 'instrumentId and parameterName are required.',
      });
    }

    const spec = PARAMETER_CATALOG[parameterName];
    if (spec && !spec.sensorFeasible) {
      return res.status(400).json({
        success: false,
        message: `Parameter "${parameterName}" cannot be measured via ESP32 electronic sensors. Use validated laboratory instruments and manual entry.`,
      });
    }

    const instrument = await Instrument.findOne({ instrumentId });
    let sample = null;
    if (sampleId) {
      sample = await LabSample.findOne({ sampleId });
      if (!sample) {
        return res.status(404).json({ success: false, message: `Sample "${sampleId}" not found.` });
      }
    }

    const foodStandard = sample
      ? await FoodStandard.findOne({
          category: sample.category,
          parameterName,
          unit,
          verificationStatus: 'Verified',
        })
      : null;

    // Duplicate reading check within last 5 seconds with identical value
    const fiveSecAgo = new Date(Date.now() - 5000);
    const recentDup = await InstrumentReading.findOne({
      instrumentId,
      sampleId: sampleId || null,
      parameterName,
      value: Number(value),
      recordedAt: { $gte: fiveSecAgo },
    });

    const validation = validateTestReading({
      parameterName,
      measuredValue: value,
      unit,
      instrument,
      hasDuplicate: Boolean(recentDup),
      foodStandard,
      isSimulated: Boolean(isSimulated),
    });

    if (!validation.isValidInput) {
      return res.status(400).json({ success: false, message: validation.error, validation });
    }

    const reading = await InstrumentReading.create({
      instrumentId,
      sampleId: sampleId || null,
      parameterName,
      value: validation.parsedValue,
      unit,
      isSimulated: Boolean(isSimulated),
      calibrationStatusAtRead: instrument ? instrument.calibrationStatus : 'Unknown',
      validationStatus: validation.validationStatus,
      flags: validation.flags,
    });

    return res.status(201).json({
      success: true,
      reading,
      validation,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.listReadings = async (req, res) => {
  try {
    const filter = {};
    if (req.query.sampleId) filter.sampleId = req.query.sampleId;
    if (req.query.instrumentId) filter.instrumentId = req.query.instrumentId;
    const readings = await InstrumentReading.find(filter).sort({ recordedAt: -1 }).limit(30);
    return res.status(200).json({ success: true, readings });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 9. GET / POST /api/v1/lab/standards
exports.listStandards = async (req, res) => {
  try {
    await ensureLabSeeds();
    const filter = {};
    if (req.query.category) filter.category = req.query.category;
    const standards = await FoodStandard.find(filter).sort({ category: 1, parameterName: 1 });
    return res.status(200).json({ success: true, standards });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.createStandard = async (req, res) => {
  try {
    const std = await FoodStandard.create(req.body);
    return res.status(201).json({ success: true, standard: std });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

// 10. POST /api/v1/lab/reports & GET /api/v1/lab/reports/:sampleId
exports.generateReport = async (req, res) => {
  try {
    const { sampleId, remarks = '' } = req.body;
    if (!sampleId) {
      return res.status(400).json({ success: false, message: 'sampleId is required.' });
    }

    const sample = await LabSample.findOne({ sampleId });
    if (!sample) {
      return res.status(404).json({ success: false, message: 'Sample not found.' });
    }

    const tests = await LabTest.find({ sampleId });
    if (tests.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot generate report: no tests recorded for this sample.',
      });
    }

    const hasOutside = tests.some(t => t.validationStatus === 'Outside configured reference range');
    const hasReview = tests.some(t => t.validationStatus === 'Requires review');
    const hasWithin = tests.some(t => t.validationStatus === 'Within configured reference range');
    const includesSimulatedData = tests.some(t => t.isSimulated);

    let overallStatus = 'Not Evaluated';
    if (hasOutside) overallStatus = 'Outside Configured Reference Limits';
    else if (hasReview) overallStatus = 'Requires Review';
    else if (hasWithin) overallStatus = 'Within Configured Reference Limits';

    const report = await LabReport.create({
      reportId: generateReportId(),
      sampleRef: sample._id,
      sampleId: sample.sampleId,
      sampleName: sample.sampleName,
      category: sample.category,
      overallStatus,
      includesSimulatedData,
      testsSnapshot: tests.map(t => ({
        parameterName: t.parameterName,
        measuredValue: t.measuredValue,
        unit: t.unit,
        testingMethod: t.testingMethod,
        instrumentUsed: t.instrumentUsed,
        validationStatus: t.validationStatus,
        isSimulated: t.isSimulated,
        referenceStandard: t.referenceStandard,
        testDate: t.testDate,
        remarks: t.remarks,
      })),
      technicianName: (req.user && req.user.username) || sample.technicianName,
      generatedBy: req.userId || null,
      remarks,
    });

    return res.status(201).json({ success: true, report });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getReportBySample = async (req, res) => {
  try {
    const report = await LabReport.findOne({ sampleId: req.params.sampleId }).sort({ generatedAt: -1 });
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found for this sample.' });
    }
    return res.status(200).json({ success: true, report });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
