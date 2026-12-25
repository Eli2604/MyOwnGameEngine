/**
 * A pick's files fetched and put into the shape the import needs (FEAT-336): what an adapter's files() said to
 * download (its plan), through the source's `get` (the proxy). Node-testable with a stubbed get.
 *
 *   → { kind: 'glb', bytes }                  a model ready (a .glb, or a glTF packed as one)
 *     { kind: 'modelFiles', files }           an .fbx / .obj and its .mtl and maps: the editor converts it
 *                                              (three's loaders, then GLTFExporter)
 *     { kind: 'texture', maps, tile }         a material's maps (Uint8Array each: color, normal, height, arm,
 *                                              ao, rough, metal), packed by texturePack.js
 *     { kind: 'hdri', name, bytes }
 *     { kind: 'blend', bytes }                a .blend: Blender (scripts/blendToGlb.mjs) or refused
 */
import { packGlb, isGlb } from './glbPack.js';
import { readZip, extOf, baseName } from './zip.js';
import { listPackModels, packModelFiles } from './packs.js';
import { mapsInZip } from './ambientcg.js';

const bytesOf = (get, url) => get(url, { as: 'bytes', auth: false });

/** A zip's model or material. */
export async function fromZip(bytes, { type = 'models', inflate = null } = {}) {
  const zip = readZip(bytes, { inflate });
  const names = zip.entries.filter((e) => !e.dir).map((e) => e.name);
  if (type === 'textures') {
    const M = mapsInZip(names);
    if (!M.color) throw new Error('no colour map (…_Color.jpg) in the zip');
    const maps = {};
    for (const [k, n] of Object.entries(M)) maps[k] = await zip.read(n);
    return { kind: 'texture', maps };
  }
  const models = listPackModels(names);
  if (!models.length) throw new Error('no GLB, glTF, FBX or OBJ in the zip');
  const files = await packModelFiles(zip, models[0]);
  if (files.length === 1 && isGlb(files[0].data)) return { kind: 'glb', bytes: files[0].data, name: files[0].name };
  return { kind: 'modelFiles', files };
}

/** The plan's files fetched. item: the pick (its type). */
export async function fetchAsset(plan, get, item = {}, { inflate = null } = {}) {
  switch (plan.kind) {
    case 'gltf': {
      const gltf = await get(plan.main.url, { auth: false });
      const at = new Map(plan.include.map((f) => [f.path, f.url]));
      const glb = await packGlb(gltf, (uri) => {
        const url = at.get(uri) ?? at.get(uri.replace(/^\.\//, ''));
        if (!url) throw new Error(`the glTF names "${uri}", not among its files`);
        return bytesOf(get, url);
      });
      return { kind: 'glb', bytes: glb };
    }
    case 'glb': {
      const b = await bytesOf(get, plan.url);
      if (!isGlb(b)) throw new Error('the download is not a GLB');
      return { kind: 'glb', bytes: b };
    }
    case 'zip':
      return fromZip(await bytesOf(get, plan.url), { type: item.type, inflate });
    case 'maps': {
      const maps = {};
      for (const [k, f] of Object.entries(plan.maps)) {
        // (Poly Haven's arm map holds occlusion, roughness and metalness: the three alone are not needed then)
        if (plan.maps.arm && ['ao', 'rough', 'metal'].includes(k)) continue;
        maps[k] = await bytesOf(get, f.url);
      }
      return { kind: 'texture', maps, tile: plan.tile ?? null };
    }
    case 'file': {
      const b = await bytesOf(get, plan.url);
      const ext = extOf(plan.name ?? plan.url);
      if (ext === 'hdr' || ext === 'exr') return { kind: 'hdri', name: baseName(plan.name), bytes: b };
      if (ext === 'glb') return { kind: 'glb', bytes: b };
      return { kind: 'modelFiles', files: [{ name: baseName(plan.name ?? `model.${ext}`), data: b }] };
    }
    case 'blend':
      return { kind: 'blend', bytes: await bytesOf(get, plan.url) };
    default:
      throw new Error(`unknown download kind "${plan.kind}"`);
  }
}
