/**
 * Air grid physics: gas temperature, buoyant + wind driven flow, transport of
 * smoke and steam, flames, and a blurred radiation field.
 *
 * The air grid is coarser than the voxel grid (2x2x2 voxels per cell).
 */

import { O2_AIR } from './world.js';
import { conserveO2 } from './oxygen.js';
import { stirAir } from './stirrers.js';
import { stirWingAir } from './wingAir.js';
import { stirVortexAir } from './wingVortexAir.js';
import { applyDrag } from './bodyAir.js';
import { stepWindPressure } from './airPressure.js';
import { windProfile } from './wind.js';
import { stepGas } from './gas.js';
import { zoneAirVelocity } from './timeZones.js';

const CP_AIR = 1005;
const MAX_AIR_T = 1250;
export const FLAME_TAU = 0.5; // s, burn-out time of released fuel gas
export const FLAME_REF = 1.5e5; // J/m³ of burning gas that makes a cell fully flame
export const FLAME_TEMP = 1100; // °C, gas temperature inside a flame
const CEILING_JET = 0.006; // m/s per K across 2 cells, hot layer spreading under a ceiling
const ENTRAIN = 0.0005;
const FILL = 0.004; // m/s per K: descent of a smoke layer collecting under a ceiling // m/s per K of temperature difference across 2 cells
// The blurred field ignores shadowing by solids; this accounts for the part
// of the emission that is re-absorbed inside the burning object itself.
const RAD_VIEW = 0.55;

/** Radius (cells) of the radiation blur and the gain that turns blurred power into irradiance. */
export function radiationGain(w) {
  const r = radiusCells(w);
  // Two passes of a box blur of radius r give a triangular 1D kernel:
  // k(d) = (2r+1-|d|)/(2r+1)^2. Calibrate so that, at distance r cells from
  // a point source P, irradiance equals P / (4π d²).
  const s = 2 * r + 1;
  const k0 = s / (s * s);
  const kr = (s - r) / (s * s);
  const kAt = kr * k0 * k0;
  const d = r * w.ah;
  return RAD_VIEW / (4 * Math.PI * d * d * kAt);
}

function radiusCells(w) {
  return Math.max(1, Math.min(4, Math.round(0.6 / w.ah)));
}

export function blurRadiation(w, gain) {
  const r = radiusCells(w);
  const { anx, any, anz } = w;
  const f = w.radField;
  const b = w.tmpA;
  const src = w.radSrc;
  // only round what radiates (two passes spread it 2r cells): most of the time nothing does
  let x0 = anx, x1 = -1, y0 = any, y1 = -1, z0 = anz, z1 = -1;
  for (let a = 0; a < src.length; a++) {
    if (src[a] === 0) continue;
    const x = a % anx;
    const yz = (a - x) / anx;
    const y = yz % any;
    const z = (yz - y) / any;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (x1 < 0) {
    if (!w.radFieldZero) f.fill(0);
    w.radFieldZero = true;
    return;
  }
  w.radFieldZero = false;
  const B = [Math.max(0, x0 - 2 * r), Math.min(anx - 1, x1 + 2 * r), Math.max(0, y0 - 2 * r), Math.min(any - 1, y1 + 2 * r), Math.max(0, z0 - 2 * r), Math.min(anz - 1, z1 + 2 * r)];
  f.set(src);
  b.fill(0);
  for (let pass = 0; pass < 2; pass++) {
    box1D(f, b, anx, any, anz, r, 0, B);
    box1D(b, f, anx, any, anz, r, 1, B);
    box1D(f, b, anx, any, anz, r, 2, B);
    f.set(b);
  }
  // Irradiance can not exceed that of a black body at flame temperature.
  for (let z = B[4]; z <= B[5]; z++)
    for (let y = B[2]; y <= B[3]; y++)
      for (let x = B[0], i = B[0] + anx * (y + any * z); x <= B[1]; x++, i++) {
        const v = f[i] * gain;
        f[i] = v > MAX_IRRADIANCE ? MAX_IRRADIANCE : v;
      }
}

const MAX_IRRADIANCE = 200e3; // W/m²

/**
 * A box blur of radius r along one axis, within the box B = [x0, x1, y0, y1, z0, z1] (the
 * whole grid without it); zero outside it (and outside the grid).
 */
function box1D(src, dst, nx, ny, nz, r, axis, B = [0, nx - 1, 0, ny - 1, 0, nz - 1]) {
  const inv = 1 / (2 * r + 1);
  const stride = axis === 0 ? 1 : axis === 1 ? nx : nx * ny;
  // along the axis: from lo to hi; across it: the box's other two ranges
  const lo = B[axis * 2];
  const len = B[axis * 2 + 1] - lo + 1;
  const [c1, c2] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
  for (let b2 = B[c2 * 2]; b2 <= B[c2 * 2 + 1]; b2++)
    for (let b1 = B[c1 * 2]; b1 <= B[c1 * 2 + 1]; b1++) {
      let base;
      if (axis === 0) base = lo + nx * (b1 + ny * b2);
      else if (axis === 1) base = b1 + nx * (lo + ny * b2);
      else base = b1 + nx * (b2 + ny * lo);
      let sum = 0;
      for (let t = 0; t <= r && t < len; t++) sum += src[base + t * stride];
      for (let t = 0; t < len; t++) {
        dst[base + t * stride] = sum * inv;
        const add = t + r + 1;
        const rem = t - r;
        if (add < len) sum += src[base + add * stride];
        if (rem >= 0) sum -= src[base + rem * stride];
      }
    }
}

/**
 * One air step:
 *  1. velocity: buoyancy from the gas temperature, wind with a height profile,
 *     a little turbulence; solids block the flow
 *  2. semi-Lagrangian advection of temperature, smoke (+colour), steam and
 *     burning gas
 *  3. turbulent mixing and weather: relaxation to ambient, rain wash-out,
 *     steam condensation / evaporation depending on humidity
 *  4. implicit heat exchange with the solids + heat sources (flames, burners)
 *  5. flame presence from burning gas and hot gas
 */
/**
 * How much of the wind reaches each air cell: 1 in the open, little under a roof
 * (indoors only what comes in through doors and windows moves the air), nothing
 * in a closed room. Recomputed when walls, roofs, doors or windows change.
 */
export function windShelter(w) {
  if (w.shelter && w.shelterHash === w.regionHash) return w.shelter;
  w.shelterHash = w.regionHash;
  const { anx, any, anz, passY, occ } = w;
  const sh = (w.shelter ??= new Float32Array(w.NA));
  const region = w.region;
  const regionOpen = w.regionOpen;
  for (let az = 0; az < anz; az++)
    for (let ax = 0; ax < anx; ax++) {
      let covered = false;
      for (let ay = any - 1; ay >= 0; ay--) {
        const a = ax + anx * (ay + any * az);
        if (occ[a] > 0.6 || (ay + 1 < any && passY[a] < 0.25)) covered = true;
        const k = region ? region[a] : -1;
        const sealed = k >= 0 && regionOpen && !regionOpen[k];
        sh[a] = sealed ? 0 : covered ? 0.12 : 1;
      }
    }
  return sh;
}

export function stepAir(w, W, D, dt, sim) {
  const { anx, any, anz, ah, airT, flame, occ, vx, vy, vz } = w;
  const { smoke, smokeR, smokeG, smokeB, steam, fgas, supp, passX, passY, passZ, capped, o2 } = w;
  const NA = w.NA;
  const ah3 = ah * ah * ah;
  const Tamb = W.ambient;
  const sxy = anx * any;
  // what comes in from outside the domain (nothing, in space; a detail patch: the coarse air round it)
  const O2B = w.vacuum ? 0 : w.o2Out ?? O2_AIR;
  const suck = w.vacuum ? w.suck : null; // air streaming out through a hull breach
  const awake = w.airAwake ?? null; // sleeping blocks (sim/activity.js) keep their state

  // --- 1. velocity
  const t = w.time;
  const fog = W.fog;
  const inversionH = w.size[1] * 0.55;
  const windTurb = 0.05 * Math.hypot(D.windX, D.windZ);
  const turbAmp = 0.15 + windTurb;
  const shelter = windShelter(w);
  // the wind made to keep its mass round what stands in it (sim/airPressure.js), where the world asks for it
  const press = !!w.airPressure;
  if (press) stepWindPressure(w, D, dt);
  const { windU, windV, windW } = w;
  w.windNow = [D.windX, D.windZ]; // (the weather's wind this step: sim/airAt.js for cells asleep)
  // separable turbulence: products of per-axis waves, recomputed per step
  const tx = turbTable(w, 'tx', anx, 1.7, 2.3, t);
  const ty = turbTable(w, 'ty', any, 0.9, -3.1, t);
  const tz = turbTable(w, 'tz', anz, 1.3, -1.9, t);
  const tx2 = turbTable(w, 'tx2', anx, 1.1, -2.7, t + 3);
  const tz2 = turbTable(w, 'tz2', anz, 0.8, 2.1, t + 7);
  // (only the awake cells are gone through, as runs along x: sim/activity.js; most of a big
  // place sleeps, and going over all its cells to skip them cost more than the awake ones)
  const S = awakeSpans(w, awake);
  const SP = S.list;
  const nS = S.n;
  if (awake) {
    // asleep: nothing to carry there; with the pressure solve its wind is still what moves
    // there (a web, a flame, gas feel it: sim/airAt.js); without, still air (the cells that
    // moved last step and sleep now set so, the rest already are)
    if (press) {
      for (let a = 0; a < NA; a++)
        if (!awake[a]) {
          vx[a] = windU[a];
          vy[a] = windV[a];
          vz[a] = windW[a];
        }
    } else if (S.prev && !w.velAllDirty) {
      const PL = S.prev.list;
      for (let s = 0; s < S.prev.n; s++)
        for (let a = PL[2 * s], e = a + PL[2 * s + 1]; a < e; a++) if (!awake[a]) vx[a] = vy[a] = vz[a] = 0;
      for (const a of w.velDirty ?? []) if (!awake[a]) vx[a] = vy[a] = vz[a] = 0;
    } else for (let a = 0; a < NA; a++) if (!awake[a]) vx[a] = vy[a] = vz[a] = 0;
  }
  if (w.velDirty) w.velDirty.length = 0;
  w.velAllDirty = false;
  for (let s = 0; s < nS; s++) {
    let a = SP[2 * s];
    const ax0 = a % anx;
    const ayz = (a - ax0) / anx;
    const ay = ayz % any;
    const az = (ayz - ay) / any;
    {
      const height = (ay + 0.5) * ah;
      const prof = windProfile(height);
      let buoyF = 2.0;
      if (fog > 0 && height > inversionH) buoyF *= 1 - 0.85 * fog; // inversion caps the plume
      const wx = D.windX * prof;
      const wz = D.windZ * prof;
      const tyv = ty[ay];
      const tzv = tz[az];
      const tz2v = tz2[az];
      for (let ax = ax0, ae = ax0 + SP[2 * s + 1]; ax < ae; ax++, a++) {
        const T = airT[a];
        const dT = T - Tamb;
        // in a stratified layer under a ceiling, gas only rises if it is hotter than the gas above it
        const layered = capped[a] && ay + 1 < any && passY[a] > 0.5;
        const dTb = layered ? T - Math.max(Tamb, airT[a + anx]) : dT;
        let up = dTb > 0 ? buoyF * Math.sqrt(dTb / (T + 273.15)) : 0;
        if (up > 6) up = 6;
        const open = 1 - occ[a];
        const o2 = open * open;
        const tb = turbAmp * (1 + flame[a] * 2);
        // entrainment: a rising plume draws surrounding air in towards it
        const gx = (ax + 1 < anx ? airT[a + 1] : T) - (ax > 0 ? airT[a - 1] : T);
        const gz = (az + 1 < anz ? airT[a + sxy] : T) - (az > 0 ? airT[a - sxy] : T);
        let ex = ENTRAIN * gx;
        let ez = ENTRAIN * gz;
        // ceiling jet: hot gas trapped under a ceiling flows away from the hot
        // spot along it (that is how smoke fills a corridor from the top down)
        if (dT > 20 && ay + 1 < any && passY[a] < 0.5) {
          ex = -CEILING_JET * gx;
          ez = -CEILING_JET * gz;
        }
        if (ex > 1.5) ex = 1.5;
        else if (ex < -1.5) ex = -1.5;
        if (ez > 1.5) ez = 1.5;
        else if (ez < -1.5) ez = -1.5;
        // flow only through the open part of the face it comes through
        const sw = shelter[a];
        const tbw = (turbAmp - windTurb * (1 - sw)) * (1 + flame[a] * 2); // indoors, no wind-driven gusting (the fire still stirs the air)
        // (with the pressure solve the wind is its own field, already held back by closed faces)
        let u = ((press ? 0 : wx * sw) + ex + tbw * (tx[ax] * tzv * 0.6 + tyv * 0.4)) * o2;
        u *= u > 0 ? (ax > 0 ? passX[a - 1] : 1) : passX[a];
        vx[a] = press ? u + windU[a] : u;
        let q = ((press ? 0 : wz * sw) + ez + tbw * (tz2v * tx2[ax] * 0.6 - tyv * 0.4)) * o2;
        q *= q > 0 ? (az > 0 ? passZ[a - sxy] : 1) : passZ[a];
        vz[a] = press ? q + windW[a] : q;
        let v = (up + tb * 0.5 * tx2[ax] * tyv) * open;
        v *= v > 0 ? (ay > 0 ? passY[a - anx] : 1) : passY[a];
        if (v > 0 && ay + 1 < any && passY[a] < 0.25) v *= passY[a] * 4; // under a ceiling
        // Under a ceiling the hot layer deepens: the plume keeps adding gas, which
        // pushes the layer interface down (the air model has no volume balance of its own)
        if (capped[a] && ay + 1 < any && passY[a] > 0.5) {
          const above = airT[a + anx] - T;
          if (above > 2) {
            let d = FILL * above;
            if (d > 0.12) d = 0.12;
            v -= d;
          }
        }
        if (press) v += windV[a]; // (up over a roof, down behind it)
        if (ay === 0 && v < 0) v = 0;
        vy[a] = v;
        if (suck) {
          vx[a] += suck[a * 3];
          vy[a] += suck[a * 3 + 1];
          vz[a] += suck[a * 3 + 2];
        }
      }
    }
  }

  // moving bodies (a car, a boat: sim/bodyAir.js dragAir) drag the air round them along
  // (the cells they and the stirrers set: still again next step if they sleep then)
  const velDirty = (w.velDirty ??= []);
  if (w.dragList?.length) for (const a of w.dragList) velDirty.push(a);
  applyDrag(w);
  // wind hoses and jets (sim/stirrers.js): their own air on top
  stirAir(w, dt);
  // the flyers' wing beats (sim/wingAir.js, FEAT-364): their wash into the awake cells under them
  stirWingAir(w);
  // (and the trailing vortices of the flyers cruising, sim/wingVortex.js: swirling the awake cells they pass)
  if (w.vortex) stirVortexAir(w);
  // gravity and time zones (sim/timeZones.js): the rise of hot gas by the local pull, the flow by the rate there
  // (the weather's wind at a cell, apart from what the fire drives there)
  if (w.gravityZones || w.timeZones)
    zoneAirVelocity(w, (a, out) => {
      if (press) {
        out[0] = windU[a];
        out[1] = windV[a];
        out[2] = windW[a];
        return;
      }
      const ay = Math.floor(a / anx) % any;
      const k = windProfile((ay + 0.5) * ah) * shelter[a];
      out[0] = D.windX * k;
      out[1] = 0;
      out[2] = D.windZ * k;
    });
  const stirM = w.stirList?.length ? w.stirM : null;
  const stirD = w.stirD;
  if (stirM) for (const a of w.stirList) velDirty.push(a);

  // --- 2. advection into the tmp buffers
  const oT = w.tmpA;
  const oS = w.tmpB;
  const oR = w.tmpC;
  const oG = w.tmpD;
  const oB = w.tmpE;
  const oW = w.tmpF;
  const oF = w.tmpG;
  const oX = w.tmpH;
  const oO = w.tmpI;
  const inv = dt / ah;
  if (awake) {
    // asleep: carried over as it is (only where the mixing below reads it: the sleeping cells
    // next to awake ones; copied first, the awake ones then overwritten by their advection)
    const copy = (a0, e) => {
      for (let a = a0; a < e; a++) {
        if (awake[a]) continue;
        oT[a] = airT[a];
        oS[a] = smoke[a];
        oR[a] = smokeR[a];
        oG[a] = smokeG[a];
        oB[a] = smokeB[a];
        oW[a] = steam[a];
        oF[a] = fgas[a];
        oX[a] = supp[a];
        oO[a] = o2[a];
      }
    };
    for (let s = 0; s < nS; s++) {
      const a0 = SP[2 * s];
      const len = SP[2 * s + 1];
      const ax0 = a0 % anx;
      const ayz = (a0 - ax0) / anx;
      const ay = ayz % any;
      const az = (ayz - ay) / any;
      if (ax0 > 0) copy(a0 - 1, a0);
      if (ax0 + len < anx) copy(a0 + len, a0 + len + 1);
      if (ay > 0) copy(a0 - anx, a0 - anx + len);
      if (ay + 1 < any) copy(a0 + anx, a0 + anx + len);
      if (az > 0) copy(a0 - sxy, a0 - sxy + len);
      if (az + 1 < anz) copy(a0 + sxy, a0 + sxy + len);
    }
  }
  advect(w, SP, nS, inv, stirM, stirD, Tamb, O2B);

  // --- 3. mixing + weather decay, written back into the main fields
  const Dturb = 0.004 + 0.01 * Math.hypot(D.windX, D.windZ);
  let alpha = (Dturb * dt) / (ah * ah);
  if (alpha > 0.14) alpha = 0.14;
  const fireMix = Math.min(0.15, (0.25 * dt) / (ah * ah));
  const relaxT = 1 - Math.exp(-(0.03 + 0.08 * D.rainFrac) * dt);
  const smokeKeep = Math.exp(-(0.0005 + 0.03 * D.rainFrac) * dt); // soot deposits slowly
  // steam: droplets evaporate quickly in dry air, linger in humid air / fog
  const steamKeep = Math.exp(-(0.01 + 0.12 * (1.02 - D.rh)) * dt);
  const fgasKeep = Math.exp(-dt / FLAME_TAU);
  const suppKeep = Math.exp(-0.05 * dt);
  mixStep(w, SP, nS, Tamb, O2B, dt, alpha, fireMix, relaxT, smokeKeep, steamKeep, fgasKeep, suppKeep);

  // --- 4 + 5. heat exchange with solids (implicit, unconditionally stable),
  // sources, and flame presence
  const flameRefJ = FLAME_REF * ah3;
  const tot = exchange(w, awake, dt, ah3, Tamb, flameRefJ);
  const smokeTotal = tot.smoke;
  const steamTotal = tot.steam;
  // closed spaces hold exactly their oxygen inventory
  // tear gas (sim/gas.js), carried by this step's air
  if (w.gas) stepGas(w, dt, D);
  conserveO2(w);
  w.airVersion = (w.airVersion ?? 0) + 1; // (the air's fields changed: what reads them per frame, render/view.js updateFireLight)
  sim.stats.smoke = smokeTotal;
  sim.stats.steam = steamTotal;
}

/**
 * Step 2 of stepAir: each awake cell's gas carried from where the air there came from (a
 * semi-Lagrangian trace back, trilinear) into the tmp buffers. (Steps 2, 3 and 4-5 are functions
 * of their own: inside stepAir, one huge function, V8 did not inline lap and ran its loops as
 * on-stack replaced code.)
 */
function advect(w, SP, nS, inv, stirM, stirD, Tamb, O2B) {
  const { anx, any, anz, ah, airT, vx, vy, vz, smoke, smokeR, smokeG, smokeB, steam, fgas, supp, o2 } = w;
  const sxy = anx * any;
  const oT = w.tmpA;
  const oS = w.tmpB;
  const oR = w.tmpC;
  const oG = w.tmpD;
  const oB = w.tmpE;
  const oW = w.tmpF;
  const oF = w.tmpG;
  const oX = w.tmpH;
  const oO = w.tmpI;
  for (let s = 0; s < nS; s++) {
    let a = SP[2 * s];
    const ax0 = a % anx;
    const ayz = (a - ax0) / anx;
    const ay = ayz % any;
    const az = (ayz - ay) / any;
    {
      for (let ax = ax0, ae = ax0 + SP[2 * s + 1]; ax < ae; ax++, a++) {
        let px = ax - vx[a] * inv;
        let py = ay - vy[a] * inv;
        let pz = az - vz[a] * inv;
        if (stirM && stirM[a]) {
          // (round a wind hose: back along the circle, sim/stirrers.js)
          px = ax - stirD[a * 3] / ah;
          py = ay - stirD[a * 3 + 1] / ah;
          pz = az - stirD[a * 3 + 2] / ah;
        }
        if (px < -0.5 || pz < -0.5 || px > anx - 0.5 || pz > anz - 0.5 || py > any - 0.5) {
          oT[a] = Tamb;
          oS[a] = oR[a] = oG[a] = oB[a] = oW[a] = oF[a] = oX[a] = 0;
          oO[a] = O2B; // fresh air from outside the domain (none in space)
          continue;
        }
        if (px < 0) px = 0;
        else if (px > anx - 1) px = anx - 1;
        if (py < 0) py = 0;
        else if (py > any - 1) py = any - 1;
        if (pz < 0) pz = 0;
        else if (pz > anz - 1) pz = anz - 1;
        const x0 = px | 0;
        const y0 = py | 0;
        const z0 = pz | 0;
        const dx = x0 + 1 < anx ? 1 : 0;
        const dy = y0 + 1 < any ? anx : 0;
        const dz = z0 + 1 < anz ? sxy : 0;
        const fx = px - x0;
        const fy = py - y0;
        const fz = pz - z0;
        const i0 = x0 + anx * y0 + sxy * z0;
        const i1 = i0 + dx;
        const i2 = i0 + dy;
        const i3 = i2 + dx;
        const i4 = i0 + dz;
        const i5 = i4 + dx;
        const i6 = i4 + dy;
        const i7 = i6 + dx;
        const gx = 1 - fx;
        const gy = 1 - fy;
        const gz = 1 - fz;
        const w0 = gx * gy * gz;
        const w1 = fx * gy * gz;
        const w2 = gx * fy * gz;
        const w3 = fx * fy * gz;
        const w4 = gx * gy * fz;
        const w5 = fx * gy * fz;
        const w6 = gx * fy * fz;
        const w7 = fx * fy * fz;
        oT[a] = airT[i0] * w0 + airT[i1] * w1 + airT[i2] * w2 + airT[i3] * w3 + airT[i4] * w4 + airT[i5] * w5 + airT[i6] * w6 + airT[i7] * w7;
        oS[a] = smoke[i0] * w0 + smoke[i1] * w1 + smoke[i2] * w2 + smoke[i3] * w3 + smoke[i4] * w4 + smoke[i5] * w5 + smoke[i6] * w6 + smoke[i7] * w7;
        oR[a] = smokeR[i0] * w0 + smokeR[i1] * w1 + smokeR[i2] * w2 + smokeR[i3] * w3 + smokeR[i4] * w4 + smokeR[i5] * w5 + smokeR[i6] * w6 + smokeR[i7] * w7;
        oG[a] = smokeG[i0] * w0 + smokeG[i1] * w1 + smokeG[i2] * w2 + smokeG[i3] * w3 + smokeG[i4] * w4 + smokeG[i5] * w5 + smokeG[i6] * w6 + smokeG[i7] * w7;
        oB[a] = smokeB[i0] * w0 + smokeB[i1] * w1 + smokeB[i2] * w2 + smokeB[i3] * w3 + smokeB[i4] * w4 + smokeB[i5] * w5 + smokeB[i6] * w6 + smokeB[i7] * w7;
        oW[a] = steam[i0] * w0 + steam[i1] * w1 + steam[i2] * w2 + steam[i3] * w3 + steam[i4] * w4 + steam[i5] * w5 + steam[i6] * w6 + steam[i7] * w7;
        oF[a] = fgas[i0] * w0 + fgas[i1] * w1 + fgas[i2] * w2 + fgas[i3] * w3 + fgas[i4] * w4 + fgas[i5] * w5 + fgas[i6] * w6 + fgas[i7] * w7;
        oX[a] = supp[i0] * w0 + supp[i1] * w1 + supp[i2] * w2 + supp[i3] * w3 + supp[i4] * w4 + supp[i5] * w5 + supp[i6] * w6 + supp[i7] * w7;
        oO[a] = o2[i0] * w0 + o2[i1] * w1 + o2[i2] * w2 + o2[i3] * w3 + o2[i4] * w4 + o2[i5] * w5 + o2[i6] * w6 + o2[i7] * w7;
      }
    }
  }
}

/** Step 3 of stepAir: mixing through the open faces and the weather's decay, back into the main fields. */
function mixStep(w, SP, nS, Tamb, O2B, dt, alpha, fireMix, relaxT, smokeKeep, steamKeep, fgasKeep, suppKeep) {
  const { anx, any, anz, airT, flame, occ, smoke, smokeR, smokeG, smokeB, steam, fgas, supp, o2, passX, passY, passZ } = w;
  const sxy = anx * any;
  const oT = w.tmpA;
  const oS = w.tmpB;
  const oR = w.tmpC;
  const oG = w.tmpD;
  const oB = w.tmpE;
  const oW = w.tmpF;
  const oF = w.tmpG;
  const oX = w.tmpH;
  const oO = w.tmpI;
  for (let s = 0; s < nS; s++) {
    let a = SP[2 * s];
    const ax0 = a % anx;
    const ayz = (a - ax0) / anx;
    const ay = ayz % any;
    const az = (ayz - ay) / any;
    {
      for (let ax = ax0, ae = ax0 + SP[2 * s + 1]; ax < ae; ax++, a++) {
        // neighbour indices; open boundaries mix with ambient (-1), the ground is closed
        const xm = ax > 0 ? a - 1 : -1;
        const xp = ax + 1 < anx ? a + 1 : -1;
        const ym = ay > 0 ? a - anx : a;
        const yp = ay + 1 < any ? a + anx : -1;
        const zm = az > 0 ? a - sxy : -1;
        const zp = az + 1 < anz ? a + sxy : -1;
        // mixing only through open faces
        // (lap written out for each field, the open fractions at hand: nine calls a cell, more than
        // V8 would inline)
        const p0 = ax > 0 ? passX[a - 1] : 1;
        const p1 = passX[a];
        const p2 = ay > 0 ? passY[a - anx] : 1;
        const p3 = passY[a];
        const p4 = az > 0 ? passZ[a - sxy] : 1;
        const p5 = passZ[a];
        let c;
        const k = alpha * (1 - occ[a] * 0.8);
        const dTk = oT[a] - Tamb;
        let T = ((c = oT[a]), c + k * (((xm >= 0 ? oT[xm] : Tamb) - c) * p0 + ((xp >= 0 ? oT[xp] : Tamb) - c) * p1 + (oT[ym] - c) * p2 + ((yp >= 0 ? oT[yp] : Tamb) - c) * p3 + ((zm >= 0 ? oT[zm] : Tamb) - c) * p4 + ((zp >= 0 ? oT[zp] : Tamb) - c) * p5));
        T += (Tamb - T) * relaxT;
        airT[a] = T;
        smoke[a] = ((c = oS[a]), c + k * (((xm >= 0 ? oS[xm] : 0) - c) * p0 + ((xp >= 0 ? oS[xp] : 0) - c) * p1 + (oS[ym] - c) * p2 + ((yp >= 0 ? oS[yp] : 0) - c) * p3 + ((zm >= 0 ? oS[zm] : 0) - c) * p4 + ((zp >= 0 ? oS[zp] : 0) - c) * p5)) * smokeKeep;
        smokeR[a] = ((c = oR[a]), c + k * (((xm >= 0 ? oR[xm] : 0) - c) * p0 + ((xp >= 0 ? oR[xp] : 0) - c) * p1 + (oR[ym] - c) * p2 + ((yp >= 0 ? oR[yp] : 0) - c) * p3 + ((zm >= 0 ? oR[zm] : 0) - c) * p4 + ((zp >= 0 ? oR[zp] : 0) - c) * p5)) * smokeKeep;
        smokeG[a] = ((c = oG[a]), c + k * (((xm >= 0 ? oG[xm] : 0) - c) * p0 + ((xp >= 0 ? oG[xp] : 0) - c) * p1 + (oG[ym] - c) * p2 + ((yp >= 0 ? oG[yp] : 0) - c) * p3 + ((zm >= 0 ? oG[zm] : 0) - c) * p4 + ((zp >= 0 ? oG[zp] : 0) - c) * p5)) * smokeKeep;
        smokeB[a] = ((c = oB[a]), c + k * (((xm >= 0 ? oB[xm] : 0) - c) * p0 + ((xp >= 0 ? oB[xp] : 0) - c) * p1 + (oB[ym] - c) * p2 + ((yp >= 0 ? oB[yp] : 0) - c) * p3 + ((zm >= 0 ? oB[zm] : 0) - c) * p4 + ((zp >= 0 ? oB[zp] : 0) - c) * p5)) * smokeKeep;
        steam[a] = ((c = oW[a]), c + k * (((xm >= 0 ? oW[xm] : 0) - c) * p0 + ((xp >= 0 ? oW[xp] : 0) - c) * p1 + (oW[ym] - c) * p2 + ((yp >= 0 ? oW[yp] : 0) - c) * p3 + ((zm >= 0 ? oW[zm] : 0) - c) * p4 + ((zp >= 0 ? oW[zp] : 0) - c) * p5)) * steamKeep;
        // CO2 / powder: carried with the gas, slowly diluting and settling; it
        // starves and inhibits the flames in its cell
        // a fire is turbulent: its flames and hot gas stir fresh air in from all around
        // (eddy diffusivity ~0.1-0.3 m²/s in a fire plume), much faster than still air mixes
        let kf = k;
        if (dTk > 0) {
          kf += fireMix * (flame[a] > 0.5 ? 1 : flame[a] * 2 + (dTk > 300 ? 0.5 : dTk / 600));
          if (kf > 0.16) kf = 0.16;
        }
        o2[a] = ((c = oO[a]), c + kf * (((xm >= 0 ? oO[xm] : O2B) - c) * p0 + ((xp >= 0 ? oO[xp] : O2B) - c) * p1 + (oO[ym] - c) * p2 + ((yp >= 0 ? oO[yp] : O2B) - c) * p3 + ((zm >= 0 ? oO[zm] : O2B) - c) * p4 + ((zp >= 0 ? oO[zp] : O2B) - c) * p5));
        const sp = ((c = oX[a]), c + k * (((xm >= 0 ? oX[xm] : 0) - c) * p0 + ((xp >= 0 ? oX[xp] : 0) - c) * p1 + (oX[ym] - c) * p2 + ((yp >= 0 ? oX[yp] : 0) - c) * p3 + ((zm >= 0 ? oX[zm] : 0) - c) * p4 + ((zp >= 0 ? oX[zp] : 0) - c) * p5)) * suppKeep;
        supp[a] = sp;
        fgas[a] = ((c = oF[a]), c + k * (((xm >= 0 ? oF[xm] : 0) - c) * p0 + ((xp >= 0 ? oF[xp] : 0) - c) * p1 + (oF[ym] - c) * p2 + ((yp >= 0 ? oF[yp] : 0) - c) * p3 + ((zm >= 0 ? oF[zm] : 0) - c) * p4 + ((zp >= 0 ? oF[zp] : 0) - c) * p5)) * fgasKeep * (sp > 0 ? Math.exp(-6 * sp * dt) : 1);
        if (fgas[a] < 1e-3) fgas[a] = 0; // the last trace of burning gas is gone
        if (smoke[a] < 1e-12) smoke[a] = smokeR[a] = smokeG[a] = smokeB[a] = 0;
        if (steam[a] < 1e-12) steam[a] = 0;
      }
    }
  }
}

const TOT = { smoke: 0, steam: 0 };

/**
 * Steps 4 and 5 of stepAir over every cell: those asleep with nothing arriving are skipped (heat
 * put into one wakes it). (Its own function, not inside stepAir: V8 runs it as one optimised
 * loop, not the big step's on-stack replaced one; and the three fields' bits ORed at once, 0
 * but for the sign only if all three are 0, for the three comparisons per sleeping cell.)
 */
function exchange(w, awake, dt, ah3, Tamb, flameRefJ) {
  const { NA, airT, airG, airGT, airQ, flame, flameAcc, occ, smoke, steam, fgas, supp } = w;
  const qB = new Int32Array(airQ.buffer, airQ.byteOffset, NA);
  const gB = new Int32Array(airG.buffer, airG.byteOffset, NA);
  const fB = new Int32Array(flameAcc.buffer, flameAcc.byteOffset, NA);
  let smokeTotal = 0;
  let steamTotal = 0;
  for (let a = 0; a < NA; a++) {
    // asleep and nothing arriving: unchanged (heat put into it wakes it)
    if (awake && !awake[a] && ((qB[a] | gB[a] | fB[a]) & 0x7fffffff) === 0) continue;
    const T = airT[a];
    const rho = 353 / (T + 273.15);
    const Ca = rho * CP_AIR * ah3 * (1 - 0.9 * occ[a]);
    let Tn = (Ca * T + dt * (airGT[a] + airQ[a])) / (Ca + dt * airG[a]);
    if (Tn > MAX_AIR_T) Tn = MAX_AIR_T;
    else if (Tn < Tamb - 30 && Tn < T) Tn = Math.min(T, Tamb - 30);
    airT[a] = Tn;
    const g = (fgas[a] += flameAcc[a] * dt);
    let f = Math.sqrt(g / flameRefJ);
    const hot = (Tn - 450) / 500;
    if (hot > f) f = hot;
    if (supp[a] > 0) f *= 1 - Math.min(1, supp[a]);
    flame[a] = f < 0 ? 0 : f > 1 ? 1 : f;
    smokeTotal += smoke[a];
    steamTotal += steam[a];
  }
  TOT.smoke = smokeTotal;
  TOT.steam = steamTotal;
  return TOT;
}

/**
 * The awake air cells (w.airAwake; all of them without it) as runs along x: { list: [first
 * cell, length, ...], n, prev } (prev: the last step's, whose cells that sleep now are set still).
 */
function awakeSpans(w, awake) {
  const { anx, any, anz } = w;
  const rows = any * anz;
  const prev = w.spansNow ?? null;
  const cur = w.spansNext ?? { list: new Int32Array(2 * rows), n: 0, prev: null };
  if (prev) prev.prev = null;
  let L = cur.list;
  let n = 0;
  if (!awake) {
    if (L.length < 2 * rows) L = cur.list = new Int32Array(2 * rows);
    for (let r = 0; r < rows; r++) {
      L[2 * n] = r * anx;
      L[2 * n + 1] = anx;
      n++;
    }
  } else
    for (let r = 0, a = 0; r < rows; r++) {
      const e = a + anx;
      while (a < e) {
        if (!awake[a]) {
          a++;
          continue;
        }
        const a0 = a;
        while (a < e && awake[a]) a++;
        if (2 * n + 2 > L.length) {
          const bigger = new Int32Array(L.length * 2);
          bigger.set(L);
          L = cur.list = bigger;
        }
        L[2 * n] = a0;
        L[2 * n + 1] = a - a0;
        n++;
      }
    }
  cur.n = n;
  cur.prev = prev;
  w.spansNow = cur;
  w.spansNext = prev; // (its buffer filled again next step)
  return cur;
}

function turbTable(w, key, n, freq, speed, t) {
  const name = '_turb_' + key;
  let arr = w[name];
  if (!arr || arr.length !== n) arr = w[name] = new Float32Array(n);
  for (let i = 0; i < n; i++) arr[i] = Math.sin(i * freq + t * speed);
  return arr;
}

