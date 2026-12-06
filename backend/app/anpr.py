import os
import re
import threading
import time
from collections import deque
from datetime import datetime

import cv2

from app import db, events, streams
from app.ai.engine import engine

os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;2000000")

try:
    ANPR_ENABLED = os.getenv("ANPR_ENABLED", "1").strip().lower() not in {"0", "false", "no", "off"}
    ANPR_INTERVAL = float(os.getenv("ANPR_INTERVAL", "1.5"))
    ANPR_CONFIRM_HITS = max(1, int(os.getenv("ANPR_CONFIRM_HITS", "2")))
    ANPR_CONFIRM_WINDOW = float(os.getenv("ANPR_CONFIRM_WINDOW", "8"))
    ANPR_COOLDOWN = float(os.getenv("ANPR_COOLDOWN", "25"))
    ANPR_MAX_WIDTH = int(os.getenv("ANPR_MAX_WIDTH", "960"))
    ANPR_MAX_PLATES = max(1, int(os.getenv("ANPR_MAX_PLATES", "3")))
    ANPR_RECONNECT = float(os.getenv("ANPR_RECONNECT", "8"))
    ANPR_VEHICLE_CONF = float(os.getenv("ANPR_VEHICLE_CONF", "0.3"))
except ValueError:
    ANPR_ENABLED = True
    ANPR_INTERVAL, ANPR_CONFIRM_WINDOW, ANPR_COOLDOWN, ANPR_RECONNECT = 1.5, 8.0, 25.0, 8.0
    ANPR_CONFIRM_HITS, ANPR_MAX_WIDTH, ANPR_MAX_PLATES, ANPR_VEHICLE_CONF = 2, 960, 3, 0.3

PLATE_PATTERNS = (
    re.compile(r"[A-Z]{2}\d{2}[A-Z]{1,3}\d{4}"),
    re.compile(r"[A-Z]{2}\d[A-Z]{1,3}\d{4}"),
    re.compile(r"\d{2}BH\d{4}[A-Z]{1,2}"),
    re.compile(r"[A-Z]{3}\d{4}"),
)


def normalize_plate(text: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(text or "").upper())


def looks_like_plate(value: str) -> bool:
    text = normalize_plate(value)
    if not 7 <= len(text) <= 11:
        return False
    return any(pattern.fullmatch(text) for pattern in PLATE_PATTERNS)


def format_plate(value: str) -> str:
    text = normalize_plate(value)
    match = re.fullmatch(r"([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{4})", text)
    if match:
        return " ".join(part for part in match.groups() if part)
    return text


def _resident_plates(resident) -> set[str]:
    values = [resident.plate]
    values.extend(item.get("plate") for item in (resident.vehicles or []) if isinstance(item, dict))
    return {normalize_plate(value) for value in values if value}


def _find_resident(residents, plate_text):
    for resident in residents:
        if plate_text in _resident_plates(resident):
            return resident
    return None


def _now_label():
    moment = datetime.now()
    return moment.strftime("%d %b"), moment.strftime("%H:%M:%S")


def _match_vehicle(plate_bbox, vehicles):
    if not vehicles:
        return None
    if not plate_bbox or len(plate_bbox) != 4:
        return vehicles[0] if len(vehicles) == 1 else None
    px1, py1, px2, py2 = [float(value) for value in plate_bbox]
    center_x = (px1 + px2) / 2
    center_y = (py1 + py2) / 2
    containing = []
    for vehicle in vehicles:
        vx1, vy1, vx2, vy2 = vehicle.get("bbox") or [0, 0, 0, 0]
        if vx1 <= center_x <= vx2 and vy1 <= center_y <= vy2:
            containing.append(((vx2 - vx1) * (vy2 - vy1), vehicle))
    if containing:
        return min(containing, key=lambda item: item[0])[1]

    best = None
    best_overlap = 0
    for vehicle in vehicles:
        vx1, vy1, vx2, vy2 = vehicle.get("bbox") or [0, 0, 0, 0]
        width = max(0.0, min(px2, vx2) - max(px1, vx1))
        height = max(0.0, min(py2, vy2) - max(py1, vy1))
        overlap = width * height
        if overlap > best_overlap:
            best = vehicle
            best_overlap = overlap
    if best is not None:
        return best
    return vehicles[0] if len(vehicles) == 1 else None


class GateANPR:
    def __init__(self):
        self._thread = None
        self._stop = threading.Event()
        self._lock = threading.Lock()
        self._state = {
            "state": "idle",
            "detail": "",
            "source": "",
            "lastPlate": "",
            "lastDirection": "",
            "lastSeen": "",
            "lastVehicleType": "",
            "lastVehicleConfidence": 0,
            "lastVehicleSeen": "",
            "vehicleCounts": {"Car": 0, "Truck": 0, "Bus": 0, "Bike": 0, "Auto": 0},
            "entries": 0,
            "exits": 0,
            "platesRead": 0,
            "frames": 0,
        }
        self._recent = deque(maxlen=25)
        self._hits = {}
        self._last_logged = {}

    def start(self):
        if not ANPR_ENABLED:
            self._update(state="disabled", detail="ANPR disabled by configuration")
            return
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="gate-anpr", daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        thread = self._thread
        if thread and thread.is_alive():
            thread.join(timeout=5)

    def status(self):
        with self._lock:
            payload = dict(self._state)
            payload["recent"] = list(self._recent)
        payload.update({
            "enabled": ANPR_ENABLED,
            "running": bool(self._thread and self._thread.is_alive()),
            "interval": ANPR_INTERVAL,
            "confirmHits": ANPR_CONFIRM_HITS,
            "cooldown": ANPR_COOLDOWN,
        })
        return payload

    def _update(self, **changes):
        with self._lock:
            self._state.update(changes)

    def _bump(self, key, amount=1):
        with self._lock:
            self._state[key] = self._state.get(key, 0) + amount

    def _bump_vehicle(self, label):
        if not label or label == "Unknown":
            return
        with self._lock:
            counts = self._state.setdefault("vehicleCounts", {})
            counts[label] = counts.get(label, 0) + 1

    def _resolve_source(self):
        override = os.getenv("ANPR_SOURCE", "").strip()
        if override:
            return override, "ANPR_SOURCE"
        try:
            with db.SessionLocal() as session:
                cameras = session.query(db.Camera).all()
                gate = next((row for row in cameras if "anpr" in str(row.type or "").lower()), None)
                if gate and gate.streamUrl:
                    return gate.streamUrl, f"camera:{gate.id}"
                for row in cameras:
                    if row.streamUrl:
                        return row.streamUrl, f"camera:{row.id}"
        except Exception:
            return "", ""
        return "", ""

    @staticmethod
    def _is_file(source: str) -> bool:
        return not str(source or "").lower().startswith(("rtsp://", "rtsps://", "http://", "https://"))

    def _run(self):
        self._update(state="starting", detail="Starting ANPR worker")
        while not self._stop.is_set():
            source, label = self._resolve_source()
            if not source:
                self._update(state="waiting", detail="No gate camera stream configured", source="")
                if self._stop.wait(5):
                    return
                continue

            self._update(state="connecting", detail="Connecting to gate camera", source=label)
            if not self._is_file(source) and not streams.rtsp_reachable(source):
                self._update(state="offline", detail="Gate camera stream not reachable", source=label)
                if self._stop.wait(ANPR_RECONNECT):
                    return
                continue
            capture = cv2.VideoCapture(source)
            read_timeout = getattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC", None)
            if read_timeout is not None:
                capture.set(read_timeout, 5000)
            if not capture.isOpened():
                capture.release()
                self._update(state="offline", detail="Gate camera stream not reachable")
                if self._stop.wait(ANPR_RECONNECT):
                    return
                continue

            self._update(state="online", detail="Reading gate camera")
            last_process = 0.0
            try:
                while not self._stop.is_set():
                    ok, frame = capture.read()
                    if not ok:
                        break
                    self._bump("frames")
                    if time.monotonic() - last_process < ANPR_INTERVAL:
                        continue
                    last_process = time.monotonic()
                    self._process_frame(frame)
            finally:
                capture.release()

            if self._stop.is_set():
                break
            if self._is_file(source):
                continue
            self._update(state="reconnecting", detail="Gate camera disconnected, retrying")
            if self._stop.wait(ANPR_RECONNECT):
                break

        self._update(state="stopped", detail="ANPR worker stopped")

    def _process_frame(self, frame):
        try:
            plates, vehicles = self._detect(frame)
        except Exception as error:
            self._update(detail=f"Detection error: {error}")
            return
        if vehicles:
            _, time_label = _now_label()
            best = vehicles[0]
            self._update(
                lastVehicleType=best["label"],
                lastVehicleConfidence=best["confidence"],
                lastVehicleSeen=time_label,
            )
        for plate_text, bbox in plates:
            self._register(plate_text, bbox, _match_vehicle(bbox, vehicles))

    def _detect(self, frame):
        height, width = frame.shape[:2]
        scale = min(1.0, ANPR_MAX_WIDTH / max(width, 1))
        working = cv2.resize(frame, None, fx=scale, fy=scale) if scale < 1 else frame
        inverse = 1 / scale if scale else 1
        vehicles = engine.find_vehicles(working, min_conf=ANPR_VEHICLE_CONF)
        for vehicle in vehicles:
            vehicle["bbox"] = [int(value * inverse) for value in vehicle["bbox"]]
        found = []
        for item in engine.find_plate_texts(working, max_boxes=ANPR_MAX_PLATES):
            text = normalize_plate(item.get("text"))
            if not looks_like_plate(text):
                continue
            bbox = item.get("bbox") or [0, 0, 0, 0]
            found.append((text, [int(value * inverse) for value in bbox]))
        unique = {}
        for text, bbox in found:
            unique.setdefault(text, bbox)
        return list(unique.items()), vehicles

    def _register(self, plate_text, bbox, vehicle=None):
        now = time.monotonic()
        count, first = self._hits.get(plate_text, (0, now))
        if now - first > ANPR_CONFIRM_WINDOW:
            count, first = 0, now
        count += 1
        self._hits[plate_text] = (count, first)

        last = self._last_logged.get(plate_text, 0.0)
        if count < ANPR_CONFIRM_HITS or now - last < ANPR_COOLDOWN:
            return
        self._hits.pop(plate_text, None)
        self._last_logged[plate_text] = now
        self._bump("platesRead")
        self._commit(plate_text, bbox, vehicle)

    def _commit(self, plate_text, bbox, vehicle=None):
        date_label, time_label = _now_label()
        alert_payload = None
        detected_type = vehicle.get("label") if vehicle else "Unknown"
        detected_confidence = vehicle.get("confidence") if vehicle else None
        try:
            with db.SessionLocal() as session:
                resident = _find_resident(session.query(db.Resident).all(), plate_text)
                vehicles = session.query(db.Vehicle).all()
                open_vehicle = next(
                    (row for row in vehicles if not row.exitTime and normalize_plate(row.plate) == plate_text),
                    None,
                )
                if open_vehicle is not None:
                    open_vehicle.exitTime = time_label
                    open_vehicle.status = "Exited"
                    direction = "Exit"
                    plate_display = open_vehicle.plate
                    category = open_vehicle.category
                    person = open_vehicle.person
                    vehicle_type = open_vehicle.vehicleType
                    if detected_type != "Unknown" and str(vehicle_type or "").strip().lower() in {"", "unknown", "-"}:
                        open_vehicle.vehicleType = detected_type
                        vehicle_type = detected_type
                else:
                    category = "Resident" if resident is not None else "Unknown"
                    person = resident.name if resident is not None else "-"
                    vehicle_type = detected_type or "Unknown"
                    plate_display = format_plate(plate_text)
                    session.add(db.Vehicle(
                        plate=plate_display,
                        entryTime=time_label,
                        exitTime=None,
                        category=category,
                        vehicleType=vehicle_type,
                        person=person,
                        status="Inside",
                    ))
                    direction = "Entry"

                session.flush()
                inside = session.query(db.Vehicle).filter(db.Vehicle.exitTime.is_(None)).count()
                unknown = session.query(db.Vehicle).filter(
                    db.Vehicle.exitTime.is_(None), db.Vehicle.category == "Unknown"
                ).count()
                dashboard = db.get_state(session, "dashboard", {})
                kpis = dashboard.setdefault("kpis", {})
                kpis["vehiclesInside"] = inside
                kpis["unknownEntries"] = unknown
                db.set_state(session, "dashboard", dashboard)

                if category == "Unknown":
                    title = f"Unknown vehicle {'entered' if direction == 'Entry' else 'exited'} at main gate"
                    alert = db.Alert(
                        kind="vehicle",
                        title=title,
                        time=time_label,
                        severity="high",
                        details={
                            "plate": plate_display,
                            "type": vehicle_type,
                            "color": "-",
                            "location": "Main gate",
                            "direction": direction,
                        },
                    )
                    session.add(alert)
                    session.flush()
                    alert_payload = {
                        "type": "alert",
                        "id": alert.id,
                        "kind": "vehicle",
                        "title": title,
                        "time": time_label,
                        "severity": "high",
                        "details": alert.details,
                    }
                session.commit()
        except Exception as error:
            self._update(detail=f"Could not record {format_plate(plate_text)}: {error}")
            return

        self._bump("entries" if direction == "Entry" else "exits")
        self._bump_vehicle(vehicle_type)
        updates = {
            "lastPlate": plate_display,
            "lastDirection": direction,
            "lastSeen": time_label,
            "detail": f"{direction} logged · {vehicle_type}",
        }
        if vehicle_type != "Unknown":
            updates["lastVehicleType"] = vehicle_type
        self._update(**updates)
        record = {
            "plate": plate_display,
            "direction": direction,
            "category": category,
            "person": person,
            "vehicleType": vehicle_type,
            "vehicleConfidence": detected_confidence,
            "time": time_label,
            "date": date_label,
            "confidence": "confirmed",
            "bbox": bbox,
        }
        with self._lock:
            self._recent.appendleft(record)
        if alert_payload:
            events.publish(alert_payload)


def scan_source(source: str, max_frames: int = 20, interval: float = 1.0):
    if not source:
        raise ValueError("A camera source is required")
    capture = cv2.VideoCapture(source)
    if not capture.isOpened():
        raise ValueError("Camera source could not be opened")
    frames = 0
    reads = []
    seen = set()
    vehicles_seen = {}
    last_process = 0.0
    try:
        while frames < max_frames:
            ok, frame = capture.read()
            if not ok:
                break
            if time.monotonic() - last_process < interval:
                continue
            last_process = time.monotonic()
            frames += 1
            height, width = frame.shape[:2]
            scale = min(1.0, ANPR_MAX_WIDTH / max(width, 1))
            working = cv2.resize(frame, None, fx=scale, fy=scale) if scale < 1 else frame
            vehicles = engine.find_vehicles(working, min_conf=ANPR_VEHICLE_CONF)
            for vehicle in vehicles:
                label = vehicle["label"]
                vehicles_seen[label] = max(vehicles_seen.get(label, 0), vehicle["confidence"])
            for item in engine.find_plate_texts(working, max_boxes=ANPR_MAX_PLATES):
                text = normalize_plate(item.get("text"))
                if not looks_like_plate(text) or text in seen:
                    continue
                seen.add(text)
                vehicle = _match_vehicle(item.get("bbox"), vehicles)
                reads.append({
                    "frame": frames,
                    "plate": format_plate(text),
                    "raw": item.get("text"),
                    "bbox": item.get("bbox"),
                    "vehicleType": vehicle["label"] if vehicle else "",
                    "vehicleConfidence": vehicle["confidence"] if vehicle else None,
                })
    finally:
        capture.release()
    return {
        "source": source,
        "frames": frames,
        "plates": reads,
        "vehicles": [{"type": label, "confidence": confidence} for label, confidence in vehicles_seen.items()],
    }


worker = GateANPR()
