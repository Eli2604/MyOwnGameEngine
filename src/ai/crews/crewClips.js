/**
 * The frigate's crew's clips (src/ai/crews/crew.js plays them; render/frigateCrew.js installs them as
 * custom clips, ai/customAnims.js's format, in the group 'Ship', so the Rig's animation editor
 * shows them beside the rest). Plain data, no three.js: the crew's logic reads their lengths and
 * their events in node.
 *
 * Each is played on the figure's free-handed rest pose ('_rest') or on a built-in clip (base), its
 * root keyed (the hips lowered and the body leant: ai/customAnims.js root [phase, x, y, z, rx, ry,
 * rz], figure space: x his left, y up, z forward), its hands and feet keyed onto points of a
 * canonical set-up (the figure at the origin facing +z: the line ahead at his chest, the bar at
 * his chest a pace ahead, the rungs before him, the muzzle at his side) for the editor's preview.
 * Aboard, the crew's logic puts the same hands and feet on the real points each frame (the rope,
 * the bar, the rungs, the staff, the vent: render/frigateCrew.js lays it over the clip as the IK
 * pose), so they hold what they work whatever the ship's roll and the yard's brace.
 *
 * The boarding's (src/ai/commanders/naval.js): over the rails (a foot on her rail, the jump across the gap,
 * landed crouching on his deck) or along a grapnel's line hand over hand; the cutlass (a cut, a
 * thrust, a parry, on guard) and the pistol's one shot; the prisoners kneeling or sitting on the
 * victor's deck, hands behind them, a guard over them with his cutlass.
 *
 * `acts`: the moments (phase u of the clip) the logic does what the clip shows: the gun's drill
 * step (src/vehicles/ship/cannon.js: sponge, loadCartridge, loadWad, loadShot, ram, prime, fire), the pawls
 * knocked out, the stopper knocked off (the anchor let go), a gasket cast off. They are the clip's
 * events (type 'sound' in the editor's table: the click, the thud).
 */
export const CLIP = {
  haul: 'c_shipHaul',
  belay: 'c_shipBelay',
  climb: 'c_shipClimb',
  layOut: 'c_shipLayOut',
  gasket: 'c_shipGasket',
  furlSail: 'c_shipFurlSail',
  push: 'c_shipCapstan',
  shipBar: 'c_shipBar',
  maul: 'c_shipMaul',
  sponge: 'c_shipSponge',
  load: 'c_shipLoad',
  ram: 'c_shipRam',
  prime: 'c_shipPrime',
  handspike: 'c_shipHandspike',
  sight: 'c_shipSight',
  touch: 'c_shipTouch',
  pick: 'c_shipPick',
  coil: 'c_shipCoil',
  swab: 'c_shipSwab',
  rail: 'c_shipRail',
  fiddle: 'c_shipFiddle',
  stand: 'c_shipStand',
  // boarding (src/ai/commanders/naval.js)
  boardVault: 'c_shipBoardVault',
  boardRope: 'c_shipBoardRope',
  cut: 'c_shipCut',
  thrust: 'c_shipThrust',
  parry: 'c_shipParry',
  onGuard: 'c_shipOnGuard',
  pistol: 'c_shipPistol',
  kneel: 'c_shipKneel',
  sitBound: 'c_shipSitBound',
  guard: 'c_shipGuard',
};

/** Root keys: [phase, x, y (hips up), z (forward), rx (pitch forward), ry, rz]. */
const lean = (pairs) => pairs.map(([u, h, p, z = 0]) => [u, 0, h, z, p, 0, 0]);

export const CREW_CLIPS = {
  [CLIP.haul]: {
    label: 'Haul a line: hand over hand, leaning back',
    length: 1.4, loop: true,
    root: lean([[0, -0.08, -0.32, -0.1], [0.5, -0.11, -0.4, -0.14], [1, -0.08, -0.32, -0.1]]),
    ik: {
      handR: [[0, 0.03, 1.12, 0.38, 1], [0.5, 0.03, 1.2, 0.85, 1], [1, 0.03, 1.12, 0.38, 1]],
      handL: [[0, -0.03, 1.2, 0.85, 1], [0.5, -0.03, 1.12, 0.38, 1], [1, -0.03, 1.2, 0.85, 1]],
    },
    acts: [],
  },
  [CLIP.belay]: { label: 'Belay a line round its pin (figure eights)', length: 2.4, loop: false, root: lean([[0, -0.05, 0.25], [1, -0.05, 0.25]]), acts: [{ u: 0.95, act: 'belayed' }] },
  [CLIP.climb]: { label: 'Climb the ratlines: hands and feet on the rungs', length: 1.0, loop: true, root: lean([[0, 0, 0.1], [1, 0, 0.1]]), acts: [] },
  [CLIP.layOut]: { label: 'Lay out on the yard: along the footrope, over the yard', length: 1.2, loop: true, root: lean([[0, -0.05, 0.85], [1, -0.05, 0.85]]), acts: [] },
  [CLIP.gasket]: { label: 'Cast off the gaskets (loosing a sail)', length: 5, loop: false, root: lean([[0, -0.05, 0.9], [0.5, -0.05, 1.05], [1, -0.05, 0.85]]), acts: [{ u: 0.8, act: 'gasketsOff' }] },
  [CLIP.furlSail]: { label: 'Gather the sail up on the yard and pass the gaskets', length: 7, loop: false, root: lean([[0, -0.05, 0.9], [0.3, -0.05, 1.15], [0.6, -0.05, 0.95], [1, -0.05, 0.85]]), acts: [{ u: 0.9, act: 'gasketsPassed' }] },
  [CLIP.push]: { label: 'Heave at the capstan: leaning into the bar, feet driving', length: 1.1, loop: true, base: 'walk', root: lean([[0, -0.1, 0.55], [1, -0.1, 0.55]]), acts: [] },
  [CLIP.shipBar]: { label: 'Ship a capstan bar', length: 3, loop: false, root: lean([[0, 0, 0.1], [0.5, -0.05, 0.3], [1, 0, 0.1]]), acts: [{ u: 0.7, act: 'barShipped' }] },
  [CLIP.maul]: { label: 'A maul swung down (the pawls knocked out, the stopper knocked off)', length: 1.6, loop: false, root: lean([[0, 0, -0.15], [0.5, 0, -0.2], [0.65, -0.12, 0.45], [1, -0.05, 0.2]]), acts: [{ u: 0.62, act: 'strike' }] },
  [CLIP.sponge]: { label: 'Sponge the gun: the wet sponge on its staff in, twisted, out', length: 6, loop: false, root: lean([[0, 0, 0.15], [0.35, -0.08, 0.4], [0.6, -0.08, 0.35], [1, 0, 0.1]]), acts: [{ u: 0.55, act: 'sponge' }] },
  [CLIP.load]: { label: 'Load at the muzzle (a cartridge, a wad, a ball)', length: 3, loop: false, root: lean([[0, 0, 0.1], [0.55, -0.1, 0.45], [1, 0, 0.1]]), acts: [{ u: 0.6, act: 'load' }] },
  [CLIP.ram]: { label: 'Ram it home: two strokes of the rammer', length: 5, loop: false, root: lean([[0, 0, 0.15], [0.3, -0.1, 0.45], [0.5, 0, 0.2], [0.75, -0.1, 0.45], [1, 0, 0.1]]), acts: [{ u: 0.75, act: 'ram' }] },
  [CLIP.prime]: { label: 'Prime: the pricker through the vent, the powder from the horn', length: 4, loop: false, root: lean([[0, -0.05, 0.35], [1, -0.05, 0.35]]), acts: [{ u: 0.8, act: 'prime' }] },
  [CLIP.handspike]: { label: 'Train with the handspike under the carriage', length: 3, loop: false, root: lean([[0, -0.25, 0.6], [0.5, -0.3, 0.7], [1, -0.25, 0.6]]), acts: [] },
  [CLIP.sight]: { label: 'Sight along the gun; the quoin in or out', length: 3, loop: false, root: lean([[0, -0.35, 0.55], [1, -0.35, 0.55]]), acts: [{ u: 0.7, act: 'elevate' }] },
  [CLIP.touch]: { label: 'The linstock\'s match to the vent', length: 1.4, loop: false, root: lean([[0, 0, -0.05], [0.5, -0.05, 0.15], [1, 0, -0.15]]), acts: [{ u: 0.55, act: 'fire' }] },
  [CLIP.pick]: { label: 'Stoop and pick up (a ball from the rack, a cartridge)', length: 1.5, loop: false, root: lean([[0, 0, 0], [0.5, -0.35, 0.8], [1, 0, 0]]), acts: [{ u: 0.5, act: 'take' }] },
  [CLIP.coil]: { label: 'Coil down a line', length: 2.0, loop: true, root: lean([[0, -0.3, 0.6], [0.5, -0.32, 0.65], [1, -0.3, 0.6]]), acts: [] },
  [CLIP.swab]: { label: 'Swab the deck', length: 1.8, loop: true, root: lean([[0, -0.05, 0.35], [0.5, -0.07, 0.4], [1, -0.05, 0.35]]), acts: [] },
  [CLIP.rail]: { label: 'Lean on the rail', length: 4, loop: true, root: lean([[0, -0.03, 0.3], [0.5, -0.03, 0.33], [1, -0.03, 0.3]]), acts: [] },
  [CLIP.fiddle]: { label: 'The fiddler plays the capstan chanty', length: 0.8, loop: true, root: lean([[0, 0, 0.05], [0.5, 0.02, 0.0], [1, 0, 0.05]]), acts: [] },
  [CLIP.stand]: { label: 'Stand by (at his station, ready)', length: 3, loop: true, root: lean([[0, 0, 0.05], [1, 0, 0.05]]), acts: [] },
  // ---- boarding: over the rails, along a line; the cutlass and the pistol; the prisoners
  [CLIP.boardVault]: {
    label: 'Boarders away: a foot on the rail, the jump across, landed crouching',
    length: 1.6, loop: false, base: 'jump',
    // (crouched to spring, the body thrown forward and up over the gap, the knees tucked, down crouching)
    root: [[0, 0, -0.18, 0, 0.35, 0, 0], [0.3, 0, 0.05, 0.1, 0.25, 0, 0], [0.55, 0, 0.1, 0.25, 0.15, 0, 0], [0.85, 0, -0.3, 0.1, 0.45, 0, 0], [1, 0, -0.1, 0, 0.15, 0, 0]],
    ik: {
      // (the left hand on the rail and the shroud, the cutlass held up and out in the right)
      handL: [[0, 0.25, 1.25, 0.45, 1], [0.35, 0.3, 1.55, 0.5, 0.8], [0.7, 0.35, 1.3, 0.4, 0.3], [1, 0.3, 1.0, 0.35, 0]],
      handR: [[0, -0.3, 1.35, 0.25, 0.6], [0.4, -0.35, 1.7, 0.3, 0.8], [1, -0.3, 1.2, 0.35, 0.4]],
      footL: [[0, 0.12, 0.1, 0.1, 1], [0.25, 0.12, 0.55, 0.3, 1], [0.5, 0.12, 0.55, 0.15, 0.6], [0.9, 0.14, 0.1, 0.2, 1]],
      footR: [[0, -0.12, 0.1, -0.15, 1], [0.3, -0.12, 0.45, 0.1, 0.8], [0.6, -0.12, 0.5, 0.05, 0.6], [0.9, -0.16, 0.1, -0.1, 1]],
    },
    acts: [{ u: 0.3, act: 'leap' }, { u: 0.85, act: 'land' }],
  },
  [CLIP.boardRope]: {
    label: 'Along the grapnel’s line: hand over hand, the legs over it',
    length: 1.4, loop: true, base: 'zipHand',
    root: lean([[0, 0, 0.2], [0.5, -0.03, 0.25], [1, 0, 0.2]]),
    acts: [],
  },
  [CLIP.cut]: {
    label: 'Cutlass: a cut (from the shoulder, down and across)',
    length: 0.75, loop: false, base: 'swordCut',
    root: lean([[0, 0, 0.05], [0.45, -0.06, 0.25, 0.12], [1, 0, 0.08]]),
    ik: { handR: [[0, -0.25, 1.75, 0.15, 0.7], [0.4, -0.05, 1.45, 0.65, 0.9], [0.6, 0.15, 1.05, 0.5, 0.8], [1, -0.2, 1.3, 0.35, 0.5]] },
    acts: [{ u: 0.48, act: 'cut' }],
  },
  [CLIP.thrust]: {
    label: 'Cutlass: a thrust (a lunge, the point at his chest)',
    length: 0.65, loop: false, base: 'swordThrust',
    root: lean([[0, 0, 0.05], [0.5, -0.12, 0.3, 0.3], [1, 0, 0.08]]),
    ik: { handR: [[0, -0.2, 1.25, 0.25, 0.6], [0.5, -0.12, 1.32, 0.85, 1], [1, -0.2, 1.25, 0.3, 0.5]] },
    acts: [{ u: 0.5, act: 'thrust' }],
  },
  [CLIP.parry]: {
    label: 'Cutlass: a parry (the blade up across his head, a step back)',
    length: 0.55, loop: false, base: 'swordGuard',
    root: lean([[0, 0, 0.05], [0.35, -0.05, -0.08, -0.15], [1, 0, 0.03]]),
    ik: { handR: [[0, -0.2, 1.3, 0.3, 0.6], [0.35, 0.05, 1.72, 0.32, 1], [0.7, 0.0, 1.65, 0.3, 0.9], [1, -0.2, 1.35, 0.3, 0.5]] },
    acts: [{ u: 0.35, act: 'parry' }],
  },
  [CLIP.onGuard]: {
    label: 'Cutlass: on guard (the blade forward, light on his feet)',
    length: 1.6, loop: true, base: 'swordGuard',
    root: lean([[0, -0.08, 0.12], [0.5, -0.1, 0.15], [1, -0.08, 0.12]]),
    ik: { handR: [[0, -0.18, 1.3, 0.42, 0.6], [0.5, -0.15, 1.34, 0.45, 0.6], [1, -0.18, 1.3, 0.42, 0.6]] },
    acts: [],
  },
  [CLIP.pistol]: {
    label: 'A pistol shot: drawn, levelled at arm’s length, fired',
    length: 0.9, loop: false,
    root: lean([[0, 0, 0.03], [0.4, -0.02, -0.03], [0.55, -0.02, -0.1, -0.04], [1, 0, 0.02]]),
    ik: {
      handR: [[0, -0.2, 1.0, 0.15, 0.5], [0.35, -0.12, 1.42, 0.68, 1], [0.5, -0.12, 1.45, 0.66, 1], [0.6, -0.12, 1.55, 0.6, 1], [1, -0.2, 1.1, 0.2, 0.5]],
      handL: [[0, 0.18, 0.98, 0.05, 0.5], [1, 0.18, 0.98, 0.05, 0.5]],
    },
    acts: [{ u: 0.5, act: 'pistolShot' }],
  },
  [CLIP.kneel]: {
    label: 'A prisoner: on his knees, his hands behind him',
    length: 4, loop: true,
    root: lean([[0, -0.5, 0.1, -0.05], [0.5, -0.51, 0.14, -0.05], [1, -0.5, 0.1, -0.05]]),
    ik: {
      handL: [[0, 0.07, 0.62, -0.22, 1], [1, 0.07, 0.62, -0.22, 1]],
      handR: [[0, -0.07, 0.62, -0.22, 1], [1, -0.07, 0.62, -0.22, 1]],
      footL: [[0, 0.13, 0.04, -0.5, 1], [1, 0.13, 0.04, -0.5, 1]],
      footR: [[0, -0.13, 0.04, -0.5, 1], [1, -0.13, 0.04, -0.5, 1]],
    },
    acts: [],
  },
  [CLIP.sitBound]: {
    label: 'A prisoner: sitting on the deck, knees up, hands behind him',
    length: 6, loop: true, base: 'sitGround',
    ik: {
      handL: [[0, 0.14, 0.32, -0.32, 0.9], [1, 0.14, 0.32, -0.32, 0.9]],
      handR: [[0, -0.14, 0.32, -0.32, 0.9], [1, -0.14, 0.32, -0.32, 0.9]],
    },
    acts: [],
  },
  [CLIP.guard]: {
    label: 'Guarding the prisoners: the cutlass drawn, watching them',
    length: 4, loop: true, base: 'swordGuard',
    root: lean([[0, 0, 0.02], [0.5, 0, 0.04], [1, 0, 0.02]]),
    ik: { handR: [[0, -0.22, 1.05, 0.25, 0.5], [1, -0.22, 1.05, 0.25, 0.5]] },
    acts: [],
  },
};

/**
 * What the acts drive (PLAN3 GO, FEAT-192: ai/machineOps.js bindings on her machine, src/vehicles/ship/machine.js):
 * the gun's drill step by step (the clip its man plays, the act at which it is done, the control it
 * works), the capstan's (the maul's strike knocks the pawls out; a bar shipped). Data: a crane's axes,
 * a turret's traverse are bound the same way (a pivot set or moved by an act).
 */
export const GUN_DRILL_ACTS = {
  sponge: { role: 'sponger', clip: CLIP.sponge, act: 'sponge', control: 'sponge' },
  cartridge: { role: 'loader', clip: CLIP.load, act: 'load', control: 'loadCartridge' },
  wad: { role: 'loader', clip: CLIP.load, act: 'load', control: 'loadWad' },
  shot: { role: 'loader', clip: CLIP.load, act: 'load', control: 'loadShot' },
  ram: { role: 'sponger', clip: CLIP.ram, act: 'ram', control: 'ram' },
  prime: { role: 'captain', clip: CLIP.prime, act: 'prime', control: 'prime' },
  aim: { role: 'captain', clip: CLIP.sight, act: 'elevate', control: 'elevate' },
  fire: { role: 'captain', clip: CLIP.touch, act: 'fire', control: 'fire' },
};
export const CAPSTAN_ACTS = {
  pawls: { clip: CLIP.maul, act: 'strike', pivot: 'capstan.pawls', set: false },
  bar: { clip: CLIP.shipBar, act: 'barShipped', pivot: 'capstan.bars', set: true },
};

/** A clip's acts that its phase passed going from u0 to u1 (u1 >= u0, both of this play). */
export function actsBetween(id, u0, u1) {
  const C = CREW_CLIPS[id];
  if (!C?.acts?.length) return [];
  return C.acts.filter((a) => a.u > u0 && a.u <= u1);
}

/**
 * The clips in the custom format (ai/customAnims.js normalizeClip's input): what
 * render/frigateCrew.js installs. Their acts are their events (sounds: the editor shows them).
 */
export function customClipDefs() {
  return Object.entries(CREW_CLIPS).map(([id, C]) => ({
    id,
    name: id.slice(2),
    label: C.label,
    group: 'Ship',
    base: C.base ?? '_rest',
    length: C.length,
    loop: C.loop,
    blendIn: 0.2,
    blendOut: 0.2,
    root: C.root ?? [],
    ik: Object.fromEntries(Object.entries(C.ik ?? {}).map(([k, keys]) => [k, { keys }])),
    events: (C.acts ?? []).map((a) => ({ u: a.u, type: 'sound', sound: a.act })),
    needs: { hands: 'any', kinds: ['human'] },
  }));
}
