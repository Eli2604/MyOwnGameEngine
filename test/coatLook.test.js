import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { APE_BUILDS, buildNumbers, faceOf, BI } from '../src/render/apeAnatomy.js';
import { MONKEY_SPECIES, monkeyNumbers, monkeyFace } from '../src/render/monkeyAnatomy.js';
import { faceParts, LID_OPEN } from '../src/render/creatureSculpt.js';
import { coatMaterial, hairSheen, COAT_SHEEN, STRAND_SHADE } from '../src/render/apes.js';
import { fishFragment, FISH_LOOKS } from '../src/render/fishLook.js';

/**
 * How the apes' and the monkeys' coats and eyes look (render/apes.js coatMaterial; the eyes and lids:
 * render/creatureSculpt.js faceParts), and that the creatures' shaders put their values where the
 * material's chunks have declared them (a fish's metalness set before its chunk declared it: the
 * shader did not compile and no fish was drawn).
 */
// (the builds' numbers: their figures' variants, FEAT-200)
const BUILDS = Object.fromEntries(APE_BUILDS.map((b) => [b, buildNumbers(b)]));
const MONKEY_BUILDS = Object.fromEntries(MONKEY_SPECIES.map((b) => [b, monkeyNumbers(b)]));
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('a black coat takes the light: its albedo not crushed, a sheen over it, strands close in shade', () => {
  for (const [name, B] of Object.entries(BUILDS)) {
    const L = lum(B.coat);
    // (black hair sends back some 4..10% of the light; a coat under 3.5% reads as a hole in the scene)
    assert.ok(L >= 0.035 && L <= 0.12, `${name}: the coat's albedo ${L.toFixed(3)}`);
    const S = lum(hairSheen(B.coat));
    assert.ok(S >= 2 * L && S <= COAT_SHEEN.max, `${name}: its sheen ${S.toFixed(3)} over the coat's ${L.toFixed(3)}`);
    assert.ok(lum(B.skin) >= 0.02, `${name}: its skin not black (${lum(B.skin).toFixed(3)})`);
  }
  for (const [name, B] of Object.entries(MONKEY_BUILDS)) assert.ok(lum(B.back) >= 0.035 && lum(hairSheen(B.back)) <= COAT_SHEEN.max, name);
  // (each strand its own shade, but no salt and pepper: within ±35% of the coat's)
  assert.ok(STRAND_SHADE[0] >= 0.65 && STRAND_SHADE[1] <= 1.35, `the strands' shades ${STRAND_SHADE.map((v) => v.toFixed(2))}`);
  const m = coatMaterial(1234);
  assert.ok(m.isMeshPhysicalMaterial && m.sheen > 0, 'a physical material with a sheen');
  assert.ok(m.sheenRoughness >= 0.3 && m.sheenRoughness <= 0.8, 'a soft sheen');
});

/** The fragment shader with every chunk spelled out. */
function expand(src) {
  let s = src;
  for (let k = 0; k < 6 && s.includes('#include <'); k++) s = s.replace(/#include <(\w+)>/g, (_, n) => THREE.ShaderChunk[n] ?? '');
  return s;
}
/** The main() of a shader: each name assigned only after it is declared there (or as a global or uniform). */
function assertDeclared(frag, names, what) {
  const body = frag.slice(frag.indexOf('void main()'));
  const head = frag.slice(0, frag.indexOf('void main()'));
  for (const n of names) {
    const set = body.search(new RegExp(`(^|[^\\w.])${n}\\s*=[^=]`, 'm'));
    if (set < 0) continue;
    const decl = body.search(new RegExp(`\\b(float|vec2|vec3|vec4|bool|int)\\s+${n}\\b`));
    const global = new RegExp(`\\b(float|vec2|vec3|vec4|bool|int)\\s+${n}\\b`).test(head);
    assert.ok(global || (decl >= 0 && decl < set), `${what}: ${n} set before it is declared`);
  }
}

test('the shaders put their values after the chunks that declare them (the fish drawn, the coat compiled)', () => {
  const names = ['metalnessFactor', 'roughnessFactor', 'diffuseColor'];
  for (const kind of Object.keys(FISH_LOOKS)) {
    const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
    fishFragment(sh, kind);
    const f = expand(sh.fragmentShader);
    assertDeclared(f, names, kind);
    assert.ok(!/#include </.test(sh.fragmentShader.replace(/#include <\w+>/g, '')), kind);
  }
  const m = coatMaterial(4321);
  const sh = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
  m.onBeforeCompile(sh);
  const f = expand('#define USE_SHEEN\n' + sh.fragmentShader);
  assertDeclared(f, names, 'the coat');
  // (the hair's sheen set once the material's own is)
  const body = f.slice(f.indexOf('void main()'));
  assert.ok(body.indexOf('material.sheenColor = apeSheen') > body.indexOf('material.sheenColor = sheenColor'), 'the sheen laid over the material’s');
});

test('the eyes: a pupil, an iris round it, the white beyond; the lids open enough to show the iris', () => {
  const faces = { silverback: faceOf('silverback'), chimpanzee: faceOf('chimpanzee'), ...Object.fromEntries(Object.keys(MONKEY_BUILDS).map((b) => [b, monkeyFace(b)])) };
  const deg = 90; // (an eye vertex's bare: 3 + its angle from the axis, as a fraction of 90°)
  for (const [name, F] of Object.entries(faces)) {
    const fp = faceParts(F);
    const n = [0, 0, 0];
    for (let v = 0; v < fp.vertices; v++) {
      const b = fp.bare[v];
      if (b < 2.95) continue;
      const r = b - 3;
      n[r < 0.19 ? 0 : r < 0.44 ? 1 : 2]++;
    }
    assert.ok(n[0] >= 20 && n[1] >= 40 && n[2] >= 40, `${name}: pupil ${n[0]}, iris ${n[1]}, white ${n[2]} vertices`);
    // the upper lid at rest: its edge over the pupil and over most of the iris (the iris reaches 0.44 × 90°)
    const E = [F.eye[0], F.eye[1], F.eye[2]];
    const ax = [F.eyeAx[0], F.eyeAx[1], F.eyeAx[2]];
    const L = Math.hypot(...ax);
    const f = ax.map((c) => c / L);
    const side = [f[2], 0, -f[0]].map((c) => c / Math.hypot(f[2], f[0]));
    const up = [f[1] * side[2] - f[2] * side[1], f[2] * side[0] - f[0] * side[2], f[0] * side[1] - f[1] * side[0]];
    let low = Infinity;
    for (let v = 0; v < fp.vertices; v++) {
      if (fp.skinIndex[v * 4] !== BI.lidL) continue;
      const d = [0, 1, 2].map((c) => fp.position[v * 3 + c] - E[c]);
      const el = (Math.asin(Math.max(-1, Math.min(1, (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / Math.hypot(...d)))) * 180) / Math.PI;
      // (only where it is over the iris: within the iris's angle of the eye's axis)
      const ang = (Math.acos(Math.max(-1, Math.min(1, (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / Math.hypot(...d)))) * 180) / Math.PI;
      if (ang < 0.44 * deg) low = Math.min(low, el);
    }
    assert.ok(low >= 0.19 * deg + 8, `${name}: the upper lid's edge ${low.toFixed(1)}° over the pupil's top (${(0.19 * deg).toFixed(0)}°)`);
    assert.ok(low >= 0.44 * deg * 0.7, `${name}: most of the iris shows (${low.toFixed(1)}° of its ${(0.44 * deg).toFixed(0)}°)`);
  }
  assert.ok(LID_OPEN[0] - LID_OPEN[1] >= 60, 'the eye open as a primate’s');
});
