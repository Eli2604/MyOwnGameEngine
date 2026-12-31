import { setDrawbridge } from '../sim/castleCourt.js';
/**
 * The director: puts the view's camera where a world camera (library/models/camera.json) is, with its lens
 * and its look (render/cinePost.js), following and looking at what it is set to (cinema/aim.js),
 * and plays a sequence of a place's movie (its timeline of clips: cinema/timeline.js) in Play —
 * the UI hidden, the simulation running, the cameras cut and dissolved per the clips (at movie
 * or simulation time), Esc stops it; optionally recorded to a video file (MediaRecorder).
 *
 * Five ways to be active:
 *   look      Edit world: through one camera at a time in its move (the panel's scrub)
 *   preview   Edit world: one camera's move played (the world stands still)
 *   sequence  Edit world: a sequence at the timeline's playhead, or played from it (world still)
 *   movie     a sequence, in Play
 *   script    a scripted film (cinema/filmPlayer.js: the intro movie): each frame its camera,
 *             lens, look and fade from the script (frame(dt) → { pos, target, params, black, cut })
 * The view calls update(dt) before it draws and afterRender() after (render/view.js); when not
 * active neither does anything.
 */
import { saveFile } from '../ui/saveFile.js';
import * as THREE from 'three';
import { flattenObjects } from '../models/composite.js';
import { MODELS } from '../models/index.js';
import { lensOf, lensView, SENSORS, FRAMES, cocScalePx } from './lens.js';
import { exposureGain, whiteBalanceGains, gradeUniforms, motionBlurHistory, shake, shutterTime } from './look.js';
import { styleSettings, rackFocus, dollyFocal, speedAt, flareLights, FILM_LOOK_TIERS } from './filmStyles.js';
import { presetOf } from '../render/quality.js';
import { evalCamera, basePose, subjectsOf, smoothTowards, moveDuration } from './rig.js';
import { resolveTargets, objectTargets, framingOf, frameTarget, pickCutAway, cutAwayNames, targetPoint } from './aim.js';
import { migrateMovie, sequenceOf, clipAt, sequenceDuration, clockToMovie } from './timeline.js';
import { CinePost } from '../render/cinePost.js';
import { ScriptPlayer } from './scriptPlayer.js';
import { lookOf } from './filmLook.js';
import { fail } from '../ui/dialogs.js';

/** The effect values a key can carry (library/models/camera.json keyEffects). */
export const FX_KEYS = ['exposure', 'whiteBalance', 'tint', 'gradeAmount', 'grain', 'vignette', 'chromatic', 'distortion', 'bloom', 'streaks', 'shake'];

const DEG = Math.PI / 180;
/** The transitions that mix the picture before into the new one (a dissolve, a wipe, an iris: render/cinePost.js). */
const MIXING = new Set(['dissolve', 'wipe', 'iris']);

/** A camera's parameters with every default. */
export function cameraParams(node) {
  const out = {};
  for (const [k, s] of Object.entries(MODELS.camera.params)) out[k] = node.params?.[k] ?? s.value;
  return out;
}

/** The cameras of a scene's current world: [{ node, index, name, params, keys, base }]. */
export function camerasOf(scene, world) {
  const out = [];
  if (!scene) return out;
  const flat = flattenObjects(scene.objects ?? []);
  flat.forEach((e, i) => {
    if (e.node.type !== 'camera') return;
    // (a camera of the scene itself: as it is now, so turning it needs no new world; in another
    // object: where the world put it)
    const own = e.parent < 0 && typeof e.node.y === 'number';
    const rec = own ? e.node : world?.objectTree?.[i]?.rec ?? e.node;
    const originY = own ? (world?.h ?? 0) + e.node.y : world?.origins?.[i]?.[1] ?? (world?.h ?? 0) + (typeof rec.y === 'number' ? rec.y : 1.6);
    const params = cameraParams(e.node);
    const n = e.node;
    // its path: its own, or another camera's (pathFrom: that camera's name; several share one)
    const from = n.pathFrom ? flat.find((q) => q.node.type === 'camera' && q.node !== n && (q.node.params?.name ?? MODELS.camera.params.name.value) === n.pathFrom)?.node : null;
    const path = from?.path ?? n.path ?? null;
    out.push({ node: n, index: i, name: params.name, params, keys: n.keys ?? [], base: basePose(rec, originY), follow: n.follow ?? '', lookAt: n.lookAt ?? '', lookOffset: n.lookOffset ?? null, aimPoint: n.aimPoint ?? null, aimDist: n.aimDist ?? 10, path, pathNode: from ?? n });
  });
  return out;
}

/**
 * What cameras can follow and look at in a scene's world: its moving things (rig.js subjectsOf)
 * and its named objects (aim.js objectTargets).
 */
export function targetsOf(scene, world) {
  const out = subjectsOf(world);
  if (scene) out.push(...objectTargets(flattenObjects(scene.objects ?? []), world?.origins, (world?.objectTree ?? []).map((e) => e?.rec)));
  return out;
}

/**
 * Everything the camera gives at time t: its pose (world-local), its lens on the canvas and the
 * look's settings for render/cinePost.js. subject: from the world (rig.js subjectsOf); dt: the
 * frame time (motion blur); widthPx: the drawing buffer's width. The film looks (PLAN3 EL,
 * cinema/filmStyles.js): shotT the time into the shot (a rack focus), dolly a state kept through
 * the shot (a dolly zoom: its first distance and focal length), tier the quality tier's row
 * (render/quality.js filmLooks), move { speed, foe } for a drawn style's speed lines.
 */
export function cameraFrame(cam, t, { subject = null, look = null, carrier = null, canvasAspect = 16 / 9, widthPx = 1920, dt = 1 / 60, clock = 0, motion = true, shotT = t, dolly = null, tier = FILM_LOOK_TIERS.high, move = null } = {}) {
  const P = cam.params;
  const E = evalCamera(cam, t, subject, { look, carrier });
  const L = lensOf(P.lens);
  // a rack focus (the focus pulled from one distance to another during the shot) and a dolly zoom
  // (the focal length following the distance, the subject keeping its size while the world behind it swells or shrinks)
  const rf = rackFocus(P.rack, shotT);
  if (rf != null) E.focus = rf;
  if (P.dollyZoom > 0 && dolly) {
    const lp = E.lookPoint ?? E.target;
    const d = Math.hypot(lp[0] - E.pos[0], lp[1] - E.pos[1], lp[2] - E.pos[2]);
    dolly.d0 ??= d;
    dolly.f0 ??= E.focal;
    E.focal = Math.max(4, Math.min(400, dollyFocal(dolly.f0, dolly.d0, d, P.dollyZoom)));
  }
  const frame = P.letterbox === 'lens' ? (L.letterbox ? FRAMES[L.letterbox] : 0) : FRAMES[P.letterbox] ?? 0;
  const sensor = SENSORS[P.sensor] ?? SENSORS['Super 35'];
  const lv = lensView({ focal: E.focal, sensor, squeeze: L.squeeze ?? 1, frame, canvasAspect, fisheye: L.kind === 'fisheye' });
  // framing (cinema/aim.js): what it looks at kept at a third of the frame, not in the middle
  const [fx0, fy0] = framingOf(P);
  if (E.lookPoint && (fx0 || fy0)) E.target = frameTarget(E.pos, E.lookPoint, fx0, fy0, lv.hFov, lv.frameAspect);
  const { settings, thermal } = lookSettings(P, E, lv, { widthPx, dt, clock, motion, tier, move });
  return { E, lv, settings, thermal, shake: E.fx?.shake ?? P.shake };
}

/**
 * The look's settings for render/cinePost.js from a camera's params (its look laid over) and its
 * lens now (E: focal, fstop, focus, fx — the keys' effects; lv: lensView). Play's view option
 * (Director.renderPlay) calls it with the view's own camera.
 */
export function lookSettings(P, E, lv, { widthPx = 1920, dt = 1 / 60, clock = 0, motion = true, tier = FILM_LOOK_TIERS.high, move = null } = {}) {
  const fx = (k) => E.fx?.[k] ?? P[k];
  const L = lensOf(P.lens);
  const squeeze = L.squeeze ?? 1;
  const sensor = SENSORS[P.sensor] ?? SENSORS['Super 35'];
  const G = gradeUniforms(P.grade, fx('gradeAmount'));
  const frameW = widthPx * (1 - 2 * lv.bars.x);
  // (focus < 0: on what is in the middle, found by the shader; its scale as at 10 m)
  const cocScale = P.dof ? cocScalePx({ focal: E.focal, fstop: E.fstop, focus: E.focus >= 0 ? E.focus : 10, sensorWidth: sensor.w, widthPx: frameW, squeeze }) : 0;
  const maxCoc = Math.min(28 * (widthPx / 1920) + 4, cocScale * 1.5);
  const settings = {
    dof: P.dof ? { focus: E.focus, cocScale, maxCoc, oval: L.kind === 'anamorphic' ? 0.6 : 1 } : null,
    bloom: fx('bloom'),
    motion: motion ? motionBlurHistory(P.shutter, P.fps, dt) : 0,
    // (each pixel along the camera's motion, as far as it moves while the shutter is open; the tier's or the look's kind)
    velocity: motion && P.shutter > 0 ? { scale: Math.min(2, shutterTime(P.shutter, P.fps) / Math.max(1e-3, dt)) } : null,
    motionMode: P.motionBlur ?? 'auto',
    flare: { amount: Math.max(0, +P.flare || 0), anamorphic: (P.flareKind && P.flareKind !== 'lens' ? P.flareKind : L.kind === 'anamorphic' ? 'anamorphic' : 'spherical') === 'anamorphic', lights: [] },
    style: styleSettings(P, tier, move),
    // (the tone curve while it is drawn: render/view.js applyTone; 'default' or none: the game's)
    tone: typeof P.tone === 'string' && P.tone !== 'default' ? P.tone : null,
    tier,
    time: clock,
    final: {
      gainExp: exposureGain({ exposure: fx('exposure') + G.exposure, auto: P.autoExposure, iso: P.iso, fstop: E.fstop, shutter: P.shutter, fps: P.fps }),
      wb: whiteBalanceGains(fx('whiteBalance'), fx('tint')),
      lift: G.lift,
      gamma: G.gamma,
      gain: G.gain,
      sat: G.sat,
      contrast: G.contrast,
      mono: G.mono,
      bleach: G.bleach,
      nightVision: G.nightVision,
      mixR: G.mixer.slice(0, 3),
      mixG: G.mixer.slice(3, 6),
      mixB: G.mixer.slice(6, 9),
      duoLo: G.duoLo,
      duoHi: G.duoHi,
      duo: G.duo,
      keepHue: G.keepHue,
      keepWidth: G.keepWidth,
      keep: G.keep,
      grain: fx('grain') + G.nightVision * 0.25,
      vignette: fx('vignette'),
      chromatic: fx('chromatic'),
      distortion: (L.distortion ?? 0) + fx('distortion'),
      streaks: fx('streaks') + (L.kind === 'anamorphic' ? 0.35 : 0),
      bars: [lv.bars.x, lv.bars.y],
      frameAspect: lv.frameAspect,
    },
  };
  return { settings, thermal: G.thermal };
}

export class Director {
  constructor(ctx) {
    this.ctx = ctx;
    this.view = ctx.view;
    this.view.cinema = this;
    this.active = false;
    this.kind = null;
    this.t = 0;
    this.clock = 0;
    this.hideList = () => [];
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.bar = document.createElement('div');
    this.bar.id = 'cineBar';
    this.bar.hidden = true;
    document.body.append(this.bar);
    // a look's title card and subtitle over the picture (PLAN3 EL)
    this.titleEl = document.createElement('div');
    this.titleEl.id = 'cineTitle';
    this.titleEl.hidden = true;
    this.subEl = document.createElement('div');
    this.subEl.id = 'cineSubtitle';
    this.subEl.hidden = true;
    document.body.append(this.titleEl, this.subEl);
    this.shotSerial = 0;
    this.shotT = 0;
    this.dolly = {};
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.active) return;
        // (in a movie no other key does anything: the mode keys, the tools)
        if (e.code !== 'Escape') {
          if ((this.kind === 'movie' || this.kind === 'script') && !/^F\d/.test(e.code)) e.stopImmediatePropagation();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        // (a movie that cannot be skipped: a story's movie node with skip: false, story/runner.js)
        if (this.locked) return;
        this.skipped = true;
        this.stop();
      },
      true,
    );
  }

  get post() {
    return (this._post ??= new CinePost(this.view.renderer));
  }

  /** A new shot (a cut): the motion blur starts again, the shot's clock, its dolly zoom and its held frame. */
  newShot() {
    this.post.cut();
    this.shotSerial++;
    this.shotT = 0;
    this.dolly = {};
    this.prevCamPos = null;
  }

  /** The view's own depth of this frame (its ambient occlusion's, render/post.js), saving the post a depth pre-pass; or null. */
  sceneDepth() {
    const P = this.view.post;
    return this.view.preset?.post && P?.ao?.enabled ? P.ao.depthTexture ?? null : null;
  }

  /** The quality tier's row for the looks (render/quality.js TIER_SECTIONS.filmLooks). */
  tier() {
    return (this.view.preset ?? presetOf(this.view.quality?.level ?? 1)).filmLooks ?? FILM_LOOK_TIERS.high;
  }

  /** The look's title card and subtitle (P.title, P.subtitle), or none. */
  showTitles(P) {
    const set = (e, text) => {
      const t = typeof text === 'string' ? text : '';
      if (e.textContent !== t) e.textContent = t;
      e.hidden = !t;
    };
    set(this.titleEl, P?.title);
    set(this.subEl, P?.subtitle);
  }

  /**
   * The lights a lens flare comes from, through the view's camera now: the sun and the light rig's
   * lit lights (render/lightRig.js), brightest first (cinema/filmStyles.js flareLights).
   */
  flareSources(n) {
    const v = this.view;
    const cp = v.camera.position;
    let sun = null;
    if (v.sun && v.sun.visible !== false && v.sun.intensity > 0) {
      const d = new THREE.Vector3().subVectors(v.sun.getWorldPosition(new THREE.Vector3()), v.sun.target.getWorldPosition(new THREE.Vector3())).normalize();
      const c = v.sun.color;
      sun = { dir: [d.x, d.y, d.z], rgb: [c.r, c.g, c.b], intensity: v.sun.intensity };
    }
    const lights = [];
    const rig = v.lightRig;
    for (const S of [rig?.point ?? [], rig?.spot ?? []])
      for (const s of S) {
        const l = s.l;
        if (!s.src || !l?.visible || !(l.intensity > 0)) continue;
        const p = l.getWorldPosition(new THREE.Vector3());
        lights.push({ pos: [p.x, p.y, p.z], rgb: [l.color.r, l.color.g, l.color.b], intensity: l.intensity, distance: p.distanceTo(cp) });
      }
    return flareLights(sun, lights, n);
  }

  /** A three.js camera for another world camera's picture (the split screen, the picture in picture). */
  insetCamera(name, cur, t, dt) {
    const all = this.cameras();
    const other = (name ? all.find((c) => c.name === name) : null) ?? all.find((c) => c.name !== cur?.name);
    if (!other) return null;
    const v = this.view;
    const R = resolveTargets(other, targetsOf(this.ctx.scene, this.ctx.sim?.world));
    const F = cameraFrame(other, t, { subject: R.follow, look: R.look, carrier: R.carrier, canvasAspect: v.camera.aspect, dt, motion: false });
    const c = (this._insetCam ??= new THREE.PerspectiveCamera());
    c.near = v.camera.near;
    c.far = v.camera.far;
    c.aspect = v.camera.aspect;
    c.fov = F.lv.fov;
    c.position.copy(v.root.localToWorld(new THREE.Vector3(...F.E.pos)));
    c.up.set(0, 1, 0);
    c.lookAt(v.root.localToWorld(new THREE.Vector3(...F.E.target)));
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return c;
  }

  /**
   * Play's view option (the game menu's Graphics: a look, lens flare, motion blur, depth of field;
   * ui/settings.js): the view's own camera through the look, drawn after the frame (render/view.js).
   * o: { look (a name, cinema/filmLook.js), flare, motionBlur, dof }.
   */
  renderPlay(o) {
    const v = this.view;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(1e-3, now - (this.playT ?? now - 1 / 60)));
    this.playT = now;
    this.playClock = (this.playClock ?? 0) + dt;
    const P = { ...cameraParams({}), grade: 'Neutral', grain: 0, vignette: 0, chromatic: 0, bloom: 0, streaks: 0, distortion: 0, letterbox: 'none', lens: 'Custom', dof: !!o.dof, fstop: 4, shutter: o.motionBlur ? 180 : 0, fps: 1 / dt, flare: o.flare ? 0.6 : 0, ...(lookOf(o.look) ?? {}) };
    const c3 = v.camera;
    const size = v.renderer.getDrawingBufferSize(this._size ?? (this._size = new THREE.Vector2()));
    const sensor = SENSORS[P.sensor] ?? SENSORS['Super 35'];
    const focal = sensor.w / 2 / Math.tan(Math.atan(Math.tan((c3.fov * DEG) / 2) * c3.aspect));
    const frame = FRAMES[P.letterbox] ?? 0;
    const lv = lensView({ focal, sensor, frame, canvasAspect: c3.aspect });
    // (the camera's speed for the drawn styles' speed lines)
    const move = this.moveOf(c3.position, dt);
    const tier = this.tier();
    const { settings } = lookSettings(P, { focal, fstop: P.fstop, focus: -1 }, lv, { widthPx: size.x, dt, clock: this.playClock, motion: !!o.motionBlur, tier, move });
    if (settings.flare.amount > 0) settings.flare.lights = this.flareSources(tier.flare);
    if (!o.motionBlur) settings.velocity = null;
    settings.sceneDepth = () => this.sceneDepth();
    this.post.render(v.scene, c3, settings);
  }

  /** The view camera's speed (m/s) and the point on the screen it heads for (the speed lines' centre). */
  moveOf(pos, dt) {
    const prev = this.prevCamPos;
    this.prevCamPos = pos.clone();
    if (!prev || !(dt > 0)) return { speed: 0, foe: [0.5, 0.5] };
    const vel = pos.clone().sub(prev).divideScalar(dt);
    const speed = vel.length();
    if (speed < 0.5) return { speed, foe: [0.5, 0.5] };
    const p = pos.clone().add(vel.normalize().multiplyScalar(10)).project(this.view.camera);
    const foe = p.z < 1 ? [Math.min(1, Math.max(0, p.x * 0.5 + 0.5)), Math.min(1, Math.max(0, p.y * 0.5 + 0.5))] : [0.5, 0.5];
    return { speed, foe };
  }

  cameras() {
    return camerasOf(this.ctx.scene, this.ctx.sim?.world);
  }
  cameraNamed(name) {
    const all = this.cameras();
    return all.find((c) => c.name === name) ?? null;
  }

  /** Begin being the view's camera (keeps what the view had, to give it back). */
  begin(kind, name) {
    const v = this.view;
    if (!this.active) {
      this.saved = { pos: v.camera.position.clone(), quat: v.camera.quaternion.clone(), up: v.camera.up.clone(), fov: v.camera.fov, controls: v.controls.enabled, hidden: new Map() };
    }
    this.active = true;
    this.kind = kind;
    this.name = name;
    this.skipped = false; // (Esc: stopped before its end)
    this.smoothPos = this.smoothLook = null;
    this.shotIndex = -1;
    this.started = performance.now();
    v.controls.enabled = false;
    this.newShot();
  }

  /** Look through a camera (by name) at time t of its move. */
  look(name, t = 0) {
    this.begin('look', name);
    this.t = t;
  }
  setTime(t) {
    this.t = t;
  }
  /** Play a camera's move (from t), round and round. */
  preview(name, t = 0) {
    this.begin('preview', name);
    this.t = t;
  }
  /**
   * Edit world: a sequence of the movie (cinema/timeline.js) at movie time t, through the camera
   * on then (the timeline's playhead); play: run it from there (the world stands still), round
   * and round.
   */
  lookSequence(seq, t = 0, play = false) {
    if (!(this.active && this.kind === 'sequence')) this.begin('sequence');
    this.seq = seq;
    this.t = t;
    this.playing = play;
    this.previewScript(t);
  }
  /**
   * Edit world: the sequence's script track at the playhead (cinema/scriptPlayer.js, a preview):
   * the agents it names where they are at movie time t, the world still; put back when the
   * sequence is left (stop) or its script changes.
   */
  previewScript(t) {
    const seq = this.seq;
    const P = this.scriptPreview;
    if (P && (P.data !== seq?.script || P.getSim() !== P.sim0)) {
      P.release();
      this.scriptPreview = null;
    }
    if (!seq?.script?.beats?.length || !this.ctx.sim) return;
    if (!this.scriptPreview) {
      const sim = this.ctx.sim;
      this.scriptPreview = new ScriptPlayer({ script: seq.script, getSim: () => this.ctx.sim, preview: true });
      this.scriptPreview.sim0 = sim;
    }
    this.scriptPreview.seek(t);
  }

  /**
   * Play a sequence of the movie of where you are (by name or number; none: the one set to play;
   * an old shot list is played as its timeline); record: to a video file too.
   */
  async playMovie({ record = false, sequence = undefined } = {}) {
    const C = this.ctx;
    const movie = migrateMovie(C.place()?.movie);
    const seq = sequenceOf(movie, sequence);
    if (!seq?.clips?.length) {
      fail('The movie has no clips yet: put cameras on the timeline in the 🎬 Movie panel.');
      return;
    }
    if (this.active) this.stop();
    if (C.walk?.active) C.walk.exit();
    this.prevMode = C.editor.mode;
    if (C.editor.mode !== 'play') await C.editor.setMode('play'); // (from Edit world: the scene from its start)
    else if (seq.restart !== false) C.restart();
    C.state.running = true;
    this.prevTimeScale = C.state.timeScale;
    C.state.timeScale = seq.simSpeed ?? 1;
    this.seq = seq;
    this.simT0 = null;
    // (its script track: the beats' cues played on the place's world as the clips run, cinema/scriptPlayer.js)
    this.scriptPlayer = seq.script?.beats?.length ? new ScriptPlayer({ script: seq.script, getSim: () => C.sim, say: (t) => this.say(t), line: (L) => (L?.text ? this.say(`${L.name ?? L.who ?? ''}: ${L.text}`, true) : (this.bar.hidden = true)), caption: (t) => (t ? this.say(t, true) : (this.bar.hidden = true)), weather: C.weather ?? null }) : null;
    this.begin('movie');
    this.t = 0;
    document.body.classList.add('cinema');
    if (record) this.startRecording();
    this.say(`🎬 ${C.scene.name ?? 'Movie'} · ${seq.name} · ${Math.round(sequenceDuration(seq))} s · Esc stops`);
  }

  /**
   * Play a scripted film (cinema/filmPlayer.js): its frame(dt) gives the camera each frame
   * ({ pos, target, params (library/models/camera.json), black 0..1, cut }; null: it is over). The world runs
   * as it is (Play); Esc stops it (onStop('script')).
   */
  playScript(script) {
    if (this.active) this.stop();
    this.script = script;
    this.begin('script');
    this.t = 0;
    document.body.classList.add('cinema');
  }

  /** The castle's drawbridge raised (up) or let down, from a script or the console (sim/castleCourt.js). */
  drawbridge(up = true) {
    const w = this.ctx.sim?.world;
    return w ? setDrawbridge(w, up, 'director') : null;
  }

  say(text, keep = false) {
    this.bar.textContent = text;
    this.bar.hidden = false;
    this.bar.classList.toggle('keep', keep);
    clearTimeout(this.barTimer);
    if (!keep) this.barTimer = setTimeout(() => (this.bar.hidden = true), 3000);
  }

  stop() {
    if (!this.active) return;
    const C = this.ctx, v = this.view;
    const kind = this.kind;
    this.active = false;
    this.kind = null;
    this.locked = false;
    this.bar.hidden = true;
    const s = this.saved;
    if (s) {
      v.camera.position.copy(s.pos);
      v.camera.quaternion.copy(s.quat);
      v.camera.up.copy(s.up);
      v.camera.fov = s.fov;
      v.camera.updateProjectionMatrix();
      v.controls.enabled = s.controls;
      for (const [o, vis] of s.hidden) o.visible = vis;
    }
    this.saved = null;
    this.restoreThermal();
    this.showTitles(null);
    if (kind === 'script') {
      document.body.classList.remove('cinema');
      this.script = null;
    }
    // (Edit world's preview of the script: its cast put back where they stood)
    this.scriptPreview?.release();
    this.scriptPreview = null;
    if (kind === 'movie') {
      this.scriptPlayer?.finish();
      this.scriptPlayer = null;
      document.body.classList.remove('cinema');
      C.state.timeScale = this.prevTimeScale ?? C.state.timeScale;
      this.stopRecording();
      if (this.prevMode === 'edit') C.editor.setMode('edit');
    }
    this.onStop?.(kind);
  }

  /* ---------------- recording ---------------- */
  startRecording() {
    const canvas = this.view.renderer.domElement;
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      fail('This browser cannot record the canvas (no MediaRecorder): the movie plays without recording.');
      return;
    }
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t));
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 16e6 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    const name = (this.ctx.scene?.name ?? 'movie').replace(/[^\w\- ]+/g, '').trim() || 'movie';
    rec.onstop = () => {
      const type = rec.mimeType || 'video/webm';
      const blob = new Blob(chunks, { type });
      // (on a shared page through its downloads capability, the viewer asked; else a download link: ui/saveFile.js)
      saveFile(blob, `${name}.${type.includes('mp4') ? 'mp4' : 'webm'}`)
        .then((r) => this.onSaved?.(r))
        .catch((e) => fail(`The film could not be saved: ${e.message}`));
    };
    rec.start(500);
    this.recorder = rec;
  }
  stopRecording() {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.recorder = null;
  }

  /* ---------------- each frame ---------------- */
  /** Before the view draws: which camera, at what time; the view's camera put there. */
  update(dt) {
    if (!this.active) return;
    this.clock += dt;
    // the editor's handles, the labels, the places' boxes: not in the picture
    for (const o of this.hideList()) {
      if (!o) continue;
      if (!this.saved.hidden.has(o)) this.saved.hidden.set(o, o.visible);
      o.visible = false;
    }
    let cam = null, t = this.t, blend = { dissolve: 0, black: 0 }, clipLook = null;
    if (this.kind === 'script') {
      const S = this.script?.frame(dt);
      if (!S?.pos) {
        this.frameSettings = { black: 1 };
        return;
      }
      if (S.cut) {
        this.smoothPos = this.smoothLook = null;
        this.newShot();
      }
      // (the script's camera: where it stands and what it looks at, its lens and look)
      const sc = { node: {}, index: 0, name: S.shot ?? 'script', params: S.params, keys: [], base: { origin: S.pos, yaw: 0, pitch: 0, roll: 0 }, follow: '', lookAt: '', lookOffset: null, aimPoint: S.target, aimDist: 10, path: null };
      this.apply(sc, 0, dt, { dissolve: 0, black: S.black ?? 0 });
      return;
    }
    if (this.kind === 'movie' || this.kind === 'sequence') {
      const seq = this.seq;
      if (this.kind === 'movie') {
        // the sequence's clock: the movie's own seconds, or the simulation's (as far as it got)
        const wt = this.ctx.sim?.world?.time;
        const t0 = this.t;
        if (seq.clock === 'sim' && Number.isFinite(wt)) {
          if (this.simT0 == null || wt < this.simT0) this.simT0 = wt;
          this.t = clockToMovie(seq, wt - this.simT0);
        } else this.t += dt;
        if (this.scriptPlayer && this.t > t0) this.scriptPlayer.update(this.t - t0);
      } else if (this.playing) {
        this.t += dt;
        if (this.t > sequenceDuration(seq) + 0.5) this.t = 0;
        this.onSeqTime?.(this.t);
        this.previewScript(this.t);
      }
      const s = clipAt(seq, this.t);
      if (s.done && this.kind === 'movie') {
        // (stopped after this frame, not while the view draws: going back to Edit rebuilds the world)
        if (!this.ending) this.ending = setTimeout(() => ((this.ending = null), this.stop()), 0);
        this.frameSettings = { black: 1 };
        return;
      }
      if (s.index !== this.shotIndex) {
        if (s.index > 0 && MIXING.has(s.clip.transition) && s.dissolve > 0) this.post.freeze();
        this.shotIndex = s.index;
        this.smoothPos = this.smoothLook = null;
        this.newShot();
      }
      if (this.recorder) this.bar.textContent = `● REC  ${s.index + 1}/${seq.clips.length} ${s.clip?.camera ?? '—'} · ${this.t.toFixed(1)} s · Esc stops`;
      if (this.recorder) (this.bar.hidden = false), this.bar.classList.add('keep');
      if (!s.clip) {
        // (a gap between clips, before the first, after the last: black)
        this.frameSettings = { black: 1 };
        return;
      }
      cam = this.cameraNamed(s.clip.camera);
      // (the sequence's look and the clip's over the camera's own: filmLook.js; the styles and techniques: filmStyles.js)
      const L = lookOf(seq.look, s.clip.look);
      clipLook = L;
      // slow motion and speed ramps: the world's time scale through the clip (in Play)
      if (this.kind === 'movie') this.ctx.state.timeScale = (seq.simSpeed ?? 1) * speedAt(L?.worldSpeed, (this.t - s.start) / Math.max(1e-3, s.end - s.start));
      t = s.local;
      blend = { ...s, mix: s.clip.transition, shot: s.index };
    } else {
      cam = this.cameraNamed(this.name);
      if (this.kind === 'preview') {
        this.t += dt;
        const d = cam ? moveDuration(cam) || 8 : 8;
        if (this.t > d + 0.5) {
          this.t = 0;
          this.smoothPos = this.smoothLook = null;
          this.newShot();
        }
        t = this.t;
        this.onTime?.(this.t);
      }
    }
    this.frameSettings = null;
    cam = this.cutAway(cam);
    // (the look over whichever camera's picture it is: a cut-away's too)
    if (cam && clipLook) cam = { ...cam, params: { ...cam.params, ...clipLook } };
    if (!cam) {
      // (a clip of a camera that is not here: black)
      this.frameSettings = { black: 1 };
      return;
    }
    this.apply(cam, t, dt, blend);
  }

  /**
   * A tracking camera with cut-aways (its params.cutAways: cinema/aim.js pickCutAway): while its
   * subject passes one of them, that one's picture (a cut there and back).
   */
  cutAway(cam) {
    const names = cutAwayNames(cam?.params);
    if (!names.length) return cam;
    const R = resolveTargets(cam, targetsOf(this.ctx.scene, this.ctx.sim?.world));
    const s = targetPoint(R.follow);
    const at = {};
    for (const n of names) {
      const c = this.cameraNamed(n);
      if (c) at[n] = c.base.origin;
    }
    const pick = pickCutAway(names, at, s, cam.params.cutRadius ?? 15, this.cutName);
    if (pick !== (this.cutName ?? null)) {
      this.cutName = pick;
      this.smoothPos = this.smoothLook = null;
      this.newShot();
    }
    return pick ? this.cameraNamed(pick) ?? cam : cam;
  }

  apply(cam, t, dt, blend) {
    const v = this.view;
    const P = cam.params;
    // what it sees into people with (render/anatomyVision.js): x-ray, echo, or as they are
    const want = P.vision === 'xray' || P.vision === 'echo' ? P.vision : 'off';
    if (v?.setVision && v.vision?.mode !== want) v.setVision(want);
    // what it follows and what it looks at (cinema/aim.js), the look eased in (its smoothing)
    const R = resolveTargets(cam, targetsOf(this.ctx.scene, this.ctx.sim?.world));
    let look = R.look;
    if (look && P.look === 'subject') look = this.smoothLook = smoothTowards(this.smoothLook, look, dt, P.lookLag);
    const size = v.renderer.getDrawingBufferSize(this._size ?? (this._size = new THREE.Vector2()));
    this.shotT += dt;
    const tier = this.tier();
    const move = this.moveOf(v.camera.position, dt);
    const F = cameraFrame(cam, t, { subject: R.follow, look, carrier: R.carrier, canvasAspect: v.camera.aspect, widthPx: size.x, dt, clock: this.clock, motion: this.kind !== 'look', shotT: blend.start != null ? this.t - blend.start : this.shotT, dolly: this.dolly, tier, move });
    let pos = F.E.pos;
    let target = F.E.target;
    if (F.E.smooth) {
      pos = this.smoothPos = smoothTowards(this.smoothPos, pos, dt, P.lag);
      // (framed from where it is, not where it is going)
      const [fx, fy] = framingOf(P);
      if (F.E.lookPoint) target = fx || fy ? frameTarget(pos, F.E.lookPoint, fx, fy, F.lv.hFov, F.lv.frameAspect) : F.E.lookPoint;
    }
    const sh = shake(this.clock, F.shake, 1, cam.index);
    const c3 = v.camera;
    const wp = v.root.localToWorld(this._v.set(pos[0] + sh.pos[0], pos[1] + sh.pos[1], pos[2] + sh.pos[2]));
    const wt = v.root.localToWorld(this._w.set(...target));
    c3.position.copy(wp);
    c3.up.set(0, 1, 0);
    c3.lookAt(wt);
    c3.rotateY(sh.yaw);
    c3.rotateX(sh.pitch);
    c3.rotateZ(-F.E.roll * DEG + sh.roll);
    if (Math.abs(c3.fov - F.lv.fov) > 1e-4) {
      c3.fov = F.lv.fov;
      c3.updateProjectionMatrix();
    }
    c3.updateMatrixWorld();
    // the thermal grade: the voxels coloured by their heat, as Play's thermal camera (no smoke)
    if (F.thermal) this.setThermal();
    else this.restoreThermal();
    this.frameSettings = { ...F.settings, dissolve: blend.dissolve ?? 0, black: blend.black ?? 0, mix: blend.mix ?? 'dissolve', sceneDepth: () => this.sceneDepth() };
    // the film looks' techniques (PLAN3 EL): the lens flare's lights, a freeze frame, another camera beside it or inset, titles
    const S = this.frameSettings;
    if (S.flare.amount > 0) S.flare.lights = this.flareSources(tier.flare);
    S.hold = P.freeze ? `${this.shotSerial}` : null;
    const inset = typeof P.pip === 'string' ? 'pip' : typeof P.split === 'string' ? 'split' : null;
    S.inset = inset && tier.inset > 0 ? { mode: inset, camera: this.insetCamera(inset === 'pip' ? P.pip : P.split, cam, t, dt) } : null;
    this.showTitles(P);
    this.lastFrame = F;
  }

  setThermal() {
    const v = this.view;
    if (this.thermalSaved) return;
    this.thermalSaved = { mode: v.voxels.mode, smoke: v.smoke.enabled };
    v.voxels.mode = 'thermal';
    v.smoke.enabled = false;
  }
  restoreThermal() {
    const s = this.thermalSaved;
    if (!s) return;
    this.view.voxels.mode = s.mode;
    this.view.smoke.enabled = s.smoke;
    this.thermalSaved = null;
  }

  /** After the view drew the frame: the camera's look over it. */
  afterRender() {
    if (!this.active || !this.frameSettings) return;
    const s = this.frameSettings;
    if (s.black === 1 && !s.final) {
      const r = this.view.renderer;
      const old = r.getClearColor(new THREE.Color());
      const alpha = r.getClearAlpha();
      r.setRenderTarget(null);
      r.setClearColor(0x000000, 1);
      r.clear();
      r.setClearColor(old, alpha);
      return;
    }
    this.post.render(this.view.scene, this.view.camera, s);
  }
}
