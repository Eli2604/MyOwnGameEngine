/**
 * The 📦 Objects' examples (PLAN3 FW) that code makes. The designed ones (crate, drum, cone, ball, pot,
 * the doors, the street lamp and traffic light, the pickups) are files now, public/library/objects/<id>/
 * (FEAT-200, PLAN3 GZ): edited in the Objects module, checked by objects/fileCheck.js.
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
import { saveDesign } from './library.js';
import { KRAKEN } from '../sim/kraken.js';
import { CODE_OBJECT_EXAMPLES } from './codeObjects.js';
import { KIT_EXAMPLES, KIT_CATEGORY } from './kit/index.js';
import { SCAN_OBJECT_EXAMPLES, SCANS, glbWithoutImages } from './scanObjects.js';

/** The heading of the intro movie's objects in the Open dialog and the picker. */
export const MOVIE = 'From the intro movie (rigged)';

/** The recipes: { id, name, tags, mesh() → a designed mesh }. */
export const OBJECT_EXAMPLES = [
  // the kit as real piece objects (objects/kit/: weapons, shields, headgear, armour, garments, tools;
  // extracted from ai/agentKit.js + operator/kitGear.js, the rifle and tunic included)
  ...KIT_EXAMPLES.map((X) => ({ ...X, category: X.category ?? KIT_CATEGORY })),
  // the intro movie's (src/intro/): baked from the code that builds them, rigged (build → { mesh, rig })
  {
    id: 'example-kraken', name: 'Kraken', tags: ['kraken', 'octopus', 'sea monster', 'rigged', 'movie'], category: MOVIE, kind: 'creature', kg: KRAKEN.mass,
    notes: 'The intro movie’s kraken (sim/kraken.js, render/kraken.js): a 30 m mantle, eight 63 m arms spread round it. Rigged as an octopus: each arm a chain of 6 bones (IK on its tip), its head and mantle; in the Rig it idles, swims, grabs and strikes.',
    build: async () => (await import('./krakenObject.js')).krakenExample(),
  },
  {
    id: 'example-shipobject', name: 'Ship (generic frigate hull)', tags: ['shipobject', 'ship', 'frigate hull', 'sailing ship', 'rigged', 'movie'], category: MOVIE, kind: 'vehicle', kg: 1150000,
    notes: 'The ship object (objects/shipObject.js shipMesh) baked as one ship made from the frigate layout: hull banded copper, wales, ochre strake and bulwarks; masts, yards and sails (a mast’s square sails one piece), ensign and pennant, 36 guns on pivots, rudder, wheel and capstan on pivots. The generic ship object, separate from the named frigates below.',
    build: async () => (await import('./shipObject.js')).shipMesh({ nation: 'britain' }),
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
  // code-built models as objects with pieces, rigs and physics (objects/codeObjects.js, FEAT-177)
  ...CODE_OBJECT_EXAMPLES,
  // the CC0 Poly Haven scans the world draws, their files in the repo (objects/scanObjects.js)
  ...SCAN_OBJECT_EXAMPLES,
];

const T0 = Date.UTC(2026, 0, 1);

/** The examples made and kept in store (their ids, dates fixed). → [{ id, entry, notes }]. */
export async function exampleObjects(store) {
  const out = [];
  for (const X of OBJECT_EXAMPLES) {
    // (a recipe of files: an imported model's entry made of them, as 📦 Objects › Import makes one; its id, date fixed)
    if (X.files) {
      const files = await X.files();
      const { parseModel, entryFromModel } = await import('../models/meshTools.js');
      // (its shape and parts read without its images: none decoded where there is no browser)
      const root = await parseModel(files.map((f) => (/\.glb$/i.test(f.name) ? { ...f, data: glbWithoutImages(f.data) } : f)));
      const { id, name, tags, notes, files: _f, material, ...meta } = X;
      const S = SCANS.find((q) => q.id === id);
      const e = entryFromModel(root, files, { ...meta, id, name, tags, created: T0, rev: 0, source: 'imported', ...(S ? { design: { from: 'scan', polyhaven: S.polyhaven, ...(S.node ? { node: S.node } : {}), license: 'CC0', by: S.by, url: `https://polyhaven.com/a/${S.polyhaven}` } } : {}) });
      // (its material, the candles' wax aside)
      if (material) e.parts = e.parts.map((p) => ({ ...p, material: /candles/i.test(p.name) ? 'wax' : material }));
      await store.putFiles(id, files);
      out.push({ id, entry: await store.save(e), notes });
      continue;
    }
    // (an object whose file is its source, FEAT-200: read from the project library as it is, objects/fileObjects.js)
    if (X.file) {
      const { readObjectFiles } = await import('./fileObjects.js');
      const { entry, files } = await readObjectFiles(X.id);
      const { savedAt: _s, ...E } = entry;
      await store.putFiles(X.id, files);
      out.push({ id: X.id, entry: await store.save(E), notes: X.notes });
      continue;
    }
    // (a recipe that builds its mesh and its rig: the movie's, rigged; its heading, kind and weight kept)
    const B = X.build ? await X.build() : { mesh: X.mesh() };
    const { id, name, tags, notes, build, mesh, ...meta } = X;
    const built = Object.fromEntries(Object.entries(B).filter(([k]) => k !== 'mesh'));
    const entry = { ...meta, ...built, id, name, tags, created: T0, rev: 0 };
    const E = await saveDesign(store, B.mesh, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: X.name, design: { from: 'example' } });
    out.push({ id: X.id, entry: E, notes: X.notes });
  }
  return out;
}
