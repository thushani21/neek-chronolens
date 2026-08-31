# backend/main.py
import hashlib

from fastapi import FastAPI, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image
import io

from model.inference import predict_decade, decade_labels
from model.gradcam import get_gradcam_overlay
from agent.chronolens_agent import start_agent_session, continue_agent_session, get_historical_context

app = FastAPI(title="ChronoLens API")

# Allow the frontend (running on a different port) to call this backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten this to your actual frontend URL before real deployment
    allow_methods=["*"],
    allow_headers=["*"],
)

CONFIDENCE_THRESHOLD = 0.5  # matches what we used in the agent's own reasoning

# The frontend uploads the same photo to /predict and then again to /explain or
# /clarify/start, which was re-running the (3x TTA) model from scratch each time.
# Cache the last few results by image hash so we only pay for inference once per photo.
_predict_cache: dict[str, dict] = {}
_predict_cache_order: list[str] = []
_PREDICT_CACHE_SIZE = 16


def _cached_predict(image_bytes: bytes, image: Image.Image) -> dict:
    key = hashlib.sha1(image_bytes).hexdigest()
    if key in _predict_cache:
        return _predict_cache[key]

    probs = predict_decade(image)
    _predict_cache[key] = probs
    _predict_cache_order.append(key)
    if len(_predict_cache_order) > _PREDICT_CACHE_SIZE:
        oldest = _predict_cache_order.pop(0)
        _predict_cache.pop(oldest, None)
    return probs


@app.post("/predict")
async def predict(file: UploadFile):
    """
    Takes an uploaded photo, returns the decade probability distribution
    and whether confidence is high enough to skip the clarification agent.
    """
    image_bytes = await file.read()
    image = Image.open(io.BytesIO(image_bytes))

    probs = _cached_predict(image_bytes, image)
    predicted_decade = max(probs, key=probs.get)
    confidence = probs[predicted_decade]

    return {
        "probs": probs,
        "predicted_decade": predicted_decade,
        "confidence": confidence,
        "needs_clarification": confidence < CONFIDENCE_THRESHOLD
    }


@app.post("/explain")
async def explain(file: UploadFile):
    """
    For high-confidence predictions — returns the GradCAM overlay
    as a base64-encoded image the frontend can display directly.
    """
    import base64
    from PIL import Image as PILImage
    import numpy as np

    image_bytes = await file.read()
    image = Image.open(io.BytesIO(image_bytes))

    probs = _cached_predict(image_bytes, image)
    predicted_decade = max(probs, key=probs.get)
    predicted_index = decade_labels.index(predicted_decade)

    overlay = get_gradcam_overlay(image, predicted_index)

    # Convert the numpy image array into a base64 string for the frontend
    overlay_img = PILImage.fromarray((overlay * 255).astype('uint8') if overlay.max() <= 1 else overlay.astype('uint8'))
    buffer = io.BytesIO()
    overlay_img.save(buffer, format="PNG")
    overlay_base64 = base64.b64encode(buffer.getvalue()).decode('utf-8')

    return {
        "predicted_decade": predicted_decade,
        "confidence": probs[predicted_decade],
        "overlay_image_base64": overlay_base64,
        "context": get_historical_context(predicted_decade)
    }


class ClarifyStartRequest(BaseModel):
    probs: dict


@app.post("/clarify/start")
async def clarify_start(file: UploadFile):
    import base64
    image_bytes = await file.read()
    image_base64 = base64.b64encode(image_bytes).decode('utf-8')
    media_type = file.content_type or "image/jpeg"

    image = Image.open(io.BytesIO(image_bytes))
    probs = _cached_predict(image_bytes, image)

    result = start_agent_session(image_base64, media_type, probs)
    return result


class ClarifyContinueRequest(BaseModel):
    session_id: str
    user_answer: str


@app.post("/clarify/continue")
async def clarify_continue(req: ClarifyContinueRequest):
    """
    Continues an existing clarification session with the user's answer.
    """
    result = continue_agent_session(req.session_id, req.user_answer)
    return result


@app.get("/")
async def root():
    return {"status": "ChronoLens API is running"}