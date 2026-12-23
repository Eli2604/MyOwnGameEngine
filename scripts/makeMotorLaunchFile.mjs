/**
 * The Rig's motor launch as a library file (FEAT-200, WP-E; like the other boats: its rig file
 * public/examples/rigs/boats.rig.json motorBoat names it): public/library/objects/ships/boats/motor-launch, made once
 * from the code that drew it (rig/vehicleMeshes.js buildBoatMesh at REV: the island's rowing-boat size, a small cabin,
 * an outboard), piece by piece in its own frame (front +x, up +y, the gunwale at 0.55 m):
 *
 *   Hull, Strake, Floor, Foredeck, Cabin (walls, roof, corner posts), Glass, Wheel, Bench, Fuel tank, Outboard and
 *   Propeller; the outboard on its pivot `motor` (it swings to steer), the propeller on `prop` under it; each region's
 *   look the render/materials.js material it was drawn with (paint, wood, gunmetal, plastic, glass).
 *
 * rig/vehicleMeshes.js buildBoatMesh draws it from the file (render/objectFiles.js objectModel), its hull's paint and its
 * glass its own (the boat's colour, the rain on the glass), its joints the rig file's.
 *
 *   node scripts/makeMotorLaunchFile.mjs            write it
 *   node scripts/makeMotorLaunchFile.mjs --check    its triangles, regions and pieces against the stored file
 */
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { writeObject } from './devObjects.mjs';
import { readObjectFile } from './objectFileEdit.mjs';

export const LAUNCH_REV = process.env.REV ?? '54cea4c8';
export const LAUNCH_FILE = 'ships/boats/motor-launch';

const NOTES = `The Rig’s motor launch (the Rig’s Vehicles: the boat), its file its source (FEAT-200, WP-E): made by scripts/makeMotorLaunchFile.mjs from the code that drew it (rig/vehicleMeshes.js buildBoatMesh at ${LAUNCH_REV}): the island’s rowing-boat size, 4.8 m, a red hull with its white strake, floor boards and foredeck, a small cabin (walls, roof, posts, glass all round, the wheel), a bench and a fuel tank; the outboard on its steering pivot (motor) and its propeller on its own (prop). Drawn by rig/vehicleMeshes.js buildBoatMesh, moved by its rig file (public/examples/rigs/boats.rig.json motorBoat): its hull’s paint the boat’s colour, its glass wet in the rain.`;

/** The old boat, baked: its pieces named, its pivots. */
export async function launchObject() {
  const { buildBoatMesh } = await oldModule(LAUNCH_REV, 'src/rig/vehicleMeshes.js');
  const { bakeObject } = await import('../src/objects/bakedObjects.js');
  const B = buildBoatMesh({});
  const [hull, strake, floor, deck, cabin, bench, tank, motor] = B.group.children;
  const [walls, roof, glass, p1, p2, p3, p4, wheel] = cabin.children;
  const [cowl, leg, prop] = motor.children;
  const parts = [
    ['Hull', hull], ['Strake', strake], ['Floor', floor], ['Foredeck', deck], ['Cabin', [walls, roof, p1, p2, p3, p4]], ['Glass', glass], ['Wheel', wheel],
    ['Bench', bench], ['Fuel tank', tank], ['Propeller', prop], ['Outboard', [cowl, leg]],
  ];
  const out = bakeObject(B.group, parts, {
    looks: 'mat',
    frame: 'own',
    hp: 300,
    zones: 4,
    effect: 'none',
    material: { Hull: 'wood', Strake: 'wood', Floor: 'wood', Foredeck: 'wood', Cabin: 'wood', Glass: 'glass', Wheel: 'steel', Bench: 'wood', 'Fuel tank': 'plastic', Outboard: 'steel', Propeller: 'steel' },
    pivots: [
      { name: 'motor', label: 'Outboard (steers)', of: motor, axis: [0, 1, 0], min: -0.7, max: 0.7, parts: ['Outboard'] },
      { name: 'prop', label: 'Propeller', of: prop, axis: [1, 0, 0], parent: 'motor', parts: ['Propeller'] },
    ],
    like: 'boat',
    physics: { environment: 'water', gravity: 1, buoyancy: 1, wind: 1 },
  });
  B.dispose();
  return out;
}

const triangleList = (m) => {
  const out = [];
  for (let t = 0; t < m.reg.length; t++) {
    const P = [];
    for (let c = 0; c < 3; c++) {
      const i = m.idx[t * 3 + c] * 3;
      P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]].map((v) => Math.round(v * 1000) / 1000).join(','));
    }
    out.push(P.sort().join('|') + '@' + m.reg[t]);
  }
  return out.sort();
};

async function write() {
  const made = await launchObject();
  let old = null;
  try {
    old = (await readObjectFile(LAUNCH_FILE)).entry;
  } catch {}
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, {
    entry: {
      ...(old ?? {}),
      id: LAUNCH_FILE,
      name: 'Motor launch (the Rig’s)',
      tags: ['boat', 'motorboat', 'launch', 'outboard', 'vehicle'],
      source: 'designed',
      category: 'Vehicles',
      kind: 'vehicle',
      kg: 450,
      notes: NOTES,
      pieces: made.pieces,
      rig: made.rig,
      hitZones: made.hitZones,
      physics: made.physics,
      created: old?.created ?? Date.UTC(2026, 0, 1),
      rev: (old?.rev ?? 0) + 1,
    },
  });
  const files = (await store.files(LAUNCH_FILE)).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  await writeObject(ROOT, { entry: E, files });
  console.log(`${LAUNCH_FILE}: ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces (${made.pieces.map((p) => p.name).join(', ')}), pivots ${made.rig.pivots.map((p) => `${p.name} ${p.at}`).join('; ')}`);
}

async function check() {
  const made = await launchObject();
  const { entry, mesh } = await readObjectFile(LAUNCH_FILE);
  const A = triangleList(made.mesh), S = triangleList(mesh);
  const out = [];
  if (A.length !== S.length) out.push(`triangles: ${A.length} vs stored ${S.length}`);
  else if (A.some((x, k) => x !== S[k])) out.push('triangles differ');
  const piv = (r) => JSON.stringify((r?.pivots ?? []).map((q) => [q.name, q.at, q.parent === 'body' ? null : q.parent ?? null, q.parts]));
  if (piv(entry.rig) !== piv(made.rig)) out.push('pivots differ');
  if (JSON.stringify(entry.pieces.map((p) => p.name)) !== JSON.stringify(made.pieces.map((p) => p.name))) out.push('pieces differ');
  return out;
}

if (process.argv[1]?.endsWith('makeMotorLaunchFile.mjs')) {
  if (process.argv.includes('--check')) {
    const out = await check();
    for (const d of out) console.error(d);
    if (out.length) process.exit(1);
    console.log(`${LAUNCH_FILE}: the stored file is as the old code drew it`);
  } else await write();
}
