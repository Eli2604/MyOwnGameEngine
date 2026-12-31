/**
 * What a city building's room holds by its kind, read from its file (FEAT-489 stage 2, WP-CITYFILES2:
 * public/library/tables/room-layouts.json, once world/gen/city/furnish.js's code; read at start by files/simFiles.js, so
 * a world's build has it). world/gen/city/furnish.js runs a kind's steps with its packer on the pieces of
 * library/tables/room-pieces.json (files/roomPieces.js).
 *
 *   ROOM_KINDS          the kinds a file has steps for (a room of another kind is left empty)
 *   roomLayout(kind)    → its steps ([] for a kind with none)
 *   roomList(name)      → a list a step picks from ({ pick: name }: the sofas', the rugs' colours, the shops' goods)
 *   roomInset           how far a room's inside is in from its plan's rect (its walls' half thickness and a bit)
 *
 * The file: { inset, lists: { <name>: [...] }, kinds: { <kind>: [step …] } }; a step's fields, a value and a condition
 * as the file's `about` says (furnish.js reads them).
 *
 * Pure: no three.js, no DOM.
 */
import { simFile } from './simFiles.js';

const FILE = simFile('roomLayouts');
const KINDS = FILE.kinds ?? {};
const LISTS = FILE.lists ?? {};

/** The kinds the file has steps for. */
export const ROOM_KINDS = Object.keys(KINDS);

/** A kind's steps ([] for a kind with none). */
export const roomLayout = (kind) => KINDS[kind] ?? [];

/** A list a step picks from, by its name. */
export function roomList(name) {
  const L = LISTS[name];
  if (!Array.isArray(L) || !L.length) throw new Error(`roomLayouts: no list '${name}'`);
  return L;
}

/** How far a room's inside is in from its plan's rect. */
export const roomInset = FILE.inset ?? 0.12;
