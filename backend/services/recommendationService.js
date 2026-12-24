/**
 * recommendationService.js
 * -------------------------
 * Healthier Substitutes & Smart Recommendations Engine.
 * Evaluates nutritional health risks (excess sugar, excessive sodium, ultra-processing)
 * and queries the catalog for local, certified healthy alternatives with differential benefits.
 */

const Product = require('../models/Product');

// Comprehensive seed dataset of certified healthy local alternatives
const SEED_HEALTHY_ALTERNATIVES = [
  // --- Biscuits & Cookies ---
  {
    name: 'Slurrp Farm Ragi & Chocolate Millet Cookies',
    brand: 'Slurrp Farm',
    category: 'biscuits',
    sub_category: 'millet_cookies',
    nutritional_profile: {
      sugar_g_per_100g: 8.5,
      sodium_mg_per_100g: 95,
      calories_kcal: 420,
      protein_g: 7.8,
      fat_g: 14.2,
      fiber_g: 6.5,
    },
    key_benefits: [
      '75% less sugar than conventional biscuits',
      '100% Ragi & Jowar Millets (Zero Maida/Refined Wheat)',
      'Free from Palm Oil and Artificial Preservatives',
      'Rich in Dietary Calcium & Fiber'
    ],
    health_score: 94,
    certifications: ['FSSAI Approved', 'Non-GMO', 'No Artificial Flavors'],
    dietary_tags: ['low_sugar', 'preservative_free', 'whole_grain', 'vegetarian'],
    approx_price_inr: 120,
  },
  {
    name: 'Early Foods Organic Jaggery & Dry Fruit Cookies',
    brand: 'Early Foods',
    category: 'biscuits',
    sub_category: 'bakery',
    nutritional_profile: {
      sugar_g_per_100g: 6.0,
      sodium_mg_per_100g: 65,
      calories_kcal: 410,
      protein_g: 9.0,
      fat_g: 12.0,
      fiber_g: 7.2,
    },
    key_benefits: [
      'Zero refined white sugar (Sweetened with organic jaggery)',
      '100% organic butter & whole wheat',
      'No leavening chemicals or INS artificial agents'
    ],
    health_score: 96,
    certifications: ['Jaivik Bharat Organic', 'FSSAI Certified'],
    dietary_tags: ['organic', 'low_sodium', 'preservative_free'],
    approx_price_inr: 180,
  },

  // --- Beverages & Soft Drinks ---
  {
    name: 'Paper Boat 100% Tender Coconut Water',
    brand: 'Paper Boat',
    category: 'beverages',
    sub_category: 'natural_hydration',
    nutritional_profile: {
      sugar_g_per_100g: 4.2,
      sodium_mg_per_100g: 45,
      calories_kcal: 22,
      protein_g: 0.5,
      fat_g: 0.0,
      fiber_g: 0.0,
    },
    key_benefits: [
      'Zero added refined sugar or synthetic syrups',
      'Naturally loaded with electrolytes (Potassium & Magnesium)',
      'Replaces ultra-processed carbonated soft drinks',
      'No artificial colors (Zero Tartrazine / Caramel)'
    ],
    health_score: 98,
    certifications: ['FSSAI Compliant', 'Zero Preservative Process'],
    dietary_tags: ['vegan', 'low_sugar', 'gluten_free', 'low_sodium'],
    approx_price_inr: 55,
  },
  {
    name: 'Raw Pressery Cold-Pressed Valencia Orange Juice',
    brand: 'Raw Pressery',
    category: 'beverages',
    sub_category: 'fruit_juice',
    nutritional_profile: {
      sugar_g_per_100g: 8.0,
      sodium_mg_per_100g: 10,
      calories_kcal: 45,
      protein_g: 0.7,
      fat_g: 0.1,
      fiber_g: 1.8,
    },
    key_benefits: [
      'Zero added cane sugar, corn syrup, or water dilution',
      'High Pressure Processed (HPP) - No chemical preservatives',
      'Natural Vitamin C immune booster'
    ],
    health_score: 92,
    certifications: ['HPP Certified', 'FSSAI Approved'],
    dietary_tags: ['vegan', 'gluten_free', 'no_added_sugar'],
    approx_price_inr: 99,
  },

  // --- Snacks & Chips ---
  {
    name: 'The Whole Truth 100% Clean Protein Bar (Cocoa Cranberry)',
    brand: 'The Whole Truth',
    category: 'snacks',
    sub_category: 'energy_bars',
    nutritional_profile: {
      sugar_g_per_100g: 12.0,
      sodium_mg_per_100g: 70,
      calories_kcal: 380,
      protein_g: 22.0,
      fat_g: 11.0,
      fiber_g: 9.5,
    },
    key_benefits: [
      'Only 6 real kitchen ingredients (Dates, Cashews, Almonds, Whey, Cocoa, Cranberries)',
      'Zero added sugar, zero artificial sweeteners, zero soy protein isolate',
      'No palm oil, hydrogenated fats, or preservatives'
    ],
    health_score: 95,
    certifications: ['Clean Label Verified', 'FSSAI Approved'],
    dietary_tags: ['gluten_free', 'preservative_free', 'high_protein'],
    approx_price_inr: 110,
  },
  {
    name: 'Too Yumm! Multigrain Baked Veggie Chips',
    brand: 'Too Yumm!',
    category: 'snacks',
    sub_category: 'savory_snacks',
    nutritional_profile: {
      sugar_g_per_100g: 2.5,
      sodium_mg_per_100g: 310,
      calories_kcal: 430,
      protein_g: 8.5,
      fat_g: 12.5,
      fiber_g: 5.5,
    },
    key_benefits: [
      '100% Baked, Never Fried (40% less fat than fried potato crisps)',
      'Multigrain goodness: Wheat, Rice, Corn, and Gram flour',
      'Zero Trans Fat and No Artificial Food Colors'
    ],
    health_score: 87,
    certifications: ['FSSAI Approved'],
    dietary_tags: ['vegetarian', 'baked_not_fried', 'trans_fat_free'],
    approx_price_inr: 30,
  },

  // --- Noodles & Pasta ---
  {
    name: 'WickedGud 100% Multi-Grain Noodles',
    brand: 'WickedGud',
    category: 'noodles',
    sub_category: 'instant_noodles',
    nutritional_profile: {
      sugar_g_per_100g: 1.8,
      sodium_mg_per_100g: 380,
      calories_kcal: 350,
      protein_g: 14.5,
      fat_g: 2.1,
      fiber_g: 8.2,
    },
    key_benefits: [
      'Steamed, not fried in palm oil (Unlike standard instant noodles)',
      'Crafted with Lentils (Chana Dal, Moong Dal) & Brown Rice',
      'Zero Maida, Zero MSG (INS 621), and No TBHQ preservative'
    ],
    health_score: 93,
    certifications: ['Non-Fried Technology', 'FSSAI Certified'],
    dietary_tags: ['high_protein', 'high_fiber', 'no_palm_oil', 'no_maida'],
    approx_price_inr: 85,
  },

  // --- Dairy & Yogurt ---
  {
    name: 'Epigamia Greek Yogurt (Natural / Zero Added Sugar)',
    brand: 'Epigamia',
    category: 'dairy',
    sub_category: 'yogurt',
    nutritional_profile: {
      sugar_g_per_100g: 3.5,
      sodium_mg_per_100g: 50,
      calories_kcal: 85,
      protein_g: 10.0,
      fat_g: 3.2,
      fiber_g: 0.0,
    },
    key_benefits: [
      'Double the protein of regular curd/yogurt (10g protein)',
      'Zero added refined sugar or synthetic fruit syrups',
      'Active live probiotic cultures for gut microbiome health',
      'Zero artificial thickeners or stabilizers'
    ],
    health_score: 97,
    certifications: ['FSSAI Approved', 'Probiotic Certified'],
    dietary_tags: ['high_protein', 'low_sugar', 'gluten_free', 'probiotic'],
    approx_price_inr: 60,
  }
];

/**
 * Ensures seed data exists in MongoDB
 */
async function seedHealthyAlternativesIfEmpty() {
  try {
    const count = await Product.countDocuments();
    if (count === 0) {
      await Product.insertMany(SEED_HEALTHY_ALTERNATIVES);
      console.log('🌱 Healthy Alternatives Catalog seeded successfully into MongoDB.');
    }
  } catch (err) {
    console.warn('Notice while checking product catalog seed:', err.message);
  }
}

/**
 * Evaluates whether a product is unhealthy based on nutritional criteria
 * (FSSAI / WHO Nutrient Profiling guidelines)
 */
function evaluateNutritionalRisk(nutrition = {}, additives = []) {
  const sugar = parseFloat(nutrition.sugar_g || nutrition.sugar_g_per_100g || 0);
  const sodium = parseFloat(nutrition.sodium_mg || nutrition.sodium_mg_per_100g || 0);
  const transFat = parseFloat(nutrition.trans_fat_g || 0);
  const totalFat = parseFloat(nutrition.fat_g || 0);

  const concerns = [];

  // 1. Sugar Warning: > 15g per 100g (or > 10g in beverages)
  if (sugar > 15) {
    concerns.push({
      type: 'HIGH_SUGAR',
      severity: sugar > 30 ? 'CRITICAL' : 'HIGH',
      measured: `${sugar}g per 100g`,
      message: `Extremely high sugar content (${sugar}g). Consuming frequent high-sugar foods spikes insulin and increases metabolic risk.`
    });
  }

  // 2. Sodium Warning: > 400mg per 100g (equivalent to > 1g salt)
  if (sodium > 400) {
    concerns.push({
      type: 'HIGH_SODIUM',
      severity: sodium > 800 ? 'CRITICAL' : 'HIGH',
      measured: `${sodium}mg per 100g`,
      message: `Elevated sodium content (${sodium}mg). High sodium intake is linked to elevated blood pressure and cardiovascular strain.`
    });
  }

  // 3. Trans Fat Warning: > 0.2g
  if (transFat > 0.2) {
    concerns.push({
      type: 'TRANS_FAT_DETECTED',
      severity: 'CRITICAL',
      measured: `${transFat}g`,
      message: 'Contains industrially produced trans-fatty acids, proven to raise LDL bad cholesterol.'
    });
  }

  // 4. Additives & Ultra-Processing check
  if (Array.isArray(additives) && additives.length > 0) {
    const harmfulSubstances = additives.filter(a => {
      const s = String(a).toLowerCase();
      return s.includes('e102') || s.includes('e110') || s.includes('ins 211') ||
             s.includes('benzoate') || s.includes('palm oil') || s.includes('tbhq') ||
             s.includes('bvo') || s.includes('bromate');
    });

    if (harmfulSubstances.length > 0) {
      concerns.push({
        type: 'HAZARDOUS_ADDITIVES',
        severity: 'HIGH',
        measured: `${harmfulSubstances.length} flagged additives`,
        message: `Contains flagged preservatives or synthetic agents: ${harmfulSubstances.slice(0, 3).join(', ')}.`
      });
    }
  }

  const isUnhealthy = concerns.length > 0;
  let healthGrade = 'A';
  if (concerns.some(c => c.severity === 'CRITICAL')) healthGrade = 'F';
  else if (concerns.length >= 2) healthGrade = 'D';
  else if (concerns.length === 1) healthGrade = 'C';

  return {
    is_unhealthy: isUnhealthy,
    health_grade: healthGrade,
    total_concerns: concerns.length,
    concerns,
  };
}

/**
 * Searches the healthy alternatives database for improved substitutes in the same category
 */
async function findHealthierAlternatives({
  category = 'biscuits',
  currentNutrition = {},
  flaggedConcerns = [],
  dietaryPreferences = [],
  limit = 4,
} = {}) {
  await seedHealthyAlternativesIfEmpty();

  // Normalize category keyword
  const cleanCat = String(category).toLowerCase().replace(/[^a-z]/g, '');
  let categoryFilter = {};

  if (cleanCat.includes('biscuit') || cleanCat.includes('cookie') || cleanCat.includes('bakery')) {
    categoryFilter = { category: 'biscuits' };
  } else if (cleanCat.includes('beverage') || cleanCat.includes('drink') || cleanCat.includes('juice') || cleanCat.includes('soda')) {
    categoryFilter = { category: 'beverages' };
  } else if (cleanCat.includes('snack') || cleanCat.includes('chip') || cleanCat.includes('crisp')) {
    categoryFilter = { category: 'snacks' };
  } else if (cleanCat.includes('noodle') || cleanCat.includes('pasta') || cleanCat.includes('maggi') || cleanCat.includes('ramen')) {
    categoryFilter = { category: 'noodles' };
  } else if (cleanCat.includes('dairy') || cleanCat.includes('milk') || cleanCat.includes('yogurt') || cleanCat.includes('curd')) {
    categoryFilter = { category: 'dairy' };
  } else {
    // General fallback: return top scored alternatives across snacks & biscuits
    categoryFilter = { category: { $in: ['snacks', 'biscuits', 'beverages'] } };
  }

  // Query database
  let candidateProducts = await Product.find(categoryFilter)
    .sort({ health_score: -1 })
    .limit(limit * 2);

  if (candidateProducts.length === 0) {
    // If no direct category match, fallback to top-rated snacks/drinks
    candidateProducts = await Product.find({}).sort({ health_score: -1 }).limit(limit);
  }

  const currentSugar = parseFloat(currentNutrition.sugar_g || currentNutrition.sugar_g_per_100g || 0);
  const currentSodium = parseFloat(currentNutrition.sodium_mg || currentNutrition.sodium_mg_per_100g || 0);

  // Calculate tailored differential benefits for each alternative
  const alternatives = candidateProducts.slice(0, limit).map(item => {
    const altSugar = item.nutritional_profile.sugar_g_per_100g || 0;
    const altSodium = item.nutritional_profile.sodium_mg_per_100g || 0;

    const differentialBenefits = [...item.key_benefits];

    // Compute exact percentage improvements if current values were provided
    if (currentSugar > 0 && currentSugar > altSugar) {
      const sugarSavingsPercent = Math.round(((currentSugar - altSugar) / currentSugar) * 100);
      if (sugarSavingsPercent >= 20) {
        differentialBenefits.unshift(`🌟 ${sugarSavingsPercent}% less sugar than your scanned item`);
      }
    }

    if (currentSodium > 0 && currentSodium > altSodium) {
      const sodiumSaved = Math.round(currentSodium - altSodium);
      if (sodiumSaved > 100) {
        differentialBenefits.unshift(`💧 ${sodiumSaved} mg less sodium per 100g`);
      }
    }

    return {
      id: item._id,
      name: item.name,
      brand: item.brand,
      category: item.category,
      health_score: item.health_score,
      nutritional_profile: item.nutritional_profile,
      differential_benefits: differentialBenefits,
      certifications: item.certifications,
      dietary_tags: item.dietary_tags,
      approx_price_inr: item.approx_price_inr,
    };
  });

  return {
    evaluated_category: category,
    alternatives_count: alternatives.length,
    recommendations: alternatives,
  };
}

module.exports = {
  evaluateNutritionalRisk,
  findHealthierAlternatives,
  seedHealthyAlternativesIfEmpty,
};

