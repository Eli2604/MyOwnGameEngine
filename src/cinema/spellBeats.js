/**
 * The spell hall's film keeps a beat per spell of the skill tree (FEAT-247 (8)): a spell added to the tree (a node of
 * its magic discipline, ai/skills.js, or a custom one) is offered in the editor's film pane (editor/filmPane.js: "+ Add
 * the beats of the new spells"), its beat made like the others: a copy of the film's first spell beat (the hall reset,
 * the magus at his mark, the caption, the cast at its target, the shots), its spell, title and marks its own, put
 * before the film's last beat; the captions' count ("3/29") made right again. Its target and shots then adjusted in
 * the pane like any beat's.
 *
 *   spellNodes()                 the magic discipline's nodes: [{ id, label, tier, spell }] (spell: its first act)
 *   missingSpellBeats(film)      those without a beat (beat id 'spell:<id>') in a spell hall's film
 *   addSpellBeats(film, ids)     their beats added (in place); → the ids added
 *
 * Pure: no three.js, no DOM.
 */
import { NODES } from '../ai/skills.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
const BEAT = /^spell:/;

export function spellNodes() {
  return Object.values(NODES)
    .filter((N) => N.d === 'magic')
    .map((N) => ({ id: N.id, label: N.label ?? N.id, tier: N.tier ?? 1, spell: N.acts?.[0] ?? N.id }));
}

export function missingSpellBeats(film) {
  if (film?.hooks !== 'spellHall' || !Array.isArray(film.beats)) return [];
  const have = new Set(film.beats.map((B) => B.id));
  return spellNodes().filter((N) => !have.has(`spell:${N.id}`));
}

/** A value with every string `from` → `to` (the spell's id in the marks, the cast). */
function swap(v, from, to) {
  if (typeof v === 'string') return v === from ? to : v.replace(`:${from}`, `:${to}`);
  if (Array.isArray(v)) return v.map((x) => swap(x, from, to));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, from, to)]));
  return v;
}

export function addSpellBeats(film, ids = null) {
  const want = missingSpellBeats(film).filter((N) => !ids || ids.includes(N.id));
  const T = film?.beats?.find((B) => BEAT.test(B.id));
  if (!want.length || !T) return [];
  const from = T.id.slice('spell:'.length);
  const fromSpell = NODES[from]?.acts?.[0] ?? from;
  // (before its last beat when that is not a spell's: the film's end)
  const atEnd = !BEAT.test(film.beats.at(-1)?.id ?? '');
  for (const N of want) {
    const B = swap(clone(T), fromSpell, N.spell);
    B.id = `spell:${N.id}`;
    B.title = N.label;
    for (const cue of B.cues ?? []) for (const a of cue.do ?? []) if (a.act === 'caption') a.text = `0/0 · ${N.label} — Magic › ${N.id} (tier ${N.tier})`;
    film.beats.splice(atEnd ? film.beats.length - 1 : film.beats.length, 0, B);
  }
  // (the captions' count: the n-th spell of so many)
  const spells = film.beats.filter((B) => BEAT.test(B.id));
  spells.forEach((B, i) => {
    for (const cue of B.cues ?? []) for (const a of cue.do ?? []) if (a.act === 'caption' && /^\d+\/\d+ · /.test(a.text ?? '')) a.text = a.text.replace(/^\d+\/\d+/, `${i + 1}/${spells.length}`);
  });
  return want.map((N) => N.id);
}
