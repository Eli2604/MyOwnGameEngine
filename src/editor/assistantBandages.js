/**
 * The assistant's bandage tool (FEAT-435, WP-BANDAGE; editor/assistantApi.js mixes it in, editor/assistantTools.js lists it in
 * the 'body' group): bandages put on a human agent of the library or taken off (his looks' bandages, sim/bandages.js; the
 * Rig's 🩹 Bandages and ▸ Wounds and human.html's 🩹 tab set the same), and his crowd's wounded (looks.wounded: a preset of
 * src/files/rules/personLooks.json bandages, or a share). An edit of the agents' library: one undo step, kept with him
 * (saved with the person as the rest of his looks).
 *
 *   bandage({ name, add: [{ kind, side, at, width, turns, state, blood, layer }], remove: index | 'all', wounded })
 *     → { summary }: what he wears now
 */
import { BANDAGE_KINDS, normalizeBandage, normalizeBandages, withoutBandage, bandageLabel } from '../sim/bandages.js';

const str = (description) => ({ type: 'string', description });
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const BANDAGE_TOOLS = [
  { name: 'bandage', kind: 'edit', title: 'Bandages on a person', description: `Put bandages on a human agent or take them off. add: [{ kind (${BANDAGE_KINDS.join(', ')}), side L|R, at (a finger's segment indexR2; a limb's 0..1; the torso's height m), width m, turns, state clean|bloodied|dirty|wet, blood 0..1, layer: over (over his clothes) }]. remove: an index or "all". wounded: his crowd's (everyday, battle, fieldHospital, or a share 0..1).`, input: obj({ name: str('Agent name [the Rig’s].'), add: { type: 'array', items: { type: 'object' }, description: 'Bandages to put on.' }, remove: str('An index, or "all".'), wounded: str('A preset, or a share 0..1.') }) },
];
export const BANDAGE_TOOL_NAMES = BANDAGE_TOOLS.map((t) => t.name);
/** It edits the agents' library (editor/assistantApi.js LIBRARY_TOOLS). */
export const BANDAGE_LIBRARY = { bandage: 'agents' };

export const bandagePlans = {
  async bandage(a = {}, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const name = a.name ?? this?.ed?.rigAgent;
    const i = T.lib.findIndex((q) => q.name === name);
    if (i < 0) throw new Error(name ? `No agent "${name}" (listAgents lists them).` : 'Which agent? Give his name (listAgents).');
    const A = T.lib[i];
    if (A.kind !== 'human') throw new Error(`${name} is a ${A.kind}: bandages are for a human.`);
    let list = normalizeBandages(A.looks?.bandages) ?? [];
    const done = [];
    if (a.remove != null) {
      const n = list.length;
      list = String(a.remove) === 'all' ? [] : withoutBandage(list, +a.remove) ?? [];
      if (list.length !== n) done.push(String(a.remove) === 'all' ? 'all off' : `#${a.remove} off`);
    }
    const bad = [];
    for (const e of Array.isArray(a.add) ? a.add : a.add ? [a.add] : []) {
      const n = normalizeBandage(e);
      if (!n) {
        bad.push(e?.kind ?? String(e));
        continue;
      }
      list = [...list, n];
      done.push(`on: ${bandageLabel(n)}`);
    }
    if (bad.length) throw new Error(`No bandage kind ${bad.join(', ')} (one of ${BANDAGE_KINDS.join(', ')}).`);
    const looks = { ...(A.looks ?? {}) };
    const L = normalizeBandages(list);
    if (L) looks.bandages = L;
    else delete looks.bandages;
    if (a.wounded !== undefined) {
      if (a.wounded === null || a.wounded === '') delete looks.wounded;
      else looks.wounded = Number.isFinite(+a.wounded) ? Math.max(0, Math.min(1, +a.wounded)) : String(a.wounded);
      done.push(`wounded: ${a.wounded ?? 'the rules’ default'}`);
    }
    if (!done.length) throw new Error('Nothing changed: add, remove or wounded.');
    T.lib[i] = normalizeAgent({ ...A, looks });
    const now = normalizeBandages(T.lib[i].looks?.bandages) ?? [];
    return { summary: `${name}: ${done.join('; ')}. He wears ${now.length ? now.map((e, k) => `#${k} ${bandageLabel(e)}`).join(', ') : 'no bandages'}.` };
  },
};
