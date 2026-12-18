// The assistant's progress telemetry, crash detection and model fallback, and the wider
// subtask split (codebase context, implementation, review, research, browser, hosting).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chatLoop, classifyFailure, usageOf, ollamaPs, deviceShare } from '../src/editor/assistantOllama.js';
import { openaiChatLoop, toOpenAIMessages, escalationChain, remoteBase, taskChoice } from '../src/editor/assistantRemote.js';
import { intentFallback, normalizeRole, routeIntent, INTENT_ROLES } from '../src/editor/assistantIntent.js';
import { ollamaTools } from '../src/editor/assistantTools.js';

test('usage telemetry: tokens/s from Ollama timings is attached to events and returned', async () => {
  const replies = [
    {
      message: { role: 'assistant', content: 'hello' },
      prompt_eval_count: 100, prompt_eval_duration: 2e9,
      eval_count: 50, eval_duration: 5e9,
      total_duration: 7e9, load_duration: 1e9,
    },
  ];
  const events = [];
  const fetch = async () => ({ ok: true, json: async () => replies.shift() });
  const r = await chatLoop({ model: 'm', messages: [], tools: [], fetch, call: async () => ({}), onEvent: (e) => events.push(e) });
  assert.equal(r.usage.promptTokens, 100);
  assert.equal(r.usage.generatedTokens, 50);
  assert.equal(r.usage.promptTokensPerSecond, 50);
  assert.equal(r.usage.generationTokensPerSecond, 10);
  assert.equal(events[0].type, 'reply');
  assert.equal(events[0].usage.generationTokensPerSecond, 10);
  assert.equal(usageOf({}).generatedTokens, 0);
});

test('crash detection: a context error asks for another model; a connection error does not', () => {
  assert.deepEqual(classifyFailure(new Error('Ollama answered 400: the prompt exceeds the context length')).kind, 'context');
  assert.equal(classifyFailure('Message exceeds context limit').retryOtherModel, true);
  assert.equal(classifyFailure('context_length_exceeded').retryOtherModel, true);
  assert.equal(classifyFailure('CPU out of memory while allocating').kind, 'server');
  assert.equal(classifyFailure('qwen3 cannot use tools').kind, 'tools');
  assert.equal(classifyFailure('Ollama answered 404: model not found').kind, 'model');
  const down = classifyFailure('Ollama is not running at http://127.0.0.1:11434');
  assert.equal(down.kind, 'connection');
  assert.equal(down.retryOtherModel, false);
  assert.equal(classifyFailure('some odd failure').kind, 'unknown');
});

test('CPU/GPU share from /api/ps and the escalation chain order', async () => {
  assert.equal(deviceShare({ size: 100, sizeVram: 0 }).label, '100% CPU');
  assert.equal(deviceShare({ size: 100, sizeVram: 80 }).label, '20%/80% CPU/GPU');
  assert.equal(deviceShare({ size: 100, sizeVram: 100 }).label, '100% GPU');
  assert.equal(deviceShare({}).label, 'CPU/GPU unknown');
  const rows = await ollamaPs({ fetch: async () => ({ ok: true, json: async () => ({ models: [{ name: 'qwen3-coder-agent:latest', size: 100, size_vram: 25 }] }) }) });
  assert.equal(rows[0].sizeVram, 25);
  const remote = { allow: true, base: 'https://openrouter.ai/api/v1', model: 'claude-sonnet', key: 'k' };
  const chain = escalationChain({ primary: 'qwen3-coder-agent', fallbacks: ['qwen3-coder-agent', 'qwen3-coder-agent-40k'], remote });
  assert.deepEqual(chain.map((c) => [c.kind, c.model]), [['local', 'qwen3-coder-agent-40k'], ['remote', 'claude-sonnet']]);
  assert.deepEqual(escalationChain({ primary: 'a', fallbacks: ['b'], remote: { ...remote, allow: false } }).map((c) => c.model), ['b']);
  assert.equal(remoteBase('https://openrouter.ai/api/v1/'), 'https://openrouter.ai/api/v1');
  assert.throws(() => remoteBase('http://example.com'), /https/);
  // (a role set to online:<model> starts on the online/GPU endpoint; it needs the allow box)
  assert.deepEqual(taskChoice('qwen3-coder-agent', remote), { kind: 'local', model: 'qwen3-coder-agent' });
  const first = taskChoice('online:qwen3-coder', { allow: true, base: 'https://gpu.example/v1/', model: 'unused', key: 'k' });
  assert.equal(first.kind, 'remote');
  assert.equal(first.model, 'qwen3-coder');
  assert.equal(first.base, 'https://gpu.example/v1/');
  assert.throws(() => taskChoice('online:qwen3-coder', { ...remote, allow: false }), /Allow the assistant/);
  assert.throws(() => taskChoice('remote:qwen3-coder', { allow: true, base: '' }), /fill in its URL/);
});

test('the online fallback loop: OpenAI-compatible tool calls and usage, history converted', async () => {
  const sent = [];
  const replies = [
    { choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'getSelection', arguments: '{}' } }] } }], usage: { prompt_tokens: 20, completion_tokens: 5 } },
    { choices: [{ message: { role: 'assistant', content: 'The wall is selected.' } }], usage: { prompt_tokens: 30, completion_tokens: 8 } },
  ];
  const fetch = async (url, init) => {
    assert.match(url, /\/chat\/completions$/);
    assert.equal(init.headers.Authorization, 'Bearer secret');
    sent.push(JSON.parse(init.body));
    return { ok: true, json: async () => replies.shift() };
  };
  const messages = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'what is selected?' }];
  const events = [];
  const r = await openaiChatLoop({ base: 'https://openrouter.ai/api/v1', apiKey: 'secret', model: 'claude-sonnet', messages, tools: ollamaTools(), fetch, call: async () => ({ selected: { type: 'wall' } }), onEvent: (e) => events.push(e.type) });
  assert.equal(r.content, 'The wall is selected.');
  assert.equal(r.usage.promptTokens, 50);
  assert.equal(r.usage.generatedTokens, 13);
  assert.deepEqual(events, ['tool', 'reply']);
  const second = sent[1].messages;
  assert.equal(second.at(-1).role, 'tool');
  assert.equal(second.at(-1).tool_call_id, 'call_1');
  assert.equal(second.find((m) => m.role === 'assistant').tool_calls[0].id, 'call_1');
  // reusing the same history with an Ollama-shaped tool pair converts to matching ids
  const converted = toOpenAIMessages([
    { role: 'system', content: 's' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'a', arguments: '{}' } }, { function: { name: 'b', arguments: '{}' } }] },
    { role: 'tool', tool_name: 'b', content: '2' },
    { role: 'tool', tool_name: 'a', content: '1' },
  ]);
  assert.equal(converted[2].tool_call_id, converted[1].tool_calls[1].id);
  assert.equal(converted[3].tool_call_id, converted[1].tool_calls[0].id);
  // a picture carried beside the tool text: an image part for a vision model
  const withPic = toOpenAIMessages([
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', function: { name: 'objectPicture', arguments: '{}' } }] },
    { role: 'tool', tool_name: 'objectPicture', content: '(a picture)', images: ['data:image/jpeg;base64,QUJD'] },
  ]);
  assert.deepEqual(withPic[1].content[0], { type: 'text', text: '(a picture)' });
  assert.deepEqual(withPic[1].content[1], { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,QUJD' } });
  const bare = toOpenAIMessages([{ role: 'tool', tool_name: 'x', content: 't', images: ['QUJD'] }]);
  assert.equal(bare[0].content[1].image_url.url, 'data:image/jpeg;base64,QUJD', 'bare base64 gets its prefix');
});

test('intent split covers context, implementation, review, research, browser and hosting', async () => {
  for (const r of ['context', 'implementation', 'review', 'research', 'browser', 'hosting']) assert.ok(INTENT_ROLES.includes(r), r);
  assert.equal(normalizeRole('codebase-context'), 'context');
  assert.equal(normalizeRole('implement'), 'implementation');
  assert.equal(normalizeRole('deploy'), 'hosting');
  assert.equal(intentFallback('Deploy the site to GitHub Pages').subtasks[0].role, 'hosting');
  assert.equal(intentFallback('Research the latest docs for WebGPU').subtasks[0].role, 'research');
  assert.equal(intentFallback('Click the Play button in the browser').subtasks[0].role, 'browser');
  assert.equal(intentFallback('Review the diff for this change').subtasks[0].role, 'review');
  assert.equal(intentFallback('Find the file that renders the sky').subtasks[0].role, 'context');
  assert.equal(intentFallback('Implement the save button').subtasks[0].role, 'implementation');
  // a router answer with aliases and new roles is normalized, with its usage kept
  const fetch = async () => ({
    ok: true,
    json: async () => ({
      message: {
        content: JSON.stringify({
          intent: 'implementation',
          subtasks: [
            { task: 'Read the renderer', role: 'codebase-context', groups: ['look'] },
            { task: 'Change it', role: 'implement', groups: ['look'] },
            { task: 'Deploy it', role: 'deploy', groups: ['look'] },
          ],
        }),
      },
      prompt_eval_count: 40, prompt_eval_duration: 1e9, eval_count: 20, eval_duration: 2e9, total_duration: 3e9,
    }),
  });
  const route = await routeIntent({ model: 'router', text: 'Change the renderer and deploy it', fetch });
  assert.deepEqual(route.subtasks.map((s) => s.role), ['context', 'implementation', 'hosting']);
  assert.equal(route.usage.generatedTokens, 20);
  assert.equal(route.usage.generationTokensPerSecond, 10);
});

test('the Continue router config and prompt name the wider roles and a router fallback list', () => {
  const cfg = JSON.parse(fs.readFileSync(new URL('../.continue/intent-router.json', import.meta.url), 'utf8'));
  for (const r of ['context', 'implementation', 'review', 'research', 'browser', 'hosting']) assert.ok(cfg.taskModels[r], r);
  assert.ok(Array.isArray(cfg.routerFallbacks));
  const script = fs.readFileSync(new URL('../scripts/intent-router.mjs', import.meta.url), 'utf8');
  for (const r of ['context', 'implementation', 'review', 'research', 'browser', 'hosting']) assert.match(script, new RegExp(r));
  assert.match(script, /routerFallbacks/);
});
