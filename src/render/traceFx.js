import * as THREE from 'three';
import { traceTiers, TR_REGIONS, chartPoint, regionAt, THROWS } from '../sim/traceMap.js';
import { dryRate } from '../sim/bodyWeather.js';
import { attachTraces, stepTraces, detachTraces, coverageOf } from '../operator/traceFig.js';
import { LIVE } from './quality.js';

/**
 * The trace maps by the level of detail (FEAT-197, PLAN3 GT; the model sim/traceMap.js, on the
 * materials operator/traceFig.js), each frame for the people of a scene (render/bodyWeatherFx.js
 * calls it with its men and their weather):
 *  - **near** (the quality's traceNear, the nearest traceMax: sim/traceMap.js traceTiers): a map of
 *    traceN texels a side per layer, started clean over his masks (the masks still drawn under it:
 *    he comes close with his regions' values), fed by his weather (rain on what faces it, washed
 *    below the water line wading, mud and sand picked up at his feet and shins by the ground he walks
 *    on), what is thrown at him (splats: a scene's replayed throws, the Splat tool, the assistant),
 *    stepped (runs, soaking, spreading, drying by the air's drying rate) and uploaded when changed;
 *    drops off him where it runs off (render/bodyDrips.js);
 *  - **middle** (to traceMid): his masks only; a map freed when he goes leaves its wet and mud on his
 *    masks and its stains as his regions' tint (sim/bodyWeather.js stain);
 *  - **far**: nothing new stepped or drawn.
 * `stats`: maps, texels stepped, uploads, ms.
 */
const REGION_BONE = { head: 'head', neck: 'neck', chest: 'chest', belly: 'spine', back: 'chest', seat: 'hips', upperArmL: 'upperArmL', upperArmR: 'upperArmR', foreArmL: 'foreArmL', foreArmR: 'foreArmR', handL: 'handL', handR: 'handR', thighL: 'thighL', thighR: 'thighR', shinL: 'shinL', shinR: 'shinR', footL: 'footL', footR: 'footR' };
const FEETWARD = ['footL', 'footR', 'shinL', 'shinR'].map((r) => TR_REGIONS.indexOf(r));
const DRY0 = dryRate({ T: 20, RH: 0.6 });
const _v = new THREE.Vector3(), _m = new THREE.Matrix4();

/** The quality's maps now (render/quality.js LIVE). */
export const traceQuality = () => ({ N: LIVE.traceN ?? 64, near: LIVE.traceNear ?? 5, max: LIVE.traceMax ?? 3, mid: LIVE.figDetail ?? 10 });

/** A bind-pose point on a figure into the world (through its region's bone). */
export function bindToWorld(fig, p, region, out = new THREE.Vector3()) {
  const name = REGION_BONE[TR_REGIONS[region]] ?? 'chest';
  const sk = fig.skel;
  const i = sk?.bones?.findIndex((b) => b.name === name) ?? -1;
  out.set(p[0], p[1], p[2]);
  if (i < 0) return out.applyMatrix4(fig.group.matrixWorld);
  _m.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]);
  return out.applyMatrix4(_m);
}

/** (a region's middle texel: its layers there) */
const texelAt = (map, r) => {
  const [x0, y0, w, h] = map.L.tex[r];
  return (y0 + (h >> 1)) * map.N + x0 + (w >> 1);
};

export class TraceFx {
  constructor() {
    this.stats = { maps: 0, near: 0, texels: 0, uploads: 0, ms: 0, freed: 0 };
    this.held = new Set(); // (figures with a map)
  }

  /**
   * list: [{ fig, st (sim/bodyWeather.js state, may be null), d (m to the camera), always (the Rig's
   * figure, a close-up), env (his weather's last sample), act ({ speed }), splats (thrown at him: [{ preset | from/at, fluid, … }]) }];
   * drips: a BodyDrips and the frame they are drawn in (parent).
   */
  update(dt, list, o = {}) {
    const t0 = performance.now();
    const S = this.stats;
    S.near = S.texels = 0;
    const q = o.quality ?? traceQuality();
    const tiers = traceTiers(list.map((x) => x.d), q, list.map((x, i) => (x.always ? i : -1)).filter((i) => i >= 0));
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const x = list[i], fig = x.fig;
      if (!fig) continue;
      if (tiers[i] === 2) {
        seen.add(fig);
        // (the figure pool hands figures on: another man's map is his, not this one's)
        if (fig.traces && fig.traces.owner !== (x.st ?? null)) this.free(fig, fig.traces.owner);
        if (!fig.traces) attachTraces(fig, { N: q.N || 64, coverage: coverageOf(fig) }).owner = x.st ?? null;
        // (what he wears looked at again now and then: a garment put on after his map was made gets its layer)
        else if ((fig.traces.covT = (fig.traces.covT ?? 0) + dt) > 1) {
          fig.traces.covT = 0;
          fig.traces.map.recover(coverageOf(fig));
        }
        this.held.add(fig);
        S.near++;
        this.feed(fig, x, dt);
        const m = stepTraces(fig, dt);
        if (m) {
          S.texels += m.cost.texels;
          m.cost.texels = 0;
          if (m.drips.length && o.drips) this.dripsOff(fig, m, o.drips, o.parent, x.ground ?? 0);
          m.drips.length = 0;
        }
      } else if (x.splats?.length) x.splats.length = 0; // (thrown at someone not near: his masks take it, coarsely)
    }
    // the maps of who is no longer near: freed, their traces left on the masks
    for (const fig of this.held) {
      if (seen.has(fig)) continue;
      this.free(fig, fig.traces?.owner ?? null);
    }
    S.maps = this.held.size;
    S.ms = performance.now() - t0;
    return S;
  }

  /** His weather into his map (rain, wading, mud and sand at his feet) and what was thrown at him. */
  feed(fig, x, dt) {
    const map = fig.traces.map;
    for (const s of x.splats?.splice(0) ?? []) {
      if (s.fresh) map.clear();
      map.throwFluid({ ...(THROWS[s.preset] ?? {}), ...s });
    }
    const env = x.env, st = x.st;
    if (!env) return;
    map.env.dry = Math.max(0.05, Math.min(6, dryRate(env) / DRY0));
    map.env.T = env.T ?? 10;
    map.env.sun = env.sun ?? 0;
    if (env.rain > 0 && !env.indoor) map.rain(env.rain, env.wind ?? [0, 0], dt, env.open ?? 1);
    if (env.snow > 0 && !env.indoor) map.snow(env.snow, env.wind ?? [0, 0], dt, env.open ?? 1);
    // a splash (a wave breaking on him, a car through a puddle): thrown at him from its side, low for a car's
    const sp = env.splash;
    if (sp?.amount > 0.02 && Math.random() < dt * 4) {
      const d = sp.dir ?? [0, 1];
      // (its way in his frame: the bind pose faces +z; his heading turns it)
      const yaw = fig.group?.rotation?.y ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = d[0] * c - d[1] * s, dz = d[0] * s + d[1] * c;
      const y0 = sp.low ? 0.3 : 1.2;
      map.throwFluid({ fluid: sp.mud > 0.4 ? 'puddle' : 'water', amount: Math.min(1, sp.amount * 0.5), spread: 0.5, drops: 14, from: [dx * 1.2, y0, dz * 1.2], at: [0, y0 + (sp.low ? 0.15 : 0), 0] });
    }
    if (st?.inWater > 0) map.wash({ below: st.inWater, k: Math.min(1, dt * 0.6) });
    // (mud picked up: what his masks gained at the feet and shins since, painted from the soles up)
    if (st) {
      const last = (fig.traces.lastMud ??= new Float32Array(TR_REGIONS.length));
      for (const r of FEETWARD) {
        const m = st.m[r * 4 + 1], d = m - last[r];
        last[r] = m;
        if (d > 0.01) {
          const v = Math.random() * 0.4;
          const p = chartPoint(r, Math.random(), v).p;
          map.splat(map.L.mask[map.L.NN + texelAt(map, r)] ? 1 : 0, p, { fluid: 'mud', amount: Math.min(1, d * 6), radius: 0.03 + 0.03 * Math.random() });
        }
      }
      // sand kicked up walking on it: sticks where he is wet or muddy
      const G = env.ground;
      const speed = x.act?.speed ?? 0;
      if (G?.kind === 'sand' && speed > 0.3 && Math.random() < dt * speed * 1.5) {
        const r = FEETWARD[(Math.random() * 4) | 0];
        map.splat(0, chartPoint(r, Math.random(), Math.random() * 0.5).p, { fluid: 'sand', amount: 0.5 * (G.amount ?? 1), radius: 0.04 });
      }
    }
  }

  /** The drips off him (where a run left him: off the chin, the lenses' rims, the hair's ends), as drops. */
  dripsOff(fig, map, drips, parent, floor) {
    for (const d of map.drips) {
      if (d.a < 0.003) continue;
      bindToWorld(fig, d.p, Math.max(0, regionAt(d.p)), _v);
      if (parent) parent.worldToLocal(_v);
      // (its fluid's colour: wine red, blood dark red, mud brown; water clear)
      const col = d.col ? [d.col[0] ** 2.2 * 0.8, d.col[1] ** 2.2 * 0.8, d.col[2] ** 2.2 * 0.8] : null;
      if (drips.spawn([_v.x, _v.y, _v.z], [0, -0.15, 0], floor, 0.007 + Math.min(0.012, d.a * 0.08), 1.4, col ? 0.9 : 0.6, 1, col)) this.stats.drips = (this.stats.drips ?? 0) + 1;
    }
  }

  /** His map freed: its wet and mud kept on his masks (the most of each), its stains as his regions' tint. */
  free(fig, st) {
    const map = detachTraces(fig);
    this.held.delete(fig);
    this.stats.freed++;
    if (!map || !st) return;
    const R = map.regions();
    for (let r = 0; r < TR_REGIONS.length; r++) {
      st.m[r * 4] = Math.max(st.m[r * 4], R.m[r * 4]);
      st.m[r * 4 + 1] = Math.max(st.m[r * 4 + 1], R.m[r * 4 + 1]);
      const a = R.stain[r * 4 + 3];
      if (a > 0 && st.stain) {
        const k = st.stain[r * 4 + 3];
        const w = a / (a + k || 1);
        for (let c = 0; c < 3; c++) st.stain[r * 4 + c] += (R.stain[r * 4 + c] - st.stain[r * 4 + c]) * w;
        st.stain[r * 4 + 3] = Math.max(k, a);
      }
    }
    st.version++;
  }

  /** Every map freed (a new scene). */
  clear() {
    for (const fig of this.held) detachTraces(fig);
    this.held.clear();
  }
}

