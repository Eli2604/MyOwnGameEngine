import * as THREE from 'three';
import { BIKES, BIKE_GEO, GRIP_IN } from '../sim/bikeDynamics.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bikeMaterial } from './bikeKit.js';
import { rigOf, compileJoints, jointsPose } from './rigFiles.js';
import { drawsFrom, objectFile } from '../render/objectFiles.js';

/**
 * A motorcycle's or a bicycle's mesh (PLAN3 AE; sim/bikeDynamics.js, library/models/motorcycle.json), drawn from its 📦
 * object (FEAT-200, PLAN3 GX: vehicles/two-wheel/motorcycle, vehicles/two-wheel/bicycle; its rig file public/examples/rigs/motorcycle.rig.json),
 * its moving groups on the rider's points (sim/bikeDynamics.js BIKE_GEO: the saddle's top, the steering head and its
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
 * Drawn cheaply (rig/bikeKit.js bikeMaterial): each moving group (the frame, the steering, each wheel,
 * the cranks, each pedal, the side stand) is a piece of its file, drawn as one merged geometry, its
 * regions' looks (the file keeps each part's: painted plastic, brushed and anodised alloy, chrome,
 * rubber, the lamp's glass, how much mud it takes; look.bike) laid into its vertices, one material
 * shared by every bike: 5 draw calls a motorcycle, 8 a bicycle. Two builds, near and far (the far one
 * coarse: no spokes, tread blocks, chain links or small parts, fewer sides: the file's second level),
 * switched by the camera's distance as it is drawn (BIKE_LOD); their fineness and the clear coat by
 * the tier (render/quality.js carBody: detail 0 the far build only, 1 medium and low (the near build
 * the file's first level), 2 high and ultra (its full mesh)).
 *
 * The car's frame: x forward, y up, z right; its origin on the ground halfway between the wheels.
 *   m.body: pivoted at the rear wheel's contact (render/cars.js pitches it there: a wheelie)
 *   m.animate(c): the bars and the front wheel steered, the wheels and the cranks turning, the side
 *   stand down when it stands on it
 *   m.points: { grips: [L, R], seat, pegs, pillionPegs, pedals } (Object3Ds where the rider goes)
 *   m.setLod(near), m.lodNear, m.lod: { near, far } (meshes), m.stats: { near, far } (triangles: the file's welded vertices say little of its cost)
 */
/** (the bikes' rig file: public/examples/rigs/motorcycle.rig.json: its joints, its LOD, its looks, its objects) */
const RIG = rigOf('motorcycle');
/** m: within this of the camera the near build is drawn, by detail (0..2). */
export const BIKE_LOD = RIG.lod;
/** The objects the bikes are drawn from, by kind. */
export const BIKE_OBJECTS = RIG.objects;
drawsFrom(...Object.values(BIKE_OBJECTS));

/**
 * The file's levels a build is drawn from: the near build at detail 2 its full mesh, at detail 1 its first level; the
 * far build (and the only one at detail 0) its second.
 */
const levelOf = (detail, near) => (!near || detail === 0 ? 2 : detail >= 2 ? 0 : 1);
/** The pieces of the file and the moving groups they are drawn in. */
const PIECES = { Frame: 'frame', Steering: 'steer', 'Front wheel': 'wheelF', 'Rear wheel': 'wheelR', Stand: 'stand', Cranks: 'cranks', 'Pedal L': 'pedalL', 'Pedal R': 'pedalR' };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const geoCache = new Map();
/**
 * A piece's merged geometry at a level, in its moving group's frame (toNode: the bike's frame to the group's, at
 * rest): its regions' looks laid into its vertices (colour, aPbr: roughness, metalness, mud, clear coat; aEmit), the
 * painted ones in the bike's colour, the mud by its height on the bike. Cached (by kind, level, piece, paint, mud).
 */
function pieceGeometry(F, lv, piece, toNode, paint, mud, key) {
  if (geoCache.has(key)) return geoCache.get(key);
  const P = new THREE.Color(paint);
  const list = [];
  for (const r of F.levels[lv].regions) {
    if (F.pieceOf.get(r.name) !== piece) continue;
    const L = r.look?.bike ?? { rough: 0.5, metal: 0, mud: 0, clear: 0, emit: 0 };
    const g = new THREE.BufferGeometry();
    const pos = r.geometry.attributes.position, n = pos.count;
    g.setAttribute('position', pos.clone());
    g.setAttribute('normal', r.geometry.attributes.normal.clone());
    g.setIndex(r.geometry.index.clone());
    const src = r.geometry.attributes.color;
    const col = new Float32Array(n * 3), pbr = new Float32Array(n * 4), em = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (L.tint) (col[i * 3] = P.r), (col[i * 3 + 1] = P.g), (col[i * 3 + 2] = P.b);
      else if (src) (col[i * 3] = src.getX(i)), (col[i * 3 + 1] = src.getY(i)), (col[i * 3 + 2] = src.getZ(i));
      else col.fill(1, i * 3, i * 3 + 3);
      // (the mud: the part's own share, more the lower it is on the bike, none above 0.85 m)
      const low = L.mudFlat ?? Math.min(1, Math.max(0, (0.85 - pos.getY(i)) / 0.6));
      pbr[i * 4] = L.rough;
      pbr[i * 4 + 1] = L.metal;
      pbr[i * 4 + 2] = Math.min(1, (L.mud ?? 0) * low * mud);
      pbr[i * 4 + 3] = L.clear ?? 0;
      em[i] = L.emit ?? 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 4));
    g.setAttribute('aEmit', new THREE.BufferAttribute(em, 1));
    list.push(g);
  }
  const out = list.length ? mergeGeometries(list, false) : null;
  for (const g of list) g.dispose();
  if (out) {
    out.applyMatrix4(toNode);
    out.computeBoundingSphere();
    out.computeBoundingBox();
  }
  geoCache.set(key, out);
  return out;
}

/** A bike (p.kind 'motorcycle' or 'bicycle', p.detail, p.bodyColor, p.mud). null: its file not read yet (render/objectFiles.js). */
export function buildMotorcycleMesh(p = {}) {
  const kind = p.kind === 'bicycle' ? 'bicycle' : 'motorcycle';
  const B = BIKES[kind];
  const GEO = BIKE_GEO[kind];
  const half = B.wb / 2, R = B.wheelR;
  const detail = Math.max(0, Math.min(2, Math.round(p.detail ?? 1)));
  const F = objectFile(BIKE_OBJECTS[kind]);
  if (!F) return null;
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
  // the builds: near and far (detail 0: the far one only), each moving group's pieces from the file's level
  const paint = p.bodyColor ?? B.color, mud = p.mud ?? (kind === 'bicycle' ? 0.45 : 0.8);
  const nodes = { frame, steer, wheelF: front.spin, wheelR: rear.spin, stand, cranks, pedalL: pedals[0], pedalR: pedals[1] };
  const joints = compileJoints(RIG.joints, { steer, rearWheel: rear.spin, frontWheel: front.spin, cranks, pedalL: pedals[0], pedalR: pedals[1] });
  group.updateMatrixWorld(true);
  const toGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const lod = { near: [], far: [] };
  const stats = { near: 0, far: 0 };
  for (const level of detail === 0 ? ['far'] : ['near', 'far']) {
    const lv = Math.min(F.levels.length - 1, levelOf(detail, level === 'near'));
    for (const [piece, k] of Object.entries(PIECES)) {
      const node = nodes[k];
      if (!node) continue;
      const toNode = new THREE.Matrix4().multiplyMatrices(toGroup, node.matrixWorld).invert();
      const geo = pieceGeometry(F, lv, piece, toNode, paint, mud, `${kind}:${lv}:${piece}:${paint}:${mud}`);
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mat);
      m.name = `${kind}-${k}-${level}`;
      m.castShadow = m.receiveShadow = true;
      node.add(m);
      lod[level].push(m);
      stats[level] += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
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
      // (its geometry the file's, shared by the bikes of its kind, colour and mud: geoCache)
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
