// A person's classes from a picture (FEAT-478 stage 3, WP-GOWN3; src/objects/photoSegment.js): MediaPipe's Image Segmenter
// (selfie_multiclass_256x256) gives each pixel a class (background, hair, body skin, face skin, clothes, others); the hair
// is read from the hair class (its colour, its length, its waves: the groom) and the clothes from the clothes class (one
// gown when the same colour from the chest to the knees), the background never sampled. Here the classes are made from a
// test picture drawn by code (objects/gownPicture.js: no real person) by its own colours, as the model would give them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/objects/photoSegment.js';
import * as S from '../src/objects/pictureSubject.js';
import { gownPicture } from '../src/objects/gownPicture.js';
import RULES from '../src/files/rules/pictureSubject.json' with { type: 'json' };

const rgbOf = (h) => {
  const n = parseInt(String(h).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The user's picture's kind (a generated woman): blond long wavy hair, a black strapless gown to the floor, side on, before a room. */
function blondInBlack(o = {}) {
  const R = structuredClone(RULES);
  Object.assign(R.gownMock.colours, { hair: '#c9a77c', gown: '#1d181c', shoes: '#141414' });
  return gownPicture({ view: 'side', background: true, style: { top: 'strapless', silhouette: 'flared', length: 'floor' }, ...o }, R);
}
/** The classes as the model gives them: each pixel the class of its nearest drawn colour (the room's: background). */
function classesOf(px, colours) {
  const C = G.SEG_CLASS;
  const of = { skin: C.bodySkin, hair: C.hair, gown: C.clothes, corset: C.clothes, shoes: C.others, sandals: C.others, wall: C.background, wall2: C.background, floor: C.background, window: C.background };
  const pal = Object.entries(of).map(([k, c]) => [rgbOf(colours[k]), c]);
  const cls = new Uint8Array(px.w * px.h);
  for (let i = 0; i < cls.length; i++) {
    const p = [px.data[i * 4], px.data[i * 4 + 1], px.data[i * 4 + 2]];
    if (p[0] > 245 && p[1] > 245 && p[2] > 245) continue;
    let best = 0, bd = 1e9;
    for (const [rgb, c] of pal) {
      const d = dist(p, rgb);
      if (d < bd) (bd = d), (best = c);
    }
    cls[i] = best;
  }
  return { w: px.w, h: px.h, cls };
}

test('the classes cut her out: the room gone, her pixels kept as drawn', () => {
  const { px, truth } = blondInBlack();
  const seg = classesOf(px, truth.colours);
  const c = G.segmentCut(px, seg);
  assert.ok(c && c.cut, 'cut');
  assert.ok(c.share > 0.6, `${c.share} taken away`);
  assert.equal(c.px.seg, seg);
  // (no one found: the flood's cut instead)
  assert.equal(G.segmentCut(px, { w: px.w, h: px.h, cls: new Uint8Array(px.w * px.h) }), null);
  // (the classes kept as a picture and read back the same)
  assert.deepEqual(G.segOfPng(G.segPng(seg)).cls, seg.cls);
});

test('the hair read from its class: long, wavy, blond, grown as her groom; the gown from the clothes: one, black, strapless, to the floor', () => {
  const { px, pose, truth } = blondInBlack();
  const seg = classesOf(px, truth.colours);
  const cut = G.segmentCut(px, seg).px;
  const shaped = S.shapePerson(pose, cut, { height: 1.75 });
  assert.equal(shaped.looks.hair, 'longWavy');
  assert.ok(dist(rgbOf(shaped.looks.hairColour), rgbOf(truth.colours.hair)) < 60, `hair ${shaped.looks.hairColour} ≈ ${truth.colours.hair}`);
  const scalp = shaped.looks.groom?.regions?.scalp;
  assert.ok(scalp && scalp.len >= 0.3 && scalp.curl > 0, JSON.stringify(shaped.looks.groom));
  const dressed = S.dressPerson(pose, cut, shaped);
  assert.ok(dressed.segment?.one, JSON.stringify(dressed.segment));
  const g = dressed.garments.find((x) => x.t === 'gown' || x.t === 'dress');
  assert.ok(g, dressed.garments.map((x) => x.t).join(', '));
  assert.ok(!dressed.garments.some((x) => x.t === 'shirt' || x.t === 'skirt'), 'no shirt over a skirt');
  assert.ok(dist(rgbOf(g.col), rgbOf(truth.colours.gown)) < 40, `gown ${g.col} ≈ ${truth.colours.gown} (the room never sampled)`);
  assert.deepEqual([g.style.top, g.style.length], ['strapless', 'floor']);
});

test('the tiles: squares over her head and upper body; a picture no bigger than a tile: none (the whole picture\'s classes only)', () => {
  const { px, pose } = blondInBlack();
  const box = G.tilesBox(pose, px.w, px.h);
  assert.ok(box.person > 0 && box[3] - box[1] < box.person, 'the tiles over part of her only');
  const tiles = G.segTiles(box, 4 * px.w, 4 * px.h);
  assert.ok(tiles.length >= 1);
  for (const t of tiles) assert.equal(t[2] - t[0], t[3] - t[1], 'square');
  assert.deepEqual(G.segTiles([0, 0, 150, 150], 150, 150), [], 'a picture no bigger than a tile: none');
});

test('the hair\'s colour its own, not the light\'s: a sunset\'s warm grey on blond hair made golden; a grey left grey', () => {
  const pg = RULES.segment.hair.pigment;
  const hue = ([r, g, b]) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    return mx === r ? (60 * ((g - b) / d)) % 360 : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  };
  // (the user's picture's hair as the classes read it, lit by the sunset: #ae8d79)
  const gold = S.hairPigment([174, 141, 121], pg);
  assert.ok(hue(gold) >= pg.hue[0] - 1 && hue(gold) <= pg.hue[1] + 1, `${gold}: ${hue(gold)}°`);
  assert.ok(gold[0] > gold[1] && gold[1] > gold[2]);
  assert.deepEqual(S.hairPigment([150, 150, 148], pg), [150, 150, 148], 'grey');
  assert.deepEqual(S.hairPigment([20, 18, 16], pg).map((v) => v < 40), [true, true, true], 'black stays dark');
});
