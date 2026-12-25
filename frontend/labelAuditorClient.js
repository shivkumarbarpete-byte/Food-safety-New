/**
 * labelAuditorClient.js
 * ---------------------
 * Unified client-side handler for the Smart Food Label & Regulatory Safety Auditor.
 * Renders results from ALL paths (Label Upload, Camera Barcode, Barcode Image,
 * Manual EAN-13, Manual Form, and Consumer Questionnaire) into the shared dashboard.
 */

(function () {
  const getBackendUrl = () => window.API_BASE || 'http://localhost:5000';

  const dropZone = document.getElementById('labelDropZone');
  const fileInput = document.getElementById('labelImage');
  const imgPreviewContainer = document.getElementById('imagePreview');
  const imgElement = document.getElementById('labelImgElement');
  const loadingIndicator = document.getElementById('labelAuditLoading');
  const placeholderBox = document.getElementById('labelAuditPlaceholder');
  const dashboard = document.getElementById('labelAuditDashboard');
  const statusBadge = document.getElementById('labelAuditorStatusBadge');

  const verdictBanner = document.getElementById('auditVerdictBanner');
  const verdictText = document.getElementById('auditVerdictText');
  const expiryTag = document.getElementById('auditExpiryTag');
  const scoreValue = document.getElementById('auditScoreValue');
  const mfgDateEl = document.getElementById('auditMfgDate');
  const expDateEl = document.getElementById('auditExpDate');
  const shelfLifeEl = document.getElementById('auditShelfLife');
  const additivesContainer = document.getElementById('auditAdditivesBadges');
  const allergensContainer = document.getElementById('auditAllergensBadges');
  const flagsList = document.getElementById('auditFlagsList');

  const stopActiveCamera = () => {
    if (typeof window.stopCameraScan === 'function') {
      window.stopCameraScan();
    }
  };

  if (dropZone && fileInput) {
    dropZone.addEventListener('click', () => {
      stopActiveCamera();
      fileInput.click();
    });

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#1d4ed8';
      dropZone.style.background = '#dbeafe';
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = '#2563eb';
      dropZone.style.background = '#eff6ff';
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#2563eb';
      dropZone.style.background = '#eff6ff';
      stopActiveCamera();
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFileSelection(e.dataTransfer.files[0]);
      }
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      stopActiveCamera();
      if (e.target.files && e.target.files.length > 0) {
        handleFileSelection(e.target.files[0]);
      }
    });
  }

  function handleFileSelection(file) {
    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = function (evt) {
      if (imgElement) imgElement.src = evt.target.result;
      if (imgPreviewContainer) imgPreviewContainer.style.display = 'block';
    };
    reader.readAsDataURL(file);

    uploadAndAnalyze(file);
  }

  async function uploadAndAnalyze(file) {
    if (loadingIndicator) {
      loadingIndicator.style.display = 'block';
      loadingIndicator.innerHTML = `
        <i class="fas fa-spinner fa-spin" style="font-size: 1.8rem; color: #2563eb; margin-bottom: 8px;"></i>
        <div style="font-weight: 600; color: #1e293b;">Extracting visible label text with Gemini 2.5 Flash...</div>
        <small style="color: #64748b;">Evaluating through unified Regulatory Safety Auditor</small>
      `;
    }
    if (placeholderBox) placeholderBox.style.display = 'none';
    if (dashboard) dashboard.style.display = 'none';
    if (statusBadge) {
      statusBadge.textContent = 'Auditing Label...';
      statusBadge.style.background = '#fef3c7';
      statusBadge.style.color = '#b45309';
    }

    const formData = new FormData();
    formData.append('labelImage', file, file.name || 'label.jpg');
    if (window.latestBarcodeData) {
      formData.append('barcodeData', JSON.stringify(window.latestBarcodeData));
    }

    const token = localStorage.getItem('fs_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      const response = await fetch(`${getBackendUrl()}/api/v1/audit-label`, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server responded with HTTP ${response.status}`);
      }

      const resJson = await response.json();
      const extracted = resJson.extracted || {};
      const audit = resJson.audit;

      window.latestLabelData = extracted;
      window.latestAuditResult = audit;

      // If only a barcode was visible (no ingredients), automatically run barcode lookup
      if (
        audit &&
        audit.verdict_code === 'insufficient' &&
        resJson.barcode_detected &&
        typeof window.fetchProductFromAPI === 'function'
      ) {
        if (statusBadge) {
          statusBadge.textContent = `Barcode ${resJson.barcode_detected} detected — looking up...`;
        }
        await window.fetchProductFromAPI(resJson.barcode_detected);
        return;
      }

      if (!audit.name_mismatch) {
        autoFillFormInputs(extracted);
      }

      renderUnifiedAuditResult(audit);
    } catch (err) {
      console.error('Label Audit failed:', err);
      if (statusBadge) {
        statusBadge.textContent = 'Audit Failed';
        statusBadge.style.background = '#fee2e2';
        statusBadge.style.color = '#991b1b';
      }
      if (placeholderBox) {
        placeholderBox.style.display = 'block';
        placeholderBox.innerHTML = `
          <div style="color:#ef4444; font-weight:600;"><i class="fas fa-exclamation-triangle"></i> Label Audit Error</div>
          <div style="color:#64748b; font-size:0.85rem; margin-top:4px;">${err.message}</div>
        `;
      }
    } finally {
      if (loadingIndicator) loadingIndicator.style.display = 'none';
    }
  }

  function autoFillFormInputs(data) {
    if (!data) return;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null && val !== '') {
        el.value = val;
        highlightField(el);
      }
    };

    setVal('p_name', data.product_name);
    if (data.expiry_date) {
      const formattedDate = parseToInputDateFormat(data.expiry_date);
      if (formattedDate) setVal('p_exp', formattedDate);
    }
    if (Array.isArray(data.ingredients) && data.ingredients.length > 0) {
      setVal('p_ing', data.ingredients.join(', '));
    }
    if (data.fssai_license_number) setVal('fssai', data.fssai_license_number);

    const nut = data.nutrition || {};
    if (nut.kcal !== null && nut.kcal !== undefined) setVal('n_kcal', nut.kcal);
    if (nut.sugar_g !== null && nut.sugar_g !== undefined) setVal('n_sugar', nut.sugar_g);
    if (nut.sodium_mg !== null && nut.sodium_mg !== undefined) setVal('n_sodium', nut.sodium_mg);
    if (nut.saturated_fat_g !== null && nut.saturated_fat_g !== undefined) setVal('n_sat', nut.saturated_fat_g);
    if (nut.trans_fat_g !== null && nut.trans_fat_g !== undefined) setVal('n_trans', nut.trans_fat_g);
  }

  function highlightField(inputEl) {
    inputEl.style.transition = 'background-color 0.5s ease';
    inputEl.style.backgroundColor = '#ecfdf5';
    setTimeout(() => {
      inputEl.style.backgroundColor = '';
    }, 1500);
  }

  function parseToInputDateFormat(dateStr) {
    if (!dateStr) return null;
    const dmy = dateStr.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const parsed = new Date(dateStr);
    return !isNaN(parsed.getTime()) ? parsed.toISOString().split('T')[0] : null;
  }

  /**
   * Renders any unified auditEngine.js response into the shared Auditor dashboard.
   */
  function renderUnifiedAuditResult(audit) {
    if (!dashboard || !audit) return;
    if (placeholderBox) placeholderBox.style.display = 'none';
    if (loadingIndicator) loadingIndicator.style.display = 'none';
    dashboard.style.display = 'block';

    window.latestAuditResult = audit;

    const code = audit.verdict_code || 'insufficient';
    const isInsufficient = code === 'insufficient';
    const isSafe = code === 'safe';
    const isCaution = code === 'caution';

    if (scoreValue) {
      scoreValue.textContent = audit.safety_score !== null && audit.safety_score !== undefined
        ? `${audit.safety_score}/100`
        : '--';
    }

    if (verdictText) {
      let label = audit.verdict || 'Insufficient information - upload the back label';
      if (audit.provisional && audit.provisional_note) {
        label += ` (${audit.provisional_note})`;
      }
      verdictText.textContent = label;
    }

    if (verdictBanner) {
      if (isInsufficient) {
        verdictBanner.style.background = '#f1f5f9';
        verdictBanner.style.border = '1px solid #94a3b8';
        verdictBanner.style.color = '#334155';
      } else if (isSafe) {
        verdictBanner.style.background = '#f0fdf4';
        verdictBanner.style.border = '1px solid #86efac';
        verdictBanner.style.color = '#15803d';
      } else if (isCaution) {
        verdictBanner.style.background = '#fffbeb';
        verdictBanner.style.border = '1px solid #fde68a';
        verdictBanner.style.color = '#b45309';
      } else {
        verdictBanner.style.background = '#fef2f2';
        verdictBanner.style.border = '1px solid #fca5a5';
        verdictBanner.style.color = '#b91c1c';
      }
    }

    const dates = audit.dates || {};
    if (mfgDateEl) mfgDateEl.textContent = dates.mfg_date || 'Not Listed';
    if (expDateEl) expDateEl.textContent = dates.exp_date || 'Not Listed';
    if (shelfLifeEl) shelfLifeEl.textContent = dates.shelf_life_status || 'Date Unspecified';
    if (expiryTag) {
      expiryTag.textContent = audit.name_mismatch_warning
        ? `⚠️ ${audit.name_mismatch_warning}`
        : (dates.exp_date ? `Expiry: ${dates.exp_date} (${dates.shelf_life_status})` : 'Expiry date not listed');
    }

    if (additivesContainer) {
      const additives = audit.additives || [];
      additivesContainer.innerHTML = additives.length === 0
        ? '<span style="color:#64748b; font-size:0.8rem;">No flagged chemical additives or INS codes detected.</span>'
        : additives.map(a => `
            <span style="padding: 3px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5;">
              <i class="fas fa-flask"></i> ${a.code} (${a.name})
            </span>
          `).join('');
    }

    if (allergensContainer) {
      const allergens = audit.allergens || [];
      allergensContainer.innerHTML = allergens.length === 0
        ? '<span style="color:#64748b; font-size:0.8rem;">No common allergens explicitly detected.</span>'
        : allergens.map(alg => `
            <span style="padding: 3px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: #fef3c7; color: #92400e; border: 1px solid #fde68a;">
              <i class="fas fa-exclamation-triangle"></i> ${alg.group}
            </span>
          `).join('');
    }

    if (flagsList) {
      const items = [...(audit.regulatory_flags || [])];
      if (audit.product_name) {
        items.unshift(`Product: <strong>${audit.product_name}</strong>`);
      }
      if (audit.ingredients && audit.ingredients.length > 0) {
        items.push(`Ingredients (${audit.ingredients.length}): ${audit.ingredients.slice(0, 6).join(', ')}${audit.ingredients.length > 6 ? '...' : ''}`);
      }
      flagsList.innerHTML = items.map(f => `<li>${f}</li>`).join('');
    }

    if (statusBadge) {
      if (isInsufficient) {
        statusBadge.textContent = 'Insufficient Info';
        statusBadge.style.background = '#e2e8f0';
        statusBadge.style.color = '#334155';
      } else if (isSafe) {
        statusBadge.textContent = audit.provisional ? 'Provisional: Safe' : 'Auditor: Safe';
        statusBadge.style.background = '#dcfce7';
        statusBadge.style.color = '#166534';
      } else if (isCaution) {
        statusBadge.textContent = audit.provisional ? 'Provisional: Caution' : 'Auditor: Caution';
        statusBadge.style.background = '#fef3c7';
        statusBadge.style.color = '#92400e';
      } else {
        statusBadge.textContent = 'Auditor: Unsafe';
        statusBadge.style.background = '#fee2e2';
        statusBadge.style.color = '#991b1b';
      }
    }
  }

  window.uploadAndAnalyze = uploadAndAnalyze;
  window.renderUnifiedAuditResult = renderUnifiedAuditResult;
})();
