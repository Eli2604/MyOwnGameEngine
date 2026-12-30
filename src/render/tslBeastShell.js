import {
  Fn, float, vec2, vec3, vec4, attribute, varying, property, If, Discard, materialReference, reference, materialColor, materialRoughness, vertexColor,
  positionLocal, positionGeometry, normalGeometry, positionView, cameraWorldMatrix, frontFacing, mix, smoothstep, clamp, floor, fract, dot,
  normalize, abs, sin, sign, step, select, dFdx, dFdy, fwidth, length, cross, max, min, sqrt,
} from 'three/tsl';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { surfaceNormalView, litWith, shadowOr, shellShadow, shellCastPosition } from './tslLook.js';
import { causticDirect } from './tslCaustics.js';
import { fh, vn, worley, lum, coatTrace } from './tslFur.js';
import { furCloseTsl } from './tslFur.js';
import { cutOut, furLit, furProps, strandTangent } from './tslGroom.js';

/**
 * The hoofed beasts' and the fox's hide shells on the WebGPU path (WP-BEASTSHELL, AAA-10; docs/engine/creatures/fur.md
 * "The hide's shells on WebGPU"; gpuPath.json `ported` 'beasts:1257' tsl:beast). Until now drawn there as three's plain
 * node material of their kind (their colour, no strands). It mirrors render/beasts.js hideMaterial's GLSL patch and reads
 * the same uniforms and attributes, so the code that drives them (the season and the weather, CREATURE_WX; the sway's
 * time; the coat's map, render/coatTraceFx.js; an animal's own groom, render/beasts.js setBeastGroom) is the same on both:
 *
 *   beastShellNode(m, n)   on n (three's node version of the hide's MeshPhysicalMaterial, its sheen kept):
 *     vertex    each instance one shell out along the normal and the coat's flow by aShell (rules fur.json hide.lean), its
 *               length the hide's own hair × its kind's groom (aKindG.x, the winter coat longer: uCoatWx.z), hanging, a
 *               long hair's sway (uTime); before skinning, as begin_vertex. The coat's map read at the vertex (a near
 *               one's own copy: userData.coatU's uCt, uCtOn; tslFur.js coatTrace) where the material has one.
 *     fragment  the bump (the muscle's swell, the coat's lie, an elephant's creases; uBump) on the surface's own normal
 *               (tslLook.js surfaceNormalView: never normalView); the strands cut out of each shell (uDensity, uCurl, a
 *               mane's and long hair's cells drawn down, finer than a pixel no outer shells), thinned by the groom's
 *               density (aKindG.y); the colour by vertex, a Holstein's patches (uPatch), a dapple grey's dapples, an
 *               elephant's creases; each strand its shade, the root darker, the groom's tip (aKindG.z); the season and
 *               the weather (furShade.js coatWeather: wet darker and smoother, snow facing up) and the map's look
 *               (furGroom.js coatLook: stain, mud, sand, wet, snow).
 *     light     three's (the sheen, the probes, the caustics), each directional light's diffuse by the coat's own shade
 *               (furShade.js furSelfShadow with the contact at the root: by that light's own direction); (WP-ONELOOK,
 *               FEAT-469) the other coats' highlight along the strand (tslGroom.js furLit: FUR_FRAG_LIGHT's two lobes and
 *               the backlight, its species' lobes uFurKK, fur.json hideKK, × hideKK.far where the strands are finer than a
 *               pixel), the strand's way the shells' own (out along the normal and the kind's flow) carried to the view
 *               through the surface's own map (tslGroom.js strandTangent; packed with the groom's tip: no varying more).
 *
 * The groom: the hide reads what the GLSL reads of it (sim/kindGroom.js hideGroom: each region's length, density and tip,
 * its lie on the flow; an animal's own fields over its kind's by setBeastGroom's own attributes). A region's clump, curl,
 * pattern and patCol are drawn by the coat cards (tsl:coat), not by the hide's shells, on either path. Its wet is the
 * roughness's (0.3), the darkening and (WP-ONELOOK) the lobes' sharper, glossier highlight, its gloss capped as every
 * coat's (fur.json wet). Numbers: fur.json hideShell and hideKK (the GLSL reads them too), the pattern's shapes as the GLSL.
 * Its own shadow shape (WP-COATSHADOW): render/beasts.js beastShellDepth's (render/furShadow.js furShellDepth): three's
 * WebGPU shadow pass runs only the castShadowPositionNode, not setupPosition, so the shells out and hanging (no sway, as
 * that depth) skinned as an offset there (tslLook.js shellCastPosition) and in that pass the opacity alone, dithered by how
 * far out (shellShadow); both where the hide casts its shells' depth now (the tiers whose cards cast), else its own shape.
 */

const HS = FUR_RULES.hideShell;
const SH = FUR_RULES.shadow;
const LEAN = FUR_RULES.hide.lean;
// (WP-ONELOOK: the highlight's share where the strands are finer than a pixel; the wet highlight's cap)
const KK_FAR = FUR_RULES.hideKK.far;
const WET = FUR_RULES.wet;
const UR = (k, t) => materialReference(`userData.U.${k}.value`, t);
/**
 * WP-ANIMALHEADS (FEAT-470): render/beasts.js RELIEF_GLSL's port. vnD(p): the value noise (tslFur.js vn's cells and curve)
 * and its derivative { v, g }; reliefGrad(p, AA, hair): a sleek coat's relief as its height's slope in the rest frame (the
 * muscle's swell, the coat's lie, the veins: fur.json hideShell.relief), each faded out where it is finer than a pixel (AA).
 */
const RELIEF = HS.relief;
export function vnD(p) {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3)), du = f.mul(float(1).sub(f)).mul(6);
  const h = (x, y, z) => fh(i.add(vec3(x, y, z)));
  const a = h(0, 0, 0), b = h(1, 0, 0), c = h(0, 1, 0), d = h(1, 1, 0), e = h(0, 0, 1), f1 = h(1, 0, 1), g = h(0, 1, 1), h1 = h(1, 1, 1);
  const k1 = b.sub(a), k2 = c.sub(a), k3 = e.sub(a);
  const k4 = a.sub(b).sub(c).add(d), k5 = a.sub(c).sub(e).add(g), k6 = a.sub(b).sub(e).add(f1);
  const k7 = a.negate().add(b).add(c).sub(d).add(e).sub(f1).sub(g).add(h1);
  const v = a.add(k1.mul(u.x)).add(k2.mul(u.y)).add(k3.mul(u.z)).add(k4.mul(u.x).mul(u.y)).add(k5.mul(u.y).mul(u.z)).add(k6.mul(u.z).mul(u.x)).add(k7.mul(u.x).mul(u.y).mul(u.z));
  const gr = du.mul(vec3(
    k1.add(k4.mul(u.y)).add(k6.mul(u.z)).add(k7.mul(u.y).mul(u.z)),
    k2.add(k5.mul(u.z)).add(k4.mul(u.x)).add(k7.mul(u.z).mul(u.x)),
    k3.add(k6.mul(u.x)).add(k5.mul(u.y)).add(k7.mul(u.x).mul(u.y)),
  ));
  return { v, g: gr };
}
export function reliefGrad(p, AA, hair) {
  const R = RELIEF;
  const s = vnD(p.mul(R.swell[1]));
  const lf = vec3(R.lie[1], R.lie[2], R.lie[1]);
  const l = vnD(p.mul(lf));
  const vf = vec3(R.vein[1], R.vein[2], R.vein[1]);
  const v = vnD(p.mul(vf));
  const x = v.v.sub(0.5), t = clamp(abs(x).div(R.vein[3]), 0.0, 1.0);
  const crest = t.mul(float(1).sub(t)).mul(6 / R.vein[3]).mul(sign(x));
  return s.g.mul(R.swell[0] * R.swell[1]).mul(AA(R.swell[1]))
    .add(lf.mul(l.g).mul(R.lie[0]).mul(AA(Math.max(R.lie[1], R.lie[2]))))
    .sub(vf.mul(v.g).mul(crest).mul(R.vein[0]).mul(step(hair, R.vein[4])).mul(AA(+(Math.max(R.vein[1], R.vein[2]) / R.vein[3]).toFixed(3))));
}

/** GLSL's `1 − smoothstep(0, e, x)` (the creases' and lines' profile). */
const notS = (e, x) => float(1).sub(smoothstep(0.0, e, x));

/* ---------------------------------------- shared with the apes' and monkeys' coat (render/tslApeShell.js, WP-APESHELL) ---------------------------------------- */

/**
 * The coat's map (furGroom.js COAT_VERTEX) at the vertex on a near one's own copy of its material (userData.coatU:
 * render/coatTraceFx.js; tslFur.js coatTrace('coatU')), followed when the copy's map is swapped. → { vCtA, vCtB, ctOn }
 * (vCtA null and ctOn 0 on the kind's shared material: no map read, no aCtUv bound).
 */
export function coatMapVaryings(m) {
  if (!m.userData?.coatU?.uCtOn) return { vCtA: null, vCtB: null, ctOn: float(0) };
  const ct = coatTrace('coatU');
  const vCtA = varying(ct.A);
  const vCtB = varying(ct.B);
  const ctOn = materialReference('userData.coatU.uCtOn.value', 'vec4').x;
  ct.follow(m);
  return { vCtA, vCtB, ctOn };
}

/**
 * GLSL's bumpN / apes.js apeBump: the normal sn (view space, the surface's own: tslLook.js surfaceNormalView, never
 * normalView) tilted by the height's screen slope dH (its dFdx, dFdy × the scale), turned to the side seen. Its
 * derivatives are taken where it is built: build it before any discard or branch on a varying.
 */
export function bumpOn(sn, dH) {
  const sx = dFdx(positionView), sy = dFdy(positionView);
  const r1 = cross(sy, sn), r2 = cross(sn, sx);
  const det = dot(sx, r1).mul(select(frontFacing, float(1), float(-1)));
  const g = sign(det).mul(r1.mul(dH.x).add(r2.mul(dH.y)));
  return normalize(sn.mul(abs(det)).sub(g));
}

/**
 * furShade.js coatWeather (off where its own map draws its wet and snow) and furGroom.js coatLook on the colour c and the
 * roughness rough (vars): the season's coat duller, wet darker and smoother, snow on what faces up (N the view normal), the
 * shell's share (shell); the map's stain, mud (dark wet, pale and caked dry), sand, wet and snow (map: coatMapVaryings; p
 * the rest-frame point for the sand's grains). cw: the material's uCoatWx.
 */
export function coatWeatherLook(c, rough, N, shell, cw, map, p) {
  const ctOn = map.ctOn;
  const cwW = clamp(cw.x, 0.0, 1.0).mul(float(1).sub(ctOn)), cwS = clamp(cw.y, 0.0, 1.0).mul(float(1).sub(ctOn));
  c.assign(mix(c, vec3(lum(c)).mul(0.92), clamp(cw.z, 0.0, 1.0).mul(0.35)));
  c.mulAssign(float(1).sub(cwW.mul(0.45)));
  rough.assign(mix(rough, 0.3, cwW.mul(0.7)));
  const up = normalize(cameraWorldMatrix.mul(vec4(N, 0)).xyz).y;
  const SNOW = vec3(0.9, 0.92, 0.95);
  c.assign(mix(c, SNOW, cwS.mul(smoothstep(0.2, 0.7, up)).mul(smoothstep(0.2, 0.9, shell.add(0.3)))));
  if (!map.vCtA) return;
  const { vCtA, vCtB } = map;
  const k = step(0.5, ctOn);
  const ctW = clamp(vCtA.x, 0.0, 1.0);
  let c1 = mix(c, mix(c.mul(vCtB.rgb).mul(2.6), vCtB.rgb, 0.45), clamp(vCtA.w, 0.0, 1.0));
  const ctH = fract(sin(dot(floor(p.mul(400)), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
  c1 = mix(c1, mix(vec3(0.16, 0.11, 0.07), vec3(0.44, 0.36, 0.26).mul(ctH.mul(0.3).add(0.8)), clamp(float(1).sub(ctW.mul(2)), 0.0, 1.0)), clamp(vCtA.y.mul(1.4), 0.0, 1.0));
  c1 = mix(c1, vec3(0.74, 0.66, 0.5), step(float(1).sub(vCtA.z.mul(0.7)), ctH).mul(0.85));
  c1 = c1.mul(float(1).sub(ctW.mul(0.45)));
  c1 = mix(c1, SNOW, clamp(vCtB.w.mul(1.3), 0.0, 1.0).mul(smoothstep(-0.1, 0.4, up)));
  c.assign(mix(c, c1, k));
  rough.assign(mix(rough, mix(rough, 0.3, ctW.mul(0.7)), k));
}

/**
 * Three's light on a coat (the sheen, the probes, the caustics), each directional light's diffuse by the coat's own shade:
 * furShade.js furSelfShadow(shell, cover, contact) by that light's own direction (WebGL's by the first light's): the far
 * side's strands darker, with contact the skin at the root darker (fur.json shadow.self, shadow.contact).
 */
/** The coat's own shade by a light's direction L (furShade.js furSelfShadow; coatShadeLit's and the hide's highlight's). */
export const coatShade = ({ shell, cover, normal, contact = false }) => (L) => {
  const o = clamp(shell, 0.0, 1.0);
  let k = mix(SH.self, 1.0, clamp(o.add(0.5).add(dot(normal, L).mul(0.5)), 0.0, 1.0));
  if (contact) k = k.mul(mix(SH.contact, 1.0, o));
  return mix(1.0, k, clamp(cover, 0.0, 1.0));
};
export function coatShadeLit(n, { shell, cover, normal, contact = false }) {
  const shade = coatShade({ shell, cover, normal, contact });
  return litWith(n, {
    probe: true,
    direct: (d, b, base) => {
      const { lightDirection: L, reflectedLight } = d;
      const dd0 = vec3(0).toVar();
      dd0.assign(reflectedLight.directDiffuse);
      const r = causticDirect(d, b, base);
      reflectedLight.directDiffuse.assign(dd0.add(reflectedLight.directDiffuse.sub(dd0).mul(shade(L))));
      return r;
    },
  });
}

/** What the node port reads (the test): the uniforms by userData.U, the attributes, the coat map's holder. */
export const BEAST_SHELL_READS = {
  uniforms: ['uPatch', 'uPattern', 'uDensity', 'uCurl', 'uBump', 'uTime', 'uCoatWx', 'uFurKK'],
  attributes: ['aShell', 'aHair', 'aKindG', 'aKindF'],
  coat: ['uCt', 'uCtOn'],
};

/** render/beasts.js hideMaterial's patch ('beasts:1257') on n. */
export function beastShellNode(m, n) {
  const aShell = attribute('aShell', 'float'), aHair = attribute('aHair', 'vec3'), aKindG = attribute('aKindG', 'vec4'), aKindF = attribute('aKindF', 'vec3');
  const pos = positionGeometry, nrm = normalGeometry;
  // (WP-COATSHADOW: the winter coat's length bound to n itself, the hide's own material: the shadow pass's own material reads
  // the shells' place too, where a materialReference finds no userData.U)
  const cw = reference('userData.U.uCoatWx.value', 'vec3', n), time = UR('uTime', 'float');
  // BEAST_HAIR_OFFSET, BEAST_HAIR_DROOP and the sway (beasts.js): before skinning, as begin_vertex
  const hairL = aHair.x.mul(aKindG.x).mul(clamp(cw.z, 0.0, 1.0).mul(HS.winter).add(1));
  const out = nrm.add(aKindF.mul(LEAN)).mul(aShell).mul(hairL);
  const droop = aShell.mul(aShell).mul(hairL).mul(aHair.z.mul(HS.droop[1]).add(HS.droop[0]));
  const sway = aShell.mul(aHair.z).mul(aHair.x).mul(HS.sway.k).mul(sin(time.mul(HS.sway.speed).add(pos.z.mul(HS.sway.z)).add(pos.y.mul(HS.sway.y))));
  const disp = out.add(vec3(sway, droop.negate(), 0));
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(disp);
    return baseSetup(builder);
  };
  // (WP-COATSHADOW) the shadow pass's: BEAST_HAIR_OFFSET and BEAST_HAIR_DROOP, as beastShellDepth (no sway)
  n.castShadowPositionNode = shellCastPosition(out.sub(vec3(0, droop, 0)));
  // (the varyings packed: WebGPU's inter-stage variables are 16; vFP and vShell, vHair and the groom's density, the tip)
  const vA = varying(vec4(pos, aShell));
  const vB = varying(vec4(aHair, aKindG.y));
  // (WP-ONELOOK: with the tip the strand's way across the skin for its highlight, its length the strand's lean off the
  // normal: out along the normal and the kind's flow, as the GLSL's furVertTan; its rise off the skin sqrt(1 − |xyz|²))
  const sT = normalize(nrm.add(aKindF.mul(LEAN)));
  const vTip = varying(vec4(sT.sub(nrm.mul(dot(sT, nrm))), aKindG.z));
  const map = coatMapVaryings(m);
  const ctOn = map.ctOn;
  const vFP = vA.xyz, vShell = vA.w, vHair = vB.xyz, dens = vB.w;
  // (its colour by vertex taken in here, before the pattern, as the GLSL's diffuseColor has it)
  const vc = m.vertexColors ? vertexColor() : vec4(1);
  n.vertexColors = false;
  // what the colour's function hands the normal, the roughness and the light
  const pN = property('vec3', 'tsl_bsN'), pRough = property('float', 'tsl_bsRough'), pCover = property('float', 'tsl_bsCover');
  // (WP-ONELOOK: the highlight's gloss and wet, as the other coats' furLit reads them)
  const P = furProps('bs');
  const colour = Fn(() => {
    // the derivatives first, in uniform control flow (before any discard or branch on a varying)
    const pattern = UR('uPattern', 'float'), D = UR('uDensity', 'float'), curl = UR('uCurl', 'float');
    const fp = float(0).toVar('tsl_bsFp');
    fp.assign(length(fwidth(vFP)));
    const AA = (f) => float(1).sub(smoothstep(0.2, 0.6, fp.mul(f)));
    // the bump: a height over the surface (the muscle's swell, the coat's lie, veins on a sleek coat; an elephant's creases)
    const h = float(0).toVar('tsl_bsH');
    const rlG = vec3(0).toVar('tsl_bsG');
    If(pattern.greaterThan(2.5), () => {
      const n1 = abs(vn(vFP.mul(16)).sub(0.5)), n2 = abs(vn(vFP.mul(vec3(9, 60, 9))).sub(0.5));
      h.assign(notS(0.05, n1).mul(-0.004).mul(AA(160)).sub(notS(0.03, n2).mul(0.003).mul(AA(1000))).add(vn(vFP.mul(50)).mul(0.0015).mul(AA(50))));
    }).Else(() => {
      // (WP-ANIMALHEADS: a sleek coat's relief by its slope in the rest frame, fur.json hideShell.relief: beasts.js RELIEF_GLSL)
      rlG.assign(reliefGrad(vFP, AA, vHair.x));
    });
    const bk = UR('uBump', 'float').mul(float(1).sub(vShell));
    h.mulAssign(bk);
    rlG.mulAssign(bk.mul(HS.bump));
    rlG.mulAssign(min(1.0, float(RELIEF.slopeMax).div(max(length(rlG), 1e-6))));
    // (beasts.js bumpN on the surface's own normal, turned to the side seen; the relief's slope carried to the screen by the
    // rest point's derivatives)
    pN.assign(bumpOn(surfaceNormalView(), vec2(dFdx(h), dFdy(h)).mul(HS.bump).add(vec2(dot(rlG, dFdx(vFP)), dot(rlG, dFdy(vFP))))));
    // the strands: a cell of the surface a strand (a mane's, a long hair's drawn out downwards)
    const cp0 = vFP.mul(D);
    const cp = select(vHair.z.greaterThan(HS.stretch.mane[0]), cp0.mul(vec3(1, HS.stretch.mane[1], 1)), select(vHair.z.greaterThan(HS.stretch.long[0]), cp0.mul(vec3(1, HS.stretch.long[1], 1)), cp0));
    const fine = float(0).toVar('tsl_bsFine');
    fine.assign(smoothstep(HS.fine[0], HS.fine[1], length(fwidth(cp))));
    const q = floor(cp).toVar('tsl_bsQ');
    const len = select(curl.greaterThan(0), fh(q).mul(vn(vFP.mul(curl)).mul(0.95).add(0.3)), fh(q)).toVar('tsl_bsLen');
    // (WP-HUMANLABFIX: at the close rungs finer, round and tapered strands, q and len the fine cell's: render/furClose.js)
    // (WP-FURCLOSE3: its hair's length for the short coat, as beasts.js's: vHair.x)
    const FC = furCloseTsl(cp, float(1), vShell, q, len, vHair.x);
    // past the first shell only where it is long enough; finer than a pixel the outer shells go; the groom's density
    const on = vShell.greaterThan(0.01);
    const far = FC.close.not().and(on.and(len.lessThan(vShell.mul(HS.cut[0]).add(HS.cut[1])).or(vShell.greaterThan(float(1.05).sub(fine)))));
    If(far.or(FC.cut).or(on.and(fh(q.add(9.1)).greaterThan(dens))), () => Discard());
    pCover.assign(float(1).sub(fine));
    const c = materialColor.rgb.mul(vc.rgb).toVar('tsl_bsC');
    If(pattern.greaterThan(2.5), () => {
      // an elephant's hide: a net of creases, deeper and across the legs and the trunk
      const n1 = abs(vn(vFP.mul(16)).sub(0.5)), n2 = abs(vn(vFP.mul(vec3(9, 60, 9))).sub(0.5));
      const crease = float(1).sub(smoothstep(0.0, 0.05, n1).mul(0.5)).sub(notS(0.03, n2).mul(0.35));
      c.mulAssign(mix(crease.mul(0.28).add(0.72).add(vn(vFP.mul(90)).mul(0.08)), 0.86, smoothstep(0.2, 0.6, fp.mul(400))));
    })
      .ElseIf(pattern.greaterThan(0.5).and(pattern.lessThan(1.5)), () => {
        // a Holstein's patches: big, ragged at their edges
        const nP = vn(vFP.mul(2.4).add(3.1)).mul(0.72).add(vn(vFP.mul(7.5).add(1.7)).mul(0.28));
        c.assign(mix(c, UR('uPatch', 'color'), smoothstep(0.5, 0.53, nP).mul(vHair.y)));
      })
      .ElseIf(pattern.greaterThan(1.5), () => {
        // a dapple grey: pale rounds in a darker net
        c.assign(mix(c.mul(1.1), c.mul(0.68), smoothstep(0.28, 0.55, worley(vFP.mul(10))).mul(vHair.y)));
      });
    // (each strand its own shade; darker at the root; the groom's tip over its root)
    const coarse = float(1).sub(fine);
    // (WP-FURCLOSE2: the close rung's own shade and root occlusion, render/tslFur.js furCloseTsl)
    c.mulAssign(mix(FC.vary(fh(q.add(3.7))).mul(HS.strand[1]).add(HS.strand[0]), HS.strand[2], fine).mul(FC.ao));
    c.mulAssign(float(1).sub(float(HS.root[0]).mul(float(1).sub(vShell)).mul(step(HS.root[1], vHair.x)).mul(coarse)));
    c.mulAssign(mix(1.0, vTip.w, vShell.mul(coarse)));
    const rough = materialRoughness.toVar('tsl_bsR');
    coatWeatherLook(c, rough, pN, vShell, cw, map, vFP);
    pRough.assign(rough);
    // (WP-ONELOOK: the highlight's wet, the weather's or its own map's; its gloss capped as every coat's, fur.json wet)
    const wet = max(clamp(cw.x, 0.0, 1.0).mul(float(1).sub(ctOn)), map.vCtA ? clamp(map.vCtA.x, 0.0, 1.0).mul(step(0.5, ctOn)) : float(0));
    P.wet.assign(wet);
    P.gloss.assign(min(wet.mul(WET.gain).add(1), float(WET.max)));
    return vec4(c, 1);
  })();
  n.colorNode = shadowOr(colour, shellShadow(vShell));
  // (WP-FURCLOSE2: an opaque cut-out on this path: no MSAA, no alpha to coverage)
  cutOut(n);
  n.normalNode = pN;
  n.roughnessNode = pRough;
  // the light: three's (the sheen, the probes, the caustics); (WP-ONELOOK) the other coats' highlight along the strand, its
  // species' lobes (uFurKK, fur.json hideKK) × hideKK.far where the strands are finer than a pixel; each directional light's
  // diffuse by the coat's own shade (furShade.js furSelfShadow(vShell, cover, contact): the far side's strands darker, the
  // skin at the root darker)
  const K = UR('uFurKK', 'vec4');
  const KK = vec4(K.x, K.yzw.mul(mix(float(KK_FAR), 1.0, clamp(pCover, 0.0, 1.0))));
  const rise = sqrt(max(0.0, float(1).sub(dot(vTip.xyz, vTip.xyz))));
  const tangent = strandTangent(vFP.mul(1000), normalize(vTip.xyz.add(vec3(1e-5))), rise);
  // (WP-ANIMALHEADS: the highlight's height the tips' where the strands are finer than a pixel, fur.json hideKK.even)
  const kkOut = mix(vShell, 1.0, smoothstep(0.0, FUR_RULES.hideKK.even, float(1).sub(clamp(pCover, 0.0, 1.0))));
  return furLit(n, tangent, kkOut, P, { KK, shade: coatShade({ shell: vShell, cover: pCover, normal: pN, contact: true }) });
}
