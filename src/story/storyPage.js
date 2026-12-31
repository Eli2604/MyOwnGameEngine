import { saveFile } from '../ui/saveFile.js';
import { NODE_KINDS, EVENTS, MOVIES, AGENT_STATES, newStory, addNode, nodeOf, storylines, loadStories, saveStories, normalizeNodes } from './story.js';
import { newConversation, endingsOf, replyOf, ATTITUDES } from './dialogue.js';
import { exampleStories } from './examples.js';
import { loadGroups } from '../ai/groups.js';
import { libraryEntries } from '../objects/modelLibrary.js';
import { TRAINING_PLACES, TRAIN, trainForm, trainOfForm } from '../ai/training.js';
import { DISCIPLINES } from '../ai/skills.js';
import { openContextMenu, closeContextMenu, contextMenuOpen } from '../ui/contextMenu.js';
import { registerPane, typing } from '../ui/panes.js';
import { mountTree, treeTools } from '../ui/tree.js';
import { storyHistory, connectNodes, copyNodes, pasteNodes, duplicateNodes, deleteSelection, reverseEdge, setStart, fitView, zoomView, panView, nodesInBox } from './boardOps.js';
import { fail, askText, notify } from '../ui/dialogs.js';
import { registerFactionsPane } from './factionsPane.js';
import { loadFactions, RELATIONS } from '../ai/factions.js';

/**
 * The Story mode (PLAN3 AA): the storylines drawn as a graph, edited here, run in Play.
 *
 *  - Nodes (drag them; Shift/Ctrl-click: more than one): the start, scenes (a scenario to play, a
 *    place in it), moments (what happens in one), talks, movies (the intro or another film, or a sequence
 *    of the place's 🎬 Movie: the story waits till it ends or is skipped; skippable or not), endings.
 *    Choices (edges): drag from a node's
 *    ● handle to another node, or right-click a node › Connect from here and click the one it leads to;
 *    each with its condition (an event of the world, so many times, matching a name or a unit; a
 *    place reached; a time in the node; a flag; a counter; a character of the world: dead, down, asleep, alive,
 *    alerted, fled, joined (the statuses of story/agentStatus.js, also read by the face rig and the
 *    plain figure); that you talked to a character; or all / any / not of these as JSON),
 *    what it sets (flags, counters) and what the game does (load a scene, show a message, put or
 *    take an object, set a character's attitude, train, nature…).
 *  - The board's menus (PLAN3 FY, ui/contextMenu.js): right-click the board (add a scene, moment,
 *    ending, talk or movie there; paste; select all; fit; the conversations; undo, redo), a node (connect
 *    from here, edit, duplicate, delete, set as start, play from here), a choice (edit its condition
 *    and effects, reverse, delete). Keys (not while typing): Delete / Backspace the selection, Ctrl+D
 *    duplicate, Ctrl+A all, Ctrl+C / Ctrl+V, Esc (a connection left), Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z):
 *    undo, redo, one step per action (story/boardOps.js).
 *  - ▶ Play story / ▶ Run: from its start in Play, the world's events fed through it (main.js); the
 *    path taken lit up here, kept as a playthrough (the list beside it).
 *  - Talk nodes: a conversation with an agent; 💬 Conversations (the board's menu, the side panel)
 *    edits the dialogue trees (story/conversationEditor.js, in an overlay): lines, the player's replies,
 *    their conditions and effects, a preview. A choice can wait on a reply said or a conversation
 *    ended (at a line).
 *  - The stories kept in the browser (an empty library starts with the castle gate: story/
 *    examples.js); ⤓ / ⤒ export and import one as JSON. The top bar keeps the story's file actions
 *    only (New, Export, Import, Run); the side panel folds to a tab (ui/panes.js).
 *
 * mountStory(root, { scenes: [[key, name]], play(story, at?), run() → the current run or null, onExit })
 */
export function mountStory(root, o = {}) {
  root.classList.add('story');
  root.innerHTML = `<style>
.story{position:absolute;inset:0;display:flex;background:#121418;color:#e6e6e6;font:13px/1.4 system-ui,sans-serif}
.story .st-main{flex:1;display:flex;flex-direction:column;min-width:0}
.story .st-bar{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;border-bottom:1px solid #2a2e35;align-items:center}
.story button,.story select,.story input,.story textarea{background:#23262c;color:#e6e6e6;border:1px solid #3a3f48;border-radius:6px;padding:5px 8px;font:inherit}
.story button.on{background:var(--accent);border-color:var(--accent);color:#fff}
.story .st-board{position:relative;flex:1;min-height:0;display:flex}
.story svg{flex:1;width:100%;min-height:0;cursor:default;outline:none;background:radial-gradient(#1a1d22 1px,transparent 1px) 0 0/22px 22px;user-select:none}
.story .hint{color:#9aa0a6}
.story .st-hint{position:absolute;left:10px;bottom:8px;color:#8a9098;font-size:11.5px;pointer-events:none;background:rgba(18,20,24,.8);padding:3px 8px;border-radius:5px}
.story .st-hint.connecting{color:#fff;background:color-mix(in srgb,var(--accent) 85%,transparent)}
.story .st-side{position:relative;width:320px;border-left:1px solid #2a2e35;padding:10px;overflow:auto;box-sizing:border-box}
.story .st-side h3{margin:4px 0 8px;font-size:14px;padding-right:22px}
.story .st-side label{display:block;margin:6px 0 2px;color:#9aa0a6;font-size:12px}
.story .st-side input,.story .st-side select,.story .st-side textarea{width:100%;box-sizing:border-box}
.story .st-side .ftree button.tlabel{background:none;border:0;border-radius:4px;padding:3px 6px;text-align:left;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.story .st-side .ftree button.tlabel:hover{background:#23262c}
.story .st-side .ftree button.tlabel.on{background:rgba(232,103,58,.3)}
.story .st-side .ftree .tag{margin-left:6px;color:#9aa0a6;font-size:11px}
.story .st-node rect.box{rx:10;stroke-width:2}
.story .st-node text{fill:#eee;font-size:12px;pointer-events:none}
.story .st-node.sel rect.box{stroke:#ffb38a}
.story .st-node .st-port{fill:var(--accent);stroke:#121418;stroke-width:2;opacity:0;cursor:crosshair;transition:opacity .12s}
.story .st-node:hover .st-port,.story .st-node.sel .st-port{opacity:1}
.story .st-node.target rect.box{stroke:#ffd166;stroke-width:3}
.story .st-edge path{fill:none;stroke:#6b7280;stroke-width:2}
.story .st-edge.sel path,.story .st-edge.lit path{stroke:var(--accent)}
.story .st-edge:hover path.line{stroke:#9aa3b0}
.story .st-edge text{fill:#aab;font-size:11px}
.story .st-ghost{fill:none;stroke:var(--accent);stroke-width:2;stroke-dasharray:6 4;pointer-events:none}
.story .st-runs div{display:flex;gap:6px;align-items:center;margin:3px 0}
.story .st-zoom{position:absolute;right:10px;bottom:8px;display:flex;gap:2px;align-items:center;background:rgba(18,20,24,.85);border:1px solid #2a2e35;border-radius:7px;padding:2px}
.story .st-zoom button{padding:2px 8px;border:0;background:none;min-width:26px}
.story .st-zoom button:hover{background:#2c3038}
.story .st-zoom .pct{min-width:48px;text-align:center;color:#9aa0a6;font-size:11.5px}
.story .st-mini{position:absolute;right:10px;bottom:44px;width:170px;height:106px;background:rgba(18,20,24,.88);border:1px solid #2a2e35;border-radius:6px;cursor:pointer}
.story .st-mini rect.n{fill:#6b7280}
.story .st-mini rect.v{fill:color-mix(in srgb,var(--accent) 12%,transparent);stroke:var(--accent);stroke-width:1.5;vector-effect:non-scaling-stroke}
.story .st-band{fill:color-mix(in srgb,var(--accent) 12%,transparent);stroke:var(--accent);stroke-width:1;stroke-dasharray:4 3;vector-effect:non-scaling-stroke;pointer-events:none}
.story svg.panning{cursor:grabbing}
.story svg.space{cursor:grab}
</style>
<div class="st-main"><div class="st-bar" data-s="bar"></div><div class="st-board"><svg data-s="svg" tabindex="0"></svg><div class="st-hint" data-s="hint"></div><svg class="st-mini" data-s="mini" hidden></svg><div class="st-zoom" data-s="zoom"></div></div></div><div class="st-side" data-s="side"></div><div class="st-side" data-s="fac"></div>`;
  const $ = (k) => root.querySelector(`[data-s="${k}"]`);
  const svg = $('svg');
  const NS = 'http://www.w3.org/2000/svg';
  let stories = loadStories();
  // (the examples: all of them in an empty library; one added since, offered once to a library that has stories of its own)
  {
    const OFFERED = 'fireSim.storyExamples';
    let offered = [];
    try {
      offered = JSON.parse(localStorage.getItem(OFFERED) ?? '[]');
    } catch {
      offered = [];
    }
    const fresh = !stories.length;
    for (const ex of exampleStories()) if ((fresh || !offered.includes(ex.name)) && !stories.some((q) => q.name === ex.name)) stories.push(ex);
    try {
      localStorage.setItem(OFFERED, JSON.stringify(exampleStories().map((q) => q.name)));
    } catch {
      /* (no storage) */
    }
  }
  for (const s of stories) s.conversations ??= [];
  // (the storyline the editor's top bar has selected: editor/topBar.js)
  let S = stories.find((q) => q.id === o.storyId) ?? stories[0];
  let sel = null; // { kind: 'node' | 'edge', id }: the one the side panel edits
  let multi = new Set(); // the nodes selected (Shift/Ctrl-click, Ctrl+A); sel's node among them
  let connect = null; // the node a choice is being drawn from (the node's menu › Connect from here)
  let clip = null; // the nodes copied (Ctrl+C, the node's menu)
  const save = () => saveStories(stories);
  // undo / redo: one history per story (story/boardOps.js), one step per action
  const hists = new Map();
  const hist = () => {
    if (!hists.has(S)) hists.set(S, storyHistory(S));
    return hists.get(S);
  };
  /** An action on the board: the story kept for undo first, then saved and drawn. */
  const act = (fn) => {
    hist().snap();
    const r = fn();
    save();
    draw();
    return r;
  };
  const undo = () => hist().undo() && (resetSel(), save(), draw());
  const redo = () => hist().redo() && (resetSel(), save(), draw());
  const resetSel = () => {
    if (sel?.kind === 'node' && !nodeOf(S, sel.id)) sel = null;
    if (sel?.kind === 'edge' && !S.edges.some((e) => e.id === sel.id)) sel = null;
    multi = new Set([...multi].filter((id) => nodeOf(S, id)));
  };
  const selectNode = (id, add = false) => {
    if (add) {
      if (multi.has(id)) multi.delete(id);
      else multi.add(id);
      sel = multi.size ? { kind: 'node', id: multi.has(id) ? id : [...multi].at(-1) } : null;
    } else {
      multi = new Set([id]);
      sel = { kind: 'node', id };
    }
  };
  const selectedNodes = () => (multi.size ? [...multi] : sel?.kind === 'node' ? [sel.id] : []);
  const RUNS = 'fireSim.storyRuns';
  const runs = () => {
    try {
      return JSON.parse(localStorage.getItem(RUNS) ?? '{}')[S.id] ?? [];
    } catch {
      return [];
    }
  };
  const C = { node: { start: '#3b6e4a', scene: '#2f4f74', moment: '#5b4a7a', talk: '#7a6230', movie: '#2c6a6e', ending: '#7a3b3b' } };
  // 💬 the conversation editor (an overlay), on one of the story's conversations
  const talks = async (id = null) => {
    const [{ openOverlay }, { mountConversations }] = await Promise.all([import('../ui/overlay.js'), import('./conversationEditor.js')]);
    hist().snap();
    openOverlay({ title: '💬 Conversations', subtitle: S.name, wide: true, mount: (body) => mountConversations(body, { story: S, focus: id, save }), onClose: () => (hist().drop(), save(), draw()) });
  };

  // the top bar: the story's file actions only (the board's own actions are in its menus and keys)
  const bar = () => {
    // (in the editor, its tools are in the top bar's second row and its storyline picked in the bar: editor/topBar.js)
    const B = o.toolbar ?? $('bar');
    $('bar').hidden = !!o.toolbar;
    B.replaceChildren();
    const b = (label, fn, title = '', on = false) => {
      const x = document.createElement('button');
      x.textContent = label;
      x.title = title;
      if (on) x.className = 'on';
      x.addEventListener('click', fn);
      B.append(x);
      return x;
    };
    if (!o.toolbar) {
      if (o.onExit) b('← Back to the world', () => o.onExit());
      const pick = document.createElement('select');
      for (const s of stories) pick.add(new Option(s.name, s.id, false, s === S));
      pick.addEventListener('change', () => ((S = stories.find((q) => q.id === pick.value)), (sel = null), (multi = new Set()), draw()));
      B.append(pick);
    }
    b('New story', create);
    if (!o.toolbar) b('▶ Play story', () => o.play?.(S), 'From its start, in Play: the world’s events taken through it');
    // (in the editor: its files, editor/libraryFileMenu.js, as the File menu's: PLAN3 FW)
    b('⤓ Export', () => {
      if (o.files) return o.files.exportItems('story', S.name);
      saveFile(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }), `${S.name.replace(/[^\w-]+/g, '_')}.story.json`).catch(() => {}); // (ui/saveFile.js)
    });
    b('⤒ Import', () => {
      if (o.files) return o.files.importPick('story');
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = '.json';
      i.onchange = async () => {
        try {
          const s = JSON.parse(await i.files[0].text());
          if (!Array.isArray(s.nodes) || !Array.isArray(s.edges)) throw new Error('not a story');
          s.conversations ??= [];
          normalizeNodes(s);
          stories.push(s);
          S = s;
          save();
          draw();
        } catch (e) {
          fail(`Could not read it: ${e.message}`);
        }
      };
      i.click();
    });
    const lines = storylines(S);
    const info = document.createElement('span');
    info.className = 'hint';
    info.textContent = `${S.nodes.length} nodes · ${S.edges.length} choices · ${lines.length} storylines`;
    info.title = 'Right-click the board, a node or a choice for its actions · drag a node’s ● to another to connect · Delete removes · Ctrl+Z undo';
    B.append(info);
    if (o.toolbar) {
      info.className = 'info';
      b('▶ Run', () => o.play?.(S), 'This storyline from its start, in Play: the world’s events taken through it').classList.add('run');
    }
  };
  /** A new storyline, named by you, selected. */
  async function create() {
    const n = await askText('Its name?', 'A story');
    if (n == null) return;
    const s = newStory(n || 'A story');
    stories.push(s);
    S = s;
    sel = null;
    multi = new Set();
    save();
    draw();
  }

  /* ---------------- the board's actions (its menus and keys) ---------------- */
  const W = 150, H = 46;
  /** A point of the window (a mouse's clientX/Y) on the board, in the story's coordinates. */
  const boardAt = (cx, cy) => {
    const m = svg.getScreenCTM?.();
    if (m && svg.createSVGPoint) {
      const p = svg.createSVGPoint();
      p.x = cx;
      p.y = cy;
      const q = p.matrixTransform(m.inverse());
      return { x: Math.round(q.x), y: Math.round(q.y) };
    }
    const r = svg.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    return { x: Math.round((cx - r.left) / fitK), y: Math.round((cy - r.top) / fitK) };
  };
  const addKind = (kind, at = { x: 120 + Math.random() * 400, y: 80 + Math.random() * 300 }) =>
    act(() => {
      const p = { x: Math.round(at.x - W / 2), y: Math.round(at.y - H / 2) };
      let n;
      if (kind === 'talk') {
        S.conversations ??= [];
        if (!S.conversations.length) S.conversations.push(newConversation('A conversation'));
        const c = S.conversations[0];
        n = addNode(S, { kind: 'talk', label: `Talk: ${c.name}`, with: c.with, conversation: c.id, ...p });
      } else n = addNode(S, { kind, label: { scene: 'A scene', moment: 'A moment', ending: 'An ending', movie: 'A movie' }[kind] ?? NODE_KINDS[kind], ...(kind === 'scene' ? { scene: o.scenes?.[0]?.[0] } : {}), ...(kind === 'movie' ? { film: 'intro' } : {}), ...p });
      selectNode(n.id);
      return n;
    });
  const delSel = () => {
    const nodes = selectedNodes().filter((id) => nodeOf(S, id)?.kind !== 'start');
    const edge = sel?.kind === 'edge' ? sel.id : null;
    if (!nodes.length && !edge) return 0;
    const n = act(() => deleteSelection(S, { nodes, edge }));
    sel = null;
    multi = new Set();
    draw();
    return n;
  };
  const dupSel = () => {
    const ids = selectedNodes();
    if (!copyNodes(S, ids).nodes.length) return;
    const made = act(() => duplicateNodes(S, ids));
    multi = new Set(made);
    sel = made.length ? { kind: 'node', id: made[0] } : null;
    draw();
  };
  const copySel = () => {
    const c = copyNodes(S, selectedNodes());
    if (c.nodes.length) clip = c;
  };
  const paste = (at = null) => {
    if (!clip) return;
    const made = act(() => pasteNodes(S, clip, at));
    multi = new Set(made);
    sel = made.length ? { kind: 'node', id: made[0] } : null;
    draw();
  };
  const selectAll = () => {
    multi = new Set(S.nodes.map((n) => n.id));
    sel = S.nodes[0] ? { kind: 'node', id: S.nodes[0].id } : null;
    draw();
  };
  const startConnect = (id) => ((connect = id), draw());
  const finishConnect = (to) => {
    const from = connect;
    connect = null;
    if (!from || from === to) return draw();
    const e = act(() => connectNodes(S, from, to));
    if (e) sel = { kind: 'edge', id: e.id };
    draw();
  };
  const playFrom = (id) => o.play?.(S, id);
  // the menus
  const boardMenu = (ev) => {
    const at = boardAt(ev.clientX, ev.clientY);
    openContextMenu({
      x: ev.clientX,
      y: ev.clientY,
      title: S.name,
      items: [
        { label: '+ Scene here', action: () => addKind('scene', at), title: 'A scenario to play (a place in it)' },
        { label: '+ Moment here', action: () => addKind('moment', at), title: 'What happens in a scene' },
        { label: '+ Ending here', action: () => addKind('ending', at) },
        { label: '+ Talk here', action: () => addKind('talk', at), title: 'A conversation with an agent: open in Play while the story is here' },
        { label: '+ Movie here', action: () => addKind('movie', at), title: 'A movie played here (the intro, another film, a sequence of the place’s 🎬 Movie): the story waits till it ends or is skipped' },
        '-',
        { label: 'Paste', key: 'Ctrl+V', disabled: !clip, action: () => paste(at) },
        { label: 'Select all', key: 'Ctrl+A', action: selectAll },
        { label: 'Zoom to fit', key: '0', action: () => fitBoard() },
        { label: 'Zoom in', key: '+', action: () => zoomBy(1.25) },
        { label: 'Zoom out', key: '−', action: () => zoomBy(0.8) },
        '-',
        { label: '💬 Conversations…', action: () => talks(), title: 'The dialogue trees: lines, replies, their conditions and effects' },
        { label: '↶ Undo', key: 'Ctrl+Z', disabled: !hist().canUndo, action: undo },
        { label: '↷ Redo', key: 'Ctrl+Y', disabled: !hist().canRedo, action: redo },
      ],
    });
  };
  const nodeMenu = (ev, n) => {
    if (!multi.has(n.id)) selectNode(n.id);
    draw();
    const many = multi.size > 1;
    openContextMenu({
      x: ev.clientX,
      y: ev.clientY,
      title: many ? `${multi.size} nodes` : `${NODE_KINDS[n.kind]}: ${n.label}`,
      items: [
        { label: '✚ Connect from here…', disabled: many, action: () => startConnect(n.id), title: 'Then click the node it leads to (or drag from its ● handle)' },
        { label: '✎ Edit', disabled: many, action: () => (selectNode(n.id), draw(), $('side').querySelector('input')?.focus?.()) },
        { label: 'Duplicate', key: 'Ctrl+D', disabled: n.kind === 'start' && !many, action: dupSel },
        { label: 'Copy', key: 'Ctrl+C', disabled: n.kind === 'start' && !many, action: copySel },
        { label: 'Set as start', disabled: many || n.kind === 'start', action: () => act(() => setStart(S, n.id)), title: 'The Start leads here at once (its other choices taken out)' },
        { label: '▶ Play from here', disabled: many || !o.play, action: () => playFrom(n.id), title: 'In Play, the story at this node' },
        n.kind === 'talk' && !many ? { label: '💬 Edit the conversation', action: () => talks(n.conversation) } : null,
        '-',
        { label: many ? `Delete ${multi.size} nodes` : 'Delete', key: 'Del', danger: true, disabled: !many && n.kind === 'start', action: delSel, title: n.kind === 'start' ? 'The start stays' : '' },
      ],
    });
  };
  const edgeMenu = (ev, e) => {
    sel = { kind: 'edge', id: e.id };
    multi = new Set();
    draw();
    openContextMenu({
      x: ev.clientX,
      y: ev.clientY,
      title: `Choice: ${nodeOf(S, e.from)?.label} → ${nodeOf(S, e.to)?.label}`,
      items: [
        { label: '✎ Edit condition and effects', action: () => (draw(), $('side').querySelector('select, input')?.focus?.()) },
        { label: '⇄ Reverse', action: () => act(() => reverseEdge(S, e.id)) },
        '-',
        { label: 'Delete', key: 'Del', danger: true, action: delSel },
      ],
    });
  };
  // the keys (the board's, while it is on the screen; not while typing, nor under an overlay)
  const onKey = (e) => {
    if (root.hidden || !root.isConnected || typing(e.target) || contextMenuOpen()) return;
    if (globalThis.document?.querySelector?.('.ov-back:not([hidden])')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.code ?? e.key;
    let done = true;
    if ((k === 'Delete' || k === 'Backspace') && !mod) done = !!delSel() || !!sel;
    else if (k === 'Escape') {
      if (connect) (connect = null), draw();
      else if (sel || multi.size) (sel = null), (multi = new Set()), draw();
      else done = false;
    } else if (mod && k === 'KeyD') dupSel();
    else if (mod && k === 'KeyA') selectAll();
    else if (mod && k === 'KeyC') done = (copySel(), !!selectedNodes().length);
    else if (mod && k === 'KeyV') paste();
    else if (mod && k === 'KeyZ') e.shiftKey ? redo() : undo();
    else if (mod && k === 'KeyY') redo();
    else if (!mod && (k === 'Equal' || k === 'NumpadAdd' || e.key === '+')) zoomBy(1.25);
    else if (!mod && (k === 'Minus' || k === 'NumpadSubtract' || e.key === '-')) zoomBy(0.8);
    else if (!mod && (k === 'Digit0' || k === 'Numpad0')) fitBoard();
    else done = false;
    if (done) {
      e.preventDefault?.();
      e.stopPropagation?.();
    }
  };
  globalThis.addEventListener?.('keydown', onKey, true);

  const draw = () => {
    bar();
    o.onStory?.(S);
    svg.replaceChildren();
    const run = o.run?.();
    const lit = new Set(run && run.story === S.id ? run.path.map((p) => p.edge) : []);
    const mk = (t, a = {}) => {
      const e = document.createElementNS(NS, t);
      for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
      return e;
    };
    const hint = $('hint');
    hint.className = `st-hint${connect ? ' connecting' : ''}`;
    hint.textContent = connect ? `✚ From ${nodeOf(S, connect)?.label ?? '?'}: click the node it leads to (Esc: none)` : 'Right-click: add, paste, edit · drag a node’s ● to another: a choice · wheel: zoom · drag the board: pan · Shift-drag: select · Del deletes · Ctrl+Z undo';
    // the edges under the nodes: a curve from one's right to the other's left, its label in the middle
    for (const e of S.edges) {
      const a = nodeOf(S, e.from), z = nodeOf(S, e.to);
      if (!a || !z) continue;
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = z.x, y2 = z.y + H / 2;
      const g = mk('g', { class: `st-edge${sel?.id === e.id ? ' sel' : ''}${lit.has(e.id) ? ' lit' : ''}` });
      g.dataset.edge = e.id;
      const dx = Math.max(40, Math.abs(x2 - x1) / 2);
      g.append(mk('path', { class: 'line', d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, 'marker-end': 'url(#arrow)' }));
      const t = mk('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6, 'text-anchor': 'middle' });
      t.textContent = e.label || describe(e.when, S);
      g.append(t);
      // (a wide invisible stroke to click)
      const hit = mk('path', { d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, stroke: 'transparent', 'stroke-width': 12, fill: 'none' });
      hit.style.cursor = 'pointer';
      const tip = mk('title');
      tip.textContent = 'A choice: click to edit its condition and effects · right-click: reverse, delete';
      hit.append(tip);
      hit.addEventListener('mousedown', (ev) => {
        ev.stopPropagation();
        if (ev.button === 2) return;
        sel = { kind: 'edge', id: e.id };
        multi = new Set();
        draw();
      });
      hit.addEventListener('contextmenu', (ev) => (ev.preventDefault(), ev.stopPropagation(), edgeMenu(ev, e)));
      g.append(hit);
      svg.append(g);
    }
    const defs = mk('defs');
    const m = mk('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto' });
    m.append(mk('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#6b7280' }));
    defs.append(m);
    svg.prepend(defs);
    for (const n of S.nodes) {
      const here = run && run.story === S.id && run.at === n.id;
      const on = sel?.id === n.id || multi.has(n.id);
      const g = mk('g', { class: `st-node${on ? ' sel' : ''}`, transform: `translate(${n.x},${n.y})` });
      g.dataset.node = n.id;
      g.append(mk('rect', { class: 'box', width: W, height: H, fill: C.node[n.kind] ?? '#333', stroke: here ? '#ffd166' : '#000', 'stroke-width': here ? 3 : 2 }));
      const t1 = mk('text', { x: 10, y: 18 });
      t1.textContent = n.label;
      const t2 = mk('text', { x: 10, y: 35, style: 'fill:#bbb;font-size:11px' });
      t2.textContent = `${NODE_KINDS[n.kind]}${n.kind === 'talk' ? ` · with ${n.with || 'anyone'}` : ''}${n.kind === 'movie' ? ` · 🎬 ${n.sequence != null ? `sequence ${n.sequence}` : n.film ?? 'intro'}${n.skip === false ? ' · no skip' : ''}` : ''}${n.scene ? ` · ${n.scene}` : ''}${n.place ? ` › ${n.place}` : ''}${here ? ' · you are here' : ''}`;
      const tip = mk('title');
      tip.textContent = `${n.label}: drag to move · drag its ● to another node: a choice · right-click: connect, duplicate, delete, play from here`;
      g.append(tip, t1, t2);
      // the handle: drag from it to another node, a choice between them (not from an ending)
      if (n.kind !== 'ending') {
        const port = mk('circle', { class: 'st-port', cx: W, cy: H / 2, r: 7 });
        port.addEventListener('mousedown', (ev) => {
          if (ev.button !== 0) return;
          ev.stopPropagation();
          ev.preventDefault?.();
          dragConnect(n, ev);
        });
        g.append(port);
      }
      g.style.cursor = 'move';
      g.addEventListener('contextmenu', (ev) => (ev.preventDefault(), ev.stopPropagation(), nodeMenu(ev, n)));
      g.addEventListener('mousedown', (ev) => {
        ev.stopPropagation();
        if (ev.button === 2) return;
        if (connect) return finishConnect(n.id);
        const add = ev.shiftKey || ev.ctrlKey || ev.metaKey;
        if (add) return (selectNode(n.id, true), draw());
        if (!multi.has(n.id)) selectNode(n.id);
        else sel = { kind: 'node', id: n.id };
        // (the selected nodes moved together; one undo step for the drag)
        const moving = [...multi].map((id) => nodeOf(S, id)).filter(Boolean);
        const p0 = [ev.clientX, ev.clientY], q0 = moving.map((q) => [q.x, q.y]);
        const before = JSON.stringify(S.nodes.map((q) => [q.x, q.y]));
        hist().snap();
        const els = moving.map((q) => svg.querySelector(`[data-node="${q.id}"]`));
        const move = (e2) => {
          moving.forEach((q, k) => {
            q.x = Math.round(q0[k][0] + (e2.clientX - p0[0]) / fitK);
            q.y = Math.round(q0[k][1] + (e2.clientY - p0[1]) / fitK);
            els[k]?.setAttribute('transform', `translate(${q.x},${q.y})`);
          });
        };
        const up = () => {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          if (JSON.stringify(S.nodes.map((q) => [q.x, q.y])) === before) hist().drop();
          save();
          draw();
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        side();
        // (selected: lit at once)
        for (const x of svg.querySelectorAll('.st-node')) x.classList.toggle('sel', multi.has(x.dataset.node));
      });
      svg.append(g);
    }
    fitGraph(S, W, H);
    side();
  };
  /** Drag from a node's handle: a dashed line to the mouse; let go over a node: a choice to it. */
  function dragConnect(n, ev) {
    const ghost = document.createElementNS(NS, 'path');
    ghost.setAttribute('class', 'st-ghost');
    svg.append(ghost);
    const x1 = n.x + W, y1 = n.y + H / 2;
    let over = null;
    const nodeAt = (e) => {
      const g = e.target?.closest?.('[data-node]') ?? globalThis.document?.elementFromPoint?.(e.clientX, e.clientY)?.closest?.('[data-node]');
      return g && g.dataset.node !== n.id ? g : null;
    };
    const move = (e) => {
      const p = boardAt(e.clientX, e.clientY);
      const dx = Math.max(40, Math.abs(p.x - x1) / 2);
      ghost.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1} ${p.x - dx},${p.y} ${p.x},${p.y}`);
      const g = nodeAt(e);
      if (g !== over) {
        over?.classList.remove('target');
        over = g;
        over?.classList.add('target');
      }
    };
    const up = (e) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      ghost.remove();
      const g = nodeAt(e);
      if (g) {
        connect = n.id;
        finishConnect(g.dataset.node);
      } else draw();
    };
    move(ev);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }
  // the empty board: dragged, it pans (a click: nothing selected); Shift-dragged, a box selects the
  // nodes it meets (PLAN3 GA); the middle button or Space held: pan anywhere, over the nodes too
  svg.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    if (ev.shiftKey) return boxSelect(ev);
    startPan(ev, true);
  });
  svg.addEventListener(
    'mousedown',
    (ev) => {
      if (ev.button === 1 || (ev.button === 0 && space)) {
        ev.preventDefault?.();
        ev.stopPropagation?.();
        startPan(ev, false);
      }
    },
    true,
  );
  svg.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault?.();
      const r = svg.getBoundingClientRect();
      const d = ev.deltaY * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1);
      // (Shift: the wheel pans across; a trackpad's pinch comes as Ctrl+wheel, small steps: zoomed more per step)
      if (ev.shiftKey && !ev.ctrlKey) return setView(panView(view, -(ev.deltaX || d), 0));
      setView(zoomView(view, Math.exp(-d * (ev.ctrlKey ? 0.01 : 0.0015)), ev.clientX - r.left, ev.clientY - r.top));
    },
    { passive: false },
  );
  // Space held: the board pans under a drag
  // eslint-disable-next-line no-var
  var space = false;
  const onSpace = (e) => {
    if (e.code !== 'Space' || root.hidden || !root.isConnected || typing(e.target)) return;
    if (e.type === 'keydown' && e.target?.tagName === 'BUTTON') return;
    space = e.type === 'keydown';
    svg.classList.toggle('space', space);
    e.preventDefault?.();
  };
  globalThis.addEventListener?.('keydown', onSpace, true);
  globalThis.addEventListener?.('keyup', onSpace, true);
  function startPan(ev, clickClears) {
    const x0 = ev.clientX, y0 = ev.clientY, v0 = { ...view };
    let moved = false;
    const move = (e) => {
      if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 4) return;
      moved = true;
      svg.classList.add('panning');
      setView(panView(v0, e.clientX - x0, e.clientY - y0));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      svg.classList.remove('panning');
      if (moved || !clickClears) return;
      if (connect) connect = null;
      sel = null;
      multi = new Set();
      draw();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }
  /** Shift-drag on the empty board: the nodes the box meets added to the selection. */
  function boxSelect(ev) {
    const a = boardAt(ev.clientX, ev.clientY);
    const band = document.createElementNS(NS, 'rect');
    band.setAttribute('class', 'st-band');
    svg.append(band);
    let b = a;
    const move = (e) => {
      b = boardAt(e.clientX, e.clientY);
      band.setAttribute('x', Math.min(a.x, b.x));
      band.setAttribute('y', Math.min(a.y, b.y));
      band.setAttribute('width', Math.abs(b.x - a.x));
      band.setAttribute('height', Math.abs(b.y - a.y));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      band.remove();
      const ids = nodesInBox(S, { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, W, H);
      for (const id of ids) multi.add(id);
      if (ids.length) sel = { kind: 'node', id: ids[0] };
      draw();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }
  svg.addEventListener('contextmenu', (ev) => (ev.preventDefault(), boardMenu(ev)));
  /**
   * The graph made to fit what the view has free (the side panel takes the right): wider or taller
   * than it, drawn smaller (a viewBox), so no node is cut off under the panel; drags scaled back.
   */
  // (the board's view, PLAN3 GA: fitted until it is zoomed or panned; Zoom to fit, 0, fits it again.
  // Each story keeps its own while the page is open)
  // eslint-disable-next-line no-var
  var fitK = 1, view = { x: 0, y: 0, k: 1 }, autoFit = true;
  // eslint-disable-next-line no-var
  var views = new Map();
  function fitGraph(S, W, H) {
    const cw = svg.clientWidth, ch = svg.clientHeight;
    const kept = views.get(S?.id);
    if (kept) ((view = kept), (autoFit = false));
    else autoFit = true;
    if (autoFit) view = cw && ch && S?.nodes?.length ? fitView(S, cw, ch, W, H) : { x: 0, y: 0, k: 1 };
    applyView();
  }
  function applyView() {
    const cw = svg.clientWidth, ch = svg.clientHeight;
    fitK = view.k;
    if (cw && ch) svg.setAttribute('viewBox', `${view.x} ${view.y} ${cw / view.k} ${ch / view.k}`);
    else svg.removeAttribute('viewBox');
    zoomBar();
    mini();
  }
  /** The view set by a zoom or a pan: kept for this story. */
  function setView(v) {
    view = v;
    autoFit = false;
    if (S) views.set(S.id, v);
    applyView();
  }
  function zoomBy(f) {
    const cw = svg.clientWidth || 800, ch = svg.clientHeight || 600;
    setView(zoomView(view, f, cw / 2, ch / 2));
  }
  function fitBoard() {
    if (S) views.delete(S.id);
    autoFit = true;
    fitGraph(S, W, H);
  }
  function zoomBar() {
    const Z = $('zoom');
    if (!Z) return;
    if (!Z.querySelector('.pct')) {
      const zb = (t, title, f) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = t;
        b.title = title;
        b.addEventListener('click', f);
        return b;
      };
      const pct = document.createElement('span');
      pct.className = 'pct';
      Z.append(zb('−', 'Zoom out (−, the wheel)', () => zoomBy(0.8)), pct, zb('+', 'Zoom in (+, the wheel)', () => zoomBy(1.25)), zb('⤢', 'Zoom to fit (0)', () => fitBoard()));
    }
    Z.querySelector('.pct').textContent = `${Math.round(view.k * 100)}%`;
  }
  /** The minimap: the whole story and the part of it in view (shown once the view is zoomed or panned); a click there: the view there. */
  function mini() {
    const M = $('mini');
    if (!M) return;
    const cw = svg.clientWidth, ch = svg.clientHeight;
    M.hidden = autoFit || !S?.nodes?.length || !cw;
    if (M.hidden) return;
    const vw = cw / view.k, vh = ch / view.k;
    const x0 = Math.min(view.x, ...S.nodes.map((n) => n.x)) - 20, y0 = Math.min(view.y, ...S.nodes.map((n) => n.y)) - 20;
    const x1 = Math.max(view.x + vw, ...S.nodes.map((n) => n.x + W)) + 20, y1 = Math.max(view.y + vh, ...S.nodes.map((n) => n.y + H)) + 20;
    M.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    M.dataset.box = [x0, y0, x1 - x0, y1 - y0].join(',');
    M.replaceChildren();
    const r = (cls, x, y, w, h) => {
      const e = document.createElementNS(NS, 'rect');
      for (const [k, v] of Object.entries({ class: cls, x, y, width: w, height: h, rx: cls === 'n' ? 8 : 4 })) e.setAttribute(k, v);
      M.append(e);
    };
    for (const n of S.nodes) r('n', n.x, n.y, W, H);
    r('v', view.x, view.y, vw, vh);
  }
  $('mini')?.addEventListener('mousedown', (ev) => {
    ev.preventDefault?.();
    ev.stopPropagation?.();
    const M = $('mini');
    const go = (e) => {
      const [bx, by, bw, bh] = (M.dataset.box ?? '0,0,1,1').split(',').map(Number);
      const R = M.getBoundingClientRect();
      // (the minimap's viewBox keeps its aspect: meet, centred)
      const sc = Math.min(R.width / bw, R.height / bh);
      const ox = (R.width - bw * sc) / 2, oy = (R.height - bh * sc) / 2;
      const px = bx + (e.clientX - R.left - ox) / sc, py = by + (e.clientY - R.top - oy) / sc;
      const cw = svg.clientWidth, ch = svg.clientHeight;
      setView({ x: px - cw / view.k / 2, y: py - ch / view.k / 2, k: view.k });
    };
    go(ev);
    const up = () => (window.removeEventListener('mousemove', go), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', go);
    window.addEventListener('mouseup', up);
  });
  const side = () => {
    const P = $('side');
    P.replaceChildren();
    const h = (t) => P.append(Object.assign(document.createElement('h3'), { textContent: t }));
    const field = (label, input) => {
      P.append(Object.assign(document.createElement('label'), { textContent: label }), input);
      return input;
    };
    const text = (v, on) => {
      const i = document.createElement('input');
      i.value = v ?? '';
      i.addEventListener('change', () => (hist().snap(), on(i.value), save(), draw()));
      return i;
    };
    const select = (opts, v, on) => {
      const s = document.createElement('select');
      for (const [k, l] of opts) s.add(new Option(l, k, false, k === v));
      s.addEventListener('change', () => (hist().snap(), on(s.value), save(), draw()));
      return s;
    };
    if (sel?.kind === 'node') {
      const n = nodeOf(S, sel.id);
      if (!n) return;
      h(`${NODE_KINDS[n.kind]}: ${n.label}`);
      field('Name', text(n.label, (v) => (n.label = v)));
      if (n.kind !== 'start') field('Kind', select(Object.entries(NODE_KINDS).filter(([k]) => k !== 'start'), n.kind, (v) => ((n.kind = v), v === 'movie' && n.film == null && n.sequence == null && (n.film = 'intro'))));
      if (n.kind === 'movie') {
        // the movie: a film of the game (story.js MOVIES), or a sequence of the 🎬 Movie of the place he is in (by its name)
        const SEQ = '(seq)';
        const film = n.sequence != null && !n.film ? SEQ : n.film ?? 'intro';
        const opts = Object.entries(MOVIES);
        if (film !== SEQ && !(film in MOVIES)) opts.push([film, film]);
        field('Movie', select([...opts, [SEQ, 'A sequence of the place’s 🎬 Movie…']], film, (v) => {
          if (v === SEQ) (delete n.film, (n.sequence ??= ''));
          else (delete n.sequence, (n.film = v));
        }));
        if (film === SEQ) field('The sequence (its name in the 🎬 Movie panel of the place he is in)', text(n.sequence, (v) => (n.sequence = v)));
        const sk = document.createElement('input');
        sk.type = 'checkbox';
        sk.checked = n.skip !== false;
        sk.addEventListener('change', () => (hist().snap(), sk.checked ? delete n.skip : (n.skip = false), save(), draw()));
        const lab = document.createElement('label');
        lab.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:8px';
        lab.append(sk, 'Can be skipped (Esc, the skip button)');
        P.append(lab);
        const tip = document.createElement('p');
        tip.style.cssText = 'color:#8a9098;font-size:11.5px;margin:6px 0';
        tip.textContent = 'In Play the story waits here while the movie plays, then goes on along this node’s choices (a choice “at once” follows it as soon as it is over).';
        P.append(tip);
      }
      if (n.kind === 'scene') {
        field('Scenario', select(o.scenes ?? [], n.scene, (v) => (n.scene = v)));
        field('Place in it (a zone; empty: its own start)', text(n.place, (v) => (n.place = v || undefined)));
      }
      if (n.kind === 'talk') {
        const CV = S.conversations ?? [];
        field('Conversation', select([['', '—'], ...CV.map((c) => [c.id, c.name])], n.conversation ?? '', (v) => {
          n.conversation = v || undefined;
          const c = CV.find((q) => q.id === v);
          if (c && !n.with) n.with = c.with;
        }));
        field('With (an agent whose name or unit contains it; * anyone)', text(n.with, (v) => (n.with = v || undefined)));
        const ed = document.createElement('button');
        ed.textContent = '💬 Edit the conversation';
        ed.style.marginTop = '8px';
        ed.addEventListener('click', () => talks(n.conversation));
        P.append(ed);
      }
      field('Text (shown when he gets here)', text(n.text, (v) => (n.text = v || undefined)));
    } else if (sel?.kind === 'edge') {
      const e = S.edges.find((q) => q.id === sel.id);
      if (!e) return;
      h(`Choice: ${nodeOf(S, e.from)?.label} → ${nodeOf(S, e.to)?.label}`);
      field('Its name', text(e.label, (v) => (e.label = v)));
      const kind = e.when.event ? 'event' : e.when.reach ? 'reach' : e.when.time != null ? 'time' : e.when.flag ? 'flag' : e.when.counter ? 'counter' : e.when.said ? 'said' : e.when.talked ? 'talked' : e.when.item ? 'item' : e.when.group ? 'group' : e.when.object ? 'object' : e.when.agent ? 'agent' : e.when.met ? 'met' : Object.keys(e.when).length ? 'json' : 'now';
      const CV = S.conversations ?? [];
      field('When', select([['now', 'At once'], ['event', 'An event of the world'], ['reach', 'A place reached'], ['time', 'After a time here'], ['flag', 'A flag set'], ['counter', 'A counter reached'], ['said', 'A reply said (in a conversation)'], ['talked', 'A conversation ended'], ['met', 'Talked to a character'], ['item', 'An item given'], ['group', 'A group (👥 Groups): dead, down, asleep, alerted, fled, joined'], ['object', 'An object (📦 Objects) or an item: there, burning, destroyed, picked up, removed'], ['agent', 'A character: dead, down, asleep, alerted, fled, joined, alive'], ['json', 'All / any / not (JSON)']], kind, (v) => {
        const c0 = CV.find((c) => c.id === nodeOf(S, e.from)?.conversation) ?? CV[0];
        e.when = v === 'event' ? { event: 'enemyDown', count: 1 } : v === 'reach' ? { reach: '' } : v === 'time' ? { time: 60 } : v === 'flag' ? { flag: '', is: true } : v === 'counter' ? { counter: '', atLeast: 1 } : v === 'said' ? { said: c0?.nodes.flatMap((n) => n.replies)[0]?.id ?? '?' } : v === 'talked' ? { talked: c0?.id ?? '?' } : v === 'met' ? { met: '' } : v === 'item' ? { item: '' } : v === 'group' ? { group: loadGroups()[0]?.name ?? '', state: 'down' } : v === 'object' ? { object: libraryEntries()[0]?.name ?? '', state: 'destroyed' } : v === 'agent' ? { agent: '', state: 'dead' } : v === 'json' ? { all: [] } : {};
      }));
      if (kind === 'event') {
        field('Event', select(Object.entries(EVENTS), e.when.event, (v) => (e.when.event = v)));
        field('How many times', text(e.when.count ?? 1, (v) => (e.when.count = Math.max(1, +v || 1))));
        field('Of whom (its name or unit contains; empty: anyone)', text(e.when.match?.name ?? e.when.match?.unit ?? '', (v) => (e.when.match = v ? { name: v } : undefined)));
      } else if (kind === 'reach') field('The place (its key: temple, catacombs…)', text(e.when.reach, (v) => (e.when.reach = v)));
      else if (kind === 'said')
        field('The reply', select(CV.flatMap((c) => c.nodes.flatMap((n) => n.replies.map((r) => [r.id, `${c.name}: “${r.text.slice(0, 50)}”`]))), e.when.said, (v) => (e.when.said = v)));
      else if (kind === 'talked') {
        field('The conversation', select(CV.map((c) => [c.id, c.name]), e.when.talked, (v) => ((e.when.talked = v), delete e.when.ended)));
        const c = CV.find((q) => q.id === e.when.talked);
        field('Ended at', select([['', 'however it ended'], ...(c ? endingsOf(c).map((n) => [n.id, `“${n.text.slice(0, 50)}”`]) : [])], e.when.ended ?? '', (v) => (v ? (e.when.ended = v) : delete e.when.ended)));
      } else if (kind === 'item') field('The item', text(e.when.item, (v) => (e.when.item = v)));
      else if (kind === 'group') {
        // (by its name: the groups of the 👥 Groups library, ai/groups.js)
        const names = loadGroups().map((g) => [g.name, g.name]);
        if (e.when.group && !names.some((q) => q[0] === e.when.group)) names.unshift([e.when.group, `${e.when.group} (not in the library)`]);
        field('The group', select(names, e.when.group, (v) => (e.when.group = v)));
        field('Its members', select([['seen', 'alerted (they have seen you; kept from old stories)'], ...Object.entries(AGENT_STATES)], e.when.state ?? 'down', (v) => (e.when.state = v)));
        field('How many (empty: all)', text(e.when.count ?? '', (v) => (+v > 0 ? (e.when.count = +v) : delete e.when.count)));
      } else if (kind === 'object') {
        // (by its name: the objects of the 📦 Objects library placed in the scene, library/models/imported.json)
        const names = [...new Set(libraryEntries().map((q) => q.name))].sort().map((n) => [n, n]);
        if (e.when.object && !names.some((q) => q[0] === e.when.object)) names.unshift([e.when.object, `${e.when.object} (not in the library)`]);
        field('The object (or an item: its id, type or label; part of it matches too)', text(e.when.object, (v) => (e.when.object = v))).setAttribute('list', 'st-obj-names');
        const dl = document.createElement('datalist');
        dl.id = 'st-obj-names';
        for (const [n] of names) dl.append(new Option(n, n));
        P.append(dl);
        field('It is', select([['present', 'there (placed in the scene, or not picked up)'], ['burning', 'burning'], ['destroyed', 'destroyed (most of it burnt, broken or melted)'], ['removed', 'removed (taken out of the world)'], ['picked up', 'picked up (an item taken)']], e.when.state ?? 'destroyed', (v) => (e.when.state = v)));
      } else if (kind === 'agent') {
        // (a character of the world, read now: story.js agentState; his name, label or unit, part of it)
        field('The character (his name, label or unit; part of it matches too)', text(e.when.agent, (v) => (e.when.agent = v)));
        field('He is', select(Object.entries(AGENT_STATES), e.when.state ?? 'dead', (v) => (e.when.state = v)));
      } else if (kind === 'met') {
        // (a talk with him ended, any time in this run: run.met)
        field('The character (a name or unit, part of it)', text(e.when.met, (v) => (e.when.met = v)));
      } else if (kind === 'time') field('Seconds here', text(e.when.time, (v) => (e.when.time = +v || 0)));
      else if (kind === 'flag') field('Flag', text(e.when.flag, (v) => (e.when.flag = v)));
      else if (kind === 'counter') {
        field('Counter', text(e.when.counter, (v) => (e.when.counter = v)));
        field('At least', text(e.when.atLeast ?? 1, (v) => (e.when.atLeast = +v || 1)));
      } else if (kind === 'json') {
        const t = document.createElement('textarea');
        t.rows = 6;
        t.value = JSON.stringify(e.when, null, 1);
        t.addEventListener('change', () => {
          try {
            e.when = JSON.parse(t.value);
            save();
            draw();
          } catch {
            t.style.borderColor = '#c44';
          }
        });
        field('Condition (JSON)', t);
      }
      field('Sets flags (name=true, …)', text(Object.entries(e.set?.flags ?? {}).map(([k, v]) => `${k}=${v}`).join(', '), (v) => ((e.set ??= {}).flags = Object.fromEntries(v.split(',').map((q) => q.trim()).filter(Boolean).map((q) => { const [k, x] = q.split('='); return [k.trim(), x?.trim() !== 'false']; })))));
      field('Adds to counters (name=1, …)', text(Object.entries(e.set?.add ?? {}).map(([k, v]) => `${k}=${v}`).join(', '), (v) => ((e.set ??= {}).add = Object.fromEntries(v.split(',').map((q) => q.trim()).filter(Boolean).map((q) => { const [k, x] = q.split('='); return [k.trim(), +x || 1]; })))));
      field('Then load scenario (empty: stay)', select([['', '—'], ...(o.scenes ?? [])], e.action?.load ?? '', (v) => (e.action = { ...(e.action ?? {}), load: v || undefined })));
      field('…and its place', text(e.action?.place, (v) => (e.action = { ...(e.action ?? {}), place: v || undefined })));
      field('Message shown', text(e.action?.message, (v) => (e.action = { ...(e.action ?? {}), message: v || undefined })));
      // (an object of the 📦 Objects library put into the running world, or taken out: story/objectActions.js)
      const objNames = [...new Set(libraryEntries().map((q) => q.name))].sort().map((n) => [n, n]);
      if (e.action?.spawnObject && !objNames.some((q) => q[0] === e.action.spawnObject)) objNames.unshift([e.action.spawnObject, `${e.action.spawnObject} (not in the library)`]);
      const act = (patch) => {
        const a = { ...(e.action ?? {}), ...patch };
        for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k];
        if (Object.keys(a).length) e.action = a;
        else delete e.action;
      };
      field('Then put an object there (📦 Objects)', select([['', '—'], ...objNames], e.action?.spawnObject ?? '', (v) => act(v ? { spawnObject: v } : { spawnObject: undefined, at: undefined, rot: undefined, tag: undefined })));
      if (e.action?.spawnObject) {
        const at = e.action.at;
        field('…at x, y, z (m; y empty: on what is there; or “player”)', text(at === 'player' ? 'player' : Array.isArray(at) ? (at.length === 2 ? `${at[0]}, , ${at[1]}` : at.join(', ')) : '', (v) => {
          const s = v.trim();
          if (!s) return act({ at: undefined });
          if (/^player$/i.test(s)) return act({ at: 'player' });
          const q = s.split(',').map((x) => x.trim());
          act({ at: q.length >= 3 && q[1] === '' ? [+q[0] || 0, +q[2] || 0] : q.slice(0, 3).map((x) => +x || 0) });
        }));
        field('…turned (degrees)', text(e.action.rot ?? 0, (v) => act({ rot: +v || undefined })));
        field('…its tag (to take it out again)', text(e.action.tag, (v) => act({ tag: v.trim() || undefined })));
      }
      field('Then take objects out (an id, name or tag)', text(e.action?.removeObject, (v) => act({ removeObject: v.trim() || undefined })));
      // (a character of the world takes an attitude: dialogue.js applyAttitude, on each living one named)
      field('Then set a character’s attitude (his name, label or unit)', text(e.action?.agent, (v) => {
        const n = v.trim();
        act(n ? { agent: n, attitude: e.action?.attitude ?? 'pass' } : { agent: undefined, attitude: undefined });
      }));
      if (e.action?.agent) field('…his attitude', select(Object.entries(ATTITUDES), e.action.attitude ?? 'pass', (v) => act({ attitude: v || undefined })));
      // (nature's forces: sim/nature.js natureAction; the strength: a quake's magnitude, a tsunami's height (m), a tornado's EF, a meteor's size (m))
      const NAT = [['', '—'], ['earthquake', 'An earthquake'], ['undersea', 'An undersea quake (and its tsunami)'], ['tsunami', 'A tsunami'], ['tornado', 'A tornado'], ['dustDevil', 'A dust devil'], ['meteor', 'A meteor strike'], ['meteorShower', 'A meteor shower'], ['comet', 'A comet in the sky']];
      const natNow = e.action?.earthquake ? (e.action.earthquake.undersea ? 'undersea' : 'earthquake') : NAT.find((q) => q[0] && e.action?.[q[0]] !== undefined)?.[0] ?? '';
      const natClear = Object.fromEntries(NAT.filter((q) => q[0] && q[0] !== 'undersea').map((q) => [q[0], undefined]));
      const natOf = (k, v) => (k === 'earthquake' ? { magnitude: v ?? 6.5 } : k === 'undersea' ? { earthquake: { magnitude: v ?? 7.8, undersea: true } } : k === 'tsunami' ? { height: v ?? 4 } : k === 'tornado' ? { strength: v ?? 2 } : k === 'meteor' ? { size: v ?? 0.5 } : true);
      field('Then nature strikes', select(NAT, natNow, (v) => act({ ...natClear, ...(v === 'undersea' ? natOf(v) : v ? { [v]: natOf(v) } : {}) })));
      if (natNow && natNow !== 'meteorShower' && natNow !== 'comet' && natNow !== 'dustDevil') {
        const k = natNow === 'undersea' ? 'earthquake' : natNow;
        const key = { earthquake: 'magnitude', tsunami: 'height', tornado: 'strength', meteor: 'size' }[k];
        field(`…its ${key} (${{ magnitude: 'M', height: 'm', strength: 'EF 0–5', size: 'm across' }[key]})`, text(e.action[k]?.[key] ?? '', (v) => act({ [k]: { ...(e.action[k] ?? {}), [key]: +v || undefined } })));
      }
      // (training at a place: his skill tree's nodes learnt while he stays there, ai/training.js
      // trainAction; the form's text to the action and back: trainForm, trainOfForm)
      const TP = [['', '—'], ...Object.entries(TRAINING_PLACES).map(([k, Q]) => [k, Q.label])];
      field('Then train (a skill learnt there)', select(TP, e.action?.train?.place ?? '', (v) => act({ train: v ? trainOfForm({ ...trainForm(e.action?.train), place: v }).train : undefined })));
      if (e.action?.train) {
        const F = trainForm(e.action.train);
        const upd = (k) => (v) => {
          const r = trainOfForm({ ...trainForm(e.action.train), [k]: v });
          if (r.unknown.length) notify(`Not known (left out): ${r.unknown.join(', ')}`, { error: true });
          act({ train: r.train });
        };
        field('…who (empty: you; else a man by his name)', text(F.who, upd('who')));
        field('…where: x, z (m; empty: where he stands)', text(F.at, upd('at')));
        field(`…within (m; empty: ${TRAIN.r})`, text(F.r, upd('r')));
        field('…disciplines (empty: what the place teaches)', text(F.disciplines, upd('disciplines'))).title = Object.entries(DISCIPLINES).map(([k, D]) => `${k}: ${D.label}`).join(', ');
        field('…what he came for: nodes (empty: what comes next)', text(F.nodes, upd('nodes'))).title = 'Node ids or labels of his skill tree (the Rig’s Skills section), comma-separated; he learns what leads to them first';
        if (F.place === 'master') field('…the master (a man by his name; empty: what the place teaches)', text(F.master, upd('master')));
      }
      // (how two factions stand from then on, FEAT-243 / FEAT-268: ai/factions.js setRelation; the Factions pane's names)
      {
        const FD = loadFactions();
        const fac = [['', '—'], ...Object.entries(FD.factions).map(([id, F]) => [id, F.name])];
        const R0 = Array.isArray(e.action?.relation) ? e.action.relation[0] : e.action?.relation;
        const setRel = (patch) => {
          const R = { ...(R0 ?? {}), ...patch };
          act({ relation: R.a ? { a: R.a, b: R.b ?? '', is: R.is ?? 'allied' } : undefined });
        };
        field('Then set how two factions stand (the Factions pane)', select(fac, R0?.a ?? '', (v) => setRel({ a: v || undefined })));
        if (R0?.a) {
          field('…and', select(fac, R0.b ?? '', (v) => setRel({ b: v || undefined })));
          field('…from then on', select(RELATIONS.map((r) => [r, r]), R0.is ?? 'allied', (v) => setRel({ is: v })));
        }
      }      // (the view rides with what is in the air: cinema/followCam.js; 'shot': your next round)
      field('Then follow (a camera rides with it)', select([['', '—'], ['shot', 'Your next shot (the bullet cam)'], ['any', 'What is in the air, nearest'], ['grenade', 'A grenade'], ['gl', 'A 40 mm grenade'], ['rocket', 'A rocket'], ['arrow', 'An arrow'], ['drone', 'A drone'], ['bullet', 'A round in flight']], e.action?.followCam?.target ?? '', (v) => (e.action = { ...(e.action ?? {}), followCam: v ? { target: v } : undefined })));
    } else {
      h(S.name);
      field('Story name', text(S.name, (v) => (S.name = v)));
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'Click a node or a choice to edit it; drag nodes (Shift-click: more than one); drag a node’s ● handle to another for a choice. Right-click the board, a node or a choice for its menu; Delete removes, Ctrl+D duplicates, Ctrl+Z undoes. ▶ Run (▶ Play story) runs it in Play: the path you take lights up here.';
      P.append(p);
      // the storylines, their conversations and their nodes by kind: a tree that folds (ui/tree.js)
      const hd = document.createElement('h3');
      hd.textContent = 'Storylines';
      P.append(hd);
      const T = mountTree(null, stories.map((q) => ({
        id: q.id,
        label: q.name,
        labelCls: q === S ? 'on' : '',
        title: q === S ? 'The storyline on the board' : 'Show it on the board',
        onClick: () => (q === S ? null : ((S = q), (sel = null), (multi = new Set()), draw())),
        folded: q !== S,
        children: [
          ...((q.conversations ?? []).length ? [{ id: `${q.id}:talks`, label: '💬 Conversations', children: q.conversations.map((c) => ({ id: `${q.id}:c:${c.id}`, label: c.name, tag: c.with || '', title: 'Edit this conversation', onClick: () => (q === S ? talks(c.id) : ((S = q), draw(), talks(c.id))) })) }] : []),
          ...Object.entries(NODE_KINDS).map(([k, label]) => ({ k, label, of: q.nodes.filter((n) => n.kind === k) })).filter((g) => g.of.length).map((g) => ({ id: `${q.id}:k:${g.k}`, label: `${g.label}s`, folded: true, children: g.of.map((n) => ({ id: `${q.id}:n:${n.id}`, label: n.label, title: 'Select it on the board', onClick: () => ((S = q), selectNode(n.id), draw()) })) })),
        ],
      })), { key: 'story.storylines', selected: S.id });
      hd.append(treeTools(T));
      P.append(T.el);
      const R = runs();
      h(`Playthroughs (${R.length})`);
      const box = document.createElement('div');
      box.className = 'st-runs';
      for (const r of R.slice(-12).reverse()) {
        const d = document.createElement('div');
        d.textContent = `${new Date(r.when).toLocaleString()} · ${r.path.length} choices · ${nodeOf(S, r.at)?.label ?? '?'}`;
        box.append(d);
      }
      P.append(box);
    }
  };

  // the side panel folds to a tab (ui/panes.js); the board takes its room
  // (the factions, FEAT-268: who is allied, neutral or hostile; story/factionsPane.js)
  registerFactionsPane($('fac'), { onChange: () => sel?.kind === 'edge' && draw() });
  registerPane($('side'), { module: 'story', id: 'properties', label: 'Properties', side: 'right', sides: ['left', 'right', 'float'], flow: true, size: 320, onChange: () => root.isConnected && draw() });
  draw();
  return {
    show() {
      root.hidden = false;
      stories = loadStories().length ? loadStories() : stories;
      for (const s of stories) s.conversations ??= [];
      S = stories.find((q) => q.id === S.id) ?? stories[0];
      draw();
    },
    hide() {
      root.hidden = true;
      connect = null;
      closeContextMenu();
    },
    dispose() {
      globalThis.removeEventListener?.('keydown', onKey, true);
      globalThis.removeEventListener?.('keydown', onSpace, true);
      globalThis.removeEventListener?.('keyup', onSpace, true);
      closeContextMenu();
    },
    refresh: draw,
    /** (the tests, the assistant) the board's actions: undo, redo, delete the selection, select a node. */
    board: {
      undo,
      redo,
      deleteSelection: delSel,
      duplicate: dupSel,
      selectAll,
      select: (id) => (selectNode(id), draw()),
      addKind,
      connect: (a, b) => ((connect = a), finishConnect(b)),
      key: onKey,
      /** the board's view: get() { x, y, k, fitted }; zoom(f), fit(), pan(dx, dy) (screen px), set({ x, y, k }) */
      view: {
        get: () => ({ ...view, fitted: autoFit }),
        zoom: (f) => zoomBy(f),
        fit: () => fitBoard(),
        pan: (dx, dy) => setView(panView(view, dx, dy)),
        set: (v) => setView({ ...view, ...v }),
      },
      menu: { board: boardMenu, node: (ev, id) => nodeMenu(ev, nodeOf(S, id)), edge: (ev, id) => edgeMenu(ev, S.edges.find((e) => e.id === id)) },
      get selection() {
        return { sel, nodes: [...multi] };
      },
    },
    /** The storylines (the editor's picker lists them). */
    list: () => stories,
    /** Show storyline id (picked in the editor's top bar). */
    select(id) {
      const s = stories.find((q) => q.id === id);
      if (!s || s === S) return;
      S = s;
      sel = null;
      multi = new Set();
      draw();
    },
    create,
    get story() {
      return S;
    },
  };
}

/** A condition in words (for an edge with no name; s the story, for the replies' words). */
export function describe(c = {}, s = null) {
  if (!c || !Object.keys(c).length) return 'at once';
  if (c.event) return `${EVENTS[c.event] ?? c.event}${(c.count ?? 1) > 1 ? ` ×${c.count}` : ''}${c.match?.name ? ` (${c.match.name})` : ''}`;
  if (c.reach) return `reach ${c.reach}`;
  if (c.time != null) return `after ${c.time} s`;
  if (c.flag) return `${c.flag}${c.is === false ? ' not' : ''} set`;
  if (c.counter) return `${c.counter} ≥ ${c.atLeast ?? 1}`;
  if (c.said) {
    const r = (s?.conversations ?? []).map((cv) => replyOf(cv, c.said)).find(Boolean);
    return `said “${(r?.text ?? c.said).slice(0, 32)}”`;
  }
  if (c.talked) return `talk ended${c.ended ? ` at ${c.ended}` : ''}`;
  if (c.item) return `given ${c.item}`;
  if (c.object) return `${c.object} ${c.state === 'burning' ? 'burning' : c.state === 'picked up' || c.state === 'picked' ? 'picked up' : c.state === 'removed' ? 'removed' : !c.state || c.state === 'present' ? 'there' : 'destroyed'}`;
  if (c.group) return `${c.count ? `${c.count} of ` : ''}${c.group} ${c.state === 'seen' ? 'alerted' : c.state === 'dead' ? 'dead' : c.state === 'down' ? 'down' : c.state === 'asleep' ? 'asleep' : c.state === 'alerted' ? 'alerted' : c.state === 'fled' ? 'fled' : c.state === 'joined' ? 'joined you' : c.state === 'alive' ? 'alive' : 'down'}`;
  if (c.agent) return `${c.agent} ${c.state === 'alive' ? 'alive' : c.state === 'down' ? 'down' : c.state === 'asleep' ? 'asleep' : c.state === 'alerted' ? 'alerted' : c.state === 'fled' ? 'fled' : c.state === 'joined' ? 'on your side' : 'dead'}`;
  if (c.met) return `talked to ${c.met}`;
  if (c.all) return c.all.map((q) => describe(q, s)).join(' and ');
  if (c.any) return c.any.map((q) => describe(q, s)).join(' or ');
  if (c.not) return `not ${describe(c.not, s)}`;
  return '?';
}
