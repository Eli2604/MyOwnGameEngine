/**
 * The assistant on a local model (PLAN3 FM): Ollama's chat API (http://127.0.0.1:11434,
 * /api/tags, /api/chat with tools) and the tool loop run in the page — the model asks for tools,
 * the page does them (editor/assistantApi.js), their results go back, until it answers. No three.js,
 * no DOM (test/assistant.test.js runs it on a mocked fetch).
 *
 *   const models = await ollamaModels({ base });                      // ['qwen2.5:7b', …]
 *   const r = await chatLoop({ base, model, messages, tools, call, onEvent });
 *     messages  the conversation ({ role, content }…; the system prompt first), extended in place
 *     tools     Ollama's tool definitions (assistantTools.js ollamaTools)
 *     call(name, args) → the tool's result (the page's AssistantApi.call)
 *     onEvent({ type: 'tool', name, args, result } | { type: 'reply', content })
 *   → { content, steps }
 *
 * Nothing leaves this machine: the base is the local Ollama (a non-local base is refused).
 */

export const OLLAMA_BASE = 'http://127.0.0.1:11434';

/** Only a model on this machine (localhost, 127.x, [::1]). */
export function localBase(base = OLLAMA_BASE) {
  let u;
  try {
    u = new URL(base);
  } catch {
    throw new Error(`Not an address: ${base}`);
  }
  if (!/^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname) || !/^https?:$/.test(u.protocol)) throw new Error(`The assistant talks only to a model on this machine (localhost), not ${u.host}.`);
  return u.origin;
}

/** Why Ollama could not be reached, in words for the pane. */
export function notRunning(base, err) {
  return `Ollama is not running at ${base} (${err?.message ?? err}). Install it from ollama.com, start it (the Ollama app, or \`ollama serve\`), pull a model that can use tools (\`ollama pull qwen2.5\` or \`llama3.1\`), then ⟳.`;
}

/** The models Ollama has (/api/tags): their names. */
export async function ollamaModels({ base = OLLAMA_BASE, fetch: f = globalThis.fetch } = {}) {
  const b = localBase(base);
  let res;
  try {
    res = await f(`${b}/api/tags`);
  } catch (e) {
    throw new Error(notRunning(b, e));
  }
  if (!res.ok) throw new Error(`Ollama answered ${res.status} for its models.`);
  const j = await res.json();
  return (j.models ?? []).map((m) => m.name ?? m.model).filter(Boolean);
}

/** The system prompt: what the assistant is, how its tools work, what is selected now, the open notes near it (editor/annotations.js). */
export function systemPrompt(context = {}) {
  return [
    'You are the assistant of a game engine’s world editor (a voxel world: objects, terrain, weather, agents, animation clips, films).',
    'Use the tools to look (getSelection, getScene, describe, listObjectTypes, listMaterials, listClips, getFilmScript, help) before you change anything.',
    '"This", "him", "here" mean what is selected in the editor (getSelection). Positions are metres in the world (x, z; y up).',
    'modelFromPhoto is image-based 3D generation, not text-to-3D: it requires an image, file or URL. If the user asks for a specific named object but gives no source picture, ask for a clear photo or local file; do not pretend to generate it and do not substitute a generic catalog object.',
    'Use listAnnotations and getAnnotation when the user refers to “the annotation”, “that note”, or an annotation id; an annotation can describe a location or target for a tool.',
    'Navigation module context is separate from the world: “in Objects” means create or edit the object in the 📦 Objects library; modelFromPhoto adds to the library, object tools edit the open library object, and placeObject is only for placing a copy in the world. Do not place it in the scene when the request names Objects or the open Object as the target.',
    'A change (placeObject, moveObject, setMaterial, paintTerrain, placeForest, setWeather, makeClip, editFilmScript…) is only previewed: the user sees it and applies or discards it. Say what you previewed, in a sentence or two.',
    'The user pins notes (annotations) in the scene: answer or act on them, then leave your own (resolveAnnotation, replyToAnnotation; addAnnotation: status done where you changed something, question where you are unsure). listAnnotations and getAnnotation read them with what they point at.',
    'Answer briefly.',
    context.selection ? `Selected now: ${JSON.stringify(context.selection).slice(0, 1500)}` : '',
    context.annotations?.length ? `Open notes near the selection (annotations): ${JSON.stringify(context.annotations).slice(0, 2000)}` : '',
    context.attachments?.length ? `Attached by the user: ${context.attachments.join(', ')}. Their content is available to the matching modelFromPhoto, modelFromPointCloud or clipFromVideo tool.` : '',
    context.navigation ? `Navigation pane context: ${JSON.stringify(context.navigation).slice(0, 1000)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Arguments as Ollama gives them (an object, or JSON text from some models). */
function argsOf(a) {
  if (a && typeof a === 'object') return a;
  try {
    return JSON.parse(a ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** A tool's result as the text the model reads (an image left out: too long for its context). */
export function resultText(r) {
  const o = r && typeof r === 'object' && r.image ? { ...r, image: `(a picture, ${r.width}×${r.height}: shown to the user)` } : r;
  const s = JSON.stringify(o ?? null);
  return s.length > 12000 ? `${s.slice(0, 12000)}…(cut)` : s;
}

/** The tool loop: chat, do the tools it asks for, chat again, until it answers (or maxSteps).
 *  tools: the definitions, or a function giving them at each step (the set can grow: moreTools). */
export async function chatLoop({ base = OLLAMA_BASE, model, messages, tools, call, onEvent = () => {}, maxSteps = 8, fetch: f = globalThis.fetch, signal } = {}) {
  const b = localBase(base);
  if (!model) throw new Error('Pick a model (Ollama’s, ⟳ lists them).');
  for (let step = 0; step < maxSteps; step++) {
    let res;
    try {
      res = await f(`${b}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages, tools: typeof tools === 'function' ? tools() : tools, stream: false }), signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new Error(notRunning(b, e));
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(/does not support tools/i.test(t) ? `${model} cannot use tools: pull one that can (qwen2.5, llama3.1, mistral-nemo…).` : `Ollama answered ${res.status}: ${t.slice(0, 200)}`);
    }
    const j = await res.json();
    const m = j.message ?? { role: 'assistant', content: '' };
    messages.push({ role: 'assistant', content: m.content ?? '', ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) });
    if (!m.tool_calls?.length) {
      onEvent({ type: 'reply', content: m.content ?? '' });
      return { content: m.content ?? '', steps: step + 1 };
    }
    if (m.content) onEvent({ type: 'say', content: m.content });
    for (const tc of m.tool_calls) {
      const name = tc.function?.name;
      const args = argsOf(tc.function?.arguments);
      const result = await call(name, args);
      onEvent({ type: 'tool', name, args, result });
      messages.push({ role: 'tool', tool_name: name, content: resultText(result) });
    }
  }
  const content = '(Stopped after too many tool calls: ask again, more narrowly.)';
  onEvent({ type: 'reply', content });
  return { content, steps: maxSteps };
}
