/**
 * A place put back as it was (the film action `restore`, cinema/worldActions.js: the spell hall's before each spell): a snapshot
 * of what a spell can change, taken once, and restored before the next one.
 *
 *  - the weather settings (every weather spell turns the real weather: ai/weatherMagic.js), the
 *    spells under way, their zones (gravity, time, weather), their areas, their look (w.spellFx),
 *    the bolts in flight, a gust's stirrer, the unseen, the ward's smoke canisters;
 *  - the voxels a spell burnt, charred, wetted or knocked loose: sparse, only those that were solid
 *    (a dummy burnt to its post comes back); a voxel that is solid now and was not (debris) cleared;
 *    the air (flame, smoke, heat, the wind's grid), the puddles and the run-off of the columns:
 *    whole (they are small);
 *  - the rigid bodies (the chair thrown, the vase in a stasis): their pose and speed;
 *  - the men and the dog: where they stood, whole, not thrown, held, afloat, on fire or unseen.
 *
 *   const S = snapshotHall(sim, weather)     (weather: the live settings object)
 *   restoreHall(sim, S, { weather: (patch) => … })   → { voxels: n restored, cleared: n }
 */
import { release } from '../ai/telekinesis.js';
import { clearPass } from '../sim/passThrough.js';

/** Scratch and per-step arrays of the world (not state: never restored). */
const SCRATCH = /^(tmp|_turb|scan|solids$|activeSolids$|activeBuf$|region|closedCells$|blockAct$|blockRaw$|blockStir$)/;
/** Fields of a man a spell can leave on him (cleared when he is put back). */
const TRANSIENT = ['thrown', 'limp', 'tkHeld', 'tk', 'zoneFloat', 'pinned', 'gravK', 'gravGait', 'timeRate', 'invisible', 'casting', 'onFire', 'fireFrom', 'stunnedUntil', 'downUntil', 'animUntil', 'meleeAt', 'aiming', 'moving', 'path', 'zoneTactic', 'fogged', 'swim', 'plunge', 'wet', 'soaked', 'ragdoll', 'downAt', 'shield'];
/** Fields of a man kept and put back. */
const KEEP = ['p', 'yaw', 'pitch', 'health', 'dead', 'down', 'anim', 'wounds', 'focus', 'stamina', 'blood', 'state'];
/** Fields of a piece of furniture put back (whole, not burning, its lamp as it was). */
const FURNITURE = ['state', 'brokenBy', 'toBreak', 'burning', 'warm', 'maxT', 'lit', 'bulbOut', 'D'];

const copy = (v) => (v == null ? v : typeof v === 'object' ? structuredClone(v) : v);
const isNum = (v) => typeof v === 'number';

export function snapshotHall(sim, weather = null) {
  const w = sim.world;
  const N = w.N;
  // the voxels that are solid now: their every per-voxel value
  const idx = [];
  for (let i = 0; i < N; i++) if (w.mat[i]) idx.push(i);
  const solid = new Uint8Array(N);
  for (const i of idx) solid[i] = 1;
  const cells = Int32Array.from(idx);
  const perVoxel = {};
  const whole = {};
  for (const [k, v] of Object.entries(w)) {
    if (!ArrayBuffer.isView(v) || SCRATCH.test(k)) continue;
    const per = v.length / N;
    if (per === 1 || per === 3) {
      const out = new v.constructor(cells.length * per);
      for (let j = 0; j < cells.length; j++) for (let a = 0; a < per; a++) out[j * per + a] = v[cells[j] * per + a];
      perVoxel[k] = { per, vals: out };
    } else whole[k] = v.slice();
  }
  const bodies = (sim.rigid?.physics?.bodies ?? []).map((b) => ({ b, pos: b.pos.slice(), quat: b.quat.slice(), vel: b.vel.slice(), angVel: b.angVel.slice() }));
  const furniture = (w.furniture ?? []).map((f) => ({ f, keep: Object.fromEntries(FURNITURE.filter((k) => k in f).map((k) => [k, copy(f[k])])) }));
  const men = (w.enemies ?? []).map((e) => ({ e, keep: Object.fromEntries(KEEP.filter((k) => k in e).map((k) => [k, copy(e[k])])) }));
  const dogs = (w.dogs ?? []).map((d) => ({ d, p: d.p.slice(), yaw: d.yaw, mode: d.mode, health: d.health, dead: d.dead }));
  const zones = { gravityZones: (w.gravityZones ?? []).filter((Z) => !Z.spell), timeZones: (w.timeZones ?? []).filter((Z) => !Z.spell), weatherZones: (w.weatherZones ?? []).filter((Z) => !Z.spell) };
  // the loose things (the crates the spell book pulls in, a push knocks about): where they lay
  const loose = (w.loose ?? []).map((o) => ({ o, p: o.p.slice(), rot: (o.rot ?? [0, 0, 0]).slice() }));
  return { N, cells, solid, perVoxel, whole, bodies, furniture, men, dogs, zones, loose, weather: weather ? structuredClone(weather) : null, projectiles: (w.projectiles ?? []).length, shards: (w.shards ?? []).length };
}

/** What changed in the voxels since the snapshot (a cell solid then and changed, or solid now and not then). */
function voxelChanges(w, S) {
  const changed = [];
  const { mat, flags, fuel, char, melt, crack, coat, temp, moist } = w;
  const P = S.perVoxel;
  for (let j = 0; j < S.cells.length; j++) {
    const i = S.cells[j];
    if (mat[i] !== P.mat.vals[j] || flags[i] !== P.flags.vals[j] || fuel[i] !== P.fuel.vals[j] || char[i] !== P.char.vals[j] || melt[i] !== P.melt.vals[j] || crack[i] !== P.crack.vals[j] || coat[i] !== P.coat.vals[j] || Math.abs(temp[i] - P.temp.vals[j]) > 0.5 || Math.abs(moist[i] - P.moist.vals[j]) > 1e-3) changed.push(j);
  }
  const extra = [];
  for (let i = 0; i < S.N; i++) if (mat[i] && !S.solid[i]) extra.push(i);
  return { changed, extra };
}

export function restoreHall(sim, S, { weather = null } = {}) {
  const w = sim.world;
  const now = w.time ?? 0;
  // what the men hold is let go first (a body's force, a man held up)
  for (const e of w.enemies ?? []) if (e.tk) release(e);
  // the weather: as it was (a setting a spell added since: none)
  if (S.weather && weather) {
    const patch = structuredClone(S.weather);
    const live = sim.weatherSettings?.() ?? sim.weather ?? {};
    for (const [k, v] of Object.entries(live)) if (!(k in patch) && isNum(v)) patch[k] = 0;
    weather(patch);
  }
  // the spells under way and what they left
  w.weatherSpells = [];
  w.zoneSpells = [];
  for (const [k, keep] of Object.entries(S.zones)) w[k] = keep.length ? keep.slice() : k === 'weatherZones' ? [] : undefined;
  w.rainFieldKey = null;
  w.spellAreas = [];
  w.spellFx = [];
  w.spellAim = null;
  w.bolts = [];
  w.invisible = [];
  clearPass(w); // (a wall made fluid: set again, sim/passThrough.js)
  if (w.stirrers) w.stirrers = w.stirrers.filter((s) => !s.spell);
  // (the ward's canisters, a stone, a grenade: what was thrown since)
  if (w.projectiles) w.projectiles = w.projectiles.slice(0, S.projectiles);
  // the voxels
  const { changed, extra } = voxelChanges(w, S);
  for (const i of extra) w.clearVoxel(i);
  if (changed.length) {
    for (const [k, { per, vals }] of Object.entries(S.perVoxel)) {
      const v = w[k];
      if (!v || v.length !== S.N * per) continue;
      for (const j of changed) for (let a = 0; a < per; a++) v[S.cells[j] * per + a] = vals[j * per + a];
    }
  }
  if (changed.length || extra.length) {
    w.listDirty = true;
    w.structureDirty = true;
    w.geomVersion = (w.geomVersion ?? 0) + 1;
  }
  // the air and the columns, whole
  for (const [k, v] of Object.entries(S.whole)) if (w[k]?.length === v.length) w[k].set(v);
  // the loose things: back where they lay, not pulled, flying or gone (a body a push gave one: dropped)
  w.bookPulls = [];
  if (S.loose) {
    const rig = sim.rigid;
    for (const q of S.loose) {
      const o = q.o;
      const b = rig?.loose?.get?.(o);
      if (b) {
        rig.physics?.removeBody?.(b);
        rig.loose.delete(o);
      }
      Object.assign(o, { p: q.p.slice(), rot: q.rot.slice(), v: [0, 0, 0], gone: false, vanished: false, held: false, flying: false, rigid: false });
    }
    w.loose = S.loose.map((q) => q.o);
  }
  // the bodies
  for (const q of S.bodies) {
    const b = q.b;
    b.pos = q.pos.slice();
    b.quat = q.quat.slice();
    b.vel = q.vel.slice();
    b.angVel = q.angVel.slice();
    if (b.R && b.updateDerived) b.updateDerived();
    b.sleeping = false;
    b.sleepTime = 0;
    b.wake?.();
  }
  // (a piece broken since: whole again, its body back in the world; the shards and the bodies made since gone)
  const phys = sim.rigid?.physics;
  const had = new Set(S.bodies.map((q) => q.b));
  for (const q of S.furniture) {
    const f = q.f;
    const broke = q.keep.state === 'ok' && f.state !== 'ok';
    for (const k of FURNITURE) if (k in q.keep) f[k] = copy(q.keep[k]);
    else delete f[k];
    if (broke) {
      for (const st of f.seats ?? []) st.usable = true;
      if (f.bedSpot) f.bedSpot.usable = true;
    }
  }
  if (phys) {
    for (const b of phys.bodies.slice()) if (!had.has(b)) phys.removeBody(b);
    for (const q of S.bodies) if (!phys.bodies.includes(q.b)) phys.addBody(q.b);
  }
  if (w.shards) w.shards = w.shards.slice(0, S.shards);
  // the men and the dog
  for (const { e, keep } of S.men) {
    for (const k of TRANSIENT) if (k in e) e[k] = k === 'path' ? null : undefined;
    for (const [k, v] of Object.entries(keep)) e[k] = copy(v);
    e.vel = [0, 0, 0];
    e.speed = 0;
    e.spellReady = {};
  }
  for (const q of S.dogs) Object.assign(q.d, { p: q.p.slice(), yaw: q.yaw, mode: q.mode, health: q.health, dead: q.dead, zoneFloat: undefined, thrown: undefined });
  (w.events ??= []).push({ type: 'hallReset', time: now, voxels: changed.length, cleared: extra.length });
  return { voxels: changed.length, cleared: extra.length };
}
