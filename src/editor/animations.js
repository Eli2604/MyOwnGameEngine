import { LABELS } from '../operator/rig.js';
import { NODES } from '../ai/skills.js';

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
  ['Weapons', /^(aim|shoot|crouchAim|crouchShoot|proneAim|proneShoot|kneel|reload|coverFire|aimWalk|drawSecondary|holsterRifle|drawRifle|holsterSecondary|drawPistol|holsterPistol|flame|throwGrenade|throwFlash|peek|lean|slice|fireCarry)/],
  ['Close combat', /^(guard|fistsUp|jab|cross|hook|uppercut|frontKick|roundKick|lowKick|hipThrow|shoulderThrow|footSweep|clinch|block|slip|hitHead|hitBody|knockDown|downed)/],
  ['Blades and bows', /^(drawKnife|sheathKnife|knifeReady|stab|spearThrust|bowDraw)/],
  ['Gear and acts', /^(dropWeapon|pickupOne|rollPickup|dropPack|packOn|placeCharge|detonate|laserCut|haulRope|drawTorch|stowTorch|setTripwire|deployDrone|droneControl|droneScout|boundIdle|boundWalk)/],
  ['Signals and radio', /^(signal|radio)/],
  ['Ropes', /^(rappel|fastRope|anchorRope|throwRope|zip|ropeFall)/],
  ['Water', /^(swim|treadWater|drown|finKick|duckDive|surfacing)/],
  ['Vehicles', /^(car|boat|sitAim|sitShoot|bike)/],
  ['Casualties', /^(hit$|die$|woundedDown|dragCasualty|dragged|firstAid|carried|liftCasualty|lifted|putDownCasualty|setDown)/],
];
/** Which skill nodes list each clip (as their acts). */
const NEEDS = {};
for (const [id, N] of Object.entries(NODES)) for (const a of N.acts ?? []) (NEEDS[a] ??= []).push(id);
const FIREARMS = new Set(['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'pistol']);
const FIREARM_CLIP = /^(aim|shoot|crouchAim|crouchShoot|proneAim|proneShoot|kneelAim|kneelShoot|reload|coverFire|aimWalk|peekOverAim|sitAim|sitShoot|bikeAim|bikeShoot)/;

/** Can an agent ({ kind, skills: [node ids] | null (all), kit: { primary, sidearm, drone } }) do clip id? { allowed, why }. */
export function clipAllowed(id, agent = {}) {
  const kit = agent.kit ?? {};
  const prim = kit.primary ?? 'rifle';
  if (FIREARM_CLIP.test(id) && !FIREARMS.has(prim)) return { allowed: false, why: 'needs a firearm' };
  if (id === 'bowDraw' && prim !== 'bow') return { allowed: false, why: 'needs a bow' };
  if (id === 'spearThrust' && prim !== 'spear') return { allowed: false, why: 'needs a spear' };
  if (id === 'flame' && prim !== 'flamer') return { allowed: false, why: 'needs the flame gun' };
  if (/Pistol$/.test(id) && kit.sidearm !== 'pistol' && prim !== 'pistol') return { allowed: false, why: 'needs a pistol' };
  if (/^drone|deployDrone/.test(id) && !kit.drone) return { allowed: false, why: 'needs a drone' };
  const needs = NEEDS[id];
  if (needs && Array.isArray(agent.skills) && !needs.some((n) => agent.skills.includes(n))) return { allowed: false, why: `needs ${needs.map((n) => NODES[n].label).join(' or ')}` };
  return { allowed: true, why: needs ? `from ${needs.map((n) => NODES[n].label).join(', ')}` : '' };
}

export function animationGroups(agent = {}) {
  if (agent.kind === 'dog') return [{ group: 'The dog', clips: Object.entries(DOG_CLIPS).map(([id, label]) => ({ id, label, allowed: true, why: '' })) }];
  const out = G.map(([group]) => ({ group, clips: [] }));
  const other = { group: 'Other', clips: [] };
  for (const [id, label] of Object.entries(LABELS)) {
    if (/_d$/.test(id)) continue; // (the partner's half of a throw)
    const k = G.findIndex(([, re]) => re.test(id));
    (k >= 0 ? out[k] : other).clips.push({ id, label, ...clipAllowed(id, agent) });
  }
  if (other.clips.length) out.push(other);
  return out.filter((g) => g.clips.length);
}

/** The animations overlay's body: the groups of cards; a click plays it (play(id)). */
export function mountAnimations(el, agent, play) {
  let on = null;
  const draw = () => {
    el.replaceChildren();
    for (const g of animationGroups(agent)) {
      const h = document.createElement('div');
      h.className = 'ov-group';
      h.textContent = `${g.group} (${g.clips.filter((c) => c.allowed).length} of ${g.clips.length})`;
      const grid = document.createElement('div');
      grid.className = 'ov-grid';
      for (const c of g.clips) {
        const b = document.createElement('button');
        b.className = 'ov-card' + (c.id === on ? ' on' : '') + (c.allowed ? '' : ' off');
        b.title = c.allowed ? `Play it on the figure${c.why ? ` (${c.why})` : ''}` : `Not for this one: ${c.why}`;
        b.innerHTML = '';
        b.append(c.label);
        const sm = document.createElement('small');
        sm.textContent = c.allowed ? c.why || c.id : c.why;
        b.append(sm);
        b.addEventListener('click', () => {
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
}
