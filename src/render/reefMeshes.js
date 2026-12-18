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
 *    0, the rock round them), smooth-shaded with their own colour variation (a vertex colour × the
 *    instance's): a brain coral (a lumpy dome of lobes with meandering ridges), a staghorn (dense
 *    curving branches forking up and out, paler at the tips), a table coral (tiered wavy plates on
 *    a short stem), a sea fan (a planar net of forking branches, across the current), a soft
 *    cauliflower coral (a bush of knobby lobes), tube corals (a cluster of upright tubes, hollow at
 *    the rim), a lettuce coral (a rosette of wavy upright leaves), finger coral (a cluster of thick
 *    rounded fingers);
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
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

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

/** Merge the parts' positions and normals (their own smooth normals kept; their colour is painted after). */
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

/**
 * A smoothly curved, tapered limb through pts (≥ 3 points; r0 at its start → r1 at its end), smooth
 * round it; added to list. Returns its curve and its end (a child limb forks from there).
 */
function limb(list, pts, r0, r1, sides, segs, taper = 0.85) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V3(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
  const g = new THREE.TubeGeometry(curve, Math.max(1, segs), 1, sides, false);
  const P = g.attributes.position, UV = g.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const t = Math.min(1, Math.max(0, UV.getX(i)));
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * Math.pow(t, taper);
    const dx = P.getX(i) - c.x, dy = P.getY(i) - c.y, dz = P.getZ(i) - c.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    P.setXYZ(i, c.x + (dx * r) / l, c.y + (dy * r) / l, c.z + (dz * r) / l);
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const w = mergeVertices(g, 1e-4);
  w.computeVertexNormals();
  list.push(w);
  return { curve, end: curve.getPointAt(1) };
}
/** A rounded knob (a lobe's or a finger's tip) at p. */
function knob(list, p, r, sides = 5, rows = 3) {
  const g = new THREE.SphereGeometry(r, sides, rows);
  g.translate(p.x, p.y, p.z);
  list.push(g);
}

/** A brain or mound coral: lumpy lobes, 1 m across, their feet 8 cm into the rock, meandering ridges over them. */
function brain(low) {
  const list = [];
  const lobes = low ? 1 : 3;
  for (let k = 0; k < lobes; k++) {
    const big = k === 0;
    const R0 = big ? 0.5 : 0.3 + 0.05 * k;
    let g = new THREE.SphereGeometry(R0, low ? 10 : 20, low ? 4 : 8, 0, Math.PI * 2, 0, Math.PI * 0.64);
    const ox = big ? 0 : Math.cos(k * 2.3 + 0.6) * 0.3, oz = big ? 0 : Math.sin(k * 2.3 + 0.6) * 0.3;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // (lumpy: broad swells and a fine wobble; flattened; its foot pushed down into the rock)
      const kk = 1 + 0.1 * Math.sin(x * 6.5 + 1) * Math.sin(z * 5.3 + 2) + 0.05 * Math.sin(x * 13 + z * 9);
      x *= kk;
      z *= kk;
      y = y * 0.72 * kk - 0.12;
      // (the ridges: meanders out along the normal, soft: the fine ones are the shader's)
      if (!low) {
        const r = 0.03 * wav(x * 3.4, z * 3.4) * Math.min(1, (y + 0.12) * 5);
        const n = Math.hypot(x, y + 0.12, z) || 1;
        x += (x / n) * r;
        y += ((y + 0.12) / n) * r;
        z += (z / n) * r;
      }
      p.setXYZ(i, x + ox, y, z + oz);
    }
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-4);
    g.computeVertexNormals();
    list.push(g);
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const ridge = Math.max(0, wav(x * 3.2 + z * 0.8, z * 3.2)) * Math.min(1, Math.max(0, y + 0.12) * 5);
    const f = 0.8 + 0.16 * ridge + 0.24 * Math.max(0, y + 0.12) + 0.05 * Math.sin(x * 27 + z * 21);
    return [f * (1 + 0.05 * ridge), f * (0.98 + 0.02 * ridge), f * (0.94 + 0.03 * ridge)];
  });
}

/** A staghorn coral: dense curving branches forking from a base, ~1 m across, paler at the tips. */
function staghorn(low) {
  const R = rng(17 + low * 7);
  const list = [];
  const sides = low ? 3 : 5;
  const mains = low ? 3 : 7;
  for (let m = 0; m < mains; m++) {
    const az = (m / mains) * Math.PI * 2 + R() * 0.7, el = 0.4 + 0.5 * R();
    const L = (low ? 0.42 : 0.32) + 0.16 * R();
    const d = [Math.cos(az) * Math.sin(el), Math.cos(el), Math.sin(az) * Math.sin(el)];
    const b = [Math.cos(az) * 0.05, -0.06, Math.sin(az) * 0.05];
    const mid = [b[0] + d[0] * L * 0.55 + (R() - 0.5) * 0.06, b[1] + d[1] * L * 0.55, b[2] + d[2] * L * 0.55 + (R() - 0.5) * 0.06];
    const tip = [b[0] + d[0] * L, b[1] + d[1] * L, b[2] + d[2] * L];
    const main = limb(list, [b, mid, tip], 0.064, 0.036, sides, low ? 2 : 4);
    const forks = low ? 1 : 2;
    for (let f = 0; f < forks; f++) {
      const a2 = az + (f ? 0.62 : -0.62) + (R() - 0.5) * 0.3, e2 = Math.max(0.2, el - 0.18 + R() * 0.25), L2 = 0.2 + 0.14 * R();
      const d2 = [Math.cos(a2) * Math.sin(e2), Math.cos(e2), Math.sin(a2) * Math.sin(e2)];
      const e = main.end;
      const p2 = [e.x + d2[0] * L2, e.y + d2[1] * L2, e.z + d2[2] * L2];
      const mid2 = [e.x + d2[0] * L2 * 0.5 + (R() - 0.5) * 0.05, e.y + d2[1] * L2 * 0.5, e.z + d2[2] * L2 * 0.5 + (R() - 0.5) * 0.05];
      limb(list, [[e.x, e.y, e.z], mid2, p2], 0.034, 0.017, sides, low ? 1 : 2);
      // (some shoot a third shoot up and out)
      if (!low && R() < 0.6) {
        const a3 = a2 + (R() < 0.5 ? 0.55 : -0.55), e3 = Math.max(0.2, e2 - 0.15 + R() * 0.2), L3 = 0.13 + 0.08 * R();
        const p3 = [p2[0] + Math.cos(a3) * Math.sin(e3) * L3, p2[1] + Math.cos(e3) * L3, p2[2] + Math.sin(a3) * Math.sin(e3) * L3];
        limb(list, [p2, [p2[0] + (p3[0] - p2[0]) * 0.5 + (R() - 0.5) * 0.03, p2[1] + (p3[1] - p2[1]) * 0.5, p2[2] + (p3[2] - p2[2]) * 0.5], p3], 0.018, 0.008, sides, 1);
      }
    }
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.06) / 0.72));
    const f = (0.74 + 0.5 * t) * (1 + 0.05 * Math.sin(x * 31 + y * 17 + z * 23));
    // (paler and a little warmer at the growing tips)
    return [f * (1.03 + 0.08 * t), f * (0.98 + 0.04 * t), f * (0.95 + 0.05 * t)];
  });
}

/** A table coral: tiered wavy plates ~1 m across on a short stem, their rims a little upturned. */
function table(low) {
  const list = [];
  const stem = limb(list, [[0, -0.08, 0], [0, 0.03, 0], [0, 0.14, 0]], 0.07, 0.05, low ? 4 : 6, 1);
  const plate = (radius, y, seed, ox = 0, oz = 0) => {
    const pts = [[0.13, -0.09], [0.16, 0.0], [0.3, 0.045], [0.46, 0.09], [0.52, 0.16], [0.5, 0.185], [0.42, 0.135], [0.26, 0.085], [0.08, 0.04]].map(([r, h]) => new THREE.Vector2(r * radius, h * radius));
    const g = new THREE.LatheGeometry(pts, low ? 8 : 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z) / (radius || 1);
      const k = 1 + (0.09 * Math.sin(a * 5 + seed) + 0.04 * Math.sin(a * 9 + seed * 2)) * Math.min(1, r * 2.2);
      p.setXYZ(i, x * k + ox, p.getY(i) + 0.05 * Math.sin(a * 4 + seed) * r * radius + y, z * k + oz);
    }
    g.deleteAttribute('uv');
    let w = mergeVertices(g, 1e-4);
    w.computeVertexNormals();
    list.push(w);
  };
  const s = stem.end;
  plate(1.0, 0.11, 1.3, s.x * 0.3, s.z * 0.3);
  if (!low) {
    plate(0.68, 0.26, 4.1, 0.1, -0.08);
    plate(0.44, 0.36, 7.7, -0.12, 0.06);
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const r = Math.min(1, Math.hypot(x, z) * 2.1);
    const rim = 0.05 * wav(x * 5, z * 5);
    const f = 0.76 + 0.26 * r + 0.14 * Math.max(0, y) + rim;
    return [f * (1.03 + 0.05 * r), f, f * (0.94 + 0.03 * r)];
  });
}

/** A sea fan: a flat net of forking branches on a short stem, 1 m tall, in its x-y plane (set across the current). */
function fan(low) {
  const list = [];
  const R = rng(31 + low * 5);
  const sides = low ? 3 : 4;
  const grow = (x, y, ang, len, r, depth) => {
    const x2 = x + Math.sin(ang) * len, y2 = y + Math.cos(ang) * len;
    const zj = (R() - 0.5) * 0.05;
    limb(list, [[x, y, 0], [(x + x2) / 2, (y + y2) / 2, zj * 0.5], [x2, y2, zj]], r, r * 0.62, sides, low ? 1 : 2, 0.9);
    if (depth <= 0 || y2 > 0.95) return;
    const spread = 0.42 + 0.2 * R();
    grow(x2, y2, ang - spread, len * (0.68 + 0.12 * R()), r * 0.68, depth - 1);
    grow(x2, y2, ang + spread, len * (0.68 + 0.12 * R()), r * 0.68, depth - 1);
  };
  grow(0, -0.08, 0, low ? 0.36 : 0.27, 0.028, low ? 2 : 4);
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.05) / 0.95));
    const f = (0.74 + 0.42 * t) * (1 + 0.04 * Math.sin(x * 26 + y * 19 + z * 15));
    return [f * 1.02, f * 0.96, f * 0.99];
  });
}

/** A soft cauliflower coral (Pocillopora): a dense bush of short knobby lobes, ~1 m across. */
function bush(low) {
  const R = rng(53 + low * 9);
  const list = [];
  const n = low ? 5 : 13;
  for (let k = 0; k < n; k++) {
    const az = (k / n) * Math.PI * 2 + R() * 0.6, el = 0.25 + 0.75 * R(), L = 0.2 + 0.22 * R();
    const b = [Math.cos(az) * 0.06, -0.06, Math.sin(az) * 0.06];
    const d = [Math.cos(az) * Math.sin(el), Math.cos(el), Math.sin(az) * Math.sin(el)];
    const e = [b[0] + d[0] * L, b[1] + d[1] * L, b[2] + d[2] * L];
    const br = limb(list, [b, [(b[0] + e[0]) / 2 + (R() - 0.5) * 0.05, (b[1] + e[1]) / 2, (b[2] + e[2]) / 2 + (R() - 0.5) * 0.05], e], 0.06, 0.05, low ? 3 : 4, low ? 1 : 2);
    knob(list, br.end, 0.075 + 0.025 * R(), low ? 4 : 5, low ? 2 : 3);
    if (!low)
      for (let j = 0; j < 2; j++) {
        const p = br.curve.getPointAt(0.35 + 0.4 * j);
        knob(list, V3(p.x + (R() - 0.5) * 0.12, p.y + R() * 0.06, p.z + (R() - 0.5) * 0.12), 0.05 + 0.02 * R(), 4, 2);
      }
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.06) / 0.5));
    const m = 0.5 + 0.5 * Math.sin(x * 23 + Math.sin(z * 17) * 2) * Math.sin(y * 29 + z * 13);
    const f = 0.78 + 0.3 * t + 0.1 * m;
    return [f, f * (0.96 + 0.05 * m), f * (1.0 - 0.04 * m)];
  });
}

/** Tube corals: a cluster of upright tubes, hollow at the rim, a few centimetres to a third of a metre tall. */
function tubes(low) {
  const R = rng(71 + low * 3);
  const list = [];
  const n = low ? 4 : 8;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + R() * 0.4, r0 = 0.03 + 0.13 * Math.sqrt(R());
    const bx = Math.cos(a) * r0, bz = Math.sin(a) * r0;
    const h = (low ? 0.3 : 0.28) + 0.5 * R(), rad = 0.06 + 0.035 * R();
    const prof = [[0.7, -0.06], [0.85, h * 0.35], [0.95, h * 0.8], [1.25, h], [1.1, h * 0.985], [0.7, h * 0.8], [0.55, h * 0.35]].map(([rr, yy]) => new THREE.Vector2(rr * rad, yy));
    const g = new THREE.LatheGeometry(prof, low ? 6 : 9);
    g.rotateZ((R() - 0.5) * 0.25);
    g.rotateX((R() - 0.5) * 0.25);
    g.translate(bx, -0.02, bz);
    g.deleteAttribute('uv');
    list.push(g);
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.02) / 0.7));
    const ring = 0.5 + 0.5 * Math.sin(y * 44 + x * 11 + z * 9);
    const f = 0.72 + 0.4 * t + 0.08 * ring;
    return [f * 1.04, f, f * 0.94];
  });
}

/** A lettuce (foliose) coral: a rosette of wavy upright leaves curling out from the base, ~1 m across. */
function leaf(low) {
  const R = rng(97 + low * 5);
  const pos = [], idx = [];
  const leaves = low ? 3 : 7;
  const rows = low ? 3 : 6, cols = low ? 2 : 3;
  for (let k = 0; k < leaves; k++) {
    const az = (k / leaves) * Math.PI * 2 + R() * 0.5;
    const wrap = 0.5 + 0.5 * R();
    const H = (low ? 0.35 : 0.42) + 0.3 * R(), Wd = 0.16 + 0.12 * R();
    const base = pos.length / 3;
    const cx = Math.cos(az), cz = Math.sin(az), sx = -cz, sz = cx;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const out = 0.08 + wrap * 0.34 * t * t, y = -0.06 + H * t * (1 - 0.18 * wrap * t);
      const hl = Wd * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
      for (let j = 0; j <= cols; j++) {
        const u = j / cols - 0.5;
        const wob = Math.sin(t * 9 + k * 1.7 + j * 2.1) * 0.045 * t;
        pos.push(cx * out + sx * (u * 2 * hl) + cx * wob, y + Math.abs(u) * 0.06 * t, cz * out + sz * (u * 2 * hl) + cz * wob);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = base + i * (cols + 1) + j, b = a + cols + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.06) / 0.7));
    const ruffle = 0.5 + 0.5 * Math.sin(x * 21 + y * 15 + z * 19);
    const f = 0.74 + 0.42 * t + 0.08 * ruffle;
    return [f * 1.02, f * (0.97 + 0.03 * ruffle), f * 0.97];
  });
}

/** Finger coral (Porites): a cluster of thick rounded vertical fingers of different heights, ~1 m across. */
function finger(low) {
  const R = rng(113 + low * 7);
  const list = [];
  const n = low ? 4 : 8;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + R() * 0.5, r0 = 0.04 + 0.13 * Math.sqrt(R());
    const bx = Math.cos(a) * r0, bz = Math.sin(a) * r0;
    const H = (low ? 0.28 : 0.3) + 0.42 * R(), rad = 0.075 + 0.03 * R();
    const lean = 0.12 + 0.25 * R(), la = a + (R() - 0.5) * 1.2;
    const d = [Math.cos(la) * Math.sin(lean), Math.cos(lean), Math.sin(la) * Math.sin(lean)];
    const b = [bx, -0.07, bz];
    const e = [bx + d[0] * H, -0.07 + d[1] * H, bz + d[2] * H];
    const br = limb(list, [b, [(b[0] + e[0]) / 2 + (R() - 0.5) * 0.03, (b[1] + e[1]) / 2, (b[2] + e[2]) / 2 + (R() - 0.5) * 0.03], e], rad, rad * 0.82, low ? 4 : 6, low ? 1 : 3);
    knob(list, br.end, rad * 0.85, low ? 4 : 6, low ? 2 : 3);
  }
  const g = merge(list);
  return paint(g, (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y + 0.07) / 0.75));
    const m = 0.5 + 0.5 * Math.sin(x * 19 + z * 17 + y * 27);
    const f = 0.74 + 0.36 * t + 0.07 * m;
    return [f, f * (0.97 + 0.04 * t), f * (0.95 + 0.03 * m)];
  });
}

/** The corals by shape: { brain, staghorn, table, fan, bush, tubes, leaf, finger }, each [full, simpler]. */
export const CORAL_SHAPES = ['brain', 'staghorn', 'table', 'fan', 'bush', 'tubes', 'leaf', 'finger'];
export function coralGeometries() {
  const make = { brain, staghorn, table, fan, bush, tubes, leaf, finger };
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
