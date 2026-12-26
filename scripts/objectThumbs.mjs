#!/usr/bin/env node
/**
 * The library objects' pictures baked (FEAT-270): every object of public/library/objects/ without a picture (or whose
 * picture is older than it) loaded in a headless browser's page (tools/objectThumbs.html: the editor's stage, its studio
 * light, the camera framing the whole object: src/editor/objectThumb.js) and its picture written beside its entry:
 * thumb.webp, `thumbFile` and `thumbRev` (the rev it shows) in its entry.json, `thumb` in index.json. The Open dialog
 * (File › Open › Objects) shows it.
 *
 *   node scripts/objectThumbs.mjs                     those lacking a picture, or stale (see needsPicture)
 *   node scripts/objectThumbs.mjs --all               every object again
 *   node scripts/objectThumbs.mjs --only a/b,c/d      only these ids
 *   node scripts/objectThumbs.mjs --list              say which would be baked, bake nothing
 *        [--url http://localhost:5173]  a dev server already running (else one is started on a free port: Vite)
 *        [--browser <path to msedge.exe or chrome>]  [--batch 24]
 *
 * The browser: Edge (or the --browser given) headless, in a fresh profile under %TEMP% (cc-edge-moge-thumbs-*), on a free
 * debugging port; at the end only that browser is closed and its profile removed. Objects that fail to load are skipped
 * and listed. The numbers: src/files/rules/objectThumbs.json.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIB = ['public', 'library', 'objects'];
const libPath = (root, ...p) => path.join(root, ...LIB, ...p);

/** The rules (src/files/rules/objectThumbs.json). */
export function readRules(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/objectThumbs.json'), 'utf8'));
}

/** The command line → { all, only, list, url, browser, batch, help }. */
export function parseArgs(argv) {
  const o = { all: false, only: null, list: false, url: null, browser: null, batch: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--all') o.all = true;
    else if (a === '--list' || a === '--dry') o.list = true;
    else if (a === '--only') o.only = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--batch') {
      o.batch = Number(val());
      if (!(Number.isInteger(o.batch) && o.batch > 0)) throw new Error('--batch: a whole number over 0');
    } else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.all && o.only) throw new Error('--all or --only, not both');
  return o;
}

/**
 * Does an object need its picture (made)? entry: its entry.json; stats: { thumb: mtime ms of its picture file or null,
 * files: [mtime ms of its files] }. → null (its picture is good) or why: 'none', 'missing', 'rev' (its picture shows an
 * older rev), 'files' (no rev noted, and its files are newer than its picture by more than the rules' slack).
 */
export function needsPicture(entry, stats, rules) {
  if (!entry?.thumbFile) return 'none';
  if (stats?.thumb == null) return 'missing';
  if (Number.isFinite(entry.thumbRev)) return entry.thumbRev !== (entry.rev ?? 0) ? 'rev' : null;
  const newest = Math.max(-Infinity, ...(stats.files ?? []).filter(Number.isFinite));
  return newest > stats.thumb + rules.bake.staleSlackSec * 1000 ? 'files' : null;
}

const mtime = (p) => {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return null;
  }
};

/** An object's entry and its files' times, from disk. */
export function objectOnDisk(root, id) {
  const dir = libPath(root, ...id.split('/'));
  let entry = null;
  try {
    entry = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8'));
  } catch {
    entry = null;
  }
  const names = (entry?.files ?? []).map((f) => f.name);
  return { entry, stats: { thumb: entry?.thumbFile ? mtime(path.join(dir, entry.thumbFile)) : null, files: names.map((n) => mtime(path.join(dir, n))) } };
}

/**
 * Which objects to bake: → { todo: [{ id, why }], skipped: [ids with no entry] }. items: the index's; look(id) → { entry, stats }
 * (objectOnDisk's); all: every one; only: these ids (whatever their picture).
 */
export function planBake(items, look, { all = false, only = null, rules }) {
  const todo = [];
  const skipped = [];
  const want = only ? new Set(only) : null;
  for (const it of items) {
    if (want && !want.has(it.id)) continue;
    const { entry, stats } = look(it.id);
    if (!entry) {
      skipped.push(it.id);
      continue;
    }
    const why = all ? 'all' : want ? 'only' : needsPicture(entry, stats, rules);
    if (why) todo.push({ id: it.id, why });
  }
  if (want) for (const id of want) if (!items.some((it) => it.id === id)) skipped.push(id);
  return { todo, skipped };
}

/** A data URL's picture → { ext, data: Buffer }; throws on anything else. */
export function parseDataUrl(url) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.*)$/s.exec(String(url ?? ''));
  if (!m) throw new Error('not a picture data URL');
  return { ext: m[1] === 'jpeg' ? 'jpg' : m[1], data: Buffer.from(m[2], 'base64') };
}

/** JSON written as the file had it: its line endings, one line or indented by one. */
export function jsonLike(was, value) {
  const eol = /\r\n/.test(was ?? '') ? '\r\n' : '\n';
  const compact = was != null && !String(was).trim().includes('\n');
  const text = compact ? JSON.stringify(value) : JSON.stringify(value, null, 1);
  return (eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text) + eol;
}

/**
 * One object's picture written: thumb.<ext> beside its entry (an older picture of another type removed), its entry's
 * thumbFile and thumbRev. → the picture's file name.
 */
export function writePicture(root, id, url) {
  const { ext, data } = parseDataUrl(url);
  const dir = libPath(root, ...id.split('/'));
  const ep = path.join(dir, 'entry.json');
  const was = fs.readFileSync(ep, 'utf8');
  const E = JSON.parse(was);
  const name = `thumb.${ext}`;
  fs.writeFileSync(path.join(dir, name), data);
  if (E.thumbFile && E.thumbFile !== name && /^thumb\.(webp|png|jpg)$/.test(E.thumbFile)) fs.rmSync(path.join(dir, E.thumbFile), { force: true });
  E.thumbFile = name;
  E.thumbRev = E.rev ?? 0;
  fs.writeFileSync(ep, jsonLike(was, E));
  return name;
}

/** The index's items given their pictures (done: Map id → file name). → how many changed. */
export function writeIndexThumbs(root, done) {
  const ip = libPath(root, 'index.json');
  const was = fs.readFileSync(ip, 'utf8');
  const I = JSON.parse(was);
  let n = 0;
  for (const it of I.items ?? [])
    if (done.has(it.id) && it.thumb !== done.get(it.id)) {
      it.thumb = done.get(it.id);
      n++;
    }
  if (n) {
    fs.writeFileSync(ip + '.tmp', jsonLike(was, I));
    fs.renameSync(ip + '.tmp', ip);
  }
  return n;
}

/** The items cut into batches of n. */
export const batches = (L, n) => Array.from({ length: Math.ceil(L.length / n) }, (_, k) => L.slice(k * n, k * n + n));

/* ------------------------------------------------------------------ the browser (not in the tests; scripts/lookBench.mjs uses these too) */

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });
}

/** Edge (or Chrome) on this machine, or the one given. */
export function findBrowser(given = null) {
  const C = given
    ? [given]
    : [
        process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
        process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
        process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
        '/usr/bin/microsoft-edge',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
      ].filter(Boolean);
  const b = C.find((p) => fs.existsSync(p));
  if (!b) throw new Error(`No browser found (${C.join(', ')}): give one with --browser`);
  return b;
}

/** The browser's flags (headless, a profile of its own, software WebGL). */
export const browserArgs = (profile, port) => ['--headless=new', '--inprivate', '--no-first-run', '--disable-sync', '--disable-extensions', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--enable-unsafe-swiftshader', '--use-angle=swiftshader', 'about:blank'];

export async function startBrowser(exe, args = browserArgs) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-edge-moge-thumbs-'));
  const port = await freePort();
  const child = spawn(exe, args(profile, port), { stdio: 'ignore', detached: false });
  const base = `http://127.0.0.1:${port}`;
  for (let k = 0; k < 60; k++) {
    try {
      const r = await fetch(`${base}/json/version`);
      if (r.ok) break;
    } catch {
      /* (not yet) */
    }
    await sleep(500);
  }
  const stop = async () => {
    // (only the browser started here: asked to close over its own debugging connection, then whatever of its
    // processes is left, found by its own profile folder in their command line: Edge's helpers outlive taskkill /T)
    try {
      const v = await (await fetch(`${base}/json/version`)).json();
      await new Promise((ok) => {
        const ws = new WebSocket(v.webSocketDebuggerUrl);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
        ws.onclose = ws.onerror = () => ok();
        setTimeout(ok, 3000);
      });
    } catch {
      /* (gone) */
    }
    await sleep(1500);
    try {
      if (process.platform === 'win32') {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else child.kill('SIGKILL');
    } catch {
      /* (gone) */
    }
    if (process.platform === 'win32') {
      const ps = `Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' OR Name='chrome.exe'\" | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
      try {
        execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore' });
      } catch {
        /* (none left) */
      }
    }
    await sleep(1000);
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch (e) {
      console.warn(`the browser's profile not deleted (${e.code}): ${profile}`);
    }
  };
  return { base, stop, profile };
}

/** A page of the browser over the DevTools protocol: { navigate(url), evaluate(expr, timeoutMs), close() }. */
export async function openTab(base, log) {
  const tab = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r, no) => ((ws.onopen = r), (ws.onerror = no)));
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) (pend.get(m.id)(m), pend.delete(m.id));
    else if (m.method === 'Runtime.exceptionThrown') log('page error', (m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? '').slice(0, 300));
  };
  const send = (method, params = {}, ms = 120e3) =>
    new Promise((r, no) => {
      const i = ++id;
      pend.set(i, r);
      ws.send(JSON.stringify({ id: i, method, params }));
      setTimeout(() => pend.has(i) && (pend.delete(i), no(new Error(`${method}: no answer in ${ms / 1000} s`))), ms);
    });
  await send('Runtime.enable');
  const evaluate = async (expr, ms) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms);
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  return { navigate: (url) => send('Page.navigate', { url }), evaluate, send, close: () => ws.close() };
}

export async function startServer(port) {
  const { createServer } = await import('vite');
  const server = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.js'), server: { host: '127.0.0.1', port, strictPort: true }, logLevel: 'warn', clearScreen: false });
  await server.listen();
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

async function main(argv) {
  const O = parseArgs(argv);
  if (O.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const rules = readRules();
  const I = JSON.parse(fs.readFileSync(libPath(ROOT, 'index.json'), 'utf8'));
  const { todo, skipped } = planBake(I.items ?? [], (id) => objectOnDisk(ROOT, id), { all: O.all, only: O.only, rules });
  console.log(`object pictures: ${todo.length} to bake of ${I.items.length}${skipped.length ? `, ${skipped.length} with no entry (${skipped.join(', ')})` : ''}`);
  if (O.list) {
    for (const t of todo) console.log(`  ${t.why.padEnd(7)} ${t.id}`);
    return;
  }
  if (!todo.length) return;
  const T0 = Date.now();
  const log = (...a) => console.log(`${((Date.now() - T0) / 1000).toFixed(0).padStart(5)}s`, ...a);
  const server = O.url ? null : await startServer(await freePort());
  const url = O.url ?? server.url;
  const B = await startBrowser(findBrowser(O.browser));
  const failed = [];
  let made = 0;
  const stopAll = async () => {
    await B.stop().catch((e) => console.warn('the browser:', e.message));
    await server?.close().catch(() => {});
  };
  process.once('SIGINT', () => stopAll().finally(() => process.exit(130)));
  try {
    const tab = await openTab(B.base, log);
    const page = `${url}/${rules.bake.page}`;
    for (const ids of batches(todo.map((t) => t.id), O.batch ?? rules.bake.batch)) {
      // (the page afresh for each batch: what the last one loaded let go)
      await tab.navigate(page);
      let ok = false;
      for (let k = 0; k < rules.bake.pageTimeoutSec * 2 && !ok; k++) {
        await sleep(500);
        ok = await tab.evaluate('!!window.objectThumbs?.ready', 10e3).catch(() => false);
      }
      if (!ok) throw new Error(`${page}: not ready in ${rules.bake.pageTimeoutSec} s`);
      const L = await tab.evaluate(`window.objectThumbs.bake(${JSON.stringify(ids)})`, (rules.bake.objectTimeoutSec * ids.length + 60) * 1000);
      const done = new Map();
      for (const q of L ?? []) {
        if (q.error) {
          failed.push([q.id, q.error]);
          log('FAIL', q.id, q.error);
          continue;
        }
        try {
          done.set(q.id, writePicture(ROOT, q.id, q.url));
          made++;
        } catch (e) {
          failed.push([q.id, e.message]);
          log('FAIL', q.id, e.message);
        }
      }
      writeIndexThumbs(ROOT, done);
      log(`${made} of ${todo.length} pictures${failed.length ? `, ${failed.length} failed` : ''}`);
    }
    tab.close();
  } finally {
    await stopAll();
  }
  console.log(`object pictures: ${made} written${failed.length ? `; ${failed.length} skipped (they did not load):` : ''}`);
  for (const [id, e] of failed) console.log(`  ${id}: ${e}`);
  if (!made && todo.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .catch((e) => {
      console.error(`object pictures: ${e.message}`);
      process.exitCode = 1;
    })
    // (the dev server's and the browser's sockets let go)
    .finally(() => setTimeout(() => process.exit(), 200));
}
