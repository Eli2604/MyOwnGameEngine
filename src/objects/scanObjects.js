/**
 * The CC0 Poly Haven scans the world draws, as objects of the project's 📦 Objects library (FEAT-177):
 * the scanned props (models/scannedProp.js: the chair, vase, bench, barrel, jerrycan, table), the gothic
 * statue (models/statue.js) and the brass candleholders (models/candelabra.js: three candlesticks, a .glb
 * each). Their files are in the repo (decisions D2/D5): public/library/objects/<id>/<file>.glb, each the
 * 1k glTF the game used to fetch from polyhaven.com packed as it is (scripts/vendorScans.mjs).
 * render/assets.js loadPolyHavenModel loads these first (the network only when they are not there);
 * scripts/codeObjects.mjs writes their entries (objects/examples.js: a recipe with files, not a mesh).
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

/** Its .glb's bytes: from the repo's file (node: the disk; a browser: fetched). */
async function scanBytes(S) {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(new URL(`../../public/${scanFileUrl(S)}`, import.meta.url)));
  }
  const r = await fetch(scanFileUrl(S));
  if (!r.ok) throw new Error(`${scanFileUrl(S)}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** The recipes (objects/examples.js): an object made of its files (an imported model's entry), not of a mesh. */
export const SCAN_OBJECT_EXAMPLES = SCANS.map((S) => ({
  id: S.id,
  name: S.name,
  tags: ['scan', 'cc0', 'poly haven', ...S.tags],
  notes: scanCredit(S),
  category: SCAN_CATEGORY,
  kg: S.kg,
  material: S.material,
  files: async () => [{ name: scanFileName(S), data: await scanBytes(S) }],
}));

/**
 * A .glb without its images (its materials' textures taken out): its shape and parts read where no image
 * can be decoded (node: the entry made by scripts/codeObjects.mjs). → Uint8Array.
 */
export function glbWithoutImages(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const J = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jsonLen)));
  const strip = (v) => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !/Texture$/.test(k)).map(([k, x]) => [k, strip(x)]));
    return v;
  };
  J.materials = strip(J.materials ?? []);
  delete J.textures;
  delete J.images;
  delete J.samplers;
  let js = new TextEncoder().encode(JSON.stringify(J));
  const pad = (4 - (js.length % 4)) % 4;
  const rest = u8.subarray(20 + jsonLen);
  const out = new Uint8Array(20 + js.length + pad + rest.length);
  const o = new DataView(out.buffer);
  out.set(u8.subarray(0, 12));
  o.setUint32(8, out.length, true);
  o.setUint32(12, js.length + pad, true);
  o.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  out.fill(0x20, 20 + js.length, 20 + js.length + pad);
  out.set(rest, 20 + js.length + pad);
  return out;
}
