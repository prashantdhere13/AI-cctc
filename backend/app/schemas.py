from typing import Any, Literal

from pydantic import BaseModel, Field


class IncidentUpdate(BaseModel):
    status: Literal["Open", "Under Review", "Resolved", "Dismissed"] | None = None
    assignedTo: str | None = None


class VehicleUpdate(BaseModel):
    category: str | None = None
    person: str | None = None
    verified: bool | None = None


class CameraUpdate(BaseModel):
    name: str | None = None
    location: str | None = None
    type: str | None = None
    status: str | None = None
    address: str | None = None
    connection: str | None = None
    streamUrl: str | None = None


class CameraCreate(BaseModel):
    name: str
    location: str
    type: str
    status: str = "Online"
    address: str
    connection: str = "RTSP (via NVR)"
    streamUrl: str | None = None


class DetectionZonePoint(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)


class DetectionZoneUpdate(BaseModel):
    enabled: bool
    points: list[DetectionZonePoint] = []


class ResidentCreate(BaseModel):
    id: str | None = None
    name: str
    tower: str
    flat: str
    display: str | None = None
    plate: str = ""
    parking: str = ""
    status: str = "Active"
    role: str = "Owner"
    phone: str = ""
    email: str = ""
    memberSince: str = ""
    vehicles: list[dict[str, Any]] = []
    parkingSlots: list[dict[str, Any]] = []
    permissions: dict[str, Any] = {"residentAccess": "Allowed", "visitorApproval": "Required"}


class ResidentImport(BaseModel):
    residents: list[ResidentCreate] = []


class ResidentUpdate(BaseModel):
    name: str | None = None
    tower: str | None = None
    flat: str | None = None
    display: str | None = None
    plate: str | None = None
    parking: str | None = None
    status: str | None = None
    role: str | None = None
    phone: str | None = None
    email: str | None = None
    memberSince: str | None = None
    vehicles: list[dict[str, Any]] | None = None
    parkingSlots: list[dict[str, Any]] | None = None
    permissions: dict[str, Any] | None = None


class ToggleUpdate(BaseModel):
    id: str
    enabled: bool


class NotificationRecipient(BaseModel):
    id: str | None = None
    label: str
    value: str
    kind: str = "All alerts"
    enabled: bool = True


class NotificationRecipientsUpdate(BaseModel):
    emails: list[NotificationRecipient] = []
    whatsapp: list[NotificationRecipient] = []


class NotificationTestSend(BaseModel):
    subject: str | None = None
    message: str
    kind: str | None = "System"
    channel: str | None = None
    to: str | None = None


class NotificationContactsUpdate(BaseModel):
    email: str | None = None
    whatsapp: str | None = None
    emailEnabled: bool | None = None
    whatsappEnabled: bool | None = None


class SmtpConfigUpdate(BaseModel):
    enabled: bool | None = None
    host: str | None = None
    port: int | None = None
    username: str | None = None
    password: str | None = None
    security: str | None = None
    fromAddress: str | None = None
    timeout: int | None = None


class SmtpTestRequest(BaseModel):
    to: str | None = None


class ReportScheduleUpdate(BaseModel):
    enabled: bool | None = None
    name: str | None = None
    frequency: str | None = None
    day: str | None = None
    time: str | None = None
    audience: str | None = None
    sections: dict[str, bool] | None = None


class SettingsUpdate(BaseModel):
    rules: list[ToggleUpdate] | None = None
    notifications: list[ToggleUpdate] | None = None
    notificationContacts: NotificationContactsUpdate | None = None
    smtpConfig: SmtpConfigUpdate | None = None
    privacy: dict[str, Any] | None = None
    retention: str | None = None


class UserCreate(BaseModel):
    name: str
    email: str
    role: str
    password: str


class UserUpdate(BaseModel):
    name: str | None = None
    role: str | None = None
    active: bool | None = None
    password: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str


class LoginResponse(BaseModel):
    accessToken: str
    tokenType: str
    expiresIn: int
    user: dict[str, str]


class SourceRequest(BaseModel):
    source: str
    maxFrames: int = 30


class ThrowingCalibrationUpdate(BaseModel):
    floorCount: int | None = Field(default=None, ge=1, le=40)
    windowCount: int | None = Field(default=None, ge=1, le=20)
    topFloor: int | None = None
    facade: dict[str, float] | None = None
    groundY: float | None = Field(default=None, ge=0, le=1)


class AIFeaturesUpdate(BaseModel):
    objectDetection: bool | None = None
    plateDetection: bool | None = None
    ocr: bool | None = None
    vehicleTracking: bool | None = None
    garbageDetection: bool | None = None
    personTracking: bool | None = None
