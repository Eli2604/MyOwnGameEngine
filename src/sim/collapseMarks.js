/**
 * The collapse check's state on a world and its marks (sim/collapse.js; no imports, so what breaks
 * things (sim/crush.js) can mark a place without importing the whole of the collapse).
 */
export function stateOf(w) {
  return (w.collapse ??= { marks: [], t: 0, falling: new Map(), structs: new Map(), stats: { checks: 0, crushed: 0, sagged: 0, fell: 0, toppled: 0, hits: 0, killed: 0, buried: 0, dug: 0, ms: 0 } });
}

/** A damaged voxel (index), or a place [x, y, z] and a radius: looked at the next check. */
export function markDamaged(w, i, r = 0) {
  if (!w?.mat) return;
  const S = stateOf(w);
  if (S.marks.length > 64) S.marks.shift();
  if (Array.isArray(i)) S.marks.push({ p: i.slice(), r });
  else if (i >= 0) S.marks.push({ p: w.center(...w.coords(i)), r: 0 });
}
