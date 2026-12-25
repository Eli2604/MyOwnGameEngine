/**
 * The online fallback for the editor assistant (opt-in): any OpenAI-compatible
 * /chat/completions endpoint (for example OpenRouter for Claude, OpenAI, or a gateway for Copilot).
 * The local path in assistantOllama.js stays local; this module runs only when the user enables
 * remote fallback in the pane, and only after the task's local model crashes.
 *
 *   escalationChain({ primary, fallbacks, remote })  → the models to try in order
 *   taskChoice(name, remote)  → the first choice for a task model: { kind: 'local', model },
 *     or, for "online:<model>" / "remote:<model>" with remote.allow, that model on the remote
 *     endpoint first (a rented GPU with Qwen, or OpenRouter for Claude)
 *   openaiChatLoop({ base, apiKey, model, messages, tools, call, onEvent })
 *     same tool loop contract as chatLoop (assistantOllama.js): tools are Ollama/OpenAI function
 *     definitions, call(name, args) does the tool, onEvent gets the same events with usage.
 *
 * The remote endpoint may be a paid model provider or a rented GPU server running an
 * OpenAI-compatible server (vLLM, Ollama, …); docs/engine/gpu-offload.md.
 */
import { usageOf, resultText, resultImage } from './assistantOllama.js';
import { readStream } from './assistantStream.js';

/** A remote base: https, or http only on this machine. Returns the base without a trailing slash. */
export function remoteBase(base) {
  let u;
  try {
    u = new URL(String(base ?? ''));
  } catch {
    throw new Error(`Not an address: ${base}`);
  }
  const local = /^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
    throw new Error(`Remote fallback must use https (or http on localhost), not ${u.protocol}//${u.host}.`);
  }
  return `${u.protocol}//${u.host}${u.pathname}`.replace(/\/+$/, '');
}

/**
 * The first model for a task role: local, or the remote endpoint when the task model is written
 * "online:<model>" or "remote:<model>" and the remote endpoint is allowed. Throws (in words) when
 * the prefix asks for the remote endpoint but it is not allowed.
 */
export function taskChoice(name, remote) {
  const raw = String(name ?? '').trim();
  const m = /^(?:online|remote):(.+)$/i.exec(raw);
  if (!m) return { kind: 'local', model: raw };
  const model = m[1].trim();
  if (!remote?.allow) {
    throw new Error(`Task model "${raw}" asks for the online/GPU endpoint: tick "Allow the assistant to send prompts to this online model" in the pane, with its URL and model.`);
  }
  if (!remote.base) throw new Error(`Task model "${raw}" asks for the online/GPU endpoint: fill in its URL (and model, if needed) in the pane.`);
  return { kind: 'remote', model, base: remote.base, key: remote.key ?? '', label: remote.label || model };
}

/** The model choices in order: local fallbacks, then the remote model when it is allowed. */
export function escalationChain({ primary, fallbacks = [], remote } = {}) {
  const chain = [];
  const seen = new Set([primary].filter(Boolean));
  for (const raw of [].concat(fallbacks ?? [])) {
    const m = String(raw ?? '').trim();
    if (m && !seen.has(m)) {
      seen.add(m);
      chain.push({ kind: 'local', model: m });
    }
  }
  if (remote?.allow && remote.base && remote.model) {
    chain.push({ kind: 'remote', model: remote.model, base: remote.base, key: remote.key ?? '', label: remote.label || remote.model });
  }
  return chain;
}

/** Our message list (Ollama shape: tool_calls without ids, tool messages with tool_name) → OpenAI shape. */
export function toOpenAIMessages(messages = []) {
  const out = [];
  let pending = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === 'assistant' && m.tool_calls?.length) {
      pending = [];
      const calls = m.tool_calls.map((tc, k) => {
        const id = tc.id ?? `call_${i}_${k}`;
        const name = tc.function?.name;
        pending.push({ id, name });
        return {
          id,
          type: 'function',
          function: {
            name,
            arguments: typeof tc.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function?.arguments ?? {}),
          },
        };
      });
      out.push({ role: 'assistant', content: m.content ?? '', tool_calls: calls });
    } else if (m.role === 'tool') {
      const idx = pending.findIndex((p) => p.name === m.tool_name);
      const pick = idx >= 0 ? pending.splice(idx, 1)[0] : pending.shift();
      // (a picture in the tool result: a vision model reads it as an image part; the text stays)
      const imgs = (Array.isArray(m.images) ? m.images : []).filter((x) => typeof x === 'string' && x.length);
      const content = imgs.length
        ? [{ type: 'text', text: String(m.content ?? '') }, ...imgs.map((im) => ({ type: 'image_url', image_url: { url: im.startsWith('data:') ? im : `data:image/jpeg;base64,${im}` } }))]
        : String(m.content ?? '');
      out.push({ role: 'tool', tool_call_id: pick?.id ?? m.tool_call_id ?? `call_${i}`, content });
    } else {
      out.push({ role: m.role ?? 'user', content: m.content ?? '' });
    }
  }
  return out;
}

function argsOf(a) {
  if (a && typeof a === 'object') return a;
  try {
    return JSON.parse(a ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** The tool loop against an OpenAI-compatible /chat/completions endpoint. */
export async function openaiChatLoop({ base, apiKey = '', model, messages, tools, call, onEvent = () => {}, maxSteps = 8, fetch: f = globalThis.fetch, signal, stream = false } = {}) {
  const b = remoteBase(base);
  if (!model) throw new Error('Pick a remote model (fallback model name).');
  const started = Date.now();
  const total = { promptTokens: 0, generatedTokens: 0, promptTokensPerSecond: 0, generationTokensPerSecond: 0, loadSeconds: 0, seconds: 0, promptSeconds: 0, generationSeconds: 0 };
  const rate = (n, s) => (s > 0 ? Math.round((n / s) * 100) / 100 : 0);
  const addUsage = (u) => {
    total.promptTokens += u.promptTokens;
    total.generatedTokens += u.generatedTokens;
    total.promptSeconds += u.promptTokensPerSecond > 0 ? u.promptTokens / u.promptTokensPerSecond : 0;
    total.generationSeconds += u.generationTokensPerSecond > 0 ? u.generatedTokens / u.generationTokensPerSecond : 0;
    total.seconds = Math.round(((Date.now() - started) / 1000) * 100) / 100;
    total.promptTokensPerSecond = rate(total.promptTokens, total.promptSeconds);
    total.generationTokensPerSecond = rate(total.generatedTokens, total.generationSeconds);
  };
  for (let step = 0; step < maxSteps; step++) {
    const asked = Date.now();
    let res;
    try {
      res = await f(`${b}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model,
          messages: toOpenAIMessages(messages),
          stream: !!stream,
          tools: typeof tools === 'function' ? tools() : tools,
        }),
        signal,
      });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new Error(`Remote model ${model} is not reachable (${e?.message ?? e}).`);
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`Remote model ${model} answered ${res.status}: ${t.slice(0, 300)}`);
    }
    // (FEAT-7: streamed, its words shown as they come; editor/assistantStream.js)
    const j = stream ? await readStream(res, { kind: 'openai', signal, onDelta: (content) => onEvent({ type: 'delta', content, step }) }) : await res.json();
    const usage = usageOf(j, Date.now() - asked);
    addUsage(usage);
    const m = j.choices?.[0]?.message ?? { role: 'assistant', content: '' };
    messages.push({ role: 'assistant', content: m.content ?? '', ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) });
    if (!m.tool_calls?.length) {
      onEvent({ type: 'reply', content: m.content ?? '', usage: { ...usage, ...total } });
      return { content: m.content ?? '', steps: step + 1, usage: total };
    }
    if (m.content) onEvent({ type: 'say', content: m.content, usage });
    for (const tc of m.tool_calls) {
      const name = tc.function?.name;
      const args = argsOf(tc.function?.arguments);
      const result = await call(name, args);
      onEvent({ type: 'tool', name, args, result, usage: { ...usage, ...total } });
      messages.push({ role: 'tool', tool_call_id: tc.id ?? `call_${step}`, tool_name: name, content: resultText(result), ...(resultImage(result) ? { images: [resultImage(result)] } : {}) });
    }
  }
  const content = '(Stopped after too many tool calls: ask again, more narrowly.)';
  onEvent({ type: 'reply', content, usage: total });
  return { content, steps: maxSteps, usage: total };
}
