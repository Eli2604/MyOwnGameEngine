import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { segmentsOf, posePoint, stanceOf, bodyPoint } from '../sim/anatomy.js';
import { tissueOf } from '../sim/bodyLayers.js';
import { bodyKey } from '../sim/body.js';

/**
 * Seeing into people (sim/anatomy.js), through their clothes and through walls:
 *  - 'xray': the skeleton (each segment's bone, glowing white over a faint outline of the body);
 *    a broken bone (a wound that hit it) marked red where it broke;
 *  - 'echo': the vascular system and the organs, as an ultrasound shows them: arteries red, veins
 *    blue, the organs as soft shapes; a cut vessel, a bleeding wound pulsing where it went in; his
 *    muscle and fat as faint shells round each segment (sim/bodyLayers.js: how deep they are on him).
 * Off ('off'): nothing drawn. The view sets it (`View.setVision`): the walk-through (Y cycles it),
 * ?vision=xray|echo, a film camera's Vision.
 *
 * Each man's figure is built once per stance in his own frame (standing, crouched, lying: the
 * anatomy's posing) and his own body (e.body, sim/body.js: his bones' lengths and widths, the vessels
 * and organs moved with them: sim/anatomy.js segmentsOf), and moved with him; only men within `RANGE`
 * m of the camera are drawn. anatomyGroups: a body's, by segment, for the Rig's figure to wear on its bones.
 *
 * Cheap (x-ray and echo on four men fell to 8–17 fps at ~480 draw calls): a figure is one mesh per
 * see-through material (mergeByMaterial: 2 draws x-ray, 5 echo, was 34 and 67), the Rig's skinned to
 * his bones (operator/rig.js showAnatomy); further than LOD_FAR from the camera a coarser build (fewer
 * sides to the bones, vessels and organs: DETAIL).
 */
export const VISIONS = ['off', 'xray', 'echo'];
const RANGE = 45;
/** The sides of the bones' and shells' cylinders, the vessels' tubes and the organs' spheres: near, far. */
export const DETAIL = [
  { cyl: 8, tube: 5, tubeSeg: 3, sph: [14, 10], ring: [12, 8] },
  { cyl: 5, tube: 3, tubeSeg: 1.5, sph: [7, 5], ring: [7, 5] },
];
/** Beyond this (m) the world's vision draws a man with the far build. */
export const LOD_FAR = 14;
let D = DETAIL[0]; // (the build in progress's)

function cyl(a, b, r, mat) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B) || 1e-3;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, D.cyl, 1), mat);
  m.position.copy(A).lerp(B, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}

/** A vessel as a thin tube through its points (Line would be a pixel wide: too thin to read). */
function tube(pts, r, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(4, Math.round(pts.length * D.tubeSeg)), r, D.tube, false), mat);
}

/** A point at t along a segment, round its axis by ang, off it by `off` (×r), in a stance. */
function aroundAxis(seg, t, ang, off, stance, B = null) {
  const a = posePoint(seg.a, stance, B);
  const b = posePoint(seg.b, stance, B);
  const ax = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rr = off * seg.r;
  const fx = Math.sin(ang) * rr;
  const fz = Math.cos(ang) * rr;
  return stance === 'lie' ? [ax[0] + fx, ax[1] - fz, ax[2]] : [ax[0] + fx, ax[1], ax[2] + fz];
}

/** The see-through materials (shared: the world's vision and the Rig's figure). */
let MATS = null;
export function visionMats() {
  if (MATS) return MATS;
  const seeThrough = (o) => ({ transparent: true, depthTest: false, depthWrite: false, ...o });
  return (MATS = {
    bone: new THREE.MeshBasicMaterial(seeThrough({ color: 0xe8f2ff, opacity: 0.9 })),
    body: new THREE.MeshBasicMaterial(seeThrough({ color: 0x3a6ea8, opacity: 0.12 })),
    broken: new THREE.MeshBasicMaterial(seeThrough({ color: 0xff3020, opacity: 0.95 })),
    artery: new THREE.MeshBasicMaterial(seeThrough({ color: 0xff2a20, opacity: 0.95 })),
    vein: new THREE.MeshBasicMaterial(seeThrough({ color: 0x2a60ff, opacity: 0.95 })),
    organ: new THREE.MeshBasicMaterial(seeThrough({ color: 0xff8a90, opacity: 0.5 })),
    bleed: new THREE.MeshBasicMaterial(seeThrough({ color: 0xff2010, opacity: 0.9 })),
    muscle: new THREE.MeshBasicMaterial(seeThrough({ color: 0xc04a3a, opacity: 0.2 })),
    fat: new THREE.MeshBasicMaterial(seeThrough({ color: 0xf2d270, opacity: 0.15 })),
  });
}

/** One segment of a body as a mode draws it, in a stance (his own frame): its meshes. */
function segmentMeshes(seg, mode, stance, B, mats) {
  const out = [];
  const a = posePoint(seg.a, stance, B);
  const b = posePoint(seg.b, stance, B);
  if (mode === 'xray') {
    out.push(cyl(a, b, seg.r, mats.body));
    if (seg.bone.ring || seg.id === 'head') {
      // a ring of bone (the skull, the pelvis): a hollow shape
      const s = new THREE.Mesh(new THREE.SphereGeometry(seg.bone.r, ...D.ring), mats.bone);
      s.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      s.scale.set(1, seg.id === 'head' ? 1.2 : 0.7, 1);
      out.push(s);
    } else if (seg.bone.back) {
      // the spine, behind the axis (its back)
      const off = (p) => (stance === 'lie' ? [p[0], p[1] + seg.bone.back, p[2]] : [p[0], p[1], p[2] - seg.bone.back]);
      out.push(cyl(off(a), off(b), seg.bone.r, mats.bone));
    } else out.push(cyl(a, b, seg.bone.r, mats.bone));
    return out;
  }
  // his muscle (under the fat and skin) and his fat (to the skin): shells round the segment
  const T = seg.tissue ?? tissueOf(null, seg.id);
  if (mats.muscle && seg.id !== 'head') {
    out.push(cyl(a, b, Math.max(seg.bone.r, seg.r - T.fat - T.skin), mats.muscle));
    out.push(cyl(a, b, seg.r, mats.fat));
  }
  for (const v of seg.vessels ?? []) {
    const pts = [];
    for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(...aroundAxis(seg, v.t[0] + ((v.t[1] - v.t[0]) * k) / 6, v.ang, v.off, stance, B)));
    out.push(tube(pts, Math.max(0.006, v.r * 1.4), /vein/.test(v.name) ? mats.vein : mats.artery));
  }
  // the limbs' veins alongside their arteries (blue, just beside)
  for (const v of seg.vessels ?? []) {
    if (!v.tourniquet) continue;
    const pts = [];
    for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(...aroundAxis(seg, v.t[0] + ((v.t[1] - v.t[0]) * k) / 6, v.ang + 0.35, v.off, stance, B)));
    out.push(tube(pts, 0.005, mats.vein));
  }
  for (const o of seg.organs ?? []) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(o.r, ...D.sph), mats.organ);
    s.position.set(...posePoint(o.c, stance, B));
    out.push(s);
  }
  return out;
}
/** The echo's great vessels the trunk carries up and down (aorta to the iliacs, the carotids up), in a body and stance. */
function trunkVessels(stance, B, mats) {
  // (each point of the average man's moved with the trunk segment it is in)
  const at = (p) => posePoint(bodyPoint(B, p[1] >= 1.45 ? 'neck' : p[1] >= 1.12 ? 'chest' : p[1] >= 0.96 ? 'abdomen' : 'pelvis', p), stance, B);
  const line = (pts, mat) => tube(pts.map(at), 0.009, mat);
  return [
    line([[0, 1.5, 0.02], [0, 1.3, -0.04], [0, 0.95, -0.03], [0.06, 0.88, 0.02], [0.1, 0.9, 0.04]], mats.artery),
    line([[0, 0.95, -0.03], [-0.06, 0.88, 0.02], [-0.1, 0.9, 0.04]], mats.artery),
    line([[0.01, 1.45, 0.0], [0.02, 1.3, -0.02], [0.02, 0.95, -0.04]], mats.vein),
  ];
}
/**
 * A body's anatomy as a mode draws it, standing, by segment: Map id → Group (and 'trunk': the
 * echo's great vessels), each in his own frame. The Rig's figure hangs each on its bone
 * (operator/rig.js showAnatomy). B: his body (sim/body.js; none the average man's).
 */
export function anatomyGroups(mode, B = null, mats = visionMats(), lod = 0) {
  D = DETAIL[lod] ?? DETAIL[0];
  const out = new Map();
  for (const seg of segmentsOf(B)) {
    const g = new THREE.Group();
    for (const m of segmentMeshes(seg, mode, 'stand', B, mats)) g.add(m);
    out.set(seg.id, g);
  }
  if (mode === 'echo') {
    const g = new THREE.Group();
    for (const m of trunkVessels('stand', B, mats)) g.add(m);
    out.set('trunk', g);
  }
  D = DETAIL[0];
  return out;
}

/**
 * Meshes merged into one a material (their geometries in the frame `frame(m)` gives: by default each
 * mesh's own matrixWorld), only their positions kept (the materials are unlit); attrs(geo, m) may add
 * attributes to each piece first (the Rig's skin indices). → [{ material, geometry }], each
 * geometry's userData.parts how many meshes went into it.
 */
export function mergeByMaterial(meshes, frame = (m) => m.matrixWorld, attrs = null) {
  const by = new Map();
  for (const m of meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', m.geometry.attributes.position.clone());
    if (m.geometry.index) g.setIndex(m.geometry.index.clone());
    else g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(frame(m));
    attrs?.(g, m);
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(g);
    m.geometry.dispose();
  }
  return [...by].map(([material, gs]) => {
    const geometry = mergeGeometries(gs);
    geometry.userData.parts = gs.length;
    for (const g of gs) g.dispose();
    return { material, geometry };
  });
}

export class AnatomyVision {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.name = 'anatomyVision';
    this.group.renderOrder = 10;
    root.add(this.group);
    this.mode = 'off';
    this.items = new Map();
    this.world = null;
    this.time = 0;
    this.mats = visionMats();
    this.cache = {}; // per mode, stance and body: the figure's group (cloned per man)
  }

  setWorld(world) {
    for (const it of this.items.values()) this.group.remove(it.obj);
    this.items.clear();
    this.world = world;
  }

  setMode(mode) {
    this.mode = VISIONS.includes(mode) ? mode : 'off';
    this.group.visible = this.mode !== 'off';
    for (const it of this.items.values()) this.group.remove(it.obj);
    this.items.clear();
    return this.mode;
  }

  /**
   * The figure of a mode in a stance (his own frame) for a body (sim/body.js; none the average man's)
   * at a detail (0 near, 1 far: DETAIL), built once and shared: one mesh a material.
   */
  figure(mode, stance, B = null, lod = 0) {
    const key = mode + ':' + stance + ':' + bodyKey(B) + ':' + lod;
    if (this.cache[key]) return this.cache[key];
    D = DETAIL[lod] ?? DETAIL[0];
    const parts = [];
    for (const seg of segmentsOf(B)) parts.push(...segmentMeshes(seg, mode, stance, B, this.mats));
    if (mode === 'echo') parts.push(...trunkVessels(stance, B, this.mats));
    D = DETAIL[0];
    for (const m of parts) m.updateMatrix();
    const g = new THREE.Group();
    for (const { material, geometry } of mergeByMaterial(parts, (m) => m.matrix)) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.parts = geometry.userData.parts;
      g.add(mesh);
    }
    return (this.cache[key] = g);
  }

  /** Every frame: the men near the camera, in this mode. `cam`: the camera's position [x, y, z] (the world's frame). */
  update(dt, cam) {
    this.time += dt;
    if (this.mode === 'off' || !this.world) return;
    const live = new Set();
    for (const e of this.world.enemies ?? []) {
      if (!e.p) continue;
      if (cam && Math.hypot(e.p[0] - cam[0], e.p[2] - cam[2]) > RANGE) continue;
      live.add(e);
      const stance = stanceOf(e);
      // (the far build beyond LOD_FAR, a little either way before it changes: no flicker)
      const dist = cam ? Math.hypot(e.p[0] - cam[0], e.p[1] - cam[1], e.p[2] - cam[2]) : 0;
      let it = this.items.get(e);
      const lod = it ? (dist > LOD_FAR * (it.lod ? 0.9 : 1.1) ? 1 : 0) : dist > LOD_FAR ? 1 : 0;
      if (!it || it.stance !== stance || it.body !== (e.body ?? null) || it.lod !== lod) {
        if (it) this.group.remove(it.obj);
        const obj = new THREE.Group();
        obj.add(this.figure(this.mode, stance, e.body, lod).clone());
        it = { obj, stance, lod, body: e.body ?? null, marks: new THREE.Group(), nMarks: -1 };
        obj.add(it.marks);
        this.group.add(obj);
        this.items.set(e, it);
      }
      it.obj.position.set(e.p[0], e.p[1], e.p[2]);
      it.obj.rotation.y = e.yaw ?? 0;
      // his wounds (sim/wounds.js anatomy records): a break, a bleed, where it went in
      const W = e.woundList ?? [];
      if (W.length !== it.nMarks) {
        it.marks.clear();
        for (const r of W) {
          const show = this.mode === 'xray' ? r.bone : r.bleed > 0 || r.type !== 'blunt';
          if (!show) continue;
          const m = new THREE.Mesh(new THREE.SphereGeometry(this.mode === 'xray' ? 0.025 : 0.02 + Math.min(0.03, r.bleed * 0.01), 10, 8), this.mode === 'xray' ? this.mats.broken : this.mats.bleed);
          m.position.set(...r.at); // (where it went in, in his frame as he was when hit)
          it.marks.add(m);
        }
        it.nMarks = W.length;
      }
      // a bleed pulses with his heart
      if (this.mode === 'echo' && it.marks.children.length) {
        const s = 1 + 0.35 * Math.max(0, Math.sin(this.time * 7.5));
        for (const m of it.marks.children) m.scale.setScalar(s);
      }
    }
    for (const [e, it] of this.items)
      if (!live.has(e)) {
        this.group.remove(it.obj);
        this.items.delete(e);
      }
  }
}
