import { posed, toLocal } from '../sim/anatomy.js';
import { hasRadio, radioOf } from './comms.js';

/**
 * The headset camera and the command's intel board (docs/plans/PLAN1.md 7).
 *
 * A man with a headcam (ai/loadout.js `headcam`: a small camera on the left ear cup of his
 * headset, cabled to his radio) streams what he sees to the command of his side while he is
 * linked: a working set (ai/comms.js), the camera whole (`m.headcamBroken`: a round through it,
 * sim/wounds.js), not jammed (`w.jammers`: { p, r, type: 'comms' | 'gnss' }; GNSS jamming does
 * not cut the radio), within his set's range of the command post (`w.commandPost`, if there is
 * one; none: the command is off the map, always in range).
 *
 * The board (`w.intel[side]`): the contacts the command knows (hostile → { p, t, by, unit,
 * conf }), what reached it after the link's latency (LATENCY s), aging out (CONTACT_T s; the
 * confidence falling meanwhile); the feeds (man → { unit, squad, t, contact }) for a monitor wall.
 * The command pushes the board back to every linked team on its side: a linked team knows of
 * what another saw far off (ai/squad.js knownHostiles), and the command says so on the radio
 * ("Bravo, Command: two hostiles 300 metres north-east of you"). A team without a link works off
 * what it sees and hears itself.
 */
export const LATENCY = 1.0;
export const CONTACT_T = 60;
export const CONF_T = 20;
/** How far each set reaches the command post (m). */
export const LINK_R = { handheld: 1500, manpack: 6000 };
const BEARING = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** Has he a camera that works? */
export const hasHeadcam = (m) => !!m && !m.dead && !!m.kit?.headcam && !m.headcamBroken;

/** Is the radio jammed at p? */
export function jammedAt(w, p) {
  for (const j of w.jammers ?? []) {
    if (j.on === false || (j.type ?? 'comms') === 'gnss') continue;
    const q = j.p ?? [j.x ?? 0, 0, j.z ?? 0];
    if (Math.hypot(p[0] - q[0], p[2] - q[2]) < (j.r ?? 300)) return true;
  }
  return false;
}

/** His link to the command: 'ok' | 'none' (no working set) | 'jammed' | 'range'. */
export function linkOf(w, m) {
  if (!hasRadio(m)) return 'none';
  if (jammedAt(w, m.p)) return 'jammed';
  const cp = w.commandPost;
  if (cp && Math.hypot(m.p[0] - cp[0], m.p[2] - cp[2]) > (LINK_R[radioOf(m)] ?? LINK_R.handheld)) return 'range';
  return 'ok';
}
/** Does he stream to the board? */
export const streams = (w, m) => hasHeadcam(m) && linkOf(w, m) === 'ok';
/** Is the team linked to the command (any man of it with a link)? */
export const squadLinked = (w, sq) => sq.members().some((m) => !m.dead && linkOf(w, m) === 'ok');

/** The side's board. */
export function boardOf(w, side) {
  w.intel ??= {};
  return (w.intel[side] ??= { contacts: new Map(), queue: [], feeds: new Map() });
}

/** The board's contacts a team gets (linked; fresh enough): the hostiles. */
export function boardContacts(w, sq, maxAge = CONTACT_T) {
  const side = sq.host.side;
  if (!side || !w.intel?.[side] || !squadLinked(w, sq)) return [];
  const now = w.time;
  const out = [];
  for (const [h, c] of w.intel[side].contacts) if (!h.dead && now - c.t <= maxAge) out.push(h);
  return out;
}

const bearing = (from, to) => {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const a = Math.atan2(dx, -dz); // north is -z
  return `${Math.round(Math.hypot(dx, dz) / 10) * 10} metres ${BEARING[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]}`;
};

/**
 * Every step (sim/simulation.js): the linked men's views to the board, what has arrived on it,
 * the old aged out, and the command's word to each linked team of what it had not seen.
 */
export function stepIntel(w, squads) {
  const now = w.time;
  for (const sq of squads ?? []) {
    const side = sq.host?.side;
    if (!side) continue;
    const B = boardOf(w, side);
    const men = sq.members();
    // the feeds: each streaming man (what his camera shows; in contact first on a monitor wall)
    for (const m of men) {
      if (streams(w, m)) B.feeds.set(m, { unit: sq.unit, squad: m.squad, t: now, contact: !!sq.threat });
      else B.feeds.delete(m);
    }
    // what they see, from a man whose camera is on it (sq.spotBy: who of them sees each)
    for (const h of sq.seen ?? []) {
      if (h.dead) continue;
      const by = (sq.spotBy?.get(h) ?? []).find((m) => streams(w, m));
      if (by) B.queue.push({ h, p: h.p.slice(), t: now, due: now + LATENCY, by, unit: sq.unit });
    }
  }
  for (const side of Object.keys(w.intel ?? {})) {
    const B = w.intel[side];
    // arrived (after the link's latency)
    const keep = [];
    for (const r of B.queue) {
      if (r.due > now) {
        keep.push(r);
        continue;
      }
      const c = B.contacts.get(r.h);
      if (!c || c.t <= r.t) B.contacts.set(r.h, { p: r.p, t: r.t, by: r.by, unit: r.unit, conf: 1 });
    }
    B.queue = keep;
    for (const [h, c] of B.contacts) {
      c.conf = Math.exp(-(now - c.t) / CONF_T);
      if (h.dead || now - c.t > CONTACT_T) B.contacts.delete(h);
    }
    for (const m of B.feeds.keys()) if (m.dead) B.feeds.delete(m);
  }
  // the command's word: to each linked team, the contacts it has not seen itself (once each)
  for (const sq of squads ?? []) {
    const side = sq.host?.side;
    if (!side || !w.intel?.[side] || !squadLinked(w, sq)) continue;
    const told = (sq.toldOf ??= new Set());
    const own = new Set(sq.seen ?? []);
    const fresh = [];
    for (const [h, c] of w.intel[side].contacts) if (!told.has(h) && !own.has(h) && c.unit !== sq.unit && now - c.t < 10) fresh.push([h, c]);
    if (!fresh.length) continue;
    for (const [h] of fresh) told.add(h);
    const al = sq.members().filter((m) => !m.dead);
    if (!al.length) continue;
    const c0 = [al.reduce((s, m) => s + m.p[0], 0) / al.length, 0, al.reduce((s, m) => s + m.p[2], 0) / al.length];
    const p = [fresh.reduce((s, [, c]) => s + c.p[0], 0) / fresh.length, 0, fresh.reduce((s, [, c]) => s + c.p[2], 0) / fresh.length];
    const n = fresh.length;
    const text = `${sq.unit}, Command: ${NUM[n] ?? n} hostile${n > 1 ? 's' : ''} ${bearing(c0, p)} of your position, seen by ${fresh[0][1].unit}`;
    const to = sq.radioMan?.() ?? al[0];
    sq.host.radio?.(to, text, 'intel');
    sq.lastIntelText = text;
  }
}

/** Where the camera is on him (his own frame, sim/anatomy.js): on the left ear cup, at his ear. */
export function headcamAt(e) {
  const head = posed(e).find((s) => s.seg.id === 'head');
  if (!head) return null;
  const y = (head.a[1] + head.b[1]) / 2;
  const z = (head.a[2] + head.b[2]) / 2;
  const x = (head.a[0] + head.b[0]) / 2 + head.seg.r + 0.015;
  return [x, y, z];
}
/** Within this of the camera, a round goes through it (m). */
export const HEADCAM_R = 0.05;
/**
 * A round at p (world) into man e: through his headcam (on the left ear cup of his headset)?
 * Breaks it and returns true.
 */
export function headcamStrike(e, p) {
  if (!hasHeadcam(e)) return false;
  const at = headcamAt(e);
  if (!at) return false;
  const q = toLocal(e, p);
  const hit = Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) < HEADCAM_R + 0.03;
  if (hit) e.headcamBroken = true;
  return hit;
}
