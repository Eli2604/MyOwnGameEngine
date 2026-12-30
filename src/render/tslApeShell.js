import {
  Fn, float, vec2, vec3, vec4, attribute, varying, property, If, Discard, materialReference, materialColor, vertexColor,
  positionLocal, positionGeometry, normalGeometry, mix, smoothstep, clamp, floor, fract, dot, abs, min, max, exp2, log2, ceil,
  select, dFdx, dFdy, fwidth, length,
} from 'three/tsl';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { surfaceNormalView, shadowOr, shellShadow, shellCastPosition } from './tslLook.js';
import { fh, vn } from './tslFur.js';
import { coatMapVaryings, bumpOn, coatWeatherLook, coatShadeLit } from './tslBeastShell.js';

/**
 * The apes' and monkeys' coat on the WebGPU path (WP-APESHELL, AAA-10; docs/engine/creatures/fur.md "The apes' and
 * monkeys' coat on WebGPU"; gpuPath.json `ported` 'apes:144' tsl:ape). Until now drawn there as three's plain node
 * material (their colour, no strands, no eyes). One material draws an ape's or a monkey's skin and its shells of hair
 * (render/apes.js coatMaterial, shared by every one of a kind; render/monkeys.js, models/dogHead.js too): it mirrors that
 * GLSL patch and reads the same uniforms and attributes, so the code that drives them (the season and the weather,
 * CREATURE_WX; the coat's map, render/coatTraceFx.js; the kind's groom, render/apes.js groomSculptFur) is the same on both:
 *
 *   apeShellNode(m, n)   on n (three's node version of the coat's MeshPhysicalMaterial, its sheen kept):
 *     vertex    each instance one shell out along the normal and the coat's flow by aShell (rules fur.json hide.lean), its
 *               length the sculpt's own hair × its kind's groom (aKindG.x), none where bare, hanging a little; before
 *               skinning, as begin_vertex. The coat's map read at the vertex on a near one's own copy (userData.coatU's
 *               uCt, uCtOn; tslBeastShell.js coatMapVaryings).
 *     fragment  the shells: the hair in tufts (as fine as strands close to, each a lock of them further off: the cell
 *               doubled to stay over a pixel), each strand a thin cone cut out of its cell, the shorter ones ending
 *               below the outer shells, thinned by the groom's density (aKindG.y), each its own shade lighter to its tip
 *               and the groom's tip (aKindG.z), evening out under a pixel; the skin: the roots darker under the hair,
 *               bare skin leathery with fine creases across on the surface's own normal (tslLook.js surfaceNormalView:
 *               never normalView); an eye's pupil, iris and white (the sculpt's bare 3 + its distance from the axis);
 *               the roughness by class (an eye glassy, the mouth wet, the teeth dull, bare skin, hair); the hair's sheen
 *               (the physical material's, by its colour: none on bare skin, an eye, the mouth); the season and the
 *               weather (furShade.js coatWeather) and the map's look (furGroom.js coatLook).
 *     light     three's (the sheen, the probes, the caustics), each directional light's diffuse by the coat's own shade
 *               (furShade.js furSelfShadow(vShell, cover): by that light's own direction; WebGL's by the first light's).
 *
 * The groom: the coat reads what the GLSL reads of it (sim/kindGroom.js hideGroom by render/apes.js groomSculptFur: each
 * region's length, density and tip, its lie on the flow); a region's clump, curl, pattern and patCol are the coat cards'
 * (tsl:coat) on either path. Numbers: fur.json apeShell (the GLSL's as written: test/apeShellGpu.test.js reads them line by
 * line). Its own shadow shape (WP-COATSHADOW): render/apes.js apeShellDepth's (render/furShadow.js
 * furShellDepth): three's WebGPU shadow pass runs only the castShadowPositionNode, not setupPosition, so the shells out there
 * skinned as an offset (tslLook.js shellCastPosition) and in that pass the opacity alone, dithered by how far out
 * (shellShadow); both where the coat casts its shells' depth now (its fur's mesh on the tiers whose cards cast), else whole.
 */

const AS = FUR_RULES.apeShell;
const B = AS.bare;
const LEAN = FUR_RULES.hide.lean;
const UR = (k, t) => materialReference(`userData.U.${k}.value`, t);

/** What the node port reads (the test): the uniforms by userData.U, the attributes, the coat map's holder. */
export const APE_SHELL_READS = {
  uniforms: ['uDensity', 'uCoatWx'],
  attributes: ['aShell', 'aHair', 'aKindG', 'aKindF'],
  coat: ['uCt', 'uCtOn'],
};

/** render/apes.js coatMaterial's patch ('apes:144') on n. */
export function apeShellNode(m, n) {
  const aShell = attribute('aShell', 'float'), aHair = attribute('aHair', 'vec2'), aKindG = attribute('aKindG', 'vec4'), aKindF = attribute('aKindF', 'vec3');
  const pos = positionGeometry, nrm = normalGeometry;
  const cw = UR('uCoatWx', 'vec3');
  // APE_HAIR_OFFSET (apes.js): out along the normal and the flow, none over bare skin, lying down a little; before skinning
  const OF = AS.offset;
  const apeFur = aHair.x.mul(aKindG.x).mul(float(1).sub(smoothstep(OF.bare[0], OF.bare[1], aHair.y)));
  const out = nrm.add(aKindF.mul(LEAN)).mul(aShell).mul(apeFur);
  const disp = out.sub(vec3(0, aShell.mul(aShell).mul(apeFur).mul(OF.droop), 0));
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(disp);
    return baseSetup(builder);
  };
  // (WP-COATSHADOW) the shadow pass's: APE_HAIR_OFFSET as apeShellDepth (no uniforms read: none bound to the pass's material)
  n.castShadowPositionNode = shellCastPosition(disp);
  // (the varyings packed: WebGPU's inter-stage variables are 16; vFP and vShell, vHair and the groom's density and tip)
  const vA = varying(vec4(pos, aShell));
  const vB = varying(vec4(aHair, aKindG.y, aKindG.z));
  const map = coatMapVaryings(m);
  const vFP = vA.xyz, vShell = vA.w, vHair = vB.xy, dens = vB.z, vTip = vB.w;
  // (its colour by vertex taken in here, as the GLSL's diffuseColor has it at color_fragment)
  const vc = m.vertexColors ? vertexColor() : vec4(1);
  n.vertexColors = false;
  // what the colour's function hands the normal, the roughness, the sheen and the light
  const pN = property('vec3', 'tsl_apN'), pRough = property('float', 'tsl_apRough'), pCover = property('float', 'tsl_apCover'), pSheen = property('vec3', 'tsl_apSheen');
  const SHEEN = AS.sheen, E = AS.eye, CR = AS.crease, RO = AS.rough;
  const sheenOf = (c) => min(c.mul(SHEEN.k).add(SHEEN.add), vec3(SHEEN.max));
  const colour = Fn(() => {
    // the derivatives first, in uniform control flow (before any discard or branch on a varying)
    const D = UR('uDensity', 'float');
    const px = float(0).toVar('tsl_apPx');
    px.assign(length(fwidth(vFP)));
    const bareK = clamp(vHair.y, 0.0, 1.0);
    // bare skin: leathery, creased (fine creases mostly across: a ridged noise stretched sideways; finer than a pixel smooth)
    const crN = vn(vFP.mul(vec3(CR.freq[0], CR.freq[1], CR.freq[2])).add(vec3(0, vn(vFP.mul(CR.warp[0])).mul(CR.warp[1]), 0)));
    const cr = float(1).sub(abs(crN.mul(2).sub(1)));
    const h = float(0).toVar('tsl_apH');
    h.assign(
      float(CR.h).mul(cr).mul(cr).mul(float(1).sub(smoothstep(CR.fade[0], CR.fade[1], px.mul(CR.fade[2]))))
        .add(float(CR.grain[1]).mul(vn(vFP.mul(CR.grain[0]))).mul(float(1).sub(smoothstep(CR.grainFade[0], CR.grainFade[1], px.mul(CR.grain[0]))))),
    );
    // (apes.js apeBump on the surface's own normal, turned to the side seen; only on the bare skin)
    const sn = surfaceNormalView();
    const skin = vShell.lessThan(B.shell).and(vHair.y.greaterThan(B.skin)).and(vHair.y.lessThan(B.teeth));
    pN.assign(select(skin, bumpOn(sn, vec2(dFdx(h), dFdy(h)).mul(bareK.mul(CR.bump))), sn));
    // the hair in tufts: a cell of the surface a strand close to, a lock of them further off (twice as broad at each step)
    const sc = exp2(max(0.0, ceil(log2(max(px.mul(D).mul(AS.tuft), 1e-4)))));
    const cp = vFP.mul(D.div(sc));
    const q = floor(cp);
    pCover.assign(0);
    pSheen.assign(vec3(0));
    const c = materialColor.rgb.mul(vc.rgb).toVar('tsl_apC');
    If(vShell.greaterThan(B.shell), () => {
      If(bareK.greaterThan(B.cut).or(vHair.x.lessThan(B.short)), () => Discard());
      // each a thin cone anywhere in its cell, thinner to its tip; the shorter ones end below the outer shells
      const len = fh(q).mul(AS.len[1]).add(AS.len[0]);
      const f = fract(cp).sub(0.5).sub(vec3(fh(q.add(1.3)), fh(q.add(5.1)), fh(q.add(8.7))).sub(0.5).mul(AS.cone.jitter));
      If(len.lessThan(vShell).or(dot(f, f).greaterThan(float(AS.cone.r2).mul(float(1).sub(vShell.mul(AS.cone.taper).div(len))))), () => Discard());
      // (its kind's groom: fewer strands where it is thin)
      If(fh(q.add(9.1)).greaterThan(dens), () => Discard());
      // each its own shade, a little lighter to its tip, evening out under a pixel; the groom's tip
      const grain = float(1).sub(smoothstep(AS.grain[0], AS.grain[1], px.mul(D)));
      c.mulAssign(mix(1.0, fh(q.add(3.7)).mul(AS.strand[1]).add(AS.strand[0]).mul(vShell.mul(AS.strand[3]).add(AS.strand[2])), grain));
      c.mulAssign(mix(1.0, vTip, vShell.mul(grain)));
      pCover.assign(grain);
      pSheen.assign(sheenOf(c));
    })
      .ElseIf(vHair.y.greaterThan(B.eye[0]), () => {
        // an eye: the black pupil, the iris round it (its fibres, darker at its rim), the white beyond (vHair.x of the iris's colour)
        const r = vHair.y.sub(B.eye[1]);
        const iris = c.mul(vn(vFP.mul(E.iris[2])).mul(E.iris[1]).add(E.iris[0]));
        const e = mix(vec3(E.black), iris, smoothstep(E.pupil[0], E.pupil[1], r)).mul(float(1).sub(smoothstep(E.rim[0], E.rim[1], r).mul(E.rim[2])));
        c.assign(mix(e, c.mul(vHair.x), smoothstep(E.white[0], E.white[1], r)));
      })
      .ElseIf(vHair.y.lessThan(B.teeth), () => {
        // the skin: under the hair its roots, a shade darker than the strands; the hair's sheen on it
        c.mulAssign(mix(AS.root, 1.0, bareK));
        pSheen.assign(sheenOf(c).mul(float(1).sub(bareK)));
      });
    // an eye glassy; the mouth's inside wet; the teeth dull; bare skin leathery; hair matt but for its tips
    const rough = select(
      vHair.y.greaterThan(B.eye[0]),
      float(RO.eye),
      select(vHair.y.greaterThan(B.mouth), float(RO.mouth), select(vHair.y.greaterThan(B.teeth), float(RO.teeth), mix(float(RO.hair[0]).sub(vShell.mul(RO.hair[1])), RO.skin, bareK))),
    ).toVar('tsl_apR');
    // furShade.js coatWeather and furGroom.js coatLook (on a near one's own copy, its map's)
    coatWeatherLook(c, rough, pN, vShell, cw, map, vFP);
    pRough.assign(rough);
    return vec4(c, 1);
  })();
  n.colorNode = shadowOr(colour, shellShadow(vShell));
  n.normalNode = pN;
  n.roughnessNode = pRough;
  // (the hair's sheen over the material's: none on bare skin, an eye, the mouth)
  n.sheenNode = pSheen;
  // the light: three's; each directional light's diffuse by the coat's own shade (furSelfShadow(vShell, apeCover): no contact)
  return coatShadeLit(n, { shell: vShell, cover: pCover, normal: pN });
}
