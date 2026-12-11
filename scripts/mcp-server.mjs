#!/usr/bin/env node
/**
 * The engine's MCP server (TODO 37; PLAN3 FM): the editor's tools and resources for any MCP client
 * (Claude Code, Claude Desktop, an Ollama-based MCP client…), done by the editor page that is open.
 * No dependencies: MCP is JSON-RPC 2.0, here over stdio (newline-delimited JSON).
 *
 *   node scripts/mcp-server.mjs [--port 5245] [--token <token>] [--tools <names>]
 *     (env: ENGINE_MCP_PORT, ENGINE_MCP_TOKEN, ENGINE_MCP_TOOLS; the token is random when not given)
 *   --tools: only these tools, for a client with a small context window (all 90 take ~31 000
 *     tokens in every request): tool names and groups (TOOL_GROUPS below), comma-separated, e.g.
 *     --tools look,scene,addAnnotation. bridgeStatus is always there. Default: all.
 *
 *   Claude Code:  claude mcp add engine -- node <repo>/scripts/mcp-server.mjs
 *   Other clients ({ "mcpServers": { "engine": { "command": "node", "args": ["<repo>/scripts/mcp-server.mjs"] } } })
 *
 * The bridge to the page: an HTTP server on 127.0.0.1:<port> only (never another address). The
 * editor (🤖 Assistant › 🔌 MCP bridge, the port and the token this prints on stderr) opens
 *   GET  /page/events?token=…   server-sent events: the requests ({ id, kind: 'call', name, args } |
 *                               { id, kind: 'resource', uri })
 *   POST /page/reply            header X-Engine-Token; { id, result } | { id, error }
 * A request without the token, from another host name (DNS rebinding) or from an origin that is
 * not this machine's (another web site) is refused, so nothing but the user's own editor page
 * answers for the editor. The newest page connected is the one used.
 *
 * Tools: src/editor/assistantTools.js (the same table the page runs: an edit previews unless called
 * with apply: true; applied, it is one undo step in the editor), and bridgeStatus (here: is a page
 * connected, the port and token to connect it). Resources: engine://scene, engine://selection,
 * engine://film-script, engine://annotations (from the page), engine://help and engine://help/{topic} (help.html, read here).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { TOOLS, mcpTools, toolNamed, helpTopics } from '../src/editor/assistantTools.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const VERSION = '1.0.0';
/** The protocol revisions spoken (the newest first): the client's if it is one, else the newest. */
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const argv = process.argv.slice(2);
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
/** Groups of tools for --tools (a small model's set is built from these). */
const TOOL_GROUPS = {
  look: ['getScene', 'getSelection', 'describe', 'listObjectTypes', 'listMaterials', 'help', 'select'],
  scene: ['placeObject', 'moveObject', 'deleteObject', 'setParams', 'setMaterial', 'setWeather', 'setTime', 'applyPreview', 'discardPreview', 'undo', 'redo', 'play', 'pause'],
  notes: ['listAnnotations', 'getAnnotation', 'addAnnotation', 'replyToAnnotation', 'resolveAnnotation'],
  scripts: ['listScripts', 'getScript', 'listScriptEvents', 'createScript', 'updateScript', 'deleteScript', 'addScriptStep', 'updateScriptStep', 'deleteScriptStep', 'moveScriptStep', 'setScriptEvent', 'deleteScriptEvent', 'playScript', 'getScriptState', 'fireEvent', 'chooseReply'],
};
if (argv.includes('--help') || argv.includes('-h')) {
  process.stderr.write(`node scripts/mcp-server.mjs [--port 5245] [--token <token>] [--tools <names>]  (an MCP server over stdio; the editor connects on 127.0.0.1:<port>; --tools: tool names and groups, comma-separated: ${Object.keys(TOOL_GROUPS).join(', ')}, all)\n`);
  process.exit(0);
}
const PORT = Number(arg('--port') ?? process.env.ENGINE_MCP_PORT ?? 5245);
const TOKEN = String(arg('--token') ?? process.env.ENGINE_MCP_TOKEN ?? crypto.randomBytes(18).toString('base64url'));
if (!/^[A-Za-z0-9_-]{8,128}$/.test(TOKEN)) {
  process.stderr.write('The token: 8 to 128 letters, digits, - or _.\n');
  process.exit(2);
}
const log = (...a) => process.stderr.write(`[engine-mcp] ${a.join(' ')}\n`);
/** The tools offered (--tools): a set of names, or null for all. */
const OFFERED = (() => {
  const spec = String(arg('--tools') ?? process.env.ENGINE_MCP_TOOLS ?? 'all').trim();
  if (!spec || spec === 'all') return null;
  const names = new Set();
  for (const w of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (w === 'all') return null;
    if (TOOL_GROUPS[w]) TOOL_GROUPS[w].forEach((n) => names.add(n));
    else if (toolNamed(w)) names.add(w);
    else log(`--tools: no tool or group "${w}" (groups: ${Object.keys(TOOL_GROUPS).join(', ')})`);
  }
  return names;
})();
const offered = (name) => !OFFERED || OFFERED.has(name);

// ---------------------------------------------------------------------------- the page

let page = null; // { res, since }
let port = PORT;
let client = null; // the MCP client's name (initialize)
let seq = 0;
const waiting = new Map(); // id → { resolve, reject, timer }

const LOCAL_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const sameToken = (t) => {
  const a = Buffer.from(String(t ?? '')), b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  // (this machine only: its host name, and a page of this machine's if a browser says whose)
  if (!LOCAL_HOST.test(req.headers.host ?? '')) return send(res, 403, { error: 'host' });
  if (origin && !LOCAL_ORIGIN.test(origin)) return send(res, 403, { error: 'origin' });
  const cors = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Engine-Token', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600' });
    return res.end();
  }
  if (req.method === 'GET' && url.pathname === '/page/events') {
    if (!sameToken(url.searchParams.get('token'))) return send(res, 403, { error: 'token' }, cors);
    if (page) page.res.end();
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`retry: 3000\nevent: hello\ndata: ${JSON.stringify({ server: 'engine-mcp', version: VERSION, client })}\n\n`);
    const me = (page = { res, since: Date.now() });
    const beat = setInterval(() => res.write(': keep-alive\n\n'), 15000);
    req.on('close', () => {
      clearInterval(beat);
      if (page === me) {
        page = null;
        log('the editor page went away');
      }
    });
    log('the editor page connected');
    return;
  }
  if (req.method === 'POST' && url.pathname === '/page/reply') {
    if (!sameToken(req.headers['x-engine-token'])) return send(res, 403, { error: 'token' }, cors);
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 24e6) req.destroy();
      else parts.push(c);
    });
    req.on('end', () => {
      let r;
      try {
        r = JSON.parse(Buffer.concat(parts).toString('utf8'));
      } catch {
        return send(res, 400, { error: 'json' }, cors);
      }
      const w = waiting.get(r?.id);
      if (w) {
        waiting.delete(r.id);
        clearTimeout(w.timer);
        r.error !== undefined ? w.reject(new Error(String(r.error))) : w.resolve(r.result);
      }
      send(res, 200, { ok: !!w }, cors);
    });
    return;
  }
  send(res, 404, { error: 'not here' }, cors);
});

/** A request to the page: its answer (or an error: no page, timed out). */
function askPage(q, timeout = 120000) {
  if (!page) return Promise.reject(new Error(notConnected()));
  const id = `q${++seq}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => (waiting.delete(id), reject(new Error('The editor did not answer in time.'))), timeout);
    waiting.set(id, { resolve, reject, timer });
    page.res.write(`event: request\ndata: ${JSON.stringify({ id, ...q })}\n\n`);
  });
}
function notConnected() {
  return `The editor is not connected. Open the editor (e.g. http://localhost:5173/?mode=edit), click 🤖 Assistant › 🔌 MCP bridge, and connect with port ${port} and token ${TOKEN}.`;
}

// ---------------------------------------------------------------------------- MCP over stdio

const LONG = new Set(['wait', 'record', 'showAgent', 'sculptBody', 'sculptFace', 'groomBrush', 'editGarment', 'setAgentSculpt', 'keyClip', 'makeClip', 'playScript', 'fireEvent', 'assignMaterial', 'newScene', 'loadScene', 'placeGroup', 'applyPreview', 'playMovie', 'newAgent', 'designBody', 'setAgentLooks', 'dressAgent', 'setAgentKit', 'setAgentBody', 'setAgentSkills', 'deleteAgent']);
const BRIDGE_TOOL = { name: 'bridgeStatus', title: 'Bridge status', description: 'Whether the editor page is connected to this MCP server, and the port and token to connect it (🤖 Assistant › 🔌 MCP bridge in the editor).', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } };
const RESOURCES = [
  { uri: 'engine://scene', name: 'scene', title: 'The open scene', description: 'The scene in the editor: its world, weather and objects (getScene).', mimeType: 'application/json' },
  { uri: 'engine://selection', name: 'selection', title: 'What is selected', description: 'What is marked in the editor now (getSelection).', mimeType: 'application/json' },
  { uri: 'engine://film-script', name: 'film-script', title: 'The film script', description: 'The script of the place’s movie (getFilmScript).', mimeType: 'application/json' },
  { uri: 'engine://annotations', name: 'annotations', title: 'Annotations', description: 'The notes pinned in the scene by the user and the assistant: their status, author, text, where they are and what they point at (listAnnotations).', mimeType: 'application/json' },
  { uri: 'engine://help', name: 'help', title: 'Help topics', description: 'The editor’s help: its topics (engine://help/{topic} reads one).', mimeType: 'application/json' },
];
const TEMPLATES = [{ uriTemplate: 'engine://help/{topic}', name: 'help-topic', title: 'A help topic', description: 'One topic of the editor’s help, as text.', mimeType: 'text/plain' }];

let topicsCache = null;
function topics() {
  if (!topicsCache) topicsCache = helpTopics(fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8'));
  return topicsCache;
}

/** A tool's result as MCP content: its text (JSON), a picture as an image. */
function toolResult(r) {
  if (r && typeof r === 'object' && r.error) return { content: [{ type: 'text', text: String(r.error) }], isError: true };
  const content = [];
  let rest = r;
  const m = r && typeof r.image === 'string' && /^data:(image\/[a-z+]+);base64,(.*)$/s.exec(r.image);
  if (m) {
    content.push({ type: 'image', mimeType: m[1], data: m[2] });
    rest = { ...r, image: `(the picture above, ${r.width}×${r.height})` };
  }
  content.unshift({ type: 'text', text: JSON.stringify(rest, null, 1) });
  return { content, isError: false };
}

async function handle(msg) {
  const { id, method, params = {} } = msg;
  const isCall = id !== undefined && id !== null;
  if (!method) return isCall ? null : undefined; // (a response to us: none are asked)
  const ok = (result) => (isCall ? { jsonrpc: '2.0', id, result } : undefined);
  const fail = (code, message) => (isCall ? { jsonrpc: '2.0', id, error: { code, message } } : undefined);
  switch (method) {
    case 'initialize': {
      client = params.clientInfo?.name ?? 'an MCP client';
      log(`${client} connected (protocol ${params.protocolVersion})`);
      return ok({
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false } },
        serverInfo: { name: 'engine-editor', title: 'Game engine editor', version: VERSION },
        instructions: 'Tools on the game engine’s world editor open in the browser. Look first (getSelection: "this", "him", "here" mean what is selected; getScene, describe, listObjectTypes, listMaterials, listClips, getFilmScript, listAnnotations: the notes the user pinned, help). Answer or act on a note, then leave your own: resolveAnnotation or addAnnotation with status done where you changed something, question where you are unsure. An edit tool without apply: true only previews (a ghost in the editor’s view, what would change); call it again with apply: true, or applyPreview, to do it as one undo step; undo takes it back. If the editor is not connected, bridgeStatus says how.',
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: [...mcpTools(TOOLS).filter((t) => offered(t.name)), BRIDGE_TOOL] });
    case 'tools/call': {
      const name = params.name;
      if (name === 'bridgeStatus') return ok(toolResult({ connected: !!page, since: page ? new Date(page.since).toISOString() : null, port, token: TOKEN, howTo: page ? 'Connected.' : notConnected() }));
      if (!toolNamed(name)) return fail(-32602, `Unknown tool: ${name}`);
      if (!offered(name)) return fail(-32602, `Tool not offered by this server (started with --tools): ${name}`);
      try {
        // (the studio's long ones: a wait of the movie's clock, a recording stopped, the Rig's sculpt mode opened: up to 10 min)
        return ok(toolResult(await askPage({ kind: 'call', name, args: params.arguments ?? {} }, LONG.has(name) ? 600000 : 120000)));
      } catch (e) {
        return ok({ content: [{ type: 'text', text: e.message }], isError: true });
      }
    }
    case 'resources/list':
      return ok({ resources: RESOURCES });
    case 'resources/templates/list':
      return ok({ resourceTemplates: TEMPLATES });
    case 'resources/read': {
      const uri = String(params.uri ?? '');
      try {
        if (uri === 'engine://help') return ok({ contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(topics().map((t) => ({ id: t.id, title: t.title, uri: `engine://help/${t.id}` }))) }] });
        if (uri.startsWith('engine://help/')) {
          const t = topics().find((x) => x.id === decodeURIComponent(uri.slice(14)));
          if (!t) return fail(-32002, `Resource not found: ${uri}`);
          return ok({ contents: [{ uri, mimeType: 'text/plain', text: `${t.title}\n\n${t.text}` }] });
        }
        if (!RESOURCES.some((r) => r.uri === uri)) return fail(-32002, `Resource not found: ${uri}`);
        const r = await askPage({ kind: 'resource', uri });
        return ok({ contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(r, null, 1) }] });
      } catch (e) {
        return fail(-32603, e.message);
      }
    }
    case 'prompts/list':
      return ok({ prompts: [] });
    case 'logging/setLevel':
      return ok({});
    default:
      if (method.startsWith('notifications/')) return undefined;
      return fail(-32601, `Method not found: ${method}`);
  }
}

function out(m) {
  if (m) process.stdout.write(`${JSON.stringify(m)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  if (Array.isArray(msg)) {
    const rs = (await Promise.all(msg.map((m) => handle(m).catch((e) => ({ jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32603, message: e.message } }))))).filter(Boolean);
    if (rs.length) out(rs);
    return;
  }
  try {
    out(await handle(msg));
  } catch (e) {
    out({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32603, message: e.message } });
  }
});
rl.on('close', () => {
  server.close();
  page?.res.end();
  process.exit(0);
});

server.on('error', (e) => {
  log(`cannot listen on 127.0.0.1:${PORT}: ${e.message} (another bridge? --port N)`);
});
server.listen(PORT, '127.0.0.1', () => {
  port = server.address().port;
  log(`listening on 127.0.0.1:${port} for the editor page · token ${TOKEN}`);
  log(`in the editor: 🤖 Assistant › 🔌 MCP bridge › port ${port}, the token above › Connect`);
});
