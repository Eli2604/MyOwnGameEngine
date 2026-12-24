"""Minimal Ollama HTTP client (stdlib only) plus per-task option handling."""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any

from db import ActionError

OLLAMA_URL = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
if not OLLAMA_URL.startswith("http"):
    OLLAMA_URL = "http://" + OLLAMA_URL
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen3-coder:30b")
KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "5m")
DEFAULT_NUM_PREDICT = int(os.getenv("OLLAMA_NUM_PREDICT", "2048"))
DEFAULT_TEMPERATURE = float(os.getenv("OLLAMA_TEMPERATURE", "0.2"))
# Unset = use the model's own context size (e.g. a Modelfile's num_ctx); don't shrink it.
DEFAULT_NUM_CTX = int(os.environ["OLLAMA_NUM_CTX"]) if os.getenv("OLLAMA_NUM_CTX") else None
REQUEST_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "900"))

OPTION_LIMITS = {
    "num_predict": (1, 32768),
    "temperature": (0.0, 2.0),
    "num_ctx": (512, 262144),
}


def resolve_options(params: dict[str, Any], base: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge explicit num_predict/temperature/num_ctx over base (or defaults), validated."""
    if base is None:
        base = {"num_predict": DEFAULT_NUM_PREDICT, "temperature": DEFAULT_TEMPERATURE}
        if DEFAULT_NUM_CTX:
            base["num_ctx"] = DEFAULT_NUM_CTX
    options = dict(base)
    for name, (low, high) in OPTION_LIMITS.items():
        if params.get(name) is None:
            continue
        value = params[name]
        try:
            value = float(value) if name == "temperature" else int(value)
        except (TypeError, ValueError):
            raise ActionError(f"{name} must be a number between {low} and {high}")
        if not low <= value <= high:
            raise ActionError(f"{name} must be between {low} and {high}, got {value}")
        options[name] = value
    return options


def get(path: str) -> dict[str, Any]:
    req = urllib.request.Request(f"{OLLAMA_URL}{path}", method="GET")
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def post(path: str, payload: dict[str, Any], timeout: int = 60) -> dict[str, Any]:
    req = urllib.request.Request(f"{OLLAMA_URL}{path}", data=json.dumps(payload).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as response:
        body = response.read().decode("utf-8")
    return json.loads(body.splitlines()[-1]) if body.strip() else {}


def chat(model: str, messages: list[dict[str, str]], options: dict[str, Any],
         fmt: str | None = None) -> dict[str, Any]:
    """Non-streaming /api/chat call. Returns {"content": str, "metrics": {...}}."""
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": False,
        "keep_alive": KEEP_ALIVE,
        "options": options,
    }
    if fmt:
        payload["format"] = fmt
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as response:
        result = json.loads(response.read().decode("utf-8"))

    def ms(key: str) -> float | None:
        value = result.get(key)
        return round(value / 1e6, 1) if isinstance(value, (int, float)) else None

    return {
        "content": result.get("message", {}).get("content", ""),
        "metrics": {
            "eval_count": result.get("eval_count"),
            "prompt_eval_count": result.get("prompt_eval_count"),
            "total_duration_ms": ms("total_duration"),
            "eval_duration_ms": ms("eval_duration"),
            "prompt_eval_duration_ms": ms("prompt_eval_duration"),
            "load_duration_ms": ms("load_duration"),
        },
    }
