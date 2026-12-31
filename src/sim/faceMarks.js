import RULES from '../files/rules/faceMarks.json' with { type: 'json' };

/**
 * Close combat's marks on the face (FEAT-476, WP-FACEMARKS): a nosebleed, a split lip and a black eye, temporary, each on
 * a side (L his left, R his right) with a severity, healing by its own time (src/files/rules/faceMarks.json). Pure: no
 * three.js; sim/ imports nothing of the render. Drawn by operator/faceMarksFig.js (up close only).
 *
 * Kept on the person: e.faceMarks [{ kind, side, sev, t }] (the world's time of the blow: set by a blow, ai/melee.js
 * applyMelee, sim/closeCombat.js landClose, sim/flung.js flungHit) and his looks' own, looks.faceMarks [{ kind, side, sev,
 * age }] (age 0 fresh .. 1 healed: the Rig's, a saved agent's, human.html's &faceMarks; faceMarksToLooks makes the sim's
 * into these, to save them with the look).
 *
 *   FACE_MARKS, FACE_MARK_KINDS          the rules; the kinds' keys
 *   faceBlow(e, { move, force, t, rand, spot, side })   a blow to his head → the mark set, or null
 *   fallOnFace(e, { v, t, rand })        a fall on his face at v m/s → the mark set, or null
 *   faceMarksOf(e, time)                 → [{ kind, side, sev, s (seconds since), age (0..1 of its heal) }] his marks now (the
 *                                          sim's and his looks'; the same array while nothing changed by more than a step)
 *   healFaceMarks(e, now)                the healed ones gone (→ how many are left)
 *   markStage(m)                         → { flow, blood, dry, swell, lid, bruiseAge, fresh } of a mark (faceMarksOf's) now
 *   normalizeFaceMarks(list)             looks' marks checked (kinds, sides, ranges; one per kind and side) → list or null
 *   parseFaceMarks(text)                 'nosebleed:0.1,splitLip:R:0.3,blackEye:L:0.2:0.8' (kind[:side][:age][:sev]) → list or null
 *   faceMarksToLooks(e, now)             his marks as a look's (ages) → list or null
 */
export const FACE_MARKS = RULES;
export const FACE_MARK_KINDS = Object.keys(RULES.kinds);
const B = RULES.blows;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
};
const SIDES = ['L', 'R'];
/** Its own stream (mulberry32): a blow's spot and chance never take from the simulation's (sim/rng.js): the fights play as before. */
let SEED = 476;
const ownRandom = () => {
  let t = (SEED = (SEED + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The spots of a move (its rules', else by its name: elbow, head butt; else the default). */
function spotsOf(move) {
  const M = B.moves;
  if (move && M[move]) return M[move];
  if (/elbow/i.test(move ?? '')) return M.elbow;
  if (/butt/i.test(move ?? '')) return M.headButt;
  return M.default;
}
/** A spot drawn by its shares (r in 0..1). */
function pickSpot(S, r) {
  let tot = 0;
  for (const k in S) tot += S[k] > 0 ? S[k] : 0;
  let a = r * tot;
  for (const k in S) {
    if (!(S[k] > 0)) continue;
    if ((a -= S[k]) <= 0) return k;
  }
  return Object.keys(S).find((k) => S[k] > 0) ?? null;
}

/** A mark of kind on e (kept: the newer time, the higher severity for one of the same kind and side). → the mark. */
function setMark(e, kind, side, sev, t) {
  const L = (e.faceMarks ??= []);
  let m = L.find((q) => q.kind === kind && q.side === side);
  if (m) (m.sev = Math.max(m.sev, sev)), (m.t = t);
  else L.push((m = { kind, side, sev, t }));
  if (L.length > RULES.max) L.splice(0, L.length - RULES.max);
  e.faceMarksV = (e.faceMarksV ?? 0) + 1;
  return m;
}

/**
 * A blow to his head: o.move (a move's key: ai/melee.js MELEE, ai/closeCombat.js CLOSE, 'fall'), o.force (its damage × the
 * striker's strength's square root), o.t (the world's time), o.rand (else its own stream, not the simulation's), o.spot (nose, mouth,
 * eye: else drawn by the move's shares), o.side (else drawn). → the mark set, or null (too soft, or by chance none).
 */
export function faceBlow(e, o = {}) {
  if (!e || e.dead) return null;
  const rand = o.rand ?? ownRandom;
  const force = +o.force || 0;
  const spot = o.spot ?? pickSpot(spotsOf(o.move), rand());
  const kind = B.spot[spot];
  if (!kind) return null;
  const min = B.min[kind] ?? Infinity;
  if (!(force >= min)) return null;
  const k = clamp((force - min) / Math.max(1e-6, B.full - min));
  if (rand() > B.base + (1 - B.base) * k) return null;
  const side = SIDES.includes(o.side) ? o.side : rand() < 0.5 ? 'L' : 'R';
  return setMark(e, kind, side, Math.max(B.sevMin, k), o.t ?? 0);
}

/** A fall on his face at v m/s (sim/flung.js flungHit: his head onto the ground, face first). → the mark set, or null. */
export function fallOnFace(e, o = {}) {
  const F = B.fall;
  const force = (clamp(((o.v ?? 0) - F.v0) / (F.v1 - F.v0), 0, 2) * B.full);
  return faceBlow(e, { ...o, move: 'fall', force });
}

/** A look's marks checked: known kinds, a side, sev and age within 0..1, one per kind and side (the last kept). → list or null. */
export function normalizeFaceMarks(list) {
  if (!Array.isArray(list)) return null;
  const by = new Map();
  for (const q of list) {
    if (!q || !RULES.kinds[q.kind]) continue;
    const side = SIDES.includes(q.side) ? q.side : 'L';
    const m = { kind: q.kind, side, sev: +clamp(Number.isFinite(+q.sev) ? +q.sev : 1).toFixed(3), age: +clamp(Number.isFinite(+q.age) ? +q.age : 0).toFixed(4) };
    by.set(q.kind + side, m);
  }
  return by.size ? [...by.values()] : null;
}

/** 'kind[:side][:age][:sev],…' (human.html's &faceMarks) → a look's marks, or null. */
export function parseFaceMarks(text) {
  if (!text) return null;
  const out = [];
  for (const part of String(text).split(',')) {
    const a = part.trim().split(':');
    if (!RULES.kinds[a[0]]) continue;
    let i = 1;
    const side = SIDES.includes(a[1]) ? a[i++] : 'L';
    out.push({ kind: a[0], side, age: a[i] != null && a[i] !== '' ? +a[i] : 0, sev: a[i + 1] != null && a[i + 1] !== '' ? +a[i + 1] : 1 });
  }
  return normalizeFaceMarks(out);
}

/**
 * His marks now: the sim's (by time) and his looks' (by age), each { kind, side, sev, s (s since the blow), age (0..1 of its
 * healS) }, healed ones left out; one per kind and side (the sim's over his looks'). The same array while none changed and
 * no age moved by a step (faceMarks' stages are slow: a hundredth of its heal, or a tenth of its flow for a nosebleed's).
 */
export function faceMarksOf(e, time = 0) {
  const S = e?.faceMarks, LM = e?.looks?.faceMarks;
  if (!S?.length && !LM?.length) return EMPTY;
  const list = [];
  const seen = new Set();
  for (const m of S ?? []) {
    const K = RULES.kinds[m.kind];
    if (!K) continue;
    const s = Math.max(0, time - (m.t ?? 0));
    if (s >= K.healS) continue;
    seen.add(m.kind + m.side);
    list.push({ kind: m.kind, side: m.side, sev: m.sev ?? 1, s, age: s / K.healS });
  }
  for (const m of LM ?? []) {
    const K = RULES.kinds[m?.kind];
    if (!K || seen.has(m.kind + (m.side ?? 'L'))) continue;
    const age = clamp(+m.age || 0);
    if (age >= 1) continue;
    list.push({ kind: m.kind, side: m.side === 'R' ? 'R' : 'L', sev: clamp(m.sev ?? 1), s: age * K.healS, age });
  }
  const key = list.map((m) => m.kind + m.side + m.sev.toFixed(2) + ':' + stepOf(m)).join(',');
  const c = e.faceMarksCache;
  if (c && c.key === key) return c.list;
  e.faceMarksCache = { key, list };
  return list;
}
const EMPTY = Object.freeze([]);
/** (faceMarksOf's) a mark's step: a nosebleed's flow in tenths, then hundredths of its heal. */
function stepOf(m) {
  const K = RULES.kinds[m.kind];
  const fl = K.flow ? flowS(K, m.sev) : 0;
  return m.s < fl ? 'f' + Math.floor((m.s / fl) * 10) : Math.floor(m.age * 100);
}
const flowS = (K, sev) => K.flow.bleedS * (0.5 + 0.5 * clamp(sev));

/** The healed ones gone (now: the world's time). → how many are left. */
export function healFaceMarks(e, now = 0) {
  const L = e?.faceMarks;
  if (!L) return 0;
  const n = L.length;
  e.faceMarks = L.filter((m) => now - (m.t ?? 0) < (RULES.kinds[m.kind]?.healS ?? 0));
  if (e.faceMarks.length !== n) e.faceMarksV = (e.faceMarksV ?? 0) + 1;
  if (!e.faceMarks.length) e.faceMarks = null;
  return e.faceMarks?.length ?? 0;
}

/** His marks as a look's (their ages now), the looks' own after them: to save the sim's with his look. → list or null. */
export function faceMarksToLooks(e, now = 0) {
  return normalizeFaceMarks(faceMarksOf(e, now).map((m) => ({ kind: m.kind, side: m.side, sev: m.sev, age: m.age })));
}

/** A swelling's amount at s s (its rules' rise, peak and end: rising, full, going down). */
export const swellAt = (W, s) => (W ? sm(0, W.rise, s) * (1 - sm(W.peak, W.end, s)) : 0);

/**
 * A mark's stage now (faceMarksOf's { kind, sev, s, age }):
 *  - flow: a nosebleed's bleeding (1 just hit .. 0 stopped);
 *  - blood: how much of its blood is still on him (1 .. 0 faded or wiped), dry: how dry it is (0 fresh red .. 1 dried dark);
 *  - swell: the swelling (0..1, × sev), lid: a black eye's lid shut (0..lid.max);
 *  - bruiseAge: a black eye's colour (the bruise slot's age: 0 dark red-purple .. 1 yellow-green);
 *  - fresh: a split lip's cut (1 open and wet .. 0 closed to a line).
 */
export function markStage(m) {
  const K = RULES.kinds[m?.kind];
  if (!K) return null;
  const s = Math.max(0, m.s ?? (m.age ?? 0) * K.healS), sev = clamp(m.sev ?? 1);
  const st = { flow: 0, blood: 0, dry: 0, swell: swellAt(K.swell, s) * sev, lid: 0, bruiseAge: 0, fresh: 0 };
  if (m.kind === 'nosebleed') {
    const fs = flowS(K, sev);
    st.flow = s < fs ? 1 - sm(0.5 * fs, fs, s) * 0.85 - (s / fs) * 0.15 : 0;
    st.blood = 1 - sm(K.fade.from * K.healS, K.healS, s);
    st.dry = clamp(s / K.dryS);
  } else if (m.kind === 'splitLip') {
    const Bl = K.blood;
    st.blood = 1 - sm(Bl.dryS, Bl.goneS, s);
    st.dry = clamp(s / Bl.dryS);
    st.fresh = 1 - sm(0, K.cut.closeS, s);
  } else if (m.kind === 'blackEye') {
    st.bruiseAge = clamp(s / K.healS);
    st.lid = K.lid.max * st.swell;
  }
  return st;
}
