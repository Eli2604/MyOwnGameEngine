import * as THREE from 'three';
import { PLAN, smoothGround, dragonZones, dragonWoundPoint, wingPose } from '../ai/dragon.js';
import { splatTexture } from './blood.js';
import { lod, updateEvery } from './lod.js';
import { RigPointLight } from './lightRig.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic, cullSkinned } from './culling.js';
import { partFigure, partFigureSettled, buildParts } from './partFigures.js';
import { mergeStillParts } from './mergeStill.js';
import ISLE from '../files/rules/isleFrames.json' with { type: 'json' };
import { rigBone, bonesLocal, bonesFromLocal, bonesWorld, skinParts } from './boneRig.js';
import { clipOf, clipFor, playClip, applyPose, sampleClip } from '../rig/beastClips.js';
import { tongueSet, CREATURE_TONGUES } from '../people/body/tongueSet.js';

/** The dragon's figure (FEAT-200, PLAN3 GY): its parts' shapes and the body's fixed data (scripts/creatureFigures/makeDragon.mjs). */
export const DRAGON_FIGURE = 'creatures/fantasy/dragon';

/**
 * The dragon's level of detail (render/lod.js): its body, legs and wings are posed on the CPU
 * every frame (the tube round the spine rebuilt); small on the screen, or out of view, they are
 * posed less often (the time in between made up). Breathing fire, snatching, fighting (d.airAct:
 * ai/dragonAir.js), always every frame.
 */
export const DRAGON_LOD = { radius: 5, levels: [150, 50, 15], rates: [1, 1, 2, 4], out: 4 };

/**
 * Draws the dragons from their simulated pose (ai/dragon.js: d.spine, d.head, legs from
 * the gait, wings from the wingbeat). Built on real animals:
 *
 *  - Skin like a fish: overlapping cycloid scales (each one's free edge facing the
 *    tail, growth rings on it, a lip where it lifts over the next row), painted on a
 *    canvas and bump mapped, over a countershaded body as on a tarpon or a carp: a
 *    dark back, metallic flanks, a pale belly. A wet clearcoat (fish mucus) and a
 *    thin-film iridescence, as on real scales. Along the back a fin of bony rays
 *    with skin between them; the tail ends in a fin above and below; gill covers
 *    behind the jaws.
 *  - Teeth after the great white shark (Carcharodon carcharias): flat triangular
 *    blades with serrated edges, broad in the upper jaw and narrow, more pointed in
 *    the lower, in two rows: the working row standing up and the replacement row
 *    folded back behind it.
 *  - The head and jaws of a big monitor lizard, slit-pupilled eyes under bony brows,
 *    a forked tongue that flicks out to taste the air.
 *  - Wings built like a bird's: arm, forearm and hand, folded in a Z on its back on
 *    the ground. Instead of feathers, long bony rays (as in a fish's fin) carry a
 *    skin; they fan out like flight feathers, the outer ones slotted apart at the tip
 *    like an eagle's primaries. On the upstroke the wrist flexes and the wing
 *    shortens; the ray tips bend with the air.
 *  - Four sprawling lizard legs: upper arm and thigh out to the side, elbows and
 *    knees bent, five clawed toes; feet planted on the ground through the stride, or
 *    gripping a wall when it climbs.
 *  - Its wounds: blood on the scales where a hit went in (d.stains, placed on its hit
 *    zones so they move with the body), fresh red, drying dark.
 *
 * Its shapes are a file (FEAT-200, PLAN3 GY): creatures/fantasy/dragon/figure.glb (render/partFigures.js) holds the
 * head (the lofted skull and jaw, palate, brows, nostrils, eyes, gill covers, horns, the teeth, the tongue), the feet,
 * the legs' and wings' bones and joints and the thumb claws, each once at k = 1 (scaled by a dragon's k when it is
 * built; a bone's unit length along y kept, the pose scales it), each countershaded part's lift (its colours made here
 * from the palette); the body's fixed data (its rings, the ring's outline, the radius and the fins' height along it,
 * its uv, the throat's glow, its colours' recipe); the wings' rays and the membrane's triangles and colours' recipe.
 * Posing stays here, every frame as before. The scene waits for the file (filesReady).
 */

const PALETTES = {
  bronze: { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] },
  tarpon: { back: '#1b2a3c', flank: '#b9c0c9', belly: '#f0f2f4', fin: '#5d6875', ray: '#1e252d', iris: ['#f4f0d0', '#c8b060', '#403418'] },
  koi: { back: '#7c1a0a', flank: '#e27a2a', belly: '#f6ecda', fin: '#c4561e', ray: '#4a1406', iris: ['#fff0a0', '#e0a020', '#603008'] },
};
const lin = (hex) => new THREE.Color(hex); // three converts sRGB hex to linear

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const PHASED = new WeakMap(); // (a saved wingbeat played by the wingbeat's phase)

/** The scale pattern: colour (luminance) and height maps, 8 x 8 scales, tiling both ways. */
function scaleTextures() {
  const N = 512;
  const cols = 8;
  const rows = 8;
  const cw = N / cols;
  const rh = N / rows;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    return c;
  };
  const cc = mk();
  const hc = mk();
  const g = cc.getContext('2d');
  const h = hc.getContext('2d');
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, N, N);
  h.fillStyle = '#000';
  h.fillRect(0, 0, N, N);
  const r = rh * 0.86;
  // tail-wards (+x) scales first: the ones nearer the head lie over them
  for (let i = cols + 1; i >= -2; i--) {
    const im = ((i % cols) + cols) % cols;
    for (let j = -2; j <= rows + 1; j++) {
      const jm = ((j % rows) + rows) % rows;
      const cx = (i + 0.5) * cw;
      const cy = (j + 0.5 + (im & 1) * 0.5) * rh;
      // a little variation per scale (the same on every repeat of the tile)
      const vary = Math.sin(im * 12.9898 + jm * 78.233) * 43758.5453;
      const v = (vary - Math.floor(vary) - 0.5) * 0.12;
      const L = (x) => `rgb(${Math.round(255 * Math.min(1, x + v))},${Math.round(255 * Math.min(1, x + v))},${Math.round(255 * Math.min(1, x + v))})`;
      // colour: darker where it dips under the row in front, bright towards the free edge
      const gr = g.createRadialGradient(cx + r * 0.25, cy - r * 0.15, r * 0.1, cx, cy, r);
      gr.addColorStop(0, L(0.98));
      gr.addColorStop(0.7, L(0.86));
      gr.addColorStop(1, L(0.62));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      // growth rings (circuli) on the exposed part
      g.strokeStyle = L(0.74);
      g.lineWidth = 1;
      for (const f of [0.45, 0.62, 0.78]) {
        g.beginPath();
        g.arc(cx - r * 0.25, cy, r * f, -1.1, 1.1);
        g.stroke();
      }
      // the free edge: a bright lip and the dark gap under it
      g.strokeStyle = L(1.0);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, r - 2.5, -1.45, 1.45);
      g.stroke();
      g.strokeStyle = 'rgb(40,40,40)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(cx, cy, r, -1.5, 1.5);
      g.stroke();
      // height: rising towards the free edge, then the step down to the next scale
      const hg = h.createLinearGradient(cx - r, cy, cx + r, cy);
      hg.addColorStop(0, '#202020');
      hg.addColorStop(0.75, '#c8c8c8');
      hg.addColorStop(1, '#ffffff');
      h.fillStyle = hg;
      h.beginPath();
      h.arc(cx, cy, r, 0, Math.PI * 2);
      h.fill();
      h.strokeStyle = '#000';
      h.lineWidth = 2.5;
      h.beginPath();
      h.arc(cx, cy, r, -1.5, 1.5);
      h.stroke();
    }
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(cc, true), bump: tex(hc, false) };
}

/** A reptile's eye: a gold iris with fibres and a vertical slit pupil, centred on +x of a sphere. */
function eyeTexture(iris) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1a1206';
  g.fillRect(0, 0, 256, 128);
  const cx = 128;
  const cy = 64;
  const R = 30;
  const gr = g.createRadialGradient(cx, cy, 2, cx, cy, R);
  gr.addColorStop(0, iris[0]);
  gr.addColorStop(0.6, iris[1]);
  gr.addColorStop(1, iris[2]);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(80,40,0,0.35)';
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
    g.lineTo(cx + Math.cos(a + 0.1) * R, cy + Math.sin(a + 0.1) * R);
    g.stroke();
  }
  g.fillStyle = '#000';
  g.beginPath();
  g.ellipse(cx, cy, 3.2, R * 0.92, 0, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Vertex colours by how a surface faces: the back colour on top, the belly colour below. */
function countershade(g, pal, lift = 0) {
  const n = g.attributes.normal;
  const col = new Float32Array(n.count * 3);
  const back = lin(pal.back);
  const flank = lin(pal.flank);
  const belly = lin(pal.belly);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    const y = Math.max(-1, Math.min(1, n.getY(i) + lift));
    if (y > 0.25) c.copy(flank).lerp(back, Math.min(1, (y - 0.25) / 0.55));
    else c.copy(flank).lerp(belly, Math.min(1, (0.25 - y) / 0.75));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A colour by its recipe (the figure's): palette key a → b by t, × m, × m2. */
function recipeColour(pal, [a, b, t, m = 1, m2 = 1], c) {
  c.copy(lin(pal[a])).lerp(lin(pal[b]), t);
  if (m !== 1) c.multiplyScalar(m);
  if (m2 !== 1) c.multiplyScalar(m2);
  return c;
}

export class DragonRenderer {
  constructor(scene, flames) {
    this.scene = scene;
    this.flames = flames;
    this.figures = [];
    this.tex = null;
  }

  /** Materials for one colour scheme (shared by the dragons that wear it). */
  materials(name) {
    this.mats ??= {};
    if (this.mats[name]) return this.mats[name];
    const pal = PALETTES[name] ?? PALETTES.bronze;
    this.tex ??= scaleTextures();
    const skin = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      map: this.tex.map,
      bumpMap: this.tex.bump,
      bumpScale: 2.2,
      roughness: 0.38,
      metalness: 0.35,
      clearcoat: 0.6,
      clearcoatRoughness: 0.28,
      iridescence: 0.6,
      iridescenceIOR: 1.4,
      iridescenceThicknessMinimum: 160,
      iridescenceThicknessMaximum: 460,
    });
    // the body: as the skin, plus the throat glowing through the scales before it breathes fire
    const body = skin.clone();
    body.userData.glow = { value: 0 };
    patchShader(body, 'dragon:323', (sh) => {
      sh.uniforms.uGlow = body.userData.glow;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.32, 0.04) * vGlow * uGlow * 6.0;');
    });
    body.customProgramCacheKey = () => 'dragon-body';
    const fin = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.4, iridescence: 0.5, iridescenceIOR: 1.35, sheen: 0.6, sheenColor: lin(pal.flank) });
    const mouth = new THREE.MeshStandardMaterial({ color: 0x5a1412, roughness: 0.32, side: THREE.DoubleSide });
    const tooth = new THREE.MeshPhysicalMaterial({ color: 0xf2ead2, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 });
    const claw = new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.35, metalness: 0.1 });
    const horn = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.55 });
    // (its colour and wetness: the dragon's tongue set's, FEAT-233 T9, people/body/tongueSet.js; not read yet: the same numbers)
    const TS = tongueSet(CREATURE_TONGUES.dragon);
    const tongue = new THREE.MeshStandardMaterial({ color: TS?.colour ?? 0x4a2f52, roughness: TS ? 1 - TS.wet : 0.25, side: THREE.DoubleSide });
    const eyeTex = eyeTexture(pal.iris);
    const eye = new THREE.MeshPhysicalMaterial({ map: eyeTex, emissiveMap: eyeTex, emissive: 0x6a4a10, emissiveIntensity: 0.6, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
    return (this.mats[name] = { pal, skin, body, fin, mouth, tooth, claw, horn, tongue, eye });
  }

  mesh(geo, mat, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /** A skin on the spine's bones (its bind pose: every bone at the origin, unturned; the vertices in their bone's frame). */
  skinned(geo, mat, parent, skeleton) {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.bind(skeleton, new THREE.Matrix4());
    parent.add(m);
    cullSkinned(m, { pad: 0.05 }); // (the sphere round its bones: render/culling.js)
    return m;
  }

  /** Build the meshes of one dragon (body size k) from its figure; null while the figure is coming. */
  figure(d) {
    const fig = partFigure(DRAGON_FIGURE);
    if (!fig) return null;
    const BD = fig.data.body;
    const k = d.k;
    const M = this.materials(d.colours);
    const pal = M.pal;
    const root = new THREE.Group();
    this.scene.add(root);
    const f = { root, k, M, BD };
    // (a ring's or a vertex's entry in the figure's tables: past their end, their last)
    const at = (list, m) => list[Math.min(m, list.length - 1)];

    // --- body tube (rebuilt every frame from the spine): its uv, glow and colours from the figure's recipe
    const nSp = d.spine.length;
    const rings = (nSp - 1) * 2 + 1;
    const RS = BD.RS;
    f.rings = rings;
    f.RS = RS;
    const nv = rings * (RS + 1);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    bg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    const col = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const glow = new Float32Array(nv);
    const ds = (PLAN.ds * k) / 2;
    const [la, lb] = BD.line.s;
    const [g0, g1, gw] = BD.glow.s;
    const c = new THREE.Color();
    // (its skin on the spine's bones, FEAT-208 PLAN3 HM: each ring's outline in its bone's frame, once; the bone's
    // x the ring's side, y its up, z towards the head; its normals there too: the shader turns both by the bone)
    const bp = bg.attributes.position.array, bn = bg.attributes.normal.array;
    const skinI = new Uint16Array(nv * 4), skinW = new Float32Array(nv * 4);
    for (let m = 0; m < rings; m++) {
      const s = m * ds;
      const sn2 = s / k;
      const [rx0, ry0] = at(BD.radius, m);
      for (let j = 0; j <= RS; j++) {
        const i = m * (RS + 1) + j;
        const [cj, sj] = BD.ring[j];
        const fy = sj < 0 ? BD.belly : 1;
        const rx = rx0 * k, ry = ry0 * k;
        bp[i * 3] = rx * cj;
        bp[i * 3 + 1] = ry * fy * sj;
        bp[i * 3 + 2] = 0;
        let nx = cj / rx, ny = sj / (ry * fy);
        const nl = Math.hypot(nx, ny);
        bn[i * 3] = nx / nl;
        bn[i * 3 + 1] = ny / nl;
        skinI[i * 4] = m;
        skinW[i * 4] = 1;
        recipeColour(pal, BD.shade[j], c);
        // a dark lateral line along the flanks, as on a fish
        if (BD.line.j[j] && s > la * k && s < lb * k) c.multiplyScalar(BD.line.k);
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
        uv[i * 2] = s / (BD.uv.s * k);
        uv[i * 2 + 1] = (j / RS) * BD.uv.v;
        // the throat (under the neck) glows before the fire comes
        const gj = BD.glow.j[j];
        glow[i] = gj && sn2 > g0 && sn2 < g1 ? gj * Math.sin(Math.PI * Math.min(1, (sn2 - g0) / gw)) : 0;
      }
    }
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    bg.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    const idx = [];
    for (let m = 0; m < rings - 1; m++)
      for (let j = 0; j < RS; j++) {
        const a = m * (RS + 1) + j;
        const b = a + RS + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    bg.setIndex(idx);
    bg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    bg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    f.frames = Array.from({ length: rings }, () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), s: new THREE.Vector3(), rx: 0, ry: 0 }));
    // --- its skeleton (FEAT-208, PLAN3 HM): a bone at each ring of the spine, from the tip of its snout's ring to its
    // tail's; posed from the simulation's trail each frame (poseBody), the skin carried by them on the GPU. A chain
    // from the chest (its root) to the head and to the tail, each bone a turn and a move from the one before, so a
    // clip by keys plays over the trail's pose (rig/beastClips.js playClip). The breath's swell is in each bone's
    // inverse (skeleton.boneInverses: its x and y scaled), so the bones stay rigid.
    const hub = Math.min(rings - 1, d.iShoulder * 2);
    f.hub = hub;
    f.bones = new Array(rings);
    f.bones[hub] = rigBone('spine' + hub, root, true);
    for (let m = hub - 1; m >= 0; m--) f.bones[m] = rigBone('spine' + m, f.bones[m + 1], true);
    for (let m = hub + 1; m < rings; m++) f.bones[m] = rigBone('spine' + m, f.bones[m - 1], true);
    const order = [hub];
    for (let m = hub - 1; m >= 0; m--) order.push(m);
    for (let m = hub + 1; m < rings; m++) order.push(m);
    // (the head on the snout's end of the spine)
    f.headBone = rigBone('head', f.bones[0], true);
    f.bodyBones = [...order.map((m) => f.bones[m]), f.headBone];
    f.skeleton = new THREE.Skeleton(f.bones, f.bones.map(() => new THREE.Matrix4()));
    f.body = this.skinned(bg, M.body, root, f.skeleton);

    // --- the dorsal fin, and the tail fin above and below: two points a ring a side, on its ring's bone (its root on the
    // back or the belly, its tip up or down and swept back; the fin's side its normal: −x above, +x below)
    const cg = new THREE.BufferGeometry();
    const nc = rings * 2 * 2;
    const cpos = new Float32Array(nc * 3), cnor = new Float32Array(nc * 3), cI = new Uint16Array(nc * 4), cW = new Float32Array(nc * 4);
    const ccol = new Float32Array(nc * 3);
    const CR = BD.crest.colours;
    for (let m = 0; m < rings; m++)
      for (let side = 0; side < 2; side++)
        for (const o of [0, 1]) {
          const i = (side * rings + m) * 2 + o;
          const sign = side ? -1 : 1, [h0, q] = at(BD.fins, m), sh = m % 2 ? BD.finShort : 1;
          const h = o ? (side ? (q > 0 ? BD.tailFin * k * q * sh : 0) : h0 * k * sh) : 0;
          cpos[i * 3 + 1] = at(BD.radius, m)[1] * k * 0.9 * sign + 0.88 * sign * h;
          cpos[i * 3 + 2] = -0.47 * h;
          cnor[i * 3] = -sign;
          cI[i * 4] = m;
          cW[i * 4] = 1;
          recipeColour(pal, CR[(side * BD.rings + Math.min(m, BD.rings - 1)) * 2 + o], c);
          ccol[i * 3] = c.r;
          ccol[i * 3 + 1] = c.g;
          ccol[i * 3 + 2] = c.b;
        }
    cg.setAttribute('color', new THREE.BufferAttribute(ccol, 3));
    const cidx = [];
    const s0 = Math.round((BD.crest.from[0] * k) / ds);
    const sv = Math.round((BD.crest.from[1] * k) / ds);
    for (let m = s0; m < rings - 1; m++) {
      const a = m * 2;
      cidx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    for (let m = sv; m < rings - 1; m++) {
      const a = (rings + m) * 2;
      cidx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    cg.setIndex(cidx);
    cg.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
    cg.setAttribute('normal', new THREE.BufferAttribute(cnor, 3));
    cg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(cI, 4));
    cg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(cW, 4));
    f.crest = this.skinned(cg, M.fin, root, f.skeleton);
    f.radius = (m) => at(BD.radius, m);
    f.fins = (m) => at(BD.fins, m);

    // the parts of the figure: its countershaded ones coloured from the palette (each geometry once)
    const opts = {
      share: true,
      material: (desc) => M[desc.kind],
      part: (geo, mat, N) => {
        if (N.shade != null && !geo.userData.shaded) {
          countershade(geo, pal, N.shade);
          geo.userData.shaded = true;
        }
        return new THREE.Mesh(geo, mat);
      },
    };

    // --- the head
    const H = buildParts(fig, 'head', k, opts);
    H.refs.gills.forEach((g, i) => (g.userData.side = H.refs.gillSides[i]));
    H.root.userData.gills = H.refs.gills;
    // (its still parts drawn as one mesh a parent and material: its teeth were 98 draws a pass; the handles its poses turn
    // or hide kept apart, what is under them merged in their frame; WP-ISLEFRAMES, render/mergeStill.js)
    const handles = new Set();
    const take = (v) => (v?.isObject3D ? handles.add(v) : Array.isArray(v) ? v.forEach(take) : null);
    Object.values(H.refs).forEach(take);
    mergeStillParts(H.root, { keep: handles, min: ISLE.dragon.mergeMin ?? 2 });
    f.head = { g: H.root, jaw: H.refs.jaw, tongue: H.refs.tongue, L: H.refs.L, Lj: H.refs.Lj };
    root.add(f.head.g);

    // --- legs: upper and lower segment, joints, a foot with five clawed toes. Its bones (FEAT-208, PLAN3 HM): the hip's
    // ball, the thigh, the knee's ball, the shin, the foot, from the spine's bone at its girdle, set by the leg's IK
    // (poseLeg). Its parts a skin on them, each part wholly on its bone: one skinned mesh a material (skin, claws)
    f.legs = [];
    const segBake = (len) => new THREE.Matrix4().makeScale(1, len, 1);
    for (const [front, side] of [[1, 1], [1, -1], [0, 1], [0, -1]]) {
      const R = buildParts(fig, front ? 'legF' : 'legH', k, opts).refs;
      const foot = buildParts(fig, `foot${front ? 'F' : 'H'}${side > 0 ? 'L' : 'R'}`, k, opts).root;
      const tag = (front ? 'F' : 'H') + (side > 0 ? 'L' : 'R');
      const hip = rigBone('hip' + tag, f.bones[Math.min(rings - 1, (front ? d.iShoulder : d.iHip) * 2)]);
      const thigh = rigBone('thigh' + tag, hip);
      const knee = rigBone('knee' + tag, thigh);
      const shin = rigBone('shin' + tag, thigh);
      const footB = rigBone('foot' + tag, shin);
      const bones = [hip, thigh, knee, shin, footB];
      // (the segments' unit length baked to the leg's: the bone stretched only past its reach)
      const parts = [
        { mesh: R.up, bone: 1, bake: segBake(R.a) },
        { mesh: R.lo, bone: 3, bake: segBake(R.b) },
        { mesh: R.joint, bone: 2, bake: new THREE.Matrix4() },
        { mesh: R.hipJ, bone: 0, bake: new THREE.Matrix4() },
      ];
      foot.updateMatrixWorld(true);
      foot.traverse((o) => o.isMesh && parts.push({ mesh: o, bone: 4, bake: o.matrixWorld.clone() }));
      const skin = skinParts(parts, new THREE.Skeleton(bones), root);
      // the gait: diagonal pairs (left front with right hind) step together
      const phase = (front ? 0 : 0.5) + (side > 0 ? 0 : 0.5);
      f.legs.push({ front, side, a: R.a, b: R.b, bones, hip, thigh, knee, shin, foot: footB, skin, phase: phase % 1, plant: null });
    }

    // --- wings: bones and a skin on fin rays
    const shoulder = f.bones[Math.min(rings - 1, d.iShoulder * 2 + 2)];
    f.wings = [1, -1].map((side) => this.buildWing(fig, M, k, side, root, opts, shoulder));
    f.limbBones = [...f.legs.flatMap((L) => L.bones), ...f.wings.flatMap((W) => W.bones)];
    // (its bones for clips by keys, rig/beastClips.js: the spine and the head, and each wing's arm; the IK chains the
    // Rig's 🦴 Keys drags: the neck to the head, the tail, each wing to its tip)
    const named = (list) => Object.fromEntries(list.map((b) => [b.name, b]));
    const arms = f.wings.flatMap((W) => W.arm);
    f.rig = { root, b: named([...f.bodyBones, ...arms]), clipKey: 'species:dragon', species: 'dragon', phase: 0, gait: 'stand' };
    f.rigBody = { root, b: named(f.bodyBones), clipKey: 'species:dragon', phase: 0, gait: 'stand' };
    f.rigWings = { root, b: named(arms), clipKey: 'species:dragon', phase: 0 };
    f.rig.chains = [
      { id: 'neck', label: 'Neck to the head', chain: f.bones.slice(1, hub).reverse(), end: f.headBone },
      { id: 'tail', label: 'Tail', chain: f.bones.slice(hub + 1, rings - 1), end: f.bones[rings - 1] },
      ...f.wings.map((W) => ({ id: W.side > 0 ? 'wingL' : 'wingR', label: W.side > 0 ? 'Left wing' : 'Right wing', chain: W.arm.slice(0, 2), end: W.arm[2] })),
    ];

    // --- the fire: a light at the mouth
    f.fireLight = new RigPointLight(0xff8a2a, 0, 30 * k, 1.6);
    root.add(f.fireLight);

    // --- wounds: blood on the scales (splashes on the skin, up to 40)
    this.stainTex ??= splatTexture('blood');
    const sm = new THREE.MeshStandardMaterial({ map: this.stainTex, alphaMap: this.stainTex, transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    f.stains = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sm, 40);
    f.stains.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(40 * 3), 3);
    f.stains.count = 0;
    cullDynamic(f.stains, { pad: 0.05 });
    f.stains.renderOrder = 2;
    root.add(f.stains);
    return f;
  }

  /**
   * A wing from the figure: its three bones (arm, forearm, hand), their joints, the thumb's claw, the rays, and the
   * skin between the rays. Its skeleton (FEAT-208, PLAN3 HM): the arm's three bones (rigid, keyable: a clip
   * 'wingbeat' plays on them by the wingbeat's phase), a ball at each joint, the thumb, a bone a ray (its matrix the
   * ray's length along x and its bend by the air along y, the skin's normal there along z: a ray's points sit at
   * (t, t², 0) in it) and the billow (the skin between two rays bulging, a move without a turn, with its anchor). The
   * skin is carried by them on the GPU: no longer written each frame.
   */
  buildWing(fig, M, k, side, root, opts, parent) {
    const R = buildParts(fig, side > 0 ? 'wingL' : 'wingR', k, opts).refs;
    const segs = R.segs.map((q) => ({ m: q.m, len: q.len }));
    const rays = R.rays, NR = rays.length;
    const tag = side > 0 ? 'wingL' : 'wingR';
    const arm = [];
    for (let b = 0; b < 3; b++) arm.push(rigBone(tag + b, b ? arm[b - 1] : parent, true));
    const joint = arm.map((a, b) => rigBone(tag + 'joint' + b, a));
    const thumbB = rigBone(tag + 'thumb', arm[2]);
    const billow = rigBone(tag + 'billow', arm[0]);
    const anchor = rigBone(tag + 'anchor', arm[0]);
    const rayB = rays.map(([b], p) => rigBone(tag + 'ray' + p, arm[b]));
    const bones = [...arm, ...joint, thumbB, billow, anchor, ...rayB];
    const skeleton = new THREE.Skeleton(bones);
    const JOINT = 3, THUMB = 6, BILLOW = 7, ANCHOR = 8, RAY = 9;
    const parts = [...segs.map((q, b) => ({ mesh: q.m, bone: b, bake: new THREE.Matrix4().makeScale(1, q.len, 1) })), ...R.joints.map((j, b) => ({ mesh: j, bone: JOINT + b, bake: new THREE.Matrix4() })), { mesh: R.thumb, bone: THUMB, bake: new THREE.Matrix4() }];
    const meshes = skinParts(parts, skeleton, root);
    // the skin between the rays (3 columns: ray, between, ray; 5 rows a pair): its triangles and colours the figure's;
    // its vertices on the rays' bones (a slotted tip's on both rays, as far between them as the open wing has it)
    const MD = fig.data.membrane;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(MD.vertices * 3), nor = new Float32Array(MD.vertices * 3);
    const sI = new Uint16Array(MD.vertices * 4), sW = new Float32Array(MD.vertices * 4);
    const W = { side, segs, rays, arm, joint, thumb: thumbB, billow, anchor, rayB, bones };
    const open = this.wingShape(W, k, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0, 0, 0, 0, 0);
    const slotFrom = NR - 5;
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    const put = (i, w) => w.forEach(([bn, wt], s) => ((sI[i * 4 + s] = bn), (sW[i * 4 + s] = wt)));
    for (let p = 0; p < NR - 1; p++)
      for (let r = 0; r < 5; r++) {
        const t = r / 4;
        let al = 1;
        if (p >= slotFrom && t > 0.55) {
          const w = open.ray(p, t, A).distanceTo(open.ray(p + 1, t, B));
          al = w > 1e-9 ? Math.min(w, 0.16 * k * (1 - (t - 0.55))) / w : 1;
        }
        for (let c = 0; c < 3; c++) {
          const i = p * 15 + r * 3 + c;
          pos[i * 3] = t;
          pos[i * 3 + 1] = t * t;
          nor[i * 3 + 2] = 1;
        }
        const i = p * 15 + r * 3, s = Math.sin(Math.PI * t);
        put(i, [[RAY + p, 1]]);
        put(i + 2, al < 1 ? [[RAY + p, 1 - al], [RAY + p + 1, al]] : [[RAY + p + 1, 1]]);
        put(i + 1, s > 1e-9 ? [[RAY + p, 1 - al / 2], [RAY + p + 1, al / 2], [BILLOW, s], [ANCHOR, -s]] : [[RAY + p, 1 - al / 2], [RAY + p + 1, al / 2]]);
      }
    // (the leading edge's skin: shoulder, elbow, wrist, each at its arm bone's start; its normal set at the first pose)
    for (let c = 0; c < 3; c++) put((NR - 1) * 15 + c, [[c, 1]]);
    W.edge = (NR - 1) * 15;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
    const col = new Float32Array(MD.vertices * 3);
    const c = new THREE.Color();
    MD.colours.forEach((q, i) => {
      recipeColour(M.pal, q, c);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    });
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(MD.index);
    W.skin = this.skinned(g, M.fin, root, skeleton);
    W.geo = g;
    W.meshes = [...meshes, W.skin];
    return W;
  }

  /**
   * A wing's shape by the fold and the wingbeat (out, up, fwd: the body's frame at the shoulder; W0 the shoulder):
   * its joints (pts), its arm's directions, each ray (its base, its way, its normal's way, its length), the air's bend
   * and the billow. ray(p, t, v): ray p's point at t (0 its base, 1 its tip).
   */
  wingShape(W, k, out, upV, fwd, W0, ph, amp, fold, droop, fl) {
    const flex = amp * 0.4 * Math.max(0, -Math.sin(ph)); // upstroke: the wrist bends, the wing shortens
    const th = [0.12 + amp * 0.6 * Math.cos(ph) - droop, 0.08 + amp * 0.65 * Math.cos(ph - 0.35) - droop, 0.1 + amp * 0.75 * Math.cos(ph - 0.7) - droop];
    const spread = [[1, 0.1, -0.15 + 0.3 * fl], [1, 0, 0.12 + 0.2 * fl], [1, -0.05, -0.1]];
    // folded in a Z against its flank, as a bird folds its wing
    const folded = [[0.3, 0.08, -1], [0.18, -0.06, 1], [0.12, -0.1, -1]];
    const fEff = [fold, Math.min(1, fold + flex * 0.6), Math.min(1, fold + flex)];
    const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
    const lerp3 = (a, b, t) => {
      const v = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const l = Math.hypot(...v) || 1;
      return v.map((x) => x / l);
    };
    const toW = (o, u, z) => new THREE.Vector3().addScaledVector(out, o).addScaledVector(upV, u).addScaledVector(fwd, z);
    const pts = [W0.clone()];
    const dirs = [];
    for (let b = 0; b < 3; b++) {
      const dw = toW(...rot(lerp3(spread[b], folded[b], fEff[b]), th[b] * (1 - fold)));
      dirs.push(dw);
      pts.push(pts[b].clone().addScaledVector(dw, W.segs[b].len));
    }
    const bend = 0.22 * amp * Math.sin(ph); // the air bends the ray tips up on the downstroke
    const rays = W.rays.map(([b, fr0, len, sp]) => ({
      b,
      base: pts[b].clone().lerp(pts[b + 1], fr0),
      dw: toW(...rot(lerp3(sp, [0.22, -0.4, -1], fEff[b] * 0.95), th[b] * (1 - fold))), // folded: the rays lie down along the flank
      nrm: toW(...rot([0, 1, 0], th[b] * (1 - fold))),
      l: len * k * (1 - 0.3 * fEff[b]),
    }));
    const bendK = bend * (1 - fold);
    const ray = (p, t, v) => {
      const q = rays[p];
      return v.copy(q.base).addScaledVector(q.dw, q.l * t).addScaledVector(q.nrm, bendK * q.l * t * t);
    };
    // the billow between the rays: along the middle bone's normal
    const billow = toW(...rot([0, 1, 0], th[1] * (1 - fold))).multiplyScalar(0.05 * k * (1 + amp * Math.sin(ph)) * (1 - fold));
    return { pts, dirs, rays, bendK, ray, billow };
  }

  /** The scene ready once the dragons' figure is in, or given up on (render/sceneReady.js). */
  filesReady(world) {
    return !world?.dragons?.length || (partFigure(DRAGON_FIGURE), partFigureSettled(DRAGON_FIGURE));
  }

  // ---------------------------------------------------------------------------

  update(world, time, dt = 1 / 60) {
    const list = world?.dragons ?? [];
    while (this.figures.length > list.length) {
      const f = this.figures.pop();
      if (f) this.scene.remove(f.root);
    }
    list.forEach((d, n) => {
      if (!d.spine) return;
      let f = this.figures[n];
      if (!f || f.k !== d.k || f.M !== this.materials(d.colours) || f.rings !== (d.spine.length - 1) * 2 + 1) {
        if (f) this.scene.remove(f.root);
        f = this.figures[n] = this.figure(d);
        if (!f) return; // (its figure coming: render/partFigures.js)
      }
      // level of detail: posed less often small on the screen or out of view
      const c = d.spine[Math.floor(d.spine.length / 3)];
      const R = DRAGON_LOD.radius * (d.k ?? 1);
      const lv = lod.level((f.lod ??= {}), c[0], c[1], c[2], R, DRAGON_LOD.levels);
      const every = d.breathT > 0 || d.airAct || !f.posed ? 1 : f.lod.inView ? updateEvery(lv, DRAGON_LOD.rates) : DRAGON_LOD.out;
      f.lodDt = (f.lodDt ?? 0) + dt;
      if (every > 1 && (lod.frame + n) % every !== 0) return;
      this.pose(f, d, world, time, Math.min(0.25, f.lodDt));
      f.lodDt = 0;
      f.posed = true;
    });
  }

  /** The body: points along the spine (doubled, Catmull-Rom), each with a frame, and the tube round them. */
  poseBody(f, d) {
    const k = d.k;
    const P = d.spine;
    const n = P.length;
    const F = f.frames;
    const get = (i) => P[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n; i++) {
      F[i * 2].p.set(...P[i]);
      if (i < n - 1) {
        const p0 = get(i - 1);
        const p1 = P[i];
        const p2 = P[i + 1];
        const p3 = get(i + 2);
        F[i * 2 + 1].p.set(...[0, 1, 2].map((c) => 0.5 * p1[c] + 0.5 * p2[c] + 0.125 * (p1[c] - p0[c]) + 0.125 * (p2[c] - p3[c]) - 0.0 * p0[c]));
      }
    }
    const R = f.rings;
    for (let m = 0; m < R; m++) {
      const a = F[Math.max(0, m - 1)].p;
      const b = F[Math.min(R - 1, m + 1)].p;
      F[m].t.subVectors(a, b).normalize(); // towards the head
    }
    // up: from the chest, carried along the body (parallel transport), so it stays
    // right on a wall and over an edge; then rolled by the bank
    const ic = d.iShoulder * 2;
    const fc = F[ic];
    const facing = _v.set(Math.sin(d.yaw), 0, Math.cos(d.yaw));
    const vert = Math.abs(fc.t.y);
    const aW = Math.min(1, Math.max(0, (vert - 0.55) / 0.35));
    fc.u.copy(UP).multiplyScalar(1 - aW).addScaledVector(facing, -Math.sign(fc.t.y || 1) * aW);
    fc.u.addScaledVector(fc.t, -fc.u.dot(fc.t)).normalize();
    for (let m = ic + 1; m < R; m++) F[m].u.copy(F[m - 1].u).addScaledVector(F[m].t, -F[m - 1].u.dot(F[m].t)).normalize();
    for (let m = ic - 1; m >= 0; m--) F[m].u.copy(F[m + 1].u).addScaledVector(F[m].t, -F[m + 1].u.dot(F[m].t)).normalize();
    for (let m = 0; m < R; m++) {
      const fr = F[m];
      const roll = (d.rolls[Math.floor(m / 2)] + d.rolls[Math.ceil(m / 2)]) / 2;
      fr.s.crossVectors(fr.u, fr.t).normalize();
      if (roll) {
        const cr = Math.cos(roll);
        const sr = Math.sin(roll);
        const ux = fr.u.x * cr + fr.s.x * sr;
        const uy = fr.u.y * cr + fr.s.y * sr;
        const uz = fr.u.z * cr + fr.s.z * sr;
        fr.u.set(ux, uy, uz);
        fr.s.crossVectors(fr.u, fr.t).normalize();
      }
      const [rx, ry] = f.radius(m); // (the figure's: ai/dragon.js bodyRadius along the spine)
      // breathing: the chest rises and falls
      const breathe = 1 + 0.025 * Math.sin((d.time ?? 0) * (d.state === 'rest' ? 1.4 : 3)) * Math.exp(-(((m / 2) * PLAN.ds - 2.6) ** 2));
      fr.rx = rx * k * breathe;
      fr.ry = ry * k * breathe;
      // its bone (FEAT-208, PLAN3 HM): at the ring's middle, x its side, y its up, z towards the head (its place in
      // the root's frame); the breath its ring's swell, in its inverse. The skin and the fins on it follow on the GPU
      const e = f.bones[m].userData.R.elements;
      e[0] = fr.s.x, e[1] = fr.s.y, e[2] = fr.s.z, e[3] = 0;
      e[4] = fr.u.x, e[5] = fr.u.y, e[6] = fr.u.z, e[7] = 0;
      e[8] = fr.t.x, e[9] = fr.t.y, e[10] = fr.t.z, e[11] = 0;
      e[12] = fr.p.x, e[13] = fr.p.y, e[14] = fr.p.z, e[15] = 1;
      const bi = f.skeleton.boneInverses[m].elements;
      bi[0] = bi[5] = breathe;
    }
  }

  /** The spine's frames again from its bones (after a clip turned them): each ring's point, side, up and way. */
  framesFromBones(f) {
    for (let m = 0; m < f.rings; m++) {
      const e = f.bones[m].userData.R.elements, fr = f.frames[m];
      fr.s.set(e[0], e[1], e[2]);
      fr.u.set(e[4], e[5], e[6]);
      fr.t.set(e[8], e[9], e[10]);
      fr.p.set(e[12], e[13], e[14]);
    }
  }

  /** The clip that plays on F now (one being edited in the Rig's 🦴 Keys, else one saved for its act or gait), played over its pose if it keys any of its bones. */
  playOver(f, F, K, time) {
    if (!K || f.rig.noClips || !K.keys.some((q) => Object.keys(q.q).some((n) => F.b[n]))) return false;
    // (a wingbeat by its phase unless it says otherwise)
    if (F === f.rigWings && !K.sync) K = PHASED.get(K) ?? (PHASED.set(K, { ...K, sync: 'phase' }), PHASED.get(K));
    if (f.editing === K) applyPose(F, sampleClip(K, f.editT ?? 0), null);
    else playClip(F, K, time, null);
    return true;
  }

  pose(f, d, world, time, dt) {
    const k = d.k;
    this.poseBody(f, d);
    const F = f.frames;
    const M = f.M;
    // --- head
    const H = f.head;
    const { p, dir, up } = d.head;
    const zA = new THREE.Vector3(...dir);
    const yA = new THREE.Vector3(...up);
    const xA = new THREE.Vector3().crossVectors(yA, zA).normalize();
    yA.crossVectors(zA, xA);
    f.headBone.userData.R.makeBasis(xA, yA, zA).setPosition(p[0], p[1], p[2]);
    bonesLocal(f.bodyBones);
    // a clip by keys over the trail's pose (FEAT-208, PLAN3 HM): one being edited in the Rig, else one saved for the
    // act the Rig plays or its gait ('walk' on the ground, 'fly' in the air: by its stride's or its wingbeat's phase)
    const air = d.mode === 'air';
    const RB = f.rigBody;
    RB.gait = air ? 'fly' : d.speed > 0.15 * k ? 'walk' : 'stand';
    const frac = (x) => ((x % 1) + 1) % 1;
    f.rig.phase = RB.phase = frac(air ? d.flapPhase ?? 0 : d.gait ?? 0);
    if (this.playOver(f, RB, f.editing ?? clipOf(RB, f.act ?? null), time)) {
      bonesFromLocal(f.bodyBones);
      this.framesFromBones(f);
    }
    f.headBone.userData.R.decompose(H.g.position, H.g.quaternion, _v);
    H.jaw.rotation.x = d.jaw * 0.85;
    H.tongue.position.z = 0.05 * H.Lj + d.tongue * 0.75 * H.L;
    H.tongue.visible = d.tongue > 0.02 || d.jaw > 0.25;
    for (const gl of H.g.userData.gills ?? []) gl.rotation.z = gl.userData.side * (0.05 + 0.08 * Math.max(0, Math.sin((d.time ?? 0) * 2)) + 0.25 * d.jaw);
    M.body.userData.glow.value = d.glow * (0.75 + 0.25 * Math.sin(time * 23)) + (d.hurtFlash > 0 ? 0.3 : 0);

    // --- legs (their IK on the bones, after any clip on the spine: the feet stay on the ground)
    const grounded = d.groundF;
    for (const L of f.legs) {
      this.poseLeg(f, d, L, world, grounded);
      bonesLocal(L.bones);
    }

    // --- wings (a clip 'wingbeat' on their arms by the wingbeat's phase, over the beat by code)
    const RW = f.rigWings;
    RW.phase = frac(d.flapPhase ?? 0);
    const KW = f.editing ?? (f.rig.noClips ? null : clipFor(RW.clipKey, 'wingbeat'));
    for (const W of f.wings) {
      this.poseWing(f, d, W);
      bonesLocal(W.bones);
    }
    if (this.playOver(f, RW, KW, time)) for (const W of f.wings) bonesFromLocal(W.bones);
    bonesWorld(f.bodyBones, f.root);
    bonesWorld(f.limbBones, f.root);

    // --- fire
    const breathing = d.breathT > 0;
    const m = d.mouth;
    const fl = f.fireLight;
    if (breathing) {
      fl.position.set(m[0] + dir[0] * 2.5, m[1] + dir[1] * 2.5, m[2] + dir[2] * 2.5);
      fl.intensity = 45 * k * k * (0.8 + 0.2 * Math.sin(time * 31));
      if (this.flames) {
        const L = d.jetLen ?? 8;
        const n = Math.min(90, Math.round(220 * dt * 60 * 0.4));
        for (let i = 0; i < n; i++) {
          const sp = 14 + Math.random() * 7;
          const spread = 0.12 + Math.random() * 0.1;
          const vx = dir[0] * sp + (Math.random() - 0.5) * sp * spread;
          const vy = dir[1] * sp + (Math.random() - 0.5) * sp * spread;
          const vz = dir[2] * sp + (Math.random() - 0.5) * sp * spread;
          const o = Math.random() * 0.4;
          this.flames.spawn(m[0] + dir[0] * o, m[1] + dir[1] * o, m[2] + dir[2] * o, vx, vy, vz, Math.min(0.9, (L / sp) * (0.7 + Math.random() * 0.5)), (0.2 + Math.random() * 0.35) * k, 0, 1);
        }
        for (let i = 0; i < 4; i++) this.flames.spawn(m[0], m[1], m[2], dir[0] * 16 + (Math.random() - 0.5) * 6, dir[1] * 16 + Math.random() * 3, dir[2] * 16 + (Math.random() - 0.5) * 6, 1 + Math.random(), 0.02 * k, 1, 1);
      }
    } else if (d.windT > 0 || d.glow > 0.05) {
      // smoke and a few flames licking from the jaws as it winds up
      fl.position.set(m[0], m[1], m[2]);
      fl.intensity = 6 * k * k * d.glow;
      if (this.flames && Math.random() < 0.6) this.flames.spawn(m[0] + (Math.random() - 0.5) * 0.2 * k, m[1], m[2] + (Math.random() - 0.5) * 0.2 * k, dir[0] * 1.5, 0.8, dir[2] * 1.5, 0.3, 0.1 * k, 0, 0.6);
    } else fl.intensity = 0;
    this.poseStains(f, d, world);
    void F;
  }

  /** The blood on its scales where it was hit (on the hit zones, so it moves with the body). */
  poseStains(f, d, world) {
    const S = d.stains ?? [];
    const st = f.stains;
    st.count = 0;
    if (!S.length) return;
    const zones = dragonZones(d, world);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const Z = new THREE.Vector3(0, 0, 1);
    const c = st.instanceColor.array;
    for (let i = 0; i < S.length && st.count < 40; i++) {
      const s = S[i];
      const at = dragonWoundPoint(d, s, world, zones);
      if (!at) continue;
      n.set(...at.n);
      q.setFromUnitVectors(Z, n).multiply(_q.setFromAxisAngle(Z, i * 2.4));
      p.set(...at.p).addScaledVector(n, 0.01 * d.k);
      const r = s.r * 2;
      m.compose(p, q, sc.set(r, r * 1.3, r));
      st.setMatrixAt(st.count, m);
      // fresh: bright red; drying dark over a few minutes
      const age = Math.min(1, Math.max(0, (world?.time ?? 0) - s.t) / 240);
      c[st.count * 3] = 0.42 - 0.26 * age;
      c[st.count * 3 + 1] = 0.02 + 0.03 * age;
      c[st.count * 3 + 2] = 0.02 + 0.02 * age;
      st.count++;
    }
    st.instanceMatrix.needsUpdate = true;
    st.instanceColor.needsUpdate = true;
  }

  /** A leg: the foot planted on the ground (or the wall) through the stride, swung forward between; 2-bone IK. */
  poseLeg(f, d, L, world, grounded) {
    const k = d.k;
    const F = f.frames;
    const gi = (L.front ? d.iShoulder : d.iHip) * 2;
    const fr = F[Math.min(F.length - 1, gi)];
    const out = fr.s.clone().multiplyScalar(L.side);
    const root = fr.p.clone().addScaledVector(out, fr.rx * 0.78).addScaledVector(fr.u, -fr.ry * 0.25);
    // horizontal forward and outward at the girdle
    const fwd = fr.t.clone();
    let foot;
    const onWall = d.mode === 'ground' && Math.abs(fr.t.y) > 0.5;
    if (grounded > 0.01 && !onWall) {
      const fh = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
      const oh = new THREE.Vector3(fh.z, 0, -fh.x).multiplyScalar(L.side * Math.sign(out.x * fh.z - out.z * fh.x || 1));
      const spread = (fr.rx + (0.55 + 0.25 * d.crouch) * k) * (L.front ? 1 : 1.05);
      const rest = root.clone().addScaledVector(oh, spread - fr.rx * 0.78).addScaledVector(fh, (L.front ? 0.3 : -0.05) * k);
      const moving = Math.min(1, d.speed / (0.6 * k));
      const stride = (1.3 + 0.12 * d.speed) * k * moving;
      const u = (((d.gait + L.phase) % 1) + 1) % 1;
      const duty = 0.62;
      let along;
      let lift = 0;
      if (u < duty) along = stride / 2 - (stride * u) / duty;
      else {
        const t = (u - duty) / (1 - duty);
        along = -stride / 2 + stride * t;
        lift = 0.3 * k * Math.sin(Math.PI * t) * moving;
      }
      rest.addScaledVector(fh, along);
      const gy = smoothGround(world, rest.x, rest.z, root.y + 0.5 * k);
      rest.y = gy + lift;
      foot = rest;
      // tucked in flight (and on the way there)
      if (grounded < 1) foot.lerp(this.tucked(fr, L, root, k), 1 - grounded);
    } else if (onWall) {
      // on a wall: the feet grip it, out to the sides and under the belly
      const u = (((d.gait + L.phase) % 1) + 1) % 1;
      const along = (u < 0.62 ? 0.35 - (0.7 * u) / 0.62 : -0.35 + (0.7 * (u - 0.62)) / 0.38) * k;
      foot = root.clone().addScaledVector(out, 0.55 * k).addScaledVector(fr.u, -(fr.ry + 0.15 * k)).addScaledVector(fwd, along + (L.front ? 0.3 : 0) * k);
    } else foot = this.tucked(fr, L, root, k);
    // limp (a ragdoll: ai/dragon.js limpPose): the leg where the ragdoll has it
    const RL = d.ragdoll && d.ragLegs?.[(L.front ? 'fore' : 'hind') + (L.side > 0 ? 'L' : 'R')];
    if (RL) {
      root.set(...RL.root);
      foot = new THREE.Vector3(...RL.foot);
      const knee = new THREE.Vector3(...RL.knee);
      const ankle = foot.clone();
      foot.addScaledVector(fr.u, -0.09 * k);
      _q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd, fr.u.clone().negate()).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)));
      setLeg(L, root, knee, ankle, foot, _q);
      return;
    }
    const ankle = foot.clone().addScaledVector(UP, 0.09 * k);
    // two-bone IK, the elbow/knee out and up (sprawling), elbows back, knees forward
    // (in flight the legs fold under the body: the joints point down and back)
    const pole = out.clone().multiplyScalar(grounded).addScaledVector(fr.u, 1.4 * grounded - 1).addScaledVector(fwd, L.front ? -0.35 - (1 - grounded) * 0.6 : 0.35 - (1 - grounded) * 0.8);
    const knee = ik(root, ankle, L.a, L.b, pole);
    const fyaw = Math.atan2(fwd.x, fwd.z) + L.side * (L.front ? 0.35 : 0.2) * (fwd.x * out.z - fwd.z * out.x > 0 ? -1 : 1);
    if (onWall) _q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd, fr.u.clone().negate()).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)));
    else _q.setFromEuler(_e.set(0, fyaw, 0));
    setLeg(L, root, knee, ankle, foot, _q);
  }

  /** Where a foot goes in flight: the front ones folded under the chest, the hind ones trailing. */
  tucked(fr, L, root, k) {
    return root.clone().addScaledVector(fr.t, L.front ? -0.35 * k : -1.2 * k).addScaledVector(fr.u, L.front ? -0.5 * k : -0.25 * k).addScaledVector(fr.s, L.side * 0.05 * k);
  }

  /**
   * A wing: its bones by the fold and the wingbeat (wingShape): the arm's three bones, the joints' balls, the thumb, a
   * bone a ray (x its length, y its bend by the air, z the skin's normal there), the billow. The skin follows on the GPU.
   */
  poseWing(f, d, W) {
    const k = d.k;
    const F = f.frames;
    const fr = F[Math.min(F.length - 1, d.iShoulder * 2 + 2)];
    const out = fr.s.clone().multiplyScalar(W.side);
    const upV = fr.u;
    const fwd = fr.t;
    const W0 = fr.p.clone().addScaledVector(upV, fr.ry * 0.72).addScaledVector(out, fr.rx * 0.5);
    const ph = (d.flapPhase ?? 0) * Math.PI * 2;
    // (a hurt wing beats weakly or not at all, and hangs half folded: wingPose)
    const P = wingPose(d, W.side > 0 ? 'wingL' : 'wingR', d.flapAmp ?? 0, Math.max(0, Math.min(1, d.fold ?? 0)));
    const S = this.wingShape(W, k, out, upV, fwd, W0, ph, P.amp, Math.max(0, Math.min(1, P.fold)), P.droop, d.flare ?? 0);
    const { pts, rays } = S;
    for (let b = 0; b < 3; b++) {
      W.arm[b].userData.R.compose(pts[b], _q.setFromUnitVectors(UP, S.dirs[b]), ONE);
      W.joint[b].userData.R.makeTranslation(pts[b].x, pts[b].y, pts[b].z);
    }
    W.thumb.userData.R.lookAt(_v.set(0, 0, 0), fwd.clone().negate(), upV).setPosition(pts[2]);
    // each ray's bone: its points at (t, t², 0) in it; z the skin's normal (across to the rays beside it)
    const NR = rays.length;
    const a = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let p = 0; p < NR; p++) {
      const q = rays[p];
      S.ray(Math.min(NR - 1, p + 1), 0.5, a).sub(S.ray(Math.max(0, p - 1), 0.5, c));
      n.crossVectors(q.dw, a).normalize();
      n.addScaledVector(q.dw, -n.dot(q.nrm) * S.bendK).normalize();
      const e = W.rayB[p].userData.R.elements, l = q.l, bl = S.bendK * l;
      e[0] = q.dw.x * l, e[1] = q.dw.y * l, e[2] = q.dw.z * l, e[3] = 0;
      e[4] = q.nrm.x * bl, e[5] = q.nrm.y * bl, e[6] = q.nrm.z * bl, e[7] = 0;
      e[8] = n.x, e[9] = n.y, e[10] = n.z, e[11] = 0;
      e[12] = q.base.x, e[13] = q.base.y, e[14] = q.base.z, e[15] = 1;
    }
    // the billow: a move without a turn (its anchor's taken off again by the skin's weights)
    const eb = W.billow.userData.R.elements, ea = W.anchor.userData.R.elements;
    eb.fill(0), ea.fill(0);
    eb[12] = W0.x + S.billow.x, eb[13] = W0.y + S.billow.y, eb[14] = W0.z + S.billow.z, eb[15] = 1;
    ea[12] = W0.x, ea[13] = W0.y, ea[14] = W0.z, ea[15] = 1;
    // (the leading edge's normal, the first time: in its arm's bones' frames, so it turns with them)
    if (!W.edgeN) {
      W.edgeN = true;
      n.subVectors(pts[1], pts[0]).cross(c.subVectors(pts[2], pts[0])).normalize();
      const I = W.geo.index.array, E = W.edge;
      for (let i = 0; i < I.length; i += 3) if (I[i] >= E && I[i + 1] >= E && I[i + 2] >= E && I[i] - E < 3 && I[i + 1] - E < 3 && I[i + 2] - E < 3) {
        const v = [pts[I[i] - E], pts[I[i + 1] - E], pts[I[i + 2] - E]];
        n.subVectors(v[1], v[0]).cross(c.subVectors(v[2], v[0])).normalize();
      }
      const N = W.geo.attributes.normal;
      for (let b = 0; b < 3; b++) {
        _q.setFromUnitVectors(UP, S.dirs[b]).invert();
        a.copy(n).applyQuaternion(_q);
        N.setXYZ(E + b, a.x, a.y, a.z);
      }
      N.needsUpdate = true;
    }
  }
}

/** The knee between root and end (lengths a, b), bending towards `pole`. */
function ik(root, end, a, b, pole) {
  const d = new THREE.Vector3().subVectors(end, root);
  let L = d.length();
  L = Math.max(Math.abs(a - b) + 1e-3, Math.min(a + b - 1e-3, L));
  d.normalize();
  const ca = (a * a + L * L - b * b) / (2 * a * L);
  const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const po = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return root.clone().addScaledVector(d, a * ca).addScaledVector(po, a * sa);
}

const _sv = new THREE.Vector3(), _sq = new THREE.Quaternion(), _e = new THREE.Euler();
/** A segment's bone (its +y from a to b; its part's length rest baked in it: stretched past it). */
function placeBone(R, a, b, rest) {
  _v.subVectors(b, a);
  const len = _v.length();
  _sq.setFromUnitVectors(UP, _v.normalize());
  R.compose(a, _sq, _sv.set(1, Math.max(1e-3, len) / rest, 1));
}

/** A leg's bones by its IK: the hip's ball at root, the thigh to the knee, the knee's ball, the shin to the ankle, the foot (turned by q). */
function setLeg(L, root, knee, ankle, foot, q) {
  L.hip.userData.R.makeTranslation(root.x, root.y, root.z);
  placeBone(L.thigh.userData.R, root, knee, L.a);
  L.knee.userData.R.makeTranslation(knee.x, knee.y, knee.z);
  placeBone(L.shin.userData.R, knee, ankle, L.b);
  L.foot.userData.R.compose(foot, q, ONE);
}
