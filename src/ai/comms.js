import { friendliesOf } from './retreatRadio.js';

/**
 * Radios: who can talk to whom.
 *
 * Each man carries the set his kit says (ai/loadout.js `radio`: none, a handheld in a pouch on
 * the left of his chest, a manpack in his backpack); a man without a kit has a handheld. A round
 * through the set (`radioStrike`, from sim/wounds.js) breaks it: `m.radioBroken`.
 *  - In the team: the radio man is the one with a working set (the commander first); with none
 *    left, the team's calls are shouts (heard as far as a shout carries) and hand signals.
 *  - Between teams: a call goes out only if the team has a working set and reaches only the
 *    teams that have one (`radioPeers`). A team that loses its last set drops out of the net;
 *    the others notice ("lost comms with Bravo") and stop counting on it.
 *  - What a team knows of the enemy from the others (ai/squad.js knownHostiles): by radio from any
 *    team in the net within SHARE_R; without it only from men near enough to shout (VOICE_R).
 */
export const VOICE_R = 25;

/**
 * The people of an age before radios (operator/rig.js outfits): a seaman, a villager, a gentleman
 * of the 1780s, a pirate, a king and his court, a knight, a samurai. They carry no set whatever their
 * kit says, and what their team calls is shouted in their own words (periodWords), never the modern
 * net's "Alpha, noise 13 metres north".
 */
export const PERIOD_OUTFITS = new Set(['sailor', 'period', 'gentleman', 'pirate', 'royal', 'jester', 'king', 'knight', 'samurai', 'magician', 'kungfu', 'ninja']);
/** Is he a man of a time before radio (his outfit; a voyage's crewman; a place of that age: era < 1900)? */
// (his outfit, or his archetype: the arena's knights and samurai are dressed by it, ai/archetypes.js, and carry no outfit of their own)
export const periodMan = (m, era = null) => !!m && (PERIOD_OUTFITS.has(m.outfit?.id) || PERIOD_OUTFITS.has(m.archetype) || m.voyageCrew != null || (era != null && era < 1900));
/**
 * A squad's call in the words of a man of the 1780s (or older): shouted, no unit names, no grid, no
 * metres. null: nothing he would shout (a "copy", a radio check, intel off the net).
 */
export function periodWords(text, kind = '') {
  const t = String(text ?? '').toLowerCase();
  if (kind === 'reply' || kind === 'intel' || kind === 'none' || /\bcopy\b|no response|comms|\bout$/.test(t)) return null;
  if (kind === 'manDown' || /man down/.test(t)) return 'Man down! Fetch the surgeon!';
  if (kind === 'blocked' || /way blocked/.test(t)) return 'No way through here! Go round!'; // (ai/blockedWay.js has the words for each cause)
  if (kind === 'contact' || /contact/.test(t)) return 'There! To arms, lads!';
  if (kind === 'threat' || /threat/.test(t)) return 'They are moving! There, look!';
  if (/investigate|noise|tracks|birds|explosion|last known/.test(t)) return 'What was that? You two, go and look.';
  if (/fall(ing)? back|retreat|rally/.test(t)) return 'Fall back! Back to me!';
  if (/flank|pursu|engage|advance|move/.test(t)) return 'After them! Go on!';
  return null;
}

/** His set: 'none' | 'handheld' | 'manpack', or 'broken' (a man of a time before radio: none). */
export function radioOf(m) {
  if (!m) return 'none';
  if (m.radioBroken) return 'broken';
  if (periodMan(m)) return 'none';
  return m.kit?.radio ?? 'handheld';
}
/** Can he talk on the radio? */
export const hasRadio = (m) => !!m && !m.dead && (radioOf(m) === 'handheld' || radioOf(m) === 'manpack');
/** Has the team a working set? */
export const hasComms = (sq) => sq.members().some(hasRadio);
/** The friendly teams a call from this one reaches (both with a working set). */
export function radioPeers(sq) {
  if (!hasComms(sq)) return [];
  return friendliesOf(sq).filter(hasComms);
}

/**
 * A round at p (world) going along dir into man e: does it go through his radio? A handheld in
 * its pouch high on the left of his chest (hit from in front), a manpack in his pack (from behind).
 * Breaks it and returns true. (Local frame: forward (sin yaw, cos yaw), his left +x.)
 */
export function radioStrike(e, p, dir) {
  const set = radioOf(e);
  if (set !== 'handheld' && set !== 'manpack') return false;
  if (e.crawling || e.dead) return false;
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  const dx = p[0] - e.p[0];
  const dz = p[2] - e.p[2];
  const y = p[1] - e.p[1];
  const fwd = dx * s + dz * c; // + in front of him
  const left = dx * c - dz * s; // + to his left
  const fromFront = dir ? dir[0] * s + dir[2] * c < 0 : fwd > 0;
  let hit = false;
  if (set === 'handheld') hit = fromFront && left > 0.03 && left < 0.22 && y > 1.18 && y < 1.48;
  else hit = !fromFront && Math.abs(left) < 0.2 && y > 0.95 && y < 1.55;
  if (hit) e.radioBroken = true;
  return hit;
}

/**
 * Who in the net went quiet since the last look (a team whose last set was shot, or that is
 * gone): each once. `sq.netSeen`: the teams last seen in the net.
 */
export function lostFromNet(sq) {
  const now = new Set(radioPeers(sq));
  const before = sq.netSeen ?? now;
  sq.netSeen = now;
  if (!hasComms(sq)) return [];
  return [...before].filter((p) => !now.has(p) && p.alive?.());
}

/**
 * A shout of a man of a time before radio (a knight, a samurai, a seaman of the 1780s): the modern
 * fire team's drill calls ("Moving!", "Covering!", "Frag out!", "Reloading!") are not his; a call for
 * help, a charge, a warning are, in his words. null: nothing he would shout.
 */
export function periodShout(text) {
  const t = String(text ?? '').toLowerCase();
  if (/frag|grenade|flash|smoke|reload|magazine|\bmag\b|covering|moving|suppress|ammo|clear|breach|bang|contact|cease fire|check fire|on me|stack/.test(t)) return null;
  if (/medic|hit|down/.test(t)) return 'Man down! Help him!';
  if (/go,? go|charge|forward|push/.test(t)) return 'Forward!';
  if (/fall back|retreat|back/.test(t)) return 'Fall back! Back to me!';
  return periodWords(text);
}
