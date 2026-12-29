"""API de predição. Só precisa de numpy em produção."""
import json
from pathlib import Path

import numpy as np
from fastapi import FastAPI
from fastapi.responses import FileResponse
from typing import Annotated

from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
W = np.load(ROOT / "model" / "digits.npz")
METRICS = json.loads((ROOT / "model" / "metrics.json").read_text())

app = FastAPI(title="Reconhecedor de dígitos")


class Image(BaseModel):
    pixels: list[Annotated[float, Field(allow_inf_nan=False)]] = Field(min_length=64, max_length=64, description="8x8, valores de 0 a 1")


def predict_proba(pixels):
    x = np.clip(np.asarray(pixels, dtype=float), 0, 1)
    hidden = np.maximum(0, x @ W["w1"] + W["b1"])
    logits = hidden @ W["w2"] + W["b2"]
    exp = np.exp(logits - logits.max())
    return exp / exp.sum()


@app.get("/api/health")
def health():
    return {"status": "ok", **METRICS}


@app.post("/api/predict")
def predict(image: Image):
    p = predict_proba(image.pixels)
    return {"digit": int(p.argmax()), "confidence": float(p.max()), "probabilities": p.tolist()}


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(ROOT / "public" / "index.html")
