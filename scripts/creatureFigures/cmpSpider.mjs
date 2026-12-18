// The giant spider from its figure against its old renderer (render/giantSpider.js at SPIDER_REV): a spider spawned on
// flat ground, near, mid and far (its levels), its fangs shut and open, wrapping, dead, its legs moved; every instance's
// every world vertex, its attributes (aV, aJ, aShell), the counts.
//   node scripts/creatureFigures/cmpSpider.mjs
import * as THREE from 'three';
import { repo, oldModule, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? 'af7ba84b';
const O = await oldModule(REV, 'src/render/giantSpider.js');
const N = await repo('src/render/giantSpider.js');
const { spawnSpider } = await repo('src/sim/giantSpider.js');
const world = { size: [20, 10, 20], h: 0.1 };
const S = spawnSpider(world, { at: [10, 0, 10], lair: null, seed: 3 });
world.giantSpiders = [S];
const ro = new O.GiantSpiderRenderer(new THREE.Group()), rn = new N.GiantSpiderRenderer(new THREE.Group());
const m = new THREE.Matrix4(), v = new THREE.Vector3();
const dump = (R) => {
  const out = [];
  R.group.updateMatrixWorld(true);
  R.group.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
    const g = o.geometry, P = g.attributes.position;
    const n = o.isInstancedMesh ? o.count : 1;
    out.push(n, P.count, g.index?.count ?? -1);
    for (const a of ['aV', 'aJ', 'uv', 'normal']) if (g.attributes[a] && !g.attributes[a].isInstancedBufferAttribute) out.push(...g.attributes[a].array);
    for (let k = 0; k < n; k++) {
      if (o.isInstancedMesh) o.getMatrixAt(k, m).premultiply(o.matrixWorld);
      else m.copy(o.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        out.push(v.x, v.y, v.z);
      }
    }
  });
  return out;
};
let worst = 0, n = 0;
const eyes = [{ x: 10, y: 2, z: 14 }, { x: 10, y: 2, z: 50 }, { x: 10, y: 2, z: 120 }];
for (const [state, fang] of [['idle', 0], ['bite', 0.8], ['wrap', 0.2], ['dead', 0]])
  for (const eye of eyes)
    for (const t of [0, 1.7]) {
      S.state = state;
      S.fang = fang;
      // (its legs moved: a knee and ankle lifted, as its IK does mid-stride)
      for (const L of S.legs) if (L.knee) (L.knee[1] += 0.05 * Math.sin(t + L.j)), (L.ankle[1] += 0.03 * Math.cos(t + L.j));
      ro.update(world, t, 1 / 60, eye);
      rn.update(world, t, 1 / 60, eye);
      worst = Math.max(worst, compareDumps(dump(ro), dump(rn), `${state} ${eye.z} ${t}`, 0));
      n++;
    }
console.log('giant spider compared', n, 'poses, worst difference', worst);
