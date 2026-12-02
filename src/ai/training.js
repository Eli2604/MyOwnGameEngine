import { DISCIPLINES, NODES, presetTree } from './skills.js';

/**
 * Skills gained in the Story (PLAN3 DG): learning by training at a place, unlocking the nodes of a
 * man's skill tree (ai/skills.js) one by one. Pure logic, no three.js.
 *
 * A place (TRAINING_PLACES) teaches some disciplines up to a tier: a training camp (soldiering,
 * driving, the bow, to tier 3), a school (a naval school, a riding school: the crew posts, the
 * vehicles, swimming, to tier 2), a master (only what he knows himself, his own tree: to tier 4,
 * and quicker). Training there (startTraining: who, where, what), he learns while he stays within
 * its reach: the next node he can take (its prerequisites had, in what the place teaches, the
 * cheapest first; one asked for first) after its cost in tier points × TRAIN.perPoint seconds of
 * training (× the place's pace; a man who knows nothing of the discipline yet a little slower to
 * start); each learnt is a 'skillLearnt' event (the Story waits for it: story/story.js EVENTS),
 * and when there is nothing left to learn there (or what he came for is learnt) 'trainingDone'.
 * A man without a tree (he knew everything, as before trees) is given his archetype's at his
 * level first, so what he learns shows.
 *
 *   startTraining(w, who, place)  place: { kind ('camp' | 'school' | 'master'), at: [x, y, z], r,
 *                                  disciplines?, nodes? (what he came to learn), master? (a man) }
 *   stepTraining(w, dt)           each frame (story/runner.js), every trainee of w.trainees
 *   trainAction(w, a, ctx)        a Story action's { train: { place, at?, r?, disciplines?, nodes?, who? } }
 *   nextNode(m, place)            the node he would learn next there (null: nothing left)
 */
export const TRAINING_PLACES = {
  camp: { label: 'Training camp', disciplines: ['military', 'vehicles', 'archery', 'swim', 'jump', 'parkour', 'equipment'], maxTier: 3, pace: 1 },
  school: { label: 'School (naval, riding)', disciplines: ['crew', 'vehicles', 'swim'], maxTier: 2, pace: 0.8 },
  master: { label: 'A master', disciplines: null, maxTier: 4, pace: 1.5 },
};
export const TRAIN = { perPoint: 40, newDiscipline: 1.3, r: 12 };

/** The nodes the place teaches him (and a master knows). */
function taught(place) {
  const P = TRAINING_PLACES[place.kind] ?? TRAINING_PLACES.camp;
  const ds = place.disciplines ?? P.disciplines ?? Object.keys(DISCIPLINES);
  const master = place.master?.skills ? new Set(place.master.skills) : null;
  const out = [];
  for (const d of ds) for (const [id, N] of Object.entries(DISCIPLINES[d]?.nodes ?? {})) if (N.tier <= (place.maxTier ?? P.maxTier) && (!master || master.has(id))) out.push(id);
  return out;
}

/** The node he would learn next there (null: nothing left). */
export function nextNode(m, place) {
  const have = new Set(m.skills ?? []);
  const can = taught(place).filter((id) => !have.has(id) && NODES[id].requires.every((r) => have.has(r)));
  if (!can.length) return null;
  // (what he came for first, or what leads to it; then the cheapest)
  const want = place.nodes ?? [];
  const leads = (id) => want.some((w) => w === id || needs(w).has(id));
  can.sort((a, b) => (leads(b) ? 1 : 0) - (leads(a) ? 1 : 0) || NODES[a].tier - NODES[b].tier);
  return can[0];
}
function needs(id, out = new Set()) {
  for (const r of NODES[id]?.requires ?? []) if (!out.has(r)) (out.add(r), needs(r, out));
  return out;
}

/** He starts training at a place (see the top). */
export function startTraining(w, who, place) {
  if (!who) return null;
  if (!Array.isArray(who.skills)) who.skills = presetTree(who.archetype ?? 'soldier', who.skill ?? 'recruit');
  const T = { who, place: { r: TRAIN.r, ...place }, t: 0, progress: 0, learnt: [], node: null, done: false };
  w.trainees = (w.trainees ?? []).filter((x) => x.who !== who);
  w.trainees.push(T);
  (w.events ??= []).push({ type: 'trainingStarted', time: w.time ?? 0, name: `${who.name ?? 'he'} starts training (${TRAINING_PLACES[place.kind]?.label ?? place.kind})`, who: who.name ?? null, place: place.kind });
  return T;
}

/** Each frame: each trainee within reach of his place learns. */
export function stepTraining(w, dt) {
  const L = w.trainees;
  if (!L?.length) return;
  for (const T of L) {
    if (T.done) continue;
    const m = T.who, pl = T.place;
    const p = m.p ?? m.pos;
    if (pl.at && p && Math.hypot(p[0] - pl.at[0], p[2] - pl.at[2]) > pl.r) continue;
    if (!T.node) {
      T.node = nextNode(m, pl);
      T.progress = 0;
      if (!T.node) {
        finish(w, T, 'nothing more to learn here');
        continue;
      }
    }
    const N = NODES[T.node];
    const fresh = !(m.skills ?? []).some((id) => NODES[id]?.d === N.d);
    const need = (N.cost ?? N.tier) * TRAIN.perPoint * (fresh ? TRAIN.newDiscipline : 1);
    T.t += dt;
    T.progress += dt * (TRAINING_PLACES[pl.kind]?.pace ?? 1);
    if (T.progress < need) continue;
    m.skills = [...(m.skills ?? []), T.node];
    T.learnt.push(T.node);
    w.events.push({ type: 'skillLearnt', time: w.time ?? 0, name: `${m.name ?? 'he'} learns ${N.label}`, who: m.name ?? null, node: T.node, discipline: N.d });
    T.node = null;
    if (pl.nodes?.length && pl.nodes.every((id) => m.skills.includes(id))) finish(w, T, 'learnt what he came for');
  }
  w.trainees = L.filter((T) => !T.done);
}
function finish(w, T, why) {
  T.done = true;
  w.events.push({ type: 'trainingDone', time: w.time ?? 0, name: `${T.who.name ?? 'his'} training done (${why})`, who: T.who.name ?? null, learnt: T.learnt.slice() });
}

/**
 * A Story action's training: { place: 'camp' | 'school' | 'master', at?: [x, y, z] | 'player',
 * r?, disciplines?, nodes?, who?: 'player' (default) | an agent's name, master?: an agent's name }.
 * ctx: { player (his man), find(name) (an agent of the world by name) }.
 */
export function trainAction(w, a, ctx = {}) {
  const who = !a.who || a.who === 'player' ? ctx.player : ctx.find?.(a.who);
  if (!who) return null;
  const at = a.at === 'player' || !a.at ? (who.p ?? who.pos ?? null)?.slice?.() ?? null : a.at.length === 2 ? [a.at[0], 0, a.at[1]] : a.at;
  const master = a.master ? ctx.find?.(a.master) ?? null : null;
  return startTraining(w, who, { kind: a.place ?? 'camp', at, r: a.r ?? TRAIN.r, ...(a.disciplines ? { disciplines: a.disciplines } : {}), ...(a.nodes ? { nodes: a.nodes } : {}), ...(master ? { master } : {}) });
}

/* ---------------- the Story editor's form for it (story/storyPage.js) ---------------- */

/**
 * A training action as the Story editor's form shows it: { place, who, at, r, disciplines, nodes,
 * master } as text ('' each where the action has none: you, where you stand, TRAIN.r, the place's).
 */
export function trainForm(a = {}) {
  const at = a.at;
  return {
    place: a.place ?? 'camp',
    who: a.who && a.who !== 'player' ? a.who : '',
    at: at === 'player' || !Array.isArray(at) ? '' : (at.length === 2 ? at : [at[0], at[2]]).join(', '),
    r: a.r != null ? String(a.r) : '',
    disciplines: (a.disciplines ?? []).join(', '),
    nodes: (a.nodes ?? []).join(', '),
    master: a.master ?? '',
  };
}

/**
 * The form's text back to a training action ({ train: … }'s value): only what it says (the place
 * always); disciplines and nodes kept to the known ones (ai/skills.js), by id or by label; a master
 * only at a master's. → { train, unknown: [what was not known] }.
 */
export function trainOfForm(f = {}) {
  const place = TRAINING_PLACES[f.place] ? f.place : 'camp';
  const t = { place };
  const list = (s) => String(s ?? '').split(',').map((q) => q.trim()).filter(Boolean);
  const unknown = [];
  const who = String(f.who ?? '').trim();
  if (who && !/^(player|you)$/i.test(who)) t.who = who;
  const xz = list(f.at).map(Number);
  if (xz.length >= 2 && xz.every(Number.isFinite)) t.at = [xz[0], xz[xz.length - 1]];
  const r = Number(f.r);
  if (String(f.r ?? '').trim() && r > 0) t.r = r;
  const byLabel = (pool, s) => (pool[s] ? s : Object.keys(pool).find((k) => pool[k].label?.toLowerCase() === s.toLowerCase()));
  const ds = list(f.disciplines).map((s) => byLabel(DISCIPLINES, s) ?? (unknown.push(s), null)).filter(Boolean);
  if (ds.length) t.disciplines = [...new Set(ds)];
  const ns = list(f.nodes).map((s) => byLabel(NODES, s) ?? (unknown.push(s), null)).filter(Boolean);
  if (ns.length) t.nodes = [...new Set(ns)];
  const master = String(f.master ?? '').trim();
  if (place === 'master' && master) t.master = master;
  return { train: t, unknown };
}
