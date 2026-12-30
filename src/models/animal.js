/**
 * Wild and not so wild animals (cats and their kin, squirrels, rabbits, mice, snakes, birds):
 * creatures, not voxels, as the working dog is (models/dog.js). sim/animals.js gives them their
 * senses, their fears and their days (wandering, grazing, resting, grooming; fleeing a man, up a
 * tree, to cover, into the nest; a tiger set to hunt stalks from downwind; a viper rises and
 * strikes; a flock lifts off and wheels round); render/animals.js draws them in fur, in scales and
 * in feathers, with their gaits.
 *  species    house cat, tiger, leopard, lion, red/grey squirrel, rabbit; a mouse (a house mouse, a
 *             wood mouse); a snake (an adder, a grass snake); a bird (a crow, a gull, a pigeon, a
 *             buzzard)
 *  coat       the cat's (tabby, black, ginger, white), the squirrel's (red, grey), the mouse's,
 *             the adder's; auto: the species' own (a tiger's orange with black stripes and a white belly)
 *  count      how many, scattered round where the object stands (a flock of birds: up to 24)
 *  range      the radius (m) they wander in
 *  hunts      (the big cats) stalks and takes a man: from downwind, a charge, a pounce, a bite;
 *             unless something scares it off (fire, a torch, a shot, a shout, a wound: sim/fear.js)
 *  hunger     (a hunter) the hungrier, the bolder
 *  aloft      (the birds) in the air from the start (auto: a buzzard soars)
 *  males      (a herd) auto: its first a stag (antlers), a ram (curled horns), a billy (long horns, a long beard), a tusker (tusks)
 *  tack       (a horse) saddled and bridled: you ride it (E by it: player/horseRide.js, ai/riding.js)
 * The hoofed (red deer, wild boar, horses, cattle, sheep, goats) and the red fox: render/beasts.js draws
 * them, sim/herds.js gives them their days (grazing in a herd, fleeing in one, a boar's charge, a
 * fox's hunt).
 */
import { parkMiller } from '../sim/rng.js';
import GOAT from '../files/rules/goat.json' with { type: 'json' };
import BIRDS from '../files/rules/birds.json' with { type: 'json' };
import { ENTRY_COAT_COLOURS } from '../files/coatColours.js';
import TACK from '../files/rules/animalTack.json' with { type: 'json' };
import { tackParam, rides } from '../sim/animalTack.js';
// the coats: base, stripe (or spot), belly; pattern 0 plain, 1 tabby (mackerel), 2 tiger stripes, 3 rosettes; the mice's tail
// (its bare tail and ears); the snakes' scales (render/animals.js snakeMaterial: pattern 4 a viper's zigzag, 5 a grass
// snake's bars, mane its collar); the plumages (render/animals.js featherMaterial: base the back and the upper wing, stripe
// the dark, belly the underside, mane the accent; its beak, legs, eye; 10-13); the hoofed and the fox (render/beasts.js:
// base the coat, stripe its dark, belly the pale underside, mane the accent; 20 plain, 21 patches, 22 dapples, 23 an
// elephant's hide). Their colours (linear, as the renderer takes them) are in the creatures' 📦 library entries beside
// their coats (WP-COATS2: coats.<coat>.colours, read through src/files/coatColours.js); where no entry has a coat's,
// its rules file's (the goats' breeds: goat.json; the magpie, the mallard and the cock: birds.json), below.
export const COATS = { ...ENTRY_COAT_COLOURS };
/**
 * The species: kind (feline, squirrel, rabbit, mouse, snake, bird: its body and its gaits),
 * shoulder height (m), mass, fur length (m), gaits (m/s: walk, trot, run), its senses (sight m,
 * hearing × a man's, nose 0..1 for smellRange), at what distance from a man it flees (fleeAt;
 * alertAt it has noticed him) and how (hide: a cat keeps its distance or hides; tree: a squirrel
 * goes up one; cover: a rabbit zigzags to it, a snake slithers off into it; nest: a mouse into its
 * nest; fly: a bird lifts off; away: it just goes), how high it can jump up onto something (m).
 * waterShy: afraid of water: the deepest (m) it sets a foot in (sim/waterShy.js: its goals and ways dry, it
 * flees along a bank and stops at the edge); none: it wades and swims (a tiger, a deer, a horse, an elephant).
 * foot: the animal's bare foot, [length, width] m (a hoof or a paw: footOfSpecies; its prints on soft
 * ground, sim/groundMarks.js): its own size, with its mass (kg) and size scaling the print (barefoot: no
 * shoe, no tread; sim/animals.js, sim/groundMarks.js footfall). footSole: 'paw' for a round foot (an elephant).
 */
export const SPECIES = {
  cat: { label: 'House cat', kind: 'feline', shoulder: 0.25, kg: 4.5, foot: [0.045, 0.04], fur: 0.01, coats: ['tabby', 'black', 'ginger', 'white'], gaits: { walk: 0.9, trot: 2.2, run: 8 }, sight: 30, hear: 1.6, nose: 0.5, alertAt: 14, fleeAt: 7, flee: 'hide', jump: 1.5, calm: 20, waterShy: 0.06 },
  // (courage: what a threat must weigh to turn it from its prey, sim/fear.js predatorThreat; hungrier bolder, hurt less)
  tiger: { label: 'Tiger', kind: 'feline', shoulder: 1.0, kg: 220, foot: [0.18, 0.16], fur: 0.014, coats: ['tiger'], gaits: { walk: 1.6, trot: 4.5, run: 15 }, sight: 50, hear: 1.6, nose: 0.7, alertAt: 30, fleeAt: 15, flee: 'away', jump: 0.9, calm: 30, bite: 45, courage: 1.0 },
  leopard: { label: 'Leopard', kind: 'feline', shoulder: 0.65, kg: 60, foot: [0.11, 0.1], fur: 0.01, coats: ['leopard'], gaits: { walk: 1.4, trot: 4, run: 16 }, sight: 50, hear: 1.6, nose: 0.7, alertAt: 30, fleeAt: 15, flee: 'away', jump: 1.2, calm: 30, bite: 30, courage: 0.8, waterShy: 0.35 },
  lion: { label: 'Lion (male, maned)', kind: 'feline', shoulder: 1.1, kg: 190, foot: [0.17, 0.15], fur: 0.012, coats: ['lion'], gaits: { walk: 1.6, trot: 4.5, run: 14 }, sight: 50, hear: 1.5, nose: 0.6, alertAt: 30, fleeAt: 15, flee: 'away', jump: 0.9, calm: 30, bite: 45, courage: 1.1, waterShy: 0.4 },
  squirrel: { label: 'Squirrel', kind: 'squirrel', shoulder: 0.09, kg: 0.3, fur: 0.008, coats: ['red', 'grey'], gaits: { walk: 0.6, trot: 1.5, run: 5 }, sight: 25, hear: 1.4, nose: 0.4, alertAt: 16, fleeAt: 10, flee: 'tree', jump: 0.5, calm: 18, waterShy: 0.03 },
  rabbit: { label: 'Rabbit', kind: 'rabbit', shoulder: 0.16, kg: 1.8, foot: [0.06, 0.04], fur: 0.01, coats: ['agouti'], gaits: { walk: 0.8, trot: 2, run: 9 }, sight: 35, hear: 1.8, nose: 0.6, alertAt: 22, fleeAt: 12, flee: 'cover', jump: 0.3, calm: 25, waterShy: 0.05 },
  // a mouse: quick and small; it keeps to the walls and to cover, darts and freezes; frightened, into its nest (home)
  mouse: { label: 'Mouse', kind: 'mouse', shoulder: 0.03, kg: 0.02, fur: 0.004, coats: ['houseMouse', 'woodMouse'], gaits: { walk: 0.25, trot: 0.8, run: 2.6 }, sight: 8, hear: 2.2, nose: 0.5, alertAt: 7, fleeAt: 4, flee: 'nest', jump: 0.2, calm: 14, waterShy: 0.02 },
  // the snakes (length, radius m): they feel a man's footsteps (alertAt) and slither off; a viper a
  // man has come too close to (strikeAt) coils, rises and strikes (reach) but never follows him
  adder: { label: 'Adder (viper)', kind: 'snake', shoulder: 0.04, kg: 0.15, length: 0.65, radius: 0.019, coats: ['adder', 'adderBrown'], gaits: { walk: 0.12, trot: 0.3, run: 0.6 }, sight: 6, hear: 1, nose: 0.3, alertAt: 5, fleeAt: 3, strikeAt: 1.5, reach: 1.1, venom: 18, flee: 'cover', jump: 0, calm: 12 },
  grassSnake: { label: 'Grass snake', kind: 'snake', shoulder: 0.04, kg: 0.25, length: 1.0, radius: 0.02, coats: ['grassSnake'], gaits: { walk: 0.15, trot: 0.5, run: 1.3 }, sight: 8, hear: 1, nose: 0.3, alertAt: 7, fleeAt: 5, flee: 'cover', jump: 0, calm: 14 },
  // the birds (length, span m; fly: cruising speed m/s; flap: wingbeats a second; glides: how much
  // of its flight it glides; soars: rides the thermals in circles; perches: how often it settles up
  // high, on a wall, a roof, a branch): they walk (or hop) on the ground, lift off together at a
  // fright and wheel round before settling elsewhere
  crow: { label: 'Crow', kind: 'bird', shoulder: 0.2, kg: 0.5, length: 0.47, span: 0.95, coats: ['crow'], gaits: { walk: 0.6, trot: 1.3, run: 2.2 }, fly: 11, flap: 3.6, glides: 0.25, sight: 60, hear: 1.6, nose: 0.1, alertAt: 24, fleeAt: 13, flee: 'fly', jump: 0, calm: 20, perches: 0.45, hops: true },
  gull: { label: 'Gull', kind: 'bird', shoulder: 0.25, kg: 1.0, length: 0.6, span: 1.4, coats: ['gull'], gaits: { walk: 0.7, trot: 1.2, run: 2.4 }, fly: 10, flap: 2.6, glides: 0.6, sight: 60, hear: 1.4, nose: 0.1, alertAt: 18, fleeAt: 9, flee: 'fly', jump: 0, calm: 18, perches: 0.55 },
  pigeon: { label: 'Pigeon', kind: 'bird', shoulder: 0.15, kg: 0.33, length: 0.32, span: 0.65, coats: ['pigeon'], gaits: { walk: 0.5, trot: 0.9, run: 1.6 }, fly: 12, flap: 5.5, glides: 0.15, sight: 40, hear: 1.5, nose: 0.1, alertAt: 10, fleeAt: 5, flee: 'fly', jump: 0, calm: 12, perches: 0.4 },
  // the hoofed (kind ungulate: render/beasts.js their bodies, sim/herds.js their days) and the fox:
  // their gaits walk, trot, canter, gallop (run); a herd (the animals of one object) grazes together
  // and flees together (flee 'herd': fleeTo m from the fright, herdR the herd's spread); a boar
  // charges a man who corners it, or when wounded (chargeAt m, gore its tusks' harm); a fox hunts
  // mice and rabbits and slips off from people into cover. step: how high a step it takes (m);
  // male: the first of a herd a stag (antlers), a ram (horns), a tusker; rideable: a horse with its tack
  deer: { label: 'Red deer (a herd: a stag and hinds)', kind: 'ungulate', body: 'deer', shoulder: 1.15, kg: 120, foot: [0.085, 0.065], fur: 0.007, coats: ['redDeer'], gaits: { walk: 1.3, trot: 3.2, canter: 7, run: 14 }, sight: 70, hear: 2.2, nose: 1.0, alertAt: 55, fleeAt: 35, flee: 'herd', fleeTo: 90, herdR: 7, jump: 0.6, step: 0.6, calm: 45, male: 'stag' },
  boar: { label: 'Wild boar (a sounder)', kind: 'ungulate', body: 'boar', shoulder: 0.85, kg: 90, foot: [0.08, 0.065], fur: 0.03, coats: ['boar'], gaits: { walk: 1.0, trot: 2.6, canter: 5, run: 10 }, sight: 25, hear: 2, nose: 1.2, alertAt: 30, fleeAt: 16, flee: 'herd', fleeTo: 50, herdR: 6, chargeAt: 5, gore: 28, jump: 0.5, step: 0.55, calm: 35, male: 'tusker' },
  fox: { label: 'Red fox', kind: 'fox', body: 'fox', shoulder: 0.38, kg: 7, foot: [0.055, 0.048], fur: 0.022, coats: ['fox'], gaits: { walk: 0.9, trot: 2.6, canter: 5, run: 12 }, sight: 40, hear: 2.5, nose: 1.0, alertAt: 45, fleeAt: 28, flee: 'cover', jump: 1.0, step: 0.55, calm: 40 },
  horse: { label: 'Horse', kind: 'ungulate', body: 'horse', shoulder: 1.6, kg: 500, foot: [0.12, 0.115], fur: 0.005, coats: ['bay', 'chestnut', 'dappleGrey', 'blackHorse'], gaits: { walk: 1.6, trot: 3.6, canter: 6.5, run: 14 }, sight: 60, hear: 2, nose: 0.8, alertAt: 28, fleeAt: 14, flee: 'herd', fleeTo: 50, herdR: 8, jump: 0.7, step: 0.6, calm: 30, rideable: true, riderFleeAt: 4 },
  cattle: { label: 'Cattle (cows)', kind: 'ungulate', body: 'cattle', shoulder: 1.4, kg: 650, foot: [0.125, 0.105], fur: 0.007, coats: ['holstein', 'hereford', 'brownCow'], gaits: { walk: 1.1, trot: 2.6, canter: 5, run: 8 }, sight: 40, hear: 1.6, nose: 0.8, alertAt: 14, fleeAt: 6, flee: 'herd', fleeTo: 28, herdR: 9, jump: 0.3, step: 0.55, calm: 25 },
  sheep: { label: 'Sheep (a flock)', kind: 'ungulate', body: 'sheep', shoulder: 0.75, kg: 70, foot: [0.065, 0.055], fur: 0.03, coats: ['sheepWhite', 'sheepBlackFace'], gaits: { walk: 1.0, trot: 2.4, canter: 4.5, run: 8 }, sight: 40, hear: 1.8, nose: 0.6, alertAt: 20, fleeAt: 10, flee: 'herd', fleeTo: 32, herdR: 4, jump: 0.5, step: 0.5, calm: 25, male: 'ram', waterShy: 0.25 },
  // a war elephant (Hannibal's: a forest elephant's build): it walks and ambles, its trunk to the
  // grass and up to its mouth, its ears fanning; it trumpets; fire panics it (with riders: amok, sim/mounts.js)
  elephant: { label: 'Elephant (a war elephant)', kind: 'ungulate', body: 'elephant', shoulder: 2.8, kg: 4500, foot: [0.46, 0.46], footSole: 'paw', fur: 0.0015, coats: ['elephant'], gaits: { walk: 1.5, trot: 2.5, run: 5.5 }, sight: 30, hear: 2.5, nose: 1.3, alertAt: 30, fleeAt: 12, flee: 'herd', fleeTo: 60, herdR: 9, jump: 0, step: 0.6, calm: 40, trumpets: true },
  // a golden eagle: soars on the thermals over the mountains and the cliffs, perches on high rocks and
  // dead trees, keeps to its nest (nest: an eyrie of sticks where it is set); stoops on a rabbit in the
  // open (or a fish at the water's top: sim/animals.js eaglePrey) and eats it where it took it
  eagle: { label: 'Golden eagle', kind: 'bird', shoulder: 0.35, kg: 4.5, length: 0.85, span: 2.1, coats: ['goldenEagle'], gaits: { walk: 0.6, trot: 1.2, run: 2 }, fly: 13, flap: 2.0, glides: 0.85, soars: true, hunter: true, sight: 120, hear: 1.3, nose: 0.1, alertAt: 50, fleeAt: 30, flee: 'fly', jump: 0, calm: 40, perches: 0.95 },
  // the goats (WP-GOAT): a herd of a billy and nannies, coarse-haired, bearded, horned; they graze, browse shrubs and
  // low branches (up on their hind legs to reach) and climb onto rocks, walls and ledges (sim/herds.js). Their numbers
  // and their breeds' coats: src/files/rules/goat.json
  goat: GOAT.species,
  buzzard: { label: 'Buzzard', kind: 'bird', shoulder: 0.25, kg: 0.9, length: 0.54, span: 1.22, coats: ['buzzard'], gaits: { walk: 0.5, trot: 1.1, run: 2 }, fly: 11, flap: 2.8, glides: 0.8, soars: true, sight: 90, hear: 1.3, nose: 0.1, alertAt: 40, fleeAt: 25, flee: 'fly', jump: 0, calm: 30, perches: 0.9 },
};
/**
 * A species' bare foot for its prints (sim/groundMarks.js beastFoot): a hoof (the hoofed) or a paw
 * (cats, foxes, rabbits, apes, an elephant's round foot), its own length and width (foot: [L, W] m at
 * its own size 1), scaled by size (its mass, kg, scales with size³).
 */
export function footOfSpecies(S, size = 1) {
  const sole = S?.footSole ?? (S?.kind === 'ungulate' ? 'hoof' : 'paw');
  const L = S?.foot?.[0] ?? (sole === 'hoof' ? 0.09 : 0.08);
  return { sole, L, W: S?.foot?.[1] ?? L * (sole === 'hoof' ? 0.82 : 0.88), size };
}
// the forests' songbirds (a robin, a great tit, a chaffinch): small, quick, high in the trees; a
// flock flits from crown to crown every half minute or so (moves: s between, at least and more);
// their song: sim/forestLife.js. (Their colours linear, as the renderer takes them: a robin's brown back
// and orange breast, not the washed-out pastel of sRGB values.)
SPECIES.songbird = { label: 'Songbird (robin, great tit, chaffinch)', kind: 'bird', shoulder: 0.06, kg: 0.02, length: 0.14, span: 0.24, coats: ['robin', 'greatTit', 'chaffinch'], gaits: { walk: 0.3, trot: 0.6, run: 1.0 }, fly: 8, flap: 14, glides: 0.05, sight: 25, hear: 1.6, nose: 0.05, alertAt: 9, fleeAt: 5, flee: 'fly', jump: 0, calm: 10, perches: 0.95, hops: true, moves: [14, 26] };
// a starling (a group's flock: ai/groups.js, a murmuration): glossy black with pale speckles, quick wingbeats, in flocks
SPECIES.starling = { label: 'Starling (a flock)', kind: 'bird', shoulder: 0.08, kg: 0.08, length: 0.21, span: 0.38, coats: ['starling'], gaits: { walk: 0.5, trot: 0.9, run: 1.4 }, fly: 13, flap: 10, glides: 0.1, sight: 30, hear: 1.5, nose: 0.05, alertAt: 14, fleeAt: 7, flee: 'fly', jump: 0, calm: 12, perches: 0.6 };
// the night's birds and a summer visitor (their days and years: sim/animalLife.js RHYTHMS): a tawny owl
// (hunts and hoots at night, sleeps on its branch by day), a noctule bat (out at dusk and through the
// night, in its roost by day, hibernating through the winter), a swallow (here from April to October,
// away in Africa for the winter)
SPECIES.owl = { label: 'Tawny owl (by night)', kind: 'bird', shoulder: 0.2, kg: 0.45, length: 0.38, span: 0.95, coats: ['tawnyOwl'], gaits: { walk: 0.3, trot: 0.6, run: 1.0 }, fly: 9, flap: 3, glides: 0.45, sight: 60, hear: 3, nose: 0.05, alertAt: 15, fleeAt: 8, flee: 'fly', jump: 0, calm: 20, perches: 0.98 };
SPECIES.bat = { label: 'Noctule bat (dusk and night)', kind: 'bird', shoulder: 0.03, kg: 0.03, length: 0.08, span: 0.36, coats: ['noctule'], gaits: { walk: 0.1, trot: 0.2, run: 0.3 }, fly: 10, flap: 9, glides: 0.05, sight: 15, hear: 3, nose: 0.1, alertAt: 6, fleeAt: 3, flee: 'fly', jump: 0, calm: 6, perches: 0.95, moves: [3, 8] };
SPECIES.swallow = { label: 'Swallow (summer)', kind: 'bird', shoulder: 0.05, kg: 0.02, length: 0.18, span: 0.33, coats: ['swallow'], gaits: { walk: 0.2, trot: 0.4, run: 0.6 }, fly: 11, flap: 7, glides: 0.3, sight: 30, hear: 1.5, nose: 0.05, alertAt: 8, fleeAt: 4, flee: 'fly', jump: 0, calm: 8, perches: 0.7, moves: [8, 16] };
// poultry (PLAN3 FK): a farmyard's hens and their cock (the first of a flock: males auto), scratching and pecking
// about the yard; they do not fly off at a fright but run, wings flapping (grounded: sim/animals.js), and roost at
// night. A hen's warm brown, her hackles gold-edged; the cock's red-brown and gold, his breast and his sickles
// glossy green-black (render/feathers.js plumageOf)
SPECIES.chicken = { label: 'Chickens (hens and a cock)', kind: 'bird', shoulder: 0.32, kg: 2.2, length: 0.45, span: 0.75, coats: ['hen'], maleCoat: 'rooster', male: 'cock', grounded: true, gaits: { walk: 0.5, trot: 1.2, run: 3.2 }, fly: 5, flap: 6, glides: 0.05, sight: 30, hear: 1.5, nose: 0.1, alertAt: 8, fleeAt: 3.5, flee: 'away', jump: 0.6, calm: 10, perches: 0 };
// the magpie and the mallard (WP-BIRDS3, AAA-11): their numbers, coats and bodies in src/files/rules/birds.json (a magpie on
// the crow's figure with its long graduated tail; the mallard on the gull's, its drakes half the flock, afloat on water:
// swims; render/feathers.js plumageOf their sheen: the magpie's blue-green wings and tail, the drake's green head)
for (const [k, c] of Object.entries(BIRDS.coats)) COATS[k] ??= c;
for (const [k, S] of Object.entries(BIRDS.species)) SPECIES[k] = S;
// (the goats' breeds: src/files/rules/goat.json coats; their labels and markings with them, render/beasts.js's figure made with them)
for (const [k, c] of Object.entries(GOAT.coats)) if (k !== 'about') COATS[k] ??= c;
const COAT_OPTIONS = ['auto', 'tabby', 'black', 'ginger', 'white', 'red', 'grey', 'houseMouse', 'woodMouse', 'adder', 'adderBrown', 'bay', 'chestnut', 'dappleGrey', 'blackHorse', 'holstein', 'hereford', 'brownCow', 'sheepWhite', 'sheepBlackFace', ...GOAT.species.coats];

const rng = (seed) => parkMiller(seed);
/** A bird's moult as the object sets it (none: -1, else how far through it, 0..1). */
const MOULT_SET = { none: -1, early: 0.25, mid: 0.5, late: 0.75 };

export default {
  label: 'Animal (cats, squirrels, rabbits, mice, snakes, birds; deer, boar, fox, horses, cattle, sheep, goats)',
  params: {
    species: { value: 'cat', options: Object.keys(SPECIES), label: 'Species' },
    coat: { value: 'auto', options: COAT_OPTIONS, label: 'Coat (a cat’s: tabby, black, ginger, white; a squirrel’s: red, grey; a mouse’s; an adder’s)' },
    count: { value: 1, min: 1, max: 24, step: 1, label: 'How many (a flock of birds: up to 24)' },
    range: { value: 12, min: 2, max: 60, step: 1, label: 'Range (m: the radius they wander in)' },
    size: { value: 1, min: 0.7, max: 1.3, step: 0.05, label: 'Size (× the species’)' },
    hunts: { value: false, label: 'Hunts (tiger, leopard, lion: stalks a man from downwind and takes him)' },
    hunger: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Hunger (a hunter: the hungrier, the bolder; fire, a shot, a shout drive it off the less)' },
    aloft: { value: 'auto', options: ['auto', 'yes', 'no'], label: 'Aloft (birds: in the air from the start; auto: a buzzard soars)' },
    males: { value: 'auto', options: ['auto', 'none', 'all'], label: 'Males (a herd’s: auto its first a stag with antlers, a ram with horns, a tusker)' },
    tack: { value: false, label: 'Saddled (a horse: saddle and bridle; E by it to ride)' },
    kit: { value: '', label: 'Tack (a horse: saddle, bridle, reins, saddlebags, barding or caparison; empty: by Saddled; FEAT-461, FEAT-465)', group: 'Tack' },
    lead: { value: 'auto', options: ['auto', 'post', 'loose'], label: 'Its reins (auto: in its rider’s hands; led on foot, in its handler’s hand; else on its neck; post: tied to a post in front of it)', group: 'Tack' },
    perched: { value: false, label: 'Perched (a bird: stays on what it is set on, a rock, a post, a stump, preening and looking round, until something frightens it)' },
    nest: { value: false, label: 'Nest (an eagle: its eyrie of sticks where it is set)' },
    dead: { value: false, label: 'Dead (a carcass on its side: the flies come to it, sim/insects.js)' },
    moult: { value: 'auto', options: ['auto', 'none', 'early', 'mid', 'late'], label: 'Moult (birds: auto by the season and each bird’s own; or set: its gaps in the wings, the tail and the body, sim/featherMoult.js)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed (where they start)' },
    body: { value: '', label: 'Body: a rigged 📦 object (its id; a camel made from a photo), moving as the species does (empty: the species’ own)' },
  },
  build(p) {
    const sp = SPECIES[p.species] ? p.species : 'cat';
    const S = SPECIES[sp];
    const R = rng(p.seed ?? 1);
    const n = Math.max(1, Math.round(p.count ?? 1));
    const range = p.range ?? 12;
    const animals = [];
    for (let k = 0; k < n; k++) {
      // the first where the object stands; the rest scattered within a third of the range (a flock close together)
      const a = R() * Math.PI * 2, r = k === 0 ? 0 : (0.3 + 0.7 * R()) * Math.min(range * 0.35, S.kind === 'bird' ? 1 + n * 0.25 : S.herdR ? S.herdR * (0.6 + 0.08 * n) : Infinity);
      const coat = p.coat && p.coat !== 'auto' && S.coats.includes(p.coat) ? p.coat : S.coats[k === 0 ? 0 : Math.floor(R() * S.coats.length)];
      const size = (p.size ?? 1) * (0.92 + 0.16 * R());
      const an = { p: [Math.cos(a) * r, 0, Math.sin(a) * r], home: [0, 0, 0], yaw: R() * Math.PI * 2, species: sp, coat, size, range, hunts: !!p.hunts && S.kind === 'feline' && sp !== 'cat', hunger: (p.hunger ?? 0.5) * (0.9 + 0.2 * R()), health: Math.round(10 + S.kg * 1.5), kg: S.kg * size ** 3, seed: R(), ...(p.groom && k === 0 ? { groom: p.groom } : {}), ...(p.body && S.kind === 'ungulate' ? { meshId: String(p.body) } : {}), ...(p.trackOwn && typeof p.trackOwn === 'object' ? { tracking: { ...p.trackOwn } } : {}) };
      if (S.kind === 'bird' && (p.aloft === 'yes' || ((p.aloft ?? 'auto') === 'auto' && S.soars))) an.aloft = true;
      // (a soaring bird set down on purpose stays perched a minute or two before it goes up: sim/animals.js)
      else if (S.soars && p.aloft === 'no') an.landed = 60 + 60 * R();
      if (S.kind === 'bird' && p.perched && !an.aloft) an.perch = 'set';
      // (a flock of pairs, maleShare: every other one a male, a mallard's drakes)
      if (S.male && (p.males === 'all' || ((p.males ?? 'auto') === 'auto' && (k === 0 || (S.maleShare > 0 && k % Math.max(1, Math.round(1 / S.maleShare)) === 0))))) an.male = true;
      // (a bird's moult set on the object: none, or how far through it; auto: sim/animalLife.js by the season)
      if (S.kind === 'bird' && p.moult && p.moult !== 'auto') an.moultSet = MOULT_SET[p.moult] ?? null;
      if (an.male && S.maleCoat && !(p.coat && p.coat !== 'auto' && S.coats.includes(p.coat))) an.coat = S.maleCoat;
      if (S.rideable && p.tack) an.tack = true;
      // (its tack: the kit's words as gear, sim/animalTack.js; saddled: rideable)
      const gear = p.gear && typeof p.gear === 'object' ? p.gear : tackParam(p.kit, p.lead);
      if (gear && TACK.kinds.horse.species.includes(sp)) {
        an.gear = gear;
        if (S.rideable) an.tack = rides(an) || undefined;
        if (!an.tack) delete an.tack;
      }
      if (p.dead) Object.assign(an, { dead: true, health: 0, anim: 'lie', speed: 0, aloft: false });
      animals.push(an);
    }
    // an eagle's eyrie: a ring of sticks, a bed of them
    const prims = [];
    if (p.nest && S.hunter) {
      const wood = { material: 'wood', moisture: 0.15, color: [0.36, 0.27, 0.17] };
      for (let k = 0; k < 10; k++) {
        const a0 = (k / 10) * Math.PI * 2, a1 = a0 + 1.1;
        prims.push({ shape: 'cylinder', a: [Math.cos(a0) * 0.75, 0.15 + (k % 3) * 0.08, Math.sin(a0) * 0.75], b: [Math.cos(a1) * 0.75, 0.2 + (k % 2) * 0.1, Math.sin(a1) * 0.75], r: 0.06, ...wood });
      }
      prims.push({ shape: 'cylinder', a: [0, 0, 0], b: [0, 0.14, 0], r: 0.7, ...wood });
      for (const an of animals) (an.p[1] = 0.35), (an.home = [0, 0.35, 0]);
    }
    // (tied: the first one's reins to a wooden post in front of it, src/files/rules/animalTack.json post.horse)
    const A0 = animals[0];
    if (A0?.gear?.lead === 'post' && A0.gear.tack?.includes('reins')) {
      const P = TACK.post.horse;
      A0.yaw = 0;
      prims.push({ shape: 'cylinder', a: P.at, b: [P.at[0], P.at[1] + P.h, P.at[2]], r: P.r, material: 'wood', moisture: 0.15, color: [0.42, 0.31, 0.2], anchored: true });
      A0.tieAt = [P.at[0], P.at[1] + P.ring, P.at[2]];
    }
    return { prims, animals };
  },
};
