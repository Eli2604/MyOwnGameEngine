/**
 * The helicopter drawn (ai/helicopter.js flies it): a utility helicopter of the Black Hawk's kind,
 * modelled, not boxed:
 *
 *  - the fuselage a loft of rounded sections (superellipses, nose to the boom's root: the nose, the
 *    raked windscreen, the cabin's flat sides, the belly, the taper aft), painted with panel lines,
 *    rivet rows and access panels (a texture of its own, made here: no file) and grime low down;
 *    lined inside; open where its doors are (the men are seen in it) and glazed where the cockpit is
 *    (the glass cut out of the same surface: windscreen, side windows; cracked white once shot);
 *  - a sliding door each side (a piece of the same surface, its window in it) on its rails;
 *  - the two engines on the roof in their cowlings either side of the gearbox fairing, intakes in
 *    front, the exhausts turned out; the mast, the hub with its blade grips;
 *  - the main rotor: four tapered blades with swept tips; spinning, a blur disc (darker at the
 *    tips' path, its four smears turning with it) in their place, the blades themselves seen again
 *    as it slows;
 *  - the tail boom tapering aft with its joints, the swept fin, the stabilator, the tail rotor on
 *    the fin's right (its own blur disc at speed);
 *  - skids on bent cross tubes, steps, the navigation lights and the beacon, antennas;
 *  - the pintle machine gun in each door; an armed one's stub wings, pods, rails and turret.
 *
 * Frame: front +x, up +y, right +z, skids on y = 0 (the same as models/vehicleZones.js
 * VEHICLE_ZONES.helicopter); poseHeli sets the group's matrix from the helicopter's axes (heliAxes:
 * makeBasis), so the zones, the seats and the mesh agree. Every helicopter of the game is drawn with
 * it (render/helis.js: the world's; rig/heli.js the rig's).
 *
 *   const m = buildHeliMesh({ color, arms, detail });   // arms: h.arms (ai/heliArms.js); detail 0..2 (segments)
 *   scene.add(m.group);
 *   poseHeli(m, heli);   // every frame: where, attitude, rotors (blades or blur), doors, guns, what is shot away
 *   m.parts               // { fuselage, liner, glass, doors, engines, rotor, blades, disc, tail, fin, tailRotor, tailDisc, skids, … }
 *   m.dispose();
 */
import * as THREE from 'three';
import { heliAxes, DOOR, HELI, BOOM_ROOT } from '../ai/helicopter.js';
import { MOUNT } from '../ai/heliArms.js';

const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;

// ------------------------------------------------------------------ the fuselage's lines

/**
 * The fuselage's sections, nose to the boom's root: x, the bottom and the top (y), the half width,
 * the roundness (a superellipse's exponent: 2 an ellipse, higher squarer). Between them smooth.
 */
export const FUSELAGE = [
  { x: 4.78, yb: 1.02, yt: 1.2, w: 0.1, n: 2.2 },
  { x: 4.66, yb: 0.84, yt: 1.42, w: 0.42, n: 2.3 },
  { x: 4.45, yb: 0.72, yt: 1.62, w: 0.68, n: 2.5 },
  { x: 4.1, yb: 0.64, yt: 1.92, w: 0.88, n: 2.7 },
  { x: 3.6, yb: 0.6, yt: 2.22, w: 1.0, n: 2.9 },
  { x: 3.0, yb: 0.57, yt: 2.38, w: 1.08, n: 3.1 },
  { x: 2.2, yb: 0.55, yt: 2.44, w: 1.13, n: 3.3 },
  { x: 1.0, yb: 0.55, yt: 2.45, w: 1.16, n: 3.4 },
  { x: -1.0, yb: 0.56, yt: 2.45, w: 1.16, n: 3.4 },
  { x: -2.05, yb: 0.62, yt: 2.43, w: 1.12, n: 3.2 },
  { x: -2.55, yb: 0.95, yt: 2.41, w: 0.86, n: 2.8 },
  { x: -3.05, yb: 1.55, yt: 2.36, w: 0.5, n: 2.4 },
];
const X_NOSE = FUSELAGE[0].x, X_TAIL = FUSELAGE.at(-1).x;
/** The section at x (smoothstep between the stations). */
export function sectionAt(x) {
  const S = FUSELAGE;
  if (x >= S[0].x) return S[0];
  if (x <= S.at(-1).x) return S.at(-1);
  let k = 0;
  while (S[k + 1].x > x) k++;
  const a = S[k], b = S[k + 1];
  let u = (a.x - x) / (a.x - b.x);
  u = u * u * (3 - 2 * u) * 0.5 + u * 0.5; // (half smoothstep: no flat spots at the stations)
  return { x, yb: lerp(a.yb, b.yb, u), yt: lerp(a.yt, b.yt, u), w: lerp(a.w, b.w, u), n: lerp(a.n, b.n, u) };
}
const se = (c, n) => Math.sign(c) * Math.abs(c) ** (2 / n);
/** A point of the fuselage's skin: at x, angle a round it (0 the right side's middle, π/2 the top), `off` m out. */
export function skinAt(x, a, off = 0) {
  const s = sectionAt(x);
  const yc = (s.yb + s.yt) / 2, h = (s.yt - s.yb) / 2;
  const z = (s.w + off) * se(Math.cos(a), s.n), y = yc + (h + off) * se(Math.sin(a), s.n);
  return [x, y, z];
}

/** The door openings (x along, y up) and the cockpit's glass: where the skin is cut. */
const DOOR_Y = [HELI.floor + 0.02, 2.25];
const inDoor = (x, y) => x > DOOR.opening[0] - 1e-3 && x < DOOR.opening[1] + 1e-3 && y > DOOR_Y[0] - 1e-3 && y < DOOR_Y[1] + 1e-3;
const inGlass = (x, y, z) => x > 2.25 && x < 4.5 && y > 1.32 && (x > 3.4 || y < 2.3) && !(x > 4.42 && y < 1.5) && !(x < 2.4 && Math.abs(z) < 0.6);

/** The skin's stations along x (the cuts' edges among them) and its angles round (the door's edges among them). */
function stations(detail) {
  const step = [0.36, 0.22, 0.14][detail];
  const must = [X_NOSE, 4.66, 4.45, 4.1, 3.6, 3.4, 3.0, 2.25, 2.2, 1.0, DOOR.opening[1], DOOR.opening[0], -1.0, -2.05, -2.55, X_TAIL];
  const xs = new Set(must.map((x) => +x.toFixed(3)));
  for (let x = X_TAIL; x < X_NOSE; x += step) xs.add(+x.toFixed(3));
  return [...xs].sort((a, b) => b - a);
}
function angles(detail) {
  const n = [28, 44, 64][detail];
  const out = new Set();
  for (let i = 0; i < n; i++) out.add(+((i / n) * Math.PI * 2).toFixed(4));
  // (the door's top and bottom edges on the cabin's section: its sides cut along a ring line)
  const c = sectionAt(0.9), yc = (c.yb + c.yt) / 2, h = (c.yt - c.yb) / 2;
  for (const y of DOOR_Y) {
    const sv = clamp((y - yc) / h, -1, 1);
    const a = Math.asin(Math.sign(sv) * Math.abs(sv) ** (c.n / 2));
    for (const q of [a, Math.PI - a]) out.add(+(((q % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).toFixed(4));
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * The fuselage's skin as three geometries: the paint (outside), the liner (the same faces seen
 * from inside), the glass (the cockpit's). uv: x along it (u), the angle round (v); for the panel
 * texture (paintTexture: its own frame).
 */
export function fuselageGeometry(detail = 1) {
  const xs = stations(detail), as = angles(detail);
  const nA = as.length;
  const pos = [], uv = [];
  for (const x of xs)
    for (let j = 0; j <= nA; j++) {
      const a = j < nA ? as[j] : Math.PI * 2;
      pos.push(...skinAt(x, a));
      uv.push((x - X_TAIL) / (X_NOSE - X_TAIL), a / (Math.PI * 2));
    }
  const paint = [], glass = [];
  const V = (i, j) => i * (nA + 1) + j;
  const P = (k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < nA; j++) {
      const q = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)];
      const c = q.map(P).reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
      if (inDoor(c[0], c[1]) && Math.abs(c[2]) > 0.5) continue;
      // (wound so the faces look out: x runs nose to tail, the angle from the right side over the top)
      const tri = [q[0], q[2], q[1], q[0], q[3], q[2]];
      (inGlass(c[0], c[1], c[2]) ? glass : paint).push(...tri);
    }
  const make = (idx, flip = false) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const ix = flip ? idx.slice() : idx;
    if (flip) for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  };
  return { paint: make(paint), liner: make(paint, true), glass: make(glass), stations: xs, angles: as };
}

/**
 * A piece of the skin (a sliding door): x0…x1 along, a0…a1 round, `off` m out, its vertices about
 * `origin`; holes: [[x0, x1, y0, y1]] left open (a window). uv as the fuselage's.
 */
function skinPatch(x0, x1, a0, a1, off, origin, holes = [], nx = 8, na = 10) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= na; j++) {
      const x = lerp(x0, x1, i / nx), a = lerp(a0, a1, j / na);
      const p = skinAt(x, a, off);
      pos.push(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      uv.push((x - X_TAIL) / (X_NOSE - X_TAIL), a / (Math.PI * 2));
    }
  const V = (i, j) => i * (na + 1) + j;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < na; j++) {
      const xm = lerp(x0, x1, (i + 0.5) / nx), am = lerp(a0, a1, (j + 0.5) / na);
      const ym = skinAt(xm, am)[1];
      if (holes.some(([h0, h1, y0, y1]) => xm > h0 && xm < h1 && ym > y0 && ym < y1)) continue;
      const q = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)];
      // (x runs forward here: wound the other way round from the fuselage's, its faces out on either side)
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ the paint: panel lines, rivets, grime

/** The u (along) of an x, the v (round) of an angle: the panel texture's frame. */
const U = (x) => (x - X_TAIL) / (X_NOSE - X_TAIL);
const Vr = (a) => a / (Math.PI * 2);
/**
 * The paint's texture (grey: × the paint colour; its own height for the bump): the skin's panels
 * (joints along the stations and round it), rivet rows beside them, access panels and hatches,
 * the doors' and the cockpit doors' seams, a faint mottle, grime and exhaust soot. W × H texels
 * over the whole skin (u along, v round). A DataTexture: made the same in node.
 */
export function paintTexture(W = 1024, H = 512) {
  const d = new Uint8Array(W * H * 4);
  const g = new Float32Array(W * H).fill(1);
  const put = (i, j, v) => {
    const x = ((i % W) + W) % W, y = ((j % H) + H) % H;
    g[y * W + x] = Math.min(g[y * W + x], v);
  };
  const vline = (u, v0, v1, v = 0.42) => {
    const i = Math.round(u * W);
    for (let j = Math.round(v0 * H); j <= Math.round(v1 * H); j++) {
      put(i, j, v);
      put(i + 1, j, (v + 1) / 2);
      if (j % 7 === 0) put(i + 4, j, 0.72), put(i - 3, j, 0.72); // (the rivets beside it)
    }
  };
  const hline = (v, u0, u1, val = 0.42) => {
    const j = Math.round(v * H);
    for (let i = Math.round(u0 * W); i <= Math.round(u1 * W); i++) {
      put(i, j, val);
      put(i, j + 1, (val + 1) / 2);
      if (i % 9 === 0) put(i, j + 4, 0.74), put(i, j - 3, 0.74);
    }
  };
  const rect = (x0, x1, a0, a1, v = 0.5) => {
    vline(U(x0), Vr(a0), Vr(a1), v);
    vline(U(x1), Vr(a0), Vr(a1), v);
    hline(Vr(a0), U(x1), U(x0), v);
    hline(Vr(a1), U(x1), U(x0), v);
  };
  // the frames round it (each station a joint all the way round), the stringers along it
  for (const x of [4.45, 3.4, 2.2, 1.0, -1.05, -2.05, -2.6]) vline(U(x), 0, 1, x === 2.2 || x === -2.05 ? 0.36 : 0.48);
  for (const a of [0.42, 1.2, Math.PI - 1.2, Math.PI - 0.42, Math.PI + 0.55, Math.PI * 2 - 0.55]) hline(Vr(a), U(X_TAIL), U(4.45), 0.5);
  // the cabin doors' seams (each side), the cockpit doors', the hatches on the roof and low down
  for (const s of [1, -1]) {
    const A = (a) => (s > 0 ? (a + Math.PI * 2) % (Math.PI * 2) : Math.PI - a);
    rect(DOOR.opening[0] - 0.05, DOOR.opening[1] + 0.05, A(-0.68), A(0.78), 0.3);
    rect(2.3, 3.35, A(-0.55), A(0.2), 0.34);
    rect(-1.9, -1.2, A(-0.5), A(0.2), 0.45);
    rect(-0.9, -0.4, A(-0.95), A(-0.6), 0.45);
  }
  rect(-1.7, 1.2, 1.25, Math.PI - 1.25, 0.45);
  rect(1.4, 2.0, 1.3, Math.PI - 1.3, 0.48);
  // a faint mottle (paint touched up), grime low down and aft, soot under the exhausts
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mottle = new Float32Array(W * H);
  for (let b = 0; b < 60; b++) {
    const bx = rnd() * W, by = rnd() * H, br = 8 + rnd() * 40, bv = (rnd() - 0.5) * 0.08;
    for (let j = Math.floor(by - br / 2); j <= by + br / 2; j++)
      for (let i = Math.floor(bx - br); i <= bx + br; i++) {
        const r = Math.hypot(i - bx, (j - by) * 2) / br;
        if (r < 1) mottle[(((j % H) + H) % H) * W + (((i % W) + W) % W)] += bv * (1 - r * r);
      }
  }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const a = (j / H) * Math.PI * 2;
      const low = Math.max(0, -Math.sin(a)); // (the belly)
      const aft = clamp(1 - i / W / 0.35, 0, 1);
      let v = g[k] * (1 - 0.16 * low ** 1.5 - 0.06 * aft) + mottle[k];
      // soot streaks from the exhausts (aft of x −1.6, on the upper sides)
      if (i / W < U(-1.6) && Math.sin(a) > 0.35) v -= 0.12 * clamp((U(-1.6) - i / W) * 6, 0, 1) * (0.6 + 0.4 * Math.sin(i * 0.37) * Math.sin(j * 0.11)) * Math.sin(a);
      v += (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453 % 1) * 0.02;
      const c = clamp(v, 0, 1) * 255;
      d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = c;
      d[k * 4 + 3] = 255;
    }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  t.name = 'heli:panels';
  return t;
}
let PAINT_TEX = null;
const paintTex = () => (PAINT_TEX ??= paintTexture());

/** A rotor's blur (seen from its axis): faint, darker at the blades' tips' path, four smears that turn with it. */
function blurTexture(n = 4, S = 256) {
  const d = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S - 0.5, y = (j + 0.5) / S - 0.5;
      const r = Math.hypot(x, y) * 2;
      const a = Math.atan2(y, x);
      let al = 0;
      if (r < 1 && r > 0.06) {
        const smear = 0.55 + 0.45 * Math.max(0, Math.cos(n * a)) ** 6; // (the blades a little darker where they just were)
        al = (0.1 + 0.1 * r) * smear;
        if (r > 0.9) al += 0.22 * (1 - Math.abs(r - 0.955) / 0.05) ** 1.5 * (r < 1 ? 1 : 0); // (the tips' path)
        al *= clamp((1 - r) * 40, 0, 1); // (soft edge)
      }
      const k = (j * S + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 22;
      d[k + 3] = clamp(al, 0, 1) * 255;
    }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.name = 'heli:blur';
  return t;
}
let BLUR_TEX = null;
const blurTex = () => (BLUR_TEX ??= blurTexture());

// ------------------------------------------------------------------ the parts' shapes

/**
 * A rotor blade along +x from r0 to R: a thin cambered aerofoil (chord c, thickness 10 %), its tip
 * swept back and tapered (the Black Hawk's), twisted a little nose down out to the tip.
 */
export function bladeGeometry(r0, R, c, { sweep = 0.22, twist = 0.14, sections = 10 } = {}) {
  const foil = [];
  const N = 8;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const x = (1 - Math.cos(t * Math.PI)) / 2; // (chord fraction: front to back along the top)
    foil.push([x, 0.6 * 0.1 * (2.969 * Math.sqrt(x) - 1.26 * x - 3.516 * x * x + 2.843 * x ** 3 - 1.015 * x ** 4) + 0.02 * Math.sin(Math.PI * x)]);
  }
  for (let k = N - 1; k > 0; k--) {
    const [x, y] = foil[k];
    foil.push([x, -y + 0.04 * Math.sin(Math.PI * x)]);
  }
  const ring = foil.length;
  const pos = [], idx = [];
  const rs = [];
  for (let i = 0; i <= sections; i++) rs.push(lerp(r0, R * 0.92, i / sections));
  rs.push(R * 0.96, R);
  for (const r of rs) {
    const tip = clamp((r - R * 0.92) / (R * 0.08), 0, 1);
    const ch = c * (1 - 0.45 * tip);
    const back = sweep * tip * tip; // (the tip swept back: -z is aft of the leading edge)
    const tw = -twist * ((r - r0) / (R - r0));
    for (const [fx, fy] of foil) {
      const zc = -(fx - 0.25) * ch - back + (tip > 0 ? 0 : 0); // (the quarter chord on the axis)
      const yc = fy * ch;
      pos.push(r, yc * Math.cos(tw) + zc * Math.sin(tw), zc * Math.cos(tw) - yc * Math.sin(tw));
    }
  }
  for (let i = 0; i < rs.length - 1; i++)
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j, b = i * ring + ((j + 1) % ring), c2 = (i + 1) * ring + ((j + 1) % ring), d = (i + 1) * ring + j;
      idx.push(a, b, c2, a, c2, d);
    }
  // (the root and the tip closed)
  const cap = (i, flip) => {
    const c0 = pos.length / 3;
    let sx = 0, sy = 0, sz = 0;
    for (let j = 0; j < ring; j++) (sx += pos[(i * ring + j) * 3]), (sy += pos[(i * ring + j) * 3 + 1]), (sz += pos[(i * ring + j) * 3 + 2]);
    pos.push(sx / ring, sy / ring, sz / ring);
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j, b = i * ring + ((j + 1) % ring);
      flip ? idx.push(c0, b, a) : idx.push(c0, a, b);
    }
  };
  cap(0, false);
  cap(rs.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat plan (a fin, a stabilator) extruded `t` thick, its edges rounded a little. pts: [[a, b]] in its plane. */
function plate(pts, t) {
  const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.35, bevelSize: t * 0.3, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -t / 2);
  return g;
}

/** A tube along points (a skid, a cross tube). */
function tube(points, r, seg = 24, radial = 10) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2);
  return new THREE.TubeGeometry(c, seg, r, radial, false);
}

/** An engine's cowling: a lathe round x (front at +x), intake lip, the body, the tail cone to the exhaust. */
function cowlingGeometry(L, r) {
  const prof = [[0, 0.55], [0.04, 0.78], [0.12, 0.92], [0.3, 1], [0.7, 1], [0.86, 0.9], [0.97, 0.72], [1, 0.62]];
  const pts = prof.map(([u, k]) => new THREE.Vector2(k * r, (0.5 - u) * L));
  const g = new THREE.LatheGeometry(pts, 20);
  g.rotateZ(-Math.PI / 2); // (its axis along x, the front at +x)
  return g;
}

// ------------------------------------------------------------------ the tail

/**
 * The tail: the boom from x0 aft (tapering, with its joints), the swept fin, the stabilator and the
 * tail rotor (on the right of the fin, turning about z; its blur disc), the beacon, into `parent`,
 * everything shifted by -off (the detached piece has its origin at the break, BOOM_ROOT).
 * Returns { tailRotor, tailBlades, tailDisc, fin }.
 */
function tailParts(parent, mats, x0, off = [0, 0, 0]) {
  const at = (x, y, z) => [x - off[0], y - off[1], z - off[2]];
  const mesh = (geo, mat, p) => {
    const m = shadow(new THREE.Mesh(geo, mat));
    m.position.set(...p);
    parent.add(m);
    return m;
  };
  // the boom: 0.48 m round at the cabin (x -1.9), 0.24 m at the fin (x -9.3); a little oval (taller)
  const x1 = -9.3;
  const rAt = (x) => 0.48 + ((x + 1.9) / (x1 + 1.9)) * (0.24 - 0.48);
  const boom = mesh(new THREE.CylinderGeometry(rAt(x1), rAt(x0), x0 - x1, 20, 1), mats.paintPlain, at((x0 + x1) / 2, 2.05, 0));
  boom.rotation.z = Math.PI / 2; // (the narrow end aft: rotation.z +π/2 puts the cylinder's top at -x)
  boom.scale.set(1, 1.08, 1);
  // its joints (thin dark rings) and a fairing on top where the drive shaft runs
  for (const x of [x0 - 0.6, -4.6, -6.4, -8.0].filter((x) => x < x0 - 0.2)) {
    const ring = mesh(new THREE.CylinderGeometry(rAt(x) + 0.006, rAt(x) + 0.006, 0.025, 20, 1, true), mats.seam, at(x, 2.05, 0));
    ring.rotation.z = Math.PI / 2;
    ring.scale.set(1, 1, 1.08);
  }
  const shaft = mesh(new THREE.BoxGeometry(Math.max(0.1, x0 - x1 - 0.6), 0.1, 0.18), mats.paintPlain, at((x0 + x1) / 2 - 0.3, 2.05 + 0.4, 0));
  shaft.rotation.z = Math.atan2(rAt(x0) - rAt(x1), x0 - x1) * 0.9;
  // the fin: swept back, its top over the tail rotor, a tail wheel's strut under the boom's end
  const fin = mesh(plate([[0.55, 0], [-0.25, 0], [-1.05, 1.85], [-0.45, 1.85]], 0.16), mats.paintPlain, at(-9.0, 2.05, 0));
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), mats.metal, at(-8.7, 1.55, 0)).rotation.z = 0.25;
  mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 12), mats.tyre, at(-8.62, 1.15, 0)).rotation.x = Math.PI / 2;
  // the stabilator: a plank across at the boom's end, a little swept
  const stab = mesh(plate([[0.45, -1.5], [0.45, 1.5], [-0.35, 1.45], [-0.35, -1.45]], 0.07), mats.paintPlain, at(-8.45, 1.95, 0));
  stab.rotation.x = Math.PI / 2;
  // the beacon on the boom (red), the tail's white light
  mesh(new THREE.SphereGeometry(0.06, 8, 6), mats.red, at(-4.0, 2.05 + rAt(-4.0) + 0.04, 0));
  mesh(new THREE.SphereGeometry(0.04, 8, 6), mats.white, at(-9.55, 2.35, 0));
  // the tail rotor (on the right of the fin, turning about z), its blur disc
  const tailRotor = new THREE.Group();
  tailRotor.position.set(...at(-9.4, 3.15, 0.36));
  parent.add(tailRotor);
  const hub = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 12), mats.metal));
  hub.rotation.x = Math.PI / 2;
  tailRotor.add(hub);
  const tailBlades = [];
  const tb = bladeGeometry(0.12, 1.65, 0.22, { sweep: 0, twist: 0.1, sections: 4 });
  for (let i = 0; i < 4; i++) {
    const piv = new THREE.Group();
    piv.rotation.z = (i * Math.PI) / 2;
    const b = new THREE.Mesh(tb, mats.blade);
    b.rotation.x = Math.PI / 2; // (its chord in the rotor's plane: the blade's span along the pivot's +x)
    b.position.z = 0.06;
    piv.add(b);
    tailRotor.add(piv);
    tailBlades.push(piv);
  }
  const tailDisc = new THREE.Mesh(new THREE.CircleGeometry(1.65, 40), mats.tailDisc);
  tailDisc.position.z = 0.06;
  tailDisc.renderOrder = 2;
  tailRotor.add(tailDisc);
  return { tailRotor, tailBlades, tailDisc, fin, boom };
}

function heliMaterials(color) {
  const tex = paintTex();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.15, map: tex, bumpMap: tex, bumpScale: 0.6 });
  paint.name = 'heli:paint';
  return {
    paint,
    paintPlain: new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.96), roughness: 0.64, metalness: 0.15 }),
    seam: new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.45), roughness: 0.8, metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.8, metalness: 0.3 }),
    inside: new THREE.MeshStandardMaterial({ color: 0x3b3f38, roughness: 0.95, side: THREE.FrontSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0x7c8186, roughness: 0.4, metalness: 0.8 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x1f2123, roughness: 0.5, metalness: 0.25 }),
    bladeTip: new THREE.MeshStandardMaterial({ color: 0xb8a23a, roughness: 0.5, metalness: 0.2 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x23323c, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x1b1d1e, roughness: 0.7, metalness: 0.3 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x55524a, roughness: 0.9 }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.55, metalness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2010, emissiveIntensity: 1.6 }),
    green: new THREE.MeshStandardMaterial({ color: 0x003000, emissive: 0x20ff40, emissiveIntensity: 1.4 }),
    white: new THREE.MeshStandardMaterial({ color: 0x404040, emissive: 0xffffff, emissiveIntensity: 1.2 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    disc: new THREE.MeshBasicMaterial({ color: 0xffffff, map: blurTex(), transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }),
    tailDisc: new THREE.MeshBasicMaterial({ color: 0xffffff, map: blurTex(), transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }),
  };
}

/**
 * The tail boom broken off (ai/helicopter.js shed('tailBoom')): the boom aft of BOOM_ROOT, the fin,
 * the stabiliser and the tail rotor, as one group whose origin is the break. Posed by poseTail from
 * its debris entry ({ p, yaw, pitch, roll, tailAngle }: the helicopter's frame, at the break).
 */
export function buildTailMesh(color = '#4a5240') {
  const mats = heliMaterials(color);
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  const { tailRotor, tailDisc } = tailParts(g, mats, BOOM_ROOT[0], BOOM_ROOT);
  tailDisc.visible = false;
  const torn = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.85), mats.dark); // the torn end
  g.add(torn);
  g.userData.tailRotor = tailRotor;
  return g;
}
/** The detached tail where its debris entry says. */
export function poseTail(g, d) {
  const A = heliAxes(d.yaw, d.pitch, d.roll);
  g.matrix.makeBasis(_f.set(...A.f), _u.set(...A.u), _r.set(...A.r)).setPosition(d.p[0], d.p[1], d.p[2]);
  g.matrixWorldNeedsUpdate = true;
  if (g.userData.tailRotor) g.userData.tailRotor.rotation.z = d.tailAngle ?? 0;
}

// ------------------------------------------------------------------ the helicopter

export function buildHeliMesh({ color = '#4a5240', arms = null, detail = 1 } = {}) {
  detail = clamp(Math.round(detail), 0, 2);
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const body = new THREE.Group();
  group.add(body);
  const mats = heliMaterials(color);
  const box = (sx, sy, sz, x, y, z, mat = mats.paintPlain, parent = body) => {
    const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const cyl = (r0, r1, h, x, y, z, axis = 'y', mat = mats.paintPlain, parent = body, seg = 14) => {
    const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat));
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    else if (axis === 'z') m.rotation.x = Math.PI / 2;
    parent.add(m);
    return m;
  };
  const add = (geo, mat, p = [0, 0, 0], parent = body) => {
    const m = shadow(new THREE.Mesh(geo, mat));
    m.position.set(...p);
    parent.add(m);
    return m;
  };

  // --- the fuselage: its skin outside (painted, panel lines), inside (lined), the cockpit's glass
  const FG = fuselageGeometry(detail);
  const fuselage = add(FG.paint, mats.paint);
  fuselage.name = 'heli:fuselage';
  const liner = add(FG.liner, mats.inside);
  liner.castShadow = false;
  const glass = new THREE.Mesh(FG.glass, mats.glass);
  glass.name = 'heli:glass';
  glass.renderOrder = 1;
  body.add(glass);
  // the windscreen's posts and the frames between the panes (dark strips along the skin)
  const strip = (x0, a0, x1, a1, w = 0.05) => {
    const p0 = new THREE.Vector3(...skinAt(x0, a0, 0.012)), p1 = new THREE.Vector3(...skinAt(x1, a1, 0.012));
    const L = p0.distanceTo(p1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, w, 0.03), mats.frame);
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), p1.clone().sub(p0).normalize());
    body.add(m);
    return m;
  };
  strip(4.42, Math.PI / 2, 3.42, Math.PI / 2, 0.06); // (the centre post)
  for (const s of [1, -1]) {
    const A = (a) => (s > 0 ? a : Math.PI - a);
    strip(4.4, A(0.95), 3.4, A(1.25), 0.07); // (the windscreen's side posts)
    strip(3.4, A(1.25), 3.4, A(-0.05)); // (between the windscreen and the cockpit door's window)
    strip(2.3, A(1.15), 2.3, A(-0.1));
    strip(3.4, A(-0.08), 2.3, A(-0.1)); // (the sills)
    strip(3.4, A(1.25), 2.3, A(1.16));
  }
  // inside: the deck, the benches, the cockpit's seats, its panel and glare shield, the bulkhead
  const F = HELI.floor;
  box(4.0, 0.06, 2.0, 0.05, F + 0.03, 0, mats.inside); // the deck
  for (const s of [-1, 1]) box(2.0, 0.08, 0.45, -0.75, F + 0.42, s * 0.55, mats.seat);
  box(0.4, 0.8, 1.9, -1.8, F + 0.4, 0, mats.seat); // the rear bench's back
  box(0.08, 0.6, 1.9, 2.15, F + 0.3, 0, mats.inside); // (the bulkhead behind the pilots, low: they are seen from the cabin)
  for (const s of [-1, 1]) {
    box(0.55, 0.1, 0.5, 2.95, F + 0.38, s * 0.5, mats.seat);
    box(0.1, 0.65, 0.5, 2.62, F + 0.72, s * 0.5, mats.seat); // (its back)
  }
  box(0.45, 0.32, 1.7, 3.75, 1.28, 0, mats.dark); // the instrument panel
  box(0.35, 0.05, 1.75, 3.85, 1.46, 0, mats.dark); // the glare shield
  box(0.5, 0.35, 0.35, 3.25, F + 0.2, 0, mats.dark); // the console between the seats

  // --- the engines either side of the gearbox's fairing, on the roof; the mast, the hub
  const engines = [];
  const cowl = cowlingGeometry(2.6, 0.36);
  for (const s of [-1, 1]) {
    const e = add(cowl, mats.paintPlain, [-0.45, 2.66, s * 0.56]);
    e.scale.set(1, 0.95, 1);
    engines.push(e);
    // the intake (dark, in its lip), the exhaust turned out and aft (sooty)
    const intake = add(new THREE.CircleGeometry(0.19, 16), mats.dark, [0.86, 2.66, s * 0.56]);
    intake.rotation.y = Math.PI / 2;
    const ex = add(new THREE.CylinderGeometry(0.17, 0.2, 0.55, 14, 1, true), mats.exhaust, [-1.85, 2.72, s * 0.76]);
    ex.rotation.z = Math.PI / 2;
    ex.rotation.y = s * 0.45;
    // a seam along its cowling, the access door's lines
    box(1.6, 0.02, 0.02, -0.5, 2.98, s * 0.56, mats.seam);
  }
  // the gearbox's fairing (the doghouse) between them, up to the mast
  const fair = add(cowlingGeometry(2.0, 0.42), mats.paintPlain, [0.4, 2.52, 0]);
  fair.scale.set(1, 1.0, 1.15);
  cyl(0.15, 0.2, 0.75, 0, 3.2, 0, 'y', mats.metal);
  // antennas, steps, the navigation lights
  box(0.5, 0.02, 0.1, 1.9, 2.5, 0, mats.dark).rotation.z = 0.5;
  box(0.02, 0.5, 0.2, -1.4, 0.35, 0, mats.dark).rotation.z = -0.4;
  for (const s of [-1, 1]) {
    box(0.32, 0.03, 0.14, 2.75, 0.52, s * 1.14, mats.metal); // (the cockpit's step)
    add(new THREE.SphereGeometry(0.05, 8, 6), s > 0 ? mats.green : mats.red, skinAt(-0.6, s > 0 ? 1.05 : Math.PI - 1.05, 0.03));
  }

  // --- tail boom, fin, stabilator, the tail rotor (tailParts); and the stub left at the boom's
  // root when it is shot through (the rest falls away: buildTailMesh, render/helis.js)
  const tail = new THREE.Group();
  body.add(tail);
  const { tailRotor, tailBlades, tailDisc, fin } = tailParts(tail, mats, -1.9);
  const stub = cyl(0.42, 0.48, -1.9 - BOOM_ROOT[0] + 0.1, (BOOM_ROOT[0] - 1.9) / 2, BOOM_ROOT[1], 0, 'x', mats.paintPlain);
  stub.visible = false;
  const ragged = box(0.12, 0.9, 0.9, BOOM_ROOT[0], BOOM_ROOT[1], 0, mats.dark); // the torn end
  ragged.visible = false;

  // --- the main rotor: the hub with its grips, four blades (yellow tips); the blur disc when it turns fast
  const rotor = new THREE.Group();
  rotor.position.set(0, 3.62, 0);
  body.add(rotor);
  cyl(0.42, 0.36, 0.24, 0, 0, 0, 'y', mats.metal, rotor, 16);
  cyl(0.12, 0.16, 0.3, 0, 0.24, 0, 'y', mats.metal, rotor);
  const bladeGeo = bladeGeometry(0.55, HELI.rotorR, 0.53, { sections: [5, 9, 14][detail] });
  const tipGeo = new THREE.BoxGeometry(0.3, 0.035, 0.36);
  const blades = [];
  for (let i = 0; i < HELI.blades; i++) {
    const piv = new THREE.Group();
    piv.rotation.y = (i * 2 * Math.PI) / HELI.blades;
    const b = shadow(new THREE.Mesh(bladeGeo, mats.blade));
    piv.add(b);
    const grip = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.2), mats.metal));
    grip.position.set(0.5, 0, 0);
    piv.add(grip);
    const tip = new THREE.Mesh(tipGeo, mats.bladeTip);
    tip.position.set(HELI.rotorR * 0.9, 0.012, -0.05);
    piv.add(tip);
    rotor.add(piv);
    blades.push(piv);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(HELI.rotorR, 64).rotateX(-Math.PI / 2), mats.disc);
  disc.renderOrder = 2;
  rotor.add(disc);

  // --- skids on bent cross tubes
  const skids = [];
  for (const s of [-1, 1]) {
    const z = s * 1.3;
    skids.push(add(tube([[-1.9, 0.07, z], [0, 0.07, z], [2.35, 0.07, z], [2.7, 0.16, z], [2.86, 0.36, z]], 0.055, 32), mats.metal));
    for (const x of [-1.05, 1.55]) skids.push(add(tube([[x, 0.07, z], [x, 0.38, s * 1.22], [x, 0.56, s * 0.9], [x, 0.6, s * 0.5]], 0.05, 10, 8), mats.metal));
  }

  // --- the sliding doors (a piece of the skin each side, its window in it), their rails; the door guns
  const doors = {};
  const guns = {};
  const [d0, d1] = DOOR.opening;
  const c = sectionAt((d0 + d1) / 2), yc = (c.yb + c.yt) / 2, h = (c.yt - c.yb) / 2;
  const aOf = (y) => {
    const sv = clamp((y - yc) / h, -1, 1);
    return Math.asin(Math.sign(sv) * Math.abs(sv) ** (c.n / 2));
  };
  const aLo = aOf(DOOR_Y[0] - 0.02), aHi = aOf(DOOR_Y[1] + 0.03);
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const A = (a) => (s > 0 ? a : Math.PI - a);
    const mid = [(d0 + d1) / 2, 1.5, 0];
    const win = [[0.55, 1.35, 1.5, 2.08]];
    const geo = skinPatch(d0 - 0.02, d1 + 0.02, s > 0 ? aLo : A(aHi), s > 0 ? aHi : A(aLo), 0.035, mid, win, 10, 12);
    const d = shadow(new THREE.Mesh(geo, mats.paint));
    d.position.set(...mid);
    body.add(d);
    d.userData.x0 = d.position.x;
    const wg = skinPatch(0.55, 1.35, s > 0 ? aOf(1.5) : A(aOf(2.08)), s > 0 ? aOf(2.08) : A(aOf(1.5)), 0.03, mid, [], 4, 4);
    const window = new THREE.Mesh(wg, mats.glass);
    window.renderOrder = 1;
    d.add(window);
    doors[k] = d;
    // the rails above and below it, aft to where it slides
    for (const y of [DOOR_Y[0] - 0.03, DOOR_Y[1] + 0.06]) {
      const p0 = skinAt(d0 - 1.8, A(aOf(y)), 0.05), p1 = skinAt(d1, A(aOf(y)), 0.05);
      const r = box(p1[0] - p0[0], 0.035, 0.03, (p0[0] + p1[0]) / 2, y, s * (Math.abs(p0[2]) + Math.abs(p1[2])) / 2, mats.metal);
      r.castShadow = false;
    }
    // the pintle gun: its post on the door frame, the gun on a swivel pointing out (+z of the gun group)
    const at = DOOR.gun(s);
    cyl(0.04, 0.04, 0.6, at[0], at[1] - 0.35, at[2] - s * 0.05, 'y', mats.metal);
    const g = new THREE.Group();
    g.position.set(...at);
    body.add(g);
    const recv = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.6), mats.dark);
    recv.position.set(0, 0, 0.1);
    g.add(recv);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8), mats.dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, 0.7);
    g.add(barrel);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), mats.metal);
    belt.position.set(-0.14, -0.05, 0);
    g.add(belt);
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8, 1, true), mats.flash);
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0.02, 1.2);
    flash.visible = false;
    g.add(flash);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -0.15, s).normalize());
    guns[k] = { g, flash, side: s };
  }
  const parts = { fuselage, liner, glass, doors, engines, rotor, blades, disc, tail, fin, tailRotor, tailBlades, tailDisc, skids };
  const m = { group, body, rotor, blades, disc, tail, tailRotor, tailBlades, tailDisc, stub, ragged, doors, guns, glass, mats, parts };
  if (arms) m.weapons = buildWeapons(body, mats, arms);
  m.dispose = () => {
    const ms = new Set();
    group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) ms.add(o.material);
    });
    // (the shared textures, the panels' and the blur's, stay: the next helicopter's)
    for (const x of ms) x.dispose();
  };
  return m;
}

const _z = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Vector3();
const _f = new THREE.Vector3();
const _u = new THREE.Vector3();
const _r = new THREE.Vector3();

/**
 * How the main rotor is seen at a rotor speed (of flight rpm): its blades while it turns slowly,
 * the blur disc as it comes up to speed (both in between). { blades, disc (its opacity) }.
 */
export function rotorLook(omega) {
  const w = clamp(omega ?? 0, 0, 1);
  return { blades: w < 0.72, disc: clamp((w - 0.35) / 0.4, 0, 1) };
}

/** The mesh as helicopter h is now: placed and tilted, rotors turned, doors slid, guns aimed, flashes, what is gone. */
export function poseHeli(m, h, time = h.time) {
  const A = heliAxes(h.yaw, h.pitch, h.roll);
  m.group.matrix.makeBasis(_f.set(...A.f), _u.set(...A.u), _r.set(...A.r)).setPosition(h.p[0], h.p[1], h.p[2]);
  m.group.matrixWorldNeedsUpdate = true;
  // the main rotor: counter-clockwise seen from above; its blades gone, nothing turning
  m.rotor.rotation.y = h.rotorAngle;
  const L = rotorLook(h.omega);
  for (const b of m.blades) b.visible = h.blades > 0 && L.blades;
  // the blades flap and droop a little with the rotor slowing (still: they sag)
  for (const b of m.blades) b.rotation.z = -0.04 * (1 - h.omega);
  m.disc.visible = h.blades > 0 && L.disc > 0.02;
  m.disc.material.opacity = L.disc;
  m.tailRotor.rotation.z = h.tailAngle;
  const tailOn = !h.gone?.has('tailRotor');
  m.tailRotor.visible = tailOn;
  if (m.tailBlades) for (const b of m.tailBlades) b.visible = L.blades;
  if (m.tailDisc) {
    m.tailDisc.visible = tailOn && L.disc > 0.02;
    m.tailDisc.material.opacity = L.disc;
  }
  // the boom shot through: gone from here (it falls on its own: a debris entry, buildTailMesh), a torn stub left
  const boomGone = !!h.gone?.has('tailBoom');
  m.tail.visible = !boomGone;
  m.stub.visible = m.ragged.visible = boomGone;
  for (const [k, d] of Object.entries(m.doors)) d.position.x = d.userData.x0 - (h.doors?.[k] ?? 0) * 1.75;
  for (const [k, G] of Object.entries(m.guns)) {
    const g = h.guns?.[k];
    if (g?.dir) G.g.quaternion.setFromUnitVectors(_z, _d.set(...g.dir).normalize());
    G.flash.visible = !!g && time - (g.flash ?? -1) < 0.05;
    if (G.flash.visible) G.flash.rotation.z = Math.random() * 6;
  }
  if (m.weapons) poseWeapons(m.weapons, h, time);
  // the glass: cracked white once shot through
  m.mats.glass.color.set(h.glass ? 0xb8c4cc : 0x23323c);
  m.mats.glass.opacity = h.glass ? 0.72 : 0.38;
  // a burnt-out wreck goes dark
  if (h.crashed && h.fire > 0) for (const k of ['paint', 'paintPlain']) m.mats[k].color.lerp(_burnt, 0.01);
}
const _burnt = new THREE.Color(0x1c1b19);

/**
 * An armed helicopter's weapons (ai/heliArms.js MOUNT): stub wings with a rocket pod each side
 * and missile rails outboard, a chin turret with its cannon (turned to where it aims, a flash).
 */
function buildWeapons(body, mats, arms) {
  const add = (geo, mat, p, parent = body) => {
    const m = shadow(new THREE.Mesh(geo, mat));
    m.position.set(...p);
    parent.add(m);
    return m;
  };
  const W = {};
  if (arms.rockets > 0 || arms.atgm > 0 || arms.aam > 0) {
    for (const s of [-1, 1]) {
      const wing = add(new THREE.BoxGeometry(0.9, 0.08, 1.6), mats.paint, [0.7, 1.35, s * 1.85]);
      wing.rotation.x = s * -0.08;
    }
  }
  W.pods = [];
  if (arms.rockets > 0) for (const s of [-1, 1]) {
    const pod = add(new THREE.CylinderGeometry(0.21, 0.21, 1.6, 12), mats.dark, MOUNT.pod(s));
    pod.rotation.z = Math.PI / 2;
    W.pods.push(pod);
  }
  W.rails = [];
  const nm = (arms.atgm ?? 0) + (arms.aam ?? 0);
  for (let i = 0; i < Math.min(8, nm); i++) {
    const s = i % 2 ? 1 : -1;
    const k = Math.floor(i / 2);
    const mis = add(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 8), mats.metal, [MOUNT.rail(s)[0], MOUNT.rail(s)[1] - (k % 2) * 0.22, s * (2.35 + Math.floor(k / 2) * 0.22)]);
    mis.rotation.z = Math.PI / 2;
    W.rails.push(mis);
  }
  W.nm = nm;
  if (arms.gun) {
    const tur = new THREE.Group();
    tur.position.set(...MOUNT.gun);
    body.add(tur);
    add(new THREE.SphereGeometry(0.22, 12, 8), mats.dark, [0, 0, 0], tur);
    const barrel = add(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 8), mats.dark, [0, 0, 0.8], tur);
    barrel.rotation.x = Math.PI / 2;
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 8), mats.flash);
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0, 1.75);
    flash.visible = false;
    tur.add(flash);
    tur.quaternion.setFromUnitVectors(_z, new THREE.Vector3(1, -0.1, 0).normalize());
    W.turret = tur;
    W.flash = flash;
  }
  return W;
}
function poseWeapons(W, h, time) {
  const A = h.arms;
  if (!A) return;
  if (W.turret && A.gun) {
    if (A.gun.dir) W.turret.quaternion.setFromUnitVectors(_z, _d.set(...A.gun.dir).normalize());
    W.flash.visible = time - (A.gun.flash ?? -1) < 0.05;
  }
  // the missiles still on their rails
  const left = (A.atgm ?? 0) + (A.aam ?? 0);
  W.rails.forEach((m, i) => (m.visible = i < left));
}

/** A rotor blade (or the tail rotor) flying off: { mesh } posed from a debris entry. */
export function buildBladeMesh(kind = 'blade') {
  const mat = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.6, metalness: 0.3 });
  const geo = kind === 'blade' ? bladeGeometry(0.55, HELI.rotorR, 0.53, { sections: 6 }).translate(-(HELI.rotorR + 0.55) / 2, 0, 0) : new THREE.CylinderGeometry(0.8, 0.8, 0.1, 8);
  const mesh = shadow(new THREE.Mesh(geo, mat));
  return mesh;
}
