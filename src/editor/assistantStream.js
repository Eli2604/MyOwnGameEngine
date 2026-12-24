/**
 * The assistant's replies streamed (FEAT-7, WP-ASSISTRIG): the model's words shown as they come, the reply put
 * together from its pieces, and stopped mid-way (the pane's ■ Stop: an AbortSignal).
 *
 *   streamReply(kind)         a reply put together piece by piece: push(text) → its new words ([delta…]);
 *                             end() → the reply as the whole answer is ({ message } for Ollama's, { choices } for
 *                             an OpenAI-compatible endpoint's), with its token counts
 *     kind 'ollama'  Ollama's /api/chat with stream: true: a JSON object a line ({ message: { content,
 *                    tool_calls }, done }), the last with its counts (eval_count, …)
 *     kind 'openai'  /chat/completions with stream: true: server-sent events (data: { choices: [{ delta: { content,
 *                    tool_calls: [{ index, id, function: { name, arguments (a piece of the JSON) } }] } }] },
 *                    data: [DONE]), usage in the last if the endpoint sends it
 *   readStream(res, { kind, onDelta, signal })  a fetch Response read to its end (its body's reader), onDelta(text)
 *                             for each piece → the whole reply (as streamReply's end); stopped: an AbortError
 *                             carrying what came (err.partial)
 *
 * Used by editor/assistantOllama.js chatLoop and editor/assistantRemote.js openaiChatLoop when stream is on (the
 * pane's). No DOM, no three.js: test/assistRig.test.js.
 */

/** An AbortError, carrying the words that came before it stopped. */
export function stopped(partial = '') {
  const e = new Error('Stopped.');
  e.name = 'AbortError';
  e.partial = partial;
  return e;
}

/** A reply put together from its pieces. */
export function streamReply(kind = 'ollama') {
  let buf = '', content = '', last = {}, usage = null;
  const calls = [];
  const take = (j) => {
    const out = [];
    if (kind === 'ollama') {
      const m = j.message ?? {};
      if (m.content) (content += m.content), out.push(m.content);
      for (const tc of m.tool_calls ?? []) calls.push(tc);
      if (j.done) last = j;
      return out;
    }
    if (j.usage) usage = j.usage;
    const d = j.choices?.[0]?.delta ?? {};
    if (d.content) (content += d.content), out.push(d.content);
    for (const tc of d.tool_calls ?? []) {
      const i = tc.index ?? calls.length;
      const c = (calls[i] ??= { id: tc.id, type: 'function', function: { name: '', arguments: '' } });
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.function.name += tc.function.name;
      if (tc.function?.arguments) c.function.arguments += tc.function.arguments;
    }
    return out;
  };
  const line = (l) => {
    l = l.trim();
    if (kind === 'openai') {
      if (!l.startsWith('data:')) return [];
      l = l.slice(5).trim();
      if (l === '[DONE]') return [];
    }
    if (!l) return [];
    try {
      return take(JSON.parse(l));
    } catch {
      return [];
    }
  };
  return {
    push(text) {
      buf += text;
      const out = [];
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        out.push(...line(buf.slice(0, i)));
        buf = buf.slice(i + 1);
      }
      return out;
    },
    get content() {
      return content;
    },
    end() {
      if (buf.trim()) line(buf);
      buf = '';
      const tool_calls = calls.filter(Boolean);
      const message = { role: 'assistant', content, ...(tool_calls.length ? { tool_calls } : {}) };
      if (kind === 'ollama') {
        const { message: _m, ...counts } = last;
        return { ...counts, message };
      }
      return { choices: [{ message }], ...(usage ? { usage } : {}) };
    },
  };
}

/** A streamed Response read to its end: onDelta for each piece; → the whole reply. Stopped: AbortError (err.partial). */
export async function readStream(res, { kind = 'ollama', onDelta = () => {}, signal } = {}) {
  const R = streamReply(kind);
  const reader = res.body?.getReader?.();
  if (!reader) {
    // (no body to read piece by piece, a test's or an old fetch's: the whole text at once)
    const text = typeof res.text === 'function' ? await res.text() : '';
    for (const d of R.push(`${text}\n`)) onDelta(d);
    return R.end();
  }
  const dec = new TextDecoder();
  const stop = () => reader.cancel().catch(() => {});
  if (signal?.aborted) throw (await stop(), stopped(''));
  signal?.addEventListener?.('abort', stop, { once: true });
  try {
    for (;;) {
      let r;
      try {
        r = await reader.read();
      } catch (e) {
        if (signal?.aborted) throw stopped(R.content);
        throw e;
      }
      if (signal?.aborted) throw stopped(R.content);
      if (r.done) break;
      for (const d of R.push(dec.decode(r.value, { stream: true }))) onDelta(d);
    }
    for (const d of R.push(`${dec.decode()}\n`)) onDelta(d);
    return R.end();
  } finally {
    signal?.removeEventListener?.('abort', stop);
  }
}
