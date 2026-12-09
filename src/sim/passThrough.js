import { MATERIALS } from './materials.js';
import { walkCells } from './raycast.js';
import { ballisticClass } from './ballistics.js';
import { groundAt } from './ground.js';
import { proficiency } from '../ai/skills.js';

/**
 * The pass-through spell (docs/TODO.md item 23; PLAN3 ER): cast on a wall (a door, a gate, a floor)
 * it turns an area of it into a fluid for a while, by the spell's power and the caster's skill.
 *
 *  - **The area:** where his aim meets the wall, a doorway (2r wide, ~2 m high, from the floor he
 *    stands on) through the wall's whole thickness (no more than PASS.maxThick: it must open on the
 *    far side); on a floor or a ceiling a square of 2r. Stone, brick, wood, earth, concrete flow;
 *    metal and glass do not (a steel wall, a steel bar in a brick wall stays). It costs focus by its
 *    area and the wall's thickness (castSpell's cost × area / A0 × thickness / T0) and lasts
 *    PASS.dur × (0.6 + 0.8 × his Magic skill) × its power.
 *  - **The world:** the voxels stay where they are, their material, their strength (the wall holds
 *    its load: sim/collapse.js never sees a change); the cells are marked fluid (w.passCells, a
 *    set of voxel indices, null when there is none) and every walker's rule reads it:
 *    sim/undergrowth.js passable (the guards', the squads', the player's solid test, the nav grid's
 *    `blocks`), sim/ground.js groundAt (a fluid cell is no floor to a walker: as a plant is not),
 *    so the paths (sim/nav.js, the guards' lattice) go through it once it is open (a navChange
 *    event there: the tiles built again) and not once it has set.
 *  - **Passing through:** a body in it wades (passDrag: PASS.drag of his speed); where he goes in
 *    and comes out the surface rings (area.ripples: a crown and rings spreading from the entry, as
 *    a body falling into water: sim/waterBody.js cavityOf sizes the push), and while he is in it
 *    the faces are pushed in round him (area.dents: a dent with its crown, the Mexican hat of
 *    sim/waterBody.js pressCavity, on the face he is crossing). A round goes through as through
 *    water (sim/wounds.js shoot: roundThrough, the water's resistance by its length in it); a thrown
 *    thing (a grenade, a stone: sim/explosions.js) is slowed by its drag (PASS.objDrag) and goes on.
 *  - **Its end:** at its time it sets in PASS.setT s (the surface stills and hardens); whoever is
 *    in it then is pushed out to the nearer side. Broken (a dispel: ai/zoneMagic.js dispelAt, a
 *    magician who senses it: ai/magicAI.js) it sets at once and whoever is in it is hurt
 *    (PASS.hurt). A thing thrown still in it when it sets stays set in the wall.
 *  - **The AI:** planThrough (a man whose way round is long or none, a wall between him and where
 *    he goes: where to cast it) — ai/magicAI.js casts it for a magician with a way to go (m.passGoal)
 *    and walks him through.
 *
 *   planPass(w, eye, dir, o)          where it would go: { ok, why, c, n, u, v, kind, thick, sHalf, tMin, tMax, cells, mat, area, cost }
 *   castPassThrough(host, m, o)       cast (ai/magic.js castSpell's branch): the area opened → { ok, area, cost }
 *   stepPassThrough(host, dt)         its time, the bodies in it, the ripples, its setting
 *   passDrag(w, p)                    a walker's speed share at p (1: not in one)
 *   inPass(w, i)                      is voxel i fluid now
 *   passRipple(w, p, a)               a ring on the face nearest p (a thrown thing, a round)
 *   roundThrough(w, from, d, maxT)    a ray's first fluid stretch: { t, tOut, len, area, p, exit } or null
 *   breakPass(w, p, r, o)             the area nearest p within r broken (a dispel)
 *   planThrough(w, from, goal, o)     a wall in his way worth casting through: { at, n, thick, dist } or null
 *   clearPass(w)                      every area gone at once (the spell hall's reset)
 *   localOf(A, p)                     p in an area's frame: [s, t, depth]
 */
export const PASS = {
  cost: 30, // focus at its usual size (A0, T0)
  cooldown: 6,
  dur: 14, // s at a middling skill (× 0.6 + 0.8 · skill) and power 1
  r0: 0.6, // half its width (m): a doorway 1.2 m wide
  rMin: 0.4,
  rMax: 1.3,
  range: 6, // m from his eyes to the wall
  A0: 2.4, // m² its cost is for (1.2 × 2.0)
  T0: 0.5, // m of wall its cost is for
  maxThick: 1.6, // m: thicker, it does not reach through
  hMin: 1.95, // a doorway's height (m), the most
  hMax: 2.4,
  drag: 0.32, // a walker's speed share in it
  objDrag: 2.5, // a thrown thing's speed lost per second in it (× v)
  waterR: 1.2e3, // J/m a round loses in it (a third of water's, sim/ballistics.js BALLISTIC.water.R: a rifle round keeps ~2/3 through half a metre, a pistol's stops in ~0.4 m)
  fadeIn: 0.6, // s it takes to turn fluid
  setT: 0.8, // s it takes to set
  hurt: 35, // health lost by one caught in it when it is broken
  bodyR: 0.25,
  ripples: 10, // the most rings kept per area
};

/** Which stuffs flow (by their ballistic class): not metal, not glass. */
const FLOWS = { concrete: 1, stone: 1, brick: 1, wood: 1, earth: 1, sand: 1, soft: 1 };
export const flows = (m) => !!m && FLOWS[ballisticClass(MATERIALS[m])] === 1;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Is voxel i fluid now (a pass-through area's)? */
export const inPass = (w, i) => !!w.passCells && w.passCells.has(i);

/** p in the area's frame: s along u (its width), t along v (its height: from its floor on a wall), depth along n (0 at its front face, −thick at its back). */
export function localOf(A, p) {
  const r = [p[0] - A.c[0], p[1] - A.c[1], p[2] - A.c[2]];
  return [dot(r, A.u), dot(r, A.v), dot(r, A.n)];
}

/** The first solid voxel along a ray (and the face it went in by): { i, p, n, t } or null. */
function firstSolid(w, from, d, max) {
  let out = null;
  const { nx, ny, nz, mat } = w;
  walkCells(w.h, from, d, max, (x, y, z, t, t1, axis) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return false;
    const i = x + nx * (y + ny * z);
    const m = mat[i];
    if (!m || MATERIALS[m].fluidity >= 0.95) return false;
    const ax = axis >= 0 ? axis : Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2;
    const n = [0, 0, 0];
    n[ax] = d[ax] > 0 ? -1 : 1;
    out = { i, p: [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t], n, t, cell: [x, y, z] };
    return true;
  });
  return out;
}

/**
 * Where the spell would go along his aim (eye, unit dir; o.at: the point aimed at, o.r: half its
 * width, o.floor: the floor's height for a wall's doorway): the area and what it costs at power 1.
 */
export function planPass(w, eye, dir, o = {}) {
  if (!w?.mat) return { ok: false, why: 'no wall there' };
  const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / L, dir[1] / L, dir[2] / L];
  const reach = o.at ? Math.min(PASS.range + 1, Math.hypot(o.at[0] - eye[0], o.at[1] - eye[1], o.at[2] - eye[2]) + 0.8) : PASS.range;
  const hit = firstSolid(w, eye, d, reach);
  if (!hit) return { ok: false, why: 'no wall within reach' };
  const h = w.h;
  const r = Math.max(PASS.rMin, Math.min(PASS.rMax, o.r ?? PASS.r0));
  const n = hit.n;
  const wall = n[1] === 0;
  const u = wall ? [-n[2], 0, n[0]] : [1, 0, 0];
  const v = wall ? [0, 1, 0] : [0, 0, n[1] > 0 ? 1 : -1];
  // (the face: the voxel boundary it went in by)
  const ax = n[0] ? 0 : n[1] ? 1 : 2;
  const face = (hit.cell[ax] + (n[ax] > 0 ? 1 : 0)) * h;
  // its thickness through the middle: solid voxels inward until the far side's air
  const inw = n.map((x) => -x);
  const thickAt = (q) => {
    let k = 0;
    const max = Math.ceil(PASS.maxThick / h) + 1;
    for (; k < max; k++) {
      const i = w.voxelAt(q[0] + inw[0] * (k + 0.5) * h, q[1] + inw[1] * (k + 0.5) * h, q[2] + inw[2] * (k + 0.5) * h);
      if (i < 0) return Infinity;
      const m = w.mat[i];
      if (!m || MATERIALS[m].fluidity >= 0.95) break;
      if (!flows(m)) return -1;
    }
    return k >= max ? Infinity : k * h;
  };
  const c = hit.p.slice();
  c[ax] = face;
  let tMin, tMax;
  if (wall) {
    // a doorway from the floor in front of it (his own, or the ground there) up
    const out = [c[0] + n[0] * 0.3, c[2] + n[2] * 0.3];
    const g = o.floor ?? groundAt(w, out[0], out[1], { from: c[1] + 0.2, through: 'plants', bodies: false })?.y ?? c[1] - 1;
    const y0 = Math.max(Math.round(g / h) * h, c[1] - PASS.hMax + 0.2);
    c[1] = y0;
    tMin = 0;
    tMax = Math.min(PASS.hMax, Math.max(PASS.hMin, r * 3.3));
  } else {
    tMin = -r;
    tMax = r;
  }
  const mid = [c[0] + v[0] * Math.min(1.1, tMax / 2) + inw[0] * 1e-3, c[1] + v[1] * Math.min(1.1, tMax / 2) + inw[1] * 1e-3, c[2] + v[2] * Math.min(1.1, tMax / 2) + inw[2] * 1e-3];
  const thick = thickAt(wall ? mid : c);
  if (thick < 0) return { ok: false, why: 'metal does not flow', hit };
  if (thick === Infinity) return { ok: false, why: 'too thick to reach through', hit };
  if (thick < h * 0.5) return { ok: false, why: 'no wall there', hit };
  // the cells: every flowing solid voxel of the box
  const cells = [];
  const ns = Math.round((2 * r) / h), nt = Math.round((tMax - tMin) / h), nd = Math.round(thick / h);
  const counts = {};
  for (let a = 0; a < ns; a++)
    for (let b = 0; b < nt; b++)
      for (let k = 0; k < nd; k++) {
        const s = -r + (a + 0.5) * h, t = tMin + (b + 0.5) * h, dd = (k + 0.5) * h;
        const i = w.voxelAt(c[0] + u[0] * s + v[0] * t + inw[0] * dd, c[1] + u[1] * s + v[1] * t + inw[1] * dd, c[2] + u[2] * s + v[2] * t + inw[2] * dd);
        if (i < 0) continue;
        const m = w.mat[i];
        if (!m || !flows(m) || MATERIALS[m].fluidity >= 0.95) continue;
        cells.push(i);
        counts[m] = (counts[m] ?? 0) + 1;
      }
  if (!cells.length) return { ok: false, why: 'nothing there that flows', hit };
  const mat = +Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const area = 2 * r * (tMax - tMin);
  const cost = Math.round(PASS.cost * Math.max(0.6, area / PASS.A0) * Math.max(0.6, thick / PASS.T0));
  return { ok: true, why: '', c, n: n.slice(), u, v, kind: wall ? 'wall' : n[1] > 0 ? 'floor' : 'ceiling', thick, sHalf: r, tMin, tMax, cells: Int32Array.from(cells), mat, matName: MATERIALS[mat].name, area, cost };
}

/** The set of fluid cells made again from the live areas (null: none: the fast path everywhere). */
function rebuildCells(w) {
  const live = (w.passAreas ?? []).filter((A) => A.state !== 'gone');
  if (!live.length) {
    w.passCells = null;
    return;
  }
  const S = new Set();
  for (const A of live) if (A.state !== 'set') for (const i of A.cells) S.add(i);
  w.passCells = S.size ? S : null;
}
function navEvent(w, A, now) {
  const R = Math.max(A.sHalf, (A.tMax - A.tMin) / 2) + A.thick + 1;
  (w.events ??= []).push({ type: 'navChange', pos: [A.c[0], A.c[1], A.c[2]], radius: R, time: now });
  w.passVersion = (w.passVersion ?? 0) + 1;
}

/**
 * Cast it (ai/magic.js castSpell: he knows it, has the focus for its base cost; this one checks
 * the area's own cost): o { at, dir, r, power, floor }. → { ok, why, area, cost, at }.
 */
export function castPassThrough(host, m, o = {}) {
  const w = host.world;
  const now = w.time ?? 0;
  const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
  let d = o.dir;
  if (o.at) {
    const q = [o.at[0] - eye[0], o.at[1] - eye[1], o.at[2] - eye[2]];
    const L = Math.hypot(...q) || 1;
    d = q.map((x) => x / L);
  }
  d ??= [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
  const P = planPass(w, eye, d, { at: o.at, r: o.r, floor: o.floor ?? m.p[1] });
  if (!P.ok) return P;
  if ((m.focus ?? 100) < P.cost) return { ok: false, why: 'not enough focus', cost: P.cost };
  const skill = m.magicSkill ?? proficiency(m, 'magic');
  const dur = PASS.dur * (0.6 + 0.8 * skill) * (o.power ?? 1);
  const A = { id: (w.passSeq = (w.passSeq ?? 0) + 1), ...P, t0: now, until: now + PASS.fadeIn + dur, state: 'open', k: 0, by: m, side: m.side ?? null, ripples: [], dents: [], bodies: new Map() };
  delete A.ok;
  delete A.why;
  (w.passAreas ??= []).push(A);
  rebuildCells(w);
  navEvent(w, A, now);
  (w.events ??= []).push({ type: 'passOpen', pos: [A.c[0], A.c[1] + 1, A.c[2]], time: now, name: `${P.matName} turned fluid for ${Math.round(dur)} s`, kind: A.kind, thick: A.thick });
  return { ok: true, area: A, cost: P.cost, at: [A.c[0] + A.v[0], A.c[1] + A.v[1], A.c[2] + A.v[2]] };
}

/** A ring on the area's face: face +1 its front, −1 its back; s, t in its frame; a (0..1) how strong. */
function ripple(A, face, s, t, a, now) {
  A.ripples.push({ face, s, t, t0: now, a: Math.min(1, a) });
  if (A.ripples.length > PASS.ripples) A.ripples.shift();
}

/** Is p (a body's feet) in A: within its width and height and between its faces (± r). */
function bodyIn(A, p, r = PASS.bodyR, tall = 1.75) {
  const [s, t, dd] = localOf(A, p);
  if (Math.abs(s) > A.sHalf + r * 0.5 || dd > r || dd < -A.thick - r) return null;
  if (A.kind === 'wall') {
    if (t < -0.3 || t > A.tMax - Math.min(1, tall * 0.5)) return null;
  } else if (Math.abs(t) > A.sHalf + r * 0.5) return null;
  else if (A.kind === 'floor' && (dd > tall || dd < -A.thick - tall)) return null;
  return { s, t, d: dd };
}

/** The bodies a pass area acts on: the men, you, the dogs. */
function bodiesOf(host) {
  const w = host.world;
  const out = [];
  for (const e of w.enemies ?? []) if (e.p && !e.dead && !e.vehicle && !e.inCar) out.push(e);
  const pl = host.player?.();
  if (pl?.p && !pl.dead) out.push(pl);
  for (const d of w.dogs ?? []) if (d.p && !d.dead) out.push(d);
  return out;
}

/** His speed's share at p (feet): PASS.drag in a fluid area (as it sets: thicker), 1 elsewhere. */
export function passDrag(w, p) {
  if (!w.passCells || !p) return 1;
  for (const A of w.passAreas) {
    if (A.state === 'set' || A.state === 'gone') continue;
    if (bodyIn(A, p)) return PASS.drag * (A.state === 'setting' ? 0.5 : 1);
  }
  return 1;
}

/** One caught in it as it sets: out to the nearer side (broken: hurt too). */
function pushOut(host, A, b, L, broken, now) {
  const w = host.world;
  const out = L.d > -A.thick / 2 ? PASS.bodyR + 0.08 - L.d : -A.thick - PASS.bodyR - 0.08 - L.d;
  const q = [b.p[0] + A.n[0] * out, b.p[1] + A.n[1] * out, b.p[2] + A.n[2] * out];
  const pl = host.player?.();
  if (b === pl) w.passPlayerPush = q;
  else b.p = q;
  if (broken) {
    if (host.hurt) host.hurt(b, PASS.hurt);
    else b.health = Math.max(0, (b.health ?? 100) - PASS.hurt);
  }
  (w.events ??= []).push({ type: broken ? 'passCaught' : 'passOut', pos: q.slice(), time: now, name: b.name ?? (b === pl ? 'you' : 'someone') });
}

/** Each step: the areas' time, who is in them (their entries, the dents round them), their setting. */
export function stepPassThrough(host, dt) {
  const w = host.world;
  if (!w.passAreas?.length) return;
  const now = w.time ?? 0;
  const bodies = bodiesOf(host);
  let changed = false;
  for (const A of w.passAreas) {
    if (A.state === 'gone') continue;
    // its fluidity: in over fadeIn, out over setT
    A.k = A.state === 'open' || A.state === 'setting' ? Math.max(0, Math.min(1, (now - A.t0) / PASS.fadeIn, (A.until + PASS.setT - now) / PASS.setT)) : 0;
    if (A.state === 'open' && now >= A.until) {
      A.state = 'setting';
      (w.events ??= []).push({ type: 'passSetting', pos: [A.c[0], A.c[1] + 1, A.c[2]], time: now, name: A.broken ? 'broken' : 'its time' });
    }
    if (A.state === 'setting' && now >= A.until + PASS.setT) {
      // set: whoever is in it out
      for (const b of bodies) {
        const L = bodyIn(A, b.p, PASS.bodyR * 0.5);
        if (L && L.d < PASS.bodyR * 0.5 && L.d > -A.thick - PASS.bodyR * 0.5) pushOut(host, A, b, L, !!A.broken, now);
      }
      A.state = 'set';
      A.setAt = now;
      changed = true;
      navEvent(w, A, now);
      (w.events ??= []).push({ type: 'passSet', pos: [A.c[0], A.c[1] + 1, A.c[2]], time: now, name: A.broken ? 'broken: set at once' : 'set hard again' });
      continue;
    }
    if (A.state === 'set') {
      // (drawn setting a moment more, then gone)
      if (now - A.setAt > 0.4) (A.state = 'gone'), (changed = true);
      continue;
    }
    // the bodies in it: their entries and exits (rings), the dents round them
    A.dents.length = 0;
    const seen = new Set();
    for (const b of bodies) {
      const L = bodyIn(A, b.p);
      const prev = A.bodies.get(b);
      if (!L) {
        if (prev) {
          // out of it: the surface closing over behind him
          if (prev.d < -A.thick / 2 || prev.d > 0) ripple(A, prev.d > -A.thick / 2 ? 1 : -1, prev.s, prev.t + 1, 0.6, now);
          A.bodies.delete(b);
        }
        continue;
      }
      seen.add(b);
      const chest = A.kind === 'wall' ? L.t + 1.05 : L.t;
      if (prev) {
        const v = Math.abs(L.d - prev.d) / Math.max(1e-3, dt);
        // a face crossed: a ring there (in: its crown; out: the surface closing over)
        for (const [fd, face] of [[0, 1], [-A.thick, -1]]) if ((prev.d - fd) * (L.d - fd) < 0) ripple(A, face, L.s, chest, 0.5 + 0.4 * Math.min(1, v / 1.5), now);
      } else {
        // in: the entry, a crown and rings (the faster, the stronger)
        ripple(A, L.d > -A.thick / 2 ? 1 : -1, L.s, chest, 0.8, now);
        (w.events ??= []).push({ type: 'passEnter', pos: b.p.slice(), time: now, name: b.name ?? 'someone' });
      }
      A.bodies.set(b, { s: L.s, t: L.t, d: L.d });
      // the faces pushed in round him where his body is through them
      for (const [fd, face] of [[0, 1], [-A.thick, -1]]) {
        const gap = Math.abs(L.d - fd);
        if (gap < PASS.bodyR + 0.12) A.dents.push({ face, s: L.s, t: chest, amp: Math.min(1, (PASS.bodyR + 0.12 - gap) / PASS.bodyR) * 0.12, rs: 0.3, rt: A.kind === 'wall' ? 0.85 : 0.3 });
      }
    }
    for (const b of [...A.bodies.keys()]) if (!seen.has(b) && !bodies.includes(b)) A.bodies.delete(b);
    A.ripples = A.ripples.filter((R) => now - R.t0 < 3);
  }
  if (changed) {
    w.passAreas = w.passAreas.filter((A) => A.state !== 'gone');
    rebuildCells(w);
  }
}

/** A ring on the face of the area nearest p (a thrown thing in, a round through): a 0..1. */
export function passRipple(w, p, a = 0.5) {
  if (!w.passAreas?.length) return null;
  const now = w.time ?? 0;
  for (const A of w.passAreas) {
    if (A.state !== 'open' && A.state !== 'setting') continue;
    const [s, t, d] = localOf(A, p);
    if (Math.abs(s) > A.sHalf + 0.3 || t < A.tMin - 0.3 || t > A.tMax + 0.3 || d > 0.4 || d < -A.thick - 0.4) continue;
    ripple(A, d > -A.thick / 2 ? 1 : -1, s, t, a, now);
    return A;
  }
  return null;
}

/** The area a fluid voxel belongs to. */
function areaOfCell(w, i) {
  for (const A of w.passAreas ?? []) if ((A.state === 'open' || A.state === 'setting') && A.cells.includes(i)) return A;
  return null;
}

/**
 * A ray's first stretch through a fluid area (before any solid): { t (in), tOut, len, area, p, exit }
 * or null (none, or a solid first).
 */
export function roundThrough(w, from, d, maxT) {
  if (!w.passCells) return null;
  const { nx, ny, nz, mat } = w;
  let tin = -1, tout = -1, first = -1;
  walkCells(w.h, from, d, maxT, (x, y, z, t0, t1) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return tin >= 0 ? ((tout = t0), true) : false;
    const i = x + nx * (y + ny * z);
    if (w.passCells.has(i)) {
      if (tin < 0) (tin = t0), (first = i);
      tout = t1;
      return false;
    }
    if (tin >= 0) return (tout = t0), true;
    const m = mat[i];
    return !!m && MATERIALS[m].fluidity < 0.95; // (a solid first: no)
  });
  if (tin < 0) return null;
  const at = (t) => [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
  return { t: tin, tOut: tout, len: tout - tin, area: areaOfCell(w, first), p: at(tin), exit: at(tout + 0.02) };
}

/** Break the area nearest p within r (a dispel): it sets at once, whoever is in it hurt. → the area or null. */
export function breakPass(w, p, r = 6, o = {}) {
  const now = w.time ?? 0;
  let best = null, bd = Infinity;
  for (const A of w.passAreas ?? []) {
    if (A.state !== 'open' || A.broken) continue;
    if (o.notSide !== undefined && A.side === o.notSide && A.side != null) continue;
    const dd = Math.hypot(A.c[0] - p[0], A.c[1] + 1 - p[1], A.c[2] - p[2]) - A.sHalf;
    if (dd < r && dd < bd) (bd = dd), (best = A);
  }
  if (!best) return null;
  best.broken = true;
  best.until = Math.min(best.until, now);
  (w.events ??= []).push({ type: 'passBroken', pos: [best.c[0], best.c[1] + 1, best.c[2]], time: now, name: o.by ?? 'a dispel' });
  return best;
}

/** Every area gone at once, its cells solid again (a reset). */
export function clearPass(w) {
  if (!w.passAreas?.length && !w.passCells) return;
  const now = w.time ?? 0;
  for (const A of w.passAreas ?? []) navEvent(w, A, now);
  w.passAreas = [];
  w.passCells = null;
  w.passPlayerPush = null;
}

/**
 * A wall between `from` (feet) and `goal` worth casting through: the first solid on the line at
 * chest height within o.near m (default PASS.range − 1.6: within reach of his eyes), no thicker than
 * PASS.maxThick, flowing, open beyond. → { at (on its face, chest high), n, thick, dist } or null.
 */
export function planThrough(w, from, goal, o = {}) {
  const near = o.near ?? PASS.range - 1.6;
  const v = [goal[0] - from[0], 0, goal[2] - from[2]];
  const L = Math.hypot(v[0], v[2]);
  if (L < 0.5) return null;
  const d = [v[0] / L, 0, v[2] / L];
  const eye = [from[0], from[1] + 1.5, from[2]];
  const hit = firstSolid(w, [from[0], from[1] + 1.1, from[2]], d, Math.min(L, near));
  if (!hit) return null;
  const P = planPass(w, eye, [hit.p[0] - eye[0], hit.p[1] - eye[1], hit.p[2] - eye[2]], { at: hit.p, r: o.r ?? PASS.r0, floor: from[1] });
  if (!P.ok) return null;
  return { at: hit.p, n: P.n, thick: P.thick, dist: hit.t, cost: P.cost };
}
