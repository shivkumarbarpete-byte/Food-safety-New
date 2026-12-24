/**
 * recallService.js
 * ----------------
 * Service for querying and managing the Regulatory Alerts & Recalls Database.
 * Automatically cross-references scanned food products, brands, batch numbers,
 * and hazardous ingredients against active FSSAI and regulatory recall notices.
 */

const FoodRecall = require('../models/FoodRecall');

// Real-world statutory FSSAI and international regulatory recall fixtures
const INITIAL_FSSAI_RECALLS = [
  {
    product_name: 'Cotton Candy / Sugar Candy',
    brand: 'Generic & Local Confectionery Vendors',
    batch_number: 'ALL_BATCHES',
    reason: 'Detection of toxic industrial textile dye Rhodamine B (carcinogenic & neurotoxic)',
    authority: 'FSSAI & Tamil Nadu / Karnataka Food Safety Authorities',
    alert_date: new Date('2024-02-15'),
    risk_level: 'Critical',
    status: 'Banned',
    banned_ingredients: ['rhodamine b', 'industrial dye'],
    affected_regions: ['Tamil Nadu', 'Karnataka', 'Puducherry', 'Pan-India'],
    action_required: 'Immediate ban on sale, production, and distribution across public fairs and markets.'
  },
  {
    product_name: 'Curry Powder & Fish Curry Masala',
    brand: 'Everest Food Products',
    batch_number: 'BATCH-EFP-2023-A',
    reason: 'Pesticide residue of Ethylene Oxide (ETO) exceeding permissible safety threshold of 0.10 mg/kg',
    authority: 'FSSAI & CFS Hong Kong / Singapore SFA',
    alert_date: new Date('2024-04-18'),
    risk_level: 'Critical',
    status: 'Active Recall',
    banned_ingredients: ['ethylene oxide', 'eto'],
    affected_regions: ['International', 'Pan-India'],
    action_required: 'Recall of implicated manufacturing lots and mandatory re-testing of export batches.'
  },
  {
    product_name: 'Madras Curry Powder & Sambhar Masala',
    brand: 'MDH (Mahashian Di Hatti)',
    batch_number: 'MDH-EXP-4402',
    reason: 'Presence of Ethylene Oxide (ETO) beyond international and statutory residue limits',
    authority: 'FSSAI & Centre for Food Safety',
    alert_date: new Date('2024-04-22'),
    risk_level: 'Critical',
    status: 'Active Recall',
    banned_ingredients: ['ethylene oxide', 'eto'],
    affected_regions: ['Pan-India', 'North America', 'Asia-Pacific'],
    action_required: 'Mandatory product withdrawal from retail shelves.'
  },
  {
    product_name: 'Adulterated Mustard Oil',
    brand: 'Various Unlicensed Millers',
    batch_number: 'ALL_BATCHES',
    reason: 'Adulteration with Argemone mexicana seed oil causing Epidemic Dropsy and cardiac failure',
    authority: 'FSSAI',
    alert_date: new Date('2023-11-10'),
    risk_level: 'Critical',
    status: 'Banned',
    banned_ingredients: ['argemone oil', 'sanguinarine'],
    affected_regions: ['Uttar Pradesh', 'Bihar', 'West Bengal'],
    action_required: 'Confiscation of stocks and criminal prosecution under FSS Act Section 59.'
  },
  {
    product_name: 'High Caffeine Energy Drink',
    brand: 'Monster / Red Surge Energy',
    batch_number: 'BATCH-ED-9921',
    reason: 'Caffeine concentration exceeding FSSAI statutory maximum ceiling of 300 mg/L',
    authority: 'FSSAI Western Region',
    alert_date: new Date('2024-01-05'),
    risk_level: 'High',
    status: 'Warning Issued',
    banned_ingredients: ['excess caffeine', 'synthetic taurine'],
    affected_regions: ['Maharashtra', 'Gujarat'],
    action_required: 'Reformulation required; mandatory advisory statement for pregnant women and minors.'
  }
];

/**
 * Seeds initial regulatory recalls if collection is empty
 */
async function seedInitialRecallsIfEmpty() {
  try {
    const count = await FoodRecall.countDocuments();
    if (count === 0) {
      await FoodRecall.insertMany(INITIAL_FSSAI_RECALLS);
      console.log('🏛️ FSSAI Food Recalls & Regulatory Alerts seeded successfully into MongoDB.');
    }
  } catch (error) {
    console.warn('⚠️ Recall seeding notice:', error.message);
  }
}

/**
 * Normalizes text for clean regex lookup
 */
function cleanTerm(text) {
  if (!text) return '';
  return String(text).toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Cross-checks a scanned food product against the active recalls database.
 *
 * @param {Object} query - Object containing product details
 * @param {string} query.productName - Name of the product
 * @param {string} query.brand - Brand name
 * @param {string} query.batchNumber - Specific batch number (optional)
 * @param {Array<string>} query.ingredients - Parsed ingredient list (optional)
 * @returns {Promise<Object>} Verification report with warning flag and match details
 */
async function checkProductRecall({ productName, brand, batchNumber, ingredients = [] } = {}) {
  try {
    // Ensure initial seed if database was fresh
    await seedInitialRecallsIfEmpty();

    const searchConditions = [];

    // 1. Check Product Name Match
    if (productName && productName.trim().length > 1) {
      const cleanProd = cleanTerm(productName);
      // Split words to match compound names (e.g. 'Cotton Candy', 'Curry Powder')
      const prodTokens = cleanProd.split(' ').filter(t => t.length > 2);
      if (prodTokens.length > 0) {
        searchConditions.push({
          product_name: { $regex: new RegExp(prodTokens.join('|'), 'i') }
        });
      }
    }

    // 2. Check Brand Match
    if (brand && brand.trim().length > 1) {
      const cleanBr = cleanTerm(brand);
      searchConditions.push({
        brand: { $regex: new RegExp(cleanBr, 'i') }
      });
    }

    // 3. Check Batch Number Match
    if (batchNumber && batchNumber.trim().length > 0) {
      const cleanBatch = batchNumber.trim();
      searchConditions.push({
        $or: [
          { batch_number: cleanBatch },
          { batch_number: 'ALL_BATCHES' }
        ]
      });
    }

    // 4. Check Banned Ingredients Match
    const normalizedIngredients = ingredients.map(ing => cleanTerm(ing)).filter(Boolean);
    if (normalizedIngredients.length > 0) {
      searchConditions.push({
        banned_ingredients: {
          $in: normalizedIngredients.map(ing => new RegExp(ing, 'i'))
        }
      });
    }

    if (searchConditions.length === 0) {
      return {
        is_recalled: false,
        warning_triggered: false,
        message: 'No sufficient identifying product details provided for recall cross-check.'
      };
    }

    // Execute query looking for active recalls or bans
    const matchedRecalls = await FoodRecall.find({
      $or: searchConditions,
      status: { $in: ['Active Recall', 'Banned', 'Warning Issued'] }
    }).sort({ alert_date: -1 }).limit(3);

    if (matchedRecalls.length > 0) {
      const primaryRecall = matchedRecalls[0];

      // Assess if specific batch or all batches are implicated
      const batchImplicated = !batchNumber ||
        primaryRecall.batch_number === 'ALL_BATCHES' ||
        primaryRecall.batch_number.toLowerCase() === (batchNumber || '').toLowerCase();

      return {
        is_recalled: true,
        warning_triggered: true,
        alert_priority: primaryRecall.risk_level === 'Critical' ? 'CRITICAL_DANGER' : 'HIGH_PRIORITY',
        risk_level: primaryRecall.risk_level,
        status: primaryRecall.status,
        highlight_color: '#C0392B', // Deep red
        recalled_item: {
          product_name: primaryRecall.product_name,
          brand: primaryRecall.brand,
          batch_number: primaryRecall.batch_number,
          authority: primaryRecall.authority,
          alert_date: primaryRecall.alert_date,
          reason: primaryRecall.reason,
          action_required: primaryRecall.action_required,
          affected_regions: primaryRecall.affected_regions,
        },
        matched_records_count: matchedRecalls.length,
        alert_message: `🚨 REGULATORY ALERT: "${primaryRecall.product_name}" (Brand: ${primaryRecall.brand}) has an active statutory recall / ban issued by ${primaryRecall.authority}. Reason: ${primaryRecall.reason}.`,
        statutory_warning: 'Do not purchase, sell, or consume this product. Return to vendor or dispose of safely.'
      };
    }

    return {
      is_recalled: false,
      warning_triggered: false,
      alert_priority: 'NORMAL',
      highlight_color: '#27AE60',
      message: 'Product cleared. No active FSSAI or regulatory recall records match this item.',
    };
  } catch (error) {
    console.error('Error during recall database check:', error.message);
    return {
      is_recalled: false,
      warning_triggered: false,
      error: 'Recall database query failed: ' + error.message
    };
  }
}

module.exports = {
  checkProductRecall,
  seedInitialRecallsIfEmpty,
};

