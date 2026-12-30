import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';
import { cardShadowsOn, onCardShadows } from './cardShadows.js';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

/**
 * The fur's shadow (WP-FUR, AAA-10: "the hair and fur cast no shadow"; numbers: src/files/rules/fur.json shadow; docs:
 * docs/engine/creatures/fur.md). A coat's shells drawn into the shadow map with three's own depth material put only
 * the hide there (each shell its skin's place: the shells' offset is the colour pass's alone), the same shape eight
 * times over. Now, on the tiers whose hair and coat cards cast theirs (shadows.json tiers' cards: high and ultra; the
 * same switch, render/cardShadows.js setCardShadows), the shells cast as drawn: out along the groom's length and lean,
 * each past the skin dithered by its opacity, less the farther out (a soft, furry edge to the shadow: the PCF and the
 * near cascade's PCSS average the dither). Below those tiers the hide's own shape as before (the sun's map too coarse
 * for a fur's fringe).
 *
 *   furShellDepth({ key, decl, vertex, uniforms, shell })   the shells' depth material: decl the vertex declarations,
 *                                                           vertex the offset (in begin_vertex, as the colour pass's),
 *                                                           shell the GLSL of how far out (0 the skin .. 1 the tips);
 *                                                           optional (WP-PILELOOK, a garment's pile): cover, a vertex
 *                                                           GLSL 0..1 times the opacity (its strands' share); keep, a
 *                                                           vertex GLSL bool: false, the shell left out of the pass
 *   furShadow(mesh, depth, { own })                         a coat's mesh given it (now and on each switch); own: its
 *                                                           castShadow follows the switch too (an ape's fur, none before)
 *   furDepthAlpha(shell)                                    a shell's opacity in the shadow (the tests; the shader's)
 */
export const FUR_SHADOW = FUR_RULES.shadow;
/** A shell's opacity in the shadow map: the skin whole, past it opacity × (1 − how far out)^fade. */
export const furDepthAlpha = (shell, cover = 1) => (shell <= 0.001 ? 1 : FUR_SHADOW.opacity * Math.pow(Math.max(0, 1 - shell), FUR_SHADOW.fade) * cover);

export function furShellDepth({ key, decl, vertex, uniforms = {}, shell = 'aShell', cover = null, keep = null }) {
  const m = new THREE.MeshDepthMaterial();
  m.name = 'furShellDepth';
  patchShader(m, 'fur:depth:' + key, (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${decl}\nvarying float vFurSh;${cover ? '\nvarying float vFurCv;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}\nvFurSh = ${shell};${cover ? `\nvFurCv = ${cover};` : ''}`);
    // (WP-PILELOOK: a shell left out of the pass, its triangle collapsed to one point off the map: no fragment drawn)
    if (keep) sh.vertexShader = sh.vertexShader.replace('#include <clipping_planes_vertex>', `#include <clipping_planes_vertex>\nif (!(${keep})) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', (cover ? '#include <common>\nvarying float vFurCv;' : '#include <common>') + '\nvarying float vFurSh;\nfloat furIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
// (the skin whole; a shell past it at its opacity, less the farther out: rules fur.json shadow)
if (vFurSh > 0.001 && ${FUR_SHADOW.opacity.toFixed(3)} * pow(max(0.0, 1.0 - vFurSh), ${FUR_SHADOW.fade.toFixed(3)})${cover ? ' * vFurCv' : ''} <= furIgn(gl_FragCoord.xy)) discard;`,
      );
  });
  m.customProgramCacheKey = () => `fur-depth-${key}-v2`;
  return m;
}

/** A coat's mesh given its shells' depth (on the tiers that cast the fur's shadow; else three's own). */
export function furShadow(mesh, depth, { own = false } = {}) {
  if (!mesh || !depth) return mesh;
  mesh.userData.furDepth = depth;
  mesh.userData.furOwnCast = own;
  setFurShadow(mesh, cardShadowsOn());
  return mesh;
}
/** The switch on one mesh (render/cardShadows.js setCardShadows calls it for every mesh under the scene). */
export function setFurShadow(mesh, on) {
  const d = mesh?.userData?.furDepth;
  if (!d) return;
  mesh.customDepthMaterial = on ? d : undefined;
  if (mesh.userData.furOwnCast) mesh.castShadow = !!on;
}
onCardShadows((o, on) => setFurShadow(o, on));
