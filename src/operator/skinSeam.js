import SKIN from '../files/rules/skin.json' with { type: 'json' };

/**
 * The chest's seam (WP-SKIN8, AAA-2; docs/engine/people/hair-and-faces.md "The chest's seam"): the ICT head's neck goes into
 * the body at the neck's foot (operator/ictHead.js NECK_FOOT, fitNeckToBody, seamSkin), two meshes whose skins are drawn by
 * the same program (garment.js skinSurf: the same tone, the same noise on the same rest places, the same roughness) but
 * with what each mesh baked for itself: the head's normals from its own triangles (the neck's foot upright where the chest
 * slopes forward and the trapezius up), its curvature and thinness baked at its open edge (operator/skinA6.js bakeSkin: a
 * boundary's curvature high, so the pre-integrated table's red was brighter along the line), its occlusion one number for
 * the whole skin where the body's is baked. So a line across the upper chest and the shoulders where they meet.
 *
 * seamShade eases each of the head's skin vertices near the foot to the body's nearest skin vertex: its normal, its
 * curvature and thinness (aCurv) and its occlusion (aAO), all of it at or below the body's top there (the top by angle, as
 * seamSkin's: higher where the body goes on up round the neck), none skin.json seam.band above it, and only within
 * seam.reach of the body (a vertex further off the body is not at the seam), and never near the body's own neck where the
 * head covers it (skin above the top by seam.neckOver within seam.neckR of the neck's axis: the bare body under clothes).
 * Only normals, aCurv and aAO change: never a position, a skin weight or the index. Both drawing paths read the same geometry.
 *
 *   seamShade(P, N, C, AO, skinEnd, body, o) → how many vertices it changed
 *     P, N the head's rest positions and normals (figure space; N changed in place, unit), C its aCurv (2 a vertex, changed;
 *     null: left), AO its aAO (changed; null: left), skinEnd its skin's vertices [0, skinEnd); body { pos, N, curv, ao,
 *     keep(i), id (its parts: only skinId's, the bare skin, taken) } (curv, ao optional: a body without them gives the table's fallback curvature, 0 thinness, and keeps the
 *     head's occlusion); o { top (the neck's foot, m), prof (the trunk's bodyProfile: its top by angle), skinId, S (skin.json seam) }
 */
export const SEAM = SKIN.seam;

const sm01 = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function seamShade(P, N, C, AO, skinEnd, body, { top, prof = null, skinId = 1, S = SEAM } = {}) {
  if (!body?.pos || !body.N || !(S?.band > 0)) return 0;
  // (the top by angle: the body's highest row there, never under the foot's: as ictHead.js seamSkin)
  const tops = new Float32Array(prof?.nA ?? 1).fill(top);
  if (prof)
    for (let a = 0; a < prof.nA; a++)
      for (let j = prof.nY - 1; j >= 0; j--)
        if (prof.R[j * prof.nA + a] >= 0) {
          tops[a] = Math.max(top, prof.y0 + j * prof.dy);
          break;
        }
  const topAt = (x, z) => (prof ? tops[Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * prof.nA) % prof.nA] : top);
  const y1 = Math.max(...tops) + S.band;
  // (the body's skin vertices near the foot in cells of reach)
  // (the body's own neck under the head's, the bare body under clothes': skin above the top within neckR of the neck's axis.
  // The head covers it, so no seam is seen there; a head vertex near it is left as baked: its normal is what the neck's
  // cover is measured along, test/neckSeam.test.js)
  const B = body.pos, BN = body.N, cell = Math.max(0.005, S.reach), grid = new Map(), neck = new Map();
  const ix = (v) => Math.floor(v / cell) + 512;
  const key = (a, b, c) => a * 1048576 + b * 1024 + c;
  for (let j = 0; j < B.length / 3; j++) {
    const y = B[j * 3 + 1];
    if (y < top - 0.15 || (body.keep && !body.keep(j)) || (body.id && Math.round(body.id[j]) !== skinId)) continue;
    const k = key(ix(B[j * 3]), ix(y), ix(B[j * 3 + 2]));
    if (y > top + S.neckOver && Math.hypot(B[j * 3], B[j * 3 + 2]) < S.neckR) {
      if (!neck.has(k)) neck.set(k, true);
      continue;
    }
    if (y > y1 + cell) continue;
    const c = grid.get(k);
    c ? c.push(j) : grid.set(k, [j]);
  }
  if (!grid.size) return 0;
  const r2 = S.reach * S.reach, fb = SKIN.preIntegrated.fallback;
  let moved = 0;
  for (let i = 0; i < skinEnd; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (y >= y1) continue;
    const wy = 1 - sm01((y - topAt(x, z)) / S.band);
    if (wy <= 0) continue;
    let best = -1, bd = r2;
    const cx = ix(x), cy = ix(y), cz = ix(z);
    // (the body's own neck within a cell of it: covered by the head, left as baked)
    let covered = false;
    for (let a = -1; a <= 1 && !covered; a++) for (let b = -1; b <= 1 && !covered; b++) for (let c = -1; c <= 1 && !covered; c++) covered = neck.has(key(cx + a, cy + b, cz + c));
    if (covered) continue;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const j of grid.get(key(cx + a, cy + b, cz + c)) ?? []) {
            const d = (B[j * 3] - x) ** 2 + (B[j * 3 + 1] - y) ** 2 + (B[j * 3 + 2] - z) ** 2;
            if (d < bd) (bd = d), (best = j);
          }
    if (best < 0) continue;
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], bx = BN[best * 3], by = BN[best * 3 + 1], bz = BN[best * 3 + 2];
    // (a body normal facing away from the head's (its inside, a fold): not this seam's)
    if (nx * bx + ny * by + nz * bz < S.facing) continue;
    // (nearer the body, more of it: whole within reach × near, none at reach)
    const w = wy * (1 - sm01((Math.sqrt(bd) - S.reach * S.near) / (S.reach * (1 - S.near))));
    if (w <= 0) continue;
    const wn = w * S.normal;
    const mx = nx + (bx - nx) * wn, my = ny + (by - ny) * wn, mz = nz + (bz - nz) * wn, l = Math.hypot(mx, my, mz) || 1;
    N[i * 3] = mx / l;
    N[i * 3 + 1] = my / l;
    N[i * 3 + 2] = mz / l;
    if (C) {
      const bc = body.curv ? body.curv[best * 2] : fb, bt = body.curv ? body.curv[best * 2 + 1] : 0, wc = w * S.curv;
      C[i * 2] += ((bc > 0 ? bc : fb) - C[i * 2]) * wc;
      C[i * 2 + 1] += (bt - C[i * 2 + 1]) * wc;
    }
    if (AO && body.ao) AO[i] += (body.ao[best] - AO[i]) * w * S.ao;
    moved++;
  }
  return moved;
}
