// The figure's programs by their parts (WP-OPCOMPILE3, plan round 500, FEAT-337): after WP-OPCOMPILE2 the lead's cold compile on
// ANGLE/D3D11 (a Radeon 780M) on the pasture: operator 198 s, operator:near 95 s, operator:far 74 s, the page not answering
// ~30-40 s. Built without a GPU as the pasture lights them on the high tier (test/helpers/figurePrograms.mjs: the sun and its
// near cascades, the light rig's 12 point and 8 spot lights, the sky, the probes, the fog) and counted as FXC compiles them
// (every call written out; every loop of a number count written out its turns): the light rig's and the shadows' code was a
// third of each program. Here: every light's RE_Direct one call (render/lightLoops.js oneLightLoop), the shadows' lookups each
// once (operator/shader.js figureShadows, render/shadowCascades.js cascadeOnce), the figure's own loops and the probes' kept
// loops (render/shaderPatch.js uniformBounds), the same lights and reads in the same order (the same pixels); the budgets
// (src/files/rules/shaderCompile.json pasture); the scenes' precompile on the near program (operator/rig.js operatorStub);
// ?shaderStats=1 naming the draw buffers of a program's first draws (render/shaderStats.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { figurePrograms, chunkReport, unrolledSize, constantTrips } from './helpers/figurePrograms.mjs';
import { preprocess } from './helpers/glStandIn.mjs';
import { programStats, statsLine } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import { oneLightLoop, oneDirectCall } from '../src/render/lightLoops.js';
import { cascadeOnce, NearCascades } from '../src/render/shadowCascades.js';
import { uniformBounds } from '../src/render/shaderPatch.js';
import { figureShadows } from '../src/operator/shader.js';

const P = RULES.pasture;
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const PROGS = figurePrograms({ lights: 'pasture' });

test("the pasture's figure programs: under the rules' budgets, the lighting model once, no gradient under a loop", () => {
  for (const k of ['close', 'near', 'far', 'kit']) {
    const R = chunkReport(PROGS[k].fragment, 8);
    console.log(`# ${k} fragment: ${statsLine(R.stats)}, unrolled ${R.unrolled}; biggest: ${R.rows.map((r) => `${r.name} ${r.share}`).join(', ')}`);
    assert.ok(R.stats.inlined <= P[k].maxInlined, `${k}: inlined ${R.stats.inlined} > ${P[k].maxInlined}`);
    assert.ok(R.unrolled <= P[k].maxUnrolled, `${k}: unrolled ${R.unrolled} > ${P[k].maxUnrolled}`);
    assert.ok((R.stats.perFunction.get('RE_Direct_Physical')?.uses ?? 0) <= P.maxRE, `${k}: RE_Direct ${R.stats.perFunction.get('RE_Direct_Physical')?.uses}`);
    assert.equal(R.stats.gradientLoops, 0, `${k}: a gradient under a loop:\n${R.stats.gradientLoopsAt.join('\n')}`);
    // (the one if round a gradient three's own, as before WP-OPCOMPILE3)
    assert.ok(R.stats.gradientIfs <= 1, `${k}: ${R.stats.gradientIfs} ifs round a gradient`);
    // (the far map, the cascades: each lookup once in the cascades' function)
    const t = PROGS[k].fragment, c = t.indexOf('float cascadeShadow('), body = t.slice(c, t.indexOf('\n\t}', c));
    assert.ok(c > 0, `${k}: the cascades' lookup in it`);
    assert.equal((body.match(/\bgetShadow\(/g) ?? []).length, 1, `${k}: the far map read once`);
    assert.equal((body.match(/\bcsmShadow\(/g) ?? []).length, 1, `${k}: a cascade read once`);
    assert.doesNotMatch(body, /\bbreak\b|\bcontinue\b/, `${k}: no break or continue round a read (WP-SHADOWS' GPU check)`);
    // (three's five PCF taps a loop; the sun lights' block (the near cascades' black sun) gone)
    assert.match(t, /for \( int opT = 0; opT < 5 \+ uLightLoop0; opT \+\+ \) shadow \+= textureLod\( shadowMap,/);
    assert.doesNotMatch(t, /getSunLightInfo\( sunLight, directLight \)/, `${k}: no sun lights' block`);
  }
  console.log('# before WP-OPCOMPILE3 (inlined / unrolled): close 161 597 / 244 428, near 137 513 / 171 996, far 94 540 / 121 822, kit 76 124 / 102 578');
});

/** The installed lights chunk preprocessed for a program with np point, ns spot (shadowed: sps), nd directional lights. */
function lightsFor(chunk, { np, ns, sps = 0, nd }) {
  const head = `#define NUM_POINT_LIGHTS ${np}\n#define NUM_SPOT_LIGHTS ${ns}\n#define NUM_SPOT_LIGHT_MAPS 0\n#define NUM_SPOT_LIGHT_SHADOWS ${sps}\n#define NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS 0\n#define NUM_DIR_LIGHTS ${nd}\n#define NUM_SUN_LIGHTS 1\n#define NUM_RECT_AREA_LIGHTS 0\n#define NUM_HEMI_LIGHTS 0\n#define NUM_POINT_LIGHT_SHADOWS 0\n#define NUM_DIR_LIGHT_SHADOWS 0\n#define NUM_SUN_LIGHT_SHADOWS 0\n#define USE_SHADOWMAP\n#define RE_Direct RE_Direct_Physical\n#define OPAQUE\n`;
  return preprocess(head + chunk);
}

/**
 * The lights' text run as JavaScript: each light a token, its info copied into directLight, RE_Direct recording the light it is
 * given; the order the lighting model sees them in.
 */
function runLights(text, { np, ns, nd }) {
  const body = text
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n')
    .replace(/\bNUM_POINT_LIGHTS\b/g, np)
    .replace(/\bNUM_SPOT_LIGHTS\b/g, ns)
    .replace(/\bOP_NS\b/g, ns)
    .replace(/\bNUM_SUN_LIGHTS\b/g, 1)
    .replace(/\bNUM_DIR_LIGHTS\b/g, nd)
    .replace(/\bNUM_\w+\b/g, 0)
    .replace(/\buLightLoop0\b/g, '0')
    .replace(/\b(?:PointLight|SpotLight|DirectionalLight|IncidentLight|SunLight|int|float|vec3|bool|SpotLightShadow|DirectionalLightShadow)\s+(?=[a-zA-Z_])/g, 'var ')
    .replace(/\bIncidentLight\b/g, 'var')
    .replace(/\)\.xyz\b/g, ')');
  const calls = [];
  const fn = new Function(
    'S',
    `with (S) {\n${body}\n}`,
  );
  const S = {
    pointLights: Array.from({ length: np }, (_, i) => ({ who: `p${i}` })),
    spotLights: Array.from({ length: ns }, (_, i) => ({ who: `s${i}` })),
    directionalLights: Array.from({ length: nd }, (_, i) => ({ who: `d${i}` })),
    directLight: { who: null, color: 1, visible: true },
    getPointLightInfo: (l, p, d) => Object.assign(d, { who: l.who, color: 1 }),
    getSpotLightInfo: (l, p, d) => Object.assign(d, { who: l.who, color: 1 }),
    getDirectionalLightInfo: (l, d) => Object.assign(d, { who: l.who, color: 1 }),
    RE_Direct_Physical: (d) => calls.push(d.who),
    RE_Direct: (d) => calls.push(d.who),
    sunLights: [{ who: 'sun' }],
    getSunLightInfo: (l, d) => Object.assign(d, { who: l.who, color: 0 }),
    dot: (a) => a,
    vec3: () => 0,
    vec4: () => 0,
    vViewPosition: 0,
    normal: 0,
    isOrthographic: false,
    caUnder: () => 1,
    caAbove: () => 1,
    PL_SHADOW: () => 1,
    SL_SHADOW: () => 1,
    receiveShadow: false,
    geometryPosition: 0,
    geometryNormal: 0,
    geometryViewDir: 0,
    geometryClearcoatNormal: 0,
    material: 0,
    reflectedLight: 0,
    viewMatrix: [0, 0, 0, 0],
    caR: { who: 'caR' },
    opN: 0,
    ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`opL${i}`, null])),
    normalize: () => 0,
  };
  S.opPut = (L) => {
    const k = S.opN;
    S[`opL${k}`] = { ...L };
    S.opN = k + 1;
  };
  try {
    fn(S);
  } catch (e) {
    throw new Error(`${e.message}\n${body}`);
  }
  return calls;
}

test("every light's RE_Direct one call in one loop: the same lights in the same order (render/lightLoops.js oneLightLoop)", () => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const one = oneLightLoop(chunk, 1, 1);
  // (the point and spot lights' own loops gone, their shadows' pre-pass kept; no sun lights' block; one RE_Direct in all)
  assert.ok(!one.includes('for ( int i = 0; i < NUM_POINT_LIGHTS + uLightLoop0; i ++ )'));
  assert.ok(!one.includes('for ( int i = 0; i < NUM_SPOT_LIGHTS + uLightLoop0; i ++ )'));
  assert.ok(one.includes('slShadow[ i ] = ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ]'), "the spot lights' shadows still first");
  assert.ok(!one.includes('getSunLightInfo'), "no sun lights' block");
  const rd = lightsFor(one, { np: 12, ns: 8, sps: 3, nd: 1 }).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.equal((rd.match(/\bRE_Direct\(/g) ?? []).length, 1, 'one RE_Direct (three\'s own spot block for light maps aside)');
  assert.match(one, /if\(opQ<NUM_POINT_LIGHTS\)\{pointLight=pointLights\[opQ\];getPointLightInfo\(pointLight,geometryPosition,directLight\);directLight\.color\*=PL_SHADOW\(opQ\);\}else/);
  // (the rest of the chunk as it was)
  assert.equal(one.slice(one.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )')), chunk.slice(chunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )')));
  // (run: the lights the model sees, in order: the point lights', the spot lights', the directional light's and the caustics' mirrored
  // sun's, as three's chunk with WP-OPCOMPILE2's oneDirectCall had them)
  for (const [np, ns, nd] of [[3, 2, 1], [0, 2, 1], [3, 0, 1], [0, 0, 2], [12, 8, 1]]) {
    const was = runLights(lightsFor(oneDirectCall(chunk, 1 + 2 * nd), { np, ns, nd }), { np, ns, nd });
    const now = runLights(lightsFor(oneLightLoop(chunk, nd, 1), { np, ns, nd }), { np, ns, nd });
    assert.deepEqual(now, was, `${np} point, ${ns} spot, ${nd} directional`);
    assert.equal(now.length, np + ns + 2 * nd);
  }
  // (anchors missing: oneDirectCall's)
  assert.equal(oneLightLoop('no lights here', 1, 1), oneDirectCall('no lights here', 3));
});

// (the cascades' lookup, before and after cascadeOnce, as JavaScript: csm(i) a cascade's read, G the far map's; w the cascades' weights)
function cascadeWas(k, on, w, N) {
  const reads = [];
  const G = () => (reads.push('G'), 'G');
  const csm = (i, pcss) => (reads.push(`c${i}${pcss ? 'p' : ''}`), `c${i}${pcss ? 'p' : ''}`);
  if (k !== 0 || !on) return { v: G(), reads };
  let sel = N, ws = 0;
  for (let i = N - 1; i >= 0; i--) if (w[i] > 0) (sel = i), (ws = w[i]);
  if (sel === N) return { v: G(), reads };
  const s = csm(sel, sel === 0);
  if (ws >= 1) return { v: s, reads };
  const w2 = sel + 1 < N ? w[sel + 1] : 0;
  const s2 = w2 > 0 ? csm(sel + 1, false) : G();
  return { v: `mix(${s2},${s},${ws})`, reads };
}
function cascadeNow(k, on, w, N) {
  const reads = [];
  let sel = N, ws = 0;
  if (k === 0 && on) for (let i = N - 1; i >= 0; i--) if (w[i] > 0) (sel = i), (ws = w[i]);
  let w2 = 0;
  if (sel < N && ws < 1 && sel + 1 < N) w2 = w[sel + 1];
  let g = 1;
  if (sel === N || (ws < 1 && !(w2 > 0))) (reads.push('G'), (g = 'G'));
  if (sel === N) return { v: g, reads };
  let s = 1, s2 = g;
  const n = ws < 1 && w2 > 0 ? 2 : 1;
  for (let j = 0; j < n; j++) {
    const i = sel + j, v = `c${i}${i === 0 ? 'p' : ''}`;
    reads.push(v);
    if (j === 0) s = v;
    else s2 = v;
  }
  if (ws >= 1) return { v: s, reads };
  return { v: `mix(${s2},${s},${ws})`, reads };
}

test("the cascades' lookup each read once: the same value, the same reads (render/shadowCascades.js cascadeOnce)", () => {
  // (every case: k, on, each cascade's weight 0, between or 1)
  for (const N of [1, 2, 3])
    for (const k of [0, 1])
      for (const on of [true, false])
        for (let m = 0; m < 3 ** N; m++) {
          const w = Array.from({ length: N }, (_, i) => [0, 0.4, 1][Math.floor(m / 3 ** i) % 3]);
          const a = cascadeWas(k, on, w, N), b = cascadeNow(k, on, w, N);
          // (the same value from the same reads; the far map's read now before the cascades')
          assert.equal(b.v, a.v, `N ${N}, k ${k}, on ${on}, w ${w}`);
          assert.deepEqual([...b.reads].sort(), [...a.reads].sort(), `N ${N}, k ${k}, on ${on}, w ${w}: the reads`);
        }
  // (the text: the model above, its taps' loops bounded by the uniform, nothing else of the chunk changed)
  const pars = THREE.ShaderChunk.shadowmap_pars_fragment, once = cascadeOnce(pars);
  const fnAt = once.indexOf('float cascadeShadow('), fn = once.slice(fnAt, once.indexOf('#define DIR_SHADOW( k, map, ds, coord ) cascadeShadow', fnAt));
  assert.match(fn, /int n = \( ws < 1\.0 && w2 > 0\.0 \) \? 2 : 1;\s*for \( int j = 0; j < n; j \+\+ \)/);
  assert.match(fn, /if \( sel == SUN_LIGHT_CASCADES \|\| \( ws < 1\.0 && ! \( w2 > 0\.0 \) \) \) g = getShadow\(/);
  assert.match(fn, /for \( int i = SUN_LIGHT_CASCADES - 1; i >= uLightLoop0; i -- \)/);
  for (const m of once.slice(once.indexOf('float csmTap('), fnAt).matchAll(/for \( int k = 0; k < (\w+)/g)) assert.ok(/\d/.test(m[1]), 'a tap loop bounded');
  assert.equal((once.slice(once.indexOf('float csmTap('), fnAt).match(/k < \d+ \+ uLightLoop0/g) ?? []).length, (pars.slice(pars.indexOf('float csmTap('), pars.indexOf('float cascadeShadow(')).match(/for \( int k = 0; k < \d+; k \+\+ \)/g) ?? []).length);
  assert.equal(once.slice(0, once.indexOf('float csmTap(')), pars.slice(0, pars.indexOf('float csmTap(')));
  assert.equal(cascadeOnce('nothing'), 'nothing');
  // (three's five PCF taps: the same five reads, summed in order from 0, × .2)
  const fig = figureShadows(pars);
  assert.equal((fig.match(/for \( int opT = 0; opT < 5 \+ uLightLoop0; opT \+\+ \)/g) ?? []).length, 1);
  assert.equal(fig.split('vogelDiskSample( 0, 5, phi )').length, 1, 'the written-out taps gone');
});

test("the near cascades' sun is the engine's only sun light, and gives no light: its block left out of the figure's programs", () => {
  const NC = new NearCascades(2, 64);
  assert.equal(NC.isSunLight, true);
  assert.equal(NC.color.getHex(), 0);
  assert.equal(NC.intensity, 0);
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.js$/.test(e.name) && /isSunLight\s*=\s*true/.test(fs.readFileSync(p, 'utf8'))) hits.push(p);
    }
  };
  walk(fileURLToPath(new URL('../src', import.meta.url)).replace(/\\/g, '/'));
  assert.deepEqual(hits.map((p) => p.replace(/.*\/src\//, 'src/')), ['src/render/shadowCascades.js']);
  // (nothing sets its colour or intensity)
  for (const f of ['../src/render/view.js', '../src/render/shadowCascades.js']) assert.doesNotMatch(src(f), /nearCascades\.(?:color|intensity)\s*[.=]|this\.intensity\s*=\s*[^0]/);
});

test("loops of a number count kept loops (render/shaderPatch.js uniformBounds): the same turns; none left in the figure's own text", () => {
  const r = uniformBounds('for(int i=0;i<18;i++){a(i);} for(int k=0;k<54;k+=3)b; for(int i=2;i<=28;i++)c; for(int j=0;j<1;j++)d; for(int i=0;i<4;i++){x=sunShadowMap[i];}', 'uZ');
  assert.equal(r.text, 'for(int i=0;i<18+uZ;i++){a(i);} for(int k=0;k<54+uZ;k+=3)b; for(int i=2;i<=28+uZ;i++)c; for(int j=0;j<1;j++)d; for(int i=0;i<4;i++){x=sunShadowMap[i];}');
  assert.equal(r.count, 3);
  for (const [h, n] of [['for(int i=0;i<18;i++)', 18], ['for(int k=0;k<54;k+=3)', 18], ['for(int i=2;i<=28;i++)', 27], ['for( int k = 0; k < 8; k ++ )', 8]]) assert.equal(constantTrips(h), n, h);
  // (in the programs: the figure's own declarations and surface, and the probes' corners: no loop of a number count left)
  for (const k of ['close', 'near', 'far']) {
    const t = PROGS[k].fragment, a = t.indexOf('uniform int uOpN;'), s = t.indexOf('void surf(){', a);
    let d = 0, e = s;
    for (; e < t.length; e++) if (t[e] === '{') d++; else if (t[e] === '}' && --d === 0) break;
    const own = t.slice(a, e);
    const left = [...own.matchAll(/for\s*\([^;]*;[^;]*;[^)]*\)/g)].filter((m) => constantTrips(m[0]) > 1).map((m) => m[0]);
    assert.deepEqual(left, [], `${k}: loops FXC would unroll`);
    const pg = t.slice(t.indexOf('vec4 probeGISample('));
    assert.match(pg, /for\( int k = 0; k < 8\+uLightLoop0; k \+\+ \)|for\(int k=0;k<8\+uLightLoop0;k\+\+\)/, `${k}: the probes' corners a loop`);
    // (the unrolled size: what the loops' bodies come to written out)
    assert.ok(unrolledSize(t) - programStats(t).inlined < 4000, `${k}: ${unrolledSize(t) - programStats(t).inlined} characters of unrolled loops left`);
  }
});

test("the scenes' precompile on the near program (operator/rig.js operatorStub near), the close one compiled when someone comes close", async () => {
  const { operatorStub } = await import('../src/operator/rig.js');
  const g = operatorStub({ near: true });
  const meshes = [];
  g.traverse((o) => o.isMesh && meshes.push(o));
  const sk = meshes.find((o) => o.isSkinnedMesh), plain = meshes.find((o) => !o.isSkinnedMesh);
  assert.equal(sk.material.name, 'operator:near');
  assert.equal(plain.material.name, 'operator:kit');
  assert.equal(sk.material.userData.standIn, plain.material.userData.standIn, 'one stand-in (enemies.js compileLite)');
  assert.match(src('../src/render/enemies.js'), /operatorStub\(\{ near: true \}\)/);
  // (the game's figures start on the near program: enemies.js near: true)
  assert.match(src('../src/render/enemies.js'), /new OperatorFigure\(A, \{ zones: false, loadout: 'rifle', near: true \}\)/);
});

test('?shaderStats=1 names the draw buffers of a program\'s first draws (ANGLE compiles a pixel variant there)', async () => {
  const { installShaderStats } = await import('../src/render/shaderStats.js');
  const logs = [];
  let t = 0;
  const frames = [];
  const raf0 = globalThis.requestAnimationFrame, caf0 = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (f) => (frames.push(f), frames.length);
  globalThis.cancelAnimationFrame = () => {};
  const gl = {
    COLOR_ATTACHMENT0: 0x8ce0,
    NONE: 0,
    BACK: 0x405,
    READ_FRAMEBUFFER: 0x8ca8,
    FRAMEBUFFER: 0x8d40,
    shaderSource() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    getExtension: () => null,
    useProgram() {},
    bindFramebuffer() {},
    drawBuffers() {},
    drawElements() {},
  };
  const prog = {};
  const S = installShaderStats({ getContext: () => gl, info: { programs: [{ program: prog, name: 'operator:near' }] } }, { log: (m) => logs.push(m), now: () => t, storage: null, texts: null, pollMs: 1e9 });
  try {
    const frame = (ms) => ((t += ms), frames.shift()?.());
    frame(16);
    const fb = {};
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.useProgram(prog);
    gl.drawElements();
    frame(16);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT0 + 1, gl.NONE]);
    gl.drawElements();
    frame(900);
    assert.equal(S.stalls.length, 1);
    assert.match(logs.at(-1), /a frame of 900 ms after the first draw of: operator:near \[draw buffers 0,1,-, another set\]/);
    gl.drawElements();
    frame(900);
    assert.equal(S.stalls.length, 1, 'the same set again: no first draw');
  } finally {
    S.uninstall();
    globalThis.requestAnimationFrame = raf0;
    globalThis.cancelAnimationFrame = caf0;
  }
});
