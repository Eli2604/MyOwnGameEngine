/**
 * The carrier's flight deck as a file (FEAT-200, PLAN3 HN; the user's decision of 2026-12-19: the carrier, the port
 * … files of their own): ships/ships/carrier-deck, its parts at their real thickness (the hull's 2 cm plates, its red
 * below the waterline, the 3 cm deck, the island's 1 cm walls and its glass, the hatch, the deck's crates), voxelized
 * by models/buildingFile.js at the world's voxel size; the drawn detail (mast, radars, catapults, wires, nets, the hull
 * number, the hull, the helicopter spots), the deck's painted marks (one decal), the sea, the spawn, the hatch and the
 * boat ladder and the fire's start in its `deck` point, as models/carrier.js carrierDeck built them at REV for the
 * carrier the scenes place (210 × 48 m, its deck 11 m over the keel, its waterline at 4 m). Its helicopter spots
 * (0–6, the parameter `helipads`) are its layout's: each spot's marks and its pad shown from a count.
 *
 *   node scripts/makeCarrierFile.mjs            write it
 *   node scripts/makeCarrierFile.mjs --check    its voxels, by material (count and mass), and its drawn detail against
 *                                               the old code's
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { Building, bakeBuilding, standBuilding } from '../src/models/buildingDesign.js';
import { writeObject } from './devObjects.mjs';

export const CARRIER_REV = process.env.REV ?? '1c32e5f1';
export const CARRIER_FILE = 'ships/ships/carrier-deck';
const OLD = await oldModule(CARRIER_REV, 'src/models/carrier.js');
/** The carrier the scenes place (models/carrier.js carrierObject's; carrier, heliBattle). */
const P = { length: 210, beam: 48, deckHeight: 11, draft: 4, helipads: 6, hatchTo: 'below', boatTo: 'islet', boatLabel: 'Boat ladder: to the islet' };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const round = (o) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? r5(v) : v)));

function design() {
  const L = P.length, B = P.beam, D = P.deckHeight, hx = L / 2, hz = B / 2, dr = P.draft;
  const b = Building();
  const GREY = [0.36, 0.37, 0.38];
  // ---- the hull: 2 cm plates (thin(0.02) of the old shell a voxel thick), red below the waterline; hidden (render/hull.js)
  b.part('Hull', 'steel', [0.42, 0.44, 0.46], ['anchored', 'hidden', 'hull', 'surface:paintedSteel', 'vary:0.02']);
  b.part('Hull below the waterline', 'steel', [0.5, 0.15, 0.12], ['anchored', 'hidden', 'hull']);
  const t = 0.02;
  b.box('Hull below the waterline', [-hx, 0, -hz], [hx, t, hz]);
  for (const [lo, hi] of [[0, dr], [dr, D - 0.03]]) {
    const nm = lo === 0 ? 'Hull below the waterline' : 'Hull';
    b.box(nm, [-hx, Math.max(lo, t), -hz], [-hx + t, hi, hz]);
    b.box(nm, [hx - t, Math.max(lo, t), -hz], [hx, hi, hz]);
    b.box(nm, [-hx + t, Math.max(lo, t), -hz], [hx - t, hi, -hz + t]);
    b.box(nm, [-hx + t, Math.max(lo, t), hz - t], [hx - t, hi, hz]);
  }
  // ---- the island (as the old code sized it to the deck)
  const IL = Math.max(11, B * 0.45), IW = Math.max(4.5, B * 0.15), ix = hx * (L > 80 ? 0.15 : 0.25), iz = hz - IW / 2 - 0.75, top = D + Math.max(6, B * 0.19);
  const hatch = [ix - IL / 2 - 2.5, D, iz - 1];
  // ---- the deck: 3 cm of non-skid steel, the hatch's cover cut out of it
  b.part('Flight deck', 'deckSteel', GREY, ['anchored', 'vary:0.015']);
  b.hollow('Flight deck', [-hx, D - 0.03, -hz], [hx, D, hz], [[[hatch[0] - 0.6, D - 0.03, hatch[2] - 0.6], [hatch[0] + 0.6, D, hatch[2] + 0.6]]]);
  b.part('Hatch', 'steel', [0.85, 0.75, 0.1], ['anchored', 'surface:paintedSteel', 'vary:0.02']);
  b.box('Hatch', [hatch[0] - 0.6, D - 0.03, hatch[2] - 0.6], [hatch[0] + 0.6, D, hatch[2] + 0.6]);
  b.part('Hatch coaming', 'steel', [0.8, 0.75, 0.2], ['anchored', 'surface:paintedSteel', 'vary:0.02']);
  b.box('Hatch coaming', [hatch[0] - 0.7, D, hatch[2] - 0.7], [hatch[0] + 0.7, D + 0.3, hatch[2] - 0.69]);
  // ---- the island's walls (1 cm), its windows all round, the tiers above, a door to starboard aft
  const grey = [0.55, 0.57, 0.6];
  b.part('Island', 'steel', grey, ['anchored', 'surface:paintedSteel', 'vary:0.02']);
  b.part('Bridge windows', 'glass', [0.6, 0.7, 0.75], ['anchored', 'vary:0.02']);
  b.part('Island deck', 'steel', [0.5, 0.5, 0.5], ['anchored', 'surface:paintedSteel', 'vary:0.02']);
  /** A shell of plates w thick round [lo, hi] (its floor too if `floor`), its window band [y0, y1] glass `gt` thick. */
  const shell = (lo, hi, w, band, gt, floor, door) => {
    const X0 = lo[0], X1 = hi[0], Z0 = lo[2], Z1 = hi[2], Y0 = lo[1], Y1 = hi[1];
    const walls = [
      [[X0, Y0, Z0], [X0 + w, Y1 - w, Z1]],
      [[X1 - w, Y0, Z0], [X1, Y1 - w, Z1]],
      [[X0 + w, Y0, Z0], [X1 - w, Y1 - w, Z0 + w]],
      [[X0 + w, Y0, Z1 - w], [X1 - w, Y1 - w, Z1]],
    ];
    walls.forEach(([a, c], k) => {
      const holes = [];
      if (band) holes.push([[a[0] - 1, band[0], a[2] - 1], [c[0] + 1, band[1], c[2] + 1]]);
      if (door && k === 1) holes.push([[a[0] - 1, Y0, door[0]], [c[0] + 1, door[2], door[1]]]);
      b.hollow('Island', a, c, holes.map(([l, u]) => [l.map((v, i) => Math.max(v, a[i])), u.map((v, i) => Math.min(v, c[i]))]));
      if (band) b.box('Bridge windows', [k === 1 ? X1 - gt : X0, band[0], k === 3 ? Z1 - gt : Z0], [k === 0 ? X0 + gt : X1, band[1], k === 2 ? Z0 + gt : Z1]);
    });
    b.box('Island', [X0, Y1 - w, Z0], [X1, Y1, Z1]);
    if (floor) b.box('Island', [X0, Y0, Z0], [X1, Y0 + w, Z1]);
  };
  shell([ix - IL / 2, D, iz - IW / 2], [ix + IL / 2, top, iz + IW / 2], 0.01, [top - 2, top - 0.8], 0.012, false, [iz - 0.5, iz + 0.5, D + 2.1]);
  shell([ix - IL / 2 + 1.2, top, iz - IW / 2 + 0.4], [ix + IL / 2 - 2.5, top + 2.2, iz + IW / 2 - 0.3], 0.01, [top + 1.0, top + 1.8], 0.012, false);
  shell([ix - 1.5, top + 2.2, iz - 1.2], [ix + 1.2, top + 3.4, iz + 1.4], 0.01, null, 0, false);
  b.box('Island deck', [ix - IL / 2 + 0.01, D + 3 - 0.004, iz - IW / 2 + 0.01], [ix + IL / 2 - 0.01, D + 3 + 0.004, iz + IW / 2 - 0.01]);
  // its door: a 1 cm steel leaf (sim/doors.js)
  b.part('Island door', 'steel', [0.7, 0.7, 0.68], ['anchored', 'door:island door']);
  b.box('Island door', [ix + IL / 2 - 0.005, D, iz - 0.5], [ix + IL / 2 + 0.005, D + 2.1, iz + 0.5]);
  // the bridge's consoles and papers
  b.part('Consoles', 'plastic', [0.2, 0.22, 0.25], ['density:0.2']);
  b.box('Consoles', [ix - IL / 2 + 0.6, D + 3, iz + IW / 2 - 1.2], [ix + IL / 2 - 0.6, D + 4.2, iz + IW / 2 - 0.6]);
  b.part('Papers', 'paper', [0.85, 0.85, 0.8], ['density:0.4']);
  b.box('Papers', [ix - 1, D + 3, iz - 0.5], [ix + 1, D + 3.6, iz + 0.5]);
  // ---- stacked crates and their paper on the deck aft (where its fire starts)
  b.part('Crates', 'wood', [0.55, 0.42, 0.25], ['density:0.3']);
  b.box('Crates', [-hx + 4, D, hz - 5], [-hx + 6, D + 1.2, hz - 3.6]);
  b.part('Crates’ paper', 'paper', [0.6, 0.5, 0.35], ['density:0.3']);
  b.box('Crates’ paper', [-hx + 4.2, D + 1.2, hz - 4.8], [-hx + 5.8, D + 2.2, hz - 3.8]);

  // ---- what the old code drew and said, at the reference (all six spots: each shown from its count)
  const R = OLD.carrierDeck.build(P, { h: 0.5 });
  const spots = R.props.filter((q) => q.type === 'helipad');
  const spotOf = (x, z) => spots.findIndex((s) => Math.hypot(s.p[0] - x, s.p[2] - z) < 4.5);
  const props = R.props.map((q) => {
    if (q.type === 'helipad') return { ...q, when: { param: 'helipads', min: spots.indexOf(q) + 1 } };
    if (q.type !== 'deckMarks') return q;
    // (a spot's rings shown from its count)
    return { ...q, marks: q.marks.map((m) => (m.disc && spotOf(m.disc[0], m.disc[1]) >= 0 ? { ...m, when: { param: 'helipads', min: spotOf(m.disc[0], m.disc[1]) + 1 } } : m)) };
  });
  const at = standBuilding(b);
  const portals = { hatch: R.portals.find((q) => /Hatch/.test(q.label)), boat: R.portals.find((q) => /Boat/.test(q.label)) };
  const points = {
    origin: { type: 'origin', at: at([0, 0, 0]), note: 'the middle of its keel: the frame its scene places it in (the deck 11 m above it), the bow at +x' },
    deck: {
      type: 'drawing', at: at([0, 0, 0]), kind: 'carrierDeck',
      props: round(props), sea: round(R.sea), spawn: round(R.spawn), ignite: round(R.ignite),
      hatch: round({ p: portals.hatch.p, r: portals.hatch.r, label: portals.hatch.label, arrive: portals.hatch.arrive }),
      boat: round({ p: portals.boat.p, r: portals.boat.r, arrive: portals.boat.arrive }),
      note: 'in its maker’s frame (the keel’s middle): the drawn detail (render/props.js: mast, radars, catapults, wires, nets, number, hull, the spots), the deck’s painted marks (deckMarks), the sea (its waterline, the ship’s size), the spawn, the hatch below and the boat ladder (their portals: the scene says where they go) and where its fire starts',
    },
  };
  return {
    b, layout: { points }, kg: 2.0e7, hp: 50000, zones: 4, name: 'Aircraft carrier flight deck', tags: ['carrier', 'ship', 'deck', 'steel'], category: 'Ships', kind: 'vehicle',
    params: { helipads: { value: 3, min: 0, max: 6, step: 1, label: 'Helicopter spots' } },
    notes: 'The aircraft carrier’s flight deck and hull (a Nimitz-class ship, 210 × 48 m of it, the deck 11 m over the keel), its file its source (FEAT-200, PLAN3 HN): the hull’s 2 cm plates (red below the 4 m waterline; hidden: render/hull.js draws the ship), the 3 cm non-skid deck and its hatch, the island’s 1 cm walls, its bridge windows, its tiers, door, consoles and papers, the crates aft. Its `deck` point the drawn detail, the deck’s marks, the sea, spawn, portals and fire as models/carrier.js reads them; its helicopter spots its parameter.',
  };
}

const args = process.argv.slice(2);
if (process.argv[1]?.endsWith('makeCarrierFile.mjs') && !args.includes('--check')) {
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${CARRIER_FILE}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const R = design();
  const { entry, files } = await bakeBuilding(CARRIER_FILE, R, old);
  await writeObject(ROOT, { entry: { ...entry, params: R.params }, files });
  console.log(CARRIER_FILE, entry.parts.map((p) => p.name.split(' / ').pop()).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

if (args.includes('--check')) {
  const { MODELS } = await import('../src/models/index.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  MODELS.__oldCarrierDeck = OLD.carrierDeck;
  const p = { ...P, helipads: 3 };
  const vox = (type, h) => {
    const { world: w } = buildScene({ world: { size: [212, 25, 52], h, ground: 'none' }, objects: [{ type, params: p, x: 106, z: 26 }] });
    const out = {};
    for (let i = 0; i < w.mat.length; i++) {
      if (!w.mat[i]) continue;
      const M = MATERIALS[w.mat[i]];
      const r = (out[M.name] ??= [0, 0]);
      r[0]++;
      r[1] += (w.dens[i] * (M.density ?? 0) * h ** 3) / 1000;
    }
    return { out, hull: w.hull?.length ?? 0, doors: w.doors?.length ?? w.doorTag?.reduce?.((s, v) => s + (v ? 1 : 0), 0) };
  };
  for (const h of [0.5]) {
    const a = vox('__oldCarrierDeck', h), n = vox('carrierDeck', h);
    const mats = [...new Set([...Object.keys(a.out), ...Object.keys(n.out)])];
    console.log(`voxels at ${h} m: ${mats.map((m) => `${m} ${a.out[m]?.[0] ?? 0} → ${n.out[m]?.[0] ?? 0} (${(a.out[m]?.[1] ?? 0).toFixed(1)} → ${(n.out[m]?.[1] ?? 0).toFixed(1)} t)`).join(', ')}; hull cells ${a.hull} → ${n.hull}`);
  }
  const A = OLD.carrierDeck.build(p, { h: 0.5 }), N = MODELS.carrierDeck.build(p, { h: 0.5 });
  const same = (k) => JSON.stringify(round(A[k])) === JSON.stringify(round(N[k]));
  for (const k of ['props', 'sea', 'spawn', 'portals', 'ignite']) console.log(`${same(k) ? 'ok ' : 'BAD'} ${k}`);
  if (!['props', 'sea', 'spawn', 'portals', 'ignite'].every(same)) process.exitCode = 1;
}
