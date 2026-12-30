"""The test-plan runner (testplans.py): parsing a real plan, the allowlist, writing Results back
(line endings and the rest of the file kept), the node:test summary parser, and runs with a fake
command (python -c through an injected rule), so no node and no model run.

Run from ollama-manage-mcp/:  .venv\\Scripts\\python.exe -m pytest tests/test_testplans.py -q
(or: -m unittest tests.test_testplans -v)
"""
from __future__ import annotations

import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import testplans  # noqa: E402
from db import ActionError, db_path  # noqa: E402
from test_orchestrator import Base  # noqa: E402

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "WP-STUDS4.md"
STUDS4_WORKTREE = ("c:/Users/eli_v/Documents/VS Code Projects/MyOwnGameEngine/.claude/worktrees/"
                   "agent-ad959f0c92b387e70")

FAKE_RULES = [testplans.Rule(("python", "-c"), lambda rest: None, exe=sys.executable)]

FAKE_PLAN = """# Test plan: WP-FAKE (round 1, FEAT-1)

## Where
- Worktree: `{worktree}`
- Branch: `fake-branch` at commit `abcdef123`
- Setup: nothing.

## What changed
- nothing real.

## How to test
Run each from the worktree's root.

```
python -c "print('# tests 3\\n# pass 3\\n# fail 0')"
python -c "raise SystemExit(3)"
node -e "console.log(1)"
msedge --headless http://localhost:5173/human.html
```

## How to verify
| Command | Expected | If it fails, look at |
|---|---|---|
| `python -c "print('# tests 3\\n# pass 3\\n# fail 0')"` | `ℹ pass 3`, `ℹ fail 0` | the printer |
| `python -c "raise SystemExit(3)"` | exits 0 | nothing |

Keep this line.

## Results (filled in by the local agent)
| Command | Pass / fail | Counts or the key output line |
|---|---|---|
| | | |

Notes (failures' messages, anything odd):

A closing line the runner must keep.
"""


def fixture_text() -> str:
    return FIXTURE.read_bytes().decode("utf-8").replace("\r\n", "\n")


class PlanBase(Base):
    """A temporary repository (with a worktree folder) and test-plans folder."""

    def setUp(self):
        super().setUp()
        self.area = tempfile.TemporaryDirectory()
        base = Path(self.area.name)
        self.repo = base / "MyOwnGameEngine"
        self.worktree = self.repo / ".claude" / "worktrees" / "agent-x"
        self.worktree.mkdir(parents=True)
        self.plans = base / "test-plans"
        self.plans.mkdir()
        self._env = {k: os.environ.get(k) for k in
                     ("OLLAMA_MCP_REPO_ROOT", "OLLAMA_MCP_TESTPLANS_DIR")}
        os.environ["OLLAMA_MCP_REPO_ROOT"] = str(self.repo)
        os.environ["OLLAMA_MCP_TESTPLANS_DIR"] = str(self.plans)
        self._wait = testplans.MEM_WAIT_S

    def tearDown(self):
        testplans.MEM_WAIT_S = self._wait
        for k, v in self._env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.area.cleanup()
        super().tearDown()

    def write_plan(self, name: str, text: str, newline: str = "\n") -> Path:
        path = self.plans / f"{name}.md"
        path.write_bytes(text.replace("\n", newline).encode("utf-8"))
        return path

    def fake_plan(self, newline: str = "\r\n") -> Path:
        return self.write_plan("WP-FAKE", FAKE_PLAN.format(worktree=self.worktree.as_posix()),
                               newline)

    def run_fake(self, **p):
        return testplans.testplan_run({"name": "WP-FAKE", **p}, rules=FAKE_RULES,
                                      free_fn=lambda: None)


class TestParse(unittest.TestCase):
    def test_real_plan(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "WP-STUDS4.md"
            path.write_bytes(FIXTURE.read_bytes())
            plan = testplans.parse_plan(path)
        self.assertEqual(plan.worktree, STUDS4_WORKTREE)
        self.assertEqual(plan.branch, "worktree-agent-ad959f0c92b387e70")
        self.assertEqual(plan.sha, "902580d8f")
        self.assertEqual(len(plan.commands), 10)
        self.assertEqual(plan.commands[0], "node --test test/studs4.test.js")
        self.assertEqual(plan.commands[-1], "node scripts/checkDocLinks.mjs")
        self.assertEqual(len(plan.verify), 10)
        self.assertEqual(plan.results, [])
        self.assertIsNone(plan.notes)

    def test_verify_rows_match_commands(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "WP-STUDS4.md"
            path.write_bytes(FIXTURE.read_bytes())
            plan = testplans.parse_plan(path)
        row = testplans.match_verify("node --test test/studs4.test.js", plan.verify)
        self.assertEqual(testplans.parse_expected(row["expected"]), {"pass": 9, "fail": 0})
        row = testplans.match_verify("node scripts/checkDocLinks.mjs", plan.verify)
        self.assertEqual(testplans.parse_expected(row["expected"]), {"broken": 0})
        row = testplans.match_verify(plan.commands[8], plan.verify)
        self.assertIn("layout", row["command"])
        self.assertEqual(testplans.parse_expected(row["expected"]), {"fail": 0})

    def test_matching_by_names_and_prefix(self):
        verify = [{"command": "faceTeeth, mouth, ictHead, teethSet", "expected": "fail 0",
                   "look_at": ""},
                  {"command": "git diff --stat", "expected": "only the 5 files above",
                   "look_at": ""}]
        row = testplans.match_verify(
            "node --test test/faceTeeth.test.js test/mouth.test.js test/ictHead.test.js", verify)
        self.assertEqual(row["command"], "faceTeeth, mouth, ictHead, teethSet")
        row = testplans.match_verify("git diff --stat f45468e5e..HEAD", verify)
        self.assertEqual(row["command"], "git diff --stat")
        self.assertIsNone(testplans.match_verify("node --test test/other.test.js", verify))

    def test_expected_match(self):
        self.assertTrue(testplans.expected_match({"pass": 9, "fail": 0}, {"pass": 9, "fail": 0}))
        self.assertFalse(testplans.expected_match({"pass": 9, "fail": 0}, {"pass": 8, "fail": 1}))
        self.assertTrue(testplans.expected_match({"broken": 0}, {"broken": 0}))
        self.assertIsNone(testplans.expected_match({}, {"pass": 3}))
        self.assertEqual(testplans.parse_expected("all pass, `ℹ fail 0` (28+)"), {"fail": 0})
        self.assertEqual(testplans.parse_expected("all pass"), {"fail": 0})


class TestSummaryParser(unittest.TestCase):
    def test_node_spec_summary(self):
        out = ("✔ a test (1.2ms)\n✖ another (3ms)\nℹ tests 12\nℹ suites 0\nℹ pass 11\n"
               "ℹ fail 1\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 812.3\n")
        c = testplans.parse_counts(out)
        self.assertEqual((c["tests"], c["pass"], c["fail"], c["skipped"]), (12, 11, 1, 0))
        self.assertNotIn("broken", c)

    def test_tap_summary_and_last_wins(self):
        out = "# pass 1\n# fail 1\nok 1 - x\n# tests 4\n# pass 4\n# fail 0\n"
        c = testplans.parse_counts(out)
        self.assertEqual((c["pass"], c["fail"]), (4, 0))

    def test_doc_links(self):
        self.assertEqual(testplans.parse_counts(
            "1234 links in 56 files checked; 0 broken.\n"), {"broken": 0})
        self.assertEqual(testplans.parse_counts(
            "a.md:3  b.md  (no such file)\n10 links in 2 files checked; 1 broken.\n"),
            {"broken": 1})

    def test_unrelated_output(self):
        self.assertEqual(testplans.parse_counts("passing the time\nfail safe\n"), {})


class TestAllowlist(unittest.TestCase):
    def allowed(self, cmd):
        rule, _, why = testplans.check_command(cmd)
        self.assertIsNotNone(rule, f"{cmd}: {why}")

    def refused(self, cmd):
        rule, _, why = testplans.check_command(cmd)
        self.assertIsNone(rule, cmd)
        self.assertTrue(why)

    def test_studs4_commands_allowed(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "WP-STUDS4.md"
            path.write_bytes(FIXTURE.read_bytes())
            plan = testplans.parse_plan(path)
        for cmd in plan.commands:
            self.allowed(cmd)

    def test_accepted(self):
        for cmd in ["node --test test/a.test.js test/b.test.js",
                    "node scripts/checkDocLinks.mjs",
                    "node scripts/planSync.mjs",
                    "node scripts/planSync.mjs --changed HEAD~1",
                    "node scripts/scenes.mjs check",
                    "node scripts/scenes.mjs check --no-drift",
                    "node scripts/bakeFigureParts.mjs",
                    "node scripts/bakeFigureParts.mjs --check",
                    "node scripts/bakeFigureParts.mjs --only head,hands --check",
                    "git diff --stat f45468e5e..HEAD",
                    "git diff --stat",
                    "git log --oneline -5",
                    "git status",
                    "git status --short"]:
            self.allowed(cmd)

    def test_refused(self):
        for cmd in ["node -e \"console.log(1)\"",
                    "node --test test/a.test.js; rm -rf src",
                    "node --test test/a.test.js && echo done",
                    "git diff --stat | head",
                    "node --test test/a.test.js > out.txt",
                    "echo `whoami`",
                    "node --test $(ls test)",
                    "node --test ../other/x.test.js",
                    "node --test test/../../x.test.js",
                    "node --test C:/x/test/a.test.js",
                    "node --test",
                    "node scripts/headless.js",
                    "node scripts/scenes.mjs export",
                    "node scripts/planSync.mjs --retire 1",
                    "node scripts/checkDocLinks.mjs --json",
                    "msedge --headless --screenshot=x.png file.html",
                    "chrome http://localhost:5173",
                    "node scripts/serve.mjs http://localhost:5173",
                    "git diff --stat --output=x.txt",
                    "git diff HEAD",
                    "git push",
                    "git stash -u -m gw3",
                    "git checkout 1643b1b0a -- src",
                    "git status --ignored",
                    "npm test",
                    "node --test \"test/a.test.js"]:
            self.refused(cmd)

    def test_injected_rules(self):
        rule, args, why = testplans.check_command("python -c \"print(1)\"", FAKE_RULES)
        self.assertIsNotNone(rule, why)
        self.assertEqual(args, ["python", "-c", "print(1)"])
        self.assertIsNone(testplans.check_command("node scripts/checkDocLinks.mjs", FAKE_RULES)[0])


class TestWriteBack(PlanBase):
    def results_rows(self):
        return [{"i": 1, "command": "node --test test/studs4.test.js", "status": "pass",
                 "exit": 0, "duration_s": 2.5, "counts": {"pass": 9, "fail": 0},
                 "tail": "", "expected": "`ℹ pass 9`, `ℹ fail 0`", "expected_match": True},
                {"i": 2, "command": "git diff --stat | head", "status": "skipped: not allowed",
                 "why": "shell syntax"}]

    def check_kept(self, newline: str):
        original = fixture_text().replace("\n", newline)
        path = self.write_plan("WP-STUDS4", fixture_text(), newline)
        plan = testplans.parse_plan(path)
        self.assertEqual(plan.newline, newline)
        rows = [testplans.result_row(r) for r in self.results_rows()]
        testplans.write_results(plan, rows, "two | things")
        after = path.read_bytes().decode("utf-8")
        cut = original.index("## Results")
        self.assertEqual(after[:cut], original[:cut])          # everything above: byte for byte
        head = after[cut:]
        self.assertIn("| Command | Pass / fail | Counts or the key output line |" + newline
                      + "|---|---|---|" + newline + "| `node --test test/studs4.test.js` | pass |",
                      head)
        self.assertIn("| `git diff --stat \\| head` | skipped: not allowed | shell syntax |", head)
        self.assertIn("Notes (failures' messages, anything odd): two | things" + newline, head)
        self.assertNotIn("| | | |", head)
        if newline == "\r\n":
            self.assertEqual(after.count("\n"), after.count("\r\n"))
        else:
            self.assertNotIn("\r", after)
        back = testplans.parse_plan(path)
        self.assertEqual(len(back.results), 2)
        self.assertEqual(back.results[0]["result"], "pass")
        self.assertEqual(back.results[1]["command"], "git diff --stat | head")
        self.assertEqual(back.notes, "two | things")
        return path, original

    def test_crlf_kept(self):
        self.check_kept("\r\n")

    def test_lf_kept(self):
        self.check_kept("\n")

    def test_write_twice_is_stable(self):
        path, _ = self.check_kept("\r\n")
        plan = testplans.parse_plan(path)
        rows = [testplans.result_row(r) for r in self.results_rows()]
        testplans.write_results(plan, rows, "two | things")
        once = path.read_bytes()
        testplans.write_results(testplans.parse_plan(path), rows, "two | things")
        self.assertEqual(path.read_bytes(), once)

    def test_text_after_results_kept(self):
        path = self.fake_plan("\r\n")
        before = path.read_bytes()
        testplans.write_results(testplans.parse_plan(path), ["| `x` | pass | ok |"], "n")
        after = path.read_bytes()
        self.assertTrue(after.endswith(b"Notes (failures' messages, anything odd): n\r\n\r\n"
                                       b"A closing line the runner must keep.\r\n"))
        cut = before.index(b"## Results")
        self.assertEqual(after[:cut], before[:cut])


class TestRun(PlanBase):
    def test_list(self):
        self.fake_plan()
        self.write_plan("TEMPLATE", "# template\n")
        out = testplans.testplan_list({})
        self.assertEqual([p["name"] for p in out["plans"]], ["WP-FAKE"])
        self.assertEqual(out["plans"][0]["sha"], "abcdef123")
        self.assertEqual(out["plans"][0]["commands"], 4)
        self.assertFalse(out["plans"][0]["results_filled"])

    def test_dry_run_studs4(self):
        text = fixture_text().replace(STUDS4_WORKTREE, self.worktree.as_posix())
        path = self.write_plan("WP-STUDS4", text, "\r\n")
        before = path.read_bytes()
        out = self.ok("testplan_run", name="WP-STUDS4", dry_run=True)
        self.assertTrue(out["dry_run"])
        self.assertEqual(out["allowed"], 10)
        self.assertEqual(len(out["commands"]), 10)
        self.assertIn("pass 9", out["commands"][0]["expected"])
        self.assertEqual(path.read_bytes(), before)               # a dry run writes nothing

    def test_run_with_fake_commands(self):
        path = self.fake_plan("\r\n")
        out = self.run_fake()
        self.assertTrue(out["ok"], out)
        t = out["totals"]
        self.assertEqual((t["commands"], t["passed"], t["failed"], t["skipped"]), (4, 1, 1, 2))
        self.assertEqual((t["tests_pass"], t["tests_fail"]), (3, 0))
        c = out["commands"]
        self.assertEqual(c[0]["status"], "pass")
        self.assertEqual(c[0]["counts"], {"tests": 3, "pass": 3, "fail": 0})
        self.assertTrue(c[0]["expected_match"])
        self.assertEqual((c[1]["status"], c[1]["exit"]), ("fail", 3))
        self.assertEqual(c[2]["status"], "skipped: not allowed")
        self.assertEqual(c[3]["status"], "skipped: not allowed")
        self.assertIn("browser", c[3]["why"])
        plan = testplans.parse_plan(path)
        self.assertEqual([r["result"] for r in plan.results],
                         ["pass", "fail", "skipped: not allowed", "skipped: not allowed"])
        self.assertIn("as Expected", plan.results[0]["counts"])
        self.assertIn("1 of 2 commands passed", plan.notes)
        data = path.read_bytes()
        self.assertEqual(data.count(b"\n"), data.count(b"\r\n"))
        self.assertIn(b"Keep this line.\r\n", data)
        self.assertTrue(data.endswith(b"A closing line the runner must keep.\r\n"))
        conn = sqlite3.connect(db_path())
        rows = conn.execute("SELECT plan, sha, totals FROM testplan_runs").fetchall()
        conn.close()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][:2], ("WP-FAKE", "abcdef123"))
        stats = self.ok("stats")
        self.assertEqual(stats["testplan_runs"]["runs"], 1)
        self.assertEqual(stats["testplan_runs"]["failed"], 1)
        got = self.ok("testplan_result", name="WP-FAKE")
        self.assertTrue(got["results_filled"])
        self.assertEqual(len(got["results"]), 4)
        self.assertEqual(got["last_run"]["totals"]["passed"], 1)

    def test_only_keeps_earlier_rows(self):
        path = self.fake_plan("\n")
        self.run_fake()
        out = self.run_fake(only=[2])
        self.assertEqual([c["i"] for c in out["commands"]], [2])
        plan = testplans.parse_plan(path)
        self.assertEqual([r["result"] for r in plan.results],
                         ["pass", "fail", "skipped: not allowed", "skipped: not allowed"])
        self.assertIn("only command(s) 2", plan.notes)
        with self.assertRaises(ActionError):
            self.run_fake(only=[9])

    def test_low_memory_skips(self):
        self.fake_plan()
        testplans.MEM_WAIT_S = 0
        out = testplans.testplan_run({"name": "WP-FAKE", "only": [1]}, rules=FAKE_RULES,
                                     free_fn=lambda: 1)
        self.assertEqual(out["commands"][0]["status"], "skipped: low memory")

    def test_timeout_kills(self):
        text = FAKE_PLAN.format(worktree=self.worktree.as_posix()).replace(
            "python -c \"raise SystemExit(3)\"\n", "python -c \"__import__('time').sleep(60)\"\n", 1)
        self.write_plan("WP-FAKE", text)
        out = self.run_fake(only=[2], timeout_s=1)
        self.assertEqual(out["commands"][0]["status"], "timeout")
        self.assertLess(out["duration_s"], 45)

    def test_one_run_at_a_time(self):
        self.fake_plan()
        self.assertTrue(testplans._lock.acquire(blocking=False))
        try:
            with self.assertRaises(ActionError):
                self.run_fake()
            out = self.call("testplan_run", name="WP-FAKE")
            self.assertFalse(out["ok"])
            self.assertIn("one at a time", out["error"])
        finally:
            testplans._lock.release()

    def test_worktree_must_be_in_the_repo(self):
        outside = Path(self.area.name) / "elsewhere"
        outside.mkdir()
        self.write_plan("WP-FAKE", FAKE_PLAN.format(worktree=outside.as_posix()))
        out = self.call("testplan_run", name="WP-FAKE", dry_run=True)
        self.assertFalse(out["ok"])
        self.assertIn("not inside the repository", out["error"])
        self.write_plan("WP-FAKE", FAKE_PLAN.format(
            worktree=(self.repo / ".claude" / "worktrees" / "gone").as_posix()))
        out = self.call("testplan_run", name="WP-FAKE", dry_run=True)
        self.assertIn("does not exist", out["error"])

    def test_a_registered_git_worktree_outside_the_repo(self):
        # a merged package's plan points at the integration branch's worktree (a sibling folder)
        outside = Path(self.area.name) / "integrate"
        outside.mkdir()
        self.write_plan("WP-FAKE", FAKE_PLAN.format(worktree=outside.as_posix()))
        real = testplans.git_worktrees
        testplans.git_worktrees = lambda root: [outside.resolve()]
        try:
            out = self.call("testplan_run", name="WP-FAKE", dry_run=True)
        finally:
            testplans.git_worktrees = real
        self.assertNotIn("not inside the repository", out.get("error") or "")

    def test_bad_names(self):
        for name in ("../secrets", "WP-NONE", "a/b"):
            out = self.call("testplan_run", name=name, dry_run=True)
            self.assertFalse(out["ok"], name)


if __name__ == "__main__":
    unittest.main()
