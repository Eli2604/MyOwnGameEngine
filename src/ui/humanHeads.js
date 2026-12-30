/**
 * human.html's head choice (WP-HUMANPAGE, FEAT-354; the user, 2026-12-30: "allow choosing a male or female head, besides
 * dogs head and current one size fits all head so we can see and test it"): the choices and what each sets, from
 * src/files/rules/humanHeads.json:
 *  - generic: the one size fits all head (today's default: the ICT head, the bench's man with no body of his own);
 *  - male, female: the sex's body (sim/bodyDesign.js sexBody) and head preset (objects/headPreset.js anatomy/heads/male,
 *    female), looks.sex, a hair style unless the query gives one;
 *  - dog: the dog's head (ui/headClothLab.js, its mesh the library object anatomy/animal-heads/dog) in place of the figures;
 * &head=ict (the default head) and &clothHead=dog (the dog) still mean what they did; &head=sculpted (the old sculpted head,
 * removed: WP-NOSCULPTHEAD, FEAT-373) the default head.
 *
 *   HUMAN_HEADS                   the rules (default, heads, aliases, clothHead)
 *   HUMAN_HEAD_MENU               the select's choices: [{ id, label }] (menu not false)
 *   humanHeadId(x)                → a choice's id ('ict' → 'generic'; unknown → null)
 *   humanHeadOf(qs)               → the query's choice: { id, ...its rules } (&head, else &clothHead, else the default)
 *   headLooks(looks, H, o)        → the looks with the choice's sex, face.head and hair (unless o.keepHair: the query's
 *                                   own) laid over them; nothing else changed
 *
 * Pure: no three.js, no DOM.
 */
import RULES from '../files/rules/humanHeads.json' with { type: 'json' };

export const HUMAN_HEADS = RULES;
export const HUMAN_HEAD_MENU = Object.entries(RULES.heads).filter(([, H]) => H.menu !== false).map(([id, H]) => ({ id, label: H.label }));

export function humanHeadId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  const id = RULES.aliases?.[s] ?? s;
  return RULES.heads[id] ? id : null;
}
/** The choice by id (its rules with its id), the default's for an unknown one. */
export const humanHead = (id) => {
  const k = humanHeadId(id) ?? RULES.default;
  return { id: k, ...RULES.heads[k] };
};

/** The query's choice (a URLSearchParams or anything with get): &head, else &clothHead's, else the default. */
export function humanHeadOf(qs) {
  const h = humanHeadId(qs?.get?.('head') ?? null);
  if (h) return humanHead(h);
  const c = RULES.clothHead?.[qs?.get?.('clothHead') ?? ''];
  return humanHead(c ?? RULES.default);
}

/**
 * The looks with the choice's sex, head preset (face.head) and hair laid over them; what the choice does not name stays as
 * it is (the page lays each choice over the figure's own looks as they were before any: the one size fits all head its own).
 */
export function headLooks(looks, H, { keepHair = false } = {}) {
  const L = { ...(looks ?? {}) };
  if (H?.face) L.face = { ...(L.face ?? {}), head: H.face };
  if (H?.sex) L.sex = H.sex;
  if (H?.hair && !keepHair) L.hair = H.hair;
  return L;
}
