import * as THREE from 'three';
import { Fn, If, uniformArray, float, int, vec2, vec3, vec4, mix, smoothstep, clamp, floor, fract, dot, abs, max, pow, sin, sqrt, step, atan, length, select, dFdx, dFdy } from 'three/tsl';
import { TR_CHART } from '../sim/traceMap.js';
import { traceTap } from './tslGroom.js';
import { liveTexture } from './tslLook.js';
import { vn, fbm } from './tslSkin.js';
import { headL } from './tslFace.js';
import { wxRegionNode } from './tslBody.js';

/**
 * The weather on a figure's clothes and skin, his trace map and his tattoos by picture on the WebGPU path (FEAT-332 A15 stage 3,
 * WP-WGPU3E; docs/engine/rendering/renderer-core.md "The garments' weave and weather on WebGPU"), from the same uniforms as the
 * GLSL (the code that drives them is the same on both paths):
 *
 *   weatherRows(parts)            one uniform array (one buffer) of vec4 rows: the parts' arrays [holder, count] one after
 *                                 another, then the trace map's chart (TR_CHART, 5 rows a region); → { node, at: { name: row } }
 *   traceUV(W, p, rg, on)         operator/traceFig.js TRACE_GLSL trUV: a bind-pose point's place in his map, region rg's tile
 *   traceLookups(holder)          trA, trB, trX (level 0, following the map's holder: traceFig.js bind swaps it), trBody
 *   trStain(col, c, st), trGrain(p, sd)   TRACE_GLSL's look of a stain and of sand
 *   wxSurfNode(s, o)              operator/skinShader.js wxSurf on the figure's material (uSkM.y > .5): the water line, rime on
 *                                 the beard and brows, the map's wet, mud, snow and stains, glass's beads, wet cloth darker and
 *                                 glossier, mud caked and cracking, snow on what faces up, sweat's patches in cloth, stains, sand.
 *                                 The bare skin's own wet, sweat's sheen and beads are render/tslBody.js wetSkinNode's (laid before)
 *   tattooArtNode(s, o)           operator/shader.js TATTOO_ART: his tattoos by picture (uTatN boxes uTatP in his bind space, the
 *                                 picture its quarter of uTatTex), read with the bind point's own gradients
 *
 * Each block marked glsl:NAME holds the GLSL's own numbers (test/wgpu3e.test.js finds every literal of the GLSL block in it).
 */

const one = float(1);
const lin3 = (c) => pow(c, vec3(2.2));

/** The trace map's chart as rows (5 a region): [a, L], [d, span], [F, 0], [S, 0], tile; the GLSL's numbers as it writes them (5 places). */
const r5 = (x) => +(+x).toFixed(5);
export const TRACE_ROWS = (() => {
  const out = new Float32Array(TR_CHART.length * 20);
  TR_CHART.forEach((C, i) => {
    const row = [...C.a.map(r5), +C.L.toFixed(5), ...C.d.map(r5), +C.span.toFixed(2), ...C.F.map(r5), 0, ...C.S.map(r5), 0, ...C.tile.map(r5)];
    out.set(row, i * 20);
  });
  return out;
})();
const CHART_ROWS = 5;
const TRACE_N = TR_CHART.length * CHART_ROWS;

/**
 * One uniform array of vec4 rows for the parts (each [name, holder, count]: the holder's value a flat array of count × 4, or
 * an array of Vector4 / Matrix4), the trace chart after them (row at.chart). Refilled each render (render/tslFace.js vec4s).
 */
export function weatherRows(parts) {
  const all = [...parts.map(([name, h, k]) => [name, flat(h), k]), ['chart', { value: TRACE_ROWS }, TRACE_N]];
  const at = {};
  let total = 0;
  for (const [name, , k] of all) (at[name] = total), (total += k);
  const rows = Array.from({ length: total }, () => new THREE.Vector4());
  const fill = () => {
    for (const [name, h, k] of all) {
      const v = h.value;
      if (v) for (let i = 0; i < k; i++) rows[at[name] + i].set(v[i * 4] ?? 0, v[i * 4 + 1] ?? 0, v[i * 4 + 2] ?? 0, v[i * 4 + 3] ?? 0);
    }
  };
  fill();
  const node = uniformArray(rows, 'vec4').onRenderUpdate(fill);
  node.fillRows = fill;
  node.at = at;
  return { node, at, rows, row: (name, i) => node.element(int(at[name] + i)) };
}
/** A holder whose value vec4s reads as a flat array: Matrix4s and Vector4s flattened (each read: they change in place). */
function flat(h) {
  return {
    get value() {
      const v = h?.value;
      if (!Array.isArray(v) || !v.length || typeof v[0] === 'number') return v;
      const out = [];
      for (const e of v) {
        if (e?.isMatrix4) out.push(...e.elements);
        else if (e?.isVector4) out.push(e.x, e.y, e.z, e.w);
        else out.push(0, 0, 0, 0);
      }
      return out;
    },
  };
}

/* glsl:trace */
const trH = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const trN = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  return mix(mix(trH(i), trH(i.add(vec2(1, 0))), f.x), mix(trH(i.add(vec2(0, 1))), trH(i.add(1)), f.x), f.y);
}).setLayout({ name: 'tsl_trN', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
/** TRACE_GLSL trUV(p, r): W the rows (weatherRows), rg the region (int node), on uTrOn. */
export function traceUV(W, p, rg, on) {
  const R = (k) => W.node.element(rg.mul(CHART_ROWS).add(W.at.chart + k));
  const A = R(0), D = R(1), F = R(2), S = R(3), T = R(4);
  const q = p.sub(A.xyz);
  const n = T.zw.mul(on.y).toVar();
  const v0 = dot(q, D.xyz).div(A.w);
  const u0 = atan(dot(q, S.xyz), dot(q, F.xyz)).div(D.w.mul(6.2831853)).add(0.5);
  const tx = vec2(u0, v0).mul(n).mul(1.7).toVar();
  const u1 = u0.add(trN(tx).sub(0.5).mul(1.3).div(n.x));
  const v1 = v0.add(trN(tx.add(17.3)).sub(0.5).mul(1.3).div(n.y));
  const u = clamp(u1, float(0.5).div(n.x), one.sub(float(0.5).div(n.x)));
  const v = clamp(v1, float(0.5).div(n.y), one.sub(float(0.5).div(n.y)));
  return T.xy.add(vec2(u, v).mul(T.zw));
}
/** TRACE_GLSL trA, trB, trX, trBody on his map's holder (uTr). */
export function traceLookups(holder) {
  const tap = (uv) => traceTap(holder, uv);
  const trA = (uv, l) => tap(vec2(uv.x.mul(0.5), uv.y.add(l).mul(0.2)));
  const trB = (uv, l) => tap(vec2(uv.x.mul(0.5).add(0.5), uv.y.add(l).mul(0.2)));
  const trX = (uv) => tap(vec2(uv.x.mul(0.5), uv.y.add(4).mul(0.2)));
  const trBody = (uv) => {
    const a0 = trA(uv, 0).toVar(), a1 = trA(uv, 1).toVar(), b0 = trB(uv, 0).toVar(), b1 = trB(uv, 1).toVar();
    const s = a0.w.add(a1.w).add(1e-4);
    const c = vec4(b0.rgb.mul(b0.rgb), b0.w).mul(a0.w).add(vec4(b1.rgb.mul(b1.rgb), b1.w).mul(a1.w)).div(s);
    return { a: max(a0, a1), c: vec4(pow(c.rgb, vec3(2.2)), c.w) };
  };
  return { trA, trB, trX, trBody };
}
export const trStain = (col, c, st) => {
  const s = c.rgb.mul(mix(1.0, 0.5, c.w));
  return mix(col, mix(col.mul(s).mul(2.6), s, 0.35), clamp(st, 0.0, 1.0));
};
export const trGrain = (p, sd) => {
  const a = step(one.sub(sd.mul(0.7)), fract(sin(dot(floor(p.mul(900)), vec3(12.9898, 78.233, 37.719))).mul(43758.5453)));
  const b = step(one.sub(sd.mul(0.35)), fract(sin(dot(floor(p.mul(420)), vec3(39.3468, 11.135, 83.155))).mul(43758.5453)));
  return max(a, b);
};
/* /glsl:trace */

/**
 * skinShader.js wxSurf on the figure's colour and roughness (sc, sr: vars, changed in place; em a var the glass's glints add to):
 * o { p (bind pose), vG, id (the part, float), up (the world normal's y), U4 (the material's vec4 by key), W (weatherRows with
 * uWx, uWxS, uWxE), tr (traceLookups), mud (uMud) }. Run inside its caller's Fn (the figure's after()).
 */
export function wxSurfNode({ sc, sr, em }, { p, vG, id, up, W, tr, on, mud }) {
  const is = (...ks) => ks.map((k) => abs(id.sub(k)).lessThan(0.5)).reduce((a, b) => a.or(b));
  const rgF = wxRegionNode(p, vG);
  const rg = int(rgF.add(0.5)).toVar();
  const Wx = W.node.element(rg.add(W.at.uWx)).toVar();
  const WS = W.node.element(rg.add(W.at.uWxS)).toVar();
  const E0 = W.row('uWxE', 0), E1 = W.row('uWxE', 1);
  const ta = vec4(0).toVar(), tc = vec4(0).toVar(), tsn = float(0).toVar(), rime = float(0).toVar();
  /* glsl:wxSurf */
  const hard = is(7, 5), skin = is(1, 16, 20);
  If(E1.y.greaterThan(0), () => {
    Wx.x.assign(max(Wx.x, E1.y.mul(one.sub(smoothstep(E1.x.sub(0.025), E1.x.add(0.012), p.y.add(vn(p.mul(30)).mul(0.01)))))));
  });
  If(E1.z.greaterThan(0).and(vG.x.greaterThan(2.5)).and(vG.x.lessThan(3.5)).and(p.z.greaterThan(0.03)), () => {
    const h = headL(p);
    const a = smoothstep(-0.03, -0.08, h.y).mul(one.sub(smoothstep(-0.16, -0.2, h.y)));
    const b = smoothstep(0.03, 0.05, h.y).mul(one.sub(smoothstep(0.07, 0.09, h.y)));
    rime.assign(E1.z.mul(max(a, b)).mul(vn(p.mul(260)).mul(0.5).add(0.5)));
  });
  If(on.x.greaterThan(0.5), () => {
    const tuv = traceUV(W, p, rg, on).toVar();
    If(hard, () => {
      ta.assign(tr.trA(tuv, 3));
      const c = tr.trB(tuv, 3);
      tc.assign(vec4(pow(c.rgb.mul(c.rgb), vec3(2.2)), c.w));
    }).Else(() => {
      const B = tr.trBody(tuv);
      ta.assign(B.a);
      tc.assign(B.c);
    });
    const tn = vn(p.mul(90)).mul(0.8).add(0.6).toVar();
    ta.w.assign(clamp(ta.w.mul(tn), 0.0, 1.0));
    ta.y.assign(clamp(sqrt(ta.y).mul(tn), 0.0, 1.0));
    If(hard.not(), () => {
      Wx.x.assign(max(Wx.x, smoothstep(0.05, 0.6, ta.x.mul(tn))));
      Wx.y.assign(max(Wx.y, ta.y));
      tsn.assign(clamp(tr.trX(tuv).x.mul(1.3), 0.0, 1.0));
    });
  });
  If(Wx.x.add(Wx.y).add(Wx.z).add(Wx.w).add(rime).add(ta.x).add(ta.z).add(ta.w).add(WS.w).add(tsn).greaterThan(0), () => {
    If(hard.and(ta.x.add(ta.w).greaterThan(0)), () => {
      const q = headL(p).xy.mul(420);
      const hb = fract(sin(dot(floor(q), vec2(127.1, 311.7))).mul(43758.5453)).toVar();
      const bo = vec2(fract(hb.mul(13.7)), fract(hb.mul(7.3))).sub(0.5).mul(0.3);
      const rb = fract(hb.mul(31.1)).mul(0.28).add(0.16).toVar();
      const fq = fract(q).sub(0.5).sub(bo).toVar();
      const bead = step(hb, ta.x.mul(1.1)).mul(one.sub(smoothstep(rb.mul(0.7), rb, length(fq)))).toVar();
      const lc = select(ta.w.greaterThan(0.01), tc.rgb, vec3(0.8)).toVar();
      sc.assign(mix(sc, sc.mul(lc.mul(1.6).add(0.5)).add(lc.mul(0.02)), ta.w.mul(0.75)));
      sr.assign(mix(sr, 0.45, ta.w.mul(0.6)));
      sc.assign(mix(sc, lc.mul(0.3).add(sc.mul(0.25)), bead.mul(0.75)));
      sr.assign(mix(sr, 0.03, bead));
      em.addAssign(vec3(0.7).mul(bead).mul(one.sub(smoothstep(0.0, rb.mul(0.35), length(fq.add(vec2(0.3, -0.3).mul(rb)))))));
      Wx.x.assign(0);
    });
    // wet: darker and glossier (the bare skin's: render/tslBody.js wetSkinNode, before)
    sc.mulAssign(mix(one, select(skin, one, float(0.6)), Wx.x));
    sr.assign(mix(sr, select(skin, sr, float(0.3)), Wx.x));
    If(Wx.y.greaterThan(0).and(mud.x.add(mud.y).add(mud.z).lessThanEqual(0)), () => {
      const mn = fbm(p.mul(18)).mul(0.6).add(fbm(p.mul(55)).mul(0.4)).toVar();
      const mf = smoothstep(0.35, 0.75, Wx.y.mul(mn.mul(0.9).add(0.55))).toVar();
      const mc0 = select(E0.x.add(E0.y).add(E0.z).greaterThan(0), lin3(E0.rgb), lin3(vec3(0.42, 0.34, 0.24))).toVar();
      const dr = max(E0.w, select(ta.y.greaterThan(0.01), one.sub(smoothstep(0.1, 0.5, ta.x)), float(0))).toVar();
      const mc = mix(mc0.mul(0.72), mix(mc0, vec3(dot(mc0, vec3(0.33))), 0.25).mul(1.45), dr);
      const ck = dr.mul(one.sub(smoothstep(0.0, 0.06, abs(vn(p.mul(70)).sub(0.5)))));
      mf.mulAssign(one.sub(ck.mul(0.55)).sub(dr.mul(0.35).mul(step(0.72, vn(p.mul(24))))));
      sc.assign(mix(sc, mc.mul(mn.mul(0.3).add(0.85)), mf));
      sr.assign(mix(sr, mix(0.38, 0.92, dr), mf));
    });
    If(rime.greaterThan(0), () => {
      sc.assign(mix(sc, vec3(0.82, 0.86, 0.9), rime));
      sr.assign(mix(sr, 0.6, rime));
    });
    If(Wx.z.add(tsn).greaterThan(0), () => {
      const s = max(Wx.z.mul(smoothstep(0.15, 0.7, up)).mul(vn(p.mul(40)).mul(0.45).add(0.55)), tsn.mul(smoothstep(-0.15, 0.35, up)).mul(vn(p.mul(40)).mul(0.2).add(0.8))).toVar();
      sc.assign(mix(sc, vec3(0.86, 0.88, 0.9), s));
      sr.assign(mix(sr, 0.75, s));
    });
    // sweat: dark patches in cloth (its sheen on the skin: wetSkinNode's)
    If(Wx.w.greaterThan(0).and(skin.not()), () => {
      const pt = smoothstep(0.4, 0.7, fbm(p.mul(9))).mul(Wx.w);
      sc.mulAssign(one.sub(pt.mul(0.35)));
    });
    If(hard.not(), () => {
      const st = ta.w.toVar(), scl = tc.toVar();
      If(WS.w.mul(0.7).greaterThan(st), () => {
        st.assign(WS.w.mul(0.7).mul(smoothstep(0.3, 0.6, vn(p.mul(22)))));
        scl.assign(vec4(lin3(WS.rgb), 1));
      });
      If(st.greaterThan(0.005), () => {
        sc.assign(trStain(sc, scl, st.mul(select(skin, float(0.85), one))));
        sr.assign(mix(sr, mix(0.18, sr, scl.w), st));
      });
    });
    If(ta.z.greaterThan(0.01), () => {
      const g = trGrain(p, ta.z).toVar();
      sc.assign(mix(sc, lin3(vec3(0.74, 0.64, 0.46)).mul(fract(sin(dot(floor(p.mul(900)), vec3(3.1, 7.7, 1.3))).mul(91.7)).mul(0.5).add(0.75)), g));
      sr.assign(mix(sr, 0.95, g));
    });
  });
  /* /glsl:wxSurf */
}

const NO_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
/**
 * shader.js TATTOO_ART on sc (a var): o { p (vObj), W (weatherRows with uTatP: 4 rows a box, its matrix's columns), n (uTatN),
 * tex (uTatTex's holder), gOx, gOy (p's gradients, taken at the caller's top before any branch; else here) }.
 */
export function tattooArtNode(sc, { p, W, n, tex, gOx = dFdx(p).toVar(), gOy = dFdy(p).toVar() }) {
  // (shader.js's blank NO_TATTOO is filtered nearest: three builds such a texture as a plain load, no sampler, and the picture
  // swapped in later would be read through that program unfiltered; a filtered blank till then)
  const holder = { get value() { const v = tex?.value; return v?.isTexture && v.minFilter !== THREE.NearestFilter ? v : NO_TEX; } };
  /* glsl:tattooArt */
  for (let i = 0; i < 4; i++) {
    const c = (k) => W.row('uTatP', i * 4 + k);
    const tq = c(0).xyz.mul(p.x).add(c(1).xyz.mul(p.y)).add(c(2).xyz.mul(p.z)).add(c(3).xyz).toVar();
    const tm = (g) => c(0).xyz.mul(g.x).add(c(1).xyz.mul(g.y)).add(c(2).xyz.mul(g.z));
    const uv = vec2(tq.x.add(0.5).add(i).mul(0.25), tq.y.add(0.5));
    // (sampled with its gradients: outside the box too, its cover nought there; no branch round a texture read)
    const ti = liveTexture(holder, uv).grad(tm(gOx).xy.mul(vec2(0.25, 1)), tm(gOy).xy.mul(vec2(0.25, 1))).toVar();
    const inBox = abs(tq.x).lessThan(0.5).and(abs(tq.y).lessThan(0.5)).and(tq.z.greaterThan(0)).and(tq.z.lessThan(0.5)).and(n.greaterThan(i));
    sc.assign(mix(sc, ti.rgb.mul(0.8), ti.a.mul(0.88).mul(select(inBox, one, float(0)))));
  }
  /* /glsl:tattooArt */
}

