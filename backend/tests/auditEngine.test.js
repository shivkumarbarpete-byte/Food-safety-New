/**
 * auditEngine.test.js
 * -------------------
 * Unit tests for backend/services/auditEngine.js using Node's built-in assert/test runner.
 * Run: node --test backend/tests/auditEngine.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateAudit } = require('../services/auditEngine');

const FIXED_NOW = new Date('2026-12-26T00:00:00Z');

test('Expired product is always Unsafe regardless of clean ingredients', () => {
  const result = evaluateAudit({
    labelData: {
      product_name: 'Organic Oats',
      expiry_date: '01/12/2026', // expired before 2026-12-26
      ingredients: ['100% Whole Grain Oats'],
    },
    referenceNow: FIXED_NOW,
  });

  assert.equal(result.verdict, 'Unsafe');
  assert.equal(result.verdict_code, 'unsafe');
  assert.ok(result.safety_score < 45);
  assert.equal(result.dates.is_expired, true);
});

test('Recalled product is always Unsafe even with valid date and clean ingredients', () => {
  const result = evaluateAudit({
    labelData: {
      product_name: 'Curry Powder',
      expiry_date: '01/12/2027',
      ingredients: ['Coriander', 'Turmeric', 'Chili'],
    },
    recallResult: {
      is_recalled: true,
      warning_triggered: true,
      alert_message: 'Active FSSAI recall for Ethylene Oxide',
    },
    referenceNow: FIXED_NOW,
  });

  assert.equal(result.verdict, 'Unsafe');
  assert.equal(result.verdict_code, 'unsafe');
  assert.ok(result.safety_score < 45);
  assert.equal(result.recall_audit.is_recalled, true);
});

test('Missing ingredients returns Insufficient information with null score and no Safe verdict', () => {
  const result = evaluateAudit({
    labelData: {
      product_name: 'Classic Salted Chips',
      ingredients: [],
    },
    referenceNow: FIXED_NOW,
  });

  assert.equal(result.verdict, 'Insufficient information - upload the back label');
  assert.equal(result.verdict_code, 'insufficient');
  assert.equal(result.safety_score, null);
  assert.notEqual(result.verdict, 'Safe');
});

test('Same product data gives identical score and verdict across label, barcode, and manual paths', () => {
  const productPayload = {
    product_name: 'Masala Noodles',
    expiry_date: '15/08/2027',
    ingredients: ['Wheat Flour', 'Palm Oil', 'Salt', 'E621'],
    nutrition: { sugar_g: 2, sodium_mg: 700, saturated_fat_g: 6, trans_fat_g: 0 },
  };

  const fromLabel = evaluateAudit({ labelData: productPayload, referenceNow: FIXED_NOW });
  const fromBarcode = evaluateAudit({ barcodeData: productPayload, referenceNow: FIXED_NOW });
  const fromManual = evaluateAudit({ manualData: productPayload, referenceNow: FIXED_NOW });

  assert.equal(fromLabel.safety_score, fromBarcode.safety_score);
  assert.equal(fromLabel.safety_score, fromManual.safety_score);
  assert.equal(fromLabel.verdict, fromBarcode.verdict);
  assert.equal(fromLabel.verdict, fromManual.verdict);

  // Barcode-only must be marked provisional
  assert.equal(fromBarcode.provisional, true);
  assert.equal(fromBarcode.provisional_note, 'Provisional - upload label to confirm');
  assert.equal(fromLabel.provisional, false);
});

test('Field-by-field priority: uploaded label > barcode > manual, never averaged', () => {
  const result = evaluateAudit({
    labelData: {
      product_name: 'Choco Biscuit',
      ingredients: ['Wheat Flour', 'Sugar', 'Cocoa'],
      expiry_date: '20/10/2027',
      nutrition: { sugar_g: 10 },
    },
    barcodeData: {
      product_name: 'Choco Biscuit',
      ingredients: ['Wheat Flour', 'Sugar', 'E102', 'E211'], // would lower score if merged
      nutrition: { sugar_g: 30, sodium_mg: 500 },
    },
    manualData: {
      product_name: 'Choco Biscuit',
      fssai_license_number: '10721014000123',
    },
    referenceNow: FIXED_NOW,
  });

  // Label's clean ingredients & sugar=10 must win over barcode's E102/E211 & sugar=30
  assert.equal(result.name_mismatch, false);
  assert.equal(result.additives.length, 0);
  assert.equal(result.nutrition.sugar_g, 10);
  // Missing sodium on label falls back field-by-field to barcode (500mg)
  assert.equal(result.nutrition.sodium_mg, 500);
  // Missing FSSAI on label/barcode falls back to manual
  assert.equal(result.fssai_license_number, '10721014000123');
});

test('Mismatched label and barcode product names warn user and do not merge', () => {
  const result = evaluateAudit({
    labelData: {
      product_name: 'Mango Juice',
      ingredients: ['Mango Pulp', 'Water'],
      expiry_date: '20/10/2027',
    },
    barcodeData: {
      product_name: 'Salted Potato Chips',
      ingredients: ['Potatoes', 'Palm Oil', 'E621'],
      nutrition: { sodium_mg: 800 },
    },
    referenceNow: FIXED_NOW,
  });

  assert.equal(result.name_mismatch, true);
  assert.ok(result.name_mismatch_warning.includes('Mango Juice'));
  assert.equal(result.product_name, 'Mango Juice');
  // Barcode's sodium=800 and E621 must NOT be merged
  assert.equal(result.nutrition.sodium_mg, null);
  assert.equal(result.additives.length, 0);
});

test('Questionnaire penalty only lowers score and never creates a separate verdict', () => {
  const base = evaluateAudit({
    labelData: {
      product_name: 'Plain Yogurt',
      ingredients: ['Milk', 'Live Cultures'],
      expiry_date: '20/10/2027',
    },
    referenceNow: FIXED_NOW,
  });

  const withPenalty = evaluateAudit({
    labelData: {
      product_name: 'Plain Yogurt',
      ingredients: ['Milk', 'Live Cultures'],
      expiry_date: '20/10/2027',
    },
    questionnairePenalty: 35,
    referenceNow: FIXED_NOW,
  });

  assert.equal(base.safety_score, 100);
  assert.equal(base.verdict, 'Safe');
  assert.equal(withPenalty.safety_score, 65);
  assert.equal(withPenalty.verdict, 'Caution');
});

test('Invalid dates (32/13/2026 or 15/2026) are flagged as invalid_expiry_date', () => {
  const res1 = evaluateAudit({
    labelData: {
      product_name: 'Test Snack',
      expiry_date: '32/13/2026',
      ingredients: ['Corn', 'Salt'],
    },
    referenceNow: FIXED_NOW,
  });
  assert.equal(res1.dates.invalid_expiry_date, true);
  assert.equal(res1.dates.shelf_life_status, 'Invalid Date Format');
  assert.ok(res1.regulatory_flags.some(f => f.includes('Invalid expiry date format')));

  const res2 = evaluateAudit({
    labelData: {
      product_name: 'Test Snack',
      expiry_date: '15/2026',
      ingredients: ['Corn', 'Salt'],
    },
    referenceNow: FIXED_NOW,
  });
  assert.equal(res2.dates.invalid_expiry_date, true);
});

test('MM/YYYY past expiry date is detected as Expired and Unsafe', () => {
  const res = evaluateAudit({
    labelData: {
      product_name: 'Packaged Biscuit',
      expiry_date: '11/2026', // expired before 2026-12-26
      ingredients: ['Wheat Flour', 'Sugar'],
    },
    referenceNow: FIXED_NOW,
  });
  assert.equal(res.dates.is_expired, true);
  assert.equal(res.verdict, 'Unsafe');
});

test('Allergen detection identifies Peanuts, Dairy, Gluten, Soy and includes disclaimer', () => {
  const res = evaluateAudit({
    labelData: {
      product_name: 'Nutty Bar',
      expiry_date: '12/2027',
      ingredients: ['Wheat Flour', 'Peanuts', 'Milk Solids', 'Soy Lecithin'],
    },
    referenceNow: FIXED_NOW,
  });
  const groups = res.allergens.map(a => a.group);
  assert.ok(groups.includes('Gluten'));
  assert.ok(groups.includes('Peanuts'));
  assert.ok(groups.includes('Dairy / Milk'));
  assert.ok(groups.includes('Soy'));
  assert.ok(res.disclaimers.allergen_disclaimer.includes('cannot identify every possible allergen'));
});

test('Missing nutrition values are marked Data unavailable and never treated as 0', () => {
  const res = evaluateAudit({
    barcodeData: {
      product_name: 'Mystery Chips',
      ingredients: ['Potatoes', 'Salt'],
      nutrition: {},
    },
    referenceNow: FIXED_NOW,
  });
  assert.equal(res.nutrition_analysis.sugar.value, null);
  assert.equal(res.nutrition_analysis.sugar.level, 'Data unavailable');
  assert.equal(res.nutrition_analysis.sodium.value, null);
  assert.equal(res.nutrition_analysis.sodium.level, 'Data unavailable');
  assert.ok(res.missing_fields.includes('Nutrition Values'));
});

test('Provenance tracks label vs barcode vs manual per field and includes MRP, Net Qty, Manufacturer', () => {
  const res = evaluateAudit({
    labelData: {
      product_name: 'Crunchy Oats',
      mrp: '₹120',
      net_quantity: '500g',
      manufacturer: 'Healthy Foods Pvt Ltd',
      ingredients: ['Oats', 'Honey'],
    },
    barcodeData: {
      product_name: 'Crunchy Oats',
      brand: 'OatCo',
      nutrition: { kcal: 380, protein_g: 12, fat_g: 6, saturated_fat_g: 1, sugar_g: 4, sodium_mg: 50 },
    },
    referenceNow: FIXED_NOW,
  });
  assert.equal(res.mrp, '₹120');
  assert.equal(res.net_quantity, '500g');
  assert.equal(res.manufacturer, 'Healthy Foods Pvt Ltd');
  assert.equal(res.field_sources.mrp, 'label');
  assert.equal(res.field_sources.brand, 'barcode');
  assert.equal(res.field_sources['nutrition.kcal'], 'barcode');
  assert.equal(res.ingredient_categories[0].category, 'Base / Whole Ingredient');
  assert.equal(res.ingredient_categories[1].category, 'Sweetener / Sugar');
});
