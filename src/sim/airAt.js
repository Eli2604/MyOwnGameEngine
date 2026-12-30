import { addShakeAir } from './shake.js';
import { windProfile } from './wind.js';
import { wingCarried } from './wingAir.js';
import { addVortexAir } from './wingVortexAir.js';
/**
 * The air at a point (world coordinates, metres): what a small thing there feels.
 *
 * The velocity is interpolated (trilinear) between the air cells' centres, so it varies
 * smoothly as a flame, a web or a cloud moves through the grid; the gas temperature and the
 * oxygen are those of the cell the point is in. Fans and wind hoses are in the grid's velocity
 * already (sim/stirrers.js stirAir adds them), and so is the wind through doorways where the
 * world has its pressure solve (sim/airPressure.js), and the flyers' wing beats in the awake cells
 * under them (sim/wingAir.js: their push not added again here), and their trailing vortices where
 * they are written in (sim/wingVortex.js; added here where they are not).
 *
 * `out` (optional) is filled and returned: { vx, vy, vz, speed, T, o2, inside }. Outside the
 * grid: still air at the ambient temperature (`inside` false).
 */
export function airAt(w, p, out = {}) {
  const { anx, any, anz, ah, vx, vy, vz } = w;
  // cell coordinates with the cells' centres on whole numbers
  let gx = p[0] / ah - 0.5;
  let gy = p[1] / ah - 0.5;
  let gz = p[2] / ah - 0.5;
  const inside = gx > -0.5 && gy > -0.5 && gz > -0.5 && gx < anx - 0.5 && gy < any - 0.5 && gz < anz - 0.5;
  out.inside = inside;
  if (!inside) {
    out.vx = out.vy = out.vz = out.speed = 0;
    out.T = w.ambient ?? 20;
    out.o2 = w.o2Out ?? 0.232;
    if (w.shake) addShakeAir(w, p, out); // (a rotor's wash, a jet's wake, a blast's wind: sim/shake.js)
    if (w.vortex?.box) addVortexAir(w, p, out); // (a flyer's trailing vortices: sim/wingVortex.js)
    return out;
  }
  gx = gx < 0 ? 0 : gx > anx - 1 ? anx - 1 : gx;
  gy = gy < 0 ? 0 : gy > any - 1 ? any - 1 : gy;
  gz = gz < 0 ? 0 : gz > anz - 1 ? anz - 1 : gz;
  const x0 = Math.min(anx - 1, gx | 0);
  const y0 = Math.min(any - 1, gy | 0);
  const z0 = Math.min(anz - 1, gz | 0);
  const fx = gx - x0;
  const fy = gy - y0;
  const fz = gz - z0;
  const dx = x0 + 1 < anx ? 1 : 0;
  const dy = y0 + 1 < any ? anx : 0;
  const dz = z0 + 1 < anz ? anx * any : 0;
  const i0 = x0 + anx * (y0 + any * z0);
  const w0 = (1 - fx) * (1 - fy) * (1 - fz);
  const w1 = fx * (1 - fy) * (1 - fz);
  const w2 = (1 - fx) * fy * (1 - fz);
  const w3 = fx * fy * (1 - fz);
  const w4 = (1 - fx) * (1 - fy) * fz;
  const w5 = fx * (1 - fy) * fz;
  const w6 = (1 - fx) * fy * fz;
  const w7 = fx * fy * fz;
  const lerp = (f) =>
    f[i0] * w0 + f[i0 + dx] * w1 + f[i0 + dy] * w2 + f[i0 + dx + dy] * w3 + f[i0 + dz] * w4 + f[i0 + dx + dz] * w5 + f[i0 + dy + dz] * w6 + f[i0 + dx + dy + dz] * w7;
  out.vx = lerp(vx);
  out.vy = lerp(vy);
  out.vz = lerp(vz);
  out.speed = Math.hypot(out.vx, out.vy, out.vz);
  const a = Math.floor(p[0] / ah) + anx * (Math.floor(p[1] / ah) + any * Math.floor(p[2] / ah));
  out.T = w.airT[a];
  out.o2 = w.o2[a];
  // a cell asleep (sim/activity.js: nothing doing there) keeps no velocity of its own: the weather's
  // wind as the air model lays it on (sheltered under a roof, by height); with the pressure solve
  // a sleeping cell has its wind already (sim/air.js)
  if (w.airAwake && !w.airAwake[a] && !w.airPressure && w.windNow) {
    const sh = w.shelter ? w.shelter[a] : 1;
    const open = 1 - (w.occ[a] ?? 0);
    const prof = windProfile(p[1]);
    out.vx = w.windNow[0] * prof * sh * open * open;
    out.vy = 0;
    out.vz = w.windNow[1] * prof * sh * open * open;
    out.speed = Math.hypot(out.vx, out.vz);
  }
  // (and the field's push where something is shaking: a rotor's wash, a jet's wake, a blast's wind: sim/shake.js;
  // the wings' push not where the cell has it written in already: sim/wingAir.js)
  if (w.shake) addShakeAir(w, p, out, w.wingAir && wingCarried(w, a) ? 'wing' : null);
  // (the flyers' trailing vortices, those not written into this cell already: sim/wingVortex.js)
  if (w.vortex?.box) addVortexAir(w, p, out, a);
  return out;
}
