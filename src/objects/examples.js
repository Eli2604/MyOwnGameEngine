/**
 * The 📦 Objects' examples (PLAN3 FW): designed objects made from the code (a primitive shaped,
 * cut with a boolean, its regions painted and made of a material), as the Objects module designs
 * them (objects/design.js, objects/csg.js; kept as its .glb: objects/library.js saveDesign).
 * scripts/codeObjects.mjs writes them to the project's 📦 library (public/library/objects/<folder>/<name>/, each
 * id its path: objects/libraryIds.js, PLAN3 HC); the Open dialog's Examples for 📦 Objects lists that library.
 *
 * And the intro movie's frigates (OBJECT_EXAMPLES' build: baked from the code that builds them, objects/shipObject.js)
 * under *From the intro movie (rigged)*: the frigate and the pirate with their moving parts on pivots
 * (objects/rigFit.js). The kraken is not made here: its files are the source (FEAT-200, objects/fileCheck.js
 * checks them: public/library/objects/creatures/fantasy/kraken/, rigged as an octopus, its arms in chains).
 *
 * exampleObjects(store) → [{ id, entry }] saved into store (a ModelStore: in memory for the script);
 * their ids and dates fixed (the files the same on every export).
 */
import { saveDesign } from './library.js';
import { CODE_OBJECT_EXAMPLES } from './codeObjects.js';
import { KIT_EXAMPLES, KIT_CATEGORY } from './kit/index.js';
import { FIGURE_EXAMPLES } from './kit/figures.js';
import { SCAN_OBJECT_EXAMPLES, SCANS, glbWithoutImages } from './scanObjects.js';

/** The heading of the intro movie's objects in the Open dialog and the picker. */
export const MOVIE = 'From the intro movie (rigged)';

/** The recipes: { id, name, tags, mesh() → a designed mesh }. */
export const OBJECT_EXAMPLES = [
  // the kit as real piece objects (objects/kit/: weapons, shields, headgear, armour, garments, tools;
  // extracted from ai/agentKit.js + operator/kitGear.js, the rifle and tunic included)
  ...KIT_EXAMPLES.map((X) => ({ ...X, category: X.category ?? KIT_CATEGORY })),
  // a figure as a picture makes him, split into pieces: his garments another can wear (FEAT-204)
  ...FIGURE_EXAMPLES,
  // the intro movie's (src/intro/): baked from the code that builds them, rigged (build → { mesh, rig }); one frigate:
  // the pirate and the British ship were the same hull and rig under other flags, stored twice more (ship/nations.js
  // has their flags; the world's frigates take theirs from it)
  {
    id: 'ships/ships/frigate', name: 'Frigate', tags: ['frigate', 'ship', 'sailing ship', 'rigged', 'movie'], category: MOVIE, kind: 'vehicle', kg: 1150000,
    notes: 'The intro movie’s Spanish frigate (models/frigate.js, src/ship/frigateLayout.js): 36 guns, three masts. Her moving parts named and on pivots: the rudder, the wheel, the capstan, each mast’s yards and sails, the gaff, each gun’s barrel.',
    // (her flags her looks: 'ships/ships/frigate#britain' …, each look's flags PNG files of hers: shipObject.js frigateObject)
    build: async () => (await import('./shipObject.js')).frigateObject(),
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
    const built = Object.fromEntries(Object.entries(B).filter(([k]) => k !== 'mesh' && k !== 'files'));
    const entry = { ...meta, ...built, id, name, tags, created: T0, rev: 0 };
    let E = await saveDesign(store, B.mesh, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: X.name, design: { from: 'example' } });
    // (files of its own beside its mesh: a look's images, the frigate's flags)
    if (B.files?.length) {
      await store.putFiles(X.id, B.files);
      E = await store.save({ ...E, files: [...E.files.filter((f) => !B.files.some((q) => q.name === f.name)), ...B.files.map((f) => ({ name: f.name, type: f.mime ?? 'image/png', size: f.data.length }))] });
    }
    out.push({ id: X.id, entry: E, notes: X.notes });
  }
  return out;
}
