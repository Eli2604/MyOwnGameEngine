import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISCIPLINES, NODES, ACT_NODE, presetTree, closeTree, levelFromTree, treePoints, can, whyNot, knows, evadeFor, proficiency, TREE_LEVELS } from '../src/ai/skills.js';
import { ARCHETYPES, ARCHETYPE_KEYS } from '../src/ai/archetypes.js';
import { ability } from '../src/ai/parkour.js';
import { pickMelee } from '../src/ai/melee.js';
import { choosePeek } from '../src/ai/peek.js';
import { squadMen } from '../src/models/squad.js';
import { SquadAI } from '../src/ai/squad.js';

test('skill tree: every node needs only nodes that exist; every act belongs to one node; every archetype has its disciplines', () => {
  for (const N of Object.values(NODES)) for (const r of N.requires) assert.ok(NODES[r], `${N.id} needs ${r}`);
  const seen = new Set();
  for (const D of Object.values(DISCIPLINES)) for (const N of Object.values(D.nodes)) for (const a of N.acts) {
    assert.ok(!seen.has(a), `act ${a} in two nodes`);
    seen.add(a);
  }
  for (const k of ARCHETYPE_KEYS) for (const d of ARCHETYPES[k].skills) assert.ok(DISCIPLINES[d], `${k}: ${d}`);
  assert.ok(Object.keys(DISCIPLINES).length >= 10);
});

test('presets: a knight cuts, clinches and has his knife but no firearm; more of it the more experienced; the tree says how experienced', () => {
  const knight = presetTree('knight', 'regular');
  for (const id of ['cut', 'guard', 'clinch', 'knife']) assert.ok(knight.includes(id), id);
  assert.ok(!knight.includes('firearms'));
  for (const k of ARCHETYPE_KEYS) {
    let prev = -1;
    for (const L of TREE_LEVELS) {
      const t = presetTree(k, L);
      assert.ok(treePoints(t) >= prev, `${k} ${L}`);
      prev = treePoints(t);
      assert.equal(levelFromTree(t, k), L, `${k}: the ${L} preset reads as ${L}`);
    }
  }
  // a node without what it needs does not count
  assert.deepEqual(closeTree(['breach']), []);
  assert.deepEqual(closeTree(['grenades', 'flashbang', 'breach']).sort(), ['breach', 'flashbang', 'grenades']);
});

test('can(): the weapon, what he has learnt, and his body; and why not', () => {
  const soldier = { weapon: 'rifle', primary: 'rifle' };
  assert.ok(can(soldier, 'fire') && can(soldier, 'rollLeft') && can(soldier, 'telekinesis'), 'no tree: everything, as before');
  const kungfu = { weapon: 'fists', loadout: 'unarmed', skills: presetTree('kungfu', 'veteran') };
  assert.equal(can(kungfu, 'fire'), false, 'a kung-fu fighter never fires a rifle');
  assert.ok(can(kungfu, 'roundKick') && can(kungfu, 'vaultSpeed'));
  assert.match(whyNot(kungfu, 'fire'), /Not trained: Firearms/);
  assert.equal(can({ weapon: 'rifle', primary: 'mg', squad: 'MG' }, 'rollLeft'), false, 'the machine gun rules out a roll');
  assert.match(whyNot({ primary: 'mg', squad: 'MG' }, 'rollLeft'), /Not with/);
  const crawler = { primary: 'rifle', crawling: true };
  assert.ok(can(crawler, 'crawl') && can(crawler, 'proneShoot'));
  assert.equal(can(crawler, 'vaultSide'), false);
  const arm = { primary: 'rifle', weapon: 'knife', wounds: { armR: 1 } };
  assert.equal(can(arm, 'fire'), false, 'an arm out: no rifle');
  assert.ok(can(arm, 'stab'), 'but the knife');
  assert.equal(knows({ skills: [] }, 'walk'), true, 'an act no node holds: anyone');
  assert.ok(proficiency({ skills: presetTree('magician', 'elite') }, 'magic') === 1);
  assert.equal(proficiency({ skills: presetTree('magician', 'recruit') }, 'military'), 0);
});

test('what he has not learnt he does not do: no parkour, no rolls (a side step instead), no strikes for a pure grappler, no peeking', () => {
  const none = { skills: ['strikes'], primary: 'rifle' };
  const a = ability(none);
  assert.equal(a.climb, 0);
  assert.equal(a.mantle, false);
  assert.ok(a.no.vaultSpeed && a.no.vaultSide);
  assert.equal(evadeFor(none, 'rollLeft'), 'sidestepLeft');
  const grappler = { skills: ['clinch', 'throws'] };
  for (let i = 0; i < 30; i++) {
    const k = pickMelee(grappler, {}, 0.7, { now: 0 });
    assert.ok(k === null || k === 'clinch' || ['hipThrow', 'shoulderThrow', 'footSweep'].includes(k), `a grappler: ${k}`);
  }
  assert.equal(choosePeek({ skills: ['firearms'], p: [0, 0, 0] }, { over: true, left: true, right: true }), null, 'not trained to peek');
  assert.ok(choosePeek({ p: [0, 0, 0] }, { over: true }), 'a soldier with no tree peeks');
});

test('a team of kung-fu fighters: none fires; soldiers as before; a tree of his own sets his experience', () => {
  const kf = squadMen({ archetype: 'kungfu' });
  assert.ok(kf.every((m) => Array.isArray(m.skills) && !m.skills.includes('firearms')));
  assert.ok(kf.every((m) => !SquadAI.prototype.armed.call({}, { ...m, canFire: true })), 'no one armed');
  const sol = squadMen({});
  assert.ok(sol.every((m) => m.skills === null), 'soldiers: no tree (everything)');
  const own = squadMen({ men: [{ skills: presetTree('soldier', 'elite') }] });
  assert.equal(own[0].skill, 'elite');
  assert.equal(ACT_NODE.throatCut, 'takedown');
});

test('the skill tree drawing: every discipline round the middle; an open one\'s nodes in a fan, all inside the frame', async () => {
  const { layoutTree } = await import('../src/editor/skillTree.js');
  const size = 360;
  const closed = layoutTree(null, size);
  assert.equal(closed.disciplines.length, Object.keys(DISCIPLINES).length);
  assert.equal(closed.nodes.length, 0);
  for (const key of Object.keys(DISCIPLINES)) {
    const L = layoutTree(key, size);
    assert.equal(L.nodes.length, Object.keys(DISCIPLINES[key].nodes).length, key);
    for (const p of [...L.disciplines, ...L.nodes]) {
      const r = p.r + 12; // (and its label)
      assert.ok(p.x - r > -4 && p.x + r < size + 4 && p.y - r > -4 && p.y + r < size + 14, `${key}: ${p.key ?? p.id} at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
    }
    // nodes do not sit on top of each other
    for (let i = 0; i < L.nodes.length; i++)
      for (let j = i + 1; j < L.nodes.length; j++) assert.ok(Math.hypot(L.nodes[i].x - L.nodes[j].x, L.nodes[i].y - L.nodes[j].y) > L.nodes[i].r * 1.5, `${key}: ${L.nodes[i].id} on ${L.nodes[j].id}`);
  }
});
