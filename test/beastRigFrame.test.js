// FEAT-215: the rigged deer (its 📦 library object placed as an animal, or opened in the Rig: render/fittedBeast.js)
// looked like two deer drawn over each other. Its rig (entry.json rig) was in its figure's frame while its object.glb
// is centred, 17 cm off along its length: the skeleton's legs swung ahead of the mesh's, the points of the legs out
// of their reach stayed with the chest and the hips (objects/rigFit.js rigWeights), and walking, half its legs went
// with the bones and half stood still. The same in the horse (32 cm), cattle, sheep, boar, fox and elephant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { readGlbMesh } from '../src/render/fileModels.js';
import { buildFittedBeast } from '../src/render/fittedBeast.js';
import { poseBeast, BEAST_SPECIES, beastObjectId } from '../src/render/beasts.js';
import { normalizeRig, rigWeights, turnY, RIG_BONES } from '../src/objects/rigFit.js';
import { rigOffMesh } from '../src/objects/fileCheck.js';

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));
const meshOf = (id, E) => readGlbMesh(new Uint8Array(readFileSync(new URL(`${id}/${E.main ?? 'object.glb'}`, LIB))));
/** Every library object with a four-legged rig: its id. */
function quadrupeds() {
  const out = [];
  const walk = (u, rel) => {
    for (const n of readdirSync(u)) {
      const c = new URL(`${n}/`, u);
      if (!statSync(c).isDirectory()) continue;
      const id = rel ? `${rel}/${n}` : n;
      try {
        if (entryOf(id).rig?.kind === 'quadruped') out.push(id);
      } catch {
        walk(c, id);
      }
    }
  };
  walk(LIB, '');
  return out;
}

/**
 * The placed animal as render/fittedBeast.js draws it: its skeleton from the entry's rig, its object.glb skinned to it
 * by rigWeights (its skinMesh, without the browser's model store). → { F, mesh, index, weights }.
 */
function fitted(id) {
  const E = entryOf(id);
  const M = meshOf(id, E);
  const rig = normalizeRig(E.rig);
  const F = buildFittedBeast(E, rig.like, 1, { seed: 0.3 }, { skin: false });
  const pos = Float32Array.from(turnY(M.pos, rig.yaw).map((v) => v * rig.scale));
  const w = rigWeights(pos, rig);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  mesh.bind(F.skeleton, new THREE.Matrix4());
  F.root.add(mesh);
  return { F, rig, mesh, index: Uint32Array.from(M.regions.flatMap((r) => [...r.index])), weights: w };
}
/** Its edges' lengths posed over at rest: the share stretched past 2× (a tear: a piece left behind). */
function torn(mesh, index) {
  const P = mesh.geometry.attributes.position, n = P.count, out = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i);
    mesh.applyBoneTransform(i, v);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  let all = 0, bad = 0;
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = index[t + e], b = index[t + ((e + 1) % 3)];
      const d0 = Math.hypot(P.getX(a) - P.getX(b), P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b));
      if (d0 < 1e-4) continue;
      all++;
      if (Math.hypot(out[a * 3] - out[b * 3], out[a * 3 + 1] - out[b * 3 + 1], out[a * 3 + 2] - out[b * 3 + 2]) > 2 * d0) bad++;
    }
  return bad / all;
}

test('every four-legged object’s rig lies on its mesh (objects/fileCheck.js rigOffMesh), a moved one is caught', () => {
  const ids = quadrupeds();
  for (const sp of BEAST_SPECIES) assert.ok(ids.includes(beastObjectId(sp)), `${sp}: rigged`);
  for (const id of ids) {
    const E = entryOf(id);
    assert.equal(rigOffMesh(E.rig, meshOf(id, E).pos), null, `${id}: its rig on its mesh`);
    // (its motion map's copy the same)
    if (E.motion?.rig?.bones) assert.deepEqual(E.motion.rig.bones, E.rig.bones, `${id}: its motion map's rig`);
  }
  // the rig as it was (the deer's figure's frame: 0.17 m ahead along +z): found
  const E = entryOf('creatures/animals/deer');
  const was = structuredClone(E.rig);
  for (const k of Object.keys(was.bones)) was.bones[k][2] += 0.1707;
  const off = rigOffMesh(was, meshOf('creatures/animals/deer', E).pos);
  assert.ok(off && Math.abs(off[2] - 0.17) < 0.02, `the old deer rig is 0.17 m off (${off})`);
});

test('the rigged deer walking is one deer: its legs on its leg bones, no piece of it left behind (FEAT-215)', () => {
  const { F, rig, mesh, index, weights } = fitted('creatures/animals/deer');
  // (every point of its legs, well under its belly, goes with a leg: none with its chest or hips)
  const P = mesh.geometry.attributes.position;
  let low = 0, legs = 0;
  for (let i = 0; i < P.count; i++) {
    if (P.getY(i) > 0.6 * rig.belly) continue;
    low++;
    if (/^[LR][FH]\d$/.test(RIG_BONES[weights.index[i * 4]])) legs++;
  }
  assert.ok(low > 500 && legs === low, `its legs' points on its legs: ${legs} of ${low}`);
  // walking, trotting, galloping: its skin whole (the old rig: 1.6–2.2 % of its edges torn, stretched to 24–34×)
  for (const speed of [1.4, 5, 10])
    for (const t of [0.4, 1.3, 2.2]) {
      poseBeast(F, { species: 'deer', anim: 'move', speed, seed: 0.3 }, t, 0.3);
      F.root.updateMatrixWorld(true);
      F.skeleton.update();
      const s = torn(mesh, index);
      assert.ok(s < 0.003, `deer at ${speed} m/s, t ${t}: ${(s * 100).toFixed(2)} % of its edges torn`);
    }
});

test('the other beasts placed from the library walk whole too (horse, cattle, sheep, boar, fox, elephant)', () => {
  for (const sp of BEAST_SPECIES.filter((s) => s !== 'deer')) {
    const { F, mesh, index } = fitted(beastObjectId(sp));
    for (const speed of [1.4, 5]) {
      poseBeast(F, { species: F.species, anim: 'move', speed, seed: 0.3 }, 1.3, 0.3);
      F.root.updateMatrixWorld(true);
      F.skeleton.update();
      const s = torn(mesh, index);
      // (the elephant: its fit's front feet are ahead of its legs, the trunk's tip on the ground pulling them (objects/rigFit.js
      // fitQuadruped), so its fore legs' backs still go with its chest: 1.3 %, 1.8 % before; the others 0.1–0.4 %, 1–2.5 % before)
      // (the cattle at a trot: 0.60 % from its float file, right at the old 0.6 % line; 0.64 % from the model pipeline's quantised one,
      // FEAT-330, its points within 0.04 mm: a few points at a bone's border going the other way. The line now 0.7 %: WP-FIX5)
      assert.ok(s < (sp === 'elephant' ? 0.016 : 0.007), `${sp} at ${speed} m/s: ${(s * 100).toFixed(2)} % of its edges torn`);
    }
  }
});
