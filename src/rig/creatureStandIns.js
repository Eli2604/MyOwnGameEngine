/**
 * The Rig's stand-ins for the creatures the world draws by renderers of their own (FEAT-208, PLAN3 HM): the apes, the
 * monkeys, the giant spider, the shark, the octopus, the ray, the dolphin and the whale. Each one's figure built as its
 * renderer builds it, at the stage's origin, moved on the spot by its act (its own pose by code, a clip saved under its
 * species over it, as in the world), so its bones can be keyed in 🦴 Keys (rig/beastClipPanel.js) and its clips are
 * the world's (rig/beastClips.js: kept under species:<its species>).
 *   CREATURE_STAND_INS: { type → { label, clips: { id → label }, first } }
 *   creatureStandIn(type) → { F, root, tall, pose(anim, t, dt), keyed?() } (rig/standIn.js buildStandIn)
 * The jellyfish and the crabs have no bones (their motion a few numbers in the vertex shader, render/seaLife.js): no
 * stand-in of theirs. No three.js at the top (its table read by the Rig's lists: rig/objects.js, editor/animations.js).
 */

const APE_CLIPS = { stand: 'Stand', walk: 'Walk (knuckles)', run: 'Run', sit: 'Sit', eat: 'Eat', gather: 'Gather', groom: 'Groom', groomed: 'Being groomed', climb: 'Climb', rise: 'Rise (to stand)', beat: 'Chest beat', throw: 'Throw', slap: 'Slap the ground', call: 'Call', alert: 'Alert', carry: 'Carry', dead: 'Dead' };
const MONKEY_CLIPS = { sit: 'Sit', walk: 'Walk', run: 'Run', climb: 'Climb', leap: 'Leap', hang: 'Hang', eat: 'Eat', groom: 'Groom', groomed: 'Being groomed', call: 'Call', alert: 'Alert', dead: 'Dead' };

export const CREATURE_STAND_INS = {
  gorilla: { label: 'Gorilla', clips: APE_CLIPS, first: 'stand' },
  chimpanzee: { label: 'Chimpanzee', clips: APE_CLIPS, first: 'stand' },
  macaque: { label: 'Macaque', clips: MONKEY_CLIPS, first: 'sit' },
  capuchin: { label: 'Capuchin', clips: MONKEY_CLIPS, first: 'sit' },
  langur: { label: 'Langur', clips: MONKEY_CLIPS, first: 'sit' },
  giantSpider: { label: 'Giant spider', clips: { stand: 'Stand', walk: 'Walk', rush: 'Rush (at its prey)', wrap: 'Wrap (spinning)', dead: 'Dead' }, first: 'stand' },
  shark: { label: 'Shark', clips: { swim: 'Swim', dash: 'Dash', dead: 'Dead' }, first: 'swim' },
  octopus: { label: 'Octopus', clips: { rest: 'Rest', crawl: 'Crawl', jet: 'Jet' }, first: 'rest' },
  ray: { label: 'Stingray', clips: { swim: 'Swim', glide: 'Glide', flap: 'Flap (fleeing)' }, first: 'swim' },
  dolphin: { label: 'Dolphin', clips: { swim: 'Swim', cruise: 'Cruise', bow: 'Bow ride', flee: 'Flee' }, first: 'swim' },
  whale: { label: 'Humpback whale', clips: { swim: 'Swim', breathe: 'Breathe', rise: 'Rise', breach: 'Breach', pecslap: 'Pec slap', lobtail: 'Lobtail', sound: 'Sound (dive)', air: 'In the air' }, first: 'swim' },
};
const APES = ['gorilla', 'chimpanzee'], MONKEYS = ['macaque', 'capuchin', 'langur'];
/** The primates' stand-ins (their sculpted coats groomed on them: rig/groomPanel.js openPrimateGroom, WP-APEFUR). */
export const PRIMATE_TYPES = [...APES, ...MONKEYS];
/** How fast a primate's act runs on (its phase a second). */
const PHASE_RATE = { walk: 0.9, run: 1.5, climb: 1.2, carry: 0.9, leap: 0.8 };

/** A primate on the spot: its renderer's own (render/apes.js, render/monkeys.js) with a world of it alone. */
async function primate(type) {
  const ape = APES.includes(type);
  const eye = { x: 0, y: 1.2, z: 3 };
  const THREE = await import('three');
  const holder = new THREE.Group();
  let R, m;
  if (ape) {
    const A = await import('../render/apes.js');
    const N = await import('../render/apeAnatomy.js');
    const role = type === 'gorilla' ? 'silverback' : 'adult';
    await N.apeFiguresReady([N.buildOf(type, role)]);
    R = new A.ApeRenderer(holder);
    m = { p: [0, 0, 0], yaw: 0, pitch: 0, anim: 'stand', phase: 0, speed: 0, size: 1, role, species: type, coat: type, seed: 0.3, look: null, carry: null, dead: false, hidden: false, up: 0 };
  } else {
    const M = await import('../render/monkeys.js');
    const N = await import('../render/monkeyAnatomy.js');
    await N.monkeyFiguresReady([type]);
    R = new M.MonkeyRenderer(holder);
    m = { p: [0, 0, 0], yaw: 0, pitch: 0, anim: 'sit', phase: 0, speed: 0, size: 1, species: type, coat: type, seed: 0.3, look: null, dead: false, hidden: false };
  }
  const world = { [ape ? 'apes' : 'monkeys']: [m] };
  R.update(world, 0, 0, eye);
  const F = R.figs.get(m);
  if (!F) throw new Error(`The ${type} could not be built`);
  // (WP-APEFUR: drawn again as it is now, its groom (m.groom) changed while it is held: rig/groomPanel.js openPrimateGroom)
  let tNow = 0;
  F.regroom = () => R.update(world, tNow, 0, eye);
  // (its keyable proxies, rig/boneRig.js flatRig: as a hierarchy under its root here, so 🦴 Keys can show and drag them)
  for (const { o, p } of F.R.list) (p < 0 ? F.root : F.R.b[F.R.list.find((q) => q.i === p).o.name]).add(o);
  const { flatToLocal, localToFlat } = await import('../render/boneRig.js');
  return {
    F,
    root: holder,
    tall: ape ? (type === 'gorilla' ? 1.5 : 1.2) : 0.6,
    pose(anim, t, dt) {
      m.anim = anim;
      m.dead = anim === 'dead';
      m.carry = anim === 'carry' ? { kind: 'stems' } : null;
      m.speed = anim === 'run' ? 3 : anim === 'walk' || anim === 'carry' ? 1 : 0;
      m.phase = (m.phase + (dt || 0) * (PHASE_RATE[anim] ?? 0.6)) % 1;
      tNow = t;
      R.update(world, t, dt || 0, eye);
      // (its proxies from its bones as solved, or as its saved clip left them: what a bake reads, what keys start from)
      flatToLocal(F.R, F.bones);
    },
    keyed: () => localToFlat(F.R, F.bones),
  };
}

/** A creature's stand-in figure (see above). */
export async function creatureStandIn(type) {
  if (APES.includes(type) || MONKEYS.includes(type)) return primate(type);
  if (type === 'giantSpider') return (await import('../render/giantSpider.js')).spiderStandIn();
  if (type === 'shark' || type === 'octopus' || type === 'ray') {
    const C = await (await import('../render/seaLife.js')).seaStandIn(type);
    return { ...C, pose: (anim, t, dt) => C.pose(anim, t, dt) };
  }
  if (type === 'dolphin' || type === 'whale') {
    const C = await (await import('../render/cetaceans.js')).cetStandIn(type);
    if (!C) throw new Error(`The ${type}'s file could not be read`);
    return C;
  }
  throw new Error(`No stand-in for ${type}`);
}
