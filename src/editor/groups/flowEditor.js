/**
 * The group's behaviour graph in the 👥 Groups editor (WP-GROUPFLOW, FEAT-448): the Behaviour section's view in place of
 * the formation alone. A node graph (ui/nodeGraph.js) of ai/groupFlow.js's format: stages (⇢ links between them, each
 * with its `when`), and in each its rules: a When (trigger), its Ifs (conditions), its Dos (acts). The DOM only: the
 * panel (editor/groups/panel.js) keeps the group and its undo; the stage (stage.js) plays it in the small arena and lights
 * the nodes that fire (mark).
 *
 *   const E = mountFlowEditor(box, { flow() → the group's flow, commit(flow, why) (one undo step), lists: { behaviours,
 *                                    formations, cues }, onPreset(id | null) })
 *   E.show()             drawn again from the group's flow (or the preset shown)
 *   E.preset(id)         a read-only graph of the city's (ai/groupFlowPresets.js FLOW_PRESETS), or null: the group's own
 *   E.copy() · E.paste() the nodes selected (a header clicked; shift: more) and the wires and links among them; pasted as new
 *   E.fit()              the graph scaled to the box (story/boardOps.js fitView)
 *   E.mark(F)            the run's lit nodes (ai/groupFlow.js litNodes) and its stage
 *   E.graph()            the node graph shown · E.problems() · E.el
 *
 * Its changes are the group's (one undo step each: commit): a node added, wired, moved, deleted, a field changed, a link
 * made or its `when` changed, a paste. The read-only preset is not the group's: ⧉ Copy into this group makes it so.
 */
import { mountNodeGraph, addNode, nodeOf, NODE_W, unlinkEdge } from '../../ui/nodeGraph.js';
import { DEFAULTS, FLOW_KINDS, FLOW_OPTIONS, TRIGGER_TYPES, COND_TYPES, ACT_TYPES, flowToGraph, graphToFlow, toFields, fromFields, litNodes } from '../../ai/groupFlow.js';
import { FLOW_PRESETS } from '../../ai/groupFlowPresets.js';
import { fitView } from '../../story/boardOps.js';
import { mk } from '../../ui/dom.js';
import RULES from '../../files/rules/groupFlow.json' with { type: 'json' };

const TYPES = { trigger: TRIGGER_TYPES, cond: COND_TYPES, act: ACT_TYPES };
const KEY = { trigger: 'on', cond: 'cond', act: 'act' };

const button = (text, fn, title = '', id = '') => {
  const b = mk('button', null, text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};

export function mountFlowEditor(box, o = {}) {
  box.classList.add('grp-flowEd');
  const lists = () => ({ ...FLOW_OPTIONS, ...(o.lists ?? {}) });
  let presetId = null;
  let G = { nodes: [], wires: [], edges: [] };
  let problems = [];
  let clip = null;
  let edgePicked = null;
  const bar = mk('div', 'grp-flowBar');
  bar.dataset.id = 'grpFlowBar';
  const host = mk('div', 'grp-flowGraph');
  host.dataset.id = 'grpFlowGraph';
  const edgeBox = mk('div', 'grp-flowEdge');
  edgeBox.dataset.id = 'grpFlowEdge';
  const note = mk('div', 'grp-flowNote');
  note.dataset.id = 'grpFlowNote';
  box.append(bar, edgeBox, host, note);

  const readOnly = () => !!presetId;
  const flowShown = () => (presetId ? FLOW_PRESETS[presetId]?.make() : o.flow?.()) ?? null;

  /**
   * A change made in the graph: the flow from it handed to the group (one undo step), then the graph made again from the
   * flow (its ids the flow's) and given to the same widget (ui/nodeGraph.js draws it again after its own changes too).
   */
  function changed(why) {
    if (readOnly()) return;
    const r = graphToFlow(G);
    problems = r.problems;
    o.commit?.(r.flow, why);
    G = flowToGraph(flowShown() ?? r.flow);
    if (W) {
      W.graph = G;
      W.selected = W.selected.filter((id) => nodeOf(G, id));
      W.refresh();
    }
    drawEdge();
    drawNote();
  }

  /* ---------------- a node's fields ---------------- */
  function input(kind, k, ty, val, opts, onSet, id) {
    let el;
    if (ty === 'select') {
      el = mk('select');
      const L = typeof opts === 'string' ? lists()[opts] ?? [] : opts ?? [];
      // (an option: a value, or [value, label])
      const vs = L.map((v) => (Array.isArray(v) ? String(v[0]) : String(v)));
      L.forEach((v, i) => el.add(new Option(Array.isArray(v) ? String(v[1]) : vs[i], vs[i], false, vs[i] === String(val ?? ''))));
      if (val != null && !vs.includes(String(val))) el.add(new Option(String(val), String(val), false, true));
      el.value = val == null ? vs[0] ?? '' : String(val);
      el.addEventListener('change', () => onSet(el.value));
    } else if (ty === 'bool') {
      el = mk('input');
      el.type = 'checkbox';
      el.checked = !!val;
      el.addEventListener('change', () => onSet(!!el.checked));
    } else if (ty === 'xz') {
      el = mk('span', 'grp-xz');
      const v = Array.isArray(val) ? val : [0, 0];
      const a = mk('input'), b = mk('input');
      for (const [q, x] of [[a, v[0]], [b, v[1]]]) {
        q.type = 'number';
        q.step = '0.5';
        q.value = String(x);
        q.addEventListener('change', () => onSet([+a.value || 0, +b.value || 0]));
        el.append(q);
      }
    } else {
      el = mk('input');
      el.type = ty === 'num' ? 'number' : 'text';
      if (ty === 'num') el.step = 'any';
      el.value = val == null ? '' : String(val);
      el.placeholder = k;
      el.addEventListener('change', () => onSet(ty === 'num' ? (el.value === '' ? '' : +el.value) : el.value));
    }
    if (id) el.dataset.id = id;
    if (readOnly()) el.disabled = true;
    const lab = mk('label', 'grp-ff');
    lab.append(mk('span', null, k), el);
    return lab;
  }
  /** A trigger's, a condition's or an act's form: its type, then its type's fields. */
  function typedForm(kind, value, set, idp) {
    const T = TYPES[kind];
    const f = toFields(kind, value);
    const wrap = mk('div', 'ngFields');
    wrap.append(input(kind, 'type', 'select', f.type, Object.entries(T).map(([k, q]) => [k, q.label]), (t) => set(fromFields(kind, { type: t }) ?? {}), `${idp}-type`));
    for (const [k, ty, opts] of T[f.type]?.fields ?? []) {
      wrap.append(input(kind, k, ty, f[k], opts, (v) => set(fromFields(kind, { ...f, [k]: v }) ?? value), `${idp}-${k}`));
    }
    return wrap;
  }
  function renderFields(N, done) {
    const idp = `grpFlow-${N.id}`;
    if (N.kind === 'stage') {
      const wrap = mk('div', 'ngFields');
      wrap.append(input('stage', 'name', 'text', N.fields.name ?? '', null, (v) => ((N.fields.name = String(v)), done()), `${idp}-name`));
      wrap.append(input('stage', 'starts here', 'bool', !!N.fields.start, null, (v) => {
        for (const q of G.nodes) if (q.kind === 'stage') delete q.fields.start;
        if (v) N.fields.start = true;
        done();
      }, `${idp}-start`));
      return wrap;
    }
    const key = KEY[N.kind];
    const wrap = typedForm(N.kind, N.fields[key], (v) => ((N.fields[key] = v), done()), idp);
    if (N.kind === 'trigger') {
      wrap.append(input('trigger', 'once', 'bool', !!N.fields.once, null, (v) => ((v ? (N.fields.once = true) : delete N.fields.once), done()), `${idp}-once`));
      wrap.append(input('trigger', 'cooldown', 'num', N.fields.cooldown ?? '', null, (v) => ((+v > 0 ? (N.fields.cooldown = +v) : delete N.fields.cooldown), done()), `${idp}-cooldown`));
      if (N.fields.name) wrap.append(mk('div', 'hint', N.fields.name));
    }
    return wrap;
  }

  /* ---------------- the palette ---------------- */
  const at = () => {
    const xs = G.nodes.map((n) => n.y);
    return { x: 10, y: (xs.length ? Math.max(...xs) : -RULES.flow.nodeH) + RULES.flow.nodeH + 10 };
  };
  const nextTo = (kind) => {
    // (after the node selected, when one is: its row, one step on)
    const sel = W?.selected?.length ? nodeOf(G, W.selected.at(-1)) : null;
    return sel ? { x: sel.x + NODE_W + 22, y: sel.y } : kind === 'stage' ? at() : { x: 10 + NODE_W + 22, y: at().y };
  };
  const palette = [
    { label: 'Stage', title: 'A stage: its rules run while it is the group’s; ⇢ links it on to the next, when …', add: (g) => addNode(g, FLOW_KINDS, { kind: 'stage', ...nextTo('stage'), fields: { name: 'New stage' } }) },
    { label: 'When', title: 'A trigger: at the stage’s start, every s, after s, seen, heard, told, a moment, an event', add: (g) => addNode(g, FLOW_KINDS, { kind: 'trigger', ...nextTo('trigger'), fields: { on: { start: true } } }) },
    { label: 'If', title: 'A condition (a flag, a chance, time in the stage, seen, told, an event, the share of the members …)', add: (g) => addNode(g, FLOW_KINDS, { kind: 'cond', ...nextTo('cond'), fields: { cond: { flag: 'ready' } } }) },
    { label: 'Do', title: 'An act: move, hold, formation, follow, flee, attack, call another group, play an order, set a flag …', add: (g) => addNode(g, FLOW_KINDS, { kind: 'act', ...nextTo('act'), fields: { act: { hold: true } } }) },
  ];

  let W = null;
  function mountGraph() {
    host.replaceChildren();
    W = mountNodeGraph(host, {
      graph: G,
      kinds: FLOW_KINDS,
      palette,
      readOnly: readOnly(),
      renderFields,
      onChange: (g, why) => changed(why),
      onRefuse: (why) => ((note.textContent = `⚠ ${why}`), note.classList.add('bad')),
      onEdge: (e) => ((edgePicked = e.id), drawEdge()),
      linkExtra: () => ({ when: { inStage: DEFAULTS.inStage } }),
    });
    return W;
  }

  /* ---------------- a link's when ---------------- */
  function drawEdge() {
    edgeBox.replaceChildren();
    const e = (G.edges ?? []).find((q) => q.id === edgePicked);
    if (!e) return;
    const name = (id) => nodeOf(G, id)?.fields?.name ?? id;
    edgeBox.append(mk('span', 'lab', `${name(e.from)} → ${name(e.to)}: when`));
    const commitEdge = () => changed('edge');
    edgeBox.append(typedForm('cond', e.when ?? {}, (v) => ((e.when = v ?? {}), commitEdge()), 'grpFlowEdge'));
    edgeBox.append(input('edge', 'label', 'text', e.label ?? '', null, (v) => ((v ? (e.label = String(v)) : delete e.label), commitEdge()), 'grpFlowEdge-label'));
    if (!readOnly()) edgeBox.append(button('✕ Link', () => (unlinkEdge(G, e.id), (edgePicked = null), changed('unlink')), 'Take this link out', 'grpFlowEdgeDel'));
    edgeBox.append(button('Close', () => ((edgePicked = null), drawEdge()), '', 'grpFlowEdgeClose'));
  }

  /* ---------------- the bar ---------------- */
  function drawBar() {
    bar.replaceChildren();
    const pick = mk('select');
    pick.dataset.id = 'grpFlowPreset';
    pick.title = 'The group’s own graph, or one of the city’s (read-only: see how it behaves; ⧉ copy it into the group to change it)';
    pick.add(new Option('This group’s behaviour', '', false, !presetId));
    for (const [id, P] of Object.entries(FLOW_PRESETS)) pick.add(new Option(`⧉ ${P.label} (read-only)`, id, false, presetId === id));
    pick.value = presetId ?? '';
    pick.addEventListener('change', () => preset(pick.value || null));
    bar.append(pick);
    if (presetId) bar.append(button('⧉ Copy into this group', () => {
      const F = FLOW_PRESETS[presetId].make();
      delete F.readOnly;
      delete F.preset;
      presetId = null;
      o.commit?.(F, 'preset');
      o.onPreset?.(null);
      show();
    }, 'This graph becomes the group’s own (then changed here): the riot’s stages run in its preview', 'grpFlowAdopt'));
    bar.append(button('Copy', () => copy(), 'The nodes selected (a header clicked; shift: more), with the wires and links among them (Ctrl+C)', 'grpFlowCopy'));
    if (!readOnly()) bar.append(button('Paste', () => paste(), 'The nodes copied, as new ones (Ctrl+V)', 'grpFlowPaste'));
    bar.append(button('Fit', () => fit(), 'The whole graph in view', 'grpFlowFit'));
  }

  /* ---------------- copy, paste, fit ---------------- */
  function copy() {
    const ids = new Set(W?.selected ?? []);
    if (!ids.size) return null;
    const nodes = G.nodes.filter((n) => ids.has(n.id)).map((n) => JSON.parse(JSON.stringify(n)));
    clip = { nodes, wires: G.wires.filter((w) => ids.has(w.from) && ids.has(w.to)).map((w) => ({ ...w })), edges: (G.edges ?? []).filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => JSON.parse(JSON.stringify(e))) };
    note.textContent = `${nodes.length} node${nodes.length === 1 ? '' : 's'} copied`;
    note.classList.remove('bad');
    return clip;
  }
  function paste(c = clip) {
    if (readOnly() || !c?.nodes?.length) return [];
    const x0 = Math.min(...c.nodes.map((n) => n.x)), y1 = Math.max(...G.nodes.map((n) => n.y), 0);
    const y0 = Math.min(...c.nodes.map((n) => n.y));
    const map = new Map();
    for (const n of c.nodes) {
      const fields = JSON.parse(JSON.stringify(n.fields ?? {}));
      // (new ones: their own ids; a stage pasted does not start the group)
      delete fields.id;
      delete fields.start;
      const q = addNode(G, FLOW_KINDS, { kind: n.kind, x: n.x - x0 + 10, y: n.y - y0 + y1 + RULES.flow.nodeH + 20, fields });
      map.set(n.id, q.id);
    }
    for (const w of c.wires) G.wires.push({ from: map.get(w.from), to: map.get(w.to) });
    for (const e of c.edges ?? []) {
      G.edges ??= [];
      let i = G.edges.length + 1;
      while (G.edges.some((q) => q.id === `e${i}`)) i++;
      G.edges.push({ ...e, id: `e${i}`, from: map.get(e.from), to: map.get(e.to) });
    }
    changed('paste');
    return [...map.values()];
  }
  function fit() {
    const cw = host.clientWidth || 800, ch = host.clientHeight || 400;
    const v = fitView(G, cw, ch, NODE_W, RULES.flow.nodeH, 20);
    W?.scale(v.k);
    return v.k;
  }

  /* ---------------- shown ---------------- */
  function show() {
    const F = flowShown();
    G = flowToGraph(F);
    if (!presetId) problems = graphToFlow(G).problems;
    else problems = [];
    box.classList.toggle('readOnly', readOnly());
    drawBar();
    mountGraph();
    drawEdge();
    drawNote(F);
  }
  function drawNote(F = null) {
    note.classList.toggle('bad', problems.length > 0);
    note.textContent = presetId ? `Read-only: ${F?.name ?? presetId}. Its numbers are its rules file’s (src/files/rules/riot.json).` : problems.length ? `⚠ ${problems.join(' · ')}` : 'Stages (⇢ link one to the next, click a link for its when), and in each its rules: When → If → Do.';
  }
  function preset(id) {
    presetId = id && FLOW_PRESETS[id] ? id : null;
    edgePicked = null;
    o.onPreset?.(presetId);
    show();
  }
  function mark(F) {
    if (!W || !F) return;
    const L = litNodes(F);
    W.mark({ lit: L.ids, current: L.stage });
  }
  // (Ctrl+C, Ctrl+V while the pointer is over the graph)
  let over = false;
  box.addEventListener('pointerenter', () => (over = true));
  box.addEventListener('pointerleave', () => (over = false));
  const onKey = (e) => {
    if (!over || !(e.ctrlKey || e.metaKey) || globalThis.document?.activeElement?.tagName === 'INPUT') return;
    const k = e.code ?? e.key;
    if (k === 'KeyC' && copy()) e.preventDefault?.();
    else if (k === 'KeyV' && paste().length) e.preventDefault?.();
  };
  globalThis.addEventListener?.('keydown', onKey);
  show();
  return {
    el: box,
    show,
    preset,
    presetShown: () => presetId,
    copy,
    paste,
    fit,
    mark,
    graph: () => G,
    widget: () => W,
    problems: () => problems.slice(),
    select: (ids) => {
      if (W) W.selected = ids.slice();
      W?.refresh();
    },
    dispose: () => globalThis.removeEventListener?.('keydown', onKey),
  };
}
