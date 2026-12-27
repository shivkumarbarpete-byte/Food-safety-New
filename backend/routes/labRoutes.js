/**
 * labRoutes.js
 * ------------
 * Role-protected API routes for Laboratory Management System (/api/v1/lab).
 */

const express = require('express');
const router = express.Router();
const { protect, requireRole, protectDeviceOrLab } = require('../middleware/authMiddleware');
const labController = require('../controllers/labController');

const labAuth = [protect, requireRole('lab_technician', 'admin')];

// Dashboard
router.get('/dashboard', ...labAuth, labController.getDashboard);

// Samples
router.post('/samples', ...labAuth, labController.registerSample);
router.get('/samples', ...labAuth, labController.listSamples);
router.get('/samples/:sampleId', ...labAuth, labController.getSampleDetails);

// Test Assignment & Result Entry
router.post('/tests/assign', ...labAuth, labController.assignTests);
router.post('/tests/result', ...labAuth, labController.enterTestResult);

// Instruments & Calibration
router.get('/instruments', ...labAuth, labController.listInstruments);
router.patch('/instruments/:instrumentId/calibration', ...labAuth, labController.updateCalibration);

// ESP32 / Instrument Readings (Device API Key OR Authenticated Lab Technician)
router.post('/readings', protectDeviceOrLab, labController.ingestInstrumentReading);
router.get('/readings', ...labAuth, labController.listReadings);

// Verified FSSAI Reference Standards
router.get('/standards', ...labAuth, labController.listStandards);
router.post('/standards', protect, requireRole('admin'), labController.createStandard);

// Laboratory Reports
router.post('/reports', ...labAuth, labController.generateReport);
router.get('/reports/:sampleId', ...labAuth, labController.getReportBySample);

module.exports = router;
