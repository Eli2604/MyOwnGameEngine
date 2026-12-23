import * as THREE from 'three';
import { patchShader, copyPatches } from '../render/shaderPatch.js';
import { SurfaceTrace, gridLayout, meshLayout, netSample, relink } from '../sim/surfaceTrace.js';

/**
 * An object's surface trace map (sim/surfaceTrace.js, FEAT-197 / PLAN3 GT) on its material: a small RGBA8
 * texture (2N × 2N: the texels' wet, mud, sand, stain | the stain's colour and dryness; above them the
 * snow) read by the mesh's own material (cloned for it while it has a map: the library's materials are
 * shared) through its uv: wet darker and glossier (cloth darker, a hard surface glossier), stains in their
 * colour drying darker, mud dark when wet and pale and cracked when caked, sand's grains, snow lying.
 *
 *   attachSurface(mesh, { N, kind, twoSided, layout, uvK })  → mesh.userData.surfTrace ({ map, tex, … })
 *   stepSurface(T, dt)                                        stepped, uploaded when changed
 *   detachSurface(mesh)                                       its own material back; → the map
 *   netLayout(net, N)                                         a hanging cloth's (sim/lines.js) layout now
 *   SURFACE_GLSL                                              the lookups (uSt, uStOn, vStUv)
 *
 * uvK: how the mesh's uv maps onto the map's (uv × xy + zw): a hanging cloth's uv is in metres over its
 * look's period, or once over it with v up (render/hangingCloth.js), the map's is 0..1 down its rows.
 */
export const SURFACE_GLSL = `uniform sampler2D uSt;uniform vec4 uStOn;uniform vec4 uStLook;varying vec2 vStUv;
float stH(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`;

/** The material's patch (each traced mesh its own clone): uniforms in material.userData.surfTrace. */
function patchSurface(m, kind) {
  const U = (m.userData.surfTrace = {
    uSt: { value: null },
    uStOn: { value: new THREE.Vector4(0, 1, 0, 0) },
    uStK: { value: new THREE.Vector4(1, 1, 0, 0) },
    // x: how much wet darkens it, y: its roughness wet (a share of its own), z: soaks (cloth 1, hard 0)
    uStLook: { value: kind === 'hard' ? new THREE.Vector4(0.12, 0.15, 0, 0) : kind === 'fur' ? new THREE.Vector4(0.4, 0.5, 1, 0) : new THREE.Vector4(0.42, 0.75, 1, 0) },
  });
  patchShader(m, 'surfaceTrace', (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'uniform vec4 uStK;varying vec2 vStUv;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStUv=uv*uStK.xy+uStK.zw;');
    s.fragmentShader =
      SURFACE_GLSL + '\nfloat stWet=0.;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if(uStOn.x>.5){float n=uStOn.y;vec2 q=clamp(vStUv,.5/n,1.-.5/n);
 vec4 a=texture2D(uSt,vec2(q.x*.5,q.y*.5)),b=texture2D(uSt,vec2(q.x*.5+.5,q.y*.5)),x=texture2D(uSt,vec2(q.x*.5,q.y*.5+.5));
 stWet=a.x;vec3 c=diffuseColor.rgb*(1.-uStLook.x*a.x);
 vec3 sc=pow(b.rgb*b.rgb,vec3(2.2))*mix(1.,.5,b.w);c=mix(c,mix(c*sc*2.6,sc,.35+.4*(1.-uStLook.z)),clamp(a.w,0.,1.));
 float ck=stH(floor(q*n*5.));vec3 mc=mix(vec3(.16,.11,.07),vec3(.44,.36,.26)*(.8+.3*ck),clamp(1.-a.x*2.,0.,1.));
 c=mix(c,mc,clamp(a.y*1.4,0.,1.)*(a.x<.2?.65+.35*step(.18,ck):1.));
 float gr=max(step(1.-a.z*.7,stH(floor(q*n*14.))),step(1.-a.z*.35,stH(floor(q*n*6.)+7.)));c=mix(c,vec3(.74,.66,.5)*(.8+.4*stH(floor(q*n*14.)+3.)),gr*.85);
 c=mix(c,vec3(.9,.92,.95),clamp(x.x*1.6,0.,1.));diffuseColor.rgb=c;}`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,roughnessFactor*uStLook.y,clamp(stWet*1.4,0.,1.));');
  });
  return U;
}

/** A hanging cloth's layout from its points now (sim/lines.js nets): u across its columns, v down its rows. */
export function netLayout(net, N = 48, kind = 'cloth') {
  return gridLayout(N, netSample(net), { kind, twoSided: true });
}

/**
 * A map on a mesh (its material cloned and patched: given back on detach). o: { N (48), kind (cloth,
 * hard, skin, fur), twoSided, layout (made elsewhere: a net's), uvK ([1, 1, 0, 0]: the mesh's uv to the
 * map's) }. A mesh's own uv (meshLayout) when no layout is given. → mesh.userData.surfTrace.
 */
export function attachSurface(mesh, o = {}) {
  if (mesh.userData.surfTrace) return mesh.userData.surfTrace;
  const N = o.layout?.N ?? o.N ?? 48;
  let L = o.layout;
  if (!L) {
    const g = mesh.geometry, uv = g.attributes.uv;
    if (!uv) return null;
    L = meshLayout(N, { pos: g.attributes.position.array, uv: uv.array, idx: g.index?.array, nrm: g.attributes.normal?.array }, { kind: o.kind ?? 'hard', twoSided: o.twoSided });
    mesh.updateMatrixWorld?.();
    relink(L, mesh.matrixWorld.elements);
  }
  const map = new SurfaceTrace(L);
  const data = new Uint8Array(N * 2 * N * 2 * 4);
  const tex = new THREE.DataTexture(data, N * 2, N * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  const own = mesh.material;
  const mats = (Array.isArray(own) ? own : [own]).map((m) => {
    // (three's clone drops a material's patches: the rain's wetness, a hull's foam kept)
    const c = copyPatches(m, m.clone());
    const U = patchSurface(c, L.kind);
    U.uSt.value = tex;
    U.uStOn.value.set(1, N, 0, 0);
    if (o.uvK) U.uStK.value.fromArray(o.uvK);
    return c;
  });
  mesh.material = Array.isArray(own) ? mats : mats[0];
  const T = (mesh.userData.surfTrace = { map, tex, data, N, own, mats, version: -1, uploads: 0 });
  map.rowList.length = 0;
  return T;
}

/** The mesh's uv onto its map now (a hanging cloth's look may change its period). */
export function setSurfaceUv(T, k) {
  for (const m of T.mats) m.userData.surfTrace.uStK.value.fromArray(k);
}

/** Stepped by dt; uploaded when it changed. → the map. */
export function stepSurface(T, dt) {
  if (!T) return null;
  T.map.step(dt);
  if (T.map.version !== T.version) {
    T.version = T.map.version;
    T.map.encode(T.data);
    for (const r of T.map.rowList) T.map.rows[r] = 0;
    T.map.rowList.length = 0;
    T.tex.needsUpdate = true;
    T.uploads++;
  }
  return T.map;
}

/** Its map off it: its own material back (the clones disposed). → the map. */
export function detachSurface(mesh) {
  const T = mesh?.userData?.surfTrace;
  if (!T) return null;
  mesh.userData.surfTrace = null;
  mesh.material = T.own;
  for (const m of T.mats) m.dispose();
  T.tex.dispose();
  return T.map;
}
