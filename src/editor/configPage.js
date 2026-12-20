/**
 * The one configuration page for the AI assistant and all helper tools (opened from the 🤖 Assistant
 * pane's ⚙ Config button): an overlay (ui/overlay.js) with
 *
 *   - The AI assistant: Ollama's address, model, router model, fallbacks, tool mode (smart / all),
 *     auto-apply, the opt-in online/GPU endpoint, and the MCP bridge (port, token, connect).
 *   - Local helper tools: the photo-to-3D server (TRELLIS.2, npm run trellis), the floor plan helper
 *     (npm run floorplan) with its chosen external tool, and the world map helper (npm run map) with
 *     its chosen external tool. Each shows whether it answers, how to start it, and which environment
 *     variable configures the external tool.
 *
 * Everything saves at once: the assistant's settings in fireEditor.assistant (editor/assistantPane.js),
 * the helpers' in fireEditor.helpers (editor/helperConfig.js) and fireEditor.worldTools
 * (editor/assistantWorld.js). No undo: none of it is part of the scene.
 */
import { el } from '../ui/dom.js';
import { openOverlay } from '../ui/overlay.js';
import { ollamaModels, OLLAMA_BASE } from './assistantOllama.js';
import { FLOORPLAN_SOURCES, MAP_SOURCES, FLOORPLAN_SOURCE_KEYS, MAP_SOURCE_KEYS, loadWorldConfig, saveWorldConfig, helperInfo, loopbackBase } from './assistantWorld.js';
import { loadHelperConfig, saveHelperConfig, TRELLIS_DEFAULTS } from './helperConfig.js';
import { LIPSYNC_SOURCES, LIPSYNC_SOURCE_KEYS, loadLipSyncConfig, saveLipSyncConfig } from './lipSyncSources.js';

const STATUS_TIMEOUT = 2500;
async function checkTrellis(server, allowRemote) {
  let u;
  try {
    u = new URL(server);
  } catch {
    return 'Not an address.';
  }
  const local = /^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname);
  if (!local && !allowRemote) return `Must be on this machine (127.0.0.1), or tick "Allow a rented GPU server" (not ${u.host}).`;
  if (!local && u.protocol !== 'https:') return 'A rented GPU server must use https (or http through an SSH tunnel on localhost).';
  try {
    const r = await fetch(`${server.replace(/\/+$/, '')}/health`, { signal: AbortSignal.timeout?.(STATUS_TIMEOUT) });
    return r.ok ? 'Running: the photo-to-3D server answers.' : `The server answered ${r.status}.`;
  } catch (e) {
    return `Not running at ${server} (${e.message}). Start it: npm run trellis (docs/engine/local-3d-generation.md).`;
  }
}

function resolvePane(ed, pane) {
  if (pane) return pane;
  if (ed?.assistant) return ed.assistant;
  const KEY = 'fireEditor.assistant';
  const loadSet = () => {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { s = {}; }
    const defaults = { base: OLLAMA_BASE, model: '', routerModel: '', taskModels: {}, port: 5245, token: '', confirm: false, autoApply: false, tools: 'smart', fallbacks: [], remote: { allow: false, base: '', model: '', key: '', label: '' } };
    const out = { ...defaults, ...(s ?? {}) };
    out.remote = { ...defaults.remote, ...((s ?? {}).remote ?? {}) };
    out.fallbacks = Array.isArray(out.fallbacks) ? out.fallbacks : String(out.fallbacks ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    return out;
  };
  const S = loadSet();
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* (no storage) */ } };
  const api = { confirmRemote: !!S.confirm };
  return { ed, set: S, keep, base: null, model: null, routerModel: null, fallbacks: null, syncFromConfig() {}, bridgeLine: { textContent: 'Not connected.' }, bridge: { status: 'off', close() {}, connect() {} }, api };
}

/** Build the config page's content in body. Returns a refresh() function. */
export function mountConfigPage(body, { ed, pane } = {}) {
  pane = resolvePane(ed, pane);
  const S = pane.set;
  const savePane = () => pane.keep?.();
  const refresh = [];
  const status = el('div', { class: 'configSaved' }, 'Changes save at once.');
  const flash = (text = 'Saved.') => (status.textContent = text);
  const section = (title, hint) => {
    const sec = el('section', { class: 'configSec' });
    sec.append(el('h2', {}, title));
    if (hint) sec.append(el('p', { class: 'hint' }, hint));
    body.append(sec);
    return sec;
  };
  const row = (label, input, hint) => {
    const r = el('label', { class: 'configRow' }, el('span', { class: 'configLabel' }, label), input);
    if (hint) r.append(el('span', { class: 'hint configHint' }, hint));
    return r;
  };
  const textInput = (value, placeholder = '', type = 'text') => {
    const i = el('input', { type, value: value ?? '', placeholder, spellcheck: 'false', autocomplete: 'off' });
    return i;
  };
  const checkInput = (checked, label) => {
    const c = el('input', { type: 'checkbox' });
    c.checked = !!checked;
    return { c, el: el('label', { class: 'check' }, c, ` ${label}`) };
  };
  const selectInput = (options, value) => {
    const s = el('select');
    for (const [v, label] of options) s.append(el('option', { value: v }, label));
    s.value = value;
    return s;
  };

  // ------------------------------------------------------------------ the AI assistant
  const secA = section('🤖 AI assistant (Ollama)', 'A local model that uses tools: qwen2.5, llama3.1, mistral-nemo… Its address must be on this machine.');
  const baseI = textInput(S.base, OLLAMA_BASE);
  const modelSel = el('select');
  const routerSel = el('select');
  const fillModels = async () => {
    modelSel.replaceChildren(el('option', { value: '' }, 'Looking for Ollama…'));
    routerSel.replaceChildren(el('option', { value: '' }, 'Looking for Ollama…'));
    try {
      const names = await ollamaModels({ base: S.base });
      modelSel.replaceChildren(...(names.length ? names.map((n) => el('option', { value: n }, n)) : [el('option', { value: '' }, 'No models: pull one with ollama pull qwen2.5')]));
      modelSel.value = names.includes(S.model) ? S.model : names.find((n) => /qwen|llama3|mistral|hermes|command-r|granite/i.test(n)) ?? names[0] ?? '';
      routerSel.replaceChildren(el('option', { value: '' }, 'Main model'), ...names.map((n) => el('option', { value: n }, n)));
      routerSel.value = names.includes(S.routerModel) ? S.routerModel : '';
      S.model = modelSel.value;
      S.routerModel = routerSel.value;
      savePane();
      if (names.length) flash(`Ollama: ${names.length} model${names.length > 1 ? 's' : ''}.`);
      else flash('Ollama is running but has no models. Pull one that can use tools (ollama pull qwen2.5).');
    } catch (e) {
      modelSel.replaceChildren(el('option', { value: '' }, S.model || 'Ollama not reachable'));
      routerSel.replaceChildren(el('option', { value: '' }, S.routerModel || 'Main model'), ...(S.model ? [el('option', { value: S.model }, S.model)] : []));
      flash(e.message);
    }
  };
  baseI.addEventListener('change', () => {
    S.base = baseI.value.trim() || OLLAMA_BASE;
    savePane();
    pane.base && (pane.base.value = S.base);
    fillModels();
  });
  modelSel.addEventListener('change', () => ((S.model = modelSel.value), savePane(), pane.syncFromConfig?.()));
  routerSel.addEventListener('change', () => ((S.routerModel = routerSel.value), savePane(), pane.syncFromConfig?.()));
  secA.append(
    row('Ollama URL', baseI, 'Default http://127.0.0.1:11434 (local only).'),
    row('Model', modelSel, 'The model the assistant asks; it must support tool calling.'),
    row('Router model', routerSel, 'A cheap local model that classifies intent and splits work (empty: the main model).'),
  );
  const fallbacksI = textInput((S.fallbacks ?? []).join(', '), 'qwen3-coder-agent-40k, ...');
  fallbacksI.addEventListener('change', () => ((S.fallbacks = fallbacksI.value.split(',').map((s) => s.trim()).filter(Boolean)), savePane(), pane.syncFromConfig?.()));
  const toolsSel = selectInput([['smart', 'Picked from the question (small model)'], ['all', 'All tools (a big model)']], S.tools === 'all' ? 'all' : 'smart');
  toolsSel.addEventListener('change', () => ((S.tools = toolsSel.value), savePane(), pane.syncFromConfig?.()));
  const auto = checkInput(S.autoApply, 'Apply the model’s changes without asking (undo still takes them back)');
  auto.c.addEventListener('change', () => ((S.autoApply = auto.c.checked), savePane(), pane.syncFromConfig?.()));
  secA.append(row('Fallbacks', fallbacksI, 'If a subtask crashes because its context is full, try these local models in order.'), row('Tools sent', toolsSel), auto.el);

  const rem = (S.remote ??= {});
  const allow = checkInput(rem.allow, 'Allow the assistant to send prompts to this online model');
  allow.c.addEventListener('change', () => ((S.remote.allow = allow.c.checked), savePane()));
  const rBase = textInput(rem.base, 'https://openrouter.ai/api/v1');
  const rModel = textInput(rem.model, 'an Anthropic Claude model name');
  const rKey = textInput(rem.key, 'API key (kept in this browser only)', 'password');
  for (const [k, inp] of [['base', rBase], ['model', rModel], ['key', rKey]]) inp.addEventListener('change', () => ((S.remote[k] = inp.value.trim()), savePane()));
  const remDetails = el(
    'details',
    { class: 'configSub' },
    el('summary', {}, 'Online / GPU endpoint (opt-in)'),
    el('p', { class: 'hint' }, 'An OpenAI-compatible endpoint (OpenRouter or a rented GPU server). When allowed, the prompt leaves this machine. A task-specific model online:<model> runs that role here first.'),
    allow.el,
    row('URL', rBase),
    row('Model', rModel),
    row('Key', rKey),
  );
  secA.append(remDetails);

  // the MCP bridge
  const portI = textInput(String(S.port ?? 5245), '5245', 'number');
  const tokenI = textInput(S.token ?? '', 'token the bridge printed', 'password');
  portI.addEventListener('change', () => ((S.port = Number(portI.value) || 5245), savePane(), pane.syncFromConfig?.()));
  tokenI.addEventListener('change', () => ((S.token = tokenI.value.trim()), savePane(), pane.syncFromConfig?.()));
  const bridgeStatus = el('span', { class: 'configStatus' }, pane.bridgeLine?.textContent ?? 'Not connected.');
  const bridgeBtn = el('button', { type: 'button' }, 'Connect');
  bridgeBtn.addEventListener('click', () => {
    if (pane.bridge?.status !== 'off') pane.bridge?.close();
    else pane.bridge?.connect({ port: S.port, token: S.token });
    setTimeout(() => (bridgeStatus.textContent = pane.bridgeLine?.textContent ?? ''), 300);
  });
  const secMcp = section('🔌 MCP bridge', 'For Claude Code, Claude Desktop and other MCP clients: run node scripts/mcp-server.mjs from your client, then connect here with the port and token it prints. Local only (127.0.0.1).');
  const confirm = checkInput(S.confirm, 'Confirm each change');
  confirm.c.addEventListener('change', () => ((S.confirm = pane.api.confirmRemote = confirm.c.checked), savePane()));
  secMcp.append(row('Port', portI), row('Token', tokenI), el('div', { class: 'configRow' }, bridgeBtn, confirm.el, bridgeStatus));

  // ------------------------------------------------------------------ the local helper tools
  const secH = section('🛠 Helper tools (local servers on 127.0.0.1)', 'Big external tools run as their own helper servers, never inside the page. Start each with its npm script on this machine; the browser talks to 127.0.0.1 only.');
  const helperStatus = {};
  const statusLine = (key) => {
    const s = el('div', { class: 'configStatus' }, 'Checking…');
    helperStatus[key] = s;
    return s;
  };

  // TRELLIS.2: photo to 3D (shared with 📦 Objects › A photo to 3D)
  const hc = loadHelperConfig();
  const trServer = textInput(hc.trellis.server, TRELLIS_DEFAULTS.server);
  const trAllow = checkInput(hc.trellis.allowRemote, 'Allow a rented GPU server (https; the photo leaves this machine)');
  const saveTrellis = () => {
    const cfg = saveHelperConfig(undefined, { trellis: { server: trServer.value.trim() || TRELLIS_DEFAULTS.server, allowRemote: trAllow.c.checked } });
    trServer.value = cfg.trellis.server;
    flash();
    checkTrellis(cfg.trellis.server, cfg.trellis.allowRemote).then((t) => (helperStatus.trellis.textContent = t));
  };
  trServer.addEventListener('change', saveTrellis);
  trAllow.c.addEventListener('change', saveTrellis);
  const trellisBox = el('div', { class: 'configBox' });
  trellisBox.append(
    el('h3', {}, '📷 Photo to 3D: TRELLIS.2 (trellis.cpp)'),
    el('p', { class: 'hint' }, 'Used by modelFromPhoto and 📦 Objects › Import/Export › A photo to 3D › A full 3D model. Start on this machine: npm run trellis (docs/engine/local-3d-generation.md). Its image encoder (DINOv3) has Meta’s own licence.'),
    row('Model server URL', trServer),
    trAllow.el,
    statusLine('trellis'),
  );
  secH.append(trellisBox);

  // Floor plan and map helpers (fireEditor.worldTools)
  const wc = loadWorldConfig();
  const sourceInfo = (list, key) => list.find((s) => s.key === key);
  const makeWorldBox = (kind, title, hint, startCmd, list, keys) => {
    const cfg = wc[kind];
    const box = el('div', { class: 'configBox' });
    const sel = selectInput(keys.map((k) => [k, `${k} — ${sourceInfo(list, k)?.label ?? k}`]), cfg.source);
    const srv = textInput(cfg.server, `http://127.0.0.1:${kind === 'floorplan' ? 8090 : 8091}`);
    const info = el('p', { class: 'hint configToolInfo' });
    const paintInfo = () => {
      const s = sourceInfo(list, sel.value);
      info.textContent = s ? `${s.label} · ${s.licence}. Input: ${s.input}. Gives: ${s.gives}. How it runs: ${s.runs} (env ${s.env}).` : '';
    };
    const save = () => {
      try {
        const cur = loadWorldConfig();
        cur[kind] = { source: sel.value, server: loopbackBase(srv.value) };
        saveWorldConfig(undefined, cur);
        srv.value = cur[kind].server;
        flash();
        helperInfo(cur[kind].server, { kind }).then((i) => (helperStatus[kind].textContent = i.ready ? `Running. Default tool: ${i.default ?? cur[kind].source}; configured: ${(i.tools.find((t) => t.key === cur[kind].source)?.configured ?? true) ? 'yes' : 'no'}.` : i.detail));
      } catch (e) {
        flash(e.message);
      }
      paintInfo();
    };
    sel.addEventListener('change', save);
    srv.addEventListener('change', save);
    paintInfo();
    box.append(el('h3', {}, title), el('p', { class: 'hint' }, hint), row('External tool', sel), info, row('Helper URL', srv, `Start locally: ${startCmd} (127.0.0.1 only).`), statusLine(kind));
    return box;
  };
  secH.append(
    makeWorldBox('floorplan', '🏠 Floor plan to 3D house', 'Used by houseFromFloorplan: a floor plan file (PDF, DXF, DWG, image) → a GLB in the 📦 Objects library. Add a plan in the Assistant or run the tool.', 'npm run floorplan', FLOORPLAN_SOURCES, FLOORPLAN_SOURCE_KEYS),
    makeWorldBox('map', '🗺 World map area to terrain', 'Used by terrainFromMap: lat, lon and radius (or a place name) → real terrain, buildings and roads as a GLB in the 📦 Objects library. OSM data is ODbL: credit "© OpenStreetMap contributors".', 'npm run map', MAP_SOURCES, MAP_SOURCE_KEYS),
  );

  // ------------------------------------------------------------------ lip sync / face capture
  const secL = section('👄 Lip sync / face capture', 'Capture a movie’s lip, eye and head motion onto a head model. The default runs in the browser (MediaPipe Face Landmarker, no install); the others are external tools started as their own helper servers.');
  const lcfg = loadLipSyncConfig();
  const lSource = selectInput(LIPSYNC_SOURCE_KEYS.map((k) => [k, `${k} — ${LIPSYNC_SOURCES.find((s) => s.key === k)?.label ?? k}`]), lcfg.source);
  const lModel = selectInput([['lite', 'lite (fast)'], ['full', 'full (default)'], ['heavy', 'heavy (best)']], lcfg.model);
  const lFps = textInput(String(lcfg.fps), '30', 'number');
  const lMax = textInput(String(lcfg.maxSeconds), '30', 'number');
  const lSmooth = textInput(String(lcfg.smoothing), '0.3', 'number');
  const lServer = textInput(lcfg.server, 'http://127.0.0.1:8092');
  const lInfo = el('p', { class: 'hint configToolInfo' });
  const paintLipInfo = () => {
    const s = LIPSYNC_SOURCES.find((q) => q.key === lSource.value);
    lInfo.textContent = s ? `${s.label} · ${s.licence}. Input: ${s.input}. Gives: ${s.gives}. How it runs: ${s.runs} (env ${s.env}).` : '';
  };
  const saveLip = () => {
    try {
      const cfg = saveLipSyncConfig(undefined, {
        source: lSource.value,
        model: lModel.value,
        fps: Number(lFps.value) || lcfg.fps,
        maxSeconds: Number(lMax.value) || lcfg.maxSeconds,
        smoothing: Number(lSmooth.value),
        server: lServer.value.trim(),
      });
      lFps.value = String(cfg.fps);
      lMax.value = String(cfg.maxSeconds);
      lSmooth.value = String(cfg.smoothing);
      lServer.value = cfg.server;
      flash();
      paintLipInfo();
    } catch (e) {
      flash(e.message);
    }
  };
  for (const i of [lSource, lModel, lFps, lMax, lSmooth, lServer]) i.addEventListener('change', saveLip);
  paintLipInfo();
  secL.append(
    row('External tool', lSource),
    lInfo,
    row('Model', lModel, 'MediaPipe model size (ignored by external tools).'),
    row('Frames/s', lFps, 'Capture rate.'),
    row('Max seconds', lMax, 'Longest clip tracked.'),
    row('Smoothing', lSmooth, '0..1; reduces jitter.'),
    row('Helper URL', lServer, 'For external tools only; the browser tool needs none.'),
  );

  const checkBtn = el('button', { type: 'button', class: 'configCheck' }, '⟳ Check all helpers');
  const checkAll = async () => {
    const c = loadWorldConfig();
    const h = loadHelperConfig();
    for (const k of ['trellis', 'floorplan', 'map']) helperStatus[k].textContent = 'Checking…';
    checkTrellis(h.trellis.server, h.trellis.allowRemote).then((t) => (helperStatus.trellis.textContent = t));
    helperInfo(c.floorplan.server, { kind: 'floorplan' }).then((i) => (helperStatus.floorplan.textContent = i.ready ? `Running at ${c.floorplan.server}.` : i.detail));
    helperInfo(c.map.server, { kind: 'map' }).then((i) => (helperStatus.map.textContent = i.ready ? `Running at ${c.map.server}.` : i.detail));
  };
  checkBtn.addEventListener('click', checkAll);
  const refreshAll = async () => { try { await fillModels(); } catch (e) { /* ignore */ } await checkAll(); };
  refresh.push(refreshAll);
  secH.append(el('div', { class: 'configRow' }, checkBtn, status));

  // show the pane's current bridge status live
  const bridgeT = setInterval(() => {
    if (!body.isConnected) return clearInterval(bridgeT);
    bridgeStatus.textContent = pane.bridgeLine?.textContent ?? bridgeStatus.textContent;
    bridgeBtn.textContent = pane.bridge?.status !== 'off' ? 'Disconnect' : 'Connect';
  }, 800);

  return { refresh: refreshAll, dispose: () => clearInterval(bridgeT) };
}

/** Open the one configuration page (over the editor). */
export function openConfigPage({ ed, pane, host = null } = {}) {
  pane = resolvePane(ed, pane);
  let mounted = null;
  const ov = openOverlay({
    title: 'AI assistant and helper tools configuration',
    subtitle: 'Ollama and its models, the online fallback, the MCP bridge, and the local helper servers (photo to 3D, floor plan, world map). Everything saves at once in this browser.',
    wide: true,
    host,
    mount: (body) => {
      const wrap = el('div', { id: 'aiConfigPage', class: 'configPage' });
      body.append(wrap);
      mounted = mountConfigPage(wrap, { ed, pane });
      mounted.refresh?.();
    },
    onClose: () => mounted?.dispose?.(),
  });
  return ov;
}
