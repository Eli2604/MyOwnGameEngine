import * as THREE from 'three';

/**
 * The road's film drawn (sim/roadIce.js: per column open to the sky its water, ice and hoar frost),
 * on the world's smooth surface (render/worldSurface.js, render/pbr.js voxel main: a hook at its end):
 *
 *  - wet: darker (the pores full of water), glossy, the sky and the lights in it; on the finer tiers
 *    the water stands in the hollows first (smooth there: a mirror);
 *  - black ice: a thin glaze over the road, almost unseen: a little darker and bluer, smoother still
 *    than wet (the texture's relief filled), a mirror's sheen; freezing rain's glaze paler, thicker;
 *  - hoar frost: white crystals on the high points of the surface, most along the road's edges (by
 *    a verge, a parapet: where the cold air lies and nothing drives), glinting in the low sun on ultra.
 *
 * One texture of the field (RGBA float, a texel per column or per k × k on a big world): R water (mm),
 * G ice (mm; < 0 a glaze), B frost (mm, × its edge weight), A the top's height (m: drawn only on the
 * up-facing surface at it, not on a car's roof over it or a wall's side). Copied over when the field
 * changes, at most a few times a second. Quality (render/quality.js roadIce): 0 none, 1 the tints and
 * gloss, 2 the pools in the hollows and the frost's crystals and a ragged edge to the texels, 3 the
 * frost's glints.
 *
 *   roadIceTexels(w, R, k, out, edge)   the texture's data (for the tests)
 *   frostEdges(w, R)                    per column: 1 by an edge, 0 in the open road
 *   ROAD_ICE_HEAD / ROAD_ICE_BODY       the shader's (pbr.js injectPBR hook)
 *   new RoadIceLayer().update(world, quality, group) → its uniforms (worldSurface's)
 */
export const ROAD_ICE_UNIFORMS = () => ({
  uRoadIce: { value: null },
  uRoadIceMap: { value: new THREE.Vector4(0, 0, 1, 0.3) }, // x, z of the field's corner (world), 1 / a texel's size (m), the height tolerance (m)
  uRoadIceSize: { value: new THREE.Vector2(1, 1) },
  uRoadIceQ: { value: 0 },
});

/** The largest texture (texels) the field gets: a big world is drawn at k × k columns a texel. */
export const ROAD_ICE_MAX = 262144;

/** Per column of R: how much it is by an edge (1) or in the open (0): a column with no top, or a top a step up or down, within ~0.75 m. */
export function frostEdges(w, R) {
  const { nx, nz, h } = w;
  const top = R.top;
  const r = Math.max(1, Math.round(0.75 / h));
  const yOf = (c) => (top[c] < 0 ? -1 : Math.floor(top[c] / nx) % w.ny);
  const ys = new Int16Array(nx * nz);
  for (let c = 0; c < nx * nz; c++) ys[c] = yOf(c);
  const e = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const c = x + nx * z;
      const y = ys[c];
      if (y < 0) continue;
      let d = Infinity;
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const a = x + dx, b = z + dz;
          if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
          const y2 = ys[a + nx * b];
          if (y2 < 0 || Math.abs(y2 - y) > 1) d = Math.min(d, Math.hypot(dx, dz));
        }
      e[c] = d === Infinity ? 0 : Math.max(0, 1 - (d - 1) / r);
    }
  return e;
}

/**
 * The texture's data: out (Float32Array, 4 a texel) for k × k columns a texel, each its water, ice
 * (− a glaze), frost (× 0.45 + 0.55 edge) and its top's height; a texel with no top, or under snow
 * lying (sim/snow.js), none: height -1e4.
 */
export function roadIceTexels(w, R, k, out, edge = null) {
  const { nx, nz, ny, h } = w;
  const tx = Math.ceil(nx / k), tz = Math.ceil(nz / k);
  for (let j = 0; j < tx * tz; j++) {
    out[j * 4] = out[j * 4 + 1] = out[j * 4 + 2] = 0;
    out[j * 4 + 3] = -1e4;
  }
  // (where snow lies, the snow is what is seen: render/snow.js; the film under it is not drawn)
  const S = w.snow;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const c = x + nx * z;
      const i = R.top[c];
      if (i < 0) continue;
      if (S && S.depth[x * S.k + (S.k >> 1) + S.sx * (z * S.k + (S.k >> 1))] > 0.01) continue;
      const j = (Math.floor(x / k) + tx * Math.floor(z / k)) * 4;
      const y = ((Math.floor(i / nx) % ny) + 1) * h;
      // (k > 1: the texel the most of its columns say, the highest top)
      out[j] = Math.max(out[j], R.water[c]);
      const ice = R.ice[c];
      if (ice > Math.abs(out[j + 1])) out[j + 1] = R.glaze[c] ? -ice : ice;
      out[j + 2] = Math.max(out[j + 2], R.frost[c] * (edge ? 0.45 + 0.55 * edge[c] : 1));
      out[j + 3] = Math.max(out[j + 3], y);
    }
  return { tx, tz };
}

/** The shader's declarations and its function (before pbrMain). vPbrP: the fragment's world point. */
export const ROAD_ICE_HEAD = /* glsl */ `
uniform sampler2D uRoadIce;
uniform vec4 uRoadIceMap;
uniform vec2 uRoadIceSize;
uniform float uRoadIceQ;
float riHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void pbrRoadIce(inout PbrS s, vec3 nw) {
  if (uRoadIceQ < 0.5 || nw.y < 0.6) return;
  vec2 q = (vPbrP.xz - uRoadIceMap.xy) * uRoadIceMap.z;
  // (a ragged edge to the film, not the texels' squares)
  if (uRoadIceQ > 1.5) q += (vec2(pbrVN(vPbrP.xz * 2.3), pbrVN(vPbrP.xz * 2.3 + 17.0)) - 0.5) * 0.9;
  ivec2 t = ivec2(floor(q));
  if (t.x < 0 || t.y < 0 || t.x >= int(uRoadIceSize.x) || t.y >= int(uRoadIceSize.y)) return;
  vec4 F = texelFetch(uRoadIce, t, 0);
  if (abs(vPbrP.y - F.a) > uRoadIceMap.w) return;
  float ice = abs(F.g);
  if (F.r + ice + F.b < 0.004) return;
  // wet: the pores full (darker), a film over it (glossy); in the hollows first, standing there
  float wk = smoothstep(0.01, 0.2, F.r);
  float pool = uRoadIceQ > 1.5 ? smoothstep(0.55, 0.85, wk * (0.75 + (0.5 - s.h) * 1.4) + 0.25 * (pbrVN(vPbrP.xz * 0.9) - 0.5)) : 0.0;
  // (dark and a little richer, the pores full; a film over the texture's grain, so the sky shows in
  // it at a slant; the pools a mirror. It was 0.58 × and roughness 0.13: it read as dry, matte)
  s.a = mix(s.a, pow(s.a, vec3(1.25)) * 0.62, wk) * mix(1.0, 0.72, wk) * (1.0 - 0.15 * pool);
  s.r = mix(s.r, 0.09, wk) * (1.0 - 0.75 * pool);
  s.n = normalize(mix(s.n, nw, max(0.7 * wk, pool)));
  // ice: black ice a glaze hardly seen (a little darker and bluer, smoother than wet); a glaze of
  // freezing rain paler and thicker
  float ik = smoothstep(0.02, 0.25, ice);
  float gz = F.g < 0.0 ? 1.0 : 0.0;
  s.a *= mix(vec3(1.0), mix(vec3(0.62, 0.67, 0.75), vec3(0.92, 0.95, 1.0), gz), ik);
  s.r = mix(s.r, mix(0.03, 0.06, gz), ik);
  s.n = normalize(mix(s.n, nw, (0.9 + 0.1 * gz) * ik));
  // hoar frost: white crystals on the high points, most along the edges (B carries the edge weight)
  float fk = smoothstep(0.004, 0.1, F.b);
  if (fk > 0.01) {
    float grain = uRoadIceQ > 1.5 ? riHash(floor(vPbrP.xz * 90.0)) : 0.5;
    float cov = fk * smoothstep(0.3, 0.8, 0.55 * s.h + 0.35 * pbrVN(vPbrP.xz * 7.0) + 0.3 * grain + 0.3 * fk);
    s.a = mix(s.a, vec3(0.86, 0.89, 0.94), cov);
    s.r = mix(s.r, 0.7, cov);
    s.n = normalize(mix(s.n, nw, 0.4 * cov));
    if (uRoadIceQ > 2.5) s.r = max(0.06, s.r - 0.55 * cov * step(0.97, riHash(floor(vPbrP.xz * 160.0) + 3.1)));
  }
}
`;
export const ROAD_ICE_BODY = 'pbrRoadIce(s, nw);';

/** The texture of a world's road ice, kept up to date (worldSurface's uniforms). */
export class RoadIceLayer {
  constructor(uniforms) {
    this.U = uniforms;
    this.field = null;
    this.version = -1;
    this.geom = -1;
    this.last = -1;
  }

  drop() {
    this.tex?.dispose();
    this.tex = null;
    this.field = null;
    this.U.uRoadIce.value = null;
    this.U.uRoadIceQ.value = 0;
  }

  /** Each frame: the field copied over when it changed (≤ 4 a second), the uniforms set. q: quality (0..3); group: the surface's (its place's offset). */
  update(w, q, group = null, now = performance.now()) {
    const R = w?.roadIce;
    if (!R || !q) {
      if (this.tex) this.drop();
      this.U.uRoadIceQ.value = 0;
      return;
    }
    if (R !== this.field) {
      this.drop();
      this.field = R;
      this.k = Math.max(1, Math.ceil(Math.sqrt((w.nx * w.nz) / ROAD_ICE_MAX)));
      this.tx = Math.ceil(w.nx / this.k);
      this.tz = Math.ceil(w.nz / this.k);
      this.data = new Float32Array(this.tx * this.tz * 4);
      this.tex = new THREE.DataTexture(this.data, this.tx, this.tz, THREE.RGBAFormat, THREE.FloatType);
      this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
      this.U.uRoadIce.value = this.tex;
      this.U.uRoadIceSize.value.set(this.tx, this.tz);
      this.version = this.geom = -1;
    }
    if (R.seenGeom !== this.geom) {
      this.edge = frostEdges(w, R);
      this.geom = R.seenGeom;
      this.version = -1;
    }
    const sv = w.snow?.version ?? 0;
    if ((R.version !== this.version || sv !== this.snowV) && (now - this.last > 250 || this.version < 0)) {
      roadIceTexels(w, R, this.k, this.data, this.edge);
      this.tex.needsUpdate = true;
      this.version = R.version;
      this.snowV = sv;
      this.last = now;
    }
    const o = group ? group.matrixWorld.elements : null;
    this.U.uRoadIceMap.value.set(o ? o[12] : 0, o ? o[14] : 0, 1 / (this.k * w.h), Math.max(0.3, w.h * 1.2));
    this.U.uRoadIceQ.value = q;
  }
}
