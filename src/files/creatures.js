/**
 * The creatures' tables (FEAT-200, WP-MODELFILES4B: what library/models/animal.json, library/models/dog.json and library/models/seaLife.json held,
 * read by some 50 modules of sim/, render/, ai/, rig/ and the editor; their placements are model files now,
 * public/library/models/animal.json, dog.json, seaLife.json): the numbers in rules files, put together here.
 *
 *   SPECIES        the animals' species (src/files/rules/species.json; the goat's src/files/rules/goat.json; the magpie's
 *                  and the mallard's src/files/rules/birds.json, after them): kind, sizes, gaits, senses, how it flees
 *   COATS          the coats' colours (their creatures' 📦 library entries, src/files/coatColours.js; where no entry has
 *                  a coat's, its rules file's: birds.json, goat.json): base, stripe (or spot), belly, pattern (0 plain,
 *                  1 tabby, 2 tiger stripes, 3 rosettes; 4/5 a snake's; 10-13 a plumage's; 20-23 a hoofed one's) …
 *   COAT_OPTIONS   the coats an animal's placement may pick (auto: its species' own)
 *   footOfSpecies(S, size)   a species' bare foot for its prints (sim/groundMarks.js beastFoot)
 *   BREEDS         the working dogs' breeds (src/files/rules/dogBreeds.json)
 *   SEA_SPECIES, SEA_PLANTS, SEA_KINDS   the sea's creatures, its plants and what each kind of water holds
 *                  (src/files/rules/seaLife.json)
 *
 * Pure: no three.js, no DOM.
 */
import SPECIES_FILE from './rules/species.json' with { type: 'json' };
import GOAT from './rules/goat.json' with { type: 'json' };
import BIRDS from './rules/birds.json' with { type: 'json' };
import DOGS from './rules/dogBreeds.json' with { type: 'json' };
import SEA from './rules/seaLife.json' with { type: 'json' };
import { ENTRY_COAT_COLOURS } from './coatColours.js';

export const COATS = { ...ENTRY_COAT_COLOURS };

export const SPECIES = { ...SPECIES_FILE.species, goat: GOAT.species };
for (const [k, c] of Object.entries(BIRDS.coats)) COATS[k] ??= c;
for (const [k, S] of Object.entries(BIRDS.species)) SPECIES[k] = S;
// (the goats' breeds: src/files/rules/goat.json coats; their labels and markings with them, render/beasts.js's figure made with them)
for (const [k, c] of Object.entries(GOAT.coats)) if (k !== 'about') COATS[k] ??= c;

/** The coats an animal's placement may pick (library/models/animal.json: optionsFrom 'animalCoats'). */
export const COAT_OPTIONS = ['auto', 'tabby', 'black', 'ginger', 'white', 'red', 'grey', 'houseMouse', 'woodMouse', 'adder', 'adderBrown', 'bay', 'chestnut', 'dappleGrey', 'blackHorse', 'holstein', 'hereford', 'brownCow', 'sheepWhite', 'sheepBlackFace', ...GOAT.species.coats];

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

/** The working dogs' breeds. */
export const BREEDS = DOGS.breeds;

/** The sea's creatures, its plants, and what each kind of water holds (per 100 m² of water, or a count). */
export const SEA_SPECIES = SEA.species;
export const SEA_PLANTS = SEA.plants;
export const SEA_KINDS = SEA.kinds;
