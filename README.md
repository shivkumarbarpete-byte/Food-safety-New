# FoodSafetyHub — AI-Based Food Product Intelligence & Laboratory Testing System

## 1. Project Introduction
**FoodSafetyHub** is a full-stack MCA final-year food safety intelligence and laboratory management platform built on **Vanilla HTML/CSS/JavaScript**, **Node.js / Express.js**, **MongoDB (Mongoose)**, and a **Python / FastAPI** machine learning microservice. It operates as two independent, logically separated modules: **Consumer Mode** for packaged food label/barcode screening and **Laboratory Mode** for sample registration, instrument-assisted testing, validation, and report generation.

## 2. Problem Statement
Consumers lack an accessible way to verify packaged food ingredients, allergens, dates, and nutritional profiles from barcodes and packaging labels in a single consistent scoring pipeline. Simultaneously, small and academic food-testing laboratories need structured sample tracking, calibration-aware validation, optional IoT sensor ingestion, and non-fabricated reference standard comparison without conflating software/ML estimates with physical laboratory measurements.

## 3. Objectives
- Provide a unified, deterministic **Consumer Mode** combining Quagga2 barcode scanning, Open Food Facts API lookup, multi-image Tesseract.js OCR, Gemini Vision extraction (`temperature: 0`), and rule-based auditing (`auditEngine.js`).
- Provide a role-protected **Laboratory Mode** (`lab_technician` / `admin`) for sample registration, parameter assignment, manual & ESP32 sensor readings, automatic validation, verified FSSAI reference comparison, and PDF report export.
- Integrate **Scikit-learn** ML models (Random Forest, Linear Regression, Isolation Forest, k-NN) in a leakage-free pipeline strictly as advisory decision support.

## 4. System Architecture

```text
Browser (HTML5 / CSS3 / Vanilla JS)
  ├── Consumer Mode: script.js, labelAuditorClient.js, consumerOcr.js, categoryProxyConfig.js
  └── Laboratory Mode: labMode.js, mlAnalysis.js, freshnessScanner.js
        │
        ▼ REST API (Port 5000, Rate-Limited + JWT/RBAC)
Node.js / Express.js Gateway (backend/server.js)
  ├── /api/auth       → authRoutes.js (JWT + role: consumer | lab_technician | admin)
  ├── /api/v1         → foodSafetyRoutes.js (auditEngine, geminiService, recallService, allergenDietaryEngine)
  ├── /api/v1/lab     → labRoutes.js (samples, tests, instruments, ESP32 readings, standards, reports)
  ├── /api/products   → productRoutes.js (healthier alternatives)
  ├── /api/user       → userReportRoutes.js (7-day scan history & health report)
  ├── /api/reviews    → reviewRoutes.js
  └── /api/ml         → mlRoutes.js → pythonClient.js
        │
        ├──▶ MongoDB Atlas / Local (Mongoose Models)
        │
        ▼ HTTP Proxy (Port 8000)
Python FastAPI ML Service (backend/ml_service/main.py)
  ├── /model/status, /predict/quality, /predict/numerical, /detect/anomaly (lab_ml_pipeline.py)
  ├── /eda, /histograms, /linear, /logistic, /predict, /train-custom (scikit-learn)
  ├── /detect-spoilage, /detect-freshness, /api/v1/detect/frame (YOLOv8)
  └── /api/compliance/verify (fssai_compliance.py)
```

## 5. Consumer Mode Workflow
1. **Scan / Upload**: Choose **Camera Scan** (Quagga2, EAN-13 check digit + 3-read verification), **Barcode Image**, **EAN-13 Number**, **Label Upload** (Gemini Vision), or **Multi-Image Packaging OCR** (Tesseract.js for Front/Back/Ingredients).
2. **Verify OCR**: Review and manually correct extracted MFG/EXP dates, MRP, Net Quantity, Manufacturer, FSSAI number, and ingredients.
3. **Unified Audit (`auditEngine.js`)**: Applies strict field-by-field priority (`uploaded label > Open Food Facts > manual`), rejects mismatched product names without merging, checks recalls and allergens, and outputs a structured report. Missing ingredients return `"Insufficient information - upload the back label"`.

## 6. Laboratory Mode Workflow
1. **Authenticate** with role `lab_technician` or `admin`.
2. **Dashboard**: View Total Samples, Pending, In Progress, Completed, Abnormal/Review readings, and Recent Reports.
3. **Register Sample**: Assign unique `sampleId` (`SMP-YYYYMMDD-XXXX`), category (8 supported categories), batch, MFG/EXP dates, and technician details.
4. **Assign & Enter Tests**: Select Physical (`pH`, `Moisture`, `Temperature`), Nutritional (`Protein`, `Fat`, `Sugar`), or Analytical (`Microbial`, `Adulteration`, `Preservatives`, `Heavy metals`, `Chemical`) parameters and submit manual or ESP32 readings.
5. **Automatic Validation**: Checks numeric bounds, units, instrument calibration status, duplicates, and verified `FoodStandard` limits (`Within configured reference range`, `Outside configured reference range`, `Requires review`, or `Not evaluated`).
6. **ML Advisory & Report**: Optionally run Random Forest / Linear Regression / Isolation Forest advisory checks (kept strictly separate from official readings) and export a PDF report.

## 7. Technologies Used
- **Frontend**: HTML5, CSS3, Vanilla JavaScript, Quagga2, Tesseract.js v5, Chart.js, jsPDF
- **Backend**: Node.js 18+, Express.js 5, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `@google/genai`
- **Database**: MongoDB
- **ML Service**: Python 3.13, FastAPI, Uvicorn, scikit-learn, pandas, numpy, joblib, Ultralytics YOLOv8, OpenCV

## 8. Database Architecture
- **Consumer & Shared**: `User` (with `role` & `allergens`/`dietaryPreferences`), `Product`, `ScanHistory` (with `product_metadata` & `packaging_observations`), `FoodRecall`, `Review`
- **Laboratory Mode**: `LabSample`, `LabTest`, `Instrument`, `InstrumentReading`, `FoodStandard`, `LabReport`

## 9. API Documentation
### Auth & Consumer Mode (`http://localhost:5000`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/signup`, `/api/auth/login` | Public | Register/login with JWT & `role` |
| `GET` / `PUT` | `/api/auth/profile`, `/api/auth/preferences` | Bearer | Manage user allergens & dietary preferences |
| `POST` | `/api/v1/audit` | Optional | Unified Consumer Mode audit |
| `POST` | `/api/v1/audit-label` | Optional | Gemini Vision extraction + unified audit |
| `POST` | `/api/v1/check-allergens` | Optional | Personalized allergen cross-check |
| `POST` / `GET` | `/api/v1/check-recall`, `/api/v1/recalls` | Public | Statutory recalls check & listing |
| `POST` / `GET` | `/api/products/alternatives`, `/api/products/catalog` | Optional | Healthier substitutes |
| `GET` / `POST` | `/api/user/health-report`, `/api/user/log-scan` | Bearer | 7-day diet risk report |

### Laboratory Mode (`/api/v1/lab`)
| Method | Endpoint | Auth / Role | Description |
|---|---|---|---|
| `GET` | `/api/v1/lab/dashboard` | `lab_technician` / `admin` | Lab KPIs & recent reports |
| `POST` / `GET` | `/api/v1/lab/samples`, `/api/v1/lab/samples/:sampleId` | `lab_technician` / `admin` | Register, list, and inspect samples |
| `POST` | `/api/v1/lab/tests/assign`, `/api/v1/lab/tests/result` | `lab_technician` / `admin` | Assign parameters & enter validated results |
| `GET` / `PATCH` | `/api/v1/lab/instruments`, `/api/v1/lab/instruments/:id/calibration` | `lab_technician` / `admin` | Instrument & calibration management |
| `POST` / `GET` | `/api/v1/lab/readings` | `x-device-key` OR `lab_technician` | Ingest ESP32/simulated readings |
| `GET` / `POST` | `/api/v1/lab/standards` | `lab_technician` / `admin` | Verified FSSAI reference standards |
| `POST` / `GET` | `/api/v1/lab/reports`, `/api/v1/lab/reports/:sampleId` | `lab_technician` / `admin` | Generate & retrieve Lab Reports |

### ML Microservice (`http://localhost:5000/api/ml/*` → FastAPI `8000`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/ml/model/status` | Model version, provenance, metrics & `production_ready` flag |
| `POST` | `/api/ml/predict/quality` | Random Forest quality pattern classification |
| `POST` | `/api/ml/predict/numerical` | Linear Regression numerical `Risk_Score` estimate |
| `POST` | `/api/ml/detect/anomaly` | Isolation Forest abnormal reading detection |
| `GET` / `POST` | `/api/ml/eda`, `/api/ml/linear`, `/api/ml/logistic`, `/api/ml/predict` | ML Lab analytics |

## 10. ML Model Details
Trained via leakage-free `Pipeline` + `ColumnTransformer` (`backend/ml_service/lab_ml_pipeline.py`, version `1.0.0`) on `backend/data/food_safety_dataset_by_category.csv` (800 synthetic rows, 80/20 stratified split, 160 test samples). **Marked `production_ready: false` until trained on accredited real-world lab data.**
- **Random Forest Classifier**: Accuracy `1.0`, Precision `1.0`, Recall `1.0`, F1-score `1.0`, Confusion Matrix `[[96, 0], [0, 64]]` (expected on synthetic data).
- **Linear Regression (`Risk_Score`)**: MAE `11.0708`, MSE `179.6279`, RMSE `13.4025`, R² `0.8025`.
- **Isolation Forest**: Fitted strictly on Safe (`Safety_Label=0`) training samples; flagged `43/64` unsafe test samples and `8/96` safe test samples.
- **k-NN & NLP/Keyword Matching**: Similarity comparison (`knn.py`) and rule-based ingredient/allergen matching (`auditEngine.js`, `allergenDietaryEngine.js`).

## 11. Hardware Requirements
- **ESP32 (Optional)**: For `Temperature` (`DS18B20` / `PT100` RTD) and signal-conditioned liquid `pH` (`pH-4502C` calibrated with `pH 4.0`/`7.0` buffers).
- **Analytical Lab Instruments (Manual Entry)**: Halogen Moisture Analyzer (for food moisture `%`), Kjeldahl/Soxhlet/HPLC/AAS/Plate Count for nutritional, microbial, and heavy metal testing.

## 12. Installation Steps
```bash
# 1. Node.js backend
cd backend
npm install

# 2. Python ML service (using root .venv)
cd ..
.venv\Scripts\python.exe -m pip install -r backend\ml_service\requirements.txt
```

## 13. Environment Variables (`backend/.env`)
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/foodsafetyhub
JWT_SECRET=your_secure_jwt_secret
PYTHON_ML_URL=http://127.0.0.1:8000
GEMINI_API_KEY=your_gemini_api_key
LAB_DEVICE_API_KEY=foodsafety-esp32-dev-key
```

## 14. How to Run Frontend / Backend / ML Service
```bash
# Terminal 1 — Python FastAPI ML Service (port 8000)
cd backend/ml_service
..\..\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2 — Node.js Express Backend (port 5000)
cd backend
npm run dev

# Terminal 3 — Frontend (port 3000)
cd frontend
python -m http.server 3000
```

## 15. How to Run Simulation Mode
In **Lab / Inspector Mode** (logged in as `lab_technician` or `admin`), use the **Simulate ESP32 Reading (Test Mode)** button under **Instruments, Calibration & ESP32 IoT Telemetry**. Simulated readings are stored with `isSimulated: true` and clearly labeled `[SIMULATED]` in tests and PDF reports.

## 16. Testing Instructions
```bash
# Node.js Consumer Mode & Laboratory Mode unit tests (23 tests)
node --test backend/tests/auditEngine.test.js backend/tests/labMode.test.js

# Python ML & FastAPI endpoint tests (6 tests)
cd backend/ml_service
..\..\.venv\Scripts\python.exe -m unittest test_lab_ml.py -v
```

## 17. Limitations and Future Scope
- **ML Dataset**: Current ML models are trained on a synthetic 800-row dataset (`production_ready: false`) and require real accredited laboratory data for production use.
- **Regulatory Certification**: Neither Consumer Mode scores nor Laboratory Mode PDF reports constitute official NABL/FSSAI accreditation.
- **Future Scope**: Direct serial/MQTT bridge for ESP32, expanding verified `FoodStandard` entries per FSSAI sub-category, and training a CNN on a labeled packaging-defect image dataset.
