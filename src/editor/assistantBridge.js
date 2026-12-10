/**
 * The page's end of the MCP bridge (TODO 37; PLAN3 FM): scripts/mcp-server.mjs, run by an MCP client
 * (Claude Code, Claude Desktop, an Ollama MCP client…), serves 127.0.0.1:<port> only; the editor
 * connects to it when the user enables it in the Assistant pane with the bridge's token (it prints
 * it; another web page cannot know it, so cannot drive the editor).
 *
 *   GET  /page/events?token=…   server-sent events: { id, kind: 'call', name, args } | { id, kind: 'resource', uri }
 *   POST /page/reply            X-Engine-Token: … ; { id, result } | { id, error }
 *
 * Each call is done by the page's AssistantApi (source 'remote'): its edits previewed unless asked
 * with apply: true (and, with "confirm" on, those wait for the user's Apply).
 *
 *   const B = new BridgeClient(api, { onStatus });  B.connect({ port: 5245, token });  B.close();
 */

/** What a resource of the bridge reads in the page. */
export const PAGE_RESOURCES = { 'engine://scene': 'getScene', 'engine://selection': 'getSelection', 'engine://film-script': 'getFilmScript', 'engine://annotations': 'listAnnotations' };

export class BridgeClient {
  constructor(api, o = {}) {
    this.api = api;
    this.o = o;
    this.status = 'off';
    this.es = null;
  }
  setStatus(s, detail = '') {
    this.status = s;
    this.o.onStatus?.(s, detail);
  }
  get url() {
    return `http://127.0.0.1:${this.port}`;
  }
  connect({ port = 5245, token = '' } = {}) {
    this.close();
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(token)) return this.setStatus('error', 'The token the bridge printed (letters and digits).');
    this.port = Math.max(1, Math.min(65535, Number(port) || 5245));
    this.token = token;
    const ES = this.o.EventSource ?? globalThis.EventSource;
    if (!ES) return this.setStatus('error', 'No EventSource in this browser.');
    this.setStatus('connecting', this.url);
    const es = (this.es = new ES(`${this.url}/page/events?token=${encodeURIComponent(token)}`));
    es.onopen = () => this.setStatus('connected', this.url);
    es.onerror = () => {
      if (this.es !== es) return;
      // (closed: refused, a wrong token; else the browser tries again by itself)
      this.setStatus(es.readyState === 2 ? 'error' : 'connecting', es.readyState === 2 ? 'The bridge refused (its token?) or is not running.' : 'Waiting for the bridge (node scripts/mcp-server.mjs, or your MCP client starts it)…');
    };
    es.addEventListener('request', (ev) => this.onRequest(ev.data));
    es.addEventListener('hello', (ev) => {
      try {
        const h = JSON.parse(ev.data);
        this.setStatus('connected', `${this.url} · ${h.client ? `client: ${h.client}` : 'no MCP client yet'}`);
      } catch {
        /* (an old bridge) */
      }
    });
  }
  close() {
    if (this.es) this.es.close();
    this.es = null;
    if (this.status !== 'off') this.setStatus('off');
  }
  async onRequest(data) {
    let q;
    try {
      q = JSON.parse(data);
    } catch {
      return;
    }
    let reply;
    try {
      if (q.kind === 'resource') {
        const tool = PAGE_RESOURCES[q.uri];
        if (!tool) throw new Error(`No resource ${q.uri} in the page.`);
        reply = { id: q.id, result: await this.api.call(tool, {}, { source: 'remote' }) };
      } else reply = { id: q.id, result: await this.api.call(q.name, q.args ?? {}, { source: 'remote' }) };
    } catch (e) {
      reply = { id: q.id, error: String(e?.message ?? e) };
    }
    this.o.onCall?.(q, reply);
    await this.post(reply);
  }
  async post(reply) {
    const f = this.o.fetch ?? globalThis.fetch;
    try {
      await f(`${this.url}/page/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Token': this.token }, body: JSON.stringify(reply) });
    } catch (e) {
      this.setStatus('error', `Could not answer the bridge: ${e?.message ?? e}`);
    }
  }
}
