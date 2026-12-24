/**
 * recallCheckMiddleware.js
 * ------------------------
 * Express middleware that automatically cross-checks any incoming scanned product,
 * brand, batch number, or ingredient payload against the FSSAI Regulatory Recalls Database.
 * Attaches structured recall metadata to `req.recallWarning`.
 */

const { checkProductRecall } = require('../services/recallService');

const recallCrossCheckMiddleware = async (req, res, next) => {
  try {
    const payload = req.body || {};
    const productName = payload.product_name || payload.productName || payload.name;
    const brand = payload.brand || payload.brand_name || payload.manufacturer;
    const batchNumber = payload.batch_number || payload.batchNumber || payload.lot_number;
    const ingredients = payload.ingredients || [];

    // Only run if identifying information is present in the request
    if (productName || brand || batchNumber || (Array.isArray(ingredients) && ingredients.length > 0)) {
      const recallResult = await checkProductRecall({
        productName,
        brand,
        batchNumber,
        ingredients: Array.isArray(ingredients) ? ingredients : [],
      });

      req.recallWarning = recallResult;

      // If a high-priority recall is found, add custom header for frontend awareness
      if (recallResult.is_recalled) {
        res.setHeader('X-Food-Safety-Recall', 'TRUE');
        res.setHeader('X-Recall-Risk', recallResult.risk_level || 'HIGH');
      }
    } else {
      req.recallWarning = { is_recalled: false, warning_triggered: false };
    }

    next();
  } catch (error) {
    console.error('Recall check middleware notice:', error.message);
    req.recallWarning = { is_recalled: false, error: error.message };
    next();
  }
};

module.exports = recallCrossCheckMiddleware;

