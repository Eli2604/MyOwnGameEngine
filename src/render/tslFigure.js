import {
  Fn, If, float, int, vec2, vec3, materialReference, property, attribute, reference,
  mix, smoothstep, clamp, floor, fract, abs, max, min, pow, sin, cos, sqrt, step, dFdx, dFdy, length, mod, atan, sign,
} from 'three/tsl';
import { matVec4 } from './tslLook.js';
import { vn, fbm, skinBase, skinLookBase, skinMap, pigmentColor } from './tslSkin.js';
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import { A6_UNIFORM } from '../operator/skinA6.js';
import { headL, skinRoughNode } from './tslFace.js';
import { tattooArtNode, wxSurfNode } from './tslWeather.js';

/**
 * The figure's procedural surface on the WebGPU path (FEAT-332 A15, WP-WGPU3C; docs/engine/rendering/renderer-core.md "The
 * figure's skin on WebGPU"): operator/shader.js's 'shader:39' surface in TSL beyond the stand-in's flat colour per part, from the
 * figure material's own uniforms (userData.U: the code that drives them is the same on both paths):
 *
 *   figureProcedural({ vId, vG, vObj, vUV, vSk })  → { color, rough, metal, h, sheen, em, skin, face, mask, run, after }
 *       run()      surf(): each part's surface by its id (the camouflage with the carrier's MOLLE and the trousers' seams and dust,
 *                  the beard, the helmet, gloves, polymers, metal, the lens over the eye, the ear cups, the shemagh, boots, webbing,
 *                  the flag, hair, the pack), the cloth's sheen per part, an outfit's cloth over the camouflage; the period clothes
 *                  (garment.js garment, cloth, metal: each garment's part by region, its weave, folds, seams, lace, buttons and
 *                  buckles); the bare skin where no garment covers it (garment.js skinSurf: render/tslSkin.js skinBase); the
 *                  hair's colour and its edge into the skin; uClay's bare sculpt. Written into properties at the fragment's top.
 *       after(c, r)  what shader.js lays over the surface after it: the painted hair line on a face, the tattoo, the mud. → vec3
 *                  (its colour and roughness into the properties ac, ar)
 *       mask       shader.js coverCut: false where a worn garment or his clothes by patterns cover his own drawn body (discarded)
 *
 * Each block's numbers are the GLSL's own: test/wgpu3c.test.js finds every literal of each GLSL block (shader.js camo, surf's
 * parts, garment.js cloth and garment, coverCut, the tattoo and the mud) in the port's block marked with the same name.
 * The tattoos by picture (uTatTex) and the weather's masks (wxSurf) in after(): render/tslWeather.js (WP-WGPU3E).
 * Not here (gpuPath.json notPorted): the lens's own reflection (three's environment reflects in it), the sculpted heads' lids, eyes, mouth and teeth (the ICT head's: tslFace).
 */

const one = float(1);
const lin = (r, g = r, b = r) => vec3(r ** 2.2, g ** 2.2, b ** 2.2);
const sq = (x) => x.mul(x);

/* glsl:camo */
const PC = [[0.72, 0.66, 0.52], [0.45, 0.45, 0.29], [0.52, 0.38, 0.25], [0.34, 0.39, 0.24], [0.27, 0.21, 0.15]];
const PT = [[0.6, 0.625], [0.52, 0.545], [0.56, 0.585], [0.64, 0.665], [0.64, 0.66]];
const PS = [[10, 7, 2, 5], [7, 0, 0, 0], [8.5, 11, 11, 11], [7, 0, 0, 0], [24, 3, 3, 3]];
/** shader.js camo: the five patches over the base, their edges wandering by a warp. */
const camo = Fn(([p]) => {
  // (uOpN - 1: x, y and z warped, each its own shift)
  const w = p.add(vec3(fbm(p.mul(14)), fbm(p.mul(14).add(4)), fbm(p.mul(14).add(4 * 2))).mul(0.03)).toVar();
  const c = lin(0.62, 0.54, 0.4).toVar();
  for (let i = 0; i < 5; i++) c.assign(mix(c, lin(...PC[i]), smoothstep(PT[i][0], PT[i][1], fbm(w.mul(PS[i][0]).add(vec3(PS[i][1], PS[i][2], PS[i][3]))))));
  return c;
}).setLayout({ name: 'tsl_camo', type: 'vec3', inputs: [{ name: 'p', type: 'vec3' }] });
/* /glsl:camo */

export function figureProcedural({ vId, vG, vObj, vUV, vSk: vSkIn = null }) {
  const U4 = (k) => matVec4(`userData.U.${k}.value`);
  const UF = (k) => materialReference(`userData.U.${k}.value`, 'float');
  const skin = U4('skin'), cloth = U4('cloth'), mud = U4('mud'), hair = U4('uHair'), build = U4('uBuild'), skm = U4('uSkM');
  const gOn = U4('uGOn'), gShirt = U4('uGShirt'), gWaist = U4('uGWaist'), gCoat = U4('uGCoat'), gFaceC = U4('uGFace'), gLegs = U4('uGLegs');
  const gStock = U4('uGStock'), gTrim = U4('uGTrim'), gSash = U4('uGSash'), gStripe = U4('uGStripe'), gShoe = U4('uGShoe');
  const cov = U4('cov'), cov2 = U4('cov2'), skc = U4('skc'), skc2 = U4('skc2');
  const clay = UF('clay'), tattoo = UF('tattoo');
  const is = (...ks) => ks.map((k) => abs(vId.sub(k)).lessThan(0.5)).reduce((a, b) => a.or(b));
  const out = {
    color: property('vec3', 'tsl_pc'),
    rough: property('float', 'tsl_pr'),
    metal: property('float', 'tsl_pm'),
    h: property('float', 'tsl_ph'),
    sheen: property('vec3', 'tsl_psh'),
    em: property('vec3', 'tsl_pe'),
    skin: property('float', 'tsl_pk'),
    face: property('float', 'tsl_pf'),
    // (FEAT-455: the skin's oil, the specular's factor: render/skinLook.js; 1 off the skin)
    oil: property('float', 'tsl_poil'),
  };
  // (FEAT-455: his skin's age (uSkL.z, sim/ageLook.js skinAgeOf; a material without it 0) and the tier's skinShade (uA6.x))
  const skl = U4('uSkL');
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  // (the tone: skinSurf's t; WP-SKINTONE: his pigments' colour, the blood's map by region and his face's state in it, render/tslSkin.js
  // pigmentColor (the GLSL's vertex vPig); a material without his pigments (uHb) his tone's RGB as before. Worked out once, at the top of run)
  const tone = property('vec3', 'tsl_tone');
  const toneOf = Fn((builder) => (builder.material?.userData?.U?.uHb ? pigmentColor({ p: vObj, FE: U4('uFE'), SkL: skl }) : pow(select2(skin.w.greaterThan(0), skin.xyz, vec3(0.8, 0.58, 0.45)), vec3(2.2))));

  const run = Fn(() => {
    const p = vObj;
    tone.assign(toneOf());
    // (the footprint's derivatives at the top, before any branch: shader.js surf()'s gOx, gOy)
    const gFw = length(abs(dFdx(p)).add(abs(dFdy(p)))).toVar('tsl_pgFw');
    const aF = (f) => one.sub(smoothstep(0.15, 0.45, gFw.mul(f)));
    const vQ = (q, f) => mix(0.5, vn(q), aF(f));
    const vA = (pp, f) => vQ(pp.mul(f), f);
    // (WP-WGSLDERIV: declared, then assigned here: a var never assigned is only its value, and TSL wrote its dpdx where it was
    // first read, inside the skin's branch (WGSL allows derivatives in uniform control flow only); the assignment pins it here)
    const gOx = vec3(0).toVar('tsl_pgOx'), gOy = vec3(0).toVar('tsl_pgOy');
    gOx.assign(dFdx(p));
    gOy.assign(dFdy(p));
    const sc = vec3(0.5).toVar('tsl_fsc'), sr = float(0.8).toVar('tsl_fsr'), sm = float(0).toVar('tsl_fsm'), sh = float(0).toVar('tsl_fsh');
    const sSheen = vec3(0).toVar('tsl_fss'), sEm = vec3(0).toVar('tsl_fse'), sSSS = float(0).toVar('tsl_fsk'), gFace = float(0).toVar('tsl_fgf');
    const sOil = float(1).toVar('tsl_foil');
    /* glsl:surf */
    const wv = vA(p, 1400), rf = clamp(one.sub(gFw.mul(220 * 1.5)), 0.0, 1.0);
    If(is(0, 17, 18), () => {
      sc.assign(camo(p));
      sr.assign(0.92);
      sh.assign(wv.mul(0.00025).add(vA(p, 420).mul(0.0004)));
      sh.addAssign(rf.mul(0.00018).mul(max(step(0.92, fract(p.x.mul(220).add(p.z.mul(220)))), step(0.92, fract(p.y.mul(220))))));
      If(is(18), () => {
        const sd = abs(p.z.sub(0.006)), outer = step(0.14, abs(p.x));
        sh.subAssign(outer.mul(0.0008).mul(one.sub(smoothstep(0.0008, 0.0024, sd))));
        sc.mulAssign(one.sub(outer.mul(0.3).mul(one.sub(smoothstep(0.0, 0.0012, abs(sd.sub(0.0042))))).mul(step(0.45, fract(p.y.mul(260))))));
        const dust = smoothstep(0.55, 0.05, p.y).mul(fbm(p.mul(22)).mul(0.55).add(0.45));
        sc.assign(mix(sc, lin(0.74, 0.66, 0.54), dust.mul(0.5)));
        sr.assign(mix(sr, 1.0, dust));
      });
      If(is(17), () => {
        const row = fract(p.y.mul(38));
        const band = smoothstep(0.0, 0.06, row).mul(one.sub(smoothstep(0.56, 0.62, row)));
        const tack = smoothstep(0.0, 0.05, abs(fract(p.x.mul(26)).sub(0.5)).sub(0.44));
        sh.addAssign(band.mul(0.0016).sub(tack.mul(0.0006).mul(band)));
        sc.mulAssign(mix(0.78, 1.0, band));
      });
    })
      .ElseIf(is(1), () => {})
      .ElseIf(is(2), () => {
        const hw = p.add(vec3(vn(p.mul(90)), 0.0, vn(p.mul(90).add(3))).mul(0.004));
        const s = vQ(vec3(hw.x.mul(1100), hw.y.mul(300), hw.z.mul(1100)), 1100).mul(0.6).add(vA(hw, 500).mul(0.4));
        const vv = vn(p.mul(90)).mul(0.3).add(0.85);
        sc.assign(mix(lin(0.62, 0.38, 0.2), lin(0.34, 0.19, 0.09), s).mul(vv));
        sr.assign(0.85);
        sh.assign(s.mul(0.0007));
        If(hair.w.greaterThan(0), () => {
          sc.assign(mix(mix(hair.xyz.mul(1.3), hair.xyz.mul(0.55), s), lin(0.62, 0.6, 0.57), smoothstep(0.65, 1.0, build.z).mul(0.8)).mul(vv));
        });
      })
      .ElseIf(is(3), () => {
        sc.assign(lin(0.64, 0.56, 0.43).mul(fbm(p.mul(35)).mul(0.1).add(0.92)));
        sc.assign(mix(sc, lin(0.74, 0.67, 0.54), smoothstep(0.68, 0.72, fbm(p.mul(80)))));
        sr.assign(0.72);
        sh.assign(fbm(p.mul(350)).mul(0.00025));
      })
      .ElseIf(is(4), () => {
        sc.assign(lin(0.68, 0.53, 0.38).mul(fbm(p.mul(70)).mul(0.17).add(0.88)));
        sr.assign(0.95);
        sh.assign(vA(p, 1300).mul(0.00035));
      })
      .ElseIf(is(5), () => {
        sc.assign(lin(0.11, 0.11, 0.11).mul(vn(p.mul(200)).mul(0.2).add(0.9)));
        sr.assign(0.62);
        sh.assign(vA(p, 2000).mul(0.00012));
      })
      .ElseIf(is(6), () => {
        sm.assign(0.6);
        sr.assign(0.36);
        sc.assign(mix(lin(0.15, 0.155, 0.16), lin(0.35, 0.35, 0.36), smoothstep(0.72, 0.8, fbm(p.mul(120)))));
        sh.assign(vA(p, 1800).mul(0.00006));
      })
      .ElseIf(is(7), () => {
        sc.assign(lin(0.05, 0.042, 0.03));
        sr.assign(0.05);
        sm.assign(0.0);
        // (a pair of sunglasses' lens: his eye behind the tint, faintly)
        If(vG.x.greaterThan(2.5).and(vG.x.lessThan(3.5)), () => {
          const h = headL(p);
          const ex = abs(h.x).sub(0.031).div(0.0128), ey = h.y.sub(0.017).div(0.006);
          const al = max(0.0, one.sub(ex.mul(ex)));
          const o = one.sub(smoothstep(-0.1, 0.0, ey.mul(ey).sub(al.mul(sqrt(al)))));
          const ir = length(vec2(abs(h.x).sub(0.031).div(0.0058), h.y.sub(0.017).div(0.0058)));
          let ec = mix(lin(0.8, 0.76, 0.72), lin(0.3, 0.22, 0.14), one.sub(smoothstep(0.9, 1.0, ir)));
          ec = mix(ec, vec3(0.003), one.sub(smoothstep(0.36, 0.44, ir)));
          sc.addAssign(ec.mul(0.06).mul(o));
        });
      })
      .ElseIf(is(8), () => {
        sc.assign(lin(0.42, 0.3, 0.19).mul(vn(p.mul(150)).mul(0.1).add(0.92)));
        sr.assign(0.48);
        sh.assign(vA(p, 1500).mul(0.00015));
      })
      .ElseIf(is(9), () => {
        const g = vUV.mul(78);
        const lx = one.sub(smoothstep(0.08, 0.14, fract(g.x))), ly = one.sub(smoothstep(0.08, 0.14, fract(g.y)));
        const dots = step(0.72, fract(g.x.mul(3))).mul(step(0.72, fract(g.y.mul(3))));
        sc.assign(mix(lin(0.72, 0.64, 0.49), lin(0.24, 0.2, 0.15), clamp(lx.add(ly).add(dots.mul(0.5)), 0.0, 1.0).mul(0.8)).mul(vn(p.mul(200)).mul(0.15).add(0.9)));
        sr.assign(1.0);
        sh.assign(wv.mul(0.00045).add(vA(p, 500).mul(0.0005)));
      })
      .ElseIf(is(10, 13), () => {
        sc.assign(lin(0.58, 0.48, 0.36).mul(fbm(p.mul(60)).mul(0.1).add(0.92)));
        sr.assign(0.68);
        sh.assign(vA(p, 1500).mul(0.0001));
      })
      .ElseIf(is(11), () => {
        sc.assign(lin(0.52, 0.42, 0.3).mul(fbm(p.mul(50)).mul(0.15).add(0.88)));
        sr.assign(0.85);
        sh.assign(vA(p, 900).mul(0.0003));
        const lx = abs(abs(p.x).sub(0.125));
        If(p.z.greaterThan(0.03).and(p.y.greaterThan(0.07)).and(p.y.lessThan(0.2)), () => {
          const L = step(0.62, fract(p.y.mul(75).add(lx.mul(40)))).mul(one.sub(smoothstep(0.016, 0.022, lx)));
          sc.assign(mix(sc, lin(0.22, 0.19, 0.15), L.mul(0.85)));
          sh.addAssign(L.mul(0.0009));
        });
        const dust = fbm(p.mul(22)).mul(0.6).add(0.4).mul(0.6);
        sc.assign(mix(sc, lin(0.74, 0.66, 0.54), dust.mul(0.45)));
        sr.assign(1.0);
      })
      .ElseIf(is(12), () => {
        sc.assign(lin(0.45, 0.38, 0.28));
        sr.assign(0.95);
        sh.assign(abs(sin(p.y.mul(2400).add(p.x.mul(2400)))).mul(0.0004).mul(aF(1080)));
      })
      .ElseIf(is(14), () => {
        const u = clamp(vUV, 0.0, 1.0);
        const st = step(0.5, fract(u.y.mul(6.5)));
        sc.assign(mix(lin(0.23, 0.23, 0.21), lin(0.74, 0.72, 0.66), st));
        If(u.x.lessThan(0.42).and(u.y.greaterThan(0.46)), () => {
          const q = fract(vec2(u.x.mul(12), u.y.mul(10)));
          sc.assign(lin(0.2, 0.2, 0.19));
          If(length(q.sub(0.5)).lessThan(0.22), () => void sc.assign(lin(0.74, 0.72, 0.66)));
        });
        sr.assign(0.9);
      })
      .ElseIf(is(19), () => {
        const hw = p.add(vec3(vn(p.mul(120)), 0.0, vn(p.mul(120).add(3))).mul(0.003));
        const s = vQ(vec3(hw.x.mul(1500), hw.y.mul(900), hw.z.mul(1500)), 1500);
        sc.assign(mix(lin(0.5, 0.31, 0.17), lin(0.28, 0.16, 0.08), s).mul(vn(p.mul(160)).mul(0.25).add(0.85)));
        sr.assign(0.8);
        sh.assign(s.mul(0.0004));
      })
      .ElseIf(is(15), () => {
        sc.assign(lin(0.48, 0.4, 0.3).mul(fbm(p.mul(40)).mul(0.12).add(0.9)));
        sr.assign(0.95);
        sh.assign(wv.mul(0.0004));
        const row = fract(p.y.mul(38));
        sh.addAssign(smoothstep(0.0, 0.06, row).mul(one.sub(smoothstep(0.56, 0.62, row))).mul(0.0012));
      });
    If(is(0, 17, 18, 9, 12, 15, 4, 19), () => void sSheen.assign(sc.mul(0.55).add(0.03)));
    If(cloth.w.greaterThan(0).and(is(0, 17, 18)), () => void sc.assign(mix(sc, pow(cloth.xyz, vec3(2.2)).mul(vn(p.mul(60)).mul(0.3).add(0.85)), cloth.w)));
    /* /glsl:surf */

    // (the parts the ICT head's look draws (render/tslFace.js: the eyeball, the mouth's inside, the teeth) under it the stand-in's
    // colours (shader.js liteCol), where its port leaves them: the teeth close up)
    /* glsl:lite */
    If(is(16, 23), () => void sc.assign(lin(0.8, 0.78, 0.75)));
    If(is(21), () => void sc.assign(lin(0.3, 0.08, 0.08)));
    If(is(22), () => void sc.assign(lin(0.8, 0.78, 0.7)));
    /* /glsl:lite */

    /* glsl:garment */
    const metal = (c) => {
      sc.assign(c);
      sm.assign(0.85);
      sr.assign(0.32);
      sSheen.assign(vec3(0.0));
      sEm.assign(vec3(0.0));
    };
    // garment.js cloth: a garment's weave by its kind
    const clothOf = (c0, k) => {
      const c = vec3(c0).toVar('tsl_gcc');
      sm.assign(0.0);
      sEm.assign(vec3(0.0));
      const aa = aF(1000);
      If(k.equal(0), () => {
        const wv2 = abs(fract(p.x.mul(650).add(p.z.mul(650))).sub(0.5)).add(abs(fract(p.y.mul(650)).sub(0.5)));
        c.mulAssign(vA(p, 900).mul(0.08).add(0.93).add(vn(vec3(p.y.mul(120), p.x.mul(3), p.z.mul(3))).sub(0.5).mul(0.05)));
        sr.assign(0.8);
        sh.addAssign(wv2.mul(0.00012).add(vQ(vec3(p.x.mul(40), p.y.mul(600), p.z.mul(40)), 600).mul(0.00008)).mul(aa));
        sSheen.assign(c.mul(0.45).add(0.02));
      })
        .ElseIf(k.equal(1), () => {
          const tw = fract(p.x.add(p.z).mul(700).add(p.y.mul(700)));
          c.mulAssign(vn(p.mul(30)).mul(0.14).add(0.88).add(vA(p, 520).mul(0.04)));
          sr.assign(0.86);
          sh.addAssign(tw.mul(0.00007).add(vA(p, 800).mul(0.00011)).mul(aa));
          sSheen.assign(c.mul(0.75).add(0.02));
        })
        .ElseIf(k.equal(2), () => {
          const q = vec2(abs(p.x).add(p.z.mul(0.3)).mul(44), p.y.mul(34));
          const m = sin(q.x.mul(3.1416)).mul(sin(q.y.mul(3.1416))).add(sin(q.x.add(q.y.mul(0.5)).mul(6.283)).mul(cos(q.y.mul(3.1416))).mul(0.6));
          const pat = smoothstep(0.3, 0.65, m);
          c.assign(mix(c.mul(0.86), c.mul(1.28).add(gTrim.xyz.mul(0.08)), pat));
          sr.assign(mix(0.55, 0.3, pat));
          sh.addAssign(pat.mul(0.00028).add(vA(p, 1600).mul(0.00005)));
          sSheen.assign(c.mul(0.9).add(0.03));
        })
        .ElseIf(k.equal(3), () => {
          c.mulAssign(vn(p.mul(55)).mul(0.25).add(0.82));
          sr.assign(vn(p.mul(80)).mul(0.22).add(0.32));
          sh.addAssign(vA(p, 900).mul(0.00008));
          sSheen.assign(vec3(0.0));
        })
        .ElseIf(k.equal(4), () => {
          const rib = abs(sin(p.x.mul(0.7).add(p.z).mul(1700)));
          c.mulAssign(vA(p, 600).mul(0.1).add(0.9).add(rib.mul(0.04).mul(aa)));
          sr.assign(0.88);
          sh.addAssign(rib.mul(0.00008).mul(aa));
          sSheen.assign(c.mul(0.55).add(0.02));
        })
        .Else(() => {
          c.mulAssign(vn(p.mul(22)).mul(0.2).add(0.84).add(vA(p, 400).mul(0.05)));
          sr.assign(0.94);
          sh.addAssign(vA(p, 620).mul(0.00018).add(abs(sin(p.y.mul(900).add(p.x.mul(300)))).mul(0.0001).mul(aF(300))));
          sSheen.assign(c.mul(0.5).add(0.02));
        });
      sc.assign(c);
    };
    // garment.js garment: which garment's part covers him here (part 6: his bare skin), its cloth, folds, seams, lace and buttons
    const garment = () => {
      const rg = vG.x, t = vG.y, ax = abs(p.x), coat = gCoat.w.greaterThan(0);
      const part = int(0).toVar('tsl_gpart'), fold = float(0).toVar('tsl_gfold');
      const open = mix(0.028, 0.15, smoothstep(1.3, 0.96, p.y)).toVar('tsl_gopen');
      const front = p.z.greaterThan(0.02);
      If(is(11), () => {
        part.assign(select3(gShoe.w.lessThan(0.5), 6, gShoe.w.greaterThan(1.5), 10, 5));
      })
        .ElseIf(rg.lessThan(0.5), () => {
          const inOpen = front.and(ax.lessThan(open));
          If(coat.and(inOpen.not()), () => void part.assign(int(2)))
            .ElseIf(gWaist.w.greaterThan(0).and(p.y.lessThan(1.43)).and(front.and(ax.lessThan(max(0.0, p.y.sub(1.24).mul(0.62)))).not())
              .and(gWaist.w.greaterThan(1.5).and(gWaist.w.lessThan(2.5)).and(front).and(ax.lessThan(0.05)).not()), () => void part.assign(int(1)));
          If(part.equal(2).and(gFaceC.w.greaterThan(0)).and(front).and(ax.lessThan(open.add(0.05))).and(p.y.greaterThan(1.1)), () => void part.assign(int(9)));
          // (below the waist: the breeches, the shirt tucked in)
          If(gLegs.w.greaterThan(0).and(p.y.lessThan(0.985).and(part.equal(0)).or(p.y.lessThan(float(0.945).sub(smoothstep(0.0, 0.06, ax).mul(0.03))).and(part.equal(1)))), () => void part.assign(int(3)));
          If(gSash.w.greaterThan(0).and(p.y.greaterThan(0.95)).and(p.y.lessThan(1.08)).and(part.notEqual(2)), () => void part.assign(int(7)));
          If(gShirt.w.greaterThan(0).and(front).and(ax.lessThan(0.06)).and(p.y.greaterThan(1.385)), () => void part.assign(int(8)));
          fold.assign(sin(p.y.mul(85).add(vn(p.mul(14)).mul(5))).mul(0.0006).mul(smoothstep(1.17, 0.98, p.y)));
          If(part.equal(2), () => {
            fold.addAssign(sin(p.x.mul(42).add(vn(p.mul(7)).mul(6))).mul(0.0009).mul(step(p.z, 0.0)).mul(smoothstep(1.36, 1.0, p.y))
              .add(sin(p.y.mul(60).add(ax.mul(30)).add(vn(p.mul(9)).mul(5))).mul(0.0005).mul(smoothstep(0.12, 0.2, ax))));
          });
        })
        .ElseIf(rg.lessThan(1.5), () => {
          const e = select2(coat, 1.84, 1.97);
          If(t.lessThan(e), () => {
            part.assign(select2i(coat, 2, 0));
            If(coat.and(t.greaterThan(1.62)).and(gFaceC.w.greaterThan(0)), () => void part.assign(int(9)));
          }).Else(() => void part.assign(select2i(coat.and(t.lessThan(1.93)), 0, 6)));
          fold.assign(sin(t.mul(48).add(vn(p.mul(18)).mul(5))).mul(0.0012).mul(sq(t.sub(1.0).div(0.17)).negate().exp()).add(sin(t.mul(23).add(vn(p.mul(9)).mul(6))).mul(0.00045)));
          If(coat.and(t.greaterThan(1.6)).and(t.lessThan(e)), () => void fold.assign(sin(t.mul(90)).mul(0.0004)));
        })
        .ElseIf(rg.lessThan(2.5), () => {
          const e = select2(gLegs.w.greaterThan(1.5), float(1.42).add(vn(p.mul(80)).sub(0.5).mul(0.05)), 1.08);
          If(gLegs.w.greaterThan(0).and(t.lessThan(e)), () => void part.assign(int(3))).Else(() => void part.assign(select2i(gStock.w.greaterThan(0), 4, 6)));
          If(gShoe.w.greaterThan(1.5).and(t.greaterThan(1.47)), () => void part.assign(int(10)));
          If(gSash.w.greaterThan(0).and(t.lessThan(0.0)).and(p.y.greaterThan(0.95)), () => void part.assign(int(7)));
          fold.assign(sin(t.mul(46).add(vn(p.mul(16)).mul(5))).mul(0.0012).mul(sq(t.sub(1.0).div(0.12)).negate().exp())
            .add(sin(p.y.mul(70).add(ax.mul(90)).add(vn(p.mul(10)).mul(4))).mul(0.0007).mul(smoothstep(0.35, 0.0, t))));
          If(gLegs.w.greaterThan(1.5).and(part.equal(3)), () => {
            fold.addAssign(sin(atan(p.x.sub(sign(p.x).mul(0.11)), p.z).mul(5).add(vn(p.mul(6)).mul(4)).add(p.y.mul(20))).mul(0.0014));
          });
          If(part.equal(4), () => void fold.assign(sin(t.mul(70)).mul(0.0002).mul(smoothstep(1.3, 1.1, t))));
        })
        .ElseIf(rg.greaterThan(4.5), () => {
          part.assign(select2i(rg.greaterThan(5.5), 11, 2));
          If(rg.lessThan(5.5).and(gFaceC.w.greaterThan(0)).and(vUV.x.lessThan(0.05)), () => void part.assign(int(9)));
          fold.assign(sin(vUV.x.mul(80).add(vn(p.mul(6)).mul(3))).mul(0.002).mul(smoothstep(0.0, 0.6, vUV.y)));
        });
      const bare = part.equal(6);
      If(bare.not(), () => {
        const cc = vec3(0.0).toVar('tsl_gc'), ck = int(-1).toVar('tsl_gck');
        If(part.equal(0), () => {
          cc.assign(gShirt.xyz);
          // (a striped shirt: its stripes box-filtered over the pixel, going to their mix where finer than a pixel)
          If(gStripe.w.greaterThan(0), () => {
            const sy = p.y.mul(15).add(vn(p.mul(7)).sub(0.5).mul(0.07));
            const w = max(gFw.mul(15), 1e-4);
            const a0 = sy.sub(w.mul(0.5)), a1 = sy.add(w.mul(0.5));
            const I = (a) => floor(a).mul(0.42).add(min(fract(a), 0.42));
            const k = mix(I(a1).sub(I(a0)).div(w), 0.42, smoothstep(0.25, 0.6, w));
            cc.assign(mix(cc, gStripe.xyz, clamp(k, 0.0, 1.0)));
          });
          ck.assign(int(0));
        })
          .ElseIf(part.equal(8), () => {
            cc.assign(vec3(0.86, 0.85, 0.81));
            ck.assign(int(0));
          })
          .ElseIf(part.equal(1), () => {
            cc.assign(gWaist.xyz);
            ck.assign(select2i(gWaist.w.greaterThan(1.5), 1, 2));
          })
          .ElseIf(part.equal(2), () => {
            cc.assign(gCoat.xyz);
            ck.assign(int(1));
          })
          .ElseIf(part.equal(9), () => {
            cc.assign(gFaceC.xyz);
            ck.assign(int(1));
          })
          .ElseIf(part.equal(3), () => {
            cc.assign(gLegs.xyz);
            ck.assign(select2i(gLegs.w.greaterThan(1.5), 5, 1));
          })
          .ElseIf(part.equal(4), () => {
            cc.assign(gStock.xyz);
            ck.assign(int(4));
          })
          .ElseIf(part.equal(5).or(part.equal(10)), () => {
            cc.assign(gShoe.xyz);
            ck.assign(int(3));
          })
          .ElseIf(part.equal(7), () => {
            cc.assign(gSash.xyz);
            ck.assign(int(5));
          })
          .ElseIf(part.equal(11), () => {
            cc.assign(mix(gCoat.xyz, vec3(0.7, 0.66, 0.58), 0.55));
            ck.assign(int(0));
          });
        If(ck.greaterThanEqual(0), () => clothOf(cc, ck));
        sh.addAssign(fold);
        // seams: the shoulder, the cuff's edge, the waistcoat's edge, the knee band
        const sleeve = rg.greaterThan(0.5).and(rg.lessThan(1.5));
        If(sleeve.and(t.greaterThan(0.02)).and(t.lessThan(0.045)), () => {
          sc.mulAssign(0.78);
          sh.subAssign(0.0004);
        });
        If(sleeve.and(coat).and(abs(t.sub(1.62)).lessThan(0.008)), () => {
          sc.mulAssign(0.8);
          sh.addAssign(0.0005);
        });
        If(part.equal(3).and(gLegs.w.lessThan(1.5)).and(t.greaterThan(0.99)).and(t.lessThan(1.08)), () => {
          sc.mulAssign(0.9);
          sh.addAssign(step(1.0, t).mul(0.0003));
        });
        // gold lace along a coat's edges (the opening, the cuffs, the skirts' front)
        const lace = rg.lessThan(0.5).and(front).and(part.equal(2).or(part.equal(9))).and(ax.lessThan(open.add(0.007)))
          .or(sleeve.and(coat).and(t.greaterThan(1.62)).and(t.lessThan(1.64)))
          .or(rg.greaterThan(4.5).and(rg.lessThan(5.5)).and(vUV.x.lessThan(0.007)));
        If(gTrim.w.greaterThan(0).and(lace), () => {
          metal(gTrim.xyz.mul(0.9));
          sr.assign(0.42);
          sh.addAssign(sin(p.y.mul(900)).mul(0.0003));
        });
        // buttons: a coat's down its front edge, a waistcoat's down its middle, a cuff's
        If(rg.lessThan(0.5).and(coat).and(front).and(p.y.greaterThan(1.0)).and(p.y.lessThan(1.42)), () => {
          const d = length(vec2(ax.sub(open).sub(0.022), mod(p.y.sub(1.0), 0.062).sub(0.031)));
          If(d.lessThan(0.0085), () => {
            metal(gTrim.xyz);
            sh.addAssign(sqrt(max(0.0, one.sub(d.mul(d).div(0.000072)))).mul(0.0016));
          });
        });
        If(part.equal(1).and(front).and(p.y.greaterThan(0.94)).and(p.y.lessThan(1.36)).and(gWaist.w.lessThan(2.5)), () => {
          const d = length(vec2(ax.sub(select2(gWaist.w.greaterThan(1.5), 0.06, 0.0)), mod(p.y, 0.034).sub(0.017)));
          If(d.lessThan(0.0048), () => {
            metal(gTrim.xyz);
            sh.addAssign(sqrt(max(0.0, one.sub(d.mul(d).div(0.000023)))).mul(0.001));
          });
        });
        If(part.equal(9).and(sleeve).and(p.z.greaterThan(0.0)), () => {
          const d = abs(fract(t.mul(16)).sub(0.5));
          If(d.lessThan(0.12).and(t.lessThan(1.8)).and(t.greaterThan(1.66)), () => metal(gTrim.xyz));
        });
        // a shoe's buckle
        If(part.equal(5).and(p.z.greaterThan(0.035)).and(p.y.greaterThan(0.09)).and(p.y.lessThan(0.15)), () => {
          const q = abs(vec2(ax.sub(0.125), p.y.sub(0.12)));
          const b = max(q.x.div(1.4), q.y);
          If(b.lessThan(0.017).and(b.greaterThan(0.011)), () => metal(vec3(0.75, 0.74, 0.7)));
        });
      });
      return bare;
    };
    /* /glsl:garment */

    // garment.js GARMENT_FRAG: the clothes over the body, else the skin (a period hand bare)
    /* glsl:skinpick */
    const gSkin = float(0).toVar('tsl_gSkin');
    If(gOn.x.greaterThan(0.5).and(vG.x.greaterThan(4.5).or(vG.x.lessThan(2.5).and(is(0, 17, 18, 11, 12).or(is(1).and(vG.x.greaterThan(0.5)))))), () => {
      gSkin.assign(select2(garment(), 1.0, 0.0));
    }).ElseIf(is(1, 16, 20).or(gOn.x.greaterThan(0.5).and(vG.x.greaterThan(3.5)).and(vG.x.lessThan(4.5))), () => {
      gSkin.assign(1.0);
      gFace.assign(select2(vG.x.greaterThan(2.5).and(vG.x.lessThan(3.5)), 1.0, 0.0));
    });
    /* /glsl:skinpick */
    If(gSkin.greaterThan(0.5), () => {
      const cr = select2(skm.z.lessThan(0.5).or(skm.z.greaterThan(2.5)), 1.0, 0.0);
      const S = skinBase({ p, t: tone, cr, aF, vA, rough: skinRoughNode(p) });
      sc.assign(S.color);
      sr.assign(S.rough);
      sm.assign(0.0);
      sh.assign(S.h);
      sSheen.assign(vec3(0.0));
      sEm.assign(S.em);
      sSSS.assign(1.0);
      // (FEAT-455, WP-AGESKIN: the sheen's breakup, the mottling, the elbows and knees by his age; the oil's base: render/skinLook.js)
      sOil.assign(skinLookBase({ sc, sr }, { p, vG, vA, kA: min(skl.z, 1), A6x: A6.x }));
      // (WP-SKINMAPS) the body's bare skin at the close rung: the micro-detail map (skinA6.js's frag splice; the face's: tslFace.js faceMap)
      const DB = SKIN.detail.regions.body;
      If(is(1).and(gFace.lessThan(0.5)).and(A6.w.greaterThan(0.5)).and(cr.greaterThan(0.5)), () => void skinMap({ sc, sr, sh, oil: sOil }, { p, gx: gOx, gy: gOy, aF, kA: skl.z }, float(DB.s), float(DB.k), float(DB.c), float(DB.q ?? 0)));
    });
    /* glsl:hair */
    If(is(19).and(hair.w.greaterThan(0)), () => {
      sc.assign(mix(hair.xyz, lin(0.62, 0.6, 0.57), smoothstep(0.65, 1.0, build.z).mul(vA(p, 900).mul(0.5).add(0.5))).mul(vn(p.mul(160)).mul(0.4).add(0.75)).mul(sh.div(0.0004).mul(0.3).add(0.8)));
    });
    // (hair or beard by the skin: its triangle's skin side the skin's)
    If(is(2, 19).and(vG.x.greaterThan(2.5)).and(vG.x.lessThan(3.5)).and(vUV.y.lessThan(0.999)), () => {
      const hm = smoothstep(0.25, 0.65, vUV.y);
      sc.assign(mix(pow(select2(skin.w.greaterThan(0), skin.xyz, vec3(0.8, 0.58, 0.45)), vec3(2.2)).mul(0.95), sc, hm));
      sh.mulAssign(hm);
      sr.assign(mix(0.5, sr, hm));
      sSheen.mulAssign(hm);
    });
    /* /glsl:hair */
    /* glsl:clay */
    If(clay.greaterThan(0.5), () => {
      sc.assign(lin(0.74, 0.68, 0.62));
      sr.assign(0.65);
      sm.assign(0.0);
      sSheen.assign(vec3(0.0));
      sEm.assign(vec3(0.0));
      sSSS.assign(0.0);
    });
    If(clay.greaterThan(1.5), () => {
      sc.assign(cos(vId.mul(0.13).add(vec3(0.0, 0.33, 0.67)).mul(6.28)).mul(0.5).add(0.5));
      sh.assign(0.0);
      sm.assign(0.0);
      sr.assign(1.0);
    });
    /* /glsl:clay */
    out.color.assign(sc);
    out.rough.assign(sr);
    out.metal.assign(sm);
    out.h.assign(sh);
    out.sheen.assign(sSheen);
    out.em.assign(sEm);
    out.skin.assign(sSSS);
    out.face.assign(gFace);
    out.oil.assign(sOil);
    return sc;
  });

  // shader.js coverCut: his own clothes cut where a worn garment covers them (his skinned meshes only, vSk), his bare skin under his
  // clothes by patterns (uSkC)
  // (WP-GPUVARY: the caller's, packed with others in one varying: render/tslMaterials.js figureVaryings)
  const vSk = vSkIn ?? Fn((builder) => (builder.geometry?.hasAttribute?.('skinWeight') ? select2(attributeY('skinWeight').lessThan(-0.5), 0.0, 1.0) : float(0)))();
  const p = vObj;
  /* glsl:cover */
  const cut = cov.x.greaterThan(0).and(p.y.lessThan(cov.x))
    .or(cov.z.greaterThan(0).and(p.y.greaterThan(cov.y)).and(p.y.lessThan(cov.z)).and(abs(p.x).lessThan(0.3)).and(is(1, 20).not()))
    .or(cov2.y.greaterThan(0).and(p.y.greaterThan(cov2.x)).and(p.y.lessThan(cov2.y)).and(is(0, 17, 18)))
    .or(is(1).and(skc2.w.greaterThan(0.5)).and(vG.x.lessThan(2.5)).and(
      vG.x.greaterThan(1.5).and(p.y.lessThan(skc2.z).or(p.y.greaterThan(skc.x).and(p.y.lessThan(skc.y))))
        .or(vG.x.lessThanEqual(1.5).and(vG.x.greaterThan(0.5)).and(vG.y.greaterThan(skc.z)).and(vG.y.lessThan(skc.w)))
        .or(vG.x.lessThanEqual(0.5).and(p.y.greaterThan(skc2.x)).and(p.y.lessThan(skc2.y))),
    ));
  /* /glsl:cover */
  const mask = vSk.lessThan(0.5).or(cut.not());

  const ac = property('vec3', 'tsl_ac'), ar = property('float', 'tsl_ar'), ae = property('vec3', 'tsl_ae');
  /**
   * What shader.js lays over the surface after surf(): the painted hair line on a face, his tattoo, the mud; with wx (WP-WGPU3E:
   * { W, tr, on, tatN, tatTex, up }, the figure's own material, not its stand-in's) his tattoos by picture (TATTOO_ART) and the
   * weather's masks (skinShader.js wxSurf: render/tslWeather.js), their glints into ae.
   */
  const after = (c0, r0, wx = null) =>
    Fn(() => {
      const sc = vec3(c0).toVar('tsl_asc'), sr = float(r0).toVar('tsl_asr'), se = vec3(0).toVar('tsl_ase');
      const q = vObj;
      // (the bind point's gradients at the top, before any branch: TATTOO_ART's gOx, gOy)
      const gOx = wx ? vec3(0).toVar('tsl_agOx') : null, gOy = wx ? vec3(0).toVar('tsl_agOy') : null;
      if (wx) gOx.assign(dFdx(q)), gOy.assign(dFdy(q));
      // (a triangle reaching into the hair or the beard: its colour taken in by v, so their edge is smooth)
      /* glsl:hairline */
      If(out.face.greaterThan(0.5).and(is(1)).and(vUV.y.greaterThan(0.001)), () => {
        const h = headL(q);
        let he = select2(hair.w.greaterThan(0), hair.xyz.mul(0.9), select2(h.y.lessThan(-0.012), lin(0.48, 0.28, 0.14), lin(0.39, 0.235, 0.125)));
        he = mix(he, lin(0.62, 0.6, 0.57), smoothstep(0.65, 1.0, build.z).mul(0.6));
        const hm = smoothstep(0.35, 0.75, vUV.y);
        sc.assign(mix(sc, he, hm));
        sr.assign(mix(sr, 0.8, hm));
      });
      /* /glsl:hairline */
      /* glsl:after */
      If(is(1).and(tattoo.greaterThan(0)).and(abs(q.x).greaterThan(0.16)).and(q.y.greaterThan(0.82)).and(q.y.lessThan(1.22)), () => {
        const tt = smoothstep(0.55, 0.59, fbm(q.mul(26))).add(smoothstep(0.93, 0.97, abs(sin(q.y.mul(70).add(fbm(q.mul(8)).mul(5))))).mul(0.7));
        sc.assign(mix(sc, lin(0.08, 0.11, 0.18), clamp(tt, 0.0, 1.0).mul(0.85)));
      });
      // (WP-WGPU3E: TATTOO_ART in the part 1 block, then wxSurf, before the mud: as shader.js)
      if (wx) {
        If(is(1), () => tattooArtNode(sc, { p: q, W: wx.W, n: wx.tatN, tex: wx.tatTex, gOx, gOy }));
        If(skm.y.greaterThan(0.5), () => wxSurfNode({ sc, sr, em: se }, { p: q, vG, id: vId, up: wx.up, W: wx.W, tr: wx.tr, on: wx.on, mud }));
      }
      If(mud.x.add(mud.y).add(mud.z).greaterThan(0), () => {
        const mn = fbm(q.mul(18)).mul(0.6).add(fbm(q.mul(55)).mul(0.4));
        const mf0 = mud.x.mul(smoothstep(0.2, 0.06, q.y)).add(mud.y.mul(smoothstep(0.7, 0.15, q.y)).mul(0.9)).add(mud.z.mul(0.7));
        const mf = smoothstep(0.35, 0.75, mf0.mul(mn.mul(0.9).add(0.55)));
        const mc = mix(lin(0.5, 0.42, 0.31), lin(0.2, 0.15, 0.1), mud.w);
        sc.assign(mix(sc, mc.mul(mn.mul(0.3).add(0.85)), mf));
        sr.assign(mix(sr, mix(0.95, 0.35, mud.w), mf));
      });
      /* /glsl:after */
      ac.assign(sc);
      ar.assign(sr);
      ae.assign(se);
      return sc;
    })();
  return { ...out, tone, mask, run, after, ac, ar, ae };
}

// (a select by a JS number or node: TSL's select wants nodes; the int forms for the parts and kinds)
function select2(c, a, b) {
  return c.select(typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
}
function select2i(c, a, b) {
  return c.select(int(a), int(b));
}
function select3(c1, a, c2, b, d) {
  return c1.select(int(a), c2.select(int(b), int(d)));
}
function attributeY(name) {
  return attribute(name, 'vec4').y;
}
