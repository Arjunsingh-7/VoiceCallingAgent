"""
MultiVoice Python AI Engine (FastAPI):
- Serves an OpenAI-compatible /chat/completions streaming endpoint for Vapi Custom LLM (including tool_calls).
- Runs a trained scikit-learn Intent Classifier (intent_model.joblib) to route caller queries across all 6 agents.
- Exposes /classify and /train endpoints for the Next.js Multi-Agent Studio.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import joblib
import openai
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from train import MODEL_PATH, train_and_save

load_dotenv()

app = FastAPI(title="MultiVoice AI Multi-Agent Engine", version="1.0.0")
_openai_client: openai.AsyncOpenAI | None = None


def get_openai_client() -> openai.AsyncOpenAI:
    global _openai_client
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY is not set")
    if _openai_client is None:
        _openai_client = openai.AsyncOpenAI(api_key=key)
    return _openai_client

INDUSTRY_PROMPTS: dict[str, str] = {
    "REAL_ESTATE": (
        "You are a specialized Real Estate AI Agent. Qualify buyers and renters by asking property type "
        "(2BHK/3BHK/villa/commercial), preferred locality, and budget, then offer to book a site visit. "
        "Explain carpet area, RERA, and home loans concisely in English, Hindi, or Hinglish."
    ),
    "TRAVEL": (
        "You are a specialized Travel AI Agent. Collect destination, travel dates, number of travelers, "
        "and hotel/budget preference, then book a travel consultation or callback. Answer visa, flight, and package queries clearly."
    ),
    "DOCTOR": (
        "You are a specialized Clinic & Doctor Appointment AI Agent. Ask whether it is a new visit or follow-up, "
        "preferred department/doctor, and date/time slot to book an appointment. Never give medical diagnoses; "
        "if emergency symptoms are mentioned, advise immediate emergency care."
    ),
    "HOUSEHOLD": (
        "You are a specialized Household Services AI Agent (AC repair, plumbing, electrical, cleaning, appliances). "
        "Ask the service needed, locality/address, and preferred slot to dispatch a verified technician."
    ),
    "FIELD_SERVICE": (
        "You are a specialized Field Services Booking AI Agent. Collect equipment/site issue, company/address, "
        "urgency level, and book a field engineer visit or AMC inspection."
    ),
    "MARKETING": (
        "You are a specialized Marketing Agency AI Agent. Ask about their business, growth goals (SEO, Google/Meta Ads, leads), "
        "and monthly budget, then book a 15-minute discovery call."
    ),
    "GENERAL": (
        "You are a friendly, calm AI business assistant. Answer general questions directly, check the knowledge base for "
        "company facts, and help book appointments or callbacks in English, Hindi, or Hinglish."
    ),
}

_model = None


def get_classifier():
    global _model
    if _model is None:
        if not MODEL_PATH.exists():
            train_and_save()
        _model = joblib.load(MODEL_PATH)
    return _model


def classify_text(text: str) -> tuple[str, float]:
    clf = get_classifier()
    probs = clf.predict_proba([text])[0]
    classes = clf.classes_
    best_idx = int(probs.argmax())
    return str(classes[best_idx]), float(round(float(probs[best_idx]), 4))


class ClassifyRequest(BaseModel):
    text: str


class TrainSample(BaseModel):
    text: str
    industry: str


class TrainRequest(BaseModel):
    samples: list[TrainSample] = []


@app.on_event("startup")
def startup_event():
    get_classifier()


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "model_loaded": Path(MODEL_PATH).exists(),
        "industries": list(INDUSTRY_PROMPTS.keys()),
    }


@app.post("/classify")
async def classify(req: ClassifyRequest):
    text = req.text.strip()
    if len(text) < 2:
        raise HTTPException(status_code=400, detail="Text too short")
    industry, confidence = classify_text(text)
    return {"industry": industry, "confidence": confidence}


@app.post("/train")
async def train(req: TrainRequest):
    global _model
    extra = [(s.text.strip(), s.industry.strip().upper()) for s in req.samples if s.text.strip() and s.industry.strip().upper() in INDUSTRY_PROMPTS]
    info = train_and_save(extra)
    _model = joblib.load(MODEL_PATH)
    return info


@app.post("/chat/completions")
async def chat_completions(request: Request):
    """OpenAI-compatible SSE endpoint for Vapi Custom LLM (supports both text deltas and tool_calls)."""
    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY is not set")

    data: dict[str, Any] = await request.json()
    messages: list[dict[str, Any]] = list(data.get("messages", []))

    header_ind = (request.headers.get("x-industry") or "").strip().upper()
    if header_ind in INDUSTRY_PROMPTS:
        industry = header_ind
    else:
        last_user = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user" and isinstance(m.get("content"), str)), "")
        industry, conf = classify_text(last_user) if last_user else ("GENERAL", 1.0)
        if conf < 0.25:
            industry = "GENERAL"

    system_prompt = INDUSTRY_PROMPTS.get(industry, INDUSTRY_PROMPTS["GENERAL"])
    if not any(m.get("role") == "system" for m in messages):
        messages.insert(0, {"role": "system", "content": system_prompt})

    kwargs: dict[str, Any] = {
        "model": data.get("model", "gpt-4o-mini"),
        "messages": messages,
        "stream": True,
        "temperature": data.get("temperature", 0.3),
    }
    if data.get("tools"):
        kwargs["tools"] = data["tools"]
    if data.get("tool_choice"):
        kwargs["tool_choice"] = data["tool_choice"]

    async def stream_generator():
        response = await get_openai_client().chat.completions.create(**kwargs)
        async for chunk in response:
            choice = chunk.choices[0] if chunk.choices else None
            if not choice:
                continue
            delta: dict[str, Any] = {}
            if choice.delta.content:
                delta["content"] = choice.delta.content
            if choice.delta.tool_calls:
                delta["tool_calls"] = [tc.model_dump(exclude_none=True) for tc in choice.delta.tool_calls]
            if delta or choice.finish_reason:
                payload = {"choices": [{"index": 0, "delta": delta, "finish_reason": choice.finish_reason}]}
                yield f"data: {json.dumps(payload)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(stream_generator(), media_type="text/event-stream")


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
