/**
 * A working dog (PLAN3 U): a creature, not voxels (sim/dogs.js its senses, orders and acts;
 * render/dogs.js its body, its fur and its gaits).
 *  breed      its build and coat: a German shepherd (black saddle on tan), a Malinois (fawn, black
 *             mask), a Labrador (one colour: black, yellow or brown), a husky (grey and white)
 *  size       × the breed's (a shepherd ~0.62 m at the withers, ~32 kg)
 *  skills     tracking, hunting, guarding, search (0..1)
 *  unit       the squad it works with (its handler: one of that squad's men); none: on its own
 *  handler    which of the squad's men is its handler (0: the first, the point man of their file)
 *  start      heel (at its handler's side), range (a patrol dog: ranging ahead of its squad's file,
 *             and back to that whenever nothing is going on), guard (where it stands: barks at
 *             what comes), search (sweeps round where it stands), track (follows the freshest
 *             scent from here)
 *             pet (pads round its yard, sleeps, wags at you, barks at a stranger), wild (a wolf of
 *             its pack: sleeps by day, howls and hunts at dusk and night: sim/animalLife.js)
 *  kit        what it wears (FEAT-461): collar, leash, harness (words; empty: nothing), fitted to its breed
 *             (render/animalTack.js); lead: where its leash goes (auto: its handler's hand; with no squad, the nearest
 *             man of its side takes it at heel, else it is tied to the nearest post, else it trails: sim/animalTack.js
 *             seekHandler, WP-TACKREINS; post: tied to a wooden post placed in front of it, src/files/rules/animalTack.json
 *             post.dog; loose: trailing)
 */
import TACK from '../files/rules/animalTack.json' with { type: 'json' };
import { tackParam } from '../sim/animalTack.js';

export const BREEDS = {
  shepherd: { label: 'German shepherd', withers: 0.62, kg: 32, coat: { back: [0.08, 0.07, 0.06], body: [0.62, 0.42, 0.22], belly: [0.72, 0.56, 0.36], mask: [0.1, 0.08, 0.07] }, fur: 0.045, ears: 'pricked', tail: 'bushy' },
  malinois: { label: 'Belgian Malinois', withers: 0.6, kg: 28, coat: { back: [0.5, 0.33, 0.16], body: [0.66, 0.46, 0.24], belly: [0.74, 0.58, 0.38], mask: [0.07, 0.06, 0.05] }, fur: 0.022, ears: 'pricked', tail: 'plain' },
  labrador: { label: 'Labrador (black)', withers: 0.57, kg: 32, coat: { back: [0.05, 0.05, 0.05], body: [0.06, 0.06, 0.06], belly: [0.08, 0.08, 0.08], mask: [0.05, 0.05, 0.05] }, fur: 0.018, ears: 'drop', tail: 'otter' },
  husky: { label: 'Siberian husky', withers: 0.56, kg: 23, coat: { back: [0.32, 0.32, 0.34], body: [0.55, 0.55, 0.57], belly: [0.92, 0.92, 0.9], mask: [0.93, 0.93, 0.92] }, fur: 0.05, ears: 'pricked', tail: 'curled' },
  // a grey wolf (a group's pack: ai/groups.js): bigger, grizzled grey over buff, a pale mask
  wolf: { label: 'Grey wolf', withers: 0.75, kg: 40, coat: { back: [0.24, 0.22, 0.2], body: [0.46, 0.42, 0.36], belly: [0.78, 0.74, 0.66], mask: [0.82, 0.8, 0.74] }, fur: 0.055, ears: 'pricked', tail: 'bushy' },
};
export default {
  label: 'Dog (working dog)',
  params: {
    breed: { value: 'shepherd', options: Object.keys(BREEDS), label: 'Breed (build, coat)' },
    size: { value: 1, min: 0.6, max: 1.3, step: 0.05, label: 'Size (× the breed’s)' },
    name: { value: 'Rex', label: 'Name' },
    side: { value: 'red', options: ['red', 'blue', 'green'], label: 'Side (red: with the enemy soldiers; blue: yours)' },
    unit: { value: '', label: 'Squad it works with (its unit name, e.g. Alpha; empty: on its own)' },
    handler: { value: 0, min: 0, max: 11, step: 1, label: 'Its handler: which of the squad’s men (0: the first, the point man)' },
    start: { value: 'heel', options: ['heel', 'range', 'guard', 'search', 'track', 'pet', 'wild'], label: 'At the start (range: a patrol dog, ranging ahead of the file; pet: a pet in its yard; wild: a wolf of a pack, by the clock: sim/animalLife.js)' },
    pack: { value: '', label: 'Its pack (wild: the wolves of one name hunt and howl together)' },
    range: { value: 6, min: 2, max: 40, step: 1, label: 'Its yard (pet: m round where it starts)' },
    tracking: { value: 0.8, min: 0, max: 1, step: 0.05, label: 'Skill: tracking (follows a man’s scent to him)', group: 'Skills' },
    hunting: { value: 0.6, min: 0, max: 1, step: 0.05, label: 'Skill: hunting (runs him down, bites and holds)', group: 'Skills' },
    guarding: { value: 0.7, min: 0, max: 1, step: 0.05, label: 'Skill: guarding (barks at what it hears or smells)', group: 'Skills' },
    search: { value: 0.6, min: 0, max: 1, step: 0.05, label: 'Skill: search (sweeps an area, sits and barks at what it finds)', group: 'Skills' },
    kit: { value: '', label: 'Wears (collar, leash, harness; empty: nothing)', group: 'Tack' },
    lead: { value: 'auto', options: ['auto', 'hand', 'post', 'loose'], label: 'Its leash (auto: in its handler’s hand; no squad: the nearest man of its side takes it at heel, else tied to the nearest post, else trailing; post: tied to a post in front of it; loose: trailing)', group: 'Tack' },
  },
  build(p) {
    const B = BREEDS[p.breed] ?? BREEDS.shepherd;
    // (its tack: the kit's words as gear, sim/animalTack.js; its scale for its collar's ring; tied: a post in front of it)
    const gear = p.gear && typeof p.gear === 'object' ? p.gear : tackParam(p.kit, p.lead);
    const tack = gear ? { gear, tackS: (B.withers / 0.62) * (p.size ?? 1) } : {};
    const prims = [];
    if (gear?.lead === 'post' && gear.tack?.includes('leash')) {
      const P = TACK.post.dog;
      prims.push({ shape: 'cylinder', a: P.at, b: [P.at[0], P.at[1] + P.h, P.at[2]], r: P.r, material: 'wood', moisture: 0.15, color: [0.42, 0.31, 0.2], anchored: true });
      tack.tieAt = [P.at[0], P.at[1] + P.ring, P.at[2]];
    }
    return { prims, dogs: [{ p: [0, 0, 0], yaw: 0, breed: p.breed ?? 'shepherd', size: p.size ?? 1, name: p.name ?? 'Rex', side: p.start === 'wild' ? 'neutral' : p.side ?? 'red', unit: p.unit || null, mode: p.start ?? 'heel', ...(p.start === 'wild' && p.pack ? { pack: p.pack } : {}), ...(p.start === 'pet' ? { range: p.range ?? 6 } : {}), ...(p.start === 'range' ? { patrol: 'range' } : {}), ...(p.handler > 0 ? { handlerIndex: Math.round(p.handler) } : {}), skills: { tracking: p.tracking ?? 0.8, hunting: p.hunting ?? 0.6, guarding: p.guarding ?? 0.7, search: p.search ?? 0.6 }, health: Math.round(B.kg * 2.5), kg: B.kg * (p.size ?? 1) ** 3, ...(p.groom ? { groom: p.groom } : {}), ...(p.trackOwn && typeof p.trackOwn === 'object' ? { tracking: { ...p.trackOwn } } : {}), ...tack }] };
  },
};
