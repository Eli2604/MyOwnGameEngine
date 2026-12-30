/**
 * The Rig's VFX on its stage (FEAT-365, light painting): each effect of the VFX library fixed to the
 * figure (its `attach`: a bone, or a held prop's tip; rig/vfxTrail.js) drawn there each frame, following
 * his animation (the transport's preview, its play, a film recorded from the stage):
 *
 *  - its particles (rig/vfx.js vfxShader, the effect's own shader) at the attachment;
 *  - its light trail: a ribbon facing the camera through the points the attachment went through
 *    (TrailRecorder: decimated by distance and angle, bounded), drawn additively, its colour × glow into
 *    the HDR (the bloom takes it), each point fading by its age (trailFade); the trail's own shader, no
 *    other material;
 *  - the stage dimmed while a trail with `dark` paints (its lights, environment and background by
 *    src/files/rules/lightPaint.json dark: the long exposure's dark room), as it was again after.
 *
 *   stepRigVfx(scene, fig, dt, clipT, o)   each frame, before the stage is drawn (rig/stage.js): fig the
 *                                          figure ({ bones } or a group with named bones), clipT the
 *                                          transport's time (the keys sampled at it; null: the layer's own
 *                                          clock), o: { storage, hidden }
 *   rigVfxLayer()                          the layer ({ clear(), readout() }); the VFX pane's 🧹 clears it
 *   attachWorld(fig, attach, out)          the attachment in the world (a Vector3), or null; a held prop's
 *                                          tip read from the 📦 object in that hand (fig.carried, objects/
 *                                          carry.js) when he holds one, else the prop's fixed tip
 *   attachSource(fig, attach)              where it is read from: 'object' (the 📦 object's tip), 'fixed' (a
 *                                          prop's tip of the rules), 'bone', or null
 *   heldOn(fig, bone)                      the 📦 object he holds on that hand (its holder), or null; the one
 *                                          he carries first, else an object of the Rig's bench his hands hold
 *                                          now (fig.benchHeld, rig/benchPropsStage.js: WP-BENCHTIP)
 *   heldTip(holder, bone)                  its tip in the holder's frame ({ at: Vector3, from: 'file' |
 *                                          'bounds' }, kept per model and grip), or null; a bench object's
 *                                          bounds read from that hand's grip point
 *
 * WP-LIGHTPAINT2: the same effects on the men in Play and in a film's world scene: rig/vfxWorld.js (StageEffect,
 * stepEffect and VfxLibraryReader shared from here).
 *
 * The library is read from the browser (rig/vfx.js loadVfxLibrary) and read again when it changes (the
 * pane's and the assistant's edits).
 */
import * as THREE from 'three';
import { VFX_STORAGE_KEY, loadVfxLibrary, sampleVfx, vfxShader } from './vfx.js';
import { TrailRecorder, sampleTrail, trailFade, attachLocal, rgb01, LIGHT_PAINT, isTipName, tipExtras, tipFromBounds } from './vfxTrail.js';

const MAX_PARTICLES = 600;
const LIB_EVERY = 20; // frames between looks at the stored library (paused too)

/** The bone named in the figure: its bones' table, else found by name in its group. */
function boneOf(fig, name) {
  return fig?.bones?.[name] ?? fig?.group?.getObjectByName?.(name) ?? fig?.getObjectByName?.(name) ?? null;
}

/**
 * The 📦 object he holds on that hand (its holder on him, its model loaded: objects/carry.js), or null. None carried:
 * an object of the Rig's bench his hands hold now (WP-BENCHTIP: fig.benchHeld, rig/benchPropsStage.js; drawn, its
 * model loaded, held by that hand or both).
 */
export function heldOn(fig, bone) {
  for (const h of fig?.carried ?? []) {
    const p = h.userData?.carry;
    if (h.parent && p && (p.at ?? 'handR') === bone && h.children.length) return h;
  }
  for (const g of fig?.benchHeld ?? []) {
    const B = g.userData?.benchHeld;
    if (g.parent && g.visible !== false && B?.model?.parent === g && B.bones.includes(bone)) return g;
  }
  return null;
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _bb = new THREE.Box3();
/**
 * The tip of the 📦 object a holder holds, in the holder's frame: from its file (a node named tip, lens, flame,
 * muzzle…, or a node's extras tip: [x, y, z]), else from its bounds (the far end of its longest axis from his grip).
 * Kept on the holder per model (the object changed: read again). → { at: Vector3, from } or null.
 * A bench object (WP-BENCHTIP: its group's userData.benchHeld): its model, and his grip the grip point of that hand
 * (bone) in its frame, not the holder's origin (kept per grip too: the grip points moved, read again).
 */
export function heldTip(holder, bone = null) {
  const B = holder?.userData?.benchHeld;
  const model = B ? B.model : holder?.children?.[0];
  if (!model) return null;
  const grip = (B && (B.grip?.[bone] ?? B.grip?.handR)) || [0, 0, 0];
  const key = B ? `${model.uuid}|${grip.join(',')}` : model.uuid;
  const C = holder.userData.vfxTip;
  if (C && C.key === key) return C.tip;
  holder.updateWorldMatrix(true, true);
  const inv = _m.copy(holder.matrixWorld).invert();
  let tip = null;
  // (its file: a node that names its tip, or a tip in a node's extras)
  model.traverse((o) => {
    if (tip) return;
    const ex = tipExtras(o.userData);
    if (ex) tip = { at: new THREE.Vector3(ex[0], ex[1], ex[2]).applyMatrix4(o.matrixWorld).applyMatrix4(inv), from: 'file' };
    else if (o !== model && isTipName(o.name)) tip = { at: o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), from: 'file' };
  });
  if (!tip) {
    // (its bounds in the holder's frame: each mesh's box brought there)
    const box = new THREE.Box3();
    model.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(_bb.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    });
    const at = box.isEmpty() ? null : tipFromBounds(box.min.toArray(), box.max.toArray(), grip);
    if (at) tip = { at: new THREE.Vector3(at[0], at[1], at[2]), from: 'bounds' };
  }
  holder.userData.vfxTip = { key, tip };
  return tip;
}

/** Where the attachment is read from: 'object' (the 📦 object in that hand), 'fixed' (a prop's tip of the rules), 'bone'; null: none. */
export function attachSource(fig, attach) {
  const L = attachLocal(attach);
  if (!L || !boneOf(fig, L.bone)) return null;
  if (!L.prop) return 'bone';
  const h = heldOn(fig, L.bone);
  return h && heldTip(h, L.bone) ? 'object' : 'fixed';
}

/** The attachment (an effect's attach) in the world, or null (no such bone, no attachment). */
export function attachWorld(fig, attach, out = new THREE.Vector3()) {
  const L = attachLocal(attach);
  if (!L) return null;
  const b = boneOf(fig, L.bone);
  if (!b) return null;
  b.updateWorldMatrix(true, false);
  // (WP-LIGHTPAINT2: a held prop's tip from the 📦 object in that hand, its offset still in the bone's frame)
  const h = L.prop ? heldOn(fig, L.bone) : null;
  const T = h ? heldTip(h, L.bone) : null;
  if (T) {
    h.updateWorldMatrix(true, false);
    _v.copy(T.at).applyMatrix4(h.matrixWorld).applyMatrix4(_m.copy(b.matrixWorld).invert());
    return out.set(_v.x + L.offset[0], _v.y + L.offset[1], _v.z + L.offset[2]).applyMatrix4(b.matrixWorld);
  }
  return out.set(L.at[0], L.at[1], L.at[2]).applyMatrix4(b.matrixWorld);
}

function seeds(n) {
  const a = new Float32Array(n * 3);
  let s = 7331;
  for (let i = 0; i < n * 3; i++) a[i] = (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  return a;
}

const TRAIL_VS = `
attribute vec3 aPrev;
attribute vec3 aNext;
attribute float aSide;
attribute float aWidth;
attribute vec3 aColour;
attribute float aAlpha;
attribute float aU;
uniform vec3 uColour2;
varying vec3 vCol;
varying float vA;
varying float vSide;
void main() {
  vec4 c = modelViewMatrix * vec4(position, 1.0);
  vec3 p = (modelViewMatrix * vec4(aPrev, 1.0)).xyz;
  vec3 n = (modelViewMatrix * vec4(aNext, 1.0)).xyz;
  vec3 tng = n - p;
  if (length(tng) < 1e-6) tng = vec3(1.0, 0.0, 0.0);
  vec3 side = cross(normalize(tng), normalize(-c.xyz));
  if (length(side) < 1e-6) side = vec3(0.0, 1.0, 0.0);
  c.xyz += normalize(side) * aSide * aWidth * 0.5;
  gl_Position = projectionMatrix * c;
  vCol = mix(aColour, uColour2, clamp(aU, 0.0, 1.0));
  vA = aAlpha;
  vSide = aSide;
}
`;
const TRAIL_FS = `
uniform float uGlow;
uniform float uOpacity;
varying vec3 vCol;
varying float vA;
varying float vSide;
void main() {
  // (soft across: bright on its line, nothing at its edges; its colour times the glow into the HDR)
  float edge = 1.0 - smoothstep(0.0, 1.0, abs(vSide));
  gl_FragColor = vec4(vCol * uGlow, vA * edge * uOpacity);
}
`;

/** One trail's ribbon: two vertices a point, a quad between two points of one stroke. */
class TrailRibbon {
  constructor(max) {
    this.max = max;
    const V = max * 2, g = new THREE.BufferGeometry();
    const f3 = () => new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const f1 = () => new THREE.BufferAttribute(new Float32Array(V), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', f3());
    g.setAttribute('aPrev', f3());
    g.setAttribute('aNext', f3());
    g.setAttribute('aColour', f3());
    g.setAttribute('aSide', f1());
    g.setAttribute('aWidth', f1());
    g.setAttribute('aAlpha', f1());
    g.setAttribute('aU', f1());
    const side = g.attributes.aSide.array;
    for (let i = 0; i < V; i++) side[i] = i % 2 ? -1 : 1;
    g.setIndex(new THREE.BufferAttribute(new Uint32Array((max - 1) * 6), 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColour2: { value: new THREE.Vector3(1, 1, 1) }, uGlow: { value: 1 }, uOpacity: { value: 1 } },
      vertexShader: TRAIL_VS,
      fragmentShader: TRAIL_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'vfxTrail';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.cols = new Map();
  }
  colour(h) {
    let c = this.cols.get(h);
    if (!c) this.cols.set(h, (c = rgb01(h)));
    return c;
  }
  /** Drawn through points (oldest first) for trail T at now (s). → the quads drawn. */
  update(points, T, now) {
    const g = this.mesh.geometry, A = g.attributes, n = Math.min(points.length, this.max);
    const P = points.length > n ? points.slice(points.length - n) : points;
    const span = n > 1 ? Math.max(1e-3, P[n - 1].t - P[0].t) : 1;
    for (let i = 0; i < n; i++) {
      const q = P[i], pr = P[Math.max(0, i - 1)], nx = P[Math.min(n - 1, i + 1)];
      const age = now - q.t, a = trailFade(age, T);
      const u = T.life > 0 ? age / T.life : (P[n - 1].t - q.t) / span;
      const c = this.colour(q.colour ?? T.colour), w = q.width ?? T.width;
      for (let s = 0; s < 2; s++) {
        const v = i * 2 + s;
        A.position.array.set(q.p, v * 3);
        A.aPrev.array.set(q.brk ? q.p : pr.p, v * 3);
        A.aNext.array.set(i + 1 < n && !P[i + 1].brk ? nx.p : q.p, v * 3);
        A.aColour.array.set(c, v * 3);
        A.aWidth.array[v] = w;
        A.aAlpha.array[v] = a;
        A.aU.array[v] = u;
      }
    }
    const idx = g.index.array;
    let k = 0;
    for (let i = 1; i < n; i++) {
      if (P[i].brk) continue;
      const a = (i - 1) * 2, b = i * 2;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = b;
      idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1;
    }
    for (const at of Object.values(A)) at.needsUpdate = true;
    g.index.needsUpdate = true;
    g.setDrawRange(0, k);
    const C2 = this.colour(T.colour2);
    this.mat.uniforms.uColour2.value.set(C2[0], C2[1], C2[2]);
    this.mat.uniforms.uGlow.value = T.glow;
    this.mat.uniforms.uOpacity.value = T.opacity;
    return k / 6;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** One effect on the stage (or on a man in the world: rig/vfxWorld.js): its particles at the attachment, its trail. */
export class StageEffect {
  constructor(group) {
    this.group = group;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds(MAX_PARTICLES), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    const S = vfxShader({});
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: S.uniforms, vertexShader: S.vertexShader, fragmentShader: S.fragmentShader, transparent: true, depthWrite: false }));
    this.points.name = 'vfxParticles';
    this.points.frustumCulled = false;
    this.rec = new TrailRecorder();
    this.ribbon = new TrailRibbon(this.rec.maxPoints);
    group.add(this.points, this.ribbon.mesh);
    this.at = new THREE.Vector3();
  }
  /** Its particles at p with the values P at the layer's time. */
  particles(P, p, time) {
    const S = vfxShader(P), M = this.points.material;
    for (const [k, u] of Object.entries(S.uniforms)) {
      if (k === 'uTime') continue;
      // (the colours: 0..255 in the effect, 0..1 in the shader)
      const v = k === 'uColour' || k === 'uColour2' ? u.value.map((c) => c / 255) : u.value;
      if (M.uniforms[k]) M.uniforms[k].value = v;
      else M.uniforms[k] = { value: v };
    }
    M.uniforms.uTime.value = time;
    const blend = S.blend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (M.blending !== blend) M.blending = blend;
    this.points.position.copy(p);
    this.points.geometry.setDrawRange(0, Math.max(1, Math.min(MAX_PARTICLES, Math.round(S.params.rate))));
  }
  dispose() {
    this.group.remove(this.points, this.ribbon.mesh);
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.ribbon.dispose();
  }
}

/**
 * One effect on fig for a frame: its particles at its attachment (its values at t, the layer's clock time), its trail
 * recorded (the pen lifted where the attachment is not: no bone, his figure hidden) and drawn. → { quads, dark }.
 */
export function stepEffect(it, d, fig, t, time, shown = true) {
  const p = fig && shown ? attachWorld(fig, d.attach, it.at) : null;
  it.points.visible = !!p;
  if (p) it.particles(sampleVfx(d, t), p, time);
  const T = sampleTrail(d, t);
  it.ribbon.mesh.visible = !!T;
  if (!T) return { quads: 0, dark: false };
  if (T.on && p) it.rec.push([p.x, p.y, p.z], time, { colour: T.colour, width: T.width });
  else it.rec.lift();
  it.rec.prune(time, T.life);
  return { quads: it.ribbon.update(it.rec.points, T, time), dark: !!(d.trail?.dark && T.on) };
}

/** The stored VFX library, read again when it changed (looked at every LIB_EVERY reads). */
export class VfxLibraryReader {
  constructor() {
    this.lib = null;
    this.raw = undefined;
    this.at = 0;
  }
  read(storage = globalThis.localStorage) {
    if (this.lib && ++this.at < LIB_EVERY) return this.lib;
    this.at = 0;
    let raw = null;
    try {
      raw = storage?.getItem(VFX_STORAGE_KEY) ?? null;
    } catch {
      raw = null;
    }
    if (raw !== this.raw || !this.lib) {
      this.raw = raw;
      this.lib = loadVfxLibrary(storage);
    }
    return this.lib;
  }
}

export class RigVfxLayer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'rigVfx';
    scene.add(this.group);
    this.items = new Map();
    this.time = 0;
    this.reader = new VfxLibraryReader();
    this.darkOn = false;
    this.quads = 0;
  }
  /** The stored library (read again when it changed). */
  library(storage = globalThis.localStorage) {
    return this.reader.read(storage);
  }
  /** Each frame: the effects fixed to fig drawn at clipT (their keys), their trails recorded. */
  step(fig, dt = 0, clipT = null, o = {}) {
    this.time += Math.max(0, dt);
    const lib = this.library(o.storage);
    const on = Object.values(lib.items).filter((d) => d.attach);
    for (const [id, it] of this.items) if (!on.some((d) => d.id === id)) (it.dispose(), this.items.delete(id));
    this.group.visible = !o.hidden;
    let dark = false;
    this.quads = 0;
    const t = clipT ?? this.time;
    for (const d of on) {
      let it = this.items.get(d.id);
      if (!it) this.items.set(d.id, (it = new StageEffect(this.group)));
      const r = stepEffect(it, d, fig, t, this.time);
      this.quads += r.quads;
      if (r.dark) dark = true;
    }
    this.setDark(dark && !o.hidden);
  }
  /** The trails cleared (the pane's 🧹 Clear trails). */
  clear() {
    for (const it of this.items.values()) it.rec.clear();
  }
  /** What is on the stage: { effects, points, quads, dark }; fig given: each effect's source (attachSource: 'object', 'fixed', 'bone'). */
  readout(fig = null) {
    let points = 0;
    for (const it of this.items.values()) points += it.rec.points.length;
    const out = { effects: this.items.size, points, quads: this.quads, dark: this.darkOn };
    if (fig) out.sources = Object.fromEntries(Object.values(this.reader.lib?.items ?? {}).filter((d) => d.attach && this.items.has(d.id)).map((d) => [d.id, attachSource(fig, d.attach)]));
    return out;
  }
  /** The stage dimmed (the long exposure's dark room) or as it was. */
  setDark(on) {
    if (!on && !this.darkOn) return;
    this.darkOn = on;
    const K = LIGHT_PAINT.dark, S = this.scene;
    const dim = (o, key, k, U) => {
      if (on) {
        if (U[`${key}Set`] !== o[key]) U[`${key}Base`] = o[key];
        o[key] = U[`${key}Set`] = U[`${key}Base`] * k;
      } else if (U[`${key}Base`] !== undefined) {
        if (o[key] === U[`${key}Set`]) o[key] = U[`${key}Base`];
        delete U[`${key}Base`];
        delete U[`${key}Set`];
      }
    };
    S.traverse((o) => o.isLight && dim(o, 'intensity', K.lights, (o.userData.lightPaint ??= {})));
    const U = (S.userData.lightPaint ??= {});
    if (typeof S.environmentIntensity === 'number') dim(S, 'environmentIntensity', K.env, U);
    if (typeof S.backgroundIntensity === 'number') dim(S, 'backgroundIntensity', K.background, U);
    if (S.background?.isColor) {
      if (on) {
        if (!U.bg || !S.background.equals(U.bgSet)) U.bg = S.background.clone();
        S.background.copy(U.bg).multiplyScalar(K.background);
        U.bgSet = S.background.clone();
      } else if (U.bg) {
        if (S.background.equals(U.bgSet)) S.background.copy(U.bg);
        U.bg = U.bgSet = null;
      }
    }
  }
  dispose() {
    this.setDark(false);
    for (const it of this.items.values()) it.dispose();
    this.items.clear();
    this.scene.remove(this.group);
  }
}

let LAYER = null;
/** Each frame (rig/stage.js): the Rig's effects fixed to fig, their trails. */
export function stepRigVfx(scene, fig, dt, clipT = null, o = {}) {
  if (!scene) return null;
  if (!LAYER || LAYER.scene !== scene) {
    LAYER?.dispose();
    LAYER = new RigVfxLayer(scene);
  }
  LAYER.step(fig, dt, clipT, o);
  return LAYER;
}
/** The Rig's layer (null: no stage yet). */
export const rigVfxLayer = () => LAYER;
