/**
 * The 📦 Objects' examples: every object of the project library (public/library/objects/), read from its files, no
 * code list (WP-O). Each object is its folder (public/library/objects/<id>/: entry.json, object.glb and its levels);
 * public/library/objects/index.json lists them all, and each entry.json says what the object is: its name, category,
 * tags and notes (what Objects says of it). The kit (weapons, shields, headgear, armour, garments, tools, jewellery:
 * public/library/objects/kit/**), the pirate split into pieces (creatures/humans/pirate), the vehicles, ships, props,
 * trees and the CC0 scans are all listed here the same way. The 📦 Objects picker orders them by their folder's
 * heading, then by name (objects/library.js objectMenu); the Open dialog's Examples list the library (objects/projectLibrary.js).
 *
 *   OBJECT_EXAMPLES   [{ id, name, file: true }] in the index's order: every object, its file its source (FEAT-200)
 *
 * scripts/codeObjects.mjs --check checks each as a file (objects/fileCheck.js).
 */
import { readObjectIndex } from './fileObjects.js';

/** Every object of the library, its file its source: { id, name, file: true }. */
export const OBJECT_EXAMPLES = (await readObjectIndex()).items.map((it) => ({ id: it.id, name: it.name, file: true }));
