import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CARD_RULES } from '../src/operator/hairCards.js';
import { HAIR_CARD_COLOUR, HAIR_CARD_LIGHT, hairCardMaterial, cardMsaa, blendsEdges, edgeDraw, HAIR_ORDER } from '../src/operator/hairCardMaterial.js';
import { velocityWrites } from '../src/render/velocity.js';

// WP-SCALPHAIR2 (FEAT-289, round 378): the lead's shots after WP-SCALPHAIR (human.html?dress=gym&dist=0.6 and ?age=75&dist=0.5,
// WebGL2 on a Radeon 780M): the hairline still a band of dark (or, grey, white) speckle, the cards grainy, the crown pale tan
// flakes with dark gaps. The speckle: alpha to coverage through ANGLE's D3D11 (and the still dither without MSAA) turns every
// partly covered pixel into a fixed screen pattern; now blended where no TAA averages it. The flakes: the TRT lobe tinted by the
// square root of a dark colour (~20 × its diffuse in the key light) on every card, the cap (0.15 of the highlights) dark between.

const html = (on) => ({ isWebGLRenderer: true, getRenderTarget: () => null, getContext: () => ({ getContextAttributes: () => ({ antialias: on }) }), info: { render: { frame: 3 } } });

test('the rules: blended after the opaque things, the cards before the shells; the cap\'s strands by pixels; TRT as dark as the hair', () => {
  const B = CARD_RULES.alpha.blend;
  assert.ok(B && B.order.cards >= 1 && B.order.shells > B.order.cards, 'cards after the skin, shells after the cards');
  assert.deepEqual(HAIR_ORDER, { strands: 0, cards: B.order.cards, shells: B.order.shells }); // (WP-HAIRSTRANDS: the opaque strands first)
  const F = CARD_RULES.cap.fine;
  assert.ok(F[0] >= 1 && F[1] > F[0], 'no strand of its own below a pixel or so');
  assert.equal(CARD_RULES.shade.trtTint, 1);
  assert.ok(CARD_RULES.cap.spec > 0.15 && CARD_RULES.cap.spec < 0.5, 'the cap nearer the cards\' value, still not a shiny shell');
});

test('the editor stage\'s draw (WebGL2, no velocity written): blended by coverage, no alpha to coverage, no sharpening or dither', () => {
  const m = hairCardMaterial(), U = m.userData.hair;
  assert.ok(m.alphaToCoverage && m.blending === THREE.NormalBlending, 'made as before');
  assert.equal(blendsEdges(html(true)), true);
  for (const aa of [true, false]) {
    cardMsaa(U, html(aa));
    assert.equal(U.uHcMsaa.value, 2, 'blended, MSAA or not');
    assert.equal(m.blending, THREE.CustomBlending);
    assert.equal(m.alphaToCoverage, false);
    assert.equal(m.blendSrc, THREE.SrcAlphaFactor);
    assert.equal(m.blendDst, THREE.OneMinusSrcAlphaFactor);
    assert.equal(m.blendSrcAlpha, THREE.OneFactor);
    assert.equal(m.blendDstAlpha, THREE.OneMinusSrcAlphaFactor);
  }
  // (still in the opaque list, after the skin by renderOrder: not transparent, so no back-then-front double draw)
  assert.equal(m.transparent, false);
  // the program: blended skips the sharpening and the dither (the WP-AGESKIN3 line kept, inside)
  const i = HAIR_CARD_COLOUR.indexOf('if (uHcMsaa < 1.5) {');
  assert.ok(i > 0);
  assert.ok(HAIR_CARD_COLOUR.indexOf('if (uHcMsaa > 0.5 || hcTaa < 0.5) hcA = clamp(') > i);
  assert.ok(HAIR_CARD_COLOUR.indexOf('if (hcA < hcIgn(gl_FragCoord.xy') > i);
  // (the cut before it: no faint fragment written)
  assert.ok(HAIR_CARD_COLOUR.indexOf('if (hcA < uHcAlpha.x) discard;') < i);
});

test('with the TAA writing the velocity, and on WebGPU or a mock without a WebGL renderer: the edge as before', () => {
  const m = hairCardMaterial(), U = m.userData.hair;
  cardMsaa(U, html(true));
  assert.equal(m.blending, THREE.CustomBlending);
  // (the scene's target with the velocity, written: render/post.js, render/velocity.js)
  const vt = { samples: 0, textures: [{ name: 'colour' }, { name: 'velocity' }] };
  velocityWrites(true);
  try {
    const r = { ...html(true), getRenderTarget: () => vt };
    assert.equal(blendsEdges(r), false);
    cardMsaa(U, r);
    assert.equal(U.uHcMsaa.value, 0);
    assert.equal(m.blending, THREE.NormalBlending);
    assert.equal(m.alphaToCoverage, true);
    // (another target the same frame, a reflection or a portrait: blended)
    assert.equal(blendsEdges({ ...html(true), getRenderTarget: () => ({ samples: 4 }) }), true);
  } finally {
    velocityWrites(false);
  }
  // (not a WebGL renderer: the uniform as before, the material left as it is)
  const m2 = hairCardMaterial(), U2 = m2.userData.hair;
  cardMsaa(U2, { getRenderTarget: () => ({ samples: 4 }), getContext: () => null });
  assert.equal(U2.uHcMsaa.value, 1);
  assert.ok(m2.alphaToCoverage && m2.blending === THREE.NormalBlending);
  assert.equal(blendsEdges({ isWebGPURenderer: true, getRenderTarget: () => null }), false);
});

test('edgeDraw: blended or by coverage, both ways', () => {
  const m = new THREE.MeshStandardMaterial({ alphaToCoverage: true });
  edgeDraw(m, true);
  assert.ok(m.blending === THREE.CustomBlending && !m.alphaToCoverage);
  edgeDraw(m, false);
  assert.ok(m.blending === THREE.NormalBlending && m.alphaToCoverage);
  edgeDraw(null, true);
});

test('the cap\'s strands by the pixels one covers; the TRT tinted by the hair\'s colour (WebGL and WebGPU)', () => {
  const F = CARD_RULES.cap.fine.map((x) => x.toFixed(3));
  assert.ok(HAIR_CARD_COLOUR.includes(`float hcFine = smoothstep(${F[0]}, ${F[1]}, 1.0 / max(fwidth(hcX), 1e-4));`));
  assert.ok(!HAIR_CARD_COLOUR.includes('clamp(1.6 - fwidth(hcX)'), 'not the old fade');
  assert.ok(HAIR_CARD_COLOUR.includes('hcSid = mix(0.5, hcR, hcFine);'));
  assert.ok(HAIR_CARD_LIGHT.includes(`vec3 lobeTRT = pow(max(diffuseColor.rgb, vec3(1e-4)), vec3(${CARD_RULES.shade.trtTint.toFixed(3)}))`));
  assert.ok(!HAIR_CARD_LIGHT.includes('sqrt(max(diffuseColor.rgb'));
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /const fine = smoothstep\(CAP_FINE\[0\], CAP_FINE\[1\], float\(1\)\.div\(max\(fwidth\(hcX\), 1e-4\)\)\)/);
  assert.match(tsl, /const lobeTRT = pow\(max\(dc, vec3\(1e-4\)\), vec3\(CARD_TRT_TINT\)\)/);
  assert.ok(!/sqrt\(max\(dc, vec3\(1e-4\)\)\)/.test(tsl));
});

test('a dark brown\'s TRT no longer many times its diffuse; a grey\'s kept most of it', () => {
  const lin = (c) => Math.pow(c, 2.2);
  const dark = lin(0x3b / 255), grey = lin(0.75);
  const t = CARD_RULES.shade.trtTint;
  // (the lobe's tint against the hair's colour: the old sqrt's ratio and the new)
  assert.ok(Math.sqrt(dark) / dark > 4 && Math.pow(dark, t) / dark <= 1.0001, 'the dark hair\'s sheen its own colour');
  assert.ok(Math.pow(grey, t) / Math.sqrt(grey) > 0.6, 'grey hair keeps most of its sheen');
});

test('the meshes: cards after the skin, shells and the fine strand cards after them, each draw\'s edge set before it', () => {
  const g = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  assert.equal(g.split('m.renderOrder = HAIR_ORDER.cards;').length - 1, 3, 'the clump (cap and cards), the brows, the beard\'s cards');
  assert.equal(g.split('m.renderOrder = HAIR_ORDER.shells;').length - 1, 3, 'the shells, the strand cards, the ICT head\'s beard shells');
  assert.match(g, /m\.onBeforeRender = \(r\) => edgeDraw\(mat, blendsEdges\(r\)\);/);
  assert.match(g, /m\.onBeforeRender = \(r\) => edgeDraw\(cm, blendsEdges\(r\)\);/);
  assert.match(g, /m\.onBeforeRender = \(r\) => edgeDraw\(sm, blendsEdges\(r\)\);/);
  const b = readFileSync(new URL('../src/operator/bodyHairFig.js', import.meta.url), 'utf8');
  assert.match(b, /m\.renderOrder = HAIR_ORDER\.cards;/);
});
