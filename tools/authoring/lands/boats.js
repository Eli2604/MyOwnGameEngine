/**
 * The boats the land generators moor (src/vehicles/boat/rowBoat.js placeRowBoat), each call kept (tools/authoring/landFiles.mjs:
 * a boat's prims in a land file are the call that made them, `{ "@boat": { params, at, index } }`, made again where it is
 * laid: its hull is cut by a test, not data).
 */
import { placeRowBoat as place } from '../../../src/vehicles/boat/rowBoat.js';

/** The calls since the last `boatCalls.length = 0`: [{ args: { params, at, index }, prims }]. */
export const boatCalls = [];

export function placeRowBoat(params, at, h, index = 0) {
  const b = place(params, at, h, index);
  boatCalls.push({ args: { params: structuredClone(params), at: [...at], index }, prims: b.prims });
  return b;
}
