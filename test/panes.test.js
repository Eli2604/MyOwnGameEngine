// PLAN3 FY: panes hidden and reinstated (ui/panes.js), the View menu, Tab; folding in lists and
// hierarchies (ui/tree.js); the shared context menu (ui/contextMenu.js); the Story board's actions
// (story/boardOps.js); the Groups' members dragged in and out (editor/groups/panel.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
// a memory localStorage (the layout and the folds kept in it)
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
const { registerPane, setPane, panesOf, hideAllPanes, resetPanes, paneKey, paneHidden, dockBoxes, boxesOverlap, MODULE_DOCKS, PANE_TAB, _resetPanesForTests } = await import('../src/ui/panes.js');
const { mountTree, foldHeadings, foldOf, _resetFoldsForTests } = await import('../src/ui/tree.js');
const { openContextMenu, closeContextMenu, contextMenuOpen } = await import('../src/ui/contextMenu.js');
const { TopBar } = await import('../src/editor/topBar.js');
const { rigBoxes, RIG_LAYOUT } = await import('../src/rig/layout.js');

const div = () => {
  const d = doc.createElement('div');
  doc.body.append(d);
  return d;
};

test('the layout rule, every module: at a laptop’s and a desktop’s size, each dock open or folded, no two panels overlap and the view takes what a fold frees', () => {
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]])
    for (const [mod, views] of Object.entries(MODULE_DOCKS))
      for (const [view, D] of Object.entries(views))
        for (const foldLeft of [false, true])
          for (const foldRight of [false, true])
            for (const strip of [0, 132]) {
              const B = dockBoxes(w, h, { bar: 70, ...D, foldLeft, foldRight, strip });
              const L = Object.entries(B).filter(([, b]) => b);
              for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!boxesOverlap(L[i][1], L[j][1]), `${w}×${h} ${mod}/${view}${foldLeft ? ' L folded' : ''}${foldRight ? ' R folded' : ''}: ${L[i][0]} over ${L[j][0]}`);
              assert.ok(B.view.w >= 300, `${mod}/${view} at ${w}: the view has room`);
              const open = dockBoxes(w, h, { bar: 70, ...D, strip });
              if (foldLeft && D.left) assert.equal(B.view.w - open.view.w - (foldRight && D.right ? D.right - PANE_TAB.w : 0), D.left - PANE_TAB.w, 'the left fold’s room goes to the view');
              if (B.left && foldLeft) assert.equal(B.left.w, PANE_TAB.w, 'folded: its tab');
            }
  // the Rig's rule is this one with its overlay and sculpt cases (its own tests: test/rigAgents.test.js)
  const R = rigBoxes(1366, 768, { section: 'anim', fold: true, foldRight: true });
  assert.equal(R.left.w, RIG_LAYOUT.fold);
  assert.equal(R.right.w, RIG_LAYOUT.fold);
  assert.ok(R.view.w > rigBoxes(1366, 768, { section: 'anim' }).view.w);
});

test('a pane: its ✕ folds it to a tab at its edge (the tab brings it back); the layout kept per module; Hide all and back; Reset', () => {
  _resetPanesForTests();
  for (const k of Object.keys(mem)) delete mem[k];
  const a = div(), b = div(), c = div();
  const seen = [];
  registerPane(a, { module: 'scene', id: 'outliner', label: 'Outliner', side: 'left', onChange: (h) => seen.push(h) });
  registerPane(b, { module: 'scene', id: 'properties', label: 'Properties', side: 'right' });
  registerPane(c, { module: '*', id: 'assistant', label: 'Assistant', side: 'right' });
  assert.deepEqual(panesOf('scene').map((p) => p.id), ['outliner', 'properties', 'assistant'], 'the module’s, and the one of every module');
  assert.deepEqual(panesOf('rig').map((p) => p.id), ['assistant']);
  const ctl = a.querySelector('.paneCtl');
  assert.ok(ctl, 'its ✕');
  assert.equal(ctl.textContent, '✕');
  ctl.click();
  assert.ok(a.classList.contains('paneFolded'), 'folded');
  assert.equal(paneHidden('scene', 'outliner'), true);
  assert.ok(a.querySelector('.paneCtl').textContent.includes('Outliner'), 'the tab names it');
  assert.deepEqual(seen, [false, true], 'the module told (its docks’ edges move)');
  assert.equal(JSON.parse(mem['fireSim.panes']).scene.outliner, true, 'kept');
  a.querySelector('.paneCtl').click();
  assert.ok(!a.classList.contains('paneFolded'), 'the tab brings it back');
  // kept across a reload: registered again, folded as it was
  setPane('scene', 'properties', true);
  _resetPanesForTests();
  const b2 = div();
  registerPane(b2, { module: 'scene', id: 'properties', label: 'Properties', side: 'right' });
  assert.ok(b2.classList.contains('paneFolded'), 'folded as it was left');
  registerPane(a, { module: 'scene', id: 'outliner', label: 'Outliner', side: 'left' });
  // Hide all, then back as they were (the properties were folded before: they stay folded)
  assert.equal(hideAllPanes('scene'), true);
  assert.ok(a.classList.contains('paneFolded') && b2.classList.contains('paneFolded'));
  assert.equal(hideAllPanes('scene'), false);
  assert.ok(!a.classList.contains('paneFolded'), 'the open one back');
  assert.ok(b2.classList.contains('paneFolded'), 'the folded one as it was');
  resetPanes('scene');
  assert.ok(!b2.classList.contains('paneFolded'), 'Reset layout: all shown');
  // without storage it still works
  const LS = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  _resetPanesForTests();
  const d = div();
  registerPane(d, { module: 'story', id: 'properties', label: 'Properties', side: 'right' });
  setPane('story', 'properties', true);
  assert.ok(d.classList.contains('paneFolded'));
  globalThis.localStorage = LS;
});

test('Tab: every pane of the module away and back; not while typing in a field, not with a modifier, not when the module has none on the screen', () => {
  _resetPanesForTests();
  for (const k of Object.keys(mem)) delete mem[k];
  const a = div(), b = div();
  registerPane(a, { module: 'rig', id: 'outliner', label: 'Outliner' });
  registerPane(b, { module: 'rig', id: 'properties', label: 'Properties', side: 'right' });
  let prevented = 0;
  const ev = (o = {}) => ({ code: 'Tab', key: 'Tab', target: doc.body, preventDefault: () => prevented++, ...o });
  assert.equal(paneKey(ev({ target: doc.createElement('input') }), 'rig'), false, 'typing: the field’s Tab');
  assert.equal(paneKey(ev({ shiftKey: true }), 'rig'), false);
  assert.equal(paneKey(ev({ code: 'KeyT', key: 't' }), 'rig'), false);
  assert.equal(paneKey(ev(), 'rig'), true);
  assert.equal(prevented, 1);
  assert.ok(a.classList.contains('paneFolded') && b.classList.contains('paneFolded'));
  paneKey(ev(), 'rig');
  assert.ok(!a.classList.contains('paneFolded') && !b.classList.contains('paneFolded'), 'Tab again: back');
  a.hidden = b.hidden = true;
  assert.equal(paneKey(ev(), 'rig'), false, 'none on the screen: Tab left alone');
  assert.equal(paneKey(ev(), 'groups'), false);
});

test('the top bar’s ▦ View: the active module’s panes ticked, a click hides or shows one; Hide all; Reset layout', () => {
  _resetPanesForTests();
  for (const k of Object.keys(mem)) delete mem[k];
  const T = new TopBar({});
  doc.body.append(T.el);
  const a = div(), b = div();
  registerPane(a, { module: 'objects', id: 'outliner', label: 'Outliner' });
  registerPane(b, { module: 'objects', id: 'properties', label: 'Properties', side: 'right' });
  T.setActive('objects');
  assert.ok(T.el.querySelector('[data-view]'), 'the View button in the top row');
  T.viewBtn.click();
  assert.equal(T.viewMenu.hidden, false);
  const rows = () => T.viewMenu.querySelectorAll('[data-pane-id]');
  assert.deepEqual(rows().map((r) => r.dataset.paneId), ['outliner', 'properties']);
  assert.deepEqual(rows().map((r) => r.getAttribute('aria-checked')), ['true', 'true']);
  rows()[1].click();
  assert.ok(b.classList.contains('paneFolded'));
  assert.deepEqual(rows().map((r) => r.getAttribute('aria-checked')), ['true', 'false'], 'the menu drawn again');
  T.viewMenu.querySelector('[data-view-act="all"]').click();
  assert.ok(a.classList.contains('paneFolded'));
  T.viewMenu.querySelector('[data-view-act="reset"]').click();
  assert.ok(!a.classList.contains('paneFolded') && !b.classList.contains('paneFolded'));
  // another module: its own panes
  T.setActive('story');
  assert.equal(rows().length, 0);
  T.el.remove();
});

test('a tree: branches fold (remembered), Alt folds a branch with all below it, the selected node’s branches open, fold and unfold all, the arrow keys', () => {
  _resetFoldsForTests();
  for (const k of Object.keys(mem)) delete mem[k];
  const nodes = () => [
    { id: 'a', label: 'People', children: [{ id: 'a1', label: 'Guard' }, { id: 'a2', label: 'Squad', children: [{ id: 'a21', label: 'Rifleman' }] }] },
    { id: 'b', label: 'Lights', folded: true, children: [{ id: 'b1', label: 'Torch' }] },
  ];
  const box = div();
  let T = mountTree(box, nodes(), { key: 't1' });
  assert.equal(T.isFolded('a'), false);
  assert.equal(T.isFolded('b'), true, 'folded at first');
  assert.equal(T.rows.get('a').row.querySelector('.tlabel').textContent.endsWith('2'), true, 'a branch’s count (its leaves)');
  T.rows.get('a').twisty.click();
  assert.equal(T.isFolded('a'), true);
  assert.equal(T.rows.get('a').group.hidden, true);
  // remembered: drawn again, still folded
  box.replaceChildren();
  T = mountTree(box, nodes(), { key: 't1' });
  assert.equal(T.isFolded('a'), true);
  // Alt-click: it and everything under it
  T.rows.get('a').twisty.dispatch('click', { altKey: true });
  assert.equal(T.isFolded('a'), false);
  assert.equal(T.isFolded('a2'), false);
  T.rows.get('a').twisty.dispatch('click', { altKey: true });
  assert.equal(T.isFolded('a2'), true, 'folded below too');
  // the selected node's branches open
  box.replaceChildren();
  T = mountTree(box, nodes(), { key: 't1', selected: 'a21' });
  assert.equal(T.isFolded('a'), false);
  assert.equal(T.isFolded('a2'), false);
  assert.ok(T.rows.get('a21').label.classList.contains('on'));
  T.foldAll();
  assert.ok(['a', 'a2', 'b'].every((id) => T.isFolded(id)));
  T.unfoldAll();
  assert.ok(['a', 'a2', 'b'].every((id) => !T.isFolded(id)));
  // the keys: ↓ the next row shown, ← folds, → opens then goes in
  T.focus('a');
  const key = (k) => T.el.dispatch('keydown', { key: k });
  key('ArrowLeft');
  assert.equal(T.isFolded('a'), true);
  key('ArrowDown');
  key('ArrowRight');
  assert.equal(T.isFolded('b'), false, 'b opened');
  key('ArrowRight');
  key('ArrowUp');
  key('ArrowUp');
  key('ArrowRight');
  assert.equal(T.isFolded('a'), false);
  assert.equal(foldOf('t1', 'a'), false, 'kept');
});

test('headings fold what follows them (remembered; Alt: all of them)', () => {
  _resetFoldsForTests();
  const box = div();
  const h = (t) => Object.assign(doc.createElement('h4'), { textContent: t });
  const p = () => doc.createElement('div');
  const [h1, b1, h2, b2] = [h('Places'), p(), h('Objects'), p()];
  box.append(h1, b1, h2, b2);
  foldHeadings(box, 'k');
  h1.click();
  assert.ok(b1.classList.contains('ffolded') && !b2.classList.contains('ffolded'));
  assert.equal(foldOf('k', 'Places'), true);
  h2.dispatch('click', { altKey: true });
  assert.ok(b1.classList.contains('ffolded') && b2.classList.contains('ffolded'), 'Alt: every heading');
});

test('the context menu: its items, a line between, disabled ones, the shortcut shown; chosen, it closes', () => {
  let did = 0;
  const m = openContextMenu({ x: 10, y: 10, title: 'Board', items: [{ label: 'Add', action: () => did++, key: 'A' }, '-', { label: 'Paste', disabled: true }, null] });
  assert.equal(contextMenuOpen(), m);
  const items = m.querySelectorAll('.ctxItem');
  assert.deepEqual(items.map((b) => b.dataset.label), ['Add', 'Paste']);
  assert.equal(items[1].disabled, true);
  assert.ok(items[0].textContent.includes('A'));
  items[0].click();
  assert.equal(did, 1);
  assert.equal(contextMenuOpen(), null, 'closed');
  openContextMenu({ items: [{ label: 'x' }] });
  closeContextMenu();
  assert.equal(contextMenuOpen(), null);
});

test('the Story board’s actions: connect, copy and paste, duplicate, delete (the start stays), reverse, set as start; one undo step each, redo', async () => {
  const { newStory, addNode } = await import('../src/story/story.js');
  const B = await import('../src/story/boardOps.js');
  const S = newStory('Test');
  const start = S.nodes[0];
  const a = addNode(S, { kind: 'scene', label: 'A', x: 300, y: 100 });
  const z = addNode(S, { kind: 'ending', label: 'Z', x: 600, y: 100 });
  const H = B.storyHistory(S);
  H.snap();
  const e = B.connectNodes(S, a.id, z.id);
  assert.equal(e.from, a.id);
  assert.deepEqual(e.when, { event: 'enemyDown', count: 1 });
  assert.equal(B.connectNodes(S, a.id, a.id), null, 'not to itself');
  H.snap();
  const made = B.duplicateNodes(S, [a.id, z.id, start.id]);
  assert.equal(made.length, 2, 'the start is not copied');
  assert.equal(S.nodes.length, 5);
  assert.equal(S.edges.length, 2, 'the choice between them copied too');
  const copy = S.nodes.find((n) => n.id === made[0]);
  assert.deepEqual([copy.x, copy.y], [330, 130], '30 px on');
  const pasted = B.pasteNodes(S, B.copyNodes(S, [a.id]), { x: 900, y: 400 });
  assert.deepEqual([S.nodes.at(-1).x, S.nodes.at(-1).y], [900, 400], 'pasted where asked');
  assert.equal(pasted.length, 1);
  H.snap();
  assert.equal(B.deleteSelection(S, { nodes: [start.id, ...made] }), 2, 'the start stays');
  assert.ok(S.nodes.some((n) => n.kind === 'start'));
  H.snap();
  B.reverseEdge(S, e.id);
  assert.deepEqual([e.from, e.to], [z.id, a.id]);
  H.snap();
  B.setStart(S, a.id);
  assert.deepEqual(S.edges.filter((q) => q.from === start.id).map((q) => q.to), [a.id], 'the Start leads there');
  // undo, step by step
  assert.ok(H.undo());
  assert.equal(S.edges.filter((q) => q.from === start.id).length, 0);
  assert.ok(H.undo());
  assert.equal(S.edges.find((q) => q.id === e.id).from, a.id, 'not reversed');
  assert.ok(H.undo());
  assert.equal(S.nodes.length, 6, 'the deleted back');
  assert.ok(H.redo());
  assert.equal(S.nodes.length, 4);
  H.undo();
  H.undo();
  H.undo();
  assert.equal(S.nodes.length, 3);
  assert.equal(S.edges.length, 0, 'back to before the first choice');
  assert.equal(H.canUndo, false);
});

test('the Groups’ members: a tile dragged onto the stage lands at the nearest place of the formation; dragged out or Delete: taken out; ×n; one undo step each', async () => {
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const { ensureGroups, loadGroups, saveGroups, placeMembers } = await import('../src/ai/groups.js');
  const store = {};
  const S = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
  ensureGroups(S);
  const agents = [{ name: 'Rex', kind: 'dog' }, { name: 'Officer', kind: 'human' }, { name: 'Foot soldier', kind: 'human' }, { name: 'Medic', kind: 'human' }];
  const { normalizeAgent } = await import('../src/ai/agents.js');
  const lib = agents.map((a) => normalizeAgent(a));
  const P = mountGroupsPanel(div(), { groups: () => loadGroups(S), agents: () => lib, save: (L) => saveGroups(L, S), groupId: 'preset-fireteam' });
  const n0 = () => P.el.list.querySelectorAll('[data-member]').length;
  assert.equal(n0(), 4, 'an officer, two riflemen, a medic');
  // the picker (＋ Add members under the list, WP-GROUPSUX): the library's agents and the species, by kind
  P.openPicker();
  assert.ok(P.el.list.querySelector('[data-id="grpPalette"]'));
  assert.ok(P.el.list.querySelector('.mtile[data-agent="Rex"]'));
  // a click on a tile: one more at the end
  P.el.list.querySelector('.mtile[data-agent="Medic"]').click();
  assert.equal(n0(), 5);
  assert.deepEqual(P.group().members.map((m) => [m.agent, m.count]), [['Officer', 1], ['Foot soldier', 2], ['Medic', 2]], 'one more medic (merged)');
  // dropped on the stage: where the nearest place is
  const G = P.group();
  const slots = placeMembers({ ...G, members: [...G.members, { agent: 'Rex', count: 1 }] }, lib);
  const j = P.addMember({ agent: 'Rex' }, [slots[0].slot[0], slots[0].slot[2]]);
  assert.equal(j, 0, 'at the leader’s place: first');
  assert.equal(P.group().members[0].agent, 'Rex');
  // Delete on the one picked: out
  P.el.list.querySelector('[data-member="0"]').click();
  assert.ok(P.removeMember(0));
  assert.equal(P.group().members[0].agent, 'Officer');
  // undo: one step each
  assert.ok(P.undo());
  assert.equal(P.group().members[0].agent, 'Rex', 'the removal undone');
  assert.ok(P.undo());
  assert.equal(P.group().members.some((m) => m.agent === 'Rex'), false, 'the drop undone');
  assert.ok(P.redo());
  assert.equal(P.group().members[0].agent, 'Rex');
  // a kind's ×n
  const cnt = P.el.list.querySelectorAll('input').find((i) => i.className === 'cnt');
  cnt.value = '5';
  cnt.dispatch('change');
  assert.equal(P.group().members[0].count, 5);
  P.dispose();
});

// PLAN3 GA: panes resized and moved
const PA = await import('../src/ui/panes.js');

test('GA: every module at a laptop’s and a desktop’s size with its docks at their smallest and largest (each open or folded, a bottom strip or none): no overlaps, the view never under its minimum', () => {
  const { fitDocks, PANE_SIZE, VIEW_MIN } = PA;
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]])
    for (const [mod, views] of Object.entries(MODULE_DOCKS))
      for (const [view, D] of Object.entries(views))
        for (const size of [PANE_SIZE.min, PANE_SIZE.max, 10, 5000])
          for (const fold of [0, 1, 2, 3])
            for (const strip of [0, PANE_SIZE.bottomMin, 5000]) {
              const o = { bar: 70, ...D, left: D.left ? size : D.left, right: D.right ? size : D.right, foldLeft: !!(fold & 1), foldRight: !!(fold & 2), strip, fit: true };
              const B = dockBoxes(w, h, o);
              const L = Object.entries(B).filter(([, b]) => b);
              const tag = `${w}×${h} ${mod}/${view} size ${size} fold ${fold} strip ${strip}`;
              for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!boxesOverlap(L[i][1], L[j][1]), `${tag}: ${L[i][0]} over ${L[j][0]}`);
              assert.ok(B.view.w >= VIEW_MIN.w, `${tag}: the view ${B.view.w} wide`);
              assert.ok(B.view.h >= VIEW_MIN.h, `${tag}: the view ${B.view.h} high`);
              for (const s of ['left', 'right']) if (B[s] && !o[s === 'left' ? 'foldLeft' : 'foldRight']) assert.ok(B[s].w >= PANE_SIZE.min && B[s].w <= PANE_SIZE.max, `${tag}: ${s} in its bounds`);
            }
  // both side docks at their largest at a laptop's width: shrunk in proportion, the view keeps its room
  const F = fitDocks(1280, 720, { left: 640, right: 640 });
  assert.equal(F.left, F.right);
  assert.ok(1280 - F.left - F.right - 32 >= VIEW_MIN.w);
});

test('GA: the pane layout: panes on one edge stack, a tab group is one place, a bottom dock between the side docks, a floating pane where it was left; no overlaps at three sizes', () => {
  const { paneLayout, VIEW_MIN } = PA;
  const cases = [
    [{ id: 'a', side: 'left', size: 240 }, { id: 'b', side: 'left', size: 300, order: 1 }, { id: 'c', side: 'right', size: 316 }],
    [{ id: 'a', side: 'left', size: 640 }, { id: 'b', side: 'right', size: 640 }, { id: 'm', side: 'bottom', size: 900 }],
    [{ id: 'a', side: 'right', size: 240, group: 'g' }, { id: 'b', side: 'right', size: 300, group: 'g', active: true }, { id: 'c', side: 'right', size: 200, folded: true }, { id: 'f', side: 'float', float: { x: 400, y: 200, w: 300, h: 300 } }],
    [{ id: 'a', side: 'bottom', size: 200 }, { id: 'b', side: 'bottom', size: 260, folded: true }, { id: 'c', side: 'left', size: 180, folded: true }],
  ];
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]])
    for (const [ci, panes] of cases.entries()) {
      const Lo = paneLayout(w, h, panes);
      const shown = Object.entries(Lo.boxes).filter(([, b]) => !b.away && b.side !== 'float');
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) assert.ok(!boxesOverlap(shown[i][1], shown[j][1]), `${w} case ${ci}: ${shown[i][0]} over ${shown[j][0]}`);
        assert.ok(!boxesOverlap(shown[i][1], Lo.view), `${w} case ${ci}: ${shown[i][0]} over the view`);
        const b = shown[i][1];
        assert.ok(b.x >= 0 && b.y >= 70 && b.x + b.w <= w && b.y + b.h <= h, `${w} case ${ci}: ${shown[i][0]} in the window`);
      }
      assert.ok(Lo.view.w >= VIEW_MIN.w && Lo.view.h >= VIEW_MIN.h, `${w} case ${ci}: the view keeps its room`);
    }
  const A = paneLayout(1366, 768, cases[0]);
  assert.equal(A.boxes.a.x, A.boxes.b.x, 'stacked on the left');
  assert.ok(A.boxes.b.y > A.boxes.a.y + A.boxes.a.h, 'one under the other');
  assert.equal(A.dock.left, 300, 'the edge as wide as its widest');
  const C = paneLayout(1366, 768, cases[2]);
  assert.equal(C.boxes.a.away, true, 'the group’s other one away');
  assert.equal(C.boxes.b.away, false);
  assert.deepEqual(C.boxes.b.tabs, ['a', 'b']);
  assert.deepEqual([C.boxes.f.x, C.boxes.f.y, C.boxes.f.w], [400, 200, 300], 'floating where it was left');
  assert.equal(C.boxes.c.w, PANE_TAB.w, 'folded: its tab');
  const M = paneLayout(1366, 768, cases[1]);
  assert.ok(M.boxes.m.x >= M.boxes.a.x + M.boxes.a.w && M.boxes.m.x + M.boxes.m.w <= M.boxes.b.x, 'the bottom between the side docks');
});

test('GA: a pane resized and moved: its place and size kept per module, the host’s dock edges follow, the owner told; tabbed together; Reset layout; where it may go', () => {
  _resetPanesForTests();
  for (const k of Object.keys(mem)) delete mem[k];
  globalThis.innerWidth = 1366;
  globalThis.innerHeight = 768;
  const host = div();
  const mk = () => {
    const d = doc.createElement('div');
    host.append(d);
    return d;
  };
  const a = mk(), b = mk();
  const told = [];
  registerPane(a, { module: 'groups', id: 'members', label: 'Members', side: 'left', size: 240, onChange: (h) => told.push(['a', h]) });
  registerPane(b, { module: 'groups', id: 'properties', label: 'Properties', side: 'right', size: 316 });
  assert.equal(a.style.left, undefined, 'as it was: left to its CSS');
  assert.ok(a.querySelector('.paneGrip'), 'its ⠿');
  // resized: placed, kept, the host's --dockL
  PA.resizePane('groups', 'members', 400);
  assert.equal(a.style.width, '400px');
  assert.equal(host.style['--dockL'], '416px');
  assert.equal(b.style.left, undefined, 'the other edge left alone');
  assert.ok(told.length >= 2, 'the owner told (its view framed again)');
  assert.equal(JSON.parse(mem['fireSim.paneLayout']).groups.members.size, 400, 'kept');
  // past its largest: kept in bounds
  PA.resizePane('groups', 'members', 5000);
  assert.equal(a.style.width, `${PA.PANE_SIZE.max}px`);
  // moved to the right: stacked with the properties; the left edge empty
  PA.movePane('groups', 'members', { side: 'right' });
  assert.equal(PA.paneState('groups', 'members').side, 'right');
  assert.equal(a.dataset.paneSide, 'right');
  assert.equal(host.style['--dockL'], '8px', 'nothing on the left: the view from the edge');
  assert.equal(a.style.left, b.style.left, 'one edge');
  assert.notEqual(a.style.top, b.style.top, 'stacked');
  // tabbed together: one shown
  PA.movePane('groups', 'members', { with: 'properties' });
  assert.ok(b.classList.contains('paneAway') !== a.classList.contains('paneAway'), 'one of the two shown');
  assert.ok(!a.classList.contains('paneAway'), 'the one dropped shown');
  const tabs = a.querySelectorAll('[data-pane-tab]');
  assert.deepEqual(tabs.map((t) => t.dataset.paneTab).sort(), ['members', 'properties']);
  tabs.find((t) => t.dataset.paneTab === 'properties').click();
  assert.ok(a.classList.contains('paneAway') && !b.classList.contains('paneAway'), 'its tab: the other shown');
  // floated
  PA.movePane('groups', 'members', { side: 'float', float: { x: 500, y: 200, w: 300, h: 260 } });
  assert.ok(a.classList.contains('paneFloat'));
  assert.equal(a.style.left, '500px');
  assert.ok(!b.classList.contains('paneAway'), 'the group’s last one: no group');
  // kept across a reload
  _resetPanesForTests();
  registerPane(a, { module: 'groups', id: 'members', label: 'Members', side: 'left' });
  assert.equal(PA.paneState('groups', 'members').side, 'float');
  assert.equal(a.style.left, '500px');
  // where it may go: the movie's timeline at the bottom or floating only
  const m = mk();
  registerPane(m, { module: 'groups', id: 'tl', label: 'Timeline', side: 'bottom', sides: ['bottom', 'float'] });
  assert.equal(PA.movePane('groups', 'tl', { side: 'left' }), false);
  // its size: kept from one side to the other; not carried to the bottom (a width is not a height)
  PA.movePane('groups', 'members', { side: 'left' });
  PA.resizePane('groups', 'members', 500);
  PA.movePane('groups', 'members', { side: 'right' });
  assert.equal(PA.paneState('groups', 'members').size, 500, 'left → right: as wide');
  PA.movePane('groups', 'members', { side: 'bottom' });
  assert.equal(PA.paneState('groups', 'members').size ?? null, null, 'to the bottom: its own height');
  PA.movePane('groups', 'members', { side: 'left' });
  // Reset layout: where they were, as wide, the CSS's again
  resetPanes('groups');
  assert.equal(PA.paneState('groups', 'members').side, 'left');
  assert.equal(a.style.left, undefined);
  assert.ok(!a.classList.contains('paneFloat'));
  assert.equal(host.style['--dockL'], undefined);
  // the drop zones: an edge's band, another pane's middle (tab), anywhere else floats
  const Z = PA.dropZones(1366, 768, { others: [{ id: 'p', label: 'Properties', side: 'right', box: { x: 1040, y: 78, w: 316, h: 680 } }] });
  assert.equal(PA.dropZoneAt(10, 300, Z).side, 'left');
  assert.equal(PA.dropZoneAt(1360, 300, Z).side, 'right');
  assert.equal(PA.dropZoneAt(600, 760, Z).side, 'bottom');
  assert.equal(PA.dropZoneAt(1200, 400, Z).with, 'p');
  assert.equal(PA.dropZoneAt(600, 300, Z), null, 'floats');
  assert.equal(PA.dropZones(1366, 768, { sides: ['bottom', 'float'] }).length, 1);
});

test('GA: the Story board’s view: fitted, zoomed about the mouse (that point kept under it), panned with the mouse, in its bounds; a box selects the nodes it meets', async () => {
  const { fitView, zoomView, panView, nodesInBox, BOARD_ZOOM } = await import('../src/story/boardOps.js');
  const S = { nodes: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 400, y: 100 }, { id: 'c', x: 1800, y: 900 }] };
  const F = fitView(S, 900, 500);
  assert.ok(F.k < 1 && F.k >= BOARD_ZOOM.min, 'a large story drawn smaller');
  assert.ok(F.x <= -40 && F.y <= -40, 'from its corner, 40 on');
  assert.equal(fitView({ nodes: [{ id: 'a', x: 10, y: 10 }] }, 900, 500).k, 1, 'a small one at its size');
  const v = { x: 100, y: 50, k: 1 };
  const z = zoomView(v, 2, 300, 200);
  assert.equal(z.k, 2);
  assert.deepEqual([z.x + 300 / z.k, z.y + 200 / z.k], [v.x + 300, v.y + 200], 'the point under the mouse kept');
  assert.equal(zoomView(v, 100, 0, 0).k, BOARD_ZOOM.max);
  assert.equal(zoomView(v, 0.0001, 0, 0).k, BOARD_ZOOM.min);
  const p = panView({ x: 0, y: 0, k: 2 }, 100, -50);
  assert.deepEqual(p, { x: -50, y: 25, k: 2 }, 'the board follows the mouse');
  assert.deepEqual(nodesInBox(S, { x: -10, y: -10, w: 450, h: 130 }), ['a', 'b']);
  assert.deepEqual(nodesInBox(S, { x: 460, y: 140, w: -500, h: -200 }), ['a', 'b'], 'dragged up and left');
  assert.deepEqual(nodesInBox(S, { x: 600, y: 300, w: 50, h: 50 }), []);
});

test('GA: the Groups’ members change places (a figure dragged on the stage onto another’s, the list’s menu): one undo step; the same kind: nothing', async () => {
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const { ensureGroups, loadGroups, saveGroups } = await import('../src/ai/groups.js');
  const { normalizeAgent } = await import('../src/ai/agents.js');
  const store = {};
  const St = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
  ensureGroups(St);
  const lib = [{ name: 'Officer', kind: 'human' }, { name: 'Foot soldier', kind: 'human' }, { name: 'Medic', kind: 'human' }].map((a) => normalizeAgent(a));
  const P = mountGroupsPanel(div(), { groups: () => loadGroups(St), agents: () => lib, save: (L) => saveGroups(L, St), groupId: 'preset-fireteam' });
  const M = () => P.group().members.map((m) => [m.agent, m.count]);
  assert.deepEqual(M(), [['Officer', 1], ['Foot soldier', 2], ['Medic', 1]]);
  assert.equal(P.swapMembers(1, 2), false, 'two riflemen: nothing to change');
  assert.ok(P.swapMembers(3, 0), 'the medic onto the leader’s place');
  assert.deepEqual(M(), [['Medic', 1], ['Foot soldier', 2], ['Officer', 1]]);
  assert.equal(P.picked(), 0, 'picked where it went');
  assert.ok(P.swapMembers(0, 1));
  assert.deepEqual(M(), [['Foot soldier', 1], ['Medic', 1], ['Foot soldier', 1], ['Officer', 1]], 'a run split');
  assert.ok(P.undo());
  assert.deepEqual(M(), [['Medic', 1], ['Foot soldier', 2], ['Officer', 1]], 'one undo step');
  assert.ok(P.undo());
  assert.deepEqual(M(), [['Officer', 1], ['Foot soldier', 2], ['Medic', 1]]);
  // the list's menu: make the leader, a place forward or back, a man's animal (WP-LEASH, FEAT-481: a human member's own
  // dog on a leash, running free, at heel, none, his agent's again), take out
  const menu = P.memberMenu({ clientX: 10, clientY: 10 }, 2);
  const labels = menu.querySelectorAll('.ctxItem').map((b) => b.dataset.label);
  assert.deepEqual(labels, ['＋ Add members…', '★ Make the leader', '↑ A place forward', '↓ A place back', '🦮 Animal: on a leash', '🐕 Animal: running free', 'Animal: at heel', '✓ No animal', 'His agent’s own animal', '↶ Undo', 'Take out']);
  menu.querySelectorAll('.ctxItem').find((b) => b.dataset.label === '↓ A place back').click();
  assert.deepEqual(M(), [['Officer', 1], ['Foot soldier', 1], ['Medic', 1], ['Foot soldier', 1]]);
  P.dispose();
});

test('a module’s display options (not panes): in the View menu, chosen there', async () => {
  const PA = await import('../src/ui/panes.js');
  let view = 'shaded';
  const told = [];
  const off = PA.onPanes((e) => told.push(e));
  PA.registerViewOptions('objects', () => [{ title: 'Display (Z)', items: ['shaded', 'wire'].map((k) => ({ key: k, label: k, on: view === k, select: () => (view = k) })) }]);
  const G = PA.viewOptionsOf('objects');
  assert.equal(G[0].title, 'Display (Z)');
  assert.deepEqual(G[0].items.map((i) => i.on), [true, false]);
  G[0].items[1].select();
  assert.deepEqual(PA.viewOptionsOf('objects')[0].items.map((i) => i.on), [false, true]);
  assert.ok(told.some((e) => e.viewOptions), 'the View menu told');
  assert.deepEqual(PA.viewOptionsOf('scene'), []);
  PA.registerViewOptions('objects', null);
  assert.deepEqual(PA.viewOptionsOf('objects'), []);
  off?.();
});
