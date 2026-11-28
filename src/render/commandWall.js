import * as THREE from 'three';
import { eyeOf } from '../ai/perception.js';
import { boardOf } from '../ai/intel.js';
import { ARTILLERY } from '../ai/artillery.js';

/**
 * The command post's monitor wall (PLAN1 §7; models/commandPost.js): each linked man's headcam on a
 * screen. The feeds are the intel board's (ai/intel.js `w.intel[side].feeds`: who streams now, his
 * unit and team, whether his team is in contact), in contact first. Each screen a small render target
 * filled from his eye (ai/perception.js eyeOf: his posture, his peek; looking where he faces), a few
 * a frame in turn (scheduleFeeds: round-robin within the tier's budget and rate), only while someone
 * is near enough the wall to see it; over it his label (unit, team, name) and his status (LIVE, a red
 * CONTACT frame, NO FEED for an empty screen, SIGNAL LOST for one whose man dropped off the board), a
 * corner of the wall with the guns' state (ai/artillery.js: mortars, rounds left, a mission under way).
 *
 * Cheap at medium: 160 × 120 targets, two a frame at 4 Hz each (COMMAND_WALL); low 112 × 84, one a frame.
 *
 *   COMMAND_WALL                 the tiers: res (px across; 4:3), perFrame, hz, near (m: the eye within it)
 *   wallFeeds(board)             the board's feeds in the wall's order: [{ m, unit, squad, contact }]
 *   assignScreens(screens, feeds, sec)  each man keeps his screen; a new feed to a free one (one in contact
 *                                to a quiet one's if none is free); a man gone: SIGNAL LOST, then free
 *   scheduleFeeds(S, n, now, T)  which screens to draw this frame (round-robin, budget, rate): indices
 *   CommandWallRenderer          setWorld(w), setTier(name), update(time); stats()
 */
export const COMMAND_WALL = {
  ultra: { res: 320, perFrame: 3, hz: 10, near: 40 },
  high: { res: 240, perFrame: 2, hz: 6, near: 35 },
  medium: { res: 160, perFrame: 2, hz: 4, near: 30 },
  low: { res: 112, perFrame: 1, hz: 2, near: 25 },
  lowest: { res: 64, perFrame: 1, hz: 1, near: 15 },
};

/** The board's feeds, in contact first, then by unit and team (stable): [{ m, unit, squad, contact }]. */
export function wallFeeds(board) {
  const out = [];
  for (const [m, f] of board?.feeds ?? []) if (!m.dead) out.push({ m, unit: f.unit ?? '', squad: f.squad ?? m.squad ?? '', contact: !!f.contact, name: m.name ?? '' });
  return out.sort((a, b) => b.contact - a.contact || String(a.unit).localeCompare(String(b.unit)) || String(a.squad).localeCompare(String(b.squad)) || String(a.name).localeCompare(String(b.name)));
}

/**
 * The screens to draw this frame. S: { k (the cursor), last: [time each was drawn] } (kept between
 * frames); n screens with a feed now (live: [bool] per screen, or all); at most T.perFrame of them, each
 * not again within 1 / T.hz s, taken in turn from the cursor (which moves on past the last taken).
 */
export function scheduleFeeds(S, n, now, T, live = null) {
  S.last ??= [];
  S.k ??= 0;
  const out = [];
  if (n <= 0) return out;
  for (let s = 0; s < n && out.length < T.perFrame; s++) {
    const i = (S.k + s) % n;
    if (live && !live[i]) continue;
    if (now - (S.last[i] ?? -1e9) < 1 / T.hz - 1e-9) continue;
    S.last[i] = now;
    out.push(i);
  }
  if (out.length) S.k = (out[out.length - 1] + 1) % n;
  return out;
}

/**
 * The feed each screen shows ([feed | null] by screen): a man keeps his screen while he streams; a man
 * gone from the board leaves it showing SIGNAL LOST (s.feed kept, null shown) for hold s, then it is
 * free; the new feeds (in contact first) take the free screens, and one in contact with none free
 * takes a lost man's screen, else a quiet one's.
 */
export function assignScreens(screens, feeds, sec, hold = 8) {
  const by = new Map(feeds.map((f) => [f.m, f]));
  const out = screens.map(() => null);
  const placed = new Set();
  screens.forEach((s, k) => {
    const f = s.feed ? by.get(s.feed) : null;
    if (f) {
      out[k] = f;
      placed.add(f.m);
      s.lostAt = null;
    } else if (s.feed && (s.lostAt ??= sec) < sec - hold) (s.feed = null), (s.lostAt = null), (s.label = '');
  });
  for (const f of feeds) {
    if (placed.has(f.m)) continue;
    let k = screens.findIndex((s, i) => !s.feed && !out[i]);
    // (one in contact: a screen whose man is lost first, else a quiet one's)
    if (k < 0 && f.contact) k = out.findIndex((g) => !g);
    if (k < 0 && f.contact) k = out.findIndex((g) => g && !g.contact);
    if (k < 0) continue;
    screens[k].feed = f.m;
    screens[k].lostAt = null;
    out[k] = f;
    placed.add(f.m);
  }
  return out;
}

const FEED_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FEED_FRAG = /* glsl */ `
uniform sampler2D tFeed;
uniform sampler2D tOver;
uniform float uHasOver, uLive, uTime;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = vec3(0.02, 0.03, 0.05);
  if (uLive > 0.5) {
    c = texture2D(tFeed, vUv).rgb;
    c = c / (1.0 + c);
    c *= 0.92 + 0.08 * sin(vUv.y * 420.0); // (a helmet camera's compressed video: lines, a little noise)
    c += (hash(floor(vUv * vec2(160.0, 120.0)) + fract(uTime * 5.0)) - 0.5) * 0.03;
  }
  if (uHasOver > 0.5) {
    vec4 o = texture2D(tOver, vUv);
    c = mix(c, o.rgb, o.a);
  }
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
}`;

/** A screen's lettering: its label and status (kind 'live' | 'contact' | 'none' | 'lost'). */
export function drawLabel(cv, kind, { ch = 1, label = '', sub = '', time = 0 } = {}) {
  if (!cv) return;
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.font = 'bold 14px monospace';
  g.textBaseline = 'top';
  if (kind === 'none' || kind === 'lost') {
    g.fillStyle = kind === 'lost' ? '#2a0606' : '#05070a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = kind === 'lost' ? '#ff7a60' : '#6a7480';
    g.fillText(`CAM ${ch}`, 8, 8);
    g.font = 'bold 20px monospace';
    g.fillText(kind === 'lost' ? 'SIGNAL LOST' : 'NO FEED', kind === 'lost' ? 56 : 82, 80);
    if (label) {
      g.font = 'bold 13px monospace';
      g.fillText(label.slice(0, 28), 8, H - 22);
    }
    return;
  }
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 0, W, 22);
  g.fillRect(0, H - 22, W, 22);
  g.fillStyle = '#f2f2f2';
  g.fillText(`${ch} ${label}`.slice(0, 30), 6, 4);
  g.fillText(sub.slice(0, 22), 6, H - 18);
  const live = kind === 'contact' ? 'CONTACT' : 'LIVE';
  g.fillStyle = kind === 'contact' ? '#ff3a28' : '#5cff6a';
  g.fillText(live, W - 8 - live.length * 8.5, H - 18);
  g.beginPath();
  g.arc(W - 14, 11, 5, 0, Math.PI * 2);
  g.fill();
  if (kind === 'contact') {
    g.strokeStyle = '#ff3a28';
    g.lineWidth = 6;
    g.strokeRect(3, 3, W - 6, H - 6);
  }
  void time;
}
function canvas(w = 256, h = 192) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

export class CommandWallRenderer {
  constructor(parent, view) {
    this.parent = parent;
    this.view = view;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.tierName = 'medium';
    this.tier = COMMAND_WALL.medium;
    this.world = null;
    this.walls = []; // { cp, screens: [{ mesh, rt, mat, cv, over, feed, kind, drawnS }], S (the schedule), guns }
    this.cam = new THREE.PerspectiveCamera(70, 4 / 3, 0.08, 300);
    this.drawn = 0; // (feeds rendered: the cost scripts, a test)
    this.built = false;
  }
  setWorld(w) {
    this.world = w;
    this.clear();
    this.built = false;
  }
  setTier(name) {
    if (name === this.tierName || !COMMAND_WALL[name]) return;
    this.tierName = name;
    this.tier = COMMAND_WALL[name];
    if (this.world) {
      this.clear();
      this.built = false;
    }
  }
  clear() {
    for (const W of this.walls) {
      for (const s of W.screens) {
        s.rt?.dispose();
        s.mat.dispose();
        s.over?.dispose();
        s.mesh.geometry.dispose();
      }
      if (W.guns) W.guns.mesh.geometry.dispose(), W.guns.over?.dispose(), W.guns.mesh.material.dispose();
    }
    this.group.clear();
    this.walls = [];
  }
  build() {
    this.built = true;
    const T = this.tier;
    for (const cp of this.world?.commandPosts ?? []) {
      const M = cp.wall;
      if (!M) continue;
      const across = new THREE.Vector3(...M.across), face = new THREE.Vector3(...M.face);
      const sw = M.w / M.cols, sh = M.h / M.rows;
      const screens = [];
      for (let j = 0; j < M.rows; j++)
        for (let i = 0; i < M.cols; i++) {
          const rt = new THREE.WebGLRenderTarget(T.res, Math.round((T.res * 3) / 4));
          const cv = canvas();
          const over = cv ? new THREE.CanvasTexture(cv) : null;
          if (over) over.colorSpace = THREE.SRGBColorSpace;
          const mat = new THREE.ShaderMaterial({
            uniforms: { tFeed: { value: rt.texture }, tOver: { value: over }, uHasOver: { value: over ? 1 : 0 }, uLive: { value: 0 }, uTime: { value: 0 } },
            vertexShader: FEED_VERT,
            fragmentShader: FEED_FRAG,
          });
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.94, sh * 0.9), mat);
          const u = -M.w / 2 + sw * (i + 0.5), v = M.h / 2 - sh * (j + 0.5);
          mesh.position.set(M.p[0] + across.x * u + face.x * 0.01, M.p[1] + v, M.p[2] + across.z * u + face.z * 0.01);
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face);
          mesh.name = 'commandWall';
          this.group.add(mesh);
          screens.push({ mesh, rt, mat, cv, over, feed: null, kind: 'none', drawnS: -1, label: '' });
        }
      // the guns' state on a strip under the screens
      let guns = null;
      if (ARTILLERY[cp.artillery]) {
        const cv = canvas(512, 48);
        const over = cv ? new THREE.CanvasTexture(cv) : null;
        if (over) over.colorSpace = THREE.SRGBColorSpace;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(M.w * 0.6, 0.06), new THREE.MeshBasicMaterial({ map: over, color: over ? 0xffffff : 0x111111 }));
        mesh.position.set(M.p[0] + face.x * 0.012, M.p[1] - M.h / 2 - 0.045, M.p[2] + face.z * 0.012);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face);
        this.group.add(mesh);
        guns = { mesh, cv, over, key: '' };
      }
      this.walls.push({ cp, screens, S: { k: 0, last: [] }, guns });
    }
  }
  offset() {
    this.parent.updateMatrixWorld?.();
    return (this._off ??= new THREE.Vector3()).setFromMatrixPosition(this.parent.matrixWorld);
  }
  /** Each frame: what each screen shows; a few feeds drawn (round-robin, the tier's budget). */
  update(time) {
    const w = this.world;
    if (!w) return;
    if (!this.built) this.build();
    if (!this.walls.length) return;
    const R = this.view?.renderer, scene = this.view?.scene;
    const eye = this.view?.camera?.getWorldPosition?.(new THREE.Vector3());
    const off = this.offset();
    const sec = Math.floor(w.time ?? time);
    for (const W of this.walls) {
      const feeds = wallFeeds(w.intel?.[W.cp.side] ? boardOf(w, W.cp.side) : null);
      const shown = assignScreens(W.screens, feeds, sec);
      W.screens.forEach((s, k) => {
        const f = shown[k];
        const kind = f ? (f.contact ? 'contact' : 'live') : s.feed ? 'lost' : 'none';
        const label = f ? `${f.unit} ${f.squad}` : s.label;
        if (kind !== s.kind || sec !== s.drawnS || label !== s.label) {
          drawLabel(s.cv, kind, { ch: k + 1, label, sub: f?.name ?? '', time: sec });
          if (s.over) s.over.needsUpdate = true;
          s.drawnS = sec;
        }
        if (f) s.label = label;
        s.kind = kind;
        s.mat.uniforms.uLive.value = f && s.drawnOnce === f.m ? 1 : 0;
        s.mat.uniforms.uTime.value = time;
      });
      this.drawGuns(W, w);
      // the feeds drawn: only while the eye is near enough the wall to see it
      const P = W.cp.wall.p;
      if (eye && Math.hypot(P[0] + off.x - eye.x, P[2] + off.z - eye.z) > this.tier.near) continue;
      const live = shown.map((f) => !!f);
      const pick = scheduleFeeds(W.S, W.screens.length, time, this.tier, live);
      if (!pick.length || !R || !scene) continue;
      const prev = R.getRenderTarget?.() ?? null;
      for (const q of this.walls) for (const s of q.screens) s.mesh.visible = false;
      for (const k of pick) {
        const s = W.screens[k], m = shown[k].m;
        const e = eyeOf(m, w.time ?? 0);
        const yaw = m.yaw ?? 0, pitch = m.aimPitch ?? -0.06;
        const fx = Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
        this.cam.position.set(e[0] + fx * 0.14 + off.x, e[1] + off.y, e[2] + fz * 0.14 + off.z);
        this.cam.up.set(0, 1, 0);
        this.cam.lookAt(this.cam.position.x + fx, this.cam.position.y + fy, this.cam.position.z + fz);
        this.cam.updateMatrixWorld();
        R.setRenderTarget(s.rt);
        R.render(scene, this.cam);
        s.drawnOnce = m;
        s.mat.uniforms.uLive.value = 1;
        this.drawn++;
      }
      R.setRenderTarget(prev);
      for (const q of this.walls) for (const s of q.screens) s.mesh.visible = true;
    }
  }
  /** The guns' strip: mortars (or howitzers), rounds left, a mission under way. */
  drawGuns(W, w) {
    const G = W.guns;
    if (!G) return;
    const A = ARTILLERY[W.cp.artillery];
    const M = (w.fireMissions ?? []).find((q) => q.kind === 'artillery' && q.battery === W.cp);
    const text = `${A.callsign.toUpperCase()} ${A.label.toUpperCase()}  ${W.cp.ammo ?? 0} RDS  ${M ? (M.phase === 'inbound' ? `MISSION: SPLASH ${Math.max(0, Math.round(M.eta - (w.time ?? 0)))} S` : `FIRING ${M.shots}/${M.rounds}`) : 'READY'}`;
    if (text === G.key) return;
    G.key = text;
    if (!G.cv) return;
    const g = G.cv.getContext('2d');
    g.fillStyle = '#05070a';
    g.fillRect(0, 0, G.cv.width, G.cv.height);
    g.font = 'bold 22px monospace';
    g.textBaseline = 'middle';
    g.fillStyle = M ? '#ffb030' : '#7dfc8a';
    g.fillText(text.slice(0, 40), 10, 24);
    G.over.needsUpdate = true;
  }
  /** What is on the walls: { walls, screens, live, drawn (feeds rendered so far), targets (px each) }. */
  stats() {
    const screens = this.walls.flatMap((W) => W.screens);
    return { walls: this.walls.length, screens: screens.length, live: screens.filter((s) => s.kind === 'live' || s.kind === 'contact').length, drawn: this.drawn, targets: [this.tier.res, Math.round((this.tier.res * 3) / 4)] };
  }
}
