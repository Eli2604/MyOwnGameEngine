/**
 * The proposed external tools for floor plans and world maps, as data only (no three.js, no DOM):
 * the editor's tool table (editor/assistantTools.js), its methods (editor/assistantWorld.js) and
 * scripts/worldHelper.mjs share these keys. Docs: docs/engine/floorplan-and-map-tools.md.
 */
export const FLOORPLAN_SOURCES = [
  { key: 'planto3d', label: 'PlanTo3D', licence: 'MIT (code); textures CC0', input: 'PDF floor plan', gives: 'furnished, walkable house: GLB with light maps', runs: 'Python + Node + Blender + poppler; local web server (default http://127.0.0.1:8080)', env: 'PLANTO3D_URL' },
  { key: 'auto-flat', label: 'CAD-BLENDER-UNREAL-auto-flat', licence: 'MIT (code); LibreDWG has its own terms', input: 'DWG, DXF, PDF, image', gives: 'clean quad apartment model: GLB, FBX, walls JSON', runs: 'Python + optional Blender; Flask studio (default http://127.0.0.1:5000)', env: 'AUTOFLAT_URL' },
  { key: 'floorplan-cad', label: 'Floorplan CAD', licence: 'Apache-2.0', input: 'a plan described (JSON), or a DXF drawing', gives: 'GLB, IFC, DXF, interactive HTML: rooms, doors, windows, stairs', runs: 'Python CLI (pip install); default `py -m floorplan import` then `export3d --glb`; set FLOORPLAN_CAD_CMD to override the command', env: 'FLOORPLAN_CAD_CMD' },
  { key: 'planforge', label: 'PlanForge', licence: 'MIT code; model weights CC BY-NC 4.0 (not for commercial use)', input: 'floor plan image, PDF or DXF', gives: 'IFC4, GLB, Revit script', runs: 'Python FastAPI; set PLANFORGE_CMD (or PLANFORGE_URL)', env: 'PLANFORGE_CMD' },
];
export const MAP_SOURCES = [
  { key: 'three-map-terrain', label: 'three-map-terrain', licence: 'MIT; OSM data ODbL', input: 'lat, lon and radius', gives: 'terrain, OSM buildings, roads, water, vegetation: GLB', runs: 'browser module; in the helper set THREE_MAP_TERRAIN_CMD (a wrapper command), or use ilu / meshcity', env: 'THREE_MAP_TERRAIN_CMD' },
  { key: 'ilu', label: 'ilu', licence: 'MIT code; OSM data ODbL', input: 'lat, lon and radius, or a place name', gives: 'one GLB with buildings, roads, water, vegetation, elevation and land cover', runs: 'Python CLI (pip install ilu); default `py -m ilu build --bbox S,W,N,E --out out.glb` (or --near place --radius); override with ILU_CMD', env: 'ILU_CMD' },
  { key: 'meshcity', label: 'meshcity', licence: 'MIT', input: 'lat, lon, radius', gives: 'one GLB cut from a web 3D city (I3S or 3D Tiles)', runs: 'Python CLI; default "meshcity --lat {lat} --lon {lon} --radius {radius} --out {out}", override with MESHCITY_CMD (and its tile source)', env: 'MESHCITY_CMD' },
  { key: 'map2threejs', label: 'map2threejs', licence: 'MIT; Google Maps and MapTiler have their own terms', input: 'a circle or polygon on a map', gives: 'textured terrain, buildings, roads, water: GLB', runs: 'needs Google Maps and MapTiler keys; set MAP2THREEJS_CMD', env: 'MAP2THREEJS_CMD' },
  { key: 'google-earth-3d', label: 'Google-Earth-3D-to-Blender', licence: 'AGPL-3.0 (external only: do not vendor)', input: 'a map area', gives: 'textured photogrammetry model', runs: 'Node + Blender; set GOOGLE_EARTH_3D_CMD', env: 'GOOGLE_EARTH_3D_CMD' },
];
export const FLOORPLAN_SOURCE_KEYS = FLOORPLAN_SOURCES.map((s) => s.key);
export const MAP_SOURCE_KEYS = MAP_SOURCES.map((s) => s.key);
export const WORLD_KEY = 'fireEditor.worldTools';
export const WORLD_DEFAULTS = {
  floorplan: { source: 'planto3d', server: 'http://127.0.0.1:8090' },
  map: { source: 'ilu', server: 'http://127.0.0.1:8091' },
};
