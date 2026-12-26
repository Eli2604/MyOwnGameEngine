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
 *   attachWorld(fig, attach, out)          the attachment in the world (a Vector3), or null
 *
 * The library is read from the browser (rig/vfx.js loadVfxLibrary) and read again when it changes (the
 * pane's and the assistant's edits).
 */
import * as THREE from 'three';
import { VFX_STORAGE_KEY, loadVfxLibrary, sampleVfx, vfxShader } from './vfx.js';
import { TrailRecorder, sampleTrail, trailFade, attachLocal, rgb01, LIGHT_PAINT } from './vfxTrail.js';

const MAX_PARTICLES = 600;
const LIB_EVERY = 20; // frames between looks at the stored library (paused too)

/** The bone named in the figure: its bones' table, else found by name in its group. */
function boneOf(fig, name) {
  return fig?.bones?.[name] ?? fig?.group?.getObjectByName?.(name) ?? fig?.getObjectByName?.(name) ?? null;
}

/** The attachment (an effect's attach) in the world, or null (no such bone, no attachment). */
export function attachWorld(fig, attach, out = new THREE.Vector3()) {
  const L = attachLocal(attach);
  if (!L) return null;
  const b = boneOf(fig, L.bone);
  if (!b) return null;
  b.updateWorldMatrix(true, false);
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

/** One effect on the stage: its particles at the attachment, its trail. */
class StageEffect {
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

export class RigVfxLayer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'rigVfx';
    scene.add(this.group);
    this.items = new Map();
    this.time = 0;
    this.lib = null;
    this.raw = undefined;
    this.libAt = 0;
    this.darkOn = false;
    this.quads = 0;
  }
  /** The stored library (read again when it changed). */
  library(storage = globalThis.localStorage) {
    if (this.lib && ++this.libAt < LIB_EVERY) return this.lib;
    this.libAt = 0;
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
      const p = fig ? attachWorld(fig, d.attach, it.at) : null;
      it.points.visible = !!p;
      if (p) it.particles(sampleVfx(d, t), p, this.time);
      const T = sampleTrail(d, t);
      it.ribbon.mesh.visible = !!T;
      if (!T) continue;
      if (T.on && p) it.rec.push([p.x, p.y, p.z], this.time, { colour: T.colour, width: T.width });
      else it.rec.lift();
      it.rec.prune(this.time, T.life);
      this.quads += it.ribbon.update(it.rec.points, T, this.time);
      if (d.trail?.dark && T.on) dark = true;
    }
    this.setDark(dark && !o.hidden);
  }
  /** The trails cleared (the pane's 🧹 Clear trails). */
  clear() {
    for (const it of this.items.values()) it.rec.clear();
  }
  /** What is on the stage: { effects, points, quads, dark }. */
  readout() {
    let points = 0;
    for (const it of this.items.values()) points += it.rec.points.length;
    return { effects: this.items.size, points, quads: this.quads, dark: this.darkOn };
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
