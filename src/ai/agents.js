import { SPECIES } from '../files/creatures.js';
import { duplicateRecord } from '../files/duplicate.js';
import { BREEDS } from '../files/creatures.js';
import { cleanSet, mergeSets } from '../operator/animSets.js'; // (three-free: the sim and the prebuild worker import this)
import { normalizeBody } from '../sim/body.js';
import { AGE_MIN, AGE_MAX } from '../sim/ageYears.js';
import { SCULPTS } from './archetypes.js';
import { normalizeGroom, MOUSTACHE_STYLES } from '../sim/groom.js';
import { normalizeFace } from '../sim/faceSculpt.js';
import { splitHands } from '../sim/handShape.js';
import { normalizeHeadSkin } from '../sim/headCloth.js';
import { normalizeCloth, encodeCloth } from '../sim/clothPattern.js';
import { groupTactics } from './crewSkills.js';
import { normalizeProps } from '../objects/carryProps.js';
import { normalizeVoice } from '../audio/voice.js';
import { normalizeAgentSpeech } from '../audio/speechTake.js';
import { normalizeGear, normalizeMarks, JEWELLERY } from './agentKit.js';
import { normalizeLink, LINK } from '../sim/animalLink.js';
import { normalizeJewellery } from '../sim/headJewellery.js';
import { normalizeBandages } from '../sim/bandages.js';
import { normalizeBodyScars } from '../sim/bodyScars.js';
import { readExampleItems } from '../files/exampleItems.js';
import { fromOldLooks } from './oldLooks.js';
import { fromOldKit } from './oldKits.js';
import TRACKING from '../files/rules/tracking.json' with { type: 'json' };
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };
import UPDATES from '../files/rules/presetUpdates.json' with { type: 'json' };

/**
 * Agents and squads as designed in the Rig (PLAN3 V). An agent, in the order it is made: its name
 * (a knight, a sniper, a handler); the kind it is (a human; a dog; an animal: a cat, a big cat, a
 * bird, a snake...; a vehicle: a car, an SUV, a tank, a motorbike); a human's skill tree (ai/skills.js)
 * and who he is deployed as (ai/archetypes.js), his role and experience; his gear (ai/loadout.js
 * kit: the weapons, the kit, his mail and rope coil among it); his clothing and looks (his garments by patterns, a
 * period garment, skin, hair, tattoos; a dog's breed and size, an animal's coat, a vehicle's paint); a human's body (sim/body.js:
 * his skeleton's proportions, so his height; the anatomy his hits meet follows it). Its animations follow
 * from the kind, the skills and the gear (rig/animations.js); how a human plays them, his own
 * way, is his `anim` (the Rig's animation editor: { clip: adjustment }, operator/animAdjust.js),
 * over what is kept for everyone deployed as his archetype (loadAnimSets). A squad: its name, its members
 * (agents: men, dogs, animals, vehicles), its tactics as a group (ai/squadSkills.js: strategies,
 * drills, comms), its side.
 *
 * Kept in a library in the browser (localStorage) to use in any scene; a squad placed in a scene
 * carries its men's definitions in its params (library/models/squad.json men: each one as designed), its
 * dogs, animals and vehicles as objects of its own (its children), so the scene stands on its own.
 */
// (FEAT-273 WP-OLDLOOKS: the older clothing colour over the camouflage, the chains and the rope are garments and kit now:
// ai/oldLooks.js turns an old file's into them as it is read)
export const LOOKS = {
  // the period garments drawn on the body (operator/garment.js DRAWN): in place of what he is deployed as wears
  garment: { value: 'none', options: ['none', 'sailor', 'period', 'gentleman', 'pirate'], label: 'Period garment (drawn on the body; none: what he is deployed as wears)' },
  garmentColour: { value: '#d9d4c4', label: "Garment colour (the shirt, a gentleman's coat)" },
  skin: { value: 'medium', options: ['light', 'medium', 'tan', 'dark'], label: 'Skin' },
  // (long, longWoman, longWavy (FEAT-495), bob, curly, ponytail hang as strands, a bun, braids and an updo are tied: src/files/rules/hairStyles.json, FEAT-289)
  hair: { value: 'short', options: ['none', 'short', 'long', 'longWoman', 'longWavy', 'bob', 'curly', 'ponytail', 'bun', 'braids', 'updo', 'beard'], label: 'Hair' },
  hairColour: { value: '#3a2a1c', label: 'Hair colour' },
  // (garment.js faceOf: clean shaven, stubble; a full beard: his groom's, operator/hairGroom.js; FEAT-357: short, a moustache: hairStyles.json beard.styles)
  beard: { value: 'stubble', options: ['clean', 'stubble', 'short', 'full', 'moustache'], label: 'Beard' },
  // (FEAT-360: on the adult line, sim/ageYears.js: 0 at 18 years, 1 at 85; below 0 a child, above 1 up to 150 years)
  age: { value: 0.3, min: +AGE_MIN.toFixed(3), max: +AGE_MAX.toFixed(3), step: 0.05, label: 'Age (0 at 18 years, 1 at 85: grey, lined; shown in years, 0 to 150)' },
  tattoos: { value: false, label: 'Tattoos (the forearms)' },
};
/** The Looks section's groups (rig/agentPanel.js), in its order. */
export const LOOK_GROUPS = [
  ['Clothing', ['garment', 'garmentColour']],
  ['Hair', ['hair', 'hairColour', 'beard']],
  ['Skin and face', ['skin', 'age', 'tattoos']],
];
/** A dog's and an animal's markings (kept with it; the world draws its breed's or species' coat). */
export const MARKINGS = ['none', 'white chest', 'white socks', 'blaze', 'patches'];
/**
 * The outfit a figure wears (operator/rig.js setOutfit) for what he is deployed as and his looks: a
 * period garment of his looks (garment.js) in place of the archetype's, in his colour.
 */
export function outfitFor(archetypeOutfit, looks) {
  const g = looks?.garment;
  if (!g || g === 'none') return archetypeOutfit ?? null;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(looks.garmentColour ?? ''));
  const v = m ? parseInt(m[1], 16) : 0xd9d4c4;
  const o = { id: g, cloth: [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] };
  if (g === 'period' || g === 'pirate') o.waistcoat = [0.35, 0.22, 0.12];
  if (g === 'pirate') o.boots = true;
  return o;
}
export const KINDS = ['human', 'dog', 'animal', 'vehicle'];
/** The kinds the Rig's pickers offer: a dog is an animal of a dog breed. */
export const UI_KINDS = ['human', 'animal', 'vehicle'];
/** The kind as the UI groups it (a dog under Animal). */
export const uiKind = (kind) => (kind === 'dog' ? 'animal' : kind);
export const KIND_LABELS = { human: 'Human', dog: 'Dog', animal: 'Animal (dog breeds, cat, big cat, bird, snake, ...)', vehicle: 'Vehicle (car, SUV, tank, motorbike)' };
/** The animals an agent can be (library/models/animal.json SPECIES) and the vehicles (their scene objects; the paint their bodyColor where they have one). */
export const ANIMALS = Object.keys(SPECIES);
export const VEHICLE_TYPES = { car: { label: 'Car', paint: true }, suv: { label: 'SUV', paint: false }, tank: { label: 'Tank', paint: false }, motorcycle: { label: 'Motorbike', paint: true } };
const DEFAULT = { name: 'Soldier', kind: 'human', notes: '', nodeClips: null, archetype: 'soldier', role: 'rifleman', skill: 'regular', rank: 'PVT', kit: null, skills: null, looks: null, body: null, dog: null, animal: null, vehicle: null, anim: null, sculpt: null, voice: null };

/**
 * A human's companion ({ pick: 'dog:<breed>' | 'sp:<species>' | 'agent:<name>', side: 'left' | 'right', link?, length?,
 * radius? }), or null. Its link to him (FEAT-481, sim/animalLink.js): 'heel' (left out: at his side as before), 'leash' (on
 * a lead from his hand; its own length m within src/files/rules/animalLink.json leash.lengthMin..lengthMax) or 'free'
 * (running about him; its own radius m within free.radiusMin..radiusMax).
 */
export function normalizeCompanion(c) {
  const pick = typeof c?.pick === 'string' ? c.pick.slice(0, 60) : '';
  if (!/^(dog|sp|agent):.+/.test(pick)) return null;
  const o = { pick, side: c.side === 'right' ? 'right' : 'left' };
  const link = normalizeLink(c.link);
  if (link && link !== 'heel') o.link = link;
  const num = (v, a, b) => (v != null && v !== '' && Number.isFinite(+v) ? Math.round(Math.min(b, Math.max(a, +v)) * 100) / 100 : null);
  const len = link === 'leash' ? num(c.length, LINK.leash.lengthMin, LINK.leash.lengthMax) : null;
  if (len != null) o.length = len;
  const rad = link === 'free' ? num(c.radius, LINK.free.radiusMin, LINK.free.radiusMax) : null;
  if (rad != null) o.radius = rad;
  // (an agent of the library's copied in, so a scene that holds him stands without the library: withCompanionDef)
  if (pick.startsWith('agent:') && (c.agentDef?.kind === 'dog' || c.agentDef?.kind === 'animal')) o.agentDef = normalizeAgent(c.agentDef);
  return o;
}
/** The agent with his companion's library agent copied into it (companion.agentDef), when it is one of the library's ('agent:<name>'). */
export function withCompanionDef(a, lib = []) {
  const C = a?.kind === 'human' ? normalizeCompanion(a.companion) : null;
  if (!C?.pick.startsWith('agent:')) return a;
  const L = (lib ?? []).find((q) => q?.name === C.pick.slice(6) && (q.kind === 'dog' || q.kind === 'animal'));
  return L ? { ...a, companion: { ...C, agentDef: normalizeAgent(L) } } : a;
}
/**
 * A human's companion as the world spawns it at his heel (sim/companions.js): a dog { kind: 'dog', breed,
 * size, skills, groom } or an animal { kind: 'animal', species, coat, size, groom }, with its name and his
 * side of it (left / right). A breed's ('dog:husky') and a species' ('sp:cat') as they come; a library
 * agent's ('agent:Rex', a dog or an animal) from the library, else its copy (agentDef); none: null.
 */
export function companionSpec(c, lib = []) {
  const C = normalizeCompanion(c);
  if (!C) return null;
  const i = C.pick.indexOf(':');
  const k = C.pick.slice(0, i), ref = C.pick.slice(i + 1);
  let A = null;
  if (k === 'dog') A = BREEDS[ref] ? normalizeAgent({ name: BREEDS[ref].label, kind: 'dog', dog: { breed: ref } }) : null;
  else if (k === 'sp') A = SPECIES[ref] ? normalizeAgent({ name: SPECIES[ref].label, kind: 'animal', animal: { species: ref } }) : null;
  else {
    const L = (lib ?? []).find((q) => q?.name === ref && (q.kind === 'dog' || q.kind === 'animal'));
    A = L ? normalizeAgent(L) : C.agentDef ?? null;
  }
  if (!A) return null;
  // (its link to him: FEAT-481, sim/animalLink.js)
  const link = C.link ? { link: C.link, ...(C.length != null ? { length: C.length } : {}), ...(C.radius != null ? { radius: C.radius } : {}) } : {};
  if (A.kind === 'dog') {
    const D = A.dog;
    return { kind: 'dog', side: C.side, ...link, name: A.name, breed: BREEDS[D.breed] ? D.breed : 'shepherd', size: D.size ?? 1, skills: { tracking: D.tracking ?? 0.8, hunting: D.hunting ?? 0.6, guarding: D.guarding ?? 0.7, search: D.search ?? 0.6 }, ...(D.groom ? { groom: D.groom } : {}), ...trackOwn(A), ...tackOwn(A) };
  }
  const N = A.animal;
  return { kind: 'animal', side: C.side, ...link, name: A.name, species: N.species, ...(N.coat && N.coat !== 'auto' ? { coat: N.coat } : {}), size: N.size ?? 1, ...(N.groom ? { groom: N.groom } : {}), ...trackOwn(A), ...tackOwn(A) };
}
/** A dog's or an animal's tack as the creature spawned from it carries it ({ gear } or nothing: its kit's gear, FEAT-461 sim/animalTack.js). */
export const tackOwn = (A) => (A?.kit?.gear ? { gear: structuredClone(A.kit.gear) } : {});
/** An agent's own tracking override as the beast or man spawned from it carries it ({ tracking } or nothing: WP-TRACK2). */
export const trackOwn = (A) => (A?.tracking ? { tracking: { ...A.tracking } } : {});
/** The sources an agent's own tracking may set (the tracking core's, and cast: casting round for a lost trail). */
export const TRACK_KEYS = [...TRACKING.sources, 'cast'];
/** An agent's own tracking ({ source: 0..1 }, only the sources known; numbers clamped), or null: none set. */
export function normalizeTracking(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const o = {};
  for (const k of TRACK_KEYS) if (typeof t[k] === 'number' && Number.isFinite(t[k])) o[k] = Math.max(0, Math.min(1, Math.round(t[k] * 100) / 100));
  return Object.keys(o).length ? o : null;
}
export function normalizeAgent(a = {}) {
  // (an old save's person read as the blank person with his own kit, or the soldier he is, once; what cannot be read the
  // blank person, with a warning: FEAT-274 WP-REBASE stage 3, ai/oldKits.js. Then his older looks turned into garments and
  // kit, FEAT-273: ai/oldLooks.js)
  a = fromOldLooks(fromOldKit(a ?? {}, { blank: blankRecord }) ?? {});
  const o = { ...DEFAULT, ...a };
  o.name = String(o.name || 'Agent').slice(0, 40);
  o.notes = String(o.notes ?? '').slice(0, 500);
  o.kind = KINDS.includes(o.kind) ? o.kind : 'human';
  // (how he is sculpted, ai/archetypes.js SCULPTS: his own; null, his role's or his archetype's)
  o.sculpt = o.kind === 'human' && SCULPTS[a.sculpt] ? a.sculpt : null;
  let oldHands = null; // (WP-HANDSPLIT: an old save's hands' anatomy, from its looks to its body)
  let oldSkin = null; // (WP-HEADCLOTH4: an old save's head skin's stiffness, from its looks to its body)
  o.looks = { ...Object.fromEntries(Object.entries(LOOKS).map(([k, F]) => [k, F.value])), ...(a.looks ?? {}) };
  if (o.kind === 'dog') o.dog = { breed: 'shepherd', size: 1, markings: 'none', tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6, ...(a.dog ?? {}) };
  else o.dog = null;
  if (o.kind === 'animal') {
    const sp = SPECIES[a.animal?.species] ? a.animal.species : 'cat';
    o.animal = { size: 1, hunts: false, markings: 'none', ...(a.animal ?? {}), species: sp };
    // (its coat one of its species': else its own)
    if (!SPECIES[sp].coats.includes(o.animal.coat)) o.animal.coat = 'auto';
  } else o.animal = null;
  // (its groom, sim/groom.js: a man's hair, beard, brows and body hair in his looks; a dog's or an animal's
  // coat with it; only what differs from the style's or the breed's base; none: the base)
  if (o.kind === 'human') {
    const g = normalizeGroom(o.looks.groom, 'human');
    if (g) o.looks.groom = g;
    else delete o.looks.groom;
    // (WP-MOUSTACHE, FEAT-513: his moustache a groom of its own, one of hairStyles.json moustache.styles; none or another: none)
    if (o.looks.moustache !== undefined && !MOUSTACHE_STYLES[o.looks.moustache]) delete o.looks.moustache;
    // (his clothes by patterns, sim/clothPattern.js: kept compact, the templates' panels left out where unchanged)
    const c = o.looks.cloth ? encodeCloth(normalizeCloth(o.looks.cloth)) : null;
    if (c) o.looks.cloth = c;
    else delete o.looks.cloth;
    // (his body a 📦 object rigged as a person, FEAT-472 WP-SHELLCLOTH: a picture's shell, its id; none: his own body.
    // The Rig draws him on it with his clothes fitted to it: rig/standIn.js, render/shellCloth.js)
    if (o.looks.shell !== undefined) {
      const s = typeof o.looks.shell === 'string' ? o.looks.shell.trim().slice(0, 120) : '';
      if (s) o.looks.shell = s;
      else delete o.looks.shell;
    }
    // (the skin's marks the Agent tab placed, ai/agentKit.js: tattoos by a design or a picture, where, how large)
    const mk = normalizeMarks(o.looks.marks);
    if (mk) o.looks.marks = mk;
    else delete o.looks.marks;
    // (his jewellery, FEAT-368: the old kinds and the head jewellery library's models, sim/headJewellery.js)
    if (o.looks.jewellery !== undefined) {
      const jw = normalizeJewellery(o.looks.jewellery, JEWELLERY);
      if (jw) o.looks.jewellery = jw;
      // (FEAT-495, WP-SCRIPTRUN5: an empty list said is "none": kept, so his seed's person (sim/personLooks.js) does not fill
      // in a crowd's necklace and bracelet; a person from a picture, whose jewellery is not read, wears none)
      else if (Array.isArray(o.looks.jewellery) && !o.looks.jewellery.length) o.looks.jewellery = [];
      else delete o.looks.jewellery;
    }
    // (his bandages, FEAT-435: placed in the Rig's Looks and Wounds, human.html, the assistant's bandage; sim/bandages.js)
    if (o.looks.bandages !== undefined) {
      const bd = normalizeBandages(o.looks.bandages);
      if (bd) o.looks.bandages = bd;
      else delete o.looks.bandages;
    }
    // (his scars on the body, FEAT-462 WP-BODYSCARS: placed in human.html's scars tab and the Rig's Looks › Skin; sim/bodyScars.js)
    if (o.looks.bodyScars !== undefined) {
      const bs = normalizeBodyScars(o.looks.bodyScars);
      if (bs) o.looks.bodyScars = bs;
      else delete o.looks.bodyScars;
    }
    // (the crowd's wounded, FEAT-435: a preset of personLooks.json bandages or a share 0..1; none: the rules' default)
    if (o.looks.wounded !== undefined && !(typeof o.looks.wounded === 'string' || (typeof o.looks.wounded === 'number' && o.looks.wounded >= 0 && o.looks.wounded <= 1))) delete o.looks.wounded;
    // (his kit's extras, ai/loadout.js kit.gear: kept compact)
    if (o.kit?.gear !== undefined) {
      const G = normalizeGear(o.kit.gear);
      o.kit = { ...o.kit };
      if (G) o.kit.gear = G;
      else delete o.kit.gear;
    }
    // (his face as sculpted, sim/faceSculpt.js: the Rig's 😀 Face tab; only what differs from the base face)
    const fc = normalizeFace(o.looks.face);
    if (fc) o.looks.face = fc;
    else delete o.looks.face;
    // (his hands sculpted, FEAT-378 sim/handShape.js: only what differs from the sculpt's. WP-HANDSPLIT: the nails and polish in
    // his looks; the anatomy (the fingers) with his body, below: an old save's in its looks moved there, his body's own winning;
    // WP-HANDLOD: an old save's hand fat read and dropped, the hands following his body's fat)
    if (o.looks.hands !== undefined) {
      const hd = splitHands(o.looks.hands);
      if (hd.body) oldHands = hd.body;
      if (hd.looks) o.looks.hands = hd.looks;
      else delete o.looks.hands;
    }
    // (FEAT-377 WP-HEADCLOTH4, the user's answer 488: his head skin's stiffness is his skin's, so his body's (body.headSkin); an
    // old save's in its looks (looks.headSkin, looks.skinStiffness) moved there, his body's own winning)
    for (const k of ['headSkin', 'skinStiffness']) {
      if (o.looks[k] === undefined) continue;
      oldSkin ??= normalizeHeadSkin(o.looks[k]);
      delete o.looks[k];
    }
  }
  // (an animal's kit: its cloth and bags, ai/agentKit.js; kept compact)
  if (o.kind !== 'human' && o.kit?.gear !== undefined) {
    const G = normalizeGear(o.kit.gear);
    o.kit = { ...o.kit };
    if (G) o.kit.gear = G;
    else delete o.kit.gear;
  }
  if (o.dog) o.dog.groom = normalizeGroom(o.dog.groom, 'dog');
  if (o.animal) o.animal.groom = normalizeGroom(o.animal.groom, 'animal');
  if (o.kind === 'vehicle') o.vehicle = { type: 'car', paint: '#2f5fa8', ...(a.vehicle ?? {}) };
  if (o.kind === 'vehicle' && !VEHICLE_TYPES[o.vehicle.type]) o.vehicle.type = 'car';
  // (a human's body: his skeleton's proportions, sim/body.js; the average man: null)
  o.body = o.kind === 'human' ? normalizeBody({ ...(a.body ?? {}), ...(oldHands && !a.body?.hands ? { hands: oldHands } : {}), ...(oldSkin && !a.body?.headSkin ? { headSkin: oldSkin } : {}) }) : null;
  // (a human's companion animal at his heel: a breed 'dog:shepherd', a species 'sp:cat' or an agent of the
  // library 'agent:Rex'; on his left or right; none: no key. The Rig shows it with him: rig/standIn.js heelStep)
  const comp = o.kind === 'human' ? normalizeCompanion(a.companion) : null;
  if (comp) o.companion = comp;
  else delete o.companion;
  // (a human's voice as set in the Rig, audio/voice.js: only what was set; none: his body's and his seed's)
  o.voice = o.kind === 'human' ? normalizeVoice(a.voice) : null;
  // (a human's clips adjusted his way: only what changes something kept)
  o.anim = o.kind === 'human' ? cleanSet(a.anim) : null;
  // (the clips added to his skill tree's nodes, his own: { node: [clip ids] })
  o.nodeClips = cleanNodeClips(a.nodeClips);
  // (its own tracking, over its kind's or its skill tree's: { scent, tracks, ... cast } 0..1 each, sim/tracking.js signSkill;
  // the Rig's agent panel, WP-TRACK2; none: no key)
  const trk = normalizeTracking(a.tracking);
  if (trk) o.tracking = trk;
  else delete o.tracking;
  // (a human's objects of the 📦 Objects library carried: objects/carryProps.js; none: no key)
  const props = o.kind === 'human' ? normalizeProps(a.props) : null;
  if (props) o.props = props;
  else delete o.props;
  // (WP-LIPSYNC2: a person's speech kept with him: its sound (audio: a data URL here, a sounds/ file of the project once
  // saved), its words, its mouth keys and its emotion track (audio/speechTake.js); human.html's 🗣 Speech; none: no key)
  const speech = o.kind === 'human' ? normalizeAgentSpeech(a.speech) : null;
  if (speech) o.speech = speech;
  else delete o.speech;
  return o;
}

/** The 📦 object a person's body is (his looks.shell: a picture's shell rigged as a person, FEAT-472), or null. */
export const shellOf = (A) => (A?.kind === 'human' && typeof A.looks?.shell === 'string' && A.looks.shell ? A.looks.shell : null);
/**
 * The same of a man of the world (agentToMan's, a scene's: no kind; WP-SHELLWORLD): his looks.shell, or null. The people's
 * renderer (render/enemies.js, render/shellFigure.js) draws him as that shell.
 */
export const manShellOf = (e) => (e && typeof e.looks?.shell === 'string' && e.looks.shell ? e.looks.shell : null);

/** What it is, in a few words (the library's lines, the squad designer's members). */
export function describeAgent(a) {
  const A = normalizeAgent(a);
  if (A.kind === 'dog') return `dog (${A.dog.breed})`;
  if (A.kind === 'animal') return SPECIES[A.animal.species].label.toLowerCase();
  if (A.kind === 'vehicle') return VEHICLE_TYPES[A.vehicle.type].label.toLowerCase();
  return `${A.archetype}${A.kit?.primary ? `, ${A.kit.primary}` : ''}`;
}

/**
 * The agents to start from: the library is seeded with them the first time (ensureLibrary), so the
 * Rig's picker offers men who are not all one soldier: each his own tree, gear, hair, clothes,
 * skin and build (sim/body.js BODY_PRESETS). Their files are the source (FEAT-205, WP-F205b): the agents' examples
 * (public/examples/agents/, files/libraryFiles.js the format) whose index item says `"preset": true` (the foot
 * soldier, the sniper, the knight … the kitted ones, Rex, the alley cat, the jeep), read at start (files/exampleItems.js),
 * each its file's agent of that name. Edit a preset in its file (or the Agent tab, then File › Save as over it).
 */
export const AGENT_EXAMPLE_FILES = await readExampleItems('agents');
export const AGENT_PRESETS = AGENT_EXAMPLE_FILES.filter((e) => e.preset)
  .map((e) => (e.file?.agents ?? []).find((a) => a?.name === e.title))
  .filter(Boolean);
/**
 * The blank person (FEAT-274 WP-BLANKBODY, the user's answer 359): one whole person every person is built from, his body,
 * neck, head, hands and feet with the body's and the face's defaults, no kit (his kit's base 'person': ai/loadout.js
 * KIT_BASES), no outfit, weapon, holster, sheath or helmet. The library agent src/files/rules/blankPerson.json names
 * (public/examples/agents/blank-person.agent.json); the editors' new person is a copy of him (newAgent, templatesFor's
 * blank). null if his file is missing.
 */
const BLANK_ENTRY = AGENT_EXAMPLE_FILES.find((e) => e.id === BLANK.agent) ?? null;
export const BLANK_PERSON = BLANK_ENTRY ? ((BLANK_ENTRY.file?.agents ?? []).find((a) => a?.name === BLANK_ENTRY.title) ?? BLANK_ENTRY.file?.agents?.[0] ?? null) : null;
/** The blank person's record as his file has it (a copy), for what cannot be read (null before his file is read). */
function blankRecord() {
  try {
    return BLANK_PERSON ? JSON.parse(JSON.stringify(BLANK_PERSON)) : null;
  } catch {
    return null;
  }
}
/** A copy of the blank person (normalized; a fresh object), with the fields given over him. */
export function blankPerson(over = {}) {
  return normalizeAgent({ ...JSON.parse(JSON.stringify(BLANK_PERSON ?? { kind: 'human', kit: { base: 'person' } })), ...over });
}

const KEY = 'fireSim.agents';
export function loadLibrary(storage = globalThis.localStorage) {
  try {
    const L = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(L) ? L.map(normalizeAgent) : [];
  } catch {
    return [];
  }
}
export function saveLibrary(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list.map(normalizeAgent)));
    return true;
  } catch {
    return false;
  }
}
/** Into the library (a new one, or the one of that name replaced). */
export function putAgent(list, a) {
  const n = normalizeAgent(a);
  const i = list.findIndex((q) => q.name === n.name);
  if (i >= 0) list[i] = n;
  else list.push(n);
  return list;
}

/**
 * The animation adjustments kept per archetype (the animation editor's "for everyone deployed as
 * …"): { archetype: { clip: adjustment } }, in the browser beside the library.
 */
const ANIM_KEY = 'fireSim.animSets';
export function loadAnimSets(storage = globalThis.localStorage) {
  try {
    const S = JSON.parse(storage?.getItem(ANIM_KEY) ?? '{}');
    const o = {};
    if (S && typeof S === 'object') for (const [k, set] of Object.entries(S)) if (cleanSet(set)) o[k] = cleanSet(set);
    return o;
  } catch {
    return {};
  }
}
export function saveAnimSets(sets, storage = globalThis.localStorage) {
  try {
    const o = {};
    for (const [k, set] of Object.entries(sets ?? {})) if (cleanSet(set)) o[k] = cleanSet(set);
    storage?.setItem(ANIM_KEY, JSON.stringify(o));
    return true;
  } catch {
    return false;
  }
}
/** One clip's adjustment for an archetype put in the sets (null or one that changes nothing: taken out). */
export function putAnimSet(sets, archetype, clip, adj) {
  const set = { ...(sets[archetype] ?? {}) };
  if (adj) set[clip] = adj;
  else delete set[clip];
  const c = cleanSet(set);
  if (c) sets[archetype] = c;
  else delete sets[archetype];
  return sets;
}
/** How an agent plays his clips: his archetype's adjustments (sets), his own over them; null if none. */
export function animOf(a, sets = null) {
  const A = normalizeAgent(a);
  return A.kind === 'human' ? mergeSets(sets?.[A.archetype], A.anim) : null;
}

/**
 * An agent as a man of a squad (library/models/squad.json men[i]: his own role, experience, kit, tree, looks, name, his clips adjusted his way;
 * his companion at heel as the world spawns it, companionSpec: from lib, the agents' library, or its copy in him).
 */
export function agentToMan(a, animSets = null, lib = []) {
  const A = normalizeAgent(a);
  const anim = animOf(A, animSets);
  const comp = A.kind === 'human' ? companionSpec(A.companion, lib) : null;
  return { ...(comp ? { companion: comp } : {}), name: A.name, archetype: A.archetype, ...(A.sculpt ? { sculpt: A.sculpt } : {}), role: A.role, skill: A.skill, rank: A.rank, ...(A.kit ? { kit: { ...A.kit } } : {}), ...(A.skills ? { skills: A.skills.slice() } : {}), ...(A.tracking ? { tracking: { ...A.tracking } } : {}), looks: { ...A.looks }, ...(A.body ? { body: { ...A.body } } : {}), ...(A.voice ? { voice: { ...A.voice } } : {}), ...(anim ? { anim } : {}), ...(A.nodeClips ? { nodeClips: JSON.parse(JSON.stringify(A.nodeClips)) } : {}), ...(A.props ? { props: A.props.map((p) => ({ ...p, offset: [...p.offset], rot: [...p.rot] })) } : {}) };
}

/** The vehicles a squad may have. */
export const SQUAD_VEHICLES = { none: null, jeep: { type: 'car', params: { heavy: true } }, suv: { type: 'suv', params: {} }, tank: { type: 'tank', params: {} } };

/**
 * A squad as a scene object (library/models/squad.json) from its design: { name, unit (call sign), side,
 * members: [agents], tactics: [squad skill ids] | null (all), vehicle: 'none' | 'jeep' | … }.
 * Its men in its params; its dogs (at their handlers' side), its animals (library/models/animal.json: with
 * it) and its vehicles (the members that are vehicles and the one picked; beside it, crewed by its
 * men when they mount) as its children. animSets: the archetypes' animation adjustments
 * (loadAnimSets), folded into each man's own so the scene stands on its own.
 */
export function squadFromAgents({ name = 'Squad', unit = 'Alpha', side = 'red', members = [], tactics = null, vehicle = 'none' } = {}, { animSets = null, lib = [] } = {}) {
  const A = members.map(normalizeAgent);
  const men = A.filter((a) => a.kind === 'human');
  const dogs = A.filter((a) => a.kind === 'dog');
  const children = dogs.map((d, k) => ({ type: 'dog', params: { name: d.name, breed: d.dog.breed, size: d.dog.size, side, unit, start: 'heel', tracking: d.dog.tracking, hunting: d.dog.hunting, guarding: d.dog.guarding, search: d.dog.search, ...(d.dog.groom ? { groom: d.dog.groom } : {}), ...(d.tracking ? { trackOwn: { ...d.tracking } } : {}), ...tackOwn(d) }, x: 1.2 + k * 0.8, z: -0.8 }));
  A.filter((a) => a.kind === 'animal').forEach((a, k) => children.push({ type: 'animal', params: { species: a.animal.species, coat: a.animal.coat, size: a.animal.size, hunts: !!a.animal.hunts, count: 1, range: 4, ...(a.animal.groom ? { groom: a.animal.groom } : {}), ...(a.tracking ? { trackOwn: { ...a.tracking } } : {}), ...tackOwn(a) }, x: -1.5 - k * 0.8, z: -1 }));
  const vs = A.filter((a) => a.kind === 'vehicle').map((a) => ({ type: a.vehicle.type, params: VEHICLE_TYPES[a.vehicle.type].paint ? { bodyColor: a.vehicle.paint } : {} }));
  const V = SQUAD_VEHICLES[vehicle];
  if (V) vs.unshift(V);
  vs.forEach((v, k) => children.push({ type: v.type, params: { ...v.params, side, ...(v.type === 'motorcycle' ? {} : { crewBoard: 'walk in' }) }, x: 5 + k * 5, z: -4, y: 'auto' }));
  // its members at their posts by their skills (the best at the wheel, the medic, the fire archers),
  // and what its skills make of its tactics (ai/crewSkills.js groupTactics: the leader's aggression, the team's morale)
  const menDef = men.map((m) => agentToMan(m, animSets, lib));
  const T = groupTactics(menDef, Array.isArray(tactics) ? tactics : null, { vehicle: vs[0]?.type ?? null });
  return {
    type: 'squad',
    params: {
      name, unit, side, size: Math.max(2, men.length), men: menDef, ...(Array.isArray(tactics) ? { training: 'custom', squadSkills: tactics.slice() } : {}),
      ...(T.style !== 'steady' ? { style: T.style, aggression: T.aggression, morale: T.morale } : {}),
    },
    ...(children.length ? { children } : {}),
  };
}

/* ================= the library as the Rig's picker uses it (editor/editor.js rigMenu, rig/agentPanel.js) ================= */

/** The kinds' headings in the picker. */
export const KIND_GROUPS = { human: 'Humans', dog: 'Animals', animal: 'Animals', vehicle: 'Vehicles' };
const SEEDED = 'fireSim.agents.seeded';
/**
 * The library, seeded the first time with the presets (AGENT_PRESETS: those missing by name are
 * added; an agent of the user's own is never replaced). Returns the list.
 */
export function ensureLibrary(storage = globalThis.localStorage) {
  const lib = loadLibrary(storage);
  let seeded = false;
  try {
    seeded = storage?.getItem(SEEDED) === '1';
  } catch {
    seeded = false;
  }
  if (!seeded) {
    for (const a of AGENT_PRESETS) if (!lib.some((q) => q.name === a.name)) lib.push(normalizeAgent(a));
    saveLibrary(lib, storage);
    try {
      storage?.setItem(SEEDED, '1');
    } catch {
      /* (storage off: seeded again next time) */
    }
  }
  // (the presets changed in their files since: the copies left as they were brought up to them, once a version: FEAT-456)
  let ver = 0;
  try {
    ver = +(storage?.getItem(UPDATED) ?? 0) || 0;
  } catch {
    ver = 0;
  }
  if (ver < (UPDATES.version ?? 1)) {
    if (updateFromPresets(lib)) saveLibrary(lib, storage);
    try {
      storage?.setItem(UPDATED, String(UPDATES.version ?? 1));
    } catch {
      /* (storage off: looked at again next time) */
    }
  }
  return lib;
}
const UPDATED = 'fireSim.agents.presetUpdates';
/**
 * The library's copies of the presets brought up to their files where the user left them as they were (FEAT-456
 * WP-SKILLDOOR: the climber deployed as a climber with his own build and tree, the civilians as civilians, not soldiers;
 * src/files/rules/presetUpdates.json): each entry's fields are taken from the preset's file where the copy still has
 * what the preset had before (`was`); a field the user changed is his and kept. In place; → how many copies changed.
 */
export function updateFromPresets(lib, presets = AGENT_PRESETS, R = UPDATES) {
  const J = (v) => JSON.stringify(v ?? null);
  let n = 0;
  for (const [name, U] of Object.entries(R?.agents ?? {})) {
    const P = presets.find((a) => a?.name === name);
    if (!P) continue;
    const now = normalizeAgent(P);
    for (const a of lib) {
      if (a?.name !== name || a.kind !== 'human') continue;
      const was = normalizeAgent({ ...a, ...U.was });
      let changed = false;
      for (const f of U.fields ?? []) {
        if (J(a[f]) !== J(was[f]) || J(a[f]) === J(now[f])) continue;
        a[f] = now[f] == null ? null : JSON.parse(J(now[f]));
        changed = true;
      }
      if (changed) n++;
    }
  }
  return n;
}
/** The library by kind, as the picker lists it: [{ kind, label, agents }] (kinds with none left out). */
export function agentMenu(lib) {
  return UI_KINDS.map((kind) => ({ kind, label: KIND_GROUPS[kind], agents: lib.filter((a) => uiKind(a.kind) === kind) })).filter((g) => g.agents.length);
}
/** A name not yet in the library: base, else "base 2", "base 3"... */
export function uniqueName(lib, base) {
  const b = String(base || 'Agent').trim().slice(0, 36) || 'Agent';
  if (!lib.some((a) => a.name === b)) return b;
  for (let n = 2; ; n++) if (!lib.some((a) => a.name === `${b} ${n}`)) return `${b} ${n}`;
}
/**
 * The user's own presets (FEAT-247 (2): the Agent tab's 💾 Save as preset): agents kept apart from the library, offered with
 * the files' presets when a new agent is made (templatesFor: 'u:Name'). In this browser (fireSim.agents.presets).
 */
const USER_PRESETS = 'fireSim.agents.presets';
export function loadUserPresets(storage = globalThis.localStorage) {
  try {
    const L = JSON.parse(storage?.getItem(USER_PRESETS) ?? '[]');
    return Array.isArray(L) ? L.map(normalizeAgent) : [];
  } catch {
    return [];
  }
}
/** An agent saved as a preset of the user's (one of that name replaced; a file's preset's name taken: "name (mine)"). → its name, or null (storage off). */
export function saveAsPreset(a, storage = globalThis.localStorage) {
  const list = loadUserPresets(storage);
  const P = normalizeAgent(JSON.parse(JSON.stringify(a)));
  if (AGENT_PRESETS.some((q) => q.name === P.name)) P.name = `${P.name} (mine)`.slice(0, 40);
  const i = list.findIndex((q) => q.name === P.name);
  if (i >= 0) list[i] = P;
  else list.push(P);
  try {
    storage?.setItem(USER_PRESETS, JSON.stringify(list));
    return storage ? P.name : null;
  } catch {
    return null;
  }
}
/** What a new agent can start from: blank (a human: the blank person), the presets of its kind (the files', then the user's), the library's. → [[key, label]] ('p:Name' a preset, 'u:Name' the user's, 'l:Name' the library's, '' blank). */
export function templatesFor(lib, kind, mine = loadUserPresets()) {
  // (a dog is an animal: the animal templates hold the dog breeds too)
  const same = (a) => a.kind === kind || (kind === 'animal' && a.kind === 'dog');
  // (the blank: a human the blank person, WP-BLANKBODY; offered as the blank only, not again as a preset)
  return [['', 'Blank'], ...AGENT_PRESETS.filter((a) => same(a) && a !== BLANK_PERSON).map((a) => [`p:${a.name}`, `Preset: ${a.name}`]), ...mine.filter(same).map((a) => [`u:${a.name}`, `Preset: ${a.name} (yours)`]), ...lib.filter(same).map((a) => [`l:${a.name}`, `Copy of: ${a.name}`])];
}
/** A new agent into the library: its name (made unique), its kind, from a template (templatesFor's key). Returns it. */
export function newAgent(lib, { name = '', kind = 'human', from = '' } = {}, mine = loadUserPresets()) {
  const src = from.startsWith('p:') ? AGENT_PRESETS.find((a) => a.name === from.slice(2)) : from.startsWith('u:') ? mine.find((a) => a.name === from.slice(2)) : from.startsWith('l:') ? lib.find((a) => a.name === from.slice(2)) : null;
  const keep = src && (src.kind === kind || (kind === 'animal' && src.kind === 'dog'));
  // (a blank human: the blank person, not the soldier DEFAULT, WP-BLANKBODY)
  const base = keep ? JSON.parse(JSON.stringify(src)) : kind === 'human' && BLANK_PERSON ? JSON.parse(JSON.stringify(BLANK_PERSON)) : { kind };
  const made = base.kind ?? kind;
  const a = normalizeAgent({ ...base, kind: made, name: uniqueName(lib, name || src?.name || KIND_LABELS[made].replace(/ \(.*/, '')) });
  lib.push(a);
  return a;
}
/**
 * ⧉ Duplicate (WP-DUPLICATE, files/duplicate.js): a copy of the agent, whole (looks, kit, clips, voice, groom, bandages,
 * every field, those not known here too), "<name> (copy)" (made unique), beside it. src: one not in the library (a
 * preset, an example) copied into it. Returns it (null: no such agent).
 */
export function duplicateAgent(lib, name, src = null) {
  src ??= lib.find((a) => a.name === name);
  if (!src) return null;
  const a = duplicateRecord(src, { taken: lib.map((q) => q.name), kind: 'agent', idKey: null, normalize: normalizeAgent });
  const i = lib.indexOf(src);
  if (i >= 0) lib.splice(i + 1, 0, a);
  else lib.push(a);
  return a;
}
/** Renamed (false: no such agent, an empty name, or the name taken). */
export function renameAgent(lib, from, to) {
  const a = lib.find((q) => q.name === from);
  const n = String(to ?? '').trim().slice(0, 40);
  if (!a || !n || (n !== from && lib.some((q) => q.name === n))) return false;
  a.name = n;
  return true;
}
export function deleteAgent(lib, name) {
  const i = lib.findIndex((a) => a.name === name);
  if (i < 0) return false;
  lib.splice(i, 1);
  return true;
}
/** The agent the Rig has selected (its name), kept in the browser. */
const SEL = 'fireSim.rigAgent';
export function loadRigAgent(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(SEL) || null;
  } catch {
    return null;
  }
}
export function saveRigAgent(name, storage = globalThis.localStorage) {
  try {
    if (name) storage?.setItem(SEL, name);
    else storage?.removeItem?.(SEL);
  } catch {
    /* (storage off) */
  }
}

/* ================= clips added to a skill tree's nodes (the skill tree overlay's + Add animation) ================= */

/** { node: [clip ids] } kept clean (null: none). */
export function cleanNodeClips(nc) {
  if (!nc || typeof nc !== 'object') return null;
  const o = {};
  for (const [n, L] of Object.entries(nc)) {
    const ids = (Array.isArray(L) ? L : []).filter((x) => typeof x === 'string' && x).filter((x, i, A) => A.indexOf(x) === i);
    if (ids.length) o[n] = ids;
  }
  return Object.keys(o).length ? o : null;
}
/** A clip added to a node of an agent's tree (his own). Returns the agent. */
export function addNodeClip(a, node, clip) {
  a.nodeClips = cleanNodeClips({ ...(a.nodeClips ?? {}), [node]: [...(a.nodeClips?.[node] ?? []), clip] });
  return a;
}
export function removeNodeClip(a, node, clip) {
  a.nodeClips = cleanNodeClips({ ...(a.nodeClips ?? {}), [node]: (a.nodeClips?.[node] ?? []).filter((c) => c !== clip) });
  return a;
}
/** The clips added for every agent of a kind ("for all agents of this kind"): { kind: { node: [ids] } }, in the browser. */
const KIND_CLIPS = 'fireSim.nodeClips';
export function loadKindClips(storage = globalThis.localStorage) {
  try {
    const S = JSON.parse(storage?.getItem(KIND_CLIPS) ?? '{}');
    const o = {};
    for (const k of KINDS) if (cleanNodeClips(S?.[k])) o[k] = cleanNodeClips(S[k]);
    return o;
  } catch {
    return {};
  }
}
export function saveKindClips(sets, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KIND_CLIPS, JSON.stringify(sets ?? {}));
    return true;
  } catch {
    return false;
  }
}
/** The clips a node of an agent's tree holds beyond its own acts: [{ id, scope: 'agent' | 'kind' }]. */
export function nodeClipsOf(a, node, kindSets = {}) {
  const own = a?.nodeClips?.[node] ?? [];
  const all = kindSets?.[a?.kind ?? 'human']?.[node] ?? [];
  return [...own.map((id) => ({ id, scope: 'agent' })), ...all.filter((id) => !own.includes(id)).map((id) => ({ id, scope: 'kind' }))];
}
/** An agent's added clips with his kind's folded in (what his figure and the world's man carry: ai/skills.js knows). */
export function mergedNodeClips(a, kindSets = {}) {
  const o = {};
  for (const src of [kindSets?.[a?.kind ?? 'human'], a?.nodeClips]) for (const [n, L] of Object.entries(src ?? {})) o[n] = [...new Set([...(o[n] ?? []), ...L])];
  return cleanNodeClips(o);
}
