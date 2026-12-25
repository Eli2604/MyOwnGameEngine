import * as THREE from 'three';
import { Puffs } from './flights.js';
import { resampleSail, spread } from '../vehicles/ship/sails.js';
import { linePointsNow, sagLine } from '../vehicles/ship/rigging.js';
import { runOf } from '../vehicles/ship/cannon.js';
import { cablePoints } from '../vehicles/ship/anchors.js';
import { sagOfSlack, sagPoints } from '../sim/lines.js';
import { worldToShip } from '../physics/floating/hullDynamics.js';
import { setHoles, setTorn, setLaunchAway, launchModel, tearMaterial, grapnelLines } from './frigateDamage.js';
import { boatPlaces, rowPhase, BOAT_STROKE } from '../ai/commanders/naval.js';
import { driveWreckage, dangling } from './shipWreckage.js';
import { RigPointLight } from './lightRig.js';
import { mat } from './materials.js';
import { ClothSheets, sailGlow } from './hangingCloth.js';
import { SurfaceTraceFx } from './surfaceTraceFx.js';
import { CLOTH_TIERS } from '../sim/lines.js';
import { cullDynamic } from './culling.js';

/**
 * The frigate's drawing (render/frigate.js FrigateDrawing) following her simulation
 * (src/vehicles/ship/frigateWorld.js: world.frigates), each frame:
 *  - her pose: the whole drawing where her hull is (heave, roll, pitch, swinging);
 *  - the yards braced and hoisted, the gaff and boom swung, each sail's surface: where it has a
 *    net (src/vehicles/ship/sails.js: simulated near, swaying farther off) the shared hanging-cloth drawing
 *    draws it (render/hangingCloth.js ClothSheets, under her rig: its cut and torn cells, frayed
 *    edges, shot holes, the sails' look), its place in the one far mesh folded away; far off, no
 *    net, the one mesh of all her sails as their filled shape (a draw call); furled, rolled up on
 *    its yard;
 *  - the rigging: every line along its leads as they are now (on the yards, the clews), sagging
 *    by its tension (taut under load, a bight when eased);
 *  - the guns run in and out, their lids, the capstan turning, the wheel and rudder, the anchors
 *    (falling, on the bottom) and the cable out to them (a catenary);
 *  - what she does in the air: the guns' flash and their powder smoke (white, drifting down the
 *    wind; a broadside's smoke hangs round her), the puff out of a vent, the balls in flight, the
 *    sediment an anchor throws up off the bottom. (The splashes are the sea spray's,
 *    render/waveSpray: sim/hullSpray.js pushSpray; the shot's strike, render/tankFx.js.)
 */

const M4 = new THREE.Matrix4();
const V3 = new THREE.Vector3();

/**
 * Her hull's drawing tied to her voxels only while she is berthed over them: under way they are taken up
 * (src/vehicles/ship/frigateWorld.js getUnderWay), and it stops following them, keeping its look; berthed
 * again, it follows them again. Called before the hull's drawing is brought up to its voxels (render/frigate.js
 * update): FEAT-241, called after it, the frame she cast off found a fifth of her parts' voxels gone and took
 * those parts away for good (her planking at the bow and stern as she sailed out).
 */
const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion();

export function hullFollowsBerth(d) {
  const w = d.world;
  const F = (d._sim ??= w?.frigates?.find((f) => f.pr === d.pr)) ?? null;
  if (!F || !d.hull) return;
  {
    const free = F.mode && F.mode !== 'berth';
    if (free && d.hull.bound) {
      d._hullBound = true;
      d.hull.bound = false;
    } else if (!free && d._hullBound) {
      d.hull.bound = true;
      d._hullBound = false;
    } else if (!free && !d.hull.world && w) {
      // (built away from her voxels: tied to them now she is berthed)
      d.hull.world = w;
      d.hull.bind();
    }
  }
}

export function driveFrigate(d, dt) {
  const w = d.world;
  const F = (d._sim ??= w?.frigates?.find((f) => f.pr === d.pr)) ?? null;
  if (!F) return;
  const ship = F.ship;
  // (under way her voxels are taken up: the hull's drawing stops following them, keeping its look)
  hullFollowsBerth(d);
  // her colours: hauled down when she strikes (src/ai/commanders/battle.js)
  {
    const want = F.struck ? 0 : 1;
    const h = d.flagHoist ?? 1;
    if (h !== want) d.flagHoist = Math.abs(want - h) < 0.12 * dt ? want : h + Math.sign(want - h) * 0.12 * dt;
  }
  const S = (d._drive ??= { lines: 0, sails: 0, yards: {}, seen: 0, t: 0, furled: {} });
  S.t += dt;
  // her pose
  const pose = ship.pose();
  const R = pose.R;
  M4.set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1);
  d.group.quaternion.setFromRotationMatrix(M4);
  d.group.position.set(pose.p[0], pose.p[1], pose.p[2]);
  // (her level of detail where she is now)
  d._sph = { x: pose.p[0], y: pose.p[1] + 16, z: pose.p[2], r: 40 };
  const near = d.level < 2;
  // a mast gone over the side (or stepped again): its spars, yards, sails and rigging (render/frigate.js setMastLost)
  for (const m of d.L.masts) {
    const gone = !!ship.mastLost?.[m.id];
    if (gone !== !!d.lost?.has(m.id)) d.setMastLost(m.id, gone);
  }
  // her damage at sea (render/frigateDamage.js): the shot holes and stove-in planking, the torn sails, the launch off her booms
  if (F.damage?.marks?.length || d.holes?.n > 0) setHoles(d, F.damage?.marks ?? []);
  // the grapnels' lines she threw across to him
  if (w?.shipLinks?.length || d.ropes?.n) grapnelLines(d, F, w, S.t);
  for (const s of Object.values(ship.sails)) {
    const g = d.sails?.[s.id];
    // (a sail drawn as its net shows its own cuts and holes: the far mesh's shader tears are for the rest)
    // (a far sail's net is only the record of its damage, not drawn: sails.js tearSail)
    if (g && !(s.net && s.net.lod !== 'still' && !s.shotAway) && ((s.torn ?? 0) > 0.02 || s.shotAway || g.tornKey)) setTorn(d, s.id, s.torn ?? 0, !!s.shotAway);
  }
  {
    // (the wind across her, in her frame: the tatters stream with it)
    const tw = ship.trueWind(12), b = ship.body, R = b.R;
    const ax = tw[0] - b.vx, az = tw[2] - b.vz;
    d.wind = [R[0] * ax + R[6] * az, R[1] * ax + R[7] * az, R[2] * ax + R[8] * az];
    // her flags down the apparent wind at the gaff's peak (in her frame), as in the Rig (render/rigShipWeather.js);
    // left at render/frigate.js's default they always streamed aft
    d.flagWind = ship.flagWind(d.flagWind ?? [0, 0, 0]);
  }
  // (off her booms from when it is hoisted out: FEAT-312, drawn where it is from then on)
  const launchOut = F.abandoned?.boats?.some((B) => (B.afloat || B.hoist > 0) && B.id === 'launch');
  if (!!launchOut !== !!d.launchAway) setLaunchAway(d, launchOut);
  // the yards and spars
  for (const Y of Object.values(ship.yards)) {
    const k = `${Y.y.toFixed(3)}|${Y.brace.toFixed(4)}`;
    if (S.yards[Y.id] === k) continue;
    S.yards[Y.id] = k;
    d.setYard(Y.id, { y: Y.y, brace: Y.brace });
  }
  const sp = ship.sails.spanker;
  if (sp) {
    d.setSpar('boom', { swing: sp.swing });
    // (the gaff swings 0.8 of the boom: its joint's scale, frigate.rig.json)
    d.setSpar('gaff', { swing: sp.swing });
  }
  // (canvas lets the light through: a sail's shaded side glows with what falls on its other face, not black)
  if (!S.cloth && d.sailMesh) {
    S.cloth = true;
    const m = d.sailMesh.material.clone();
    m.emissive?.setRGB(0.3, 0.28, 0.24);
    d.sailMesh.material = m;
    // (its shot holes and tears in the clone's shader too: render/frigateDamage.js)
    tearMaterial(d, m);
  }
  // (as bright as the light falling on her: the scene's sun and sky (render/view.js) looked at
  // twice a second, so at night the canvas is as dark as the night, not lit from within)
  S.glow = (S.glow ?? 1) + dt;
  if (S.glow > 0.5 && d.sailMesh?.material.emissive) {
    S.glow = 0;
    let root = d.group;
    while (root.parent) root = root.parent;
    if (S.lights?.root !== root) {
      S.lights = { root, sun: null, hemi: null };
      for (const o of root.children) {
        if (o.isDirectionalLight) S.lights.sun ??= o;
        if (o.isHemisphereLight) S.lights.hemi ??= o;
      }
    }
    const { sun, hemi } = S.lights;
    const k = sun || hemi ? Math.min(1, 0.7 * ((sun?.intensity ?? 0) / 2.4) + 0.3 * ((hemi?.intensity ?? 0) / 1.2)) : 1;
    d.sailMesh.material.emissive.setRGB(0.3 * k, 0.28 * k, 0.24 * k);
    sailGlow(k);
  }
  // the sails with a net (near: simulated; farther: swaying): the shared hanging-cloth drawing, in her frame
  const sheets = drawNets(d, ship, w, S);
  // the others (far off: twice a second): the one mesh
  S.sails += dt;
  if (near || S.sails > 0.5 || sheets.changed) {
    S.sails = 0;
    for (const s of Object.values(ship.sails)) {
      const g = d.sails?.[s.id];
      if (!g || g.asNet) continue;
      if (spread(s) < 0.03 || !s.anchors) {
        const key = s.yard ? `${ship.yards[s.yard].y.toFixed(2)}|${ship.yards[s.yard].brace.toFixed(3)}` : '0';
        if (S.furled[s.id] !== key) {
          S.furled[s.id] = key;
          d.setSailSet(s.id, 0);
        }
        continue;
      }
      S.furled[s.id] = null;
      const out = (g._buf ??= new Float32Array(g.nu * g.nv * 3));
      resampleSail(s, g.nu, g.nv, out);
      d.setSail(s.id, out);
    }
  }
  if (near) d.stirTorn();
  // the rigging (near: ten times a second)
  S.lines += dt;
  if (d.level === 0 && S.lines > 0.1) {
    S.lines = 0;
    const gS = [0, 0, 0];
    const b = ship.body;
    gS[0] = b.R[3] * -1;
    gS[1] = b.R[4] * -1;
    gS[2] = b.R[5] * -1;
    for (const R2 of ship.L.rigging) {
      const ln = d.lines[R2.id];
      if (!ln) continue;
      const pts = linePointsNow(ship.rig, ship.lineAttach, R2.id);
      if (!pts) continue;
      // (parted: hanging from its upper end, streaming to leeward: render/shipWreckage.js)
      if (ship.parted?.[R2.id]) {
        d.setLine(R2.id, apart(dangling(pts, d.wind ?? [0, 0, 0])));
        continue;
      }
      const T = ship.tension[R2.id] ?? 1000;
      // (a sheet eased further than its clew has gone: the rest of it hangs in a bight)
      const slack = R2.kind === 'sheet' ? sheetSlack(ship, R2) : 0;
      d.setLine(R2.id, apart(sagLine(pts, Number.isFinite(T) ? T : 1000, R2.radius ?? 0.015, gS, ln.count + 1, slack)));
    }
  }
  // the guns and lids
  for (const g of Object.values(ship.guns)) {
    const run = runOf(g);
    const key = `${run.toFixed(3)}|${g.elevation.toFixed(3)}|${g.lid.toFixed(2)}`;
    if (g._drawn === key) continue;
    g._drawn = key;
    d.setGun(g.id, { run, elevation: g.elevation });
    d.setLid?.(g.id, g.lid);
  }
  d.setCapstan(ship.capstan.angle, ship.capstan.bars);
  d.setWheel(ship.wheel);
  d.setRudder(ship.rudder.angle);
  // the anchors and their cables
  for (const a of Object.values(ship.anchors)) drawAnchor(d, ship, a, S);
  fx(d, ship, F, dt, S);
}

const CAM = new THREE.Vector3();
const CAM_W = new THREE.Vector3();
/**
 * Her sails' nets drawn (render/hangingCloth.js ClothSheets under her rig, the ship's frame): each
 * sail that has one (src/vehicles/ship/sails.js: 'sim' or 'sway') as its sheet, its place in the one far
 * mesh folded away meanwhile; a sail whose net has gone (furled, far off, shot away) back in the
 * far mesh. Culled by their own bounds (each sheet's sphere is its net's box).
 */
function drawNets(d, ship, w, S) {
  const sheets = (d.sheets ??= new ClothSheets(d.rig));
  const t0 = performance.now();
  sheets.changed = false;
  const T = CLOTH_TIERS[w?.lineTier] ?? CLOTH_TIERS.high;
  sheets.setTier(T);
  sheets.begin();
  let cam = null;
  if (w?.eye) {
    const e = ship.toShip(w.eye);
    cam = CAM.set(e[0], e[1], e[2]);
  }
  const wind = Math.max(0.5, Math.hypot(...(d.wind ?? [0, 0, 0])));
  const nets = (sheets.nets ??= []);
  nets.length = 0;
  for (const s of Object.values(ship.sails)) {
    const g = d.sails?.[s.id];
    if (!g) continue;
    const net = s.net && s.net.lod !== 'still' && !s.shotAway && !d.sailGone(s.id) ? s.net : null;
    if (!net) {
      if (g.asNet) {
        // (back in the far mesh: drawn there again at once)
        g.asNet = false;
        S.furled[s.id] = null;
        sheets.changed = true;
      }
      continue;
    }
    if (!g.asNet) {
      g.asNet = true;
      foldAway(d, g);
    }
    nets.push(net);
    sheets.draw(net, { cam, wind, t: S.t });
    const C = sheets.cloths.get(net);
    if (C && !C.culled) {
      // (its sphere is its net's box, kept as it moves: culled by every pass's own camera)
      C.culled = true;
      C.mesh.frustumCulled = true;
      C.mesh.castShadow = true;
    }
    if (C?.holes && !C.holes.userData.cull) cullDynamic(C.holes, { pad: 0.3 });
  }
  if (sheets.cloths.size > nets.length) sheets.prune(nets);
  sheets.end();
  // her near sails' wet, stains and snow (FEAT-197: render/surfaceTraceFx.js; the camera in the world)
  if (w?.eye) {
    const dt = Math.min(0.25, Math.max(0, (S.t ?? 0) - (d.traceT ?? S.t ?? 0)));
    d.traceT = S.t ?? 0;
    (d.traces ??= new SurfaceTraceFx()).update(sheets, { dt, cam: CAM_W.set(w.eye[0], w.eye[1], w.eye[2]), world: w });
  }
  // (what her sails' drawing took this frame: the overlay, the checks)
  const st = (ship.drawStats ??= { sheets: 0, uploaded: 0, tris: 0, holes: 0, ms: 0 });
  st.sheets = sheets.stats.sheets;
  st.uploaded = sheets.stats.uploaded;
  st.tris = sheets.stats.tris;
  st.holes = sheets.stats.holes;
  st.ms += (performance.now() - t0 - st.ms) * 0.05;
  return sheets;
}

/** A sail's place in the one far mesh folded to a point (its net's sheet is drawn in its stead). */
function foldAway(d, g) {
  const P = d.sailMesh.geometry.attributes.position.array, a = g.rest;
  for (let k = 0; k < g.nu * g.nv; k++) {
    const o = (g.start + k) * 3;
    P[o] = a[0];
    P[o + 1] = a[1];
    P[o + 2] = a[2];
  }
  d.sailMesh.geometry.attributes.position.needsUpdate = true;
}

/** (no two points of a line together: a segment of no length has no direction, its matrix NaN) */
function apart(pts) {
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-4) b[1] -= 2e-3;
  }
  return pts;
}

function sheetSlack(ship, R) {
  const s = ship.sails[R.sail];
  if (!s?.cloth || !s.anchors) return 0.3;
  const N = s.cloth.n ?? s.anchors.n; // (its net's grid: the tier's, src/files/rules/sailNet.json)
  let i = N * N - 1;
  if (s.kind === 'square') i = R.side === 'port' ? (N - 1) * N : N * N - 1;
  else if (R.side && R.side !== (s.F[2] >= 0 ? 'port' : 'starboard')) return 1.5; // (the weather sheet: let fly)
  const rope = s.anchors.ropes.find((q) => q.i === i);
  if (!rope) return 0;
  const k = i * 3;
  const P = s.cloth.P;
  const dd = Math.hypot(P[k] - rope.t[0], P[k + 1] - rope.t[1], P[k + 2] - rope.t[2]);
  return Math.max(0, rope.r - dd);
}

// ------------------------------------------------------------------ the anchors

function drawAnchor(d, ship, a, S) {
  const st = (S[`a.${a.id}`] ??= { state: null });
  if (a.state === 'stowed') {
    if (st.state !== 'stowed') {
      d.setAnchor(a.id, null);
      d.setLine(`${a.id}.cable.out`, d.linePoints(`${a.id}.cable.out`));
      if (st.cable) st.cable.visible = false;
    }
    st.state = 'stowed';
    return;
  }
  st.state = a.state;
  const H = ship.H, b = ship.body;
  const ring = worldToShip(H, b, a.p);
  const hawse = a.def.hawse.out;
  // its axes: hanging or falling, shank down; on the bottom, lying out from the ship, a fluke in
  let y;
  if (a.state === 'bottom') {
    y = V3.set(hawse[0] - ring[0], 0, hawse[2] - ring[2]).normalize().clone();
    y.y = 0.25;
    y.normalize();
  } else y = new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3(0, 1, 0).cross(y);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  if (a.state === 'bottom') x.applyAxisAngle(y, 0.5);
  const z = x.clone().cross(y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(ring[0], ring[1] + (a.state === 'bottom' ? 4.7 * 0.25 * 0 + 0.2 : 0), ring[2]);
  d.setAnchor(a.id, m);
  // the cable out of the hawse (the drawing's own short piece folded away: ours runs to the anchor)
  d.setLine(`${a.id}.cable.out`, [hawse, [hawse[0], hawse[1] + 0.02, hawse[2]]]);
  const cab = (st.cable ??= makeCable(d));
  cab.visible = true;
  const hw = ship.toWorld(hawse);
  const ptsW = a.state === 'bottom' ? cablePoints(hw, a.p, a.H, a.out, undefined, 24, null) : straight(hw, a.p, a.out);
  for (let k = 0; k < ptsW.length - 1; k++) {
    const p0 = worldToShip(H, b, ptsW[k]);
    const p1 = worldToShip(H, b, ptsW[k + 1]);
    cab.setMatrixAt(k, segment(p0, p1, a.def.cable.diameter / 2));
  }
  cab.instanceMatrix.needsUpdate = true;
}

/** Falling: the cable hangs from the hawse in a loose bight down to the anchor. */
function straight(a, b, len) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const sag = Math.min(4, sagOfSlack(L, Math.max(0, len - L)));
  return sagPoints(a, b, sag, 23, null, [sag * 0.3, 0, 0]);
}

function makeCable(d) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);
  const cableMat = mat('rope', { color: 0x6b5638, rough: 0.9, maps: false });
  const m = new THREE.InstancedMesh(geo, cableMat, 23);
  m.name = 'frigate:cable';
  cullDynamic(m, { pad: 0.2 });
  m.castShadow = true;
  d.rig.add(m);
  return m;
}

const QS = new THREE.Quaternion();
const UPv = new THREE.Vector3(0, 1, 0);
function segment(a, b, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 1e-5)) return new THREE.Matrix4().makeScale(0, 0, 0);
  QS.setFromUnitVectors(UPv, V3.set(dx / len, dy / len, dz / len));
  return new THREE.Matrix4().compose(new THREE.Vector3(a[0], a[1], a[2]), QS, new THREE.Vector3(r, len, r));
}

// ------------------------------------------------------------------ the guns' smoke, the balls, the sediment

function fx(d, ship, F, dt, S) {
  const parent = d.group.parent;
  if (!parent) return;
  const X = (d._fx ??= makeFx(parent));
  const wind = ship.trueWind(4);
  for (const e of ship.fx) {
    if (e.id <= S.seen) continue;
    S.seen = e.id;
    if (ship.t - e.t > 2) continue;
    const p = new THREE.Vector3(...e.p);
    if (e.kind === 'muzzle') {
      const dir = new THREE.Vector3(...e.dir);
      X.flash(p, 1);
      // the flash itself: a glare at the port and its tongue of flame out along the bore
      X.glare(p, 2.6, 0.16);
      X.glare(p.clone().addScaledVector(dir, 2.2), 3.4, 0.12);
      X.glare(p.clone().addScaledVector(dir, 4.5), 2.4, 0.08);
      for (let k = 0; k < 6; k++) X.puffs.emit(p.clone().addScaledVector(dir, 0.3 + k * 0.45), 'fire', 1.1 + k * 0.3, dir.clone().multiplyScalar(5 + k * 4), 0.2);
      // the powder smoke: a white bank rolling out of the port and down the wind
      for (let k = 0; k < 14; k++) {
        const v = dir.clone().multiplyScalar(14 - k * 0.8).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
        X.smoke(p.clone().addScaledVector(dir, 0.6 + k * 0.5), 2.2 + k * 0.25, v, 14 + Math.random() * 8, '#e8e4dc');
      }
    } else if (e.kind === 'vent') {
      for (let k = 0; k < 3; k++) X.smoke(p, 0.35 + k * 0.1, new THREE.Vector3(0, 2 + k, 0), 3, '#d8d2c8');
      X.puffs.emit(p, 'fire', 0.3, new THREE.Vector3(0, 3, 0), 0.15);
    } else if (e.kind === 'sediment') {
      // the mud off the bottom: a brown cloud welling up round the anchor
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        X.smoke(p.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.2, Math.sin(a) * 0.6)), 1.2 + Math.random(), new THREE.Vector3(Math.cos(a) * 1.8, 0.6 + Math.random() * 0.8, Math.sin(a) * 1.8), 9 + Math.random() * 5, '#6e5a3e', true);
      }
    }
  }
  // a fire aboard her at sea (src/vehicles/ship/fire.js): flames over it and its smoke going off with the wind
  for (const f of F.fires ?? []) {
    f._fx = (f._fx ?? 0) - dt;
    if (f._fx > 0) continue;
    f._fx = 0.08;
    const p = new THREE.Vector3(...ship.toWorld(f.q));
    const s = Math.max(0.3, f.size);
    for (let k = 0; k < 2; k++) X.puffs.emit(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * s, 0.2 + Math.random() * 0.4 * s, (Math.random() - 0.5) * s)), 'fire', 0.5 + 0.5 * s, new THREE.Vector3(0, 1.5 + s, 0), 0.5);
    X.smoke(p.clone().add(new THREE.Vector3(0, 0.6 * s + 0.5, 0)), 0.8 + 0.6 * s, new THREE.Vector3(wind[0] * 0.3, 2 + s, wind[2] * 0.3), 6 + 3 * s, '#3a3530');
    if (s > 0.6) X.glare(p.clone().add(new THREE.Vector3(0, 0.4 * s, 0)), 1.2 * s, 0.1);
  }
  // a mast falling and its wreckage alongside, the sails burning (render/shipWreckage.js)
  if (ship.mastFall || Object.values(ship.sails).some((q) => q.burn > 0)) driveWreckage(d, F, dt, X);
  X.update(dt, wind);
  // the balls in flight
  X.balls.count = 0;
  for (const b of ship.balls) {
    if (X.balls.count >= 32) break;
    X.balls.setMatrixAt(X.balls.count++, new THREE.Matrix4().makeTranslation(b.p[0], b.p[1], b.p[2]));
  }
  X.balls.instanceMatrix.needsUpdate = true;
  // her boats in the water, abandoning her (src/ai/commanders/naval.js): a bowl of a hull each
  const AB = F.abandoned;
  let nb = 0;
  let launchShown = false;
  for (const Bt of AB?.boats ?? []) {
    if (!(Bt.afloat || Bt.hoist > 0) || !Bt.pose || nb >= 4) continue;
    // (her launch: the boat as built, off her booms (render/frigateDamage.js); another boat: a bowl)
    const LM = Bt.id === 'launch' ? launchModel(d) : null;
    // (where it is: hoisted out of her booms, or riding the waves as a floating body: src/sim/shipWreck.js, FEAT-312)
    const Q = Bt.pose;
    _bx.set(Q.x[0], Q.x[1], Q.x[2]);
    _by.set(Q.y[0], Q.y[1], Q.y[2]);
    _bz.set(Q.z[0], Q.z[1], Q.z[2]);
    _bq.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
    if (LM) {
      if (LM.parent !== X.root) X.root.add(LM);
      LM.position.set(Q.p[0], Q.p[1], Q.p[2]);
      LM.quaternion.copy(_bq);
      LM.visible = true;
      boatOars(LM, Bt);
      launchShown = true;
      continue;
    }
    X.boats.setMatrixAt(nb++, new THREE.Matrix4().compose(new THREE.Vector3(Q.p[0] + Q.y[0] * 0.35, Q.p[1] + Q.y[1] * 0.35, Q.p[2] + Q.y[2] * 0.35), _bq, new THREE.Vector3(Bt.length / 2, 0.75, Bt.beam / 2)));
  }
  if (!launchShown && d._launchModel) d._launchModel.visible = false;
  X.boats.count = nb;
  X.boats.instanceMatrix.needsUpdate = true;
}

/**
 * The oars of a boat's rowers (its frame: x forward, z to port), each pivoting in its rowlock on the
 * gunwale by its rower's thwart: pulling, the blade swept from forward (the catch) aft through the
 * water (the drive) and back feathered over it (the recovery), in step with the rowers'
 * boatRow (src/ai/commanders/naval.js rowPhase); lying to, the oars out level. A man down: no oar there.
 */
export function oarPose(u, rowing) {
  if (!rowing) return { sweep: 0, dip: -0.06 };
  const D = BOAT_STROKE.drive;
  const ss = (x) => x * x * (3 - 2 * x);
  if (u < D) return { sweep: 0.6 - 1.1 * ss(u / D), dip: -0.23 + 0.12 * Math.max(0, 1 - u / 0.06) };
  const s = (u - D) / (1 - D);
  return { sweep: -0.5 + 1.1 * ss(s), dip: -0.06 - 0.17 * Math.max(0, (s - 0.9) / 0.1) };
}
const OAR = { inboard: 1.05, outboard: 2.95, r: 0.028 };
function boatOars(LM, Bt) {
  let M = LM.userData.oars;
  if (!M) {
    const shaft = new THREE.CylinderGeometry(OAR.r, OAR.r, OAR.inboard + OAR.outboard, 6).rotateZ(-Math.PI / 2).translate((OAR.outboard - OAR.inboard) / 2, 0, 0);
    const blade = new THREE.BoxGeometry(0.62, 0.02, 0.14).translate(OAR.outboard - 0.31, 0, 0);
    const g = new THREE.BufferGeometry();
    // (the two merged: one draw)
    const parts = [shaft.toNonIndexed(), blade.toNonIndexed()];
    const n = parts.reduce((a, p) => a + p.attributes.position.count, 0);
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    let o = 0;
    for (const p of parts) {
      P.set(p.attributes.position.array, o * 3);
      N.set(p.attributes.normal.array, o * 3);
      o += p.attributes.position.count;
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    M = new THREE.InstancedMesh(g, mat('wood', { color: 0x9a7a52, rough: 0.75, wear: 0.2 }), 12);
    M.name = 'frigate:launch oars';
    cullDynamic(M, { pad: 0.2 });
    M.castShadow = true;
    LM.add(M);
    LM.userData.oars = M;
  }
  const places = boatPlaces(Bt);
  const u = rowPhase(Bt);
  const { sweep, dip } = oarPose(u, !!Bt.rowing);
  let n = 0;
  places.forEach((S, k) => {
    if (!S.rower || n >= 12) return;
    const m = Bt.men[k];
    if (!m || m.dead || m.hurt?.lasting) return;
    const s = S.z >= 0 ? 1 : -1;
    // (the rowlock on the gunwale a little aft of his thwart: he faces aft, his hands forward of it)
    const piv = new THREE.Vector3(S.x - 0.3, S.seat + 0.28, s * (Math.abs(S.z) + 0.38));
    const d = new THREE.Vector3(Math.sin(sweep) * Math.cos(dip), Math.sin(dip), s * Math.cos(sweep) * Math.cos(dip)).normalize();
    M.setMatrixAt(n++, new THREE.Matrix4().compose(piv, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d), new THREE.Vector3(1, 1, 1)));
  });
  M.count = n;
  M.instanceMatrix.needsUpdate = true;
}

/** A smoke colour (CSS, sRGB, as the sprites showed it) as the albedo a lit particle needs. */
const albedo = (c) => new THREE.Color(c).toArray();

function makeFx(parent) {
  const root = new THREE.Group();
  root.name = 'frigate:fx';
  parent.add(root);
  const puffs = new Puffs(root, 600);
  const light = new RigPointLight(0xffb070, 0, 80, 2);
  root.add(light);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.066, 8, 6), mat('iron', { color: 0x1a1a1a, rough: 0.5 }), 32);
  cullDynamic(balls, { pad: 0.2 });
  balls.count = 0;
  root.add(balls);
  // (the boats she puts in the water when she is abandoned: a hull's bowl, open, its inside lighter)
  const boatGeo = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const boats = new THREE.InstancedMesh(boatGeo, mat('woodDark', { color: 0x2b2b2b, rough: 0.8, wet: 0.2, side: THREE.DoubleSide }), 4);
  cullDynamic(boats, { pad: 0.5 });
  boats.count = 0;
  boats.name = 'frigate:boats';
  root.add(boats);
  let lt = 1, power = 0;
  const G = makeGlare(root);
  return {
    root, puffs, balls, boats, glares: G,
    glare: (p, size, life) => G.add(p, size, life),
    flash(p, n) {
      light.position.copy(p);
      power = Math.min(120, power * Math.max(0, 1 - lt / 0.2) + 60 * n);
      lt = 0;
    },
    smoke(p, size, v, life, color, under = false) {
      // (lit as a matt thing now; the wind takes it once its own push has died, not under a deck)
      puffs.emit(p, 'smoke', size, v, life, { color: albedo(color), wind: under ? 0 : 1 });
    },
    update(dt, wind) {
      lt += dt;
      light.intensity = lt < 0.2 ? power * (1 - lt / 0.2) : 0;
      G.update(dt);
      puffs.update(dt);
      void wind; // (the scene's wind carries the smoke: render/particles.js)
    },
  };
}

/**
 * The guns' flash: a few additive points (a glare, not a light: a 60 cd point light is nothing at
 * 300 m), sized in metres near and never under a few pixels far, so a broadside's flashes read
 * from across the bay. add(p, size m, life s); update(dt). One draw call, at most 48 live.
 */
export function makeGlare(parent, max = 48) {
  const pos = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  const live = []; // { k, t, life, size }
  const geo = new THREE.BufferGeometry();
  const aP = new THREE.BufferAttribute(pos, 3), aS = new THREE.BufferAttribute(size, 1), aA = new THREE.BufferAttribute(alpha, 1);
  for (const a of [aP, aS, aA]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aP);
  geo.setAttribute('aSize', aS);
  geo.setAttribute('aAlpha', aA);
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vA;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float px = aSize * uScale / max(0.1, -mv.z);
        vA = aAlpha * min(1.0, px / 4.0);
        gl_PointSize = aAlpha <= 0.0 ? 0.0 : clamp(px, 5.0, 600.0); }`,
    fragmentShader: `varying float vA;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
        float core = exp(-r * 6.0), halo = exp(-r * 2.2);
        vec3 c = vec3(1.0, 0.93, 0.7) * core * 3.0 + vec3(1.0, 0.55, 0.15) * halo * 1.4;
        gl_FragColor = vec4(c * vA, 1.0); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  cullDynamic(pts, { pad: 15 }); // (a glare metres across near, a few pixels far)
  pts.renderOrder = 6;
  pts.name = 'frigate:flash';
  // (the points' pixels per metre at 1 m: the camera's lens and the canvas)
  const SZ = new THREE.Vector2();
  pts.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(SZ);
    const fov = camera.isPerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    mat.uniforms.uScale.value = SZ.y / (2 * Math.tan(fov / 2));
  };
  parent.add(pts);
  return {
    points: pts,
    live,
    add(p, s, life) {
      if (live.length >= max) live.shift();
      live.push({ p: [p.x, p.y, p.z], t: 0, life, size: s });
    },
    update(dt) {
      let n = 0;
      for (let i = live.length - 1; i >= 0; i--) if ((live[i].t += dt) > live[i].life) live.splice(i, 1);
      for (const L of live) {
        const u = L.t / L.life;
        pos[n * 3] = L.p[0];
        pos[n * 3 + 1] = L.p[1];
        pos[n * 3 + 2] = L.p[2];
        size[n] = L.size * (0.7 + 0.6 * Math.min(1, u * 4));
        alpha[n] = (1 - u) * (1 - u);
        n++;
      }
      geo.setDrawRange(0, n);
      if (n) for (const a of [aP, aS, aA]) a.needsUpdate = true;
      pts.visible = n > 0;
    },
  };
}
