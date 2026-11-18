/**
 * Weather zones (PLAN2 E, models/weatherZone.js): the weather at a point, the world's with the zones
 * over it blended in; the rain per ground column (w.rainField, mm/h) that the wetting and the
 * puddles use (sim/simulation.js applyWater, sim/rainPuddles.js), kept while nothing changes.
 * w.weatherZones: [{ params, c (its middle), across (its width's direction) }].
 */
const KEYS = ['rain', 'fog', 'windSpeed'];

/** How much zone Z holds at (x, z): 1 inside, 0 outside its edge, smooth between. */
export function zoneWeight(Z, x, z) {
  const p = Z.params;
  const dx = x - Z.c[0], dz = z - Z.c[2];
  const u = dx * Z.across[0] + dz * Z.across[2];
  const v = -dx * Z.across[2] + dz * Z.across[0];
  const rx = p.width / 2, rz = p.depth / 2;
  const d = Math.hypot(u / rx, v / rz); // 1 on its outline
  const e = Math.max(0.01, p.edge / Math.min(rx, rz));
  const t = (d - (1 - e)) / e; // 0 at the edge's inner line, 1 at the outline
  if (t <= 0) return 1;
  if (t >= 1) return 0;
  return 1 - t * t * (3 - 2 * t);
}

/** The weather at (x, z): a copy of the world's with the zones' settings blended in. */
export function weatherAt(w, weather, x, z) {
  const out = { ...weather };
  for (const Z of w.weatherZones ?? []) {
    const f = zoneWeight(Z, x, z);
    if (f <= 0) continue;
    for (const k of KEYS) {
      const v = Z.params[k];
      if (v == null || v < 0) continue;
      out[k] = (out[k] ?? 0) + (v - (out[k] ?? 0)) * f;
    }
  }
  return out;
}

/** The rain falling on each ground column (mm/h): the zones' over the world's (null: no zones rain). */
export function rainField(w, weather) {
  const Z = (w.weatherZones ?? []).filter((q) => q.params.rain >= 0);
  if (!Z.length) return null;
  const key = `${weather.rain ?? 0}|${Z.map((q) => q.params.rain + ',' + q.c + ',' + q.params.width + ',' + q.params.depth + ',' + q.params.edge).join(';')}`;
  if (w.rainField && w.rainFieldKey === key) return w.rainField;
  const { nx, nz, h } = w;
  const f = w.rainField?.length === nx * nz ? w.rainField : new Float32Array(nx * nz);
  const g = weather.rain ?? 0;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      let r = g;
      for (const q of Z) {
        const k = zoneWeight(q, (cx + 0.5) * h, (cz + 0.5) * h);
        if (k > 0) r += (q.params.rain - r) * k;
      }
      f[cx + nx * cz] = r;
    }
  w.rainField = f;
  w.rainFieldKey = key;
  w.rainMax = f.reduce((a, b) => Math.max(a, b), 0);
  return f;
}
