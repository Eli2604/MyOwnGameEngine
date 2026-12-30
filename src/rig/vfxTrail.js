/**
 * Light painting (FEAT-365): a VFX effect fixed to a bone of the figure or to a held prop's tip, and
 * its light trail, a ribbon that records where the attachment went and keeps it as a long exposure
 * would. Its numbers: src/files/rules/lightPaint.json.
 *
 *   attach   { bone, prop, offset }   bone: one of ATTACH_BONES (a hand, the head…); prop: a held prop
 *            (LP.props: held, torch, sparkler, lightStick): its tip read from the 📦 object in that hand
 *            (WP-LIGHTPAINT2: a node of its file named tip…, else its bounds' far end), else the prop's
 *            fixed tip in the hand's frame; offset (m): in the bone's frame, added to the prop's tip.
 *            null: the effect is not on the stage.
 *   world    { all } | { names } (WP-LIGHTPAINT2): also on the men in Play and in a film's world scene
 *            (rig/vfxWorld.js); null: the Rig's stage only.
 *   trail    { on, life, width, glow, opacity, fadePow, colour, colour2, fade, dark } or null
 *            life (s; 0: kept until cleared), colour at the head, colour2 at the end of its life (with
 *            life 0: at the oldest point), fade 'age' (it fades out as it ages) or 'none' (a long
 *            exposure: every point as bright till it goes), glow (× its colour into the HDR: the bloom
 *            takes it), dark (the stage dimmed while it paints).
 *   keys     a key's `trail: { on, width, glow, opacity, colour, colour2 }` keys the trail over time
 *            (on off and on: the pen lifted; sampleTrail).
 *
 *   TrailRecorder   the points of one trail: push(p, t) keeps a point when it has moved far enough
 *                   (decimate: minDist, and minAngle of a turn, or maxDist on a straight), its head
 *                   always on the attachment; a jump (breakDist) or the pen lifted starts a new stroke;
 *                   at most maxPoints (the oldest dropped); prune(now) drops the points past their life.
 *   trailFade(age, T)   a point's brightness by its age (0..1)
 *
 * Pure: no three.js, no DOM.
 */
import LP from '../files/rules/lightPaint.json' with { type: 'json' };
import { ATTACH_BONES } from './attachPoints.js';

export const LIGHT_PAINT = LP;
/** The bones an effect may hang from (the human's attach points' bones, and the gun's). */
export const VFX_ATTACH_BONES = [...ATTACH_BONES.filter((b) => b !== 'headFrame'), 'weapon'];
export const VFX_PROPS = Object.keys(LP.props);
export const TRAIL_SPEC = LP.trail.spec;
export const TRAIL_NUMERIC = Object.keys(TRAIL_SPEC);
export const TRAIL_FADES = LP.trail.fades;
/** What a key may hold of the trail. */
export const TRAIL_KEYED = ['on', 'width', 'glow', 'opacity', 'colour', 'colour2'];

const num = (v, d, lo, hi) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '').trim()) ? String(v).trim().toLowerCase() : d);
const r5 = (x) => Math.round(x * 100000) / 100000;

/** An attachment kept clean (null: none). */
export function normalizeAttach(a) {
  if (!a || typeof a !== 'object') return null;
  const prop = VFX_PROPS.includes(a.prop) ? a.prop : null;
  const bone = VFX_ATTACH_BONES.includes(a.bone) ? a.bone : prop ? LP.props[prop].bone : null;
  if (!bone && !prop) return null;
  const offset = [0, 1, 2].map((k) => r5(num(a.offset?.[k], 0, -2, 2)));
  return prop ? { bone, prop, offset } : { bone, offset };
}

/** One trail setting kept in its range. */
export function cleanTrailParam(k, v) {
  if (k === 'on' || k === 'dark') return v === undefined ? undefined : !!v;
  if (k === 'colour') return hex(v, LP.trail.colour);
  if (k === 'colour2') return hex(v, LP.trail.colour2);
  if (k === 'fade') return TRAIL_FADES.includes(v) ? v : TRAIL_FADES[0];
  const s = TRAIL_SPEC[k];
  return s ? num(v, s.value, s.min, s.max) : undefined;
}

/** A trail kept clean (null: none). */
export function normalizeTrail(t) {
  if (!t || typeof t !== 'object') return null;
  const out = { on: t.on === undefined ? true : !!t.on };
  for (const k of TRAIL_NUMERIC) out[k] = cleanTrailParam(k, t[k]);
  out.colour = cleanTrailParam('colour', t.colour);
  out.colour2 = cleanTrailParam('colour2', t.colour2);
  out.fade = cleanTrailParam('fade', t.fade);
  out.dark = !!t.dark;
  return out;
}

/** A new trail: the defaults, or the light-painting preset's (lp). */
export const defaultTrail = (lp = false) => normalizeTrail(lp ? LP.trail.lightPaint : { on: true });

/** A key's trail part kept clean (only what it holds), or undefined. */
export function normalizeTrailKey(q) {
  if (!q || typeof q !== 'object') return undefined;
  const out = {};
  for (const k of TRAIL_KEYED) if (q[k] !== undefined && q[k] !== null) out[k] = cleanTrailParam(k, q[k]);
  return Object.keys(out).length ? out : undefined;
}

const rgbOf = (h) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h ?? '') ?? [0, 'ff', 'ff', 'ff']; return [1, 2, 3].map((i) => parseInt(m[i], 16)); };
export const rgb01 = (h) => rgbOf(h).map((v) => v / 255);
function mixHex(a, b, u) {
  const A = rgbOf(a), B = rgbOf(b);
  return `#${A.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (B[i] - v) * u))).toString(16).padStart(2, '0')).join('')}`;
}
const smooth = (u) => u * u * (3 - 2 * u);

/** The trail at time t: its settings overlaid with its keys (numbers blended, colours mixed, on stepped). null: no trail. */
export function sampleTrail(def, t = 0) {
  const T = normalizeTrail(def?.trail);
  if (!T) return null;
  const ks = (def.keys ?? []).filter((q) => q.trail).slice().sort((a, b) => a.t - b.t);
  for (const k of TRAIL_KEYED) {
    const list = ks.filter((q) => q.trail[k] !== undefined);
    if (!list.length) continue;
    if (k === 'on') {
      T.on = (list.filter((q) => q.t <= t).at(-1) ?? list[0]).trail.on;
      continue;
    }
    if (list.length === 1 || t <= list[0].t) { T[k] = list[0].trail[k]; continue; }
    if (t >= list.at(-1).t) { T[k] = list.at(-1).trail[k]; continue; }
    let i = 0;
    while (i < list.length - 2 && t >= list[i + 1].t) i++;
    const span = list[i + 1].t - list[i].t;
    const u = span > 0 ? smooth(Math.max(0, Math.min(1, (t - list[i].t) / span))) : 1;
    const a = list[i].trail[k], b = list[i + 1].trail[k];
    T[k] = typeof a === 'number' ? a + (b - a) * u : mixHex(a, b, u);
  }
  return T;
}

/** A point's brightness by its age (s) for trail T: 1 while new; with fade 'age' down to 0 at its life (by fadePow); 0 past its life. */
export function trailFade(age, T) {
  const life = T?.life ?? 0;
  if (life > 0 && age >= life) return 0;
  if (!(life > 0) || T.fade === 'none') return 1;
  return Math.pow(Math.max(0, 1 - age / life), T.fadePow ?? 1);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dist = (a, b) => len(sub(a, b));
/** The angle (degrees) between two directions (0 with a zero one). */
function angleDeg(a, b) {
  const la = len(a), lb = len(b);
  if (la < 1e-9 || lb < 1e-9) return 0;
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/**
 * One trail's points: [{ p: [x, y, z], t, colour, width, brk }] oldest first; brk: a new stroke starts at
 * it (no ribbon from the point before). The last point is the head: it moves with the attachment until
 * it is kept.
 */
export class TrailRecorder {
  constructor(o = {}) {
    const D = LP.decimate;
    this.minDist = o.minDist ?? D.minDist;
    this.maxDist = o.maxDist ?? D.maxDist;
    this.minAngle = o.minAngle ?? D.minAngle;
    this.breakDist = o.breakDist ?? D.breakDist;
    this.maxPoints = Math.max(4, o.maxPoints ?? D.maxPoints);
    this.points = [];
    this.lifted = true;
  }
  /** The pen lifted (the trail keyed off): the next point starts a new stroke. */
  lift() {
    this.lifted = true;
  }
  clear() {
    this.points.length = 0;
    this.lifted = true;
  }
  /** The attachment at p (world, m) at time t; look: { colour, width } of the trail now. → whether a point was kept. */
  push(p, t, look = {}) {
    const P = this.points;
    const pt = { p: [p[0], p[1], p[2]], t, colour: look.colour, width: look.width, brk: false };
    const n = P.length;
    if (!n || this.lifted || dist(P[n - 1].p, p) > this.breakDist) {
      // (a new stroke: its first point and its head)
      pt.brk = true;
      P.push(pt, { ...pt, p: [...pt.p], brk: false });
      this.lifted = false;
      return this.cap(), true;
    }
    const head = P[n - 1], kept = P[n - 2];
    const d = dist(kept.p, p);
    // (kept: on a straight every maxDist; where it turns by minAngle or more, from minDist on)
    const before = n >= 3 && !kept.brk ? sub(kept.p, P[n - 3].p) : null;
    const keep = d >= this.maxDist || (d >= this.minDist && !!before && angleDeg(before, sub(p, kept.p)) >= this.minAngle);
    if (keep) {
      // (the head kept where it is now; a new head)
      Object.assign(head, pt, { brk: false });
      P.push({ ...pt, p: [...pt.p] });
      this.cap();
      return true;
    }
    Object.assign(head, pt, { brk: false });
    return false;
  }
  cap() {
    const P = this.points;
    if (P.length > this.maxPoints) {
      P.splice(0, P.length - this.maxPoints);
      P[0].brk = true;
    }
  }
  /** The points older than life (s) at now dropped (life 0: none). The head stays while the pen is down. */
  prune(now, life) {
    if (!(life > 0)) return;
    const P = this.points;
    let i = 0;
    while (i < P.length - (this.lifted ? 0 : 1) && now - P[i].t >= life) i++;
    if (i) {
      P.splice(0, i);
      if (P.length) P[0].brk = true;
    }
  }
}

/** The light-painting preset's numbers (LP.preset, LP.trail.lightPaint, LP.dark, LP.attach). */
export const lightPaintPreset = () => ({ params: { ...LP.preset.params }, trail: defaultTrail(true), attach: normalizeAttach(LP.attach), dark: { ...LP.dark } });

/**
 * A prop's tip in its bone's frame plus the offset: { bone, prop, at: [x, y, z], offset } (null: no attachment).
 * at: the prop's fixed tip (the rules'), used while his hand holds no 📦 object (rig/vfxStage.js attachWorld
 * reads the object's own tip when it does: heldTipNode, tipFromBounds).
 */
export function attachLocal(a) {
  const A = normalizeAttach(a);
  if (!A) return null;
  // (in the left hand: its tip there where the rules give one, atL)
  const tip = A.prop ? (A.bone === 'handL' && LP.props[A.prop].atL) || LP.props[A.prop].at : [0, 0, 0];
  return { bone: A.bone, prop: A.prop ?? null, at: [0, 1, 2].map((k) => tip[k] + A.offset[k]), offset: [...A.offset] };
}

/* ---------- WP-LIGHTPAINT2: a held prop's tip from the 📦 object in his hand ---------- */

export const HELD_TIP = LP.heldTip;
const TIP_NAMES = new Set(LP.heldTip.names.map((s) => s.toLowerCase()));

/** Whether a node of the object's file names its tip (an empty named tip, lens, flame, muzzle…: LP.heldTip.names). */
export const isTipName = (name) => TIP_NAMES.has(String(name ?? '').trim().toLowerCase());

/** A tip given in a node's extras (glTF extras → userData; LP.heldTip.extras: [x, y, z] in that node's frame), or null. */
export function tipExtras(userData) {
  const v = userData?.[LP.heldTip.extras];
  return Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x)) ? v.map(Number) : null;
}

/**
 * The tip of an object from its bounds (min, max: its box in the holder's frame, m; grip: where his hand holds it,
 * the holder's origin by default): the middle of the end of its longest axis that is farther from the grip, pulled
 * in by LP.heldTip.inset of that length. null: an empty box.
 */
export function tipFromBounds(min, max, grip = [0, 0, 0]) {
  if (!min || !max || [0, 1, 2].some((k) => !(max[k] >= min[k]))) return null;
  const s = [0, 1, 2].map((k) => max[k] - min[k]);
  const k = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2;
  const c = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  const far = Math.abs(max[k] - grip[k]) >= Math.abs(min[k] - grip[k]) ? 1 : -1;
  const at = [...c];
  at[k] = far > 0 ? max[k] - s[k] * LP.heldTip.inset : min[k] + s[k] * LP.heldTip.inset;
  return at.map(r5);
}

/* ---------- WP-LIGHTPAINT2: the effects on the men in Play and in a film's world scene ---------- */

export const VFX_WORLD = LP.world;

/**
 * Who wears the effect in Play and in a film's world scene (rig/vfxWorld.js), kept clean: { all: true } every man
 * (an effect on a held prop: every man holding a 📦 object in that hand), or { names: [...] } the men of these names
 * (an agent's name as the Rig and the squads give it); null: the Rig's stage only.
 */
export function normalizeWorld(w) {
  if (!w || typeof w !== 'object') return w === true ? { all: true } : null;
  if (w.all) return { all: true };
  const names = [...new Set((Array.isArray(w.names) ? w.names : typeof w.names === 'string' ? [w.names] : []).map((s) => String(s ?? '').trim().slice(0, 60)).filter(Boolean))].slice(0, LP.world.maxNames);
  return names.length ? { names } : null;
}

/** Whether an effect is set on man e ({ name }) in the world. heldOn(bone): whether he holds a 📦 object on that hand (for { all } with a held prop). */
export function vfxOnMan(def, e, heldOn = null) {
  const W = normalizeWorld(def?.world);
  if (!W || !def.attach || !e) return false;
  if (W.names) {
    const n = String(e.name ?? '').trim().toLowerCase();
    return !!n && W.names.some((s) => s.toLowerCase() === n);
  }
  // (everyone: an effect on a held prop only on those who hold one there; a torch's flame on every empty hand would not do)
  if (def.attach.prop && heldOn) return !!heldOn(def.attach.bone);
  return true;
}
