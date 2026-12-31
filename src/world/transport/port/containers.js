/**
 * ISO freight containers and where a container ship stows them (FEAT-200, WP-MODELFILES6A: what models/port.js held besides its
 * models, read by the port's model files (public/library/models/containerBlock.json, containerShip.json, railWagons.json,
 * through models/shapeModel.js), the terminal's work (world/transport/port/terminal.js), its drawing (render/terminal.js) and
 * the port's object maker (tools/authoring/makePortFiles.mjs)).
 *
 *   FT40, FT20, CW, CH   a 40 and a 20 ft box's length, its width and its height (m): src/files/rules/containers.json
 *   LINE_LOOKS           the lines' looks of the container's object (props/containers/container-40: a line's colour and
 *                        markings each, FEAT-243), in their order; LINE_COLOURS their colours ('#rrggbb'); REEFER the
 *                        reefers' white (its reefer look)
 *   shipStowage(p)       where a container ship of p (length, beam, depth) stows its boxes on deck
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson } from '../../../files/publicFiles.js';
import SIZES from '../../../files/rules/containers.json' with { type: 'json' };

export const FT40 = SIZES.ft40;
export const FT20 = SIZES.ft20;
export const CW = SIZES.width;
export const CH = SIZES.height;

const BOX40 = await readPublicJson('library/objects/props/containers/container-40/entry.json');
const LOOKS = Object.entries(BOX40.looks?.variants ?? {});
export const LINE_LOOKS = LOOKS.filter(([, v]) => v.line).map(([id]) => id);
export const LINE_COLOURS = LOOKS.filter(([, v]) => v.line).map(([, v]) => v.colors.Container);
export const REEFER = LOOKS.find(([, v]) => v.reefer)?.[1].colors.Container ?? '#e8eaec';

/**
 * Where a container ship stows its boxes on deck, in its own frame (x along it from amidships, z across, y up from the
 * keel): its bays' starts along x (each a 40 ft box long), the rows' starts across, the first tier's floor (on the hatch
 * covers). Shared by the ship's model file (containerShip.json) and the terminal's work, which draws the boxes of a ship
 * it works.
 */
export function shipStowage(p) {
  const L = p.length / 2;
  const bow = Math.min(22, p.length * 0.15);
  const bays = [];
  for (let x = -L + 24; x + FT40 <= L - bow - 8; x += FT40 + 1.2) bays.push(x);
  const n = Math.max(1, Math.floor((p.beam - 2) / (CW + 0.1)));
  const z0 = -(n * (CW + 0.1)) / 2;
  return { bays, rows: Array.from({ length: n }, (_, r) => z0 + r * (CW + 0.1)), floor: p.depth + 0.8 };
}
