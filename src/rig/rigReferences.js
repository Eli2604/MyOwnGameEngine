/**
 * What a person wears and how his head looks, as the Rig shows them (FEAT-273): references to where each is made,
 * never edited twice. His garments and kit are 📦 library objects (made and changed in Objects: their cloth, colour,
 * pattern), chosen and fitted on him in Gear & loadout; his face, hair, beard, skin and age are made on the head (its
 * preset, the 😀 Face, the ✂ Groom). His older looks still in his looks (ai/agents.js LOOKS: a period garment, forearm
 * tattoos; src/files/rules/rigLayout.json looks.wears) are kept and still drawn, shown here as they are. (FEAT-273
 * WP-OLDLOOKS: the clothing colour over the uniform, the chains and the rope are garments and kit now, ai/oldLooks.js:
 * listed with the rest of his garments and kit.)
 * Pure: no three.js, no DOM.
 *
 *   wearsOf(agent)  → [{ label, object (a library id, or null), old (a key of his older looks, or null), value, slot }]
 *                   (slot, WP-RIGLAYOUT2: where on him it is, for the close-ups by region, rigLayout.json closeUp keys wear:…:
 *                   deployed, head, face, armour, over, feet, acc, tools, worn, garment, old)
 *   headOf(agent)   → [{ key, label, value }]   (his head as set: the head preset, face, hair, beard, skin, age, groom)
 *   oldLooksOff(looks, key) → his looks with that older one back to its default (taken off)
 *   personChoices(agent, seed) (WP-PERSON2, FEAT-291) the Looks · Head's person: { value ('auto' by his seed, 'off', or a
 *                   person's number), options [[value, label]], now (the person he is, a label) }
 *   pickPerson(looks, value) → his looks with that person: 'auto' (none fixed: his seed's), 'off' (his own looks only), or a
 *                   number: that person fixed and the person's sex, skin, hair, its colour, beard and age written into his looks
 */
import { LOOKS } from '../ai/agents.js';
import { ARCHETYPES } from '../ai/archetypes.js';
import { normalizeGear, KIT_OBJECTS, KIT_GARMENTS, TOOLS, HEADGEAR, FACEGEAR, ARMOUR_LAYERS, OVER, FOOTWEAR, ACCESSORIES } from '../ai/agentKit.js';
import { RIG_NAV } from './rigWorkbench.js';
import { yearsOf } from '../sim/ageYears.js';
import { PERSON_RULES, personOf, personOfLooks, personOn } from '../sim/personLooks.js';

const lab = (T, k) => T?.[k]?.label ?? k;

/** His garments and worn kit, each with its library object where it has one; then his older looks' clothing. */
export function wearsOf(A) {
  const out = [];
  const G = normalizeGear(A?.kit?.gear ?? null) ?? {};
  const arch = ARCHETYPES[A?.archetype ?? 'soldier'];
  out.push({ label: `What he is deployed as wears (${arch?.label ?? A?.archetype ?? 'soldier'})`, object: null, old: null, value: arch?.outfit?.id ?? null, slot: 'deployed' });
  const add = (label, object, slot) => out.push({ label, object: object ?? null, old: null, value: null, slot });
  if (G.head && G.head !== 'auto' && G.head !== 'none') add(lab(HEADGEAR, G.head), KIT_OBJECTS.head[G.head]?.object ?? KIT_GARMENTS.head[G.head] ?? (G.head === 'military' ? KIT_GARMENTS.helmet : null), 'head');
  if (G.face && G.face !== 'auto' && G.face !== 'none') add(lab(FACEGEAR, G.face), (KIT_OBJECTS.face[G.face] ?? KIT_OBJECTS.mask[G.face])?.object, 'face');
  for (const a of G.armour ?? []) add(lab(ARMOUR_LAYERS, a), KIT_OBJECTS.armour[a]?.object, 'armour');
  if (G.over) add(lab(OVER, G.over), ((G.armour ?? []).includes('breastplate') ? KIT_GARMENTS.overPlate : KIT_GARMENTS.over)[G.over], 'over');
  if (G.feet && G.feet !== 'auto') add(lab(FOOTWEAR, G.feet), KIT_OBJECTS.feet[G.feet]?.object, 'feet');
  for (const a of G.acc ?? []) add(lab(ACCESSORIES, a), KIT_OBJECTS.acc[a]?.object, 'acc');
  // (his tools, each its kit object: kit/tools/<id>; the rope coil slung across his chest, FEAT-273)
  for (const x of G.tools ?? []) add(`${lab(TOOLS, x.id)}${x.at === 'hand' ? ' (in his hand)' : ''}`, `kit/tools/${x.id}`, 'tools');
  for (const w of G.worn ?? []) add(`${w.name ?? w.object} (worn: ${w.at})`, w.object, 'worn');
  for (const w of G.garments ?? []) add(`${w.name ?? w.object} (a garment)`, w.object, 'garment');
  // (his older looks' clothing, still drawn: shown, and taken off here; changed by choosing garments)
  const L = A?.looks ?? {};
  if (L.garment && L.garment !== 'none') out.push({ label: `Period garment: ${L.garment}${L.garmentColour ? `, ${L.garmentColour}` : ''}`, object: null, old: 'garment', value: L.garment, slot: 'old' });
  for (const k of ['tattoos']) if (L[k] === true) out.push({ label: LOOKS[k].label, object: null, old: k, value: true, slot: 'old' });
  return out;
}

/** His head as set (made on the head: the preset and 😀 Face, the ✂ Groom; his skin and age on the Face tab). */
export function headOf(A) {
  const L = A?.looks ?? {};
  const v = (k) => L[k] ?? LOOKS[k]?.value;
  const rows = [{ key: 'head', label: 'Head', value: L.face?.head ? L.face.head.split('/').pop() : 'the default man' }];
  const sculpted = L.face && Object.keys(L.face).some((k) => k !== 'head');
  rows.push({ key: 'face', label: 'Face', value: sculpted ? 'sculpted' : 'his base face' });
  for (const k of RIG_NAV.looks.head) {
    const x = v(k);
    // (FEAT-355: his age in years, sim/ageYears.js)
    rows.push({ key: k, label: LOOKS[k]?.label?.replace(/ \(.*\)$/, '') ?? k, value: k === 'age' && typeof x === 'number' ? yearsOf(x) + ' years' : typeof x === 'number' ? x.toFixed(2) : String(x) });
  }
  rows.push({ key: 'groom', label: 'Groom', value: L.groom ? (L.groom.cells ? 'brushed' : 'by regions') : 'his style’s' });
  // (WP-PERSON2: the person he is: by his seed, one picked, or none)
  rows.push({ key: 'person', label: 'Person', value: personChoices(A).now });
  return rows;
}

let PEOPLE = null;
/** A person's label: its number, sex, hair, skin, age in years, its marks. */
function personLabel(P) {
  const L = P.looks, f = L.face ?? {};
  const marks = [f.moles ? 'moles' : null, f.scars ? 'a scar' : null, L.groom?.regions?.scalp ? 'stubble on the scalp' : null, L.freckles ? 'freckles' : null].filter(Boolean);
  return `${P.variant} · ${P.sex === 'woman' ? 'a woman' : 'a man'}, ${L.hair === 'none' ? 'no' : L.hair} hair, ${L.skin} skin, ${yearsOf(L.age)} years${marks.length ? ', ' + marks.join(', ') : ''}`;
}
/** The Looks · Head's person picker (WP-PERSON2): his choice, the options, the person he is now (his seed: his looks' or name). */
export function personChoices(A, seed = null) {
  const L = A?.looks ?? {};
  const value = !personOn(L) ? 'off' : Number.isInteger(L.person) ? String(L.person) : 'auto';
  const P = personOfLooks({ ...L, seed: L.seed ?? seed ?? A?.name ?? 0 });
  const now = P ? `${value === 'auto' ? 'by his name: ' : 'picked: '}${personLabel(P)}` : 'none (his own looks only)';
  // (the people's labels made once: the rules' variants)
  PEOPLE ??= Array.from({ length: Math.max(1, PERSON_RULES.variants | 0) }, (_, v) => [String(v), personLabel(personOf(0, PERSON_RULES, { variant: v }))]);
  return { value, options: [['auto', 'By his name (every figure a different person)'], ['off', 'None (his own looks only)'], ...PEOPLE], now };
}
/** His looks with a person picked (WP-PERSON2): 'auto', 'off', or a number (the person's sex, skin, hair, colour, beard, age written in). */
export function pickPerson(looks, value) {
  const L = { ...(looks ?? {}) };
  if (value === 'off') return { ...L, person: false };
  delete L.person;
  if (value === 'auto' || !/^\d+$/.test(String(value))) return L;
  const P = personOf(0, PERSON_RULES, { variant: +value });
  const B = P.looks;
  return { ...L, person: P.variant, sex: P.sex, skin: B.skin, hair: B.hair, hairColour: B.hairColour, beard: B.beard, age: B.age };
}

/** His looks with one of the older ones taken off (back to its default: no period garment, no tattoos). */
export function oldLooksOff(looks, key) {
  const L = { ...(looks ?? {}) };
  if (key === 'garment') L.garment = 'none';
  else if (key in LOOKS) L[key] = LOOKS[key].value;
  return L;
}
