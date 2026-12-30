import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, If, Discard, float, int, ivec2, vec3, vec4, attribute, varying, reference, positionLocal, screenCoordinate, depth, textureLoad, smoothstep, sqrt, max, min, abs, step, select } from 'three/tsl';
import { DOM, DOM_PASS_U, setHairDomGpu } from './hairOpacity.js';
import { CARDS } from './cardShadows.js';

/**
 * The hair's deep opacity map's two passes on the WebGPU path (WP-GPUNECKHAIR, FEAT-346; docs/engine/rendering/shadows.md "The
 * hair's deep opacity map"): render/cardShadows.js hairCardDepth's uDomMode 1 and 2 as two node materials a head of hair, so
 * render/hairOpacity.js draws the same two passes into the same targets with the same numbers (shadows.json dom, cards):
 *
 *   first   the first depth: what has at least dom.minOpacity, depth tested and written, no colour (hairCardDepth's mode 1)
 *   sum     the opacity summed into the slices behind that first hair (RGB added; A the first depth, its minimum: mode 2)
 *
 * Both the card as hairCardDepth draws it: its width across the lock before skinning (uCardW), the wind's bend after (uFlow); a
 * card at its opacity (cards.hairOpacity, thinner across its lock, fading over cards.tipFade), a flyaway at dom.flyOpacity, the
 * cap whole. The first depth read by its texel (textureLoad: the two targets the same size). Registered with hairOpacity.js
 * (setHairDomGpu) when this module loads (render/tslMaterials.js imports it: the path's node materials).
 *
 *   hairDomNodes(mesh)   → { first, sum, setFirst(depthTexture) } for a hair card mesh (cached by its depth material), or null
 */

const BY_DEPTH = new WeakMap();
// (the first depth's texture till the map's own is set: a depth texture of a target, as WebGPU reads one)
let PLACE = null;
const placeholder = () => (PLACE ??= new THREE.RenderTarget(1, 1, { depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1) }).depthTexture);

/** One pass's node material for the card material's uniforms U (userData.hair: uCardW, uFlow); mode 1 the first depth, 2 the sum. */
function domPass(U, mode) {
  const n = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  n.name = `hairDom${mode === 1 ? 'First' : 'Sum'} (tsl:hairDom)`;
  const aCard = attribute('aCard', 'vec4'), aSide = attribute('aSide', 'vec3'), aLay = attribute('aLay', 'vec4');
  const cardW = reference('value', 'float', U.uCardW), flow = reference('value', 'vec3', U.uFlow);
  // (the card's width across its lock before skinning, the wind's bend after it: hairCardDepth's begin_vertex and project_vertex)
  const base = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(aSide.mul(aCard.y.sub(0.5)).mul(cardW));
    return base(builder);
  };
  n.positionNode = positionLocal.add(flow.mul(aCard.x.mul(aCard.x).mul(min(1.0, aCard.w.mul(4))).mul(1.2)));
  const vS = varying(vec3(aCard.x, aCard.y, aLay.z));
  // (the opacity: a card's across its lock, fading to the tip; a flyaway's own; the cap whole)
  const card = float(CARDS.hairOpacity).mul(float(1).sub(smoothstep(1 - CARDS.tipFade, 1.0, vS.x))).mul(sqrt(max(0.0, float(1).sub(abs(vS.y.mul(2).sub(1))))));
  const a = select(vS.z.greaterThan(1.5), float(DOM.flyOpacity), select(vS.z.lessThan(0.5), card, float(1)));
  let first = null;
  if (mode === 1) {
    Object.assign(n, { blending: THREE.NoBlending, depthTest: true, depthWrite: true, colorWrite: false });
    n.colorNode = Fn(() => {
      If(a.lessThan(DOM.minOpacity), () => Discard());
      return vec4(0, 0, 0, 1);
    })();
  } else {
    Object.assign(n, {
      blending: THREE.CustomBlending, depthTest: false, depthWrite: false, colorWrite: true,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.MinEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    const B = reference('value', 'vec4', DOM_PASS_U.uHcDomB);
    first = textureLoad(placeholder(), ivec2(screenCoordinate.xy), int(0));
    n.colorNode = Fn(() => {
      If(a.lessThan(DOM.minOpacity), () => Discard());
      // (RGB this fragment's opacity in each slice ending behind it, A the first depth here)
      const d0 = first.x;
      return vec4(vec3(a).mul(step(vec3(depth.sub(d0)), B.xyz)), d0);
    })();
  }
  n.fog = false;
  n.lights = false;
  return { n, first };
}

/** The two passes' node materials for a hair card mesh (its card material's userData.hair; one pair a depth material). */
export function hairDomNodes(mesh) {
  const U = mesh?.material?.userData?.hair, key = mesh?.customDepthMaterial;
  if (!U?.uCardW || !U?.uFlow || !key) return null;
  let s = BY_DEPTH.get(key);
  if (s) return s;
  const A = domPass(U, 1), B = domPass(U, 2);
  s = {
    first: A.n,
    sum: B.n,
    setFirst(tex) {
      if (tex && B.first.value !== tex) B.first.value = tex;
    },
  };
  BY_DEPTH.set(key, s);
  return s;
}

setHairDomGpu(hairDomNodes);
