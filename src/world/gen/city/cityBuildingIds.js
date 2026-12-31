/**
 * The city buildings' file ids, three-free (world/gen/city/cityBuildingDesign.js the generator, which re-exports them; the prebuild
 * worker, sim/prebuild.worker.js, reads the city's files by these ids through world/gen/city/cityFiles.js, and a module worker has
 * no import map for a bare 'three', scripts/serve.mjs).
 *
 *   CITY_WALLS                     the walls by kind: [material, palette]
 *   cityFabric(p)                  the parameters that make the fabric (the rest, its colour and furniture, the seed's)
 *   cityBuildingFileId(p)          its file's id: buildings/city/<kind>-<W>x<D>-<F>x<H>[-mixed]-<its plan's hash>
 */
import { floorPlan } from './plan.js';
import RULES from '../../../files/rules/cityRules.json' with { type: 'json' };

/** The walls by kind: [material, palette] (src/files/rules/cityRules.json's walls). */
export const CITY_WALLS = Object.fromEntries(Object.entries(RULES.walls).filter(([k]) => k !== 'note'));

export const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const v4 = (a) => a.map(r4);
const DEFAULTS = { kind: 'apartments', width: 20, depth: 14, floors: 3, floorH: 2.8, mixed: false, seed: 1 };

/** The parameters that make its fabric, filled in; seed: the plan's (a flat's size). */
export function cityFabric(p = {}) {
  const q = { ...DEFAULTS, ...p };
  return { kind: q.kind, width: +q.width, depth: +q.depth, floors: Math.max(1, Math.round(q.floors)), floorH: +q.floorH, mixed: !!q.mixed, seed: q.seed };
}

/** Its plan (src/world/gen/city/plan.js), as its parameters make it. */
export const planOf = (f) => floorPlan({ id: 'b', width: f.width, depth: f.depth, floors: f.floors, floorH: f.floorH, kind: f.kind, mixed: f.mixed, seed: f.seed });

const hash = (s) => {
  let x = 2166136261;
  for (let k = 0; k < s.length; k++) x = Math.imul(x ^ s.charCodeAt(k), 16777619) >>> 0;
  return x.toString(36).slice(0, 6);
};
/** Where the city buildings' shared pieces are (their ids: <name>-<hash of their shape>). */
export const CITY_PARTS = 'buildings/city/parts/';

/** What of the plan its fabric is (its rooms' kinds, rects and outer sides, its doors, its core): two seeds with one plan share a file. */
const planKey = (P) => JSON.stringify([P.W, P.D, P.floorH, P.core.rect, P.core.entry, P.levels.map((L) => [L.rooms.map((r) => [r.kind, r.rect, r.outer, r.unit]), L.doors.map((d) => [d.id, d.a, d.b, d.p, d.axis, d.w, d.kind])])]);

/** Its file's id (one for each plan its parameters make). */
export function cityBuildingFileId(p = {}) {
  const f = cityFabric(p);
  const P = planOf(f);
  const n = (v) => String(r4(v)).replace('.', '_');
  return `buildings/city/${f.kind}-${n(f.width)}x${n(f.depth)}-${f.floors}x${n(f.floorH)}${f.mixed ? '-mixed' : ''}-${hash(planKey(P))}`;
}
