/**
 * The Rig's wind on an animal (FEAT-169): a fitted one (a camel made from a photo: render/fittedBeast.js) or a beast of
 * the world's (render/beasts.js: the bones poseBeast turns), a dog's or an animal's fur. After its clip's pose, each
 * frame:
 *  - its tail streamed downwind and lifted in a headwind, fluttering in the gusts; its ears laid back into a headwind;
 *    its head lowered and its body leant into the wind (a camel walking into a gale), its walk shortened by it;
 *  - each of these a damped spring pushed by the wind's drag, as a mapped part sways (objects/motionMap.js swayParams,
 *    stepSway: its stiffness, damping and mass; a tail light and loose, a body heavy and stiff); a part of its motion
 *    map named so (Tail, Mane, Ears, Body) its forces instead (📦 Objects › Physics, the Rig's Its parts' forces);
 *  - its fur (render/furGroom.js shells: the dogs', the groomed animals') blown by the Rig's wind (F.windLocal: the
 *    wind where it stands, render/furShade.js FurSpring), not the view's.
 * No three.js: its bones are read by name (RIG_BONES: tail0–3, earL, earR, neck, neck2, head, body) and turned on
 * their Euler angles over the pose, in the figure's frame (its head along +z: objects/rigFit.js turns a fitted rig so).
 *
 *   BEAST_WIND_PARTS · beastWindParts(motion) → [{ name, phys }]
 *   windInFigure(weather, root) → { speed, ux, uz, head (0–1: how much it blows into its face), side (−1–1) }
 *   windPace(w, speed) → its gait's speed walking into the wind
 *   beastWind(F, weather, { motion }) → { state, apply(t, dt), pace(m), dispose() }
 */
import { swayParams, stepSway, gustAt } from '../objects/motionMap.js';

/** The parts the wind moves on a beast, their forces as a mapped part's (partPhysics roles: a tail, hair, a mane, a body). */
export const BEAST_WIND_PARTS = [
  { name: 'Tail', phys: { role: 'tail', wind: 'flutter', stiffness: 0.12, damping: 0.3 } },
  { name: 'Ears', phys: { role: 'hair', wind: 'bend', stiffness: 0.45, damping: 0.55, kg: 0.3 } },
  { name: 'Mane', phys: { role: 'mane', wind: 'bend', stiffness: 0.55, damping: 0.7, kg: 40 } },
  { name: 'Body', phys: { role: 'body', wind: 'bend', stiffness: 0.75, damping: 0.85, kg: 400 } },
];
const MATCH = { Tail: /tail/i, Ears: /ear/i, Mane: /mane|neck|head/i, Body: /^body$|torso|hide/i };

/** Its wind parts: the defaults, or its motion map's part of that name (its forces as edited). */
export function beastWindParts(motion = null) {
  const mine = motion?.parts ?? [];
  return BEAST_WIND_PARTS.map((p) => {
    const q = mine.find((m) => MATCH[p.name].test(String(m.name)) && m.phys && m.phys.wind && m.phys.wind !== 'none');
    const phys = q ? { ...p.phys, ...q.phys } : p.phys;
    return { name: p.name, phys, params: swayParams(phys) };
  });
}

/** The Rig's wind in the figure's frame (its head +z, its right −x… as its root is turned on the stage). */
export function windInFigure(weather, root = null) {
  const W = weather ?? {};
  const speed = Math.max(0, +W.speed || 0);
  let wx = Math.cos(W.dir ?? 0), wz = Math.sin(W.dir ?? 0);
  const e = root?.matrixWorld?.elements;
  if (e) {
    const lx = Math.hypot(e[0], e[2]) || 1, lz = Math.hypot(e[8], e[10]) || 1;
    const x = (wx * e[0] + wz * e[2]) / lx, z = (wx * e[8] + wz * e[10]) / lz;
    (wx = x), (wz = z);
  }
  // (into its face: blowing towards −z, from ahead of it)
  return { speed, gust: W.gust ?? 0, ux: wx, uz: wz, head: Math.max(0, -wz), side: wx };
}

/** Its gait's speed walking into the wind (a gale on its face shortens its stride: a third off at 25 m/s). */
export function windPace(w, speed) {
  if (!(speed > 0) || !w) return speed;
  const q = Math.min(1, (w.speed / 25) ** 2);
  return speed * (1 - 0.35 * q * w.head);
}

const add = (ob, axis, a) => {
  if (ob && Number.isFinite(a)) ob.rotation[axis] += a;
};

/**
 * The wind on figure F (its bones F.b; its fur F.shells), weather(): the Rig's (rig/weatherPanel.js rigWeather).
 * apply(t, dt) after its pose each frame; pace(m) its clip's motion with its speed as it walks into the wind.
 */
export function beastWind(F, weather, o = {}) {
  const parts = beastWindParts(o.motion ?? null);
  const state = {};
  const fur = { x: 0, y: 0, z: 0, w: 0 };
  const B = {
    parts,
    state,
    w: null,
    pace(m) {
      const w = (B.w = windInFigure(weather?.() ?? null, F.root));
      return m && m.speed ? { ...m, speed: windPace(w, m.speed) } : m;
    },
    apply(t = 0, dt = 0) {
      const W = weather?.() ?? null;
      const w = (B.w = windInFigure(W, F.root));
      if (dt > 0) stepSway(state, parts, { speed: w.speed, gust: w.gust }, Math.min(0.1, dt), t);
      // its fur in the Rig's wind (the world's direction: FurSpring turns it into its frame)
      const v = gustAt(w.speed, w.gust, t);
      fur.x = Math.cos(W?.dir ?? 0) * v;
      fur.z = Math.sin(W?.dir ?? 0) * v;
      fur.w = w.gust;
      if (F.shells?.length) F.windLocal = fur;
      const b = F.b;
      if (!b) return;
      const tail = state.Tail ?? { x: 0, flutter: 0 }, ear = state.Ears ?? { x: 0 }, mane = state.Mane ?? { x: 0 }, body = state.Body ?? { x: 0 };
      // the tail: streamed downwind (about its length's axis: + to +x), lifted by a headwind, pushed under by a tail wind
      const share = [1, 0.85, 0.7, 0.55];
      for (let k = 0; k < 4; k++) {
        const ob = b[`tail${k}`];
        if (!ob) continue;
        add(ob, 'z', 1.6 * tail.x * w.ux * share[k] + (k ? tail.flutter * share[k] : 0));
        add(ob, 'x', tail.x * Math.max(-0.3, -w.uz) * share[k]);
      }
      // its ears laid back into a headwind
      add(b.earL, 'x', -2.2 * ear.x * w.head);
      add(b.earR, 'x', -2.2 * ear.x * w.head);
      // its head lowered into a headwind (the neck and head down), turned a little away from a side wind
      add(b.neck, 'x', 1.6 * mane.x * w.head);
      add(b.head, 'x', 0.8 * mane.x * w.head);
      add(b.neck, 'y', 0.6 * mane.x * w.side);
      // its body leant into the wind (towards where it comes from)
      add(b.body, 'z', body.x * w.side);
      add(b.body, 'x', 0.8 * body.x * w.head);
    },
    dispose() {
      if (F.windLocal === fur) F.windLocal = null;
    },
  };
  return B;
}
