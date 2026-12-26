/**
 * The library's example files of a kind read by their folder's index (FEAT-205: the files are the source; the code
 * reads them): public/examples/<agents|groups|stories>/index.json (`fireSim.itemExamples`: its items' id, title, category,
 * file, and `preset` where it is one of the Agent tab's presets) and each item's file (`fireSim.item`, editor/libraryFiles.js the format). The group presets (ai/groups.js),
 * the ships' crews (ai/crews/crewGroups.js), the agents' presets (ai/agents.js AGENT_PRESETS, WP-F205b) and the Story's
 * example storylines (story/examples.js) are read here; the
 * export (scripts/scenes.mjs, editor/libraryExamples.js) writes the index's summaries and the thumbnails from them.
 *
 *   readExampleItems('groups') → [{ id, title, category, file, preset? }]   in the index's order (a file that will not read is
 *                                left out with a warning)
 *
 * Pure: no three.js, no DOM (files/publicFiles.js reads, from the disk in node, fetched in the page).
 */
import { readPublicJson } from './publicFiles.js';

export async function readExampleItems(dir) {
  let index;
  try {
    index = await readPublicJson(`examples/${dir}/index.json`);
  } catch (e) {
    console.warn(`[examples] ${dir}/index.json not read:`, e?.message ?? e);
    return [];
  }
  const read = await Promise.all(
    (index?.items ?? []).map(async (it) => {
      try {
        return { id: it.id, title: it.title, category: it.category, ...(it.preset ? { preset: true } : {}), file: await readPublicJson(`examples/${it.file}`) };
      } catch (e) {
        console.warn(`[examples] ${it.file} not read:`, e?.message ?? e);
        return null;
      }
    }),
  );
  return read.filter(Boolean);
}
