/**
 * The vertices at one place as one (a uv or a colour seam: several vertices there), with no three.js:
 * objects/design.js re-exports it, objects/uv.js and the remesh worker (objects/remesh.worker.js)
 * import it here, so a worker loads them without an import map.
 *
 *   weldMap(pos, q) → Int32Array, each vertex's first twin (itself when alone); q: the tolerance (m)
 */
export function weldMap(pos, q = 1e-5) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / q)},${Math.round(pos[i * 3 + 1] / q)},${Math.round(pos[i * 3 + 2] / q)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, (out[i] = i));
    else out[i] = j;
  }
  return out;
}
