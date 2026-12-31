import { normalizeCompanion, companionSpec } from './agents.js';
import { BREEDS, SPECIES } from '../files/creatures.js';
import { LINK, normalizeLink } from '../sim/animalLink.js';

/**
 * An animal tied to a person, as the editors set it (FEAT-481, WP-LEASH): the link (heel, leash, free) on a group's
 * member (its own animal, over its agent's: the Groups editor's member menu, editor/groups/panel.js) and on a placed
 * person (library/models/enemy.json animal, animalLink, animalLength, animalRadius: the scene editor's inspector). The
 * link's behaviour is sim/animalLink.js; its numbers src/files/rules/animalLink.json.
 *
 *   LINK_LABELS                       the links' names
 *   memberCompanion(m)                a group entry's own animal: undefined (its agent's), null (none) or its companion
 *   normalizeMemberCompanion(m)       { companion } to keep on a normalized entry, or {} (ai/groups.js normalizeMember)
 *   withMemberCompanion(a, m)         its agent with the entry's own animal over his (ai/groups.js memberList)
 *   setMemberCompanion(G, j, c, lib)  the group's members with member j's own animal set (c: a companion, null none,
 *                                     undefined its agent's again): its run split there and merged again
 *   sameCompanion(p, q)               two entries' own animals the same (a run merges only those)
 *   personAnimal(p, man)              a placed person's animal by its params ({ companion } over his agent's, or {})
 */
export const LINK_LABELS = { heel: 'At heel', leash: 'On a leash', free: 'Running free' };

/** A group entry's own animal: undefined (none of its own: its agent's), null (none at all), or a companion. */
export function memberCompanion(m) {
  if (!m || !('companion' in m) || m.companion === undefined) return undefined;
  if (m.companion === null) return null;
  return normalizeCompanion(m.companion) ?? undefined;
}
/** The entry's own animal as a normalized entry keeps it ({ companion } or nothing). */
export function normalizeMemberCompanion(m) {
  const c = memberCompanion(m);
  return c === undefined ? {} : { companion: c };
}
/** Its agent (a man) with the entry's own animal over his own. */
export function withMemberCompanion(a, m) {
  const c = memberCompanion(m);
  if (c === undefined || a?.kind !== 'human') return a;
  const out = { ...a };
  if (c) out.companion = c;
  else delete out.companion;
  return out;
}
/** Two entries' own animals the same (none of their own both, none at all both, or the same companion). */
const companionKey = (m) => {
  const c = memberCompanion(m);
  return c === undefined ? 'agent' : JSON.stringify(c);
};
export const sameCompanion = (p, q) => companionKey(p) === companionKey(q);

/**
 * The group's members with member j's (its number in the formation: ai/groups.js memberList, an agent's entry) own
 * animal set: c a companion ({ pick, side, link, length?, radius? }), null none, undefined its agent's again. Its entry's
 * run split there (each one of its own) and neighbours of the same agent and the same animal merged again. → the members
 * (a new list), or null (no such member, or not an agent's).
 */
export function setMemberCompanion(G, j, c, lib = []) {
  if (!G?.members) return null;
  const one = [], at = [];
  for (const q of G.members) {
    const ok = !q.agent || q.agentDef || lib.some((x) => x.name === q.agent);
    for (let k = 0; k < (q.count ?? 1); k++) {
      if (ok && (q.agent || q.species || q.object)) at.push(one.length);
      one.push({ ...q, count: 1 });
    }
  }
  const i = at[j];
  if (i == null || !one[i].agent) return null;
  const m = { ...one[i] };
  if (c === undefined) delete m.companion;
  else m.companion = c === null ? null : normalizeCompanion(c);
  if (m.companion === undefined) delete m.companion;
  one[i] = m;
  const out = [];
  for (const q of one) {
    const p = out.at(-1);
    const lim = q.agent ? 24 : 200;
    if (p && !p.agentDef && !q.agentDef && ((q.agent && p.agent === q.agent) || (q.species && p.species === q.species)) && sameCompanion(p, q) && p.count + q.count <= lim) p.count += q.count;
    else out.push({ ...q });
  }
  return out;
}

/**
 * A placed person's animal by its params (library/models/enemy.json; the hook personAnimal, models/recordModel.js):
 * animal 'auto' (his agent's, if he has one), 'none', a dog's breed or a species that walks; animalLink 'auto' (his
 * agent's link, a lead for one chosen here), 'heel', 'leash', 'free'; animalLength (m, a lead's) and animalRadius (m,
 * free). man: his agent's man (ai/agents.js agentToMan: his companion spec), or null. → { companion } (a spec, or null:
 * none) to merge over his agent's fields, or {} (as his agent has it).
 */
export function personAnimal(p = {}, man = null) {
  const pick = String(p?.animal ?? 'auto');
  const link = normalizeLink(p?.animalLink);
  const own = man?.companion ?? null;
  const extra = (l) => ({
    ...(l && l !== 'heel' ? { link: l } : {}),
    ...(l === 'leash' && Number.isFinite(+p?.animalLength) && p.animalLength !== LINK.leash.length ? { length: +p.animalLength } : {}),
    ...(l === 'free' && Number.isFinite(+p?.animalRadius) && p.animalRadius !== LINK.free.radius ? { radius: +p.animalRadius } : {}),
  });
  if (pick === 'none') return { companion: null };
  if (pick === 'auto') {
    if (!own || !link) return {};
    const c = { ...own };
    delete c.link;
    delete c.length;
    delete c.radius;
    return { companion: { ...c, ...extra(link) } };
  }
  const k = BREEDS[pick] ? `dog:${pick}` : SPECIES[pick] ? `sp:${pick}` : null;
  if (!k) return {};
  const spec = companionSpec({ pick: k, side: p?.animalSide === 'right' ? 'right' : 'left', ...extra(link ?? 'leash') });
  return spec ? { companion: spec } : {};
}
