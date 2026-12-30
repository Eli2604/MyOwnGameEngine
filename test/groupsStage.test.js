import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_PRESETS, ensureGroups, loadGroups, saveGroups, groupObject } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';
import { VoxelGridCollider } from '../src/physics/voxelCollider.js';
import { figureDressing } from '../src/operator/dressing.js';

// The 👥 Groups stage's preview (src/editor/groups/stage.js): every preset drawn by the world's own renderers
// in its little world (ai/groupBehaviour.js previewWorld) without throwing, frame after frame, the men
// as the full figures (render/enemies.js updateOperators: the world's events, its voxels under the
// ragdolls and the lights); and Place, which flushes the panel (and so draws once more) on its way to
// Edit world. The browser check of 2026-11-28 found every frame throwing there.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groupRenderers, drawGroupMembers } = await import('../src/editor/groups/stage.js');
const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
const { loadOperatorAssets } = await import('../src/operator/rig.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

const agents = AGENT_PRESETS.map(normalizeAgent);
const preset = (id) => GROUP_PRESETS.find((g) => g.id === id);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
/** The stage's renderers, the men as the full figures (in the page: once their assets are loaded). */
function renderers() {
  const scene = new THREE.Scene();
  const R = groupRenderers(scene);
  R.men.op = A;
  return { scene, R };
}

test('the preview world: what the renderers read of a sim World (events, an empty voxel grid over flat ground)', () => {
  const W = previewWorld(preset('preset-fireteam'), agents);
  assert.deepEqual(W.events, []);
  assert.equal(W.voxelAt(1, 0.5, 1), -1, 'no voxels');
  const C = VoxelGridCollider.fromWorld(W);
  assert.equal(C.solid(0, -1, 0), true, 'the ground: the floor under the grid');
  assert.equal(C.solid(0, 0, 0), false, 'open above it');
});

test('every preset previews: drawn frame after frame, played, with a threat, without throwing', () => {
  const ids = ['preset-fireteam', 'preset-sniper', 'preset-guards', 'preset-jeep', 'preset-starlings', 'preset-deer', 'preset-sheep', 'preset-wolves', 'preset-sardines', 'preset-apes', 'preset-cohort', 'preset-pikes', 'preset-horsearchers'];
  assert.deepEqual(ids.slice().sort(), GROUP_PRESETS.filter((g) => g.kind !== 'objects').map((g) => g.id).sort(), 'all the presets of agents (a group of objects, the palm grove, has no members to preview)');
  const { scene, R } = renderers();
  const cam = new THREE.Vector3(18, 16, 26);
  for (const id of ids) {
    // (one stage, the group switched as the panel switches it: a new little world each time)
    const W = previewWorld(preset(id), agents);
    assert.ok(W.members.length > 0, `${id}: its members`);
    drawGroupMembers(R, W, 0, cam);
    for (let k = 0; k < 8; k++) {
      stepGroup(W, 1 / 30);
      if (k === 4) W.threat = [6, 8];
      drawGroupMembers(R, W, 1 / 30, cam);
    }
    if (W.enemies.length) {
      // (a man's figure: shown, or his stand-in while his garments' drapes are still coming from their worker, which
      // in node they never do: FEAT-313, operator/dressing.js dressGate, docs/engine/people/city-and-crowds.md "Shown once dressed")
      // (the pool builds a few a frame, the nearest first: render/figurePool.js)
      const figs = W.enemies.map((e) => R.men.pool.of(e)).filter(Boolean);
      assert.ok(figs.length > 0, `${id}: the men as figures`);
      assert.ok(figs.every((f) => f.group.visible || figureDressing(f).length > 0), `${id}: each shown, or his stand-in while he is dressed`);
    }
  }
  assert.ok(scene.children.length > 0);
});

test('the patrol on the stage: its route and posts in its little world; walked as it plays', () => {
  const W = previewWorld(preset('preset-guards'), agents);
  const route = W.group.behaviour.route;
  assert.equal(route.length, 4);
  assert.equal(route.filter((q) => q.post).length, 2, 'two posts');
  const { R } = renderers();
  const p0 = W.enemies[0].p.slice();
  for (let k = 0; k < 90; k++) {
    stepGroup(W, 1 / 30);
    drawGroupMembers(R, W, 1 / 30, null);
  }
  assert.ok(Math.hypot(W.enemies[0].p[0] - p0[0], W.enemies[0].p[2] - p0[2]) > 0.3 || W.wait > 0, 'on the move (or waiting at the post)');
});

test('Place: the panel flushed (the stage hidden on the way to Edit world) draws again without throwing; the patrol placed with its route', async () => {
  const S = memory();
  ensureGroups(S);
  const { R } = renderers();
  let W = null;
  const box = doc.createElement('div');
  doc.body.append(box);
  let placed = null;
  const P = mountGroupsPanel(box, {
    groups: () => loadGroups(S),
    agents: () => agents,
    save: (L) => saveGroups(L, S),
    groupId: 'preset-fireteam',
    // (the stage's onChange: a new little world, drawn at once)
    onChange: (G) => {
      W = previewWorld(G, agents);
      drawGroupMembers(R, W, 0, null);
    },
    // (editor.js placeGroup: the object made, then setMode('edit') hides the stage, which flushes the panel)
    place: (G) => {
      placed = groupObject(G, agents);
      P.flush();
    },
  });
  // switching groups and sections: each drawn
  for (const id of ['preset-deer', 'preset-starlings', 'preset-sardines', 'preset-apes', 'preset-guards']) {
    assert.equal(P.select(id).id, id);
    assert.equal(W.group.id, id, `${id}: the view follows the group picked`);
  }
  for (const k of ['members', 'behaviour', 'place']) {
    P.section(k);
    assert.equal(P.active(), k);
  }
  // (the old sections, WP-GROUPSUX: their foldable group unfolded in a section that shows it)
  for (const k of ['formation', 'home']) {
    P.section(k);
    assert.equal(P.active(), 'members');
    assert.ok(P.el.props.querySelector(`[data-id="grpFold-${k}"]`));
  }
  P.section('place');
  P.el.props.querySelector('[data-id="grpPlace"]').click();
  assert.equal(placed?.type, 'agentGroup');
  assert.equal(placed.params.name, 'Guard patrol');
  assert.match(placed.params.patrolPath, /^0,0 6s look; 16,0; 16,-16 6s look; 0,-16$/, 'its route, editable in ◇ Patrols');
  box.remove();
});

test('Place: the group placed is the one selected, its own properties shown (not the World and Weather)', async () => {
  globalThis.localStorage ??= memory();
  const { Editor } = await import('../src/editor/editor.js');
  const scene = { objects: [{ type: 'crate', x: 2, z: 2 }], world: { size: [40, 10, 40] } };
  const shown = [];
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, {
    ctx: { scene, view: {}, restart() {}, state: {} },
    sel: -1,
    mode: 'groups',
    snapshot() {},
    setHint() {},
    async setMode(m) { ed.mode = m; },
    // (select shows the panel: what is selected when the rebuild shows it)
    select(i) { ed.sel = i; shown.push(ed.node()?.type ?? 'world'); },
  });
  await ed.placeGroup(preset('preset-guards'));
  assert.equal(ed.node()?.type, 'agentGroup');
  assert.equal(shown.at(-1), 'agentGroup', 'the rebuild shows the group placed');
  // (picked from the outliner: its params are the model's, so the panel has them)
  const { MODELS } = await import('../src/models/index.js');
  for (const k of ['name', 'kind', 'side']) assert.ok(k in MODELS.agentGroup.params && k in ed.node().params, k);
});
