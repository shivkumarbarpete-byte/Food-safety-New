/**
 * productRoutes.js
 * ----------------
 * API endpoints for Healthier Substitutes & Product Recommendations.
 */

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const {
  evaluateNutritionalRisk,
  findHealthierAlternatives,
  seedHealthyAlternativesIfEmpty,
} = require('../services/recommendationService');
const { optionalAuth } = require('../middleware/authMiddleware');

/**
 * POST /api/products/alternatives
 * Evaluates a product's nutritional profile and returns healthier local alternatives
 */
router.post('/alternatives', optionalAuth, async (req, res) => {
  try {
    const {
      product_name = 'Scanned Product',
      category = 'biscuits',
      nutritional_profile = {},
      flagged_additives = [],
      dietary_preferences = [],
      limit = 4,
    } = req.body;

    // 1. Evaluate nutritional health risk of current product
    const riskAssessment = evaluateNutritionalRisk(nutritional_profile, flagged_additives);

    // 2. Fetch curated healthier alternatives in matching category
    const alternativeResults = await findHealthierAlternatives({
      category,
      currentNutrition: nutritional_profile,
      flaggedConcerns: riskAssessment.concerns,
      dietaryPreferences: dietary_preferences,
      limit: parseInt(limit, 10) || 4,
    });

    return res.status(200).json({
      success: true,
      scanned_product: {
        name: product_name,
        category,
        nutritional_profile,
        risk_assessment: riskAssessment,
      },
      healthy_alternatives: alternativeResults.recommendations,
      summary_message: riskAssessment.is_unhealthy
        ? `Found ${alternativeResults.recommendations.length} healthier, lower-sugar/sodium substitutes for "${product_name}".`
        : `"${product_name}" is already relatively balanced, but here are similar clean-eating choices.`
    });
  } catch (error) {
    console.error('Error fetching alternatives:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch recommendations: ' + error.message,
    });
  }
});

/**
 * GET /api/products/alternatives
 * Query-string friendly route for fetching alternatives
 * Example: /api/products/alternatives?category=beverages&sugar=22
 */
router.get('/alternatives', async (req, res) => {
  try {
    const { category = 'biscuits', sugar, sodium, limit = 4 } = req.query;

    const currentNutrition = {
      sugar_g_per_100g: parseFloat(sugar || 0),
      sodium_mg_per_100g: parseFloat(sodium || 0),
    };

    const riskAssessment = evaluateNutritionalRisk(currentNutrition);
    const alternativeResults = await findHealthierAlternatives({
      category,
      currentNutrition,
      limit: parseInt(limit, 10) || 4,
    });

    return res.status(200).json({
      success: true,
      category,
      risk_assessment: riskAssessment,
      recommendations: alternativeResults.recommendations,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * GET /api/products/catalog
 * Lists all certified healthy alternatives in the catalog
 */
router.get('/catalog', async (req, res) => {
  try {
    await seedHealthyAlternativesIfEmpty();
    const { category } = req.query;
    const filter = category ? { category: String(category).toLowerCase() } : {};
    const products = await Product.find(filter).sort({ health_score: -1 });

    return res.status(200).json({
      success: true,
      count: products.length,
      data: products,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

