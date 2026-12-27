/**
 * labValidationService.js
 * -----------------------
 * Automatic validation engine for Laboratory Mode readings and test entries.
 * Performs numeric validation, unit validation, calibration status checks,
 * duplicate handling, and verified reference-standard comparison.
 *
 * IMPORTANT: Never invents FSSAI limits. If no verified FoodStandard exists for
 * the exact category + parameter + unit, status remains 'Not evaluated'.
 */

const PARAMETER_CATALOG = {
  pH: { group: 'Physical', expectedUnits: ['pH'], numeric: true, sensorFeasible: true, defaultMethod: 'Electrometric (Calibrated Digital pH Meter)' },
  Moisture: { group: 'Physical', expectedUnits: ['%', '% w/w'], numeric: true, sensorFeasible: false, defaultMethod: 'Oven-Drying / Halogen Moisture Analyzer' },
  Temperature: { group: 'Physical', expectedUnits: ['°C', 'C', '°F'], numeric: true, sensorFeasible: true, defaultMethod: 'Calibrated Digital Probe / RTD' },
  Protein: { group: 'Nutritional', expectedUnits: ['g/100g', '%'], numeric: true, sensorFeasible: false, defaultMethod: 'Kjeldahl Nitrogen Method' },
  Fat: { group: 'Nutritional', expectedUnits: ['g/100g', '%'], numeric: true, sensorFeasible: false, defaultMethod: 'Soxhlet / Gerber Extraction' },
  Sugar: { group: 'Nutritional', expectedUnits: ['g/100g', '%'], numeric: true, sensorFeasible: false, defaultMethod: 'HPLC / Lane-Eynon Titration' },
  'Microbial testing': { group: 'Microbiological/Chemical', expectedUnits: ['CFU/g', 'CFU/ml', 'Qualitative'], numeric: false, sensorFeasible: false, defaultMethod: 'Plate Count / ISO Microbiological Assay' },
  'Adulteration testing': { group: 'Microbiological/Chemical', expectedUnits: ['Qualitative', '%', 'mg/kg'], numeric: false, sensorFeasible: false, defaultMethod: 'Validated Chemical Spot / Spectrophotometric Test' },
  'Preservative analysis': { group: 'Microbiological/Chemical', expectedUnits: ['mg/kg', 'ppm'], numeric: true, sensorFeasible: false, defaultMethod: 'HPLC-UV / Titrimetric Assay' },
  'Heavy metal analysis': { group: 'Microbiological/Chemical', expectedUnits: ['mg/kg', 'ppm', 'ppb'], numeric: true, sensorFeasible: false, defaultMethod: 'AAS / ICP-MS' },
  'Chemical analysis': { group: 'Microbiological/Chemical', expectedUnits: ['mg/kg', 'ppm', '%', 'Qualitative'], numeric: false, sensorFeasible: false, defaultMethod: 'Validated Analytical Chemistry Method' },
};

const CATEGORY_DEFAULT_PARAMETERS = {
  Dairy: ['pH', 'Moisture', 'Temperature', 'Protein', 'Fat', 'Adulteration testing', 'Microbial testing'],
  Bakery: ['Moisture', 'pH', 'Sugar', 'Fat', 'Preservative analysis'],
  Snacks: ['Moisture', 'Fat', 'Sugar', 'Preservative analysis', 'Chemical analysis'],
  Beverages: ['pH', 'Temperature', 'Sugar', 'Preservative analysis', 'Microbial testing'],
  'Grains and Pulses': ['Moisture', 'Adulteration testing', 'Heavy metal analysis', 'Microbial testing'],
  Spices: ['Moisture', 'Adulteration testing', 'Heavy metal analysis', 'Chemical analysis'],
  'Frozen and Ready-to-Eat': ['Temperature', 'pH', 'Microbial testing', 'Protein', 'Fat'],
  'Oils and Fats': ['Fat', 'Moisture', 'Adulteration testing', 'Chemical analysis'],
};

/**
 * Validates a laboratory test reading or instrument reading.
 */
function validateTestReading({
  parameterName,
  measuredValue,
  unit,
  instrument = null,
  hasDuplicate = false,
  foodStandard = null,
  isSimulated = false,
}) {
  const flags = [];
  const spec = PARAMETER_CATALOG[parameterName] || null;

  // 1. Missing value check
  if (measuredValue === undefined || measuredValue === null || String(measuredValue).trim() === '') {
    return {
      isValidInput: false,
      error: `Measured value is required for parameter "${parameterName}".`,
      validationStatus: 'Not evaluated',
      flags: ['Missing measured value.'],
    };
  }

  // 2. Missing unit check
  const cleanUnit = unit ? String(unit).trim() : '';
  if (!cleanUnit) {
    return {
      isValidInput: false,
      error: `Unit is required for parameter "${parameterName}".`,
      validationStatus: 'Not evaluated',
      flags: ['Missing unit.'],
    };
  }

  // 3. Numeric validation
  let parsedNumeric = null;
  const expectsNumeric = spec ? spec.numeric : false;
  if (expectsNumeric) {
    parsedNumeric = Number(measuredValue);
    if (!Number.isFinite(parsedNumeric)) {
      return {
        isValidInput: false,
        error: `Invalid numeric value "${measuredValue}" for "${parameterName}".`,
        validationStatus: 'Not evaluated',
        flags: [`Non-numeric value "${measuredValue}" rejected.`],
      };
    }

    // Physical sanity bounds
    if (parameterName === 'pH' && (parsedNumeric < 0 || parsedNumeric > 14)) {
      return {
        isValidInput: false,
        error: `pH value ${parsedNumeric} is out of physical range (0–14).`,
        validationStatus: 'Requires review',
        flags: [`pH ${parsedNumeric} out of physical 0–14 scale.`],
      };
    }
    if (parameterName === 'Moisture' && (parsedNumeric < 0 || parsedNumeric > 100)) {
      return {
        isValidInput: false,
        error: `Moisture percentage ${parsedNumeric}% is out of physical range (0–100%).`,
        validationStatus: 'Requires review',
        flags: [`Moisture ${parsedNumeric}% out of 0–100% range.`],
      };
    }
  } else if (!Number.isNaN(Number(measuredValue)) && String(measuredValue).trim() !== '') {
    parsedNumeric = Number(measuredValue);
  }

  // 4. Unit validation
  if (spec && spec.expectedUnits.length > 0) {
    const unitMatch = spec.expectedUnits.some(u => u.toLowerCase() === cleanUnit.toLowerCase());
    if (!unitMatch) {
      return {
        isValidInput: false,
        error: `Invalid unit "${cleanUnit}" for "${parameterName}". Expected: ${spec.expectedUnits.join(', ')}.`,
        validationStatus: 'Not evaluated',
        flags: [`Unit mismatch: got "${cleanUnit}", expected ${spec.expectedUnits.join('/')}.`],
      };
    }
  }

  // 5. Calibration status check
  let requiresReview = false;
  if (instrument && instrument.calibrationStatus && instrument.calibrationStatus !== 'Calibrated') {
    requiresReview = true;
    flags.push(`Instrument "${instrument.instrumentId || instrument.name}" status is "${instrument.calibrationStatus}". Calibration required before official use.`);
  }

  // 6. Duplicate reading check
  if (hasDuplicate) {
    requiresReview = true;
    flags.push(`Duplicate reading detected for "${parameterName}" on this sample.`);
  }

  if (isSimulated) {
    flags.push('SIMULATED READING (Test Mode — not from physical laboratory hardware).');
  }

  if (requiresReview) {
    return {
      isValidInput: true,
      parsedValue: parsedNumeric !== null ? parsedNumeric : measuredValue,
      validationStatus: 'Requires review',
      flags,
    };
  }

  // 7. Reference standard comparison (ONLY when a Verified FoodStandard exists)
  if (foodStandard && foodStandard.verificationStatus === 'Verified' && parsedNumeric !== null) {
    const minVal = foodStandard.minValue;
    const maxVal = foodStandard.maxValue;
    const belowMin = minVal !== null && minVal !== undefined && parsedNumeric < minVal;
    const aboveMax = maxVal !== null && maxVal !== undefined && parsedNumeric > maxVal;

    if (belowMin || aboveMax) {
      flags.push(
        `Outside verified reference range (${minVal ?? '-∞'} to ${maxVal ?? '+∞'} ${foodStandard.unit}) per ${foodStandard.applicableRegulation}.`
      );
      return {
        isValidInput: true,
        parsedValue: parsedNumeric,
        validationStatus: 'Outside configured reference range',
        flags,
      };
    }

    flags.push(
      `Within verified reference range (${minVal ?? '-∞'} to ${maxVal ?? '+∞'} ${foodStandard.unit}) per ${foodStandard.applicableRegulation}.`
    );
    return {
      isValidInput: true,
      parsedValue: parsedNumeric,
      validationStatus: 'Within configured reference range',
      flags,
    };
  }

  // No verified standard configured -> Not evaluated (never invent universal limits)
  flags.push('No verified FSSAI reference standard configured for this category/parameter; marked Not evaluated.');
  return {
    isValidInput: true,
    parsedValue: parsedNumeric !== null ? parsedNumeric : measuredValue,
    validationStatus: 'Not evaluated',
    flags,
  };
}

module.exports = {
  PARAMETER_CATALOG,
  CATEGORY_DEFAULT_PARAMETERS,
  validateTestReading,
};
