AI-CCTV Desktop (Windows)
=========================

This launches the FastAPI backend and opens the app in Edge/Chrome "app" mode (no browser tabs).
It uses the built frontend from `frontend/dist` and the local SQLite DB in `backend/`.

1) Install (first time)
- Python 3.11
- Node.js 18+ (only needed to build frontend)

Backend deps:
  cd backend
  python -m venv .venv
  .\.venv\Scripts\Activate.ps1
  pip install -r requirements.txt
  pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-ai.txt

Frontend build:
  cd frontend
  npm install
  npm run build

2) Run desktop app
- Double-click `Start-AI-CCTV.cmd`
  (or run `powershell -ExecutionPolicy Bypass -File .\start-app.ps1`)

The launcher:
- starts the backend on http://127.0.0.1:8000 (or reuses it if already running)
- opens the UI as a desktop window via Edge/Chrome --app
- keeps the server running while the window is open

3) Optional
- Set camera RTSP URLs before launch (see README.md)
- To use a different port: set APP_PORT env var
- Data is stored in `backend/smart_society.db`; evidence in `backend/evidence/`
