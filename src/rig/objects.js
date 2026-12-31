/**
 * What the rig can show (its Object drop-down), what each object does, and which rig object a
 * scene object opens (editor.js: "Rig the …" and R in Edit world). No three.js here: the tests
 * use it as it is.
 */
import { MELEE, REACT, PAIR_D } from '../ai/melee.js';
import { normalizeKind } from '../ai/human.js';
import { SPECIES } from '../files/creatures.js';
import { BREEDS } from '../files/creatures.js';
import { CREATURE_STAND_INS } from './creatureStandIns.js';
import { mappedInRig, normalizeMotion, MOTION_MODELS, isPlantEntry } from '../objects/motionMap.js';
import { rigsOfObject } from './rigFiles.js';
import { skeletonRigOf } from '../objects/rigFit.js';
import { RESCUE, carryGap } from '../sim/rescueGear.js';

/** The rig's objects, in the drop-down's order. */
export const RIG_OBJECTS = [
  { kind: 'human', label: 'Human (soldier, knight, ...)' },
  { kind: 'squad', label: 'Squad (fire team)' },
  { kind: 'dragon', label: 'Dragon' },
  { kind: 'phoenix', label: 'Phoenix' },
  { kind: 'car', label: 'Car' },
  { kind: 'jet', label: 'Jet' },
  { kind: 'jetFlight', label: 'Jet flight (formation)' },
  { kind: 'pilot', label: 'Pilot (ejection seat, parachute)' },
  { kind: 'boat', label: 'Boat' },
  { kind: 'helicopter', label: 'Helicopter (crew, door guns, fast-rope)' },
  { kind: 'rowBoat', label: 'Row boat (oars; floats by Archimedes)' },
  // (rig/partsRig.js: a car's, SUV's, van's, tank's, helicopter's, boat's or jet's moving parts, or a door's or gate's, and their clips)
  { kind: 'parts', label: 'Vehicle parts, doors & boarding (clips, sound)' },
];
export const RIG_KINDS = RIG_OBJECTS.map((o) => o.kind);
/** The vehicles (rig/vehicles.js draws and moves them). */
export const VEHICLES = ['car', 'jet', 'boat', 'rowBoat'];
/** Groups of vehicles (rig/vehicles.js too: several of them, an AI flying them), and what each member is. */
export const VEHICLE_GROUPS = { jetFlight: 'jet' };
/** What the vehicle stage (rig/vehicles.js) shows: the vehicles, their groups, and the jet's pilot. */
export const VEHICLE_STAGE = [...VEHICLES, ...Object.keys(VEHICLE_GROUPS), 'pilot'];

/** What each vehicle does, as buttons (rig/vehicles.js plays them). */
export const VEHICLE_ACTS = {
  car: { idle: 'Idle', drive: 'Drive', steer: 'Steer', doors: 'Doors open', burning: 'Burning' },
  jet: { idle: 'Idle', taxi: 'Taxi', gearUp: 'Gear up', gearDown: 'Gear down', flaps: 'Flaps', afterburner: 'Afterburner', bank: 'Banking', eject: 'Eject', hit: 'Hit (part)', burning: 'Burning', critical: 'Critical: falls', crash: 'Crash & explode', evadeBreak: 'Evade: break turn', evadeRoll: 'Evade: barrel roll + flares' },
  // the flight (ai/flight.js): the leader's orders, each formation, and a hit on the lead (the next takes over)
  // (evade: a rocket in from the right, a hard break turn into it; a missile from behind, a barrel roll with flares: ai/flight.js)
  jetFlight: { formUp: 'Form up', echelonLeft: 'Echelon left', echelonRight: 'Echelon right', vic: 'Vic (V)', lineAbreast: 'Line abreast', fingerFour: 'Finger-four', trail: 'Trail', flank: 'Split & flank', engage: 'Engage', break: 'Break', rejoin: 'Rejoin', orbit: 'Orbit', rtb: 'RTB', hitLead: 'Hit the lead', evadeBreak: 'Evade: break turn', evadeRoll: 'Evade: barrel roll + flares' },
  // the jet's pilot (sim/ejection.js, render/pilotFigure.js): in his seat, out on it, under the canopy, down
  pilot: { seated: 'Seated (pilot)', eject: 'Eject', steerLeft: 'Parachute: steer left', steerRight: 'Parachute: steer right', flare: 'Parachute: flare', plf: 'Land (PLF)', splashdown: 'Splashdown' },
  boat: { idle: 'Idle bob', cruise: 'Cruise', turn: 'Turn', rough: 'Rough sea' },
  // the rowing boat (vehicles/boat/rowBoat.js) afloat by Archimedes (sim/buoyancy.js): moored, rowed by one,
  // four aboard (deeper), a rough sea, holed below the waterline (it fills, settles and swamps)
  rowBoat: { idle: 'Moored (bobbing)', row: 'Row', loaded: 'Four aboard', rough: 'Rough sea', holed: 'Holed: takes water' },
};

/** The kind asked for (an old 'soldier' is the human), or 'human' (what the rig shows when it does not know the kind). */
export function rigKind(what) {
  const k = normalizeKind(what?.kind);
  return RIG_KINDS.includes(k) ? k : 'human';
}

/** Scene object types (models/index.js) the rig can open, and as what. */
export const RIG_TYPES = { squad: 'squad', enemy: 'human', dragon: 'dragon', car: 'car', jet: 'jet', boat: 'boat', jetFlight: 'jetFlight', catacombs: 'phoenix', helicopter: 'helicopter', rowBoat: 'rowBoat', dog: 'dog', animal: 'animal', suv: 'suv', tank: 'tank', motorcycle: 'motorcycle' };
/**
 * Scene objects the Rig shows on a stand-in of their own (rig/standIn.js: on the human's stage, its
 * clips and skills; no rig object of their own): as an agent of that kind would be.
 */
export const STAND_IN_TYPES = { dog: 'dog', animal: 'animal', suv: 'vehicle', tank: 'vehicle', motorcycle: 'vehicle' };

/** What the rig should show for a scene object ({ type, params }), or null if it has no rig. */
export function rigTargetFor(o) {
  const kind = o && RIG_TYPES[o.type];
  if (!kind) return null;
  const p = o.params ?? {};
  // (a dog, an animal, an SUV, a tank, a motorbike: the human's stage with it stood in: rig/standIn.js)
  if (STAND_IN_TYPES[o.type]) {
    const k = STAND_IN_TYPES[o.type];
    const name = p.name || null;
    if (k === 'dog') return { kind: 'human', standIn: { kind: 'dog', name, dog: { breed: p.breed ?? 'shepherd', size: p.size ?? 1, tracking: p.tracking ?? 0.8, hunting: p.hunting ?? 0.6, guarding: p.guarding ?? 0.7, search: p.search ?? 0.6 } } };
    if (k === 'animal') return { kind: 'human', standIn: { kind: 'animal', name, animal: { species: p.species ?? 'cat', coat: p.coat ?? 'auto', size: p.size ?? 1, hunts: !!p.hunts, ...(p.body ? { body: p.body } : {}) } } };
    return { kind: 'human', standIn: { kind: 'vehicle', name, vehicle: { type: o.type, paint: p.bodyColor ?? '#2f5fa8' } } };
  }
  if (kind === 'human') return { kind, loadout: p.flameTrooper ? 'torch' : 'rifle' };
  if (kind === 'squad') return { kind, unit: p.unit, flameTrooper: !!p.flameTrooper, droneOperator: !!p.droneOperator };
  if (VEHICLES.includes(kind) || VEHICLE_GROUPS[kind]) return { kind, params: { ...p } };
  // the catacombs' phoenix (library/models/catacombs.json `phoenix`, on unless switched off)
  if (kind === 'phoenix') return p.phoenix === false ? null : { kind };
  if (kind === 'helicopter') return { kind, params: { ...p } };
  return { kind };
}

/**
 * A rigged object of the 📦 Objects library (its entry: rig { kind: 'quadruped', like }; a camel made
 * from a photo) in the Rig: on the human's stage as a stand-in, the animal it is fitted like with its
 * own body (rig/standIn.js; render/fittedBeast.js). One rigged as an octopus (rig { kind: 'octopus' }: the
 * kraken) or by its moving parts on pivots (rig { kind: 'pivots' }: a frigate) on a stand-in of its own
 * ('rigged': render/riggedObject.js), its moves by code. null: not rigged.
 */
export function rigTargetForEntry(E) {
  const r = E?.rig;
  if (r?.kind === 'octopus' || r?.kind === 'pivots') {
    const bones = r.kind === 'octopus' ? 4 + (r.arms ?? 0) * (r.segs ?? 0) : 1 + (r.pivots?.length ?? 0);
    const pivots = r.kind === 'pivots' ? [...new Set((r.pivots ?? []).map((q) => q.role))] : null;
    return { kind: 'human', standIn: { kind: 'rigged', name: E.name, entry: E.id, rigged: { entry: E.id, kind: r.kind, like: r.like ?? r.kind, rev: E.rev ?? 0, bones, chains: r.kind === 'octopus' ? (r.arms ?? 0) + 1 : 0, ...(pivots ? { pivots } : {}) } } };
  }
  // (a person from a picture, FEAT-166: its own mesh on the operator's bones, the Rig's clips on it: render/fittedPerson.js)
  if (r?.kind === 'human' && r.bones) return { kind: 'human', standIn: { kind: 'rigged', name: E.name, entry: E.id, rigged: { entry: E.id, kind: 'human', like: 'person', rev: E.rev ?? 0, bones: 18, chains: 0 } } };
  // (a mapped object, FEAT-169: a plant, soft, cloth, or one its rig file names: on a stand-in of its own, its parts' forces in the weather)
  if (r?.kind !== 'quadruped') {
    const file = (!r || isPlantEntry(E)) && E?.id ? rigsOfObject(E.id).find((x) => x.rig?.skeleton?.bones?.length) : null;
    // (mapped first when its map says so: a plant, soft, cloth or a person, or a map tied to its rig file, the palm;
    // else its rig file's own skeleton, FEAT-175, the bat; else mapped by its rig file alone)
    if (mappedInRig(E) || (!skeletonOf(E) && mappedInRig(E, { rigFile: !!file }))) {
      const M = normalizeMotion(E) ?? {};
      const ref = M.rigFile ?? (file ? `${file.file}#${file.id}` : null);
      return { kind: 'human', standIn: { kind: 'rigged', name: E.name, entry: E.id, rigged: { entry: E.id, kind: 'mapped', model: mappedModel(E, M) ?? 'rigid', like: mappedModel(E, M) ?? 'rigid', rev: E.rev ?? 0, ...(ref ? { rigFile: ref } : {}), parts: (M.parts ?? []).length } } };
    }
    // (FEAT-175: a skeleton of its own in its rig file, the bat's: its bones, IK chains, clips and painted weights)
    const S = skeletonOf(E);
    if (!S) return null;
    const clips = Object.fromEntries(Object.entries(S.clips).map(([id, c]) => [id, { label: c.label, len: c.len }]));
    return { kind: 'human', standIn: { kind: 'rigged', name: E.name, entry: E.id, rigged: { entry: E.id, kind: 'skeleton', like: S.like, rev: E.rev ?? 0, file: S.file, bones: S.skeleton.bones.length, chains: S.skeleton.ik.length, clips } } };
  }
  return { kind: 'human', standIn: { kind: 'animal', name: E.name, entry: E.id, animal: { species: E.rig.like ?? 'horse', coat: 'auto', size: 1, hunts: false, body: E.id } } };
}
/** A mapped object's model in the Rig: a plant's always a plant (a rig of its own beside its map makes it none else). */
const mappedModel = (E, M) => (isPlantEntry(E) ? 'plant' : M.model);
/** An entry's skeleton rig from its rig file (FEAT-175), or null. */
function skeletonOf(E) {
  if (!E?.id) return null;
  try {
    const R = rigsOfObject(E.id).find((x) => x.rig?.skeleton?.bones?.length);
    return R ? skeletonRigOf(R.rig, E, `${R.file}#${R.id}`) : null;
  } catch {
    return null;
  }
}
/** How a rigged entry is listed in the Rig (its Object list, its Open…): "rigged like a horse", "an octopus"… */
export function rigListLabel(E) {
  const r = E?.rig;
  // (as rigTargetForEntry stands it in: a plant only by its motion map, a skeleton only for what is not mapped)
  const as = rigTargetForEntry(E)?.standIn?.rigged?.kind;
  if (as === 'skeleton') return `rigged by its own skeleton (${skeletonOf(E).skeleton.bones.length} bones)`;
  if (r?.kind === 'octopus') return 'rigged as an octopus';
  if (r?.kind === 'human') return 'rigged as a person';
  if (r?.kind === 'pivots') return `rigged on pivots: a ${r.like ?? 'vehicle'}’s moving parts`;
  // (a mapped object, FEAT-169)
  if (as === 'mapped' || !r) {
    const M = normalizeMotion(E);
    return `mapped: ${(MOTION_MODELS[mappedModel(E, M ?? {})]?.label ?? 'its parts').replace(/ \(.*$/, '').toLowerCase()}${M?.parts?.length ? `, ${M.parts.length} parts` : ''}`;
  }
  return `rigged like a ${r?.like ?? 'horse'}`;
}

/**
 * Every creature and vehicle an agent (and a squad's member) can be, in the Rig's lists beside its
 * objects: each dog breed, each animal species, the vehicles with no rig object of their own. A pick
 * ('dog:shepherd', 'sp:cat', 'veh:tank') opens it on a stand-in (rig/standIn.js), as its agent would be; a creature
 * drawn by a renderer of its own ('cr:gorilla', 'cr:shark'…: rig/creatureStandIns.js) on one, to key its bones.
 * → [{ group, items: [{ value, label }] }]
 */
const STAND_IN_VEHICLES = { suv: 'SUV', tank: 'Tank', motorcycle: 'Motorbike' };
export function rigCreatures() {
  return [
    { group: 'Dogs', items: Object.entries(BREEDS).map(([k, B]) => ({ value: `dog:${k}`, label: B.label ?? k })) },
    { group: 'Animals', items: Object.entries(SPECIES).map(([k, S]) => ({ value: `sp:${k}`, label: S.label.replace(/ \(.*\)$/, '') })) },
    { group: 'Vehicles (stand-in)', items: Object.entries(STAND_IN_VEHICLES).map(([k, l]) => ({ value: `veh:${k}`, label: l })) },
    { group: 'Creatures (to key)', items: Object.entries(CREATURE_STAND_INS).map(([k, C]) => ({ value: `cr:${k}`, label: C.label })) },
  ];
}
/** A pick of rigCreatures() as what the Rig shows (null: not one). */
export function rigTargetForCreature(v) {
  const [t, k] = String(v ?? '').split(':');
  if (t === 'dog' && BREEDS[k]) return { kind: 'human', standIn: { kind: 'dog', name: BREEDS[k].label ?? k, pick: v, dog: { breed: k, size: 1, tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6 } } };
  if (t === 'sp' && SPECIES[k]) return { kind: 'human', standIn: { kind: 'animal', name: SPECIES[k].label.replace(/ \(.*\)$/, ''), pick: v, animal: { species: k, coat: 'auto', size: 1, hunts: false } } };
  if (t === 'cr' && CREATURE_STAND_INS[k]) return { kind: 'human', standIn: { kind: 'creature', name: CREATURE_STAND_INS[k].label, pick: v, creature: { type: k } } };
  if (t === 'veh' && STAND_IN_VEHICLES[k]) return { kind: 'human', standIn: { kind: 'vehicle', name: STAND_IN_VEHICLES[k], pick: v, vehicle: { type: k, paint: '#2f5fa8' } } };
  return null;
}

/** The editor's button for it. */
export const RIG_BUTTON = {
  human: '🦴 Rig the human (animations, gear, hit zones, skills)',
  squad: '🦴 Rig the squad (formation, members, hit zones)',
  dragon: '🦴 Rig the dragon (acts, wings, hit zones)',
  phoenix: '🦴 Rig the phoenix (acts, flame wings, hit zones, rebirth)',
  car: '🦴 Rig the car (drive, doors, hit parts)',
  jet: '🦴 Rig the jet (gear, flaps, afterburner, hit parts, crash)',
  jetFlight: '🦴 Rig the jet flight (formations, orders, hit parts)',
  pilot: '🦴 Rig the pilot (seat, ejection, parachute, landing)',
  boat: '🦴 Rig the boat (sea, cruise, hit parts)',
  helicopter: '🦴 Rig the helicopter (flight, crew, door guns, fast-rope, hit parts, crashes)',
  rowBoat: '🦴 Rig the row boat (afloat: load, waves, holed, hit parts)',
  dog: '🦴 Rig the dog (its animations, skills, groom)',
  animal: '🦴 Rig the animal (its animations, instincts, groom)',
  suv: '🦴 Rig the SUV (its animations, crew)',
  tank: '🦴 Rig the tank (its animations, crew)',
  motorcycle: '🦴 Rig the motorbike (its animations, rider)',
  parts: '🦴 Rig its parts (doors, hatches, ramps; getting in and out; sound)',
};

/* ---------- parkour acts (soldier and squad): each over a prop of its own, of adjustable height ---------- */
/**
 * The soldier's parkour acts on the rig stage (operator/rig.js clips, ai/parkour.js moves): its
 * label, the prop it is shown with ('wall' to vault, 'ledge' to get up onto, 'drop' to come down
 * off, 'cover' to slide in behind) and the prop's height range (m) and default (the stage's
 * Obstacle slider stays within the range of the act).
 */
export const PARKOUR_ACTS = {
  vaultSpeed: { label: 'Vault (speed)', prop: 'wall', h: 0.9, min: 0.75, max: 1.15 },
  vaultSide: { label: 'Vault (side)', prop: 'wall', h: 0.95, min: 0.75, max: 1.15 },
  vaultStep: { label: 'Vault (step-over)', prop: 'wall', h: 0.6, min: 0.45, max: 0.75 },
  climbJump: { label: 'Climb up (jump)', prop: 'ledge', h: 1.8, min: 1.15, max: 2.3 },
  mantle: { label: 'Mantle', prop: 'ledge', h: 1.3, min: 0.75, max: 1.5 },
  dropDown: { label: 'Drop down', prop: 'drop', h: 1.4, min: 0.6, max: 2.0 },
  dropRoll: { label: 'Drop down (roll)', prop: 'drop', h: 2.6, min: 2.0, max: 3.3 },
  slideCover: { label: 'Slide into cover', prop: 'cover', h: 0.9, min: 0.6, max: 1.1 },
};
/* ---------- evade acts (soldier and squad): combat rolls on open ground (ai/evade.js) ---------- */
/**
 * The soldier's rolls on the rig stage (operator/rig.js clips, ai/evade.js root paths): its label
 * and what it is shown getting out of (a grenade rolling up, a line of fire, a dragon's dive): the
 * stage carries him along the roll's root path and starts it over after a pause.
 */
export const EVADE_ACTS = {
  rollLeft: { label: 'Roll (left)', from: 'fire' },
  rollRight: { label: 'Roll (right)', from: 'fire' },
  rollForward: { label: 'Roll (forward)', from: 'dragon' },
  diveProne: { label: 'Dive roll to prone', from: 'grenade' },
  // what stands in for a roll with a weapon that rules rolling out (ai/weapons.js: the flame gun's tanks)
  sidestepLeft: { label: 'Side step (left, crouched)', from: 'fire' },
  sidestepRight: { label: 'Side step (right, crouched)', from: 'fire' },
};

/* ---------- casualty acts (soldier and squad): a man down and getting him out (ai/casualty.js) ---------- */
/**
 * The casualty acts on the rig stage: 'partner' is the second figure the act needs (the casualty
 * the rescuer drags along by the collar, the man he treats); the stage puts him there.
 */
export const CASUALTY_ACTS = {
  woundedDown: { label: 'Wounded down' },
  dragCasualty: { label: 'Drag casualty (rescuer + casualty)', partner: 'dragged' },
  firstAid: { label: 'First aid', partner: 'woundedDown' },
  coverFire: { label: 'Cover fire' },
  // the retreat (ai/retreat.js): the fireman's carry (the casualty rides on the carrier's root,
  // turned across his shoulders: off 0, turn a quarter; walked at the carry's pace), into it and
  // out of it again; a tripwire strung across a doorway
  liftCasualty: { label: "Lift casualty (fireman's carry)", partner: 'lifted', off: 0, turn: Math.PI / 2 },
  fireCarry: { label: "Fireman's carry (carrier + casualty)", partner: 'carried', off: 0, turn: Math.PI / 2, speed: 0.85 },
  putDownCasualty: { label: 'Put casualty down', partner: 'setDown', off: 0, turn: Math.PI / 2 },
  setTripwire: { label: 'Set a tripwire (kneel, fix the charge, string the wire)' },
  // the stretcher's two-man carry (FEAT-467, world/life/ambulance.js): the head end leads, the foot end carryGap() m
  // behind him, both facing the way they walk, at the carry's pace
  stretcherHead: { label: 'Stretcher carry (head end + foot end)', partner: 'stretcherFoot', off: -carryGap(), turn: 0, speed: RESCUE.carry.walk },
};

/* ---------- peeking and the hand torch (soldier and squad): ai/peek.js, ai/flashlight.js ---------- */
/**
 * The Peek group on the rig stage: over a low wall from the crouch, round a corner left or right
 * (the weapon side leans out more naturally; a pistol one-handed), slicing the pie; and the hand
 * torch from the belt (only with a hand free: the knife, a pistol, bare hands).
 */
export const PEEK_ACTS = {
  peekWall: { label: 'Peek over (low wall)' },
  leanLeft: { label: 'Peek round the corner (left)' },
  leanRight: { label: 'Peek round the corner (right)' },
  sliceLeft: { label: 'Slice the pie (left)' },
  sliceRight: { label: 'Slice the pie (right)' },
  drawTorch: { label: 'Torch: draw from the belt', torch: true },
  stowTorch: { label: 'Torch: back on the belt', torch: true },
};

/* ---------- hand-to-hand acts (soldier and squad): boxing and judo (ai/melee.js) ---------- */
/**
 * The hand-to-hand acts on the rig stage: a strike with a sparring partner d m in front of him
 * who takes it (react, at the strike's hit time 'at'); a throw or the clinch with the partner in
 * the other half of the pair (partner: '<move>_d'); a block or a slip against the partner's punch
 * (partner: his strike); the rest (the guard, being hit, down, getting up) on his own.
 */
export const MELEE_ACTS = (() => {
  const A = { guard: { label: 'Guard (boxing)' }, fistsUp: { label: 'Fists up' } };
  for (const [k, M] of Object.entries(MELEE)) {
    const d = M.reach ? (M.kind === 'strike' ? (M.reach[0] + M.reach[1]) / 2 : PAIR_D) : 0.8;
    if (M.kind === 'strike') A[k] = { label: M.label, d, react: M.zone === 'head' ? 'hitHead' : 'hitBody', at: M.hit };
    else if (M.kind === 'defend') A[k] = { label: M.label, d, partner: k === 'block' ? 'cross' : 'jab' };
    else A[k] = { label: M.label, d, partner: k + '_d' };
  }
  for (const [k, R] of Object.entries(REACT)) A[k] = { label: R.label };
  A.downed = { label: 'Down (on his back)' };
  return A;
})();
/** The obstacle height for an act: h (or its default) kept within the act's range. */
export function parkourHeight(act, h) {
  const a = PARKOUR_ACTS[act];
  if (!a) return null;
  return Math.max(a.min, Math.min(a.max, Number.isFinite(+h) && h !== null && h !== '' ? +h : a.h));
}

/* ---------- impacts: every act with a contact declares it (sim/impact.js computes the force) ---------- */
/**
 * What each object weighs (kg): the body mass its parts' striking masses are fractions of
 * (sim/impact.js PART_MASS).
 */
export const BODY_MASS = { human: 85, soldier: 85, squad: 85, dragon: 3000, phoenix: 12, jet: 10000, jetFlight: 10000, car: 1300, pilot: 95, boat: 1500, helicopter: 7000, rowBoat: 130 };
/**
 * The contacts of each act, as impact keyframes: { t, part, material, target, targetMaterial, v,
 * mass?, contactTime?, zone?, kind?, label?, fromHeight?, sim?, trigger? }.
 *  t            when, as a fraction of the act (0..1)
 *  part         the body part / contact (a bone where the stage can measure its speed: handR,
 *               footR, ...; else body, feet, shoulder, jaw, tail, hull, door)
 *  material     what strikes (sim/materials.js mechanics(): flesh, scales, steel, ...)
 *  target       'opponent' (the nearest other figure within reach), 'ground', 'wall', 'object'
 *  v            the contact speed (m/s) when the stage cannot measure it from the animation
 *  fromHeight   a landing: v = √(2 g h) from the act's obstacle height (the Obstacle slider)
 *  sim          the simulation's own code makes it (ai/dragon.js impactOf): the stage reads its events
 *  trigger      not at a time but when it happens: 'ground' (the object comes down on the ground),
 *               'doorsShut' (a door swinging shut)
 * The stage (rig/stage.js) plays them with a Force × per act and per object (sim/impact.js
 * ACT_FORCE) and shows the force. Other acts add theirs with declareImpacts().
 */
export const ACT_IMPACTS = {
  human: {
    jump: [{ t: 0.72, part: 'feet', target: 'ground', v: 3, label: 'landing' }],
    vaultSpeed: [{ t: 0.82, part: 'feet', target: 'ground', v: 3.1, label: 'landing' }],
    vaultSide: [{ t: 0.82, part: 'feet', target: 'ground', v: 3.1, label: 'landing' }],
    vaultStep: [{ t: 0.8, part: 'feet', target: 'ground', v: 2.4, label: 'landing' }],
    dropDown: [{ t: 0.62, part: 'feet', target: 'ground', fromHeight: true, label: 'landing' }],
    dropRoll: [{ t: 0.42, part: 'feet', target: 'ground', fromHeight: true, contactTime: 0.35, label: 'landing roll' }],
    rollLeft: [{ t: 0.35, part: 'shoulder', target: 'ground', v: 2.4, contactTime: 0.3, label: 'roll' }],
    rollRight: [{ t: 0.35, part: 'shoulder', target: 'ground', v: 2.4, contactTime: 0.3, label: 'roll' }],
    rollForward: [{ t: 0.35, part: 'shoulder', target: 'ground', v: 2.6, contactTime: 0.3, label: 'roll' }],
    diveProne: [{ t: 0.45, part: 'body', target: 'ground', v: 3.2, contactTime: 0.22, label: 'dive' }],
    die: [{ t: 0.55, part: 'body', target: 'ground', v: 4.4, contactTime: 0.12, kind: 'fall', label: 'body falls' }],
    woundedDown: [{ t: 0.5, part: 'body', target: 'ground', v: 3.8, contactTime: 0.15, kind: 'fall', label: 'falls wounded' }],
    stab: [{ t: 0.42, part: 'weapon', material: 'steel', target: 'opponent', v: 6, mass: 3, zone: 'torso', label: 'knife' }],
    // unarmed combat (operator/rig.js clips of these names: punches, kicks, throws)
    punch: [{ t: 0.45, part: 'handR', target: 'opponent', v: 8, zone: 'head', label: 'punch' }],
    jab: [{ t: 0.4, part: 'handL', target: 'opponent', v: 7, zone: 'head', label: 'jab' }],
    cross: [{ t: 0.45, part: 'handR', target: 'opponent', v: 9, zone: 'head', label: 'cross' }],
    hook: [{ t: 0.5, part: 'handR', target: 'opponent', v: 9, zone: 'head', label: 'hook' }],
    elbow: [{ t: 0.45, part: 'elbow', target: 'opponent', v: 7, zone: 'head', label: 'elbow' }],
    knee: [{ t: 0.5, part: 'knee', target: 'opponent', v: 6, zone: 'torso', label: 'knee' }],
    kick: [{ t: 0.45, part: 'footR', target: 'opponent', v: 11, zone: 'torso', label: 'kick' }],
    frontKick: [{ t: 0.45, part: 'footR', target: 'opponent', v: 10, zone: 'torso', label: 'front kick' }],
    roundhouse: [{ t: 0.5, part: 'shinR', target: 'opponent', v: 12, zone: 'torso', label: 'roundhouse' }],
    judoThrow: [{ t: 0.7, part: 'body', target: 'opponent', v: 5.5, mass: 85, massB: Infinity, targetMaterial: 'soil', kind: 'throw', label: 'thrown down' }],
    hipThrow: [{ t: 0.7, part: 'body', target: 'opponent', v: 5.5, mass: 85, massB: Infinity, targetMaterial: 'soil', kind: 'throw', label: 'thrown down' }],
  },
  dragon: {
    land: [{ part: 'feet', material: 'scales', target: 'ground', sim: true, label: 'landing' }],
    wingHurt: [{ part: 'feet', material: 'scales', target: 'ground', sim: true, label: 'landing' }],
    stamp: [{ part: 'feet', material: 'scales', target: 'ground', sim: true, label: 'stamp' }],
    fall: [{ part: 'body', material: 'scales', target: 'ground', sim: true, label: 'falls' }],
    wingGone: [{ part: 'body', material: 'scales', target: 'ground', sim: true, label: 'crash' }],
    snatch: [{ part: 'body', target: 'ground', sim: true, label: 'thrown, lands' }],
    bite: [{ t: 0.6, part: 'jaw', material: 'bone', target: 'opponent', v: 6, label: 'bite' }],
    run: [{ part: 'feet', material: 'scales', target: 'ground', sim: true, label: 'footfall' }],
  },
  phoenix: {
    land: [{ t: 0.85, part: 'talons', material: 'feathers', target: 'ground', v: 2.5, label: 'landing' }],
  },
  jet: {
    crash: [{ trigger: 'ground', part: 'hull', material: 'aluminium', target: 'ground', targetMaterial: 'soil', radius: 1.5, footprint: 6, size: 8, kind: 'crash', label: 'impact' }],
    critical: [{ trigger: 'ground', part: 'hull', material: 'aluminium', target: 'ground', targetMaterial: 'soil', radius: 1.5, footprint: 6, size: 8, kind: 'crash', label: 'impact' }],
    gearDown: [{ trigger: 'ground', part: 'wheels', material: 'rubber', target: 'ground', targetMaterial: 'concrete', label: 'touchdown' }],
  },
  car: {
    doors: [{ trigger: 'doorsShut', part: 'door', material: 'steel', target: 'object', targetMaterial: 'steel', mass: 30, massB: 1300, size: 1.2, sizeA: 1, label: 'door slams' }],
  },
  // the helicopter (ai/helicopter.js makes these itself, through sim/impact.js: the stage reads its events)
  helicopter: {
    land: [{ part: 'skids', material: 'steel', target: 'ground', sim: true, label: 'touchdown' }],
    crashTail: [{ part: 'hull', material: 'aluminium', target: 'ground', sim: true, label: 'spinning hard landing' }],
    crashMain: [{ part: 'hull', material: 'aluminium', target: 'ground', sim: true, label: 'crash' }],
    crashEngine: [{ part: 'hull', material: 'aluminium', target: 'ground', sim: true, label: 'autorotation landing' }],
    fuelFire: [{ part: 'hull', material: 'aluminium', target: 'ground', sim: true, label: 'emergency landing' }],
  },
  pilot: {
    plf: [{ t: 0.3, part: 'feet', target: 'ground', v: 5, contactTime: 0.3, label: 'parachute landing fall' }],
    splashdown: [{ t: 0.2, part: 'body', target: 'ground', targetMaterial: 'water', v: 5, label: 'splashdown' }],
  },
};
/** The impact keyframes of an act of kind ('squad' plays the soldier's), or []. */
export function impactsOf(kind, act) {
  const k = kind === 'squad' ? 'human' : kind === 'jetFlight' ? 'jet' : normalizeKind(kind);
  return ACT_IMPACTS[k]?.[act] ?? [];
}
/** Declare (replace) the impact keyframes of an act: declareImpacts('human', 'kick', [{ t: 0.45, part: 'footR', target: 'opponent', v: 11 }]). */
export function declareImpacts(kind, act, list) {
  (ACT_IMPACTS[normalizeKind(kind)] ??= {})[act] = list;
  return list;
}
