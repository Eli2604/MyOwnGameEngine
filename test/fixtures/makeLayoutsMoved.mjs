// FEAT-205 (e)(3): the submarine's and the frigate's layouts moved from code into their rig files
// (public/examples/rigs/submarine.rig.json, frigate.rig.json: `layout`). snapshot() is what the layout code gives:
// its tables and lists (numbers rounded to 1e-9, -0 as 0), a hash of each big part, the hull functions sampled.
// Recorded once from the code as it was before the move (node test/fixtures/makeLayoutsMoved.mjs writes
// test/fixtures/layoutsMoved.json); test/layoutsMoved.test.js compares the code reading the files with it.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const canon = (v) =>
  JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'number' ? (Number.isFinite(x) ? Math.round(x * 1e9) / 1e9 + 0 : String(x)) : typeof x === 'function' ? undefined : x)));
const hash = (v) => createHash('sha256').update(JSON.stringify(canon(v))).digest('hex').slice(0, 16);
const BIG = 3000; // a part bigger than this (as JSON) kept as its hash
/** A list's fields one by one: each field's values over the list (in order) as a hash, so a changed field is named. */
export const fieldHashes = (list) => Object.fromEntries([...new Set(list.flatMap((o) => Object.keys(o)))].map((k) => [k, hash(list.map((o) => o[k]))]));


export async function snapshot() {
  const F = await import('../../src/vehicles/ship/frigateLayout.js');
  const S = await import('../../src/vehicles/sub/layout.js');
  const out = {};
  // the submarine
  const SL = S.subLayout();
  const sub = { SUB: canon(S.SUB) };
  for (const [k, v] of Object.entries(SL)) sub[k] = canon(v);
  sub.deckHalf = Object.fromEntries(SL.decks.map((d) => [d.id, canon(Array.from({ length: 41 }, (_, i) => d.half(d.x0 + ((d.x1 - d.x0) * i) / 40)))]));
  sub.deckSheer = canon(Array.from({ length: 41 }, (_, i) => SL.decks.find((d) => d.id === 'casing').sheer(-30 + 1.5 * i)));
  sub.boxes = hash(S.subDeckBoxes(SL));
  sub.boxCount = S.subDeckBoxes(SL).length;
  out.submarine = sub;
  // the frigate
  const FL = F.frigateLayout();
  const fr = {};
  for (const k of ['HALF_BEAM', 'KEEL_Y', 'KEEL_DEPTH', 'DECK_Y', 'BREAKS', 'DECK_THICK', 'BEAM_DEPTH', 'HULL', 'GUN_DECK_PORTS', 'UPPER_PORTS']) fr[k] = canon(F[k]);
  for (const [k, v] of Object.entries(FL)) {
    const s = JSON.stringify(canon(v));
    fr[k] = s && s.length > BIG ? hash(v) : canon(v);
  }
  const grid = [];
  for (let x = -24; x <= 24; x += 2) for (let y = -5; y <= 8; y += 1) grid.push([F.halfBreadth(x, y), F.innerHalf(x, y)]);
  fr.hullSampled = hash(grid);
  fr.points = canon(F.frigatePoints());
  out.frigate = fr;
  return out;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/makeLayoutsMoved.mjs')) {
  const s = await snapshot();
  fs.writeFileSync(new URL('./layoutsMoved.json', import.meta.url), JSON.stringify(s, null, 1) + '\n');
  console.log('written test/fixtures/layoutsMoved.json');
}
