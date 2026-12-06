# AI-cctc

AI-assisted CCTV monitoring dashboard for gated communities. The project combines a FastAPI backend, a React/Vite frontend, RTSP camera streaming, number-plate recognition, vehicle-type detection, cleanliness/throwing detection, alerts, and incident reporting.

## Features

- Live camera wall with MJPEG streaming from RTSP cameras
- Automatic local MP4 loop fallback when a camera is unreachable (test mode)
- Gate ANPR: plate detection, OCR, resident lookup, entry/exit logging, unknown-vehicle alerts
- Vehicle type detection: Car, Truck, Bus, Bike, and Auto
- Cleanliness monitoring with garbage/throwing detection
- Configurable floor/window throwing calibration
- Dashboard KPIs, alerts, residents, vehicles, incidents, reports, and settings
- Role-based demo accounts for Admin, Security, and Housekeeping
- SQLite database by default, with optional external database URL

## Tech Stack

- Backend: FastAPI, SQLAlchemy, SQLite, OpenCV, Ultralytics YOLO11, EasyOCR
- Frontend: React 19, Vite 6
- Streaming: MJPEG over HTTP, RTSP source, local MP4 fallback

## Project Structure

```text
AI-cctc/
  backend/
    app/
      ai/               AI engine and inference routes
      anpr.py           Gate ANPR worker and vehicle-type integration
      streams.py        RTSP/MJPEG streaming and MP4 fallback
      throwing.py       Garbage-throwing detection worker
      main.py           FastAPI application and API routes
      db.py             SQLAlchemy models and database setup
      data.py           Demo seed data
    models/
      yolo11n.pt        YOLO11 model
    requirements.txt
    requirements-ai.txt
  frontend/
    src/
      components/
      pages/
    package.json
  README.md
```

## Requirements

- Python 3.11
- Node.js 18+ and npm
- Git
- Access to the camera LAN for real RTSP streams
- Optional: NVIDIA GPU for faster inference; CPU works

The default setup uses the bundled CPU PyTorch packages. First-time AI inference can take longer while EasyOCR downloads its models.

## Installation

### 1. Clone the repository

```powershell
git clone https://github.com/prashantdhere13/AI-cctc.git
cd AI-cctc
```

### 2. Set up the backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-ai.txt
```

For Linux/macOS:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-ai.txt
```

The `requirements-ai.txt` file installs CPU builds of PyTorch, Ultralytics YOLO11, EasyOCR, and OpenCV. For an NVIDIA GPU, replace the index URL with the matching CUDA wheel index from <https://pytorch.org/get-started/locally/>. If PyTorch installation still fails on your platform, install the matching PyTorch build from that page and then rerun the remaining requirements.

### 3. Set up the frontend

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

### 4. Configure cameras

Camera credentials are not committed to the repository. Configure them with environment variables before starting the backend:

```powershell
$env:CAMERA_RTSP_GATE="rtsp://USERNAME:PASSWORD@192.168.0.199:554"
$env:CAMERA_RTSP_FRONTEND="rtsp://USERNAME:PASSWORD@192.168.0.222:554"
$env:CAMERA_RTSP_GARDEN="rtsp://USERNAME:PASSWORD@192.168.0.223:554"
$env:CAMERA_RTSP_BACK="rtsp://USERNAME:PASSWORD@192.168.0.224:554"
$env:CAMERA_RTSP_POOL="rtsp://USERNAME:PASSWORD@192.168.0.225:554"
```

If a password contains `@`, URL-encode it as `%40`.

You can also update camera stream URLs from the Settings page after the app is running.

### 5. Run the backend

From `backend/` with the virtual environment active:

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API: <http://127.0.0.1:8000>
- API docs: <http://127.0.0.1:8000/docs>

### 6. Open the app

Open <http://localhost:5173>.

Demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Society Manager | `admin@sheetaldharmaraj.com` | `admin123` |
| Security Team | `security@sheetaldharmaraj.com` | `security123` |
| Cleanliness Team | `housekeeping@sheetaldharmaraj.com` | `clean123` |

Change the demo accounts and set `AUTH_SECRET` before using the app in production.

## Environment Variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `CAMERA_RTSP_GATE` | Gate ANPR RTSP URL | empty |
| `CAMERA_RTSP_FRONTEND` | Front-area RTSP URL | empty |
| `CAMERA_RTSP_GARDEN` | Garden RTSP URL | empty |
| `CAMERA_RTSP_BACK` | Rear-area RTSP URL | empty |
| `CAMERA_RTSP_POOL` | Pool RTSP URL | empty |
| `CAMERA_VIDEO_FALLBACK` | Enable local MP4 fallback (`1`) or disable (`0`) | `1` |
| `CAMERA_VIDEO_DIR` | Directory containing fallback MP4 files | project root |
| `CAMERA_VIDEO_MAX_WIDTH` | Resize width for fallback video frames | `1280` |
| `CAMERA_RTSP_PROBE_TIMEOUT` | RTSP reachability probe timeout in seconds | `0.4` |
| `CAMERA_STREAMS_JSON` | JSON map of camera IDs/names to stream URLs | empty |
| `ANPR_ENABLED` | Enable gate ANPR worker | `1` |
| `ANPR_SOURCE` | Override ANPR source with a file or RTSP URL | camera config |
| `ANPR_INTERVAL` | Seconds between ANPR processed frames | `1.5` |
| `ANPR_VEHICLE_CONF` | Minimum YOLO confidence for vehicle detection | `0.3` |
| `THROWING_ENABLED` | Enable cleanliness/throwing worker | `1` |
| `THROWING_REFERENCE` | Use local reference MP4s for throwing scans | `0` |
| `THROWING_EVIDENCE_DIR` | Directory for evidence JPEGs | `backend/evidence` |
| `AUTH_SECRET` | Signing secret for access tokens | generated |
| `AUTH_COOKIE_SECURE` | Set secure auth cookies behind HTTPS | `false` |
| `DATABASE_URL` | SQLAlchemy database URL | `backend/smart_society.db` |

## Local MP4 Fallback

The video player prefers RTSP. If the RTSP port is unreachable, it can play a local MP4 loop for testing.

Place fallback videos at the project root with these names:

```text
gate.mp4
frontend.mp4
garden.mp4
back.mp4
pool.mp4
```

Or set a per-camera override:

```powershell
$env:CAMERA_VIDEO_1="D:\footage\gate.mp4"
```

For a live deployment that must use RTSP only:

```powershell
$env:CAMERA_VIDEO_FALLBACK="0"
```

## Vehicle and ANPR Notes

- Plate detection uses a custom plate model if `backend/models/plate_model.pt` exists; otherwise, OpenCV's Haar cascade is used.
- OCR uses EasyOCR.
- Vehicle types are detected with YOLO11n: `car` -> Car, `truck` -> Truck, `bus` -> Bus, `motorcycle`/`bicycle` -> Bike.
- Auto-rickshaw support maps model labels containing `auto`, `rickshaw`, `three-wheeler`, or `tuk` to Auto. The generic COCO YOLO11n model does not have a dedicated auto-rickshaw class, so a custom model is recommended for higher Auto accuracy.
- Gate entry/exit records require a readable plate. Vehicle type is attached to the plate record and shown on the Live gate tile.
- Unknown plates create a high-severity gate alert.

## Useful Checks

Backend syntax check:

```powershell
cd backend
python -m py_compile app/main.py app/anpr.py app/streams.py app/throwing.py app/ai/engine.py
```

Frontend production build:

```powershell
cd frontend
npm run build
```

Camera stream info:

```text
GET http://127.0.0.1:8000/api/cameras/1/stream-info
```

ANPR status:

```text
GET http://127.0.0.1:8000/api/anpr/status
```

## Troubleshooting

- **Camera tile shows `OFFLINE STREAM`**: RTSP is unreachable from the backend machine, so the local MP4 fallback is playing. Check the camera LAN, RTSP URL, username, password, and port `554`.
- **ANPR stays offline**: the gate camera is not reachable. Test the RTSP URL with VLC or `ffplay` first.
- **OCR is slow on first run**: EasyOCR downloads model files on first use.
- **Port 8000 is already in use**: stop the old backend process or run with another port and update the frontend proxy.
- **No plate is logged**: the gate video must contain a readable number plate. The gate reference MP4 is a screen recording and is not suitable for ANPR validation.

## Security

Do not commit RTSP credentials, `.env` files, databases, recorded camera footage, or generated evidence. They are excluded by `.gitignore`. Rotate any camera password that has been shared publicly.
