#!/usr/bin/env node
/**
 * The tool groups' sizes in a model's own tokens (PLAN3 GH, FEAT-132): each group's tools sent to a
 * local model as Continue sends them (OpenAI function tools: name, description, the input schema;
 * edits with their apply), and the prompt tokens the model counted, less the same request without
 * tools. GG's measure (the tools/list JSON at ~4 characters a token) beside it.
 *
 *   node scripts/toolTokens.mjs [--model qwen3-coder-agent] [--base http://127.0.0.1:11434]
 *                               [--api ollama|openai] [--groups look,objects,…] [--json]
 *   node scripts/mcp-server.mjs --sizes --ollama <model>     (the same, from the server's --sizes)
 *
 * --api ollama (the default): POST <base>/api/chat, the count is its prompt_eval_count.
 * --api openai: POST <base>/v1/chat/completions (Ollama's, llama.cpp's, LM Studio's), usage.prompt_tokens.
 * One token is generated per request. Every request starts with a fresh nonce of the same length, so a
 * server's prompt cache cannot shorten a count (Ollama reports only the tokens it had to read).
 * Nothing is installed or pulled: with no server there, it says so and exits 2.
 */
import crypto from 'node:crypto';
import { TOOLS, TOOL_GROUPS, toolsOfGroups, mcpTools, mcpToolTokens } from '../src/editor/assistantTools.js';

export const DEFAULT_MODEL = 'qwen3-coder-agent';
export const DEFAULT_BASE = 'http://127.0.0.1:11434';

/** The tools as an OpenAI-style client (Continue) hands them to the model. */
export const functionTools = (tools) => mcpTools(tools).map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));

/** One request's prompt tokens, as the server counted them. */
async function promptTokens({ base, model, api, tools, fetchImpl }) {
  const messages = [{ role: 'system', content: `Session ${crypto.randomBytes(8).toString('hex')}.` }, { role: 'user', content: 'Hello.' }];
  const openai = api === 'openai';
  const url = `${base.replace(/\/$/, '')}${openai ? '/v1/chat/completions' : '/api/chat'}`;
  const body = openai
    ? { model, messages, max_tokens: 1, stream: false, ...(tools.length ? { tools } : {}) }
    : { model, messages, stream: false, options: { num_predict: 1, temperature: 0 }, ...(tools.length ? { tools } : {}) };
  let r;
  try {
    r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error(`no model server at ${base} (${e.cause?.code ?? e.message}): start Ollama (ollama serve) and pull the model first`);
  }
  const text = await r.text();
  if (!r.ok) throw new Error(`${url}: ${r.status} ${text.slice(0, 200)}`);
  const j = JSON.parse(text);
  const n = openai ? j.usage?.prompt_tokens : j.prompt_eval_count;
  if (!Number.isFinite(n)) throw new Error(`${url}: no prompt token count in the answer (${text.slice(0, 200)})`);
  return n;
}

/**
 * Each group's tools in the model's tokens: [{ group, tools, chars4, model }], the bare request's
 * count subtracted (a group: the tools alone; 'all': every tool).
 */
export async function measureToolTokens({ model = DEFAULT_MODEL, base = DEFAULT_BASE, api = 'ollama', groups = Object.keys(TOOL_GROUPS), fetchImpl = globalThis.fetch } = {}) {
  const bare = await promptTokens({ base, model, api, tools: [], fetchImpl });
  const rows = [];
  for (const g of [...groups, 'all']) {
    const tools = g === 'all' ? TOOLS : toolsOfGroups(g.split('+'));
    const n = await promptTokens({ base, model, api, tools: functionTools(tools), fetchImpl });
    rows.push({ group: g, tools: tools.length, chars4: mcpToolTokens(tools), model: n - bare });
  }
  return { model, api, bare, rows };
}

/** The table printed. */
export function formatRows({ model, bare, rows }) {
  const lines = rows.map((r) => `${r.group.padEnd(16)} ${String(r.tools).padStart(3)} tools  ${String(r.chars4).padStart(6)} chars/4  ${String(r.model).padStart(6)} ${model} tokens  (${(r.model / r.chars4).toFixed(2)}×)`);
  return `${lines.join('\n')}\n(the request without tools: ${bare} tokens, taken off each; chars/4: GG's measure of the tools/list JSON)\n`;
}

if (/[\\/]toolTokens\.mjs$/.test(process.argv[1] ?? '')) {
  const argv = process.argv.slice(2);
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stderr.write('node scripts/toolTokens.mjs [--model qwen3-coder-agent] [--base http://127.0.0.1:11434] [--api ollama|openai] [--groups look,objects,look+objects] [--json]\n');
    process.exit(0);
  }
  try {
    const out = await measureToolTokens({ model: arg('--model') ?? DEFAULT_MODEL, base: arg('--base') ?? DEFAULT_BASE, api: arg('--api') ?? 'ollama', groups: arg('--groups')?.split(',') ?? undefined });
    process.stdout.write(argv.includes('--json') ? `${JSON.stringify(out, null, 1)}\n` : formatRows(out));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(2);
  }
}
