/**
 * The kits are agents (WP-KITS, FEAT-274): the kit presets that were (public/examples/kits/: a loadout with an
 * archetype, left from when every person was a soldier) are each an agent file of public/examples/agents/ now, a
 * person built from scratch (his own body, head and clothes by patterns), the loadout his gear. An old file that names
 * a kit (a sitter's `kit`, library/models/portrait.json) is read as the agent it became, by the mapping in
 * src/files/rules/kitAgents.json (kit id → agent id).
 *
 *   KIT_AGENTS            { <kit id>: <agent id> }
 *   AGENT_EXAMPLE_IDS     the agents' examples' ids (public/examples/agents/index.json), in its order
 *   exampleAgent(id)      an agent example by its id (or its title, or a kit id that became one) → its agent, or null
 *
 * Pure: no three.js, no DOM.
 */
import FILE from '../files/rules/kitAgents.json' with { type: 'json' };
import { AGENT_EXAMPLE_FILES } from './agents.js';

export const KIT_AGENTS = Object.freeze({ ...(FILE?.kits ?? {}) });
export const AGENT_EXAMPLE_IDS = AGENT_EXAMPLE_FILES.map((e) => e.id);

/** An example agent by its id, its title, or the kit it once was. */
export function exampleAgent(ref) {
  if (!ref || ref === 'none') return null;
  const id = KIT_AGENTS[ref] ?? ref;
  const E = AGENT_EXAMPLE_FILES.find((e) => e.id === id || e.title === id);
  if (!E) return null;
  return (E.file?.agents ?? []).find((a) => a?.name === E.title) ?? E.file?.agents?.[0] ?? null;
}
