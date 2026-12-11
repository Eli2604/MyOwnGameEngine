import { saveFile } from '../ui/saveFile.js';
import { NODE_KINDS, EVENTS, newStory, addNode, addEdge, removeNode, removeEdge, nodeOf, storylines, loadStories, saveStories } from './story.js';
import { newConversation, endingsOf, replyOf } from './dialogue.js';
import { exampleStories } from './examples.js';
import { loadGroups } from '../ai/groups.js';
import { libraryEntries } from '../models/modelLibrary.js';
import { TRAINING_PLACES, TRAIN, trainForm, trainOfForm } from '../ai/training.js';
import { DISCIPLINES } from '../ai/skills.js';

/**
 * The Story mode (PLAN3 AA): the storylines drawn as a graph, edited here, run in Play.
 *
 *  - Nodes (drag them): the start, scenes (a scenario to play, a place in it), moments (what
 *    happens in one), endings. Edges (✚ Connect, then click two nodes): the player's choices,
 *    each with its condition (an event of the world, so many times, matching a name or a unit; a
 *    place reached; a time in the node; a flag; a counter; or all / any / not of these as JSON),
 *    what it sets (flags, counters) and what the game does (load a scene, show a message).
 *  - ▶ Play story: from its start in Play, the world's events fed through it (main.js); the path
 *    taken lit up here, kept as a playthrough (the list beside it: replay, delete).
 *  - Talk nodes (+ Talk): a conversation with an agent; 💬 Conversations edits the dialogue trees
 *    (story/conversationEditor.js, in an overlay): lines, the player's replies, their conditions and
 *    effects, a preview. A choice can wait on a reply said or a conversation ended (at a line).
 *  - The stories kept in the browser (an empty library starts with the castle gate: story/
 *    examples.js); ⤓ / ⤒ export and import one as JSON.
 *
 * mountStory(root, { scenes: [[key, name]], play(story), run() → the current run or null, onExit })
 */
export function mountStory(root, o = {}) {
  root.classList.add('story');
  root.innerHTML = `<style>
.story{position:absolute;inset:0;display:flex;background:#121418;color:#e6e6e6;font:13px/1.4 system-ui,sans-serif}
.story .st-main{flex:1;display:flex;flex-direction:column;min-width:0}
.story .st-bar{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;border-bottom:1px solid #2a2e35;align-items:center}
.story button,.story select,.story input,.story textarea{background:#23262c;color:#e6e6e6;border:1px solid #3a3f48;border-radius:6px;padding:5px 8px;font:inherit}
.story button.on{background:#e8673a;border-color:#e8673a;color:#fff}
.story svg{flex:1;width:100%;min-height:0;cursor:default;background:radial-gradient(#1a1d22 1px,transparent 1px) 0 0/22px 22px}
.story .st-side{width:320px;border-left:1px solid #2a2e35;padding:10px;overflow:auto}
.story .st-side h3{margin:4px 0 8px;font-size:14px}
.story .st-side label{display:block;margin:6px 0 2px;color:#9aa0a6;font-size:12px}
.story .st-side input,.story .st-side select,.story .st-side textarea{width:100%;box-sizing:border-box}
.story .st-node rect{rx:10;stroke-width:2}
.story .st-node text{fill:#eee;font-size:12px;pointer-events:none}
.story .st-node.sel rect{stroke:#ffb38a}
.story .st-edge path{fill:none;stroke:#6b7280;stroke-width:2}
.story .st-edge.sel path,.story .st-edge.lit path{stroke:#e8673a}
.story .st-edge text{fill:#aab;font-size:11px}
.story .st-runs div{display:flex;gap:6px;align-items:center;margin:3px 0}
</style>
<div class="st-main"><div class="st-bar" data-s="bar"></div><svg data-s="svg"></svg></div><div class="st-side" data-s="side"></div>`;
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
  let sel = null; // { kind: 'node' | 'edge', id }
  let connect = null; // the node an edge is being drawn from (✚ Connect)
  const save = () => saveStories(stories);
  const RUNS = 'fireSim.storyRuns';
  const runs = () => {
    try {
      return JSON.parse(localStorage.getItem(RUNS) ?? '{}')[S.id] ?? [];
    } catch {
      return [];
    }
  };
  const C = { node: { start: '#3b6e4a', scene: '#2f4f74', moment: '#5b4a7a', talk: '#7a6230', ending: '#7a3b3b' } };
  // 💬 the conversation editor (an overlay), on one of the story's conversations
  const talks = async (id = null) => {
    const [{ openOverlay }, { mountConversations }] = await Promise.all([import('../ui/overlay.js'), import('./conversationEditor.js')]);
    openOverlay({ title: '💬 Conversations', subtitle: S.name, wide: true, mount: (body) => mountConversations(body, { story: S, focus: id, save }), onClose: () => (save(), draw()) });
  };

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
      pick.addEventListener('change', () => ((S = stories.find((q) => q.id === pick.value)), (sel = null), draw()));
      B.append(pick);
    }
    b('New story', create);
    const at = () => ({ x: 120 + Math.random() * 400, y: 80 + Math.random() * 300 });
    b('+ Scene', () => (addNode(S, { kind: 'scene', label: 'A scene', scene: o.scenes?.[0]?.[0], ...at() }), save(), draw()));
    b('+ Moment', () => (addNode(S, { kind: 'moment', label: 'A moment', ...at() }), save(), draw()));
    b('+ Ending', () => (addNode(S, { kind: 'ending', label: 'An ending', ...at() }), save(), draw()));
    b('+ Talk', () => {
      S.conversations ??= [];
      if (!S.conversations.length) S.conversations.push(newConversation('A conversation'));
      const c = S.conversations[0];
      const n = addNode(S, { kind: 'talk', label: `Talk: ${c.name}`, with: c.with, conversation: c.id, ...at() });
      sel = { kind: 'node', id: n.id };
      save();
      draw();
    }, 'A conversation with an agent: open in Play while the story is here');
    b('💬 Conversations', () => talks(), 'The dialogue trees: lines, replies, their conditions and effects');
    b(connect ? '✚ Click the node it leads to' : '✚ Connect', () => ((connect = connect ? null : sel?.kind === 'node' ? sel.id : '?'), draw()), 'Click the node it starts from, then the one it leads to', !!connect);
    b('✕ Delete', () => {
      if (sel?.kind === 'node' && nodeOf(S, sel.id)?.kind !== 'start') removeNode(S, sel.id);
      else if (sel?.kind === 'edge') removeEdge(S, sel.id);
      sel = null;
      save();
      draw();
    });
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
          stories.push(s);
          S = s;
          save();
          draw();
        } catch (e) {
          alert(`Could not read it: ${e.message}`);
        }
      };
      i.click();
    });
    const lines = storylines(S);
    const info = document.createElement('span');
    info.style.color = '#9aa0a6';
    info.textContent = `${S.nodes.length} nodes · ${S.edges.length} choices · ${lines.length} storylines`;
    B.append(info);
    if (o.toolbar) {
      info.className = 'info';
      b('▶ Run', () => o.play?.(S), 'This storyline from its start, in Play: the world’s events taken through it').classList.add('run');
    }
  };
  /** A new storyline, named by you, selected. */
  function create() {
    const s = newStory(prompt('Its name?', 'A story') || 'A story');
    stories.push(s);
    S = s;
    save();
    draw();
  }

  const draw = () => {
    bar();
    o.onStory?.(S);
    svg.replaceChildren();
    const run = o.run?.();
    const lit = new Set(run && run.story === S.id ? run.path.map((p) => p.edge) : []);
    const W = 150, H = 46;
    const mk = (t, a = {}) => {
      const e = document.createElementNS(NS, t);
      for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
      return e;
    };
    // the edges under the nodes: a curve from one's right to the other's left, its label in the middle
    for (const e of S.edges) {
      const a = nodeOf(S, e.from), z = nodeOf(S, e.to);
      if (!a || !z) continue;
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = z.x, y2 = z.y + H / 2;
      const g = mk('g', { class: `st-edge${sel?.id === e.id ? ' sel' : ''}${lit.has(e.id) ? ' lit' : ''}` });
      const dx = Math.max(40, Math.abs(x2 - x1) / 2);
      g.append(mk('path', { d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, 'marker-end': 'url(#arrow)' }));
      const t = mk('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6, 'text-anchor': 'middle' });
      t.textContent = e.label || describe(e.when, S);
      g.append(t);
      // (a wide invisible stroke to click)
      const hit = mk('path', { d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, stroke: 'transparent', 'stroke-width': 12, fill: 'none' });
      hit.style.cursor = 'pointer';
      hit.addEventListener('mousedown', (ev) => (ev.stopPropagation(), (sel = { kind: 'edge', id: e.id }), draw()));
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
      const g = mk('g', { class: `st-node${sel?.id === n.id ? ' sel' : ''}`, transform: `translate(${n.x},${n.y})` });
      g.append(mk('rect', { width: W, height: H, fill: C.node[n.kind] ?? '#333', stroke: here ? '#ffd166' : '#000', 'stroke-width': here ? 3 : 2 }));
      const t1 = mk('text', { x: 10, y: 18 });
      t1.textContent = n.label;
      const t2 = mk('text', { x: 10, y: 35, style: 'fill:#bbb;font-size:11px' });
      t2.textContent = `${NODE_KINDS[n.kind]}${n.kind === 'talk' ? ` · with ${n.with || 'anyone'}` : ''}${n.scene ? ` · ${n.scene}` : ''}${n.place ? ` › ${n.place}` : ''}${here ? ' · you are here' : ''}`;
      g.append(t1, t2);
      g.style.cursor = 'move';
      g.addEventListener('mousedown', (ev) => {
        ev.stopPropagation();
        if (connect) {
          if (connect === '?') connect = n.id;
          else if (connect !== n.id) {
            // (from a talk node: on its conversation's end)
            const f = nodeOf(S, connect);
            const e = addEdge(S, connect, n.id, { label: '', when: f?.kind === 'talk' && f.conversation ? { talked: f.conversation } : { event: 'enemyDown', count: 1 } });
            connect = null;
            sel = { kind: 'edge', id: e.id };
            save();
          }
          return draw();
        }
        sel = { kind: 'node', id: n.id };
        const p0 = [ev.clientX, ev.clientY], q0 = [n.x, n.y];
        const move = (e2) => {
          n.x = Math.round(q0[0] + (e2.clientX - p0[0]) / fitK);
          n.y = Math.round(q0[1] + (e2.clientY - p0[1]) / fitK);
          g.setAttribute('transform', `translate(${n.x},${n.y})`);
        };
        const up = () => {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          save();
          draw();
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        side();
      });
      svg.append(g);
    }
    fitGraph(S, W, H);
    side();
  };
  svg.addEventListener('mousedown', () => ((sel = null), draw()));
  /**
   * The graph made to fit what the view has free (the side panel takes the right): wider or taller
   * than it, drawn smaller (a viewBox), so no node is cut off under the panel; drags scaled back.
   */
  // eslint-disable-next-line no-var
  var fitK = 1;
  function fitGraph(S, W, H) {
    const cw = svg.clientWidth, ch = svg.clientHeight;
    if (!cw || !ch || !S?.nodes?.length) return void ((fitK = 1), svg.removeAttribute('viewBox'));
    const pad = 40;
    const x0 = Math.min(0, ...S.nodes.map((n) => n.x - pad)), y0 = Math.min(0, ...S.nodes.map((n) => n.y - pad));
    const x1 = Math.max(...S.nodes.map((n) => n.x + W + pad)), y1 = Math.max(...S.nodes.map((n) => n.y + H + pad));
    fitK = Math.min(1, cw / (x1 - x0), ch / (y1 - y0));
    if (fitK >= 1 && x0 === 0 && y0 === 0) return void svg.removeAttribute('viewBox');
    svg.setAttribute('viewBox', `${x0} ${y0} ${cw / fitK} ${ch / fitK}`);
  }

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
      i.addEventListener('change', () => (on(i.value), save(), draw()));
      return i;
    };
    const select = (opts, v, on) => {
      const s = document.createElement('select');
      for (const [k, l] of opts) s.add(new Option(l, k, false, k === v));
      s.addEventListener('change', () => (on(s.value), save(), draw()));
      return s;
    };
    if (sel?.kind === 'node') {
      const n = nodeOf(S, sel.id);
      if (!n) return;
      h(`${NODE_KINDS[n.kind]}: ${n.label}`);
      field('Name', text(n.label, (v) => (n.label = v)));
      if (n.kind !== 'start') field('Kind', select(Object.entries(NODE_KINDS).filter(([k]) => k !== 'start'), n.kind, (v) => (n.kind = v)));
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
      const kind = e.when.event ? 'event' : e.when.reach ? 'reach' : e.when.time != null ? 'time' : e.when.flag ? 'flag' : e.when.counter ? 'counter' : e.when.said ? 'said' : e.when.talked ? 'talked' : e.when.item ? 'item' : e.when.group ? 'group' : e.when.object ? 'object' : Object.keys(e.when).length ? 'json' : 'now';
      const CV = S.conversations ?? [];
      field('When', select([['now', 'At once'], ['event', 'An event of the world'], ['reach', 'A place reached'], ['time', 'After a time here'], ['flag', 'A flag set'], ['counter', 'A counter reached'], ['said', 'A reply said (in a conversation)'], ['talked', 'A conversation ended'], ['item', 'An item given'], ['group', 'A group (👥 Groups): down, alerted, fled'], ['object', 'An object (📦 Objects): there, burning, destroyed'], ['json', 'All / any / not (JSON)']], kind, (v) => {
        const c0 = CV.find((c) => c.id === nodeOf(S, e.from)?.conversation) ?? CV[0];
        e.when = v === 'event' ? { event: 'enemyDown', count: 1 } : v === 'reach' ? { reach: '' } : v === 'time' ? { time: 60 } : v === 'flag' ? { flag: '', is: true } : v === 'counter' ? { counter: '', atLeast: 1 } : v === 'said' ? { said: c0?.nodes.flatMap((n) => n.replies)[0]?.id ?? '?' } : v === 'talked' ? { talked: c0?.id ?? '?' } : v === 'item' ? { item: '' } : v === 'group' ? { group: loadGroups()[0]?.name ?? '', state: 'down' } : v === 'object' ? { object: libraryEntries()[0]?.name ?? '', state: 'destroyed' } : v === 'json' ? { all: [] } : {};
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
        field('Its members', select([['down', 'down (killed)'], ['seen', 'alerted (they have seen you)'], ['fled', 'fled from their home area']], e.when.state ?? 'down', (v) => (e.when.state = v)));
        field('How many (empty: all)', text(e.when.count ?? '', (v) => (+v > 0 ? (e.when.count = +v) : delete e.when.count)));
      } else if (kind === 'object') {
        // (by its name: the objects of the 📦 Objects library placed in the scene, models/imported.js)
        const names = [...new Set(libraryEntries().map((q) => q.name))].sort().map((n) => [n, n]);
        if (e.when.object && !names.some((q) => q[0] === e.when.object)) names.unshift([e.when.object, `${e.when.object} (not in the library)`]);
        field('The object', select(names, e.when.object, (v) => (e.when.object = v)));
        field('It is', select([['present', 'there (placed in the scene)'], ['burning', 'burning'], ['destroyed', 'destroyed (most of it burnt, broken or melted)']], e.when.state ?? 'destroyed', (v) => (e.when.state = v)));
      }
      else if (kind === 'time') field('Seconds here', text(e.when.time, (v) => (e.when.time = +v || 0)));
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
          if (r.unknown.length) alert(`Not known (left out): ${r.unknown.join(', ')}`);
          act({ train: r.train });
        };
        field('…who (empty: you; else a man by his name)', text(F.who, upd('who')));
        field('…where: x, z (m; empty: where he stands)', text(F.at, upd('at')));
        field(`…within (m; empty: ${TRAIN.r})`, text(F.r, upd('r')));
        field('…disciplines (empty: what the place teaches)', text(F.disciplines, upd('disciplines'))).title = Object.entries(DISCIPLINES).map(([k, D]) => `${k}: ${D.label}`).join(', ');
        field('…what he came for: nodes (empty: what comes next)', text(F.nodes, upd('nodes'))).title = 'Node ids or labels of his skill tree (the Rig’s Skills section), comma-separated; he learns what leads to them first';
        if (F.place === 'master') field('…the master (a man by his name; empty: what the place teaches)', text(F.master, upd('master')));
      }
      // (the view rides with what is in the air: cinema/followCam.js; 'shot': your next round)
      field('Then follow (a camera rides with it)', select([['', '—'], ['shot', 'Your next shot (the bullet cam)'], ['any', 'What is in the air, nearest'], ['grenade', 'A grenade'], ['gl', 'A 40 mm grenade'], ['rocket', 'A rocket'], ['arrow', 'An arrow'], ['drone', 'A drone'], ['bullet', 'A round in flight']], e.action?.followCam?.target ?? '', (v) => (e.action = { ...(e.action ?? {}), followCam: v ? { target: v } : undefined })));
    } else {
      h(S.name);
      field('Story name', text(S.name, (v) => (S.name = v)));
      const p = document.createElement('p');
      p.style.color = '#9aa0a6';
      p.textContent = 'Click a node or a choice to edit it; drag nodes; ✚ Connect draws a choice from one node to another. ▶ Run (▶ Play story) runs it in Play: the path you take lights up here.';
      P.append(p);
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
    },
    refresh: draw,
    /** The storylines (the editor's picker lists them). */
    list: () => stories,
    /** Show storyline id (picked in the editor's top bar). */
    select(id) {
      const s = stories.find((q) => q.id === id);
      if (!s || s === S) return;
      S = s;
      sel = null;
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
  if (c.object) return `${c.object} ${c.state === 'burning' ? 'burning' : c.state === 'present' ? 'there' : 'destroyed'}`;
  if (c.group) return `${c.count ? `${c.count} of ` : ''}${c.group} ${c.state === 'seen' ? 'alerted' : c.state === 'fled' ? 'fled' : 'down'}`;
  if (c.all) return c.all.map((q) => describe(q, s)).join(' and ');
  if (c.any) return c.any.map((q) => describe(q, s)).join(' or ');
  if (c.not) return `not ${describe(c.not, s)}`;
  return '?';
}
