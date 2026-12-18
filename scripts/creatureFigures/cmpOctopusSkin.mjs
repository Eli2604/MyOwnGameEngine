// FEAT-208 (PLAN3 HM): the sea's octopus skinned on its bones (its mantle, head, eyes, each arm's segments) against its
// parts drawn as meshes and an InstancedMesh a segment (render/seaLife.js at REV, the commit before). The reef's sea
// life stepped by the sim (scripts/creatureFigures/seaGolden.mjs seaPoses: resting, crawling, jetting), each frame both
// renderers draw it and every world vertex of each octopus is compared part by part (the skinned one's as the GPU
// places it), with its normals' angles. Prints the update's time a frame old and new (µs) and the draws an octopus.
//   REV=<commit> node scripts/creatureFigures/cmpOctopusSkin.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
import { seaPoses } from './seaGolden.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/seaLife.js');
const N = await repo('src/render/seaLife.js');
const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), W = new THREE.Matrix4(), N3 = new THREE.Matrix3();
const put = (list, m, g, j) => {
  list.p.push(...v.fromBufferAttribute(g.attributes.position, j).applyMatrix4(m).toArray());
  list.n.push(...n.fromBufferAttribute(g.attributes.normal, j).applyMatrix3(N3.getNormalMatrix(m)).normalize().toArray());
};
/** The old octopus's parts' world vertices: [part → { p, n }] in OCTO_BONES' order (mantle, head, eye0, eye1, then segment j of arm i at 4 + 8j + i). */
function oldParts(F) {
  const parts = Array.from({ length: 52 }, () => ({ p: [], n: [] }));
  const meshes = F.root.children.filter((c) => c.isMesh && !c.isInstancedMesh);
  // (the mantle, the head, the two eyes as they were added)
  meshes.forEach((m, k) => {
    for (let j = 0; j < m.geometry.attributes.position.count; j++) put(parts[k], m.matrixWorld, m.geometry, j);
  });
  F.segMeshes.forEach((m, j) => {
    for (let i = 0; i < 8; i++) {
      m.getMatrixAt(i, M);
      W.multiplyMatrices(m.matrixWorld, M);
      for (let q = 0; q < m.geometry.attributes.position.count; q++) put(parts[4 + 8 * j + i], W, m.geometry, q);
    }
  });
  return parts;
}
function newParts(F) {
  const parts = Array.from({ length: 52 }, () => ({ p: [], n: [] }));
  for (const m of F.meshes) {
    m.skeleton.update();
    const g = m.geometry, SI = g.attributes.skinIndex;
    for (let j = 0; j < g.attributes.position.count; j++) {
      const b = SI.getX(j);
      m.getVertexPosition(j, v);
      parts[b].p.push(...v.applyMatrix4(m.matrixWorld).toArray());
      W.multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]);
      parts[b].n.push(...n.fromBufferAttribute(g.attributes.normal, j).transformDirection(W).toArray());
    }
  }
  return parts;
}
const time = { old: 0, new: 0 };
const run = async (R, parts, key) => {
  const frames = [];
  const C = class extends R {
    update(...a) {
      const t0 = performance.now();
      super.update(...a);
      time[key] += performance.now() - t0;
    }
  };
  await seaPoses(C, 40, (r) => frames.push([...r.octopi.values()].map((F) => (F.root.updateMatrixWorld(true), { vis: F.root.visible, parts: parts(F), calls: F.root.children.filter((c) => c.isMesh).length }))));
  return frames;
};
const A = await run(O.SeaLifeRenderer, oldParts, 'old');
const B = await run(N.SeaLifeRenderer, newParts, 'new');
let worst = 0, nWorst = 0, nSum = 0, cnt = 0, verts = 0;
A.forEach((fa, f) =>
  fa.forEach((oa, k) => {
    const ob = B[f][k];
    if (!oa.vis) return;
    oa.parts.forEach((P, q) => {
      const Q = ob.parts[q];
      if (P.p.length !== Q.p.length) throw new Error(`frame ${f} octopus ${k} part ${q}: ${P.p.length / 3} vertices old, ${Q.p.length / 3} new`);
      for (let i = 0; i < P.p.length; i += 3) {
        worst = Math.max(worst, Math.hypot(P.p[i] - Q.p[i], P.p[i + 1] - Q.p[i + 1], P.p[i + 2] - Q.p[i + 2]));
        const a = Math.acos(Math.min(1, P.n[i] * Q.n[i] + P.n[i + 1] * Q.n[i + 1] + P.n[i + 2] * Q.n[i + 2])) * 57.2958;
        nWorst = Math.max(nWorst, a);
        nSum += a;
        cnt++;
      }
      verts += P.p.length / 3;
    });
  }),
);
console.log(`octopi ${A[0].length}, ${A.length} frames, ${verts} vertices compared: every one within ${(worst * 1e6).toFixed(2)} µm; normals ${(nSum / cnt).toFixed(4)}° mean, ${nWorst.toFixed(3)}° at most`);
console.log(`draws an octopus: old ${A[0][0].calls - 0} meshes (6 of them instanced), new ${B[0][0].calls}`);
console.log(`the renderer's update a frame (the whole reef): old ${((time.old / A.length) * 1000).toFixed(0)} µs, new ${((time.new / B.length) * 1000).toFixed(0)} µs`);
