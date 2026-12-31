/**
 * The wash on a washing line (library/models/clothesline.json; WP-MODELFILES6B, from models/clothesline.js): a garment's
 * flat pieces, read by the line's model file (models/shapeModel.js makers), its drawing (render/laundry.js) and the
 * inspector (sim/cloth.js). The wash itself (each garment's kind, size, cloth and colour): src/files/rules/laundry.json.
 *
 *   garmentShape(g)        its flat pieces: rectangles in the x-y plane, top at y = 0, x from 0: [[x0, y0, x1, y1], …]
 *   garmentSpan(pieces)    { off, wd }: how far its pieces reach left of x = 0 (a shirt's sleeve), and its width from there
 *
 * Pure: no three.js, no DOM.
 */

/** The flat pieces of a garment (rectangles in the x-y plane, top at y = 0, x from 0): [x0, y0, x1, y1]. */
export function garmentShape(g) {
  const { w, drop } = g;
  switch (g.kind) {
    case 'shirt':
      // body, two sleeves hanging from the shoulders
      return [
        [0, -drop, w, 0],
        [-0.16, -0.42, 0, -0.04],
        [w, -0.42, w + 0.16, -0.04],
      ];
    case 'jeans': {
      // the waistband, two legs with a gap between them
      const leg = w * 0.45;
      return [
        [0, -0.3, w, 0],
        [0, -drop, leg, -0.3],
        [w - leg, -drop, w, -0.3],
      ];
    }
    default:
      return [[0, -drop, w, 0]];
  }
}

/** How far a garment's pieces reach left of its x = 0 (off: a shirt's sleeve) and its width from there (wd). */
export function garmentSpan(pieces) {
  const off = -Math.min(0, ...pieces.map((q) => q[0]));
  return { off, wd: Math.max(...pieces.map((q) => q[2])) + off };
}
