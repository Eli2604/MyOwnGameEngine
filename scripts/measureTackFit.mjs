#!/usr/bin/env node
/**
 * The hoofed beasts' body measures for their tack (FEAT-461, WP-TACK3): the tack authored on the horse (kit/tack/*, in its
 * figure's bind pose) is worn by another species (cattle, goat: src/files/rules/animalTack.json kinds.<kind>.like) fitted to
 * that species' own body by these numbers (sim/animalTack.js fitPoint; render/animalTack.js fitPart): for each species its
 * spine's chain (its figure's bones hips, body, chest, neck, neck2, head and its muzzle: the head's hide farthest down and
 * forward) and, along each link of the chain, its hide's cross-sections (the skin's distance from the link at `angles`
 * angles round it, 0 up, at `stations` stations along it), measured by rays cast at its figure's hide in its bind pose (its
 * default variant). Written to src/files/rules/animalTackFit.json (generated: not edited by hand).
 *
 *   node scripts/measureTackFit.mjs            the horse and every kind's species of the rules that is fitted like it
 *   node scripts/measureTackFit.mjs camel      those species too (a figure.glb under creatures/animals/<species>)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const THREE = await import('three');
const { readFigure } = await import('../src/objects/figureFile.js');
const RULES = JSON.parse(readFileSync(join(ROOT, 'src/files/rules/animalTack.json'), 'utf8'));
const F = RULES.fit;
const OUT = join(ROOT, 'src/files/rules/animalTackFit.json');

const species = new Set([F.from]);
let HORSE_LENGTH = null; // (the first measured: the horse's chain's length)
for (const [k, K] of Object.entries(RULES.kinds)) if (k !== '_' && K?.like === F.from) for (const s of K.species ?? []) species.add(s);
for (const a of process.argv.slice(2)) if (!a.startsWith('-')) species.add(a);

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const ray = new THREE.Raycaster();
/** A link's plane: up (the world's up across the link, else its forward), side (toward +x), along. */
function basis(d) {
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y);
  if (up.lengthSq() < 1e-6) up.set(0, 0, 1).addScaledVector(d, -d.z);
  up.normalize();
  const side = new THREE.Vector3().crossVectors(up, d);
  if (side.x < 0) side.negate();
  return { up, side };
}

function measure(sp) {
  const file = join(ROOT, `public/library/objects/creatures/animals/${sp}/figure.glb`);
  if (!existsSync(file)) throw new Error(`measureTackFit: ${sp}: no figure.glb`);
  const f = readFigure(readFileSync(file));
  const key = f.data.default ?? Object.keys(f.data.variants)[0];
  const Vr = f.data.variants[key];
  const bones = Object.fromEntries(f.bones.map((b, k) => [b.name, Vr.bones?.[k] ?? b.pos]));
  const H = f.geometries[Vr.hide];
  // (its trunk's hide alone: the triangles whose every corner is mostly on a bone of the chain, the jaw's or the rules' trunk
  // bones; its legs, tail and ears left out, the rays meeting none of them)
  const SI = H.attributes.skinIndex?.array, SW = H.attributes.skinWeight?.array;
  const domOf = (i) => {
    let best = 0;
    if (SI) for (let c = 1; c < 4; c++) if (SW[i * 4 + c] > SW[i * 4 + best]) best = c;
    return SI ? f.bones[SI[i * 4 + best]]?.name : 'body';
  };
  const trunk = new Set([...F.chain, ...F.trunk]);
  const I = H.index.array, keep = [];
  for (let t = 0; t + 2 < I.length; t += 3) if ([I[t], I[t + 1], I[t + 2]].every((i) => trunk.has(domOf(i)))) keep.push(I[t], I[t + 1], I[t + 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(H.attributes.position.array, 3));
  g.setIndex(keep);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  // its muzzle: the head's (and jaw's) hide farthest along the rules' muzzle way from its head bone (their mean, the top share)
  const P = H.attributes.position.array;
  const hb = V(bones.head), way = V(F.muzzle.way).normalize();
  const cand = [];
  for (let i = 0; i < P.length / 3; i++) {
    const b = domOf(i);
    if (b !== 'head' && b !== 'jaw') continue;
    const p = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    cand.push({ p, s: p.clone().sub(hb).dot(way) });
  }
  cand.sort((a, b) => b.s - a.s);
  const top = cand.slice(0, Math.max(1, Math.round(cand.length * F.muzzle.share)));
  const tip = top.reduce((a, q) => a.add(q.p), new THREE.Vector3()).multiplyScalar(1 / top.length);
  const muzzle = hb.clone().lerp(tip, F.muzzle.inset);
  muzzle.x = 0; // (on its middle: the fit left and right alike)
  const chain = [...F.chain.map((n) => V(bones[n])), muzzle];
  // each link's cross-sections (how far out a ray looks: the rules' far by link, × its chain's length over the horse's)
  const length = (ch) => ch.slice(1).reduce((a, p, k) => a + p.distanceTo(ch[k]), 0);
  const scale = HORSE_LENGTH ? length(chain) / HORSE_LENGTH : 1;
  HORSE_LENGTH ??= length(chain);
  const farOf = (l) => (Array.isArray(F.far) ? F.far[l] : F.far) * scale;
  const R = [];
  for (let l = 0; l + 1 < chain.length; l++) {
    const a = chain[l], b = chain[l + 1], d = b.clone().sub(a).normalize();
    const B = basis(d);
    const rows = [];
    for (let s = 0; s < F.stations; s++) {
      const c = a.clone().lerp(b, s / (F.stations - 1));
      const row = [];
      for (let k = 0; k < F.angles; k++) {
        const th = (2 * Math.PI * k) / F.angles;
        const dir = B.up.clone().multiplyScalar(Math.cos(th)).addScaledVector(B.side, Math.sin(th));
        // (from the link out: the trunk's outermost skin within the link's far (× the species' length over the horse's),
        // its folds and shells inside passed; another part of it farther out, the head seen from the throat, not)
        ray.set(c, dir);
        ray.far = farOf(l);
        const h = ray.intersectObject(mesh, false).at(-1);
        row.push(h ? +h.point.distanceTo(c).toFixed(4) : null);
      }
      rows.push(row);
    }
    R.push(rows);
  }
  // (a miss: its neighbours' round it, else the station's before)
  for (const rows of R)
    for (let s = 0; s < rows.length; s++) {
      const row = rows[s];
      for (let k = 0; k < row.length; k++) {
        if (row[k] != null) continue;
        const n = [row[(k + row.length - 1) % row.length], row[(k + 1) % row.length]].filter((v) => v != null);
        row[k] = n.length ? +(n.reduce((x, y) => x + y, 0) / n.length).toFixed(4) : (rows[s - 1]?.[k] ?? 0.05);
      }
    }
  // (a lone spike round a section smoothed away: each the median of itself and its neighbours, smooth wide)
  const half = Math.floor((F.smooth ?? 1) / 2);
  if (half > 0)
    for (const rows of R)
      for (let s = 0; s < rows.length; s++) {
        const row = rows[s], n = row.length;
        rows[s] = row.map((_, k) => {
          const w = [];
          for (let j = -half; j <= half; j++) w.push(row[(k + j + n) % n]);
          return w.sort((x, y) => x - y)[half];
        });
      }
  return { variant: key, chain: chain.map((p) => p.toArray().map((v) => +v.toFixed(4))), R };
}

const out = {
  _: 'Generated by scripts/measureTackFit.mjs (do not edit by hand; its numbers: src/files/rules/animalTack.json fit): each species\' spine chain (its bones ' + F.chain.join(', ') + ' and its muzzle, m, its figure\'s bind pose) and its hide\'s cross-sections along each link (R[link][station][angle]: the skin\'s distance from the link, m; ' + F.stations + ' stations from the link\'s start to its end, ' + F.angles + ' angles round it from its up toward its left).',
  species: {},
};
for (const sp of species) {
  out.species[sp] = measure(sp);
  console.log(`measureTackFit: ${sp} (${out.species[sp].variant})`);
}
const text = JSON.stringify(out, (k, v) => (Array.isArray(v) && v.every((x) => typeof x === 'number') ? JSON.stringify(v) : v), 1)
  .replace(/"\[([^"]*)\]"/g, '[$1]')
  .replace(/\n/g, '\r\n');
writeFileSync(OUT, text + '\r\n');
console.log(`measureTackFit: ${OUT}`);
