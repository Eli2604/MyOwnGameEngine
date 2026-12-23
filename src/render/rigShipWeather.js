/**
 * The Rig's weather on a rig of pivots (FEAT-169): the 📦 frigate (ships/ships/frigate, objects/shipObject.js) on the
 * Rig's stage with her sails, flags and cords on the world's own solvers, in the Rig's wind (rig/weatherPanel.js
 * rigWeather): as render/frigateSail.js drives her in the world, here on a stand-in.
 *
 *  - Her simulation (src/vehicles/water/frigateSim.js Frigate, all sail set, held as in a dock: `hold`) stepped in the Rig's
 *    wind, turned into the figure's frame (the stand-in may be turned on the stage); her yards trimmed to it once a
 *    second, or braced as the figure's 'brace' clip swings them; the rain wets her canvas (env.rain).
 *  - Her sails: each sail's net (vehicles/water/sails.js, the one line simulation's cloth) drawn by the world's hanging-cloth
 *    drawing (render/hangingCloth.js ClothSheets), in her frame under the figure's root (its scale); the baked sails and
 *    flags of the library's mesh hidden meanwhile (shown again when the wind drops).
 *  - Her cords: every line of her rigging along its leads as they are now (vehicles/water/rigging.js linePointsNow), sagging by
 *    its tension (sagLine: sim/lines.js's catenary), ten times a second; one line mesh.
 *  - Her flags: the world's (render/frigate.js buildFlags, waveFlags: the ensign at the gaff's peak, the pennant from
 *    the main truck), streaming down the apparent wind.
 *  - The figure's yard pivots (foreYards, mainYards, mizzenYards) and its gaff set to her yards' braces and her
 *    spanker's swing, so the canvas hangs from where the spars are drawn.
 * A rig of pivots with nothing the wind moves (the tank: armour, turret, gun, wheels; no antenna, tarp or flag on it)
 * gets none: pivotsWindParts says so.
 *
 *   isFrigateEntry(E) · layoutOffset(rig) → [dx, dy, dz] (her layout's frame into the figure's)
 *   localWind(weather, root) → { speed, dir (rad, in the root's frame), dirDeg, gust, rain }
 *   pivotsWindParts(E) → the parts of a rig of pivots the wind acts on ([] for the tank)
 *   shipWeather(F, E, weather, o) → layer { ship, group, sheets, active, wet, update(anim, t, dt), dispose() } | null
 *   wetStep(wet, rain (mm/h), wind (m/s), dt) → how wet her deck, spars and cords are now (0..1)
 *
 * The rain on her (FEAT-169, WP-A): her canvas wets in her simulation (env.rain: heavier, vehicles/water/sails.js s.wet → the
 * net's wetNow) and takes the rain where it falls on it (FEAT-197's trace maps, render/surfaceTraceFx.js: wet darker
 * and glossier texel by texel, runs down the cloth as it hangs, heavier where wet; on a quality with no trace maps, each
 * sail darkened by its wet as a whole); her deck, hull, spars and cords darker and glossier as the rain wets them
 * (wetStep), drying again in the wind when it stops (the layer stays on till she is dry).
 */
import * as THREE from 'three';
import { Frigate } from '../vehicles/water/frigateSim.js';
import { linePointsNow, sagLine } from '../vehicles/water/rigging.js';
import { frigateLayout } from '../vehicles/water/frigateLayout.js';
import { normalizePhys } from '../objects/partPhysics.js';
import { ClothSheets } from './hangingCloth.js';
import { SurfaceTraceFx } from './surfaceTraceFx.js';
import { copyPatches } from './shaderPatch.js';
import { LIVE } from './quality.js';
import { resolveObjectId } from '../objects/libraryIds.js';

/** How rain darkens what it wets (× its colour at wet 1) and smooths it (× its roughness): wood, paint, tarred cords; canvas. */
export const WET_LOOK = { dark: 0.3, rough: 0.55, cords: 0.4, canvas: 0.28 };

/**
 * Rain (mm/h) on her deck, spars and cords: how wet they are now (0..1). Wet through in about a minute of a downpour
 * (10 mm/h and over; slower in a drizzle), dry again in a quarter of an hour in still air, faster in a wind.
 */
export function wetStep(wet, rain, wind, dt) {
  const r = Math.max(0, +rain || 0);
  const rate = r > 0 ? ((3 * Math.min(1, r / 10)) / 60) * (1 - wet) : -(1 + Math.max(0, +wind || 0) / 8) / 900;
  return Math.min(1, Math.max(0, wet + rate * Math.max(0, dt)));
}

/** A mesh's material made its own (the library's are shared) and wet by k (0..1): darker by dark, smoother by rough. */
function wetMesh(m, k, dark, rough) {
  if (!m) return;
  if (!m.userData.dryMats) {
    if (k <= 0.005) return;
    const own = m.material;
    m.userData.dryMats = own;
    m.material = Array.isArray(own) ? own.map((x) => copyPatches(x, x.clone())) : copyPatches(own, own.clone());
  }
  const dry = [m.userData.dryMats].flat(), now = [m.material].flat();
  now.forEach((x, i) => {
    if (x.color && dry[i].color) x.color.copy(dry[i].color).multiplyScalar(1 - dark * k);
    if (x.roughness != null && dry[i].roughness != null) x.roughness = dry[i].roughness * (1 - (1 - rough) * k);
  });
}
/** Its own material back (the wet clones disposed). */
function dryMesh(m) {
  const own = m?.userData?.dryMats;
  if (!own) return;
  for (const x of [m.material].flat()) x.dispose?.();
  m.material = own;
  m.userData.dryMats = null;
}

/** The library frigate's parts that her simulation draws instead while the wind blows (objects/shipObject.js regions). */
export const SHIP_CLOTH_PARTS = ['Fore sails', 'Main sails', 'Mizzen sails', 'Staysails and jibs', 'Spanker', 'Ensign', 'Pennant'];
/** The figure's yard pivots (one a mast) and the simulation's yard each follows. */
export const SHIP_YARD_PIVOTS = { foreYards: 'foreYard', mainYards: 'mainYard', mizzenYards: 'crossjackYard' };
/** Below this (m/s) and with no rain, the baked sails stand: the layer is off. */
export const SHIP_WIND_MIN = 0.5;

const FRIGATE_ID = 'ships/ships/frigate';
/** Is this the library's frigate (her id, an old id of hers through the layout, or a rig file driven by her layout naming it)? */
export function isFrigateEntry(E, rigs = null) {
  if (!E) return false;
  if (resolveObjectId(E.id) === FRIGATE_ID) return true;
  try {
    return !!rigs?.rigsOfObject?.(E.id)?.some((r) => r.rig?.driver === 'vehicles/water/frigateLayout.js');
  } catch {
    return false;
  }
}

/** Her layout's frame (x forward, y up from the waterline, z to port) into the figure's (base-centred): by her fore yards' pivot. */
export function layoutOffset(rig) {
  const L = frigateLayout();
  const fore = L.masts.find((m) => m.id === 'fore');
  const q = (rig?.pivots ?? []).find((p) => p.name === 'foreYards');
  if (q?.at && fore) return [q.at[0] - fore.x, q.at[1], q.at[2] ?? 0];
  return [-5.509, 5.454, 0];
}

/** The parts of a rig of pivots the wind acts on: a sail, a flag, a line, an awning or anything its phys says bends or flutters. */
export function pivotsWindParts(E) {
  const out = [];
  for (const p of E?.parts ?? E?.motion?.parts ?? []) {
    const P = normalizePhys(p.phys);
    const role = P?.role ?? '';
    if ((P?.wind && P.wind !== 'none') || /^(sail|flag|line|awning|garment|hair|leaves)$/.test(role)) out.push(String(p.name).replace(/^object \/ /, ''));
  }
  return out;
}

/** The Rig's wind in a figure's own frame (its root turned on the stage): its direction there, rad and degrees. */
export function localWind(weather, root = null) {
  const W = weather ?? {};
  let dir = W.dir ?? 0;
  const e = root?.matrixWorld?.elements;
  if (e) {
    // (the world's direction against the root's x and z axes, level)
    const wx = Math.cos(dir), wz = Math.sin(dir);
    const lx = Math.hypot(e[0], e[2]) || 1, lz = Math.hypot(e[8], e[10]) || 1;
    dir = Math.atan2((wx * e[8] + wz * e[10]) / lz, (wx * e[0] + wz * e[2]) / lx);
  }
  return { speed: Math.max(0, +W.speed || 0), dir, dirDeg: (dir * 180) / Math.PI, gust: W.gust ?? 0, rain: W.rain ?? 0 };
}

/** A bone's turn about its pivot's axis (its quaternion set from it). */
const _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
function setPivot(ob, a) {
  const q = ob?.userData?.pivot;
  if (!ob || !q) return;
  ob.quaternion.copy(_q.setFromAxisAngle(_ax.set(...q.axis), Math.min(q.max ?? Infinity, Math.max(q.min ?? -Infinity, a))));
}
/** A pivot's angle as the clip posed it (about its axis). */
function pivotAngle(ob) {
  const q = ob?.quaternion;
  if (!q) return 0;
  const s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-6) return 0;
  const ax = ob.userData.pivot?.axis ?? [0, 1, 0];
  const sign = Math.sign(q.x * ax[0] + q.y * ax[1] + q.z * ax[2]) || 1;
  return sign * 2 * Math.atan2(s, q.w);
}

/** The figure's meshes of these parts (its materials' names) hidden or shown. */
export function hideParts(F, names, hidden) {
  const set = new Set(names);
  let n = 0;
  for (const sm of F.merged ?? []) {
    const m = Array.isArray(sm.material) ? null : sm.material;
    if (m && set.has(m.name)) {
      sm.visible = !hidden;
      n++;
    }
  }
  return n;
}

/**
 * The frigate's weather layer on her figure F (render/riggedObject.js buildRiggedFigure, rigKind 'pivots'), or null for
 * another rig of pivots. weather(): the Rig's (rig/weatherPanel.js rigWeather). o.flags: build her flags (default true:
 * render/frigate.js read in; its import failing, none); o.Sheets: the cloths' drawing (ClothSheets; a stand-in in node).
 */
export async function shipWeather(F, E, weather, o = {}) {
  if (F?.rigKind !== 'pivots' || !isFrigateEntry(E, o.rigs)) return null;
  const off = layoutOffset(F.rig);
  const ship = new Frigate({ sails: 'set', hold: { x: 0, z: 0, yaw: 0, period: 6 } });
  const group = new THREE.Group();
  group.name = 'rig:ship weather';
  group.position.set(...off);
  group.visible = false;
  F.root.add(group);
  const sheets = new (o.Sheets ?? ClothSheets)(group);
  // her cords: one line mesh, n points a line
  const NP = 8;
  const lines = ship.L.rigging.filter((R) => ship.lineAttach[R.id]);
  const lpos = new Float32Array(lines.length * (NP - 1) * 2 * 3);
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3).setUsage(THREE.DynamicDrawUsage));
  const lineMesh = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0x3a2e22 }));
  lineMesh.name = 'rig:ship cords';
  lineMesh.frustumCulled = false;
  group.add(lineMesh);
  // her flags: the world's (render/frigate.js), on a host of their own
  let flags = null;
  if (o.flags !== false)
    try {
      const { FrigateDrawing } = await import('./frigate.js');
      const nation = E.looks?.default ?? 'spain';
      flags = { L: ship.L, pr: { params: { nation } }, rig: group, flagHoist: 1, lost: null, waveFlags: FrigateDrawing.prototype.waveFlags };
      FrigateDrawing.prototype.buildFlags.call(flags);
      flags.wave = (t) => flags.waveFlags(t);
      flags.flagMesh.frustumCulled = false;
    } catch (e) {
      console.warn('[rig] the frigate’s flags', e);
      flags = null;
    }
  const L = {
    ship,
    group,
    sheets,
    lineMesh,
    flags,
    offset: off,
    active: false,
    acc: 0,
    trimT: 0,
    linesT: 1,
    t: 0,
    wind: null,
    steps: 0,
    wet: 0,
    traces: null,
    /** Each frame after the figure's pose: her simulation stepped dt s in the Rig's weather, drawn. */
    update(anim, t, dt = 0) {
      const W = localWind(weather?.() ?? null, F.root);
      L.wind = W;
      // (the rain wets her deck, spars and cords; they dry in the wind: the layer on till she is dry)
      L.wet = wetStep(L.wet, W.rain, W.speed, dt);
      const on = W.speed > SHIP_WIND_MIN || W.rain > 0 || L.wet > 0.01;
      if (on !== L.active) {
        L.active = on;
        group.visible = on;
        hideParts(F, SHIP_CLOTH_PARTS, on);
        if (!on) L.dry();
      }
      if (!on) return;
      // her yards: braced as the clip swings them, else trimmed to the wind once a second
      if (anim === 'brace' || anim === 'all') ship.braceAll(pivotAngle(F.b.foreYards), 3);
      else if ((L.trimT -= dt) <= 0) (L.trimT = 1), ship.trim(0.4);
      // her simulation (at most a tenth of a second a frame, in steps of 1/30 s)
      L.acc += Math.min(0.1, Math.max(0, dt));
      // (rain in mm/h, her canvas's 0..1 as the world's: src/vehicles/water/frigateWorld.js)
      const env = { wind: { speed: W.speed, dir: W.dirDeg }, near: true, rain: Math.min(1, Math.max(0, W.rain) / 10) };
      while (L.acc >= 1 / 30) {
        L.acc -= 1 / 30;
        ship.step(1 / 30, env);
        L.steps++;
      }
      L.t += dt;
      // the figure's spars where hers are
      for (const [pv, yd] of Object.entries(SHIP_YARD_PIVOTS)) if (ship.yards[yd]) setPivot(F.b[pv], ship.yards[yd].brace);
      if (ship.sails.spanker) setPivot(F.b.gaff, ship.sails.spanker.swing ?? 0);
      // her sails: each net as the world's hanging cloth draws it
      sheets.begin();
      const nets = [];
      const ws = Math.max(0.5, W.speed);
      for (const s of Object.values(ship.sails)) {
        const net = s.net && s.net.lod !== 'still' && !s.shotAway ? s.net : null;
        if (!net) continue;
        nets.push(net);
        sheets.draw(net, { cam: null, wind: ws, t: L.t });
      }
      sheets.prune(nets);
      sheets.end();
      // (the Rig draws no dynamic bounds, render/culling.js refreshAllBounds is the world view's: never culled here)
      for (const C of sheets.cloths.values()) for (const m of [C.mesh, C.fray, C.holes, C.beads]) if (m) m.frustumCulled = false;
      L.rain(dt);
      // her cords, ten times a second
      if ((L.linesT += dt) >= 0.1) {
        L.linesT = 0;
        const R = ship.body.R;
        const g = [-R[3], -R[4], -R[5]];
        let k = 0;
        for (const R2 of lines) {
          const pts = linePointsNow(ship.rig, ship.lineAttach, R2.id);
          const T = ship.tension[R2.id] ?? 1000;
          const P = pts ? sagLine(pts, Number.isFinite(T) ? T : 1000, R2.radius ?? 0.015, g, NP) : null;
          for (let j = 0; j < NP - 1; j++) {
            const a = P?.[Math.min(j, P.length - 1)], b = P?.[Math.min(j + 1, P.length - 1)];
            for (const p of [a, b]) {
              lpos[k++] = p ? p[0] : 0;
              lpos[k++] = p ? p[1] : 0;
              lpos[k++] = p ? p[2] : 0;
            }
          }
        }
        lgeo.attributes.position.needsUpdate = true;
      }
      // her flags down the apparent wind at the gaff's peak (in her frame)
      if (flags) {
        flags.flagWind = ship.flagWind(flags.flagWind ?? [0, 0, 0]);
        flags.wave(L.t);
      }
    },
    /**
     * The rain on her now: her sails' trace maps (FEAT-197: where it falls on each, runs, heavier where wet), or with no
     * trace maps at this quality each sail darkened by its wet as a whole; her deck, hull, spars and cords by L.wet.
     */
    rain(dt) {
      const Wr = weather?.() ?? {};
      const R = Math.max(0, +Wr.rain || 0), U = Math.max(0, +Wr.speed || 0), a = Wr.dir ?? 0;
      if (LIVE.traceN) {
        if (R > 0 || L.traces) {
          L.traces ??= new SurfaceTraceFx();
          const env = { rain: R, snow: 0, wind: [Math.cos(a) * U, Math.sin(a) * U], T: 12, RH: R > 0 ? 0.92 : 0.65, sun: R > 0 ? 0 : 200, open: 1 };
          // (one ship on the stage: every sail of hers its map, up to 16)
          L.traces.update(sheets, { dt, all: true, env, max: 16 });
        }
      } else {
        L.traces?.clear();
        L.traces = null;
        for (const s of Object.values(ship.sails)) {
          const C = s.net ? sheets.cloths.get(s.net) : null;
          if (C?.mesh) wetMesh(C.mesh, Math.min(1, (s.wet ?? 0) * 2), WET_LOOK.canvas, 0.8);
        }
      }
      const cloth = new Set(SHIP_CLOTH_PARTS);
      for (const m of F.merged ?? []) if (!cloth.has([m.userData?.dryMats ?? m.material].flat()[0]?.name)) wetMesh(m, L.wet, WET_LOOK.dark, WET_LOOK.rough);
      lineMesh.material.color.setHex(0x3a2e22).multiplyScalar(1 - WET_LOOK.cords * L.wet);
    },
    /** Everything of hers as it was dry (the layer off, or gone). */
    dry() {
      L.traces?.clear();
      L.traces = null;
      for (const C of sheets.cloths?.values?.() ?? []) dryMesh(C.mesh);
      for (const m of F.merged ?? []) dryMesh(m);
      lineMesh.material.color.setHex(0x3a2e22);
    },
    dispose() {
      L.dry();
      sheets.clear();
      lgeo.dispose();
      flags?.flagMesh?.geometry?.dispose?.();
      group.parent?.remove(group);
      hideParts(F, SHIP_CLOTH_PARTS, false);
    },
  };
  return L;
}
