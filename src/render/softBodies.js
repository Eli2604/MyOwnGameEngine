import * as THREE from 'three';
import { mat } from './materials.js';
import { cullDynamic } from './culling.js';
import { centreOf } from '../sim/softBodies.js';

/**
 * Soft bodies drawn (sim/softBodies.js; PLAN3 FF): each soft net of world.lines as its skin's mesh,
 * its points where the solver has them, its normals made again as it moves, its triangles with a
 * parted edge left out (a burst balloon's rags, a slit). Materials from the library
 * (render/materials.js mat): a balloon's latex its clear coat's sheen (carPaint: the wet gloss of
 * rubber blown thin), a ball's rubber, a beach ball's plastic in its six panels, jelly translucent,
 * the water bed's vinyl, a sandbag's burlap (its uv from its shape as made). A balloon's string a
 * line from its knot through its points; the fairground's darts in flight and a shot's trace.
 *
 * Level of detail (render/quality.js softBodies, sim/lines.js stepLines net.lod): 'sim' as solved;
 * 'wobble' (not stepped) it breathes as drawn: a slow scale about its middle, a balloon's sway, no
 * buffer written; 'still' as it was. Each mesh its own bounds as its buffer is written
 * (render/culling.js cullDynamic): culled by every pass's own camera.
 *
 *   new SoftRenderer(parent)
 *   update(world, { t })     every frame
 */
const KIND_LOOK = {
  balloon: (c) => mat('carPaint', { color: c, rough: 0.32 }),
  ball: (c) => mat('rubber', { color: c, rough: 0.6 }),
  beachBall: () => mat('plastic', { color: '#ffffff', rough: 0.3, vertexColors: true }),
  jelly: (c) => mat('plastic', { color: c, rough: 0.08, opacity: 0.72, transparent: true, depthWrite: false }),
  waterBed: (c) => mat('plastic', { color: c, rough: 0.22 }),
  sandbag: (c) => mat('canvas', { color: c, dirt: 0.3 }),
};
const PANELS = ['#d8262c', '#ffffff', '#f2c230', '#ffffff', '#2f6fb8', '#ffffff'];

export class SoftRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'softBodies';
    parent.add(this.group);
    this.items = new Map(); // net → { mesh, string, ver }
    this.stringMat = new THREE.LineBasicMaterial({ color: 0xe8e4dc });
    this.dartMat = mat('steel', { rough: 0.4, maps: false });
    this.flightMat = mat('plastic', { color: '#d8262c', rough: 0.5 });
    this.traceMat = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.8 });
    this.darts = [];
    this.traces = [];
    this.stats = { nets: 0, written: 0, wobble: 0, tris: 0 };
  }

  build(N) {
    const n = N.nSurf;
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pos);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    // uv from its shape as made: round ones by longitude and height, boxes by their faces' two widest axes
    const uv = new Float32Array(n * 2), R = N.restShape, S = N.size;
    const col = N.kindName === 'beachBall' ? new Float32Array(n * 3) : null;
    for (let k = 0; k < n; k++) {
      const x = R[k * 3], y = R[k * 3 + 1], z = R[k * 3 + 2];
      if (N.K.shape === 'box') (uv[k * 2] = (x + z) / Math.max(S[0], S[2])), (uv[k * 2 + 1] = (y + z * 0.5) / Math.max(S[1], 0.1));
      else (uv[k * 2] = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * 3), (uv[k * 2 + 1] = y / S[1] + 0.5);
      if (col) {
        const c = new THREE.Color(Math.abs(y) > S[1] * 0.93 ? '#ffffff' : PANELS[Math.floor(((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * 6) % 6)]);
        col.set([c.r, c.g, c.b], k * 3);
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const look = KIND_LOOK[N.kindName] ?? KIND_LOOK.ball;
    const mesh = new THREE.Mesh(geo, look(N.color ?? '#aa3333'));
    mesh.castShadow = N.kindName !== 'jelly';
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = true;
    cullDynamic(mesh, { attr: pos, pad: 0.05 });
    this.group.add(mesh);
    let string = null;
    if (N.nStr) {
      const sg = new THREE.BufferGeometry();
      const sp = new THREE.BufferAttribute(new Float32Array((N.nStr + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage);
      sg.setAttribute('position', sp);
      string = new THREE.Line(sg, this.stringMat);
      cullDynamic(string, { attr: sp, pad: 0.02 });
      this.group.add(string);
    }
    const it = { mesh, string, ver: -1, edge: this.edgeIndex(N), phase: (N.id.length * 1.7 + n) % 6.28 };
    this.items.set(N, it);
    return it;
  }

  /** Each triangle's three skin constraints (to leave out the ones with a parted edge). */
  edgeIndex(N) {
    const at = new Map();
    for (let c = 0; c < N.structEnd - N.nStr; c++) {
      const a = N.a[c * 2], b = N.a[c * 2 + 1];
      at.set(a < b ? a * N.n + b : b * N.n + a, c);
    }
    const T = N.tris, out = new Int32Array(T.length);
    for (let t = 0; t < T.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = T[t + e], b = T[t + ((e + 1) % 3)];
        out[t + e] = at.get(a < b ? a * N.n + b : b * N.n + a) ?? -1;
      }
    return out;
  }

  /** Its triangles whole (none of their edges parted): the index made again when a constraint parted. */
  index(N, it) {
    const T = N.tris, E = it.edge, keep = [];
    for (let t = 0; t < T.length; t += 3) {
      if ((E[t] >= 0 && N.broken[E[t]]) || (E[t + 1] >= 0 && N.broken[E[t + 1]]) || (E[t + 2] >= 0 && N.broken[E[t + 2]])) continue;
      keep.push(T[t], T[t + 1], T[t + 2]);
    }
    it.mesh.geometry.setIndex(keep);
    // (a burst one's rags: both faces seen)
    if (N.popped && it.mesh.material.side !== THREE.DoubleSide) it.mesh.material = (KIND_LOOK[N.kindName] === KIND_LOOK.balloon ? mat('carPaint', { color: N.color, rough: 0.32, side: THREE.DoubleSide }) : it.mesh.material);
    it.ver = N.version;
    it.tris = keep.length / 3;
  }

  write(N, it) {
    const p = it.mesh.geometry.attributes.position.array, x = N.x;
    for (let k = 0; k < N.nSurf * 3; k++) p[k] = x[k];
    it.mesh.geometry.attributes.position.needsUpdate = true;
    it.mesh.geometry.computeVertexNormals();
    if (it.string) {
      const s = it.string.geometry.attributes.position.array;
      const kn = N.knot * 3;
      s[0] = x[kn];
      s[1] = x[kn + 1];
      s[2] = x[kn + 2];
      for (let q = 0; q < N.nStr; q++) for (let c = 0; c < 3; c++) s[(q + 1) * 3 + c] = x[(N.nSurf + q) * 3 + c];
      it.string.geometry.attributes.position.needsUpdate = true;
    }
    it.mesh.position.set(0, 0, 0);
    it.mesh.scale.setScalar(1);
  }

  update(world, o = {}) {
    const nets = world?.lines ?? [];
    const t = o.t ?? 0;
    const seen = new Set();
    const st = (this.stats = { nets: 0, written: 0, wobble: 0, tris: 0 });
    for (const N of nets) {
      if (N.type !== 'soft') continue;
      seen.add(N);
      st.nets++;
      const it = this.items.get(N) ?? this.build(N);
      if (it.ver !== N.version) this.index(N, it);
      st.tris += it.tris;
      if (N.lod === 'wobble' && it.ver >= 0 && it.written) {
        // breathing as drawn: a slow scale about its middle (no buffer written)
        const c = (it.c ??= centreOf(N));
        const s = 1 + 0.012 * Math.sin(t * (N.kindName === 'jelly' ? 6 : 1.3) + it.phase);
        it.mesh.scale.setScalar(s);
        it.mesh.position.set(c[0] * (1 - s), c[1] * (1 - s), c[2] * (1 - s));
        st.wobble++;
        continue;
      }
      if (N.lod === 'still' && it.written && !N.flying) continue;
      if (N.asleep && it.written && it.wver === N._moved) continue;
      this.write(N, it);
      it.written = true;
      it.wver = N._moved;
      it.c = null;
      st.written++;
    }
    for (const [N, it] of this.items)
      if (!seen.has(N)) {
        this.group.remove(it.mesh);
        it.mesh.geometry.dispose();
        if (it.string) this.group.remove(it.string), it.string.geometry.dispose();
        this.items.delete(N);
      }
    this.drawFair(world?.fairground);
  }

  /** The fairground's darts in flight and stuck, and a shot's trace (sim/fairground.js). */
  drawFair(F) {
    const darts = F?.darts ?? [];
    while (this.darts.length < darts.length) {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6), this.dartMat);
      shaft.rotation.x = Math.PI / 2;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 4), this.flightMat);
      fl.rotation.x = -Math.PI / 2;
      fl.position.z = -0.07;
      g.add(shaft, fl);
      this.group.add(g);
      this.darts.push(g);
    }
    for (let k = 0; k < this.darts.length; k++) {
      const g = this.darts[k], D = darts[k];
      g.visible = !!D;
      if (!D) continue;
      g.position.set(D.p[0], D.p[1], D.p[2]);
      const v = D.dir ?? D.v;
      g.lookAt(D.p[0] + v[0], D.p[1] + v[1], D.p[2] + v[2]);
    }
    const tr = F?.traces ?? [];
    while (this.traces.length < tr.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const L = new THREE.Line(g, this.traceMat);
      L.frustumCulled = true;
      this.group.add(L);
      this.traces.push(L);
    }
    for (let k = 0; k < this.traces.length; k++) {
      const L = this.traces[k], T = tr[k];
      L.visible = !!T;
      if (!T) continue;
      L.geometry.attributes.position.array.set([...T.a, ...T.b]);
      L.geometry.attributes.position.needsUpdate = true;
      L.geometry.computeBoundingSphere();
    }
  }

  dispose() {
    for (const it of this.items.values()) it.mesh.geometry.dispose(), it.string?.geometry.dispose();
    this.items.clear();
    this.group.parent?.remove(this.group);
  }
}
