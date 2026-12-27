"""Where agents spend tokens on tool calls, and what of it the local model could take over.

Reads Claude Code transcripts (the main session and its subagents: *.jsonl under a projects
folder), groups every tool call into a category, and reports per category: calls, the output
tokens the agent spent writing those calls, and the size of what came back (characters, which
the agent then carries in its context). Categories that a local model can do (drafting tests,
docs or small functions; summarising long logs) are marked as candidates. It also adds what the
local model did (ollama_manage's own totals from its SQLite database), so the report shows the
saving so far next to what is still left on the table.

    python scripts/tool_usage.py [--projects DIR] [--days N] [--out DIR]

Writes tool-usage-<date>.json and .md to --out (default: <data dir>/reports) and prints the
markdown. Reads only; changes nothing.
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from db import data_dir, db_path  # noqa: E402

CHARS_PER_TOKEN = 4  # a rough rule for code and English
IMAGE_TOKENS = 1600  # what a picture read back costs the agent (~1280x720), not its base64's length
LARGE_READ_CHARS = 20000

# (category, test on the call) in order; the first that matches wins.
BASH_KINDS = [
    ("bash: run tests", re.compile(r"node\s+--test|pytest|npm\s+(run\s+)?test|vitest")),
    ("bash: git", re.compile(r"^\s*(cd [^&;]+(&&|;)\s*)?git\b")),
    ("bash: search/list", re.compile(r"\b(grep|rg|find|ls|wc|head|tail|cat|sed -n)\b")),
    ("bash: node script", re.compile(r"\bnode\b")),
    ("bash: python", re.compile(r"\bpython\b")),
]

# What a local model could take over, and how (shown in the report).
CANDIDATES = {
    "write: test file": "draft the test from a spec (submit with FILE: blocks), the agent reviews",
    "write: docs": "draft docs and plan text from bullet points",
    "edit: docs": "rewrite doc paragraphs from bullet points",
    "bash: run tests": "summarise long test output to the failing tests only",
    "read: large file": "summarise a large file to what the task needs",
}


def categorize(name: str, inp: dict) -> str:
    if name in ("Bash", "PowerShell"):
        cmd = str(inp.get("command", ""))
        for cat, rx in BASH_KINDS:
            if rx.search(cmd):
                return cat
        return "bash: other"
    path = str(inp.get("file_path", ""))
    if name == "Write":
        if re.search(r"(^|[\\/])test[\\/]|\.test\.|test_", path):
            return "write: test file"
        if path.endswith(".md"):
            return "write: docs"
        return "write: code"
    if name == "Edit":
        if path.endswith(".md") or "planSync.data" in path:
            return "edit: docs"
        return "edit: code"
    if name == "Read":
        return "read"
    if name.startswith("mcp__ollama"):
        return "ollama_manage"
    return name.lower()


def result_size(body) -> tuple[int, int]:
    """(characters of text, pictures) in a tool result: a picture counts as IMAGE_TOKENS, not by
    its base64 (a 1280x720 PNG is ~1 MB of base64 but ~1600 tokens to the model)."""
    if isinstance(body, str):
        return len(body), 0
    if isinstance(body, list):
        chars = images = 0
        for b in body:
            if isinstance(b, dict) and b.get("type") == "image":
                images += 1
            elif isinstance(b, dict) and b.get("type") == "text":
                chars += len(b.get("text") or "")
            else:
                chars += len(json.dumps(b))
        return chars, images
    return len(json.dumps(body or "")), 0


def transcripts(root: Path, since: datetime | None):
    for p in root.rglob("*.jsonl"):
        if since and datetime.fromtimestamp(p.stat().st_mtime, timezone.utc) < since:
            continue
        yield p


def scan(root: Path, since: datetime | None) -> dict:
    cats: dict[str, dict] = defaultdict(lambda: {"calls": 0, "out_tokens": 0, "result_chars": 0})
    seen_msgs: set[str] = set()
    large: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # path -> [reads, chars]
    totals = {"files": 0, "assistant_messages": 0, "output_tokens": 0,
              "input_tokens": 0, "cache_read_tokens": 0, "cache_write_tokens": 0}
    for path in transcripts(root, since):
        totals["files"] += 1
        pending: dict[str, tuple[str, str]] = {}  # tool_use id -> (category, file path)
        with path.open(encoding="utf-8", errors="replace") as f:
            for line in f:
                try:
                    rec = json.loads(line)
                except ValueError:
                    continue
                msg = rec.get("message") or {}
                content = msg.get("content")
                if rec.get("type") == "assistant" and isinstance(content, list):
                    uses = [c for c in content if c.get("type") == "tool_use"]
                    mid = msg.get("id")
                    usage = msg.get("usage") or {}
                    out = 0
                    if mid and mid not in seen_msgs:  # one message is logged once per block
                        seen_msgs.add(mid)
                        totals["assistant_messages"] += 1
                        out = usage.get("output_tokens") or 0
                        totals["output_tokens"] += out
                        totals["input_tokens"] += usage.get("input_tokens") or 0
                        totals["cache_read_tokens"] += usage.get("cache_read_input_tokens") or 0
                        totals["cache_write_tokens"] += usage.get("cache_creation_input_tokens") or 0
                    for c in uses:
                        cat = categorize(c.get("name", ""), c.get("input") or {})
                        pending[c.get("id")] = (cat, str((c.get("input") or {}).get("file_path", "")))
                        cats[cat]["calls"] += 1
                        # the call's own text, as tokens: the part of the output spent on it
                        cats[cat]["out_tokens"] += len(json.dumps(c.get("input") or {})) // CHARS_PER_TOKEN
                elif rec.get("type") == "user" and isinstance(content, list):
                    for c in content:
                        if c.get("type") != "tool_result":
                            continue
                        got = pending.pop(c.get("tool_use_id"), None)
                        if got is None:
                            continue
                        cat, fpath = got
                        chars, images = result_size(c.get("content"))
                        size = chars + images * IMAGE_TOKENS * CHARS_PER_TOKEN
                        if cat == "read" and images:
                            cats["read: image"]["calls"] += 1
                            cats["read: image"]["result_chars"] += size
                            cats["read"]["calls"] -= 1
                        elif cat == "read" and size > LARGE_READ_CHARS:
                            cats["read: large file"]["calls"] += 1
                            cats["read: large file"]["result_chars"] += size
                            cats["read"]["calls"] -= 1
                            large[fpath][0] += 1
                            large[fpath][1] += size
                        else:
                            cats[cat]["result_chars"] += size
    top = sorted(large.items(), key=lambda kv: -kv[1][1])[:15]
    return {"totals": totals, "categories": dict(cats),
            "large_files": [{"path": p, "reads": n, "tokens": ch // CHARS_PER_TOKEN} for p, (n, ch) in top]}


def local_totals(since: datetime | None) -> dict:
    """What the local model did: answers, tokens generated and read, time, speed."""
    path = db_path()
    if not path.exists():
        return {}
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    where, args = "WHERE role='assistant' AND eval_count IS NOT NULL", []
    if since:
        where += " AND created_at >= ?"
        args.append(since.isoformat())
    r = conn.execute(f"""SELECT COUNT(*) n, SUM(eval_count) gen, SUM(prompt_eval_count) read,
                         SUM(eval_duration_ms) ms FROM turns {where}""", args).fetchone()
    conn.close()
    gen, ms = r["gen"] or 0, r["ms"] or 0
    return {"answers": r["n"], "tokens_generated": gen, "tokens_read": r["read"] or 0,
            "generation_s": round(ms / 1000, 1),
            "tokens_per_second": round(gen / (ms / 1000), 1) if ms else None}


def markdown(rep: dict) -> str:
    t, L = rep["totals"], rep.get("local") or {}
    rows = sorted(rep["categories"].items(), key=lambda kv: -(kv[1]["out_tokens"] + kv[1]["result_chars"] // CHARS_PER_TOKEN))
    out = [f"# Tool-call analysis, {rep['date']}" + (f" (last {rep['days']} days)" if rep["days"] else ""), "",
           f"{t['files']} transcripts, {t['assistant_messages']} agent messages: "
           f"{t['output_tokens']:,} output tokens, {t['input_tokens'] + t['cache_write_tokens']:,} input "
           f"tokens written, {t['cache_read_tokens']:,} cache reads.", ""]
    if L:
        out += [f"**Done locally:** {L['answers']} answers, {L['tokens_generated']:,} tokens generated "
                f"({L['tokens_per_second']} tok/s), {L['tokens_read']:,} read.", ""]
    out += ["| Category | Calls | Tokens writing the calls | Tokens returned (≈) | Local candidate |",
            "|---|---:|---:|---:|---|"]
    for cat, v in rows:
        out.append(f"| {cat} | {v['calls']} | {v['out_tokens']:,} | {v['result_chars'] // CHARS_PER_TOKEN:,} | "
                   f"{CANDIDATES.get(cat, '')} |")
    cand = [(c, rep["categories"][c]) for c in CANDIDATES if c in rep["categories"]]
    if cand:
        out += ["", "## Could go local", ""]
        for c, v in sorted(cand, key=lambda kv: -(kv[1]["out_tokens"] + kv[1]["result_chars"] // CHARS_PER_TOKEN)):
            out.append(f"- **{c}**: {v['calls']} calls, ~{v['out_tokens'] + v['result_chars'] // CHARS_PER_TOKEN:,} "
                       f"tokens: {CANDIDATES[c]}.")
    if rep.get("large_files"):
        out += ["", "## Large files read whole (digest them instead)", "",
                "| File | Reads | Tokens returned (≈) |", "|---|---:|---:|"]
        for x in rep["large_files"]:
            out.append(f"| {x['path']} | {x['reads']} | {x['tokens']:,} |")
    return "\n".join(out) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--projects", default=str(Path.home() / ".claude" / "projects"))
    ap.add_argument("--days", type=float, default=None)
    ap.add_argument("--out", default=str(data_dir() / "reports"))
    a = ap.parse_args()
    since = datetime.now(timezone.utc) - timedelta(days=a.days) if a.days else None
    rep = scan(Path(a.projects), since)
    rep.update(date=datetime.now().strftime("%Y-%m-%d %H:%M"), days=a.days, local=local_totals(since))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    stem = f"tool-usage-{datetime.now():%Y-%m-%d}"
    (out / f"{stem}.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    md = markdown(rep)
    (out / f"{stem}.md").write_text(md, encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(md)
    print(f"(written: {out / stem}.json/.md)")


if __name__ == "__main__":
    main()
