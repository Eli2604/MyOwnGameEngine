/**
 * The 🤖 Assistant pane (PLAN3 FM), opened from the editor's top bar: ask a model about
 * what is marked in the editor ("rig this", "paint this wall as old brick", "place a forest here")
 * and let it act through the editor's own commands (editor/assistantApi.js), every change previewed
 * (a ghost in the view, what would change) with Apply / Discard, applied as one undo step.
 *
 *   Chat        a local Ollama (http://127.0.0.1:11434; the model picked from its /api/tags), the
 *               tool loop run here (editor/assistantOllama.js), each tool call shown; works without
 *               the bridge. If Ollama is not running, the pane says so and how to start it.
 *   MCP bridge  connect the editor to scripts/mcp-server.mjs (an MCP server over stdio that Claude
 *               Code, Claude Desktop or an Ollama MCP client runs) with the token it prints: their
 *               tool calls are done here (editor/assistantBridge.js), their previews shown here too.
 */
import { AssistantApi } from './assistantApi.js';
import { ollamaTools, TOOL_GROUPS, pickToolGroups, toolsOfGroups, moreToolsTool } from './assistantTools.js';
import { chatLoop, ollamaModels, systemPrompt, OLLAMA_BASE } from './assistantOllama.js';
import { BridgeClient } from './assistantBridge.js';
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';

const KEY = 'fireEditor.assistant';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};
const save = (s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* (no storage: this page only) */
  }
};
const short = (v, n = 140) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

export class AssistantPane {
  constructor(ed) {
    this.ed = ed;
    this.api = ed.assistantApi ?? (ed.assistantApi = new AssistantApi(ed));
    this.set = { base: OLLAMA_BASE, model: '', port: 5245, token: '', confirm: false, autoApply: false, tools: 'smart', ...load() };
    this.api.confirmRemote = !!this.set.confirm;
    this.messages = [];
    this.cards = new Map(); // previewId → its card
    this.bridge = new BridgeClient(this.api, { onStatus: (s, d) => this.bridgeStatus(s, d), onCall: (q, r) => this.remoteCall(q, r) });
    this.build();
    this.api.on((e) => this.onApi(e));
    this.loadModels();
  }
  get shown() {
    return !this.root.hidden;
  }
  toggle(show = this.root.hidden) {
    this.root.hidden = !show;
    document.body.classList.toggle('assistantOn', show);
    // (asked for: unfolded from its tab, ui/panes.js)
    if (show) (this.pane?.set(false), this.q.focus?.());
  }
  keep() {
    save(this.set);
  }

  build() {
    const S = this.set;
    const btn = (label, title, fn, cls = '') => el('button', { type: 'button', title, class: cls, onclick: fn }, label);
    this.root = el('div', { id: 'assistantPane', hidden: true });
    // the chat with a local model
    this.base = el('input', { type: 'text', value: S.base, title: 'Ollama’s address (this machine only)', spellcheck: 'false' });
    this.base.addEventListener('change', () => ((S.base = this.base.value.trim() || OLLAMA_BASE), this.keep(), this.loadModels()));
    this.model = el('select', { title: 'The model (one that can use tools: qwen2.5, llama3.1, mistral-nemo…)' });
    this.model.addEventListener('change', () => ((S.model = this.model.value), this.keep()));
    this.status = el('div', { class: 'status' }, 'Looking for Ollama…');
    const auto = el('input', { type: 'checkbox' });
    auto.checked = !!S.autoApply;
    auto.addEventListener('change', () => ((S.autoApply = auto.checked), this.keep()));
    const toolSet = el('select', { title: 'The tools sent with each question. All: ~26 000 tokens, minutes of reading for a local model on a CPU, more than a small window. Picked: the groups the question’s words call for (~2 000–8 000 tokens); the model can load more (moreTools).' },
      el('option', { value: 'smart' }, 'Picked from the question'),
      el('option', { value: 'all' }, 'All (a big model)'));
    toolSet.value = S.tools === 'all' ? 'all' : 'smart';
    toolSet.addEventListener('change', () => ((S.tools = toolSet.value), this.keep()));
    this.log = el('div', { class: 'log', 'aria-live': 'polite' });
    this.q = el('textarea', { rows: 3, placeholder: 'Ask about what is selected… (Enter sends, Shift+Enter a new line)' });
    this.q.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), this.send());
    });
    this.sendBtn = btn('Send', 'Ask the model', () => this.send(), 'send');
    this.stopBtn = btn('■', 'Stop', () => this.abort?.abort(), 'stop');
    this.stopBtn.hidden = true;
    // the MCP bridge
    const port = el('input', { type: 'number', value: S.port, min: 1, max: 65535, title: 'The bridge’s port (its --port; 5245 by default)' });
    const token = el('input', { type: 'password', value: S.token, placeholder: 'token the bridge printed', autocomplete: 'off', spellcheck: 'false' });
    const confirm = el('input', { type: 'checkbox' });
    confirm.checked = !!S.confirm;
    confirm.addEventListener('change', () => ((S.confirm = this.api.confirmRemote = confirm.checked), this.keep()));
    this.bridgeBtn = btn('Connect', 'Connect the editor to the MCP bridge', () => {
      if (this.bridge.status !== 'off') return this.bridge.close();
      S.port = Number(port.value) || 5245;
      S.token = token.value.trim();
      this.keep();
      this.bridge.connect({ port: S.port, token: S.token });
    });
    this.bridgeLine = el('div', { class: 'status' }, 'Not connected.');
    this.root.append(
      el('div', { class: 'head' }, el('b', {}, '🤖 Assistant'), el('span', { class: 'grow' }), btn('🗑', 'Clear the conversation', () => this.clear()), btn('✕', 'Close the assistant', () => this.ed.openAssistant(false))),
      el('div', { class: 'row' }, el('label', {}, 'Ollama'), this.base, btn('⟳', 'Look for Ollama and its models again', () => this.loadModels())),
      el('div', { class: 'row' }, el('label', {}, 'Model'), this.model),
      el('div', { class: 'row' }, el('label', {}, 'Tools'), toolSet),
      this.status,
      el('label', { class: 'check', title: 'Off: the model’s changes wait for your Apply' }, auto, ' Apply the model’s changes without asking (undo still takes them back)'),
      this.log,
      el('div', { class: 'ask' }, this.q, el('div', { class: 'btns' }, this.sendBtn, this.stopBtn)),
      el(
        'details',
        { class: 'bridge' },
        el('summary', {}, '🔌 MCP bridge (Claude Code, Claude Desktop, other MCP clients)'),
        el('p', { class: 'hint' }, 'Run the bridge from your MCP client (claude mcp add engine -- node scripts/mcp-server.mjs), then paste the token it prints (its stderr, or ask the client for bridgeStatus) and connect. Local only: 127.0.0.1.'),
        el('div', { class: 'row' }, el('label', {}, 'Port'), port, el('label', {}, 'Token'), token),
        el('div', { class: 'row' }, this.bridgeBtn, el('label', { class: 'check', title: 'On: a change the client asks to apply at once waits for your Apply here' }, confirm, ' Confirm each change')),
        this.bridgeLine,
      ),
    );
    document.body.append(this.root);
    // (folds to a tab at its edge, in every module: ui/panes.js)
    this.pane = registerPane(this.root, { module: '*', id: 'assistant', label: 'Assistant', side: 'right', onChange: (h) => document.body.classList.toggle('assistantOn', !h && !this.root.hidden) });
    this.say('hint', 'Select something in the editor, then ask: “what is this?”, “paint this wall as brick”, “place a broadleaf forest at 20, 30”, “make it rain”. Changes are previewed (a cyan ghost in the view) until you Apply.');
  }

  // ------------------------------------------------------------------ the log

  say(kind, text, extra = null) {
    const d = el('div', { class: `msg ${kind}` });
    if (text) d.append(el('div', { class: 'text' }, text));
    if (extra) d.append(extra);
    this.log.append(d);
    this.log.scrollTop = this.log.scrollHeight;
    return d;
  }
  clear() {
    this.messages = [];
    this.groups.clear();
    this.log.replaceChildren();
  }
  /** A tool call shown: its name and arguments, what it returned (a picture shown). */
  showTool(name, args, result, who = '') {
    const box = el('div', { class: 'tool' });
    box.append(el('div', { class: 'call' }, `${who}⚙ ${name}`, el('span', { class: 'args' }, ` ${short(args ?? {}, 120)}`)));
    if (result?.error) box.append(el('div', { class: 'err' }, result.error));
    else if (result?.image) box.append(el('img', { src: result.image, alt: 'The view', class: 'shot' }));
    else if (!result?.preview) box.append(el('div', { class: 'res' }, short(result, 220)));
    this.say('toolMsg', '', box);
  }
  /** A preview's card: what would change, Apply / Discard. */
  card(P) {
    const box = el('div', { class: 'preview' });
    box.append(el('div', { class: 'sum' }, `👁 ${P.summary ?? P.tool}`));
    if (P.changes?.length) box.append(el('ul', { class: 'changes' }, ...P.changes.slice(0, 8).map((c) => el('li', {}, `${c.path}: ${short(c.from ?? '—', 50)} → ${short(c.to ?? '—', 50)}`))));
    const state = el('span', { class: 'state' }, P.waitingForUser ? 'The client asks to apply it.' : '');
    const apply = el('button', { type: 'button', class: 'apply', onclick: () => this.applyCard(P.previewId) }, 'Apply');
    const drop = el('button', { type: 'button', onclick: () => this.api.call('discardPreview', { previewId: P.previewId }, { source: 'user' }) }, 'Discard');
    box.append(el('div', { class: 'btns' }, apply, drop, state));
    this.cards.set(P.previewId, { box, state, apply, drop });
    this.say('previewMsg', '', box);
  }
  async applyCard(id) {
    const r = await this.api.call('applyPreview', { previewId: id }, { source: 'user' });
    if (r?.error) this.cardDone(id, `✕ ${r.error}`);
  }
  cardDone(id, text) {
    const c = this.cards.get(id);
    if (!c) return;
    c.apply.disabled = c.drop.disabled = true;
    c.state.textContent = text;
    this.cards.delete(id);
  }
  onApi(e) {
    if (e.type === 'preview') this.card(e);
    else if (e.type === 'discarded') for (const id of e.ids) this.cardDone(id, 'Discarded.');
    else if (e.type === 'applied') {
      // (the card of the preview applied, else the change said in a line)
      const done = [...this.cards.keys()].find((k) => this.cards.get(k).box.querySelector?.('.sum')?.textContent?.includes(e.summary));
      if (done) this.cardDone(done, '✓ Applied (Ctrl+Z undoes it).');
      else this.say('applied', `✓ ${e.summary}`);
    }
  }

  // ------------------------------------------------------------------ Ollama

  async loadModels() {
    const S = this.set;
    this.status.textContent = `Looking for Ollama at ${S.base}…`;
    this.status.className = 'status';
    try {
      const names = await ollamaModels({ base: S.base });
      this.model.replaceChildren(...names.map((n) => el('option', { value: n }, n)));
      if (!names.length) throw new Error('Ollama is running but has no models: pull one that can use tools (ollama pull qwen2.5), then ⟳.');
      this.model.value = names.includes(S.model) ? S.model : names.find((n) => /qwen|llama3|mistral|hermes|command-r|granite/i.test(n)) ?? names[0];
      S.model = this.model.value;
      this.keep();
      this.status.textContent = `Ollama: ${names.length} model${names.length > 1 ? 's' : ''}.`;
      this.ok = true;
    } catch (e) {
      this.ok = false;
      this.status.textContent = e.message;
      this.status.className = 'status bad';
    }
  }
  async send() {
    const text = this.q.value.trim();
    if (!text || this.busy) return;
    this.q.value = '';
    this.say('user', text);
    const S = this.set;
    const sel = await this.api.call('getSelection', {}, { source: 'ollama' });
    // (the open notes near the selection: context for the model, editor/annotations.js)
    let annotations = [];
    try {
      annotations = this.api.annotationsContext?.() ?? [];
    } catch (e) {
      console.warn('assistant: the notes not read', e);
    }
    const sys = { role: 'system', content: systemPrompt({ selection: sel, annotations }) };
    if (this.messages[0]?.role === 'system') this.messages[0] = sys;
    else this.messages.unshift(sys);
    this.messages.push({ role: 'user', content: text });
    this.busy = true;
    this.sendBtn.disabled = true;
    this.stopBtn.hidden = false;
    this.abort = new AbortController();
    const wait = this.say('wait', '…');
    try {
      await chatLoop({
        base: S.base,
        model: S.model || this.model.value,
        messages: this.messages,
        tools: ollamaTools(undefined, { autoApply: S.autoApply }),
        signal: this.abort.signal,
        call: (name, args) => this.api.call(name, S.autoApply ? args : { ...args, apply: undefined }, { source: 'ollama' }),
        onEvent: (e) => {
          if (e.type === 'tool') this.showTool(e.name, e.args, e.result);
          else if (e.type === 'say' && e.content) this.say('bot', e.content);
          else if (e.type === 'reply') this.say('bot', e.content || '(no answer)');
        },
      });
    } catch (e) {
      this.say('error', e?.name === 'AbortError' ? 'Stopped.' : e.message);
    } finally {
      wait.remove();
      this.busy = false;
      this.sendBtn.disabled = false;
      this.stopBtn.hidden = true;
    }
  }

  /** The tool definitions sent now: all, or the conversation's groups and moreTools. */
  toolDefs() {
    const auto = { autoApply: this.set.autoApply };
    if (this.set.tools === 'all') return ollamaTools(undefined, auto);
    const have = [...this.groups];
    const defs = ollamaTools(toolsOfGroups(have), auto);
    return have.length < Object.keys(TOOL_GROUPS).length ? [...defs, moreToolsTool(have)] : defs;
  }
  /** moreTools: the groups asked for are added (their tools come with the next step). */
  moreTools(args) {
    const asked = [].concat(args?.groups ?? []).map(String);
    const known = asked.filter((g) => TOOL_GROUPS[g]);
    if (!known.length) return { error: `No such group: ${asked.join(', ') || '(none)'}. The groups: ${Object.keys(TOOL_GROUPS).join(', ')}.` };
    known.forEach((g) => this.groups.add(g));
    return { loaded: known, tools: toolsOfGroups(known).map((t) => t.name), note: 'They are yours from your next step on.' };
  }

  // ------------------------------------------------------------------ the bridge

  bridgeStatus(s, detail) {
    this.bridgeBtn.textContent = s === 'off' ? 'Connect' : 'Disconnect';
    this.bridgeLine.textContent = { off: 'Not connected.', connecting: `Connecting… ${detail}`, connected: `Connected: ${detail}`, error: `✕ ${detail}` }[s] ?? s;
    this.bridgeLine.className = `status ${s === 'error' ? 'bad' : s === 'connected' ? 'good' : ''}`;
  }
  remoteCall(q, r) {
    if (q.kind === 'resource') return;
    this.showTool(q.name, q.args, r.result ?? { error: r.error }, '🔌 ');
  }
}
