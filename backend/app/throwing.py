import os
import threading
import time
from collections import deque
from datetime import datetime
from pathlib import Path
from uuid import uuid4

import cv2
import numpy as np

from app import db, events, streams

os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;2000000")

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = Path(__file__).resolve().parents[2]
EVIDENCE_DIR = Path(os.getenv("THROWING_EVIDENCE_DIR", str(BASE_DIR / "evidence")))


def _env_bool(name, default):
    return os.getenv(name, str(default)).strip().lower() not in {"0", "false", "no", "off"}


def _env_float(name, default):
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


def _env_int(name, default):
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


THROWING_ENABLED = _env_bool("THROWING_ENABLED", True)
PROCESS_WIDTH = max(320, _env_int("THROWING_PROCESS_WIDTH", 640))
PROCESS_FPS = max(2, min(30, _env_int("THROWING_FPS", 8)))
MIN_DURATION = _env_float("THROWING_MIN_DURATION", 0.25)
MAX_DURATION = _env_float("THROWING_MAX_DURATION", 3.0)
MIN_DROP_RATIO = _env_float("THROWING_MIN_DROP_RATIO", 0.18)
MIN_DOWN_STEPS_RATIO = _env_float("THROWING_MIN_DOWN_STEPS", 0.7)
MIN_SPEED_RATIO = _env_float("THROWING_MIN_SPEED", 0.35)
MIN_POINTS = max(3, _env_int("THROWING_MIN_POINTS", 5))
MIN_AREA = _env_int("THROWING_MIN_AREA", 12)
MAX_AREA = _env_int("THROWING_MAX_AREA", 4000)
TRACK_DISTANCE = float(os.getenv("THROWING_TRACK_DISTANCE", "70"))
MAX_GAP = _env_float("THROWING_MAX_GAP", 0.5)
COOLDOWN = _env_float("THROWING_COOLDOWN", 30.0)
RECONNECT = _env_float("THROWING_RECONNECT", 8.0)
DEFAULT_FLOORS = max(1, _env_int("THROWING_FLOORS", 7))
DEFAULT_WINDOWS = max(1, _env_int("THROWING_WINDOWS", 4))
DEFAULT_TOP_FLOOR = _env_int("THROWING_TOP_FLOOR", DEFAULT_FLOORS)
TRACK_BUFFER = max(12, _env_int("THROWING_BUFFER_FRAMES", 48))

REFERENCE_FILES = {
    "222": str(ROOT_DIR / "frontend.mp4"),
    "223": str(ROOT_DIR / "garden.mp4"),
    "224": str(ROOT_DIR / "back.mp4"),
    "225": str(ROOT_DIR / "pool.mp4"),
}


def geometry_key(camera_id):
    return f"throwingGeometry:{camera_id}"


def _clip(value, low=0.0, high=1.0):
    return max(low, min(high, float(value)))


def build_geometry(floor_count=DEFAULT_FLOORS, window_count=DEFAULT_WINDOWS, top_floor=DEFAULT_TOP_FLOOR,
                   facade=None, ground_y=0.86):
    facade = facade or {}
    x1 = _clip(facade.get("x1", 0.0))
    y1 = _clip(facade.get("y1", 0.0))
    x2 = _clip(facade.get("x2", 1.0), x1 + 0.05, 1.0)
    y2 = _clip(facade.get("y2", 0.78), y1 + 0.05, 1.0)
    floor_count = max(1, min(40, int(floor_count)))
    window_count = max(1, min(20, int(window_count)))
    floor_height = (y2 - y1) / floor_count
    window_width = (x2 - x1) / window_count
    floors = []
    windows = []
    for index in range(floor_count):
        top = y1 + index * floor_height
        floors.append({"floor": int(top_floor) - index, "top": round(top, 4), "bottom": round(top + floor_height, 4)})
    for index in range(window_count):
        left = x1 + index * window_width
        windows.append({
            "label": f"W{index + 1}",
            "left": round(left, 4),
            "right": round(left + window_width, 4),
        })
    return {
        "facade": {"x1": round(x1, 4), "y1": round(y1, 4), "x2": round(x2, 4), "y2": round(y2, 4)},
        "groundY": round(_clip(ground_y), 4),
        "floorCount": floor_count,
        "windowCount": window_count,
        "topFloor": int(top_floor),
        "floors": floors,
        "windows": windows,
    }


def load_geometry(camera_id, session=None):
    own_session = session is None
    session = session or db.SessionLocal()
    try:
        stored = db.get_state(session, geometry_key(camera_id), None)
    finally:
        if own_session:
            session.close()
    if not isinstance(stored, dict):
        return build_geometry()
    facade = stored.get("facade") if isinstance(stored.get("facade"), dict) else {}
    floors = stored.get("floors")
    windows = stored.get("windows")
    if isinstance(floors, list) and floors and isinstance(windows, list) and windows:
        return stored
    return build_geometry(
        floor_count=stored.get("floorCount", DEFAULT_FLOORS),
        window_count=stored.get("windowCount", DEFAULT_WINDOWS),
        top_floor=stored.get("topFloor", DEFAULT_TOP_FLOOR),
        facade=facade,
        ground_y=stored.get("groundY", 0.86),
    )


def normalize_calibration(changes, base=None):
    changes = changes or {}
    current = base or build_geometry()
    facade = dict(current["facade"])
    incoming_facade = changes.get("facade") or {}
    if isinstance(incoming_facade, dict):
        for key in ("x1", "y1", "x2", "y2"):
            if incoming_facade.get(key) is not None:
                facade[key] = _clip(incoming_facade[key])
    floor_count = changes.get("floorCount", current["floorCount"])
    window_count = changes.get("windowCount", current["windowCount"])
    top_floor = changes.get("topFloor", current["topFloor"])
    ground_y = changes.get("groundY", current["groundY"])
    if facade["x2"] <= facade["x1"] or facade["y2"] <= facade["y1"]:
        raise ValueError("Facade coordinates must define a valid area")
    return build_geometry(floor_count, window_count, top_floor, facade, ground_y)


def _now_labels():
    moment = datetime.now()
    return moment.strftime("%d %b"), moment.strftime("%H:%M:%S")


def _floor_for(geometry, ny):
    bands = geometry.get("floors") or []
    if ny < geometry.get("groundY", 0.86):
        for band in bands:
            if band["top"] <= ny < band["bottom"]:
                return str(band["floor"])
    if bands:
        return "Ground"
    return "Unknown"


def _window_for(geometry, nx):
    for column in geometry.get("windows") or []:
        if column["left"] <= nx < column["right"]:
            return column["label"]
    return "Edge"


class FallDetector:
    def __init__(self, camera, geometry, save_evidence=True, virtual=False, fps=PROCESS_FPS):
        self.camera = camera
        self.geometry = geometry
        self.save_evidence = save_evidence
        self.virtual = virtual
        self.fps = max(1.0, float(fps))
        self.virtual_start = time.monotonic()
        self._current_time = self.virtual_start
        self.subtractor = cv2.createBackgroundSubtractorMOG2(history=180, varThreshold=25, detectShadows=False)
        self.tracks = {}
        self.next_track = 0
        self.buffer = deque(maxlen=TRACK_BUFFER)
        self.frame_count = 0
        self.last_logged = {}
        self.last_event = 0.0
        self.kernel_open = np.ones((3, 3), np.uint8)
        self.kernel_close = np.ones((5, 5), np.uint8)

    def _working_frame(self, frame):
        height, width = frame.shape[:2]
        scale = PROCESS_WIDTH / max(width, 1)
        if scale >= 1:
            return frame.copy(), 1.0
        return cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA), scale

    def _detect(self, gray):
        mask = self.subtractor.apply(gray)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, self.kernel_open)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, self.kernel_close)
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        height, width = gray.shape
        facade = self.geometry["facade"]
        ground_y = self.geometry.get("groundY", 0.86)
        detections = []
        for contour in contours:
            area = cv2.contourArea(contour)
            if area < MIN_AREA or area > MAX_AREA:
                continue
            x, y, box_w, box_h = cv2.boundingRect(contour)
            cx = (x + box_w / 2) / width
            cy = (y + box_h / 2) / height
            if not facade["x1"] <= cx <= facade["x2"]:
                continue
            if not facade["y1"] <= cy <= ground_y:
                continue
            detections.append((x + box_w / 2, y + box_h / 2, (x, y, box_w, box_h)))
        return detections

    def _update_tracks(self, detections, now):
        used = set()
        for cx, cy, box in detections:
            best_id = None
            best_distance = TRACK_DISTANCE
            for track_id, points in self.tracks.items():
                if track_id in used:
                    continue
                last_x, last_y, last_time, _ = points[-1]
                if now - last_time > MAX_GAP:
                    continue
                distance = ((cx - last_x) ** 2 + (cy - last_y) ** 2) ** 0.5
                if distance < best_distance:
                    best_id, best_distance = track_id, distance
            if best_id is None:
                self.tracks[self.next_track] = [(cx, cy, now, box)]
                self.next_track += 1
            else:
                self.tracks[best_id].append((cx, cy, now, box))
                used.add(best_id)

    def _finalize(self):
        now = self._current_time
        ready = []
        for track_id, points in list(self.tracks.items()):
            if now - points[-1][2] <= MAX_GAP:
                continue
            ready.append((track_id, points))
            del self.tracks[track_id]
        return ready

    def _qualifies(self, points, height):
        if len(points) < MIN_POINTS:
            return None
        start_x, start_y, start_time, start_box = points[0]
        end_x, end_y, end_time, _ = points[-1]
        duration = end_time - start_time
        if duration < MIN_DURATION or duration > MAX_DURATION:
            return None
        dy = end_y - start_y
        dx = abs(end_x - start_x)
        if dy < height * MIN_DROP_RATIO or dy <= 1.5 * dx:
            return None
        steps = []
        for index in range(1, len(points)):
            elapsed = points[index][2] - points[index - 1][2]
            if elapsed > 0:
                steps.append((points[index][1] - points[index - 1][1]) / elapsed)
        if not steps:
            return None
        downward = sum(1 for step in steps if step > 0)
        if downward / len(steps) < MIN_DOWN_STEPS_RATIO:
            return None
        if max(steps) < height * MIN_SPEED_RATIO:
            return None
        return {
            "start": (start_x, start_y),
            "end": (end_x, end_y),
            "duration": round(duration, 2),
            "drop": round(dy, 1),
            "bbox": start_box,
            "startTime": start_time,
        }

    def _evidence_frame(self, start_time):
        if not self.buffer:
            return None, None
        closest = min(self.buffer, key=lambda item: abs(item[0] - start_time))
        return closest[1].copy(), closest[0]

    def _save_evidence(self, frame, bbox, floor, window, moment):
        EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
        label = f"Floor {floor} | Window {window} | {self.camera.get('name', 'Camera')}"
        x, y, box_w, box_h = bbox
        cv2.rectangle(frame, (x, y), (x + box_w, y + box_h), (0, 0, 255), 2)
        cv2.rectangle(frame, (0, 0), (min(frame.shape[1], 520), 34), (15, 15, 15), -1)
        cv2.putText(frame, label, (8, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2, cv2.LINE_AA)
        name = f"throw_{self.camera.get('id', 0)}_{moment.strftime('%Y%m%d_%H%M%S')}_{uuid4().hex[:6]}.jpg"
        cv2.imwrite(str(EVIDENCE_DIR / name), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        return name

    def feed(self, frame, frame_number=0):
        working, scale = self._working_frame(frame)
        now = self.virtual_start + frame_number / self.fps if self.virtual else time.monotonic()
        self._current_time = now
        self.buffer.append((now, working))
        gray = cv2.cvtColor(working, cv2.COLOR_BGR2GRAY)
        height, width = gray.shape
        detections = self._detect(gray)
        self._update_tracks(detections, now)
        results = []
        for _, points in self._finalize():
            qualified = self._qualifies(points, height)
            if not qualified:
                continue
            sx, sy = qualified["start"]
            floor = _floor_for(self.geometry, sy / max(height, 1))
            window = _window_for(self.geometry, sx / max(width, 1))
            event = {
                "cameraId": self.camera.get("id"),
                "camera": self.camera.get("name", "Camera"),
                "location": self.camera.get("location", "Exterior"),
                "floor": floor,
                "window": window,
                "frame": frame_number,
                "sourceTime": round(frame_number / self.fps, 2),
                "duration": qualified["duration"],
                "drop": qualified["drop"],
                "bbox": [int(value / scale) for value in qualified["bbox"]],
            }
            evidence_frame, _ = self._evidence_frame(qualified["startTime"])
            if evidence_frame is not None and self.save_evidence:
                event["evidence"] = self._save_evidence(
                    evidence_frame, qualified["bbox"], floor, window, datetime.now()
                )
            results.append(event)
        self.frame_count += 1
        return results

    def allowed(self, event):
        now = time.monotonic()
        if now - self.last_event < 2.0:
            return False
        key = f"{event['floor']}|{event['window']}"
        if now - self.last_logged.get(key, 0.0) < COOLDOWN:
            return False
        self.last_event = now
        self.last_logged[key] = now
        return True


def scan_source(source: str, camera_id: int = 0, max_frames: int = 120):
    if not source:
        raise ValueError("A camera source is required")
    capture = cv2.VideoCapture(source)
    if not capture.isOpened():
        raise ValueError("Camera source could not be opened")
    source_fps = capture.get(cv2.CAP_PROP_FPS) or PROCESS_FPS
    geometry = load_geometry(camera_id) if camera_id else build_geometry()
    detector = FallDetector(
        {"id": camera_id, "name": "Scan", "location": "Scan"},
        geometry,
        save_evidence=False,
        virtual=True,
        fps=source_fps,
    )
    events_found = []
    frames = 0
    step = max(1, int(round(source_fps / PROCESS_FPS)))
    frame_number = 0
    try:
        while frames < max_frames:
            ok, frame = capture.read()
            if not ok:
                break
            frame_number += 1
            if frame_number % step:
                continue
            frames += 1
            for event in detector.feed(frame, frame_number):
                events_found.append(event)
    finally:
        capture.release()
    return {"source": source, "frames": frames, "fps": source_fps, "events": events_found}


class ThrowingMonitor:
    def __init__(self):
        self._threads = {}
        self._stops = {}
        self._stop = threading.Event()
        self._lock = threading.Lock()
        self._state = {}
        self._recent = deque(maxlen=25)

    def start(self):
        if not THROWING_ENABLED:
            return
        self._stop.clear()
        with db.SessionLocal() as session:
            cameras = [
                db.as_dict(row) for row in session.query(db.Camera).all()
                if "clean" in str(row.type or "").lower()
            ]
        for camera in cameras:
            camera_id = camera["id"]
            if camera_id in self._threads and self._threads[camera_id].is_alive():
                continue
            stop = threading.Event()
            thread = threading.Thread(
                target=self._run_camera, args=(camera, stop), name=f"throwing-camera-{camera_id}", daemon=True
            )
            self._stops[camera_id] = stop
            self._threads[camera_id] = thread
            with self._lock:
                self._state[camera_id] = {"state": "starting", "detail": "", "frames": 0, "events": 0, "source": ""}
            thread.start()

    def stop(self):
        self._stop.set()
        for stop in self._stops.values():
            stop.set()
        for thread in self._threads.values():
            if thread.is_alive():
                thread.join(timeout=4)
        self._threads.clear()
        self._stops.clear()

    def status(self):
        with self._lock:
            states = {str(key): dict(value) for key, value in self._state.items()}
            recent = list(self._recent)
        cameras = []
        with db.SessionLocal() as session:
            for row in session.query(db.Camera).all():
                if "clean" not in str(row.type or "").lower():
                    continue
                state = states.get(str(row.id), {"state": "idle", "detail": "", "frames": 0, "events": 0, "source": ""})
                state.update({"cameraId": row.id, "camera": row.name, "geometry": load_geometry(row.id, session)})
                if not state.get("evidenceDir"):
                    state["evidenceDir"] = str(EVIDENCE_DIR)
                cameras.append(state)
        running = any(item.get("state") in {"starting", "online", "reconnecting"} for item in cameras)
        return {
            "enabled": THROWING_ENABLED,
            "running": running,
            "threads": {str(key): value.is_alive() for key, value in self._threads.items()},
            "fps": PROCESS_FPS,
            "cooldown": COOLDOWN,
            "cameras": cameras,
            "recent": recent,
        }

    def _update(self, camera_id, **changes):
        with self._lock:
            current = self._state.setdefault(camera_id, {})
            current.update(changes)

    def _bump(self, camera_id, key, amount=1):
        with self._lock:
            current = self._state.setdefault(camera_id, {})
            current[key] = current.get(key, 0) + amount

    def _resolve_source(self, camera):
        camera_id = camera["id"]
        slug = "".join(character if character.isalnum() else "_" for character in str(camera.get("name", ""))).upper()
        for key in (f"THROWING_SOURCE_{camera_id}", f"THROWING_SOURCE_{slug}"):
            value = os.getenv(key, "").strip()
            if value:
                return value, key
        if _env_bool("THROWING_REFERENCE", False):
            address = str(camera.get("address", "")).strip().split(".")[-1]
            path = REFERENCE_FILES.get(address, "")
            if path and Path(path).exists():
                return path, "reference-mp4"
        return camera.get("streamUrl") or "", "camera.streamUrl"

    @staticmethod
    def _is_file(source):
        return not str(source or "").lower().startswith(("rtsp://", "rtsps://", "http://", "https://"))

    def _run_camera(self, camera, stop):
        camera_id = camera["id"]
        try:
            while not stop.is_set() and not self._stop.is_set():
                source, source_label = self._resolve_source(camera)
                self._update(camera_id, state="starting", detail="Starting throwing detector", source=source_label)
                if not source:
                    self._update(camera_id, state="waiting", detail="No camera stream configured", source="")
                    if stop.wait(5):
                        break
                    continue
                geometry = load_geometry(camera_id)
                if not self._is_file(source) and not streams.rtsp_reachable(source):
                    self._update(camera_id, state="offline", detail="Camera stream not reachable", source=source_label)
                    if stop.wait(RECONNECT):
                        break
                    continue
                capture = cv2.VideoCapture(source)
                read_timeout = getattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC", None)
                if read_timeout is not None:
                    capture.set(read_timeout, 5000)
                if not capture.isOpened():
                    capture.release()
                    self._update(camera_id, state="offline", detail="Camera stream not reachable", source=source_label)
                    if self._is_file(source) or stop.wait(RECONNECT):
                        break
                    continue
                fps = capture.get(cv2.CAP_PROP_FPS) or PROCESS_FPS
                is_file = self._is_file(source)
                detector = FallDetector(camera, geometry, virtual=is_file, fps=fps)
                step = max(1, int(round(fps / PROCESS_FPS)))
                interval = 1.0 / PROCESS_FPS
                last_process = 0.0
                frame_number = 0
                self._update(camera_id, state="online", detail="Watching for falling objects", source=source_label)
                try:
                    while not stop.is_set() and not self._stop.is_set():
                        ok, frame = capture.read()
                        if not ok:
                            break
                        frame_number += 1
                        if is_file:
                            if frame_number % step:
                                continue
                        elif time.monotonic() - last_process < interval:
                            continue
                        last_process = time.monotonic()
                        self._bump(camera_id, "frames")
                        for event in detector.feed(frame, frame_number):
                            if detector.allowed(event):
                                self._commit(event, camera, source_label)
                finally:
                    capture.release()
                if is_file:
                    self._update(camera_id, state="completed", detail="Reference video processed", source=source_label)
                    break
                self._update(camera_id, state="reconnecting", detail="Camera disconnected", source=source_label)
                if stop.wait(RECONNECT):
                    break
        except Exception as error:
            self._update(camera_id, state="error", detail=str(error))

    def _commit(self, event, camera, source_label):
        date_label, time_label = _now_labels()
        evidence = event.get("evidence", "")
        try:
            with db.SessionLocal() as session:
                numbers = []
                for row in session.query(db.Incident).all():
                    suffix = str(row.id).split("-")[-1]
                    if suffix.isdigit():
                        numbers.append(int(suffix))
                incident_id = f"INC-{max(numbers or [0]) + 1:03d}"
                area = f"Floor {event['floor']}, Window {event['window']}"
                session.add(db.Incident(
                    id=incident_id,
                    dateTime=f"{date_label} {time_label[:5]}",
                    type="Possible garbage throwing",
                    location=event["location"],
                    area=area,
                    priority="High",
                    assignedTo="Unassigned",
                    status="Open",
                ))
                alert = db.Alert(
                    kind="garbage",
                    title=f"Possible garbage throwing from {area}",
                    time=time_label,
                    severity="high",
                    details={
                        "location": event["location"],
                        "area": area,
                        "floor": event["floor"],
                        "window": event["window"],
                        "camera": event["camera"],
                        "incidentId": incident_id,
                        "evidence": f"/api/throwing/evidence/{evidence}" if evidence else "",
                    },
                )
                session.add(alert)
                session.flush()
                for zone in session.query(db.CleanlinessZone).all():
                    if zone.camera == event["camera"]:
                        zone.status = "Review Pending"
                        zone.openAlerts = (zone.openAlerts or 0) + 1
                        zone.lastCheck = f"{date_label} {time_label[:5]}"
                        zone.incidentId = incident_id
                dashboard = db.get_state(session, "dashboard", {})
                kpis = dashboard.setdefault("kpis", {})
                kpis["openIncidents"] = int(kpis.get("openIncidents", 0)) + 1
                kpis["garbageEvent"] = {
                    "time": time_label,
                    "location": area,
                    "source": event["camera"],
                }
                db.set_state(session, "dashboard", dashboard)
                summary = db.get_state(session, "incidentSummary", {})
                summary["open"] = int(summary.get("open", 0)) + 1
                summary["total"] = int(summary.get("total", 0)) + 1
                db.set_state(session, "incidentSummary", summary)
                cleanliness = db.get_state(session, "cleanlinessKpis", {})
                cleanliness["alerts"] = int(cleanliness.get("alerts", 0)) + 1
                db.set_state(session, "cleanlinessKpis", cleanliness)
                alert_payload = {
                    "type": "alert",
                    "id": alert.id,
                    "kind": "garbage",
                    "title": alert.title,
                    "time": time_label,
                    "severity": "high",
                    "details": alert.details,
                }
                session.commit()
        except Exception as error:
            self._update(event.get("cameraId"), detail=f"Could not record event: {error}")
            return
        camera_id = event.get("cameraId")
        self._bump(camera_id, "events")
        self._update(camera_id, lastEvent=f"{date_label} {time_label}", detail=f"{event['floor']} / {event['window']}")
        record = {
            **event,
            "date": date_label,
            "time": time_label,
            "evidenceUrl": f"/api/throwing/evidence/{evidence}" if evidence else "",
            "source": source_label,
        }
        with self._lock:
            self._recent.appendleft(record)
        events.publish(alert_payload)


worker = ThrowingMonitor()
