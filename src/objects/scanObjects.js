/**
 * The CC0 Poly Haven scans the world draws, as objects of the project's 📦 Objects library (FEAT-177):
 * the scanned props (models/scannedProp.js: the chair, vase, bench, barrel, jerrycan, table), the gothic
 * statue (models/statue.js) and the brass candleholders (models/candelabra.js: three candlesticks, a .glb
 * each). Their files are in the repo (decisions D2/D5): public/library/objects/<id>/<file>.glb, each the
 * 1k glTF the game used to fetch from polyhaven.com packed as it is (scripts/vendorScans.mjs).
 * render/assets.js loadPolyHavenModel loads these first (the network only when they are not there).
 * Their folders (entry.json beside the .glb) are their source (FEAT-200, PLAN3 HN: recipes with `file: true`; their
 * entries were made here from the .glb as 📦 Objects › Import makes one, and that code deleted, each held to it first).
 *
 * Each: CC0 (public domain), by its author on Poly Haven (polyhaven.com/a/<polyhaven id>).
 */

/** The scans: id, name, polyhaven (its Poly Haven id), node (one node of a scan of several), file, by, kg, material, tags. */
export const SCANS = [
  { id: 'scans/wooden-chair', name: 'Wooden chair (scan)', polyhaven: 'WoodenChair_01', by: 'Jake Mobley', kg: 30, material: 'oak', tags: ['chair', 'throne', 'furniture', 'wood'] },
  { id: 'scans/brass-vase', name: 'Brass vase (scan)', polyhaven: 'brass_vase_02', by: 'Rico Cilliers', kg: 1.2, material: 'brass', tags: ['vase', 'brass', 'metal'] },
  { id: 'scans/painted-bench', name: 'Painted wooden bench (scan)', polyhaven: 'painted_wooden_bench', by: 'Kirill Sannikov', kg: 12, material: 'wood', tags: ['bench', 'furniture', 'wood'] },
  { id: 'scans/barrel', name: 'Steel barrel (scan)', polyhaven: 'Barrel_01', by: 'Jorge Camacho', kg: 18, material: 'steel', tags: ['barrel', 'drum', 'steel'] },
  { id: 'scans/jerrycan', name: 'Metal jerrycan (scan)', polyhaven: 'metal_jerrycan', by: 'Sean Buckley', kg: 4, material: 'steel', tags: ['jerrycan', 'fuel', 'steel'] },
  { id: 'scans/wooden-table', name: 'Wooden table (scan)', polyhaven: 'WoodenTable_01', by: 'Ethan Place', kg: 25, material: 'wood', tags: ['table', 'furniture', 'wood'] },
  { id: 'scans/gothic-statue', name: 'Gothic statue (scan)', polyhaven: 'gothic_statue', by: 'Benny Weimer', kg: 180, material: 'sandstone', tags: ['statue', 'stone', 'sandstone'] },
  // (the brass candleholders: its three nodes, in the scan's frame each where it stood: put together, the scan)
  { id: 'scans/brass-candelabrum', name: 'Brass candelabrum, seven arms (scan)', polyhaven: 'brass_candleholders', node: 'brass_candleholder_03', by: 'Tina', kg: 3, material: 'brass', tags: ['candelabra', 'candle', 'brass'] },
  { id: 'scans/brass-candleholder-three', name: 'Brass candleholder, three candles (scan)', polyhaven: 'brass_candleholders', node: 'brass_candleholder_02', by: 'Tina', kg: 1, material: 'brass', tags: ['candelabra', 'candle', 'brass'] },
  { id: 'scans/brass-candlestick', name: 'Brass candlestick (scan)', polyhaven: 'brass_candleholders', node: 'brass_candleholder_01', by: 'Tina', kg: 0.5, material: 'brass', tags: ['candelabra', 'candle', 'brass'] },
];

/** Its .glb's name: the Poly Haven id (and its node's). */
export const scanFileName = (S) => `${S.node ?? S.polyhaven}.glb`;
/** Its .glb from the site's root (public/…). */
export const scanFileUrl = (S) => `library/objects/${S.id}/${scanFileName(S)}`;

/** The files in the repo for a Poly Haven id: [url] (several nodes: all of them, put together in the scan's frame), or null. */
export function vendoredScan(polyhaven) {
  const L = SCANS.filter((S) => S.polyhaven === polyhaven);
  return L.length ? L.map(scanFileUrl) : null;
}

/** Its credit, as its entry's notes say it. */
export const scanCredit = (S) => `CC0 (public domain) scan by ${S.by}, Poly Haven: https://polyhaven.com/a/${S.polyhaven}${S.node ? ` (its node ${S.node})` : ''}; the 1k glTF packed as one .glb, as is.`;

/** The category they are listed under. */
export const SCAN_CATEGORY = 'Scans (CC0, Poly Haven)';

/** The recipes (objects/examples.js): their folders are their source (FEAT-200), checked by scripts/codeObjects.mjs. */
export const SCAN_OBJECT_EXAMPLES = SCANS.map((S) => ({ id: S.id, file: true, notes: scanCredit(S) }));
