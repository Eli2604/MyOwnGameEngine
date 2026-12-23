# Annotations (📌 Note)

Notes placed in the world and the editor, for the user and the assistant: pinned to an object (it follows
it), a place on the ground, a part of a rig, a moment of a clip or the film; a short text and, if wanted,
a sketch. Kept with the scene. The [assistant](assistant.md) reads them with what they point at, answers
or acts on them, and leaves its own (a `question` where it is unsure, a `done` mark where it changed
something). Part of the [editor and tools index](../editor-and-tools.md); the design reasoning is in
[assistant-architecture.md](../assistant-architecture.md#spatial-annotations-plan3-fn-built-in-the-engine).

## Using them

- **📌 Note** in the Scene's tools, then a click on an object or the ground (the view's own pick) opens the
  note's panel: text, ✎ Sketch, status, the thread and a reply, Save, ✔ Done, ✕ Delete, ⌖ Go to.
- **Pins**: a sprite of the label (its mark, its text's start, the sketch over it), its foot on the point.
  Size `pinSize`: 0.45 m + 3 cm a metre away, at most 3 m, hidden past 90 m (`PIN` in
  `editor/annotations.js`); three culls each by the eye's frustum; a pin behind the voxel world is drawn
  faint (`render/culling.js` `rayBlocked`, a few pins a tick, those in the eye's frustum). A click on a pin
  opens it. Pins show in Edit world and the Terrain mode.
- **The list** under the objects in Edit world, filtered by status and author; a click flies the camera to
  the note. Every 120 ms the pins follow their objects and the list notices a scene opened or undone to.

## The data

`src/editor/annotations.js` (no DOM, no three.js). `scene.annotations` is an array, left out while empty
(an old scene file loads and saves unchanged; `editor/sceneFile.js` carries it as any field of the scene,
a project's scene file too). A note:

```
{ id: 'n3', target: { kind, ref, offset, part?, time?, place? }, position: [x, y, z], text,
  sketch: { strokes: [[[u, v]…]…], size } | null, author: 'user' | 'assistant',
  status: 'open' | 'question' | 'done', created, updated, thread: [{ author, text, at }] }
```

- **Target kinds**: `object` (ref: the object's `uid`, a field the note gives its node, kept in the file;
  offset in its frame, turned with it: `notePosition`); `terrain` (on the ground at `position`, re-read
  from the voxels: raised or dug, it stays on it); `point`; `rig` (ref an agent, part a bone or region:
  `RIG_PARTS`); `clip` and `film` (ref, time). `place`: the zone of a world of places.
- **A sketch**'s strokes are u, v in −1 … 1 in the note's own plane, a square facing the eye.
- A duplicated object loses its uid (`stripUids`): the notes stay with the first. The object deleted, its
  note stays where it was last seen.
- **Undo**: `changeNotes(editor, label, fn)`: fn changes a copy of the list, which is put in place whole;
  one entry of its own on the editor's stack (`pushUndo`), the world not rebuilt.

## The assistant and notes

The tool group `notes`: `listAnnotations` (by status, author, near an object or a point),
`getAnnotation` (the note; `about`: the object described in full, the rig part, the moment; and the
selection; no id: the open note nearest the selection), `addAnnotation` (on an object, at x, z, on a rig
part, at a clip's or the film's moment; authored `assistant`, a `question` by default),
`replyToAnnotation`, `resolveAnnotation`. They are library-style edits (`LIBRARY_TOOLS` 'notes'):
previewed (what would change, a ring where it would go), applied as one undo step.

The open notes near the selection (the nearest 8 within 25 m, else the first 8 open: `notesContext`) go
into the Ollama pane's system prompt (`AssistantApi.annotationsContext`); the bridge serves
`engine://annotations` (listAnnotations).

## Files

- `src/editor/annotations.js`: the data, `pinSize`, `notesContext`, `changeNotes`.
- `src/editor/annotationsUi.js`: the tool, the panel, the pins, the list.
- `src/editor/assistantApi.js`: the note tools, `annotationsContext`.
- `test/annotations.test.js`.

## Limits

- A rig part's and a clip's or the film's notes are kept, listed and read by the assistant, but not drawn
  on the Rig's stage nor on the timelines.
- The sketch is drawn on the pin's label, not as strokes in the world.
- Pins are shown in Edit world and the Terrain mode, not in Play.

## History

- [PLAN3 FN](../../plans/history/plan3-fa-fn.md#phase-fn--annotations-notes-in-the-world-for-the-user-and-the-assistant): annotations.
