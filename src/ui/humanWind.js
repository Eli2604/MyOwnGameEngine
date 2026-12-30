/**
 * human.html's wind (WP-HAIRWIND, round 330, FEAT-374): the world's wind on him, as the scenes' men have it. Its hair (the chains,
 * the cards, the shells' sway of short hair and stubble), his beard, his body hair and his clothes all read the view's wind
 * (render/furShade.js FUR_WIND, where no weather gives him his own windLocal); this sets it each frame from the same function the
 * scenes' men are blown by (sim/wind.js figureWind: the weather's 2 m wind, its gusts over time by gustAt, the gust share by
 * gustShare; render/bodyWeatherFx.js the scenes'), so the page and the game do not part.
 *
 *   &wind=<speed m/s>[,<heading deg>[,<gusts 0..1>]]   (ui/humanPose.js windOf; e.g. &wind=8,270, &wind=12,90,1)
 *       heading the way it blows about his up: 0 from his face to his back, 90 from his right to his left (the default), 180
 *       from behind, 270 from his left; gusts the weather's gustiness (0 none, 0.5 a steady weather's: the default, 1 a
 *       changeable one's). The numbers in src/files/rules/humanPose.json (wind) and src/files/rules/wind.json (the gusts).
 *
 *   windDirOf(heading)              → the weather's windDir (degrees: the world's 0 blows towards +x, 90 towards +z; he faces +z)
 *   windSettings(speed, heading, gusts, prev?) → { speed, heading, gusts } clamped (speed 0..max, heading 0..360, gusts 0..1)
 *   pageWeather(S)                  → the weather it makes: { windSpeed, windDir, gusts }
 *   pageWindAt(S, t, out?)          → [x, y, z, share] (sim/wind.js figureWind at his feet, x = z = 0, at time t s)
 *   humanWind({ set }?)             → { now, at, set(speed, heading, gusts), step(t) }: set the settings, step each frame
 *                                     (set: render/furShade.js setFurWind by default; zero wind: FUR_WIND all 0)
 *   windGroup(hw, doc?)             → the controls' Wind group: speed, direction and gusts sliders (data-id faceWind,
 *                                     faceWindHeading, faceWindGust) and a read-out
 */
import { figureWind } from '../sim/wind.js';
import { setFurWind } from '../render/furShade.js';
import { HUMAN_POSE } from './humanPose.js';

const R = HUMAN_POSE.wind;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : +v);

export const windDirOf = (heading) => ((((+heading || 0) - 90) % 360) + 360) % 360;

export function windSettings(speed, heading, gusts, prev = null) {
  const h = num(heading, prev?.heading ?? R.heading);
  return {
    speed: clamp(num(speed, 0), 0, R.max),
    heading: ((h % 360) + 360) % 360,
    gusts: clamp(num(gusts, prev?.gusts ?? R.gust), 0, 1),
  };
}

export const pageWeather = (S) => ({ windSpeed: S?.speed ?? 0, windDir: windDirOf(S?.heading ?? R.heading), gusts: S?.gusts ?? R.gust });

export function pageWindAt(S, t = 0, out = [0, 0, 0, 0]) {
  return figureWind(pageWeather(S), t, 0, 0, out);
}

export function humanWind({ set = setFurWind } = {}) {
  const at = [0, 0, 0, 0];
  let t = 0;
  const hw = {
    now: windSettings(0, R.heading, R.gust),
    at,
    /** The settings (any left out kept); blown at once. → a copy of them. */
    set(speed = hw.now.speed, heading = hw.now.heading, gusts = hw.now.gusts) {
      hw.now = windSettings(speed, heading, gusts, hw.now);
      hw.step(t);
      return { ...hw.now };
    },
    /** Each frame, t the page's clock (s): the wind with its gusts then on the view's wind. */
    step(tNow = t) {
      t = tNow;
      pageWindAt(hw.now, t, at);
      set(at[0], at[2], at[3], at[1]);
      return at;
    },
  };
  return hw;
}

export function windGroup(hw, doc = globalThis.document) {
  const el = (tag, o = {}) => Object.assign(doc.createElement(tag), o);
  const box = el('div');
  box.dataset && (box.dataset.id = 'faceWindGroup');
  const show = el('span');
  const read = () => (show.textContent = ` ${hw.now.speed} m/s · ${hw.now.heading}° · gusts ${hw.now.gusts}`);
  const row = (label, title, I) => {
    const L = el('label', { textContent: label + ' ', title });
    L.append(I, el('br'));
    return L;
  };
  const speed = el('input', { type: 'range', min: 0, max: R.max, step: R.step, value: hw.now.speed });
  const heading = el('input', { type: 'range', min: 0, max: 360 - R.headingStep, step: R.headingStep, value: hw.now.heading });
  const gusts = el('input', { type: 'range', min: 0, max: 1, step: R.gustStep, value: hw.now.gusts });
  speed.dataset.id = 'faceWind';
  heading.dataset.id = 'faceWindHeading';
  gusts.dataset.id = 'faceWindGust';
  const on = () => (hw.set(+speed.value, +heading.value, +gusts.value), read());
  speed.oninput = heading.oninput = gusts.oninput = on;
  read();
  box.append(
    el('div', { textContent: 'Wind', style: 'font-weight:bold;margin-top:6px' }),
    row('Speed', 'The wind on his hair, beard, body hair and clothes (m/s), as the scenes\' weather blows them (sim/wind.js figureWind); &wind=<m/s>[,<heading>[,<gusts>]]', speed),
    row('Direction', 'The way it blows: 0 from his face to his back, 90 from his right to his left, 180 from behind, 270 from his left', heading),
    row('Gusts', 'The weather\'s gustiness: 0 none, 0.5 a steady weather\'s, 1 a changeable one\'s (sim/wind.js gustAt, rules wind.json)', gusts),
    show,
  );
  return Object.assign(box, { inputs: { speed, heading, gusts }, read });
}
