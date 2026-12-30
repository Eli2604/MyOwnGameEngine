/**
 * What work a piece starts (FEAT-211, FEAT-213: the split proposal shows it): a head piece starts its face
 * (§Head: expressions, speech, the teeth set), a hair piece its groom (§Hair), a garment its fit, and a piece
 * that moves its part of the rig (Prepare rig: on a pivot, cloth, flutters…).
 *
 *   pieceWork(piece)        → [{ work: 'styling' | 'animation', what, where, section? }]
 *   proposalWork(pieces)    → [{ index, piece, starts: pieceWork(piece) }]   (the pieces that start any)
 *   describeWork(list)      → one line: "Head: styling the face (§Head), animation expressions and speech (§Head); …"
 *
 * Pure (no three.js, no DOM): the Objects panel's Propose split, the assistant's proposePieceSplit and tests.
 * section: the Objects panel's section that does it (OBJECT_SECTIONS' keys), when it is one.
 */
import { headKindOfPiece } from './headFace.js';
import { hairRegionOfPiece } from './hairGroom.js';
import { useOfPart } from './partPhysics.js';

/** What a head piece of each kind starts (objects/headFace.js headKindOfPiece). */
const HEAD_WORK = {
  head: [['styling', 'the face (its skin, brows, the teeth and tongue sets)'], ['animation', 'expressions and speech (lip sync)']],
  eyes: [['styling', 'the eyes'], ['animation', 'blinks and where they look']],
  teeth: [['styling', 'the teeth set'], ['animation', 'with the jaw as it speaks']],
  jaw: [['animation', 'the jaw opening as it speaks']],
};
/** What a hair piece starts (objects/hairGroom.js hairRegionOfPiece). */
const HAIR_WORK = { scalp: 'grooming its hair', brows: 'grooming its brows', beard: 'grooming its beard' };
/** What a rig use starts (objects/partPhysics.js PART_USES; rigid starts none). */
const USE_WORK = {
  pivot: 'turns on its pivot',
  cloth: 'cloth on the cloth solver',
  line: 'a line on the rope solver',
  bend: 'bends on a chain of bones',
  flutter: 'flutters in the wind',
  hang: 'hangs, and can fall',
  garment: 'worn: skinned to the body',
  gear: 'carried: held by a bone',
};

/** The work a piece starts: styling and animation, each with where it is done. */
export function pieceWork(piece) {
  if (!piece) return [];
  const out = [];
  const hair = hairRegionOfPiece(piece);
  // (brows and lashes are hair, though their names say eye)
  const head = hair ? null : headKindOfPiece(piece);
  if (head) for (const [work, what] of HEAD_WORK[head] ?? []) out.push({ work, what, where: '§Head', section: 'head' });
  if (hair) out.push({ work: 'styling', what: HAIR_WORK[hair], where: '§Hair', section: 'groom' });
  const tags = (piece.tags ?? []).map((t) => String(t).toLowerCase());
  if (tags.includes('garment')) out.push({ work: 'styling', what: 'a garment another figure can wear', where: 'its right-click: Save it as a garment' });
  if (tags.includes('light')) out.push({ work: 'styling', what: 'its light (colour, when it is on)', where: 'its piece' });
  const use = useOfPart(piece);
  // (a head piece's motion is its face's, not a rig part's)
  if (USE_WORK[use] && !(head && use === 'flutter')) out.push({ work: 'animation', what: USE_WORK[use], where: 'Rig from its parts: Prepare rig' });
  return out;
}

/** The pieces of a proposal that start any work, in order. */
export function proposalWork(pieces) {
  return (pieces ?? []).map((p, index) => ({ index, piece: p.name, starts: pieceWork(p) })).filter((w) => w.starts.length);
}

/** The work in one line (the panel's say, the assistant's summary). */
export function describeWork(list) {
  return (list ?? [])
    .map((w) => `${w.piece}: ${w.starts.map((s) => `${s.work} ${s.what} (${s.where})`).join(', ')}`)
    .join('; ');
}
