// WP-GROOM2 (AAA-10's Left: "a beast's groom its kind's coat's, not the animal's own"): a hoofed beast's or a fox's
// groom is its kind's coat's (its library entry's coats.<coat>.groom and groomFlow) by default; the animal's own groom
// (a.groom) sets only the fields it has over it (length, density, clump, curl, lie, the tips' colours, the flow). Its
// hide's shells (render/beasts.js setBeastGroom) and its coat cards (render/coatCards.js creatureRegions overKind) draw
// the merged groom. Numbers: src/files/rules/fur.json (own.cache).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { beastGroom, ownGroomKey, GROOM_FIELDS, kindFlows } from '../src/sim/kindGroom.js';
import { normalizeGroom, resolveGroom } from '../src/sim/groom.js';
import { SPECIES } from '../src/files/creatures.js';
import { buildBeast, setBeastGroom } from '../src/render/beasts.js';

const entry = (d) => JSON.parse(readFileSync(new URL(`../public/library/objects/creatures/animals/${d}/entry.json`, import.meta.url), 'utf8'));
const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const HORSE = entry('horse');
const BAY = HORSE.coats.bay.groom;

test('a beast’s groom: its kind’s coat’s by default, its own fields over it, nothing else of its own', () => {
  // none of its own: the kind's coat as it is, its flow the kind's
  const K = beastGroom(BAY, HORSE.groomFlow, null);
  assert.equal(K.own, false);
  assert.deepEqual(K.groom.regions, BAY.regions, 'the kind’s regions');
  assert.deepEqual(K.flow, HORSE.groomFlow, 'the kind’s flow');
  // its own trunk longer and its legs' tips paler: those fields alone; its colours, lie and the other regions the kind's
  const own = { regions: { trunk: { len: 0.006 }, leg: { tip: '#a08060' } } };
  const M = beastGroom(BAY, HORSE.groomFlow, own);
  assert.equal(M.own, true);
  assert.equal(M.groom.regions.trunk.len, 0.006, 'its own length');
  for (const f of ['dens', 'clump', 'curl', 'lie', 'root', 'tip', 'pattern']) assert.equal(M.groom.regions.trunk[f], BAY.regions.trunk[f], `the trunk’s ${f} its kind’s`);
  assert.equal(M.groom.regions.leg.tip, '#a08060');
  assert.equal(M.groom.regions.leg.len, BAY.regions.leg.len, 'the legs’ length its kind’s');
  assert.deepEqual(M.groom.regions.head, BAY.regions.head, 'the head untouched');
  assert.deepEqual(BAY.regions.trunk.len, 0.0032, 'the kind’s coat itself not changed');
  // each field it may set
  assert.deepEqual(GROOM_FIELDS, ['len', 'dens', 'clump', 'curl', 'lie', 'root', 'tip', 'pattern', 'patCol']);
  const all = { len: 0.01, dens: 0.4, clump: 0.5, curl: 0.3, lie: 0.2, root: '#101010', tip: '#202020', pattern: 'tipped', patCol: '#303030' };
  assert.deepEqual(beastGroom(BAY, null, { regions: { muzzle: all } }).groom.regions.muzzle, all, 'every field its own');
  // its flow: by region over the kind's (an entry's name groomFlow taken too)
  const F = beastGroom(BAY, HORSE.groomFlow, { flow: { leg: [0, 0, -1] } }).flow;
  assert.deepEqual(F.leg, [0, 0, -1]);
  assert.deepEqual(F.trunk, HORSE.groomFlow.trunk, 'the trunk’s the kind’s');
  assert.deepEqual(beastGroom(BAY, HORSE.groomFlow, { groomFlow: { head: [0, 1, 0] } }).flow.head, [0, 1, 0]);
  assert.equal(beastGroom(BAY, HORSE.groomFlow, { flow: { leg: [0, 'x', 1] } }).own, false, 'a bad flow is none');
  // the brushes' grid: its own where it has one, else the kind's
  assert.equal(beastGroom({ ...BAY, cells: 'K', h: 0.02 }, null, own).groom.cells, 'K');
  const C = beastGroom({ ...BAY, cells: 'K', h: 0.02 }, null, { cells: 'O', h: 0.01 }).groom;
  assert.deepEqual([C.cells, C.h], ['O', 0.01]);
  // no kind's coat: its own over the base (resolveGroom fills the rest)
  assert.deepEqual(beastGroom(null, null, own).groom.regions.trunk, { len: 0.006 });
  assert.equal(beastGroom(null, null, null).groom, null, 'neither: none');
  // resolved: the base's fields under both
  const R = resolveGroom('animal', { species: 'horse', coat: 'bay' }, M.groom, { SPECIES }).regions;
  assert.equal(R.trunk.len, 0.006);
  assert.equal(R.trunk.root, BAY.regions.trunk.root);
  assert.equal(kindFlows(M.flow).leg[1] < -0.9, true, 'its legs’ hair still down them');
});

test('an animal’s own groom keeps its flow; its key is what the shells read', () => {
  const g = normalizeGroom({ regions: { trunk: { len: 0.01 } }, flow: { leg: [0, -1, 0], nose: [1, 0, 0], tail: [0, 'x', 0] } }, 'animal');
  assert.deepEqual(g.flow, { leg: [0, -1, 0] }, 'its regions’ flows, the bad and unknown left out');
  assert.deepEqual(normalizeGroom({ groomFlow: { head: [0, 1, 0] } }, 'animal'), { v: 1, flow: { head: [0, 1, 0] } }, 'a flow alone is a groom');
  assert.equal(normalizeGroom({ flow: { leg: [0, -1, 0] } }, 'human'), null, 'a man’s has none');
  assert.equal(normalizeGroom({ flow: { leg: [0, -1, 0] } }, 'dog'), null, 'nor a dog’s (its comb lays it)');
  // the key
  assert.equal(ownGroomKey(null), '');
  assert.equal(ownGroomKey({ v: 1 }), '');
  assert.equal(ownGroomKey({ cells: 'abc' }), '', 'the brushes’ grid alone: the hide’s shells do not read it');
  const a = ownGroomKey({ regions: { trunk: { len: 0.01, lie: 0.5 }, leg: { dens: 0.5 } } });
  const b = ownGroomKey({ regions: { leg: { dens: 0.5 }, trunk: { len: 0.01, lie: 0.5 } }, cells: 'x' });
  assert.ok(a && a === b, 'the same fields, one key');
  assert.notEqual(a, ownGroomKey({ regions: { trunk: { len: 0.02, lie: 0.5 }, leg: { dens: 0.5 } } }));
  assert.notEqual(ownGroomKey({ flow: { leg: [0, -1, 0] } }), '', 'a flow its key');
});

test('a horse draws its kind’s coat on its shells by default, its own fields over it on shells of its own', () => {
  const P = buildBeast('horse', 'bay', 1, { seed: 0.1 });
  assert.ok(P, 'the horse’s figure read');
  const T = P.T;
  assert.equal(P.lods, T.lods, 'no groom of its own: the template’s shells, shared');
  assert.equal(P.merged[0].geometry, T.lods[0]);
  assert.equal(P.groomOwn, null);
  // its own trunk 1.5 × as long: its own shells, the template's attributes shared but its groom's
  const own = { regions: { trunk: { len: BAY.regions.trunk.len * 1.5 } } };
  const A = buildBeast('horse', 'bay', 1, { seed: 0.2, groom: own });
  assert.equal(A.T, T, 'the same template');
  assert.notEqual(A.lods, T.lods, 'its own levels');
  const g = A.merged[0].geometry, g0 = T.lods[0];
  assert.equal(g.attributes.position, g0.attributes.position, 'the hide’s place shared');
  assert.equal(g.attributes.aShell, g0.attributes.aShell, 'its shells shared');
  assert.equal(g.index, g0.index);
  assert.notEqual(g.attributes.aKindG, g0.attributes.aKindG, 'its groom its own');
  assert.equal(g.instanceCount, g0.instanceCount);
  const k0 = T.kindGroom.trunk.k, k1 = A.kindGroom.trunk.k;
  const lim = FUR_RULES.hide.lenMax;
  assert.ok(Math.abs(k1 - Math.min(lim, k0 * 1.5)) < 1e-6, `its trunk 1.5 × its kind’s (${k0} → ${k1})`);
  assert.equal(A.kindGroom.leg.k, T.kindGroom.leg.k, 'its legs its kind’s');
  // only the trunk's vertices changed; the way it lies the kind's (its lie not its own)
  const G0 = g0.attributes.aKindG.array, G1 = g.attributes.aKindG.array;
  let same = 0, diff = 0;
  for (let i = 0; i < G0.length; i += 4) G0[i] === G1[i] ? same++ : diff++;
  assert.ok(diff > 0 && same > 0, `some vertices longer (${diff}), the rest as the kind’s (${same})`);
  assert.deepEqual(Array.from(g.attributes.aKindF.array), Array.from(g0.attributes.aKindF.array), 'its flow its kind’s');
  // a second horse with the same fields: the same shells
  const B = buildBeast('horse', 'bay', 1, { seed: 0.3, groom: JSON.parse(JSON.stringify(own)) });
  assert.equal(B.lods, A.lods, 'one set of shells for one own groom');
  // its farther levels its own too
  A.setLod(1);
  assert.equal(A.merged[0].geometry, A.lods[1]);
  assert.equal(A.lods[1].instanceCount, T.lods[1].instanceCount);
  // its own flow: its legs' lean its own
  const Fl = buildBeast('horse', 'bay', 1, { seed: 0.4, groom: { flow: { leg: [0, 0, -1] } } });
  assert.notDeepEqual(Array.from(Fl.merged[0].geometry.attributes.aKindF.array), Array.from(g0.attributes.aKindF.array), 'its legs lie its own way');
  assert.deepEqual(Fl.flows.leg, [0, 0, -1], 'its cards’ flow its own');
  // back to none: the template's
  assert.equal(setBeastGroom(A, null), false);
  assert.equal(A.lods, T.lods);
  assert.equal(A.merged[0].geometry, T.lods[1], 'at its level');
  // the cache within the rules'
  assert.ok(Number.isInteger(FUR_RULES.own.cache) && FUR_RULES.own.cache >= 1);
  for (let i = 0; i < FUR_RULES.own.cache + 3; i++) setBeastGroom(A, { regions: { head: { len: 0.002 + i * 1e-4 } } });
  assert.ok(T.own.size <= FUR_RULES.own.cache, 'no more own sets than the rules keep');
});

test('its cards read the merged groom; the renderer follows a change; the shipped animals carry none of their own', async () => {
  const { creatureRegions } = await import('../src/render/coatCards.js');
  const { loadSpeciesPresets } = await import('../src/sim/groomPresets.js');
  await loadSpeciesPresets();
  const ctx = { species: 'horse', coat: 'bay', size: 1 };
  const own = { regions: { trunk: { len: 0.006 } } };
  const R = creatureRegions('animal', ctx, own, { SPECIES }, { overKind: true });
  assert.equal(R.trunk.len, 0.006, 'its own length');
  assert.equal(R.trunk.root, BAY.regions.trunk.root, 'its kind’s colour under it');
  assert.equal(R.leg.len, BAY.regions.leg.len, 'its legs its kind’s');
  const W = creatureRegions('animal', ctx, own, { SPECIES });
  assert.notEqual(W.trunk.root, BAY.regions.trunk.root, 'without overKind (the merged creatures): its own instead of the coat, as before');
  // the wiring
  const A = src('render/animals.js');
  assert.match(A, /setBeastGroom\(F, a\.groom \?\? null\)/, 'a beast’s groom followed when it changes');
  assert.match(A, /overKind: !!F\.beast/, 'its cards over its kind’s coat');
  assert.match(src('render/coatTraceFx.js'), /F\.lods \?\? \[\]/, 'its own shells take the coat map’s texels');
  // (the shipped scenes and agents: no hoofed beast with a groom of its own, so none looks other than before)
  for (const f of ['knight', 'horse-archer', 'crusader']) {
    const j = JSON.parse(readFileSync(new URL(`../public/examples/agents/${f}.agent.json`, import.meta.url), 'utf8'));
    assert.ok(!JSON.stringify(j).includes('"animal":{'), `${f}: no animal of its own`);
  }
});
