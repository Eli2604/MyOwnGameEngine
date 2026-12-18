import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The meshes of a reef's plants and corals (PLAN3 HG; drawn instanced by render/underseaDressing.js):
 *
 *  - tuft(level): a tuft of sea-grass blades from one base, 1 m tall at its tallest (scaled per
 *    instance: its height, and across × its blades' width and spread), each blade narrow (9 mm at
 *    ×1), tapering to a point, curved and leaning its own way, of its own height; in green, olive
 *    or brown (× the instance's colour), darker at the foot and lighter at the tip. Smooth along its
 *    length (an indexed strip) so the sway bends it as one. Levels: 10 blades of 4 rows (near), 5 of
 *    2 (middle), 3 of 1 (far);
 *  - the corals (coralGeometries: each [full, simpler]), all grown from the rock (their feet below
 *    0, the rock round them), smooth-shaded, their colour varied over them (a vertex colour × the
 *    instance's): a brain coral (a lumpy dome, meandering ridges over it), a staghorn (tapering
 *    branches forking from a base, paler at the tips), a table coral (a plate on a short stem, its
 *    rim wavy), a sea fan (a flat fan of veins on a stem, across the current);
 *  - mottle(g, kind): a shell's or a stone's colour over it (spots, bands, ribs), for the bed's things.
 */
const rng = (seed) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
};
const LEVELS = [
  { blades: 10, rows: 4 },
  { blades: 5, rows: 2 },
  { blades: 3, rows: 1 },
];
// (a blade's colour × the instance's: green, olive, brown; its foot darker, its tip lighter)
const HUES = [[0.95, 1.05, 0.9], [1.12, 1.0, 0.68], [1.2, 0.88, 0.62], [0.9, 1.1, 0.95]];

/** A tuft of blades (see above); level 0 near, 1 middle, 2 far. */
export function tuft(level = 0, seed = 5) {
  const { blades, rows } = LEVELS[level];
  const R = rng(seed + level * 31);
  const pos = [], col = [], idx = [];
  const W = 0.009 * (level ? 1 + level * 0.6 : 1); // (fewer blades further off: each wider)
  for (let b = 0; b < blades; b++) {
    const az = R() * Math.PI * 2, face = az + Math.PI / 2 + (R() - 0.5) * 0.8;
    const r0 = 0.04 * Math.sqrt(R());
    const bx = Math.cos(az) * r0, bz = Math.sin(az) * r0;
    const hb = 0.55 + 0.45 * R(), lean = 0.12 + 0.3 * R();
    const hue = HUES[Math.floor(R() * HUES.length)], v = 0.85 + 0.3 * R();
    const sx = Math.cos(face), sz = Math.sin(face);
    const base = pos.length / 3;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      // (curving over: out along its lean by t^1.6, its height shortened as it leans)
      const out = lean * hb * Math.pow(t, 1.6);
      const cx = bx + Math.cos(az) * out, cz = bz + Math.sin(az) * out, cy = hb * t * (1 - 0.25 * lean * t);
      const w = (W / 2) * (k === rows ? 0.08 : 1 - 0.7 * Math.pow(t, 1.5));
      pos.push(cx - sx * w, cy, cz - sz * w, cx + sx * w, cy, cz + sz * w);
      const shade = (0.5 + 0.75 * t) * v;
      for (let j = 0; j < 2; j++) col.push(hue[0] * shade, hue[1] * shade, hue[2] * shade);
    }
    for (let k = 0; k < rows; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Colour over a geometry by a function of its vertex (x, y, z) → a factor or [r, g, b]. */
function paint(g, f) {
  const P = g.attributes.position;
  const c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const v = f(P.getX(i), P.getY(i), P.getZ(i));
    const a = Array.isArray(v) ? v : [v, v, v];
    c[i * 3] = a[0];
    c[i * 3 + 1] = a[1];
    c[i * 3 + 2] = a[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const wav = (x, z) => Math.sin(x * 9.1 + Math.sin(z * 6.3) * 1.7) * Math.sin(z * 8.3 + Math.sin(x * 5.9) * 1.4);

/** A brain or mound coral: a dome 1 m across, its foot 8 cm into the rock, meandering ridges over it. */
function brain(detail) {
  let g = new THREE.SphereGeometry(0.5, detail ? 10 : 26, detail ? 4 : 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // (lumpy: a broad wobble; flattened; its foot pushed down into the rock)
    const k = 1 + 0.09 * Math.sin(x * 5 + 1) * Math.sin(z * 4.3 + 2);
    x *= k;
    z *= k;
    y = y * 0.72 * k - 0.12;
    // (the ridges: meanders, out along the normal-ish, none at the foot)
    if (!detail) {
      const r = 0.025 * wav(x * 3.2, z * 3.2) * Math.min(1, (y + 0.12) * 5); // (soft: the fine meanders are the shader's)
      const n = Math.hypot(x, y + 0.12, z) || 1;
      x += (x / n) * r;
      y += ((y + 0.12) / n) * r;
      z += (z / n) * r;
    }
    p.setXYZ(i, x, y, z);
  }
  // (its seam and its crown welded, so the shading runs smooth round it)
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  return paint(g, (x, y, z) => 0.86 + 0.1 * Math.max(0, wav(x * 3.2, z * 3.2)) + 0.08 * (y + 0.12));
}

/** A tapered branch from a to b, radii r0 → r1, `sides` round, its colour paler to its tip. */
function branch(list, a, b, r0, r1, sides) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, L, sides, 1, true).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  list.push(g);
}
/** A staghorn coral: branches forking from a base, ~1 m across, tapering, paler at the tips. */
function staghorn(detail) {
  const R = rng(17 + detail);
  const list = [];
  const sides = detail ? 4 : 6;
  const mains = detail ? 3 : 6;
  for (let k = 0; k < mains; k++) {
    const az = (k / mains) * Math.PI * 2 + R() * 0.6, el = 0.35 + 0.5 * R();
    const L = 0.35 + 0.15 * R();
    const a = [0, -0.06, 0], b = [Math.cos(az) * Math.sin(el) * L, Math.cos(el) * L, Math.sin(az) * Math.sin(el) * L];
    branch(list, a, b, 0.05, 0.034, sides);
    // (it forks: two shoots on up and out, thinner)
    for (let f = 0; f < (detail ? 1 : 2); f++) {
      const az2 = az + (f ? 0.5 : -0.5) + (R() - 0.5) * 0.3, el2 = Math.max(0.1, el - 0.15 + R() * 0.2), L2 = 0.22 + 0.15 * R();
      branch(list, b, [b[0] + Math.cos(az2) * Math.sin(el2) * L2, b[1] + Math.cos(el2) * L2, b[2] + Math.sin(az2) * Math.sin(el2) * L2], 0.032, 0.012, sides);
    }
  }
  const g = merge(list);
  return paint(g, (x, y) => 0.78 + 0.35 * Math.min(1, Math.max(0, y) / 0.6));
}
/** A table coral: a plate ~1 m across on a short stem, its rim wavy and a little upturned. */
function table(detail) {
  const seg = detail ? 9 : 20;
  const pts = [[0.16, -0.08], [0.12, 0.06], [0.16, 0.12], [0.32, 0.15], [0.5, 0.19], [0.52, 0.21], [0.48, 0.21], [0.3, 0.18], [0.12, 0.16]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x);
    const k = 1 + 0.07 * Math.sin(a * 7) * Math.min(1, r * 3);
    p.setXYZ(i, x * k, p.getY(i) + 0.025 * Math.sin(a * 5) * r, z * k);
  }
  g.computeVertexNormals();
  return paint(g, (x, y, z) => 0.8 + 0.2 * Math.min(1, Math.hypot(x, z) * 2) + 0.05 * wav(x * 4, z * 4));
}
/** A sea fan: a flat fan of veins on a short stem, 1 m tall, in its x-y plane (set across the current). */
function fan(detail) {
  const nr = detail ? 3 : 7, na = detail ? 4 : 12;
  const pos = [], idx = [];
  for (let i = 0; i <= nr; i++)
    for (let j = 0; j <= na; j++) {
      const r = 0.12 + (0.88 * i) / nr, a = -1.15 + (2.3 * j) / na;
      const x = Math.sin(a) * r * 0.55, y = Math.cos(a) * r * 0.9 + 0.05;
      pos.push(x, y, 0.03 * Math.sin(x * 9 + y * 5));
    }
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j, b = a + na + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const stem = [];
  branch(stem, [0, -0.08, 0], [0, 0.17, 0], 0.025, 0.018, detail ? 3 : 5);
  const m = merge([g, ...stem]);
  m.computeVertexNormals();
  // (the veins: darker lines radiating and across, the fan's colour between)
  return paint(m, (x, y) => {
    const a = Math.atan2(x, y), r = Math.hypot(x, y);
    const vein = Math.max(Math.abs(Math.sin(a * 14)) > 0.85 ? 1 : 0, Math.abs(Math.sin(r * 26)) > 0.9 ? 1 : 0);
    return 1.05 - 0.3 * vein;
  });
}

function merge(list) {
  const geos = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  let count = 0;
  for (const g of geos) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}

/** The corals by shape: { brain, staghorn, table, fan }, each [full, simpler]. */
export const CORAL_SHAPES = ['brain', 'staghorn', 'table', 'fan'];
export function coralGeometries() {
  const make = { brain, staghorn, table, fan };
  return Object.fromEntries(CORAL_SHAPES.map((k) => [k, [make[k](0), make[k](1)]]));
}

/** A bed's thing's colour over it by its kind: a cowrie's spots, a conch's and a scallop's bands, a stone's grain. */
export function mottle(g, kind) {
  const n = (x, y, z) => Math.sin(x * 61 + Math.sin(z * 47) * 2) * Math.sin(z * 53 + Math.sin(y * 41) * 2);
  const f = {
    cowrie: (x, y, z) => (n(x, y, z) > 0.45 ? 0.55 : 1) * (0.8 + 0.4 * Math.max(0, y) * 4),
    conch: (x, y, z) => 0.75 + 0.25 * Math.sin(z * 30 + x * 6) + 0.15 * Math.max(0, y) * 2,
    scallop: (x, y, z) => 0.7 + 0.3 * Math.abs(Math.sin(Math.atan2(x, z) * 9)),
    clam: (x, y, z) => 0.75 + 0.25 * Math.abs(Math.sin(Math.hypot(x, z) * 40)),
    urchinTest: (x, y, z) => 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(x, z) * 5)),
  }[kind] ?? ((x, y, z) => 0.82 + 0.18 * n(x * 0.3, y * 0.3, z * 0.3));
  return paint(g.index ? g : g, f);
}
