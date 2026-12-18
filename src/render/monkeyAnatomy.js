import { BONES as APE_BONES } from './apeAnatomy.js';
import { partFigure, partFigureSettled, partFiguresReady } from '../objects/figureCache.js';

/**
 * A monkey's anatomy (render/monkeys.js sculpts it: render/creatureSculpt.js, render/sculpt.js), in the great apes'
 * form (render/apeAnatomy.js): the same skeleton (so render/apePose.js solves its limbs to their aims, its face moves
 * by the same bones: render/apeFace.js) and a tail of five bones from the root of the spine. Its body is the masses
 * that make it (the narrow pelvis and the rump, a macaque's bare pink sitting pads, the lean belly, the deep narrow
 * chest, the slim limbs, hands with long slender fingers, long grasping feet, the tail tapering; the head: a round
 * cranium, the brow, the face's bare plate, the muzzle, the nose, the lips' line, the jaw, the ears), and they are its
 * file's (FEAT-200, PLAN3 GY): creatures/animals/monkey-<species>/figure.glb, its variant { build (its numbers: head,
 * muzzle, tail, ears, brow, its colours: back, belly, face, hands, mantle, cap, pads, fur, eye), rest, prims, face }
 * (made by scripts/creatureFigures/makePrimates.mjs from the code that built them; meshed in the worker).
 *
 * In its bind pose it stands upright, arms down and a little out (metres for a size-1 macaque: 0.5 m head and body).
 *
 *   MBONES, MBI          the apes' bones and the tail's; name → index
 *   MONKEY_SPECIES       macaque, capuchin, langur (a build each)
 *   monkeyBuild(species, coat)    the build of one
 *   monkeyVariant(build) its figure's variant (null while its file is coming)
 *   monkeyNumbers(build), monkeyRest(build), monkeyPrims(build), monkeyFace(build)   the variant's parts
 *   monkeyFigureOf(build), monkeyFiguresReady(builds), monkeyFiguresSettled(builds)
 */
export const TAIL = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'];
export const MBONES = [...APE_BONES, ['tail1', 'pelvis'], ['tail2', 'tail1'], ['tail3', 'tail2'], ['tail4', 'tail3'], ['tail5', 'tail4']];
export const MBI = Object.fromEntries(MBONES.map(([n], i) => [n, i]));

/** The monkeys' builds (a figure each: creatures/animals/monkey-<build>). */
export const MONKEY_SPECIES = ['macaque', 'capuchin', 'langur'];
export const monkeyBuild = (species, coat) => (MONKEY_SPECIES.includes(coat) ? coat : MONKEY_SPECIES.includes(species) ? species : 'macaque');
/** The figure a build is the variant of. */
export const monkeyFigureOf = (build) => `creatures/animals/monkey-${MONKEY_SPECIES.includes(build) ? build : 'macaque'}`;

/** A build's variant { build, rest, prims, face }; null while its file is coming. */
export function monkeyVariant(build) {
  const F = partFigure(monkeyFigureOf(build));
  if (!F) return null;
  const V = F.data.variants;
  return V[build] ?? V[F.data.default];
}
/** Its numbers (head, muzzle, tail, ears, brow; back, belly, face, hands, mantle, cap, pads colours; fur; eye). */
export const monkeyNumbers = (build) => monkeyVariant(build)?.build ?? null;
/** The bones' places at rest (MBONES' order). */
export const monkeyRest = (build) => monkeyVariant(build)?.rest ?? null;
/** Its prims { body, head, hands: [L, R], feet: [L, R] } for sculpt(). */
export const monkeyPrims = (build) => monkeyVariant(build)?.prims ?? null;
/** Its face's parts for creatureSculpt.js (as apeAnatomy.js faceOf). */
export const monkeyFace = (build) => monkeyVariant(build)?.face ?? null;

/** These builds' figures read. → Promise. */
export const monkeyFiguresReady = (builds) => partFiguresReady([...new Set(builds)].map(monkeyFigureOf));
/** Are these builds' figures read, or given up on for now (asked for if not)? */
export const monkeyFiguresSettled = (builds) => builds.every((b) => (partFigure(monkeyFigureOf(b)), partFigureSettled(monkeyFigureOf(b))));
