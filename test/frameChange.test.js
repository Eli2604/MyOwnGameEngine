// Pictures that follow change (FEAT-478 stage 3, WP-GOWN3; the user, 2026-12-31: "too many pictures from same moment, and
// missing on the best (where actually something changed)"): src/objects/frameChange.js keeps a frame only when it changed
// enough from the last kept, holds it in the movie for as long as nothing changed, dissolves one step's picture into the
// next, and finds a run's most changed moment (its summary picture).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as FC from '../src/objects/frameChange.js';
import RULES from '../src/files/rules/personFromPicture.json' with { type: 'json' };

const C = RULES.movie.change;
/** A w × h picture, grey v, a square of grey s at [x, y] of side n (a figure moved). */
function pic(v, sq = null, w = 64, h = 36) {
  const data = new Uint8Array(w * h * 4).fill(v);
  if (sq) for (let y = sq.y; y < sq.y + sq.n; y++) for (let x = sq.x; x < sq.x + sq.n; x++) data.fill(sq.s, (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { data, w, h };
}

test('a frame kept only when changed from the last kept; a slow drift kept once it adds up', () => {
  const a = FC.signature(pic(200), C);
  const same = FC.signature(pic(201), C);
  const moved = FC.signature(pic(200, { x: 10, y: 5, n: 12, s: 20 }), C);
  assert.equal(FC.changeOf(a, same, C).share, 0, 'a grey step under cellTol: no change');
  assert.ok(FC.changeOf(a, moved, C).share >= C.keep);
  const k = FC.keepChanged([a, same, same, moved, moved], C);
  assert.deepEqual(k.map((x) => x.kept), [true, false, false, true, false]);
  assert.deepEqual(k.map((x) => x.of), [0, 0, 0, 3, 3]);
  // (each a little darker: none over cellTol from the one before, but from the last kept)
  const drift = [200, 196, 192, 188, 184].map((v) => FC.signature(pic(v), C));
  assert.deepEqual(FC.keepChanged(drift, C).map((x) => x.kept), [true, false, false, true, false]);
  // (a picture smaller than the grid: its own pixels)
  assert.equal(FC.signature(pic(9, null, 8, 6), C).v.length, 48);
});

test('the most changed moment: the stride against the rest', () => {
  const rest = FC.signature(pic(200, { x: 30, y: 10, n: 8, s: 40 }), C);
  const step = FC.signature(pic(200, { x: 36, y: 10, n: 8, s: 40 }), C);
  const stride = FC.signature(pic(200, { x: 44, y: 10, n: 8, s: 40 }), C);
  assert.equal(FC.mostChanged([rest, step, stride, step, rest], 0, C), 2);
});

test('the movie: a dropped picture lengthens the one before; two steps dissolve; FFmpeg\'s concat list of durations', () => {
  const R = { movie: { ...RULES.movie, dissolve: 2, dissolveSec: 0.4, digits: 3 } };
  const items = [
    { file: 'a.png', sec: 1, kind: 'still', kept: true },
    { file: 'b.png', sec: 1, kind: 'still', kept: false },
    { file: 'c.png', sec: 1, kind: 'still', kept: true },
    { file: 'frames/f1.png', sec: 0.25, kind: 'frame', kept: true },
    { file: 'frames/f2.png', sec: 0.25, kind: 'frame', kept: false },
    { file: 'frames/f3.png', sec: 0.25, kind: 'frame', kept: true },
  ];
  const L = FC.movieList(items, R);
  assert.deepEqual(L.map((m) => m.from ?? `blend ${m.blend.join(' ')}`), ['a.png', 'blend a.png c.png 0.3333', 'blend a.png c.png 0.6667', 'c.png', 'frames/f1.png', 'frames/f3.png']);
  assert.deepEqual(L.map((m) => m.sec), [2, 0.2, 0.2, 1, 0.5, 0.25]);
  assert.equal(L[0].to, 'movie/frame-001.png');
  assert.equal(L.at(-1).to, 'movie/frame-006.png');
  const txt = FC.concatList(L);
  assert.match(txt, /^ffconcat version 1\.0\n/);
  assert.match(txt, /file 'frame-001\.png'\nduration 2\n/);
  assert.ok(txt.trimEnd().endsWith("file 'frame-006.png'"), 'the last named twice (FFmpeg shows its duration)');
  // (a blend halfway)
  const m = FC.blendPixels(pic(0), pic(200), 0.5);
  assert.equal(m.data[0], 100);
});
