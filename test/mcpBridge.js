// The MCP bridge (scripts/mcp-server.mjs) run as an MCP client runs it, and a fake editor page
// connected to it: shared by test/assistant.test.js and test/assistantMcpLoad.test.js (WP-MCPFLAKE).
//
// Everything opened here is closed and awaited before a test ends: the page's event stream, every
// reply it posted (in flight or done), the HTTP sockets (an agent of its own, no keep-alive pool),
// and the bridge process (its stdin ended: it closes its server and exits; killed only if it hangs).
// Before this, the tests killed the bridge at once while a reply's answer could still be unread
// (Windows drops unread bytes on a reset): "read ECONNRESET" after the test ended, an
// unhandledRejection from the reply's promise nobody awaited.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
const PAGE_ORIGIN = 'http://localhost:5244';

/**
 * The bridge over stdio: rpc() resolves with the answer of that id, notify() sends a notification,
 * seen lists the notifications the bridge sent ({ method, after: requests then unanswered }).
 * close() ends its stdin and awaits its exit (a kill after `ms` if it does not go by itself).
 */
export function startBridge(token, extra = []) {
  const p = spawn(process.execPath, [SCRIPT, '--port', '0', '--token', token, ...extra], { stdio: ['pipe', 'pipe', 'pipe'] });
  const exited = new Promise((res) => p.once('exit', (code, signal) => res({ code, signal })));
  p.stdin.on('error', () => {}); // (written after it went: nothing to tell)
  let buf = '';
  const waiting = new Map();
  const seen = [];
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.method) seen.push({ method: m.method, after: waiting.size });
      else waiting.get(m.id)?.(m);
    }
  });
  let err = '';
  const port = new Promise((res, rej) => {
    p.stderr.on('data', (d) => {
      err += d;
      const m = /listening on 127\.0\.0\.1:(\d+)/.exec(err);
      if (m) res(+m[1]);
    });
    exited.then(({ code }) => rej(new Error(`the bridge exited (${code}) before listening: ${err}`)));
  });
  port.catch(() => {});
  let id = 0;
  const rpc = (method, params) =>
    new Promise((res) => {
      const k = ++id;
      waiting.set(k, (m) => (waiting.delete(k), res(m)));
      p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    });
  const notify = (method, params) => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}) })}\n`);
  let closing = null;
  const close = (ms = 5000) =>
    (closing ??= (async () => {
      if (p.exitCode !== null || p.signalCode !== null) return exited;
      p.stdin.end();
      let timer;
      const late = new Promise((res) => (timer = setTimeout(res, ms, 'late')));
      if ((await Promise.race([exited, late])) === 'late') {
        p.kill();
        await exited;
      }
      clearTimeout(timer);
      return exited;
    })());
  return { p, port, rpc, notify, seen, close, exited };
}

/** HTTP sockets of the test's own: no keep-alive pool left behind (destroy() at the end). */
export function testAgent() {
  return new http.Agent({ keepAlive: false });
}

/** One HTTP request to the bridge: { status, body, headers }, or the error it met (rejected). */
export function request(port, path, { method = 'GET', headers = {}, body, agent } = {}) {
  return new Promise((res, rej) => {
    const q = http.request({ host: '127.0.0.1', port, path, method, headers, agent }, (r) => {
      let t = '';
      r.setEncoding('utf8');
      r.on('data', (d) => (t += d));
      r.on('end', () => res({ status: r.statusCode, body: t, headers: r.headers }));
      r.on('error', rej);
    });
    q.on('error', rej);
    q.end(body);
  });
}

/**
 * A fake editor page: the event stream read, each request answered by answer(q) (a value or a
 * promise) posted to /page/reply. Resolves when the bridge said hello, with close(): every reply
 * posted is awaited (settled), then the event stream is ended and its socket's close awaited.
 */
export function fakePage(port, token, answer) {
  const agent = testAgent();
  return pageStream(port, token, (data) => {
    const rq = JSON.parse(data);
    return Promise.resolve(answer(rq)).then((result) => request(port, '/page/reply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Token': token, Origin: PAGE_ORIGIN }, body: JSON.stringify({ id: rq.id, result }), agent }));
  }, agent);
}

/**
 * The page's event stream with each request handed to onRequest(data) (the event's raw data): what
 * it returns (a promise: the reply posted) is awaited by close(), as fakePage's replies are. A page
 * that answers through its own BridgeClient (test/annotations.test.js) passes client.onRequest here.
 */
export function pageStream(port, token, onRequest, agent = testAgent()) {
  const replies = new Set();
  return new Promise((resolve, reject) => {
    const q = http.get({ host: '127.0.0.1', port, path: `/page/events?token=${token}`, headers: { Origin: PAGE_ORIGIN }, agent }, (r) => {
      let buf = '';
      r.setEncoding('utf8');
      r.on('error', () => {}); // (the stream cut by close(), or by the bridge going: the test's own asserts tell)
      r.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /event: (\w+)/.exec(block)?.[1];
          const data = /data: (.*)/.exec(block)?.[1];
          if (ev === 'hello') resolve({ req: q, close, replies });
          if (ev === 'request') replies.add(Promise.resolve().then(() => onRequest(data)).catch((e) => ({ error: e })));
        }
      });
    });
    const gone = new Promise((res) => q.once('close', res));
    q.on('error', (e) => reject(e)); // (before hello: the test fails; after: settled already, nothing more)
    let closing = null;
    function close() {
      return (closing ??= (async () => {
        await Promise.all(replies);
        q.destroy();
        await gone;
        agent.destroy();
      })());
    }
  });
}
