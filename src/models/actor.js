/**
 * A man who does one thing (a showcase of sim/acts.js), after a while: blows a wall in with a C4
 * charge; sits down on the chair nearest him (his pack off first); stands with his hands bound
 * (and is cut free after a time); cuts a slot in the wall in front of him with a laser cutter;
 * thrusts a spear at the target in front of him; looses arrows at it; jumps into the cenote nearest him
 * from its rim, or dives through its flooded passage to the sea and back in a scuba set (sim/cenote.js); stands idle
 * with his hands on what is near him: leans on a railing, a hand on a wall, a hand on a bar top or a table's edge,
 * holds a ladder (sim/handHolds.js, WP-REACH); goes to the target (another room) and back again and again, through the
 * doors between by their handles (visit: sim/acts.js, sim/doorWalk.js, WP-DOORS2); takes a call on his phone or writes a
 * text, again and again (phone, phoneText: sim/phoneCalls.js, FEAT-458).
 * The target / the wall: `tx`, `tz` m from him (in his frame: tz ahead).
 */
import { dressedAs } from '../ai/archetypes.js';
export const ACTOR_ACTS = ['c4', 'sit', 'bound', 'cutter', 'spear', 'bow', 'jumpIn', 'caveDive', 'railLean', 'wallLean', 'barRest', 'ladderHold', 'visit', 'phone', 'phoneText'];

export default {
  label: 'Actor (does one act: C4, sit, bound, cutter, spear, bow, a jump into a cenote, a dive through its passage, leaning on a rail or a wall, a hand on a bar, holding a ladder, a visit to another room and back, a phone call, a text)',
  params: {
    act: { value: 'sit', options: ACTOR_ACTS, label: 'Act' },
    delay: { value: 3, min: 0, max: 120, step: 0.5, label: 'Starts after (s)' },
    tx: { value: 0, min: -20, max: 20, step: 0.1, label: 'Target / wall across (m)' },
    tz: { value: 3, min: -20, max: 40, step: 0.1, label: 'Target / wall ahead (m)' },
    th: { value: 1.2, min: 0, max: 4, step: 0.05, label: 'Target height (m)' },
    every: { value: 6, min: 1, max: 60, step: 0.5, label: 'Again every (s; a spear, a bow, a jump, a dive, a call)' },
    weapon: { value: 'unarmed', options: ['unarmed', 'spear', 'bow', 'longsword'], label: 'In his hands' },
    dress: { value: 'soldier', options: ['soldier', 'civilian'], label: 'Dressed as (civilian: his own clothes, no kit)' },
  },
  build(p) {
    const primary = p.weapon === 'unarmed' ? 'none' : p.weapon;
    // (the cave diver: a scuba set, mask and fins on: ai/dive.js, drawn by operator/kitGear.js)
    const dive = p.act === 'caveDive' ? { breather: 'scuba', diveWorn: true, fins: true, pack: 'none', armour: 'none', helmet: false } : {};
    // (a civilian: at home in his own clothes, nothing of a soldier's kit: ai/archetypes.js dressedAs)
    const dress = p.dress === 'civilian' ? dressedAs('home', Math.round(p.delay * 3 + p.tx + p.tz)) : null;
    return {
      prims: [],
      enemies: [{ p: [0, 0, 0], actor: { act: p.act, delay: p.delay, target: [p.tx, p.th, p.tz], every: p.every }, guardCtl: true, loadout: 'unarmed', kit: { primary, ...dive }, ...(dress ? { ...dress, kit: { ...dress.kit, primary, ...dive } } : {}) }],
    };
  },
};
