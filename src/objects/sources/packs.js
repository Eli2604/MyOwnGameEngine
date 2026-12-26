/**
 * Packs without an API (FEAT-336): a Kenney or Quaternius zip, downloaded by the user in their browser and
 * dropped on the model library. Its models (GLB, glTF, FBX, OBJ) are listed, one per name (a pack often holds
 * the same model in several formats, in folders like "Models/GLB format/": the best format kept, GLB first),
 * each with the files it needs beside it (a .gltf's .bin and maps, an .obj's .mtl and maps, an .fbx's maps).
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };
import { extOf, baseName } from './zip.js';
import { packGlb } from './glbPack.js';

const RANK = RULES.packModelExt; // glb, gltf, fbx, obj
const IMG = /\.(png|jpe?g|webp|tga|bmp)$/i;
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
const stem = (p) => baseName(p).replace(/\.[^.]+$/, '');

/** Join a relative uri to a folder (…/a/ + ../t/x.png → …/t/x.png). */
export function joinPath(dir, rel) {
  const out = [];
  for (const s of (dir + rel).split('/')) {
    if (s === '..') out.pop();
    else if (s !== '.' && s !== '') out.push(s);
  }
  return out.join('/');
}

/**
 * The models in a pack: names → [{ key, name, path, ext, extras: [paths] }], sorted by name. A model with the
 * same name in several formats: the best one (glb, gltf, fbx, obj). Folders named __MACOSX and dot-files left out.
 */
export function listPackModels(names) {
  const files = names.filter((n) => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n));
  const best = new Map();
  for (const p of files) {
    const ext = extOf(p);
    const r = RANK.indexOf(ext);
    if (r < 0) continue;
    const key = stem(p).toLowerCase();
    const was = best.get(key);
    if (!was || r < RANK.indexOf(was.ext)) best.set(key, { key, name: stem(p), path: p, ext });
  }
  const images = files.filter((n) => IMG.test(n));
  return [...best.values()]
    .map((m) => {
      const dir = dirOf(m.path);
      const parent = dirOf(dir.slice(0, -1));
      let extras = [];
      if (m.ext === 'obj') {
        const mtl = files.filter((n) => extOf(n) === 'mtl' && dirOf(n) === dir);
        const same = mtl.filter((n) => stem(n).toLowerCase() === m.key);
        extras.push(...(same.length ? same : mtl));
      }
      if (m.ext !== 'glb' && m.ext !== 'gltf') {
        // (maps beside it, in a textures folder beside it or beside its folder)
        const tex = (d) => d.length > 0 && (d.slice(0, d.slice(0, -1).lastIndexOf('/') + 1) === dir || d.slice(0, d.slice(0, -1).lastIndexOf('/') + 1) === parent) && /(^|\/)textures?\/$/i.test(d);
        extras.push(...images.filter((n) => dirOf(n) === dir || tex(dirOf(n))));
      }
      extras = [...new Set(extras)];
      return { ...m, extras };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * One listed model's files to import: a .glb as it is, a .gltf packed as one .glb (its .bin and maps from the zip),
 * an .fbx or .obj with its extras (flat names, as dropped files are). zip: readZip's. → [{ name, data }].
 */
export async function packModelFiles(zip, model) {
  if (model.ext === 'glb') return [{ name: baseName(model.path), data: await zip.read(model.path) }];
  if (model.ext === 'gltf') {
    const gltf = JSON.parse(new TextDecoder().decode(await zip.read(model.path)));
    const dir = dirOf(model.path);
    const glb = await packGlb(gltf, (uri) => zip.read(joinPath(dir, uri)));
    return [{ name: `${model.name}.glb`, data: glb }];
  }
  const out = [{ name: baseName(model.path), data: await zip.read(model.path) }];
  for (const p of model.extras) out.push({ name: baseName(p), data: await zip.read(p) });
  return out;
}

/** The pack's name from the zip's file name (kenney_furniture-kit.zip → "furniture-kit"). */
export const packName = (file) => String(file ?? 'pack').replace(/\.zip$/i, '').replace(/^(kenney|quaternius)[_ -]*/i, '') || 'pack';
