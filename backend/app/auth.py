import base64
import binascii
import hashlib
import hmac
import json
import os
import secrets
import time

TOKEN_TTL = 8 * 60 * 60
COOKIE_NAME = "smart_society_token"
COOKIE_SECURE = os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true"
ITERATIONS = 120000
_SECRET_CACHE = None


def secret_key():
    global _SECRET_CACHE
    if _SECRET_CACHE is None:
        configured = os.getenv("AUTH_SECRET", "").strip()
        if configured:
            _SECRET_CACHE = configured.encode()
        else:
            try:
                from app import db
                with db.SessionLocal() as session:
                    value = db.get_state(session, "authSecret", "")
                    if not value:
                        value = secrets.token_urlsafe(32)
                        db.set_state(session, "authSecret", value)
                        session.commit()
                    _SECRET_CACHE = value.encode()
            except Exception:
                _SECRET_CACHE = os.getenv("AUTH_FALLBACK_SECRET", "sheetal-dharmaraj-demo-secret").encode()
    return _SECRET_CACHE


def _password_hash(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), ITERATIONS).hex()


def _demo_user(email, name, role, password, salt):
    return {
        "email": email,
        "name": name,
        "role": role,
        "salt": salt,
        "passwordHash": _password_hash(password, salt),
    }


DEFAULT_USERS = [
    _demo_user("admin@sheetaldharmaraj.com", "Admin", "Society Manager", "admin123", "admin-sheetal-dharmaraj"),
    _demo_user("security@sheetaldharmaraj.com", "Security", "Security Team", "security123", "security-sheetal-dharmaraj"),
    _demo_user("housekeeping@sheetaldharmaraj.com", "Housekeeping", "Cleanliness Team", "clean123", "clean-sheetal-dharmaraj"),
]


def _load_users():
    raw = os.getenv("AUTH_USERS_JSON", "").strip()
    if not raw:
        return DEFAULT_USERS
    try:
        configured = json.loads(raw)
    except (TypeError, ValueError):
        return DEFAULT_USERS
    users = []
    for item in configured if isinstance(configured, list) else []:
        if not isinstance(item, dict):
            continue
        email = str(item.get("email", "")).strip().lower()
        name = str(item.get("name", "")).strip()
        role = str(item.get("role", "")).strip()
        if not email or not name or not role:
            continue
        salt = str(item.get("salt") or secrets.token_hex(8))
        password_hash = item.get("passwordHash") or _password_hash(str(item.get("password", "")), salt)
        users.append({
            "email": email,
            "name": name,
            "role": role,
            "salt": salt,
            "passwordHash": str(password_hash),
        })
    return users or DEFAULT_USERS


USERS = _load_users()
USER_PROVIDER = None
DELETED_PROVIDER = None


def set_user_provider(provider):
    global USER_PROVIDER
    USER_PROVIDER = provider


def set_deleted_provider(provider):
    global DELETED_PROVIDER
    DELETED_PROVIDER = provider


def is_deleted(email):
    normalized = str(email or "").strip().lower()
    if DELETED_PROVIDER is None:
        return False
    try:
        return normalized in set(DELETED_PROVIDER() or [])
    except Exception:
        return False


def new_salt():
    return secrets.token_hex(8)


def hash_password(password: str, salt: str) -> str:
    return _password_hash(str(password or ""), salt)


def make_user_record(email, name, role, password, salt=None):
    user_salt = salt or new_salt()
    return {
        "email": str(email or "").strip().lower(),
        "name": str(name or "").strip(),
        "role": str(role or "").strip(),
        "salt": user_salt,
        "passwordHash": _password_hash(str(password or ""), user_salt),
    }


def _public_user(user):
    return {"email": user["email"], "name": user["name"], "role": user["role"]}


def authenticate(email: str, password: str):
    normalized = str(email or "").strip().lower()
    supplied = str(password or "")
    if is_deleted(normalized):
        return None
    candidates = []
    if USER_PROVIDER is not None:
        try:
            candidates.extend(USER_PROVIDER(normalized) or [])
        except Exception:
            pass
    candidates.extend(USERS)
    for user in candidates:
        if user["email"] == normalized and hmac.compare_digest(
            user["passwordHash"], _password_hash(supplied, user["salt"])
        ):
            return _public_user(user)
    return None


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode()


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_token(user: dict) -> tuple[str, int]:
    issued = int(time.time())
    payload = {
        **_public_user(user),
        "iat": issued,
        "exp": issued + TOKEN_TTL,
    }
    body = _encode(json.dumps(payload, separators=(",", ":")).encode())
    signature = _encode(hmac.new(secret_key(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}", TOKEN_TTL


def decode_token(token: str):
    try:
        body, signature = str(token or "").split(".")
        expected = _encode(hmac.new(secret_key(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(_decode(body))
        if float(payload.get("exp", 0)) <= time.time():
            return None
        return _public_user(payload)
    except (ValueError, TypeError, KeyError, binascii.Error, json.JSONDecodeError):
        return None


def token_from_header(header: str | None):
    if not header:
        return None
    scheme, separator, token = str(header).partition(" ")
    if not separator or scheme.lower() != "bearer":
        return None
    return token.strip()


def user_from_header(header: str | None):
    return decode_token(token_from_header(header))
