/**
 * Old saves' people read as the blank person with their own kit (FEAT-274 WP-REBASE stage 3, round 329; the user's answer
 * to 713-716, 2026-12-30): a person whose kit names no base (an agent file, a group's or a scene's man, the browser's
 * library, a project's library; kit null too) was worn on the soldier's body, his kit's gaps a rifleman's load, the
 * knight's belt hidden by beltOff, the soldier's pieces hidden under an outfit. Read through fromOldKit he is, once:
 *   - the soldier he is (base 'soldier', his own fields kept) when he is deployed as an archetype built from the soldier,
 *     in the soldier's outfit, and holds a firearm or wears the soldier's helmet, plates or pack (a field left out read as
 *     the soldier's base has it, as it always was);
 *   - else the blank person (base 'person') wearing his own fields over the kit his archetype names (the knight's, the
 *     samurai's … stages 1 and 2: ai/archetypes.js), or, deployed as a soldier, over what the rifleman's base gave him that
 *     he still needs (what he holds and its ammunition; under an outfit of his own his IFAK and water: `keep`), a pistol in a
 *     holster of his own;
 *   - an old crewman or pirate (by role or name) over his stage 1/2 template (the seaman's knife, the pirate's flintlock).
 * The migration's version is stamped on the kit it changed (kit.v), and a kit that names a base is new: it runs once, and a
 * new save is returned as it is (the same object). Figure flags an old record may carry (beltOff, hidden pieces) are
 * dropped. What cannot be read (not an object, a kit that is not one, a base that is no base) loads as the blank person,
 * with a console warning, never a throw. The numbers and mappings: src/files/rules/oldKits.json.
 *
 * Pure (no three.js, no DOM; the input never changed). ai/agents.js normalizeAgent and files/sceneFile.js readSceneFile
 * read every person through it.
 *
 *   OLD_KITS_VERSION              the migration's version (stamped as kit[OLD_KITS_KEY])
 *   kitIsNew(kit)                 a kit that names a base, or was read by this version already
 *   isOldPerson(a)                would fromOldKit change him
 *   oldKitBase(a)                 the base an old person is read with: 'person' | 'soldier'
 *   fromOldKit(a, { blank })      → the person in the new form (a copy; the same object when there is nothing to do).
 *                                 blank(): the record to fall back on (the blank person); none: the rules' fallback
 *   rebasePeople(tree)            every person record in a scene (its objects, their params, children and library)
 *                                 read through fromOldKit, in place → how many changed
 */
import RULES from '../files/rules/oldKits.json' with { type: 'json' };
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };
import { ARCHETYPES } from './archetypes.js';

export const OLD_KITS_VERSION = RULES.version;
export const OLD_KITS_KEY = RULES.versionKey;
const BASES = Object.keys(BLANK.kits);
const SOLDIER = BLANK.kits.soldier;
const PERSON = BLANK.kits.person;
const NOT_PEOPLE = ['dog', 'animal', 'vehicle'];
const PERSON_BASE = Object.freeze({ base: 'person' });

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const clone = (o) => JSON.parse(JSON.stringify(o));
const warn = (msg) => {
  try {
    globalThis.console?.warn?.(`[old save] ${msg}`);
  } catch {
    /* (no console) */
  }
};
const label = (a) => (isObj(a) && typeof a.name === 'string' && a.name ? `"${a.name.slice(0, 40)}"` : 'a person');

/** A kit in the new form: it names a base (blankPerson.json kits), or this version read it already. */
export function kitIsNew(kit) {
  return isObj(kit) && (BASES.includes(kit.base) || (Number(kit[OLD_KITS_KEY]) || 0) >= OLD_KITS_VERSION);
}

/** The figure flags of an old record gone (the same object when it has none). */
function dropFlags(o) {
  if (!isObj(o)) return o;
  let out = o;
  for (const k of RULES.drop) if (k in out) (out === o && (out = { ...o }), delete out[k]);
  return out;
}

const isPerson = (a) => isObj(a) && !NOT_PEOPLE.includes(a.kind);

/** His template by name or role (oldKits.json byName, byRole), or null; bare: his kit names nothing. */
function templateOf(a, bare) {
  for (const entry of [RULES.byName?.[a.name], RULES.byRole?.[a.role]]) {
    const E = typeof entry === 'string' ? { template: entry } : isObj(entry) ? entry : null;
    if (!E || (E.bare && !bare)) continue;
    const T = RULES.templates?.[E.template];
    if (isObj(T)) return T;
  }
  return null;
}

/** Is he in an outfit of his own (not the soldier's): his archetype's, his record's, his looks' garment. */
function ownOutfit(a) {
  const arch = ARCHETYPES[a.archetype] ?? ARCHETYPES.soldier;
  const rec = typeof a.outfit === 'string' ? a.outfit : isObj(a.outfit) ? a.outfit.id : null;
  const id = rec ?? arch.outfit?.id ?? 'soldier';
  const g = a.looks?.garment;
  return !RULES.soldier.outfits.includes(id) || (typeof g === 'string' && g !== '' && g !== 'none');
}

/** Does an old kit (its gaps the soldier's base) hold a firearm or wear the soldier's helmet, plates or pack. */
function soldiersKit(own) {
  const S = RULES.soldier;
  const eff = { ...SOLDIER, ...own };
  if (S.primaries.includes(eff.primary)) return true;
  return Object.entries(S.wear).some(([f, vals]) => vals.includes(eff[f]));
}

/** The old kit as it is (an object, or {} for null), its unknown base dropped with a warning. */
function ownKit(a) {
  const k = a.kit;
  if (k == null) return {};
  if (!isObj(k)) {
    warn(`${label(a)}: a kit that is not one (${Array.isArray(k) ? 'a list' : typeof k}): read as the blank person's`);
    return null;
  }
  if (k.base !== undefined && !BASES.includes(k.base)) {
    warn(`${label(a)}: a kit starting from ${JSON.stringify(k.base)}, no base there is: read by his archetype`);
    const { base, ...rest } = k;
    return rest;
  }
  return k;
}

/** The base an old person is read with (fromOldKit's choice): 'person' | 'soldier'. */
export function oldKitBase(a) {
  if (!isPerson(a)) return null;
  if (kitIsNew(a.kit)) return BASES.includes(a.kit.base) ? a.kit.base : 'soldier';
  const own = ownKit(a);
  if (own === null) return 'person';
  if (templateOf(a, Object.keys(own).length === 0)) return 'person';
  const ab = ARCHETYPES[a.archetype]?.kit?.base;
  if (ab && BASES.includes(ab)) return ab;
  return !ownOutfit(a) && soldiersKit(own) ? 'soldier' : 'person';
}

/** The person's kit from an old one: his template, what the rifleman's base gave him that he keeps, his own fields. */
function personKit(own, T, keep, inOutfit = false) {
  const { base: _b, gear: tg, ...t } = T ?? {};
  const k = { base: 'person' };
  const named = { ...t, ...own };
  if (keep) {
    const S = RULES.soldier;
    const eff = () => ({ ...PERSON, ...k, ...named });
    for (const [f, when] of Object.entries(RULES.keep ?? {})) {
      if (f in named || !(f in SOLDIER)) continue;
      const e = eff();
      const ok = when === 'always' || (when === 'ownOutfit' && inOutfit) || (when === 'firearm' && S.primaries.includes(e.primary)) || (when === 'sidearm' && e.sidearm !== 'none');
      if (ok) k[f] = SOLDIER[f];
    }
  }
  Object.assign(k, t, own);
  k.base = 'person';
  const gear = { ...(isObj(tg) ? tg : {}), ...(isObj(own.gear) ? own.gear : {}) };
  // (his pistol in a holster of his own, not the soldier's thigh holster box)
  if (({ ...PERSON, ...k }).sidearm === 'pistol' && !gear.holster && RULES.holster) gear.holster = RULES.holster;
  if (Object.keys(gear).length) k.gear = gear;
  return k;
}

/**
 * A person in the new form (see the top). a: an agent, a group's or a scene's man ({ name, archetype, role, kit, looks … };
 * a dog, an animal, a vehicle: as it is). o.blank(): the record to fall back on when he cannot be read.
 */
export function fromOldKit(a, o = {}) {
  if (a == null) return a;
  if (!isObj(a)) {
    warn(`a person that is not a record (${Array.isArray(a) ? 'a list' : typeof a}): read as the blank person`);
    return blankOf(o);
  }
  const r = dropFlags(a);
  if (!isPerson(r)) return r;
  const k0 = isObj(r.kit) ? dropFlags(r.kit) : r.kit;
  if (kitIsNew(k0)) return r === a && k0 === a.kit ? a : { ...r, kit: k0 };
  if (r.archetype != null && !ARCHETYPES[r.archetype]) warn(`${label(r)}: deployed as ${JSON.stringify(r.archetype)}, no archetype there is: read as a soldier's`);
  const own = ownKit({ ...r, kit: k0 });
  let kit;
  if (own === null) kit = { ...PERSON_BASE };
  else {
    const T = templateOf(r, Object.keys(own).length === 0);
    const ab = ARCHETYPES[r.archetype]?.kit?.base;
    const inOwn = ownOutfit(r);
    // (FEAT-468: an archetype built from the blank person names what he carries, so the rifleman's IFAK and canteen are
    // not kept for an outfit of his own where his archetype names none: the pirate's)
    if (T) kit = personKit(own, ab === 'person' ? { ...ARCHETYPES[r.archetype].kit, ...T } : T, true, inOwn);
    else if (ab === 'person') kit = personKit(own, null, false);
    else if (ab && BASES.includes(ab)) kit = { base: ab, ...own };
    else if (!inOwn && soldiersKit(own)) kit = { base: 'soldier', ...own };
    else kit = personKit(own, null, true, inOwn);
  }
  kit[OLD_KITS_KEY] = OLD_KITS_VERSION;
  return { ...r, kit };
}
function blankOf(o) {
  let B = null;
  try {
    B = typeof o.blank === 'function' ? o.blank() : null;
  } catch {
    B = null;
  }
  return isObj(B) ? B : clone(RULES.fallback);
}

const isPersonRecord = (o) => isObj(o) && 'kit' in o && (o.kind === 'human' || (o.kind == null && 'archetype' in o));

/**
 * Every person record in a tree (a scene: its objects' params, children, places, the file's library) read through
 * fromOldKit, in place (an element or a field replaced by its new form). → how many changed. Never throws.
 */
export function rebasePeople(tree) {
  let n = 0;
  const seen = new Set();
  const walk = (x) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        const v = x[i];
        if (!v || typeof v !== 'object') continue;
        if (isPersonRecord(v)) {
          const w = fromOldKit(v);
          if (w !== v) (x[i] = w), n++;
        }
        walk(x[i]);
      }
      return;
    }
    for (const key of Object.keys(x)) {
      const v = x[key];
      if (!v || typeof v !== 'object') continue;
      if (isPersonRecord(v)) {
        const w = fromOldKit(v);
        if (w !== v) (x[key] = w), n++;
      }
      walk(x[key]);
    }
  };
  try {
    walk(tree);
  } catch (e) {
    warn(`the people of a scene not all read: ${e?.message ?? e}`);
  }
  return n;
}

/** Would fromOldKit change him (an old kit, or a figure flag to drop). */
export function isOldPerson(a) {
  if (!isObj(a)) return a != null;
  if (RULES.drop.some((k) => k in a || (isObj(a.kit) && k in a.kit))) return true;
  return isPerson(a) && !kitIsNew(a.kit);
}
