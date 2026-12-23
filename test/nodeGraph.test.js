import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { addNode, connect, canConnect, disconnect, removeNode, moveNode, chainFrom, looseOf, mountNodeGraph } from '../src/ui/nodeGraph.js';
import { RULE_KINDS, ruleToGraph, graphToRule, insertNode } from '../src/logic/ruleGraph.js';
import { checkRules } from '../src/logic/rules.js';

// The node graph widget (ui/nodeGraph.js) and a game rule as a graph (logic/ruleGraph.js; FEAT-152, WP-G).

const K = RULE_KINDS;

test('node graph model: add, connect (accepts, no loops, a full port gives way), disconnect, delete (healed), move', () => {
  const G = { nodes: [], wires: [] };
  const t = addNode(G, K, { kind: 'trigger' });
  const c = addNode(G, K, { kind: 'cond' });
  const a = addNode(G, K, { kind: 'action' });
  const b = addNode(G, K, { kind: 'action' });
  assert.deepEqual([t.id, c.id, a.id, b.id], ['n1', 'n2', 'n3', 'n4']);
  assert.ok(c.x > t.x && a.x > c.x);
  assert.throws(() => addNode(G, K, { kind: 'nope' }));
  assert.match(canConnect(G, K, a.id, c.id), /cannot lead to/);
  assert.match(canConnect(G, K, a.id, a.id), /itself/);
  assert.ok(connect(G, K, t.id, c.id));
  assert.ok(connect(G, K, c.id, a.id));
  assert.ok(connect(G, K, a.id, b.id));
  assert.match(canConnect(G, K, b.id, a.id), /loop/);
  assert.deepEqual(chainFrom(G, t.id), ['n1', 'n2', 'n3', 'n4']);
  // (t's out is full: wiring it to a moves its wire)
  assert.ok(connect(G, K, t.id, a.id));
  assert.deepEqual(chainFrom(G, t.id), ['n1', 'n3', 'n4']);
  assert.deepEqual(looseOf(G, t.id).map((n) => n.id), ['n2']);
  assert.ok(disconnect(G, t.id, a.id));
  assert.ok(!disconnect(G, t.id, a.id));
  connect(G, K, t.id, a.id);
  // (deleted: the wire through it healed; the trigger is fixed)
  assert.ok(removeNode(G, K, a.id));
  assert.deepEqual(chainFrom(G, t.id), ['n1', 'n4']);
  assert.ok(!removeNode(G, K, t.id));
  assert.ok(moveNode(G, b.id, 300.4, -5));
  assert.deepEqual([b.x, b.y, G.moved], [300, 0, true]);
});

const RULES = [
  { id: 'gate', name: 'Gate', on: { event: 'doorOpen', match: { name: 'gate' } }, do: [{ say: 'The gate opens' }, { set: { add: { opened: 1 } } }] },
  { id: 'r2', on: { every: 5 }, if: { flag: 'armed' }, do: [{ emit: 'tick', n: 1 }], once: true, cooldown: 2 },
  { id: 'r3', on: { when: { counter: 'score', atLeast: 10 } }, if: { all: [{ flag: 'a' }, { counter: 'b', below: 3 }, { chance: 0.5 }] }, do: [{ wait: 1 }, { if: { flag: 'x' }, then: [{ say: 'x' }], else: [{ say: 'y' }] }, { message: 'hi' }], enabled: false },
  { id: 'r4', on: { start: true }, if: { all: [{ flag: 'only' }] }, do: [{ log: 'one' }] },
  { id: 'r5', on: { after: 3 }, if: {}, do: [{ disable: 'r2' }], layout: { on: [5, 6], do: [[200, 40]] } },
];

test('rule ⇄ graph: round trip to identical JSON (key order too), conditions split from all, layout only when there was one', () => {
  for (const r of RULES) {
    const G = ruleToGraph(r);
    const { rule, problems } = graphToRule(G, r);
    assert.deepEqual(problems, [], r.id);
    assert.equal(JSON.stringify(rule), JSON.stringify(r), r.id);
  }
  const G3 = ruleToGraph(RULES[2]);
  assert.deepEqual(G3.nodes.map((n) => n.kind), ['trigger', 'cond', 'cond', 'cond', 'action', 'action', 'action']);
  assert.deepEqual(ruleToGraph(RULES[3]).nodes.map((n) => n.kind), ['trigger', 'cond', 'action']);
  const G5 = ruleToGraph(RULES[4]);
  assert.deepEqual([G5.nodes[0].x, G5.nodes[0].y, G5.nodes[1].x], [5, 6, 200]);
});

test('rule ⇄ graph: edits in the graph make the rule (a node added in its place, moved, deleted, loose)', () => {
  const base = RULES[0];
  const G = ruleToGraph(base);
  insertNode(G, 'cond', { cond: { flag: 'ready' } });
  insertNode(G, 'action', { action: { emit: 'opened' } });
  let { rule, problems } = graphToRule(G, base);
  assert.deepEqual(problems, []);
  assert.deepEqual(rule.if, { flag: 'ready' });
  assert.deepEqual(rule.do.map((a) => Object.keys(a)[0]), ['say', 'set', 'emit']);
  assert.deepEqual(Object.keys(rule), ['id', 'name', 'on', 'do', 'if']);
  assert.equal(rule.layout, undefined);
  assert.deepEqual(checkRules([rule]), []);
  insertNode(G, 'cond', { cond: { counter: 'n', atLeast: 2 } });
  ({ rule } = graphToRule(G, base));
  assert.deepEqual(rule.if, { all: [{ flag: 'ready' }, { counter: 'n', atLeast: 2 }] });
  // (moved: the layout written)
  moveNode(G, 'do0', 40, 200);
  ({ rule } = graphToRule(G, base));
  assert.deepEqual(rule.layout.do[0], [40, 200]);
  assert.equal(rule.layout.if.length, 2);
  // (an action taken off the chain: reported, left out)
  disconnect(G, 'do0', 'do1');
  ({ rule, problems } = graphToRule(G, base));
  assert.deepEqual(rule.do, [{ say: 'The gate opens' }]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /not wired/);
  // (and back as the graph saved it: the same rule again)
  const again = graphToRule(ruleToGraph(rule), rule).rule;
  assert.equal(JSON.stringify(again), JSON.stringify(rule));
  // (all actions gone: the rule does nothing)
  for (const n of G.nodes.filter((q) => q.kind === 'action')) removeNode(G, K, n.id);
  assert.ok(graphToRule(G, base).problems.some((p) => /does nothing/.test(p)));
});

test('node graph widget: palette adds, ports wire, a click on a wire takes it out, ✕ deletes, fields rendered', () => {
  installFakeDom();
  const G = ruleToGraph(RULES[1]);
  const why = [];
  const refused = [];
  const root = document.createElement('div');
  const W = mountNodeGraph(root, {
    graph: G,
    kinds: K,
    palette: [{ label: 'Action', add: (g) => insertNode(g, 'action', { action: { say: 'new' } }) }],
    renderFields: (n) => {
      const s = document.createElement('span');
      s.textContent = JSON.stringify(n.fields);
      return s;
    },
    onChange: (g, w) => why.push(w),
    onRefuse: (w) => refused.push(w),
  });
  const q = (s) => root.querySelector(s);
  assert.equal(root.querySelectorAll('.ngNode').length, 3);
  assert.equal(root.querySelectorAll('.ngWire').length, 2);
  assert.match(q('[data-ng-node="do0"]').textContent, /"emit":"tick"/);
  q('[data-ng-add="Action"]').click();
  assert.equal(G.nodes.length, 4);
  assert.deepEqual(chainFrom(G, 'on'), ['on', 'if0', 'do0', 'n4']);
  // (a wire clicked: out)
  root.querySelector('[data-ng-wire="do0>n4"]').dispatch('click');
  assert.deepEqual(chainFrom(G, 'on'), ['on', 'if0', 'do0']);
  // (out port then in port: wired; an action into a condition: refused)
  q('[data-ng-out="do0"]').click();
  q('[data-ng-in="n4"]').click();
  assert.deepEqual(chainFrom(G, 'on'), ['on', 'if0', 'do0', 'n4']);
  q('[data-ng-out="n4"]').click();
  q('[data-ng-in="if0"]').click();
  assert.match(refused[0], /cannot lead to/);
  // (✕: the condition goes, the trigger wired on to the action)
  q('[data-ng-del="if0"]').click();
  assert.deepEqual(chainFrom(G, 'on'), ['on', 'do0', 'n4']);
  assert.equal(q('[data-ng-del="on"]'), null); // (the trigger stays)
  assert.deepEqual(why, ['add', 'disconnect', 'connect', 'remove']);
  assert.equal(graphToRule(G, RULES[1]).rule.if, undefined);
  W.refresh();
});
