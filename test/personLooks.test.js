import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personOf, personLooks, seedHash, PERSON_RULES, personBody, classBody, agentBodyOf } from '../src/sim/personLooks.js';
import { stature, BODY_FIELDS } from '../src/sim/body.js';
import { layersKey } from '../src/sim/bodyLayers.js';
import SCULPT from '../src/files/rules/bodySculpt.json' with { type: 'json' };
import { HAIR_STYLES } from '../src/sim/groom.js';
import { jewelEntry, jewelModelOf } from '../src/sim/headJewellery.js';
import { HAIR_ACC } from '../src/sim/hairAccessories.js';

// FEAT-291 (WP-FACE): "they look very much like each other, all male, don't see much difference in nose, ear, eyes or mouth
// formation and the hair is same style also the same type of wimpers, no freckles, tatoos, piercings or scars": each
// figure a different person by its seed (sim/personLooks.js, src/files/rules/personLooks.json).

// (the seeds human.html gives its figures: 7 + 13 i)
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
  const pierced = (p) => (p.looks.jewellery ?? []).some((j) => !['finger', 'neck', 'wrist', 'arm', 'haircrown', 'hairband', 'hairclip', 'hairtie'].includes(jewelModelOf(jewelEntry(j).id)?.kind));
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
  // a figure's looks: nothing filled with person false (WP-PERSON2: on by default since, was opt-in); with it his own hair and slider kept
  const L = { skin: 'dark', person: false };
  assert.equal(personLooks(L), L);
  assert.ok(personLooks({ skin: 'dark', seed: 46 }).face.ident.length === PERSON_RULES.identity.modes, 'a person by default');
  const F = personLooks({ person: true, seed: 46, hair: 'short', face: { noseLength: 0.9 } });
  assert.equal(F.hair, 'short');
  assert.equal(F.face.noseLength, 0.9);
  assert.ok(F.face.ident.length === PERSON_RULES.identity.modes, 'his identity modes from his person');
  assert.equal(F.seed, 46);
});

// FEAT-349 WP-PERSONBODY: "the neck's length is the body's, not drawn by seed for agents": personOf's body (height, build,
// neck length) on the figures drawn for agents, as a few classes (bodySculpt.json person.classes): a crowd shares bakes and fits.
test('every agent his own body: height, build and neck by his seed, within the ranges, a few classes shared, the same for a seed', () => {
  const PB = SCULPT.person, C = PB.classes;
  for (let s = 0; s < 48; s++) {
    const P = personOf(s), b = P.build;
    assert.ok(b.height >= PB.height[0] && b.height <= PB.height[1] && b.neck >= PB.neck[0] && b.neck <= PB.neck[1], 'within the ranges');
    for (const k of Object.keys(BODY_FIELDS)) assert.ok(P.body[k] >= BODY_FIELDS[k].min && P.body[k] <= BODY_FIELDS[k].max, k + ' within its field');
  }
  const men = new Map(), women = new Map();
  for (let s = 0; s < 200; s++) {
    const B = personBody('agent' + s, 'man'), W = personBody('agent' + s, 'woman');
    assert.equal(personBody('agent' + s, 'man'), B, 'the same object for his seed');
    assert.equal(B.preset, 'average');
    assert.equal(W.preset, 'woman');
    men.set(B, stature(B));
    women.set(W, stature(W));
  }
  // a few bakes (the muscle and fat) for a crowd: fatness × muscle classes a sex
  const bakes = new Set([...men.keys(), ...women.keys()].map((B) => layersKey(B.layers)));
  assert.ok(bakes.size >= 6 && bakes.size <= 2 * C.fatness.length * C.muscle.length, `${bakes.size} bakes`);
  const H = [...men.values()], hs = new Set(H.map((h) => h.toFixed(3)));
  assert.ok(hs.size >= 3, 'heights that differ: ' + [...hs].join(', '));
  const span = Math.max(...H) - Math.min(...H);
  assert.ok(span > 0.06 && span < 0.2, `about ±5 cm round a man's 1.8 m (${span.toFixed(3)} m)`);
  assert.ok(new Set([...men.keys()].map((B) => B.neck)).size >= 2, 'necks that differ');
  // a class's body: the same object for the same class
  assert.equal(classBody('man', { fatness: 0.31, muscle: 0.4, height: 1.03, neck: 1.07 }), classBody('man', { fatness: 0.29, muscle: 0.37, height: 1.04, neck: 1.1 }));
  // an agent: his looks' seed, else his id; no looks a man; looks (WP-PERSON2: a person by default) his person's sex unless
  // they settle it (a beard: a man); person false a man unless they say a woman; no seed, none
  assert.equal(agentBodyOf({ id: 5 }, null), personBody(5, 'man'));
  assert.equal(agentBodyOf({ id: 5 }, { seed: 'x' }), personBody('x', personOf('x').sex));
  assert.equal(agentBodyOf({ id: 5 }, { seed: 'x', beard: 'stubble' }), personBody('x', 'man'));
  assert.equal(agentBodyOf({ id: 5 }, { seed: 'x', person: false }), personBody('x', 'man'));
  assert.equal(agentBodyOf({ id: 5 }, { face: { fem: 1 } }).preset, 'woman');
  assert.equal(agentBodyOf({ id: 5 }, { person: true }).preset, personOf(5).sex === 'woman' ? 'woman' : 'average');
  assert.equal(agentBodyOf({}, null), null);
});

// FEAT-468 (WP-PEOPLEREAL, the user's 873): the crowd wears hair accessories now and then (hairAccessories.json crowd):
// a tie only on a tied style, a band or clip only where the rules let it, one on the crown at most, a share by the rules
test('a crowd\'s hair accessories: only where the hair fits, one on the crown at most, now and then', () => {
  const HA = HAIR_ACC.crowd;
  assert.ok(HA?.woman && HA?.man, 'the rules by sex');
  const P = Array.from({ length: 400 }, (_, s) => personOf('acc' + s));
  let worn = 0;
  for (const p of P) {
    const acc = (p.looks.jewellery ?? []).map((j) => [j, jewelModelOf(jewelEntry(j).id)?.kind]).filter(([, k]) => /^hair/.test(k ?? ''));
    if (acc.length) worn++;
    for (const [j, kind] of acc) {
      const C = HA[p.sex]?.[kind];
      assert.ok(C, `${j}: a kind the rules give a ${p.sex}`);
      assert.ok(!C.hair || C.hair.includes(p.looks.hair), `${j} on ${p.looks.hair}: a style it fits`);
      if (kind === 'hairtie') assert.ok(['ponytail', 'bun', 'braids', 'updo'].includes(p.looks.hair), `a tie only on a tied style (${p.looks.hair})`);
    }
    assert.ok(acc.filter(([, k]) => k === 'haircrown' || k === 'hairband').length <= 1, 'one on the crown at most');
  }
  assert.ok(worn > 8 && worn < 240, `some wear one, not all: ${worn} of 400`);
  // the same seed, the same pieces
  assert.deepEqual(personOf('acc7').looks.jewellery, personOf('acc7').looks.jewellery);
});
