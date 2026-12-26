import RULES from '../files/rules/seaCoast.json' with { type: 'json' };

/**
 * The coast's foam line and the swash far off (WP-COAST, AAA-13 (4) and (5); render/ocean.js draws them, numbers in
 * src/files/rules/seaCoast.json).
 *
 *  - The foam line where the sea meets the land was the depth map's per column depth under 5–15 cm: bilinear between a
 *    column at depth 0 (its top at the still level, a voxel's top) and its neighbours half a metre deeper, a square
 *    round every such column (the seaSpray causeway's rubble, the stones on its bed), the surf's lines in square
 *    rings round them. Now it is a distance: coastDistance gives each column the signed distance (m) to the
 *    waterline, the still level's contour over the ground's smoothed height (render/ocean.js groundElevation), its
 *    segments worked out cell by cell between the columns' centres (marching squares); read back bilinearly it is
 *    continuous across the columns and its zero follows the coast, not the voxel grid. The line is a band of it
 *    (coastFoamAt: its width by the waves, its edge ragged by noise, breathing with the swash).
 *  - The swash far off: the sea's mesh is a polar grid round the camera (render/ocean.js geoFor), its vertices
 *    oceanStep(r) m apart; a vertex past the swash's front sank under the sand, so where the triangles are coarse
 *    the sheet's edge was their straight edges (blocky far off). Where they are coarse (swashLod) the vertices just
 *    past the front are lifted over the sand instead (swashVertexY) and the front each pixel works out (it discards
 *    the water past it) is the edge; its finest ragged noise and the foam's lace fade to their mean as a pixel grows.
 */
export const COAST = RULES.coast;
export const COAST_FOAM = RULES.foam;
export const SWASH_FAR = RULES.swashFar;

/**
 * The signed distance (m, out to sea > 0, on the land < 0) to the waterline per column: from elev (the ground's
 * smoothed height over the still sea per column, < 0 under water), nx × nz columns h m wide. The waterline the zero
 * contour of elev read bilinearly between the columns' centres, its segments per cell (marching squares, the saddle
 * by the cell's middle); exact within COAST.reach m of it, ±COAST.range past (and where there is no coast).
 * out: a Float32Array(nx · nz) to fill.
 */
export function coastDistance(elev0, nx, nz, h, out = new Float32Array(nx * nz), range = COAST.range, reach = COAST.reach) {
  const n = nx * nz;
  const elev = coastSmooth(elev0, nx, nz, h);
  const best = out;
  for (let k = 0; k < n; k++) best[k] = range * range;
  const R = Math.ceil(reach / h) + 1;
  const seg = (ax, az, bx, bz, i0, j0) => {
    // (column centres within R of the cell: the distance to the segment, squared, in columns)
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz;
    for (let j = Math.max(0, j0 - R); j <= Math.min(nz - 1, j0 + R + 1); j++)
      for (let i = Math.max(0, i0 - R); i <= Math.min(nx - 1, i0 + R + 1); i++) {
        let t = L2 > 0 ? ((i - ax) * dx + (j - az) * dz) / L2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = i - (ax + t * dx), ez = j - (az + t * dz);
        const d2 = (ex * ex + ez * ez) * h * h;
        const k = i + nx * j;
        if (d2 < best[k]) best[k] = d2;
      }
  };
  const P = new Float64Array(8);
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = elev[i + nx * j], b = elev[i + 1 + nx * j], c = elev[i + 1 + nx * (j + 1)], d = elev[i + nx * (j + 1)];
      const wa = a < 0, wb = b < 0, wc = c < 0, wd = d < 0;
      if (wa === wb && wb === wc && wc === wd) continue;
      // the crossings on the cell's edges (a→b along x at j, b→c along z at i+1, d→c along x at j+1, a→d along z at i)
      let m = 0;
      if (wa !== wb) (P[m++] = i + a / (a - b)), (P[m++] = j);
      if (wb !== wc) (P[m++] = i + 1), (P[m++] = j + b / (b - c));
      if (wd !== wc) (P[m++] = i + d / (d - c)), (P[m++] = j + 1);
      if (wa !== wd) (P[m++] = i), (P[m++] = j + a / (a - d));
      if (m === 4) seg(P[0], P[1], P[2], P[3], i, j);
      else if (m === 8) {
        // a saddle: the cell's middle says which corners join (the bilinear's own)
        const mid = (a + b + c + d) / 4 < 0;
        if (mid === wa) seg(P[0], P[1], P[2], P[3], i, j), seg(P[4], P[5], P[6], P[7], i, j);
        else seg(P[0], P[1], P[6], P[7], i, j), seg(P[2], P[3], P[4], P[5], i, j);
      }
    }
  for (let k = 0; k < n; k++) {
    const d = Math.min(range, Math.sqrt(best[k]));
    best[k] = elev[k] < 0 ? d : -d;
  }
  return best;
}

let SMOOTH = null;
/**
 * The ground's height for the waterline (a scratch array, reused): elev clamped to ±COAST.clamp m (a wall's foot stays
 * where it is) and box-blurred COAST.blur m each way, twice (the steps a steep slope's voxels leave in the waterline:
 * the ground's own smoothing keeps a slope steeper than a terrace a voxel high as it is).
 */
function coastSmooth(elev, nx, nz, h) {
  const n = nx * nz;
  if (!SMOOTH || SMOOTH.length < 2 * n) SMOOTH = new Float32Array(2 * n);
  const A = SMOOTH.subarray(0, n), B = SMOOTH.subarray(n, 2 * n);
  const c = COAST.clamp, r = Math.max(1, Math.round(COAST.blur / h));
  for (let k = 0; k < n; k++) A[k] = Math.max(-c, Math.min(c, elev[k]));
  const pass = (src, dst, alongX) => {
    const len = alongX ? nx : nz, other = alongX ? nz : nx, st = alongX ? 1 : nx;
    for (let o = 0; o < other; o++) {
      const k0 = alongX ? nx * o : o;
      for (let i = 0; i < len; i++) {
        let s = 0, m = 0;
        for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) (s += src[k0 + st * j]), m++;
        dst[k0 + st * i] = s / m;
      }
    }
  };
  for (let it = 0; it < 2; it++) pass(A, B, true), pass(B, A, false);
  return A;
}

/** A field per column (nx × nz, h m) read as the GPU's linear filter does: bilinear between the columns' centres, clamped at the edge. */
export function bilinearAt(F, nx, nz, h, x, z) {
  const fx = Math.max(0, Math.min(nx - 1, x / h - 0.5)), fz = Math.max(0, Math.min(nz - 1, z / h - 0.5));
  const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz));
  const u = fx - i, v = fz - j;
  const k = i + nx * j;
  return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + nx] * (1 - u) + F[k + nx + 1] * u) * v;
}

/**
 * The foam line at a signed distance sd (m) from the waterline: Hs the sea's significant height, run 0..1 how far the
 * swash (or the beat where none runs) has it out, rag 0..1 the noise breaking its edge, beat -1..1 its strength's.
 * As oCoastFoam in COAST_GLSL.
 */
export function coastFoamAt(sd, Hs, run = 1, rag = 0.5, beat = 0) {
  const F = COAST_FOAM;
  const W = F.width + F.perHs * Hs;
  const w = W * (F.lo + (1 - F.lo) * run);
  const x = Math.max(0, sd + (rag - 0.5) * F.rag * W);
  const t = Math.max(0, Math.min(1, x / w));
  return (1 - t * t * (3 - 2 * t)) * (F.base + F.amp * beat);
}

/** The foam on the sea over the land (sd < 0 m): 0..1 of it left where the sheet is thick m over the ground's smoothed top. As oWashK. */
export function washK(thick, sd) {
  const a = sstep(0, COAST_FOAM.wash, thick), b = sstep(0, COAST_FOAM.washIn, -sd);
  return 1 + (a - 1) * b;
}

/** The ground's depth under the still sea for the foam and the colour (m): the smoothed ground's (-elev) in the shallows, the depth map's deeper. */
export function foamDepth(dep, elev) {
  const [a, b] = COAST_FOAM.shallow;
  const t = Math.max(0, Math.min(1, (dep - a) / (b - a)));
  const s = t * t * (3 - 2 * t);
  return Math.max(-elev, 0) * (1 - s) + dep * s;
}

/** The sea's mesh's layout for the shader (render/ocean.js geoFor): [inner (m), rings, segments, ln(R / inner)]. */
export const seaGrid = (inner, rings, segs, R) => [inner, rings, segs, Math.log(Math.max(R, inner * 1.0001) / inner)];
/** How far apart (m) the sea's mesh's vertices are r m from its middle: the larger of its rings' step and its segments'. As oGridStep. */
export function oceanStep(r, grid) {
  const [inner, rings, segs, lnR] = grid;
  const radial = r < inner ? inner / (0.6 * rings) : (r * lnR) / (0.4 * rings);
  return Math.max(radial, (2 * Math.PI * r) / segs);
}
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How far the swash's far form has taken over (0..1) at a mesh spacing of sp m. */
export const swashLod = (sp) => sstep(SWASH_FAR.lod[0], SWASH_FAR.lod[1], sp);
/**
 * A swash vertex's height over the still sea (m): y as the near form has it (render/ocean.js oSwash: under the sand past
 * the front), e the ground's, s = front - e (< 0 past the front), sp the mesh's spacing there. Far off, a vertex within
 * the band past the front is lifted over the sand (the pixels then cut the edge); the rest as before.
 */
export function swashVertexY(y, e, s, sp) {
  const F = SWASH_FAR;
  const lod = swashLod(sp);
  if (lod <= 0 || e <= -0.42 || s < -Math.max(F.bandMin, F.band * sp)) return y;
  const lifted = Math.max(y, e + Math.max(F.liftMin, F.lift * sp));
  return y + (lifted - y) * lod;
}

const f3 = (v) => Number(v).toFixed(3);
/**
 * GLSL (after the ocean's oNoise, oSkirtUv and uniforms; render/ocean.js): oCoast(xz) the signed distance (m) to the
 * waterline, oCoastFoam(xz, sd, run, beat) the foam line, oFoamDepth(dep, e), oGridStep(r) the mesh's spacing,
 * oSwashFar(y, e, s, sp) a swash vertex's height (as swashVertexY).
 */
export const COAST_GLSL = /* glsl */ `
// (after SHORE_GLSL: the coast's distance is the shore's texture's fourth channel, render/oceanShore.js ShoreField)
uniform float uCoastOn;
uniform vec4 uSeaGrid;
float oCoast(vec2 xz) {
  vec2 uv = oSkirtUv((xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy));
  if (uCoastOn < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return ${f3(COAST.range)};
  return clamp(texture2D(uShoreTex, uv).a, -${f3(COAST.range)}, ${f3(COAST.range)});
}
// the white line where the sea meets the land: a band of the distance, its edge ragged, breathing with the waves
float oCoastFoam(vec2 xz, float sd, float run, float beat) {
  float W = ${f3(COAST_FOAM.width)} + ${f3(COAST_FOAM.perHs)} * uHs;
  float w = W * (${f3(COAST_FOAM.lo)} + ${f3(1 - COAST_FOAM.lo)} * run);
  float rag = oNoise(xz * ${f3(COAST_FOAM.ragScale)} + 7.3) * 0.65 + oNoise(xz * ${f3(COAST_FOAM.ragScale * 3.1)} - uTime * 0.2) * 0.35;
  float x = max(0.0, sd + (rag - 0.5) * ${f3(COAST_FOAM.rag)} * W);
  return (1.0 - smoothstep(0.0, w, x)) * (${f3(COAST_FOAM.base)} + ${f3(COAST_FOAM.amp)} * beat);
}
// the foam on the sea over the land (sd < 0): thinning out to nothing where the sheet is thin over the ground (washK)
float oWashK(float thick, float sd) {
  return mix(1.0, smoothstep(0.0, ${f3(COAST_FOAM.wash)}, thick), smoothstep(0.0, ${f3(COAST_FOAM.washIn)}, -sd));
}
float oFoamDepth(float dep, float e) {
  return mix(max(-e, 0.0), dep, smoothstep(${f3(COAST_FOAM.shallow[0])}, ${f3(COAST_FOAM.shallow[1])}, dep));
}
// the sea's mesh's spacing (m) r m from its middle (render/coastFoam.js oceanStep)
float oGridStep(float r) {
  float radial = r < uSeaGrid.x ? uSeaGrid.x / (0.6 * uSeaGrid.y) : r * uSeaGrid.w / (0.4 * uSeaGrid.y);
  return max(radial, 6.2831853 * r / max(uSeaGrid.z, 1.0));
}
// a swash vertex far off: just past the front lifted over the sand, the pixels cut the edge (swashVertexY)
float oSwashFar(float y, float e, float s, float sp) {
  float lod = smoothstep(${f3(SWASH_FAR.lod[0])}, ${f3(SWASH_FAR.lod[1])}, sp);
  if (lod <= 0.0 || e <= -0.42 || s < -max(${f3(SWASH_FAR.bandMin)}, ${f3(SWASH_FAR.band)} * sp)) return y;
  return mix(y, max(y, e + max(${f3(SWASH_FAR.liftMin)}, ${f3(SWASH_FAR.lift)} * sp)), lod);
}
`;
