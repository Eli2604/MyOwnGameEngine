/**
 * The pieces the city's rooms are furnished with, read from their file (FEAT-489 stage 1, WP-CITYFILES1:
 * public/library/tables/room-pieces.json, once world/gen/city/furnish.js's code; read at start by files/simFiles.js, so a
 * world's build has them). world/gen/city/furnish.js places them in a room (its packer and its rooms' recipes) or where
 * a building's `furniture` says (a scene's file: tools/authoring/makeCity.mjs).
 *
 *   ROOM_PIECES              the pieces' names
 *   roomPiece(name, args)    → { w, d, tag, prims, seats?, body? }: the piece made with a placement's arguments (its
 *                            `make`'s after its name), in its frame: x across its front, z out from its wall, y up, facing +z
 *
 * The file's piece: { args: [name …] (the arguments in order), params: { <name>: its default } (an argument not given),
 * w, d, tag, prims, seats?, body? }. A prim: { box: [x0, y0, z0, x1, y1, z1], material, …its fields } (made
 * { shape: 'box', min, max, material, … } in that order), or a primitive as it is (a cylinder, a sphere); when: a
 * condition (files/furniturePieces.js holds) on which it is made. Every value as files/furniturePieces.js valueOf reads
 * it: a number, "$name", "=…" (rig/rigLayout.js layoutExpr), { if, then, else }, arrays and objects of them.
 *
 * Pure: no three.js, no DOM.
 */
import { simFile } from './simFiles.js';
import { valueOf, holds } from './furniturePieces.js';

const PIECES = simFile('roomPieces').pieces ?? {};

/** The pieces' names. */
export const ROOM_PIECES = Object.keys(PIECES);

/** A prim of the file for the context (null: its `when` does not hold). */
function primOf(P, ctx) {
  if (P.when != null && !holds(P.when, ctx)) return null;
  const { when: _w, box, ...rest } = P;
  void _w;
  if (!box) return valueOf(rest, ctx);
  const [x0, y0, z0, x1, y1, z1] = valueOf(box, ctx);
  return { shape: 'box', min: [x0, y0, z0], max: [x1, y1, z1], ...valueOf(rest, ctx) };
}

/** A piece made with a placement's arguments (see the head of this file). */
export function roomPiece(name, args = []) {
  const D = PIECES[name];
  if (!D) throw new Error(`roomPieces: no piece '${name}'`);
  const ctx = {};
  (D.args ?? []).forEach((k, i) => {
    ctx[k] = args[i] === undefined ? D.params?.[k] : args[i];
  });
  const out = { w: valueOf(D.w, ctx), d: valueOf(D.d, ctx), tag: D.tag, prims: (D.prims ?? []).map((P) => primOf(P, ctx)).filter(Boolean) };
  if (D.seats) out.seats = valueOf(D.seats, ctx);
  if (D.body) out.body = valueOf(D.body, ctx);
  return out;
}
