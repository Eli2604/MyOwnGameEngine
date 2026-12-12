/**
 * The 📦 Objects' examples (PLAN3 FW): designed objects made from the code (a primitive shaped,
 * cut with a boolean, its regions painted and made of a material), as the Objects module designs
 * them (objects/design.js, objects/csg.js; kept as its .glb: objects/library.js saveDesign).
 * scripts/scenes.mjs writes them to public/examples/objects/ as .object.json files
 * (editor/libraryFiles.js); the Open dialog's Examples for 📦 Objects lists them.
 *
 * And the intro movie's kraken and frigates (OBJECT_EXAMPLES' build: baked from the code that builds them,
 * objects/krakenObject.js, objects/shipObject.js) under *From the intro movie (rigged)*: the kraken rigged as an
 * octopus (its arms in chains), the frigate and the pirate with their moving parts on pivots (objects/rigFit.js).
 *
 * exampleObjects(store) → [{ id, entry }] saved into store (a ModelStore: in memory for the script);
 * their ids and dates fixed (the files the same on every export).
 */
import { primitive, transformMesh } from './design.js';
import { booleanMesh } from './csg.js';
import { saveDesign } from './library.js';
import { KRAKEN } from '../sim/kraken.js';

const S = (x, y, z, tx = 0, ty = 0, tz = 0) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, tx, ty, tz, 1];
const paint = (m, region) => ((m.regions = [region]), m);
/** The heading of the intro movie's objects in the Open dialog and the picker. */
export const MOVIE = 'From the intro movie (rigged)';

/** The recipes: { id, name, tags, mesh() → a designed mesh }. */
export const OBJECT_EXAMPLES = [
  {
    id: 'example-crate', name: 'Wooden crate', tags: ['crate', 'box', 'wood'], notes: 'A box of pine boards, 60 cm a side: it burns, it splinters.',
    mesh: () => paint(transformMesh(primitive('box', { size: 1, detail: 0.34 }), S(0.6, 0.6, 0.6)), { name: 'Boards', color: '#a87b4f', material: 'pine' }),
  },
  {
    id: 'example-barrel', name: 'Steel drum', tags: ['barrel', 'drum', 'steel'], notes: 'A 200-litre steel drum, painted blue.',
    mesh: () => paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.5 }), S(0.58, 0.88, 0.58)), { name: 'Drum', color: '#2f5fa8', material: 'steel' }),
  },
  {
    id: 'example-cone', name: 'Traffic cone', tags: ['cone', 'road', 'plastic'], notes: 'An orange road cone, 70 cm tall.',
    mesh: () => paint(transformMesh(primitive('cone', { size: 1, detail: 0.5 }), S(0.36, 0.7, 0.36)), { name: 'Cone', color: '#e8672a', material: 'plastic' }),
  },
  {
    id: 'example-ball', name: 'Rubber ball', tags: ['ball', 'toy', 'rubber'], notes: 'A red rubber ball, 22 cm across: it bounces.',
    mesh: () => paint(transformMesh(primitive('sphere', { size: 1, detail: 0.4 }), S(0.22, 0.22, 0.22)), { name: 'Ball', color: '#c8322d', material: 'rubber' }),
  },
  {
    id: 'example-pot', name: 'Clay pot', tags: ['pot', 'bowl', 'ceramic'], notes: 'A pot cut from a cylinder: a smaller one taken out of it (a boolean subtract).',
    mesh: () => {
      const outer = paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.4 }), S(0.4, 0.36, 0.4)), { name: 'Clay', color: '#b5653a', material: 'ceramic' });
      const inner = paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.4 }), S(0.34, 0.36, 0.34, 0, 0.04, 0)), { name: 'Clay', color: '#b5653a', material: 'ceramic' });
      return booleanMesh(outer, inner, 'subtract');
    },
  },
  // the intro movie's (src/intro/): baked from the code that builds them, rigged (build → { mesh, rig })
  {
    id: 'example-kraken', name: 'Kraken', tags: ['kraken', 'octopus', 'sea monster', 'rigged', 'movie'], category: MOVIE, kind: 'creature', kg: KRAKEN.mass,
    notes: 'The intro movie’s kraken (sim/kraken.js, render/kraken.js): a 30 m mantle, eight 63 m arms spread round it. Rigged as an octopus: each arm a chain of 6 bones (IK on its tip), its head and mantle; in the Rig it idles, swims, grabs and strikes.',
    build: async () => (await import('./krakenObject.js')).krakenExample(),
  },
  {
    id: 'example-frigate', name: 'Frigate', tags: ['frigate', 'ship', 'sailing ship', 'rigged', 'movie'], category: MOVIE, kind: 'vehicle', kg: 1150000,
    notes: 'The intro movie’s Spanish frigate (models/frigate.js, src/ship/frigateLayout.js): 36 guns, three masts. Her moving parts named and on pivots: the rudder, the wheel, the capstan, each mast’s yards and sails, the gaff, each gun’s barrel.',
    build: async () => (await import('./shipObject.js')).shipMesh({ nation: 'spain' }),
  },
  {
    id: 'example-pirate-frigate', name: 'Pirate frigate', tags: ['frigate', 'ship', 'pirates', 'sailing ship', 'rigged', 'movie'], category: MOVIE, kind: 'vehicle', kg: 1150000,
    notes: 'The pirate of the intro movie: the same frigate under the black flag (src/ship/nations.js), rigged as ours is (her rudder, wheel, capstan, yards, gaff and guns on pivots).',
    build: async () => (await import('./shipObject.js')).shipMesh({ nation: 'pirates' }),
  },
];

const T0 = Date.UTC(2026, 0, 1);

/** The examples made and kept in store (their ids, dates fixed). → [{ id, entry, notes }]. */
export async function exampleObjects(store) {
  const out = [];
  for (const X of OBJECT_EXAMPLES) {
    // (a recipe that builds its mesh and its rig: the movie's, rigged; its heading, kind and weight kept)
    const B = X.build ? await X.build() : { mesh: X.mesh() };
    const entry = { id: X.id, name: X.name, tags: X.tags, created: T0, rev: 0, ...(B.rig ? { rig: B.rig } : {}), ...(X.category ? { category: X.category } : {}), ...(X.kind ? { kind: X.kind } : {}), ...(X.kg ? { kg: X.kg } : {}) };
    const E = await saveDesign(store, B.mesh, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: X.name, design: { from: 'example' } });
    out.push({ id: X.id, entry: E, notes: X.notes });
  }
  return out;
}
