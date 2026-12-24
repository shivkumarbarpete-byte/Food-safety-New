/**
 * allergenDietaryEngine.js
 * ------------------------
 * Personalized Allergen & Dietary Cross-Referencing Engine.
 * Cross-references product ingredient lists (from OCR, Gemini, or barcode databases)
 * against user allergies and dietary preferences to generate clear, highlighted safety flags.
 */

// Comprehensive knowledge base of allergen synonyms and common derivative ingredients
const ALLERGEN_TAXONOMY = {
  dairy: [
    'milk', 'cheese', 'butter', 'cream', 'whey', 'casein', 'caseinate',
    'lactose', 'curd', 'ghee', 'lactalbumin', 'milk solids', 'buttermilk',
    'custard', 'dairy solids', 'milk fat', 'clarified butter'
  ],
  peanuts: [
    'peanut', 'groundnut', 'arachis oil', 'monkey nuts', 'peanut butter',
    'peanut flour', 'cold-pressed peanut oil', 'beer nuts'
  ],
  tree_nuts: [
    'almond', 'walnut', 'cashew', 'pecan', 'pistachio', 'macadamia',
    'brazil nut', 'hazelnut', 'chestnut', 'praline', 'marzipan', 'nut butter'
  ],
  gluten: [
    'wheat', 'barley', 'rye', 'spelt', 'semolina', 'durum', 'malt',
    'triticale', 'wheat flour', 'maida', 'gluten', 'vital wheat gluten',
    'farina', 'graham flour', 'kamut', 'couscous', 'seitan'
  ],
  soy: [
    'soy', 'soya', 'soybean', 'edamame', 'tofu', 'tempeh', 'miso',
    'soy lecithin', 'hydrolyzed soy protein', 'textured vegetable protein',
    'natto', 'tamari'
  ],
  eggs: [
    'egg', 'egg white', 'egg yolk', 'albumen', 'ovalbumin', 'mayonnaise',
    'meringue', 'surimi', 'lysozyme', 'globulin', 'livetin'
  ],
  fish: [
    'fish', 'cod', 'salmon', 'tuna', 'anchovy', 'tilapia', 'fish sauce',
    'isinglass', 'caviar', 'roe', 'pollock', 'bass', 'snapper'
  ],
  shellfish: [
    'shrimp', 'crab', 'lobster', 'prawn', 'crayfish', 'clam', 'mussel',
    'oyster', 'squid', 'scallop', 'krill', 'octopus', 'cuttlefish'
  ],
  sesame: [
    'sesame', 'tahini', 'sesame oil', 'gingelly oil', 'sesame seed', 'til', 'benne'
  ],
  sulfites: [
    'sulfite', 'sulphite', 'sulfur dioxide', 'sodium metabisulfite',
    'potassium bisulfite', 'e220', 'e221', 'e222', 'e223', 'e224', 'e228'
  ],
  mustard: [
    'mustard', 'mustard seed', 'mustard flour', 'dijon'
  ]
};

// Forbidden ingredients and violations by dietary preference
const DIETARY_TAXONOMY = {
  vegan: {
    forbidden: [
      'meat', 'beef', 'pork', 'chicken', 'poultry', 'lamb', 'mutton', 'bacon', 'ham',
      'fish', 'gelatin', 'carmine', 'cochineal', 'honey', 'beeswax', 'lard', 'tallow',
      'milk', 'cheese', 'butter', 'whey', 'casein', 'egg', 'egg white', 'rennet',
      'isinglass', 'bone char', 'shellac'
    ],
    reason: 'Contains animal-derived ingredients or slaughterhouse by-products'
  },
  vegetarian: {
    forbidden: [
      'meat', 'beef', 'pork', 'chicken', 'poultry', 'lamb', 'mutton', 'bacon', 'ham',
      'fish', 'gelatin', 'carmine', 'cochineal', 'lard', 'tallow', 'rennet', 'isinglass'
    ],
    reason: 'Contains meat, poultry, fish, gelatin, or animal slaughter derivatives'
  },
  keto: {
    forbidden: [
      'sugar', 'high fructose corn syrup', 'dextrose', 'maltodextrin',
      'wheat flour', 'corn syrup', 'honey', 'cane sugar', 'maltose',
      'cornstarch', 'tapioca starch', 'rice flour', 'agave nectar'
    ],
    reason: 'High carbohydrate / high glycemic sweetener disrupts ketogenic state'
  },
  gluten_free: {
    forbidden: ALLERGEN_TAXONOMY.gluten,
    reason: 'Contains gluten-bearing cereal or grain derivative'
  },
  dairy_free: {
    forbidden: ALLERGEN_TAXONOMY.dairy,
    reason: 'Contains dairy, lactose, or milk-derived proteins'
  },
  halal: {
    forbidden: [
      'pork', 'bacon', 'ham', 'lard', 'pork gelatin', 'alcohol', 'ethanol',
      'wine', 'beer', 'rum', 'liqueur'
    ],
    reason: 'Contains non-Halal ingredients (porcine derivatives or intoxicating alcohol)'
  },
  kosher: {
    forbidden: [
      'pork', 'bacon', 'ham', 'lard', 'shellfish', 'shrimp', 'crab', 'lobster',
      'catfish', 'rabbit'
    ],
    reason: 'Contains non-Kosher animal or seafood derivative'
  }
};

/**
 * Normalizes input string for reliable substring/word boundary comparison
 */
function normalizeTerm(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Evaluates parsed product ingredients against user allergies and dietary preferences.
 *
 * @param {Array<string>} ingredients - Parsed ingredient strings from OCR/barcode
 * @param {Object} user - User document with allergens, dietaryPreferences, customBlockedIngredients
 * @returns {Object} Comprehensive evaluation report with warning flags and advice
 */
function evaluatePersonalizedSafety(ingredients = [], user = {}) {
  const userAllergens = user.allergens || [];
  const dietaryPreferences = user.dietaryPreferences || [];
  const customBlocked = (user.customBlockedIngredients || []).map(b => normalizeTerm(b)).filter(Boolean);

  const warningFlags = [];
  const safeIngredients = [];

  // Prepare normalized ingredient list
  const ingredientObjects = ingredients.map(raw => ({
    raw: String(raw).trim(),
    normalized: normalizeTerm(String(raw))
  })).filter(item => item.raw.length > 0);

  // 1. Evaluate User Allergens
  userAllergens.forEach(allergenConfig => {
    const rawAllergenName = typeof allergenConfig === 'string' ? allergenConfig : allergenConfig.name;
    const severity = (typeof allergenConfig === 'object' && allergenConfig.severity) ? allergenConfig.severity : 'severe';
    const normalizedAllergen = normalizeTerm(rawAllergenName).replace(/\s+/g, '_');

    // Look up derivative synonyms or fallback to normalized name
    const searchTerms = ALLERGEN_TAXONOMY[normalizedAllergen] || [normalizeTerm(rawAllergenName)];

    ingredientObjects.forEach(({ raw, normalized }) => {
      const match = searchTerms.find(term => {
        const regex = new RegExp(`(^|\\s)${term}(\\s|$)`, 'i');
        return regex.test(normalized) || normalized.includes(term);
      });

      if (match) {
        warningFlags.push({
          flag_id: `ALLERGEN_${normalizedAllergen.toUpperCase()}`,
          category: 'ALLERGEN_DANGER',
          severity: severity, // 'mild' | 'moderate' | 'severe' | 'anaphylactic'
          ingredient: raw,
          matched_trigger: match,
          user_allergen: rawAllergenName,
          highlight_color: severity === 'anaphylactic' || severity === 'severe' ? '#E74C3C' : '#E67E22',
          alert_message: `CRITICAL ALLERGEN DETECTED: "${raw}" matches your registered allergy [${rawAllergenName.toUpperCase()}]. Trigger: "${match}".`
        });
      }
    });
  });

  // 2. Evaluate Dietary Preferences
  dietaryPreferences.forEach(diet => {
    const normalizedDiet = normalizeTerm(diet).replace(/\s+/g, '_');
    const rule = DIETARY_TAXONOMY[normalizedDiet];
    if (!rule) return;

    ingredientObjects.forEach(({ raw, normalized }) => {
      const match = rule.forbidden.find(term => {
        const regex = new RegExp(`(^|\\s)${term}(\\s|$)`, 'i');
        return regex.test(normalized) || normalized.includes(term);
      });

      if (match) {
        warningFlags.push({
          flag_id: `DIET_${normalizedDiet.toUpperCase()}`,
          category: 'DIETARY_CONFLICT',
          severity: 'moderate',
          ingredient: raw,
          matched_trigger: match,
          dietary_preference: diet,
          highlight_color: '#F39C12', // Amber
          alert_message: `DIETARY CONFLICT: "${raw}" violates your [${diet.toUpperCase()}] preference. Reason: ${rule.reason}.`
        });
      }
    });
  });

  // 3. Evaluate Custom Blocked Ingredients
  customBlocked.forEach(blockedItem => {
    ingredientObjects.forEach(({ raw, normalized }) => {
      if (normalized.includes(blockedItem)) {
        warningFlags.push({
          flag_id: 'CUSTOM_BLOCKED',
          category: 'CUSTOM_PREFERENCE',
          severity: 'mild',
          ingredient: raw,
          matched_trigger: blockedItem,
          highlight_color: '#3498DB', // Blue/Info
          alert_message: `PERSONAL RESTRICTION: "${raw}" contains custom restricted item "${blockedItem}".`
        });
      }
    });
  });

  // Separate safe ingredients
  ingredientObjects.forEach(({ raw }) => {
    const isViolating = warningFlags.some(flag => flag.ingredient.toLowerCase() === raw.toLowerCase());
    if (!isViolating) {
      safeIngredients.push(raw);
    }
  });

  // Determine Overall Safety Status & Action Advice
  const hasCriticalAllergen = warningFlags.some(w => w.category === 'ALLERGEN_DANGER');
  const hasDietConflict = warningFlags.some(w => w.category === 'DIETARY_CONFLICT');

  let safetyStatus = 'COMPLIANT_SAFE';
  let statusBadge = 'Safe to Consume';
  let badgeColor = '#2ECC71'; // Green
  let actionableAdvice = 'All scanned ingredients are compliant with your allergies and dietary profile.';

  if (hasCriticalAllergen) {
    safetyStatus = 'DANGER_ALLERGEN_DETECTED';
    statusBadge = 'DANGER: Allergen Present';
    badgeColor = '#E74C3C'; // Red
    actionableAdvice = 'DO NOT CONSUME. Hazardous allergen detected that could trigger an adverse medical reaction.';
  } else if (hasDietConflict) {
    safetyStatus = 'WARNING_DIETARY_MISMATCH';
    statusBadge = 'Dietary Conflict';
    badgeColor = '#F39C12'; // Amber
    actionableAdvice = 'Exercise caution: This product contains ingredients conflicting with your dietary lifestyle.';
  } else if (warningFlags.length > 0) {
    safetyStatus = 'CAUTION_CUSTOM_FLAG';
    statusBadge = 'Custom Restriction';
    badgeColor = '#3498DB';
    actionableAdvice = 'Product matches your custom restriction watchlist.';
  }

  return {
    is_safe: !hasCriticalAllergen && !hasDietConflict,
    safety_status: safetyStatus,
    status_badge: statusBadge,
    badge_color: badgeColor,
    total_warnings: warningFlags.length,
    warning_flags: warningFlags,
    safe_ingredients: safeIngredients,
    actionable_advice: actionableAdvice,
  };
}

module.exports = {
  evaluatePersonalizedSafety,
  ALLERGEN_TAXONOMY,
  DIETARY_TAXONOMY,
};

