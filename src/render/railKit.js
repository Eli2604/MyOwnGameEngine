import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { material } from './pbr.js';
import { hourOfDay } from '../sim/clock.js';

/**
 * The railway's modelling kit (render/rail.js, render/railTrain.js): its palette of PBR materials
 * (render/pbr.js: the line's steel and ballast, the stations' concrete, glass and timber, the
 * train's paint and moquette), and a builder that collects boxes, tubes and shapes per material
 * and merges them into one mesh each (one draw per material for a whole station or car), or
 * instances one shape many times (sleepers, clips, masts).
 */

/** The palette: key → [library material, options]. */
export const RAIL_PALETTE = {
  steel: ['steel', { scale: 0.5 }],
  galv: ['steel', { color: [1.05, 1.07, 1.06], roughness: 0.8, metalness: 0.75, scale: 0.4 }],
  rail: ['steel', { color: [0.62, 0.52, 0.45], roughness: 0.85, scale: 0.3 }],
  railHead: ['steel', { color: [1.3, 1.3, 1.32], roughness: 0.3 }],
  rust: ['iron', { color: [1.5, 0.95, 0.7], scale: 0.4 }],
  sleeper: ['concrete', { color: [1.18, 1.16, 1.1], scale: 0.25 }],
  ballast: ['gravel', { scale: 0.32, color: [1.2, 1.15, 1.1] }],
  concrete: ['concrete', { scale: 0.6 }],
  paving: ['concrete', { scale: 0.2, color: [1.22, 1.21, 1.18] }],
  coping: ['concrete', { scale: 0.25, color: [1.45, 1.44, 1.4] }],
  tactile: ['cobbles', { scale: 0.06, color: [1.6, 1.6, 1.5], moss: 0 }],
  yellow: ['concrete', { color: [1.6, 1.3, 0.25], scale: 0.3, moss: 0 }],
  floor: ['concrete', { scale: 0.5, color: [1.3, 1.28, 1.24], roughness: 0.45, moss: 0 }],
  brick: ['brick', { scale: 0.32, color: [0.8, 0.72, 0.68] }],
  timber: ['timberBeam', { scale: 0.35, color: [1.05, 0.95, 0.85] }],
  glass: ['glass', { transparent: true, opacity: 0.32, color: [0.7, 0.82, 0.86], roughness: 0.05 }],
  glassDark: ['glass', { transparent: true, opacity: 0.6, color: [0.25, 0.3, 0.33], roughness: 0.05 }],
  copper: ['steel', { color: [1.25, 0.78, 0.5], metalness: 0.95, roughness: 0.45 }],
  insulator: ['clay', { color: [0.75, 0.42, 0.3], roughness: 0.25, moss: 0 }],
  paintGrey: ['steel', { color: [0.55, 0.58, 0.62], metalness: 0.3, roughness: 0.55 }],
  paintGreen: ['steel', { color: [0.3, 0.5, 0.42], metalness: 0.3, roughness: 0.55 }],
  paintBlue: ['steel', { color: [0.18, 0.36, 0.75], metalness: 0.25, roughness: 0.45 }],
  paintDark: ['steel', { color: [0.18, 0.19, 0.21], metalness: 0.3, roughness: 0.5 }],
  black: ['steel', { color: [0.08, 0.08, 0.09], metalness: 0.2, roughness: 0.5 }],
  white: ['steel', { color: [1.5, 1.5, 1.48], metalness: 0.1, roughness: 0.45, moss: 0 }],
  red: ['steel', { color: [1.25, 0.12, 0.1], metalness: 0.2, roughness: 0.45 }],
  roof: ['steel', { color: [0.85, 0.87, 0.9], roughness: 0.6, metalness: 0.6, scale: 0.5 }],
  rubber: ['leather', { color: [0.35, 0.36, 0.38], roughness: 0.9 }],
  mesh: ['net', { color: [0.75, 0.8, 0.8], scale: 0.12, side: THREE.DoubleSide, cutout: 0.12 }], // (the fences' welded mesh)
  // the train
  body: ['steel', { color: [1.52, 1.52, 1.5], metalness: 0.15, roughness: 0.35, space: 'object', moss: 0, dirt: 0.4 }],
  stripe: ['steel', { color: [0.12, 0.42, 0.85], metalness: 0.2, roughness: 0.35, space: 'object', moss: 0 }],
  band: ['steel', { color: [0.12, 0.13, 0.15], metalness: 0.3, roughness: 0.3, space: 'object', moss: 0 }],
  nose: ['steel', { color: [1.6, 1.32, 0.15], metalness: 0.15, roughness: 0.35, space: 'object', moss: 0 }],
  under: ['steel', { color: [0.3, 0.31, 0.33], metalness: 0.4, roughness: 0.7, space: 'object', moss: 0 }],
  wheel: ['steel', { color: [0.9, 0.85, 0.8], roughness: 0.5, space: 'object', moss: 0 }],
  lining: ['steel', { color: [1.5, 1.5, 1.47], metalness: 0.05, roughness: 0.7, space: 'object', moss: 0, dirt: 0.15, decal: 0 }],
  trainFloor: ['concrete', { color: [0.78, 0.8, 0.84], roughness: 0.75, space: 'object', scale: 0.15, moss: 0, dirt: 0.2, decal: 0 }],
  moquette: ['cloth', { color: [0.42, 0.6, 1.25], space: 'object', scale: 0.5 }],
  moquetteCab: ['cloth', { color: [0.25, 0.26, 0.3], space: 'object' }],
  shell: ['steel', { color: [1.12, 1.14, 1.18], metalness: 0.1, roughness: 0.5, space: 'object', moss: 0 }],
  pole: ['steel', { color: [1.3, 1.3, 1.32], roughness: 0.25, metalness: 0.95, space: 'object' }],
  poleYellow: ['steel', { color: [1.6, 1.3, 0.2], roughness: 0.4, metalness: 0.2, space: 'object' }],
  console: ['steel', { color: [0.25, 0.26, 0.28], metalness: 0.2, roughness: 0.6, space: 'object' }],
  trainGlass: ['glass', { transparent: true, opacity: 0.28, color: [0.55, 0.68, 0.7], roughness: 0.03, space: 'object' }],
  bellows: ['leather', { color: [0.2, 0.2, 0.22], roughness: 0.9, space: 'object' }],
};

const MATS = new Map();
/** A palette material (shared). */
export function railMat(key) {
  if (!MATS.has(key)) {
    const [name, o] = RAIL_PALETTE[key] ?? RAIL_PALETTE.concrete;
    const m = material(name, o);
    m.name = `rail:${key}`;
    MATS.set(key, m);
  }
  return MATS.get(key);
}
const GLOWS = new Map();
/** A light that glows (a lamp, a screen, a signal's lens): its colour, how bright. */
export function glowMat(hex, intensity = 2, base = 0x111111) {
  const k = `${hex}|${intensity}|${base}`;
  if (!GLOWS.has(k)) GLOWS.set(k, new THREE.MeshStandardMaterial({ color: base, emissive: hex, emissiveIntensity: intensity, roughness: 0.3, metalness: 0 }));
  return GLOWS.get(k);
}

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** A builder: geometry collected per material (key or THREE.Material), merged at the end. */
export class Kit {
  constructor() {
    this.parts = new Map();
    this.inst = new Map();
    this.noShadow = new Set();
  }
  add(mat, geo, matrix = null) {
    if (matrix) geo.applyMatrix4(matrix);
    if (geo.index) geo = geo.toNonIndexed();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)).push(geo);
    return this;
  }
  /** A box from min to max (axis-aligned). */
  box(mat, x0, y0, z0, x1, y1, z1) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0) || 1e-3, Math.abs(y1 - y0) || 1e-3, Math.abs(z1 - z0) || 1e-3);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(mat, g);
  }
  /** A box of size (sx, sy, sz) centred at (x, y, z), turned (ry about y, then rx, rz). */
  boxAt(mat, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    _m.compose(_v.set(x, y, z), _q, _s.set(1, 1, 1));
    return this.add(mat, g, _m);
  }
  /** A beam (box) from point a to point b, its section w (across, horizontal) × h (up). */
  beam(mat, a, b, w, h, roll = 0) {
    const d = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    if (L < 1e-6) return this;
    const g = new THREE.BoxGeometry(L, h, w);
    if (roll) g.rotateX(roll);
    // (x along it; y up as far as it can be; z across)
    const x = d.clone().normalize();
    let z = new THREE.Vector3().crossVectors(x, UP);
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1);
    z.normalize();
    const y = new THREE.Vector3().crossVectors(z, x).normalize();
    _m.makeBasis(x, y, z).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(mat, g, _m);
  }
  /** A tube (cylinder) from a to b, radius r (r1 at b), seg sides. */
  tube(mat, a, b, r, seg = 8, r1 = r) {
    const d = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    if (L < 1e-6) return this;
    const g = new THREE.CylinderGeometry(r1, r, L, seg, 1, false);
    _q.setFromUnitVectors(UP, d.clone().normalize());
    _m.compose(_s.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, new THREE.Vector3(1, 1, 1));
    return this.add(mat, g, _m);
  }
  /** A 2D shape (in x, y) extruded `depth` along z from z0, then placed by matrix. */
  shape(mat, shape, depth, matrix, o = {}) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: o.curve ?? 6 });
    return this.add(mat, g, matrix);
  }
  /** Instances of one geometry (matrices: THREE.Matrix4[]). */
  instances(mat, geo, matrices, shadow = true) {
    if (!matrices.length) return this;
    (this.inst.get(mat) ?? this.inst.set(mat, []).get(mat)).push({ geo, matrices, shadow });
    return this;
  }
  /** The meshes: one per material (merged), one instanced mesh per instanced shape. */
  build(name = 'rail', { shadow = true } = {}) {
    const g = new THREE.Group();
    g.name = name;
    for (const [mat, geos] of this.parts) {
      const merged = mergeGeometries(geos, false);
      for (const q of geos) q.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, typeof mat === 'string' ? railMat(mat) : mat);
      const glass = typeof mat === 'string' && /glass/i.test(mat);
      m.castShadow = shadow && !glass && !this.noShadow.has(mat);
      m.receiveShadow = !glass;
      m.name = `${name}:${typeof mat === 'string' ? mat : mat.name || 'glow'}`;
      if (glass) m.renderOrder = 2;
      g.add(m);
    }
    for (const [mat, list] of this.inst)
      for (const { geo, matrices, shadow: sh } of list) {
        const m = new THREE.InstancedMesh(geo, typeof mat === 'string' ? railMat(mat) : mat, matrices.length);
        matrices.forEach((M, i) => m.setMatrixAt(i, M));
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
        m.castShadow = shadow && sh;
        m.receiveShadow = true;
        m.name = `${name}:inst`;
        g.add(m);
      }
    return g;
  }
}

/** A matrix placing (x, y, z), turned ry about y (and rx, rz), scaled. */
export function place(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}

/** A canvas texture of lines of text (a sign, a departure board): null without a DOM. */
export function textTexture(lines, { w = 1024, h = 256, bg = '#1a3c8c', fg = '#ffffff', font = 'bold 120px Arial, Helvetica, sans-serif', align = 'center', pad = 30, lineH } = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  if (typeof c.getContext !== 'function') return null;
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.draw = (L) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const rows = Array.isArray(L) ? L : [L];
    const lh = lineH ?? h / rows.length;
    rows.forEach((row, i) => {
      const cells = Array.isArray(row) ? row : [{ text: row, x: align === 'left' ? pad : w / 2, align, color: fg }];
      for (const cell of cells) {
        ctx.font = cell.font ?? font;
        ctx.fillStyle = cell.color ?? fg;
        ctx.textAlign = cell.align ?? 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(cell.text, cell.x, lh * (i + 0.5));
      }
    });
    tex.needsUpdate = true;
  };
  tex.userData.draw(lines);
  return tex;
}

/** A flat panel (a sign's face) w × h at (x, y, z), facing +z turned by ry, its texture (or a plain colour). */
export function panel(tex, w, h, x, y, z, ry = 0, { color = 0xffffff, emissive = 0.6 } = {}) {
  const mat = tex ? new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.4, metalness: 0 }) : new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  return m;
}

/** The time of day (s since midnight) of a world: its city's clock, the railway's, or the weather's start and its time. */
export function clockOf(world) {
  const t = world?.rail?.clock ?? world?.city?.t ?? (world?.startHour ?? 11) * 3600 + (world?.time ?? 0);
  return hourOfDay(t) * 3600;
}
