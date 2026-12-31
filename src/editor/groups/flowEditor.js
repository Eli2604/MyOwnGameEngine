/**
 * The group's behaviour graph in the 👥 Groups editor (WP-GROUPFLOW, FEAT-448): the Behaviour section's view in place of
 * the formation alone. A node graph (ui/nodeGraph.js) of ai/groupFlow.js's format: stages (⇢ links between them, each
 * with its `when`), and in each its rules: a When (trigger), its Ifs (conditions), its Dos (acts). The DOM only: the
 * panel (editor/groups/panel.js) keeps the group and its undo; the stage (stage.js) plays it in the small arena and lights
 * the nodes that fire (mark).
 *
 *   const E = mountFlowEditor(box, { flow() → the group's flow, commit(flow, why) (one undo step), lists: { behaviours,
 *                                    formations, cues }, onPreset(id | null), world() → the running world (Watch),
 *                                    groupId() → the group shown (whose graph drives what) })
 *   E.show()             drawn again from the group's flow (or the preset shown)
 *   E.preset(id)         a read-only graph of the city's (ai/groupFlowPresets.js FLOW_PRESETS), or null: the group's own
 *   E.copy() · E.paste() the nodes selected (a header clicked; shift: more) and the wires and links among them; pasted as new
 *   E.fit()              the graph scaled to the box (story/boardOps.js fitView)
 *   E.mark(F)            the run's lit nodes (ai/groupFlow.js litNodes) and its stage
 *   E.watch(on?)         (WP-GROUPFLOW2) 👁 Watch: the city's or the animals' machines of the graph shown that run in the
 *                        world now (ai/groupFlowWatch.js flowInstances), the one picked's stage marked (and the nodes
 *                        that fire, where the graph drives it), again every groupFlow.json flow.watchEvery s; read-only
 *   E.drives(machine)    (WP-GROUPFLOW2) the group's graph set to drive the city's riots or dangers ('' none:
 *                        ai/groupFlowPresets.js setCityFlow); its edits drive the next one
 *   E.play(on)           (WP-GROUPFLOW5) the group's graph run by its placed groups in Play (true, the default) or kept for
 *                        the arena only (false: flow.play false); one undo step
 *   E.usePreset(id)      (WP-GROUPFLOW5) the preset shown run by this group as it is (flow.uses: made again from its rules
 *                        file when a scene is built; a change here makes it the group's own copy); one undo step
 *   E.graph()            the node graph shown · E.problems() · E.el
 *
 * Its changes are the group's (one undo step each: commit): a node added, wired, moved, deleted, a field changed, a link
 * made or its `when` changed, a paste. The read-only preset is not the group's: ⧉ Copy into this group makes it so.
 * The presets are listed under City and Animals (ai/groupFlowPresets.js FLOW_CATS), and the squad drills (WP-GROUPGRAPH1:
 * src/files/rules/groupDrills.json) under Squad drills, each played in its own arena; its copy takes that arena along.
 */
import { mountNodeGraph, addNode, nodeOf, NODE_W, unlinkEdge } from '../../ui/nodeGraph.js';
import { DEFAULTS, FLOW_KINDS, FLOW_OPTIONS, TRIGGER_TYPES, COND_TYPES, ACT_TYPES, flowToGraph, graphToFlow, toFields, fromFields, litNodes } from '../../ai/groupFlow.js';
import { FLOW_PRESETS, FLOW_CATS, CITY_MACHINES, setCityFlow, cityFlowSource } from '../../ai/groupFlowPresets.js';
import { flowInstances, groupInstances } from '../../ai/groupFlowWatch.js';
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
  // (WP-GROUPFLOW2) watching the world's machines of the graph shown: the one picked, the timer
  let watching = false;
  let watchId = null;
  let watchTimer = null;
  let watchList = [];
  // (the city's machines this editor set the group's graph to drive: let go when the graph no longer says so)
  const mine = new Map(); // (machine → the group's id)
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
    // (a graph that drives the city: its edits drive the next riot or danger)
    syncDrives(r.flow);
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
    // (the city's and the animals' graphs under their headings)
    for (const [cat, head] of Object.entries(FLOW_CATS)) {
      const grp = mk('optgroup');
      grp.label = head;
      for (const [id, P] of Object.entries(FLOW_PRESETS)) if ((P.cat ?? 'city') === cat) grp.append(new Option(`⧉ ${P.label} (read-only)`, id, false, presetId === id));
      if (grp.children.length) pick.append(grp);
    }
    pick.value = presetId ?? '';
    pick.addEventListener('change', () => preset(pick.value || null));
    bar.append(pick);
    if (presetId) bar.append(button('⧉ Copy into this group', () => {
      const F = FLOW_PRESETS[presetId].make();
      // (WP-GROUPGRAPH1: a squad drill's arena with it, when the group has none of its own)
      const arena = FLOW_PRESETS[presetId].arena?.() ?? null;
      delete F.readOnly;
      delete F.preset;
      presetId = null;
      watch(false);
      o.commit?.(F, 'preset', arena);
      o.onPreset?.(null);
      show();
    }, 'This graph becomes the group’s own (then changed here): the riot’s stages run in its preview', 'grpFlowAdopt'));
    // (WP-GROUPFLOW5) the preset run by this group as it is: made again from its rules file when a scene is built
    if (presetId) bar.append(button('▶ Run it in this group', () => usePreset(presetId), 'This group runs this graph as it is, in its preview and in the scenes it is placed in (made again from its rules file when a scene is built: a number changed there is taken up); change it here and it becomes the group’s own copy', 'grpFlowUse'));
    // (WP-GROUPFLOW2) the group's copy of a city graph: does it drive the city's machine?
    const own = presetId ? null : flowShown();
    if (!presetId && own) {
      const dr = mk('select');
      dr.dataset.id = 'grpFlowDrives';
      dr.title = 'This graph drives the city’s or the animals’ machine (its riots, dangers, crimes and chases, ape troops) in place of its preset: from the next one on';
      dr.add(new Option('Drives nothing in the city', '', false, !own.drives));
      for (const m of CITY_MACHINES) dr.add(new Option(`Drives the city: ${FLOW_PRESETS[m].label}`, m, false, own.drives === m));
      dr.value = own.drives ?? '';
      dr.addEventListener('change', () => drives(dr.value));
      bar.append(dr);
      // (WP-GROUPFLOW5) run by the group where it is placed in a scene, in Play; a copy driving the city drives that instead
      if (!own.drives) {
        const pl = mk('select');
        pl.dataset.id = 'grpFlowPlay';
        pl.title = 'In Play, the scenes this group is placed in: its graph drives its squad, patrol, herd or pack (their own AI doing what it says), or the graph stays for the arena here and they run as before';
        pl.add(new Option('▶ Runs in the scenes’ Play', 'on', false, own.play !== false));
        pl.add(new Option('Arena only (not in Play)', 'off', false, own.play === false));
        pl.value = own.play === false ? 'off' : 'on';
        pl.addEventListener('change', () => play(pl.value === 'on'));
        bar.append(pl);
      }
    }
    if (watchable()) bar.append(button(watching ? '👁 Watching' : '👁 Watch', () => watch(!watching), machineShown() ? 'Watch the city’s (or the animals’) machines of this graph running in the world now: the stage each is in (read-only)' : 'Watch this group where it is placed in the scene playing now: the stage its graph is in, the nodes that fire (read-only)', 'grpFlowWatch'));
    if (watching) {
      const wp = mk('select');
      wp.dataset.id = 'grpFlowWatchPick';
      wp.title = 'Which of them is marked';
      for (const I of watchList) wp.add(new Option(`${I.label}: ${I.stage}`, I.id, false, I.id === watchId));
      if (!watchList.length) wp.add(new Option('none running now', '', true, true));
      wp.addEventListener('change', () => ((watchId = wp.value || null), tick()));
      bar.append(wp);
    }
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
    // (a group's graph that drives the city: registered, so the city runs it from the next one on)
    if (!presetId) syncDrives(F);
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
    const P = presetId ? FLOW_PRESETS[presetId] : null;
    const drv = P?.machine ? ` It drives the ${P.cat === 'animals' ? 'animals' : 'city'} (${cityFlowSource(P.machine) === 'copy' ? 'a group’s copy of it does now' : 'this preset'}).` : P?.why ? ` Shown and watched, run by its code: ${P.why}.` : P?.drill ? ' A squad drill, played in its own arena (▶ Preview): ⧉ Copy into this group to change it (its arena with it when the group has none).' : ' Shown, not run from the graph yet.';
    const own = presetId ? null : flowShown();
    if (watching) note.textContent = watchNote();
    else note.textContent = presetId ? `Read-only: ${F?.name ?? presetId}. Its numbers are its rules file’s (${P?.rules ?? 'src/files/rules'}).${drv}${P?.stage3 ? ` Later: ${P.stage3}.` : ''}` : problems.length ? `⚠ ${problems.join(' · ')}` : own?.drives ? `This graph drives the ${FLOW_PRESETS[own.drives]?.cat === 'animals' ? 'animals’' : 'city’s'} ${FLOW_PRESETS[own.drives]?.runs ?? (own.drives === 'alarm' ? 'dangers' : `${own.drives}s`)} from the next one on.` : own?.uses ? `Runs ‘${FLOW_PRESETS[own.uses]?.label ?? own.uses}’ as its rules file has it, here and in the scenes it is placed in (a change here makes it this group’s own copy).` : own?.play === false ? 'Arena only: in the scenes’ Play this group runs as before, not by this graph.' : 'Stages (⇢ link one to the next, click a link for its when), and in each its rules: When → If → Do. In the scenes it is placed in, Play runs it (its squad, patrol or herd doing what it says).';
  }
  /** (WP-GROUPFLOW5) the group's graph run in the scenes' Play (true) or kept for the arena (false): one undo step. */
  function play(on) {
    if (readOnly()) return;
    const F = o.flow?.();
    if (!F) return;
    const next = { ...F };
    if (on) delete next.play;
    else next.play = false;
    o.commit?.(next, 'play');
    show();
  }
  /** (WP-GROUPFLOW5) the preset run by this group as it is (flow.uses): one undo step; shown as the group's graph. */
  function usePreset(id) {
    const F = FLOW_PRESETS[id]?.make();
    if (!F) return;
    delete F.readOnly;
    delete F.preset;
    F.uses = id;
    presetId = null;
    watch(false);
    o.commit?.(F, 'uses', FLOW_PRESETS[id].arena?.() ?? null);
    o.onPreset?.(null);
    show();
  }
  function preset(id) {
    presetId = id && FLOW_PRESETS[id] ? id : null;
    edgePicked = null;
    watch(false, true);
    o.onPreset?.(presetId);
    show();
  }
  function mark(F) {
    if (!W || !F || watching) return;
    const L = litNodes(F);
    W.mark({ lit: L.ids, current: L.stage });
  }
  /* ---------------- WP-GROUPFLOW2: drives the city; watch ---------------- */
  /** The city's or the animals' machine of the graph shown: the preset's id, or the machine the group's copy drives. */
  function machineShown() {
    if (presetId) return presetId;
    const F = o.flow?.();
    return F?.drives ?? null;
  }
  /** The group's graph set to drive the city's machine (riot, alarm; '' none): one undo step; registered at once. */
  function drives(machine) {
    if (readOnly()) return;
    const F = o.flow?.();
    if (!F) return;
    const was = F.drives ?? null;
    const next = { ...F };
    if (machine) next.drives = machine;
    else delete next.drives;
    o.commit?.(next, 'drives');
    if (was && was !== machine) setCityFlow(was, null);
    syncDrives(next);
    if (!machine) watch(false, true);
    show();
  }
  /** The city runs the group's graph for the machine it drives (setCityFlow); a machine it no longer drives, its preset again. */
  function syncDrives(F) {
    const d = F?.drives ?? null;
    const gid = o.groupId?.() ?? null;
    for (const [m, g] of [...mine]) if (g === gid && m !== d) (setCityFlow(m, null), mine.delete(m));
    if (d && CITY_MACHINES.includes(d)) (setCityFlow(d, F), mine.set(d, gid));
  }
  /** (WP-GROUPFLOW5) the group's own graph (not a copy driving the city): watched where the group is placed, in Play. */
  function ownWatched() {
    return !presetId && !machineShown() && !!o.flow?.() && !!o.groupId?.();
  }
  function watchable() {
    return !!machineShown() || ownWatched();
  }
  function watchNote() {
    const m = machineShown();
    const I = watchList.find((q) => q.id === watchId);
    if (!o.world?.()) return 'Watching: no world running. Play a scene or the city, then watch it here.';
    if (!I) return m ? `Watching: none of these running now (${FLOW_PRESETS[m]?.label ?? m}).` : 'Watching: this group is not running its graph in the world now (placed in the scene playing, its graph set to run in Play).';
    return `Watching ${I.label}: ${I.stage}${I.flow ? ' (run by this graph: the nodes that fire lit)' : ' (its code’s own state, shown as the graph’s stage)'}.`;
  }
  /** The machines running now: the one picked marked (its stage; the nodes that fire where the graph drives it). */
  function tick() {
    if (!watching) return;
    const m = machineShown();
    const before = watchList.map((q) => `${q.id}:${q.stage}`).join('|');
    watchList = m ? flowInstances(o.world?.(), m) : ownWatched() ? groupInstances(o.world?.(), o.groupId?.()) : [];
    if (!watchList.some((q) => q.id === watchId)) watchId = watchList[0]?.id ?? null;
    const I = watchList.find((q) => q.id === watchId);
    W?.mark(I ? { lit: I.flow ? litNodes(I.flow).ids : [], current: `s:${I.stage}` } : { lit: [], current: null });
    if (watchList.map((q) => `${q.id}:${q.stage}`).join('|') !== before) drawBar();
    note.classList.remove('bad');
    note.textContent = watchNote();
  }
  /** 👁 Watch on or off (quiet: the bar not drawn again). */
  function watch(on = !watching, quiet = false) {
    const want = !!on && watchable();
    if (watchTimer) clearInterval(watchTimer);
    watchTimer = null;
    watching = want;
    if (want) {
      watchTimer = setInterval(tick, Math.max(0.1, RULES.flow.watchEvery) * 1000);
      watchTimer?.unref?.(); // (in node, the tests: it keeps nothing alive)
      tick();
    } else {
      watchList = [];
      watchId = null;
      W?.mark({ lit: [], current: null });
    }
    if (!quiet) {
      drawBar();
      drawNote(flowShown());
    }
    return watching;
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
    watch,
    watching: () => watching,
    watched: () => watchList.slice(),
    drives,
    play,
    usePreset,
    graph: () => G,
    widget: () => W,
    problems: () => problems.slice(),
    select: (ids) => {
      if (W) W.selected = ids.slice();
      W?.refresh();
    },
    dispose: () => {
      globalThis.removeEventListener?.('keydown', onKey);
      if (watchTimer) clearInterval(watchTimer);
      watchTimer = null;
    },
  };
}
