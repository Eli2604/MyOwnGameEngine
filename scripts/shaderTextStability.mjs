#!/usr/bin/env node
/**
 * Whether the main page's shader programs come out the same text from one load to the next (WP-SHADERCACHE, FEAT-438;
 * docs/engine/rendering/renderer-core.md 'Shaders compiled once'). The browser's GPU shader cache (ANGLE's, Dawn's) is
 * keyed by the exact text: a program whose text differs by one character from last load's is compiled from the start.
 *
 * The main page's typical programs are built without a GPU, as the tests build them (three's own WebGLRenderer on the
 * WebGL 2 stand-in, test/helpers/glStandIn.mjs; a sun shadowed and the sky; the velocity's hook and the stable-text hook
 * as the view installs them), each run in a node process of its own (fresh modules, fresh counters, another Math.random):
 *
 *   A  the families in their order        B  the same again (another process: what a second load gets)
 *   C  the families in the reverse order (another process: a load whose things came in another order)
 *
 * A against B: text that changes from one load to the next (a random draw, a clock, an id, a counter in the text).
 * A against C: text that depends on which material of a program was compiled first (a value in the text that the
 * program's key leaves out). Each program is matched by its key (render/shaderText.js stableKey); a difference is listed
 * with the first line that differs and the lines round it.
 *
 *   node scripts/shaderTextStability.mjs            the report; exit 1 if any text differs
 *   node scripts/shaderTextStability.mjs --raw      without the stable-text hook (shows what it fixes: SHADER_NAME)
 *   node scripts/shaderTextStability.mjs --json     the report as JSON
 *   (--child=<order> --out=<file>: one run, used by the above)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const RAW = args.includes('--raw');

/** The families of the main page's programs: [label, () => object or [objects]] (each built when its turn comes). */
async function families(THREE) {
  const U = { uTime: { value: 0 }, uWindStr: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) }, uPush: { value: [] }, uPushR: { value: [] } };
  const skinned = (mat, g = new THREE.BoxGeometry()) => {
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    const b = new THREE.Bone(), m = new THREE.SkinnedMesh(g, mat);
    m.add(b);
    m.bind(new THREE.Skeleton([b]));
    return m;
  };
  const figureGeo = () => {
    const g = new THREE.BoxGeometry(), n = g.attributes.position.count;
    for (const [k, s] of [['aId', 1], ['aUV', 2], ['aAO', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
    return g;
  };
  const box = (m) => new THREE.Mesh(new THREE.BoxGeometry(), m);
  const out = [];
  // the library's materials (render/pbr.js): several names of one program each (the order they come in decides nothing)
  out.push([
    'pbr',
    async () => {
      const { material, PBR_NAMES } = await import('../src/render/pbr.js');
      const names = PBR_NAMES.slice(0, 8);
      return [...names.map((n) => box(material(n))), ...names.slice(0, 3).map((n) => box(material(n, { space: 'object' })))];
    },
  ]);
  out.push([
    'materials',
    async () => {
      const { mat } = await import('../src/render/materials.js');
      return ['carPaint', 'concrete', 'glass', 'metal', 'wood', 'plaster'].flatMap((k) => {
        try {
          return [box(mat(k, { color: 0x808080 }))];
        } catch {
          return [];
        }
      });
    },
  ]);
  out.push([
    'trees',
    async () => {
      const { barkMaterial } = await import('../src/render/trees.js');
      return [false, true].flatMap((b) => ['oak', 'pine'].map((sp) => new THREE.InstancedMesh(new THREE.BoxGeometry(), barkMaterial(sp, U, b), 2)));
    },
  ]);
  out.push([
    'grass',
    async () => {
      const { createSimulation } = await import('../src/sim/createSimulation.js');
      const { TreeRenderer } = await import('../src/render/trees.js');
      const { GrassFur } = await import('../src/render/grassFur.js');
      const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.25, ground: 'grass' }, weather: { ambient: 15 }, objects: [], noFire: true });
      const TR = new TreeRenderer(new THREE.Group());
      TR.setWorld(sim.world);
      const o = [];
      for (const it of TR.items) for (const k of Object.keys(it)) if (it[k]?.isMesh) o.push(it[k]);
      const sim2 = createSimulation({ world: { size: [20, 6, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: { width: 20, depth: 12, base: 0.5, surface: 'grass', areas: [] }, x: 10, z: 6 }] });
      const GF = new GrassFur(new THREE.Group(), U);
      GF.setWorld(sim2.world);
      return [...o, ...GF.meshes];
    },
  ]);
  out.push([
    'animals',
    async () => {
      const { buildAnimal } = await import('../src/render/animals.js');
      return ['sheep', 'cow'].map((sp) => {
        const F = buildAnimal(sp, undefined, 1, { seed: 0.3 });
        return F?.group ?? F?.root ?? F?.mesh ?? (F?.isObject3D ? F : null);
      });
    },
  ]);
  out.push([
    'figure',
    async () => {
      const { makeOperatorMaterial, makeOperatorKitMaterial, makeOperatorHeadMaterial, makeOperatorLite } = await import('../src/operator/shader.js');
      const base = makeOperatorMaterial();
      const o = [skinned(base, figureGeo()), new THREE.Mesh(figureGeo(), makeOperatorKitMaterial(base)), skinned(makeOperatorHeadMaterial(base), figureGeo())];
      const lite = base.userData?.standIn ?? (base.userData?.U ? makeOperatorLite(base.userData.U) : null);
      if (lite?.isMaterial) o.push(skinned(lite, figureGeo()));
      return o;
    },
  ]);
  out.push([
    'crowds',
    async () => {
      const { CrowdFigures } = await import('../src/render/crowdFigures.js');
      return [new CrowdFigures(4).mesh];
    },
  ]);
  out.push([
    'sea',
    async () => {
      const { Ocean } = await import('../src/render/ocean.js');
      return [new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 2), new Ocean().makeMaterial())];
    },
  ]);
  out.push([
    'three',
    async () => {
      const mg = new THREE.BoxGeometry();
      mg.morphAttributes.position = [mg.attributes.position.clone()];
      const mm = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: 0x123456, name: 'morphed' }));
      mm.updateMorphTargets();
      return [skinned(new THREE.MeshStandardMaterial({ name: 'a' })), mm, new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ name: 'b' }), 3), box(new THREE.MeshStandardMaterial({ name: 'c' })), box(new THREE.MeshStandardMaterial({ name: 'd' }))];
    },
  ]);
  return out;
}

/** One run: the families compiled in an order, each program { key, name, v, f } written to out. */
async function child(order, outFile) {
  const THREE = await import('three');
  const { glStandIn, canvasStandIn } = await import('../test/helpers/glStandIn.mjs');
  const { installStableShaderText, stableKey } = await import('../src/render/shaderText.js');
  const { installVelocity } = await import('../src/render/velocity.js');
  await import('../src/render/lightLoops.js');
  await import('../src/render/caustics.js');
  const { gl } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  // (as the view: the stable text first, under the velocity's hook)
  if (!RAW) installStableShaderText(R);
  installVelocity(R);
  const S = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  const cam = new THREE.PerspectiveCamera();
  let F = await families(THREE);
  if (order === 'reverse') F = F.reverse();
  const failed = [];
  for (const [label, make] of F) {
    try {
      let objs = (await make()).filter(Boolean);
      if (order === 'reverse') objs = objs.reverse();
      const g = new THREE.Group();
      g.add(...objs);
      S.add(g);
      R.compile(S, cam);
      S.remove(g);
    } catch (e) {
      failed.push(`${label}: ${e?.message ?? e}`);
    }
  }
  const seen = new Map();
  const progs = [];
  for (const p of R.info.programs ?? []) {
    const key = stableKey(p.cacheKey);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    progs.push({ key: n > 1 ? `${key}#${n}` : key, name: p.name || '', v: p.vertexShader?.src ?? '', f: p.fragmentShader?.src ?? '' });
  }
  writeFileSync(outFile, JSON.stringify({ order, failed, progs }));
}

function compare(a, b, firstDiff) {
  const B = new Map(b.progs.map((p) => [p.key, p]));
  const diffs = [], only = [];
  for (const p of a.progs) {
    const q = B.get(p.key);
    if (!q) {
      only.push(p.name || p.key.slice(0, 60));
      continue;
    }
    for (const [stage, x, y] of [['vertex', p.v, q.v], ['fragment', p.f, q.f]]) {
      const d = firstDiff(x, y, 3);
      if (d) diffs.push({ name: p.name || q.name, nameB: q.name, stage, ...d });
    }
  }
  return { diffs, only, programs: a.progs.length };
}

async function main() {
  const order = opt('child');
  if (order) return child(order, opt('out'));
  const { firstDiff } = await import('../src/render/shaderText.js');
  const dir = mkdtempSync(join(tmpdir(), 'shaderText-'));
  const me = fileURLToPath(import.meta.url);
  const run = (o, name) => {
    const out = join(dir, `${name}.json`);
    const r = spawnSync(process.execPath, [me, `--child=${o}`, `--out=${out}`, ...(RAW ? ['--raw'] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
    if (r.status !== 0) throw new Error(`run ${name} (${o}) failed: ${r.status}`);
    return JSON.parse(readFileSync(out, 'utf8'));
  };
  try {
    const A = run('forward', 'A'), B = run('forward', 'B'), C = run('reverse', 'C');
    const loads = compare(A, B, firstDiff), order = compare(A, C, firstDiff);
    const report = { raw: RAW, programs: A.progs.length, failed: [...new Set([...A.failed, ...C.failed])], loads, order };
    if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`shader text stability${RAW ? ' (raw: without the stable-text hook)' : ''}: ${A.progs.length} programs`);
      if (report.failed.length) console.log(`  families not built: ${report.failed.join('; ')}`);
      for (const [what, R] of [['from one load to the next (A vs B)', loads], ['by the order things come in (A vs C)', order]]) {
        console.log(`\n${what}: ${R.diffs.length ? `${R.diffs.length} texts differ` : 'all the same'}${R.only.length ? ` (${R.only.length} programs in one run only: ${R.only.slice(0, 8).join(', ')})` : ''}`);
        for (const d of R.diffs) console.log(`  ${d.name}${d.nameB && d.nameB !== d.name ? ` / ${d.nameB}` : ''} ${d.stage}, line ${d.line}:\n    was: ${d.before.join('\n         ')}\n    now: ${d.after.join('\n         ')}`);
      }
    }
    process.exitCode = loads.diffs.length || order.diffs.length ? 1 : 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

await main();
