/**
 * The library's crates, barrels and the modular kit's pieces given an edge-decal layer (FEAT-366, WP-EDGEKIT;
 * docs/engine/rendering/materials.md#edge-decals): each part the file names (src/files/rules/edgeDecals.json `library`)
 * gets one layer of the kind 'edgeDecal' with that look's tint, opacity and rule (worn corners, chipped paint, grime in
 * the concave seams); its earlier edge-decal layers are replaced, its other layers kept. Written into the objects'
 * entry.json (public/library/objects/<id>/), their rev raised (their pictures are then baked again: thumbRev behind it)
 * and the index's line with it. No .glb changes: the strips are made where the object is drawn (render/edgeDecals.js).
 *
 *   node tools/authoring/addEdgeDecals.mjs [id …]     (none: every id of the file's library.objects)
 *
 * tools/authoring/makeModularKit.mjs calls withEdgeKitLayers on the kit's entries it writes, so a kit made again keeps them.
 */
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { libraryEdgeLook, libraryEdgeIds, EDGE_LAYER_KIND } from '../../src/objects/edgeDecals.js';
import { newLayer } from '../../src/objects/materialLayers.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const DIR = join(ROOT, 'public', 'library', 'objects');

/** The entry with the file's edge-decal layers on its parts (other layers kept). → { entry, parts: [the parts given one] }. */
export function withEdgeKitLayers(E) {
  const named = [];
  const parts = (E.parts ?? []).map((p) => {
    const L = libraryEdgeLook(E.id, p.name);
    const kept = (p.layers ?? []).filter((l) => l?.kind !== EDGE_LAYER_KIND);
    if (!L) return kept.length === (p.layers ?? []).length ? p : { ...p, ...(kept.length ? { layers: kept } : {}) };
    named.push(p.name);
    // (its id from the look: the same each time it is written)
    const layer = newLayer(EDGE_LAYER_KIND, { id: `edge-${L.look}`.slice(0, 24), name: L.name, color: L.color, opacity: L.opacity, edge: L.edge });
    return { ...p, layers: [...kept, layer] };
  });
  return { entry: { ...E, parts }, parts: named };
}

/** CRLF on disk, as the repo's JSON is. */
const json = (o) => JSON.stringify(o, null, 1).replace(/\n/g, '\r\n') + '\r\n';

async function main(ids) {
  const want = ids.length ? ids : libraryEdgeIds();
  const index = JSON.parse(await readFile(join(DIR, 'index.json'), 'utf8'));
  const savedAt = new Date().toISOString();
  for (const id of want) {
    const file = join(DIR, ...id.split('/'), 'entry.json');
    const E = JSON.parse(await readFile(file, 'utf8'));
    const { entry, parts } = withEdgeKitLayers(E);
    if (!parts.length) {
      console.log(id, 'no part named in the file');
      continue;
    }
    const out = { ...entry, rev: (E.rev ?? 0) + 1, savedAt };
    await writeFile(file, json(out));
    const it = index.items.find((x) => x.id === id);
    if (it) Object.assign(it, { rev: out.rev, savedAt });
    console.log(id, `rev ${out.rev}:`, parts.map((n) => `${n.replace(/^object \/ /, '')}=${libraryEdgeLook(id, n).look}`).join(', '));
  }
  await writeFile(join(DIR, 'index.json.tmp'), json(index));
  await rename(join(DIR, 'index.json.tmp'), join(DIR, 'index.json'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
