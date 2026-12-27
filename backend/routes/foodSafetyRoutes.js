const express = require('express');
const router = express.Router();
const multer = require('multer');
const { parseFoodLabel } = require('../services/geminiService');
const { optionalAuth } = require('../middleware/authMiddleware');
const Review = require('../models/Review');
const User = require('../models/User');
const FoodRecall = require('../models/FoodRecall');
const { evaluatePersonalizedSafety } = require('../services/allergenDietaryEngine');
const { checkProductRecall, seedInitialRecallsIfEmpty } = require('../services/recallService');
const { logUserScan } = require('../services/healthReportService');
const { findHealthierAlternatives } = require('../services/recommendationService');
const { evaluateAudit } = require('../services/auditEngine');
const { PYTHON_ML_URL } = require('../ml/pythonClient');

// Memory storage for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
});

/**
 * Helper to forward multipart/form-data directly to Python ML Service
 */
async function forwardMultipartToML(path, req, res, saveToDb = false, scanType = 'detection') {
  try {
    const mlTargetUrl = `${PYTHON_ML_URL}${path}`;

    const headers = {};
    if (req.headers['content-type']) {
      headers['content-type'] = req.headers['content-type'];
    }

    const response = await fetch(mlTargetUrl, {
      method: 'POST',
      headers: headers,
      body: req,
      duplex: 'half',
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    // Optionally save scan result to MongoDB if user is authenticated
    const activeUserId = (req.user && req.user._id) || req.userId;
    if (saveToDb && activeUserId) {
      try {
        const isSafe = (data.freshness_status === 'Fresh' || data.verdict_code === 'safe' || (data.summary && data.summary.status === 'safe')) ? 1 : 0;
        const score = data.confidence_percentage || data.safety_score || (data.summary && data.summary.safety_score) || (isSafe ? 90 : 25);
        const verdict = data.freshness_status || data.verdict || (data.summary && data.summary.verdict) || (isSafe ? 'Safe' : 'Unsafe');

        await Review.create({
          userId: activeUserId,
          name: req.body.product_name || `${scanType === 'spoilage' ? 'Produce Spoilage Scan' : 'Freshness Detection'} - ${new Date().toLocaleDateString()}`,
          cat: req.body.category || 'Fresh Produce',
          verdict: verdict,
          score: Math.round(score),
          safe: isSafe,
          origin: `Automated AI Scan (${scanType})`,
          notes: JSON.stringify(data.visual_advice || data.recommendations || data.regulatory_flags || data.detections || []),
        });
      } catch (dbErr) {
        console.error('Failed to log scan to MongoDB:', dbErr.message);
      }
    }

    return res.status(200).json(data);
  } catch (error) {
    console.error(`Error communicating with ML microservice at ${path}:`, error.message);
    return res.status(503).json({
      message: 'ML Service is unreachable or processing failed',
      error: error.message,
    });
  }
}

/**
 * Helper: load user profile if authenticated
 */
async function resolveUserProfile(req) {
  const activeUserId = req.userId || (req.user && req.user._id);
  if (!activeUserId) return { activeUserId: null, userProfile: null };
  try {
    const dbUser = await User.findById(activeUserId).select('username allergens dietaryPreferences customBlockedIngredients');
    return { activeUserId, userProfile: dbUser || null };
  } catch (err) {
    console.warn('Could not load user profile:', err.message);
    return { activeUserId, userProfile: null };
  }
}

/**
 * 1. Unified Safety Audit Endpoint (Barcode, Manual Form, Questionnaire, Merged Sources)
 * POST /api/v1/audit
 */
router.post('/audit', optionalAuth, async (req, res) => {
  try {
    const {
      labelData = null,
      barcodeData = null,
      manualData = null,
      questionnairePenalty = 0,
      packagingObservations = [],
    } = req.body || {};

    const { activeUserId, userProfile } = await resolveUserProfile(req);

    // Determine product identifiers for recall check (label > barcode > manual)
    const primarySource = labelData || barcodeData || manualData || {};
    const recallResult = await checkProductRecall({
      productName: primarySource.product_name,
      brand: primarySource.brand,
      batchNumber: primarySource.batch_number,
      ingredients: primarySource.ingredients || [],
    });

    const audit = evaluateAudit({
      labelData,
      barcodeData,
      manualData,
      questionnairePenalty,
      packagingObservations,
      userProfile,
      recallResult,
    });

    // Fetch healthier alternatives if category or product name is known
    let healthierAlternatives = [];
    if (audit.product_name || audit.category) {
      try {
        const altResult = await findHealthierAlternatives({
          category: audit.category || audit.product_name || 'snacks',
          currentNutrition: audit.nutrition || {},
          flaggedConcerns: audit.additives.map(a => a.code),
          limit: 3,
        });
        healthierAlternatives = altResult.recommendations || [];
      } catch (altErr) {
        console.warn('Alternatives lookup warning:', altErr.message);
      }
    }

    // Persist scan if authenticated and score was computed
    if (activeUserId && audit.safety_score !== null) {
      try {
        await logUserScan({
          userId: activeUserId,
          product_name: audit.product_name || 'Scanned Product',
          brand: audit.brand || 'Unspecified Brand',
          category: audit.category || 'Packaged Food',
          nutritional_values: audit.nutrition || {},
          flagged_additives: audit.additives.map(a => a.code),
          scan_score: audit.safety_score,
          scan_source: audit.sources.join('+') || 'Unified Audit',
        });
      } catch (logErr) {
        console.warn('Scan history log warning:', logErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      audit,
      healthy_alternatives: healthierAlternatives,
    });
  } catch (error) {
    console.error('Unified audit error:', error);
    return res.status(500).json({
      success: false,
      message: 'Audit evaluation failed: ' + error.message,
    });
  }
});

/**
 * 2. Gemini Vision Extraction + Unified Audit Endpoint
 * POST /api/v1/audit-label
 */
router.post('/audit-label', optionalAuth, upload.single('labelImage'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Please upload an image file (field: labelImage)' });
    }

    const extracted = await parseFoodLabel(req.file.buffer, req.file.mimetype);
    const { activeUserId, userProfile } = await resolveUserProfile(req);

    // Optional barcodeData passed alongside label for mismatch detection
    let barcodeData = null;
    if (req.body && req.body.barcodeData) {
      try {
        barcodeData = typeof req.body.barcodeData === 'string' ? JSON.parse(req.body.barcodeData) : req.body.barcodeData;
      } catch (_) {
        barcodeData = null;
      }
    }

    const recallResult = await checkProductRecall({
      productName: extracted.product_name,
      brand: extracted.brand,
      ingredients: extracted.ingredients || [],
    });

    const audit = evaluateAudit({
      labelData: extracted,
      barcodeData,
      userProfile,
      recallResult,
    });

    let healthierAlternatives = [];
    if (audit.product_name || audit.category) {
      try {
        const altResult = await findHealthierAlternatives({
          category: audit.category || audit.product_name || 'snacks',
          currentNutrition: audit.nutrition || {},
          flaggedConcerns: audit.additives.map(a => a.code),
          limit: 3,
        });
        healthierAlternatives = altResult.recommendations || [];
      } catch (altErr) {
        console.warn('Could not fetch healthy alternatives during label audit:', altErr.message);
      }
    }

    if (activeUserId && audit.safety_score !== null) {
      try {
        const isSafe = audit.verdict_code === 'safe' ? 1 : 0;
        await Review.create({
          userId: activeUserId,
          name: audit.product_name || `Label Audit - ${new Date().toLocaleDateString()}`,
          cat: audit.category || 'Packaged Food',
          verdict: audit.recall_audit?.is_recalled ? 'RECALLED_ITEM' : audit.verdict,
          score: audit.safety_score,
          safe: isSafe,
          origin: 'Gemini Vision Extraction + Audit Engine',
          notes: JSON.stringify({
            additives: audit.additives,
            allergens: audit.allergens,
            flags: audit.regulatory_flags,
          }),
        });

        await logUserScan({
          userId: activeUserId,
          product_name: audit.product_name || 'Packaged Item',
          brand: audit.brand || 'Audited Brand',
          category: audit.category || 'Packaged Food',
          nutritional_values: audit.nutrition || {},
          flagged_additives: audit.additives.map(a => a.code),
          scan_score: audit.safety_score,
          scan_source: 'Gemini Label Audit',
        });
      } catch (dbErr) {
        console.error('Failed to save Gemini audit to MongoDB:', dbErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      extracted,
      barcode_detected: extracted.barcode_number || null,
      audit,
      healthy_alternatives: healthierAlternatives,
    });
  } catch (err) {
    console.error('Label audit error:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Failed to parse label: ' + err.message,
    });
  }
});

/**
 * 3. AI-Powered Spoilage & Freshness Detection Endpoint (Proxy to FastAPI ML Service)
 */
router.post('/detect-spoilage', optionalAuth, async (req, res) => {
  return forwardMultipartToML('/detect-spoilage', req, res, true, 'spoilage');
});

/**
 * 4. Personalized Allergen & Dietary Cross-Reference Endpoint
 */
router.post('/check-allergens', optionalAuth, async (req, res) => {
  try {
    const { ingredients, custom_profile } = req.body;

    if (!ingredients || !Array.isArray(ingredients) || ingredients.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of parsed ingredient strings (field: ingredients).',
      });
    }

    let activeProfile = custom_profile || {};
    const { activeUserId, userProfile } = await resolveUserProfile(req);
    if (userProfile) {
      activeProfile = {
        allergens: userProfile.allergens || [],
        dietaryPreferences: userProfile.dietaryPreferences || [],
        customBlockedIngredients: userProfile.customBlockedIngredients || [],
      };
    }

    const evaluation = evaluatePersonalizedSafety(ingredients, activeProfile);

    return res.status(200).json({
      success: true,
      evaluated_for: {
        is_authenticated_user: !!activeUserId,
        allergens_checked: (activeProfile.allergens || []).map(a => typeof a === 'string' ? a : a.name),
        dietary_preferences: activeProfile.dietaryPreferences || [],
      },
      evaluation,
    });
  } catch (err) {
    console.error('Allergen evaluation error:', err);
    return res.status(500).json({
      success: false,
      message: 'Allergen cross-referencing failed: ' + err.message,
    });
  }
});

/**
 * 5. FSSAI Compliance & Standards Verification Endpoint
 */
router.post('/compliance/verify', optionalAuth, async (req, res) => {
  try {
    const payload = req.body || {};
    const mlTargetUrl = `${PYTHON_ML_URL}/api/compliance/verify`;

    let complianceData = null;
    try {
      const mlResponse = await fetch(mlTargetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      complianceData = await mlResponse.json();
    } catch (mlErr) {
      console.warn('ML Compliance endpoint direct fetch error:', mlErr.message);
    }

    const recallCheck = await checkProductRecall({
      productName: payload.product_name,
      brand: payload.brand,
      batchNumber: payload.batch_number,
      ingredients: payload.ingredients || [],
    });

    return res.status(200).json({
      success: true,
      compliance_report: complianceData,
      recall_audit: recallCheck,
    });
  } catch (error) {
    console.error('FSSAI Compliance Verification Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Compliance verification failed: ' + error.message,
    });
  }
});

/**
 * 6. Regulatory Alerts & Food Recalls Check Endpoint
 */
router.post('/check-recall', async (req, res) => {
  try {
    const { product_name, brand, batch_number, ingredients } = req.body;
    const result = await checkProductRecall({
      productName: product_name,
      brand,
      batchNumber: batch_number,
      ingredients: Array.isArray(ingredients) ? ingredients : [],
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to verify recall database: ' + error.message,
    });
  }
});

/**
 * 7. List All Active Statutory Recalls & Alerts
 */
router.get('/recalls', async (req, res) => {
  try {
    await seedInitialRecallsIfEmpty();
    const { status, risk_level } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (risk_level) filter.risk_level = risk_level;

    const recalls = await FoodRecall.find(filter).sort({ alert_date: -1 }).limit(50);
    return res.status(200).json({ success: true, count: recalls.length, data: recalls });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve recalls: ' + error.message });
  }
});

/**
 * 8. Legacy YOLOv8 Freshness & Spoilage Detection Endpoints
 */
router.post('/detect-freshness', optionalAuth, async (req, res) => {
  return forwardMultipartToML('/detect-freshness', req, res, true, 'detection');
});

router.post('/detect-frame', async (req, res) => {
  return forwardMultipartToML('/api/v1/detect/frame', req, res, false, 'frame');
});

module.exports = router;
