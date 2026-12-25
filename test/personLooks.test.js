import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personOf, personLooks, seedHash, PERSON_RULES } from '../src/sim/personLooks.js';
import { HAIR_STYLES } from '../src/sim/groom.js';
import { jewelEntry, jewelModelOf } from '../src/sim/headJewellery.js';

// FEAT-291 (WP-FACE): "they look very much like each other, all male, don't see much difference in nose, ear, eyes or mouth
// formation and the hair is same style also the same type of wimpers, no freckles, tatoos, piercings or scars": each
// figure a different person by its seed (sim/personLooks.js, src/files/rules/personLooks.json).

// (the seeds faces.html gives its figures: 7 + 13 i)
const SEEDS = Array.from({ length: 8 }, (_, i) => 7 + i * 13);

test('8 seeds: 8 different faces, both sexes, 3 hair styles or more, the lashes not all alike, marks on some', () => {
  const P = SEEDS.map((s) => personOf(s));
  // the faces: no two the same (their identity modes and sliders)
  const keys = new Set(P.map((p) => JSON.stringify(p.looks.face)));
  assert.equal(keys.size, 8, 'eight different faces');
  // two faces apart: their identity modes differ by more than a little (nose, ears, eyes, mouth as the scans vary)
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const A = P[a].looks.face.ident, B = P[b].looks.face.ident;
      const d = Math.hypot(...A.map((v, k) => v - B[k]));
      assert.ok(d > 0.5, `faces ${a} and ${b}: their identities ${d.toFixed(2)} apart`);
    }
  const sexes = new Set(P.map((p) => p.sex));
  assert.deepEqual([...sexes].sort(), ['man', 'woman'], 'both sexes');
  for (const p of P) {
    if (p.sex === 'woman') {
      // (FEAT-379: her body, a woman's skeleton with her fat and muscle (the breasts, hips), drawn by the seed)
      assert.ok(p.body?.preset === 'woman' && p.body.layers.fat.chest > 1.5 && p.body.layers.fat.hips > 1, 'a woman\'s body');
      assert.equal(p.looks.face.head, 'female');
      assert.equal(p.looks.beard, 'clean');
    } else assert.ok(p.body && p.body.preset === 'average' && p.body.shoulders > 1 && p.body.layers.fat.chest < 1.5, 'a man\'s body (FEAT-379)');
  }
  const hair = new Set(P.map((p) => p.looks.hair));
  assert.ok(hair.size >= 3, `hair styles: ${[...hair].join(', ')}`);
  // only the styles that exist (real new hair: WP-HAIR)
  for (const h of hair) assert.ok(h in HAIR_STYLES || h === 'none', `${h} a style that exists`);
  const lashes = new Set(P.map((p) => [p.looks.face.lashLen ?? 0, p.looks.face.lashCurl ?? 0, p.looks.face.lashDens ?? 0].join()));
  assert.ok(lashes.size >= 6, 'the lashes differ');
  // (a piercing a mark; a ring, a necklace, a bracelet (FEAT-368, the user's addition) jewellery many wear, not a mark)
  const pierced = (p) => (p.looks.jewellery ?? []).some((j) => !['finger', 'neck', 'wrist', 'arm'].includes(jewelModelOf(jewelEntry(j).id)?.kind));
  const marked = P.filter((p) => p.looks.freckles || pierced(p) || p.looks.marks);
  assert.ok(marked.length >= 2 && marked.length < 8, `marks on some: ${marked.length} of 8`);
  console.log('# ' + P.map((p) => `${p.sex[0]} ${p.looks.hair} ${p.looks.face.head}${p.looks.freckles ? ' freckles' : ''}${p.looks.jewellery ? ' ' + p.looks.jewellery : ''}${p.looks.marks ? ' tattoo' : ''}`).join(' · '));
});

test('a seed is always the same person; a crowd shares its heads among the rules\' variants; his own choices win', () => {
  assert.deepEqual(personOf(20), personOf(20));
  assert.equal(personOf('Ann').variant, seedHash('Ann') % PERSON_RULES.variants);
  // the sex forced: the rest of him drawn the same
  const w = personOf(33, undefined, { sex: 'woman' }), m = personOf(33, undefined, { sex: 'man' });
  assert.equal(w.sex, 'woman');
  assert.equal(m.sex, 'man');
  assert.equal(w.looks.skin, m.looks.skin);
  // a figure's looks: nothing filled without person; with it his own hair and slider kept
  const L = { skin: 'dark' };
  assert.equal(personLooks(L), L);
  const F = personLooks({ person: true, seed: 46, hair: 'short', face: { noseLength: 0.9 } });
  assert.equal(F.hair, 'short');
  assert.equal(F.face.noseLength, 0.9);
  assert.ok(F.face.ident.length === PERSON_RULES.identity.modes, 'his identity modes from his person');
  assert.equal(F.seed, 46);
});
