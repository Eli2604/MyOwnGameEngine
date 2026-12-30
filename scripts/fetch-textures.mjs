#!/usr/bin/env node
/**
 * Fetches the scanned CC0 PBR sets the material library uses (render/pbr.js, render/pbrScans.js)
 * and packs them into assets/textures/<layer>/, with assets/textures/manifest.json listing each
 * set's source, its real size (metres a tile) and its mean albedo.
 *
 *   node scripts/fetch-textures.mjs [layer ...]     (needs jpeg-js: npm i --no-save jpeg-js)
 *
 * Per layer:
 *   albedo.jpg  the colour (sRGB), 1024²
 *   nh.jpg      r, g: the normal (OpenGL: y up), b: the height (stretched to 0..1), 1024²
 *   arm.jpg     r: ambient occlusion, g: roughness, b: metalness, 512²
 * Sources: Poly Haven (polyhaven.com, CC0: its file API) and ambientCG (ambientcg.com, CC0: the
 * zips by asset id). Both public downloads; no account.
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'assets/textures');
let jpeg;
try {
  jpeg = createRequire(import.meta.url)('jpeg-js');
} catch {
  console.error('needs jpeg-js: npm i --no-save jpeg-js (or NODE_PATH to a folder that has it)');
  process.exit(1);
}

/** layer -> source: ph:<id> (Poly Haven) or acg:<id> (ambientCG); tile: metres (else the source's own size) */
export const SETS = {
  rock: { src: 'ph:rock_face_03' },
  stoneRubble: { src: 'ph:stone_wall' },
  stoneAshlar: { src: 'ph:castle_brick_01' },
  bark: { src: 'ph:bark_brown_02' },
  barkPine: { src: 'ph:pine_bark' },
  // each kind's own bark close up (AAA-12: render/barkLook.js, src/files/rules/treeClose.json scans): an oak's fissures, a
  // beech's smooth grey skin, a birch's pale bark, a plane's flakes, a maple's ridges, a spruce's scales (the pine's is barkPine)
  barkOak: { src: 'ph:jolcham_oak_bark_01' },
  barkBeech: { src: 'acg:Bark005', tile: 1 },
  barkBirch: { src: 'acg:Bark009', tile: 1 },
  barkPlane: { src: 'ph:bark_platanus' },
  barkMaple: { src: 'ph:trident_maple_bark' },
  // a spruce's own (WP-TREES3: before, the pine's): thin grey-brown scales (ambientCG's fir bark; the fir and juniper share the look)
  barkSpruce: { src: 'acg:Bark014', tile: 1 },
  leafLitter: { src: 'ph:forest_leaves_04' },
  needleLitter: { src: 'ph:forest_ground_04' },
  soil: { src: 'ph:brown_mud_02' },
  grass: { src: 'ph:leafy_grass' },
  sand: { src: 'ph:coast_sand_01', tile: 3 },
  wetSand: { src: 'ph:damp_beach_sand' },
  timberPlanks: { src: 'ph:old_planks_02' },
  plaster: { src: 'ph:painted_plaster_wall' },
  brick: { src: 'ph:red_brick' },
  concrete: { src: 'ph:concrete_floor_02' },
  asphalt: { src: 'ph:asphalt_02' },
  cobbles: { src: 'ph:cobblestone_floor_01' },
  paving: { src: 'ph:rectangular_paving' },
  iron: { src: 'ph:rusty_metal_04' },
  cloth: { src: 'ph:rough_linen' },
  burlap: { src: 'ph:hessian_230' },
  roofTiles: { src: 'ph:clay_roof_tiles' },
  gravel: { src: 'ph:gravel' },
  rope: { src: 'acg:Rope001', tile: 0.25 },
  // the garments' fabrics (AAA-4, A3: operator/clothFigure.js FABRICS' scan; canvas the burlap's): fine weaves at their real size
  fabricCotton: { src: 'ph:stretch_poplin' },
  fabricDenim: { src: 'ph:denim_fabric_04' },
  fabricWool: { src: 'ph:poly_wool_herringbone' },
  fabricKnit: { src: 'ph:knitted_fleece' },
  fabricNylon: { src: 'ph:bi_stretch' },
  fabricSilk: { src: 'ph:crepe_satin' },
  fabricLeather: { src: 'ph:leather_white' },
  fabricSheer: { src: 'ph:crepe_georgette' },
};

const UA = { 'User-Agent': 'texture-fetch' };
async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}
const dec = (buf) => jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024 });

/** box-downsample an RGBA image to n×n */
function resize(img, n) {
  if (img.width === n && img.height === n) return img;
  const f = img.width / n, g = img.height / n;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      for (let c = 0; c < 4; c++) {
        let s = 0, k = 0;
        for (let j = Math.floor(y * g); j < Math.max(Math.floor(y * g) + 1, Math.floor((y + 1) * g)); j++)
          for (let i = Math.floor(x * f); i < Math.max(Math.floor(x * f) + 1, Math.floor((x + 1) * f)); i++) {
            s += img.data[(j * img.width + i) * 4 + c];
            k++;
          }
        d[(y * n + x) * 4 + c] = Math.round(s / k);
      }
  return { width: n, height: n, data: d };
}
const enc = (img, q) => jpeg.encode({ width: img.width, height: img.height, data: img.data }, q).data;
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

async function maps(src) {
  const [kind, id] = src.split(':');
  if (kind === 'ph') {
    const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
    const info = await (await fetch(`https://api.polyhaven.com/info/${id}`, { headers: UA })).json();
    const u = (k) => files[k]?.['1k']?.jpg?.url;
    const m = {
      diff: dec(await get(u('Diffuse'))),
      nor: dec(await get(u('nor_gl'))),
      disp: u('Displacement') ? dec(await get(u('Displacement'))) : null,
      arm: u('arm') ? dec(await get(u('arm'))) : null,
      rough: !u('arm') && u('Rough') ? dec(await get(u('Rough'))) : null,
    };
    return { m, size: info.dimensions ? Math.max(...info.dimensions) / 1000 : 2, url: `https://polyhaven.com/a/${id}`, author: Object.keys(info.authors ?? {}).join(', ') };
  }
  // ambientCG: the 1K JPG zip
  const zip = await get(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`);
  const tmp = resolve(tmpdir(), `acg-${id}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeFileSync(resolve(tmp, 'a.zip'), zip);
  execFileSync('unzip', ['-o', '-q', 'a.zip'], { cwd: tmp });
  const f = (s) => (existsSync(resolve(tmp, `${id}_1K-JPG_${s}.jpg`)) ? dec(readFileSync(resolve(tmp, `${id}_1K-JPG_${s}.jpg`))) : null);
  const m = { diff: f('Color'), nor: f('NormalGL'), disp: f('Displacement'), ao: f('AmbientOcclusion'), rough: f('Roughness'), metal: f('Metalness') };
  rmSync(tmp, { recursive: true, force: true });
  return { m, size: 2, url: `https://ambientcg.com/view?id=${id}`, author: 'ambientCG (Lennart Demes)' };
}

// the licence check (AAA A0, decision D3: CC0 only): every set from a CC0-only source, Poly Haven (ph:) or ambientCG
// (acg:), before anything is fetched; the manifest notes it and assets/CREDITS.md lists it (node scripts/credits.mjs)
for (const [layer, set] of Object.entries(SETS)) if (!/^(ph|acg):[\w-]+$/.test(set.src)) throw new Error(`${layer}: ${set.src} is not a CC0 source (ph: Poly Haven, acg: ambientCG)`);
const want = process.argv.slice(2);
const manPath = resolve(out, 'manifest.json');
const manifest = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : {};
let total = 0;
for (const [layer, set] of Object.entries(SETS)) {
  if (want.length && !want.includes(layer)) continue;
  const { m, size, url, author } = await maps(set.src);
  const N = 1024;
  const diff = resize(m.diff, N), nor = resize(m.nor, N);
  // the height, stretched between its 1st and 99th percentiles
  const disp = m.disp ? resize(m.disp, N) : null;
  let lo = 0, hi = 255;
  if (disp) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < N * N; i++) hist[disp.data[i * 4]]++;
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += hist[v]) > N * N * 0.01) { lo = v; break; }
    acc = 0;
    for (let v = 255; v >= 0; v--) if ((acc += hist[v]) > N * N * 0.01) { hi = v; break; }
  }
  const nh = { width: N, height: N, data: new Uint8Array(N * N * 4) };
  const mean = [0, 0, 0];
  for (let i = 0; i < N * N; i++) {
    nh.data[i * 4] = nor.data[i * 4];
    nh.data[i * 4 + 1] = nor.data[i * 4 + 1];
    // (no height map: the albedo's brightness stands in for it)
    const h = disp ? (disp.data[i * 4] - lo) / Math.max(1, hi - lo) : (diff.data[i * 4] + diff.data[i * 4 + 1] + diff.data[i * 4 + 2]) / 765;
    nh.data[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, h)) * 255);
    nh.data[i * 4 + 3] = 255;
    for (let c = 0; c < 3; c++) mean[c] += s2l(diff.data[i * 4 + c] / 255);
  }
  const A = 512;
  let arm;
  if (m.arm) arm = resize(m.arm, A);
  else {
    arm = { width: A, height: A, data: new Uint8Array(A * A * 4) };
    const ao = m.ao && resize(m.ao, A), ro = m.rough && resize(m.rough, A), me = m.metal && resize(m.metal, A);
    for (let i = 0; i < A * A; i++) {
      arm.data[i * 4] = ao ? ao.data[i * 4] : 255;
      arm.data[i * 4 + 1] = ro ? ro.data[i * 4] : 200;
      arm.data[i * 4 + 2] = me ? me.data[i * 4] : 0;
      arm.data[i * 4 + 3] = 255;
    }
  }
  const dir = resolve(out, layer);
  mkdirSync(dir, { recursive: true });
  const files = { 'albedo.jpg': enc(diff, 80), 'nh.jpg': enc(nh, 78), 'arm.jpg': enc(arm, 85) };
  let bytes = 0;
  for (const [k, b] of Object.entries(files)) {
    writeFileSync(resolve(dir, k), b);
    bytes += b.length;
  }
  total += bytes;
  manifest[layer] = {
    src: set.src,
    url,
    author,
    license: 'CC0 1.0',
    tile: set.tile ?? Math.round(size * 100) / 100,
    mean: mean.map((v) => Math.round((v / (N * N)) * 1e4) / 1e4),
  };
  console.log(layer, set.src, `${(bytes / 1024).toFixed(0)} KB`, 'tile', manifest[layer].tile, 'mean', manifest[layer].mean.join(' '));
}
writeFileSync(manPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`total ${(total / 1048576).toFixed(1)} MB`);
