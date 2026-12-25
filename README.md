# 🥗 FoodSafetyHub — Advanced AI Food Safety & Compliance Intelligence Platform

A full-stack, enterprise-grade food safety screening, real-time computer vision spoilage detection, regulatory compliance auditor, and personalized dietary intelligence platform.

Users can scan produce or packaged food labels, cross-reference ingredients with personal allergens and dietary goals, verify Indian FSSAI safety thresholds, detect active product recalls, receive healthier local alternatives, and track their 7-day nutritional risk exposure.

🔗 **Live Deployment:** [https://food-safety-new.vercel.app/](https://food-safety-new.vercel.app/)

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    Client["Client (Browser / Mobile Web)\nHTML5 • CSS3 • Vanilla JS • Chart.js"]

    subgraph NodeGateway["Node.js / Express API Gateway (Port 5000)"]
        AuthMid["JWT Auth & Permissions Middleware"]
        RecallMid["Recall Cross-Check Middleware"]
        SafetyRouter["Food Safety & Label Audit Router"]
        ProductRouter["Product Alternatives Router"]
        UserReportRouter["Health Insights & Weekly Report Router"]
        AllergenEngine["Personalized Allergen & Dietary Engine"]
        RecallService["Regulatory Alerts & Recall Service"]
        ReportService["7-Day Diet Risk Reporting Service"]
    end

    subgraph Databases["Databases & Cloud Storage"]
        MongoDB[("MongoDB Atlas\n(Users, Reviews, Recalls,\nProducts, ScanHistory)")]
        GeminiAPI["Google Gemini 2.5 Flash Vision API\n(Label OCR & Ingredient Parsing)"]
    end

    subgraph FastAPIService["Python FastAPI ML & Vision Microservice (Port 8000)"]
        VisionPipeline["Ultralytics YOLOv8 Produce Spoilage Engine"]
        FSSAIValidator["FSSAI Regulatory & MRL Compliance Engine"]
        MLLab["scikit-learn Safety Lab (k-NN, Regression, EDA)"]
        Weights[("Model Weights: artifacts/spoilage_best.pt\nor yolov8n.pt")]
    end

    Client -->|"Image Upload / Label Scan"| SafetyRouter
    Client -->|"Fetch Alternatives & Catalog"| ProductRouter
    Client -->|"Weekly Diet Risk Report"| UserReportRouter

    SafetyRouter --> AuthMid
    SafetyRouter --> RecallMid
    RecallMid --> RecallService
    RecallService <--> MongoDB

    SafetyRouter -->|"Forward Vision Stream"| FastAPIService
    SafetyRouter -->|"Food Label Audit"| GeminiAPI

    SafetyRouter --> AllergenEngine
    AllergenEngine <--> MongoDB

    ProductRouter <--> MongoDB
    UserReportRouter --> ReportService
    ReportService <--> MongoDB

    FastAPIService --> VisionPipeline
    VisionPipeline --> Weights
    FastAPIService --> FSSAIValidator
    FastAPIService --> MLLab
```

---

## 🚀 Key Modules & Capabilities

### 1. 🔍 AI-Powered Spoilage & Freshness Detection (Vision Pipeline)
- **Computer Vision Model**: Powered by **Ultralytics YOLOv8** and OpenCV with automatic fallback to `yolov8n.pt`.
- **Classification Categories**: Detects produce condition into **`Fresh`**, **`Moderate`**, or **`Spoiled/Rotted`**.
- **Metrics & Advice**: Returns detection confidence scores (%), estimated shelf life, specific culinary recommendations, and refrigeration storage tips.
- **Annotated Visualization**: Generates real-time Base64-rendered JPEG images with colored bounding boxes and labels.

### 2. 🛡️ Personalized Allergen & Dietary Customization
- **User Profile Preferences**: Tracks user allergies with severity indicators (`mild`, `moderate`, `severe`, `anaphylactic`) and dietary preferences (`vegan`, `vegetarian`, `keto`, `paleo`, `halal`, `kosher`, `gluten_free`, `dairy_free`).
- **Derivative Synonym Taxonomy**: Matches derivatives automatically (e.g. `whey`, `casein`, `lactose` → Dairy; `semolina`, `spelt`, `maida` → Gluten; `arachis oil` → Peanuts).
- **Instant Danger Alerts**: Highlights critical medical hazards with designated warning badges (`#E74C3C`) and dietary violation flags (`#F39C12`).

### 3. ⚖️ Government Compliance & FSSAI Standards Integration
- **FSSAI Food Additives Standards**: Compares measured concentrations against Indian permissible limits in ppm (e.g. Sodium Benzoate, Potassium Sorbate, Sulphur Dioxide, Nitrites, Synthetic Colors, Artificial Sweeteners, TBHQ).
- **Banned Adulterants Detection**: Enforces zero tolerance for prohibited substances under Section 26 of the FSS Act (Potassium Bromate, BVO, Rhodamine B, Metanil Yellow, Sudan Dyes, Argemone Oil, Lead Chromate).
- **Pesticide Residue MRLs (mg/kg)**: Evaluates Maximum Residue Limits for Chlorpyrifos, Malathion, Glyphosate, Ethylene Oxide (ETO), and Endosulfan.
- **14-Digit FSSAI License Validator**: Validates the statutory structure of Indian FBO licenses, verifying registration type, enrollment year, and issuing State/UT jurisdiction (Codes 01–37, 99).
- **Active Recalls Cross-Checking**: Real-time cross-referencing against the database of active statutory recalls and bans.

### 4. 🍎 Smart Recommendations & Healthier Alternatives
- **Nutrient Profiling**: Flags foods high in sugar (> 15g/100g), sodium (> 400mg/100g), or industrial trans-fats (> 0.2g).
- **Automated Substitutes**: Queries the catalog to suggest healthier local alternatives in matching categories (e.g., Slurrp Farm Millet Cookies, Paper Boat Coconut Water, The Whole Truth Clean Bars, Epigamia Greek Yogurt).
- **Quantifiable Differential Benefits**: Calculates tangible improvements (e.g., *"75% less sugar than scanned product"*, *"385 mg less sodium"*).

### 5. 📊 Personalized Health Insights & Weekly Diet Risk Report
- **7-Day Rolling History**: Aggregates all user scans over the past 7 days.
- **Weekly Diet Risk Score (0–100)**: Evaluates ultra-processed exposure, additive count, and nutritional imbalance.
- **Letter Grades**: Assigns weekly grades from **`A+`** (Clean/Balanced) down to **`F`** (High Ultra-Processed Risk).
- **Cumulative Intake Metrics**: Totals sugar (g), sodium (mg), calories, and flagged chemical preservatives, mapped across day-by-day trend charts.

---

## 📡 API Reference

### Express API Gateway (`http://localhost:5000`)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/auth/signup` | Public | Register new user with optional allergy & dietary profile |
| `POST` | `/api/auth/login` | Public | Authenticate user and receive JWT bearer token |
| `GET`  | `/api/auth/profile` | Bearer | Retrieve authenticated user profile and configured allergies |
| `PUT`  | `/api/auth/preferences` | Bearer | Update user allergies, dietary preferences, or custom blocked items |
| `POST` | `/api/v1/audit` | Optional | Unified Safety Auditor (barcode, manual form, questionnaire, merged sources) |
| `POST` | `/api/v1/detect-spoilage` | Optional | Upload produce image for YOLOv8 freshness and spoilage verdict |
| `POST` | `/api/v1/audit-label` | Optional | Upload packaged food label photo for Gemini extraction + unified audit |
| `POST` | `/api/v1/check-allergens` | Optional | Cross-reference ingredient array with user allergen settings |
| `POST` | `/api/v1/compliance/verify` | Optional | Run FSSAI compliance check + Recalls database cross-check |
| `POST` | `/api/v1/check-recall` | Public | Check product/brand/batch against recalled items database |
| `GET`  | `/api/v1/recalls` | Public | List all active statutory recall notices and bans |
| `POST` | `/api/products/alternatives` | Optional | Evaluate nutrition profile and fetch healthier substitutes |
| `GET`  | `/api/products/catalog` | Public | Browse full catalog of certified clean-eating alternatives |
| `GET`  | `/api/user/health-report` | Bearer | Calculate personalized 7-day Weekly Diet Risk Score & analytics |
| `POST` | `/api/user/log-scan` | Bearer | Explicitly log a food scan into personal health history |
| `GET`  | `/api/user/scan-history` | Bearer | Paginated scan history for the authenticated user |

### FastAPI ML Microservice (`http://localhost:8000`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/health` | Microservice health check & loaded model path |
| `POST` | `/detect-spoilage` | YOLOv8 Produce Freshness, Confidence %, and Storage Advice |
| `POST` | `/api/compliance/verify` | FSSAI standards, additive limits (ppm), pesticide MRLs, and license check |
| `POST` | `/detect-freshness` | Legacy YOLOv8 object detection endpoint |
| `POST` | `/api/v1/detect/frame` | Low-latency canvas frame inference (<100ms) |
| `POST` | `/predict` | k-NN classification for food safety lab features |
| `POST` | `/linear` / `/logistic` | Regression and classification models |
| `GET`  | `/eda` / `/histograms` | Exploratory data analysis for food safety datasets |

---

## 🛠️ Installation & Setup Guide

### Prerequisites
- **Node.js**: `v18.0.0` or higher
- **Python**: `3.10` to `3.13`
- **MongoDB**: Local MongoDB instance (`mongodb://localhost:27017/foodsafetyhub`) or MongoDB Atlas URI
- **Google Gemini API Key**: [Get key from Google AI Studio](https://aistudio.google.com/)

---

### Step 1: Clone Repository & Configure Environment

```bash
git clone https://github.com/<your-username>/food-safety-new.git
cd food-safety-new
```

Create `.env` inside `backend/` (or copy from `.env.example`):

```bash
# backend/.env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://localhost:27017/foodsafetyhub
JWT_SECRET=your_super_secret_jwt_random_key_here
PYTHON_ML_URL=http://localhost:8000
GEMINI_API_KEY=your_google_gemini_api_key_here
```

---

### Step 2: Set Up and Run Node.js Backend Gateway

Open a terminal in the root directory:

```bash
cd backend
npm install
npm run dev
# Or standard start:
# node server.js
```
*Backend API Gateway will run on:* `http://localhost:5000`

---

### Step 3: Set Up and Run Python FastAPI ML Microservice

Open a separate terminal:

```bash
cd backend/ml_service

# Create virtual environment (Windows PowerShell)
python -m venv venv
.\venv\Scripts\Activate.ps1

# (On macOS/Linux): source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start FastAPI server with live reload
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
*ML Service will run on:* `http://localhost:8000`  
*Interactive Swagger API Docs:* `http://localhost:8000/docs`

> **Model Weights Placement**:  
> To plug in your custom trained YOLOv8 weights, save your `.pt` file to:  
> `backend/ml_service/artifacts/spoilage_best.pt`  
> *(If absent, the system automatically falls back to `yolov8n.pt`).*

---

### Step 4: Run Frontend

Open a third terminal or serve via VS Code Live Server / Python:

```bash
# In project root:
cd frontend
python -m http.server 3000
```
*Access web application at:* `http://localhost:3000` (or open `frontend/index.html` directly in browser).

---

### Optional: Run Full Stack via Docker Compose

```bash
# From project root:
docker-compose up --build
```
This automatically boots MongoDB, the Node.js API Gateway, the Python ML Service, and the static frontend container.

---

## 🧪 Quick Test Examples

### 1. Test Spoilage Detection Endpoint
```bash
curl -X POST "http://localhost:8000/detect-spoilage" \
     -F "file=@/path/to/fruit_photo.jpg"
```

### 2. Test FSSAI Compliance Verification
```bash
curl -X POST "http://localhost:8000/api/compliance/verify" \
     -H "Content-Type: application/json" \
     -d '{
       "product_name": "Fruit Jam",
       "category": "sauces",
       "ingredients": ["Sugar", "Fruit Pulp", "Citric Acid"],
       "additives": [
         { "name": "Sodium Benzoate", "code": "INS 211", "amount_ppm": 850 }
       ],
       "fssai_license_number": "10721014000123"
     }'
```

### 3. Test Healthier Alternatives Engine
```bash
curl -X POST "http://localhost:5000/api/products/alternatives" \
     -H "Content-Type: application/json" \
     -d '{
       "product_name": "Cream Sandwich Biscuits",
       "category": "biscuits",
       "nutritional_profile": { "sugar_g_per_100g": 32, "sodium_mg_per_100g": 520 }
     }'
```

---

## 📄 License
This project is licensed under the MIT License. Developed for advanced Food Safety, AI Health Intelligence, and Regulatory Compliance auditing.
