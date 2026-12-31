import { uniform, float, abs, min, max, sign, asin, sin, clamp, vec2, select, perspectiveDepthToViewZ } from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';

/**
 * The depth of field on the WebGPU path (WP-PORTRAIT; the WebGL path's render/depthOfField.js): three's DepthOfFieldNode
 * (near and far fields apart, the near field's coverage blurred, a 64-tap bokeh disc at half resolution, then a 16-tap
 * fill) given the thin lens's blur in place of its own linear ramp. The node blurs by smoothstep(0, focalLength,
 * |−viewZ − focus|) × bokehScale pixels, the sign choosing the near or far field: it is handed a viewZ made so that, with
 * focus 0, focalLength 1 and bokehScale the largest blur (px), its smoothstep comes out at the thin lens's blur over the
 * largest (smoothstep's inverse: 0.5 − sin(asin(1 − 2y) / 3)), its sign the pixel's side of the focus. The gather is half
 * resolution on every tier here (the node's own), its taps fixed (64 + 16).
 *
 *   const U = dofUniforms();  node = thinLensDof(colorNode, scenePass, U);  setDofUniforms(U, settings, camera)
 */
export function dofUniforms() {
  return { focus: uniform(2), cocScale: uniform(0), maxCoc: uniform(1), near: uniform(0.1), far: uniform(1000) };
}

/** The frame's settings (render/depthOfField.js dofSettings) into the uniforms; the camera's near and far for the middle's depth. */
export function setDofUniforms(U, s, camera) {
  U.focus.value = s.focus;
  U.cocScale.value = s.cocScale;
  U.maxCoc.value = Math.max(1e-3, s.maxCoc);
  U.near.value = camera.near;
  U.far.value = camera.far;
}

/** The pure numbers of the node's input (the tests): the thin lens's blur (px) → the viewZ handed to the node, signed. */
export function viewZFor(coc, maxCoc, side) {
  const y = Math.min(0.999, Math.max(0, coc / Math.max(1e-3, maxCoc)));
  const x = 0.5 - Math.sin(Math.asin(1 - 2 * y) / 3);
  return -Math.sign(side) * x;
}

/** colour (a node) through the thin lens's depth of field: scenePass a pass node (its depth, getViewZNode), U dofUniforms's. */
export function thinLensDof(color, scenePass, U) {
  const depth = scenePass.getTextureNode('depth');
  const mid = perspectiveDepthToViewZ(depth.sample(vec2(0.5)).r, U.near, U.far).negate();
  // (focus < 0: on what is in the middle of the picture, as the WebGL gather)
  const fz = select(U.focus.lessThan(0), mid, U.focus);
  const z = max(scenePass.getViewZNode().negate(), 1e-3);
  const coc = min(U.cocScale.mul(abs(z.sub(fz))).div(z), U.maxCoc);
  const y = clamp(coc.div(U.maxCoc), 0, 0.999);
  const x = float(0.5).sub(sin(asin(float(1).sub(y.mul(2))).div(3)));
  return dof(color, sign(z.sub(fz)).mul(x).negate(), 0, 1, U.maxCoc);
}
