// FEAT-419 (WP-HAIRZONE3, stage 3 of docs/plans/history/hair-growth-brushes.md): the Rig's 🌱 Where it grows block (rig/hairZonePanel.js)
// in the ✂ Groom tab (rig/groomPanel.js): 🌱 Grow here and 🪒 Shave paint a zone's mask (sim/hairMask.js) on his head, mirrored
// across his middle; undo and redo by stroke; the zones, presets and properties; saved in his groom (looks.groom.zones) and
// with the agent; the 😀 Face tab's 🧔 opening it in the sculpt mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeGroom } from '../src/sim/groom.js';
import { normalizeBody } from '../src/sim/body.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { HAIR_MASK, HairMask, hasZoneMask, zoneFullMask, zoneMaskKey } from '../src/sim/hairMask.js';
import PANEL from '../src/files/rules/hairZonePanel.json' with { type: 'json' };

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groomTab } = await import('../src/rig/groomPanel.js');
const { zoneName, freeZoneName, zoneOrder } = await import('../src/rig/hairZonePanel.js');

/** A Groom tab on a man with a fake head under the mouse: the "ray" is the head-local point itself. */
const tab = (stored = null) => {
  const saved = [];
  const T = groomTab({ kind: 'human', scene: new THREE.Scene(), stored: () => stored, save: (g) => saved.push(g), live: () => {}, pick: () => null, headPick: (R) => (R?.p ? { p: R.p, world: [0, 1.6, 0] } : null), weather: () => {} });
  return { T, saved };
};
const at = (p) => ({ p });
const sides = (M) => {
  const E = M.entries();
  return { left: E.filter((e) => e[0] > 0.004 && e[3] > 0).length, right: E.filter((e) => e[0] < -0.004 && e[3] > 0).length };
};

test('the buttons: 🌱 Grow here and 🪒 Shave in the Groom tab’s brush row, the 🌱 block with its zones', () => {
  const { T } = tab();
  const box = doc.createElement('div');
  T.draw(box);
  for (const id of ['groom-zoneGrow', 'groom-zoneShave', 'hairZones', 'zone-grow', 'zone-shave', 'zoneList', 'zonePreset', 'zoneNew', 'zoneClear', 'zoneUndo', 'zoneRadius', 'zoneFalloff', 'zoneMirror']) assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  box.querySelector('[data-id="groom-zoneGrow"]').click();
  assert.equal(T.state.brush.kind, 'zoneGrow');
  assert.equal(T.zones.state.on, true);
  assert.equal(T.zones.state.op, 'grow');
  // (a groom brush picked again: the zone tool off, its mask hidden)
  box.querySelector('[data-id="groom-comb"]').click();
  assert.equal(T.zones.state.on, false);
  assert.equal(T.zones.overlay.points.visible, false);
  // the zones' list: the head's built-in ones first, the body's last
  const order = zoneOrder({ goatee: { base: 'beard' } });
  assert.deepEqual(order.slice(0, 4), ['scalp', 'brows', 'beard', 'goatee']);
  assert.ok(order.includes('chest') && order.indexOf('chest') > 3);
  T.close();
});

test('a stroke on his head grows the zone, mirrored; undo and redo; saved with the agent', () => {
  const { T, saved } = tab();
  T.zoneTool('grow');
  const k = T.zones.newZone('Goatee', 'beard');
  assert.equal(k, 'Goatee');
  assert.equal(T.zones.state.zone, 'Goatee');
  // a stroke down his chin's left
  assert.ok(T.down(at([0.012, -0.072, 0.097])), 'on his head');
  T.move(at([0.014, -0.08, 0.094]));
  T.move(at([0.012, -0.088, 0.088]));
  const ch = T.up();
  assert.ok(ch > 0, 'cells painted');
  const M = T.zones.maskOf(k);
  assert.ok(M.sample([0.012, -0.08, 0.095]) > 0.2, 'grown where brushed');
  assert.ok(M.sample([-0.012, -0.08, 0.095]) > 0.2, 'and across his middle (mirrored)');
  const S = sides(M);
  assert.ok(S.left > 0 && Math.abs(S.left - S.right) <= Math.max(2, S.left * 0.05), `both sides alike ${S.left}/${S.right}`);
  // the mask shown while the tool is on
  assert.equal(T.zones.overlay.points.visible, true);
  assert.equal(T.zones.overlay.count, M.size);
  // saved into his groom: the zone's mask, its base
  const g = saved.at(-1);
  assert.ok(g?.zones?.Goatee?.mask?.length > 4, 'saved as the stroke ends');
  assert.equal(g.zones.Goatee.base, 'beard');
  assert.equal(g.zones.Goatee.label, 'Goatee');
  assert.equal(HairMask.decode(g.zones.Goatee.mask, HAIR_MASK.frames.head.cell, 'head').size, M.size, 'the mask as painted');
  // with the agent: his looks' groom kept whole by the agent's file
  const A = normalizeAgent({ name: 'Bearded', kind: 'human', looks: { hair: 'short', groom: g } });
  assert.equal(A.looks.groom.zones.Goatee.mask, g.zones.Goatee.mask, 'saved with the agent');
  // undo: the stroke gone (and saved so); redo: back
  T.undo();
  assert.equal(M.size, 0);
  assert.equal(normalizeGroom(saved.at(-1), 'human')?.zones?.Goatee?.mask, undefined, 'undone in the saved groom');
  T.redo();
  assert.ok(M.size > 0);
  assert.equal(saved.at(-1).zones.Goatee.mask, g.zones.Goatee.mask);
  T.close();
});

test('mirror off: one side; Shift: back to the default; 🪒 Shave on the beard’s formula; a groom brush keeps the zones', () => {
  const { T, saved } = tab();
  T.zoneTool('grow', 'beard');
  assert.equal(T.zones.state.zone, 'beard');
  T.zones.state.mirror = false;
  T.down(at([0.03, -0.06, 0.09]));
  T.up();
  const M = T.zones.maskOf('beard');
  assert.ok(M.sample([0.03, -0.06, 0.09]) > 0 && M.sample([-0.03, -0.06, 0.09]) === 0, 'one side alone');
  // Shift: erase (back towards the default)
  const before = M.sample([0.03, -0.06, 0.09]);
  T.zones.state.strength = 1;
  T.down(at([0.03, -0.06, 0.09]), { shift: true });
  T.up();
  assert.ok(M.sample([0.03, -0.06, 0.09]) < before * 0.5, 'erased towards the default');
  // 🪒 Shave: the beard's cheeks bare (a negative mask over its formula)
  T.zoneTool('shave');
  T.zones.state.mirror = true;
  T.down(at([0.055, -0.03, 0.068]));
  T.up();
  assert.ok(M.sample([0.055, -0.03, 0.068]) < 0 && M.sample([-0.055, -0.03, 0.068]) < 0, 'shaved, both cheeks');
  const z = normalizeGroom(saved.at(-1), 'human').zones.beard;
  assert.deepEqual(Object.keys(z).sort(), ['base', 'mask'], 'a built-in face zone keeps only its mask (its fields the region’s)');
  // a comb stroke afterwards: the zones kept in what is saved
  T.state.brush.kind = 'grow';
  T.stroke({ kind: 'grow', radius: 0.03, strength: 0.5 }, [{ p: [0, 1.7, 0.05], n: [0, 1, 0] }]);
  assert.equal(saved.at(-1).zones?.beard?.mask, z.mask, 'the zones not dropped by the groom’s own brushes');
  T.close();
});

test('presets, properties, rename and remove; the brush’s radius by its frame', () => {
  const { T, saved } = tab();
  const ch = T.zones.applyPreset('goatee');
  assert.ok(ch > 0);
  assert.equal(T.zones.state.zone, 'goatee');
  let z = saved.at(-1).zones.goatee;
  assert.equal(z.preset, 'goatee');
  assert.equal(z.len, 0.02, 'the preset’s properties');
  // a property: its range kept by normalizeGroom
  T.zones.setProp('len', 0.035);
  T.zones.setProp('thick', 1.4);
  T.zones.setProp('rootDark', 0.5);
  T.zones.setProp('root', '#2a1a10');
  z = normalizeGroom(saved.at(-1), 'human').zones.goatee;
  assert.equal(z.len, 0.035);
  assert.equal(z.thick, 1.4);
  assert.equal(z.rootDark, 0.5);
  assert.equal(z.root, '#2a1a10');
  // the panel shows them
  const box = doc.createElement('div');
  T.draw(box);
  for (const id of ['zone-len', 'zone-dens', 'zone-clump', 'zone-curl', 'zone-lie', 'zone-thick', 'zone-rootDark', 'zone-root', 'zone-tip', 'zone-flow', 'zoneRename', 'zoneRemove']) assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  // rename: one step of the groom's one history (WP-BARBER): undone, the zone has its old name again; redone, the new one
  assert.equal(T.zones.renameZone('goatee', 'my goatee'), 'myGoatee');
  // (WP-CROWDHAIR: a zone filled from a preset is saved as the preset's reference: hasZoneMask, not a mask of its own)
  assert.ok(hasZoneMask(saved.at(-1).zones.myGoatee) && !saved.at(-1).zones.goatee);
  assert.ok(T.zones.undo(), 'the rename undone');
  assert.ok(hasZoneMask(saved.at(-1).zones.goatee) && !saved.at(-1).zones.myGoatee, 'its old name back, its mask with it');
  assert.equal(normalizeGroom(saved.at(-1), 'human').zones.goatee.root, '#2a1a10', 'the steps before it kept');
  assert.ok(T.zones.redo(), 'and done again');
  assert.ok(hasZoneMask(saved.at(-1).zones.myGoatee) && !saved.at(-1).zones.goatee);
  assert.equal(T.zones.renameZone('beard', 'x'), null, 'a built-in zone keeps its name');
  // remove
  T.zones.removeZone('myGoatee');
  // (its only zone gone and nothing else groomed: the groom saved is null, normalizeGroom's empty groom, so his looks drop it)
  assert.equal(saved.at(-1)?.zones?.myGoatee, undefined);
  assert.equal(saved.at(-1), null, 'an empty groom saved as none');
  // names
  assert.equal(zoneName(' soul  patch! '), 'soulPatch');
  assert.equal(zoneName('42'), '');
  assert.equal(freeZoneName({ goatee: {} }, 'goatee'), 'goatee2');
  assert.equal(freeZoneName({}, 'beard'), 'beard2', 'never a built-in’s name');
  // the radius within its frame's range ([ and ])
  T.zoneTool('grow', 'beard');
  const [a, b] = PANEL.brush.radius.head;
  for (let i = 0; i < 60; i++) T.scaleRadius(1);
  assert.equal(T.zones.state.radius, b);
  for (let i = 0; i < 90; i++) T.scaleRadius(-1);
  assert.equal(T.zones.state.radius, a);
  T.close();
});

test('the zones saved before are read back: painted on, undone to what was saved', () => {
  const { T: T0, saved: s0 } = tab();
  T0.zones.applyPreset('sideburns');
  const g = s0.at(-1);
  T0.close();
  const { T, saved } = tab(g);
  // (WP-CROWDHAIR: saved as the preset's reference, made whole to paint on)
  assert.equal(T.zones.maskOf('sideburns').size, zoneFullMask(g.zones.sideburns).size);
  assert.ok(T.zones.maskOf('sideburns').size > 0);
  T.zoneTool('grow', 'sideburns');
  T.down(at([0.073, 0.02, 0.03]));
  T.up();
  T.undo();
  assert.equal(zoneMaskKey(saved.at(-1).zones.sideburns), zoneMaskKey(g.zones.sideburns));
  T.close();
});

test('in the Rig’s sculpt mode: the 😀 Face tab’s 🧔 opens 🌱 on the beard; a stroke on his head saved in his looks, mirrored', async () => {
  const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { openSculpt } = await import('../src/rig/sculptPanel.js');
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const fig = new OperatorFigure(A);
  fig.setLooks({ hair: 'short', beard: 'stubble' });
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 3; i++) fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.6, 2);
  const controls = { target: new THREE.Vector3(0, 1.6, 0), enabled: true, update() {} };
  const stage = doc.createElement('div');
  const canvas = doc.createElement('canvas');
  stage.append(canvas);
  doc.body.append(stage);
  const man = { name: 'Goatee', fig, body: normalizeBody(null), looks: { hair: 'short', beard: 'stubble' } };
  const looks = [];
  const ui = openSculpt({ renderer: { domElement: canvas }, camera, controls, scene, man, setBody: () => {}, setLooks: (L) => (looks.push(L), fig.setLooks(L)), anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  ui.setTab('face');
  const bz = doc.body.querySelector('[data-id="faceHairZones"]');
  assert.ok(bz, 'the 🧔 in the Face tab’s brush row');
  bz.click();
  assert.equal(ui.state.tab, 'groom');
  assert.equal(ui.groom.state.brush.kind, 'zoneGrow');
  assert.equal(ui.groom.zones.state.zone, PANEL.faceZone);
  assert.ok(ui.groom.zones.overlay.points.parent === scene, 'the mask’s overlay on the stage');
  // a stroke on his cheek from the front, off his middle (the ICT head's or the sculpted head's pick: head-local)
  fig.group.updateMatrixWorld(true);
  const head = fig.bones.head.getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const R = (dx, dy) => new THREE.Ray(head.clone().addScaledVector(side, dx).add(new THREE.Vector3(0, dy, 0)).addScaledVector(fwd, 0.5), fwd.clone().negate());
  assert.ok(ui.groom.down(R(0.03, 0.02)), 'on his head');
  ui.groom.move(R(0.035, 0.0));
  assert.ok(ui.groom.up() > 0);
  const M = ui.groom.zones.maskOf('beard');
  const S = sides(M);
  assert.ok(S.left > 0 && S.right > 0, `mirrored: ${S.left}/${S.right}`);
  const L = looks.at(-1);
  assert.ok(L.groom?.zones?.beard?.mask, 'saved into his looks');
  assert.equal(man.looks.groom.zones.beard.mask, L.groom.zones.beard.mask);
  // his hair grown again by the groom's key (the zones in it)
  assert.match(fig.hair?.G?.key ?? '', /./);
  assert.ok(fig.hair?.G?.zones?.beard?.mask, 'his hair resolved with the zone');
  // (WP-BARBER, the user's 669) his looks set again as they are: his hair not made again (the same meshes); a body zone changed
  // (his body hair's, bodyHairFig.js): his head's hair not made again either; his beard's zone changed: made again
  const built = fig.hair.builtKey, m0 = fig.hair.meshes.slice();
  fig.hair.set(fig.hair.looks);
  assert.equal(fig.hair.builtKey, built);
  assert.ok(fig.hair.meshes.every((m, i) => m === m0[i]), 'the same meshes');
  const Lb = JSON.parse(JSON.stringify(fig.hair.looks));
  Lb.groom.zones.chest = { base: 'body', len: 0.02 };
  fig.hair.set(Lb);
  assert.ok(fig.hair.G.zones.chest, 'the body zone in his groom');
  assert.equal(fig.hair.builtKey, built, 'a body zone: his head’s hair kept');
  const Lc = JSON.parse(JSON.stringify(fig.hair.looks));
  delete Lc.groom.zones.beard;
  fig.hair.set(Lc);
  assert.notEqual(fig.hair.builtKey, built, 'the beard’s zone gone: made again');
  fig.hair.set(L);
  // off the Groom tab: the mask hidden
  ui.setTab('body');
  assert.equal(ui.groom.zones.overlay.points.visible, false);
  ui.close();
  assert.ok(looks.at(-1).groom?.zones?.beard?.mask, 'kept on close');
  assert.equal(ui.groom.zones.overlay.points.parent, null, 'the overlay taken off the stage');
});
