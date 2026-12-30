// WP-GROUPSUX (round 346, FEAT-447, the user's browser check of the 👥 Groups editor): "right pane, add members -> make
// it a button for the left pane, and part of right click context menu. And move formation, home area from subnavigation
// to foldable groups in the right pane." (editor/groups/panel.js, stage.js; src/files/rules/groupsUx.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { ensureGroups, loadGroups, saveGroups } from '../src/ai/groups.js';
import UX from '../src/files/rules/groupsUx.json' with { type: 'json' };

const doc = installFakeDom();
const { TopBar } = await import('../src/editor/topBar.js');
const { mountGroupsPanel, GROUP_SECTIONS, GROUP_FOLDS } = await import('../src/editor/groups/panel.js');
const { contextMenuOpen, closeContextMenu } = await import('../src/ui/contextMenu.js');
const { foldOf, _resetFoldsForTests } = await import('../src/ui/tree.js');

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
const agents = AGENT_PRESETS.map(normalizeAgent);
function mount(groupId = 'preset-fireteam') {
  const S = memory();
  ensureGroups(S);
  const T = new TopBar({});
  doc.body.append(T.el);
  T.setActive('groups');
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountGroupsPanel(box, { toolbar: T.tools('groups'), groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S), groupId });
  return { P, T, S, done: () => (P.dispose(), T.el.remove(), box.remove(), closeContextMenu()) };
}
const menuLabels = () => contextMenuOpen()?.querySelectorAll('.ctxItem').map((b) => b.dataset.label) ?? [];

test('the rules file: the sections, the foldable groups, the picker, the stage menu', () => {
  assert.equal(UX.format, 'fireSim.groupsUx');
  assert.deepEqual(UX.sections, ['members', 'behaviour', 'place']);
  assert.deepEqual(UX.foldGroups.order, ['formation', 'home']);
  assert.ok(UX.foldGroups.showIn.length >= 1 && UX.foldGroups.showIn.every((k) => UX.sections.includes(k)));
  assert.ok(UX.stageMenu.stillPx > 0 && UX.stageMenu.pickPx > 0);
  assert.ok(UX.picker.tileMinPx > 0 && UX.picker.maxHeightVh > 0);
});

test('the left pane has the Add members button; it opens the same picker (agents, species, + 6 of a species) under the list, and closes it', () => {
  const { P, done } = mount();
  const add = P.el.list.querySelector('[data-id="grpAddMembers"]');
  assert.ok(add, 'the button in the left pane');
  assert.ok(add.textContent.includes('Add members'));
  assert.equal(P.el.props.querySelector('[data-id="grpAddMembers"]'), null, 'not in the right pane');
  assert.equal(P.el.props.querySelector('[data-id="grpPalette"]'), null, 'the picker is no longer in the right pane');
  assert.equal(P.pickerOpen(), UX.picker.openAtStart);
  if (P.pickerOpen()) P.closePicker();
  assert.equal(P.el.list.querySelector('[data-id="grpPalette"]'), null, 'closed: no picker');
  P.el.list.querySelector('[data-id="grpAddMembers"]').click();
  assert.equal(P.pickerOpen(), true);
  assert.ok(P.el.list.querySelector('[data-id="grpPicker"]')?.querySelector('[data-id="grpPalette"]'), 'the picker under the list');
  assert.ok(P.el.list.querySelector('.mtile[data-agent="Medic"]'), 'the library’s agents');
  assert.ok(P.el.list.querySelector('.mtile[data-species="deer"]'), 'the species');
  assert.ok(P.el.list.querySelector('[data-id="grpPalSearch"]'));
  // the members are still counted by [data-member] only (the tiles are data-agent)
  const n0 = P.el.list.querySelectorAll('[data-member]').length;
  assert.equal(n0, 4, 'an officer, two riflemen, a medic');
  P.el.list.querySelector('.mtile[data-agent="Medic"]').click();
  assert.equal(P.el.list.querySelectorAll('[data-member]').length, 5, 'a tile clicked: one more member');
  assert.equal(P.pickerOpen(), true, 'the picker stays open while adding');
  P.el.list.querySelector('[data-id="grpAddSpecies"]').click();
  assert.equal(P.group().members.at(-1).count, 6);
  assert.ok(P.undo());
  // the button closes it again
  P.el.list.querySelector('[data-id="grpAddMembers"]').click();
  assert.equal(P.pickerOpen(), false);
  assert.equal(P.el.list.querySelector('[data-id="grpPalette"]'), null);
  done();
});

test('the context menu has Add members: on the members’ list, on a member, and the stage’s (panel.contextMenu)', () => {
  const { P, done } = mount();
  P.closePicker();
  // the list's empty space: the group's menu
  const box = P.el.list.querySelector('[data-id="grpMembers"]');
  box.dispatch('contextmenu', { clientX: 40, clientY: 60 });
  assert.ok(menuLabels().some((l) => l.includes('Add members')), `the list's menu: ${menuLabels()}`);
  contextMenuOpen().querySelectorAll('.ctxItem').find((b) => b.dataset.label.includes('Add members')).click();
  assert.equal(P.pickerOpen(), true, 'chosen: the picker opens');
  assert.ok(P.el.list.querySelector('[data-id="grpPalette"]'));
  P.closePicker();
  // a member's own menu has it too, with its own items
  P.memberMenu({ clientX: 40, clientY: 80 }, 1);
  assert.ok(menuLabels().some((l) => l.includes('Add members')));
  assert.ok(menuLabels().some((l) => l.includes('Make the leader')));
  closeContextMenu();
  // the stage's right-click (stage.js calls panel.contextMenu): away from a figure, and on one
  P.contextMenu({ clientX: 300, clientY: 300 }, null);
  assert.ok(menuLabels().some((l) => l.includes('Add members')), 'the stage’s menu');
  assert.ok(menuLabels().some((l) => l.includes('Undo')));
  closeContextMenu();
  P.contextMenu({ clientX: 300, clientY: 300 }, 2);
  assert.ok(menuLabels().some((l) => l.includes('Add members')) && menuLabels().some((l) => l.includes('Take out')), 'on a figure: the member’s menu');
  assert.equal(P.picked(), 2);
  done();
});

test('the sub-navigation no longer has Formation or Home area', () => {
  const { P, T, done } = mount();
  const tabs = T.tools('groups').querySelectorAll('[data-section]').map((b) => b.textContent);
  assert.deepEqual(tabs, ['Members', 'Behaviour', 'Place']);
  assert.ok(!tabs.includes('Formation') && !tabs.includes('Home area'));
  assert.equal(GROUP_SECTIONS.some((s) => s[0] === 'formation' || s[0] === 'home'), false);
  assert.deepEqual(P.sections, ['members', 'behaviour', 'place']);
  done();
});

test('the right pane has Formation and Home area as foldable groups, with their controls; the fold is remembered', () => {
  _resetFoldsForTests();
  globalThis.localStorage = memory();
  const { P, done } = mount('preset-deer');
  assert.deepEqual(GROUP_FOLDS.map((f) => f[0]), ['formation', 'home']);
  for (const sec of UX.foldGroups.showIn) {
    P.section(sec);
    for (const [k, label] of GROUP_FOLDS) {
      const h = P.el.props.querySelector(`[data-id="grpFold-${k}"]`);
      assert.ok(h, `${sec}: the ${k} group`);
      assert.equal(h.textContent, label);
      assert.ok(h.classList.contains('fhead'), 'a folding heading (ui/tree.js)');
    }
  }
  P.section('place');
  if (!UX.foldGroups.showIn.includes('place')) assert.equal(P.el.props.querySelector('[data-id="grpFold-formation"]'), null, 'not under Place');
  P.section('members');
  // the same controls as the sections had
  assert.ok(P.el.props.querySelector('[data-id="grpShape-line"]'));
  assert.ok(P.el.props.querySelector('[data-id="grpSpacing"]'));
  assert.ok(P.el.props.querySelector('[data-id="grpFacing"]'));
  assert.ok(P.el.props.querySelector('[data-id="grpHomeKind"]'));
  assert.ok(P.el.props.querySelector('[data-id="grpHomeShape"]'));
  P.el.props.querySelector('[data-id="grpShape-line"]').click();
  assert.equal(P.group().formation.shape, 'line', 'they still change the group');
  // folded at the start as the rules say; a click folds it, remembered across a redraw and a new panel
  const head = () => P.el.props.querySelector('[data-id="grpFold-home"]');
  assert.equal(head().classList.contains('folded'), !!UX.foldGroups.folded.home);
  head().click();
  assert.equal(head().classList.contains('folded'), !UX.foldGroups.folded.home);
  assert.equal(foldOf(UX.foldGroups.foldKey, 'home'), !UX.foldGroups.folded.home, 'remembered');
  P.section('behaviour');
  assert.equal(head().classList.contains('folded'), !UX.foldGroups.folded.home, 'kept in another section');
  // the old section names unfold their group (old links, tools)
  P.fold('formation', true);
  assert.equal(P.el.props.querySelector('[data-id="grpFold-formation"]').classList.contains('folded'), true);
  P.section('formation');
  assert.ok(UX.foldGroups.showIn.includes(P.active()));
  assert.equal(P.el.props.querySelector('[data-id="grpFold-formation"]').classList.contains('folded'), false);
  done();
});
