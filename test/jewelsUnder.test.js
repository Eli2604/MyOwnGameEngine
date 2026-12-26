import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// FEAT-291 (WP-PERSONFIX): every crowd person wears his own jewellery since WP-PERSON2, and test/figureOnePiece.test.js
// found the sniper team's kit 11-20 % inside them: a neck chain 4 cm inside the smock, a wrist cuff in its sleeve, a ring
// inside a glove. A piece his clothes or kit cover is not drawn (operator/kitGear.js jewelsUnder; the rules
// src/files/rules/headJewellery.json bodyPoints.under).

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { jewelsUnder } = await import('../src/operator/kitGear.js');
const { REST } = await import('../src/operator/rig.js');

/** A figure's stand-in: his bones, his head's frame, the jewellery's pieces on them, his clothes' cover and his kit. */
function fig({ cover = null, helm = false, face = false } = {}) {
  const bone = (name) => Object.assign(new THREE.Object3D(), { name });
  const B = { chest: bone('chest'), neck: bone('neck'), foreArmR: bone('foreArmR'), handR: bone('handR') }, headFrame = bone('headFrame');
  const piece = (par, at, ud = {}) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    m.name = 'jewel';
    m.position.set(...at);
    Object.assign(m.userData, ud);
    par.add(m);
    return m;
  };
  const r = (b, p) => p.map((v, k) => v - REST[b].toArray()[k]);
  const wristAt = REST.foreArmR.clone().lerp(REST.handR, 0.86).toArray();
  const parts = {
    chain: piece(B.chest, r('chest', [0, 1.442, 0.05])),
    choker: piece(B.neck, r('neck', [0, 1.512, 0.04])),
    cuff: piece(B.foreArmR, r('foreArmR', wristAt)),
    ring: piece(B.handR, [0, 0, 0], { digit: { bone: 'littleR1' } }),
    lobe: piece(headFrame, [0.07, 0, 0], { point: 'lobe' }),
    nose: piece(headFrame, [0, -0.03, 0.1], { point: 'nostril' }),
  };
  const f = {
    bones: B, headFrame, kitGear: { hidesHair: helm, hidesFace: face }, parts: {}, lod: [],
    cloth: cover ? { cover, bare: true, on: true, mode: 'patterns' } : null,
    jewels: { visible: true, userData: { parts: Object.values(parts) } },
  };
  return { f, parts };
}
const shown = (parts) => Object.fromEntries(Object.entries(parts).map(([k, m]) => [k, m.visible]));

test('FEAT-291: a smock\'s cover hides the chain and the cuff, not the choker; the soldier\'s gloved hand hides the ring', () => {
  const { f, parts } = fig({ cover: { trunk: [0.51, 1.47], arms: [-1, 1.89], legs: [0, 0], feet: 0 } });
  jewelsUnder(f);
  assert.deepEqual(shown(parts), { chain: false, choker: true, cuff: false, ring: false, lobe: true, nose: true });
});

test('FEAT-291: bare-chested, short sleeves: the chain and the cuff shown; a helmet hides the ear\'s piece, a balaclava the face\'s', () => {
  let { f, parts } = fig({ cover: { trunk: [0.51, 1.2], arms: [-1, 0.6], legs: [0, 0], feet: 0 } });
  jewelsUnder(f);
  assert.equal(parts.chain.visible, true, 'the chain over an open neck');
  assert.equal(parts.cuff.visible, true, 'the cuff past a short sleeve');
  ({ f, parts } = fig({ helm: true }));
  jewelsUnder(f);
  assert.deepEqual([parts.lobe.visible, parts.nose.visible], [false, true], 'under a helmet');
  ({ f, parts } = fig({ face: true }));
  jewelsUnder(f);
  assert.deepEqual([parts.lobe.visible, parts.nose.visible], [true, false], 'under a balaclava');
});
