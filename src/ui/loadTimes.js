/**
 * The page's load measured by its phases (PLAN3 GC, ENG-6): ms from the navigation's start
 * (performance.now()) at which each was first reached. The first of a name is kept; a scene opened
 * later in the same page starts a new record (loadReset). Read from the console or a capture as
 * window.fire.loadTimes().
 *
 *   modules     every module fetched and evaluated (main.js's body begins)
 *   world       the simulation built (createSimulation: the voxels, the objects)
 *   view        the view given the world (setWorld: its renderers' meshes made)
 *   query       the link's own steps done (applyQuery), the first frame requested
 *   firstFrame  the first frame drawn
 *   bake        the library's textures baked (render/pbr.js bakePBR)
 *   surface     the world's surface meshed (render/worldSurface.js ready)
 *   programs    no program queued or compiling for a moment (render/asyncCompile.js idle)
 *   figures     the full figures in
 *   ready       the loading screen lifted (main.js settleScene)
 *
 *   loadMark(name, extra?)   loadTimes() -> { marks: { name: ms }, extra: {...}, phases: [[name, ms since the one before]] }
 */
const ORDER = ['modules', 'world', 'view', 'query', 'firstFrame', 'bake', 'surface', 'programs', 'figures', 'ready'];
let rec = { t0: 0, marks: {}, extra: {} };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function loadMark(name, extra = null) {
  if (!(name in rec.marks)) rec.marks[name] = Math.round(now() - rec.t0);
  if (extra) Object.assign(rec.extra, extra);
}

/** Whether a phase was reached already (cheap: the frame asks before it looks). */
export const loadHas = (name) => name in rec.marks;

/** When the load being measured began (performance.now(): 0 for the page's own). */
export const loadStart = () => rec.t0;

/** A new record from now (another scene opened in the same page). */
export function loadReset() {
  rec = { t0: now(), marks: {}, extra: {} };
}

export function loadTimes() {
  const names = Object.keys(rec.marks).sort((a, b) => rec.marks[a] - rec.marks[b] || ORDER.indexOf(a) - ORDER.indexOf(b));
  let prev = 0;
  const phases = names.map((n) => {
    const d = rec.marks[n] - prev;
    prev = rec.marks[n];
    return [n, d];
  });
  return { marks: { ...rec.marks }, extra: { ...rec.extra }, phases };
}
