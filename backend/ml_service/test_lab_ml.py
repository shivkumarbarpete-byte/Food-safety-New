"""
test_lab_ml.py
--------------
Unit & FastAPI endpoint tests for Lab ML Pipeline:
  - Model loading & /model/status
  - Random Forest /predict/quality
  - Linear Regression /predict/numerical
  - Isolation Forest /detect/anomaly
  - Invalid input handling
  - Missing model handling
"""

import unittest
from pathlib import Path
from fastapi.testclient import TestClient

from lab_ml_pipeline import LabMLService
from main import app


class TestLabMLPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_model_status_endpoint(self):
        res = self.client.get("/model/status")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["available"])
        self.assertEqual(data["model_version"], "1.0.0")
        self.assertFalse(data["production_ready"])
        self.assertIn("random_forest_classifier", data["metrics"])
        self.assertIn("linear_regression", data["metrics"])
        self.assertIn("isolation_forest", data["metrics"])

    def test_predict_quality_endpoint(self):
        res = self.client.post(
            "/predict/quality",
            json={"category": "Dairy", "temperature": 4.0, "moisture": 85.0, "storage_days": 2, "pH": 6.6},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("predicted_label", data)
        self.assertIn("probability", data)
        self.assertFalse(data["production_ready"])
        self.assertIn("advisory_notice", data)

    def test_predict_numerical_endpoint(self):
        res = self.client.post(
            "/predict/numerical",
            json={"category": "Dairy", "temperature": 18.0, "moisture": 88.0, "storage_days": 12, "pH": 4.5},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("predicted_risk_score", data)
        self.assertGreaterEqual(data["predicted_risk_score"], 0.0)
        self.assertLessEqual(data["predicted_risk_score"], 100.0)

    def test_detect_anomaly_endpoint(self):
        # Extreme temperature & pH should trigger anomaly
        res = self.client.post(
            "/detect/anomaly",
            json={"category": "Dairy", "temperature": 42.0, "moisture": 95.0, "storage_days": 25, "pH": 3.1},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("is_anomaly", data)
        self.assertTrue(data["is_anomaly"])

    def test_invalid_input_handling(self):
        # Empty numeric fields for anomaly detection -> 400
        res = self.client.post("/detect/anomaly", json={"category": "Dairy"})
        self.assertEqual(res.status_code, 400)

        # Non-numeric string -> 422 FastAPI validation error
        res2 = self.client.post("/predict/quality", json={"category": "Dairy", "temperature": "not-a-number"})
        self.assertEqual(res2.status_code, 422)

    def test_missing_model_handling(self):
        missing_svc = LabMLService(artifact_path=Path("artifacts/nonexistent_model.pkl"))
        status = missing_svc.get_status()
        self.assertFalse(status["available"])
        with self.assertRaises(FileNotFoundError):
            missing_svc.predict_quality({"category": "Dairy", "temperature": 4.0})


if __name__ == "__main__":
    unittest.main()
