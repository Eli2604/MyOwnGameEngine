import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';
import { LIVE } from './quality.js';
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };
import { DOM, DOM_PASS_U } from './hairOpacity.js';
import { dqSkinMaterial } from '../operator/dqSkin.js';

/**
 * The hair's and the coats' shadow pools (FEAT-346, AAA A12; docs/engine/rendering/shadows.md; numbers:
 * src/files/rules/shadows.json cards). The hair cards (operator/hairGroom.js, FEAT-342) and the coats' cards
 * (render/coatCards.js, FEAT-334) cast no shadow before: the neck and shoulders under long hair, the body under a coat
 * stood in the full sun. Now each casts an opacity shadow: its own depth material, the card's shape as drawn (the hair
 * card widened across its lock and bent by the wind as its colour pass does; the coat card cut into its strands) and
 * dithered by its opacity (a still noise on the shadow map's texels: the PCF and the near cascade's PCSS average it into
 * a partial shadow, deeper where cards lie over each other), the hair's tips fading. On the tiers with the near
 * cascades (the tier's cards: high and ultra): there a texel is a few mm and the pool under the hair reads; below them
 * the sun's map is too coarse for it and the cards stay out of the shadow pass (castShadow, no compile).
 *
 *   cardShadow(mesh)             the mesh marked as a card (its castShadow by the tier now and on each switch)
 *   setCardShadows(on, scene?)   the tier's switch (render/view.js setQuality): every marked mesh under scene
 *   hairCardDepth(U)             the hair cards' depth material (U: their material's uniforms: uCardW, uFlow); its uDomMode
 *                                (render/hairOpacity.js, a uniform: no program of its own) also draws the hair's deep
 *                                opacity map: 1 the first depth, 2 the opacity summed into its slices
 *   coatCardDepth(strands)       the coats' cards' depth material (strands a card)
 */
export const CARDS = SHADOW_RULES.cards;
let ON = null; // (null: no view has set it: the tier's own, LIVE.cascades: the Rig's stage, the bench's rig shots)

/** Others switched with the cards (render/furShadow.js: the fur's shells cast as drawn): fn(mesh, on) for each mesh under the scene. */
const HOOKS = new Set();
export const onCardShadows = (fn) => HOOKS.add(fn);
/** The tier's switch: the cards cast their shadow (and every marked mesh under scene set now). */
export function setCardShadows(on, scene = null) {
  ON = !!on;
  scene?.traverse((o) => {
    if (o.userData?.cardShadow) o.castShadow = ON;
    for (const h of HOOKS) h(o, ON);
  });
  return ON;
}
export const cardShadowsOn = () => ON ?? !!LIVE.cascades?.cards;

/** A card mesh marked: its castShadow the tier's now, and on each switch. */
export function cardShadow(mesh) {
  if (!mesh) return mesh;
  mesh.userData.cardShadow = true;
  mesh.castShadow = cardShadowsOn();
  return mesh;
}

const DITHER = /* glsl */ `
float cardIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/**
 * The hair cards' depth: the lock's width and the wind's bend as the colour pass (hairCardMaterial.js), the opacity dithered.
 * By its uDomMode (render/hairOpacity.js) the deep opacity map's two passes: 1 the first depth (what has at least
 * dom.minOpacity), 2 the opacity (a flyaway's dom.flyOpacity) into the slices behind the first depth (RGB) and the first
 * depth (A), added up by the map's blending.
 */
export function hairCardDepth(U) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.name = 'hairCardDepth';
  patchShader(m, 'cards:hairDepth', (sh) => {
    sh.uniforms.uCardW = U.uCardW;
    sh.uniforms.uFlow = U.uFlow;
    Object.assign(sh.uniforms, DOM_PASS_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCardW;\nuniform vec3 uFlow;\nattribute vec3 aSide;\nattribute vec4 aCard;\nattribute vec4 aLay;\nvarying vec3 vCardS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aSide * (aCard.y - 0.5) * uCardW;\nvCardS = vec3(aCard.x, aCard.y, aLay.z);')
      .replace('#include <project_vertex>', 'transformed += uFlow * aCard.x * aCard.x * min(1.0, aCard.w * 4.0) * 1.2;\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCardS;\nuniform float uDomMode;\nuniform sampler2D uDomFirst;\nuniform vec2 uDomPx;\nuniform vec4 uHcDomB;${DITHER}`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
// (the cap whole; a card at its opacity, across its lock thinner at the edges, fading towards the tip; the deep opacity
// map's passes: a flyaway at its own, nothing dithered, the faintest left out)
float hcA = vCardS.z > 1.5 && uDomMode > 0.5 ? ${DOM.flyOpacity.toFixed(3)} : 1.0;
if (vCardS.z < 0.5) hcA = ${CARDS.hairOpacity.toFixed(3)} * (1.0 - smoothstep(${(1 - CARDS.tipFade).toFixed(3)}, 1.0, vCardS.x)) * sqrt(max(0.0, 1.0 - abs(vCardS.y * 2.0 - 1.0)));
if (uDomMode < 0.5) {
  if (vCardS.z < 0.5 && hcA <= cardIgn(gl_FragCoord.xy)) discard;
} else if (hcA < ${DOM.minOpacity.toFixed(3)}) discard;`,
      )
      // (the opacity pass: RGB this fragment's opacity in each slice ending behind it, A the first depth here)
      .replace(
        /}\s*$/,
        `  if (uDomMode > 1.5) {
    float hcD0 = textureLod(uDomFirst, gl_FragCoord.xy * uDomPx, 0.0).r;
    gl_FragColor = vec4(hcA * step(vec3(fragCoordZ - hcD0), uHcDomB.xyz), hcD0);
  }
}
`,
      );
  });
  // (skinned as the figure's hair cards are drawn where his skeleton says so: operator/dqSkin.js, WP-DQGPU)
  dqSkinMaterial(m);
  m.customProgramCacheKey = () => 'hair-card-depth-v2';
  return m;
}

/** The coats' cards' depth: the card cut into its strands (as coatCards.js's colour pass), the opacity dithered. */
export function coatCardDepth(strands) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.name = 'coatCardDepth';
  const S = Number(strands).toFixed(1);
  patchShader(m, 'cards:coatDepth', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aCu;\nvarying vec3 vCu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = aCu;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCu;${DITHER}\nfloat cardH(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }`).replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
{
  float sx = vCu.x * ${S};
  float sid = floor(sx);
  float sl = 0.55 + 0.45 * cardH(sid + vCu.z * 97.0);
  float along = vCu.y / sl;
  if (along > 1.0 || abs(fract(sx) - 0.5) > 0.42 * (1.0 - along) + 0.05) discard;
  if (${CARDS.coatOpacity.toFixed(3)} <= cardIgn(gl_FragCoord.xy)) discard;
}`,
    );
  });
  m.customProgramCacheKey = () => 'coat-card-depth-v1';
  return m;
}
