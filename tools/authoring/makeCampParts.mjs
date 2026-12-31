/**
 * The camp's fixed housings as one library kit (FEAT-491 stage 5, WP-PLACEPARTS4): what render/campPower.js built in
 * code as three.js boxes, planes, cylinders and spheres (a monitor's housing, screen and stand; the operator's chair; the
 * tactical map's stand, screen and post; a floodlight's head; a jammer's two whips and its light; the solar park's status
 * light), made once from the code that made it (render/campPower.js at REV, read from git: scripts/creatureFigures/lib.mjs
 * oldModule: each shape as the old drawing made it, before it merged them) and written as buildings/parts/camp/kit, a
 * piece a shape about its own origin (as the old meshes were, each placed by its mesh). Its entry's generator.drawing
 * is the arrangement the old code laid them in about the camp's points (KIT_DRAWING, held to the old drawing object by
 * object by test/placeParts4.test.js), and the cables' section. One kit for every camp: the camp's layout file gives
 * the points (the desk, lamps, pads, mast, jammers), the drawing how the kit stands about them.
 *
 * What follows the sim stays render/campPower.js's: the screens' feeds and the lamps, lights and status lights switched
 * with the camp's power, the beacon's blink, the rotor turning and yawing, the panels lost; the cables are drawn along
 * their paths there (a path's line: the showcase audit's data objects). The turbine, the panels and their rack, the
 * drones and the mast were files already (FEAT-200).
 *
 *   node tools/authoring/makeCampParts.mjs           write it
 *   node tools/authoring/makeCampParts.mjs --check   the stored file's pieces and drawing against the old code
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { buildScene } from '../../src/models/voxelizer.js';
import { CAMP_KIT } from '../../src/render/placeParts.js';
import { placements, piecesMesh, castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/campPower.js made the file (integrate-dec24 when it was made). */
export const REV = '561a30d15';
const MODULE = 'src/render/campPower.js';

/**
 * How the kit stands about the camp's points, as render/campPower.js at REV laid it (offsets in metres, the prop's frame):
 *   monitor  the desk's monitors, perRow a row, pitch apart along z, the first row's middles at y, each row rise higher;
 *            a housing and a screen that far along x from the desk's point; a stand under each of the first row's
 *            ([x offset, its middle's height])
 *   chair    its node at the desk's point plus `at`; its seat, back and post in it
 *   map      the map's stand, screen and post, from the desk's point (y their middles')
 *   lamp     a head that far over its lamp's point, tipped by tilt (outward); the first `lights` a light that far under it
 *   jammer   a jammer's node that high at its point; its whips (each piece at its middle) and its light in it
 *   park     the status light: [its height, its offset past the container's side]; the container's half depth if not given
 *   cable    a cable's radius, segments and height over the ground
 */
export const KIT_DRAWING = {
  monitor: { perRow: 3, pitch: 0.62, y: 1.02, rise: 0.38, housing: -0.12, screen: -0.095, stand: [-0.12, 0.9] },
  chair: { at: [0.75, 0, 0], seat: [0, 0.46, 0], back: [0.23, 0.73, 0], post: [0, 0.22, 0] },
  map: { stand: [0.2, 1.45, 1.75], screen: [0.23, 1.45, 1.75], post: [0.2, 0.475, 1.75] },
  lamp: { head: 0.1, tilt: 0.35, light: -0.3, lights: 2 },
  jammer: {
    y: 0.55,
    whips: [
      { piece: 'jammer:whip-short', at: [-0.24, 0.55, 0] },
      { piece: 'jammer:whip-long', at: [-0.08, 0.7, 0] },
      { piece: 'jammer:whip-short', at: [0.08, 0.55, 0] },
      { piece: 'jammer:whip-long', at: [0.24, 0.7, 0] },
    ],
    led: [0.3, 0.02, 0.26],
  },
  park: { led: [2.2, 0.02], ext: 1.5 },
  cable: { r: 0.03, seg: 5, y: 0.06 },
};

/** The kit's pieces, in its file's order, and what each is (its sim material). */
export const KIT_PIECES = [
  ['monitor:housing', 'steel'],
  ['monitor:screen', 'glass'],
  ['monitor:stand', 'steel'],
  ['chair:seat', 'steel'],
  ['chair:back', 'steel'],
  ['chair:post', 'steel'],
  ['map:stand', 'steel'],
  ['map:screen', 'glass'],
  ['map:post', 'steel'],
  ['lamp:head', 'steel'],
  ['jammer:whip-short', 'steel'],
  ['jammer:whip-long', 'steel'],
  ['jammer:led', 'glass'],
  ['park:led', 'glass'],
];

/** A model's prop as a scene places it (its first placement: the scenes' order, else its defaults). */
export function placedProp(model) {
  const q = placements(model)[0];
  const r = buildScene({ world: { size: [6, 6, 6], h: 0.3 }, objects: [{ type: model, params: q.params, x: 3, z: 3, y: 0 }] });
  const pr = r.world.props.find((p) => p.type === model);
  return { ...pr, p: [0, 0, 0], heading: 0, owner: 0, from: q.from };
}

/** The shapes an old drawing made, in the order it added them to its nodes (before it merged any): [geometry]. */
async function madeShapes(cls, pr, rev) {
  const M = await oldModule(rev, MODULE);
  const out = [];
  const add0 = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (...o) {
    for (const x of o) if (x.isMesh && x.geometry && x.geometry.type !== 'BufferGeometry') out.push(x.geometry);
    return add0.apply(this, o);
  };
  try {
    new M[cls](pr, null);
  } finally {
    THREE.Object3D.prototype.add = add0;
  }
  return out;
}

/**
 * The kit's shapes from the old drawings: the camp's (its monitors, each a housing, a screen and, in the first row, a
 * stand; the chair's seat, back and post; the map's stand, screen and post; the lamps' heads; each jammer's four whips
 * and its light) and the park's (its status light). → Map(piece → geometry)
 */
export async function kitShapes(rev = REV) {
  const camp = placedProp('droneCamp');
  if (!(camp.monitors >= 1 && camp.lamps.length >= 1 && camp.jammers.length >= 1)) throw new Error(`the camp of ${camp.from}: a monitor, a lamp and a jammer wanted`);
  const C = await madeShapes('CampDrawing', camp, rev);
  const out = new Map();
  const want = (name, g, type) => {
    if (g?.type !== type) throw new Error(`${name}: a ${type} wanted, the old drawing made ${g?.type}`);
    out.set(name, g);
  };
  want('monitor:housing', C[0], 'BoxGeometry');
  want('monitor:screen', C[1], 'PlaneGeometry');
  want('monitor:stand', C[2], 'BoxGeometry');
  let i = 0;
  for (let k = 0; k < camp.monitors; k++) i += Math.floor(k / KIT_DRAWING.monitor.perRow) === 0 ? 3 : 2;
  want('chair:seat', C[i], 'BoxGeometry');
  want('chair:back', C[i + 1], 'BoxGeometry');
  want('chair:post', C[i + 2], 'CylinderGeometry');
  want('map:stand', C[i + 3], 'BoxGeometry');
  want('map:screen', C[i + 4], 'PlaneGeometry');
  want('map:post', C[i + 5], 'CylinderGeometry');
  want('lamp:head', C[i + 6], 'BoxGeometry');
  i += 6 + camp.lamps.length;
  want('jammer:whip-short', C[i], 'CylinderGeometry');
  want('jammer:whip-long', C[i + 1], 'CylinderGeometry');
  want('jammer:led', C[i + 4], 'SphereGeometry');
  const park = placedProp('solarPark');
  const Pk = await madeShapes('ParkDrawing', park, rev);
  want('park:led', Pk.find((g) => g.type === 'SphereGeometry'), 'SphereGeometry');
  return out;
}

/** The kit's mesh (objects/glb.js' form: a region a piece, its uv). */
export async function makeKit(rev = REV) {
  const S = await kitShapes(rev);
  const pieces = KIT_PIECES.map(([name, material]) => ({ name, geos: [S.get(name)], material }));
  return { pieces, mesh: piecesMesh(pieces, true) };
}

/** The stored file against the old code's: each piece's points, normals and uv, and its drawing. → the differences. */
export async function checkCampParts(rev = REV) {
  const dir = `${ROOT}/public/library/objects/${CAMP_KIT}`;
  if (!existsSync(`${dir}/object.glb`)) return [`${CAMP_KIT}: no file: node tools/authoring/makeCampParts.mjs`];
  const bad = [];
  const made = await makeKit(rev);
  const A = readGlbMesh(castlePartGlb(made.mesh, 'kit')), B = readGlbMesh(new Uint8Array(readFileSync(`${dir}/object.glb`)));
  const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
  if (!same(A.pos, B.pos) || !same(A.nrm, B.nrm) || !same(A.uv, B.uv) || A.regions.length !== B.regions.length || A.regions.some((r, i) => r.name !== B.regions[i].name || !same(r.index, B.regions[i].index))) bad.push(`${CAMP_KIT}: its pieces differ from the code at ${rev}`);
  const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
  if (JSON.stringify(E.generator?.drawing) !== JSON.stringify(KIT_DRAWING)) bad.push(`${CAMP_KIT}: its drawing differs from KIT_DRAWING`);
  return bad;
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => x.id !== CAMP_KIT);
  const made = await makeKit(rev);
  const glb = castlePartGlb(made.mesh, 'kit');
  const back = readGlbMesh(glb);
  for (const P of made.pieces) {
    const g = P.geos[0];
    const want = (g.index ? g.index.count : g.attributes.position.count) / 3, have = back.regions.find((r) => r.name === P.name).index.length / 3;
    if (want !== have) throw new Error(`${P.name}: ${have} triangles written, ${want} drawn`);
  }
  const entry = {
    id: CAMP_KIT,
    name: 'Drone camp kit (drawn)',
    tags: ['camp', 'military', 'monitor', 'chair', 'floodlight', 'jammer'],
    source: 'designed',
    category: 'Buildings',
    kind: 'part',
    kg: 0,
    created: Date.UTC(2026, 11, 31),
    notes: `The drone camp's small fixed housings, a piece each about its own origin (so they stand one inside another here): a monitor's housing, screen and stand, the operator's chair (seat, back, post), the tactical map's stand, screen and post, a floodlight's head, a jammer's short and long whips and its light, the solar park's status light. Laid by render/campPower.js about the camp's points (its layout file props/military/drone-camp) as the entry's generator.drawing says; their materials, screens' feeds and lights the renderer's (they follow the camp's power). Made by tools/authoring/makeCampParts.mjs from the code that made them (${MODULE} at ${rev}), their normals and uv as drawn.`,
    files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
    main: 'object.glb',
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    collision: { mode: 'none' },
    parts: made.mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material })),
    pieces: made.mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
    physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
    generator: { model: 'droneCamp', by: 'tools/authoring/makeCampParts.mjs', rev, drawing: KIT_DRAWING },
    rev: 1,
  };
  await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
  console.log(`${CAMP_KIT}: ${made.pieces.length} pieces, ${made.mesh.idx.length / 3} triangles, ${made.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(1)} kB`);
  // (the index as it was, the kit put after the other drawn parts)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => x.id === CAMP_KIT);
  let at = -1;
  before.forEach((x, i) => /^buildings\/parts\/(church|castle|office)\//.test(x.id) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeCampParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkCampParts();
    console.log(bad.length ? bad.join('\n') : `the camp's kit (${CAMP_KIT}) is the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
