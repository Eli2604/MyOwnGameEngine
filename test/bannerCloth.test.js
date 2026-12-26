// FEAT-243: a carried banner as live cloth (operator/bannerCloth.js): the banner's file mesh moved with a net of the
// line simulation, its hoist pinned to the pole, flying in the wind, hanging without it; its numbers in its rig file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BANNER, bindBanner, stepBanner, bannerStep } from '../src/operator/bannerCloth.js';

/** A pole in a hand (the grip's frame: +y up the pole) with a banner beside it, its 'Banner' piece as kitGear marks it. */
function spear() {
  const hand = new THREE.Group();
  const sword = new THREE.Group();
  sword.userData.kind = 'bannerSpear';
  hand.add(sword);
  const g = new THREE.PlaneGeometry(0.5, 0.7, 6, 8).translate(0.27, 1.95, 0);
  const cloth = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  cloth.name = 'Banner';
  cloth.userData.banner = true;
  const holder = new THREE.Group();
  holder.add(cloth);
  sword.add(holder);
  return { hand, sword, cloth, g };
}
const world = (m, k) => new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, k).applyMatrix4(m.matrixWorld);
/** Its fly corner (the bottom one away from the pole) and its hoist's top. */
const corners = (g) => {
  let fly = 0, hoist = 0;
  const P = g.attributes.position;
  for (let k = 0; k < P.count; k++) {
    if (P.getX(k) - P.getY(k) > P.getX(fly) - P.getY(fly)) fly = k;
    if (-P.getX(k) + P.getY(k) > -P.getX(hoist) + P.getY(hoist)) hoist = k;
  }
  return { fly, hoist };
};

test('its numbers from the banner spear\'s rig file', () => {
  assert.equal(BANNER.material, 'linen');
  assert.ok(BANNER.spacing > 0 && BANNER.sub >= 1 && BANNER.reset > 0);
});

test('a banner hangs from its pole without wind, flies out in it, keeps to the pole, and is laid again after a jump', () => {
  const { hand, sword, cloth, g } = spear();
  const { fly, hoist } = corners(g);
  hand.updateMatrixWorld(true);
  const fly0 = world(cloth, fly), hoist0 = world(cloth, hoist);
  const B = bindBanner(sword);
  assert.ok(B && cloth.geometry !== g, 'its own copy of the geometry');
  assert.ok(B.N.cols >= 5 && B.N.rows >= 8, `a net ${B.N.cols} × ${B.N.rows}`);
  stepBanner(B, 0);
  assert.ok(world(cloth, fly).distanceTo(fly0) < 0.02, 'laid where the file has it');
  // no wind: its fly end falls in towards the pole
  for (let i = 0; i < 90; i++) stepBanner(B, 1 / 30, new THREE.Vector4(0, 0, 0, 0));
  const hang = world(cloth, fly);
  assert.ok(hang.y < fly0.y - 0.1 && Math.hypot(hang.x, hang.z) < fly0.x - 0.1, `hanging (${hang.x.toFixed(2)}, ${hang.y.toFixed(2)})`);
  assert.ok(world(cloth, hoist).distanceTo(hoist0) < 0.03, 'its hoist on the pole');
  // a wind along +x: it flies out
  for (let i = 0; i < 120; i++) stepBanner(B, 1 / 30, new THREE.Vector4(9, 0, 0, 0.5));
  const flown = world(cloth, fly);
  assert.ok(flown.x > hang.x + 0.15 && flown.y > hang.y + 0.05, `flying (${flown.x.toFixed(2)}, ${flown.y.toFixed(2)})`);
  // carried at a run, turned about: nothing thrown off
  for (let i = 0; i < 60; i++) {
    hand.position.x += 0.15;
    hand.rotation.y += 0.05;
    hand.updateMatrixWorld(true);
    stepBanner(B, 1 / 30, new THREE.Vector4(3, 0, 0, 0.3));
  }
  const P = cloth.geometry.attributes.position.array;
  assert.ok(P.every(Number.isFinite), 'finite');
  // a jump (a cut): laid flat again where it is now
  hand.position.set(50, 0, 0);
  hand.rotation.set(0, 0, 0);
  hand.updateMatrixWorld(true);
  stepBanner(B, 1 / 30, null);
  assert.ok(world(cloth, fly).distanceTo(fly0.clone().add(new THREE.Vector3(50, 0, 0))) < 0.05, 'laid again at the new place');
});

test('a figure\'s banner: bound once its piece is there, stepped in the wind at him', () => {
  const { hand, sword } = spear();
  const fig = { sword, windLocal: new THREE.Vector4(5, 0, 0, 0) };
  hand.updateMatrixWorld(true);
  assert.ok(bannerStep(fig, 1 / 30));
  assert.ok(sword.userData.liveBanner, 'kept on the spear');
  assert.equal(bannerStep({ sword: new THREE.Group() }, 1 / 30), null, 'no banner (its file still coming, or no parent)');
});
