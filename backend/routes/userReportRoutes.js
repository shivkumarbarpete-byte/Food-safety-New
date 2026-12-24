/**
 * userReportRoutes.js
 * -------------------
 * Personalized Health Insights & Weekly Diet Risk Reporting Endpoints.
 */

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const ScanHistory = require('../models/ScanHistory');
const {
  logUserScan,
  generateWeeklyHealthReport,
} = require('../services/healthReportService');

/**
 * GET /api/user/health-report
 * Generates personalized 7-day Weekly Diet Risk Report & nutritional exposure audit
 */
router.get('/health-report', protect, async (req, res) => {
  try {
    const report = await generateWeeklyHealthReport(req.userId);
    return res.status(200).json({
      success: true,
      report,
    });
  } catch (error) {
    console.error('Health report generation error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate weekly health report: ' + error.message,
    });
  }
});

/**
 * POST /api/user/log-scan
 * Explicitly logs a product scan to user history
 */
router.post('/log-scan', protect, async (req, res) => {
  try {
    const {
      product_name,
      brand,
      category,
      nutritional_values,
      flagged_additives,
      scan_score,
      scan_source,
    } = req.body;

    if (!product_name) {
      return res.status(400).json({ success: false, message: 'Product name is required.' });
    }

    const scanRecord = await logUserScan({
      userId: req.userId,
      product_name,
      brand,
      category,
      nutritional_values,
      flagged_additives,
      scan_score,
      scan_source: scan_source || 'Manual User Log',
    });

    return res.status(201).json({
      success: true,
      message: 'Scan logged to personal diet history successfully.',
      scan_record: scanRecord,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to log scan: ' + error.message,
    });
  }
});

/**
 * GET /api/user/scan-history
 * Retrieves full list of historical scans with pagination
 */
router.get('/scan-history', protect, async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const skip = (page - 1) * limit;

    const [scans, total] = await Promise.all([
      ScanHistory.find({ userId: req.userId })
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit),
      ScanHistory.countDocuments({ userId: req.userId })
    ]);

    return res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit),
      scans,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve scan history: ' + error.message,
    });
  }
});

module.exports = router;

