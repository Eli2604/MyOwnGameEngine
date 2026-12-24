import * as THREE from 'three';
import { WATER_GLSL, WATER_SURFACE_GLSL, WAKE_GLSL } from './waterOptics.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { PUDDLE } from '../sim/rainPuddles.js';
import { RUNOFF } from '../sim/runoff.js';
import { PuddleWaves, PUDDLE_WAVES_GLSL } from './puddleWaves.js';
import { LIVE } from './quality.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic } from './culling.js';
import SHEET from '../files/rules/waterSheet.json' with { type: 'json' };

const MAX = 80000;
// s the depth drawn takes to fall to 1/e of what it was (RainPuddleRenderer.update)
const SHOWN_FALL = 4;

/**
 * The rain water standing on the ground (sim/rainPuddles.js): a still sheet over each column with
 * water on it, the scene mirrored in it where it lies at the mirror's level (render/waterMirror.js),
 * else the sky, by the Fresnel equations (2 % looking down, a mirror at a glancing look); the
 * ground seen through the rest (a few centimetres of water bend it by less than a pixel: the ground
 * drawn under it is that), the sun's glint, the rain's rings on it; shallow ones fading out at
 * their edges into wet ground. Where it runs (sim/runoff.js, PLAN3 CX): ripples and streaks of
 * foam carried along at its speed, the faster the rougher; brown and opaque with the earth a
 * mudflow carries. The rain's rings near the eye are waves (render/puddleWaves.js): they run out,
 * reflect off the puddle's edge and die out in its shallows; further off drawn as rings, fading out
 * where it thins to its edge.
 */
export class RainPuddleRenderer {
  constructor(parent) {
    // one continuous sheet (puddleSheet): a vertex at each corner of the wet columns, shared by the
    // columns round it, its height and depth theirs averaged (it was a flat square a column, at the
    // voxel's top: run-off drew as a ladder of strips, one a terrace, a flooded plain as a checkerboard)
    const geo = new THREE.BufferGeometry();
    const V = MAX * 2;
    this.aPos = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    this.aDepth = new THREE.BufferAttribute(new Float32Array(V), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aDepth', this.aDepth);
    // (its flow: x and z speed, m/s, and the share of earth it carries)
    this.aFlow = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFlow', this.aFlow);
    // (the share of the four columns round a corner that are wet: the sheet's edge fades out over the
    // dry ring round it, not at a column's square step)
    this.aCover = new THREE.BufferAttribute(new Float32Array(V), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCover', this.aCover);
    this.aIndex = new THREE.BufferAttribute(new Uint32Array(MAX * 6), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(this.aIndex);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x141a1f, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false });
    this.waves = new PuddleWaves();
    patchShader(mat, 'rainPuddles:44', (sh) => {
      Object.assign(sh.uniforms, WATER_UNIFORMS, this.waves.out);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aDepth;\nattribute vec3 aFlow;\nattribute float aCover;\nvarying float vPD;\nvarying float vPC;\nvarying vec3 vPW;\nvarying vec3 vPF;\nvarying vec3 vPK;\n${WAKE_GLSL}`)
        // (the waves of someone running through it: sim/waterWake.js; a sheet a centimetre deep damps them
        // fast. Their slope and the blood in it read here and handed on: the fragment takes no more textures)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec2 pkW = (modelMatrix * vec4(transformed, 1.0)).xz;\nvPK = wWakeVary(pkW);\ntransformed.y += wWakeH(pkW);')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPD = aDepth;\nvPC = aCover;\nvPF = aFlow;\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vPD;\nvarying float vPC;\nvarying vec3 vPW;\nvarying vec3 vPF;\nvarying vec3 vPK;\nuniform vec3 uWSky;\nvec3 pwN;\nfloat pwFoam;\n${WATER_GLSL}\n${WATER_SURFACE_GLSL}\n${PUDDLE_WAVES_GLSL}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// a film fades into the wet ground, a puddle stands
diffuseColor.a = smoothstep(${PUDDLE.min.toFixed(4)}, 0.012, vPD) * 0.92;
// the rain's rings: near the eye the waves (render/puddleWaves.js: off the edge, dying in the
// shallows), further off drawn as rings, fading out as the water thins to its edge
vec3 pwW = pwSlope(vPW.xz);
vec2 pr = wRainRings(vPW.xz) * (1.0 - pwW.z) * smoothstep(${PUDDLE.min.toFixed(4)}, 0.008, vPD) - pwW.xy * 2.2;
pr += wShakeRipples(vPW.xz) + vPK.xy; // (and the ground's tremble: sim/shake.js; the waves of someone running through it: sim/waterWake.js)
// blood in it (sim/bloodWater.js)
diffuseColor.rgb = wBloodTint(diffuseColor.rgb, vPK.z, 2.0, vec3(1.0));
float pn = (wNoise(vPW.xz * 3.0 + uWTime * 0.3) - 0.5) * 0.04;
pwN = normalize(vec3(pr.x + pn, 1.0, pr.y - pn));
// running water: ripples carried along at its speed (two layers, half a period apart, so the
// pattern never stretches), rougher and with streaks of foam the faster it runs
float pv = length(vPF.xy);
pwFoam = 0.0;
if (pv > 0.02) {
  vec2 fd = vPF.xy / pv;
  vec2 fs = vec2(-fd.y, fd.x);
  vec2 uv = vec2(dot(vPW.xz, fd), dot(vPW.xz, fs));
  float ph = fract(uWTime * 0.5);
  float spd = min(pv, 2.5);
  vec2 o1 = vec2(-spd * ph * 2.0, 0.0), o2 = vec2(-spd * fract(ph + 0.5) * 2.0, 0.0);
  float bl = abs(ph * 2.0 - 1.0);
  float e = 0.03;
  float n1 = wNoise((uv + o1) * vec2(5.0, 11.0)), n2 = wNoise((uv + o2) * vec2(5.0, 11.0) + 7.3);
  float n1x = wNoise((uv + o1 + vec2(e, 0.0)) * vec2(5.0, 11.0)), n2x = wNoise((uv + o2 + vec2(e, 0.0)) * vec2(5.0, 11.0) + 7.3);
  float n1y = wNoise((uv + o1 + vec2(0.0, e)) * vec2(5.0, 11.0)), n2y = wNoise((uv + o2 + vec2(0.0, e)) * vec2(5.0, 11.0) + 7.3);
  float gx = mix(n1x - n1, n2x - n2, bl) / e, gy = mix(n1y - n1, n2y - n2, bl) / e;
  float amp = 0.05 * smoothstep(0.02, 0.6, pv);
  vec2 g = (fd * gx + fs * gy) * amp;
  pwN = normalize(pwN + vec3(-g.x, 0.0, -g.y));
  // (the foam in streaks drawn out along the flow, a metre long and a few centimetres across: as flecks
  // the size of the ripples a fast sheet read as gravel)
  float s1 = wNoise((uv + o1) * vec2(1.1, 9.0) + 3.1), s2 = wNoise((uv + o2) * vec2(1.1, 9.0) + 11.7);
  float streak = mix(s1, s2, bl);
  pwFoam = smoothstep(0.7, 0.95, streak) * smoothstep(0.5, 1.8, pv) * smoothstep(0.004, 0.02, vPD) * 0.8;
}
// mud: the earth it carries. Water thick with it (sim/runoff.js: a mudflow from RUNOFF.mudConc on) is muddy water,
// brown by its turbidity (below), its surface still water's: ripples, the sky in it, its foam; only near the most a flow carries
// (RUNOFF.maxConc), earth more than water, it is drawn as wet earth, opaque (the water works' surge, a fifth earth by volume, was
// drawn as earth: it read as mud or gravel)
float pm = smoothstep(1.5, 2.6, vPF.z / ${RUNOFF.mudConc.toFixed(3)});
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.23, 0.14), pm);`,
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(pwN, 0.0)).xyz);')
        .replace(
          '#include <opaque_fragment>',
          `{
  // (PLAN3 FO: the water's own look, render/waterOptics.js, as the ponds' and the sea's: a sheet a few
  // centimetres deep shows the ground through it, one half a metre deep its own colour by its depth;
  // the earth it carries is its turbidity, a mudflow drawn as wet earth. It was the ground under a
  // dark film half let through whatever its depth, and the earth's brown at a quarter's share: the
  // deep sheet of the water works' surge read as mud or gravel)
  vec3 V = normalize(cameraPosition - vPW);
  float fr = wFresnel(dot(pwN, V));
  float pt = clamp(wTurbidAt(vPD) + vPF.z / ${RUNOFF.mudConc.toFixed(3)}, 0.0, 1.0);
  vec3 pab = wAbsorb(pt);
  float psc = wScatter(pt);
  float pk = wPathIn(V);
  vec3 pT = exp(-pk * (pab + psc) * vPD);
  vec3 plit = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(1e-3));
  vec3 pDeep = wDeep(pt) * plit;
  // (the earth of a mudflow: its brown as the ground is lit, matt; not the glossy sheet's light with the sky in it)
  vec3 pEarth = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  vec3 pRefl = wReflection(vPW, pwN, uWSky * 0.9);
  // (a film darkens the ground under it a little more than its depth's absorption: the light it scatters at the ground)
  float pFilm = 0.18 * smoothstep(${PUDDLE.min.toFixed(4)}, 0.01, vPD);
  float a;
  if (wRefrOn() > 0.5 && V.y > 0.0) {
    // the ground under it (the scene drawn before the water) where the bent ray reaches it, dimmed and
    // tinted over the light's path down and back up, the water's own scattered light in front
    vec3 pTa = exp(-pk * pab * vPD);
    vec3 bed = wRefracted(vPW, pwN, V, vPD) * (1.0 - pFilm);
    vec3 body = bed * (0.6 * pT + 0.4 * pTa * exp(-0.5 * pk * psc * vPD)) + pDeep * (1.0 - pT);
    body = mix(body, pEarth, pm);
    outgoingLight = mix(body, pRefl, fr * (1.0 - 0.6 * pm));
    a = 1.0;
  } else {
    // over the ground drawn under it, as one blend: a = F + (1 - F)·body, body the share the water's
    // own colour (or the earth's) hides of it by its depth
    float body = max(max(1.0 - dot(pT, vec3(0.25, 0.5, 0.25)), pFilm), pm * 0.95);
    vec3 own = mix(pDeep, pEarth, pm);
    a = fr * (1.0 - 0.6 * pm) + (1.0 - fr * (1.0 - 0.6 * pm)) * body;
    outgoingLight = (pRefl * fr * (1.0 - 0.6 * pm) + own * (1.0 - fr * (1.0 - 0.6 * pm)) * body) / max(a, 1e-3);
  }
  outgoingLight += wGlint(pwN, V, vPW.xz, 0.0) * (1.0 - pm) / max(a, 0.05);
  // (the foam on running water: white, lit as the ground is)
  outgoingLight = mix(outgoingLight, vec3(0.85, 0.86, 0.84) * (0.35 + 0.65 * uWSky), pwFoam);
  a = max(a, pwFoam);
  // (its edge: thinning out, and fading over the dry rim round it: puddleSheet)
  diffuseColor.a = a * smoothstep(${PUDDLE.min.toFixed(4)}, 0.006, vPD) * smoothstep(0.0, 0.5, vPC);
}
#include <opaque_fragment>`,
        );
    });
    mat.customProgramCacheKey = () => 'rain-puddles-v8';
    this.mesh = new THREE.Mesh(geo, mat);
    cullDynamic(this.mesh, { pad: 0.3 }); // (the sheets written as the water runs; a wake's rise in the shader)
    this.mesh.renderOrder = 2;
    parent.add(this.mesh);
  }

  setWorld(world) {
    this.world = world;
    this.seen = -1;
    this.mesh.geometry.setDrawRange(0, 0);
    this.levels = [];
  }

  /** dt (s); renderer, eye ([x, y, z] in the world's frame): for the waves near the eye (render/puddleWaves.js). */
  update(dt, renderer = null, eye = null) {
    const P = this.world?.puddles;
    const geo = this.mesh.geometry;
    if (!P) {
      geo.setDrawRange(0, 0);
      this.levels = [];
      this.waves.out.uPWOn.value = 0;
      return;
    }
    if (this.waves.P !== P || this.wavesSeen !== P.version) {
      this.wavesSeen = P.version;
      this.waves.setDepth(P);
    }
    if (eye) {
      const cx = Math.floor(eye[0] / P.h), cz = Math.floor(eye[2] / P.h);
      const ground = cx >= 0 && cz >= 0 && cx < P.nx && cz < P.nz ? P.base[cx + P.nx * cz] : 0;
      this.waves.update(renderer, eye, ground, WATER_UNIFORMS.uWRain.value, LIVE.puddleWaves ?? 0, dt);
    }
    this.t = (this.t ?? 0) + dt;
    // (running water drawn anew at each of its steps, still water every redrawStill s: FEAT-298)
    if (P.version === this.seen || (!P.running && this.t < SHEET.redrawStill)) return;
    const step = this.t;
    this.t = 0;
    this.seen = P.version;
    // (the depth drawn: up at once, down over a few seconds (SHOWN_FALL). On a bank draining into a
    // pond the field's columns went over and under PUDDLE.min every second or two as the rain came and
    // ran off, and the sheet came and went in their squares (rainYard's pond, its margin: 92 to 67 of
    // its columns); drawn so, a puddle that is there on and off stays, a drying one thins away)
    const n = P.depth.length;
    if (this.shown?.length !== n || this.shownOf !== P) (this.shown = Float32Array.from(P.depth)), (this.shownOf = P);
    const k = Math.exp(-step / SHOWN_FALL), sh = this.shown, d = P.depth;
    for (let c = 0; c < n; c++) sh[c] = d[c] >= sh[c] * k ? d[c] : sh[c] * k;
    if (!this.view || this.view.P !== P) this.view = Object.assign(Object.create(P), { P });
    this.view.depth = sh;
    const S = puddleSheet(this.view, { pos: this.aPos.array, depth: this.aDepth.array, flow: this.aFlow.array, cover: this.aCover.array, index: this.aIndex.array }, MAX);
    this.levels = S.levels;
    geo.setDrawRange(0, S.triangles * 3);
    for (const a of [this.aPos, this.aDepth, this.aFlow, this.aCover, this.aIndex]) {
      a.clearUpdateRanges?.();
      a.needsUpdate = true;
    }
  }
}

/**
 * The puddles' sheet (sim/rainPuddles.js's field P): two triangles a wet column, a vertex at each
 * of its corners shared with the wet columns round it. A corner's height is the mean of their
 * water's surfaces (the ground's ramp under it: sim/rainPuddles.js rampTerraces), so the water
 * lies as one smooth sheet down a slope; its depth, flow and mud the mean over the four columns
 * round it, a dry one counting none, so a sheet thins out into the wet ground at its edges.
 * Round the wet columns a ring of the dry ones next to them (the rim: PLAN3 FO) is drawn too, its
 * outer corners on the ground with no water (cover 0): the sheet's edge fades out across it, so a
 * flooded plain whose columns are wet and dry by turns (the field's checkerboard as it fills and
 * drains) is one sheet, and an edge is a soft line, not the columns' square steps.
 * out: { pos, depth, flow, cover?, index } typed arrays filled (cover: the share of the four columns
 * round a corner that are wet); returns { vertices, triangles, cells, rim, levels } (levels: the
 * heights it lies at by 10 cm and where, for the mirror: render/waterMirror.js).
 */
/**
 * Round the sinks (a pond, a river, the sea: P.sink) the level of their water, per column within
 * PUDDLE_MARGIN columns of one (-Infinity elsewhere): the puddles' water standing up to it there is
 * theirs (puddleSheet). Kept on P until its layout changes.
 */
export function pondMargin(P) {
  const { nx, nz, sink, base } = P;
  if (P._margin && P._marginOf === sink && P._marginV === P.laid) return P._margin;
  const m = new Float32Array(nx * nz).fill(-Infinity);
  const r = PUDDLE_MARGIN;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const s = x + nx * z;
      if (!sink[s]) continue;
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx, zz = z + dz;
          if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
          const k = xx + nx * zz;
          if (base[s] > m[k]) m[k] = base[s];
        }
    }
  P._margin = m;
  P._marginOf = sink;
  P._marginV = P.laid;
  return m;
}
const PUDDLE_MARGIN = 3;
// m over its water's level the rain on its margin is still the pond's: its bank there, the water running down it into the pond (not
// standing in squares on it: rainYard's bank, 12 cm over the pond, came and went)
const PUDDLE_MARGIN_DH = 0.15;

export function puddleSheet(P, out, maxCells = MAX) {
  const { nx, nz, h, depth, base } = P;
  const vx = P.vx, vz = P.vz, sed = P.sed;
  const NX = nx + 1;
  // (not over a pond, a river, the sea, nor on the margin round them where it stands at their level:
  // the rain on them is handed to their own water (sim/runoff.js handOff), and between two hand-offs
  // it stood a moment as a sheet in the columns' squares over the pond's shelf, drawn over the
  // pond's own sheet with the shelf's terraces seen through it: the pond switching between that and
  // its smooth surface as the margin filled and drained)
  const sink = P.sink;
  const margin = sink ? pondMargin(P) : null;
  // (a column that is the pond's, the river's or the sea's, or on their margin at their level: theirs, wet or dry)
  const theirs = (c, d) => (sink && sink[c]) || (margin && base[c] + d < margin[c] + PUDDLE_MARGIN_DH);
  const n = nx * nz;
  const W = P._wetMask?.length === n ? P._wetMask : (P._wetMask = new Uint8Array(n));
  for (let c = 0; c < n; c++) W[c] = depth[c] >= PUDDLE.min && !theirs(c, depth[c]) ? 1 : 0;
  const wet = (cx, cz) => cx >= 0 && cz >= 0 && cx < nx && cz < nz && W[cx + nx * cz] === 1;
  // (a dry column next to a wet one (of the eight round it), not theirs: the rim the sheet fades out over)
  const rimAt = (cx, cz) => {
    const c = cx + nx * cz;
    if (W[c] || theirs(c, 0)) return false;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && wet(cx + dx, cz + dz)) return true;
    return false;
  };
  const corner = (P._corner?.length === NX * (nz + 1) ? P._corner : (P._corner = new Int32Array(NX * (nz + 1)))).fill(-1);
  const { pos, depth: dep, flow, index } = out;
  const cov = out.cover ?? null;
  const maxV = Math.floor(dep.length);
  let nv = 0, ni = 0, cells = 0;
  const levels = {};
  // (a corner's vertex: made the first time a wet column round it asks)
  const vertexAt = (x, z) => {
    const k = x + NX * z;
    if (corner[k] >= 0) return corner[k];
    if (nv >= maxV) return -1;
    let ys = 0, yn = 0, d = 0, fx = 0, fz = 0, mud = 0, gs = 0, gn = 0;
    for (let dz = -1; dz <= 0; dz++)
      for (let dx = -1; dx <= 0; dx++) {
        const cx = x + dx, cz = z + dz;
        if (cx >= 0 && cz >= 0 && cx < nx && cz < nz) (gs += base[cx + nx * cz]), gn++;
        if (!wet(cx, cz)) continue;
        const c = cx + nx * cz;
        const dc = depth[c];
        ys += base[c] + dc;
        yn++;
        d += dc;
        if (vx) fx += vx[c];
        if (vz) fz += vz[c];
        if (sed && dc > 1e-4) mud += sed[c] / dc;
      }
    const v = nv++;
    pos[v * 3] = x * h;
    pos[v * 3 + 2] = z * h;
    if (cov) cov[v] = yn / 4;
    if (!yn) {
      // (the rim's outer corner: on the ground, no water)
      pos[v * 3 + 1] = (gn ? gs / gn : 0) + 0.004;
      dep[v] = flow[v * 3] = flow[v * 3 + 1] = flow[v * 3 + 2] = 0;
      corner[k] = v;
      return v;
    }
    pos[v * 3 + 1] = ys / yn + 0.004;
    // (thinned at the edge: a corner with dry columns round it, by their share)
    dep[v] = (d / yn) * Math.sqrt(yn / 4);
    flow[v * 3] = fx / yn;
    flow[v * 3 + 1] = fz / yn;
    flow[v * 3 + 2] = mud / yn;
    corner[k] = v;
    return v;
  };
  let rim = 0;
  for (let cz = 0; cz < nz && cells < maxCells; cz++)
    for (let cx = 0; cx < nx && cells < maxCells; cx++) {
      const isWet = wet(cx, cz);
      if (!isWet && !(cov && rimAt(cx, cz))) continue;
      const a = vertexAt(cx, cz), b = vertexAt(cx + 1, cz), c = vertexAt(cx, cz + 1), e = vertexAt(cx + 1, cz + 1);
      if (a < 0 || b < 0 || c < 0 || e < 0) break;
      // (split along the diagonal whose ends are nearer in height: no fold across a valley)
      if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) <= Math.abs(pos[b * 3 + 1] - pos[c * 3 + 1])) {
        index.set([a, c, e, a, e, b], ni);
      } else index.set([a, c, b, b, c, e], ni);
      ni += 6;
      cells++;
      if (!isWet) {
        rim++;
        continue;
      }
      const y = base[cx + nx * cz] + depth[cx + nx * cz];
      const L = (levels[Math.round(y * 10)] ??= { y: y + 0.004, n: 0, box: [cx * h, cz * h, (cx + 1) * h, (cz + 1) * h] });
      L.n++;
      L.box[0] = Math.min(L.box[0], cx * h);
      L.box[1] = Math.min(L.box[1], cz * h);
      L.box[2] = Math.max(L.box[2], (cx + 1) * h);
      L.box[3] = Math.max(L.box[3], (cz + 1) * h);
    }
  return { vertices: nv, triangles: ni / 3, cells, rim, levels: Object.values(levels) };
}
