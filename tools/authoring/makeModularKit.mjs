/**
 * The modular kit (FEAT-367 stage 1, WP-MODKIT1; docs/engine/world/modular-kit.md): a stone wall segment, a corner, a
 * trim, a window piece and a floor tile, written to the 📦 library (public/library/objects/buildings/modular/<name>/) as
 * the buildings' files are (world/gen/building/buildingDesign.js Building, bakeBuilding; scripts/devObjects.mjs writeObject). Every
 * stone part shares one tiling look (src/files/rules/vertexPaint.json kit.look: the material browser's Ashlar stone,
 * the PBR library's stoneAshlar, a CC0 scan in assets/textures/stoneAshlar, tiled in the object's metres), so pieces put
 * side by side continue each other; each copy is then made different by its vertex paint (objects/vertexPaint.js). Their
 * faces are cut into quads no bigger than kit.step, so the paint has vertices to sit on. Tagged `modular`: placed in
 * Edit world they snap to kit.snap metres and quarter turns (editor/editor.js placeGizmo, applyGizmo).
 *
 *   node tools/authoring/makeModularKit.mjs [id …]     (none: all of them); then node scripts/optimizeModels.mjs --only <ids>
 */
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Building, bakeBuilding } from '../../src/world/gen/building/buildingDesign.js';
import { writeObject } from '../../scripts/devObjects.mjs';
import { BUILTIN_LOOKS, keepLook } from '../../src/objects/looks.js';
import { MATERIALS, MAT } from '../../src/sim/materials.js';
import RULES from '../../src/files/rules/vertexPaint.json' with { type: 'json' };
import { withEdgeKitLayers } from './addEdgeDecals.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const K = RULES.kit;
const look = (name) => {
  const l = BUILTIN_LOOKS.find((q) => q.name === name);
  if (!l) throw new Error(`no built-in look ${name}`);
  return keepLook(l);
};
const LOOKS = { stone: look(K.look), wood: look(K.frameLook), glass: look(K.glassLook) };

/** A kit piece being made: its parts, and boxes cut into quads of at most kit.step (the paint's vertices); its volume by material. */
function Piece() {
  const b = Building();
  const vol = {};
  const looks = {};
  const part = (name, material, lk) => {
    b.part(name, material, undefined, ['anchored']);
    looks[name] = lk;
  };
  const box = (name, min, max) => {
    const s = [0, 1, 2].map((a) => max[a] - min[a]);
    if (!s.every((v) => v > 0)) return;
    const g = new THREE.BoxGeometry(s[0], s[1], s[2], ...s.map((v) => Math.max(1, Math.ceil(v / K.step - 1e-6))));
    g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    b.mesh(name, g);
    const m = b.parts.get(name).material;
    vol[m] = (vol[m] ?? 0) + s[0] * s[1] * s[2];
  };
  const kg = () => Math.round(Object.entries(vol).reduce((a, [m, v]) => a + v * (MATERIALS[MAT[m]]?.density ?? 1000), 0));
  return { b, part, box, kg, looks };
}

const L = K.module, H = K.height, T = K.thick;
const NOTE = 'A piece of the modular stone kit (FEAT-367): one tiling look (Ashlar stone, the CC0 stoneAshlar scan) shared by every stone piece; each copy made different by its own vertex paint (🎨 Vertex paint in Edit world: moss, dirt, damp, soot; ✦ by rules). Snaps to the kit\'s grid when moved.';
const B = {};

// A wall segment: one module long (x), the kit's height, its thickness (z, the front +z), a plinth band at its foot
B['buildings/modular/stone-wall'] = () => {
  const P = Piece();
  P.part('Wall', 'stone', LOOKS.stone);
  P.part('Plinth', 'stone', LOOKS.stone);
  P.box('Wall', [-L / 2, 0, -T / 2], [L / 2, H, T / 2]);
  P.box('Plinth', [-L / 2, 0, -T / 2 - 0.04], [L / 2, 0.3, T / 2 + 0.04]);
  return { P, name: 'Stone wall (modular)', tags: ['modular', 'wall', 'stone', 'kit', 'building'], notes: `${NOTE} ${L} m long, ${H} m high, ${T * 100} cm thick, a plinth band at its foot.` };
};
// A corner: a square column the kit's height, where two walls meet on a grid point
B['buildings/modular/stone-corner'] = () => {
  const P = Piece();
  const c = K.corner.size / 2;
  P.part('Corner', 'stone', LOOKS.stone);
  P.part('Plinth', 'stone', LOOKS.stone);
  P.box('Corner', [-c, 0, -c], [c, H, c]);
  P.box('Plinth', [-c - 0.04, 0, -c - 0.04], [c + 0.04, 0.3, c + 0.04]);
  return { P, name: 'Stone corner (modular)', tags: ['modular', 'corner', 'stone', 'kit', 'building'], notes: `${NOTE} A ${K.corner.size * 100} cm square column, ${H} m high, set on a grid point where two walls meet.` };
};
// A trim (a string course or cornice): one module long, standing out from the wall's faces, a drip under its edges
B['buildings/modular/stone-trim'] = () => {
  const P = Piece();
  const d = K.trim.depth / 2, h = K.trim.height, dr = K.trim.drip;
  P.part('Trim', 'stone', LOOKS.stone);
  P.box('Trim', [-L / 2, dr, -d], [L / 2, h, d]);
  P.box('Trim', [-L / 2, 0, -T / 2], [L / 2, dr, T / 2]);
  return { P, name: 'Stone trim (modular)', tags: ['modular', 'trim', 'stone', 'kit', 'building'], notes: `${NOTE} ${L} m long, ${h * 100} cm high, standing ${Math.round((d - T / 2) * 100)} cm out from the wall each side: laid on a wall's top (at ${H} m) or between storeys.` };
};
// A window piece: the wall segment with an opening, a sill standing out, a timber frame and a pane
B['buildings/modular/stone-window'] = () => {
  const P = Piece();
  const W = K.window, w = W.width / 2;
  P.part('Wall', 'stone', LOOKS.stone);
  P.part('Plinth', 'stone', LOOKS.stone);
  P.part('Sill', 'stone', LOOKS.stone);
  P.part('Frame', 'oak', LOOKS.wood);
  P.part('Glass', 'glass', LOOKS.glass);
  P.box('Wall', [-L / 2, 0, -T / 2], [-w, H, T / 2]);
  P.box('Wall', [w, 0, -T / 2], [L / 2, H, T / 2]);
  P.box('Wall', [-w, 0, -T / 2], [w, W.sill, T / 2]);
  P.box('Wall', [-w, W.top, -T / 2], [w, H, T / 2]);
  P.box('Plinth', [-L / 2, 0, -T / 2 - 0.04], [L / 2, 0.3, T / 2 + 0.04]);
  // (the sill a little proud of the opening's foot: no face shared with the wall's)
  P.box('Sill', [-w - 0.1, W.sill - W.sillHeight, -T / 2 + 0.02], [w + 0.1, W.sill + 0.02, T / 2 + W.sillOut]);
  const f = W.frame, y0 = W.sill + 0.02;
  P.box('Frame', [-w, y0, -0.04], [-w + f, W.top, 0.04]);
  P.box('Frame', [w - f, y0, -0.04], [w, W.top, 0.04]);
  P.box('Frame', [-w + f, y0, -0.04], [w - f, y0 + f, 0.04]);
  P.box('Frame', [-w + f, W.top - f, -0.04], [w - f, W.top, 0.04]);
  P.box('Frame', [-0.02, y0 + f, -0.03], [0.02, W.top - f, 0.03]);
  P.box('Glass', [-w + f, y0 + f, -W.glass / 2], [w - f, W.top - f, W.glass / 2]);
  return { P, name: 'Stone window (modular)', tags: ['modular', 'window', 'wall', 'stone', 'kit', 'building'], notes: `${NOTE} The wall segment with a ${W.width * 100} cm opening from ${W.sill} to ${W.top} m: a stone sill standing ${W.sillOut * 100} cm out (soot and grime gather under it by the rules), an oak frame with a mullion, a pane.` };
};
// A floor tile: one module square, its top at its thickness
B['buildings/modular/stone-floor'] = () => {
  const P = Piece();
  P.part('Floor', 'stone', LOOKS.stone);
  P.box('Floor', [-L / 2, 0, -L / 2], [L / 2, K.floor.thick, L / 2]);
  return { P, name: 'Stone floor tile (modular)', tags: ['modular', 'floor', 'stone', 'kit', 'building'], notes: `${NOTE} ${L} × ${L} m, ${K.floor.thick * 100} cm thick.` };
};

const KIT_IDS = Object.keys(B);

const want = process.argv.slice(2).length ? process.argv.slice(2) : KIT_IDS;
for (const id of want.filter((i) => B[i])) {
  const { P, ...R } = B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry, files } = await bakeBuilding(id, { b: P.b, kg: P.kg(), hp: 3000, zones: 1, kind: 'thing', category: 'Buildings: modular kit', levels: false, ...R }, old);
  // (each part's look: the kit's shared tiling stone, the frame's oak, the pane's glass)
  const E0 = { ...entry, parts: entry.parts.map((p) => ({ ...p, look: P.looks[p.name.split(' / ').pop().replace(/ \d+$/, '')] ?? LOOKS.stone })) };
  // (its edge decals, FEAT-366 WP-EDGEKIT: the file's edge-decal layer on each stone part and the frame, src/files/rules/edgeDecals.json library)
  const E = withEdgeKitLayers(E0).entry;
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}/${p.look?.name}`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '), `${E.kg} kg`, `${E.shape?.tris} tris`);
}
