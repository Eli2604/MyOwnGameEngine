import * as THREE from 'three';
import { rowBoatHull } from '../sim/buoyancy.js';
import { thwartsOf, sailRigOf, ROWLOCK_X, BOAT_PRESETS } from '../vehicles/boat/rowBoat.js';
import { mat, matUnique } from './materials.js';
import { waitingForFile, unwaiting } from './fileWait.js';
import { rigOf, compileJoints, jointsPose } from '../rig/rigFiles.js';

/** The row boats' joints (FEAT-176: public/examples/rigs/boats.rig.json rowBoat): what drives each, its scale and limits. */
const RJ = rigOf('boats', 'rowBoat').joints;

// ------------------------------------------------------------------ its fittings: their files

/**
 * The oars, the rowlocks, the outboard, the canoe's paddle and the dinghy's mast, boom and tiller are files of the
 * library (FEAT-200, PLAN3 GW: ships/parts/oar, ships/parts/rowlock, ships/parts/outboard-motor, ships/parts/canoe-paddle,
 * ships/parts/dinghy-spars; their files their source), each piece in the frame its group moves it in (its pivot's). The
 * hull, its stripe and strake, the transom, the floorboards and the thwarts are the shape it floats by
 * (sim/buoyancy.js rowBoatHull, vehicles/boat/rowBoat.js thwartsOf): drawn from it here. A boat built before the files are in
 * is drawn without its fittings and given them as they come (its meshes and materials made with it: none made late);
 * the scene waits for them (render/floats.js filesReady).
 */
const FIT_FILES = ['ships/parts/oar', 'ships/parts/rowlock', 'ships/parts/outboard-motor', 'ships/parts/canoe-paddle', 'ships/parts/dinghy-spars'];
let FITS = null, FITS_P = null, FITS_FAILED = false;
const WAITING = new Set();
/** The fittings' shapes (a promise, once). */
export function boatFittings() {
  FITS_P ??= loadFittings().then(
    (F) => {
      FITS = F;
      for (const fit of WAITING) fit(F);
      WAITING.clear();
      return F;
    },
    (e) => {
      FITS_FAILED = true;
      WAITING.clear();
      console.warn('boats: their fittings\' files could not be read', e);
      return null;
    },
  );
  return FITS_P;
}
/** In (or never to be: drawn without them). */
export const boatFittingsReady = () => !!FITS || FITS_FAILED;
// (in a page, asked for as this module loads)
if (typeof window !== 'undefined') boatFittings();

async function loadFittings() {
  const { fileModel, pieceGeometry } = await import('./fileModels.js');
  const [O, R, M, P, S] = await Promise.all(FIT_FILES.map((id) => fileModel(id)));
  const pivot = (F, name) => F.entry.rig?.pivots?.find((p) => p.name === name)?.at ?? [0, 0, 0];
  const piece = (F, only, at) => {
    const g = pieceGeometry(F, null, { only: [only].flat(), at });
    if (!g.index) throw new Error(`${F.id}: no ${only}`);
    const q = g.toNonIndexed();
    q.deleteAttribute('color');
    return q;
  };
  const steer = pivot(M, 'steer'), prop = pivot(M, 'propeller');
  const motor = rowBoatHull({ ...BOAT_PRESETS.motor });
  const sail = BOAT_PRESETS.sail, sh = rowBoatHull({ ...sail }), r = sailRigOf({ ...sail }, sh);
  return {
    // the oar out, about its rowlock (its starboard one); its shaft and blade apart (laid along the thwarts: re-cut)
    oar: piece(O, ['Shaft', 'Blade'], pivot(O, 'rowlock')),
    oarShaft: piece(O, 'Shaft', pivot(O, 'rowlock')),
    oarBlade: piece(O, 'Blade', pivot(O, 'rowlock')),
    rowlock: piece(R, 'Rowlock', pivot(R, 'mount')),
    // the outboard in its steering frame (the clamp's), its shaft as long as the motor boat's transom is deep
    motorHead: piece(M, 'Head', steer),
    motorShaft: piece(M, 'Shaft', steer),
    motorHandle: piece(M, 'Handle', steer),
    motorProp: piece(M, 'Propeller', prop),
    motorProp0: [prop[0] - steer[0], prop[1] - steer[1], prop[2] - steer[2]],
    motorLen: motor.sheer(motor.x0) - motor.keel(motor.x0) + 0.2,
    paddle: piece(P, ['Shaft', 'Blade'], pivot(P, 'grip')),
    // the mast about its middle (as tall as the sailing dinghy's), the boom from its gooseneck, the tiller from its head
    mast: piece(S, 'Mast', pivot(S, 'mast')),
    mastLen: r.boomY + r.mast - sh.keel(r.mastX),
    boom: piece(S, 'Boom', pivot(S, 'boom')),
    boomLen: r.boom,
    tiller: piece(S, 'Tiller', pivot(S, 'tiller')),
  };
}

/** An empty shape, for a mesh drawn before its file is in. */
const noGeometry = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  return g;
};
/** A shape of the file's moved, re-centred, stretched: (g, { centre, scale: [sx, sy, sz] about it, rot(g), to }). */
function fitted(g, { about = null, scale = null, rot = null, to = null } = {}) {
  const q = g.clone();
  if (about) q.translate(-about[0], -about[1], -about[2]);
  if (rot) rot(q);
  if (scale) q.scale(...scale);
  if (to) q.translate(...to);
  q.computeBoundingSphere();
  return q;
}
/** Two shapes of one material one (position, normal). */
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) {
    const A = a.attributes[k].array, B = b.attributes[k].array;
    const C = new Float32Array(A.length + B.length);
    C.set(A);
    C.set(B, A.length);
    g.setAttribute(k, new THREE.BufferAttribute(C, 3));
  }
  g.computeBoundingSphere();
  return g;
}
/** An Object3D named (what it is of the boat: tools/authoring/makeBoatFiles.mjs bakes its pieces by these names). */
const named = (o, name) => ((o.name = name), o);
const centreOf = (g) => (g.computeBoundingBox(), g.boundingBox.getCenter(new THREE.Vector3()).toArray());

/**
 * A row boat's hull surface (sim/buoyancy.js rowBoatHull: the half-breadths it floats by): stations bow to stern, each
 * section from the port side down to the keel and up the starboard side. y0, y1: null the keel and the sheer, else a band
 * from y0 to y1 about the sheer (the stripe, the strake: each side its own strip, none across the boat); out: pushed out
 * from the planking. ns stations, nm points down each side. Its outside its front.
 */
export function hullShellGeometry(hull, { y0 = null, y1 = null, out = 0, ns = 36, nm = 10 } = {}) {
  const band = y0 !== null;
  // (its columns: [side, f], f 1 at the top, 0 at the foot; a band's two strips each with their own foot)
  const C = [];
  for (let j = 0; j < nm; j++) C.push([-1, (nm - j) / nm]);
  if (band) C.push([-1, 0]);
  for (let j = 0; j <= nm; j++) C.push([1, j / nm]);
  const cols = C.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= ns; i++) {
    const x = hull.x0 + ((hull.x1 - hull.x0) * i) / ns;
    const k = hull.keel(x), s = hull.sheer(x);
    const a = y0 === null ? k : Math.max(k, s + y0), b = y1 === null ? s : s + y1;
    for (const [side, f] of C) {
      const y = a + (b - a) * f;
      const z = side * (hull.half(x, Math.min(s - 1e-5, Math.max(k + 1e-5, y))) + out);
      pos.push(x, y, i === ns ? z * 0.02 : z); // (the stem closes)
    }
  }
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < cols - 1; j++) {
      if (band && j === nm) continue; // (the port strip's foot to the starboard's: no sheet across the boat)
      const q = i * cols + j;
      idx.push(q, q + cols, q + 1, q + 1, q + cols, q + cols + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A row boat's hull as a closed solid (its library file's, FEAT-276: tools/authoring/makeBoatFiles.mjs): the same
 * planking outside (hullShellGeometry's points, the stem closed), the planking's inside t in from it (in from the sides,
 * up from the keel, forward of the transom), the gunwale's top between them and the transom's two faces. Its groups:
 * 0 the outside (and the transom's back), 1 the inside (its planking, the transom's inner face, the gunwale's top).
 */
export function closedHullGeometry(hull, { t = 0.02, ns = 36, nm = 10 } = {}) {
  const C = [];
  for (let j = 0; j < nm; j++) C.push([-1, (nm - j) / nm]);
  for (let j = 0; j <= nm; j++) C.push([1, j / nm]);
  const cols = C.length;
  const pos = [];
  const at = (x, y, z) => (pos.push(x, y, z), pos.length / 3 - 1);
  const ring = (i, inner) => {
    const x = i === 0 && inner ? hull.x0 + t : hull.x0 + ((hull.x1 - hull.x0) * i) / ns;
    const k = hull.keel(x) + (inner ? t : 0), s = hull.sheer(x);
    return C.map(([side, f]) => {
      const y = k + (s - k) * f;
      const h = hull.half(x, Math.min(s - 1e-5, Math.max(hull.keel(x) + 1e-5, y)));
      // (the stem: both sides one line)
      const z = i === ns ? 0 : side * Math.max(0, h - (inner ? t : 0));
      return at(x, y, z);
    });
  };
  const O = [], I = [];
  for (let i = 0; i <= ns; i++) O.push(ring(i, false));
  for (let i = 0; i <= ns; i++) I.push(ring(i, true));
  const out = [], ins = [];
  const quad = (L, a, b, c, d) => L.push(a, b, c, a, c, d); // (a b c d about its front)
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < cols - 1; j++) {
      quad(out, O[i][j], O[i + 1][j], O[i + 1][j + 1], O[i][j + 1]);
      quad(ins, I[i][j], I[i][j + 1], I[i + 1][j + 1], I[i + 1][j]);
    }
  // the gunwale's top: the planking's outside to its inside, each side
  const top = cols - 1;
  for (let i = 0; i < ns; i++) {
    quad(ins, O[i][0], I[i][0], I[i + 1][0], O[i + 1][0]);
    quad(ins, O[i][top], O[i + 1][top], I[i + 1][top], I[i][top]);
  }
  // the transom: its back (the outside's last section, closed by its top: a fan from the keel), its inner face, its top
  for (let j = 0; j < cols - 1; j++) if (j !== nm - 1 && j !== nm) out.push(O[0][nm], O[0][j], O[0][j + 1]);
  out.push(O[0][nm], O[0][top], O[0][0]);
  for (let j = 0; j < cols - 1; j++) if (j !== nm - 1 && j !== nm) ins.push(I[0][nm], I[0][j + 1], I[0][j]);
  ins.push(I[0][nm], I[0][0], I[0][top]);
  quad(ins, O[0][0], O[0][top], I[0][top], I[0][0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...out, ...ins]);
  g.addGroup(0, out.length, 0);
  g.addGroup(out.length, ins.length, 1);
  g.computeVertexNormals();
  return g;
}

/**
 * A rowing boat drawn (vehicles/boat/rowBoat.js; render/floats.js puts it in its pose on the water, the
 * rig's Row boat shows it): its hull is the very shape it floats by (sim/buoyancy.js
 * rowBoatHull: keel, sheer, half-breadths), planked outside in the hull colour and inside in the
 * inside colour, a stripe along the sheer, the transom, a rubbing strake, floorboards, the
 * thwarts, rowlocks and a pair of oars laid along the thwarts.
 * Frame: the hull's (origin on the keel amidships, bow to +x, port −z, up +y).
 *   const m = buildRowBoatMesh(params)   // { group, hullMats: [...], dispose }
 */
export function buildRowBoatMesh(params = {}) {
  const p = { length: 4.3, beam: 1.45, depth: 0.62, thwarts: 3, oars: true, hullColor: '#b3332a', insideColor: '#c9b48a', stripeColor: '#efe9da', material: 'wood', ...params };
  const hull = rowBoatHull(p);
  const group = new THREE.Group();
  const metal = p.material === 'aluminium';
  const grp = p.material === 'grp';
  const outside = matUnique(metal ? 'paint' : grp ? 'plastic' : 'paint', { color: p.hullColor, rough: metal ? 0.35 : grp ? 0.3 : 0.6, metal: metal ? 0.6 : 0, wear: grp ? 0.1 : 0.3, wet: 0.1, side: THREE.FrontSide });
  const inside = matUnique(metal ? 'aluminium' : grp ? 'plastic' : 'paint', { color: p.insideColor, rough: 0.8, metal: metal ? 0.5 : 0, wear: 0.3, dirt: 0.2, side: THREE.BackSide });
  const stripe = matUnique('paint', { color: p.stripeColor, rough: 0.55, wear: 0.2, side: THREE.DoubleSide });
  const wood = matUnique('wood', { color: 0xb08a5a, rough: 0.85, wear: 0.3 });
  const oarWood = matUnique('woodPale', { color: 0xc7a874, rough: 0.7 });
  const iron = mat('iron', { color: 0x3a3632, rough: 0.5 });
  const shadow = (m) => ((m.castShadow = true), (m.receiveShadow = true), m);

  // the shell: stations bow to stern, each section from the port sheer down to the keel and up to
  // the starboard sheer (its points from the same half-breadths it floats by)
  const shellGeo = (y0, y1, out = 0, ns = 36, nm = 10) => hullShellGeometry(hull, { y0, y1, out, ns, nm });
  const shell = shellGeo(null, null);
  group.add(named(shadow(new THREE.Mesh(shell, outside)), 'Hull'), named(new THREE.Mesh(shell, inside), 'Hull inside'));
  // the stripe along the sheer, the rubbing strake on top of the planking
  group.add(named(new THREE.Mesh(shellGeo(-0.09, 0, 0.004, 36, 1), stripe), 'Stripe'));
  const strake = named(shadow(new THREE.Mesh(shellGeo(-0.025, 0.012, 0.016, 36, 1), wood)), 'Strake');
  group.add(strake);
  // the transom: the stern section, a flat board
  {
    const x = hull.x0 + 1e-4;
    const k = hull.keel(x), s = hull.sheer(x);
    const pts = [];
    const n = 10;
    for (let j = 0; j <= n; j++) {
      const y = k + ((s - k) * j) / n;
      pts.push(new THREE.Vector2(hull.half(x, Math.min(s - 1e-5, y)), y));
    }
    for (let j = n; j >= 0; j--) pts.push(new THREE.Vector2(-pts[j].x, pts[j].y));
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateY(Math.PI / 2).translate(x, 0, 0);
    const t = shadow(new THREE.Mesh(g, mat('paint', { color: p.hullColor, rough: 0.6, wear: 0.2, side: THREE.DoubleSide })));
    group.add(named(t, 'Transom'));
  }
  // the floorboards
  const fy = hull.keel(0) + 0.07;
  const fw = 2 * hull.half(0, fy + 0.03) * 0.92;
  const floor = shadow(new THREE.Mesh(new THREE.BoxGeometry(p.length * 0.6, 0.02, Math.max(0.1, fw)), wood));
  floor.position.set(-0.03 * p.length, fy, 0);
  group.add(named(floor, 'Floorboards'));
  // (its fittings: given their files' shapes as those come in; fit(F) below)
  const fits = [];
  const onFit = (fn) => fits.push(fn);
  // the thwarts, the rowlocks by the middle one
  const th = thwartsOf(p, hull);
  for (const t of th) {
    const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, Math.max(0.1, 2 * t.half - 0.02)), wood));
    m.position.set(t.x, t.y - 0.013, 0);
    group.add(named(m, 'Thwart'));
  }
  const mid = th.length ? th.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a)) : null;
  if (mid)
    for (const sd of [-1, 1]) {
      const x = mid.x + ROWLOCK_X;
      const s = hull.sheer(x);
      const r = new THREE.Mesh(noGeometry(), iron);
      r.position.set(x, s + 0.01, sd * hull.half(x, s - 0.01));
      onFit((F) => (r.geometry = fitted(F.rowlock)));
      group.add(named(r, 'Rowlock'));
    }
  // the oars, laid along the thwarts (blades forward)
  const oars = [];
  if (p.oars && th.length) {
    const oy = Math.max(...th.map((t) => t.y)) + 0.03;
    for (const sd of [-1, 1]) {
      const z = sd * Math.min(0.32, p.beam * 0.22);
      const o = new THREE.Group();
      // (the oar's file laid along the thwarts: its shaft as long as half the boat, its blade forward and flat)
      const oar = shadow(new THREE.Mesh(noGeometry(), oarWood));
      onFit((F) => {
        const len = p.length * 0.51;
        const a = centreOf(F.oarShaft), b = centreOf(F.oarBlade);
        F.oarShaft.computeBoundingBox();
        const L0 = F.oarShaft.boundingBox.max.z - F.oarShaft.boundingBox.min.z;
        const shaft = fitted(F.oarShaft, { about: a, rot: (q) => q.rotateY(-Math.PI / 2), scale: [len / L0, 1, 1], to: [-0.015 * p.length, 0, 0] });
        const blade = fitted(F.oarBlade, { about: b, rot: (q) => q.rotateY(-Math.PI / 2).rotateX(Math.PI / 2), scale: [0.55 / 0.5, 1, 1], to: [p.length * 0.24 + 0.27, 0, 0] });
        oar.geometry = mergeTwo(shaft, blade);
      });
      o.add(named(oar, 'Oar'));
      o.position.set(0, oy, z);
      group.add(o);
      oars.push(o);
    }
  }
  // the oars out, being pulled (sim/boats.js f.row.oars): each pivots at its rowlock, its loom
  // inboard to the rower's hands, its blade out over the water; swept fore and aft (yaw about the
  // rowlock), the blade dipped in for the drive and lifted for the recovery
  const sweeps = [];
  if (p.oars && mid) {
    const x = mid.x + ROWLOCK_X;
    const s = hull.sheer(x);
    for (const sd of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, s + 0.03, sd * hull.half(x, s - 0.01));
      const arm = new THREE.Group(); // (dips: about the boat's x axis)
      // (the oar's file: its starboard one about its rowlock, the port one its shaft and blade as far the other way)
      const oar = shadow(new THREE.Mesh(noGeometry(), oarWood));
      onFit((F) => {
        if (sd > 0) return (oar.geometry = fitted(F.oar));
        const a = centreOf(F.oarShaft), b = centreOf(F.oarBlade);
        oar.geometry = mergeTwo(fitted(F.oarShaft, { to: [0, 0, -2 * a[2]] }), fitted(F.oarBlade, { to: [0, 0, -2 * b[2]] }));
      });
      arm.add(oar);
      pivot.add(arm);
      pivot.visible = false;
      group.add(named(pivot, 'Oar out'));
      sweeps.push({ pivot, arm, sd });
    }
  }
  // (FEAT-176: the oars' sweep by the file's joints; their dip by its scale (the drive) and min (the recovery))
  const oarJoints = sweeps.length ? compileJoints({ oarL: RJ.oarL, oarR: RJ.oarR }, { oarL: sweeps.find((s) => s.sd < 0)?.pivot, oarR: sweeps.find((s) => s.sd > 0)?.pivot }) : [];
  const DIP = RJ.oarDip;
  /** The oars from the rowing state (null: shipped, laid along the thwarts). */
  const setOars = (row) => {
    const out = !!row && row.oars?.some((o) => o.out);
    for (const o of oars) o.visible = !out;
    if (out) jointsPose(oarJoints, { row });
    for (const [k, s] of sweeps.entries()) {
      s.pivot.visible = out;
      if (!out) continue;
      const o = row.oars[k];
      // sweep: + the blade towards the bow (its joint); dip: the blade down into the water (the loom up)
      s.arm.rotation.x = s.sd * (o.dip > 0 ? DIP.scale : DIP.min) * (o.dip > 0 ? o.dip : 1);
    }
  };
  // the kind's own: a sailing dinghy's rig, an outboard, a canoe's paddle (setRig moves them)
  const rig = buildRig(p, hull, group, { wood, oarWood, iron, shadow, onFit, mid: th[0] ? [...th].sort((a, b) => a.x - b.x)[0] : null });
  // its fittings now if their files are in, else as they come
  const fit = (F) => {
    if (!F) return;
    for (const fn of fits) fn(F);
    unwaiting(group);
  };
  waitingForFile(group);
  if (FITS) fit(FITS);
  else if (!FITS_FAILED) {
    WAITING.add(fit);
    boatFittings();
  }
  const hullMats = [outside, inside, stripe];
  for (const m of [outside, inside, stripe, wood, oarWood]) m.userData.base = m.color.clone();
  return {
    group,
    hull,
    oars,
    setOars,
    setRig: rig.set,
    rig,
    hullMats,
    woodMats: [wood, oarWood],
    dims: [p.length, hull.D, p.beam],
    dispose: () => {
      WAITING.delete(fit);
      group.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        o.material.dispose?.();
      });
    },
  };
}

/**
 * The kind's own parts and how they move (setRig(f, dt): f a boat of sim/boats.js, or null at rest):
 *   sailing dinghy  the mast, the boom swinging on its gooseneck to the boom's angle (across in a
 *                   gybe), the sail between them: cambered to leeward as it fills, flogging (a
 *                   travelling ripple) as it luffs; the tiller over with the helm
 *   outboard        clamped on the transom: turned with the tiller, tilted up when it is off, the
 *                   prop spinning with the rpm, the powerhead shaking, a wash behind it with thrust
 *   canoe           the stern paddler's paddle: swept fore and aft on its side, dipped for the drive
 */
function buildRig(p, hull, group, { wood, oarWood, iron, shadow, onFit, mid }) {
  const out = { set: () => {} };
  const kind = p.kind ?? 'row';
  if (kind === 'sail') {
    const r = sailRigOf(p, hull);
    const alu = mat('aluminium', { color: 0xc8ccd0, rough: 0.35 });
    const cloth = mat('canvas', { color: 0xf4f1e8, rough: 0.85, side: THREE.DoubleSide });
    const top = r.boomY + r.mast;
    // (the spars' file: the mast as tall as this rig's, the boom as long)
    const mast = shadow(new THREE.Mesh(noGeometry(), alu));
    mast.position.set(r.mastX, (top + hull.keel(r.mastX)) / 2, 0);
    onFit((F) => (mast.geometry = fitted(F.mast, { scale: [1, (top - hull.keel(r.mastX)) / F.mastLen, 1] })));
    group.add(named(mast, 'Mast'));
    const pivot = named(new THREE.Group(), 'Boom pivot');
    pivot.position.set(r.mastX, r.boomY, 0);
    group.add(pivot);
    const boom = shadow(new THREE.Mesh(noGeometry(), alu));
    onFit((F) => (boom.geometry = fitted(F.boom, { scale: [r.boom / F.boomLen, 1, 1] })));
    pivot.add(named(boom, 'Boom'));
    // the sail: rows from the foot to the head, points from the luff to the leech
    const NR = 8, NC = 6;
    const pos = new Float32Array((NR + 1) * (NC + 1) * 3);
    const idx = [];
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NC; j++) {
        const q = i * (NC + 1) + j;
        idx.push(q, q + NC + 1, q + 1, q + 1, q + NC + 1, q + NC + 2);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const sail = shadow(new THREE.Mesh(geo, cloth));
    pivot.add(named(sail, 'Sail'));
    const tiller = new THREE.Mesh(noGeometry(), wood);
    const tp = new THREE.Group();
    tp.position.set(hull.x0, hull.sheer(hull.x0) + 0.05, 0);
    onFit((F) => (tiller.geometry = fitted(F.tiller)));
    tp.add(named(tiller, 'Tiller'));
    group.add(named(tp, 'Tiller pivot'));
    let t = 0;
    const sailJoints = compileJoints({ boom: RJ.boom, tiller: RJ.tiller }, { boom: pivot, tiller: tp });
    const shape = (fill, luff, lee, U) => {
      for (let i = 0; i <= NR; i++) {
        const h = i / NR;
        const chord = r.boom * (1 - h);
        for (let j = 0; j <= NC; j++) {
          const s = j / NC;
          const k = (i * (NC + 1) + j) * 3;
          const camber = 0.09 * fill * chord * 4 * s * (1 - s) * lee;
          const flog = luff * Math.min(1, U / 6) * 0.12 * chord * s * Math.sin(t * (6 + 3.5 * U) - s * 7 - h * 3);
          pos[k] = -chord * s;
          pos[k + 1] = r.mast * h;
          pos[k + 2] = camber + flog;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    };
    shape(0, 0, 1, 0);
    out.set = (f, dt = 0) => {
      t += dt;
      const S = f?.sailState;
      if (!S) return;
      shape(S.fill, S.luff, S.lee ?? 1, S.U);
      // (the boom and the tiller by the file's joints: FEAT-176)
      jointsPose(sailJoints, f);
    };
    out.sail = sail;
    out.boom = pivot;
    return out;
  }
  if (kind === 'motor' || p.motor === 'outboard') {
    const body = mat('plastic', { color: 0x1d1f22, rough: 0.4 });
    const clamp = new THREE.Group(); // (the clamp on the transom: it tilts about it)
    clamp.position.set(hull.x0 - 0.05, hull.sheer(hull.x0) - 0.02, 0);
    group.add(clamp);
    const turn = named(new THREE.Group(), 'Outboard pivot');
    clamp.add(turn);
    // (the outboard's file: its head (it shakes as it runs), its shaft and handle, its propeller (it spins); the shaft
    // as long as this transom is deep, the propeller at its foot)
    const len = hull.sheer(hull.x0) - hull.keel(hull.x0) + 0.2;
    const head = shadow(new THREE.Mesh(noGeometry(), body));
    head.position.set(0, 0.25, 0);
    const shaft = shadow(new THREE.Mesh(noGeometry(), body));
    const prop = new THREE.Mesh(noGeometry(), iron);
    onFit((F) => {
      const d = len - F.motorLen;
      head.geometry = fitted(F.motorHead, { to: [0, -0.25, 0] });
      // (the shaft stretched down from its top, 6 cm over the clamp)
      shaft.geometry = mergeTwo(fitted(F.motorShaft, { about: [0, 0.06, 0], scale: [1, len / F.motorLen, 1], to: [0, 0.06, 0] }), fitted(F.motorHandle));
      prop.position.set(F.motorProp0[0], F.motorProp0[1] - d, F.motorProp0[2]);
      prop.geometry = fitted(F.motorProp);
    });
    turn.add(named(head, 'Outboard'), named(shaft, 'Outboard shaft'), named(prop, 'Propeller'));
    // the wash: churned water behind the prop
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2f6f8, transparent: true, opacity: 0, depthWrite: false }));
    foam.position.set(hull.x0 - 0.8, -0.02, 0);
    group.add(named(foam, 'Wash'));
    let t = 0;
    const motorJoints = compileJoints({ outboard: RJ.outboard, prop: RJ.prop }, { outboard: turn, prop });
    const ms = { motor: null, prop: 0 };
    out.set = (f, dt = 0) => {
      t += dt;
      const M = f?.motor;
      if (!M) return;
      const on = M.running || M.cranking > 0;
      // tilted up when it is off, down when it runs
      clamp.rotation.z += ((on ? 0 : -1.1) - clamp.rotation.z) * Math.min(1, dt * 3);
      // (its swing and its propeller by the file's joints, FEAT-176; the propeller slowed: a strobe of it)
      ms.motor = M;
      ms.prop += (M.rpm / 60) * 2 * Math.PI * dt * 0.05;
      jointsPose(motorJoints, ms);
      head.position.y = 0.25 + (on ? 0.003 * Math.sin(t * M.rpm * 0.1) : 0);
      const w = Math.min(1, Math.abs(M.thrust) / (130 * M.power));
      foam.material.opacity = 0.6 * w * (M.imm ?? 1);
      foam.scale.set(1 + 2 * w, 1, 1);
      foam.position.x = hull.x0 - 0.5 - w;
    };
    out.motor = turn;
    return out;
  }
  if (kind === 'canoe' && mid) {
    const pv = named(new THREE.Group(), 'Paddle pivot');
    group.add(pv);
    // (the paddle's file, from the paddler's grip)
    const paddle = shadow(new THREE.Mesh(noGeometry(), oarWood));
    onFit((F) => (paddle.geometry = fitted(F.paddle)));
    pv.add(named(paddle, 'Paddle'));
    const half = hull.half(mid.x, hull.sheer(mid.x) - 0.05);
    pv.position.set(mid.x, mid.y + 0.5, 0);
    pv.visible = false;
    out.set = (f) => {
      const P = f?.row?.paddle;
      const on = !!P && (P.dir !== 0 || Math.abs(P.sweep) > 0.02) && !!f.seats?.[0]?.who;
      pv.visible = on;
      if (!on) return;
      pv.position.z = P.side * (half * 0.6);
      pv.rotation.set(-P.side * (0.35 + 0.25 * (1 - P.dip)), 0, P.sweep, 'XYZ');
      pv.position.y = mid.y + 0.5 + 0.2 * (1 - P.dip);
    };
    out.paddle = pv;
  }
  return out;
}
