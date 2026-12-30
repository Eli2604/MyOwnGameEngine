// WP-ANIMALHEADS3 (round 424, FEAT-470 stage 3): the last families' faces close up by the creatures' one code
// (render/creatureFace.js) and its data (src/files/rules/creatureFace.json): the birds (their figure's pupils round on an
// iris under a cornea, by the light; an eye ring, a nictitating membrane at the front corner, the beak's nares, a cere; a
// bird of prey's brow ridge), the boar (a bar pupil, its nostrils in its disc), the elephant (its nostrils at its trunk's
// tip), a beast drawn from its own rigged library body (render/fittedBeast.js), the sculpted apes and monkeys (human-like
// eyes with their whites, round pupils, nostrils, lips). Close rungs only; plain materials.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import FACE from '../src/files/rules/creatureFace.json' with { type: 'json' };

const finite = (root) => {
  let bad = 0;
  root.traverse((o) => {
    if (o.isMesh) for (const a of Object.values(o.geometry.attributes)) for (const x of a.array) if (!Number.isFinite(x)) bad++;
  });
  return bad === 0;
};
const count = (list, n) => list.filter((o) => o.name === n).length;
const BIRDS = ['crow', 'magpie', 'gull', 'mallard', 'pigeon', 'chicken', 'songbird', 'starling', 'swallow', 'eagle', 'buzzard', 'owl'];
// (no shader of their own: no program key changed on WebGL or WebGPU)
const plainOnly = (meshes) => meshes.every((o) => o.material.constructor === THREE.MeshStandardMaterial && o.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && o.material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey);

test('the rules: round pupils for the birds and the primates, a bar for the boar; the birds’ and the apes’ parts', async () => {
  const { faceRules } = await import('../src/render/creatureFace.js');
  for (const sp of [...BIRDS, 'bat', 'elephant', 'gorilla', 'chimpanzee', 'macaque', 'capuchin', 'langur']) assert.equal(faceRules(sp).eye.pupil, 'round', sp);
  assert.equal(faceRules('boar').eye.pupil, 'bar');
  for (const sp of BIRDS) {
    const R = faceRules(sp);
    assert.ok(R.eye.findPupils && R.eye.ring && R.eye.membrane && R.beak?.nares, sp);
  }
  // (a bird of prey's brow ridge and cere; a pigeon's white cere; the bat none of a bird's parts)
  for (const sp of ['eagle', 'buzzard']) assert.ok(faceRules(sp).brow && faceRules(sp).beak.cere, sp);
  assert.ok(!faceRules('crow').brow && faceRules('pigeon').beak.cere);
  assert.ok(faceRules('bat').eye.ring === null && faceRules('bat').beak === null);
  // (the primates' eyes their whites past a smaller iris; the elephant's nostrils at its trunk's end)
  for (const sp of ['gorilla', 'chimpanzee', 'macaque', 'capuchin', 'langur']) {
    const R = faceRules(sp);
    assert.ok(R.eye.sclera?.length === 3 && R.eye.iris < 0.7 && R.nostrils && R.lips, sp);
  }
  assert.equal(faceRules('elephant').nostrils.bone, 'trunk3');
  assert.ok(FACE.about.includes('WP-ANIMALHEADS3'));
});

test('the birds: their figure’s pupils on an iris under a cornea, an eye ring, a nictitating membrane, nares; a raptor’s brow and cere', async () => {
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  await animalFiguresReady([...BIRDS, 'bat']);
  for (const sp of BIRDS) {
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F.face && finite(F.root), sp);
    assert.equal(F.face.eyes.length, 2, sp);
    const names = F.face.extras.map((o) => o.name);
    for (const n of ['cornea', 'eyeRing', 'membrane', 'naris']) assert.equal(count(F.face.extras, n), 2, `${sp}: ${n} (${names})`);
    for (const e of F.face.eyes) {
      assert.ok(!e.made && e.lit && e.pupil.parent === e.mesh, `${sp}: its figure's pupil, a child of the eye, by the light`);
      assert.equal(F.face.pupilOf.get(e.pupil).kind, 'round', sp);
      assert.ok(e.closeMat.map, `${sp}: the iris's texture`);
      // (on the sides of its head: turned out)
      assert.ok(Math.abs(e.axis.x) > 0.5, `${sp}: ${e.axis.toArray()}`);
    }
    assert.equal(count(F.face.extras, 'brow'), sp === 'eagle' || sp === 'buzzard' ? 2 : 0, sp);
    assert.equal(count(F.face.extras, 'cere'), ['eagle', 'buzzard', 'pigeon', 'owl'].includes(sp) ? 1 : 0, sp);
    assert.ok(plainOnly(F.face.extras), `${sp}: plain materials`);
  }
  // (the songbird's eyes black, not glowing: found as the larger of a mirrored pair with its pupils by it)
  assert.equal(buildAnimal('songbird', undefined, 1, {}).face.eyes.length, 2);
  // (the bat: its eyes only)
  const bat = buildAnimal('bat', undefined, 1, {});
  assert.deepEqual(bat.face.extras.map((o) => o.name).sort(), ['cornea', 'cornea']);
});

test('a bird’s membrane at the front corner, its nares on the beak’s base, its brow over the eye', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const F = buildAnimal('eagle', undefined, 1, {});
  F.root.updateMatrixWorld(true);
  const hi = new THREE.Matrix4().copy(F.head.matrixWorld).invert();
  const at = (o) => {
    o.geometry.computeBoundingBox();
    return o.localToWorld(o.geometry.boundingBox.getCenter(new THREE.Vector3())).applyMatrix4(hi);
  };
  const eyes = F.face.eyes.map((e) => e.mesh.localToWorld(new THREE.Vector3()).applyMatrix4(hi));
  const eyeAt = (p) => eyes.reduce((a, b) => (a.distanceTo(p) < b.distanceTo(p) ? a : b));
  for (const m of F.face.extras.filter((o) => o.name === 'membrane')) {
    const p = at(m), e = at(F.face.eyes.find((x) => x.mesh === m.parent).mesh);
    assert.ok(p.z > e.z, `the membrane ahead of the eye's middle (${p.z} > ${e.z})`);
  }
  for (const m of F.face.extras.filter((o) => o.name === 'brow')) {
    const p = at(m), e = eyeAt(p);
    assert.ok(p.y > e.y && Math.abs(p.x) >= Math.abs(e.x) * 0.8, 'the brow over the eye');
  }
  const nares = F.face.extras.filter((o) => o.name === 'naris').map(at);
  assert.ok(nares[0].x * nares[1].x < 0 && nares.every((p) => p.z > eyes[0].z), 'a naris each side, ahead of the eyes');
});

test('a bird by the rung: merged, its close face its own draws hidden past the close rungs, its plain eyes shown', async () => {
  const { buildAnimal, mergeCreature } = await import('../src/render/animals.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  for (const sp of ['crow', 'eagle']) {
    const F = buildAnimal(sp, undefined, 1, {});
    mergeCreature(F);
    assert.ok(F.faceDraws.length >= 5 && F.faceDraws.length <= 7, `${sp}: ${F.faceDraws.length} draws`);
    assert.equal(creatureFaceLod(F, 2), false);
    assert.ok(F.faceDraws.every((m) => !m.visible) && F.face.twins.every((t) => t.scale.x === 1));
    assert.equal(creatureFaceLod(F, FACE.lodMax), true);
    assert.ok(F.faceDraws.every((m) => m.visible) && F.face.twins.every((t) => t.scale.x === 0));
  }
});

test('a bird’s pupils by the light: narrow in the sun, open in the dark', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { creatureFaceLight } = await import('../src/render/creatureFace.js');
  const open = (intensity) => {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, intensity);
    sun.position.set(5, 4, 5);
    scene.add(sun, sun.target);
    const F = buildAnimal('pigeon', undefined, 1, {});
    scene.add(F.root);
    F.root.updateMatrixWorld(true);
    for (let k = 0; k < 60; k++) creatureFaceLight(F, 0.25);
    return F.face.eyes[0].pupil.scale.x;
  };
  const bright = open(8), dark = open(0.0005);
  assert.ok(bright < dark, `${bright} < ${dark}`);
});

test('the boar: a bar pupil, its nostrils in its disc; the elephant: its nostrils at its trunk’s tip', async () => {
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  await animalFiguresReady(['boar', 'elephant']);
  const boar = buildAnimal('boar', undefined, 1, {});
  assert.ok(boar.face && finite(boar.root));
  for (const n of ['eye', 'cornea', 'pupil', 'nostril', 'nostrilRim']) assert.equal(count(boar.face.extras, n), 2, `boar: ${n}`);
  assert.ok(boar.face.eyes.every((e) => boar.face.pupilOf.get(e.pupil).kind === 'bar'));
  assert.equal(boar.face.hide.length, 4, 'its plain eyes and nostrils on face bones');
  // (its nostrils in front of its plain nostrils: on the disc's face)
  const nos = boar.face.extras.filter((o) => o.name === 'nostril');
  assert.ok(nos.every((o) => o.parent === boar.b.head));
  const ele = buildAnimal('elephant', undefined, 1, {});
  assert.ok(ele.face && finite(ele.root));
  assert.equal(count(ele.face.extras, 'eye'), 2);
  const tip = ele.face.extras.filter((o) => o.name === 'nostril');
  assert.equal(tip.length, 2);
  ele.root.updateMatrixWorld(true);
  const trunk3 = ele.skeleton.bones.find((b) => b.name === 'trunk3');
  for (const o of tip) {
    assert.equal(o.parent, trunk3, 'on the trunk’s last bone');
    assert.ok(o.getWorldPosition(new THREE.Vector3()).y < trunk3.getWorldPosition(new THREE.Vector3()).y, 'at its end, below the bone');
  }
  ele.setLod(2);
  assert.ok(ele.face.extras.every((o) => !o.visible) && ele.face.hide.every((b) => b.scale.x === 1));
});

test('a beast drawn from its own rigged library body: its face found on its mesh, at the close rungs only', async () => {
  const { readGlbMesh } = await import('../src/render/fileModels.js');
  const { buildFittedBeast, skinParts } = await import('../src/render/fittedBeast.js');
  const { normalizeRig, rigWeights, turnY } = await import('../src/objects/rigFit.js');
  for (const id of ['creatures/animals/boar', 'creatures/animals/horse', 'creatures/animals/elephant']) {
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    const M = readGlbMesh(new Uint8Array(readFileSync(new URL(`../public/library/objects/${id}/${E.main ?? 'object.glb'}`, import.meta.url))));
    const rig = normalizeRig(E.rig);
    const F = buildFittedBeast(E, rig.like, 1, { seed: 0.3 }, { skin: false });
    const pos = Float32Array.from(turnY(M.pos, rig.yaw).map((v) => v * rig.scale));
    const w = rigWeights(pos, rig);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(M.regions.flatMap((r) => [...r.index])), 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
    const n0 = F.skeleton.bones.length;
    skinParts(F, rig, [{ geo: g, material: new THREE.MeshStandardMaterial() }]);
    assert.ok(F.face && finite(F.root), id);
    assert.equal(count(F.face.extras, 'eye'), 2, id);
    assert.equal(count(F.face.extras, 'nostril'), 2, id);
    // (its face bones its skeleton's, not its pose's; its eyes' points on them, at nothing close up)
    assert.ok(F.skeleton.bones.length > n0 && !Object.keys(F.b).some((k) => k.startsWith('face:')), id);
    const k = F.skeleton.bones.indexOf(F.face.hide[0]);
    assert.ok(k >= n0 && F.merged[0].geometry.attributes.skinIndex.array.includes(k), id);
    assert.ok(F.face.hide.every((b) => b.scale.x === 0), id);
    F.setLod(2);
    assert.ok(F.face.on === false && F.face.hide.every((b) => b.scale.x === 1), id);
  }
});

test('the apes and the monkeys: human-like eyes with their whites, round pupils by the light, nostrils, lips; close up only', async () => {
  const A = await import('../src/render/apeAnatomy.js');
  const Mk = await import('../src/render/monkeyAnatomy.js');
  const { ApeRenderer } = await import('../src/render/apes.js');
  const { MonkeyRenderer } = await import('../src/render/monkeys.js');
  await A.apeFiguresReady(A.APE_BUILDS);
  await Mk.monkeyFiguresReady(Mk.MONKEY_SPECIES);
  const scene = new THREE.Scene();
  const run = (Ren, key, m) => {
    const holder = new THREE.Group();
    scene.add(holder);
    const R = new Ren(holder);
    const world = { [key]: [m] };
    for (let i = 0; i < 3; i++) R.update(world, i * 0.1, 0.1, { x: 0, y: 1, z: 1.5 });
    const F = R.figs.get(m), C = F.close;
    assert.ok(C?.face.on, `${m.species}: its close face drawn near`);
    for (const n of ['eye', 'cornea', 'pupil', 'nostril', 'lips']) assert.equal(count(C.face.extras, n), 2, `${m.species}: ${n}`);
    assert.ok(finite(F.root), m.species);
    assert.ok(plainOnly(C.face.extras), `${m.species}: plain materials`);
    // (its painted eyeballs at nothing close up: their bones' scale; its eyes on followers of those bones)
    assert.ok(C.face.hide.length === 2 && C.face.hide.every((b) => b.scale.x === 0));
    for (const e of C.face.eyes) {
      assert.equal(C.face.pupilOf.get(e.pupil).kind, 'round');
      assert.ok(e.made && e.mesh.parent.name === 'gaze');
      // (its white past the iris: the texture's corner the sclera's colour, lighter than the iris's middle ring)
      const d = e.closeMat.map.image.data, n = Math.sqrt(d.length / 4);
      const corner = [d[0], d[1], d[2]], ring = (() => {
        const i = (Math.floor(n * 0.5) * n + Math.floor(n * 0.68)) * 4;
        return [d[i], d[i + 1], d[i + 2]];
      })();
      assert.ok(corner[0] + corner[1] + corner[2] > ring[0] + ring[1] + ring[2], `${m.species}: its white lighter than its iris (${corner} vs ${ring})`);
    }
    // (far: its plain sculpt as before)
    for (let i = 0; i < 3; i++) R.update(world, 1 + i * 0.1, 0.1, { x: 0, y: 1, z: 80 });
    assert.ok(F.lod === 2 && C.face.on === false && C.face.extras.every((o) => !o.visible) && C.face.hide.every((b) => b.scale.x === 1), m.species);
  };
  run(ApeRenderer, 'apes', { p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, speed: 0, size: 1, role: 'silverback', species: 'gorilla', seed: 0.3, dead: false, hidden: false });
  run(ApeRenderer, 'apes', { p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, speed: 0, size: 1, role: 'female', species: 'chimpanzee', seed: 0.3, dead: false, hidden: false });
  for (const s of Mk.MONKEY_SPECIES) run(MonkeyRenderer, 'monkeys', { p: [0, 0, 0], yaw: 0, anim: 'sit', phase: 0, speed: 0, size: 1, species: s, coat: s, seed: 0.3, dead: false, hidden: false });
});

// WP-ANIMALEYES (round 428, FEAT-470; the lead's close-up shots: a tiger's eyes under a dark band, a horse's only a dark
// crescent, an eagle's yellow cere sticking out of its head's side): at the close rung each eye's iris before the head's
// (or the hide's) own surface along its axis, its pupil smaller than its iris, nothing dark of it wider than its ball, its
// ring round it; a bird's cere and nares on the beak where it is out of the feathers, the cere no wider than the beak.
const EYED = ['cat', 'tiger', 'lion', 'leopard', 'squirrel', 'rabbit', 'mouse', 'horse', 'deer', 'cattle', 'goat', 'sheep', 'fox', 'boar', 'elephant', ...BIRDS];
/** The head's own surface of a figure (not its eyes, pupils or close parts) as meshes a ray can hit, in the world. */
function headSurface(F) {
  if (F.beast) return F.merged.filter((m) => m.isSkinnedMesh);
  const skip = new Set(F.pupils ?? []);
  for (const e of F.face.eyes) e.mesh.traverse((o) => skip.add(o));
  const out = [];
  (F.head?.isObject3D ? F.head : F.root).traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || skip.has(o) || F.faceParts.has(o) || o.name === 'pupil') return;
    // (a bird's own pupils beside its eyes: dark plain balls, not its head)
    if (F.face.eyes.some((e) => e.pupil === o)) return;
    const m = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.matrixWorld.copy(o.matrixWorld);
    m.matrixAutoUpdate = false;
    out.push(m);
  });
  return out;
}
/** How far out along ax from p the surface is: its outermost hit within reach either way (-Infinity: none). */
function surfaceFrom(surface, p, ax, reach) {
  const rc = new THREE.Raycaster(p.clone().addScaledVector(ax, reach), ax.clone().negate(), 0, 2 * reach);
  const hits = rc.intersectObjects(surface, false);
  return hits.length ? reach - hits[0].distance : -Infinity;
}

test('the eyes close up: the iris before the head’s surface, the pupil smaller than the iris, nothing dark wider than the ball, the ring round it', async () => {
  const { buildAnimal, animalFiguresReady, mergeCreature } = await import('../src/render/animals.js');
  const { buildDog, dogFigureReady } = await import('../src/render/dogs.js');
  const { pupilScale } = await import('../src/render/creatureFace.js');
  await animalFiguresReady(EYED);
  await dogFigureReady();
  const figs = [...EYED.map((sp) => [sp, buildAnimal(sp, undefined, 1, {})]), ...['shepherd', 'husky'].map((b) => [`dog:${b}`, buildDog(b, 1)])];
  for (const [sp, F] of figs) {
    F.setLod?.(0);
    F.root.updateMatrixWorld(true);
    for (const m of F.merged ?? []) m.skeleton?.update();
    const surface = headSurface(F);
    for (const e of F.face.eyes) {
      const r = e.r ?? (e.closeGeo.computeBoundingSphere(), e.closeGeo.boundingSphere.radius), q = e.cornea.parent.getWorldQuaternion(new THREE.Quaternion());
      const ax = e.axis.clone().applyQuaternion(q).normalize(), c = e.cornea.getWorldPosition(new THREE.Vector3());
      // (its iris's middle, under its pupil, before the head's skin: the fur not over it)
      const p = e.pupil.getWorldPosition(new THREE.Vector3());
      const s = surfaceFrom(surface, p, ax, r);
      assert.ok(s < 0, `${sp}: the iris before the head's surface along its axis (the surface ${(s / r).toFixed(3)} r out from the pupil)`);
      // (its cornea's top further out still)
      e.cornea.geometry.computeBoundingBox();
      assert.ok(surfaceFrom(surface, c.clone().addScaledVector(ax, e.cornea.geometry.boundingBox.max.z), ax, r) < 0, `${sp}: the cornea out of the head`);
      // (its pupil smaller than its iris, however wide it opens)
      const P = F.face.pupilOf.get(e.pupil);
      pupilScale(F, e.pupil, 100);
      e.pupil.geometry.computeBoundingBox();
      const half = e.pupil.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(e.pupil.scale).multiplyScalar(0.5);
      assert.ok(P && half.x < e.rLimb && half.y < e.rLimb, `${sp}: the pupil (${half.x.toFixed(4)}, ${half.y.toFixed(4)}) within the iris (${e.rLimb.toFixed(4)})`);
      pupilScale(F, e.pupil, 1);
    }
  }
  // (merged as the Rig's stand-in and the world draw them: nothing dark of an eye wider than its ball at the close rung)
  for (const [sp, F] of figs) {
    if (!F.beast && !F.faceDraws) mergeCreature(F);
    F.setLod?.(0);
    F.root.updateMatrixWorld(true);
    for (const e of F.face.eyes) {
      const parts = [];
      (F.beast ? [e.mesh, e.cornea, e.pupil] : [e.mesh]).forEach((m) => m.traverse((o) => parts.push(o)));
      for (const o of parts) {
        const col = o.material?.color;
        // (its ring the lids' round it: centred on it, below)
        if (!o.isMesh || !col || o === e.cornea || o.name === 'eyeRing' || Math.max(col.r, col.g, col.b) > 0.1) continue;
        o.geometry.computeBoundingBox();
        const size = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).getSize(new THREE.Vector3());
        assert.ok(Math.max(size.x, size.y, size.z) <= 2 * e.r * 1.05, `${sp}: ${o.name || 'a dark part'} of the eye ${Math.max(size.x, size.y, size.z).toFixed(4)} wide, its ball ${(2 * e.r).toFixed(4)}`);
      }
      // (its eye ring centred on it: on its axis, at its limbus)
      for (const g of e.mesh.children.filter((o) => o.name === 'eyeRing')) {
        g.geometry.computeBoundingBox();
        const m = g.localToWorld(g.geometry.boundingBox.getCenter(new THREE.Vector3()));
        const ax = e.axis.clone().applyQuaternion(e.mesh.getWorldQuaternion(new THREE.Quaternion())).normalize();
        const d = m.sub(e.cornea.getWorldPosition(new THREE.Vector3()));
        const along = d.dot(ax), off = d.addScaledVector(ax, -along).length();
        assert.ok(off < 0.15 * e.r && Math.abs(along) < 0.6 * e.r, `${sp}: its eye ring on its eye (off its axis ${(off / e.r).toFixed(3)} r, along ${(along / e.r).toFixed(3)} r)`);
        const w = g.geometry.boundingBox.getSize(new THREE.Vector3());
        assert.ok(Math.max(w.x, w.y) < 3 * e.r, `${sp}: its eye ring round the eye, not past it (${(Math.max(w.x, w.y) / e.r).toFixed(2)} r)`);
      }
    }
  }
});

test('a bird’s cere and nares on its beak where it is out of the feathers; the cere no wider than the beak', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { ellipsoidOf } = await import('../src/render/creatureFace.js');
  for (const sp of BIRDS) {
    const F = buildAnimal(sp, undefined, 1, {});
    F.root.updateMatrixWorld(true);
    const hi = new THREE.Matrix4().copy(F.head.matrixWorld).invert();
    let coat = null;
    F.head.traverse((o) => o.isMesh && o.material?.userData?.feather && !coat && (coat = o));
    const HE = ellipsoidOf(coat.geometry, 0.08);
    const inHead = (o) => {
      const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(hi, o.matrixWorld));
      g.computeBoundingBox();
      return g.boundingBox;
    };
    for (const n of F.face.extras.filter((o) => o.name === 'naris')) {
      const m = inHead(n).getCenter(new THREE.Vector3());
      assert.ok(m.sub(HE.c).divide(HE.h).length() > 1, `${sp}: its naris out of the head's feathers`);
    }
    const cere = F.face.extras.find((o) => o.name === 'cere');
    if (!cere) continue;
    // (the beak: the plain part in the head's middle, longest along it)
    let beak = null, bz = 0;
    F.head.traverse((o) => {
      if (!o.isMesh || o.material?.userData?.feather || F.faceParts.has(o) || F.face.eyes.some((e) => e.mesh === o)) return;
      const B = inHead(o), c = B.getCenter(new THREE.Vector3()), h = B.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      if (Math.abs(c.x) < h.x * 0.2 && h.z > 0.95 * h.x && c.z > 0 && h.z > bz) (bz = h.z), (beak = h);
    });
    const ch = inHead(cere).getSize(new THREE.Vector3()).multiplyScalar(0.5);
    assert.ok(beak && ch.x <= beak.x, `${sp}: its cere ${ch.x.toFixed(4)} no wider than its beak ${beak?.x.toFixed(4)}`);
  }
});
