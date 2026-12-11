---
name: fix-test
description: Fix one failing test from .continue/failing-tests.md, using your tools
invokable: true
---

You are working as an agent with tools. Do the work yourself with your tools; do not tell me what to run or what to change. Never answer with steps for me to follow. Do not ask me questions; everything you need is in the brief below.

Fix exactly this one failing test:

1. Use the terminal tool to run the command in the brief (always `npm run test:file -- ...`). Check the error matches.
2. Use the file tools to read the test around the failing line (about 30 lines).
0. First write `.continue/handoff.md` (create it, or replace its content) with **Task**: the whole brief below, copied, and **Next**: your plan as small steps. Then keep to your budget throughout; update that file as you go and hand over if you run low.
3. Read the source files the brief names: check their size first (`npm run ctx -- size`), then `npm run ctx -- find` / `lines` for the parts you need. read_file has no line range: it always gives the whole file.
4. If the cause is not obvious, run `git log --oneline -5 -- <file>` with the terminal tool (one file; never a command whose output could be long, such as `git show` of a whole commit).
5. Edit the source file with the edit tool. Smallest change that fixes it.
6. Run the test again with the terminal tool. If it still fails, read the new error and try again (at most 3 attempts).
7. Only at the end, reply with: the cause in one or two sentences, the file and lines you changed, and the final test result.

Do not commit. Do not touch other failing tests.
