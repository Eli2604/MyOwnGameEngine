/**
 * The 👥 Groups module's panels (the DOM only: src/editor/groups/stage.js adds the stage's view; the tests
 * drive this with test/fakeDom.js). Laid out by the editor's layout rule (rig/layout.js,
 * docs/engine/editor-and-tools.md "The editor's layout"):
 *
 *   left dock    the outliner: the group's members, one line each (the leader first), its summary
 *   right dock   the properties: the active section's panel, then (in Members and Behaviour: the rules' foldGroups)
 *                the foldable groups Formation and Home area (WP-GROUPSUX, FEAT-447: once sections of the bar)
 *   bottom strip the stage's own tools, in the Behaviour section only: ▶ Preview, ⏸, ↺ Reset, ⚠ Threat, and the arena's
 *                palette (WP-GROUPFLOW: a wall, a low wall, a door, cover, a fire, a car; ✕ the one picked)
 *   the view     in the Behaviour section (WP-GROUPFLOW, FEAT-448): the group's behaviour graph (editor/groups/flowEditor.js)
 *                between the docks, the small arena (the stage's 3D view) below it or beside it playing it (WP-GROUPGRAPH2:
 *                editor/groups/arenaDock.js, never over the graph's nodes)
 *   bar          the sections in the top bar's second row: Members · Behaviour · Place (src/files/rules/groupsUx.json)
 *   right-click  on the stage and on the members' list: ＋ Add members…, undo, redo; on a member its own menu
 *
 * The sections:
 *   Members    its name (renamed in the library), kind, side, call sign, notes; its members are added in the
 *              left pane: ＋ Add members opens the picker under the list (the library's agents with counts, the
 *              Rig's squad designer moved here: humans, dogs, animals, vehicles; species with counts: birds,
 *              deer, sheep, wolves, fish, apes)
 *   Formation  (a foldable group) a line, a wedge, a column, a circle, a loose herd, a flock cloud; spacing; facing
 *   Behaviour  its mode and its settings: squad tactics (the squad's tree, ai/squadSkills.js), a patrol
 *              route (points with waits, posts), a crew's vehicle, an animal to ride (FEAT-480: an elephant with its
 *              howdah, its seats given to the members), flocking (separation, alignment,
 *              cohesion, wander), grazing (moving on), following the leader, fleeing (at, to), the threat
 *   Home area  (a foldable group) a radius, or a polygon (its corners), or a place in the world
 *   Place      into the scene (Edit world) as one object; the library exported and imported as JSON
 *
 * Every change is saved to the group in the library a moment later (as the Rig's agents are).
 *
 * Members (PLAN3 FY): dragged in from the picker (＋ Add members, under the list; once the Members section's palette) (the library's agents by
 * kind, the species by kind; searched) onto the members' list or the stage (where it lands: the
 * nearest place in the formation, editor/groups/stage.js); a click on a tile adds one too. Dragged out of the
 * list (onto anywhere but it), or Delete on one picked: taken out. A kind's ×n is the count of a big
 * herd or flock at once. One undo step per add or remove (Ctrl+Z, Ctrl+Y). The members' list is a
 * tree (ui/tree.js): each kind of member a branch, folding; the docks fold to tabs (ui/panes.js).
 *
 *   const P = mountGroupsPanel(root, { toolbar, groups(), agents(), save(lib), groupId, onGroup(G),
 *                                      onChange(G), place(G), preview: { play, pause, reset, threat }, link });
 *   P.select(id); P.section('behaviour'); P.group(); P.reload();
 *   P.section('formation' | 'home'): their foldable group unfolded (in Members); P.fold(k, folded); P.openPicker();
 *   P.contextMenu(e, j)
 *   (WP-GROUPFLOW) P.flow: the graph editor (flowEditor.js); P.arenaTool() the arena palette's kind picked (null: none);
 *   P.arena(fn, why): the arena changed (one undo step); P.arenaPick(id) / P.arenaPicked(): the obstacle picked
 *   (link: what the page's address names, ?mode=groups&group=<link>: that group shown from the start, the group before
 *   never built; one not in the library: none shown, said in the status (a scene's id: a link to open it). WP-FIGHTYARD)
 */
import { GROUP_KINDS, GROUP_CATS, SIDES, UNITS, sideOfFaction, FORMATIONS, BEHAVIOURS, GROUP_SPECIES, normalizeGroup, describeGroup, memberList, placeMembers, renameGroup, putGroup, newGroup, groupTemplatesFor, exportGroups, importGroups, homePolygon, findGroup, sceneNamed, LAYER_ORDER, LAYER_LABELS, LAYER_PARAMS, layersForMode } from '../../ai/groups.js';
import { ARCHETYPE_KEYS, SCULPT_KEYS } from '../../ai/archetypes.js';
import { FACTIONS, FACTION_IDS, loadFactions } from '../../ai/factions.js';
import { CUE_SOUNDS } from '../../audio/cues.js';
import { VOCALS } from '../../audio/voice.js';
import { KINDS, UI_KINDS, uiKind, KIND_LABELS, describeAgent, SQUAD_VEHICLES } from '../../ai/agents.js';
import { SQUAD_TREE } from '../../ai/squadSkills.js';
import { MORALE_CAUSES } from '../../ai/groupMorale.js';
import { openOverlay, setOverlaySection } from '../../ui/overlay.js';
import { mk, slider as rangeRow } from '../../ui/dom.js';
import { registerPane, typing, setPane, paneHidden } from '../../ui/panes.js';
import { mountTree, treeTools, foldHeadings, setFold } from '../../ui/tree.js';
import UX from '../../files/rules/groupsUx.json' with { type: 'json' };
import { openContextMenu } from '../../ui/contextMenu.js';
import { mountFlowEditor } from './flowEditor.js';
import { flowOf } from '../../ai/groupFlow.js';
import { ARENA_KINDS, addObstacle, moveObstacle, removeObstacle } from '../../ai/groupArena.js';
import { FLOW_PRESETS } from '../../ai/groupFlowPresets.js';
import { CUE_EVENTS } from '../../ai/groups.js';
// (a member's own animal, on a leash or free: FEAT-481)
import { LINK_LABELS, memberCompanion, setMemberCompanion, sameCompanion } from '../../ai/animalLink.js';
import { normalizeAgent } from '../../ai/agents.js';
import { RIDE_ANIMALS, normalizeRide, rideSeatList, seatAssignment } from '../../ai/groupRide.js';

/** Every section the bar may show (the rules' sections pick them, in this order). */
const SECTION_DEFS = [
  ['members', 'Members', 'The group: its name, kind, side, faction, call sign, notes (members are added from the list on the left: ＋ Add members, or a right-click)'],
  ['behaviour', 'Behaviour', 'What they do: tactics, a patrol route, a crew’s vehicle, flocking, grazing, following the leader, fleeing; ▶ Preview it'],
  ['place', 'Place', 'Into the scene (Edit world) as one object; export and import'],
];
/** The sections, in the bar's order (WP-GROUPSUX: Formation and Home area are foldable groups of the right pane now). */
export const GROUP_SECTIONS = SECTION_DEFS.filter((s) => UX.sections.includes(s[0]));
/**
 * The right pane's foldable groups (WP-GROUPSUX, FEAT-447: once sections of the bar), shown under the section's panel in
 * the rules' foldGroups.showIn sections; each one's fold remembered (ui/tree.js, under foldGroups.foldKey).
 */
export const GROUP_FOLDS = [
  ['formation', 'Formation', 'How they stand: a line, a wedge, a column, a circle, a loose herd, a flock cloud; spacing, facing'],
  ['home', 'Home area', 'Where they keep to: a radius or a polygon, or a place in the world'],
].sort((a, b) => UX.foldGroups.order.indexOf(a[0]) - UX.foldGroups.order.indexOf(b[0]));

const btn = (text, fn, title = '', cls = '', id = '') => {
  const b = mk('button', cls, text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
function field(label, input) {
  const r = mk('label', 'gf');
  r.append(mk('span', null, label), input);
  return r;
}
function select(opts, value, onChange, id = '') {
  const s = mk('select');
  if (id) s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function num(value, min, max, step, onChange, id = '') {
  const n = mk('input');
  n.type = 'number';
  n.min = min;
  n.max = max;
  n.step = step;
  n.value = value;
  if (id) n.dataset.id = id;
  n.addEventListener('input', () => onChange(Math.max(min, Math.min(max, +n.value || 0))));
  return n;
}
const slider = (label, value, min, max, step, onChange, id = '') => rangeRow(label, { value, min, max, step, id }, onChange);
function check(label, value, onChange, id = '') {
  const r = mk('label', 'ck');
  const i = mk('input');
  i.type = 'checkbox';
  i.checked = !!value;
  if (id) i.dataset.id = id;
  i.addEventListener('change', () => onChange(!!i.checked));
  r.append(i, mk('span', null, ` ${label}`));
  return r;
}

export function mountGroupsPanel(root, o = {}) {
  const groups = () => o.groups?.() ?? [];
  const agents = () => o.agents?.() ?? [];
  let lib = groups();
  // (a link's group from the start: the one shown before was built first, its figures made and their programs compiled,
  // then let go for the link's; a link to no group (a scene's id, fightYard) showed the first group, four persons on a
  // cold profile, as if it were the one asked for. WP-FIGHTYARD)
  const linked = o.link != null && o.link !== '';
  let G = linked ? findGroup(lib, o.link) : lib.find((g) => g.id === o.groupId) ?? lib[0] ?? null;
  if (G && linked) G = normalizeGroup(JSON.parse(JSON.stringify(G)));
  let active = 'members';
  let saveT = null;
  // (scene: a link's scene, { id, title }, when the name was a scene's: opened from the status)
  const status = { text: '', scene: null };
  let picked = null; // the member picked in the list (Delete takes it out)
  let dragged = null; // a palette tile being dragged ({ agent } or { species })
  let out = null; // a member being dragged out of the list
  let query = ''; // the palette's search
  let pickerOpen = !!UX.picker.openAtStart; // the Add members picker, under the members' list (WP-GROUPSUX)
  // undo / redo: one step per member added or taken out (and the ×n, the + species)
  const U = [], R = [];
  const snap = () => {
    if (!G) return;
    U.push(JSON.stringify(G));
    if (U.length > 60) U.shift();
    R.length = 0;
  };
  const back = (from, to) => {
    if (!G || !from.length) return false;
    to.push(JSON.stringify(G));
    G = normalizeGroup(JSON.parse(from.pop()));
    picked = null;
    touch();
    draw();
    return true;
  };
  /** A member's icon (its kind's). */
  const iconOf = (m) => {
    if (m.agent) return { human: '🧍', dog: '🐕', animal: '🐾', vehicle: '🚙' }[(m.agentDef ?? agents().find((a) => a.name === m.agent))?.kind] ?? '🧍';
    const S = GROUP_SPECIES[m.species];
    return S?.as === 'fish' ? '🐟' : S?.as === 'ape' ? '🦍' : S?.as === 'dog' ? '🐺' : S?.flies ? '🐦' : '🦌';
  };
  /** What a drop carries: the tile dragged (or its data). */
  const takeDrag = (e) => {
    let m = dragged;
    if (!m) {
      try {
        m = JSON.parse(e?.dataTransfer?.getData?.('application/x-group-member') || 'null');
      } catch {
        m = null;
      }
    }
    dragged = null;
    return m && (m.agent || m.species) ? (m.agent ? { agent: m.agent } : { species: m.species }) : null;
  };
  /** One member added: at the end, or where at [x, z] is nearest in the formation (the stage's drop). → its index. */
  function addMember(m, at = null) {
    if (!G || !(m?.agent || m?.species)) return -1;
    snap();
    const same = (q) => (m.agent ? q.agent === m.agent && !q.agentDef && sameCompanion(q, m) : q.species === m.species);
    let j = memberList(G, agents()).length;
    if (at) {
      // (the slots with one more: the nearest to where it landed)
      const trial = normalizeGroup({ ...G, members: [...G.members, { ...m, count: 1 }] });
      const P = placeMembers(trial, agents());
      let best = Infinity;
      P.forEach((q, k) => {
        if (!q.slot) return;
        const d = Math.hypot(q.slot[0] - at[0], q.slot[2] - at[1]);
        if (d < best) (best = d), (j = k);
      });
    }
    // into the members at j: an entry split there (the counts kept), or one more of its own kind
    const M = [];
    let c = 0, done = false;
    for (const q of G.members) {
      if (!done && j >= c && j <= c + q.count && (same(q) && q.count < (m.agent ? 24 : 200))) {
        M.push({ ...q, count: q.count + 1 });
        done = true;
      } else if (!done && j > c && j < c + q.count) {
        M.push({ ...q, count: j - c }, { ...m, count: 1 }, { ...q, count: c + q.count - j });
        done = true;
      } else if (!done && j === c) {
        M.push({ ...m, count: 1 }, q);
        done = true;
      } else M.push(q);
      c += q.count;
    }
    if (!done) M.push({ ...m, count: 1 });
    G.members = mergeRuns(M);
    picked = j;
    touch();
    draw();
    return j;
  }
  /** The member k taken out (its kind's count one less). */
  function removeMember(k) {
    if (!G) return false;
    let c = 0;
    for (let i = 0; i < G.members.length; i++) {
      const q = G.members[i];
      if (k < c + q.count) {
        snap();
        if (q.count > 1) G.members[i] = { ...q, count: q.count - 1 };
        else G.members.splice(i, 1);
        G.members = mergeRuns(G.members);
        picked = null;
        touch();
        draw();
        return true;
      }
      c += q.count;
    }
    return false;
  }
  /**
   * Two members change places in the formation (PLAN3 GA: a figure dragged on the stage onto another's
   * place): a and b are the members' numbers (the list's, ai/groups.js memberList). One undo step;
   * the same kind on both: nothing to do. → done.
   */
  function swapMembers(a, b) {
    if (!G || a === b || a == null || b == null) return false;
    // (each one of its own, the list's numbers to them: a member whose agent is not in the library has none)
    const one = [], at = [];
    for (const q of G.members) {
      const ok = !q.agent || q.agentDef || agents().some((x) => x.name === q.agent);
      for (let c = 0; c < q.count; c++) {
        if (ok) at.push(one.length);
        one.push({ ...q, count: 1 });
      }
    }
    const i = at[a], j = at[b];
    if (i == null || j == null) return false;
    const same = (p, q) => (p.agent ? p.agent === q.agent && !p.agentDef && !q.agentDef && sameCompanion(p, q) : p.species === q.species);
    if (same(one[i], one[j])) return false;
    snap();
    [one[i], one[j]] = [one[j], one[i]];
    G.members = mergeRuns(one);
    picked = b;
    touch();
    draw();
    return true;
  }
  /** A member's menu in the list (right-click; PLAN3 GA, ui/contextMenu.js): the leader, a place forward or back, taken out, undo. */
  function memberMenu(e, j, n) {
    picked = j;
    draw();
    return openContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: j === 0 ? 'The leader' : `Member ${j + 1}`,
      items: [
        addItem(),
        '-',
        { label: '★ Make the leader', disabled: j === 0, title: 'It changes places with the leader (the first: the others follow him)', action: () => swapMembers(j, 0) },
        { label: '↑ A place forward', disabled: j === 0, action: () => swapMembers(j, j - 1) },
        { label: '↓ A place back', disabled: j >= n - 1, action: () => swapMembers(j, j + 1) },
        ...animalItems(j),
        '-',
        { label: '↶ Undo', key: 'Ctrl+Z', disabled: !U.length, action: () => back(U, R) },
        { label: 'Take out', key: 'Del', danger: true, action: () => removeMember(j) },
      ],
    });
  }
  /** The entry of member j (its number in the formation), or null. */
  function entryOf(j) {
    let c = 0;
    for (const q of G?.members ?? []) {
      const ok = (q.agent && (q.agentDef || agents().some((x) => x.name === q.agent))) || q.species || q.object;
      if (!ok) continue;
      if (j < c + q.count) return q;
      c += q.count;
    }
    return null;
  }
  /**
   * A man's animal in his member menu (FEAT-481, ai/animalLink.js): on a leash or running free (his agent's animal, else a
   * dog), at heel, none, or his agent's own again. One undo step.
   */
  function animalItems(j) {
    const q = entryOf(j);
    const A = q?.agent ? (q.agentDef ?? agents().find((a) => a.name === q.agent)) : null;
    if (!A || normalizeAgent(A).kind !== 'human') return [];
    const own = memberCompanion(q);
    const cur = own === undefined ? normalizeAgent(A).companion ?? null : own;
    const link = cur ? cur.link ?? 'heel' : null;
    const set = (c) => {
      const M = setMemberCompanion(G, j, c, agents());
      if (!M) return;
      snap();
      G.members = M;
      touch();
      draw();
    };
    const as = (l) => ({ pick: cur?.pick ?? 'dog:labrador', side: cur?.side ?? 'left', ...(l !== 'heel' ? { link: l } : {}) });
    const tick = (on) => (on ? '✓ ' : '');
    return [
      '-',
      { label: `${tick(link === 'leash')}🦮 Animal: ${LINK_LABELS.leash.toLowerCase()}`, title: `${cur ? 'His animal' : 'A dog'} on a lead from his hand (its length: src/files/rules/animalLink.json leash)`, action: () => set(as('leash')) },
      { label: `${tick(link === 'free')}🐕 Animal: ${LINK_LABELS.free.toLowerCase()}`, title: `${cur ? 'His animal' : 'A dog'} running about him, within the rules' radius (animalLink.json free)`, action: () => set(as('free')) },
      { label: `${tick(link === 'heel')}Animal: ${LINK_LABELS.heel.toLowerCase()}`, disabled: !cur, action: () => set(as('heel')) },
      { label: `${tick(cur == null)}No animal`, action: () => set(null) },
      { label: 'His agent’s own animal', disabled: own === undefined, title: 'As his agent has it in the Rig', action: () => set(undefined) },
    ];
  }
  /** The context menus' Add members item (WP-GROUPSUX): the picker opened under the members' list. */
  const addItem = () => ({ label: '＋ Add members…', disabled: !G, title: 'The picker of the library’s agents and the species, under the members’ list (drag a tile onto the list or the stage, or click it)', action: () => openPicker() });
  /**
   * The group's right-click menu (WP-GROUPSUX), on the stage and on the members' list: Add members, undo, redo; on a
   * member (j, the stage's figure under the click), the member's own menu.
   */
  function groupMenu(e, j = null) {
    if (!G) return null;
    if (j != null && j >= 0) return memberMenu(e, j, memberList(G, agents()).length);
    return openContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${GROUP_KINDS[G.kind].icon} ${G.name}`,
      items: [
        addItem(),
        '-',
        { label: '↶ Undo', key: 'Ctrl+Z', disabled: !U.length, action: () => back(U, R) },
        { label: '↷ Redo', key: 'Ctrl+Y', disabled: !R.length, action: () => back(R, U) },
      ],
    });
  }
  /** The Add members picker opened (the left pane shown if it was folded to its tab; its search focused) or closed. */
  function openPicker(open = true) {
    pickerOpen = !!open && !!G;
    if (pickerOpen && paneHidden('groups', 'members')) setPane('groups', 'members', false);
    listKey = '';
    drawList();
    if (pickerOpen) list.querySelector('[data-id="grpPalSearch"]')?.focus?.();
    return pickerOpen;
  }
  /** A member picked (the stage's click on its figure): lit in the list (Delete takes it out). */
  function pickMember(k) {
    picked = k == null || k < 0 ? null : k;
    draw();
  }
  /** Neighbours of the same kind as one entry (counts added, up to the limit). */
  function mergeRuns(M) {
    const out = [];
    for (const q of M) {
      const p = out.at(-1);
      const lim = q.agent ? 24 : 200;
      if (p && !p.agentDef && !q.agentDef && ((q.agent && p.agent === q.agent) || (q.species && p.species === q.species)) && sameCompanion(p, q) && p.count + q.count <= lim) p.count += q.count;
      else out.push({ ...q });
    }
    return out;
  }
  // the keys: Delete the member picked; Ctrl+Z / Ctrl+Y (not while typing; only while the list is on the screen)
  const onKey = (e) => {
    if (!G || list.hidden || !list.isConnected || typing(e.target) || root.hidden) return;
    if (globalThis.document?.querySelector?.('.ov-back:not([hidden])')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.code ?? e.key;
    let done = false;
    if ((k === 'Delete' || k === 'Backspace') && !mod && picked != null) done = removeMember(picked);
    else if (mod && k === 'KeyZ') done = e.shiftKey ? back(R, U) : back(U, R);
    else if (mod && k === 'KeyY') done = back(R, U);
    if (done) (e.preventDefault?.(), e.stopPropagation?.());
  };
  globalThis.addEventListener?.('keydown', onKey);

  const list = mk('div', 'ed-outliner grp-list');
  list.dataset.id = 'grpList';
  const props = mk('div', 'ed-props grp-props');
  props.dataset.id = 'grpProps';
  const strip = mk('div', 'grp-strip');
  strip.dataset.id = 'grpStrip';
  // (WP-GROUPFLOW) the behaviour graph, in the view between the docks in the Behaviour section
  const flowBox = mk('div', 'grp-flow');
  flowBox.dataset.id = 'grpFlow';
  root.append(list, props, strip, flowBox);
  // each dock folds to a tab at its edge (ui/panes.js); the view framed in the room left (editor/groups/stage.js)
  registerPane(list, { module: 'groups', id: 'members', label: 'Members', side: 'left', onChange: (h) => (root.classList.toggle('dockLOff', h), o.onLayout?.()) });
  registerPane(props, { module: 'groups', id: 'properties', label: 'Properties', side: 'right', onChange: (h) => (root.classList.toggle('dockROff', h), o.onLayout?.()) });
  // the sections in the bar's second row
  const tabs = mk('div', 'grpTabs');
  const tabBtns = {};
  for (const [k, label, title] of GROUP_SECTIONS) {
    const b = btn(label, () => section(k), title, 'tool', `grpTab-${k}`);
    b.dataset.section = k;
    tabBtns[k] = b;
    tabs.append(b);
  }
  const readout = mk('span', 'grp-read');
  if (o.toolbar) o.toolbar.replaceChildren(tabs, readout);

  /** Saved to the library a moment later (or at once: now). */
  function touch(now = false) {
    if (!G) return;
    G = normalizeGroup(G);
    status.text = '● Saving…';
    drawList();
    o.onChange?.(G);
    clearTimeout(saveT);
    const doSave = () => {
      lib = groups();
      putGroup(lib, G);
      const ok = o.save?.(lib) ?? true;
      status.text = ok ? `✓ Saved: "${G.name}"` : '⚠ Not kept: the browser’s storage is off or full';
      drawList();
    };
    if (now) doSave();
    else saveT = setTimeout(doSave, 300);
  }

  // (the list drawn for: its members, name, the one picked; a change of anything else, a slider dragged, only its words)
  let listKey = '';
  function drawList() {
    const key = G ? JSON.stringify([G.id, G.name, G.kind, G.members, picked, pickerOpen]) : '';
    const stEl = list.querySelector('[data-id="grpStatus"]');
    if (G && key === listKey && stEl) {
      stEl.textContent = status.text;
      const d = list.querySelector('.grp-desc');
      if (d) d.textContent = describeGroup(G, agents());
      readout.textContent = `${memberList(G, agents()).length} members · ${FORMATIONS[G.formation.shape].label.toLowerCase()} · ${G.behaviour.mode}`;
      return;
    }
    listKey = key;
    list.replaceChildren();
    const h = mk('h3', null, G ? `${GROUP_KINDS[G.kind].icon} ${G.name}` : 'No group');
    list.append(h);
    if (!G) {
      if (status.text) {
        const st = mk('p', 'grp-status', status.text);
        st.dataset.id = 'grpStatus';
        list.append(st);
      }
      // (a link's name that is a scene's: opened from here, ?project=<id>; WP-FIGHTYARD)
      if (status.scene) {
        const a = mk('a', 'grp-scene', `▸ Open the scene: ${status.scene.title}`);
        a.href = `?project=${encodeURIComponent(status.scene.id)}`;
        a.dataset.id = 'grpOpenScene';
        list.append(a);
      }
      list.append(mk('p', 'hint', 'Pick one in the top bar (👥 Groups ▾), or make one: + New group…'));
      return;
    }
    const head = mk('h4', null, 'Members');
    list.append(head);
    // (WP-GROUPSUX: Add members by the list, not in the right pane; it opens the picker under the list, or closes it)
    const add = btn(pickerOpen ? '✕ Close the picker' : '＋ Add members', () => openPicker(!pickerOpen), 'The library’s agents and the species: drag a tile onto the list or the stage, or click it (also in the right-click menu)', pickerOpen ? 'grp-add on' : 'grp-add', 'grpAddMembers');
    add.setAttribute('aria-expanded', String(pickerOpen));
    list.append(add);
    const L = memberList(G, agents());
    const box = mk('div', 'list grp-drop');
    box.dataset.id = 'grpMembers';
    // the members by kind (each entry of the group a branch: its ×n), one leaf each; the leader first
    let k = 0;
    const nodes = [];
    G.members.forEach((m, i) => {
      const A = m.agent ? (m.agentDef ?? agents().find((a) => a.name === m.agent)) : null;
      if (m.agent && !A) return;
      const name = m.agent ? m.agent : m.object ? `📦 ${m.label ?? m.object}` : GROUP_SPECIES[m.species]?.label.replace(/ \(.*/, '') ?? m.species;
      const kids = [];
      // (its own animal: on a leash, free, at heel; FEAT-481)
      const own = memberCompanion(m);
      const mark = own ? (own.link === 'free' ? ' · 🐕 free' : own.link === 'leash' ? ' · 🦮 on a leash' : ' · 🐕') : '';
      for (let c = 0; c < m.count; c++, k++) {
        const j = k;
        kids.push({
          id: `m:${j}`,
          icon: j === 0 ? '★' : String(j + 1),
          label: name + mark,
          labelCls: j === 0 ? 'leader' : '',
          labelData: { member: j },
          title: `${j === 0 ? 'The leader (the others follow him). ' : ''}Drag it out of the list, or Delete: taken out`,
          onClick: () => ((picked = j), o.onMember?.(j)),
          onContext: (e) => memberMenu(e, j, L.length),
        });
      }
      const cnt = mk('input', 'cnt');
      cnt.type = 'number';
      cnt.min = 1;
      cnt.max = m.agent ? 24 : 200;
      cnt.value = m.count;
      cnt.title = 'How many (a big herd or flock at once; dragging tiles in adds one each)';
      cnt.addEventListener('change', () => {
        const n = Math.max(1, Math.min(+cnt.max, Math.round(+cnt.value) || 1));
        if (n === m.count) return;
        snap();
        m.count = n;
        touch();
        draw();
      });
      nodes.push({ id: `e:${i}:${m.agent ?? m.species}`, icon: iconOf(m), label: name, count: false, folded: m.count > 6, children: kids, extra: [mk('span', 'times', '×'), cnt] });
    });
    const T = mountTree(box, nodes, { key: `groups:${G.id}`, selected: picked != null ? `m:${picked}` : null, counts: false });
    head.append(treeTools(T));
    if (!L.length) box.append(mk('p', 'hint', 'No members yet: ＋ Add members (above, or a right-click here or on the stage), then drag them onto this list or the stage.'));
    // (its right-click away from a member: the group's menu, Add members first; a member's own row has its menu: tree.js prevents the default)
    box.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault?.();
      groupMenu(e);
    });
    // a tile dropped here: one more; a member dragged out of the list: taken out
    box.addEventListener('dragover', (e) => {
      if (!dragged) return;
      e.preventDefault?.();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      box.classList.add('over');
    });
    box.addEventListener('dragleave', () => box.classList.remove('over'));
    box.addEventListener('drop', (e) => {
      box.classList.remove('over');
      const m = takeDrag(e);
      if (m) (e.preventDefault?.(), addMember(m));
    });
    for (const [id, R] of T.rows) {
      if (!id.startsWith('m:')) continue;
      const j = +id.slice(2);
      R.row.draggable = true;
      R.row.addEventListener('dragstart', (e) => {
        out = { k: j, inside: false };
        e.dataTransfer?.setData?.('text/plain', `member ${j}`);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });
      R.row.addEventListener('dragend', () => {
        const q = out;
        out = null;
        if (q && !q.inside) removeMember(q.k);
      });
    }
    list.append(box);
    if (pickerOpen) {
      const pk = mk('div', 'grp-picker');
      pk.dataset.id = 'grpPicker';
      drawPicker(pk);
      list.append(pk);
    }
    list.append(mk('p', 'hint grp-desc', describeGroup(G, agents())));
    const st = mk('p', 'grp-status', status.text);
    st.dataset.id = 'grpStatus';
    list.append(st);
    readout.textContent = `${L.length} members · ${FORMATIONS[G.formation.shape].label.toLowerCase()} · ${G.behaviour.mode}`;
  }

  /* ---------------- the sections ---------------- */
  function drawMembers(to) {
    const name = mk('input');
    name.type = 'text';
    name.value = G.name;
    name.dataset.id = 'grpName';
    name.addEventListener('change', () => {
      lib = groups();
      const n = name.value.trim();
      if (!n || n === G.name) return;
      if (!renameGroup(lib, G.id, n) && lib.some((q) => q.id === G.id)) return void (name.value = G.name);
      G.name = n;
      touch(true);
      o.onGroup?.(G);
    });
    to.append(field('Name', name));
    to.append(field('Kind', select(Object.entries(GROUP_KINDS).map(([k, K]) => [k, `${K.icon} ${K.label}`]), G.kind, (v) => ((G = normalizeGroup({ ...G, kind: v, formation: { shape: GROUP_KINDS[v].formation }, behaviour: { ...G.behaviour, mode: GROUP_KINDS[v].behaviour } })), touch(), draw()), 'grpKind')));
    // (its side and its faction, FEAT-268: a side sets its faction (friend: blue, enemy: red); a faction of the factions
    // file (a nation, an army's side: the Story's Factions pane) sets its side by how it stands to you)
    to.append(field('Side', select(Object.entries(SIDES).map(([k, S]) => [k, S.label]), G.side, (v) => ((G.side = v), (G.faction = SIDES[v].side), touch(), draw()), 'grpSide')));
    loadFactions();
    to.append(field('Faction', select([['neutral', 'Nobody’s (neutral)'], ...FACTION_IDS.map((id) => [id, FACTIONS[id].name + (FACTIONS[id].kind === 'side' ? ' (side)' : '')])], G.faction ?? SIDES[G.side].side, (v) => ((G.faction = v), (G.side = sideOfFaction(v)), touch(), draw()), 'grpFaction')));
    if (GROUP_KINDS[G.kind].cat === 'units') to.append(field('Call sign', select(UNITS.map((u) => [u, u]), G.unit, (v) => ((G.unit = v), touch()), 'grpUnit')));
    const notes = mk('textarea');
    notes.rows = 2;
    notes.value = G.notes;
    notes.addEventListener('input', () => ((G.notes = notes.value), touch()));
    to.append(field('Notes', notes));
    to.append(mk('p', 'hint', 'Members: ＋ Add members by the list on the left (or a right-click on the list or the stage). Drag a member out of the list, or pick it and press Delete, to take it out; ×n sets how many of a kind at once. Ctrl+Z undoes.'));
  }

  /**
   * The Add members picker (PLAN3 FY's palette; WP-GROUPSUX: under the members' list in the left pane, opened by ＋ Add
   * members or the right-click menu): the library's agents and the species, by kind, searched; a tile dragged onto the
   * members' list or the stage adds one there (a click: at the end); the kinds fold.
   */
  function drawPicker(to) {
    const q = mk('input');
    q.type = 'search';
    q.placeholder = 'Search agents and species…';
    q.value = query;
    q.dataset.id = 'grpPalSearch';
    const pal = mk('div', 'grp-pal');
    pal.dataset.id = 'grpPalette';
    const fill = () => {
      query = q.value;
      pal.replaceChildren();
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (t) => words.every((w) => t.toLowerCase().includes(w));
      const tile = (m, label, title) => {
        const b = mk('button', 'mtile');
        b.type = 'button';
        b.draggable = true;
        b.title = `${title}: drag onto the members or the stage (a click adds one)`;
        // (data-agent, not data-member: the list's members are [data-member] and the picker is under them now)
        if (m.agent) b.dataset.agent = m.agent;
        else b.dataset.species = m.species;
        b.append(mk('span', 'ic', iconOf(m)), mk('span', 'nm', label));
        b.addEventListener('dragstart', (e) => {
          dragged = m;
          e.dataTransfer?.setData?.('application/x-group-member', JSON.stringify(m));
          e.dataTransfer?.setData?.('text/plain', label);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
        });
        b.addEventListener('dragend', () => (dragged = null));
        b.addEventListener('click', () => addMember(m));
        return b;
      };
      const units = GROUP_KINDS[G.kind].cat === 'units';
      const A = agents();
      const kinds = [
        ...(units ? UI_KINDS : [...UI_KINDS].reverse()).map((kind) => [`${KIND_LABELS[kind].replace(/ \(.*/, '')}s`, A.filter((a) => uiKind(a.kind) === kind && hit(`${a.name} ${describeAgent(a)}`)).map((a) => tile({ agent: a.name }, a.name, `${a.name} (${describeAgent(a)})`))]),
        ...[['animal', 'Animal species'], ['dog', 'Wolves and dogs'], ['ape', 'Apes'], ['fish', 'Fish']].map(([as, title]) => [title, Object.entries(GROUP_SPECIES).filter(([k, S]) => S.as === as && hit(`${S.label} ${k}`)).map(([k, S]) => tile({ species: k }, S.label.replace(/ \(.*/, ''), S.label))]),
      ];
      // (a herd's species first; a squad's agents first)
      if (!units) kinds.push(...kinds.splice(0, UI_KINDS.length));
      for (const [title, tiles] of kinds) {
        if (!tiles.length) continue;
        const h = mk('h5', 'sub', `${title} `);
        h.dataset.fold = title;
        h.append(mk('span', 'n', String(tiles.length)));
        const grid = mk('div', 'mtiles');
        grid.append(...tiles);
        pal.append(h, grid);
      }
      if (!pal.children.length) pal.append(mk('p', 'hint', 'Nothing matches.'));
      if (!words.length) foldHeadings(pal, 'groups.palette', { heading: 'h5' });
    };
    q.addEventListener('input', fill);
    fill();
    to.append(q, pal);
    const first = { flock: 'starling', herd: 'deer', pack: 'wolf', school: 'sardine', troop: 'gorilla' }[G.kind] ?? 'deer';
    to.append(btn('+ 6 of a species', () => (snap(), G.members.push({ species: GROUP_SPECIES[first] ? first : Object.keys(GROUP_SPECIES)[0], count: 6 }), touch(), draw()), 'Six animals of the group’s species at once (their count in the list: ×n)', '', 'grpAddSpecies'));
  }

  function drawFormation(to) {
    const shapes = mk('div', 'grid');
    for (const [k, F] of Object.entries(FORMATIONS)) {
      const b = btn(F.label, () => ((G.formation = { ...G.formation, shape: k, spacing: F.spacing }), touch(), draw()), '', k === G.formation.shape ? 'on' : '', `grpShape-${k}`);
      b.setAttribute('aria-pressed', String(k === G.formation.shape));
      shapes.append(b);
    }
    to.append(mk('div', 'lab', 'Shape'), shapes);
    to.append(slider('Spacing (m)', G.formation.spacing, 0.3, 12, 0.1, (v) => ((G.formation.spacing = v), touch()), 'grpSpacing'));
    to.append(slider('Facing (°)', G.formation.facing, -180, 180, 5, (v) => ((G.formation.facing = v), touch()), 'grpFacing'));
    to.append(mk('p', 'hint', 'The leader (★, the first member) at the front; the others in their places behind him, turned as he is when they move.'));
  }

  function drawBehaviourLayers(to) {
    const B = G.behaviour;
    B.layers = normalizeGroup(G).behaviour.layers;
    to.append(mk('div', 'lab', 'Behaviour layers (stacked: the first locomotion layer on drives them; flee and morale wrap it)'));
    B.layers.forEach((q, k) => {
      const head = mk('div', 'row');
      head.append(check(LAYER_LABELS[q.type] ?? BEHAVIOURS[q.type] ?? q.type, q.on, (v) => ((q.on = v), Object.assign(B, normalizeGroup(G).behaviour, { layers: B.layers }), touch(), draw()), `grpLayer-${q.type}`));
      if (k > 0) head.append(btn('↑', () => { [B.layers[k - 1], B.layers[k]] = [B.layers[k], B.layers[k - 1]]; touch(); draw(); }, 'Earlier in the stack (tried first)', '', `grpLayerUp-${q.type}`));
      if (k < B.layers.length - 1) head.append(btn('↓', () => { [B.layers[k + 1], B.layers[k]] = [B.layers[k], B.layers[k + 1]]; touch(); draw(); }, 'Later in the stack'));
      to.append(head);
      if (q.on) for (const [pk, [lo, hi]] of Object.entries(LAYER_PARAMS[q.type] ?? {})) to.append(slider(`${pk} — ${q.type}`, q.params[pk], lo, hi, hi > 20 ? 1 : 0.05, (v) => { const qq = G.behaviour.layers?.find((x) => x.type === q.type); if (qq) qq.params[pk] = v; touch(); }, `grpLayerParam-${q.type}-${pk}`));
    });
    to.append(mk('p', 'hint', 'The pick above sets the first layer. Switch layers on or off, move them in the stack, and tune each one’s numbers here.'));
  }

  function drawBehaviourRigs(to) {
    const B = G.behaviour;
    to.append(mk('div', 'lab', 'Rigs: per-member overrides (archetype, sculpt, coat, size, voice)'));
    B.rigs ??= [];
    B.rigs.forEach((r, k) => {
      const row = mk('div', 'row');
      const who = mk('input'); who.type = 'text'; who.value = r.who; who.dataset.id = `grpRigWho-${k}`; who.title = 'Who: all, leader, member:<index>, agent:<name>, species:<key>';
      who.addEventListener('change', () => ((r.who = who.value.trim() || 'all'), touch(), draw()));
      row.append(mk('span', null, `${k + 1}.`), who);
      row.append(select([['', '—'], ...ARCHETYPE_KEYS.map((a) => [a, a])], r.archetype ?? '', (v) => ((v ? (r.archetype = v) : delete r.archetype), touch(), draw()), `grpRigArch-${k}`));
      row.append(select([['', '—'], ...SCULPT_KEYS.map((a) => [a, a])], r.sculpt ?? '', (v) => ((v ? (r.sculpt = v) : delete r.sculpt), touch(), draw()), `grpRigSculpt-${k}`));
      row.append(btn('✕', () => (B.rigs.splice(k, 1), touch(), draw()), 'Take the rig override out'));
      to.append(row);
      to.append(slider('Size (×)', r.size ?? 1, 0.2, 3, 0.05, (v) => ((r.size = v), touch()), `grpRigSize-${k}`));
      const coat = mk('input'); coat.type = 'text'; coat.value = r.coat ?? ''; coat.placeholder = 'coat (animals)'; coat.dataset.id = `grpRigCoat-${k}`;
      coat.addEventListener('change', () => ((r.coat = coat.value.trim() || undefined), touch(), draw()));
      to.append(field('Coat', coat));
    });
    to.append(btn('+ Rig override', () => (B.rigs.push({ who: 'all' }), touch(), draw()), 'An override for the members it names', '', 'grpRigAdd'));
    to.append(mk('p', 'hint', 'Who: all / leader / member:<index> / agent:<name> / species:<key>. Later rows win.'));
  }

  function drawBehaviourCues(to) {
    const B = G.behaviour;
    to.append(mk('div', 'lab', 'Sounds and speeches (cue rules)'));
    B.cues ??= [];
    B.cues.forEach((c, k) => {
      const row = mk('div', 'row');
      row.append(check(c.kind === 'speech' ? (c.text ?? 'line') : (c.id ?? c.kind), c.on !== false, (v) => ((c.on = v), touch()), `grpCueOn-${k}`));
      row.append(select([['start', 'When it starts'], ['alarm', 'Alarmed'], ['calm', 'Calm again'], ['halt', 'At a halt'], ['moveOn', 'Moves on']], c.event, (v) => ((c.event = v), touch(), draw()), `grpCueEvent-${k}`));
      row.append(select([['sound', 'Sound'], ['vocal', 'Vocal'], ['speech', 'Speech line']], c.kind, (v) => ((c.kind = v), touch(), draw()), `grpCueKind-${k}`));
      if (c.kind === 'sound') row.append(select(Object.keys(CUE_SOUNDS).map((s) => [s, CUE_SOUNDS[s].label]), c.id ?? 'thump', (v) => ((c.id = v), touch()), `grpCueSound-${k}`));
      else if (c.kind === 'vocal') row.append(select(VOCALS.map((s) => [s, s]), c.id ?? 'shout', (v) => ((c.id = v), touch()), `grpCueVocal-${k}`));
      else { const t = mk('input'); t.type = 'text'; t.value = c.text ?? ''; t.placeholder = 'The line spoken'; t.dataset.id = `grpCueText-${k}`; t.addEventListener('change', () => ((c.text = t.value), touch())); row.append(t); }
      row.append(select([['leader', 'The leader'], ['random', 'One at random'], ['all', 'All of them']], c.who ?? 'leader', (v) => ((c.who = v), touch()), `grpCueWho-${k}`));
      row.append(slider('Volume', c.volume ?? 1, 0, 2, 0.05, (v) => ((c.volume = v), touch()), `grpCueVol-${k}`));
      row.append(btn('✕', () => (B.cues.splice(k, 1), touch(), draw()), 'Take the cue rule out'));
      to.append(row);
    });
    to.append(btn('+ Cue rule', () => (B.cues.push({ event: 'alarm', kind: 'sound', id: 'thump', who: 'leader', on: true, volume: 1 }), touch(), draw()), 'When something happens, a sound, a vocal or a line', '', 'grpCueAdd'));
    to.append(mk('p', 'hint', 'Fired in the preview and in Play when the moment comes (alarm, calm, halt, moving on).'));
  }

  /**
   * The animal the group rides as its vehicle (FEAT-480, WP-ANIMALRIDE: ai/groupRide.js): none, an elephant with its howdah,
   * saddled horses; how many; each seat's man (in order: the first the driver, the mahout; or one picked per seat).
   */
  function drawRide(to) {
    const B = G.behaviour;
    const R = B.ride ?? null;
    to.append(mk('div', 'lab', 'Ridden animal (a vehicle of an animal: its seats for the members)'));
    to.append(field('Animal', select([['none', 'None (on foot)'], ...Object.entries(RIDE_ANIMALS).map(([k, A]) => [k, A.label])], R?.animal ?? 'none', (v) => {
      if (v === 'none') delete B.ride;
      else B.ride = normalizeRide({ animal: v, count: R?.count ?? 1 });
      touch();
      draw();
    }, 'grpRide')));
    if (!R) return;
    to.append(field('How many', num(R.count, 1, RIDE_ANIMALS[R.animal].most, 1, (v) => ((B.ride = normalizeRide({ ...R, count: v })), touch(), draw()), 'grpRideCount')));
    const men = memberList(G, agents()).filter((m) => m.as === 'man');
    const list = rideSeatList(R);
    const { seated } = seatAssignment(R, men.length);
    const on = list.map((q) => seated.find((s) => s.animal === q.animal && s.seat === q.seat)?.man ?? null);
    to.append(mk('div', 'sub', `Seats: ${seated.length} of ${list.length} taken${men.length > seated.length ? `, ${men.length - seated.length} on foot` : ''}`));
    list.forEach((q, i) => {
      const opts = [['', '— empty —'], ...men.map((m, k) => [String(k), `${k + 1}. ${m.agent?.name ?? 'man'}`])];
      const sel = select(opts, on[i] == null ? '' : String(on[i]), (v) => {
        const seats = on.slice();
        const k = v === '' ? null : +v;
        // (a man picked for this seat leaves the one he had)
        if (k != null) seats.forEach((x, j) => x === k && (seats[j] = null));
        seats[i] = k;
        B.ride = normalizeRide({ ...R, seats });
        touch();
        draw();
      }, `grpRideSeat-${i}`);
      to.append(field(q.label, sel));
    });
    if (R.seats) to.append(btn('In order', () => ((B.ride = normalizeRide({ animal: R.animal, count: R.count })), touch(), draw()), 'The members on the seats in their order (the first the driver)', '', 'grpRideOrder'));
    to.append(mk('p', 'hint', 'They ride it along the group’s route in its formation; the rest walk with it. Placed in a scene, it stands a few metres behind the group, its riders on it.'));
  }
  function drawBehaviour(to) {
    const B = G.behaviour;
    to.append(field('Behaviour', select(Object.entries(BEHAVIOURS), B.mode, (v) => ((B.mode = v), B.layers = layersForMode(v, B), Object.assign(B, normalizeGroup(G).behaviour), touch(), draw()), 'grpMode')));
    drawBehaviourLayers(to);
    drawBehaviourRigs(to);
    drawBehaviourCues(to);
    to.append(check('Follow the leader', B.follow, (v) => { B.follow = v; const q = B.layers?.find((x) => x.type === 'follow'); if (q) q.on = v; touch(); }, 'grpFollow'));
    to.append(check('Flee from threats', B.flee.on, (v) => { B.flee.on = v; const q = B.layers?.find((x) => x.type === 'flee'); if (q) q.on = v; touch(); draw(); }, 'grpFlee'));
    if (B.flee.on) {
      to.append(slider('Flee: alarmed at (m)', B.flee.at, 1, 120, 1, (v) => { B.flee.at = v; const q = B.layers?.find((x) => x.type === 'flee'); if (q) q.params.at = v; touch(); }));
      to.append(slider('Flee: calm again at (m)', B.flee.to, 2, 200, 1, (v) => { B.flee.to = v; const q = B.layers?.find((x) => x.type === 'flee'); if (q) q.params.to = v; touch(); }));
    }
    // its morale (ai/groupMorale.js): what brings it down, where it breaks and flees, where it rallies
    const Mo = B.morale;
    to.append(check('Morale (they break and flee when it falls)', Mo.on, (v) => { Mo.on = v; const q = B.layers?.find((x) => x.type === 'morale'); if (q) q.on = v; touch(); draw(); }, 'grpMorale'));
    if (Mo.on) {
      const pc = (v) => Math.round(v * 100);
      to.append(slider('Morale at the start (%)', pc(Mo.start), 5, 100, 5, (v) => ((Mo.start = v / 100), touch()), 'grpMoraleStart'));
      to.append(slider('Breaks and flees below (%)', pc(Mo.breakAt), 0, 90, 5, (v) => ((Mo.breakAt = v / 100), (Mo.rallyAt = Math.max(Mo.rallyAt, Mo.breakAt + 0.05)), touch(), draw()), 'grpMoraleBreak'));
      to.append(slider('Rallies again at (%)', pc(Mo.rallyAt), 5, 100, 5, (v) => ((Mo.rallyAt = Math.max(v / 100, Mo.breakAt + 0.05)), touch()), 'grpMoraleRally'));
      to.append(slider('Comes back when quiet (% a minute)', Math.round(Mo.recover * 6000), 0, 120, 1, (v) => ((Mo.recover = v / 6000), touch()), 'grpMoraleRecover'));
      to.append(mk('div', 'sub', 'What brings it down (× its weight: 0 not at all, 1 as usual)'));
      const BASE = { losses: 0.6, leaderDown: 0.25, outnumbered: 0.03, underFire: 0.04, blasts: 0.08 };
      for (const [c, label] of Object.entries(MORALE_CAUSES)) to.append(slider(label, +(Mo.k[c] / BASE[c]).toFixed(2), 0, 3, 0.05, (v) => ((Mo.k[c] = +(v * BASE[c]).toFixed(3)), touch()), `grpMoraleK-${c}`));
    }
    if (B.mode === 'tactics' || B.mode === 'crew' || B.mode === 'patrol') {
      to.append(mk('div', 'lab', 'Tactics: what the team has drilled together (its skill tree as a group)'));
      for (const D of Object.values(SQUAD_TREE)) {
        to.append(mk('div', 'sub', `${D.label} (${Object.keys(D.nodes).filter((id) => B.tactics?.includes(id)).length} of ${Object.keys(D.nodes).length})`));
        const grid = mk('div', 'grid');
        for (const [id, N] of Object.entries(D.nodes)) {
          const on = !!B.tactics?.includes(id);
          const c = btn(N.label, () => {
            const t = B.tactics ?? [];
            B.tactics = on ? t.filter((q) => q !== id) : [...t, id, ...(N.requires ?? []).filter((q) => !t.includes(q))];
            touch();
            draw();
          }, `tier ${N.tier}${N.requires?.length ? ` · needs ${N.requires.join(', ')}` : ''}`, on ? 'on' : '');
          c.dataset.tactic = id;
          grid.append(c);
        }
        to.append(grid);
      }
    }
    if (B.mode === 'tactics') {
      to.append(slider('Threat X (m from the group)', B.threat[0], -60, 60, 0.5, (v) => ((B.threat[0] = v), touch())));
      to.append(slider('Threat Z (m)', B.threat[1], -60, 60, 0.5, (v) => ((B.threat[1] = v), touch())));
    }
    if (B.mode === 'crew') to.append(field('Vehicle', select(Object.keys(SQUAD_VEHICLES).map((k) => [k, k]), B.vehicle, (v) => ((B.vehicle = v), touch()), 'grpVehicle')));
    if (GROUP_KINDS[G.kind].cat === 'units' && B.mode !== 'drill' && !B.vessel) drawRide(to);
    if (B.mode === 'patrol') {
      to.append(mk('div', 'lab', 'Route (m from the group; a post: they wait and look round)'));
      to.append(field('Order', select([['loop', 'loop'], ['back and forth', 'back and forth'], ['one way', 'one way']], B.order, (v) => ((B.order = v), touch()))));
      const R = B.route;
      R.forEach((q, k) => {
        const r = mk('div', 'row');
        r.dataset.point = String(k);
        r.append(
          mk('span', null, `${k + 1}.`),
          num(q.x, -200, 200, 0.5, (v) => ((q.x = v), touch())),
          num(q.z, -200, 200, 0.5, (v) => ((q.z = v), touch())),
          num(q.wait, 0, 600, 1, (v) => ((q.wait = v), touch())),
          check('post', q.post, (v) => ((v ? (q.post = true) : delete q.post), touch())),
          btn('✕', () => (R.splice(k, 1), touch(), draw()), 'Take the point out', 'x'),
        );
        to.append(r);
      });
      to.append(btn('+ Point', () => {
        const l = R.at(-1) ?? { x: 0, z: 0 };
        R.push({ x: l.x + 8, z: l.z, wait: 0 });
        touch();
        draw();
      }, 'A point after the last', '', 'grpAddPoint'));
      to.append(mk('p', 'hint', 'Placed in a scene, the route is the object’s patrol path: drawn and edited in Edit world with ◇ Patrols.'));
    }
    if (B.mode === 'flock') {
      to.append(mk('div', 'lab', 'Flocking'));
      for (const [k, label] of [['separation', 'Separation'], ['alignment', 'Alignment'], ['cohesion', 'Cohesion'], ['wander', 'Wander (towards a target in the home area)']]) to.append(slider(label, B.flock[k], 0, 3, 0.05, (v) => { B.flock[k] = v; const q = B.layers?.find((x) => x.type === 'flock'); if (q) q.params[k] = v; touch(); }, `grpFlock-${k}`));
      to.append(slider('Speed (m/s)', B.flock.speed, 0.2, 20, 0.1, (v) => { B.flock.speed = v; const q = B.layers?.find((x) => x.type === 'flock'); if (q) q.params.speed = v; touch(); }));
    }
    if (B.mode === 'graze' || B.mode === 'follow') {
      to.append(mk('div', 'lab', B.mode === 'graze' ? 'Grazing and moving on' : 'The leader wanders'));
      to.append(slider('Move on after (s)', B.graze.moveOn, 2, 300, 1, (v) => { B.graze.moveOn = v; const q = B.layers?.find((x) => x.type === 'graze'); if (q) q.params.moveOn = v; touch(); }));
      if (B.mode === 'graze') to.append(slider('Grazing pace (m/s)', B.graze.speed, 0.05, 3, 0.05, (v) => { B.graze.speed = v; const q = B.layers?.find((x) => x.type === 'graze'); if (q) q.params.speed = v; touch(); }));
    }
  }

  function drawHome(to) {
    const H = G.home;
    // round it, or a place in the world: a terrain ◩ area of the scene (ai/placeAreas.js, FEAT-232)
    const places = o.sceneAreas?.() ?? [];
    to.append(field('Home', select([['round', 'Round it (where it is placed)'], ['place', 'A place in the world']], H.area ? 'place' : 'round', (v) => {
      if (v === 'round') delete H.area;
      else H.area = places[0]?.ref || 'Home';
      touch();
      draw();
    }, 'grpHomeKind')));
    if (H.area) {
      const opts = places.map((P) => [P.ref, `◩ ${P.name} (${P.terrain})`]);
      if (!places.some((P) => P.ref === H.area || P.name === H.area)) opts.unshift([H.area, `${H.area}${places.length ? ': not in this scene' : ''}`]);
      to.append(field('The place', select(opts, H.area, (v) => ((H.area = v), touch(), draw()), 'grpHomeArea')));
      to.append(mk('p', 'hint', places.length ? 'The scene’s terrain areas (Edit world’s scene). Placed, the group keeps to it wherever it stands; several groups may share one. A placed group’s own: Edit world › the group › Patrol › Home.' : 'The scene in Edit world has no terrain areas yet: draw one (⛰ Terrain mode › ◩ Areas › + Place), or type its name later in the placed group’s Home.'));
      if (o.drawPlace) to.append(btn('◩ Draw a place in Terrain mode', () => o.drawPlace(), 'Edit world’s Terrain mode, its ◩ Areas tool: + Place makes an area that changes nothing of the ground', '', 'grpDrawPlace'));
      to.append(mk('div', 'lab', 'Its own area (the ▶ Preview; placed without a place)'));
    }
    to.append(field('Home area', select([['radius', 'A radius round it'], ['polygon', 'A polygon']], H.shape, (v) => {
      if (v === 'polygon' && !(H.points?.length >= 3)) H.points = homePolygon({ r: H.r }).filter((_, k) => k % 3 === 0);
      H.shape = v;
      touch();
      draw();
    }, 'grpHomeShape')));
    if (H.shape === 'radius') to.append(slider('Radius (m)', H.r, 2, 200, 1, (v) => ((H.r = v), touch()), 'grpHomeR'));
    else {
      H.points.forEach((q, k) => {
        const r = mk('div', 'row');
        r.dataset.corner = String(k);
        r.append(mk('span', null, `${k + 1}.`), num(q[0], -400, 400, 0.5, (v) => ((q[0] = v), touch())), num(q[1], -400, 400, 0.5, (v) => ((q[1] = v), touch())), btn('✕', () => (H.points.length > 3 && H.points.splice(k, 1), touch(), draw()), 'Take the corner out', 'x'));
        to.append(r);
      });
      to.append(btn('+ Corner', () => (H.points.push([...(H.points.at(-1) ?? [0, 0])].map((v) => v + 4)), touch(), draw()), '', '', 'grpAddCorner'));
    }
    to.append(mk('p', 'hint', 'They keep to it: a flock wheels back into it, a herd’s goal is in it, a leader wanders it. Placed, it is round where the group stands, and turns with it.'));
  }

  function drawPlace(to) {
    to.append(mk('p', null, `${GROUP_KINDS[G.kind].icon} ${G.name}: ${describeGroup(G, agents())}.`));
    const go = btn('＋ Place in the scene', () => o.place?.(G), 'Into the scene in Edit world, where the view looks, as one object (its members in formation, its behaviour kept)', 'big', 'grpPlace');
    to.append(go);
    to.append(mk('p', 'hint', `In Edit world: + Add › From Groups too. The Story names it: "${G.name}" (a condition: the group's members down, or seen).`));
    to.append(mk('div', 'lab', 'The library'));
    // (in the editor: its files, editor/libraryFileMenu.js, as the File menu's Export and Import: PLAN3 FW)
    const F = o.files;
    to.append(btn('⤓ Export file', () => (F ? F.exportItems('group', G.name) : o.exportJson?.(exportGroups([G], agents()), `${G.name}.group.json`)), 'This group as its .group.json file (with its agents)', '', 'grpExport'));
    to.append(btn('⤓ Export all', () => (F ? F.exportItems('group', null) : o.exportJson?.(exportGroups(groups(), agents()), 'groups.json')), 'Every group of the library', '', 'grpExportAll'));
    to.append(btn('⤒ Import…', () => F ? F.importPick('group') : o.importJson?.((text) => {
      lib = groups();
      const added = importGroups(lib, text);
      o.save?.(lib);
      if (added[0]) pick(added[0].id);
      return added;
    }), 'Groups from a JSON file into the library', '', 'grpImport'));
  }

  function draw() {
    for (const [k, b] of Object.entries(tabBtns)) {
      b.classList.toggle('on', k === active);
      b.setAttribute('aria-pressed', String(k === active));
    }
    root.dataset.section = active;
    drawList();
    props.replaceChildren();
    strip.hidden = active !== 'behaviour' || !G;
    flowBox.hidden = active !== 'behaviour' || !G;
    if (!flowBox.hidden) flow.show();
    if (!G) return;
    const panel = mk('div', 'panel');
    panel.dataset.section = active;
    panel.append(mk('div', 'lab', GROUP_SECTIONS.find((s) => s[0] === active)[1]));
    ({ members: drawMembers, behaviour: drawBehaviour, place: drawPlace })[active](panel);
    props.append(panel);
    if (UX.foldGroups.showIn.includes(active)) drawFolds(props);
  }
  const FOLD_DRAW = { formation: (to) => drawFormation(to), home: (to) => drawHome(to) };
  /**
   * The right pane's foldable groups under the section's panel (WP-GROUPSUX: Formation, Home area): each a heading that
   * folds its body (ui/tree.js foldHeadings), its fold remembered under the rules' foldKey; folded at the start as the
   * rules' folded says. Kept plain (a heading and a body each) so more groups slot in (WP-GROUPFLOW).
   */
  function drawFolds(to) {
    for (const [k, label, title] of GROUP_FOLDS) {
      const box = mk('div', 'grp-fold');
      box.dataset.group = k;
      const h = mk('h4', 'grp-fold-head', label);
      h.dataset.fold = k;
      h.dataset.id = `grpFold-${k}`;
      h.title = `${title} (a click folds or unfolds it)`;
      const body = mk('div', 'grp-fold-body');
      body.dataset.section = k;
      FOLD_DRAW[k](body);
      box.append(h, body);
      to.append(box);
      foldHeadings(box, UX.foldGroups.foldKey, { heading: 'h4', folded: !!UX.foldGroups.folded[k] });
    }
  }
  /** A foldable group of the right pane folded or unfolded (remembered); unfolded, shown in a section that has it. */
  function fold(k, folded = false) {
    if (!GROUP_FOLDS.some((f) => f[0] === k)) return false;
    setFold(UX.foldGroups.foldKey, k, !!folded);
    if (!folded && !UX.foldGroups.showIn.includes(active)) return section(UX.foldGroups.showIn[0]), true;
    draw();
    return true;
  }

  // the strip: the preview's transport (the Behaviour section's)
  const play = btn('▶ Preview', () => o.preview?.play?.(), 'Play the behaviour in a small area', '', 'grpPlay');
  const pause = btn('⏸', () => o.preview?.pause?.(), 'Pause', '', 'grpPause');
  const reset = btn('↺ Reset', () => o.preview?.reset?.(), 'Back in formation', '', 'grpReset');
  const threat = btn('⚠ Threat', () => o.preview?.threat?.(), 'A threat comes near them (do they flee?)', '', 'grpThreat');
  // (its morale in the preview, as it goes: ai/groupMorale.js)
  const moraleRead = mk('span', 'readout', '');
  moraleRead.dataset.id = 'grpMoraleRead';
  strip.append(play, pause, reset, threat, moraleRead);

  /* ---------------- WP-GROUPFLOW: the behaviour graph and the arena ---------------- */
  const flow = mountFlowEditor(flowBox, {
    flow: () => (G ? flowOf(G) : null),
    // (one undo step a change of the graph: the group before it kept)
    commit: (F, why, arena = null) => {
      if (!G) return;
      snap();
      G.behaviour.graph = F;
      // (WP-GROUPGRAPH1: a squad drill copied: its arena too when the group has none of its own; the same undo step)
      if (arena?.obstacles?.length && !G.arena?.obstacles?.length) G.arena = JSON.parse(JSON.stringify(arena));
      touch();
      o.onFlow?.(G, why);
    },
    lists: { behaviours: ['layers', ...Object.keys(BEHAVIOURS)], formations: Object.keys(FORMATIONS), cues: CUE_EVENTS },
    // (a city's graph shown read-only: the stage's preview plays it)
    onPreset: (id) => {
      // (WP-GROUPGRAPH1: a squad drill shown plays in its own arena: the palette, which puts things in the group's, is off meanwhile)
      const own = !FLOW_PRESETS[id]?.arena;
      for (const b of Object.values(arenaBtns)) b.disabled = !own;
      if (!own) setArenaTool(null);
      o.onFlowPreset?.(id);
    },
    // (WP-GROUPFLOW2) the running world, for 👁 Watch
    world: () => o.world?.() ?? null,
    groupId: () => G?.id ?? null,
  });
  let arenaTool = null; // (the palette's kind picked: the next click on the arena's ground puts one there)
  let arenaPicked = null; // (an obstacle picked: ✕ or Delete takes it out)
  const arenaBtns = {};
  const arenaBar = mk('span', 'grp-arenaBar');
  arenaBar.dataset.id = 'grpArenaBar';
  arenaBar.append(mk('span', 'readout', 'Arena:'));
  for (const [k, K] of Object.entries(ARENA_KINDS)) {
    const b = btn(`${K.icon} ${K.label}`, () => setArenaTool(arenaTool === k ? null : k), `${K.label}: click, then click the arena’s ground to put one there (drag one to move it; right-drag turns it)`, '', `grpArena-${k}`);
    arenaBtns[k] = b;
    arenaBar.append(b);
  }
  const arenaDel = btn('✕', () => arenaPicked && editArena((A) => removeObstacle(A, arenaPicked), 'remove'), 'Take the obstacle picked out (Delete)', '', 'grpArenaDel');
  arenaBar.append(arenaDel);
  strip.append(arenaBar);
  function setArenaTool(k) {
    arenaTool = k && ARENA_KINDS[k] ? k : null;
    for (const [q, b] of Object.entries(arenaBtns)) b.classList.toggle('on', q === arenaTool);
    o.onArenaTool?.(arenaTool);
  }
  /** The arena changed by fn(A) (one undo step), saved with the group (its test arena, not a scene). → fn's answer. */
  function editArena(fn, why = 'arena') {
    if (!G) return null;
    snap();
    G.arena = JSON.parse(JSON.stringify(G.arena ?? { obstacles: [] }));
    const r = fn(G.arena);
    if (why === 'remove') arenaPicked = null;
    touch();
    o.onArena?.(G, why);
    return r;
  }
  const onArenaKey = (e) => {
    if (active !== 'behaviour' || !arenaPicked || typing(e.target) || root.hidden) return;
    const k = e.code ?? e.key;
    if (k === 'Delete' && editArena((A) => removeObstacle(A, arenaPicked), 'remove')) e.preventDefault?.();
  };
  globalThis.addEventListener?.('keydown', onArenaKey);

  function section(k) {
    // (the old sections Formation and Home area, WP-GROUPSUX: their foldable group unfolded in the right pane instead)
    if (GROUP_FOLDS.some((f) => f[0] === k)) {
      fold(k, false);
      props.querySelector?.(`[data-id="grpFold-${k}"]`)?.scrollIntoView?.({ block: 'start' });
      return;
    }
    if (!GROUP_SECTIONS.some((s) => s[0] === k)) return;
    active = k;
    // (the overlays opened in a section are shown with it only: ui/overlay.js)
    setOverlaySection('groups', k);
    draw();
    o.onSection?.(k);
  }
  function pick(id) {
    lib = groups();
    const g = findGroup(lib, id);
    if (!g) {
      // (said, not passed over in silence: the group shown is still the one before; WP-FIX13)
      notFound(id);
      return null;
    }
    G = normalizeGroup(JSON.parse(JSON.stringify(g)));
    status.text = '';
    status.scene = null;
    draw();
    o.onGroup?.(G);
    o.onChange?.(G);
    return G;
  }
  /** A name that is no group of the library: said in the status, and, a scene's (fightYard), a link to it. → when looked up. */
  let looked = Promise.resolve(null);
  function notFound(id) {
    status.text = `⚠ No group “${id}” in the library${G ? `: “${G.name}” shown` : ''}`;
    status.scene = null;
    draw();
    looked = sceneNamed(id).then((S) => {
      if (!S || !status.text.includes(`“${id}”`)) return null;
      status.scene = G ? null : S;
      status.text = `⚠ “${id}” is a scene, not a group${G ? `: “${G.name}” shown; ?project=${S.id} opens it` : ''}`;
      listKey = '';
      drawList();
      return S;
    });
    return looked;
  }
  if (linked && !G) notFound(o.link);
  draw();
  // (WP-GROUPGRAPH1: a link's section and graph: ?mode=groups&group=preset-fireteam&section=behaviour&flow=assault)
  if (linked && G) {
    const q = new URLSearchParams(globalThis.location?.search ?? '');
    if (q.get('section')) section(q.get('section'));
    if (q.get('flow') && FLOW_PRESETS[q.get('flow')]) flow.preset(q.get('flow'));
  }
  return {
    /** (the tests) the last name not found looked up among the scenes: → its scene or null. */
    looked: () => looked,
    el: { list, props, strip, tabs, flow: flowBox },
    sections: GROUP_SECTIONS.map((s) => s[0]),
    section,
    /** (WP-GROUPSUX) the right pane's foldable groups: their keys; one folded or unfolded (remembered). */
    folds: GROUP_FOLDS.map((f) => f[0]),
    fold,
    /** (WP-GROUPSUX) the Add members picker under the members' list: opened, closed, whether open. */
    openPicker: () => openPicker(true),
    closePicker: () => openPicker(false),
    pickerOpen: () => pickerOpen,
    /** (WP-GROUPSUX) the group's right-click menu at e's point (the stage's, the list's); j: the member under it, if any. */
    contextMenu: (e, j = null) => groupMenu(e, j),
    active: () => active,
    select: pick,
    group: () => G,
    reload: () => (G ? pick(G.id) : ((lib = groups()), (G = lib[0] ?? null), draw(), G)),
    flush: () => (clearTimeout(saveT), G && touch(true)),
    /** (the stage, the tests) a member added (at [x, z]: the nearest place), taken out; what is being dragged in (from a drop event). */
    addMember,
    removeMember,
    swapMembers,
    pickMember,
    memberMenu: (e, j) => memberMenu(e, j, memberList(G, agents()).length),
    picked: () => picked,
    dragging: (e) => (e ? takeDrag(e) : dragged),
    undo: () => back(U, R),
    redo: () => back(R, U),
    /** (WP-GROUPFLOW) the behaviour graph's editor; the arena: its palette's kind, a change (one undo step), the one picked. */
    flow,
    arenaTool: () => arenaTool,
    setArenaTool,
    arena: editArena,
    addObstacle: (kind, x, z, yaw = 0) => editArena((A) => addObstacle(A, kind, x, z, yaw), 'add'),
    moveObstacle: (id, x, z, yaw) => editArena((A) => moveObstacle(A, id, x, z, yaw), 'move'),
    removeObstacle: (id) => editArena((A) => removeObstacle(A, id), 'remove'),
    arenaPick: (id) => ((arenaPicked = id ?? null), arenaDel.classList.toggle('on', !!arenaPicked), arenaPicked),
    arenaPicked: () => arenaPicked,
    dispose: () => (globalThis.removeEventListener?.('keydown', onKey), globalThis.removeEventListener?.('keydown', onArenaKey), flow.dispose()),
  };
}

/**
 * "+ New group…" (the top bar's 👥 Groups picker): its name, its kind, what it starts from (blank, a
 * preset of that kind, a copy of one in the library). Created in the library and saved; onCreate(G).
 */
export function openNewGroup(lib, { onCreate, save = null, host = null } = {}) {
  const S = { name: '', kind: 'squad', from: 'p:preset-fireteam' };
  return openOverlay({
    title: 'New group',
    subtitle: 'Its name, its kind, and what it starts from (then made in 👥 Groups: members, formation, behaviour, home area)',
    host,
    section: null,
    mount: (body, close) => {
      const draw = () => {
        body.replaceChildren();
        const f = (label, input) => {
          const r = mk('label', 'ov-field');
          r.append(mk('span', null, label), input);
          body.append(r);
        };
        const t = mk('input');
        t.type = 'text';
        t.value = S.name;
        t.placeholder = 'Gate guards, the north herd, the starlings…';
        t.dataset.id = 'ngName';
        t.addEventListener('input', () => (S.name = t.value));
        f('1. Name', t);
        const opts = [];
        for (const [cat, label] of Object.entries(GROUP_CATS)) for (const [k, K] of Object.entries(GROUP_KINDS)) if (K.cat === cat) opts.push([k, `${K.icon} ${K.label} (${label.toLowerCase()})`]);
        f('2. Kind', select(opts, S.kind, (v) => ((S.kind = v), (S.from = groupTemplatesFor(lib, v)[1]?.[0] ?? ''), draw()), 'ngKind'));
        f('3. Start from', select(groupTemplatesFor(lib, S.kind), S.from, (v) => (S.from = v), 'ngFrom'));
        const go = mk('button', 'ov-btn main', 'Create');
        go.dataset.id = 'ngCreate';
        go.addEventListener('click', () => {
          const g = newGroup(lib, { name: S.name.trim(), kind: S.kind, from: S.from });
          save?.(lib);
          close();
          onCreate?.(g);
        });
        body.append(go);
      };
      draw();
    },
  });
}
