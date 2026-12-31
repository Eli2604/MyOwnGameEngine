/**
 * The operator's surface: one physically based material whose colour, roughness, metalness,
 * cloth sheen and bump are worked out per pixel from a material id (aId) and the object-space
 * position, so the sculpt needs no texture images: multicam ripstop with seams and dust, MOLLE
 * webbing, shemagh weave, suede gloves, beard and hair, skin, helmet coating, worn metal.
 *
 * Ids: 0 camo, 1 skin, 2 beard, 3 helmet, 4 glove, 5 black polymer, 6 metal, 7 lens, 8 ear cup,
 * 9 shemagh, 10 tan polymer, 11 boot, 12 webbing, 13 tan rail, 14 flag, 15 coyote pack,
 * 16 eye (the bare head's, sculpt.js faceBare: its uv from its middle: the iris, the pupil),
 * 17 carrier camo (MOLLE), 18 trouser camo (seams, dust), 19 hair; the face's rig (faceRig.js): 20 a lid
 * (its aUV: across, edge to root), 21 the mouth's inside, 22 teeth, 23 an eyeball (its aUV as 16's).
 * uHit (0..1) flashes it red when hit; uClay shows the bare sculpt.
 */
import * as THREE from 'three';
import { FX_N } from '../sim/faceSculpt.js';
import { HS_N } from '../sim/headShape.js';
import { teethUniforms, TEETH_SHOW } from './faceTeeth.js';
import { TEAR_SLOTS, SWEAT_SLOTS } from './faceTears.js';
import { MAKEUP_UNIFORM, makeupUniformValue } from './faceMakeup.js';
import { GARMENT_UNIFORMS, TEETH_UNIFORMS, TEAR_UNIFORM, SWEAT_UNIFORM, HEAD_SHAPE_UNIFORM, GARMENT_VERT_DECL, GARMENT_VERT, GARMENT_VERT_NORMAL, GARMENT_FRAG_DECL, GARMENT_FRAG_FN, GARMENT_FRAG } from './garment.js';
import { SKIN_UNIFORMS, skinUniformValues, SKIN_FRAG_DECL, SKIN_FRAG_FN, SKIN_VIEW, SKIN_AFTER } from './skinShader.js';
import { dqSkinMaterial } from './dqSkin.js';
import { patchShader, copyPatches, notFar, fadeFar, resolveFar, resolveNear, cutIfs, uniformBounds } from '../render/shaderPatch.js';
import { velocitySolo } from '../render/velocity.js';
import { defaultChartTexture } from './bodyHairMaskFig.js';
import { JIG_UNIFORM, jiggleUniformValue, JIGGLE_VERT_DECL, JIGGLE_VERT, MUS_UNIFORM, musUniformValue, PRESS_UNIFORM, pressUniformValue } from './jiggleShader.js';
import { a6Uniforms, A6_UNIFORM_NAMES, A6_VERT_DECL, A6_VERT, A6_CURV0, A6_FRAG_DECL, A6_FRAG_FN, A6_MASK, patchOperatorA6, splice } from './skinA6.js';
import { RELIEF_RED } from '../render/skinRelief.js';
import { figureCloseShadow, FIG_VERT } from '../render/figureShadow.js';
import { NECK_HEAD_GLSL, NECK_CREASE_VERT } from './neckShade.js';
import GARMENTS from '../files/rules/garments.json' with { type: 'json' };
import { FAR_FACE, FAR_FACE_TEX } from './farFace.js';
import COMPILE from '../files/rules/shaderCompile.json' with { type: 'json' };
import { oneLightLoop } from '../render/lightLoops.js';
import { cascadeOnce } from '../render/shadowCascades.js';

// (FEAT-494, WP-GARMENTS2: his boot's sole (the legs' id 5 under it drawn as id 11: operator/rig.js soleAsBoot) a band of its
// own under garments.json sole.height in its rubber's colour, the welt's groove over it; the dust after, as on the boot)
const SOLE_GLSL = (() => {
  const S = GARMENTS.sole, v = parseInt(String(S.color).slice(1), 16) || 0, c = { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
  const f = (v) => (+v).toFixed(4).replace(/0+$/, '');
  return `sc=mix(sc,lin(vec3(${f(c.r)},${f(c.g)},${f(c.b)})),1.-smoothstep(${f(S.height - 0.002)},${f(S.height)},p.y));sh-=.0005*exp(-pow((p.y-${f(S.height)})/${f(S.groove)},2.));`;
})();

// (the garment's surface with the skin's detail (skinShader.js): the sculpt view's clothes as skin, then veins, tendons, age, scars)
const SKIN_GARMENT_FRAG_0 = GARMENT_FRAG.replace(' if(gSkin)skinSurf(p,gFace);', notFar(SKIN_VIEW) + ' if(gSkin)skinSurf(p,gFace);' + SKIN_AFTER);

export const clayUniform = { value: 0 };
// (no tattoo picture: one clear texel)
const NO_TATTOO = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
NO_TATTOO.needsUpdate = true;
/**
 * His tattoos by picture (the Agent tab, PLAN3 EV): each a box in his bind space (uTatP: bind → the box, x and y the
 * picture's across [-0.5, 0.5], z from his limb's axis out through the skin [0, 0.5]); the picture its slot of uTatTex
 * (four across); on the skin only (id 1), so under his clothes nothing shows. Ink a little under the skin: its colour
 * mixed in by its alpha, darkened, the skin's sheen over it. (WP-FIGCOMPILE: read by its gradients, the box's turn of
 * vObj's (gOx, gOy, taken in surf() before its branches), the same mip as an implicit read: no gradient operation in a
 * loop behind an if, which made D3D (ANGLE) fail the program's first compile and compile it all again.)
 */
const TATTOO_ART = 'for(int i=0;i<4;i++){if(i>=uTatN)break;vec3 tq=(uTatP[i]*vec4(vObj,1.)).xyz;if(abs(tq.x)<.5&&abs(tq.y)<.5&&tq.z>0.&&tq.z<.5){mat3 tm=mat3(uTatP[i]);vec4 ti=textureGrad(uTatTex,vec2((tq.x+.5+float(i))*.25,tq.y+.5),(tm*gOx).xy*vec2(.25,1.),(tm*gOy).xy*vec2(.25,1.));sc=mix(sc,ti.rgb*.8,ti.a*.88);}}';
// (the noise's loops bounded by a uniform (4) the compiler cannot see, so it keeps each loop once
// instead of unrolling it: on D3D (ANGLE) the unrolled surface took 45 s to compile, the page frozen)
const opN = { value: 4 };
// (WP-OPCOMPILE3: 0, never set: the figure's own loops of a number count bounded by it plus that number, render/shaderPatch.js
// uniformBounds, so D3D keeps each a loop (one copy of its body) instead of writing it out each turn: ownLoops below)
const opZ = { value: 0 };
// (WP-BODYFIX: the bones', veins' and tendons' relief (shM) in the red's normal too, as much as src/files/rules/skinRelief.json redFollow; × the bump's 1.4)
const RED_H = (1.4 * RELIEF_RED).toFixed(4);

/** A material for one figure (each has its own hit flash). */
export function makeOperatorMaterial() {
  // uCloth: an outfit's cloth (rgb) over the camouflage, by how much (a): a knight's tabard, a robe (ai/archetypes.js)
  // uMud: the mud on him (sim/mud.js): boots, legs, body (0..1) and how wet it still is
  const U = { clay: clayUniform, hit: { value: 0 }, cloth: { value: [0.5, 0.5, 0.5, 0] }, mud: { value: [0, 0, 0, 1] }, skin: { value: [0, 0, 0, 0] }, tattoo: { value: 0 } };
  // his tattoos placed and scaled (the Agent tab's marks, PLAN3 EV: operator/kitGear.js tattooArt): up to four boxes in his bind
  // space, each projecting its slot of one picture (four slots across) onto his bare skin
  U.tatN = { value: 0 };
  U.tatP = { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) };
  U.tatTex = { value: NO_TATTOO };
  // the clothes drawn on him and his face (garment.js: setOutfit's garmentOf, setLooks' faceOf)
  for (const k of GARMENT_UNIFORMS) U[k] = { value: [0, 0, 0, 0] };
  // his face as sculpted (sim/faceSculpt.js faceUniforms: eyes, mouth, teeth, brows, its shape): one array, all 0 the base face
  U.uFX = { value: new Float32Array(FX_N * 4) };
  // (FEAT-349 WP-PERSONBODY) the head's region moves on his sculpted head (sim/headShape.js headShapeUniforms: all 0 none)
  U[HEAD_SHAPE_UNIFORM] = { value: new Float32Array(HS_N * 4) };
  // (FEAT-347) his tears close up (operator/faceTears.js: the header's count 0, none: the painted track)
  U[TEAR_UNIFORM] = { value: new Float32Array(TEAR_SLOTS * 4) };
  U[SWEAT_UNIFORM] = { value: new Float32Array(SWEAT_SLOTS * 4) };
  // (FEAT-350) his make-up and marks (operator/faceMakeup.js applyMakeup: all 0 none; his ICT head's material shares it)
  U[MAKEUP_UNIFORM] = makeupUniformValue();
  // his teeth close up (FEAT-233 T2, operator/faceTeeth.js teethUniforms: his set laid on the arch, their fade 0: folded): a
  // human's until his face says (OperatorFigure.applyFace)
  for (const [k, n] of Object.entries(TEETH_UNIFORMS)) U[k] = { value: new Float32Array(n * 4) };
  teethUniforms(null, {}, U.uTE.value, U.uTP.value);
  // his skin's detail and the weather's masks (skinShader.js; operator/sculptLayers.js sets them)
  Object.assign(U, skinUniformValues());
  // (WP-HAIRZONE4: the body hair's chart, the shared default until his body zones are painted: operator/bodyHairMaskFig.js)
  U.uBhM.value = defaultChartTexture();
  // (FEAT-341, AAA A6: the tier's skin and eye switches and the pre-integrated table, shared; uWrk his own: skinA6.js)
  Object.assign(U, a6Uniforms());
  // his fat and muscle swinging (jiggleShader.js; OperatorFigure.jiggleStep writes each lump's offset): all 0, nothing moves
  U[JIG_UNIFORM] = jiggleUniformValue();
  // his muscles working (jiggleShader.js MUS_UNIFORM: operator/figureDetail.js writes each slot's swell at the close rung): all 0
  U[MUS_UNIFORM] = musUniformValue();
  // FEAT-24 (WP-JIGGLE): a waistband and a seat pressing his flesh (jiggleShader.js PRESS_UNIFORM: operator/rig.js pressStep): all 0
  U[PRESS_UNIFORM] = pressUniformValue();
  // what a worn garment covers of him (operator/garmentWear.js garmentFrame; FEAT-204): his own drawn clothes cut away
  // there, not left to show through it: x his feet below the boots' tops, y..z his legs under trousers (m, bind pose);
  // uCov2 x..y his uniform under a coat, its sleeves too (0: nothing covered)
  U.cov = { value: new THREE.Vector4() };
  U.cov2 = { value: new THREE.Vector4() };
  // what his clothes by patterns cover of his bare skin all round (operator/clothFigure.js skinCover; FEAT-257): his skin
  // cut away there: uSkC x..y his legs (m, bind pose), z..w his arms (their place: shoulder 0, elbow 1, wrist 2);
  // uSkC2 x..y his trunk, z his feet below it (his boots' tops), w on
  U.skc = { value: new THREE.Vector4() };
  U.skc2 = { value: new THREE.Vector4() };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, envMapIntensity: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff });
  // (its program's name in ?shaderStats=1 and the background compile's slowest list: render/shaderStats.js, WP-SHADERCOST)
  m.name = 'operator';
  patchShader(m, 'shader:39', (sh) => operatorShader(sh, U));
  // (FEAT-494: skinned keeping its volume where his skeleton says so: operator/dqSkin.js)
  dqSkinMaterial(m);
  // (WP-FACELIGHT: the key's close map round the nearest head, render/figureShadow.js; his body and ICT head the same patch: one program)
  figureCloseShadow(m);
  m.customProgramCacheKey = () => 'operator-v34';
  // (WP-OPCOMPILE4: drawn with its first output alone, its motion by its twin: render/velocity.js velocitySolo; its siblings
  // (the ICT head's, the near, far and kit ones) copy its userData, the mark with it)
  velocitySolo(m, makeOperatorMotion);
  m.userData.uHit = U.hit;
  m.userData.uCloth = U.cloth;
  m.userData.uMud = U.mud;
  // his looks (ai/agents.js, OperatorFigure.setLooks): the skin's tone, tattoos
  m.userData.uSkin = U.skin;
  m.userData.uTattoo = U.tattoo;
  m.userData.tattooArt = { n: U.tatN, p: U.tatP, tex: U.tatTex };
  m.userData.garment = Object.fromEntries([...GARMENT_UNIFORMS, 'uFX', HEAD_SHAPE_UNIFORM, TEAR_UNIFORM, SWEAT_UNIFORM, ...Object.keys(TEETH_UNIFORMS)].map((k) => [k, U[k]]));
  for (const k of SKIN_UNIFORMS) m.userData[k] = U[k];
  for (const k of A6_UNIFORM_NAMES) m.userData[k] = U[k];
  m.userData[JIG_UNIFORM] = U[JIG_UNIFORM];
  m.userData[MUS_UNIFORM] = U[MUS_UNIFORM];
  m.userData[PRESS_UNIFORM] = U[PRESS_UNIFORM];
  m.userData.uCover = U.cov;
  m.userData.uCover2 = U.cov2;
  m.userData.uSkinCover = U.skc;
  m.userData.uSkinCover2 = U.skc2;
  // his stand-in while this program compiles (render/asyncCompile.js: drawn in its place till it is in)
  m.userData.standIn = makeOperatorLite(U);
  m.userData.U = U;
  return m;
}

/**
 * A sibling of a figure's material for his ICT head (operator/ictHead.js, AAA-1 A5): the same program (the same patch and
 * key: nothing more to compile) and his uniforms (his skin, hair, clothes, his face's pose, gaze, life, hit flash): the ICT
 * shapes move that face, not the sculpt's fields (FEAT-287: the vertex shader leaves them out on the ICT head, aG.x 3.25:
 * faceRig.js fIct; the pose is shared so the fragment's wrinkles follow it), its own teeth close-up off (uTE, uTP 0: his ICT
 * teeth are drawn as the painted strip's, by its slots; his tongue set's colour copied in, rig.js applyFace) and its own
 * copy of his face's sliders (uFX: the ones the identity carries zeroed by ictHead.js).
 */
export function makeOperatorHeadMaterial(base) {
  const B = base.userData.U;
  const U = { ...B };
  for (const [k, n] of Object.entries(TEETH_UNIFORMS)) U[k] = { value: new Float32Array(n * 4) };
  U.uFX = { value: new Float32Array(FX_N * 4) };
  // (WP-FACEFOLDS: the wrinkles' expression per side, three vec4s: faceWrinkles.js foldWeights, rig.js updateFace writes them)
  U.uWrk = { value: new Float32Array(12) };
  // (his own material's kind: not one more hand-made lit material, test/materials.test.js)
  const m = new base.constructor({ color: 0xffffff, roughness: 0.8, metalness: 0, envMapIntensity: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff });
  patchShader(m, 'shader:39', (sh) => operatorShader(sh, U));
  dqSkinMaterial(m);
  // (WP-FACELIGHT: the key's close map round the nearest head, render/figureShadow.js; his body and ICT head the same patch: one program)
  figureCloseShadow(m);
  m.customProgramCacheKey = () => 'operator-v34';
  Object.assign(m.userData, base.userData, { U, uFX: U.uFX, uWrk: U.uWrk, head: true });
  // (WP-OPCOMPILE2: the body's near sibling not the head's: its own, makeOperatorNearMaterial(this))
  delete m.userData.nearMat;
  delete m.userData.standInFirst;
  m.userData.standIn = makeOperatorLite(U);
  return m;
}

/**
 * (FEAT-337, AAA A5, WP-FARFACE) A sibling of his ICT head's material (head: makeOperatorHeadMaterial's) for his far rung
 * (operator/ictFar.js, rig.js farStep): the head's program with his own far-face bake read over his face's skin (FAR_FACE_FRAG:
 * operator/farFace.js, a picture of his face from the front, a ratio over the neutral skin, his own skin times it). One
 * program for every figure's far head (its key 'operator-far-v5': one more program in all, not one a person; its own text,
 * the far rung's only: #define OP_FAR strips the close-only paths, WP-OPCOMPILE); each figure's
 * picture its own uniform (uFarT), its window (uFarB) and weight (uFarW: 0 until his bake is done). His head's uniforms shared
 * (the same holders: what rig.js writes into the head's reaches this one). Detail by distance: the close and near rungs draw
 * his face procedurally in full (the head's own material), the far rung takes the bake.
 */
export function makeOperatorFarHeadMaterial(head) {
  const B = head.userData.U, [x0, x1, y0, y1] = FAR_FACE.box;
  const U = { ...B, uFarT: { value: FAR_FACE_TEX }, uFarB: { value: [x0, 1 / (x1 - x0), y1, 1 / (y1 - y0)] }, uFarW: { value: [0, ...FAR_FACE.runtime.front, 0] } };
  const m = new head.constructor({ color: 0xffffff, roughness: 0.8, metalness: 0, envMapIntensity: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff });
  m.name = 'operator:far';
  // (WP-OPCOMPILE: the far program's own text, what the far rung draws only: render/shaderPatch.js notFar)
  m.defines = { OP_FAR: '' };
  patchShader(m, 'shader:39', (sh) => operatorShader(sh, U, false, true));
  // (WP-MAINMERGE: not dqSkinMaterial: the far rung skins linearly, rig.js skinOn (the close and near rungs only), so its vertex stage stays the far one's)
  m.customProgramCacheKey = () => 'operator-far-v5';
  Object.assign(m.userData, head.userData, { U, head: true, farFace: { tex: U.uFarT, box: U.uFarB, w: U.uFarW } });
  delete m.userData.nearMat;
  delete m.userData.standInFirst;
  delete m.userData.isNear;
  delete m.userData.closeMat;
  m.userData.standIn = makeOperatorLite(U);
  return m;
}
/**
 * (WP-OPCOMPILE2) A sibling of a figure's material (his body's, makeOperatorMaterial, or his ICT head's, makeOperatorHeadMaterial)
 * for the near rung and further (render/people.js RUNG.NEAR, RUNG.FIGURE: operator/rig.js rungMaterials puts it on his meshes
 * off the close rung): the same surface without what only the close rung draws (#define OP_NEAR: NEAR_CUT, the skin's fine
 * detail, the goosebumps, the hands' fine relief, the simulated tears and sweat, each off by its uniform off the close rung)
 * and its noise octaves under a pixel at the near rung's nearest written as their mean (shaderCompile.json near.fadeFreq).
 * One program for every figure's near body and head (its key 'operator-near-v4'); his uniforms shared (the same holders). His
 * close material's stand-in while its program compiles (render/asyncCompile.js: the near program drawn meanwhile, not the plain
 * one): the close program is compiled only once someone comes close. Its own stand-in the plain one (makeOperatorLite).
 */
export function makeOperatorNearMaterial(base) {
  const U = base.userData.U;
  const m = new base.constructor({ color: 0xffffff, roughness: 0.8, metalness: 0, envMapIntensity: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff });
  m.name = 'operator:near';
  m.defines = { OP_NEAR: '' };
  patchShader(m, 'shader:39', (sh) => operatorShader(sh, U, false, false, true));
  // (WP-MAINMERGE: skinned as his close program skins him, operator/dqSkin.js WP-DQGPU: it is that program's stand-in, no jump when it comes in)
  dqSkinMaterial(m);
  m.customProgramCacheKey = () => 'operator-near-v4';
  Object.assign(m.userData, base.userData, { isNear: true, closeMat: base });
  delete m.userData.nearMat;
  delete m.userData.standInFirst;
  m.userData.standIn = base.userData.standIn ?? makeOperatorLite(U);
  // (the close material drawn as this one while its own program compiles, once this one's is in: render/asyncCompile.js standInFirst)
  base.userData.nearMat = m;
  base.userData.standInFirst = m;
  return m;
}
/**
 * (WP-OPCOMPILE2) What the near program cuts (shaderPatch.js cutIfs): the ifs off at the near rung by their uniforms (each found:
 * a moved anchor throws) and the close rung's switches as constants (uSkM.z 1 or 2 there: render/people.js rungAllows' skin, so
 * the fine detail's cr and the scars' relief rl 0). vertex: its vertex stage's (the teeth close up, faceTeeth.js TEETH_SHOW: shown
 * at the close rung only, rig.js updateFace, never on the ICT head's own uTE; the muscles working, jiggleShader.js uMus[2].w:
 * human.rig.json's muscles all lod 'close', operator/figureDetail.js clears them off it).
 */
export const NEAR_CUT = {
  vertex: [`uTE[${(TEETH_SHOW - 3) / 4}].w>0.`, 'uMus[2].w>.5'],
  heads: ['cr>0.', 'uSkM.w>0.&&body&&uSkM.z>2.5', 'uHd.w>1.5&&abs(uSkM.z-1.5)>.9', 'uTD[0].x>.5&&', 'uSD[0].x>.5&&'],
  swaps: [
    ['float cr=uSkM.z<.5||uSkM.z>2.5?1.:0.;', 'const float cr=0.;'],
    ['float rl=uSkM.z<.5||uSkM.z>2.5?1.:0.;', 'const float rl=0.;'],
  ],
};
/**
 * (FAR_FACE_FRAG) the far head's face skin (id 1, aG.x 3.25) times his bake: head-local x, y in its window (uFarB: x0, 1/width,
 * y1, 1/height), read by its gradients from vObj's (gOx, gOy: no gradient operation in a branch, WP-FIGCOMPILE), its rgb a ratio
 * halved, by its cover, the weight uFarW.x and towards the front (head-local z from uFarW.y to .z).
 */
const FAR_FACE_DECL = 'uniform sampler2D uFarT;uniform vec4 uFarB,uFarW;';
const FAR_FACE_FRAG = ` if(uFarW.x>0.&&id==1&&vG.x>2.5&&vG.x<3.5){vec3 fh=headL(p);vec2 fu=vec2((fh.x-uFarB.x)*uFarB.y,(uFarB.z-fh.y)*uFarB.w);
  if(fu.x>0.&&fu.x<1.&&fu.y>0.&&fu.y<1.){vec2 fs=vec2(uFarB.y,-uFarB.w);vec4 fb=textureGrad(uFarT,fu,vec2(dot(gOx,HX),dot(gOx,HY))*fs,vec2(dot(gOy,HX),dot(gOy,HY))*fs);
   float fw=uFarW.x*fb.a*smoothstep(uFarW.y,uFarW.z,fh.z);sc*=mix(vec3(1.),fb.rgb*2.,fw);}}
`;
export const FAR_FACE_GLSL = FAR_FACE_FRAG;

/**
 * (WP-SHADERCOST) A sibling of a figure's material for his kit: the rifle, its magazine, the carbine on his back, the helmet and
 * the pack (operator/rig.js mk). Their parts are only these ids (sculpt.js gStock, gReceiver, gFront, gMag, gHelmet, gPack):
 * KIT_IDS, no skin, no face, no hair, no camouflage. Drawn with his own material they were a second copy of his whole program
 * (unskinned: they hang on a bone as plain meshes), the skin, the face, the eyes, the garments and the skin's light in it: on
 * D3D (ANGLE) as slow to compile as his body's, the pasture's first load ~90 s frozen for the two. This one is his surface's kit
 * ids alone with three's own light (operatorShader's kit: kitFragment); his uniforms (the hit flash, the mud, the weather, the
 * clay view) shared with his own, his stand-in his own. The same look: what it leaves out never draws on a kit's pixel. (The
 * helmet's and the pack's library files keep these ids, operator/wornGear.js OP_IDS; a region given another id in the Objects
 * editor would draw as the plain grey of no id: give it one of KIT_IDS.)
 */
export const KIT_IDS = [3, 5, 6, 7, 10, 12, 13, 14, 15];
export function makeOperatorKitMaterial(base) {
  const U = base.userData.U;
  const m = new base.constructor({ color: 0xffffff, roughness: 0.8, metalness: 0, envMapIntensity: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff });
  m.name = 'operator:kit';
  patchShader(m, 'shader:39', (sh) => operatorShader(sh, U, true));
  m.customProgramCacheKey = () => 'operator-kit-v2';
  Object.assign(m.userData, base.userData, { kit: true });
  delete m.userData.nearMat;
  delete m.userData.standInFirst;
  return m;
}

/**
 * The figure's stand-in while his own program compiles (PLAN3 GC; WP-SHADERCOST2). His program (operatorShader) is the
 * slowest of a scene by far: ~45-105 s on D3D (ANGLE) from a cold program cache, the time in its procedural surface (the
 * camouflage's and the cloth's noise, the garments, the skin) and its vertex stage (the garments' thickness, the face's
 * rig, the jiggle: 50 k characters). This one is three's standard material, lit as his, skinned by three's own skinning
 * (the same bones, so he stands and moves exactly where he will), each part one flat colour worked out per vertex
 * (liteCol: the camouflage's mean, the skin's tone, the period clothes' colours by region, the outfit's cloth, the kit's
 * colours; flat across a triangle as his part id is) and his occlusion, his own clothes cut where a worn garment covers
 * them (coverCut), his hit flash; nothing else of his (WP-SHADERCOST2: it carried his whole vertex stage and the face's
 * uniforms, a 109 k character fragment, and gave no relief). His sculpt's shader-made moves (the garments' few mm, his
 * build's belly, the face's sliders) are his own program's: drawn as the plain sculpt till it is in. What it adds to
 * three's own text is a few hundred characters each side (test/shaderCost2.test.js, src/files/rules/shaderCompile.json
 * standIn). Drawn in his place by the background compile (material.userData.standIn, render/asyncCompile.js) until his
 * own program is ready, then he is drawn as himself. Its uniforms are his (his colours, his hit flash, his covers).
 */
export function makeOperatorLite(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.8 });
  m.name = 'standIn:operator';
  patchShader(m, 'shader:lite', (sh) => operatorLiteShader(sh, U));
  // (skinned as his own program skins him, the twist and the joints' correctives with it: operator/dqSkin.js; WP-DQGPU)
  dqSkinMaterial(m);
  m.customProgramCacheKey = () => 'operator-lite-8';
  m.userData.isStandIn = true;
  // (WP-OPCOMPILE4: ~25 s to compile in the pasture: drawn with its first output alone too, render/velocity.js velocitySolo)
  velocitySolo(m, makeOperatorMotion);
  // (his uniforms where the WebGPU path's port reads them: render/tslMaterials.js figureSurface; not enumerable, nothing else sees it)
  Object.defineProperty(m.userData, 'U', { value: U });
  return m;
}
// (the stand-in's colour of a part, per vertex: his part id, his region (aG.x: 0 trunk, 1 arms, 2 legs, 5+ a coat's skirt);
// LITE_FN and LITE_SET the stand-in's only, not its motion twin's: MOTION_DROPS)
const LITE_FN = `vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 liteSkin(){return lin(uSkin.a>0.?uSkin.rgb:vec3(.80,.58,.45));}
vec3 liteCol(int id,vec2 g){
 if(id==0||id==17||id==18)return uCloth.a>0.?mix(lin(vec3(.55,.5,.38)),lin(uCloth.rgb),uCloth.a):lin(vec3(.55,.5,.38));
 if(id==1||id==20){if(uGOn.x>.5&&g.x<2.5){if(g.x>1.5)return uGLegs.a>0.?uGLegs.rgb:liteSkin();return uGCoat.a>0.?uGCoat.rgb:uGShirt.rgb;}if(uGOn.x>.5&&g.x>4.5)return uGCoat.rgb;return liteSkin();}
 if(id==2||id==19)return uHair.a>0.?uHair.rgb:lin(vec3(.42,.25,.13));
 if(id==3)return lin(vec3(.64,.56,.43));
 if(id==4)return lin(vec3(.68,.53,.38));
 if(id==5)return lin(vec3(.11));
 if(id==6)return lin(vec3(.2,.2,.21));
 if(id==7)return lin(vec3(.05,.042,.03));
 if(id==8)return lin(vec3(.42,.3,.19));
 if(id==9)return lin(vec3(.5,.44,.33));
 if(id==10||id==13)return lin(vec3(.58,.48,.36));
 if(id==11)return lin(vec3(.6,.51,.39));
 if(id==12)return lin(vec3(.45,.38,.28));
 if(id==14)return lin(vec3(.45,.44,.4));
 if(id==15)return lin(vec3(.48,.4,.3));
 if(id==16||id==23)return lin(vec3(.8,.78,.75));
 if(id==21)return lin(vec3(.3,.08,.08));
 if(id==22)return lin(vec3(.8,.78,.7));
 return vec3(.25);}`;
const LITE_VERT_DECL = `attribute float aId;attribute float aAO;attribute vec2 aG;
uniform vec4 uCloth,uSkin,uGOn,uGShirt,uGCoat,uGLegs,uHair;
flat varying float vId;flat varying vec3 vLite;varying float vAO;varying vec3 vObj;varying vec2 vG;varying float vSk;
${LITE_FN}`;
const LITE_SET = 'vLite=liteCol(int(aId+.5),aG);';
const LITE_VERT = `vId=aId;vAO=aAO;vObj=position;vG=aG;${LITE_SET}
#ifdef USE_SKINNING
vSk=skinWeight.y<-.5?0.:1.;
#else
vSk=0.;
#endif`;
/**
 * (WP-OPCOMPILE4, FEAT-337) A figure material's motion twin (render/velocity.js velocitySolo): his material (body, ICT head,
 * near, far, kit, stand-in) is drawn into the scene's target with its first output only, so ANGLE on D3D11 never compiles
 * its pixel shader a second time at its first draw (render/drawLayout.js); this draws the velocity's and the SSR's outputs
 * over the same pixels right after. Its vertex stage his material's own (its patches copied: the same skinning, the
 * garments' few mm, the face's rig: the same place on the screen; shaderCompile.json motion.polygonOffset a hair nearer,
 * LEQUAL, no depth written), its fragment nothing but those outputs (written by the velocity's hook round its main: the
 * motion from the vertex stage's pair; the material output by his part's id, motion.byId). His uniforms shared (the
 * patches' closures). One program for each of his programs (its key his material's, '~motion2'), compiled in the background
 * (nothing drawn for it meanwhile: userData.noStandIn; the loading screen does not wait for it: compileLate).
 * (WP-OPCOMPILE5) Its vertex stage light: what moves his surface kept to the character (the skinning this frame's and last
 * frame's, the volume-keeping blend, the face's rig, the head's shape, the garments' few mm, the jiggle and the press, the
 * neck's turn), what only his surface's look reads left out (MOTION_DROPS: three's normals, the view position, the shadows'
 * and the fog's coordinates, the close map's, the skin's pigments and curvature, the neck's creases, the normals the neck
 * and the teeth work out, the stand-in's colours); shaderCompile.json motion.lightVertex false keeps his whole vertex stage.
 */
export function makeOperatorMotion(src) {
  const m = new src.constructor();
  for (const k of MOTION_COPY) if (k in src && typeof src[k] !== 'object') m[k] = src[k];
  for (const k of ['color', 'sheenColor']) if (src[k]?.isColor && m[k]?.isColor) m[k].copy(src[k]);
  m.name = `${src.name || 'operator'}:motion`;
  m.defines = { ...(src.defines ?? {}) };
  copyPatches(src, m);
  patchShader(m, 'motion', motionShader);
  m.customProgramCacheKey = () => `${src.customProgramCacheKey()}~motion2`;
  m.depthWrite = false;
  m.depthFunc = THREE.LessEqualDepth;
  m.polygonOffset = true;
  [m.polygonOffsetFactor, m.polygonOffsetUnits] = COMPILE.motion.polygonOffset;
  Object.assign(m.userData, { noStandIn: true, compileLate: true, motionOf: src });
  return m;
}
// (what of the material's own settings its vertex stage and three's program key read)
const MOTION_COPY = ['roughness', 'metalness', 'envMapIntensity', 'sheen', 'sheenRoughness', 'side', 'flatShading', 'vertexColors', 'fog', 'skinning'];
/** The twin's fragment: the part's id (every figure vertex stage writes vId), its roughness and metalness by the rules. */
export const MOTION_FRAG = (() => {
  const M = COMPILE.motion, f = (v) => ((t) => (t.includes('.') ? t : t + '.'))(String(+(+v).toFixed(3)));
  const vec = (r) => `vec2(${f(r[0])},${f(r[1])})`;
  const by = new Map();
  for (const [id, r] of Object.entries(M.byId)) {
    const k = vec(r);
    if (k !== vec(M.default)) by.set(k, [...(by.get(k) ?? []), +id]);
  }
  const ifs = [...by].map(([k, ids]) => `if(${ids.map((i) => `id==${i}`).join('||')})rm=${k};`).join('else ');
  return `flat varying float vId;
void main(){
 gl_FragColor=vec4(0.);
#ifdef VEL_MAT
 int id=int(vId+.5);vec2 rm=${vec(M.default)};
 ${ifs}
 velRough=rm.x;velMetal=rm.y;velSsr=1.;
#endif
}`;
})();
/**
 * (WP-OPCOMPILE5) What the twin's vertex stage leaves out of its source's: [name, text, put in its place], each where the
 * text is found (the figure's programs have different parts: the far head no neck, the near one no teeth, the stand-in its
 * colours). None of it moves a vertex: the normals the neck's creases and the teeth work out (the head's normal reaches his
 * position only through the press and the jiggle, which leave the head out), the varyings only the surface's fragment reads,
 * three's normal, view, shadow and fog chunks. objectNormal itself is kept (the jiggle and the press move the body along it).
 */
export const MOTION_DROPS = [
  ['pigment', A6_VERT, ''],
  ['neckCrease', NECK_CREASE_VERT, ''],
  ['neckNormal', NECK_HEAD_GLSL, 'if(nkOn&&fid<3&&!fIct)d2+=fn*nkF(r,nkN);\n'],
  ['teethNormal', 'fn=teethN(aUV.x,aUV.y,h);', ''],
  ['liteColour', LITE_SET, ''],
  ['liteFn', LITE_FN, ''],
  ['figShadow', FIG_VERT, ''],
  ['normal', '#include <defaultnormal_vertex>', ''],
  ['vNormal', '#include <normal_vertex>', ''],
  ['viewPosition', 'vViewPosition = - mvPosition.xyz;', ''],
  ['worldPosition', '#include <worldpos_vertex>', ''],
  ['shadowCoords', '#include <shadowmap_vertex>', ''],
  ['fog', '#include <fog_vertex>', ''],
];
/** A vertex text with MOTION_DROPS left out → { text, dropped: the names found }. */
export function motionVertex(text) {
  const dropped = [];
  for (const [name, a, b] of MOTION_DROPS) {
    if (!a || !text.includes(a)) continue;
    text = text.split(a).join(b);
    dropped.push(name);
  }
  return { text, dropped };
}
const motionShader = (sh) => {
  sh.fragmentShader = MOTION_FRAG;
  if (COMPILE.motion.lightVertex !== false) sh.vertexShader = motionVertex(sh.vertexShader).text;
};

function operatorLiteShader(sh, U) {
  sh.uniforms.uHit = U.hit;
  sh.uniforms.uCloth = U.cloth;
  sh.uniforms.uSkin = U.skin;
  for (const k of ['uGOn', 'uGShirt', 'uGCoat', 'uGLegs', 'uHair']) sh.uniforms[k] = U[k];
  sh.uniforms.uCov = U.cov;
  sh.uniforms.uCov2 = U.cov2;
  sh.uniforms.uSkC = U.skc;
  sh.uniforms.uSkC2 = U.skc2;
  // (three's skinning, morphs and normals as they are: only the varyings and the part's colour added)
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + LITE_VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + LITE_VERT);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
uniform float uHit;flat varying float vId;flat varying vec3 vLite;varying vec3 vObj;varying float vAO;varying vec2 vG;
${COVER_FRAG}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\ncoverCut();float aoD=vAO*vAO*(3.-2.*vAO);diffuseColor.rgb=mix(vLite*mix(1.,aoD,.45),vec3(.75,.04,.02),uHit*.5);');
}

// a lens (id 7): the sky and the ground in it by its reflection, with Fresnel (the scene's own image-based light
// adds to it where there is one; without, a glass was drawn as a black band)
const LENS = `if(int(vId+.5)==7&&uClay<.5){vec3 vd=normalize(vViewPosition);vec3 rw=transformDirectionByInverseViewMatrix(reflect(-vd,normal),viewMatrix);
 float k=rw.y;vec3 env=k>0.?mix(vec3(.55,.6,.66),vec3(.22,.32,.5),sqrt(k)):mix(vec3(.2,.18,.15),vec3(.05,.045,.04),sqrt(-k));
 env+=vec3(.9)*smoothstep(.55,.7,k)*(1.-smoothstep(.85,.95,k))*.6;
 float fr=.04+.96*pow(1.-clamp(dot(normal,vd),0.,1.),5.);totalEmissiveRadiance+=env*(fr*.85+.07);}`;
/**
 * The skin's light (AAA-2; the plan's 1.2: pre-integrated scattering's shape without its table): three's physical direct
 * light with its diffuse, where sSSS (skinSurf) says skin, wrapped round the terminator per channel (red the furthest, as
 * light that went under the skin and came out past the shadow's edge: the red bleed at a shadow's edge), its red lit by
 * the normal before the pores' and lines' relief (sN0: the relief blurred out of it as the light under the skin blurs
 * it) but with the bones', veins' and tendons' (shM: shapes under the skin, millimetres wide; WP-BODYFIX: left out of the
 * red's normal, each one's side away from the light drew a saturated red line, the lead's shot's streaks over the collarbones,
 * the chest, the elbow and the ribs; render/skinRelief.js RELIEF_RED); and the occlusion's shade warmer on skin (the aomap step). A few instructions a light; every rung, every tier.
 */
export const SKIN_ANCHOR = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const SKIN_LIGHT_0 = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  SKIN_ANCHOR,
  `vec3 sIrr=irradiance;
	if(sSSS>0.){vec3 sw=vec3(.42,.16,.1);float sl0=dot(sN0,directLight.direction),sl=dot(geometryNormal,directLight.direction);
		sIrr=mix(irradiance,clamp((vec3(sl0,sl,sl)+sw)/(1.+sw),0.,1.)*directLight.color,sSSS);}
	reflectedLight.directDiffuse += sIrr * diffuseBRDF * ( 1.0 - F );`,
);
// (FEAT-341, AAA A6, operator/skinA6.js: pre-integrated diffuse and two lobes in the light; the eye, the pores by region,
// the wrinkles by the ICT shapes in the garment's chunks: spliced at named anchors, a missing one throws)
const A6 = patchOperatorA6({ fn: GARMENT_FRAG_FN, frag: SKIN_GARMENT_FRAG_0, light: SKIN_LIGHT_0 });
const SKIN_LIGHT = A6.light;
const SKIN_GARMENT_FRAG = A6.frag;
// (his vertices: the id, the uv, the occlusion, the garments' thickness and the jiggle; his program's and his stand-in's)
function operatorVertex(sh) {
  sh.vertexShader=sh.vertexShader
   .replace('#include <common>','#include <common>\nattribute float aId;attribute vec2 aUV;attribute float aAO;attribute vec3 aRest;flat varying float vId;varying vec2 vUV;varying vec3 vObj;varying float vAO;varying float vSk;'+GARMENT_VERT_DECL+JIGGLE_VERT_DECL+A6_VERT_DECL)
   .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+GARMENT_VERT_NORMAL)
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvId=aId;vUV=aUV;vObj=aG.x>3.1&&aG.x<3.5?aRest:position;vAO=aAO;\n#ifdef USE_SKINNING\nvSk=skinWeight.y<-.5?0.:1.;\n#else\nvSk=0.;\n#endif\n'+GARMENT_VERT+JIGGLE_VERT+A6_VERT);
}
/**
 * (his own clothes cut where a worn garment covers them: uCov, uCov2 above; vObj his bind pose, vId the part; his
 * skinned meshes only (vSk): what hangs on a bone (his pack, rifle, helmet) is in that bone's frame, not cut; drawn as a
 * rigid skinned mesh (operator/rigidSkin.js: its weight on bone 1 negative, -1) it is not cut either)
 */
const COVER_FRAG = `uniform vec4 uCov,uCov2,uSkC,uSkC2;varying float vSk;
void coverCut(){if(vSk<.5)return;int cid=int(vId+.5);
 if(uCov.x>0.&&vObj.y<uCov.x)discard;
 if(uCov.z>0.&&vObj.y>uCov.y&&vObj.y<uCov.z&&abs(vObj.x)<.3&&cid!=1&&cid!=20)discard;
 if(uCov2.y>0.&&vObj.y>uCov2.x&&vObj.y<uCov2.y&&(cid==0||cid==17||cid==18))discard;
 // (his bare skin under his clothes by patterns, all round: uSkC; clothFigure.js skinCovered is the same in JS)
 if(cid==1&&uSkC2.w>.5&&vG.x<2.5){
  if(vG.x>1.5){if(vObj.y<uSkC2.z||(vObj.y>uSkC.x&&vObj.y<uSkC.y))discard;}
  else if(vG.x>.5){if(vG.y>uSkC.z&&vG.y<uSkC.w)discard;}
  else if(vObj.y>uSkC2.x&&vObj.y<uSkC2.y)discard;}
}`;
/**
 * (WP-FIGCOMPILE) three's PCF shadow taps read at the map's one level (textureLod: its only level, the same comparison) in
 * his program: no gradient operation inside the shadow's frustum test, which D3D (ANGLE) flattened in each shadowed light.
 * The chunk as it is when he compiles (the near cascades' install changes it); left as it is when three's taps differ.
 */
const SHADOW_TAP = /texture\( shadowMap, (vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \)) \)/g;
export const lodShadowTaps = (chunk) => chunk.replace(SHADOW_TAP, 'textureLod( shadowMap, $1, 0.0 )');
/**
 * (WP-OPCOMPILE3) His shadows' lookups each written once (D3D's compiler writes out every call and unrolls every loop of a
 * constant count; the pasture's three shadowed spot lights, the sun's far map and cascades were ~25 k characters of each of
 * his programs): three's PCF taps (lodShadowTaps' five reads) a loop bounded by a uniform the compiler cannot count
 * (uLightLoop0, 0: lights_pars_begin's, declared before; the same reads, the same sum: 0 + the first is the first), the
 * near cascades' lookup with each read once (render/shadowCascades.js cascadeOnce), the close map's taps (figShadow) a loop
 * of the same kind. rules shaderCompile.json figure.shadowLoops false: lodShadowTaps alone (as before WP-OPCOMPILE3).
 */
const TAPS5 = /shadow = \(\s*textureLod\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \) \* radius, shadowCoord\.z \), 0\.0 \)(?:\s*\+\s*textureLod\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( [1-4], 5, phi \) \* radius, shadowCoord\.z \), 0\.0 \)){4}\s*\) \* 0\.2;/;
const TAPS_LOOP = 'shadow = 0.0; for ( int opT = 0; opT < 5 + uLightLoop0; opT ++ ) shadow += textureLod( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( opT, 5, phi ) * radius, shadowCoord.z ), 0.0 ); shadow *= 0.2;';
const FIG_TAPS = /for \( int j = 0; j < (\d+); j \+\+ \) c \+= textureLod\( uFigSh,/;
export function figureShadows(chunk) {
  const lod = lodShadowTaps(chunk);
  if (COMPILE.figure.shadowLoops === false) return lod;
  return cascadeOnce(lod.replace(TAPS5, TAPS_LOOP).replace(FIG_TAPS, 'for ( int j = 0; j < $1 + uLightLoop0; j ++ ) c += textureLod( uFigSh,'));
}
/**
 * (WP-SHADERCOST) The kit's vertices (makeOperatorKitMaterial): the id, the uv, the occlusion and the bind point, nothing of his
 * body's (the garments' thickness, the face's rig, the jiggle and the press, the skin's curvature: all keyed on the body's own
 * attributes, aG, aJig, aCurv, which the kit's meshes have not); the varyings his fragment declares, the body's ones 0.
 */
function operatorKitVertex(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aId;attribute vec2 aUV;attribute float aAO;flat varying float vId;varying vec2 vUV;varying vec3 vObj;varying float vAO;varying float vSk;varying vec2 vG;varying vec4 vCurv;varying vec3 vNr;varying vec3 vPig;varying vec4 vNk;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvId=aId;vUV=aUV;vObj=position;vAO=aAO;vSk=0.;vG=vec2(0.);vCurv=vec4(${A6_CURV0},0.,0.,0.);vNr=normal;vPig=vec3(0.);vNk=vec4(0.);`);
}
/** s with the text from a (found once in s from `from` to `to`) up to b (the first after it) put as rep: a missing anchor throws (what it cuts has changed). */
function cutSpan(s, a, b, rep, from = 0, to = s.length) {
  const i = s.indexOf(a, from);
  if (i < 0 || i >= to || (s.indexOf(a, i + 1) >= 0 && s.indexOf(a, i + 1) < to)) throw new Error(`shader.js kit: the anchor ${i < 0 || i >= to ? 'not found' : 'found twice'}: ${a.slice(0, 60)}`);
  const j = s.indexOf(b, i + a.length);
  if (j < 0 || j > to) throw new Error(`shader.js kit: the end not found: ${b.slice(0, 60)}`);
  return s.slice(0, i) + rep + s.slice(j);
}
/** s with each [a, b] (found once) put as b; a missing one throws. */
const swapOnce = (s, list) => splice(s, list, 'kit fragment');
/**
 * (WP-SHADERCOST) His fragment cut to the kit's (KIT_IDS): in surf() only the kit's ids' branches (no camouflage, skin, beard,
 * gloves, ear cups, shemagh, boots or hair; the lens without the sunglasses' eye behind it), none of the garments, the face, the
 * eyes, the skin's detail (SKIN_GARMENT_FRAG); in main() no cover cut (a kit's vSk is 0: it returned at once), no tattoos (skin
 * only); three's own light in place of the skin's (sSSS is 0 off the skin: the same numbers), the occlusion without the skin's
 * warmth, no SSS mask, no red's normal. The functions it no longer calls stay declared (the compiler drops what main() does
 * not reach). His weather (wxSurf), the mud, the hit flash, the lens's reflection and the clay view as his.
 */
function kitFragment(s) {
  const a = s.indexOf('void surf(){'), b = s.indexOf(SKIN_GARMENT_FRAG, a);
  if (a < 0 || b < 0) throw new Error('shader.js kit: surf() or its garment part not found');
  let surf = s.slice(a, b);
  surf = cutSpan(surf, ' if(id==0||id==17||id==18){sc=camo(p);', ' else if(id==3){', '');
  surf = swapOnce(surf, [[' else if(id==3){', ' if(id==3){']]);
  surf = cutSpan(surf, ' else if(id==4){', ' else if(id==5){', '');
  surf = cutSpan(surf, "\n   // (a pair of sunglasses' lens", '\n else if(id==8){', '}');
  surf = cutSpan(surf, ' else if(id==8){', ' else if(id==10||id==13){', '');
  surf = cutSpan(surf, ' else if(id==11){', ' else if(id==12){', '');
  surf = cutSpan(surf, ' else if(id==19){', ' else if(id==15){', '');
  s = s.slice(0, a) + surf + s.slice(b + SKIN_GARMENT_FRAG.length);
  s = cutSpan(s, 'coverCut();a6N=normalize(vNormal);surf();', 'if(uSkM.y>.5)wxSurf(', 'surf();');
  return swapOnce(s, [
    [SKIN_LIGHT, '#include <lights_physical_pars_fragment>'],
    ['reflectedLight.indirectDiffuse*=sSSS>0.?mix(vec3(aoD),pow(vec3(aoD),vec3(.55,1.,1.2)),sSSS):vec3(aoD);reflectedLight.indirectSpecular*=aoD*sSpO*sOil;', 'reflectedLight.indirectDiffuse*=aoD;reflectedLight.indirectSpecular*=aoD;'],
    ['#include <opaque_fragment>\n' + A6_MASK, '#include <opaque_fragment>'],
    ['sN0=bumpN(-vViewPosition,normal,shM*' + RED_H + ');', ''],
    // (his weather on the kit: never skin (the wet skin's beads and rivulets, the sweat's sheen), never his face's rime: as
    // constants, so the compiler leaves their code out)
    ['bool skin=id==1||id==16||id==20;', 'const bool skin=false;'],
    ['float rime=0.;if(uWxE[1].z>0.&&vG.x>2.5', 'float rime=0.;if(false&&uWxE[1].z>0.&&vG.x>2.5'],
  ]);
}
/**
 * (WP-OPCOMPILE) surf()'s parts by id (camouflage, kit, beard, hair...), each id's noises one call apiece (nF, nG, nH, nV, nA:
 * WP-OPCOMPILE, the noise inlined once for all the ids, not in each id's branch). Not on the far program (OP_FAR,
 * makeOperatorFarHeadMaterial): the far head's ids are 1 (his skin, its own branch empty), 19 (the painted cap of hair), 21 and
 * 23 (ictFar.js: the sockets, the eyeballs; drawn after, in the garment's part): of the chain only the hair's branch and its
 * sheen (HAIR19: the same text).
 */
const SURF_IDS = `float wv=vA(p,1400.);float rf=clamp(1.-gFw*220.*1.5,0.,1.);
 // (WP-OPCOMPILE: the ids' noises, one call each by its id's frequency (nF, nG, nH fbm, nV vn, nA vA): each call is inlined, a
 // branch's own was one more copy of the noise in the program: the same numbers)
 float fF=id==3?35.:id==4?70.:id==6?120.:id==10||id==13?60.:id==11?50.:id==15?40.:id==18?22.:0.,fG=id==3?80.:id==11?22.:0.,
  fV=id==2?90.:id==5||id==9?200.:id==8?150.:0.,fA=id==2||id==9?500.:id==0||id==17||id==18?420.:id==4?1300.:id==5?2000.:id==6?1800.:id==8||id==10||id==13?1500.:id==11?900.:0.;
 // (WP-OPCOMPILE4: in two batches (vn4, fbm4): nF, nG, nH; nV, the painted cap's and the outfit's cloth's own)
 vec4 nB3=fbm4(p*fF,p*fG,p*350.,p,bvec4(fF>0.,fG>0.,id==3,false)),nB4=vn4(p*fV,p*160.,p*60.,p,bvec4(fV>0.,id==19,uCloth.a>0.&&(id==0||id==17||id==18),false));
 float nF=nB3.x,nG=nB3.y,nH=nB3.z,nV=nB4.x;
 vec3 hw=id==2?p+.004*vec3(nV,0.,vn(p*90.+3.)):p;float nA=fA>0.?vA(hw,fA):0.;
 if(id==0||id==17||id==18){sc=camo(p);sr=.92;sh=.00025*wv+.0004*nA;
   sh+=.00018*rf*max(step(.92,fract(p.x*220.+p.z*220.)),step(.92,fract(p.y*220.)));
   if(id==18){float sd=abs(p.z-.006);float outer=step(.14,abs(p.x));
     sh-=.0008*outer*(1.-smoothstep(.0008,.0024,sd));
     sc*=1.-.3*outer*(1.-smoothstep(.0,.0012,abs(sd-.0042)))*step(.45,fract(p.y*260.));
     float dust=smoothstep(.55,.05,p.y)*(.45+.55*nF);sc=mix(sc,lin(vec3(.74,.66,.54)),dust*.5);sr=mix(sr,1.,dust);}
   if(id==17){float row=fract(p.y*38.);float band=smoothstep(.0,.06,row)*(1.-smoothstep(.56,.62,row));
     float tack=smoothstep(.0,.05,abs(fract(p.x*26.)-.5)-.44);sh+=.0016*band-.0006*tack*band;sc*=mix(.78,1.,band);}}
 else if(id==1){}
 else if(id==2){float s=.6*vQ(vec3(hw.x*1100.,hw.y*300.,hw.z*1100.),1100.)+.4*nA;sc=mix(lin(vec3(.62,.38,.2)),lin(vec3(.34,.19,.09)),s);sc*=.85+.3*nV;sr=.85;sh=.0007*s;
   if(uHair.a>0.)sc=mix(mix(uHair.rgb*1.3,uHair.rgb*.55,s),lin(vec3(.62,.6,.57)),smoothstep(.65,1.,uBuild.z)*.8)*(.85+.3*nV);}
 else if(id==3){sc=lin(vec3(.64,.56,.43))*(.92+.1*nF);sc=mix(sc,lin(vec3(.74,.67,.54)),smoothstep(.68,.72,nG));sr=.72;sh=.00025*nH;}
 else if(id==4){sc=lin(vec3(.68,.53,.38))*(.88+.17*nF);sr=.95;sh=.00035*nA;}
 else if(id==5){sc=lin(vec3(.11,.11,.11))*(.9+.2*nV);sr=.62;sh=.00012*nA;}
 else if(id==6){sc=lin(vec3(.15,.155,.16));sm=.6;sr=.36;sc=mix(sc,lin(vec3(.35,.35,.36)),smoothstep(.72,.8,nF));sh=.00006*nA;}
 else if(id==7){sc=lin(vec3(.05,.042,.03));sr=.05;sm=0.;
   // (a pair of sunglasses' lens, sculpt.js: his eye behind the tint, faintly; its reflection at the emissive stage)
   if(vG.x>2.5&&vG.x<3.5){vec3 h=headL(p);float ex=(abs(h.x)-.031)/.0128,ey=(h.y-.017)/.006;float al=max(0.,1.-ex*ex);float o=1.-smoothstep(-.1,0.,ey*ey-al*sqrt(al));
    float ir=length(vec2((abs(h.x)-.031)/.0058,(h.y-.017)/.0058));vec3 ec=mix(lin(vec3(.8,.76,.72)),lin(vec3(.3,.22,.14)),1.-smoothstep(.9,1.,ir));ec=mix(ec,vec3(.003),1.-smoothstep(.36,.44,ir));
    sc+=ec*.06*o;}}
 else if(id==8){sc=lin(vec3(.42,.3,.19))*(.92+.1*nV);sr=.48;sh=.00015*nA;}
 else if(id==9){vec2 g=vUV*78.;float lx=1.-smoothstep(.08,.14,fract(g.x)),ly=1.-smoothstep(.08,.14,fract(g.y));
   float dots=step(.72,fract(g.x*3.))*step(.72,fract(g.y*3.));
   sc=mix(lin(vec3(.72,.64,.49)),lin(vec3(.24,.2,.15)),.8*clamp(lx+ly+dots*.5,0.,1.));sc*=.9+.15*nV;sr=1.;sh=.00045*wv+.0005*nA;}
 else if(id==10||id==13){sc=lin(vec3(.58,.48,.36))*(.92+.1*nF);sr=.68;sh=.0001*nA;}
 else if(id==11){sc=lin(vec3(.52,.42,.3))*(.88+.15*nF);sr=.85;sh=.0003*nA;
   float lx=abs(abs(p.x)-.125);
   if(p.z>.03&&p.y>.07&&p.y<.2){float L=step(.62,fract(p.y*75.+lx*40.))*(1.-smoothstep(.016,.022,lx));sc=mix(sc,lin(vec3(.22,.19,.15)),L*.85);sh+=.0009*L;}
   ${SOLE_GLSL}
   float dust=.6*(.4+.6*nG);sc=mix(sc,lin(vec3(.74,.66,.54)),dust*.45);sr=1.;}
 else if(id==12){sc=lin(vec3(.45,.38,.28));sr=.95;sh=.0004*abs(sin(p.y*2400.+p.x*2400.))*aF(1080.);}
 else if(id==14){vec2 u=clamp(vUV,0.,1.);float st=step(.5,fract(u.y*6.5));sc=mix(lin(vec3(.23,.23,.21)),lin(vec3(.74,.72,.66)),st);
   if(u.x<.42&&u.y>.46){sc=lin(vec3(.2,.2,.19));vec2 q=fract(vec2(u.x*12.,u.y*10.));if(length(q-.5)<.22)sc=lin(vec3(.74,.72,.66));}sr=.9;}
 else if(id==19){vec3 hw=p+.003*vec3(vn(p*120.),0.,vn(p*120.+3.));float s=vQ(vec3(hw.x*1500.,hw.y*900.,hw.z*1500.),1500.);sc=mix(lin(vec3(.5,.31,.17)),lin(vec3(.28,.16,.08)),s);sc*=.85+.25*nB4.y;sr=.8;sh=.0004*s;}
 else if(id==15){sc=lin(vec3(.48,.4,.3))*(.9+.12*nF);sr=.95;sh=.0004*wv;
   float row=fract(p.y*38.);sh+=.0012*smoothstep(.0,.06,row)*(1.-smoothstep(.56,.62,row));}
 if(id==0||id==17||id==18||id==9||id==12||id==15||id==4||id==19)sSheen=sc*.55+.03;
 if(uCloth.a>0.&&(id==0||id==17||id==18)){sc=mix(sc,lin(uCloth.rgb)*(.85+.3*nB4.z),uCloth.a);}`;
/**
 * (WP-OPCOMPILE4) What a rung's fades leave constant, folded out of its text: a noise whose every use the fade (render/
 * shaderPatch.js fadeFar: an octave at or over its rung's fadeFreq written as its mean, aF 0, vA and vQ .5) has made a
 * constant, or weighted by 0, written as that constant, so the compiler is not handed its value-noise calls at all
 * (each one inlined: its eight corners' hash). The same pixels: mix(.5, v, 0.) is .5, x + 0. * v is x. Each fold names the
 * octaves it rests on (freqs, cycles a metre, in the text it replaces): applied only on a rung whose fadeFreq is at or
 * under all of them. heads: an if cut whole (shaderPatch.js cutIfs), swaps: a text put as another; one not found throws
 * (its anchor moved).
 *   eyeIris  the iris's fibres and crypts (garment.js eyeSurf: dd = aF(2200.), d2 = aF(5000.) faded; as the far head has them)
 *   wetSkin  the wet skin's rivulets and beads (render/bodySkin.js wetSkin: aF(240.0), aF(330.0) faded: it changes nothing)
 *   surfNA   surf()'s per-part octave nA (vA(hw, fA), its fA by the part: 420 to 2000) and the hair's warp hw only it read
 *   hair19   the painted cap's warp hw (only its vQ of 1500 read it)
 *   clothNA  the cloth's two octaves (garment.js cloth: vA(p, fA), fA 400 to 1600; nB 620 or 800)
 * And (mean: true, where the rung's rules say rawMeans) a raw value noise of the position at a fixed frequency at or over
 * the fade's, which no aF band-limits (so it was drawn as a stipple there, a pixel's sample of it): written as its mean, as
 * fadeFar writes vA's. Not the same pixels: the stipple's mean, as the fade gives any other octave there (an intentional
 * change of the near and far rungs, docs/engine/known-limitations.md):
 *   rawNail      the nails' tint (handShader.js: vn(p*2400.))
 *   rawRime      the rime's break-up on the beard and brows (skinShader.js wxSurf: vn(p*260.))
 *   rawMouth     the mouth's inside, the tongue's grain (garment.js: vn(p*900.))
 *   rawCaruncle  the eye's inner corner (eyeShade.js eyCorner: vn(q*2600.))
 */
// (the per-part octaves' frequencies: each value after a '?' in surf()'s fA)
const SURF_FA = [...(/fA=([^;]*);/.exec(SURF_IDS)?.[1] ?? '').matchAll(/\?(\d+\.?\d*)/g)].map((m) => +m[1]);
export const FADE_FOLDS = [
  { name: 'eyeIris', freqs: [2200, 5000], swap: ['float fib=mix(.5,vn(vec3(an*15.,er*4.,1.)),dd)*.6+mix(.5,vn(vec3(an*44.,er*9.,4.)),d2)*.4;float crypt=dd*smoothstep(.62,.8,vn(vec3(an*9.,t*7.,8.)))*(1.-smoothstep(.55,.8,t))*smS(.25,.4,t);', 'const float fib=.5,crypt=0.;'] },
  { name: 'wetSkin', freqs: [240, 330], head: 'skin&&W.x+W.w>0.' },
  { name: 'surfNA', freqs: SURF_FA, swap: ['vec3 hw=id==2?p+.004*vec3(nV,0.,vn(p*90.+3.)):p;float nA=fA>0.?vA(hw,fA):0.;', 'vec3 hw=p;float nA=fA>0.?.5:0.;'] },
  { name: 'hair19', freqs: [1500], swap: ['vec3 hw=p+.003*vec3(vn(p*120.),0.,vn(p*120.+3.));float s=.5;', 'vec3 hw=p;float s=.5;'] },
  { name: 'rawNail', freqs: [2400], mean: true, swap: ['vn(p*2400.)', '.5'] },
  { name: 'rawRime', freqs: [260], mean: true, swap: ['vn(p*260.)', '.5'] },
  { name: 'rawMouth', freqs: [900], mean: true, swap: ['vn(p*900.)', '.5'] },
  { name: 'rawCaruncle', freqs: [2600], mean: true, swap: ['vn(q*2600.)', '.5'] },
  { name: 'clothNA', freqs: [900, 520, 1600, 600, 400, 800, 620], swap: ['float fA=k==0||k==3?900.:k==1?520.:k==2?1600.:k==4?600.:400.,nA=vA(p,fA),nB=k==1||k==5?vA(p,k==1?800.:620.):0.,', 'float fA=k==0||k==3?900.:k==1?520.:k==2?1600.:k==4?600.:400.,nA=.5,nB=k==1||k==5?.5:0.,'] },
];
/** text (faded at fadeFreq) with the folds named (FADE_FOLDS) its fade allows (the means only with means on); → { text, applied: [names] }. */
export function foldFaded(text, names, fadeFreq, means = false) {
  const F = FADE_FOLDS.filter((f) => names.includes(f.name) && (!f.mean || means) && f.freqs.length && f.freqs.every((q) => q >= fadeFreq));
  const out = cutIfs(text, F.filter((f) => f.head).map((f) => f.head), F.filter((f) => f.swap).map((f) => f.swap)).text;
  return { text: out, applied: F.map((f) => f.name) };
}
/** (the near and far programs' folds) */
export const NEAR_FOLDS = ['eyeIris', 'wetSkin', 'surfNA', 'hair19', 'clothNA', 'rawNail', 'rawRime', 'rawMouth', 'rawCaruncle'], FAR_FOLDS = ['hair19', 'rawRime', 'rawMouth', 'rawCaruncle'];
// (the far head's: its own noise, not the batch's lane, WP-OPCOMPILE4)
const HAIR19 = SURF_IDS.slice(SURF_IDS.indexOf(' else if(id==19){') + 16, SURF_IDS.indexOf('\n', SURF_IDS.indexOf(' else if(id==19){'))).replace('nB4.y', 'vn(p*160.)');
/**
 * (WP-OPCOMPILE3) His own GLSL's loops of a number count kept loops on D3D (render/shaderPatch.js uniformBounds, by uOpZ): in
 * the text his patch adds (the declarations and functions after three's common chunk, the surface's call and its marks in
 * three's colour chunk), not three's chunks (their loops as three wrote them). The same turns: the same pixels.
 */
function ownLoops(frag) {
  let out = frag;
  for (const mark of ['uniform int uOpN;', 'coverCut();a6N=normalize(vNormal);surf();']) {
    const a = out.indexOf(mark), b = a < 0 ? -1 : out.indexOf('#include <', a);
    if (b < 0) throw new Error(`shader.js ownLoops: ${mark} not found`);
    out = out.slice(0, a) + uniformBounds(out.slice(a, b), 'uOpZ').text + out.slice(b);
  }
  return out;
}
function operatorShader(sh, U, kit = false, far = false, near = false) {
  if (far) (sh.uniforms.uFarT = U.uFarT), (sh.uniforms.uFarB = U.uFarB), (sh.uniforms.uFarW = U.uFarW);
  sh.uniforms.uCov = U.cov;
  sh.uniforms.uCov2 = U.cov2;
  sh.uniforms.uSkC = U.skc;
  sh.uniforms.uSkC2 = U.skc2;
  sh.uniforms.uOpN=opN;sh.uniforms.uOpZ=opZ;sh.uniforms.uClay=U.clay;sh.uniforms.uHit=U.hit;sh.uniforms.uCloth=U.cloth;sh.uniforms.uMud=U.mud;sh.uniforms.uSkin=U.skin;sh.uniforms.uTattoo=U.tattoo;sh.uniforms.uTatN=U.tatN;sh.uniforms.uTatP=U.tatP;sh.uniforms.uTatTex=U.tatTex;for(const k of GARMENT_UNIFORMS)sh.uniforms[k]=U[k];sh.uniforms.uFX=U.uFX;sh.uniforms[HEAD_SHAPE_UNIFORM]=U[HEAD_SHAPE_UNIFORM];sh.uniforms[TEAR_UNIFORM]=U[TEAR_UNIFORM];sh.uniforms[SWEAT_UNIFORM]=U[SWEAT_UNIFORM];sh.uniforms[MAKEUP_UNIFORM]=U[MAKEUP_UNIFORM];for(const k of Object.keys(TEETH_UNIFORMS))sh.uniforms[k]=U[k];for(const k of SKIN_UNIFORMS)sh.uniforms[k]=U[k];for(const k of A6_UNIFORM_NAMES)sh.uniforms[k]=U[k];sh.uniforms[JIG_UNIFORM]=U[JIG_UNIFORM];sh.uniforms[MUS_UNIFORM]=U[MUS_UNIFORM];sh.uniforms[PRESS_UNIFORM]=U[PRESS_UNIFORM];
  if (kit) operatorKitVertex(sh);
  else operatorVertex(sh);
  sh.fragmentShader=sh.fragmentShader
   .replace('#include <common>',`#include <common>
uniform int uOpN;uniform int uOpZ;uniform float uClay;uniform float uHit;uniform vec4 uCloth;uniform vec4 uMud;uniform vec4 uSkin;uniform float uTattoo;uniform int uTatN;uniform mat4 uTatP[4];uniform sampler2D uTatTex;flat varying float vId;varying vec2 vUV;varying vec3 vObj;varying float vAO;
${GARMENT_FRAG_DECL}${SKIN_FRAG_DECL}${A6_FRAG_DECL}${far ? FAR_FACE_DECL : ''}
${COVER_FRAG}
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
// (its eight corners a loop of a bound the compiler cannot see (uOpN*2: 8): one hash compiled in each of the
// noise's ~60 inlined calls, not eight; on D3D the figures' program compiled ~15 % faster; WP-FIGCOMPILE: each corner's
// hash summed by its trilinear weight (the nested mixes' own), not kept in an array read after: no indexed local array,
// which D3D keeps in slow indexable registers, in each of the ~120 copies)
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 float s=0.;for(int k=0;k<uOpN*2;k++){vec3 o=vec3(float(k&1),float((k>>1)&1),float(k>>2)),w=mix(1.-f,f,o);s+=w.x*w.y*w.z*h31(i+o);}
 return s;}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<uOpN;i++){s+=a*vn(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s/.9375;}
// (WP-OPCOMPILE4: up to four noises in one loop, each lane where on (else 0): one copy of vn's body for the four, not four
// (every call is inlined); each lane's value the very one vn and fbm give, 0 + 1 × v)
vec4 vn4(vec3 a,vec3 b,vec3 c,vec3 d,bvec4 on){vec4 r=vec4(0.);for(int k=0;k<4+uOpZ;k++){vec4 e=vec4(equal(ivec4(k),ivec4(0,1,2,3)));if(dot(e,vec4(on))<.5)continue;r+=e*vn(k==0?a:k==1?b:k==2?c:d);}return r;}
vec4 fbm4(vec3 a,vec3 b,vec3 c,vec3 d,bvec4 on){float m=.5;vec4 s=vec4(0.);vec3 o=vec3(1.7,9.2,3.1);for(int i=0;i<uOpN;i++){s+=m*vn4(a,b,c,d,on);a=a*2.03+o;b=b*2.03+o;c=c*2.03+o;d=d*2.03+o;m*=.5;}return s/.9375;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
#ifndef OP_FAR
vec3 camo(vec3 p){
 vec3 w=p;for(int i=0;i<uOpN-1;i++)w[i]+=.03*fbm(p*14.+4.*float(i));
 vec3 c=lin(vec3(.62,.54,.40));
 // (its five patches, one loop: colour, threshold, edge, scale, offset)
 const vec3 PC[5]=vec3[5](vec3(.72,.66,.52),vec3(.45,.45,.29),vec3(.52,.38,.25),vec3(.34,.39,.24),vec3(.27,.21,.15));
 const vec2 PT[5]=vec2[5](vec2(.60,.625),vec2(.52,.545),vec2(.56,.585),vec2(.64,.665),vec2(.64,.66));
 const vec4 PS[5]=vec4[5](vec4(10.,7.,2.,5.),vec4(7.,0.,0.,0.),vec4(8.5,11.,11.,11.),vec4(7.,0.,0.,0.),vec4(24.,3.,3.,3.));
 for(int i=0;i<uOpN+1;i++){c=mix(c,lin(PC[i]),smoothstep(PT[i].x,PT[i].y,fbm(w*PS[i].x+PS[i].yzw)));}
 return c;}
#endif
vec3 bumpN(vec3 sp,vec3 n,float h){vec3 dx=dFdx(sp),dy=dFdy(sp);vec3 r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}
vec3 sc,sSheen,sEm;float sr,sm,sh,shM;
// (AAA-2: how much of the light goes under the skin (skinSurf), the normal before the relief: SKIN_LIGHT)
float sSSS,sOil;vec3 sN0;
float gFw;
// (WP-FIGCOMPILE: the derivatives the branches need, taken once in surf() before them: vObj's, the view position's, vUV's;
// a gradient operation inside a branch made D3D flatten it, inside a loop behind an if fail the program's first compile)
vec3 gOx,gOy,gPx,gPy;vec2 gUx,gUy;
// (a noise's octave band-limited to the pixel (gFw): faded to its mean where its cells are under ~3 pixels,
// so a far or a fine pattern is not drawn as a stipple (aliasing: a bump's per-quad derivative of it most of all))
float aF(float f){return 1.-smoothstep(.15,.45,gFw*f);}
float vQ(vec3 q,float f){float a=aF(f);if(a<=0.)return .5;return mix(.5,vn(q),a);}
float vA(vec3 p,float f){return vQ(p*f,f);}
${A6_FRAG_FN}${A6.fn}${SKIN_FRAG_FN}
void surf(){
 int id=int(vId+.5);vec3 p=vObj;sc=vec3(.5);sr=.8;sm=0.;sh=0.;shM=0.;sSheen=vec3(0.);sEm=vec3(0.);sSSS=0.;sOil=1.;
 gOx=dFdx(p);gOy=dFdy(p);gFw=length(abs(gOx)+abs(gOy));gPx=dFdx(-vViewPosition);gPy=dFdy(-vViewPosition);gUx=dFdx(vUV);gUy=dFdy(vUV);
#ifndef OP_FAR
 ${SURF_IDS}
#else
 if(id==19){${HAIR19}sSheen=sc*.55+.03;}
#endif

${SKIN_GARMENT_FRAG}
${far ? FAR_FACE_FRAG : ''} if(uClay>.5){sc=lin(vec3(.74,.68,.62));sr=.65;sm=0.;sSheen=vec3(0.);sEm=vec3(0.);sSSS=0.;}
 if(uClay>1.5){float k=float(id);sc=.5+.5*cos(6.28*(k*.13+vec3(0.,.33,.67)));sh=0.;sm=0.;sr=1.;}
}`)
   .replace('#include <color_fragment>','#include <color_fragment>\ncoverCut();a6N=normalize(vNormal);surf();if(int(vId+.5)==1){'+notFar('if(uTattoo>0.&&abs(vObj.x)>.16&&vObj.y>.82&&vObj.y<1.22){float tt=smoothstep(.55,.59,fbm(vObj*26.))+smoothstep(.93,.97,abs(sin(vObj.y*70.+fbm(vObj*8.)*5.)))*.7;sc=mix(sc,lin(vec3(.08,.11,.18)),clamp(tt,0.,1.)*.85);}')+' '+TATTOO_ART+'}if(uSkM.y>.5)wxSurf(vObj,int(vId+.5),transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix).y);if(uMud.x+uMud.y+uMud.z>0.){float mn=fbm(vObj*18.)*.6+fbm(vObj*55.)*.4;float mf=uMud.x*smoothstep(.2,.06,vObj.y)+uMud.y*smoothstep(.7,.15,vObj.y)*.9+uMud.z*.7;mf=smoothstep(.35,.75,mf*(.55+.9*mn));vec3 mc=mix(lin(vec3(.5,.42,.31)),lin(vec3(.2,.15,.1)),uMud.w);sc=mix(sc,mc*(.85+.3*mn),mf);sr=mix(sr,mix(.95,.35,uMud.w),mf);}float aoD=vAO*vAO*(3.-2.*vAO);diffuseColor.rgb=sc*mix(1.,aoD,.45);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.04,.02),uHit*.5);')
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=sr;')
   .replace('#include <metalnessmap_fragment>','float metalnessFactor=sm;')
   .replace('#include <lights_physical_fragment>','#define MAT_SKIN (sSSS>0.)\n#include <lights_physical_fragment>\n#ifdef USE_SHEEN\nmaterial.sheenColor=sSheen;\n#endif')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sEm*aoD+vec3(.5,.02,.01)*uHit*.35;'+LENS)
   .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=sSSS>0.?mix(vec3(aoD),pow(vec3(aoD),vec3(.55,1.,1.2)),sSSS):vec3(aoD);reflectedLight.indirectSpecular*=aoD*sSpO*sOil;')
   .replace('#include <lights_physical_pars_fragment>',SKIN_LIGHT)
   // (WP-OPCOMPILE3: every light's RE_Direct once, in one loop: render/lightLoops.js oneLightLoop; WP-OPCOMPILE2's oneDirectCall the directional lights' alone)
   .replace('#include <lights_fragment_begin>',()=>oneLightLoop(THREE.ShaderChunk.lights_fragment_begin,sh.numDirLights|0,sh.numSunLights|0))
   .replace('#include <opaque_fragment>','#include <opaque_fragment>\n'+A6_MASK)
   .replace('#include <shadowmap_pars_fragment>',()=>figureShadows(THREE.ShaderChunk.shadowmap_pars_fragment))
   // (WP-OPCOMPILE3: the probes' eight corners a loop kept, render/probeGI.js probeGISample: render/shaderPatch.js uniformBounds)
   .replace('#include <lights_pars_begin>',()=>THREE.ShaderChunk.lights_pars_begin.replace('#include <lightprobes_pars_fragment>',()=>COMPILE.figure.shadowLoops===false?THREE.ShaderChunk.lightprobes_pars_fragment:uniformBounds(THREE.ShaderChunk.lightprobes_pars_fragment,'uLightLoop0').text))
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nsN0=bumpN(-vViewPosition,normal,shM*'+RED_H+');normal=bumpN(-vViewPosition,normal,sh*1.4);');
  sh.fragmentShader = ownLoops(sh.fragmentShader);
  if (kit) sh.fragmentShader = kitFragment(sh.fragmentShader);
  // (WP-OPCOMPILE: the far program's noise octaves its distance fades written as their mean: render/shaderPatch.js fadeFar)
  if (far) (sh.vertexShader = resolveFar(sh.vertexShader)), (sh.fragmentShader = foldFaded(fadeFar(resolveFar(sh.fragmentShader), COMPILE.far.fadeFreq).text, FAR_FOLDS, COMPILE.far.fadeFreq, COMPILE.far.rawMeans).text);
  // (WP-OPCOMPILE2: the near program's: what only the close rung draws cut, its octaves under a pixel there as their mean;
  // WP-OPCOMPILE4: the noises those fades left constant folded out, FADE_FOLDS)
  if (near) (sh.vertexShader = cutIfs(resolveNear(sh.vertexShader), NEAR_CUT.vertex).text), (sh.fragmentShader = foldFaded(fadeFar(cutIfs(resolveNear(sh.fragmentShader), NEAR_CUT.heads, NEAR_CUT.swaps).text, COMPILE.near.fadeFreq).text, NEAR_FOLDS, COMPILE.near.fadeFreq, COMPILE.near.rawMeans).text);
}
