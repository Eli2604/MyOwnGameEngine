import { partFigure, partFigureSettled, partFiguresReady } from '../objects/figureCache.js';

/**
 * A great ape's anatomy (render/apes.js sculpts it: render/sculpt.js): its skeleton here, its body in its file. The
 * body is the masses that make it: the pelvis, the pot belly, the barrel of the ribs, the pectorals, the trapezius and
 * the great hump of neck muscle up to the skull's crest, the deltoids, the biceps and triceps, the heavy forearms, the
 * hands (a palm, four fingers of two joints each and a short thumb), the short bowed legs, the feet with their
 * grasping big toe; the head: the cranium and its sagittal crest, the brow ridge over deep-set eyes, the cheek bones,
 * the muzzle, the broad flat nose, the lips' line, the heavy jaw (its own bone: it opens), the small ears.
 *
 * Those masses are the figure's sculpt prims (FEAT-200, PLAN3 GY: a creature's shape lives in its file):
 * creatures/animals/gorilla-silverback/figure.glb (a variant a build: silverback, blackback, female, young) and
 * creatures/animals/chimpanzee/figure.glb (chimpanzee, chimpanzeeFemale, chimpanzeeYoung), each variant
 * { build (its numbers: bulk, crest, belly, head, muzzle, ears, saddle, fur, its colours …), rest, prims, face }
 * (objects/figureFile.js; made by scripts/creatureFigures/makePrimates.mjs from the code that built them). The
 * mesher (render/creatureSculpt.js, render/sculpt.js) melts and meshes them at each tier's grid in the worker.
 * Node reads a figure at once; a page has it once read (apeFiguresReady; render/apes.js waits: filesReady).
 *
 * In its bind pose it stands upright, its arms down and a little out, metres for a silverback (1.7 m standing).
 * Its face moves (render/apeFace.js; apePose.js solves them): bones of its own for the brows, the upper lids, the
 * lips, the mouth's corners; the eyes their gaze.
 *
 *   BONES              [name, parent]; BI: name → index (the face's bones last)
 *   buildOf(species, role)   the build of a member of a troop
 *   apeVariant(build)  its figure's variant { build, rest, prims, face } (null while its file is coming)
 *   buildNumbers(build), restOf(build), primsOf(build), faceOf(build)   the variant's parts
 *   APE_BUILDS (their names), APE_FIGURES, apeFigureOf(build), apeFiguresReady(builds), apeFiguresSettled(builds)
 */
export const BONES = [
  ['root', null], ['pelvis', 'root'], ['spine1', 'pelvis'], ['spine2', 'spine1'], ['neck', 'spine2'], ['head', 'neck'], ['jaw', 'head'],
  ['clavL', 'spine2'], ['upperArmL', 'clavL'], ['foreArmL', 'upperArmL'], ['handL', 'foreArmL'], ['fingAL', 'handL'], ['fingBL', 'fingAL'], ['thumbL', 'handL'],
  ['clavR', 'spine2'], ['upperArmR', 'clavR'], ['foreArmR', 'upperArmR'], ['handR', 'foreArmR'], ['fingAR', 'handR'], ['fingBR', 'fingAR'], ['thumbR', 'handR'],
  ['thighL', 'pelvis'], ['shinL', 'thighL'], ['footL', 'shinL'], ['toesL', 'footL'],
  ['thighR', 'pelvis'], ['shinR', 'thighR'], ['footR', 'shinR'], ['toesR', 'footR'],
  // the face (render/apeFace.js): the brows, the upper lids, the lips, the mouth's corners
  ['browL', 'head'], ['browR', 'head'], ['lidL', 'head'], ['lidR', 'head'], ['lipUp', 'head'], ['lipLo', 'jaw'], ['cornerL', 'head'], ['cornerR', 'head'],
  // the eyes (their gaze)
  ['eyeL', 'head'], ['eyeR', 'head'],
];
export const BI = Object.fromEntries(BONES.map(([n], i) => [n, i]));

/** The figures (📦 library ids) the apes' builds are variants of. */
export const APE_FIGURES = { gorilla: 'creatures/animals/gorilla-silverback', chimpanzee: 'creatures/animals/chimpanzee' };
/** The gorilla's builds (its figure's variants; the troop's roles). */
const GORILLA = ['silverback', 'blackback', 'female', 'young'];
/** Every ape build (the names of its figures' variants). */
export const APE_BUILDS = [...GORILLA, 'chimpanzee', 'chimpanzeeFemale', 'chimpanzeeYoung'];
/** The figure a build is a variant of. */
export const apeFigureOf = (build) => (/^chimpanzee/.test(build) ? APE_FIGURES.chimpanzee : APE_FIGURES.gorilla);

/** The build of a member of a troop (sim/apes.js: its species and its role). */
export function buildOf(species, role) {
  if (species === 'chimpanzee') return role === 'young' ? 'chimpanzeeYoung' : role === 'female' ? 'chimpanzeeFemale' : 'chimpanzee';
  return GORILLA.includes(role) ? role : 'female';
}

/** A build's variant of its figure { build, rest, prims, face } (one it has not: its figure's default); null while the file is coming. */
export function apeVariant(build) {
  const F = partFigure(apeFigureOf(build));
  if (!F) return null;
  const V = F.data.variants;
  return V[build] ?? V[F.data.default];
}
/** Its numbers (bulk, crest, belly, head, muzzle, ears, saddle, fur; coat, skin and face colours; chimp). */
export const buildNumbers = (build) => apeVariant(build)?.build ?? null;
/** The bones' places at rest: [[x, y, z]] (BONES' order). */
export const restOf = (build) => apeVariant(build)?.rest ?? null;
/** Its prims { body, head, hands: [L, R], feet: [L, R], joints } for sculpt(). */
export const primsOf = (build) => apeVariant(build)?.prims ?? null;
/**
 * Where its face's parts are, in its rest (the sculpt's frame, metres): eye (the left's middle) and its radius re;
 * mouth (the line's middle), its half-width mw, its height and how deep its inside goes; the teeth. render/creatureSculpt.js cuts and fits them.
 */
export const faceOf = (build) => apeVariant(build)?.face ?? null;

/** These builds' figures read (a scene's apes asked for at once). → Promise. */
export const apeFiguresReady = (builds) => partFiguresReady([...new Set(builds)].map(apeFigureOf));
/** Are these builds' figures read, or given up on for now (asked for if not)? */
export const apeFiguresSettled = (builds) => builds.every((b) => (partFigure(apeFigureOf(b)), partFigureSettled(apeFigureOf(b))));
