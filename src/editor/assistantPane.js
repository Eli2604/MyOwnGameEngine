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
import { chatLoop, ollamaModels, ollamaPs, deviceShare, classifyFailure, systemPrompt, OLLAMA_BASE } from './assistantOllama.js';
import { BridgeClient } from './assistantBridge.js';
import { routeIntent } from './assistantIntent.js';
import { openaiChatLoop, escalationChain, taskChoice } from './assistantRemote.js';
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
    this.set = {
      base: OLLAMA_BASE,
      model: '',
      routerModel: '',
      taskModels: {},
      port: 5245,
      token: '',
      confirm: false,
      autoApply: false,
      // (FEAT-7: the model's words shown as they come; ■ Stop keeps what came)
      stream: true,
      tools: 'smart',
      fallbacks: [],
      remote: { allow: false, base: '', model: '', key: '', label: '' },
      ...load(),
    };
    this.set.remote = { allow: false, base: '', model: '', key: '', label: '', ...(this.set.remote ?? {}) };
    this.set.fallbacks = Array.isArray(this.set.fallbacks) ? this.set.fallbacks : String(this.set.fallbacks ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    this.api.confirmRemote = !!this.set.confirm;
    this.messages = [];
    this.cards = new Map(); // previewId → its card
    this.groups = new Set();
    this.attachments = [];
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
  /** The ⚙ Config overlay (editor/configPage.js): the assistant's settings and every helper tool's. */
  async openConfig() {
    const { openConfigPage } = await import('./configPage.js');
    return openConfigPage({ ed: this.ed, pane: this });
  }
  /** The settings changed elsewhere (the config page): show them in the pane's own controls. */
  syncFromConfig() {
    const S = this.set;
    if (this.base) this.base.value = S.base;
    if (this.routerModel) this.routerModel.value = S.routerModel ?? '';
    if (this.fallbacks) this.fallbacks.value = (S.fallbacks ?? []).join(', ');
    if (this.attachInput) this.attachInput.accept = 'image/*,video/*,.ply,.xyz,.pts,.csv,.txt,.pdf,.dxf,.dwg,.svg';
    if (this.model && [...this.model.options].some((o) => o.value === S.model)) this.model.value = S.model;
    this.api.confirmRemote = !!S.confirm;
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
    this.routerModel = el('select', { title: 'Cheap local model that finds intent and splits work; may not need tool calling.' });
    this.routerModel.addEventListener('change', () => ((S.routerModel = this.routerModel.value), this.keep()));
    this.taskModels = el('textarea', { rows: 2, title: 'Task-specific model map, for example {"general":"qwen3-coder-agent","generation":"claude-opus-5-5","objects":"qwen3-coder-agent"}', placeholder: '{"general":"","editor":"","objects":"","generation":"","animation":"","annotations":""}', spellcheck: 'false' });
    this.taskModels.value = JSON.stringify(S.taskModels ?? {}, null, 2);
    this.taskModels.addEventListener('change', () => {
      try {
        S.taskModels = JSON.parse(this.taskModels.value || '{}');
        this.taskModels.classList.remove('bad');
        this.keep();
      } catch (e) {
        this.taskModels.classList.add('bad');
        this.status.textContent = `Task model map: ${e.message}`;
        this.status.className = 'status bad';
      }
    });
    this.fallbacks = el('input', { type: 'text', value: (S.fallbacks ?? []).join(', '), placeholder: 'qwen3-coder-agent-40k, ...', title: 'If a subtask crashes because its context is too full, try these local models in order.', spellcheck: 'false' });
    this.fallbacks.addEventListener('change', () => {
      S.fallbacks = this.fallbacks.value.split(',').map((s) => s.trim()).filter(Boolean);
      this.keep();
    });
    const remoteField = (key, placeholder, password = false) => {
      const input = el('input', { type: password ? 'password' : 'text', value: S.remote?.[key] ?? '', placeholder, spellcheck: 'false', autocomplete: 'off' });
      input.addEventListener('change', () => ((S.remote = { ...S.remote, [key]: input.value.trim() }), this.keep()));
      return input;
    };
    const remoteAllow = el('input', { type: 'checkbox' });
    remoteAllow.checked = !!S.remote?.allow;
    remoteAllow.addEventListener('change', () => ((S.remote = { ...S.remote, allow: remoteAllow.checked }), this.keep()));
    this.remoteBase = remoteField('base', 'https://openrouter.ai/api/v1');
    this.remoteModel = remoteField('model', 'for example an Anthropic Claude model name');
    this.remoteKey = remoteField('key', 'API key (kept in this browser only)', true);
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
    this.attachInput = el('input', { type: 'file', accept: 'image/*,video/*,.ply,.xyz,.pts,.csv,.txt', multiple: true, hidden: true });
    this.attachInput.addEventListener('change', () => this.attachFiles(this.attachInput.files));
    this.attachmentsLine = el('div', { class: 'attachments', hidden: true });
    const attachBtn = btn('📎 Attach', 'Attach pictures, videos or point clouds', () => this.attachInput.click());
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
      el('div', { class: 'row' }, el('label', {}, 'Router'), this.routerModel),
      el('details', { class: 'routeModels' },
        el('summary', {}, 'Task-specific models'),
        el('p', { class: 'hint' }, 'JSON role → Ollama model name. A missing role uses the main model.'),
        this.taskModels),
      el('div', { class: 'row' }, el('label', {}, 'Fallbacks'), this.fallbacks),
      el('details', { class: 'remoteFallback' },
        el('summary', {}, 'Online / GPU endpoint (paid model or rented GPU, opt-in)'),
        el('p', { class: 'hint' }, 'An OpenAI-compatible endpoint: a paid model (for example OpenRouter for Claude) or a rented GPU running Qwen with vLLM or Ollama. If a subtask crashes because context is too full, the assistant tries the local fallback models first, then this endpoint. A Task-specific models value online:<model> (or remote:<model>) runs that role here first. When enabled, the prompt leaves this machine.'),
        el('label', { class: 'check' }, remoteAllow, ' Allow the assistant to send prompts to this online model'),
        el('div', { class: 'row' }, el('label', {}, 'URL'), this.remoteBase),
        el('div', { class: 'row' }, el('label', {}, 'Model'), this.remoteModel),
        el('div', { class: 'row' }, el('label', {}, 'Key'), this.remoteKey),
      ),
      el('div', { class: 'row' }, el('label', {}, 'Tools'), toolSet),
      this.status,
      el('label', { class: 'check', title: 'Off: the model’s changes wait for your Apply' }, auto, ' Apply the model’s changes without asking (undo still takes them back)'),
      this.log,
      el('div', { class: 'ask' }, this.attachmentsLine, el('div', { class: 'attachRow' }, attachBtn, el('span', { class: 'hint' }, 'Images, video, PLY / point clouds')), this.q, el('div', { class: 'btns' }, this.sendBtn, this.stopBtn)),
      this.attachInput,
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
  /** A live subagent/subtask card: its prompt, hierarchy depth, elapsed time, tokens/s and CPU/GPU use. */
  subagentCard({ label, model, role, task, depth = 0, kind = 'local' }) {
    const box = el('div', { class: `subagent depth${Math.min(depth, 3)}` });
    const head = el('div', { class: 'headLine' }, el('b', {}, kind === 'remote' ? 'Subagent (online)' : 'Subagent'), el('span', {}, label));
    const meta = el('div', { class: 'meta' }, `Model: ${model || 'not selected'} · Role: ${role || 'general'}`);
    const prompt = el('div', { class: 'prompt' }, `Prompt: ${short(task || '', 400)}`);
    const phase = el('div', { class: 'phase' }, 'Routing');
    const telemetry = el('div', { class: 'telemetry' }, '⏱ 0.0 s · waiting for tokens…');
    const toolLine = el('div', { class: 'toolLine' });
    box.append(head, meta, prompt, phase, telemetry, toolLine);
    const card = this.say('subagentMsg', '', box);
    const started = Date.now();
    const state = { active: true, elapsed: 0, tokens: null, tps: null, promptTps: null, device: null };
    const paint = () => {
      const secs = ((state.active ? Date.now() - started : state.elapsed) / 1000).toFixed(1);
      const speed = state.tps != null ? `${state.tps} tok/s` : '… tok/s';
      const pt = state.promptTps ? ` · prompt ${state.promptTps} tok/s` : '';
      const tok = state.tokens != null ? ` · ${state.tokens} tokens` : '';
      telemetry.textContent = `⏱ ${secs} s · ${speed}${pt}${tok} · ${state.device || 'CPU/GPU …'}${state.active ? '' : ' (stopped)'}`;
    };
    const update = (u) => {
      if (!u) return;
      if (state.active) state.elapsed = Date.now() - started;
      if (u.generatedTokens != null) state.tokens = u.generatedTokens;
      if (u.generationTokensPerSecond) state.tps = u.generationTokensPerSecond;
      if (u.promptTokensPerSecond) state.promptTps = u.promptTokensPerSecond;
      paint();
    };
    const timer = setInterval(() => { if (state.active) paint(); }, 500);
    const poll = async () => {
      if (!state.active) return;
      try {
        const rows = await ollamaPs({ base: this.set.base });
        const want = String(model ?? '');
        const row = rows.find((r) => r.name === want) ?? rows.find((r) => r.name.split(':')[0] === want.split(':')[0]);
        if (row) state.device = deviceShare(row).label;
      } catch {
        /* (no telemetry this tick) */
      }
      paint();
    };
    const pollTimer = setInterval(poll, 2000);
    poll();
    const stopTimers = () => {
      if (!state.active) return;
      state.active = false;
      state.elapsed = Date.now() - started;
      clearInterval(timer);
      clearInterval(pollTimer);
    };
    paint();
    return {
      box, card, phase, toolLine, telemetry,
      setPhase(text) { phase.textContent = text; card.scrollIntoView?.({ block: 'nearest' }); },
      setTool(name, args) {
        toolLine.textContent = `Tool: ${name} ${short(args ?? {}, 160)}`;
        card.scrollIntoView?.({ block: 'nearest' });
      },
      setModel(name, isRemote = false) {
        meta.textContent = `Model: ${name || 'not selected'} · Role: ${role || 'general'}${isRemote ? ' (online)' : ''}`;
        card.scrollIntoView?.({ block: 'nearest' });
      },
      setUsage(u) { update(u); },
      done(text = 'Done', usage = null) {
        if (usage) update(usage);
        stopTimers();
        paint();
        phase.textContent = text;
        box.classList.add('done');
        card.scrollIntoView?.({ block: 'nearest' });
      },
      failed(text) {
        stopTimers();
        paint();
        phase.textContent = `Failed: ${text}`;
        box.classList.add('failed');
        card.scrollIntoView?.({ block: 'nearest' });
      },
      stop() { stopTimers(); paint(); },
    };
  }
  clear() {
    this.messages = [];
    this.groups.clear();
    this.attachments = [];
    this.renderAttachments();
    this.log.replaceChildren();
  }
  async attachFiles(files) {
    for (const file of [...(files ?? [])]) {
      if (file.size > 200 * 1024 * 1024) {
        this.say('error', `${file.name}: over the 200 MB attachment limit.`);
        continue;
      }
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error ?? new Error(`Could not read ${file.name}.`));
        reader.readAsDataURL(file);
      });
      this.attachments.push({ name: file.name, type: file.type, data });
    }
    this.attachInput.value = '';
    this.renderAttachments();
  }
  renderAttachments() {
    this.attachmentsLine.replaceChildren(...this.attachments.map((a, i) => {
      const remove = el('button', { type: 'button', title: `Remove ${a.name}`, onclick: () => {
        this.attachments.splice(i, 1);
        this.renderAttachments();
      } }, '×');
      return el('span', { class: 'attachment' }, el('b', {}, a.name), remove);
    }));
    this.attachmentsLine.hidden = !this.attachments.length;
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
      this.routerModel.replaceChildren(
        el('option', { value: '' }, 'Main model'),
        ...names.map((n) => el('option', { value: n }, n)),
      );
      this.routerModel.value = names.includes(S.routerModel) ? S.routerModel : '';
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
    if ((!text && !this.attachments.length) || this.busy) return;
    this.q.value = '';
    const attachmentNames = this.attachments.map((a) => a.name);
    this.say('user', [text || 'Use the attached file.', attachmentNames.length ? `📎 ${attachmentNames.join(', ')}` : ''].filter(Boolean).join('\n'));
    const S = this.set;
    this.groups = new Set(pickToolGroups(text));
    if (this.attachments.some((a) => /^image\/|^video\//.test(a.type)) ||
      this.attachments.some((a) => /\.(ply|xyz|pts|csv|txt)$/i.test(a.name))) this.groups.add('generate');
    const attachedText = attachmentNames.length ? `The user attached these files: ${attachmentNames.join(', ')}. Use modelFromPhoto for an image, modelFromPointCloud for a PLY/point cloud, clipFromVideo for a video, or houseFromFloorplan for a floor plan (PDF, DXF, DWG, image); the attachment is supplied automatically to the matching tool.` : '';
    const sel = await this.api.call('getSelection', {}, { source: 'ollama' });
    const navigation = { module: globalThis.document?.body?.dataset?.module ?? null };
    if (navigation.module === 'objects') {
      try {
        const { objectsStage } = await import('./assistantObjects.js');
        const st = await objectsStage(this.api, false);
        const D = st.panel?.doc?.();
        navigation.section = st.panel?.active?.() ?? null;
        if (D?.entry) navigation.openObject = { id: D.entry.id, name: D.entry.name, source: D.entry.source };
      } catch (e) {
        navigation.objectError = e.message;
      }
    }
    sel.navigation = navigation;
    // (the open notes near the selection: context for the model, editor/annotations.js)
    let annotations = [];
    try {
      annotations = this.api.annotationsContext?.() ?? [];
    } catch (e) {
      console.warn('assistant: the notes not read', e);
    }
    const sys = { role: 'system', content: systemPrompt({ selection: sel, annotations, attachments: attachmentNames, navigation }) };
    if (this.messages[0]?.role === 'system') this.messages[0] = sys;
    else this.messages.unshift(sys);
    this.busy = true;
    this.sendBtn.disabled = true;
    this.stopBtn.hidden = false;
    this.abort = new AbortController();
    const wait = this.say('wait', '…');
    try {
      const routerModel = S.routerModel || S.model || this.model.value;
      const routerCard = this.subagentCard({
        label: 'Intent router',
        model: routerModel,
        role: 'router',
        task: text || 'Use attached file',
        depth: 0,
      });
      routerCard.setPhase('Classifying intent and splitting subtasks');
      const route = await routeIntent({
        base: S.base,
        model: routerModel,
        text: [text || 'Use the attached file.', attachedText].filter(Boolean).join('\n'),
        groups: [...this.groups],
      });
      if (route.usage) routerCard.setUsage(route.usage);
      routerCard.done(`Intent: ${route.intent} · ${route.subtasks?.length ?? 0} subtask(s)`, route.usage);
      const subtasks = route.subtasks?.length ? route.subtasks : [{ task: text, role: 'general', groups: ['look', 'scene'] }];
      const modelFor = (role) => S.taskModels?.[role] || S.model || this.model.value;
      const tree = [
        `Task: ${text || 'Use attached file'}${route.error ? ` (router fallback: ${route.error})` : ''}`,
        `└─ Router (${routerModel}) → intent: ${route.intent} · ${subtasks.length} subtask(s)`,
        ...subtasks.map((s, i) => `   ${i === subtasks.length - 1 ? '└' : '├'}─ ${i + 1}. [${s.role}] ${modelFor(s.role)} · ${short(s.task, 120)}`),
      ].join('\n');
      this.say('hint', '', el('pre', { class: 'tree' }, tree));
      const localFallbacks = Array.isArray(S.fallbacks) ? S.fallbacks : [];
      for (let i = 0; i < subtasks.length; i++) {
        if (this.abort.signal.aborted) break;
        const sub = subtasks[i];
        this.groups = new Set(sub.groups?.length ? sub.groups : ['look']);
        const roleModel = modelFor(sub.role);
        const subcard = this.subagentCard({
          label: `Subtask ${i + 1}/${subtasks.length}`,
          model: roleModel,
          role: sub.role,
          task: sub.task,
          depth: 1,
        });
        let first;
        try {
          first = taskChoice(roleModel, S.remote);
        } catch (e) {
          subcard.failed(e.message);
          this.say('error', e.message);
          break;
        }
        const choices = [first, ...escalationChain({ primary: first.model, fallbacks: localFallbacks, remote: S.remote })];
        let reason = 'crashed';
        let finished = false;
        for (let c = 0; c < choices.length; c++) {
          if (this.abort.signal.aborted) break;
          const ch = choices[c];
          const isRemote = ch.kind === 'remote';
          if (c === 0) {
            if (isRemote) subcard.setModel(ch.model, true);
            subcard.setPhase(isRemote ? 'Starting online/GPU generation' : 'Starting Ollama generation');
          } else {
            subcard.setModel(ch.model, isRemote);
            subcard.setPhase(`Retrying on ${isRemote ? 'online ' : ''}${ch.model} (${reason})`);
            this.say('hint', `↪ Subtask ${i + 1} runs on ${isRemote ? 'online ' : ''}${ch.model} after a ${reason}.`);
          }
          // A retry after a context overflow starts a shorter conversation: the system prompt and this subtask only.
          const conv = c === 0 ? this.messages : [this.messages[0], ...this.messages.filter((m) => m.role === 'user').slice(-1)].filter(Boolean);
          if (c === 0) this.messages.push({ role: 'user', content: `Subtask ${i + 1}/${subtasks.length}: ${sub.task}` });
          // (FEAT-7: the reply streamed into one bubble, its words as they come; a tool call starts the next)
          let live = null;
          const liveText = (t, add = false) => {
            live ??= this.say('bot', ' ');
            const box = live.querySelector('.text');
            box.textContent = add ? box.textContent.trimStart() + t : t;
            this.log.scrollTop = this.log.scrollHeight;
          };
          try {
            const common = {
              model: ch.model,
              stream: S.stream !== false,
              messages: conv,
              tools: () => this.toolDefs(),
              signal: this.abort.signal,
              call: async (name, args) => {
                subcard.setPhase(`Calling tool: ${name}`);
                subcard.setTool(name, args);
                const r = await this.api.call(name, this.withAttachment(name, S.autoApply ? args : { ...args, apply: undefined }), { source: 'ollama' });
                subcard.setPhase(r?.error ? `Tool failed: ${name}` : `Tool returned: ${name}`);
                return r;
              },
              onEvent: (e) => {
                if (e.usage) subcard.setUsage(e.usage);
                if (e.type === 'delta') {
                  subcard.setPhase('Model is responding');
                  liveText(e.content, true);
                } else if (e.type === 'tool') {
                  live = null;
                  this.showTool(e.name, e.args, e.result);
                } else if (e.type === 'say' && e.content) {
                  subcard.setPhase('Model is responding');
                  live ? liveText(e.content) : this.say('bot', e.content);
                  live = null;
                } else if (e.type === 'reply') {
                  subcard.done('Completed', e.usage);
                  live ? liveText(e.content || '(no answer)') : this.say('bot', e.content || '(no answer)');
                  live = null;
                }
              },
            };
            if (isRemote) await openaiChatLoop({ ...common, base: ch.base, apiKey: ch.key });
            else await chatLoop({ ...common, base: S.base });
            subcard.done('Completed');
            finished = true;
            break;
          } catch (e) {
            if (e?.name === 'AbortError') {
              subcard.stop();
              throw e;
            }
            const fail = classifyFailure(e);
            reason = fail.kind === 'context' ? 'context overflow' : fail.kind;
            const last = c === choices.length - 1;
            if (!fail.retryOtherModel || last) {
              const advice = fail.kind === 'context' ? ' Add a fallback model (Fallbacks field, or Online fallback) in the pane.' : '';
              subcard.failed(`${e?.message ?? e}${advice}`);
              throw e;
            }
          }
        }
        if (this.abort.signal.aborted || !finished) break;
      }
    } catch (e) {
      this.say('error', e?.name === 'AbortError' ? 'Stopped.' : e.message);
    } finally {
      wait.remove();
      this.attachments = [];
      this.renderAttachments();
      this.busy = false;
      this.sendBtn.disabled = false;
      this.stopBtn.hidden = true;
    }
  }

  /** An attached browser File becomes the media argument for the matching generation tool. */
  withAttachment(name, args = {}) {
    const out = { ...args };
    if (name === 'modelFromPhoto' && !out.image) {
      const a = this.attachments.find((v) => /^image\//i.test(v.type));
      if (a) Object.assign(out, { image: a.data, mime: a.type, name: out.name ?? a.name.replace(/\.[^.]+$/, '') });
    } else if (name === 'modelFromPointCloud' && !out.cloud) {
      const a = this.attachments.find((v) => /\.(ply|xyz|pts|txt|csv)$/i.test(v.name));
      if (a) Object.assign(out, { cloud: a.data, mime: a.type || 'application/octet-stream', name: out.name ?? a.name });
    } else if (name === 'clipFromVideo' && !out.video) {
      const a = this.attachments.find((v) => /^video\//i.test(v.type));
      if (a) Object.assign(out, { video: a.data, mime: a.type, name: out.name ?? a.name.replace(/\.[^.]+$/, '') });
    } else if (name === 'houseFromFloorplan' && !out.plan) {
      const a = this.attachments.find((v) => /\.(pdf|dxf|dwg|svg)$/i.test(v.name) || /^(image\/(png|jpeg|webp|gif)|image\/vnd\.d(xf|wg))$/i.test(v.type));
      if (a) Object.assign(out, { plan: a.data, mime: a.type, fileName: a.name });
    }
    return out;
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
