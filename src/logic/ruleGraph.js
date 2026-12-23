/**
 * A game rule as a node graph (FEAT-152: the ⚙ Logic pane's node editor, editor/logicPanel.js, on the
 * widget ui/nodeGraph.js): a trigger node, then its condition nodes, then its action nodes, wired in a
 * chain. The graph is only a view of the rule: the rule stays the JSON of logic/rules.js in the scene
 * file; the nodes' places are kept with it in an optional `layout` ({ on: [x, y], if: [[x, y]…],
 * do: [[x, y]…] }), written once a node has been moved (or when the rule had one).
 *
 *   RULE_KINDS                       the node kinds (trigger: fixed; a condition after the trigger or
 *                                    a condition; an action after any)
 *   ruleToGraph(rule) → G            (conditions: an `if` of { all: [two or more] } one node each, any
 *                                    other `if` one node)
 *   graphToRule(G, base) → { rule, problems }   the rule again: base's other keys kept, in their order;
 *                                    nodes not on the chain from the trigger listed in problems, left out
 *   insertNode(G, kind, fields) → node   a new node put in its place on the chain (a condition after the
 *                                    last condition, an action at the end), wired in
 *
 * No DOM (tested in node).
 */
import { addNode, connect, chainFrom, looseOf, nodeOf, NODE_W } from '../ui/nodeGraph.js';

export const RULE_KINDS = {
  trigger: { label: 'When', accepts: [], fixed: true, colour: '#e8b03a' },
  cond: { label: 'If', accepts: ['trigger', 'cond'], colour: '#5aa7e8' },
  action: { label: 'Do', accepts: ['trigger', 'cond', 'action'], colour: '#7fd69a' },
};

const STEP = NODE_W + 22;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The places nodes take when the rule has no layout: in a row. */
function defaultAt(i) {
  return [10 + i * STEP, 10];
}

export function ruleToGraph(rule = {}) {
  const G = { nodes: [], wires: [] };
  const L = isObj(rule.layout) ? rule.layout : null;
  const conds = isObj(rule.if) && Array.isArray(rule.if.all) && rule.if.all.length >= 2 && Object.keys(rule.if).length === 1 ? rule.if.all : isObj(rule.if) && Object.keys(rule.if).length ? [rule.if] : [];
  const acts = Array.isArray(rule.do) ? rule.do : [];
  let i = 0;
  const at = (p) => (Array.isArray(p) && p.length === 2 ? p : defaultAt(i));
  const t = addNode(G, RULE_KINDS, { id: 'on', kind: 'trigger', fields: { on: clone(rule.on ?? { event: '' }) }, x: at(L?.on)[0], y: at(L?.on)[1] });
  let prev = t.id;
  conds.forEach((c, k) => {
    i++;
    const p = at(L?.if?.[k]);
    const n = addNode(G, RULE_KINDS, { id: `if${k}`, kind: 'cond', fields: { cond: clone(c) }, x: p[0], y: p[1] });
    connect(G, RULE_KINDS, prev, n.id);
    prev = n.id;
  });
  acts.forEach((a, k) => {
    i++;
    const p = at(L?.do?.[k]);
    const n = addNode(G, RULE_KINDS, { id: `do${k}`, kind: 'action', fields: { action: clone(a) }, x: p[0], y: p[1] });
    connect(G, RULE_KINDS, prev, n.id);
    prev = n.id;
  });
  G.hadLayout = !!L;
  G.hadEmptyIf = isObj(rule.if) && !Object.keys(rule.if).length;
  return G;
}

export function graphToRule(G, base = {}) {
  const problems = [];
  const T = G.nodes.find((n) => n.kind === 'trigger');
  if (!T) return { rule: clone(base), problems: ['the rule has no trigger node'] };
  const ids = chainFrom(G, T.id);
  const nodes = ids.map((id) => nodeOf(G, id));
  const conds = nodes.filter((n) => n.kind === 'cond');
  const acts = nodes.filter((n) => n.kind === 'action');
  for (const n of looseOf(G, T.id)) problems.push(`${RULE_KINDS[n.kind]?.label ?? n.kind} node ${n.id} is not wired to the rule (left out)`);
  if (!acts.length) problems.push('the rule does nothing: wire an action after it');
  const ifv = conds.length === 0 ? (G.hadEmptyIf ? {} : undefined) : conds.length === 1 ? clone(conds[0].fields.cond) : { all: conds.map((n) => clone(n.fields.cond)) };
  const layout = G.hadLayout || G.moved ? { on: [T.x, T.y], ...(conds.length ? { if: conds.map((n) => [n.x, n.y]) } : {}), do: acts.map((n) => [n.x, n.y]) } : undefined;
  const parts = { on: clone(T.fields.on), if: ifv, do: acts.map((n) => clone(n.fields.action)), layout };
  // (base's keys in their order, the graph's parts in their places; new parts after)
  const rule = {};
  for (const [k, v] of Object.entries(base ?? {})) {
    if (k in parts) {
      if (parts[k] !== undefined) rule[k] = parts[k];
    } else rule[k] = clone(v);
  }
  for (const k of ['on', 'if', 'do', 'layout']) if (!(k in rule) && parts[k] !== undefined) rule[k] = parts[k];
  return { rule, problems };
}

/** A new node in its place on the chain: a condition after the last condition, an action at the end. */
export function insertNode(G, kind, fields) {
  const T = G.nodes.find((n) => n.kind === 'trigger');
  const chain = T ? chainFrom(G, T.id).map((id) => nodeOf(G, id)) : [];
  let after = chain.at(-1) ?? null, before = null;
  if (kind === 'cond') {
    const k = chain.findIndex((n) => n.kind === 'action');
    if (k >= 0) {
      after = chain[k - 1];
      before = chain[k];
    }
  }
  const n = addNode(G, RULE_KINDS, { kind, fields, x: (after?.x ?? 0) + STEP, y: (after?.y ?? 10) + (before ? 70 : 0) });
  if (after) connect(G, RULE_KINDS, after.id, n.id);
  if (before) connect(G, RULE_KINDS, n.id, before.id);
  return n;
}
