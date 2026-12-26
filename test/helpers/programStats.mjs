/**
 * A GLSL program's size and a proxy for what D3D's HLSL compiler (FXC, behind ANGLE on Windows) spends its time on
 * (WP-FIGCOMPILE, FEAT-372; docs/engine/editor/rig.md#the-figures-program-compiled-in-less-time). Works on the active
 * text (glStandIn.mjs preprocess). FXC inlines every function at every call, so the text it optimises is the inlined
 * size, not the source's; it unrolls what it can; and a gradient operation (dFdx, dFdy, fwidth, a texture read with
 * implicit derivatives: texture, texture2D, textureProj) inside a loop with divergent flow makes it fail the [loop] ANGLE
 * marks such loops with (X3531 / X4014), and ANGLE then compiles the whole program again without the marks.
 *
 *   programStats(text) → { chars, functions, inlined, loops, ifs, calls, textures, gradients, gradientLoops,
 *                          gradientIfs, localArrays, perFunction: Map(name → { chars, inlined, uses }) }
 */
const GRAD = /\b(?:dFdx|dFdy|fwidth|texture|texture2D|textureProj|textureCube|shadow2D)\s*\(/g;
const TEX = /\b(?:texture\w*|texelFetch\w*|shadow2D)\s*\(/g;

/** The index after the block or statement that starts at i (after a for(...) / if(...) header). */
function bodyEnd(s, i) {
  while (/\s/.test(s[i])) i++;
  if (s[i] === '{') {
    let d = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '{') d++;
      else if (s[j] === '}' && --d === 0) return j + 1;
    }
    return s.length;
  }
  // a single statement (its own if/for nested: to its ;)
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(' || s[j] === '{') d++;
    else if (s[j] === ')' || s[j] === '}') d--;
    else if (s[j] === ';' && d <= 0) return j + 1;
  }
  return s.length;
}

/** The index after the parenthesised header that starts at the '(' at i. */
function parenEnd(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(') d++;
    else if (s[j] === ')' && --d === 0) return j + 1;
  }
  return s.length;
}

/** The statements of a kind (for/while, or if) in a text: { head, body } each. */
function statements(s, kw) {
  const out = [];
  const re = new RegExp(`\\b(?:${kw})\\s*\\(`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const p = s.indexOf('(', m.index);
    const h = parenEnd(s, p);
    out.push({ head: s.slice(m.index, h), body: s.slice(h, bodyEnd(s, h)) });
  }
  return out;
}

export function programStats(src) {
  let f = src.replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  const chars = f.length;
  // (three's RE_Direct is a macro: the physical one)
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
      if (depth === 0 && name) fns.set(name, { body: f.slice(start, i + 1) });
    }
  }
  const names = [...fns.keys()];
  for (const [n, o] of fns) {
    o.calls = {};
    for (const m of names) {
      if (m === n) continue;
      const k = (o.body.match(new RegExp(`\\b${m}\\s*\\(`, 'g')) ?? []).length;
      if (k) o.calls[m] = k;
    }
  }
  const memo = new Map();
  const inl = (n) => {
    if (memo.has(n)) return memo.get(n);
    memo.set(n, 0);
    const o = fns.get(n);
    let s = o.body.length;
    for (const [m, k] of Object.entries(o.calls)) s += k * inl(m);
    memo.set(n, s);
    return s;
  };
  // which functions read a gradient (themselves or by a call)
  const gmemo = new Map();
  const grads = (n) => {
    if (gmemo.has(n)) return gmemo.get(n);
    gmemo.set(n, false);
    const o = fns.get(n);
    const g = /\b(?:dFdx|dFdy|fwidth|texture|texture2D|textureProj|textureCube|shadow2D)\s*\(/.test(o.body) || Object.keys(o.calls).some(grads);
    gmemo.set(n, g);
    return g;
  };
  const hasGrad = (t) => /\b(?:dFdx|dFdy|fwidth|texture|texture2D|textureProj|textureCube|shadow2D)\s*\(/.test(t) || names.some((m) => grads(m) && new RegExp(`\\b${m}\\s*\\(`).test(t));
  const uses = new Map();
  const walk = (n, k) => {
    uses.set(n, (uses.get(n) ?? 0) + k);
    for (const [m, j] of Object.entries(fns.get(n).calls)) walk(m, k * j);
  };
  if (fns.has('main')) walk('main', 1);
  // over the functions main reaches, each counted as often as it is inlined
  let loops = 0, ifs = 0, calls = 0, textures = 0, gradients = 0, gradientLoops = 0, gradientIfs = 0, localArrays = 0;
  const gradientLoopsAt = [];
  for (const [n, k] of uses) {
    const b = fns.get(n).body;
    const L = statements(b, 'for|while');
    loops += k * L.length;
    ifs += k * statements(b, 'if').length;
    calls += k * Object.values(fns.get(n).calls).reduce((a, x) => a + x, 0);
    textures += k * (b.match(TEX) ?? []).length;
    gradients += k * (b.match(GRAD) ?? []).length;
    localArrays += k * (b.match(/\b(?:float|vec[234]|int)\s+\w+\s*\[\s*\d+\s*\]\s*;/g) ?? []).length;
    for (const l of L)
      if (hasGrad(l.body)) {
        gradientLoops += k;
        gradientLoopsAt.push(`${n}: ${l.head}`);
      }
    for (const s of statements(b, 'if')) if (hasGrad(s.body)) gradientIfs += k;
  }
  const perFunction = new Map(names.map((n) => [n, { chars: fns.get(n).body.length, inlined: inl(n), uses: uses.get(n) ?? 0 }]));
  return { chars, functions: fns.size, inlined: fns.has('main') ? inl('main') : chars, loops, ifs, calls, textures, gradients, gradientLoops, gradientLoopsAt, gradientIfs, localArrays, perFunction };
}

/** One line of the numbers (for a test's # line and the engine doc's table). */
export const statsLine = (s) =>
  `${s.chars} chars, inlined ${s.inlined}, ${s.functions} functions, loops ${s.loops}, ifs ${s.ifs}, calls ${s.calls}, texture reads ${s.textures}, gradient ops ${s.gradients}, gradient ops under a loop ${s.gradientLoops}, ifs around a gradient ${s.gradientIfs}, local arrays ${s.localArrays}`;
