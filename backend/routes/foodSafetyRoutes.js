const express = require('express');
const router = express.Router();
const multer = require('multer');
const { parseFoodLabel } = require('../services/geminiService');
const { protect, optionalAuth } = require('../middleware/authMiddleware');
const Review = require('../models/Review');
const User = require('../models/User');
const FoodRecall = require('../models/FoodRecall');
const { evaluatePersonalizedSafety } = require('../services/allergenDietaryEngine');
const { checkProductRecall, seedInitialRecallsIfEmpty } = require('../services/recallService');
const { logUserScan, generateWeeklyHealthReport } = require('../services/healthReportService');
const { findHealthierAlternatives, evaluateNutritionalRisk } = require('../services/recommendationService');
const { PYTHON_ML_URL, MLServiceError } = require('../ml/pythonClient');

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
          name: req.body.product_name || `${scanType === 'spoilage' ? 'Produce Spoilage Scan' : scanType === 'audit' ? 'Label Audit' : 'Freshness Detection'} - ${new Date().toLocaleDateString()}`,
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
 * 1. AI-Powered Spoilage & Freshness Detection Endpoint (Proxy to FastAPI ML Service)
 */
router.post('/detect-spoilage', optionalAuth, async (req, res) => {
  return forwardMultipartToML('/detect-spoilage', req, res, true, 'spoilage');
});

/**
 * 2. Personalized Allergen & Dietary Cross-Reference Endpoint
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
    const activeUserId = req.userId || (req.user && req.user._id);

    if (activeUserId) {
      try {
        const dbUser = await User.findById(activeUserId).select('username allergens dietaryPreferences customBlockedIngredients');
        if (dbUser) {
          activeProfile = {
            allergens: dbUser.allergens || [],
            dietaryPreferences: dbUser.dietaryPreferences || [],
            customBlockedIngredients: dbUser.customBlockedIngredients || [],
          };
        }
      } catch (err) {
        console.warn('Could not retrieve DB user profile for allergy check:', err.message);
      }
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
 * 3. FSSAI Compliance & Standards Verification Endpoint
 * Forwards to FastAPI ML Service /api/compliance/verify and enriches with DB recall check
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
      console.warn('ML Compliance endpoint direct fetch error, falling back:', mlErr.message);
    }

    // Simultaneously cross-check Regulatory Recalls Database
    const recallCheck = await checkProductRecall({
      productName: payload.product_name,
      brand: payload.brand,
      batchNumber: payload.batch_number,
      ingredients: payload.ingredients || [],
    });

    const combinedResponse = {
      success: true,
      compliance_report: complianceData,
      recall_audit: recallCheck,
    };

    return res.status(200).json(combinedResponse);
  } catch (error) {
    console.error('FSSAI Compliance Verification Error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Compliance verification failed: ' + error.message,
    });
  }
});

/**
 * 4. Regulatory Alerts & Food Recalls Check Endpoint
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

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Recall check route error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify recall database: ' + error.message,
    });
  }
});

/**
 * 5. List All Active Statutory Recalls & Alerts
 */
router.get('/recalls', async (req, res) => {
  try {
    await seedInitialRecallsIfEmpty();
    const { status, risk_level } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (risk_level) filter.risk_level = risk_level;

    const recalls = await FoodRecall.find(filter).sort({ alert_date: -1 }).limit(50);
    return res.status(200).json({
      success: true,
      count: recalls.length,
      data: recalls,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve recalls: ' + error.message });
  }
});

/**
 * 6. Gemini Vision API Endpoint: Smart Label Parsing & Safety Audit
 * Enhanced to automatically cross-reference both Allergens AND the Regulatory Recalls Database
 */
router.post('/audit-label', optionalAuth, upload.single('labelImage'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Please upload an image file (field: labelImage)' });
    }

    const result = await parseFoodLabel(req.file.buffer, req.file.mimetype);

    // 1. Personalized Allergy Check
    let personalizedAssessment = null;
    const activeUserId = req.userId || (req.user && req.user._id);

    if (activeUserId && result.ingredients && result.ingredients.length > 0) {
      try {
        const dbUser = await User.findById(activeUserId);
        if (dbUser) {
          personalizedAssessment = evaluatePersonalizedSafety(result.ingredients, dbUser);
        }
      } catch (userErr) {
        console.warn('Could not run personalized check on label ingredients:', userErr.message);
      }
    }

    // 2. Automatic Regulatory Recalls Cross-Check
    let recallWarning = null;
    try {
      recallWarning = await checkProductRecall({
        productName: result.product_name,
        brand: result.brand || result.manufacturer,
        batchNumber: result.batch_number,
        ingredients: result.ingredients || [],
      });
    } catch (recallErr) {
      console.warn('Could not check recall database during label audit:', recallErr.message);
    }

    // 3. Healthier Alternatives Recommendation
    let healthierAlternatives = [];
    try {
      const altResult = await findHealthierAlternatives({
        category: result.product_name || 'snacks',
        flaggedConcerns: result.flagged_additives || [],
        limit: 3,
      });
      healthierAlternatives = altResult.recommendations || [];
    } catch (altErr) {
      console.warn('Could not fetch healthy alternatives during label audit:', altErr.message);
    }

    // 4. Persist scan to MongoDB and Log User Diet History if authenticated
    if (activeUserId) {
      try {
        const isSafe = (
          result.safety_risk_level === 'Low' &&
          (!personalizedAssessment || personalizedAssessment.is_safe) &&
          (!recallWarning || !recallWarning.is_recalled)
        ) ? 1 : 0;

        const score = recallWarning && recallWarning.is_recalled ? 15 : (result.safety_risk_level === 'Low' ? 90 : 50);

        await Review.create({
          userId: activeUserId,
          name: result.product_name || `Label Audit - ${new Date().toLocaleDateString()}`,
          cat: 'Packaged Food',
          verdict: (recallWarning && recallWarning.is_recalled) ? 'RECALLED_ITEM' : (isSafe ? 'Safe' : 'Attention Required'),
          score: score,
          safe: isSafe,
          origin: 'Gemini Vision AI Audit',
          notes: JSON.stringify({
            additives: result.flagged_additives,
            allergens: result.allergens,
            personalized: personalizedAssessment ? personalizedAssessment.warning_flags : null,
            recall_alert: recallWarning && recallWarning.is_recalled ? recallWarning.alert_message : null,
          }),
        });

        // Log to ScanHistory for 7-day Diet Risk calculations
        await logUserScan({
          userId: activeUserId,
          product_name: result.product_name || 'Packaged Item',
          brand: result.brand || 'Audited Brand',
          category: 'Packaged Food',
          flagged_additives: result.flagged_additives || [],
          scan_score: score,
          scan_source: 'Gemini Label Audit',
        });
      } catch (dbErr) {
        console.error('Failed to save Gemini audit to MongoDB:', dbErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      data: result,
      personalized_assessment: personalizedAssessment,
      recall_audit: recallWarning,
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
 * 7. Alias: Fetch Healthier Alternatives via Safety Route
 */
router.post('/alternatives', async (req, res) => {
  try {
    const { category, nutritional_profile, flagged_additives, limit } = req.body;
    const result = await findHealthierAlternatives({
      category: category || 'snacks',
      currentNutrition: nutritional_profile || {},
      flaggedConcerns: flagged_additives || [],
      limit: parseInt(limit, 10) || 4,
    });
    return res.status(200).json({ success: true, ...result });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

/**
 * 8. Alias: Weekly Health Report via Safety Route
 */
router.get('/health-report', protect, async (req, res) => {
  try {
    const report = await generateWeeklyHealthReport(req.userId);
    return res.status(200).json({ success: true, report });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

/**
 * 9. Legacy YOLOv8 Freshness & Spoilage Detection Endpoint
 */
router.post('/detect-freshness', optionalAuth, async (req, res) => {
  return forwardMultipartToML('/detect-freshness', req, res, true, 'detection');
});

/**
 * 10. YOLOv8 Fast Canvas Frame Detection
 */
router.post('/detect-frame', async (req, res) => {
  return forwardMultipartToML('/api/v1/detect/frame', req, res, false, 'frame');
});

module.exports = router;
