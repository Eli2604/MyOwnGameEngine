import * as THREE from 'three';

/**
 * The bodies of the cars a city's traffic draws far and near (render/cityLife.js): shaped, not
 * boxes. Three families, each three meshes (instanced over every car of the family: three draws):
 *
 *  - paint: the body lofted along its length from rounded cross-sections (a profile of its
 *    belt line, bonnet, boot and bumpers; wheel arches cut through its foot over each axle; the
 *    roof over the glass), vertex coloured white where the paint is (the instance's colour) and
 *    near black where it is trim (the bumpers' lower band, the sills, the arches' linings);
 *  - glass: the glasshouse (screen, side windows, rear window) as a loft of its own;
 *  - detail: what is not paint, in its own colours: the tyres, the rims and hubs, lamps (head,
 *    tail), the grille, mirrors, the number plates.
 *
 * Families: 'sedan' (a car; a police car; an SUV, scaled taller), 'van', 'bus' (a bus; a fire
 * engine). Each is built at its base size (FAMILY_SIZE: length, width, height in metres, the
 * frame x forward, y up from the road, z across) and scaled per car to its kind's size.
 *
 *   const parts = carFamily('sedan')   // { paint, glass, detail } BufferGeometry each (cached)
 */
export const FAMILY_SIZE = { sedan: [4.4, 1.8, 1.45], van: [5.4, 2.0, 2.3], bus: [12, 2.5, 3.1] };
/** The family a traffic kind is drawn with. */
export const FAMILY_OF = { car: 'sedan', police: 'sedan', suv: 'sedan', van: 'van', bus: 'bus', fire: 'bus' };

const lerpKeys = (keys, x) => {
  if (x <= keys[0][0]) return keys[0][1];
  for (let k = 1; k < keys.length; k++)
    if (x <= keys[k][0]) {
      const [x0, a] = keys[k - 1], [x1, b] = keys[k];
      return a + ((b - a) * (x - x0)) / (x1 - x0);
    }
  return keys[keys.length - 1][1];
};

/**
 * A loft: stations along x ({ x, y0, y1, hw0, hw1, r }: the section's foot and top, its half width
 * at the foot and at the top, its corners' radius as a share of the smaller of its height and half
 * width), each a rounded trapezoid of 4·arc points; closed at both ends. color(x, y, z, ny) → [r, g, b].
 */
export function loft(stations, color, arc = 4) {
  const ring = [];
  const pos = [];
  const col = [];
  const idx = [];
  for (const s of stations) {
    const h = Math.max(1e-3, s.y1 - s.y0);
    const rr = (s.r ?? 0.3) * Math.min(h / 2, s.hw1, s.hw0);
    // (the corners: bottom right, top right, top left, bottom left; each a quarter arc)
    const corners = [
      [s.hw0 - rr, s.y0 + rr, -Math.PI / 2],
      [s.hw1 - rr, s.y1 - rr, 0],
      [-s.hw1 + rr, s.y1 - rr, Math.PI / 2],
      [-s.hw0 + rr, s.y0 + rr, Math.PI],
    ];
    const pts = [];
    for (const [cz, cy, a0] of corners)
      for (let k = 0; k <= arc; k++) {
        const a = a0 + (k / arc) * (Math.PI / 2);
        pts.push([cz + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
    ring.push(pts.map(([z, y]) => [s.x, y, z]));
  }
  const n = ring[0].length;
  for (const pts of ring)
    for (const [x, y, z] of pts) {
      pos.push(x, y, z);
      col.push(...color(x, y, z));
    }
  for (let s = 0; s + 1 < ring.length; s++)
    for (let k = 0; k < n; k++) {
      const a = s * n + k, b = s * n + ((k + 1) % n), c = (s + 1) * n + ((k + 1) % n), d = (s + 1) * n + k;
      idx.push(a, d, c, a, c, b);
    }
  // the end caps (a fan about each end section's middle)
  for (const [s, flip] of [[0, true], [ring.length - 1, false]]) {
    const c = pos.length / 3;
    const st = stations[s];
    const cy = (st.y0 + st.y1) / 2;
    pos.push(st.x, cy, 0);
    col.push(...color(st.x, cy, 0));
    for (let k = 0; k < n; k++) {
      const a = s * n + k, b = s * n + ((k + 1) % n);
      if (flip) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Geometries merged into one (position, normal, color; each indexed or not). */
export function merge(list) {
  const pos = [], nrm = [], col = [], idx = [];
  for (const g0 of list) {
    const g = g0.index ? g0 : g0;
    const base = pos.length / 3;
    const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array;
    for (let i = 0; i < P.length; i++) {
      pos.push(P[i]);
      nrm.push(N[i]);
      col.push(C[i]);
    }
    if (g.index) for (const i of g.index.array) idx.push(base + i);
    else for (let i = 0; i < P.length / 3; i++) idx.push(base + i);
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  m.setIndex(idx);
  return m;
}

/** A primitive in one colour, moved and turned into place. */
export function part(geo, rgb, at = [0, 0, 0], rot = null) {
  if (rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
  geo.translate(...at);
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}

/** A wheel: the tyre (rounded shoulders), the rim's face recessed in it, the hub; its axis along z. */
export function wheel(x, z, r, w, rimColor = [0.62, 0.63, 0.66]) {
  const side = Math.sign(z);
  const tyre = part(new THREE.CylinderGeometry(r, r, w, 22, 1, true), [0.05, 0.05, 0.055], [x, r, z], [Math.PI / 2, 0, 0]);
  const wall = (s) => part(new THREE.RingGeometry(r * 0.66, r * 0.98, 22), [0.06, 0.06, 0.065], [x, r, z + (s * w) / 2], [0, s > 0 ? 0 : Math.PI, 0]);
  const rim = part(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.02, 16), rimColor, [x, r, z + side * (w / 2 - 0.03)], [Math.PI / 2, 0, 0]);
  const hub = part(new THREE.CylinderGeometry(r * 0.16, r * 0.2, 0.05, 10), rimColor.map((v) => v * 0.7), [x, r, z + side * (w / 2 - 0.0)], [Math.PI / 2, 0, 0]);
  // (the spokes: five dark slots between them, as a ring of thin boxes on the rim's face)
  const spokes = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const b = new THREE.BoxGeometry(r * 0.12, r * 0.4, 0.012);
    b.rotateZ(a);
    b.translate(Math.cos(a + Math.PI / 2) * r * 0.36, Math.sin(a + Math.PI / 2) * r * 0.36, 0);
    spokes.push(part(b, [0.12, 0.12, 0.13], [x, r, z + side * (w / 2 - 0.018)]));
  }
  return [tyre, wall(1), wall(-1), rim, hub, ...spokes];
}

export const box = (sx, sy, sz, rgb, at) => part(new THREE.BoxGeometry(sx, sy, sz), rgb, at);
const LAMP = [1.0, 0.97, 0.88], TAIL = [0.62, 0.04, 0.03], TRIM = [0.06, 0.06, 0.065], PLATE = [0.9, 0.9, 0.86], AMBER = [0.95, 0.5, 0.08];

/** The sedan: bonnet, glasshouse, boot; arches over both axles. */
function sedan() {
  const L = 2.2, axle = 1.35, wr = 0.33, arch = 0.42;
  const top = [[-2.22, 0.66], [-2.15, 0.86], [-1.9, 0.95], [-1.6, 0.97], [0.9, 0.97], [1.3, 0.9], [1.9, 0.8], [2.15, 0.7], [2.22, 0.62]];
  const hw = [[-2.22, 0.76], [-2.12, 0.86], [-1.8, 0.9], [1.8, 0.9], [2.12, 0.85], [2.22, 0.76]];
  const foot = (x) => {
    let y = lerpKeys([[-2.22, 0.42], [-2.15, 0.3], [-1.95, 0.27], [1.95, 0.27], [2.15, 0.32], [2.22, 0.44]], x);
    for (const c of [-axle, axle]) if (Math.abs(x - c) < arch) y = Math.max(y, wr + Math.sqrt(arch * arch - (x - c) ** 2) * 0.92);
    return y;
  };
  const xs = [-2.22, -2.15, -2.0, -1.85];
  for (const c of [-axle, axle]) for (let k = -6; k <= 6; k++) xs.push(c + (k / 6) * arch * 0.995);
  xs.push(-0.6, 0, 0.6, 1.85, 2.0, 2.15, 2.22);
  xs.sort((a, b) => a - b);
  const paintCol = (x, y, z) => {
    if (Math.abs(x) > 1.95 && y < 0.46) return TRIM; // (the bumpers' lower band)
    if (y < 0.36) return [0.12, 0.12, 0.12]; // (the sills)
    for (const c of [-axle, axle]) if (Math.abs(x - c) < arch && y < foot(x) + 0.03 && Math.abs(z) < 0.86) return [0.03, 0.03, 0.03];
    return [1, 1, 1];
  };
  const body = loft(xs.map((x) => ({ x, y0: foot(x), y1: lerpKeys(top, x), hw0: lerpKeys(hw, x) - 0.04, hw1: lerpKeys(hw, x), r: 0.45 })), paintCol);
  // the roof over the glass
  const roof = loft([-1.12, -1.0, 0.0, 0.3, 0.38].map((x, k, a) => ({ x, y0: 1.37, y1: k === 0 || k === a.length - 1 ? 1.39 : 1.445, hw0: 0.715, hw1: 0.67, r: 0.6 })), () => [1, 1, 1]);
  const glass = loft(
    [
      { x: -1.62, y0: 0.95, y1: 0.98, hw0: 0.86, hw1: 0.85 },
      { x: -1.12, y0: 0.95, y1: 1.39, hw0: 0.865, hw1: 0.7 },
      { x: 0.32, y0: 0.95, y1: 1.43, hw0: 0.87, hw1: 0.71 },
      { x: 1.02, y0: 0.95, y1: 1.06, hw0: 0.875, hw1: 0.8 },
      { x: 1.26, y0: 0.93, y1: 0.96, hw0: 0.86, hw1: 0.85 },
    ].map((s) => ({ ...s, r: 0.25 })),
    () => [1, 1, 1],
  );
  const det = [];
  for (const x of [-axle, axle]) for (const s of [-1, 1]) det.push(...wheel(x, s * 0.79, wr, 0.22));
  for (const s of [-1, 1]) {
    det.push(box(0.05, 0.11, 0.3, LAMP, [2.19, 0.71, s * 0.58]));
    det.push(box(0.05, 0.05, 0.08, AMBER, [2.18, 0.64, s * 0.74]));
    det.push(box(0.05, 0.12, 0.34, TAIL, [-2.19, 0.84, s * 0.56]));
    // the mirror on its arm, the B pillar's dark strip, the door's handle line
    det.push(box(0.16, 0.1, 0.12, TRIM, [0.98, 1.02, s * 0.95]));
    det.push(box(0.12, 0.42, 0.012, TRIM, [-0.36, 1.17, s * 0.8]));
    det.push(box(1.9, 0.008, 0.006, [0.2, 0.2, 0.21], [-0.2, 0.86, s * 0.905]));
  }
  det.push(box(0.05, 0.16, 0.7, TRIM, [2.2, 0.56, 0]));
  det.push(box(0.03, 0.11, 0.48, PLATE, [2.23, 0.42, 0]));
  det.push(box(0.03, 0.11, 0.48, PLATE, [-2.23, 0.58, 0]));
  return { paint: merge([body, roof]), glass, detail: merge(det) };
}

/** The van: a tall box with a sloping nose, the cab's windows, arches. */
function van() {
  const axle = [-1.75, 1.75], wr = 0.36, arch = 0.46;
  const top = [[-2.72, 2.1], [-2.65, 2.25], [1.55, 2.25], [1.75, 2.2], [2.3, 1.22], [2.62, 1.08], [2.72, 0.9]];
  const hw = [[-2.72, 0.94], [-2.6, 1.0], [2.5, 1.0], [2.72, 0.92]];
  const foot = (x) => {
    let y = lerpKeys([[-2.72, 0.45], [-2.62, 0.33], [2.6, 0.33], [2.72, 0.45]], x);
    for (const c of axle) if (Math.abs(x - c) < arch) y = Math.max(y, wr + Math.sqrt(arch * arch - (x - c) ** 2) * 0.92);
    return y;
  };
  const xs = [-2.72, -2.65, -2.5];
  for (const c of axle) for (let k = -6; k <= 6; k++) xs.push(c + (k / 6) * arch * 0.995);
  xs.push(-0.5, 0.5, 1.55, 1.75, 2.0, 2.3, 2.5, 2.62, 2.72);
  xs.sort((a, b) => a - b);
  const col = (x, y, z) => {
    if (Math.abs(x) > 2.5 && y < 0.55) return TRIM;
    if (y < 0.4) return [0.12, 0.12, 0.12];
    for (const c of axle) if (Math.abs(x - c) < arch && y < foot(x) + 0.03 && Math.abs(z) < 0.96) return [0.03, 0.03, 0.03];
    return [1, 1, 1];
  };
  const paint = loft(xs.map((x) => ({ x, y0: foot(x), y1: lerpKeys(top, x), hw0: lerpKeys(hw, x) - 0.02, hw1: lerpKeys(hw, x) - 0.02, r: 0.25 })), col);
  // the cab's glass: its side windows and the screen down the nose (just proud of the paint)
  const gx = [0.95, 1.55, 1.75, 2.0, 2.28];
  const glass = loft(gx.map((x) => ({ x, y0: 1.25, y1: Math.min(2.05, lerpKeys(top, x) + 0.01), hw0: lerpKeys(hw, x) - 0.01, hw1: lerpKeys(hw, x) - 0.01, r: 0.2 })), () => [1, 1, 1]);
  const det = [];
  for (const x of axle) for (const s of [-1, 1]) det.push(...wheel(x, s * 0.86, wr, 0.24));
  for (const s of [-1, 1]) {
    det.push(box(0.05, 0.14, 0.3, LAMP, [2.69, 0.95, s * 0.68]));
    det.push(box(0.05, 0.3, 0.14, TAIL, [-2.74, 1.0, s * 0.86]));
    det.push(box(0.16, 0.22, 0.1, TRIM, [1.6, 1.55, s * 1.06]));
  }
  det.push(box(0.05, 0.2, 0.9, TRIM, [2.71, 0.72, 0]));
  det.push(box(0.03, 0.11, 0.5, PLATE, [2.74, 0.5, 0]));
  det.push(box(0.03, 0.11, 0.5, PLATE, [-2.74, 0.6, 0]));
  // the rear doors' seam
  det.push(box(0.012, 1.6, 0.012, TRIM, [-2.735, 1.3, 0]));
  return { paint, glass, detail: det.length ? merge(det) : null };
}

/** The bus: a long rounded box, a band of windows the length of it, the screen in front. */
function bus() {
  const axle = [-3.6, 4.0], wr = 0.5, arch = 0.62;
  const foot = (x) => {
    let y = 0.36;
    for (const c of axle) if (Math.abs(x - c) < arch) y = Math.max(y, wr + Math.sqrt(arch * arch - (x - c) ** 2) * 0.92);
    return y;
  };
  const xs = [-6, -5.92, -5.7];
  for (const c of axle) for (let k = -6; k <= 6; k++) xs.push(c + (k / 6) * arch * 0.995);
  xs.push(-1.5, 0, 1.5, 5.7, 5.92, 6);
  xs.sort((a, b) => a - b);
  const col = (x, y, z) => {
    if (y < 0.48) return [0.1, 0.1, 0.1];
    for (const c of axle) if (Math.abs(x - c) < arch && y < foot(x) + 0.03 && Math.abs(z) < 1.2) return [0.03, 0.03, 0.03];
    return [1, 1, 1];
  };
  const end = (x) => (Math.abs(x) > 5.95 ? 0.06 : 0);
  const paint = loft(xs.map((x) => ({ x, y0: foot(x), y1: 3.05 - end(x), hw0: 1.24 - end(x), hw1: 1.2 - end(x), r: 0.35 })), col);
  const glass = loft([-5.75, -5.6, 5.6, 5.94, 6.0].map((x, k) => ({ x, y0: k === 4 ? 1.0 : 1.3, y1: k === 4 ? 2.75 : 2.65, hw0: k === 4 ? 1.15 : 1.245, hw1: k === 4 ? 1.12 : 1.205, r: 0.2 })), () => [1, 1, 1]);
  const det = [];
  for (const x of axle) for (const s of [-1, 1]) det.push(...wheel(x, s * 1.02, wr, 0.3));
  for (const s of [-1, 1]) {
    det.push(box(0.05, 0.16, 0.32, LAMP, [6.0, 0.75, s * 0.85]));
    det.push(box(0.05, 0.4, 0.16, TAIL, [-6.0, 1.0, s * 1.05]));
    // the window pillars along the band
    for (let x = -5; x <= 5; x += 1.25) det.push(box(0.07, 1.34, 0.01, TRIM, [x, 1.98, s * 1.255]));
  }
  det.push(box(0.04, 0.12, 0.5, PLATE, [6.02, 0.55, 0]));
  return { paint, glass, detail: merge(det) };
}

const cache = new Map();
/** A family's three geometries (built once). */
export function carFamily(name) {
  if (!cache.has(name)) cache.set(name, name === 'van' ? van() : name === 'bus' ? bus() : sedan());
  return cache.get(name);
}
