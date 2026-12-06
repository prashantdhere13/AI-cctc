import os
from copy import deepcopy
from datetime import datetime
from pathlib import Path

from sqlalchemy import Column, Integer, JSON, String, create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

from app import data
from app.ai.engine import DEFAULT_FEATURES

BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///" + (BASE_DIR / "smart_society.db").as_posix(),
)
CONNECT_ARGS = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=CONNECT_ARGS)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


class Camera(Base):
    __tablename__ = "cameras"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    location = Column(String, nullable=False)
    type = Column(String, nullable=False)
    status = Column(String, nullable=False)
    address = Column(String, nullable=False)
    connection = Column(String, nullable=False)
    streamUrl = Column(String, nullable=True, default="")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True)
    kind = Column(String, nullable=False)
    title = Column(String, nullable=False)
    time = Column(String, nullable=False)
    severity = Column(String, nullable=False)
    details = Column(JSON, nullable=False)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True)
    plate = Column(String, nullable=False, index=True)
    entryTime = Column(String, nullable=False)
    exitTime = Column(String, nullable=True)
    category = Column(String, nullable=False, index=True)
    vehicleType = Column(String, nullable=False)
    person = Column(String, nullable=False)
    status = Column(String, nullable=False)
    verified = Column(Integer, nullable=False, default=0)


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(String, primary_key=True)
    dateTime = Column(String, nullable=False)
    type = Column(String, nullable=False)
    location = Column(String, nullable=False)
    area = Column(String, nullable=False)
    priority = Column(String, nullable=False)
    assignedTo = Column(String, nullable=False)
    status = Column(String, nullable=False, index=True)


class CleanlinessZone(Base):
    __tablename__ = "cleanliness_zones"

    id = Column(Integer, primary_key=True, autoincrement=True)
    zone = Column(String, nullable=False)
    camera = Column(String, nullable=False)
    status = Column(String, nullable=False)
    lastCheck = Column(String, nullable=False)
    openAlerts = Column(Integer, nullable=False)
    incidentId = Column(String, nullable=True)


class Resident(Base):
    __tablename__ = "residents"

    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    tower = Column(String, nullable=False)
    flat = Column(String, nullable=False)
    display = Column(String, nullable=False)
    plate = Column(String, nullable=False)
    parking = Column(String, nullable=False)
    status = Column(String, nullable=False)
    role = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    email = Column(String, nullable=False)
    memberSince = Column(String, nullable=False)
    vehicles = Column(JSON, nullable=False)
    parkingSlots = Column(JSON, nullable=False)
    permissions = Column(JSON, nullable=False)


class SettingRule(Base):
    __tablename__ = "setting_rules"

    id = Column(String, primary_key=True)
    title = Column(String, nullable=False)
    description = Column(String, nullable=False)
    enabled = Column(Integer, nullable=False, default=1)


class SettingNotification(Base):
    __tablename__ = "setting_notifications"

    id = Column(String, primary_key=True)
    label = Column(String, nullable=False)
    enabled = Column(Integer, nullable=False, default=1)


class AppUser(Base):
    __tablename__ = "app_users"

    email = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    role = Column(String, nullable=False)
    salt = Column(String, nullable=False)
    passwordHash = Column(String, nullable=False)
    active = Column(Integer, nullable=False, default=1)
    createdAt = Column(String, nullable=False, default="")


class AppState(Base):
    __tablename__ = "app_state"

    key = Column(String, primary_key=True)
    value = Column(JSON, nullable=False)


def as_dict(row):
    return {key: value for key, value in row.__dict__.items() if not key.startswith("_")}


def get_state(session, key, default=None):
    row = session.query(AppState).filter(AppState.key == key).first()
    return deepcopy(row.value) if row else default


def set_state(session, key, value):
    row = session.query(AppState).filter(AppState.key == key).first()
    if row is None:
        session.add(AppState(key=key, value=deepcopy(value)))
        return
    row.value = deepcopy(value)


def public_smtp_config(config):
    value = deepcopy(config or {})
    password = str(value.get("password") or "")
    value["password"] = ""
    value["passwordSet"] = bool(password)
    return value


def read_settings(session):
    return {
        "health": get_state(session, "settingsHealth", {}),
        "rules": [
            {**as_dict(row), "enabled": bool(row.enabled)}
            for row in session.query(SettingRule).all()
        ],
        "database": get_state(session, "settingsDatabase", {}),
        "notifications": [
            {**as_dict(row), "enabled": bool(row.enabled)}
            for row in session.query(SettingNotification).all()
        ],
        "notificationContacts": get_state(session, "notificationContacts", data.NOTIFICATION_CONTACTS),
        "notificationRecipients": get_state(session, "notificationRecipients", data.NOTIFICATION_RECIPIENTS),
        "smtpConfig": public_smtp_config({**data.SMTP_CONFIG, **get_state(session, "smtpConfig", {})}),
        "privacy": get_state(session, "settingsPrivacy", {}),
    }


def report_schedule(session):
    current = {**data.REPORT_SCHEDULE, **(get_state(session, "reportSchedule", {}) or {})}
    sections = {**data.REPORT_SCHEDULE["sections"], **(current.get("sections") or {})}
    try:
        time_label = datetime.strptime(current["time"], "%H:%M").strftime("%I:%M %p").lstrip("0")
    except (TypeError, ValueError):
        time_label = str(current.get("time") or "08:00")
    frequency = str(current.get("frequency") or "Weekly")
    if frequency == "Daily":
        when = f"Every day, {time_label}"
    elif frequency == "Monthly":
        when = f"1st of every month, {time_label}"
    else:
        when = f"Every {current.get('day') or 'Monday'}, {time_label}"
    return {
        **current,
        "sections": sections,
        "display": {
            "name": current.get("name") or "Weekly Email Summary",
            "schedule": when,
            "audience": current.get("audience") or "Committee Members",
            "sections": [label for key, label in data.REPORT_SECTION_LABELS.items() if sections.get(key)],
            "enabled": bool(current.get("enabled", True)),
        },
    }


def init_db():
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        columns = [column["name"] for column in inspect(connection).get_columns("cameras")]
        if "streamUrl" not in columns:
            connection.execute(text("ALTER TABLE cameras ADD COLUMN streamUrl VARCHAR"))
        vehicle_columns = [column["name"] for column in inspect(connection).get_columns("vehicles")]
        if "verified" not in vehicle_columns:
            connection.execute(text("ALTER TABLE vehicles ADD COLUMN verified INTEGER DEFAULT 0 NOT NULL"))
    with SessionLocal() as session:
        if session.query(Camera).count() == 0:
            session.add_all([Camera(**item) for item in data.CAMERAS])
        if session.query(Alert).count() == 0:
            session.add_all([Alert(**item) for item in data.ALERTS])
        if session.query(Vehicle).count() == 0:
            session.add_all([Vehicle(**item) for item in data.VEHICLES])
        if session.query(Incident).count() == 0:
            session.add_all([Incident(**item) for item in data.INCIDENTS])
        if session.query(CleanlinessZone).count() == 0:
            session.add_all([CleanlinessZone(**item) for item in data.CLEANLINESS["zones"]])
        if session.query(Resident).count() == 0:
            session.add_all([Resident(**item) for item in data.RESIDENTS])
        if session.query(SettingRule).count() == 0:
            session.add_all([SettingRule(**item) for item in data.SETTINGS["rules"]])
        if session.query(SettingNotification).count() == 0:
            session.add_all([SettingNotification(**item) for item in data.SETTINGS["notifications"]])
        database_label = "PostgreSQL" if DATABASE_URL.startswith("postgresql") else "SQLite"
        states = {
            "dashboard": data.DASHBOARD,
            "incidentSummary": data.INCIDENT_SUMMARY,
            "cleanlinessKpis": data.CLEANLINESS["kpis"],
            "reports": data.REPORTS,
            "reportSchedule": data.REPORT_SCHEDULE,
            "residentSummary": data.RESIDENT_SUMMARY,
            "settingsHealth": data.SETTINGS["health"],
            "settingsDatabase": {**data.SETTINGS["database"], "name": database_label},
            "notificationContacts": data.NOTIFICATION_CONTACTS,
            "notificationRecipients": data.NOTIFICATION_RECIPIENTS,
            "smtpConfig": data.SMTP_CONFIG,
            "settingsPrivacy": data.SETTINGS["privacy"],
            "aiFeatures": {key: True for key in DEFAULT_FEATURES},
        }
        for key, value in states.items():
            if session.query(AppState).filter(AppState.key == key).first() is None:
                session.add(AppState(key=key, value=deepcopy(value)))
        session.commit()
