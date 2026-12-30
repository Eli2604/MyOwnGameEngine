// The figure's programs cheaper to compile (WP-SHADERCOST, plan round 260): the lead's probe on ANGLE/D3D11 (a Radeon 780M,
// a cold shader cache) had /?scenario=pasture frozen ~90 s on its first load, 89 s in three's first query of the figure's
// program. His kit (rifle, magazine, carbine, helmet, pack) hung on his bones as plain meshes drawn with his own material:
// his whole program a second time, unskinned. Here both are built without a GPU (test/helpers/glStandIn.mjs) as a scene
// lights them (its sun shadowed, its sky), and what D3D's compiler spends its time on counted (test/helpers/programStats.mjs):
// the kit's program his surface's kit ids alone (operator/shader.js makeOperatorKitMaterial), none of the skin, the face, the
// eyes, the garments or the camouflage reached from its main(), a fraction of his body's; every loop's bound a constant or a
// uniform the compiler keeps as one loop; the figure's kit meshes drawn with it; the warm-up's figure kept till its programs
// are in (render/enemies.js holdWarm); ?shaderStats=1's log (render/shaderStats.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { programStats, statsLine } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import '../src/render/lightLoops.js';
import '../src/render/caustics.js';

const K = RULES.kit;
const { makeOperatorMaterial, makeOperatorKitMaterial, KIT_IDS } = await import('../src/operator/shader.js');

/** A box with the figure's attributes (aId, aUV, aAO), skinned (one bone) or not. */
function figureMesh(material, skinned) {
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count;
  for (const [k, s] of [['aId', 1], ['aUV', 2], ['aAO', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
  if (!skinned) return new THREE.Mesh(g, material);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, material);
  m.add(bone);
  m.bind(new THREE.Skeleton([bone]));
  return m;
}

/** His body's program (skinned) and his kit's (a plain mesh, as the game hangs it), as a scene lights them: { body, kit } each { vertex, fragment } (the active texts). */
async function figurePrograms() {
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const base = makeOperatorMaterial(), kit = makeOperatorKitMaterial(base);
  const S = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  const out = {};
  for (const [k, mesh] of [['body', figureMesh(base, true)], ['kit', figureMesh(kit, false)]]) {
    S.add(mesh);
    const n = sources.length;
    r.compile(S, new THREE.PerspectiveCamera());
    const v = sources.slice(n).find((s) => s.type === 'vertex'), f = sources.slice(n).find((s) => s.type === 'fragment');
    assert.ok(v && f, `${k}: a program compiled`);
    out[k] = { vertex: preprocess(v.src), fragment: preprocess(f.src), raw: f.src.length + v.src.length };
    S.remove(mesh);
  }
  // (the materials under their own names: `kit` is the kit's program's texts)
  return { ...out, baseMat: base, kitMat: kit };
}

/** Every for loop's [variable, bound] in a text. */
function loopBounds(text) {
  const out = [];
  for (const m of text.matchAll(/\bfor\s*\(\s*(?:int\s+)?(\w+)\s*=[^;]*;\s*\1\s*(<=?|>=?|!=)\s*([^;]+);/g)) out.push([m[1], m[3].trim()]);
  return out;
}

test("his kit's program: the kit's ids alone, none of the skin, face, eyes, garments or camouflage reached, a fraction of his body's", async () => {
  const P = await figurePrograms();
  const bf = programStats(P.body.fragment), kf = programStats(P.kit.fragment);
  const bv = programStats(P.body.vertex), kv = programStats(P.kit.vertex);
  console.log(`# body fragment: ${statsLine(bf)}`);
  console.log(`# kit fragment: ${statsLine(kf)}`);
  console.log(`# body vertex inlined ${bv.inlined}, kit vertex inlined ${kv.inlined}`);
  assert.ok(kf.inlined <= K.maxInlinedShare * bf.inlined, `the kit's fragment inlined ${kf.inlined} > ${K.maxInlinedShare} × his body's ${bf.inlined}`);
  assert.ok(kv.inlined <= K.maxVertexInlinedShare * bv.inlined, `the kit's vertex inlined ${kv.inlined} > ${K.maxVertexInlinedShare} × his body's ${bv.inlined}`);
  assert.ok(kf.loops < bf.loops / 2 && kf.ifs < bf.ifs / 2, `its loops ${kf.loops} (body ${bf.loops}), ifs ${kf.ifs} (body ${bf.ifs})`);
  for (const n of K.skinOnly) {
    assert.ok((bf.perFunction.get(n)?.uses ?? 0) > 0, `${n}: in his body's program`);
    assert.equal(kf.perFunction.get(n)?.uses ?? 0, 0, `${n}: not reached in his kit's`);
  }
  // (the skin's light, its SSS mask and the red's normal not in it: three's own light, sSSS 0 off the skin)
  assert.doesNotMatch(P.kit.fragment, /a6PreInt\(sl0,sl\)|bool a6Two=|gl_FragColor\.a=a6F|sN0=bumpN/);
  assert.match(P.body.fragment, /a6PreInt\(sl0,sl\)/);
  // (its surface's branches: each kit id's, no skin's, beard's, hair's or camouflage's)
  const surf = P.kit.fragment.slice(P.kit.fragment.indexOf('void surf(){'), P.kit.fragment.indexOf('void main()'));
  for (const id of KIT_IDS) assert.match(surf, new RegExp(`\\bid==${id}\\b`), `id ${id}'s branch`);
  for (const id of [0, 1, 2, 4, 8, 9, 11, 19]) assert.doesNotMatch(surf, new RegExp(`if\\(id==${id}(\\|\\|id==\\d+)*\\)\\{`), `no branch of id ${id}`);
  // (his weather, the mud, the hit flash and the lens's reflection as his)
  for (const s of ['wxSurf(vObj,', 'if(uMud.x+uMud.y+uMud.z>0.)', 'uHit*.5', 'int(vId+.5)==7&&uClay<.5']) assert.ok(P.kit.fragment.includes(s), s);
  // (the varyings its fragment reads all written by its vertex stage)
  // (WP-GPUNECKHAIR: vNk, the neck's creases' share from the vertex stage)
  for (const v of ['vId', 'vUV', 'vObj', 'vAO', 'vSk', 'vG', 'vCurv', 'vNk']) {
    assert.match(P.kit.fragment, new RegExp(`varying [^;]*\\b${v}\\b`), `${v} declared`);
    assert.match(P.kit.vertex, new RegExp(`\\b${v}=`), `${v} written`);
  }
});

test("every loop's bound in both programs a constant or a uniform int (one loop for D3D, not one copy an iteration of a varying count)", async () => {
  const P = await figurePrograms();
  for (const k of ['body', 'kit']) {
    const text = P[k].fragment;
    const uniforms = new Set([...text.matchAll(/\buniform\s+int\s+(\w+)/g)].map((m) => m[1]));
    const bounds = loopBounds(text);
    assert.ok(bounds.length > 0, `${k}: its loops found`);
    for (const [v, b] of bounds) {
      const ids = (b.match(/[A-Za-z_]\w*/g) ?? []).filter((x) => x !== v);
      for (const id of ids) assert.ok(uniforms.has(id), `${k}: the loop over ${v} < ${b}: ${id} is neither a constant nor a uniform int`);
    }
  }
  // (his scars, wounds and bruises: one loop bounded by uOpN, WP-SHADERCOST; its four were copied out on D3D)
  assert.match(P.body.fragment, /for\(int i=0;i<uOpN;i\+\+\)\{if\(float\(i\)>=uSkM\.x\)break;/);
});

test("his kit's material: his uniforms (one hit flash, mud, weather, stand-in), a program of its own, its ids all of the kit's sculpt", async () => {
  const { OP_IDS } = await import('../src/operator/wornGear.js');
  const base = makeOperatorMaterial(), kit = makeOperatorKitMaterial(base);
  assert.equal(kit.type, base.type, 'his material\'s own kind (no new hand-made material)');
  assert.notEqual(kit.customProgramCacheKey(), base.customProgramCacheKey(), 'its own program');
  for (const k of ['U', 'uHit', 'uMud', 'uCloth', 'standIn', 'uSkM']) assert.equal(kit.userData[k], base.userData[k], `${k} his own`);
  assert.equal(kit.sheen, base.sheen);
  assert.equal(kit.name, 'operator:kit');
  // (the kit's sculpt, operator/sculpt.js: the ids its functions give their parts, every one of them in KIT_IDS)
  const src = readFileSync(new URL('../src/operator/sculpt.js', import.meta.url), 'utf8');
  const ids = new Set();
  for (const fn of ['gPack', 'gHelmet', 'gStock', 'gReceiver', 'gFront', 'gMag']) {
    const i = src.indexOf(`function ${fn}(`);
    assert.ok(i >= 0, fn);
    const body = src.slice(i, src.indexOf('\nfunction ', i + 10));
    for (const m of body.matchAll(/\b([US])\(/g)) {
      // (U(d, id) and S(d, id, k): the call's second argument at its top level)
      let d = 0, args = [''], j = m.index + 2;
      for (; j < body.length; j++) {
        const c = body[j];
        if (c === '(') d++;
        else if (c === ')' && d-- === 0) break;
        if (c === ',' && d === 0) args.push('');
        else args[args.length - 1] += c;
      }
      if (/^\d+$/.test(args[1]?.trim() ?? '')) ids.add(+args[1]);
    }
  }
  assert.ok(ids.size >= 6, `the kit's ids found: ${[...ids]}`);
  for (const id of ids) assert.ok(KIT_IDS.includes(id), `id ${id} of the kit's sculpt in KIT_IDS`);
  // (the helmet's and the pack's library files, operator/wornGear.js: a region per id of his shader)
  for (const [part, R] of Object.entries(OP_IDS)) for (const id of Object.keys(R)) assert.ok(KIT_IDS.includes(+id), `${part}'s file: id ${id} in KIT_IDS`);
});

test("his rifle, magazine, carbine, helmet and pack drawn with his kit's material, his body with his own; both disposed with him", async () => {
  const { OperatorFigure, operatorClips, weaponKit, solve, pose0 } = await import('../src/operator/rig.js');
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null,
    drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  for (const rigidSkin of [false, true]) {
    const f = new OperatorFigure(A, { rigidSkin });
    assert.ok(f.kitMat && f.kitMat !== f.mat && f.kitMat.userData.kit);
    const { rifle, mag, helmet, pack, secondary, person, carrier } = f.parts;
    for (const [n, o] of Object.entries({ rifle, mag, secondary })) assert.equal(o.material, f.kitMat, `${n}: the kit's material (rigidSkin ${rigidSkin})`);
    for (const [n, g] of Object.entries({ helmet, pack })) assert.ok(g.children.some((c) => c.material === f.kitMat), `${n}: the kit's material`);
    assert.ok(!person.children.some((c) => c.material === f.kitMat), 'his body not the kit\'s');
    assert.equal(carrier.material, f.mat, 'his plate carrier (skinned over his shirt) his own');
    let gone = 0;
    f.kitMat.addEventListener('dispose', () => gone++);
    f.dispose();
    assert.equal(gone, 1, 'the kit\'s material disposed with him');
  }
});

test("the warm-up's figure kept till its programs are in, then disposed (render/enemies.js holdWarm)", async () => {
  const { EnemyRenderer } = await import('../src/render/enemies.js');
  const m = new THREE.MeshStandardMaterial();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
  let disposed = 0, ready = false;
  const f = { group, dispose: () => disposed++ };
  EnemyRenderer.prototype.holdWarm.call({ programReady: (x) => (assert.equal(x, m), ready) }, f);
  assert.equal(disposed, 0, 'held while its program compiles');
  ready = true;
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(disposed, 1, 'disposed once it is in');
  // (nothing to poll: disposed at once, as before)
  EnemyRenderer.prototype.holdWarm.call({}, f);
  assert.equal(disposed, 2);
  assert.ok(RULES.warmUp.holdMs >= 60000, 'held long enough for D3D\'s slowest');
  const src = readFileSync(new URL('../src/render/enemies.js', import.meta.url), 'utf8');
  assert.match(src, /this\.holdWarm\(f\);/);
  assert.doesNotMatch(src, /setTimeout\(r, this\.precompileWait \?\? 4000\)\)\]\);\r?\n\s*f\.dispose\(\);/, 'not disposed straight after the stand-in');
});

test('?shaderStats=1: each program\'s name, sizes and compile time logged; the page\'s wait on its first query timed', async () => {
  const { shaderStatsOn, installShaderStats, programLabel } = await import('../src/render/shaderStats.js');
  assert.equal(shaderStatsOn('?scenario=pasture&shaderStats=1'), true);
  assert.equal(shaderStatsOn('?shaderStats=0'), false);
  assert.equal(shaderStatsOn(''), false);
  assert.equal(programLabel({ name: 'operator:kit', cacheKey: '' }), 'operator:kit');
  assert.equal(programLabel({ name: '', cacheKey: 'x,y,operator-kit-v1|shader:39:abc,z' }), 'operator-kit-v1');
  assert.equal(programLabel({ name: '', cacheKey: 'x,|pbr:bark:12ab,z' }), 'pbr:bark');
  const { gl } = glStandIn({ extensions: ['EXT_color_buffer_float', 'KHR_parallel_shader_compile'] });
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  const lines = [];
  let t = 0;
  const S = installShaderStats(r, { log: (s) => lines.push(s), now: () => (t += 5), pollMs: 1e6 });
  try {
    assert.ok(S && S.parallel, 'installed; the background compile seen');
    assert.match(lines[0], /KHR_parallel_shader_compile yes/);
    const base = makeOperatorMaterial(), kit = makeOperatorKitMaterial(base);
    const scene = new THREE.Scene();
    scene.add(new THREE.DirectionalLight(), figureMesh(base, true), figureMesh(kit, false));
    r.compile(scene, new THREE.PerspectiveCamera());
    S.tick();
    const names = S.rows.map((x) => x.name);
    assert.ok(names.includes('operator') && names.includes('operator:kit'), `the figure's two programs logged: ${names}`);
    const body = S.rows.find((x) => x.name === 'operator'), kitRow = S.rows.find((x) => x.name === 'operator:kit');
    assert.ok(body.fragment > kitRow.fragment && body.vertex > kitRow.vertex && kitRow.fragment > 0, 'their sizes');
    assert.ok(body.ms >= 0 && Number.isFinite(body.waited));
    assert.ok(lines.some((s) => /\[shaderStats\] operator:kit: vertex \d+ \+ fragment \d+ chars, compiled in \d+ ms/.test(s)));
    assert.equal(S.table()[0].ms >= S.table().at(-1).ms, true, 'the table slowest first');
  } finally {
    S?.uninstall();
  }
});
