import { OVERRIDE } from './customReg.js';
import { clipPose, clipInfo } from '../operator/rig.js';
import { evalKeys } from '../operator/animAdjust.js';
import { CROWD_GAIT } from '../render/crowdFigures.js';

/**
 * The far crowd and the stand-ins (render/crowdFigures.js: one instanced low-poly figure walking in
 * its vertex shader, render/enemies.js standIns, render/frigateCrew.js's far seamen) have no clips
 * to play: their walk is a swing of the legs about the hips and the arms against them, at a stride
 * rate. Where the built-in walk or run is overridden (a copy edited in the Rig and saved:
 * ai/customAnims.js, operator/rig.js plays it for the full figures), they walk as it does: its legs'
 * and arms' swing (the built-in's, with the copy's keys over it) against the built-in's, and its
 * period against the built-in's, as multipliers of their own swing and rate.
 *
 *   gaitOf(id)    → { amp (the legs' swing ×), arms (the arms' ×), rate (the stride rate ×) } | null
 *   crowdGait()   → { walk, run }: each gaitOf or null (not overridden: their own walk)
 */
const N = 32;
const cache = new WeakMap();
const swing = (vals) => (Math.max(...vals) - Math.min(...vals)) / 2;

export function gaitOf(id) {
  const c = OVERRIDE[id];
  if (!c) return null;
  const hit = cache.get(c);
  if (hit) return hit;
  const info = clipInfo(id);
  const baked = c.base === '_rest';
  const leg = { b: [], e: [] }, arm = { b: [], e: [] };
  const v = [0, 0, 0];
  const key = (bone, u) => (c.bones[bone]?.keys.length ? evalKeys(c.bones[bone].keys, u, c.loop, v)[0] : 0);
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const p = clipPose(id, u);
    const tb = p?.thighL?.[0] ?? 0, ab = p?.upperArmL?.[0] ?? 0;
    leg.b.push(tb);
    arm.b.push(ab);
    // (a baked copy's keys are the whole turn; else the turn over the built-in's)
    leg.e.push(baked ? key('thighL', u) : tb + key('thighL', u));
    arm.e.push(baked ? key('upperArmL', u) : ab + key('upperArmL', u));
  }
  const L0 = swing(leg.b), A0 = swing(arm.b);
  const G = {
    amp: L0 > 1e-3 ? Math.max(0, Math.min(3, swing(leg.e) / L0)) : 1,
    arms: A0 > 1e-3 ? Math.max(0, Math.min(3, swing(arm.e) / A0)) : 1,
    rate: info && c.length > 0 ? Math.max(0.25, Math.min(4, info.duration / c.length)) : 1,
  };
  cache.set(c, G);
  return G;
}
/** The overridden walk and run, for the crowd's figures (null each where it is not). */
export function crowdGait() {
  return { walk: gaitOf('walk'), run: gaitOf('run') };
}
// (the crowd figures ask for it at each begin(): render/crowdFigures.js CROWD_GAIT)
CROWD_GAIT.get = crowdGait;
