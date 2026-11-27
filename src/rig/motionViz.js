import * as THREE from 'three';

/**
 * Seeing the moves in the Rig (rig/stage.js): the skeleton over the figure, and the flow of a
 * clip (its joints' trails, onion skins, a strobe of the whole move, velocity arrows).
 *
 *  - Skeleton view (SkeletonView): the bones as lines and the joints as points over whatever rig
 *    object is shown, during play and paused: over the body, with the body ghosted, or alone (the
 *    body hidden). The bones picked are drawn in the accent colour. Where the skeleton comes
 *    from (a "source": { names, pairs, read(out: Float32Array) → count }):
 *      figureSkeleton(fig)    a human's bones (operator/rig.js OperatorFigure.bones: the squad,
 *                             the crowd's sculpted figures, the dog and animals once they are on
 *                             the stage with bones)
 *      boneSkeleton(root)     any skinned object: every THREE.Bone under root and its parent
 *      chainSkeleton(fn, M)   chains of points (fn() → [{ name, pts: [[x, y, z]] }]) in the frame
 *                             of the object M: the dragon's (ai/dragon.js dragonZones: the head,
 *                             neck, body, tail, wings and legs)
 *  - The flow of a clip (FlowViz), from the clip sampled once (samplesFrom: the joints' points at
 *    each frame), built once per clip or edit (build), shown each frame by switching what is
 *    visible (show: no geometry made then):
 *      trails    the chosen joints' paths (the hands, feet, head, pelvis, the weapon's muzzle),
 *                coloured by speed (blue slow, through green and yellow, to red fast), a tick
 *                across them at each frame and a longer white one at each key: spacing and timing
 *      onion     the whole skeleton at several frames before (blue) and after (orange) the one
 *                shown, fading with distance
 *      strobe    the skeleton at every Nth frame along the root path: the whole move in one
 *                picture (a chronophotograph)
 *      arrows    the velocity of the picked joint where it is now (its length: the speed)
 *    Samples in world space (a parkour act: carried along its path) or in the figure's (a clip
 *    played in place: the flow goes with him; the stage sets its matrix each frame: follow()).
 *
 * The node tests build and show them with three.js alone (no renderer).
 */
export const SKELETON_MODES = [['off', '🦴 Off'], ['over', '🦴 Over the body'], ['ghost', '🦴 Body ghosted'], ['only', '🦴 Skeleton only']];
/** The joints a trail can follow (a human's bones; muzzle: the weapon's muzzle point). */
export const TRAIL_JOINTS = { handL: 'Left hand', handR: 'Right hand', footL: 'Left foot', footR: 'Right foot', head: 'Head', hips: 'Pelvis', muzzle: 'Weapon muzzle' };
/** A human skeleton's bones drawn (not the root, the bag, the drone, the magazine). */
export const HUMAN_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL', 'weapon'];
const SPEED_MAX = 5; // (m/s: the top of the trails' colour ramp)

/* ---------- skeleton sources ---------- */
const _v = new THREE.Vector3();
/** A human figure's skeleton: its bones by name, each to its parent. */
export function figureSkeleton(fig, names = HUMAN_BONES) {
  const N = names.filter((n) => fig.bones?.[n]);
  const B = N.map((n) => fig.bones[n]);
  const pairs = [];
  B.forEach((b, i) => {
    const j = B.indexOf(b.parent);
    if (j >= 0) pairs.push(j, i);
  });
  // (the head's top: a point a little above the head bone, so the head is a bone too)
  const top = new THREE.Vector3(0, 0.12, 0.02);
  const ih = N.indexOf('head');
  const names2 = ih >= 0 ? [...N, 'headTop'] : N;
  if (ih >= 0) pairs.push(ih, N.length);
  return {
    names: names2,
    pairs,
    read(out) {
      B.forEach((b, i) => b.getWorldPosition(_v).toArray(out, i * 3));
      if (ih >= 0) B[ih].localToWorld(_v.copy(top)).toArray(out, N.length * 3);
      return names2.length;
    },
  };
}
/** Any object's bones (THREE.Bone under root), each to its parent bone. */
export function boneSkeleton(root) {
  const B = [];
  root.traverse((o) => o.isBone && B.push(o));
  const pairs = [];
  B.forEach((b, i) => {
    const j = B.indexOf(b.parent);
    if (j >= 0) pairs.push(j, i);
  });
  return { names: B.map((b, i) => b.name || 'bone' + i), pairs, read: (out) => (B.forEach((b, i) => b.getWorldPosition(_v).toArray(out, i * 3)), B.length) };
}
/**
 * Chains of points (fn() → [{ name, pts: [[x, y, z]] }], recomputed when read) in the frame of
 * the object frameObj (its matrixWorld): each chain's points joined in order.
 */
export function chainSkeleton(fn, frameObj = null) {
  const src = { names: [], pairs: [], read: null };
  src.read = (out) => {
    const C = fn() ?? [];
    let n = 0;
    src.pairs.length = 0;
    src.names.length = 0;
    frameObj?.updateWorldMatrix?.(true, false);
    for (const c of C) {
      c.pts.forEach((p, i) => {
        if ((n + 1) * 3 > out.length) return;
        _v.set(p[0], p[1], p[2]);
        if (frameObj) _v.applyMatrix4(frameObj.matrixWorld);
        _v.toArray(out, n * 3);
        src.names.push(`${c.name}${i}`);
        if (i) src.pairs.push(n - 1, n);
        n++;
      });
    }
    return n;
  };
  return src;
}

/* ---------- the skeleton over the body ---------- */
const MAXJ = 256;
export class SkeletonView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'skeletonView';
    this.group.renderOrder = 9;
    this.pos = new Float32Array(MAXJ * 3);
    const seg = new THREE.BufferGeometry();
    this.segPos = new THREE.BufferAttribute(new Float32Array(MAXJ * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.segCol = new THREE.BufferAttribute(new Float32Array(MAXJ * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    seg.setAttribute('position', this.segPos);
    seg.setAttribute('color', this.segCol);
    this.lines = new THREE.LineSegments(seg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));
    this.lines.renderOrder = 9;
    this.lines.frustumCulled = false;
    const pts = new THREE.BufferGeometry();
    this.ptPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    pts.setAttribute('position', this.ptPos);
    this.joints = new THREE.Points(pts, new THREE.PointsMaterial({ color: '#ffffff', size: 6, sizeAttenuation: false, depthTest: false, transparent: true }));
    this.joints.renderOrder = 10;
    this.joints.frustumCulled = false;
    this.group.add(this.lines, this.joints);
    this.group.visible = false;
    scene?.add(this.group);
    this.src = null;
    this.mode = 'off';
    this.body = null;
    this.saved = new Map();
    this.picked = new Set();
  }
  /** The source to draw (figureSkeleton, boneSkeleton, chainSkeleton) and the body under it (to ghost or hide). */
  setSource(src, body = null) {
    if (this.src === src && this.body === body) return this;
    this.setBody(null);
    this.src = src;
    this.body = body;
    this.applyMode();
    return this;
  }
  /** off | over | ghost | only. */
  setMode(m) {
    this.mode = SKELETON_MODES.some(([k]) => k === m) ? m : 'off';
    this.applyMode();
    return this;
  }
  /** The bones picked (names), drawn in the accent colour. */
  pick(names) {
    this.picked = new Set([].concat(names ?? []).filter(Boolean));
    return this;
  }
  applyMode() {
    this.group.visible = this.mode !== 'off' && !!this.src;
    this.setBody(this.mode === 'ghost' || this.mode === 'only' ? this.body : null, this.mode);
  }
  /** The body ghosted (its meshes in a see-through material) or hidden; null: as it was. */
  setBody(body, mode) {
    for (const [m, s] of this.saved) {
      m.material = s.material;
      m.visible = s.visible;
    }
    this.saved.clear();
    if (!body) return;
    this.ghost ??= new THREE.MeshBasicMaterial({ color: '#9fb4c8', transparent: true, opacity: 0.16, depthWrite: false });
    // (hidden by a material that draws nothing: the figure sets some parts' visibility itself each frame)
    this.hidden ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    body.traverse((m) => {
      if (!m.isMesh || m === this.lines || m.userData?.noGhost) return;
      this.saved.set(m, { material: m.material, visible: m.visible });
      m.material = mode === 'only' ? this.hidden : this.ghost;
    });
  }
  /** Each frame while shown: the bones where they are now (cheap: a few dozen points). */
  update() {
    // (each frame: a stage may hide what is not its own, the dragon's its soldiers' things)
    this.group.visible = this.mode !== 'off' && !!this.src;
    if (!this.group.visible) return 0;
    const n = this.src.read(this.pos);
    const P = this.src.pairs, S = this.segPos.array, C = this.segCol.array;
    const k = Math.min(P.length / 2, MAXJ * 2 - 1);
    for (let i = 0; i < k; i++) {
      const a = P[i * 2], b = P[i * 2 + 1];
      S.set(this.pos.subarray(a * 3, a * 3 + 3), i * 6);
      S.set(this.pos.subarray(b * 3, b * 3 + 3), i * 6 + 3);
      const on = this.picked.has(this.src.names[b]);
      const c = on ? [1, 0.6, 0.29] : [0.49, 0.86, 1];
      C.set(c, i * 6);
      C.set(c, i * 6 + 3);
    }
    this.lines.geometry.setDrawRange(0, k * 2);
    this.joints.geometry.setDrawRange(0, n);
    this.segPos.needsUpdate = this.segCol.needsUpdate = this.ptPos.needsUpdate = true;
    return n;
  }
  dispose() {
    this.setBody(null);
    this.group.parent?.remove(this.group);
    this.lines.geometry.dispose();
    this.joints.geometry.dispose();
    this.lines.material.dispose();
    this.joints.material.dispose();
    this.ghost?.dispose();
    this.hidden?.dispose();
  }
}

/* ---------- the flow of a clip ---------- */
/** The colour for a speed (m/s): blue, green, yellow, red. */
export function speedColour(v, out = [0, 0, 0]) {
  const t = Math.max(0, Math.min(1, v / SPEED_MAX));
  const stops = [[0.3, 0.55, 1], [0.3, 0.9, 0.45], [1, 0.85, 0.25], [1, 0.3, 0.2]];
  const x = t * 3, i = Math.min(2, Math.floor(x)), f = x - i;
  for (let k = 0; k < 3; k++) out[k] = stops[i][k] + (stops[i + 1][k] - stops[i][k]) * f;
  return out;
}
/**
 * The samples a flow is built from: n + 1 frames (phases i / n) of the clip (T s long), each the
 * points of the skeleton's joints (names, pairs as a skeleton source's) and of the trail joints.
 * sampleAt(u) poses the figure there and returns { skel: Float32Array (names × 3), joints: { name:
 * [x, y, z] } }. keys: the phases the clip's keys are at.
 */
export function samplesFrom(sampleAt, { n, T, names, pairs, keys = [], space = 'world' }) {
  const frames = [];
  for (let i = 0; i <= n; i++) {
    const s = sampleAt(i / n);
    frames.push({ u: i / n, skel: Float32Array.from(s.skel), joints: Object.fromEntries(Object.entries(s.joints).map(([k, p]) => [k, p.slice()])) });
  }
  return { n, T, names, pairs, keys: keys.slice(), space, frames };
}
const ONION_COL = [new THREE.Color('#2f8cff'), new THREE.Color('#ff7a1a')];
export class FlowViz {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = 'flowViz';
    this.root.matrixAutoUpdate = false;
    scene?.add(this.root);
    this.key = null;
    this.builds = 0;
    this.S = null;
    this.trails = new THREE.Group();
    this.frames = new THREE.Group();
    this.base = new THREE.Group();
    this.root.add(this.trails, this.frames, this.base);
    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.3, 0xffffff, 0.06, 0.035);
    this.arrow.visible = false;
    this.arrow.traverse((o) => {
      if (o.material) {
        o.material.depthTest = false;
        o.material.transparent = true;
      }
      o.renderOrder = 11;
    });
    this.root.add(this.arrow);
    this.shown = '';
  }
  /**
   * Built for key (the clip and its edit: anything else and it is built again): sample() → the
   * samples (samplesFrom), called only then; base (optional) → the built-in's samples, drawn as
   * faint lines under the edited trails. → whether it was built now.
   */
  update(key, sample, base = null, joints = Object.keys(TRAIL_JOINTS)) {
    const k = key + '|' + joints.join();
    if (k === this.key) return false;
    this.key = k;
    this.build(sample(), base?.() ?? null, joints);
    return true;
  }
  /** Out of date: built again at the next update. */
  invalidate() {
    this.key = null;
  }
  clear() {
    for (const g of [this.trails, this.frames, this.base])
      for (const o of [...g.children]) {
        g.remove(o);
        o.geometry?.dispose();
        o.material?.dispose();
      }
  }
  build(S, B, joints) {
    this.clear();
    this.builds++;
    this.S = S;
    this.shown = '';
    if (!S?.frames?.length) return;
    const n = S.frames.length - 1, dt = S.T / Math.max(1, n);
    const col = [0, 0, 0];
    // the trails: by speed, ticks at the frames, longer white ones at the keys
    for (const j of joints) {
      if (!S.frames[0].joints[j]) continue;
      const P = S.frames.map((f) => f.joints[j]);
      const pos = new Float32Array(P.length * 3), cols = new Float32Array(P.length * 3);
      P.forEach((p, i) => {
        pos.set(p, i * 3);
        const q = P[Math.min(n, i + 1)], r = P[Math.max(0, i - 1)];
        const v = Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) / (dt * (Math.min(n, i + 1) - Math.max(0, i - 1)) || 1);
        cols.set(speedColour(v, col), i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
      line.name = 'trail:' + j;
      line.renderOrder = 8;
      // ticks: across the path at each frame (and the keys)
      const tk = [];
      const tan = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const tick = (u, len) => {
        const x = u * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
        const a = P[i], b = P[i + 1] ?? a;
        const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
        tan.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (tan.lengthSq() < 1e-10) tan.set(0, 0, 1);
        side.crossVectors(tan, up);
        if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
        side.normalize().multiplyScalar(len / 2);
        tk.push(p[0] - side.x, p[1] - side.y, p[2] - side.z, p[0] + side.x, p[1] + side.y, p[2] + side.z);
      };
      for (let i = 0; i <= n; i++) tick(i / n, 0.025);
      const nf = tk.length / 6;
      for (const u of S.keys) tick(u, 0.07);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tk), 3));
      const tc = new Float32Array(tk.length);
      for (let i = 0; i < tk.length / 3; i++) tc.set(i < nf * 2 ? [0.75, 0.75, 0.75] : [1, 1, 1], i * 3);
      tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
      const ticks = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.85 }));
      ticks.name = 'ticks:' + j;
      ticks.renderOrder = 8;
      this.trails.add(line, ticks);
    }
    // the built-in's paths, faint, under the edited ones
    if (B?.frames?.length)
      for (const j of joints) {
        if (!B.frames[0].joints[j]) continue;
        const g = new THREE.BufferGeometry().setFromPoints(B.frames.map((f) => new THREE.Vector3(...f.joints[j])));
        const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#c8c8c8', transparent: true, opacity: 0.35, depthTest: false, dashSize: 0.03, gapSize: 0.02 }));
        l.computeLineDistances();
        l.name = 'base:' + j;
        l.renderOrder = 7;
        this.base.add(l);
      }
    // the skeleton at every frame (onion and strobe show some of them)
    for (const f of S.frames) {
      const pos = new Float32Array(S.pairs.length * 3);
      for (let i = 0; i < S.pairs.length; i++) pos.set(f.skel.subarray(S.pairs[i] * 3, S.pairs[i] * 3 + 3), i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const c = new THREE.Color().setHSL(0.62 - 0.58 * f.u, 0.95, 0.55);
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.6, depthTest: false }));
      l.userData.colour = c;
      l.renderOrder = 7;
      l.visible = false;
      this.frames.add(l);
    }
  }
  /** Samples in the figure's frame: the flow drawn where he is now (m: his group's matrixWorld). */
  follow(m) {
    if (this.S?.space === 'figure' && m) this.root.matrix.copy(m);
    else this.root.matrix.identity();
    this.root.matrixWorldNeedsUpdate = true;
  }
  /**
   * Each frame: what is shown, at phase u (no geometry made: only what is visible, and the onion's
   * frames' fading). o: { trails, base, onion (frames each side), onionStep, strobe (0: off, else
   * every Nth frame), arrows, joint (the arrow's) }.
   */
  show(o = {}, u = 0) {
    const S = this.S;
    this.trails.visible = !!o.trails && !!S;
    this.base.visible = !!o.trails && o.base !== false && !!S;
    if (!S) {
      this.frames.visible = this.arrow.visible = false;
      return;
    }
    const n = S.frames.length - 1;
    const cur = Math.round(u * n);
    const sig = `${o.onion | 0}:${o.onionStep | 0}:${o.strobe | 0}:${o.onion ? cur : -1}`;
    this.frames.visible = !!(o.onion || o.strobe);
    if (sig !== this.shown) {
      this.shown = sig;
      const F = this.frames.children;
      for (const l of F) l.visible = false;
      if (o.strobe > 0)
        for (let i = 0; i <= n; i += o.strobe) {
          const l = F[i];
          l.visible = true;
          l.material.color.copy(l.userData.colour);
          l.material.opacity = 0.85;
        }
      if (o.onion > 0) {
        const st = Math.max(1, o.onionStep | 0 || 1);
        for (let k = 1; k <= o.onion; k++)
          for (const s of [-1, 1]) {
            const i = cur + s * k * st;
            if (i < 0 || i > n) continue;
            const l = F[i];
            l.visible = true;
            l.material.color.copy(ONION_COL[s < 0 ? 0 : 1]);
            l.material.opacity = 0.95 * (1 - (k - 1) / (o.onion + 0.5));
          }
      }
    }
    // the picked joint's velocity where it is now
    const P = o.arrows && S.frames[0].joints[o.joint] ? S.frames.map((f) => f.joints[o.joint]) : null;
    this.arrow.visible = !!P;
    if (P) {
      const x = Math.max(0, Math.min(n, u * n)), i = Math.min(n - 1, Math.floor(x)), f = x - i;
      const a = P[i], b = P[i + 1] ?? a;
      const dt = S.T / Math.max(1, n);
      const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).divideScalar(dt);
      const sp = v.length();
      this.arrow.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
      if (sp > 1e-4) this.arrow.setDirection(v.normalize());
      this.arrow.setLength(Math.max(0.05, Math.min(1.5, sp * 0.15)), 0.06, 0.035);
      this.arrow.setColor(new THREE.Color(...speedColour(sp)));
    }
  }
  dispose() {
    this.clear();
    this.root.parent?.remove(this.root);
    this.arrow.dispose?.();
  }
}
