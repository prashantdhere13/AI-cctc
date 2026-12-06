import os
from copy import deepcopy


DASHBOARD = {
    "kpis": {
        "vehiclesInside": 48,
        "unknownEntries": 3,
        "openIncidents": 2,
        "camerasOnline": "5/5",
    },
    "recentActivity": [
        {"id": 1, "dateTime": "27 Apr 10:24", "plate": "MH 02 AB 4821", "direction": "Entry", "type": "Unknown", "status": "Unknown"},
        {"id": 2, "dateTime": "27 Apr 10:03", "plate": "KA 03 MN 7788", "direction": "Entry", "type": "Resident", "status": "Entered"},
        {"id": 3, "dateTime": "27 Apr 10:03", "plate": "MH 12 PQ 3345", "direction": "Exit", "type": "Resident", "status": "Exited"},
        {"id": 4, "dateTime": "27 Apr 09:32", "plate": "DL 10 CX 5199", "direction": "Entry", "type": "Visitor", "status": "Entered"},
        {"id": 5, "dateTime": "27 Apr 09:11", "plate": "HR 26 BD 1122", "direction": "Exit", "type": "Resident", "status": "Exited"},
        {"id": 6, "dateTime": "27 Apr 08:55", "plate": "GJ 01 RT 6677", "direction": "Entry", "type": "Visitor", "status": "Entered"},
    ],
    "systemStatus": [
        {"label": "CCTV Cameras", "value": "5/5 online", "state": "green"},
        {"label": "AI Plate Recognition", "value": "Operational", "state": "green"},
        {"label": "Database", "value": "Connected", "state": "green"},
        {"label": "Alerts & Notifications", "value": "Operational", "state": "green"},
        {"label": "Cleanliness AI", "value": "Operational", "state": "green"},
    ],
    "activityChart": {
        "labels": ["6AM", "8AM", "10AM", "12PM", "2PM", "4PM", "6PM", "8PM", "10PM"],
        "entries": [18, 34, 24, 16, 16, 13, 19, 21, 14],
        "exits": [22, 31, 28, 13, 13, 11, 20, 19, 13],
    },
    "plateEvent": {"plate": "MH 02 AB 4821", "type": "SUV", "color": "White", "time": "10:24:17"},
    "garbageEvent": {"time": "08:16:24", "location": "Front Area", "source": "Source pending review"},
}

CAMERAS = [
    {"id": 1, "name": "Gate ANPR", "location": "Entry & Exit gate", "type": "ANPR (Number Plate)", "status": "Online", "address": "192.168.0.199", "connection": "RTSP", "streamUrl": os.getenv("CAMERA_RTSP_GATE", "")},
    {"id": 2, "name": "Frontend View", "location": "Front area", "type": "Cleanliness AI", "status": "Online", "address": "192.168.0.222", "connection": "RTSP", "streamUrl": os.getenv("CAMERA_RTSP_FRONTEND", "")},
    {"id": 3, "name": "Garden View", "location": "Central garden", "type": "Cleanliness AI", "status": "Online", "address": "192.168.0.223", "connection": "RTSP", "streamUrl": os.getenv("CAMERA_RTSP_GARDEN", "")},
    {"id": 4, "name": "Back View", "location": "Rear area", "type": "Cleanliness AI", "status": "Online", "address": "192.168.0.224", "connection": "RTSP", "streamUrl": os.getenv("CAMERA_RTSP_BACK", "")},
    {"id": 5, "name": "Swimming Pool View", "location": "Swimming pool", "type": "Cleanliness AI", "status": "Online", "address": "192.168.0.225", "connection": "RTSP", "streamUrl": os.getenv("CAMERA_RTSP_POOL", "")},
]

ALERTS = [
    {
        "id": 1,
        "kind": "vehicle",
        "title": "Unknown vehicle at main gate",
        "time": "10:24:17",
        "details": {"plate": "MH 02 AB 4821", "type": "SUV", "color": "White", "location": "Main gate", "direction": "Entry"},
        "severity": "high",
    },
    {
        "id": 2,
        "kind": "garbage",
        "title": "Possible garbage throwing detected",
        "time": "08:16:24",
        "details": {"location": "Tower B", "area": "Floor 6", "camera": "Tower B Exterior 07", "incidentId": "INC-024"},
        "severity": "medium",
    },
]

VEHICLES = [
    {"id": 1, "plate": "MH 02 AB 4821", "entryTime": "10:24:17", "exitTime": None, "category": "Unknown", "vehicleType": "SUV", "person": "—", "status": "Inside"},
    {"id": 2, "plate": "KA 03 MN 7788", "entryTime": "10:03:18", "exitTime": "10:41:22", "category": "Resident", "vehicleType": "Sedan", "person": "Rahul Iyer", "status": "Exited"},
    {"id": 3, "plate": "MH 12 PQ 3345", "entryTime": "09:58:04", "exitTime": "10:03:12", "category": "Resident", "vehicleType": "Sedan", "person": "Amit Sharma", "status": "Exited"},
    {"id": 4, "plate": "DL 10 CX 5199", "entryTime": "09:32:10", "exitTime": "11:14:09", "category": "Visitor", "vehicleType": "Hatchback", "person": "Guest - Tower A", "status": "Exited"},
    {"id": 5, "plate": "GJ 01 RT 6677", "entryTime": "08:55:31", "exitTime": None, "category": "Visitor", "vehicleType": "SUV", "person": "Guest - Tower B", "status": "Inside"},
    {"id": 6, "plate": "HR 26 BD 1122", "entryTime": "08:11:09", "exitTime": None, "category": "Resident", "vehicleType": "Sedan", "person": "Sneha Kapoor", "status": "Inside"},
    {"id": 7, "plate": "MH 47 KJ 9001", "entryTime": "07:42:55", "exitTime": None, "category": "Unknown", "vehicleType": "Bike", "person": "—", "status": "Inside"},
]

INCIDENTS = [
    {"id": "INC-024", "dateTime": "27 Apr 08:16", "type": "Possible garbage throwing", "location": "Tower B", "area": "Floor 6", "priority": "High", "assignedTo": "Unassigned", "status": "Under Review"},
    {"id": "INC-023", "dateTime": "27 Apr 07:48", "type": "Unknown vehicle", "location": "Main Gate", "area": "Gate Entry", "priority": "Medium", "assignedTo": "Security Team", "status": "Open"},
    {"id": "INC-022", "dateTime": "27 Apr 06:12", "type": "Camera offline", "location": "Tower C", "area": "Lobby Cam", "priority": "High", "assignedTo": "Tech Support", "status": "Open"},
    {"id": "INC-021", "dateTime": "26 Apr 18:34", "type": "Littering in common area", "location": "Tower A", "area": "Ground Lobby", "priority": "Medium", "assignedTo": "Housekeeping", "status": "Resolved"},
    {"id": "INC-020", "dateTime": "26 Apr 16:05", "type": "Suspicious person", "location": "Tower D", "area": "Perimeter", "priority": "High", "assignedTo": "Security Team", "status": "Resolved"},
    {"id": "INC-019", "dateTime": "26 Apr 12:27", "type": "Unknown vehicle", "location": "Basement B1", "area": "Ramp", "priority": "Medium", "assignedTo": "Security Team", "status": "Resolved"},
    {"id": "INC-018", "dateTime": "26 Apr 09:41", "type": "Possible garbage throwing", "location": "Tower A", "area": "Floor 4", "priority": "Medium", "assignedTo": "Unassigned", "status": "Open"},
]

INCIDENT_SUMMARY = {"open": 12, "underReview": 5, "resolved": 28, "total": 45}

VALID_INCIDENT_STATUSES = {"Open", "Under Review", "Resolved", "Dismissed"}

CLEANLINESS = {
    "kpis": {"score": "94%", "alerts": 36, "tasks": 34, "cameras": "4/4"},
    "zones": [
        {"zone": "Front Area", "camera": "Frontend View", "status": "Clean", "lastCheck": "27 Apr 09:30", "openAlerts": 0},
        {"zone": "Garden & Park Area", "camera": "Garden View", "status": "Clean", "lastCheck": "27 Apr 09:12", "openAlerts": 0},
        {"zone": "Rear Area", "camera": "Back View", "status": "Clean", "lastCheck": "27 Apr 08:47", "openAlerts": 0},
        {"zone": "Swimming Pool", "camera": "Swimming Pool View", "status": "Clean", "lastCheck": "27 Apr 08:21", "openAlerts": 0},
    ],
}

REPORTS = {
    "kpis": [
        {"label": "Entries", "value": "2,480", "trend": "↑ +8% vs. previous week", "tone": "cyan"},
        {"label": "Exits", "value": "2,432", "trend": "↑ +7% vs. previous week", "tone": "red"},
        {"label": "Incidents Reviewed", "value": "45", "trend": "↑ +25% vs. previous week", "tone": "amber"},
        {"label": "Camera Uptime", "value": "99.2%", "trend": "11 / 12 cameras online", "tone": "green"},
    ],
    "weeklyChart": {"labels": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], "entries": [380, 412, 405, 398, 430, 425, 430], "exits": [370, 398, 392, 391, 415, 410, 420]},
    "hourlyChart": {"labels": ["6AM", "8AM", "10AM", "12PM", "2PM", "4PM", "6PM", "8PM", "10PM"], "entries": [115, 220, 145, 98, 105, 102, 130, 88, 62], "exits": [145, 185, 140, 88, 86, 82, 125, 85, 72]},
    "incidentCategories": [
        {"label": "Garbage Throwing", "value": 18, "color": "#ef4444"},
        {"label": "Littering", "value": 10, "color": "#eab308"},
        {"label": "Plastic Waste", "value": 8, "color": "#3b82f6"},
        {"label": "Suspicious Person", "value": 5, "color": "#10b981"},
        {"label": "Other", "value": 4, "color": "#94a3b8"},
    ],
    "outcomes": {
        "ai": [
            {"label": "Review required", "value": 12, "color": "#eab308"},
            {"label": "Upheld", "value": 8, "color": "#10b981"},
            {"label": "Rejected", "value": 6, "color": "#3b82f6"},
            {"label": "Escalated", "value": 4, "color": "#8b5cf6"},
        ],
        "human": [
            {"label": "Review required", "value": 3, "color": "#eab308"},
            {"label": "Upheld", "value": 9, "color": "#10b981"},
            {"label": "Rejected", "value": 2, "color": "#3b82f6"},
            {"label": "Escalated", "value": 1, "color": "#8b5cf6"},
        ],
    },
    "dailySummary": [
        {"date": "27 Apr 2025", "vehicles": "368 / 342", "incidents": 8, "cleanliness": 6, "uptime": "99.2%"},
        {"date": "26 Apr 2025", "vehicles": "412 / 398", "incidents": 6, "cleanliness": 8, "uptime": "100%"},
        {"date": "25 Apr 2025", "vehicles": "405 / 392", "incidents": 7, "cleanliness": 5, "uptime": "99.2%"},
        {"date": "24 Apr 2025", "vehicles": "398 / 391", "incidents": 5, "cleanliness": 7, "uptime": "99.2%"},
        {"date": "23 Apr 2025", "vehicles": "356 / 349", "incidents": 6, "cleanliness": 6, "uptime": "100%"},
    ],
    "scheduledReports": [
        {"name": "Weekly Email Summary", "schedule": "Every Monday, 08:00 AM", "audience": "Committee Members", "sections": ["Vehicle movement summary", "Security incidents overview", "Cleanliness activities report", "Camera uptime status"]},
    ],
    "generatedReports": [
        {"name": "Weekly Security & Cleanliness Report", "type": "Comprehensive", "range": "21 Apr – 27 Apr 2025", "generatedOn": "27 Apr 2025 08:00", "generatedBy": "System", "status": "Ready"},
        {"name": "Vehicle Movement Report", "type": "Vehicle Logs", "range": "21 Apr – 27 Apr 2025", "generatedOn": "27 Apr 2025 08:00", "generatedBy": "System", "status": "Ready"},
        {"name": "Incidents Report", "type": "Incidents", "range": "21 Apr – 27 Apr 2025", "generatedOn": "27 Apr 2025 08:00", "generatedBy": "System", "status": "Ready"},
        {"name": "Camera Health Report", "type": "System", "range": "21 Apr – 27 Apr 2025", "generatedOn": "27 Apr 2025 08:00", "generatedBy": "System", "status": "Ready"},
    ],
}

REPORT_SCHEDULE = {
    "enabled": True,
    "name": "Weekly Email Summary",
    "frequency": "Weekly",
    "day": "Monday",
    "time": "08:00",
    "audience": "Committee Members",
    "sections": {
        "vehicleMovement": True,
        "securityIncidents": True,
        "cleanliness": True,
        "cameraUptime": True,
    },
}

REPORT_SECTION_LABELS = {
    "vehicleMovement": "Vehicle movement summary",
    "securityIncidents": "Security incidents overview",
    "cleanliness": "Cleanliness activities report",
    "cameraUptime": "Camera uptime status",
}

RESIDENTS = [
    {
        "id": "RES-001",
        "name": "Amit Sharma",
        "tower": "A",
        "flat": "101",
        "display": "A - 101",
        "plate": "MH 02 AB 4821",
        "parking": "P-A101",
        "status": "Active",
        "role": "Owner",
        "phone": "+91 ***** **321",
        "email": "r***@example.com",
        "memberSince": "12 Jan 2023",
        "vehicles": [{"plate": "MH 02 AB 4821", "info": "SUV · White"}, {"plate": "MH 12 PQ 3345", "info": "Sedan · Grey"}],
        "parkingSlots": [{"id": "P-A101", "info": "Basement · 1 (Primary)"}, {"id": "P-A102", "info": "Ground Floor · 2 (Secondary)"}],
        "permissions": {"residentAccess": "Allowed", "visitorApproval": "Required"},
    },
    {
        "id": "RES-002",
        "name": "Priya Mehta",
        "tower": "A",
        "flat": "102",
        "display": "A - 102",
        "plate": "KA 03 MN 7788",
        "parking": "P-A102",
        "status": "Active",
        "role": "Owner",
        "phone": "+91 ***** **842",
        "email": "p***@example.com",
        "memberSince": "04 Mar 2023",
        "vehicles": [{"plate": "KA 03 MN 7788", "info": "Sedan · Blue"}, {"plate": "KA 03 XY 1190", "info": "Hatchback · Silver"}],
        "parkingSlots": [{"id": "P-A102", "info": "Basement · 1 (Primary)"}, {"id": "P-A103", "info": "Ground Floor · 2 (Secondary)"}],
        "permissions": {"residentAccess": "Allowed", "visitorApproval": "Required"},
    },
    {
        "id": "RES-003",
        "name": "Rahul Iyer",
        "tower": "A",
        "flat": "103",
        "display": "A - 103",
        "plate": "MH 12 PQ 3345",
        "parking": "P-A103",
        "status": "Active",
        "role": "Tenant",
        "phone": "+91 ***** **567",
        "email": "a***@example.com",
        "memberSince": "21 Jun 2023",
        "vehicles": [{"plate": "MH 12 PQ 3345", "info": "Sedan · Grey"}],
        "parkingSlots": [{"id": "P-A103", "info": "Basement · 1 (Primary)"}],
        "permissions": {"residentAccess": "Allowed", "visitorApproval": "Required"},
    },
    {
        "id": "RES-004",
        "name": "Sneha Kapoor",
        "tower": "B",
        "flat": "201",
        "display": "B - 201",
        "plate": "HR 26 BD 1122",
        "parking": "P-B201",
        "status": "Active",
        "role": "Owner",
        "phone": "+91 ***** **904",
        "email": "s***@example.com",
        "memberSince": "09 Sep 2022",
        "vehicles": [{"plate": "HR 26 BD 1122", "info": "Sedan · Black"}, {"plate": "HR 26 LM 4430", "info": "SUV · White"}],
        "parkingSlots": [{"id": "P-B201", "info": "Basement · 1 (Primary)"}, {"id": "P-B202", "info": "Ground Floor · 2 (Secondary)"}],
        "permissions": {"residentAccess": "Allowed", "visitorApproval": "Required"},
    },
    {
        "id": "RES-005",
        "name": "Vikram Desai",
        "tower": "B",
        "flat": "202",
        "display": "B - 202",
        "plate": "GJ 01 RT 6677",
        "parking": "P-B202",
        "status": "Active",
        "role": "Tenant",
        "phone": "+91 ***** **118",
        "email": "v***@example.com",
        "memberSince": "15 Nov 2023",
        "vehicles": [{"plate": "GJ 01 RT 6677", "info": "SUV · Red"}],
        "parkingSlots": [{"id": "P-B202", "info": "Basement · 1 (Primary)"}],
        "permissions": {"residentAccess": "Allowed", "visitorApproval": "Required"},
    },
    {
        "id": "RES-006",
        "name": "Ananya Nair",
        "tower": "C",
        "flat": "301",
        "display": "C - 301",
        "plate": "MH 47 KJ 9001",
        "parking": "P-C301",
        "status": "Inactive",
        "role": "Owner",
        "phone": "+91 ***** **736",
        "email": "n***@example.com",
        "memberSince": "02 Feb 2022",
        "vehicles": [{"plate": "MH 47 KJ 9001", "info": "Bike · Grey"}],
        "parkingSlots": [{"id": "P-C301", "info": "Basement · 1 (Primary)"}],
        "permissions": {"residentAccess": "Restricted", "visitorApproval": "Required"},
    },
]

RESIDENT_SUMMARY = {"totalFlats": 240, "occupiedFlats": 218, "activeResidents": 682, "registeredVehicles": 326}

NOTIFICATION_RECIPIENTS = {
    "emails": [
        {"id": "email-admin", "label": "Society manager", "value": "admin@sheetaldharmaraj.com", "kind": "All alerts", "enabled": True},
    ],
    "whatsapp": [
        {"id": "whatsapp-security", "label": "Security desk", "value": "+91 9867152089", "kind": "Security", "enabled": True},
    ],
}

NOTIFICATION_CONTACTS = {
    "email": "admin@sheetaldharmaraj.com",
    "whatsapp": "+91 98765 43210",
    "emailEnabled": True,
    "whatsappEnabled": True,
}

SMTP_CONFIG = {
    "enabled": True,
    "host": "",
    "port": 587,
    "username": "",
    "password": "",
    "security": "starttls",
    "fromAddress": "",
    "timeout": 15,
}

SETTINGS = {
    "health": {"cameras": "5/5", "aiServices": "Healthy", "database": "Connected", "lastBackup": "Successful"},
    "rules": [
        {"id": "anpr", "title": "Plate recognition (ANPR)", "description": "Detect & extract vehicle plates", "enabled": True},
        {"id": "autoSync", "title": "Automatic entry/exit sync", "description": "Log vehicles on gate entry & exit", "enabled": True},
        {"id": "unknownAlerts", "title": "Unknown vehicle alerts", "description": "Notify security team for unregistered vehicles", "enabled": True},
        {"id": "cleanlinessReview", "title": "Cleanliness review required", "description": "Flag waste incidents for human review", "enabled": True},
    ],
    "database": {"name": "PostgreSQL", "status": "Connected", "lastSync": "Just now"},
    "notifications": [
        {"id": "securityApp", "label": "Security app alerts", "enabled": True},
        {"id": "email", "label": "Email alerts", "enabled": True},
    ],
    "privacy": {"retention": "30 days", "roleBasedAccess": True, "auditLogging": True, "interiorMasking": True, "humanVerification": True},
}

_INITIAL_STATE = {
    "dashboard": deepcopy(DASHBOARD),
    "cameras": deepcopy(CAMERAS),
    "alerts": deepcopy(ALERTS),
    "vehicles": deepcopy(VEHICLES),
    "incidents": deepcopy(INCIDENTS),
    "incidentSummary": deepcopy(INCIDENT_SUMMARY),
    "cleanliness": deepcopy(CLEANLINESS),
    "reports": deepcopy(REPORTS),
    "residents": deepcopy(RESIDENTS),
    "residentSummary": deepcopy(RESIDENT_SUMMARY),
    "settings": deepcopy(SETTINGS),
}


def reset_all():
    DASHBOARD.clear()
    DASHBOARD.update(deepcopy(_INITIAL_STATE["dashboard"]))
    for target, name in (
        (CAMERAS, "cameras"),
        (ALERTS, "alerts"),
        (VEHICLES, "vehicles"),
        (INCIDENTS, "incidents"),
        (RESIDENTS, "residents"),
    ):
        target[:] = deepcopy(_INITIAL_STATE[name])
    INCIDENT_SUMMARY.clear()
    INCIDENT_SUMMARY.update(deepcopy(_INITIAL_STATE["incidentSummary"]))
    CLEANLINESS.clear()
    CLEANLINESS.update(deepcopy(_INITIAL_STATE["cleanliness"]))
    REPORTS.clear()
    REPORTS.update(deepcopy(_INITIAL_STATE["reports"]))
    RESIDENT_SUMMARY.clear()
    RESIDENT_SUMMARY.update(deepcopy(_INITIAL_STATE["residentSummary"]))
    SETTINGS.clear()
    SETTINGS.update(deepcopy(_INITIAL_STATE["settings"]))


def filter_vehicles(search="", category="All"):
    query = (search or "").lower()
    result = []
    for vehicle in VEHICLES:
        if category != "All" and vehicle["category"] != category:
            continue
        if query and query not in vehicle["plate"].lower() and query not in vehicle["person"].lower():
            continue
        result.append(vehicle)
    return result


def find_incident(incident_id):
    return next((item for item in INCIDENTS if item["id"] == incident_id), None)


def update_incident(incident, changes):
    for key, value in changes.items():
        if value is not None:
            incident[key] = value
    return incident


def update_settings(changes):
    for rule_change in changes.get("rules") or []:
        rule = next((item for item in SETTINGS["rules"] if item["id"] == rule_change["id"]), None)
        if rule is not None:
            rule["enabled"] = rule_change["enabled"]
    for notification_change in changes.get("notifications") or []:
        notification = next((item for item in SETTINGS["notifications"] if item["id"] == notification_change["id"]), None)
        if notification is not None:
            notification["enabled"] = notification_change["enabled"]
    privacy = changes.get("privacy") or {}
    for key, value in privacy.items():
        if key in SETTINGS["privacy"]:
            SETTINGS["privacy"][key] = value
    if changes.get("retention") is not None:
        SETTINGS["privacy"]["retention"] = changes["retention"]
    return SETTINGS
