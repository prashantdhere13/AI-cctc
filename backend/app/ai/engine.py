import os
import threading
from pathlib import Path

import cv2
import numpy as np

MODEL_DIR = Path(__file__).resolve().parents[2] / "models"
YOLO_WEIGHTS = Path(os.getenv("YOLO_MODEL_PATH", MODEL_DIR / "yolo11n.pt"))
PLATE_WEIGHTS = Path(os.getenv("PLATE_MODEL_PATH", MODEL_DIR / "plate_model.pt"))
GARBAGE_WEIGHTS = Path(os.getenv("GARBAGE_MODEL_PATH", MODEL_DIR / "garbage_model.pt"))

VEHICLE_CLASSES = {"car", "truck", "bus", "motorcycle", "bicycle"}
PERSON_CLASSES = {"person"}
GARBAGE_CLASSES = {"bottle", "cup", "banana", "orange", "sandwich", "bowl", "wine glass"}

VEHICLE_TYPE_MAP = {
    "car": "Car",
    "truck": "Truck",
    "bus": "Bus",
    "motorcycle": "Bike",
    "bicycle": "Bike",
    "auto": "Auto",
    "auto rickshaw": "Auto",
    "autorickshaw": "Auto",
    "rickshaw": "Auto",
    "three wheeler": "Auto",
    "threewheeler": "Auto",
    "tuk tuk": "Auto",
    "tuktuk": "Auto",
}


def vehicle_type_for(name) -> str:
    key = str(name or "").strip().lower().replace("_", " ").replace("-", " ")
    if "auto" in key or "rickshaw" in key or "three wheeler" in key or "threewheeler" in key or "tuk" in key:
        return "Auto"
    return VEHICLE_TYPE_MAP.get(key, "")

DEFAULT_FEATURES = {
    "objectDetection": True,
    "plateDetection": True,
    "ocr": True,
    "vehicleTracking": True,
    "garbageDetection": True,
    "personTracking": True,
}


def normalize_features(features: dict | None) -> dict:
    return {**DEFAULT_FEATURES, **(features or {})}


def decode_image(data: bytes) -> np.ndarray:
    array = np.frombuffer(data, dtype=np.uint8)
    frame = cv2.imdecode(array, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Uploaded file is not a readable image")
    return frame


class AIEngine:
    def __init__(self):
        self._lock = threading.Lock()
        self._detector = None
        self._ocr = None
        self._cascade = None
        self._custom = {}
        self._load_errors = {}

    def _get_detector(self):
        if self._detector is None:
            with self._lock:
                if self._detector is None:
                    from ultralytics import YOLO

                    self._detector = YOLO(str(YOLO_WEIGHTS))
        return self._detector

    def _get_custom(self, path: Path):
        if path not in self._custom:
            with self._lock:
                if path not in self._custom:
                    from ultralytics import YOLO

                    self._custom[path] = YOLO(str(path))
        return self._custom[path]

    def _get_ocr(self):
        if self._ocr is None:
            with self._lock:
                if self._ocr is None:
                    import easyocr

                    self._ocr = easyocr.Reader(["en"], gpu=False, verbose=False)
        return self._ocr

    def _get_cascade(self):
        if self._cascade is None:
            path = Path(cv2.data.haarcascades) / "haarcascade_russian_plate_number.xml"
            self._cascade = cv2.CascadeClassifier(str(path)) if path.exists() else None
        return self._cascade

    def _ocr_text(self, crop: np.ndarray) -> str:
        enlarged = cv2.resize(crop, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        results = self._get_ocr().readtext(enlarged, detail=1)
        texts = [str(text) for _, text, confidence in results if confidence >= 0.25]
        return " ".join(texts).strip()

    def _detect_plates(self, frame: np.ndarray, ocr_enabled: bool) -> list[dict]:
        plates = []
        if PLATE_WEIGHTS.exists():
            results = self._get_custom(PLATE_WEIGHTS)(frame, conf=0.25, verbose=False)
            for box in results[0].boxes:
                x1, y1, x2, y2 = [int(value) for value in box.xyxy[0]]
                crop = frame[y1:y2, x1:x2]
                plates.append({
                    "bbox": [x1, y1, x2, y2],
                    "text": self._ocr_text(crop) if ocr_enabled else "",
                })
            return plates

        cascade = self._get_cascade()
        if cascade is None:
            return plates
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        rectangles = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(40, 15))
        for x, y, width, height in rectangles[:10]:
            crop = frame[y:y + height, x:x + width]
            plates.append({
                "bbox": [int(x), int(y), int(x + width), int(y + height)],
                "text": self._ocr_text(crop) if ocr_enabled else "",
            })
        return plates

    def find_plate_texts(self, frame: np.ndarray, max_boxes: int = 3, ocr_enabled: bool = True) -> list[dict]:
        crops = []
        if PLATE_WEIGHTS.exists():
            results = self._get_custom(PLATE_WEIGHTS)(frame, conf=0.25, verbose=False)
            boxes = sorted(results[0].boxes, key=lambda box: float(box.conf[0]), reverse=True)
            for box in boxes[:max_boxes]:
                x1, y1, x2, y2 = [int(value) for value in box.xyxy[0]]
                crops.append((frame[y1:y2, x1:x2], [x1, y1, x2, y2]))
        else:
            cascade = self._get_cascade()
            if cascade is None:
                return []
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            rectangles = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(50, 15))
            candidates = []
            for x, y, width, height in rectangles:
                aspect = width / max(int(height), 1)
                if 1.8 <= aspect <= 6.5 and width >= 50 and height >= 15:
                    candidates.append((width * height, int(x), int(y), int(width), int(height)))
            candidates.sort(reverse=True)
            for _, x, y, width, height in candidates[:max_boxes]:
                crops.append((frame[y:y + height, x:x + width], [x, y, x + width, y + height]))

        plates = []
        for crop, bbox in crops:
            plates.append({
                "bbox": bbox,
                "text": self._ocr_text(crop) if ocr_enabled else "",
            })
        return plates

    def _collect(self, results, names, tracked: bool, flags: dict) -> list[dict]:
        detections = []
        for box in results[0].boxes:
            class_id = int(box.cls[0])
            name = names.get(class_id, str(class_id))
            category = (
                "vehicle" if name in VEHICLE_CLASSES
                else "person" if name in PERSON_CLASSES
                else "garbage" if name in GARBAGE_CLASSES
                else "other"
            )
            x1, y1, x2, y2 = [int(value) for value in box.xyxy[0]]
            item = {
                "label": name,
                "category": category,
                "confidence": round(float(box.conf[0]), 3),
                "bbox": [x1, y1, x2, y2],
            }
            tracked_category = (
                (category == "vehicle" and flags["vehicleTracking"])
                or (category == "person" and flags["personTracking"])
            )
            if tracked and tracked_category and box.id is not None:
                item["trackId"] = int(box.id[0])
            detections.append(item)
        return detections

    def find_vehicles(self, frame: np.ndarray, min_conf: float = 0.3, max_boxes: int = 8) -> list[dict]:
        detector = self._get_detector()
        results = detector(frame, conf=min_conf, verbose=False)
        vehicles = []
        for box in results[0].boxes:
            name = detector.names.get(int(box.cls[0]), str(box.cls[0]))
            label = vehicle_type_for(name)
            if not label:
                continue
            x1, y1, x2, y2 = [int(value) for value in box.xyxy[0]]
            vehicles.append({
                "label": label,
                "class": name,
                "confidence": round(float(box.conf[0]), 3),
                "bbox": [x1, y1, x2, y2],
            })
        vehicles.sort(key=lambda item: item["confidence"], reverse=True)
        return vehicles[:max_boxes]

    def detect_plates(self, frame: np.ndarray, ocr_enabled: bool = True) -> list[dict]:
        return self._detect_plates(frame, ocr_enabled)

    def read_text(self, frame: np.ndarray) -> list[dict]:
        results = self._get_ocr().readtext(frame, detail=1)
        return [
            {"text": str(text), "confidence": round(float(confidence), 3), "bbox": box}
            for box, text, confidence in results
        ]

    def analyze(self, frame: np.ndarray, track: bool = False, features: dict | None = None) -> dict:
        flags = normalize_features(features)
        detector = self._get_detector()
        use_tracking = track and (flags["vehicleTracking"] or flags["personTracking"])
        if use_tracking:
            results = detector.track(
                frame,
                persist=True,
                tracker="bytetrack.yaml",
                conf=0.25,
                verbose=False,
            )
        else:
            results = detector(frame, conf=0.25, verbose=False)

        detections = self._collect(results, detector.names, use_tracking, flags)
        if not flags["objectDetection"]:
            detections = [
                item for item in detections
                if (item["category"] == "vehicle" and flags["vehicleTracking"])
                or (item["category"] == "person" and flags["personTracking"])
            ]
        if not flags["garbageDetection"]:
            detections = [item for item in detections if item["category"] != "garbage"]
        if flags["garbageDetection"] and GARBAGE_WEIGHTS.exists():
            custom_model = self._get_custom(GARBAGE_WEIGHTS)
            custom_results = custom_model(frame, conf=0.25, verbose=False)
            for item in self._collect(custom_results, custom_model.names, use_tracking, flags):
                item["category"] = "garbage"
                detections.append(item)

        plates = self._detect_plates(frame, flags["ocr"]) if flags["plateDetection"] else []
        return {
            "tracked": use_tracking,
            "detections": detections,
            "vehicles": [item for item in detections if item["category"] == "vehicle"],
            "persons": [item for item in detections if item["category"] == "person"],
            "garbage": [item for item in detections if item["category"] == "garbage"],
            "plates": plates,
            "counts": {
                "vehicles": sum(1 for item in detections if item["category"] == "vehicle"),
                "persons": sum(1 for item in detections if item["category"] == "person"),
                "garbage": sum(1 for item in detections if item["category"] == "garbage"),
                "plates": len(plates),
            },
        }

    def process_source(self, source: str, max_frames: int = 30, features: dict | None = None) -> dict:
        capture = cv2.VideoCapture(source)
        if not capture.isOpened():
            raise ValueError("Camera source could not be opened")
        frames = 0
        latest = {"detections": [], "vehicles": [], "persons": [], "garbage": [], "plates": [], "counts": {}}
        try:
            while frames < max_frames:
                success, frame = capture.read()
                if not success:
                    break
                latest = self.analyze(frame, track=True, features=features)
                frames += 1
        finally:
            capture.release()
        return {"source": source, "framesProcessed": frames, **latest}

    def status(self) -> dict:
        return {
            "device": "cuda" if self._cuda_available() else "cpu",
            "models": {
                "yolo11": {"path": str(YOLO_WEIGHTS), "available": YOLO_WEIGHTS.exists(), "loaded": self._detector is not None},
                "plateDetection": {
                    "path": str(PLATE_WEIGHTS) if PLATE_WEIGHTS.exists() else "opencv-haar-cascade",
                    "available": PLATE_WEIGHTS.exists() or self._get_cascade() is not None,
                },
                "garbageDetection": {
                    "path": str(GARBAGE_WEIGHTS) if GARBAGE_WEIGHTS.exists() else "yolo11-coco-heuristic",
                    "available": True,
                },
                "ocr": {"engine": "easyocr", "loaded": self._ocr is not None},
            },
            "capabilities": [
                "YOLOv11 Object Detection",
                "Number Plate Detection",
                "OCR Recognition",
                "Vehicle Tracking",
                "Vehicle Type Classification",
                "Garbage Detection Model",
                "Person Tracking",
            ],
            "errors": self._load_errors,
        }

    @staticmethod
    def _cuda_available() -> bool:
        try:
            import torch

            return torch.cuda.is_available()
        except ImportError:
            return False


engine = AIEngine()
