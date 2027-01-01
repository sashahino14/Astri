from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Literal

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
API_KEY = os.getenv("DEEPSEEK_API_KEY", "").strip()
BASE_URL = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
FAST_MODEL = os.getenv("DEEPSEEK_FAST_MODEL", "deepseek-chat").strip()
REASONING_MODEL = os.getenv("DEEPSEEK_REASONING_MODEL", "deepseek-reasoner").strip()
PROMPT_FILE = (BASE_DIR / os.getenv("SYSTEM_PROMPT_FILE", "prompt.md")).resolve()

SKILL_INSTRUCTIONS: dict[str, str] = {
    "paper-math": "Mode Paper Math actif : rédige les dérivations étape par étape avec notations claires.",
    "world-timezones": "Mode World Timezones actif : vérifie explicitement les décalages UTC et fuseaux horaires.",
    "chart-plotter": "Mode Chart Plotter actif : structure les séries numériques en tableaux ou données prêtes à tracer.",
}


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1)


class ChatStreamRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1)
    model: Literal["fast", "reasoning"] = "fast"
    skill: str | None = None


def load_system_prompt(skill: str | None) -> str:
    base_prompt = ""
    if PROMPT_FILE.exists():
        base_prompt = PROMPT_FILE.read_text(encoding="utf-8").strip()
    parts = [p for p in (base_prompt, SKILL_INSTRUCTIONS.get(skill or "", "")) if p]
    return "\n\n".join(parts)


def resolve_model(mode: Literal["fast", "reasoning"]) -> str:
    return REASONING_MODEL if mode == "reasoning" else FAST_MODEL


app = FastAPI(title="Astria Backend", version="0.1.0")


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "configured": bool(API_KEY),
        "models": {"fast": FAST_MODEL, "reasoning": REASONING_MODEL},
    }


@app.post("/api/chat/stream")
async def chat_stream(payload: ChatStreamRequest) -> StreamingResponse:
    if not API_KEY:
        raise HTTPException(status_code=500, detail="DEEPSEEK_API_KEY manquante dans .env")

    system_prompt = load_system_prompt(payload.skill)
    upstream_messages: list[dict[str, str]] = []
    if system_prompt:
        upstream_messages.append({"role": "system", "content": system_prompt})

    for msg in payload.messages[-30:]:
        upstream_messages.append({"role": msg.role, "content": msg.content})

    upstream_payload = {
        "model": resolve_model(payload.model),
        "messages": upstream_messages,
        "stream": True,
    }

    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    }

    async def event_generator():
        url = f"{BASE_URL}/chat/completions"
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=15.0)) as client:
                async with client.stream("POST", url, headers=headers, json=upstream_payload) as resp:
                    if resp.status_code >= 400:
                        err_body = (await resp.aread()).decode("utf-8", errors="replace")
                        err_event = json.dumps({"error": f"DeepSeek {resp.status_code}: {err_body[:300]}"})
                        yield f"data: {err_event}\n\n"
                        yield "data: [DONE]\n\n"
                        return

                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            yield "data: [DONE]\n\n"
                            return
                        try:
                            chunk = json.loads(raw)
                        except json.JSONDecodeError:
                            continue

                        choice = (chunk.get("choices") or [{}])[0]
                        delta = choice.get("delta") or {}
                        out_chunk = {
                            "delta": delta.get("content") or "",
                            "reasoning_content": delta.get("reasoning_content") or "",
                        }
                        if out_chunk["delta"] or out_chunk["reasoning_content"]:
                            yield f"data: {json.dumps(out_chunk, ensure_ascii=False)}\n\n"

            yield "data: [DONE]\n\n"
        except httpx.HTTPError as exc:
            yield f"data: {json.dumps({'error': f'Erreur réseau amont: {exc}'}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(BASE_DIR / "index.html")


app.mount("/", StaticFiles(directory=BASE_DIR), name="static")
