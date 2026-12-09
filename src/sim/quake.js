import { MATERIALS } from './materials.js';
import { voiceOf } from '../audio/voice.js';
import { F_LIQUID, F_FALLING, F_BROKEN } from './world.js';
import { shakeOf, quakePgv, quakePgvAt, quakeDuration, quakeEnd, quakeDist, quakeEnvelope, mmiOf, QUAKE, groundKindAt, waterAt } from './shake.js';
import { isGround, reposeOf, isGroundTop, lowerColumn, slideTop } from './groundEdit.js';
import { launchVoxel } from './vessels.js';
import { breakPane } from './windows.js';
import { knockBack } from './impact.js';
import { natureOf, natureRand, findRefuge, dustAt } from './nature.js';
import { startTsunami } from './tsunami.js';
import { groundAt } from './ground.js';

/**
 * Earthquakes (PLAN3 CZ). A quake { magnitude, epicentre, depth (km), duration } (a Story action,
 * the editor's ☁ Weather → Nature's forces, an aftershock, or a quake's own undersea origin) shakes
 * the ground through sim/shake.js (its PGV by magnitude, distance and the ground: shake.js QUAKE;
 * the camera, the grass and trees tremble, loose things rattle and hop), and here, four times a
 * second while it lasts:
 *
 *  - Fissures: where the intensity reaches VIII (MMI, Wald 1999: PGV ≈ 43 cm/s) cracks open across
 *    the ground, wandering lines a voxel or two wide and up to a metre deep (more with the
 *    intensity), opening along their length through the strong phase (sim/groundEdit.js: the
 *    terrain's shell kept under them).
 *  - Landslides: loose ground (soil, sand, gravel, ash, mud) holds a slope up to its static angle
 *    (its angle of repose plus what its cohesion and roots give: SLIDE.cohesion); shaken, it holds
 *    less: the pseudo-static slope (tan φ − k_h) / (1 + k_h·tan φ), k_h the ground's peak
 *    acceleration in g (PGA ≈ PGV / 100 cm/s per g, at most 0.8). Steeper columns (and never
 *    gentler than 37°: a shaken slope moves a limited way, not until it lies flat) shed their top
 *    voxels downhill, the slope running out at its toe; dust thrown up.
 *  - Buildings: each voxel of what is built (not ground, not plants, not water) cracks while the
 *    shaking exceeds what its material stands (SEISMIC: cm/s, unreinforced masonry and plaster
 *    first, then concrete, timber that bends, steel last), faster the more it is exceeded; cracked
 *    through, brittle stuff crumbles out (a fragment, sim/vessels.js) and the rest breaks loose
 *    (F_FALLING): the support check (sim/simulation.js checkSupport) brings down what it held.
 *    Windows' panes break past SEISMIC.glass.
 *  - People: past V they feel it (a shout); past VI they stumble (a stagger), past VIII they fall
 *    (knocked down); indoors they take cover while it shakes, then run out to open ground; outdoors
 *    near buildings they get clear of them (e.refuge, ai/enemies.js runs them there).
 *  - Aftershocks: Båth's law (the largest ~1.2 under the main shock), Gutenberg–Richter below it,
 *    their times spread as Omori's 1/t (here over the next few minutes).
 *  - Under the sea (its epicentre over the sea, or `undersea`): a tsunami (sim/tsunami.js) for an
 *    M 6.5 or more.
 *
 * Cost: nothing without a quake; while one lasts a scan of the columns (slides) and an eighth of
 * the solids (the buildings) four times a second, and the people.
 */
export const QUAKES = {
  every: 0.25, // s between the effects' passes
  fissureMmi: 7.6, // the intensity cracks open from
  slideMmi: 6, // slopes may go from
  damageMmi: 5.5, // buildings may crack from
  slices: 8, // the solids looked at in this many passes (each voxel every 2 s)
  maxSlides: 400, // voxels moved a pass at most
  maxCrumble: 600, // building voxels broken a pass at most
  tsunamiM: 6.5,
};
/** What a material stands (cm/s of ground velocity) before it starts to crack. */
export const SEISMIC = {
  plaster: 18, ceilingTile: 14, glass: 22, tiles: 22, ceramic: 25, shingles: 35, brick: 28, stone: 32, ashlar: 38, sandstone: 28, ossuary: 25, bone: 25, coral: 30,
  concrete: 60, wood: 85, oak: 90, pine: 85, willow: 80, bark: 80, deadWood: 50, twigs: 200, books: 40, pages: 40, paper: 40,
  steel: 160, steelProfile: 160, deckSteel: 160, aluminium: 120, copper: 120, brass: 120, cable: 200, plastic: 70, rubber: 150, foam: 150, fabric: 200, cotton: 200, polyester: 200,
};
/** Cohesion's share of a slope's static stability (tan): roots and clay hold it steeper than its repose. */
export const SLIDE = { cohesion: { soil: 0.6, grass: 0.9, mud: 0.2, pebbles: 0.3, tephra: 0.3 }, sandCohesion: 0.1, k: 2, maxKh: 0.8, minSlope: 0.75 };
const PLANTS = new Set(['leaves', 'needles', 'twigs', 'grass', 'seaweed', 'kelp', 'seagrass']);
const BRITTLE = new Set(['plaster', 'ceilingTile', 'glass', 'tiles', 'ceramic', 'brick', 'stone', 'ashlar', 'sandstone', 'concrete', 'ossuary', 'bone', 'coral', 'shingles']);

let CAP = null;
/** The cm/s a material stands (SEISMIC, else by its strength), per material id; 0: not built. */
function caps() {
  if (CAP && CAP.length === MATERIALS.length) return CAP; // (a material added since: again)
  CAP = new Float32Array(MATERIALS.length);
  for (let id = 1; id < MATERIALS.length; id++) {
    const M = MATERIALS[id];
    if (!M || isGround(id) || PLANTS.has(M.name) || M.name === 'water') continue;
    CAP[id] = SEISMIC[M.name] ?? 40;
  }
  return CAP;
}

/** Where a quake's epicentre is given: [x, z], [x, y, z], or nothing (the middle of the world). */
function placeOf(w, at) {
  if (Array.isArray(at)) return at.length === 2 ? [at[0], 0, at[1]] : [at[0], at[1] ?? 0, at[2]];
  return [(w.nx * w.h) / 2, 0, (w.nz * w.h) / 2];
}

/**
 * A quake now: { magnitude (M, 6.5), epicentre ([x, z] m, the world's middle), depth (km, 10),
 * duration (s, by M), undersea (true: under the sea: a tsunami; else from where it is),
 * tsunami (false: none), aftershocks (false: none) }. Returns it.
 */
export function startQuake(sim, o = {}) {
  const w = sim.world;
  const N = natureOf(w);
  const now = w.time ?? 0;
  const M = Math.max(2, Math.min(9.5, +(o.magnitude ?? o.M ?? 6.5)));
  const p = placeOf(w, o.epicentre ?? o.at);
  const q = { id: ++N.seq, kind: 'quake', M, p, depth: Math.max(1, +(o.depth ?? 10)), t0: now, dur: +(o.duration ?? quakeDuration(M)), main: !o.aftershock, acc: QUAKES.every, slice: 0, fissures: null, broken: 0, slid: 0, opened: 0, felt: new Set() };
  // (it is over when its coda has died away at the far side of the world)
  const far = [p[0] < (w.nx * w.h) / 2 ? w.nx * w.h : 0, 0, p[2] < (w.nz * w.h) / 2 ? w.nz * w.h : 0];
  q.end = now + quakeEnd(q, quakeDist(q, far)) + 1;
  const peak = quakePgv(M, quakeDist(q, [(w.nx * w.h) / 2, 0, (w.nz * w.h) / 2]));
  q.peakMmi = mmiOf(peak * QUAKE.site.soil);
  N.quakes.push(q);
  shakeOf(w).quakes.push(q);
  (w.events ??= []).push({ type: o.aftershock ? 'aftershock' : 'earthquake', pos: p.slice(), time: now, magnitude: M, mmi: +q.peakMmi.toFixed(1), name: `M ${M.toFixed(1)}` });
  // aftershocks (Båth, Gutenberg–Richter, Omori)
  q.after = [];
  if (!o.aftershock && o.aftershocks !== false && M >= 5) {
    const R = natureRand(w);
    const n = Math.min(6, Math.max(1, Math.round(10 ** (0.5 * (M - 5.5)))));
    for (let k = 0; k < n; k++) {
      const m = k === 0 ? M - 1.2 : Math.max(M - 3, M - 1.2 + Math.log10(Math.max(1e-3, R())));
      const t = 15 * 16 ** R();
      const d = 300 + 2000 * R(), a = R() * Math.PI * 2;
      q.after.push({ at: now + t, M: +m.toFixed(1), p: [p[0] + Math.cos(a) * d, 0, p[2] + Math.sin(a) * d] });
    }
    q.after.sort((a, b) => a.at - b.at);
    N.pending.push(...q.after.map((a) => ({ ...a, kind: 'aftershock', of: q.id })));
  }
  // under the sea: the sea floor heaved, a tsunami runs at the coast
  const wa = w.sea ? waterAt(w, Math.max(0, Math.min(w.nx * w.h - 1, p[0])), Math.max(0, Math.min(w.nz * w.h - 1, p[2]))) : null;
  q.undersea = o.undersea ?? !!(wa?.sea);
  if (q.undersea && o.tsunami !== false && M >= QUAKES.tsunamiM && w.sea) {
    const dist = Math.hypot(p[0] - (w.nx * w.h) / 2, p[2] - (w.nz * w.h) / 2);
    startTsunami(sim, { amplitude: o.tsunamiHeight ?? Math.max(1, 1.5 * 10 ** (0.5 * (M - 7))), from: p, delay: o.tsunamiDelay ?? Math.min(45, 8 + dist / 200), cause: 'earthquake' });
  }
  return q;
}

/** Every step: the quakes' effects four times a second; the aftershocks when their time comes. */
export function stepQuakes(sim, dt) {
  const w = sim.world;
  const N = w.nature;
  const now = w.time ?? 0;
  if (N.pending.length) {
    for (const a of N.pending.filter((x) => x.kind === 'aftershock' && now >= x.at)) startQuake(sim, { magnitude: a.M, epicentre: a.p, aftershock: true });
    N.pending = N.pending.filter((x) => !(x.kind === 'aftershock' && now >= x.at));
  }
  if (!N.quakes.length) return;
  for (const q of N.quakes) {
    q.acc += dt;
    if (q.acc < QUAKES.every) continue;
    const span = q.acc;
    q.acc = 0;
    effects(sim, q, span, now);
  }
  const done = N.quakes.filter((q) => now >= q.end);
  if (done.length) {
    N.quakes = N.quakes.filter((q) => now < q.end);
    const S = shakeOf(w);
    S.quakes = S.quakes.filter((q) => now < q.end);
    for (const q of done) (w.events ??= []).push({ type: 'earthquakeOver', pos: q.p.slice(), time: now, magnitude: q.M, broken: q.broken, slid: q.slid, opened: q.opened });
  }
}

function effects(sim, q, span, now) {
  const w = sim.world;
  const c = [(w.nx * w.h) / 2, 0, (w.nz * w.h) / 2];
  const R = quakeDist(q, c);
  const env = quakeEnvelope(q, now - q.t0, R);
  const pgv = quakePgv(q.M, R) * env; // cm/s on rock at the middle of the world, now
  if (env > 0.05 && (q.rumbleT ?? -9) + 1 <= now) {
    q.rumbleT = now;
    (w.noises ??= []).push({ p: [c[0], 0, c[2]], loud: 2000, dB: 0, time: now, kind: 'rumble', felt: 'quake' });
  }
  if (!w.mat || !w.colTop) return;
  const mmi = mmiOf(pgv * QUAKE.site.soil);
  if (mmi >= QUAKES.fissureMmi || q.fissures) fissures(sim, q, now, mmi);
  if (mmi >= QUAKES.slideMmi) slides(sim, q, pgv, span);
  if (mmi >= QUAKES.damageMmi) buildings(sim, q, pgv, span);
  people(sim, q, now, env);
}

/* ---------------- fissures ---------------- */

function fissures(sim, q, now, mmi) {
  const w = sim.world;
  const { nx, nz, h } = w;
  if (!q.fissures) {
    const Rn = natureRand(w);
    const n = Math.min(8, 1 + Math.round((q.peakMmi - QUAKES.fissureMmi) * 3));
    const depth = Math.max(1, Math.min(6, Math.round((0.4 + 0.5 * (q.peakMmi - QUAKES.fissureMmi)) / h)));
    const W = nx * h, D = nz * h;
    // the fault's strike: square to the line from the epicentre (or at random right over it)
    const toE = Math.atan2(q.p[2] - D / 2, q.p[0] - W / 2);
    const strike = Math.hypot(q.p[0] - W / 2, q.p[2] - D / 2) > 50 ? toE + Math.PI / 2 : Rn() * Math.PI;
    q.fissures = [];
    for (let k = 0; k < n; k++) {
      let x = W * (0.15 + 0.7 * Rn()), z = D * (0.15 + 0.7 * Rn());
      let a = strike + (Rn() - 0.5) * 0.8;
      const len = Math.min(Math.max(W, D) * 0.6, 15 + 25 * (q.peakMmi - QUAKES.fissureMmi + 1) * (0.5 + Rn()));
      const cols = [];
      const seen = new Set();
      for (let s = 0; s < len; s += h * 0.7) {
        a += (Rn() - 0.5) * 0.25;
        x += Math.cos(a) * h * 0.7;
        z += Math.sin(a) * h * 0.7;
        const cx = Math.floor(x / h), cz = Math.floor(z / h);
        if (cx < 1 || cz < 1 || cx >= nx - 1 || cz >= nz - 1) break;
        const key = cx + nx * cz;
        if (seen.has(key)) continue;
        seen.add(key);
        // (wider in its middle: a second column beside it there)
        const mid = 1 - Math.abs(s / len - 0.5) * 2;
        const deep = Math.max(1, Math.round(depth * (0.4 + 0.6 * mid)));
        cols.push([cx, cz, deep]);
        if (mid > 0.5 && h < 0.6) cols.push([cx + Math.round(-Math.sin(a)), cz + Math.round(Math.cos(a)), Math.max(1, deep - 1)]);
      }
      q.fissures.push({ cols, at: 0 });
    }
    (w.events ??= []).push({ type: 'groundCracks', pos: q.p.slice(), time: now, count: n });
  }
  // they open along their length through the strong phase
  const ts = quakeDist(q, [(w.nx * w.h) / 2, 0, (w.nz * w.h) / 2]) / QUAKE.vs;
  const f = Math.max(0, Math.min(1, (now - q.t0 - ts) / Math.max(1, 0.6 * q.dur)));
  if (mmi < QUAKES.fissureMmi - 1.5 && f >= 1) return;
  for (const F of q.fissures) {
    const to = Math.floor(F.cols.length * f);
    for (; F.at < to; F.at++) {
      const [cx, cz, k] = F.cols[F.at];
      if (!isGroundTop(w, cx, cz)) continue;
      const taken = [];
      if (lowerColumn(w, cx, cz, k, { taken })) {
        q.opened++;
        if (taken.length && natureRand(w)() < 0.35) dustAt(w, taken[0].p, taken[0].tint, 2, 1.2);
      }
    }
  }
}

/* ---------------- landslides ---------------- */

function slides(sim, q, pgv, span) {
  const w = sim.world;
  const { nx, nz, colTop, mat } = w;
  const Rn = natureRand(w);
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let moved = 0;
  // (a quarter of the rows a pass, in turn)
  const part = (q.slidePart = ((q.slidePart ?? -1) + 1) & 3);
  for (let cz = 1 + part; cz < nz - 1 && moved < QUAKES.maxSlides; cz += 4)
    for (let cx = 1; cx < nx - 1 && moved < QUAKES.maxSlides; cx++) {
      const c = cx + nx * cz;
      const y = colTop[c];
      if (y < 2) continue;
      const i = cx + nx * (y + w.ny * cz);
      const tanPhi = reposeOf(mat[i]);
      if (!tanPhi || w.flags[i] & F_LIQUID) continue;
      // the steepest way down over two columns (the voxel ground's terraces smoothed)
      let best = -1, bs = 0;
      for (let d = 0; d < 4; d++) {
        const x2 = cx + 2 * D[d][0], z2 = cz + 2 * D[d][1];
        if (x2 < 0 || z2 < 0 || x2 >= nx || z2 >= nz) continue;
        const y1 = colTop[cx + D[d][0] + nx * (cz + D[d][1])];
        const s = (y - colTop[x2 + nx * z2]) / 2;
        if (y - y1 >= 1 && s > bs) {
          bs = s;
          best = d;
        }
      }
      if (best < 0) continue;
      const name = MATERIALS[mat[i]].name;
      const site = QUAKE.site[name.includes('Sand') || name === 'ash' ? 'sand' : name === 'mud' ? 'mud' : 'soil'];
      // (the peak acceleration ~ PGV / 100 cm/s per g, at most ~0.8 g: strong ground motion seldom more)
      const kh = Math.min(SLIDE.maxKh, (pgv * site) / 100);
      const s0 = tanPhi + (SLIDE.cohesion[name] ?? SLIDE.sandCohesion);
      const crit = (s0 - kh) / (1 + kh * s0);
      // (and never on ground gentler than SLIDE.minSlope: a slope shaken slides a limited way, the
      // Newmark block's displacement, not until it lies flat; a voxel step on the level is no slope)
      if (bs <= crit || bs < SLIDE.minSlope) continue;
      if (Rn() > Math.min(1, (bs - crit) * SLIDE.k * span * 4)) continue;
      const bx = cx + D[best][0], bz = cz + D[best][1];
      // (down to the lower of the next two: a slide runs on)
      const b2x = cx + 2 * D[best][0], b2z = cz + 2 * D[best][1];
      const far = colTop[b2x + nx * b2z] < colTop[bx + nx * bz] - 1;
      const tint = [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]];
      const p = w.center(cx, y, cz);
      if (slideTop(w, cx, cz, far ? b2x : bx, far ? b2z : bz)) {
        moved++;
        if (Rn() < 0.15) dustAt(w, p, tint, 3, 1);
      }
    }
  if (moved) {
    q.slid += moved;
    if (!q.slideSaid) {
      q.slideSaid = true;
      (w.events ??= []).push({ type: 'landslide', pos: q.p.slice(), time: w.time ?? 0, voxels: moved });
    }
  }
}

/* ---------------- buildings ---------------- */

function buildings(sim, q, pgv, span) {
  const w = sim.world;
  const C = caps();
  const { mat, flags, crack, nx, ny } = w;
  const n = w.solidCount;
  const S = QUAKES.slices;
  const part = (q.slice = (q.slice + 1) % S);
  const Rn = natureRand(w);
  const dt = span * S; // (each voxel is looked at every S passes)
  // the ground's amplification under each column, made once a quake (its top's ground kind)
  const site = siteOf(w);
  // (the trees sway and stand: what is built cracks, not a living trunk)
  // (nor a vehicle: a car or a tank is shaken, not broken; a boat floats)
  const trees = w.trees?.length || w.carOwners?.size || w.floats?.length ? (q.treeOwners ??= new Set([...(w.trees ?? []).map((t) => t.owner), ...(w.carOwners ?? []), ...(w.floats ?? []).map((f) => f.owner)])) : null;
  let broke = 0;
  // the shaking throws what it shakes loose: a part coming down in a quake does not drop straight
  // (a wall falling cell by cell stood itself up again where it was), it topples out, the higher
  // the further (the sway at its height)
  const sway = (x, y, z) => {
    let g = y;
    while (g > 0 && !isGround(mat[x + nx * (g - 1 + ny * z)])) g--;
    const above = (y - g) * w.h; // (its height over the ground under it)
    const v = (0.6 + Math.min(3, above / 4)) * Math.min(3, (pgv * site[x + nx * z]) / 40);
    const a = Rn() * Math.PI * 2;
    return [Math.cos(a) * v, 0.3 * Rn(), Math.sin(a) * v];
  };
  let toppled = 0;
  for (let k = 0; k < n && toppled < QUAKES.maxCrumble; k++) {
    const i = w.solids[k];
    const m = mat[i];
    if (!m || !C[m] || !(flags[i] & F_FALLING) || flags[i] & F_LIQUID || trees?.has(w.owner[i])) continue;
    const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
    launchVoxel(w, i, sway(x, y, z));
    toppled++;
  }
  for (let k = part; k < n && broke < QUAKES.maxCrumble; k += S) {
    const i = w.solids[k];
    const m = mat[i];
    if (!m || !C[m] || flags[i] & (F_LIQUID | F_FALLING) || trees?.has(w.owner[i])) continue;
    const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
    if (y === 0) continue;
    const demand = pgv * site[x + nx * z];
    const ratio = demand / C[m];
    if (ratio <= 1) continue;
    // (a jitter per voxel: a wall does not crack all at once)
    crack[i] += dt * 0.5 * (ratio - 1) * (0.4 + 1.2 * Rn());
    if (crack[i] < 1) continue;
    broke++;
    if (BRITTLE.has(MATERIALS[m].name)) launchVoxel(w, i, sway(x, y, z));
    else {
      flags[i] |= F_FALLING | F_BROKEN;
      w.structureDirty = true;
    }
    if (Rn() < 0.1) dustAt(w, w.center(x, y, z), [170, 160, 150], 2, 0.8);
  }
  if (broke || toppled) {
    q.broken += broke;
    q.toppled = (q.toppled ?? 0) + toppled;
    w.structureDirty = true;
    w.listDirty = true;
    if (!q.damageSaid) {
      q.damageSaid = true;
      (w.events ??= []).push({ type: 'buildingsDamaged', pos: q.p.slice(), time: w.time ?? 0 });
    }
  }
  // the windows' glass
  if (w.windows?.length && pgv * QUAKE.site.soil > SEISMIC.glass)
    for (const [wi, Wn] of w.windows.entries()) {
      if (!Wn.panes?.length || Rn() > 0.15 * span * 4) continue;
      const k = Wn.panes.findIndex((p) => !p.broken);
      if (k >= 0) breakPane(sim, wi, k, { speed: 1 });
    }
}

/** Per column: the ground's amplification (shake.js QUAKE.site of its kind of ground). */
function siteOf(w) {
  const N = w.nature;
  if (N.site && N.siteGeom === w.geomVersion >> 12) return N.site;
  const { nx, nz } = w;
  const s = (N.site ??= new Float32Array(nx * nz));
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) s[x + nx * z] = QUAKE.site[groundUnder(w, x, z)] ?? 1;
  N.siteGeom = w.geomVersion >> 12;
  return s;
}
/** The kind of ground a column stands on (its highest ground voxel's: under a building too). */
function groundUnder(w, x, z) {
  // (sim/ground.js: the terrain only)
  const g = groundAt(w, (x + 0.5) * w.h, (z + 0.5) * w.h, NATURAL);
  return g ? kindOfName(g.material) : 'soil';
}
const NATURAL = { natural: true, through: 'none', ice: false, bodies: false, sea: false };
const kindOfName = (n) => (/Sand|ash/.test(n) ? 'sand' : n === 'mud' ? 'mud' : /Rock|bedrock|basalt|sinter/.test(n) ? 'rock' : n === 'pebbles' || n === 'tephra' ? 'hard' : 'soil');

/* ---------------- people ---------------- */

function people(sim, q, now, env) {
  const w = sim.world;
  if (!w.enemies?.length) return;
  const Rn = natureRand(w);
  for (const e of w.enemies) {
    if (e.dead || !e.p || e.vehicle || e.inCar || e.thrown) continue;
    const v = quakePgvAt(q, e.p, now, groundKindAt(w, e.p[0], e.p[2]));
    const I = mmiOf(v);
    if (I < 4.5) continue;
    if (!q.felt.has(e)) {
      q.felt.add(e);
      (w.events ??= []).push({ type: 'shout', pos: [e.p[0], e.p[1] + 1.6, e.p[2]], time: now, name: 'earthquake', voice: voiceOf(e), vs: { fear: 1 } });
    }
    const roof = roofOver(w, e.p);
    if (I >= 6 && env > 0.4) {
      if (roof) {
        // indoors: down, cover, hold on while it shakes
        e.stunnedUntil = Math.max(e.stunnedUntil ?? 0, now + 0.6);
        e.moving = false;
        e.coverQuake = true;
        e.refuge = null;
      } else if (I >= 8 && Rn() < 0.25) knockBack(w, e, { knock: 'knockdown', dv: 1.6, dir: [Rn() - 0.5, 0.2, Rn() - 0.5] }, now);
      else if (I >= 6.5 && Rn() < 0.3) knockBack(w, e, { knock: 'stagger', dv: 0.8, dir: [Rn() - 0.5, 0.1, Rn() - 0.5] }, now);
    }
    // the shaking easing (or outdoors among buildings): out into the open
    if ((roof && env <= 0.4) || (!roof && I >= 6 && !e.refuge)) {
      if (!e.refuge || e.refuge.why !== 'quake') {
        const spot = findRefuge(w, e.p, 'open');
        if (spot) e.refuge = { p: spot, why: 'quake', until: now + 60 };
      }
      e.coverQuake = false;
    }
  }
}

/** Something solid over a man's head (a roof, a floor above)? */
function roofOver(w, p) {
  const { nx, ny, nz, h } = w;
  const x = Math.floor(p[0] / h), z = Math.floor(p[2] / h);
  if (x < 0 || z < 0 || x >= nx || z >= nz) return false;
  const y0 = Math.floor((p[1] + 2.1) / h);
  const y1 = Math.min(ny - 1, y0 + Math.ceil(12 / h));
  for (let y = y0; y <= y1; y++) if (w.mat[x + nx * (y + ny * z)]) return true;
  return false;
}
