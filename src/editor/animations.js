import { LABELS } from '../operator/rig.js';
import { NODES, ACT_NODE } from '../ai/skills.js';
import { CUSTOM, HANDS, kitAllows } from '../ai/customReg.js';
import { SPECIES } from '../files/creatures.js';
import { VEHICLE_ACTS } from '../rig/objects.js';
import { RIG_CLIPS } from '../objects/rigFit.js';
import { CREATURE_STAND_INS } from '../rig/creatureStandIns.js';
import { rigOf } from '../rig/rigFiles.js';
import { keyedAnimations } from '../rig/jointPieces.js';

/** A rig item's keyed animations (its rig file's: rig/jointPieces.js), [] when none or no such rig. */
function rigItemKeyed(R) {
  try {
    return R?.file ? keyedAnimations(rigOf(R.file, R.id)) : [];
  } catch {
    return [];
  }
}

/**
 * The animations, organised as the skill tree is (PLAN3 V): in groups (moving, weapons, close
 * combat, blades and bows, gear and acts, signals, ropes, water, vehicles, casualties; a dog's
 * own), each clip a card. Which an agent can do follows from what it is: its kind (a dog has its
 * own), its skills (a clip a skill node lists needs that skill: ai/skills.js acts) and its gear
 * (firearm clips need a firearm, the bow's draw a bow, the spear's thrust a spear, the flame gun's
 * a flame gun, the pistol's draw a pistol, the drone's a drone). animationGroups(agent) →
 * [{ group, clips: [{ id, label, allowed, why }] }].
 */
export const DOG_CLIPS = { stand: 'Stand', walk: 'Walk', trot: 'Trot', gallop: 'Gallop', sit: 'Sit', lie: 'Lie down', sniff: 'Sniff (nose to the ground)', bark: 'Bark', bite: 'Bite and hold' };
const G = [
  ['Moving', /^(idle|walk|run|stairs|slide$|crouch$|crawl|jump|vault|climbJump|mantle|drop(Down|Roll)|slideCover|roll(Left|Right|Forward)|diveProne|sidestep|sitChair|deskSit|getUp|gearUp)/],
  ['Weapons', /^(aim|shoot|crouchAim|crouchShoot|proneAim|proneShoot|kneel|reload|coverFire|aimWalk|drawSecondary|holsterRifle|drawRifle|holsterSecondary|drawPistol|holsterPistol|flame|throwGrenade|throwFlash|throwShuriken|blowTake|blowShot|peek|lean|slice|fireCarry)/],
  ['Close combat', /^(guard|fistsUp|jab|cross|hook$|uppercut|frontKick|roundKick|lowKick|hipThrow|shoulderThrow|footSweep|clinch|block|slip|hitHead|hitBody|knockDown|downed|wristLock|forearmStrike|kickDisarm|holsterStrip|pistolHold|pushKick|stomp|kickAway|tackle|doubleLeg|pin|turnOver|sprawl|hipBlock|catchKick|wristEscape|escape|disarmed|pushed)/],
  // (PLAN3 FB: ai/martialArts.js; the wall moves: ai/wallMoves.js)
  ['Martial arts', /^(tornadoKick|kick540|butterflyKick|hook360|ginga|au$|esquiva|martelo|armada|meiaLua|rasteira|horseStance|palmStrike|chainPunch|sideKick|crescentKick|dragonSweep|tanSao)/],
  ['Wall moves', /^(wallRun|wallFlip|ticTac|catLeap)/],
  ['Blades and bows', /^(drawKnife|sheathKnife|knifeReady|stab|sword|spearThrust|bowTake|bowDraw|bowStow|xbowSpan)/],
  ['Gear and acts', /^(dropWeapon|pickupOne|rollPickup|dropPack|packOn|placeCharge|detonate|laserCut|haulRope|drawTorch|stowTorch|setTripwire|deployDrone|droneControl|droneScout|boundIdle|boundWalk)/],
  ['Signals and radio', /^(signal|radio)/],
  ['Ropes', /^(rappel|fastRope|anchorRope|throwRope|zip|ropeFall)/],
  ['Water', /^(swim|treadWater|drown|finKick|duckDive|surfacing)/],
  ['Vehicles', /^(car|boat|sitAim|sitShoot|bike)/],
  ['Casualties', /^(hit$|die$|woundedDown|dragCasualty|dragged|firstAid|carried|liftCasualty|lifted|putDownCasualty|setDown)/],
  // (FEAT-467: the stretcher's carry and the hurt on it, the fire hose)
  ['Rescue', /^(stretcher|liftedOnto|onStretcher|coupleHose|hose(Advance|Nozzle|Backup))/],
];
/** The groups' names (a custom clip's group is one of these, or a new one). */
export const GROUP_NAMES = [...G.map(([g]) => g), 'Other'];
/**
 * An animal's clips by its body (library/models/animal.json SPECIES kind; sim/animals.js and render/animals.js
 * do them in the world): the gaits it has, how it rests, its own acts. A hunter's (a big cat set
 * to hunt) stalk, pounce and bite; a viper's strike; a buzzard's soaring.
 */
export const ANIMAL_CLIPS = {
  feline: { stand: 'Stand', walk: 'Walk', trot: 'Trot', run: 'Run (bounds)', sit: 'Sit', lie: 'Lie down', groom: 'Groom (a paw to its face)', jumpUp: 'Jump up (onto a wall, a crate)', stalk: 'Stalk (low and slow)', pounce: 'Pounce', bite: 'Bite and hold' },
  squirrel: { stand: 'Stand', walk: 'Walk', bound: 'Bound', eat: 'Eat (sitting up)', climbTree: 'Up the trunk' },
  rabbit: { stand: 'Stand', hop: 'Hop', run: 'Run (zigzag)', graze: 'Graze', sitUp: 'Sit up (ears up)', thump: 'Thump', freeze: 'Freeze' },
  mouse: { stand: 'Stand', walk: 'Walk', scurry: 'Scurry', run: 'Run', sniff: 'Sniff', wash: 'Wash its face', hide: 'Into the nest' },
  snake: { coil: 'Lie coiled', bask: 'Bask (stretched out)', slither: 'Slither', rise: 'Rise', strike: 'Strike' },
  // (the hoofed beasts and a rigged object fitted to one, a camel: render/beasts.js poseBeast; the fox's own body)
  ungulate: { stand: 'Stand', walk: 'Walk', trot: 'Trot', canter: 'Canter', run: 'Gallop', graze: 'Graze', alert: 'Alert (head up)', lie: 'Lie down', jump: 'Jump', rear: 'Rear', dead: 'Down (dead)' },
  fox: { stand: 'Stand', walk: 'Walk', trot: 'Trot', run: 'Run', alert: 'Alert', lie: 'Lie down', jump: 'Jump' },
  bird: { stand: 'Stand', walk: 'Walk', hop: 'Hop', peck: 'Peck', preen: 'Preen', takeOff: 'Take off', fly: 'Fly (flapping)', glide: 'Glide', soar: 'Soar (circling on a thermal)', land: 'Land', perch: 'Perch', wingbeat: 'Wingbeat (its wings, by their phase)' },
};
/** A vehicle's (rig/objects.js VEHICLE_ACTS: the car's; a tank's, a motorbike's own). */
export const VEHICLE_CLIPS = {
  car: VEHICLE_ACTS.car,
  suv: VEHICLE_ACTS.car,
  tank: { idle: 'Idle', drive: 'Drive', steer: 'Pivot turn', turret: 'Turret round', fire: 'Fire the gun', burning: 'Burning' },
  motorcycle: { idle: 'Idle', ride: 'Ride', lean: 'Lean into a turn', wheelie: 'Wheelie', fall: 'Lay it down' },
};
/** Can this animal do clip id? (a house cat does not hunt; only a viper strikes; a buzzard soars; a crow hops) */
function animalAllowed(id, a = {}) {
  const sp = SPECIES[a.species] ?? SPECIES.cat;
  if ((id === 'stalk' || id === 'pounce' || id === 'bite') && !sp.bite) return { allowed: false, why: 'a hunter’s (tiger, leopard, lion)' };
  if ((id === 'stalk' || id === 'pounce' || id === 'bite') && !a.hunts) return { allowed: false, why: 'set it to hunt' };
  if ((id === 'rise' || id === 'strike') && !sp.strikeAt) return { allowed: false, why: 'a viper’s' };
  if (id === 'soar' && !sp.soars) return { allowed: false, why: 'a buzzard’s' };
  if (id === 'hop' && sp.kind === 'bird' && !sp.hops) return { allowed: false, why: 'a crow’s' };
  if (id === 'jumpUp' && !(sp.jump > 1)) return { allowed: false, why: 'too heavy to jump up' };
  return { allowed: true, why: '' };
}
/** Which skill nodes list each clip (as their acts). */
const NEEDS = {};
for (const [id, N] of Object.entries(NODES)) for (const a of N.acts ?? []) (NEEDS[a] ??= []).push(id);
const FIREARMS = new Set(['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'pistol']);
const SWORDS = new Set(['longsword', 'katana']);
// (the sword's clips are the kendo skills' acts by other names)
for (const [clip, act] of [['swordGuard', 'swordGuard'], ['swordCut', 'cut'], ['swordThrust', 'thrust']]) if (NEEDS[act] && clip !== act) NEEDS[clip] = NEEDS[act];
const FIREARM_CLIP = /^(aim|shoot|crouchAim|crouchShoot|proneAim|proneShoot|kneelAim|kneelShoot|reload|coverFire|aimWalk|peekOverAim|sitAim|sitShoot|bikeAim|bikeShoot)/;

/** Can an agent ({ kind, skills: [node ids] | null (all), kit: { primary, sidearm, drone } }) do clip id? { allowed, why }. */
export function clipAllowed(id, agent = {}) {
  // a clip added to a node of his tree he has (the skill tree overlay's + Add animation: ai/agents.js nodeClips)
  for (const [n, L] of Object.entries(agent.nodeClips ?? {}))
    if (L.includes(id) && NODES[n] && (!Array.isArray(agent.skills) || agent.skills.includes(n))) {
      const r = clipAllowedOwn(id, { ...agent, skills: null });
      return r.allowed ? { allowed: true, why: 'added to ' + NODES[n].label } : r;
    }
  return clipAllowedOwn(id, agent);
}
function clipAllowedOwn(id, agent = {}) {
  const kit = agent.kit ?? {};
  const prim = kit.primary ?? 'rifle';
  // a custom clip (ai/customAnims.js): the kinds that play it, what it needs in his hands, its node in the tree
  const cus = CUSTOM[id];
  if (cus) {
    const kind = agent.kind ?? 'human';
    if (!cus.needs.kinds.includes(kind)) return { allowed: false, why: `not for a ${kind}` };
    if (kind === 'human' && !kitAllows(cus.needs.hands, prim)) return { allowed: false, why: `needs ${HANDS[cus.needs.hands].toLowerCase()}` };
    const node = ACT_NODE[id];
    if (node && Array.isArray(agent.skills) && !agent.skills.includes(node)) return { allowed: false, why: `needs ${NODES[node].label}` };
    return { allowed: true, why: node ? `from ${NODES[node].label}` : 'custom' };
  }
  if (FIREARM_CLIP.test(id) && !FIREARMS.has(prim)) return { allowed: false, why: 'needs a firearm' };
  if ((id === 'bowDraw' || id === 'bowTake' || id === 'bowStow') && prim !== 'bow') return { allowed: false, why: 'needs a bow' };
  if (/^xbowSpan/.test(id) && prim !== 'crossbow') return { allowed: false, why: 'needs a crossbow' };
  if (/^sword/.test(id) && !SWORDS.has(prim)) return { allowed: false, why: 'needs a sword' };
  if (id === 'spearThrust' && prim !== 'spear') return { allowed: false, why: 'needs a spear' };
  if (id === 'flame' && prim !== 'flamer') return { allowed: false, why: 'needs the flame gun' };
  if (/Pistol$/.test(id) && kit.sidearm !== 'pistol' && prim !== 'pistol') return { allowed: false, why: 'needs a pistol' };
  if (/^drone|deployDrone/.test(id) && !kit.drone) return { allowed: false, why: 'needs a drone' };
  const needs = NEEDS[id];
  if (needs && Array.isArray(agent.skills) && !needs.some((n) => agent.skills.includes(n))) return { allowed: false, why: `needs ${needs.map((n) => NODES[n].label).join(' or ')}` };
  return { allowed: true, why: needs ? `from ${needs.map((n) => NODES[n].label).join(', ')}` : '' };
}

/** The custom clips (ai/customAnims.js) a kind of agent plays, as cards. */
const customFor = (agent) => Object.values(CUSTOM).filter((c) => c.needs.kinds.includes(agent.kind ?? 'human')).map((c) => ({ id: c.id, label: c.label, group: c.group, ...clipAllowed(c.id, agent) }));

export function animationGroups(agent = {}) {
  if (agent.kind && agent.kind !== 'human') {
    const own = animationGroupsOwn(agent), mine = customFor(agent);
    if (mine.length) own.push({ group: 'Custom', clips: mine.map(({ group, ...c }) => c) });
    return own;
  }
  return animationGroupsOwn(agent);
}
function animationGroupsOwn(agent = {}) {
  if (agent.kind === 'dog') return [{ group: 'The dog', clips: Object.entries(DOG_CLIPS).map(([id, label]) => ({ id, label, allowed: true, why: '' })) }];
  if (agent.kind === 'animal') {
    const a = agent.animal ?? {};
    const sp = SPECIES[a.species] ?? SPECIES.cat;
    return [{ group: sp.label, clips: Object.entries(ANIMAL_CLIPS[sp.kind] ?? ANIMAL_CLIPS.feline).map(([id, label]) => ({ id, label, ...animalAllowed(id, a) })) }];
  }
  // (a rigged object of 📦 Objects, no animal: its kind of rig's moves by code, objects/rigFit.js RIG_CLIPS)
  if (agent.kind === 'rigged') {
    const k = agent.rigged?.kind;
    // (FEAT-175: one rigged by its own skeleton plays its rig file's clips)
    return [{ group: k === 'octopus' ? 'The octopus' : k === 'skeleton' ? 'Its skeleton’s clips' : k === 'mapped' ? 'Its motion map (in the wind)' : 'Its moving parts', clips: Object.entries(agent.rigged?.clips ?? RIG_CLIPS[k] ?? {}).map(([id, c]) => ({ id, label: c.label, allowed: true, why: '' })) }];
  }
  // (a creature drawn by a renderer of its own: its acts, rig/creatureStandIns.js)
  if (agent.kind === 'creature') {
    const C = CREATURE_STAND_INS[agent.creature?.type];
    return [{ group: C?.label ?? 'The creature', clips: Object.entries(C?.clips ?? {}).map(([id, label]) => ({ id, label, allowed: true, why: '' })) }];
  }
  // (a rig of a rig file with no figure of its own, WP-F: it stands; its animations are its workbench's, rig/rigItems.js)
  if (agent.kind === 'rigItem') {
    // (its rig's keyed animations, played on its object's pieces: rig/jointPieces.js, FEAT-243)
    const keyed = rigItemKeyed(agent.rigItem);
    return [{ group: 'Its rig', clips: [{ id: 'stand', label: keyed.length ? 'At rest' : 'Stands (its animations: the workbench’s Animations)', allowed: true, why: '' }, ...keyed.map((a) => ({ id: a.id, label: a.name, allowed: true, why: '' }))] }];
  }
  if (agent.kind === 'vehicle') {
    const t = agent.vehicle?.type ?? 'car';
    return [{ group: 'The vehicle', clips: Object.entries(VEHICLE_CLIPS[t] ?? VEHICLE_CLIPS.car).map(([id, label]) => ({ id, label, allowed: true, why: '' })) }];
  }
  const out = G.map(([group]) => ({ group, clips: [] }));
  const other = { group: 'Other', clips: [] };
  for (const [id, label] of Object.entries(LABELS)) {
    if (/_d$/.test(id)) continue; // (the partner's half of a throw)
    // (a custom clip: in its own group, one of these or a new one after them)
    const cus = CUSTOM[id];
    if (cus) {
      if (!cus.needs.kinds.includes('human')) continue;
      let g = out.find((x) => x.group === cus.group);
      if (!g) out.push((g = { group: cus.group, clips: [] }));
      g.clips.push({ id, label, ...clipAllowed(id, agent) });
      continue;
    }
    const k = G.findIndex(([, re]) => re.test(id));
    (k >= 0 ? out[k] : other).clips.push({ id, label, ...clipAllowed(id, agent) });
  }
  if (other.clips.length) out.push(other);
  return out.filter((g) => g.clips.length);
}

/**
 * The animations overlay's body: the groups of cards (as animationGroups gives them); a click plays
 * it (play(id)). One not for this agent (its kind, skills or gear; o.check(id) → { allowed, why }
 * adds the figure's own reasons: the weapon in his hands) is disabled, the reason on it. With
 * o.edit(id), each one he can play has ✏️ Edit on it: the animation editor (editor/animEditor.js);
 * o.edited(id) → true marks the ones he plays adjusted.
 * agent may be a function (read again on each draw). Returns { refresh(), groups() }.
 */
export function mountAnimations(el, agent, play, o = {}) {
  let on = null;
  const get = () => (typeof agent === 'function' ? agent() : agent);
  const groups = () =>
    animationGroups(get()).map((g) => ({
      ...g,
      clips: g.clips.map((c) => {
        const x = c.allowed && o.check ? o.check(c.id) : null;
        return x && !x.allowed ? { ...c, allowed: false, why: x.why } : c;
      }),
    }));
  const draw = () => {
    el.replaceChildren();
    // (+ New animation: a clip of his own, ai/customAnims.js)
    if (o.newClip) {
      const nb = document.createElement('button');
      nb.type = 'button';
      nb.className = 'ov-card ov-new';
      nb.dataset.id = 'newClip';
      nb.textContent = '+ New animation';
      nb.title = 'A clip of his own: blank, a duplicate or a recording; keyed, with events, placed in the skill tree';
      nb.addEventListener('click', () => o.newClip());
      el.append(nb);
    }
    for (const g of groups()) {
      const h = document.createElement('div');
      h.className = 'ov-group';
      h.textContent = `${g.group} (${g.clips.filter((c) => c.allowed).length} of ${g.clips.length})`;
      const grid = document.createElement('div');
      grid.className = 'ov-grid';
      grid.dataset.group = g.group;
      for (const c of g.clips) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ov-card' + (c.id === on ? ' on' : '') + (c.allowed ? '' : ' off');
        b.dataset.clip = c.id;
        b.disabled = !c.allowed;
        b.title = c.allowed ? `Play it on the figure${c.why ? ` (${c.why})` : ''}` : `Not for this one: ${c.why}`;
        b.append(c.label);
        const sm = document.createElement('small');
        sm.textContent = c.allowed ? c.why || c.id : `✕ ${c.why}`;
        b.append(sm);
        if (o.edit && c.allowed) {
          const ed = document.createElement('span');
          ed.className = 'ov-edit' + (o.edited?.(c.id) ? ' adj' : '');
          ed.dataset.edit = c.id;
          ed.setAttribute('role', 'button');
          ed.title = `Edit how he plays it: timing, keyed bones, IK${o.edited?.(c.id) ? ' (adjusted)' : ''}`;
          ed.textContent = o.edited?.(c.id) ? '✏️ Edit •' : '✏️ Edit';
          ed.addEventListener('click', (ev) => {
            ev.stopPropagation?.();
            o.edit(c.id);
          });
          b.append(ed);
        }
        b.addEventListener('click', () => {
          if (!c.allowed) return;
          on = c.id;
          play(c.id);
          draw();
        });
        grid.append(b);
      }
      el.append(h, grid);
    }
  };
  draw();
  return { refresh: draw, groups };
}
