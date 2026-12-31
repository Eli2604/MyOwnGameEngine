/**
 * The camp page's operations desk, its monitors' housings, the operator's chair and a sandbag as library objects
 * (FEAT-492, WP-PAGESCENES2; the showcase audit's C2): what editor/camp/stage.js built as three.js boxes with its own
 * materials (at REV), each object's boxes as the old code laid them about its node (the desk's group, the chair's, a
 * monitor's place on the desk, a sandbag's middle on the ground), written as buildings/parts/camp/<name>: a piece a box,
 * their looks the material library's (render/materials.js: painted metal for the old metal and the desk's top, canvas
 * for the bags, in the old colours and roughness). The page places them where it placed the boxes (the scene file's
 * camp: desk, chair, sandbags; the monitors one a drone on the desk).
 *
 *   node tools/authoring/makeCampDesk.mjs           write them
 *   node tools/authoring/makeCampDesk.mjs --check   the stored files' boxes against the drawing (exit 1 if not)
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { piecesMesh, castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose editor/camp/stage.js drew the boxes. */
export const REV = 'ddbd6704f';

/** The old materials as the library's looks: [kind, colour, roughness, sim material]. */
export const CAMP_DESK_LOOKS = {
  metal: { kind: 'paint', color: '#4b4f52', rough: 0.5, sim: 'steel' },
  desk: { kind: 'paint', color: '#3f4347', rough: 0.6, sim: 'steel' },
  bag: { kind: 'canvas', color: '#a28c66', rough: 0.9, sim: 'fabric', maps: false },
};

/**
 * Each object's boxes as the old code laid them about its node: [piece, [w, h, d], [x, y, z], ry, look]
 * (the desk's: its top, legs, keyboard and mouse, the tactical map's board and post; a monitor's housing about its
 * place; the chair's seat, back and post; a sandbag about its foot, the old box's middle 0.15 m up).
 */
export const CAMP_DESK = {
  'buildings/parts/camp/desk': {
    name: 'Drone operations desk',
    tags: ['camp', 'military', 'desk', 'map'],
    notes: 'The drone operator\'s desk (its top, two legs, keyboard and mouse) and the tactical map\'s board and post beside it, about the desk\'s point (the camp\'s scene file, camp.desk); the monitors\' screens and the map\'s picture the page\'s own (their feeds).',
    boxes: [
      ['desk:top', [2.2, 0.05, 0.75], [0, 0.75, 0], 0, 'desk'],
      ['desk:legs', [0.05, 0.75, 0.7], [-1.05, 0.375, 0], 0, 'metal'],
      ['desk:legs', [0.05, 0.75, 0.7], [1.05, 0.375, 0], 0, 'metal'],
      ['desk:keyboard', [0.45, 0.02, 0.15], [0.1, 0.785, -0.05], 0, 'metal'],
      ['desk:mouse', [0.07, 0.02, 0.1], [-0.35, 0.785, -0.05], 0, 'metal'],
      ['map:board', [1.1, 1.1, 0.04], [1.75, 1.35, 0.3], -0.5, 'metal'],
      ['map:post', [0.08, 0.8, 0.08], [1.75, 0.4, 0.3], 0, 'metal'],
    ],
  },
  'buildings/parts/camp/desk-monitor': {
    name: 'Drone desk monitor',
    tags: ['camp', 'military', 'monitor'],
    notes: 'A monitor\'s housing on the drone operator\'s desk, about its middle: one a drone, in rows of three (the page lays them; its screen and status strip the page\'s own).',
    boxes: [['monitor:housing', [0.6, 0.38, 0.04], [0, 0, 0], 0, 'metal']],
  },
  'buildings/parts/camp/desk-chair': {
    name: 'Drone operator\'s chair',
    tags: ['camp', 'military', 'chair'],
    notes: 'The drone operator\'s chair (seat, back, post) about its point on the ground (the camp\'s scene file, camp.chair).',
    boxes: [
      ['chair:seat', [0.48, 0.06, 0.46], [0, 0.45, 0], 0, 'metal'],
      ['chair:back', [0.46, 0.5, 0.05], [0, 0.72, -0.24], 0, 'metal'],
      ['chair:post', [0.06, 0.45, 0.06], [0, 0.22, 0], 0, 'metal'],
    ],
  },
  'buildings/parts/camp/sandbag': {
    name: 'Sandbag',
    tags: ['camp', 'military', 'sandbag'],
    notes: 'A sandbag about its foot: stacked by the camp page\'s scene file (camp.sandbags: count, in rows of three).',
    boxes: [['sandbag', [0.6, 0.3, 0.35], [0, 0.15, 0], 0, 'bag']],
  },
};

/** An object's mesh: a region a piece (its boxes), its look. */
export function campDeskMesh(id) {
  const D = CAMP_DESK[id];
  const by = new Map();
  for (const [piece, [w, h, d], [x, y, z], ry, look] of D.boxes) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    if (!by.has(piece)) by.set(piece, { name: piece, geos: [], material: CAMP_DESK_LOOKS[look].sim, color: CAMP_DESK_LOOKS[look].color, look });
    by.get(piece).geos.push(g);
  }
  const pieces = [...by.values()];
  const mesh = piecesMesh(pieces, true);
  mesh.regions.forEach((r, i) => {
    const L = CAMP_DESK_LOOKS[pieces[i].look];
    r.look = { name: L.kind, kind: L.kind, color: L.color, draw: { color: L.color, rough: L.rough, ...(L.maps === false ? { maps: false } : {}) } };
  });
  return { pieces, mesh };
}

/** The stored files against the drawing: each piece's points the boxes'. → the differences. */
export function checkCampDesk() {
  const bad = [];
  for (const id of Object.keys(CAMP_DESK)) {
    const dir = `${ROOT}/public/library/objects/${id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${id}: no file: node tools/authoring/makeCampDesk.mjs`);
      continue;
    }
    const A = readGlbMesh(castlePartGlb(campDeskMesh(id).mesh, id.split('/').pop())), B = readGlbMesh(new Uint8Array(readFileSync(`${dir}/object.glb`)));
    const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
    if (!same(A.pos, B.pos) || A.regions.length !== B.regions.length || A.regions.some((r, i) => r.name !== B.regions[i].name || !same(r.index, B.regions[i].index) || JSON.stringify(r.look) !== JSON.stringify(B.regions[i].look))) bad.push(`${id}: its pieces differ from the drawing`);
  }
  return bad;
}

async function write() {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const ids = Object.keys(CAMP_DESK);
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.includes(x.id));
  for (const id of ids) {
    const D = CAMP_DESK[id];
    const made = campDeskMesh(id);
    const glb = castlePartGlb(made.mesh, id.split('/').pop());
    const entry = {
      id,
      name: D.name,
      tags: D.tags,
      source: 'designed',
      category: 'Buildings',
      kind: 'part',
      kg: 0,
      created: Date.UTC(2026, 11, 31),
      notes: `${D.notes} Made by tools/authoring/makeCampDesk.mjs from the boxes editor/camp/stage.js drew at ${REV} (FEAT-492, WP-PAGESCENES2), their looks the material library's in the old colours and roughness.`,
      files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
      main: 'object.glb',
      transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
      collision: { mode: 'none' },
      parts: made.mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material, look: r.look })),
      pieces: made.mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
      physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
      generator: { page: 'camp.html', by: 'tools/authoring/makeCampDesk.mjs', rev: REV, boxes: D.boxes },
      rev: 1,
    };
    await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
    console.log(`${id}: ${made.pieces.length} pieces, ${made.mesh.idx.length / 3} triangles, ${(glb.length / 1024).toFixed(1)} kB`);
  }
  // (the index as it was, these put after the camp's kit)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = ids.map((id) => I.items.find((x) => x.id === id));
  const at = before.findIndex((x) => x.id === 'buildings/parts/camp/kit');
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeCampDesk.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = checkCampDesk();
    console.log(bad.length ? bad.join('\n') : 'the camp page\'s desk, monitor, chair and sandbag are the drawing\'s');
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
