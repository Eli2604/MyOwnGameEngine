/**
 * The made city's park layouts (FEAT-479, WP-PARKS1): public/library/parks/ (its index and a file per park size), read
 * the same in the page, a worker and node (bundled as JSON: the city generator is synchronous). What a park of each size
 * holds is the file's; src/world/gen/city/parks.js lays it on a block (parkPlan), src/files/rules/cityParks.json says
 * which size a park is.
 *
 *   PARK_LAYOUTS        { id: layout } (small, medium, large)
 *   parkLayout(id)      a layout by its id (null: not known)
 *
 * Pure: no three.js, no DOM.
 */
import INDEX from '../../public/library/parks/index.json' with { type: 'json' };
import SMALL from '../../public/library/parks/small.park.json' with { type: 'json' };
import MEDIUM from '../../public/library/parks/medium.park.json' with { type: 'json' };
import LARGE from '../../public/library/parks/large.park.json' with { type: 'json' };

const FILES = { 'small.park.json': SMALL, 'medium.park.json': MEDIUM, 'large.park.json': LARGE };

/** The layouts by id, in the index's order (a file the index names but not bundled here: left out, with a warning). */
export const PARK_LAYOUTS = Object.fromEntries(
  (INDEX.items ?? [])
    .map((it) => {
      const L = FILES[it.file];
      if (!L) console.warn(`[parks] ${it.file}: not bundled (src/files/parkLayouts.js)`);
      return L?.format === 'fireSim.parkLayout' ? [it.id, L] : null;
    })
    .filter(Boolean),
);

/** A layout by its id (null: not known). */
export const parkLayout = (id) => PARK_LAYOUTS[id] ?? null;
