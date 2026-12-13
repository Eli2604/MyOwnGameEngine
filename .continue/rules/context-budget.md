---
name: Work within your context window
description: How to budget a small context window, split the work, hand it over, and ask for a bigger model
alwaysApply: true
---

## Your budget

Your context window is small: about 20 000 tokens (unless the user switched you to a bigger model).
These instructions, the task and the tool definitions (with the engine editor's tools) already take about 7 500; every tool result you get
stays in it until the chat ends. Count roughly: 1 token is about 3.5 characters; a 100-line file is
about 1 000 tokens. Keep a running estimate of what you have used.

## Spend it carefully

- **read_file always returns the WHOLE file. It has no line range: a `lines` or `range` argument is
  ignored and you get everything again.** Use it only for files under about 8 000 characters, and
  check first: `npm run ctx -- size <file>`. For anything bigger, find the place, then read just that:
  - `npm run ctx -- find <regex> <path>`: matching lines with file:line, at most 40.
  - `npm run ctx -- lines <file> <from> <to>`: those lines, at most 150.
  Write regexes without spaces (`a.b` or `a\sb`).
- Never run a command whose output can be long: no `git show` of a whole commit, no `git diff` or
  `git log -p` / `-S` without one file path, no whole test suite. Prefer `--stat`, `--oneline -5`, one
  file, one test (`--test-name-pattern`).
- Do not read the same thing twice: write down what you found (file:line and the fact) as you go.

## If you cannot see your task

When the chat gets too long, Continue drops the oldest messages (the task among them) or replaces
them with a summary. So: at the start of a task, write it to `.continue/handoff.md` (see below), and
whenever you no longer see the user's task in the conversation, read `.continue/handoff.md` and go
on from it. Never guess the task from the last tool output.

## Split the work

For a request that may need several kinds of work, begin with `/route-task` or:

`npm run intent-route -- "The user's exact request"`

Use the plan's subtask model and engine tool groups. Do not send coding, editor and 3D work as one
oversized turn. If the plan names another Continue model, hand over and ask the user to switch it in
the model menu; Continue cannot switch it while the current agent turn is running.

Before starting, break the task into small steps that each need little reading (for example: one
step per file to change). Do one step at a time, check it (rerun the test), then go on.

## Hand over before you run out

When you have used about three quarters of your budget (about 15 000 tokens of 20 000, or after
about 12 tool calls), or the next step needs more than fits, stop working and hand over:

1. Write `.continue/handoff.md` (create it; if it exists, replace all its content) with:
   - **Task**: the brief, in one or two lines, and the test command.
   - **Done**: each change made, as file:line and what changed; test results so far.
   - **Found**: facts still needed, as file:line + one line each (so nobody has to read again).
   - **Next**: the remaining steps, in order.
   - **Needs**: `nothing more` (a fresh chat with the same model can finish), `more memory`
     (one step needs more than ~8 000 tokens of reading at once), or `a stronger model` (three tries
     failed, or the cause spans many files / needs reasoning you cannot do reliably), with one line why.
2. Reply with only: what is done, and one of
   - "Handed over: start a new chat and type /resume." (Needs: nothing more)
   - "Handed over: switch the model to **Qwen3 Coder 30B - 40k (more memory)** and type /resume." (Needs: more memory)
   - "Handed over: switch the model to **Claude Opus 5.5 - online** and type /resume." (Needs: a stronger model)

You cannot switch the model or enlarge your window yourself: the user does that in the model menu.
Never pretend a step is done to avoid handing over.
