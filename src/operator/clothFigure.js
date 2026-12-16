import * as THREE from 'three';
import { normalizeCloth, layered, clothKey, CLOTH_MATERIALS, PRINTS, garmentKey } from '../sim/clothPattern.js';
import { drapeCloth, drapeGarment, LiveCloth, clothLod, bodyCapsules, kitCap, BONE_NAMES } from '../sim/clothDrape.js';
import { layersKey } from '../sim/bodyLayers.js';
import { LIVE } from '../render/quality.js';
import { lod as LOD } from '../render/lod.js';
import { FUR_WIND } from '../render/furShade.js';
import { fleshFigure } from './sculptLayers.js';
import { REGION_GEO } from '../sim/bodyWeather.js';
import { patchShader } from '../render/shaderPatch.js';
import { workers } from '../ui/workers.js';

/**
 * Cloth by patterns on a figure (the sculpting tool's phase 4; the patterns sim/clothPattern.js, the
 * drape sim/clothDrape.js): his garments from his looks (`looks.cloth`) drawn over his bare body.
 *  - **The body under them**: the bare anatomical body (operator/rig.js loadAnatAssets, made once in
 *    workers when the first clothed man is seen, or ahead with the scene's figures: prefetchAnat; till
 *    then, and for whoever has no pattern, his old clothes painted on the soldier's body): his person's
 *    meshes (`fig.A`) swapped for the bare ones near the camera; his far ('low') meshes keep the old
 *    painted clothes, and past the detail distance (render/people.js level 1) his loose garments (LOOSE:
 *    a robe, a coat, a cloak, a hood…) stay on over them, baked, so a robe is a robe at any distance a
 *    full figure is drawn (it was the outfit's low-poly cone); the close-fitting ones are not drawn there.
 *  - **The baked drape** (most of the time): each garment draped once per design (his clothes and his
 *    build: cached, shared by every figure of the same) and skinned to his skeleton as his body is
 *    (bound with his body's inverses, so phase 1's bone maps carry it). Nothing runs per frame for it.
 *    Draped in a worker (sim/clothDrape.worker.js; PLAN3 GI, ENG-81: 0.3–16 s a design on the main thread
 *    stood the view still after a group was placed): till it is in, he wears his old painted clothes; on
 *    this thread where there are no workers (node, the tests) or the worker fails.
 *  - **Live close up** (quality.js `cloth`, `clothNear`; sim/clothDrape.js clothLod): the panels marked
 *    live (a skirt, a cape, a coat's tails, a scarf's end) simulated on the CPU against capsules of his
 *    posed limbs, with the wind (render/furShade.js FUR_WIND) and his motion; drawn by a plain mesh
 *    in the skinned one's place. Ultra 8 iterations twice a frame within 10 m, high 5 within 7 m,
 *    medium 3 within 4 m, low and lowest never.
 *  - **Kit over cloth**: his plate carrier pushed out round his torso by what he wears under it
 *    (kitCap), his pack back by as much; the clothes under the carrier held to their own thickness
 *    (the drape's kit cap).
 *  - **The weather** (phase 5's hooks): each garment reads his weather masks (sculptLayers.js
 *    skinMasks) over the regions it covers: wet darkens, glosses, makes it heavier and clinging to
 *    him (pulled in towards his skin); snow lies white on what faces up.
 *  - **Gloves**: his gloved hands (the soldier's), not a mesh of their own.
 *  - **Pulled at** (the Rig's ✋ Pull the cloth: setPull, grab, drag, letGo): every garment live close
 *    up (all but its pinned edges and the shoes), a vertex held by the mouse and the cloth round it
 *    following, tethered to his skin; let go, it falls back.
 *
 *   attachCloth(fig, looks, loadAnat) → fig.cloth (a ClothRig) or null
 *   prefetchAnat(loadAnat), anatReady()  the bare body sculpted ahead (the scene's figures loading)
 *   clothMaterial(g)          a garment's material (its colour, print, weave; wet and snow)
 *   drapedPiece(fig, g, opts) a single garment draped and skinned on a figure (a period outfit's apron,
 *                             a knight's tabard: operator/rig.js buildOutfit), cached by its design
 *   CLOTH_STATS               what was built (for the cost scripts)
 */

/** (the drapes shared by every figure of the same clothes and build: a few designs kept) */
const DRAPES = new Map();
const DRAPES_MAX = 12;
export const CLOTH_STATS = { drapes: 0, drapeMs: 0, inWorker: 0, workerMs: 0 };
/** The drape worker (sim/clothDrape.worker.js), where there are workers; off: on this thread (the tests set it). */
export const DRAPE_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('../sim/clothDrape.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers, ui/workers.js; two at most, each keeps the body's field it sampled; not the scene's: a drape is kept by design)
workers.kind('drape', { make: () => DRAPE_WORKER.make(), on: () => DRAPE_WORKER.on, max: 2, perWorker: 1, scene: false });
/** (the drapes being made in a worker: key → the callbacks waiting for it) */
const PENDING = new Map();
/**
 * The drapes of these clothes on this build: taken from the cache, or made. With ready (a function), where
 * there are workers, made in one and null returned: ready() is called when they are in (or made here, if the
 * worker fails). Without it, or with no worker, made on this thread.
 */
function drapesFor(cloth, L, kit, ready = null) {
  const key = clothKey(cloth) + '|' + (L ? layersKey(L) : 'avg') + (kit ? '|kit' : '');
  if (DRAPES.has(key)) {
    const v = DRAPES.get(key);
    DRAPES.delete(key);
    DRAPES.set(key, v);
    return v;
  }
  if (ready) {
    const P = PENDING.get(key);
    if (P) {
      P.push(ready);
      return null;
    }
    const waiting = [ready];
    const call = () => {
      PENDING.delete(key);
      for (const f of waiting) f();
    };
    const id = workers.send('drape', { cloth, L, kit: !!kit }, [], {
      done: (r) => {
        CLOTH_STATS.inWorker++;
        CLOTH_STATS.workerMs += r.ms ?? 0;
        keep(key, r.D);
        call();
      },
      // (the worker failed or could not take it: made here, a moment later; cancelled (the page hidden): asked again)
      fail: (err) => (err?.cancelled ? call() : setTimeout(() => (drapesFor(cloth, L, kit), call()), 0)),
    });
    if (id) {
      PENDING.set(key, waiting);
      return null;
    }
  }
  const t0 = performance.now();
  const D = drapeCloth(cloth, { L, kit });
  CLOTH_STATS.drapes++;
  CLOTH_STATS.drapeMs += performance.now() - t0;
  return keep(key, D);
}
/** A design's drapes into the cache (the oldest let go past DRAPES_MAX). */
function keep(key, D) {
  const v = { key, D, geo: new Map() };
  DRAPES.set(key, v);
  if (DRAPES.size > DRAPES_MAX) {
    const [k0, v0] = DRAPES.entries().next().value;
    DRAPES.delete(k0);
    for (const g of v0.geo.values()) g.dispose();
  }
  return v;
}
/** Forget the drapes (a test, a scene change). */
export function clearDrapes() {
  for (const v of DRAPES.values()) for (const g of v.geo.values()) g.dispose();
  DRAPES.clear();
}
/** Whether drapes are being made in a worker now (how many designs). */
export const drapesPending = () => PENDING.size;

/** A drape's geometry, skinned for a skeleton of these bones (its indices mapped by name). */
function drapeGeometry(D, skel) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(D.nrm, 3));
  const map = BONE_NAMES.map((n) => Math.max(0, skel.bones.findIndex((b) => b.name === n)));
  const si = new Uint16Array(D.n * 4);
  for (let i = 0; i < si.length; i++) si[i] = map[D.si[i]];
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(D.sw, 4));
  // (its pattern's place (m), how far it is from his skin, how live)
  const cl = new Float32Array(D.n * 4);
  for (let i = 0; i < D.n; i++) {
    cl[i * 4] = D.uv[i * 2] ?? 0;
    cl[i * 4 + 1] = D.uv[i * 2 + 1] ?? 0;
    cl[i * 4 + 2] = D.depth[i];
    cl[i * 4 + 3] = D.live[i];
  }
  g.setAttribute('aCl', new THREE.BufferAttribute(cl, 4));
  weatherAttributes(g, D);
  g.setIndex(new THREE.BufferAttribute(D.idx, 1));
  g.computeBoundingSphere();
  g.userData.drape = D;
  return g;
}

/**
 * The weather's region of a point of his clothes (sculptLayers.js WX_REGIONS' index) by the bone that
 * carries it most and where it is in the bind pose (the torso's front or back, chest or belly).
 */
export function wxRegionOf(bone, p) {
  const back = p[2] < -0.02;
  switch (bone) {
    case 'head': return 0;
    case 'neck': return 1;
    case 'chest': return back ? 4 : p[1] > 1.16 ? 2 : 3;
    case 'spine': return back ? 4 : p[1] > 1.18 ? 2 : 3;
    case 'hips': case 'root': return back ? 5 : 3;
    case 'upperArmL': return 6;
    case 'upperArmR': return 7;
    case 'foreArmL': return 8;
    case 'foreArmR': return 9;
    case 'handL': return 10;
    case 'handR': return 11;
    case 'thighL': return 12;
    case 'thighR': return 13;
    case 'shinL': return 14;
    case 'shinR': return 15;
    case 'footL': return 16;
    case 'footR': return 17;
    default: return p[1] > 1.16 ? 2 : p[1] > 0.9 ? 3 : p[1] > 0.45 ? (p[0] >= 0 ? 12 : 13) : p[1] > 0.1 ? (p[0] >= 0 ? 14 : 15) : p[0] >= 0 ? 16 : 17;
  }
}
/** Each vertex's weather region (aWxR) and its bind-pose place (aBind: the water line, the sweat's patches, the mud's noise). */
function weatherAttributes(g, D) {
  const r = new Float32Array(D.n);
  for (let i = 0; i < D.n; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (D.sw[i * 4 + k] > D.sw[i * 4 + best]) best = k;
    r[i] = wxRegionOf(BONE_NAMES[D.si[i * 4 + best]], [D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]]);
  }
  g.setAttribute('aWxR', new THREE.BufferAttribute(r, 1));
  g.setAttribute('aBind', g.attributes.position);
}

const hexRGB = (h) => {
  const v = parseInt(String(h ?? '#888888').slice(1), 16) || 0;
  return new THREE.Color(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255).convertSRGBToLinear();
};
/**
 * A garment's material: a MeshStandardMaterial (its colour, the material's roughness and sheen) with
 * its print drawn by the pattern's own coordinates (stripes, check, camo, dots, herringbone: they
 * follow the cut, not the world), a weave, wet (darker, glossier, clinging), snow on what faces up.
 * userData.cloth: its uniforms (uCol2, uPrint, uWx (wet, snow, regions on), uOff; uWxR, uWxE: his
 * weather masks and their extras, the figure's own arrays, read per region of each vertex (aWxR):
 * wet to the water line, mud in the ground's colour drying paler, sweat's dark patches on the back,
 * the chest's middle and the armpits, snow on what faces up).
 */
export function clothMaterial(g) {
  const M = CLOTH_MATERIALS[g.mat] ?? CLOTH_MATERIALS.cotton;
  const mat = new THREE.MeshStandardMaterial({ color: hexRGB(g.col), roughness: M.rough, metalness: 0, side: THREE.DoubleSide });
  if (mat.sheen !== undefined && M.sheen) (mat.sheenColor = hexRGB(g.col).multiplyScalar(0.6)), (mat.sheenRoughness = 0.6);
  const U = { uCol2: { value: hexRGB(g.col2) }, uPrint: { value: Math.max(0, PRINTS.indexOf(g.print)) }, uWx: { value: new THREE.Vector3(0, 0, 0) }, uWxR: { value: new Float32Array(72) }, uWxE: { value: new Float32Array(8) }, uOff: { value: (g.thick ?? 1) / 2000 + 0.002 }, uWeave: { value: g.mat === 'leather' ? 0 : g.mat === 'denim' || g.mat === 'canvas' ? 2 : 1 } };
  mat.userData.cloth = U;
  patchShader(mat, 'clothFigure:157', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCl;\nattribute vec3 aBind;\nattribute float aWxR;\nvarying vec4 vCl;\nvarying vec3 vBP;\nflat varying float vWxR;\nvarying float vUp;\nuniform vec3 uWx;\nuniform float uOff;')
      // (wet: clinging, pulled in towards his skin by what stood off it)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position) - normal * (uWx.x * clamp(aCl.z - uOff, 0., .025) * .7);\nvCl = aCl;vBP = aBind;vWxR = aWxR;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vCl;varying vec3 vBP;flat varying float vWxR;varying float vUp;uniform vec3 uCol2;uniform float uPrint;uniform vec3 uWx;uniform float uWeave;uniform vec4 uWxR[18];uniform vec4 uWxE[2];vec4 clW;
float clH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float clN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(clH(i),clH(i+vec2(1,0)),f.x),mix(clH(i+vec2(0,1)),clH(i+vec2(1,1)),f.x),f.y);}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 {vec2 q=vCl.xy;float m=0.;int pr=int(uPrint+.5);
  if(pr==1)m=step(.5,fract(q.y*14.));
  else if(pr==2)m=max(step(.5,fract(q.x*10.)),step(.5,fract(q.y*10.)))*.6+step(.5,fract(q.x*10.))*step(.5,fract(q.y*10.))*.4;
  else if(pr==3){float n=clN(q*9.)*.6+clN(q*23.+3.)*.4;m=smoothstep(.48,.52,n)+smoothstep(.62,.66,clN(q*14.+7.))*.6;m=min(m,1.);}
  else if(pr==4){vec2 c=fract(q*16.)-.5;m=1.-smoothstep(.18,.24,length(c));}
  else if(pr==5){float b=fract(q.x*18.);float z=fract(q.y*36.+(b<.5?b:1.-b)*2.);m=step(.5,z)*.5;}
  else if(pr==6){m=max(step(abs(q.x),.032)*step(.1,q.y)*step(q.y,.72),step(abs(q.y-.3),.032)*step(abs(q.x),.13));}
  diffuseColor.rgb=mix(diffuseColor.rgb,uCol2,m);
  // the weave: threads across and down, finely
  float w=uWeave>1.5?abs(sin((q.x+q.y)*1400.))*.06:uWeave>.5?(abs(sin(q.x*1800.))+abs(sin(q.y*1800.)))*.025:0.;
  diffuseColor.rgb*=1.-w+.04*(clN(q*120.)-.5);
  // the weather: his masks by the region under this point (phase 5: sim/bodyWeather.js), or the garment's most
  clW=vec4(uWx.x,0.,uWx.y,0.);
  if(uWx.z>.5){clW=uWxR[int(vWxR+.5)];
   // wet to the water line's mark
   if(uWxE[1].y>0.)clW.x=max(clW.x,uWxE[1].y*(1.-smoothstep(uWxE[1].x-.025,uWxE[1].x+.012,vBP.y+.01*clN(vBP.xz*40.))));}
  vec2 bq=vec2(vBP.x+vBP.z*.7,vBP.y);
  // sweat: dark patches spreading from the back's middle, the chest's middle and the armpits
  if(clW.w>0.){float ax=abs(vBP.x);
   float pit=1.-smoothstep(.0,.07,length(vec2(ax-.17,(vBP.y-1.3)*.8)));
   float bk=step(vBP.z,-.02)*(1.-smoothstep(.04,.2,ax))*smoothstep(.95,1.1,vBP.y)*(1.-smoothstep(1.4,1.48,vBP.y));
   float ch=step(-.02,vBP.z)*(1.-smoothstep(.02,.09,ax))*smoothstep(1.12,1.2,vBP.y)*(1.-smoothstep(1.38,1.44,vBP.y));
   float pt=max(max(pit,bk),ch)*(.75+.5*clN(bq*30.));pt=smoothstep(1.-clW.w,1.15-clW.w*.9,pt);
   diffuseColor.rgb*=1.-.33*pt;clW.x=max(clW.x,pt*.6);}
  // wet: darker
  diffuseColor.rgb*=1.-.45*clW.x;
  // mud: blotches in the ground's colour (uWxE[0]), paler as it dries
  if(clW.y>0.){float mn=clN(bq*20.)*.6+clN(bq*55.+5.)*.4;float mf=smoothstep(.35,.75,clW.y*(.55+.9*mn));
   vec3 mc=uWxE[0].x+uWxE[0].y+uWxE[0].z>0.?pow(uWxE[0].rgb,vec3(2.2)):vec3(.15,.1,.06);float dr=uWxE[0].w;
   mc=mix(mc*.72,mc*1.4,dr);diffuseColor.rgb=mix(diffuseColor.rgb,mc*(.85+.3*mn),mf);clW.x=max(clW.x,mf*(1.-dr)*.7);}
  // snow on what faces up
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.94,.97),clW.z*smoothstep(.25,.75,vUp));}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor*=1.-.55*clW.x;');
  });
  mat.customProgramCacheKey = () => 'cloth-v2';
  return mat;
}

/** Each weather region's lowest point (m over his soles: sim/bodyWeather.js REGION_GEO), for the water line's weight. */
const WX_LO = REGION_GEO.map((g) => g.lo);
/** The weather's regions (sculptLayers.js WX_REGIONS) a part of the body covers. */
const PART_WX = { torso: [2, 3, 4, 5], neck: [1], head: [0], armL: [6, 8], armR: [7, 9], legL: [12, 14], legR: [13, 15], feet: [16, 17] };

const IDENT = new THREE.Matrix4();
const EMPTY = (() => {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['skinIndex', 4], ['skinWeight', 4], ['aId', 1], ['aUV', 2], ['aAO', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(0), n));
  g.setIndex([]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.01);
  return g;
})();
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _hp = new THREE.Vector3();
/** (the anatomical body for whoever wears patterns: loaded once, shared) */
let ANAT = null, ANAT_P = null;
/**
 * The garments that make his silhouette (a robe, a coat, a cloak, a hood, a skirt, a tabard, an apron, a smock): past the
 * detail distance (render/people.js level 1) these stay on, baked, over his old painted low meshes; the close-fitting
 * ones (a shirt, trousers, boots) are what the painted clothes already show there (each another draw, and its shadow's).
 */
export const LOOSE = new Set(['dress', 'coat', 'cloak', 'hood', 'skirt', 'tabard', 'apron', 'smock']);
/**
 * The bare body sculpted ahead (render/enemies.js: a scene whose people wear clothes by patterns starts it with
 * the soldier's, so the garments are on when the figures come in: PLAN3 ED); → Promise. ready(): whether it is in.
 */
export function prefetchAnat(loadAnat, lod = 'game') {
  if (!ANAT_P && loadAnat) {
    ANAT_P = Promise.resolve(loadAnat({ lod, sync: typeof Worker === 'undefined' })).then((A) => (ANAT = A));
  }
  return ANAT_P;
}
export const anatReady = () => !!ANAT;

/**
 * A figure's clothes by patterns (fig.cloth). set(looks.cloth, body), update(dt) each frame (after
 * the pose), seen(camera), dispose(); stats().
 */
export class ClothRig {
  constructor(fig, loadAnat = null) {
    this.fig = fig;
    this.loadAnat = loadAnat;
    this.cloth = null;
    this.items = []; // { g, D, mesh (skinned), liveMesh, sim, mat, wx }
    this.key = '';
    this.mode = 'painted';
    this.eye = null;
    this.force = null; // a fixed distance (the Rig's close-ups, a test)
    this.gloves = false;
    this.kit = 0; // m: how far his carrier is pushed out
    this.on = true; // (the Rig's sculpt mode hides them on its Body tab)
    this.pull = false; // (the Rig's ✋ Pull the cloth: every garment live, close up)
    this.tier = null; // (a fixed rung of the cloth's ladder: the Rig's pull; else the quality's)
    this.grabbed = null;
  }
  /** Every garment live close up, to be pulled at (the Rig), or back to the quality's ladder. */
  setPull(on) {
    on = !!on;
    if (on === this.pull) return this;
    this.letGo();
    this.pull = on;
    this.tier = on ? 2 : null;
    this.force = on ? 0 : null;
    for (const it of this.items) {
      if (it.liveMesh) it.liveMesh.visible = false;
      it.sim = it.cutter ?? (it.D.live.some((x) => x > 0) || (on && !it.g.shell) ? null : false);
      it.simOn = false;
    }
    this.mode = null;
    return this;
  }
  /** The live cloth nearest a world ray (o, d: [x, y, z], d unit) → a handle { it, v, t } or null. */
  grab(o, d, r = 0.06) {
    let best = null;
    for (const it of this.items) {
      if (!it.sim || !it.liveMesh?.visible) continue;
      const h = it.sim.nearest(o, d, r);
      if (h && (!best || h.t < best.t)) best = { it, v: h.v, t: h.t };
    }
    if (best) {
      const P = best.it.sim.pos;
      best.it.sim.hold(best.v, [P[best.v * 3], P[best.v * 3 + 1], P[best.v * 3 + 2]]);
      this.grabbed = best;
    }
    return best;
  }
  /** The held cloth to p (world). */
  drag(p, h = this.grabbed) {
    h?.it.sim?.hold(h.v, p);
  }
  /** Let go of what is held. */
  letGo() {
    const h = this.grabbed;
    this.grabbed = null;
    h?.it.sim?.release?.(h.v);
  }
  /** His clothes (normalized) on his build (his body's layers): drapes taken or made, meshes made. */
  set(cloth, B = null) {
    const C = normalizeCloth(cloth);
    const L = B?.layers ?? this.fig.flesh?.B?.layers ?? null;
    const armour = !!this.fig.armour && !!this.fig.lod?.find(([m, k]) => k === 'carrier' && m.visible);
    const key = C ? clothKey(C) + '|' + (L ? layersKey(L) : 'avg') + (armour ? '|kit' : '') + '|' + JSON.stringify(C.g.map((g) => [g.col, g.col2, g.print])) : '';
    if (key === this.key) return this;
    this.clear();
    this.key = key;
    this.cloth = C;
    if (!C) {
      this.bareOff();
      return this;
    }
    const gs = layered(C);
    this.gloves = gs.some((g) => g.shell === 'hands');
    // (made in a worker: his old painted clothes till then, then set again if he still wants these)
    const V = drapesFor(C, L, armour, () => {
      if (this.key !== key || this.items.length) return;
      this.key = '';
      this.set(C, B);
    });
    if (!V) {
      this.bareOff();
      return this;
    }
    this.kit = armour ? Math.max(0, kitCap(gs) - 0.008) : 0;
    gs.forEach((g, i) => {
      const D = V.D[i];
      if (!D) return;
      let geo = V.geo.get(i);
      if (!geo) V.geo.set(i, (geo = drapeGeometry(D, this.fig.skel)));
      const mat = clothMaterial(g);
      const m = new THREE.SkinnedMesh(geo, mat);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.userData.cloth = g.t;
      m.name = 'cloth:' + g.t;
      this.person()?.add(m);
      m.bind(this.fig.skel, IDENT);
      const parts = new Set(g.shell ? ['feet'] : g.panels.map((p) => p.part));
      const wx = [...new Set([...parts].flatMap((p) => PART_WX[p] ?? []))];
      this.items.push({ g, D, mesh: m, liveMesh: null, sim: D.live.some((x) => x > 0) || (this.pull && !g.shell) ? null : false, mat, wx });
    });
    this.bareOn();
    this.mode = null;
    this.update(0);
    return this;
  }
  person() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0]?.parent ?? null;
  }
  /** The bare body under his clothes (once it is made: until then his old ones). */
  bareOn() {
    const fig = this.fig;
    if (!this.items.length) return;
    if (!ANAT) {
      if (!ANAT_P && this.loadAnat) prefetchAnat(this.loadAnat, fig.A?.lod ?? 'game');
      ANAT_P?.then(() => this.items.length && this.bareOn());
      return;
    }
    const A0 = fig.A.clothBase ?? fig.A;
    // (far, his low meshes: his old painted ones, the loose garments over them: update)
    fig.A = { ...A0, person: [ANAT[0], EMPTY, ANAT[2], this.gloves ? A0.person[3] : ANAT[3]], clothBase: A0 };
    this.retake();
  }
  bareOff() {
    const fig = this.fig;
    if (!fig.A?.clothBase) return;
    fig.A = fig.A.clothBase;
    this.retake();
  }
  /** His meshes taken again from fig.A (the bare body or his old one), his flesh baked on them. */
  retake() {
    const fig = this.fig;
    const src = fig.detail || !fig.A.lo ? fig.A : fig.A.lo;
    // (not while the Rig's sculpt mode has his live meshes: it puts fig.A's back when it closes)
    if (!fig.fleshLive) for (const [m, k, i] of fig.lod ?? []) if (k === 'person') m.geometry = i < 0 ? src[k] : src[k][i];
    if (fig.flesh && fig.flesh.key !== 'live') {
      const B = fig.flesh.B;
      fig.flesh = null;
      fleshFigure(fig, B);
    }
    fig.hair?.rebuild?.();
    this.carrier(true);
    this.mode = null;
  }
  /** Whether he is drawn bare under his garments now. */
  get bare() {
    return !!this.fig.A?.clothBase;
  }
  /** His carrier pushed out round his torso (and his pack back) by what he wears under it. */
  carrier(force = false) {
    const fig = this.fig;
    const c = fig.lod?.find(([, k]) => k === 'carrier')?.[0];
    if (!c) return;
    const want = this.bare && this.on && fig.detail ? this.kit : 0;
    const base = c.geometry.userData.clothBase ?? c.geometry;
    if (!force && (c.geometry.userData.clothKit ?? 0) === want && (c.geometry.userData.clothBase ?? c.geometry) === base) return;
    c.geometry = want > 0 ? inflated(base, want) : base;
    const pack = fig.parts?.pack;
    if (pack) {
      pack.userData.clothZ ??= pack.position.z;
      pack.position.z = pack.userData.clothZ - want;
    }
  }
  clear() {
    this.grabbed = null;
    for (const it of this.items) {
      it.mesh.parent?.remove(it.mesh);
      it.liveMesh?.parent?.remove(it.liveMesh);
      it.liveMesh?.geometry.dispose();
      it.mat.dispose();
    }
    this.items = [];
    this.cloth = null;
  }
  dispose() {
    this.clear();
    this.key = '';
    this.kit = 0;
    this.bareOff();
    this.carrier(true);
  }
  seen(cam) {
    (this.eye ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld);
  }
  distance() {
    if (this.force != null) return this.force;
    const b = this.fig.bones?.chest;
    if (!b) return 0;
    b.getWorldPosition(_hp);
    if (this.eye) return LOD.equivalentDistance ? LOD.equivalentDistance(_hp.distanceTo(this.eye)) : _hp.distanceTo(this.eye);
    if (LOD.cam) return Math.hypot(_hp.x - LOD.cam[0], _hp.y - LOD.cam[1], _hp.z - LOD.cam[2]);
    return 0;
  }
  /** Each frame: painted (far), baked or live; the live cloth stepped; the weather on each garment. */
  update(dt) {
    if (!this.items.length) return;
    const fig = this.fig;
    const bare = this.bare;
    // (his meshes put back by someone else while he is bare (the sculpt mode closing, a bake): taken again)
    if (bare && fig.detail && !fig.fleshLive) {
      const legs = (this.legs ??= fig.lod?.find(([, k, i]) => k === 'person' && i === 1)?.[0]);
      if (legs && legs.geometry !== fig.A.person[1]) this.retake();
    }
    // not yet bare: his old painted clothes, no garments; far (his low meshes, render/people.js level 1): the painted
    // clothes and his loose garments baked over them ('far': a robe stays a robe, it was the outfit's low-poly cone)
    // (capped by his rung of the ladder, render/people.js rungAllows: simulated at the close rung only, skinned past it)
    const L = clothLod(this.tier ?? Math.min(LIVE.cloth ?? 1, fig.rungAllows?.cloth ?? 3), this.distance(), LIVE.clothNear ?? 4);
    const mode = !bare || !this.on ? 'painted' : !fig.detail ? (this.items.some((it) => LOOSE.has(it.g.t)) ? 'far' : 'painted') : L.mode;
    if (mode !== this.mode) {
      this.mode = mode;
      for (const it of this.items) {
        it.mesh.visible = mode === 'baked' || (mode === 'far' && LOOSE.has(it.g.t)) || (mode === 'live' && !it.liveMesh?.visible);
        it.mesh.castShadow = mode !== 'far'; // (far off: the painted body's shadow is his, the robe's skirt a draw more for little)
        if (it.liveMesh) it.liveMesh.visible = false;
        if (mode !== 'live' && it.simOn) it.simOn = false;
      }
      this.carrier();
      // (what he is deployed as: its cloth-like pieces, a robe's cone, a sash, give way to the garments near; far, they are his silhouette)
      const P = fig.outfitParts?.[fig.outfitKey];
      if (P) for (const m of P) if (m.userData?.clothLike) m.visible = mode === 'painted';
    }
    const W = fig.mat?.userData?.uWx?.value, WE = fig.mat?.userData?.uWxE?.value;
    for (const it of this.items) {
      // the weather over the regions it covers (the most of each: its weight and cling), and his masks
      // themselves read per region of each point (the figure's own arrays: nothing copied)
      if (W) {
        let wet = 0, snow = 0;
        for (const r of it.wx) (wet = Math.max(wet, W[r * 4])), (snow = Math.max(snow, W[r * 4 + 2]));
        // (wading: the water line over what it covers)
        if (WE && WE[5] > 0) for (const r of it.wx) if (WX_LO[r] < WE[4]) wet = Math.max(wet, WE[5] * Math.min(1, (WE[4] - WX_LO[r]) / 0.3));
        const C = it.mat.userData.cloth;
        C.uWx.value.set(wet, snow, 1);
        C.uWxR.value = W;
        if (WE) C.uWxE.value = WE;
        it.wet = wet;
      }
      if (mode === 'live' && it.sim !== false && dt > 0) this.stepLive(it, dt, L);
    }
  }
  /** A garment's live cloth for this frame: its skinned place on the CPU, the simulation, drawn by its plain mesh. */
  stepLive(it, dt, L) {
    const fig = this.fig;
    const D = it.D;
    if (!it.sim) it.sim = it.cutter ?? new LiveCloth(D, { all: this.pull && !it.g.shell }); // (one that a blade has already been through: sim/clothCut.js)
    if (!it.liveMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
      g.setAttribute('aCl', it.mesh.geometry.attributes.aCl);
      // (the weather read by the bind pose's place and region, as the baked drape's)
      if (it.mesh.geometry.attributes.aWxR) g.setAttribute('aWxR', it.mesh.geometry.attributes.aWxR);
      if (it.mesh.geometry.attributes.aBind) g.setAttribute('aBind', it.mesh.geometry.attributes.aBind);
      g.setIndex(it.mesh.geometry.index); // (the drape's, or what a blade left of it: applyClothCuts)
      const m = new THREE.Mesh(g, it.mat);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.userData.cloth = it.g.t;
      m.matrixAutoUpdate = false;
      it.mesh.parent.add(m);
      it.liveMesh = m;
      it.skinned = new Float32Array(D.n * 3);
    }
    fig.skel.update();
    const bm = fig.skel.boneMatrices;
    // his skin's place for every vertex (world): the skinned mesh's own sum
    const S = it.skinned, P = D.pos, si = it.mesh.geometry.attributes.skinIndex.array, sw = D.sw;
    for (let i = 0; i < D.n; i++) {
      let x = 0, y = 0, z = 0;
      const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
      for (let k = 0; k < 4; k++) {
        const w = sw[i * 4 + k];
        if (w <= 0) continue;
        const o = si[i * 4 + k] * 16;
        x += w * (bm[o] * px + bm[o + 4] * py + bm[o + 8] * pz + bm[o + 12]);
        y += w * (bm[o + 1] * px + bm[o + 5] * py + bm[o + 9] * pz + bm[o + 13]);
        z += w * (bm[o + 2] * px + bm[o + 6] * py + bm[o + 10] * pz + bm[o + 14]);
      }
      S[i * 3] = x;
      S[i * 3 + 1] = y;
      S[i * 3 + 2] = z;
    }
    // his limbs' capsules where they are now (the bind pose's through the bones' matrices)
    const caps = (this.caps ??= bodyCapsules(fig.flesh?.B?.layers ?? null).map((c) => ({ ...c, bi: fig.skel.bones.findIndex((b) => b.name === c.bone), A: c.a, B: c.b, a: [0, 0, 0], b: [0, 0, 0] })));
    for (const c of caps) {
      if (c.bi < 0) continue;
      _m.fromArray(bm, c.bi * 16);
      _v.fromArray(c.A).applyMatrix4(_m).toArray(c.a);
      _v.fromArray(c.B).applyMatrix4(_m).toArray(c.b);
    }
    // (the wind at him: his own (render/bodyWeatherFx.js, sheltered or gusting where he is), else the view's)
    const Wd = fig.windLocal ?? FUR_WIND.value;
    const pos = it.sim.step(dt, S, caps, [Wd.x, Wd.y, Wd.z, Wd.w], { iters: L.iters, sub: L.sub, mat: CLOTH_MATERIALS[it.g.mat], wet: it.wet ?? 0 });
    // into the mesh's space (its parent's), its normals
    const m = it.liveMesh;
    _inv.copy(m.parent.matrixWorld).invert();
    const pa = m.geometry.attributes.position;
    const e = _inv.elements;
    for (let i = 0; i < D.n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      pa.array[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pa.array[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pa.array[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    pa.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.matrix.identity();
    m.updateMatrixWorld(true);
    m.visible = true;
    it.mesh.visible = false;
    it.simOn = true;
  }
  /** What is drawn now: { mode, garments, live (simulated garments), verts, bare }. */
  stats() {
    return {
      mode: this.mode,
      garments: this.items.length,
      live: this.items.filter((it) => it.liveMesh?.visible).length,
      verts: this.items.reduce((s, it) => s + it.D.n, 0),
      bare: this.bare,
      kit: this.kit,
    };
  }
}

/** A carrier's geometry pushed out from his torso's axis by k (m), cached per base. */
const INFL = new WeakMap();
function inflated(base, k) {
  let M = INFL.get(base);
  if (!M) INFL.set(base, (M = new Map()));
  const kk = Math.round(k * 1000);
  if (M.has(kk)) return M.get(kk);
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(base.attributes)) if (n !== 'position') g.setAttribute(n, a);
  const P = base.attributes.position.array.slice();
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], z = P[i + 2] + 0.005;
    const r = Math.hypot(x, z) || 1;
    P[i] += (x / r) * (kk / 1000);
    P[i + 2] += (z / r) * (kk / 1000);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(base.index);
  g.boundingSphere = base.boundingSphere?.clone() ?? null;
  g.userData = { ...base.userData, clothBase: base, clothKit: kk / 1000 };
  M.set(kk, g);
  return g;
}

/**
 * His clothes by patterns from his looks (fig.cloth): null when he has none (his old painted clothes,
 * as ever). loadAnat: operator/rig.js loadAnatAssets (the bare body under them).
 */
export function attachCloth(fig, looks, loadAnat = null) {
  const C = normalizeCloth(looks?.cloth ?? null);
  if (!C || !fig.skel) {
    fig.cloth?.dispose();
    fig.cloth = null;
    return null;
  }
  const R = fig.cloth ?? new ClothRig(fig, loadAnat);
  R.loadAnat ??= loadAnat;
  R.set(C, fig.flesh?.B ?? null);
  fig.cloth = R;
  const body = fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0];
  if (body && !body.userData.clothHook) {
    const prev = body.onBeforeRender;
    body.onBeforeRender = function (r, s, cam, ...rest) {
      prev?.call(this, r, s, cam, ...rest);
      fig.cloth?.seen(cam);
    };
    body.userData.clothHook = true;
  }
  return R;
}

/** (single pieces draped once per design: a period outfit's apron or skirt, a knight's tabard) */
const PIECES = new Map();
/**
 * A garment draped on its own and skinned on this figure (a SkinnedMesh with its material), over
 * whatever the figure wears (opts.off: m out from the bare skin; opts.extra: p → distance of what it
 * hangs over, a breastplate).
 */
export function drapedPiece(fig, g, opts = {}) {
  const key = garmentKey(g) + '|' + (opts.off ?? '') + '|' + (opts.tag ?? '');
  let D = PIECES.get(key);
  if (!D) PIECES.set(key, (D = drapeGarment(g, { off: opts.off, extra: opts.extra, h: opts.h ?? 0.03, steps: opts.steps ?? 60 })));
  if (!fig.skel) {
    // (a figure with no skeleton: a stand-in of the tests; the drape as it hangs, on his hips)
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
    g2.setIndex(new THREE.BufferAttribute(D.idx, 1));
    const m = new THREE.Mesh(g2, clothMaterial(g));
    m.userData.cloth = g.t;
    (fig.bones?.hips ?? fig.group)?.add(m);
    return m;
  }
  // (every operator figure has the same bones in the same order: one geometry per piece)
  const geo = (D.geo ??= drapeGeometry(D, fig.skel));
  const m = new THREE.SkinnedMesh(geo, clothMaterial(g));
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  m.userData.cloth = g.t;
  m.name = 'cloth:' + g.t;
  (fig.group.children.find((c) => c.name === 'person') ?? fig.group).add(m);
  m.bind(fig.skel, IDENT);
  return m;
}

/** A geometry of its own for a mesh whose garment has been cut: the drape's attributes shared, its own index (the triangles left). */
function cutGeometry(geo, index) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
  g.setIndex(index);
  g.boundingSphere = geo.boundingSphere;
  g.boundingBox = geo.boundingBox;
  g.userData.drape = geo.userData.drape;
  g.userData.cut = true;
  return g;
}
/**
 * The blade strokes that landed on a man taken into his clothes (PLAN3 EX; e.clothCuts: strokes in his
 * own frame, the garments' bind frame, from sim/clothCut.js bladeStroke; e.clothCutN counts them): each
 * garment by a pattern he wears (fig.cloth's: shirt, coat, cloak, skirt) and each draped piece on him (a
 * kit's cloak or mantle, a tabard, an apron: drapedPiece) loses the triangles the stroke passed through,
 * and its live net (sim/clothDrape.js LiveCloth, a net of the one line simulation) the edges it crossed:
 * the cloth either side of the gash hangs and moves free. → how many garments were cut.
 */
export function applyClothCuts(fig, e) {
  const n = e.clothCutN ?? 0, had = fig.clothCutN ?? 0;
  if (n === had) return 0;
  fig.clothCutN = n;
  const fresh = (e.clothCuts ?? []).slice(-Math.max(0, n - had));
  let cut = 0;
  for (const S of fresh) {
    for (const it of fig.cloth?.items ?? []) {
      if (!it.D?.idx) continue;
      const L = (it.cutter ??= it.sim || new LiveCloth(it.D));
      if (!L.cut(S.a0, S.b0, S.a1, S.b1, it.D.pos)) continue;
      const index = new THREE.BufferAttribute(Uint32Array.from(L.index()), 1);
      it.mesh.geometry = it.mesh.geometry.userData.cut ? (it.mesh.geometry.setIndex(index), it.mesh.geometry) : cutGeometry(it.mesh.geometry, index);
      it.liveMesh?.geometry.setIndex(index);
      // (its live net is the one that was cut)
      if (!it.sim && it.sim !== false) it.sim = L;
      cut++;
    }
    // the draped pieces on him: a kit's cloak, a tabard, an apron
    fig.group?.traverse?.((m) => {
      const D = m.geometry?.userData?.drape;
      if (!m.isSkinnedMesh || !D?.idx || !m.userData.cloth || fig.cloth?.items?.some((it) => it.mesh === m || it.liveMesh === m)) return;
      const L = (m.userData.cutter ??= new LiveCloth(D));
      if (!L.cut(S.a0, S.b0, S.a1, S.b1, D.pos)) return;
      const index = new THREE.BufferAttribute(Uint32Array.from(L.index()), 1);
      m.geometry = m.geometry.userData.cut ? (m.geometry.setIndex(index), m.geometry) : cutGeometry(m.geometry, index);
      cut++;
    });
  }
  fig.clothCutGarments = (fig.clothCutGarments ?? 0) + cut;
  return cut;
}
