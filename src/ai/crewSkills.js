import { skillSet, NODES, presetTree, closeTree } from './skills.js';
import { mulberry32 } from '../sim/rng.js';

/**
 * Crews by their skills (PLAN3 DG): who takes which post in a vehicle, a ship, a group, and how
 * well he does it there. Pure logic, no three.js.
 *
 * A post (POSTS): the driver, the gunner, the loader, the commander, the helmsman, a topman, the
 * carpenter (damage control), the fire party, the medic, the archer (fire arrows), the marksman.
 * Each is done by the nodes of a man's skill tree (ai/skills.js: the new 'crew' and 'archery'
 * disciplines, and the old ones: 'car', 'medic', 'firearms', 'radio', 'sniperRifle') and his
 * experience level (m.skill: recruit … elite, ai/experience.js).
 *
 *   postSkill(m, post, kind)   0..1 how good he is at it (null: an unrated man, every old one
 *                              without a tree or a level: he does it as before, at 1×)
 *   timeK(s)  errK(s)          × on the time a job takes (a reload, a sail set, a hole plugged),
 *                              × on the scatter of a lay; a regular (0.5) is 1×, an elite ~0.7×
 *   crewTimeK(s, have, need)   timeK × shortHandedK: slower a man down (a gun's three, its posts doubled)
 *   assignPosts(men, slots)    the posts filled by skill: slots [{ post, n }] in their order of
 *                              need; each taken by the free man best at it less what he would be
 *                              worth at the posts still to fill (the archer is not made the driver
 *                              while another can drive) → { of: Map man → post, list: [{ post, man, skill }] }
 *   vehiclePosts(kind, n)      a vehicle's posts for n men, in their order of need
 *   crewOf(V)                  the posts of the men in a vehicle's seats and what they make of it:
 *                              { driver, gunner, loader, commander, k: { reload, lay, drive } } (kept on V.crewK)
 *   rateCrew(crew, o)          a ship's crew given trees and levels (seeded): able seamen, gunners,
 *                              helmsmen, the carpenter and his mates, the boys
 *   shipPosts(F)               her helm, her carpenter's party, her fire party by skill (F.posts),
 *                              and what they make of her: ship.helmK, F.crewK { sails, repair, fire }
 *   gunPosts(men)              a gun's four in their places by skill: [captain, sponger, loader, tackle]
 *   groupTactics(men, squad)   a group's members at their posts, and what its skills make of its
 *                              tactics: { posts, style, aggression, morale, why }
 */
export const LEVEL_SKILL = { recruit: 0.3, regular: 0.5, veteran: 0.7, elite: 0.9 };

export const POSTS = {
  driver: { label: 'Driver', nodes: ['car', 'offroad'], tank: ['tankDriving', 'car'] },
  gunner: { label: 'Gunner', nodes: ['gunnery', 'firearms'] },
  loader: { label: 'Loader', nodes: ['loading', 'gunnery'] },
  commander: { label: 'Commander', nodes: ['command', 'radio'] },
  helmsman: { label: 'Helmsman', nodes: ['helm', 'seamanship'] },
  topman: { label: 'Topman', nodes: ['seamanship'] },
  carpenter: { label: 'Carpenter', nodes: ['damageControl'] },
  fireParty: { label: 'Fire party', nodes: ['fireParty', 'damageControl'] },
  medic: { label: 'Medic', nodes: ['medic'] },
  archer: { label: 'Archer (fire arrows)', nodes: ['fireArrows', 'bow'] },
  marksman: { label: 'Marksman', nodes: ['sniperRifle', 'firearms'] },
  rifleman: { label: 'Rifleman', nodes: ['firearms'] },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** How good m is at a post (0..1), or null for a man nobody rated (no tree, no level). */
export function postSkill(m, post, kind = null) {
  const P = POSTS[post];
  if (!m || !P) return null;
  const set = skillSet(m);
  const lv = LEVEL_SKILL[m.skill] ?? (set ? 0.5 : null);
  if (lv == null) return null;
  // (no tree: he can do everything, as well as his level)
  if (!set) return lv;
  const nodes = (kind === 'tank' && P.tank) || P.nodes;
  // the first node is the post's own; the rest help (half)
  let k = 0, w = 0;
  nodes.forEach((id, i) => {
    const wt = i === 0 ? 1 : 0.5;
    w += wt;
    if (set.has(id)) k += wt * (0.75 + 0.25 * Math.min(1, (NODES[id]?.tier ?? 1) / 2));
  });
  k /= w || 1;
  // (untrained at it: a tenth of a trained man's knack, and his level a little)
  return k > 0 ? clamp(0.1 + 0.55 * k + 0.35 * lv, 0, 1) : clamp(0.05 + 0.15 * lv, 0, 1);
}

/** × on a job's time by the skill of whoever does it (null: 1, as before). */
export const timeK = (s) => (s == null ? 1 : clamp(1.35 - 0.7 * s, 0.65, 1.4));
/**
 * × on a job's time for a crew short of hands (PLAN3 GO, FEAT-192): have of the need, the others
 * doubling up at the missing man's post (a gun's four down to three: ~1.2×; to two: ~1.6×); none short, 1.
 */
export const shortHandedK = (have, need) => (!(need > 0) || have >= need ? 1 : clamp((need / Math.max(1, have)) ** 0.7, 1, 2.6));
/** × on a crew's job time: its skill's (timeK) and its hands' (shortHandedK). */
export const crewTimeK = (s, have, need) => timeK(s) * shortHandedK(have, need);
/** × on a lay's scatter. */
export const errK = (s) => (s == null ? 1 : clamp(1.9 - 1.8 * s, 0.3, 1.9));

/** The posts filled by skill (see the top). */
export function assignPosts(men, slots, kind = null) {
  const free = men.filter((m) => m && !m.dead);
  const flat = [];
  for (const S of slots) for (let i = 0; i < (S.n ?? 1); i++) flat.push(S.post);
  const of = new Map(), list = [];
  const sk = (m, p) => postSkill(m, p, kind) ?? 0.5;
  for (let j = 0; j < flat.length && free.length; j++) {
    const post = flat[j];
    const later = flat.slice(j + 1).filter((p) => p !== post);
    let best = null, bv = -Infinity;
    for (const m of free) {
      const here = sk(m, post);
      // (what he would be worth at a post still to fill, that another could not do as well)
      let worth = 0;
      for (const p of later) worth = Math.max(worth, sk(m, p) - Math.max(0, ...free.filter((x) => x !== m).map((x) => sk(x, p))));
      const v = here - 0.6 * Math.max(0, worth);
      if (v > bv + 1e-9) (bv = v), (best = m);
    }
    free.splice(free.indexOf(best), 1);
    of.set(best, post);
    list.push({ post, man: best, skill: postSkill(best, post, kind) });
  }
  return { of, list };
}

/** A vehicle's posts for n men, in their order of need. */
export function vehiclePosts(kind, n) {
  const order = {
    tank: ['driver', 'gunner', 'commander', 'loader'],
    car: ['driver', 'gunner', 'medic', 'rifleman', 'rifleman'],
    boat: ['helmsman', 'rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman'],
    helicopter: ['gunner', 'gunner', 'medic', 'rifleman', 'rifleman', 'rifleman'],
  }[kind] ?? ['driver', 'gunner', 'rifleman', 'rifleman'];
  const out = order.slice(0, n);
  while (out.length < n) out.push('rifleman');
  return out;
}

/**
 * The men in a car's or a tank's seats at their posts (seat 0 drives; a tank's second man is its
 * commander and, with no third, its gunner and loader too) and what they make of it, kept on V.crewK
 * (looked at again every 2 s): reload (× the loader's time), lay (× the gunner's scatter, and his
 * traverse: 1 / that), drive (× the driver's top speed on rough work: the short halt held, ~1).
 */
export function crewOf(V, t = 0) {
  if (V.crewK && t - (V.crewK.t ?? -9) < 2) return V.crewK;
  const tank = !!(V.td || V.spec?.tracked);
  const men = (V.seats ?? []).map((s) => s.who).filter((m) => m && !m.dead && !m.player);
  const K = { t, driver: null, gunner: null, loader: null, commander: null, k: { reload: 1, lay: 1, drive: 1 } };
  if (!men.length) return (V.crewK = K);
  K.driver = men[0];
  K.commander = men[1] ?? null;
  K.gunner = men[2] ?? men[1] ?? men[0];
  K.loader = men[3] ?? K.gunner;
  const kind = tank ? 'tank' : 'car';
  const g = postSkill(K.gunner, 'gunner', kind), l = postSkill(K.loader, 'loader', kind), d = postSkill(K.driver, 'driver', kind);
  // (one man at the gun and the rounds: he loads as well as he lays, and slower: he does both)
  K.k.reload = timeK(l) * (l != null && K.loader === K.gunner && tank && men.length < 3 ? 1.15 : 1);
  K.k.lay = errK(g);
  K.k.drive = d == null ? 1 : clamp(0.8 + 0.4 * d, 0.85, 1.15);
  K.skill = { gunner: g, loader: l, driver: d };
  return (V.crewK = K);
}

/* ------------------------------------------------------------------ ships */

const rng = (seed) => mulberry32(seed >>> 0 || 1);
const LEVELS = ['recruit', 'regular', 'veteran', 'elite'];

/**
 * A ship's crew given skills (src/ai/crews/crew.js Crew: their trees, m.skills, and levels, m.skill):
 * o.level the crew's (recruit … elite: most men there, a few a level either side), o.seed. Every
 * man a seaman (seamanship, loading, the fire party); one in eight a gunner (gunlaying); two
 * helmsmen (the helm); the carpenter and his mates (damage control); the boys only loading.
 * Returns the crew.
 */
export function rateCrew(crew, o = {}) {
  const R = rng(o.seed ?? 11);
  const L = Math.max(0, LEVELS.indexOf(o.level ?? 'regular'));
  const men = crew.men;
  men.forEach((m, i) => {
    const r = R();
    const li = clamp(L + (r < 0.15 ? -1 : r > 0.85 ? 1 : 0), 0, 3);
    m.skill = LEVELS[li];
    const nodes = m.role === 'boy' ? ['loading'] : ['seamanship', 'loading', 'fireParty', 'swim'];
    const k = i - 4;
    if (m.role !== 'boy') {
      if (k % 8 === 0) nodes.push('gunnery');
      if (k === 1 || k === 2) nodes.push('helm');
      if (k === 3 || k === 5 || k === 9) nodes.push('damageControl');
      if (li >= 2) nodes.push('gunnery');
    }
    m.skills = closeTree([...new Set(nodes)]);
  });
  crew.rated = { level: o.level ?? 'regular', seed: o.seed ?? 11 };
  return crew;
}

/**
 * Her posts by skill (F.posts: helm, carpenters, fire party) and what they make of her: the helm's
 * rate (ship.helmK: the rudder put over as quick as he is, frigateSim controls), the sails (F.crewK.sails:
 * × the rate the gangs haul), the repairs (× the carpenter's time), the fire party (× its dousing).
 * Unrated men: 1 everywhere, as before.
 */
export function shipPosts(F) {
  const C = F.crew;
  if (!C) return null;
  const able = C.men.filter((m) => !m.dead && !m.hurt?.lasting && !m.overboard);
  const A = assignPosts(able, [{ post: 'helmsman', n: 1 }, { post: 'carpenter', n: 3 }], 'ship');
  const helm = A.list.find((x) => x.post === 'helmsman');
  const carp = A.list.filter((x) => x.post === 'carpenter');
  const avg = (xs) => (xs.length && xs.some((x) => x != null) ? xs.filter((x) => x != null).reduce((a, b) => a + b, 0) / xs.filter((x) => x != null).length : null);
  const sea = avg(able.slice(0, 40).map((m) => postSkill(m, 'topman')));
  const fire = avg(able.slice(0, 40).map((m) => postSkill(m, 'fireParty')));
  F.posts = { helm: helm?.man ?? null, carpenters: carp.map((x) => x.man), at: C.t ?? 0 };
  F.crewK = {
    helm: helm?.skill ?? null,
    sails: 1 / timeK(sea),
    repair: timeK(avg(carp.map((x) => x.skill))),
    fire: 1 / timeK(fire),
  };
  F.ship.helmK = 1 / timeK(helm?.skill ?? null);
  F.ship.sailK = F.crewK.sails;
  return F.posts;
}

/** A gun's four in their places by skill: [captain (lays and fires), sponger, loader, tackle]. Unrated: as they came. */
export function gunPosts(men) {
  if (!men.some((m) => postSkill(m, 'gunner') != null)) return men;
  const A = assignPosts(men, [{ post: 'gunner' }, { post: 'loader' }, { post: 'topman', n: 2 }], 'ship');
  const cap = A.list[0]?.man, ld = A.list[1]?.man;
  const rest = men.filter((m) => m !== cap && m !== ld);
  return [cap, rest[0], ld, rest[1]];
}

/* ------------------------------------------------------------------ groups */

/**
 * A group's members at their posts by their skills, and what its skills make of its tactics.
 * men: its humans (agentToMan's: skills, skill); squad: its team tree (ai/squadSkills.js ids) or null.
 *  - posts: the driver (the best at the wheel, if it has a vehicle), the medic, the archers with
 *    fire arrows, a marksman, the rest riflemen (m.post set on each);
 *  - style: 'fire' (two or more fire archers: they open with fire arrows from range, at a deck, a
 *    thatch, a wagon), 'standoff' (a marksman and no assault drills: engage from range, hold),
 *    'assault' (breach drills and elite or veteran men: close and clear), else 'steady';
 *  - aggression and morale (library/models/squad.json: the leader's choices, ai/strategy.js) from the style,
 *    a medic with them steadying it (+0.1 morale).
 */
export function groupTactics(men, squad = null, o = {}) {
  const hum = men.filter(Boolean);
  const slots = [];
  if (o.vehicle) slots.push({ post: 'driver' });
  slots.push({ post: 'medic' });
  const archers = hum.filter((m) => skillSet(m)?.has('fireArrows')).length;
  if (archers) slots.push({ post: 'archer', n: archers });
  if (hum.some((m) => skillSet(m)?.has('sniperRifle'))) slots.push({ post: 'marksman' });
  slots.push({ post: 'rifleman', n: hum.length });
  const A = assignPosts(hum, slots, o.vehicle === 'tank' ? 'tank' : null);
  // (a medic only if one knows first aid; else he is a rifleman)
  for (const x of A.list) {
    if ((x.post === 'medic' && !skillSet(x.man)?.has('medic') && skillSet(x.man)) || (x.post === 'archer' && !skillSet(x.man)?.has('fireArrows'))) x.post = 'rifleman';
    x.man.post = x.post;
  }
  const sq = squad ? new Set(squad) : null;
  const lv = hum.map((m) => LEVEL_SKILL[m.skill] ?? 0.5);
  const avg = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0.5;
  const medic = A.list.some((x) => x.post === 'medic');
  const marks = A.list.some((x) => x.post === 'marksman');
  const assault = !sq || sq.has('breach') || sq.has('envelop');
  let style = 'steady', aggression = 0.5, why = 'no skill stands out';
  if (archers >= 2) (style = 'fire'), (aggression = 0.55), (why = `${archers} archers with fire arrows: they open with fire from range`);
  else if (marks && !(sq && sq.has('breach'))) (style = 'standoff'), (aggression = 0.35), (why = 'a marksman: they engage from range and hold');
  else if (assault && avg >= 0.7) (style = 'assault'), (aggression = 0.7), (why = 'veterans drilled to breach: they close and clear');
  const morale = clamp(0.35 + 0.3 * avg + (medic ? 0.1 : 0), 0, 1);
  return { posts: A.list.map((x) => ({ post: x.post, name: x.man.name ?? null, skill: x.skill })), style, aggression: +aggression.toFixed(2), morale: +morale.toFixed(2), why };
}

/** (a man with no tree given one to learn into: his archetype's at his level, ai/training.js) */
export const treeFor = (m) => (Array.isArray(m.skills) ? m.skills : (m.skills = presetTree(m.archetype ?? 'soldier', m.skill ?? 'recruit')));
