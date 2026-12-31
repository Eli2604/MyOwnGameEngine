// The creature-figure scripts' shared helpers: the repo's root, and an old builder fetched from git so a figure can be
// made from (or compared with) the code it replaced.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** The repo's own module (a path from its root, e.g. 'src/render/animals.js'). */
export const repo = (p) => import(pathToFileURL(join(ROOT, p)).href);
/** This checkout's root as the URL prefix oldModule writes its imports with. */
const HERE = pathToFileURL(ROOT).href;

/**
 * An old source file at a git revision, imported: written under scripts/creatureFigures/old/<rev>/ with its relative
 * imports pointed at the repo's files now (its helpers as they are today), except `siblings` (other paths from the
 * root, e.g. ['src/render/animals.js']) and the helpers no longer at their old path taken from the same revision too. Bare imports ('three') resolve as usual.
 * append: source added at the end of `path` (e.g. 'export { KIND };': what it kept to itself, for a maker to read).
 */
export async function oldModule(rev, path, { siblings = [], append = '' } = {}) {
  const want = new Set([path, ...siblings]);
  const base = join(ROOT, 'scripts/creatureFigures/old', rev.replace(/[^\w.-]/g, '_'));
  const named = (p) => (append && p === path ? p.replace(/\.js$/, `.${[...append].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}.js`) : p);
  for (const p of want) {
    const out = join(base, named(p));
    if (existsSync(out)) {
      // (written before: kept unless it points at a repo file moved since, WP-SL/SL1B; its own old helpers fetched too.
      // Nor kept when it points outside this checkout, URL for URL (WP-SUITEFIX3): a cache written from another folder,
      // or with the drive letter spelt otherwise, loads a second copy of each helper, and module state such as
      // render/clouds.js's CLOUD_SKY_UNIFORMS then is not the one the caller reads)
      const had = readFileSync(out, 'utf8');
      const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g;
      const specs = [...had.matchAll(IMPORT)].map((m) => m[2]);
      if (specs.every((s) => !s.startsWith('file:') || (s.startsWith(HERE) && existsSync(fileURLToPath(s))))) {
        for (const s of specs) if (/^\.{1,2}\//.test(s)) want.add(posix.normalize(posix.join(posix.dirname(p), s)));
        continue;
      }
    }
    const src = execFileSync('git', ['show', `${rev}:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    const fixed = src.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\2/g, (all, pre, q, spec) => {
      const target = posix.normalize(posix.join(posix.dirname(p), spec));
      if (want.has(target)) return all;
      // A helper moved or deleted since (the src layout moves): taken from the same revision too.
      if (!existsSync(join(ROOT, target))) { want.add(target); return all; }
      return `${pre}${q}${pathToFileURL(join(ROOT, target)).href}${q}`;
    });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, p === path && append ? `${fixed}\n${append}\n` : fixed);
  }
  return import(pathToFileURL(join(base, named(path))).href);
}

/** mulberry32: a seeded generator (a figure made with Math.random in it the same each time it is made). */
export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every mesh's world vertices then `extra(o)`'s numbers, in tree order: two builds compared number by number. */
export function dumpTree(THREE, roots, extra = () => []) {
  const v = new THREE.Vector3();
  const out = [];
  for (const r of [].concat(roots)) {
    r.updateMatrixWorld(true);
    r.traverse((o) => {
      if (!o.isMesh) return;
      const P = o.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        out.push(v.x, v.y, v.z);
      }
      out.push(...extra(o));
    });
  }
  return out;
}

/** The worst difference of two dumps; throws past `tol` (or when their lengths differ), naming `what`. */
export function compareDumps(A, B, what, tol = 1e-5) {
  if (A.length !== B.length) throw new Error(`${what}: ${A.length} numbers vs ${B.length}`);
  let worst = 0;
  for (let i = 0; i < A.length; i++) {
    const e = Math.abs(A[i] - B[i]);
    if (!(e <= tol) && !(Number.isNaN(A[i]) && Number.isNaN(B[i]))) throw new Error(`${what}: at ${i} ${A[i]} vs ${B[i]}`);
    if (e > worst) worst = e;
  }
  return worst;
}
