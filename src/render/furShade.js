import * as THREE from 'three';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

/**
 * Hair and fur shading, shared (the sculpting tool's phase 3): the human hair's shells and cards
 * (operator/hairGroom.js), the dogs' and animals' merged fur (render/dogs.js, render/animals.js).
 *  - **An anisotropic highlight** (Kajiya-Kay, two lobes as Marschner has them: a white one shifted
 *    towards the tip, a second tinted by the hair's colour shifted towards the root), along the
 *    strand's tangent, for each directional light.
 *  - **Backlight scatter**: light coming through the strands from behind them towards the eye (a
 *    rim of the sun round a head of hair, a dog's coat against the light), stronger at the tips.
 *  - **The weather** (phase 5 drives the values; sim/groom.js wetGroom says what they do): wet
 *    darkens and glosses (the highlight sharper and three times as strong), snow sits white on the
 *    strands that face up (their outer shells). Clumping and flattening are each mesh's own (its
 *    vertex and strand code reads the same wet value).
 *  - **Wind and motion**: `FUR_WIND` (the wind at the figures, m/s, world; set by the view or a
 *    test: `setFurWind`), each figure's own flow (the wind less its velocity, sprung: `FurSpring`)
 *    bends its shells and cards by the square of how far out along the strand.
 *
 * The chunks go into a MeshStandardMaterial's onBeforeCompile: FUR_VERT_DECL and FUR_VERT_TAN
 * (after skinning: the tangent and the up of the strand), FUR_FRAG_DECL, FUR_FRAG_COLOUR (after the
 * colour: wet and snow) and FUR_FRAG_LIGHT (after lights_fragment_end). The shader must set
 * `float furOut` (0 at the root, 1 at the tip) before FUR_FRAG_COLOUR.
 */

/** The wind at the figures (world, m/s): x, y, z; w the gust (0..1). */
export const FUR_WIND = { value: new THREE.Vector4(0, 0, 0, 0) };
export function setFurWind(x = 0, z = 0, gust = 0, y = 0) {
  FUR_WIND.value.set(x, y, z, gust);
}

/** The vertex chunk's declarations: the strand's tangent and its up (world) to the fragment. */
export const FUR_VERT_DECL = 'varying vec3 vFurTan;\nvarying float vFurUp;';
/**
 * After the normal is skinned (defaultnormal_vertex): the strand's tangent in view space from a
 * vec3 expression in the object's (pre-skin) space, and how much it faces up in the world.
 */
export const furVertTan = (expr) => `{
  vec3 furT = ${expr};
#ifdef USE_SKINNING
  furT = (skinMatrix * vec4(furT, 0.0)).xyz;
#endif
  vFurTan = normalize(normalMatrix * furT + 1e-5);
  vFurUp = transformDirectionByInverseViewMatrix(transformedNormal, viewMatrix).y;
}`;
export const FUR_FRAG_DECL = 'uniform vec2 uFurWx;\nuniform float uFurRime;\nuniform vec4 uFurKK;\nvarying vec3 vFurTan;\nvarying float vFurUp;\nfloat furGloss = 1.0;\nfloat furWetL = 0.0;\nfloat furSnowL = 0.0;';
/**
 * The wet highlight's gloss (WP-FUR, AAA-10: "the wet highlight can glare on a beard"): 1 + gain × wet, capped at max
 * (src/files/rules/fur.json wet). Dry (wet 0) it is 1 as before; the shader's the same (FUR_FRAG_COLOUR).
 */
export const WET_GLOSS = FUR_RULES.wet;
export const wetGloss = (wet = 0) => Math.min(1 + WET_GLOSS.gain * Math.max(0, Math.min(1, wet)), WET_GLOSS.max);
/** After the colour is set (diffuseColor.rgb): wet darker, snow on the strands facing up, rime (a hard frost) on the tips whichever way they face. */
export const FUR_FRAG_COLOUR = `{
  // (furWetL, furSnowL: this strand's own wet and snow, a trace map's close up: operator/hairGroom.js, a coat's render/furGroom.js; else the one value)
  float wet = max(clamp(uFurWx.x, 0.0, 1.0), furWetL), snow = max(clamp(uFurWx.y, 0.0, 1.0), furSnowL);
  diffuseColor.rgb *= 1.0 - 0.45 * wet;
  furGloss = min(1.0 + ${WET_GLOSS.gain.toFixed(3)} * wet, ${WET_GLOSS.max.toFixed(3)}); // (capped: no glare on a wet beard, rules fur.json wet)
  float sn = snow * smoothstep(0.15, 0.6, vFurUp) * smoothstep(0.2, 0.9, furOut + 0.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), sn);
  furGloss *= 1.0 - 0.8 * sn;
  float rm = clamp(uFurRime, 0.0, 1.0) * smoothstep(0.35, 1.0, furOut);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.93), rm * 0.85);
  furGloss *= 1.0 - 0.6 * rm;
}`;
/**
 * After lights_fragment_end: the two highlights and the scatter, per directional light. uFurKK:
 * x the first lobe's sharpness, y its strength, z the second's strength (tinted), w the scatter's.
 */
export const FUR_FRAG_LIGHT = `
#if NUM_DIR_LIGHTS > 0
{
  vec3 furV = normalize(vViewPosition);
  vec3 furTn = normalize(vFurTan);
  float wetK = max(clamp(uFurWx.x, 0.0, 1.0), furWetL);
  for (int fi = 0; fi < NUM_DIR_LIGHTS; fi++) {
    vec3 furL = directionalLights[fi].direction;
    vec3 furH = normalize(furL + furV);
    float nl = clamp(dot(normal, furL) * 0.5 + 0.5, 0.0, 1.0);
    // (the first lobe shifted towards the tip, the second towards the root and tinted)
    float t1 = dot(normalize(furTn + normal * 0.08), furH), t2 = dot(normalize(furTn - normal * 0.12), furH);
    float s1 = pow(sqrt(max(0.0, 1.0 - t1 * t1)), uFurKK.x * (1.0 + wetK));
    float s2 = pow(sqrt(max(0.0, 1.0 - t2 * t2)), uFurKK.x * 0.35);
    vec3 spec = directionalLights[fi].color * nl * (s1 * uFurKK.y * furGloss + s2 * uFurKK.z * diffuseColor.rgb);
    reflectedLight.directSpecular += spec * (0.35 + 0.65 * furOut);
    // the backlight through the strands
    float bs = pow(clamp(dot(-furL, furV), 0.0, 1.0), 4.0) * uFurKK.w * (0.25 + 0.75 * furOut);
    reflectedLight.directDiffuse += directionalLights[fi].color * diffuseColor.rgb * bs;
  }
}
#endif`;
/**
 * FUR_FRAG_LIGHT with its lobes from another vec4 expression than the uniform uFurKK (WP-ONELOOK, FEAT-469: the hoofed
 * beasts' and the fox's hide, its lobes faded where its strands are finer than a pixel: render/beasts.js hideMaterial).
 */
export const furFragLight = (kk = 'uFurKK') => FUR_FRAG_LIGHT.replaceAll('uFurKK', kk);
/**
 * The cats' coat patterns (WP-ONELOOK, FEAT-469; render/animals.js furMaterial's shells, and since WP-ONELOOK the coat
 * cards and the fringe's fins over them, render/coatCards.js, so a tiger's stripes and a leopard's spots run on to the
 * outline): coatStripe(P, along, part, ny, pattern) the stripe colour's share at P (in the body's own units, the part's
 * frame), along the body's length there (the part's axis and offset), part (0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle,
 * 5 mane, 6 pale), ny the part's normal's y, pattern 1 a tabby's mackerel stripes, 2 a tiger's, 3 a leopard's rosettes;
 * coatBelly(part, ny) the belly's pale share there. Needs vn(vec3) and worley(vec3) defined before it (render/animals.js
 * and coatCards.js define them; their WebGPU ports: render/tslLook.js coatStripeTsl, coatBellyTsl).
 */
export const COAT_PATTERN_GLSL = `
float coatBelly(float part, float ny) {
  if (part < 0.5) return 1.0 - smoothstep(-0.6, -0.15, ny);
  if (part < 1.5) return 0.15;
  if (part > 3.5 && part < 4.5) return 0.85;
  return 0.0;
}
float coatStripe(vec3 P, float along, float part, float ny, float pattern) {
  float st = 0.0;
  if (pattern > 0.5 && pattern < 1.5) {
    // a tabby: mackerel stripes across the flanks, rings on the legs and the tail
    float u = along * 7.0 + 1.3 * vn(P * 3.0);
    st = smoothstep(0.3, 0.75, sin(u * 3.14159));
    if (part < 0.5) st *= smoothstep(-0.45, 0.0, ny) * 0.85 + 0.15 * smoothstep(0.6, 0.9, ny);
  } else if (pattern > 1.5 && pattern < 2.5) {
    // a tiger: narrow black stripes, forked and broken, none on the white
    float u = along * 9.0 + 1.7 * vn(P * 2.5) + 0.5 * vn(P * 9.0);
    st = smoothstep(0.7, 0.86, abs(sin(u * 3.14159))) * step(0.3, vn(P * vec3(5.0, 1.5, 5.0) + 7.0));
    if (part < 0.5) st *= smoothstep(-0.55, -0.15, ny);
  } else if (pattern > 2.5) {
    // a leopard: rosettes (a broken ring round a darker middle), plain spots on the legs and the head
    float d = worley(P * (part < 0.5 ? 9.0 : 14.0));
    st = part < 0.5 ? (smoothstep(0.34, 0.26, d) - smoothstep(0.2, 0.12, d) * 0.6) * step(0.25, vn(P * 30.0)) : smoothstep(0.3, 0.2, d);
  }
  if (part > 4.5) st = 0.0;
  return clamp(st, 0.0, 1.0);
}`;
/**
 * The coat's own shade (WP-FUR, AAA-10: "the hair and fur cast no shadow"; rules fur.json shadow), after
 * lights_fragment_end on a creature's coat: shell how far out (0 the skin .. 1 the tips), cover how much the strands
 * there are drawn (1 resolved, 0 finer than a pixel: the hide's colour is the coat's as a whole, nothing to darken);
 * contact (0..1: on, the skin under its strands darkened to shadow.contact at the root, a coat with no root darkening
 * of its own: the hoofed beasts'); the strands deep in the coat on its side away from the sun darker, down to
 * shadow.self (the light reaching the tips first).
 */
export const FUR_SHADOW = FUR_RULES.shadow;
export const furSelfShadow = (shell, cover = '1.0', contact = 0) => `
#if NUM_DIR_LIGHTS > 0
{
  float fsO = clamp(${shell}, 0.0, 1.0), fsC = clamp(${cover}, 0.0, 1.0);
  float fsL = dot(normal, directionalLights[0].direction);
  float fsK = mix(${FUR_SHADOW.self.toFixed(3)}, 1.0, clamp(fsO + 0.5 + 0.5 * fsL, 0.0, 1.0));
${contact ? `  fsK *= mix(${FUR_SHADOW.contact.toFixed(3)}, 1.0, fsO);\n` : ''}  reflectedLight.directDiffuse *= mix(1.0, fsK, fsC);
}
#endif`;
/** The same shade as a number (the tests): shell, cover, the sun's cosine on the normal, contact. */
export function furShade(shell = 0, cover = 1, cosL = 1, contact = false) {
  const c = (x) => Math.max(0, Math.min(1, x));
  const o = c(shell);
  let k = FUR_SHADOW.self + (1 - FUR_SHADOW.self) * c(o + 0.5 + 0.5 * cosL);
  if (contact) k *= FUR_SHADOW.contact + (1 - FUR_SHADOW.contact) * o;
  return 1 + (k - 1) * c(cover);
}

/** The uniforms of the chunk (a material's own, so each figure's weather is its own). */
export const furUniforms = (kk = [60, 0.18, 0.25, 0.6]) => ({ uFurWx: { value: new THREE.Vector2(0, 0) }, uFurRime: { value: 0 }, uFurKK: { value: new THREE.Vector4(...kk) } });

/**
 * A figure's flow through its hair: the wind less its velocity, sprung (a damped spring per
 * figure: the hair swings on when it stops and settles). update(pos (world), dt, toLocal(v) →
 * the figure's frame) → the flow (a Vector3 in the figure's frame, m/s scaled; capped).
 */
export class FurSpring {
  constructor(k = 30, c = 7) {
    this.k = k;
    this.c = c;
    this.o = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.last = null;
    this.vel = new THREE.Vector3();
    this.t = 0;
  }
  update(pos, dt, quatInv = null, wind = null) {
    if (!(dt > 0)) return this.o;
    this.t += dt;
    if (this.last) this.vel.copy(pos).sub(this.last).divideScalar(dt);
    else this.vel.set(0, 0, 0);
    // (a teleport: no flow from it)
    if (this.vel.lengthSq() > 400) this.vel.set(0, 0, 0);
    (this.last ??= new THREE.Vector3()).copy(pos);
    // (the wind at this figure when it has its own: render/bodyWeatherFx.js; else the view's)
    const W = wind ?? FUR_WIND.value;
    const gust = 1 + W.w * 0.6 * Math.sin(this.t * 2.3) * Math.sin(this.t * 0.7 + 1.3);
    const target = _t.set(W.x * gust - this.vel.x, W.y - this.vel.y * 0.5, W.z * gust - this.vel.z);
    if (quatInv) target.applyQuaternion(quatInv);
    // (m/s to a bend: a strong wind, 15 m/s, lays the hair over; a run, 6 m/s, streams it back)
    target.multiplyScalar(0.07);
    if (target.length() > 1.1) target.setLength(1.1);
    const h = Math.min(dt, 1 / 30);
    const steps = Math.ceil(dt / h);
    for (let i = 0; i < steps; i++) {
      _a.copy(target).sub(this.o).multiplyScalar(this.k).addScaledVector(this.v, -this.c);
      this.v.addScaledVector(_a, dt / steps);
      this.o.addScaledVector(this.v, dt / steps);
    }
    return this.o;
  }
}
const _t = new THREE.Vector3(), _a = new THREE.Vector3();

/**
 * The weather on the coats drawn shared (the apes' and monkeys', render/apes.js coatMaterial; the
 * hoofed beasts' and the fox's, render/beasts.js): one value for all of them (their materials are
 * shared by every creature of a kind), x wet, y snow, 0..1; phase 5 sets it (`setCreatureWeather`).
 * Wet darker and glossier, snow on what faces up. z: the season's coat (0 summer .. 1 the winter
 * coat: longer, duller; sim/animalLife.js w.coatSeason, set by the view each frame: `setCoatSeason`),
 * shared by every coat too (the dogs' and the animals' merged fur: render/furGroom.js).
 */
export const CREATURE_WX = { value: new THREE.Vector3(0, 0, 0) };
export function setCreatureWeather(wet = 0, snow = 0) {
  CREATURE_WX.value.x = wet;
  CREATURE_WX.value.y = snow;
}
/** The season's coat on every creature (0 summer .. 1 winter). */
export function setCoatSeason(k = 0) {
  CREATURE_WX.value.z = Math.max(0, Math.min(1, k || 0));
}
export const COAT_WX_DECL = 'uniform vec3 uCoatWx;';
/**
 * After emissivemap_fragment (the normal known, the lights not yet): shell, how far out (0..1); off (a GLSL
 * expression, 1: this one's own trace map draws its wet and snow instead, render/coatTraceFx.js).
 */
export const coatWeather = (shell, off = null) => `{
  float cwW = clamp(uCoatWx.x, 0.0, 1.0)${off ? ` * (1.0 - ${off})` : ''}, cwS = clamp(uCoatWx.y, 0.0, 1.0)${off ? ` * (1.0 - ${off})` : ''};
  // (the winter coat: duller, greyer, a little darker; the summer's brighter and redder)
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * 0.92, 0.35 * clamp(uCoatWx.z, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 - 0.45 * cwW;
  roughnessFactor = mix(roughnessFactor, 0.3, 0.7 * cwW);
  float cwUp = transformDirectionByInverseViewMatrix(normal, viewMatrix).y;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), cwS * smoothstep(0.2, 0.7, cwUp) * smoothstep(0.2, 0.9, ${shell} + 0.3));
}`;
