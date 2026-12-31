import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

// The shader patches against the three.js in node_modules (PLAN3 FV: three r187). Our materials are
// three's with onBeforeCompile patches (render/shaderPatch.js and the direct sites): each patch finds
// a piece of three's shader text (an `#include <…>` line, a line of a chunk) and puts its own code
// beside it. A string.replace that finds nothing changes nothing and says nothing: the patch is simply
// gone after an upgrade. So every fixed text a patch searches for (the first argument of
// replace/replaceAll/indexOf/includes/split in the source files that patch shaders, a literal or a
// const naming one) must still be found in three's ShaderChunk/ShaderLib, unless it is one of the
// few that search our own text (OWN, below).

// three's own text, taken before anything patches a chunk (render/lightLoops.js does, on import)
const THREE_TEXTS = threeTexts();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A JS string/regex literal at s[i] → { text } | { re } | null (a template with ${…}: not a fixed text). */
function literalAt(s, i) {
  const q = s[i];
  if (q === "'" || q === '"' || q === '`') {
    let out = '';
    let j = i + 1;
    while (j < s.length && s[j] !== q) {
      if (s.charCodeAt(j) === 92) {
        const n = s[j + 1];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        j += 2;
        continue;
      }
      if (q === '`' && s[j] === '$' && s[j + 1] === '{') return null;
      out += s[j++];
    }
    return { text: out };
  }
  if (q === '/') {
    let j = i + 1;
    let cls = false;
    while (j < s.length) {
      const ch = s.charCodeAt(j);
      if (ch === 92) {
        j += 2;
        continue;
      }
      if (s[j] === '[') cls = true;
      else if (s[j] === ']') cls = false;
      else if (s[j] === '/' && !cls) break;
      else if (s[j] === '\n') return null;
      j++;
    }
    let k = j + 1;
    while (/[a-z]/.test(s[k] ?? '')) k++;
    try {
      return { re: new RegExp(s.slice(i + 1, j), s.slice(j + 1, k).replace('g', '')) };
    } catch {
      return null;
    }
  }
  return null;
}

const GLSL = /#include|#if|#pragma|gl_|vec[234]|float |void |uniform |varying |;|\bdiffuseColor\b|\boutgoingLight\b|\btransformed\b|\bnormal\b|\bmvPosition\b|\bRE_Direct\b/;

/** Every fixed text a shader patch in src/ searches for: { file, line, text | re }. */
export function shaderAnchors(root = ROOT) {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  walk(path.join(root, 'src'));
  const out = [];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8').split('\r\n').join('\n'); // (as JS reads a template literal)
    if (!/onBeforeCompile|patchShader\(|ShaderChunk/.test(s)) continue;
    const call = /\.(replace|replaceAll|includes|indexOf|split)\(\s*(\.\.\.)?/g;
    let m;
    while ((m = call.exec(s))) {
      const at = m.index + m[0].length;
      let lits = [];
      const lit = literalAt(s, at);
      if (lit) lits = [lit];
      else {
        // a const naming the text (or, spread, an array whose first item is it): const A = '…' / const A = ['…', …]
        const id = /^[A-Za-z_$][\w$]*/.exec(s.slice(at))?.[0];
        if (!id || /^(shader|sh|src|s|v|f|code|text|vs|fs|frag|vert)$/.test(id)) continue;
        const d = new RegExp(`(?:const|let)\\s+${id.replace(/\$/g, '\\$')}\\s*=\\s*(\\[\\s*)?`).exec(s);
        if (!d) continue;
        const l = literalAt(s, d.index + d[0].length);
        if (l) lits = [l];
      }
      for (const l of lits) {
        if (l.text !== undefined && !GLSL.test(l.text)) continue;
        if (l.re && !GLSL.test(l.re.source.replace(/\\/g, ''))) continue;
        out.push({ file: path.relative(root, f).split(path.sep).join('/'), line: s.slice(0, m.index).split('\n').length, ...l });
      }
    }
  }
  return out;
}

// texts our patches search for that are our own (a patch finding another patch's output, or a
// guard against patching twice), not three's
const OWN = [
  /\buLightLoop0\b/, // render/lightLoops.js: already installed
  /^#if LAYER == 0$/, // render/pbr.js: the bake's own layers (not a patch of three's)
  // (WP-OPCOMPILE3) operator/shader.js figureShadows: the PCF taps after lodShadowTaps made three's texture( … ) a textureLod( …, 0.0 ),
  // and the figure's own uFigSh taps; render/shadowCascades.js cascadeOnce: the csmTap loop our cascades wrote
  /textureLod\\\( shadowMap, vec3\\\( shadowCoord/, /textureLod\\\( uFigSh,/, /for \\\( int k = 0; k < \(\\d\+\); k/,
  /^\s*$/,
];

export function threeTexts() {
  const t = [];
  for (const v of Object.values(THREE.ShaderChunk)) if (typeof v === 'string') t.push(v);
  for (const v of Object.values(THREE.ShaderLib)) t.push(v.vertexShader, v.fragmentShader);
  // the program's prefix lines (render/velocity.js finds the fragment's output declaration there)
  const prog = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../node_modules/three/src/renderers/webgl/WebGLProgram.js');
  if (fs.existsSync(prog)) t.push(fs.readFileSync(prog, 'utf8'));
  return t;
}

test('every three.js shader text a patch searches for is in this three', () => {
  const texts = THREE_TEXTS;
  const all = shaderAnchors();
  assert.ok(all.length > 300, `found ${all.length} anchors: the scan found too few (moved files?)`);
  const ownCode = []; // what our own sources insert (the anchors a later patch finds)
  const missing = [];
  for (const a of all) {
    const hit = (v) => (a.re ? a.re.test(v) : v.includes(a.text));
    if (texts.some(hit)) continue;
    if (OWN.some((r) => r.test(a.text ?? a.re.source))) continue;
    ownCode.push(a);
  }
  // the rest must be found in our own inserted code (a patch building on an earlier one): checked by
  // looking for them in the other string literals of src/, outside the search itself
  const srcText = new Map();
  for (const a of ownCode) {
    const s = srcText.get(a.file) ?? fs.readFileSync(path.join(ROOT, a.file), 'utf8');
    srcText.set(a.file, s);
    const needle = a.text ?? null;
    const count = needle ? s.split(needle).length - 1 : 0;
    // (found at least twice in its own file: searched for once, written by our own code elsewhere)
    if (!(needle && count >= 2 && !/^#include </.test(needle))) missing.push(`${a.file}:${a.line} ${JSON.stringify(needle ?? String(a.re)).slice(0, 140)}`);
  }
  assert.deepEqual(missing, [], 'shader patch anchors not found in three r' + THREE.REVISION + ':\n' + missing.join('\n'));
});

test("the point lights' loop is replaced on this three (render/lightLoops.js)", async () => {
  const { installLightLoops } = await import('../src/render/lightLoops.js');
  const chunks = { lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin, lights_pars_begin: THREE.ShaderChunk.lights_pars_begin };
  // (the module installs itself on import: three's own chunk already patched; a fresh copy of the original is not at hand, so the patched one is checked)
  assert.ok(chunks.lights_fragment_begin.includes('uLightLoop0'), 'installed on import');
  assert.ok(installLightLoops(chunks));
  assert.ok(chunks.lights_pars_begin.includes('uniform int uLightLoop0'));
  // the loop three wrote is gone (one loop over the shadowless lights instead)
  assert.ok(!/for \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \)/.test(chunks.lights_fragment_begin));
});

test("Lambert and Phong are not lit by the scene's environment on top of the hemisphere (as on r169)", async () => {
  const { installNoLambertIBL } = await import('../src/render/lightLoops.js');
  assert.ok(installNoLambertIBL(), "three's line found and changed");
  const c = THREE.ShaderChunk.lights_fragment_maps;
  assert.match(c, /#if defined\( STANDARD \) \/\/ \(no Lambert IBL/);
  assert.ok(!/defined\( LAMBERT \)/.test(c), 'the diffuse IBL only for the standard materials');
  installNoLambertIBL();
  assert.equal(THREE.ShaderChunk.lights_fragment_maps, c, 'idempotent');
});
