"""Read-only file access for `digest`: the local model reads a file so the agent does not have to.

Only files under the allowed roots are read (OLLAMA_MCP_READ_ROOTS, separated by os.pathsep;
default: the folder this server sits in, i.e. its repository, worktrees included), never a
secrets file, never more than OLLAMA_MCP_READ_MAX_CHARS characters in all. Nothing is written.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

from db import ActionError

HERE = Path(__file__).resolve().parent

# (names that hold secrets: never read, whatever the root)
SECRET = re.compile(
    r"(^|[\\/])(\.env(\..*)?|.*\.(pem|key|p12|pfx|kdbx)|id_(rsa|ed25519|ecdsa)(\.pub)?|"
    r"credentials(\.json)?|secrets?\.(json|ya?ml|toml)|mcp\.json|\.npmrc|\.netrc|\.git-credentials|"
    r"settings\.local\.json|\.claude\.json)$", re.I)


def roots() -> list[Path]:
    env = os.getenv("OLLAMA_MCP_READ_ROOTS")
    raw = env.split(os.pathsep) if env else [str(HERE.parent)]
    return [Path(r).expanduser().resolve() for r in raw if r.strip()]


def max_chars() -> int:
    return int(os.getenv("OLLAMA_MCP_READ_MAX_CHARS", "120000"))


def allowed(path: Path) -> bool:
    return any(path == r or r in path.parents for r in roots())


def read(paths: list[str], lines: str | None = None) -> list[dict]:
    """The files' text as [{path, text, chars}]; lines="a-b" keeps those lines (1-based)."""
    out, total = [], 0
    for raw in paths:
        p = Path(raw).expanduser()
        p = p.resolve()
        if SECRET.search(str(p)) or ".git" in p.parts:
            raise ActionError(f"{raw}: not read (a secrets or git-internal file)")
        if not allowed(p):
            raise ActionError(f"{raw}: outside the readable folders ({', '.join(map(str, roots()))}; "
                              "OLLAMA_MCP_READ_ROOTS sets them)")
        if not p.is_file():
            raise ActionError(f"{raw}: no such file")
        text = p.read_text(encoding="utf-8", errors="replace")
        if lines:
            m = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*", lines)
            if not m:
                raise ActionError('lines must be "first-last", e.g. "120-260"')
            a, b = int(m.group(1)), int(m.group(2))
            text = "\n".join(text.splitlines()[max(a - 1, 0):b])
        total += len(text)
        if total > max_chars():
            raise ActionError(f"too much to read at once ({total:,} > {max_chars():,} characters): "
                              "ask about fewer files or give lines")
        out.append({"path": str(p), "text": text, "chars": len(text)})
    return out
