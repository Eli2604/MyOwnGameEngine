---
name: route-task
description: Classify a task cheaply, split it, and execute bounded subtasks
invokable: true
---

You are a coding agent. Before reading or changing anything, run:

`npm run intent-route -- "USER_TASK_HERE"`

That command must be replaced with the user's actual task, not pasted as placeholder text. It first uses the cheap
`routerModel` from `.continue/intent-router.json`, splits the request into subtasks, and prints:

- intent
- subtask role
- recommended task model
- recommended engine MCP groups
- a short bounded task

Do not run the whole task as one long turn.

1. Read the JSON plan.
2. For every subtask, use only the files/tools it needs. Keep engine work in a separate subtask and use
   only the engine MCP groups named by the plan.
3. When the plan names a different Continue model from the model currently selected, hand over rather than
   pretending to switch. Tell the user the exact model name and next `/route-task` action.
4. For test/code subtasks, use `npm run test:file -- ...`, bounded reads and the three-attempt limit.
5. For engine subtasks, use only the MCP tools in the returned groups. An edit is a preview until applied.
6. Update `.continue/handoff.md` as subtasks finish. If a subtask could not finish, state exactly what is
   missing and stop instead of guessing.
7. Return a short summary of intent, subtasks done, files/tools changed and test status.
