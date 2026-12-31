import * as THREE from 'three';
import { BW, createBodyWeather, tickDue, stepBodyWeather, sampleEnv, activityOf, createCreatureWeather, stepCreatureWeather } from '../sim/bodyWeather.js';
import { applyBodyWeather, windOnFigure } from '../operator/bodyWeatherFig.js';
import { setCreatureWeather } from './furShade.js';
import { BodyDrips } from './bodyDrips.js';
import { drainTears } from '../operator/faceTears.js';
import { airAt } from '../sim/airAt.js';
import { TraceFx } from './traceFx.js';
import { CoatTraceFx } from './coatTraceFx.js';
import { weatherWind, gustAt } from '../sim/wind.js';
import { coveringOf } from '../sim/coatShed.js';
import { SPECIES } from '../files/creatures.js';
import { reliefOn } from '../operator/sculptLayers.js';
import { RELIEF_RULES } from './skinRelief.js';
import { hitMarksOn } from '../operator/hitMarksFig.js';
import { faceMarksOn } from '../operator/faceMarksFig.js';
import { faceMarksOf } from '../sim/faceMarks.js';
import { simBandages } from '../sim/bandages.js';

/**
 * The weather on the people and animals of a scene, each frame (the sculpting tool's phase 5; the
 * model sim/bodyWeather.js):
 *  - each man's (w.enemies: soldiers, a city's people, a voyage's crew) and each dog's and animal's
 *    weather stepped **a few times a second** (BW.rate), each at its own phase (staggered: a
 *    hundred men are some seven steps a frame), the world sampled only then (the sky over him along
 *    the drops' slant, the air's wind and warmth at him, the water at his feet, the ground's dirt,
 *    splashes from waves and passing cars);
 *  - put on his figure when it has stepped (operator/bodyWeatherFig.js: his skin masks, which his
 *    hair and clothes read; 80 floats) and, each frame, his wind and his lean into it;
 *  - **near the camera only** (BW.drawNear): drops falling off him when he is soaked or just out of
 *    the water, a dog's shake-off (its spray and its body shaking); further off the masks' colours
 *    alone. His breath's rate (his effort) for the view's breath in the cold (render/breath.js).
 *  - the shared coats (apes, hoofed beasts: render/furShade.js setCreatureWeather) by the animals'
 *    weather on average.
 *  - **the trace maps** (render/traceFx.js, FEAT-197): the nearest men's wet, mud, stains and sand where
 *    they touched (fed by the weather sampled here and what is thrown at them: e.splats), freed into
 *    their masks when they go; the nearest dogs', animals' and birds' coats theirs (render/coatTraceFx.js:
 *    their fur's and feathers' own maps, freed into their one value).
 *  - **a hit's marks** (FEAT-273: sim/hitMarks.js, operator/hitMarksFig.js): his wounds, the blood where he was struck and the
 *    holes in his clothes, on the figure of one who has them.
 * `stats`: the last frame's steps, figures updated, drops, and its cost (ms).
 */
export class BodyWeatherFx {
  constructor(parent) {
    this.parent = parent;
    this.drips = new BodyDrips(parent);
    this.t = 0;
    this.k = 0;
    this.stats = { steps: 0, applied: 0, near: 0, drops: 0, ms: 0, traces: null };
    this.traces = new TraceFx();
    this.traceList = [];
    this.coats = new CoatTraceFx();
    this.coatList = [];
  }

  setWorld() {
    this.drips.clear();
    this.traces.clear();
    this.coats.clear();
  }

  /**
   * dt s; sim (its weather); o: { world, cam [x, y, z] (the root's frame), enemies (render/enemies.js:
   * its figure pool), dogs, animals, apes, monkeys (their renderers' figures), scale (points' pixel scale), light }.
   */
  update(dt, sim, o = {}) {
    const t0 = performance.now();
    const w = o.world;
    const S = this.stats;
    S.steps = S.applied = S.near = 0;
    if (!w || !(dt >= 0)) return S;
    this.t += dt;
    const weather = sim?.weather ?? {};
    let ctx = null;
    const ctxOf = () => (ctx ??= { blood: freshBlood(w), impacts: recentImpacts(w), cars: w.cars ?? null, indoor: !!w.indoor || !!w.vacuum });
    const cam = o.cam;
    const near = (p) => !cam || (p[0] - cam[0]) ** 2 + (p[1] - cam[1]) ** 2 + (p[2] - cam[2]) ** 2 < BW.drawNear * BW.drawNear;
    // the men
    const TL = this.traceList;
    TL.length = 0;
    for (const e of w.enemies ?? []) {
      if (e.devoured || !e.p) continue;
      const st = (e.bw ??= createBodyWeather((this.k++ * 0.618034) % 1));
      const f = o.enemies?.pool?.of?.(e);
      // (who has no figure (the far crowd's stand-ins) only once a second: kept going, nothing drawn of it)
      const t = tickDue(st, dt, f ? BW.rate : BW.farRate);
      if (t) {
        const env = sampleEnv(w, weather, e.p, ctxOf());
        const act = activityOf(e, st, t);
        stepBodyWeather(st, env, act, t);
        st.env = env;
        st.act = act;
        S.steps++;
      }
      if (!f) {
        if (e.splats?.length) e.splats.length = 0;
        continue;
      }
      if (cam) TL.push({ fig: f, st, d: Math.hypot(e.p[0] - cam[0], e.p[1] + 1.2 - cam[1], e.p[2] - cam[2]), env: st.env, act: st.act, splats: e.splats, ground: e.p[1], always: !!e.closeUp });
      if (applyBodyWeather(f, st)) S.applied++;
      // (FEAT-273: where he was hit, his wounds, the blood and the holes in his clothes: operator/hitMarksFig.js; nothing for one never hit)
      if (e.hitMarks || f.hitMarksOf) hitMarksOn(f, e, w.time ?? 0, st);
      // (FEAT-476: close combat's marks on his face, the blood of a nosebleed or a split lip on his trace map, the near
      // figures' only: operator/faceMarksFig.js; nothing for one never hit)
      if (e.faceMarks || e.looks?.faceMarks || f.faceBloodOn) faceMarksOn(f, faceMarksOf(e, w.time ?? 0), w.time ?? 0);
      // (FEAT-435: the wounds a medic or he himself bandaged (sim/physiology.js) drawn bandaged over them: operator/bandages.js)
      if (e.woundList || f.simBandages) bandagedOn(f, e);
      // (FEAT-379 stage 2: his effort and heat from his work and the weather, his veins filled through his skin: render/skinRelief.js)
      if (t) reliefLive(f, st);
      // (WP-HAIRWIND: the weather's gusts on his wind each frame, as on the scenes' flags and flames: sim/wind.js gustAt;
      // not on the air's grid's own wind, which has its own; human.html the same through sim/wind.js figureWind)
      windOnFigure(f, st, dt, this.t, st.env && !st.env.fromAir && !st.env.indoor ? gustAt(weather, w.time ?? this.t, e.p[0], e.p[2]) : 1);
      // (FEAT-347: the tears that fell off his chin or jaw, operator/faceTears.js)
      if (f.tearOut?.length) drainTears(f, this.drips, this.parent, e.p[1]);
      if (st.drip > 0.05 && f.group?.visible !== false && near(e.p)) {
        S.near++;
        this.dripsOff(f, st, e.p, dt);
      }
    }
    // dogs and animals: one value each, the shake-off; close up their coats' own maps
    let aw = 0, as = 0, an = 0;
    const CL = this.coatList;
    CL.length = 0;
    const creatures = (list, figs, height) => {
      for (const a of list ?? []) {
        if (!a.p || a.dead) continue;
        const st = (a.bw ??= createCreatureWeather((this.k++ * 0.618034) % 1));
        // (its covering: how fast it sheds its wet, mud and stains, WP-FEATHERMUD: a bird's feathers faster than fur)
        st.covering ??= coveringOf(a.species ? SPECIES[a.species] : null, a.species);
        const t = tickDue(st, dt);
        if (t) {
          let speed = 0;
          if (st.lastP) speed = Math.hypot(a.p[0] - st.lastP[0], a.p[2] - st.lastP[2]) / t;
          st.lastP = [a.p[0], a.p[1], a.p[2]];
          const wasShake = st.shake;
          st.env = sampleEnv(w, weather, a.p, ctxOf());
          st.speed = speed > 20 ? 0 : speed;
          stepCreatureWeather(st, st.env, { speed: st.speed, height: height(a), swim: !!a.swimming }, t);
          a.wx = st.wx;
          S.steps++;
          // (the shake starts: its spray)
          if (st.shake > 0 && !(wasShake > 0) && near(a.p)) this.drips.shake([a.p[0], a.p[1] + height(a) * 0.8, a.p[2]], height(a) * 0.6, 26, a.p[1]);
        }
        aw += st.wet;
        as += st.snow;
        an++;
        const F = figs?.get?.(a);
        if (!F) {
          if (a.splats?.length) a.splats.length = 0;
          continue;
        }
        if (cam && !F.world) CL.push({ a, F, st, d: Math.hypot(a.p[0] - cam[0], a.p[1] + height(a) * 0.6 - cam[1], a.p[2] - cam[2]), env: st.env, height: height(a), speed: st.speed ?? 0, always: !!a.closeUp });
        const W = (F.windLocal ??= new THREE.Vector4());
        W.set(...(sampleWind(w, weather, a.p, ctxOf())), 0);
        // the shake: its body twisting fast about its length, dying away
        if (st.shake > 0 && F.root && !F.world && F.root.visible) {
          const k = st.shake / BW.shakeS;
          F.root.rotation.z += Math.sin(this.t * 48) * 0.32 * k;
          if (near(a.p) && Math.random() < dt * 30) this.drips.shake([a.p[0], a.p[1] + height(a) * 0.8, a.p[2]], height(a) * 0.5, 2, a.p[1]);
        } else if (st.drip > 0.3 && near(a.p) && Math.random() < st.drip * dt) this.drips.spawn([a.p[0] + (Math.random() - 0.5) * 0.4, a.p[1] + height(a) * 0.6, a.p[2] + (Math.random() - 0.5) * 0.4], [0, -0.2, 0], a.p[1], 0.01, 1);
      }
    };
    creatures(w.dogs, o.dogs?.figs, (d) => 0.55 * (d.size ?? 1));
    creatures(w.animals, o.animals?.figs, (a) => 0.7 * (a.size ?? 1));
    // (the apes and monkeys: their one value, close up their coats' own maps, FEAT-243)
    creatures(w.apes, o.apes?.figs, (a) => 0.9 * (a.size ?? 1));
    creatures(w.monkeys, o.monkeys?.figs, (a) => 0.35 * (a.size ?? 1));
    if (an) setCreatureWeather(aw / an, as / an);
    S.traces = this.traces.update(dt, TL, { drips: this.drips, parent: this.parent });
    S.coats = this.coats.update(dt, CL, { drips: this.drips, parent: this.parent });
    this.drips.light = o.light ?? 1;
    this.drips.update(dt, o.scale ?? 800);
    S.drops = this.drips.n;
    S.ms = performance.now() - t0;
    return S;
  }

  /** Drops off a wet man (dripsFrom). */
  dripsOff(f, st, p, dt) {
    dripsFrom(this.drips, this.parent, f, st, p, dt);
  }

  dispose() {
    this.traces.clear();
    this.coats.clear();
    this.drips.dispose();
  }
}
const _v = new THREE.Vector3();

/** His effort (his exertion now) and heat (his body's warmth) on his figure's relief (operator/sculptLayers.js reliefOn), when either moved by a step (src/files/rules/skinRelief.json liveStep). */
const RELIEF_STEP = RELIEF_RULES.liveStep;
function reliefLive(f, st) {
  const effort = Math.round((st.act?.exert ?? 0) / RELIEF_STEP) * RELIEF_STEP, heat = Math.round((st.heat ?? 0) / RELIEF_STEP) * RELIEF_STEP;
  const L = f.reliefLive;
  if ((L?.effort ?? 0) === effort && (L?.heat ?? 0) === heat) return;
  reliefOn(f, { effort, heat });
}

/**
 * Drops off a wet man (st.drip a second): from where the running water leaves him (sim/bodyWet.js st.dripAt, FEAT-379 stage 2:
 * his chin, elbows and fingertips, each by its rate), else from his hands, chin, forearms and chest (his figure's bones), falling
 * to his feet (p). drips: a BodyDrips; parent: the frame they are drawn in.
 */
export function dripsFrom(drips, parent, f, st, p, dt) {
  st.dripAcc = (st.dripAcc ?? 0) + st.drip * dt;
  if (st.dripAcc < 1) return;
  const B = f.bones;
  const from = B ? [B.handL, B.handR, B.head, B.foreArmL, B.foreArmR, B.chest].filter(Boolean) : [];
  const A = B ? st.dripAt : null;
  let sum = 0;
  if (A) for (const k in A) sum += A[k];
  while (st.dripAcc >= 1) {
    st.dripAcc -= 1;
    if (sum > 0 && Math.random() * Math.max(st.drip, sum) < sum && dripSite(B, A, sum, parent)) {
      drips.spawn([_v.x + (Math.random() - 0.5) * 0.01, _v.y, _v.z + (Math.random() - 0.5) * 0.01], [0, -0.15, 0], p[1], 0.007 + Math.random() * 0.006, 1.2);
      continue;
    }
    const b = from.length ? from[(Math.random() * from.length) | 0] : null;
    if (b) {
      b.getWorldPosition(_v);
      parent.worldToLocal(_v);
      if (b === B.head) _v.y -= 0.12; // (off his chin)
    } else _v.set(p[0], p[1] + 1.2, p[2]);
    drips.spawn([_v.x + (Math.random() - 0.5) * 0.06, _v.y, _v.z + (Math.random() - 0.5) * 0.06], [0, -0.3, 0], p[1], 0.008 + Math.random() * 0.006, 1.2);
  }
}
const _w = new THREE.Vector3();
/** A drip site picked by its rate (A: st.dripAt; sum their total), its point in _v (the parent's frame); false when its bone is missing. */
function dripSite(B, A, sum, parent) {
  let r = Math.random() * sum, k = null;
  for (const s in A) if ((r -= A[s]) <= 0 && A[s] > 0) {
    k = s;
    break;
  }
  if (!k) return false;
  const side = k.endsWith('L') ? 'L' : 'R';
  if (k === 'chin') {
    if (!B.head) return false;
    B.head.getWorldPosition(_v);
    parent.worldToLocal(_v);
    _v.y -= 0.12;
    return true;
  }
  const fore = B['foreArm' + side], hand = B['hand' + side];
  if (k.startsWith('elbow')) {
    if (!fore) return false;
    fore.getWorldPosition(_v);
  } else {
    // (the fingertips: on past the wrist, along the forearm's line, a hand's length)
    if (!hand || !fore) return false;
    hand.getWorldPosition(_v);
    fore.getWorldPosition(_w);
    _w.subVectors(_v, _w).normalize();
    _v.addScaledVector(_w, 0.17);
  }
  parent.worldToLocal(_v);
  return true;
}

/** The wind at a creature (its fur's spring): the air's at its back, else the weather's; none indoors. */
function sampleWind(w, weather, p, ctx) {
  if (ctx.indoor) return [0, 0, 0];
  if (w.vx && w.anx && w.windNow) {
    const A = airAt(w, [p[0], p[1] + 0.5, p[2]], (ctx._air ??= {}));
    if (A.inside) return [A.vx, 0, A.vz];
  }
  return weatherWind(weather);
}

/** The floor's fresh blood (sim/wounds.js decals: lying, under ten minutes old), gathered once a frame when a step needs it. */
function freshBlood(w) {
  const D = w.decals;
  if (!D?.length) return null;
  const now = w.time ?? 0;
  const out = [];
  for (let i = D.length - 1; i >= 0 && out.length < 200; i--) {
    const d = D[i];
    if (d.kind !== 'blood' || (d.n?.[1] ?? 0) < 0.6) continue;
    if (now - (d.t ?? 0) > 600) break;
    out.push(d);
  }
  return out;
}
/** Waves breaking in the last moment (sim/hullSpray.js w.waveImpacts). */
function recentImpacts(w) {
  const I = w.waveImpacts;
  if (!I?.length) return null;
  const now = w.time ?? 0;
  const out = [];
  for (let i = I.length - 1; i >= 0; i--) {
    if (now - (I[i].time ?? 0) > 0.6) break;
    out.push(I[i]);
  }
  return out;
}

/**
 * (FEAT-435, WP-BANDAGE) The simulation's bandages on his figure: his wounds bandaged (r.ph.bandaged: a medic's or his own
 * treatment, sim/physiology.js) as entries over them (sim/bandages.js simBandages: the kind its segment is drawn as, over its
 * hit mark), worked out again only when how many he has or how many are bandaged changes; drawn by operator/bandages.js.
 */
export function bandagedOn(f, e) {
  const L = e.woundList ?? [];
  let n = 0;
  for (const r of L) if (r?.ph?.bandaged) n++;
  const key = L.length * 1000 + n;
  if (f.simBandagesKey === key && f.simBandagesOf === e) return;
  f.simBandagesKey = key;
  f.simBandagesOf = e;
  f.simBandages = n ? simBandages(L, e.hitMarks) : null;
}
