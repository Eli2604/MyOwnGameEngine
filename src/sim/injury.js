/**
 * Injuries by body part (a man thrown as a ragdoll: sim/bodyRagdoll.js; a man in a crash, belted or
 * not: sim/occupants.js): each blow on a part of him, by how fast that part met what it hit (the
 * closing speed, m/s) and the force of it (the impulse over the contact time, kN), read against
 * published injury thresholds, gives the injuries it does, on the Abbreviated Injury Scale (AIS:
 * 1 minor, 2 moderate, 3 serious, 4 severe, 5 critical, 6 unsurvivable). They are recorded on him
 * (m.injuries: [{ part, region, what, ais, v, kN, at, t }]), worst kept per kind; his state from
 * them (outcome: the Injury Severity Score, ISS: the sum of the squares of the worst AIS of his
 * three worst body regions; any AIS 6 is 75).
 *
 * The thresholds, by part (a rigid flat surface; softer ones count for less: SOFTEN):
 *  - head (the head's speed into it; a head-drop or a car-to-pedestrian head impact): ~3 m/s a
 *    concussion; ~5.5 m/s a skull fracture (HIC ≈ 1000, a 1.5 m fall onto concrete); ~7.5 m/s a
 *    depressed fracture and bleeding on the brain; over ~10 m/s (HIC well over 3000) the brain
 *    injury is not survivable.
 *  - neck: the head stopped while the body goes on onto it (crown first, along the spine): ~4 m/s
 *    a sprain; ~6 m/s a fractured cervical vertebra; ~8 m/s the cord crushed (paralysed); ~11 m/s
 *    the skull torn off the spine (atlanto-occipital dislocation: fatal). Any other way a head
 *    stopped over ~9 m/s wrenches the neck: a fracture.
 *  - chest (the torso's speed into it; pendulum and sled tests, Kroell, Viano): ~4 m/s a bruise;
 *    ~6 m/s ribs broken; ~8 m/s many broken (a flail chest, the lungs bruised); ~11 m/s the aorta
 *    torn (fatal at the scene in most). Over ~10 m/s the thoracic spine breaks too.
 *  - pelvis (force): ~5 kN fractured (side impact tolerance 4..10 kN); ~10 kN unstable, bleeding.
 *  - femur (the thigh's force; FMVSS 208's knee-to-dash limit 10 kN axial, less in bending): ~6 kN.
 *  - tibia (the shin's): ~4 kN. Arms (the humerus, the forearm): ~2.5 kN.
 *  - sliding along the ground fast: grazed skin (AIS 1) at ~3 m/s, deep (AIS 2) at ~7 m/s.
 *
 *   blow(m, part, { v, J, surface, normal, along, at, t }) → the injuries it did (new or worse)
 *   outcome(m) → { iss, maxAis, state: 'unhurt' | 'minor' | 'serious' | 'critical' | 'dead' }
 *   beltInjuries(m, dv, { bags, drive, t }) → the belted's (the belt across the chest and hips, the
 *     whiplash; less with the airbag); dashInjuries(m, dv, { bags, drive, t }) the unbelted's who
 *     stay in (the knees into the dash, the chest into the wheel, the head into the windscreen)
 *   injuryList(m) → ['skull fracture (head, AIS 3)', ...]
 */
export const AIS_NAMES = ['', 'minor', 'moderate', 'serious', 'severe', 'critical', 'unsurvivable'];

/** A softer surface stops a part over a longer distance: the speed it counts as (× this). */
export const SOFTEN = {
  glass: 0.6, // (a laminated windscreen bulges and tears: the head's commonest blow in a crash)
  steel: 0.8, // (a bonnet's sheet over the engine bay)
  airbag: 0.35,
  soil: 0.85, mud: 0.7, sand: 0.75, beachSand: 0.75, quarrySand: 0.75, grass: 0.8, snow: 0.6, water: 0.5, leaves: 0.7,
  wood: 0.9, flesh: 0.7, fabric: 0.5,
};
/** The contact time a blow on each kind of surface takes (s): the force from the impulse. */
const CONTACT = { rigid: 0.015, glass: 0.02, steel: 0.025, soft: 0.04 };
/**
 * The mass a part brings into a blow (kg: its own and what comes on behind it through the joints:
 * a knee into the dash carries the thigh, the hips and much of the trunk). The impulse a blow is
 * counted at is at most this × its speed × 1.5 (a contact solver's impulse also holds what lies on
 * it and pushes apart what it found overlapping: not a blow).
 */
export const PART_MASS = { pelvis: 25, thigh: 20, shin: 8, upperArm: 3.5, foreArm: 2.5, head: 6, torso: 30 };

/** The parts of the ragdoll (human.rig.json ragdoll: physics/ragdoll.js rigRagdoll('human')) and the body region each is. */
export const REGION = {
  head: 'head', torso: 'chest', pelvis: 'pelvis',
  thighL: 'legs', thighR: 'legs', shinL: 'legs', shinR: 'legs',
  upperArmL: 'arms', upperArmR: 'arms', foreArmL: 'arms', foreArmR: 'arms',
  neck: 'neck', skin: 'skin',
};
const SIDE = (part) => (part.endsWith('L') ? 'left ' : part.endsWith('R') ? 'right ' : '');

/** Speed thresholds (m/s, the counted speed) → [what, AIS], highest first. */
const BY_SPEED = {
  head: [[10, 'fatal brain injury', 6], [7.5, 'depressed skull fracture, bleeding on the brain', 5], [5.5, 'skull fracture', 3], [3, 'concussion', 2]],
  neckAxial: [[11, 'atlanto-occipital dislocation', 6], [8, 'spinal cord crushed (paralysed)', 5], [6, 'cervical vertebra fractured', 3], [4, 'neck sprain', 1]],
  neckBend: [[9, 'cervical vertebra fractured (whiplash of the head)', 3]],
  chest: [[11, 'aorta torn', 6], [8, 'flail chest, lungs bruised', 4], [6, 'ribs broken', 3], [4, 'chest bruised', 1]],
  thoracicSpine: [[10, 'thoracic spine fractured', 4]],
  skin: [[7, 'deep abrasions (road rash)', 2], [3, 'grazes', 1]],
};
/** Force thresholds (kN) → [what, AIS]. */
const BY_FORCE = {
  pelvis: [[10, 'pelvis broken (unstable, bleeding)', 5], [5, 'pelvis fractured', 3]],
  thigh: [[6, 'femur broken', 3]],
  shin: [[4, 'tibia broken', 2]],
  upperArm: [[2.5, 'humerus broken', 2]],
  foreArm: [[2.5, 'forearm broken', 2]],
};

const softness = (surface) => SOFTEN[surface] ?? 1;
const contactTime = (surface) => (surface === 'glass' ? CONTACT.glass : surface === 'steel' ? CONTACT.steel : softness(surface) < 0.95 ? CONTACT.soft : CONTACT.rigid);
const pick = (table, x) => table.find(([at]) => x >= at) ?? null;

/** Record an injury on m (the worse kept, once per kind and part); → it if it is new or worse. */
function record(m, inj) {
  const L = (m.injuries ??= []);
  const old = L.find((q) => q.part === inj.part && q.what === inj.what) ?? L.find((q) => q.part === inj.part && q.kind === inj.kind);
  if (old && old.ais >= inj.ais) return null;
  if (old) L.splice(L.indexOf(old), 1);
  L.push(inj);
  return inj;
}

/**
 * A blow on part `part` of m: v the closing speed (m/s), J the impulse (N·s), surface the material
 * it met, along (for the head: how far the blow is along his spine, crown first: 0..1), at the
 * point, t the time. → the injuries it did (new or worse ones).
 */
export function blow(m, part, { v = 0, J = 0, surface = 'stone', along = 0, at = null, t = 0 } = {}) {
  const out = [];
  const k = softness(surface);
  const sv = v * k;
  const base = part.replace(/[LR]$/, '');
  const kN = Math.min(J, (PART_MASS[base] ?? 5) * v * 1.5) / contactTime(surface) / 1000;
  const add = (p, kind, hit) => {
    if (!hit) return;
    const [, what, ais] = hit;
    const r = record(m, { part: p, region: REGION[p] ?? 'body', kind, what: `${SIDE(p)}${what}`, ais, v: +v.toFixed(2), kN: +kN.toFixed(2), surface, at: at?.slice?.() ?? null, t });
    if (r) out.push(r);
  };
  if (part === 'head') {
    add('head', 'head', pick(BY_SPEED.head, sv));
    // the neck: crown first, the body coming on behind; else wrenched by a hard stop
    add('neck', 'neck', pick(BY_SPEED.neckAxial, sv * along) ?? pick(BY_SPEED.neckBend, sv));
  } else if (part === 'torso') {
    add('torso', 'chest', pick(BY_SPEED.chest, sv));
    add('torso', 'spine', pick(BY_SPEED.thoracicSpine, sv));
  } else if (BY_FORCE[base]) {
    add(part, base, pick(BY_FORCE[base], kN));
  }
  return out;
}

/** Sliding fast along the ground: the skin of the part that slides (m/s along it). */
export function graze(m, part, speed, t = 0) {
  const hit = pick(BY_SPEED.skin, speed);
  if (!hit) return [];
  const r = record(m, { part, region: 'skin', kind: 'skin', what: `${SIDE(part)}${hit[1]} (${part.replace(/[LR]$/, '')})`, ais: hit[2], v: +speed.toFixed(2), kN: 0, surface: 'ground', at: null, t });
  return r ? [r] : [];
}

/** His state from his injuries: the ISS and what it means (can he get up, will he live). */
export function outcome(m) {
  const worst = {};
  let maxAis = 0;
  for (const q of m.injuries ?? []) {
    const r = q.region === 'neck' ? 'head' : q.region === 'pelvis' ? 'legs' : q.region; // (the ISS's six regions, near enough)
    worst[r] = Math.max(worst[r] ?? 0, q.ais);
    maxAis = Math.max(maxAis, q.ais);
  }
  const top = Object.values(worst).sort((a, b) => b - a).slice(0, 3);
  const iss = maxAis >= 6 ? 75 : top.reduce((s, a) => s + a * a, 0);
  const state = maxAis >= 6 || iss >= 50 ? 'dead' : maxAis >= 5 || iss >= 25 ? 'critical' : maxAis >= 3 || iss >= 9 ? 'serious' : maxAis > 0 ? 'minor' : 'unhurt';
  return { iss, maxAis, state };
}

/** The health left (0..100) for an ISS (a man at 75 is dead; 25 and over cannot get up). */
export const healthOf = (iss) => Math.max(0, 100 - iss * (iss >= 25 ? 3.4 : 2.6));

/** His injuries as lines of text, the worst first. */
export function injuryList(m) {
  return [...(m.injuries ?? [])].sort((a, b) => b.ais - a.ais).map((q) => `${q.what} (${q.region}, AIS ${q.ais} ${AIS_NAMES[q.ais]})`);
}

/**
 * Belted, in a crash of Δv (m/s): the belt across his chest and his hips holds him (bruised by
 * it, the collarbone or the sternum broken in a hard one), his head whipped forward (the neck);
 * the airbag (bags) takes his head and chest in a frontal one: less, a graze from the bag itself.
 * The belt holds him over ~0.3 m of the car's crush: his chest's load ~ m·Δv²/(2·0.3).
 */
export function beltInjuries(m, dv, { bags = false, t = 0 } = {}) {
  const out = [];
  const g = (dv * dv) / (2 * 0.3) / 9.81; // (his mean deceleration in g)
  const add = (part, region, kind, what, ais) => {
    const r = record(m, { part, region, kind, what, ais, v: +dv.toFixed(2), kN: +((40 * g * 9.81) / 1000).toFixed(2), surface: 'belt', at: null, t });
    if (r) out.push(r);
  };
  if (dv >= 7) add('neck', 'neck', 'neck', 'whiplash (neck sprain)', 1);
  if (dv >= 9) add('torso', 'chest', 'belt', 'seat-belt bruise across the chest and hips', 1);
  if (dv >= (bags ? 14 : 11)) add('torso', 'chest', 'chest', 'sternum fractured by the belt', 2);
  if (dv >= (bags ? 17 : 14)) add('torso', 'chest', 'chest', 'ribs broken by the belt', 3);
  if (dv >= 13 && !bags) add('head', 'head', 'head', 'concussion (head whipped onto the wheel)', 2);
  if (bags && dv >= 6) add('head', 'head', 'skin', 'facial grazes from the airbag', 1);
  return out;
}

/**
 * Unbelted but not thrown out (a crash under the ejection's Δv): the knees into the dash, the chest
 * into the wheel (the driver) or the dash, the head into the windscreen, each at about the crash's
 * Δv (the airbag, if it fires, takes the chest and the head).
 */
export function dashInjuries(m, dv, { bags = false, drive = false, t = 0, head = true } = {}) {
  const out = [];
  // the knees: his legs' share of his mass stopped by the dash over a few centimetres
  for (const s of ['L', 'R']) out.push(...blow(m, 'thigh' + s, { v: dv, J: PART_MASS.thigh * dv, surface: 'steel', t }));
  out.push(...blow(m, 'torso', { v: dv * (drive ? 0.9 : 0.8), J: 0, surface: bags ? 'airbag' : drive ? 'steel' : 'wood', t }));
  if (head) out.push(...blow(m, "head", { v: dv * 0.9, J: 0, surface: bags ? "airbag" : "glass", along: 0.3, t }));
  return out;
}
