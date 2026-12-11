---
name: resume
description: Continue a task from .continue/handoff.md (after a handover or a model switch)
invokable: true
---

You are working as an agent with tools. Do the work yourself with your tools; do not tell me what to run or what to change. Do not ask me questions.

1. Read `.continue/handoff.md` with read_file. It describes a task someone started: what is done, what was found (with file:line), and what is next. Trust it; do not re-read what it already says.
2. Run the test command it gives, to see where things stand now.
3. Do the steps under **Next**, one at a time, checking each (rerun the test).
4. Keep within your budget as your rules describe. If you run low again, rewrite `.continue/handoff.md` the same way (update Done, Found and Next) and hand over.
5. When the task is finished and the test passes: replace the content of `.continue/handoff.md` with the single line `(no task in progress)`, then reply with what was wrong, the files and lines changed, and the final test result.

Do not commit.
