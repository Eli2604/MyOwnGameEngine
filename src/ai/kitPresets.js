/**
 * The agent kit presets as files (WP-O): named loadouts to start from (a crusader, a viking, a two-sword samurai, …
 * a ninja: a kit's primary and gear, the archetype he is deployed as, a few looks), each a file in
 * public/examples/kits/<id>.kit.json, listed in order by that folder's index.json; no code table. Read once at start
 * (this module waits for them at its end, so its importers do; node reads them from the disk, the page fetches them:
 * files/publicFiles.js, as the rig files are read). Used by the agents' library (ai/agents.js: the kitted examples),
 * the portrait (models/portrait.js: Kitted as) and so the armoury showcase.
 *
 *   KIT_PRESETS                { <id>: { name, archetype, kit, looks } } in the index's order
 *   readKitPreset(json)        a file read and checked: → { id, name, archetype, kit, looks } (throws with the reason)
 *   loadKitPresets()           the folder read again (KIT_PRESETS filled in place)
 *
 * The file: { kind: 'fireSim.kitPreset', version: 1, id, name, archetype, kit: { primary, gear, … }, looks? }
 * (kit and looks as an agent's: ai/agentKit.js normalizeGear, ai/agents.js normalizeAgent read them).
 */
import { readPublicJson } from '../files/publicFiles.js';

export const KIT_PRESET_KIND = 'fireSim.kitPreset';
export const KIT_PRESET_INDEX_KIND = 'fireSim.kitPresetIndex';
/** Their folder (public/examples/kits/). */
export const KIT_PRESETS_DIR = 'examples/kits/';

/** The presets by id, in the index's order (filled by loadKitPresets). */
export const KIT_PRESETS = {};

/** A preset file read and checked. */
export function readKitPreset(d) {
  if (!d || typeof d !== 'object' || d.kind !== KIT_PRESET_KIND) throw new Error(`Not a kit preset (kind ${JSON.stringify(d?.kind ?? null)}, not ${KIT_PRESET_KIND})`);
  if (typeof d.id !== 'string' || !d.id) throw new Error('A kit preset has its id');
  if (!d.kit || typeof d.kit !== 'object') throw new Error(`Kit preset ${d.id}: no kit`);
  return { id: d.id, name: String(d.name ?? d.id), archetype: String(d.archetype ?? 'soldier'), kit: d.kit, ...(d.looks ? { looks: d.looks } : {}) };
}

/** The folder read by its index (a file that will not read is left out with a warning). → [id]. */
export async function loadKitPresets() {
  const I = await readPublicJson(`${KIT_PRESETS_DIR}index.json`);
  if (I?.kind !== KIT_PRESET_INDEX_KIND || !Array.isArray(I.files)) throw new Error(`${KIT_PRESETS_DIR}index.json: not a kit preset index`);
  const read = await Promise.all(
    I.files.map(async (id) => {
      try {
        return readKitPreset(await readPublicJson(`${KIT_PRESETS_DIR}${id}.kit.json`));
      } catch (e) {
        console.warn(`[kits] ${id}.kit.json not read:`, e?.message ?? e);
        return null;
      }
    }),
  );
  for (const k of Object.keys(KIT_PRESETS)) delete KIT_PRESETS[k];
  for (const P of read) if (P) {
    const { id, ...X } = P;
    KIT_PRESETS[id] = X;
  }
  return Object.keys(KIT_PRESETS);
}

await loadKitPresets();
