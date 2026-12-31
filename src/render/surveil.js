import * as THREE from 'three';
import { fileModel, cachedPieceGeometry } from './fileModels.js';

/**
 * The cameras are their files (FEAT-200, PLAN3 GZ): props/city/cctv (Body, Lens, LED and the Hood a hardened one
 * wears) and props/city/cctv-dome (Dome, Base, LED), each region's shape put at the file's head pivot (the point it
 * turns about: the camera's place). Drawn in the code's looks (the housing plastic or armour, the glass, the LED lit).
 */
export const CCTV_FILES = { box: 'props/city/cctv', dome: 'props/city/cctv-dome' };
const _cctv = {};
/** A camera's regions' shapes by name, at its head pivot (shared, never disposed). */
function cctvShapes(kind) {
  return (_cctv[kind] ??= fileModel(CCTV_FILES[kind]).then((M) => {
    const at = M.entry.rig?.pivots?.find((p) => p.name === 'head')?.at ?? [0, 0, 0];
    return Object.fromEntries(M.levels[0].regions.map((r) => [r.name, Object.assign(cachedPieceGeometry(M, null, { only: [r.name], at }), { userData: { shared: true } })]));
  }));
}
import { SURVEIL_QUALITY } from './quality.js';
import { screenState } from '../sim/surveil.js';
import { mat } from './materials.js';

/**
 * Surveillance as seen (sim/surveil.js, library/models/cctv.json …):
 *  - the cameras: a box housing on its bracket (a pan one turning with its sweep), a dome's smoked
 *    half sphere, an armoured one's dark steel shroud; a red light on while it has power; a
 *    broken one tipped and dark;
 *  - the mirrors: flat ones are reflecting surfaces of render/reflections.js (PLAN3 EQ: by their
 *    distance and size on the screen and the tier, a real planar reflection close up, the probe's
 *    image nearer, the polished surface that shows the sky's light further off, its budget shared
 *    with every other mirror and the water); a convex one a cap of a sphere in its black rim, showing
 *    the room round it from a cube map caught at its middle (a face or two drawn again a frame,
 *    while the eye is near: the tier's convexRes, convexFaces; the polished surface at the lowest:
 *    at night that was a dark disc); broken: dark and crazed;
 *  - the cables: each camera's power cable to its cabinet and data cable to the recorder, as they
 *    run (sim/surveil.js cableRoute: up to the ceiling, along it square to the walls, down), the
 *    cabinets' main cables; one instanced mesh, a cut one with its gap;
 *  - the monitor wall: one screen per camera of its server, each a render target filled from the
 *    camera's own eye (its pan, its tilt) at the tier's resolution and rate, a few a frame in
 *    turn, shown as CCTV is (its own exposure; by night the infrared's grey; scan lines, a little
 *    noise; the camera's name and the time over it). What each shows is sim/surveil.js screenState:
 *    a dead camera, a cut cable, a dead server: VIDEO LOSS and the camera's name on blue; a channel
 *    without a camera: the recorder's list of channels; the wall without power (its cabinet off,
 *    cut, wrecked): black glass. The cameras' red lights go out with their power.
 */
const FEED_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FEED_FRAG = /* glsl */ `
uniform sampler2D tFeed;
uniform sampler2D tOver;
uniform float uHasOver, uGain, uIR, uTime, uBright;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tFeed, vUv).rgb * uGain;
  c = c / (1.0 + c); // (the camera's own exposure: it opens up in the dark)
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // CCTV's washed colour; by night the infrared's grey
  vec3 col = mix(c, vec3(l), mix(0.4, 1.0, uIR)) * vec3(0.94, 1.0, 0.96);
  col *= 0.9 + 0.1 * sin(vUv.y * 600.0);
  col = smoothstep(0.02, 0.85, col); // (its own contrast)
  col += (hash(floor(vUv * vec2(320.0, 240.0)) + fract(uTime * 7.0)) - 0.5) * (0.02 + 0.03 * uIR);
  if (uHasOver > 0.5) {
    vec4 o = texture2D(tOver, vUv);
    col = mix(col, o.rgb, o.a);
  }
  gl_FragColor = vec4(max(col, 0.0) * uBright, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** A screen's lettering (a 256 × 192 canvas): the card (VIDEO LOSS, the channel list) or, over a live feed, the name and the time. */
function screenCanvas() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 192;
  return cv;
}
const clock = (t) => {
  const s = Math.max(0, Math.floor(t)) % 86400;
  const p = (x) => String(x).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};
/** Draw a screen's lettering: kind 'live' | 'loss' | 'status'. */
export function drawScreen(cv, kind, { ch = 1, name = '', time = 0, list = [] } = {}) {
  if (!cv) return;
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.font = 'bold 15px monospace';
  g.textBaseline = 'top';
  if (kind === 'live') {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, W, 22);
    g.fillStyle = '#f2f2f2';
    g.fillText(`CH${ch} ${name}`.slice(0, 24), 6, 4);
    g.fillText(clock(time), W - 78, H - 20);
    return;
  }
  g.fillStyle = kind === 'loss' ? '#0a1f6e' : '#05070a';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8ecf4';
  if (kind === 'loss') {
    g.fillText(`CH${ch} ${name}`.slice(0, 24), 8, 8);
    g.font = 'bold 26px monospace';
    g.fillText('VIDEO LOSS', 50, 80);
    g.font = 'bold 15px monospace';
    g.fillText(clock(time), W - 78, H - 20);
    return;
  }
  // the recorder's channel list
  g.fillText(`REC  ${clock(time)}`, 8, 8);
  g.fillStyle = '#ff3020';
  g.beginPath();
  g.arc(W - 16, 15, 6, 0, Math.PI * 2);
  g.fill();
  list.forEach((q, k) => {
    g.fillStyle = q.ok ? '#7dfc8a' : '#ff6a50';
    g.fillText(`CH${k + 1} ${q.ok ? 'OK  ' : 'LOSS'} ${q.name}`.slice(0, 26), 8, 34 + k * 22);
  });
}
/** How metallic the mirrors drawn without a planar reflection are (1: only the environment map lights them). */
export const MIRROR_LOOK = { polished: 0.6, metal: 0.75 };
const tierOf = (name) => SURVEIL_QUALITY[name] ?? SURVEIL_QUALITY.medium;
/** A cable drawn in pieces of at most this (m): a cut takes the one or two round it out. */
export const CABLE_PIECE = 0.4;
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _v3 = new THREE.Vector3();

function snowTexture() {
  const n = 64;
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const v = Math.floor(Math.random() * 200 + 20);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class SurveilRenderer {
  constructor(parent, view) {
    this.parent = parent;
    this.view = view;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.tier = tierOf('medium');
    this.tierName = 'medium';
    this.world = null;
    this.items = [];
    this.mirrors = [];
    this.screens = [];
    this.feedK = 0;
    this.mat = {
      housing: mat('plastic', { color: 0xd8d8d4, rough: 0.45, dirt: 0.15 }),
      armour: mat('gunmetal', { color: 0x3c3e40, rough: 0.5, metal: 0.7 }),
      dome: mat('glass', { color: 0x15171a, rough: 0.08, metal: 0.2, opacity: 0.85, depthWrite: true }),
      lens: mat('glass', { color: 0x05070a, rough: 0.05, metal: 0.4, transparent: false, opacity: 1 }),
      ledOn: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.45, 0.25) }), // (bright: it blooms in the dark)
      ledOff: new THREE.MeshBasicMaterial({ color: 0x220303 }),
      // (a mirror not drawn as a planar reflection: all metal, it showed only the environment map, black
      // at night in a lit room; as glass on silver it takes the room's own lights too: the lamps' sharp
      // highlights, a lit grey pane: MIRROR_LOOK)
      polished: mat('chrome', { color: 0xe8ecef, rough: 0.05, metal: MIRROR_LOOK.polished, envMapIntensity: 1.4, rain: 0 }),
      metal: mat('chrome', { color: 0xc8ccd0, rough: 0.18, metal: MIRROR_LOOK.metal, envMapIntensity: 1.3, rain: 0 }),
      cracked: mat('steel', { color: 0x55595d, rough: 0.6, metal: 0.5, maps: false }),
      frame: mat('paint', { color: 0x2a2b2d, rough: 0.6, metal: 0.3 }),
      cable: mat('rubber', { color: 0xffffff, rough: 0.6 }),
      // (a convex mirror's rim: the safety mirrors' black and its backing)
      rim: mat('plastic', { color: 0x141414, rough: 0.5, metal: 0.1 }),
      snow: new THREE.MeshBasicMaterial({ map: typeof document !== 'undefined' ? snowTexture() : null, color: 0x999999 }),
      black: new THREE.MeshBasicMaterial({ color: 0x050607 }),
      // (a screen switched off: dark glass, a little gloss)
      glass: mat('screen', { color: 0x07080a, rough: 0.12, metal: 0.2 }),
    };
    this.feedCam = new THREE.PerspectiveCamera(60, 4 / 3, 0.1, 120);
    parent.add(this.feedCam);
  }

  setWorld(world) {
    this.world = world;
    this.clear();
    this.built = false;
  }

  setTier(name) {
    if (name === this.tierName) return;
    this.tierName = name;
    this.tier = tierOf(name);
    // (the mirrors and the screens again at the new tier)
    if (this.world) {
      this.clear();
      this.built = false;
    }
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse((q) => !q.geometry?.userData.shared && q.geometry?.dispose());
    }
    for (const m of this.mirrors) {
      if (m.surface) this.view?.reflections?.remove(m.surface);
      m.cube?.rt.dispose();
      m.cube?.mat.dispose();
    }
    for (const s of this.screens) s.rt?.dispose();
    this.items = [];
    this.mirrors = [];
    this.screens = [];
    this.cables = null;
  }

  /**
   * The cameras' cables (their power to the cabinet, their data to the recorder: sim/surveil.js
   * cableRoute) and the cabinets' main cables, as they run: one instanced mesh of their pieces
   * (≤ CABLE_PIECE m each), a cut one's pieces round where it was cut taken out (the gap).
   */
  buildCables(w) {
    const runs = [];
    for (const c of w.cctvs ?? [])
      for (const key of ['power', 'data']) {
        const L = c.cables?.[key];
        if (L?.pts?.length > 1) runs.push({ L, pts: L.pts, r: key === 'power' ? 0.007 : 0.005, dark: key === 'data' });
      }
    for (const C of w.cabinets ?? []) if (C.main?.a && C.main?.b) runs.push({ L: C.main, pts: [C.main.a, C.main.b], r: 0.016, dark: false });
    const pieces = [];
    for (const R of runs)
      for (let k = 1; k < R.pts.length; k++) {
        const a = R.pts[k - 1], b = R.pts[k];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const n = Math.max(1, Math.ceil(len / CABLE_PIECE));
        for (let j = 0; j < n; j++) {
          const f0 = j / n, f1 = (j + 1) / n;
          pieces.push({ R, a: a.map((v, i) => v + (b[i] - v) * f0), b: a.map((v, i) => v + (b[i] - v) * f1) });
        }
      }
    if (!pieces.length) return;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const mesh = new THREE.InstancedMesh(geo, this.mat.cable, pieces.length);
    mesh.name = 'surveilCables';
    const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    const col = new THREE.Color();
    pieces.forEach((P, i) => {
      d.set(P.b[0] - P.a[0], P.b[1] - P.a[1], P.b[2] - P.a[2]);
      const len = d.length() + P.R.r; // (a hair past its ends: no gap at a bend)
      q.setFromUnitVectors(up, d.normalize());
      pos.set((P.a[0] + P.b[0]) / 2, (P.a[1] + P.b[1]) / 2, (P.a[2] + P.b[2]) / 2);
      m4.compose(pos, q, sc.set(P.R.r, len, P.R.r));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, col.setHex(P.R.dark ? 0x1b1c1e : 0x3a3c3f));
      P.m = m4.clone();
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.cables = { mesh, pieces, cut: new Set() };
  }

  /**
   * A convex mirror's cube map (the tier's convexRes; none at 0, or headless): a cube camera at its
   * middle, a little out of it, and the mirror's material showing it (an unlit reflection of the
   * room: the lamps, the walls, a man coming round the corner, as they are lit). Its faces are drawn
   * again in turn (updateConvex), not all six in one frame.
   */
  convexCube(M, n) {
    const T = this.tier;
    if (!T.convexRes || typeof document === 'undefined') return null;
    const rt = new THREE.WebGLCubeRenderTarget(T.convexRes, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cam = new THREE.CubeCamera(0.05, 25, rt);
    cam.position.set(M.c[0] + n.x * 0.12, M.c[1] + n.y * 0.12, M.c[2] + n.z * 0.12);
    this.group.add(cam);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe6eaec, envMap: rt.texture, reflectivity: 1 });
    return { rt, cam, mat, face: 0, primed: false, k: 0 };
  }

  /** The convex mirrors' cube maps: the tier's faces a frame, the nearest first, while the eye is near. */
  updateConvex(R, scene) {
    const T = this.tier;
    if (!T.convexFaces || !R || !scene) return;
    // (on a share of the frames: the low tiers redraw it less often)
    this.convexAcc = (this.convexAcc ?? 0) + T.convexShare;
    if (this.convexAcc < 1) return;
    this.convexAcc -= 1;
    const eye = this.view.camera?.getWorldPosition?.(_v3);
    const off = this.parentOffset();
    for (const m of this.mirrors) {
      const C = m.cube;
      if (!C || m.shown) continue;
      if (eye && Math.hypot(m.M.c[0] + off.x - eye.x, m.M.c[1] + off.y - eye.y, m.M.c[2] + off.z - eye.z) > T.convexNear) continue;
      for (const o of C.hide) o.visible = false;
      const prev = R.getRenderTarget();
      // (the shadow maps as they are: drawn again for a 64-texel face they cost what the face did, twice over)
      const sm = R.shadowMap, auto = sm.autoUpdate, need = sm.needsUpdate;
      sm.autoUpdate = false;
      sm.needsUpdate = false;
      if (!C.primed) {
        // (all six once, the first time: then a face or two a frame)
        C.cam.update(R, scene);
        C.primed = true;
      } else {
        for (let f = 0; f < T.convexFaces; f++) {
          C.cam.updateMatrixWorld(true);
          R.setRenderTarget(C.rt, C.face);
          R.render(scene, C.cam.children[C.face]);
          C.face = (C.face + 1) % 6;
        }
      }
      R.setRenderTarget(prev);
      sm.autoUpdate = auto;
      sm.needsUpdate = need;
      for (const o of C.hide) o.visible = true;
    }
  }

  /** A cable cut since: its pieces round the cut taken out. */
  updateCables() {
    const C = this.cables;
    if (!C) return;
    let changed = false;
    for (const P of C.pieces) {
      const L = P.R.L;
      if (!L.cut || C.cut.has(P)) continue;
      const at = L.at ?? L.a;
      const mid = [(P.a[0] + P.b[0]) / 2, (P.a[1] + P.b[1]) / 2, (P.a[2] + P.b[2]) / 2];
      if (Math.hypot(mid[0] - at[0], mid[1] - at[1], mid[2] - at[2]) > CABLE_PIECE * 0.75) continue;
      C.cut.add(P);
      C.mesh.setMatrixAt(C.pieces.indexOf(P), _zero);
      changed = true;
    }
    if (changed) C.mesh.instanceMatrix.needsUpdate = true;
  }

  build() {
    const w = this.world;
    this.built = true;
    if (!w) return;
    // --- cameras
    for (const c of w.cctvs ?? []) {
      const g = new THREE.Group();
      g.position.set(c.p[0], c.p[1], c.p[2]);
      const head = new THREE.Group();
      g.add(head);
      // (its file's regions in the code's looks; the hood only on a hardened box camera)
      const shell = c.hardening === 'armoured' ? this.mat.armour : this.mat.housing;
      const looks = c.kind === 'dome' ? { Dome: this.mat.dome, Base: shell } : { Body: shell, Lens: this.mat.lens, ...(c.hardening !== 'plain' ? { Hood: shell } : {}) };
      const led = new THREE.Mesh(new THREE.BufferGeometry(), this.mat.ledOn);
      head.add(led);
      cctvShapes(c.kind === 'dome' ? 'dome' : 'box').then((S) => {
        if (S.LED) led.geometry = S.LED;
        for (const [name, m] of Object.entries(looks)) if (S[name]) head.add(new THREE.Mesh(S[name], m));
      });
      this.group.add(g);
      this.items.push({ c, g, head, led });
    }
    // --- mirrors (the placed ones; the windows draw their own glass: render/windows.js)
    const placed = (w.mirrorSpecs ?? []).map((M, k) => ({ M, k }));
    const R = this.view?.reflections;
    for (const { M } of placed) {
      const n = new THREE.Vector3(...M.n);
      let mesh;
      let surface = null;
      if (M.kind === 'convex') {
        // a cap of a sphere, its rim the mirror's width across, standing out of its backing; it shows
        // the room round it from its middle (a cube map: convexCube) at the tiers that draw one
        const cap = 0.6, R = M.width / 2 / Math.sin(cap);
        const cube = this.convexCube(M, n);
        mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 10, 0, Math.PI * 2, 0, cap), cube?.mat ?? this.mat.polished);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        const back = R * Math.cos(cap);
        mesh.position.set(M.c[0] - n.x * back, M.c[1] - n.y * back, M.c[2] - n.z * back);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(M.width / 2, 0.018, 6, 32), this.mat.rim);
        rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        rim.position.set(M.c[0], M.c[1], M.c[2]);
        this.group.add(rim);
        if (cube) {
          cube.hide = [mesh, rim];
          this.mirrors.push({ M, mesh, surface: null, n, cube });
          this.group.add(mesh);
          continue;
        }
      } else if (R && M.kind !== 'water') {
        // a reflecting surface by its distance (render/reflections.js): its own polished look far off
        mesh = new THREE.Group();
        mesh.name = 'surveil:mirror';
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        mesh.position.set(M.c[0], M.c[1], M.c[2]);
        surface = R.add({ root: mesh, geometry: new THREE.PlaneGeometry(M.width, M.height), w: M.width, h: M.height, tint: M.kind === 'metal' ? 0x8a8e92 : 0xd8dcde, plain: M.kind === 'metal' ? this.mat.metal : this.mat.polished, kind: M.kind });
      } else {
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(M.width, M.height), M.kind === 'metal' ? this.mat.metal : this.mat.polished);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        mesh.position.set(M.c[0], M.c[1], M.c[2]);
      }
      this.group.add(mesh);
      if (M.kind !== 'water' && M.kind !== 'convex') {
        const fr = new THREE.Mesh(new THREE.PlaneGeometry(M.width + 0.06, M.height + 0.06), this.mat.frame);
        fr.quaternion.copy(mesh.quaternion);
        fr.position.set(M.c[0] - n.x * 0.01, M.c[1] - n.y * 0.01, M.c[2] - n.z * 0.01);
        this.group.add(fr);
      }
      this.mirrors.push({ M, mesh, surface, n });
    }
    // --- the cables, as they run
    this.buildCables(w);
    // --- monitor walls: a screen per camera of its server
    for (const Mo of w.monitors ?? []) {
      const across = new THREE.Vector3(...Mo.across), face = new THREE.Vector3(...Mo.face);
      const cols = Mo.cols, rows = Mo.rows;
      const sw = Mo.w / cols, sh = Mo.h / rows;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const rt = typeof document !== 'undefined' ? new THREE.WebGLRenderTarget(this.tier.feedRes, Math.round((this.tier.feedRes * 3) / 4)) : null;
          const cv = screenCanvas();
          const over = cv ? new THREE.CanvasTexture(cv) : null;
          if (over) over.colorSpace = THREE.SRGBColorSpace;
          const feedMat = new THREE.ShaderMaterial({
            uniforms: { tFeed: { value: rt?.texture ?? null }, tOver: { value: over }, uHasOver: { value: over ? 1 : 0 }, uGain: { value: 1 }, uIR: { value: 0 }, uTime: { value: 0 }, uBright: { value: 0.9 } },
            vertexShader: FEED_VERT,
            fragmentShader: FEED_FRAG,
          });
          const cardMat = new THREE.MeshBasicMaterial({ map: over, color: 0xffffff });
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.94, sh * 0.9), feedMat);
          const u = -Mo.w / 2 + sw * (i + 0.5), v = Mo.h / 2 - sh * (j + 0.5);
          mesh.position.set(Mo.p[0] + across.x * u + face.x * 0.02, Mo.p[1] + v, Mo.p[2] + across.z * u + face.z * 0.02);
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face);
          this.group.add(mesh);
          this.screens.push({ Mo, k, mesh, rt, feedMat, cardMat, cv, over, lastT: -9, shown: null, drawnS: -1 });
        }
    }
  }

  /** The cameras of a monitor wall's server, in order (sim/surveil.js has linked them). */
  camsOf(Mo) {
    const all = this.world?.cctvs ?? [];
    return Mo.srv ? all.filter((c) => c.srv === Mo.srv) : all;
  }

  update(time, sim) {
    if (!this.built) this.build();
    const w = this.world;
    if (!w) return;
    for (const it of this.items) {
      const c = it.c;
      const f = c.faceNow ?? c.face;
      const st = c.state;
      const up = st ? st.up : true;
      it.led.material = up && Math.sin(time * 3) > -0.6 ? this.mat.ledOn : this.mat.ledOff;
      if (c.kind !== 'dome') it.head.lookAt(c.p[0] + f[0] + this.parentOffset().x, c.p[1] + f[1] + this.parentOffset().y, c.p[2] + f[2] + this.parentOffset().z);
      if (c.broken) it.head.rotation.x += 0.6; // (knocked askew)
    }
    for (const m of this.mirrors) {
      const S = w.mirrors?.find((s) => s.placed && s.c[0] === m.M.c[0] && s.c[2] === m.M.c[2]);
      if (S?.broken && !m.shown) {
        m.shown = true;
        if (m.surface) this.view.reflections.hide(m.surface);
        const cr = new THREE.Mesh(m.surface?.geometry ?? m.mesh.geometry, this.mat.cracked);
        cr.position.copy(m.mesh.position);
        cr.quaternion.copy(m.mesh.quaternion);
        this.group.add(cr);
        if (!m.surface) m.mesh.visible = false;
      }
    }
    this.updateFeeds(time, sim);
    this.updateCables();
    this.updateConvex(this.view?.renderer, this.view?.scene);
  }

  parentOffset() {
    // (lookAt works in world space: the root's own offset added back)
    this.parent.updateMatrixWorld?.();
    return (this._off ??= new THREE.Vector3()).setFromMatrixPosition(this.parent.matrixWorld);
  }

  /**
   * What each screen shows now (sim/surveil.js screenState), its lettering drawn again once a second;
   * by night the feeds are the infrared's (grey, opened up).
   */
  showScreens(time) {
    const night = Math.max(0, Math.min(1, 1 - (this.view?.dayF ?? 1)));
    const wallT = this.world?.time ?? time;
    const hour = Number.isFinite(this.view?.weatherNow?.time) ? this.view.weatherNow.time * 3600 : 0;
    for (const S of this.screens) {
      const cams = this.camsOf(S.Mo);
      const c = cams[S.k];
      const kind = screenState(S.Mo, c);
      S.kind = kind;
      S.mesh.material = kind === 'off' ? this.mat.glass : kind === 'live' ? S.feedMat : S.over ? S.cardMat : this.mat.black;
      const sec = Math.floor(wallT);
      if (S.cv && kind !== 'off' && (S.shown !== kind || S.drawnS !== sec)) {
        drawScreen(S.cv, kind, { ch: S.k + 1, name: c?.name ?? '', time: hour || wallT, list: kind === 'status' ? cams.map((q) => ({ name: q.name, ok: screenState(S.Mo, q) === 'live' })) : [] });
        S.over.needsUpdate = true;
        S.drawnS = sec;
      }
      S.shown = kind;
      const U = S.feedMat.uniforms;
      U.uGain.value = 1.2 + 3.5 * night;
      U.uIR.value = night;
      U.uTime.value = time;
    }
  }

  /** The monitor walls' screens: a few feeds rendered a frame, in turn, at the tier's rate. */
  updateFeeds(time, sim) {
    const R = this.view?.renderer, scene = this.view?.scene;
    if (!this.screens.length || !R || !scene) return;
    const eye = this.view.camera?.getWorldPosition?.(new THREE.Vector3());
    const off = this.parentOffset();
    let budget = this.tier.feedsPerFrame;
    const n = this.screens.length;
    this.showScreens(time);
    for (let s = 0; s < n && budget > 0; s++) {
      const S = this.screens[(this.feedK + s) % n];
      const c = this.camsOf(S.Mo)[S.k];
      if (S.kind !== 'live') continue;
      if (time - S.lastT < 1 / this.tier.feedHz) continue;
      // (only while someone could see the wall: the eye within 25 m of it)
      if (eye && Math.hypot(S.Mo.p[0] + off.x - eye.x, S.Mo.p[2] + off.z - eye.z) > 25) continue;
      S.lastT = time;
      budget--;
      const f = c.faceNow ?? c.face;
      this.feedCam.fov = c.kind === 'dome' ? 100 : Math.min(100, c.fov * 0.85);
      this.feedCam.position.set(c.p[0] + f[0] * 0.15, c.p[1] + f[1] * 0.15, c.p[2] + f[2] * 0.15);
      const dir = c.kind === 'dome' ? [0.001, -1, 0.3] : f;
      this.feedCam.up.set(0, 1, 0);
      this.feedCam.lookAt(c.p[0] + dir[0] * 5 + off.x, c.p[1] + dir[1] * 5 + off.y, c.p[2] + dir[2] * 5 + off.z);
      this.feedCam.updateProjectionMatrix();
      const prev = R.getRenderTarget();
      // (the screens hidden from the feeds: a screen drawn into the picture it shows is a feedback loop)
      for (const q of this.screens) q.mesh.visible = false;
      R.setRenderTarget(S.rt);
      R.render(scene, this.feedCam);
      R.setRenderTarget(prev);
      for (const q of this.screens) q.mesh.visible = true;
    }
    this.feedK = (this.feedK + 1) % Math.max(1, n);
  }
}
