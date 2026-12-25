#!/usr/bin/env node
/**
 * RayEngine's path-traced reference of a look-bench shot (FEAT-331, steps 3 and 4;
 * docs/engine/rendering/rayengine-reference.md). RayEngine (https://github.com/juggrnaute/rayengine, Apache-2.0) stays
 * on the user's machine: its binary is named by the environment variable RAYENGINE (never committed); nothing of it is
 * in the repo. Without RAYENGINE this says so and stops (exit 0).
 *
 *   node scripts/rayRef.mjs --shot pasture [--tier high] [--run <bench folder>]
 *     1. the shot's scene exported if bench/<run>/ref/<shot>-<tier>.gltf is not there (scripts/rayRefExport.mjs);
 *     2. rendered by $RAYENGINE in its reference mode at the shot's camera, fov and size (the arguments:
 *        src/files/rules/rayRef.json rayengine.args) to bench/<run>/ref/<shot>-<tier>.pfm (linear);
 *     3. that tone-mapped to <shot>-<tier>.png (the rules' toneMap, times the shot's own exposure), and set beside the
 *        run's own picture <shot>-<tier>.png: the mean luminance and the shade-to-sun ratio per grid cell and region,
 *        their ratios to the reference (<shot>-<tier>.stats.json), the difference picture (<shot>-<tier>-diff.png);
 *        the run's run.json lists it under `references` (the comparison page's third column: tools/lookBench.html).
 *   Options: --only a,b (several shots)  --frames N (else the rules')  --export (export again)  --stats-only (step 3
 *   alone, from the .pfm there; needs no RAYENGINE)  --url  --browser  --gpu  --out bench  --dry (the commands only)
 *   node scripts/rayRef.mjs --help
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BENCH } from '../src/render/lookBench.js';
import { RAYREF, rayArgs, refFiles, toneMap, lumOf, resampleLum, gridStats, compareStats, diffImage } from '../src/render/rayRef.js';
import { parseArgs as parseExportArgs, planExport, exportShots, ROOT } from './rayRefExport.mjs';
import { readPng, writePng, readPfm } from './rayRefImage.mjs';

const EXTRA = {
  '--frames': { key: 'frames', value: null, parse: (v) => {
    const n = Number(v);
    if (!(Number.isInteger(n) && n > 0)) throw new Error('--frames: a whole number over 0');
    return n;
  } },
  '--export': { key: 'export', value: false, flag: true },
  '--stats-only': { key: 'statsOnly', value: false, flag: true },
};

export const parseArgs = (argv) => parseExportArgs(argv, EXTRA);

/** The message without RAYENGINE (exit 0: nothing is wrong, the tool is optional). */
export const NO_BINARY = `rayRef: ${RAYREF.rayengine.env} is not set, so no reference is rendered. RayEngine is optional and stays outside the repo: set ${RAYREF.rayengine.env} to the path of its executable (see docs/engine/rendering/rayengine-reference.md, "Does it run here?").`;

const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 1).replace(/\n/g, '\r\n') + '\r\n');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** The binary's command for one exported shot: { exe, args } (the shot's camera, fov and size from its notes). */
export function commandFor(t, meta, o, exe = process.env[RAYREF.rayengine.env] ?? `<${RAYREF.rayengine.env}>`) {
  const [width, height] = meta.size ?? BENCH.size;
  const args = rayArgs({ scene: t.gltf, camera: meta.camera, fov: meta.camera.fov, width, height, frames: o.frames ?? RAYREF.rayengine.frames, output: path.join(t.dir, refFiles(t.shot, t.tier).pfm) });
  return { exe, args };
}

/**
 * Step 3 for one shot (the .pfm there): the reference's PNG, its stats beside the run's picture (when it is there), the
 * difference picture, run.json's `references`. → the stats entry written.
 */
export function compareShot(t, meta, { runDir, rules = RAYREF, regions = null } = {}) {
  const F = refFiles(t.shot, t.tier);
  const pfm = readPfm(fs.readFileSync(path.join(t.dir, F.pfm)));
  const exposure = rules.toneMap.exposure * (meta?.sky?.exposure ?? 1);
  const png = toneMap(pfm.data, pfm.width, pfm.height, { exposure }, rules);
  fs.writeFileSync(path.join(t.dir, F.png), writePng(pfm.width, pfm.height, png));
  const R = regions ?? rules.stats.regions[t.shot] ?? null;
  const entry = { shot: t.shot, tier: t.tier, png: `ref/${F.png}`, size: [pfm.width, pfm.height], toneMap: { curve: rules.toneMap.curve, exposure }, version: rules.rayengine.version, missing: meta?.missing ?? [] };
  const oursFile = path.join(runDir, `${t.shot}-${t.tier}.png`);
  if (fs.existsSync(oursFile)) {
    const P = readPng(fs.readFileSync(oursFile));
    const ours = lumOf(P.data, P.width, P.height, { channels: P.channels }, rules);
    const ref = resampleLum(lumOf(png, pfm.width, pfm.height, { channels: 4 }, rules), pfm.width, pfm.height, P.width, P.height);
    const so = gridStats(ours, P.width, P.height, { regions: R }, rules), sr = gridStats(ref, P.width, P.height, { regions: R }, rules);
    const stats = { shot: t.shot, tier: t.tier, ours: so, reference: sr, ratio: compareStats(so, sr, rules) };
    write(path.join(t.dir, F.stats), stats);
    fs.writeFileSync(path.join(t.dir, F.diff), writePng(P.width, P.height, diffImage(ours, ref, P.width, P.height, rules.diff)));
    Object.assign(entry, { stats: `ref/${F.stats}`, diff: `ref/${F.diff}`, all: stats.ratio.all, matched: stats.ratio.matched, cells: stats.ratio.cells.length });
  } else entry.note = `no ${t.shot}-${t.tier}.png in the run to compare`;
  // run.json: the reference listed (the same shot and tier again: replaced)
  const rp = path.join(runDir, 'run.json');
  const run = fs.existsSync(rp) ? readJson(rp) : { dir: path.basename(runDir), label: path.basename(runDir), pictures: [] };
  run.references = [...(run.references ?? []).filter((r) => !(r.shot === t.shot && r.tier === t.tier)), entry];
  write(rp, run);
  return entry;
}

const run = (exe, args, timeoutSec) => new Promise((res) => {
  const t0 = Date.now();
  execFile(exe, args, { timeout: timeoutSec * 1000, maxBuffer: 64 << 20, windowsHide: true }, (err, stdout, stderr) =>
    res({ ok: !err, error: err ? `${err.message}${stderr ? `\n${String(stderr).slice(-2000)}` : ''}` : null, sec: Math.round((Date.now() - t0) / 1000), stdout: String(stdout).slice(-2000) }));
});

/** The whole command: → exit code. env: the environment (RAYENGINE read from it). */
export async function main(argv, { env = process.env, log = console.log } = {}) {
  const exe = env[RAYREF.rayengine.env];
  // (no binary: said and stopped before anything else, whatever the other arguments; --help, --dry and --stats-only
  // need none)
  if (!exe && !argv.some((a) => ['--help', '-h', '--dry', '--stats-only'].includes(a))) {
    log(NO_BINARY);
    return 0;
  }
  const O = parseArgs(argv);
  if (O.help) {
    log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    return 0;
  }
  if (exe && !O.dry && !O.statsOnly && !fs.existsSync(exe)) throw new Error(`${RAYREF.rayengine.env}=${exe}: no such file`);
  const todo = planExport(O);
  const runDir = path.dirname(todo[0].dir);
  if (O.dry) {
    for (const t of todo) {
      const meta = fs.existsSync(t.meta) ? readJson(t.meta) : null;
      log(`${t.shot} ${t.tier}: ${fs.existsSync(t.gltf) && !O.export ? 'exported' : `export ${t.url}`}`);
      if (meta) {
        const c = commandFor(t, meta, O, exe ?? `<${RAYREF.rayengine.env}>`);
        log(`  ${c.exe} ${c.args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
      } else log('  (the command once exported: the camera and size from its notes)');
    }
    return 0;
  }
  if (!O.statsOnly) {
    const need = todo.filter((t) => O.export || !fs.existsSync(t.gltf) || !fs.existsSync(t.meta));
    if (need.length) await exportShots(O, need, log);
  }
  let ok = 0;
  for (const t of todo) {
    if (!fs.existsSync(t.meta)) {
      log(`${t.shot}: not exported (${path.relative(ROOT, t.meta)})`);
      continue;
    }
    const meta = readJson(t.meta);
    if (!O.statsOnly) {
      const c = commandFor(t, meta, O, exe);
      log(`${t.shot} ${t.tier}: ${c.exe} ${c.args.join(' ')}`);
      const r = await run(c.exe, c.args, RAYREF.rayengine.timeoutSec);
      if (!r.ok || !fs.existsSync(path.join(t.dir, refFiles(t.shot, t.tier).pfm))) {
        log(`  FAIL (${r.sec} s): ${r.error ?? 'no .pfm written'}`);
        continue;
      }
      log(`  rendered in ${r.sec} s`);
    } else if (!fs.existsSync(path.join(t.dir, refFiles(t.shot, t.tier).pfm))) {
      log(`${t.shot}: no ${refFiles(t.shot, t.tier).pfm} to compare`);
      continue;
    }
    const e = compareShot(t, meta, { runDir });
    log(`  ${e.png}${e.all ? `: luminance ${e.all.lum} (where it falls ${e.all.rel}), shadow ${e.all.shadow}; ${e.matched}/${e.cells} cells matched` : ` (${e.note})`}`);
    ok++;
  }
  return ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .then((code) => (process.exitCode = code))
    .catch((e) => {
      console.error(`rayRef: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
