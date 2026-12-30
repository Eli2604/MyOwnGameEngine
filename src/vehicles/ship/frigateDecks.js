import { innerHalf, railY, DECK_Y, BREAKS } from './frigateLayout.js';

/**
 * The frigate's decks as a walk body (sim/walkBodies.js), for when she is under way: her voxels
 * (the decks you walk at anchor, library/models/frigate.json) cannot sail with her, so while she sails her
 * decks, ladders, sides and what stands on deck are boxes in her own frame (from the layout's
 * walk colliders), moved with her every step (origin: her frame's origin; R: her whole rotation,
 * heading, heel and pitch, so a deck slopes as she heels; yaw: her heading, to turn who rides). The
 * walk-through stands on them and is stopped by them, and is carried with her as in a railway car
 * (player/trainRide.js rideBody).
 *
 *   deckBoxes(L) -> [{ min, max, kind }]   once: ~700 boxes
 */
const SLICE = 0.5;
const T = 0.25; // the decks' planking

export function deckBoxes(L) {
  const out = [];
  const box = (min, max, kind) => out.push({ min, max, kind });
  for (const d of L.decks) {
    const gang = d.id.startsWith('gangway');
    const xs = gang ? [BREAKS.quarterdeck, BREAKS.forecastle] : [d.x0, d.x1];
    const holes = d.holes ?? [];
    for (let x = xs[0]; x < xs[1] - 1e-6; x += SLICE) {
      const xb = Math.min(xs[1], x + SLICE);
      const half = Math.max(0.1, innerHalf((x + xb) / 2, d.y + 0.3));
      let spans;
      if (gang) {
        const s = d.id.endsWith('port') ? 1 : -1;
        spans = [s > 0 ? [half - 1.25, half] : [-half, -half + 1.25]];
      } else spans = [[-half, half]];
      // the open hatches: the slice cut round them
      for (const h of holes) {
        if (xb <= h.x0 || x >= h.x1) continue;
        spans = spans.flatMap(([a, b]) => [[a, Math.min(b, h.z0)], [Math.max(a, h.z1), b]].filter(([p, q]) => q - p > 0.05));
      }
      for (const [a, b] of spans) box([x, d.y - T, a], [xb, d.y, b], 'deck');
    }
  }
  // the sides: the bulwarks and the hull's side from the gun deck up to the rail
  for (let x = L.decks[0].x0; x < L.decks[0].x1; x += SLICE) {
    const xm = x + SLICE / 2;
    const half = innerHalf(xm, DECK_Y.upper);
    const top = railY(xm);
    for (const s of [1, -1]) box([x, DECK_Y.gun, s > 0 ? half : -half - 0.3], [x + SLICE, top, s > 0 ? half + 0.3 : -half], 'side');
  }
  // the ladders: steps a quarter metre up and along
  for (const Ld of L.ladders) {
    const n = Math.max(1, Math.round((Ld.top[1] - Ld.foot[1]) / 0.25));
    const dx = (Ld.top[0] - Ld.foot[0]) / n, dy = (Ld.top[1] - Ld.foot[1]) / n;
    for (let k = 0; k < n; k++) {
      const xa = Ld.foot[0] + dx * k, xb = xa + dx;
      box([Math.min(xa, xb), Ld.foot[1], Ld.foot[2] - Ld.width / 2], [Math.max(xa, xb), Ld.foot[1] + dy * (k + 1), Ld.foot[2] + Ld.width / 2], 'step');
    }
  }
  // what stands on the decks: masts, capstan, wheel, guns, the boat, the bitts
  for (const c of L.walkColliders) {
    if (c.kind === 'box') box(c.min.slice(), c.max.slice(), c.id);
    else if (c.kind === 'cylinder') {
      const r = c.r * 0.9;
      box([c.at[0] - r, Math.max(c.y0, DECK_Y.gun - T), c.at[2] - r], [c.at[0] + r, c.y1, c.at[2] + r], c.id);
    }
  }
  return out;
}
