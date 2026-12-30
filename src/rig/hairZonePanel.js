import * as THREE from 'three';
import { HairMask, HAIR_MASK, HAIR_PRESETS, HAIR_PRESET_KEYS, BUILT_IN_ZONES, ZONE_BASES, CREATURE_BUILT_IN, CREATURE_ZONE_BASES, BUILT_IN_LOOK, presetStrokes, strokeDabs, zoneFrame, frameCell, zoneFields, strandsPerCm2, zoneIsRef, zoneFullMask, hasZoneMask } from '../sim/hairMask.js';
import { fromHead } from '../operator/hairBuild.js';
import { softPoints } from '../render/softPoints.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';
import PANEL from '../files/rules/hairZonePanel.json' with { type: 'json' };

/**
 * The Rig's **🌱 Where it grows** block (FEAT-419, WP-HAIRZONE3: stage 3 of docs/plans/history/hair-growth-brushes.md), in the ✂ Groom
 * tab (rig/groomPanel.js) of the sculpt mode, and opened from the 😀 Face tab's 🧔: the hair growth zones (sim/hairMask.js) painted
 * by hand and their properties set. Only the data is edited here: the zones go into his groom (`looks.groom.zones`) as each
 * stroke or slider ends, and his hair is grown again from them by the groom's key (sim/groom.js groomKey takes the zones in).
 *
 *  - **The brush**: 🌱 Grow here (the zone's mask +) and 🪒 Shave (−); Shift with either: back to the zone's default (erase).
 *    Radius ([ and ]), strength, falloff, mirror (his x in the zone's frame: on by default), undo and redo by stroke (every
 *    zone's strokes in one history). The point under the mouse: his head by rig/headBrush.js headPointAt (the ICT head, else
 *    the sculpted head: head-local rest metres) for the head's zones, the sculpt's pick (the bind pose) for the body's.
 *  - **The zones**: the built-in ones (scalp, brows, beard: their fields are the Region's; the body's) and his own (＋ New
 *    zone, from a preset or empty; renamed; ✕), a preset filling its zone, ↺ Zone default (its mask cleared).
 *  - **Its properties** (a zone of his own, the body's): length, density (strands a cm²), clump, curl, lie, thickness, root
 *    darkening, the turn (the body's), the colours at the root and the tip, the flow (a face zone's).
 *  - **The mask shown** while the tool is on: the painted cells as points on his skin (green grown, red shaved; its alpha by
 *    how much), following his head (its bone) or his body (each point by its nearest bone): an overlay, not a material of his.
 *
 * hairZoneBlock(env) → { state, zones() (as saved, or null), select(name), setOn(on), down(ray, { shift }) → bool, move(ray),
 *   up() → cells changed, stroke(name, strokes, { mirror }) (data strokes: a test, a capture), applyPreset(key), newZone(label,
 *   base), renameZone(from, to), removeZone(name), clearZone(name), setProp(key, value, done), setRadius(r), scaleRadius(dir),
 *   undo(), redo(), load(zones) (the zones as saved put back: the Groom tab's one history, WP-BARBER), maskOf(name), draw(box),
 *   close(), overlay }.
 * env: { stored() (the zones as saved), changed(zones, done) (his groom's zones: saved when done), headPick(ray) → { p (head-local),
 *   world } | null, bodyPick(ray) → { p (bind), n, world } | null, ring(hit | null, colour, radius) (the brush's ring), regions()
 *   (the groom's regions resolved: the built-in zones' fields), pickRegion(name) (the Region block on that region), scene, fig,
 *   undo() / redo() (WP-BARBER: the Groom tab's one history for every groom step; given, ↶ ↷ and undo()/redo() are its, and this
 *   block keeps no history of its own), cut({ zone, frame, p, n, world, radius, strength, mirror }) (WP-BARBER: a 🪒 Shave dab: the
 *   hair under it falls off him: rig/groomPanel.js, operator/hairClippings.js), cutEnd() (the stroke's end) }.
 * Its numbers: src/files/rules/hairZonePanel.json (the brush's ranges, the overlay's look) and hairMask.json (the brush's
 * defaults, the zones' ranges).
 *
 * WP-FURBRUSH (the user's answers 657, 693, 698; 2026-12-30):
 *  - **A creature's** (env.kind 'creature': a dog, a horse, any animal on its stand-in, the dog head object): the same block on
 *    its coat, in its rest frame (frame coat; env.bodyPick its pick, env.cell its mask's cell by its size): the built-in **coat**
 *    (shaved away or grown back over the coat its kind has) and zones of its own (base coat: their length, density, clump,
 *    curl, lie, colours); no presets (they are a man's places). Drawn by sim/coatZones.js.
 *  - **The built-in scalp, brows and beard** show the same properties as a zone of his own: length, density, clump, curl, lie
 *    and the colours are its groom Region's (env.setRegion writes them there: one field, one place), thickness and root
 *    darkness its zone's own (hairMask.json builtInLook), baked into its cards as a zone of his own's are.
 */
const RULES = HAIR_MASK;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const REGION_ONLY = new Set(RULES.builtInRegion);
const flipX = (v) => (v ? [-v[0], v[1], v[2]] : v);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A zone's name from what was typed: letters, digits, _ and - (a letter first, the words joined in camel case), 32 at most; '' when nothing is left. */
export function zoneName(s) {
  const t = String(s ?? '')
    .trim()
    .replace(/\s+([A-Za-z0-9])/g, (_, c) => c.toUpperCase())
    .replace(/[^A-Za-z0-9_-]/g, '')
    .replace(/^[^A-Za-z]+/, '')
    .slice(0, 32);
  return NAME_RE.test(t) ? t : '';
}
/** A name not taken by a zone of Z nor a built-in one (a creature's: creature true): base, base2, base3… */
export function freeZoneName(Z, base, creature = false) {
  const n = zoneName(base) || 'zone';
  const taken = (k) => !!Z?.[k] || !!RULES.builtIn[k] || (creature && !!CREATURE_BUILT_IN[k]);
  if (!taken(n)) return n;
  for (let i = 2; ; i++) {
    const k = n.slice(0, 32 - String(i).length) + i;
    if (!taken(k)) return k;
  }
}
/** The zones in the list's order: the head's built-in ones, his own, the body's built-in ones (a creature's: its coat, then its own). */
export function zoneOrder(Z, creature = false) {
  if (creature) return [...Object.keys(CREATURE_BUILT_IN), ...Object.keys(Z ?? {}).filter((k) => !CREATURE_BUILT_IN[k])];
  const head = BUILT_IN_ZONES.filter((k) => RULES.bases[RULES.builtIn[k]].frame === 'head');
  const body = BUILT_IN_ZONES.filter((k) => !head.includes(k));
  return [...head, ...Object.keys(Z ?? {}).filter((k) => !RULES.builtIn[k]), ...body];
}

/* ---------- the mask shown on him (an overlay: points, render/softPoints.js) ---------- */
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();
/** His head's skinning now: the bind pose to the world (the head bone's; his group's without one). */
function headMatrix(fig, out) {
  const b = fig?.bones?.head, sk = fig?.skel;
  const i = sk?.bones?.indexOf(b) ?? -1;
  if (!b || i < 0) return out.copy(fig?.group?.matrixWorld ?? out.identity());
  b.updateWorldMatrix(true, false);
  return out.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]);
}
/** Each bone's bind segment (its joint to its first child's) of a skeleton: [[ax, ay, az, bx, by, bz], …]. */
function boneSegments(sk) {
  const J = sk.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(_m.copy(m).invert()));
  return sk.bones.map((b, i) => {
    const c = b.children.find((x) => sk.bones.includes(x));
    const e = c ? J[sk.bones.indexOf(c)] : J[i];
    return [J[i].x, J[i].y, J[i].z, e.x, e.y, e.z];
  });
}
function nearestBone(S, p) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < S.length; i++) {
    const s = S[i], dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2], l = dx * dx + dy * dy + dz * dz;
    const t = l > 0 ? clamp(((p[0] - s[0]) * dx + (p[1] - s[1]) * dy + (p[2] - s[2]) * dz) / l, 0, 1) : 0;
    const d = (p[0] - s[0] - dx * t) ** 2 + (p[1] - s[1] - dy * t) ** 2 + (p[2] - s[2] - dz * t) ** 2;
    if (d < bd) (bd = d), (best = i);
  }
  return best;
}
/**
 * The overlay: a zone's painted cells as points on his skin. refresh(mask, frame) after a dab; follow() each frame it is
 * drawn (its onBeforeRender): the head's points by his head bone's matrix, the body's each by its nearest bone's.
 */
export function zoneOverlay({ scene = null, fig = null } = {}) {
  const O = PANEL.overlay;
  const geo = new THREE.BufferGeometry();
  const mat = softPoints(new THREE.PointsMaterial({ size: 0.005, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }), { minPx: O.px[0], maxPx: O.px[1], soft: 1.2, key: 'hairZone' });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'hairZoneMask';
  pts.frustumCulled = false;
  pts.renderOrder = 22;
  pts.matrixAutoUpdate = false;
  pts.matrixWorldAutoUpdate = false;
  pts.visible = false;
  pts.userData.overlay = true;
  scene?.add(pts);
  const gC = new THREE.Color(O.grow), sC = new THREE.Color(O.shave);
  let frame = 'head', bind = new Float32Array(0), bone = null, segs = null, segSk = null;
  const follow = () => {
    if (frame === 'head' || !fig?.skel?.bones?.length) {
      headMatrix(fig, pts.matrixWorld);
      return;
    }
    pts.matrixWorld.identity();
    const sk = fig.skel, P = geo.getAttribute('position');
    if (!P || !bone) return;
    const mats = new Map();
    const matOf = (b) => {
      let M = mats.get(b);
      if (!M) {
        sk.bones[b].updateWorldMatrix(true, false);
        mats.set(b, (M = new THREE.Matrix4().multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b])));
      }
      return M;
    };
    for (let i = 0; i < bone.length; i++) {
      _v.set(bind[i * 3], bind[i * 3 + 1], bind[i * 3 + 2]).applyMatrix4(matOf(bone[i]));
      P.array[i * 3] = _v.x;
      P.array[i * 3 + 1] = _v.y;
      P.array[i * 3 + 2] = _v.z;
    }
    P.needsUpdate = true;
  };
  pts.onBeforeRender = () => follow();
  return {
    points: pts,
    get count() {
      return bind.length / 3;
    },
    /** The mask's cells as points (its frame: head, bind). */
    refresh(M, fr = M?.frame ?? 'head') {
      frame = fr;
      const E = M ? M.entries().slice(0, O.max) : [];
      const n = E.length, lift = O.lift[fr] ?? 0, c = RULES.frames.head.centre;
      bind = new Float32Array(n * 3);
      const col = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        let p = E[i].slice(0, 3);
        if (fr === 'head') {
          // (lifted off the skin along the head's centre normal, so the points are not half under it)
          const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], l = Math.hypot(...d) || 1;
          p = fromHead(p.map((x, k) => x + (d[k] / l) * lift));
        }
        bind.set(p, i * 3);
        const v = E[i][3], C = v > 0 ? gC : sC;
        col.set([C.r, C.g, C.b, O.alpha[0] + (O.alpha[1] - O.alpha[0]) * Math.min(1, Math.abs(v))], i * 4);
      }
      if (fr !== 'head' && fig?.skel?.bones?.length) {
        if (segSk !== fig.skel) (segSk = fig.skel), (segs = boneSegments(fig.skel));
        bone = new Uint16Array(n);
        for (let i = 0; i < n; i++) bone[i] = nearestBone(segs, [bind[i * 3], bind[i * 3 + 1], bind[i * 3 + 2]]);
      } else bone = null;
      geo.setAttribute('position', new THREE.BufferAttribute(fr === 'head' ? bind : bind.slice(), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
      geo.setDrawRange(0, n);
      mat.size = frameCell(fr) * O.size;
      follow();
    },
    show(on) {
      pts.visible = !!on;
    },
    dispose() {
      scene?.remove(pts);
      geo.dispose();
      mat.dispose();
    },
  };
}

/* ---------- the block ---------- */
export function hairZoneBlock(env = {}) {
  const B = PANEL.brush;
  // (WP-FURBRUSH: a creature's coat zones, or a man's)
  const creature = env.kind === 'creature';
  const BUILT = creature ? CREATURE_BUILT_IN : RULES.builtIn, BASES = creature ? CREATURE_ZONE_BASES : ZONE_BASES, ZONE0 = creature ? PANEL.creatureZone : PANEL.faceZone;
  const BASE0 = creature ? BASES[0] : 'beard';
  const st = { zone: ZONE0, op: 'grow', on: false, show: true, radius: creature ? RULES.brush.radius.coat : RULES.brush.radius.head, strength: RULES.brush.strength[2], falloff: 'smooth', mirror: true };
  // (each zone's fields as saved, its mask kept apart as a HairMask once touched)
  let Z = JSON.parse(JSON.stringify(env.stored?.() ?? {}));
  const masks = new Map();
  const hist = [], fut = [];
  const isBuiltIn = (k) => !!BUILT[k];
  const zoneOf = (k) => Z[k] ?? { base: BUILT[k] ?? (creature ? BASES[0] : 'beard') };
  const frameOf = (k) => zoneFrame(zoneOf(k));
  const maskOf = (k) => {
    let M = masks.get(k);
    if (!M) {
      const fr = frameOf(k);
      // (a creature's: its zone's own cell, else the one its size gives: env.cell)
      // (WP-CROWDHAIR: a preset's reference made whole to paint on; saved as a mask, made a reference again by normalizeGroom)
      M = zoneIsRef(Z[k]) ? zoneFullMask(Z[k], fr) : HairMask.decode(Z[k]?.mask ?? '', frameCell(fr, Z[k]?.h ?? (creature ? env.cell : null)), fr);
      masks.set(k, M);
    }
    return M;
  };
  const ensure = (k, spec = {}) =>
    (Z[k] ??= {
      base: BUILT[k] ?? (BASES.includes(spec.base) ? spec.base : BASE0),
      ...(creature && Number.isFinite(env.cell) && env.cell > 0 ? { h: env.cell } : {}),
      ...(spec.label ? { label: spec.label } : {}),
      ...(spec.preset ? { preset: spec.preset } : {}),
      ...(spec.props ?? {}),
    });
  /** The zones as saved: each its fields and its mask encoded ({} → null). */
  const zones = () => {
    const out = {};
    for (const [k, z] of Object.entries(Z)) {
      const o = { ...z };
      const M = masks.get(k);
      if (M) {
        const s = M.encode();
        if (s) o.mask = s;
        else delete o.mask;
      }
      out[k] = o;
    }
    return Object.keys(out).length ? out : null;
  };
  const commit = (done = true) => env.changed?.(zones(), done);
  const overlay = zoneOverlay({ scene: env.scene, fig: env.fig });
  const showMask = () => {
    overlay.refresh(st.on && st.show ? maskOf(st.zone) : null, frameOf(st.zone));
    overlay.show(st.on && st.show);
  };
  const radiusRange = (fr = frameOf(st.zone)) => B.radius[fr] ?? B.radius.head;
  const region = (k) => (creature ? null : RULES.builtIn[k]);
  // (WP-BARBER, the user's 699: the ring shown on him where the brush was last as its radius changes: [ and ], the slider)
  let lastHit = null;
  const ringAgain = () => st.on && lastHit && env.ring?.(lastHit, ringColour(st.op), st.radius);
  const setRadius = (r) => {
    const [a, b] = radiusRange();
    st.radius = clamp(r, a, b);
    const i = box?.querySelector?.('[data-id="zoneRadius"]');
    if (i) i.parentNode?.set?.(st.radius * 100);
    ringAgain();
    return st.radius;
  };
  /** The zone brushed now k: the radius its frame's default when the frame changes (head 1 cm, body 4 cm), else kept within its range. */
  const toZone = (k) => {
    const was = frameOf(st.zone);
    st.zone = k;
    setRadius(frameOf(k) !== was ? RULES.brush.radius[frameOf(k)] ?? st.radius : st.radius);
  };
  /** The point under the ray in the picked zone's frame: { p, n?, world: [x, y, z] } or null. */
  const pickAt = (R) => {
    const h = frameOf(st.zone) === 'head' ? env.headPick?.(R) : env.bodyPick?.(R);
    if (!h?.p) return null;
    return { ...h, world: h.world?.isVector3 ? h.world.toArray() : h.world };
  };
  function ringColour(op) {
    return PANEL.ring[op] ?? PANEL.ring.grow;
  }
  let cur = null;
  // (WP-BARBER: a 🪒 Shave dab cuts the hair under it: it falls off him)
  const cutAt = (hit) => cur?.op === 'shave' && env.cut?.({ zone: cur.zone, frame: cur.frame, p: hit.p, n: hit.n, world: hit.world, radius: st.radius, strength: st.strength, mirror: st.mirror });
  /** The open stroke's segment a..b dabbed (mirrored across his x when on). */
  const dabSeg = (a, b, n) => {
    const fr = cur.frame;
    const S = { pts: a === b ? [a] : [a, b], r: st.radius, falloff: st.falloff, ...(fr !== 'head' && Array.isArray(n) ? { n } : {}) };
    const sides = [S];
    if (st.mirror) sides.push({ ...S, pts: S.pts.map(flipX), ...(S.n ? { n: flipX(S.n) } : {}) });
    let k = 0;
    for (const T of sides) for (const D of strokeDabs(T, fr)) k += cur.M.dab(D);
    return k;
  };
  const after = () => {
    showMask();
    readOut();
  };
  const api = {
    state: st,
    zones,
    maskOf,
    overlay,
    get busy() {
      return !!cur;
    },
    /** The zone brushed (a built-in one or his own). */
    select(k) {
      if (!k || (!isBuiltIn(k) && !Z[k])) return false;
      toZone(k);
      showMask();
      draw();
      return true;
    },
    /** The tool on (🌱 Grow here or 🪒 Shave picked) or off: the mask shown while it is on. */
    setOn(on, op = null) {
      st.on = !!on;
      if (op) st.op = op === 'shave' ? 'shave' : 'grow';
      showMask();
    },
    down(R, o = {}) {
      const hit = pickAt(R);
      const op = o.shift ? 'erase' : st.op;
      env.ring?.(hit, ringColour(op), st.radius);
      if (!hit) return false;
      lastHit = hit;
      ensure(st.zone);
      const M = maskOf(st.zone);
      M.begin(op, st.strength);
      cur = { zone: st.zone, M, frame: frameOf(st.zone), last: hit.p, op };
      dabSeg(hit.p, hit.p, hit.n);
      cutAt(hit);
      showMask();
      return true;
    },
    move(R) {
      const hit = pickAt(R);
      env.ring?.(hit, ringColour(cur?.op ?? st.op), st.radius);
      if (hit) lastHit = hit;
      if (!cur || !hit) return;
      const L = cur.last;
      if (Math.hypot(hit.p[0] - L[0], hit.p[1] - L[1], hit.p[2] - L[2]) < st.radius * B.step) return;
      dabSeg(L, hit.p, hit.n);
      cutAt(hit);
      cur.last = hit.p;
      showMask();
    },
    up() {
      if (!cur) return 0;
      const { zone, M } = cur;
      cur = null;
      const ch = M.end();
      env.cutEnd?.();
      if (ch) (hist.push(zone), (fut.length = 0), commit(true));
      after();
      return ch;
    },
    /** Strokes as data (sim/hairMask.js: { pts, n, r, strength, falloff, op, depth, tube }) into a zone: one undo step each. */
    stroke(k, strokes, { mirror = st.mirror, base = null, props = null } = {}) {
      ensure(k, { base, props });
      const M = maskOf(k);
      let ch = 0;
      for (const S of strokes) {
        const c = M.stroke(S, mirror);
        if (c) (hist.push(k), (fut.length = 0), (ch += c));
      }
      if (ch) commit(true);
      after();
      return ch;
    },
    /** A preset (hairMask.json presets) painted into its zone (made from the preset when not there: its base, label, properties). */
    applyPreset(key) {
      const P = presetStrokes(key);
      if (!P) return 0;
      ensure(P.zone, isBuiltIn(P.zone) ? {} : { base: P.base, label: HAIR_PRESETS[key].label, preset: key, props: P.props });
      toZone(P.zone);
      const ch = api.stroke(P.zone, P.strokes, { mirror: P.mirror });
      draw();
      return ch;
    },
    /** A zone of his own, empty: its name from the label (a free one), its base. → its name. */
    newZone(label = '', base = BASE0) {
      const b = BASES.includes(base) ? base : BASE0;
      const k = freeZoneName(Z, label || b, creature);
      Z[k] = { base: b, ...(label.trim() ? { label: label.trim().slice(0, RULES.maxLabel) } : {}), ...(creature && Number.isFinite(env.cell) && env.cell > 0 ? { h: env.cell } : {}) };
      toZone(k);
      commit(true);
      showMask();
      draw();
      return k;
    },
    /** A zone of his own renamed (its strokes' history with it). → the new name, or null (not his own, the name taken or not one). */
    renameZone(from, to) {
      const k = zoneName(to);
      if (!Z[from] || isBuiltIn(from) || !k || k === from || Z[k] || isBuiltIn(k)) return null;
      const next = {};
      for (const [n, z] of Object.entries(Z)) next[n === from ? k : n] = z;
      Z = next;
      if (masks.has(from)) (masks.set(k, masks.get(from)), masks.delete(from));
      for (const H of [hist, fut]) H.forEach((n, i) => n === from && (H[i] = k));
      if (st.zone === from) st.zone = k;
      commit(true);
      draw();
      return k;
    },
    /** His own zone taken away; a built-in one back to its default (its mask cleared, one undo step). */
    removeZone(k) {
      if (isBuiltIn(k)) return api.clearZone(k);
      if (!Z[k]) return 0;
      delete Z[k];
      masks.delete(k);
      for (const H of [hist, fut]) for (let i = H.length - 1; i >= 0; i--) if (H[i] === k) H.splice(i, 1);
      if (st.zone === k) st.zone = ZONE0;
      commit(true);
      after();
      draw();
      return 1;
    },
    /** ↺ Zone default: its mask cleared (one undo step). */
    clearZone(k = st.zone) {
      if (!Z[k] && !masks.has(k)) return 0;
      const ch = maskOf(k).clear();
      if (ch) (hist.push(k), (fut.length = 0), commit(true));
      after();
      return ch;
    },
    /**
     * A property of the zone brushed (null: its base's again); saved when done. (WP-FURBRUSH, the user's 693, 698) A built-in
     * scalp's, brows' or beard's length, density, clump, curl, lie and colours are its groom Region's (env.setRegion), its
     * thickness and root darkness its zone's own.
     */
    setProp(key, v, done = true) {
      const reg = region(st.zone);
      if (reg && RULES.builtInRegion.includes(st.zone) && !BUILT_IN_LOOK.includes(key)) {
        env.setRegion?.(reg, key, v ?? undefined, done);
        if (done) draw();
        return;
      }
      const z = ensure(st.zone);
      if (v === null || v === undefined) delete z[key];
      else z[key] = v;
      commit(done);
      if (done) draw();
    },
    setRadius,
    /** [ and ]: the radius × or ÷ hairZonePanel.json brush.key. */
    scaleRadius: (dir) => setRadius(st.radius * (dir > 0 ? B.key : 1 / B.key)),
    undo() {
      if (env.undo) return !!env.undo();
      const k = hist.pop();
      if (!k) return false;
      if (maskOf(k).undo()) fut.push(k);
      commit(true);
      after();
      return true;
    },
    redo() {
      if (env.redo) return !!env.redo();
      const k = fut.pop();
      if (!k) return false;
      if (maskOf(k).redo()) hist.push(k);
      commit(true);
      after();
      return true;
    },
    /**
     * (WP-BARBER) The zones as saved put back (the Groom tab's one history: a step undone or redone): each zone's fields, its
     * mask decoded into the HairMask it had (the same object: what holds it sees the change); the zone brushed kept when it is there.
     */
    load(zs) {
      if (cur) (cur.M.end(), (cur = null));
      Z = JSON.parse(JSON.stringify(zs ?? {}));
      for (const [k, M] of masks) {
        const D = Z[k]?.mask ? HairMask.decode(Z[k].mask, M.h, M.frame) : zoneIsRef(Z[k]) ? zoneFullMask(Z[k], M.frame) : null;
        M.cells = D ? D.cells : new Map();
        M.undos.length = 0;
        M.redos.length = 0;
        M.ver++;
      }
      hist.length = 0;
      fut.length = 0;
      if (!isBuiltIn(st.zone) && !Z[st.zone]) st.zone = ZONE0;
      after();
      draw();
      return zones();
    },
    draw: (c) => ((box = c), draw()),
    close() {
      if (cur) api.up();
      env.ring?.(null);
      overlay.dispose();
    },
  };

  /* ---------- the block's panel ---------- */
  let box = null, readEl = null;
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const head = (t) => el('div', { className: 'lab', textContent: t });
  const lenShow = (v) => (v < PANEL.len.mmBelow ? (v * 1000).toFixed(1) + ' mm' : (v * 100).toFixed(1) + ' cm');
  function readOut() {
    if (!readEl) return;
    const M = masks.get(st.zone) ?? (hasZoneMask(Z[st.zone]) ? maskOf(st.zone) : null);
    const z = zoneOf(st.zone);
    readEl.textContent = `${z.label ?? st.zone} (${z.base}, ${frameOf(st.zone)} frame): ${M?.size ?? 0} cells painted · ${M ? M.encode().length : 0} B saved`;
  }
  function draw() {
    if (!box) return;
    box.replaceChildren();
    box.dataset.id = 'hairZones';
    readEl = el('div', { className: 'sumbox' });
    readEl.dataset.id = 'zoneRead';
    box.append(readEl);
    // the brush: grow or shave, its radius, strength, falloff, mirror; the mask shown; undo
    const ops = el('div', { className: 'row' });
    ops.append(
      btn('🌱 Grow here', () => (env.tool ? env.tool('grow') : (api.setOn(true, 'grow'), draw())), 'Paint where this zone’s hair grows (Shift: back to its default)', st.on && st.op === 'grow', 'zone-grow'),
      btn('🪒 Shave', () => (env.tool ? env.tool('shave') : (api.setOn(true, 'shave'), draw())), 'Paint where it does not grow (Shift: back to its default)', st.on && st.op === 'shave', 'zone-shave'),
      btn('↶ Undo', () => api.undo(), 'Ctrl+Z (the tool on)', false, 'zoneUndo'),
      btn('↷ Redo', () => api.redo(), 'Ctrl+Y', false, 'zoneRedo'),
    );
    box.append(ops);
    const [rMin, rMax] = radiusRange();
    box.append(rangeRow('Radius (cm)', { value: st.radius * 100, min: rMin * 100, max: rMax * 100, step: 0.05, show: (v) => v.toFixed(2), id: 'zoneRadius', title: '[ and ] change it too' }, (v) => ((st.radius = v / 100), ringAgain())));
    box.append(rangeRow('Strength', { value: st.strength, min: RULES.brush.strength[0], max: RULES.brush.strength[1], step: 0.01, show: (v) => v.toFixed(2), id: 'zoneStrength' }, (v) => (st.strength = v)));
    const fall = el('select');
    fall.dataset.id = 'zoneFalloff';
    for (const k of RULES.brush.falloffs) fall.add(new Option(k, k, false, k === st.falloff));
    fall.addEventListener('change', () => (st.falloff = fall.value));
    const mir = el('input', { type: 'checkbox', checked: st.mirror });
    mir.dataset.id = 'zoneMirror';
    mir.addEventListener('change', () => (st.mirror = !!mir.checked));
    const shw = el('input', { type: 'checkbox', checked: st.show });
    shw.dataset.id = 'zoneShow';
    shw.addEventListener('change', () => ((st.show = !!shw.checked), showMask()));
    box.append(
      el('label', { className: 'sl ag' }, el('span', { textContent: 'Falloff' }), fall),
      el('label', { className: 'sl ag', title: 'Each dab mirrored across his middle (the zone’s frame: his head’s or his body’s)' }, el('span', { textContent: 'Mirror (X)' }), mir),
      el('label', { className: 'sl ag', title: 'The painted cells shown on him while the tool is on (green grown, red shaved)' }, el('span', { textContent: 'Show the mask' }), shw),
    );
    // the zones
    box.append(head('Zones'));
    const zs = el('select');
    zs.dataset.id = 'zoneList';
    for (const k of zoneOrder(Z, creature)) {
      const z = zoneOf(k), n = masks.get(k)?.size ?? (hasZoneMask(z) ? maskOf(k).size : 0);
      zs.add(new Option(`${z.label ?? k}${isBuiltIn(k) ? '' : ' ★'} · ${z.base}${n ? ` · ${n} painted` : ''}`, k, false, k === st.zone));
    }
    zs.addEventListener('change', () => api.select(zs.value));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Zone' }), zs));
    // a preset into its zone; a new zone of his own
    // (a man's places: none on a creature's coat)
    if (!creature) {
      const ps = el('select');
      ps.dataset.id = 'zonePreset';
      ps.add(new Option('Preset…', ''));
      for (const k of HAIR_PRESET_KEYS) ps.add(new Option(`${HAIR_PRESETS[k].label} (${HAIR_PRESETS[k].zone})`, k));
      ps.addEventListener('change', () => ps.value && api.applyPreset(ps.value));
      box.append(el('label', { className: 'sl ag', title: 'A named area painted into its zone (a goatee, sideburns, a receding hairline…): made when not there' }, el('span', { textContent: 'Fill from a preset' }), ps));
    }
    const nm = el('input', { type: 'text', placeholder: 'name', size: 10 });
    nm.dataset.id = 'zoneNewName';
    const nb = el('select');
    nb.dataset.id = 'zoneNewBase';
    for (const b of BASES) nb.add(new Option(b, b, false, b === BASE0));
    const row = el('div', { className: 'row' });
    row.append(btn('＋ New zone', () => api.newZone(nm.value, nb.value), creature ? 'An empty zone of its own, drawn as its coat with its own length, density and colours' : 'An empty zone of his own, drawn as its base’s hair', false, 'zoneNew'), nm, nb);
    box.append(row);
    const zrow = el('div', { className: 'row' });
    zrow.append(btn('↺ Zone default', () => (api.clearZone(), draw()), 'Its painting cleared: the formula’s alone (a zone of his own: none)', false, 'zoneClear'));
    if (!isBuiltIn(st.zone) && Z[st.zone]) {
      const rn = el('input', { type: 'text', value: st.zone, size: 10, title: 'Rename' });
      rn.dataset.id = 'zoneRename';
      rn.addEventListener('change', () => api.renameZone(st.zone, rn.value) ?? (rn.value = st.zone));
      zrow.append(rn, btn('✕', () => api.removeZone(st.zone), 'Take this zone away', false, 'zoneRemove'));
    }
    box.append(zrow);
    // its properties
    const k = st.zone, z = zoneOf(k);
    if (creature && isBuiltIn(k)) {
      // (a creature's coat: its length, density and colours its regions' by part; the paint shaves it or grows it back)
      box.append(el('p', { className: 'hint', textContent: 'The coat’s length, density and colours are its Regions’ (below); its mask here shaves it away or grows it back. A zone of its own has its own.' }));
    } else {
      const F = zoneFields(k, z, env.regions?.() ?? {});
      // (WP-FURBRUSH, the user's 693, 698: a built-in scalp, brows or beard the same properties as a zone of his own; its length, density,
      // clump, curl, lie and colours its Region's, so the Region block and this one show the same)
      if (REGION_ONLY.has(k)) {
        box.append(el('p', { className: 'hint', textContent: `The ${k}’s length, density, clump, curl, lie and colours are its Region’s (set here or below); its thickness and root darkness its zone’s; its mask says where it grows over its formula.` }));
        if (env.pickRegion) box.append(el('div', { className: 'row' }, btn(`Region: ${k}`, () => env.pickRegion(k), 'The Region block on this one', false, 'zoneRegion')));
      }
      const RG = (key) => (key === 'len' ? RULES.bases[z.base]?.len ?? [0, 0.08] : RULES.props[key] ?? [0, 1]);
      box.append(head(`Its hair (${z.base})`));
      const [l0, l1] = RG('len');
      box.append(rangeRow('Length', { value: F.len ?? 0, min: l0, max: l1, step: (l1 - l0) / 400, show: lenShow, id: 'zone-len', commit: true }, (v, done) => api.setProp('len', v, done)));
      box.append(rangeRow('Density', { value: F.dens ?? 0, min: 0, max: 1, step: 0.01, show: (v) => `${v.toFixed(2)} · ${strandsPerCm2(z.base, v)}/cm²`, id: 'zone-dens', commit: true }, (v, done) => api.setProp('dens', v, done)));
      for (const [key, label] of [['clump', 'Clump'], ['curl', 'Curl / wave'], ['lie', 'Lie (flat)'], ['thick', 'Thickness ×'], ['rootDark', 'Root darkness'], ...(z.base === 'body' ? [['turn', 'Turn (its lie)']] : [])]) {
        const [a, b] = RG(key);
        box.append(rangeRow(label, { value: F[key] ?? 0, min: a, max: b, step: 0.01, show: (v) => v.toFixed(2), id: 'zone-' + key, commit: true }, (v, done) => api.setProp(key, v, done)));
      }
      for (const [key, label] of [['root', 'Root colour'], ['tip', 'Tip colour']]) {
        const c = el('input', { type: 'color', value: F[key] ?? '#3a2a1c' });
        c.dataset.id = 'zone-' + key;
        c.addEventListener('change', () => api.setProp(key, c.value));
        box.append(el('label', { className: 'sl ag' }, el('span', { textContent: label + (z[key] ? '' : ' (his hair’s)') }), c));
      }
      if (z.base === 'beard' && !REGION_ONLY.has(k)) {
        const fl = el('select');
        fl.dataset.id = 'zone-flow';
        for (const f of RULES.flows) fl.add(new Option(f === 'beard' ? 'the beard’s flow' : 'the comb’s', f, false, f === (z.flow ?? 'beard')));
        fl.addEventListener('change', () => api.setProp('flow', fl.value));
        box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Flow' }), fl));
      }
      box.append(el('div', { className: 'row' }, btn('↺ Its base’s hair', () => {
        if (REGION_ONLY.has(k)) for (const key of ['len', 'dens', 'clump', 'curl', 'lie', 'root', 'tip']) env.setRegion?.(region(k), key, undefined, true);
        for (const key of ['len', 'dens', 'clump', 'curl', 'lie', 'thick', 'rootDark', 'turn', 'root', 'tip', 'flow']) delete ensure(k)[key];
        commit(true);
        draw();
      }, REGION_ONLY.has(k) ? 'Its Region and its look back to the style’s' : 'Its properties back to its base’s', false, 'zonePropsReset')));
    }
    readOut();
  }
  return api;
}
