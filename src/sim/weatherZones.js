/**
 * Weather zones (PLAN2 E, library/models/weatherZone.json): the weather at a point, the world's with the zones
 * over it blended in; the rain per ground column (w.rainField, mm/h) that the wetting and the
 * puddles use (sim/simulation.js applyWater, sim/rainPuddles.js), kept while nothing changes.
 * w.weatherZones: [{ params, c (its middle), across (its width's direction) }].
 */
const KEYS = ['rain', 'hail', 'hailSize', 'fog', 'windSpeed', 'ambient'];
/** A zone's setting by the weather's name (its temperature is the weather's ambient); unset: null. */
const zoneValue = (Z, k) => (k === 'ambient' ? (Z.params.temperature > -90 ? Z.params.temperature : null) : Z.params[k] >= 0 ? Z.params[k] : null);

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
      const v = zoneValue(Z, k);
      if (v == null) continue;
      out[k] = (out[k] ?? 0) + (v - (out[k] ?? 0)) * f;
    }
  }
  return out;
}

/**
 * What falls on each ground column (mm/h of water: rain, or snow where it is cold enough): the
 * zones' over the world's; and with it w.zoneDT, how much warmer a column's air is than the world's
 * (°C, a zone's temperature blended in: null if no zone has one). null: no zone changes either.
 */
export function rainField(w, weather) {
  const Z = (w.weatherZones ?? []).filter((q) => q.params.rain >= 0 || q.params.temperature > -90);
  if (!Z.length) return null;
  const key = `${weather.rain ?? 0}|${weather.ambient}|${Z.map((q) => q.params.rain + ',' + q.params.temperature + ',' + q.c + ',' + q.params.width + ',' + q.params.depth + ',' + q.params.edge).join(';')}`;
  if (w.rainField && w.rainFieldKey === key) return w.rainField;
  const { nx, nz, h } = w;
  const f = w.rainField?.length === nx * nz ? w.rainField : new Float32Array(nx * nz);
  const g = weather.rain ?? 0, T0 = weather.ambient ?? 15;
  const hot = Z.some((q) => q.params.temperature > -90);
  const dT = hot ? (w.zoneDT?.length === nx * nz ? w.zoneDT : new Float32Array(nx * nz)) : null;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      let r = g, T = T0;
      for (const q of Z) {
        const k = zoneWeight(q, (cx + 0.5) * h, (cz + 0.5) * h);
        if (k <= 0) continue;
        if (q.params.rain >= 0) r += (q.params.rain - r) * k;
        if (q.params.temperature > -90) T += (q.params.temperature - T) * k;
      }
      f[cx + nx * cz] = r;
      if (dT) dT[cx + nx * cz] = T - T0;
    }
  w.zoneDT = dT;
  w.rainField = f;
  w.rainFieldKey = key;
  w.rainMax = f.reduce((a, b) => Math.max(a, b), 0);
  return f;
}
