/**
 * The coats' colours (WP-COATS2, FEAT-275): what the coat shaders draw a creature's coat with (base, stripe, belly,
 * pattern; mane, tail; a bird's beak, legs, eye; linear rgb), kept in its creature's 📦 library entry beside the coat's
 * groom, not in code:
 *
 *   public/library/objects/creatures/<group>/<name>/entry.json
 *     coats.<coat>.colours   { base, stripe, belly, pattern, mane?, tail?, beak?, legs?, eye? } (pattern: library/models/animal.json
 *                            COATS' numbers: 0 plain, 1 tabby, 2 tiger stripes, 3 rosettes, 4/5 a snake's, 10-13 a
 *                            plumage's, 20-23 a hoofed one's)
 *
 *   ENTRY_COAT_COLOURS          { coat: colours } of every entry below (library/models/animal.json COATS reads it, at load: the
 *                               renderers read COATS as they draw, so the entries are imported, not fetched)
 *   coatColoursOf(entries)      the same from entries in hand (the first entry naming a coat has it; a coat without
 *                               colours none)
 *   COAT_COLOUR_ENTRIES         the ids of the entries read (a test checks every creature entry with colours is one)
 *
 * A coat no entry has the colours of (the goats' breeds and the birds of WP-BIRDS3: src/files/rules/goat.json and
 * birds.json coats; the cock's, the chickens' entry having the hen's coat only) keeps those (library/models/animal.json).
 * Only files/ imports public/ (test/srcLayout.test.js).
 */
import { isCoatColours } from './creatureCoats.js';
import Adder from '../../public/library/objects/creatures/animals/adder/entry.json' with { type: 'json' };
import Bat from '../../public/library/objects/creatures/animals/bat/entry.json' with { type: 'json' };
import Boar from '../../public/library/objects/creatures/animals/boar/entry.json' with { type: 'json' };
import Cat from '../../public/library/objects/creatures/animals/cat/entry.json' with { type: 'json' };
import Cattle from '../../public/library/objects/creatures/animals/cattle/entry.json' with { type: 'json' };
import Deer from '../../public/library/objects/creatures/animals/deer/entry.json' with { type: 'json' };
import Elephant from '../../public/library/objects/creatures/animals/elephant/entry.json' with { type: 'json' };
import Fox from '../../public/library/objects/creatures/animals/fox/entry.json' with { type: 'json' };
import GrassSnake from '../../public/library/objects/creatures/animals/grass-snake/entry.json' with { type: 'json' };
import Horse from '../../public/library/objects/creatures/animals/horse/entry.json' with { type: 'json' };
import Lion from '../../public/library/objects/creatures/animals/lion/entry.json' with { type: 'json' };
import Mouse from '../../public/library/objects/creatures/animals/mouse/entry.json' with { type: 'json' };
import Rabbit from '../../public/library/objects/creatures/animals/rabbit/entry.json' with { type: 'json' };
import Sheep from '../../public/library/objects/creatures/animals/sheep/entry.json' with { type: 'json' };
import Squirrel from '../../public/library/objects/creatures/animals/squirrel/entry.json' with { type: 'json' };
import Tiger from '../../public/library/objects/creatures/animals/tiger/entry.json' with { type: 'json' };
import Buzzard from '../../public/library/objects/creatures/birds/buzzard/entry.json' with { type: 'json' };
import Chicken from '../../public/library/objects/creatures/birds/chicken/entry.json' with { type: 'json' };
import Crow from '../../public/library/objects/creatures/birds/crow/entry.json' with { type: 'json' };
import Eagle from '../../public/library/objects/creatures/birds/eagle/entry.json' with { type: 'json' };
import Gull from '../../public/library/objects/creatures/birds/gull/entry.json' with { type: 'json' };
import Goose from '../../public/library/objects/creatures/birds/goose/entry.json' with { type: 'json' };
import Owl from '../../public/library/objects/creatures/birds/owl/entry.json' with { type: 'json' };
import Penguin from '../../public/library/objects/creatures/birds/penguin/entry.json' with { type: 'json' };
import Pigeon from '../../public/library/objects/creatures/birds/pigeon/entry.json' with { type: 'json' };
import Songbird from '../../public/library/objects/creatures/birds/songbird/entry.json' with { type: 'json' };
import Starling from '../../public/library/objects/creatures/birds/starling/entry.json' with { type: 'json' };
import Swallow from '../../public/library/objects/creatures/birds/swallow/entry.json' with { type: 'json' };

const ENTRIES = [Adder, Bat, Boar, Cat, Cattle, Deer, Elephant, Fox, GrassSnake, Horse, Lion, Mouse, Rabbit, Sheep, Squirrel, Tiger, Buzzard, Chicken, Crow, Eagle, Gull, Goose, Owl, Penguin, Pigeon, Songbird, Starling, Swallow];

/** { coat: colours } of these entries' coats (the first entry naming a coat has it; a coat without colours none). */
export function coatColoursOf(entries) {
  const out = {};
  for (const E of entries ?? []) for (const [k, v] of Object.entries(E?.coats ?? {})) if (!(k in out) && isCoatColours(v?.colours)) out[k] = v.colours;
  return out;
}

/** The ids of the entries read. */
export const COAT_COLOUR_ENTRIES = ENTRIES.map((E) => E.id);
/** Every coat's colours in the entries (library/models/animal.json COATS). */
export const ENTRY_COAT_COLOURS = coatColoursOf(ENTRIES);
