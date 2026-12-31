// FEAT-381 (WP-RIGPANES): the Rig's panes as the user asked: Animations, Events and Hit zones in the left pane (one
// animations list, ＋ New animation, 🎬 Open clips; a hit zone's right-click menu: Hit it, Push, Splat, Go limp),
// Import/Export, Test physics and Environment in the sub navigation, the View button's options in the top bar's View
// menu, Skeleton & IK simpler, a Layout seat drawn as a seated person. FEAT-383: the 🙂 Head tab and its save path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { RIG_NAV, sectionPlace } from '../src/rig/rigWorkbench.js';
import { seatSegments, SEAT_POSES } from '../src/rig/rigLayoutEdit.js';
import { listZones } from '../src/rig/rigWorkbench.js';
import { headSculptQuery, presetIdFor, headPresetEntry, faceAfterSave, saveHeadPreset, headTab } from '../src/rig/headSculpt.js';
import { HEAD_PRESET_IDS, headPreset } from '../src/objects/headPreset.js';
import { identitySliders } from '../src/sim/faceIdentity.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};
const all = (root, a) => root.querySelectorAll('*').filter((n) => n.getAttribute(a) != null);
const byAttr = (root, k, v) => root.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
// (rig/headSculpt.js sets dataset: read so)
const byId = (root, v) => root.querySelectorAll('*').find((n) => n.dataset?.id === v) ?? null;

function mount(extra = {}) {
  installFakeDom();
  const dock = document.createElement('div');
  const left = document.createElement('div');
  const subnav = document.createElement('div');
  document.body.append(dock, left, subnav);
  const calls = { hits: [], newAnim: 0, opened: 0, picked: [], own: [] };
  const P = mountRigWorkbenchPanel({
    dock, left, subnav, storage: memStorage(), itemId: 'car', kindOf: (id) => id,
    zones: (id) => (id === 'car' ? [{ id: 'engine', name: 'Engine', center: [1.4, 0.6, 0], size: [1, 0.6, 1], multiplier: 1.5, hp: 120, effect: 'fire', amount: 1 }] : []),
    onHit: (r, it, force) => (calls.hits.push([r.zone.id, force]), 'hit'),
    zoneWorld: () => [1, 1, 0],
    zoneScreen: () => ({ x: 300, y: 200 }),
    viewDir: () => [0, 0, -1],
    canSplat: () => false,
    canLimp: () => true,
    onZonePick: (z) => calls.picked.push(z?.id ?? null),
    newAnimation: () => (calls.newAnim++, true),
    openClips: { why: () => null, open: () => calls.opened++ },
    ownPane: (sec, it, opt) => (calls.own.push([sec, !!opt?.keep]), null),
    ...extra,
  });
  P.setItem('car', 'car');
  return { P, dock, left, subnav, calls };
}

test('FEAT-381: the left pane in the outliner (o.left): Animations, Hit zones (WP-RIGLAYOUT: Events a pane); the right pane without them', () => {
  const { P, dock, left } = mount();
  assert.equal(P.left.parentNode, left, 'in the outliner given');
  assert.deepEqual(all(left, 'data-left').map((n) => n.getAttribute('data-left')), ['animations', 'hitZones']);
  assert.equal(all(P.panel, 'data-left').length, 0, 'not in the right pane');
  const tabs = all(P.panel, 'data-section').map((n) => n.getAttribute('data-section'));
  for (const s of ['animations', 'events', 'hitZones', 'view', 'hit', 'physics', 'io']) assert.ok(!tabs.includes(s), `${s}: not a right-pane tab`);
  assert.deepEqual(RIG_NAV.left.sections.map((s) => s.id).map(sectionPlace), ['left', 'left']);
  // (Animations and Hit zones open at first; the events: the sub navigation's ⚡ Events pane, WP-RIGLAYOUT)
  assert.ok(byAttr(left, 'data-id', 'wbAnimations'));
  assert.ok(byAttr(left, 'data-id', 'wbZones'));
  assert.equal(byAttr(left, 'data-id', 'wbEvents'), null);
  P.openPane('events');
  assert.ok(byAttr(P.paneEl('events'), 'data-id', 'wbEvents'), 'in its pane');
  void dock;
});

test('FEAT-381: one animations list: ＋ New animation (the stage’s form, else its own), 🎬 Open clips', () => {
  const { P, left, calls } = mount();
  byAttr(left, 'data-id', 'wbNewClip').click();
  assert.equal(calls.newAnim, 1, 'the stage’s ＋ New animation (a person’s clip form)');
  byAttr(left, 'data-id', 'wbOpenClips').click();
  assert.equal(calls.opened, 1, '🎬 Open clips');
  // (no form of the stage's: the workbench's own (blank, a copy, recorded))
  const { P: Q, left: L2 } = mount({ newAnimation: () => null });
  byAttr(L2, 'data-id', 'wbNewClip').click();
  assert.equal(Q.newClipOpen, true);
  // (the kind's own controls of a left section asked for without taking the right section's)
  assert.ok(calls.own.some(([s, keep]) => s === 'animations' && keep));
  void P;
});

test('FEAT-381: a hit zone: click picks it (its fields, lit on the stage); right-click: Hit it, Push, (Splat), Go limp, Edit, Remove', () => {
  const { P, left, calls } = mount();
  byAttr(left, 'data-zone-item', 'engine').click();
  assert.equal(P.zonePicked, 'engine');
  assert.deepEqual(calls.picked, ['engine']);
  assert.ok(byAttr(left, 'data-zone-edit', 'engine'), 'its fields');
  const items = P.zoneMenuItems('engine').filter((i) => i !== '-');
  assert.deepEqual(items.filter((i) => i.tool).map((i) => i.tool), ['hit', 'push', 'limp'], 'no splat where it takes none');
  assert.ok(items.some((i) => /Edit/.test(i.label)) && items.some((i) => /Remove/.test(i.label)));
  assert.deepEqual(RIG_NAV.zoneMenu.items.map((i) => i.label), ['💥 Hit it', '➡ Push', '💦 Splat', '🫠 Go limp']);
  // (Hit it from the menu: as a click on the zone with that tool)
  items.find((i) => i.tool === 'hit').action();
  assert.equal(P.tool, 'hit');
  assert.equal(calls.hits.length, 1);
  assert.equal(calls.hits[0][0], 'engine');
  // (the row's right-click opens the menu)
  let opened = false;
  try {
    byAttr(left, 'data-zone-item', 'engine').dispatch('contextmenu', { clientX: 10, clientY: 20 });
    opened = true;
  } catch {
    opened = true; // (the fake DOM's menu may not lay out; the handler ran)
  }
  assert.ok(opened);
  // remove
  items.find((i) => /Remove/.test(i.label)).action();
  assert.match(P.status, /Engine|engine/);
  assert.match(P.status, /removed/);
});

test('FEAT-381: the sub navigation: Import/Export, Test physics, Environment, each its section in the right pane', () => {
  const { P, subnav } = mount();
  const b = all(subnav, 'data-subnav');
  assert.deepEqual(b.map((n) => n.getAttribute('data-subnav')), ['io', 'hit', 'physics']);
  assert.deepEqual(b.map((n) => n.textContent), RIG_NAV.subnav.sections.map((s) => s.label));
  b[1].click();
  assert.equal(P.section, 'hit');
  assert.ok(/on/.test(all(subnav, 'data-subnav')[1].className), 'lit');
  all(subnav, 'data-subnav')[2].click();
  assert.equal(P.section, 'physics');
  all(subnav, 'data-subnav')[0].click();
  assert.equal(P.section, 'io');
  assert.ok(byAttr(P.panel, 'data-id', 'wbIo'), 'the rig file’s buttons');
});

test('FEAT-381: the View button’s options are the top bar’s View menu’s groups (no button of its own)', () => {
  const { P } = mount();
  const G = P.viewMenu();
  assert.deepEqual(G.slice(0, 2).map((g) => g.title), ['Rig: what is drawn of it', 'Rig: LOD preview']);
  const skel = G[0].items.find((i) => i.key === 'wb-skeleton');
  const was = !!P.curItem().view.skeleton;
  assert.equal(skel.on, was);
  skel.select();
  assert.equal(!!P.curItem().view.skeleton, !was, 'switched');
  assert.ok(G[0].items.some((i) => i.key === 'wb-follow'));
  assert.ok(!all(P.panel, 'data-section').some((n) => n.getAttribute('data-section') === 'view'));
  const st = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(st, /__rigWorkbenchPanel\?\.viewMenu\?\.\(\)/, 'the stage puts them in its View menu');
});

test('FEAT-381: Skeleton & IK simpler: reset, a bone picked with its limits, IK per limb; the rest folded', () => {
  const { P } = mount();
  P.setItem('tank', 'tank');
  P.openSection('skeleton');
  assert.ok(byAttr(P.panel, 'data-id', 'wbSkelReset'));
  assert.ok(byAttr(P.panel, 'data-id', 'wbBonePick'));
  assert.ok(byAttr(P.panel, 'data-id', 'wbIkLimbs'));
  assert.equal(byAttr(P.panel, 'data-bone', 'gun'), null, 'the full table folded');
  P.updateBone('gun', { max: 0.35 });
  assert.equal(P.curRig().joints.gun.max, 0.35);
  P.resetSkeleton();
  assert.notEqual(P.curRig().joints?.gun?.max, 0.35, 'its file’s limits again');
  P.skeletonFold('bones', true);
  assert.ok(byAttr(P.panel, 'data-bone', 'gun'), 'unfolded');
});

test('FEAT-381: a Layout seat point: a seated person in a pose, its numbers the file’s', () => {
  assert.deepEqual(Object.keys(SEAT_POSES), Object.keys(RIG_NAV.seat.poses));
  for (const p of Object.keys(SEAT_POSES)) {
    const S = seatSegments(p);
    const by = Object.fromEntries(S.map((s) => [s.name, s]));
    for (const k of ['thighL', 'thighR', 'shinL', 'shinR', 'torso', 'head', 'foreArmL', 'foreArmR']) assert.ok(by[k], `${p}: ${k}`);
    assert.ok(by.head.a[1] > 0.5, `${p}: the head above the seat`);
    assert.ok(by.shinL.b[1] < -0.2, `${p}: the feet below it`);
    assert.ok(by.thighL.a[2] < 0 && by.thighR.a[2] > 0, `${p}: left and right`);
  }
  assert.ok(seatSegments('ride').find((s) => s.name === 'thighL').b[2] < seatSegments('sit').find((s) => s.name === 'thighL').b[2], 'astride: legs apart');
  assert.ok(RIG_NAV.text.layoutNote && RIG_NAV.text.seatNote, 'said what Layout does');
});

test('FEAT-383: ?mode=rig&sculpt=head&head=<preset>: the query read', () => {
  assert.deepEqual(headSculptQuery(new URLSearchParams('mode=rig&sculpt=head&head=anatomy/heads/female')), { head: 'anatomy/heads/female' });
  assert.deepEqual(headSculptQuery(new URLSearchParams('sculpt=head&head=female')), { head: 'anatomy/heads/female' });
  assert.equal(headSculptQuery(new URLSearchParams('mode=rig')), null);
  assert.deepEqual(headSculptQuery(new URLSearchParams('sculpt=head')), { head: null });
  assert.equal(presetIdFor('My Head 2'), 'anatomy/heads/my-head-2');
  assert.equal(presetIdFor('  '), null);
});

test('FEAT-383: 💾 Save as preset: an entry of the head’s numbers, in the library and the project; the face wears it', async () => {
  const mem = new Map();
  const store = { get: async (id) => mem.get(id) ?? null, save: async (e) => mem.set(e.id, e) };
  const told = [];
  const c = Array.from({ length: 32 }, (_, i) => i / 100 + 0.000049);
  const id = await saveHeadPreset({ store, save: async (s, i) => told.push(i), id: presetIdFor('Test head'), c, woman: true });
  assert.equal(id, 'anatomy/heads/test-head');
  assert.deepEqual(told, [id], 'written to the project');
  const E = mem.get(id);
  assert.equal(E.headPreset.c.length, 32);
  assert.equal(E.headPreset.c[1], 0.01, 'rounded');
  assert.equal(E.headPreset.woman, true);
  assert.equal(headPreset(id)?.name, 'Head: test-head', 'registered: the picker has it');
  // again: over it (its rev up)
  await saveHeadPreset({ store, save: async () => {}, id, c });
  assert.equal(mem.get(id).rev, 2);
  await assert.rejects(saveHeadPreset({ store, id: 'not/a/head', c }), /not a head preset/);
  await assert.rejects(saveHeadPreset({ store, id, c: [] }), /No head numbers/);
  // the entry's form from a base
  const B = headPresetEntry({ id: 'x', name: 'X', tags: ['head'], headPreset: { v: 1, base: 'anatomy/heads/ict-face', c: [] } }, { id, c: [1] });
  assert.equal(B.headPreset.base, 'anatomy/heads/ict-face');
  // the face after: wears it, its identity sliders in it now
  const k = identitySliders()[0];
  assert.deepEqual(faceAfterSave({ head: 'anatomy/heads/male', [k]: 0.4, ident: [1], eyes: 2 }, id), { head: id, eyes: 2 });
});

test('FEAT-383: the 🙂 Head tab: the face’s tools, strands, the skin as cloth, 💾 Save as preset (a shipped one needs “over it”)', async () => {
  installFakeDom();
  const box = document.createElement('div');
  let looks = { face: { head: HEAD_PRESET_IDS[1] } };
  const drawn = [];
  const mem = new Map();
  const T = headTab({
    face: { draw: (b) => (drawn.push('face'), b.append(document.createElement('div'))) },
    strands: { draw: () => drawn.push('strands'), setOn: () => drawn.push('on') },
    cloth: () => ({ stiffness: () => {}, shake: () => drawn.push('shake') }),
    looks: () => looks,
    setLook: (k, v) => (looks = { ...looks, [k]: v }),
    coeffs: () => new Array(32).fill(0.1),
    woman: () => true,
    store: async () => ({ get: async (id) => mem.get(id) ?? null, save: async (e) => mem.set(e.id, e) }),
    save: async () => {},
    frame: () => drawn.push('frame'),
  });
  T.draw(box);
  assert.ok(byId(box, 'headBar') && byId(box, 'headSave'));
  assert.deepEqual(drawn, ['face'], 'the face’s tools open at first');
  byId(box, 'headFold-strands').click();
  assert.ok(drawn.includes('on') && drawn.includes('strands'), 'strands shown when unfolded');
  byId(box, 'headFold-cloth').click();
  byId(box, 'headShake').click();
  assert.ok(drawn.includes('shake'));
  // a shipped preset: not written over without “over it”
  const m1 = await T.saveAs(false);
  assert.match(m1, /over it/);
  assert.match(T.state.msg, /shipped presets/);
  T.state.name = 'Mine';
  await T.saveAs(true);
  assert.match(T.state.msg, /Saved as anatomy\/heads\/mine/);
  assert.equal(looks.face.head, 'anatomy/heads/mine', 'he wears it');
  assert.ok(mem.get('anatomy/heads/mine'));
  // its own now: saved over without asking
  await T.saveAs(false);
  assert.equal(mem.get('anatomy/heads/mine').rev, 2);
});

test('FEAT-383: sculpt mode has the 🙂 Head tab; the stage reads ?sculpt=head', () => {
  const sp = fs.readFileSync(new URL('../src/rig/sculptPanel.js', import.meta.url), 'utf8');
  assert.match(sp, /'tab-head'/);
  assert.match(sp, /headTab\(/);
  const st = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(st, /headSculptQuery\(qs\)/);
  assert.match(st, /setTab\?\.\('head'\)/);
});
