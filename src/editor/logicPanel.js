/**
 * The Game logic pane (FEAT-152, ⚙ Logic in the scene's tools): the scene's rules and scripts
 * (scene.logic, logic/rules.js and logic/scriptHost.js), edited by hand, and while the game plays what
 * they do (logic/logicRunner.js debug: flags, counters, which rule fired, the scripts' state, errors and
 * the trace). The assistant's logic tools (logic/logicTools.js) make the same edits.
 *
 *   mountLogicPanel(el, o) → { el, refresh(), tick(), editing() }
 *     o: { get() → the scene's logic (may be missing), edit(fn(L)) (an edit: one undo step of the scene,
 *          L the logic made sound, saved with the scene), debug() → the runner's debug or null }
 *
 * A rule: its line in words (ruleText), on/off, ✎ to edit it as JSON (checked as it is typed:
 * checkRules, on the whole list with it in; Save refused while it does not check), ✕. + Rule: a new one
 * from a trigger (event, start, every, after, when), opened in the editor, saved on Save.
 * A script: its name, what it belongs to (self), on/off, its state while playing (stopped: why, its
 * errors, its handlers), ✎ to edit its code (checked as it is typed: checkScript; Tab indents), ✕.
 * + Script: a small example to start from. A script changed while the game plays is loaded again at
 * once (hot reload: its store kept). Scripts run in a worker with a time limit (logic/scriptSandbox.js):
 * one that never ends is stopped and shown here, red, with why.
 *
 *   LogicPanel(ed)   the pane in the editor: its button in the scene's tools, the pane registered (module
 *   'scene', id 'logic'), the edits as the editor's undo steps, the play view refreshed twice a second
 *
 * No three.js; the DOM only (test/logicPanel.test.js drives it with test/fakeDom.js).
 */
import { el as el0 } from '../ui/dom.js';
import { normalizeLogic, checkRules, ruleText, ruleId, TRIGGERS, logicLimit, LOGIC_LIMIT_RANGE } from '../logic/rules.js';
import { checkScript } from '../logic/scriptHost.js';
import { registerPane } from '../ui/panes.js';

/** ui/dom.js el, its data- attributes in its dataset too (test/fakeDom.js finds them there). */
function el(tag, attrs = {}, ...kids) {
  const e = el0(tag, attrs, ...kids);
  for (const [k, v] of Object.entries(attrs ?? {})) if (k.startsWith('data-') && v != null && e.dataset) e.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v);
  return e;
}
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const TARGET_KINDS = ['object', 'agent', 'group'];
const TARGET_LABEL = { object: 'an object', agent: 'an agent', group: 'a group' };

/** A new rule from its trigger: a sound one to start from. */
export function ruleTemplate(trigger, rules = []) {
  const id = ruleId(rules);
  const on = { event: { event: 'doorOpen' }, start: { start: true }, every: { every: 5 }, after: { after: 10 }, when: { when: { counter: 'score', atLeast: 10 } } }[trigger] ?? { event: 'doorOpen' };
  return { id, on, do: [{ say: trigger === 'when' ? 'Ten points!' : 'Something happened' }] };
}

/** A new script's code: what a script can do, in a few lines. */
export const SCRIPT_TEMPLATE = `// A game script: it runs in a sandbox (a worker with a time limit).
// on(type, [match], fn), every(s, fn), after(s, fn), onStart(fn), onFrame(fn(dt)),
// flag/setFlag, counter/add/setCounter, say, emit(type, fields), act(worldAction),
// enableRule/disableRule, log, world { time, place, agent(n), group(n), object(n), player() },
// self (what it belongs to), store (kept when the script is changed).
onStart(() => say('The game begins'));
on('doorOpen', (e) => {
  add('doorsOpened');
  if (counter('doorsOpened') >= 3) setFlag('allOpen');
});
`;

/** A script's new id, not yet used. */
export function scriptId(scripts = []) {
  const used = new Set(scripts.map((s) => s?.id));
  for (let i = scripts.length + 1; ; i++) if (!used.has(`script${i}`)) return `script${i}`;
}

const firedText = (F) => (F ? `fired ${F.fired}${F.last != null ? ` · ${F.last} s` : ''}` : '');
const targetText = (t) => {
  if (!t || typeof t !== 'object') return '';
  const k = TARGET_KINDS.find((q) => t[q] != null);
  return k ? `${k} ${t[k]}` : '';
};

export function mountLogicPanel(root, o = {}) {
  const state = { open: null }; // { kind: 'rule' | 'script', id, isNew, text, name, tKind, tName }
  const logic = () => normalizeLogic(clone(o.get?.() ?? null));
  let lastSig = null;
  const sigOf = () => JSON.stringify(o.get?.() ?? null);

  const editRules = (fn) => o.edit?.(fn);

  function refresh() {
    lastSig = sigOf();
    const L = logic();
    const D = o.debug?.() ?? null;
    const scroll = root.scrollTop;
    root.replaceChildren();
    root.append(el('h3', {}, '⚙ Game logic', el('span', { class: 'muted' }, 'the scene’s rules and scripts')));

    // ---------------- rules
    root.append(el('h4', {}, `Rules (${L.rules.length})`));
    if (!L.rules.length) root.append(el('p', { class: 'muted small' }, 'No rules yet. A rule: on an event (or at the start, every s, after s, when a condition becomes true), if a condition holds, do actions.'));
    const fired = new Map((D?.rules ?? []).map((r) => [r.id, r]));
    for (const r of L.rules) {
      const F = fired.get(r.id);
      const row = el('div', { class: 'row logicRule', 'data-rule': r.id },
        el('input', { type: 'checkbox', checked: r.enabled !== false, title: 'On / off', onchange: (e) => (editRules((M) => { const q = M.rules.find((x) => x.id === r.id); if (q) e.target.checked ? delete q.enabled : (q.enabled = false); }), refresh()) }),
        el('span', { class: 'small grow' }, ruleText(r)),
        el('span', { class: 'muted small', title: 'While the game plays: how often it fired, and when last', 'data-id': 'fired' }, firedText(F)),
        el('button', { type: 'button', title: 'Edit this rule', 'data-act': 'editRule', onclick: () => openRule(r.id) }, '✎'),
        el('button', { type: 'button', title: 'Delete this rule', 'data-act': 'deleteRule', onclick: () => deleteRule(r.id) }, '✕'),
      );
      root.append(row);
      if (state.open?.kind === 'rule' && state.open.id === r.id) root.append(ruleEditor(L));
    }
    if (state.open?.kind === 'rule' && state.open.isNew) root.append(ruleEditor(L));
    const trig = el('select', { title: 'What starts the new rule', 'data-id': 'trigger' }, ...TRIGGERS.map((t) => el('option', { value: t }, { event: 'on an event', start: 'at the start', every: 'every … s', after: 'after … s', when: 'when a condition' }[t])));
    root.append(el('div', { class: 'row' }, el('button', { type: 'button', 'data-act': 'addRule', title: 'A new rule (opened here; saved with Save)', onclick: () => newRule(trig.value) }, '＋ Rule'), trig));

    // ---------------- scripts
    root.append(el('h4', {}, `Scripts (${L.scripts.length})`));
    if (!L.scripts.length) root.append(el('p', { class: 'muted small' }, 'No scripts yet. A script is JavaScript run in a sandbox: it listens to the world’s events and sets flags and counters the rules share.'));
    root.append(el('div', { class: 'row' },
      el('label', { class: 'small', title: 'A script that runs longer than this (an endless loop) is stopped and reported; saved with the scene' }, 'Time limit (ms) '),
      el('input', { type: 'number', min: LOGIC_LIMIT_RANGE[0], max: LOGIC_LIMIT_RANGE[1], step: 50, value: logicLimit(L), style: 'width:80px', 'data-id': 'limitMs', onchange: (e) => setLimit(e.target.value) }),
    ));
    const run = new Map((D?.scripts ?? []).map((s) => [s.id, s]));
    for (const s of L.scripts) {
      const R = run.get(s.id);
      const chk = checkScript(s.source ?? '');
      const bad = R?.stopped || !chk.ok;
      const st = !chk.ok ? chk.error : R?.stopped ? R.stopped : R ? `running · v${R.version}${R.handlers?.length ? ` · on ${[...new Set(R.handlers)].join(', ')}` : ''}${R.errors ? ` · ${R.errors} error${R.errors > 1 ? 's' : ''}` : ''}` : `${String(s.source ?? '').split('\n').length} lines`;
      root.append(
        el('div', { class: 'row logicScript', 'data-script': s.id },
          el('input', { type: 'checkbox', checked: s.enabled !== false, title: 'On / off', onchange: (e) => (editRules((M) => { const q = M.scripts.find((x) => x.id === s.id); if (q) e.target.checked ? delete q.enabled : (q.enabled = false); }), refresh()) }),
          el('span', { class: 'grow' }, el('b', {}, s.name ?? s.id), targetText(s.target) ? el('span', { class: 'muted small' }, ` · ${targetText(s.target)}`) : null),
          el('span', { class: `small ${bad ? 'bad' : 'muted'}`, 'data-id': 'scriptState' }, st),
          el('button', { type: 'button', title: 'Edit this script', 'data-act': 'editScript', onclick: () => openScript(s.id) }, '✎'),
          el('button', { type: 'button', title: 'Delete this script', 'data-act': 'deleteScript', onclick: () => deleteScript(s.id) }, '✕'),
        ),
      );
      if (state.open?.kind === 'script' && state.open.id === s.id) root.append(scriptEditor(L));
    }
    if (state.open?.kind === 'script' && state.open.isNew) root.append(scriptEditor(L));
    root.append(el('div', { class: 'row' }, el('button', { type: 'button', 'data-act': 'addScript', title: 'A new script from an example (saved with Save)', onclick: () => newScript() }, '＋ Script')));

    // ---------------- while playing
    const live = el('div', { class: 'logicLive', 'data-id': 'live' });
    root.append(live);
    fillLive(live, D);
    root.scrollTop = scroll;
  }

  function fillLive(live, D) {
    live.replaceChildren();
    if (!D) {
      live.append(el('p', { class: 'muted small' }, 'Play the scene to see the rules fire and the scripts run (flags, counters, errors, the trace).'));
      return;
    }
    live.append(el('h4', {}, `Playing · ${D.t} s${D.sandbox === 'worker' ? ' · scripts in a worker' : ''}`));
    const kv = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ') || '—';
    live.append(el('div', { class: 'small' }, el('b', {}, 'Flags: '), kv(D.flags)));
    live.append(el('div', { class: 'small' }, el('b', {}, 'Counters: '), kv(D.counters)));
    if (D.errors?.length) {
      live.append(el('div', { class: 'small bad' }, el('b', {}, 'Errors:')));
      for (const e of D.errors.slice(-6)) live.append(el('div', { class: 'small bad', 'data-id': 'error' }, `${e.t} s · ${e.script} (${e.where}): ${e.message}`));
    }
    const tr = (D.trace ?? []).slice(-8);
    if (tr.length) {
      live.append(el('div', { class: 'small' }, el('b', {}, 'Trace:')));
      for (const t of tr) live.append(el('div', { class: `small ${t.error ? 'bad' : 'muted'}` }, `${t.t} s · ${t.rule ? `rule ${t.rule}` : t.script ? `script ${t.script}` : ''}${t.on ? ` on ${t.on}` : ''}${t.log ? `: ${t.log}` : ''}${t.error ? `: ${t.error}` : ''}`));
    }
  }

  /** The scene's script time limit (ms), kept in range; the default (1000) is not written. */
  function setLimit(v) {
    const ms = logicLimit({ limitMs: v });
    if (ms === logicLimit(logic())) return refresh();
    editRules((L) => (ms === 1000 ? delete L.limitMs : (L.limitMs = ms)));
    refresh();
  }

  // ---------------- the rule editor
  function openRule(id) {
    const r = logic().rules.find((q) => q.id === id);
    if (!r) return;
    state.open = { kind: 'rule', id, isNew: false, text: JSON.stringify(r, null, 2) };
    refresh();
  }
  function newRule(trigger) {
    const L = logic();
    const r = ruleTemplate(trigger, L.rules);
    state.open = { kind: 'rule', id: r.id, isNew: true, text: JSON.stringify(r, null, 2) };
    refresh();
  }
  /** The rule being edited: its problems ([] when it checks), the rule (or null). */
  function ruleProblems(L, text) {
    let r;
    try {
      r = JSON.parse(text);
    } catch (err) {
      return { problems: [`Not JSON: ${err.message}`], rule: null };
    }
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { problems: ['A rule is an object: { id, on, if?, do }'], rule: null };
    if (!r.id) return { problems: ['The rule needs an id'], rule: null };
    const others = L.rules.filter((q) => q.id !== state.open.id);
    if (others.some((q) => q.id === r.id)) return { problems: [`The id "${r.id}" is used by another rule`], rule: null };
    const i = others.length;
    const list = [...others, r];
    const problems = checkRules(list).filter((p) => p.startsWith(`rules[${i}]`) || p.includes('used twice') || p.includes(`"${r.id}"`));
    return { problems, rule: r };
  }
  function ruleEditor(L) {
    const S = state.open;
    const msg = el('div', { class: 'small', 'data-id': 'ruleCheck' });
    const ta = el('textarea', { class: 'logicCode', rows: 10, spellcheck: 'false', 'data-id': 'ruleText' });
    ta.value = S.text;
    const save = el('button', { type: 'button', 'data-act': 'saveRule', title: 'Save the rule (one undo step)', onclick: () => saveRule() }, 'Save');
    const show = () => {
      const { problems } = ruleProblems(L, S.text);
      msg.className = `small ${problems.length ? 'bad' : 'good'}`;
      msg.textContent = problems.length ? problems.join('; ') : `✓ ${ruleText(JSON.parse(S.text))}`;
      save.disabled = problems.length > 0;
    };
    ta.addEventListener('input', () => ((S.text = ta.value), show()));
    tabIndents(ta, (v) => ((S.text = v), show()));
    show();
    return el('div', { class: 'logicEditor' },
      el('p', { class: 'muted small' }, 'on: { event, match?, count? } | { start: true } | { every: s } | { after: s } | { when: condition }; if?: condition; do: [say, set { flags, add, counters }, emit, wait, if/then/else, enable, disable, log, or a world action]; once?, cooldown?'),
      ta, msg,
      el('div', { class: 'row' }, save, el('button', { type: 'button', 'data-act': 'cancel', onclick: () => ((state.open = null), refresh()) }, 'Cancel')),
    );
  }
  function saveRule() {
    const S = state.open;
    if (S?.kind !== 'rule') return false;
    const { problems, rule } = ruleProblems(logic(), S.text);
    if (problems.length || !rule) return false;
    editRules((L) => {
      const i = L.rules.findIndex((q) => q.id === S.id);
      if (i >= 0 && !S.isNew) L.rules[i] = rule;
      else L.rules.push(rule);
    });
    state.open = null;
    refresh();
    return true;
  }
  function deleteRule(id) {
    const L = logic();
    const rest = L.rules.filter((q) => q.id !== id);
    const bad = checkRules(rest);
    if (bad.length && !checkRules(L.rules).length) {
      o.notify?.(`Other rules need "${id}": ${bad.join('; ')}`);
      return false;
    }
    editRules((M) => (M.rules = M.rules.filter((q) => q.id !== id)));
    if (state.open?.id === id) state.open = null;
    refresh();
    return true;
  }

  // ---------------- the script editor
  function openScript(id) {
    const s = logic().scripts.find((q) => q.id === id);
    if (!s) return;
    const k = TARGET_KINDS.find((q) => s.target?.[q] != null) ?? '';
    state.open = { kind: 'script', id, isNew: false, text: s.source ?? '', name: s.name ?? '', tKind: k, tName: k ? String(s.target[k]) : '' };
    refresh();
  }
  function newScript() {
    const id = scriptId(logic().scripts);
    state.open = { kind: 'script', id, isNew: true, text: SCRIPT_TEMPLATE, name: '', tKind: '', tName: '' };
    refresh();
  }
  function scriptEditor() {
    const S = state.open;
    const msg = el('div', { class: 'small', 'data-id': 'scriptCheck' });
    const ta = el('textarea', { class: 'logicCode', rows: 14, spellcheck: 'false', 'data-id': 'scriptText' });
    ta.value = S.text;
    const save = el('button', { type: 'button', 'data-act': 'saveScript', title: 'Save the script (one undo step; loaded again at once while the game plays)', onclick: () => saveScript() }, 'Save');
    const show = () => {
      const c = checkScript(S.text);
      msg.className = `small ${c.ok ? 'good' : 'bad'}`;
      msg.textContent = c.ok ? '✓ The code checks' : c.error;
      save.disabled = !c.ok;
    };
    ta.addEventListener('input', () => ((S.text = ta.value), show()));
    tabIndents(ta, (v) => ((S.text = v), show()));
    show();
    const name = el('input', { type: 'text', placeholder: S.id, value: S.name, title: 'Its name', 'data-id': 'scriptName', style: 'width:110px', oninput: (e) => (S.name = e.target.value) });
    const tk = el('select', { title: 'What it belongs to (its self)', 'data-id': 'targetKind', onchange: (e) => (S.tKind = e.target.value) }, el('option', { value: '', selected: !S.tKind }, 'the scene'), ...TARGET_KINDS.map((k) => el('option', { value: k, selected: S.tKind === k }, TARGET_LABEL[k])));
    const tn = el('input', { type: 'text', placeholder: 'its name', value: S.tName, title: 'The object’s, agent’s or group’s name', 'data-id': 'targetName', style: 'width:110px', oninput: (e) => (S.tName = e.target.value) });
    return el('div', { class: 'logicEditor' },
      el('div', { class: 'row' }, el('span', { class: 'small' }, `${S.id}:`), name, el('span', { class: 'small' }, 'belongs to'), tk, tn),
      ta, msg,
      el('div', { class: 'row' }, save, el('button', { type: 'button', 'data-act': 'cancel', onclick: () => ((state.open = null), refresh()) }, 'Cancel')),
    );
  }
  function saveScript() {
    const S = state.open;
    if (S?.kind !== 'script' || !checkScript(S.text).ok) return false;
    editRules((L) => {
      const i = L.scripts.findIndex((q) => q.id === S.id);
      const prev = i >= 0 ? L.scripts[i] : null;
      const s = { id: S.id, ...(S.name.trim() ? { name: S.name.trim() } : {}), ...(S.tKind && S.tName.trim() ? { target: { [S.tKind]: S.tName.trim() } } : {}), ...(prev?.enabled === false ? { enabled: false } : {}), source: S.text };
      if (i >= 0) L.scripts[i] = s;
      else L.scripts.push(s);
    });
    state.open = null;
    refresh();
    return true;
  }
  function deleteScript(id) {
    editRules((L) => (L.scripts = L.scripts.filter((q) => q.id !== id)));
    if (state.open?.id === id) state.open = null;
    refresh();
    return true;
  }

  // (a row by its id: any id, no selector built from it)
  const rowOf = (cls, key, id) => [...root.querySelectorAll(`.${cls}`)].find((e) => e.dataset[key] === id) ?? null;

  /** The play view anew (twice a second), and the lists anew when the scene's logic changed elsewhere (undo, the assistant). */
  function tick() {
    if (!state.open && sigOf() !== lastSig) return refresh();
    const live = root.querySelector('[data-id="live"]');
    if (live) fillLive(live, o.debug?.() ?? null);
    // (the scripts' state while playing: without a rebuild, so an open editor keeps its text)
    const D = o.debug?.();
    if (!D) return;
    for (const r of D.rules ?? []) {
      const span = rowOf('logicRule', 'rule', r.id)?.querySelector('[data-id="fired"]');
      if (span) span.textContent = firedText(r);
    }
    for (const s of D.scripts ?? []) {
      const span = rowOf('logicScript', 'script', s.id)?.querySelector('[data-id="scriptState"]');
      if (!span) continue;
      span.textContent = s.stopped ? s.stopped : `running · v${s.version}${s.errors ? ` · ${s.errors} error${s.errors > 1 ? 's' : ''}` : ''}`;
      span.className = `small ${s.stopped ? 'bad' : 'muted'}`;
    }
  }

  refresh();
  return { el: root, refresh, tick, editing: () => !!state.open, saveRule, saveScript, open: () => state.open };
}

/** Tab in a code field: two spaces, not the next field. */
function tabIndents(ta, set) {
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
    ta.value = ta.value.slice(0, a) + '  ' + ta.value.slice(b);
    ta.selectionStart = ta.selectionEnd = a + 2;
    set(ta.value);
  });
}

/** The pane in the editor: ⚙ Logic in the scene's tools. */
export class LogicPanel {
  constructor(ed) {
    this.ed = ed;
    // (the running game's logic: logic/logicRunner.js LogicRunner.current, loaded as the assistant's tools do)
    this.runner = null;
    import('../logic/logicRunner.js').then((m) => (this.runner = m.LogicRunner)).catch(() => {});
    this.btn = el('button', { class: 'sceneLogic', title: 'The scene’s game logic: rules and scripts (FEAT-152)', onclick: () => this.toggle() }, '⚙ Logic');
    (ed.sceneTools ?? ed.bar)?.append?.(this.btn);
    this.panel = el('div', { id: 'logicPanel', hidden: true });
    document.body.append(this.panel);
    registerPane(this.panel, { module: 'scene', id: 'logic', label: 'Game logic', side: 'float', sides: ['left', 'right', 'float'], onChange: (hidden) => (hidden ? this.stop() : this.start()) });
    this.ui = mountLogicPanel(this.panel, {
      get: () => ed.ctx.scene?.logic ?? null,
      edit: (fn) => {
        ed.snapshot();
        const C = ed.ctx;
        C.scene.logic = normalizeLogic(C.scene.logic);
        fn(C.scene.logic);
        ed.files?.changed?.();
      },
      debug: () => this.runner?.current?.debug?.() ?? null,
      notify: (t) => (globalThis.alert ? globalThis.alert(t) : console.warn(t)),
    });
    this.timer = null;
  }

  toggle() {
    this.panel.hidden = !this.panel.hidden;
    if (this.panel.hidden) this.stop();
    else (this.ui.refresh(), this.start());
  }

  hide() {
    this.panel.hidden = true;
    this.stop();
  }

  start() {
    if (this.timer || this.panel.hidden) return;
    this.timer = setInterval(() => (this.panel.hidden ? this.stop() : this.ui.tick()), 500);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}
