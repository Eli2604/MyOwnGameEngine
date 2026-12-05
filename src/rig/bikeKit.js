import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchShader } from '../render/shaderPatch.js';
import { matUnique } from '../render/materials.js';

/**
 * The parts a two-wheeler is built of (rig/motorcycleMesh.js) and the one material they are drawn
 * with. Every moving group of a bike (its frame, the steering, each wheel, a bicycle's cranks) is
 * ONE merged geometry and so one draw call: what differs between its parts (painted plastic,
 * brushed and anodised alloy, chrome, rubber, the lamp's glass, the mud on the lower parts) is in
 * its vertices, not in separate materials.
 *
 *   new Parts(toBike?)          a group's parts; toBike: its frame to the bike's (for the mud's height)
 *     .add(geo, look, M?)       a part (M: a Matrix4 placing it); look: LOOK.* or { color, rough, metal, mud, clear, emit }
 *     .build()                  the merged BufferGeometry (position, normal, color, aPbr, aEmit)
 *   bikeMaterial(detail)        the shared material: MeshStandardMaterial (detail < 2) or, on high and
 *                               ultra, MeshPhysicalMaterial with a clear coat on the paint; per vertex:
 *                               colour, roughness, metalness, mud, clear coat, emission
 *   tube, rod, weld, lathe, sweep, extrude, blob, coil, gear, petalDisc, tyre, spokes, chainAlong
 *                               the shapes (in metres; see each)
 *
 * The mud: aPbr.z is how much a part takes (tyres all of it, the frame's lower parts more than its
 * upper); the shader lays it as splashes from a noise of the part's own position (so it sticks to
 * a turning wheel), clumped and darker where thick, matte (no metal, no clear coat under it).
 */

/* ---------------------------------------------------------------- the looks */
const c = (hex) => new THREE.Color(hex);
export const LOOK = {
  paint: (hex) => ({ color: c(hex), rough: 0.32, metal: 0.0, mud: 0.5, clear: 1 }),
  plastic: (hex = '#ecebe6') => ({ color: c(hex), rough: 0.42, metal: 0, mud: 0.6, clear: 0.2 }),
  blackPlastic: { color: c('#141517'), rough: 0.55, metal: 0, mud: 0.6, clear: 0 },
  rubber: { color: c('#0e0e0f'), rough: 0.88, metal: 0, mud: 1, clear: 0 },
  grip: { color: c('#161618'), rough: 0.8, metal: 0, mud: 0.1, clear: 0 },
  seat: { color: c('#1c1d20'), rough: 0.78, metal: 0, mud: 0.15, clear: 0 },
  alloy: { color: c('#a9adb3'), rough: 0.34, metal: 1, mud: 0.6, clear: 0 },
  castAlloy: { color: c('#8e9196'), rough: 0.5, metal: 0.9, mud: 0.8, clear: 0 },
  darkAlloy: { color: c('#3a3c40'), rough: 0.42, metal: 0.9, mud: 0.6, clear: 0 },
  anodBlack: { color: c('#1d1e21'), rough: 0.3, metal: 0.85, mud: 0.6, clear: 0 },
  anodGold: { color: c('#c9a04c'), rough: 0.26, metal: 1, mud: 0.4, clear: 0 },
  anodOrange: { color: c('#d4631c'), rough: 0.3, metal: 0.9, mud: 0.6, clear: 0 },
  anodBlue: { color: c('#2a5db0'), rough: 0.3, metal: 0.9, mud: 0.5, clear: 0 },
  chrome: { color: c('#e3e5e8'), rough: 0.07, metal: 1, mud: 0.3, clear: 0 },
  steel: { color: c('#8a8d91'), rough: 0.38, metal: 1, mud: 0.7, clear: 0 },
  chain: { color: c('#4a4a4c'), rough: 0.5, metal: 1, mud: 0.9, clear: 0 },
  frame: (hex = '#2a2c30') => ({ color: c(hex), rough: 0.4, metal: 0.35, mud: 0.7, clear: 0.6 }),
  spring: (hex = '#e2a516') => ({ color: c(hex), rough: 0.3, metal: 0.4, mud: 0.5, clear: 0.8 }),
  mirror: { color: c('#d8dde2'), rough: 0.03, metal: 1, mud: 0, clear: 0 },
  lens: { color: c('#fff3d6'), rough: 0.05, metal: 0, mud: 0, clear: 1, emit: 2.2 },
  tail: { color: c('#c4140f'), rough: 0.1, metal: 0, mud: 0.1, clear: 1, emit: 1.4 },
  ceramic: { color: c('#e8e4da'), rough: 0.3, metal: 0, mud: 0, clear: 0 },
  digit: { color: c('#0c0c0d'), rough: 0.5, metal: 0, mud: 0.3, clear: 0.2 },
};
/** A look with some of it changed. */
export const tint = (look, o) => ({ ...look, ...o });

/* ---------------------------------------------------------------- the merged group */
const _v = new THREE.Vector3(), _n = new THREE.Matrix3();
export class Parts {
  constructor(toBike = null, mud = 0.6) {
    this.list = [];
    this.toBike = toBike;
    this.mud = mud;
  }
  /** A part: its geometry (consumed), its look, a matrix placing it in the group (none: as it is). */
  add(geo, look, M = null) {
    if (!geo) return this;
    // (all indexed, so the merge is: a lathe's or a sphere's shared vertices kept shared)
    const g = geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.index) {
      const n = g.attributes.position.count;
      const ix = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
      for (let i = 0; i < n; i++) ix[i] = i;
      g.setIndex(new THREE.BufferAttribute(ix, 1));
    }
    if (M) g.applyMatrix4(M);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3), pbr = new Float32Array(n * 4), em = new Float32Array(n);
    const P = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const cl = look.colorAt ? look.colorAt(_v.fromBufferAttribute(P, i)) : look.color;
      col[i * 3] = cl.r;
      col[i * 3 + 1] = cl.g;
      col[i * 3 + 2] = cl.b;
      // (the mud: the part's own share, more the lower it is on the bike, none above 0.85 m)
      let y = 0.3;
      if (look.mudFlat == null) {
        _v.fromBufferAttribute(P, i);
        if (this.toBike) _v.applyMatrix4(this.toBike);
        y = _v.y;
      }
      const low = look.mudFlat ?? Math.min(1, Math.max(0, (0.85 - y) / 0.6));
      pbr[i * 4] = look.rough;
      pbr[i * 4 + 1] = look.metal;
      pbr[i * 4 + 2] = Math.min(1, (look.mud ?? 0) * low * this.mud);
      pbr[i * 4 + 3] = look.clear ?? 0;
      em[i] = look.emit ?? 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 4));
    g.setAttribute('aEmit', new THREE.BufferAttribute(em, 1));
    this.list.push(g);
    return this;
  }
  build() {
    if (!this.list.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.list, false);
    for (const x of this.list) x.dispose();
    this.list = [];
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/* ---------------------------------------------------------------- the material */
const MATS = new Map();
const NOISE = /* glsl */ `
varying vec4 vPbr; varying float vEmit; varying vec3 vObj;
float bkH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bkN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bkH(i), bkH(i + vec3(1,0,0)), f.x), mix(bkH(i + vec3(0,1,0)), bkH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bkH(i + vec3(0,0,1)), bkH(i + vec3(1,0,1)), f.x), mix(bkH(i + vec3(0,1,1)), bkH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/**
 * The bikes' material for a detail level (0..2): shared by every bike (the paint is in the
 * vertices), so it is one shader program whatever the number of bikes.
 */
export function bikeMaterial(detail = 1) {
  const key = detail >= 2 ? 'physical' : 'standard';
  if (MATS.has(key)) return MATS.get(key);
  const m = key === 'physical'
    ? matUnique('carPaint', { vertexColors: true, color: 0xffffff, rough: 1, metal: 1, clearcoatRoughness: 0.08 })
    : matUnique('paint', { vertexColors: true, color: 0xffffff, rough: 1, metal: 1 });
  m.name = 'bike-' + key;
  m.customProgramCacheKey = () => 'bikeKit-' + key;
  patchShader(m, 'bikeKit:137', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPbr; attribute float aEmit; varying vec4 vPbr; varying float vEmit; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr; vEmit = aEmit; vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // the mud: splashes from a noise of the part's own position, thicker (darker, clumped) where the part takes more
  float bkN1 = bkN(vObj * 7.0) * 0.55 + bkN(vObj * 23.0) * 0.3 + bkN(vObj * 71.0) * 0.15;
  float bkAmt = vPbr.z;
  float bkMud = smoothstep(1.02 - bkAmt, 1.18 - bkAmt, bkN1 + 0.25 * bkAmt);
  float bkDust = bkAmt * 0.45 * (1.0 - bkMud);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.25, 0.19), bkDust * 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.082, 0.058) * (0.75 + 0.5 * bkN(vObj * 140.0)), bkMud);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPbr.x;
  // (brushed alloy: fine streaks in the roughness; the mud matte)
  roughnessFactor += (bkN(vObj * vec3(600.0, 6.0, 6.0)) - 0.5) * 0.14 * vPbr.y;
  roughnessFactor = mix(roughnessFactor, 0.97, max(bkMud, bkDust * 0.6));`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y * (1.0 - bkMud);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEmit;');
    if (key === 'physical')
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
    material.clearcoat *= vPbr.w * (1.0 - bkMud) * (1.0 - bkDust);
  #endif`);
  });
  MATS.set(key, m);
  return m;
}

/* ---------------------------------------------------------------- shapes */
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
/** The matrix that puts y onto the direction a→b with its middle at the middle. */
function alongY(a, b) {
  const d = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1));
}
/** A straight rod a→b (radius r, or r→r1 tapered). */
export function rod(a, b, r, radial = 8, r1 = r, caps = false) {
  const g = new THREE.CylinderGeometry(r1, r, a.distanceTo(b), radial, 1, !caps);
  g.applyMatrix4(alongY(a, b));
  return g;
}
/**
 * A bent tube through points (a Catmull-Rom curve), radius r (tapered to r1 at the far end),
 * radial sides, seg segments along (default by length); ends left open (welded or capped).
 */
export function tube(pts, r, { radial = 8, seg = null, r1 = r, closed = false, tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', tension);
  const n = seg ?? Math.max(2, Math.round(curve.getLength() / 0.03));
  const g = new THREE.TubeGeometry(curve, n, r, radial, closed);
  if (r1 !== r) {
    const P = g.attributes.position;
    for (let i = 0; i <= n; i++) {
      const c0 = curve.getPointAt(i / n), k = (r + (r1 - r) * (i / n)) / r;
      for (let j = 0; j <= radial; j++) {
        const id = i * (radial + 1) + j;
        _v.fromBufferAttribute(P, id).sub(c0).multiplyScalar(k).add(c0);
        P.setXYZ(id, _v.x, _v.y, _v.z);
      }
    }
    g.computeVertexNormals();
  }
  return g;
}
/** A weld bead round a tube of radius r at p, the tube along dir: a rippled ring. */
export function weld(p, dir, r, radial = 14) {
  const g = new THREE.TorusGeometry(r * 1.04, r * 0.22, 4, radial);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    _v.fromBufferAttribute(P, i);
    const a = Math.atan2(_v.y, _v.x);
    const k = 1 + 0.05 * Math.sin(a * 9) + 0.03 * Math.sin(a * 23 + 1);
    P.setXYZ(i, _v.x * k, _v.y * k, _v.z);
  }
  g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize()), V(1, 1, 1)));
  return g;
}
/** A solid of revolution about z (profile [[radius, z], ...]), centred at c. */
export function lathe(profile, seg = 24, c = V(), phase = 0) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg, phase);
  g.rotateX(Math.PI / 2);
  g.translate(c.x, c.y, c.z);
  return g;
}
/** A solid of revolution about y (profile [[radius, y], ...]), centred at c. */
export function latheY(profile, seg = 24, c = V()) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg);
  g.translate(c.x, c.y, c.z);
  return g;
}
/** An ellipse profile (half-widths a across, b up; k points) for sweep. */
export function ellipse(a, b, k = 12) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const t = (i / k) * Math.PI * 2;
    out.push([a * Math.cos(t), b * Math.sin(t)]);
  }
  return out;
}
/**
 * A profile swept along a path: path points, a closed 2D profile [[x, y], ...] (x across: along
 * B = T×N, y along N: the up hint made square to the path), scale(t) for a taper. Smooth normals.
 */
export function sweep(path, profile, { up = V(0, 1, 0), scale = null, seg = null, smoothPath = true } = {}) {
  const curve = smoothPath ? new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.5) : null;
  const n = seg ?? (curve ? Math.max(4, Math.round(curve.getLength() / 0.025)) : path.length - 1);
  const m = profile.length;
  const pos = [], idx = [];
  const T = V(), N = V(), B = V(), p = V();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (curve) {
      curve.getPointAt(t, p);
      curve.getTangentAt(t, T);
    } else {
      p.copy(path[i]);
      T.copy(path[Math.min(i + 1, n)]).sub(path[Math.max(i - 1, 0)]).normalize();
    }
    const u = typeof up === 'function' ? up(t, p) : up;
    N.copy(u).addScaledVector(T, -u.dot(T)).normalize();
    B.crossVectors(T, N).normalize();
    const s = scale ? scale(t) : 1;
    const sx = Array.isArray(s) ? s[0] : s, sy = Array.isArray(s) ? s[1] : s;
    for (const [x, y] of profile) pos.push(p.x + B.x * x * sx + N.x * y * sy, p.y + B.y * x * sx + N.y * y * sy, p.z + B.z * x * sx + N.z * y * sy);
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j, b = i * m + ((j + 1) % m), c2 = a + m, d = b + m;
      idx.push(a, c2, b, b, c2, d);
    }
  // the ends closed (fans from their middles)
  for (const [ring, flip] of [[0, true], [n, false]]) {
    const ctr = V();
    for (let j = 0; j < m; j++) ctr.add(V(pos[(ring * m + j) * 3], pos[(ring * m + j) * 3 + 1], pos[(ring * m + j) * 3 + 2]));
    ctr.multiplyScalar(1 / m);
    const ci = pos.length / 3;
    pos.push(ctr.x, ctr.y, ctr.z);
    for (let j = 0; j < m; j++) {
      const a = ring * m + j, b = ring * m + ((j + 1) % m);
      if (flip) idx.push(ci, a, b);
      else idx.push(ci, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** A rounded rectangle profile (w × h, corner radius r, k points a corner) for sweep. */
export function roundRect(w, h, r = Math.min(w, h) * 0.3, k = 3) {
  const out = [];
  const cs = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]];
  for (const [cx, cy, q] of cs)
    for (let i = 0; i <= k; i++) {
      const a = (q + i / k) * (Math.PI / 2);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  return out;
}
/** A shallow channel profile (a mudguard's: width w, depth d, thickness t) for sweep. */
export function channel(w, d, t, k = 8) {
  const top = [], bot = [];
  for (let i = 0; i <= k; i++) {
    const x = -w / 2 + (w * i) / k, u = (2 * i) / k - 1;
    top.push([x, -d * u * u]);
    bot.unshift([x * 0.985, -d * u * u - t]);
  }
  // (anticlockwise: its faces outwards in sweep)
  return [...top, ...bot].reverse();
}
/**
 * A lathe profile mirrored to the other side (z → −z), its order turned so its faces still face out.
 * (The lathes' rule: walking along a profile, the outside is on the right: going up the axis, out.)
 */
export const mirrorZ = (prof) => prof.map(([r, z]) => [r, -z]).reverse();
/** A flat shape (points [[x, y], ...], smoothed through) extruded depth along z, centred on z = 0; bevelled. */
export function extrude(pts, depth, { bevel = 0.004, bevelSeg = 2, curveSeg = 6, smooth = true, holes = [] } = {}) {
  const s = new THREE.Shape();
  // (from its first point: a Shape's spline starts where the pen is, the origin if it was never moved)
  if (smooth) s.moveTo(pts[0][0], pts[0][1]).splineThru([...pts.slice(1).map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(pts[0][0], pts[0][1])]);
  else {
    s.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
    s.closePath();
  }
  for (const h of holes) s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevelSeg, curveSegments: curveSeg });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return g;
}
/** A circle path (for holes). */
export function circlePath(x, y, r, ccw = true) {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, Math.PI * 2, !ccw);
  return p;
}
/**
 * A sphere at c with radii rad, its points moved by fn(u: the unit-sphere point, p: the point,
 * out) before placing (a tank's lines, a saddle's, a lamp's).
 */
export function blob(c, rad, fn = null, ws = 20, hs = 14) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const P = g.attributes.position, u = V(), p = V();
  for (let i = 0; i < P.count; i++) {
    u.fromBufferAttribute(P, i);
    p.set(u.x * rad.x, u.y * rad.y, u.z * rad.z);
    if (fn) fn(u, p);
    P.setXYZ(i, p.x + c.x, p.y + c.y, p.z + c.z);
  }
  g.computeVertexNormals();
  return g;
}
/** A coil spring from a to b: rC its coil's radius, wire its wire's, turns. */
export function coil(a, b, rC, wire, turns, radial = 6) {
  const d = b.clone().sub(a), L = d.length();
  class Helix extends THREE.Curve {
    getPoint(t, out = V()) {
      const ang = t * turns * Math.PI * 2;
      return out.set(rC * Math.cos(ang), t * L, rC * Math.sin(ang));
    }
  }
  const g = new THREE.TubeGeometry(new Helix(), Math.round(turns * 18), wire, radial, false);
  g.applyMatrix4(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), V(1, 1, 1)));
  return g;
}
/** A gear's outline (teeth round a pitch radius r, tooth height h) for extrude; holes optional. */
export function gearPoints(r, teeth, h, k = 4) {
  const pts = [];
  for (let i = 0; i < teeth; i++)
    for (let j = 0; j < k; j++) {
      const t = (i + j / k) / teeth, a = t * Math.PI * 2;
      const ph = j / k;
      // (a rounded tooth: up for the middle half of each pitch)
      const lift = ph < 0.15 || ph > 0.85 ? 0 : ph < 0.35 ? (ph - 0.15) / 0.2 : ph > 0.65 ? (0.85 - ph) / 0.2 : 1;
      const rr = r - h * 0.5 + h * lift;
      pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }
  return pts;
}
/** A sprocket / chainring: teeth round r, thickness t, an inner bore, lightening holes; in the xy plane. */
export function gear(r, teeth, t, { bore = r * 0.35, holes = 5, holeR = r * 0.14, holeAt = r * 0.62, k = 3 } = {}) {
  const H = [circlePath(0, 0, bore, false)];
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2 + 0.3;
    H.push(circlePath(holeAt * Math.cos(a), holeAt * Math.sin(a), holeR, false));
  }
  return extrude(gearPoints(r, teeth, Math.min(0.009, r * 0.12), k), t, { bevel: 0, smooth: false, holes: H, curveSeg: 8 });
}
/** A wave (petal) brake disc: outer radius r, inner rIn, n petals, drilled; thickness t, in the xy plane. */
export function petalDisc(r, rIn, t, n = 12, drill = 18) {
  const pts = [];
  const N = n * 8;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = r - 0.006 * (0.5 - 0.5 * Math.cos(a * n));
    pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
  }
  const H = [circlePath(0, 0, rIn, false)];
  for (let i = 0; i < drill; i++) {
    const a = (i / drill) * Math.PI * 2;
    const rr = rIn + (r - rIn) * (i % 2 ? 0.45 : 0.68);
    H.push(circlePath(rr * Math.cos(a), rr * Math.sin(a), 0.0042, false));
  }
  return extrude(pts, t, { bevel: 0, smooth: false, holes: H, curveSeg: 6 });
}
/**
 * A tyre about z: outer radius R, tread width w, section height h; knobs (a knobbly's blocks in
 * rows, or a bicycle's fine tread) when knob is given: { n: blocks round, size: [along, out, across] }.
 */
export function tyre(R, w, h, { seg = 40, knob = null, side = 10 } = {}) {
  const rim = R - h;
  const prof = [];
  for (let i = 0; i <= side; i++) {
    const t = i / side, a = -Math.PI / 2 + t * Math.PI;
    // (the section: round, flatter over the crown, pinched at the beads)
    const bulge = Math.cos(a);
    const r = rim + 0.01 * h + (h * (knob ? 0.86 : 0.98) - 0.01 * h) * Math.pow(Math.max(0, bulge), 0.55);
    const z = (w / 2) * Math.sin(a) * (0.82 + 0.18 * bulge);
    prof.push([r, z]);
  }
  const parts = [lathe(prof, seg)];
  if (knob) {
    const [la, lo, lc] = knob.size;
    const crown = rim + h * 0.86;
    const box = new THREE.BoxGeometry(la, lo, lc);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
    // rows across the tread: [across (× half the width), on the even or the odd blocks, tilt out]
    const rows = knob.rows ?? [[0, 0, 0], [0.6, 1, 0.15], [-0.6, 1, 0.15], [0.95, 0, 0.4], [-0.95, 0, 0.4]];
    for (let i = 0; i < knob.n; i++)
      for (const [zf, odd, tilt] of rows) {
        if (i % 2 !== odd) continue;
        const a = (i / knob.n) * Math.PI * 2;
        const z = ((zf * w) / 2) * 0.86;
        const rr = crown - Math.abs(zf) * h * 0.2;
        q.setFromEuler(new THREE.Euler(-tilt * Math.sign(zf), 0, a - Math.PI / 2, 'ZYX'));
        m.compose(V(rr * Math.cos(a), rr * Math.sin(a), z), q, s);
        parts.push(box.clone().applyMatrix4(m));
      }
    box.dispose();
  }
  return parts;
}
/**
 * Spokes about z: n from the hub's flanges (radius hubR at z ±flange) to the rim (rimR, z ±rimZ),
 * crossed (each leaves its flange tangentially: cross × the angle between holes).
 */
export function spokes(n, hubR, flange, rimR, rimZ, r = 0.0021, cross = 2, radial = 4) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const a = (i / n) * Math.PI * 2;
    const dir = (Math.floor(i / 2) % 2 ? 1 : -1) * cross * ((Math.PI * 2) / n) * 1.6;
    const h = V(hubR * Math.cos(a + dir), hubR * Math.sin(a + dir), side * flange);
    const e = V(rimR * Math.cos(a), rimR * Math.sin(a), side * rimZ);
    out.push(rod(h, e, r, radial));
  }
  return out;
}
/**
 * A chain round two sprockets in the xy plane at z (centres c0, c1, radii r0, r1): the plates of its
 * links along the loop (pitch p), or (links false) a flat band.
 */
export function chainAlong(c0, r0, c1, r1, z, { pitch = 0.0159, links = true, w = 0.008, h = 0.011 } = {}) {
  // the loop: the top run, round the far sprocket, the bottom run, round the near one
  const d = c1.clone().sub(c0), L = d.length();
  const ang = Math.atan2(d.y, d.x);
  // (the outer tangents touch both circles where their common normal n has d·n = r0 − r1)
  const off = Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / L)));
  const up = ang + off, down = ang - off;
  const pts = [];
  const arc = (c, r, a0, a1, k) => {
    for (let i = 0; i <= k; i++) {
      const a = a0 + ((a1 - a0) * i) / k;
      pts.push(V(c.x + r * Math.cos(a), c.y + r * Math.sin(a), z));
    }
  };
  // round the far one over its back, the bottom run, round the near one, the top run back to the start
  arc(c1, r1, up, down, 16);
  arc(c0, r0, down, up - Math.PI * 2, 10);
  pts.push(pts[0].clone());
  return linksAlong(pts, { pitch, links, w, h });
}
/** A chain along a closed loop of points (in a plane of constant z): its links' plates and rollers, or a band. */
export function linksAlong(pts, { pitch = 0.0159, links = true, w = 0.008, h = 0.011 } = {}) {
  const out = [];
  if (!links) {
    out.push(sweep(pts, roundRect(w, h, 0.002, 1), { up: V(0, 0, 1), smoothPath: false }));
    return out;
  }
  // the plates, one a pitch along the loop
  let acc = 0, k = 0;
  const box = new THREE.BoxGeometry(pitch * 1.25, h, 0.0022);
  const roller = new THREE.CylinderGeometry(0.0028, 0.0028, w, 5).rotateX(Math.PI / 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const seg = a.distanceTo(b);
    while (acc <= seg) {
      const t = acc / seg;
      const p = a.clone().lerp(b, t);
      const dir = Math.atan2(b.y - a.y, b.x - a.x);
      q.setFromAxisAngle(V(0, 0, 1), dir);
      for (const sz of [-1, 1]) {
        m.compose(V(p.x, p.y, p.z + sz * (w / 2 + (k % 2 ? 0.0024 : 0))), q, s);
        out.push(box.clone().applyMatrix4(m));
      }
      m.compose(p, q, s);
      out.push(roller.clone().applyMatrix4(m));
      acc += pitch;
      k++;
    }
    acc -= seg;
  }
  box.dispose();
  roller.dispose();
  return out;
}
/** A seven-segment digit (0-9) of bars (width w, height h, stroke t, depth d) at (x, y) in the xy plane, facing +z. */
export function digit(ch, x, y, w, h, t, d = 0.002) {
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }[ch] ?? '';
  const out = [];
  const bar = (cx, cy, bw, bh) => out.push(new THREE.BoxGeometry(bw, bh, d).translate(x + cx, y + cy, 0));
  const hw = w / 2, hh = h / 2;
  for (const s of SEG) {
    if (s === 'a') bar(0, hh - t / 2, w, t);
    if (s === 'g') bar(0, 0, w, t);
    if (s === 'd') bar(0, -hh + t / 2, w, t);
    if (s === 'f') bar(-hw + t / 2, hh / 2, t, hh);
    if (s === 'b') bar(hw - t / 2, hh / 2, t, hh);
    if (s === 'e') bar(-hw + t / 2, -hh / 2, t, hh);
    if (s === 'c') bar(hw - t / 2, -hh / 2, t, hh);
  }
  return out;
}
/** A matrix: at p, turned by Euler (x, y, z), scaled. */
export const M4 = (p = V(), e = [0, 0, 0], s = [1, 1, 1], order = 'XYZ') => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], order)), V(...s));
