/**
 * An object made from a real 3D file (PLAN2 L; FEAT-200 WP-MODELFILES4B: was models/imported.js; its placement is a model
 * file, public/library/models/imported.json, whose hook names `importedBuild`, models/recordModel.js: what it lays is
 * worked out from its library entry's cells, test functions over them, which a model file cannot hold): a model library entry (objects/modelLibrary.js),
 * by its id. Simulated as hidden voxels of its parts' materials over its shape, its mesh drawn over
 * them (render/statue.js, as a scanned object: library/models/scannedProp.json), so it burns, chars, glows,
 * melts, breaks and flies apart by what each part is made of:
 *
 *   voxels  its own cells, made from the mesh (each part its material: a chair's wooden seat burns,
 *           its steel legs do not); thinner than a world voxel, a part still fills that voxel;
 *   hull    its convex hull, filled; box: its box, filled (both of the material most of it is).
 *
 * Its weight, when its entry gives one, spreads over its voxels (their density); else they are
 * solid. Not in the library (a scene from another browser, an entry deleted): the copy of its shape
 * the scene kept (params.def, when it was small enough: embedDef) stands there as its voxels; with no
 * copy, a magenta and black checkered cube, the missing-model sign, named (params.name) in the
 * outliner, until the model is in the library again.
 *
 *   importedParams(E, scale)   an object's params for a scene (its id, name, a copy of what builds it when small)
 *   rigAnimalParams(E, size)   a rigged object placed as the animal it moves as, or null
 *   embedDef(E)                the copy of its shape a scene keeps (null: too big)
 *   entryFor(p)                what builds it: the library's entry, else the scene's copy, else null
 *   importedBuild(p, h)        what it lays and makes at voxel size h (its prims, its mesh's prop, its lights, …)
 */
import { getEntry, shapeCells, dominantMaterial, solidMass } from '../objects/modelLibrary.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { normalizeWind } from '../objects/wind.js';
import { normalizeMotion, motionWindOf, motionPartWind } from '../objects/motionMap.js';
import { pieceLightsFromEntry } from '../rig/pieceLightWorld.js';
import { coatingBuild } from '../objects/coatings.js';
import { floatsAsShip, vesselFloat, gangwayBoxes } from '../sim/shipAfloat.js';
import { holdsOf } from '../sim/handHolds.js';
import { objectLinesBuilt, embeddedLines } from '../objects/objectLines.js';
import R from '../files/rules/importedObject.json' with { type: 'json' };

export const MISSING_SIZE = R.missingSize;
/** The most a scene keeps of an object's shape as its own copy (its cells' text, characters). */
export const EMBED_MAX = R.embedMax;

/**
 * An object's params for a scene (Edit world, the 📦 Objects module's Place): its library id, its name
 * (the missing sign says it) and, when small, a copy of what builds it (its shape, parts, collision,
 * weight): the scene then builds it where the library does not have it.
 */
export function importedParams(E, scale = 1) {
  const p = { id: E.id, name: E.name, scale };
  const def = embedDef(E);
  if (def) p.def = def;
  // (an airport's layout carried with it: placed, it is an airport station wherever the library is not, WP-AIR2)
  if (E.airport?.custom) p.airport = JSON.parse(JSON.stringify(E.airport));
  return p;
}
/**
 * A rigged object (its entry's rig: objects/rigFit.js, a camel) placed as what it is: an animal of the
 * species it moves as, its body this object (library/models/animal.json body; render/fittedBeast.js). Else null.
 */
export function rigAnimalParams(E, size = 1) {
  if (E?.rig?.kind !== 'quadruped') return null;
  return { species: E.rig.like ?? 'horse', body: E.id, count: 1, range: R.animal.range, size: Math.min(R.animal.size[1], Math.max(R.animal.size[0], size)) };
}
export function embedDef(E) {
  if (!E?.shape?.cells || E.shape.cells.length > EMBED_MAX) return null;
  const { _cells, ...shape } = E.shape;
  return { name: E.name, shape, parts: E.parts.map((q) => ({ name: q.name, color: q.color, material: q.material })), ...(Array.isArray(E.pieces) && E.pieces.length ? { pieces: E.pieces } : {}), collision: E.collision, kg: E.kg ?? null, ...(E.coatings?.length ? { coatings: E.coatings } : {}), ...(E.holds?.length ? { holds: E.holds } : {}), ...embeddedLines(E) };
}
/** What builds it: the library's entry, else the scene's copy (marked: not the library's), else null. */
export function entryFor(p) {
  const E = getEntry(p?.id);
  if (E) return E;
  if (p?.def?.shape?.cells) return { id: p.id, name: p.def.name ?? p.name ?? 'Object', parts: p.def.parts ?? [], ...(p.def.pieces?.length ? { pieces: p.def.pieces } : {}), collision: p.def.collision ?? { mode: 'voxels' }, kg: p.def.kg ?? null, shape: p.def.shape, ...(p.def.coatings?.length ? { coatings: p.def.coatings } : {}), ...(p.def.holds?.length ? { holds: p.def.holds } : {}), ...(p.def.lines?.length ? { lines: p.def.lines } : {}), ...(p.def.sails?.length ? { sails: p.def.sails } : {}), embedded: true };
  return null;
}

/** How it moves in the wind (objects/wind.js), for its drawing: its wind and its parts' (by material name). */
function windOf(E) {
  // (its motion map's wind, else its own wind, else its parts' as their physics says: objects/motionMap.js)
  const M = normalizeMotion(E);
  const wind = motionWindOf(E);
  if (!wind) return {};
  const partWind = motionPartWind(E);
  return { wind, partWind, ...(M ? { motion: M } : {}) };
}

/** The missing-model sign: a checkered cube (magenta and black), drawn as voxels. */
function missing(h) {
  const s = Math.max(MISSING_SIZE, h * 2);
  const half = s / 2;
  const q = s / 2;
  const prims = [];
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < 2; k++)
        prims.push({ shape: 'box', min: [-half + i * q, j * q, -half + k * q], max: [-half + (i + 1) * q, (j + 1) * q, -half + (k + 1) * q], material: 'plaster', color: (i + j + k) % 2 ? [0.05, 0.05, 0.05] : [1, 0, 1], variation: 0 });
  return { prims, missing: true };
}

/**
 * What it lays and makes at voxel size h (the model file's `importedBuild`): its voxels of its parts' materials (hidden),
 * its weight over them, where it is set alight, its mesh's prop, its lights, coatings, hand holds, lines and sails; a
 * ship of the library afloat with her gangway. Not in the library and no copy kept: the missing-model sign.
 */
export function importedBuild(p, h) {
  const E = entryFor(p);
  const S = E?.shape;
  if (!S?.n || !S.cells) return missing(h);
  const k = p.scale > 0 ? p.scale : 1;
  const mode = E.collision?.mode ?? 'voxels';
  // its own lines and sails (the Objects editor's 🔌 Lines, objects/objectLines.js; WP-OBJCABLE): every copy's own, on the
  // one line simulation, each end tied where it is on its part; the mesh's own sails its cloth stands for hidden there and
  // left out of its voxels (the cloth hangs in the air they took). (Afloat, her float moves her and the pins would not
  // follow: her lines are left to her mesh there, known-limitations.md)
  const rigged = !(k === 1 && floatsAsShip(E)) && (E.lines?.length || E.sails?.length) ? objectLinesBuilt(E, k) : null;
  const clothed = new Set(rigged?.hideParts ?? []);
  const voxelled = (q) => !clothed.has(String(q.name).replace(/^object \/ /, ''));
  const mn = S.min.map((v) => v * k);
  const mx = S.max.map((v) => v * k);
  const used = new Set();
  const prims = [];
  if (mode === 'voxels') {
    const cells = shapeCells(E);
    const [nx, ny, nz] = S.n;
    const c = S.cell * k;
    const o = S.origin.map((v) => v * k);
    // the material of each cell (a part's number + 1 → its material's name)
    const matOf = (v) => E.parts[v - 1]?.material ?? 'wood';
    let test;
    if (c >= h * 0.999) {
      // its cells as big as the world's voxels or bigger: each voxel takes the cell it is in
      test = (x, y, z) => {
        const i = Math.floor((x - o[0]) / c), j = Math.floor((y - o[1]) / c), q = Math.floor((z - o[2]) / c);
        if (i < 0 || j < 0 || q < 0 || i >= nx || j >= ny || q >= nz) return 0;
        return cells[i + nx * (j + ny * q)];
      };
    } else {
      // finer than the world's voxels: a voxel takes the part that has a cell in it (the most of
      // them), so a thin leg or rail is still there (its voxels lie at h multiples from the origin)
      const key = (x, y, z) => `${Math.round(x / h)},${Math.floor(y / h)},${Math.round(z / h)}`;
      const tally = new Map();
      for (let q = 0; q < nz; q++)
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const v = cells[i + nx * (j + ny * q)];
            if (!v) continue;
            const K = key(o[0] + (i + 0.5) * c, o[1] + (j + 0.5) * c, o[2] + (q + 0.5) * c);
            let t = tally.get(K);
            if (!t) tally.set(K, (t = new Map()));
            t.set(v, (t.get(v) ?? 0) + 1);
          }
      const coarse = new Map();
      for (const [K, t] of tally) {
        let best = 0, bn = 0;
        for (const [v, n] of t) if (n > bn) (bn = n), (best = v);
        coarse.set(K, best);
      }
      test = (x, y, z) => coarse.get(key(x, y, z)) ?? 0;
    }
    const mats = [...new Set(E.parts.map((q) => q.material))];
    for (const m of mats) {
      const ids = new Set(E.parts.map((q, i) => (q.material === m && voxelled(q) ? i + 1 : 0)).filter(Boolean));
      prims.push({ shape: 'custom', bounds: [mn.map((v) => v - h), mx.map((v) => v + h)], test: (x, y, z) => ids.has(test(x, y, z)), material: m, hidden: true });
      used.add(m);
    }
  } else {
    const m = dominantMaterial(E);
    used.add(m);
    if (mode === 'hull' && S.hull?.length)
      prims.push({ shape: 'custom', bounds: [mn, mx], test: (x, y, z) => S.hull.every(([a, b, c, d]) => a * x + b * y + c * z <= d * k + 1e-6), material: m, hidden: true });
    else prims.push({ shape: 'box', min: mn, max: mx, material: m, hidden: true });
  }
  // its weight over its voxels: the density they take (at most solid)
  if (E.kg) {
    const vol = (mode === 'voxels' ? solidMass(E, k) : ((mx[0] - mn[0]) * (mx[1] - mn[1]) * (mx[2] - mn[2]) * (MATERIALS[MAT[[...used][0]]]?.density ?? R.fallbackDensity)) * (mode === 'hull' ? R.hullShare : 1)) || 1;
    const d = Math.min(1, (E.kg * k ** 3) / vol);
    for (const q of prims) q.density = d;
  }
  // set alight (Burning at start): at the lowest cell of a part that burns, a small flame held there
  const burns = [...used].filter((m) => MATERIALS[MAT[m]]?.combustible);
  let ignite;
  if (burns.length) {
    let at = [0, (mn[1] + mx[1]) / 2, 0];
    const cells = shapeCells(E);
    const [nx, ny, nz] = S.n;
    const ok = new Set(E.parts.map((q, i) => (burns.includes(q.material) ? i + 1 : 0)).filter(Boolean));
    found: for (let j = 0; j < ny; j++)
      for (let q = 0; q < nz; q++)
        for (let i = 0; i < nx; i++)
          if (mode !== 'voxels' ? cells[i + nx * (j + ny * q)] : ok.has(cells[i + nx * (j + ny * q)])) {
            at = [S.origin[0] + (i + 0.5) * S.cell, S.origin[1] + (j + 0.5) * S.cell, S.origin[2] + (q + 0.5) * S.cell].map((v) => v * k);
            break found;
          }
    ignite = { p: at, radius: Math.max(h * R.ignite.voxels, R.ignite.radius), materials: burns, power: R.ignite.power };
  }
  const radius = Math.hypot(Math.max(Math.abs(mn[0]), Math.abs(mx[0])), Math.max(Math.abs(mn[2]), Math.abs(mx[2]))) + R.reachPad;
  // its light pieces (lights of the deck, cabin, lamp, headlights: their schedules)
  const lights = pieceLightsFromEntry(E, null, { scale: k });
  // its coatings (FEAT-309, objects/coatings.js): ivy's climb faces (holds) and leaves, boulders' stone (collision, cover), only where painted (FEAT-326)
  const coat = coatingBuild(E, k);
  // its hand holds (a railing's top, a table's edge, a ladder: entry.json holds, sim/handHolds.js; WP-REACH)
  const holds = holdsOf(E, k);
  // a ship of the library on the sea (her entry's vessel, the sea her element): a float as well, moored, her drawing
  // in its pose; her gangway rigged down to the quay, walked (sim/shipAfloat.js, render/floatPoses.js; FEAT-269)
  const afloat = k === 1 && floatsAsShip(E) ? vesselFloat(E, E.vessel.gangway?.object ? getEntry(E.vessel.gangway.object) : null) : null;
  const gw = afloat?.gangway;
  // (her voxels her float's own: a moving body restamped where she is as she rises and rolls, as a boat's are; held by
  // her float, not by what is under them: anchored, as a car's are; WP-PORTDECK)
  if (afloat) for (const q of prims) (q.float = 0), (q.anchored = true);
  return {
    prims: coat.prims.length ? [...prims, ...coat.prims] : prims,
    ...(coat.climbRocks.length ? { climbRocks: coat.climbRocks } : {}),
    // (the ivy's stems and leaves, grown only on the painted dabs: render/ivy.js, FEAT-326)
    ...(coat.ivy ? { ivy: coat.ivy } : {}),
    ...(ignite ? { ignite } : {}),
    ...(holds.length ? { handHolds: holds } : {}),
    ...(lights.length ? { lights } : {}),
    // (the scene's copy only: no mesh to draw, its voxels are shown: render/statue.js)
    props: [
      { type: 'statueMesh', imported: E.id, materials: [...used], p: [0, 0, 0], scale: k, radius, height: mx[1] + h, base: mn[1] - h, ...windOf(E), ...(afloat ? { follow: 'float' } : {}), ...(rigged?.hideParts.length ? { hideParts: rigged.hideParts } : {}) },
      ...(gw ? [{ type: 'gangway', imported: gw.id, follow: 'gangway', p: gw.head.slice(), gangway: { length: gw.length, deck: gw.deck } }] : []),
    ],
    ...(afloat ? { floats: [afloat] } : {}),
    ...(rigged?.lines.length ? { lines: rigged.lines } : {}),
    ...(rigged?.cloths.length ? { cloths: rigged.cloths } : {}),
    // (its gangway's walk body: out over her side from its head, level until her float's first step rigs it)
    ...(gw ? { walkBodies: [{ id: 'gangway', boxes: gangwayBoxes(gw), origin: gw.head.slice(), yaw: gw.side < 0 ? Math.PI / 2 : -Math.PI / 2 }] } : {}),
  };
}
