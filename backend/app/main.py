import asyncio
import os
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app import analytics, anpr, auth, data, db, events, notifications, streams, throwing
from app.ai.router import router as ai_router
from app.schemas import CameraCreate, CameraUpdate, DetectionZoneUpdate, IncidentUpdate, LoginRequest, LoginResponse, NotificationRecipientsUpdate, NotificationTestSend, ReportScheduleUpdate, ResidentCreate, ResidentImport, ResidentUpdate, SettingsUpdate, SmtpConfigUpdate, SmtpTestRequest, SourceRequest, ThrowingCalibrationUpdate, UserCreate, UserUpdate, VehicleUpdate


@asynccontextmanager
async def lifespan(application: FastAPI):
    db.init_db()
    events.bind_loop(asyncio.get_running_loop())
    throwing.worker.start()

    def start_anpr():
        if threading.Event().wait(5):
            return
        try:
            anpr.worker.start()
        except Exception:
            pass

    threading.Thread(target=start_anpr, name="anpr-startup", daemon=True).start()
    try:
        yield
    finally:
        throwing.worker.stop()
        anpr.worker.stop()


app = FastAPI(title="Sheetal Dharmaraj API", version="1.0.0", lifespan=lifespan)

PUBLIC_API_PATHS = {"/api/auth/login", "/api/auth/logout", "/api/health"}
ADMIN_ROLES = {"Society Manager", "Admin"}
NOTIFICATION_KINDS = {"All alerts", "Security", "Cleanliness", "System"}


def database_user_records(email=None):
    try:
        with db.SessionLocal() as session:
            query = session.query(db.AppUser).filter(db.AppUser.active == 1)
            if email:
                query = query.filter(db.AppUser.email == email)
            return [
                {
                    "email": row.email,
                    "name": row.name,
                    "role": row.role,
                    "salt": row.salt,
                    "passwordHash": row.passwordHash,
                }
                for row in query.all()
            ]
    except Exception:
        return []


def deleted_user_records():
    try:
        with db.SessionLocal() as session:
            return db.get_state(session, "deletedUsers", [])
    except Exception:
        return []


auth.set_user_provider(database_user_records)
auth.set_deleted_provider(deleted_user_records)


def request_user(request: Request, authorization: str | None = Header(default=None)):
    return auth.user_from_header(authorization) or auth.decode_token(request.cookies.get(auth.COOKIE_NAME))


def require_admin(request: Request, authorization: str | None = Header(default=None)):
    user = request_user(request, authorization)
    if user is None or user.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


def validate_email(value: str):
    email = str(value or "").strip().lower()
    if email.count("@") != 1 or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email address")
    return email


def validate_whatsapp(value: str):
    number = str(value or "").strip()
    digits = "".join(character for character in number if character.isdigit())
    if number and (len(digits) < 7 or len(digits) > 15 or any(character not in "0123456789+ -()" for character in number)):
        raise HTTPException(status_code=400, detail="Enter a valid WhatsApp number")
    return number


def phone_digits(value):
    return "".join(character for character in str(value or "") if character.isdigit())


def update_smtp_config(session, changes):
    current = {**data.SMTP_CONFIG, **(db.get_state(session, "smtpConfig", {}) or {})}
    if "enabled" in changes:
        current["enabled"] = bool(changes["enabled"])
    if "host" in changes:
        host = str(changes["host"] or "").strip()
        if "://" in host or " " in host:
            raise HTTPException(status_code=400, detail="Enter a valid SMTP host (without protocol)")
        current["host"] = host
    if "port" in changes:
        port = changes["port"]
        if port is not None:
            if not 1 <= int(port) <= 65535:
                raise HTTPException(status_code=400, detail="SMTP port must be between 1 and 65535")
            current["port"] = int(port)
    if "username" in changes:
        current["username"] = str(changes["username"] or "").strip()
    if "password" in changes and changes["password"]:
        current["password"] = str(changes["password"])
    if "security" in changes:
        security = str(changes["security"] or "starttls").strip().lower()
        if security not in {"starttls", "ssl", "none"}:
            raise HTTPException(status_code=400, detail="Invalid SMTP security mode")
        current["security"] = security
    if "fromAddress" in changes:
        value = str(changes["fromAddress"] or "").strip()
        current["fromAddress"] = validate_email(value) if value else ""
    if "timeout" in changes:
        timeout = changes["timeout"]
        if timeout is not None:
            if not 1 <= int(timeout) <= 120:
                raise HTTPException(status_code=400, detail="SMTP timeout must be between 1 and 120 seconds")
            current["timeout"] = int(timeout)
    db.set_state(session, "smtpConfig", current)
    return current


def normalize_recipients(items, channel):
    result = []
    seen = set()
    for item in items:
        raw_value = item.get("value") or ""
        value = validate_email(raw_value) if channel == "emails" else validate_whatsapp(raw_value)
        if not value:
            raise HTTPException(status_code=400, detail="Recipient value is required")
        if value in seen:
            raise HTTPException(status_code=400, detail="Duplicate recipients are not allowed")
        seen.add(value)
        kind = str(item.get("kind") or "All alerts").strip()
        if kind not in NOTIFICATION_KINDS:
            raise HTTPException(status_code=400, detail="Invalid notification type")
        label = str(item.get("label") or "").strip() or "Recipient"
        result.append({
            "id": str(item.get("id") or uuid4().hex),
            "label": label,
            "value": value,
            "kind": kind,
            "enabled": bool(item.get("enabled", True)),
        })
    return result


@app.middleware("http")
async def require_auth(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and path not in PUBLIC_API_PATHS:
        token = auth.token_from_header(request.headers.get("Authorization")) or request.cookies.get(auth.COOKIE_NAME)
        if auth.decode_token(token) is None:
            return JSONResponse(status_code=401, content={"detail": "Authentication required"})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()


@app.get("/")
def root():
    return {"status": "ok", "message": "Sheetal Dharmaraj API is running"}


@router.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest):
    user = auth.authenticate(payload.email, payload.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token, expires_in = auth.create_token(user)
    response = JSONResponse(content={
        "accessToken": token,
        "tokenType": "Bearer",
        "expiresIn": expires_in,
        "user": user,
    })
    response.set_cookie(
        key=auth.COOKIE_NAME,
        value=token,
        max_age=expires_in,
        httponly=True,
        samesite="lax",
        secure=auth.COOKIE_SECURE,
        path="/",
    )
    return response


@router.post("/auth/logout")
def logout():
    response = JSONResponse(content={"status": "ok"})
    response.delete_cookie(key=auth.COOKIE_NAME, path="/")
    return response


@router.get("/auth/me")
def current_user(request: Request, authorization: str | None = Header(default=None)):
    user = auth.user_from_header(authorization) or auth.decode_token(request.cookies.get(auth.COOKIE_NAME))
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user


@router.get("/users")
def users(request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    with db.SessionLocal() as session:
        deleted = set(db.get_state(session, "deletedUsers", []))
        created = [
            {
                "email": row.email,
                "name": row.name,
                "role": row.role,
                "active": bool(row.active),
                "createdAt": row.createdAt,
                "source": "created",
            }
            for row in session.query(db.AppUser).all()
        ]
    created_emails = {user["email"] for user in created}
    defaults = [
        {"email": user["email"], "name": user["name"], "role": user["role"], "active": True, "source": "default"}
        for user in auth.USERS
        if user["email"] not in created_emails and user["email"] not in deleted
    ]
    return defaults + created


@router.post("/users")
def create_user(payload: UserCreate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    values = payload.model_dump()
    email = validate_email(values.get("email"))
    name = str(values.get("name") or "").strip()
    role = str(values.get("role") or "").strip()
    password = str(values.get("password") or "")
    if not name or not role:
        raise HTTPException(status_code=400, detail="Name and role are required")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    record = auth.make_user_record(email, name, role, password)
    with db.SessionLocal() as session:
        deleted = db.get_state(session, "deletedUsers", [])
        if email in deleted:
            db.set_state(session, "deletedUsers", [item for item in deleted if item != email])
        elif any(user["email"] == email for user in auth.USERS) or database_user_records(email):
            raise HTTPException(status_code=400, detail="A user with this email already exists")
        user = db.AppUser(
            email=email,
            name=name,
            role=role,
            salt=record["salt"],
            passwordHash=record["passwordHash"],
            active=1,
            createdAt=datetime.now(timezone.utc).isoformat(),
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        return {
            "email": user.email,
            "name": user.name,
            "role": user.role,
            "active": bool(user.active),
            "createdAt": user.createdAt,
            "source": "created",
        }


@router.patch("/users/{email}")
def patch_user(email: str, payload: UserUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    normalized = validate_email(email)
    changes = payload.model_dump(exclude_none=True)
    password = str(changes.pop("password", "") or "")
    if password and len(password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    with db.SessionLocal() as session:
        user = session.get(db.AppUser, normalized)
        if user is None:
            base = next((item for item in auth.USERS if item["email"] == normalized), None)
            if base is None:
                raise HTTPException(status_code=404, detail="User not found")
            name = str(changes.get("name") or base["name"]).strip()
            role = str(changes.get("role") or base["role"]).strip()
            if not name or not role:
                raise HTTPException(status_code=400, detail="Name and role are required")
            salt = auth.new_salt() if password else base["salt"]
            password_hash = auth.hash_password(password, salt) if password else base["passwordHash"]
            user = db.AppUser(
                email=normalized,
                name=name,
                role=role,
                salt=salt,
                passwordHash=password_hash,
                active=int(bool(changes.get("active", True))),
                createdAt=datetime.now(timezone.utc).isoformat(),
            )
            session.add(user)
        else:
            if "name" in changes:
                name = str(changes["name"]).strip()
                if not name:
                    raise HTTPException(status_code=400, detail="Name is required")
                user.name = name
            if "role" in changes:
                role = str(changes["role"]).strip()
                if not role:
                    raise HTTPException(status_code=400, detail="Role is required")
                user.role = role
            if "active" in changes:
                user.active = int(bool(changes["active"]))
            if password:
                user.salt = auth.new_salt()
                user.passwordHash = auth.hash_password(password, user.salt)
        session.commit()
        session.refresh(user)
        return {
            "email": user.email,
            "name": user.name,
            "role": user.role,
            "active": bool(user.active),
            "createdAt": user.createdAt,
            "source": "created",
        }


@router.delete("/users/{email}")
def delete_user(email: str, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    normalized = validate_email(email)
    current = request_user(request, authorization)
    if current and current.get("email") == normalized:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    with db.SessionLocal() as session:
        user = session.get(db.AppUser, normalized)
        if user is not None:
            session.delete(user)
        elif any(item["email"] == normalized for item in auth.USERS):
            deleted = db.get_state(session, "deletedUsers", [])
            if normalized not in deleted:
                db.set_state(session, "deletedUsers", deleted + [normalized])
        else:
            raise HTTPException(status_code=404, detail="User not found")
        session.commit()
    return {"deleted": normalized}


@router.get("/health")
def health():
    return {"status": "ok", "service": "smart-society-api", "version": "1.0.0", "database": db.DATABASE_URL}


@router.get("/dashboard")
def dashboard():
    with db.SessionLocal() as session:
        payload = db.get_state(session, "dashboard", {})
        vehicles = session.query(db.Vehicle).order_by(db.Vehicle.id.desc()).limit(6).all()
        payload["recentActivity"] = [
            {
                "id": vehicle.id,
                "dateTime": f"27 Apr {(vehicle.exitTime or vehicle.entryTime)[:5]}",
                "plate": vehicle.plate,
                "direction": "Exit" if vehicle.exitTime else "Entry",
                "type": vehicle.category,
                "status": vehicle.status,
            }
            for vehicle in vehicles
        ]
        return payload


@router.get("/cameras")
def cameras():
    with db.SessionLocal() as session:
        return [db.as_dict(row) for row in session.query(db.Camera).all()]


def find_camera(camera_id: int):
    with db.SessionLocal() as session:
        camera = session.get(db.Camera, camera_id)
        return db.as_dict(camera) if camera is not None else None


def normalize_stream_url(value: str | None):
    stream_url = str(value or "").strip()
    if stream_url and not stream_url.lower().startswith(("rtsp://", "rtsps://", "http://", "https://")):
        raise HTTPException(status_code=400, detail="Stream URL must use rtsp, rtsps, http or https")
    return stream_url or None


def detection_zone_state_key(camera_id: int):
    return f"detectionZone:{camera_id}"


def normalize_detection_zone(zone):
    if not isinstance(zone, dict):
        return {"enabled": False, "points": []}
    points = []
    for point in zone.get("points") or []:
        if not isinstance(point, dict):
            continue
        try:
            x = float(point["x"])
            y = float(point["y"])
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= x <= 1 and 0 <= y <= 1:
            points.append({"x": round(x, 4), "y": round(y, 4)})
    return {"enabled": bool(zone.get("enabled")) and len(points) >= 3, "points": points}


@router.post("/cameras")
def create_camera(payload: CameraCreate):
    values = payload.model_dump()
    for key in ("name", "location", "type", "address"):
        if not str(values.get(key) or "").strip():
            raise HTTPException(status_code=400, detail=f"{key} is required")
    if values.get("status") not in {"Online", "Offline", "Maintenance"}:
        raise HTTPException(status_code=400, detail="Status must be Online, Offline or Maintenance")
    for key in ("name", "location", "type", "address", "connection", "status"):
        values[key] = str(values[key]).strip()
    values["streamUrl"] = normalize_stream_url(values.get("streamUrl"))
    with db.SessionLocal() as session:
        camera = db.Camera(**values)
        session.add(camera)
        session.commit()
        session.refresh(camera)
        return db.as_dict(camera)


@router.patch("/cameras/{camera_id}")
def patch_camera(camera_id: int, payload: CameraUpdate):
    with db.SessionLocal() as session:
        camera = session.get(db.Camera, camera_id)
        if camera is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        changes = payload.model_dump(exclude_none=True)
        for key in ("name", "location", "type", "address"):
            if key in changes:
                value = str(changes[key] or "").strip()
                if not value:
                    raise HTTPException(status_code=400, detail=f"{key} is required")
                setattr(camera, key, value)
        if "status" in changes:
            status = str(changes["status"]).strip()
            if status not in {"Online", "Offline", "Maintenance"}:
                raise HTTPException(status_code=400, detail="Status must be Online, Offline or Maintenance")
            camera.status = status
        if "connection" in changes:
            camera.connection = str(changes["connection"] or "").strip()
        if "streamUrl" in changes:
            camera.streamUrl = normalize_stream_url(changes["streamUrl"])
        session.commit()
        session.refresh(camera)
        return db.as_dict(camera)


@router.delete("/cameras/{camera_id}")
def delete_camera(camera_id: int):
    with db.SessionLocal() as session:
        camera = session.get(db.Camera, camera_id)
        if camera is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        session.delete(camera)
        session.commit()
    return {"deleted": camera_id}


@router.get("/cameras/{camera_id}/detection-zone")
def get_detection_zone(camera_id: int):
    if find_camera(camera_id) is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    with db.SessionLocal() as session:
        zone = db.get_state(session, detection_zone_state_key(camera_id), {"enabled": False, "points": []})
    return normalize_detection_zone(zone)


@router.put("/cameras/{camera_id}/detection-zone")
def put_detection_zone(camera_id: int, payload: DetectionZoneUpdate):
    if find_camera(camera_id) is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    zone = normalize_detection_zone(payload.model_dump())
    if zone["enabled"] and len(zone["points"]) < 3:
        raise HTTPException(status_code=400, detail="Select at least 3 points to enable the detection zone")
    with db.SessionLocal() as session:
        db.set_state(session, detection_zone_state_key(camera_id), zone)
        session.commit()
    return zone


@router.get("/cameras/{camera_id}/stream-info")
def camera_stream_info(camera_id: int):
    camera = find_camera(camera_id)
    if camera is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    return streams.stream_info(camera)


@router.get("/cameras/{camera_id}/stream")
def camera_stream(camera_id: int, fps: int = Query(streams.DEFAULT_FPS, ge=1, le=30)):
    camera = find_camera(camera_id)
    if camera is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    info = streams.stream_info(camera)
    return StreamingResponse(
        streams.mjpeg_frames(camera, info, fps),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.get("/cameras/{camera_id}/snapshot")
def camera_snapshot(camera_id: int):
    camera = find_camera(camera_id)
    if camera is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    return Response(content=streams.snapshot(camera, streams.stream_info(camera)), media_type="image/jpeg")


@router.get("/anpr/status")
def anpr_status():
    return anpr.worker.status()


@router.post("/anpr/scan")
def anpr_scan(payload: SourceRequest):
    try:
        return anpr.scan_source(payload.source, max(1, min(payload.maxFrames, 120)))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/throwing/status")
def throwing_status():
    return throwing.worker.status()


@router.post("/throwing/scan")
def throwing_scan(payload: SourceRequest):
    try:
        return throwing.scan_source(payload.source, max_frames=max(1, min(payload.maxFrames, 300)))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/throwing/calibration/{camera_id}")
def throwing_calibration(camera_id: int):
    if find_camera(camera_id) is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    return throwing.load_geometry(camera_id)


@router.put("/throwing/calibration/{camera_id}")
def put_throwing_calibration(camera_id: int, payload: ThrowingCalibrationUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    if find_camera(camera_id) is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    try:
        geometry = throwing.normalize_calibration(payload.model_dump(exclude_none=True), throwing.load_geometry(camera_id))
    except (TypeError, ValueError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    with db.SessionLocal() as session:
        db.set_state(session, throwing.geometry_key(camera_id), geometry)
        session.commit()
    return geometry


@router.get("/throwing/evidence/{filename}")
def throwing_evidence(filename: str):
    name = Path(filename).name
    path = throwing.EVIDENCE_DIR / name
    if not name.endswith(".jpg") or not path.is_file():
        raise HTTPException(status_code=404, detail="Evidence image not found")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.get("/analytics/live")
def live_analytics():
    return analytics.build_live_analytics()


@router.get("/alerts")
def alerts():
    with db.SessionLocal() as session:
        return [db.as_dict(row) for row in session.query(db.Alert).all()]


@router.get("/vehicles")
def vehicles(search: str = Query(""), category: str = Query("All")):
    with db.SessionLocal() as session:
        result = [{**db.as_dict(row), "verified": bool(row.verified)} for row in session.query(db.Vehicle).all()]
    if category != "All":
        result = [item for item in result if item["category"] == category]
    query = (search or "").lower()
    if query:
        result = [
            item for item in result
            if query in item["plate"].lower() or query in item["person"].lower()
        ]
    return result


@router.patch("/vehicles/{vehicle_id}")
def patch_vehicle(vehicle_id: int, payload: VehicleUpdate):
    with db.SessionLocal() as session:
        vehicle = session.get(db.Vehicle, vehicle_id)
        if vehicle is None:
            raise HTTPException(status_code=404, detail="Vehicle record not found")
        changes = payload.model_dump(exclude_none=True)
        if "category" in changes:
            category = str(changes["category"] or "").strip()
            if category not in {"Resident", "Visitor", "Unknown"}:
                raise HTTPException(status_code=400, detail="Category must be Resident, Visitor or Unknown")
            vehicle.category = category
        if "person" in changes:
            vehicle.person = str(changes["person"] or "").strip() or "—"
        if "verified" in changes:
            vehicle.verified = int(bool(changes["verified"]))
        session.commit()
        session.refresh(vehicle)
        return {**db.as_dict(vehicle), "verified": bool(vehicle.verified)}


@router.get("/incidents/summary")
def incident_summary():
    with db.SessionLocal() as session:
        return db.get_state(session, "incidentSummary", {})


@router.get("/incidents")
def incidents():
    with db.SessionLocal() as session:
        return [db.as_dict(row) for row in session.query(db.Incident).order_by(db.Incident.id.desc()).all()]


@router.patch("/incidents/{incident_id}")
def patch_incident(incident_id: str, payload: IncidentUpdate):
    with db.SessionLocal() as session:
        incident = session.get(db.Incident, incident_id)
        if incident is None:
            raise HTTPException(status_code=404, detail="Incident not found")
        for key, value in payload.model_dump(exclude_none=True).items():
            setattr(incident, key, value)
        session.commit()
        session.refresh(incident)
        return db.as_dict(incident)


@router.get("/cleanliness")
def cleanliness():
    with db.SessionLocal() as session:
        zones = [
            {key: value for key, value in db.as_dict(row).items() if key != "id"}
            for row in session.query(db.CleanlinessZone).all()
        ]
        return {"kpis": db.get_state(session, "cleanlinessKpis", {}), "zones": zones}


@router.get("/reports")
def reports():
    with db.SessionLocal() as session:
        state = db.get_state(session, "reports", {})
        schedule = db.report_schedule(session)
        return {
            **state,
            "reportSchedule": {key: value for key, value in schedule.items() if key != "display"},
            "scheduledReports": [schedule["display"]],
        }


@router.get("/reports/schedule")
def get_report_schedule():
    with db.SessionLocal() as session:
        return db.report_schedule(session)


@router.patch("/reports/schedule")
def patch_report_schedule(payload: ReportScheduleUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    changes = payload.model_dump(exclude_none=True)
    if "frequency" in changes:
        changes["frequency"] = str(changes["frequency"]).strip().title()
        if changes["frequency"] not in {"Daily", "Weekly", "Monthly"}:
            raise HTTPException(status_code=400, detail="Frequency must be Daily, Weekly or Monthly")
    if "day" in changes:
        changes["day"] = str(changes["day"]).strip().title()
        if changes["day"] not in {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"}:
            raise HTTPException(status_code=400, detail="Invalid day of week")
    if "time" in changes:
        value = str(changes["time"]).strip()
        try:
            changes["time"] = datetime.strptime(value, "%H:%M").strftime("%H:%M")
        except ValueError as error:
            raise HTTPException(status_code=400, detail="Time must use HH:MM format") from error
    for key in ("name", "audience"):
        if key in changes:
            value = str(changes[key] or "").strip()
            if not value or len(value) > 120:
                raise HTTPException(status_code=400, detail=f"{key} must be between 1 and 120 characters")
            changes[key] = value
    with db.SessionLocal() as session:
        current = db.report_schedule(session)
        for key in ("enabled", "name", "frequency", "day", "time", "audience"):
            if key in changes:
                current[key] = changes[key]
        if "sections" in changes:
            sections = dict(current.get("sections") or {})
            for key, value in changes["sections"].items():
                if key in data.REPORT_SECTION_LABELS:
                    sections[key] = bool(value)
            current["sections"] = sections
        stored = {key: value for key, value in current.items() if key != "display"}
        db.set_state(session, "reportSchedule", stored)
        session.commit()
        return db.report_schedule(session)


@router.get("/residents/summary")
def resident_summary():
    with db.SessionLocal() as session:
        return db.get_state(session, "residentSummary", {})


@router.get("/residents")
def residents():
    with db.SessionLocal() as session:
        return [db.as_dict(row) for row in session.query(db.Resident).all()]


def normalize_resident_values(values):
    for key in ("name", "tower", "flat"):
        value = str(values.get(key) or "").strip()
        if not value:
            raise HTTPException(status_code=400, detail=f"{key} is required")
        values[key] = value
    status = str(values.get("status") or "Active").strip()
    if status not in {"Active", "Inactive"}:
        raise HTTPException(status_code=400, detail="Status must be Active or Inactive")
    values["status"] = status
    for key in ("display", "plate", "parking", "role", "phone", "email", "memberSince"):
        values[key] = str(values.get(key) or "").strip()
    if not values["display"]:
        values["display"] = f"{values['tower']} - {values['flat']}"
    values["vehicles"] = values.get("vehicles") or []
    values["parkingSlots"] = values.get("parkingSlots") or []
    values["permissions"] = values.get("permissions") or {}
    return values


@router.post("/residents")
def create_resident(payload: ResidentCreate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    values = normalize_resident_values(payload.model_dump())
    with db.SessionLocal() as session:
        resident_id = str(values.pop("id") or "").strip()
        if not resident_id:
            numbers = []
            for row in session.query(db.Resident).all():
                suffix = str(row.id).split("-")[-1]
                if suffix.isdigit():
                    numbers.append(int(suffix))
            resident_id = f"RES-{max(numbers or [0]) + 1:03d}"
        if session.get(db.Resident, resident_id) is not None:
            raise HTTPException(status_code=400, detail="A resident with this ID already exists")
        values["id"] = resident_id
        resident = db.Resident(**values)
        session.add(resident)
        session.commit()
        session.refresh(resident)
        return db.as_dict(resident)


@router.patch("/residents/{resident_id}")
def patch_resident(resident_id: str, payload: ResidentUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    with db.SessionLocal() as session:
        resident = session.get(db.Resident, resident_id)
        if resident is None:
            raise HTTPException(status_code=404, detail="Resident not found")
        merged = db.as_dict(resident)
        merged.update(payload.model_dump(exclude_none=True))
        normalized = normalize_resident_values(merged)
        for key in ("name", "tower", "flat", "display", "plate", "parking", "status", "role", "phone", "email", "memberSince", "vehicles", "parkingSlots", "permissions"):
            setattr(resident, key, normalized[key])
        session.commit()
        session.refresh(resident)
        return db.as_dict(resident)


@router.post("/residents/import")
def import_residents(payload: ResidentImport, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    created = 0
    updated = 0
    with db.SessionLocal() as session:
        for item in payload.residents:
            values = normalize_resident_values(item.model_dump())
            resident_id = str(values.pop("id") or "").strip()
            if not resident_id:
                numbers = []
                for row in session.query(db.Resident).all():
                    suffix = str(row.id).split("-")[-1]
                    if suffix.isdigit():
                        numbers.append(int(suffix))
                resident_id = f"RES-{max(numbers or [0]) + 1:03d}"
            resident = session.get(db.Resident, resident_id)
            if resident is None:
                values["id"] = resident_id
                session.add(db.Resident(**values))
                created += 1
            else:
                for key in ("name", "tower", "flat", "display", "plate", "parking", "status", "role", "phone", "email", "memberSince", "vehicles", "parkingSlots", "permissions"):
                    setattr(resident, key, values[key])
                updated += 1
        session.commit()
    return {"created": created, "updated": updated, "total": created + updated}


@router.get("/settings")
def settings():
    with db.SessionLocal() as session:
        return db.read_settings(session)


@router.patch("/settings")
def patch_settings(payload: SettingsUpdate, request: Request, authorization: str | None = Header(default=None)):
    with db.SessionLocal() as session:
        changes = payload.model_dump(exclude_none=True)
        if changes.get("rules") or changes.get("notifications") or "notificationContacts" in changes or "smtpConfig" in changes:
            require_admin(request, authorization)
        if "smtpConfig" in changes:
            update_smtp_config(session, changes["smtpConfig"])
        contacts = changes.get("notificationContacts")
        if contacts is not None:
            current = db.get_state(session, "notificationContacts", data.NOTIFICATION_CONTACTS)
            if "email" in contacts:
                current["email"] = validate_email(contacts["email"]) if contacts["email"] else ""
            if "whatsapp" in contacts:
                current["whatsapp"] = validate_whatsapp(contacts["whatsapp"])
            for key in ("emailEnabled", "whatsappEnabled"):
                if key in contacts:
                    current[key] = bool(contacts[key])
            db.set_state(session, "notificationContacts", current)
        for change in changes.get("rules") or []:
            rule = session.get(db.SettingRule, change["id"])
            if rule is not None:
                rule.enabled = int(change["enabled"])
        for change in changes.get("notifications") or []:
            notification = session.get(db.SettingNotification, change["id"])
            if notification is not None:
                notification.enabled = int(change["enabled"])
        privacy_changes = changes.get("privacy") or {}
        retention = changes.get("retention")
        if privacy_changes or retention is not None:
            privacy = db.get_state(session, "settingsPrivacy", {})
            for key, value in privacy_changes.items():
                if key in privacy:
                    privacy[key] = value
            if retention is not None:
                privacy["retention"] = retention
            db.set_state(session, "settingsPrivacy", privacy)
        session.commit()
        return db.read_settings(session)


@router.put("/settings/notification-recipients")
def put_notification_recipients(payload: NotificationRecipientsUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    changes = payload.model_dump()
    recipients = {
        "emails": normalize_recipients(changes.get("emails") or [], "emails"),
        "whatsapp": normalize_recipients(changes.get("whatsapp") or [], "whatsapp"),
    }
    with db.SessionLocal() as session:
        db.set_state(session, "notificationRecipients", recipients)
        session.commit()
        return db.read_settings(session)


@router.patch("/settings/smtp")
def patch_smtp(payload: SmtpConfigUpdate, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    with db.SessionLocal() as session:
        update_smtp_config(session, payload.model_dump(exclude_none=True))
        session.commit()
        return db.read_settings(session)["smtpConfig"]


@router.post("/settings/smtp/test")
def test_smtp(payload: SmtpTestRequest, request: Request, authorization: str | None = Header(default=None)):
    require_admin(request, authorization)
    config = notifications.smtp_config()
    if not notifications.email_configured(config):
        raise HTTPException(status_code=400, detail="Save the SMTP host, username and password before testing")
    with db.SessionLocal() as session:
        contacts = db.get_state(session, "notificationContacts", data.NOTIFICATION_CONTACTS)
    recipient = str(payload.to or "").strip() or config["from"] or contacts.get("email") or config["username"]
    recipient = validate_email(recipient)
    try:
        result = notifications.send_email(
            recipient,
            [recipient],
            "Sheetal Dharmaraj SMTP test",
            "This message confirms that production email delivery is configured correctly.",
            config,
        )
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"SMTP test failed: {error}") from error
    return {
        "success": True,
        "to": recipient,
        "provider": result.get("provider", "smtp"),
        "message": "Test email sent successfully",
    }


def dispatch_notification(payload, mode, request, authorization):
    require_admin(request, authorization)
    message = str(payload.message or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    kind = str(payload.kind or "System").strip()
    if kind not in NOTIFICATION_KINDS:
        raise HTTPException(status_code=400, detail="Invalid notification type")
    subject = str(payload.subject or "").strip() or "Sheetal Dharmaraj alert"
    target_channel = str(payload.channel or "").strip().lower()
    if target_channel and target_channel not in {"email", "whatsapp"}:
        raise HTTPException(status_code=400, detail="Invalid notification channel")
    target_to = str(payload.to or "").strip()
    production = mode == "production"
    sent_at = datetime.now(timezone.utc).isoformat()
    with db.SessionLocal() as session:
        contacts = db.get_state(session, "notificationContacts", data.NOTIFICATION_CONTACTS)
        recipients = db.get_state(session, "notificationRecipients", data.NOTIFICATION_RECIPIENTS)
        smtp_settings = {**data.SMTP_CONFIG, **(db.get_state(session, "smtpConfig", {}) or {})}
        smtp_config = notifications.smtp_config(smtp_settings)
        previous_outbox = db.get_state(session, "notificationOutbox", [])
    deliveries = []
    skipped = []
    for channel in ("emails", "whatsapp"):
        channel_key = "email" if channel == "emails" else "whatsapp"
        if target_channel and target_channel != channel_key:
            continue
        enabled_key = f"{channel_key}Enabled"
        if not contacts.get(enabled_key, True):
            skipped.append({"channel": channel_key, "reason": "Channel disabled"})
            continue
        if production:
            if channel_key == "email" and not smtp_settings.get("enabled", True):
                skipped.append({"channel": channel_key, "reason": "Email delivery is disabled in SMTP settings"})
                continue
            configured = notifications.email_configured(smtp_config) if channel_key == "email" else notifications.whatsapp_configured()
            if not configured:
                skipped.append({"channel": channel_key, "reason": "Production provider is not configured"})
                continue
        sender = str(contacts.get(channel_key) or "").strip()
        if not sender:
            skipped.append({"channel": channel_key, "reason": "Sender not configured"})
            continue
        targets = [
            item for item in recipients.get(channel, [])
            if item.get("enabled", True) and kind in {"All alerts", item.get("kind")}
        ]
        if target_to:
            if channel_key == "email":
                target_value = str(target_to).strip().lower()
                targets = [item for item in targets if str(item.get("value") or "").strip().lower() == target_value]
            else:
                target_digits = phone_digits(target_to)
                targets = [item for item in targets if phone_digits(item.get("value")) == target_digits]
        if not targets:
            skipped.append({
                "channel": channel_key,
                "reason": "Target recipient not found or paused" if target_to else "No matching enabled recipients",
            })
            continue
        for target in targets:
            deliveries.append({
                "id": uuid4().hex,
                "sentAt": sent_at,
                "channel": channel_key,
                "sender": sender,
                "to": target.get("value"),
                "recipientLabel": target.get("label") or "Recipient",
                "subject": subject,
                "message": message,
                "kind": kind,
                "status": "logged" if not production else "pending",
                "mode": mode,
            })
    if production:
        email_items = [item for item in deliveries if item["channel"] == "email"]
        if email_items:
            try:
                result = notifications.send_email(email_items[0]["sender"], [item["to"] for item in email_items], subject, message, smtp_config)
                for item in email_items:
                    item["status"] = "sent"
                    item["provider"] = result.get("provider", "smtp")
            except Exception as error:
                for item in email_items:
                    item["status"] = "failed"
                    item["error"] = str(error)[:500]
        for item in [item for item in deliveries if item["channel"] == "whatsapp"]:
            try:
                result = notifications.send_whatsapp(item["sender"], item["to"], subject, message)
                item["status"] = "sent"
                item["provider"] = result.get("provider", "meta-cloud")
                item["providerMessageId"] = result.get("messageId")
            except Exception as error:
                item["status"] = "failed"
                item["error"] = str(error)[:500]
    if deliveries:
        with db.SessionLocal() as session:
            db.set_state(session, "notificationOutbox", (deliveries + list(previous_outbox))[:100])
            session.commit()
    sent = sum(1 for item in deliveries if item["status"] in {"sent", "logged"})
    failed = sum(1 for item in deliveries if item["status"] == "failed")
    return {
        "sent": sent,
        "failed": failed,
        "skipped": skipped,
        "deliveries": deliveries,
        "message": "Notification delivery attempted",
    }


@router.post("/notifications/test-send")
def send_test_notification(payload: NotificationTestSend, request: Request, authorization: str | None = Header(default=None)):
    return dispatch_notification(payload, "test", request, authorization)


@router.post("/notifications/send")
def send_notification(payload: NotificationTestSend, request: Request, authorization: str | None = Header(default=None)):
    return dispatch_notification(payload, "production", request, authorization)


@app.websocket("/api/ws/alerts")
async def alert_stream(websocket: WebSocket):
    await websocket.accept()
    queue = events.subscribe()
    try:
        await websocket.send_json({"type": "connected", "message": "Live alert stream connected"})
        while True:
            try:
                payload = await asyncio.wait_for(queue.get(), timeout=25)
            except asyncio.TimeoutError:
                await websocket.send_json({"type": "ping"})
                continue
            await websocket.send_json(payload)
    except WebSocketDisconnect:
        return
    finally:
        events.unsubscribe(queue)


app.include_router(router, prefix="/api")
app.include_router(ai_router, prefix="/api/ai")

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets = FRONTEND_DIST / "assets"
    if assets.exists():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404)
        file_path = (FRONTEND_DIST / full_path).resolve()
        if full_path and file_path.is_file() and FRONTEND_DIST.resolve() in file_path.parents:
            return FileResponse(file_path)
        return FileResponse(FRONTEND_DIST / "index.html")
