import * as THREE from 'three';
import { ClipSim, CLIP, fitCollider, clusterPoints } from '../sim/hairClippings.js';
import { pushAll, movedColliderInto } from './hairChains.js';

/**
 * The cut hair falling off a man as it is shaved or cut (WP-BARBER, FEAT-419; the user's answer 668, 2026-12-30). The Rig's
 * ✂ Groom tab (rig/groomPanel.js) calls cut() at each dab of 🪒 Shave (a hair zone's shave, rig/hairZonePanel.js) and of the
 * groom brushes in barber.json clippings.brushes (✂ Cut, ▢ Thin): the hair drawn under the brush (his hair meshes' vertices,
 * fig.hair: shells, cards, the beard's and the brows' cards) drops clippings, at most once a vertex a stroke. They fall
 * (sim/hairClippings.js ClipSim), slide off his skin and clothes (his hair's colliders: HairRig.chainColliders, the torso padded
 * by what he wears, the collar, the head, the upper arms) and lie on the floor till they fade.
 *
 * Detail by distance: nothing falls when the camera is further than clippings.maxDist from the brush (the close rungs only),
 * and where his hair is not drawn as meshes (the painted rung) there is nothing to cut. The clippings are lines (1 px: a hair
 * is thinner than a pixel at that distance), in his frame (a child of his group), with a stock LineBasicMaterial.
 *
 *   new HairClippings(fig, { rules, seed })
 *   begin() / end()        a stroke (each hair vertex drops once a stroke)
 *   cut({ bind, radius, strength, world, camera, colour, len, mirror }) → clippings dropped (bind: the brush in his bind pose,
 *                          the hair meshes' own frame; mirror: the same across his middle too)
 *   spray({ world, radius, strength, camera, colour, len }) → clippings dropped (WP-FURBRUSH, the user's 657: a creature's coat
 *                          or the dog head's, whose shells are not cut vertex by vertex: barber.json clippings.coat.perDab × the
 *                          strength (doubled, at most 1) at random under the brush, coloured as the coat there)
 *   tick(dt)               stepped and drawn (each frame it is drawn: its onBeforeRender)
 *   lines, count, dispose()
 * fig: a man's figure, or any { group } (a creature's root: then no colliders of his, only its floor); floor: the floor's height in
 * its group's frame (the rules' by default: his feet); body (WP-APEFUR, FEAT-377): () → the creature's meshes (skinned, or a
 * boneless one: the dog head), its clippings kept off them (bodyColliders: they rest on its back, are pushed out of it where they
 * are sprayed inside), made when the first clipping falls and again when its meshes change (another level of detail).
 *
 *   bodyColliders(meshes, group, C) → { cols (in group's frame, as posed now), update() (moved with its bones), key } | null:
 *     each bone of a skinned mesh one rounded box round the vertices it carries most (sim/hairClippings.js fitCollider, in its
 *     pose then), moved each frame by its bone since; a boneless mesh C.clusters of them (clusterPoints), moved with the mesh.
 *     Numbers: barber.json clippings.coat.collide.
 */
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color();
const GRID = new WeakMap();
/** A geometry's vertices in a grid of cell h (its own frame), for the ones the draw range reaches: cached by the geometry. */
function gridOf(g, h) {
  const P = g.attributes.position;
  let n = P.count;
  // (the cards' levels are prefixes of one geometry: the vertices the drawn indices reach)
  const I = g.index, dr = g.drawRange;
  if (I && Number.isFinite(dr.count) && dr.count < I.count) {
    let hi = 0;
    for (let k = dr.start, e = Math.min(I.count, dr.start + dr.count); k < e; k++) if (I.array[k] > hi) hi = I.array[k];
    n = hi + 1;
  }
  const key = n + '|' + h;
  const was = GRID.get(g);
  if (was?.key === key) return was;
  const cells = new Map(), A = P.array, st = P.isInterleavedBufferAttribute ? P.data.stride : 3, off = P.offset ?? 0;
  for (let i = 0; i < n; i++) {
    const x = A[i * st + off], y = A[i * st + off + 1], z = A[i * st + off + 2];
    const k = cellKey(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h));
    let L = cells.get(k);
    if (!L) cells.set(k, (L = []));
    L.push(i);
  }
  const G = { key, h, cells, n };
  GRID.set(g, G);
  return G;
}
const cellKey = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);

/** His hair's meshes drawn now (shells, cards, the clump cards, the beard's and the brows' cards). */
export function hairMeshes(H) {
  if (!H) return [];
  const S = new Set([...(H.meshes ?? []), H.cards, H.clump, H.beardCards?.mesh, H.browCards?.mesh, H.beardIct]);
  return [...S].filter((m) => m?.isMesh && m.visible && m.geometry?.attributes?.position);
}

const _m = new THREE.Matrix4(), _gi = new THREE.Matrix4(), _p = new THREE.Vector3();
/** A part's matrix into the group's frame now: a bone's (as the skinning places it) or the mesh's own. */
function partMatrix(part, Gi, out) {
  const m = part.mesh;
  if (part.bone) out.multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(part.bone.matrixWorld);
  else out.copy(m.matrixWorld);
  return out.premultiply(Gi);
}
export function bodyColliders(meshes, group, C = CLIP.coat?.collide) {
  if (!group || !C) return null;
  const list = (meshes ?? []).filter((m) => m?.isMesh && m.geometry?.attributes?.position);
  if (!list.length) return null;
  group.updateMatrixWorld(true);
  const Gi = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const parts = new Map();
  const maxP = Math.max(8, C.maxPoints ?? 400);
  for (const m of list) {
    m.updateMatrixWorld(true);
    const P = m.geometry.attributes.position, n = P.count;
    const SI = m.isSkinnedMesh && m.skeleton ? m.geometry.attributes.skinIndex : null, SW = SI ? m.geometry.attributes.skinWeight : null;
    if (SI && SW) {
      const bones = m.skeleton.bones, inv = m.skeleton.boneInverses;
      const own = new Int32Array(n), cnt = new Map();
      for (let i = 0; i < n; i++) {
        let j = SI.getX(i), w = SW.getX(i);
        for (const [a, b] of [[SI.getY(i), SW.getY(i)], [SI.getZ(i), SW.getZ(i)], [SI.getW(i), SW.getW(i)]]) if (b > w) (j = a), (w = b);
        own[i] = j;
        cnt.set(j, (cnt.get(j) ?? 0) + 1);
      }
      const seen = new Map();
      for (let i = 0; i < n; i++) {
        const j = own[i], bone = bones[j];
        if (!bone || !inv[j]) continue;
        const k = seen.get(j) ?? 0;
        seen.set(j, k + 1);
        if (k % Math.ceil(cnt.get(j) / maxP)) continue;
        let part = parts.get(bone);
        if (!part) parts.set(bone, (part = { bone, mesh: m, pts: [], T: partMatrix({ bone, mesh: m }, Gi, new THREE.Matrix4()) }));
        // (its bind point in the bone's frame, then where the bone puts it now: in the group's frame)
        _p.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(inv[j]).applyMatrix4(part.T);
        part.pts.push(_p.x, _p.y, _p.z);
      }
    } else {
      const T = partMatrix({ mesh: m }, Gi, new THREE.Matrix4());
      const k = Math.max(1, C.clusters ?? 6), step = Math.max(1, Math.ceil(n / (maxP * k)));
      const pts = [];
      for (let i = 0; i < n; i += step) (_p.fromBufferAttribute(P, i).applyMatrix4(T)), pts.push(_p.x, _p.y, _p.z);
      clusterPoints(pts, k).forEach((c, q) => parts.set(`${m.uuid}|${q}`, { bone: null, mesh: m, pts: c, T }));
    }
  }
  const items = [];
  for (const part of parts.values()) {
    const c0 = fitCollider(part.pts, C);
    if (c0) items.push({ part, c0, T0i: part.T.clone().invert(), c: null });
    part.pts = null;
  }
  if (!items.length) return null;
  const B = {
    key: (meshes ?? []).map((m) => m?.geometry?.uuid).join('|'),
    cols: [],
    update() {
      group.updateMatrixWorld(true);
      _gi.copy(group.matrixWorld).invert();
      B.cols.length = 0;
      for (const it of items) {
        partMatrix(it.part, _gi, _m).multiply(it.T0i);
        it.c = movedColliderInto(it.c, it.c0, _m.elements);
        B.cols.push(it.c);
      }
      return B.cols;
    },
  };
  B.update();
  return B;
}

export class HairClippings {
  constructor(fig, { rules = CLIP, seed = 7, floor = null, body = null } = {}) {
    this.fig = fig;
    this.R = rules;
    // (WP-APEFUR: the creature's meshes its clippings are kept off; made when needed: bodyCols)
    this.body = typeof body === 'function' ? body : null;
    this.bodyB = null;
    this.floor = Number.isFinite(floor) ? floor : rules.floor;
    this.sim = new ClipSim({ rules, seed });
    this.rand = this.sim.rand;
    this.taken = null;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(rules.max * 6);
    this.col = new Float32Array(rules.max * 8);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.name = 'hairClippings';
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.lines.userData.overlay = true;
    this.last = 0;
    this.lines.onBeforeRender = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
      this.last = now;
      this.tick(dt);
    };
  }
  get count() {
    return this.sim.count;
  }
  begin() {
    this.taken = new Set();
  }
  end() {
    this.taken = null;
  }
  /** The hair under the brush cut: its vertices within radius + reach of bind drop clippings (share × strength of them). */
  cut({ bind, radius = 0.01, strength = 1, world = null, camera = null, colour = null, len = null, mirror = false } = {}) {
    const R = this.R, fig = this.fig;
    if (!bind || !fig?.group) return 0;
    // (the close rungs only: the camera near the brush)
    if (camera && world) {
      const w = Array.isArray(world) ? _w.fromArray(world) : _w.copy(world);
      if (camera.getWorldPosition(_v).distanceTo(w) > R.maxDist) return 0;
    }
    // (share at strength ½ and more, less below)
    const share = R.share * Math.min(1, Math.max(0, strength) * 2);
    const reach = radius + R.reach, h = Math.max(0.004, reach);
    fig.group.updateMatrixWorld(true);
    const fallback = _c.set(colour ?? R.colour).toArray();
    const L0 = Number.isFinite(len) && len > 0 ? len * R.lenShare : (R.len[0] + R.len[1]) * 0.25;
    this.taken ??= new Set();
    let n = 0;
    const pts = mirror ? [bind, [-bind[0], bind[1], bind[2]]] : [bind];
    for (const m of hairMeshes(fig.hair)) {
      const g = m.geometry, G = gridOf(g, h), P = g.attributes.position, tip = g.attributes.aTip ?? g.attributes.aRoot ?? null;
      m.skeleton?.update?.();
      for (const b of pts) {
        // (the brush in the mesh's own frame: its bind matrix's inverse; an ICT head's cards are bound by the head's)
        const q = _v.fromArray(b);
        if (m.bindMatrixInverse) q.applyMatrix4(m.bindMatrixInverse);
        const ci = Math.floor(q.x / h), cj = Math.floor(q.y / h), ck = Math.floor(q.z / h);
        for (let di = -1; di <= 1; di++)
          for (let dj = -1; dj <= 1; dj++)
            for (let dk = -1; dk <= 1; dk++) {
              const L = G.cells.get(cellKey(ci + di, cj + dj, ck + dk));
              if (!L) continue;
              for (const i of L) {
                if (n >= R.perDab) return n;
                const id = m.id * 16777216 + i;
                if (this.taken.has(id)) continue;
                const dx = P.getX(i) - q.x, dy = P.getY(i) - q.y, dz = P.getZ(i) - q.z;
                if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
                this.taken.add(id);
                if (this.rand() > share) continue;
                n += this.drop(m, i, tip, fallback, L0) ? 1 : 0;
              }
            }
      }
    }
    return n;
  }
  /** (WP-FURBRUSH) Clippings from a coat under the brush at world (m): at random within the radius, falling from there. */
  spray({ world, radius = 0.02, strength = 1, camera = null, colour = null, len = null } = {}) {
    const R = this.R, g = this.fig?.group;
    if (!world || !g) return 0;
    const w = Array.isArray(world) ? _w.fromArray(world) : _w.copy(world);
    if (camera && camera.getWorldPosition(_v).distanceTo(w) > R.maxDist) return 0;
    const n = Math.round((R.coat?.perDab ?? 20) * Math.min(1, Math.max(0, strength) * 2));
    if (!n) return 0;
    g.updateMatrixWorld(true);
    const k = g.getWorldScale(new THREE.Vector3()).x || 1;
    const c = g.worldToLocal(w.clone()), r = radius / k;
    const rgb = Array.isArray(colour) ? colour.slice(0, 3) : _c.set(colour ?? R.colour).toArray();
    const L0 = (Number.isFinite(len) && len > 0 ? len * R.lenShare : (R.len[0] + R.len[1]) * 0.25) / k;
    const rnd = this.rand;
    if (!this.lines.parent) g.add(this.lines);
    for (let i = 0; i < n; i++) {
      const p = [c.x + (rnd() - 0.5) * 1.6 * r, c.y + (rnd() - 0.5) * 1.6 * r, c.z + (rnd() - 0.5) * 1.6 * r];
      this.sim.spawn(p, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], L0 * (0.5 + rnd() * 0.7), rgb, [(rnd() - 0.5) * 0.05, -0.02, (rnd() - 0.5) * 0.05]);
    }
    this.lines.visible = true;
    return n;
  }
  /** One clipping from a hair vertex: where it is drawn now (skinned), in his frame; falling from its place, turned at random. */
  drop(m, i, tip, fallback, L0) {
    const p = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld);
    this.fig.group.worldToLocal(p);
    if (!Number.isFinite(p.x + p.y + p.z)) return false;
    // (the cards' tip colour is sRGB; the lines' vertex colours linear)
    const rgb = tip ? _c.setRGB(tip.getX(i), tip.getY(i), tip.getZ(i), THREE.SRGBColorSpace).toArray() : fallback;
    const r = this.rand;
    const dir = [r() - 0.5, r() - 0.5, r() - 0.5];
    const len = L0 * (0.5 + r() * 0.7);
    if (!this.lines.parent) this.fig.group.add(this.lines);
    this.sim.spawn(p.toArray(), dir, len, rgb, [(r() - 0.5) * 0.05, -0.02, (r() - 0.5) * 0.05]);
    this.lines.visible = true;
    return true;
  }
  /** (WP-APEFUR) The creature's body's colliders as posed now (made again when its meshes changed), or null. */
  bodyCols() {
    if (!this.body || !this.sim.count) return null;
    let meshes = null;
    try {
      meshes = this.body() ?? [];
    } catch {
      meshes = [];
    }
    const key = meshes.map((m) => m?.geometry?.uuid).join('|');
    // (none to be had: kept as none till its meshes change, not fitted again each frame)
    if (!this.bodyB || this.bodyB.key !== key) this.bodyB = bodyColliders(meshes, this.fig?.group, this.R.coat?.collide) ?? { key, cols: null, update() {} };
    else this.bodyB.update();
    return this.bodyB?.cols ?? null;
  }
  /** dt s on: the clippings stepped against his colliders now (his hair's, with what he wears; a creature's body) and the floor, drawn. */
  tick(dt) {
    const H = this.fig.hair;
    let cols = [];
    try {
      cols = H?.chainColliders?.() ?? [];
    } catch {
      cols = [];
    }
    const pad = this.R.pad;
    const body = this.bodyCols(), bp = this.R.coat?.collide?.pad ?? pad;
    const push = cols.length && body?.length ? (p) => pushAll(p, cols, pad, 2) | pushAll(p, body, bp, 2) : cols.length ? (p) => pushAll(p, cols, pad, 2) : body?.length ? (p) => pushAll(p, body, bp, 2) : null;
    this.sim.step(dt, push, this.floor);
    const n = this.sim.write(this.pos, this.col);
    this.geo.setDrawRange(0, n * 2);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.lines.visible = n > 0;
    return n;
  }
  dispose() {
    this.sim.clear();
    this.lines.parent?.remove(this.lines);
    this.geo.dispose();
    this.mat.dispose();
  }
}
