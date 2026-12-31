/**
 * The creatures as objects (📦 Objects › File › Open… › yours: the "Creatures" headings): every dog breed,
 * every animal species and a human, the ones the Rig and the Groups pick from, listed read-only beside the
 * library's objects.
 *
 *  - Open (a dog, an animal): its figure as the world builds it (render/dogs.js buildDog, render/animals.js
 *    buildAnimal, at rest) made an object of the library once (saveCreatureObject): its mesh baked into a
 *    .glb (objects/library.js saveDesign, objects/glb.js), its parts as regions by the figure's own parts
 *    (body, head, legs, tail...: skin, its teeth, claws and hooves bone), its feet on the ground, its head
 *    towards +z; a four-legged one rigged too (objects/rigFit.js fitQuadruped, moving as the beast it is
 *    most like: a horse, a deer, cattle, a sheep), so placed it walks as an animal with it as its body. It
 *    is then an object like any other: re-skinned, sculpted, given parts and physics. Opened again, the
 *    object made from it is opened (design.creature: its pick), not another; "Make a new copy" makes one.
 *  - A human: his figure needs the Rig's sculpt assets (operator/rig.js), so his card opens the Rig.
 *  - Every card: "↗ Open in 🦴 Rig" (rig/objects.js rigTargetForCreature): its moves, keys and groom.
 *
 * Why a source of its own and not an Objects stage of its own: the Objects stage edits library entries (a
 * .glb in the model store); the Rig already shows the creature live. A read-only card that becomes an
 * object on Open keeps one path for both (editor/libraryFileMenu.js sourceOf, objectCreatures).
 */
import { BREEDS } from '../files/creatures.js';
import { SPECIES } from '../files/creatures.js';
import { normalizeEntry } from '../models/modelLibrary.js';
import { bakeMaterial } from './library.js';
import { rigTargetForCreature } from '../rig/objects.js';

/** The Open dialog's headings for them. */
export const CREATURE_CATEGORIES = { dog: 'Creatures: dogs', sp: 'Creatures: animals', human: 'Creatures: people' };
/** A human's card (opened on the Rig). */
export const HUMAN_PICK = 'human:soldier';
/** The library heading the objects made from them are kept under. */
export const CREATURE_HEADING = 'Creatures';

/**
 * The beast a four-legged creature's rig moves as (objects/rigFit.js RIG_LIKE): its own body's for a hoofed
 * one (a goat a goat's, FEAT-215), a fox a fox's, a deer's for the other light-footed (a dog, a cat, a hare), null for
 * the rest (a bird, a snake, a mouse).
 */
export function creatureLike(pick) {
  const [t, k] = String(pick ?? '').split(':');
  if (t === 'dog') return BREEDS[k] ? 'deer' : null;
  const S = t === 'sp' ? SPECIES[k] : null;
  if (!S) return null;
  if (S.kind === 'ungulate') return { horse: 'horse', deer: 'deer', cattle: 'cattle', elephant: 'elephant', sheep: 'sheep', goat: 'goat', boar: 'boar' }[S.body] ?? 'horse';
  if (S.kind === 'fox') return 'fox';
  if (S.kind === 'feline' || S.kind === 'rabbit' || S.kind === 'squirrel') return 'deer';
  return null;
}

/** Every creature as a card: [{ pick, label, category, like, makes (it can be made an object) }]. */
export function creatureList() {
  const out = [];
  for (const [k, B] of Object.entries(BREEDS)) out.push({ pick: `dog:${k}`, label: B.label ?? k, category: CREATURE_CATEGORIES.dog, like: creatureLike(`dog:${k}`), makes: true });
  for (const [k, S] of Object.entries(SPECIES)) out.push({ pick: `sp:${k}`, label: S.label.replace(/ \(.*\)$/, ''), category: CREATURE_CATEGORIES.sp, like: creatureLike(`sp:${k}`), makes: true });
  out.push({ pick: HUMAN_PICK, label: 'Human (a soldier)', category: CREATURE_CATEGORIES.human, like: null, makes: false });
  return out;
}

/** What the Rig shows for a card (rig/objects.js): its stand-in; a human: the Rig's man. */
export function creatureRigTarget(pick) {
  if (pick === HUMAN_PICK) return { kind: 'human' };
  return rigTargetForCreature(pick);
}

/** The object made from a creature already (its entry's design.creature), or null. */
export const creatureEntry = (entries, pick) => (entries ?? []).find((e) => e?.design?.creature === pick) ?? null;

const BONE = /teeth|tooth|claw|hoof|hooves|horn|tusk|beak|bill|bone|nail/i;

/**
 * A creature's figure, built as the world builds it and posed at rest, as one design mesh (objects/design.js:
 * pos, idx, reg, regions, col): its parts as regions (the figure's own parts: body, neck, head, legs, tail;
 * the same part of one colour one region), skin (bone: teeth, claws, hooves, a beak), centred on x and z
 * with its feet at y 0, its head towards +z. In node as in the browser.
 */
export async function creatureMesh(pick) {
  const THREE = await import('three');
  const { fromObject3D } = await import('./design.js');
  const [t, k] = String(pick ?? '').split(':');
  let F;
  if (t === 'dog' && BREEDS[k]) {
    const { buildDog, poseDog, dogFigureReady } = await import('../render/dogs.js');
    await dogFigureReady(); // (its body read from its file: render/partFigures.js)
    F = buildDog(k, 1);
    poseDog(F, { anim: 'stand', speed: 0 }, 0, 1 / 60);
  } else if (t === 'sp' && SPECIES[k]) {
    const { buildAnimal, poseAnimal } = await import('../render/animals.js');
    // (a hoofed one's body read from its file first: render/beasts.js)
    await (await import('../render/animals.js')).animalFiguresReady([k]);
    F = buildAnimal(k, SPECIES[k].coats[0], 1);
    poseAnimal(F, { species: k, anim: 'stand', speed: 0, p: [0, 0, 0], yaw: 0 }, 0, 1 / 60);
  } else throw new Error(`Not a creature that can be made an object: ${pick}`);
  F.root.updateMatrixWorld(true);
  // its parts by the figure's own groups (F.head, F.legs.LF...): a mesh's part the nearest named one above it
  const partOf = new Map();
  const name = (s) => (s === 'mesh' || s === 'merged' ? 'Body' : s).replace(/M$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();
  for (const [key, v] of Object.entries(F)) {
    if (key === 'root' || key.startsWith('_')) continue;
    if (v?.isObject3D) partOf.set(v, name(key));
    else if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const [sub, q] of Object.entries(v)) if (q?.isObject3D && !partOf.has(q)) partOf.set(q, key === 'legs' ? `Leg ${sub}` : name(key));
  }
  const visible = (o) => {
    for (let q = o; q; q = q.parent) if (!q.visible) return false;
    return true;
  };
  // (the shells of its fur and its instances: the first one, the figure's own surface; what is hidden left out)
  const G = new THREE.Group();
  F.root.traverse((o) => {
    if (!o.isMesh || !visible(o) || !o.geometry?.getAttribute('position')) return;
    let part = null;
    for (let q = o; q && !part; q = q.parent) part = partOf.get(q) ?? null;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const m = new THREE.Mesh(o.geometry, mats.map((M) => bakeMaterial({ roughness: 1, name: BONE.test(`${o.name} ${M?.name ?? ''}`) ? 'bone' : '', color: M?.color?.isColor ? M.color.clone() : new THREE.Color(0x999999) })));
    if (mats.length === 1) m.material = m.material[0];
    m.name = part ?? 'Body';
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    G.add(m);
  });
  G.updateMatrixWorld(true);
  const mesh = fromObject3D(G);
  // regions: one a part and colour, named so
  const key = (r) => `${r.name.split(' / ')[0]}|${r.color}|${/ \/ bone$/.test(r.name) ? 'b' : ''}`;
  const keep = new Map(), regions = [];
  const map = mesh.regions.map((r) => {
    const kk = key(r);
    if (!keep.has(kk)) {
      const part = r.name.split(' / ')[0];
      const bone = / \/ bone$/.test(r.name);
      const same = regions.filter((q) => q.part === part).length;
      keep.set(kk, regions.length);
      regions.push({ part, name: `${part}${bone ? ' (bone)' : same ? ` ${same + 1}` : ''}`, color: r.color, material: bone ? 'bone' : 'skin' });
    }
    return keep.get(kk);
  });
  mesh.reg = Uint8Array.from(mesh.reg, (r) => Math.min(255, map[r]));
  mesh.regions = regions.slice(0, 256).map(({ part: _p, ...r }) => r);
  // centred on x and z, its feet at 0
  const P = mesh.pos;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) (lo[c] = Math.min(lo[c], P[i + c])), (hi[c] = Math.max(hi[c], P[i + c]));
  const off = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) P[i + c] -= off[c];
  if (mesh.base) for (let i = 0; i < mesh.base.length; i += 3) for (let c = 0; c < 3; c++) mesh.base[i + c] -= off[c];
  return mesh;
}

/**
 * A creature made an object of the library (store: editor/modelStore.js): its mesh (creatureMesh) saved as a
 * designed object under "Creatures" (design.creature: its pick), rigged when it has four legs (fitQuadruped,
 * its head towards +z; a fit that fails: kept unrigged). o: { name, entries (the library: a name not taken),
 * thumb (root, E) → its picture }. → { entry, rigged }.
 */
export async function saveCreatureObject(store, pick, { name = null, entries = null, thumb = null } = {}) {
  const C = creatureList().find((c) => c.pick === pick);
  if (!C?.makes) throw new Error(`Not a creature that can be made an object: ${pick}`);
  const { saveDesign, uniqueName } = await import('./library.js');
  const mesh = await creatureMesh(pick);
  const all = entries ?? (await store.list().catch(() => []));
  let entry = await saveDesign(store, mesh, { name: uniqueName(all, name ?? C.label), source: 'designed', category: CREATURE_HEADING, design: { from: 'creature', creature: pick }, thumb });
  let rigged = false;
  if (C.like) {
    try {
      const { fitQuadruped } = await import('./rigFit.js');
      const rig = fitQuadruped(mesh.pos, { forward: '+z', like: C.like });
      entry = await store.save(normalizeEntry({ ...entry, rig }));
      rigged = !!entry.rig;
    } catch (e) {
      console.warn(`[objects] ${C.label}: no skeleton fitted (${e.message})`);
    }
  }
  return { entry, rigged };
}
