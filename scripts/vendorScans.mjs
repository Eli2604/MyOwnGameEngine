#!/usr/bin/env node
/**
 * The CC0 Poly Haven scans the world draws (library/models/scannedProp.json, statue.js, candelabra.js) copied into the
 * repo (FEAT-177, decisions D2/D5: everything in the repo, CC0 only): each the 1k glTF the game loads
 * (render/assets.js), its .bin and its 1k textures packed as one .glb in the project's 📦 Objects library,
 * public/library/objects/<id>/<file>.glb, as is (no re-encoding). The brass candleholders' scan (three
 * candlesticks, 9.5 MB) is written as its three nodes, a .glb each (each under 5 MB); the game puts the three
 * together again in the scan's frame. objects/scanObjects.js lists them (their ids, credits, weights) and
 * scripts/codeObjects.mjs writes their entries from these files; render/assets.js loads them before Poly Haven.
 *
 *   node scripts/vendorScans.mjs              fetch from Poly Haven (api.polyhaven.com) and write the .glb files
 *   node scripts/vendorScans.mjs --from <dir> the glTFs already downloaded (<dir>/<polyhaven id>/<id>.gltf, its files)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCANS, scanFileUrl } from '../src/objects/scanObjects.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const FROM = arg('--from');

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

/** A Poly Haven model's 1k glTF: { json, file(rel) → Buffer }. */
async function source(id) {
  if (FROM) {
    const dir = join(FROM, id);
    return { json: JSON.parse(await readFile(join(dir, `${id}.gltf`), 'utf8')), file: (rel) => readFile(join(dir, rel)) };
  }
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const g = files.gltf['1k'].gltf;
  const json = JSON.parse((await get(g.url)).toString('utf8'));
  return { json, file: (rel) => get(g.include[rel].url) };
}

/**
 * The nodes of a glTF (indices; null: its scene's) packed as a .glb: their meshes, accessors, materials,
 * textures and images (embedded as buffer views, as they are) and nothing else. → Buffer.
 */
export async function packGlb(G, file, nodes = null) {
  const keep = nodes ?? G.scenes[G.scene ?? 0].nodes;
  const out = { asset: { ...G.asset, extras: { packedBy: 'fire-simulation scripts/vendorScans.mjs' } }, scene: 0, scenes: [{ name: G.scenes[G.scene ?? 0].name, nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], materials: [], textures: [], images: [], samplers: [], buffers: [] };
  if (G.extensionsUsed) out.extensionsUsed = [...G.extensionsUsed];
  if (G.extensionsRequired) out.extensionsRequired = [...G.extensionsRequired];
  const bins = new Map();
  const bin = async (i) => {
    if (!bins.has(i)) bins.set(i, await file(G.buffers[i].uri));
    return bins.get(i);
  };
  const chunks = [];
  let length = 0;
  const addBytes = (buf) => {
    const pad = (4 - (length % 4)) % 4;
    if (pad) (chunks.push(Buffer.alloc(pad)), (length += pad));
    const offset = length;
    chunks.push(buf);
    length += buf.length;
    return offset;
  };
  const maps = { accessors: new Map(), bufferViews: new Map(), materials: new Map(), textures: new Map(), images: new Map(), samplers: new Map(), meshes: new Map() };
  const once = async (kind, i, make) => {
    if (!maps[kind].has(i)) {
      maps[kind].set(i, null);
      const v = await make(i);
      maps[kind].set(i, out[kind].push(v) - 1);
    }
    return maps[kind].get(i);
  };
  const bufferView = (i) =>
    once('bufferViews', i, async () => {
      const V = G.bufferViews[i];
      const b = await bin(V.buffer);
      const offset = addBytes(b.subarray(V.byteOffset ?? 0, (V.byteOffset ?? 0) + V.byteLength));
      return { ...V, buffer: 0, byteOffset: offset };
    });
  const accessor = (i) => once('accessors', i, async () => ({ ...G.accessors[i], ...(G.accessors[i].bufferView != null ? { bufferView: await bufferView(G.accessors[i].bufferView) } : {}) }));
  const image = (i) =>
    once('images', i, async () => {
      const I = G.images[i];
      if (I.bufferView != null) return { ...I, bufferView: await bufferView(I.bufferView) };
      const data = await file(decodeURI(I.uri));
      const mimeType = I.mimeType ?? (/\.png$/i.test(I.uri) ? 'image/png' : 'image/jpeg');
      const { uri, ...rest } = I;
      return { ...rest, name: I.name ?? uri.split('/').pop(), mimeType, bufferView: out.bufferViews.push({ buffer: 0, byteOffset: addBytes(data), byteLength: data.length }) - 1 };
    });
  const texture = (i) =>
    once('textures', i, async () => {
      const T = G.textures[i];
      return { ...T, ...(T.source != null ? { source: await image(T.source) } : {}), ...(T.sampler != null ? { sampler: await once('samplers', T.sampler, (s) => ({ ...G.samplers[s] })) } : {}) };
    });
  // (a material's every textureInfo: { index, … } anywhere in it, its extensions' too)
  const remapTextures = async (v) => {
    if (Array.isArray(v)) return Promise.all(v.map(remapTextures));
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = /Texture$/.test(k) && x && typeof x.index === 'number' ? { ...(await remapTextures(x)), index: await texture(x.index) } : await remapTextures(x);
      return o;
    }
    return v;
  };
  const material = (i) => once('materials', i, async () => remapTextures(G.materials[i]));
  const mesh = (i) =>
    once('meshes', i, async () => {
      const M = G.meshes[i];
      const primitives = [];
      for (const p of M.primitives) {
        const attributes = {};
        for (const [k, a] of Object.entries(p.attributes)) attributes[k] = await accessor(a);
        primitives.push({ ...p, attributes, ...(p.indices != null ? { indices: await accessor(p.indices) } : {}), ...(p.material != null ? { material: await material(p.material) } : {}) });
      }
      return { ...M, primitives };
    });
  const node = async (i) => {
    const N = G.nodes[i];
    const n = { ...N };
    if (N.mesh != null) n.mesh = await mesh(N.mesh);
    if (N.children) n.children = await Promise.all(N.children.map(node));
    return out.nodes.push(n) - 1;
  };
  for (const i of keep) out.scenes[0].nodes.push(await node(i));
  const body = Buffer.concat(chunks);
  out.buffers.push({ byteLength: body.length });
  for (const k of ['textures', 'images', 'samplers', 'materials']) if (!out[k].length) delete out[k];
  // (the glb: header, JSON chunk (spaces to 4), BIN chunk (zeros to 4))
  let json = Buffer.from(JSON.stringify(out), 'utf8');
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const binPad = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + json.length + 8 + binPad.length, 8);
  const ch = (len, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  return Buffer.concat([head, ch(json.length, 0x4e4f534a), json, ch(binPad.length, 0x004e4942), binPad]);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/').replace(/^\//, '')}` || process.argv[1]?.endsWith('vendorScans.mjs')) {
  const sources = new Map();
  for (const S of SCANS) {
    if (!sources.has(S.polyhaven)) sources.set(S.polyhaven, await source(S.polyhaven));
    const G = sources.get(S.polyhaven).json;
    const nodes = S.node ? [G.nodes.findIndex((n) => n.name === S.node)] : null;
    if (nodes && nodes[0] < 0) throw new Error(`${S.polyhaven}: no node ${S.node}`);
    const glb = await packGlb(G, sources.get(S.polyhaven).file, nodes);
    const p = join(ROOT, 'public', scanFileUrl(S));
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, glb);
    console.log(`${scanFileUrl(S)}: ${(glb.length / 1e6).toFixed(2)} MB`);
  }
}
