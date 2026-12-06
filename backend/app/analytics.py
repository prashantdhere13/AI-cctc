import re
from collections import Counter
from datetime import datetime

from app import db
from app import streams


CATEGORY_COLORS = {
    "Garbage Throwing": "#ef4444",
    "Littering": "#eab308",
    "Plastic Waste": "#3b82f6",
    "Suspicious Person": "#10b981",
    "Other": "#94a3b8",
}
OUTCOME_COLORS = {
    "Review required": "#eab308",
    "Upheld": "#10b981",
    "Rejected": "#3b82f6",
    "Escalated": "#8b5cf6",
}


def _hour(value):
    match = re.search(r"(?:^|\s)(\d{1,2}):(\d{2})", str(value or ""))
    return int(match.group(1)) if match else None


def _label(value):
    match = re.search(r"(\d{1,2})\s+([A-Za-z]{3})", str(value or ""))
    return f"{match.group(1)} {match.group(2)}" if match else ""


def _category(incident_type):
    value = str(incident_type or "").lower()
    if "garbage" in value:
        return "Garbage Throwing"
    if "litter" in value:
        return "Littering"
    if "plastic" in value:
        return "Plastic Waste"
    if "suspicious" in value:
        return "Suspicious Person"
    return "Other"


def _outcome(status):
    value = str(status or "").lower()
    if value == "open":
        return "Review required"
    if value == "under review":
        return "Escalated"
    if value == "resolved":
        return "Upheld"
    if value == "dismissed":
        return "Rejected"
    return "Review required"


def build_live_analytics():
    with db.SessionLocal() as session:
        cameras = [db.as_dict(row) for row in session.query(db.Camera).all()]
        vehicles = [db.as_dict(row) for row in session.query(db.Vehicle).all()]
        incidents = [db.as_dict(row) for row in session.query(db.Incident).all()]
        alerts = [db.as_dict(row) for row in session.query(db.Alert).all()]
        zones = [db.as_dict(row) for row in session.query(db.CleanlinessZone).all()]
        baseline = db.get_state(session, "reports", {})

    online = sum(1 for camera in cameras if str(camera.get("status", "")).lower() == "online")
    exits = sum(1 for vehicle in vehicles if vehicle.get("exitTime"))
    reviewed = sum(1 for incident in incidents if incident.get("status") in {"Resolved", "Dismissed"})
    uptime = f"{(online / len(cameras) * 100):.1f}%" if cameras else "0%"

    streams_state = streams.stream_state()
    stream_rows = []
    for camera in cameras:
        info = streams.stream_info(camera)
        state = streams_state.get(str(camera["id"]), {})
        stream_rows.append({
            "id": camera["id"],
            "name": camera["name"],
            "location": camera["location"],
            "status": camera["status"],
            "kind": info["kind"],
            "source": info["source"],
            "url": info["url"],
            "configured": info["configured"],
            "mode": state.get("mode", "idle"),
            "frames": state.get("frames", 0),
            "viewers": state.get("viewers", 0),
        })

    bucket_labels = ["12AM", "2AM", "4AM", "6AM", "8AM", "10AM", "12PM", "2PM", "4PM", "6PM", "8PM", "10PM"]
    entry_buckets = [0] * len(bucket_labels)
    exit_buckets = [0] * len(bucket_labels)
    for vehicle in vehicles:
        entry = _hour(vehicle.get("entryTime"))
        if entry is not None:
            entry_buckets[entry // 2] += 1
        exit_at = _hour(vehicle.get("exitTime"))
        if exit_at is not None:
            exit_buckets[exit_at // 2] += 1

    category_counts = Counter(_category(item.get("type")) for item in incidents)
    categories = [
        {"label": label, "value": category_counts.get(label, 0), "color": color}
        for label, color in CATEGORY_COLORS.items()
    ]
    categories = [item for item in categories if item["value"]] or categories

    outcome_counts = {"ai": Counter(), "human": Counter()}
    for incident in incidents:
        outcome = _outcome(incident.get("status"))
        outcome_counts["ai"][outcome] += 1
        if incident.get("status") in {"Resolved", "Dismissed"}:
            outcome_counts["human"][outcome] += 1
    outcomes = {
        group: [
            {"label": label, "value": counts.get(label, 0), "color": color}
            for label, color in OUTCOME_COLORS.items()
        ]
        for group, counts in outcome_counts.items()
    }

    by_date = {}
    for incident in incidents:
        label = _label(incident.get("dateTime"))
        if not label:
            continue
        row = by_date.setdefault(label, {"incidents": 0, "cleanliness": 0})
        row["incidents"] += 1
        if _category(incident.get("type")) in {"Garbage Throwing", "Littering", "Plastic Waste"}:
            row["cleanliness"] += 1
    daily = [
        {
            "date": label,
            "vehicles": "—",
            "incidents": row["incidents"],
            "cleanliness": row["cleanliness"],
            "uptime": uptime,
        }
        for label, row in sorted(by_date.items(), reverse=True)
    ]
    daily.insert(0, {
        "date": "Current dataset",
        "vehicles": f"{len(vehicles)} / {exits}",
        "incidents": len(incidents),
        "cleanliness": sum(zone.get("openAlerts", 0) for zone in zones),
        "uptime": uptime,
    })

    configured_streams = sum(1 for row in stream_rows if row["configured"])
    demo_streams = sum(1 for row in stream_rows if row["mode"] == "demo")
    total_frames = sum(row["frames"] for row in stream_rows)
    active_viewers = sum(row["viewers"] for row in stream_rows)

    return {
        "source": "live-database",
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "kpis": [
            {"label": "Recorded entries", "value": str(len(vehicles)), "trend": f"{exits} exits logged", "tone": "cyan"},
            {"label": "Recorded exits", "value": str(exits), "trend": f"{len(vehicles) - exits} vehicles inside", "tone": "red"},
            {"label": "Incidents reviewed", "value": str(reviewed), "trend": f"{len(incidents)} total incidents", "tone": "amber"},
            {"label": "Camera uptime", "value": uptime, "trend": f"{online} / {len(cameras)} cameras online", "tone": "green"},
        ],
        "streamSummary": {
            "cameras": len(cameras),
            "configured": configured_streams,
            "demo": demo_streams,
            "frames": total_frames,
            "viewers": active_viewers,
            "alerts": len(alerts),
        },
        "streams": stream_rows,
        "hourlyChart": {"labels": bucket_labels, "entries": entry_buckets, "exits": exit_buckets},
        "weeklyChart": baseline.get("weeklyChart", {}),
        "incidentCategories": categories,
        "outcomes": outcomes,
        "dailySummary": daily,
        "scheduledReports": baseline.get("scheduledReports", []),
        "generatedReports": baseline.get("generatedReports", []),
    }
