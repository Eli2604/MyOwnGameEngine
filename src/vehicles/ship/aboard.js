import { aboardFrame } from '../core/aboard.js';
import { DECK_Y, BREAKS, innerHalf, railY, stemX, sternX } from './frigateLayout.js';

/**
 * A frigate's frame for the men aboard her (src/vehicles/core/aboard.js, FEAT-245): her decks (the
 * gun deck, the upper deck, the quarterdeck and forecastle, the gangways) and her bulwarks as boxes
 * in her frame (src/vehicles/ship/frigateLayout.js: her deck heights, rails, stem and stern), a man
 * laid down moved inside her bulwarks, her rotation and her frame in the world from her ship.
 *
 *   frigateDeckBoxes()            her decks and bulwarks as static boxes (her frame)
 *   insideBulwarks(out, at, o)    a man laid down (his bones, out) moved in from her side as far as any of him is over it
 */
export function frigateDeckBoxes() {
  const boxes = [];
  const box = (x0, x1, y, z0, z1, h = 0.1) => boxes.push({ half: [(x1 - x0) / 2, h / 2, (z1 - z0) / 2], at: [(x0 + x1) / 2, y - h / 2, (z0 + z1) / 2], material: 'oak' });
  const xs = sternX(DECK_Y.upper) + 0.6, xf = stemX(DECK_Y.upper) - 0.6;
  // the gun deck and the upper deck, the whole length of her (narrowed to her sides by the bulwarks)
  box(sternX(DECK_Y.gun) + 0.8, stemX(DECK_Y.gun) - 0.8, DECK_Y.gun, -5.6, 5.6);
  box(xs, xf, DECK_Y.upper, -5.6, 5.6);
  // the quarterdeck and forecastle, the gangways between them along her sides (the waist open)
  box(sternX(DECK_Y.quarterdeck) + 0.4, BREAKS.quarterdeck, DECK_Y.quarterdeck, -5.4, 5.4);
  box(BREAKS.forecastle, stemX(DECK_Y.forecastle) - 0.4, DECK_Y.forecastle, -5.4, 5.4);
  box(BREAKS.quarterdeck, BREAKS.forecastle, DECK_Y.gangway, 3.55, 5.4);
  box(BREAKS.quarterdeck, BREAKS.forecastle, DECK_Y.gangway, -5.4, -3.55);
  // her bulwarks: a wall each side in pieces along her, inside her planking up to her rail
  for (let x = xs; x < xf; x += 6) {
    const xm = x + 3, y0 = DECK_Y.gun, y1 = railY(xm) + 0.1;
    const zi = innerHalf(xm, DECK_Y.upper);
    for (const sg of [1, -1]) boxes.push({ half: [3.05, (y1 - y0) / 2, 0.15], at: [xm, (y0 + y1) / 2, sg * (zi + 0.15)], material: 'oak' });
  }
  return boxes;
}

/** A man laid down (his bones, out; at: where he fell; o: his hips' place) inside her bulwarks: moved in from her side as far as any of him is over it. */
export function insideBulwarks(out, at, o) {
  let over = 0;
  for (const b of Object.values(out)) over = Math.max(over, Math.abs(b.p[2]) - (innerHalf(b.p[0], Math.min(at[1], DECK_Y.upper)) - 0.2));
  if (over > 0) {
    const sg = o[2] >= 0 ? -1 : 1;
    for (const b of Object.values(out)) b.p[2] += sg * over;
  }
}

// (a ship: her men's falls on her decks, src/vehicles/core/aboard.js through sim/flung.js)
aboardFrame((V) => !!V?.ship, {
  boxes: frigateDeckBoxes,
  inside: insideBulwarks,
  R: (F) => F.ship.body.R,
  toWorld: (F, p) => (F.ship?.toWorld ? F.ship.toWorld(p) : null),
});
