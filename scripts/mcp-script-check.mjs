#!/usr/bin/env node
/**
 * The scripts' check (PLAN3 FT): an MCP client over stdio (as scripts/mcp-showcase.mjs) that creates, reads, changes,
 * reorders, deletes and plays every kind of script the engine has, through the MCP server (scripts/mcp-server.mjs)
 * and the editor page it drives, and checks each result through the read tools (getScript, listScriptEvents,
 * listScripts) and by playing it (playScript, fireEvent, chooseReply, getScriptState):
 *
 *  - film:         a sequence's script of the place's movie (beats, cues, actions; a beat's end, a cue's trigger,
 *                  the film's marks on world events);
 *  - sceneFilm:    the scene's own film (the same model);
 *  - story:        a storyline (nodes; edges: their conditions and actions);
 *  - conversation: a storyline's conversation (lines, replies; a reply's condition and effects).
 * With --authoring it also drives the authoring tools on the Rig (a dog shown, a face brushed, a groom painted,
 * a garment's dart, a clip keyed, a library material) and saves their screenshots. With --only objects (PLAN3 GE)
 * it drives the 📦 Objects' tools on an example object: getObject, setObjectView, editMesh (edge bevels),
 * previewBoolean (previewed, then applied), unwrapUV, importTexture, setMaterialLayers, undo.
 *
 *   node scripts/mcp-script-check.mjs [--cdp 9418] [--port 5259] [--page http://localhost:5258]
 *                                     [--scenario windowEntry] [--out dir] [--authoring]
 *
 * It prints each call and a matrix: script / step / event × create, read, update, delete, reorder, run; and writes
 * <out>/script-check.json. Exit code 1 when a check failed.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const PORT = Number(arg('--port', 5259));
const PAGE = arg('--page', 'http://localhost:5258');
const CDP = arg('--cdp', null);
const OUT = path.resolve(arg('--out', path.join(ROOT, 'docs/showcase/shots')));
const AUTHORING = argv.includes('--authoring');
const TOKEN = `check_${Math.random().toString(36).slice(2, 14)}`;
fs.mkdirSync(OUT, { recursive: true });

const T0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ the MCP client (stdio, JSON-RPC 2.0) */

const server = spawn(process.execPath, [path.join(ROOT, 'scripts/mcp-server.mjs'), '--port', String(PORT), '--token', TOKEN], { stdio: ['pipe', 'pipe', 'pipe'] });
let buf = '';
const waiting = new Map();
server.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  }
});
server.stderr.on('data', (d) => process.stderr.write(String(d).replaceAll(TOKEN, '<token>')));
let rid = 0;
const rpc = (method, params = {}, ms = 300e3) =>
  new Promise((res) => {
    const k = ++rid;
    waiting.set(k, res);
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    setTimeout(() => res({ timeout: true }), ms);
  });
async function tool(name, args = {}, { quiet = false } = {}) {
  const r = await rpc('tools/call', { name, arguments: args });
  const text = r.result?.content?.[0]?.text ?? r.error?.message ?? JSON.stringify(r);
  const isErr = !!(r.result?.isError || r.error || r.timeout);
  if (!quiet) log(isErr ? 'ERR ' : 'tool', name, JSON.stringify(args).slice(0, 200), '→', text.replace(/\s+/g, ' ').slice(0, 220));
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    v = text;
  }
  const img = r.result?.content?.find((c) => c.type === 'image');
  if (img && v && typeof v === 'object') v.imageData = img.data;
  return isErr ? { error: text } : v;
}
const edit = (name, args) => tool(name, { ...args, apply: true });
async function shot(name, width = 1280) {
  const r = await tool('screenshot', { width }, { quiet: true });
  if (r.imageData) {
    const f = path.join(OUT, `${name}.jpg`);
    fs.writeFileSync(f, Buffer.from(r.imageData, 'base64'));
    log('SHOT', f);
  }
}

/* ------------------------------------------------------------------ the checks and their matrix */

const checks = [];
/** A check: kind (film, sceneFilm, story, conversation), what (script, step, event), op (create, read, update, delete, reorder, run). */
function check(kind, what, op, ok, note = '') {
  checks.push({ kind, what, op, ok: !!ok, note });
  log(ok ? 'PASS' : 'FAIL', kind, what, op, note);
}
const isOk = (r) => r && typeof r === 'object' && !r.error;

/* ------------------------------------------------------------------ the page: opened and connected (only with --cdp) */

async function openPage() {
  if (!CDP) {
    log(`Open the editor (${PAGE}/?mode=edit), 🤖 Assistant › 🔌 MCP bridge: port ${PORT}, token ${TOKEN}, Connect.`);
    for (;;) {
      const s = await tool('bridgeStatus', {}, { quiet: true });
      if (s.connected) return;
      await sleep(2000);
    }
  }
  const base = `http://127.0.0.1:${CDP}`;
  for (const t of (await (await fetch(`${base}/json/list`)).json()).filter((t) => t.type === 'page')) await fetch(`${base}/json/close/${t.id}`);
  const tab = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map();
  openPage.errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) (pend.get(m.id)(m), pend.delete(m.id));
    else if (m.method === 'Runtime.exceptionThrown') {
      const t = (m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? '').slice(0, 300);
      openPage.errors.push(t);
      log('PAGE ERROR', t);
    }
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: `${PAGE}/?mode=edit&scenario=${arg('--scenario', 'windowEntry')}` });
  for (let k = 0; k < 120; k++) {
    await sleep(2000);
    if (await ev(`return !!window.fire?.sim?.world && !!JSON.parse(JSON.stringify(window.fire.sceneReady?.() ?? {})).ready`)) break;
  }
  const status = await ev(`try { window.fire?.walk?.menu?.isOpen && window.fire.walk.menu.close(); } catch {}
    await fire.editor.openAssistant(true);
    const p = document.querySelector('#assistantPane');
    p.querySelector('details.bridge').open = true;
    p.querySelector('input[type=number]').value = '${PORT}';
    p.querySelector('input[type=password]').value = '${TOKEN}';
    [...p.querySelectorAll('button')].find((b) => b.textContent === 'Connect').click();
    for (let i = 0; i < 60 && fire.editor.assistant.bridge.status !== 'connected'; i++) await new Promise((r) => setTimeout(r, 250));
    await fire.editor.openAssistant(false);
    return fire.editor.assistant.bridge.status`);
  log('CONNECT', status);
  if (status !== 'connected') throw new Error(`The page did not connect (${JSON.stringify(status)}): not loaded in time?`);
  openPage.ws = ws;
}

/* ------------------------------------------------------------------ a film (and the scene's film): beats, cues, actions; events; played */

async function filmCheck(kind) {
  const K = kind === 'film' ? { kind, id: 'FT check' } : { kind };
  await tool('setMode', { mode: 'edit' });
  await tool('wait', { seconds: 1 }, { quiet: true });
  if (kind === 'sceneFilm' && (await tool('listScripts')).sceneFilm) await edit('deleteScript', { kind });
  const c = await edit('createScript', { kind, name: 'FT check' });
  const L = await tool('listScripts');
  check(kind, 'script', 'create', isOk(c) && (kind === 'film' ? L.films?.some((f) => f.id === 'FT check' && f.hasScript) : !!L.sceneFilm));
  check(kind, 'script', 'read', isOk(L) && isOk(await tool('getScript', K)));
  if (kind === 'film') {
    await edit('updateScript', { ...K, fields: { name: 'FT check 2' } });
    const L2 = await tool('listScripts');
    check(kind, 'script', 'update', L2.films?.some((f) => f.id === 'FT check 2'));
    K.id = 'FT check 2';
  } else {
    const u = await edit('updateScript', { ...K, fields: { look: { grade: 'Teal & orange' } } });
    check(kind, 'script', 'update', isOk(u) && (await tool('getScript', K)).script?.look?.grade === 'Teal & orange');
  }
  // steps
  await edit('updateScriptStep', { ...K, at: { beat: 0 }, fields: { dur: 0.5, title: 'Lead-in' } });
  const b = await edit('addScriptStep', { ...K, step: 'beat', fields: { title: 'Check beat', dur: 60 } });
  const beat = b.ref?.beat;
  const cu = await edit('addScriptStep', { ...K, step: 'cue', at: { beat }, fields: { at: 0, label: 'start', do: [{ act: 'caption', text: 'FT: the check beat' }] } });
  const ac = await edit('addScriptStep', { ...K, step: 'action', at: { beat, cue: cu.ref?.cue }, fields: { act: 'flag', name: 'checked' } });
  const cu2 = await edit('addScriptStep', { ...K, step: 'cue', at: { beat }, fields: { at: 30, label: 'boom', do: [{ act: 'flag', name: 'heard' }] } });
  let G = await tool('getScript', K);
  const B = G.script?.beats?.find((q) => q.id === beat);
  check(kind, 'step', 'create', isOk(b) && isOk(cu) && isOk(ac) && isOk(cu2) && B?.cues?.length === 2 && B.cues[0].do.map((x) => x.act).join() === 'caption,flag', 'a beat, two cues, an action');
  check(kind, 'step', 'read', G.steps?.some((s) => s.step === 'action' && /checked/.test(s.text)), `${G.steps?.length} steps listed`);
  await edit('updateScriptStep', { ...K, at: { beat }, fields: { title: 'Check beat (2)' } });
  await edit('updateScriptStep', { ...K, at: { beat, cue: cu.ref?.cue, action: 0 }, fields: { text: 'FT: the beat checked' } });
  G = await tool('getScript', K);
  check(kind, 'step', 'update', G.script.beats[1].title === 'Check beat (2)' && G.script.beats[1].cues[0].do[0].text === 'FT: the beat checked');
  await edit('moveScriptStep', { ...K, at: { beat }, index: 0 });
  const m1 = (await tool('getScript', K)).script.beats[0].id === beat;
  await edit('moveScriptStep', { ...K, at: { beat }, index: 1 });
  await edit('moveScriptStep', { ...K, at: { beat, cue: cu.ref?.cue, action: 1 }, index: 0 });
  G = await tool('getScript', K);
  check(kind, 'step', 'reorder', m1 && G.script.beats[1].id === beat && G.script.beats[1].cues[0].do[0].act === 'flag');
  // events
  const e1 = await edit('setScriptEvent', { ...K, event: 'cueTrigger', at: { beat, cue: cu2.ref?.cue }, when: { event: 'explosion' } });
  const e2 = await edit('setScriptEvent', { ...K, event: 'mark', on: 'explosion', mark: 'boom' });
  const e3 = await edit('setScriptEvent', { ...K, event: 'beatEnd', at: { beat }, when: { flag: 'never' } });
  let E = await tool('listScriptEvents', K);
  check(kind, 'event', 'create', isOk(e1) && isOk(e2) && isOk(e3) && E.triggers?.some((t) => t.event === 'cueTrigger' && t.when?.event === 'explosion') && E.triggers.some((t) => t.event === 'mark'));
  check(kind, 'event', 'read', isOk(E) && E.emits?.some((x) => x.mark === 'boom') && E.emits.some((x) => x.flag === 'checked'), `${E.triggers?.length} triggers, ${E.emits?.length} emits`);
  await edit('setScriptEvent', { ...K, event: 'mark', at: { mark: e2.ref?.mark }, mark: 'bang' });
  await edit('setScriptEvent', { ...K, event: 'beatEnd', at: { beat }, when: { flag: 'done' } });
  E = await tool('listScriptEvents', K);
  check(kind, 'event', 'update', E.emits.some((x) => x.mark === 'bang') && E.triggers.some((t) => t.event === 'beatEnd' && t.when?.flag === 'done'));
  // played from the check beat: its cues on the world, the event its trigger and its mark
  const p = await tool('playScript', { ...K, from: { beat } });
  await tool('wait', { seconds: 1.5 }, { quiet: true });
  let S = await tool('getScriptState');
  const ran = isOk(p) && S.beat === beat && S.flags?.checked === true;
  await tool('fireEvent', { type: 'explosion', fields: { at: [10, 1, 10], name: 'FT check' } });
  await tool('wait', { seconds: 1 }, { quiet: true });
  S = await tool('getScriptState');
  check(kind, 'script', 'run', ran && S.flags?.heard === true && (S.marks ?? []).includes('bang'), `${p.via ?? p.error ?? ''}; beat ${S.beat}, flags ${JSON.stringify(S.flags)}, marks ${JSON.stringify(S.marks)}`);
  await tool('playScript', { stop: true });
  check(kind, 'script', 'stop', (await tool('getScriptState')).playing === null);
  await tool('setMode', { mode: 'edit' });
  await tool('wait', { seconds: 1 }, { quiet: true });
  // deleted, undone once, deleted again
  await edit('deleteScriptEvent', { ...K, event: 'mark', at: { mark: 0 } });
  await edit('deleteScriptEvent', { ...K, event: 'beatEnd', at: { beat } });
  await edit('deleteScriptEvent', { ...K, event: 'cueTrigger', at: { beat, cue: cu2.ref?.cue } });
  E = await tool('listScriptEvents', K);
  check(kind, 'event', 'delete', !E.triggers.some((t) => t.event === 'mark' || t.event === 'beatEnd') && E.triggers.find((t) => t.event === 'cueTrigger' && t.ref?.cue === cu2.ref?.cue)?.when === 0);
  await edit('deleteScriptStep', { ...K, at: { beat, cue: cu.ref?.cue, action: 0 } });
  await edit('deleteScriptStep', { ...K, at: { beat, cue: cu2.ref?.cue } });
  const nb = (await tool('getScript', K)).script.beats.length;
  await edit('deleteScriptStep', { ...K, at: { beat } });
  G = await tool('getScript', K);
  const gone = G.script.beats.length === nb - 1;
  await tool('undo');
  const back = (await tool('getScript', K)).script.beats.some((q) => q.id === beat);
  await edit('deleteScriptStep', { ...K, at: { beat } });
  check(kind, 'step', 'delete', gone && back && !(await tool('getScript', K)).script.beats.some((q) => q.id === beat), 'a beat deleted, undone, deleted');
  const d = await edit('deleteScript', { ...K, ...(kind === 'film' ? { sequence: true } : {}) });
  const L3 = await tool('listScripts');
  check(kind, 'script', 'delete', isOk(d) && (kind === 'film' ? !L3.films.some((f) => f.id === 'FT check 2') : !L3.sceneFilm));
}

/* ------------------------------------------------------------------ a story and a conversation */

async function storyCheck() {
  const kind = 'story';
  await tool('setMode', { mode: 'edit' });
  const c = await edit('createScript', { kind, name: 'FT check story' });
  const id = c.id;
  const K = { kind, id };
  let G = await tool('getScript', K);
  check(kind, 'script', 'create', isOk(c) && G.script?.nodes?.length === 2);
  check(kind, 'script', 'read', (await tool('listScripts')).stories?.some((s) => s.id === id) && isOk(G));
  await edit('updateScript', { ...K, fields: { name: 'FT check story (2)' } });
  check(kind, 'script', 'update', (await tool('getScript', K)).name === 'FT check story (2)');
  const [start, end] = G.script.nodes.map((n) => n.id);
  // nodes: one after the start on an event, one more; the start's own edge to the end taken off
  const n1 = await edit('addScriptStep', { ...K, step: 'node', at: { after: start }, when: { event: 'dogFound' }, fields: { kind: 'moment', label: 'Found', text: 'FT: the dog found him' } });
  const n2 = await edit('addScriptStep', { ...K, step: 'node', fields: { kind: 'moment', label: 'Spare' } });
  G = await tool('getScript', K);
  check(kind, 'step', 'create', isOk(n1) && isOk(n2) && G.script.nodes.length === 4);
  check(kind, 'step', 'read', G.steps?.some((s) => s.label === 'Found' && s.text));
  await edit('updateScriptStep', { ...K, at: { node: n1.ref?.node }, fields: { label: 'Found him' } });
  check(kind, 'step', 'update', (await tool('getScript', K)).script.nodes.some((n) => n.label === 'Found him'));
  await edit('moveScriptStep', { ...K, at: { node: n2.ref?.node }, index: 1 });
  check(kind, 'step', 'reorder', (await tool('getScript', K)).script.nodes[1].id === n2.ref?.node);
  // events: edges
  let E = await tool('listScriptEvents', K);
  const direct = E.triggers?.find((t) => t.from === start && t.to === end);
  const e1 = await edit('setScriptEvent', { ...K, event: 'edge', from: n1.ref?.node, to: end, when: { event: 'killed', match: { name: 'FT wolf' } }, action: { message: 'FT: saved' }, set: { flags: { saved: true } } });
  E = await tool('listScriptEvents', K);
  check(kind, 'event', 'create', isOk(e1) && E.triggers.some((t) => t.ref?.edge === e1.ref?.edge && t.when?.event === 'killed'));
  check(kind, 'event', 'read', isOk(E) && E.emits.some((x) => x.action?.message === 'FT: saved'), `${E.triggers.length} edges`);
  await edit('setScriptEvent', { ...K, event: 'edge', at: { edge: e1.ref?.edge }, when: { event: 'killed', match: { name: 'FT wolf' }, count: 1 }, label: 'saved' });
  check(kind, 'event', 'update', (await tool('listScriptEvents', K)).triggers.some((t) => t.label === 'saved' && t.when?.count === 1));
  await edit('deleteScriptEvent', { ...K, event: 'edge', at: { edge: direct.ref.edge } });
  check(kind, 'event', 'delete', !(await tool('listScriptEvents', K)).triggers.some((t) => t.ref?.edge === direct.ref.edge));
  // played: the world's events move it on
  const p = await tool('playScript', K);
  await tool('wait', { seconds: 1 }, { quiet: true });
  await tool('fireEvent', { type: 'dogFound', fields: { name: 'FT dog' } });
  const s1 = await tool('getScriptState');
  await tool('fireEvent', { type: 'killed', fields: { name: 'FT wolf' } });
  const s2 = await tool('getScriptState');
  check(kind, 'script', 'run', isOk(p) && s1.at === n1.ref?.node && s2.at === end && s2.done && s2.flags?.saved === true, `at ${s1.node} → ${s2.node}, path ${s2.path?.length}`);
  const pf = await tool('playScript', { ...K, from: { node: 'Found him' } });
  check(kind, 'script', 'run from a step', isOk(pf) && (await tool('getScriptState')).at === n1.ref?.node);
  await tool('playScript', { stop: true });
  check(kind, 'script', 'stop', (await tool('getScriptState')).playing === null);
  await conversationCheck(id);
  await tool('setMode', { mode: 'edit' });
  await edit('deleteScriptStep', { ...K, at: { node: n2.ref?.node } });
  check(kind, 'step', 'delete', (await tool('getScript', K)).script.nodes.length === 3);
  await edit('deleteScript', K);
  const gone = !(await tool('listScripts')).stories.some((s) => s.id === id);
  await tool('undo');
  const back = (await tool('listScripts')).stories.some((s) => s.id === id);
  await edit('deleteScript', K);
  check(kind, 'script', 'delete', gone && back && !(await tool('listScripts')).stories.some((s) => s.id === id), 'deleted, undone, deleted');
}

async function conversationCheck(story) {
  const kind = 'conversation';
  const c = await edit('createScript', { kind, story, name: 'FT farmer', with: 'FT farmer', text: 'Who goes there?' });
  const id = c.id;
  const K = { kind, id };
  let G = await tool('getScript', K);
  check(kind, 'script', 'create', isOk(c) && G.script?.nodes?.length === 1);
  check(kind, 'script', 'read', (await tool('listScripts')).stories.find((s) => s.id === story)?.conversations?.some((q) => q.id === id) && isOk(G));
  await edit('updateScript', { ...K, fields: { name: 'FT farmer Jan' } });
  check(kind, 'script', 'update', (await tool('getScript', K)).name === 'FT farmer Jan');
  const first = G.script.start;
  const l2 = await edit('addScriptStep', { ...K, step: 'line', fields: { who: 'agent', text: 'He is in the barn.' } });
  const r1 = await edit('addScriptStep', { ...K, step: 'reply', at: { line: first }, fields: { text: 'Rescue team.', to: l2.ref?.line } });
  const r2 = await edit('addScriptStep', { ...K, step: 'reply', at: { line: first }, fields: { text: 'Nobody.' } });
  G = await tool('getScript', K);
  check(kind, 'step', 'create', isOk(l2) && isOk(r1) && isOk(r2) && G.script.nodes.length === 2 && G.script.nodes[0].replies.length === 2);
  check(kind, 'step', 'read', G.steps.filter((s) => s.step === 'reply').length === 2);
  await edit('updateScriptStep', { ...K, at: { line: l2.ref?.line }, fields: { text: 'He is in the barn, hurry.' } });
  check(kind, 'step', 'update', (await tool('getScript', K)).script.nodes[1].text === 'He is in the barn, hurry.');
  await edit('moveScriptStep', { ...K, at: { reply: r2.ref?.reply }, index: 0 });
  check(kind, 'step', 'reorder', (await tool('getScript', K)).script.nodes[0].replies[0].id === r2.ref?.reply);
  const ev1 = await edit('setScriptEvent', { ...K, event: 'reply', at: { reply: r1.ref?.reply }, set: { flags: { trusted: true } }, attitude: 'join' });
  const ev2 = await edit('setScriptEvent', { ...K, event: 'reply', at: { reply: r2.ref?.reply }, when: { flag: 'never' } });
  let E = await tool('listScriptEvents', K);
  check(kind, 'event', 'create', isOk(ev1) && isOk(ev2) && E.triggers.some((t) => t.ref?.reply === r2.ref?.reply));
  check(kind, 'event', 'read', E.emits.some((x) => x.attitude === 'join' && x.set?.flags?.trusted));
  await edit('setScriptEvent', { ...K, event: 'reply', at: { reply: r1.ref?.reply }, attitude: 'pass' });
  check(kind, 'event', 'update', (await tool('listScriptEvents', K)).emits.some((x) => x.ref?.reply === r1.ref?.reply && x.attitude === 'pass'));
  // played: the story run, the talk opened, the hidden reply not offered, the other chosen
  await tool('playScript', { kind: 'story', id: story });
  const p = await tool('playScript', K);
  const offered = (p.replies ?? []).map((r) => r.text);
  const ch = await tool('chooseReply', { reply: r1.ref?.reply });
  const st = await tool('getScriptState');
  check(kind, 'script', 'run', isOk(p) && offered.join() === 'Rescue team.' && /barn/.test(ch.line?.text ?? '') && (ch.events ?? []).some((e) => e.type === 'said'), `offered ${JSON.stringify(offered)}; then “${ch.line?.text}”; open ${st.open}`);
  await tool('chooseReply', { leave: true });
  await tool('playScript', { stop: true });
  await edit('deleteScriptEvent', { ...K, event: 'reply', at: { reply: r2.ref?.reply } });
  check(kind, 'event', 'delete', !(await tool('listScriptEvents', K)).triggers.some((t) => t.ref?.reply === r2.ref?.reply));
  await edit('deleteScriptStep', { ...K, at: { reply: r2.ref?.reply } });
  await edit('deleteScriptStep', { ...K, at: { line: l2.ref?.line } });
  G = await tool('getScript', K);
  check(kind, 'step', 'delete', G.script.nodes.length === 1 && G.script.nodes[0].replies.length === 1 && G.script.nodes[0].replies[0].to === null);
  await edit('deleteScript', K);
  check(kind, 'script', 'delete', !(await tool('listScripts')).stories.find((s) => s.id === story)?.conversations?.some((q) => q.id === id));
}

/* ------------------------------------------------------------------ the authoring tools on the Rig (--authoring) */

async function authoringCheck() {
  const A = 'authoring';
  const ok1 = (r) => isOk(r) && (r.applied || r.agent || r.material || r.cells !== undefined);
  await edit('newAgent', { name: 'FT Tess', sculpt: 'medic' });
  await edit('newAgent', { name: 'FT Rex', kind: 'dog', breed: 'shepherd' });
  const dog = await tool('showAgent', { name: 'FT Rex' });
  await tool('wait', { seconds: 2 }, { quiet: true });
  await shot('ft-dog-on-rig');
  check(A, 'showAgent', 'dog', isOk(dog) && dog.kind === 'dog' && dog.triangles > 100, `${dog.triangles} triangles`);
  await tool('showAgent', { name: 'FT Tess', view: 'figure', shot: 'face' });
  await tool('wait', { seconds: 2 }, { quiet: true });
  await shot('ft-face-before');
  const f = await edit('sculptFace', { name: 'FT Tess', strokes: [{ brush: 'inflate', at: 'cheekboneL', dabs: 3, strength: 0.8, radius: 0.02 }, { brush: 'pull', at: 'noseTip', strength: 0.8 }, { brush: 'inflate', at: 'chin', dabs: 2, strength: 0.8 }] });
  check(A, 'sculptFace', 'brushes', isOk(f) && f.result?.dabs !== 0 && !(f.summary ?? '').includes('missed'), f.summary ?? f.error);
  await tool('showAgent', { name: 'FT Tess', view: 'figure', shot: 'face' });
  await tool('wait', { seconds: 2 }, { quiet: true });
  await shot('ft-face-after');
  const g = await edit('groomBrush', { name: 'FT Tess', strokes: [{ brush: 'paint', at: 'crown', colour: '#d02818', radius: 0.08, strength: 1, dabs: 3 }, { brush: 'paint', at: 'templeL', colour: '#2050e0', radius: 0.05, strength: 1 }] });
  check(A, 'groomBrush', 'paint', isOk(g) && g.cells > 10, g.summary ?? g.error);
  await tool('showAgent', { name: 'FT Tess', view: 'figure', shot: 'face', turn: 140 });
  await tool('wait', { seconds: 3 }, { quiet: true });
  await shot('ft-groom-painted');
  const list = await tool('getGarment', { name: 'FT Tess' });
  const gi = (list.garments ?? []).findIndex((q) => q.panels > 0 && q.template !== 'boots');
  const d = await edit('editGarment', { name: 'FT Tess', garment: gi, op: 'dart', panel: 0, edge: 0 });
  check(A, 'editGarment', 'dart', isOk(d) && (await tool('getGarment', { name: 'FT Tess', garment: gi })).panels?.[0]?.edges?.some((e) => e.label === 'dart' && e.sewn), d.summary ?? d.error);
  await edit('makeMaterial', { name: 'FT oilskin', kind: 'leather', color: '#c8a020', rough: 0.4 });
  const am = await edit('assignMaterial', { material: 'FT oilskin', agent: 'FT Tess', garment: gi });
  check(A, 'assignMaterial', 'garment', isOk(am) && (await tool('getGarment', { name: 'FT Tess', garment: gi })).material === 'leather');
  await tool('showAgent', { name: 'FT Tess', view: 'clothes', shot: 'full' });
  await tool('wait', { seconds: 3 }, { quiet: true });
  await shot('ft-garment-dart-oilskin');
  const mc = await edit('makeClip', { name: 'FT wave', length: 2 });
  await edit('keyClip', { clip: mc.clipId, op: 'setKey', bone: 'upperArmR', t: 0.5, rot: [0, 0, 80] });
  const kc = await edit('keyClip', { clip: mc.clipId, op: 'ease', bone: 'upperArmR', t: 0.5 });
  check(A, 'keyClip', 'keys', ok1(kc) && (await tool('getClip', { clip: mc.clipId })).bones?.upperArmR?.keys?.length === 3);
  const sc = await edit('setAgentSculpt', { name: 'FT Tess', sculpt: 'officer', parts: ['body'] });
  check(A, 'setAgentSculpt', 'body', ok1(sc));
  await edit('makeGroup', { name: 'FT team', kind: 'squad', members: [{ agent: 'FT Tess', count: 1 }] });
  const eg = await edit('editGroup', { name: 'FT team', addMembers: [{ agent: 'FT Rex', count: 1 }], formation: { shape: 'wedge' } });
  const dg = await edit('deleteGroup', { name: 'FT team' });
  check(A, 'editGroup/deleteGroup', 'edit, delete', ok1(eg) && ok1(dg));
  // (the library as it was)
  await edit('deleteMaterial', { name: 'FT oilskin' });
  await edit('deleteAgent', { name: 'FT Tess' });
  await edit('deleteAgent', { name: 'FT Rex' });
  await tool('setMode', { mode: 'edit' });
}

/* ------------------------------------------------------------------ the 📦 Objects' tools (PLAN3 GE) */

async function objectsCheck() {
  const O = 'objects';
  const ex = await tool('listExamples', { kind: 'object' });
  const first = (ex.examples ?? [])[0];
  if (first) await edit('openExample', { kind: 'object', id: first.id, onClash: 'replace' });
  const g = await tool('getObject', first ? { object: first.title ?? first.name ?? first.id } : {});
  check(O, 'getObject', 'read', isOk(g) && g.object?.faces > 0, `${g.object?.name}: ${g.object?.faces} faces`);
  const name = g.object?.name;
  const v = await tool('setObjectView', { object: name, section: 'edit', view: 'shadedWire', camera: 'threeQuarter' });
  check(O, 'setObjectView', 'view', isOk(v) && v.view === 'shadedWire', JSON.stringify(v).slice(0, 120));
  const f0 = g.object?.faces ?? 0;
  const b = await edit('editMesh', { object: name, op: 'bevelEdges', select: { all: true }, amount: 0.02 });
  const g1 = await tool('getObject', { object: name });
  check(O, 'editMesh', 'bevelEdges', isOk(b) && b.applied && g1.object.faces !== f0, b.summary ?? b.error);
  const p = await tool('previewBoolean', { object: name, op: 'subtract', tool: 'sphere', at: [0, g1.object.max[1], 0], size: Math.max(...g1.object.size) * 0.4 });
  const g2 = await tool('getObject', { object: name });
  check(O, 'previewBoolean', 'preview', isOk(p) && p.preview && g2.object.faces === g1.object.faces, p.summary ?? p.error);
  const pa = await tool('applyPreview', { previewId: p.previewId });
  check(O, 'previewBoolean', 'apply', isOk(pa) && pa.applied, pa.summary ?? pa.error);
  const u = await edit('unwrapUV', { object: name, kind: 'smart' });
  check(O, 'unwrapUV', 'smart', isOk(u) && u.applied && /islands/.test(u.summary), u.summary ?? u.error);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const it = await edit('importTexture', { object: name, slot: 'normal', image: png, slotRepeat: [4, 4] });
  check(O, 'importTexture', 'slot', isOk(it) && it.applied, it.summary ?? it.error);
  const L = await edit('setMaterialLayers', { object: name, layers: [{ kind: 'paint', color: '#3a5a7a' }, { kind: 'rust', mask: { strokes: [[0, g1.object.size[1] / 2, 0, 0.1, 1]] } }] });
  const g3 = await tool('getObject', { object: name });
  check(O, 'setMaterialLayers', 'stack', isOk(L) && L.applied && g3.object.regions[0].layers?.length === 2, L.summary ?? L.error);
  await tool('wait', { seconds: 3 }, { quiet: true });
  await shot('ge-mcp-objects');
  const un = await tool('undo');
  const g4 = await tool('getObject', { object: name });
  check(O, 'undo', 'layers', isOk(un) && !g4.object.regions[0].layers, JSON.stringify(un));
  await tool('setMode', { mode: 'edit' });
}

/* ------------------------------------------------------------------ run */

try {
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'mcp-script-check', version: '1' } });
  log('INIT', JSON.stringify(init.result?.serverInfo));
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const list = await rpc('tools/list');
  log('TOOLS', list.result.tools.length);
  await openPage();
  for (const k of argv.includes('--only') ? arg('--only', '').split(',') : ['film', 'sceneFilm', 'story']) await (k === 'story' ? storyCheck() : k === 'objects' ? objectsCheck() : filmCheck(k));
  if (AUTHORING) await authoringCheck();
  // the matrix
  const kinds = [...new Set(checks.map((c) => c.kind))];
  const ops = ['create', 'read', 'update', 'delete', 'reorder', 'run'];
  const rows = [];
  for (const k of kinds)
    for (const w of ['script', 'step', 'event']) {
      const cell = (op) => {
        const c = checks.filter((x) => x.kind === k && x.what === w && (x.op === op || (op === 'run' && /^run|^stop/.test(x.op))));
        return c.length ? (c.every((x) => x.ok) ? 'ok' : 'FAIL') : '—';
      };
      if (checks.some((x) => x.kind === k && x.what === w)) rows.push(`| ${k} | ${w} | ${ops.map(cell).join(' | ')} |`);
    }
  const table = [`| script | what | ${ops.join(' | ')} |`, `|---|---|${ops.map(() => '---').join('|')}|`, ...rows].join('\n');
  console.log(`\n${table}\n`);
  for (const c of checks.filter((x) => x.kind === 'authoring' || x.kind === 'objects')) console.log(`${c.kind} ${c.what} (${c.op}): ${c.ok ? 'ok' : 'FAIL'} ${c.note}`);
  const failed = checks.filter((c) => !c.ok);
  log('DONE', `${checks.length} checks, ${failed.length} failed; page errors: ${openPage.errors?.length ?? 'n/a'}`);
  fs.writeFileSync(path.join(OUT, 'script-check.json'), JSON.stringify({ when: new Date().toISOString(), checks, table, pageErrors: openPage.errors ?? [] }, null, 1));
  if (failed.length) process.exitCode = 1;
} catch (e) {
  log('FAILED', e.stack ?? e);
  process.exitCode = 1;
} finally {
  try {
    openPage.ws?.close();
  } catch {
    /* (gone) */
  }
  server.stdin.end();
  setTimeout(() => process.exit(), 500);
}
