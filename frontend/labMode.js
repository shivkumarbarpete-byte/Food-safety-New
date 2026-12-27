/**
 * labMode.js
 * ----------
 * Frontend controller for Laboratory Management System (LIMS) inside #lab-mode-extras.
 * Connects to /api/v1/lab/* endpoints with JWT authentication.
 */

(function () {
  const getBase = () => window.API_BASE || 'http://localhost:5000';
  const getHeaders = () => {
    const token = localStorage.getItem('fs_token');
    const h = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  let activeSampleId = null;

  const el = (id) => document.getElementById(id);

  async function apiFetch(path, options = {}) {
    const res = await fetch(`${getBase()}/api/v1/lab${path}`, {
      ...options,
      headers: { ...getHeaders(), ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }
    return data;
  }

  function showLabStatus(msg, isError = false) {
    const box = el('labAuthNotice');
    if (!box) return;
    box.style.display = 'block';
    box.style.background = isError ? '#fef2f2' : '#eff6ff';
    box.style.color = isError ? '#b91c1c' : '#1e40af';
    box.style.borderColor = isError ? '#fca5a5' : '#bfdbfe';
    box.textContent = msg;
  }

  async function loadLabDashboard() {
    try {
      const data = await apiFetch('/dashboard');
      const d = data.dashboard || {};
      if (el('labKpiTotal')) el('labKpiTotal').textContent = d.totalSamples ?? 0;
      if (el('labKpiPending')) el('labKpiPending').textContent = d.pendingTests ?? 0;
      if (el('labKpiInProgress')) el('labKpiInProgress').textContent = d.inProgressTests ?? 0;
      if (el('labKpiCompleted')) el('labKpiCompleted').textContent = d.completedTests ?? 0;
      if (el('labKpiAbnormal')) el('labKpiAbnormal').textContent = d.abnormalReadings ?? 0;

      const recentEl = el('labRecentReportsList');
      if (recentEl) {
        const reports = d.recentReports || [];
        recentEl.innerHTML = reports.length === 0
          ? '<span style="color:#64748b;">No reports generated yet.</span>'
          : reports.map(r => `<div><strong>${r.reportId}</strong> — ${r.sampleName} (${r.overallStatus})</div>`).join('');
      }
      showLabStatus('Laboratory Management System connected (authenticated session).');
    } catch (err) {
      showLabStatus(`Lab access requires login as lab_technician or admin (${err.message}).`, true);
    }
  }

  async function loadSamplesList() {
    try {
      const data = await apiFetch('/samples');
      const tbody = el('labSamplesTableBody');
      if (!tbody) return;
      const samples = data.samples || [];
      if (samples.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No samples registered yet.</td></tr>';
        return;
      }
      tbody.innerHTML = samples.map(s => `
        <tr>
          <td><strong>${s.sampleId}</strong></td>
          <td>${s.sampleName}</td>
          <td>${s.category}</td>
          <td>${s.batchNumber}</td>
          <td><span class="badge">${s.status}</span></td>
          <td><button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;" onclick="window.selectLabSample('${s.sampleId}')">Inspect / Test</button></td>
        </tr>
      `).join('');
    } catch (err) {
      console.warn('Could not load samples:', err.message);
    }
  }

  async function loadInstruments() {
    try {
      const data = await apiFetch('/instruments');
      const tbody = el('labInstrumentsTableBody');
      if (!tbody) return;
      const list = data.instruments || [];
      tbody.innerHTML = list.map(inst => `
        <tr>
          <td><strong>${inst.instrumentId}</strong></td>
          <td>${inst.name} (${inst.type})</td>
          <td>${(inst.supportedParameters || []).join(', ')}</td>
          <td><span class="badge">${inst.calibrationStatus}</span></td>
          <td>
            <select onchange="window.updateLabCalibration('${inst.instrumentId}', this.value)" style="font-size:0.75rem; padding:2px 6px;">
              <option value="Calibrated" ${inst.calibrationStatus === 'Calibrated' ? 'selected' : ''}>Calibrated</option>
              <option value="Calibration Due" ${inst.calibrationStatus === 'Calibration Due' ? 'selected' : ''}>Calibration Due</option>
              <option value="Out of Calibration" ${inst.calibrationStatus === 'Out of Calibration' ? 'selected' : ''}>Out of Calibration</option>
            </select>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      console.warn('Could not load instruments:', err.message);
    }
  }

  window.updateLabCalibration = async (instrumentId, calibrationStatus) => {
    try {
      await apiFetch(`/instruments/${encodeURIComponent(instrumentId)}/calibration`, {
        method: 'PATCH',
        body: JSON.stringify({ calibrationStatus }),
      });
      await loadInstruments();
    } catch (err) {
      alert('Calibration update failed: ' + err.message);
    }
  };

  window.selectLabSample = async (sampleId) => {
    activeSampleId = sampleId;
    if (el('activeLabSampleBadge')) el('activeLabSampleBadge').textContent = `Active Sample: ${sampleId}`;
    if (el('labResultSampleId')) el('labResultSampleId').value = sampleId;
    if (el('labSimSampleId')) el('labSimSampleId').value = sampleId;

    try {
      const data = await apiFetch(`/samples/${encodeURIComponent(sampleId)}`);
      const tests = data.tests || [];
      const testsBody = el('labSampleTestsBody');
      if (testsBody) {
        testsBody.innerHTML = tests.length === 0
          ? '<tr><td colspan="6" style="text-align:center; color:#64748b;">No tests assigned/recorded yet.</td></tr>'
          : tests.map(t => `
              <tr>
                <td>${t.parameterName}${t.isSimulated ? ' <small style="color:#d97706;">[SIMULATED]</small>' : ''}</td>
                <td>${t.measuredValue !== null && t.measuredValue !== undefined ? t.measuredValue : '--'} ${t.unit || ''}</td>
                <td>${t.testingMethod || '--'}</td>
                <td>${t.instrumentUsed || '--'}</td>
                <td><strong>${t.validationStatus}</strong></td>
                <td>${(t.flags || []).join('; ') || '--'}</td>
              </tr>
            `).join('');
      }
      if (data.report) renderLabReport(data.report);
    } catch (err) {
      alert('Could not load sample details: ' + err.message);
    }
  };

  function renderLabReport(report) {
    const box = el('labReportPreview');
    if (!box || !report) return;
    box.style.display = 'block';
    window.latestLabReport = report;
    box.innerHTML = `
      <div style="border:1px solid #cbd5e1; border-radius:10px; padding:16px; background:#ffffff;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:8px; margin-bottom:10px;">
          <div>
            <h4 style="margin:0;">Laboratory Test Report — ${report.reportId}</h4>
            <small style="color:#64748b;">Sample: ${report.sampleId} (${report.sampleName}) | Category: ${report.category}</small>
          </div>
          <span class="badge">${report.overallStatus}</span>
        </div>
        ${report.includesSimulatedData ? '<div style="background:#fffbeb; border:1px solid #fde68a; color:#92400e; padding:6px 10px; border-radius:6px; font-size:0.8rem; margin-bottom:10px;">⚠️ <strong>SIMULATED DATA NOTICE:</strong> This report contains simulated sensor readings for testing/demonstration.</div>' : ''}
        <table style="width:100%; border-collapse:collapse; font-size:0.82rem; margin-bottom:10px;">
          <thead>
            <tr style="background:#f8fafc; text-align:left;">
              <th style="padding:6px; border:1px solid #e2e8f0;">Parameter</th>
              <th style="padding:6px; border:1px solid #e2e8f0;">Result</th>
              <th style="padding:6px; border:1px solid #e2e8f0;">Method</th>
              <th style="padding:6px; border:1px solid #e2e8f0;">Instrument</th>
              <th style="padding:6px; border:1px solid #e2e8f0;">Validation Status</th>
            </tr>
          </thead>
          <tbody>
            ${(report.testsSnapshot || []).map(t => `
              <tr>
                <td style="padding:6px; border:1px solid #e2e8f0;">${t.parameterName}${t.isSimulated ? ' [SIMULATED]' : ''}</td>
                <td style="padding:6px; border:1px solid #e2e8f0;">${t.measuredValue ?? '--'} ${t.unit || ''}</td>
                <td style="padding:6px; border:1px solid #e2e8f0;">${t.testingMethod || '--'}</td>
                <td style="padding:6px; border:1px solid #e2e8f0;">${t.instrumentUsed || '--'}</td>
                <td style="padding:6px; border:1px solid #e2e8f0;">${t.validationStatus}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <div style="font-size:0.75rem; color:#64748b;">
          <strong>Technician:</strong> ${report.technicianName} | <strong>Generated:</strong> ${new Date(report.generatedAt).toLocaleString()}<br>
          <em>${report.disclaimer}</em>
        </div>
      </div>
    `;
  }

  // Event Listeners
  const refreshBtn = el('refreshLabDashboardBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      loadLabDashboard();
      loadSamplesList();
      loadInstruments();
    });
  }

  const regForm = el('labSampleRegForm');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const payload = {
          sampleId: el('lab_reg_id')?.value.trim() || undefined,
          sampleName: el('lab_reg_name')?.value.trim(),
          category: el('lab_reg_cat')?.value,
          brand: el('lab_reg_brand')?.value.trim(),
          batchNumber: el('lab_reg_batch')?.value.trim(),
          manufacturingDate: el('lab_reg_mfg')?.value || null,
          expiryDate: el('lab_reg_exp')?.value || null,
          description: el('lab_reg_desc')?.value.trim(),
        };
        const res = await apiFetch('/samples', { method: 'POST', body: JSON.stringify(payload) });
        alert(`Sample registered: ${res.sample.sampleId}`);
        regForm.reset();
        await loadLabDashboard();
        await loadSamplesList();
        await window.selectLabSample(res.sample.sampleId);
      } catch (err) {
        alert('Sample registration failed: ' + err.message);
      }
    });
  }

  const assignBtn = el('assignLabTestsBtn');
  if (assignBtn) {
    assignBtn.addEventListener('click', async () => {
      if (!activeSampleId) return alert('Select or register a sample first.');
      const params = Array.from(document.querySelectorAll('.lab-param-checkbox:checked')).map(c => c.value);
      if (params.length === 0) return alert('Select at least one test parameter.');
      try {
        await apiFetch('/tests/assign', {
          method: 'POST',
          body: JSON.stringify({ sampleId: activeSampleId, parameters: params }),
        });
        await loadLabDashboard();
        await window.selectLabSample(activeSampleId);
      } catch (err) {
        alert('Test assignment failed: ' + err.message);
      }
    });
  }

  const resultForm = el('labResultEntryForm');
  if (resultForm) {
    resultForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sampleId = el('labResultSampleId')?.value.trim() || activeSampleId;
      if (!sampleId) return alert('Select a sample first.');
      try {
        const payload = {
          sampleId,
          parameterName: el('labResultParam')?.value,
          measuredValue: el('labResultValue')?.value.trim(),
          unit: el('labResultUnit')?.value.trim(),
          testingMethod: el('labResultMethod')?.value.trim(),
          instrumentUsed: el('labResultInstrument')?.value.trim(),
          remarks: el('labResultRemarks')?.value.trim(),
        };
        const res = await apiFetch('/tests/result', { method: 'POST', body: JSON.stringify(payload) });
        alert(`Saved (${res.validation.validationStatus})`);
        await loadLabDashboard();
        await loadSamplesList();
        await window.selectLabSample(sampleId);
      } catch (err) {
        alert('Result entry failed: ' + err.message);
      }
    });
  }

  const simBtn = el('simulateEsp32Btn');
  if (simBtn) {
    simBtn.addEventListener('click', async () => {
      const sampleId = el('labSimSampleId')?.value.trim() || activeSampleId;
      const param = el('labSimParam')?.value || 'Temperature';
      const value = param === 'pH' ? 6.6 : 4.2;
      const unit = param === 'pH' ? 'pH' : '°C';
      try {
        const res = await apiFetch('/readings', {
          method: 'POST',
          body: JSON.stringify({
            instrumentId: 'ESP32-LAB-01',
            sampleId: sampleId || null,
            parameterName: param,
            value,
            unit,
            isSimulated: true,
          }),
        });
        const box = el('esp32SimResult');
        if (box) {
          box.style.display = 'block';
          box.innerHTML = `✅ <strong>[SIMULATED]</strong> ESP32 Reading Recorded: ${param} = ${value} ${unit} | Status: <strong>${res.validation.validationStatus}</strong>`;
        }
      } catch (err) {
        alert('ESP32 simulation failed: ' + err.message);
      }
    });
  }

  const genReportBtn = el('generateLabReportBtn');
  if (genReportBtn) {
    genReportBtn.addEventListener('click', async () => {
      if (!activeSampleId) return alert('Select a sample first.');
      try {
        const res = await apiFetch('/reports', {
          method: 'POST',
          body: JSON.stringify({ sampleId: activeSampleId }),
        });
        renderLabReport(res.report);
        await loadLabDashboard();
      } catch (err) {
        alert('Report generation failed: ' + err.message);
      }
    });
  }

  const pdfBtn = el('exportLabReportPdfBtn');
  if (pdfBtn) {
    pdfBtn.addEventListener('click', () => {
      const report = window.latestLabReport;
      if (!report) return alert('Generate a report first.');
      const jsPDF = window.jspdf ? window.jspdf.jsPDF : (window.jsPDF || null);
      if (!jsPDF) return alert('jsPDF not loaded.');

      const doc = new jsPDF();
      let y = 16;
      doc.setFontSize(14);
      doc.text(`LABORATORY TEST REPORT (${report.reportId})`, 14, y);
      y += 8;
      doc.setFontSize(10);
      doc.text(`Sample ID: ${report.sampleId} | Name: ${report.sampleName} | Category: ${report.category}`, 14, y);
      y += 6;
      doc.text(`Overall Status: ${report.overallStatus} | Technician: ${report.technicianName}`, 14, y);
      y += 6;
      if (report.includesSimulatedData) {
        doc.text('NOTICE: Includes SIMULATED instrument readings for testing.', 14, y);
        y += 6;
      }
      y += 4;
      (report.testsSnapshot || []).forEach(t => {
        if (y > 270) { doc.addPage(); y = 16; }
        doc.text(
          `- ${t.parameterName}${t.isSimulated ? ' [SIMULATED]' : ''}: ${t.measuredValue ?? '--'} ${t.unit || ''} (${t.validationStatus}) [${t.testingMethod || ''}]`,
          14,
          y
        );
        y += 6;
      });
      y += 6;
      doc.setFontSize(8);
      doc.text(doc.splitTextToSize(report.disclaimer || '', 180), 14, y);
      doc.save(`${report.reportId}.pdf`);
    });
  }

  const runMlAdvBtn = el('runLabMlAdvisoryBtn');
  if (runMlAdvBtn) {
    runMlAdvBtn.addEventListener('click', async () => {
      const tempVal = el('mlAdvTemp')?.value;
      const moistVal = el('mlAdvMoist')?.value;
      const phVal = el('mlAdvPh')?.value;
      const payload = {
        category: el('lab_reg_cat')?.value || 'Dairy',
        temperature: tempVal !== '' ? Number(tempVal) : null,
        moisture: moistVal !== '' ? Number(moistVal) : null,
        pH: phVal !== '' ? Number(phVal) : null,
        storage_days: 1,
      };
      const outBox = el('labMlAdvisoryResult');
      if (!outBox) return;
      outBox.style.display = 'block';
      outBox.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Running ML Advisory &amp; Anomaly Screening...';

      try {
        const base = getBase();
        const [qRes, nRes, aRes] = await Promise.all([
          fetch(`${base}/api/ml/predict/quality`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(r => r.json()),
          fetch(`${base}/api/ml/predict/numerical`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(r => r.json()),
          fetch(`${base}/api/ml/detect/anomaly`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(r => r.json()),
        ]);

        outBox.innerHTML = `
          <div><strong>Actual Inputs:</strong> Temp=${payload.temperature ?? 'N/A'}°C, Moisture=${payload.moisture ?? 'N/A'}%, pH=${payload.pH ?? 'N/A'}</div>
          <div><strong>Random Forest Quality Pattern:</strong> ${qRes.quality_assessment || qRes.detail || 'N/A'} (Confidence: ${qRes.probability !== undefined ? (qRes.probability * 100).toFixed(1) + '%' : 'N/A'})</div>
          <div><strong>Linear Regression Risk Estimate:</strong> ${nRes.predicted_risk_score !== undefined ? nRes.predicted_risk_score + '/100' : 'N/A'}</div>
          <div><strong>Isolation Forest Anomaly Check:</strong> <span style="color:${aRes.is_anomaly ? '#b91c1c' : '#15803d'}; font-weight:700;">${aRes.technician_review_status || 'N/A'}</span></div>
          <div style="margin-top:6px; font-size:0.74rem; color:#64748b;">⚠️ <strong>Model Limitations (v${qRes.model_version || '1.0.0'}, Production Ready: ${qRes.production_ready ? 'Yes' : 'No'}):</strong> ${qRes.limitations || 'Trained on synthetic data; advisory only.'}</div>
        `;
      } catch (err) {
        outBox.innerHTML = `<span style="color:#b91c1c;">ML Advisory unavailable: ${err.message}</span>`;
      }
    });
  }

  // Load initial dashboard when switching to Lab Mode
  const labModeBtn = el('labModeBtn');
  if (labModeBtn) {
    labModeBtn.addEventListener('click', () => {
      loadLabDashboard();
      loadSamplesList();
      loadInstruments();
    });
  }
})();
