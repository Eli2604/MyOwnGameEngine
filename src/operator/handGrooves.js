/**
 * The fingers read apart on a coarse hand (FEAT-477 point 1, WP-GARMENTS2; numbers: src/files/rules/hands.json `grooves`;
 * docs/engine/people/clothes-and-kit.md "Folds at the joints, rolled hems, soles"). The 'low' meshes (the figure rung,
 * render/lod.js FIGURE_LOD: past ~6 m) are sculpted at 0.9 to 1.1 cm (operator/rig.js LOD.low): the fingers, under 2 cm
 * across with a few millimetres between them, run together and the hand reads as a mitt at a full figure's distance.
 * Baked once a mesh, no shader: each vertex's occlusion (aAO, read by the figure's program as every sculpt's) darkened
 * where it lies between two fingers (its two nearest fingers of the same hand nearly as near: the groove's middle), on
 * the fingers' length past the knuckle; a finer mesh (its fingers apart already) is left alone.
 *
 *   fingerGrooves(geo, digits, R) → how many vertices darkened (0: none, or the mesh fine enough)
 *   fingerLines(digits) → [{ hand, pts: [[x, y, z]…], r }]   the fingers' lines (knuckle to tip) in the bind pose
 *   meanEdge(geo) → m            the mesh's mean edge length (sampled)
 *
 * digits: rig/rigDetail.js digitJointList of the human's rig ({ digit, k, at, r, parent }); geo: three.js-like
 * ({ attributes: { position, aAO }, index }). Pure: no three.js import.
 */
import HANDS from '../files/rules/hands.json' with { type: 'json' };

export const GROOVES = HANDS.grooves;

/** The fingers' lines (no thumb, no toes): knuckle → joints → the tip (the last joint carried on by tip × its segment). */
export function fingerLines(digits, R = GROOVES) {
  const by = new Map();
  for (const j of digits ?? []) {
    if (!/^(index|middle|ring|little)/.test(j.digit)) continue;
    if (!by.has(j.digit)) by.set(j.digit, []);
    by.get(j.digit)[j.k] = j;
  }
  const out = [];
  for (const [id, js] of by) {
    const J = js.filter(Boolean);
    if (J.length < 2) continue;
    const pts = J.map((j) => j.at.slice());
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    pts.push([0, 1, 2].map((k) => b[k] + (b[k] - a[k]) * R.tip));
    out.push({ id, hand: J[0].parent, pts, r: J.reduce((s, j) => s + (j.r ?? 0.01), 0) / J.length });
  }
  return out;
}

/** Distance from p to a polyline, and how far along it (m from its first point) the nearest point lies. */
function toLine(p, pts) {
  let best = Infinity, along = 0, run = 0;
  for (let s = 0; s + 1 < pts.length; s++) {
    const a = pts[s], b = pts[s + 1];
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
    const l2 = ex * ex + ey * ey + ez * ez, l = Math.sqrt(l2);
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey + (p[2] - a[2]) * ez) / l2)) : 0;
    const d = Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t, p[2] - a[2] - ez * t);
    if (d < best) (best = d), (along = run + t * l);
    run += l;
  }
  return [best, along];
}

/** The mesh's mean edge length (m), from up to 2000 of its triangles. */
export function meanEdge(geo) {
  const P = geo?.attributes?.position?.array, I = geo?.index?.array;
  if (!P || !I || !I.length) return 0;
  const tris = I.length / 3, step = Math.max(1, Math.floor(tris / 2000));
  let s = 0, n = 0;
  for (let t = 0; t < tris; t += step)
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k] * 3, b = I[t * 3 + ((k + 1) % 3)] * 3;
      s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
      n++;
    }
  return n ? s / n : 0;
}

/**
 * The grooves between the fingers baked into the mesh's occlusion (aAO, in place; its array copied first, so a shared
 * one (the gloved and the bare hands share buffers) is not darkened twice): a vertex on a finger (within its radius + band
 * of the nearest finger's line, past its knuckle by from m) whose second nearest finger of the same hand is within width m
 * as near: × (1 − depth × closeness). A mesh whose edges average under coarse m: untouched (0).
 */
export function fingerGrooves(geo, digits, R = GROOVES) {
  if (!R || !geo?.attributes?.position || !geo.attributes.aAO) return 0;
  if (geo.userData?.grooves != null) return geo.userData.grooves;
  if (meanEdge(geo) < R.coarse) return (geo.userData ??= {}), (geo.userData.grooves = 0);
  const lines = fingerLines(digits, R);
  if (lines.length < 2) return 0;
  const P = geo.attributes.position.array, AO = geo.attributes.aAO;
  const ao = Float32Array.from(AO.array);
  const n = P.length / 3, p = [0, 0, 0];
  let dark = 0;
  for (let i = 0; i < n; i++) {
    p[0] = P[i * 3];
    p[1] = P[i * 3 + 1];
    p[2] = P[i * 3 + 2];
    let d1 = Infinity, a1 = 0, r1 = 0, h1 = null;
    for (const L of lines) {
      const [d, a] = toLine(p, L.pts);
      if (d < d1) (d1 = d), (a1 = a), (r1 = L.r), (h1 = L.hand);
    }
    // (the second nearest of the same hand: the lines of the other hand are far)
    if (!(d1 < r1 + R.band) || a1 < R.from || !h1) continue;
    let s2 = Infinity;
    for (const L of lines) {
      if (L.hand !== h1) continue;
      const d = toLine(p, L.pts)[0];
      if (d > d1 + 1e-9 && d < s2) s2 = d;
    }
    const gap = s2 - d1;
    if (!(gap < R.width)) continue;
    const k = 1 - gap / R.width;
    ao[i] *= 1 - R.depth * k * k * (3 - 2 * k);
    dark++;
  }
  geo.setAttribute ? geo.setAttribute('aAO', new AO.constructor(ao, 1)) : (geo.attributes.aAO = { array: ao, itemSize: 1, count: n });
  (geo.userData ??= {}).grooves = dark;
  return dark;
}
