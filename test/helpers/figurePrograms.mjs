/**
 * The figure's programs as a scene compiles them, built without a GPU (glStandIn.mjs), and what each costs D3D's compiler
 * (FXC behind ANGLE) by its parts (WP-OPCOMPILE3, FEAT-337; docs/engine/rendering/renderer-core.md 'The figure's programs
 * by their parts'). FXC writes every call out (programStats.mjs inlined) and unrolls every loop of a bound it can count, so a
 * function's share of a program is its own text times the times it is written out (its uses), its loops of a constant
 * count times their trips.
 *
 *   figurePrograms({ lights }) → { close, near, far, kit }: each { vertex, fragment } (the active texts) and raw texts
 *     lights 'test': the sun shadowed and the sky (test/opCompile*.test.js);
 *            'pasture': the high tier's: the sun shadowed and its two near cascades, the light rig's 12 point and 8 spot
 *            lights (their shadowed ones fitted to 16 texture units as render/view.js does), the sky, the probes' grid,
 *            the environment, the fog
 *   chunkReport(text, top) → { stats, rows: [{ name, own, uses, share, unrolled }] } the functions by their share
 *   unrolledSize(text) → the inlined size with each loop of a constant count written out its trips
 *
 *   node test/helpers/figurePrograms.mjs [test|pasture] [top]   prints each program's size and its biggest parts
 */
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './glStandIn.mjs';
import { programStats, statsLine } from './programStats.mjs';
import '../../src/render/lightLoops.js';
import '../../src/render/caustics.js';
import '../../src/render/aerialPerspective.js';
import { ProbeGrid } from '../../src/render/probeGI.js';
import { NearCascades } from '../../src/render/shadowCascades.js';
import { fitLightCounts } from '../../src/render/textureUnits.js';
import { QUALITY_PRESETS } from '../../src/render/quality.js';

const { makeOperatorMaterial, makeOperatorHeadMaterial, makeOperatorFarHeadMaterial, makeOperatorKitMaterial, makeOperatorNearMaterial } = await import('../../src/operator/shader.js');

/** A box with the figure's attributes (aId, aUV, aAO), skinned (one bone) or not. */
export function figureMesh(material, skinned = true) {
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

/** A renderer and scene lit as `lights` says. */
export function litScene(lights = 'test') {
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  const S = new THREE.Scene(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  if (lights === 'pasture') {
    const P = QUALITY_PRESETS.high;
    const rig = fitLightCounts(P.lights, 16, undefined, 1);
    const NC = new NearCascades(P.cascades.near ?? 2, 256);
    NC.show(true);
    S.add(sun.target, NC);
    for (let i = 0; i < rig.point; i++) {
      const p = new THREE.PointLight(0xffffff, 1, 10);
      p.castShadow = i < rig.pointShadows;
      S.add(p);
    }
    for (let i = 0; i < rig.spot; i++) {
      const s = new THREE.SpotLight(0xffffff, 1, 10);
      s.castShadow = i < rig.spotShadows;
      S.add(s, s.target);
    }
    const G = new ProbeGrid();
    G.texture = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1);
    S.add(G);
    S.environment = new THREE.Texture();
    S.fog = new THREE.FogExp2(0xffffff, P.fog);
  }
  return { r, S, sources, cam: new THREE.PerspectiveCamera(50, 1.5, 0.05, 500) };
}

/** A figure's materials: his body's (close), his ICT head's, his far head's, his kit's, his body's near one. */
export function figureMaterials() {
  const body = makeOperatorMaterial(), head = makeOperatorHeadMaterial(body);
  return { close: body, head, far: makeOperatorFarHeadMaterial(head), kit: makeOperatorKitMaterial(body), near: makeOperatorNearMaterial(body) };
}

/** The close, near, far and kit programs' texts as `lights` compiles them. */
export function figurePrograms({ lights = 'test' } = {}) {
  const { r, S, sources, cam } = litScene(lights);
  const M = figureMaterials(), out = {};
  for (const k of ['close', 'near', 'far', 'kit']) {
    const mesh = figureMesh(M[k], k !== 'kit');
    S.add(mesh);
    const n = sources.length;
    r.compile(S, cam);
    S.remove(mesh);
    const v = sources.slice(n).find((s) => s.type === 'vertex'), f = sources.slice(n).find((s) => s.type === 'fragment');
    if (!v || !f) throw new Error(`${k}: no program compiled`);
    out[k] = { vertex: unmacro(preprocess(v.src)), fragment: unmacro(preprocess(f.src)), rawVertex: v.src, rawFragment: f.src };
  }
  return out;
}

/**
 * The directional shadow's line as the driver's preprocessor writes it (render/shadowCascades.js DIR_SHADOW and
 * render/figureShadow.js FIG_SHADOW are macros: the stats would not see the calls they hide).
 */
export function unmacro(src) {
  const fig = /float figShadow\(/.test(src), csm = /float cascadeShadow\(/.test(src);
  return src.replace(/FIG_SHADOW\( (\w+), DIR_SHADOW\( (\w+), ([^,]+), (\w+), ([^)]+?\]) \) \)/g, (_, k, k2, map, ds, coord) => {
    const inner = csm ? `cascadeShadow( ${k2}, ${map}, ${ds}, ${coord} )` : `getShadow( ${map}, ${ds}.shadowMapSize, ${ds}.shadowIntensity, ${ds}.shadowBias, ${ds}.shadowRadius, ${coord} )`;
    return fig ? `figShadow( ${k}, ${inner} )` : `( ${inner} )`;
  });
}

/** The index after the block or statement at i. */
function blockEnd(s, i) {
  while (/\s/.test(s[i])) i++;
  if (s[i] !== '{') {
    let d = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '(' || s[j] === '{') d++;
      else if (s[j] === ')' || s[j] === '}') d--;
      else if (s[j] === ';' && d <= 0) return j + 1;
    }
    return s.length;
  }
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return j + 1;
  }
  return s.length;
}

/** A for loop's trips when its bound is a number (FXC unrolls it), else 1 (kept a loop: a uniform bound). */
export function constantTrips(head) {
  const m = head.match(/for\s*\(\s*(?:int|float)\s+(\w+)\s*=\s*(-?\d+\.?\d*)\s*;\s*\w+\s*(<=|<|>=|>)\s*(-?\d+\.?\d*)\s*;\s*\w+\s*(\+\+|--|\+=\s*\d+\.?\d*|-=\s*\d+\.?\d*)\s*\)/);
  if (!m) return 1;
  const a = +m[2], b = +m[4], op = m[3], st = m[5] === '++' ? 1 : m[5] === '--' ? -1 : (m[5].startsWith('-') ? -1 : 1) * +m[5].slice(2);
  let n = 0;
  for (let x = a; op === '<' ? x < b : op === '<=' ? x <= b : op === '>' ? x > b : x >= b; x += st) if (++n > 256) break;
  return Math.max(1, n);
}

/**
 * The inlined size with every loop of a constant count unrolled (its body written out its trips; a call in it inlined each
 * time): what FXC optimises, closer than programStats' inlined.
 */
export function unrolledSize(text) {
  let f = text.replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  if (/\bRE_Direct_Physical\s*\(/.test(f)) f = f.replace(/\bRE_Direct\s*\(/g, 'RE_Direct_Physical(');
  const fns = new Map();
  let depth = 0, start = -1, name = null;
  for (let i = 0; i < f.length; i++) {
    const c = f[i];
    if (c === '{') {
      if (depth === 0) {
        start = i;
        const m = f.slice(Math.max(0, i - 400), i).match(/\b(\w+)\s*\(([^()]*)\)\s*$/);
        name = m && !/^(?:if|for|while|switch)$/.test(m[1]) ? m[1] : null;
      }
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0 && name) fns.set(name, f.slice(start, i + 1));
    }
  }
  const names = [...fns.keys()];
  const memo = new Map();
  // a text's size with its constant loops unrolled and its calls inlined
  const sizeOf = (t) => {
    let s = 0, i = 0;
    const re = /\bfor\s*\(/g;
    let m;
    while ((m = re.exec(t))) {
      if (m.index < i) continue;
      s += plain(t.slice(i, m.index));
      const p = t.indexOf('(', m.index);
      let d = 0, h = p;
      for (; h < t.length; h++) {
        if (t[h] === '(') d++;
        else if (t[h] === ')' && --d === 0) break;
      }
      const e = blockEnd(t, h + 1);
      s += (h + 1 - m.index) + constantTrips(t.slice(m.index, h + 1)) * sizeOf(t.slice(h + 1, e));
      i = e;
      re.lastIndex = e;
    }
    return s + plain(t.slice(i));
  };
  const plain = (t) => {
    let s = t.length;
    for (const n of names) {
      const k = (t.match(new RegExp(`\\b${n}\\s*\\(`, 'g')) ?? []).length;
      if (k) s += k * fnSize(n);
    }
    return s;
  };
  const fnSize = (n) => {
    if (memo.has(n)) return memo.get(n);
    memo.set(n, 0);
    const v = sizeOf(fns.get(n));
    memo.set(n, v);
    return v;
  };
  return fns.has('main') ? fnSize('main') : f.length;
}

/** The functions main reaches by their share of the inlined text: own characters × uses (top first). */
export function chunkReport(text, top = 25) {
  const stats = programStats(text);
  const rows = [...stats.perFunction]
    .filter(([, o]) => o.uses > 0)
    .map(([name, o]) => ({ name, own: o.chars, uses: o.uses, inlined: o.inlined, share: o.chars * o.uses }))
    .sort((a, b) => b.share - a.share)
    .slice(0, top);
  return { stats, unrolled: unrolledSize(text), rows };
}

/** Each program's line and its biggest parts. */
export function printReport(P, top = 20, log = console.log) {
  for (const [k, p] of Object.entries(P)) {
    for (const stage of ['fragment', 'vertex']) {
      const R = chunkReport(p[stage], top);
      log(`\n${k} ${stage}: ${statsLine(R.stats)}, unrolled ${R.unrolled}`);
      if (stage === 'vertex' && k !== 'close') continue;
      for (const r of R.rows) log(`  ${r.name.padEnd(28)} own ${String(r.own).padStart(6)} × ${String(r.uses).padStart(3)} = ${String(r.share).padStart(7)}  (inlined ${r.inlined})`);
    }
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}` || process.argv[1]?.endsWith('figurePrograms.mjs')) {
  const lights = process.argv[2] ?? 'test', top = +(process.argv[3] ?? 20);
  printReport(figurePrograms({ lights }), top);
}
