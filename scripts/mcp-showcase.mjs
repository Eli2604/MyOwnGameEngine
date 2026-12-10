#!/usr/bin/env node
/**
 * The MCP test drive (PLAN3 FR; docs/showcase/rescue-team-script.md): an AI client's whole build of a scene, through
 * the engine's MCP server (scripts/mcp-server.mjs) and nothing else, written down so it can be run again:
 * the terrain and a farmhouse, a person from the base body to a dressed, groomed rescuer, her team (similar people and a
 * dog), the team at work at the house, and a teaser movie of it recorded in the page.
 *
 *   node scripts/mcp-showcase.mjs [--stages terrain,house,body,groom,rig,team,work,film,movie] [--out dir]
 *                                 [--port 5255] [--page http://localhost:5173] [--cdp 9414]
 *
 * It starts the MCP server over stdio as any MCP client does (initialize, tools/list, tools/call, resources/read) and
 * prints its calls. The editor page must be open and connected to the bridge (🤖 Assistant › 🔌 MCP bridge, the port and
 * the token printed): with --cdp <port> (a Chrome started with --remote-debugging-port) it opens the page there and
 * connects it through the pane's own fields, as a user would; without, it waits for you to do so.
 * Every stage ends with screenshots (the `screenshot` tool) in --out; the movie is written to
 * public/media/rescue-team-teaser.webm (the `getRecording` tool's pieces). The library edits stay in that browser's
 * library (the agents, the groups), so a stage can be run again on its own.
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
const PORT = Number(arg('--port', 5255));
const PAGE = arg('--page', 'http://localhost:5173');
const CDP = arg('--cdp', null);
const OUT = path.resolve(arg('--out', path.join(ROOT, 'docs/showcase/shots')));
const STAGES = arg('--stages', 'terrain,house,body,groom,rig,team,work,film').split(',');
const MOVIE = path.join(ROOT, 'public/media/rescue-team-teaser.webm');
const TOKEN = `showcase_${Math.random().toString(36).slice(2, 14)}`;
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
const rpc = (method, params = {}, ms = 660e3) =>
  new Promise((res) => {
    const k = ++rid;
    waiting.set(k, res);
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    setTimeout(() => res({ timeout: true }), ms);
  });
/** A tool called: its result parsed (an error thrown unless soft), a picture saved when it is one. */
export const calls = [];
async function tool(name, args = {}, { soft = false, quiet = false } = {}) {
  const r = await rpc('tools/call', { name, arguments: args });
  const text = r.result?.content?.[0]?.text ?? r.error?.message ?? JSON.stringify(r);
  const isErr = !!(r.result?.isError || r.error || r.timeout);
  calls.push({ name, args, ok: !isErr });
  if (!quiet) log(isErr ? 'ERR ' : 'tool', name, JSON.stringify(args).slice(0, 220), '→', text.replace(/\s+/g, ' ').slice(0, 300));
  if (isErr && !soft) throw new Error(`${name}: ${text}`);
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
/** A screenshot (the tool) saved as <out>/<name>.jpg. */
async function shot(name, width = 1280) {
  const r = await tool('screenshot', { width }, { quiet: true });
  if (r.imageData) {
    const f = path.join(OUT, `${name}.jpg`);
    fs.writeFileSync(f, Buffer.from(r.imageData, 'base64'));
    log('SHOT', f);
  }
}
const edit = (name, args) => tool(name, { ...args, apply: true });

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
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) (pend.get(m.id)(m), pend.delete(m.id));
    else if (m.method === 'Runtime.exceptionThrown') log('PAGE ERROR', (m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? '').slice(0, 300));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: `${PAGE}/?mode=edit&scenario=${arg('--scenario', 'windowEntry')}${arg('--query', '')}` });
  for (let k = 0; k < 120; k++) {
    await sleep(2000);
    if (await ev(`return !!window.fire?.sim?.world && !!JSON.parse(JSON.stringify(window.fire.sceneReady?.() ?? {})).ready`)) break;
  }
  // the user's part: the Assistant pane, its bridge's port and token, Connect
  log('CONNECT', await ev(`try { window.fire?.walk?.menu?.isOpen && window.fire.walk.menu.close(); } catch {}
    await fire.editor.openAssistant(true);
    const p = document.querySelector('#assistantPane');
    p.querySelector('details.bridge').open = true;
    p.querySelector('input[type=number]').value = '${PORT}';
    p.querySelector('input[type=password]').value = '${TOKEN}';
    [...p.querySelectorAll('button')].find((b) => b.textContent === 'Connect').click();
    for (let i = 0; i < 60 && fire.editor.assistant.bridge.status !== 'connected'; i++) await new Promise((r) => setTimeout(r, 250));
    await fire.editor.openAssistant(false);
    return fire.editor.assistant.bridge.status`));
  openPage.ws = ws;
}

/* ------------------------------------------------------------------ the stages */

import { STAGES as BUILD } from './mcp-showcase-stages.mjs';

try {
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'mcp-showcase', version: '1' } });
  log('INIT', JSON.stringify(init.result?.serverInfo));
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const list = await rpc('tools/list');
  log('TOOLS', list.result.tools.length, list.result.tools.map((t) => t.name).join(' '));
  await openPage();
  const ctx = { tool, edit, shot, log, sleep, OUT, MOVIE, rpc, fs, path, state: {} };
  for (const s of STAGES) {
    if (!BUILD[s]) throw new Error(`No stage ${s} (${Object.keys(BUILD).join(', ')})`);
    log(`==== stage ${s}`);
    await BUILD[s](ctx);
  }
  // (a few seconds for the browser to write its storage: the library's last edits were lost to a Chrome closed at once)
  await tool('wait', { seconds: 4 }, { quiet: true });
  log('DONE', `${calls.length} calls, ${calls.filter((c) => !c.ok).length} errors`);
  fs.writeFileSync(path.join(OUT, `calls-${STAGES.join('-')}.json`), JSON.stringify(calls, null, 1));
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
