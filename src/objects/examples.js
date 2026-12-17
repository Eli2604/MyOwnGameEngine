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
import { primitive, transformMesh, mergeMeshes } from './design.js';
import { booleanMesh } from './csg.js';
import { saveDesign } from './library.js';
import { KRAKEN } from '../sim/kraken.js';
import { CODE_OBJECT_EXAMPLES } from './codeObjects.js';
import { KIT_EXAMPLES, KIT_CATEGORY } from './kit/index.js';
import { FIGURE_EXAMPLES } from './kit/figures.js';
import { SCAN_OBJECT_EXAMPLES, SCANS, glbWithoutImages } from './scanObjects.js';

const S = (x, y, z, tx = 0, ty = 0, tz = 0) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, tx, ty, tz, 1];
const paint = (m, region) => ((m.regions = [region]), m);
const mergeAll = (ms) => ms.reduce((a, b) => mergeMeshes(a, b));
const pc = (m, name, color, material, phys) => paint(m, { name, color, material, phys });
/** A box piece: size x,y,z at tx,ty,tz. */
const pbox = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'body' }) => pc(transformMesh(primitive('box', { size: 1, detail: 0.25 }), S(sx, sy, sz, tx, ty, tz)), name, color, material, phys);
/** A cylinder piece (winch, pulley, keylock, cap). */
const pcyl = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'metal part' }) => pc(transformMesh(primitive('cylinder', { size: 1, detail: 0.3 }), S(sx, sy, sz, tx, ty, tz)), name, color, material, phys);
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
  {
    id: 'example-door', name: 'Door', tags: ['door', 'gear', 'wood'], kind: 'building',
    notes: 'A door: its leaf and handle (two pieces, shown in the hierarchy and exploded). Its rig events (public/examples/rigs/door.rig.json): on an E press or someone entering the doorway, the agent opens it and the handle turns and the leaf swings.',
    mesh: () => {
      const leaf = paint(transformMesh(primitive('box', { size: 1, detail: 0.2 }), S(0.9, 2.0, 0.06, 0, 1.0, 0)), { name: 'Leaf', color: '#8a5a34', material: 'wood', phys: { role: 'door', wind: 'none', stiffness: 1, hit: 'normal' } });
      const handle = paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.25 }), S(0.05, 0.16, 0.05, 0.36, 1.05, 0.06)), { name: 'Handle', color: '#c9a24a', material: 'brass', phys: { role: 'handle', wind: 'none', stiffness: 1, hit: 'normal' } });
      return mergeMeshes(leaf, handle);
    },
  },
  // the kit as real piece objects (objects/kit/: weapons, shields, headgear, armour, garments, tools;
  // extracted from ai/agentKit.js + operator/kitGear.js, the rifle and tunic included)
  ...KIT_EXAMPLES.map((X) => ({ ...X, category: X.category ?? KIT_CATEGORY })),
  // a figure as a picture makes him, split into pieces: his garments another can wear (FEAT-204)
  ...FIGURE_EXAMPLES,
  {
    id: 'example-street-lamp', name: 'Street lamp', tags: ['light', 'lamp', 'street', 'rigged'], kind: 'thing',
    notes: 'A street lamp with a lamp piece that is a light: Post, Hood and Light. Its rig (rig/pieceLights.js lightRigDef): the Light can switch on/off, pulse, flicker, change colour and warm glow, and piece clip lampSway swings it. Light pieces: Light.',
    mesh: () => mergeAll([
      pbox('Post', 0.12, 2.6, 0.12, 0, 1.3, 0, '#2f3338', 'steel', { role: 'metal part' }),
      pbox('Hood', 0.5, 0.14, 0.5, 0, 2.64, 0, '#3a3d42', 'steel', { role: 'metal part' }),
      pbox('Light', 0.3, 0.3, 0.3, 0, 2.42, 0, '#ffd39a', 'glass', { role: 'glass' }),
    ]),
  },
  {
    id: 'example-traffic-light', name: 'Traffic light', tags: ['light', 'traffic', 'street', 'rigged'], kind: 'thing',
    notes: 'A traffic light whose three lamps are light pieces: Pole, Housing, Red Light, Amber Light, Green Light. Light clips (rig/pieceLights.js): pulse, redAlert, colourCycle, beacon, switchOn/off, dim; each lamp keeps its own colour by its name (red, amber, green).',
    mesh: () => mergeAll([
      pbox('Pole', 0.1, 2.6, 0.1, 0, 1.3, 0, '#2f3338', 'steel', { role: 'metal part' }),
      pbox('Housing', 0.42, 1.1, 0.32, 0, 2.35, 0, '#1c1e21', 'plastic', { role: 'body' }),
      pbox('Red Light', 0.26, 0.26, 0.08, 0, 2.68, 0.18, '#ff2a1a', 'glass', { role: 'glass' }),
      pbox('Amber Light', 0.26, 0.26, 0.08, 0, 2.35, 0.18, '#ffae00', 'glass', { role: 'glass' }),
      pbox('Green Light', 0.26, 0.26, 0.08, 0, 2.02, 0.18, '#2aff6a', 'glass', { role: 'glass' }),
    ]),
  },
  {
    id: 'example-castle-gate', name: 'Castle gate', tags: ['door', 'gate', 'castle', 'wood', 'rigged'], kind: 'thing',
    notes: 'A large castle gate of two wooden leaves and a handle, plus a wooden beam. Its rig (rig/doors.js castleGate): 2 agents push it; they can put the beam across (holding it shut) and take it off; pieces Leaf L, Leaf R, Handle, Wooden Beam.',
    mesh: () => mergeAll([
      pbox('Leaf L', 0.9, 2.4, 0.12, -0.46, 1.2, 0, '#6b4a2b', 'wood'),
      pbox('Leaf R', 0.9, 2.4, 0.12, 0.46, 1.2, 0, '#6b4a2b', 'wood'),
      pbox('Handle', 0.08, 0.2, 0.08, 0.04, 1.05, 0.12, '#3a3d42', 'steel', { role: 'metal part' }),
      pbox('Wooden Beam', 2.1, 0.14, 0.12, 0, 1.2, 0.16, '#8a5a2b', 'wood'),
    ]),
  },
  {
    id: 'example-drawbridge', name: 'Castle drawbridge', tags: ['door', 'drawbridge', 'castle', 'chain', 'rigged'], kind: 'thing',
    notes: 'A wooden drawbridge deck on chains with pulleys and a winch. Its rig (rig/doors.js drawbridge): the winch turns, the chains and pulleys move, the deck lowers; pieces Deck, Chain L, Chain R, Pulley, Winch.',
    mesh: () => mergeAll([
      pbox('Deck', 2.6, 0.12, 2.4, 0, 0.1, 0.9, '#6b4a2b', 'wood'),
      pbox('Chain L', 0.06, 1.8, 0.06, -1.1, 1.1, -0.2, '#4a4d52', 'steel', { role: 'metal part' }),
      pbox('Chain R', 0.06, 1.8, 0.06, 1.1, 1.1, -0.2, '#4a4d52', 'steel', { role: 'metal part' }),
      pcyl('Pulley', 0.16, 0.12, 0.16, -1.1, 2.0, -0.2, '#3a3d42', 'steel'),
      pcyl('Winch', 0.2, 0.5, 0.2, 0, 0.6, -0.3, '#5a4632', 'wood', { role: 'body' }),
    ]),
  },
  {
    id: 'example-portcullis', name: 'Castle iron fence (portcullis)', tags: ['door', 'portcullis', 'castle', 'fence', 'chain', 'rigged'], kind: 'thing',
    notes: 'A lowering iron fence on chains, with a winch and pulley. Its rig (rig/doors.js portcullis): the winch turns, the chains move, the fence rises and falls; pieces Fence, Chain L, Chain R, Winch, Pulley.',
    mesh: () => mergeAll([
      pbox('Fence', 2.4, 2.2, 0.12, 0, 1.4, 0, '#4a4d52', 'steel', { role: 'metal part' }),
      pbox('Chain L', 0.05, 1.2, 0.05, -0.9, 2.9, 0, '#3a3d42', 'steel', { role: 'metal part' }),
      pbox('Chain R', 0.05, 1.2, 0.05, 0.9, 2.9, 0, '#3a3d42', 'steel', { role: 'metal part' }),
      pcyl('Winch', 0.22, 0.35, 0.22, 0, 3.1, -0.25, '#4a4d52', 'steel'),
      pcyl('Pulley', 0.16, 0.1, 0.16, 0.9, 3.05, -0.25, '#3a3d42', 'steel'),
    ]),
  },
  {
    id: 'example-glass-door', name: 'Modern glass door', tags: ['door', 'glass', 'modern', 'keylock', 'rigged'], kind: 'thing',
    notes: 'A modern glass door in a frame: glass leaf on hinges, a handle and a keylock. Its rig (rig/doors.js glassDoor): locked, it needs brass-key; unlock, then the handle turns and the leaf swings on its hinges; pieces Frame, Leaf, Handle, Keylock.',
    mesh: () => mergeAll([
      pbox('Frame', 1.1, 2.2, 0.12, 0, 1.1, -0.06, '#2f3338', 'steel', { role: 'metal part' }),
      pbox('Leaf', 0.9, 2.0, 0.05, 0, 1.05, 0, '#9fd8e8', 'glass', { role: 'body' }),
      pbox('Handle', 0.05, 0.22, 0.05, 0.36, 1.05, 0.07, '#c9ced3', 'steel', { role: 'metal part' }),
      pcyl('Keylock', 0.1, 0.05, 0.1, -0.36, 1.05, 0.07, '#b08d3c', 'brass', { role: 'metal part' }),
    ]),
  },
  {
    id: 'example-sliding-door', name: 'Sliding building door', tags: ['door', 'sliding', 'modern', 'glass', 'rigged'], kind: 'thing',
    notes: 'A building door with two sliding panels in a frame. Its rig (rig/doors.js slidingDoor): the panels slide sideways on E or when someone walks up; pieces Frame, Panel L, Panel R, Handle.',
    mesh: () => mergeAll([
      pbox('Frame', 2.2, 2.2, 0.14, 0, 1.1, -0.07, '#2f3338', 'steel', { role: 'metal part' }),
      pbox('Panel L', 0.95, 2.0, 0.06, -0.5, 1.0, 0, '#b9c6cc', 'glass', { role: 'body' }),
      pbox('Panel R', 0.95, 2.0, 0.06, 0.5, 1.0, 0, '#b9c6cc', 'glass', { role: 'body' }),
      pbox('Handle', 0.05, 0.3, 0.05, -0.05, 1.05, 0.07, '#c9ced3', 'steel', { role: 'metal part' }),
    ]),
  },
  {
    id: 'example-health-crate', name: 'Health crate', tags: ['pickup', 'health', 'crate', 'gear'], kind: 'thing',
    notes: 'A health pickup: pieces Crate and Cross. Its rig event (public/examples/rigs/health-crate.rig.json): on E or someone walking into it the agent plays its pickup animation, the crate disappears and the agent gets +25 health (capped by maxHealth).',
    mesh: () => {
      const crate = paint(transformMesh(primitive('box', { size: 1, detail: 0.25 }), S(0.36, 0.28, 0.28, 0, 0.14, 0)), { name: 'Crate', color: '#d9d5cc', material: 'plastic', phys: { role: 'body' } });
      const cross = paint(transformMesh(primitive('box', { size: 1, detail: 0.25 }), S(0.2, 0.06, 0.04, 0, 0.16, 0.15)), { name: 'Cross', color: '#d23c32', material: 'plastic', phys: { role: 'body' } });
      return mergeMeshes(crate, cross);
    },
  },
  {
    id: 'example-power-cell', name: 'Power cell', tags: ['pickup', 'power', 'gear'], kind: 'thing',
    notes: 'A power upgrade pickup: pieces Cell and Cap. Its rig event (public/examples/rigs/power-up.rig.json): on E the agent uses it, the cell disappears and its power goes up by 15 (capped by maxPower).',
    mesh: () => {
      const cell = paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.3 }), S(0.12, 0.26, 0.12, 0, 0.13, 0)), { name: 'Cell', color: '#2f8fd8', material: 'glass', phys: { role: 'body' } });
      const cap = paint(transformMesh(primitive('cylinder', { size: 1, detail: 0.3 }), S(0.15, 0.04, 0.15, 0, 0.28, 0)), { name: 'Cap', color: '#3a3d42', material: 'steel', phys: { role: 'metal part' } });
      return mergeMeshes(cell, cap);
    },
  },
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
