import * as THREE from 'three';
import {
  float, int, vec2, vec3, vec4, uniformArray, renderGroup, positionWorld, normalWorld, cameraPosition, cameraViewMatrix, cameraWorldMatrix,
  select, smoothstep, clamp, mix, exp, pow, abs, sin, cos, sqrt, max, min, length, distance, dot, normalize, step, floor, mod,
} from 'three/tsl';
import { CAUSTICS, CAUSTIC_RULES, G, HEAD, N, WAVES, SEA_TAG } from './caustics.js';

/**
 * The caustics on the WebGPU path (FEAT-370, WP-CAUSTICS; render/caustics.js on WebGL, its CA_GLSL the same sums): the net
 * under the water on each directional light, the sun mirrored off the water onto what is over it as a second light, in
 * render/tslLook.js litWith's direct light (every lit material it reaches: the library's, the PBR sets', the voxels', the
 * figures', three's conversions). The same array (CAUSTICS.caData: the header, the swells, the window's cells), one uniform
 * array in the render group (one buffer: render/gpuPath.js's limit of buffers a stage).
 *
 *   causticNodes()             -> { data, under(P, Nw, L), above(P, Nw, L), hand(P) } (built once; shared)
 *   causticDirect(d, direct)   the directional light's data through them: its colour × under, then direct() again for the
 *                              mirrored light (its unshadowed colour, lightNode.baseColorNode, × above)
 */
const U = CAUSTIC_RULES.under, S = CAUSTIC_RULES.sea, A = CAUSTIC_RULES.above;
let NODES = null;

function build() {
  const vals = Array.from({ length: N }, () => new THREE.Vector4());
  const data = uniformArray(vals, 'vec4').setGroup(renderGroup);
  data.onRenderUpdate(() => {
    const D = CAUSTICS.caData;
    for (let i = 0; i < N; i++) vals[i].fromArray(D, i * 4);
  });
  const at = (i) => data.element(i);
  const H0 = at(0), H1 = at(1), H2 = at(2), H3 = at(3);

  const cell = (k) => {
    const v = data.element(int(HEAD).add(k.div(4)));
    const j = k.sub(k.div(4).mul(4));
    return select(j.equal(0), v.x, select(j.equal(1), v.y, select(j.equal(2), v.z, v.w)));
  };
  // the water's level over xz (< -9000: none) and 1 on the open sea
  const level = (xz) => {
    const g = xz.sub(H1.xy).mul(H1.w);
    const inside = H1.w.greaterThan(0).and(g.x.greaterThanEqual(0)).and(g.y.greaterThanEqual(0)).and(g.x.lessThan(G)).and(g.y.lessThan(G));
    const gc = clamp(floor(g), vec2(0), vec2(G - 1));
    const v = cell(int(gc.x).add(int(gc.y).mul(G)));
    const sea = step(SEA_TAG / 2, v);
    return { lv: select(inside, v.sub(sea.mul(SEA_TAG)), float(-10000)), sea: select(inside, sea, float(0)) };
  };
  // the open sea's swells (render/ocean.js SEA_WAVES): the rise, its slope, the Hessian (hxx, hxz, hzz)
  const swell = (xz) => {
    let o = vec3(0), Hs = vec3(0);
    const q = xz.add(H3.yz);
    for (let k = 0; k < WAVES; k++) {
      const w = at(4 + k);
      const kk = max(w.z, 1e-5);
      const ph = kk.mul(dot(w.xy, q)).sub(sqrt(kk.mul(9.81)).mul(H3.x)).add(k * 1.7);
      const s = sin(ph), c = cos(ph);
      o = o.add(vec3(w.w.mul(s), w.w.mul(kk).mul(c).mul(w.x), w.w.mul(kk).mul(c).mul(w.y)));
      Hs = Hs.sub(vec3(w.x.mul(w.x), w.x.mul(w.y), w.y.mul(w.y)).mul(w.w.mul(kk).mul(kk).mul(s)));
    }
    return { o, H: Hs };
  };
  // the net (render/waterOptics.js wCaustic, tileable: caustics.js causticNet)
  const net = (xz, t, tile) => {
    const p = mod(xz.mul(6.283185 / tile), 6.283185).sub(250);
    let ip = p, c = float(1);
    for (let n = 0; n < 3; n++) {
      const tt = t.mul(0.55 * (1 - 3.5 / (n + 1)));
      ip = p.add(vec2(cos(tt.sub(ip.x)).add(sin(tt.add(ip.y))), sin(tt.sub(ip.y)).add(cos(tt.add(ip.x)))));
      c = c.add(float(1).div(length(vec2(p.x.div(sin(ip.x.add(tt)).div(0.006)), p.y.div(cos(ip.y.add(tt)).div(0.006))))));
    }
    c = float(1.17).sub(pow(c.div(3), 1.4));
    return clamp(pow(abs(c), U.sharp).mul(U.boost), 0.0, 1.0);
  };
  const far = (P) => float(1).sub(smoothstep(U.near, U.far, distance(P, cameraPosition)));
  const out = (P, Nw) => {
    const l = length(Nw.xz);
    return P.xz.add(select(l.greaterThan(0.2), Nw.xz.div(max(l, 1e-4)), vec2(0)).mul(A.nudge).div(max(H1.w, 1e-4)));
  };

  const under = (P, Nw, L) => {
    const ex = far(P);
    const { lv: lv0, sea } = level(out(P, Nw));
    const sw = swell(P.xz);
    const isSea = sea.greaterThan(0.5);
    const lv = lv0.add(select(isSea, sw.o.x, float(0)));
    const d = lv.sub(P.y);
    const lh = L.xz.div(1.333);
    const ly = sqrt(max(0.05, float(1).sub(dot(lh, lh))));
    const q = P.xz.add(lh.div(ly).mul(max(d, 0)));
    const att = H2.z.add(H2.w.mul(exp(d.div(-3))));
    const fade = smoothstep(0, U.fadeIn, d).mul(exp(d.mul(att).mul(-U.attK))).mul(ex).mul(H0.x);
    const bl = clamp(d.div(U.blurDepth), 0, 1).mul(U.blur);
    const t = H0.y.mul(U.speed).mul(H0.w);
    const c = max(d, 0).mul(0.24981);
    const H = sw.H;
    const det = float(1).add(c.mul(H.x)).mul(float(1).add(c.mul(H.z))).sub(c.mul(c).mul(H.y).mul(H.y));
    const focus = select(isSea, min(S.focusMax, float(1).div(max(abs(det), 1e-3))), float(1));
    const qs = select(isSea, q.sub(sw.o.yz.mul(c)), q);
    const n = mix(net(qs, t, U.tile), U.mean, bl).mul(focus);
    const live = H0.x.greaterThan(0).and(ex.greaterThan(0)).and(lv0.greaterThan(-9000)).and(d.greaterThan(0));
    return select(live, float(1).add(fade.mul(n.mul(U.gain).sub(U.dim))), float(1));
  };

  const above = (P, Nw, L) => {
    const ex = far(P);
    const po = out(P, Nw);
    const { lv } = level(po);
    const h = P.y.sub(lv);
    const Ly = max(L.y, 0.03);
    const q = P.xz.add(L.xz.div(Ly).mul(max(h, 0)));
    const { lv: lv2 } = level(q.add(po).sub(P.xz));
    const R = float(A.f0).add(pow(float(1).sub(Ly), 5).mul(1 - A.f0));
    const n = mix(net(q, H0.y.mul(A.speed).mul(H0.w), A.tile), U.mean, A.blur);
    const live = H0.x.greaterThan(0).and(H0.z.greaterThan(0.5)).and(L.y.greaterThanEqual(0.03)).and(ex.greaterThan(0))
      .and(lv.greaterThan(-9000)).and(lv2.greaterThan(-9000)).and(h.greaterThan(0)).and(h.lessThanEqual(A.maxH));
    return select(live, H0.x.mul(A.strength).mul(R).mul(n.mul(A.gain).add(A.base)).mul(exp(h.div(-A.height))).mul(ex), float(0));
  };

  const hand = (P) => step(1e-4, H0.x).mul(step(-9000, level(P.xz).lv)).mul(far(P));
  return { data, under, above, hand, level, net };
}

/** The caustics' nodes (built once, shared by every material: one uniform array). */
export const causticNodes = () => (NODES ??= build());

/**
 * A directional light's direct light with the caustics (render/tslLook.js litWith): d the light's data ({ lightDirection
 * (view), lightColor, lightNode, reflectedLight }), direct the lighting model's own. → what direct returns.
 */
export function causticDirect(d, b, direct) {
  const C = causticNodes();
  const P = positionWorld;
  const Nw = normalize(normalWorld);
  const L = normalize(cameraWorldMatrix.mul(vec4(d.lightDirection, 0)).xyz).toVar('tsl_caL');
  const out = direct({ ...d, lightColor: d.lightColor.mul(C.under(P, Nw, L)) }, b);
  const k = C.above(P, Nw, L);
  const base = d.lightNode?.baseColorNode ?? d.lightNode?.colorNode ?? d.lightColor;
  const mirrored = normalize(cameraViewMatrix.mul(vec4(L.x, L.y.negate(), L.z, 0)).xyz);
  direct({ ...d, lightDirection: mirrored, lightColor: base.mul(k) }, b);
  return out;
}
