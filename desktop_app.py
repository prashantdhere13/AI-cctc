import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
HOST = "127.0.0.1"
PORT = int(os.environ.get("APP_PORT", "8000"))
URL = f"http://{HOST}:{PORT}"


def port_open(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) == 0


def wait_for_server(timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if port_open(HOST, PORT):
            return True
        time.sleep(0.25)
    return False


def start_server():
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    import uvicorn

    uvicorn.run("app.main:app", host=HOST, port=PORT, log_level="info")


def find_browser():
    candidates = [
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
    ]
    for path in candidates:
        if path and Path(path).exists():
            return path
    return None


def open_window():
    browser = find_browser()
    if browser:
        profile = ROOT / ".app-profile"
        profile.mkdir(exist_ok=True)
        return subprocess.Popen(
            [
                browser,
                f"--app={URL}",
                f"--user-data-dir={profile}",
                "--no-first-run",
                "--no-default-browser-check",
            ]
        )
    webbrowser.open(URL)
    return None


def main():
    if not port_open(HOST, PORT):
        server = threading.Thread(target=start_server, daemon=True, name="cctv-server")
        server.start()
        if not wait_for_server():
            print("Server failed to start. Check backend dependencies and logs.", file=sys.stderr)
            sys.exit(1)
    else:
        print(f"Using existing server at {URL}")

    window = open_window()
    print(f"AI-CCTV running at {URL}")
    try:
        if window is not None:
            window.wait()
        else:
            while True:
                time.sleep(1)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
