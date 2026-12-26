// FEAT-373, WP-LIPS3: the lips' painted mask (their colour, chapping, lipstick) on the ICT head traced from its own lips, not
// the ellipse round the mouth: each vertex's loops past the lips' border baked into its aG.y (operator/ictHead.js
// ictLipLoops, src/files/rules/face.json ictLips.outline), read by the GLSL (garment.js ICT_LIP_GLSL, faceMakeup.js
// MK_LIP_TEX) and the WebGPU port (render/tslFace.js) alike; the vertex's own, so it moves with the mouth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, ictLipLoops, ictLipOf, ICT_LIP_OUTLINE, IctHead } from '../src/operator/ictHead.js';
import FACE_RULES from '../src/files/rules/face.json' with { type: 'json' };

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const V = ictLipLoops(D);
const lip = (i) => ictLipOf(V[i]);
// (the source's vertices down the face's middle: the philtrum, the upper lip, the lower lip, the chin)
const MID = { philtrum: [3, 1, 2], upper: [5524, 5522], lower: [5514, 5945, 5518], chin: [10, 7, 8], upperBorder: [5525, 0], lowerBorder: [5518, 5520] };

test('the mask: 1 on the lips\' middle, 0 on the philtrum and the chin, soft at the vermilion border; the numbers the rules\'', () => {
  assert.equal(ICT_LIP_OUTLINE, FACE_RULES.ictLips.outline);
  for (const i of [...MID.upper, ...MID.lower, D.landmarks.lipTop, D.landmarks.lipBottom, D.landmarks.cornerL, D.landmarks.cornerR]) assert.ok(lip(i) > 0.99, `lips: ${i} ${lip(i)}`);
  for (const i of [...MID.philtrum, ...MID.chin, D.landmarks.noseTip, D.landmarks.chin]) assert.ok(lip(i) < 0.01, `off them: ${i} ${lip(i)}`);
  // soft at the border: across the edge from the lip's last vertex to the skin's first, the mask falls through its middle
  for (const [a, b] of [MID.upperBorder, MID.lowerBorder]) {
    const at = (t) => ictLipOf(V[a] + (V[b] - V[a]) * t);
    assert.ok(at(0) > 0.99 && at(1) < 0.01, `${a} → ${b}`);
    assert.ok(Math.abs(at(0.5) - 0.5) < 0.01 && at(0.35) > 0.6 && at(0.35) < 0.99 && at(0.65) < 0.4 && at(0.65) > 0.01, `soft: ${at(0.35)} ${at(0.5)} ${at(0.65)}`);
  }
  // the eyes, teeth, lashes never reached: off
  const eye = D.parts.find((p) => p.name === 'eyeL'), teeth = D.parts.find((p) => p.name === 'teeth');
  assert.equal(V[eye.s], ICT_LIP_OUTLINE.far);
  assert.equal(V[teeth.s], ICT_LIP_OUTLINE.far);
});

test('the outline its own: the lower lip covered to its border (the ellipse stopped short of it), the upper lip\'s cupid\'s bow as its loops have it', () => {
  const P = D.pos;
  // (the old ellipse, the sliders at 0, on the ICT head's rest: garment.js before WP-LIPS3)
  const ellipse = (i) => {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], yy = y + 0.0528, q = [(x * FACE_RULES.ictLips.widthK) / 0.0215, yy / (yy > 0 ? 0.0064 : 0.0082)];
    return (z >= 0.07 ? 1 : 0) * (1 - Math.min(1, Math.max(0, (Math.hypot(...q) - 0.8) / 0.2)));
  };
  assert.ok(ellipse(5945) < 0.5 && lip(5945) > 0.99, `the lower lip's fullest point: the ellipse ${ellipse(5945).toFixed(2)}, the outline ${lip(5945)}`);
  // the upper border higher over the bow's peaks than at its dip (the vertices of the lips' last loop on the upper lip)
  let peak = -1, dip = 1;
  for (let i = 0; i < D.n; i++) {
    if (Math.abs(V[i] + 0.5) > 1e-4 || P[i * 3 + 1] < -0.05) continue;
    const ax = Math.abs(P[i * 3]), y = P[i * 3 + 1];
    if (ax < 0.001) dip = Math.min(dip, y);
    if (ax > 0.006 && ax < 0.008) peak = Math.max(peak, y);
  }
  assert.ok(peak > dip + 0.0002, `the bow: its peaks ${(peak * 1000).toFixed(1)} mm over its dip ${(dip * 1000).toFixed(1)} mm`);
});

test('baked into the head\'s aG.y (no new attribute: the WebGPU vertex buffers as they were), carried by the mouth as it opens', () => {
  const H = new IctHead(D, { BI }), g = H.geometry;
  const G = g.getAttribute('aG').array, p = g.getAttribute('position').array, R = g.getAttribute('aRest').array;
  for (let i = 0; i < D.n; i += 97) assert.equal(G[i * 2 + 1], V[i]);
  assert.equal(G[0], 3.25);
  assert.equal(g.getAttribute('aLip'), undefined);
  H.pose({ A: [1, 0, 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 0], T: [0, 0, 0, 0], R: [0, 0, 0, 0] });
  // the lower lip's middle went down with the jaw and its mask with it (the vertex's own); the upper lip's stayed
  const down = (i) => R[i * 3 + 1] - p[i * 3 + 1];
  for (const i of MID.lower) assert.ok(down(i) > 0.004 && lip(i) > 0.99, `the lower lip ${i}: ${(down(i) * 1000).toFixed(1)} mm down, the mask ${lip(i)}`);
  for (const i of MID.upper) assert.ok(down(i) < down(MID.lower[1]) * 0.5, `the upper lip ${i}`);
  assert.equal(g.getAttribute('aG').array[MID.lower[1] * 2 + 1], V[MID.lower[1]], 'the mask unchanged by the pose');
  H.dispose();
});

test('WebGL\'s GLSL and the WGSL both read it: the lips\' mask and their lines\' place across a lip from aG.y on the ICT head', async () => {
  const { GARMENT_FRAG_FN, ICT_LIP_GLSL } = await import('../src/operator/garment.js');
  const { MK_LIP_TEX } = await import('../src/operator/faceMakeup.js');
  const s = ICT_LIP_OUTLINE.soft.toFixed(4).replace(/0+$/, '');
  assert.ok(ICT_LIP_GLSL.includes(`smoothstep(-${s},${s},vG.y)`), ICT_LIP_GLSL);
  assert.ok(GARMENT_FRAG_FN.includes(`float lip=${ICT_LIP_GLSL}step(.07,h.z)`), 'skinSurf: the ICT head\'s outline, the sculpted head\'s ellipse');
  assert.match(MK_LIP_TEX, /float ay=vG\.x>3\.1\?clamp\(1\.\+vG\.y\/6\.0,0\.,1\.\):abs\(lq\.y\)/);
  // the WebGPU port compiled on the head's material: its outline's own variable in the WGSL, from aG
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const { nodeMaterialFor } = await import('../src/render/tslMaterials.js');
  const { pbrContext } = await import('../src/render/pbr.js');
  const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  R._bindings = undefined;
  R.hasFeature = () => false;
  const head = makeOperatorHeadMaterial(makeOperatorMaterial());
  const geo = new THREE.BoxGeometry();
  const n = geo.attributes.position.count;
  for (const [k, c] of [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * c), c));
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  let fs;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
  scene.add(light);
  try {
    const m = nodeMaterialFor(head, { ctx: pbrContext(16), fill() {}, wantAll() {} });
    const obj = new THREE.Mesh(geo, m);
    scene.add(obj);
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = scene;
    b.camera = cam;
    b.material = m;
    b.lightsNode = R.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    fs = b.fragmentShader;
  } finally {
    console.error = oe;
    console.warn = ow;
  }
  assert.deepEqual(errors, []);
  assert.match(fs, /tsl_lipOutline/, 'the outline in the WGSL');
  assert.match(fs, /tsl_lip\b/);
});
