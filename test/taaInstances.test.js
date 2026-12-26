import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { InstanceMotion, ownGeometry, VEL_INST, VEL_INST_DEFINE, velocityFrame, velocityFrameNo, VEL_CHUNKS, velocityVertex } from '../src/render/velocity.js';
import { CrowdFigures, figureLook } from '../src/render/crowdFigures.js';
import { CityLifeRenderer } from '../src/render/cityLife.js';
import { EYE } from '../src/render/culling.js';
import { mat } from '../src/render/materials.js';

/**
 * Instances packed anew each frame (WP-TAA4, docs/engine/rendering/temporal-aa.md): the city's traffic, the road
 * traffic, the transit's buses and cars, the crowds. Each one's last pose kept by its owner's id (InstanceMotion), so a
 * slot that now holds another vehicle or person carries that one's step; a new one none.
 */

const near = (a, b, e = 1e-5) => a.every((v, i) => Math.abs(v - b[i]) < e);

/** The shader's previous point (velocity.js project chunk, VEL_INST_PREV): p in the mesh's space through instance matrix I. */
function shaderPrev(I, step, p) {
  const o = new THREE.Vector3().setFromMatrixPosition(I);
  const d = p.clone().sub(o);
  const c = Math.cos(step[3]), s = Math.sin(step[3]);
  return new THREE.Vector3(o.x + c * d.x + s * d.z + step[0], o.y + d.y + step[1], o.z + c * d.z - s * d.x + step[2]);
}

test('InstanceMotion: a re-packed instance keeps its own last pose; a new one, a skipped frame, a jump: none', () => {
  const IM = new InstanceMotion(8);
  const A = { name: 'a' }, B = { name: 'b' };
  IM.begin(10);
  IM.put(0, A, 0, 0, 0, 0);
  IM.put(1, B, 10, 0, 0, 1);
  IM.end(2);
  assert.deepEqual(IM.at(0), [0, 0, 0, 0], 'the first frame: no motion');
  // the next frame, packed the other way round, a new one after them
  IM.begin(11);
  IM.put(0, B, 11, 0, 0.5, 1.1);
  IM.put(1, A, 0.2, 0, -0.1, -0.05);
  IM.put(2, 'new', 4, 0, 4, 0);
  IM.put(3, null, 4, 0, 4, 0);
  IM.end(4);
  assert.ok(near(IM.at(0), [-1, 0, -0.5, -0.1]), `slot 0 is B now: B's own step and turn (${IM.at(0)})`);
  assert.ok(near(IM.at(1), [-0.2, 0, 0.1, 0.05]), `slot 1 is A now: A's own (${IM.at(1)})`);
  assert.deepEqual(IM.at(2), [0, 0, 0, 0], 'a new instance writes no motion');
  assert.deepEqual(IM.at(3), [0, 0, 0, 0], 'one with no id: none');
  // a second packing in the same frame: the last frame's poses kept
  IM.begin(11);
  IM.put(0, A, 0.2, 0, -0.1, -0.05);
  assert.ok(near(IM.at(0), [-0.2, 0, 0.1, 0.05]), 'packed again in the same frame: still against the last frame');
  IM.end(1);
  // a jump past the rules' step, a turn past theirs: laid out anew
  IM.begin(12);
  IM.put(0, A, 0.2 + VEL_INST.maxStep + 1, 0, -0.1, -0.05);
  assert.deepEqual(IM.at(0), [0, 0, 0, 0], 'moved past maxStep: none');
  IM.end(1);
  IM.begin(13);
  IM.put(0, A, 0.2 + VEL_INST.maxStep + 1, 0, -0.1, -0.05 + VEL_INST.maxTurn + 0.1);
  assert.deepEqual(IM.at(0), [0, 0, 0, 0], 'turned past maxTurn: none');
  IM.end(1);
  // the turn the short way round (yaw across ±π), and an unknown yaw: no turn
  IM.begin(14);
  IM.put(0, B, 0, 0, 0, Math.PI - 0.05);
  IM.end(1);
  IM.begin(15);
  IM.put(0, B, 0, 0, 0, -Math.PI + 0.05);
  assert.ok(Math.abs(IM.at(0)[3] + 0.1) < 1e-6, `across ±π: −0.1 rad (${IM.at(0)[3]})`);
  IM.put(1, A, 0, 0, 0, NaN);
  IM.end(2);
  // a frame skipped: nothing of two frames ago
  IM.begin(17);
  IM.put(0, B, 0.1, 0, 0, -Math.PI + 0.05);
  assert.deepEqual(IM.at(0), [0, 0, 0, 0], 'the owner skipped a frame: none');
  IM.end(1);
  // the attribute: one vec4 per instance, uploaded by the count
  assert.equal(IM.attr.itemSize, 4);
  assert.equal(IM.attr.isInstancedBufferAttribute, true);
  const g = IM.attach(new THREE.BufferGeometry());
  assert.equal(g.attributes.velInstPrev, IM.attr);
});

test('the shader\'s previous point from the step: the instance\'s last matrix to the vertex (turn about y, then the step)', () => {
  const IM = new InstanceMotion(1);
  const q = new THREE.Quaternion(), s = new THREE.Vector3(1.2, 0.9, 1.1);
  const pose = (x, z, yaw) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0.3, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), s);
  const prev = pose(3, -2, 0.4), cur = pose(3.6, -1.7, 0.55);
  IM.begin(1);
  IM.put(0, 'car', 3, 0.3, -2, 0.4);
  IM.begin(2);
  IM.put(0, 'car', 3.6, 0.3, -1.7, 0.55);
  const v = new THREE.Vector3(2.1, 0.8, -0.7);
  const got = shaderPrev(cur, IM.at(0), v.clone().applyMatrix4(cur));
  const want = v.clone().applyMatrix4(prev);
  assert.ok(got.distanceTo(want) < 1e-5, `the vertex where it was (${got.toArray()} vs ${want.toArray()})`);
  // and the GLSL says the same: the turn and the step after the instance matrix, under the define only
  const c = VEL_CHUNKS.project_vertex_before;
  assert.ok(/#ifdef VEL_INST_PREV[\s\S]*velIC \* velID\.x \+ velIS \* velID\.z, velID\.y, velIC \* velID\.z - velIS \* velID\.x \) \+ velInstPrev\.xyz/.test(c));
  assert.ok(c.indexOf('instanceMatrix * velP') < c.indexOf('VEL_INST_PREV') && c.indexOf('VEL_INST_PREV') < c.indexOf('velObjPrev * velP'));
  const { src } = velocityVertex('#define USE_INSTANCING\nuniform mat4 modelMatrix;\nvoid main() {}');
  assert.ok(/#if defined\( USE_INSTANCING \) && defined\( VEL_INST_PREV \)\nin vec4 velInstPrev;\n#endif/.test(src), 'declared under the define only');
});

test('ownGeometry: the family\'s buffers shared, the owner\'s attribute its own', () => {
  const G = new THREE.BoxGeometry(1, 2, 3);
  const a = ownGeometry(G), b = ownGeometry(G);
  assert.equal(a.attributes.position, G.attributes.position);
  assert.equal(a.index, G.index);
  new InstanceMotion(4).attach(a);
  assert.ok(a.attributes.velInstPrev && !b.attributes.velInstPrev && !G.attributes.velInstPrev, 'set on one owner\'s only');
  assert.ok(ownGeometry(a).attributes.velInstPrev === undefined, 'not carried over');
});

test('the crowds: each figure\'s last pose by who he is, through the eye\'s sort; a new one none; the gait at the last clock', () => {
  const C = new CrowdFigures(16);
  assert.ok(C.mesh.material.defines[VEL_INST_DEFINE] === '', 'its material asks for the last poses');
  assert.equal(C.mesh.geometry.attributes.velInstPrev, C.motion.attr);
  const look = figureLook({ outfit: { id: 'civilian', cloth: [0.5, 0.5, 0.5] } });
  const ppl = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, x: i * 3, z: 0, yaw: 0.1 * i }));
  const frame = () => {
    velocityFrame();
    C.begin();
    for (const p of ppl) C.add(p.x, 0, p.z, p.yaw, look, { id: p, speed: 1.3 });
  };
  EYE.ok = false;
  frame();
  C.end(1);
  // the next frame: each one walked, the list the other way round, one new; the eye's sort on (only some in view)
  for (const p of ppl) (p.x += 0.05), (p.z += 0.02), (p.yaw += 0.01);
  ppl.reverse();
  ppl.push({ id: 'late', x: 1, z: 1, yaw: 0 });
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  cam.position.set(2, 1.5, 8);
  cam.lookAt(2, 1, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  EYE.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  EYE.frustum.setFromProjectionMatrix(EYE.pv);
  EYE.ok = true;
  frame();
  C.end(1.016);
  EYE.ok = false;
  assert.ok(C.nEye < C.n, `sorted: ${C.nEye} of ${C.n} in view`);
  const M = C.mesh.instanceMatrix.array;
  let checked = 0;
  for (let k = 0; k < C.n; k++) {
    const x = M[k * 16 + 12];
    const st = C.motion.at(k);
    if (Math.abs(x - 1) < 1e-6 && Math.abs(M[k * 16 + 14] - 1) < 1e-6) {
      assert.deepEqual(st, [0, 0, 0, 0], 'the new one: no motion');
      continue;
    }
    assert.ok(near(st, [-0.05, 0, -0.02, -0.01], 1e-5), `slot ${k} (x ${x.toFixed(2)}): his own step, not the slot's (${st})`);
    checked++;
  }
  assert.equal(checked, 6);
  // the gait: the swing run again at the last frame's clock
  const v = { vertexShader: THREE.ShaderLib.standard.vertexShader, uniforms: {} };
  C.patch(v, true);
  assert.equal(v.uniforms.uTimePrev, C.uTimePrev);
  assert.ok(/#ifdef VEL_ON\n\{\n  vec3 cNow = transformed;\n  vec2 cSw = crowdSwing\(uTimePrev\);\n  float cKn = crowdKnee\(uTimePrev\);[\s\S]*velPrev = transformed;\n  transformed = cNow;\n\}\n#endif\n\nfloat cKn = crowdKnee\(uTime\);/.test(v.vertexShader.replace(/\r/g, '')), 'the pose at the last clock into velPrev, then the pose now');
  assert.ok(/velBase = transformed;/.test(v.vertexShader), 'the pose now its base: nothing after it a false motion');
  assert.ok(!/uTime \*/.test(v.vertexShader), 'every swing by its time argument');
});

test('the city\'s far cars: each body\'s last pose by its car, the slots re-packed; the physics cars\' meshes the plain paint', () => {
  const R = new CityLifeRenderer(new THREE.Group());
  const car = (id, x, z, yaw) => ({ id, kind: 'car', x, z, yaw, color: '#336699' });
  const cars = [car(1, 0, 0, 0), car(2, 20, 0, 1), car(3, 40, 0, 2)];
  const city = { t: 100, S: { y: 0, nodes: [], edges: [] }, cars, residents: [], agents: [] };
  R.setWorld({ city, time: 5 });
  velocityFrame();
  R.update(0.016);
  const B = R.bodies.sedan;
  assert.equal(B.n, 3);
  for (const m of B.meshes) {
    assert.equal(m.geometry.attributes.velInstPrev, B.motion.attr, 'the paint, the glass, the detail: one attribute');
    assert.equal(m.material.defines?.[VEL_INST_DEFINE], '', `${m.material.name}: asks for the last poses`);
  }
  for (const k of ['paint', 'glass', 'detail']) assert.equal(R.famMats[k].defines?.[VEL_INST_DEFINE], undefined, `the physics cars' ${k}: the plain one`);
  // the next frame: each moved, the list re-ordered, one new
  cars[0].x += 0.3;
  cars[1].z += 0.2;
  cars[2].yaw += 0.02;
  city.cars = [cars[2], car(4, 60, 0, 0), cars[0], cars[1]];
  velocityFrame();
  R.update(0.016);
  assert.equal(B.n, 4);
  assert.ok(near(B.motion.at(0), [0, 0, 0, -0.02]), `slot 0 is car 3: its turn (${B.motion.at(0)})`);
  assert.deepEqual(B.motion.at(1), [0, 0, 0, 0], 'car 4 is new: none');
  assert.ok(near(B.motion.at(2), [-0.3, 0, 0, 0]), `slot 2 is car 1: its step (${B.motion.at(2)})`);
  assert.ok(near(B.motion.at(3), [0, 0, -0.2, 0]), `slot 3 is car 2: its step (${B.motion.at(3)})`);
  assert.ok(velocityFrameNo() > 0);
});

test('mat(…, { instMotion }): the define on a material of its own; the plain one as it was', () => {
  const a = mat('paint', { color: 0x223344, rough: 0.5 });
  const b = mat('paint', { color: 0x223344, rough: 0.5, instMotion: true });
  assert.notEqual(a, b);
  assert.equal(b, mat('paint', { color: 0x223344, rough: 0.5, instMotion: true }), 'shared');
  assert.equal(a.defines?.[VEL_INST_DEFINE], undefined);
  assert.equal(b.defines[VEL_INST_DEFINE], '');
  assert.equal(b.defines.STANDARD, '', 'three\'s own defines kept');
});
