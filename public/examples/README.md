# public/examples

The editor's examples, one folder per kind. All of it but `rigs/` and `kits/` is written from the code by
`node scripts/scenes.mjs export` and checked against the code by `node scripts/scenes.mjs check`
(test/sceneFiles.test.js, test/libraryFiles.test.js): do not edit these files by hand.

| Folder     | What it holds |
|------------|---------------|
| `scenes/`  | One example **project** per built-in scene (`scenes/<id>/`: `project.json`, `<id>.scene.json`, `thumbnail.svg`; a local `<id>.bake` from `scenes.mjs bake`, not in git) and `scenes/index.json`, the list the Open dialog and the showcase read. `?project=<id>` and `?scene=<id>` open one. |
| `agents/`  | Agent files (`<id>.agent.json`, its `.svg` thumbnail) and `index.json`: the Rig's presets and the rescue team. |
| `groups/`  | Group files (`<id>.group.json`), their agents with them, and `index.json`. |
| `kits/`    | The agent kit presets (`<id>.kit.json`: name, archetype, kit, looks; WP-O) and `index.json` listing them in order: the crusader, viking, two-sword samurai … ninja the Agent tab's kitted examples, the portrait's *Kitted as* and the armoury use. Hand-written, the source (not written by the export): src/ai/kitPresets.js reads them at start; a new preset is a file and a line in the index. |
| `rigs/`    | Rig files (`<name>.rig.json`, PLAN3 GR): each item's rig — its acts, moving parts and their pivots (joints), clips, tunables, animations and the events that trigger them —, attached to its 📦 library object: the dragon, phoenix, helicopter, the vehicles and their parts, the SUV, tank, motorcycle and rocket truck, the doors, the animals' clips, the terminal's cranes, the film camera; the door, health crate, power-up, vehicle, horse and ninja examples. The source, not written by the export: src/rig/rigFiles.js bundles them and the code that drives each reads it; the editor (the Rig's 🎬 Rig events and workbench) opens and saves them. |
| `stories/` | Story files (`<id>.story.json`) and `index.json`. |
| `ground/`  | The ground's contact image (FEAT-246): `contact.json` (its cell and size, the surfaces' rules, the soils of the Rig's View › Ground) and `traces.json` (scenes of things moving together over the ground: a horse pulling a cart, a man and his football, a man pushing a crate, a rider). Hand-written, the source (not written by the export): src/sim/contactImage.js and src/sim/traceRigs.js read them at start. |

There is no `objects/` here (PLAN3 HC): its files were copies of the library's entries, pointing at the library's own
`.glb`; File › Open's Objects lists the library itself.

`public/library/objects/` is the project's **📦 Objects library**, in folders by kind:
`<category>/[<subcategory>/]<name>/` (vehicles/road/suv, kit/headgear/hat, nature/trees/oak; two deep at most), each
object's id its path there, its folder `entry.json`, its `.glb` and textures, and `index.json` listing them.
`public/library/layout.json` is the one source of the folders and of every old id (the flat `example-<thing>` ones)
with its id now; `node scripts/libraryLayout.mjs` moves the folders by it and rewrites what names them, and the
loaders still find an object by its old id. `node scripts/codeObjects.mjs` writes the code-built objects there,
the dev server's "Save to project" writes yours.
The editor reads the library's index and entries at start and fetches an object's files when it is
first needed (src/objects/projectLibrary.js, src/editor/modelStore.js).
