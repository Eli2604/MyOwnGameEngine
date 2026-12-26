/**
 * A scene's three starts, each dropped in the screen from Edit world's sub navigation (FEAT-380, WP-SCENEBAR;
 * editor/sceneStartsBar.js): the user, 2026-12-25: "the fire at start button should be in the sub navigation,
 * and the deploy here too; the walk-in start ... should be in the same area as the other two (and as for fire
 * they should be dropped in the screen)".
 *
 *  - 🔥 The fire at start: where a fire starts when Play begins. Three states: the scenario's (the objects
 *    marked burning at start), placed (`fireStarts`: [{ p, radius }], a click in the screen; Shift+click adds
 *    one), none (`noFire`). createSimulation reads them (a placed one replaces the scenario's).
 *  - 🪂 The deploy point: where you are put down, walking, when you deploy (`deploy`: { label?, p, yaw }). A
 *    place with `deploy` is one you can be put down in (the camp island's landing ground); without a point you
 *    start at its walk-in start, as before.
 *  - 📍 The walk-in start: sim/walkStart.js (kept as it is).
 *
 * Each is kept in the place it was set in, as the walk-in start is (a world of places: its zone; else the scene:
 * walkHost), so saved in the scene file. A world of places' fire set on the scene itself (before FEAT-380) still
 * counts for a place that has none of its own.
 *
 * No DOM, no three.js: test/sceneStarts.test.js.
 */
import RULES from '../files/rules/sceneStarts.json' with { type: 'json' };
import { walkHost, walkStartFromHit } from './walkStart.js';

export const STARTS = RULES;

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * The fire at start a place runs with: its own (fireStarts, noFire), else the scene's. → { fireStarts, noFire }
 * (undefined: not set). place: a zone (or the scene itself).
 */
export function fireOfPlace(place, scene) {
  const src = place && (own(place, 'fireStarts') || own(place, 'noFire')) ? place : scene;
  return { fireStarts: src?.fireStarts, noFire: src?.noFire };
}

/** The fire at start where you are now: 'none' | 'placed' | 'scenario', with the placed starts. */
export function fireStateOf(scene) {
  const f = fireOfPlace(walkHost(scene), scene);
  if (f.noFire) return { state: 'none', starts: [] };
  if (f.fireStarts?.length) return { state: 'placed', starts: f.fireStarts };
  return { state: 'scenario', starts: [] };
}

/** The scene's own fire settings away (a world of places: the place has its own now). */
function clearSceneFire(scene, host) {
  if (host === scene) return;
  delete scene.fireStarts;
  delete scene.noFire;
}

/** A placed fire start kept (add: beside the ones placed, Shift+click; else in their place). → the starts. */
export function setFireStart(scene, start, { add = false } = {}) {
  const host = walkHost(scene);
  if (!host) return null;
  const keep = add ? fireStateOf(scene).starts.map((f) => ({ ...f, p: f.p.slice() })) : [];
  const s = { p: start.p.slice(), radius: start.radius };
  if (start.power > 0) s.power = start.power;
  host.fireStarts = [...keep, s];
  delete host.noFire;
  clearSceneFire(scene, host);
  return host.fireStarts;
}

/** No fire at start (light it yourself in Play). */
export function setNoFire(scene) {
  const host = walkHost(scene);
  if (!host) return;
  host.noFire = true;
  delete host.fireStarts;
  clearSceneFire(scene, host);
}

/** Back to the scenario's fire at start (the objects marked burning at start). */
export function useScenarioFire(scene) {
  const host = walkHost(scene);
  if (!host) return;
  delete host.fireStarts;
  delete host.noFire;
  clearSceneFire(scene, host);
}

/**
 * Where a click puts the fire: on the voxel hit (its centre), or the point on a thing drawn only. hit: { point,
 * normal, voxel } in the world's frame. → { p, radius } or { refused }.
 */
export function fireStartFromHit(w, hit) {
  if (!hit?.point) return { refused: 'Nothing under the pointer: click a floor, the ground or something that burns.' };
  const p = hit.voxel >= 0 ? w.center(...w.coords(hit.voxel)) : hit.point;
  return { p: p.map(r2), radius: r2(Math.max(w.h * RULES.fire.radiusVoxels, RULES.fire.minRadius)) };
}

/** The deploy point where you are now (its place's), or null; a place to deploy in without a point: { label }. */
export function deployOf(scene) {
  return walkHost(scene)?.deploy ?? null;
}

/** Where a click puts the deploy point: on a floor, as the walk-in start (sim/walkStart.js walkStartFromHit). */
export function deployFromHit(w, hit, cam, opts) {
  return walkStartFromHit(w, hit, cam, opts);
}

/** Keep the deploy point in the place you are in (its label, if it had one, kept): saved with the scene. */
export function setDeploy(scene, start) {
  const host = walkHost(scene);
  if (!host) return null;
  host.deploy = { ...(host.deploy ?? {}), p: start.p.slice(), yaw: start.yaw ?? 0 };
  return host.deploy;
}

/**
 * The place to deploy in: the one you are in if it has a deploy, else the first place that has one (a world of
 * places), or the scene itself (a scene of one place with a deploy point). → { name (null: the scene), host } or null.
 */
export function deployTarget(scene, name = null) {
  if (!scene) return null;
  if (scene.zones) {
    const zs = scene.zones;
    const k = name && zs[name]?.deploy ? name : zs[scene.zone]?.deploy ? scene.zone : Object.keys(zs).find((q) => zs[q]?.deploy);
    return k ? { name: k, host: zs[k] } : null;
  }
  return scene.deploy ? { name: null, host: scene } : null;
}

/** Where a deploy puts you down: the place's deploy point ({ p, yaw }), or null (its walk-in start then). */
export function deploySpawn(host) {
  const d = host?.deploy;
  return d?.p ? { p: d.p.slice(), yaw: d.yaw ?? 0 } : null;
}

/** The text said when the fire is placed (or refused). */
export function fireStartMessage(r, n = 1) {
  if (r.refused) return `🔥 ${r.refused}`;
  const [x, y, z] = r.p;
  return `🔥 Fire at start placed at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) m${n > 1 ? ` (${n} starts)` : ''}: it starts burning there when Play begins; saved with the scene.`;
}

/** The text said when the deploy point is set (or refused). */
export function deployMessage(r) {
  if (r.refused) return `🪂 ${r.refused}`;
  const [x, y, z] = r.p;
  return `🪂 Deploy point set at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) m: you are put down there, walking, when you deploy; saved with the scene.`;
}
