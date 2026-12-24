/**
 * healthReportService.js
 * ----------------------
 * Personalized Health Insights & Weekly Diet Risk Reporting Service.
 * Aggregates user scanning history over the last 7 days to calculate cumulative exposure
 * to refined sugar, sodium, chemical preservatives, and generates a dynamic Weekly Diet Risk Score.
 */

const ScanHistory = require('../models/ScanHistory');

/**
 * Logs a product scan event into the user's permanent scanning history
 */
async function logUserScan({
  userId,
  product_name,
  brand = 'Unspecified Brand',
  category = 'Packaged Food',
  nutritional_values = {},
  flagged_additives = [],
  scan_score = 75,
  scan_source = 'Label Scan',
}) {
  if (!userId) {
    throw new Error('User ID is required to log scan history.');
  }

  const sugar = parseFloat(nutritional_values.sugar_g || nutritional_values.sugar || 0);
  const sodium = parseFloat(nutritional_values.sodium_mg || nutritional_values.sodium || 0);
  const transFat = parseFloat(nutritional_values.trans_fat_g || 0);
  const calories = parseFloat(nutritional_values.calories_kcal || nutritional_values.calories || 0);

  const tags = [];
  if (sugar > 15) tags.push('high_sugar');
  if (sodium > 400) tags.push('high_sodium');
  if (transFat > 0.2) tags.push('trans_fat_present');
  if (flagged_additives && flagged_additives.length > 0) tags.push('preservative_heavy');
  if (tags.length === 0) tags.push('safe');

  let dietRiskRating = 'Safe';
  if (tags.includes('trans_fat_present') || (tags.includes('high_sugar') && tags.includes('high_sodium'))) {
    dietRiskRating = 'Critical Risk';
  } else if (tags.includes('high_sugar') || tags.includes('high_sodium') || tags.includes('preservative_heavy')) {
    dietRiskRating = 'High Risk';
  } else if (scan_score < 70) {
    dietRiskRating = 'Moderate Risk';
  }

  const record = await ScanHistory.create({
    userId,
    product_name,
    brand,
    category,
    nutritional_values: {
      sugar_g: sugar,
      sodium_mg: sodium,
      calories_kcal: calories,
      fat_g: parseFloat(nutritional_values.fat_g || 0),
      trans_fat_g: transFat,
    },
    flagged_additives: Array.isArray(flagged_additives) ? flagged_additives : [],
    flagged_additives_count: (flagged_additives || []).length,
    health_risk_tags: tags,
    diet_risk_rating: dietRiskRating,
    scan_score: Math.min(100, Math.max(0, scan_score)),
    scan_source,
  });

  return record;
}

/**
 * Aggregates user's scan history over the last 7 days and computes Weekly Health Report
 */
async function generateWeeklyHealthReport(userId) {
  if (!userId) {
    throw new Error('Valid User ID required to generate health report.');
  }

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Retrieve scans in the 7-day window
  const scans = await ScanHistory.find({
    userId,
    timestamp: { $gte: sevenDaysAgo }
  }).sort({ timestamp: 1 });

  // Fallback if no scans in the last 7 days: check recent lifetime scans
  if (scans.length === 0) {
    return {
      user_id: userId,
      period: 'Past 7 Days',
      has_scans: false,
      total_scans: 0,
      weekly_diet_risk_score: 0,
      weekly_grade: 'N/A',
      summary_message: 'No food scans recorded in the past 7 days. Start scanning food labels to unlock your weekly nutritional risk audit!',
      actionable_insights: [
        'Scan at least 3 packaged products or produce items this week to establish your nutritional baseline.'
      ],
      exposure_totals: {
        total_sugar_g: 0,
        total_sodium_mg: 0,
        total_calories_kcal: 0,
        flagged_preservatives_count: 0
      },
      day_by_day_breakdown: []
    };
  }

  // Aggregate Metrics
  let totalSugar = 0;
  let totalSodium = 0;
  let totalCalories = 0;
  let totalPreservatives = 0;
  let highRiskCount = 0;
  let healthyCount = 0;
  let sumScore = 0;

  const tagFrequency = {};
  const dayBuckets = {};

  // Initialize day buckets for the past 7 days
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dateKey = d.toISOString().split('T')[0];
    const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
    dayBuckets[dateKey] = {
      date: dateKey,
      day: dayName,
      scan_count: 0,
      sugar_g: 0,
      sodium_mg: 0,
      score_sum: 0
    };
  }

  scans.forEach(scan => {
    const sugar = scan.nutritional_values.sugar_g || 0;
    const sodium = scan.nutritional_values.sodium_mg || 0;
    const cal = scan.nutritional_values.calories_kcal || 0;
    const presCount = scan.flagged_additives_count || 0;

    totalSugar += sugar;
    totalSodium += sodium;
    totalCalories += cal;
    totalPreservatives += presCount;
    sumScore += scan.scan_score;

    if (scan.diet_risk_rating === 'Safe') {
      healthyCount++;
    } else {
      highRiskCount++;
    }

    (scan.health_risk_tags || []).forEach(tag => {
      tagFrequency[tag] = (tagFrequency[tag] || 0) + 1;
    });

    const scanDateKey = scan.timestamp.toISOString().split('T')[0];
    if (dayBuckets[scanDateKey]) {
      dayBuckets[scanDateKey].scan_count += 1;
      dayBuckets[scanDateKey].sugar_g += sugar;
      dayBuckets[scanDateKey].sodium_mg += sodium;
      dayBuckets[scanDateKey].score_sum += scan.scan_score;
    }
  });

  const avgProductScore = Math.round(sumScore / scans.length);

  // Weekly Diet Risk Score (0 = Completely Healthy, 100 = Critical Danger)
  // Weighted: 40% based on unhealthy scan ratio, 30% average score inversion, 30% sugar/sodium penalty
  const unhealthyRatio = highRiskCount / scans.length;
  const scoreInversion = (100 - avgProductScore) / 100;
  const additivePenalty = Math.min(1.0, totalPreservatives / 10);

  const rawRiskScore = (unhealthyRatio * 45) + (scoreInversion * 35) + (additivePenalty * 20);
  const weeklyDietRiskScore = Math.round(Math.min(100, Math.max(0, rawRiskScore)));

  // Determine Letter Grade
  let grade = 'A+';
  let badgeColor = '#2ECC71'; // Green
  let statusVerdict = 'Excellent Nutritional Quality';

  if (weeklyDietRiskScore > 75) {
    grade = 'F';
    badgeColor = '#C0392B'; // Crimson
    statusVerdict = 'High Ultra-Processed Diet Risk';
  } else if (weeklyDietRiskScore > 55) {
    grade = 'D';
    badgeColor = '#E67E22'; // Orange
    statusVerdict = 'Elevated Additive & Sodium Exposure';
  } else if (weeklyDietRiskScore > 35) {
    grade = 'C';
    badgeColor = '#F1C40F'; // Yellow
    statusVerdict = 'Moderate Processing Exposure';
  } else if (weeklyDietRiskScore > 15) {
    grade = 'B';
    badgeColor = '#27AE60';
    statusVerdict = 'Good Clean Diet Balance';
  }

  // Generate dynamic, actionable health recommendations
  const insights = [];
  if (totalSugar > 100) {
    insights.push(`⚠️ Cumulative sugar in your scanned foods reached ${Math.round(totalSugar)}g this week. Switch your biscuit and drink choices to whole-fruit or jaggery-sweetened alternatives.`);
  }
  if (totalSodium > 3000) {
    insights.push(`💧 Sodium intake across scanned snacks totaled ${Math.round(totalSodium)}mg. Consider baked multigrain snacks instead of fried potato crisps.`);
  }
  if (totalPreservatives >= 5) {
    insights.push(`🧪 You were exposed to ${totalPreservatives} synthetic additives (e.g. INS 211, E102). Prioritize clean-label certified foods.`);
  }
  if (healthyCount > highRiskCount) {
    insights.push(`🎉 Great job! ${Math.round((healthyCount / scans.length) * 100)}% of your scanned foods met safe, clean-eating benchmarks.`);
  } else {
    insights.push(`💡 Try substituting at least 2 processed snacks each week with clean alternatives from your recommendation feed.`);
  }

  const dayByDay = Object.values(dayBuckets).map(b => ({
    date: b.date,
    day: b.day,
    scans: b.scan_count,
    avg_score: b.scan_count > 0 ? Math.round(b.score_sum / b.scan_count) : 0,
    sugar_g: Math.round(b.sugar_g),
    sodium_mg: Math.round(b.sodium_mg),
  }));

  return {
    user_id: userId,
    period: 'Past 7 Days',
    has_scans: true,
    total_scans: scans.length,
    healthy_scans: healthyCount,
    unhealthy_scans: highRiskCount,
    weekly_diet_risk_score: weeklyDietRiskScore,
    weekly_grade: grade,
    badge_color: badgeColor,
    status_verdict: statusVerdict,
    average_scan_score: avgProductScore,
    exposure_totals: {
      total_sugar_g: Math.round(totalSugar),
      total_sodium_mg: Math.round(totalSodium),
      total_calories_kcal: Math.round(totalCalories),
      flagged_preservatives_count: totalPreservatives,
      daily_avg_sugar_g: Math.round(totalSugar / 7),
      daily_avg_sodium_mg: Math.round(totalSodium / 7)
    },
    risk_tags_distribution: tagFrequency,
    day_by_day_breakdown: dayByDay,
    actionable_insights: insights,
  };
}

module.exports = {
  logUserScan,
  generateWeeklyHealthReport,
};

