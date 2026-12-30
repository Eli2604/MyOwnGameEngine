// Shaders compiled once (WP-SHADERCACHE, FEAT-438, plan round 340; docs/engine/rendering/renderer-core.md 'Shaders
// compiled once'). The browser's GPU shader cache (ANGLE's on WebGL, Dawn's on WebGPU) keeps a compiled program keyed by
// its exact text: a second open of the page is fast only if every program's text is the same as the first's. Held here:
// the main page's programs come out the same text from one run to the next and whatever order their materials come in
// (scripts/shaderTextStability.mjs, three processes); three's SHADER_NAME line (the first-compiled material's name) made
// the same in every program (render/shaderText.js); no random draw or clock in the code that writes shader text; and the
// loading screen waits only for the programs of what is on the screen and near (render/asyncCompile.js idle(ms, true)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { stableShaderText, installStableShaderText, textHash, firstDiff, stableKey, STABLE_NAME } from '../src/render/shaderText.js';
import { installAsyncCompile, loadNeeds } from '../src/render/asyncCompile.js';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('the SHADER_NAME line the same in every program; the hash, the first difference and the key across loads', () => {
  const a = '#version 300 es\n#define SHADER_NAME pbr:bark\n#define STANDARD\nvoid main(){}';
  const b = '#version 300 es\n#define SHADER_NAME pbr:stone\n#define STANDARD\nvoid main(){}';
  assert.equal(stableShaderText(a), stableShaderText(b), 'two materials of one program: one text');
  assert.ok(stableShaderText(a).includes(STABLE_NAME));
  assert.equal(stableShaderText('void main(){}'), 'void main(){}', 'a text without the line untouched');
  assert.equal(textHash(a), textHash(a));
  assert.notEqual(textHash(a), textHash(b));
  const d = firstDiff('x\ny\nz\nw', 'x\ny\nZ\nw', 1);
  assert.equal(d.line, 3);
  assert.deepEqual(d.before, ['y', 'z', 'w']);
  assert.deepEqual(d.after, ['y', 'Z', 'w']);
  assert.equal(firstDiff('same', 'same'), null);
  assert.equal(stableKey('12,13,a,b'), 'custom,a,b', "a ShaderMaterial's text ids (three's counters) out of its key");
  assert.equal(stableKey('physical,a,b'), 'physical,a,b');
  // (on the context, under the hooks laid over it later)
  const got = [];
  const gl = { shaderSource: (sh, src) => got.push(src) };
  const R = { getContext: () => gl };
  assert.equal(installStableShaderText(R), true);
  assert.equal(installStableShaderText(R), true, 'once');
  gl.shaderSource({}, a);
  gl.shaderSource({}, b);
  assert.equal(got[0], got[1]);
  assert.equal(installStableShaderText({ getContext: () => ({}) }), false, 'not on WebGPU (no shaderSource)');
});

test('the view and the editor stage put the stable text under every other hook', () => {
  const view = readFileSync(join(ROOT, 'src/render/view.js'), 'utf8');
  const i = view.indexOf('installStableShaderText(this.renderer)');
  assert.ok(i > 0, 'the view installs it');
  assert.ok(i < view.indexOf('installShaderStats(this.renderer)') && i < view.indexOf('installVelocity(this.renderer)'), "before ?shaderStats's and the velocity's hooks (under them)");
  assert.match(readFileSync(join(ROOT, 'src/render/stage.js'), 'utf8'), /installStableShaderText\(r\)/);
});

test("the main page's programs: the same text in another process and in the reverse order (scripts/shaderTextStability.mjs)", { timeout: 600000 }, () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/shaderTextStability.mjs'), '--json'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.ok(r.stdout, `the script ran: ${r.stderr?.slice(-2000)}`);
  const rep = JSON.parse(r.stdout);
  console.log(`# ${rep.programs} programs; families not built: ${rep.failed.join('; ') || 'none'}`);
  assert.ok(rep.programs >= 20, `the main page's programs built (${rep.programs})`);
  const show = (R) => R.diffs.map((d) => `${d.name} ${d.stage} line ${d.line}: ${d.before.join(' / ')} -> ${d.after.join(' / ')}`).join('\n');
  assert.equal(rep.loads.diffs.length, 0, `text that changes from one load to the next:\n${show(rep.loads)}`);
  assert.equal(rep.loads.only.length, 0, `programs in one load only: ${rep.loads.only.join(', ')}`);
  assert.equal(rep.order.diffs.length, 0, `text that depends on which material came first:\n${show(rep.order)}`);
});

/** Every template literal in a source: { expr: [its ${} expressions], text } (strings and comments skipped). */
function templates(src) {
  const out = [];
  let i = 0;
  const skipString = (q) => {
    for (i++; i < src.length && src[i] !== q; i++) if (src[i] === '\\') i++;
    i++;
  };
  const readTemplate = () => {
    const t = { expr: [], text: '' };
    for (i++; i < src.length && src[i] !== '`'; i++) {
      if (src[i] === '\\') {
        i++;
        continue;
      }
      if (src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        const s0 = i;
        let d = 1;
        while (i < src.length && d > 0) {
          const c = src[i];
          if (c === '`') {
            readTemplate();
            continue;
          }
          if (c === "'" || c === '"') {
            skipString(c);
            continue;
          }
          if (c === '{') d++;
          else if (c === '}') d--;
          i++;
        }
        t.expr.push(src.slice(s0, i - 1));
        i--;
        continue;
      }
      t.text += src[i];
    }
    i++;
    out.push(t);
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') i = src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i);
    else if (c === '/' && src[i + 1] === '*') i = src.indexOf('*/', i) < 0 ? src.length : src.indexOf('*/', i) + 2;
    else if (c === "'" || c === '"') skipString(c);
    else if (c === '`') readTemplate();
    else if (c === '/' && /[(,=:[!&|?{};]$/.test(src.slice(Math.max(0, i - 40), i).trimEnd() || ';')) {
      // (a regular expression literal: to its closing slash, past its character classes)
      let cls = false;
      for (i++; i < src.length && src[i] !== '\n'; i++) {
        if (src[i] === '\\') i++;
        else if (src[i] === '[') cls = true;
        else if (src[i] === ']') cls = false;
        else if (src[i] === '/' && !cls) break;
      }
      i++;
    } else i++;
  }
  return out;
}

const jsFiles = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? (n === 'vendor' ? [] : jsFiles(join(dir, n))) : n.endsWith('.js') ? [join(dir, n)] : []));
const GLSL = /#include <|#define |\buniform\s+\w+\s+\w+|\bgl_FragColor\b|\bvoid main\s*\(|\bvarying\s+\w+/;
const VARYING = /Math\.random|Date\.now|new Date\b|performance\.now|crypto\.|\.uuid\b|\bseed\b/;

test('no random draw, clock, uuid or seed written into shader text (GLSL template literals in src/)', () => {
  const bad = [];
  let n = 0;
  for (const f of [...jsFiles(join(ROOT, 'src/render')), ...jsFiles(join(ROOT, 'src/operator')), ...jsFiles(join(ROOT, 'src/models'))]) {
    const src = readFileSync(f, 'utf8');
    if (!GLSL.test(src)) continue;
    for (const t of templates(src)) {
      if (!GLSL.test(t.text)) continue;
      n++;
      for (const e of t.expr) if (VARYING.test(e)) bad.push(`${f.slice(ROOT.length)}: \${${e.slice(0, 80)}}`);
    }
  }
  assert.ok(n > 100, `the shader texts found (${n})`);
  assert.deepEqual(bad, [], 'a value that changes from one load to the next goes in a uniform, not the text');
});

/** A renderer that only records (as test/asyncCompile.test.js's). */
function fakeRenderer() {
  const props = new Map();
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    target: null,
    getRenderTarget: () => R.target,
    setRenderTarget(t) {
      R.target = t;
    },
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect() {},
    ready: () => false,
    compile(only) {
      only.traverse((o) => (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (R.properties.get(m).currentProgram = { isReady: () => R.ready(m) })));
    },
  };
  return R;
}

test("the loading screen's wait: the programs of what is on the screen and near only; far, late and off-screen ones compile on behind their stand-ins", () => {
  assert.ok(RULES.load.nearM > 0 && Array.isArray(RULES.load.late), 'the numbers in shaderCompile.json load');
  const R = fakeRenderer();
  const ac = installAsyncCompile(R, { now: () => 0 });
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.updateMatrixWorld();
  const mesh = (color, z, late) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color }));
    m.position.set(0, 0, z);
    if (late) m.userData[late] = true;
    m.geometry.computeBoundingSphere();
    m.updateMatrixWorld();
    scene.add(m);
    return m;
  };
  const near = mesh(0xff0000, -10);
  const far = mesh(0x00ff00, -(RULES.load.nearM + 50));
  const late = mesh(0x0000ff, -10, RULES.load.late[0]);
  const off = mesh(0xffff00, 20); // (behind the camera: never drawn, found by warm's walk)
  assert.equal(loadNeeds(near, near.material, cam), true);
  assert.equal(loadNeeds(far, far.material, cam), false, 'far');
  assert.equal(loadNeeds(late, late.material, cam), false, 'marked late');
  for (const o of [near, far, late]) R.renderBufferDirect(cam, scene, o.geometry, o.material, o, null);
  ac.warm(scene);
  ac.flush();
  assert.ok(ac.stats.pending >= 4, `all compiling (${ac.stats.pending})`);
  assert.equal(ac.stats.pendingNear, 2, 'the near one and its stand-in waited for');
  assert.equal(ac.idle(0, true), false);
  // (the near one in: the loading screen goes; the scene (captures, the films' hold) still waits for all)
  R.ready = (m) => m === near.material || m.isMeshBasicMaterial;
  ac.flush();
  assert.equal(ac.stats.pendingNear, 0);
  assert.equal(ac.idle(0, true), true, 'the loading screen does not wait for the far, late or off-screen ones');
  assert.equal(ac.idle(0), false, 'the scene still waits for them');
  void off;
  // (one found off the screen first, then drawn near: waited for from then)
  const R2 = fakeRenderer();
  const ac2 = installAsyncCompile(R2, { now: () => 0 });
  const s2 = new THREE.Scene();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  a.geometry.computeBoundingSphere();
  s2.add(a);
  const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  s2.add(b);
  R2.renderBufferDirect(cam, s2, b.geometry, b.material, b, null);
  ac2.warm(s2);
  ac2.flush();
  R2.ready = (m) => m === b.material || m.isMeshBasicMaterial;
  ac2.flush();
  assert.equal(ac2.idle(0, true), true, 'a only walked: not waited for');
  R2.renderBufferDirect(cam, s2, a.geometry, a.material, a, null);
  ac2.flush();
  assert.equal(ac2.idle(0, true), false, 'a drawn near now: waited for');
});
