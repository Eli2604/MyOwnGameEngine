// The phoenix's figure (its body, crest, wings, tail, legs; the heap of ash) from the old PhoenixRenderer.build
// (render/phoenix.js before fe62ce64), its feathers' seeds from a seeded generator (mulberry32) in place of
// Math.random: the file the same each time it is made.
//   node scripts/creatureFigures/makePhoenix.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { oldModule, mulberry32 } from './lib.mjs';
import { makeWriter, capture, write } from './capture.mjs';
export const PHOENIX_SEED = 20261217;
const REV = process.env.REV ?? 'fe62ce64^';
const { PhoenixRenderer } = await oldModule(REV, 'src/render/phoenix.js');
const rnd = Math.random;
Math.random = mulberry32(PHOENIX_SEED);
const R = new PhoenixRenderer(new THREE.Group(), null);
const b = R.build();
Math.random = rnd;
const kind = new Map([[R.featherMat, 'feather'], [R.bodyMat, 'body'], [R.goldMat, 'gold'], [R.eyeMat, 'eye'], [R.ashMat, 'ash']]);
const desc = (m) => {
  const k = kind.get(m);
  if (!k) throw new Error('a material not the phoenix’s');
  return { kind: k };
};
const Wr = makeWriter();
const F = { root: b.g, body: b.body, head: b.head, beak: b.beak, lower: b.lower, tail: b.tail, legs: b.legs, wings: b.wings, tips: b.tips };
capture(Wr, 'phoenix', F, F, desc, { fixed: true });
// (the heap of ash it falls to: its own variant, drawn apart from the bird)
const ashRoot = new THREE.Group();
const ash = b.ash.clone();
ash.visible = true;
ashRoot.add(ash);
capture(Wr, 'ash', { root: ashRoot, ash }, { root: ashRoot, ash }, desc, { fixed: true });
const out = write(Wr, 'phoenix', 'phoenix', { unit: 'metres (one size: the world scales it by its size)' });
const dest = process.argv[2];
if (!dest) throw new Error('usage: makePhoenix.mjs <out.glb>');
writeFileSync(dest, out);
console.log('phoenix geometries', Object.keys(Wr.geos).length, 'bytes', out.length, 'nodes', Wr.variants.phoenix.nodes.length, 'feathers', Wr.variants.phoenix.nodes.filter((n) => n.seed != null).length);
