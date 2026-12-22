/**
 * The spell hall's film (PLAN3 DW) as a film script (cinema/filmScript.js, PLAN3 DO): a beat per node
 * of the Magic branch, made from the skill tree when it plays (so a spell added to ai/skills.js is
 * in it by itself), each: the hall put back as it was (its enter), a caption naming the spell and its
 * node, what the spell needs set up, the cast at its target (spellRules.js), a second act (a throw, a
 * toss), time to watch it work and end; its camera over his shoulder at the target and on it, the
 * sky for the weather. Then the end: the hall is yours to walk.
 *
 * The film is data (beats, cues, shots), as the editor's film pane shows and edits it (scene.film); a
 * film saved with the scene keeps its beats, and a node of the tree with no beat in it gets its own
 * (spellFilm(saved)). It names no hook (FEAT-205, PLAN3 HE): what the hall does is the generic script
 * action { act: 'spell', op, spell?, then?, at?, yaw? } registered here (filmScript.js registerFilmActions),
 * op one of SPELL_OPS: reset (the hall put back), prep (what a rule needs set up), cast, then (its second
 * act: a throw, a toss, a pass-through act), handOver (the game begins at at: [x, z] on the hall's floor).
 *
 *   spellFilm(saved?)   the film's data
 *   SPELL_OPS           reset, prep, cast, then, handOver
 *   spellScript(film)   the film hydrated for the director (cinema/filmDirector.js, cinema/spellActions.js)
 */
import { hydrateFilm, registerFilmActions } from './filmScript.js';
import { reset, castNow, throwHeld, toss, at, shootFrom, throwStone } from './spellActions.js';
import { HALL, magicNodes, ruleOf, TARGETS } from './spellRules.js';

/** The ground's top in the court (the paving): the shots' heights over it. */
const G = HALL.ground;
const r2 = (v) => Math.round(v * 100) / 100;
const P = (v) => v.map(r2);
const norm2 = (x, z) => {
  const L = Math.hypot(x, z) || 1;
  return [x / L, z / L];
};

/** Where a target is as the film begins (for its cameras: data, not the world's). */
function staticPoint(name) {
  if (Array.isArray(name)) return name;
  const T = TARGETS[name];
  if (!T) return [HALL.brutes.brute2[0], G + 1, HALL.brutes.brute2[1]];
  if (T.man) {
    const xz = HALL.brutes[T.man] ?? HALL.apprentices[T.man] ?? HALL.mark;
    return [xz[0], G + (T.up ?? 1.2), xz[1]];
  }
  if (T.body) {
    const xz = HALL.props[T.body] ?? HALL.mark;
    return [xz[0], G + 0.6, xz[1]];
  }
  if (T.men) {
    const ps = T.men.map((id) => HALL.brutes[id]);
    return [ps.reduce((a, p) => a + p[0], 0) / ps.length, G + (T.up ?? 1), ps.reduce((a, p) => a + p[1], 0) / ps.length];
  }
  return [T.at[0], G + (T.up ?? 0) + (T.up ? 0 : 0.8), T.at[1]];
}

/** The beat's cameras (shots) by its rule. */
function shotsOf(R) {
  const M = [HALL.mark[0], G, HALL.mark[1]];
  const after = R.castAt + 0.6;
  if (R.shot === 'sky') {
    return [
      { at: 0, cam: 'static', name: 'the court, the sky over it', pos: P([M[0] + 2, G + 1.5, 25.2]), look: P([M[0] - 1, G + 6.5, 6]), lens: { fov: 62 } },
      { at: R.castAt + 3.5, cam: 'move', name: 'the hall in its weather', from: P([31, G + 3, 25]), to: P([29, G + 7, 27]), look: P([16, G + 1.5, 11]), dur: R.watch, lens: { fov: 58 } },
    ];
  }
  if (R.shot === 'wall') {
    // (the pass-through: over his shoulder at the wall, then from the side as he goes in, from the far side as he comes out)
    const W = staticPoint(R.target);
    const F = R.from ?? HALL.mark;
    return [
      { at: 0, cam: 'static', name: 'over his shoulder at the wall', pos: P([F[0] + 1.4, G + 2, F[1] + 3]), look: P([W[0], G + 1.1, W[2]]), lens: { fov: 50 } },
      { at: after, cam: 'static', name: 'the wall turned fluid', pos: P([W[0] + 3.6, G + 1.7, W[2] + 3.2]), look: P([W[0] - 0.2, G + 1.1, W[2] - 0.2]), lens: { fov: 46 } },
      { at: R.castAt + 4.4, cam: 'static', name: 'out the far side', pos: P([W[0] + 3.4, G + 1.8, W[2] - 3.6]), look: P([W[0] - 0.2, G + 1.1, W[2] - 0.4]), lens: { fov: 50 } },
      { at: R.castAt + 6.3, cam: 'static', name: 'a round and a stone through it', pos: P([W[0] + 4.2, G + 1.6, W[2] + 2.2]), look: P([W[0] - 0.4, G + 1.2, W[2] - 0.2]), lens: { fov: 50 } },
      { at: R.castAt + R.watch - 4, cam: 'static', name: 'it sets again', pos: P([W[0] + 2.6, G + 1.6, W[2] + 3.4]), look: P([W[0], G + 1.1, W[2]]), lens: { fov: 46 } },
    ];
  }
  const T = R.self || R.shot === 'self' ? (R.target ? staticPoint(R.target) : [M[0], G + 1, M[2]]) : staticPoint(R.tk ?? R.target ?? 'brutes');
  if (R.shot === 'self') {
    return [
      { at: 0, cam: 'static', name: 'the magician', pos: P([M[0] + 3.2, G + 1.9, M[2] + 4.2]), look: P([M[0], G + 1.3, M[2] - 0.5]), lens: { fov: 44 } },
      { at: after, cam: 'static', name: 'round him', pos: P([M[0] + 6.5, G + 3.4, M[2] + 7.5]), look: P([(M[0] + T[0]) / 2, G + 1, (M[2] + T[2]) / 2]), lens: { fov: 50 } },
    ];
  }
  const [dx, dz] = norm2(T[0] - M[0], T[2] - M[2]);
  const side = [-dz, dx];
  const D = Math.hypot(T[0] - M[0], T[2] - M[2]);
  const back = Math.max(2.8, Math.min(4.5, D * 0.35));
  // the second shot: across, from the side the camera of the first is on, far enough to have it all
  // the second shot: on what it does, from a corner off his line (the side nearer the court's middle: inside the
  // hall), far enough to have it all (a throw: from where it starts to where it lands; a zone: from outside it)
  const thrown = R.throwAt ? staticPoint(R.throwAt) : null;
  const L2 = thrown ? [(T[0] + thrown[0]) / 2, G + 1, (T[2] + thrown[2]) / 2] : T;
  const span = thrown ? Math.hypot(T[0] - thrown[0], T[2] - thrown[2]) : 0;
  const off = thrown ? Math.max(9, span * 0.75) : Math.max(8.5, Math.min(12, D * 0.6 + 5));
  const corner = (s) => norm2(dx + side[0] * s, dz + side[1] * s);
  const at2 = (s) => { const [ux, uz] = corner(s); return [L2[0] - ux * off, L2[2] - uz * off]; };
  const mid = [18, 13];
  const [cx, cz] = [1, -1].map(at2).sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1]))[0];
  const up = R.lookUp ?? 0;
  return [
    { at: 0, cam: 'static', name: 'over his shoulder', pos: P([M[0] - dx * back + side[0] * 1.3, G + 2.2, M[2] - dz * back + side[1] * 1.3]), look: P([(M[0] + T[0]) / 2, G + 1.2, (M[2] + T[2]) / 2]), lens: { fov: 50 } },
    { at: after, cam: 'static', name: 'on its target', pos: P([cx, G + 3.4 + up / 2, cz]), look: P([L2[0], G + 1.1 + up / 2, L2[2]]), lens: { fov: 55 } },
  ];
}

/** A generic action of the hall (SPELL_OPS, by op). */
const hook = (op, args = {}) => ({ act: 'spell', op, ...args });
/** Where the game begins at the film's end: the hall's floor, south of the mark, facing into the hall. */
const HAND_OVER = () => [{ act: 'spell', op: 'handOver', at: [HALL.mark[0], 24], yaw: Math.PI }];
/** How the director plays it (cinema/filmDirector.js; headless, cinema/filmStage.js runFilm): its seed, the world stepped at its own dt within each step, the hall built before a jump, the cast left to the zones of magic. */
const DIRECTOR = { seed: 2412, substep: true, build: true, magic: true };

/** One beat: a node of the Magic branch cast. */
export function spellBeat(node, k, n) {
  const R = ruleOf(node.id);
  const dur = r2(R.castAt + R.watch);
  const cues = [{ at: 0.3, do: [{ act: 'caption', text: `${k}/${n} · ${node.label} — Magic › ${node.id} (tier ${node.tier}${node.requires.length ? `, after ${node.requires.join(', ')}` : ''})` }] }];
  if (R.prep) cues.push({ at: R.prepAt ?? 0.5, do: [hook('prep', { spell: node.id })] });
  cues.push({ at: R.castAt, do: [hook('cast', { spell: node.id })] });
  if (R.then) cues.push({ at: r2(R.castAt + (R.after ?? 2)), do: [hook('then', { spell: node.id })] });
  for (const X of R.also ?? []) cues.push({ at: r2(R.castAt + X.after), do: [hook('then', { spell: node.id, then: X.then })] });
  return { id: `spell:${node.id}`, title: node.label, dur, enter: [hook('reset', { spell: node.id })], cues, shots: shotsOf(R) };
}

function introBeat(n) {
  return {
    id: 'intro',
    title: 'The spell hall',
    dur: 7,
    enter: [hook('reset')],
    cues: [{ at: 0.6, do: [{ act: 'caption', text: `The spell hall: the ${n} spells of the Magic branch, one after the other` }] }],
    shots: [{ at: 0, cam: 'move', name: 'the hall', from: P([34, G + 8, 31]), to: P([27, G + 4, 27.5]), look: P([18, G + 0.6, 13]), dur: 7, lens: { fov: 55 } }],
  };
}
function endBeat(n) {
  return {
    id: 'end',
    title: 'The hall is yours',
    dur: 5,
    enter: [hook('reset')],
    cues: [{ at: 0.4, do: [{ act: 'caption', text: `All ${n} spells cast. The hall is yours to walk.` }] }],
    shots: [{ at: 0, cam: 'move', name: 'the hall at the end', from: P([18, G + 3, 27]), to: P([18, G + 7.5, 31]), look: P([18, G + 0.6, 12]), dur: 5, lens: { fov: 55 } }],
  };
}

/**
 * The film's data: from the tree as it is now; over a film saved with the scene (its beats as they
 * are, in its order), the tree's nodes it has no beat for added before its end, beats of spells no
 * longer in the tree left out.
 */
export function spellFilm(saved = null) {
  const nodes = magicNodes();
  const n = nodes.length;
  const fresh = [introBeat(n), ...nodes.map((N, k) => spellBeat(N, k + 1, n)), endBeat(n)];
  if (!saved?.beats?.length) return { hooks: 'spellHall', handOver: HAND_OVER(), director: DIRECTOR, beats: fresh };
  const ids = new Set(nodes.map((N) => `spell:${N.id}`));
  const beats = saved.beats.filter((B) => !String(B.id).startsWith('spell:') || ids.has(B.id));
  const have = new Set(beats.map((B) => B.id));
  const missing = fresh.filter((B) => !have.has(B.id));
  const end = beats.findIndex((B) => B.id === 'end');
  beats.splice(end < 0 ? beats.length : end, 0, ...missing.filter((B) => B.id !== 'intro' && B.id !== 'end'));
  if (!have.has('intro')) beats.unshift(missing.find((B) => B.id === 'intro'));
  if (!have.has('end')) beats.push(missing.find((B) => B.id === 'end'));
  // (a film saved before its hooks became actions: its hand-over the action's)
  const handOver = !saved.handOver || saved.handOver.hook ? HAND_OVER() : saved.handOver;
  return { hooks: 'spellHall', director: DIRECTOR, ...saved, handOver, beats: beats.map(unhook) };
}

/** A beat saved while the hall's acts were hooks ({ act: 'hook', name }): its actions the generic ones. */
function unhook(B) {
  const fix = (v) => (Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? (v.act === 'hook' && SPELL_OPS[v.name] ? (({ act, name, ...a }) => ({ act: 'spell', op: name, ...a }))(v) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))) : v);
  return fix(B);
}

// ---------------------------------------------------------------- the film's code (by name)

/** What a rule's prep sets up. */
export const PREPS = {
  /** A grey, misty sky (for the clear sky to clear). */
  overcast: (I) => I.weather({ clouds: 1, cloudKind: 'stratus', sunshine: 0.12, fog: 0.35, rain: 2, humidity: 0.92 }),
  /** A heavy zone on the brutes, to dispel. */
  zoneFirst: (I) => castNow(I, 'heavy', { target: 'brutes' }),
  /** The brutes walking west across where the zone will be. */
  walkBrutes: (I) => {
    for (const id of ['brute1', 'brute2', 'brute3']) {
      const e = I.man(id);
      if (e) I.walk(id, [[e.p[0] - 5.5, e.p[1], e.p[2]]], { speed: 1.1, anim: 'idle' });
    }
  },
  /** His apprentices walking round him, twice. */
  circleApprentices: (I) => {
    const c = at(I, HALL.mark);
    ['ada', 'bo'].forEach((id, j) => {
      const pts = [];
      for (let k = 1; k <= 16; k++) {
        const a = Math.PI * (j + k / 4);
        pts.push([c[0] + Math.cos(a) * 2.2, c[1], c[2] + Math.sin(a) * 2.2]);
      }
      I.walk(id, pts, { speed: 1.2, anim: 'idle' });
    });
  },
};

/** The pass-through's acts (sim/passThrough.js): through the stone wall's doorway and out the far side; a round and a stone through it. */
const W0 = () => [HALL.walls.stone[0], HALL.walls.stone[1]];
export const PASS_ACTS = {
  /** He walks into the fluid wall and out of its north face, a step aside (out of the round's way). */
  walkThrough: (I) => {
    const [x, z] = W0();
    I.walk('magus', [at(I, [x, z + 1.0]), at(I, [x, z - 1.4]), at(I, [x + 1.6, z - 2.2])], { speed: 1.1, anim: 'idle' });
  },
  /** A rifle round from the court through the doorway (a ring in, a ring out: sim/wounds.js shoot). */
  shootThrough: (I) => {
    const [x, z] = W0();
    const g = at(I, [x - 0.15, z + 5.5], 1.25);
    shootFrom(I, g, [0.0, -0.005, -1], { weapon: 'rifle', range: 20 });
  },
  /** A stone thrown through it, slowed in it (sim/explosions.js). */
  throwThrough: (I) => {
    const [x, z] = W0();
    throwStone(I, at(I, [x + 0.25, z + 3.2], 1.5), [0, 2.2, -7.5]);
  },
};

export const SPELL_OPS = {
  reset(I, a = {}) {
    reset(I, a.spell ?? null);
  },
  prep(I, a = {}) {
    const R = ruleOf(a.spell);
    PREPS[R.prep]?.(I, R);
  },
  cast(I, a = {}) {
    castNow(I, a.spell);
  },
  then(I, a = {}) {
    const R = ruleOf(a.spell);
    const then = a.then ?? R.then;
    if (then === 'throw') throwHeld(I, R.throwAt);
    else if (then === 'toss') toss(I);
    else PASS_ACTS[then]?.(I, R);
  },
  handOver(I, a = {}) {
    I.stage.handOver?.({ p: at(I, a.at ?? [HALL.mark[0], 24]), yaw: a.yaw ?? Math.PI });
  },
};
registerFilmActions({ spell: (I, a) => SPELL_OPS[a.op]?.(I, a) });

/** The film hydrated for the director (a saved film: its beats kept, the tree's new nodes added). */
export function spellScript(film = null) {
  return hydrateFilm(spellFilm(film));
}
