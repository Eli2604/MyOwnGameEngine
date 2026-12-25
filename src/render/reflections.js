import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { QUALITY_PRESETS } from './quality.js';
import { mat } from './materials.js';

/**
 * Reflections by distance, one system for every reflecting surface (PLAN3 EQ; docs/engine/
 * rendering-and-camera.md): the cars' mirrors (render/carMirrors.js), the placed mirrors
 * (render/surveil.js), the shard held round a corner (render/shardMirror.js), and the water's own
 * planar mirror (render/waterMirror.js) counted in the same budget. A surface is registered once
 * (add) and drawn each frame at the level its distance, its size on the screen and the tier give it:
 *
 *   grey    far off, or with no sky light: a plain grey sheen (the library's 'mirror' without an
 *           environment map)
 *   env     the sky's environment map (the scene's image-based light, PMREM: no extra render); a
 *           surface's own material for it if it has one (`plain`)
 *   probe   nearer: the scene round the eye caught in one shared low-resolution cube map (a
 *           reflection probe), a face or two of it drawn again a second (probeHz), the eye's
 *           surroundings seen in it (not a mirror's exact image, but the room, the street, the sky)
 *   planar  close up: a real planar reflection (three's Reflector: the scene drawn again from the
 *           eye mirrored in its plane), its texels by its size on the screen (planarRes), drawn every
 *           so many frames by its distance (planarEvery), out to the tier's reach only, without what
 *           (its whole scene: not the water's skip list); at most `live` of them at once (the
 *           biggest on the screen), at most `renders` drawn in one frame, the water's mirror one of
 *           them when it is drawn that frame. Between its draws it keeps its last image.
 *
 * The tier's numbers: render/quality.js TIER_SECTIONS.reflect. What it cost: stats (the last frame:
 * the levels, the planar draws, the probe's faces, their CPU time) and cost() over a window.
 *
 *   const R = new Reflections(renderer); R.setTier('high');
 *   const S = R.add({ root, geometry, w, h, tint, max: 'planar', prio: 1, plain: material })
 *       root: a Group the caller places (the glass in its plane z = 0, facing +z); geometry the glass's
 *   R.frame(view)                      before the frame is drawn (view: camera, scene, mirrorSkip, waterMirror)
 *   R.remove(S); R.dispose()
 */
export const REFLECT_LEVELS = ['grey', 'env', 'probe', 'planar'];

/** The tier's numbers (render/quality.js TIER_SECTIONS.reflect). */
export const reflectTier = (name) => QUALITY_PRESETS[name]?.reflect ?? QUALITY_PRESETS.medium.reflect;

/**
 * The level of one surface: dist (m), px (its size on the screen, pixels), facing (its face to the
 * eye), inView, max (the best it may have), hasEnv (the scene has its sky light), was (its level the
 * last frame: a little hysteresis at each edge so it does not flicker between two).
 */
export function reflectLevel(T, { dist, px, facing = true, inView = true, max = 'planar', hasEnv = true, was = null }) {
  const top = REFLECT_LEVELS.indexOf(max);
  const k = was === 'planar' ? 1.15 : 1;
  if (top >= 3 && T.live > 0 && facing && inView && dist <= T.near * k && px >= T.minPx / k) return 'planar';
  const kp = was === 'probe' || was === 'planar' ? 1.1 : 1;
  if (top >= 2 && T.probeRes > 0 && dist <= T.probeNear * kp) return 'probe';
  if (top >= 1 && hasEnv && dist <= T.envFar * kp) return 'env';
  return 'grey';
}

/** A planar reflection's texels a side by its size on the screen (a power of two, within the tier's). */
export function planarRes(T, px) {
  const want = Math.max(1, px * T.px);
  const p2 = 2 ** Math.ceil(Math.log2(want));
  return Math.max(T.minRes, Math.min(T.res, p2));
}

/** Frames between a planar reflection's draws by its distance (the tier's every[]: near, middle, far third of its reach). */
export function planarEvery(T, dist) {
  const f = dist / Math.max(1e-6, T.near);
  return T.every[f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2];
}

/**
 * Which planar candidates are live and which are drawn this frame. cands: [{ score, every, last
 * (the frame it was last drawn; -1 never), rendered }]; frame: this frame's number; water: the
 * water's mirror is drawn this frame (one of the renders). Sets c.live, c.due; returns { live, due }.
 */
export function planBudget(cands, T, { frame = 0, water = false } = {}) {
  cands.sort((a, b) => b.score - a.score);
  let live = 0;
  for (const c of cands) c.live = live < T.live && !!++live;
  const want = cands.filter((c) => c.live && (c.last < 0 || frame - c.last >= c.every));
  // (the longest overdue first, by its own rate; one never drawn before all)
  want.sort((a, b) => (b.last < 0 ? 1e9 : (frame - b.last) / b.every) - (a.last < 0 ? 1e9 : (frame - a.last) / a.every));
  let left = Math.max(0, T.renders - (water ? 1 : 0));
  for (const c of cands) c.due = false;
  for (const c of want) if (left > 0) (c.due = true), left--;
  return { live, due: T.renders - (water ? 1 : 0) - left };
}

const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _sphere = new THREE.Sphere(), _frustum = new THREE.Frustum(), _vp = new THREE.Matrix4();
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** One shared cube map round the eye, a face or so drawn again at a time. */
class Probe {
  constructor(res, far) {
    this.rt = new THREE.WebGLCubeRenderTarget(res, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.cam = new THREE.CubeCamera(0.15, far, this.rt);
    this.res = res;
    this.face = 0;
    this.acc = 0;
    this.filled = 0;
  }
  /** n faces drawn from pos. */
  draw(r, scene, pos, n, hide) {
    const C = this.cam;
    if (C.coordinateSystem !== r.coordinateSystem) {
      C.coordinateSystem = r.coordinateSystem;
      C.updateCoordinateSystem();
    }
    C.position.copy(pos);
    C.updateMatrixWorld(true);
    const was = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const prev = r.getRenderTarget(), prevFace = r.getActiveCubeFace(), prevMip = r.getActiveMipmapLevel();
    const shadows = r.shadowMap.autoUpdate, xr = r.xr.enabled;
    r.shadowMap.autoUpdate = false;
    r.xr.enabled = false;
    for (let k = 0; k < n; k++) {
      r.setRenderTarget(this.rt, this.face);
      r.render(scene, C.children[this.face]);
      this.face = (this.face + 1) % 6;
      this.filled = Math.min(6, this.filled + 1);
    }
    r.setRenderTarget(prev, prevFace, prevMip);
    r.shadowMap.autoUpdate = shadows;
    r.xr.enabled = xr;
    hide.forEach((o, k) => (o.visible = was[k]));
  }
  dispose() {
    this.rt.dispose();
  }
}

export class Reflections {
  constructor(renderer = null) {
    this.renderer = renderer;
    this.surfaces = new Set();
    this.tierName = 'medium';
    this.T = reflectTier('medium');
    this.frameN = 0;
    this.mainCam = null;
    this.proxy = new THREE.PerspectiveCamera();
    this.probe = null;
    this.eyesWant = false; // (the eyes' corneas want the probe this frame: render/view.js, operator/eyeAim.js)
    this.probeMats = new Map();
    this.skip = [];
    this.stats = { surfaces: 0, levels: { grey: 0, env: 0, probe: 0, planar: 0 }, live: 0, renders: 0, water: false, probeFaces: 0, ms: 0 };
    this.win = { frames: 0, renders: 0, probeFaces: 0, ms: 0, water: 0 };
  }

  setTier(name) {
    if (name === this.tierName) return;
    this.tierName = name;
    this.T = reflectTier(name);
    // (the probe at the tier's size: made again when next wanted)
    if (this.probe && this.probe.res !== this.T.probeRes) this.dropProbe();
    // (the planar ones down to the tier's texels; gone where the tier has none)
    for (const S of this.surfaces) if (S.reflector && (!this.T.live || S.res > this.T.res)) this.dropPlanar(S);
  }

  /**
   * A reflecting surface: o { root (a Group the caller places: the glass in its plane z = 0, facing
   * +z), geometry (the glass), w, h (m), tint (the glass's colour, hex), max ('planar' | 'probe' |
   * 'env' | 'grey': the best level it may have), prio (× its claim on the planar budget), plain (its
   * own material at the env level; default the library's 'mirror' in its tint) }.
   */
  add(o) {
    const S = {
      root: o.root, geometry: o.geometry, w: o.w ?? 0.2, h: o.h ?? 0.2, tint: o.tint ?? 0xd0d6da, max: o.max ?? 'planar', prio: o.prio ?? 1, kind: o.kind ?? 'mirror',
      plain: o.plain ?? mat('mirror', { color: o.tint ?? 0xd0d6da, rough: 0.04, rain: 0 }),
      grey: mat('mirror', { color: 0x8a8e92, rough: 0.35, metal: 0.4, envMapIntensity: 0, rain: 0, maps: false }),
      level: 'env', reflector: null, res: 0, last: -1, every: 1, rendered: false, due: false, hidden: false,
    };
    S.mesh = new THREE.Mesh(S.geometry, S.plain);
    S.mesh.name = 'reflect:plain';
    S.root.add(S.mesh);
    this.surfaces.add(S);
    return S;
  }

  remove(S) {
    if (!S || !this.surfaces.has(S)) return;
    this.dropPlanar(S);
    S.root.remove(S.mesh);
    this.surfaces.delete(S);
  }

  /** The surface not shown at all (its glass gone) or shown again. */
  hide(S, on = true) {
    if (!S) return;
    S.hidden = on;
    if (on) {
      S.mesh.visible = false;
      if (S.reflector) S.reflector.visible = false;
    }
  }

  probeMaterial(tint) {
    let m = this.probeMats.get(tint);
    if (!m) {
      // (the probe's image tinted by the glass, the light it shows its own: unlit)
      m = new THREE.MeshBasicMaterial({ color: tint, envMap: this.probe?.rt.texture ?? null });
      m.name = 'reflect:probe';
      this.probeMats.set(tint, m);
    }
    if (this.probe && m.envMap !== this.probe.rt.texture) {
      m.envMap = this.probe.rt.texture;
      m.needsUpdate = true;
    }
    return m;
  }

  makePlanar(S, res) {
    const r = Math.max(16, Math.round((res * Math.min(2, S.h / Math.max(1e-3, S.w))) / 8) * 8);
    const rf = new Reflector(S.geometry, { textureWidth: res, textureHeight: Math.max(16, Math.min(res, r)), color: S.tint, clipBias: 0.003, multisample: 0 });
    rf.name = 'reflect:planar';
    const orig = rf.onBeforeRender;
    // (drawn by frame() before the frame, as the water's mirror is, when it is due: drawn from inside the
    // frame's own drawing it saw the scene as the post-processing's passes had left it, the sky alone;
    // between its draws, and for any camera, it shows its last image)
    rf.onBeforeRender = () => {};
    S.draw = (r, scene, cam) => {
      S.due = false;
      S.root.updateWorldMatrix(true, true);
      const t0 = now();
      // (the scene out to the tier's reach only; everything else drawn: with the water's skip list
      // (view.mirrorSkip) hidden the paving behind the car went, the mirror showing the sky alone)
      const P = this.proxy;
      P.copy(cam, false);
      P.far = Math.min(cam.far, this.T.reach);
      P.updateProjectionMatrix();
      orig.call(rf, r, scene, P);
      S.last = this.frameN;
      S.rendered = true;
      const ms = now() - t0;
      this.stats.renders++;
      this.stats.ms += ms;
      this.win.renders++;
      this.win.ms += ms;
    };
    S.root.add(rf);
    S.reflector = rf;
    S.res = res;
    S.rendered = false;
    S.last = -1;
  }

  dropPlanar(S) {
    if (!S.reflector) return;
    S.root.remove(S.reflector);
    S.reflector.dispose();
    S.reflector = null;
    S.res = 0;
    S.rendered = false;
  }

  dropProbe() {
    this.probe?.dispose();
    this.probe = null;
    for (const m of this.probeMats.values()) m.dispose();
    this.probeMats.clear();
  }

  /** Before the frame is drawn: each surface's level, the planar ones due, the probe's faces. */
  frame(view, dt = 1 / 60) {
    const r = this.renderer;
    const cam = view.camera;
    const scene = view.scene;
    const T = this.T;
    const st = this.stats;
    this.frameN++;
    st.renders = st.probeFaces = 0;
    st.ms = 0;
    st.levels.grey = st.levels.env = st.levels.probe = st.levels.planar = 0;
    st.surfaces = this.surfaces.size;
    st.water = !!view.waterMirror?.drawn;
    this.mainCam = cam;
    // (no surface but the eyes' corneas asking for the probe, eyesWant: operator/eyeAim.js, FEAT-348)
    if ((!this.surfaces.size && !this.eyesWant) || !cam) return this.tally();
    cam.updateMatrixWorld();
    _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp);
    _e.setFromMatrixPosition(cam.matrixWorld);
    const H = r ? r.getDrawingBufferSize(_s).y : 1080;
    const focal = H / (2 * Math.tan(((cam.fov ?? 60) * Math.PI) / 360)) * (cam.zoom ?? 1);
    const hasEnv = !!scene?.environment && (scene.environmentIntensity ?? 1) > 0;
    const cands = [];
    const probeUsers = [];
    for (const S of this.surfaces) {
      if (S.hidden || !S.root.parent) continue;
      S.root.updateWorldMatrix(true, false);
      S.root.matrixWorld.decompose(_p, _q, _s);
      _n.set(0, 0, 1).applyQuaternion(_q);
      const dist = _p.distanceTo(_e);
      const size = Math.max(S.w, S.h) * Math.max(_s.x, _s.y);
      _sphere.set(_p, size / 2 + 0.02);
      const inView = _frustum.intersectsSphere(_sphere) && isShown(S.root);
      const facing = _n.dot(_d.subVectors(_e, _p)) > 0;
      const px = (size * focal) / Math.max(0.05, dist);
      S.dist = dist;
      S.px = px;
      let L = reflectLevel(T, { dist, px, facing, inView, max: S.max, hasEnv, was: S.level });
      if (L === 'planar') {
        S.every = planarEvery(T, dist);
        cands.push({ S, score: px * S.prio, every: S.every, last: S.last, rendered: S.rendered });
      }
      S.want = L;
    }
    const plan = planBudget(cands, T, { frame: this.frameN, water: st.water });
    st.live = plan.live;
    for (const c of cands) {
      const S = c.S;
      if (!c.live) {
        S.want = reflectLevel(T, { dist: S.dist, px: S.px, max: S.max === 'planar' ? 'probe' : S.max, hasEnv, was: S.level });
        continue;
      }
      const res = planarRes(T, S.px);
      // (made again only when its texels should halve or double)
      if (!S.reflector || res >= S.res * 2 || res * 2 <= S.res) {
        if (S.reflector) this.dropPlanar(S);
        if (r) this.makePlanar(S, res);
      }
      S.due = c.due;
      if (S.due && r) S.draw(r, scene, cam);
    }
    // what each shows
    for (const S of this.surfaces) {
      if (S.hidden) continue;
      let L = S.want ?? 'env';
      // (a planar one shows its own image once it has one; till then the probe or the sky)
      if (L === 'planar' && !(S.reflector && (S.rendered || S.due))) L = T.probeRes > 0 ? 'probe' : hasEnv ? 'env' : 'grey';
      if (L !== 'planar' && S.reflector) {
        S.due = false;
        // (kept a while, in case it comes back: let go when it is well out of reach)
        if (S.dist > T.near * 1.6 || !T.live) this.dropPlanar(S);
      }
      if (L === 'probe') probeUsers.push(S);
      S.level = L;
      st.levels[L]++;
      if (S.reflector) S.reflector.visible = L === 'planar';
      S.mesh.visible = L !== 'planar';
      if (L === 'env') S.mesh.material = S.plain;
      else if (L === 'grey') S.mesh.material = S.grey;
    }
    // the probe: round the eye, its faces drawn again at the tier's rate while anything shows it
    if ((probeUsers.length || this.eyesWant) && T.probeRes > 0 && r) {
      if (!this.probe) this.probe = new Probe(T.probeRes, T.probeReach);
      const P = this.probe;
      P.acc += T.probeHz * Math.min(0.1, dt);
      // (all six the first time: an empty face would show black)
      let n = P.filled < 6 ? 6 - P.filled : Math.min(T.probeFaces, Math.floor(P.acc));
      if (n > 0) {
        P.acc = Math.max(0, P.acc - n);
        const t0 = now();
        P.draw(r, scene, _e, n, probeUsers.map((S) => S.mesh));
        st.probeFaces = n;
        st.ms += now() - t0;
      }
      for (const S of probeUsers) S.mesh.material = this.probeMaterial(S.tint);
    } else if (probeUsers.length) for (const S of probeUsers) S.mesh.material = S.plain;
    return this.tally();
  }

  /** The window's sums (cost()). */
  tally() {
    const W = this.win, st = this.stats;
    W.frames++;
    W.renders += st.water ? 1 : 0; // (the planar ones as they are drawn: makePlanar)
    W.probeFaces += st.probeFaces;
    W.water += st.water ? 1 : 0;
    W.ms += st.ms;
    return st;
  }

  /** The cost over the frames since the last call: planar draws a frame (the water's among them), probe faces a frame, CPU ms a frame. */
  cost() {
    const W = this.win, n = Math.max(1, W.frames);
    const out = { frames: W.frames, rendersPerFrame: W.renders / n, waterPerFrame: W.water / n, probeFacesPerFrame: W.probeFaces / n, cpuMsPerFrame: W.ms / n };
    this.win = { frames: 0, renders: 0, probeFaces: 0, ms: 0, water: 0 };
    return out;
  }

  dispose() {
    for (const S of [...this.surfaces]) this.remove(S);
    this.dropProbe();
  }
}

/** Is it shown (it and every parent visible)? */
function isShown(o) {
  for (let q = o; q; q = q.parent) if (!q.visible) return false;
  return true;
}
