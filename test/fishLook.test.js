import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FISH_LOOKS, FISH_FIGURE, fishFigure, fishGeometry, fishLightAt, fishSeenColour, fishFragment } from '../src/render/fishLook.js';
import { FISH_TIERS } from '../src/render/seaLife.js';

/**
 * The fishes' look (render/fishLook.js; PLAN3 BY): each species its own shape and
 * skin (no more blue blobs), eyes, fins, a silver flank that mirrors the water's light, and the
 * sea's light on it by the depth.
 */
const box = (g) => {
  g.computeBoundingBox();
  return g.boundingBox;
};
const parts = (g) => {
  const A = g.attributes.aFish.array, n = [0, 0, 0];
  for (let i = 0; i < A.length; i += 4) n[A[i]]++;
  return n;
};

test('each species its own shape: a sardine slim, a sergeant major deep, a grouper heavy; a forked tail or a rounded one', () => {
  const B = Object.fromEntries(Object.keys(FISH_LOOKS).map((k) => [k, box(fishGeometry(k))]));
  for (const [k, b] of Object.entries(B)) {
    // a fish one long, snout to tail
    assert.ok(Math.abs(b.max.z - 0.5) < 0.01 && b.min.z < -0.47, `${k}: one long (${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)})`);
    // flat sided: deeper than it is broad
    assert.ok(b.max.y - b.min.y > (b.max.x - b.min.x) * 1.5, `${k}: flat sided`);
  }
  // (the body's depth, its own vertices: the shape is its file's, creatures/sea/fish/figure.glb)
  const depth = (k) => {
    const g = fishGeometry(k), A = g.attributes.aFish.array, P = g.attributes.position.array;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < A.length / 4; i++) if (A[i * 4] === 0) (lo = Math.min(lo, P[i * 3 + 1])), (hi = Math.max(hi, P[i * 3 + 1]));
    return hi - lo;
  };
  assert.ok(depth('sardine') < 0.22 && depth('damsel') > 0.45, `a sardine slim (${depth('sardine').toFixed(2)}), a sergeant major deep (${depth('damsel').toFixed(2)})`);
  const shapes = fishFigure().data.shapes;
  assert.ok(shapes.grouper.wide > shapes.sardine.wide * 1.3, 'a grouper heavy');
  // the tail: a sardine's forked (its middle short of its lobes), a grouper's rounded (its middle furthest)
  const tail = (k) => {
    const g = fishGeometry(k), A = g.attributes.aFish.array, P = g.attributes.position.array;
    let mid = 0, lobe = 0;
    for (let i = 0; i < A.length / 4; i++)
      if (A[i * 4] === 1 && A[i * 4 + 2] === -2 && A[i * 4 + 3] === 1) {
        const v = A[i * 4 + 1];
        if (Math.abs(v - 0.5) < 0.05) mid = P[i * 3 + 2];
        if (v < 0.01) lobe = P[i * 3 + 2];
      }
    return { mid, lobe };
  };
  const s = tail('sardine'), g = tail('grouper');
  assert.ok(s.mid > s.lobe + 0.05, `a sardine's tail forked (${s.mid.toFixed(2)} against ${s.lobe.toFixed(2)})`);
  assert.ok(g.mid < g.lobe, `a grouper's tail rounded (${g.mid.toFixed(2)} against ${g.lobe.toFixed(2)})`);
});

test('the shapes are a file: a variant a species at each tier\'s detail, checked whole', async () => {
  const { checkFigure, figureFileNow } = await import('../src/objects/figureFile.js');
  const F = fishFigure();
  assert.ok(F, `${FISH_FIGURE}/figure.glb read`);
  assert.deepEqual(checkFigure(figureFileNow(FISH_FIGURE, 'figure.glb')), []);
  for (const k of Object.keys(FISH_LOOKS)) for (const t of Object.values(FISH_TIERS)) assert.ok(F.geometries[`${k}@${t.detail}`], `${k} at ${t.detail}`);
  // (one species' arrays shared by every mesh drawn of it: not copied)
  assert.equal(fishGeometry('grouper', 0.8).attributes.position.array, fishGeometry('grouper', 0.8).attributes.position.array);
  // (a species it has not: the first's shape; a detail between the tiers': the nearest)
  assert.equal(fishGeometry('nonsense').attributes.position.count, fishGeometry('sardine').attributes.position.count);
  assert.equal(fishGeometry('wrasse', 0.85).index.count, fishGeometry('wrasse', 0.8).index.count);
});

test('every fish has eyes and fins, its body smooth; cheaper on a lower tier', () => {
  for (const k of Object.keys(FISH_LOOKS)) {
    const g = fishGeometry(k);
    const [body, fin, eye] = parts(g);
    assert.ok(body > 150 && fin > 40 && eye > 12, `${k}: ${body} body, ${fin} fin, ${eye} eye vertices`);
    // the eyes either side of the head, forward
    const A = g.attributes.aFish.array, P = g.attributes.position.array;
    let l = 0, r = 0;
    for (let i = 0; i < A.length / 4; i++) if (A[i * 4] === 2) (P[i * 3] > 0 ? l++ : r++), assert.ok(P[i * 3 + 2] > 0.25, 'an eye on the head');
    assert.ok(l > 6 && r > 6, `${k}: an eye each side`);
    for (const v of g.attributes.normal.array) assert.ok(Number.isFinite(v));
    const tris = g.index.count / 3, low = fishGeometry(k, FISH_TIERS.lowest.detail).index.count / 3;
    assert.ok(tris < 900 && low < tris * 0.6, `${k}: ${tris} triangles, ${low} on the lowest tier`);
  }
  for (const t of Object.values(FISH_TIERS)) assert.ok(t.detail > 0 && t.far > 0 && t.frac > 0);
});

test('each species its own skin: counter-shaded, its markings; a silver flank, a sheen; no cartoon blue', () => {
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  for (const [k, L] of Object.entries(FISH_LOOKS)) {
    assert.ok(lum(L.back) < lum(L.belly), `${k}: the back darker than the belly`);
    // (no saturated blue body: what the damselfish were)
    for (const c of [L.back, L.belly]) assert.ok(!(c[2] > 0.5 && c[2] > 2 * c[0] && c[2] > 1.5 * c[1]), `${k}: not a bright blue`);
    // its shader: patched without error, its pattern, silver and the sea's light in it
    const sh = { fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <opaque_fragment>', vertexShader: '' };
    fishFragment(sh, k);
    assert.ok(/fishSilver/.test(sh.fragmentShader) && /Tdown/.test(sh.fragmentShader) && /reflect/.test(sh.fragmentShader), `${k}: silver, the depth's light, the mirror`);
    assert.ok(!sh.fragmentShader.includes('${'), 'no unfilled template');
  }
  assert.equal(FISH_LOOKS.sardine.silver, 1);
  assert.ok(FISH_LOOKS.sardine.iri > 0.5, 'a sardine iridescent');
  assert.equal(FISH_LOOKS.grouper.silver, 0);
  // a sardine's back dark blue-green, a snapper's yellow band, a sergeant major's black bars
  const s = FISH_LOOKS.sardine.back;
  assert.ok(s[2] > s[0] && s[1] > s[0] && Math.max(...s) < 0.15);
  assert.ok(FISH_LOOKS.snapper.mark[0] > 0.8 && FISH_LOOKS.snapper.mark[2] < 0.1);
  assert.ok(Math.max(...FISH_LOOKS.damsel.mark) < 0.05);
});

test('the sea’s light: deeper, the fish bluer and darker (red goes first)', () => {
  const T1 = fishLightAt(1), T8 = fishLightAt(8);
  assert.ok(T1[0] > T8[0] * 5, `red: ${T1[0].toFixed(2)} at 1 m, ${T8[0].toFixed(2)} at 8 m`);
  assert.ok(T8[2] > T8[0] * 10 && T8[1] > T8[0] * 5, 'blue-green left deep down');
  assert.ok(T8[2] < T1[2], 'darker deeper');
  // a low sun: a longer way down, less light
  assert.ok(fishLightAt(4, { sunY: 0.2 })[1] < fishLightAt(4, { sunY: 0.9 })[1]);
  // murky water: less
  assert.ok(fishLightAt(4, { clarity: 0.3, turbid: 0.3 })[1] < fishLightAt(4)[1]);
  // a school seen at 1 m and at 7 m: its silver belly reddish-neutral near the surface, blue-green deep
  const a = fishSeenColour('sardine', 1), b = fishSeenColour('sardine', 7);
  assert.ok(a.belly[0] / a.belly[2] > 3 * (b.belly[0] / b.belly[2]), 'the belly bluer deep down');
  assert.ok(b.belly[1] < a.belly[1], 'and darker');
});
