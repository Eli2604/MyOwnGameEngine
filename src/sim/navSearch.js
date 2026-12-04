/**
 * The one search (PLAN3 EE; sim/nav.js has the world's grid, the profiles and the steering): one
 * binary heap, one A* (Dijkstra with no heuristic), string pulling. No imports: any graph may use
 * it (the streets, a building's rooms, the monkeys' trees, the climbing gym's way-points).
 *
 *   new Heap(): push(key, node), pop() (least key; ties first pushed first), size, lastCost
 *   search(o) → R: see sim/nav.js
 *   stringPull(pts, clear)
 */
/** A binary min-heap of (key, node), ties in the order pushed. */
export class Heap {
  constructor() {
    this.f = [];
    this.s = [];
    this.v = [];
    this.seq = 0;
    this.lastKey = 0;
  }
  get size() {
    return this.v.length;
  }
  /** The key of the node last popped. */
  get lastCost() {
    return this.lastKey;
  }
  clear() {
    this.f.length = this.s.length = this.v.length = 0;
    this.seq = 0;
  }
  push(key, node) {
    const f = this.f, s = this.s, v = this.v;
    let i = v.length;
    const q = this.seq++;
    f.push(key);
    s.push(q);
    v.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[p] < key || (f[p] === key && s[p] < q)) break;
      f[i] = f[p];
      s[i] = s[p];
      v[i] = v[p];
      i = p;
    }
    f[i] = key;
    s[i] = q;
    v[i] = node;
  }
  pop() {
    const f = this.f, s = this.s, v = this.v;
    const top = v[0];
    this.lastKey = f[0];
    const lf = f.pop(), ls = s.pop(), lv = v.pop();
    const n = v.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && (f[c + 1] < f[c] || (f[c + 1] === f[c] && s[c + 1] < s[c]))) c++;
        if (lf < f[c] || (lf === f[c] && ls < s[c])) break;
        f[i] = f[c];
        s[i] = s[c];
        v[i] = v[c];
        i = c;
      }
      f[i] = lf;
      s[i] = ls;
      v[i] = lv;
    }
    return top;
  }
}

// the dense stores, pooled by size (a search's arrays not allocated nor cleared each time: a stamp
// per node says which search wrote it)
const POOL = new Map();
function denseStore(size) {
  let S = POOL.get(size);
  if (!S) {
    if (POOL.size > 6) POOL.clear();
    S = { g: new Float64Array(size), prev: new Int32Array(size), stamp: new Uint32Array(size), closed: new Uint32Array(size), via: new Map(), gen: 0, busy: false };
    POOL.set(size, S);
  }
  if (S.busy) S = { g: new Float64Array(size), prev: new Int32Array(size), stamp: new Uint32Array(size), closed: new Uint32Array(size), via: new Map(), gen: 0, busy: false }; // (a search inside a search)
  S.gen = (S.gen + 1) >>> 0;
  if (S.gen === 0) {
    S.stamp.fill(0);
    S.closed.fill(0);
    S.gen = 1;
  }
  S.via.clear();
  S.busy = true;
  const gen = S.gen;
  return {
    S,
    getG: (k) => (S.stamp[k] === gen ? S.g[k] : Infinity),
    set: (k, g, p, via) => {
      S.stamp[k] = gen;
      S.g[k] = g;
      S.prev[k] = p;
      if (via !== undefined) S.via.set(k, via);
      else if (S.via.size) S.via.delete(k);
    },
    prevOf: (k) => (S.stamp[k] === gen ? S.prev[k] : -1),
    viaOf: (k) => S.via.get(k),
    close: (k) => (S.closed[k] = gen),
    isClosed: (k) => S.closed[k] === gen,
    done: () => (S.busy = false),
    none: -1,
  };
}
function mapStore() {
  const G = new Map(), P = new Map(), V = new Map(), C = new Set();
  return {
    getG: (k) => G.get(k) ?? Infinity,
    set: (k, g, p, via) => {
      G.set(k, g);
      P.set(k, p);
      if (via !== undefined) V.set(k, via);
      else V.delete(k);
    },
    prevOf: (k) => (P.has(k) ? P.get(k) : null),
    viaOf: (k) => V.get(k),
    close: (k) => C.add(k),
    isClosed: (k) => C.has(k),
    done: () => {},
    none: null,
  };
}

/**
 * One A* (see the module's head). Nodes are integers 0..size-1 (o.size: typed arrays) or anything
 * a Map keys. A node popped with a cost above its best is skipped; each node expanded once.
 */
export function search(o) {
  const dense = o.size > 0;
  const st = dense ? denseStore(o.size) : mapStore();
  const H = new Heap();
  const h = o.h ?? (() => 0);
  const next = o.next;
  const maxNodes = o.maxNodes ?? Infinity, maxCost = o.maxCost ?? Infinity;
  const starts = o.starts ?? [[o.start, 0]];
  for (const [k, g0] of starts) {
    if (g0 < st.getG(k)) {
      st.set(k, g0, st.none);
      H.push(g0 + h(k), k);
    }
  }
  const goal = o.goal, isGoal = o.isGoal;
  let end = null, found = false, expanded = 0;
  let closest = starts[0]?.[0], ch = Infinity;
  let curG = 0, cur = null;
  const add = (to, cost, via) => {
    const g = curG + cost;
    if (!(g < st.getG(to)) || g > maxCost) return;
    if (st.isClosed(to)) return;
    st.set(to, g, cur, via);
    H.push(g + h(to), to);
  };
  try {
    while (H.size) {
      const k = H.pop();
      if (st.isClosed(k)) continue;
      const g = st.getG(k);
      if (o.stop && o.stop(k, g)) break;
      st.close(k);
      const hk = h(k);
      if (hk < ch) {
        ch = hk;
        closest = k;
      }
      if ((goal !== undefined && k === goal) || (isGoal && isGoal(k, g))) {
        end = k;
        found = true;
        break;
      }
      if (expanded++ >= maxNodes) break;
      cur = k;
      curG = g;
      next(k, add, g);
    }
  } finally {
    st.done();
  }
  const R = {
    found,
    end,
    expanded,
    closest,
    g: st.getG,
    prev: st.prevOf,
    via: st.viaOf,
    reached: (k) => st.getG(k) < Infinity,
    closed: st.isClosed,
    path(k = end) {
      const out = [];
      if (k === null || k === undefined || !(st.getG(k) < Infinity)) return out;
      for (let c = k, n = 0; c !== st.none && c !== undefined && n < 1e7; c = st.prevOf(c), n++) out.push(c);
      return out.reverse();
    },
  };
  // (the dense store's arrays go back to the pool; what R reads stays valid till the next search of that size)
  return R;
}

/** Leave out the points a straight line between two can skip (clear(a, b): may it go straight?). */
export function stringPull(pts, clear) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) if (clear(pts[i], pts[j], i, j)) break;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

