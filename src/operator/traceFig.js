import * as THREE from 'three';
import { patchShader, glslVec } from '../render/shaderPatch.js';
import { TR_CHART, TraceMap, TR_REGIONS, normalizeCoverage, THROWS, FLUIDS } from '../sim/traceMap.js';
import { ownZoneNames } from './hairZones.js';
import { skinMatrix } from './dqSkin.js';

/**
 * A figure's trace map (sim/traceMap.js, FEAT-197 / PLAN3 GT) on his materials: one small RGBA8
 * texture (2N × 5N: the four layers' wet, mud, sand, stain and the stain's colour and dryness; above them the
 * snow lying on him and his hair's frizz) read
 * by his skin's program (operator/skinShader.js wxSurf: his skin, his painted clothes, his glasses'
 * lenses and frames), his garments' (operator/clothFigure.js: their colour, and their cling by its
 * wet in the vertex stage) and his hair's (operator/hairGroom.js: wet locks clumping, darker, swinging
 * less, drying from the roots; stained, sandy). Uploaded only when the map has changed (a few times a
 * second at most while something runs or dries; never when nothing goes on).
 *
 *   attachTraces(fig, { N, coverage, map })  → fig.traces ({ map, tex }); his materials bound
 *   stepTraces(fig, dt)                       the map stepped, uploaded when changed; → the map's cost
 *   detachTraces(fig)                         unbound, the map's regions returned (for the masks)
 *   coverageOf(fig)                           what he wears over his skin (sim/traceMap.js coverage)
 *   bindOfHit(fig, mesh, hit, dir)            a ray's hit on his skinned mesh in the bind pose: { p, d }
 *   splatFigure(fig, o)                       a throw at him (a preset of THROWS, or from/at in the bind pose; or a hit)
 *   TRACE_GLSL                                the chart and the lookups (each program that reads a map)
 */

const v3 = (a) => glslVec(a);
const arr = (t, list) => `const ${t} ${list.name}[18]=${t}[18](${list.v.join(',')});`;
/**
 * The chart in GLSL (TR_CHART's numbers: the same texel on the CPU and the GPU) and its lookups:
 * trUV(p, region) the layer's uv; trA / trB (uv, layer) the texel's two halves; trX (uv) its extras (x the
 * snow lying there, y the hair's frizz); trBody (skin and cloth
 * folded: what is on him here whichever layer it went to); trStain, trSand: their look on a colour.
 */
export const TRACE_GLSL =
  'uniform sampler2D uTr;uniform vec4 uTrOn;' +
  arr('vec3', { name: 'TRA', v: TR_CHART.map((C) => v3(C.a)) }) +
  arr('vec3', { name: 'TRD', v: TR_CHART.map((C) => v3(C.d)) }) +
  arr('vec3', { name: 'TRF', v: TR_CHART.map((C) => v3(C.F)) }) +
  arr('vec3', { name: 'TRS', v: TR_CHART.map((C) => v3(C.S)) }) +
  arr('vec4', { name: 'TRT', v: TR_CHART.map((C) => glslVec(C.tile)) }) +
  arr('vec2', { name: 'TRL', v: TR_CHART.map((C) => glslVec([+C.L.toFixed(5), +C.span.toFixed(2)])) }) +
  `
float trH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float trN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(trH(i),trH(i+vec2(1.,0.)),f.x),mix(trH(i+vec2(0.,1.)),trH(i+1.),f.x),f.y);}
vec2 trUV(vec3 p,int r){vec3 q=p-TRA[r];vec2 n=TRT[r].zw*uTrOn.y;
 float v=dot(q,TRD[r])/TRL[r].x;float u=.5+atan(dot(q,TRS[r]),dot(q,TRF[r]))/(6.2831853*TRL[r].y);
 vec2 tx=vec2(u,v)*n*1.7;u+=(trN(tx)-.5)*1.3/n.x;v+=(trN(tx+17.3)-.5)*1.3/n.y;
 u=clamp(u,.5/n.x,1.-.5/n.x);v=clamp(v,.5/n.y,1.-.5/n.y);
 return TRT[r].xy+vec2(u,v)*TRT[r].zw;}
vec4 trA(vec2 uv,float l){return textureLod(uTr,vec2(uv.x*.5,(uv.y+l)*.2),0.);}
vec4 trB(vec2 uv,float l){return textureLod(uTr,vec2(uv.x*.5+.5,(uv.y+l)*.2),0.);}
vec4 trX(vec2 uv){return textureLod(uTr,vec2(uv.x*.5,(uv.y+4.)*.2),0.);}
void trBody(vec2 uv,out vec4 a,out vec4 c){vec4 a0=trA(uv,0.),a1=trA(uv,1.),b0=trB(uv,0.),b1=trB(uv,1.);a=max(a0,a1);
 float s=a0.w+a1.w+1e-4;c=(vec4(b0.rgb*b0.rgb,b0.w)*a0.w+vec4(b1.rgb*b1.rgb,b1.w)*a1.w)/s;c.rgb=pow(c.rgb,vec3(2.2));}
vec3 trStain(vec3 col,vec4 c,float st){vec3 s=c.rgb*mix(1.,.5,c.w);return mix(col,mix(col*s*2.6,s,.35),clamp(st,0.,1.));}
float trGrain(vec3 p,float sd){float a=step(1.-sd*.7,fract(sin(dot(floor(p*900.),vec3(12.9898,78.233,37.719)))*43758.5453));
 float b=step(1.-sd*.35,fract(sin(dot(floor(p*420.),vec3(39.3468,11.135,83.155)))*43758.5453));return max(a,b);}
`;

/** (no map: one clear texel, every figure's until it has its own) */
export const TR_BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
TR_BLANK.needsUpdate = true;
/** A program's uniforms for a map (each material its own: bound to a figure's map while he has one). */
export const traceUniformValues = () => ({ uTr: { value: TR_BLANK }, uTrOn: { value: new THREE.Vector4(0, 1, 0, 0) } });

/**
 * A hard piece's material reading his map's hard layer (his kit's glasses, operator/kitGear.js: lenses and frames, their
 * vertices in the bind pose): the liquid in beads that glint, a film where it ran or dried; nothing soaked in. Its
 * uniforms (material.userData.trace) bound with his others while he has a map. → the material.
 */
export function traceGlass(m) {
  const U = (m.userData.trace = traceUniformValues());
  patchShader(m, 'traceGlass', (s) => {
    s.uniforms.uTr = U.uTr;
    s.uniforms.uTrOn = U.uTrOn;
    s.vertexShader = 'varying vec3 vTrP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrP=position;');
    s.fragmentShader =
      TRACE_GLSL + 'varying vec3 vTrP;float trBd=0.;vec2 trFq=vec2(0.);\n' +
      s.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
if(uTrOn.x>.5){vec2 tuv=trUV(vTrP,0);vec4 ta=trA(tuv,3.),tc=trB(tuv,3.);vec3 lc=ta.w>.01?pow(tc.rgb*tc.rgb,vec3(2.2)):vec3(.75);
 vec2 q=vTrP.xy*420.;float hb=fract(sin(dot(floor(q),vec2(127.1,311.7)))*43758.5453);trFq=fract(q)-.5;float rb=.22+.2*hb;
 trBd=step(hb,ta.x*1.1)*(1.-smoothstep(rb*.7,rb,length(trFq)));float fl=clamp(ta.w*1.4+ta.x*.3,0.,.75)*(1.-trBd);
 diffuseColor.rgb=mix(diffuseColor.rgb,lc*.55,max(trBd*.85,fl*.7));diffuseColor.a=max(diffuseColor.a,max(trBd*.92,fl*.55));
 roughnessFactor=mix(roughnessFactor,.03,max(trBd,fl*.5));}`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.6)*trBd*(1.-smoothstep(0.,.09,length(trFq+vec2(.07,-.07))));');
  });
  return m;
}

/** The regions his garments cover (operator/clothFigure.js: each garment's regions), else his painted clothes' (all but his head and hands). */
export function coverageOf(fig) {
  const items = fig?.cloth?.items;
  let cloth;
  if (items?.length && fig.cloth.bare) cloth = [...new Set(items.flatMap((it) => it.wx ?? []))];
  else if (fig?.outfitBare || fig?.bareBody) cloth = [];
  else cloth = TR_REGIONS.map((_, i) => i).filter((r) => r !== 0 && r !== 10 && r !== 11);
  return normalizeCoverage({ cloth, hair: !!fig?.hair, beard: (!!fig?.looks?.beard && fig.looks.beard !== 'clean') || (fig?.hair?.G?.regions?.beard?.dens ?? 0) > 0.05 || ownZoneNames(fig?.hair?.G, 'beard').length > 0, glasses: fig?.glasses ?? hasLenses(fig) });
}
/** Whether his face's mesh has the sunglasses' lenses (operator/sculpt.js id 7: the soldier's head; not the bare face's). */
function hasLenses(fig) {
  const g = fig?.lod?.find?.(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry;
  const a = g?.attributes?.aId?.array;
  if (!a) return false;
  if (g.userData.lenses == null) g.userData.lenses = a.some((x) => Math.round(x) === 7);
  return g.userData.lenses;
}

/** The materials that read his map: his own (skin, painted clothes, glasses), his garments', his hair's. */
function materialsOf(fig) {
  const out = [];
  if (fig.mat?.userData?.uTr) out.push(fig.mat.userData);
  for (const it of fig.cloth?.items ?? []) if (it.mat?.userData?.cloth?.uTr) out.push(it.mat.userData.cloth);
  const H = fig.hair;
  for (const M of [H?.shellMat, H?.cardMat, H?.clumpMat, H?.strandMat]) if (M?.userData?.hair?.uTr) out.push(M.userData.hair);
  for (const U of fig.kitGear?.traceMats ?? []) out.push(U);
  // (his default sunglasses: operator/kitGear.js wearDefaultFace)
  for (const U of fig.faceWorn?.traceMats ?? []) out.push(U);
  return out;
}
function bind(fig, tex, N) {
  for (const U of materialsOf(fig)) {
    if (U.uTr.value !== tex) U.uTr.value = tex;
    U.uTrOn.value.set(tex === TR_BLANK ? 0 : 1, N, 0, 0);
  }
  // (his skin's weather function runs only with the masks on: on while he has a map)
  const S = fig.mat?.userData?.uSkM?.value;
  if (S && tex !== TR_BLANK) S[1] = 1;
}

/** His map (made, or the one given: a pool's), bound to his materials. */
export function attachTraces(fig, o = {}) {
  if (fig.traces) return fig.traces;
  const N = o.map?.N ?? o.N ?? 64;
  const map = o.map ?? new TraceMap(N, o.coverage ?? coverageOf(fig));
  const data = new Uint8Array(N * 2 * N * 5 * 4);
  const tex = new THREE.DataTexture(data, N * 2, N * 5, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  map.encode(data);
  map.rows.fill(0);
  map.rowList.length = 0;
  tex.needsUpdate = true;
  fig.traces = { map, tex, data, version: map.version, uploads: 0, N };
  bind(fig, tex, N);
  return fig.traces;
}

/** His map stepped by dt and uploaded when it changed (his garments and hair bound again: they may have come since). → the map. */
export function stepTraces(fig, dt) {
  const T = fig.traces;
  if (!T) return null;
  T.map.step(dt);
  if (T.map.version !== T.version) {
    T.version = T.map.version;
    T.map.encode(T.data);
    // (only the rows that changed, once the whole has gone up: a run's few rows, not the map's 512 KB at 128)
    // (two steps before a frame draws: their rows added up; a whole upload waiting stays whole till it has gone up)
    const M = T.map, rows = M.rowList, H = T.N * 5;
    const part = T.uploads > 0 && !T.wholeDue && rows.length < H * 0.5 && !!T.tex.addUpdateRange;
    if (part) for (const r of rows) T.tex.addUpdateRange(r * T.N * 2 * 4, T.N * 2 * 4);
    else {
      T.tex.clearUpdateRanges?.();
      T.wholeDue = true;
      T.tex.onUpdate = () => (T.wholeDue = false);
    }
    T.rowsUp = (T.rowsUp ?? 0) + (part ? rows.length : H);
    for (const r of rows) M.rows[r] = 0;
    rows.length = 0;
    T.tex.needsUpdate = true;
    T.uploads++;
  }
  bind(fig, T.tex, T.N);
  // (his garments' weight: their regions' wet on the map, for the live cloth's mass)
  const items = fig.cloth?.items;
  if (items?.length) {
    const R = (T.regionsAt === T.version ? T.regions : null) ?? ((T.regionsAt = T.version), (T.regions = T.map.regions()));
    for (const it of items) {
      let w = 0;
      for (const r of it.wx ?? []) w = Math.max(w, R.m[r * 4]);
      it.traceWet = w;
    }
  }
  return T.map;
}

/** His map off his materials (the blank bound); → the map (its regions for his masks: TraceMap.regions). */
export function detachTraces(fig) {
  const T = fig.traces;
  if (!T) return null;
  fig.traces = null;
  bind(fig, TR_BLANK, 1);
  for (const it of fig.cloth?.items ?? []) it.traceWet = 0;
  T.tex.dispose();
  return T.map;
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _hp = new THREE.Vector3(), _hi = [0, 0, 0, 0], _hw = [0, 0, 0, 0];
/**
 * A world point on his skinned mesh (a ray's hit: { point, face }) and a world direction, in his bind
 * pose: the skinning at the hit's first vertex undone (its bones blended by its weights, as his programs blend them:
 * operator/dqSkin.js skinMatrix; the joints' correctives, a few mm, left out).
 */
export function bindOfHit(mesh, hit, dir) {
  const g = mesh.geometry, i = hit.face?.a ?? 0;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bm = mesh.skeleton?.boneMatrices;
  if (bm && si) {
    for (let k = 0; k < 4; k++) (_hi[k] = si.getComponent(i, k)), (_hw[k] = sw.getComponent(i, k));
    // (its bind place, for the twist along his limbs: operator/dqSkin.js)
    _hp.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.bindMatrix);
    _m.fromArray(Array.from(skinMatrix(bm, _hi, _hw, undefined, _hp.toArray())));
    _m.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix);
  } else _m.identity();
  _m.premultiply(mesh.matrixWorld);
  const inv = _m.clone().invert();
  const p = _v.copy(hit.point).applyMatrix4(inv).toArray();
  const q = new THREE.Vector3().copy(hit.point).addScaledVector(dir, -0.5).applyMatrix4(inv).toArray();
  return { p, from: q };
}

/**
 * A throw at him: o.preset (THROWS: wineInFace, mudFall, bloodSpatter, bucket, sandKick, puddleStep), or
 * o.from / o.at (bind pose), fluid, amount, spread, colour; made near if he has no map (N). → the hits.
 */
export function splatFigure(fig, o = {}) {
  const T = fig.traces ?? attachTraces(fig, { N: o.N ?? 64 });
  const P = THROWS[o.preset] ?? {};
  if (o.fresh) T.map.clear();
  const fluid = FLUIDS[o.fluid] ? o.fluid : P.fluid ?? 'water';
  if (fluid === 'rain') {
    for (let i = 0; i < 20; i++) T.map.rain(30 * (o.amount ?? 0.5), [0, 0], 0.1);
    return [];
  }
  return T.map.throwFluid({ ...P, ...o, fluid, from: o.from ?? P.from, at: o.at ?? P.at });
}
