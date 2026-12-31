// WP-ANIMALFACE2 (round 450, FEAT-470's left): the brow whiskers (supraorbital vibrissae) on the species that have them,
// drawn as their muzzle whiskers at the closest rung only; the pupils by the mood per pupil kind (slit, round, bar), × the
// light; a bird's nictitating membrane swept across its eye from the front corner as it blinks. One code
// (render/creatureFace.js), its numbers in src/files/rules/creatureFace.json (mood, species.*.browWhiskers,
// bird.eye.membrane.blink).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import FACE from '../src/files/rules/creatureFace.json' with { type: 'json' };

const BROW = ['cat', 'tiger', 'lion', 'leopard', 'squirrel', 'rabbit', 'mouse'];
const named = (root, n) => {
  const out = [];
  root.traverse((o) => o.name === n && out.push(o));
  return out;
};

test('the rules: brow whiskers for the cats, the dogs, the fox, the rabbit and the rodents; the mood by pupil kind; a bird’s blink', async () => {
  const { faceRules } = await import('../src/render/creatureFace.js');
  for (const sp of [...BROW, 'dog', 'dog:husky', 'fox']) {
    const B = faceRules(sp).browWhiskers;
    assert.ok(B && B.count >= 2 && B.len > 0 && B.r > 0 && B.lodMax === 0, sp);
  }
  for (const sp of ['horse', 'cattle', 'boar', 'elephant', 'crow', 'eagle', 'gorilla']) assert.ok(!faceRules(sp).browWhiskers, sp);
  for (const k of ['slit', 'round', 'bar']) {
    const P = FACE.mood.pupil[k];
    assert.ok(P.fear > 0 && P.rest < 0 && P.min < 1 && P.max > 1, k);
  }
  assert.ok(FACE.mood.pupil.slit.fear > FACE.mood.pupil.round.fear && FACE.mood.pupil.round.fear > FACE.mood.pupil.bar.fear);
  for (const sp of ['crow', 'gull', 'chicken', 'eagle', 'owl']) {
    const b = faceRules(sp).eye.membrane.blink;
    assert.ok(b && b.every[1] > b.every[0] && b.dur > 0, sp);
  }
  assert.equal(faceRules('bat').eye.membrane, null);
});

test('brow whiskers over each eye, out of the head above it, at the closest rung only', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  for (const sp of BROW) {
    const F = buildAnimal(sp, undefined, 1, { seed: 0.3 });
    F.root.updateMatrixWorld(true);
    const bw = named(F.root, 'browWhiskers');
    assert.equal(bw.length, 2, sp);
    for (const m of bw) {
      const box = new THREE.Box3().setFromObject(m);
      const eye = F.face.eyes.map((e) => e.mesh.localToWorld(e.c.clone())).sort((a, b) => a.distanceTo(box.getCenter(new THREE.Vector3())) - b.distanceTo(box.getCenter(new THREE.Vector3())))[0];
      const r = F.face.eyes[0].r;
      assert.ok(box.min.y > eye.y + 0.5 * r, `${sp}: over its eye (${box.min.y} vs ${eye.y})`);
      assert.ok(box.max.y - box.min.y < 8 * r, `${sp}: as long as the rules say`);
      assert.ok(m.material === named(F.root, 'browWhiskers')[0].material && m.material.userData.faceLod === 0, sp);
    }
    creatureFaceLod(F, 0);
    assert.ok(bw.every((m) => m.visible), `${sp} close`);
    creatureFaceLod(F, 1);
    assert.ok(bw.every((m) => !m.visible) && named(F.root, 'whiskers').every((m) => m.visible), `${sp}: the muzzle whiskers still near, the brow ones not`);
    creatureFaceLod(F, 2);
    assert.ok(bw.every((m) => !m.visible), `${sp} far`);
  }
  const crow = buildAnimal('crow', undefined, 1, { seed: 0.3 });
  assert.equal(named(crow.root, 'browWhiskers').length, 0);
});

test('merged, the brow whiskers their own draw, shown at the closest rung only', async () => {
  const { buildAnimal, mergeCreature } = await import('../src/render/animals.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  const F = buildAnimal('cat', undefined, 1, { seed: 0.3 });
  mergeCreature(F);
  const brow = F.faceDraws.filter((m) => m.material.userData.faceLod === 0);
  assert.equal(brow.length, 1);
  creatureFaceLod(F, 1);
  assert.ok(!brow[0].visible && F.faceDraws.some((m) => m.visible));
  creatureFaceLod(F, 0);
  assert.ok(brow[0].visible);
});

test('the pupils by the mood: fear widens a slit most, a bar least; calm narrows; × the light for the made ones', async () => {
  const { moodPupil, moodOf, creatureFaceMood, creatureFaceLight, faceRules } = await import('../src/render/creatureFace.js');
  const slit = faceRules('cat'), round = faceRules('dog'), bar = faceRules('horse');
  const fear = { fear: 1 };
  assert.ok(moodPupil(slit, fear) > moodPupil(round, fear) && moodPupil(round, fear) > moodPupil(bar, fear) && moodPupil(bar, fear) > 1);
  for (const R of [slit, round, bar]) assert.ok(moodPupil(R, { rest: 1 }) < 1 && moodPupil(R, null) === 1);
  // (the cat's as before for fear and alertness: 1 + 3.5 × the stronger of fear and alert × 0.4)
  assert.equal(moodPupil(slit, { fear: 0.4, alert: 0.5 }), 1 + 3.5 * 0.4);
  // (a creature without a mood of its own: read off what it does)
  assert.ok(moodOf({ anim: 'flee', fear: {} }).fear > 0.5 && moodOf({ anim: 'graze' }).rest > 0 && moodOf({ asleep: true }).rest === 1);
  const own = { fear: 0.2 };
  assert.equal(moodOf({ mood: own }), own);
  const { buildAnimal } = await import('../src/render/animals.js');
  const H = buildAnimal('horse', undefined, 1, {});
  for (let k = 0; k < 60; k++) creatureFaceMood(H, { anim: 'flee', fear: {}, speed: 9 }, 0.05);
  assert.ok(Math.abs(H.face.mood - moodPupil(bar, { fear: FACE.mood.state.fear, alert: FACE.mood.state.run })) < 0.01, `eased to it (${H.face.mood})`);
  creatureFaceLight(H, 0.016);
  const p = H.face.eyes[0].pupil;
  assert.ok(p.scale.y > 1.2, `the bar taller in fright (${p.scale.toArray()})`);
  // (far off: not eased, detail by distance)
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  creatureFaceLod(H, 2);
  const was = H.face.mood;
  creatureFaceMood(H, { anim: 'lie', asleep: true }, 1);
  assert.equal(H.face.mood, was);
});

test('a bird’s nictitating membrane: at rest in the front corner as built, swept across as it blinks, merged or not', async () => {
  const { buildAnimal, mergeCreature } = await import('../src/render/animals.js');
  const { membraneFill, creatureFaceBlink } = await import('../src/render/creatureFace.js');
  const B = buildAnimal('crow', undefined, 1, { seed: 0.3 });
  const E = B.face.eyes[0], Mb = E.membrane;
  assert.ok(Mb && Mb.mesh.name === 'membrane');
  const P = Mb.mesh.geometry.attributes.position.array;
  const rest = new Float32Array(P.length), shut = new Float32Array(P.length), n = new Float32Array(P.length);
  membraneFill(Mb.S, 0, rest, null);
  rest.forEach((v, i) => assert.ok(Math.abs(v - P[i]) < 1e-6, 'at rest as built'));
  membraneFill(Mb.S, 1, shut, n);
  // (its leading edge's middle row: from the front corner to across the eye, along its front's direction)
  const S = Mb.S, mid = (S.nv / 2) * (S.nu + 1) * 3, along = (a, i) => a[i] * Math.cos(S.ang) + a[i + 1] * Math.sin(S.ang);
  assert.ok(along(rest, mid) > 0.4 * S.rl && along(shut, mid) < -0.8 * S.rl, `swept (${along(rest, mid)} → ${along(shut, mid)})`);
  for (let i = 0; i < n.length; i += 3) assert.ok(n[i + 2] >= 0 && Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-5, 'out of the eye');
  // (a blink: every few seconds, across and back; merged, written into its share of the face's draw)
  mergeCreature(B);
  const at = B.faceMerged.get(Mb.mesh);
  assert.ok(at && at.mesh.geometry.attributes.position.count >= P.length / 3);
  let most = 0, back = 1;
  for (let k = 0; k < 600; k++) {
    const t = creatureFaceBlink(B, 0.02, { seed: 0.3 });
    most = Math.max(most, t);
    if (most > 0.99) back = Math.min(back, t);
  }
  assert.ok(most > 0.99 && back === 0, 'across and back');
  const G = at.mesh.geometry.attributes.position.array;
  assert.ok([...G].every(Number.isFinite));
  assert.equal(creatureFaceBlink(B, 0.02, { seed: 0.3, asleep: true }), 0, 'asleep at rest');
  // (no blink for a creature without one)
  const cat = buildAnimal('cat', undefined, 1, {});
  assert.equal(creatureFaceBlink(cat, 1), 0);
});

test('the Rig’s stand-in shows a mood the address asks for (?mood=), its close face live after each pose', async () => {
  const { benchMood, animalPoser } = await import('../src/rig/standIn.js');
  const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
  const { creatureFaceMood, creatureFaceLight } = await import('../src/render/creatureFace.js');
  assert.equal(benchMood('?pick=sp:cat', FACE.mood.bench), null);
  assert.equal(benchMood('?mood=nonsense', FACE.mood.bench), null);
  const fear = benchMood('?pick=sp:cat&mood=fear', FACE.mood.bench), calm = benchMood('?mood=calm', FACE.mood.bench);
  assert.ok(fear.fear === 1 && fear.eyes === 1 && fear.earYaw === 0 && fear.tail === 'low', 'every key a mood has');
  // (a cat's slit wide scared, narrow calm: render/animals.js poseCatMood by creatureFace.js moodPupil)
  const width = (M) => {
    const F = buildAnimal('cat', undefined, 1, { seed: 0.3 });
    const pose = animalPoser(F, 'cat', 0.3, poseAnimal, F.root, { mood: M, step: (G, a, dt) => (creatureFaceMood(G, a, dt), creatureFaceLight(G, dt)) });
    pose({ anim: 'stand', speed: 0 }, 0.5, 0.016);
    return F.face.eyes[0].pupil.scale.x;
  };
  assert.ok(width(fear) > 2 * width(calm), `${width(fear)} vs ${width(calm)}`);
});
