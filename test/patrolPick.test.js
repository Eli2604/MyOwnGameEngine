import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PatrolEditing } from '../src/editor/patrolPanel.js';

// The route points in the view (editor/patrolPanel.js down()): a press on a point picks it and drags
// it straight away, the selected object's or, with ◇ Patrols showing them all, another object's
// (the SUV's route on suvTrack: before, only after picking the point in the properties first).
// The editor and the view are stand-ins here: a point's screen place is its x, z.
function rig() {
  const cv = { tag: 'canvas' };
  const P = Object.create(PatrolEditing.prototype);
  const routes = { 1: [[100, 0, 50], [200, 0, 50]], 2: [[300, 0, 80]] };
  const ed = {
    mode: 'edit',
    sel: -1,
    selected: [],
    select(k) {
      P.selectObject(k, this.sel);
      this.sel = k;
      this.selected.push(k);
      P.draw();
    },
    snapshot() {},
    rebuild() {},
  };
  Object.assign(P, { ed, cv, tool: null, pick: null, handles: [], others: [] });
  P.screen = (p) => [p[0], p[2], 0];
  P.target = () => (routes[ed.sel] ? { ob: { type: 'suv', params: {} } } : null);
  // what draw() leaves: the selected one's handles, the others' points
  P.draw = () => {
    P.handles = (routes[ed.sel] ?? []).map((p, i) => ({ kind: 'path', i, p }));
    P.others = Object.entries(routes).flatMap(([k, L]) => (+k === ed.sel ? [] : L.map((p, i) => ({ k: +k, kind: 'path', i, p }))));
  };
  P.draw();
  const press = (x, y) => {
    let stopped = false;
    P.down({ button: 0, target: cv, clientX: x, clientY: y, stopImmediatePropagation: () => (stopped = true), preventDefault() {} });
    return stopped;
  };
  return { P, ed, press };
}

test('a route point of an object that is not selected: a press selects it and picks the point', () => {
  const { P, ed, press } = rig();
  assert.equal(press(203, 48), true, 'taken by the route (not the orbit, the gizmo, a pick)');
  assert.equal(ed.sel, 1, 'its object selected');
  assert.deepEqual(P.pick, { kind: 'path', i: 1 });
  assert.ok(P.drag, 'and it drags from there');
  P.drag.up({});
  // another object's point while one is selected
  assert.equal(press(301, 79), true);
  assert.equal(ed.sel, 2);
  assert.deepEqual(P.pick, { kind: 'path', i: 0 });
});

test("the selected object's point: picked at once; a press off the points is the editor's", () => {
  const { P, ed, press } = rig();
  ed.select(1);
  ed.selected.length = 0;
  assert.equal(press(99, 51), true);
  assert.deepEqual(P.pick, { kind: 'path', i: 0 });
  assert.deepEqual(ed.selected, [], 'no new selection');
  P.drag.up({});
  P.pick = null;
  assert.equal(press(150, 150), false, 'nothing there: the orbit, a pick');
  assert.equal(P.pick, null);
  // not on the canvas (a panel over it), not in Edit: left alone
  assert.equal(P.down({ button: 0, target: {}, clientX: 100, clientY: 50, stopImmediatePropagation() {}, preventDefault() {} }), undefined);
  assert.equal(P.pick, null);
});
