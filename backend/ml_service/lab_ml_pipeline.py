"""
lab_ml_pipeline.py
------------------
Leakage-free ML training, evaluation, versioning, and inference pipeline
for FoodSafetyHub Laboratory Mode.

Models:
  1. RandomForestClassifier : Laboratory food quality classification (Safe vs Risk)
  2. LinearRegression       : Numerical Risk_Score prediction
  3. IsolationForest        : Unusual laboratory reading / anomaly detection

Note: Currently trained on backend/data/food_safety_dataset_by_category.csv (synthetic
800-row dataset). Therefore `production_ready` is explicitly marked False until
retrained on validated, real-world accredited laboratory data.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

MODEL_VERSION = "1.0.0"
BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR.parent / "data" / "food_safety_dataset_by_category.csv"
ARTIFACTS_DIR = BASE_DIR / "artifacts"
MODEL_ARTIFACT_PATH = ARTIFACTS_DIR / "lab_models_v1.pkl"
METRICS_PATH = ARTIFACTS_DIR / "lab_ml_metrics.json"

NUMERIC_FEATURES = ["Temperature_C", "Moisture_percent", "Storage_Days", "pH"]
CATEGORICAL_FEATURES = ["Category"]
ALL_FEATURES = CATEGORICAL_FEATURES + NUMERIC_FEATURES


def load_and_clean_dataset(csv_path: Path = DATASET_PATH) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Loads CSV, removes exact duplicates, and standardizes types."""
    if not csv_path.is_file():
        raise FileNotFoundError(f"Training dataset not found at {csv_path}")

    raw_df = pd.read_csv(csv_path)
    initial_rows = len(raw_df)
    df = raw_df.drop_duplicates().copy()
    duplicates_removed = initial_rows - len(df)

    # Ensure required targets exist
    df = df.dropna(subset=["Safety_Label", "Risk_Score", "Category"])

    for col in NUMERIC_FEATURES + ["Risk_Score"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["Safety_Label"] = pd.to_numeric(df["Safety_Label"], errors="coerce").astype(int)

    stats = {
        "initial_rows": initial_rows,
        "cleaned_rows": len(df),
        "duplicates_removed": duplicates_removed,
        "missing_values_per_feature": {c: int(df[c].isna().sum()) for c in ALL_FEATURES},
    }
    return df, stats


def build_preprocessor(scale_numeric: bool = True) -> ColumnTransformer:
    """Creates ColumnTransformer (fitted only on training split to prevent data leakage)."""
    num_steps = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scaler", StandardScaler()))

    cat_steps = [
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("onehot", OneHotEncoder(handle_unknown="ignore")),
    ]

    return ColumnTransformer(
        transformers=[
            ("num", Pipeline(num_steps), NUMERIC_FEATURES),
            ("cat", Pipeline(cat_steps), CATEGORICAL_FEATURES),
        ]
    )


def train_and_evaluate(csv_path: Path = DATASET_PATH) -> Dict[str, Any]:
    """Trains Random Forest, Linear Regression, and Isolation Forest without data leakage."""
    df, data_stats = load_and_clean_dataset(csv_path)

    X = df[ALL_FEATURES]
    y_cls = df["Safety_Label"].to_numpy()
    y_reg = df["Risk_Score"].to_numpy()

    # Single stratified split shared across evaluation
    X_train, X_test, y_cls_train, y_cls_test, y_reg_train, y_reg_test = train_test_split(
        X, y_cls, y_reg, test_size=0.2, random_state=42, stratify=y_cls
    )

    # 1. Random Forest Classifier
    rf_pipeline = Pipeline([
        ("preprocessor", build_preprocessor(scale_numeric=False)),
        ("classifier", RandomForestClassifier(n_estimators=150, max_depth=10, random_state=42)),
    ])
    rf_pipeline.fit(X_train, y_cls_train)
    rf_preds = rf_pipeline.predict(X_test)
    rf_metrics = {
        "accuracy": round(float(accuracy_score(y_cls_test, rf_preds)), 4),
        "precision": round(float(precision_score(y_cls_test, rf_preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_cls_test, rf_preds, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_cls_test, rf_preds, zero_division=0)), 4),
        "confusion_matrix": confusion_matrix(y_cls_test, rf_preds).tolist(),
        "test_samples": int(len(y_cls_test)),
    }

    # 2. Linear Regression (Numerical Risk_Score)
    lr_pipeline = Pipeline([
        ("preprocessor", build_preprocessor(scale_numeric=True)),
        ("regressor", LinearRegression()),
    ])
    lr_pipeline.fit(X_train, y_reg_train)
    lr_preds = lr_pipeline.predict(X_test)
    mse = float(mean_squared_error(y_reg_test, lr_preds))
    lr_metrics = {
        "mae": round(float(mean_absolute_error(y_reg_test, lr_preds)), 4),
        "mse": round(mse, 4),
        "rmse": round(float(np.sqrt(mse)), 4),
        "r2": round(float(r2_score(y_reg_test, lr_preds)), 4),
        "test_samples": int(len(y_reg_test)),
    }

    # 3. Isolation Forest (Anomaly Detection on numeric lab readings)
    # Fit strictly on normal/safe training samples (y_cls_train == 0) to detect abnormal deviations
    safe_train = X_train[y_cls_train == 0][NUMERIC_FEATURES]
    iso_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
        ("detector", IsolationForest(contamination=0.1, random_state=42)),
    ])
    iso_pipeline.fit(safe_train)

    # Evaluate anomaly rate on test safe vs unsafe samples
    iso_test_preds = iso_pipeline.predict(X_test[NUMERIC_FEATURES])  # 1 = normal, -1 = anomaly
    iso_anomalies_in_unsafe = int(np.sum((iso_test_preds == -1) & (y_cls_test == 1)))
    iso_total_unsafe = int(np.sum(y_cls_test == 1))
    iso_anomalies_in_safe = int(np.sum((iso_test_preds == -1) & (y_cls_test == 0)))
    iso_total_safe = int(np.sum(y_cls_test == 0))

    iso_metrics = {
        "unsafe_samples_flagged_as_anomaly": iso_anomalies_in_unsafe,
        "total_unsafe_test_samples": iso_total_unsafe,
        "safe_samples_flagged_as_anomaly": iso_anomalies_in_safe,
        "total_safe_test_samples": iso_total_safe,
        "note": "Fitted on Safe (Safety_Label=0) training samples only to avoid label leakage.",
    }

    trained_at = datetime.now(timezone.utc).isoformat()
    metadata = {
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "dataset_path": str(csv_path.name),
        "is_synthetic_dataset": True,
        "production_ready": False,
        "limitations": (
            "Models were trained on a synthetic 800-row dataset (food_safety_dataset_by_category.csv). "
            "Predictions are advisory only, must never overwrite actual laboratory readings, and are NOT an official FSSAI compliance decision."
        ),
        "dataset_stats": data_stats,
        "metrics": {
            "random_forest_classifier": rf_metrics,
            "linear_regression": lr_metrics,
            "isolation_forest": iso_metrics,
        },
    }

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    bundle = {
        "rf_pipeline": rf_pipeline,
        "lr_pipeline": lr_pipeline,
        "iso_pipeline": iso_pipeline,
        "metadata": metadata,
    }
    joblib.dump(bundle, MODEL_ARTIFACT_PATH)
    METRICS_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    return metadata


class LabMLService:
    """Lazy-loading inference wrapper with graceful missing-model handling."""

    def __init__(self, artifact_path: Path = MODEL_ARTIFACT_PATH) -> None:
        self.artifact_path = artifact_path
        self._bundle: Optional[Dict[str, Any]] = None

    def load(self) -> bool:
        if self._bundle is not None:
            return True
        if not self.artifact_path.is_file():
            return False
        self._bundle = joblib.load(self.artifact_path)
        return True

    def get_status(self) -> Dict[str, Any]:
        loaded = self.load()
        if not loaded or not self._bundle:
            return {
                "available": False,
                "model_version": MODEL_VERSION,
                "production_ready": False,
                "message": "Trained lab model artifact not found. Run lab_ml_pipeline.py to train.",
            }
        meta = self._bundle["metadata"]
        return {
            "available": True,
            "model_version": meta["model_version"],
            "trained_at": meta["trained_at"],
            "is_synthetic_dataset": meta["is_synthetic_dataset"],
            "production_ready": meta["production_ready"],
            "limitations": meta["limitations"],
            "metrics": meta["metrics"],
        }

    def _to_dataframe(self, payload: Dict[str, Any]) -> pd.DataFrame:
        row = {
            "Category": payload.get("category") or "Dairy",
            "Temperature_C": payload.get("temperature"),
            "Moisture_percent": payload.get("moisture"),
            "Storage_Days": payload.get("storage_days", 1),
            "pH": payload.get("pH"),
        }
        return pd.DataFrame([row])

    def predict_quality(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self.load() or not self._bundle:
            raise FileNotFoundError("Quality classification model is not loaded.")
        df = self._to_dataframe(payload)
        rf = self._bundle["rf_pipeline"]
        pred = int(rf.predict(df)[0])
        probs = rf.predict_proba(df)[0]
        confidence = round(float(probs[pred]), 4)
        meta = self._bundle["metadata"]
        return {
            "predicted_label": pred,
            "quality_assessment": "Acceptable (Low Risk Pattern)" if pred == 0 else "Elevated Risk Pattern (Review Recommended)",
            "probability": confidence,
            "class_probabilities": {"low_risk": round(float(probs[0]), 4), "elevated_risk": round(float(probs[1]), 4)},
            "model_version": meta["model_version"],
            "production_ready": meta["production_ready"],
            "limitations": meta["limitations"],
            "advisory_notice": "ML advisory only — does not overwrite actual lab readings or constitute an FSSAI decision.",
        }

    def predict_numerical(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self.load() or not self._bundle:
            raise FileNotFoundError("Numerical regression model is not loaded.")
        df = self._to_dataframe(payload)
        lr = self._bundle["lr_pipeline"]
        pred_val = float(lr.predict(df)[0])
        pred_val = max(0.0, min(100.0, round(pred_val, 2)))
        meta = self._bundle["metadata"]
        return {
            "predicted_risk_score": pred_val,
            "model_version": meta["model_version"],
            "production_ready": meta["production_ready"],
            "limitations": meta["limitations"],
            "advisory_notice": "ML numerical estimate only — never replaces physical analytical measurements.",
        }

    def detect_anomaly(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self.load() or not self._bundle:
            raise FileNotFoundError("Isolation Forest anomaly model is not loaded.")
        if payload.get("temperature") is None and payload.get("moisture") is None and payload.get("pH") is None:
            raise ValueError("At least one numeric laboratory reading (temperature, moisture, or pH) is required.")
        df = self._to_dataframe(payload)[NUMERIC_FEATURES]
        iso = self._bundle["iso_pipeline"]
        raw_pred = int(iso.predict(df)[0])  # -1 = anomaly, 1 = normal
        decision_score = round(float(iso.decision_function(df)[0]), 4)
        is_anomaly = raw_pred == -1
        meta = self._bundle["metadata"]
        return {
            "is_anomaly": is_anomaly,
            "anomaly_score": decision_score,
            "technician_review_status": "Review Required — Unusual Reading Pattern" if is_anomaly else "Normal Pattern",
            "model_version": meta["model_version"],
            "production_ready": meta["production_ready"],
            "limitations": meta["limitations"],
        }


if __name__ == "__main__":
    result = train_and_evaluate()
    print(json.dumps(result, indent=2))
