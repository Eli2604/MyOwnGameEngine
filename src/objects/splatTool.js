import * as THREE from 'three';
import { FLUIDS } from '../sim/traceMap.js';
import { meshLayout, relink, surfaceReadout } from '../sim/surfaceTrace.js';
import { attachSurface, detachSurface, stepSurface } from '../operator/surfaceTraceFig.js';
import { unwrap } from './uv.js';
import { toGeometry } from './design.js';

/**
 * The Objects editor's Splat tool (FEAT-197, PLAN3 GT; beside Physics › Push it): water, mud, sand,
 * blood, oil, fuel, wine, paint, snow, rain or a bucket thrown at the object in the view, and watched as it
 * soaks, runs, spreads, sticks, dries and washes off (sim/surfaceTrace.js on the object's uv; an object
 * whose uv is missing or laid over itself gets a smart unwrap for the test, its own left as it is).
 *
 * While it is on, a stand-in of the object takes its place in the view (its geometry, its materials
 * cloned and patched to show the map: operator/surfaceTraceFig.js), so the editor's own mesh and
 * materials are never touched; Off (or another object) puts the object back as it was.
 *
 *   const T = objectSplat({ holder, camera, view: () => mesh, doc: () => D, say });
 *   T.section()   the panel's rows (what, how much, how wide, paint's colour, the surface, time ×; 💦 Click to
 *                 throw: on/off, 🎯 Throw at the middle, 🧽 Clean it, ↩ End the test; the readout). Its heading
 *                 (💦 Splat it, a fold of its own) is the panel's (FEAT-382)
 *   T.arm(on)     click to throw on or off (ctx.onArm(on) told: the panel's Push it disarmed)
 *   T.wants()     a click on the object throws (the stage gives it the left button)
 *   T.click(h)    the stage's hit ({ world }): thrown from the camera's side at it
 *   T.tick(dt)    each frame: stepped (time × 0, 1, 10, 60), the readout
 *   T.throwAt(world, side)  a throw (side: from that side at its middle: the assistant's `splat { object }`)
 *   T.advance(s)  s seconds on it at once (the assistant's wait)
 */
export const SPLAT_KINDS = { hard: 'Hard (wood, metal, glass, paint)', cloth: 'Cloth (soaks, spreads)', skin: 'Skin (a film)', fur: 'Fur (soaks a little)' };
const EXTRA = { bucket: 'A bucket of water over it', rainShower: 'Rain on it (10 s)' };
const CLOTHY = /fabric|cloth|canvas|cotton|linen|wool|silk|leather|felt|rope|sail|tent|flag|carpet|rug/i;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
function row(label, input) {
  const r = el('label', 'gf');
  r.append(el('span', null, label), input);
  return r;
}
function sel(opts, value, onChange, id) {
  const s = el('select');
  s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function numIn(value, min, max, step, onChange, id) {
  const n = el('input');
  n.type = 'number';
  Object.assign(n, { min, max, step, value });
  n.dataset.id = id;
  n.addEventListener('change', () => onChange(Math.max(min, Math.min(max, +n.value || 0))));
  return n;
}
function button(text, fn, title, id, cls = '') {
  const b = el('button', cls, text);
  b.type = 'button';
  b.title = title;
  b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
}

export function objectSplat(ctx) {
  const S = { what: 'water', amount: 0.5, radius: 0.12, colour: '#d23c2a', kind: null, speed: 1, pick: false, rainLeft: 0 };
  let stand = null, T = null, ofGeo = null, readEl = null, readT = 0, box = null, pickB = null;
  const say = (t) => ctx.say?.(t);

  function guessKind() {
    const regs = ctx.doc?.()?.mesh?.regions ?? [];
    return regs.some((r) => CLOTHY.test(`${r.material ?? ''} ${r.name ?? ''}`)) ? 'cloth' : 'hard';
  }
  /** The stand-in made (or kept): the view's geometry with a uv the map can use, its materials patched. */
  function ensure() {
    const v = ctx.view?.();
    if (!v) return null;
    if (stand && ofGeo === v.geometry && T) return T;
    off(true);
    const kind = S.kind ?? guessKind();
    let geo = v.geometry, L = null;
    const N = 64;
    const layoutOf = (g) => (g.attributes.uv ? meshLayout(N, { pos: g.attributes.position.array, uv: g.attributes.uv.array, idx: g.index?.array, nrm: g.attributes.normal?.array }, { kind, twoSided: kind === 'cloth' }) : null);
    L = layoutOf(geo);
    const uvBad = !L || L.overlap > 0.15 || L.list.length < N * N * 0.08 || [...geo.attributes.uv.array].some((x) => x < -0.001 || x > 1.001);
    if (uvBad) {
      // (its uv missing, repeating or laid over itself: a smart unwrap for the test only)
      const m = ctx.doc?.()?.mesh;
      if (!m) return null;
      geo = toGeometry(unwrap(m, 'smart'));
      L = layoutOf(geo);
      if (!L) return null;
    }
    stand = new THREE.Mesh(geo, v.material);
    stand.position.copy(v.position);
    stand.quaternion.copy(v.quaternion);
    stand.scale.copy(v.scale);
    stand.castShadow = stand.receiveShadow = true;
    stand.name = 'splat stand-in';
    v.parent.add(stand);
    stand.updateMatrixWorld(true);
    relink(L, stand.matrixWorld.elements);
    T = attachSurface(stand, { layout: L });
    stand.userData.ownGeo = geo !== v.geometry;
    ofGeo = v.geometry;
    v.visible = false;
    return T;
  }
  /** The object back as it was (keep: about to be made again). */
  function off(keep = false) {
    if (stand) {
      detachSurface(stand);
      stand.parent?.remove(stand);
      if (stand.userData.ownGeo) stand.geometry.dispose();
      stand = null;
      T = null;
      ofGeo = null;
      const v = ctx.view?.();
      if (v && !keep) v.visible = true;
    }
    if (!keep) (S.pick = false), (S.rainLeft = 0);
  }

  const opts = () => ({ fluid: S.what, amount: S.amount, colour: S.what === 'paint' ? new THREE.Color(S.colour).toArray() : undefined });
  /**
   * A throw from the camera's side at a world point (or at its middle); side ([x, y, z] in the world, the
   * assistant's): thrown from that side of it at its middle instead. → the hits (a list; none: nothing to throw at).
   */
  function throwAt(world, side = null) {
    const M = ensure();
    if (!M) return void say('Nothing to throw at: make or load an object first.');
    const map = M.map;
    stand.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(stand);
    const mid = bb.getCenter(new THREE.Vector3());
    if (S.what === 'rainShower') {
      S.rainLeft = 10;
      say('Rain on it for 10 s.');
      return [];
    }
    if (S.what === 'bucket') {
      const top = new THREE.Vector3(mid.x, bb.max.y + 1, mid.z);
      const hits = map.throwFluid({ fluid: 'water', amount: 1, spread: 0.35, from: stand.worldToLocal(top.clone()).toArray(), at: stand.worldToLocal(mid.clone()).toArray() });
      say('A bucket of water over it.');
      return hits;
    }
    const at = world ? world.clone() : mid.clone();
    let dist = 0.7, dir;
    if (side) {
      // (from that side, out past its box)
      dir = new THREE.Vector3(...side).normalize().negate();
      dist += bb.getSize(new THREE.Vector3()).length() * 0.5;
    } else dir = at.clone().sub(ctx.camera.position).normalize();
    const from = at.clone().addScaledVector(dir, -dist);
    const spread = Math.atan(S.radius / dist);
    const hits = map.throwFluid({ ...opts(), spread, from: stand.worldToLocal(from).toArray(), at: stand.worldToLocal(at.clone()).toArray() });
    say(`${FLUIDS[S.what]?.label ?? S.what}: thrown${world ? ' where you clicked' : side ? ' at it from that side' : ' at its middle'}.`);
    return hits;
  }
  /** Time on it at once (s: the assistant's wait; a second a step, at most ten minutes), the rain shower too. → the map. */
  function advance(s) {
    if (!T) return null;
    for (let rem = Math.min(600, Math.max(0, s)); rem > 1e-6; rem -= 1) {
      const k = Math.min(1, rem);
      if (S.rainLeft > 0) (S.rainLeft -= k), T.map.rain(25 * S.amount, [0, 0], k);
      stepSurface(T, k);
    }
    return T.map;
  }

  function section() {
    box = el('div', 'obj-force obj-splat');
    box.append(el('p', 'hint', 'Throw water, mud, sand, a fluid or snow at it and watch it soak, run, spread, stick, dry and wash off. A stand-in shows it; the object itself is not changed.'));
    const what = [...Object.entries(FLUIDS).filter(([k]) => k !== 'rain').map(([k, f]) => [k, f.label]), ...Object.entries(EXTRA)];
    box.append(row('What', sel(what, S.what, (v) => (S.what = v), 'objSplatWhat')));
    box.append(row('How much', numIn(S.amount, 0.05, 2, 0.05, (v) => (S.amount = v), 'objSplatAmount')));
    box.append(row('How wide (m)', numIn(S.radius, 0.01, 2, 0.01, (v) => (S.radius = v), 'objSplatRadius')));
    const col = el('input');
    col.type = 'color';
    col.value = S.colour;
    col.dataset.id = 'objSplatColour';
    col.addEventListener('input', () => (S.colour = col.value));
    box.append(row('Paint’s colour', col));
    box.append(row('Its surface', sel([['', `As its material (${SPLAT_KINDS[guessKind()].split(' (')[0].toLowerCase()})`], ...Object.entries(SPLAT_KINDS)], S.kind ?? '', (v) => ((S.kind = v || null), off(true), ensure()), 'objSplatKind')));
    box.append(row('Time ×', sel([['0', 'Paused'], ['1', '1'], ['10', '10'], ['60', '60']], String(S.speed), (v) => (S.speed = +v), 'objSplatSpeed')));
    // (FEAT-382: a labelled mode toggle with its state on it, and plain actions; no unexplained “Off”)
    pickB = button('', () => arm(!S.pick), 'On: each click on the object in the view throws it there, from the camera’s side (the view does not turn on a click on the object). Off: clicks turn the view again', 'objSplatPick', 'toggle');
    showArm();
    box.append(pickB);
    const bar = el('div', 'row');
    bar.append(
      button('🎯 Throw at the middle', () => throwAt(null), 'One throw at the object’s middle from the camera’s side (a bucket: from above; rain: for 10 s)', 'objSplatThrow'),
      button('🧽 Clean it', () => (T ? (T.map.clear(), (S.rainLeft = 0), say('Clean and dry.')) : say('Already clean and dry.')), 'Wash it all off: clean and dry again', 'objSplatReset'),
      button('↩ End the test', () => (off(), showArm(), say('Splat test ended: the object as it was.')), 'Stop the splat test: the stand-in goes, the object is shown as it is (nothing on it was changed)', 'objSplatOff'),
    );
    box.append(bar);
    readEl = el('p', 'hint', T ? surfaceReadout(T.map) : 'Clean and dry.');
    readEl.dataset.id = 'objSplatReadout';
    box.append(readEl);
    return box;
  }

  /** The toggle's face: its state in words and colour. */
  function showArm() {
    if (!pickB) return;
    pickB.textContent = S.pick ? '💦 Click to throw: on' : '💦 Click to throw: off';
    pickB.classList.toggle('on', S.pick);
    pickB.setAttribute('aria-pressed', String(S.pick));
  }
  /** Click to throw on or off (the panel told: its Push it is disarmed). */
  function arm(on) {
    S.pick = !!on;
    if (S.pick) ensure(), ctx.onArm?.(true);
    showArm();
    say(S.pick ? 'Click to throw: on. Click the object in the view to throw it there.' : 'Click to throw: off.');
    return S.pick;
  }

  function tick(dt) {
    if (!stand || !T) return;
    const v = ctx.view?.();
    // (the object rebuilt or gone meanwhile: the stand-in made again at the next throw)
    if (!v || v.geometry !== ofGeo) return void off();
    v.visible = false;
    const k = S.speed * dt;
    if (S.rainLeft > 0) {
      S.rainLeft -= k;
      T.map.rain(25 * S.amount, [0, 0], k);
    }
    // (sped up: a second at a time (a map steps at most a second a call), never more than 60 s a frame)
    for (let rem = Math.min(60, k); rem > 1e-6; rem -= 1) stepSurface(T, Math.min(1, rem));
    if ((readT += dt) > 0.4 && readEl?.isConnected) {
      readT = 0;
      readEl.textContent = surfaceReadout(T.map);
    }
  }

  return {
    state: S,
    section,
    wants: () => S.pick,
    arm,
    click: (h) => (h?.world ? throwAt(h.world) : null),
    throwAt,
    advance,
    tick,
    off,
    /** The stand-in made now (the assistant: Reset before a throw). → the map, or null. */
    ensure: () => ensure()?.map ?? null,
    map: () => T?.map ?? null,
  };
}
