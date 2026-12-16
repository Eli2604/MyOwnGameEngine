# public/examples

The editor's examples, one folder per kind. All of it but `rigs/` is written from the code by
`node scripts/scenes.mjs export` and checked against the code by `node scripts/scenes.mjs check`
(test/sceneFiles.test.js, test/libraryFiles.test.js): do not edit these files by hand.

| Folder     | What it holds |
|------------|---------------|
| `scenes/`  | One example **project** per built-in scene (`scenes/<id>/`: `project.json`, `<id>.scene.json`, `thumbnail.svg`; a local `<id>.bake` from `scenes.mjs bake`, not in git) and `scenes/index.json`, the list the Open dialog and the showcase read. `?project=<id>` and `?scene=<id>` open one. |
| `agents/`  | Agent files (`<id>.agent.json`, its `.svg` thumbnail) and `index.json`: the Rig's presets and the rescue team. |
| `groups/`  | Group files (`<id>.group.json`), their agents with them, and `index.json`. |
| `objects/` | Object files (`<id>.object.json`) and `index.json`. Each names its mesh by URL (`library/objects/<id>/<file>.glb`) instead of carrying it: the mesh is kept once, in the project's object library. |
| `rigs/`    | Rig files (`<name>.rig.json`, PLAN3 GR): each item's rig — its acts, moving parts and their pivots (joints), clips, tunables, animations and the events that trigger them —, attached to its 📦 library object: the dragon, phoenix, helicopter, the vehicles and their parts, the SUV, tank, motorcycle and rocket truck, the doors, the animals' clips, the terminal's cranes, the film camera; the door, health crate, power-up, vehicle, horse and ninja examples. The source, not written by the export: src/rig/rigFiles.js bundles them and the code that drives each reads it; the editor (the Rig's 🎬 Rig events and workbench) opens and saves them. |
| `stories/` | Story files (`<id>.story.json`) and `index.json`. |

`public/library/objects/` is the project's **📦 Objects library**: one folder per object (`entry.json`,
its `.glb` and textures), and `index.json`. `node scripts/codeObjects.mjs` writes the code-built objects there,
the dev server's "Save to project" writes yours. The object examples above point at these `.glb` files.
The editor reads the library's index and entries at start and fetches an object's files when it is
first needed (src/objects/projectLibrary.js, src/editor/modelStore.js).
