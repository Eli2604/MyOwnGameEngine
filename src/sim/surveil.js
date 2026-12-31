/**
 * Surveillance: security cameras, the power and the server behind them, the monitor wall, and the
 * world's reflective surfaces as the agents use them (library/models/cctv.json …; ai/reflect.js,
 * ai/glass.js; drawn by render/surveil.js). Plain logic, no three.js.
 *
 * Cameras (w.cctvs): a fixed one sees its cone, a pan one sweeps its arc, a dome all round under
 * it; each looks a few times a second with the agents' own rule (ai/perception.js perceive: its
 * reach, its field, noticing over a moment, the light: infrared while it has power; through glass
 * as ai/glass.js says). What it sees goes to its server: a guard at the monitor wall of that server
 * (a guard of its side within MANNED m of it) raises the guards at once; a server with analytics
 * raises them itself after a moment; otherwise it is only recorded. The guards are sent as an alarm
 * sends them (sim/alarms.js sendGuards).
 *
 * A camera works while (cameraState):
 *   - it is whole: its housing's hardening (HARDENING) against the rounds that strike it (the
 *     'shot' events: the energy of each, less what the housing turns away, wears its strength), a
 *     blow (strikeDevice), a blast near it (the 'explosion' events), its voxels mostly gone;
 *   - its power cable to its cabinet and its data cable to its server are whole (cutCable);
 *   - its cabinet has power: switched on (switchCabinet), its main cable whole, the cabinet itself
 *     whole (a round, a charge in it);
 *   - its server is up: not shot to pieces, not blown up, not burnt (its voxels hot: a fire in the
 *     server room), not soaked (a sprinkler going off over it).
 * The cabinet also feeds the building's lights: the lamps of its `feeds` group go out with it.
 * The guards notice: a guard at the monitors sees a feed go dead and sends someone to look; the
 * lights going out of themselves sends them to the cabinet.
 *
 * Reflections: w.mirrors is what ai/perception.js bounces sight lines off: the placed mirrors
 * (library/models/mirror.json), both faces of every window (glass: a mirror against a dark
 * room; its back light measured each second) and the cars' wing mirrors and paint. A guard or a
 * soldier who thinks the enemy watches him in one breaks it (a round, or a blow close by), or
 * keeps out of what it shows (wary). They also look for dangers (charges, trip wires, a laser
 * dot) and hiding places directly or in a mirror (spotDangers).
 */
import { shoot } from './wounds.js';
import { emitSound, perceive, eyeOf, headOf, viewFactor } from '../ai/perception.js';
import { makeSurface, reflectedSight, carSurfaces, leastShown } from '../ai/reflect.js';
import { mirrorSurfaces, hasMirrors } from './carMirrors.js';
import { seeThrough, lightLevel } from '../ai/glass.js';
import { sideOf, hostile, PLAYER_SIDE } from '../ai/sides.js';
import { handKind } from '../ai/weapons.js';
import { sendGuards } from './alarms.js';
import { stepDarken } from '../ai/darken.js';
import { skyLight } from './lights.js';
import { cursor } from './events.js';

const { hypot, max, min, abs, sqrt, atan2, cos, sin } = Math;
const DEG = Math.PI / 180;

/**
 * Housings: armour (J of a round's energy it turns away), hp (J it takes beyond that to break),
 * blast (how near a blast must be to break it: (radius / d)² / 4 above this). A 9 mm round has
 * ~450 J, a 5.56 rifle round ~1750, a machine gun's ~3500, a .50's ~18 000.
 */
export const HARDENING = {
  plain: { armour: 0, hp: 1, blast: 0.12 },
  vandal: { armour: 300, hp: 2500, blast: 0.4 },
  armoured: { armour: 2500, hp: 5000, blast: 1.6 },
};
/** The other devices' strength, and their size for a round to strike them (m, a half box or radius). */
export const DEVICE = {
  cabinet: { armour: 500, hp: 2500, blast: 0.5, r: 0.5 },
  server: { armour: 150, hp: 2200, blast: 0.3, r: 0.55 },
  camera: { r: 0.2 },
  mirror: { armour: 0, hp: 1, blast: 0.05 },
  metal: { armour: 400, hp: 1500, blast: 0.3 },
};
/** A guard within this of a monitor wall (m) watches it. */
export const MANNED = 4;
/** How long before a sighting raises the guards (s): a man at the monitors, the server's analytics. */
export const RAISE_T = { watcher: 1.0, analytics: 3.0 };
/** A server soaked this long (s) by a sprinkler, or hotter than this (°C), is down. */
export const SERVER_WET_T = 3, SERVER_HOT = 75;
/** How often the cameras look (s), the agents check the mirrors (s). */
const LOOK_DT = 0.2, WARY_DT = 0.5;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The distance from p to the segment a–b. */
export function segDist(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = L2 > 0 ? max(0, min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2)) : 0;
  return hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}
const nearestOf = (list, p, side, name) => {
  if (!list?.length) return null;
  if (name) {
    const n = list.find((x) => x.name === name);
    if (n) return n;
  }
  let best = null, bd = Infinity;
  for (const x of list) {
    if (side && x.side && x.side !== 'none' && side !== 'none' && x.side !== side) continue;
    const d = dist(x.p, p);
    if (d < bd) (bd = d), (best = x);
  }
  return best;
};

/**
 * A camera's cable to a cabinet or a server (to), as it would be run: from a pole camera down the
 * pole and along the ground to the foot of what it goes to, then up; from one on a wall or a ceiling
 * up to just under the ceiling, along it square to the walls (along z, then x: in to a cabinet from
 * its side, not along the main cable out of its front) to over what it goes to, then down. off (m):
 * the run beside another's (a camera's data cable beside its power). { pts, a, b, cut }. Drawn as
 * they run (render/surveil.js): what a cut is made at is what is seen.
 */
export function cableRoute(c, to, off = 0) {
  const floor = c.p[1] - (c.mount === 'ceiling' ? c.height - 0.32 : c.height) + 0.05;
  const run = c.mount === 'pole' ? floor : c.p[1] + (c.mount === 'ceiling' ? 0.27 : 0.15);
  const [x0, z0] = [c.p[0] + off, c.p[2] + off], [x1, z1] = [to.p[0] + off, to.p[2] + off];
  const pts = [c.p.slice(), [x0, run, z0], [x0, run, z1], [x1, run, z1], to.p.slice()];
  return { pts, a: pts[0], b: pts[pts.length - 1], cut: false };
}
/** The distance from p to a cable (its runs). */
export function cableDist(p, L) {
  let d = Infinity;
  for (let k = 1; k < L.pts.length; k++) d = min(d, segDist(p, L.pts[k - 1], L.pts[k]));
  return d;
}

/** Once, at the start: link each camera to its cabinet and server, its cables; the mirrors; the devices' voxels. */
export function initSurveil(sim) {
  const w = sim.world;
  if (w.surveilReady) return;
  w.surveilReady = true;
  const cams = (w.cctvs ??= []);
  for (const C of w.cabinets ?? []) Object.assign(C, { kind: 'cabinet', on: C.on !== false, hp: DEVICE.cabinet.hp, broken: false, main: { a: C.mainA, b: C.mainB, cut: false }, vox: [] });
  for (const S of w.servers ?? []) Object.assign(S, { kind: 'server', hp: DEVICE.server.hp, broken: false, wetT: 0, vox: [] });
  cams.forEach((c, k) => {
    const H = HARDENING[c.hardening] ?? HARDENING.plain;
    c.id = k;
    c.hp = H.hp;
    c.broken = false;
    c.cab = nearestOf(w.cabinets, c.p, c.side, c.cabinet);
    c.srv = nearestOf(w.servers, c.p, c.side, c.server);
    c.cables = { power: c.cab ? cableRoute(c, c.cab) : null, data: c.srv ? cableRoute(c, c.srv, 0.04) : null };
    c.panAng = 0;
    c.panDir = 1;
    c.base = c.face.slice();
    c.vox = [];
  });
  // (a monitor wall: its server's feeds; its power from its cabinet, the nearest of its side unless named)
  for (const M of w.monitors ?? []) {
    M.srv = nearestOf(w.servers, M.p, M.side, M.server);
    M.cab = nearestOf(w.cabinets, M.p, M.side, M.cabinet);
  }
  // the devices' voxels (by their owner), to see them blown or burnt away
  const byOwner = new Map();
  for (const d of [...cams, ...(w.cabinets ?? []), ...(w.servers ?? [])]) if (d.owner >= 0) byOwner.set(d.owner, d);
  if (byOwner.size && w.solids) {
    if (w.listDirty) w.rebuildLists?.();
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      const d = byOwner.get(w.owner[i]);
      if (d) d.vox.push(i);
    }
    for (const d of byOwner.values()) d.vox0 = d.vox.length;
  }
  // the surfaces: the placed mirrors, both faces of the windows
  w.mirrorsFixed = (w.mirrorSpecs ?? []).map((M) => makeSurface(M.kind, M.c, M.n, M.width, M.height, { owner: M.owner, placed: true }));
  for (const W of w.windows ?? []) {
    const P = W.params ?? {};
    const c = [W.origin[0], W.origin[1] + (P.height ?? 1.4) / 2, W.origin[2]];
    for (const s of [1, -1]) w.mirrorsFixed.push(makeSurface(P.shop ? 'shopWindow' : 'glass', c, [W.out[0] * s, W.out[1] * s, W.out[2] * s], P.width ?? 1.2, P.height ?? 1.4, { window: W }));
  }
  w.mirrors = w.mirrorsFixed.slice();
}

/** Has the surveillance anything to do in this world? */
const active = (w) => w.cctvs?.length || w.cabinets?.length || w.mirrorSpecs?.length || w.windows?.length || w.cars?.length;

/** The light of the sky now (0..1): sim/lights.js (the sun, the moon, the clouds; underground none). */
export { skyLight };

/** Is p indoors (a ceiling over its air cell)? */
export function indoorsAt(sim, p) {
  const w = sim.world;
  if (!w.capped) return false;
  const a = sim.airCellAt?.(p[0], p[1], p[2]);
  return a >= 0 ? !!w.capped[a] : false;
}

/* ------------------------------------------------------------------ the power and the cameras */
/** Has the cabinet power (on, its main cable whole, itself whole)? */
export const cabinetLive = (C) => !!C && C.on && !C.broken && !C.main?.cut;
/** Is the server up? */
export const serverUp = (S) => !!S && !S.broken;
/**
 * A camera's state: { up (it sees), feeds (its picture gets to the server), why (why not) }.
 */
export function cameraState(c) {
  if (c.broken) return { up: false, feeds: false, why: 'broken' };
  if (c.cables?.power?.cut) return { up: false, feeds: false, why: 'power cable cut' };
  if (c.cab && !cabinetLive(c.cab)) return { up: false, feeds: false, why: c.cab.broken ? 'cabinet destroyed' : c.cab.main?.cut ? 'main cable cut' : 'power off' };
  if (c.cables?.data?.cut) return { up: true, feeds: false, why: 'data cable cut' };
  if (c.srv && !serverUp(c.srv)) return { up: true, feeds: false, why: `server ${c.srv.why ?? 'down'}` };
  return { up: true, feeds: !!c.srv || !c.cables?.data, why: null };
}

/** Has a monitor wall power (its cabinet live; none: on the mains, always)? */
export const monitorPowered = (M) => !M?.cab || cabinetLive(M.cab);
/**
 * What a screen of a monitor wall shows (render/surveil.js): 'off' (the wall without power: black),
 * 'status' (no camera on this channel: the recorder's channel list), 'loss' (the camera dead, its
 * cable cut, its server down: VIDEO LOSS), 'live' (its picture).
 */
export function screenState(M, c) {
  if (!monitorPowered(M)) return 'off';
  if (M?.srv && !serverUp(M.srv)) return 'loss';
  if (!c) return 'status';
  const st = c.state ?? cameraState(c);
  return c.broken || !st.up || !st.feeds ? 'loss' : 'live';
}

/** Switch a cabinet on or off (k: its index or itself). by: who. */
export function switchCabinet(sim, k, on, by = null) {
  const C = typeof k === 'number' ? sim.world.cabinets?.[k] : k;
  if (!C) return false;
  C.on = !!on;
  C.offBy = on ? null : by;
  sim.world.events?.push({ type: 'power', pos: C.p.slice(), time: sim.world.time, name: `${C.name}: switched ${on ? 'on' : 'off'}` });
  return true;
}

/**
 * Cut whatever cable runs within r of p (a camera's power or data cable, a cabinet's main): with
 * wire cutters, a knife, a round. Returns what was cut: [{ what, camera?, cabinet? }].
 */
export function cutCable(sim, p, r = 0.5, by = null) {
  const w = sim.world;
  const cut = [];
  for (const c of w.cctvs ?? [])
    for (const key of ['power', 'data']) {
      const L = c.cables?.[key];
      if (L && !L.cut && cableDist(p, L) <= r) {
        L.cut = true;
        L.by = by;
        L.at = p.slice(); // (where: the gap drawn there, render/surveil.js)
        cut.push({ what: `${key} cable`, camera: c });
      }
    }
  for (const C of w.cabinets ?? [])
    if (!C.main.cut && segDist(p, C.main.a, C.main.b) <= r) {
      C.main.cut = true;
      C.offBy = by;
      cut.push({ what: 'main cable', cabinet: C });
    }
  if (cut.length) w.events?.push({ type: 'cableCut', pos: p.slice(), time: w.time, name: cut.map((x) => x.what).join(', ') + ' cut' });
  return cut;
}

/** Damage a device (a camera, a cabinet, a server, a mirror) by energy E (J) of a round or a blow. */
export function strikeDevice(sim, d, E, how = 'round') {
  if (!d || d.broken) return false;
  const H = d.kind === 'cabinet' ? DEVICE.cabinet : d.kind === 'server' ? DEVICE.server : d.n ? (d.kind === 'metal' ? DEVICE.metal : DEVICE.mirror) : HARDENING[d.hardening] ?? HARDENING.plain;
  const dmg = max(0, E - H.armour);
  d.hits = (d.hits ?? 0) + 1;
  if (dmg <= 0) return false;
  d.hp = (d.hp ?? H.hp) - dmg;
  if (d.hp > 0) return false;
  breakDevice(sim, d, how);
  return true;
}

function breakDevice(sim, d, how) {
  const w = sim.world;
  d.broken = true;
  d.why = how;
  const p = d.p ?? d.c;
  const glass = d.n && d.kind !== 'metal';
  emitSound(w, { pos: p, loudness_dB: glass ? 90 : 80, kind: glass ? 'glass' : 'impact' });
  const label = d.n ? (d.window ? 'a window' : 'a mirror') : d.kind === 'cabinet' ? d.name : d.kind === 'server' ? d.name : `camera ${d.name}`;
  w.events?.push({ type: d.n ? 'mirrorBroken' : 'deviceBroken', pos: p.slice(), time: w.time, name: `${label} broken (${how})` });
}

/* ------------------------------------------------------------------ what strikes them */
function devices(w) {
  return [...(w.cctvs ?? []), ...(w.cabinets ?? []), ...(w.servers ?? []), ...(w.mirrorsFixed ?? []).filter((S) => S.placed)];
}
/** How near (m) a round must pass a device to strike it. */
function hitR(d) {
  if (d.n) return 0.12;
  return (DEVICE[d.kind] ?? DEVICE.camera).r;
}
/** Does the segment a–b cross a surface S inside its face? */
function crossesSurface(S, a, b) {
  const da = (a[0] - S.c[0]) * S.n[0] + (a[1] - S.c[1]) * S.n[1] + (a[2] - S.c[2]) * S.n[2];
  const db = (b[0] - S.c[0]) * S.n[0] + (b[1] - S.c[1]) * S.n[1] + (b[2] - S.c[2]) * S.n[2];
  if (da < -0.02 || db > 0.25) return false; // (from in front, into it or ending at it)
  const t = abs(da - db) < 1e-9 ? 1 : max(0, min(1, da / (da - db)));
  const x = [a[0] + (b[0] - a[0]) * t - S.c[0], a[1] + (b[1] - a[1]) * t - S.c[1], a[2] + (b[2] - a[2]) * t - S.c[2]];
  return abs(x[0] * S.u[0] + x[1] * S.u[1] + x[2] * S.u[2]) <= S.hw + 0.05 && abs(x[0] * S.v[0] + x[1] * S.v[1] + x[2] * S.v[2]) <= S.hh + 0.05;
}
function readEvents(sim) {
  const w = sim.world;
  const devs = devices(w);
  for (const e of cursor(w, 'surveil').read()) {
    if (e.type === 'shot' && e.pos && e.end) {
      const E = e.energy ?? 1750;
      for (const d of devs) {
        if (d.broken) continue;
        const hit = d.n ? crossesSurface(d, e.pos, e.end) : segDist(d.p, e.pos, e.end) <= hitR(d);
        if (hit) strikeDevice(sim, d, E, 'shot');
      }
      // a round through a cable (thin: it must pass within a few cm)
      for (const c of w.cctvs ?? []) for (const key of ['power', 'data']) {
        const L = c.cables?.[key];
        if (L && !L.cut && cableHit(L, e.pos, e.end)) (L.cut = true), (L.by = 'shot');
      }
    } else if (e.type === 'explosion' && e.pos) {
      const R = e.radius ?? 3;
      for (const d of devs) {
        if (d.broken) continue;
        const H = d.kind === 'cabinet' ? DEVICE.cabinet : d.kind === 'server' ? DEVICE.server : d.n ? DEVICE.mirror : HARDENING[d.hardening] ?? HARDENING.plain;
        const dd = max(0.3, dist(d.p ?? d.c, e.pos));
        if ((R / dd) ** 2 / 4 > H.blast) breakDevice(sim, d, 'blast');
      }
      for (const c of w.cctvs ?? []) for (const key of ['power', 'data']) {
        const L = c.cables?.[key];
        if (L && !L.cut && cableDist(e.pos, L) < R * 0.3) (L.cut = true), (L.by = 'blast');
      }
      for (const C of w.cabinets ?? []) if (!C.main.cut && segDist(e.pos, C.main.a, C.main.b) < R * 0.3) C.main.cut = true;
    }
  }
}
/** Does a round's way a–b pass within 4 cm of the cable L (a thin line)? */
function cableHit(L, a, b) {
  // (each run sampled every ~2 cm, only where the round's way comes within a metre of it)
  for (let k = 1; k < L.pts.length; k++) {
    const A = L.pts[k - 1], B = L.pts[k];
    if (segDist(A, a, b) > dist(A, B) + 1) continue;
    const n = min(600, max(8, Math.ceil(dist(A, B) / 0.02)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (segDist([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], a, b) < 0.04) return true;
    }
  }
  return false;
}

/** Each second: blown or burnt away (their voxels), the server room's heat and its sprinklers. */
function checkDevices(sim, dt) {
  const w = sim.world;
  for (const d of [...(w.cctvs ?? []), ...(w.cabinets ?? []), ...(w.servers ?? [])]) {
    if (d.broken || !d.vox0) continue;
    let left = 0;
    for (const i of d.vox) if (w.mat[i] && w.owner[i] === d.owner) left++;
    if (left < d.vox0 * 0.5) breakDevice(sim, d, 'destroyed');
  }
  for (const S of w.servers ?? []) {
    if (S.broken) continue;
    let hot = -Infinity;
    for (const i of S.vox) if (w.temp[i] > hot) hot = w.temp[i];
    const a = sim.airCellAt?.(S.p[0], S.p[1], S.p[2]);
    if (a >= 0 && w.airT) hot = max(hot, w.airT[a] - 15);
    if (hot > SERVER_HOT) {
      breakDevice(sim, S, 'burnt');
      continue;
    }
    const wet = (w.sprinklers ?? []).some((q) => q.active && hypot(q.p[0] - S.p[0], q.p[2] - S.p[2]) < (q.radius ?? 2) + 0.8 && q.p[1] > S.p[1]);
    S.wetT = wet ? S.wetT + dt : 0;
    if (S.wetT > SERVER_WET_T) {
      breakDevice(sim, S, 'soaked');
    }
  }
}

/* ------------------------------------------------------------------ seeing */
/** Where a pan camera looks now (its base direction turned by its pan angle). */
function faceNow(c) {
  if (c.kind !== 'pan' || !c.sweep) return c.base;
  const a = c.panAng * DEG, ca = cos(a), sa = sin(a);
  const [x, y, z] = c.base;
  return [x * ca + z * sa, y, -x * sa + z * ca];
}
/** Is p within the camera's view (its cone, a dome's half sphere under it), ignoring walls? */
export function inCameraView(c, p, face = faceNow(c)) {
  const d = sub(p, c.p);
  const L = hypot(d[0], d[1], d[2]);
  if (L > c.range || L < 0.2) return false;
  if (c.kind === 'dome' || c.fov >= 360) return d[1] < 0.3 * L;
  const fl = hypot(face[0], face[2]) || 1;
  const hd = hypot(d[0], d[2]) || 1;
  const ch = (d[0] * face[0] + d[2] * face[2]) / (hd * fl);
  if (acosC(ch) > (c.fov / 2) * DEG) return false;
  // up and down: its frame is ~0.6 as tall as it is wide
  const pitchF = atan2(face[1], fl), pitchD = atan2(d[1], hd);
  return abs(pitchD - pitchF) <= (c.fov * 0.3 + 4) * DEG;
}
const acosC = (x) => Math.acos(max(-1, min(1, x)));
/** Every way the camera looks over its sweep (a pan camera's whole arc). */
export function inCameraSweep(c, p) {
  if (c.kind !== 'pan' || !c.sweep) return inCameraView(c, p, c.base);
  for (let a = -c.sweep / 2; a <= c.sweep / 2 + 1e-6; a += 10) {
    const r = a * DEG;
    const f = [c.base[0] * cos(r) + c.base[2] * sin(r), c.base[1], -c.base[0] * sin(r) + c.base[2] * cos(r)];
    if (inCameraView(c, p, f)) return true;
  }
  return false;
}

/** Who a camera looks for: you and the people of every side hostile to it. */
function targetsOf(sim, side) {
  const w = sim.world;
  const out = [];
  const pl = sim.ai?.player;
  if (pl?.p && !pl.dead && hostile(side, PLAYER_SIDE)) out.push(pl);
  for (const e of w.enemies ?? []) if (!e.dead && !e.aboard && !e.civilian && hostile(side, sideOf(e))) out.push(e);
  return out;
}
function camLos(sim) {
  const w = sim.world;
  return (a, b) => seeThrough(w, a, b, { airCellAt: (x, y, z) => sim.airCellAt(x, y, z), indoors: (p) => indoorsAt(sim, p) });
}
/** The guard watching the monitors of server S (or null). */
export function watcherOf(sim, S) {
  const w = sim.world;
  for (const M of w.monitors ?? []) {
    if (M.srv !== S || !serverUp(S)) continue;
    for (const e of w.enemies ?? []) {
      if (e.dead || e.down || (M.side !== 'none' && sideOf(e) !== M.side)) continue;
      if (hypot(e.p[0] - M.seat[0], e.p[2] - M.seat[2]) < MANNED && abs(e.p[1] - M.seat[1]) < 1.5) return e;
    }
  }
  return null;
}

function look(sim, c, dt) {
  const w = sim.world;
  const st = cameraState(c);
  c.state = st;
  if (!st.up) {
    c.sees = null;
    return;
  }
  const face = faceNow(c);
  c.faceNow = face;
  const obs = (c.obs ??= { p: c.p, key: `cam${c.id}`, senseKind: 'guard', aware: new Map() });
  obs.lookAt = [c.p[0] + face[0] * 10, c.p[1], c.p[2] + face[2] * 10];
  const prof = { kind: 'camera', sightRange: c.range, fov: c.kind === 'dome' ? 360 : c.fov, peripheral: 0.85, react: 0.45, nightSight: c.ir ? 1 : 0.15, hearing: 0, hearingPad: 0 };
  const los0 = camLos(sim);
  // (from just in front of its lens)
  const los = (a, b) => los0([a[0] + face[0] * 0.2, a[1] + face[1] * 0.2, a[2] + face[2] * 0.2], b);
  let best = null;
  for (const t of targetsOf(sim, c.side)) {
    const at = headOf(t, w.time);
    if (!inCameraView(c, at, face)) {
      perceive(obs, t, dt, { prof, eye: c.p, at, los: () => false, reflect: false, now: w.time });
      continue;
    }
    const light = lightLevel(w, at, { indoors: (p) => indoorsAt(sim, p) });
    const r = perceive(obs, t, dt, { prof, eye: c.p, at, los, light, reflect: false, now: w.time });
    if (r.seen && (!best || r.d < best.d)) best = { who: t, at: t.p.slice(), d: r.d };
  }
  if (!best) {
    c.sees = null;
    c.seenSince = null;
    return;
  }
  c.sees = best;
  c.seenSince ??= w.time;
  if (!st.feeds) return;
  c.recorded = (c.recorded ?? 0) + 1;
  const S = c.srv;
  const watcher = S ? watcherOf(sim, S) : null;
  const wait = watcher ? RAISE_T.watcher : S?.analytics ? RAISE_T.analytics : Infinity;
  if (w.time - c.seenSince >= wait) raiseFromCamera(sim, c, best, watcher);
}

/** A camera's sighting raises the guards of its side (once in a while). */
export function raiseFromCamera(sim, c, sight, watcher = null) {
  const w = sim.world;
  if (w.time - (c.raisedT ?? -Infinity) < 15) return false;
  c.raisedT = w.time;
  c.raised = (c.raised ?? 0) + 1;
  const at = sight.at.slice();
  w.events?.push({ type: 'camera', pos: c.p.slice(), at, time: w.time, name: `camera ${c.name}: ${sight.who?.isPlayer ? 'you' : 'movement'}${watcher ? ' (the guard at the monitors)' : ' (the server)'}` });
  if (watcher) w.events?.push({ type: 'radio', pos: [watcher.p[0], watcher.p[1] + 1.6, watcher.p[2]], time: w.time, name: `Movement on ${c.name}, go and look`, kind: 'contact' });
  sendGuards(sim, { side: c.side ?? 'red', cause: at, response: c.srv?.response ?? 'careful', trigger: 'camera', label: `camera ${c.name}` });
  return true;
}

/** The guards notice: a feed gone dead on a watched monitor, the lights out of themselves. */
function noticeOutages(sim) {
  const w = sim.world;
  for (const c of w.cctvs ?? []) {
    const feeds = !!c.state?.feeds;
    if (c.fedBefore && !feeds && !c.lostSent) {
      const watcher = c.srv && serverUp(c.srv) ? watcherOf(sim, c.srv) : null;
      if (watcher) {
        c.lostSent = true;
        w.events?.push({ type: 'radio', pos: [watcher.p[0], watcher.p[1] + 1.6, watcher.p[2]], time: w.time, name: `${c.name} has gone dead, check it`, kind: 'order' });
        sendGuards(sim, { side: c.side ?? 'red', cause: [c.p[0], c.p[1] - 2, c.p[2]], response: 'careful', trigger: 'camera', label: `the dead camera ${c.name}` });
      }
    }
    if (feeds) c.lostSent = false;
    c.fedBefore = feeds;
  }
  for (const C of w.cabinets ?? []) {
    const live = cabinetLive(C);
    if (C.liveBefore && !live && C.offBy !== 'guard') {
      // (the lights went out: someone goes to the cabinet)
      sendGuards(sim, { side: C.side ?? 'red', cause: [C.p[0] + C.front[0], C.p[1] - 0.9, C.p[2] + C.front[2]], response: 'careful', trigger: 'power', label: 'the power cut' });
      w.events?.push({ type: 'power', pos: C.p.slice(), time: w.time, name: `${C.name}: the power is off (the lights out)` });
    }
    C.liveBefore = live;
  }
}

/** The lamps the dead cabinets fed go out (after sim/alarms.js set them). */
function lightsOut(sim) {
  const w = sim.world;
  const dead = new Set((w.cabinets ?? []).filter((C) => C.feeds && !cabinetLive(C)).map((C) => C.feeds));
  w.powerOut = dead;
  if (!dead.size || !w.lamps?.length) return;
  for (const L of w.lamps) if (L.group && dead.has(L.group)) L.on = false;
  if (w.lampBeams) w.lampBeams = w.lampBeams.filter((b) => !(b.owner?.group && dead.has(b.owner.group)));
}

/* ------------------------------------------------------------------ the agents and the mirrors */
/** Where an agent thinks the enemy is: his team's threat or its search, a guard's last sighting. */
function suspectOf(sim, e) {
  const sq = e.unit ? sim.squadFor?.(e.unit) : null;
  return sq?.threat ?? sq?.inv?.p ?? e.lastSeen ?? (e.state === 'investigate' ? e.searchAt ?? e.goal : null) ?? null;
}
const gunOf = (e) => {
  const k = handKind(e);
  // (the compact 9 mm secondary in his hands: its own round, 'secondary'; WP-SIDEARM)
  if (k === 'carbine' && e.weapon === 'secondary') return 'secondary';
  return ['rifle', 'carbine', 'mg', 'marksman', 'shotgun', 'pistol'].includes(k) ? k : k === 'none' || k === 'unarmed' || k === 'knife' || k === 'torch' ? null : 'rifle';
};
/**
 * One agent's look at the mirrors: if the enemy he suspects could watch him in one (a reflected
 * line from where he thinks the enemy is to his head, the straight line blocked), he breaks it: a
 * round at it if he can see it and is armed, a blow if it is within reach; else he keeps out of
 * what it shows (a step to the spot nearby least on show). Returns what he did or null.
 */
export function waryOfMirrors(sim, e, los) {
  const w = sim.world;
  const surf = w.mirrors;
  if (!surf?.length || e.dead || e.down || e.civilian) return null;
  const at = suspectOf(sim, e);
  if (!at) return null;
  const eye = eyeOf(e, w.time);
  const foe = [at[0], (at[1] ?? e.p[1]) + 1.6, at[2]];
  if (hypot(foe[0] - eye[0], foe[2] - eye[2]) > 60) return null;
  if (los(eye, foe)) return null; // (in plain sight of each other: no mirror to fear)
  const R = reflectedSight(surf, foe, eye, los, { range: 45, h: w.h });
  if (!R) return null;
  const S = R.S;
  e.mirrorWatch = S;
  const toS = [S.c[0] + S.n[0] * 0.05, S.c[1] + S.n[1] * 0.05, S.c[2] + S.n[2] * 0.05];
  const dS = dist(eye, toS);
  const gun = gunOf(e);
  // (a mirror or a panel put up to watch by is broken; a window, a car's mirror he only keeps out of)
  if (S.placed && dS < 1.6) {
    // within reach: a blow with the butt (or a fist)
    e.mirrorAct = { what: 'blow', S, t: w.time };
    e.yaw = atan2(toS[0] - e.p[0], toS[2] - e.p[2]);
    strikeDevice(sim, S, 300, 'blow');
    return 'blow';
  }
  if (S.placed && gun && dS < 40 && los(eye, toS)) {
    e.mirrorAct = { what: 'shoot', S, t: w.time };
    e.yaw = atan2(toS[0] - e.p[0], toS[2] - e.p[2]);
    e.aimAt = toS.slice();
    const muzzle = [e.p[0] + sin(e.yaw) * 0.6, e.p[1] + 1.4, e.p[2] + cos(e.yaw) * 0.6];
    e.flashUntil = w.time + 0.06;
    shoot(sim, muzzle, sub(toS, muzzle), { shooter: e, weapon: gun, firer: e, range: dS + 2 });
    // (the round's way: read now, so the mirror is broken this step)
    readEvents(sim);
    return 'shoot';
  }
  // out of what it shows: the nearby spot least on show to the enemy in it
  const cands = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    cands.push([e.p[0] + cos(a) * 1.2, e.p[1], e.p[2] + sin(a) * 1.2]);
  }
  const heads = cands.map((p) => [p[0], p[1] + 1.6, p[2]]);
  const pick = leastShown(surf, heads, [foe], los, { range: 45, h: w.h });
  e.mirrorAct = { what: 'avoid', S, t: w.time, to: [pick.p[0], e.p[1], pick.p[2]] };
  return 'avoid';
}

/** What an agent may spot: charges, trip wires, laser dots, hiding places ({ p, kind }). */
export function dangersIn(w) {
  const out = [];
  for (const C of w.charges ?? []) if (C.p) out.push({ p: C.p, kind: 'explosive', ref: C });
  for (const t of w.traps ?? []) if (t.a && t.b) out.push({ p: [(t.a[0] + t.b[0]) / 2, t.a[1], (t.a[2] + t.b[2]) / 2], kind: 'tripwire', ref: t });
  for (const L of w.lasers ?? []) if (L.to && (L.until ?? Infinity) > (w.time ?? 0)) out.push({ p: L.to, kind: 'laserDot', ref: L });
  for (const L of w.laserDots ?? []) if (L.p || L.to) out.push({ p: L.p ?? L.to, kind: 'laserDot', ref: L });
  for (const H of w.hides ?? []) if (H.p) out.push({ p: H.p, kind: 'hide', ref: H });
  return out;
}
/**
 * What of the dangers an agent sees from his eye, directly or in a mirror: [{ thing, via }].
 * Seen ones go into his memory (e.dangers: a Map) and the world's events once.
 */
export function spotDangers(sim, e, los, things = dangersIn(sim.world)) {
  const w = sim.world;
  const eye = eyeOf(e, w.time);
  const out = [];
  const prof = { fov: e.fov ?? 200, peripheral: 0.5 };
  for (const T of things) {
    if (hypot(T.p[0] - eye[0], T.p[2] - eye[2]) > (T.kind === 'laserDot' ? 60 : 25)) continue;
    let via = null;
    const see = viewFactor(e, eye, T.p, prof) > 0 && los(eye, T.p);
    if (!see) {
      const R = reflectedSight(w.mirrors, eye, T.p, los, { range: 25, h: w.h, view: (b) => viewFactor(e, eye, b, prof) });
      if (!R || R.q < 0.15) continue;
      via = R.S;
    }
    out.push({ thing: T, via });
    const mem = (e.dangers ??= new Map());
    if (!mem.has(T.ref)) {
      mem.set(T.ref, { kind: T.kind, p: T.p.slice(), t: w.time, via: !!via });
      w.events?.push({ type: 'spotted', pos: T.p.slice(), time: w.time, kind: T.kind, by: e, via: !!via, name: `${T.kind}${via ? ' (seen in a mirror)' : ''}` });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ the step */
export function stepSurveil(sim, dt) {
  const w = sim.world;
  if (!active(w)) return;
  initSurveil(sim);
  w.skyLight = skyLight(sim);
  const t = w.time ?? 0;
  readEvents(sim);
  // each second: devices blown or burnt, the windows' back light and breakage, the cars' mirrors
  if (t - (w.surveilSlowT ?? -9) >= 1) {
    const slowDt = min(2, t - (w.surveilSlowT ?? t - 1));
    w.surveilSlowT = t;
    checkDevices(sim, slowDt);
    for (const S of w.mirrorsFixed ?? []) {
      if (!S.window) continue;
      S.broken = !!S.window.panes?.length && S.window.panes.every((q) => q.broken);
      const back = [S.c[0] - S.n[0] * 1.2, S.c[1], S.c[2] - S.n[2] * 1.2];
      S.backLight = lightLevel(w, back, { indoors: (p) => indoorsAt(sim, p) });
    }
    // (a car's door mirrors as they are: placed, aimed, folded, broken: sim/carMirrors.js; its paint)
    const cars = (w.cars ?? []).filter((c) => !c.wreck && Number.isFinite(c.x)).flatMap((c) => (hasMirrors(c) ? [...mirrorSurfaces(c), ...carSurfaces(c).filter((s) => s.kind !== 'carMirror')] : carSurfaces(c)));
    w.mirrors = cars.length ? (w.mirrorsFixed ?? []).concat(cars) : w.mirrorsFixed ?? [];
  }
  // the pan cameras sweep
  for (const c of w.cctvs ?? []) {
    if (c.kind !== 'pan' || !c.sweep || !cameraState(c).up) continue;
    c.panAng += c.panDir * (c.sweepSpeed ?? 12) * dt;
    if (abs(c.panAng) > c.sweep / 2) (c.panAng = Math.sign(c.panAng) * (c.sweep / 2)), (c.panDir = -c.panDir);
  }
  // the cameras look
  w.surveilLookT = (w.surveilLookT ?? 0) + dt;
  if (w.surveilLookT >= LOOK_DT) {
    const ldt = w.surveilLookT;
    w.surveilLookT = 0;
    for (const c of w.cctvs ?? []) look(sim, c, ldt);
    noticeOutages(sim);
  }
  lightsOut(sim);
  // the agents: wary of the mirrors, looking for dangers (a few each step)
  if (t - (w.surveilWaryT ?? -9) >= WARY_DT && w.enemies?.length) {
    w.surveilWaryT = t;
    const los = (a, b) => !!sim.ai?.sightLine?.(a, b);
    for (const e of w.enemies) {
      if (e.dead || e.civilian || e.thrown) continue;
      if (w.mirrors?.length) waryOfMirrors(sim, e, los);
      if (w.charges?.length || w.traps?.length || w.lasers?.length || w.laserDots?.length || w.hides?.length) spotDangers(sim, e, los);
    }
  }
  // the squads: the power cut or the cameras broken before they go in (ai/darken.js)
  if (w.cctvs?.length) for (const sq of sim.squads ?? []) stepDarken(sim, sq, dt);
}
