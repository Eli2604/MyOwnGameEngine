import * as THREE from 'three';
import { CUSTOM, OVERRIDE, CUSTOM_PREFIX, HANDS } from './customReg.js';
import { DISCIPLINES, DISCIPLINE_KEYS, NODES, ACT_NODE } from './skills.js';
import { MELEE } from './melee.js';
import { LABELS, ONCE } from '../operator/rig.js';
import { ADJ_BONES, evalKeys, setKey } from '../operator/animAdjust.js';
import { MOVES as PK_MOVES } from './parkour.js';
import SHIPPED from '../files/clips.js';
import { normalizeCues, normalizeAudio } from '../audio/cues.js';
import { normalizeEmotionKeys } from '../sim/emotionKeys.js';
import './crowdGait.js'; // (the crowd and stand-ins walk as an overridden walk or run does)

/**
 * New animations made in the Rig (the animation editor's "+ New animation"): clips of one's own,
 * named, in a group, keyed over the whole body, with events on their timeline, needing what they
 * need in his hands, and placed in the skill tree as a node (in a discipline that is there, or in a
 * new one made for them).
 *
 * A clip (normalizeClip):
 *   { id ('c_…'), name, label, group (one of editor/animations.js's groups, or a new one),
 *     base: '_rest' (blank: the rest pose) or a clip it was duplicated from (played under its keys),
 *     length (s), loop (bool), blendIn, blendOut (s; null: the caller's),
 *     bones: { bone: { amp: 1, keys: [[phase, x, y, z]] } }   rotations over the base (rad, XYZ)
 *     root: [[phase, x, y, z, rx, ry, rz]]                    the hips moved (m) and turned (rad): jumps, rolls, steps
 *     ik: { handL|handR|footL|footR: { keys: [[phase, x, y, z, w]] } }  a hand or foot on a point (figure space) at a weight
 *     events: [{ u (phase), type: 'sound'|'hit'|'release'|'footstep', to (a hit's window end),
 *                damage, reach: [min, max], stun, zone, limb, sound }],
 *     needs: { hands: (customReg.js HANDS), kinds: ['human', 'dog', 'animal', 'vehicle'] },
 *     emotions: [{ u (phase), emotion, amount?, for? (s), side?, easeIn?, easeOut? }] (WP-EMOKEYS: his face's emotion keyed,
 *           eased in and out over his state's: sim/emotionKeys.js; operator/rig.js clipEvents shows them close up)
 *     cues: [audio/cues.js cue] (its soundtrack: sounds and music at their times, the Rig's
 *           Soundtrack panel), audio: { name: data URL } (audio files imported for its cues),
 *     skill: null | { discipline, node, label, tier (1..4), cost, requires: [node ids] } }
 *
 *   of: (a built-in clip's edited copy only) the built-in it stands in for (its base too, unless baked)
 *   act: (a parkour act's copy, duplicate or Save-as) the parkour move whose root path it is
 *        carried along (ai/parkour.js MOVES: the Rig carries it over its obstacle as the act)
 *   baked: (bakeClip) the clip it was recorded from: its motion sampled into keys over the rest pose
 *
 * The library (loadCustom / saveCustom, in the browser beside the agents; exportAll / importAll
 * with them as one JSON): { clips: { id: clip }, disciplines: { key: { label, icon, colour } },
 * overrides: { builtin id: clip } }. An override is a built-in clip edited in the Rig (paused at a
 * frame, its bones turned, a hand or foot pinned, the root moved) and saved: a clip of keys laid
 * over the built-in (its base), played in its place wherever the built-in is (the Rig, Play, the
 * agents, the movies: operator/rig.js plays OVERRIDE[id] for id); "Revert to original" takes it out.
 * installCustom(lib) puts them in use, everywhere at once: the figure plays them (operator/rig.js,
 * the keys in the same tables as the adjustments: operator/animAdjust.js), the cards show them
 * (editor/animations.js), the skill tree has their nodes and disciplines (ai/skills.js: an agent
 * who learns the node can play the clip), and a clip with a hit event is a melee move the AI picks
 * (ai/melee.js MELEE: its window, reach and damage).
 */
export const KINDS = ['human', 'dog', 'animal', 'vehicle'];
export const EVENT_TYPES = { sound: 'Sound', hit: 'Hit window (melee)', release: 'Release (a throw)', footstep: 'Footstep' };
export const ROOT6 = [['x', 'Root x (m, his left)'], ['y', 'Root y (m, up)'], ['z', 'Root z (m, forward)'], ['rx', 'Root pitch (rad)'], ['ry', 'Root turn (rad)'], ['rz', 'Root roll (rad)']];
/** The built-in clip a stand-in or crowd figure shows for a custom one, by its group (else idle). */
export const GROUP_FALLBACK = { Moving: 'walk', Weapons: 'aim', 'Close combat': 'jab', 'Blades and bows': 'stab', 'Gear and acts': 'pickupOne', 'Signals and radio': 'signalHalt', Ropes: 'rappel', Water: 'swim', Vehicles: 'carSit', Casualties: 'firstAid' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);

/** A name to a clip id: 'Spin kick' → 'c_spinKick'. */
export function clipId(name) {
  const w = String(name ?? '').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const s = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x[0].toLowerCase() + x.slice(1))).join('');
  return CUSTOM_PREFIX + (s || 'clip');
}
const keys = (K, n) =>
  (Array.isArray(K) ? K : [])
    .filter((k) => Array.isArray(k) && k.length >= n + 1)
    .map((k) => [clamp(num(k[0], 0), 0, 1), ...k.slice(1, n + 1).map((v) => num(v, 0))])
    .sort((a, b) => a[0] - b[0])
    .filter((k, i, A) => i === 0 || k[0] - A[i - 1][0] > 1e-4);

/** A clip as it is kept (in range, keys sorted). */
export function normalizeClip(c = {}) {
  const id = typeof c.id === 'string' && c.id.startsWith(CUSTOM_PREFIX) ? c.id : clipId(c.name ?? c.label);
  const o = {
    id,
    name: String(c.name ?? c.label ?? id.slice(2)).slice(0, 40),
    label: String(c.label ?? c.name ?? id.slice(2)).slice(0, 60),
    group: String(c.group || 'Other').slice(0, 40),
    base: typeof c.base === 'string' && c.base ? c.base : '_rest',
    length: clamp(num(c.length, 1), 0.1, 30),
    loop: !!c.loop,
    blendIn: c.blendIn == null || c.blendIn === '' ? null : clamp(num(c.blendIn, 0.25), 0, 2),
    blendOut: c.blendOut == null || c.blendOut === '' ? null : clamp(num(c.blendOut, 0.25), 0, 2),
    bones: {},
    root: keys(c.root, 6),
    ik: {},
    events: [],
    needs: { hands: HANDS[c.needs?.hands] ? c.needs.hands : 'any', kinds: (Array.isArray(c.needs?.kinds) ? c.needs.kinds : ['human']).filter((k) => KINDS.includes(k)) },
    skill: null,
  };
  if (typeof c.of === 'string' && c.of) o.of = c.of;
  if (typeof c.act === 'string' && PK_MOVES[c.act]) o.act = c.act;
  if (typeof c.baked === 'string' && c.baked) o.baked = c.baked;
  // (FEAT-369: where an imported clip came from; localOnly: its licence forbids redistributing it, so never shipped)
  if (c.source && typeof c.source === 'object') o.source = { from: String(c.source.from ?? 'file').slice(0, 40), file: String(c.source.file ?? '').slice(0, 120), licence: c.source.licence == null ? null : String(c.source.licence).slice(0, 40), localOnly: !!c.source.localOnly };
  if (!o.needs.kinds.length) o.needs.kinds = ['human'];
  for (const [b, B] of Object.entries(c.bones ?? {})) if (ADJ_BONES.includes(b) && B) o.bones[b] = { amp: clamp(num(B.amp, 1), 0, 3), keys: keys(B.keys, 3) };
  for (const t of ['handL', 'handR', 'footL', 'footR']) {
    const K = keys(c.ik?.[t]?.keys, 4).map((k) => [k[0], clamp(k[1], -2, 2), clamp(k[2], -1, 3), clamp(k[3], -2, 2), clamp(k[4], 0, 1)]);
    if (K.length) o.ik[t] = { keys: K };
  }
  for (const e of Array.isArray(c.events) ? c.events : []) {
    if (!EVENT_TYPES[e?.type]) continue;
    const E = { u: clamp(num(e.u, 0), 0, 1), type: e.type };
    if (e.type === 'hit') {
      E.to = clamp(num(e.to, E.u + 0.1), E.u, 1);
      E.damage = clamp(num(e.damage, 8), 0, 200);
      E.reach = [clamp(num(e.reach?.[0], 0.4), 0, 5), clamp(num(e.reach?.[1], 1.2), 0, 5)].sort((a, b) => a - b);
      E.stun = clamp(num(e.stun, 0.4), 0, 5);
      E.zone = ['head', 'torso', 'legs'].includes(e.zone) ? e.zone : 'torso';
      E.limb = e.limb === 'foot' ? 'foot' : 'hand';
    }
    if (e.type === 'sound' || e.type === 'footstep') E.sound = String(e.sound ?? (e.type === 'footstep' ? 'step' : 'whoosh')).slice(0, 40);
    o.events.push(E);
  }
  o.events.sort((a, b) => a.u - b.u);
  // (WP-EMOKEYS) its emotion keys (left out when it has none)
  const emo = normalizeEmotionKeys(c.emotions);
  if (emo.length) o.emotions = emo;
  // its soundtrack (left out when it has none: the clips without stay as they were)
  const au = normalizeAudio(c.audio);
  if (au) o.audio = au;
  const cues = normalizeCues(c.cues, o.length, au ?? {});
  if (cues.length) o.cues = cues;
  const S = c.skill;
  if (S && typeof S === 'object' && S.discipline) {
    const tier = clamp(Math.round(num(S.tier, 1)), 1, 4);
    o.skill = { discipline: String(S.discipline), node: String(S.node || id), label: String(S.label ?? o.label).slice(0, 60), tier, cost: clamp(Math.round(num(S.cost, tier)), 0, 20), requires: (Array.isArray(S.requires) ? S.requires : []).map(String) };
  }
  return o;
}

/**
 * A new clip: from blank (the rest pose), a duplicate of a clip (it plays under the new keys:
 * its length, loop), or a recording of one (its pose sampled into keys over the rest pose:
 * recordFrom). o: { name, label, group, from: 'blank' | 'duplicate' | 'record', source, length, loop, keys }.
 */
export function newClip(o = {}, sourceInfo = null) {
  const c = normalizeClip({ name: o.name, label: o.label, group: o.group, length: o.length ?? sourceInfo?.duration ?? 1, loop: o.loop ?? sourceInfo?.loops ?? false, blendIn: o.blendIn, blendOut: o.blendOut, needs: o.needs });
  if (o.from === 'duplicate' && o.source) c.base = o.source;
  // (a parkour act duplicated or recorded: carried along its root path as the act is)
  if (o.source && PK_MOVES[o.source] && o.from !== 'blank') c.act = o.source;
  return c;
}

/* ---------- pose tools ---------- */
const MIRROR = { upperArmR: 'upperArmL', foreArmR: 'foreArmL', handR: 'handL', thighR: 'thighL', shinR: 'shinL', footR: 'footL' };
for (const [a, b] of Object.entries(MIRROR)) MIRROR[b] = a;
const IKM = { handL: 'handR', handR: 'handL', footL: 'footR', footR: 'footL' };
/** A rotation (XYZ Euler, rad) mirrored left to right (about the figure's x axis plane). */
const mRot = (v) => [v[0], -v[1], -v[2]];
/** The whole body at phase u: { bones: { b: [x, y, z] }, root: [x, y, z, rx, ry, rz], ik: { t: [x, y, z, w] } }. */
export function copyPose(c, u) {
  const P = { bones: {}, root: null, ik: {} };
  for (const [b, B] of Object.entries(c.bones)) if (B.keys.length) P.bones[b] = evalKeys(B.keys, u, c.loop, [0, 0, 0]);
  if (c.root.length) P.root = evalKeys(c.root, u, c.loop, [0, 0, 0, 0, 0, 0]);
  for (const [t, I] of Object.entries(c.ik)) if (I.keys.length) P.ik[t] = evalKeys(I.keys, u, c.loop, [0, 0, 0, 0]);
  return P;
}
/** A pose (copyPose's) keyed at phase u: every bone, the root, the IK ends it has. */
export function pastePose(c, u, P) {
  for (const [b, v] of Object.entries(P.bones)) setKey((c.bones[b] ??= { amp: 1, keys: [] }).keys, u, v);
  if (P.root) setKey(c.root, u, P.root);
  for (const [t, v] of Object.entries(P.ik ?? {})) setKey((c.ik[t] ??= { keys: [] }).keys, u, v);
  return c;
}
/** A pose mirrored left to right: the right arm's and leg's keys the left's and back, the spine's turn and roll the other way, the root's sideways the other way. */
export function mirrorPose(P) {
  const M = { bones: {}, root: null, ik: {} };
  for (const [b, v] of Object.entries(P.bones)) M.bones[MIRROR[b] ?? b] = mRot(v);
  if (P.root) M.root = [-P.root[0], P.root[1], P.root[2], P.root[3], -P.root[4], -P.root[5]];
  for (const [t, v] of Object.entries(P.ik)) M.ik[IKM[t]] = [-v[0], v[1], v[2], v[3]];
  return M;
}
/** The pose at phase u mirrored there (the bones the pose leaves out keyed at none: the mirror side gets the other's). */
export function mirrorAt(c, u) {
  const P = copyPose(c, u);
  for (const b of Object.keys(P.bones)) if (MIRROR[b] && !P.bones[MIRROR[b]]) P.bones[MIRROR[b]] = [0, 0, 0];
  // (an end keyed on one side only: the other side's let go there, weight 0)
  for (const t of Object.keys(P.ik)) if (!P.ik[IKM[t]]) P.ik[IKM[t]] = [0, 0, 0, 0];
  return pastePose(c, u, mirrorPose(P));
}
/** The whole clip mirrored: every key list swapped side for side and turned. */
export function mirrorClip(c) {
  const bones = {};
  for (const [b, B] of Object.entries(c.bones)) bones[MIRROR[b] ?? b] = { amp: B.amp, keys: B.keys.map((k) => [k[0], ...mRot(k.slice(1))]) };
  c.bones = bones;
  c.root = c.root.map((k) => [k[0], -k[1], k[2], k[3], k[4], -k[5], -k[6]]);
  const ik = {};
  for (const [t, I] of Object.entries(c.ik)) ik[IKM[t]] = { keys: I.keys.map((k) => [k[0], -k[1], k[2], k[3], k[4]]) };
  c.ik = ik;
  return c;
}
/** A limb snapped to a point at phase u: its IK keyed there (figure space, full weight). */
export function snapIK(c, u, limb, p, w = 1) {
  setKey((c.ik[limb] ??= { keys: [] }).keys, u, [p[0], p[1], p[2], w]);
  return c;
}

/**
 * A clip recorded into keys over the rest pose: n poses of src (a mixer clip: THREE.AnimationClip)
 * sampled evenly over it (loops: not its last, the same as its first), each bone's turn from the
 * rest pose (rest: the '_rest' clip) and the hips' move as the root.
 */
export function recordFrom(c, src, rest, n = 8) {
  const at = (clip, name, t) => {
    const tr = clip.tracks.find((x) => x.name === name);
    return tr ? Array.from(tr.createInterpolant().evaluate(t)) : null;
  };
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e = new THREE.Euler();
  const m = c.loop ? n : n + 1;
  c.bones = {};
  c.root = [];
  for (let i = 0; i < m; i++) {
    const u = i / n, t = u * src.duration;
    for (const b of ADJ_BONES) {
      const a = at(rest, b + '.quaternion', 0), s = at(src, b + '.quaternion', t);
      if (!a || !s) continue;
      q0.fromArray(a).invert().multiply(q1.fromArray(s));
      e.setFromQuaternion(q0, 'XYZ');
      setKey((c.bones[b] ??= { amp: 1, keys: [] }).keys, u, [e.x, e.y, e.z]);
    }
    const a = at(rest, 'hips.position', 0), s = at(src, 'hips.position', t);
    if (a && s) setKey(c.root, u, [s[0] - a[0], s[1] - a[1], s[2] - a[2], 0, 0, 0]);
  }
  // (a bone that does not move from the rest pose: no keys)
  for (const [b, B] of Object.entries(c.bones)) if (!B.keys.some((k) => k.slice(1).some((v) => Math.abs(v) > 1e-4))) delete c.bones[b];
  if (!c.root.some((k) => k.slice(1).some((v) => Math.abs(v) > 1e-4))) c.root = [];
  return c;
}

/* ---------- a built-in clip edited: its copy, keyed over it ---------- */
/** The id an override's clip has (it is played under the built-in's own id). */
export const overrideId = (builtin) => CUSTOM_PREFIX + 'edit_' + String(builtin).replace(/[^A-Za-z0-9_]/g, '');
/**
 * The editable copy of a built-in clip (info: its duration and whether it loops: operator/rig.js
 * clipInfo): no keys yet, its base the built-in itself, so it plays exactly as the built-in until
 * an edit keys something over it (its bones turned, the root moved, a hand or foot pinned).
 */
export function overrideClip(builtin, info = {}, label = builtin) {
  return normalizeClip({ id: overrideId(builtin), name: String(label), label: String(label), group: 'Edited', base: builtin, of: builtin, length: info.duration ?? 1, loop: info.loops ?? false });
}
/** How far either side of an edit (a phase) the motion eases into it: about a quarter of a second, 4..20 % of the clip. */
export const spanFor = (length) => clamp(0.25 / Math.max(0.1, length), 0.04, 0.2);
/**
 * A key set at phase u so that only the motion round it changes: where there is no key within
 * span before (or after) it, one is put there first holding the curve as it is there (rest: its
 * value with no keys: no change, for a layer over a clip; a limb not pinned, weight 0), so the
 * edit eases in and out over span on either side (Catmull-Rom: operator/animAdjust.js evalKeys).
 */
export function keyLocal(keys, u, v, rest, span = 0.1, loop = false) {
  const now = (x) => (keys.length ? evalKeys(keys, x, loop, rest.slice()) : rest.slice());
  const a = u - span, b = u + span;
  const before = keys.some((k) => k[0] < u - 1e-3 && k[0] >= a - 1e-6), after = keys.some((k) => k[0] > u + 1e-3 && k[0] <= b + 1e-6);
  const va = a > 1e-3 && !before ? now(a) : null, vb = b < 1 - 1e-3 && !after ? now(b) : null;
  if (va) setKey(keys, a, va);
  if (vb) setKey(keys, b, vb);
  setKey(keys, u, v);
  return keys;
}
/** A clip (a built-in's copy, or a custom one) saved as a new animation in the library (o: { name, label, group }): its id. */
export function saveAsClip(lib, src, o = {}) {
  // (a parkour act's copy keeps its move: the new clip is carried along the act's root path)
  const act = src.act ?? [src.of, src.base, src.baked].find((k) => PK_MOVES[k]) ?? null;
  const c = normalizeClip({ ...JSON.parse(JSON.stringify(src)), id: null, of: null, act, name: o.name || src.name, label: o.label || o.name || src.label, group: o.group || src.group });
  let id = c.id, n = 2;
  while (lib.clips[id] || CUSTOM[id]) id = c.id + n++;
  c.id = id;
  lib.clips[id] = c;
  return id;
}

/** The parkour move a clip is carried along (ai/parkour.js MOVES): a built-in act's own, a copy's or a Save-as's act; else null. */
export function parkourMoveOf(id) {
  if (PK_MOVES[id]) return id;
  const c = CUSTOM[id] ?? OVERRIDE[id];
  return c?.act && PK_MOVES[c.act] ? c.act : null;
}

/* ---------- the built-in's motion sampled: the curves' base line, and "Bake to keys" ---------- */
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _eu = new THREE.Euler();
const trackAt = (clip, name, t) => {
  const tr = clip?.tracks.find((x) => x.name === name);
  return tr ? Array.from(tr.createInterpolant().evaluate(Math.max(0, Math.min(clip.duration, t)))) : null;
};
/**
 * A mixer clip (src: THREE.AnimationClip) sampled at n + 1 phases (i / n): each bone's turn from
 * the rest pose (rest: the '_rest' clip), as XYZ Euler (rad), and the hips moved from where they
 * rest (m). → { n, bones: { b: [[x, y, z] per phase] }, root: [[x, y, z] per phase] }. The curves
 * show it as the built-in's motion under an edited copy's keys (its "base line").
 */
export function sampleBase(src, rest, n = 48) {
  const out = { n, bones: {}, root: [] };
  if (!src) return out;
  for (const b of ADJ_BONES) {
    const a = trackAt(rest, b + '.quaternion', 0);
    if (!a || !trackAt(src, b + '.quaternion', 0)) continue;
    const A = [];
    for (let i = 0; i <= n; i++) {
      const s = trackAt(src, b + '.quaternion', (i / n) * src.duration);
      _qa.fromArray(a).invert().multiply(_qb.fromArray(s));
      _eu.setFromQuaternion(_qa, 'XYZ');
      A.push([_eu.x, _eu.y, _eu.z]);
    }
    out.bones[b] = A;
  }
  const h0 = trackAt(rest, 'hips.position', 0);
  for (let i = 0; i <= n; i++) {
    const s = trackAt(src, 'hips.position', (i / n) * src.duration);
    out.root.push(s && h0 ? [s[0] - h0[0], s[1] - h0[1], s[2] - h0[2]] : [0, 0, 0]);
  }
  return out;
}
/**
 * "Bake to keys": a clip (a built-in's edited copy, its base the built-in; or a custom clip over a
 * clip) recorded into keys over the rest pose, so the whole motion is there to retime and edit.
 * At each sample (o.fps a second, 8..96 of them) every bone's turn is the base's (src: its mixer
 * clip) with the copy's key over it (rest⁻¹ · src · key, as the layer plays it:
 * operator/animAdjust.js), the root the hips' move plus the copy's root keys; its IK pins and
 * events kept. Its base becomes '_rest' (baked: what it was recorded from). The base's other
 * tracks (the weapon, the fingers) and what the game lays over it at run time (planted hands, a
 * parkour act's root path: its act is kept for that) are not keys.
 */
export function bakeClip(c, src, rest, o = {}) {
  const fps = o.fps ?? 12;
  const n = Math.max(8, Math.min(96, Math.round(c.length * fps)));
  const B = normalizeClip(JSON.parse(JSON.stringify(c)));
  const m = B.loop ? n : n + 1;
  const bones = {}, root = [];
  const v3 = [0, 0, 0], v6 = [0, 0, 0, 0, 0, 0];
  for (const b of ADJ_BONES) {
    const a = trackAt(rest, b + '.quaternion', 0);
    const has = !!(src && trackAt(src, b + '.quaternion', 0));
    const K = c.bones[b]?.keys ?? [];
    if (!a || (!has && !K.length)) continue;
    const keys = [];
    for (let i = 0; i < m; i++) {
      const u = i / n;
      const s = has ? trackAt(src, b + '.quaternion', u * src.duration) : a;
      _qa.fromArray(a).invert().multiply(_qb.fromArray(s));
      if (K.length) {
        evalKeys(K, u, c.loop, v3);
        _qa.multiply(_qc.setFromEuler(_eu.set(v3[0], v3[1], v3[2], 'XYZ')));
      }
      _eu.setFromQuaternion(_qa, 'XYZ');
      keys.push([u, _eu.x, _eu.y, _eu.z]);
    }
    if (keys.some((k) => Math.abs(k[1]) + Math.abs(k[2]) + Math.abs(k[3]) > 1e-4)) bones[b] = { amp: 1, keys };
  }
  const h0 = trackAt(rest, 'hips.position', 0);
  for (let i = 0; i < m; i++) {
    const u = i / n;
    const s = src && h0 ? trackAt(src, 'hips.position', u * src.duration) : null;
    const r = c.root.length ? evalKeys(c.root, u, c.loop, v6) : [0, 0, 0, 0, 0, 0];
    root.push([u, (s ? s[0] - h0[0] : 0) + r[0], (s ? s[1] - h0[1] : 0) + r[1], (s ? s[2] - h0[2] : 0) + r[2], r[3], r[4], r[5]]);
  }
  B.bones = bones;
  B.root = root.some((k) => k.slice(1).some((x) => Math.abs(x) > 1e-4)) ? root : [];
  const from = c.baked ?? (c.base !== '_rest' ? c.base : c.of) ?? null;
  if (from) B.baked = from;
  const act = c.act ?? [c.of, c.base].find((k) => PK_MOVES[k]);
  if (act) B.act = act;
  B.base = '_rest';
  return B;
}

/* ---------- the project's shipped animations (src/files/clips.js) ---------- */
let SHIPPED_N = null;
/** The animations shipped with the game (src/files/clips.js), normalized. */
export function shippedLibrary() {
  return (SHIPPED_N ??= normalizeLibrary(SHIPPED ?? {}));
}
/** (tests) the shipped animations replaced: what installCustom lays under the browser's. */
export function setShipped(lib) {
  SHIPPED_N = normalizeLibrary(lib ?? {});
  return SHIPPED_N;
}
/** Two libraries as one: b's clips, overrides and disciplines over a's. */
export function mergeLibraries(a = emptyLibrary(), b = emptyLibrary()) {
  return { clips: { ...(a.clips ?? {}), ...(b.clips ?? {}) }, disciplines: { ...(a.disciplines ?? {}), ...(b.disciplines ?? {}) }, overrides: { ...(a.overrides ?? {}), ...(b.overrides ?? {}) } };
}
/** A built-in's saved copy: the browser's, else the project's shipped one (null: none). */
export function savedOverride(id, lib = LIB) {
  return lib?.overrides?.[id] ?? shippedLibrary().overrides[id] ?? null;
}
/**
 * The project's file as it should be with this library's animations in it (the Rig's "⇪ To the
 * project", scripts/clips.mjs): the shipped ones, this library's over them. ids (optional): only
 * those clips and overrides added. → { kind: 'fireSim.clips', version, clips, disciplines, overrides }.
 */
export function projectLibrary(lib = LIB, ids = null) {
  const L = normalizeLibrary(lib);
  if (ids) {
    const keep = new Set(ids);
    for (const k of Object.keys(L.clips)) if (!keep.has(k)) delete L.clips[k];
    for (const k of Object.keys(L.overrides)) if (!keep.has(k)) delete L.overrides[k];
  }
  // (FEAT-369: a local-only clip, a Mixamo or Agora motion, stays in this browser: never written into the project)
  for (const [k, c] of Object.entries(L.clips)) if (c.source?.localOnly) delete L.clips[k];
  return { kind: 'fireSim.clips', version: 1, ...normalizeLibrary(mergeLibraries(shippedLibrary(), L)) };
}

/* ---------- the library ---------- */
const KEY = 'fireSim.customAnims';
export function emptyLibrary() {
  return { clips: {}, disciplines: {}, overrides: {} };
}
export function normalizeLibrary(L = {}) {
  const o = emptyLibrary();
  for (const c of Object.values(L?.clips ?? {})) {
    const n = normalizeClip(c);
    o.clips[n.id] = n;
  }
  for (const [k, c] of Object.entries(L?.overrides ?? {})) {
    if (!c || !k || k.startsWith(CUSTOM_PREFIX)) continue;
    // (its base the built-in, unless it was baked into keys over the rest pose: bakeClip)
    o.overrides[k] = normalizeClip({ ...c, of: k, base: c.base === '_rest' ? '_rest' : k, id: overrideId(k) });
  }
  for (const [k, D] of Object.entries(L?.disciplines ?? {})) {
    if (!/^[A-Za-z][\w-]*$/.test(k) || (DISCIPLINES[k] && !DISCIPLINES[k].custom)) continue;
    o.disciplines[k] = { label: String(D?.label ?? k).slice(0, 40), icon: String(D?.icon ?? '✦').slice(0, 4), colour: /^#[0-9a-f]{6}$/i.test(D?.colour) ? D.colour : '#7c6cd8' };
  }
  return o;
}
export function loadCustom(storage = globalThis.localStorage) {
  try {
    return normalizeLibrary(JSON.parse(storage?.getItem(KEY) ?? '{}'));
  } catch {
    return emptyLibrary();
  }
}
export function saveCustom(lib, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(normalizeLibrary(lib)));
    return true;
  } catch {
    return false;
  }
}
/** A key for a new discipline from its name. */
export const disciplineKey = (name) => 'd_' + clipId(name).slice(CUSTOM_PREFIX.length);
/** The agents, the archetypes' adjustments and the custom clips and disciplines as one JSON (export). */
export function exportAll({ agents = [], animSets = {}, custom = emptyLibrary() } = {}) {
  return JSON.stringify({ kind: 'fireSim.library', version: 1, agents, animSets, custom: normalizeLibrary(custom) }, null, 2);
}
/** Back from exportAll's JSON: { agents, animSets, custom } (what is missing empty). */
export function importAll(text) {
  const J = typeof text === 'string' ? JSON.parse(text) : text;
  return { agents: Array.isArray(J?.agents) ? J.agents : [], animSets: J?.animSets && typeof J.animSets === 'object' ? J.animSets : {}, custom: normalizeLibrary(J?.custom ?? {}) };
}

/* ---------- in use ---------- */
let INSTALLED = { clips: [], nodes: [], discs: [], melee: [], acts: [], overrides: [] };
let LIB = emptyLibrary();
/** The library in use (installCustom's). */
export const customLibrary = () => LIB;
function uninstall() {
  for (const id of INSTALLED.clips) {
    delete CUSTOM[id];
    delete LABELS[id];
    delete ONCE[id];
  }
  for (const id of INSTALLED.melee) delete MELEE[id];
  for (const id of INSTALLED.overrides) delete OVERRIDE[id];
  for (const [d, n] of INSTALLED.nodes) {
    if (DISCIPLINES[d]) delete DISCIPLINES[d].nodes[n];
    delete NODES[n];
  }
  for (const [a, prev] of INSTALLED.acts) {
    if (prev) ACT_NODE[a] = prev;
    else delete ACT_NODE[a];
  }
  for (const k of INSTALLED.discs) {
    delete DISCIPLINES[k];
    const i = DISCIPLINE_KEYS.indexOf(k);
    if (i >= 0) DISCIPLINE_KEYS.splice(i, 1);
  }
  INSTALLED = { clips: [], nodes: [], discs: [], melee: [], acts: [], overrides: [] };
}
/** Put a library in use (the previous one taken out first): its clips, disciplines, nodes and melee moves. Returns it. */
export function installCustom(lib = loadCustom()) {
  uninstall();
  LIB = normalizeLibrary(lib);
  // (the project's shipped animations under the browser's own: src/files/clips.js; an edit here wins)
  const USE = mergeLibraries(shippedLibrary(), LIB);
  for (const [k, D] of Object.entries(USE.disciplines)) {
    if (DISCIPLINES[k]) continue;
    DISCIPLINES[k] = { label: D.label, icon: D.icon, colour: D.colour, nodes: {}, custom: true };
    DISCIPLINE_KEYS.push(k);
    INSTALLED.discs.push(k);
  }
  // the built-in clips edited and saved: played in their place
  for (const [k, c] of Object.entries(USE.overrides)) {
    OVERRIDE[k] = c;
    INSTALLED.overrides.push(k);
  }
  const placed = [];
  for (const c of Object.values(USE.clips)) {
    CUSTOM[c.id] = c;
    LABELS[c.id] = c.label;
    if (!c.loop) ONCE[c.id] = 1;
    INSTALLED.clips.push(c.id);
    const S = c.skill;
    if (S && DISCIPLINES[S.discipline]) {
      const D = DISCIPLINES[S.discipline];
      let N = D.nodes[S.node];
      if (N && NODES[S.node]?.custom) N.acts.push(c.id);
      else if (!N && !NODES[S.node]) {
        N = D.nodes[S.node] = { label: S.label, tier: S.tier, cost: S.cost, acts: [c.id], requires: S.requires.slice(), custom: true };
        NODES[S.node] = { id: S.node, d: S.discipline, ...N, requires: N.requires };
        INSTALLED.nodes.push([S.discipline, S.node]);
        placed.push(S.node);
      }
      INSTALLED.acts.push([c.id, ACT_NODE[c.id]]);
      if (NODES[S.node]) ACT_NODE[c.id] = S.node;
    }
    // a hit window: a melee move (ai/melee.js: the AI picks it when its man has learnt it and the foe is in its reach)
    const hit = c.events.find((e) => e.type === 'hit');
    if (hit && !MELEE[c.id]) {
      MELEE[c.id] = { label: c.label, kind: 'strike', limb: hit.limb, dur: c.length, hit: hit.u * c.length, window: [hit.u * c.length, hit.to * c.length], reach: hit.reach, dmg: hit.damage, stun: hit.stun, zone: hit.zone, custom: true };
      INSTALLED.melee.push(c.id);
    }
  }
  // (what the nodes need: only nodes that are there)
  for (const n of placed) {
    NODES[n].requires = NODES[n].requires.filter((r) => NODES[r] && r !== n);
    DISCIPLINES[NODES[n].d].nodes[n].requires = NODES[n].requires;
  }
  return LIB;
}
/** Is the built-in clip id overridden (edited in the Rig and saved)? */
export const isOverridden = (id) => !!OVERRIDE[id];
/** The built-in clip shown for a custom one where it cannot be played (a stand-in, a crowd figure; a clip gone: idle). */
export function fallbackClip(id) {
  const c = CUSTOM[id];
  return c ? GROUP_FALLBACK[c.group] ?? 'idle' : 'idle';
}
