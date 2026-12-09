/**
 * Martial arts (PLAN3 FB; TODO item 34): the tricking kicks, capoeira and kung fu as moves of the
 * one close-combat table (ai/closeCombat.js CLOSE spreads MARTIAL in: the same odds, counters,
 * landing and anatomy as PLAN3 ES's disarms and takedowns). Pure data and the picking of them; no
 * three.js, no import of ai/closeCombat.js (it imports this).
 *
 *  - Tricking (the kung-fu tree's `tricking` node): the tornado kick, the 540, the butterfly kick,
 *    the 360 hook. Spinning, in the air for `air` ([from, to] s of the clip): the hardest blows
 *    there are, and for that time he stands on nothing (STANCE.air): anything that reaches him puts
 *    him down, and a miss leaves him open for `open` s (and, short of skill, on the floor).
 *  - Capoeira (its own discipline): the ginga (a stance that never stands still), the aú (a
 *    cartwheel off the line), the esquiva (under a blow at the head), the martelo and the armada
 *    (standing kicks), the meia lua de compasso (a spinning heel with both hands on the floor: a
 *    tripod, hard to topple, the head low), the rasteira (a sweep of the leg a man stands on: all
 *    but sure against one on one leg or in the air).
 *  - Kung fu (the kung-fu tree's new nodes): the horse stance (wide and low: the widest base), the
 *    palm strike (it drives him back), chain punches, the side kick and the crescent kick, the low
 *    spinning sweep, the deflecting block (tan sao: a punch turned aside and answered).
 *
 * Fields beyond CLOSE's: art; v (m/s, the foot's or the hand's speed into the part: the anatomy's
 * blow, sim/flung.js flungHit); down (the chance a clean hit drops a man square on his feet; more
 * off balance); air ([from, to] s in the air); spin (turns); low (hands on the floor: a wide base);
 * open (s open after a miss); hits (s: the blows of a chain); move (m sideways: the aú).
 */
export const ARTS = { tricking: 'Tricking', capoeira: 'Capoeira', kungfu: 'Kung fu' };

export const MARTIAL = {
  // tricking
  tornadoKick: { label: 'Tornado kick (360 round kick)', art: 'tricking', kind: 'kick', limb: 'foot', dur: 0.95, hit: 0.52, reach: [0.85, 1.55], dmg: 17, stun: 1.1, zone: 'head', v: 7.5, down: 0.45, base: 0.62, node: 'tricking', air: [0.3, 0.62], spin: 1, open: 0.7 },
  kick540: { label: '540 kick', art: 'tricking', kind: 'kick', limb: 'foot', dur: 1.15, hit: 0.6, reach: [0.9, 1.6], dmg: 22, stun: 1.5, zone: 'head', v: 8.5, down: 0.6, base: 0.55, node: 'tricking', air: [0.3, 0.82], spin: 1.5, open: 0.9 },
  butterflyKick: { label: 'Butterfly kick', art: 'tricking', kind: 'kick', limb: 'foot', dur: 1.0, hit: 0.5, reach: [0.8, 1.5], dmg: 13, stun: 0.9, zone: 'torso', v: 7, down: 0.3, base: 0.6, node: 'tricking', air: [0.28, 0.7], spin: 1, open: 0.7 },
  hook360: { label: '360 hook kick', art: 'tricking', kind: 'kick', limb: 'foot', dur: 0.9, hit: 0.5, reach: [0.85, 1.55], dmg: 16, stun: 1.1, zone: 'head', v: 7.5, down: 0.45, base: 0.6, node: 'tricking', air: [0.32, 0.56], spin: 1, open: 0.7 },
  // capoeira
  ginga: { label: 'Ginga (capoeira: the sway)', art: 'capoeira', kind: 'stance', dur: 1.4, node: 'ginga' },
  au: { label: 'Aú (cartwheel off the line)', art: 'capoeira', kind: 'evade', dur: 0.9, move: 1.5, evade: [0.12, 0.75], node: 'au' },
  esquiva: { label: 'Esquiva (under the blow)', art: 'capoeira', kind: 'counter', dur: 0.7, against: ['jab', 'cross', 'hook', 'roundKick', 'martelo', 'armada', 'meiaLua', 'tornadoKick', 'kick540', 'hook360', 'crescentKick', 'chainPunch'], node: 'esquiva' },
  martelo: { label: 'Martelo (capoeira: the hammer kick)', art: 'capoeira', kind: 'kick', limb: 'foot', dur: 0.6, hit: 0.28, reach: [0.8, 1.4], dmg: 11, stun: 0.6, zone: 'head', v: 6.5, down: 0.2, base: 0.78, node: 'capoeiraKicks', oneLeg: true, open: 0.3 },
  armada: { label: 'Armada (capoeira: the spinning crescent)', art: 'capoeira', kind: 'kick', limb: 'foot', dur: 0.85, hit: 0.46, reach: [0.85, 1.5], dmg: 13, stun: 0.8, zone: 'head', v: 7, down: 0.3, base: 0.68, node: 'capoeiraKicks', oneLeg: true, spin: 1, open: 0.5 },
  meiaLua: { label: 'Meia lua de compasso', art: 'capoeira', kind: 'kick', limb: 'foot', dur: 1.0, hit: 0.56, reach: [0.9, 1.7], dmg: 20, stun: 1.4, zone: 'head', v: 8.2, down: 0.55, base: 0.58, node: 'compasso', low: true, spin: 1, open: 0.6 },
  rasteira: { label: 'Rasteira (capoeira: the sweep)', art: 'capoeira', kind: 'sweep', limb: 'foot', dur: 0.8, hit: 0.4, reach: [0.6, 1.45], dmg: 4, stun: 2.2, zone: 'legs', v: 5, base: 0.45, node: 'rasteira', low: true, open: 0.5 },
  // kung fu
  horseStance: { label: 'Horse stance (ma bu)', art: 'kungfu', kind: 'stance', dur: 1.6, node: 'horseStance' },
  palmStrike: { label: 'Palm strike', art: 'kungfu', kind: 'strike', limb: 'hand', dur: 0.55, hit: 0.24, reach: [0.4, 1.05], dmg: 10, stun: 0.7, zone: 'torso', v: 6, push: 0.9, base: 0.82, node: 'palmStrikes', open: 0.25 },
  chainPunch: { label: 'Chain punches', art: 'kungfu', kind: 'strike', limb: 'hand', dur: 0.9, hit: 0.5, hits: [0.2, 0.35, 0.5], reach: [0.35, 0.95], dmg: 13, stun: 0.9, zone: 'head', v: 4.6, down: 0.15, base: 0.8, node: 'palmStrikes', open: 0.3 },
  sideKick: { label: 'Side kick', art: 'kungfu', kind: 'kick', limb: 'foot', dur: 0.7, hit: 0.32, reach: [0.9, 1.6], dmg: 13, stun: 0.7, zone: 'torso', v: 7, push: 1.1, base: 0.75, node: 'kungfuKicks', oneLeg: true, open: 0.4 },
  crescentKick: { label: 'Crescent kick', art: 'kungfu', kind: 'kick', limb: 'foot', dur: 0.75, hit: 0.36, reach: [0.8, 1.4], dmg: 10, stun: 0.6, zone: 'head', v: 6, down: 0.15, base: 0.72, node: 'kungfuKicks', oneLeg: true, open: 0.4 },
  dragonSweep: { label: 'Low spinning sweep (sao tui)', art: 'kungfu', kind: 'sweep', limb: 'foot', dur: 0.9, hit: 0.46, reach: [0.7, 1.6], dmg: 5, stun: 2.4, zone: 'legs', v: 6, base: 0.5, node: 'kungfuSweeps', low: true, spin: 1, open: 0.6 },
  tanSao: { label: 'Deflecting block (tan sao)', art: 'kungfu', kind: 'counter', dur: 0.6, against: ['jab', 'cross', 'hook', 'uppercut', 'palmStrike', 'chainPunch'], node: 'kungfuBlocks' },
};
/** The node each belongs to → its discipline in the tree (ai/skills.js). */
export const MARTIAL_NODE_DISC = { tricking: 'kungfu', horseStance: 'kungfu', palmStrikes: 'kungfu', kungfuKicks: 'kungfu', kungfuSweeps: 'kungfu', kungfuBlocks: 'kungfu', ginga: 'capoeira', au: 'capoeira', esquiva: 'capoeira', capoeiraKicks: 'capoeira', compasso: 'capoeira', rasteira: 'capoeira' };
/** What the counters of the arts do to the man whose blow they beat (ai/closeCombat.js BACK). */
export const MARTIAL_BACK = {
  esquiva: { down: false, stun: 0.45, react: null, dmg: 0, whiffed: true },
  tanSao: { down: false, stun: 0.6, react: 'hitBody', dmg: 3 },
};
/** The base of his stance (m, the half-width) in what the arts add (ai/closeCombat.js STANCE). */
export const MARTIAL_STANCE = { air: 0.02, ginga: 0.24, horse: 0.42, low: 0.34 };
/** Kicks of these a man with the counter can catch (ai/closeCombat.js catchKick): the standing ones. */
export const CATCHABLE = Object.keys(MARTIAL).filter((k) => MARTIAL[k].kind === 'kick' && MARTIAL[k].oneLeg);

/** Is he in the air with it now (the move he is making)? */
export function inAir(m, now = 0) {
  const M = MARTIAL[m?.anim];
  if (!M?.air || m.animT == null) return false;
  const t = now - m.animT;
  return t >= M.air[0] && t <= M.air[1];
}
/** Mid-move on nothing or on one leg, turning: anything that lands puts him down. */
export function midMove(m, now = 0) {
  const M = MARTIAL[m?.anim];
  if (!M || (m.animUntil ?? -Infinity) <= now) return false;
  return inAir(m, now) || (!!M.oneLeg && !!M.spin && now - (m.animT ?? now) < M.hit + 0.1);
}
/** Out of the line of a blow now (the aú under way)? */
export const evading = (m, now = 0) => (m?.ccEvadeUntil ?? -Infinity) > now && now >= (m.ccEvadeFrom ?? -Infinity);

/** The arts' nodes he has been taught: only a man with a tree of his own (a soldier with none boxes as before). */
export function artNodes(m) {
  const s = m?.skills;
  if (!s) return null;
  if (m._artOf !== s) {
    m._artOf = s;
    const have = [...(s instanceof Set ? s : s)].filter((n) => MARTIAL_NODE_DISC[n]);
    m._artSet = have.length ? new Set(have) : null;
  }
  return m._artSet;
}
/** The stance he keeps between exchanges: the ginga, the horse stance, else the boxer's guard. */
export function idleStance(m) {
  const A = artNodes(m);
  return A?.has('ginga') ? 'ginga' : A?.has('horseStance') ? 'horseStance' : 'guard';
}

const ONE_LEG = /Kick$|^martelo$|^armada$|^kick540$|^hook360$/;
/**
 * Which move of the arts m makes on foe, d m away (ctx: now, rand, judgement 0..1, foeDown, foeDazed,
 * foeGuard: his block up, foeBusy: the move he is in the middle of, its name): null for none. By
 * the situation:
 *  - he is on one leg or in the air (mid-kick): sweep the leg he stands on;
 *  - he is dazed or rocked: the big spinning kicks (he cannot answer them);
 *  - his guard is up: the palm that drives him back through it, the side kick;
 *  - close in: chain punches, the palm; a capoeirista wheels out (the aú) to make room;
 *  - at a kick's distance: the standing kicks; now and then (the less his judgement, the oftener) a
 *    spinning one thrown cold, which a ready man answers.
 */
export function pickMartial(m, foe, d, ctx = {}) {
  const A = artNodes(m);
  if (!A || ctx.foeDown) return null;
  const rand = ctx.rand ?? Math.random;
  const may = (k) => A.has(MARTIAL[k].node) && d >= MARTIAL[k].reach[0] && d <= MARTIAL[k].reach[1];
  const any = (L, p = 1) => {
    const c = L.filter(may);
    return c.length && rand() < p ? c[Math.floor(rand() * c.length)] : null;
  };
  let k;
  if (ctx.foeBusy && (ONE_LEG.test(ctx.foeBusy) || MARTIAL[ctx.foeBusy]?.air) && (k = any(['rasteira', 'dragonSweep'], 0.85))) return k;
  if (ctx.foeDazed && (k = any(['kick540', 'meiaLua', 'tornadoKick', 'hook360', 'butterflyKick'], 0.75))) return k;
  if (ctx.foeGuard && (k = any(['palmStrike', 'sideKick', 'rasteira'], 0.6))) return k;
  if (d < 0.75 && A.has('au') && rand() < 0.3) return 'au';
  if (d < 1.0 && (k = any(['chainPunch', 'palmStrike'], 0.6))) return k;
  // (cold: a spinning kick at a man on his feet and ready: poor judgement)
  if (rand() > 0.45 + 0.5 * (ctx.judgement ?? 0.75) && (k = any(['kick540', 'tornadoKick', 'hook360', 'butterflyKick', 'meiaLua']))) return k;
  if ((k = any(['martelo', 'armada', 'sideKick', 'crescentKick', 'palmStrike'], 0.7))) return k;
  if ((k = any(['rasteira', 'dragonSweep', 'meiaLua', 'butterflyKick'], 0.25))) return k;
  return null;
}
/** The player's move for a key of the arts (walk/walk.js: T + G the hand, T + V the kick, T + B the sweep or the aú), by what he has learnt and the distance. */
export function playerMartial(what, d, knowsFn, o = {}) {
  const ok = (k) => knowsFn(k) && (o.anyReach || (d >= MARTIAL[k].reach[0] && d <= MARTIAL[k].reach[1]));
  const first = (L) => L.find(ok) ?? L.find(knowsFn) ?? null;
  if (what === 'punch') return first(d < 0.9 ? ['chainPunch', 'palmStrike'] : ['palmStrike', 'chainPunch']);
  if (what === 'kick') return first(o.run ? ['kick540', 'tornadoKick', 'butterflyKick', 'hook360', 'meiaLua', 'armada', 'sideKick'] : ['meiaLua', 'armada', 'martelo', 'sideKick', 'crescentKick', 'hook360', 'tornadoKick', 'kick540']);
  if (what === 'throw') return o.nobody || d > 1.7 ? (knowsFn('au') ? 'au' : null) : first(['rasteira', 'dragonSweep']) ?? (knowsFn('au') ? 'au' : null);
  return null;
}
