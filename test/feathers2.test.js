// WP-FEATHERS2 (AAA-11): feathers that hold up at a metre. The occlusion between the layers (each card's ambient by its
// depth in the stack, the contact shade at its root under the one in front), each feather its own lift, yaw, length and
// shade within its tract's ranges and its vane's normal tilted, the crown's stray feathers (the neck's rooted inside the
// head) laid down the nape, the film's sheen where real birds show it and in the sky's light, and the close grass parted
// round the small birds on the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import RULES from '../src/files/rules/coats.json' with { type: 'json' };
import { featherAmbient, rootCover, contactShade, featherJitter, FEATHER_AO, FEATHER_JITTER, FEATHER_IRI, FEATHER_GRASS } from '../src/sim/featherCoat.js';
import { featherLayout, cardOcclusion, cardKey, jitterCards, packOcclusion, unpackOcclusion, neckOf, neckFeather, defaultTracts, plumageOf, cardColours, FeatherRenderer, featherState, FEATHER_GLSL, FEATHERLESS } from '../src/render/feathers.js';
import { normalizeTracts } from '../src/sim/featherCoat.js';
import { buildAnimal } from '../src/render/animals.js';
import { SPECIES, COATS } from '../src/files/creatures.js';
import { birdNests } from '../src/render/grassFur.js';

const BIRDS = Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'bird' && !FEATHERLESS.has(k));
const egg = (p, c, R) => Math.hypot((p[0] - c[0]) / R[0], (p[1] - c[1]) / R[1], (p[2] - c[2]) / R[2]);
const layoutOf = (sp) => {
  const F = buildAnimal(sp, undefined, 1);
  // (the head and the body where its figure has them: a goose's head up its long neck, its own egg, WP-SEABIRDS)
  const geo = { neckAt: F.neck.position.toArray(), headAt: F.head.position.toArray(), headK: F.B.headK, bodyR: F.B.body?.map((v) => v * F.L) };
  return { F, geo, cards: featherLayout(sp, F.B, F.L, F.half, 1, true, null, geo) };
};

test('the occlusion by the layer\u2019s depth: the top none, each layer under it darker, the down darkest, capped', () => {
  const L = RULES.feathers.layers;
  const top = Math.max(...Object.values(L));
  assert.equal(featherAmbient('back'), 0, 'the top layer none');
  assert.equal(featherAmbient('head'), 0);
  // deeper, darker: by perDepth a layer
  const keys = Object.keys(L).sort((a, b) => L[b] - L[a]);
  for (let i = 1; i < keys.length; i++) assert.ok(featherAmbient(keys[i]) >= featherAmbient(keys[i - 1]), `${keys[i]} under ${keys[i - 1]}`);
  assert.ok(Math.abs(featherAmbient('primaries') - FEATHER_AO.perDepth * (top - L.primaries)) < 1e-9);
  assert.ok(featherAmbient('primaries') > featherAmbient('coverts') && featherAmbient('coverts') > featherAmbient('small'));
  assert.equal(featherAmbient('down'), FEATHER_AO.down);
  // the wing's cover by its fold adds, never past max
  assert.ok(featherAmbient('secondaries', 0.3) > featherAmbient('secondaries'));
  assert.equal(featherAmbient('primaries', 5), FEATHER_AO.max);
  // the cards: by their place in the stack; the down under all; the head's and the back's top none
  const { F, cards } = layoutOf('eagle');
  const T = normalizeTracts(defaultTracts('eagle'));
  const occ = cardOcclusion(cards, T, F.L, F.half);
  const mean = (pred, w = 'folded') => {
    const ix = cards.map((c, i) => i).filter((i) => pred(cards[i]));
    return ix.reduce((a, i) => a + occ[w][i], 0) / ix.length;
  };
  assert.ok(mean((c) => c.kind === 6) >= mean((c) => cardKey(c) === 'primaries'), 'the down darkest');
  assert.ok(mean((c) => cardKey(c) === 'primaries') > mean((c) => cardKey(c) === 'coverts'), 'the primaries under the coverts');
  assert.ok(mean((c) => cardKey(c) === 'coverts') > mean((c) => cardKey(c) === 'small'), 'the greater coverts under the small');
  assert.ok(mean((c) => cardKey(c) === 'primaries', 'folded') > mean((c) => cardKey(c) === 'primaries', 'spread'), 'folded under the coat');
  cards.forEach((c, i) => c.region === 'head' && assert.equal(occ.folded[i], 0));
  for (const o of occ.folded) assert.ok(o >= 0 && o <= FEATHER_AO.max + 1e-6);
  // the body's rows alike (no bands): the back's top cards the same in every row
  const top0 = cards.map((c, i) => [c, occ.folded[i]]).filter(([c]) => c.region === 'body' && c.kind === 5 && c.up > 0.6);
  assert.ok(top0.length > 4 && top0.every(([, o]) => Math.abs(o - top0[0][1]) < 1e-6), 'no row darker than another');
  // the cover: each card's root under the one in front, by its key
  cards.forEach((c, i) => assert.ok(Math.abs(occ.cover[i] - rootCover(cardKey(c))) < 1e-6));
  assert.ok(rootCover('back') > rootCover('primaries') && rootCover('down') === 0);
});

test('the contact shade at the root: darkest under the feather in front, none past its round tip, scalloped', () => {
  const C = FEATHER_AO.contact;
  const cov = rootCover('back');
  assert.ok(Math.abs(contactShade(0, 0, cov) - C.k) < 0.02, 'at the root');
  assert.equal(contactShade(cov * 1.4 + C.soft, 0, cov), 0, 'the exposed tip');
  let last = Infinity;
  for (let s = 0; s <= 1; s += 0.05) {
    const v = contactShade(s, 0.3, cov);
    assert.ok(v <= last + 1e-9 && v >= 0 && v <= C.k);
    last = v;
  }
  // (the round tips over it: covered further at its edges than its middle)
  assert.ok(contactShade(cov * 0.9, 1, cov) > contactShade(cov * 0.9, 0, cov));
  assert.equal(contactShade(0, 0, 0), 0, 'the down none');
  // packed into aMore.z with the darkening and read back as the shader does
  for (const [o, c] of [[0, 0], [0.37, 0.55], [0.6, 0.3], [0.99, 1]]) {
    const u = unpackOcclusion(packOcclusion(o, c));
    assert.ok(Math.abs(u.occ - Math.min(0.99, o)) < 1e-6 && Math.abs(u.cover - c) < 1e-6, `${o} ${c}`);
  }
  assert.ok(FEATHER_GLSL.FRAG_COLOUR.includes('uFeatherAO') && FEATHER_GLSL.FRAG_COLOUR.includes('fract(vMore.z)'), 'the shader reads it');
  assert.ok(!FEATHER_GLSL.FRAG_COLOUR.includes('0.92 + 0.16'), 'the shade by the file, not a constant');
});

test('the jitter: each feather its own within its key\u2019s ranges, by the bird\u2019s seed; the vanes tilted', () => {
  for (const [key, R] of Object.entries(FEATHER_JITTER.keys)) {
    const seen = { lift: [], yaw: [], len: [], shade: [] };
    for (let s = 0; s < 6; s++)
      for (let i = 0; i < 60; i++) {
        const j = featherJitter(key, s * 0.137, i);
        assert.ok(j.lift >= 0 && j.lift <= R.lift + 1e-12, `${key} lift ${j.lift}`);
        assert.ok(Math.abs(j.yaw) <= R.yaw + 1e-12 && Math.abs(j.len) <= R.len + 1e-12 && Math.abs(j.shade) <= R.shade + 1e-12, key);
        for (const k in seen) seen[k].push(j[k]);
      }
    // spread over its range, not bunched
    for (const k of ['yaw', 'len', 'shade']) {
      const v = seen[k], span = Math.max(...v) - Math.min(...v);
      assert.ok(span > 1.4 * R[k], `${key} ${k} spread ${span}`);
    }
  }
  assert.deepEqual(featherJitter('back', 0.3, 7), featherJitter('back', 0.3, 7), 'by its seed');
  assert.notDeepEqual(featherJitter('back', 0.3, 7), featherJitter('back', 0.6, 7), 'another bird another');
  // the cards: the eagle's small coverts no row of planks
  const { cards } = layoutOf('eagle');
  const before = cards.map((c) => ({ len: c.len, yaw: c.yaw, pitch: c.pitch }));
  jitterCards(cards, 0.41);
  const row = cards.map((c, i) => [c, before[i]]).filter(([c]) => c.small === 1 && c.sgn > 0);
  assert.ok(row.length >= 6);
  const lens = row.map(([c, b]) => c.len / b.len), yaws = row.map(([c, b]) => c.yaw - b.yaw);
  assert.ok(Math.max(...lens) - Math.min(...lens) > 0.08, 'their lengths varied');
  assert.ok(Math.max(...yaws) - Math.min(...yaws) > 0.08, 'their yaws varied');
  for (const [c, b] of row) assert.ok(Math.abs(c.len / b.len - 1) <= FEATHER_JITTER.keys.small.len + 1e-9);
  // the body's own lift and lean for its matrix; a shade each
  const body = cards.filter((c) => c.region === 'body' && c.kind === 5);
  assert.ok(body.every((c) => c.jLift >= 0 && c.jLift <= FEATHER_JITTER.keys.back.lift + 1e-9 && Math.abs(c.jYaw) <= FEATHER_JITTER.keys.back.yaw + 1e-9));
  assert.ok(cards.every((c) => Math.abs(c.shade - 1) <= 0.2));
  // the vanes' normals tilted by the file's
  assert.ok(FEATHER_GLSL.VERT_NORMAL.includes('uFeatherTilt'));
  const R = new FeatherRenderer(new THREE.Group());
  assert.equal(R.U.uFeatherTilt.value, FEATHER_JITTER.tilt);
});

test('the crown\u2019s stray feathers: no neck feather rooted inside the head, each laid back down the nape to the body', () => {
  for (const sp of BIRDS) {
    const { F, geo, cards } = layoutOf(sp);
    // (a penguin's sleek head and neck carry no cards: test/seabirds.test.js)
    if (F.B.headCards === false) continue;
    const hr = F.B.head * F.L;
    const nk = neckOf(F.L, hr, geo);
    const neck = cards.filter((c) => c.bone === 'neck');
    assert.ok(neck.length >= 10, `${sp}: ${neck.length}`);
    for (const c of neck) {
      const root = [c.x, c.y, c.z];
      assert.ok(egg(root, nk.head, nk.hR) >= 1.03, `${sp}: a neck feather rooted inside the head`);
      // its way back and down (none rising up and back through the crown), its tip on the body
      assert.ok(c.dir0[2] < -0.3 && c.dir0[1] <= 0, `${sp}: its way ${c.dir0.map((v) => v.toFixed(2))}`);
      const tip = root.map((v, k) => v + c.dir0[k] * c.len);
      assert.ok(egg(tip, nk.head, nk.hR) > 1.2, `${sp}: its tip clear of the head`);
      assert.ok(Math.abs(egg(tip, nk.body, nk.bR) - 1) < 0.2, `${sp}: its tip on the body ${egg(tip, nk.body, nk.bR).toFixed(2)}`);
      // its face square to its way, out from the neck
      assert.ok(Math.abs(c.nrm[0] * c.dir0[0] + c.nrm[1] * c.dir0[1] + c.nrm[2] * c.dir0[2]) < 1e-6);
    }
    // drawn: the card's matrix lays it along its way (its lift aside)
    const R = new FeatherRenderer(new THREE.Group());
    const st = featherState();
    st.fluff = 0;
    const m = new THREE.Matrix4();
    for (const c of neck) {
      R.localMatrix(F, c, st, m, null);
      const o = new THREE.Vector3().applyMatrix4(m), t = new THREE.Vector3(0, 0, -1).applyMatrix4(m).sub(o).normalize();
      assert.ok(t.dot(new THREE.Vector3(...c.dir0)) > 0.97, `${sp}: drawn along its way`);
    }
  }
  // a ring's feather inside the head: moved back out of it, shorter; one all under it, none
  const nk = neckOf(1, 0.064);
  const f = neckFeather([0, 0.071, 0], Math.PI / 2, 0.085, nk);
  assert.ok(f && f.len < 0.085 && egg(f.root, nk.head, nk.hR) >= 1.03);
  assert.equal(neckFeather([0, 0.05, 0.05], Math.PI / 2, 0.02, nk), null);
});

test('the film\u2019s sheen where real birds show it, and in the sky\u2019s light (the dusk\u2019s)', () => {
  const at = (sp, coat) => {
    const F = buildAnimal(sp, coat, 1);
    const pl = plumageOf(sp, F.coat, COATS[F.coat]);
    return featherLayout(sp, F.B, F.L, F.half, 1, true).map((c) => ({ c, K: cardColours(pl, c) }));
  };
  const st = at('starling', 'starling');
  const m = (pred) => {
    const l = st.filter((x) => pred(x.c));
    return l.reduce((a, x) => a + x.K.iri, 0) / l.length;
  };
  assert.ok(m((c) => c.region === 'body' && c.up > 0.4) > m((c) => c.kind === 0), 'a starling\u2019s back more than its primaries');
  assert.ok(m((c) => c.under) < m((c) => c.kind === 3 && !c.under), 'little under the wing');
  assert.ok(st.filter((x) => x.c.kind === 6).every((x) => x.K.iri === 0), 'none on the down');
  for (const [k, v] of Object.entries(FEATHER_IRI.where)) assert.ok(v >= 0 && v <= 1, k);
  // the strengths from the file; the sky's light in the shader
  const R = new FeatherRenderer(new THREE.Group());
  assert.deepEqual(R.U.uFeatherIri.value.toArray(), [FEATHER_IRI.spec, FEATHER_IRI.base, FEATHER_IRI.sky, FEATHER_IRI.darken]);
  assert.ok(FEATHER_IRI.sky > 0 && FEATHER_GLSL.FRAG_LIGHT.includes('irradiance') && FEATHER_GLSL.FRAG_LIGHT.includes('uFeatherIri.z'));
});

test('the small birds and the grass: the close blades parted round the nearest on the ground', () => {
  const G = FEATHER_GRASS;
  const A = [
    { species: 'songbird', p: [2, 0, 0] },
    { species: 'songbird', p: [1, 0, 0], size: 1.1 },
    { species: 'songbird', p: [0.5, 3, 0], air: true },
    { species: 'songbird', p: [0.4, 2, 0], perch: 'branch' },
    { species: 'eagle', p: [0.3, 0, 0] },
    { species: 'chicken', p: [0.6, 0, 0] },
    { species: 'songbird', p: [G.near + 5, 0, 0] },
    { species: 'fox', p: [0.2, 0, 0] },
  ];
  const N = birdNests(A, [0, 1.6, 0]);
  assert.deepEqual(N.map((n) => n[0]), [0.6, 1, 2], 'the ground birds near, nearest first (not flying, perched, an eagle, far, a fox)');
  assert.ok(Math.abs(N[1][2] - G.reach * SPECIES.songbird.length * 1.1) < 1e-9 && N[1][3] === G.press);
  assert.ok(SPECIES.eagle.length > G.maxLength && SPECIES.songbird.length < G.maxLength);
  const many = Array.from({ length: 30 }, (_, i) => ({ species: 'songbird', p: [0.1 * i, 0, 0] }));
  assert.equal(birdNests(many, [0, 0, 0]).length, G.count);
  assert.deepEqual(birdNests([], [0, 0, 0]), []);
});
