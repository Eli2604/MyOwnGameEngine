import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { SURVEIL_QUALITY } from './quality.js';
import { screenState } from '../sim/surveil.js';

/**
 * Surveillance as seen (sim/surveil.js, models/surveillance.js):
 *  - the cameras: a box housing on its bracket (a pan one turning with its sweep), a dome's smoked
 *    half sphere, an armoured one's dark steel shroud; a red light on while it has power; a
 *    broken one tipped and dark;
 *  - the mirrors: on the higher tiers (render/quality.js SURVEIL_QUALITY) the nearest are real
 *    planar reflections (three's Reflector: the scene drawn again from the mirrored eye, at the
 *    tier's resolution); otherwise, and always for a convex one, a polished metal surface that
 *    shows the sky's light (the scene's environment map: no extra render); broken: dark and
 *    crazed;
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
      housing: new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.45, metalness: 0.1 }),
      armour: new THREE.MeshStandardMaterial({ color: 0x3c3e40, roughness: 0.5, metalness: 0.7 }),
      dome: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 }),
      lens: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.05, metalness: 0.4 }),
      ledOn: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.45, 0.25) }), // (bright: it blooms in the dark)
      ledOff: new THREE.MeshBasicMaterial({ color: 0x220303 }),
      // (a mirror not drawn as a planar reflection: all metal, it showed only the environment map, black
      // at night in a lit room; as glass on silver it takes the room's own lights too: the lamps' sharp
      // highlights, a lit grey pane: MIRROR_LOOK)
      polished: new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.05, metalness: MIRROR_LOOK.polished, envMapIntensity: 1.4 }),
      metal: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.18, metalness: MIRROR_LOOK.metal, envMapIntensity: 1.3 }),
      cracked: new THREE.MeshStandardMaterial({ color: 0x55595d, roughness: 0.6, metalness: 0.5 }),
      frame: new THREE.MeshStandardMaterial({ color: 0x2a2b2d, roughness: 0.6, metalness: 0.3 }),
      snow: new THREE.MeshBasicMaterial({ map: typeof document !== 'undefined' ? snowTexture() : null, color: 0x999999 }),
      black: new THREE.MeshBasicMaterial({ color: 0x050607 }),
      // (a screen switched off: dark glass, a little gloss)
      glass: new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.12, metalness: 0.2 }),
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
      o.traverse((q) => q.geometry?.dispose());
    }
    for (const m of this.mirrors) m.reflector?.dispose?.();
    for (const s of this.screens) s.rt?.dispose();
    this.items = [];
    this.mirrors = [];
    this.screens = [];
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
      if (c.kind === 'dome') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this.mat.dome);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 16), c.hardening === 'armoured' ? this.mat.armour : this.mat.housing);
        base.position.y = 0.02;
        head.add(dome, base);
      } else {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.32), c.hardening === 'armoured' ? this.mat.armour : this.mat.housing);
        body.position.z = -0.12;
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12).rotateX(Math.PI / 2), this.mat.lens);
        lens.position.z = 0.045;
        head.add(body, lens);
        if (c.hardening !== 'plain') {
          const hood = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.38), c.hardening === 'armoured' ? this.mat.armour : this.mat.housing);
          hood.position.set(0, 0.07, -0.1);
          head.add(hood);
        }
      }
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), this.mat.ledOn);
      led.position.set(0.04, c.kind === 'dome' ? 0.01 : 0.06, c.kind === 'dome' ? 0.1 : -0.0);
      head.add(led);
      this.group.add(g);
      this.items.push({ c, g, head, led });
    }
    // --- mirrors (the placed ones; the windows draw their own glass: render/windows.js)
    const camPos = this.view?.camera?.getWorldPosition?.(new THREE.Vector3());
    const placed = (w.mirrorSpecs ?? []).map((M, k) => ({ M, k, d: camPos ? Math.hypot(M.c[0] - camPos.x, M.c[2] - camPos.z) : k }));
    placed.sort((a, b) => a.d - b.d);
    let planar = 0;
    for (const { M } of placed) {
      const n = new THREE.Vector3(...M.n);
      let mesh;
      let reflector = null;
      if (M.kind === 'convex') {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(M.width / 2, 24, 12, 0, Math.PI * 2, 0, 0.6), this.mat.polished);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        mesh.position.set(M.c[0] - n.x * (M.width / 2) * 0.82, M.c[1] - n.y * (M.width / 2) * 0.82, M.c[2] - n.z * (M.width / 2) * 0.82);
      } else if (this.tier.mirror === 'planar' && planar < this.tier.mirrors && M.kind !== 'water' && typeof document !== 'undefined') {
        planar++;
        const r = this.tier.mirrorRes;
        reflector = new Reflector(new THREE.PlaneGeometry(M.width, M.height), { textureWidth: r, textureHeight: Math.round((r * M.height) / M.width), color: M.kind === 'metal' ? 0x8a8e92 : 0xd8dcde, clipBias: 0.003 });
        mesh = reflector;
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        mesh.position.set(M.c[0], M.c[1], M.c[2]);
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
      this.mirrors.push({ M, mesh, reflector, n });
    }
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
        if (m.reflector) m.reflector.visible = false;
        const cr = new THREE.Mesh(m.mesh.geometry, this.mat.cracked);
        cr.position.copy(m.mesh.position);
        cr.quaternion.copy(m.mesh.quaternion);
        this.group.add(cr);
        if (!m.reflector) m.mesh.visible = false;
      }
    }
    this.updateFeeds(time, sim);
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
