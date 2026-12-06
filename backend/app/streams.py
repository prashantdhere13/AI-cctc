import json
import os
import re
import socket
import threading
import time
from collections import defaultdict
from urllib.parse import quote, urlsplit, urlunsplit

import cv2
import numpy as np

DEFAULT_FPS = 12
FRAME_QUALITY = 80
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VIDEO_DIR = os.getenv("CAMERA_VIDEO_DIR", BASE_DIR)
VIDEO_MAX_WIDTH = int(os.getenv("CAMERA_VIDEO_MAX_WIDTH", "1280"))
VIDEO_FILES = {
    "199": "gate.mp4",
    "222": "frontend.mp4",
    "223": "garden.mp4",
    "224": "back.mp4",
    "225": "pool.mp4",
}
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;2000000")

_state_lock = threading.Lock()
_frames = defaultdict(int)
_viewers = defaultdict(int)
_modes = {}


def _slug(value):
    return re.sub(r"[^a-z0-9]+", "_", str(value).lower()).strip("_")


def _configured_url(camera):
    saved = str(camera.get("streamUrl") or "").strip()
    if saved:
        return saved, "camera.streamUrl"
    keys = (
        f"CAMERA_STREAM_{camera['id']}",
        f"CAMERA_STREAM_{_slug(camera['name'])}",
        f"CAMERA_STREAM_{_slug(camera['location'])}",
    )
    for key in keys:
        value = os.getenv(key, "").strip()
        if value:
            return value, key

    raw_map = os.getenv("CAMERA_STREAMS_JSON", "").strip()
    if raw_map:
        try:
            mapping = json.loads(raw_map)
        except (TypeError, ValueError):
            mapping = {}
        candidates = (
            str(camera["id"]),
            camera["name"],
            _slug(camera["name"]),
            camera["location"],
            _slug(camera["location"]),
        )
        for candidate in candidates:
            value = mapping.get(candidate)
            if value:
                return str(value), "CAMERA_STREAMS_JSON"
    return "", ""


def _video_fallback_enabled():
    return os.getenv("CAMERA_VIDEO_FALLBACK", "1").strip().lower() not in {"0", "false", "no", "off"}


def _video_path(camera):
    for key in (f"CAMERA_VIDEO_{camera['id']}", f"CAMERA_VIDEO_{_slug(camera.get('name'))}"):
        value = os.getenv(key, "").strip()
        if value and os.path.isfile(value):
            return value
    address = str(camera.get("address") or "").strip()
    filename = VIDEO_FILES.get(address.rsplit(".", 1)[-1], "")
    path = os.path.join(VIDEO_DIR, filename) if filename else ""
    return path if path and os.path.isfile(path) else ""


def _open_video_capture(camera):
    if not _video_fallback_enabled():
        return None
    path = _video_path(camera)
    if not path:
        return None
    capture = cv2.VideoCapture(path)
    if not capture.isOpened():
        capture.release()
        return None
    return capture


def _fit_frame(frame):
    if frame is None:
        return None
    width = frame.shape[1]
    if width > VIDEO_MAX_WIDTH:
        scale = VIDEO_MAX_WIDTH / width
        frame = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return frame


def _read_video(capture, camera):
    success, frame = capture.read()
    if success:
        return _fit_frame(frame), capture
    capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
    success, frame = capture.read()
    if success:
        return _fit_frame(frame), capture
    capture.release()
    capture = _open_video_capture(camera)
    if capture is None:
        return None, None
    success, frame = capture.read()
    return (_fit_frame(frame) if success else None), capture


def _redact(url):
    if not url:
        return ""
    try:
        parts = urlsplit(url)
        if parts.username:
            host = parts.hostname or ""
            if parts.port:
                host = f"{host}:{parts.port}"
            netloc = f"***:***@{host}"
            return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
    except ValueError:
        pass
    return re.sub(r"(//)[^/@]*@", r"\1***:***@", url)


def _url_reachable(url):
    if not url:
        return False
    if str(url).lower().startswith(("rtsp://", "rtsps://")):
        return rtsp_reachable(url)
    return True


def current_mode(camera_id):
    with _state_lock:
        return _modes.get(camera_id, "idle")


def stream_info(camera):
    url, source = _configured_url(camera)
    if url:
        kind = "rtsp" if url.lower().startswith("rtsp") else "http"
        return {
            "cameraId": camera["id"],
            "kind": kind,
            "configured": True,
            "source": source,
            "url": _redact(url),
            "fps": DEFAULT_FPS,
            "fallbackVideo": bool(_video_path(camera)),
            "reachable": _url_reachable(url),
            "mode": current_mode(camera["id"]),
        }
    host = str(camera.get("address") or "").strip()
    if host and "://" not in host:
        user = os.getenv("CAMERA_RTSP_USER", "")
        password = os.getenv("CAMERA_RTSP_PASSWORD", "")
        auth = f"{quote(user)}:{quote(password)}@" if user else ""
        port = os.getenv("CAMERA_RTSP_PORT", "554")
        path = os.getenv("CAMERA_RTSP_PATH", "/stream")
        url = f"rtsp://{auth}{host}:{port}{path}"
    elif host:
        url = host
    return {
        "cameraId": camera["id"],
        "kind": "demo" if not url else ("rtsp" if url.lower().startswith("rtsp") else "http"),
        "configured": False,
        "source": "CAMERA_RTSP_*" if url else "builtin-demo",
        "url": _redact(url),
        "fps": DEFAULT_FPS,
        "fallbackVideo": bool(_video_path(camera)),
        "reachable": _url_reachable(url),
        "mode": current_mode(camera["id"]),
    }


def rtsp_reachable(url):
    try:
        parts = urlsplit(url)
        host = parts.hostname
        port = parts.port or 554
        if not host:
            return False
        timeout = float(os.getenv("CAMERA_RTSP_PROBE_TIMEOUT", "0.4"))
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except (OSError, ValueError):
        return False


def _open_capture(info):
    if not info["configured"]:
        return None
    if info["url"].lower().startswith(("rtsp://", "rtsps://")) and not rtsp_reachable(info["url"]):
        return None
    capture = cv2.VideoCapture(info["url"], cv2.CAP_FFMPEG)
    if not capture.isOpened():
        capture.release()
        return None
    read_timeout = getattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC", None)
    if read_timeout is not None:
        capture.set(read_timeout, 5000)
    return capture


def _encode(frame):
    success, buffer = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), FRAME_QUALITY])
    if not success:
        return b""
    return buffer.tobytes()


def _demo_frame(camera, index):
    width, height = 640, 360
    frame = np.zeros((height, width, 3), dtype=np.uint8)
    frame[:] = (42, 26, 15)
    for x in range(0, width, 40):
        cv2.line(frame, (x, 250), (x + 80, height), (70, 45, 28), 1)
    for y in range(250, height, 30):
        cv2.line(frame, (0, y), (width, y), (70, 45, 28), 1)

    cv2.rectangle(frame, (0, 0), (width, 90), (95, 55, 25), -1)
    cv2.putText(frame, str(camera.get("name") or "Camera"), (18, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    cv2.putText(frame, "DEMO FEED - CONFIGURE CAMERA_STREAM_<ID>", (18, 68), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (180, 220, 255), 1)

    car_x = int((index * 5) % (width + 140)) - 140
    cv2.rectangle(frame, (car_x, 205), (car_x + 130, 265), (180, 150, 95), -1)
    cv2.rectangle(frame, (car_x + 30, 218), (car_x + 100, 244), (35, 35, 35), -1)
    cv2.circle(frame, (car_x + 32, 268), 18, (20, 20, 20), -1)
    cv2.circle(frame, (car_x + 100, 268), 18, (20, 20, 20), -1)
    cv2.rectangle(frame, (car_x + 18, 224), (car_x + 72, 238), (235, 235, 235), -1)
    cv2.putText(frame, "ANPR", (car_x + 24, 236), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (20, 40, 60), 1)

    stamp = time.strftime("%Y-%m-%d %H:%M:%S")
    cv2.putText(frame, stamp, (18, height - 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)
    return frame


def _set_mode(camera_id, mode):
    with _state_lock:
        _modes[camera_id] = mode


def _account_frame(camera_id):
    with _state_lock:
        _frames[camera_id] += 1


def stream_state():
    with _state_lock:
        return {
            str(camera_id): {
                "frames": count,
                "viewers": _viewers[camera_id],
                "mode": _modes.get(camera_id, "idle"),
            }
            for camera_id, count in _frames.items()
        }


def mjpeg_frames(camera, info, fps=DEFAULT_FPS):
    camera_id = camera["id"]
    capture = _open_capture(info)
    video = _open_video_capture(camera) if capture is None else None
    mode = "live" if capture is not None else ("video" if video is not None else "demo")
    _set_mode(camera_id, mode)
    with _state_lock:
        _viewers[camera_id] += 1

    index = 0
    try:
        while True:
            frame = None
            if capture is not None:
                success, frame = capture.read()
                if not success:
                    capture.release()
                    capture = None
                    video = _open_video_capture(camera)
                    mode = "video" if video is not None else "demo"
                    _set_mode(camera_id, mode)
            if frame is None and video is not None:
                frame, video = _read_video(video, camera)
                if video is None:
                    mode = "demo"
                    _set_mode(camera_id, mode)
            if frame is None:
                frame = _demo_frame(camera, index)
            encoded = _encode(frame)
            if not encoded:
                break
            chunk = (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n"
                b"Content-Length: " + str(len(encoded)).encode() + b"\r\n"
                b"\r\n" + encoded + b"\r\n"
            )
            index += 1
            _account_frame(camera_id)
            yield chunk
            time.sleep(max(1 / max(fps, 1), 0.02))
    finally:
        if capture is not None:
            capture.release()
        if video is not None:
            video.release()
        with _state_lock:
            _viewers[camera_id] = max(0, _viewers[camera_id] - 1)


def snapshot(camera, info):
    capture = _open_capture(info)
    frame = None
    if capture is not None:
        success, frame = capture.read()
        capture.release()
    if frame is None:
        video = _open_video_capture(camera)
        if video is not None:
            frame, video = _read_video(video, camera)
            if video is not None:
                video.release()
    if frame is None:
        frame = _demo_frame(camera, int(time.time()))
    return _encode(_fit_frame(frame))
