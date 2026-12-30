#!/usr/bin/env node
/**
 * The leaf cards' pictures from scanned CC0 leaves (AAA-12; render/trees.js leafTex): each family's card (the
 * broadleaves' 'oak', the willow's hanging strands, a pine's sprays; since WP-TREES3 a birch's, a beech's and a
 * maple's own, src/files/rules/treeClose.json leafCards) composed from the leaves of an ambientCG
 * leaf set (CC0, ambientcg.com: the 1K PNG zip, its colour and opacity), as the procedural card was drawn: the
 * oak's clusters of leaves at the twigs' ends over its twigs, the willow's narrow leaves in pairs down its
 * strands, the pine's needle sprays scattered across the card; a birch's small leaves down its drooping twigs (the
 * willow's card shape: the birch is drawn as that family), a beech's in two flat ranks along zigzag twigs, a maple's
 * palmate leaves fanned at the twigs' ends; those behind darker. Grey, not green: the cards
 * are tinted per voxel and season (render/trees.js), so the picture carries the leaf's veins, edges and light,
 * not its colour. Written to assets/textures/leaves/<family>.png (RGBA, the card's size: 512², the willow
 * 512 × 1024) with assets/textures/leaves/manifest.json (each card's source, author, licence: assets/CREDITS.md
 * by node scripts/credits.mjs).
 *
 *   node scripts/fetchLeaves.mjs [family ...]       (sharp, from the repo's node_modules; unzip on the path)
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'assets/textures/leaves');

/**
 * family -> its ambientCG set and its card's size and layout; leaf: a leaf's length px [least, more by up to];
 * turn: rad the set's leaves are turned by to stand stalk down (LeafSet006 lies on its side); seed: its draws
 */
export const CARDS = {
  oak: { src: 'acg:LeafSet016', w: 512, h: 512, layout: 'clusters' },
  willow: { src: 'acg:LeafSet022', w: 512, h: 1024, layout: 'strands' },
  pine: { src: 'acg:LeafSet019', w: 512, h: 512, layout: 'sprays' },
  // (WP-TREES3: each its own leaves) a birch's small toothed leaves, a beech's wavy-edged ones, a maple's palmate ones
  birch: { src: 'acg:LeafSet001', w: 512, h: 1024, layout: 'strands', leaf: [24, 12], strands: 18, seed: 11 },
  beech: { src: 'acg:LeafSet006', w: 512, h: 512, layout: 'ranks', leaf: [40, 16], turn: -Math.PI / 2, seed: 23 },
  maple: { src: 'acg:LeafSet010', w: 512, h: 512, layout: 'clusters', leaf: [50, 20], clusters: 12, seed: 37 },
};

const UA = { 'User-Agent': 'texture-fetch' };
function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** The set's colour and opacity (1K), as raw RGBA. */
async function leafSet(id) {
  const r = await fetch(`https://ambientcg.com/get?file=${id}_1K-PNG.zip`, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${id}`);
  const tmp = resolve(tmpdir(), `acg-leaves-${id}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeFileSync(resolve(tmp, 'a.zip'), Buffer.from(await r.arrayBuffer()));
  execFileSync('unzip', ['-o', '-q', 'a.zip', `${id}_1K-PNG_Color.png`, `${id}_1K-PNG_Opacity.png`], { cwd: tmp });
  const col = await sharp(readFileSync(resolve(tmp, `${id}_1K-PNG_Color.png`))).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const op = await sharp(readFileSync(resolve(tmp, `${id}_1K-PNG_Opacity.png`))).greyscale().raw().toBuffer({ resolveWithObject: true });
  rmSync(tmp, { recursive: true, force: true });
  const { width: W, height: H } = col.info;
  const rgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    // (grey: the luminance, the card is tinted per voxel)
    const y = 0.2126 * col.data[i * 3] + 0.7152 * col.data[i * 3 + 1] + 0.0722 * col.data[i * 3 + 2];
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = y;
    rgba[i * 4 + 3] = op.data[i * op.info.channels];
  }
  return { W, H, rgba };
}

/** The leaves in a set: its opaque parts' boxes (4-connected over a coarse grid), largest first. */
function sprites({ W, H, rgba }) {
  const g = 4, gw = Math.ceil(W / g), gh = Math.ceil(H / g);
  const on = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rgba[(y * W + x) * 4 + 3] > 96) on[Math.floor(y / g) * gw + Math.floor(x / g)] = 1;
  const seen = new Uint8Array(gw * gh);
  const out = [];
  for (let i = 0; i < gw * gh; i++) {
    if (!on[i] || seen[i]) continue;
    const st = [i];
    seen[i] = 1;
    let x0 = gw, y0 = gh, x1 = 0, y1 = 0, n = 0;
    while (st.length) {
      const j = st.pop();
      const x = j % gw, y = (j / gw) | 0;
      n++;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      for (const k of [j - 1, j + 1, j - gw, j + gw]) if (k >= 0 && k < gw * gh && on[k] && !seen[k] && Math.abs((k % gw) - x) <= 1) (seen[k] = 1), st.push(k);
    }
    if (n > 40) out.push({ left: x0 * g, top: y0 * g, width: Math.min(W, (x1 + 1) * g) - x0 * g, height: Math.min(H, (y1 + 1) * g) - y0 * g, n });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** One leaf cut out, scaled to len px along its longer side, turned a radians (its stalk down: a 0), darkened by k. */
async function leaf(set, box, len, a, k) {
  const s = len / Math.max(box.width, box.height);
  let img = sharp(set.rgba, { raw: { width: set.W, height: set.H, channels: 4 } }).extract(box);
  img = sharp(await img.resize(Math.max(2, Math.round(box.width * s)), Math.max(2, Math.round(box.height * s))).raw().toBuffer(), { raw: { width: Math.max(2, Math.round(box.width * s)), height: Math.max(2, Math.round(box.height * s)), channels: 4 } });
  const { data, info } = await img.rotate((a * 180) / Math.PI, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, data[i + c] * k);
  return { input: data, raw: { width: info.width, height: info.height, channels: 4 }, w: info.width, h: info.height };
}

async function card(family, C) {
  const set = await leafSet(C.src.slice(4));
  const L = sprites(set);
  if (!L.length) throw new Error(`${family}: no leaves found in ${C.src}`);
  const r = rnd(C.seed ?? family.length * 31 + 7);
  const { w, h } = C;
  const parts = [];
  const lines = [];
  // (the set's leaves brought to one brightness: the card's mean near the procedural one's, 0.72)
  let sum = 0, cnt = 0;
  for (let i = 0; i < set.W * set.H; i++) if (set.rgba[i * 4 + 3] > 128) (sum += set.rgba[i * 4]), cnt++;
  const gain = (0.72 * 255) / Math.max(1, sum / Math.max(1, cnt));
  const put = async (x, y, len, a, depth) => {
    const box = L[Math.floor(r() * Math.min(L.length, 12))];
    const p = await leaf(set, box, len, a + (C.turn ?? 0), gain * (0.62 + 0.38 * depth));
    const left = Math.round(x - p.w / 2), top = Math.round(y - p.h / 2);
    if (left < -p.w || top < -p.h || left > w || top > h) return;
    // (cut to the card: sharp wants every input inside it)
    const cl = Math.max(0, -left), ct = Math.max(0, -top), cw = Math.min(p.w - cl, w - Math.max(0, left)), ch = Math.min(p.h - ct, h - Math.max(0, top));
    if (cw < 2 || ch < 2) return;
    const buf = await sharp(p.input, { raw: p.raw }).extract({ left: cl, top: ct, width: cw, height: ch }).raw().toBuffer();
    parts.push({ input: buf, raw: { width: cw, height: ch, channels: 4 }, left: Math.max(0, left), top: Math.max(0, top) });
  };
  if (C.layout === 'clusters') {
    // clusters at the twigs' ends, back to front: a twig across, five to eight leaves fanned round its tip
    const N = C.clusters ?? 16;
    for (let t = 0; t < N; t++) {
      const depth = t / (N - 1);
      const cx = w * (0.1 + 0.8 * r()), cy = h * (0.1 + 0.8 * r());
      const ta = r() * Math.PI * 2;
      const tl = 40 + r() * 30;
      lines.push([cx - Math.cos(ta) * tl, cy - Math.sin(ta) * tl, cx, cy, 3.2, 70 + 60 * depth]);
      const n = 6 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const a = ta + Math.PI / 2 + (r() - 0.5) * 2.8;
        const len = (C.leaf?.[0] ?? 40) + r() * (C.leaf?.[1] ?? 22);
        await put(cx + Math.sin(a) * len * 0.42, cy - Math.cos(a) * len * 0.42, len, a, depth);
      }
    }
  } else if (C.layout === 'strands') {
    // hanging strands: each from near the card's top down a length of its own, its leaves in pairs hanging down and out
    const N = C.strands ?? 14;
    for (let s = 0; s < N; s++) {
      const depth = s / (N - 1);
      const x0 = w * (0.06 + 0.88 * r()), y0 = h * 0.02 * r();
      const len = h * (0.55 + 0.42 * r());
      const sway = (r() - 0.5) * 60;
      lines.push([x0, y0, x0 + sway, y0 + len, 1.6, 80 + 50 * depth]);
      for (let t = 0.06; t < 1; t += 0.07 + r() * 0.04) {
        const x = x0 + sway * t * t, y = y0 + len * t;
        for (const side of [-1, 1]) {
          if (r() < t * 0.45) continue;
          const a = Math.PI + side * (0.25 + r() * 0.45);
          const ll = ((C.leaf?.[0] ?? 36) + r() * (C.leaf?.[1] ?? 16)) * (1.05 - 0.4 * t);
          await put(x - Math.sin(a) * ll * 0.45, y + Math.cos(a) * ll * 0.45 * -1, ll, a, depth);
        }
      }
    }
  } else if (C.layout === 'ranks') {
    // a beech's sprays: twigs across the card, zigzagging from leaf to leaf, the leaves alternate in two flat ranks
    for (let t = 0; t < 16; t++) {
      const depth = t / 15;
      let x = w * (0.15 + 0.7 * r()), y = h * (0.15 + 0.7 * r());
      let ang = r() * Math.PI * 2;
      let side = r() < 0.5 ? -1 : 1;
      const segs = 5 + Math.floor(r() * 4);
      for (let k = 0; k < segs; k++) {
        const step = 26 + r() * 14;
        ang += (r() - 0.5) * 0.4 + side * 0.2;
        // (kept on the card: a twig heading off it bends back)
        if (x + Math.cos(ang) * step * 2 < w * 0.05 || x + Math.cos(ang) * step * 2 > w * 0.95 || y + Math.sin(ang) * step * 2 < h * 0.05 || y + Math.sin(ang) * step * 2 > h * 0.95) ang += Math.PI * 0.6;
        const nx = x + Math.cos(ang) * step, ny = y + Math.sin(ang) * step;
        lines.push([x, y, nx, ny, Math.max(1, 2.4 - k * 0.2), 70 + 60 * depth]);
        // (the leaf off the node to its side, its tip forward; a: the card's turn of a stalk-down leaf)
        const ld = ang + side * (0.8 + r() * 0.4);
        const len = ((C.leaf?.[0] ?? 40) + r() * (C.leaf?.[1] ?? 16)) * (1 - (0.25 * k) / segs);
        await put(nx + Math.cos(ld) * len * 0.45, ny + Math.sin(ld) * len * 0.45, len, Math.atan2(Math.cos(ld), -Math.sin(ld)), depth);
        side = -side;
        x = nx;
        y = ny;
      }
    }
  } else {
    // needle sprays scattered across the card, turned every way; those behind darker
    for (let t = 0; t < 16; t++) await put(w * (0.1 + 0.8 * r()), h * (0.1 + 0.8 * r()), 100 + r() * 70, r() * Math.PI * 2, t / 15);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${lines
    .map(([x0, y0, x1, y1, wd, v]) => `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="rgb(${Math.round(v * 1.05)},${Math.round(v * 0.92)},${Math.round(v * 0.78)})" stroke-width="${wd}" stroke-linecap="round"/>`)
    .join('')}</svg>`;
  const png = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from(svg), left: 0, top: 0 }, ...parts])
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, leaves: L.length };
}

const want = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const manPath = resolve(out, 'manifest.json');
const manifest = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : {};
for (const [family, C] of Object.entries(CARDS)) {
  if (want.length && !want.includes(family)) continue;
  if (!/^acg:[\w-]+$/.test(C.src)) throw new Error(`${family}: ${C.src} is not a CC0 source`);
  const { png, leaves } = await card(family, C);
  writeFileSync(resolve(out, `${family}.png`), png);
  const id = C.src.slice(4);
  manifest[family] = { file: `${family}.png`, src: C.src, url: `https://ambientcg.com/view?id=${id}`, author: 'ambientCG (Lennart Demes)', license: 'CC0 1.0', size: [C.w, C.h], layout: C.layout };
  console.log(family, C.src, `${leaves} leaves in the set`, `${(png.length / 1024).toFixed(0)} KB`);
}
writeFileSync(manPath, JSON.stringify(manifest, null, 2) + '\n');
