/**
 * Outfits as library objects (FEAT-198: what a figure wears is the library's objects; FEAT-234 SL-1b; WP-KITS, FEAT-274:
 * every outfit, the ones built in code moved here): an outfit is a data-only 📦 entry,
 * public/library/objects/kit/outfits/<name>/entry.json, its `outfit` block saying what it is made of: cloth garments by
 * patterns on the bare body (`wear`), the kit's objects (`gear`: ai/agentKit.js, a helm, armour, a staff), the colours
 * it is worn in by default (`colours`) and the colours a seed chooses among (`choices`). Read once at start (this module
 * waits for them at its end, so its importers do: files/publicFiles.js, as rig/rigFiles.js reads its); every entry of
 * the library's index under kit/outfits/ is one: a new outfit is a new entry, no code.
 *
 *   { "outfit": { "v": 1, "id": "sailor", "mix": 1, "skin": "medium", "barefoot": false,
 *       "garments": { "body": "kit/garments/shirt", … },                     the library garments, by slot
 *       "colours": { "cloth": [r, g, b], … },                                 linear; a figure's outfit's own over them
 *       "wear": [{ "slot", "t" (sim/clothPattern.js template), "object", "n", "mat", "col": "$cloth" | "#rrggbb",
 *                  "col2", "print", "ease", "thick", "h", "if": "stripe" | "!coat" | "hat=knit" }, …],
 *       "gear": { "head": "greatHelm", "armour": [...], … }, "gearIf": [{ "if", "gear", "jewellery" }],
 *                                                                              (jewellery: the head jewellery library's
 *                                                                              pieces, 'id@point', FEAT-361 WP-PIRATEKIT;
 *                                                                              a gear's colour "$key" its colours', as a
 *                                                                              garment's: "lacquer": "$lacquer", WP-PICFIX)
 *       "props": { "shield": "scutum", "pike": "pike" },                     the drill's (operator/rig.js drillProps)
 *       "wants": [ids of library objects not made yet],
 *       "choices": { "cloth": { "of": [[r, g, b], …], "shift": 0, "add": 0 }, … },
 *       "look": { "waistcoat": [r, g, b], "boots": true, "hat": "tricorne", … } } }   what it is worn with when asked
 *                                                                              for by its id alone (dressFor, FEAT-361)
 *
 *   a choice's pick for a seed k (|k| as an integer): of[((k >> shift) + add) % of.length]
 *
 *   OUTFIT_IDS               the outfits read (kit/outfits/…)
 *   OUTFITS                  { <entry id>: the entry's outfit block } (filled by loadOutfits)
 *   OUTFIT_OF                { <outfit id: 'knight', 'sailor' …>: <entry id> }
 *   readOutfit(entry)        an entry read and checked → its outfit block (throws with the reason)
 *   dressFor(id, seed, o)    → the figure's outfit for that seed: { id, mix, <choice>: pick, …look, skin, barefoot, …o }
 *                              (id an outfit's entry id, its outfit id or its folder's name: 'kit/outfits/pirate',
 *                              'sailor', 'seaman')
 *   seamanOutfit(seed, o)    → dressFor('kit/outfits/seaman', seed, o): a seaman's clothes for the bare body
 *                              (the figure's 'sailor' outfit; used by world/transport/sea/voyages.js, render/people.js,
 *                              render/bareFigure.js, render/boatCrew.js)
 *   outfitDress(o)           a figure's outfit ({ id, cloth, … } as setOutfit takes it) → what it wears:
 *                            { id, entry, cloth: { v: 1, g: [garments] } | null, gear | null, props | null,
 *                            jewellery: [entries] | null (its conditions' that hold: the pirate's earring) }; a garment worn
 *                            as a library garment (its wear's object) with no fastening of its own gets that garment's
 *                            (sim/clothFasten.js libraryFasten, shut; WP-FASTEN round 507), and o.fasten ({ <template or
 *                            slot>: { fasten, open, pockets } }: the figure's own, human.html's &fasten=) over both
 *   creatureOutfits(entry)   a creature's entry → the outfit ids it can wear (its `outfits`)
 *   loadOutfits()            read them again (OUTFITS filled in place)
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson } from '../../files/publicFiles.js';
import { libraryFasten } from '../../sim/clothFasten.js';

export const OUTFITS_DIR = 'library/objects/';
export const OUTFITS_FOLDER = 'kit/outfits/';
export const OUTFIT_IDS = [];
export const SEAMAN = 'kit/outfits/seaman';

/** The outfits by entry id (filled by loadOutfits). */
export const OUTFITS = {};
/** The entry of an outfit id ('knight' → 'kit/outfits/knight'; 'sailor' → the seaman's). */
export const OUTFIT_OF = {};
/** (WP-FASTEN round 507) The outfits' entries' tags by entry id: which take the library garments' own fastenings (fastenings.json library). */
export const OUTFIT_TAGS = {};

/** An entry read and checked: → its outfit block. */
export function readOutfit(E) {
  const O = E?.outfit;
  if (!O || typeof O !== 'object' || O.v !== 1) throw new Error(`${E?.id ?? '?'}: not an outfit (no outfit block of v 1)`);
  if (typeof O.id !== 'string' || !O.id) throw new Error(`${E.id}: an outfit has its id`);
  for (const [k, c] of Object.entries(O.choices ?? {})) {
    if (!Array.isArray(c?.of) || !c.of.length) throw new Error(`${E.id}: choice ${k} has nothing to choose from`);
    if (!Number.isInteger(c.shift ?? 0) || !Number.isInteger(c.add ?? 0)) throw new Error(`${E.id}: choice ${k}: shift and add are integers`);
  }
  for (const w of O.wear ?? []) if (!w || typeof w.t !== 'string') throw new Error(`${E.id}: a garment it wears has its template (t)`);
  if (O.look != null && (typeof O.look !== 'object' || Array.isArray(O.look))) throw new Error(`${E.id}: its look is the fields it is worn with`);
  return O;
}

/**
 * The figure's outfit from outfit `id` for a seed, worn as its file's look has it (FEAT-361: the pirate asked for by
 * his id alone had worn the shirt, the trousers and a red scarf, the seaman's look); `o` overrides any field (a null
 * one leaves the look's off).
 */
export function dressFor(id, seed = 0, o = {}) {
  const O = outfitEntry(id);
  if (!O) throw new Error(`outfit ${id}: not read`);
  const k = Math.abs(seed | 0);
  const out = { id: O.id, mix: O.mix ?? 1 };
  for (const [key, c] of Object.entries(O.choices ?? {})) out[key] = c.of[((k >> (c.shift ?? 0)) + (c.add ?? 0)) % c.of.length];
  for (const [key, v] of Object.entries(O.look ?? {})) if (key !== '_') out[key] = v;
  out.skin = o.skin ?? O.skin ?? 'medium';
  out.barefoot = !!(o.barefoot ?? O.barefoot);
  return { ...out, ...o };
}

/** A seaman's clothes for the bare body, the seed choosing among the usual ones. */
export const seamanOutfit = (seed = 0, o = {}) => dressFor(SEAMAN, seed, o);

/** A linear colour ([r, g, b] 0..1) as '#rrggbb' (sRGB), as the figure's cloth takes it; a '#rrggbb' as it is. */
export function colourHex(c) {
  if (typeof c === 'string') return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
  if (!Array.isArray(c) || c.length < 3 || !c.slice(0, 3).every(Number.isFinite)) return null;
  const s = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055)));
  return '#' + c.slice(0, 3).map((v) => s(v).toString(16).padStart(2, '0')).join('');
}
/** Whether a garment's condition holds for the figure's outfit: 'field' (given and not false), '!field', 'field=value'. */
export function outfitIf(cond, o = {}) {
  if (!cond) return true;
  const c = String(cond);
  if (c.startsWith('!')) return !o[c.slice(1)];
  const i = c.indexOf('=');
  if (i > 0) return String(o[c.slice(0, i)] ?? '') === c.slice(i + 1);
  return o[c] != null && o[c] !== false;
}
const COLOUR_KEYS = ['col', 'col2'];
/** A colour of a garment: '$key' the figure's outfit's (else the outfit's default), or as it is. */
function colourOf(v, o, D) {
  if (typeof v !== 'string' || !v.startsWith('$')) return colourHex(v);
  const k = v.slice(1);
  return colourHex(o[k] ?? D[k]);
}

/** The outfit an id names (an outfit id, its entry's id or its folder's name: 'seaman'), or null. */
export const outfitEntry = (id) => OUTFITS[id] ?? OUTFITS[OUTFIT_OF[id]] ?? OUTFITS[OUTFITS_FOLDER + id] ?? null;

/**
 * What a figure's outfit wears (o: { id, cloth, trim, hat, … } as the figure's setOutfit takes it): its cloth garments
 * (the templates with their colours: the figure's outfit's own, else the entry's defaults; the ones whose condition does
 * not hold left out), its kit's gear (the entry's and its conditions' that hold), the drill's props. An id with no entry
 * ('soldier' unless one, a civilian's colour only): { cloth: null, gear: null }.
 */
export function outfitDress(o = null) {
  const id = o?.id ?? 'soldier';
  const O = outfitEntry(id);
  const out = { id, entry: O ? OUTFIT_OF[O.id] ?? null : null, cloth: null, gear: null, props: null, jewellery: null };
  if (!O) return out;
  const own = o ?? {};
  const D = O.colours ?? {};
  const g = [];
  for (const w of O.wear ?? []) {
    if (!outfitIf(w.if, own)) continue;
    // (WP-HUMANLABUX: a barefoot figure's outfit wears nothing on his feet: human.html's Feet pane, bare or kit footwear)
    if (own.barefoot && w.slot === 'feet') continue;
    const G = {};
    for (const [k, v] of Object.entries(w)) {
      if (k === 'slot' || k === 'object' || k === 'if') continue;
      if (COLOUR_KEYS.includes(k)) {
        const c = colourOf(v, own, D);
        if (c) G[k] = c;
      } else G[k] = v;
    }
    // (WP-FASTEN round 507: the library garment's own fastening where it has none of its own; the figure's own over it)
    const lib = libraryFasten(w.object, w.t, w, OUTFIT_TAGS[OUTFIT_OF[O.id]] ?? []);
    if (lib) Object.assign(G, lib);
    const mine = own.fasten?.[w.t] ?? own.fasten?.[w.slot];
    if (mine && typeof mine === 'object') for (const k of ['fasten', 'open', 'pockets']) if (mine[k] !== undefined) G[k] = mine[k];
    if (G.fasten === 'none') (delete G.fasten, delete G.open);
    g.push(G);
  }
  if (g.length) out.cloth = { v: 1, g };
  let gear = O.gear && Object.keys(O.gear).length ? { ...O.gear } : null, jewels = null;
  for (const X of O.gearIf ?? []) {
    if (!outfitIf(X.if, own)) continue;
    // (FEAT-361, WP-PIRATEKIT: the head jewellery library's pieces it wears, the pirate's gold hoop; operator/rig.js jewelList
    // wears them beside his looks' own)
    if (Array.isArray(X.jewellery)) jewels = [...new Set([...(jewels ?? []), ...X.jewellery.filter((e) => typeof e === 'string' && e)])];
    if (!X.gear) continue;
    gear ??= {};
    for (const [k, v] of Object.entries(X.gear)) gear[k] = Array.isArray(v) ? [...new Set([...(gear[k] ?? []), ...v])] : v;
  }
  // (a gear's colour '$key': the figure's outfit's, else the outfit's default, as a garment's: the samurai's lacquer; WP-PICFIX)
  if (gear) for (const [k, v] of Object.entries(gear)) if (typeof v === 'string' && v.startsWith('$')) gear[k] = colourOf(v, own, D);
  out.gear = gear;
  out.jewellery = jewels?.length ? jewels : null;
  out.props = O.props ?? null;
  return out;
}

/**
 * A kit with an outfit's gear under it (operator/rig.js setLoadout, setOutfit): what the kit's own gear names wins (his
 * headgear over the outfit's helm, his armour over the outfit's), lists (accessories) together. A 'none' of his is no
 * piece: the outfit's stays (FEAT-274 WP-REBASE stage 2: the blank person's kit names face 'none', the soldier's sunglasses
 * off, which had taken the riot police's gas mask off a kit from the blank person).
 */
export function withOutfitGear(kit = {}, gear = null) {
  if (!gear) return kit;
  const own = kit?.gear ?? {};
  const G = { ...gear };
  for (const [k, v] of Object.entries(own)) {
    if (v === undefined || (v === 'none' && gear[k] != null)) continue;
    G[k] = k === 'acc' && Array.isArray(v) ? [...new Set([...(gear.acc ?? []), ...v])] : v;
  }
  return { ...(kit ?? {}), gear: G };
}

/**
 * The outfits a creature can wear (its entry's `outfits`, WP-KITS: the human's every outfit; an animal's none, its
 * `wears` the animal gear it takes) → their outfit ids ('knight', 'sailor' …), the ones read only.
 */
export const creatureOutfits = (E) => (Array.isArray(E?.outfits) ? E.outfits : []).map((id) => OUTFITS[id]?.id).filter(Boolean);

/** The outfits read: every entry of the library's index under kit/outfits/ (one that will not read is left out with a warning). → [id]. */
export async function loadOutfits() {
  let ids = [SEAMAN];
  try {
    const I = await readPublicJson(`${OUTFITS_DIR}index.json`);
    const listed = (I?.items ?? []).map((x) => x?.id).filter((x) => typeof x === 'string' && x.startsWith(OUTFITS_FOLDER));
    if (listed.length) ids = listed;
  } catch (e) {
    console.warn(`outfits: the library's index not read: ${e.message}`);
  }
  const read = await Promise.all(ids.map(async (id) => {
    try {
      const E = await readPublicJson(`${OUTFITS_DIR}${id}/entry.json`);
      return [id, readOutfit(E), Array.isArray(E?.tags) ? E.tags.slice() : []];
    }
    catch (e) { console.warn(`outfit ${id}: ${e.message}`); return null; }
  }));
  for (const k of Object.keys(OUTFITS)) delete OUTFITS[k];
  for (const k of Object.keys(OUTFIT_OF)) delete OUTFIT_OF[k];
  for (const k of Object.keys(OUTFIT_TAGS)) delete OUTFIT_TAGS[k];
  OUTFIT_IDS.length = 0;
  for (const r of read) if (r) {
    OUTFITS[r[0]] = r[1];
    OUTFIT_OF[r[1].id] = r[0];
    OUTFIT_TAGS[r[0]] = r[2];
    OUTFIT_IDS.push(r[0]);
  }
  return Object.keys(OUTFITS);
}

await loadOutfits();
