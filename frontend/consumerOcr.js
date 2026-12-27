/**
 * consumerOcr.js
 * --------------
 * Multi-image Tesseract.js OCR & User Verification module for Consumer Mode.
 * Supports uploading Front, Back, and Ingredient/Nutrition packaging photos,
 * extracting MFG/EXP dates, MRP, Net Quantity, Manufacturer, FSSAI No., and Ingredients,
 * and letting the user verify/correct every field before running the unified audit.
 */

(function () {
  const multiInput = document.getElementById('multiLabelImages');
  const ocrStatusEl = document.getElementById('multiOcrStatus');
  const verifyPanel = document.getElementById('ocrVerifyPanel');
  const applyVerifyBtn = document.getElementById('applyVerifiedOcrBtn');

  if (!multiInput || !verifyPanel) return;

  const stopActiveCamera = () => {
    if (typeof window.stopCameraScan === 'function') {
      window.stopCameraScan();
    }
  };

  function isValidDateString(str) {
    if (!str) return false;
    const s = str.trim();
    const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmy) {
      const d = Number(dmy[1]), m = Number(dmy[2]), y = Number(dmy[3]);
      if (m < 1 || m > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    }
    const my = s.match(/^(\d{1,2})[-/.](\d{4})$/);
    if (my) {
      const m = Number(my[1]);
      return m >= 1 && m <= 12;
    }
    const mmmY = s.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s,-]+(\d{4})$/i);
    if (mmmY) return true;
    const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (ymd) {
      const y = Number(ymd[1]), m = Number(ymd[2]), d = Number(ymd[3]);
      if (m < 1 || m > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    }
    return false;
  }

  function extractPackagingFields(combinedText) {
    const clean = combinedText.replace(/\r/g, '\n');
    const flat = clean.replace(/\s+/g, ' ');

    const dateToken = '(\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}|\\d{1,2}[-/.]\\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[\\s,-]+\\d{4}|\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2})';
    const mfgMatch = flat.match(new RegExp('(?:MFG|MFD|MFR|PKD|PACKED)\\s*(?:DATE|ON)?\\s*[:.\\-]?\\s*' + dateToken, 'i'));
    const expMatch = flat.match(new RegExp('(?:EXP|EXPIRY|USE\\s*BY|BEST\\s*BEFORE)\\s*(?:DATE)?\\s*[:.\\-]?\\s*' + dateToken, 'i'));

    const mrpMatch = flat.match(/(?:M\.?R\.?P\.?|MRP)\s*[:.\-]?\s*(?:₹|Rs\.?|INR)?\s*(\d+(?:\.\d{1,2})?)/i);
    const netQtyMatch = flat.match(/(?:NET\s*(?:WT|WEIGHT|QTY|QUANTITY|VOL|VOLUME))\s*[:.\-]?\s*(\d+(?:\.\d+)?\s*(?:g|kg|ml|l|ltr|gm|grams?))/i);
    const fssaiMatch = flat.match(/(?:FSSAI|LIC\.?\s*NO\.?)\s*[:.\-]?\s*(\d{14})/i) || flat.match(/\b(\d{14})\b/);
    const mfrMatch = flat.match(/(?:MFG\.?\s*BY|MANUFACTURED\s*BY|MARKETED\s*BY)\s*[:.\-]?\s*([^\n.;]{4,80})/i);
    const ingMatch = flat.match(/ingredients?\s*[:\-]?\s*([\s\S]{5,600}?)(?=\n\s*(?:nutrition|allergen|contains|net\s*w|mrp|mfg|best\s*before|expiry)|$)/i);

    return {
      manufacturing_date: mfgMatch && isValidDateString(mfgMatch[1]) ? mfgMatch[1].trim() : '',
      expiry_date: expMatch && isValidDateString(expMatch[1]) ? expMatch[1].trim() : '',
      mrp: mrpMatch ? `₹${mrpMatch[1]}` : '',
      net_quantity: netQtyMatch ? netQtyMatch[1].trim() : '',
      fssai_license_number: fssaiMatch ? fssaiMatch[1] : '',
      manufacturer: mfrMatch ? mfrMatch[1].trim() : '',
      ingredients: ingMatch ? ingMatch[1].replace(/\s+/g, ' ').trim() : '',
    };
  }

  multiInput.addEventListener('click', stopActiveCamera);

  multiInput.addEventListener('change', async (e) => {
    stopActiveCamera();
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (typeof Tesseract === 'undefined') {
      if (ocrStatusEl) {
        ocrStatusEl.style.display = 'block';
        ocrStatusEl.innerHTML = '<span style="color:#b91c1c;">⚠️ Tesseract.js OCR library not loaded. You can still enter fields manually below.</span>';
      }
      verifyPanel.style.display = 'block';
      return;
    }

    if (ocrStatusEl) {
      ocrStatusEl.style.display = 'block';
      ocrStatusEl.innerHTML = `<i class="fas fa-spinner fa-spin" style="color:#2563eb;"></i> Running Tesseract OCR on ${files.length} image(s)...`;
    }

    let combinedText = '';
    let successCount = 0;

    for (let i = 0; i < files.length; i++) {
      try {
        const res = await Tesseract.recognize(files[i], 'eng');
        const txt = res && res.data && res.data.text ? res.data.text : '';
        if (txt.trim()) {
          combinedText += '\n' + txt;
          successCount++;
        }
      } catch (err) {
        console.warn(`OCR failed for image ${i + 1}:`, err);
      }
    }

    if (successCount === 0) {
      if (ocrStatusEl) {
        ocrStatusEl.innerHTML = '<span style="color:#b45309;">⚠️ Could not extract readable text from the uploaded image(s). Please verify or enter details manually below.</span>';
      }
    } else {
      if (ocrStatusEl) {
        ocrStatusEl.innerHTML = `<span style="color:#15803d;">✅ OCR completed on ${successCount}/${files.length} image(s). Please verify and correct extracted fields below before running audit.</span>`;
      }
    }

    const extracted = extractPackagingFields(combinedText);
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val || '';
    };

    setVal('ocr_mfg', extracted.manufacturing_date);
    setVal('ocr_exp', extracted.expiry_date);
    setVal('ocr_mrp', extracted.mrp);
    setVal('ocr_qty', extracted.net_quantity);
    setVal('ocr_fssai', extracted.fssai_license_number);
    setVal('ocr_mfr', extracted.manufacturer);
    setVal('ocr_ing', extracted.ingredients);
    setVal('ocr_raw_preview', combinedText.trim().slice(0, 800));

    verifyPanel.style.display = 'block';
    multiInput.value = '';
  });

  if (applyVerifyBtn) {
    applyVerifyBtn.addEventListener('click', async () => {
      const val = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : '';
      };

      const mfg = val('ocr_mfg');
      const exp = val('ocr_exp');

      if (exp && !isValidDateString(exp)) {
        alert(`Invalid Expiry Date format: "${exp}". Use DD/MM/YYYY, MM/YYYY, or YYYY-MM-DD.`);
        return;
      }
      if (mfg && !isValidDateString(mfg)) {
        alert(`Invalid Manufacturing Date format: "${mfg}". Use DD/MM/YYYY, MM/YYYY, or YYYY-MM-DD.`);
        return;
      }

      const ingText = val('ocr_ing');
      const ingredients = ingText
        ? ingText.split(/[,;]+/).map(s => s.trim()).filter(Boolean)
        : [];

      const observations = [];
      document.querySelectorAll('.pkg-obs-checkbox:checked').forEach(cb => {
        observations.push(cb.value);
      });

      const verifiedLabelData = {
        product_name: val('ocr_name') || (window.latestLabelData && window.latestLabelData.product_name) || (document.getElementById('p_name') ? document.getElementById('p_name').value.trim() : null) || null,
        manufacturer: val('ocr_mfr') || null,
        mrp: val('ocr_mrp') || null,
        net_quantity: val('ocr_qty') || null,
        fssai_license_number: val('ocr_fssai') || null,
        manufacturing_date: mfg || null,
        expiry_date: exp || null,
        ingredients,
      };

      window.latestLabelData = Object.assign({}, window.latestLabelData || {}, verifiedLabelData);

      // Sync verified fields into main form
      if (verifiedLabelData.product_name && document.getElementById('p_name')) {
        document.getElementById('p_name').value = verifiedLabelData.product_name;
      }
      if (ingredients.length > 0 && document.getElementById('p_ing')) {
        document.getElementById('p_ing').value = ingredients.join(', ');
      }
      if (verifiedLabelData.fssai_license_number && document.getElementById('fssai')) {
        document.getElementById('fssai').value = verifiedLabelData.fssai_license_number;
      }

      if (typeof window.callUnifiedAuditAPI === 'function') {
        await window.callUnifiedAuditAPI({
          labelData: window.latestLabelData,
          barcodeData: window.latestBarcodeData || null,
          packagingObservations: observations,
          questionnairePenalty: window.latestQuestionnairePenalty || 0,
        });
      }
    });
  }
})();
