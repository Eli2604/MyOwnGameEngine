// The shores (PLAN3 BX, requested 2026-11-23): sand banks under the shallows, the swash and the
// ripple marks, wet and dry sand, shells and wrack on the tide line (models/beach.js,
// render/waterOptics.js, render/waterSurface.js, render/ocean.js shoreNear, render/shore.js); dunes
// shaped by the wind with marram on their crests, a blow-out, paths (world/gen/terrain/dunes.js); and a
// fountain's pond as one round sheet inside its ring (render/waterSurface.js basinsOf).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duneProfile, duneLength, duneCrest, duneField, marramCover, DUNE } from '../src/world/gen/terrain/dunes.js';
import { beachGround, beachShore, seaFloor, BAR, BEACH } from '../tools/authoring/lands/beach.js';
import { SWASH, swashReach, swashRun, shoreZone } from '../src/render/waterOptics.js';
import { shoreNear } from '../src/render/ocean.js';
import { shoreLayers, SHORE } from '../src/render/worldSurface.js';
import { PBR } from '../src/render/pbr.js';
import { basinsOf, basinAt, basinSheet, InlandWaterRenderer } from '../src/render/waterSurface.js';
import { shoreShare, tuftBlades, marramTuft, wrackClump, shellDome } from '../src/render/shore.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSand } from '../src/sim/sand.js';
import { MAT } from '../src/sim/materials.js';
import { SCENARIOS } from './scenes.js';

const LONG = { timeout: 10 * 60 * 1000 };
const deg = (slope) => (Math.atan(slope) * 180) / Math.PI;
// the dunes scenario's shore (its beach's parameters, the blow-out and the path as the model lays them)
const P = SCENARIOS.dunes.objects[0].params;
const L = P.length / 2;
const O = { ...P, back: BEACH.back, blowout: { along: -L * 0.42, width: 5, row: 0 }, paths: [{ along: L * 0.4, width: 1.4 }] };

test('a dune\'s profile: a gentle windward slope, the crest downwind of its middle, a slip face at the angle of repose', () => {
  const H = 2;
  const Lw = duneCrest(H), len = duneLength(H);
  assert.equal(duneProfile(0, H), 0);
  assert.equal(duneProfile(-1, H), 0);
  assert.ok(Math.abs(duneProfile(Lw, H) - H) < 1e-9, 'its crest is H high');
  assert.ok(duneProfile(len + 0.01, H) === 0, 'and it ends at the slip face\'s foot');
  assert.ok(Lw > 0.7 * len, `the crest stands well downwind of the middle (${(Lw / len).toFixed(2)} of its length)`);
  // the windward slope: 12° in the mean, nowhere steep; rising all the way
  assert.ok(Math.abs(deg(H / Lw) - DUNE.windward) < 0.01);
  let steep = 0;
  for (let u = 0; u < Lw - 0.05; u += 0.05) {
    const s = (duneProfile(u + 0.05, H) - duneProfile(u, H)) / 0.05;
    assert.ok(s >= 0, 'windward: it rises');
    steep = Math.max(steep, s);
  }
  assert.ok(deg(steep) < 20, `the windward slope at its steepest ${deg(steep).toFixed(1)}°`);
  // the slip face: straight, 32°
  for (let u = Lw + 0.05; u < len - 0.1; u += 0.05) {
    const s = (duneProfile(u, H) - duneProfile(u + 0.05, H)) / 0.05;
    assert.ok(Math.abs(deg(s) - DUNE.lee) < 0.5, `the slip face ${deg(s).toFixed(1)}°`);
  }
  assert.ok(DUNE.lee >= 30 && DUNE.lee <= 34, 'dry sand\'s angle of repose');
  assert.ok(DUNE.lee > 2 * DUNE.windward);
});

test('the dunes stand in rows across the wind: as many crests down the wind as rows, each crest running on along the shore', () => {
  const o = { ...O, blowout: null, paths: [] };
  const crests = (along) => {
    const out = [];
    let prev = duneField(0, along, o);
    for (let s = 0.1; s < o.dunes + 6; s += 0.1) {
      const d = duneField(s, along, o);
      // (a crest: where the windward slope turns into a slip face)
      if (d.lee && !prev.lee && d.row === prev.row) out.push({ s, y: d.y, row: d.row });
      prev = d;
    }
    return out;
  };
  let last = null;
  for (let along = -L; along <= L; along += 2) {
    const c = crests(along);
    assert.equal(c.length, o.rows, `${o.rows} crests down the wind at ${along} (${c.map((q) => q.s.toFixed(1))})`);
    c.forEach((q, r) => {
      assert.equal(q.row, r);
      assert.ok(q.y > 0.3 * o.duneHeight && q.y <= o.duneHeight * 1.01, `a crest ${q.y.toFixed(2)} m`);
      // (the row runs on along the shore: its crest wanders, it does not jump)
      if (last) assert.ok(Math.abs(q.s - last[r].s) < 1.6, `row ${r}'s crest moved ${Math.abs(q.s - last[r].s).toFixed(2)} m in 2 m`);
    });
    last = c;
  }
  // heads and saddles: a row's crest is not one height along the shore
  const ys = [];
  for (let along = -L; along <= L; along += 1) ys.push(crests(along)[1].y);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.3 * o.duneHeight * 0.5, 'heads and saddles along a row');
});

test('the dunes on the beach: gentle to the sea, steep to the land (the wind off the sea); the beach under them unchanged', () => {
  // (the beach before the dunes: the strand, the dry sand as it was)
  for (const s of [-2, 1, 3, 6, 10]) assert.equal(beachGround(s, 3, { ...O, bars: 0 }).y, beachGround(s, 3, { strand: O.strand, dry: O.dry }).y);
  const along = 4;
  let up = 0, down = 0, nUp = 0, nDown = 0;
  for (let s = O.strand + O.dry; s < O.strand + O.dry + O.dunes; s += 0.25) {
    const a = beachGround(s, along, { ...O, paths: [] }), b = beachGround(s + 0.25, along, { ...O, paths: [] });
    assert.equal(a.band, 'dune');
    const slope = (b.y - a.y) / 0.25;
    if (a.dune.lee && b.dune.lee && a.dune.row === b.dune.row && slope < -0.3) (down += -slope), nDown++;
    else if (!a.dune.lee && slope > 0.02) (up += slope), nUp++;
  }
  assert.ok(nUp > 3 * nDown, `more of it faces the sea (${nUp}) than the land (${nDown})`);
  assert.ok(deg(up / nUp) < 18 && deg(down / nDown) > 27, `windward ${deg(up / nUp).toFixed(1)}°, lee ${deg(down / nDown).toFixed(1)}°`);
});

test('a blow-out scoured through the first dune (a hollow, its sand a lobe behind it) and a path cut low through the ridges', () => {
  const bare = { ...O, blowout: null, paths: [] };
  const B = O.blowout;
  // at the first row's crest: the blow-out's floor far under the crest beside it
  let s0 = 0, top = 0;
  for (let s = 0; s < O.dunes / O.rows + 3; s += 0.1) {
    const d = duneField(s, B.along, bare);
    if (d.row === 0 && d.y > top) (top = d.y), (s0 = s);
  }
  const inB = duneField(s0, B.along, O), beside = duneField(s0, B.along + B.width, O);
  assert.ok(inB.blow > 0.9, 'in the blow-out');
  assert.ok(inB.y < 0.25 * top && beside.y > 0.7 * top, `its floor ${inB.y.toFixed(2)} m under a ${top.toFixed(2)} m crest (beside it ${beside.y.toFixed(2)})`);
  assert.equal(beside.blow, 0);
  // its sides rise to the dune (a bowl), and the sand it lost lies as a lobe downwind of the slip face
  assert.ok(duneField(s0, B.along + B.width * 0.4, O).y > inB.y + 0.2);
  const behind = s0 + top / Math.tan((DUNE.lee * Math.PI) / 180) + 1.2;
  assert.ok(duneField(behind, B.along, O).y > duneField(behind, B.along, bare).y + 0.2, 'a lobe behind it');
  assert.equal(marramCover(inB), 0, 'bare: no marram in it');
  // the path: through every ridge, low, no marram on it; the dune stands beside it
  const Pth = O.paths[0];
  for (let s = 0; s < O.dunes; s += 0.5) {
    const c = Pth.along + 1.4 * Math.sin(s * 0.22 + Pth.along);
    const on = duneField(s, c, O), off = duneField(s, c, bare);
    assert.ok(on.path > 0.99);
    assert.ok(on.y <= 0.27 * off.y + 1e-9, `the path at ${s}: ${on.y.toFixed(2)} of ${off.y.toFixed(2)}`);
    assert.equal(marramCover(on), 0);
    assert.equal(duneField(s, c + 4, O).path, 0);
  }
});

test('marram grass: in tufts on the crests and the sides of the dunes, none on the beach, in the blow-out or on the path', () => {
  const zw = 10, sea = P.seaLevel;
  const S = beachShore(L, zw, sea, O);
  assert.ok(S.marram.length > 600, `${S.marram.length} tufts`);
  let crest = 0, foot = 0, relSum = 0;
  for (const [x, y, z, hgt, turn] of S.marram) {
    const s = zw - z, s1 = s - O.strand - O.dry;
    assert.ok(Math.abs(x) <= L + 0.5 && s1 >= 0, 'on the dunes, behind the beach');
    const g = beachGround(s, x, O);
    assert.ok(Math.abs(y - (sea + g.y - 0.04)) < 1e-9, 'rooted in the ground');
    assert.ok(hgt >= 0.5 && hgt <= 1.2 && turn >= 0 && turn < 6.3, `a tuft ${hgt.toFixed(2)} m`);
    const d = g.dune;
    assert.ok(d.blow <= 0.3 && d.path <= 0.25, 'none in the blow-out, none on the path');
    relSum += d.rel;
    if (d.rel > 0.6) crest++;
    else if (d.rel < 0.15) foot++;
  }
  // the ground itself: how much of it is crest, how much foot
  let gCrest = 0, gFoot = 0, gRel = 0, n = 0;
  for (let x = -L; x < L; x += 0.5)
    for (let s1 = 0; s1 < O.dunes + 2.5; s1 += 0.5) {
      const d = duneField(s1, x, O);
      gRel += d.rel;
      n++;
      if (d.rel > 0.6) gCrest++;
      else if (d.rel < 0.15) gFoot++;
    }
  assert.ok(relSum / S.marram.length > 1.2 * (gRel / n), `the tufts stand higher on the dunes (${(relSum / S.marram.length).toFixed(2)}) than the ground does in the mean (${(gRel / n).toFixed(2)})`);
  assert.ok(crest / gCrest > 4 * (foot / Math.max(1, gFoot)), `thick on the crests (${crest} on ${gCrest} cells), thin at the feet (${foot} on ${gFoot})`);
  // the cover: the crest over the windward side over the foot; thinner on the slip face
  const d = (rel, lee = false) => ({ row: 0, rel, lee, blow: 0, path: 0 });
  assert.ok(marramCover(d(0.95)) > marramCover(d(0.4)) && marramCover(d(0.4)) >= marramCover(d(0.2)) && marramCover(d(0.2)) > marramCover(d(0.05)));
  assert.ok(marramCover(d(0.7, true)) < marramCover(d(0.7)));
  assert.equal(marramCover({ row: -1, rel: 0, lee: false, blow: 0, path: 0 }), 0);
  // the same shore every time; no tufts without the wind-shaped dunes (the old turf voxels then)
  assert.deepEqual(beachShore(L, zw, sea, O).marram.slice(0, 20), S.marram.slice(0, 20));
  assert.equal(beachShore(L, zw, sea, { ...O, rows: 0 }).marram.length, 0);
});

test('sand banks: a bar under the shallows some metres out, a trough inside it, a channel through it; a ridge and runnel close in', () => {
  const o = { ...O, bars: 1 };
  let withBar = 0, gaps = 0;
  for (let along = -40; along <= 40; along += 1) {
    // the bottom out from the waterline: down into the trough, up onto the bar, down again
    let crest = -9, at = 0;
    for (let out = 5; out < 14; out += 0.1) {
      const f = seaFloor(out, along, o);
      assert.ok(f.y < 0, 'under the water');
      if (f.y > crest) (crest = f.y), (at = out);
    }
    let trough = 0;
    for (let out = 1; out < at; out += 0.1) trough = Math.min(trough, seaFloor(out, along, o).y);
    if (crest > trough + 0.3 && at > 5.1) {
      withBar++;
      assert.ok(crest > -0.9 && crest < -0.1, `the bar's crest ${crest.toFixed(2)} m under the still sea`);
      assert.ok(Math.abs(at - BAR.at) < 2.5, `${at.toFixed(1)} m out`);
      assert.equal(beachGround(-at, along, o).band, 'bar');
      assert.ok(seaFloor(at + 6, along, o).y < crest - 0.8, 'deeper beyond it');
    } else gaps++;
  }
  assert.ok(withBar > 50 && gaps >= 3, `a bar along ${withBar} m of 81, a channel through it (${gaps} m)`);
  // the inner ridge: with bars 2, a low rise ~3 m out
  const a = seaFloor(BAR.inner, 0, { ...o, bars: 2 }).y, b = seaFloor(BAR.inner, 0, o).y;
  assert.ok(a > b + 0.15 && a < 0);
  // the old shore (no bars): as it was
  assert.ok(Math.abs(beachGround(-3, 0, {}).y + 0.7) < 1e-9 && beachGround(-3, 0, {}).band === 'sea');
});

test('the swash: up fast and back slower, its reach by the waves; wet sand under it, dry sand over it', () => {
  assert.equal(swashRun(0), 0);
  assert.ok(Math.abs(swashRun(SWASH.up) - 1) < 1e-9, 'at its reach when the uprush ends');
  assert.ok(swashRun(0.9999) < 0.01 && swashRun(1) === 0, 'drained back at the end');
  assert.ok(SWASH.up < 0.5, 'the uprush is the shorter part');
  for (let p = 0.01; p < SWASH.up; p += 0.01) assert.ok(swashRun(p) > swashRun(p - 0.01), 'rising');
  for (let p = SWASH.up + 0.01; p < 1; p += 0.01) assert.ok(swashRun(p) < swashRun(p - 0.01), 'falling');
  // the foam's edge moves with the waves: a place on the strand is under the sheet, then bare, each cycle
  const R = swashReach(1.7);
  const hgt = 0.5 * R;
  let under = 0, flips = 0, was = null;
  for (let t = 0; t < 3 * SWASH.T; t += 0.05) {
    const u = hgt < R * swashRun(t / SWASH.T);
    if (was !== null && u !== was) flips++;
    was = u;
    if (u) under++;
  }
  assert.equal(flips, 6, 'covered and bared once a wave');
  assert.ok(under > 0.2 * 60 * 3 * SWASH.T * 0.2 && under < 0.8 * (3 * SWASH.T) / 0.05);
  // the reach: by the waves' height, a hand's breadth in a calm, capped
  assert.ok(Math.abs(swashReach(0) - SWASH.min) < 1e-9 && swashReach(1) > swashReach(0.3) && swashReach(8) === SWASH.max);
  // wet and dry by the height over the water
  assert.equal(shoreZone(-0.3, R), 'under');
  assert.equal(shoreZone(0.5 * R, R), 'wet');
  assert.equal(shoreZone(R + 0.05, R), 'dry');
  // up the beach's own profile: under water, then the strand washed wet, then dry sand, in that order
  const zones = [];
  for (let s = -3; s < O.strand + O.dry; s += 0.25) {
    const z = shoreZone(beachGround(s, 0, O).y, R);
    if (zones[zones.length - 1] !== z) zones.push(z);
  }
  assert.deepEqual(zones, ['under', 'wet', 'dry']);
  // and the surface's layers (render/worldSurface.js): the wet sand's layer under the water, sand over
  // it (drawn wet up to the swash's reach in the shader: render/waterSurface.js addUnderwater wet)
  const ys = [-0.5, SHORE.under - 0.02, SHORE.under + 0.05, SHORE.wet + 0.05, 1.5];
  const lay = new Uint8Array(ys.length).fill(PBR.sand);
  const pos = new Float32Array(ys.length * 3);
  ys.forEach((y, k) => (pos[k * 3 + 1] = 3 + y));
  shoreLayers(lay, pos, ys.length, 3);
  assert.deepEqual(Array.from(lay), [PBR.wetSand, PBR.wetSand, PBR.sand, PBR.sand, PBR.sand]);
  assert.ok(Math.abs(SHORE.wet - swashReach(1.7)) < 0.08, 'the wet sand reaches about as high as a fresh breeze\'s swash');
});

test('the shore on the sea\'s depth map: the ground within reach of the water, fading inland; none far from it', () => {
  // a 12 × 10 map: water in the columns x < 4 (depth bytes > 0), land beyond
  const nx = 12, nz = 10;
  const D = new Uint8Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < 4; x++) D[x + nx * z] = 40;
  const N = shoreNear(D, nx, nz, 5);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < 4; x++) assert.equal(N[x + nx * z], 255, 'over the water');
    assert.equal(N[4 + nx * z], Math.round(255 * 0.8), 'the first column of land');
    assert.ok(N[6 + nx * z] < N[5 + nx * z] && N[6 + nx * z] > 0);
    for (let x = 9; x < nx; x++) assert.equal(N[x + nx * z], 0, 'inland: not the shore');
  }
  // no water: no shore
  assert.ok(shoreNear(new Uint8Array(16), 4, 4, 5).every((v) => v === 0));
});

test('the tide line: wrack in clumps and shells where the high water left them, at the top of the wet strand', () => {
  const zw = 10, sea = P.seaLevel;
  const S = beachShore(L, zw, sea, O);
  assert.ok(S.wrack.length > 25 && S.shells.length > 40, `${S.wrack.length} clumps of wrack, ${S.shells.length} shells on ${2 * L} m`);
  let onLine = 0;
  for (const [x, y, z, size] of S.wrack) {
    const s = zw - z;
    assert.ok(Math.abs(x) <= L + 0.5);
    assert.ok(s > O.strand - 0.7 && s < O.strand + 3, `wrack ${s.toFixed(2)} m up the beach`);
    assert.ok(y > sea + 0.1 && y < sea + 0.6, 'over the still water, low on the beach');
    assert.ok(size > 0.1 && size < 0.6);
    if (Math.abs(s - O.strand - 0.25) < 0.75) onLine++;
  }
  assert.ok(onLine > 0.75 * S.wrack.length, 'most of it along one line');
  // (in patches along the line: some stretches thick with it, some bare)
  const per = new Array(Math.ceil((2 * L) / 4)).fill(0);
  for (const q of S.wrack) per[Math.min(per.length - 1, Math.floor((q[0] + L) / 4))]++;
  assert.ok(Math.max(...per) >= 3 * Math.max(1, Math.min(...per)), `in patches: ${per}`);
  let strewn = 0;
  for (const [, y, z, size] of S.shells) {
    const s = zw - z;
    assert.ok(s >= 0 && s < O.strand + 1.5 && y > sea - 0.12);
    assert.ok(size >= 0.035 && size <= 0.09, 'a shell a few centimetres long');
    if (s < O.strand - 0.8) strewn++;
  }
  assert.ok(strewn > 0 && strewn < 0.4 * S.shells.length, 'a few strewn down the strand, most by the line');
  assert.deepEqual(beachShore(L, zw, sea, { ...O, tideLine: 0 }).wrack, []);
});

test('what is drawn of it scales with the hardware: every level some, the better ones more', () => {
  const d = QUALITY_LEVELS.map((n) => QUALITY_PRESETS[n].shore);
  for (let k = 1; k < d.length; k++) assert.ok(d[k] < d[k - 1], 'each level down draws less');
  assert.ok(d[d.length - 1] > 0, 'the lowest still has its marram');
  assert.equal(shoreShare(1000, QUALITY_PRESETS.high.shore), 1000);
  assert.equal(shoreShare(1000, QUALITY_PRESETS.ultra.shore), 1000);
  assert.ok(shoreShare(1000, QUALITY_PRESETS.medium.shore) < 1000 && shoreShare(1000, QUALITY_PRESETS.lowest.shore) >= 200);
  assert.ok(tuftBlades(QUALITY_PRESETS.ultra.shore) > tuftBlades(QUALITY_PRESETS.high.shore) && tuftBlades(QUALITY_PRESETS.high.shore) > tuftBlades(QUALITY_PRESETS.low.shore));
  // the meshes: a tuft's blades rise from one root and bend by their height; wrack and shells lie still
  const T = marramTuft(16);
  const p = T.getAttribute('position'), b = T.getAttribute('aBend');
  assert.equal(p.count, 16 * 10);
  let top = 0;
  for (let v = 0; v < p.count; v++) {
    assert.ok(p.getY(v) >= 0 && Math.hypot(p.getX(v), p.getZ(v)) < 1);
    if (p.getY(v) < 1e-6) assert.equal(b.getX(v), 0, 'held at the root');
    top = Math.max(top, p.getY(v));
    assert.ok(b.getX(v) >= 0 && b.getX(v) <= 1);
  }
  assert.ok(top > 0.7 && top <= 1, `a tuft ${top.toFixed(2)} high (of 1)`);
  assert.ok(marramTuft(16).index.count < 3000, 'a few hundred triangles a tuft');
  for (const g of [wrackClump(), shellDome()]) assert.ok(Array.from(g.getAttribute('aBend').array).every((v) => v === 0));
});

test('the beach built with it: dunes over the sea, the sea\'s shelf starting beyond the bank, sand blowing off the crests', LONG, () => {
  const sim = createSimulation({
    world: { size: [14, 9, 58], h: 0.25, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'beach', params: { ...P, length: 14, depth: 58, offshore: 12 }, x: 7, z: 29 }],
  });
  const w = sim.world;
  assert.ok(w.sea && w.sea.shelfFrom > BAR.at, 'the shelf starts beyond the bank');
  assert.ok(w.shore.marram.length > 80 && w.shore.wrack.length > 3 && w.shore.shells.length > 5);
  const zw = 29 + 29 - 12;
  const top = (x, z) => (w.colTop[Math.floor(x / w.h) + w.nx * Math.floor(z / w.h)] + 1) * w.h;
  // every tuft stands on the sand (within a voxel of its top), inside the world
  for (const [x, y, z] of w.shore.marram) {
    assert.ok(x >= 0 && x <= 14 && z >= 0 && z < zw - P.strand - P.dry + 0.5);
    assert.ok(Math.abs(top(Math.min(13.9, x), z) - y) < 0.6, `a tuft at ${y.toFixed(2)}, the ground ${top(Math.min(13.9, x), z).toFixed(2)}`);
  }
  // no turf voxels: the marram is drawn, tuft by tuft
  let grass = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === MAT.grass) grass++;
  assert.equal(grass, 0);
  // the voxels follow the profile: a crest over the beach, the bank under the water
  const x = 9;
  let hi = 0;
  for (let z = 0; z < zw - P.strand - P.dry; z += 0.25) hi = Math.max(hi, top(x, z));
  assert.ok(hi > w.sea.level + 2 && hi < 8.9, `the dunes' crest ${(hi - w.sea.level).toFixed(2)} m over the sea`);
  assert.ok(top(x, zw + 6) < w.sea.level && top(x, zw - 8) > w.sea.level);
  // a strong wind off the sea: the dry sand moves, most on the dunes' crests, little in their lee
  const fake = { world: w, weather: { windSpeed: 13, windDir: 270, rain: 0, sunshine: 0.8, ambient: 18 } };
  for (let t = 0; t < 4; t++) stepSand(fake, 1);
  const F = w.sand;
  let qCrest = 0, nCrest = 0, qLee = 0, nLee = 0;
  for (const c of F.cols) {
    const cx = c % w.nx, cz = Math.floor(c / w.nx);
    const d = beachGround(zw - (cz + 0.5) * w.h, (cx + 0.5) * w.h - 7, { ...P, back: BEACH.back, blowout: null, paths: [] }).dune;
    if (!d || d.row < 0) continue;
    if (!d.lee && d.rel > 0.8) (qCrest += F.q[c]), nCrest++;
    else if (d.lee && d.rel < 0.5) (qLee += F.q[c]), nLee++;
  }
  assert.ok(nCrest > 50 && nLee > 50);
  assert.ok(qCrest / nCrest > 0, 'sand blows off the crests');
  assert.ok(qCrest / nCrest > 2 * (qLee / nLee), `more on the crests (${(qCrest / nCrest).toExponential(2)}) than in their lee (${(qLee / nLee).toExponential(2)} kg/m/s)`);
});

test('a fountain\'s pond is drawn as one round sheet at one level, inside its stone ring', LONG, () => {
  const sim = createSimulation({ world: { size: [40, 9, 14], h: 0.3, ground: 'concrete' }, exposure: 'outdoor', objects: [{ type: 'castleCourt', params: {}, x: 21, z: 7, y: 4.5 }], weather: { windSpeed: 0, rainRate: 0 }, noFire: true });
  const w = sim.world;
  const F = w.fountains[0];
  const check = (label) => {
    const basins = basinsOf(w);
    assert.equal(basins.length, 1, `${label}: one basin`);
    const B = basins[0];
    assert.equal(B.r, F.pond.r);
    assert.ok(B.level <= F.pond.c[1] + 0.01 && B.level > F.pond.c[1] - 0.35, `${label}: its level ${B.level.toFixed(3)} at the brim (${F.pond.c[1]}), not over it`);
    assert.ok(B.depth > 0.4 && B.depth <= F.pond.depth + 1e-9);
    // drawn: nothing of the water's surface outside the ring's inner edge, all of it at the one level
    const added = [];
    const R = new InlandWaterRenderer({ add: (m) => added.push(m), remove() {} });
    R.setWorld(w);
    R.update(1, {});
    assert.equal(added.length, 1);
    const p = added[0].geometry.getAttribute('position');
    let far = 0;
    for (let v = 0; v < p.count; v++) {
      const r = Math.hypot(p.getX(v) - B.c[0], p.getZ(v) - B.c[1]);
      assert.ok(r <= B.r + 1e-6, `${label}: a vertex ${r.toFixed(2)} m out (the water's radius ${B.r})`);
      assert.ok(Math.abs(p.getY(v) - B.level) < 1e-6, `${label}: one level`);
      far = Math.max(far, r);
    }
    assert.ok(far > B.r - 1e-6, 'out to the ring all round');
    // one colour, one depth across it (no two-tone steps)
    const c = added[0].geometry.getAttribute('color'), d = added[0].geometry.getAttribute('aIWD');
    for (let v = 1; v < p.count; v++) {
      assert.equal(c.getX(v), c.getX(0));
      assert.equal(c.getZ(v), c.getZ(0));
      assert.equal(d.getX(v), d.getX(0));
    }
    // a mirror level for it (render/waterMirror.js)
    assert.ok(R.levels.some((Lv) => Math.abs(Lv.y - B.level) < 1e-6));
    return B;
  };
  const B = check('at the start');
  // the sheet itself: a closed disc
  const S = basinSheet(B, 40, 3);
  assert.equal(S.pos.length / 3, 1 + 40 * 3);
  assert.equal(S.idx.length, 40 * 3 + 2 * 40 * 6);
  // the pond's own voxels are the basin's, the ground outside the ring is not
  assert.ok(basinAt([B], B.c[0] + B.r - 0.1, B.c[1], B.level));
  assert.equal(basinAt([B], B.c[0] + B.r + 2, B.c[1], B.level), null);
  // water standing a voxel higher on part of it (the grid's steps, a hose's water): still one sheet at the level
  const i = w.idx(Math.floor((B.c[0] + 0.6) / w.h), Math.floor((B.level + 0.1) / w.h), Math.floor(B.c[1] / w.h));
  if (!w.mat[i]) {
    w.mat[i] = MAT.water;
    w.colTop[Math.floor((B.c[0] + 0.6) / w.h) + w.nx * Math.floor(B.c[1] / w.h)] = Math.floor((B.level + 0.1) / w.h);
    w.geomVersion++;
  }
  check('with a voxel heaped on it');
  // and with the fountain running
  for (let t = 0; t < 5; t += 0.1) sim.step(0.1);
  check('with the jets playing');
});

test("the shallows' depth smoothed over a beach's terraces (the sea's shore foam a thin line, not a white field per terrace); a quay's wall kept", async () => {
  const { shallowDepth } = await import('../src/render/ocean.js');
  // (a beach: a quarter metre deeper every 12 columns from the waterline at x = 10; beyond x = 70 a quay: 3 m deep at once)
  const nx = 100, nz = 4;
  const raw = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) raw[x + nx * z] = x < 10 ? 0 : x < 70 ? 0.25 * (1 + Math.floor((x - 10) / 12)) : 3;
  const d = shallowDepth(raw, nx, nz, 10);
  // (along the beach: rising steadily, no flat tread of a whole terrace)
  let flat = 0;
  for (let x = 20; x < 58; x++) {
    assert.ok(d[x + 1] >= d[x] - 1e-6, `deeper out to sea at ${x}`);
    if (d[x + 1] - d[x] < 0.002) flat++;
  }
  assert.ok(flat < 4, `${flat} columns flat along the slope`);
  assert.equal(d[5], 0, 'land stays land');
  assert.ok(d[85] > 2.9 && d[69] < 1.6, `the quay's wall kept: ${d[69].toFixed(2)} → ${d[85].toFixed(2)}`);
});

test('driftwood: weathered logs drawn on the drift line (render/shore.js driftLog), not voxel pods', async () => {
  const { driftLog } = await import('../src/render/shore.js');
  const { cloneScene } = await import('./scenes.js');
  const sim = createSimulation(cloneScene(SCENARIOS.dunes));
  const w = sim.world;
  const D = w.shore?.drift ?? [];
  assert.ok(D.length >= 2, `${D.length} logs`);
  for (const [x, y, z, len, , r] of D) {
    assert.ok(len > 1.2 && len < 4 && r > 0.08 && r < 0.2, `a log ${len.toFixed(2)} m long, ${r.toFixed(2)} thick`);
    // (lying on the sand, not over the sea, and no wood voxels where it lies)
    assert.ok(y > w.sea.level, 'above the sea');
    const ix = Math.floor(x / w.h), iz = Math.floor(z / w.h);
    for (let iy = 0; iy < w.ny; iy++) assert.notEqual(w.mat[w.idx(ix, iy, iz)], MAT.wood, 'no wood voxel under it');
  }
  // (the log: grey-brown, matt vertex colours, cracks darker; closed ends)
  const g = driftLog(3);
  const c = g.attributes.color.array;
  let lo = 1, hi = 0;
  for (let k = 0; k < c.length; k += 3) {
    const l = (c[k] + c[k + 1] + c[k + 2]) / 3;
    lo = Math.min(lo, l);
    hi = Math.max(hi, l);
    assert.ok(c[k] >= c[k + 2], 'warm grey, not blue');
  }
  assert.ok(lo < 0.4 && hi > 0.55, `grain and cracks: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  assert.ok(g.index.count > 200);
});
