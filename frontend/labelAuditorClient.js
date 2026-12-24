/**
 * labelAuditorClient.js
 * ---------------------
 * Client-side handler for Smart Food Label & Regulatory Safety Auditor.
 * Integrates Gemini Vision API via backend /api/v1/audit-label:
 *   - Auto-extracts product name, manufacturing date, expiry date, ingredients, additives, allergens.
 *   - Automatically maps and auto-fills the product form fields (#p_name, #p_exp, #p_ing).
 *   - Renders dynamic Safety Risk badges and compliance scorecard.
 */

(function () {
  const getBackendUrl = () => {
    return window.API_BASE || 'http://localhost:5000';
  };

  // DOM Elements
  const dropZone = document.getElementById("labelDropZone");
  const fileInput = document.getElementById("labelImage");
  const imgPreviewContainer = document.getElementById("imagePreview");
  const imgElement = document.getElementById("labelImgElement");
  const loadingIndicator = document.getElementById("labelAuditLoading");
  const placeholderBox = document.getElementById("labelAuditPlaceholder");
  const dashboard = document.getElementById("labelAuditDashboard");
  const statusBadge = document.getElementById("labelAuditorStatusBadge");

  // Dashboard fields
  const verdictBanner = document.getElementById("auditVerdictBanner");
  const verdictText = document.getElementById("auditVerdictText");
  const expiryTag = document.getElementById("auditExpiryTag");
  const scoreValue = document.getElementById("auditScoreValue");
  const mfgDateEl = document.getElementById("auditMfgDate");
  const expDateEl = document.getElementById("auditExpDate");
  const shelfLifeEl = document.getElementById("auditShelfLife");
  const additivesContainer = document.getElementById("auditAdditivesBadges");
  const allergensContainer = document.getElementById("auditAllergensBadges");
  const flagsList = document.getElementById("auditFlagsList");

  // Target Form Input Elements for Auto-Fill
  const productNameInput = document.getElementById("p_name");
  const expiryDateInput = document.getElementById("p_exp");
  const ingredientsInput = document.getElementById("p_ing");

  if (!fileInput) return;

  // 1. Drag & drop handlers
  if (dropZone) {
    dropZone.addEventListener("click", () => fileInput.click());

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.style.borderColor = "#2563eb";
      dropZone.style.background = "#eff6ff";
    });

    dropZone.addEventListener("dragleave", () => {
      dropZone.style.borderColor = "#94a3b8";
      dropZone.style.background = "#f8fafc";
    });

    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.style.borderColor = "#94a3b8";
      dropZone.style.background = "#f8fafc";
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFileSelection(e.dataTransfer.files[0]);
      }
    });
  }

  // 2. File input change listener
  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelection(e.target.files[0]);
    }
  });

  function handleFileSelection(file) {
    if (!file.type.startsWith("image/")) {
      alert("Please upload a valid image file (PNG, JPG, WebP).");
      return;
    }

    // Display image preview immediately
    const reader = new FileReader();
    reader.onload = function (evt) {
      if (imgElement) imgElement.src = evt.target.result;
      if (imgPreviewContainer) imgPreviewContainer.style.display = "block";
    };
    reader.readAsDataURL(file);

    // Call Gemini Vision upload & analysis function
    uploadAndAnalyze(file);
  }

  /**
   * Sends file to Gemini Vision audit endpoint and updates UI + auto-fills form inputs.
   * @param {File} file
   */
  async function uploadAndAnalyze(file) {
    // Show Loading state
    if (loadingIndicator) {
      loadingIndicator.style.display = "block";
      loadingIndicator.innerHTML = `
        <i class="fas fa-spinner fa-spin" style="font-size: 1.8rem; color: #2563eb; margin-bottom: 8px;"></i>
        <div style="font-weight: 600; color: #1e293b;">Auditing with Gemini 2.5 Flash Vision...</div>
        <small style="color: #64748b;">Extracting dates, ingredients, additives &amp; checking regulatory compliance</small>
      `;
    }
    if (placeholderBox) placeholderBox.style.display = "none";
    if (dashboard) dashboard.style.display = "none";
    if (statusBadge) {
      statusBadge.textContent = "Gemini Analyzing...";
      statusBadge.style.background = "#fef3c7";
      statusBadge.style.color = "#b45309";
    }

    const formData = new FormData();
    // Use field name 'labelImage' as expected by multer
    formData.append("labelImage", file, file.name || "label.jpg");

    const endpointUrl = `${getBackendUrl()}/api/v1/audit-label`;

    try {
      const response = await fetch(endpointUrl, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server responded with HTTP ${response.status}`);
      }

      const resJson = await response.json();
      const parsedData = resJson.data || resJson;

      // 1. Auto-fill manual form fields
      autoFillFormInputs(parsedData);

      // 2. Render audit dashboard cards
      renderAuditResults(parsedData);
    } catch (err) {
      console.error("Gemini Vision Label Audit failed:", err);
      if (statusBadge) {
        statusBadge.textContent = "Audit Failed";
        statusBadge.style.background = "#fee2e2";
        statusBadge.style.color = "#991b1b";
      }
      if (placeholderBox) {
        placeholderBox.style.display = "block";
        placeholderBox.innerHTML = `
          <div style="color:#ef4444; font-weight:600;"><i class="fas fa-exclamation-triangle"></i> Gemini Vision Analysis Error</div>
          <div style="color:#64748b; font-size:0.85rem; margin-top:4px;">${err.message}</div>
          <small style="color:#94a3b8; display:block; margin-top:6px;">Check that GEMINI_API_KEY is configured in backend/.env</small>
        `;
      }
    } finally {
      if (loadingIndicator) loadingIndicator.style.display = "none";
    }
  }

  /**
   * Automatically maps extracted Gemini data into existing input fields
   * @param {Object} data
   */
  function autoFillFormInputs(data) {
    // 1. Set Product Name
    if (data.product_name && productNameInput) {
      productNameInput.value = data.product_name;
      highlightField(productNameInput);
    }

    // 2. Set Expiry Date (Convert DD/MM/YYYY to YYYY-MM-DD for HTML date picker)
    if (data.expiry_date && expiryDateInput) {
      const formattedDate = parseToInputDateFormat(data.expiry_date);
      if (formattedDate) {
        expiryDateInput.value = formattedDate;
        highlightField(expiryDateInput);
      }
    }

    // 3. Set Comma-separated Ingredients
    if (data.ingredients && Array.isArray(data.ingredients) && data.ingredients.length > 0 && ingredientsInput) {
      ingredientsInput.value = data.ingredients.join(", ");
      highlightField(ingredientsInput);

      // Trigger live input event if existing validators listen to it
      ingredientsInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function highlightField(inputEl) {
    inputEl.style.transition = "background-color 0.5s ease";
    inputEl.style.backgroundColor = "#ecfdf5";
    setTimeout(() => {
      inputEl.style.backgroundColor = "";
    }, 1500);
  }

  function parseToInputDateFormat(dateStr) {
    if (!dateStr) return null;
    // Check if DD/MM/YYYY or DD-MM-YYYY
    const dmy = dateStr.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      const day = dmy[1].padStart(2, "0");
      const month = dmy[2].padStart(2, "0");
      const year = dmy[3];
      return `${year}-${month}-${day}`;
    }
    // Check if YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    // Fallback Date parser
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().split("T")[0];
    }
    return null;
  }

  /**
   * Renders the parsed Gemini data to the Audit Dashboard
   * @param {Object} data
   */
  function renderAuditResults(data) {
    if (!dashboard) return;
    dashboard.style.display = "block";

    const risk = data.safety_risk_level || "Low";
    const isSafe = risk === "Low";
    const isCaution = risk === "Moderate";

    // 1. Safety Score & Verdict banner styling
    const calculatedScore = isSafe ? 90 : isCaution ? 60 : 25;
    if (scoreValue) scoreValue.textContent = `${calculatedScore}/100`;

    if (verdictText) {
      verdictText.textContent = isSafe
        ? "Safe / Compliant"
        : isCaution
        ? "Caution / Additives Detected"
        : "High Regulatory Risk";
    }

    if (verdictBanner) {
      if (isSafe) {
        verdictBanner.style.background = "#f0fdf4";
        verdictBanner.style.border = "1px solid #86efac";
        verdictBanner.style.color = "#15803d";
      } else if (isCaution) {
        verdictBanner.style.background = "#fffbeb";
        verdictBanner.style.border = "1px solid #fde68a";
        verdictBanner.style.color = "#b45309";
      } else {
        verdictBanner.style.background = "#fef2f2";
        verdictBanner.style.border = "1px solid #fca5a5";
        verdictBanner.style.color = "#b91c1c";
      }
    }

    // 2. Dates
    if (mfgDateEl) mfgDateEl.textContent = data.manufacturing_date || "Not Listed";
    if (expDateEl) expDateEl.textContent = data.expiry_date || "Not Listed";
    if (shelfLifeEl) {
      shelfLifeEl.textContent = data.expiry_date ? `EXP: ${data.expiry_date}` : "Shelf Life Unspecified";
    }
    if (expiryTag) {
      expiryTag.textContent = data.expiry_date
        ? `Expiry Date: ${data.expiry_date}`
        : "No explicit expiry on label";
    }

    // 3. Additive Badges
    if (additivesContainer) {
      const additives = data.flagged_additives || [];
      if (additives.length === 0) {
        additivesContainer.innerHTML =
          '<span style="color:#64748b; font-size:0.8rem;">No high-risk chemical additives or INS codes flagged.</span>';
      } else {
        additivesContainer.innerHTML = additives
          .map((item) => {
            return `
              <span style="padding: 3px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5;">
                <i class="fas fa-flask"></i> ${item}
              </span>
            `;
          })
          .join("");
      }
    }

    // 4. Allergen Badges
    if (allergensContainer) {
      const allergens = data.allergens || [];
      if (allergens.length === 0) {
        allergensContainer.innerHTML =
          '<span style="color:#64748b; font-size:0.8rem;">No common allergens explicitly detected.</span>';
      } else {
        allergensContainer.innerHTML = allergens
          .map((alg) => {
            return `
              <span style="padding: 3px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: #fef3c7; color: #92400e; border: 1px solid #fde68a;">
                <i class="fas fa-exclamation-triangle"></i> ${alg}
              </span>
            `;
          })
          .join("");
      }
    }

    // 5. Regulatory Flags & Summary List
    if (flagsList) {
      const items = [];
      if (data.product_name) items.push(`Identified Product: <strong>${data.product_name}</strong>`);
      if (data.manufacturing_date) items.push(`Manufacturing Date: ${data.manufacturing_date}`);
      if (data.expiry_date) items.push(`Expiry Date: ${data.expiry_date}`);
      if (data.ingredients && data.ingredients.length > 0) {
        items.push(`Extracted Ingredients (${data.ingredients.length}): ${data.ingredients.slice(0, 5).join(", ")}${data.ingredients.length > 5 ? "..." : ""}`);
      }
      if (data.flagged_additives && data.flagged_additives.length > 0) {
        items.push(`Flagged Additives: ${data.flagged_additives.join(", ")}`);
      }
      if (data.allergens && data.allergens.length > 0) {
        items.push(`Allergen Warnings: ${data.allergens.join(", ")}`);
      }
      items.push(`Risk Level Assessment: <strong>${risk}</strong>`);

      flagsList.innerHTML = items.map((f) => `<li>${f}</li>`).join("");
    }

    // 6. Header Status Badge
    if (statusBadge) {
      statusBadge.textContent = isSafe ? "Gemini: Safe" : isCaution ? "Gemini: Caution" : "Gemini: High Risk";
      statusBadge.style.background = isSafe ? "#dcfce7" : isCaution ? "#fef3c7" : "#fee2e2";
      statusBadge.style.color = isSafe ? "#166534" : isCaution ? "#92400e" : "#991b1b";
    }
  }

  // Export to window for external button access if needed
  window.uploadAndAnalyze = uploadAndAnalyze;
})();
