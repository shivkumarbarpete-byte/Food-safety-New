"""
spoilage_detector.py
--------------------
AI-Powered Spoilage & Freshness Detection Engine.
Integrates YOLOv8 / CNN inference with automated produce classification,
confidence computation, and actionable food preservation recommendations.
"""

from __future__ import annotations

import base64
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

import cv2
import numpy as np
from ultralytics import YOLO

logger = logging.getLogger("SpoilageDetector")
logger.setLevel(logging.INFO)


class SpoilageDetector:
    """
    Computer Vision pipeline for detecting food spoilage, rot, and freshness levels.
    Maps detected labels into: 'Fresh', 'Moderate', or 'Spoiled/Rotted'.
    """

    # BGR bounding box colors for OpenCV visualization
    COLOR_MAP = {
        "Fresh": (46, 204, 113),       # Emerald Green
        "Moderate": (241, 196, 15),     # Amber / Warning
        "Spoiled/Rotted": (41, 128, 185) # Crimson / Danger
    }

    # Keyword classifiers for fruit, vegetable, and packaged produce states
    SPOILED_KEYWORDS = (
        "rotten", "spoiled", "mold", "mould", "bad", "decay", "fungus",
        "damaged", "blight", "necrosis", "putrid", "expired"
    )
    MODERATE_KEYWORDS = (
        "moderate", "overripe", "bruised", "wilted", "shriveled",
        "stale", "soft", "spotted", "blemished", "aging"
    )
    FRESH_KEYWORDS = (
        "fresh", "ripe", "clean", "healthy", "crisp", "unblemished", "good"
    )

    # Dynamic food preservation, shelf-life, and storage guidelines
    STORAGE_RECOMMENDATIONS = {
        "Fresh": {
            "verdict": "Fresh & Prime Quality",
            "action": "Safe for consumption and long-term storage.",
            "shelf_life_estimate": "5 to 10 days under recommended storage conditions.",
            "storage_tips": [
                "Store in a refrigerator crisper drawer at 34°F–38°F (1°C–3°C) with ~85% relative humidity.",
                "Keep ethylene gas producers (apples, bananas, cantaloupes) separate from ethylene-sensitive greens.",
                "Do not pre-wash before storing; surface moisture accelerates fungal spore germination.",
                "Use breathable produce storage bags or perforated containers to prevent moisture condensation."
            ]
        },
        "Moderate": {
            "verdict": "Moderate Freshness - Early Degradation",
            "action": "Safe if consumed promptly. Slight texture softening or superficial blemishes detected.",
            "shelf_life_estimate": "1 to 2 days maximum.",
            "storage_tips": [
                "Prioritize for immediate consumption within 24 to 48 hours.",
                "Pare away superficial bruised or soft areas before cooking.",
                "Ideal for culinary processing: soups, stews, purees, smoothies, or baking.",
                "Blanch and freeze portions in airtight vacuum bags if immediate consumption is not feasible."
            ]
        },
        "Spoiled/Rotted": {
            "verdict": "Spoiled / Degraded - Biohazard Warning",
            "action": "UNSAFE FOR CONSUMPTION. Discard or compost immediately.",
            "shelf_life_estimate": "0 days (Expired/Spoiled).",
            "storage_tips": [
                "Do NOT taste or ingest. Fungal hyphae, mycotoxins, and bacterial rot penetrate deep into tissue.",
                "Isolate immediately from fresh produce to prevent spore cross-contamination.",
                "Thoroughly sanitize storage containers, refrigerator drawers, and countertops with food-safe disinfectant.",
                "Dispose of in an outdoor compost or sealed waste bin to avoid indoor spore circulation."
            ]
        }
    }

    def __init__(
        self,
        model_path: Union[str, Path] = "artifacts/spoilage_best.pt",
        fallback_model: str = "yolov8n.pt",
        conf_threshold: float = 0.30,
        iou_threshold: float = 0.45,
        device: str = "cpu"
    ) -> None:
        """
        Initializes the model.
        Plug-in location for model weights:
        Place custom weights at `artifacts/spoilage_best.pt` or `artifacts/best.pt`.
        If absent, automatically falls back to `fallback_model`.
        """
        self.conf_threshold = conf_threshold
        self.iou_threshold = iou_threshold
        self.device = device

        weights_file = Path(model_path)
        base_dir = Path(__file__).resolve().parent

        # Check candidate locations for weights
        candidate_weights = [
            weights_file,
            base_dir / "artifacts" / "spoilage_best.pt",
            base_dir / "artifacts" / "best.pt",
            base_dir / fallback_model,
        ]

        resolved_weights = None
        for candidate in candidate_weights:
            if candidate.is_file():
                resolved_weights = candidate
                break

        if resolved_weights:
            logger.info("Loading Vision Model weights: %s", resolved_weights)
            self.model_path = str(resolved_weights)
            self.model = YOLO(self.model_path)
        else:
            logger.warning("No local model weights found. Downloading fallback '%s'", fallback_model)
            self.model_path = fallback_model
            self.model = YOLO(fallback_model)

        self.class_names: Dict[int, str] = (
            self.model.names if hasattr(self.model, "names") else {}
        )

    def classify_status(self, label: str) -> str:
        """Categorizes raw label into 'Fresh', 'Moderate', or 'Spoiled/Rotted'."""
        clean_lbl = label.lower().replace("-", "_").replace(" ", "_")
        for cue in self.SPOILED_KEYWORDS:
            if cue in clean_lbl:
                return "Spoiled/Rotted"
        for cue in self.MODERATE_KEYWORDS:
            if cue in clean_lbl:
                return "Moderate"
        for cue in self.FRESH_KEYWORDS:
            if cue in clean_lbl:
                return "Fresh"
        return "Fresh"

    def analyze_spoilage(
        self,
        image_bytes: bytes,
        render_annotated: bool = True,
        imgsz: int = 640
    ) -> Dict[str, Any]:
        """
        Executes vision inference on image bytes.
        Returns:
          - freshness_status: 'Fresh' | 'Moderate' | 'Spoiled/Rotted'
          - confidence_score: percentage string (e.g. '92.4%')
          - confidence_percentage: float (e.g. 92.4)
          - visual_advice: storage tips & actionable advice
          - detections: list of individual detected items
          - annotated_image: base64-encoded annotated JPEG
        """
        np_arr = np.frombuffer(image_bytes, np.uint8)
        frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if frame is None or frame.size == 0:
            raise ValueError("Corrupted or invalid image data. Please upload a valid image.")

        # YOLO inference
        results = self.model.predict(
            source=frame,
            conf=self.conf_threshold,
            iou=self.iou_threshold,
            imgsz=imgsz,
            device=self.device,
            verbose=False,
        )

        detections: List[Dict[str, Any]] = []
        status_counts = {"Fresh": 0, "Moderate": 0, "Spoiled/Rotted": 0}
        confidences: List[float] = []

        result = results[0]
        boxes = result.boxes
        annotated_frame = frame.copy() if render_annotated else None

        if boxes is not None and len(boxes) > 0:
            for box in boxes:
                xyxy = box.xyxy[0].cpu().numpy().astype(int)
                conf = float(box.conf[0].cpu().numpy())
                cls_id = int(box.cls[0].cpu().numpy())
                label = self.class_names.get(cls_id, f"item_{cls_id}")

                status = self.classify_status(label)
                status_counts[status] += 1
                confidences.append(conf)

                x1, y1, x2, y2 = xyxy
                detections.append({
                    "item": label,
                    "status": status,
                    "confidence": round(conf * 100, 2),
                    "bbox": {
                        "x1": int(x1), "y1": int(y1),
                        "x2": int(x2), "y2": int(y2),
                        "width": int(x2 - x1), "height": int(y2 - y1)
                    }
                })

                if render_annotated and annotated_frame is not None:
                    color = self.COLOR_MAP.get(status, (200, 200, 200))
                    cv2.rectangle(annotated_frame, (x1, y1), (x2, y2), color, 2, cv2.LINE_AA)
                    tag = f"{label} [{status}] {round(conf * 100, 1)}%"
                    (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                    cv2.rectangle(annotated_frame, (x1, max(0, y1 - 22)), (x1 + tw + 6, max(0, y1)), color, -1)
                    cv2.putText(
                        annotated_frame,
                        tag,
                        (x1 + 3, max(14, y1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.45,
                        (255, 255, 255),
                        1,
                        cv2.LINE_AA
                    )

        # Determine aggregate freshness status
        if status_counts["Spoiled/Rotted"] > 0:
            overall_status = "Spoiled/Rotted"
            safety_score = 15
        elif status_counts["Moderate"] > 0:
            overall_status = "Moderate"
            safety_score = 65
        elif status_counts["Fresh"] > 0:
            overall_status = "Fresh"
            safety_score = 95
        else:
            # Fallback if no specific food class matched
            overall_status = "Fresh"
            safety_score = 80
            confidences.append(0.80)

        avg_conf = (sum(confidences) / len(confidences)) if confidences else 0.85
        conf_percentage = round(avg_conf * 100, 2)
        advice = self.STORAGE_RECOMMENDATIONS[overall_status]

        # Base64 annotation buffer
        base64_annotated: Optional[str] = None
        if render_annotated and annotated_frame is not None:
            _, buffer = cv2.imencode(".jpg", annotated_frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
            base64_annotated = f"data:image/jpeg;base64,{base64.b64encode(buffer).decode('utf-8')}"

        return {
            "freshness_status": overall_status,
            "confidence_score": f"{conf_percentage}%",
            "confidence_percentage": conf_percentage,
            "safety_score": safety_score,
            "total_items_detected": len(detections),
            "detections": detections,
            "visual_advice": {
                "verdict": advice["verdict"],
                "action": advice["action"],
                "shelf_life_estimate": advice["shelf_life_estimate"],
                "storage_recommendations": advice["storage_tips"]
            },
            "annotated_image": base64_annotated,
            "model_info": {
                "weights": self.model_path,
                "framework": "Ultralytics YOLOv8"
            }
        }

