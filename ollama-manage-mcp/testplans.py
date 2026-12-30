"""Test-plan runner: runs a package's test plan and fills in its Results. No model is used.

A package agent writes `test-plans/WP-<NAME>.md` (sections Where, How to test, How to verify,
Results). `testplan_run` reads the commands of How to test (one per line in a fenced block),
runs the allowed ones one after another in the plan's worktree (no shell: shlex + argument list),
parses the node:test summary (`ℹ pass N`, `ℹ fail N`) and checkDocLinks' `N broken`, compares
them with the Expected column of How to verify, writes the Results table and the Notes line back
into the plan (the rest of the file is kept byte for byte, its line endings included) and stores
the run in SQLite (`testplan_runs`).

Only commands on the allowlist run (RULES); anything with shell syntax, a browser or a URL is
refused and shown as "skipped: not allowed". One run at a time.
"""
from __future__ import annotations

import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import memory
from db import ActionError, db, dumps, loads, now

HERE = Path(__file__).resolve().parent
TAIL_LINES = 30
DEFAULT_TIMEOUT_S = 600
MEM_WAIT_S = 60.0
MEM_POLL_S = 5.0
NOTES_PREFIX = "Notes (failures' messages, anything odd):"
RESULTS_HEADER = ["| Command | Pass / fail | Counts or the key output line |", "|---|---|---|"]

# --------------------------------------------------------------------------------------------
# Where things are


def repo_root() -> Path:
    """The MyOwnGameEngine checkout (OLLAMA_MCP_REPO_ROOT; default: the folder above this server,
    or the main checkout when the server sits in one of its .claude/worktrees)."""
    env = os.getenv("OLLAMA_MCP_REPO_ROOT")
    if env:
        return Path(env).expanduser().resolve()
    root = HERE.parent
    parts = root.parts
    for i in range(len(parts) - 1):
        if parts[i] == ".claude" and parts[i + 1] == "worktrees":
            return Path(*parts[:i]).resolve()
    return root.resolve()


def plans_dir() -> Path:
    """The test-plans folder (OLLAMA_MCP_TESTPLANS_DIR; default: test-plans next to the repo)."""
    env = os.getenv("OLLAMA_MCP_TESTPLANS_DIR")
    return Path(env).expanduser().resolve() if env else repo_root().parent / "test-plans"


def min_free_bytes() -> int:
    return int(float(os.getenv("OLLAMA_MCP_TESTPLAN_MIN_FREE_GB", "4")) * memory.GB)


def plan_path(name: str) -> Path:
    stem = name[:-3] if name.lower().endswith(".md") else name
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", stem) or ".." in stem:
        raise ActionError(f"bad plan name '{name}': use e.g. WP-STUDS4")
    path = plans_dir() / f"{stem}.md"
    if not path.is_file():
        raise ActionError(f"no test plan {path}")
    return path


# --------------------------------------------------------------------------------------------
# Parsing a plan


@dataclass
class Plan:
    path: Path
    text: str
    lines: list[str]                 # with their line endings (keepends)
    newline: str
    bom: bool
    worktree: str | None = None
    branch: str | None = None
    sha: str | None = None
    commands: list[str] = field(default_factory=list)
    verify: list[dict[str, str]] = field(default_factory=list)
    results: list[dict[str, str]] = field(default_factory=list)
    notes: str | None = None


def _sections(lines: list[str]) -> list[tuple[str, int, int]]:
    """(heading text, first line index after the heading, end index) of each `## ` section."""
    heads = [(i, ln.strip()[3:].strip()) for i, ln in enumerate(lines)
             if ln.startswith("## ")]
    out = []
    for k, (i, title) in enumerate(heads):
        end = heads[k + 1][0] if k + 1 < len(heads) else len(lines)
        out.append((title, i + 1, end))
    return out


def _section(lines: list[str], prefix: str) -> tuple[int, int] | None:
    for title, start, end in _sections(lines):
        if title.lower().startswith(prefix.lower()):
            return start, end
    return None


def split_row(line: str) -> list[str]:
    """The cells of a markdown table row (`\\|` is a literal bar)."""
    body = line.strip()
    if body.startswith("|"):
        body = body[1:]
    if body.endswith("|") and not body.endswith("\\|"):
        body = body[:-1]
    cells = re.split(r"(?<!\\)\|", body)
    return [c.strip().replace("\\|", "|") for c in cells]


def _is_separator(cells: list[str]) -> bool:
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", c) for c in cells if c) and any(cells)


def _table(lines: list[str], start: int, end: int) -> tuple[int, int] | None:
    """(first, end) line indexes of the first markdown table in [start, end)."""
    i = start
    while i < end and not lines[i].lstrip().startswith("|"):
        i += 1
    if i == end:
        return None
    j = i
    while j < end and lines[j].lstrip().startswith("|"):
        j += 1
    return i, j


def _rows(lines: list[str], span: tuple[int, int] | None) -> list[list[str]]:
    if not span:
        return []
    rows = [split_row(lines[k]) for k in range(*span)]
    body = rows[2:] if len(rows) >= 2 and _is_separator(rows[1]) else rows[1:]
    return body


def strip_ticks(cell: str) -> str:
    cell = cell.strip()
    return cell[1:-1].strip() if len(cell) >= 2 and cell[0] == cell[-1] == "`" else cell


def _newline(text: str) -> str:
    crlf = text.count("\r\n")
    return "\r\n" if crlf and crlf >= text.count("\n") - crlf else "\n"


def parse_plan(path: Path) -> Plan:
    data = path.read_bytes()
    bom = data.startswith(b"\xef\xbb\xbf")
    try:
        text = data[3:].decode("utf-8") if bom else data.decode("utf-8")
    except UnicodeDecodeError:
        raise ActionError(f"{path.name} is not UTF-8")
    lines = text.splitlines(keepends=True)
    plan = Plan(path=path, text=text, lines=lines, newline=_newline(text), bom=bom)
    where = _section(lines, "Where")
    if where:
        block = "".join(lines[where[0]:where[1]])
        m = re.search(r"Worktree:\s*`([^`]+)`", block)
        plan.worktree = m.group(1).strip() if m else None
        m = re.search(r"Branch:\s*`([^`]+)`(?:\s*at commit\s*`([0-9a-fA-F]{6,40})`)?", block)
        if m:
            plan.branch, plan.sha = m.group(1).strip(), m.group(2)
    how = _section(lines, "How to test")
    if how:
        plan.commands = _fenced_commands(lines[how[0]:how[1]])
    verify = _section(lines, "How to verify")
    if verify:
        for cells in _rows(lines, _table(lines, *verify)):
            cells += [""] * (3 - len(cells))
            plan.verify.append({"command": strip_ticks(cells[0]), "expected": cells[1],
                                "look_at": cells[2]})
    res = _section(lines, "Results")
    if res:
        for cells in _rows(lines, _table(lines, *res)):
            cells += [""] * (3 - len(cells))
            if any(cells[:3]):
                plan.results.append({"command": strip_ticks(cells[0]), "result": cells[1],
                                     "counts": cells[2]})
        for k in range(*res):
            if lines[k].startswith("Notes"):
                note = lines[k].rstrip("\r\n")
                note = note.split(":", 1)[1].strip() if ":" in note else ""
                plan.notes = note or None
                break
    return plan


def _fenced_commands(block: list[str]) -> list[str]:
    """The lines of the first fenced code block (blank and `#` lines left out)."""
    out, inside = [], False
    for ln in block:
        s = ln.strip()
        if s.startswith("```"):
            if inside:
                break
            inside = True
            continue
        if inside and s and not s.startswith("#"):
            out.append(s)
    return out


# --------------------------------------------------------------------------------------------
# The allowlist


@dataclass
class Rule:
    """A command allowed when its first words are `prefix` and the rest passes `args`
    (returns None if fine, else why not). `exe` replaces the program's name when set."""
    prefix: tuple[str, ...]
    args: Callable[[list[str]], str | None]
    node: bool = False
    exe: str | None = None


SHELL_SYNTAX = re.compile(r";|&|\||>|<|`|\$\(|\$\{|\r|\n")
BROWSER = re.compile(r"msedge|chrome|firefox|://|\blocalhost\b|127\.0\.0\.1", re.I)
GIT_REF = re.compile(r"[\w./~^@{}:-]+")


def _no_args(rest: list[str]) -> str | None:
    return None if not rest else f"no arguments allowed (got {' '.join(rest)})"


def _test_paths(rest: list[str]) -> str | None:
    if not rest:
        return "node --test needs test files under test/"
    for a in rest:
        p = a.replace("\\", "/")
        if not p.startswith("test/") or ".." in p.split("/") or ":" in p:
            return f"'{a}' is not a path under test/"
    return None


def _plan_sync(rest: list[str]) -> str | None:
    if not rest:
        return None
    if rest[0] == "--changed" and len(rest) <= 2 and all(GIT_REF.fullmatch(a) for a in rest[1:]):
        return None
    return "planSync: only no arguments or --changed [ref]"


def _scenes_check(rest: list[str]) -> str | None:
    return None if rest in ([], ["--no-drift"]) else "scenes check: only --no-drift"


def _bake(rest: list[str]) -> str | None:
    i = 0
    while i < len(rest):
        if rest[i] == "--check":
            i += 1
        elif rest[i] in ("--only", "--lod") and i + 1 < len(rest) \
                and re.fullmatch(r"[\w,.-]+", rest[i + 1]):
            i += 2
        else:
            return f"bakeFigureParts: '{rest[i]}' not allowed (--check, --only x, --lod x)"
    return None


def _git_args(rest: list[str]) -> str | None:
    for a in rest:
        if a.startswith(("--output", "--ext-diff", "--exec", "-o")) or a == "-c":
            return f"git option '{a}' not allowed"
        if not (a.startswith("-") or GIT_REF.fullmatch(a)):
            return f"git argument '{a}' not allowed"
    return None


def _git_status(rest: list[str]) -> str | None:
    bad = [a for a in rest if a not in ("-s", "--short", "-b", "--branch", "--porcelain")]
    return f"git status: '{bad[0]}' not allowed" if bad else None


RULES: list[Rule] = [
    Rule(("node", "--test"), _test_paths, node=True),
    Rule(("node", "scripts/checkDocLinks.mjs"), _no_args, node=True),
    Rule(("node", "scripts/planSync.mjs"), _plan_sync, node=True),
    Rule(("node", "scripts/scenes.mjs", "check"), _scenes_check, node=True),
    Rule(("node", "scripts/bakeFigureParts.mjs"), _bake, node=True),
    Rule(("git", "diff", "--stat"), _git_args),
    Rule(("git", "log"), _git_args),
    Rule(("git", "status"), _git_status),
]


def check_command(cmd: str, rules: list[Rule] | None = None) -> tuple[Rule | None, list[str], str | None]:
    """(the matching rule, the arguments, None) or (None, [], why it is not allowed)."""
    rules = RULES if rules is None else rules
    if SHELL_SYNTAX.search(cmd):
        return None, [], "shell syntax (; & | > < ` $( ) is not allowed"
    if BROWSER.search(cmd):
        return None, [], "a browser or a URL is never run"
    try:
        args = shlex.split(cmd, posix=True)
    except ValueError as exc:
        return None, [], f"cannot split: {exc}"
    for rule in rules:
        n = len(rule.prefix)
        if tuple(args[:n]) == rule.prefix:
            why = rule.args(args[n:])
            if why:
                return None, args, why
            return rule, args, None
    return None, args, "not on the allowlist"


# --------------------------------------------------------------------------------------------
# Output parsing


NODE_COUNT = re.compile(r"^\s*(?:ℹ|#)\s*(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$",
                        re.M)
BROKEN = re.compile(r"(\d+)\s+broken\b")


def parse_counts(output: str) -> dict[str, int]:
    """node:test's summary (the last one in the output) and checkDocLinks' `N broken`."""
    counts: dict[str, int] = {}
    for key, value in NODE_COUNT.findall(output):
        counts[key] = int(value)
    broken = BROKEN.findall(output)
    if broken:
        counts["broken"] = int(broken[-1])
    return counts


def parse_expected(text: str) -> dict[str, Any]:
    """What How to verify's Expected cell promises, as far as it can be read: pass/fail/broken."""
    exp: dict[str, Any] = {}
    t = text.replace("`", "")
    m = re.search(r"\bpass\s+(\d+)", t)
    if m:
        exp["pass"] = int(m.group(1))
    m = re.search(r"\bfail\s+(\d+)", t)
    if m:
        exp["fail"] = int(m.group(1))
    if re.search(r"\ball pass", t, re.I) and "fail" not in exp:
        exp["fail"] = 0
    m = BROKEN.search(t)
    if m:
        exp["broken"] = int(m.group(1))
    return exp


def expected_match(expected: dict[str, Any], counts: dict[str, int]) -> bool | None:
    keys = [k for k in expected if k in counts]
    if not keys:
        return None
    return all(expected[k] == counts[k] for k in keys)


def _words(cmd: str) -> set[str]:
    """The names a verify row may use for a command: test files' stems, scripts' names."""
    out = set()
    for a in cmd.split():
        stem = re.sub(r"\.(test\.)?m?js$", "", a.replace("\\", "/").split("/")[-1])
        if stem and re.fullmatch(r"[\w-]+", stem) and a not in ("node", "--test", "git"):
            out.add(stem.lower())
    return out


def match_verify(cmd: str, verify: list[dict[str, str]]) -> dict[str, str] | None:
    """The How to verify row for a command: same command, else a prefix of it, else the row
    naming most of its files (e.g. "faceTeeth, mouth, ictHead, teethSet")."""
    for row in verify:
        if row["command"] == cmd:
            return row
    for row in verify:
        c = row["command"]
        if c and cmd.startswith(c) and len(c.split()) >= 2:
            return row
    words, best, score = _words(cmd), None, 0
    for row in verify:
        cell = set(re.findall(r"[\w-]+", row["command"].lower()))
        hit = len(words & cell)
        if hit > score:
            best, score = row, hit
    return best


# --------------------------------------------------------------------------------------------
# Running


_lock = threading.Lock()
_running: dict[str, Any] = {}


def _kill_tree(proc: subprocess.Popen) -> None:
    """Kill the process we started and its children (only that PID's tree)."""
    try:
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                           capture_output=True, timeout=30)
        else:
            os.killpg(proc.pid, signal.SIGKILL)
    except Exception:
        pass
    try:
        proc.kill()
    except Exception:
        pass


def _tail(text: str, n: int = TAIL_LINES) -> str:
    return "\n".join(text.rstrip().splitlines()[-n:])


def run_args(args: list[str], cwd: Path, timeout_s: float, env: dict[str, str]) -> dict[str, Any]:
    """Run one argument list (no shell); exit code, duration, output's tail, counts."""
    start = time.monotonic()
    kwargs: dict[str, Any] = {}
    if sys.platform == "win32":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    try:
        proc = subprocess.Popen(args, cwd=str(cwd), env=env, shell=False,
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, **kwargs)
    except OSError as exc:
        return {"exit": None, "duration_s": 0.0, "timed_out": False,
                "tail": f"could not start: {exc}", "counts": {}, "output": ""}
    timed_out = False
    try:
        out, _ = proc.communicate(timeout=timeout_s)
    except subprocess.TimeoutExpired:
        timed_out = True
        _kill_tree(proc)
        try:
            out, _ = proc.communicate(timeout=30)
        except Exception:
            out = b""
    text = (out or b"").decode("utf-8", errors="replace")
    return {"exit": proc.returncode, "duration_s": round(time.monotonic() - start, 1),
            "timed_out": timed_out, "tail": _tail(text), "counts": parse_counts(text),
            "output": text}


def _passed(run: dict[str, Any]) -> bool:
    return run["exit"] == 0 and not run["timed_out"] and run["counts"].get("fail", 0) == 0


def _wait_for_memory(free_fn: Callable[[], int | None]) -> bool:
    end = time.monotonic() + MEM_WAIT_S
    while True:
        free = free_fn()
        if free is None or free >= min_free_bytes():
            return True
        if time.monotonic() >= end:
            return False
        time.sleep(min(MEM_POLL_S, max(end - time.monotonic(), 0.01)))


def _failing_files(args: list[str], output: str) -> list[str]:
    """The command's test files to rerun alone: those the output names after its failures
    (node's "failing tests" list), else all of them."""
    files = [a for a in args[2:] if not a.startswith("-")]
    if len(files) <= 1:
        return files
    text = output.replace("\\", "/")
    k = text.rfind("failing tests")
    named = [f for f in files if f in text[k:]] if k >= 0 else []
    return named or files


def _env(rule: Rule) -> dict[str, str]:
    env = dict(os.environ)
    if rule.node:
        env["NODE_OPTIONS"] = "--max-old-space-size=3072"
    return env


def _exe(rule: Rule, args: list[str]) -> list[str]:
    head = rule.exe or shutil.which(args[0]) or args[0]
    return [head] + args[1:]


def run_command(i: int, cmd: str, rules: list[Rule] | None, cwd: Path, timeout_s: float,
                free_fn: Callable[[], int | None]) -> dict[str, Any]:
    rule, args, why = check_command(cmd, rules)
    res: dict[str, Any] = {"i": i, "command": cmd}
    if rule is None:
        return {**res, "status": "skipped: not allowed", "why": why}
    if not _wait_for_memory(free_fn):
        return {**res, "status": "skipped: low memory"}
    run = run_args(_exe(rule, args), cwd, timeout_s, _env(rule))
    output = run.pop("output")
    res.update(run)
    if _passed(run):
        res["status"] = "pass"
    elif run["timed_out"]:
        res["status"] = "timeout"
    else:
        res["status"] = "fail"
    if res["status"] != "pass" and args[:2] == ["node", "--test"]:
        reruns = []
        for f in _failing_files(args, output):
            again = run_args(_exe(rule, ["node", "--test", f]), cwd, timeout_s, _env(rule))
            again.pop("output")
            reruns.append({"file": f, "status": "pass" if _passed(again) else "fail",
                           "exit": again["exit"], "duration_s": again["duration_s"],
                           "counts": again["counts"], "tail": again["tail"]})
        res["rerun"] = reruns
        if reruns and all(r["status"] == "pass" for r in reruns) and run["exit"] is not None:
            res["status"] = "pass on rerun"
    return res


def _head_of(cwd: Path) -> str | None:
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=str(cwd), shell=False,
                             capture_output=True, text=True, timeout=30)
        return out.stdout.strip() or None
    except Exception:
        return None


def git_worktrees(root: Path) -> list[Path]:
    """The worktrees git has registered for the repository (`git worktree list --porcelain`),
    so a plan whose package was merged can point at the integration branch's own worktree."""
    try:
        out = subprocess.run(["git", "worktree", "list", "--porcelain"], cwd=str(root),
                             shell=False, capture_output=True, text=True, timeout=30)
    except Exception:
        return []
    return [Path(ln[len("worktree "):].strip()).resolve()
            for ln in out.stdout.splitlines() if ln.startswith("worktree ")]


def check_worktree(plan: Plan) -> Path:
    if not plan.worktree:
        raise ActionError("the plan's Where has no `Worktree:` path")
    path = Path(plan.worktree).expanduser()
    if not path.is_absolute():
        raise ActionError(f"worktree {plan.worktree} is not an absolute path")
    path = path.resolve()
    root = repo_root()
    if not (path == root or root in path.parents or path in git_worktrees(root)):
        raise ActionError(f"worktree {path} is not inside the repository {root} "
                          "(or its .claude/worktrees) nor one of its registered git worktrees")
    if not path.is_dir():
        raise ActionError(f"worktree {path} does not exist")
    return path


# --------------------------------------------------------------------------------------------
# Writing Results back


def _cell(text: str) -> str:
    return " ".join(str(text).split()).replace("|", "\\|")


def _counts_text(c: dict[str, int]) -> str:
    parts = [f"{k} {c[k]}" for k in ("pass", "fail", "cancelled", "skipped") if k in c]
    if "broken" in c:
        parts.append(f"{c['broken']} broken")
    return ", ".join(parts)


def summary_cell(r: dict[str, Any]) -> str:
    """The Results' third cell: counts (or the last output line), time, rerun, Expected."""
    if r["status"].startswith("skipped"):
        return r.get("why") or ""
    last = [ln.strip() for ln in (r.get("tail") or "").splitlines() if ln.strip()][-1:]
    bits = [_counts_text(r.get("counts") or {}) or (last[0][:160] if last else "")]
    bits.append(f"{r.get('duration_s')} s")
    if r.get("exit") not in (0, None) and not r.get("counts"):
        bits.append(f"exit {r['exit']}")
    for rr in r.get("rerun") or []:
        bits.append(f"rerun alone {rr['file']}: {rr['status']}"
                    + (f" ({_counts_text(rr['counts'])})" if rr.get("counts") else ""))
    if r.get("expected_match") is True:
        bits.append("as Expected")
    elif r.get("expected_match") is False:
        bits.append(f"Expected: {r.get('expected')}")
    return "; ".join(b for b in bits if b)


def result_row(r: dict[str, Any]) -> str:
    return f"| `{_cell(r['command'])}` | {_cell(r['status'])} | {_cell(summary_cell(r))} |"


def notes_text(results: list[dict[str, Any]], head: str | None, sha: str | None,
               only: list[int] | None) -> str:
    ran = [r for r in results if not r["status"].startswith(("skipped", "not run"))]
    ok = [r for r in ran if r["status"].startswith("pass")]
    bits = [f"filled by testplan_run (no model) {now()[:16]}Z at {head or '?'}"]
    if sha and head and not (head.startswith(sha) or sha.startswith(head)):
        bits.append(f"the worktree's HEAD {head} is not the plan's commit {sha}")
    bits.append(f"{len(ok)} of {len(ran)} commands passed")
    if only:
        bits.append(f"only command(s) {', '.join(map(str, only))} run this time")
    skipped = [f"#{r['i']} {r['status']}" for r in results if r["status"].startswith("skipped")]
    if skipped:
        bits.append("skipped: " + ", ".join(skipped))
    for r in results:
        if r["status"] in ("fail", "timeout"):
            bits.append(f"#{r['i']} {r['status']}: {_first_failure(r.get('tail') or '')}")
        elif r["status"] == "pass on rerun":
            bits.append(f"#{r['i']} failed in the batch, passed alone (timing?)")
    return " ".join("; ".join(bits).split())  # (one line; not a table cell)


def _first_failure(tail: str) -> str:
    """The failing test's name and its error's first line, as far as the tail shows them."""
    lines = [ln.strip() for ln in tail.splitlines() if ln.strip()]
    name = next((s for s in lines if s.startswith(("✖", "not ok")) and "failing tests" not in s),
                None)
    error = next((s for s in lines if "Error" in s.split(" ")[0] or s.startswith("error:")), None)
    found = " - ".join(s[:160] for s in (name, error) if s)
    return found or (lines[-1][:200] if lines else "no output")


def write_results(plan: Plan, rows: list[str], notes: str) -> None:
    """Replace the Results table's body and the Notes line; keep every other byte."""
    lines, nl = list(plan.lines), plan.newline
    res = _section(lines, "Results")
    if res is None:
        if lines and not lines[-1].endswith(("\n", "\r")):
            lines[-1] += nl
        lines += [nl, "## Results (filled in by the local agent)" + nl]
        res = (len(lines), len(lines))
    start, end = res
    span = _table(lines, start, end)
    if span:
        first, stop = span
        keep = 2 if stop - first >= 2 and _is_separator(split_row(lines[first + 1])) else 0
        head = lines[first:first + keep] or [h + nl for h in RESULTS_HEADER]
        ending = _ending(lines[stop - 1]) or nl
        body = [r + nl for r in rows[:-1]] + [rows[-1] + ending] if rows else []
        lines[first:stop] = head + body
        delta = len(head) + len(body) - (stop - first)
    else:
        table = [h + nl for h in RESULTS_HEADER] + [r + nl for r in rows]
        lines[start:start] = table
        delta = len(table)
    end += delta
    for k in range(start, end):
        if lines[k].startswith("Notes"):
            label = lines[k].split(":", 1)[0] + ":" if ":" in lines[k] else NOTES_PREFIX
            lines[k] = f"{label} {notes}" + (_ending(lines[k]) or "")
            break
    else:
        if end and not lines[end - 1].endswith(("\n", "\r")):
            lines[end - 1] += nl
        lines[end:end] = [nl, f"{NOTES_PREFIX} {notes}{nl}"]
    data = "".join(lines).encode("utf-8")
    if plan.bom:
        data = b"\xef\xbb\xbf" + data
    tmp = plan.path.with_suffix(plan.path.suffix + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, plan.path)


def _ending(line: str) -> str:
    return line[len(line.rstrip("\r\n")):]


# --------------------------------------------------------------------------------------------
# Actions


def _indexes(value: Any) -> list[int]:
    """`only`: command numbers as a list, a number or "1, 3" (plans.py's parser is not imported:
    tasks.py imports this module for stats, and plans.py imports tasks.py)."""
    if value is None or value == "":
        return []
    if isinstance(value, (int, str)):
        value = re.split(r"[\s,\[\]]+", str(value))
    try:
        return [int(v) for v in value if str(v).strip()]
    except (TypeError, ValueError):
        raise ActionError("only must be a list of command numbers, e.g. [1, 3]")


def _timeout(p: dict[str, Any]) -> float:
    try:
        value = float(p.get("timeout_s") or DEFAULT_TIMEOUT_S)
    except (TypeError, ValueError):
        raise ActionError("timeout_s must be a number of seconds")
    if not 1 <= value <= 7200:
        raise ActionError("timeout_s must be between 1 and 7200")
    return value


def _bool(value: Any) -> bool:
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "yes", "on")
    return bool(value)


def testplan_list(p: dict[str, Any]) -> dict[str, Any]:
    folder = plans_dir()
    if not folder.is_dir():
        raise ActionError(f"no test-plans folder {folder} (OLLAMA_MCP_TESTPLANS_DIR sets it)")
    out = []
    for path in sorted(folder.glob("*.md")):
        if path.stem.upper() == "TEMPLATE":
            continue
        try:
            plan = parse_plan(path)
        except ActionError as exc:
            out.append({"name": path.stem, "error": str(exc)})
            continue
        out.append({"name": path.stem, "worktree": plan.worktree, "branch": plan.branch,
                    "sha": plan.sha, "commands": len(plan.commands),
                    "results_filled": bool(plan.results)})
    return {"ok": True, "folder": str(folder), "plans": out}


def testplan_result(p: dict[str, Any]) -> dict[str, Any]:
    plan = parse_plan(plan_path(p["name"]))
    with db() as conn:
        last = conn.execute("""SELECT run_id, sha, head, started_at, duration_s, totals
                               FROM testplan_runs WHERE plan=? ORDER BY run_id DESC LIMIT 1""",
                            (plan.path.stem,)).fetchone()
    return {"ok": True, "name": plan.path.stem, "worktree": plan.worktree, "sha": plan.sha,
            "results_filled": bool(plan.results), "results": plan.results, "notes": plan.notes,
            "last_run": None if last is None else {
                "run_id": last["run_id"], "sha": last["sha"], "head": last["head"],
                "started_at": last["started_at"], "duration_s": last["duration_s"],
                "totals": loads(last["totals"], {})}}


def testplan_run(p: dict[str, Any], rules: list[Rule] | None = None,
                 free_fn: Callable[[], int | None] | None = None) -> dict[str, Any]:
    plan = parse_plan(plan_path(p["name"]))
    if not plan.commands:
        raise ActionError("the plan's How to test has no commands (a fenced block, one per line)")
    only = _indexes(p.get("only"))
    bad = [i for i in only if not 1 <= i <= len(plan.commands)]
    if bad:
        raise ActionError(f"only: no command {bad[0]} (the plan has {len(plan.commands)})")
    timeout_s = _timeout(p)
    cwd = check_worktree(plan)
    picked = [(i, c) for i, c in enumerate(plan.commands, 1) if not only or i in only]
    if _bool(p.get("dry_run")):
        cmds = []
        for i, c in picked:
            rule, _, why = check_command(c, rules)
            row = match_verify(c, plan.verify)
            cmds.append({"i": i, "command": c, "allowed": rule is not None, "why": why,
                         "expected": row["expected"] if row else None})
        return {"ok": True, "dry_run": True, "name": plan.path.stem, "worktree": str(cwd),
                "sha": plan.sha, "allowed": sum(c["allowed"] for c in cmds), "commands": cmds}
    if not _lock.acquire(blocking=False):
        raise ActionError(f"a test-plan run is going already ({_running.get('name')} since "
                          f"{_running.get('started')}); one at a time")
    try:
        _running.update(name=plan.path.stem, started=now())
        return _run(plan, cwd, picked, only, timeout_s, rules, free_fn or memory.free_bytes)
    finally:
        _running.clear()
        _lock.release()


def _run(plan: Plan, cwd: Path, picked: list[tuple[int, str]], only: list[int],
         timeout_s: float, rules: list[Rule] | None,
         free_fn: Callable[[], int | None]) -> dict[str, Any]:
    started, t0 = now(), time.monotonic()
    head = _head_of(cwd)
    results = []
    for i, cmd in picked:
        r = run_command(i, cmd, rules, cwd, timeout_s, free_fn)
        row = match_verify(cmd, plan.verify)
        if row:
            r["expected"] = row["expected"]
            r["expected_match"] = expected_match(parse_expected(row["expected"]),
                                                 _final_counts(r))
        results.append(r)
    rows = _merged_rows(plan, results, only)
    write_results(plan, rows, notes_text(results, head, plan.sha, only))
    totals = _totals(results)
    duration = round(time.monotonic() - t0, 1)
    with db() as conn:
        cur = conn.execute("""INSERT INTO testplan_runs(plan, sha, head, worktree, started_at,
                                  finished_at, duration_s, results, totals)
                              VALUES(?,?,?,?,?,?,?,?,?)""",
                           (plan.path.stem, plan.sha, head, str(cwd), started, now(), duration,
                            dumps(results), dumps(totals)))
        run_id = cur.lastrowid
    return {"ok": True, "name": plan.path.stem, "run_id": run_id, "worktree": str(cwd),
            "sha": plan.sha, "head": head, "duration_s": duration, "totals": totals,
            "written": str(plan.path), "commands": [_compact(r) for r in results]}


def _final_counts(r: dict[str, Any]) -> dict[str, int]:
    """The counts to judge: a single file's rerun replaces the batch's when it passed."""
    reruns = r.get("rerun") or []
    if r.get("status") == "pass on rerun" and len(reruns) == 1 and len(r["command"].split()) == 3:
        return reruns[0]["counts"]
    return r.get("counts") or {}


def _merged_rows(plan: Plan, results: list[dict[str, Any]], only: list[int]) -> list[str]:
    """Rows for every command of the plan: this run's, else (with `only`) the earlier row."""
    by_i = {r["i"]: r for r in results}
    earlier = {row["command"]: row for row in plan.results}
    rows = []
    for i, cmd in enumerate(plan.commands, 1):
        if i in by_i:
            rows.append(result_row(by_i[i]))
        elif only:
            old = earlier.get(cmd)
            rows.append(f"| `{_cell(cmd)}` | {_cell(old['result']) if old else 'not run'} | "
                        f"{_cell(old['counts']) if old else ''} |")
    return rows


def _totals(results: list[dict[str, Any]]) -> dict[str, Any]:
    t = {"commands": len(results), "passed": 0, "failed": 0, "skipped": 0,
         "tests_pass": 0, "tests_fail": 0, "expected_mismatch": 0}
    for r in results:
        s = r["status"]
        if s.startswith("pass"):
            t["passed"] += 1
        elif s.startswith("skipped"):
            t["skipped"] += 1
        else:
            t["failed"] += 1
        c = r.get("counts") or {}
        t["tests_pass"] += c.get("pass", 0)
        t["tests_fail"] += c.get("fail", 0)
        if r.get("expected_match") is False:
            t["expected_mismatch"] += 1
    return t


def _compact(r: dict[str, Any]) -> dict[str, Any]:
    out = {k: r[k] for k in ("i", "command", "status", "exit", "duration_s", "counts",
                             "expected", "expected_match", "why") if r.get(k) is not None}
    if r["status"] not in ("pass",) and not r["status"].startswith("skipped"):
        out["tail"] = _tail(r.get("tail") or "", 15)
        if r.get("rerun"):
            out["rerun"] = [{k: rr[k] for k in ("file", "status", "exit", "counts")}
                            for rr in r["rerun"]]
    return out


def run_counts(conn: Any, since: str | None = None) -> dict[str, Any]:
    """For stats: how many plan runs and commands, and how they went."""
    where, args = ("WHERE started_at >= ?", [since]) if since else ("", [])
    n = 0
    t = {"commands": 0, "passed": 0, "failed": 0, "skipped": 0}
    for row in conn.execute(f"SELECT totals FROM testplan_runs {where}", args):
        n += 1
        tot = loads(row["totals"], {})
        for k in t:
            t[k] += int(tot.get(k) or 0)
    return {"runs": n, **t}
