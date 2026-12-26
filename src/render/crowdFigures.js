import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic, EYE } from './culling.js';
import { InstanceMotion, VEL_INST_DEFINE, prevTime } from './velocity.js';
import { outfitDress } from '../people/kit/outfits.js';

/**
 * People far off, drawn cheaply: one instanced low-poly human (a head, a torso, two arms, two
 * legs, the feet; ~400 triangles) for all of them, each instance in its own clothes and walking.
 *
 *  - Its look (figureLook): the shirt, the trousers, the skin and what is on the head (hair, a
 *    police cap, a riot helmet, a rioter's hood), and a riot shield on the left arm; from the
 *    person's outfit as operator/rig.js setOutfit dresses the full figure (the same colours,
 *    taken as sRGB as its shader takes them, the same height: the step between them small).
 *  - Its walk: in the vertex shader. Each instance has a phase (fixed, from who he is) and a
 *    stride rate (from his speed): the legs swing about the hips, the arms against them about the
 *    shoulders, more when he runs; still when he stands. Nothing to step on the CPU.
 *  - Facing where he goes: the instance's yaw (a yaw of 0 looks along +z, as the full figures).
 *  - Down (knocked down, dead): lying on his back along where he faced.
 *  - Sitting (pose 'sit'): the legs forward and down from the hips to the floor, the hands on the
 *    thighs; climbing (pose 'climb'): the arms up over his head to the holds, reaching in turn,
 *    the legs stepping up under him.
 *
 *   const C = new CrowdFigures(1500); parent.add(C.mesh);
 *   C.begin(); C.add(x, y, z, yaw, look, { id, speed, run, down, scale, seed }); C.end(time);
 *
 * Their motion for the TAA (WP-TAA4, docs/engine/rendering/temporal-aa.md): the instances are packed anew each frame
 * (and sorted into the eye's view), so each one's last pose is kept by who he is (o.id, else his seed: render/velocity.js
 * InstanceMotion) and the walk's swing is run a second time at the last frame's clock (uTimePrev).
 *
 * The seaman's (new CrowdFigures(n, { kind: 'sailor' }): render/frigateCrew.js): the same walk and
 * poses on a figure cut as a 1780s seaman: a loose shirt (its sleeves rolled: the forearms bare),
 * knee breeches, the calves bare or in stockings and the feet bare or shod (FIG_FLAG.bare), a
 * kerchief at the neck in its own colour (look.extra), a knitted cap or a tarred round hat with its
 * brim (FIG_FLAG.brim). About as many triangles as the plain one.
 */
/** Where the crowd's walk comes from when the built-in walk or run is overridden (ai/crowdGait.js sets get: () → { walk, run }). */
export const CROWD_GAIT = { get: null };
export const CROWD_FIG = { hip: 0.9, shoulder: 1.44, stride: 1.5, walkAmp: 0.42, runAmp: 0.8, seatHip: 0.47 };
/** Seated: the legs' and the arms' swing forward (rad, about the hips and the shoulders). */
export const CROWD_FIG_SIT = { legs: 1.0, arms: 0.75 };
/**
 * Astride a motorcycle or a bicycle (pose `astride`: the thighs' angle forward, rad): the knee (kneeY
 * up the figure) bent back by `knee` times it, the legs out either side by `splay` m at the feet,
 * pedalling in turn by `pedal` rad at the instance's rate, the arms forward to the bars. Astride a saddle (add's
 * splay: a horse, FEAT-321): the legs out by that splay instead, all of it by the knee (the thighs round its barrel, the
 * shins down its sides), no pedalling (the instance's rate carries it, negative).
 */
export const CROWD_ASTRIDE = { knee: 2.2, kneeY: 0.49, splay: 0.12, pedal: 0.3, arms: 1.15 };
/** A foot's middle across from the figure's middle at rest (m; its left +). */
export const CROWD_FOOT_X = 0.105;

/** sRGB [r, g, b] (0..1) to the linear values the instances carry. */
const _c = new THREE.Color();
const lin = (rgb) => (_c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace), [_c.r, _c.g, _c.b]);
const hex = (h) => (_c.set(h), [_c.r, _c.g, _c.b]); // (a '#rrggbb' is sRGB already)

const SKIN = { light: [0.86, 0.69, 0.58], medium: [0.74, 0.55, 0.42], tan: [0.6, 0.42, 0.3], dark: [0.34, 0.23, 0.16] };
/**
 * Flags of a look: a shield on the left arm; a hood (the head's cover larger, down to the neck);
 * bare calves and feet; a round hat with its brim; a cocked hat (tri); a coat's skirts; stockings
 * (the calves white under knee breeches). sit and climb: the pose (set by add). helm: the head's cover a helmet or a
 * cap (its dome as it is); without it, a hood or a hat, the dome is his hair, drawn close on his skull (WP-KITS, FEAT-300:
 * a man's hair far off read as a helmet).
 */
export const FIG_FLAG = { shield: 1, hood: 2, sit: 4, climb: 8, bare: 16, brim: 32, tri: 64, coat: 128, stock: 256, astride: 512, weapon: 1024, helm: 2048 };
/**
 * Whether a person's crowd figure carries his weapon (PLAN3 ET, the ladder: the silhouette kept at every rung): armed by
 * his loadout or his kit's primary, or an archetype that fights with a blade (a knight, a samurai).
 */
export const armedLook = (o, id) => (o.loadout != null && o.loadout !== 'unarmed' && o.loadout !== 'none' && !o.civilian) || (o.kit?.primary != null && o.kit.primary !== 'none') || id === 'knight' || id === 'samurai';

/**
 * The look of a person (a city resident, a crowd agent, a world.enemies record): linear colours
 * { cloth, legs, skin, head, flags }. By the outfit: a patrol officer (the hi-vis vest, navy
 * trousers, his cap), the riot police (navy, the helmet, the shield), a rioter (his hood's colour
 * all over, the hood up), anyone else (a civilian: the clothes' colour, the trousers a shade
 * darker, as the full figure's uniform recoloured looks from afar; his hair).
 */
export function figureLook(o) {
  const base = outfitLook(o);
  let look = garmentLook(base, o.looks);
  // (plate over his legs, his outfit's own kit (its gear, WP-KITS: a knight's greaves): the plate far off as close up, not
  // the trousers under it)
  if (look.legs !== base.legs && o.outfit && outfitDress(o.outfit).gear?.armour?.includes('plateLegs')) look = { ...look, legs: base.legs };
  // (a soldier's helmet, his loadout's: its colour and its dome far off, as the full figure wears it; his hair without)
  if ((!o.outfit || o.outfit.id === 'soldier') && !o.civilian && (o.kit ? o.kit.helmet : o.helmet)) look = { ...look, head: lin([0.3, 0.32, 0.26]), flags: look.flags | FIG_FLAG.helm };
  return o.kit?.gear ? kitLook(look, o.kit.gear) : look;
}
/** (his garments by patterns over his trunk, outermost first; over his legs; those whose skirts hang past his hips) */
const TRUNK_WEAR = ['cloak', 'coat', 'dress', 'smock', 'tabard', 'jacket', 'waistcoat', 'shirt', 'tshirt'];
const LEG_WEAR = ['dress', 'skirt', 'trousers', 'cargo', 'breeches'];
const SKIRTS = new Set(['cloak', 'coat', 'dress', 'smock']);
/**
 * His garments by patterns far off (FEAT-300; the user, winterMorning and the climbing gym: "the lod of the human is
 * also not good"): the crowd figure in the colours of what he wears close up, not his outfit's (the climber's green
 * shirt was his trousers' colour too, a shade darker; a coat's colour twice made linear, near black): his outermost
 * garment over his trunk the body's colour (a coat's, a dress's, a cloak's skirts as the coat's), his trousers or skirt
 * the legs', his hood up. No garments of his own: the outfit's look as it was.
 */
export function garmentLook(look, looks) {
  const gs = Array.isArray(looks?.cloth?.g) ? looks.cloth.g.filter((g) => g && g.t && g.col) : [];
  if (!gs.length) return look;
  const L = { ...look };
  const of = (t) => gs.find((g) => g.t === t);
  const top = TRUNK_WEAR.map(of).find(Boolean);
  const legs = LEG_WEAR.map(of).find(Boolean);
  if (top) {
    L.cloth = hex(top.col);
    if (SKIRTS.has(top.t)) (L.flags |= FIG_FLAG.coat), (L.extra = hex(top.col));
  }
  if (legs) L.legs = hex(legs.col);
  else if (top?.t === 'dress') L.legs = hex(top.col);
  const hood = of('hood');
  if (hood) (L.flags |= FIG_FLAG.hood), (L.head = hex(hood.col));
  return L;
}
/** (the metals of the Agent tab's armour, sRGB: ai/agentKit.js ARMOUR_METALS) */
const KIT_METAL = { steel: [0.66, 0.68, 0.7], iron: [0.37, 0.38, 0.4], blackened: [0.16, 0.16, 0.18], bronze: [0.69, 0.54, 0.29], gilt: [0.79, 0.64, 0.29] };
/**
 * What the Agent tab's kit makes of a look far off (PLAN3 EV; the silhouette kept at every rung): his shield on his
 * arm, a cloak or a mantle as the coat's skirts in its colour, a surcoat or a tabard his body's colour, a helm's metal
 * or a hat's felt on his head (a brim), a hood up, a balaclava dark; plate or mail with nothing over it his body's metal.
 */
export function kitLook(look, G) {
  const L = { ...look };
  const metal = lin(KIT_METAL[G.metal] ?? KIT_METAL.steel);
  if (G.shield && G.shield !== 'none') L.flags |= FIG_FLAG.shield;
  if (G.over === 'cloak' || G.over === 'mantle') {
    L.flags |= FIG_FLAG.coat;
    if (G.overColour) L.extra = hex(G.overColour);
    if (G.over === 'cloak' && G.overColour) L.cloth = hex(G.overColour);
  } else if ((G.over === 'surcoat' || G.over === 'tabard') && G.overColour) L.cloth = hex(G.overColour);
  else if (Array.isArray(G.armour) && (G.armour.includes('breastplate') || G.armour.includes('mail') || G.armour.includes('lamellar'))) L.cloth = metal;
  if (Array.isArray(G.armour) && G.armour.includes('plateLegs')) L.legs = metal;
  if (G.head === 'greatHelm' || G.head === 'nasal' || G.head === 'military') (L.head = G.head === 'military' ? lin([0.3, 0.32, 0.26]) : metal), (L.flags |= FIG_FLAG.helm);
  else if (G.head === 'hat') (L.head = lin([0.12, 0.1, 0.09])), (L.flags |= FIG_FLAG.brim);
  else if (G.head === 'tricorne') (L.head = lin([0.06, 0.06, 0.07])), (L.flags |= FIG_FLAG.tri);
  else if (G.head === 'cap') (L.head = lin([0.2, 0.21, 0.23])), (L.flags |= FIG_FLAG.helm);
  else if (G.head === 'hood') (L.flags |= FIG_FLAG.hood), (L.head = G.overColour ? hex(G.overColour) : L.head);
  if (G.face === 'balaclava' || G.face === 'gasMask') L.head = lin([0.06, 0.06, 0.07]);
  if (G.feet === 'barefoot' || G.feet === 'sandals') L.flags |= FIG_FLAG.bare;
  return L;
}
/** A look by the outfit (figureLook's, before the kit). */
function outfitLook(o) {
  const id = o.outfit?.id ?? (o.role === 'police' ? 'police' : o.role === 'riot' ? 'riotPolice' : o.rioter ? 'rioter' : 'civilian');
  const cloth = o.outfit?.cloth ?? o.cloth ?? [0.3, 0.3, 0.3];
  const L = o.looks;
  const skin = lin(SKIN[L?.skin] ?? SKIN.medium);
  const hair = L?.hair === 'none' ? skin : L?.hairColour ? hex(L.hairColour) : lin([0.16, 0.11, 0.07]);
  const dark = (c, k) => lin(c.map((v) => v * k));
  let flags = (o.shield ? FIG_FLAG.shield : 0) | (armedLook(o, id) ? FIG_FLAG.weapon : 0);
  if (id === 'police') return { cloth: lin([0.82, 0.92, 0.12]), legs: lin([0.06, 0.08, 0.18]), skin, head: lin([0.06, 0.08, 0.18]), flags: flags | FIG_FLAG.helm };
  if (id === 'riotPolice') return { cloth: lin([0.05, 0.06, 0.1]), legs: lin([0.05, 0.06, 0.1]), skin, head: lin([0.05, 0.06, 0.1]), flags: flags | FIG_FLAG.shield | FIG_FLAG.helm };
  if (id === 'rioter') return { cloth: lin(cloth), legs: dark(cloth, 0.7), skin: lin([0.08, 0.08, 0.09]), head: lin(cloth), flags: flags | FIG_FLAG.hood };
  const O = o.outfit ?? {};
  // the archetypes (their outfit files, public/library/objects/kit/outfits/: their sculpts' garments, WP-KITS): a magician's robe to the ground and
  // its hood (render/people.js: a robe far off, not a man in a shirt), a king's robe and his crown, a knight's
  // tabard over his plate and his helm, a samurai's lacquered armour over his hakama, a kung-fu fighter's black
  if (id === 'magician' || id === 'king') {
    const robe = lin(cloth);
    return { cloth: robe, legs: robe, skin, head: id === 'magician' ? dark(cloth, 0.8) : lin(O.metal ?? [0.82, 0.66, 0.26]), extra: lin(O.trim ?? cloth), flags: flags | FIG_FLAG.coat | (id === 'magician' ? FIG_FLAG.hood : FIG_FLAG.helm) };
  }
  if (id === 'knight') {
    const metal = lin(O.metal ?? [0.62, 0.63, 0.66]);
    return { cloth: lin(cloth), legs: metal, skin, head: metal, extra: lin(cloth), flags: flags | FIG_FLAG.helm };
  }
  if (id === 'samurai') return { cloth: lin(O.lacquer ?? cloth), legs: lin(cloth), skin, head: hair, extra: lin(O.trim ?? cloth), flags };
  if (id === 'kungfu') return { cloth: lin(cloth), legs: lin(cloth), skin, head: hair, extra: lin(O.trim ?? cloth), flags };
  // the 1780s (operator/rig.js setOutfit): a townsman's coat over his waistcoat, knee breeches and
  // white stockings, a tricorne or a round hat; a villager's shirt and waistcoat, breeches and
  // stockings (or a long skirt and a shawl), a felt hat or a linen cap; a seaman's shirt, breeches, his hat
  if (id === 'gentleman' || id === 'period' || id === 'sailor') {
    const felt = lin([0.07, 0.065, 0.06]);
    const hat = O.hat ?? 'none';
    const head = ['tricorne', 'round', 'felt', 'tarred', 'cocked'].includes(hat) ? felt : hat === 'cap' ? lin(O.capColor ?? [0.9, 0.88, 0.82]) : hat === 'knit' ? lin(O.cap ?? [0.32, 0.04, 0.035]) : hair;
    flags |= hat === 'tricorne' || hat === 'cocked' ? FIG_FLAG.tri : hat === 'round' || hat === 'felt' || hat === 'tarred' ? FIG_FLAG.brim : 0;
    if (id === 'gentleman' || O.coat) flags |= FIG_FLAG.coat;
    // (a woman's long skirt: the coat's skirts in its colour, to the ankle as near as they come)
    if (O.dress) return { cloth: lin(O.shawl ?? cloth), legs: lin(O.dress), skin, head, extra: lin(O.shawl ?? cloth), flags: flags | FIG_FLAG.coat };
    if (id !== 'sailor') flags |= FIG_FLAG.stock;
    else if (O.barefoot) flags |= FIG_FLAG.bare;
    const legs = lin(O.breeches ?? (id === 'gentleman' ? [0.2, 0.18, 0.15] : [0.4, 0.33, 0.25]));
    const extra = lin(O.waistcoat ?? O.kerchief ?? cloth);
    return { cloth: lin(O.coat ?? cloth), legs, skin, head, extra, flags };
  }
  return { cloth: lin(cloth), legs: dark(cloth, 0.72), skin, head: hair, flags };
}

/**
 * The figure's geometry: its parts merged, each vertex with its part (aPart: 0 the body,
 * 1 / 2 the left / right leg, 3 / 4 the left / right arm, 5 the shield, 6 the head's cover,
 * 7 a round hat's brim and crown, 8 a cocked hat's, 9 a coat's skirts) and the colour it takes
 * (aZone: 0 the shirt or coat, 1 the trousers or breeches, 2 the skin, 3 the head's cover,
 * 4 the shield, 5 the shoes, 6 the calves: the trousers, or stockings, or bare; 7 the waistcoat
 * showing in front, or the seaman's kerchief: look.extra; 8 the eyes; 9 a seaman's forearms: bare, or
 * his coat's sleeves). Rounded: a turned torso
 * with its shoulders, a head with its jaw, nose, ears and eyes, the hands as mittens with a
 * thumb, shoes; the hats, the coat's skirts and the shield folded away unless the look has them
 * (FIG_FLAG). About 1100 triangles: one draw for all of them still.
 */
export function crowdFigureGeometry() {
  return personGeometry(false);
}

/**
 * The seaman's figure (zones and parts as crowdFigureGeometry's): a loose shirt, its sleeves
 * rolled (the forearms bare), knee breeches, the calves bare or in stockings, the kerchief at the
 * neck (zone 7); no shield, no waistcoat. Limbs open-ended where the body hides their ends.
 */
export function sailorFigureGeometry() {
  return personGeometry(true);
}

function personGeometry(sailor) {
  const parts = [];
  const P = (geo, part, zone, x, y, z, sx = 1, sy = 1, sz = 1) => {
    geo.scale(sx, sy, sz).translate(x, y, z);
    const n = geo.attributes.position.count;
    geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
    geo.setAttribute('aZone', new THREE.Float32BufferAttribute(new Float32Array(n).fill(zone), 1));
    parts.push(geo);
  };
  const V = (r, y) => new THREE.Vector2(r, y);
  const cyl = (rt, rb, h, n = 8, open = true, t0 = 0, tl = Math.PI * 2) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open, t0, tl);
  const ball = (r, w = 6, h = 4) => new THREE.SphereGeometry(r, w, h);
  const lathe = (pts, n = 10, p0 = 0, pl = Math.PI * 2) => new THREE.LatheGeometry(pts, n, p0, pl);
  // the torso, turned: the waist, the chest, the shoulders rounded in to the neck
  const TORSO = [[0.135, 0.98], [0.148, 1.06], [0.168, 1.2], [0.182, 1.33], [0.176, 1.42], [0.13, 1.475], [0.055, 1.5]];
  P(lathe(TORSO.map(([r, y]) => V(sailor ? r + 0.006 : r, y))), 0, 0, 0, 0, 0, 1, 1, 0.66);
  // the waistcoat showing in front (the coat open over it; a civilian's: his shirt's own colour)
  if (!sailor) P(lathe(TORSO.slice(0, 4).map(([r, y]) => V(r + 0.006, y)), 4, -0.75, 1.5), 0, 7, 0, 0, 0, 1, 1, 0.66);
  // the hips, in the trousers or the breeches
  P(lathe([V(0.06, 0.8), V(0.13, 0.84), V(0.155, 0.92), V(0.14, 1.0)], 10), 0, 1, 0, 0, 0, 1, 1, 0.74);
  // a coat's skirts, to the knee, open in front
  P(cyl(0.165, 0.235, 0.52, 10, true, 0.5, Math.PI * 2 - 1.0), 9, 0, 0, 0.74, -0.012, 1.08, 1, 0.84);
  P(cyl(0.05, 0.056, 0.1, 6), 0, 2, 0, 1.53, 0); // the neck
  if (sailor) P(cyl(0.072, 0.082, 0.05, 8), 0, 7, 0, 1.475, 0.008, 1, 1, 0.85); // the kerchief
  // the head: the skull, the jaw and chin, the nose, the ears, the eyes
  P(ball(0.1, 10, 7), 0, 2, 0, 1.66, 0.0, 0.92, 1.1, 1.02);
  P(ball(0.064, 6, 4), 0, 2, 0, 1.603, 0.018, 1, 0.8, 1);
  P(new THREE.ConeGeometry(0.017, 0.045, 4).rotateX(Math.PI / 2), 0, 2, 0, 1.645, 0.112, 1, 1.3, 1);
  for (const s of [1, -1]) {
    P(ball(0.024, 4, 3), 0, 2, s * 0.093, 1.655, -0.005, 0.45, 1, 0.75);
    P(ball(0.013, 4, 2), 0, 8, s * 0.034, 1.675, 0.088, 1, 0.75, 0.6);
  }
  // his hair, or a cap, or a hat's crown (a hood: larger, down over the nape)
  P(new THREE.SphereGeometry(0.108, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2), 6, 3, 0, 1.675, -0.01, 0.95, 0.9, 1.06);
  // a round hat (its crown and brim), a cocked hat (the crown, the brim turned up in three)
  P(cyl(0.1, 0.106, 0.09, 10, false), 7, 3, 0, 1.765, -0.006);
  P(cyl(0.165, 0.165, 0.012, 12, false), 7, 3, 0, 1.725, -0.006);
  P(cyl(0.096, 0.104, 0.075, 8, false), 8, 3, 0, 1.765, -0.008);
  P(new THREE.CylinderGeometry(0.215, 0.2, 0.045, 3).rotateY(Math.PI), 8, 3, 0, 1.745, -0.02);
  for (const [s, leg, arm] of [[1, 1, 3], [-1, 2, 4]]) {
    P(cyl(0.08, 0.062, 0.48, 8), leg, 1, s * 0.1, 0.69, 0); // the thigh, hip to knee
    P(cyl(0.062, 0.042, 0.44, 8), leg, 6, s * 0.104, 0.27, 0.005); // the calf, knee to ankle
    P(ball(0.058, 6, 4), leg, 5, s * 0.105, 0.04, 0.05, 0.85, 0.62, 2.0); // the shoe (or a bare foot)
    P(ball(0.072, 6, 4), arm, 0, s * 0.2, 1.405, 0, 1, 0.9, 1); // the shoulder, rounded
    P(cyl(0.062, 0.052, 0.32, 8), arm, 0, s * 0.235, 1.27, 0); // the sleeve, to the elbow
    P(cyl(0.052, 0.04, 0.28, 8), arm, sailor ? 9 : 0, s * 0.237, 0.98, 0.005); // the forearm (a seaman's bare, rolled up; in a coat its sleeve)
    P(ball(0.043, 6, 4), arm, 2, s * 0.24, 0.8, 0.012, 0.62, 1.3, 1); // the hand, a mitten
    P(ball(0.017, 4, 2), arm, 2, s * 0.222, 0.825, 0.045); // its thumb
  }
  if (!sailor) P(new THREE.BoxGeometry(0.55, 0.95, 0.03), 5, 4, 0.12, 1.0, 0.36); // the shield (on the left arm, in front)
  // his weapon slung across his back, its end over his right shoulder (a rifle, a sword, a spear: the silhouette far off; PLAN3 ET)
  if (!sailor) P(new THREE.BoxGeometry(0.03, 1.0, 0.04).rotateZ(0.62), 10, 5, -0.02, 1.2, -0.17);
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

export class CrowdFigures {
  /** o: { kind: 'sailor' } the seaman's figure (sailorFigureGeometry) and colours (look.extra: the kerchief). */
  constructor(max = 1500, o = {}) {
    this.max = max;
    this.kind = o.kind === 'sailor' ? 'sailor' : 'plain';
    const geo = this.kind === 'sailor' ? sailorFigureGeometry() : crowdFigureGeometry();
    // per instance: the trousers, the head's cover (rgb); the walk (phase, stride rate, swing, flags)
    this.legs = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.head = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.skin = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.walk = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const a of [this.legs, this.head, this.skin, this.walk]) a.setUsage(THREE.DynamicDrawUsage);
    // (the waistcoat showing in front, or the seaman's kerchief)
    this.extra = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iExtra', this.extra);
    geo.setAttribute('iLegs', this.legs);
    geo.setAttribute('iHead', this.head);
    geo.setAttribute('iSkin', this.skin);
    geo.setAttribute('iWalk', this.walk);
    // (each one's last pose by who he is: the slots are packed anew each frame; WP-TAA4)
    this.motion = new InstanceMotion(max);
    this.motion.attach(geo);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    mat.defines = { ...mat.defines, [VEL_INST_DEFINE]: '' };
    this.uTime = { value: 0 };
    this.uTimePrev = prevTime(this.uTime);
    patchShader(mat, 'crowdFigures:195', (sh) => this.patch(sh, true));
    mat.customProgramCacheKey = () => 'crowdFigures:' + this.kind;
    // (the shadow: the same walk, the shields folded away as in the figure)
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    patchShader(depth, 'crowdFigures:199', (sh) => this.patch(sh, false));
    depth.customProgramCacheKey = () => 'crowdFiguresDepth:' + this.kind;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.customDepthMaterial = depth;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    cullDynamic(this.mesh, { pad: 0.8 }); // (placed every frame; the gait's swing and a rider's splay are the shader's)
    this.n = 0;
    // (the eye's draws: only those in its view, written first by end(); the sun's and the mirrors': all of them)
    this.nEye = 0;
    this.parted = false;
    this.pv = new THREE.Matrix4();
    this._pv = new THREE.Matrix4();
    this._sp = new THREE.Sphere();
    this.mesh.onBeforeRender = (r, sc, cam) => {
      if (!this.parted || cam !== EYE.camera) return;
      // (still where the instances were sorted for: else all of them)
      const a = this._pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, b = this.pv.elements;
      for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return;
      this.mesh.count = this.nEye;
    };
    this.mesh.onAfterRender = () => {
      this.mesh.count = this.n;
    };
    // the overridden walk and run (ai/crowdGait.js crowdGait: { walk, run } of { amp, rate }), or null
    this.gait = null;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }

  /** The vertex shader's walk (lit: the colours by zone too, the normals turned with the limbs). */
  patch(sh, lit) {
    sh.uniforms.uTime = this.uTime;
    sh.uniforms.uTimePrev = this.uTimePrev;
    const sailor = this.kind === 'sailor';
    let v = sh.vertexShader.replace('#include <common>', `#include <common>\n${CROWD_GLSL}`);
    if (lit) v = v.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvec2 cSw = crowdSwing(uTime);\nif (position.y < ${CROWD_ASTRIDE.kneeY.toFixed(2)}) objectNormal = crowdRot(crowdKnee(uTime)) * objectNormal;\nobjectNormal = crowdRot(cSw.x) * objectNormal;`);
    v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n${CROWD_POSE_PREV}\n${lit ? '' : 'vec2 cSw = crowdSwing(uTime);'}\nfloat cKn = crowdKnee(uTime);\n${CROWD_POSE}\n#ifdef VEL_ON\nvelBase = transformed;\n#endif`);
    if (lit) v = v.replace('#include <color_vertex>', `#include <color_vertex>\n${sailor ? SAILOR_COLOR : CROWD_COLOR}`);
    sh.vertexShader = v;
  }

  begin() {
    this.n = 0;
    this.motion.begin();
    // (the overridden walk and run, when ai/crowdGait.js is loaded: it registers itself)
    this.gait = CROWD_GAIT.get?.() ?? null;
  }

  /**
   * One figure: at (x, y, z) facing yaw, in its look (figureLook). o: speed (m/s; 0 standing),
   * run (a longer swing), down (lying), scale (a child: smaller), seed (his phase: who he is);
   * pose ('sit', 'climb': FIG_FLAG; 'sit' is sit: 1); sit (0..1: how far down into a seat: his hips
   * CROWD_FIG.seatHip over (x, y, z) when down in it, the legs and the arms held forward) and lean
   * (rad: his back against the seat back, about his hips); or quat ([x, y, z, w]: a body's whole
   * turn, a ragdoll's torso) about the point `pivot` m up the figure, which is then at (x, y, z);
   * astride (rad: the thighs forward, CROWD_ASTRIDE: on a bike, its pose with quat and pivot the
   * hips on the saddle) and pedal (its pedalling's rate, rad/s); splay (m: astride a horse's saddle, his feet out
   * this far either side, no pedalling).
   */
  add(x, y, z, yaw, look, o = {}) {
    const k = this.n;
    if (k >= this.max) return -1;
    this.n++;
    const down = !!o.down, sc = o.scale ?? 1, astride = !down && o.astride > 0 ? o.astride : 0;
    const sit = down || o.quat || astride ? 0 : Math.max(0, Math.min(1, o.sit ?? (o.pose === 'sit' ? 1 : 0)));
    let pivot = null;
    if (o.quat) {
      this._q.set(o.quat[0], o.quat[1], o.quat[2], o.quat[3]);
      pivot = (o.pivot ?? 0) * sc;
    } else {
      this._e.set(down ? -Math.PI / 2 : -(o.lean ?? 0), yaw, 0);
      this._q.setFromEuler(this._e);
      // seated: his hip joints (CROWD_FIG.hip up the figure) down to the seat's, the lean about them
      if (sit > 0 || o.lean) {
        pivot = CROWD_FIG.hip * sc;
        y += (CROWD_FIG.hip + (CROWD_FIG.seatHip - CROWD_FIG.hip) * sit) * sc;
      }
    }
    if (pivot != null) {
      // (the instance's origin: where its point `pivot` up the figure lands at (x, y, z))
      this._p.set(0, pivot, 0).applyQuaternion(this._q);
      x -= this._p.x;
      y -= this._p.y;
      z -= this._p.z;
    }
    this._m.compose(this._p.set(x, y + (down ? 0.12 : 0), z), this._q, this._s.set(sc, sc, sc));
    this.mesh.setMatrixAt(k, this._m);
    // (where he was last frame, by who he is; his yaw the turn about y unless his whole turn is a body's: quat)
    this.motion.put(k, o.id ?? o.seed ?? null, this._p.x, this._p.y, this._p.z, o.quat ? NaN : yaw);
    const c = this.mesh.instanceColor.array, L = this.legs.array, H = this.head.array, S = this.skin.array, W = this.walk.array;
    for (let i = 0; i < 3; i++) {
      c[k * 3 + i] = look.cloth[i];
      L[k * 3 + i] = look.legs[i];
      H[k * 3 + i] = look.head[i];
      S[k * 3 + i] = look.skin[i];
    }
    for (let i = 0; i < 3; i++) this.extra.array[k * 3 + i] = (look.extra ?? look.cloth)[i];
    const sp = down || sit || o.quat ? 0 : o.speed ?? 0;
    const climb = o.pose === 'climb' && !down && !o.quat;
    W[k * 4] = ((o.seed ?? k) * 2.399963) % (Math.PI * 2); // (the golden angle: neighbours out of step)
    if (astride) {
      // (on a bike: the thighs' angle, the pedalling's rate; on a saddle: its splay, as a negative rate)
      W[k * 4 + 1] = o.splay > 0 ? -o.splay : o.pedal ?? 0;
      W[k * 4 + 2] = astride;
      W[k * 4 + 3] = (look.flags ?? 0) | FIG_FLAG.astride;
      return k;
    }
    // (the walk or run overridden in the Rig: its swing and period, ai/crowdGait.js, set as this.gait)
    const running = o.run || sp > 2.4;
    const G = sp > 0.05 && !climb && !sit ? this.gait?.[running ? 'run' : 'walk'] : null;
    W[k * 4 + 1] = climb ? 1.6 : sp > 0.05 ? ((Math.PI * 2 * sp) / (CROWD_FIG.stride * sc)) * (G?.rate ?? 1) : 0; // a full step cycle each stride
    // (seated: how far down, the legs and the arms held forward by the shader)
    W[k * 4 + 2] = sit > 0 ? sit : climb ? 0.35 : sp > 0.05 ? (running ? CROWD_FIG.runAmp : CROWD_FIG.walkAmp) * (G?.amp ?? 1) : 0;
    W[k * 4 + 3] = (look.flags ?? 0) | (sit > 0 ? FIG_FLAG.sit : 0) | (climb ? FIG_FLAG.climb : 0);
    return k;
  }

  /**
   * Those in the eye's view first (render/culling.js EYE: this frame's frustum): the eye's draws take only
   * them (mesh.onBeforeRender), every other camera and the sun's map all of them. A figure's sphere: 2 m round
   * its instance's origin (lying, a ragdoll's turn about its pivot), and 1 m for a parent that moves (a ship).
   * → how many are in the eye's view.
   */
  part() {
    const n = this.n;
    this.parted = false;
    this.nEye = n;
    if (!EYE.ok || n < 4) return n;
    const M = this.mesh.instanceMatrix.array, W = this.mesh.matrixWorld.elements, F = EYE.frustum, S = this._sp;
    const sc = Math.hypot(W[0], W[1], W[2]) || 1;
    const lists = [[M, 16], [this.mesh.instanceColor.array, 3], [this.legs.array, 3], [this.head.array, 3], [this.skin.array, 3], [this.walk.array, 4], [this.extra.array, 3], [this.motion.attr.array, 4]];
    const seen = (k) => {
      const x = M[k * 16 + 12], y = M[k * 16 + 13], z = M[k * 16 + 14];
      S.center.set(W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]);
      S.radius = 2 * sc * Math.max(1, Math.hypot(M[k * 16], M[k * 16 + 1], M[k * 16 + 2])) + 1;
      return F.intersectsSphere(S);
    };
    let i = 0, j = n - 1;
    while (i <= j) {
      if (seen(i)) i++;
      else {
        while (j > i && !seen(j)) j--;
        if (j <= i) break;
        for (const [a, w] of lists) for (let c = 0; c < w; c++) {
          const t = a[i * w + c];
          a[i * w + c] = a[j * w + c];
          a[j * w + c] = t;
        }
        i++;
        j--;
      }
    }
    this.nEye = i;
    this.pv.copy(EYE.pv);
    this.parted = true;
    return i;
  }

  end(time = 0) {
    this.uTime.value = time;
    this.part();
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of [this.mesh.instanceColor, this.legs, this.head, this.skin, this.walk]) a.needsUpdate = true;
    this.extra.needsUpdate = true;
    this.motion.end(this.n);
  }

  /**
   * Instance k's foot (side 1 his left, -1 his right) in its own frame at time t, as the shader puts
   * it (the tests read it): the shoe's middle through the astride pose's knee, splay and swing.
   */
  footAt(k, side = 1, t = 0) {
    const W = this.walk.array;
    const v = [side * CROWD_FOOT_X, 0.04, 0.05];
    if (!(W[k * 4 + 3] & FIG_FLAG.astride)) return v;
    return this.legAt(k, v, side, t);
  }

  /** Instance k's leg point v (side 1 his left, -1 his right; rest, its own frame) as the shader puts it at time t (the tests read it). */
  legAt(k, v, side = 1, t = 0) {
    const W = this.walk.array;
    if (!(W[k * 4 + 3] & FIG_FLAG.astride)) return v;
    const r = W[k * 4 + 1];
    return r < 0 ? astrideLeg(v, side, W[k * 4 + 2], 0, -r) : astrideLeg(v, side, W[k * 4 + 2], W[k * 4] + t * r);
  }

  /** The swing of instance k's left leg at time t (as the shader has it; the tests read it). */
  swingAt(k, t) {
    const W = this.walk.array;
    return W[k * 4 + 2] * Math.sin(W[k * 4] + t * W[k * 4 + 1]);
  }
}

/** (crowdRot's turn about x, as the shader's: y' = c y - s z, z' = s y + c z) */
const rotX = (v, a, py) => {
  const c = Math.cos(a), s = Math.sin(a), y = v[1] - py;
  return [v[0], c * y - s * v[2] + py, s * y + c * v[2]];
};
/**
 * A leg's point v (rest, the figure's frame) astride, the thighs `thigh` forward, the pedalling's angle f (the shader's
 * CROWD_POSE); saddle: a horse's splay (m), out all of it by the knee and no pedalling.
 */
export function astrideLeg(v, side, thigh, f = 0, saddle = 0) {
  const A = CROWD_ASTRIDE;
  const u = Math.min(1, Math.max(0, CROWD_FIG.hip - v[1]) / (CROWD_FIG.hip - A.kneeY));
  // (round the barrel: out fast from the hip, eased into the knee)
  const out = saddle > 0 ? saddle * u * (2 - u) : (A.splay * Math.max(0, CROWD_FIG.hip - v[1])) / CROWD_FIG.hip;
  let p = [v[0] + side * out, v[1], v[2]];
  const sw = saddle > 0 ? 0 : side * A.pedal * Math.sin(f);
  if (p[1] < A.kneeY) p = rotX(p, A.knee * thigh - (A.pedal ? 1.6 * sw : 0), A.kneeY);
  return rotX(p, -thigh + sw, CROWD_FIG.hip);
}

/** A stable seed from an id (a string or a number). */
export function seedOf(id) {
  if (typeof id === 'number') return id;
  let h = 0;
  for (const ch of String(id ?? '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

const CROWD_GLSL = `attribute float aPart; attribute float aZone; attribute vec3 iLegs; attribute vec3 iHead; attribute vec3 iSkin; attribute vec4 iWalk; attribute vec3 iExtra;
float crowdFlag(float b) { return mod(floor(iWalk.w / b), 2.0); }
uniform float uTime;
uniform float uTimePrev;
// the swing of a part (the legs about the hips, the arms against them about the shoulders), its pivot's height, at time t
vec2 crowdSwing(float t) {
  // astride a bike (the flag 512): the thighs forward by iWalk.z, pedalling in turn at iWalk.y; the arms to the bars
  if (mod(floor(iWalk.w / 512.0), 2.0) > 0.5) {
    float p = iWalk.y < 0.0 ? 0.0 : ${CROWD_ASTRIDE.pedal.toFixed(2)} * sin(iWalk.x + t * iWalk.y);
    if (aPart > 0.5 && aPart < 1.5) return vec2(-iWalk.z + p, ${CROWD_FIG.hip.toFixed(2)});
    if (aPart > 1.5 && aPart < 2.5) return vec2(-iWalk.z - p, ${CROWD_FIG.hip.toFixed(2)});
    if (aPart > 2.5 && aPart < 4.5) return vec2(${(-CROWD_ASTRIDE.arms).toFixed(2)}, ${CROWD_FIG.shoulder.toFixed(2)});
    return vec2(0.0);
  }
  // seated (the flag 4): the legs forward and down to the floor, the hands forward to his thighs or
  // a wheel, by how far down he is (iWalk.z)
  if (mod(floor(iWalk.w / 4.0), 2.0) > 0.5) {
    if (aPart > 0.5 && aPart < 2.5) return vec2(${(-CROWD_FIG_SIT.legs).toFixed(2)} * iWalk.z, ${CROWD_FIG.hip.toFixed(2)});
    if (aPart > 2.5 && aPart < 4.5) return vec2(${(-CROWD_FIG_SIT.arms).toFixed(2)} * iWalk.z, ${CROWD_FIG.shoulder.toFixed(2)});
    return vec2(0.0);
  }
  float s = iWalk.z * sin(iWalk.x + t * iWalk.y);
  // climbing: the arms up to the holds over his head, reaching in turn; the legs stepping under him
  if (mod(floor(iWalk.w / 8.0), 2.0) > 0.5) {
    if (aPart > 0.5 && aPart < 1.5) return vec2(-0.25 - max(s, 0.0), ${CROWD_FIG.hip.toFixed(2)});
    if (aPart > 1.5 && aPart < 2.5) return vec2(-0.25 - max(-s, 0.0), ${CROWD_FIG.hip.toFixed(2)});
    if (aPart > 2.5 && aPart < 3.5) return vec2(-2.75 + s, ${CROWD_FIG.shoulder.toFixed(2)});
    if (aPart > 3.5 && aPart < 4.5) return vec2(-2.75 - s, ${CROWD_FIG.shoulder.toFixed(2)});
    return vec2(0.0);
  }
  if (aPart > 0.5 && aPart < 1.5) return vec2(s, ${CROWD_FIG.hip.toFixed(2)});
  if (aPart > 1.5 && aPart < 2.5) return vec2(-s, ${CROWD_FIG.hip.toFixed(2)});
  if (aPart > 2.5 && aPart < 3.5) return vec2(-0.8 * s, ${CROWD_FIG.shoulder.toFixed(2)});
  if (aPart > 3.5 && aPart < 4.5) return vec2(0.8 * s, ${CROWD_FIG.shoulder.toFixed(2)});
  return vec2(0.0);
}
float crowdSaddle(float u) { return u * (2.0 - u); }
mat3 crowdRot(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
// astride: the knee's bend back (below it), by the thighs' angle and against the pedalling (astrideLeg)
float crowdKnee(float t) {
  if (mod(floor(iWalk.w / 512.0), 2.0) < 0.5 || aPart < 0.5 || aPart > 2.5) return 0.0;
  float sd = aPart < 1.5 ? 1.0 : -1.0;
  return ${CROWD_ASTRIDE.knee.toFixed(2)} * iWalk.z - (iWalk.y < 0.0 ? 0.0 : 1.6 * sd * ${CROWD_ASTRIDE.pedal.toFixed(2)} * sin(iWalk.x + t * iWalk.y));
}`;
// (what the look has not folded away: the shield, the hats, the coat's skirts; a hood: the head's cover
// larger, down over the nape)
const CROWD_POSE = `if (cKn != 0.0 || (crowdFlag(512.0) > 0.5 && aPart > 0.5 && aPart < 2.5)) {
  // (astride: the leg out to its side, more towards the foot; the shin bent back about the knee)
  // (on a saddle, iWalk.y its splay negated: all of it by the knee, the thighs round the horse's barrel)
  transformed.x += sign(transformed.x) * (iWalk.y < 0.0 ? -iWalk.y * crowdSaddle(clamp((${CROWD_FIG.hip.toFixed(2)} - transformed.y) / ${(CROWD_FIG.hip - CROWD_ASTRIDE.kneeY).toFixed(2)}, 0.0, 1.0)) : ${CROWD_ASTRIDE.splay.toFixed(2)} * max(0.0, ${CROWD_FIG.hip.toFixed(2)} - transformed.y) / ${CROWD_FIG.hip.toFixed(2)});
  if (transformed.y < ${CROWD_ASTRIDE.kneeY.toFixed(2)}) { transformed.y -= ${CROWD_ASTRIDE.kneeY.toFixed(2)}; transformed = crowdRot(cKn) * transformed; transformed.y += ${CROWD_ASTRIDE.kneeY.toFixed(2)}; }
}
if (aPart > 4.5 && aPart < 5.5 && crowdFlag(1.0) < 0.5) transformed *= 0.0;
if (aPart > 5.5 && aPart < 6.5 && crowdFlag(2.0) > 0.5) transformed = vec3(0.0, 1.62, -0.01) + (transformed - vec3(0.0, 1.62, -0.01)) * vec3(1.3, 1.45, 1.3);
// (his hair, no helmet, cap, hood or hat: close on his skull, not a dome wider than his head with its rim at his ears)
else if (aPart > 5.5 && aPart < 6.5 && crowdFlag(2048.0) + crowdFlag(32.0) + crowdFlag(64.0) < 0.5) transformed = vec3(0.0, 1.675, -0.01) + (transformed - vec3(0.0, 1.675, -0.01)) * vec3(0.9, 0.95, 0.94);
if (aPart > 6.5 && aPart < 7.5 && crowdFlag(32.0) < 0.5) transformed *= 0.0;
if (aPart > 7.5 && aPart < 8.5 && crowdFlag(64.0) < 0.5) transformed *= 0.0;
if (aPart > 8.5 && aPart < 9.5 && crowdFlag(128.0) < 0.5) transformed *= 0.0;
if (aPart > 9.5 && crowdFlag(1024.0) < 0.5) transformed *= 0.0;
transformed.y -= cSw.y;
transformed = crowdRot(cSw.x) * transformed;
transformed.y += cSw.y;`;
// (the velocity's: the same pose at the last frame's clock into velPrev, the rest as it was; WP-TAA4)
const CROWD_POSE_PREV = `#ifdef VEL_ON
{
  vec3 cNow = transformed;
  vec2 cSw = crowdSwing(uTimePrev);
  float cKn = crowdKnee(uTimePrev);
${CROWD_POSE}
  velPrev = transformed;
  transformed = cNow;
}
#endif`;
// the plain one: the calves his trousers, or white stockings; the seaman's: bare (his skin), or
// stockings and black shoes; the waistcoat or the kerchief its own colour; the eyes dark
const SAILOR_COLOR = `float cBare = crowdFlag(16.0);
vColor.xyz = aZone < 0.5 ? instanceColor.xyz : aZone < 1.5 ? iLegs : aZone < 2.5 ? iSkin : aZone < 3.5 ? iHead : aZone < 5.5 ? mix(vec3(0.025), iSkin, cBare) : aZone < 6.5 ? mix(vec3(0.62, 0.6, 0.55), iSkin, cBare) : aZone < 7.5 ? iExtra : aZone < 8.5 ? vec3(0.02) : mix(iSkin, instanceColor.xyz, crowdFlag(128.0));`;
const CROWD_COLOR = `vColor.xyz = aZone < 0.5 ? instanceColor.xyz : aZone < 1.5 ? iLegs : aZone < 2.5 ? iSkin : aZone < 3.5 ? iHead : aZone < 4.5 ? vec3(0.55, 0.64, 0.72) : aZone < 5.5 ? vec3(0.03) : aZone < 6.5 ? mix(iLegs, vec3(0.62, 0.6, 0.55), crowdFlag(256.0)) : aZone < 7.5 ? iExtra : vec3(0.02);`;
