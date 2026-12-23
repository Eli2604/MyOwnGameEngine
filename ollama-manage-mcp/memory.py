"""Memory guard: run a model only if it fits in free RAM, else fall back to a smaller one.

A local model that does not fit pushes the machine into swap (and the other programs with it).
Before a task runs, the worker asks `fit_model(model)`:
  - a model already loaded in Ollama (/api/ps) is used as is;
  - a model whose size is unknown (not installed, or a fake in tests) is used as is;
  - otherwise it is used if its size x OLLAMA_MEM_FACTOR + OLLAMA_MEM_RESERVE_GB fits in free RAM;
  - if not, the first model of OLLAMA_FALLBACK_MODELS (installed and fitting) is used instead;
  - if none fits, the smallest installed fallback is used, with a note saying so.
OLLAMA_MEMORY_GUARD=0 turns the guard off. Stdlib only.
"""
from __future__ import annotations

import ctypes
import os
import sys
from typing import Any

import ollama_api

GB = 1024 ** 3


def _env_list(name: str, default: str) -> list[str]:
    return [m.strip() for m in os.getenv(name, default).split(",") if m.strip()]


def enabled() -> bool:
    return os.getenv("OLLAMA_MEMORY_GUARD", "1") not in ("0", "false", "no", "off")


def fallbacks() -> list[str]:
    return _env_list("OLLAMA_FALLBACK_MODELS", "qwen2.5-coder:7b,qwen2.5-coder:3b,qwen2.5-coder:1.5b")


def factor() -> float:
    return float(os.getenv("OLLAMA_MEM_FACTOR", "1.15"))


def reserve_bytes() -> int:
    return int(float(os.getenv("OLLAMA_MEM_RESERVE_GB", "1.0")) * GB)


def free_bytes() -> int | None:
    """Free physical memory in bytes, or None if it can't be read on this system."""
    try:
        if sys.platform == "win32":
            class MemoryStatus(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                            ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                            ("ullTotalPageFile", ctypes.c_ulonglong),
                            ("ullAvailPageFile", ctypes.c_ulonglong),
                            ("ullTotalVirtual", ctypes.c_ulonglong),
                            ("ullAvailVirtual", ctypes.c_ulonglong),
                            ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            status = MemoryStatus()
            status.dwLength = ctypes.sizeof(MemoryStatus)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
                return int(status.ullAvailPhys)
            return None
        with open("/proc/meminfo", encoding="ascii") as f:
            for line in f:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) * 1024
    except Exception:
        return None
    return None


def installed() -> dict[str, int]:
    """name -> size in bytes of the installed models ({} if Ollama can't be asked)."""
    try:
        tags = ollama_api.get("/api/tags")
    except Exception:
        return {}
    return {m.get("name"): int(m.get("size") or 0) for m in tags.get("models", []) if m.get("name")}


def loaded() -> dict[str, int]:
    """name -> size of the models loaded in Ollama now ({} if unknown)."""
    try:
        ps = ollama_api.get("/api/ps")
    except Exception:
        return {}
    return {m.get("name"): int(m.get("size") or 0) for m in ps.get("models", []) if m.get("name")}


def need_bytes(size: int) -> int:
    return int(size * factor()) + reserve_bytes()


def _names(name: str) -> tuple[str, ...]:
    return (name, name + ":latest") if ":" not in name else (name,)


def fit_model(model: str) -> tuple[str, str | None]:
    """(model to use, a note if it was changed or could not be checked; None if used as asked)."""
    if not enabled():
        return model, None
    now_loaded = loaded()
    if any(n in now_loaded for n in _names(model)):
        return model, None
    sizes = installed()
    size = next((sizes[n] for n in _names(model) if n in sizes), None)
    if not size:
        return model, None
    free = free_bytes()
    if free is None:
        return model, None
    # a loaded model this one would replace frees its memory too (Ollama unloads idle ones)
    if need_bytes(size) <= free:
        return model, None
    options = [(n, sizes[n]) for f in fallbacks() for n in _names(f) if n in sizes and n != model]
    for name, fsize in options:
        if need_bytes(fsize) <= free or any(n in now_loaded for n in _names(name)):
            return name, (f"memory guard: {model} needs ~{need_bytes(size) / GB:.1f} GB, "
                          f"{free / GB:.1f} GB free; ran {name} instead")
    if options:
        name = min(options, key=lambda o: o[1])[0]
        return name, (f"memory guard: {model} needs ~{need_bytes(size) / GB:.1f} GB, "
                      f"{free / GB:.1f} GB free and no fallback fits; ran the smallest, {name}")
    return model, (f"memory guard: {model} needs ~{need_bytes(size) / GB:.1f} GB, "
                   f"{free / GB:.1f} GB free and no fallback is installed; ran it anyway")


def report() -> dict[str, Any]:
    free = free_bytes()
    return {"guard": enabled(), "free_gb": round(free / GB, 1) if free is not None else None,
            "loaded": {n: round(s / GB, 1) for n, s in loaded().items()},
            "fallbacks": fallbacks(), "factor": factor(),
            "reserve_gb": round(reserve_bytes() / GB, 1)}


def unload(model: str | None = None) -> dict[str, Any]:
    """Unload one model (or every loaded one) from Ollama's memory; returns what was unloaded."""
    names = [model] if model else list(loaded())
    done, errors = [], {}
    for name in names:
        try:
            ollama_api.post("/api/generate", {"model": name, "keep_alive": 0})
            done.append(name)
        except Exception as exc:
            errors[name] = f"{type(exc).__name__}: {exc}"
    return {"unloaded": done, "errors": errors}
