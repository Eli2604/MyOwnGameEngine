// A small WGSL fragment interpreter for three's generated shaders (WP-GPUWORLD3): one lane, f32 by Math.fround (so an
// overflow is Inf), min/max as the GPUs take a NaN (the other operand), derivatives and textures given by the caller.
// transpile(wgsl) -> { code, run(env) -> { out, log, firstBad } }; env: { input(name), global(name, type), dd(v, axis),
// tex(name, uv, layer), dims(name), call(name, args), out(output) }. firstBad: the first statement giving a non-finite value.
// The tests' only: test/webgpuGuard.test.js evaluates the WebGPU path's materials and the post's guard with it.
const F = Math.fround;
const BITS = { f: new Float32Array(1) };
BITS.u = new Uint32Array(BITS.f.buffer);
const isV = (a) => Array.isArray(a) && !Array.isArray(a[0]);
const isM = (a) => Array.isArray(a) && Array.isArray(a[0]);
const map1 = (a, f) => (Array.isArray(a) ? a.map((x) => map1(x, f)) : f(a));
const map2 = (a, b, f) => {
  if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => map2(x, b[i], f));
  if (Array.isArray(a)) return a.map((x) => map2(x, b, f));
  if (Array.isArray(b)) return b.map((y) => map2(a, y, f));
  return f(a, b);
};
const map3 = (a, b, c, f) => {
  const n = [a, b, c].find(Array.isArray)?.length;
  if (!n) return f(a, b, c);
  const g = (v, i) => (Array.isArray(v) ? v[i] : v);
  return Array.from({ length: n }, (_, i) => f(g(a, i), g(b, i), g(c, i)));
};
export const RT = {
  log: [],
  where: '',
  note(kind, v) {
    if (this.log.length < 200) this.log.push({ kind, where: this.where, v });
  },
  ADD: (a, b) => map2(a, b, (x, y) => F(x + y)),
  SUB: (a, b) => map2(a, b, (x, y) => F(x - y)),
  DIV: (a, b) => map2(a, b, (x, y) => F(x / y)),
  IDIV: (a, b) => map2(a, b, (x, y) => (y === 0 ? 0 : Math.trunc(x / y))),
  MOD: (a, b) => map2(a, b, (x, y) => x % y),
  MUL(a, b) {
    if (isM(a) && isV(b)) {
      // column-major: a[c][r]
      const n = a[0].length;
      return Array.from({ length: n }, (_, r) => F(a.reduce((s, col, c) => s + col[r] * b[c], 0)));
    }
    if (isV(a) && isM(b)) return b.map((col) => F(col.reduce((s, x, r) => s + x * a[r], 0)));
    if (isM(a) && isM(b)) return b.map((col) => RT.MUL(a, col));
    return map2(a, b, (x, y) => F(x * y));
  },
  NEG: (a) => map1(a, (x) => -x),
  NOT: (a) => map1(a, (x) => !x),
  BAND: (a, b) => map2(a, b, (x, y) => (x & y) >>> 0),
  BOR: (a, b) => map2(a, b, (x, y) => (x | y) >>> 0),
  bitcastU32: (a) => map1(a, (x) => {
    BITS.f[0] = x;
    return BITS.u[0];
  }),
  LT: (a, b) => map2(a, b, (x, y) => x < y),
  GT: (a, b) => map2(a, b, (x, y) => x > y),
  LE: (a, b) => map2(a, b, (x, y) => x <= y),
  GE: (a, b) => map2(a, b, (x, y) => x >= y),
  EQ: (a, b) => map2(a, b, (x, y) => x === y),
  NE: (a, b) => map2(a, b, (x, y) => x !== y),
  AND: (a, b) => map2(a, b, (x, y) => x && y),
  OR: (a, b) => map2(a, b, (x, y) => x || y),
  CL: (a) => (Array.isArray(a) ? a.map(RT.CL) : a),
  SW(v, s) {
    const k = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
    if (s.length === 1) return v[k[s]];
    return [...s].map((c) => v[k[c]]);
  },
  IX(a, i, where) {
    if (!(i >= 0 && i < a.length)) {
      RT.note('index out of bounds', `${where}[${i}] of ${a.length}`);
      i = Math.max(0, Math.min(a.length - 1, i | 0)); // (Dawn clamps)
    }
    return a[i];
  },
  ctor(n, args) {
    const flat = [];
    for (const a of args) {
      if (isM(a)) for (const c of a) flat.push(...c);
      else if (Array.isArray(a)) flat.push(...a);
      else flat.push(typeof a === 'boolean' ? +a : a);
    }
    if (flat.length === 1) return Array(n).fill(flat[0]);
    if (flat.length !== n) throw new Error(`vec${n} from ${flat.length}`);
    return flat;
  },
  mat(c, r, args) {
    const flat = [];
    for (const a of args) Array.isArray(a) ? flat.push(...(isM(a) ? a.flat() : a)) : flat.push(a);
    return Array.from({ length: c }, (_, i) => flat.slice(i * r, i * r + r));
  },
  i32: (a) => map1(a, (x) => (Number.isFinite(x) ? Math.trunc(x) : (RT.note('i32 of non-finite', x), 0))),
  u32: (a) => map1(a, (x) => (Number.isFinite(x) ? Math.max(0, Math.trunc(x)) : (RT.note('u32 of non-finite', x), 0))),
  f32: (a) => map1(a, (x) => +x),
  // builtins
  fract: (a) => map1(a, (x) => F(x - Math.floor(x))),
  floor: (a) => map1(a, Math.floor),
  abs: (a) => map1(a, Math.abs),
  sin: (a) => map1(a, (x) => F(Math.sin(x))),
  cos: (a) => map1(a, (x) => F(Math.cos(x))),
  asin: (a) => map1(a, (x) => F(Math.asin(x))),
  acos: (a) => map1(a, (x) => F(Math.acos(x))),
  sqrt: (a) => map1(a, (x) => F(Math.sqrt(x))),
  inverseSqrt: (a) => map1(a, (x) => F(1 / Math.sqrt(x))),
  atan2: (a, b) => map2(a, b, (y, x) => F(Math.atan2(y, x))),
  atan: (a) => map1(a, (x) => F(Math.atan(x))),
  tan: (a) => map1(a, (x) => F(Math.tan(x))),
  sign: (a) => map1(a, Math.sign),
  log: (a) => map1(a, (x) => F(Math.log(x))),
  log2: (a) => map1(a, (x) => F(Math.log2(x))),
  round: (a) => map1(a, Math.round),
  ceil: (a) => map1(a, Math.ceil),
  trunc: (a) => map1(a, Math.trunc),
  saturate: (a) => RT.clamp(a, 0, 1),
  reflect: (i, n) => RT.SUB(i, RT.MUL(n, 2 * RT.dot(n, i))),
  transpose: (m) => m[0].map((_, r) => m.map((c) => c[r])),
  exp: (a) => map1(a, (x) => F(Math.exp(x))),
  exp2: (a) => map1(a, (x) => F(2 ** x)),
  pow: (a, b) => map2(a, b, (x, y) => F(x < 0 ? NaN : x ** y)),
  min: (a, b) => map2(a, b, (x, y) => (Number.isNaN(x) ? y : Number.isNaN(y) ? x : Math.min(x, y))),
  max: (a, b) => map2(a, b, (x, y) => (Number.isNaN(x) ? y : Number.isNaN(y) ? x : Math.max(x, y))),
  clamp: (a, lo, hi) => RT.min(RT.max(a, lo), hi),
  step: (e, x) => map2(e, x, (ee, xx) => (xx >= ee ? 1 : 0)),
  smoothstep: (a, b, x) =>
    map3(a, b, x, (e0, e1, v) => {
      const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
      return F(t * t * (3 - 2 * t));
    }),
  mix: (a, b, t) => map3(a, b, t, (x, y, k) => F(x * (1 - k) + y * k)),
  select: (f, t, c) => map3(f, t, c, (x, y, k) => (k ? y : x)),
  dot: (a, b) => F(a.reduce((s, x, i) => s + x * b[i], 0)),
  length: (a) => (Array.isArray(a) ? F(Math.hypot(...a)) : Math.abs(a)),
  distance: (a, b) => RT.length(RT.SUB(a, b)),
  normalize(a) {
    const l = RT.length(a);
    if (l === 0) RT.note('normalize of zero', a);
    return map1(a, (x) => F(x / l));
  },
  cross: (a, b) => [F(a[1] * b[2] - a[2] * b[1]), F(a[2] * b[0] - a[0] * b[2]), F(a[0] * b[1] - a[1] * b[0])],
};

// ---------------------------------------------------------------- the transpiler ----------------------------------------------------------------
function tokenize(src) {
  src = src.replace(/\/\/.*$/gm, '');
  const re = /\s*(\d+\.\d*(?:e[+-]?\d+)?[fh]?|\d*\.\d+(?:e[+-]?\d+)?[fh]?|\d+(?:e[+-]?\d+)[fh]?|0x[0-9a-fA-F]+[ui]?|\d+[uif]?|[A-Za-z_][A-Za-z0-9_]*|->|\+\+|--|&&|\|\||<=|>=|==|!=|<<|>>|\+=|-=|\*=|\/=|[{}()\[\];,.:<>=+\-*\/%!&|^@])/y;
  const out = [];
  let m;
  re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(at))) break;
      throw new Error('tokenize at ' + src.slice(at, at + 40));
    }
    out.push(m[1]);
  }
  return out;
}

const EXTRA = new Set(['dpdx','dpdy','textureSampleGrad','textureSample','textureSampleLevel','textureLoad','textureDimensions','fwidth']);
export function transpile(src) {
  const T = tokenize(src);
  let p = 0;
  const peek = (k = 0) => T[p + k];
  const eat = (t) => {
    if (t && T[p] !== t) throw new Error(`expected ${t} got ${T[p]} near ${T.slice(p - 8, p + 8).join(' ')}`);
    return T[p++];
  };
  const types = new Map(); // var -> 'i' | 'f'
  const typeOf = (t) => (/^(i32|u32)$/.test(t) ? 'i' : 'f');
  // a type: name<...>
  function parseType() {
    let t = eat();
    if (peek() === '<') {
      let d = 0;
      do {
        const x = eat();
        if (x === '<') d++;
        if (x === '>') d--;
        if (x === '>>') d -= 2;
        t += x;
      } while (d > 0);
    }
    return t;
  }
  function skipAttr() {
    while (peek() === '@') {
      eat('@');
      eat();
      if (peek() === '(') {
        let d = 0;
        do {
          const x = eat();
          if (x === '(') d++;
          if (x === ')') d--;
        } while (d > 0);
      }
    }
  }
  // expressions: returns { c: code, t: 'i'|'f'|'b' }
  const BIN = {
    '||': [1, 'OR'], '&&': [2, 'AND'], '==': [3, 'EQ'], '!=': [3, 'NE'], '<': [4, 'LT'], '>': [4, 'GT'], '<=': [4, 'LE'], '>=': [4, 'GE'],
    '&': [5, 'BAND'], '|': [5, 'BOR'], '+': [6, 'ADD'], '-': [6, 'SUB'], '*': [7, 'MUL'], '/': [7, 'DIV'], '%': [7, 'MOD'],
  };
  function expr(min = 0) {
    let l = unary();
    for (;;) {
      const op = peek();
      const b = BIN[op];
      if (!b || b[0] < min) break;
      eat();
      const r = expr(b[0] + 1);
      let fn = b[1];
      if (fn === 'DIV' && l.t === 'i' && r.t === 'i') fn = 'IDIV';
      const t = b[0] <= 4 ? 'b' : b[0] === 5 || (l.t === 'i' && r.t === 'i') ? 'i' : 'f';
      l = { c: `R.${fn}(${l.c},${r.c})`, t };
    }
    return l;
  }
  function unary() {
    if (peek() === '-') {
      eat();
      const e = unary();
      return { c: `R.NEG(${e.c})`, t: e.t };
    }
    if (peek() === '!') {
      eat();
      return { c: `R.NOT(${unary().c})`, t: 'b' };
    }
    return postfix(primary());
  }
  function args() {
    eat('(');
    const a = [];
    while (peek() !== ')') {
      a.push(expr());
      if (peek() === ',') eat(',');
    }
    eat(')');
    return a;
  }
  function primary() {
    const t = eat();
    if (t === '(') {
      const e = expr();
      eat(')');
      return { c: `(${e.c})`, t: e.t };
    }
    if (/^[\d.]/.test(t)) {
      const isInt = /^(\d+[ui]?|0x[0-9a-fA-F]+[ui]?)$/.test(t);
      return { c: String(parseFloat(t.replace(/[uifh]$/, ''))), t: isInt ? 'i' : 'f' };
    }
    if (t === 'true' || t === 'false') return { c: t, t: 'b' };
    let m;
    if ((m = /^vec([234])(f|i|u)?$/.exec(t))) {
      if (peek() === '<') parseTypeRest();
      const a = args();
      return { c: `R.ctor(${m[1]},[${a.map((x) => x.c).join(',')}])`, t: 'f' };
    }
    if ((m = /^mat([234])x([234])(f)?$/.exec(t))) {
      if (peek() === '<') parseTypeRest();
      const a = args();
      return { c: `R.mat(${m[1]},${m[2]},[${a.map((x) => x.c).join(',')}])`, t: 'f' };
    }
    if (t === 'bitcast') {
      eat('<');
      const to = eat();
      eat('>');
      const a = args();
      if (to !== 'u32') throw new Error('bitcast<' + to + '>');
      return { c: `R.bitcastU32(${a[0].c})`, t: 'i' };
    }
    if (t === 'i32' || t === 'u32' || t === 'f32') {
      const a = args();
      return { c: `R.${t}(${a[0].c})`, t: t === 'f32' ? 'f' : 'i' };
    }
    if (peek() === '(') {
      const a = args();
      const user = FNS.has(t);
      const c = user ? `F_${t}(${a.map((x) => x.c).join(',')})` : (RT[t] || EXTRA.has(t)) ? `R.${t}(${a.map((x) => x.c).join(',')})` : `env.call(${JSON.stringify(t)},[${a.map((x) => x.c).join(',')}])`;
      const ty = t === 'select' ? a[0].t : ['abs', 'min', 'max', 'clamp'].includes(t) ? a[0].t : user ? FNS.get(t) : 'f';
      return { c, t: ty };
    }
    return { c: `V_${t}`, t: types.get(t) ?? 'f', id: t };
  }
  function parseTypeRest() {
    let d = 0;
    do {
      const x = eat();
      if (x === '<') d++;
      if (x === '>') d--;
    } while (d > 0);
  }
  function postfix(e) {
    for (;;) {
      if (peek() === '.') {
        eat('.');
        const n = eat();
        if (/^[xyzwrgba]{1,4}$/.test(n)) e = { c: `R.SW(${e.c},'${n}')`, t: e.t };
        else e = { c: `${e.c}.${n}`, t: 'f' };
      } else if (peek() === '[') {
        eat('[');
        const i = expr();
        eat(']');
        e = { c: `R.IX(${e.c},${i.c},${JSON.stringify(e.c.slice(0, 40))})`, t: e.t === 'i' ? 'i' : 'f' };
      } else return e;
    }
  }
  // l-values: id (. name | [expr])*  -> assignment code
  function assign(lhsTokens, rhs) {
    // build path
    let q = 0;
    const id = lhsTokens[q++];
    const path = [];
    while (q < lhsTokens.length) {
      if (lhsTokens[q] === '.') {
        path.push({ k: 'm', n: lhsTokens[q + 1] });
        q += 2;
      } else if (lhsTokens[q] === '[') {
        // re-parse index
        let d = 0, s = q;
        do {
          if (lhsTokens[q] === '[') d++;
          if (lhsTokens[q] === ']') d--;
          q++;
        } while (d > 0);
        const save = [T, p];
        const sub = lhsTokens.slice(s + 1, q - 1);
        const tp = p;
        T.splice(p, 0, ...sub, ';');
        const ie = expr();
        eat(';');
        path.push({ k: 'i', c: ie.c });
        void save, void tp;
      } else throw new Error('lvalue ' + lhsTokens.join(' '));
    }
    if (!path.length) return `V_${id}=R.CL(${rhs});R.chk(V_${id},${JSON.stringify(id)});`;
    let base = `V_${id}`;
    for (let i = 0; i < path.length - 1; i++) base += path[i].k === 'm' ? `.${path[i].n}` : `[${path[i].c}]`;
    const last = path[path.length - 1];
    if (last.k === 'i') return `${base}[${last.c}]=R.CL(${rhs});`;
    if (/^[xyzwrgba]{1,4}$/.test(last.n)) {
      const k = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
      if (last.n.length === 1) return `${base}[${k[last.n]}]=(${rhs});R.chk(${base},${JSON.stringify(id)});`;
      return `{const _r=${rhs};${[...last.n].map((ch, j) => `${base}[${k[ch]}]=_r[${j}];`).join('')}}`;
    }
    return `${base}.${last.n}=R.CL(${rhs});R.chk(${base}.${last.n},${JSON.stringify(id + '.' + last.n)});`;
  }
  function block() {
    eat('{');
    let out = '';
    while (peek() !== '}') out += statement();
    eat('}');
    return out;
  }
  let stmtNo = 0;
  function statement() {
    const t = peek();
    if (t === ';') {
      eat();
      return '';
    }
    if (t === '{') return `{${block()}}`;
    if (t === 'let' || t === 'var' || t === 'const') {
      eat();
      if (peek() === '<') parseTypeRest();
      const n = eat();
      let ty = null;
      if (peek() === ':') {
        eat(':');
        ty = parseType();
      }
      let init = null;
      if (peek() === '=') {
        eat('=');
        init = expr();
      }
      eat(';');
      types.set(n, ty ? typeOf(ty) : init?.t === 'i' ? 'i' : 'f');
      const no = ++stmtNo;
      return `let V_${n}=R.CL(${init ? init.c : `R.zero(${JSON.stringify(ty)})`});R.where=${JSON.stringify(n)}+'#${no}';R.chk(V_${n},${JSON.stringify(n)});\n`;
    }
    if (t === 'if') {
      eat('if');
      const c = expr();
      let s = `if(R.cond(${c.c})){${block()}}`;
      if (peek() === 'else') {
        eat('else');
        if (peek() === 'if') s += `else{${statement()}}`;
        else s += `else{${block()}}`;
      }
      return s + '\n';
    }
    if (t === 'for') {
      eat('for');
      eat('(');
      const init = statement();
      const c = expr();
      eat(';');
      const lhs = [];
      while (peek() !== '++' && peek() !== '--' && peek() !== ')') lhs.push(eat());
      const op = eat();
      if (op !== ')') eat(')');
      const upd = op === '++' ? `V_${lhs[0]}=V_${lhs[0]}+1;` : op === '--' ? `V_${lhs[0]}=V_${lhs[0]}-1;` : '';
      return `{${init}for(;R.cond(${c.c});${upd.slice(0, -1)}){${block()}}}\n`;
    }
    if (t === 'break' || t === 'continue') {
      eat();
      eat(';');
      return t + ';';
    }
    if (t === 'return') {
      eat('return');
      if (peek() === ';') {
        eat(';');
        return 'return;';
      }
      const e = expr();
      eat(';');
      return `return R.CL(${e.c});\n`;
    }
    if (t === 'discard') {
      eat();
      eat(';');
      return 'return {discard:true};';
    }
    // assignment
    const lhs = [];
    while (!['=', '+=', '-=', '*=', '/='].includes(peek())) lhs.push(eat());
    const op = eat();
    const rhs = expr();
    eat(';');
    const lhsC = lhs.length === 1 ? `V_${lhs[0]}` : null;
    let r = rhs.c;
    if (op !== '=') {
      const cur = lhsC ?? (() => { throw new Error('compound on path'); })();
      r = `R.${{ '+=': 'ADD', '-=': 'SUB', '*=': 'MUL', '/=': 'DIV' }[op]}(${cur},${rhs.c})`;
    }
    const no = ++stmtNo;
    return `R.where=${JSON.stringify(lhs.join(''))}+'#${no}';` + assign(lhs, r) + '\n';
  }

  // first pass: find user functions' names and return types
  const FNS = new Map();
  for (let i = 0; i < T.length; i++) if (T[i] === 'fn') {
    const name = T[i + 1];
    let j = i;
    while (T[j] !== '->' && T[j] !== '{') j++;
    FNS.set(name, T[j] === '->' ? typeOf(T[j + 1]) : 'f');
  }
  let globals = '';
  let fns = '';
  let mainParams = [];
  while (p < T.length) {
    skipAttr();
    const t = peek();
    if (t === 'diagnostic' || t === 'enable' || t === 'requires') {
      while (eat() !== ';');
      continue;
    }
    if (t === 'struct') {
      eat();
      eat();
      eat('{');
      let d = 1;
      while (d > 0) {
        const x = eat();
        if (x === '{') d++;
        if (x === '}') d--;
      }
      if (peek() === ';') eat();
      continue;
    }
    if (t === 'var' || t === 'const') {
      eat();
      if (peek() === '<') parseTypeRest();
      const n = eat();
      eat(':');
      const ty = parseType();
      types.set(n, typeOf(ty));
      if (peek() === '=') throw new Error('global init');
      eat(';');
      globals += `let V_${n}=env.global(${JSON.stringify(n)},${JSON.stringify(ty)});\n`;
      continue;
    }
    if (t === 'fn') {
      eat('fn');
      const name = eat();
      eat('(');
      const params = [];
      while (peek() !== ')') {
        skipAttr();
        const pn = eat();
        eat(':');
        const pt = parseType();
        types.set(pn, typeOf(pt));
        params.push(pn);
        if (peek() === ',') eat(',');
      }
      eat(')');
      if (peek() === '->') {
        eat('->');
        skipAttr();
        parseType();
      }
      const body = block();
      if (name === 'main') {
        mainParams = params;
        fns += `function F_main(){${body}}\n`;
      } else fns += `function F_${name}(${params.map((x) => 'V_' + x).join(',')}){${body}}\n`;
      continue;
    }
    throw new Error('top level: ' + T.slice(p, p + 10).join(' '));
  }
  const code = `${globals}\n${mainParams.map((x) => `let V_${x}=env.input(${JSON.stringify(x)});`).join('\n')}\n${fns}\nF_main();return env.out(V_output);`;
  const R = Object.create(RT);
  R.zero = (ty) => {
    const m = /vec([234])/.exec(ty);
    return m ? Array(+m[1]).fill(0) : 0;
  };
  R.cond = (c) => !!c;
  return {
    code,
    run(env) {
      R.log = [];
      R.firstBad = null;
      R.chk = (v, name) => {
        if (R.firstBad) return;
        const bad = (x) => (Array.isArray(x) ? x.some(bad) : typeof x === 'number' && !Number.isFinite(x));
        if (bad(v)) R.firstBad = { name, where: R.where, v: JSON.stringify(v) };
      };
      // dpdx/dpdy from env
      R.dpdx = (a) => env.dd(a, 0);
      R.dpdy = (a) => env.dd(a, 1);
      R.fwidth = (a) => RT.ADD(RT.abs(env.dd(a, 0)), RT.abs(env.dd(a, 1)));
      R.textureSampleGrad = (t, s, uv, layer, gx, gy) => env.tex(t, uv, layer);
      R.textureSample = (t, s, uv) => env.tex(t, uv);
      R.textureSampleLevel = (t, s, uv, a, b) => env.tex(t, uv);
      R.textureLoad = (t, c) => env.tex(t, c);
      R.textureDimensions = (t) => env.dims(t);
      R.tsl_mod_vec2 = (x, y) => RT.SUB(x, RT.MUL(y, RT.floor(RT.DIV(x, y))));
      // eslint-disable-next-line no-new-func
      const f = new Function('R', 'env', code);
      const out = f(R, env);
      return { out, log: R.log, firstBad: R.firstBad };
    },
  };
}
