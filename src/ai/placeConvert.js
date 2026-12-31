/**
 * Old in-frame areas made places in the world (PLAN FEAT-232, round 56: one area kind for agents).
 *
 * Before, a placed group's home (its definition's radius or polygon, ai/groups.js homePolygon) and a squad's,
 * a guard post's or a camp patrol's drawn patrol area (`patrolArea`, ai/patrol.js) were polygons in the
 * object's own frame: they moved with it. Now both are a terrain ◩ area (a Place: changes nothing of the
 * ground, world/gen/terrain/terrain.js PLACE_AREA) in the world, named by its id in the object's `homeArea` and read
 * by ai/placeAreas.js like every other place. toWorldAreas turns the old ones into such places where the
 * object stands now, so the agents keep to the same ground (the same world polygon) as before:
 *
 *  - a placed group of animals (a herd, a flock; no men): its home round it → a place, its homeArea;
 *  - an object with a drawn patrol area and no home named → a place, its homeArea, the drawn area cleared
 *    (a drawn path keeps the place as its zone, as it kept the area).
 *
 * The place goes on the terrain the object stands on (else the nearest); a scene with no terrain keeps its
 * in-frame areas (they work as before). Run when a scene is opened in the editor and when it is rebuilt
 * (editor/editor.js: so it is saved so), and by anyone with an old scene (idempotent: an object that names
 * a home is left alone). The ids are made from the object's place in the scene (the same scene, the same ids).
 *
 * Pure logic (no three.js, no DOM, no editor).
 */
import { DEFAULT_AREAS, PLACE_AREA, newArea } from '../world/gen/terrain/terrain.js';
import { resolveTree } from '../models/composite.js';
import { normalizeGroup, placeMembers, homePolygon } from './groups.js';
import { parsePoly } from './patrol.js';
import { sceneAreaList } from './placeAreas.js';

const r2 = (v) => +(+v).toFixed(2);
const named = (p) => typeof p?.homeArea === 'string' && p.homeArea.trim() !== '';

/**
 * The area an object keeps to in its own frame, if it is an old one to convert: { kind: 'home' | 'patrol',
 * poly [[x, z]…] } or null.
 */
export function inFrameArea(node) {
  const p = node?.params;
  if (!p || named(p)) return null;
  if (node.type === 'agentGroup') {
    if (!p.def) return null;
    const G = normalizeGroup(p.def);
    const L = placeMembers(G, []);
    // (a group of animals only: men with a home would walk it as a patrol, ai/patrol.js drawnPatrol)
    if (!L.some((m) => m.as === 'animal') || L.some((m) => m.as === 'man')) return null;
    return { kind: 'home', poly: homePolygon(G.home).map(([x, z]) => [x, z]) };
  }
  const A = typeof p.patrolArea === 'string' ? parsePoly(p.patrolArea) : [];
  return A.length >= 3 ? { kind: 'patrol', poly: A } : null;
}

/** Where the voxelizer puts an object's origin (snapped to a voxel's middle, models/voxelizer.js placeObject). */
function frameOf(rec, h, size) {
  const snap = (v) => (h > 0 ? (Math.floor(v / h) + 0.5) * h : v);
  return { ox: snap(rec.x ?? (size ? size[0] / 2 : 0)), oz: snap(rec.z ?? (size ? size[2] / 2 : 0)) };
}

/**
 * The point (x, z) of the world in a frame (origin ox, oz; its turn R, row major, models/composite.js
 * rotationMatrix): the inverse of x = ox + R0 lx + R2 lz, z = oz + R6 lx + R8 lz (R orthonormal: its transpose).
 */
export function toFrame(R, ox, oz, x, z) {
  const dx = x - ox, dz = z - oz;
  return [R[0] * dx + R[6] * dz, R[2] * dx + R[8] * dz];
}

/**
 * Old in-frame areas of a scene's objects made places in the world (see above): the scene changed in place.
 * opts.skip(node, k): an object left as it is (the patrol area being drawn in Edit world). Returns
 * { converted: [{ k, kind, id, terrain }], kept: [k…] (no terrain to put them on) }.
 */
export function toWorldAreas(scene, { skip = null } = {}) {
  const out = { converted: [], kept: [] };
  const objects = scene?.objects;
  if (!Array.isArray(objects) || !objects.length) return out;
  const h = scene.world?.h ?? 0;
  const size = scene.world?.size;
  const tree = resolveTree(objects, { h, size });
  const todo = [];
  tree.forEach((e, k) => {
    const A = skip?.(e.node, k) ? null : inFrameArea(e.node);
    if (A) todo.push({ e, k, A });
  });
  if (!todo.length) return out;
  const terrains = tree.filter((e) => e.node?.type === 'terrain').map((e) => ({ e, ...frameOf(e.rec, h, size), R: e.pose.R }));
  if (!terrains.length) return (out.kept = todo.map((t) => t.k)), out;
  const ids = new Set(sceneAreaList(objects).map((a) => a.id).filter(Boolean));
  for (const { e, k, A } of todo) {
    const { ox, oz } = frameOf(e.rec, h, size);
    const R = e.pose.R;
    const world = A.poly.map(([x, z]) => [ox + R[0] * x + R[2] * z, oz + R[6] * x + R[8] * z]);
    // (the terrain it stands on, else the nearest one's middle)
    const local = (T) => toFrame(T.R, T.ox, T.oz, ox, oz);
    const on = (T) => {
      const [x, z] = local(T);
      return Math.abs(x) <= (T.e.node.params?.width ?? 30) / 2 && Math.abs(z) <= (T.e.node.params?.depth ?? 30) / 2;
    };
    const T = terrains.find(on) ?? terrains.reduce((b, t) => (Math.hypot(t.ox - ox, t.oz - oz) < Math.hypot(b.ox - ox, b.oz - oz) ? t : b));
    const L = world.map(([x, z]) => toFrame(T.R, T.ox, T.oz, x, z));
    const cx = r2(L.reduce((s, q) => s + q[0], 0) / L.length);
    const cz = r2(L.reduce((s, q) => s + q[1], 0) / L.length);
    const points = L.map(([x, z]) => [r2(x - cx), r2(z - cz)]);
    const xs = points.map((q) => q[0]), zs = points.map((q) => q[1]);
    let id = `area-${A.kind}-${k}`;
    for (let n = 2; ids.has(id); n++) id = `area-${A.kind}-${k}-${n}`;
    ids.add(id);
    const who = e.node.params.name || e.node.type;
    const a = newArea({ ...JSON.parse(JSON.stringify(PLACE_AREA)), id, name: `${who}’s ${A.kind}`, x: cx, z: cz, rotation: 0, width: r2(Math.max(...xs) - Math.min(...xs)), depth: r2(Math.max(...zs) - Math.min(...zs)), points });
    const tp = (T.e.node.params ??= {});
    if (!Array.isArray(tp.areas)) tp.areas = JSON.parse(JSON.stringify(DEFAULT_AREAS));
    tp.areas.push(a);
    e.node.params.homeArea = id;
    if (A.kind === 'patrol') e.node.params.patrolArea = '';
    out.converted.push({ k, kind: A.kind, id, terrain: tp.name || 'Terrain' });
  }
  return out;
}
