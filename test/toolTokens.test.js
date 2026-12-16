// PLAN3 GH (FEAT-132): scripts/toolTokens.mjs counts the tool groups in a model's own tokens, against a
// mocked Ollama (/api/chat: prompt_eval_count) and a mocked OpenAI-style server (usage.prompt_tokens).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { measureToolTokens, functionTools, formatRows } from '../scripts/toolTokens.mjs';
import { TOOLS, TOOL_GROUPS, toolsOfGroups } from '../src/editor/assistantTools.js';

/** A fake model server: a token is 3.5 characters of the tools' JSON, 40 for the rest; a prompt seen before is cached (Ollama counts only the new part). */
function fakeServer() {
  const seen = new Set();
  const bodies = [];
  const toolsTokens = (tools) => (tools ? Math.ceil(JSON.stringify(tools).length / 3.5) : 0);
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => {
      const body = JSON.parse(b);
      bodies.push({ url: req.url, body });
      if (body.model !== 'qwen-test') {
        res.writeHead(404, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: `model "${body.model}" not found, try pulling it first` }));
      }
      const key = JSON.stringify(body.messages) + JSON.stringify(body.tools ?? []);
      const n = seen.has(key) ? 3 : 40 + toolsTokens(body.tools);
      seen.add(key);
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url === '/api/chat') res.end(JSON.stringify({ model: body.model, message: { role: 'assistant', content: 'H' }, done: true, prompt_eval_count: n, eval_count: 1 }));
      else if (req.url === '/v1/chat/completions') res.end(JSON.stringify({ choices: [{ message: { content: 'H' } }], usage: { prompt_tokens: n, completion_tokens: 1 } }));
      else { res.writeHead(404); res.end(); }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, bodies, base: `http://127.0.0.1:${server.address().port}`, toolsTokens })));
}

test('each group in the model’s tokens: the request with its tools less the one without; a fresh nonce defeats the cache', async () => {
  const S = await fakeServer();
  try {
    const out = await measureToolTokens({ model: 'qwen-test', base: S.base });
    assert.equal(out.bare, 40);
    assert.deepEqual(out.rows.map((r) => r.group), [...Object.keys(TOOL_GROUPS), 'all']);
    for (const r of out.rows) {
      const tools = r.group === 'all' ? TOOLS : toolsOfGroups([r.group]);
      assert.equal(r.model, S.toolsTokens(functionTools(tools)), r.group);
      assert.ok(r.chars4 > 0 && r.tools === tools.length, r.group);
    }
    // the second run counts the same (the nonce: nothing cached)
    const again = await measureToolTokens({ model: 'qwen-test', base: S.base, groups: ['look+objects'] });
    assert.equal(again.rows[0].model, S.toolsTokens(functionTools(toolsOfGroups(['look', 'objects']))));
    const nonces = S.bodies.map((b) => b.body.messages[0].content);
    assert.equal(new Set(nonces).size, nonces.length, 'a nonce each');
    assert.ok(new Set(nonces.map((s) => s.length)).size === 1, 'nonces of one length');
    // as Continue sends them: OpenAI function tools, edits with apply; one token generated
    const sent = S.bodies.find((b) => b.body.tools?.some((t) => t.function.name === 'editMesh')).body;
    assert.equal(sent.options.num_predict, 1);
    assert.ok(sent.tools.find((t) => t.function.name === 'editMesh').function.parameters.properties.apply);
    // the count read from the group, so a tool added to it does not break this line
    assert.match(formatRows(out), new RegExp('objects\\s+' + toolsOfGroups(['objects']).length + ' tools\\s+\\d+ chars/4\\s+\\d+ qwen-test tokens'));
  } finally {
    S.server.close();
  }
});

test('the OpenAI-style endpoint (usage.prompt_tokens); a missing model and no server are said plainly', async () => {
  const S = await fakeServer();
  try {
    const out = await measureToolTokens({ model: 'qwen-test', base: S.base, api: 'openai', groups: ['movie'] });
    assert.equal(out.rows[0].model, S.toolsTokens(functionTools(toolsOfGroups(['movie']))));
    assert.ok(S.bodies.every((b) => b.url === '/v1/chat/completions' && b.body.max_tokens === 1));
    await assert.rejects(measureToolTokens({ model: 'nope', base: S.base, groups: ['look'] }), /404 .*not found/);
  } finally {
    S.server.close();
  }
  await assert.rejects(measureToolTokens({ model: 'qwen-test', base: 'http://127.0.0.1:9', groups: ['look'] }), /no model server at/);
});

test('mcp-server.mjs --sizes --ollama <model> --base <url> prints the model’s counts', async () => {
  const S = await fakeServer();
  try {
    const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
    const p = spawn(process.execPath, [script, '--sizes', '--ollama', 'qwen-test', '--base', S.base], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    const code = await new Promise((res) => p.on('close', res));
    assert.equal(code, 0, out);
    assert.match(out, new RegExp('body\\s+' + toolsOfGroups(['body']).length + ' tools\\s+\\d+ chars/4\\s+\\d+ qwen-test tokens'));
    assert.match(out, /^all\s+\d+ tools/m);
  } finally {
    S.server.close();
  }
});
