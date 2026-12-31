import * as THREE from 'three';
import {
  Fn, If, float, int, vec2, vec3, vec4, attribute, varying, property, materialReference, reference, positionView, positionViewDirection, normalWorldGeometry, materialOpacity,
  mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, min, pow, sin, cos, sqrt, exp, sign, step, select, dFdx, dFdy, length, cross, frontFacing,
} from 'three/tsl';
import { MAT_GLOBAL } from './materials.js';
import { SEAM_REACH } from '../operator/clothFigure.js';
import { HEM } from '../operator/clothFolds.js';
import { liveTexture, surfaceNormalView } from './tslLook.js';
import { weatherRows, traceLookups, traceUV, trStain, trGrain } from './tslWeather.js';

/**
 * A garment's surface on the WebGPU path (FEAT-332 A15 stage 3, WP-WGPU3E; docs/engine/rendering/renderer-core.md "The
 * garments' weave and weather on WebGPU"): operator/clothFigure.js's 'clothFigure:157' fragment in TSL, from the garment
 * material's own uniforms (userData.cloth: the code that drives them, the weather, the trace map's bind, the hits' holes, the
 * fabric's scan coming in, is the same on both paths):
 *
 *   clothNode(m, base)  → { color, rough, metal, normal, opacity, mask, pre }
 *     - the holes (FEAT-273, uHoA, uHoB, uHoN: a round's or a blade's line across his surface): cut out, their edge frayed dark
 *     - the print by the pattern's coordinates (stripes, check, camo, dots, herringbone, the cross)
 *     - the fabric (FABRIC_GLSL fabW): the scan's light and dark and its normal (garments.json scans), else the weave's relief
 *       (plain, twill, knit, leather, ripstop, canvas, satin), the strain's wrinkles, the ripstop's grid, the yarn's slubs,
 *       the soft crumple, the seam turned in, its welt and stitches; each faded to its mean under ~2 pixels
 *     - the weather by his region (uWxR, uWxE, uWxS): wet to the water line, sweat's patches, wet darker, mud in the ground's
 *       colour; the trace map close up (wet, mud, stains, sand, the snow lying), the far stain's tint; snow on what faces up
 *     - the roughness wet and by the weave, the relief on the surface's own normal (Mikkelsen's surface gradient, from
 *       surfaceNormalView()), the specular AA (garments.json specAA), a sheer cloth's light through its weave (uOpen)
 *     - the faux fur's and the hair-like cloths' pile (uFur, uFur2), the glitter's sequins (a share of them by the tier and the
 *       distance) and its finer dust (uGlt2, uGlt3: FEAT-408, WP-CLOTHMAT), as emissive
 *   The sheen by fabric is the physical material's own (matUnique's sheen, sheenRoughness: three's node material reads them).
 *     - the folds at his bent joints, the rolled hems' lips and grooves, a boot's sole and laces (FEAT-494, WP-GARMENTS2:
 *       operator/clothFolds.js's fragment, the fold's amount from its attributes per pixel; its bump after the specular AA)
 *   Not here: the vertex stage (wet cloth clinging to the skin, the soft-body jiggle; the folds' puff and the hem's lift):
 *   the garment at its drape.
 *
 * Each block marked glsl:NAME holds the GLSL's own numbers (test/wgpu3e.test.js finds every literal of the GLSL block in it).
 */

const one = float(1);

// clothFigure.js clH, clN
const clH = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const clN = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  return mix(mix(clH(i), clH(i.add(vec2(1, 0))), f.x), mix(clH(i.add(vec2(0, 1))), clH(i.add(vec2(1, 1))), f.x), f.y);
}).setLayout({ name: 'tsl_clN', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

/**
 * A 1 × 1 texel, filtered (a scan not in yet: sampled, its share nought by uScan.x); one for each map (two nodes on one texture
 * share one binding, and the scan's two maps would then be read through one).
 */
const texel = (rgba) => {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};
const NO_SCAN_A = texel([128, 128, 128, 255]), NO_SCAN_N = texel([128, 128, 255, 255]);
const follow = (h, none) => ({ get value() { return h?.value?.isTexture ? h.value : none; } });

/** An attribute of the garment's geometry as a varying, or a default where its geometry has none. */
const attr = (name, type, dflt, flat = false) =>
  Fn((builder) => {
    if (!builder.geometry?.hasAttribute?.(name)) return dflt;
    const v = varying(attribute(name, type));
    return flat ? v.setInterpolation('flat') : v;
  })();

/** FABRIC_GLSL fabW: q (m), fw (the pixel's footprint), sd (from the seam), sg (its way), det (uMatWx.y) → { al, G, R, S } (vars). */
function fabric({ q, fw, sd, sg, det, U, str, scanA, scanN }) {
  const { Fab, Fab2, Scan, ScM, ScF, Wr, Fur, Fur2 } = U;
  const G = vec2(0).toVar('tsl_fabG'), R = float(0).toVar('tsl_fabR'), S4 = vec4(0).toVar('tsl_fabS'), al = float(1).toVar('tsl_fabAl');
  /* glsl:fabric */
  const TP = 6.2831853;
  const k = int(Fab.x.add(0.5)).toVar(), p = Fab.y, A = Fab.z, S = Fab.w.toVar();
  const a = one.sub(smoothstep(0.3, 0.7, fw.div(p))).mul(det).toVar();
  If(Scan.x.greaterThan(0.5), () => {
    const LU = vec3(0.2126, 0.7152, 0.0722);
    const sca = one.sub(smoothstep(0.3, 0.7, fw.div(ScF))).mul(det).toVar();
    al.mulAssign(mix(1.0, dot(scanA, LU).div(max(0.002, dot(ScM, LU))), Scan.z.mul(mix(0.35, 1.0, sca)).mul(det)));
    const nx = scanN.xy.mul(2).sub(1).toVar();
    G.assign(sca.mul(Scan.w).mul(nx.negate().div(sqrt(max(0.05, one.sub(dot(nx, nx)))))));
    R.assign(sca.mul(0.06).mul(scanN.z.sub(0.5)));
    a.assign(0);
    S.assign(0);
    k.assign(-1);
  });
  If(a.greaterThan(0), () => {
    const s = q.mul(float(TP).div(p)).toVar();
    const h = float(0).toVar(), g = vec2(0).toVar();
    If(k.equal(1).or(k.equal(4)).or(k.equal(5)).or(k.equal(6)), () => {
      const su = sin(s.x).toVar(), cu = cos(s.x).toVar(), sv = sin(s.y), cv = cos(s.y);
      If(k.equal(6), () => {
        su.assign(sin(s.x.mul(0.25)));
        cu.assign(cos(s.x.mul(0.25)).mul(0.25));
      });
      h.assign(su.mul(sv).mul(0.5).add(abs(su).add(abs(sv)).mul(0.25)).sub(0.25));
      g.assign(vec2(cu.mul(sv).mul(0.5).add(sign(su).mul(cu).mul(0.25)), su.mul(cv).mul(0.5).add(sign(sv).mul(cv).mul(0.25))));
    })
      .ElseIf(k.equal(2), () => {
        const d = s.x.add(s.y);
        h.assign(sin(d).mul(0.7).add(sin(s.x.mul(2)).mul(0.3)));
        g.assign(vec2(cos(d).mul(0.7).add(cos(s.x.mul(2)).mul(0.6)), cos(d).mul(0.7)));
      })
      .ElseIf(k.equal(3), () => {
        const cu = fract(q.x.div(p)).sub(0.5).toVar();
        const ph = q.y.div(p.mul(0.8)).add(abs(cu).mul(1.4)).mul(TP).toVar();
        h.assign(cos(ph).mul(0.5).sub(cos(s.x).mul(0.3)));
        g.assign(vec2(sin(ph).mul(-0.7).mul(sign(cu)).add(sin(s.x).mul(0.3)), sin(ph).mul(-0.625)));
      })
      .Else(() => {
        const t = q.div(p).toVar();
        const n0 = clN(t).toVar(), n1 = clN(t.add(vec2(0.25, 0))), n2 = clN(t.add(vec2(0, 0.25)));
        h.assign(n0.sub(0.5));
        g.assign(vec2(n1.sub(n0), n2.sub(n0)).mul(4).div(TP));
      });
    G.assign(g.mul(A.mul(0.4).mul(TP).mul(a)));
    al.addAssign(A.mul(0.3).mul(a).mul(h));
    R.assign(a.mul(0.06).mul(h));
  });
  If(str.x.greaterThan(0.01).and(Wr.y.greaterThan(0)), () => {
    const L = Wr.x;
    const aw = one.sub(smoothstep(0.3, 0.7, fw.div(L))).mul(det).toVar();
    If(aw.greaterThan(0), () => {
      const e = str.yz.div(max(1e-4, length(str.yz))).toVar();
      const wn = Wr.z.mul(TP).mul(clN(q.div(L.mul(2.5)).add(3.7)).sub(0.5)).toVar();
      const env = smoothstep(0.15, 0.65, clN(q.div(L.mul(4)).add(vec2(9.1, 1.3))));
      const Wk = min(str.x, 1.0).mul(Wr.y).mul(aw).mul(env).toVar();
      const wt0 = max(vec4(e.x, e.y, e.x.negate(), e.y.negate()), 0.0);
      const wt1 = wt0.mul(wt0);
      const wt = wt1.div(max(1e-4, wt1.x.add(wt1.y).add(wt1.z).add(wt1.w))).toVar();
      const R2 = 0.70710678;
      const D = [vec2(1, 0), vec2(R2, R2), vec2(0, 1), vec2(-R2, R2)];
      for (let i = 0; i < 4; i++) {
        const w = [wt.x, wt.y, wt.z, wt.w][i];
        const ph = dot(q, D[i]).mul(TP).div(L).add(wn).toVar();
        G.addAssign(D[i].mul(Wk.mul(w).mul(cos(ph))));
        al.mulAssign(Wk.mul(w).mul(sin(ph)).mul(0.1).add(1));
      }
    });
  });
  If(k.equal(4), () => {
    const Gr = 0.0055;
    const ag = one.sub(smoothstep(0.3, 0.7, fw.div(Gr * 0.18))).mul(det).toVar();
    If(ag.greaterThan(0), () => {
      const e = fract(q.div(Gr).add(0.5)).sub(0.5).toVar();
      const b = exp(e.mul(e).negate().div(0.0016)).toVar();
      G.addAssign(vec2(e.x.mul(-2).div(0.0016).mul(b.x), e.y.mul(-2).div(0.0016).mul(b.y)).mul(ag.mul(0.012)));
      al.mulAssign(ag.mul(0.06).mul(b.x.add(b.y)).add(1));
    });
  });
  If(S.greaterThan(0), () => {
    const a1 = one.sub(smoothstep(0.3, 0.7, fw.div(p.mul(1.6)))).mul(det).toVar(), a2 = one.sub(smoothstep(0.3, 0.7, fw.mul(140))).mul(det).toVar();
    const st = select(a1.greaterThan(0), clN(vec2(q.x.div(p.mul(1.6)), q.y.mul(22))), float(0.5));
    const st2 = select(a2.greaterThan(0), clN(vec2(q.x.mul(140), q.y.mul(7)).add(9)), float(0.5));
    al.mulAssign(S.mul(st.sub(0.5).mul(a1).add(st2.sub(0.5).mul(0.7).mul(a2))).add(1));
  });
  {
    const cq = q.mul(24).toVar();
    const c0 = clN(cq).toVar(), c1 = clN(cq.add(vec2(0.2, 0))), c2 = clN(cq.add(vec2(0, 0.2)));
    G.addAssign(vec2(c1.sub(c0), c2.sub(c0)).mul(det.mul(0.003).mul(24)).div(0.2));
    al.mulAssign(c0.sub(0.5).mul(0.08).add(1));
  }
  const gl = length(sg).toVar();
  If(sd.lessThan(0.014).and(gl.greaterThan(0.2)), () => {
    const tn = sg.div(gl).toVar();
    const x = clamp(sd.div(0.005), 0.0, 1.0).toVar();
    const fo = one.sub(x.mul(x).mul(float(3).sub(x.mul(2)))).toVar();
    const rw = sd.sub(0.0085).div(0.0028).toVar();
    const rg = exp(rw.mul(rw).negate()).toVar();
    G.addAssign(tn.mul(det.mul(x.mul(one.sub(x)).mul(0.0008 * 6).div(0.005).sub(rw.mul(0.0004 * 2).div(0.0028).mul(rg)))));
    al.mulAssign(one.sub(fo.mul(0.36)).mul(rg.mul(0.07).add(1)));
    R.addAssign(fo.mul(0.06));
    const sa = one.sub(smoothstep(0.0007, 0.002, fw)).mul(det).toVar();
    const dl = sd.sub(0.0068).div(0.00055).toVar();
    const th = exp(dl.mul(dl).negate()).toVar();
    If(sa.greaterThan(0), () => {
      const ds = fract(dot(q, vec2(tn.y.negate(), tn.x)).div(Fab2.w)).toVar();
      const dash = smoothstep(0.0, 0.1, ds).mul(one.sub(smoothstep(0.7, 0.82, ds))).toVar();
      S4.assign(vec4(Fab2.rgb, th.mul(dash).mul(sa)));
      G.addAssign(tn.mul(sa.mul(dash).mul(0.0003).mul(dl.mul(-2).div(0.00055)).mul(th)));
    });
    al.mulAssign(one.sub(th.mul(0.15).mul(one.sub(sa)).mul(smoothstep(0.0006, 0.004, fw)).mul(one.sub(smoothstep(0.004, 0.012, fw)))));
  });
  // (FEAT-408: the faux fur's pile, uFur.x its hair's length, 0 on every other cloth; WP-MAINFIX ported it)
  If(Fur.x.greaterThan(0), () => {
    const FL = Fur.x, FC = Fur.y;
    const af = one.sub(smoothstep(0.3, 0.7, fw.div(FL.mul(0.3)))).mul(det).toVar();
    If(af.greaterThan(0), () => {
      const ca = clN(q.div(FC).add(3.3)).mul(TP).toVar(), ha = clN(q.div(FL.mul(0.7)).add(11.1)).mul(TP).toVar();
      const hd = normalize(mix(vec2(cos(ca), sin(ca)), vec2(cos(ha), sin(ha)), 0.55)).toVar();
      const pd = vec2(hd.y.negate(), hd.x);
      const s = clN(vec2(dot(q, pd).div(FL.mul(0.3)), dot(q, hd).div(FL.mul(2))).add(31)).toVar(), cl = clN(q.div(FC.mul(0.9)).add(5.7)).toVar();
      al.mulAssign(Fur2.x.mul(af).mul(s.sub(0.5).mul(1.6).add(cl.sub(0.5).mul(1))).add(1));
      G.addAssign(hd.mul(af.mul(Fur2.y).mul(s.sub(0.4)).mul(cl.mul(0.55).add(0.45))));
      R.addAssign(af.mul(0.3).mul(cl.mul(0.75).add(0.25)));
    });
  });
  /* /glsl:fabric */
  return { al, G, R, S: S4 };
}

export function clothNode(m, base) {
  const C = m.userData.cloth;
  const ref = (k, t) => materialReference(`userData.cloth.${k}.value`, t);
  const U = { Fab: ref('uFab', 'vec4'), Fab2: ref('uFab2', 'vec4'), Scan: ref('uScan', 'vec4'), ScM: ref('uScM', 'vec3'), ScF: ref('uScF', 'float'), Wr: ref('uWr', 'vec4'), Fur: ref('uFur', 'vec4'), Fur2: ref('uFur2', 'vec2') };
  const Glt = ref('uGlt', 'vec4'), Glt2 = ref('uGlt2', 'vec4'), Glt3 = ref('uGlt3', 'vec2'), GltSun = ref('uGltSun', 'vec3');
  const Open = ref('uOpen', 'vec2'), SAA = ref('uSAA', 'vec2'), Col2 = ref('uCol2', 'color'), Pr = ref('uPrint', 'float'), Wx = ref('uWx', 'vec3'), TrOn = ref('uTrOn', 'vec4');
  // (his weather's regions, their extras and stains, the holes, the trace chart: one array, one uniform buffer)
  const W = weatherRows([['uWxR', C.uWxR, 18], ['uWxS', C.uWxS, 18], ['uWxE', C.uWxE, 2], ['uHoA', C.uHoA, 4], ['uHoB', C.uHoB, 4], ['uHoN', C.uHoN, 4]]);
  const tr = traceLookups(C.uTr);
  const vCl = attr('aCl', 'vec4', vec4(0));
  const vBP = attr('aBind', 'vec3', vec3(0));
  const vWxR = attr('aWxR', 'float', float(0), true);
  const vSeam = attr('aSeam', 'float', float(0));
  const vStr = attr('aStr', 'vec3', vec3(0));
  const vFo = attr('aFold', 'vec4', vec4(-1, 0, 0, 0)), vHem = attr('aHem', 'float', float(0));
  const FoA = ref('uFoldA', 'vec4'), FoB = ref('uFoldB', 'vec4'), FoK = ref('uFoldK', 'vec4'), FoF = ref('uFoldF', 'vec4'), HmF = ref('uHemF', 'vec4'), So = ref('uSole', 'vec4'), SoC = ref('uSoleC', 'vec3');
  const vUp = normalWorldGeometry.y;
  const det = reference('value', 'vec4', MAT_GLOBAL.uMatWx).y;
  const out = { color: property('vec3', 'tsl_cc'), rough: property('float', 'tsl_cr'), normal: property('vec3', 'tsl_cn'), opacity: property('float', 'tsl_co'), cut: property('float', 'tsl_ccut'), em: property('vec3', 'tsl_cem') };
  const run = Fn(() => {
    const q = vCl.xy.toVar();
    const dc = vec3(base.color).toVar('tsl_cdc');
    // the scan's two taps at the top (implicit derivatives: never inside a branch)
    const tq = q.mul(U.Scan.y);
    const scanA = liveTexture(follow(C.uScA, NO_SCAN_A), tq).rgb.toVar(), scanN = liveTexture(follow(C.uScN, NO_SCAN_N), tq).rgb.toVar();
    /* glsl:deriv */
    const fabD1 = dFdx(vCl.xy).toVar(), fabD2 = dFdy(vCl.xy).toVar();
    const fabSd = one.sub(clamp(vSeam, 0.0, 1.0)).mul(SEAM_REACH).toVar();
    const sx = dFdx(fabSd).toVar(), sy = dFdy(fabSd).toVar();
    const dt = fabD1.x.mul(fabD2.y).sub(fabD1.y.mul(fabD2.x)).toVar();
    const fabSg = select(abs(dt).greaterThan(1e-14), vec2(fabD2.y.mul(sx).sub(fabD1.y.mul(sy)), fabD2.x.negate().mul(sx).add(fabD1.x.mul(sy))).div(dt), vec2(0)).toVar();
    const fabFw = max(length(fabD1), length(fabD2)).toVar();
    /* /glsl:deriv */
    const cut = float(0).toVar();
    /* glsl:holes */
    const r = clH(floor(vBP.xy.mul(900))).mul(0.5).add(0.75).toVar();
    const live = float(1).toVar();
    for (let i = 0; i < 4; i++) {
      const A = W.row('uHoA', i), B = W.row('uHoB', i), N = W.row('uHoN', i);
      live.mulAssign(step(1e-8, A.w));
      const n = N.xyz, q0 = vBP.sub(A.xyz);
      const z = dot(q0, n).toVar();
      const qq = q0.sub(n.mul(z)).toVar(), ab = B.xyz.sub(A.xyz).toVar();
      const d = length(qq.sub(ab.mul(clamp(dot(qq, ab).div(max(dot(ab, ab), 1e-8)), 0.0, 1.0)))).div(max(A.w, 1e-8)).toVar();
      const inZ = select(z.greaterThan(-0.02).and(z.lessThan(0.09)), live, float(0)).toVar();
      cut.assign(max(cut, inZ.mul(step(d, r))));
      dc.mulAssign(one.sub(inZ.mul(0.55).mul(one.sub(smoothstep(r, r.add(0.7), d)))));
    }
    /* /glsl:holes */
    /* glsl:print */
    const mP = float(0).toVar();
    const pr = int(Pr.add(0.5)).toVar();
    If(pr.equal(1), () => {
      mP.assign(step(0.5, fract(q.y.mul(14))));
    })
      .ElseIf(pr.equal(2), () => {
        const sxq = step(0.5, fract(q.x.mul(10))), syq = step(0.5, fract(q.y.mul(10)));
        mP.assign(max(sxq, syq).mul(0.6).add(sxq.mul(syq).mul(0.4)));
      })
      .ElseIf(pr.equal(3), () => {
        const n = clN(q.mul(9)).mul(0.6).add(clN(q.mul(23).add(3)).mul(0.4));
        mP.assign(min(smoothstep(0.48, 0.52, n).add(smoothstep(0.62, 0.66, clN(q.mul(14).add(7))).mul(0.6)), 1.0));
      })
      .ElseIf(pr.equal(4), () => {
        mP.assign(one.sub(smoothstep(0.18, 0.24, length(fract(q.mul(16)).sub(0.5)))));
      })
      .ElseIf(pr.equal(5), () => {
        const b = fract(q.x.mul(18)).toVar();
        const z = fract(q.y.mul(36).add(select(b.lessThan(0.5), b, one.sub(b)).mul(2)));
        mP.assign(step(0.5, z).mul(0.5));
      })
      .ElseIf(pr.equal(6), () => {
        mP.assign(max(step(abs(q.x), 0.032).mul(step(0.1, q.y)).mul(step(q.y, 0.72)), step(abs(q.y.sub(0.3)), 0.032).mul(step(abs(q.x), 0.13))));
      });
    dc.assign(mix(dc, Col2, mP));
    /* /glsl:print */
    const F = fabric({ q, fw: fabFw, sd: fabSd, sg: fabSg, det, U, str: vStr, scanA, scanN });
    /* glsl:weather */
    dc.mulAssign(F.al.add(clN(q.mul(120)).sub(0.5).mul(0.04).mul(one.sub(smoothstep(0.3, 0.7, fabFw.mul(120))))));
    dc.assign(mix(dc, F.S.rgb, F.S.a));
    const rg = int(vWxR.add(0.5)).toVar();
    const clW = vec4(Wx.x, 0, Wx.y, 0).toVar();
    If(Wx.z.greaterThan(0.5), () => {
      clW.assign(W.node.element(rg.add(W.at.uWxR)));
      const E1 = W.row('uWxE', 1);
      If(E1.y.greaterThan(0), () => {
        clW.x.assign(max(clW.x, E1.y.mul(one.sub(smoothstep(E1.x.sub(0.025), E1.x.add(0.012), vBP.y.add(clN(vBP.xz.mul(40)).mul(0.01)))))));
      });
    });
    const bq = vec2(vBP.x.add(vBP.z.mul(0.7)), vBP.y).toVar();
    If(clW.w.greaterThan(0), () => {
      const ax = abs(vBP.x).toVar();
      const pit = one.sub(smoothstep(0.0, 0.07, length(vec2(ax.sub(0.17), vBP.y.sub(1.3).mul(0.8)))));
      const bk = step(vBP.z, -0.02).mul(one.sub(smoothstep(0.04, 0.2, ax))).mul(smoothstep(0.95, 1.1, vBP.y)).mul(one.sub(smoothstep(1.4, 1.48, vBP.y)));
      const ch = step(-0.02, vBP.z).mul(one.sub(smoothstep(0.02, 0.09, ax))).mul(smoothstep(1.12, 1.2, vBP.y)).mul(one.sub(smoothstep(1.38, 1.44, vBP.y)));
      const pt0 = max(max(pit, bk), ch).mul(clN(bq.mul(30)).mul(0.5).add(0.75));
      const pt = smoothstep(one.sub(clW.w), float(1.15).sub(clW.w.mul(0.9)), pt0).toVar();
      dc.mulAssign(one.sub(pt.mul(0.33)));
      clW.x.assign(max(clW.x, pt.mul(0.6)));
    });
    dc.mulAssign(one.sub(U.Fur.w.add(0.45).mul(clW.x)));
    If(clW.y.greaterThan(0), () => {
      const E0 = W.row('uWxE', 0);
      const mn = clN(bq.mul(20)).mul(0.6).add(clN(bq.mul(55).add(5)).mul(0.4)).toVar();
      const mf = smoothstep(0.35, 0.75, clW.y.mul(mn.mul(0.9).add(0.55))).toVar();
      const mc0 = select(E0.x.add(E0.y).add(E0.z).greaterThan(0), pow(E0.rgb, vec3(2.2)), vec3(0.15, 0.1, 0.06)).toVar();
      const dr = E0.w;
      const mc = mix(mc0.mul(0.72), mc0.mul(1.4), dr);
      dc.assign(mix(dc, mc.mul(mn.mul(0.3).add(0.85)), mf));
      clW.x.assign(max(clW.x, mf.mul(one.sub(dr)).mul(0.7)));
    });
    const clSn = float(0).toVar();
    If(TrOn.x.greaterThan(0.5), () => {
      const tuv = traceUV(W, vBP, rg, TrOn).toVar();
      const T = tr.trBody(tuv);
      const ta = T.a.toVar(), tc = T.c.toVar();
      const tn = clN(bq.mul(90)).mul(0.8).add(0.6).toVar();
      clSn.assign(clamp(tr.trX(tuv).x.mul(1.3), 0.0, 1.0).mul(clN(bq.mul(40)).mul(0.2).add(0.8)));
      const tw = smoothstep(0.05, 0.6, ta.x.mul(tn)).toVar();
      If(tw.greaterThan(clW.x), () => {
        dc.mulAssign(one.sub(tw.sub(clW.x).mul(0.45)));
        clW.x.assign(tw);
      });
      const tm = smoothstep(0.06, 0.4, ta.y.mul(tn)).toVar();
      If(tm.greaterThan(0), () => {
        const dm = one.sub(smoothstep(0.1, 0.5, ta.x)).toVar();
        const mc = mix(vec3(0.11, 0.072, 0.04), vec3(0.33, 0.27, 0.19), dm).mul(clN(bq.mul(55)).mul(0.4).add(0.8));
        tm.mulAssign(one.sub(dm.mul(0.45).mul(step(0.72, clN(bq.mul(24))))));
        dc.assign(mix(dc, mc, tm));
      });
      dc.assign(trStain(dc, tc, clamp(ta.w.mul(tn), 0.0, 1.0)));
      If(ta.z.greaterThan(0.01), () => {
        dc.assign(mix(dc, vec3(0.66, 0.55, 0.38).mul(clH(floor(vBP.xy.mul(900))).mul(0.5).add(0.75)), trGrain(vBP, min(1.0, ta.z.mul(2)))));
      });
    }).ElseIf(Wx.z.greaterThan(0.5), () => {
      const ws = W.node.element(rg.add(W.at.uWxS)).toVar();
      If(ws.w.greaterThan(0.01), () => {
        dc.assign(trStain(dc, vec4(pow(ws.rgb, vec3(2.2)), 1), ws.w.mul(0.7).mul(smoothstep(0.3, 0.6, clN(bq.mul(22))))));
      });
    });
    dc.assign(mix(dc, vec3(0.92, 0.94, 0.97), max(clW.z.mul(smoothstep(0.25, 0.75, vUp)), clSn.mul(smoothstep(-0.15, 0.35, vUp)))));
    /* /glsl:weather */
    // (FEAT-494, WP-GARMENTS2: the folds where the cloth bunches at his bent joints, the hems' rolled lips, a boot's sole and
    // laces; operator/clothFolds.js CLOTH_FOLD_VERT and CLOTH_FOLD_FRAG, clothFigure.js's sole: the amount from the attribute
    // here, per pixel, as there is no vertex stage of its own)
    const fsl = vFo.x, hi = fsl.greaterThan(3.5);
    const kk = fsl.sub(select(hi, float(4), float(0))).toVar();
    const dep = dot(select(hi, FoB, FoA), vec4(step(abs(kk), 0.5), step(abs(kk.sub(1)), 0.5), step(abs(kk.sub(2)), 0.5), step(abs(kk.sub(3)), 0.5)));
    const fdF = select(fsl.greaterThan(-0.5), max(0.0, dep.mul(vFo.y).mul(mix(FoK.y, 1.0, vFo.z)).mul(FoK.w)), float(0)).toVar();
    const fdP = vFo.w.div(FoK.x).add(sin(vBP.x.mul(31).add(vBP.z.mul(23))).mul(0.35)).add(sin(vBP.y.mul(19).add(vBP.x.mul(13))).mul(0.3));
    const hz = vHem.mul(FoK.w).toVar();
    const fa = one.sub(smoothstep(0.3, 0.7, fabFw.div(FoK.x))).toVar();
    const rgf = cos(fdP.mul(6.2831853)).mul(0.5).add(0.5).toVar();
    const hu = one.sub(clamp(hz, 0.0, 1.0)).mul(HEM.reach).toVar();
    const ha = one.sub(smoothstep(0.3, 0.7, fabFw.div(HmF.x))).toVar();
    const hon = step(0.001, hz);
    const lip = select(hu.lessThan(HmF.x), sin(hu.div(HmF.x).mul(3.14159)), float(0));
    const gr = exp(pow(hu.sub(HmF.x).div(HmF.x.mul(0.22)), 2).negate()).mul(hon);
    const sw = step(0.5, So.w), soY = vBP.y;
    dc.assign(mix(dc, SoC, sw.mul(one.sub(smoothstep(So.x.sub(0.002), So.x, soY)))));
    dc.mulAssign(one.sub(sw.mul(0.4).mul(exp(pow(soY.sub(So.x).div(So.y), 2).negate()))));
    const lx = abs(abs(vBP.x).sub(0.125));
    const Lc = sw.mul(step(0.03, vBP.z)).mul(step(0.07, soY)).mul(step(soY, 0.2)).mul(one.sub(smoothstep(0.016, 0.022, lx))).mul(step(0.62, fract(soY.mul(75).add(lx.mul(40))))).toVar();
    dc.mulAssign(one.sub(Lc.mul(0.3)));
    const fdH = fdF.mul(rgf).mul(fa).mul(FoF.x).add(lip.mul(ha).mul(HmF.y).mul(hon)).add(Lc.mul(So.z).mul(one.sub(smoothstep(0.3, 0.7, fabFw.div(0.004))))).toVar();
    const fdDx = dFdx(fdH).toVar(), fdDy = dFdy(fdH).toVar();
    dc.mulAssign(one.sub(FoF.y.mul(fdF).mul(mix(0.5, one.sub(rgf), fa))).mul(one.sub(HmF.z.mul(gr).mul(mix(0.4, 1.0, ha)))));
    dc.mulAssign(select(frontFacing, one, mix(one, HmF.w, clamp(hz.mul(1.6), 0.0, 1.0))));
    /* glsl:finish */
    const rf = clamp(base.rough.mul(one.sub(clW.x.mul(0.55))).add(F.R.mul(one.sub(clW.x))), 0.03, 1.0).toVar();
    const N0 = surfaceNormalView();
    const fp1 = dFdx(positionView).toVar(), fp2 = dFdy(positionView).toVar();
    const r1 = cross(fp2, N0).toVar(), r2 = cross(N0, fp1).toVar();
    const fdt = dot(fp1, r1).toVar();
    const fg = F.G.mul(one.sub(clW.x.mul(0.7))).toVar();
    const sgv = r1.mul(fabD1.x.mul(fg.x).add(fabD1.y.mul(fg.y))).add(r2.mul(fabD2.x.mul(fg.x).add(fabD2.y.mul(fg.y)))).mul(sign(fdt));
    const nrm = select(abs(fdt).greaterThan(0), normalize(abs(fdt).mul(N0).sub(sgv)), N0).toVar();
    If(U.Fur.x.greaterThan(0), () => {
      const fgv = one.sub(abs(dot(nrm, positionViewDirection)));
      const fr = smoothstep(0.5, 0.95, fgv).mul(one.sub(clW.x.mul(0.85))).mul(U.Fur.z).mul(clN(vCl.xy.div(U.Fur.y.mul(1.5)).add(2.1)).mul(0.45).add(0.55));
      dc.mulAssign(fr.add(1));
    });
    const glt = float(0).toVar('tsl_cglt');
    If(Glt.x.greaterThan(0), () => {
      const af = one.sub(smoothstep(0.35, 0.8, fabFw.div(Glt.y))).toVar();
      const t1 = normalize(cross(nrm, select(abs(nrm.y).lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)))).toVar();
      const t2 = cross(nrm, t1).toVar();
      const H = normalize(GltSun.add(positionViewDirection)).toVar();
      If(af.greaterThan(0.001), () => {
        const cell = floor(vCl.xy.div(Glt.y)).toVar();
        const h1 = clH(cell), h2 = clH(cell.add(19.7)), h3 = clH(cell.add(53.1));
        const ta = h2.mul(6.2831853).toVar();
        const nf = normalize(nrm.add(t1.mul(cos(ta)).add(t2.mul(sin(ta))).mul(Glt.z.mul(h3.mul(0.5).add(0.5)))));
        // (WP-CLOTHMAT: the tier's and the distance's share of the sequins that glint, uGlt2.x)
        glt.assign(af.mul(pow(max(dot(nf, H), 0.0), Glt.w).mul(h1.mul(0.65).add(0.35))).mul(step(clH(cell.add(87.3)), Glt2.x)));
      });
      // (WP-CLOTHMAT: the glitter dust, finer flecks between the sequins close up on the higher tiers, uGlt2.y, uGlt3)
      const fd = Glt.y.mul(Glt2.z).toVar();
      const ad = one.sub(smoothstep(0.35, 0.8, fabFw.div(fd))).mul(Glt2.y).toVar();
      If(ad.greaterThan(0.001), () => {
        const c2 = floor(vCl.xy.div(fd).add(7.3)).toVar();
        const d1 = clH(c2.add(3.1)).toVar(), d2 = clH(c2.add(41.9));
        const da = d2.mul(6.2831853).toVar();
        const nd = normalize(nrm.add(t1.mul(cos(da)).add(t2.mul(sin(da))).mul(Glt3.x.mul(d1))));
        glt.addAssign(ad.mul(pow(max(dot(nd, H), 0.0), Glt3.y)).mul(step(d1, Glt2.w)));
      });
    });
    const ndx = dFdx(nrm), ndy = dFdy(nrm);
    const kv = min(SAA.x.mul(dot(ndx, ndx).add(dot(ndy, ndy))), SAA.y);
    rf.assign(min(1.0, sqrt(rf.mul(rf).add(kv))));
    const cs = max(Open.y, abs(dot(nrm, positionViewDirection)));
    const sheer = select(Open.x.greaterThan(0), one.sub(pow(min(0.95, Open.x.mul(clW.x.mul(0.35).add(1))), one.div(cs))), one);
    /* /glsl:finish */
    // (the folds' and hems' height as a bump, Mikkelsen's surface gradient: WP-GARMENTS2)
    const s1 = cross(fp2, nrm).toVar(), s2 = cross(nrm, fp1).toVar();
    const fde = dot(fp1, s1).toVar();
    nrm.assign(select(abs(fde).greaterThan(0), normalize(abs(fde).mul(nrm).sub(sign(fde).mul(fdDx.mul(s1).add(fdDy.mul(s2))))), nrm));
    out.color.assign(dc);
    out.rough.assign(rf);
    out.normal.assign(nrm);
    out.opacity.assign(materialOpacity.mul(sheer));
    out.cut.assign(cut);
    // (the glitter's glint added to the lit colour, as the GLSL's opaque_fragment: its own colour and a little white)
    out.em.assign(dc.mul(0.8).add(0.35).mul(glt.mul(Glt.x)));
    return dc;
  });
  return { ...base, color: out.color, rough: out.rough, normal: out.normal, opacity: out.opacity, em: base.em ? base.em.add(out.em) : out.em, mask: out.cut.lessThan(0.5), pre: [...(base.pre ?? []), [property('vec3', 'tsl_cloth'), run()]] };
}
