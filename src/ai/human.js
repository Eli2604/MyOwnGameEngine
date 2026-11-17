/**
 * The human: the agent kind every person in the world is (a squad's men, guards, crews,
 * drivers). It was called the soldier; a soldier is now what a human is deployed as (an
 * archetype: soldier, knight, magician, kung-fu fighter, samurai), and what he can do is his
 * skill tree's (ai/skills.js).
 *
 * Old saved things still say 'soldier': a scene's rig selection, a film's subject ids
 * ('soldier:Alpha:1'), declared impacts, sense profiles. `normalizeKind` and `normalizeSubjectId`
 * read them as the human; everything written now says 'human'.
 */
export const HUMAN = 'human';

/** The kind as it is called now ('soldier' → 'human'; anything else as it is). */
export function normalizeKind(kind) {
  return kind === 'soldier' ? HUMAN : kind;
}

/** A film subject's id as it is called now ('soldier:Alpha:1' → 'human:Alpha:1'). */
export function normalizeSubjectId(id) {
  return typeof id === 'string' && (id === 'soldier' || id.startsWith('soldier:')) ? HUMAN + id.slice('soldier'.length) : id;
}
