/**
 * The local helper server behind the editor's floor plan and world map tools
 * (docs/engine/floorplan-and-map-tools.md): houseFromFloorplan and terrainFromMap.
 *
 * It listens on 127.0.0.1 only (the page may call it from this machine), runs the chosen external
 * tool as one job, and gives back the GLB the editor imports into 📦 Objects. Started by
 *   npm run floorplan   (scripts/floorplan.mjs, kind floorplan, default port 8090)
 *   npm run map         (scripts/mapArea.mjs, kind map, default port 8091)
 *
 * Job API:
 *   GET  /health            what this helper is and which external tools are configured
 *   POST /jobs              { kind, source, … } → { id }
 *   GET  /jobs/{id}         { id, status: queued | running | done | error, stage, progress, error }
 *   GET  /jobs/{id}/result  the GLB bytes (when done)
 *
 * Which external tool (never vendored here; big tools stay external):
 *   floorplan  planto3d      PLANTO3D_URL  (default http://127.0.0.1:8080)  its /api/upload, /api/jobs/{id}/build
 *              auto-flat     AUTOFLAT_URL  (default http://127.0.0.1:5000)  its /upload, /export_3d, /download_3d
 *              floorplan-cad default: `py -m floorplan` (Windows) or `python3 -m floorplan`: `import <in.dxf> -o plan.json`
 *                            (a .json plan is used directly), then `export3d plan.json --glb <out.glb> --force`.
 *                            FLOORPLAN_CAD_CMD overrides with a command: {in} {out} {name};
 *                            FLOORPLAN_CAD_PY sets the Python command; FLOORPLAN_CAD_STRICT=1 omits --force.
 *              planforge     PLANFORGE_CMD = a command: {in} {out} {name}
 *   map        three-map-terrain THREE_MAP_TERRAIN_CMD = a command: {lat} {lon} {radius} {name} {out}
 *              ilu              default: `py -m ilu` (Windows) or `python3 -m ilu`:
 *                            lat, lon, radius → `build --bbox S,W,N,E --out <out.glb>`;
 *                            place → `build --near <place> --radius <radius> --out <out.glb>`.
 *                            ILU_CMD overrides with a command: {lat} {lon} {radius} {bbox} {place} {near} {out}.
 *              meshcity         MESHCITY_CMD (default: meshcity --lat {lat} --lon {lon} --radius {radius} --out {out})
 *              map2threejs      MAP2THREEJS_CMD = a command: {lat} {lon} {radius} {name} {out}
 *              google-earth-3d  GOOGLE_EARTH_3D_CMD (AGPL: external only)
 * {out} is a path ending in .glb the command must write. Defaults for floorplan and map kinds:
 * FLOORPLAN_TOOL and MAP_TOOL (else planto3d and three-map-terrain).
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';

const MAX_BODY = 64 * 1024 * 1024;
const MAX_JOB_MS = 30 * 60 * 1000;
const GLB_MAGIC = Buffer.from('glTF');
const PY = process.platform === 'win32' ? 'py' : 'python3';

/** A lat/lon and a radius (m) as ilu's bbox: south,west,north,east in degrees. */
export function bboxAround(lat, lon, radius) {
  const dLat = radius / 111320;
  const dLon = radius / (111320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((v) => v.toFixed(6)).join(',');
}
const has = (v) => v !== undefined && v !== null && v !== '';

const SOURCES = {
  floorplan: {
    planto3d: { label: 'PlanTo3D', mode: 'http', env: 'PLANTO3D_URL', def: 'http://127.0.0.1:8080' },
    'auto-flat': { label: 'CAD-BLENDER-UNREAL-auto-flat', mode: 'http', env: 'AUTOFLAT_URL', def: 'http://127.0.0.1:5000' },
    'floorplan-cad': { label: 'Floorplan CAD', mode: 'cli', env: 'FLOORPLAN_CAD_CMD', module: 'floorplan' },
    planforge: { label: 'PlanForge', mode: 'cli', env: 'PLANFORGE_CMD' },
  },
  map: {
    'three-map-terrain': { label: 'three-map-terrain', mode: 'cli', env: 'THREE_MAP_TERRAIN_CMD' },
    ilu: { label: 'ilu', mode: 'cli', env: 'ILU_CMD', module: 'ilu' },
    meshcity: { label: 'meshcity', mode: 'cli', env: 'MESHCITY_CMD', def: 'meshcity --lat {lat} --lon {lon} --radius {radius} --out {out}' },
    map2threejs: { label: 'map2threejs', mode: 'cli', env: 'MAP2THREEJS_CMD' },
    'google-earth-3d': { label: 'Google-Earth-3D-to-Blender', mode: 'cli', env: 'GOOGLE_EARTH_3D_CMD' },
  },
};
const KIND_DEFAULT_ENV = { floorplan: 'FLOORPLAN_TOOL', map: 'MAP_TOOL' };
const KIND_DEFAULT = { floorplan: 'planto3d', map: 'ilu' };

const isGlb = (buf) => buf && buf.length >= 4 && buf.subarray(0, 4).equals(GLB_MAGIC);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const trimSlash = (s) => String(s ?? '').replace(/\/+$/, '');

/** A command line split into tokens (single and double quotes); placeholders {name} filled in. */
export function commandArgs(template, vars) {
  const out = [];
  let cur = '';
  let q = null;
  let has = false;
  for (const c of String(template ?? '')) {
    if (q) {
      if (c === q) q = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      q = c;
      has = true;
    } else if (/\s/.test(c)) {
      if (has || cur) out.push(cur);
      cur = '';
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (has || cur) out.push(cur);
  return out.map((a) => a.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)));
}

function runCli(template, vars, { timeoutMs = MAX_JOB_MS, onProgress = () => {}, cwd, envName = null } = {}) {
  const args = commandArgs(template, vars);
  const cmd = args.shift();
  if (!cmd) return Promise.reject(new Error('No command configured for this tool.'));
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, env: process.env, windowsHide: true });
    let err = '';
    const timer = setTimeout(() => {
      p.kill();
      reject(new Error(`The tool did not finish in ${Math.round(timeoutMs / 60000)} min.`));
    }, timeoutMs);
    const read = (d) => {
      const line = String(d).trim().split(/\r?\n/).filter(Boolean).pop();
      if (line) {
        if (typeof onProgress === 'function') onProgress(line.slice(0, 200));
      }
    };
    p.stderr.on('data', (d) => {
      err += d;
      read(d);
    });
    p.stdout.on('data', read);
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`Cannot start "${cmd}": ${e.message}. Install the tool${envName ? `, or set ${envName}` : ', or set its command'} (docs/engine/floorplan-and-map-tools.md).`));
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${cmd} failed (${code}): ${err.trim().slice(-400) || 'no message'}`));
    });
  });
}

async function readFetch(r, what) {
  if (!r.ok) throw new Error(`${what} answered ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return r;
}

/** PlanTo3D's server (docs/engine/floorplan-and-map-tools.md): upload the PDF, build, poll, download the GLB. */
async function planTo3dJob(base, buf, fileName, mime, job) {
  const say = (t) => (job.stage = `PlanTo3D: ${t}`);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime || 'application/pdf' }), fileName || 'plan.pdf');
  say('Uploading the floor plan…');
  const up = await readFetch(await fetch(`${base}/api/upload`, { method: 'POST', body: form }), 'PlanTo3D upload');
  const j = await up.json().catch(() => ({}));
  const id = j.jobId ?? j.job_id ?? j.id ?? j.job;
  if (!id) throw new Error('PlanTo3D gave no job id.');
  await readFetch(await fetch(`${base}/api/jobs/${encodeURIComponent(id)}/build`, { method: 'POST' }), 'PlanTo3D build');
  const t0 = Date.now();
  for (;;) {
    await sleep(2000);
    if (Date.now() - t0 > MAX_JOB_MS) throw new Error('PlanTo3D took more than 30 minutes.');
    const s = await (await readFetch(await fetch(`${base}/api/jobs/${encodeURIComponent(id)}`), 'PlanTo3D job')).json().catch(() => ({}));
    const st = String(s.status ?? s.state ?? s.stage ?? '').toLowerCase();
    if (st === 'error' || st === 'failed') throw new Error(`PlanTo3D failed: ${s.error ?? s.message ?? 'no reason given'}`);
    if (s.progress != null || s.stage) job.stage = `PlanTo3D: ${s.stage ?? s.status ?? 'working'}${s.progress != null ? ` ${Math.round((+s.progress || 0) * 100)} %` : ''}`;
    if (s.done === true || ['done', 'completed', 'complete', 'success', 'finished', 'ready'].includes(st)) break;
  }
  for (const p of [`/api/jobs/${encodeURIComponent(id)}/glb`, `/api/jobs/${encodeURIComponent(id)}/download`, `/api/jobs/${encodeURIComponent(id)}/result`, `/api/jobs/${encodeURIComponent(id)}/model`, `/download/${encodeURIComponent(id)}.glb`, `/web/result/${encodeURIComponent(id)}.glb`]) {
    const r = await fetch(`${base}${p}`).catch(() => null);
    if (r?.ok) {
      const b = Buffer.from(await r.arrayBuffer());
      if (isGlb(b)) return b;
    }
  }
  throw new Error('PlanTo3D finished but no GLB was found (tried /api/jobs/{id}/glb, /download, /result).');
}

/** CAD-BLENDER-UNREAL-auto-flat's Flask studio: /upload, /export_3d, /download_3d/{job}/{file}. */
async function autoFlatJob(base, buf, fileName, mime, job) {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime || 'application/octet-stream' }), fileName || 'plan.dxf');
  job.stage = 'Uploading the plan to CAD-BLENDER-UNREAL-auto-flat…';
  const up = await readFetch(await fetch(`${base}/upload`, { method: 'POST', body: form }), 'auto-flat upload');
  const j = await up.json().catch(() => ({}));
  const id = j.job ?? j.job_id ?? j.jobId ?? j.id;
  if (!id) throw new Error('auto-flat gave no job id.');
  job.stage = 'Exporting the 3D model (headless Blender)…';
  const ex = await readFetch(await fetch(`${base}/export_3d`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job: id }) }), 'auto-flat export_3d');
  const e = await ex.json().catch(() => ({}));
  const files = [e.file, e.glb, ...(Array.isArray(e.files) ? e.files : [])].filter((f) => typeof f === 'string' && /\.glb$/i.test(f));
  for (const f of [...new Set([...files, 'house.glb', 'model.glb', 'apartment.glb', 'export.glb', 'result.glb', '3d.glb'])]) {
    const r = await fetch(`${base}/download_3d/${encodeURIComponent(id)}/${encodeURIComponent(f)}`).catch(() => null);
    if (r?.ok) {
      const b = Buffer.from(await r.arrayBuffer());
      if (isGlb(b)) return b;
    }
  }
  throw new Error('auto-flat finished but no GLB was found (tried /download_3d/{job}/{file}.glb).');
}

async function runJob(kind, body, job, env, say) {
  const table = SOURCES[kind];
  const source = body.source ?? env[KIND_DEFAULT_ENV[kind]] ?? KIND_DEFAULT[kind];
  const S = table?.[source];
  if (!S) throw new Error(`No ${kind} tool "${source}" (they are ${Object.keys(table ?? {}).join(', ')}).`);
  const dir = mkdtempSync(join(tmpdir(), 'world-helper-'));
  try {
    job.stage = `${S.label}: starting…`;
    let out;
    if (S.mode === 'http') {
      const buf = Buffer.from(String(body.data ?? ''), 'base64');
      if (!buf.length) throw new Error('The floor plan file is empty.');
      const base = trimSlash(env[S.env] || S.def);
      if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(base)) throw new Error(`${S.env} must be a loopback URL (http://127.0.0.1:…), not ${base}.`);
      job.stage = `${S.label}: uploading…`;
      out = source === 'auto-flat' ? await autoFlatJob(base, buf, body.fileName, body.mime, job) : await planTo3dJob(base, buf, body.fileName, body.mime, job);
    } else {
      const outPath = join(dir, 'out.glb');
      const radius = body.radius ?? 300;
      const vars = { name: String(body.name ?? 'model').replace(/[^\w.-]+/g, '_'), lat: body.lat, lon: body.lon, radius, place: body.place ?? '', out: outPath };
      if (has(body.lat) && has(body.lon)) vars.bbox = bboxAround(+body.lat, +body.lon, +radius);
      if (has(body.place)) vars.near = String(body.place);
      let template = env[S.env] || S.def;
      if (!template && source === 'ilu') {
        const py = env.ILU_PYTHON || PY;
        template = body.place && !(has(body.lat) && has(body.lon)) ? `${py} -m ilu build --near "{place}" --radius {radius} --out "{out}"` : `${py} -m ilu build --bbox {bbox} --out "{out}"`;
      }
      if (!template && source === 'floorplan-cad') {
        const py = env.FLOORPLAN_CAD_PY || PY;
        const buf = Buffer.from(String(body.data ?? ''), 'base64');
        if (!buf.length) throw new Error('The floor plan file is empty.');
        const ext = /\.(json|dxf|pdf|dwg|png|jpe?g|svg)$/i.exec(String(body.fileName ?? ''))?.[0]?.toLowerCase() ?? '.plan';
        const inPath = join(dir, `in${ext}`);
        writeFileSync(inPath, buf);
        let planPath = inPath;
        if (ext !== '.json') {
          job.stage = 'Floorplan CAD: reading the drawing…';
          planPath = join(dir, 'plan.json');
          vars.in = inPath;
          vars.out = planPath;
          await runCli(`${py} -m floorplan import "{in}" -o "{out}"`, vars, { onProgress: (t) => (job.stage = `Floorplan CAD: ${t}`), cwd: dir, envName: 'FLOORPLAN_CAD_CMD' });
          if (!existsSync(planPath)) throw new Error('Floorplan CAD import wrote no plan JSON (the drawing may have no rooms it can read).');
        }
        job.stage = 'Floorplan CAD: exporting 3D…';
        const force = env.FLOORPLAN_CAD_STRICT === '1' ? '' : ' --force';
        const ev = { ...vars, in: planPath, out: outPath };
        await runCli(`${py} -m floorplan export3d "{in}" --glb "{out}"${force}`, ev, { onProgress: (t) => (job.stage = `Floorplan CAD: ${t}`), cwd: dir, envName: 'FLOORPLAN_CAD_CMD' });
        template = null;
      }
      if (template) {
        if (!template) throw new Error(`${S.label} is not configured: set ${S.env} to a command (docs/engine/floorplan-and-map-tools.md).`);
        if (source === 'ilu' && has(body.lat) && has(body.lon) && !vars.bbox) vars.bbox = bboxAround(+body.lat, +body.lon, +radius);
        if (kind === 'floorplan' && vars.in === undefined) {
          const buf = Buffer.from(String(body.data ?? ''), 'base64');
          if (!buf.length) throw new Error('The floor plan file is empty.');
          const ext = /\.(json|dxf|pdf|dwg|png|jpe?g|svg)$/i.exec(String(body.fileName ?? ''))?.[0]?.toLowerCase() ?? '.plan';
          vars.in = join(dir, `in${ext}`);
          writeFileSync(vars.in, buf);
        }
        job.stage = `${S.label}: running…`;
        await runCli(template, vars, { onProgress: (t) => (job.stage = `${S.label}: ${t}`), cwd: dir, envName: S.env });
      }
      if (!existsSync(outPath)) {
        const alt = existsSync(join(dir, 'out.glb.glb')) ? join(dir, 'out.glb.glb') : null;
        if (alt) out = readFileSync(alt);
        else throw new Error(`${S.label} ended without writing the GLB ({out}: ${outPath}). Check the ${S.env} command: {out} is the path ending in .glb it must write.`);
      } else out = readFileSync(outPath);
    }
    if (!isGlb(out)) throw new Error('The tool did not produce a GLB file (no glTF header).');
    return out;
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
}

/**
 * Start the helper on 127.0.0.1:port. → Promise<{ server, port, url, close }>.
 * o: { kind, port (0: any free), env (default process.env), log }.
 */
export function startWorldHelper({ kind = 'floorplan', port = 0, env = process.env, log = (s) => process.stderr.write(`[${kind}] ${s}\n`) } = {}) {
  if (!SOURCES[kind]) return Promise.reject(new Error(`Unknown helper kind "${kind}" (floorplan or map).`));
  const jobs = new Map();
  const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
  const LOCAL_ORIGIN = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
  const send = (res, code, body, headers = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const health = () => ({
    ok: true,
    kind,
    default: env[KIND_DEFAULT_ENV[kind]] || KIND_DEFAULT[kind],
    tools: Object.entries(SOURCES[kind]).map(([key, S]) => ({
      key,
      label: S.label,
      mode: S.mode === 'http' ? 'http' : 'cli',
      env: S.env,
      configured: S.mode === 'http' ? true : !!(env[S.env] || S.def || S.module),
      command: S.mode === 'cli' ? env[S.env] || S.def || null : null,
      url: S.mode === 'http' ? trimSlash(env[S.env] || S.def) : null,
    })),
  });
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (!LOCAL.test(req.headers.host ?? '')) return send(res, 403, { error: 'host' });
    if (origin && !LOCAL_ORIGIN.test(origin)) return send(res, 403, { error: 'origin' });
    const cors = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, health(), cors);
    if (req.method === 'POST' && url.pathname === '/jobs') {
      let size = 0;
      const parts = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) req.destroy();
        else parts.push(c);
      });
      req.on('end', () => {
        let body;
        try {
          body = JSON.parse(Buffer.concat(parts).toString('utf8'));
        } catch {
          return send(res, 400, { error: 'json' }, cors);
        }
        if (!body || typeof body !== 'object') return send(res, 400, { error: 'no job' }, cors);
        const bKind = body.kind && SOURCES[body.kind] ? body.kind : kind;
        const id = crypto.randomBytes(8).toString('hex');
        const job = { id, status: 'queued', stage: 'Queued', progress: 0, glb: null, error: null, since: Date.now() };
        jobs.set(id, job);
        send(res, 200, { id }, cors);
        runJob(bKind, body, job, env, log)
          .then((glb) => {
            job.glb = glb;
            job.progress = 1;
            job.stage = 'Done';
            job.status = 'done';
          })
          .catch((e) => {
            job.error = String(e?.message ?? e);
            job.stage = 'Failed';
            job.status = 'error';
          });
      });
      return;
    }
    const m = /^\/jobs\/([a-f0-9]+)(\/result)?$/.exec(url.pathname);
    if (req.method === 'GET' && m) {
      const job = jobs.get(m[1]);
      if (!job) return send(res, 404, { error: 'no such job' }, cors);
      if (m[2]) {
        if (job.status !== 'done' || !job.glb) return send(res, 409, { error: `not ready (${job.status})`, stage: job.stage, detail: job.error }, cors);
        res.writeHead(200, { ...cors, 'Content-Type': 'model/gltf-binary', 'Content-Length': job.glb.length });
        return res.end(job.glb);
      }
      return send(res, 200, { id: job.id, status: job.status, stage: job.stage, progress: job.progress, error: job.error, seconds: Math.round((Date.now() - job.since) / 1000) }, cors);
    }
    send(res, 404, { error: 'not here' }, cors);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const p = server.address().port;
      const h = health();
      log(`helper for ${kind} tools on http://127.0.0.1:${p} (POST /jobs, GET /health); default tool ${h.default}`);
      for (const t of h.tools) log(`  ${t.key}: ${t.configured ? (t.mode === 'http' ? t.url : 'command set') : `not configured (${t.env})`}`);
      resolve({
        server,
        port: p,
        url: `http://127.0.0.1:${p}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
