/**
 * labMode.test.js
 * ---------------
 * Unit tests for Laboratory Mode validation, RBAC, calibration checks,
 * ESP32 sensor feasibility, and verified reference standard comparison.
 * Run: node --test backend/tests/labMode.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PARAMETER_CATALOG,
  CATEGORY_DEFAULT_PARAMETERS,
  validateTestReading,
} = require('../services/labValidationService');
const { requireRole } = require('../middleware/authMiddleware');

const VERIFIED_DAIRY_PH_STD = {
  category: 'Dairy',
  parameterName: 'pH',
  minValue: 6.5,
  maxValue: 6.8,
  unit: 'pH',
  applicableRegulation: 'FSSAI Dairy Reference',
  verificationStatus: 'Verified',
};

test('Valid numeric reading within verified reference standard passes', () => {
  const res = validateTestReading({
    parameterName: 'pH',
    measuredValue: 6.65,
    unit: 'pH',
    instrument: { instrumentId: 'PH-METER-01', calibrationStatus: 'Calibrated' },
    foodStandard: VERIFIED_DAIRY_PH_STD,
  });
  assert.equal(res.isValidInput, true);
  assert.equal(res.validationStatus, 'Within configured reference range');
});

test('Abnormal reading outside verified reference standard is flagged Outside configured reference range', () => {
  const res = validateTestReading({
    parameterName: 'pH',
    measuredValue: 5.8,
    unit: 'pH',
    instrument: { instrumentId: 'PH-METER-01', calibrationStatus: 'Calibrated' },
    foodStandard: VERIFIED_DAIRY_PH_STD,
  });
  assert.equal(res.isValidInput, true);
  assert.equal(res.validationStatus, 'Outside configured reference range');
});

test('Invalid numerical values are rejected', () => {
  const res = validateTestReading({
    parameterName: 'pH',
    measuredValue: 'abc',
    unit: 'pH',
  });
  assert.equal(res.isValidInput, false);
  assert.ok(res.error.includes('Invalid numeric value'));
});

test('Missing units are rejected', () => {
  const res = validateTestReading({
    parameterName: 'Moisture',
    measuredValue: 10.5,
    unit: '',
  });
  assert.equal(res.isValidInput, false);
  assert.ok(res.error.includes('Unit is required'));
});

test('Unit mismatch is rejected (e.g. °C for Moisture)', () => {
  const res = validateTestReading({
    parameterName: 'Moisture',
    measuredValue: 10.5,
    unit: '°C',
  });
  assert.equal(res.isValidInput, false);
  assert.ok(res.error.includes('Invalid unit'));
});

test('Out-of-calibration instrument forces Requires review status', () => {
  const res = validateTestReading({
    parameterName: 'pH',
    measuredValue: 6.65,
    unit: 'pH',
    instrument: { instrumentId: 'PH-METER-01', calibrationStatus: 'Out of Calibration' },
    foodStandard: VERIFIED_DAIRY_PH_STD,
  });
  assert.equal(res.isValidInput, true);
  assert.equal(res.validationStatus, 'Requires review');
  assert.ok(res.flags.some(f => f.includes('Out of Calibration')));
});

test('Duplicate reading forces Requires review status with duplicate flag', () => {
  const res = validateTestReading({
    parameterName: 'pH',
    measuredValue: 6.65,
    unit: 'pH',
    hasDuplicate: true,
    foodStandard: VERIFIED_DAIRY_PH_STD,
  });
  assert.equal(res.isValidInput, true);
  assert.equal(res.validationStatus, 'Requires review');
  assert.ok(res.flags.some(f => f.includes('Duplicate reading')));
});

test('Simulated ESP32 reading is clearly tagged as SIMULATED', () => {
  const res = validateTestReading({
    parameterName: 'Temperature',
    measuredValue: 4.2,
    unit: '°C',
    instrument: { instrumentId: 'ESP32-LAB-01', calibrationStatus: 'Calibrated' },
    isSimulated: true,
  });
  assert.equal(res.isValidInput, true);
  assert.equal(res.validationStatus, 'Not evaluated'); // no standard provided
  assert.ok(res.flags.some(f => f.includes('SIMULATED READING')));
});

test('Unverified or missing reference standard never invents a limit and returns Not evaluated', () => {
  const res = validateTestReading({
    parameterName: 'Protein',
    measuredValue: 12.5,
    unit: 'g/100g',
    foodStandard: { verificationStatus: 'Unverified / Pending', minValue: 10, maxValue: 20, unit: 'g/100g' },
  });
  assert.equal(res.validationStatus, 'Not evaluated');
});

test('Sensor feasibility blocks ESP32 from claiming to measure Protein/Fat/Sugar/Heavy metals', () => {
  assert.equal(PARAMETER_CATALOG.pH.sensorFeasible, true);
  assert.equal(PARAMETER_CATALOG.Temperature.sensorFeasible, true);
  assert.equal(PARAMETER_CATALOG.Protein.sensorFeasible, false);
  assert.equal(PARAMETER_CATALOG.Fat.sensorFeasible, false);
  assert.equal(PARAMETER_CATALOG.Sugar.sensorFeasible, false);
  assert.equal(PARAMETER_CATALOG['Heavy metal analysis'].sensorFeasible, false);
  assert.ok(Array.isArray(CATEGORY_DEFAULT_PARAMETERS.Dairy));
});

test('RBAC requireRole denies consumer access to lab endpoints and allows lab_technician', () => {
  const mw = requireRole('lab_technician', 'admin');

  let deniedStatus = null;
  mw({ user: { role: 'consumer' } }, { status: (s) => { deniedStatus = s; return { json: () => {} }; } }, () => {});
  assert.equal(deniedStatus, 403);

  let nextCalled = false;
  mw({ user: { role: 'lab_technician' } }, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});
