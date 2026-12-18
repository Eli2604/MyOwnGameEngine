// A made figure put beside its 📦 library object: copied to public/library/objects/<id>/figure.glb, listed in its
// entry.json (and its size) and in the library's index.json; optionally its notes and its parts' sim materials.
//   node scripts/creatureFigures/installFigure.mjs <libraryId> <figure.glb> [notes]
// As a module: installFigure(id, glb, { notes, mats: (partName) => material | null }).
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

const LIB = join(ROOT, 'public/library/objects');

export function installFigure(id, glb, { notes, mats, name = 'figure.glb' } = {}) {
  const dir = join(LIB, id);
  copyFileSync(glb, join(dir, name));
  const f = join(dir, 'entry.json');
  const e = JSON.parse(readFileSync(f, 'utf8'));
  if (!e.files.some((q) => q.name === name)) e.files.splice(1, 0, { name, type: 'model/gltf-binary', size: 0 });
  e.files.find((q) => q.name === name).size = statSync(join(dir, name)).size;
  if (mats)
    for (const p of [...(e.parts ?? []), ...(e.pieces ?? [])]) {
      const m = mats(String(p.name).replace(/^object \/ /, ''));
      if (m) p.material = m;
    }
  if (notes) e.notes = notes;
  writeFileSync(f, JSON.stringify(e, null, 1) + '\n');
  const ixf = join(LIB, 'index.json');
  const ix = JSON.parse(readFileSync(ixf, 'utf8'));
  const it = ix.items.find((x) => x.id === id);
  if (!it) throw new Error(`${id}: not in the library's index`);
  it.files = e.files.map((q) => q.name);
  writeFileSync(ixf, JSON.stringify(ix, null, 1) + '\n');
  return e;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, glb, notes] = process.argv.slice(2);
  if (!id || !glb) throw new Error('usage: installFigure.mjs <libraryId> <figure.glb> [notes]');
  const e = installFigure(id, glb, { notes });
  console.log(id, e.files.map((q) => `${q.name} ${q.size}`).join(', '));
}
