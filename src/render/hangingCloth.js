import * as THREE from 'three';
import { cellSides, boxOf } from '../sim/lines.js';
import { mat, matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { velPrevPositions } from './velocity.js';

/**
 * Hanging cloth drawn (PLAN3 EX; the nets of the one line simulation: sim/lines.js makeCloth;
 * render/ropes.js hands each cloth here): its sheet as it hangs now, by its look and by distance.
 *
 *  - The sheet: the grid's whole cells, and the cells a cut or a tear went through as what is left
 *    of them (sim/lines.js cellSides): a slit's two halves each still hanging from its side, their
 *    free edges where the cloth either side carries them (so a slit has no width until it is pulled
 *    open), a corner, a flap; burnt cells gone. A cut's edge runs clean, a tear's ragged (each free
 *    edge point set back by chance), and close up (the tier's `fray` m) loose threads hang from it.
 *  - Its look (net.look, from its model: library/models/curtain.json, tent.json …: the cloth works): plain weave in its colour, stripes
 *    or bands, a banner's device, a flag's design (drawn once into a texture, the weave's threads
 *    and their relief over it), canvas, a tarpaulin's sheen, a strip curtain's clear PVC, a bead
 *    curtain's beads (an instanced bead a point). By material: silk and nylon smoother, wet darker.
 *    A ship's sail ('sail': vehicles/ship/sails.js nets, render/frigateSail.js; PLAN3 FG): its cloths sewn
 *    side by side (a seam every ~0.6 m), the tabling round its edges, its reef bands with their
 *    points, the linings at its corners, a patch or two, weathered towards the foot.
 *  - A round's holes (net.holes, in the cloth's own grid): small dark frayed marks that move with it.
 *  - A tear's running ends part way across their cells (sim/lines.js tearFront, tearProgress; FEAT-100): a
 *    dark slit on from the opening as far as the front has run across the next cell, simulated cloth only.
 *  - By distance (net.lod, sim/lines.js stepLines by the tier's hangCloth): simulated, its points
 *    as they are each frame, its normals every `normals`-th frame; swaying: not simulated, moved a
 *    little along its normals by the wind's strength, more the farther from where it is held, every
 *    other frame; still: untouched until it changes. A cloth at rest is not uploaded again.
 *  - Its hardware: the rings it hangs by, the stakes it is pegged with (instanced, render/ropes.js
 *    draws the pegs of the wash).
 * Bounds: each sheet's bounding sphere is its net's box (kept as it moves).
 */
const TEX = new Map();
const hasDoc = () => typeof document !== 'undefined';
function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function finish(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** The threads over a design: warp and weft, a little light and dark. */
function threads(ctx, w, h, step = 2, k = 1) {
  for (let x = 0; x < w; x += step) {
    ctx.fillStyle = `rgba(255,255,255,${k * (0.05 + (0.07 * ((x * 37) % 7)) / 7)})`;
    ctx.fillRect(x, 0, 1, h);
  }
  for (let y = 0; y < h; y += step) {
    ctx.fillStyle = `rgba(0,0,0,${k * (0.06 + (0.06 * ((y * 53) % 5)) / 5)})`;
    ctx.fillRect(0, y, w, 1);
  }
}
/** A plain weave (tinted by the material's colour). */
function weaveTexture() {
  if (TEX.has('weave') || !hasDoc()) return TEX.get('weave') ?? null;
  const c = canvasOf(128, 128), ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#e2e2e2';
  ctx.fillRect(0, 0, 128, 128);
  // (over and under: each crossing a little pillow)
  for (let y = 0; y < 128; y += 4)
    for (let x = 0; x < 128; x += 4) {
      const over = ((x >> 2) + (y >> 2)) & 1;
      ctx.fillStyle = over ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.1)';
      ctx.fillRect(x, y, 3, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 3, y, 1, 4);
      ctx.fillRect(x, y + 3, 4, 1);
    }
  // (slubs: a thicker thread here and there)
  for (let k = 0; k < 14; k++) {
    ctx.fillStyle = `rgba(255,255,255,${0.06 + 0.05 * ((k * 7) % 3)})`;
    if (k & 1) ctx.fillRect(0, (k * 41) % 128, 128, 1);
    else ctx.fillRect((k * 59) % 128, 0, 1, 128);
  }
  TEX.set('weave', finish(c));
  return TEX.get('weave');
}
/** The weave's relief: a normal map of the over-and-under (its threads catch the light). */
function weaveNormal() {
  if (TEX.has('weaveN') || !hasDoc()) return TEX.get('weaveN') ?? null;
  const S = 64, c = canvasOf(S, S), ctx = c.getContext('2d');
  if (!ctx) return null;
  const hgt = (x, y) => {
    const fx = ((x % 4) + 4) % 4, fy = ((y % 4) + 4) % 4;
    const over = ((Math.floor(x / 4) + Math.floor(y / 4)) & 1) === 1;
    const bump = Math.sin((fx / 4) * Math.PI) * Math.sin((fy / 4) * Math.PI);
    return over ? 0.6 + 0.4 * bump : 0.35 * bump;
  };
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1);
      const nx = -dx * 1.2, ny = -dy * 1.2, l = Math.hypot(nx, ny, 1);
      const o = (y * S + x) * 4;
      img.data[o] = 127.5 + (127.5 * nx) / l;
      img.data[o + 1] = 127.5 + (127.5 * ny) / l;
      img.data[o + 2] = 127.5 + 127.5 / l;
      img.data[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  TEX.set('weaveN', t);
  return t;
}
/** Two colours in stripes (down the cloth) or bands (across it), one period a texture. */
function stripeTexture(c1, c2, bands) {
  const key = `stripe|${c1}|${c2}|${bands}`;
  if (TEX.has(key) || !hasDoc()) return TEX.get(key) ?? null;
  const c = canvasOf(128, 128), ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = c2;
  if (bands) ctx.fillRect(0, 64, 128, 64);
  else ctx.fillRect(64, 0, 64, 128);
  // (sun-faded and a little soiled along the stripes' edges)
  ctx.fillStyle = 'rgba(60,45,30,0.08)';
  if (bands) ctx.fillRect(0, 60, 128, 8), ctx.fillRect(0, 124, 128, 4), ctx.fillRect(0, 0, 128, 4);
  else ctx.fillRect(60, 0, 8, 128), ctx.fillRect(124, 0, 4, 128), ctx.fillRect(0, 0, 4, 128);
  threads(ctx, 128, 128, 2, 0.9);
  TEX.set(key, finish(c));
  return TEX.get(key);
}
/** A banner: its field and device (heraldry's ordinaries), a hem. w : h its shape. */
function bannerTexture(c1, c2, device, aspect) {
  const key = `banner|${c1}|${c2}|${device}|${aspect.toFixed(2)}`;
  if (TEX.has(key) || !hasDoc()) return TEX.get(key) ?? null;
  const W = 256, H = Math.max(64, Math.min(1024, Math.round(256 / aspect / 32) * 32));
  const c = canvasOf(W, H), ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c2;
  ctx.strokeStyle = c2;
  const t = W * 0.2;
  switch (device) {
    case 'pale':
      ctx.fillRect(W / 2 - t / 2, 0, t, H);
      break;
    case 'fess':
      ctx.fillRect(0, H * 0.4 - t / 2, W, t);
      break;
    case 'cross':
      ctx.fillRect(W / 2 - t / 2, 0, t, H);
      ctx.fillRect(0, H * 0.33 - t / 2, W, t);
      break;
    case 'saltire':
      ctx.lineWidth = t * 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, W);
      ctx.moveTo(W, 0);
      ctx.lineTo(0, W);
      ctx.stroke();
      break;
    case 'chevron':
      ctx.lineWidth = t * 0.9;
      ctx.lineJoin = 'miter';
      for (const y0 of [H * 0.3, H * 0.55]) {
        ctx.beginPath();
        ctx.moveTo(-t, y0 + W * 0.45);
        ctx.lineTo(W / 2, y0 - W * 0.1);
        ctx.lineTo(W + t, y0 + W * 0.45);
        ctx.stroke();
      }
      break;
    case 'roundel':
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.36, W * 0.28, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
  }
  // the hem all round, the top's sleeve
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, W, 10);
  // weathered: paler down its length, soiled at its foot
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.75, 'rgba(255,245,225,0.08)');
  g.addColorStop(1, 'rgba(70,55,40,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  threads(ctx, W, H, 2, 0.8);
  TEX.set(key, finish(c, false));
  return TEX.get(key);
}
/** A flag's design (u from the hoist to the fly, v from its top down). */
function flagTexture(design, c1, c2, c3) {
  const key = `flag|${design}|${c1}|${c2}|${c3}`;
  if (TEX.has(key) || !hasDoc()) return TEX.get(key) ?? null;
  const W = 384, H = 240;
  const c = canvasOf(W, H), ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, W, H);
  switch (design) {
    case 'bicolour':
      ctx.fillStyle = c2;
      ctx.fillRect(0, H / 2, W, H / 2);
      break;
    case 'tricolour':
      ctx.fillStyle = c2;
      ctx.fillRect(W / 3, 0, W / 3, H);
      ctx.fillStyle = c3;
      ctx.fillRect((2 * W) / 3, 0, W / 3 + 1, H);
      break;
    case 'bands':
      ctx.fillStyle = c2;
      ctx.fillRect(0, H / 3, W, H / 3);
      ctx.fillStyle = c3;
      ctx.fillRect(0, (2 * H) / 3, W, H / 3 + 1);
      break;
    case 'cross':
      ctx.fillStyle = c2;
      ctx.fillRect(W * 0.3 - H * 0.1, 0, H * 0.2, H);
      ctx.fillRect(0, H * 0.4, W, H * 0.2);
      break;
    case 'canton':
      ctx.fillStyle = c2;
      for (let k = 1; k < 7; k += 2) ctx.fillRect(0, (k * H) / 7, W, H / 7);
      ctx.fillStyle = c3;
      ctx.fillRect(0, 0, W * 0.42, (H * 4) / 7);
      break;
    default:
  }
  // (the hoist's sleeve, the fly end's hem)
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(0, 0, 8, H);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(W - 5, 0, 5, H);
  threads(ctx, W, H, 2, 0.6);
  TEX.set(key, finish(c, false));
  return TEX.get(key);
}
/** A round's hole: dark through the middle, its rim's broken threads. */
/** A sail (kind 'square' | 'triangle' | 'gaff'; reefs: its reef bands; v: one of four, its patches and stains), head up. */
function sailTexture(kind, reefs, v) {
  const key = `sail|${kind}|${reefs}|${v}`;
  if (TEX.has(key) || !hasDoc()) return TEX.get(key) ?? null;
  const S = 512;
  const c = canvasOf(S, S), ctx = c.getContext('2d');
  if (!ctx) return null;
  const rnd = (k) => hash(k * 7 + v * 131 + kind.length * 17);
  ctx.fillStyle = '#e7dfc8';
  ctx.fillRect(0, 0, S, S);
  // its cloths, each bolt a little its own colour, the seams between them (doubled: darker, a stitch line either side)
  const cloths = kind === 'square' ? 22 : 14;
  const cw = S / cloths;
  for (let k = 0; k < cloths; k++) {
    const t = rnd(k + 3);
    ctx.fillStyle = `rgba(${t > 0.5 ? '255,250,235' : '120,100,70'},${0.04 + 0.08 * Math.abs(t - 0.5)})`;
    ctx.fillRect(k * cw, 0, cw, S);
    ctx.fillStyle = 'rgba(110,90,60,0.22)';
    ctx.fillRect(k * cw - 1.5, 0, 3, S);
    ctx.fillStyle = 'rgba(70,55,35,0.3)';
    ctx.fillRect(k * cw - 2, 0, 0.6, S);
    ctx.fillRect(k * cw + 1.5, 0, 0.6, S);
  }
  // weathered: darker towards the foot, the rain's streaks down it, a stain or two
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, 'rgba(90,75,50,0.02)');
  g.addColorStop(1, 'rgba(90,75,50,0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let k = 0; k < 26; k++) {
    const x = rnd(k + 40) * S, y = rnd(k + 80) * S * 0.7, h = 40 + rnd(k + 120) * 180;
    const sg = ctx.createLinearGradient(0, y, 0, y + h);
    sg.addColorStop(0, 'rgba(95,80,55,0.12)');
    sg.addColorStop(1, 'rgba(95,80,55,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(x, y, 2 + rnd(k + 160) * 5, h);
  }
  for (let k = 0; k < 5; k++) {
    const x = rnd(k + 200) * S, y = rnd(k + 210) * S, r = 18 + rnd(k + 220) * 46;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, 'rgba(120,105,75,0.13)');
    rg.addColorStop(1, 'rgba(120,105,75,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // patches: a newer or an older cloth sewn on, its stitches round it
  for (let k = 0; k < 2 + (v % 3); k++) {
    const w = 26 + rnd(k + 300) * 44, h = 22 + rnd(k + 310) * 50;
    const x = 20 + rnd(k + 320) * (S - 40 - w), y = 60 + rnd(k + 330) * (S - 100 - h);
    ctx.fillStyle = rnd(k + 340) > 0.5 ? 'rgba(250,244,226,0.55)' : 'rgba(150,130,95,0.3)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(70,55,35,0.5)';
    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    ctx.setLineDash([]);
  }
  // its reef bands (a square sail's below its head, the spanker's above its foot): a doubled strip, the reef points hanging from it
  for (let r = 0; r < reefs; r++) {
    const y = kind === 'gaff' ? S * (0.86 - 0.12 * r) : S * (0.15 + 0.12 * r);
    ctx.fillStyle = 'rgba(245,238,218,0.6)';
    ctx.fillRect(0, y - 5, S, 10);
    ctx.fillStyle = 'rgba(80,62,40,0.35)';
    ctx.fillRect(0, y - 5.5, S, 1);
    ctx.fillRect(0, y + 4.5, S, 1);
    ctx.strokeStyle = 'rgba(88,70,46,0.8)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < cloths * 2; k++) {
      const x = (k + 0.5) * (cw / 2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 1.5, y + 9, x + (rnd(k + r * 50 + 400) - 0.5) * 4, y + 17);
      ctx.stroke();
      ctx.fillStyle = 'rgba(60,46,30,0.8)';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  // the tabling round its edges (a broad hem, the bolt rope along it), the linings at its corners
  ctx.fillStyle = 'rgba(150,128,92,0.32)';
  ctx.fillRect(0, 0, S, 9);
  ctx.fillRect(0, S - 9, S, 9);
  ctx.fillRect(0, 0, 8, S);
  ctx.fillRect(S - 8, 0, 8, S);
  ctx.fillStyle = 'rgba(96,78,50,0.75)';
  ctx.fillRect(0, 0, S, 2.5);
  ctx.fillRect(0, S - 2.5, S, 2.5);
  ctx.fillRect(0, 0, 2.5, S);
  ctx.fillRect(S - 2.5, 0, 2.5, S);
  ctx.fillStyle = 'rgba(170,150,112,0.4)';
  for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S]]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (x ? -58 : 58), y);
    ctx.lineTo(x, y + (y ? -70 : 70));
    ctx.fill();
  }
  threads(ctx, S, S, 2, 0.55);
  TEX.set(key, finish(c, false));
  return TEX.get(key);
}
/** The sails' materials (one a look: their glow is the light falling on them, set by render/frigateSail.js sailGlow). */
const SAIL_MATS = new Map();
function sailMaterial(L, wetK) {
  const key = `${L.sail ?? 'square'}|${L.reefs ?? 0}|${(L.seed ?? 0) % 4}`;
  let m = SAIL_MATS.get(key);
  if (!m) {
    m = matUnique('canvas', { color: new THREE.Color(wetK, wetK, wetK * 0.98), map: sailTexture(L.sail ?? 'square', L.reefs ?? 0, (L.seed ?? 0) % 4), rough: 0.93, side: THREE.DoubleSide });
    m.emissive?.setRGB(0.3, 0.28, 0.24);
    if (m.map && 'emissiveMap' in m) m.emissiveMap = m.map;
    SAIL_MATS.set(key, m);
  }
  return m;
}
/** Canvas lets the light through: the sails' shaded side glows with k (0..1) of what falls on the other face. */
export function sailGlow(k) {
  for (const m of SAIL_MATS.values()) m.emissive?.setRGB(0.3 * k, 0.28 * k, 0.24 * k);
}

/** A round's hole's mark (and a tear's running front, stretched: ClothSheets drawFronts). */
const holeMaterial = () => new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
function holeTexture() {
  if (TEX.has('hole') || !hasDoc()) return TEX.get('hole') ?? null;
  const c = canvasOf(64, 64), ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(8,7,6,1)');
  g.addColorStop(0.3, 'rgba(10,9,8,0.96)');
  g.addColorStop(0.42, 'rgba(30,24,18,0.55)');
  g.addColorStop(0.7, 'rgba(40,32,24,0.12)');
  g.addColorStop(1, 'rgba(40,32,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = 'rgba(12,10,8,0.8)';
  ctx.lineWidth = 1;
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 + (k % 3) * 0.2, r = 13 + ((k * 7) % 9);
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8);
    ctx.lineTo(32 + Math.cos(a + 0.15) * r, 32 + Math.sin(a + 0.15) * r);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.set('hole', t);
  return t;
}

const SMOOTH = { silk: 0.42, nylon: 0.55, polyester: 0.68, pvc: 0.32, leather: 0.55 };
/** The material of a cloth by its look and what it is made of; { material, uv: 'm' (metres / per) | 'unit', per }. */
export function clothLook(N) {
  const L = N.look ?? {}, kind = L.kind ?? 'plain';
  const wetK = 1 - 0.28 * Math.min(1, Math.max(0, N.wet ?? 0));
  const base = N.material === 'canvas' || kind === 'canvas' ? 'canvas' : N.material === 'leather' ? 'leather' : 'fabric';
  const rough = (SMOOTH[N.material] ?? 0.92) * (N.wet > 0.3 ? 0.8 : 1);
  const white = new THREE.Color(wetK, wetK, wetK);
  const tint = new THREE.Color(N.color).multiplyScalar(wetK);
  const side = THREE.DoubleSide;
  const nm = weaveNormal();
  const relief = nm ? { normalMap: nm, normalScale: new THREE.Vector2(0.55, 0.55) } : {};
  if (kind === 'sail') return { material: sailMaterial(L, wetK), uv: 'unit' };
  if (kind === 'stripes' || kind === 'bands') {
    const per = L.stripe ?? 0.24;
    return { material: mat(base, { color: white, map: stripeTexture(N.color, L.color2 ?? N.color, kind === 'bands'), rough, side, ...relief }), uv: 'm', per, nPer: 0.016 };
  }
  if (kind === 'banner') return { material: mat(base, { color: white, map: bannerTexture(N.color, L.color2 ?? '#ffffff', L.device ?? 'plain', (N.cols - 1) * N.dx / ((N.rows - 1) * N.dy)), rough, side }), uv: 'unit' };
  if (kind === 'flag') return { material: mat('fabric', { color: white, map: flagTexture(L.design ?? 'plain', N.color, L.color2 ?? N.color, L.color3 ?? N.color), rough, side }), uv: 'unit' };
  if (kind === 'strips') return { material: mat('plastic', { color: new THREE.Color(N.color).lerp(new THREE.Color('#dfe8ea'), 0.75), rough: 0.18, side, transparent: true, opacity: 0.42, depthWrite: false }), uv: 'm', per: 0.12 };
  if (kind === 'tarp') return { material: mat('plasticMatte', { color: tint, map: weaveTexture(), rough: 0.5, side, ...relief }), uv: 'm', per: 0.04 };
  return { material: mat(base, { color: tint, map: weaveTexture(), rough, side, ...relief }), uv: 'm', per: N.material === 'canvas' || kind === 'canvas' ? 0.07 : 0.05 };
}

const hash = (k) => {
  let x = (k * 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};
const bits = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);

export class ClothSheets {
  constructor(group) {
    this.group = group;
    this.cloths = new Map();
    this.frame = 0;
    this.tier = { fray: 9, holes: 32, normals: 1 };
    this.ringGeo = new THREE.TorusGeometry(0.017, 0.0035, 5, 10);
    this.ringMat = mat('steel', { color: '#8c8f93', rough: 0.4, maps: false });
    this.stakeGeo = new THREE.CylinderGeometry(0.014, 0.008, 0.26, 5);
    this.stakeMat = mat('woodPale', { color: 0x9a7a4c, rough: 0.8, maps: false });
    this.beadGeo = new THREE.SphereGeometry(1, 7, 5);
    this.rings = null;
    this.stakes = null;
    this.stats = { sheets: 0, uploaded: 0, tris: 0, threads: 0, holes: 0, fronts: 0 };
  }
  setTier(T) {
    if (T) this.tier = T;
  }
  clear() {
    for (const C of this.cloths.values()) this.drop(C);
    this.cloths.clear();
  }
  drop(C) {
    for (const m of [C.mesh, C.fray, C.holes, C.fronts, C.beads]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry?.dispose?.();
    }
  }
  /** The cloths gone from the world: their meshes go too. */
  prune(nets) {
    for (const [N, C] of this.cloths)
      if (!nets.includes(N)) {
        this.drop(C);
        this.cloths.delete(N);
      }
  }
  begin() {
    this.frame++;
    this.stats.sheets = this.stats.uploaded = this.stats.tris = this.stats.threads = this.stats.holes = this.stats.fronts = 0;
    this._rings = [];
    this._stakes = [];
  }
  /** After the cloths: the rings and stakes they hang by. */
  end() {
    this.rings = this.instances(this.rings, this.ringGeo, this.ringMat, this._rings, (M, p) => M.makeTranslation(p[0], p[1] + 0.02, p[2]));
    this.stakes = this.instances(this.stakes, this.stakeGeo, this.stakeMat, this._stakes, (M, p) => M.makeTranslation(p[0], p[1] + 0.03, p[2]));
  }
  instances(I, geo, material, list, place) {
    if (!list.length) {
      if (I) I.visible = false;
      return I;
    }
    if (!I || I.instanceMatrix.count < list.length) {
      if (I) this.group.remove(I);
      I = new THREE.InstancedMesh(geo, material, Math.max(64, list.length * 2));
      I.castShadow = true;
      cullDynamic(I, { pad: 0.05 });
      this.group.add(I);
      I.userData.n = -1;
    }
    // (they hardly move: placed again when their number or the first and last have)
    const sig = list.length + list[0][0] * 7 + list[list.length - 1][1] * 13 + list[list.length >> 1][2] * 17;
    if (I.userData.sig !== sig) {
      const M = new THREE.Matrix4();
      list.forEach((p, k) => I.setMatrixAt(k, place(M, p)));
      I.count = list.length;
      I.instanceMatrix.needsUpdate = true;
      I.userData.sig = sig;
      I.computeBoundingSphere?.();
    }
    I.visible = true;
    return I;
  }

  /** The cells and what is left of the cut ones: the index, the free edges' points. */
  rebuild(N, C) {
    const cols = N.cols, rows = N.rows, n = N.n;
    const idx = [];
    const ext = new Map(), extra = [];
    const con = (a, b) => {
      // (is the cloth whole between two neighbours: the structural constraint there)
      const lo = Math.min(a, b), d = Math.abs(a - b);
      const c = d === 1 ? (lo % cols) + ((lo / cols) | 0) * (cols - 1) : N.downStart + lo;
      return !N.broken[c];
    };
    const extOf = (k, dir, torn, made = false) => {
      const key = k * 4 + dir;
      let e = ext.get(key);
      if (e != null) return e;
      const i = k % cols, j = (k - i) / cols;
      let from = -1, toward = -1;
      if (dir === 0) (from = i > 0 ? k - 1 : -1), (toward = k + 1);
      else if (dir === 1) (from = i < cols - 1 ? k + 1 : -1), (toward = k - 1);
      else if (dir === 2) (from = j > 0 ? k - cols : -1), (toward = k + cols);
      else (from = j < rows - 1 ? k + cols : -1), (toward = k - cols);
      if (from >= 0 && (!(N.w0[from] > 0 || N.pins.has(from)) || !con(k, from))) from = -1;
      const r = hash(key + 17 * (N.cols + 1));
      // (made so, a strip curtain's strips: its halves meet; a cut's edge a hair back, a tear's ragged)
      const f = made ? 0.5 : torn ? 0.5 - 0.34 * r : 0.5 - 0.05 * r;
      e = n + extra.length;
      extra.push({ k, from, toward, f, len: dir < 2 ? N.dx : N.dy, di: dir === 0 ? f : dir === 1 ? -f : 0, dj: dir === 2 ? f : dir === 3 ? -f : 0, torn, made, side: hash(key + 5) - 0.5 });
      ext.set(key, e);
      return e;
    };
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        if (N.cell0 && !N.cell0[i + j * (cols - 1)]) {
          // (cut to an outline, a gable, a swallowtail: the cell the outline crosses, three of its corners cloth, is its corner: a slope, not stairs)
          if (N.shaped) {
            const a = i + j * cols, b = a + 1, c = a + cols, d = c + 1;
            const on = (k) => N.w0[k] > 0 || N.pins.has(k);
            const A = on(a), B2 = on(b), C2 = on(c), D = on(d);
            if (A + B2 + C2 + D === 3) {
              if (!D) idx.push(a, c, b);
              else if (!A) idx.push(b, c, d);
              else if (!B2) idx.push(a, c, d);
              else idx.push(a, d, b);
            }
          }
          continue;
        }
        const m = cellSides(N, i, j);
        if (m & 16) continue;
        const s = m & 15;
        if (!s) continue;
        const a = i + j * cols, b = a + 1, c = a + cols, d = c + 1;
        const torn = !!(m & 32), made = !(m & 96);
        if (s === 15 || bits(s) === 3) {
          idx.push(a, c, b, b, c, d);
          continue;
        }
        if (s & 4 && !(s & 3)) {
          // (hanging from its left side: out to the right as far as its half)
          const a2 = extOf(a, 0, torn, made), c2 = extOf(c, 0, torn, made);
          idx.push(a, c, a2, a2, c, c2);
        }
        if (s & 8 && !(s & 3)) {
          const b2 = extOf(b, 1, torn, made), d2 = extOf(d, 1, torn, made);
          idx.push(b2, d2, b, b, d2, d);
        }
        if (s & 1 && !(s & 12)) {
          const a2 = extOf(a, 2, torn, made), b2 = extOf(b, 2, torn, made);
          idx.push(a, a2, b, b, a2, b2);
        }
        if (s & 2 && !(s & 12)) {
          const c2 = extOf(c, 3, torn, made), d2 = extOf(d, 3, torn, made);
          idx.push(c2, c, d2, d2, c, d);
        }
        if (s === 5) idx.push(a, c, b);
        else if (s === 9) idx.push(a, d, b);
        else if (s === 6) idx.push(a, c, d);
        else if (s === 10) idx.push(b, c, d);
      }
    // room for the free edges' points
    const need = n + extra.length;
    const geo = C.mesh.geometry;
    if (!geo.attributes.position || geo.attributes.position.count < need) {
      const cap = n + Math.max(64, Math.ceil(extra.length * 1.5));
      const old = geo.attributes.position;
      const pos = new Float32Array(cap * 3);
      if (old) pos.set(old.array.subarray(0, Math.min(old.array.length, pos.length)));
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const nrm = new Float32Array(cap * 3);
      if (geo.attributes.normal) nrm.set(geo.attributes.normal.array.subarray(0, Math.min(geo.attributes.normal.array.length, nrm.length)));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cap * 2), 2));
      C.cap = cap;
    }
    // uv: metres over the look's period, or once over the whole cloth
    const uv = geo.attributes.uv.array, K = C.look;
    const W = (cols - 1) * N.dx, H = (rows - 1) * N.dy;
    const put = (v, fi, fj) => {
      if (K.uv === 'unit') (uv[v * 2] = (fi * N.dx) / W), (uv[v * 2 + 1] = 1 - (fj * N.dy) / H);
      else (uv[v * 2] = (fi * N.dx) / K.per), (uv[v * 2 + 1] = 1 - (fj * N.dy) / K.per);
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) put(i + j * cols, i, j);
    extra.forEach((e, q) => put(n + q, (e.k % cols) + e.di, ((e.k / cols) | 0) + e.dj));
    geo.attributes.uv.needsUpdate = true;
    geo.setIndex(idx);
    C.extra = extra;
    C.tris = idx.length / 3;
    // how far each point is from where the cloth is held (the sway: none at a pin, all of it a metre off)
    const hop = new Float32Array(n).fill(1e9);
    const queue = [];
    for (const k of N.pins.keys()) (hop[k] = 0), queue.push(k);
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], i = k % cols, j = (k - i) / cols;
      const h1 = hop[k] + 1;
      if (i > 0 && hop[k - 1] > h1 && con(k, k - 1)) (hop[k - 1] = h1), queue.push(k - 1);
      if (i < cols - 1 && hop[k + 1] > h1 && con(k, k + 1)) (hop[k + 1] = h1), queue.push(k + 1);
      if (j > 0 && hop[k - cols] > h1 && con(k, k - cols)) (hop[k - cols] = h1), queue.push(k - cols);
      if (j < rows - 1 && hop[k + cols] > h1 && con(k, k + cols)) (hop[k + cols] = h1), queue.push(k + cols);
    }
    const sp = Math.max(N.dx, N.dy);
    for (let k = 0; k < n; k++) hop[k] = hop[k] > 1e8 ? 0 : Math.min(1, (hop[k] * sp) / 0.9);
    C.hop = hop;
    C.version = N.version;
    C.pinCount = N.pins.size;
    C.railMoved = N.rail?.moved ?? 0;
    // the loose threads: a few a free edge point (more, longer on a tear)
    const th = [];
    for (let q = 0; q < extra.length; q++) {
      const e = extra[q];
      if (e.made) continue; // (cut so by its maker: a hemmed edge)
      const nT = e.torn ? 3 : 1;
      for (let t = 0; t < nT; t++) {
        const r1 = hash(q * 31 + t * 7 + 3), r2 = hash(q * 17 + t * 13 + 11);
        th.push({ q, len: e.torn ? 0.02 + 0.05 * r1 : 0.008 + 0.018 * r1, side: (r2 - 0.5) * 1.6, droop: 0.3 + 0.9 * hash(q * 5 + t) });
      }
    }
    C.threads = th.length > 900 ? th.slice(0, 900) : th;
    if (C.fray) {
      this.group.remove(C.fray);
      C.fray.geometry.dispose();
      C.fray = null;
    }
  }

  /** A cloth: its sheet as it hangs now. o: { cam (THREE.Vector3 | null), wind (m/s), t (s) }. */
  draw(N, o = {}) {
    let C = this.cloths.get(N);
    const cols = N.cols, rows = N.rows, n = N.n;
    const kind = N.look?.kind ?? 'plain';
    if (!C) {
      const look = clothLook(N);
      const geo = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geo, look.material);
      mesh.castShadow = kind !== 'strips';
      mesh.receiveShadow = true;
      cullDynamic(mesh, { pad: 0.08 }); // (the cloth's points written by the solver or the sway: the sphere round them, render/culling.js)
      velPrevPositions(mesh); // (and their last frame's: the TAA's motion of the cloth, render/velocity.js)
      mesh.name = `cloth:${N.name}`;
      mesh.visible = kind !== 'beads';
      if (kind === 'strips') mesh.renderOrder = 2;
      this.group.add(mesh);
      C = { mesh, look, version: -1, lod: null, stamp: -1, extra: [], threads: [], normalsAt: -99, first: true };
      this.cloths.set(N, C);
    }
    this.stats.sheets++;
    // its rings and stakes
    for (const [k, P] of N.pins) {
      if (P.kind === 'ring') this._rings.push([N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]]);
      else if (P.kind === 'stake') this._stakes.push([N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]]);
    }
    if (kind === 'beads') return this.drawBeads(N, C);
    const geo = C.mesh.geometry;
    const changed = C.version !== N.version || C.pinCount !== N.pins.size;
    if (changed) this.rebuild(N, C);
    const lod = N.lod ?? 'sim';
    const wind = o.wind ?? 0;
    const sway = lod === 'sway' && wind > 0.3;
    const moved = C.stamp !== (N._moved ?? 0);
    // (close enough for its loose threads: come into reach or gone out of it, they are drawn or hidden)
    const bs0 = geo.boundingSphere;
    const near = !!(C.threads.length && o.cam && bs0 && bs0.center.distanceTo(o.cam) - bs0.radius < (this.tier.fray ?? 0));
    // (nothing of it has changed: not uploaded again)
    if (!changed && !C.first && !(lod === 'sim' && moved) && !(sway && (this.frame + N.n) % 2 === 0) && C.lod === lod && near === C.near) {
      this.stats.tris += C.tris;
      return;
    }
    const pos = geo.attributes.position.array, x = N.x;
    if (sway && !changed && !C.first) {
      // not simulated: moved along its normals by the wind, more the farther from where it is held
      const nr = geo.attributes.normal.array, hop = C.hop, t = o.t ?? 0;
      const A = Math.min(0.07, 0.012 * wind) * (N.swayK ?? 1);
      for (let k = 0; k < n; k++) {
        const k3 = k * 3;
        const s = A * hop[k] * (Math.sin(t * 1.9 + x[k3] * 1.3 + x[k3 + 2] * 0.9 + x[k3 + 1] * 2.1) + 0.45 * Math.sin(t * 4.3 + x[k3] * 3.7 - x[k3 + 1] * 2.9));
        pos[k3] = x[k3] + nr[k3] * s;
        pos[k3 + 1] = x[k3 + 1] + nr[k3 + 1] * s * 0.3;
        pos[k3 + 2] = x[k3 + 2] + nr[k3 + 2] * s;
      }
    } else for (let k = 0; k < n * 3; k++) pos[k] = x[k];
    // the free edges of what a cut left: carried on by the cloth beside them
    const extra = C.extra;
    for (let q = 0; q < extra.length; q++) {
      const e = extra[q], k3 = e.k * 3, v = (n + q) * 3;
      let dx, dy, dz;
      if (e.from >= 0) (dx = pos[k3] - pos[e.from * 3]), (dy = pos[k3 + 1] - pos[e.from * 3 + 1]), (dz = pos[k3 + 2] - pos[e.from * 3 + 2]);
      else (dx = pos[e.toward * 3] - pos[k3]), (dy = pos[e.toward * 3 + 1] - pos[k3 + 1]), (dz = pos[e.toward * 3 + 2] - pos[k3 + 2]);
      const l = Math.hypot(dx, dy, dz) || 1;
      const s = (e.len * e.f) / l;
      pos[v] = pos[k3] + dx * s;
      pos[v + 1] = pos[k3 + 1] + dy * s - (e.torn ? 0.004 : 0);
      pos[v + 2] = pos[k3 + 2] + dz * s;
    }
    geo.attributes.position.needsUpdate = true;
    this.stats.uploaded++;
    this.stats.tris += C.tris;
    if (changed || C.first || (lod === 'sim' && this.frame - C.normalsAt >= (this.tier.normals ?? 1))) {
      geo.computeVertexNormals();
      C.normalsAt = this.frame;
    }
    // its bounds: the net's box
    const B = boxOf(N);
    const bs = (geo.boundingSphere ??= new THREE.Sphere());
    bs.center.set((B[0] + B[3]) / 2, (B[1] + B[4]) / 2, (B[2] + B[5]) / 2);
    bs.radius = 0.5 * Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) + 0.15;
    (geo.boundingBox ??= new THREE.Box3()).set(new THREE.Vector3(B[0] - 0.1, B[1] - 0.1, B[2] - 0.1), new THREE.Vector3(B[3] + 0.1, B[4] + 0.1, B[5] + 0.1));
    C.stamp = N._moved ?? 0;
    C.lod = lod;
    C.first = false;
    // close up: the loose threads of its cut and torn edges, its holes
    const dist = o.cam ? bs.center.distanceTo(o.cam) - bs.radius : 0;
    C.near = !!(C.threads.length && dist < (this.tier.fray ?? 0));
    this.drawFray(N, C, pos, C.near);
    this.drawHoles(N, C, pos, geo.attributes.normal.array);
    this.drawFronts(N, C, pos, geo.attributes.normal.array, lod);
  }

  /** The loose threads hanging from the free edges. */
  drawFray(N, C, pos, near) {
    const th = C.threads;
    if (!near || !th.length) {
      if (C.fray) C.fray.visible = false;
      return;
    }
    if (!C.fray) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(th.length * 6), 3).setUsage(THREE.DynamicDrawUsage));
      const col = new THREE.Color(N.color).lerp(new THREE.Color('#efe8dc'), 0.35);
      C.fray = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85 }));
      cullDynamic(C.fray, { pad: 0.05 });
      C.fray.name = `fray:${N.name}`;
      this.group.add(C.fray);
    }
    const P = C.fray.geometry.attributes.position.array, n = N.n, extra = C.extra;
    for (let t = 0; t < th.length; t++) {
      const T = th[t], e = extra[T.q], v = (n + T.q) * 3, k3 = e.k * 3;
      let dx = pos[v] - pos[k3], dy = pos[v + 1] - pos[k3 + 1], dz = pos[v + 2] - pos[k3 + 2];
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      // (out from the edge, a little along it, hanging)
      const o6 = t * 6;
      const sx = pos[v] + -dz * T.side * e.len * 0.25, sy = pos[v + 1] + T.side * e.len * 0.18, sz = pos[v + 2] + dx * T.side * e.len * 0.25;
      P[o6] = sx;
      P[o6 + 1] = sy;
      P[o6 + 2] = sz;
      P[o6 + 3] = sx + dx * T.len * (1 - 0.5 * T.droop);
      P[o6 + 4] = sy + dy * T.len * (1 - 0.5 * T.droop) - T.len * T.droop;
      P[o6 + 5] = sz + dz * T.len * (1 - 0.5 * T.droop);
    }
    C.fray.geometry.attributes.position.needsUpdate = true;
    C.fray.geometry.setDrawRange(0, th.length * 2);
    C.fray.visible = true;
    this.stats.threads += th.length;
  }

  /** The holes rounds left: a mark either side of the cloth, where it is now. */
  drawHoles(N, C, pos, nrm) {
    const holes = N.holes;
    const nh = Math.min(holes?.length ?? 0, this.tier.holes ?? 32);
    if (!nh) {
      if (C.holes) C.holes.visible = false;
      return;
    }
    if (!C.holes || C.holeCap < nh) {
      if (C.holes) this.group.remove(C.holes), C.holes.geometry.dispose();
      const cap = Math.max(16, nh * 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const uv = new Float32Array(cap * 8 * 2), idx = [];
      for (let h = 0; h < cap * 2; h++) {
        uv.set([0, 0, 1, 0, 0, 1, 1, 1], h * 8);
        idx.push(h * 4, h * 4 + 2, h * 4 + 1, h * 4 + 1, h * 4 + 2, h * 4 + 3);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      C.holes = new THREE.Mesh(g, holeMaterial());
      cullDynamic(C.holes, { pad: 0.1 });
      C.holes.renderOrder = 1;
      C.holes.name = `holes:${N.name}`;
      C.holeCap = cap;
      this.group.add(C.holes);
    }
    const P = C.holes.geometry.attributes.position.array, cols = N.cols;
    const first = holes.length - nh;
    for (let h = 0; h < nh; h++) {
      const H = holes[first + h];
      const i = Math.max(0, Math.min(cols - 2, Math.floor(H.i))), j = Math.max(0, Math.min(N.rows - 2, Math.floor(H.j)));
      const u = H.i - i, v = H.j - j;
      const a = (i + j * cols) * 3, b = a + 3, c = a + cols * 3, d = c + 3;
      const at = (q) => (pos[a + q] * (1 - u) + pos[b + q] * u) * (1 - v) + (pos[c + q] * (1 - u) + pos[d + q] * u) * v;
      const cx = at(0), cy = at(1), cz = at(2);
      // (the cell's own axes, its normal)
      let ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      let vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const ul = Math.hypot(ux, uy, uz) || 1, vl = Math.hypot(vx, vy, vz) || 1;
      const R = (H.r ?? 0.006) * 3.2;
      ux *= R / ul; uy *= R / ul; uz *= R / ul;
      vx *= R / vl; vy *= R / vl; vz *= R / vl;
      const nx = nrm[a], ny = nrm[a + 1], nz = nrm[a + 2];
      for (let s = 0; s < 2; s++) {
        const off = s ? 0.0015 : -0.0015, o = (h * 2 + s) * 12;
        const px = cx + nx * off, py = cy + ny * off, pz = cz + nz * off;
        P[o] = px - ux - vx; P[o + 1] = py - uy - vy; P[o + 2] = pz - uz - vz;
        P[o + 3] = px + ux - vx; P[o + 4] = py + uy - vy; P[o + 5] = pz + uz - vz;
        P[o + 6] = px - ux + vx; P[o + 7] = py - uy + vy; P[o + 8] = pz - uz + vz;
        P[o + 9] = px + ux + vx; P[o + 10] = py + uy + vy; P[o + 11] = pz + uz + vz;
      }
    }
    C.holes.geometry.attributes.position.needsUpdate = true;
    C.holes.geometry.setDrawRange(0, nh * 12);
    C.holes.visible = true;
    this.stats.holes += nh;
  }

  /**
   * A tear's fronts part way across a cell (sim/lines.js tearFront: N._tearP, 0..1 the front's way across the
   * thread at its end; FEAT-100): a dark slit (a round's hole's mark, stretched) on from where the sheet is
   * open (the parted thread beside it in line) through the thread as far as the front has run; a front with
   * no parted thread beside it (a weakened round's hole): centred on it. Simulated cloth only; the tier's
   * holes the most drawn.
   */
  drawFronts(N, C, pos, nrm, lod) {
    const P = N._tearP, B = N.broken, cols = N.cols, rows = N.rows, n1 = cols - 1, ds = N.downStart;
    const cap0 = this.tier.holes ?? 32;
    const list = [];
    if (P && lod === 'sim' && cap0 > 0 && !N.mesh)
      for (let c = 0; c < N.structEnd && list.length < cap0; c++) if (P[c] > 0.02 && P[c] < 1 && !B[c]) list.push(c);
    if (!list.length) {
      if (C.fronts) C.fronts.visible = false;
      return;
    }
    if (!C.fronts || C.frontCap < list.length) {
      if (C.fronts) this.group.remove(C.fronts), C.fronts.geometry.dispose();
      const cap = Math.max(8, list.length * 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const uv = new Float32Array(cap * 8 * 2), idx = [];
      for (let h = 0; h < cap * 2; h++) {
        uv.set([0, 0, 1, 0, 0, 1, 1, 1], h * 8);
        idx.push(h * 4, h * 4 + 2, h * 4 + 1, h * 4 + 1, h * 4 + 2, h * 4 + 3);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      // (the holes' own mark: no material of its own)
      C.fronts = new THREE.Mesh(g, (this._holeMat ??= holeMaterial()));
      cullDynamic(C.fronts, { pad: 0.1 });
      C.fronts.renderOrder = 1;
      C.fronts.name = `fronts:${N.name}`;
      C.frontCap = cap;
      this.group.add(C.fronts);
    }
    // a thread's ends (its two points) and the threads in line beside it (the next row's across, the next column's down)
    const ends = (c) => {
      if (c < ds) {
        const i = c % n1, j = (c / n1) | 0, a = i + j * cols;
        return [a, a + 1, j > 0 ? c - n1 : -1, j < rows - 1 ? c + n1 : -1];
      }
      const k = c - ds, i = k % cols;
      return [k, k + cols, i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1];
    };
    const mid = (c, o) => {
      const [a, b] = ends(c);
      for (let q = 0; q < 3; q++) o[q] = (pos[a * 3 + q] + pos[b * 3 + q]) / 2;
      return o;
    };
    const m = [0, 0, 0], m2 = [0, 0, 0], S = [0, 0, 0], E = [0, 0, 0];
    const Pa = C.fronts.geometry.attributes.position.array;
    for (let h = 0; h < list.length; h++) {
      const c = list[h], p = P[c];
      const [a, b, n0, n2] = ends(c);
      mid(c, m);
      const gone = n0 >= 0 && B[n0] ? n0 : n2 >= 0 && B[n2] ? n2 : -1;
      if (gone >= 0) {
        // (on from the opening: its way across the next cell)
        mid(gone, m2);
        for (let q = 0; q < 3; q++) (S[q] = m[q]), (E[q] = m[q] + (m[q] - m2[q]) * p);
      } else {
        mid(n0 >= 0 ? n0 : n2, m2);
        for (let q = 0; q < 3; q++) (S[q] = m[q] - (m2[q] - m[q]) * p * 0.5), (E[q] = m[q] + (m2[q] - m[q]) * p * 0.5);
      }
      // (its width across: along the thread it is parting, a few cm, opening as it runs)
      let wx = pos[b * 3] - pos[a * 3], wy = pos[b * 3 + 1] - pos[a * 3 + 1], wz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const wl = Math.hypot(wx, wy, wz) || 1, W = 0.025 + 0.03 * p;
      wx *= W / wl; wy *= W / wl; wz *= W / wl;
      const nx = nrm[a * 3], ny = nrm[a * 3 + 1], nz = nrm[a * 3 + 2];
      for (let s = 0; s < 2; s++) {
        const off = s ? 0.0015 : -0.0015, o = (h * 2 + s) * 12;
        const sx = S[0] + nx * off, sy = S[1] + ny * off, sz = S[2] + nz * off;
        const ex = E[0] + nx * off, ey = E[1] + ny * off, ez = E[2] + nz * off;
        Pa[o] = sx - wx; Pa[o + 1] = sy - wy; Pa[o + 2] = sz - wz;
        Pa[o + 3] = sx + wx; Pa[o + 4] = sy + wy; Pa[o + 5] = sz + wz;
        Pa[o + 6] = ex - wx; Pa[o + 7] = ey - wy; Pa[o + 8] = ez - wz;
        Pa[o + 9] = ex + wx; Pa[o + 10] = ey + wy; Pa[o + 11] = ez + wz;
      }
    }
    C.fronts.geometry.attributes.position.needsUpdate = true;
    C.fronts.geometry.setDrawRange(0, list.length * 12);
    C.fronts.visible = true;
    this.stats.fronts += list.length;
  }

  /** A bead curtain: a bead at every point of its strands (two colours in turn down each). */
  drawBeads(N, C) {
    const n = N.n;
    if (!C.beads) {
      const m = mat('plastic', { color: 0xffffff, rough: 0.3, maps: false });
      C.beads = new THREE.InstancedMesh(this.beadGeo, m, n);
      C.beads.castShadow = true;
      cullDynamic(C.beads, { pad: 0.05 });
      C.beads.name = `beads:${N.name}`;
      const c1 = new THREE.Color(N.color), c2 = new THREE.Color(N.look?.color2 ?? N.color);
      for (let k = 0; k < n; k++) C.beads.setColorAt(k, ((k / N.cols) | 0) % 3 === 1 ? c2 : c1);
      this.group.add(C.beads);
    }
    const lod = N.lod ?? 'sim';
    if (C.stamp === (N._moved ?? 0) && C.version === N.version && !C.first && C.lod === lod) return;
    const M = new THREE.Matrix4(), r = Math.min(N.dx, N.dy) * 0.42;
    const x = N.x;
    let q = 0;
    for (let k = 0; k < n; k++) {
      if (!(N.w0[k] > 0) && !N.pins.has(k)) continue;
      // (a strand cut above it and fallen: still drawn where it lies)
      const j = (k / N.cols) | 0;
      const s = j % 3 === 1 ? 1.25 : 1;
      M.makeScale(r * s, r * (j % 3 === 1 ? 1.25 : 0.9), r * s);
      M.setPosition(x[k * 3], x[k * 3 + 1], x[k * 3 + 2]);
      C.beads.setMatrixAt(q++, M);
    }
    C.beads.count = q;
    C.beads.instanceMatrix.needsUpdate = true;
    C.stamp = N._moved ?? 0;
    C.version = N.version;
    C.lod = lod;
    C.first = false;
    this.stats.uploaded++;
  }
}
