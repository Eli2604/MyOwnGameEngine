/**
 * The CC0 Poly Haven scans the world draws, as objects of the project's 📦 Objects library (FEAT-177):
 * the scanned props (library/models/scannedProp.json: the chair, vase, bench, barrel, jerrycan, table), the gothic
 * statue (library/models/statue.json) and the brass candleholders (library/models/candelabra.json: three candlesticks, a .glb
 * each). Their files are in the repo (decisions D2/D5): public/library/objects/<id>/<file>.glb, each the
 * 1k glTF the game used to fetch from polyhaven.com packed as it is (scripts/vendorScans.mjs).
 * render/assets.js loadPolyHavenModel loads these first (the network only when they are not there).
 * Their folders (entry.json beside the .glb) are their source (FEAT-200): name, kg, material, tags, the credit (its
 * notes, design.by / design.url) are the entry's; this table only says which Poly Haven model (and node) is which
 * folder, for the loader and the script that packs them.
 *
 * Each: CC0 (public domain), by its author on Poly Haven (polyhaven.com/a/<polyhaven id>).
 */

/** The scans: id (its folder), polyhaven (its Poly Haven id), node (one node of a scan of several). */
export const SCANS = [
  { id: 'scans/wooden-chair', polyhaven: 'WoodenChair_01' },
  { id: 'scans/brass-vase', polyhaven: 'brass_vase_02' },
  { id: 'scans/painted-bench', polyhaven: 'painted_wooden_bench' },
  { id: 'scans/barrel', polyhaven: 'Barrel_01' },
  { id: 'scans/jerrycan', polyhaven: 'metal_jerrycan' },
  { id: 'scans/wooden-table', polyhaven: 'WoodenTable_01' },
  { id: 'scans/gothic-statue', polyhaven: 'gothic_statue' },
  // (the brass candleholders: its three nodes, in the scan's frame each where it stood: put together, the scan)
  { id: 'scans/brass-candelabrum', polyhaven: 'brass_candleholders', node: 'brass_candleholder_03' },
  { id: 'scans/brass-candleholder-three', polyhaven: 'brass_candleholders', node: 'brass_candleholder_02' },
  { id: 'scans/brass-candlestick', polyhaven: 'brass_candleholders', node: 'brass_candleholder_01' },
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
