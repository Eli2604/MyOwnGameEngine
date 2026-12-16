import * as THREE from 'three';
import { BIKES, BIKE_GEO, GRIP_IN } from '../sim/bikeDynamics.js';
import { Parts, LOOK, tint, bikeMaterial, V, rod, tube, weld, lathe, latheY, mirrorZ, sweep, roundRect, channel, ellipse, extrude as extrudeK, blob, coil, gear, petalDisc, tyre, spokes, chainAlong, linksAlong, digit, M4 } from './bikeKit.js';
import { rigOf, compileJoints, jointsPose } from './rigFiles.js';

/**
 * A motorcycle's or a bicycle's mesh (PLAN3 AE; sim/bikeDynamics.js, models/motorcycle.js), built on
 * the rider's points (sim/bikeDynamics.js BIKE_GEO: the saddle's top, the steering head and its
 * rake, the bars, the pegs, a bicycle's crank), so he sits, steers and pedals on what is drawn.
 *
 *  - The motorcycle: an air-cooled trail / enduro bike. A tubular steel frame (the backbone, the
 *    split down tubes cradling the engine, the rails to the swingarm's pivot plates, the subframe),
 *    its joints welded (a rippled bead round each); an upside-down telescopic fork (the outer tubes
 *    in the triple clamps, gold inner tubes, the axle lugs, the guards); a box-section alloy
 *    swingarm, the rear shock with its coil spring and piggyback; the engine (the crankcases, the
 *    clutch and ignition covers and their bolts, the finned barrel and head, the plug, the
 *    carburettor, the kick starter, the gear lever, the brake pedal); the exhaust's header (blued by
 *    its heat near the port), the silencer, a heat shield; a shaped tank and its shrouds, the seat
 *    (its foam rounded, its cover), the side panels and the number plates (digits on them), the
 *    mudguards, the tail light; knobbly tyres (rows of tread blocks), spoked wheels (36 crossed
 *    spokes, the hubs, wave discs and calipers), the chain (its plates and rollers) and both
 *    sprockets; the bars with grips, levers, the master cylinder, mirrors; the lamp in its mask.
 *  - The bicycle: an aluminium hardtail. Its tubes (welded), a rigid fork, spoked wheels with a fine
 *    tread, disc brakes, the chainring on its spider and the cranks (turning), the pedals on them
 *    (kept level: sim/bikeDynamics.js pedalAt), the chain over the cassette and through the rear
 *    derailleur's jockey wheels, the front derailleur, the saddle on its rails and post, flat bars
 *    with grips, brake levers and a shifter, the cables, a bottle in its cage.
 *
 * Drawn cheaply (rig/bikeKit.js): each moving group (the frame, the steering, each wheel, the
 * cranks, each pedal, the side stand) is one merged geometry, its parts' looks (painted plastic,
 * brushed and anodised alloy, chrome, rubber, the lamp's glass, the mud low down) in its vertices,
 * one material shared by every bike: 5 draw calls a motorcycle, 8 a bicycle. Two builds, near and
 * far (the far one coarse: no spokes, tread blocks, chain links or small parts, fewer sides),
 * switched by the camera's distance as it is drawn (BIKE_LOD); their fineness and the clear coat
 * by the tier (render/quality.js carBody: detail 0 the far build only, 1 medium and low, 2 high
 * and ultra).
 *
 * The car's frame: x forward, y up, z right; its origin on the ground halfway between the wheels.
 *   m.body: pivoted at the rear wheel's contact (render/cars.js pitches it there: a wheelie)
 *   m.animate(c): the bars and the front wheel steered, the wheels and the cranks turning, the side
 *   stand down when it stands on it
 *   m.points: { grips: [L, R], seat, pegs, pillionPegs, pedals } (Object3Ds where the rider goes)
 *   m.setLod(near), m.lodNear, m.lod: { near, far } (meshes), m.stats: { near, far } (vertices)
 */
/** m: within this of the camera the near build is drawn, by detail (0..2). */
/** (the bikes' rig file: public/examples/rigs/motorcycle.rig.json: its joints, its LOD, its looks) */
const RIG = rigOf('motorcycle');
export const BIKE_LOD = RIG.lod;

const P2 = Math.PI / 2;
/** How fine a build is. */
function quality(detail, near) {
  // (the far build, and the only one at detail 0, keeps half its spokes, thicker: without them a
  // wheel read as a dark disc, even close up on the lowest tier)
  if (!near) return { near: false, rad: 5, ring: 20, blob: [12, 8], spokes: 0.5, knobs: false, links: false, small: false, fins: 3 };
  return detail >= 2
    ? { near: true, rad: 12, ring: 56, blob: [30, 20], spokes: 1, knobs: true, links: true, small: true, fins: 8 }
    : { near: true, rad: 8, ring: 40, blob: [22, 14], spokes: 1, knobs: true, links: true, small: true, fins: 7 };
}

export function buildMotorcycleMesh(p = {}) {
  const kind = p.kind === 'bicycle' ? 'bicycle' : 'motorcycle';
  const B = BIKES[kind];
  const GEO = BIKE_GEO[kind];
  const half = B.wb / 2, R = B.wheelR;
  const detail = Math.max(0, Math.min(2, Math.round(p.detail ?? 1)));
  const mat = bikeMaterial(detail);
  const group = new THREE.Group();
  group.name = kind;
  // (the body's pivot: the rear contact; everything in `frame`, back in the bike's own coordinates)
  const body = new THREE.Group();
  body.position.set(-half, 0, 0);
  group.add(body);
  const frame = new THREE.Group();
  frame.position.set(half, 0, 0);
  body.add(frame);
  // the steering: about the raked head's axis (its -y down the axis, forward of straight down)
  const H = V(GEO.head[0], GEO.head[1]);
  const rake = GEO.rake;
  const head = new THREE.Group();
  head.position.copy(H);
  head.rotation.z = rake;
  frame.add(head);
  const steer = new THREE.Group();
  head.add(steer);
  // the front axle in the head's frame
  const ax = half - H.x, ay = R - H.y;
  const axle = V(ax * Math.cos(rake) + ay * Math.sin(rake), -ax * Math.sin(rake) + ay * Math.cos(rake));
  const wheelGroup = (parent, at, upright) => {
    const g = new THREE.Group();
    g.position.copy(at);
    if (upright) g.rotation.z = -rake; // (the wheel upright again in the bike's frame)
    parent.add(g);
    const spin = new THREE.Group();
    g.add(spin);
    return { g, spin };
  };
  const rear = wheelGroup(frame, V(-half, R), false);
  const front = wheelGroup(steer, axle, true);
  // the side stand (down when it stands on it)
  const stand = new THREE.Group();
  stand.position.set(kind === 'bicycle' ? -0.13 : -0.15, 0.3, kind === 'bicycle' ? -0.045 : -0.1);
  frame.add(stand);
  // a bicycle's cranks (turning) and pedals (kept level)
  let cranks = null;
  const pedals = [];
  if (kind === 'bicycle') {
    cranks = new THREE.Group();
    cranks.position.set(GEO.crank[0], GEO.crank[1], 0);
    frame.add(cranks);
    for (const s of [-1, 1]) {
      const pd = new THREE.Group();
      pd.name = s < 0 ? 'pedalL' : 'pedalR';
      pd.position.set(0, s * GEO.arm, s * GEO.pedalZ);
      cranks.add(pd);
      pedals.push(pd);
    }
  }
  // where the rider goes (test/bikeLook.test.js holds the mesh to BIKE_GEO by these)
  const point = (parent, x, y, z, name) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const points = {
    grips: [-1, 1].map((s) => point(steer, -0.04, GEO.barH, s * (GEO.barHalf - GRIP_IN), s < 0 ? 'gripL' : 'gripR')),
    seat: point(frame, B.seatX, GEO.seatTop, 0, 'seat'),
    pegs: GEO.peg ? [-1, 1].map((s) => point(frame, GEO.peg[0], GEO.peg[1], s * GEO.peg[2], s < 0 ? 'pegL' : 'pegR')) : [],
    pillionPegs: GEO.pillionPeg ? [-1, 1].map((s) => point(frame, GEO.pillionPeg[0], GEO.pillionPeg[1], s * GEO.pillionPeg[2], s < 0 ? 'pillionPegL' : 'pillionPegR')) : [],
    pedals,
  };
  // the builds: near and far (detail 0: the far one only)
  const ctx = { kind, B, GEO, half, R, H, rake, axle, paint: p.bodyColor ?? B.color, mud: p.mud ?? (kind === 'bicycle' ? 0.45 : 0.8) };
  const nodes = { frame, steer, wheelF: front.spin, wheelR: rear.spin, stand, cranks, pedalL: pedals[0], pedalR: pedals[1] };
  const joints = compileJoints(RIG.joints, { steer, rearWheel: rear.spin, frontWheel: front.spin, cranks, pedalL: pedals[0], pedalR: pedals[1] });
  const lod = { near: [], far: [] };
  const stats = { near: 0, far: 0 };
  for (const level of detail === 0 ? ['far'] : ['near', 'far']) {
    const q = quality(detail, level === 'near');
    const built = kind === 'motorcycle' ? buildMoto(ctx, q) : buildCycle(ctx, q);
    for (const [k, parts] of Object.entries(built)) {
      const node = nodes[k];
      if (!node || !parts) continue;
      const geo = parts.build();
      if (!geo.attributes.position) continue;
      const m = new THREE.Mesh(geo, mat);
      m.name = `${kind}-${k}-${level}`;
      m.castShadow = m.receiveShadow = true;
      node.add(m);
      lod[level].push(m);
      stats[level] += geo.attributes.position.count;
    }
  }
  if (detail === 0) lod.near = lod.far;
  const bike = {
    group, body, wheels: [], kind, detail, points, lod, stats, lodNear: null, isBike: true,
    // (its two wheels' spinning nodes, front and rear, for the tyres' look: render/tyres.js)
    tyreNodes: [{ spin: front.spin, r: R, i: 0 }, { spin: rear.spin, r: R, i: 1 }],
    /** The near build drawn (true) or the far one. */
    setLod(near) {
      near = !!near && detail > 0;
      if (bike.lodNear === near) return;
      bike.lodNear = near;
      for (const m of lod.near) m.visible = near;
      for (const m of lod.far) m.visible = !near || detail === 0;
    },
    animate(c) {
      // (the steering, the wheels, the cranks and the pedals: the rig file's joints, driven by the state)
      jointsPose(joints, c);
      // (on its stand: the leg swung down and out; ridden: up along the frame)
      const down = c.bk?.stand && !c.seats?.some((s) => s.who) && Math.abs(c.u ?? 0) < 0.3;
      stand.rotation.set(down ? -0.35 : -0.1, 0, down ? -0.15 : -1.35);
    },
    dispose() {
      group.traverse((o) => o.geometry?.dispose());
    },
  };
  bike.setLod(true);
  // the level by the camera's distance, judged as the frame is drawn (it takes from the next frame;
  // the shadow pass does not call it); a long lens (zoom) brings it nearer
  const _c = new THREE.Vector3(), _o = new THREE.Vector3();
  const near = BIKE_LOD.near[detail];
  const judge = (r, s, cam) => {
    _c.setFromMatrixPosition(cam.matrixWorld);
    _o.setFromMatrixPosition(group.matrixWorld);
    const d = _c.distanceTo(_o) / Math.max(0.2, cam.zoom ?? 1);
    bike.setLod(bike.lodNear ? d < near * 1.12 : d < near);
  };
  for (const m of [...lod.near, ...lod.far]) if (m.parent === frame) m.onBeforeRender = judge;
  return bike;
}

/** The flat shapes' extrusion for a build: far off, fewer points round their curves and bevels. */
const coarse = (q) => (pts, d, o = {}) => extrudeK(pts, d, q.near ? o : { ...o, bevelSeg: 1, curveSeg: Math.min(2, o.curveSeg ?? 2) });

/* ================================================================ the motorcycle */
function buildMoto(ctx, q) {
  const { half, R, H, rake, axle, paint, GEO } = ctx;
  const su = Math.sin(rake), cu = Math.cos(rake);
  /** The head's frame (x along the raked crown, y up the steering axis) in the bike's. */
  const HF = (x, y, z = 0) => V(H.x + cu * x - su * y, H.y + su * x + cu * y, z);
  const toBikeSteer = new THREE.Matrix4().compose(H, new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rake), V(1, 1, 1));
  const F = new Parts(null, ctx.mud), S = new Parts(toBikeSteer, ctx.mud), WF = new Parts(null, ctx.mud), WR = new Parts(null, ctx.mud);
  const T = new Parts(new THREE.Matrix4().makeTranslation(-0.15, 0.3, -0.1), ctx.mud);
  const rad = q.rad;
  const extrude = coarse(q);
  const FR = LOOK.frame('#25272b'), PAINT = LOOK.paint(paint), WHITE = LOOK.plastic('#ecebe6');
  const tb = (pts, r, o = {}) => tube(pts, r, { radial: rad, ...o });
  const W = (p, dir, r) => q.near && F.add(weld(p, dir, r, Math.max(10, rad + 4)), tint(FR, { rough: 0.55 }));
  /* ---------- the frame */
  const htTop = HF(0, 0.075), htBot = HF(0, -0.175);
  F.add(rod(htBot, htTop, 0.03, rad + 4, 0.03, true), FR);
  const spine = [HF(-0.02, 0.035), V(0.33, 0.875), V(0.08, 0.84), V(-0.12, 0.775), V(-0.205, 0.705)];
  F.add(tb(spine, 0.022), FR);
  W(spine[0], V(-1, -0.15, 0), 0.022);
  const down = [HF(0.02, -0.14), V(0.47, 0.64), V(0.39, 0.44), V(0.31, 0.33)];
  F.add(tb(down, 0.023), FR);
  W(down[0], V(0.3, -1, 0), 0.023);
  for (const s of [-1, 1]) {
    const rail = [V(-0.205, 0.705, 0), V(-0.235, 0.645, s * 0.085), V(-0.255, 0.525, s * 0.105), V(-0.25, 0.39, s * 0.108)];
    F.add(tb(rail, 0.019), FR);
    W(rail[1], V(-0.3, -1, s * 0.8), 0.019);
    const cradle = [V(0.31, 0.33, 0), V(0.26, 0.25, s * 0.055), V(0.06, 0.215, s * 0.06), V(-0.15, 0.225, s * 0.075), V(-0.245, 0.33, s * 0.105)];
    F.add(tb(cradle, 0.017), FR);
    W(cradle[1], V(-0.5, -1, s), 0.017);
    W(cradle[4], V(-0.6, 1, 0), 0.017);
    // the subframe (its upper rails to the tail, the struts under them)
    const sub = [V(-0.16, 0.765, s * 0.055), V(-0.45, 0.785, s * 0.085), V(-0.83, 0.8, s * 0.075)];
    F.add(tb(sub, 0.012), FR);
    W(sub[0], V(-1, 0.1, 0), 0.012);
    const strut = [V(-0.255, 0.5, s * 0.106), V(-0.5, 0.665, s * 0.09), V(-0.78, 0.795, s * 0.077)];
    F.add(tb(strut, 0.011), FR);
    W(strut[0], V(-1, 0.7, 0), 0.011);
    // the swingarm's pivot plates
    F.add(extrude([[-0.195, 0.45], [-0.3, 0.455], [-0.315, 0.31], [-0.2, 0.295]], 0.012, { bevel: 0.003 }), FR, M4(V(0, 0, s * 0.114)));
    // the footpegs' brackets, the pegs (serrated steel cleats), the pillion's
    const pg = GEO.peg;
    F.add(rod(V(-0.235, 0.415, s * 0.11), V(pg[0], pg[1] + 0.004, s * 0.125), 0.013, rad), FR);
    F.add(new THREE.BoxGeometry(0.052, 0.016, 0.12), LOOK.steel, M4(V(pg[0], pg[1] - 0.011, s * 0.185)));
    if (q.small)
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) F.add(new THREE.BoxGeometry(0.006, 0.008, 0.006), LOOK.steel, M4(V(pg[0] + e * 0.022, pg[1], s * (0.135 + i * 0.03))));
    const pp = GEO.pillionPeg;
    F.add(rod(V(-0.52, 0.64, s * 0.09), V(pp[0], pp[1], s * 0.15), 0.01, rad), FR);
    F.add(new THREE.BoxGeometry(0.04, 0.014, 0.085), LOOK.steel, M4(V(pp[0], pp[1] - 0.01, s * 0.2)));
  }
  F.add(rod(V(-0.25, 0.372, -0.135), V(-0.25, 0.372, 0.135), 0.011, rad, 0.011, true), LOOK.steel);
  for (const s of [-1, 1]) F.add(new THREE.CylinderGeometry(0.017, 0.017, 0.01, 6).rotateX(P2), LOOK.steel, M4(V(-0.25, 0.372, s * 0.128)));
  F.add(rod(V(-0.83, 0.8, -0.075), V(-0.83, 0.8, 0.075), 0.011, rad), FR);
  // (the gusset under the head)
  const gu = HF(0, -0.11);
  F.add(extrude([[gu.x, gu.y], [0.4, 0.855], [0.455, 0.67]], 0.008, { bevel: 0.002, smooth: false }), FR);
  /* ---------- the engine */
  const CASE = LOOK.castAlloy;
  F.add(extrude([[0.17, 0.31], [0.195, 0.4], [0.13, 0.5], [0.03, 0.555], [-0.1, 0.55], [-0.2, 0.5], [-0.245, 0.4], [-0.21, 0.29], [-0.08, 0.235], [0.08, 0.24]], 0.17, { bevel: 0.014, bevelSeg: 3, curveSeg: q.near ? 6 : 3 }), CASE);
  // the clutch cover (right), the ignition cover (left), their bolts
  F.add(lathe([[0.103, 0], [0.1, 0.014], [0.085, 0.032], [0.05, 0.042], [0, 0.044]], q.ring, V(-0.005, 0.39, 0.085)), LOOK.alloy);
  F.add(lathe(mirrorZ([[0.087, 0], [0.085, 0.009], [0.075, 0.023], [0.05, 0.034], [0, 0.036]]), q.ring, V(-0.12, 0.4, -0.085)), LOOK.darkAlloy);
  if (q.small)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      F.add(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 6).rotateX(P2), LOOK.steel, M4(V(-0.005 + 0.094 * Math.cos(a), 0.39 + 0.094 * Math.sin(a), 0.1)));
      F.add(new THREE.CylinderGeometry(0.005, 0.005, 0.01, 6).rotateX(P2), LOOK.steel, M4(V(-0.12 + 0.079 * Math.cos(a), 0.4 + 0.079 * Math.sin(a), -0.1)));
    }
  // the barrel, tilted forward, and its fins; the head, its fins, the rocker cover, the plug
  const tilt = 0.35, A = V(Math.sin(tilt), Math.cos(tilt), 0);
  const B0 = V(0.06, 0.52, 0);
  const at = (t) => B0.clone().addScaledVector(A, t);
  F.add(rod(at(0), at(0.2), 0.058, rad + 6), CASE);
  const qA = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), A);
  const fin = (t, w, d, th = 0.0055) => F.add(new THREE.BoxGeometry(w, th, d), CASE, new THREE.Matrix4().compose(at(t), qA, V(1, 1, 1)));
  for (let i = 0; i < q.fins; i++) fin(0.025 + (i * 0.13) / Math.max(1, q.fins - 1), 0.17 - (i % 2) * 0.004, 0.155);
  F.add(new THREE.BoxGeometry(0.185, 0.07, 0.165), CASE, new THREE.Matrix4().compose(at(0.21), qA, V(1, 1, 1)));
  for (let i = 0; i < (q.near ? 3 : 1); i++) fin(0.185 + i * 0.022, 0.2, 0.18, 0.006);
  F.add(blob(at(0.255), V(0.075, 0.03, 0.065), null, ...q.blob), LOOK.darkAlloy);
  if (q.small) {
    F.add(rod(at(0.23).add(V(0.07, 0.01, 0)), at(0.23).add(V(0.12, 0.03, 0)), 0.007, 8), LOOK.ceramic);
    F.add(rod(at(0.23).add(V(0.11, 0.028, 0)), at(0.23).add(V(0.15, 0.04, 0)), 0.012, 8, 0.012, true), LOOK.rubber);
  }
  // the carburettor and its boot to the airbox under the seat; the airbox
  F.add(rod(V(-0.015, 0.655, 0), V(-0.11, 0.665, 0), 0.03, rad + 4, 0.03, true), LOOK.alloy);
  F.add(rod(V(-0.11, 0.665, 0), V(-0.18, 0.69, 0), 0.034, rad, 0.03), LOOK.rubber);
  F.add(extrude([[-0.15, 0.8], [-0.15, 0.63], [-0.3, 0.585], [-0.52, 0.68], [-0.55, 0.8]], 0.2, { bevel: 0.01 }), LOOK.blackPlastic);
  // the kick starter (right), the gear lever (left), the rear brake pedal (right)
  F.add(tb([V(-0.15, 0.4, 0.12), V(-0.235, 0.465, 0.14), V(-0.32, 0.515, 0.15)], 0.009), LOOK.steel);
  F.add(rod(V(-0.32, 0.515, 0.15), V(-0.33, 0.52, 0.2), 0.011, rad, 0.011, true), LOOK.steel);
  F.add(rod(V(-0.05, 0.35, -0.1), V(-0.05, 0.35, -0.12), 0.016, rad, 0.016, true), LOOK.steel);
  F.add(tb([V(-0.05, 0.35, -0.12), V(0.02, 0.37, -0.135), V(0.08, 0.4, -0.155)], 0.007), LOOK.steel);
  F.add(rod(V(0.08, 0.4, -0.155), V(0.085, 0.4, -0.21), 0.009, rad, 0.009, true), LOOK.rubber);
  F.add(tb([V(-0.2, 0.37, 0.125), V(-0.08, 0.352, 0.14), V(0.02, 0.37, 0.155)], 0.008), LOOK.steel);
  F.add(new THREE.BoxGeometry(0.04, 0.008, 0.045), LOOK.steel, M4(V(0.02, 0.375, 0.18)));
  // the countershaft sprocket and the chain round to the rear sprocket (on the left)
  const CZ = -0.093;
  F.add(gear(0.036, 14, 0.008, { bore: 0.012, holes: 0 }), LOOK.steel, M4(V(-0.075, 0.4, CZ)));
  for (const g of chainAlong(V(-0.075, 0.4), 0.038, V(-half, R), 0.1, CZ, { links: q.links })) F.add(g, LOOK.chain);
  // (the skid plate under the engine)
  F.add(sweep([V(0.34, 0.31), V(0.26, 0.2), V(0.05, 0.182), V(-0.17, 0.19)], channel(0.17, -0.028, 0.004)), LOOK.alloy);
  /* ---------- the exhaust: the header (blued near the port), the silencer, the heat shield */
  const port = V(0.215, 0.685, 0.03);
  const blue = new THREE.Color('#5b4a7a'), bronze = new THREE.Color('#a8773e'), steelC = new THREE.Color('#9a9da2');
  const heat = (pt) => {
    const t = Math.min(1, pt.distanceTo(port) / 0.42);
    return t < 0.35 ? bronze.clone().lerp(blue, t / 0.35) : blue.clone().lerp(steelC, Math.min(1, (t - 0.35) / 0.5));
  };
  F.add(tb([port, V(0.275, 0.63, 0.055), V(0.285, 0.53, 0.1), V(0.2, 0.45, 0.13), V(0.02, 0.47, 0.13), V(-0.2, 0.56, 0.138), V(-0.38, 0.665, 0.152)], 0.021), { ...LOOK.steel, rough: 0.28, colorAt: heat });
  F.add(sweep([V(-0.4, 0.672, 0.155), V(-0.62, 0.735, 0.158), V(-0.86, 0.805, 0.16)], ellipse(0.046, 0.04, q.near ? 18 : 8)), LOOK.alloy);
  F.add(rod(V(-0.335, 0.645, 0.15), V(-0.4, 0.672, 0.155), 0.022, rad + 4, 0.042), LOOK.alloy);
  F.add(rod(V(-0.86, 0.805, 0.16), V(-0.885, 0.812, 0.16), 0.045, rad + 4, 0.04, true), LOOK.darkAlloy);
  F.add(rod(V(-0.88, 0.81, 0.16), V(-0.925, 0.822, 0.16), 0.017, rad + 2), LOOK.chrome);
  if (q.small) for (const x of [-0.5, -0.76]) F.add(rod(V(x, 0.672 + (x + 0.4) * -0.29, 0.1555), V(x - 0.016, 0.677 + (x + 0.4) * -0.29, 0.156), 0.0485, rad + 6, 0.0485), LOOK.darkAlloy);
  F.add(rod(V(-0.62, 0.74, 0.12), V(-0.6, 0.79, 0.08), 0.008, rad), LOOK.steel);
  F.add(sweep([V(0.17, 0.455, 0.155), V(0.0, 0.48, 0.155), V(-0.16, 0.545, 0.162)], channel(0.055, 0.014, 0.0025), { up: V(0, 0, 1) }), LOOK.darkAlloy);
  /* ---------- the bodywork: the tank, the shrouds, the seat, the side panels, the mudguard */
  F.add(blob(V(0.245, 0.905, 0), V(0.225, 0.095, 0.155), (u, pt) => {
    pt.z *= 1 - 0.38 * Math.max(0, -u.x) * Math.max(0, -u.x); // (narrow where it meets the seat)
    pt.x -= 0.045 * u.y; // (its top swept back)
    if (pt.y < -0.045) pt.y = -0.045 + (pt.y + 0.045) * 0.25; // (flat underneath, on the frame)
    pt.z *= 1 - 0.12 * Math.max(0, -u.y); // (the knees' recess low down)
  }, ...q.blob), PAINT);
  F.add(latheY([[0.027, 0], [0.026, 0.006], [0.02, 0.012], [0, 0.012]], q.near ? 18 : 8, V(0.255, 0.996, 0)), LOOK.alloy);
  // the radiator shrouds: an angular outline (a straight top along the tank, a raked front edge, the
  // scoop's point low at the front, a cut-back rear), wrapped onto the tank's side at its top and
  // flaring out over the radiator below (not a flat round disc); its graphics on it: a white band
  // raked back, a dark pinstripe over it, the black scoop at its foot
  for (const s of [-1, 1]) {
    const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
    const wrap = (out) => (g) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, p.getZ(i) + s * (0.147 + 0.036 * sm((0.93 - y) / 0.3) + 0.012 * sm((x - 0.33) / 0.2) + out));
      }
      g.computeVertexNormals();
      return g;
    };
    const flat = (pts, t, bevel) => extrude(pts, t, { bevel, bevelSeg: 1, smooth: false });
    F.add(wrap(0)(flat([[0.17, 0.93], [0.4, 0.955], [0.5, 0.93], [0.545, 0.8], [0.515, 0.64], [0.43, 0.6], [0.3, 0.6], [0.22, 0.7], [0.2, 0.84]], 0.008, 0.0025)), PAINT);
    F.add(wrap(0.0052)(flat([[0.528, 0.855], [0.54, 0.81], [0.3, 0.665], [0.235, 0.705], [0.25, 0.75]], 0.003, 0.001)), WHITE);
    F.add(wrap(0.0052)(flat([[0.492, 0.925], [0.5, 0.905], [0.33, 0.82], [0.27, 0.835], [0.29, 0.85]], 0.003, 0.001)), LOOK.blackPlastic);
    F.add(wrap(0.0052)(flat([[0.505, 0.69], [0.514, 0.646], [0.43, 0.607], [0.33, 0.608], [0.36, 0.655]], 0.003, 0.001)), LOOK.blackPlastic);
  }
  // (the seat: its foam rounded by the bevel, its top at the saddle's height, BIKE_GEO seatTop)
  const st = GEO.seatTop - 0.025;
  F.add(extrude([[0.13, st + 0.07], [0.04, st + 0.032], [-0.08, st + 0.004], [-0.2, st], [-0.55, st + 0.002], [-0.8, st + 0.008], [-0.815, st - 0.012], [-0.55, st - 0.035], [-0.2, st - 0.035], [0.02, st - 0.005], [0.12, st + 0.043]], 0.25, { bevel: 0.025, bevelSeg: q.near ? 3 : 1, curveSeg: q.near ? 6 : 2 }), LOOK.seat);
  for (const s of [-1, 1]) {
    F.add(extrude([[-0.28, 0.835], [-0.3, 0.68], [-0.42, 0.62], [-0.66, 0.7], [-0.8, 0.79], [-0.78, 0.835]], 0.008, { bevel: 0.003, curveSeg: q.near ? 6 : 2 }), WHITE, M4(V(0, 0, s * 0.133)));
    // (its number, 27, reading right on either side)
    if (q.small) {
      const n = [...digit('2', -0.03, 0, 0.042, 0.075, 0.011, 0.003), ...digit('7', 0.03, 0, 0.042, 0.075, 0.011, 0.003)];
      for (const g of n) F.add(g, LOOK.digit, M4(V(-0.5, 0.74, s * 0.139), [0, s < 0 ? Math.PI : 0, 0]));
    }
  }
  F.add(sweep([V(-0.42, 0.835), V(-0.62, 0.84), V(-0.86, 0.833), V(-1.02, 0.81), V(-1.12, 0.775)], channel(0.18, 0.035, 0.004)), WHITE);
  F.add(blob(V(-1.065, 0.792, 0), V(0.014, 0.022, 0.042), null, ...q.blob), LOOK.tail);
  // (no rear plate's holder: a motocrosser carries its numbers on its sides; the black plate hung under
  // the tail read as a box from the front and the side)
  /* ---------- the swingarm, the rear shock */
  for (const s of [-1, 1]) {
    F.add(sweep([V(-0.25, 0.372, s * 0.113), V(-0.47, 0.352, s * 0.11), V(-0.7, 0.322, s * 0.108)], roundRect(0.03, 0.062, 0.009, 2), { scale: (t) => [1, 1 - 0.32 * t] }), CASE);
    F.add(new THREE.BoxGeometry(0.05, 0.035, 0.03), LOOK.alloy, M4(V(-half + 0.01, R, s * 0.11)));
  }
  F.add(rod(V(-0.33, 0.37, -0.1), V(-0.33, 0.37, 0.1), 0.023, rad, 0.023, true), CASE);
  F.add(rod(V(-half, R, -0.135), V(-half, R, 0.135), 0.01, rad, 0.01, true), LOOK.steel);
  F.add(sweep([V(-0.27, 0.405, -0.115), V(-0.47, 0.385, -0.112)], roundRect(0.034, 0.012, 0.004, 1), { smoothPath: false }), LOOK.blackPlastic);
  const sT = V(-0.29, 0.79, 0), sB = V(-0.35, 0.405, 0);
  const sl = (t) => sT.clone().lerp(sB, t);
  F.add(rod(sT, sl(0.55), 0.026, rad + 4, 0.026, true), LOOK.anodBlack);
  F.add(rod(sl(0.5), sB, 0.009, rad), LOOK.chrome);
  F.add(coil(sl(0.12), sl(0.93), 0.035, 0.0058, 7.5, q.near ? 7 : 4), LOOK.spring('#e2a516'));
  F.add(rod(sl(0.1), sl(0.13), 0.038, rad + 4, 0.038, true), LOOK.anodOrange);
  F.add(rod(sT.clone().add(V(0, 0, 0.05)), sl(0.38).add(V(0, 0, 0.05)), 0.02, rad, 0.02, true), LOOK.anodGold);
  F.add(rod(sB.clone().add(V(0, -0.01, -0.025)), sB.clone().add(V(0, -0.01, 0.025)), 0.012, rad, 0.012, true), LOOK.alloy);
  // the rear brake caliper (right, under the disc's back), its hanger
  F.add(blob(V(-half - 0.09, R - 0.035, 0.064), V(0.03, 0.022, 0.016), null, ...q.blob), LOOK.anodBlack);
  F.add(rod(V(-half, R, 0.075), V(-half - 0.08, R - 0.03, 0.075), 0.008, rad), LOOK.alloy);
  /* ---------- the steering: the triple clamps, the fork, the bars and controls, the lamp, the mudguard */
  // (the legs from ahead of the steering axis at the clamps down to the axle, which trails it a little)
  const legTop = 0.1, lx0 = 0.03;
  const lx = (y) => lx0 + ((y - legTop) * (lx0 - axle.x)) / (legTop - axle.y);
  const clamp = (y, th) =>
    S.add(extrude([[0.045, 0], [0.03, 0.07], [lx(y) + 0.012, 0.135], [lx(y) - 0.04, 0.115], [lx(y) - 0.048, -0.115], [lx(y) + 0.012, -0.135], [0.03, -0.07]], th, { bevel: 0.006, curveSeg: q.near ? 5 : 2 }).rotateX(P2), LOOK.anodOrange, M4(V(0, y, 0)));
  clamp(0.07, 0.032);
  clamp(-0.19, 0.04);
  for (const s of [-1, 1]) {
    const zf = s * 0.097;
    const L = (y) => V(lx(y), y, zf);
    S.add(rod(L(-0.37), L(legTop), 0.031, rad + 4, 0.031, true), LOOK.anodBlack); // (the outer tube)
    S.add(latheY([[0.031, 0], [0.026, 0.012], [0.012, 0.02], [0, 0.02]], q.near ? 16 : 8), LOOK.alloy, M4(L(legTop), [0, 0, (lx0 - axle.x) / (legTop - axle.y)])); // (its cap)
    S.add(rod(L(axle.y + 0.03), L(-0.34), 0.0235, rad + 4), LOOK.anodGold); // (the inner tube)
    S.add(rod(L(-0.375), L(-0.35), 0.0335, rad + 4, 0.0335, true), LOOK.blackPlastic); // (the seal)
    S.add(blob(V(axle.x, axle.y + 0.005, zf), V(0.03, 0.05, 0.026), null, ...q.blob), LOOK.castAlloy); // (the axle lug)
    // the guard over the inner tube's front
    S.add(sweep([L(axle.y + 0.05).add(V(0.03, 0, 0)), L(-0.32).add(V(0.034, 0, 0))], channel(0.05, -0.016, 0.003), { up: V(1, 0, 0), smoothPath: false }), LOOK.blackPlastic);
  }
  S.add(rod(V(axle.x, axle.y, -0.125), V(axle.x, axle.y, 0.125), 0.0095, rad, 0.0095, true), LOOK.steel);
  // the front caliper (left, behind the disc)
  const ca = (150 * Math.PI) / 180;
  S.add(blob(V(axle.x + 0.12 * Math.cos(ca), axle.y + 0.12 * Math.sin(ca), -0.062), V(0.024, 0.042, 0.017), null, ...q.blob), LOOK.anodGold);
  // the bars (taper-section alloy), the pad on their clamp, the grips, the levers, the master cylinder, the throttle, mirrors
  const bh = GEO.barH, bw = GEO.barHalf;
  S.add(tb([V(-0.04, bh, -bw - 0.012), V(-0.04, bh, -0.26), V(-0.022, bh - 0.012, -0.19), V(-0.006, bh - 0.037, -0.08), V(-0.002, bh - 0.042, 0), V(-0.006, bh - 0.037, 0.08), V(-0.022, bh - 0.012, 0.19), V(-0.04, bh, 0.26), V(-0.04, bh, bw + 0.012)], 0.0125, { seg: q.near ? 60 : 16 }), LOOK.darkAlloy);
  for (const s of [-1, 1]) S.add(new THREE.BoxGeometry(0.04, 0.03, 0.03), LOOK.anodOrange, M4(V(-0.003, bh - 0.05, s * 0.045)));
  S.add(blob(V(-0.002, bh - 0.03, 0), V(0.024, 0.022, 0.075), null, ...q.blob), tint(LOOK.anodBlack, { metal: 0, rough: 0.7 }));
  const gn = q.near ? 24 : 4;
  const gp = [[0.0125, 0]];
  for (let i = 0; i <= gn; i++) gp.push([0.0185 + (q.near && i % 2 ? 0.0012 : 0), (i / gn) * 0.12]);
  gp.push([0.0125, 0.12]);
  const flange = [[0.0125, 0], [0.022, 0], [0.022, 0.007], [0.0125, 0.007]];
  for (const s of [-1, 1]) {
    const side = (prof) => (s > 0 ? prof : mirrorZ(prof));
    S.add(lathe(side(gp), q.near ? 16 : 8, V(-0.04, bh, s * (bw - 0.12))), LOOK.grip);
    S.add(lathe(side(flange), q.near ? 16 : 8, V(-0.04, bh, s * (bw - 0.127))), LOOK.grip);
    // the lever's perch and its blade
    S.add(blob(V(-0.035, bh + 0.004, s * 0.215), V(0.019, 0.019, 0.016), null, ...q.blob), LOOK.alloy);
    S.add(sweep([V(-0.022, bh + 0.008, s * 0.215), V(0.03, bh + 0.012, s * 0.24), V(0.062, bh + 0.004, s * 0.29), V(0.068, bh - 0.004, s * 0.355)], roundRect(0.007, 0.015, 0.003, 1), { seg: q.near ? 14 : 4 }), LOOK.alloy);
    // the mirror: its stalk, its housing, the glass facing him
    S.add(tb([V(-0.035, bh + 0.02, s * 0.205), V(-0.04, bh + 0.1, s * 0.24), V(-0.05, bh + 0.17, s * 0.28)], 0.0045, { radial: 6 }), LOOK.chrome);
    S.add(blob(V(-0.054, bh + 0.19, s * 0.293), V(0.016, 0.034, 0.054), null, ...q.blob), LOOK.blackPlastic);
    S.add(lathe([[0.03, 0], [0.028, 0.001], [0, 0.0015]], q.near ? 16 : 8), LOOK.mirror, M4(V(-0.071, bh + 0.19, s * 0.293), [0, -P2, 0], [1, 1.15, 1.75]));
  }
  S.add(blob(V(-0.03, bh + 0.028, 0.188), V(0.02, 0.016, 0.03), null, ...q.blob), LOOK.anodBlack);
  S.add(rod(V(-0.04, bh, 0.222), V(-0.04, bh, 0.245), 0.022, rad + 2, 0.022, true), LOOK.blackPlastic);
  if (q.small) {
    // the hose from the master cylinder down to the caliper; the clutch and throttle cables down to the frame
    S.add(tube([V(-0.02, bh + 0.02, 0.17), V(0.07, bh - 0.04, 0.12), V(0.07, -0.12, 0.02), V(0.02, -0.32, -0.1), V(-0.06, -0.48, -0.105), V(-0.15, axle.y + 0.07, -0.07)], 0.0042, { radial: 6 }), LOOK.blackPlastic);
    S.add(tube([V(-0.03, bh + 0.01, -0.2), V(0.05, bh - 0.06, -0.15), V(0.04, -0.05, -0.08), V(-0.06, -0.1, -0.04)], 0.0035, { radial: 5 }), LOOK.blackPlastic);
    S.add(tube([V(-0.04, bh - 0.01, 0.225), V(0.03, bh - 0.07, 0.17), V(0.01, -0.04, 0.06), V(-0.07, -0.1, 0.03)], 0.0035, { radial: 5 }), LOOK.blackPlastic);
  }
  // the headlight's mask (its number on it) and the lamp, square to the road ahead
  const fwd = V(Math.cos(rake), -Math.sin(rake), 0), upB = V(Math.sin(rake), Math.cos(rake), 0);
  const maskM = new THREE.Matrix4().makeBasis(V(0, 0, -1), upB, fwd).setPosition(0.11, -0.12, 0);
  S.add(extrude([[0.125, 0.075], [0.105, -0.13], [0, -0.175], [-0.105, -0.13], [-0.125, 0.075], [0, 0.12]], 0.008, { bevel: 0.003, curveSeg: q.near ? 6 : 2 }), WHITE, maskM);
  const lampAt = maskM.clone().multiply(M4(V(0, -0.045, 0.004)));
  S.add(lathe([[0.056, 0], [0.05, 0.005], [0.03, 0.012], [0, 0.014]], q.near ? 24 : 10), LOOK.lens, lampAt);
  S.add(lathe([[0.064, -0.002], [0.062, 0.003], [0.056, 0.003]], q.near ? 24 : 10), LOOK.chrome, lampAt);
  if (q.small) for (const g of [...digit('2', -0.025, 0.055, 0.03, 0.05, 0.008, 0.003), ...digit('7', 0.025, 0.055, 0.03, 0.05, 0.008, 0.003)]) S.add(g, LOOK.digit, maskM.clone().multiply(M4(V(0, 0, 0.0055))));
  // the front mudguard: high over the tyre, from its nose to behind the fork
  const fp = [];
  for (const [deg, k] of [[118, 0.07], [95, 0.082], [70, 0.09], [48, 0.096], [28, 0.1], [12, 0.1]]) {
    const a = (deg * Math.PI) / 180 - rake;
    fp.push(V(axle.x + (R + k) * Math.cos(a), axle.y + (R + k) * Math.sin(a), 0));
  }
  S.add(sweep(fp, channel(0.13, 0.032, 0.004), { up: (t, pt) => pt.clone().sub(axle).setZ(0).normalize() }), WHITE);
  /* ---------- the wheels */
  const wheel = (P, w, hgt, knobN, isFront) => {
    const Rr = R - hgt;
    for (const g of tyre(R, w, hgt, { seg: q.ring, side: q.near ? 10 : 5, knob: q.knobs ? { n: knobN, size: isFront ? [0.024, 0.016, 0.022] : [0.03, 0.018, 0.028] } : null })) P.add(g, tint(LOOK.rubber, { mudFlat: 1 }));
    P.add(lathe([[Rr + 0.004, 0.026], [Rr - 0.012, 0.023], [Rr - 0.02, 0.012], [Rr - 0.02, -0.012], [Rr - 0.012, -0.023], [Rr + 0.004, -0.026]], q.ring), tint(LOOK.anodBlack, { mudFlat: 0.8 }));
    P.add(lathe([[0.012, -0.065], [0.03, -0.064], [0.034, -0.05], [0.056, -0.045], [0.056, -0.034], [0.036, -0.028], [0.036, 0.028], [0.056, 0.034], [0.056, 0.045], [0.034, 0.05], [0.03, 0.064], [0.012, 0.065]], q.near ? 24 : 10), tint(LOOK.anodBlue, { mudFlat: 0.5 }));
    if (q.spokes) for (const g of q.spokes < 1 ? spokes(18, 0.05, 0.039, Rr - 0.016, 0.007, 0.0034, 2, 3) : spokes(36, 0.05, 0.039, Rr - 0.016, 0.007, 0.0024, 3)) P.add(g, tint(LOOK.steel, { mudFlat: 0.5 }));
  };
  wheel(WF, 0.085, 0.075, 44, true);
  WF.add(q.near ? petalDisc(0.13, 0.066, 0.004, 12, 18) : lathe([[0.066, -0.002], [0.13, -0.002], [0.13, 0.002], [0.066, 0.002]], 20), tint(LOOK.steel, { mudFlat: 0.4 }), M4(V(0, 0, -0.062)));
  WF.add(lathe([[0.04, -0.003], [0.068, -0.003], [0.068, 0.003], [0.04, 0.003]], q.near ? 24 : 10, V(0, 0, -0.058)), tint(LOOK.anodBlue, { mudFlat: 0.4 }));
  wheel(WR, 0.11, 0.08, 40, false);
  WR.add(q.near ? petalDisc(0.11, 0.06, 0.004, 10, 14) : lathe([[0.06, -0.002], [0.11, -0.002], [0.11, 0.002], [0.06, 0.002]], 20), tint(LOOK.steel, { mudFlat: 0.4 }), M4(V(0, 0, 0.066)));
  WR.add(q.near ? gear(0.1, 48, 0.006, { bore: 0.05, holes: 6, holeR: 0.017, holeAt: 0.076 }) : lathe([[0.05, -0.003], [0.1, -0.003], [0.1, 0.003], [0.05, 0.003]], 20), tint(LOOK.anodOrange, { mudFlat: 0.6 }), M4(V(0, 0, CZ)));
  /* ---------- the side stand */
  T.add(tube([V(0, 0, 0), V(0, -0.16, 0.004), V(0, -0.305, 0.01)], 0.011, { radial: rad }), FR);
  T.add(new THREE.BoxGeometry(0.05, 0.008, 0.04), LOOK.steel, M4(V(0, -0.312, 0.01)));
  if (q.small) T.add(coil(V(0, -0.02, 0.02), V(0.05, -0.12, 0.02), 0.006, 0.0015, 12, 4), LOOK.steel);
  return { frame: F, steer: S, wheelF: WF, wheelR: WR, stand: T };
}

/* ================================================================ the bicycle */
function buildCycle(ctx, q) {
  const { half, R, H, rake, axle, paint, GEO } = ctx;
  const su = Math.sin(rake), cu = Math.cos(rake);
  const HF = (x, y, z = 0) => V(H.x + cu * x - su * y, H.y + su * x + cu * y, z);
  const toBikeSteer = new THREE.Matrix4().compose(H, new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rake), V(1, 1, 1));
  const crankAt = V(GEO.crank[0], GEO.crank[1], 0);
  const F = new Parts(null, ctx.mud), S = new Parts(toBikeSteer, ctx.mud), WF = new Parts(null, ctx.mud), WR = new Parts(null, ctx.mud);
  const C = new Parts(new THREE.Matrix4().makeTranslation(crankAt.x, crankAt.y, 0), ctx.mud), PD = new Parts(null, ctx.mud);
  const T = new Parts(new THREE.Matrix4().makeTranslation(-0.13, 0.3, -0.045), ctx.mud);
  const rad = q.rad;
  const extrude = coarse(q);
  const PAINT = tint(LOOK.paint(paint), { metal: 0.25, rough: 0.3 });
  const tb = (pts, r, o = {}) => tube(pts, r, { radial: rad, ...o });
  const W = (p, dir, r) => q.near && F.add(weld(p, dir, r, Math.max(10, rad + 4)), tint(PAINT, { rough: 0.45 }));
  const BB = crankAt.clone();
  const dropR = V(-half, R, 0);
  /* ---------- the frame */
  F.add(rod(HF(0, -0.105), HF(0, 0.058), 0.021, rad + 4, 0.018, true), PAINT);
  const stTop = V(-0.178, 0.86);
  F.add(tb([HF(-0.012, 0.03), V(0.12, 0.828), stTop.clone().add(V(0.012, -0.04))], 0.0158), PAINT);
  W(HF(-0.012, 0.03), V(-1, 0, 0), 0.0158);
  F.add(tb([HF(0.004, -0.07), V(0.2, 0.55), BB.clone().add(V(0.012, 0.012))], 0.021, { r1: 0.019 }), PAINT);
  W(HF(0.004, -0.07), V(-0.5, -1, 0), 0.021);
  F.add(rod(BB, stTop, 0.0158, rad), PAINT);
  W(stTop.clone().add(V(0.01, -0.045)), V(-0.2, 1, 0), 0.0158);
  F.add(rod(V(BB.x, BB.y, -0.036), V(BB.x, BB.y, 0.036), 0.022, rad + 2, 0.022, true), PAINT);
  for (const s of [-1, 1]) {
    F.add(tb([V(BB.x, BB.y, s * 0.03), V(-0.3, 0.32, s * 0.056), V(dropR.x + 0.01, dropR.y, s * 0.064)], 0.0105, { r1: 0.007 }), PAINT);
    F.add(tb([V(-0.172, 0.815, s * 0.018), V(-0.35, 0.585, s * 0.05), V(dropR.x + 0.01, dropR.y + 0.012, s * 0.064)], 0.0082, { r1: 0.0065 }), PAINT);
    F.add(extrude([[0.02, 0.02], [-0.02, 0.02], [-0.025, -0.02], [0.02, -0.025]], 0.006, { bevel: 0.0015 }), PAINT, M4(V(dropR.x, dropR.y, s * 0.066)));
    W(V(-0.172, 0.815, s * 0.018), V(-0.6, -1, 0), 0.0082);
  }
  F.add(rod(V(-0.26, 0.7, -0.04), V(-0.26, 0.7, 0.04), 0.006, rad), PAINT);
  F.add(rod(V(dropR.x, dropR.y, -0.075), V(dropR.x, dropR.y, 0.075), 0.0055, rad, 0.0055, true), LOOK.alloy);
  // the seat post, its clamp, the saddle on its rails
  const stDir = stTop.clone().sub(BB).normalize();
  const postTop = stTop.clone().addScaledVector(stDir, 0.09);
  F.add(rod(stTop.clone().addScaledVector(stDir, -0.02), postTop, 0.0135, rad), LOOK.alloy);
  F.add(rod(stTop.clone().addScaledVector(stDir, -0.012), stTop.clone().addScaledVector(stDir, 0.008), 0.019, rad + 2, 0.019, true), LOOK.anodBlack);
  F.add(new THREE.BoxGeometry(0.04, 0.016, 0.03), LOOK.alloy, M4(postTop.clone().add(V(-0.005, 0.004, 0))));
  for (const s of [-1, 1]) F.add(tb([V(-0.13, GEO.seatTop - 0.03, s * 0.012), V(-0.2, GEO.seatTop - 0.037, s * 0.024), V(-0.29, GEO.seatTop - 0.03, s * 0.036)], 0.0035, { radial: 6 }), LOOK.steel);
  F.add(blob(V(-0.215, GEO.seatTop - 0.022, 0), V(0.14, 0.022, 0.074), (u, pt) => {
    const t = (u.x + 1) / 2; // (0 at its back, 1 at its nose)
    pt.z *= 1 - 0.7 * Math.pow(Math.max(0, t - 0.25) / 0.75, 1.3);
    pt.y += 0.006 * (1 - Math.abs(u.z)) - 0.008 * t * t;
    if (u.y < 0) pt.y *= 0.45;
  }, ...q.blob), LOOK.seat);
  // the bottle in its cage on the down tube
  if (q.small) {
    const dt0 = HF(0.004, -0.07);
    const along = BB.clone().sub(dt0).normalize();
    const mid = dt0.clone().lerp(BB, 0.55).add(V(-along.y, along.x, 0).multiplyScalar(-0.05));
    F.add(rod(mid.clone().addScaledVector(along, -0.1), mid.clone().addScaledVector(along, 0.09), 0.034, rad + 4, 0.034, true), { ...LOOK.plastic('#3a8fd0'), rough: 0.25 });
    F.add(rod(mid.clone().addScaledVector(along, -0.12), mid.clone().addScaledVector(along, -0.1), 0.012, rad + 2, 0.026), LOOK.blackPlastic);
  }
  // the cables: the rear brake's under the top tube and down the seat stay, the gears' under the down tube to the derailleur
  if (q.small) {
    F.add(tube([V(0.4, 0.84, -0.03), V(0.2, 0.81, -0.016), V(-0.14, 0.806, -0.016), V(-0.3, 0.6, -0.05), V(-0.45, 0.42, -0.062)], 0.0025, { radial: 5 }), LOOK.blackPlastic);
    F.add(tube([V(0.42, 0.75, 0.03), V(0.2, 0.53, 0.016), V(-0.03, 0.3, 0.025), V(-0.3, 0.3, 0.06), V(-0.5, 0.31, 0.07)], 0.0025, { radial: 5 }), LOOK.blackPlastic);
  }
  // the rear caliper on the left chain stay, behind the rotor
  F.add(blob(V(dropR.x + 0.06, dropR.y + 0.045, -0.042), V(0.025, 0.014, 0.01), null, ...q.blob), LOOK.anodBlack);
  /* ---------- the drivetrain: the chain (round the chainring, over the cassette, through the jockey wheels), the derailleurs */
  const ringR = 0.085, CZc = 0.052;
  const cR = 0.042;
  const J1 = V(dropR.x + 0.012, dropR.y - 0.062), J2 = V(dropR.x + 0.04, dropR.y - 0.122), jR = 0.019;
  const deg = Math.PI / 180;
  const loop = [];
  const arc = (c, r, a0, a1, k) => {
    for (let i = 0; i <= k; i++) {
      const a = (a0 + ((a1 - a0) * i) / k) * deg;
      loop.push(V(c.x + r * Math.cos(a), c.y + r * Math.sin(a), CZc));
    }
  };
  arc(dropR, cR, 90, 250, 10);
  arc(J1, jR, 15, -95, 5);
  arc(J2, jR, 170, 285, 5);
  arc(BB, ringR, -95, 92, 16);
  loop.push(loop[0].clone());
  for (const g of linksAlong(loop, { links: q.links, w: 0.0062, h: 0.0095, pitch: 0.0127 })) F.add(g, LOOK.chain);
  // the rear derailleur: its hanger and parallelogram, the cage and the jockey wheels
  F.add(blob(V(dropR.x - 0.005, dropR.y - 0.03, 0.068), V(0.016, 0.03, 0.012), null, ...q.blob), LOOK.anodBlack);
  const cage = [[J1.x + 0.02, J1.y + 0.012], [J1.x - 0.015, J1.y + 0.01], [J2.x - 0.022, J2.y - 0.01], [J2.x + 0.02, J2.y - 0.014]];
  for (const dz of [-0.009, 0.009]) F.add(extrude(cage, 0.003, { bevel: 0.001 }), LOOK.alloy, M4(V(0, 0, CZc + dz)));
  if (q.near) for (const J of [J1, J2]) F.add(gear(jR, 11, 0.005, { bore: 0.004, holes: 0 }), LOOK.blackPlastic, M4(V(J.x, J.y, CZc)));
  // the front derailleur on the seat tube over the chainring
  const fd = BB.clone().addScaledVector(stDir, 0.125);
  F.add(rod(fd.clone().add(V(0, 0, -0.02)), fd.clone().add(V(0, 0, 0.02)), 0.019, rad + 2, 0.019, true), LOOK.alloy);
  F.add(extrude([[0.0, 0.0], [0.06, -0.012], [0.07, -0.03], [0.0, -0.022]], 0.004, { bevel: 0.001 }), LOOK.alloy, M4(fd.clone().add(V(0, -0.01, CZc + 0.012))));
  /* ---------- the steering: the fork, the stem, the bars and controls */
  const fz = 0.05;
  S.add(blob(V(-0.01, -0.13, 0), V(0.028, 0.02, fz + 0.016), null, ...q.blob), PAINT);
  for (const s of [-1, 1]) {
    S.add(tb([V(-0.012, -0.135, s * fz), V(-0.015, -0.3, s * fz), V(axle.x + 0.004, axle.y + 0.012, s * fz)], 0.0145, { r1: 0.009 }), PAINT);
    S.add(extrude([[0.012, 0.016], [-0.015, 0.016], [-0.016, -0.014], [0.014, -0.012]], 0.005, { bevel: 0.0015 }), PAINT, M4(V(axle.x, axle.y, s * (fz + 0.004))));
  }
  S.add(rod(V(axle.x, axle.y, -0.068), V(axle.x, axle.y, 0.068), 0.005, rad, 0.005, true), LOOK.alloy);
  S.add(rod(V(0, 0.058, 0), V(0, 0.105, 0), 0.0145, rad + 2, 0.0145, true), LOOK.anodBlack);
  const bh = GEO.barH, bw = GEO.barHalf;
  S.add(rod(V(0, 0.098, 0), V(0.032, bh - 0.007, 0), 0.016, rad + 2, 0.017, true), LOOK.anodBlack);
  S.add(blob(V(0.032, bh - 0.006, 0), V(0.02, 0.022, 0.03), null, ...q.blob), LOOK.anodBlack);
  S.add(tb([V(-0.04, bh, -bw - 0.008), V(-0.04, bh, -0.19), V(-0.028, bh - 0.001, -0.15), V(0.022, bh - 0.005, -0.07), V(0.032, bh - 0.006, 0), V(0.022, bh - 0.005, 0.07), V(-0.028, bh - 0.001, 0.15), V(-0.04, bh, 0.19), V(-0.04, bh, bw + 0.008)], 0.011, { seg: q.near ? 50 : 14 }), LOOK.darkAlloy);
  const gn = q.near ? 20 : 3;
  const gp = [[0.011, 0]];
  for (let i = 0; i <= gn; i++) gp.push([0.0165 + (q.near && i % 2 ? 0.001 : 0), (i / gn) * 0.12]);
  gp.push([0.011, 0.12]);
  for (const s of [-1, 1]) {
    S.add(lathe(s > 0 ? gp : mirrorZ(gp), q.near ? 14 : 8, V(-0.04, bh, s * (bw - 0.12))), LOOK.grip);
    S.add(rod(V(-0.04, bh, s * (bw - 0.125)), V(-0.04, bh, s * (bw - 0.115)), 0.0175, rad + 2, 0.0175, true), LOOK.anodBlack);
    // the brake lever, its perch
    S.add(blob(V(-0.036, bh + 0.006, s * 0.168), V(0.016, 0.016, 0.014), null, ...q.blob), LOOK.anodBlack);
    S.add(sweep([V(-0.026, bh + 0.008, s * 0.168), V(0.02, bh + 0.012, s * 0.2), V(0.046, bh + 0.004, s * 0.26)], roundRect(0.006, 0.013, 0.0025, 1), { seg: q.near ? 10 : 3 }), LOOK.alloy);
  }
  S.add(blob(V(-0.03, bh - 0.022, 0.15), V(0.016, 0.014, 0.022), null, ...q.blob), LOOK.blackPlastic);
  if (q.small) S.add(tube([V(-0.03, bh, -0.16), V(0.04, bh - 0.06, -0.12), V(0.05, -0.1, -0.06), V(0.0, -0.3, -0.06), V(-0.06, axle.y + 0.07, -0.058)], 0.0025, { radial: 5 }), LOOK.blackPlastic);
  // the front caliper (left leg, behind the rotor)
  const ca = (150 * Math.PI) / 180;
  S.add(blob(V(axle.x + 0.072 * Math.cos(ca), axle.y + 0.072 * Math.sin(ca), -0.046), V(0.014, 0.026, 0.01), null, ...q.blob), LOOK.anodBlack);
  /* ---------- the wheels */
  const wheel = (P, isRear) => {
    const hgt = 0.05, w = 0.052, Rr = R - hgt;
    for (const g of tyre(R, w, hgt, { seg: q.ring + 8, side: q.near ? 8 : 4, knob: q.knobs ? { n: 72, size: [0.011, 0.006, 0.009], rows: [[0, 0, 0], [0.55, 1, 0.1], [-0.55, 1, 0.1], [0.9, 0, 0.35], [-0.9, 0, 0.35]] } : null })) P.add(g, tint(LOOK.rubber, { mudFlat: 0.8 }));
    P.add(lathe([[Rr + 0.003, 0.0125], [Rr - 0.02, 0.01], [Rr - 0.028, 0.003], [Rr - 0.028, -0.003], [Rr - 0.02, -0.01], [Rr + 0.003, -0.0125]], q.ring + 8), tint(LOOK.anodBlack, { mudFlat: 0.5 }));
    P.add(lathe([[0.008, -0.05], [0.016, -0.05], [0.026, -0.034], [0.026, -0.028], [0.014, -0.02], [0.014, 0.02], [0.026, 0.028], [0.026, 0.034], [0.016, 0.05], [0.008, 0.05]], q.near ? 18 : 8), tint(LOOK.anodBlack, { mudFlat: 0.3 }));
    // (a bicycle's spokes 2 mm across are under a pixel a few metres off: drawn a little thicker, bright)
    if (q.spokes) for (const g of q.spokes < 1 ? spokes(16, 0.024, 0.031, Rr - 0.026, 0.003, 0.0026, 2, 3) : spokes(32, 0.024, 0.031, Rr - 0.026, 0.003, 0.0017, 3, 3)) P.add(g, tint(LOOK.steel, { mudFlat: 0.2 }));
    P.add(q.near ? petalDisc(0.08, 0.045, 0.0018, 10, 12) : lathe([[0.045, -0.001], [0.08, -0.001], [0.08, 0.001], [0.045, 0.001]], 16), tint(LOOK.steel, { mudFlat: 0.3 }), M4(V(0, 0, isRear ? -0.042 : -0.045)));
    if (isRear)
      // the cassette: nine sprockets from 34 teeth to 11, outboard to the right
      for (let i = 0; i < 9; i++) {
        const r = 0.062 - i * 0.0052, z = 0.026 + i * 0.0038;
        P.add(q.near ? gear(r, Math.round(34 - i * 2.9), 0.0018, { bore: 0.016, holes: i < 4 ? 4 : 0, holeR: r * 0.16, holeAt: r * 0.62, k: 2 }) : lathe([[0.016, -0.0009], [r, -0.0009], [r, 0.0009], [0.016, 0.0009]], 12), tint(LOOK.steel, { mudFlat: 0.4 }), M4(V(0, 0, z)));
      }
  };
  wheel(WF, false);
  wheel(WR, true);
  /* ---------- the cranks (turning): the chainring on its spider, the arms, the spindle; the pedals (kept level) */
  C.add(q.near ? gear(ringR, 36, 0.0035, { bore: 0.042, holes: 0 }) : lathe([[0.05, -0.0018], [ringR, -0.0018], [ringR, 0.0018], [0.05, 0.0018]], 20), LOOK.darkAlloy, M4(V(0, 0, CZc)));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    C.add(sweep([V(0, 0, CZc + 0.006), V(0.05 * Math.cos(a), 0.05 * Math.sin(a), CZc + 0.004)], roundRect(0.01, 0.012, 0.003, 1), { smoothPath: false, up: V(0, 0, 1) }), LOOK.anodBlack);
  }
  C.add(rod(V(0, 0, -0.078), V(0, 0, 0.078), 0.012, rad, 0.012, true), LOOK.alloy);
  for (const s of [-1, 1])
    C.add(sweep([V(0, 0, s * 0.072), V(0, s * GEO.arm * 0.5, s * 0.078), V(0, s * GEO.arm, s * 0.082)], roundRect(0.024, 0.014, 0.005, 2), { up: V(0, 0, 1), scale: (t) => [1 - 0.3 * t, 1], seg: q.near ? 10 : 3 }), LOOK.anodBlack);
  // a pedal: a platform with its pins, on its spindle (its middle where the ball of the foot goes)
  PD.add(rod(V(0, 0, -0.045), V(0, 0, 0.045), 0.006, rad), LOOK.steel);
  PD.add(extrude([[0.05, 0.04], [-0.05, 0.04], [-0.05, -0.04], [0.05, -0.04]], 0.016, { bevel: 0.003, curveSeg: 4, smooth: false }).rotateX(P2), LOOK.anodBlack);
  if (q.small) for (const x of [-0.04, 0.04]) for (const z of [-0.03, 0, 0.03]) for (const y of [-1, 1]) PD.add(new THREE.CylinderGeometry(0.0018, 0.0018, 0.006, 5), LOOK.steel, M4(V(x, y * 0.0105, z)));
  /* ---------- the kickstand */
  T.add(tube([V(0, 0, 0), V(0, -0.15, 0.004), V(0, -0.29, 0.01)], 0.009, { radial: rad }), LOOK.alloy);
  T.add(new THREE.BoxGeometry(0.03, 0.008, 0.03), LOOK.rubber, M4(V(0, -0.297, 0.01)));
  // (both pedals the same parts: each its own mesh)
  const PD2 = new Parts(null, ctx.mud);
  PD2.list = PD.list.map((g) => g.clone());
  return { frame: F, steer: S, wheelF: WF, wheelR: WR, cranks: C, pedalL: PD, pedalR: PD2, stand: T };
}
