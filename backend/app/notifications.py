import base64
import json
import os
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage


def env(name, default=""):
    return str(os.getenv(name, default) or "").strip()


def stored_smtp_config():
    try:
        from app import db
        with db.SessionLocal() as session:
            return db.get_state(session, "smtpConfig", {}) or {}
    except Exception:
        return {}


def smtp_config(override=None):
    stored = override if override is not None else stored_smtp_config()
    host = str(stored.get("host") or "").strip()
    username = str(stored.get("username") or "").strip()
    password = str(stored.get("password") or "")
    if stored.get("enabled", True) and host and username and password:
        security = str(stored.get("security") or "starttls").lower()
        if security not in {"ssl", "starttls", "none"}:
            security = "starttls"
        try:
            port = int(stored.get("port") or 587)
        except (TypeError, ValueError):
            port = 587
        try:
            timeout = int(stored.get("timeout") or env("SMTP_TIMEOUT", "15"))
        except (TypeError, ValueError):
            timeout = 15
        return {
            "host": host,
            "port": port,
            "username": username,
            "password": password,
            "security": security,
            "from": str(stored.get("fromAddress") or username).strip(),
            "timeout": timeout,
            "provider": "smtp-settings",
        }
    gmail_address = env("GMAIL_EMAIL")
    gmail_password = env("GMAIL_APP_PASSWORD")
    if gmail_address and gmail_password:
        return {
            "host": "smtp.gmail.com",
            "port": int(env("GMAIL_SMTP_PORT", "587")),
            "username": gmail_address,
            "password": gmail_password,
            "security": "starttls",
            "from": env("GMAIL_FROM") or gmail_address,
            "timeout": int(env("SMTP_TIMEOUT", "15")),
            "provider": "gmail-smtp",
        }
    return {
        "host": env("SMTP_HOST"),
        "port": int(env("SMTP_PORT", "587")),
        "username": env("SMTP_USER"),
        "password": env("SMTP_PASSWORD"),
        "security": env("SMTP_SECURITY", "starttls").lower(),
        "from": env("SMTP_FROM"),
        "timeout": int(env("SMTP_TIMEOUT", "15")),
        "provider": "smtp",
    }


def email_configured(config=None):
    config = config if config is not None else smtp_config()
    return bool(config.get("host") and config.get("username") and config.get("password"))


def meta_whatsapp_configured():
    return bool(env("WHATSAPP_ACCESS_TOKEN") and env("WHATSAPP_PHONE_NUMBER_ID"))


def whatsapp_web_configured():
    return env("WHATSAPP_WEB_ENABLED", "true").lower() in {"1", "true", "yes", "on"}


def whatsapp_configured():
    return meta_whatsapp_configured() or whatsapp_web_configured()


def smtp_text(value):
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value or "")


def smtp_authenticate(smtp, username, password):
    smtp.ehlo()
    credentials = b"\0" + username.encode("utf-8") + b"\0" + password.encode("utf-8")
    code, response = smtp.docmd("AUTH", "PLAIN " + base64.b64encode(credentials).decode("ascii"))
    if code != 235:
        raise smtplib.SMTPAuthenticationError(code, response)


def send_email(sender, recipients, subject, message, config=None):
    if not recipients:
        return {"accepted": 0}
    config = config if config is not None else smtp_config()
    if not email_configured(config):
        raise RuntimeError("Email SMTP is not configured")
    timeout = int(config.get("timeout") or env("SMTP_TIMEOUT", "15"))
    mail = EmailMessage()
    mail["From"] = config["from"] or sender
    mail["To"] = ", ".join(str(item) for item in recipients)
    mail["Subject"] = subject
    mail.set_content(message)
    context = ssl.create_default_context()
    stage = "connect"
    try:
        if config["security"] == "ssl":
            with smtplib.SMTP_SSL(config["host"], config["port"], context=context, timeout=timeout) as smtp:
                stage = "authenticate"
                smtp_authenticate(smtp, config["username"], config["password"])
                stage = "send"
                smtp.send_message(mail)
        else:
            with smtplib.SMTP(config["host"], config["port"], timeout=timeout) as smtp:
                if config["security"] == "starttls":
                    stage = "starttls"
                    smtp.starttls(context=context)
                stage = "authenticate"
                smtp_authenticate(smtp, config["username"], config["password"])
                stage = "send"
                smtp.send_message(mail)
    except smtplib.SMTPAuthenticationError as error:
        hint = " Use a Gmail app password, not your normal Google password." if "gmail" in config["host"].lower() else ""
        raise RuntimeError(
            f"SMTP authentication failed ({error.smtp_code}): {smtp_text(error.smtp_error)}.{hint}"
        ) from error
    except smtplib.SMTPServerDisconnected as error:
        raise RuntimeError(
            f"SMTP server disconnected during {stage}: {error}. Check that the port and security mode match "
            "(587 with STARTTLS or 465 with SSL) and that the credentials are valid."
        ) from error
    except smtplib.SMTPRecipientsRefused as error:
        raise RuntimeError(f"SMTP recipient refused during {stage}: {smtp_text(error.recipients)}") from error
    except smtplib.SMTPResponseException as error:
        raise RuntimeError(f"SMTP error during {stage} ({error.smtp_code}): {smtp_text(error.smtp_error)}") from error
    except OSError as error:
        raise RuntimeError(f"Could not reach {config['host']}:{config['port']} during {stage}: {error}") from error
    return {"accepted": len(recipients), "provider": config.get("provider", "smtp")}


def whatsapp_number(value):
    digits = "".join(character for character in str(value or "") if character.isdigit())
    if len(digits) < 7 or len(digits) > 15:
        raise RuntimeError("Recipient has an invalid WhatsApp number")
    return digits


def send_whatsapp_web(sender, recipient, subject, message):
    try:
        import pywhatkit
    except ImportError as error:
        raise RuntimeError("WhatsApp Web sender is not installed") from error
    body_text = f"{subject}\n\n{message}"
    wait_time = int(env("WHATSAPP_WEB_WAIT_TIME", "20"))
    close_time = int(env("WHATSAPP_WEB_CLOSE_TIME", "3"))
    try:
        pywhatkit.sendwhatmsg_instantly(
            f"+{whatsapp_number(recipient)}",
            body_text[:4096],
            wait_time=wait_time,
            tab_close=True,
            close_time=close_time,
        )
    except Exception as error:
        raise RuntimeError(f"WhatsApp Web send failed: {error}") from error
    return {"provider": "whatsapp-web", "sender": sender}


def send_meta_whatsapp(sender, recipient, subject, message):
    token = env("WHATSAPP_ACCESS_TOKEN")
    phone_number_id = env("WHATSAPP_PHONE_NUMBER_ID")
    version = env("WHATSAPP_API_VERSION", "v21.0")
    base_url = env("WHATSAPP_GRAPH_BASE_URL", "https://graph.facebook.com").rstrip("/")
    url = f"{base_url}/{version}/{phone_number_id}/messages"
    body_text = f"{subject}\n\n{message}"
    template = env("WHATSAPP_TEMPLATE_NAME")
    if template:
        payload = {
            "messaging_product": "whatsapp",
            "to": whatsapp_number(recipient),
            "type": "template",
            "template": {
                "name": template,
                "language": {"code": env("WHATSAPP_TEMPLATE_LANGUAGE", "en_US")},
                "components": [{
                    "type": "body",
                    "parameters": [{"type": "text", "text": body_text}],
                }],
            },
        }
    else:
        payload = {
            "messaging_product": "whatsapp",
            "to": whatsapp_number(recipient),
            "type": "text",
            "text": {"body": body_text[:4096], "preview_url": False},
        }
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            result = json.loads(response.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")[:500]
        raise RuntimeError(f"WhatsApp API error {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"WhatsApp connection error: {error.reason}") from error
    return {"provider": "meta-cloud", "messageId": result.get("messages", [{}])[0].get("id")}


def send_whatsapp(sender, recipient, subject, message):
    if meta_whatsapp_configured():
        return send_meta_whatsapp(sender, recipient, subject, message)
    if whatsapp_web_configured():
        return send_whatsapp_web(sender, recipient, subject, message)
    raise RuntimeError("WhatsApp provider is not configured")
