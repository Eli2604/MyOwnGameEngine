import * as THREE from 'three';

/**
 * The light rig: every dynamic light of the view from one fixed pool (PLAN3 EA; docs/engine/engine-audit.md §1).
 *
 * three.js compiles a lit material's program for the number of lights in the scene: a light added
 * after the first frame (a lamp's pool the first time a world has lamps, a climbing gym's lamps, a
 * lantern, a muzzle flash) compiled every lit shader again, seconds of a frozen page on D3D. Here the
 * real lights are made once, a fixed number per kind (LIGHT_RIG: point and spot lights, a few of
 * them casting shadows), kept in the scene from the start and dark while unused: the count never
 * changes. What wants light asks for it, and each frame the rig gives its lights to the requests
 * that matter most: by priority first, then by how near the camera they are against their reach.
 *
 * Two ways to ask:
 *   - a stand-in light where a light was: `new RigPointLight(color, intensity, distance, decay)`,
 *     `new RigSpotLight(color, intensity, distance, angle, penumbra, decay)` — the same fields as
 *     three's (position in its parent, color, intensity, distance, decay, visible, castShadow,
 *     shadow.bias…, target for a spot), put in the scene graph as before; it is not a light to
 *     three (it adds nothing to the shaders), it is a standing request while it is in the scene,
 *     shown and bright. `priority` (default 1) ranks it.
 *   - a one-off: `rig.request({ pos, color, intensity, range, kind, ttl, decay, priority, key, fade, dir, angle, penumbra })`
 *     (pos in the rig's space: the view's root, the world's coordinates; ttl in seconds, 0: this
 *     frame only; fade: its intensity down to nothing over its ttl; key: replaces the last request
 *     of that key). `requestLight(opts)` asks the view's rig, wherever it is (nothing without one: node).
 *
 *   const rig = new LightRig(scene, camera, { space: root, counts: LIGHT_RIG.high })
 *   rig.setBudget({ point, spot, pointShadows, spotShadows })  // a quality tier: how many are used (never more made)
 *   rig.update()     // once a frame, after the scene's matrices (called from the scene's onBeforeRender)
 *   rig.stats()      // { point: { slots, used }, spot: …, sources, requests, dropped }
 */
export const LIGHT_RIG = {
  // made once, at the start tier's counts (render/quality.js presets' `lights`): the most a session uses
  counts: { point: 12, spot: 8, pointShadows: 2, spotShadows: 3 },
  pointMap: 512, // shadow map sizes (fixed per slot: a size changed is a texture made again)
  spotMap: 1024,
  cull: 150, // m: a light farther from the eye than its reach and this is not given one
};

let TICK = 1;
const SOURCES = new Set();
const RIGS = new Set();

const shadowStub = (near = 0.5, far = 500) => ({
  mapSize: new THREE.Vector2(512, 512),
  camera: { near, far, updateProjectionMatrix() {} },
  bias: 0,
  normalBias: 0,
  radius: 1,
  intensity: 1,
  autoUpdate: true,
  needsUpdate: false,
  map: null,
});

/** A point light's stand-in (see above): three's PointLight's fields, a request to the rig while drawn. */
export class RigPointLight extends THREE.Object3D {
  constructor(color = 0xffffff, intensity = 1, distance = 0, decay = 2) {
    super();
    this.type = 'RigPointLight';
    this.isRigLight = true;
    this.kind = 'point';
    this.color = new THREE.Color(color);
    this.intensity = intensity;
    this.distance = distance;
    this.decay = decay;
    this.castShadow = false;
    this.shadow = shadowStub();
    this.priority = 1;
    this.tick = 0;
  }
  get power() {
    return this.intensity * 4 * Math.PI;
  }
  set power(p) {
    this.intensity = p / (4 * Math.PI);
  }
  updateMatrixWorld(force) {
    super.updateMatrixWorld(force);
    this.tick = TICK;
    SOURCES.add(this);
  }
  dispose() {
    SOURCES.delete(this);
  }
  /** (a vehicle's mesh cloned keeps its lights' colour and strength, as three's lights do) */
  copy(src, recursive) {
    super.copy(src, recursive);
    for (const k of ['intensity', 'distance', 'decay', 'castShadow', 'priority', 'angle', 'penumbra']) if (src[k] !== undefined) this[k] = src[k];
    this.color.copy(src.color);
    return this;
  }
}

/** A spot light's stand-in: its target as three's (an Object3D: put it in the graph, or its position is the world's origin). */
export class RigSpotLight extends RigPointLight {
  constructor(color = 0xffffff, intensity = 1, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity, distance, decay);
    this.type = 'RigSpotLight';
    this.kind = 'spot';
    this.angle = angle;
    this.penumbra = penumbra;
    this.map = null;
    this.target = new THREE.Object3D();
  }
}

/** Ask the view's rig for a light (see rig.request); nothing where there is no rig (node, the tests). */
export function requestLight(opts) {
  for (const r of RIGS) return r.request(opts);
  return null;
}
/** The view's rig (or null). */
export function theRig() {
  for (const r of RIGS) return r;
  return null;
}

const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Vector3();

export class LightRig {
  constructor(scene, camera, { space = null, counts = LIGHT_RIG.counts, hook = true, register = true } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.space = space ?? scene;
    this.ownSpace = !space;
    this.made = { ...LIGHT_RIG.counts, ...counts };
    this.budget = { ...this.made };
    this.shadows = true;
    this.point = [];
    this.spot = [];
    this.group = new THREE.Group();
    this.group.name = 'light rig';
    for (let i = 0; i < this.made.point; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 1, 2);
      l.castShadow = i < this.made.pointShadows;
      if (l.castShadow) this.shadowSlot(l, LIGHT_RIG.pointMap);
      this.group.add(l);
      this.point.push({ l, src: null, shadow: l.castShadow });
    }
    for (let i = 0; i < this.made.spot; i++) {
      const l = new THREE.SpotLight(0xffffff, 0, 1, 0.5, 0, 2);
      l.castShadow = i < this.made.spotShadows;
      if (l.castShadow) this.shadowSlot(l, LIGHT_RIG.spotMap);
      this.group.add(l, l.target);
      this.spot.push({ l, src: null, shadow: l.castShadow });
    }
    scene.add(this.group);
    this.requests = [];
    this.keyed = new Map();
    this.frame = 0;
    this.done = -1;
    this.dropped = 0;
    this.last = performance.now();
    if (register) RIGS.add(this);
    // (the editor's stage, render/stage.js: one rig moved from scene to scene, updated by the stage before each draw)
    if (!hook) return;
    // (after the scene's matrices, before three gathers its lights: the frame's first draw by the eye's camera)
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (renderer, sc, cam, ...rest) => {
      prev?.call(sc, renderer, sc, cam, ...rest);
      if (cam === this.camera && this.done !== this.frame) this.update();
    };
  }

  /**
   * The stand-ins looked for under another scene, ranked from another camera (render/stage.js: the
   * rig's lights stay in the stage's studio, which the stage moves into the scene it draws). The
   * one-offs' space that scene too, unless one was given.
   */
  retarget(scene, camera) {
    if (this.scene !== scene) for (const S of [this.point, this.spot]) for (const s of S) this.dark(s);
    this.scene = scene;
    this.camera = camera;
    if (this.ownSpace) this.space = scene;
  }

  shadowSlot(l, size) {
    l.shadow.mapSize.set(size, size);
    l.shadow.autoUpdate = false;
    l.shadow.intensity = 0;
  }

  /** How many of each kind a quality tier uses (never more than were made). */
  setBudget(b = {}) {
    for (const k of ['point', 'spot', 'pointShadows', 'spotShadows']) if (b[k] != null) this.budget[k] = Math.max(0, Math.min(this.made[k], b[k]));
  }

  /** A new frame (View.render): the next draw by the eye's camera gives the lights out again. */
  nextFrame() {
    this.frame++;
  }

  /** A one-off light (see the module's comment). Returns the request (its fields may be changed while it lasts). */
  request(o) {
    const r = {
      kind: o.kind === 'spot' ? 'spot' : 'point',
      pos: o.pos,
      dir: o.dir ?? null,
      color: o.color instanceof THREE.Color ? o.color : new THREE.Color(o.color ?? 0xffffff),
      intensity: o.intensity ?? 1,
      range: o.range ?? 0,
      decay: o.decay ?? 2,
      angle: o.angle ?? 0.5,
      penumbra: o.penumbra ?? 0.3,
      priority: o.priority ?? 1,
      ttl: Math.max(0, o.ttl ?? 0),
      fade: !!o.fade,
      age: 0,
      key: o.key ?? null,
      castShadow: false,
    };
    if (r.key != null) {
      const old = this.keyed.get(r.key);
      if (old) {
        const i = this.requests.indexOf(old);
        if (i >= 0) this.requests.splice(i, 1);
      }
      this.keyed.set(r.key, r);
    }
    this.requests.push(r);
    return r;
  }

  /** A scene change: the one-offs dropped, the stand-ins no longer in the scene forgotten. */
  reset() {
    this.requests.length = 0;
    this.keyed.clear();
    for (const s of SOURCES) if (this.rootOf(s) === null) SOURCES.delete(s);
    for (const S of [this.point, this.spot]) for (const s of S) s.src = null;
  }

  /** The scene graph's root a stand-in hangs from, if it is this rig's (the scene, or the camera) and shown all the way up; else null. */
  rootOf(o) {
    let x = o;
    while (x) {
      if (!x.visible) return null;
      if (!x.parent) return x === this.scene || x === this.camera ? x : null;
      x = x.parent;
    }
    return null;
  }

  update() {
    this.done = this.frame;
    const now = performance.now();
    const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const tick = TICK++;
    const cam = _c.setFromMatrixPosition(this.camera.matrixWorld);
    const cands = { point: [], spot: [] };
    // the stand-ins drawn this frame
    for (const s of SOURCES) {
      if (s.tick !== tick) {
        if (tick - s.tick > 600) SOURCES.delete(s); // (put back the frame it is drawn again)
        continue;
      }
      if (!(s.intensity > 0) || !this.rootOf(s)) continue;
      const p = new THREE.Vector3().setFromMatrixPosition(s.matrixWorld);
      const c = this.rank(s, p, cam, s.distance, s.priority);
      if (c) cands[s.kind].push(c);
    }
    // the one-offs
    const space = this.space;
    space.updateWorldMatrix?.(true, false);
    for (let i = this.requests.length - 1; i >= 0; i--) {
      const r = this.requests[i];
      const k = r.ttl > 0 ? Math.max(0, 1 - r.age / r.ttl) : 1;
      r.now = r.intensity * (r.fade ? k * k : 1);
      if (r.now > 0 && r.pos) {
        const p = new THREE.Vector3(r.pos[0] ?? r.pos.x, r.pos[1] ?? r.pos.y, r.pos[2] ?? r.pos.z).applyMatrix4(space.matrixWorld);
        const c = this.rank(r, p, cam, r.range, r.priority);
        if (c) cands[r.kind].push(c);
      }
      r.age += dt;
      if (r.age >= r.ttl) {
        this.requests.splice(i, 1);
        if (r.key != null && this.keyed.get(r.key) === r) this.keyed.delete(r.key);
      }
    }
    this.dropped = 0;
    this.cands = cands; // (every light asked for this frame, given a slot or not: the irradiance probes' near lights, render/probeGI.js)
    this.give(this.point, cands.point, this.budget.point, this.budget.pointShadows);
    this.give(this.spot, cands.spot, this.budget.spot, this.budget.spotShadows);
  }

  rank(s, p, cam, range, priority = 1) {
    const d = p.distanceTo(cam);
    const R = range > 0 ? range : 60;
    if (range > 0 && d > range + LIGHT_RIG.cull) return null;
    return { s, p, prio: priority ?? 1, score: 1 / (1 + (d / R) ** 2) };
  }

  /**
   * The slots of a kind given to the best of its candidates: the shadow casters first into the
   * shadowed slots, the rest into the others (and into a shadowed one no caster needs); a light
   * keeps the slot it had (no shadow map drawn again, no jump).
   */
  give(slots, cands, n, nShadow) {
    cands.sort((a, b) => b.prio - a.prio || b.score - a.score);
    const chosen = cands.slice(0, n);
    this.dropped += cands.length - chosen.length;
    const shSlots = [], plain = [];
    for (let i = 0; i < Math.min(n, slots.length); i++) (slots[i].shadow && i < nShadow ? shSlots : plain).push(i);
    const casters = chosen.filter((c) => c.s.castShadow && this.shadows).slice(0, shSlots.length);
    const isCaster = new Set(casters.map((c) => c.s));
    const others = chosen.filter((c) => !isCaster.has(c.s));
    const taken = new Set();
    const place = (list, pool) => {
      const left = [];
      for (const c of list) {
        const i = pool.find((i) => !taken.has(i) && slots[i].src === c.s);
        if (i === undefined) left.push(c);
        else (taken.add(i), this.apply(slots[i], c, shSlots.includes(i) && isCaster.has(c.s)));
      }
      for (const c of left) {
        const i = pool.find((i) => !taken.has(i) && !(slots[i].src && (isCaster.has(slots[i].src) || others.some((o) => o.s === slots[i].src)))) ?? pool.find((i) => !taken.has(i));
        if (i === undefined) continue;
        taken.add(i);
        this.apply(slots[i], c, shSlots.includes(i) && isCaster.has(c.s));
      }
    };
    place(casters, shSlots);
    place(others, plain.concat(shSlots));
    slots.forEach((slot, i) => taken.has(i) || this.dark(slot));
  }

  dark(slot) {
    slot.src = null;
    slot.l.intensity = 0;
    if (slot.shadow) {
      slot.l.shadow.autoUpdate = false;
      slot.l.shadow.intensity = 0;
    }
  }

  apply(slot, c, shadowOk) {
    const { l } = slot;
    const s = c.s;
    slot.src = s;
    l.position.copy(c.p);
    l.color.copy(s.color);
    l.intensity = s.now ?? s.intensity;
    l.distance = s.distance ?? s.range ?? 0;
    l.decay = s.decay ?? 2;
    if (l.isSpotLight) {
      l.angle = s.angle;
      l.penumbra = s.penumbra;
      l.map = s.map ?? null;
      if (s.target) l.target.position.setFromMatrixPosition(s.target.matrixWorld);
      else if (s.dir) l.target.position.set(c.p.x + (s.dir[0] ?? s.dir.x), c.p.y + (s.dir[1] ?? s.dir.y), c.p.z + (s.dir[2] ?? s.dir.z));
      l.target.updateMatrixWorld();
    }
    if (slot.shadow) {
      const on = shadowOk && this.shadows && s.castShadow;
      const sh = l.shadow;
      sh.intensity = on ? (s.shadow?.intensity ?? 1) : 0;
      sh.autoUpdate = on && s.shadow?.autoUpdate !== false;
      if (on && s.shadow) {
        if (s.shadow.needsUpdate) (sh.needsUpdate = true), (s.shadow.needsUpdate = false);
        sh.bias = s.shadow.bias;
        sh.normalBias = s.shadow.normalBias;
        sh.radius = s.shadow.radius;
        const cn = s.shadow.camera;
        if (sh.camera.near !== cn.near || sh.camera.far !== cn.far) {
          sh.camera.near = cn.near;
          sh.camera.far = cn.far;
          sh.camera.updateProjectionMatrix();
        }
      }
    }
  }

  stats() {
    const n = (S) => S.filter((s) => s.src && s.l.intensity > 0).length;
    let sources = 0;
    for (const s of SOURCES) if (s.tick >= TICK - 2) sources++;
    return { point: { slots: this.point.length, used: n(this.point) }, spot: { slots: this.spot.length, used: n(this.spot) }, sources, requests: this.requests.length, dropped: this.dropped };
  }

  dispose() {
    RIGS.delete(this);
    this.group.parent?.remove(this.group);
    for (const S of [this.point, this.spot]) for (const s of S) s.l.dispose();
  }
}
