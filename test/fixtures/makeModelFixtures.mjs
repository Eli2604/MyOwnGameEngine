/**
 * Writes the tiny model files the model import tests read (test/modelImport.test.js):
 *
 *   chair.glb   a stool, y up, in metres: a wooden seat (mesh "Seat", material "Oak") on a
 *               metal leg (mesh "Leg", material "Steel"); 0.5 × 0.5 m, 0.5 m high
 *   post.obj    a post lying as authored in a z-up program: 0.2 × 0.2 m, 1 m along z, its
 *   post.mtl    groups "Post" (material "pine") and "Cap" (material "rubber_black")
 *
 * Run: node test/fixtures/makeModelFixtures.mjs (they are kept in the repository; a few KB).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));

// a box's 8 corners and 12 triangles (outward)
function box([x0, y0, z0], [x1, y1, z1]) {
  const P = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  return { P, I };
}

// --- chair.glb
{
  const parts = [
    { name: 'Seat', mat: 0, ...box([-0.25, 0.42, -0.25], [0.25, 0.5, 0.25]) },
    { name: 'Leg', mat: 1, ...box([-0.04, 0, -0.04], [0.04, 0.42, 0.04]) },
  ];
  const bin = [];
  const json = { asset: { version: '2.0', generator: 'fire-simulation fixtures' }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], materials: [
    { name: 'Oak', pbrMetallicRoughness: { baseColorFactor: [0.55, 0.36, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } },
    { name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.62, 0.65, 1], metallicFactor: 1, roughnessFactor: 0.4 } },
  ] };
  let off = 0;
  for (const p of parts) {
    const pos = new Float32Array(p.P.flat());
    const idx = new Uint16Array(p.I);
    const pb = Buffer.from(pos.buffer);
    const ib = Buffer.from(idx.buffer);
    const ibPad = Buffer.concat([ib, Buffer.alloc((4 - (ib.length % 4)) % 4)]);
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: pb.length, target: 34962 });
    off += pb.length;
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: ib.length, target: 34963 });
    off += ibPad.length;
    bin.push(pb, ibPad);
    const xs = p.P.map((q) => q[0]), ys = p.P.map((q) => q[1]), zs = p.P.map((q) => q[2]);
    json.accessors.push({ bufferView: json.bufferViews.length - 2, componentType: 5126, count: p.P.length, type: 'VEC3', min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5123, count: p.I.length, type: 'SCALAR' });
    json.meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: json.accessors.length - 2 }, indices: json.accessors.length - 1, material: p.mat }] });
    json.nodes.push({ name: p.name, mesh: json.meshes.length - 1 });
  }
  const B = Buffer.concat(bin);
  json.buffers.push({ byteLength: B.length });
  let J = Buffer.from(JSON.stringify(json));
  J = Buffer.concat([J, Buffer.alloc((4 - (J.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12);
  const total = 12 + 8 + J.length + 8 + B.length;
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(total, 8);
  const ch = (len, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  writeFileSync(here('./chair.glb'), Buffer.concat([head, ch(J.length, 0x4e4f534a), J, ch(B.length, 0x004e4942), B]));
}

// --- post.obj, post.mtl (z up)
{
  const post = box([-0.1, -0.1, 0], [0.1, 0.1, 0.9]);
  const cap = box([-0.12, -0.12, 0.9], [0.12, 0.12, 1.0]);
  const lines = ['# a post, z up (fire-simulation fixtures)', 'mtllib post.mtl', 'o Post'];
  let base = 1;
  const emit = (b, mtl, g) => {
    lines.push(`g ${g}`, `usemtl ${mtl}`);
    for (const q of b.P) lines.push(`v ${q.join(' ')}`);
    for (let k = 0; k < b.I.length; k += 3) lines.push(`f ${b.I[k] + base} ${b.I[k + 1] + base} ${b.I[k + 2] + base}`);
    base += b.P.length;
  };
  emit(post, 'pine', 'Post');
  emit(cap, 'rubber_black', 'Cap');
  writeFileSync(here('./post.obj'), lines.join('\n') + '\n');
  writeFileSync(here('./post.mtl'), ['newmtl pine', 'Kd 0.8 0.65 0.4', '', 'newmtl rubber_black', 'Kd 0.05 0.05 0.05', ''].join('\n'));
}
