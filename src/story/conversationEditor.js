import { WHO, ATTITUDES, newConversation, addLine, addReply, lineOf, removeLine, removeReply, moveReply, startTalk, lineNow, repliesNow, choose, paths } from './dialogue.js';
import { askText, askConfirm } from '../ui/dialogs.js';

/**
 * The conversation editor (in the Story mode's 💬 overlay: story/storyPage.js): the story's
 * conversations (story.conversations, story/dialogue.js), one at a time.
 *  - Left: which conversation; its name, whom it is with (an agent's name or unit; * anyone), the
 *    place it must be in, open anytime or only at its talk node.
 *  - Middle: its lines as an indented tree from the first (each indented under the line whose reply
 *    first leads to it): who says it, the text, and under it the player's replies, each with where
 *    it leads (another line, a new one, or the end), up / down / ✕, its condition (hidden in Play
 *    when not met) and its effects (flags, counters, his attitude, an item he gives, a place he
 *    tells of).
 *  - Right: a preview, played with the flags and counters given there; the events each reply makes.
 *
 * mountConversations(body, { story, focus: conversation id, save() })
 */
export function mountConversations(root, o) {
  const S = o.story;
  S.conversations ??= [];
  let C = S.conversations.find((c) => c.id === o.focus) ?? S.conversations[0] ?? null;
  let preview = null; // { talk, log }
  let previewCtx = '{"counters":{"gold":10}}';
  const openDet = new Set(); // (the replies whose condition and effects are unfolded)
  const save = () => o.save?.();
  const el = (t, a = {}, ...kids) => {
    const e = document.createElement(t);
    for (const [k, v] of Object.entries(a)) k === 'style' ? (e.style.cssText = v) : k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e ? (e[k] = v) : e.setAttribute(k, v);
    e.append(...kids.filter((k) => k != null && k !== false));
    return e;
  };
  const sel = (opts, v, on) => {
    const s = el('select', { onchange: () => on(s.value) });
    for (const [k, l] of opts) s.add(new Option(l, k, false, k === v));
    return s;
  };
  const input = (v, on, a = {}) => el('input', { type: 'text', value: v ?? '', onchange: (e) => on(e.target.value), ...a });
  const pairs = (obj) => Object.entries(obj ?? {}).map(([k, v]) => `${k}=${v}`).join(', ');
  const parse = (v, num) => Object.fromEntries(v.split(',').map((q) => q.trim()).filter(Boolean).map((q) => {
    const [k, x] = q.split('=');
    return [k.trim(), num ? (x == null || !x.trim() ? 1 : +x || 0) : x?.trim() !== 'false'];
  }));
  const short = (t, n = 38) => (t.length > n ? `${t.slice(0, n)}…` : t) || '(empty)';

  root.innerHTML = '';
  const st = el('style', {}, `
.cv { display: flex; gap: 14px; height: 100%; min-height: 0; font-size: 13px; }
.cv-left { width: 230px; flex: none; }
.cv-mid { flex: 1; overflow: auto; min-width: 0; padding-right: 4px; }
.cv-right { width: 300px; flex: none; overflow: auto; border-left: 1px solid rgba(255,255,255,.08); padding-left: 12px; }
.cv label { display: block; color: #9aa0a6; font-size: 12px; margin: 8px 0 2px; }
.cv input[type=text], .cv select, .cv textarea { width: 100%; box-sizing: border-box; background: #23262c; color: #eee; border: 1px solid #3a3f48; border-radius: 6px; padding: 4px 6px; font: inherit; }
.cv button { background: #23262c; color: #eee; border: 1px solid #3a3f48; border-radius: 6px; padding: 3px 8px; font: inherit; cursor: pointer; }
.cv button:hover { border-color: #e8673a; }
.cv-line { border: 1px solid rgba(255,255,255,.12); border-radius: 8px; padding: 8px; margin: 0 0 10px; background: rgba(255,255,255,.03); }
.cv-line.start { border-color: #e8673a; }
.cv-line.here { box-shadow: 0 0 0 2px #ffd166; }
.cv-head { display: flex; gap: 6px; align-items: center; margin-bottom: 4px; }
.cv-head select { width: auto; }
.cv-head .id { color: #777; font: 11px ui-monospace, monospace; flex: 1; }
.cv-reply { margin: 6px 0 0 18px; padding: 6px; border-left: 2px solid #e8673a; background: rgba(0,0,0,.18); border-radius: 0 6px 6px 0; }
.cv-reply .row { display: flex; gap: 4px; align-items: center; }
.cv-reply .row input { flex: 1; }
.cv-reply .row select { width: 34%; }
.cv-reply details { margin-top: 4px; }
.cv-reply summary { color: #9aa0a6; cursor: pointer; font-size: 12px; }
.cv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
.cv-prev-line { padding: 8px; border-radius: 8px; background: rgba(255,255,255,.05); margin: 8px 0; }
.cv-prev-line b { color: #e8673a; display: block; font-size: 12px; }
.cv-log { font: 11px/1.4 ui-monospace, monospace; color: #9aa0a6; white-space: pre-wrap; }`);
  const left = el('div', { className: 'cv-left' });
  const mid = el('div', { className: 'cv-mid' });
  const right = el('div', { className: 'cv-right' });
  root.append(st, el('div', { className: 'cv' }, left, mid, right));

  const draw = () => {
    drawLeft();
    drawMid();
    drawRight();
  };

  function drawLeft() {
    left.replaceChildren();
    left.append(el('label', {}, 'Conversation'));
    left.append(sel(S.conversations.map((c) => [c.id, c.name]), C?.id, (v) => ((C = S.conversations.find((c) => c.id === v)), (preview = null), draw())));
    left.append(
      el('div', { style: 'display:flex;gap:6px;margin-top:6px' },
        el('button', { onclick: async () => {
          const n = await askText('Its name?', 'A conversation');
          if (n == null) return;
          C = newConversation(n || 'A conversation');
          S.conversations.push(C);
          preview = null;
          save();
          draw();
        } }, '+ New'),
        C && el('button', { onclick: async () => {
          if (!(await askConfirm(`Delete “${C.name}”?`, { ok: 'Delete', danger: true }))) return;
          S.conversations = S.conversations.filter((c) => c !== C);
          for (const n of S.nodes) if (n.conversation === C.id) delete n.conversation;
          C = S.conversations[0] ?? null;
          preview = null;
          save();
          draw();
        } }, '✕ Delete'),
      ),
    );
    if (!C) return left.append(el('p', { style: 'color:#9aa0a6' }, 'No conversations yet: + New.'));
    const f = (label, x) => left.append(el('label', {}, label), x);
    f('Name', input(C.name, (v) => ((C.name = v || 'A conversation'), save(), drawLeft())));
    f('With (an agent whose name or unit contains it; * anyone)', input(C.with, (v) => ((C.with = v || '*'), save())));
    f('Only in the place (a zone key; empty: anywhere)', input(C.place, (v) => ((v ? (C.place = v) : delete C.place), save())));
    const any = el('input', { type: 'checkbox', checked: !!C.anytime, onchange: (e) => ((e.target.checked ? (C.anytime = true) : delete C.anytime), save()) });
    left.append(el('label', { style: 'display:flex;gap:6px;align-items:center' }, any, 'Open anytime (not only at its talk node)'));
    const P = paths(C);
    left.append(el('p', { style: 'color:#9aa0a6;margin-top:12px' }, `${C.nodes.length} lines · ${C.nodes.reduce((s, n) => s + n.replies.length, 0)} replies · ${P.length} ways through`));
    left.append(el('p', { style: 'color:#777;font-size:12px' }, `Its id (for the story's conditions): ${C.id}`));
  }

  /** The lines as a tree from the first: each under the line whose reply first reaches it. */
  function order() {
    const out = [], seen = new Set();
    const walk = (id, depth) => {
      const n = lineOf(C, id);
      if (!n || seen.has(id)) return;
      seen.add(id);
      out.push([n, depth]);
      for (const r of n.replies) if (r.to) walk(r.to, depth + 1);
      if (n.next) walk(n.next, depth + 1);
    };
    walk(C.start, 0);
    for (const n of C.nodes) if (!seen.has(n.id)) out.push([n, 0]);
    return out;
  }

  function drawMid() {
    mid.replaceChildren();
    if (!C) return;
    const targets = () => [['', '(the end)'], ['+', '+ a new line'], ...C.nodes.map((n) => [n.id, `→ ${short(n.text, 30)}`])];
    for (const [n, depth] of order()) {
      const card = el('div', { className: `cv-line${n.id === C.start ? ' start' : ''}${preview?.talk.at === n.id ? ' here' : ''}`, style: `margin-left:${Math.min(depth, 6) * 18}px` });
      card.append(
        el('div', { className: 'cv-head' },
          sel(Object.entries(WHO), n.who, (v) => ((n.who = v), save())),
          el('span', { className: 'id' }, n.id === C.start ? `${n.id} · first` : n.id),
          n.id !== C.start && el('button', { title: 'Begin the conversation here', onclick: () => ((C.start = n.id), save(), draw()) }, '⚑ First'),
          el('button', { title: 'Delete this line (the replies to it then end there)', onclick: () => (removeLine(C, n.id) ? (save(), draw()) : null) }, '✕'),
        ),
        el('textarea', { rows: 2, value: n.text, onchange: (e) => ((n.text = e.target.value), save(), drawRight()) }),
      );
      n.replies.forEach((r, i) => card.append(replyBox(n, r, i, targets)));
      const foot = el('div', { style: 'display:flex;gap:6px;margin-top:6px;align-items:center' },
        el('button', { onclick: () => (addReply(C, n.id, { text: 'A reply' }), save(), drawMid()) }, '+ Reply'),
      );
      if (!n.replies.length) {
        foot.append(el('span', { style: 'color:#9aa0a6' }, 'then:'), sel([['', '(ends here)'], ...C.nodes.filter((q) => q !== n).map((q) => [q.id, `→ ${short(q.text, 30)}`])], n.next ?? '', (v) => ((v ? (n.next = v) : delete n.next), save(), draw())));
      }
      card.append(foot);
      mid.append(card);
    }
    mid.append(el('button', { onclick: () => (addLine(C, { who: 'agent', text: '' }), save(), drawMid()) }, '+ Line'));
  }

  function replyBox(n, r, i, targets) {
    const box = el('div', { className: 'cv-reply' });
    box.append(
      el('div', { className: 'row' },
        el('b', { style: 'color:#9aa0a6;width:16px' }, String(i + 1)),
        input(r.text, (v) => ((r.text = v), save(), drawRight())),
        sel(targets(), r.to ?? '', (v) => {
          if (v === '+') r.to = addLine(C, { who: 'agent', text: '' }).id;
          else r.to = v || null;
          save();
          draw();
        }),
        el('button', { title: 'Up', onclick: () => (moveReply(C, r.id, -1), save(), drawMid()) }, '↑'),
        el('button', { title: 'Down', onclick: () => (moveReply(C, r.id, 1), save(), drawMid()) }, '↓'),
        el('button', { title: 'Delete the reply', onclick: () => (removeReply(C, r.id), save(), draw()) }, '✕'),
      ),
    );
    const W = r.when ?? {};
    const kind = W.flag ? 'flag' : W.counter ? 'counter' : W.item ? 'item' : W.said ? 'said' : W.met ? 'met' : W.talked ? 'talked' : Object.keys(W).length ? 'json' : 'always';
    const tags = [kind !== 'always' && 'if…', r.set?.flags && 'flags', r.set?.add && 'counters', r.attitude && r.attitude, r.give && `gives ${r.give}`, r.tell && `tells ${r.tell}`].filter(Boolean);
    const det = el('details', {}, el('summary', {}, `Condition and effects${tags.length ? ` (${tags.join(', ')})` : ''} · id ${r.id}`));
    det.open = openDet.has(r.id);
    det.addEventListener('toggle', () => (det.open ? openDet.add(r.id) : openDet.delete(r.id)));
    const g = el('div', { className: 'cv-grid' });
    const f = (label, x, wide) => g.append(el('div', wide ? { style: 'grid-column:1/3' } : {}, el('label', {}, label), x));
    f('Shown only if', sel([['always', 'always'], ['flag', 'a flag is set'], ['counter', 'a counter reaches'], ['item', 'you have an item'], ['said', 'a reply was said'], ['met', 'you talked to a character'], ['talked', 'a conversation ended'], ['json', 'all / any / not (JSON)']], kind, (v) => {
      if (v === 'always') delete r.when;
      else r.when = v === 'flag' ? { flag: '' } : v === 'counter' ? { counter: '', atLeast: 1 } : v === 'item' ? { item: '' } : v === 'said' ? { said: '' } : v === 'met' ? { met: '' } : v === 'talked' ? { talked: S.conversations[0]?.id ?? '' } : { all: [] };
      save();
      openDet.add(r.id);
      drawMid();
    }));
    if (kind === 'flag') {
      f('Flag', input(W.flag, (v) => ((W.flag = v), save())));
      f('Is', sel([['true', 'set'], ['false', 'not set']], String(W.is ?? true), (v) => ((v === 'false' ? (W.is = false) : delete W.is), save())));
    } else if (kind === 'counter') {
      f('Counter', input(W.counter, (v) => ((W.counter = v), save())));
      f('At least', input(W.atLeast ?? 1, (v) => ((W.atLeast = +v || 1), save())));
    } else if (kind === 'item') f('Item', input(W.item, (v) => ((W.item = v), save())));
    else if (kind === 'said') f('Reply', sel(S.conversations.flatMap((c) => c.nodes.flatMap((q) => q.replies.filter((x) => x !== r).map((x) => [x.id, `${c === C ? '' : `${c.name}: `}${short(x.text, 34)}`]))), W.said, (v) => ((W.said = v), save())), true);
    else if (kind === 'met') f('Character (a name or unit, part of it)', input(W.met, (v) => ((W.met = v), save())));
    else if (kind === 'talked') f('Conversation', sel(S.conversations.map((c) => [c.id, c.name]), W.talked, (v) => ((W.talked = v), save())), true);
    else if (kind === 'json') {
      const t = el('textarea', { rows: 3, value: JSON.stringify(W), onchange: () => {
        try {
          r.when = JSON.parse(t.value);
          save();
        } catch {
          t.style.borderColor = '#c44';
        }
      } });
      f('Condition (JSON)', t, true);
    }
    f('Sets flags (name=true, …)', input(pairs(r.set?.flags), (v) => ((r.set ??= {}).flags = parse(v, false), Object.keys(r.set.flags).length || delete r.set.flags, save())));
    f('Adds to counters (gold=-5, …)', input(pairs(r.set?.add), (v) => ((r.set ??= {}).add = parse(v, true), Object.keys(r.set.add).length || delete r.set.add, save())));
    f('His attitude then', sel([['', '— unchanged'], ...Object.entries(ATTITUDES)], r.attitude ?? '', (v) => ((v ? (r.attitude = v) : delete r.attitude), save())));
    f('He gives you (an item)', input(r.give, (v) => ((v ? (r.give = v) : delete r.give), save())));
    f('He tells you of (a place)', input(r.tell, (v) => ((v ? (r.tell = v) : delete r.tell), save())));
    det.append(g);
    box.append(det);
    return box;
  }

  function drawRight() {
    right.replaceChildren();
    right.append(el('h3', { style: 'margin:0 0 6px;font-size:14px' }, '▶ Preview'));
    if (!C) return;
    const ctxIn = el('input', { type: 'text', value: previewCtx, onchange: (e) => (previewCtx = e.target.value) });
    right.append(el('label', {}, 'Played with (flags, counters, items: JSON)'), ctxIn);
    right.append(el('div', { style: 'margin:6px 0' }, el('button', { onclick: () => {
      let ctx = {};
      try {
        ctx = JSON.parse(previewCtx || '{}');
      } catch {
        ctxIn.style.borderColor = '#c44';
      }
      preview = { talk: startTalk(C, ctx), log: [] };
      drawMid();
      drawRight();
    } }, preview ? '↺ Again' : '▶ Start')));
    if (!preview) return right.append(el('p', { style: 'color:#9aa0a6' }, 'Walk the conversation as the player would: the replies whose condition is not met are hidden.'));
    const T = preview.talk;
    const L = lineNow(C, T);
    if (L && !T.done) right.append(el('div', { className: 'cv-prev-line' }, el('b', {}, WHO[L.who] ?? L.who), L.text || '(empty)'));
    if (T.done) right.append(el('p', { style: 'color:#ffd166' }, `Ended at ${T.ended ?? '(walked away)'}${T.attitude ? ` · he: ${T.attitude}` : ''}`));
    repliesNow(C, T).forEach((r, i) => right.append(el('button', { style: 'display:block;width:100%;text-align:left;margin:3px 0', onclick: () => {
      preview.log.push(...choose(C, T, r.id, { name: C.with }));
      drawMid();
      drawRight();
    } }, `${i + 1}. ${r.text}`)));
    right.append(el('label', {}, 'The events it made (the story takes these)'));
    right.append(el('div', { className: 'cv-log' }, preview.log.map((e) => `${e.type} ${e.type === 'said' ? e.choice : e.ended ?? '—'}${e.set ? ` ${JSON.stringify(e.set)}` : ''}${e.attitude ? ` (${e.attitude})` : ''}`).join('\n') || '—'));
    right.append(el('label', {}, 'Flags and counters now'), el('div', { className: 'cv-log' }, JSON.stringify({ flags: T.flags, counters: T.counters, items: T.items })));
  }

  draw();
}
