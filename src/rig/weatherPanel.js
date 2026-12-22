import * as THREE from 'three';
import { BW, DIRT, createBodyWeather, stepBodyWeather } from '../sim/bodyWeather.js';
import { applyBodyWeather, windOnFigure, clearBodyWeather } from '../operator/bodyWeatherFig.js';
import { BodyDrips } from '../render/bodyDrips.js';
import { dripsFrom } from '../render/bodyWeatherFx.js';
import { BreathRenderer } from '../render/breath.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';

/**
 * The Rig's weather tab (🌧 Weather, beside 🗿 Body, ✂ Groom and 👕 Cloth in the sculpt mode; the
 * sculpting tool's phase 5): the weather set by hand on the agent on the stage, to preview and tune
 * what it does to his skin, hair, fur and clothes (sim/bodyWeather.js, the same model the scenes run):
 * rain, wind (its speed and direction), snow, the air's temperature and humidity, the sun, the ground
 * under him (mud, sand, dust, snow, blood: how much), the water he stands in (its depth: the water
 * line), what he does (stands, walks, runs, crawls, kneels, carries, climbs) and how fast time runs
 * (to watch him dry or the snow melt in seconds). Rain falls round him, drops run off him, his
 * breath shows in the cold, his hair and live cloth move with the wind, he leans into a gale.
 * Presets: soaked in the rain, after wading, a muddy crossing, a blizzard in a hard frost, a hot run.
 *
 * weatherTab(env) → { draw(container), close(), state, tick(dt), st (his weather), set(k, v), preset(name) }.
 * env: { fig, scene, dressed() → bool, setDressed(v), parent (the frame the drops are drawn in: the scene) }.
 */
export const WEATHER_PRESETS = {
  soaked: { label: '🌧 Soaked in rain', rain: 12, wind: 6, windDir: 200, snow: 0, T: 12, RH: 0.95, sun: 0.1, ground: 'mud', amount: 0.3, water: 0, act: 'idle', speed: 20 },
  waded: { label: '🌊 After wading', rain: 0, wind: 2, windDir: 90, snow: 0, T: 16, RH: 0.7, sun: 0.5, ground: 'none', amount: 0, water: 0.7, act: 'walk', speed: 10 },
  muddy: { label: '🟫 A muddy crossing', rain: 0, wind: 1, windDir: 0, snow: 0, T: 14, RH: 0.75, sun: 0.4, ground: 'mud', amount: 0.9, water: 0, act: 'run', speed: 10 },
  frost: { label: '❄ Blizzard, hard frost', rain: 0, wind: 9, windDir: 160, snow: 6, T: -16, RH: 0.85, sun: 0.1, ground: 'snow', amount: 0.6, water: 0, act: 'idle', speed: 30 },
  hot: { label: '☀ A hot run', rain: 0, wind: 1, windDir: 0, snow: 0, T: 31, RH: 0.45, sun: 1, ground: 'dust', amount: 0.6, water: 0, act: 'run', speed: 15 },
};
const ACTS = {
  idle: { label: 'Stand', speed: 0, stance: 'stand' },
  walk: { label: 'Walk', speed: 1.4, stance: 'stand' },
  run: { label: 'Run', speed: 5, stance: 'stand' },
  crawl: { label: 'Crawl', speed: 0.5, stance: 'prone' },
  kneel: { label: 'Kneel', speed: 0, stance: 'kneel' },
  carry: { label: 'Carry', speed: 1.2, stance: 'stand', exert: 0.6 },
  climb: { label: 'Climb', speed: 0.4, stance: 'stand', exert: 0.8 },
};
const GROUNDS = ['none', 'mud', 'sand', 'dust', 'snow', 'blood'];
// (what is set, kept while the Rig is open: the tab opened again starts where it was left)
const KEEP = { rain: 0, wind: 0, windDir: 0, snow: 0, T: 15, RH: 0.6, sun: 0.6, ground: 'none', amount: 0.5, water: 0, act: 'idle', speed: 10, run: true };


/**
 * The Rig's weather as it is set (FEAT-169: what a mapped object on the stage sways in, render/riggedObject.js
 * poseMapped): { speed (m/s), dir (rad, towards: 0 +x, π/2 +z), gust, rain }. setRigWeather(k, v) sets one of it
 * (wind, windDir in °, rain) from another panel: the tab shows the same.
 */
export function rigWeather() {
  return { speed: KEEP.wind, dir: (KEEP.windDir * Math.PI) / 180, gust: Math.min(1, KEEP.wind / 14) * 0.6, rain: KEEP.rain };
}
export function setRigWeather(k, v) {
  if (k in KEEP && Number.isFinite(+v)) KEEP[k] = +v;
  return rigWeather();
}

/** The env and the activity the tab's settings make (sim/bodyWeather.js stepBodyWeather's). */
export function tabEnv(s, yaw = 0) {
  const rad = (s.windDir * Math.PI) / 180;
  const D = DIRT[s.ground];
  return {
    env: {
      T: s.T,
      RH: s.RH,
      sun: s.sun * 750,
      rain: s.rain,
      snow: s.snow,
      wind: [Math.cos(rad) * s.wind, Math.sin(rad) * s.wind],
      gust: Math.min(1, s.wind / 14) * 0.6,
      open: 1,
      water: s.water,
      puddle: 0,
      snowDepth: s.ground === 'snow' ? s.amount * 0.3 : 0,
      ground: D ? { kind: s.ground, amount: s.amount, col: D.col, wet: s.rain > 0 } : null,
    },
    act: { ...ACTS[s.act], yaw },
  };
}

export function weatherTab(env) {
  const fig = env.fig;
  const state = KEEP;
  const st = createBodyWeather(0);
  const parent = env.parent ?? env.scene;
  const drips = parent ? new BodyDrips(parent, 1500) : null;
  const breath = parent ? new BreathRenderer(parent, 300) : null;
  let box = null, readEl = null, raf = 0, last = 0, t = 0, acc = 0, closed = false, readT = 0;
  const set = (k, v) => {
    state[k] = v;
    readOut();
  };
  const reset = () => {
    st.m.fill(0);
    Object.assign(st, { mudDry: 0, line: 0, lineWet: 0, frost: 0, heat: 0, drip: 0, inWater: 0 });
    st.version++;
    applyBodyWeather(fig, st, true);
    readOut();
  };
  /** One frame of the preview: dt s of real time, run at the tab's speed (BW.rate steps of the model). */
  function tick(dt) {
    if (closed || !(dt > 0)) return;
    t += dt;
    const { env: E, act } = tabEnv(state, fig.group?.rotation?.y ?? 0);
    if (state.run) {
      acc += dt * state.speed;
      let n = 0;
      while (acc >= 1 / BW.rate && n++ < 200) {
        acc -= 1 / BW.rate;
        stepBodyWeather(st, E, act, 1 / BW.rate);
      }
      if (n >= 200) acc = 0;
    } else {
      st.wind[0] = E.wind[0];
      st.wind[1] = E.wind[1];
    }
    applyBodyWeather(fig, st);
    windOnFigure(fig, st, dt, t);
    // the rain round him, the drops off him, his breath in the cold
    const p = fig.group?.position ?? { x: 0, y: 0, z: 0 };
    const at = [p.x, p.y, p.z];
    if (drips) {
      if (state.rain > 0) drips.rainAround(at, state.rain * 30, dt, 2.2, E.wind, p.y);
      if (state.snow > 0) {
        drips.snowAcc = (drips.snowAcc ?? 0) + state.snow * 25 * dt;
        while (drips.snowAcc >= 1) {
          drips.snowAcc -= 1;
          const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 2.2;
          drips.spawn([p.x + Math.cos(a) * d - E.wind[0], p.y + 3, p.z + Math.sin(a) * d - E.wind[1]], [E.wind[0] * 0.8, -1, E.wind[1] * 0.8], p.y, 0.02, 3.2, 0.7, 0);
        }
      }
      if (st.drip > 0.05) dripsFrom(drips, parent, fig, st, at, dt);
      drips.update(dt, env.scale?.() ?? 800);
    }
    if (breath && fig.bones?.head) {
      const h = fig.bones.head.getWorldPosition(new THREE.Vector3());
      parent.worldToLocal?.(h);
      const yaw = fig.group?.rotation?.y ?? 0;
      const dir = [Math.sin(yaw), 0, Math.cos(yaw)];
      breath.update(dt, t, env.scale?.() ?? 800, [{ id: fig, p: [h.x + dir[0] * 0.12, h.y - 0.06, h.z + dir[2] * 0.12], dir, rate: st.breath }], () => ({ T: state.T, RH: state.RH, wind: [E.wind[0], 0, E.wind[1]] }));
    }
    if ((readT -= dt) <= 0) {
      readT = 0.5;
      readOut();
    }
  }
  const loop = () => {
    if (closed) return;
    const now = performance.now();
    tick(last ? Math.min(0.1, (now - last) / 1000) : 0);
    last = now;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  function readOut() {
    if (!readEl) return;
    const mx = (c) => {
      let m = 0;
      for (let i = 0; i < 18; i++) m = Math.max(m, st.m[i * 4 + c]);
      return Math.round(m * 100);
    };
    readEl.textContent = `wet ${mx(0)} % · mud ${mx(1)} %${st.mudDry > 0.5 ? ' (drying)' : ''} · snow ${mx(2)} % · sweat ${mx(3)} % · heat ${Math.round(st.heat * 100)} %${st.frost > 0.01 ? ` · rime ${Math.round(st.frost * 100)} %` : ''}${st.lineWet > 0 ? ` · water line ${st.line.toFixed(2)} m` : ''}${st.lean[0] || st.lean[1] ? ` · leaning ${Math.round(Math.hypot(st.lean[0], st.lean[1]) * 57.3)}°` : ''}`;
  }
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { textContent: label, title });
    if (on) b.classList?.add('on');
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, k, lo, hi, step, fmt = (x) => x.toFixed(1), title = '') => rangeRow(label, { value: state[k], min: lo, max: hi, step, show: fmt, title, rowId: 'wx-' + k }, (v) => set(k, v));
  const head = (t) => el('div', { className: 'lab', textContent: t });
  const select = (label, k, opts) => {
    const s = el('select');
    for (const [v, l] of opts) s.add(new Option(l, v, false, v === state[k]));
    s.addEventListener('change', () => set(k, s.value));
    s.dataset.id = 'wx-' + k;
    return el('label', { className: 'sl ag' }, el('span', { textContent: label }), s);
  };
  function draw(container) {
    if (container) box = container;
    if (!box) return;
    box.replaceChildren();
    readEl = el('div', { className: 'sumbox' });
    readEl.dataset.id = 'weatherRead';
    box.append(readEl);
    const top = el('div', { className: 'row' });
    top.append(
      btn(state.run ? '⏸ Pause' : '▶ Run', () => ((state.run = !state.run), draw()), 'Run the weather on him, or hold it as it is', state.run, 'wx-run'),
      btn('↺ Dry and clean', reset, 'Take all of it off him', false, 'wx-reset'),
      btn('👕 Dressed', () => (env.setDressed?.(!env.dressed?.()), draw()), 'His clothes on (their weather too), or his bare body', !!env.dressed?.(), 'wx-dressed'),
    );
    box.append(top);
    box.append(head('Presets'));
    const pr = el('div', { className: 'row' });
    for (const [k, P] of Object.entries(WEATHER_PRESETS)) pr.append(btn(P.label, () => preset(k), '', false, 'wx-preset-' + k));
    box.append(pr);
    box.append(head('The sky'));
    box.append(
      slider('Rain (mm/h)', 'rain', 0, 30, 0.5),
      slider('Snow (mm/h of water)', 'snow', 0, 10, 0.25, (x) => x.toFixed(2)),
      slider('Wind (m/s)', 'wind', 0, 25, 0.5),
      slider('Wind towards (°)', 'windDir', 0, 359, 1, (x) => Math.round(x) + '°', '0: +x, 90: +z'),
      slider('Temperature (°C)', 'T', -25, 40, 0.5),
      slider('Humidity', 'RH', 0, 1, 0.01, (x) => Math.round(x * 100) + ' %'),
      slider('Sun', 'sun', 0, 1, 0.01, (x) => Math.round(x * 100) + ' %'),
    );
    box.append(head('The ground and the water'));
    box.append(select('Ground', 'ground', GROUNDS.map((g) => [g, g === 'none' ? 'hard (none)' : g])), slider('How much of it', 'amount', 0, 1, 0.01, (x) => Math.round(x * 100) + ' %'), slider('Water he stands in (m)', 'water', 0, 1.8, 0.01, (x) => x.toFixed(2)));
    box.append(head('What he does'));
    box.append(select('Exertion', 'act', Object.entries(ACTS).map(([k, A]) => [k, A.label])), slider('Time ×', 'speed', 1, 120, 1, (x) => '×' + Math.round(x), 'How fast the weather runs: to see him dry or the snow melt in seconds'));
    readOut();
  }
  function preset(k) {
    const P = WEATHER_PRESETS[k];
    if (!P) return;
    for (const key of Object.keys(KEEP)) if (key in P) state[key] = P[key];
    state.run = true;
    draw();
  }
  return {
    state,
    st,
    tick,
    set,
    preset,
    reset,
    draw,
    close() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      drips?.dispose();
      if (breath) (breath.points.parent?.remove(breath.points), breath.points.geometry.dispose(), breath.material.dispose());
      clearBodyWeather(fig);
    },
  };
}
