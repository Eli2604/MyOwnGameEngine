# Floor plans and map areas as 3D content

This page lists open-source tools for two jobs:

- A 3D house model from a floor plan.
- A real map area as 3D terrain with buildings.

It also says how to use them in this editor, and how to expose them as tools that the
assistant and any MCP client can call.

Nothing here is installed in the project. The tools were checked from their own pages on
2026-12-18. Check their licences and terms before you ship a product that uses them.

## Project rules that apply

- The project keeps few npm dependencies (`three`, `lil-gui`). New npm packages need a
  good reason.
- Small permissive files may be vendored under `src/vendor/` with their licence.
- Big tools with their own runtimes are better as local helper servers or command-line
  tools, like `scripts/trellis.mjs` for TRELLIS.2.
- The editor's assistant and MCP clients share one tool table in
  `src/editor/assistantTools.js`. A new capability is added once there, and all clients
  get it.

## 1. A 3D house from a floor plan

### Tools found

| Tool | Licence | Input | Output | How it runs |
|---|---|---|---|---|
| [PlanTo3D](https://github.com/23f2005639/planTo3D) | MIT (code); textures CC0 | A floor plan PDF | A furnished, walkable house: GLB with light maps, plus a `.blend` zip | Python + Node + Blender + poppler; local web server |
| [CAD-BLENDER-UNREAL-auto-flat](https://github.com/arhamsancheti/CAD-BLENDER-UNREAL-auto-flat) | MIT (code); LibreDWG has its own terms | DWG, DXF, PDF, DOCX, images, FBX slices | Clean quad apartment models: `.blend`, Unreal FBX, 3ds Max FBX, walls JSON/CSV | Python + optional Blender; local Flask server |
| [Floorplan CAD](https://github.com/jainsanil18/floorplan-cad) | Apache-2.0 | A plan you describe, or a DXF drawing | DXF, DWG, GLB, IFC, HTML viewer | Python (`uv`); MCP server and CLI |
| [PlanForge](https://github.com/gogul098/planforge) | MIT code; model weights CC BY-NC 4.0 | Floor plan image/PDF/DXF | IFC4, GLB, Revit script | Python FastAPI; uses CubiCasa5K and FloorPlanCAD models |

PlanForge's model weights are non-commercial. Do not use it in a product without checking
the weight licences.

### What each tool is good for

- **PlanTo3D** is the best fit when you have a CAD floor plan as a PDF. It detects walls,
  doors, windows, rooms and stairs. It furnishes the house by rules. It bakes light into
  light maps, so the result runs on any GPU.
- **CAD-BLENDER-UNREAL-auto-flat** is the best fit when you have CAD drawings (DWG/DXF)
  or a raster plan. It builds clean, separate, editable wall meshes. It is aimed at
  Blender, Unreal and 3ds Max.
- **Floorplan CAD** is the best fit when the agent should design the plan itself, or when
  you import a DXF and check it against rules. It is not an automatic photo-to-3D tool.
- **PlanForge** is useful for measured BIM output (IFC4). Its models restrict commercial use.

### How to integrate a floor plan tool

Use the local helper server pattern, like `scripts/trellis.mjs`:

1. Install the tool outside the project, for example in `~/tools/planTo3d`.
2. Start its server on `127.0.0.1` only. PlanTo3D uses port `8080` by default.
3. Add a launcher script, for example `scripts/floorplan.mjs`, that starts the server and
   prints its port.
4. In the editor, add a panel or a method that:
   - takes a floor plan file (data URL, base64, URL, or an MCP `file` path),
   - uploads it to the server,
   - polls the job until it is done,
   - downloads the GLB,
   - imports it into the 📦 Objects library.
5. Place the result in the world with `placeObject { object: "<name>", x, z }`.

For PlanTo3D, the server API is:

- `GET /api/system` - what is installed.
- `POST /api/upload` - upload the PDF; returns a job id.
- `GET /api/jobs/{id}` - job stage and progress.
- `POST /api/jobs/{id}/build` - build the house.
- `GET /web/view.html?job={id}` - the walkthrough.

For CAD-BLENDER-UNREAL-auto-flat, use its Python API or its Flask server:

- `python app.py` starts the studio on `http://127.0.0.1:5000`.
- `POST /upload` uploads a plan.
- `POST /export_3d` runs headless Blender and writes `.blend`, FBX and JSON.
- `GET /download_3d/{job}/{file}` downloads the result.

Convert the result to GLB before import, or extend the importer to accept FBX if needed.

## 2. A map area to terrain with buildings

### Tools found

| Tool | Licence | Input | Output | How it runs |
|---|---|---|---|---|
| [three-map-terrain](https://github.com/whidrubeld/three-map-terrain) | MIT | A lat/lon and a radius or bbox | Terrain, OSM buildings, roads, water, vegetation; GLB export | npm package; runs in the browser |
| [map2threejs](https://github.com/ccycv/map2threejs) | MIT | A circle or polygon on Google Maps | Terrain, buildings, roads, water and more; GLB export | React/TypeScript app; needs Google Maps and MapTiler keys |
| [ilu](https://github.com/productreelabs/ilu) | MIT code; OSM data ODbL | A place name or bbox | One GLB with buildings, roads, water, real elevation and land cover | Python CLI (`pip install ilu`) |
| [meshcity](https://github.com/Longado/meshcity) | MIT | A point and radius, or a bbox | One GLB cut from a web 3D city (I3S or 3D Tiles) | Python CLI |
| [Google-Earth-3D-to-Blender](https://github.com/onlykshitij/Google-Earth-3D-to-Blender) | AGPL-3.0 | A map area | Textured photogrammetry model | Node + Blender |
| [osm-3d-environment](https://github.com/henrytwagner/osm-3d-environment) | MIT | An area in Blender | Terrain, buildings, roads | Blender add-on |

### What each tool is good for

- **three-map-terrain** is the best fit for this engine. It runs in the browser with three.js.
  It uses OSM buildings and real elevation. It exports GLB. It has no backend.
- **map2threejs** is the best fit when you want textured terrain and detailed vector layers.
  It needs paid API keys (Google Maps, MapTiler) and runs as its own app.
- **ilu** is the best fit for a command-line workflow. It builds a game-ready GLB from OSM
  data with one command. The output is derived from OSM data, so it follows the ODbL terms.
- **meshcity** is the best fit when you want photogrammetric buildings from a city viewer.
  It needs a source tile URL.
- **Google-Earth-3D-to-Blender** gives textured photogrammetry, but its AGPL licence is
  heavy. Use it as an external tool only. Do not vendor it.
- **osm-3d-environment** is useful only if you already use Blender.

### How to integrate a map tool

There are two ways.

**Way A: in the browser.** Use `three-map-terrain` directly in the editor.

1. Add it as an npm dependency (it needs `three` as a peer). Add it to the import map in
   `scripts/serve.mjs`.
2. Lazy-load it, like the Gaussian splat module, so it does not slow normal pages.
3. Build the terrain and buildings for a lat/lon and radius.
4. Convert the result into this engine's terrain and objects. Watch the axes: this library
   uses `+X` east, `+Y` up, `-Z` north; this engine uses `x` east, `z` south.
5. Export or place the result as a scene object.

**Way B: as a helper tool.** Run `ilu` or `meshcity` from a script and import the GLB.

1. Install the tool in a Python environment outside the project.
2. Add a script, for example `scripts/mapArea.mjs`, that runs the tool with the given
   lat/lon and radius.
3. The tool writes a GLB file.
4. Import the GLB into the 📦 Objects library.
5. Place it with `placeObject { object: "<name>", x, z, scale }`.

Way B keeps the npm dependency list small. Way A gives a smoother editor experience.

## 3. Implemented: the editor's floor plan and world map tools

The tools are in `src/editor/assistantWorld.js` (methods) and `src/editor/assistantTools.js` (the
`worldbuild` group):

- `listWorldTools` (read): the proposed tools below, which one is configured, and whether the helper
  servers answer.
- `setWorldTools`: the user's choice of default external tool for each job and the helper URLs
  (127.0.0.1 only). Saved in this browser under `fireEditor.worldTools`.
- `houseFromFloorplan`: a floor plan file (PDF, DXF, DWG, image; data URL, base64, URL, or an MCP
  `file`) → the chosen floor plan tool → GLB into the 📦 Objects library. Then `placeObject`.
- `terrainFromMap`: lat, lon, radius (or `place`) → the chosen map tool → GLB into the 📦 Objects
  library. Then `placeObject { object, x, z, scale }` (axes: x east, z south).

The local helper servers (`scripts/worldHelper.mjs`, started by `scripts/floorplan.mjs` and
`scripts/mapArea.mjs`) listen on 127.0.0.1 only and answer `GET /health`, `POST /jobs`,
`GET /jobs/{id}` and `GET /jobs/{id}/result` (the GLB). Jobs wait at most 30 minutes.

| command | kind | default port | default tool |
|---|---|---|---|
| `npm run floorplan` | floor plan | 8090 | `planto3d` |
| `npm run map` | world map | 8091 | `three-map-terrain` |

The external tools are never vendored. Each one is configured by environment variable (or
`setWorldTools` / the tool's `source` argument chooses it per job):

| source | floor plan | configuration |
|---|---|---|
| `planto3d` | PlanTo3D server API (`/api/upload`, `/api/jobs/{id}/build`) | `PLANTO3D_URL` (default `http://127.0.0.1:8080`) |
| `auto-flat` | auto-flat Flask studio (`/upload`, `/export_3d`, `/download_3d`) | `AUTOFLAT_URL` (default `http://127.0.0.1:5000`) |
| `floorplan-cad` | Floorplan CAD CLI: `py -m floorplan import <in.dxf> -o plan.json`, then `export3d plan.json --glb <out.glb> --force` (a `.json` plan goes straight to export) | default works after `pip install` from the Floorplan CAD repo; `FLOORPLAN_CAD_CMD` overrides with a command (`{in}` `{out}` `{name}`); `FLOORPLAN_CAD_STRICT=1` drops `--force` |
| `planforge` | PlanForge CLI | `PLANFORGE_CMD` with `{in}` `{out}` |
| `three-map-terrain` | wrapper command | `THREE_MAP_TERRAIN_CMD` with `{lat}` `{lon}` `{radius}` `{name}` `{out}` |
| `ilu` | ilu CLI: `py -m ilu build --bbox S,W,N,E --out out.glb` (the bbox is worked out from lat, lon, radius), or `--near "<place>" --radius N` when `place` is given | default works after `pip install ilu`; `ILU_CMD` overrides with a command (`{lat}` `{lon}` `{radius}` `{bbox}` `{place}` `{near}` `{out}`) |
| `meshcity` | meshcity CLI (default command) | `MESHCITY_CMD` |
| `map2threejs` | wrapper command | `MAP2THREEJS_CMD` with `{lat}` `{lon}` `{radius}` `{name}` `{out}` |
| `google-earth-3d` | external command (AGPL: never vendored) | `GOOGLE_EARTH_3D_CMD` |

`{out}` is a path ending in `.glb` that the command must write; `FLOORPLAN_TOOL` and `MAP_TOOL`
set the helper's default tool (by default `planto3d` and `ilu`). Start the chosen tool's own server
first for `planto3d` and `auto-flat`. OSM data is ODbL: credit "© OpenStreetMap contributors".

On Windows `py -m floorplan` and `py -m ilu` are used (`python3 -m ...` elsewhere);
`FLOORPLAN_CAD_PY` and `ILU_PYTHON` choose another Python command.

**Tested on this machine (2026-12-19):** Floorplan CAD 0.3.6 (`pip install --user
git+https://github.com/jainsanil18/floorplan-cad.git`) and ilu 0.1.1 (`pip install --user ilu`).
An end-to-end run of `houseFromFloorplan` with a DXF (Floorplan CAD's `two-bed-flat.dxf`) gave a
98 KB GLB in 2 s; `terrainFromMap` with lat 51.5, lon -0.12425, radius 60 m gave a 706 KB GLB
from OpenStreetMap in about 50 s. The `planto3d`, `auto-flat`, `floorplan-cad` with
`FLOORPLAN_CAD_CMD`, and the other map tools are not yet tested against their real servers.

**The configuration page.** The 🤖 Assistant pane's **⚙ Config** button opens one page
(`src/editor/configPage.js`) for everything the assistant uses: Ollama's URL, model, router model,
fallbacks, tool mode, auto-apply, the opt-in online endpoint, the MCP bridge (port, token,
connect), and the local helper servers: the photo-to-3D TRELLIS server (`npm run trellis`, shared
with 📦 Objects), the floor plan helper (`npm run floorplan`) with its chosen tool, and the world
map helper (`npm run map`) with its chosen tool. Each helper shows whether it answers. Assistant
settings live in `fireEditor.assistant`, TRELLIS's in `fireEditor.helpers`, and the floor plan /
map choices in `fireEditor.worldTools`.

## 4. How the tools are made agent-callable (the doc's plan)

The editor's assistant, Continue and any MCP client use the same tool table. A new tool is
added once, and all clients get it.

Follow the pattern in `src/editor/assistantGenerate.js`:

1. **Add a method.** Write an async method, for example `houseFromFloorplan(a)` or
   `terrainFromMap(a)`. It should:
   - take the same media arguments as other tools (data URL, base64, URL, or an MCP `file`
     path),
   - call the helper server or run the browser module,
   - import the result into the 📦 Objects library,
   - return a short summary and the object name.
2. **Add a tool entry.** In `src/editor/assistantTools.js`, add an entry with:
   - `name`: the tool name, for example `houseFromFloorplan` or `terrainFromMap`,
   - `kind`: `view` for long jobs that make one new thing (no preview),
   - `title`, `description`, and an `input` schema.
3. **Wire it.** Connect the tool name to the method in `src/editor/assistantApi.js` and
   `src/editor/assistantGenerate.js` (or a new module).
4. **File handling.** Use the existing `mediaFile` helper for floor plan files. It supports
   data URLs, base64, URLs and MCP `file` paths up to 200 MB.
5. **Placement.** Return the object name so the agent can call
   `placeObject { object: "<name>", x, z }` next.
6. **Long jobs.** Poll the helper server and report progress in the status line. The
   TRELLIS tools wait up to 30 minutes; follow that limit.
7. **Loopback only.** Keep helper servers on `127.0.0.1`. Validate hosts the same way
   `src/objects/generate.js` does.
8. **MCP.** The MCP server reads `assistantTools.js`, so the new tool appears for MCP
   clients automatically. Run `node scripts/mcp-server.mjs` to expose it.
9. **Continue.** Add the tool group to Continue's `--tools` line, or use `loadTools`.

### Suggested tool shapes

`houseFromFloorplan`:

- `file`: the floor plan (data URL, base64, URL, or MCP `file` path).
- `source`: `planto3d` or `auto-flat`.
- `name`: name for the new object.
- Returns: the object name and a short summary.

`terrainFromMap`:

- `source`: `three-map-terrain`, `map2threejs`, `ilu`, or `meshcity`.
- `lat`, `lon`: centre of the area.
- `radius`: metres.
- `name`: name for the new object or terrain.
- Returns: the object or terrain name and a short summary.

## 5. Recommended first steps

1. Start with PlanTo3D for houses. It has a clear job API and outputs GLB.
2. Start with three-map-terrain for maps. It runs in the browser and exports GLB.
3. Keep both as external tools or lazy-loaded modules. Do not vendor large binaries.
4. Check licences and data terms before you ship:
   - OSM data is ODbL. Credit "© OpenStreetMap contributors".
   - MapTiler and Google Maps have their own terms.
   - AGPL tools must stay external.
5. Add the two tools to the assistant table only after the helper code works.

## See also

- [open-source-tools.md](open-source-tools.md) - other tools and how to integrate them.
- [local-3d-generation.md](local-3d-generation.md) - TRELLIS.2 and Kimodo integration.