/**
 * A fire team's men as a squad placement's parameters make them (FEAT-200, WP-MODELFILES4B: were models/squad.js's; the
 * squad's placement is a model file, public/library/models/squad.json, whose hooks make each man's record from these):
 * the roles (ai/loadout.js: the default composition for the size, each changed per man in p.men), the AI's slots, each
 * man's experience, rank, kit, archetype, looks, body, voice, load and speeds. The editor's Men list
 * (editor/settingsPanel.js) and the rig's Loadout panel show them.
 *
 *   squadMen(p)            [{ role, code, skill, kit, fitness, archetype, skills, … x, z, mass, mob, summary }]
 *   SQUAD_WEAPON_PARAMS    the per-role weapon parameters (wpn_<role>: 'role' or a primary), the squad's model file's
 *                          parameter set 'squadWeapons' (models/recordModel.js PARAM_SETS)
 *
 * Pure: no three.js, no DOM.
 */
import { ROLES, ROLE_KEYS, PRIMARY, ARMOUR, PACK, defaultComposition, codesFor, fullKit, kitMass, mobility, loadSummary } from './loadout.js';
import { LEVELS, RANKS, defaultRank } from './experience.js';
import { ARCHETYPES, archetypeKit, SCULPTS, sculptKeyOf, sculptedLooks, sculptBody } from './archetypes.js';
import { presetTree, levelFromTree, closeTree } from './skills.js';
import { normalizeBody, ownBody, withHands } from '../sim/body.js';
import { normalizeProps } from '../objects/carryProps.js';
import { normalizeVoice } from '../audio/voice.js';

/** Per-role weapon params: wpn_<role>, 'role' (the role's own: ai/loadout.js ROLES) or a primary (the editor's folder 'Weapons per role'). */
export const SQUAD_WEAPON_PARAMS = Object.fromEntries(ROLE_KEYS.filter((r) => r !== 'flame').map((r) => [`wpn_${r}`, { value: 'role', options: ['role', ...Object.keys(PRIMARY).filter((k) => k !== 'flamer')], label: `${ROLES[r].label}: primary (role: ${PRIMARY[fullKit(r).primary].label})`, group: 'Weapons per role' }]));

/** Where the k-th man starts: two columns, the first five where the fire team always stood. */
function startAt(k, n, drone) {
  if (drone) return [0, Math.ceil(n / 2) * 1.6];
  const row = Math.floor(k / 2), side = k % 2 ? 1 : -1;
  return [side * (1 + 0.4 * (row % 2)), row * 1.6 + (k % 2) * 0.2];
}

/**
 * The team as the params make it: for each man { role, code (the AI's slot), skill, rank, fitness,
 * discipline, kit (complete), loadout (the rig's and the AI's primary name), x, z, mass (kg),
 * summary (weight and speeds) }. The editor's Men list and the rig's Loadout panel show these.
 */
export function squadMen(p = {}) {
  const n = Math.max(2, Math.min(12, Math.round(p.size ?? 4)));
  const per = Array.isArray(p.men) ? p.men : [];
  const roles = defaultComposition(n).slice(0, n);
  // the old switches: rifleman two a flame trooper (or the last rifleman in a smaller team)
  if (p.flameTrooper) {
    const k = roles.length > 3 && roles[3] === 'rifleman' ? 3 : roles.lastIndexOf('rifleman');
    if (k >= 0) roles[k] = 'flame';
  }
  for (let i = 0; i < n; i++) if (per[i]?.role && ROLES[per[i].role]) roles[i] = per[i].role;
  if (p.droneOperator && !roles.includes('drone')) roles.push('drone');
  if (per[roles.length - 1]?.role && ROLES[per[roles.length - 1].role] && roles.length > n) roles[roles.length - 1] = per[roles.length - 1].role;
  const codes = codesFor(roles);
  // who carries a rope coil: rope men always; then `ropes` more, the riflemen first, then the commander, the gunner, the drone operator
  const RANK_ORDER = ['R1', 'R2', 'CMD', 'MG', 'UAV'];
  const order = roles.map((_, i) => i).filter((i) => roles[i] !== 'rope').sort((a, b) => RANK_ORDER.indexOf(codes[a]) - RANK_ORDER.indexOf(codes[b]) || a - b);
  const coil = new Set(order.slice(0, Math.max(0, p.ropes ?? 2)));
  let firstRifleman = true;
  return roles.map((role, i) => {
    const code = codes[i];
    const own = per[i] ?? {};
    // the team's level ('mixed': a veteran leader, a recruit as rifleman two, the rest regulars)
    const archetype0 = ARCHETYPES[own.archetype] ? own.archetype : ARCHETYPES[p.archetype] ? p.archetype : 'soldier';
    // his own skill tree (ai/skills.js): it sets how experienced he is, unless that is given too
    const ownTree = Array.isArray(own.skills) ? closeTree(own.skills) : null;
    const skill = own.skill && LEVELS.includes(own.skill) ? own.skill : ownTree ? levelFromTree(ownTree, archetype0) : p.skill && p.skill !== 'mixed' ? p.skill : role === 'leader' && code === 'CMD' ? 'veteran' : i === 3 && code === 'R2' && (role === 'rifleman' || role === 'flame') ? 'recruit' : 'regular';
    // the kit: the role's, the team's settings, the role's weapon, then this man's own fields
    const over = {};
    const w = p[`wpn_${role}`];
    if (w && w !== 'role' && PRIMARY[w]) over.primary = w;
    if (role === 'rifleman' || (role === 'leader' && p.riflemen === 'mixed')) {
      const opt = p.riflemen;
      if (opt === 'shotgun' || opt === 'pistol') over.primary = role === 'leader' ? undefined : opt;
      else if (opt === 'unarmed') over.primary = role === 'leader' ? undefined : 'none';
      else if (opt === 'mixed') {
        if (role === 'leader') over.primary = 'pistol';
        else if (firstRifleman) over.primary = 'shotgun';
      }
      if (role === 'rifleman') firstRifleman = false;
    }
    if (p.armour === false) Object.assign(over, { armour: 'none', helmet: false });
    else if (p.armourLevel && ARMOUR[p.armourLevel]) over.armour = p.armourLevel;
    if (p.nvg === 'all') over.nvg = true;
    else if (p.nvg === 'none') over.nvg = false;
    if (p.gas === 'masks' || p.gas === 'masks and tear gas') over.mask = true;
    if (p.gas === 'masks and tear gas') over.gas = 1;
    if (p.headcams) over.headcam = true;
    if (p.packs && p.packs !== 'role' && PACK[p.packs] && role !== 'flame') over.pack = p.packs;
    over.rope = role === 'rope' || coil.has(i);
    // what he is deployed as (ai/archetypes.js): its kit over the team's, his own fields over that
    const archetype = archetype0;
    // (a soldier with no tree of his own can do all he could before there were trees; the other archetypes start with theirs)
    const skills = ownTree ?? (archetype === 'soldier' ? null : presetTree(archetype, skill));
    const kit = fullKit(role, { ...over, ...archetypeKit(archetype), ...(own.kit ?? {}) });
    const fitness = Number.isFinite(own.fitness) ? own.fitness : p.fitness ?? 0.5;
    const [x, z] = startAt(i, n, i >= n && role === 'drone');
    // how he is sculpted (ai/archetypes.js SCULPTS): a knight, a samurai, a magician... drawn with his own
    // build, groom and clothes by patterns where he has none of his own (a soldier keeps his painted
    // uniform and his side's colour unless he is given a sculpt: own.sculpt)
    const sk = SCULPTS[own.sculpt] ? own.sculpt : archetype !== 'soldier' ? sculptKeyOf({ archetype, role }) : null;
    const looks = own.looks ? { ...own.looks } : sk ? sculptedLooks(sk) : null;
    // (WP-HANDSPLIT: a body of only his hands' anatomy: his sculpt's body with those hands, sim/body.js withHands)
    const ob = normalizeBody(own.body);
    const body = ownBody(ob) ?? withHands(sk && !ownBody(ob) ? sculptBody(sk) : null, ob?.hands, ob?.headSkin);
    const W = kitMass(kit);
    return {
      role, code, skill, kit, fitness, archetype, skills,
      ...(own.tracking && typeof own.tracking === 'object' ? { tracking: { ...own.tracking } } : {}),
      // as designed in the Rig (ai/agents.js): his name, his looks
      ...(own.name ? { name: own.name } : {}),
      ...(typeof own.post === 'string' ? { post: own.post } : {}),
      ...(looks ? { looks } : {}),
      ...(body ? { body } : {}),
      ...(normalizeVoice(own.voice) ? { voice: normalizeVoice(own.voice) } : {}),
      ...(sk ? { sculpt: sk } : {}),
      ...(own.anim && typeof own.anim === 'object' ? { anim: own.anim } : {}),
      // (the objects of the 📦 Objects library he carries: objects/carryProps.js, drawn by render/enemies.js)
      ...(normalizeProps(own.props) ? { props: normalizeProps(own.props) } : {}),
      ...(own.companion?.kind === 'dog' || own.companion?.kind === 'animal' ? { companion: own.companion } : {}),
      discipline: Number.isFinite(own.discipline) ? own.discipline : p.discipline ?? 0.5,
      rank: own.rank && RANKS.includes(own.rank) ? own.rank : defaultRank(skill, role),
      loadout: PRIMARY[kit.primary].loadout,
      x, z,
      mass: W.total,
      mob: mobility(W.total, { fitness, build: body }),
      summary: loadSummary(kit, fitness),
    };
  });
}
