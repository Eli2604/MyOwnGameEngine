import assert from 'node:assert/strict';

/** Every disc and node inside the drawing's frame (its label too), and none on another, nor on the middle. */
export function assertTreeClear(L, what) {
  const V = L.view;
  for (const p of [...L.disciplines, ...L.nodes]) {
    const r = p.r + 12; // (and its label)
    assert.ok(p.x - p.r >= V.x && p.x + p.r <= V.x + V.w && p.y - p.r >= V.y && p.y + r <= V.y + V.h + 2, `${what}: ${p.key ?? p.id} at ${p.x.toFixed(0)},${p.y.toFixed(0)} outside its frame`);
  }
  const all = [{ ...L.center, n: 'the middle' }, ...L.disciplines.map((d) => ({ ...d, n: d.key })), ...L.nodes.map((x) => ({ ...x, n: x.id }))];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const d = Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y);
      assert.ok(d >= all[i].r + all[j].r + 4, `${what}: ${all[i].n} on ${all[j].n} (${d.toFixed(0)} apart)`);
    }
}
