/**
 * A building modelled part by part (FEAT-200, PLAN3 GZ and HI, package V): each part a closed mesh of one sim material
 * at its real thickness, its repeated pieces (a timber, a pane, a window frame's member, a door) stored once and placed
 * by its layout (FEAT-206 R3: src/rig/rigLayout.js), baked into a 📦 library object (its entry and its .glb) that is
 * then its source (models/buildingFile.js voxelizes it). Shared by tools/authoring/makeBuildingFiles.mjs (the fixed buildings)
 * and the editor's house generator (world/gen/building/houseGenerator.js: its parameters write a house file).
 *
 *   Building()                    { root, parts, part, box, hexa, gable, prism, plate, wall, cylinder, hollow, studWall,
 *                                 mesh }: a building being made (studWall: a partition as two plasterboard skins over
 *                                 its stud gap, FEAT-363: src/files/rules/failure.json studWall)
 *   standBuilding(b)              stood as the bake stands it (a building made about its own origin): → p ↦ baked p
 *   bakeBuilding(id, R, old)      → { entry, files: [{ name, data (base64) }] }: R is what a maker returns:
 *                                   { b, layout?, kg, hp, zones, name, tags, notes, category?, pivots?, generator?,
 *                                     plan? (kept in its entry), levels? (false: no levels of detail) }
 *   materialColor(m)              a sim material's own colour (sRGB 0..1), for a part that has no paint
 */
import * as THREE from 'three';
import { MATERIALS, MAT } from '../../../sim/materials.js';
import FAILURE from '../../../files/rules/failure.json' with { type: 'json' };
// (the bake's modules read when a building is baked, not when a scene loads: the house model reads its file)
const baking = () => Promise.all([import('../../../objects/bakedObjects.js'), import('../../../objects/library.js'), import('../../../objects/exampleLevels.js'), import('../../../objects/modelStore.js')]);
/** A part's look: a plain material of its colour (the bake's, objects/library.js bakeMaterial, made the same way). */
const plainMaterial = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0 });

const T0 = Date.UTC(2026, 0, 1);
const col = (c) => (Array.isArray(c) ? new THREE.Color().setRGB(...c, THREE.SRGBColorSpace) : new THREE.Color(c));

/** A sim material's own colour (what its voxels are drawn in when nothing paints them). */
export const materialColor = (m) => MATERIALS[MAT[m]]?.color ?? [0.6, 0.6, 0.6];

/** A building being made: its parts (name → { g, material, mat, tags }). */
export function Building() {
  const root = new THREE.Group();
  const parts = new Map();
  const part = (name, material, color = materialColor(material), tags = []) => {
    if (!parts.has(name)) {
      const g = new THREE.Group();
      g.name = name;
      root.add(g);
      parts.set(name, { g, material, mat: plainMaterial(col(color)), tags });
    }
    return parts.get(name);
  };
  const add = (name, geo) => parts.get(name).g.add(new THREE.Mesh(geo, parts.get(name).mat));
  /** A box from min to max. */
  const box = (name, min, max) => {
    if (!(max[0] > min[0] && max[1] > min[1] && max[2] > min[2])) return;
    const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    add(name, g);
  };
  /** A closed six-sided solid of 8 corners: a0..a3 one face (round it), b0..b3 the opposite one (the same way round). */
  const hexa = (name, P) => {
    const F = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    const pos = [];
    for (const [a, b, c, d] of F) pos.push(...P[a], ...P[b], ...P[c], ...P[a], ...P[c], ...P[d]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
    g.computeVertexNormals();
    add(name, g);
  };
  /** A triangular prism along x (x0..x1): its section the triangle (z, y) a, b, c (a gable end above its wall). */
  const prism = (name, x0, x1, a, b, c) =>
    hexa(name, [[x0, a[1], a[0]], [x0, b[1], b[0]], [x0, c[1], c[0]], [x0, c[1], c[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x1, c[1], c[0]], [x1, c[1], c[0]]]);
  /**
   * A gable roof's two slopes along x (x0..x1), its eaves at ±half at y0, its ridge at y0 + rise over z = 0; each slope
   * `thick` across itself, its top face the roof's line plus `lift` (a covering laid on the boards).
   */
  const gable = (name, x0, x1, y0, half, rise, thick, lift = 0) => {
    const L = Math.hypot(half, rise), c = half / L, s = rise / L; // (the slope's direction, and its normal (s, c) up and out)
    for (const side of [-1, 1]) {
      const ex = side * (half + s * lift), ey = y0 + c * lift, rx = side * (s * lift), ry = y0 + rise + c * lift;
      const dz = -side * s * thick, dy = -c * thick;
      const top = [[ex, ey], [rx, ry]], bot = [[ex + dz, ey + dy], [rx + dz, ry + dy]];
      const P = [
        [x0, top[0][1], top[0][0]], [x0, top[1][1], top[1][0]], [x0, bot[1][1], bot[1][0]], [x0, bot[0][1], bot[0][0]],
        [x1, top[0][1], top[0][0]], [x1, top[1][1], top[1][0]], [x1, bot[1][1], bot[1][0]], [x1, bot[0][1], bot[0][0]],
      ];
      // (the side's points the other way round: its faces outward)
      hexa(name, side > 0 ? P : [P[3], P[2], P[1], P[0], P[7], P[6], P[5], P[4]]);
    }
  };
  /**
   * A flat plate with rectangular openings: in the plane of axes (U, V) from u0..u1 × v0..v1, n0..n1 across it (N the
   * third axis); holes [[u0, u1, v0, v1], …]. Laid as the fewest boxes round the holes (a wall round its windows and
   * doors, a floor round its stairwell).
   */
  const plate = (name, [U, V, N], [u0, u1], [v0, v1], [n0, n1], holes = []) => {
    const cut = (xs, lo, hi) => [...new Set([lo, hi, ...xs.filter((x) => x > lo && x < hi)])].sort((a, b) => a - b);
    const us = cut(holes.flatMap((h) => [h[0], h[1]]), u0, u1), vs = cut(holes.flatMap((h) => [h[2], h[3]]), v0, v1);
    const open = (u, v) => holes.some((h) => u > h[0] && u < h[1] && v > h[2] && v < h[3]);
    const at = (u, v, n) => {
      const p = [0, 0, 0];
      p[U] = u;
      p[V] = v;
      p[N] = n;
      return p;
    };
    // (a row of cells at each band of v: runs of solid cells, a run carried up while the band above has it the same)
    let runs = new Map();
    const flush = (keep) => {
      for (const [k, r] of runs) if (!keep.has(k)) box(name, at(r.a, r.v0, n0), at(r.b, r.v1, n1));
      runs = new Map([...runs].filter(([k]) => keep.has(k)));
    };
    for (let j = 0; j + 1 < vs.length; j++) {
      const vm = (vs[j] + vs[j + 1]) / 2;
      const row = [];
      for (let i = 0; i + 1 < us.length; i++) {
        if (open((us[i] + us[i + 1]) / 2, vm)) continue;
        if (row.length && row[row.length - 1].b === us[i]) row[row.length - 1].b = us[i + 1];
        else row.push({ a: us[i], b: us[i + 1] });
      }
      const keys = new Set(row.map((r) => `${r.a}|${r.b}`));
      flush(keys);
      for (const r of row) {
        const k = `${r.a}|${r.b}`;
        if (runs.has(k)) runs.get(k).v1 = vs[j + 1];
        else runs.set(k, { ...r, v0: vs[j], v1: vs[j + 1] });
      }
    }
    flush(new Set());
  };
  /** A wall along x (at z n0..n1) or along z (at x n0..n1), from u0..u1 and y0..y1, its openings [[u0, u1, y0, y1], …]. */
  const wall = (name, along, us, ys, ns, holes = []) => plate(name, along === 'x' ? [0, 1, 2] : [2, 1, 0], us, ys, ns, holes);
  /** A round solid from a to b: radius r at a, r1 at b (0: a cone, its tip at b); n sides. */
  const cylinder = (name, a, b, r, r1 = r, n = 16) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r, len, n);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    add(name, g);
  };
  /** A box with boxes taken out of it ([[min, max], …]): boxes round them, cut where the holes' faces are. */
  const hollow = (name, min, max, holes) => {
    const cuts = [0, 1, 2].map((a) => [...new Set([min[a], max[a], ...holes.flatMap(([l, h]) => [l[a], h[a]]).filter((v) => v > min[a] && v < max[a])])].sort((x, y) => x - y));
    const inHole = (p) => holes.some(([l, h]) => p.every((v, a) => v > l[a] && v < h[a]));
    // (the cells along x joined into runs)
    for (let j = 0; j + 1 < cuts[1].length; j++)
      for (let k = 0; k + 1 < cuts[2].length; k++) {
        let run = null;
        for (let i = 0; i < cuts[0].length; i++) {
          const solid = i + 1 < cuts[0].length && !inHole([(cuts[0][i] + cuts[0][i + 1]) / 2, (cuts[1][j] + cuts[1][j + 1]) / 2, (cuts[2][k] + cuts[2][k + 1]) / 2]);
          if (solid && run == null) run = cuts[0][i];
          if (!solid && run != null) {
            box(name, [run, cuts[1][j], cuts[2][k]], [cuts[0][i], cuts[1][j + 1], cuts[2][k + 1]]);
            run = null;
          }
        }
      }
  };
  /**
   * A stud partition (FEAT-363 stage 3) in the box min..max: two plasterboard skins (failure.json studWall.skin, 12.5 mm)
   * on its two faces across its thinner horizontal axis, the stud gap between them left empty, its holes through both.
   * Voxelized, each skin is a voxel filled to its thickness: a sheet the one failure rule punches through (a man at a
   * run, a car's front, a round), where a solid 15 cm of plaster was a wall. A box no thicker than its two skins is solid.
   */
  const studWall = (name, min, max, holes = [], skin = FAILURE.studWall.skin) => {
    // (its part's studs laid in its gap when it is voxelized: models/meshVoxels.js layStuds, FEAT-363 stage 4)
    const P = parts.get(name);
    if (P && !P.tags.includes('studs')) P.tags = [...P.tags, 'studs'];
    const a = max[0] - min[0] <= max[2] - min[2] ? 0 : 2;
    if (max[a] - min[a] <= 2 * skin + 1e-6) return hollow(name, min, max, holes);
    // (each skin a plate round the holes that cross it: the fewest boxes, a city's files no bigger for two skins)
    const u = 2 - a;
    for (const [n0, n1] of [[min[a], min[a] + skin], [max[a] - skin, max[a]]]) {
      const cut = holes.filter(([l, h]) => l[a] < n1 && h[a] > n0).map(([l, h]) => [l[u], h[u], l[1], h[1]]);
      plate(name, [u, 1, a], [min[u], max[u]], [min[1], max[1]], [n0, n1], cut);
    }
  };
  /** Any closed geometry (a sphere, a capsule, an extruded outline), its triangles turned outward if they were not. */
  const mesh = (name, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position.array;
    let v = 0;
    for (let i = 0; i < p.length; i += 9)
      v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
    if (v < 0)
      for (let i = 0; i < p.length; i += 9)
        for (let a = 0; a < 3; a++) [p[i + 3 + a], p[i + 6 + a]] = [p[i + 6 + a], p[i + 3 + a]];
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    add(name, g);
  };
  return { root, parts, part, box, hexa, prism, gable, plate, wall, cylinder, hollow, studWall, mesh };
}

/**
 * A building made about its own origin (a mill's floor, its footing below it) stood as the bake stands it (its box's
 * middle across at 0, its lowest point at 0): its root moved. Returns p ↦ where a point of its own frame went (its
 * layout's points are given in the baked frame; its `origin` point says where its own origin went).
 */
export function standBuilding(b) {
  b.root.position.set(0, 0, 0);
  b.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(b.root);
  const d = [-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2].map((v) => Math.round(v * 1e4) / 1e4);
  b.root.position.set(...d);
  b.root.updateMatrixWorld(true);
  return (p) => p.map((v, a) => Math.round((v + d[a]) * 1e4) / 1e4);
}

/** A maker's building baked: its entry and its files (the .glb and its levels), as writeObject and /__dev/objects take them. */
export async function bakeBuilding(id, R, old = null) {
  const [{ bakeObject }, { saveDesign, saveLod }, { exampleLevelsOf }, { ModelStore }] = await baking();
  const { b } = R;
  const parts = [...b.parts].map(([n, P]) => [n, P.g]);
  const material = Object.fromEntries([...b.parts].map(([n, P]) => [n, P.material]));
  const pivots = (R.pivots ?? []).map((P) => {
    const o = new THREE.Object3D();
    o.position.set(...P.at);
    b.root.add(o);
    const { at: _a, ...rest } = P;
    return { ...rest, of: o };
  });
  b.root.updateMatrixWorld(true);
  // (the bake stands it on its base and centres it across: its layout's points are in its maker's frame, so that frame
  // must be the bake's: the middle of its box across at 0, its lowest point at 0)
  const box = new THREE.Box3().setFromObject(b.root);
  const off = [(box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2];
  if (R.layout && !Array.isArray(R.layout) && off.some((v) => Math.abs(v) > 1e-3)) throw new Error(`${id}: its parts' box is not centred across and standing at 0 (${off.map((v) => v.toFixed(3))}): its layout would be off`);
  const out = bakeObject(b.root, parts, { material, pivots, hp: R.hp, zones: R.zones, effect: 'break' });
  const { mesh, ...built } = out;
  const entry = { ...built, id, name: R.name, tags: R.tags, category: R.category ?? old?.category ?? 'Buildings', kind: R.kind ?? 'building', kg: R.kg, notes: R.notes, created: old?.created ?? T0, rev: (old?.rev ?? 0) + 1 };
  const store = new ModelStore();
  let E = await saveDesign(store, mesh, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: R.name, design: { from: 'example' } });
  // (its levels of detail: none for what is only voxelized, a city building's pieces: R.levels false)
  const L = R.levels === false ? null : exampleLevelsOf(id, E);
  if (L) E = await saveLod(store, id, { levels: L.levels, thresholds: L.thresholds });
  // (its parts' tags: what they are in the world, models/buildingFile.js)
  const tagOf = new Map([...b.parts].map(([n, P]) => [n, P.tags]));
  E = { ...E, parts: E.parts.map((p) => ({ ...p, tags: [...new Set([...(p.tags ?? []), ...(tagOf.get(p.name.split(' / ').pop().replace(/ \d+$/, '')) ?? [])])] })) };
  const b64 = (u8) => (typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : btoa(Array.from(new Uint8Array(u8), (c) => String.fromCharCode(c)).join('')));
  const files = (await store.files(id)).map((f) => ({ name: f.name, data: b64(f.data) }));
  if (R.layout) E = { ...E, layout: R.layout };
  if (R.generator) E = { ...E, generator: R.generator };
  if (R.plan) E = { ...E, plan: R.plan };
  // (a piece that is also a boat of the library: the yard's launch, PLAN3 GW)
  if (R.physics) E = { ...E, physics: R.physics };
  return { entry: E, files };
}
