// The garment's weave and weather on WebGPU (FEAT-332 A15 stage 3, WP-WGPU3E; docs/engine/rendering/renderer-core.md "The
// garments' weave and weather on WebGPU"): operator/clothFigure.js's 'clothFigure:157' fragment (the holes, the print, the fabric,
// the weather by region, the trace map, the relief, the specular AA, a sheer cloth's light) ported to TSL (render/tslCloth.js),
// and on the figure's material skinShader.js wxSurf and shader.js TATTOO_ART (render/tslWeather.js). Compiled to WGSL in node:
// within the limits with the aerial fog, derivatives and implicit taps only in uniform control flow, the GLSL's uniforms read,
// its literals held to its text, a hole's uniform reaching the cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { nodeMaterialFor, portOf } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { aerialFogNode } from '../src/render/tslAerial.js';
import { weatherRows, TRACE_ROWS } from '../src/render/tslWeather.js';
import { TR_CHART } from '../src/sim/traceMap.js';
import { packFor, vertexBuffersOf } from '../src/render/gpuVertexBuffers.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CLOTHFIG = src('operator/clothFigure.js'), TRACEFIG = src('operator/traceFig.js'), SKINSH = src('operator/skinShader.js'), SHADER = src('operator/shader.js');
const CLOTH = src('render/tslCloth.js'), WEATHER = src('render/tslWeather.js');
const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;

// The offline compiler (as test/webgpuUniformLimit.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
const FOG = aerialFogNode(() => new THREE.FogExp2(0xbcd0e0, 0.002));

function build(m, geo, skinned = false) {
  const n = nodeMaterialFor(m, ENV) ?? m;
  let obj;
  if (skinned) {
    const bones = [new THREE.Bone(), new THREE.Bone()];
    bones[0].add(bones[1]);
    obj = new THREE.SkinnedMesh(geo, n);
    obj.add(bones[0]);
    obj.bind(new THREE.Skeleton(bones));
  } else obj = new THREE.Mesh(geo, n);
  SCENE.add(obj);
  const warned = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => warned.push(a.join(' '));
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = FOG;
    b.build();
    const vstruct = b.vertexShader.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
    return { n, b, fs: b.fragmentShader, warned, obj, locations: (vstruct.match(/@location\(/g) ?? []).length, ub: uniformBuffersPerStage(b) };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
  }
}
const withAttrs = (geo, list) => {
  const n = geo.attributes.position.count;
  for (const [name, k] of list) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k));
  return geo;
};
const CLOTH_ATTRS = [['skinIndex', 4], ['skinWeight', 4], ['aCl', 4], ['aBind', 3], ['aWxR', 1], ['aSeam', 1], ['aStr', 3], ['aJig', 4], ['aPr', 3]];

/** Derivatives and implicit-gradient taps inside a branch or loop of the WGSL (WebGPU's uniformity rule): [lines]. */
function branchyDerivatives(fs) {
  const stack = [], bad = [];
  for (const l of fs.split('\n')) {
    const t = l.trim();
    if (/\b(dpdx|dpdy|fwidth|textureSample)\s*\(/.test(t) && !/textureSample(Level|Grad|Compare)/.test(t) && stack.some((k) => k === 'branch')) bad.push(t.slice(0, 120));
    const opens = (t.match(/\{/g) ?? []).length, closes = (t.match(/\}/g) ?? []).length;
    for (let i = 0; i < closes; i++) stack.pop();
    for (let i = 0; i < opens; i++) stack.push(/^(\} )?(if|else|for|loop|while|switch)\b|^\} else/.test(t) ? 'branch' : 'block');
  }
  return bad;
}

test('the garments compile to WGSL: each fabric, a sheer one and a print; within the limits with the aerial fog; uniform control flow', async () => {
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const cases = [
    { mat: 'cotton', col: '#884422', col2: '#224488', print: 'stripes' },
    { mat: 'wool', col: '#445566', col2: '#aa8844', print: 'camo' },
    { mat: 'leather', col: '#5a3a22' },
    { mat: 'canvas', col: '#8a8060', print: 'herringbone' },
    { mat: 'voile', col: '#eeeeee' },
    // (FEAT-408, WP-CLOTHMAT: the glitter's sequins and dust, a hair-like cloth's pile)
    { mat: 'glitter', col: '#c8a040' },
    { mat: 'mohair', col: '#b89a80' },
  ];
  for (const g of cases) {
    const m = clothMaterial(g);
    assert.equal(portOf(m).via, 'tsl:cloth', g.mat);
    const { n, b, fs, warned, ub, locations, obj } = build(m, withAttrs(new THREE.BoxGeometry(), CLOTH_ATTRS), true);
    const at = `${g.mat} ${g.print ?? ''}`;
    assert.deepEqual(warned.filter((w) => /TSL|Invalid|reserved|not found/.test(w)), [], `${at}: no TSL warnings`);
    for (const st of ['vertex', 'fragment']) assert.ok(ub[st] <= LIMIT, `${at}: ${ub[st]} uniform buffers in its ${st} stage`);
    assert.ok(ub.fragment <= LIMIT - 4, `${at}: room left in the fragment (${ub.fragment})`);
    assert.ok(locations <= 16, `${at}: ${locations} inter-stage locations`);
    assert.deepEqual(branchyDerivatives(fs), [], `${at}: derivatives and implicit taps in uniform control flow`);
    // the fabric's scan read through two bindings (its albedo and its normal), the trace map at its one level, a hole cut
    const taps = [...fs.matchAll(/textureSample\(\s*(\w+),/g)].map((x) => x[1]);
    assert.ok(new Set(taps).size >= 2, `${at}: the scan's two maps bound apart (${taps})`);
    assert.match(fs, /textureSampleLevel\(/, `${at}: the trace map`);
    assert.match(fs, /discard/, `${at}: the holes cut out`);
    assert.match(fs, /fn tsl_clN\b/, `${at}: clothFigure.js clN`);
    assert.match(fs, /fn tsl_trN\b/, `${at}: the trace map's uv`);
    assert.ok(n.normalNode && n.roughnessNode && n.opacityNode, `${at}: the relief, the roughness, the sheer light`);
    if (m.isMeshPhysicalMaterial && m.sheen > 0) assert.equal(n.useSheen, true, `${at}: the sheen by fabric`);
    // the vertex buffers (the guard packs the Float32 attributes the draw reads into one where over WebGPU's 8)
    const attrs = b.getAttributesArray();
    const plan = packFor(obj.geometry, attrs, obj, GPU_RULES.vertexBuffers.limit);
    assert.ok(vertexBuffersOf(attrs, obj.geometry, obj, (k) => plan?.attrs.get(k) ?? obj.geometry.getAttribute(k)).count <= GPU_RULES.vertexBuffers.limit, `${at}: vertex buffers`);
  }
});

test('the port reads the GLSL\'s uniforms (the garment material\'s userData.cloth)', async () => {
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const U = clothMaterial({ mat: 'cotton', col: '#884422' }).userData.cloth;
  const keys = new Set([...CLOTH.matchAll(/\bref\('(\w+)'/g), ...CLOTH.matchAll(/\['(\w+)', C\.\1, \d+\]/g)].map((x) => x[1]));
  for (const k of ['uFab', 'uFab2', 'uScan', 'uScM', 'uScF', 'uWr', 'uOpen', 'uSAA', 'uCol2', 'uPrint', 'uWx', 'uTrOn', 'uWxR', 'uWxS', 'uWxE', 'uHoA', 'uHoB', 'uHoN']) assert.ok(keys.has(k), `${k} read`);
  for (const k of keys) {
    assert.ok(U[k], `${k} on the material's uniforms`);
    assert.match(CLOTHFIG + TRACEFIG, new RegExp(`uniform [^;]*\\b${k}\\b`), `${k}: the GLSL's`);
  }
  // the arrays' lengths as the GLSL declares them
  for (const [k, n] of [['uWxR', 18], ['uWxS', 18], ['uWxE', 2], ['uHoA', 4], ['uHoB', 4], ['uHoN', 4]]) {
    assert.match(CLOTHFIG, new RegExp(`uniform vec4 ${k}\\[${n}\\]`), `${k}[${n}]`);
    assert.equal(U[k].value.length, n * 4, `${k}: ${n} vec4`);
  }
  for (const k of ['uScA', 'uScN', 'uTr']) assert.ok(CLOTH.includes(`C.${k}`), `${k}: its texture followed`);
  // the figure's weather and tattoos: the figure material's own
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const FU = makeOperatorMaterial().userData.U;
  for (const [k, g] of [['uWx', 'uWx'], ['uWxS', 'uWxS'], ['uWxE', 'uWxE'], ['tatP', 'uTatP'], ['tatN', 'uTatN'], ['tatTex', 'uTatTex'], ['uTr', 'uTr'], ['uTrOn', 'uTrOn']]) {
    assert.ok(FU[k], `the figure's ${k}`);
    assert.match(SHADER + SKINSH + TRACEFIG, new RegExp(`uniform [^;]*\\b${g}\\b`), `${k}: the GLSL's ${g}`);
  }
});

test('a hole\'s uniform reaches the cut: the rows follow uHoA, uHoB, uHoN; the chart holds TRACE_GLSL\'s numbers', async () => {
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const U = clothMaterial({ mat: 'cotton', col: '#884422' }).userData.cloth;
  const Wr = weatherRows([['uWxR', U.uWxR, 18], ['uWxS', U.uWxS, 18], ['uWxE', U.uWxE, 2], ['uHoA', U.uHoA, 4], ['uHoB', U.uHoB, 4], ['uHoN', U.uHoN, 4]]);
  U.uHoA.value.set([0.1, 1.2, 0.05, 0.004]);
  U.uHoB.value.set([0.12, 1.21, 0.05, 0]);
  U.uHoN.value.set([0, 0, 1, 0]);
  U.uWxR.value[4 * 3 + 2] = 0.8;
  Wr.node.fillRows();
  const rows = Wr.rows;
  const row = (i) => [rows[i].x, rows[i].y, rows[i].z, rows[i].w].map((x) => +x.toFixed(5));
  assert.deepEqual(row(Wr.at.uHoA), [0.1, 1.2, 0.05, 0.004]);
  assert.deepEqual(row(Wr.at.uHoB), [0.12, 1.21, 0.05, 0]);
  assert.deepEqual(row(Wr.at.uHoN), [0, 0, 1, 0]);
  assert.equal(row(Wr.at.uWxR + 3)[2], 0.8, 'region 3\'s snow');
  // the chart: TR_CHART's numbers at the GLSL's precision, 5 rows a region, after the parts
  assert.equal(Wr.at.chart, 18 + 18 + 2 + 12);
  assert.equal(TRACE_ROWS.length, TR_CHART.length * 20);
  const C = TR_CHART[7];
  assert.deepEqual(row(Wr.at.chart + 7 * 5 + 4), C.tile.map((x) => +(+x).toFixed(5)));
  assert.equal(row(Wr.at.chart + 7 * 5)[3], +C.L.toFixed(5));
  assert.equal(row(Wr.at.chart + 7 * 5 + 1)[3], +C.span.toFixed(2));
  // the cut: a slot whose half width is nought ends the list (the GLSL's break), the discard the cut's
  assert.match(CLOTH, /live\.mulAssign\(step\(1e-8, A\.w\)\)/);
  assert.match(CLOTH, /mask: out\.cut\.lessThan\(0\.5\)/);
});

/** The numbers written in a piece of code (a GLSL or JS block; comments out), as a set of their absolute values. */
const literals = (s) =>
  new Set([...s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?<![\w.])(\d+\.?\d*(?:e-?\d+)?|\.\d+(?:e-?\d+)?)/g)].map((x) => Math.abs(parseFloat(x[1]))));
const between = (s, a, b, what) => {
  const i = s.indexOf(a);
  assert.ok(i >= 0, `${what}: its start in the GLSL`);
  const j = s.indexOf(b, i + a.length);
  assert.ok(j > i, `${what}: its end in the GLSL`);
  return s.slice(i, j + b.length);
};
const block = (text, name) => {
  const a = `/* glsl:${name} */`, b = `/* /glsl:${name} */`;
  const i = text.indexOf(a), j = text.indexOf(b);
  assert.ok(i >= 0 && j > i, `the port's block ${name}`);
  return text.slice(i + a.length, j);
};

test('the literals: every number of each GLSL block in the port\'s block of the same name, nothing else there', () => {
  const GLSL = [
    [CLOTH, 'fabric', between(CLOTHFIG, 'float fabW(vec2 q,float fw,float sd,vec2 sg,float det){', ' return al;}', 'fabW')],
    [CLOTH, 'deriv', between(CLOTHFIG, ' fabD1=dFdx(vCl.xy);', 'float fabFw=max(length(fabD1),length(fabD2));', 'the derivatives')],
    [CLOTH, 'holes', between(CLOTHFIG, ' for(int i=0;i<4;i++){vec4 A=uHoA[i];', 'diffuseColor.rgb*=1.-.55*(1.-smoothstep(r,r+.7,d));}}', 'the holes')],
    [CLOTH, 'print', between(CLOTHFIG, ' {vec2 q=vCl.xy;float m=0.;int pr=int(uPrint+.5);', 'diffuseColor.rgb=mix(diffuseColor.rgb,uCol2,m);', 'the print')],
    [CLOTH, 'weather', between(CLOTHFIG, '  diffuseColor.rgb*=fabW(q,fabFw,fabSd,fabSg,uMatWx.y)', 'smoothstep(-.15,.35,vUp)));}', 'the weather')],
    [CLOTH, 'finish', between(CLOTHFIG, 'roughnessFactor=clamp(roughnessFactor*(1.-.55*clW.x)', 'diffuseColor.a*=1.-pow(min(.95,uOpen.x*(1.+.35*clW.x)),1./cs);}', 'the relief, specular AA, sheer')],
    [WEATHER, 'trace', between(TRACEFIG, 'float trH(vec2 p)', 'return max(a,b);}', 'TRACE_GLSL')],
    [WEATHER, 'wxSurf', between(SKINSH, 'void wxSurf(vec3 p,int id,float up){', 'sr=mix(sr,.95,g);}', 'wxSurf')],
    [WEATHER, 'tattooArt', between(SHADER, "const TATTOO_ART = '", "';", 'TATTOO_ART')],
  ];
  // (the port's own small numbers: a JS loop's bounds, 0.5 and 1 in its helpers, 2.2 the GLSL's lin)
  const OWN = new Set([0, 1, 2, 3, 0.5, 2.2]);
  for (const [text, name, g] of GLSL) {
    const G = literals(g), P = literals(block(text, name));
    const missing = [...G].filter((x) => !P.has(x) && !OWN.has(x));
    const extra = [...P].filter((x) => !G.has(x) && !OWN.has(x));
    assert.deepEqual(missing, [], `${name}: the GLSL's numbers not in the port`);
    assert.deepEqual(extra, [], `${name}: the port's numbers not in the GLSL`);
  }
});

test('the figure: the weather\'s masks and the tattoos by picture on the body\'s material compiled, within the limits; not on its stand-in', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const geo = () => withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]]);
  const B = build(body, geo());
  assert.deepEqual(B.warned.filter((w) => /TSL|Invalid|reserved/.test(w)), [], 'no TSL warnings');
  for (const st of ['vertex', 'fragment']) assert.ok(B.ub[st] <= LIMIT, `the body: ${B.ub[st]} uniform buffers in its ${st} stage`);
  assert.ok(B.ub.fragment <= 6, `the body's fragment: ${B.ub.fragment} (its weather, tattoos and chart joined in one array)`);
  // (WP-WGSLDERIV: by texture, as test/wgpu3f.test.js since WP-MAINMERGE: the tattoos' picture read four times; main's WP-SKINMAPS
  // detail map (render/tslSkin.js skinMap, three ways and its octaves) has its own reads by its gradients, another texture)
  const grads = {};
  for (const [, tex] of B.fs.matchAll(/textureSampleGrad\(\s*([A-Za-z_]\w*)/g)) grads[tex] = (grads[tex] ?? 0) + 1;
  assert.ok(Object.values(grads).includes(4), `the four tattoos' boxes, read with the bind point's gradients: ${JSON.stringify(grads)}`);
  assert.match(B.fs, /textureSampleLevel\(/, 'the trace map');
  assert.deepEqual(branchyDerivatives(B.fs), [], 'derivatives and implicit taps in uniform control flow');
  const S = build(body.userData.standIn, geo());
  // (WP-WGSLDERIV: the skin detail map's reads are in its TSL too, behind the close rung's switch; no texture read four times)
  const sGrads = {};
  for (const [, tex] of S.fs.matchAll(/textureSampleGrad\(\s*([A-Za-z_]\w*)/g)) sGrads[tex] = (sGrads[tex] ?? 0) + 1;
  assert.ok(!Object.values(sGrads).includes(4), `the stand-in: no tattoos by picture (as its GLSL): ${JSON.stringify(sGrads)}`);
  assert.deepEqual(branchyDerivatives(S.fs), [], 'the stand-in: derivatives and implicit taps in uniform control flow');
  for (const st of ['vertex', 'fragment']) assert.ok(S.ub[st] <= LIMIT, `the stand-in: ${S.ub[st]} in its ${st} stage`);
});

test('the rules: the garment\'s port lists what it has; the weather\'s masks and tattoos by picture no longer left on the body', () => {
  const P = GPU_RULES.ported.find((p) => p.patch === 'clothFigure:157');
  for (const w of ['holes', 'weave', 'scan', 'wrinkles', 'seam', 'water line', 'trace map', 'specular AA', 'sheer']) assert.ok(P.has.includes(w), w);
  const left = GPU_RULES.notPorted.map((x) => x.what).join(' | ');
  assert.ok(!/weave, seams, stitching/.test(left), 'the weave no longer left');
  assert.match(left, /the garment's vertex stage/);
});
