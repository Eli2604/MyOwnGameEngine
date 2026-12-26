/**
 * The older clothing looks of an agent turned into real garments and kit (FEAT-273, WP-OLDLOOKS): a colour over the
 * soldier's camouflage (looks.outfit, outfitAmount) a shirt and trousers by patterns in that colour (looks.cloth: the
 * library's kit/garments/shirt and trousers); the knight's chains (looks.chains) the kit's mail (kit.gear.armour 'mail':
 * kit/armour/mail); the rifleman's rope (looks.ropes) a rope coil worn as kit (kit.gear.tools 'rope': kit/tools/rope,
 * slung across his chest). The old fields are gone after: nothing draws them any more. Its rules (what is turned into
 * what, the least colour that counts): src/files/rules/oldLooks.json. ai/agents.js normalizeAgent reads every agent
 * through it, so an old file loads in its new clothes. Pure: no three.js, no DOM.
 *
 *   OLD_LOOK_KEYS            the fields it takes away
 *   hasOldLooks(a)           does the agent (or a man of a squad: { looks, kit, archetype }) carry any of them
 *   fromOldLooks(a)          → the agent with them turned into garments and kit (a copy; the same object when none)
 */
import RULES from '../files/rules/oldLooks.json' with { type: 'json' };
import { ARCHETYPES } from './archetypes.js';
import { outfitEntry } from '../people/kit/outfits.js';
import { normalizeGear } from './agentKit.js';

export const OLD_LOOK_KEYS = RULES.keys;
const hexOk = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);

export const hasOldLooks = (a) => !!a?.looks && typeof a.looks === 'object' && OLD_LOOK_KEYS.some((k) => k in a.looks);

/** The armour layers he wears now: his own, else what he is deployed as wears (his archetype's outfit's gear). */
function armourNow(a) {
  const own = a.kit?.gear?.armour;
  if (Array.isArray(own)) return own;
  const id = ARCHETYPES[a.archetype ?? 'soldier']?.outfit?.id;
  const O = id ? outfitEntry(id) : null;
  return Array.isArray(O?.gear?.armour) ? O.gear.armour : [];
}

export function fromOldLooks(a) {
  if (!hasOldLooks(a)) return a;
  const L = { ...a.looks };
  const human = (a.kind ?? 'human') === 'human';
  let gear = a.kit?.gear && typeof a.kit.gear === 'object' ? { ...a.kit.gear } : null;
  let added = false;
  const G = () => ((added = true), (gear ??= {}));
  if (human) {
    // (a colour over the uniform: a shirt and trousers in it, where nothing else says his colours)
    const col = hexOk(L.outfit), O = RULES.outfit;
    const hasCloth = Array.isArray(L.cloth?.g) && L.cloth.g.length > 0;
    if (col && (L.outfitAmount ?? 0) >= O.min && !hasCloth && O.archetypes.includes(a.archetype ?? 'soldier'))
      L.cloth = { v: 1, g: O.garments.map((g) => ({ t: g.t, col })) };
    // (the chains: his mail, over what he wore)
    if (L.chains === true) {
      const was = armourNow(a);
      if (!was.includes(RULES.chains.armour)) G().armour = [...was, RULES.chains.armour];
    }
    // (the rope: a coil of it, worn as kit)
    if (L.ropes === true) {
      const T = Array.isArray(gear?.tools) ? gear.tools : [];
      if (!T.some((t) => (t?.id ?? t) === RULES.ropes.tool.id)) G().tools = [...T, { ...RULES.ropes.tool }];
    }
  }
  for (const k of OLD_LOOK_KEYS) delete L[k];
  const o = { ...a, looks: L };
  // (kept as the kit keeps it: its layers under to over, ai/agentKit.js normalizeGear)
  if (added) o.kit = { ...(a.kit ?? {}), gear: normalizeGear(gear) ?? gear };
  return o;
}
