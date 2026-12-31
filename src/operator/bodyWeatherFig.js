import * as THREE from 'three';
import { applyLips } from './faceMakeup.js';
import { VEIN_FRAMES } from './skinShader.js';
import { BODY_WET, RIV_GATE, RIV_N, RIV_WRIST, rivuletFlow, rivuletOn } from '../sim/bodyWet.js';
import { BW_REGIONS } from '../sim/bodyWeather.js';

/**
 * A figure's weather (sim/bodyWeather.js, the sculpting tool's phase 5) put on his figure: his skin
 * masks (operator/sculptLayers.js skinMasks' uniform: wet, mud, snow, sweat per region) and their
 * extras (operator/skinShader.js uWxE: the mud's colour and dryness, the water line's mark, the rime),
 * which his hair (operator/hairGroom.js) and clothes (operator/clothFigure.js) read as well; the
 * wind at him (`windLocal`: his hair's spring, his live cloth) and his lean into it (`windLean`:
 * operator/rig.js, a small layer over his clip). The coarse mud uniform (operator/shader.js uMud) is
 * cleared: the masks draw his mud now (its colour the ground's).
 *
 * Nothing is copied but 80 floats, and only when his weather has stepped (its version) or the figure
 * is another's (the figure pool hands figures on).
 *
 * (WP-RIVULETS) `rivuletsOnFigure(fig, dt)`, each frame from his figure's update (operator/rig.js): his wet skin's rivulets
 * running down close up (sim/bodyWet.js rivuletFlow: each region's lie turned by its bone (bodyWet.json rivulets.lie) and its
 * world-up share, his rung of the people's ladder) into his material's uRv (24 floats; his ICT head's shares it; WP-GPUVEINS: the
 * wrist bands' own lies, bodyWet.json rivulets.wrist, at RIV_WRIST).
 */
export function applyBodyWeather(fig, st, force = false) {
  const U = fig?.mat?.userData;
  if (!U?.uWx) return false;
  if (!force && fig.bwOwner === st && fig.bwVersion === st.version) return false;
  fig.bwOwner = st;
  fig.bwVersion = st.version;
  // (FEAT-373: his lips chapped by his exposure, sim/lipCracks.js: the make-up uniform's lips slot)
  if (st.lips) applyLips(fig, st.lips);
  U.uWx.value.set(st.m);
  // (the stains' tint per region: what his trace map left, FEAT-197)
  if (U.uWxS && st.stain) U.uWxS.value.set(st.stain);
  const E = U.uWxE?.value;
  if (E) {
    E[0] = st.mudCol[0];
    E[1] = st.mudCol[1];
    E[2] = st.mudCol[2];
    E[3] = st.mudDry;
    E[4] = st.line;
    E[5] = st.lineWet;
    E[6] = st.frost;
    E[7] = 0;
  }
  if (U.uMud) U.uMud.value = [0, 0, 0, 1];
  let any = st.lineWet > 0 || st.frost > 0;
  if (!any && st.stain) for (let i = 3; i < st.stain.length; i += 4) if (st.stain[i] > 0) any = true;
  if (fig.traces) any = true;
  if (!any) for (let i = 0; i < st.m.length; i++) if (st.m[i] > 0) {
    any = true;
    break;
  }
  if (U.uSkM) U.uSkM.value[1] = any ? 1 : 0;
  return true;
}

/**
 * Each frame (cheap): his wind (a Vector4 x, y, z, gust: world m/s) and his lean eased towards the
 * weather's, swaying a little with the gusts. g (WP-HAIRWIND): × his wind of the weather's gusts there and then
 * (sim/wind.js gustAt, render/bodyWeatherFx.js; 1: none), as human.html's (ui/humanWind.js, sim/wind.js figureWind).
 */
export function windOnFigure(fig, st, dt, t = 0, g = 1) {
  const W = (fig.windLocal ??= new THREE.Vector4());
  W.set(st.wind[0] * g, 0, st.wind[1] * g, st.wind[2]);
  const L = (fig.windLean ??= [0, 0]);
  const k = Math.min(1, dt * 2.5);
  const sway = 1 + 0.35 * st.wind[2] * Math.sin(t * 1.7 + (fig.id ?? 0)) * Math.sin(t * 0.6);
  L[0] += (st.lean[0] * sway - L[0]) * k;
  L[1] += (st.lean[1] * sway - L[1]) * k;
  if (Math.abs(L[0]) < 1e-4 && Math.abs(L[1]) < 1e-4 && !st.lean[0] && !st.lean[1]) L[0] = L[1] = 0;
}

/** Clear a figure's weather (its masks dry and clean, no wind of its own, no lean). */
export function clearBodyWeather(fig) {
  const U = fig?.mat?.userData;
  if (U?.uWx) U.uWx.value.fill(0);
  if (U?.uWxE) U.uWxE.value.fill(0);
  if (U?.uWxS) U.uWxS.value.fill(0);
  if (U?.uRv) U.uRv.value.fill(0);
  if (U?.uSkM) U.uSkM.value[1] = 0;
  fig.bwOwner = null;
  fig.windLocal = null;
  fig.windLean = null;
}

/* ---------------------------------------------- his rivulets running (WP-RIVULETS) ---------------------------------------------- */

const _v = new THREE.Vector3();
let LIES = null;
/**
 * Per place of uRv [bone name, its lie in the bind pose (a Vector3)], or null (the gate, a place unused): per region of BW_REGIONS
 * bodyWet.json rivulets.lie (up; u, f: VEIN_FRAMES), then (WP-GPUVEINS) at RIV_WRIST the wrist bands' (rivulets.wrist.lie).
 */
function liesOf() {
  if (LIES) return LIES;
  const L = BODY_WET.rivulets.lie;
  // (the arm frames: 0 his right (x < 0), 1 his left)
  const lieOf = ([bone, lie], side) => {
    const F = VEIN_FRAMES[side.endsWith('R') ? 0 : 1];
    const d = lie === 'u' ? F.u : lie === 'f' ? F.f : [0, 1, 0];
    return [bone, new THREE.Vector3(...d).normalize()];
  };
  LIES = new Array(RIV_N).fill(null);
  BW_REGIONS.forEach((r, i) => (LIES[i] = lieOf(L[r] ?? ['hips', 'up'], r)));
  (BODY_WET.rivulets.wrist?.lie ?? []).forEach((b, s) => (LIES[RIV_WRIST + s] = lieOf(b, b[0])));
  return LIES;
}

/**
 * His rivulets this frame (dt s): wet over the rivulets' start somewhere and on a rung where they run (sim/bodyWet.js rivuletOn:
 * fig.rung, operator/rig.js ladderStep; none yet: figure on his low meshes, else close), each region's lie turned by its bone as
 * last drawn (the bones' rest turn none: the bind pose's directions turn with the bone's world matrix) and its world-up share
 * (y) run on (rivuletFlow); beyond the rung they are held and the gate shut (the still rivulets). Nothing when he is dry and
 * already still. → whether uRv was written
 */
export function rivuletsOnFigure(fig, dt) {
  const U = fig?.mat?.userData?.uRv, st = fig?.bwOwner;
  if (!U || !st?.m) return false;
  const rung = fig.rung ?? (fig.detail === false ? 2 : 0);
  const from = BODY_WET.look.run.from, m = st.m;
  let wet = false;
  for (let i = 0; i < m.length; i += 4) if (m[i] > from) {
    wet = true;
    break;
  }
  const on = wet && rivuletOn(rung);
  if (!on && !(U.value[RIV_GATE] > 0)) return false;
  const ups = (fig.rvUps ??= new Float32Array(RIV_N));
  if (on) {
    const L = liesOf();
    for (let i = 0; i < L.length; i++) {
      if (!L[i]) continue;
      const b = fig.bones?.[L[i][0]];
      ups[i] = b ? _v.copy(L[i][1]).transformDirection(b.matrixWorld).y : 0;
    }
  }
  const rv = rivuletFlow(st, ups, on ? rung : Infinity, dt);
  U.value.set(rv);
  return true;
}
