import * as THREE from 'three';
import { crushAll, pieceBox, dimsOf } from '../sim/crashDeform.js';
import { windscreenOf, sideWindowOf } from '../sim/crashGlass.js';
import { mat, matUnique } from './materials.js';

/**
 * A crashed vehicle drawn (sim/crashDeform.js, sim/crashGlass.js, sim/suvParts.js crashDamage):
 *
 *  - its body's mesh crushed: each vertex of every mesh of its body (the car's frame) moved by
 *    the crash's blows (crushAll: pushed back, flattened on the face, folded, the bonnet tented,
 *    the wings bowed), the SUV's dents on top (render/suvParts.js applyDents). Once per crash, from
 *    the rest positions kept (never per frame): deformBody. A plain box is divided finely first, so it
 *    can fold; so is a vehicle drawn from its file (the plain car: userData.splitToDent), its triangles
 *    where the blows reach (again as later blows reach further), its glass whole.
 *  - what came off hidden on it (the boxes of c.wreck.torn: the bumper, the headlights, a mirror);
 *  - the glass: a shattered windscreen (a spider's web from where the head struck it; with a body
 *    through it, bulging out, then torn open in petals folded outward, a hole cut in the glass
 *    under it), burst side windows gone from their frames;
 *  - the airbags out in the cabin (a blink full, then hanging limp), the bent or broken wheels
 *    toed and cambered, the body sagging onto a broken corner, the puddle spreading under the
 *    front, steam and smoke puffing from under the crumpled bonnet.
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const _v = new THREE.Vector3();
const _p = [0, 0, 0];

/** A mesh's geometry made its own (cloned once), its rest positions kept; a one-piece box divided into ~step m cells first
 * (a file's region, userData.splitToDent: its triangles split until no edge is longer than ~step; 'zone': only those
 * with a point where zone(x, y, z) says, its own frame, from its rest shape, again as later blows reach further). */
export function ownGeometry(o, step = 0, zone = null) {
  const g = o.geometry;
  const S = o.userData.splitToDent;
  if (step > 0 && S && g?.attributes?.position && (S === 'zone' ? !!zone : !o.userData.subdiv)) {
    // (from its rest shape: what is split is where it was, the blows lay it again from there)
    let base = g;
    if (o.userData.rest) (base = g.clone()), base.attributes.position.array.set(o.userData.rest);
    const out = splitLong(base, step, S === 'zone' ? zone : null);
    if (out === base && o.userData.ownGeo) return o.geometry;
    if (o.userData.ownGeo) g.dispose();
    o.geometry = out === g ? g.clone() : out;
    o.userData.subdiv = true;
    o.userData.ownGeo = true;
    o.userData.rest = o.geometry.attributes.position.array.slice();
    o.userData.idx0 = null;
    return o.geometry;
  }
  if (step > 0 && !o.userData.subdiv && g?.type === 'BoxGeometry' && g.parameters && (g.parameters.widthSegments ?? 1) === 1) {
    const { width, height, depth } = g.parameters;
    const seg = (s) => clamp(Math.ceil(s / step), 1, 24);
    o.geometry = new THREE.BoxGeometry(width, height, depth, seg(width), seg(height), seg(depth));
    o.userData.subdiv = true;
    o.userData.ownGeo = true;
    o.userData.rest = o.geometry.attributes.position.array.slice();
    o.userData.idx0 = null;
    return o.geometry;
  }
  if (!o.userData.ownGeo) {
    o.geometry = g.clone();
    o.userData.ownGeo = true;
    o.userData.rest = o.geometry.attributes.position.array.slice();
  }
  o.userData.subdiv ||= step > 0;
  return o.geometry;
}

/**
 * A copy of the geometry, its triangles split until no edge is longer than 1.5 step (halved: from 0.75 to 1.5 step, as a
 * box's ~step cells; no finer than its size / 16, at most ~40k triangles): an edge too long is split at its middle wherever it is, by its length alone, so the two
 * triangles either side of it (or the twins of a sharp edge's points) split it alike and nothing gapes when crushed.
 * zone(x, y, z): only an edge with an end where it says (null: everywhere). The geometry itself when none is split.
 */
export function splitLong(g, step, zone = null) {
  g.computeBoundingBox();
  const sz = g.boundingBox.getSize(_v);
  step = 1.5 * Math.max(step, Math.max(sz.x, sz.y, sz.z) / 16);
  const names = Object.keys(g.attributes);
  const width = names.map((n) => g.attributes[n].itemSize);
  const data = names.map((n) => Array.from(g.attributes[n].array));
  const P = data[names.indexOf('position')];
  let idx = g.index ? Array.from(g.index.array) : [...Array(P.length / 3).keys()];
  const inZone = [];
  const zoned = (a) => (inZone[a] ??= zone(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]));
  const long = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > step && (!zone || zoned(a) || zoned(b));
  let any = false;
  for (let pass = 0; pass < 8 && idx.length < 120000; pass++) {
    const mids = new Map();
    const mid = (a, b) => {
      const k = a < b ? a * 4194304 + b : b * 4194304 + a;
      let n = mids.get(k);
      if (n !== undefined) return n;
      n = P.length / 3;
      data.forEach((D, j) => {
        const w = width[j];
        for (let i = 0; i < w; i++) D.push((D[a * w + i] + D[b * w + i]) / 2);
      });
      mids.set(k, n);
      return n;
    };
    const out = [];
    let split = 0;
    for (let t = 0; t < idx.length; t += 3) {
      // (turned so the split edges come first: ab, then bc)
      let [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      let e = [long(a, b), long(b, c), long(c, a)];
      const n = e[0] + e[1] + e[2];
      if (!n) {
        out.push(a, b, c);
        continue;
      }
      split++;
      while (!(e[0] && (n !== 2 || e[1]))) [a, b, c, e] = [b, c, a, [e[1], e[2], e[0]]];
      if (n === 1) {
        const m = mid(a, b);
        out.push(a, m, c, m, b, c);
      } else if (n === 2) {
        const m1 = mid(a, b), m2 = mid(b, c);
        out.push(m1, b, m2, a, m1, m2, a, m2, c);
      } else {
        const m1 = mid(a, b), m2 = mid(b, c), m3 = mid(c, a);
        out.push(a, m1, m3, m1, b, m2, m3, m2, c, m1, m2, m3);
      }
    }
    idx = out;
    if (!split) break;
    any = true;
  }
  if (!any) return g;
  const out = new THREE.BufferGeometry();
  names.forEach((n, j) => out.setAttribute(n, new THREE.BufferAttribute(new Float32Array(data[j]), width[j], g.attributes[n].normalized)));
  const nrm = out.getAttribute('normal');
  if (nrm) for (let i = 0; i < nrm.count; i++) _v.fromBufferAttribute(nrm, i).normalize().toArray(nrm.array, i * 3);
  out.setIndex(idx);
  return out;
}

/** Where the blows reach (a mesh's own frame → whether): the crumple zone behind each face, as deformBody's near. */
function zoneOf(hits, dims, toCar) {
  const reach = Math.max(0.8, 0.28 * dims.L) + 1.5;
  const q = new THREE.Vector3();
  return (x, y, z) => {
    q.set(x, y, z).applyMatrix4(toCar);
    return hits.some((h) => -(q.x * h.n[0]) - q.z * h.n[2] > h.face - reach);
  };
}

/** The meshes under root with their transforms to and from root's frame (the car's). */
function meshesOf(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || o.userData.noDent) return;
    const toCar = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    out.push({ o, toCar });
  });
  return out;
}

/**
 * The body under root crushed by the blows (car frame) and dented: every mesh from its rest
 * positions. dims: the car's { L, W, H }. Returns the vertices moved.
 */
export function deformBody(root, { hits = [], dents = [], dims }) {
  let n = 0;
  for (const { o, toCar } of meshesOf(root)) {
    // (a box in the crumple zone divided so it can fold)
    if (hits.length) {
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone().applyMatrix4(toCar);
      const near = hits.some((h) => {
        const s = Math.max(-(bb.max.x * h.n[0]), -(bb.min.x * h.n[0])) + Math.max(-(bb.max.z * h.n[2]), -(bb.min.z * h.n[2]));
        return s > h.face - Math.max(0.8, 0.28 * dims.L) - 1.5;
      });
      // (wholly behind every blow's reach, no dents, never moved: nothing to do)
      if (!near && !dents.length && !o.userData.wasMoved) continue;
      ownGeometry(o, near ? 0.07 : 0, near ? zoneOf(hits, dims, toCar) : null);
    } else ownGeometry(o);
    const pos = o.geometry.attributes.position;
    const rest = o.userData.rest;
    const toMesh = new THREE.Matrix4().copy(toCar).invert();
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      _v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).applyMatrix4(toCar);
      _p[0] = _v.x;
      _p[1] = _v.y;
      _p[2] = _v.z;
      if (hits.length) crushAll(_p, hits, dims, _p);
      let dx = 0, dy = 0, dz = 0;
      for (const d of dents) {
        const ex = _v.x - d.at[0], ey = _v.y - d.at[1], ez = _v.z - d.at[2];
        const q = (ex * ex + ey * ey + ez * ez) / (d.r * d.r);
        if (q >= 1) continue;
        const k = d.depth * (1 - q) * (1 - q);
        dx += d.n[0] * k;
        dy += d.n[1] * k;
        dz += d.n[2] * k;
      }
      const X = _p[0] + dx, Y = _p[1] + dy, Z = _p[2] + dz;
      if (X !== _v.x || Y !== _v.y || Z !== _v.z) {
        _v.set(X, Y, Z).applyMatrix4(toMesh);
        pos.setXYZ(i, _v.x, _v.y, _v.z);
        moved = true;
        n++;
      } else pos.setXYZ(i, rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    }
    pos.needsUpdate = true;
    if (moved || o.userData.wasMoved) {
      o.geometry.computeVertexNormals();
      o.geometry.computeBoundingSphere();
      o.geometry.computeBoundingBox();
    }
    o.userData.wasMoved = moved;
  }
  return n;
}

/** The meshes whose rest middle lies in one of the boxes (car frame) hidden. */
export function hideTorn(root, boxes) {
  if (!boxes.length) return 0;
  let n = 0;
  const c = new THREE.Vector3();
  for (const { o, toCar } of meshesOf(root)) {
    const r = o.userData.rest;
    if (r) {
      // (from its rest positions: where it was before it was crushed back)
      let x = 0, y = 0, z = 0;
      const k = r.length / 3;
      for (let i = 0; i < r.length; i += 3) (x += r[i]), (y += r[i + 1]), (z += r[i + 2]);
      c.set(x / k, y / k, z / k);
    } else {
      o.geometry.computeBoundingBox();
      o.geometry.boundingBox.getCenter(c);
    }
    c.applyMatrix4(toCar);
    if (boxes.some(([a, b]) => c.x > a[0] && c.x < b[0] && c.y > a[1] && c.y < b[1] && c.z > a[2] && c.z < b[2])) {
      if (o.visible) n++;
      o.visible = false;
    }
  }
  return n;
}

/**
 * The glass meshes' triangles that `cut(p)` (their middle, car frame) says are gone, taken out of
 * their index (a hole in the windscreen; a side window's pane gone). Divides a one-piece glass box first.
 */
export function cutGlass(m, cut) {
  const mats = new Set((m.glass ?? []).map((g) => g.material));
  let n = 0;
  for (const { o, toCar } of meshesOf(m.body)) {
    if (!mats.has(o.material) || o.userData.noDent) continue;
    ownGeometry(o, 0.06);
    const g = o.geometry;
    const pos = g.attributes.position;
    if (!g.index) g.setIndex([...Array(pos.count).keys()]);
    const idx = (o.userData.idx0 ??= g.index.array.slice());
    const keep = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3();
    const r = o.userData.rest;
    for (let t = 0; t < idx.length; t += 3) {
      a.fromArray(r, idx[t] * 3);
      b.fromArray(r, idx[t + 1] * 3);
      cc.fromArray(r, idx[t + 2] * 3);
      a.add(b).add(cc).multiplyScalar(1 / 3).applyMatrix4(toCar);
      if (cut(a)) n++;
      else keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    g.setIndex(keep);
  }
  return n;
}

/* ------------------------------------------------------------------ the windscreen shattered */

/** The pane's point (car frame) at u across (0 its left, −z) and v up (0 its foot), out from the glass by off. */
function panePoint(G, u, v, off = 0.014) {
  const x = G.foot[0] + (G.top[0] - G.foot[0]) * v, y = G.foot[1] + (G.top[1] - G.foot[1]) * v;
  const hw = G.hf + (G.ht - G.hf) * v;
  const dx = G.top[0] - G.foot[0], dy = G.top[1] - G.foot[1], l = Math.hypot(dx, dy);
  return [x + (dy / l) * off, y - (dx / l) * off, (2 * u - 1) * hw];
}
/** A car-frame point of the pane as its (u, v). */
function paneUV(G, p) {
  const dx = G.top[0] - G.foot[0], dy = G.top[1] - G.foot[1], l2 = dx * dx + dy * dy;
  const v = clamp(((p[0] - G.foot[0]) * dx + (p[1] - G.foot[1]) * dy) / l2, 0, 1);
  const hw = G.hf + (G.ht - G.hf) * v;
  return [clamp((p[2] / hw + 1) / 2, 0, 1), v];
}

const NU = 44, NV = 26;

/** The shattered windscreen over the car's glass: { pane, update(now) } (added to m.body). */
export function shatterScreen(m, c) {
  const G = windscreenOf(c);
  const ws = c.ws ?? {};
  const [hu, hv] = paneUV(G, ws.at ?? panePoint(G, 0.3, 0.5));
  const pos = new Float32Array((NU + 1) * (NV + 1) * 3);
  const uv = [];
  const idx = [];
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) {
      uv.push(i / NU, j / NV);
      if (i < NU && j < NV) {
        const a = j * (NU + 1) + i, b = a + 1, cc = a + NU + 1, d = cc + 1;
        idx.push(a, b, d, a, d, cc);
      }
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const map = webTexture(hu, 1 - hv, (G.hf + G.ht) / Math.hypot(G.top[0] - G.foot[0], G.top[1] - G.foot[1]), ws.seed ?? 1);
  const mat = matUnique('glass', { map, color: 0xffffff, opacity: 1, rough: 0.35, side: THREE.DoubleSide, rain: 0 });
  const pane = new THREE.Mesh(geo, mat);
  pane.userData.noDent = true;
  pane.castShadow = false;
  pane.renderOrder = 2;
  m.body.add(pane);
  const out = { pane, holeCut: false, done: false };
  const dx = G.top[0] - G.foot[0], dy = G.top[1] - G.foot[1], l = Math.hypot(dx, dy);
  const N = [dy / l, -dx / l, 0];
  const slant = l; // (m from the foot to the top, along it)
  /** Its vertices at time now: flat, bulged out round the body, then torn open in petals. */
  out.update = (now) => {
    const W = c.ws ?? {};
    const through = !!W.through;
    const ph = through ? now - (W.tThrough ?? now) : 1e9;
    if (out.done) return;
    const R = W.hole ?? 0.34;
    const at = W.holeAt ?? W.at;
    const [cu, cv] = at ? paneUV(G, at) : [hu, hv];
    // the bulge (the inner layer stretching round him), then the tear
    const bulge = !through ? 0 : ph < 0.07 ? 0.13 * (ph / 0.07) : 0.13 - 0.08 * Math.min(1, (ph - 0.07) / 0.15);
    const open = !through ? 0 : clamp((ph - 0.07) / 0.1, 0, 1);
    let k = 0;
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, v = j / NV;
        const p = panePoint(G, u, v);
        // (in metres on the glass, from the hole's middle)
        const hw = G.hf + (G.ht - G.hf) * v;
        const eu = (u - cu) * 2 * hw, ev = (v - cv) * slant;
        const r = Math.hypot(eu, ev);
        let outw = bulge * Math.exp(-((r / 0.38) ** 2));
        let sx = 0, sv = 0;
        if (open > 0 && r < R) {
          // a petal: the glass inside the hole torn into flaps, folded out round its rim (the middle open)
          const th = Math.atan2(ev, eu);
          const jag = R * (0.85 + 0.15 * Math.sin(5 * th + (W.seed ?? 0)) * Math.sin(3 * th));
          const flap = Math.max(0, jag - r);
          const to = jag + 0.3 * flap; // (out to the rim, flared)
          sx = Math.cos(th) * (to - r) * open;
          sv = Math.sin(th) * (to - r) * open;
          outw += flap * 0.85 * open;
        }
        const q = [p[0] + N[0] * outw + (dx / l) * sv, p[1] + N[1] * outw + (dy / l) * sv, p[2] + sx];
        pos[k++] = q[0];
        pos[k++] = q[1];
        pos[k++] = q[2];
      }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    if (through && open > 0 && !out.holeCut) {
      // the glass under it: a hole where he went through
      out.holeCut = true;
      const hc = at ?? panePoint(G, hu, hv);
      cutGlass(m, (p) => Math.hypot(p.x - hc[0], p.y - hc[1], p.z - hc[2]) < R * 0.95);
    }
    // (still once flat, or once torn fully open: no more per frame)
    if (!through || ph > 0.4) out.done = true;
  };
  return out;
}

/** The web of cracks (u, v of the impact: 0..1, v down the canvas), as a texture: radial cracks, rings, crazing at the middle; size: its texels across (a car's mirror's: fewer). */
export function webTexture(cu, cv, aspect, seed, size = 1024) {
  if (typeof document === 'undefined') return null;
  let s = (seed % 2147483646) + 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const NWd = size, NHt = Math.round(size / Math.max(1, aspect));
  const k1 = size / 1024; // (lengths and widths at its size)
  const cv2 = document.createElement('canvas');
  cv2.width = NWd;
  cv2.height = NHt;
  const g = cv2.getContext('2d');
  // (all of it crazed a little: the laminate gone milky)
  g.fillStyle = 'rgba(225,232,236,0.16)';
  g.fillRect(0, 0, NWd, NHt);
  const cx = cu * NWd, cy = cv * NHt;
  // the milky bruise round the strike
  const halo = g.createRadialGradient(cx, cy, 0, cx, cy, NHt * 0.5);
  halo.addColorStop(0, 'rgba(238,242,245,0.95)');
  halo.addColorStop(0.3, 'rgba(226,233,237,0.6)');
  halo.addColorStop(0.7, 'rgba(220,228,232,0.25)');
  halo.addColorStop(1, 'rgba(215,224,228,0.12)');
  g.fillStyle = halo;
  g.fillRect(0, 0, NWd, NHt);
  const line = (pts, wdt, a) => {
    wdt = Math.max(0.8, wdt * k1);
    g.lineWidth = wdt;
    g.strokeStyle = `rgba(250,252,255,${a})`;
    g.beginPath();
    pts.forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](x, y));
    g.stroke();
    // (a dark edge beside each crack: it reads against a bright sky too)
    g.lineWidth = wdt * 0.8;
    g.strokeStyle = `rgba(30,36,40,${a * 0.6})`;
    g.beginPath();
    pts.forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](x + 1.2, y + 1.2));
    g.stroke();
  };
  // the radial cracks, out to the frame (some branching)
  const rays = 34;
  const ends = [];
  for (let k = 0; k < rays; k++) {
    let a = (k / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.2, x = cx, y = cy;
    const pts = [[x, y]];
    const steps = 18 + Math.floor(rnd() * 30);
    for (let t = 0; t < steps; t++) {
      a += (rnd() - 0.5) * 0.3;
      x += Math.cos(a) * 26 * k1;
      y += Math.sin(a) * 26 * k1;
      pts.push([x, y]);
      if (rnd() < 0.05) {
        // a branch
        let b = a + (rnd() < 0.5 ? -0.6 : 0.6), bx = x, by = y;
        const br = [[bx, by]];
        for (let q = 0; q < 8; q++) {
          b += (rnd() - 0.5) * 0.4;
          bx += Math.cos(b) * 22 * k1;
          by += Math.sin(b) * 22 * k1;
          br.push([bx, by]);
        }
        line(br, 3, 0.85);
      }
    }
    ends.push(pts);
    line(pts, 5 - Math.min(2, steps / 30), 0.95);
  }
  // the rings: concentric cracks between the rays, closer near the middle
  for (let r = 14 * k1; r < NWd * 0.45; r *= 1.28 + rnd() * 0.15) {
    for (let k = 0; k < rays; k++) {
      if (rnd() < 0.25) continue;
      const a0 = (k / rays) * Math.PI * 2, a1 = ((k + 1) / rays) * Math.PI * 2;
      const r0 = r * (0.9 + 0.2 * rnd()), r1 = r * (0.9 + 0.2 * rnd());
      line([[cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0], [cx + Math.cos((a0 + a1) / 2) * (r0 + r1) * 0.47, cy + Math.sin((a0 + a1) / 2) * (r0 + r1) * 0.47], [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1]], 3, 0.9);
    }
  }
  // the crazing at the middle: fine cracks every way
  for (let k = 0; k < 160; k++) {
    const a = rnd() * Math.PI * 2, r = rnd() ** 1.5 * 70 * k1;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r, b = rnd() * Math.PI;
    line([[x, y], [x + Math.cos(b) * 14 * k1, y + Math.sin(b) * 14 * k1]], 1.6, 0.85);
  }
  const t = new THREE.CanvasTexture(cv2);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ------------------------------------------------------------------ the airbags, the puddles, the steam */

const fabric = () => mat('fabric', { color: 0xe9e6df, maps: false, rain: 0 });

/** A bag of radius r (wrinkled): its mesh. */
function bagMesh(r) {
  const g = new THREE.SphereGeometry(r, 20, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.06 * Math.sin(9 * x / r + 2 * y / r) * Math.sin(7 * z / r);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, fabric());
  m.castShadow = true;
  m.userData.noDent = true;
  return m;
}

/** The airbags in c's cabin (m.body): the driver's off the wheel's hub (F: its frame), the passenger's off the dash. */
export function buildAirbags(m, c, F) {
  const bags = [];
  if (F) {
    const b = bagMesh(0.3);
    const at = new THREE.Vector3(...F.c).addScaledVector(new THREE.Vector3(...F.z), 0.17);
    b.position.copy(at);
    b.userData.base = at.clone();
    b.userData.axis = new THREE.Vector3(...F.z);
    bags.push(b);
    m.body.add(b);
  }
  const ps = c.seats?.find((s) => !s.drive && s.at[0] > -0.2);
  if (ps) {
    const b = bagMesh(0.36);
    const at = new THREE.Vector3(ps.at[0] + 0.6, ps.at[1] + 0.55, ps.at[2]);
    b.position.copy(at);
    b.userData.base = at.clone();
    b.userData.axis = new THREE.Vector3(-1, 0, 0);
    bags.push(b);
    m.body.add(b);
  }
  return bags;
}

/** The bags at time t since they fired: full in 30 ms, gone soft over half a second, hanging limp. */
export function poseAirbags(bags, t) {
  const full = clamp(t / 0.03, 0, 1);
  const limp = clamp((t - 0.12) / 0.5, 0, 1);
  for (const b of bags) {
    const k = full * (1 - 0.45 * limp);
    // (flat along its axis as it empties; it sags down)
    const ax = b.userData.axis;
    b.scale.set(k * (1 - 0.35 * limp * Math.abs(ax.x)), k * (1 - 0.15 * limp), k * (1 - 0.35 * limp * Math.abs(ax.z)));
    b.position.copy(b.userData.base).addScaledVector(ax, -0.08 * limp);
    b.position.y -= 0.1 * limp;
    b.visible = full > 0;
  }
}

/** A puddle's mesh: a flat irregular blob (coolant green, or oil black and glossy) of radius 1, scaled to its r. */
export function puddleMesh(kind) {
  const N = 40;
  const pos = [0, 0, 0];
  const uv = [0.5, 0.5];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const r = 1 + 0.18 * Math.sin(3 * a + 1) + 0.1 * Math.sin(7 * a + 2) + 0.06 * Math.sin(11 * a);
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r * 0.75);
    uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  const idx = [];
  for (let k = 1; k <= N; k++) idx.push(0, k + 1, k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: kind === 'oil' ? 0x0c0b09 : 0x2e5a34, roughness: 0.04, metalness: kind === 'oil' ? 0.3 : 0.05, transparent: true, opacity: kind === 'oil' ? 0.92 : 0.78,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}

let puffTex = null;
function puffTexture() {
  if (puffTex || typeof document === 'undefined') return puffTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(cv);
  return puffTex;
}

/**
 * The steam (white) and smoke (grey) out from under its crumpled bonnet: puffs rising, swelling,
 * thinning, as many as W.steam and W.smoke say. { group, update(dt, c) } (in the world's frame).
 */
export function plume() {
  const group = new THREE.Group();
  const P = [];
  for (let k = 0; k < 70; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false;
    group.add(s);
    P.push({ s, life: 0, age: 1, v: [0, 0, 0], smoke: false });
  }
  let acc = 0, next = 0;
  const update = (dt, c, toWorld) => {
    const W = c.wreck;
    const rate = 12 * (W?.steam ?? 0) + 9 * (W?.smoke ?? 0);
    acc += rate * dt;
    while (acc >= 1) {
      acc -= 1;
      const q = P[next++ % P.length];
      const dims = dimsOf(c);
      // from the gap at the bonnet's crumpled front edge and its sides
      const x = dims.L / 2 - (W?.crush ?? 0) - 0.15 - Math.random() * 0.6;
      const z = (Math.random() - 0.5) * dims.W * 0.7;
      const p = toWorld([x, 0.62 * dims.H, z]);
      q.s.position.set(p[0], p[1], p[2]);
      q.smoke = Math.random() * ((W?.steam ?? 0) + (W?.smoke ?? 0)) < (W?.smoke ?? 0);
      q.age = 0;
      q.life = 2.2 + Math.random() * 1.6;
      q.v = [(Math.random() - 0.5) * 0.4, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4];
      q.s.material.color.setHex(q.smoke ? 0x5a5a5c : 0xf4f6f8);
      q.s.visible = true;
    }
    for (const q of P) {
      if (!q.s.visible) continue;
      q.age += dt;
      if (q.age > q.life) {
        q.s.visible = false;
        continue;
      }
      const k = q.age / q.life;
      q.s.position.x += q.v[0] * dt;
      q.s.position.y += q.v[1] * dt;
      q.s.position.z += q.v[2] * dt;
      q.v[1] *= 1 - 0.3 * dt;
      q.s.scale.setScalar(0.2 + 1.1 * k);
      q.s.material.opacity = (q.smoke ? 0.4 : 0.32) * Math.min(1, q.age / 0.15) * (1 - k) ** 1.6;
    }
  };
  return { group, update, dispose: () => P.forEach((q) => q.s.material.dispose()) };
}

/** The car's corners as the wheels have them (FL, FR, RL, RR: 0 whole, 1 bent, 2 broken): each wheel's toe, camber, and the body's sag. */
export function wheelHarm(W, wl) {
  const corner = (wl.front ? 0 : 2) + (wl.side > 0 ? 1 : 0);
  const st = W?.wheels?.[corner] ?? 0;
  const toe = st === 2 ? 0.32 : st === 1 ? 0.1 : 0;
  const camber = st === 2 ? 0.3 : st === 1 ? 0.05 : 0;
  return { st, toe: toe * -wl.side, camber: -camber * wl.side, drop: st === 2 ? 0.14 : st === 1 ? 0.025 : 0 };
}

/** The body's sag from its corners' drops: { pitch, roll, y } (its frame: + pitch nose up, + roll its right side down). */
export function sagOf(W, dims) {
  const d = (W?.wheels ?? [0, 0, 0, 0]).map((s) => (s === 2 ? 0.14 : s === 1 ? 0.025 : 0));
  const front = (d[0] + d[1]) / 2, rear = (d[2] + d[3]) / 2, left = (d[0] + d[2]) / 2, right = (d[1] + d[3]) / 2;
  return { pitch: -(front - rear) / (0.6 * dims.L), roll: (right - left) / (0.85 * dims.W), y: -(front + rear) / 2 };
}

export { pieceBox, sideWindowOf };
