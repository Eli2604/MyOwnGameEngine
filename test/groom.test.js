import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GroomDoc, groomAt, resolveGroom, normalizeGroom, groomBase, hairLod, HAIR_LOD, wetGroom, CH, HUMAN_CELL } from '../src/sim/groom.js';
import { normalizeAgent, agentToMan } from '../src/ai/agents.js';
import { BREEDS } from '../src/files/creatures.js';
import { SPECIES } from '../src/files/creatures.js';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { QUALITY_PRESETS, QUALITY_LEVELS, LIVE } from '../src/render/quality.js';

// The sculpting tool's phase 3 (PLAN3 CM): grooming of fur and hair. The groom's fields from the
// brushes, saving and loading it with the agent, the level of detail by tier and distance, a breed's
// default coat, and what the wet does (sim/groom.js).

const xMirror = (h) => ({ ...h, p: [-h.p[0], h.p[1], h.p[2]], n: [-h.n[0], h.n[1], h.n[2]], ...(h.d ? { d: [-h.d[0], h.d[1], h.d[2]] } : {}) });
const at = (D, p) => {
  const o = new Float32Array(12);
  D.sample(p, o);
  return o;
};

test('the brushes write the groom’s fields: comb, cut, grow, thin, fill, clump, curl, paint, pattern, reset; masked places untouched', () => {
  const D = new GroomDoc(HUMAN_CELL);
  const P = [0.03, 1.7, 0.0], n = [0, 1, 0];
  D.begin();
  // a comb stroke along +z: the lean along it
  for (let k = 0; k < 6; k++) D.dab({ kind: 'comb', radius: 0.03, strength: 0.8 }, { p: [P[0], P[1], P[2] + k * 0.004], n, d: [0, 0, 1] });
  assert.ok(D.end());
  let s = at(D, P);
  assert.ok(s[CH.cz] > 0.6 && Math.abs(s[CH.cx]) < 0.05 && Math.abs(s[CH.cy]) < 0.05, `combed along z: ${[s[CH.cx], s[CH.cy], s[CH.cz]]}`);
  // the comb laid on the surface: a stroke into it (along its normal) leaves nothing
  D.begin();
  assert.equal(D.dab({ kind: 'comb', radius: 0.03, strength: 1 }, { p: [0.3, 1.7, 0], n, d: [0, 1, 0] }), 0);
  D.end();
  // cut, then grow back: the length's factor below and then above the base
  D.begin();
  D.dab({ kind: 'cut', radius: 0.03, strength: 1 }, { p: P, n });
  D.end();
  s = at(D, P);
  assert.ok(2 ** s[CH.len] < 0.7, 'cut shorter');
  D.begin();
  for (let k = 0; k < 3; k++) D.dab({ kind: 'grow', radius: 0.03, strength: 1 }, { p: P, n });
  D.end();
  assert.ok(2 ** at(D, P)[CH.len] > 1.2, 'grown longer');
  for (const [kind, ch, sign] of [['thin', CH.dens, -1], ['fill', CH.dens, 0], ['clump', CH.clump, 1], ['curl', CH.curl, 1], ['pattern', CH.pw, 1]]) {
    const before = at(D, P)[ch];
    D.begin();
    D.dab({ kind, radius: 0.03, strength: 0.6 }, { p: P, n });
    D.end();
    const after = at(D, P)[ch];
    if (sign) assert.ok(sign * (after - before) > 0.05, `${kind}: ${before} → ${after}`);
    else assert.ok(after > before, kind);
  }
  // paint: the colour where brushed, its weight; unpainted places keep none
  D.begin();
  D.dab({ kind: 'paint', radius: 0.03, strength: 1, colour: '#ff2000' }, { p: P, n });
  D.end();
  s = at(D, P);
  assert.ok(s[CH.cw] > 0.9 && s[CH.r] > 0.9 && s[CH.b] < 0.1, 'painted red');
  assert.equal(at(D, [0.5, 1.7, 0])[CH.cw], 0);
  // the fields as drawn: the region's with the grid's over it
  const G = resolveGroom('human', { hair: 'short', hairColour: '#3a2a1c' }, null, {}, D);
  const f = groomAt(G, G.regions.scalp, P);
  assert.ok(f.len > G.regions.scalp.len && f.clump > G.regions.scalp.clump && f.curl > G.regions.scalp.curl);
  assert.ok(f.root[0] > 0.9 && f.tip[0] > 0.9, 'the paint root to tip');
  assert.ok(f.comb[2] > 0.5);
  // the mask: a masked place is not brushed
  const M = new GroomDoc(HUMAN_CELL);
  M.begin();
  M.dab({ kind: 'mask', radius: 0.03, strength: 1 }, { p: P, n });
  M.dab({ kind: 'cut', radius: 0.03, strength: 1 }, { p: P, n });
  M.end();
  assert.ok(Math.abs(at(M, P)[CH.len]) < 0.05, 'held by the mask');
  M.invertMask();
  assert.ok(M.maskAt(P) < 0.05);
  // reset: back to the base
  D.begin();
  for (let k = 0; k < 4; k++) D.dab({ kind: 'reset', radius: 0.04, strength: 1 }, { p: P, n });
  D.end();
  s = at(D, P);
  assert.ok(Math.abs(s[CH.len]) < 0.05 && Math.abs(s[CH.clump]) < 0.05, 'reset');
});

test('symmetry, undo and redo by stroke', () => {
  const D = new GroomDoc(HUMAN_CELL);
  D.begin();
  D.dab({ kind: 'cut', radius: 0.03, strength: 1, mirror: true }, { p: [0.05, 1.6, 0], n: [1, 0, 0] }, xMirror);
  D.end();
  assert.ok(2 ** at(D, [-0.05, 1.6, 0])[CH.len] < 0.7, 'the other side cut too');
  const n1 = D.size;
  D.begin();
  D.dab({ kind: 'grow', radius: 0.03, strength: 1 }, { p: [0.2, 1.2, 0], n: [0, 0, 1] });
  D.end();
  assert.ok(D.size > n1);
  assert.ok(D.undo());
  assert.equal(D.size, n1);
  assert.ok(2 ** at(D, [0.05, 1.6, 0])[CH.len] < 0.7, 'the first stroke kept');
  assert.ok(D.undo());
  assert.equal(D.size, 0);
  assert.equal(D.undo(), false);
  assert.ok(D.redo() && D.redo());
  assert.ok(D.size > n1);
});

test('saved and loaded: compact, the same fields back; with the agent (a man’s looks, a dog’s, an animal’s) into a squad', () => {
  const D = new GroomDoc(HUMAN_CELL);
  D.begin();
  for (let k = 0; k < 10; k++) D.dab({ kind: 'comb', radius: 0.04, strength: 0.7 }, { p: [0.01 * k, 1.72, 0.02], n: [0, 1, 0], d: [1, 0, 0.2] });
  D.dab({ kind: 'paint', radius: 0.03, strength: 0.8, colour: '#c0a060' }, { p: [0.04, 1.72, 0.02], n: [0, 1, 0] });
  D.end();
  const s = D.encode();
  const E = GroomDoc.decode(s, HUMAN_CELL);
  assert.equal(E.size, D.size);
  assert.equal(E.encode(), s);
  for (const p of [[0.03, 1.72, 0.02], [0.08, 1.725, 0.025]]) assert.deepEqual(Array.from(at(E, p)), Array.from(at(D, p)));
  // compact: a combed cell ~6 bytes, ~8 base64 characters, a painted one more
  assert.ok(s.length / D.size < 16, `${(s.length / D.size).toFixed(1)} chars a cell`);
  // with the agent: the groom in his looks, cleaned
  const groom = { regions: { scalp: { len: 0.05, root: '#AABBCC', bogus: 3 }, nope: { len: 1 } }, cells: s, h: HUMAN_CELL };
  const A = normalizeAgent({ kind: 'human', looks: { hair: 'long', groom } });
  assert.deepEqual(A.looks.groom, { v: 1, regions: { scalp: { len: 0.05, root: '#aabbcc' } }, cells: s, h: HUMAN_CELL });
  const man = agentToMan(A);
  assert.equal(man.looks.groom.cells, s, 'into a squad’s man');
  assert.equal(normalizeAgent(JSON.parse(JSON.stringify(A))).looks.groom.cells, s, 'through JSON (the library)');
  assert.equal(normalizeAgent({ kind: 'human', looks: { groom: { regions: {} } } }).looks.groom, undefined, 'nothing: none kept');
  const dog = normalizeAgent({ kind: 'dog', dog: { breed: 'husky', groom: { regions: { tail: { len: 0.1 } } } } });
  assert.equal(dog.dog.groom.regions.tail.len, 0.1);
  const cat = normalizeAgent({ kind: 'animal', animal: { species: 'tiger', groom: { regions: { trunk: { pattern: 'spots' } } } } });
  assert.equal(cat.animal.groom.regions.trunk.pattern, 'spots');
  // a bad string loads as nothing, not a throw
  assert.equal(GroomDoc.decode('%%%', HUMAN_CELL).size, 0);
});

test('the level of detail by tier and distance: strands up close on high and ultra, shells at medium, painted far off', () => {
  // the presets: a hair tier on each, more a tier up
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = QUALITY_PRESETS[QUALITY_LEVELS[i - 1]], b = QUALITY_PRESETS[QUALITY_LEVELS[i]];
    assert.ok(a.hair >= b.hair && a.hairNear >= b.hairNear);
  }
  assert.equal(LIVE.hair, QUALITY_PRESETS.medium.hair, 'LIVE starts at the laptop’s');
  const P = (L) => QUALITY_PRESETS[L];
  assert.equal(hairLod(P('ultra').hair, 1, P('ultra').hairNear).mode, 'strands');
  assert.equal(hairLod(P('ultra').hair, 1, P('ultra').hairNear).cards, 1);
  assert.equal(hairLod(P('high').hair, 1, P('high').hairNear).mode, 'strands');
  assert.ok(hairLod(P('high').hair, 1, P('high').hairNear).cards < 1);
  // medium: shells only, never strands, at any distance; few shells
  for (const d of [0.3, 1, 3, 5]) {
    const L = hairLod(P('medium').hair, d, P('medium').hairNear);
    assert.notEqual(L.mode, 'strands');
    assert.ok(L.shells <= 4 && L.cards <= 0.25);
  }
  assert.equal(hairLod(P('medium').hair, 1, P('medium').hairNear).mode, 'shells');
  // far off: painted (no shells; long hair's silhouette only)
  for (const L of QUALITY_LEVELS) assert.equal(hairLod(P(L).hair, 60, P(L).hairNear).mode, 'painted');
  assert.equal(hairLod(P('low').hair, 0.5, P('low').hairNear).mode, 'painted', 'low: painted even close');
  assert.equal(HAIR_LOD.painted.shells, 0);
  // nearer is never less
  let last = Infinity;
  for (const d of [0.5, 2, 4, 8, 16, 40]) {
    const L = hairLod(3, d, 6);
    assert.ok(L.shells <= last);
    last = L.shells;
  }
});

test('a breed’s default coat: each part’s length from the breed’s fur, its tail by its kind; a species’ too', () => {
  const sh = groomBase('dog', { breed: 'shepherd' }, { BREEDS });
  assert.equal(sh.trunk.len, BREEDS.shepherd.fur);
  // (WP-FUR: the legs short and lying, rules fur.json parts.len.leg, as render/dogs.js builds its legs: dogFurParts)
  assert.equal(sh.leg.len, BREEDS.shepherd.fur * FUR_RULES.parts.len.leg, 'as render/dogs.js builds its legs');
  assert.ok(sh.leg.len <= sh.trunk.len * 0.35, 'a dog’s legs not half its body’s length (the shaggy columns)');
  assert.equal(sh.tail.len, BREEDS.shepherd.fur * 1.6, 'a bushy tail');
  const lab = groomBase('dog', { breed: 'labrador' }, { BREEDS });
  assert.ok(lab.trunk.len < sh.trunk.len, 'a labrador shorter than a shepherd');
  assert.equal(lab.tail.len, BREEDS.labrador.fur * 0.6);
  for (const r of Object.values(sh)) assert.equal(r.root, null, 'the coat’s own colours');
  const lion = groomBase('animal', { species: 'lion', coat: 'lion' }, { SPECIES });
  assert.ok(lion.mane.len > lion.trunk.len * 4, 'a lion’s mane');
  // the groom resolved with nothing stored is the base
  const G = resolveGroom('dog', { breed: 'husky' }, null, { BREEDS });
  assert.deepEqual(G.regions, groomBase('dog', { breed: 'husky' }, { BREEDS }));
  assert.equal(G.doc, null);
  // a man's: his style's and his beard's, his hair's colour, grey with age
  const m = groomBase('human', { hair: 'long', beard: 'full', hairColour: '#3a2a1c', age: 0.9 });
  assert.ok(m.scalp.len > 0.25 && m.beard.len > 0.01 && m.brows.len > 0);
  assert.notEqual(m.scalp.tip, m.scalp.root, 'grey at the tips');
  assert.equal(groomBase('human', { hair: 'none', beard: 'clean' }).scalp.dens, 0);
  assert.equal(normalizeGroom(null), null);
});

test('wet: clumped, flattened, darker, glossier; snow on top', () => {
  const f = { len: 0.03, dens: 0.9, clump: 0.2, curl: 0.3, lie: 0.6 };
  const w = wetGroom(f, 1, 0);
  assert.ok(w.clump > f.clump + 0.5, 'clumped');
  assert.ok(w.lie > f.lie && w.len < f.len, 'flattened, hanging');
  assert.ok(w.dark < 0.6 && w.gloss > 2.5, 'darker, glossier');
  const half = wetGroom(f, 0.5);
  assert.ok(half.clump > f.clump && half.clump < w.clump, 'by how wet');
  assert.deepEqual(wetGroom(f, 0), { ...f, dark: 1, gloss: 1, snow: 0 });
  assert.equal(wetGroom(f, 0, 0.7).snow, 0.7);
});
