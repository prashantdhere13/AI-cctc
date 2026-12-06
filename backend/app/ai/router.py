from fastapi import APIRouter, File, HTTPException, UploadFile

from app import db
from app.ai.engine import decode_image, engine, normalize_features
from app.schemas import AIFeaturesUpdate, SourceRequest

router = APIRouter()

CAPABILITIES = [
    "YOLOv11 Object Detection",
    "Number Plate Detection",
    "OCR Recognition",
    "Vehicle Tracking",
    "Garbage Detection Model",
    "Person Tracking",
]


def current_features() -> dict:
    with db.SessionLocal() as session:
        return normalize_features(db.get_state(session, "aiFeatures", {}))


def feature_payload() -> dict:
    features = current_features()
    return {
        "enabled": all(features.values()),
        "features": features,
        "capabilities": CAPABILITIES,
    }


@router.get("/status")
def status():
    return engine.status()


@router.get("/features")
def features():
    return feature_payload()


@router.patch("/features")
def update_features(payload: AIFeaturesUpdate):
    with db.SessionLocal() as session:
        current = normalize_features(db.get_state(session, "aiFeatures", {}))
        current.update(payload.model_dump(exclude_none=True))
        db.set_state(session, "aiFeatures", current)
        session.commit()
    return feature_payload()


@router.post("/features/enable-all")
def enable_all_features():
    with db.SessionLocal() as session:
        db.set_state(session, "aiFeatures", {key: True for key in normalize_features({})})
        session.commit()
    return feature_payload()


@router.post("/detect")
async def detect(file: UploadFile = File(...)):
    try:
        frame = decode_image(await file.read())
        return engine.analyze(frame, features=current_features())
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/track")
async def track(file: UploadFile = File(...)):
    try:
        frame = decode_image(await file.read())
        return engine.analyze(frame, track=True, features=current_features())
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/process-source")
def process_source(payload: SourceRequest):
    try:
        return engine.process_source(
            payload.source,
            payload.maxFrames,
            features=current_features(),
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
