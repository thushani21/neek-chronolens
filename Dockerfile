# ChronoLens backend — FastAPI + PyTorch (CPU) + the Claude clarification agent.
# Works as-is on Hugging Face Spaces (Docker SDK), Render, Railway, or Fly.io.
FROM python:3.11-slim

WORKDIR /app

# System libs Pillow/torch/opencv (via grad-cam) need to load and decode images.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

# CPU-only torch/torchvision wheels first — the default PyPI wheels pull in CUDA
# libraries that are unnecessary here and blow past most free-tier image/RAM limits.
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ backend/
COPY agent/ agent/
COPY model/ model/

# Hugging Face Spaces (Docker SDK) expects the app on port 7860; Render/Railway/Fly
# inject their own $PORT at runtime, which this picks up instead.
ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT}"]
