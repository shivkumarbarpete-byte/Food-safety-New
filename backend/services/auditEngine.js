/**
 * auditEngine.js
 * --------------
 * Single Source of Truth for Food Safety Scoring & Regulatory Auditing.
 * Every path (Label Upload, Camera Barcode, Barcode Image, Manual EAN-13,
 * Manual Form, and Consumer Questionnaire) sends normalized data here.
 *
 * Scoring (0-100, higher = safer):
 *   75 - 100 : Safe
 *   45 - 74  : Caution
 *    0 - 44  : Unsafe (Expired or Recalled is ALWAYS Unsafe)
 *
 * Missing data is NEVER treated as safe and NEVER penalized.
 * Missing ingredients => "Insufficient information - upload the back label" (no score, no Safe verdict).
 */

const { evaluatePersonalizedSafety } = require('./allergenDietaryEngine');

// --- Ported from backend/ml_service/label_auditor.py ---
const HARMFUL_ADDITIVES = {
  // Synthetic Colors
  E102: { name: 'Tartrazine', category: 'Synthetic Color', risk: 'High', desc: 'Allergenic, linked to hyperactivity in children (banned/restricted in EU/parts of Asia)' },
  INS102: { name: 'Tartrazine', category: 'Synthetic Color', risk: 'High', desc: 'Allergenic, linked to hyperactivity' },
  '102': { name: 'Tartrazine', category: 'Synthetic Color', risk: 'High', desc: 'Synthetic azo dye' },
  E110: { name: 'Sunset Yellow FCF', category: 'Synthetic Color', risk: 'High', desc: 'Associated with allergies and asthma' },
  INS110: { name: 'Sunset Yellow FCF', category: 'Synthetic Color', risk: 'High', desc: 'Azo dye with potential hyperactivity flags' },
  E122: { name: 'Carmoisine / Azorubine', category: 'Synthetic Color', risk: 'High', desc: 'Strictly regulated in Europe' },
  INS122: { name: 'Carmoisine', category: 'Synthetic Color', risk: 'High', desc: 'Synthetic red azo dye' },
  E124: { name: 'Ponceau 4R', category: 'Synthetic Color', risk: 'High', desc: 'Restricted synthetic colorant' },
  INS124: { name: 'Ponceau 4R', category: 'Synthetic Color', risk: 'High', desc: 'Azo dye regulated by FSSAI' },
  E129: { name: 'Allura Red AC', category: 'Synthetic Color', risk: 'Moderate', desc: 'Azo dye, skin reaction risk' },
  INS129: { name: 'Allura Red AC', category: 'Synthetic Color', risk: 'Moderate', desc: 'Regulated red food dye' },
  E133: { name: 'Brilliant Blue FCF', category: 'Synthetic Color', risk: 'Moderate', desc: 'Synthetic triarylmethane dye' },
  INS133: { name: 'Brilliant Blue FCF', category: 'Synthetic Color', risk: 'Moderate', desc: 'Synthetic blue dye' },

  // Preservatives
  E211: { name: 'Sodium Benzoate', category: 'Preservative', risk: 'High', desc: 'Forms carcinogenic benzene when combined with Vitamin C (ascorbic acid)' },
  INS211: { name: 'Sodium Benzoate', category: 'Preservative', risk: 'High', desc: 'Common chemical preservative with benzene risk in acidic drinks' },
  '211': { name: 'Sodium Benzoate', category: 'Preservative', risk: 'High', desc: 'Preservative requiring strict upper limit compliance' },
  E220: { name: 'Sulphur Dioxide', category: 'Preservative', risk: 'High', desc: 'Strong respiratory irritant, triggers acute asthmatic attacks' },
  INS220: { name: 'Sulphur Dioxide', category: 'Preservative', risk: 'High', desc: 'Sulphite preservative / antioxidant' },
  E221: { name: 'Sodium Sulphite', category: 'Preservative', risk: 'High', desc: 'Sulphite preservative; mandatory allergen labelling' },
  INS221: { name: 'Sodium Sulphite', category: 'Preservative', risk: 'High', desc: 'Sulphite compound' },
  E223: { name: 'Sodium Metabisulphite', category: 'Preservative', risk: 'High', desc: 'Sulphite-based antioxidant and antimicrobial' },
  INS223: { name: 'Sodium Metabisulphite', category: 'Preservative', risk: 'High', desc: 'Sulphite risk for sensitive individuals' },
  E249: { name: 'Potassium Nitrite', category: 'Curing Agent / Preservative', risk: 'High', desc: 'Nitrosamine precursor linked to colorectal concerns' },
  E250: { name: 'Sodium Nitrite', category: 'Curing Agent / Preservative', risk: 'High', desc: 'Forms nitrosamines under high heat; regulated heavily by FDA/FSSAI' },
  INS250: { name: 'Sodium Nitrite', category: 'Curing Agent / Preservative', risk: 'High', desc: 'Cured meat preservative' },
  E251: { name: 'Sodium Nitrate', category: 'Curing Agent', risk: 'Moderate', desc: 'Regulated nitrate preservative' },
  INS251: { name: 'Sodium Nitrate', category: 'Curing Agent', risk: 'Moderate', desc: 'Nitrate food additive' },
  E282: { name: 'Calcium Propionate', category: 'Antimicrobial / Mold Inhibitor', risk: 'Moderate', desc: 'Common in bread; may cause headaches or sleep disturbances in sensitive kids' },
  INS282: { name: 'Calcium Propionate', category: 'Antimicrobial', risk: 'Moderate', desc: 'Bakery mold inhibitor' },

  // Flavor Enhancers
  E621: { name: 'Monosodium Glutamate (MSG)', category: 'Flavor Enhancer', risk: 'Moderate', desc: 'Excitotoxin sensitivity, headaches in sensitive consumers' },
  INS621: { name: 'Monosodium Glutamate', category: 'Flavor Enhancer', risk: 'Moderate', desc: 'Mandatory FSSAI declaration if added' },
  '621': { name: 'Monosodium Glutamate', category: 'Flavor Enhancer', risk: 'Moderate', desc: 'Glutamate flavor booster' },
  E627: { name: 'Disodium Guanylate', category: 'Flavor Enhancer', risk: 'Low', desc: 'Purine-rich; individuals with gout should avoid' },
  INS627: { name: 'Disodium Guanylate', category: 'Flavor Enhancer', risk: 'Low', desc: 'Synergistic flavor enhancer' },
  E631: { name: 'Disodium Inosinate', category: 'Flavor Enhancer', risk: 'Low', desc: 'Purine content; often meat/fish derived' },
  INS631: { name: 'Disodium Inosinate', category: 'Flavor Enhancer', risk: 'Low', desc: 'Often combined with MSG' },

  // Synthetic Antioxidants
  E319: { name: 'Tert-Butylhydroquinone (TBHQ)', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Synthetic fat preservative; regulated maximum 200mg/kg by FSSAI/FDA' },
  INS319: { name: 'TBHQ', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Petroleum-derived antioxidant for frying oils' },
  '319': { name: 'TBHQ', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Synthetic antioxidant' },
  E320: { name: 'Butylated Hydroxyanisole (BHA)', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Possible human endocrine disruptor and carcinogen under study' },
  INS320: { name: 'BHA', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Antioxidant with strict safety limits' },
  E321: { name: 'Butylated Hydroxytoluene (BHT)', category: 'Synthetic Antioxidant', risk: 'Moderate', desc: 'Synthetic preservative for oils and cereals' },
  INS321: { name: 'BHT', category: 'Synthetic Antioxidant', risk: 'Moderate', desc: 'Preservative additive' },

  // Artificial Sweeteners
  E950: { name: 'Acesulfame Potassium', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'High-intensity artificial sweetener; gut microbiome concerns' },
  INS950: { name: 'Acesulfame K', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Zero-calorie synthetic sweetener' },
  E951: { name: 'Aspartame', category: 'Artificial Sweetener', risk: 'High', desc: 'WHO IARC classified as possibly carcinogenic (Group 2B); Phenylketonuria warning' },
  INS951: { name: 'Aspartame', category: 'Artificial Sweetener', risk: 'High', desc: 'Contains phenylalanine' },
  E954: { name: 'Saccharin', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Synthetic sweetener' },
  INS954: { name: 'Saccharin', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Calorie-free sweetener' },
  E955: { name: 'Sucralose', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Chlorinated sucrose derivative, may affect glycemic control and microbiome' },
  INS955: { name: 'Sucralose', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Artificial sweetener' },
};

const NAMED_ADDITIVES = [
  { phrase: 'sodium benzoate', code: 'INS211', category: 'Preservative', risk: 'High', desc: 'Can form carcinogenic benzene in acidic drinks' },
  { phrase: 'potassium sorbate', code: 'INS202', category: 'Preservative', risk: 'Low', desc: 'Generally recognized as safe; rare allergen' },
  { phrase: 'tbhq', code: 'INS319', category: 'Synthetic Antioxidant', risk: 'High', desc: 'Petroleum-derived preservative with strict limits' },
  { phrase: 'monosodium glutamate', code: 'INS621', category: 'Flavor Enhancer', risk: 'Moderate', desc: 'MSG excitotoxin sensitivity' },
  { phrase: 'msg', code: 'INS621', category: 'Flavor Enhancer', risk: 'Moderate', desc: 'Flavor enhancer MSG' },
  { phrase: 'aspartame', code: 'INS951', category: 'Artificial Sweetener', risk: 'High', desc: 'WHO/IARC Group 2B possible carcinogen' },
  { phrase: 'sucralose', code: 'INS955', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Synthetic sweetener' },
  { phrase: 'acesulfame potassium', code: 'INS950', category: 'Artificial Sweetener', risk: 'Moderate', desc: 'Synthetic sweetener' },
  { phrase: 'tartrazine', code: 'INS102', category: 'Synthetic Color', risk: 'High', desc: 'Azo dye linked to childhood hyperactivity' },
  { phrase: 'sunset yellow', code: 'INS110', category: 'Synthetic Color', risk: 'High', desc: 'Regulated azo colorant' },
  { phrase: 'allura red', code: 'INS129', category: 'Synthetic Color', risk: 'Moderate', desc: 'Synthetic azo dye' },
  { phrase: 'palm oil', code: 'Palm Oil', category: 'Fat / Lipid', risk: 'Moderate', desc: 'High saturated palmitic acid content' },
  { phrase: 'hydrogenated vegetable oil', code: 'Trans Fat', category: 'Lipid', risk: 'High', desc: 'Source of harmful trans-fats; banned in multiple jurisdictions' },
  { phrase: 'high fructose corn syrup', code: 'HFCS', category: 'Refined Sugar', risk: 'High', desc: 'Accelerates fatty liver and insulin resistance' },
];

const ALLERGEN_REGISTRY = {
  Gluten: ['wheat', 'maida', 'barley', 'rye', 'oats', 'gluten', 'semolina', 'atta', 'spelt'],
  'Dairy / Milk': ['milk', 'lactose', 'casein', 'whey', 'butter', 'cheese', 'cream', 'ghee', 'milk solids', 'yogurt', 'curd'],
  Peanuts: ['peanut', 'groundnut', 'arachis oil', 'monkey nut'],
  'Tree Nuts': ['almond', 'cashew', 'walnut', 'pistachio', 'hazelnut', 'pecan', 'macadamia', 'brazil nut'],
  Soy: ['soy', 'soya', 'soybean', 'tofu', 'soy lecithin', 'edamame'],
  Egg: ['egg', 'albumin', 'globulin', 'ovalbumin', 'yolk', 'egg powder'],
  'Fish & Seafood': ['fish', 'salmon', 'tuna', 'prawn', 'shrimp', 'crab', 'lobster', 'shellfish', 'anchovy'],
  Sesame: ['sesame', 'til', 'tahini', 'gingelly'],
  Sulphites: ['sulphite', 'sulfite', 'metabisulphite', 'sulphur dioxide'],
};

const MONTH_NAMES = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

/**
 * Parses DD/MM/YYYY, YYYY-MM-DD, MM/YYYY, MMM YYYY, or DD MMM YYYY with strict calendar validation.
 * Returns { date: Date | null, invalid: boolean }.
 */
function parseDateValue(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return { date: null, invalid: false };
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'data unavailable') {
    return { date: null, invalid: false };
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return { date: null, invalid: true };
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      return { date: null, invalid: true };
    }
    return { date: d, invalid: false };
  }

  // YYYY-MM-DD
  const ymd = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return { date: null, invalid: true };
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      return { date: null, invalid: true };
    }
    return { date: d, invalid: false };
  }

  // MM/YYYY or MM-YYYY (valid through last day of month)
  const my = trimmed.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const year = Number(my[2]);
    if (month < 1 || month > 12) return { date: null, invalid: true };
    const d = new Date(Date.UTC(year, month, 0)); // last day of month
    return { date: d, invalid: false };
  }

  // MMM YYYY or MMM-YYYY (e.g. "Dec 2026")
  const mmmY = trimmed.match(/^([a-zA-Z]{3,9})[\s,-]+(\d{4})$/);
  if (mmmY) {
    const month = MONTH_NAMES[mmmY[1].toLowerCase()];
    const year = Number(mmmY[2]);
    if (!month) return { date: null, invalid: true };
    const d = new Date(Date.UTC(year, month, 0));
    return { date: d, invalid: false };
  }

  // DD MMM YYYY (e.g. "15 Dec 2026")
  const dMmmY = trimmed.match(/^(\d{1,2})[\s,-]+([a-zA-Z]{3,9})[\s,-]+(\d{4})$/);
  if (dMmmY) {
    const day = Number(dMmmY[1]);
    const month = MONTH_NAMES[dMmmY[2].toLowerCase()];
    const year = Number(dMmmY[3]);
    if (!month || day < 1 || day > 31) return { date: null, invalid: true };
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      return { date: null, invalid: true };
    }
    return { date: d, invalid: false };
  }

  return { date: null, invalid: true };
}

/**
 * Computes expiry & shelf-life status from manufacturing_date and expiry_date.
 */
function evaluateDates(mfgStr, expStr, referenceNow = new Date()) {
  const mfgParsed = parseDateValue(mfgStr);
  const expParsed = parseDateValue(expStr);

  if (expParsed.invalid) {
    return {
      mfg_date: mfgParsed.date ? mfgParsed.date.toISOString().split('T')[0] : (mfgStr || null),
      exp_date: expStr || null,
      days_remaining: null,
      shelf_life_status: 'Invalid Date Format',
      is_expired: false,
      is_near_expiry: false,
      invalid_expiry_date: true,
      invalid_mfg_date: mfgParsed.invalid,
    };
  }

  if (!expParsed.date) {
    return {
      mfg_date: mfgParsed.date ? mfgParsed.date.toISOString().split('T')[0] : (mfgStr || null),
      exp_date: null,
      days_remaining: null,
      shelf_life_status: 'Date Unspecified',
      is_expired: false,
      is_near_expiry: false,
      invalid_expiry_date: false,
      invalid_mfg_date: mfgParsed.invalid,
    };
  }

  const todayUtc = Date.UTC(referenceNow.getUTCFullYear(), referenceNow.getUTCMonth(), referenceNow.getUTCDate());
  const expUtc = Date.UTC(expParsed.date.getUTCFullYear(), expParsed.date.getUTCMonth(), expParsed.date.getUTCDate());
  const daysRemaining = Math.floor((expUtc - todayUtc) / (1000 * 60 * 60 * 24));

  let shelfLifeStatus = `Valid: ${daysRemaining} days remaining`;
  let isExpired = false;
  let isNearExpiry = false;

  if (daysRemaining < 0) {
    isExpired = true;
    shelfLifeStatus = `Expired (${Math.abs(daysRemaining)} days ago)`;
  } else if (daysRemaining <= 7) {
    isNearExpiry = true;
    shelfLifeStatus = `Expiring Urgently (${daysRemaining} days left)`;
  } else if (daysRemaining <= 30) {
    isNearExpiry = true;
    shelfLifeStatus = `Expiring Soon (${daysRemaining} days left)`;
  }

  return {
    mfg_date: mfgParsed.date ? mfgParsed.date.toISOString().split('T')[0] : (mfgStr || null),
    exp_date: expParsed.date.toISOString().split('T')[0],
    days_remaining: daysRemaining,
    shelf_life_status: shelfLifeStatus,
    is_expired: isExpired,
    is_near_expiry: isNearExpiry,
    invalid_expiry_date: false,
    invalid_mfg_date: mfgParsed.invalid,
  };
}

/**
 * Detects harmful additives from an ingredient list + explicit additive strings.
 */
function detectAdditives(ingredients = [], explicitAdditives = []) {
  const combinedText = [...ingredients, ...explicitAdditives].join(' , ');
  const detected = [];
  const seen = new Set();

  // Tokenize E/INS codes
  const upper = combinedText.toUpperCase();
  const regex = /\b(?:INS|E)?\s*(\d{3}[A-Z]?|\d{4})\b/g;
  let m;
  while ((m = regex.exec(upper)) !== null) {
    const num = m[1];
    for (const candidate of [`E${num}`, `INS${num}`, num]) {
      if (HARMFUL_ADDITIVES[candidate] && !seen.has(HARMFUL_ADDITIVES[candidate].name)) {
        const meta = HARMFUL_ADDITIVES[candidate];
        seen.add(meta.name);
        detected.push({
          code: candidate,
          name: meta.name,
          category: meta.category,
          risk_level: meta.risk,
          description: meta.desc,
        });
        break;
      }
    }
  }

  // Name-based matching
  const lower = combinedText.toLowerCase();
  for (const item of NAMED_ADDITIVES) {
    const re = new RegExp(`\\b${item.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(lower) && !seen.has(item.code) && !seen.has(item.phrase)) {
      seen.add(item.code);
      detected.push({
        code: item.code,
        name: item.phrase.replace(/\b\w/g, c => c.toUpperCase()),
        category: item.category,
        risk_level: item.risk,
        description: item.desc,
      });
    }
  }

  return detected;
}

/**
 * Detects common allergens from ingredients + explicit allergen list.
 */
function detectAllergens(ingredients = [], explicitAllergens = []) {
  const combinedText = [...ingredients, ...explicitAllergens].join(' , ').toLowerCase();
  const detected = [];

  for (const [group, keywords] of Object.entries(ALLERGEN_REGISTRY)) {
    const triggers = [];
    for (const kw of keywords) {
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i');
      if (re.test(combinedText)) triggers.push(kw);
    }
    if (triggers.length > 0) {
      detected.push({
        group,
        triggers_found: [...new Set(triggers)],
        warning: `Contains or may contain ${group.toLowerCase()} derivatives (${[...new Set(triggers)].slice(0, 3).join(', ')}).`,
      });
    }
  }

  return detected;
}

/**
 * Normalizes ingredients from array or comma-separated string.
 */
function normalizeIngredients(raw) {
  if (Array.isArray(raw)) {
    return raw.map(s => String(s).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Checks if two product names refer to different products (fuzzy token overlap).
 */
function areProductNamesMismatched(nameA, nameB) {
  if (!nameA || !nameB) return false;
  const clean = s => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  const tokensA = clean(nameA);
  const tokensB = clean(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  const overlap = tokensA.filter(t => setB.has(t));
  return overlap.length === 0;
}

/**
 * Categorizes each ingredient into a human-readable functional group.
 */
function categorizeIngredients(ingredients = []) {
  const categories = [];
  for (const raw of ingredients) {
    const lower = raw.toLowerCase();
    let group = 'Base / Whole Ingredient';
    if (/\b(?:ins|e)\s*\d{3,4}[a-z]?\b/i.test(lower) || /(?:benzoate|sorbate|nitrite|nitrate|propionate|tbhq|bha|bht|aspartame|sucralose|acesulfame|tartrazine|carmoisine|ponceau|emulsifier|stabilizer|preservative|thickener|acidity regulator|antioxidant)/i.test(lower)) {
      group = 'Additive / Preservative';
    } else if (/(?:sugar|sucrose|fructose|glucose|dextrose|syrup|jaggery|honey|maltodextrin|maltose)/i.test(lower)) {
      group = 'Sweetener / Sugar';
    } else if (/(?:oil|fat|butter|ghee|margarine|lard|shortening|palmolein)/i.test(lower)) {
      group = 'Oil / Fat';
    } else if (/(?:salt|sodium|masala|spice|pepper|chili|turmeric|cumin|coriander|garlic|onion|herb|flavour|flavor)/i.test(lower)) {
      group = 'Spice / Seasoning';
    }
    categories.push({ ingredient: raw, category: group });
  }
  return categories;
}

/**
 * Normalizes nutrition values per 100g/100ml and assigns general WHO/UK-FSA reference levels.
 * Does NOT claim to be an official FSSAI certification.
 */
function buildNutritionAnalysis(nutrition = {}) {
  const rate = (val, lowMax, modMax, unit, label) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
      return { label, value: null, unit, level: 'Data unavailable', warning: null };
    }
    const n = Number(val);
    if (n <= lowMax) return { label, value: n, unit, level: 'Low', warning: null };
    if (n <= modMax) return { label, value: n, unit, level: 'Moderate', warning: `Moderate ${label.toLowerCase()} (${n}${unit}/100g)` };
    return { label, value: n, unit, level: 'High', warning: `High ${label.toLowerCase()} (${n}${unit}/100g)` };
  };

  return {
    basis: 'per 100g / 100ml (general nutritional reference; not an official FSSAI limit)',
    energy: nutrition.kcal !== null && nutrition.kcal !== undefined
      ? { label: 'Energy', value: Number(nutrition.kcal), unit: 'kcal', level: Number(nutrition.kcal) > 450 ? 'High' : 'Standard', warning: Number(nutrition.kcal) > 450 ? `Calorie-dense (${nutrition.kcal} kcal/100g)` : null }
      : { label: 'Energy', value: null, unit: 'kcal', level: 'Data unavailable', warning: null },
    protein: nutrition.protein_g !== null && nutrition.protein_g !== undefined
      ? { label: 'Protein', value: Number(nutrition.protein_g), unit: 'g', level: Number(nutrition.protein_g) >= 10 ? 'Good Source' : 'Standard', warning: null }
      : { label: 'Protein', value: null, unit: 'g', level: 'Data unavailable', warning: null },
    total_fat: rate(nutrition.fat_g, 3, 17.5, 'g', 'Total Fat'),
    saturated_fat: rate(nutrition.saturated_fat_g, 1.5, 5, 'g', 'Saturated Fat'),
    sugar: rate(nutrition.sugar_g, 5, 22.5, 'g', 'Sugar'),
    sodium: rate(nutrition.sodium_mg, 120, 600, 'mg', 'Sodium'),
  };
}

/**
 * Field-by-field merge with strict priority:
 * uploaded label > Open Food Facts (barcode) > manual input.
 * Never averages two scores. Warns and does not merge if label and barcode names mismatch.
 */
function mergeProductSources({ labelData = null, barcodeData = null, manualData = null }) {
  const sources = [];
  if (labelData && Object.keys(labelData).length > 0) sources.push('label');
  if (barcodeData && Object.keys(barcodeData).length > 0) sources.push('barcode');
  if (manualData && Object.keys(manualData).length > 0) sources.push('manual');

  const labelName = labelData?.product_name || null;
  const barcodeName = barcodeData?.product_name || null;
  const nameMismatch = areProductNamesMismatched(labelName, barcodeName);

  // If label & barcode names mismatch, DO NOT merge them; use labelData only and warn
  const effectiveBarcode = nameMismatch ? null : barcodeData;
  const sourceEntries = [
    { key: 'label', data: labelData },
    { key: 'barcode', data: effectiveBarcode },
    { key: 'manual', data: manualData },
  ];

  const fieldSources = {};

  const pick = (field) => {
    for (const { key, data } of sourceEntries) {
      if (!data) continue;
      const val = data[field];
      if (Array.isArray(val) && val.length > 0) {
        fieldSources[field] = key;
        return val;
      }
      if (typeof val === 'string' && val.trim() !== '') {
        fieldSources[field] = key;
        return val.trim();
      }
      if (typeof val === 'number' && !Number.isNaN(val)) {
        fieldSources[field] = key;
        return val;
      }
    }
    return null;
  };

  const pickNutrition = (key) => {
    for (const { key: srcKey, data } of sourceEntries) {
      const n = data?.nutrition?.[key];
      if (n !== undefined && n !== null && n !== '' && !Number.isNaN(Number(n))) {
        fieldSources[`nutrition.${key}`] = srcKey;
        return Number(n);
      }
    }
    return null;
  };

  const mergedIngredients = (() => {
    for (const { key, data } of sourceEntries) {
      if (!data) continue;
      const norm = normalizeIngredients(data.ingredients);
      if (norm.length > 0) {
        fieldSources.ingredients = key;
        return norm;
      }
    }
    return [];
  })();

  const merged = {
    product_name: pick('product_name'),
    brand: pick('brand'),
    category: pick('category'),
    manufacturer: pick('manufacturer'),
    mrp: pick('mrp'),
    net_quantity: pick('net_quantity'),
    barcode_number: pick('barcode_number'),
    manufacturing_date: pick('manufacturing_date'),
    expiry_date: pick('expiry_date'),
    ingredients: mergedIngredients,
    additives: normalizeIngredients(pick('additives') || []),
    allergens: normalizeIngredients(pick('allergens') || []),
    fssai_license_number: pick('fssai_license_number'),
    origin: pick('origin'),
    nutrition: {
      kcal: pickNutrition('kcal'),
      protein_g: pickNutrition('protein_g'),
      fat_g: pickNutrition('fat_g'),
      saturated_fat_g: pickNutrition('saturated_fat_g'),
      trans_fat_g: pickNutrition('trans_fat_g'),
      sugar_g: pickNutrition('sugar_g'),
      sodium_mg: pickNutrition('sodium_mg'),
    },
  };

  const isBarcodeOnly = !labelData && !!barcodeData && !manualData;

  return {
    merged,
    fieldSources,
    sources,
    nameMismatch,
    nameMismatchWarning: nameMismatch
      ? `Product name mismatch: uploaded label ("${labelName}") does not match barcode ("${barcodeName}"). Data was not merged; showing label audit only.`
      : null,
    isBarcodeOnly,
  };
}

/**
 * Unified audit evaluation function.
 * Every scan/entry path evaluates through this single rule engine.
 */
function evaluateAudit({
  labelData = null,
  barcodeData = null,
  manualData = null,
  questionnairePenalty = 0,
  packagingObservations = [],
  userProfile = null,
  recallResult = null,
  referenceNow = new Date(),
} = {}) {
  const {
    merged,
    fieldSources,
    sources,
    nameMismatch,
    nameMismatchWarning,
    isBarcodeOnly,
  } = mergeProductSources({ labelData, barcodeData, manualData });

  const dateInfo = evaluateDates(merged.manufacturing_date, merged.expiry_date, referenceNow);
  const additives = detectAdditives(merged.ingredients, merged.additives);
  const allergens = detectAllergens(merged.ingredients, merged.allergens);
  const ingredientCategories = categorizeIngredients(merged.ingredients);
  const nutritionAnalysis = buildNutritionAnalysis(merged.nutrition);
  const isRecalled = Boolean(recallResult && recallResult.is_recalled);

  const missingFields = [];
  if (!merged.product_name) missingFields.push('Product Name');
  if (!merged.expiry_date) missingFields.push('Expiry Date');
  if (merged.ingredients.length === 0) missingFields.push('Ingredients');
  if (merged.nutrition.sugar_g === null && merged.nutrition.sodium_mg === null && merged.nutrition.kcal === null) {
    missingFields.push('Nutrition Values');
  }
  if (!merged.fssai_license_number) missingFields.push('FSSAI License');

  let personalizedAssessment = null;
  if (userProfile && merged.ingredients.length > 0) {
    personalizedAssessment = evaluatePersonalizedSafety(merged.ingredients, userProfile);
  }

  const flags = [];
  if (nameMismatchWarning) flags.push(nameMismatchWarning);
  if (dateInfo.invalid_expiry_date) flags.push(`Invalid expiry date format ("${merged.expiry_date}"). Please verify manually.`);
  if (dateInfo.invalid_mfg_date) flags.push(`Invalid manufacturing date format ("${merged.manufacturing_date}").`);

  const disclaimers = {
    allergen_disclaimer: 'Keyword matching cannot identify every possible allergen or undeclared trace contamination.',
    certification_disclaimer: 'This is an informational screening summary, not an official FSSAI or laboratory food safety certification.',
  };

  // Rule 6: Missing ingredients -> "Insufficient information - upload the back label"
  // No score and NO "Safe" verdict (unless expired or recalled, which is always Unsafe)
  const hasIngredients = merged.ingredients.length > 0;

  if (!hasIngredients && !dateInfo.is_expired && !isRecalled) {
    if (isBarcodeOnly) {
      flags.push('Provisional - upload label to confirm.');
    }
    flags.push('Insufficient information - upload the back label (ingredients list is missing).');

    return {
      success: true,
      product_name: merged.product_name,
      brand: merged.brand,
      category: merged.category,
      manufacturer: merged.manufacturer,
      mrp: merged.mrp,
      net_quantity: merged.net_quantity,
      barcode_number: merged.barcode_number,
      sources,
      field_sources: fieldSources,
      missing_fields: missingFields,
      packaging_observations: Array.isArray(packagingObservations) ? packagingObservations : [],
      provisional: isBarcodeOnly,
      provisional_note: isBarcodeOnly ? 'Provisional - upload label to confirm' : null,
      name_mismatch: nameMismatch,
      name_mismatch_warning: nameMismatchWarning,
      safety_score: null,
      verdict: 'Insufficient information - upload the back label',
      verdict_code: 'insufficient',
      dates: dateInfo,
      ingredients: [],
      ingredient_categories: [],
      additives,
      allergens,
      nutrition: merged.nutrition,
      nutrition_analysis: nutritionAnalysis,
      fssai_license_number: merged.fssai_license_number,
      personalized_assessment: personalizedAssessment,
      recall_audit: recallResult || { is_recalled: false, warning_triggered: false },
      regulatory_flags: flags,
      disclaimers,
      summary: {
        total_additives: additives.length,
        total_allergens: allergens.length,
        shelf_life_status: dateInfo.shelf_life_status,
      },
    };
  }

  // Fixed-rule scoring (0-100, higher = safer)
  let score = 100;

  if (isRecalled) {
    score -= 90;
    flags.push(`CRITICAL RECALL: ${recallResult.alert_message || 'Product matches active regulatory recall/ban.'}`);
  }

  if (dateInfo.is_expired) {
    score -= 60;
    flags.push(`CRITICAL: Product is expired (${dateInfo.shelf_life_status}).`);
  } else if (dateInfo.is_near_expiry) {
    const penalty = dateInfo.days_remaining <= 7 ? 20 : 10;
    score -= penalty;
    flags.push(`WARNING: Shelf-life expiring soon (${dateInfo.shelf_life_status}).`);
  }

  // Additive deductions (only for detected additives; missing additives = 0 penalty)
  for (const a of additives) {
    if (a.risk_level === 'High') {
      score -= 15;
      flags.push(`High-Risk Additive: ${a.name} (${a.code}) - ${a.description}`);
    } else if (a.risk_level === 'Moderate') {
      score -= 7;
      flags.push(`Moderate-Risk Additive: ${a.name} (${a.code}) - ${a.description}`);
    } else {
      score -= 2;
      flags.push(`Low-Risk Additive: ${a.name} (${a.code})`);
    }
  }

  // Nutrition deductions (only when nutrition numbers are actually present)
  const nut = merged.nutrition;
  if (nut.sugar_g !== null) {
    if (nut.sugar_g > 22.5) {
      score -= 10;
      flags.push(`High Sugar: ${nut.sugar_g}g per 100g.`);
    } else if (nut.sugar_g > 15) {
      score -= 5;
      flags.push(`Elevated Sugar: ${nut.sugar_g}g per 100g.`);
    }
  }
  if (nut.sodium_mg !== null) {
    if (nut.sodium_mg > 600) {
      score -= 10;
      flags.push(`High Sodium: ${nut.sodium_mg}mg per 100g.`);
    } else if (nut.sodium_mg > 400) {
      score -= 5;
      flags.push(`Elevated Sodium: ${nut.sodium_mg}mg per 100g.`);
    }
  }
  if (nut.trans_fat_g !== null && nut.trans_fat_g > 0.5) {
    score -= 10;
    flags.push(`Trans Fat Alert: ${nut.trans_fat_g}g per 100g.`);
  }
  if (nut.saturated_fat_g !== null && nut.saturated_fat_g > 5) {
    score -= 5;
    flags.push(`High Saturated Fat: ${nut.saturated_fat_g}g per 100g.`);
  }

  // FSSAI license check (only if provided; missing is NOT penalized)
  if (merged.fssai_license_number) {
    const cleanLic = String(merged.fssai_license_number).replace(/\D/g, '');
    if (cleanLic.length !== 14) {
      score -= 10;
      flags.push(`Invalid FSSAI License format ("${merged.fssai_license_number}"). Must be 14 digits.`);
    } else {
      flags.push(`FSSAI License format verified (${cleanLic}).`);
    }
  }

  // Allergen disclosures & personalized allergy danger
  if (allergens.length > 0) {
    flags.push(`Allergens Present: ${allergens.map(a => a.group).join(', ')}.`);
  }
  if (personalizedAssessment && !personalizedAssessment.is_safe) {
    score -= 20;
    flags.push(`Personalized Profile Alert: ${personalizedAssessment.summary_verdict || 'Matches your registered allergen/dietary restriction.'}`);
  }

  // Questionnaire answers may ONLY lower the score (never raise it, never create a separate verdict)
  const qPenalty = Math.max(0, Math.min(40, Number(questionnairePenalty) || 0));
  if (qPenalty > 0) {
    score -= qPenalty;
    flags.push(`Consumer Observation Penalty: -${qPenalty} points.`);
  }

  // Clamp 0-100
  score = Math.max(0, Math.min(100, Math.round(score)));

  // Expired or Recalled = ALWAYS Unsafe
  if (dateInfo.is_expired || isRecalled) {
    score = Math.min(score, 40);
  }

  let verdict;
  let verdictCode;
  if (score >= 75 && !dateInfo.is_expired && !isRecalled) {
    verdict = 'Safe';
    verdictCode = 'safe';
  } else if (score >= 45 && !dateInfo.is_expired && !isRecalled) {
    verdict = 'Caution';
    verdictCode = 'caution';
  } else {
    verdict = 'Unsafe';
    verdictCode = 'unsafe';
  }

  if (isBarcodeOnly) {
    flags.unshift('Provisional - upload label to confirm.');
  }

  return {
    success: true,
    product_name: merged.product_name,
    brand: merged.brand,
    category: merged.category,
    manufacturer: merged.manufacturer,
    mrp: merged.mrp,
    net_quantity: merged.net_quantity,
    barcode_number: merged.barcode_number,
    sources,
    field_sources: fieldSources,
    missing_fields: missingFields,
    packaging_observations: Array.isArray(packagingObservations) ? packagingObservations : [],
    provisional: isBarcodeOnly,
    provisional_note: isBarcodeOnly ? 'Provisional - upload label to confirm' : null,
    name_mismatch: nameMismatch,
    name_mismatch_warning: nameMismatchWarning,
    safety_score: score,
    verdict,
    verdict_code: verdictCode,
    dates: dateInfo,
    ingredients: merged.ingredients,
    ingredient_categories: ingredientCategories,
    additives,
    allergens,
    nutrition: merged.nutrition,
    nutrition_analysis: nutritionAnalysis,
    fssai_license_number: merged.fssai_license_number,
    personalized_assessment: personalizedAssessment,
    recall_audit: recallResult || { is_recalled: false, warning_triggered: false },
    regulatory_flags: flags,
    disclaimers,
    summary: {
      total_additives: additives.length,
      total_allergens: allergens.length,
      shelf_life_status: dateInfo.shelf_life_status,
    },
  };
}

module.exports = {
  HARMFUL_ADDITIVES,
  ALLERGEN_REGISTRY,
  evaluateDates,
  detectAdditives,
  detectAllergens,
  mergeProductSources,
  evaluateAudit,
  areProductNamesMismatched,
};
