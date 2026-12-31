/**
 * MakeHuman's CC0 eyes and teeth on the ICT head (FEAT-337, AAA A5): the other set beside the head's own eyeballs and teeth,
 * on a figure's looks (FEAT-337, WP-HEADID: face.mhEyes, face.mhTeeth; human.html `mhEyes=1`, `mhTeeth=1` sets them): his
 * own copy of the head then drawn without its own (ictHead.js IctHead.setHide; the near rung's shared copy keeps its own).
 * Their files: public/library/objects/anatomy/heads/ict-face/mh/ (MakeHuman's .obj, .mhmat and the eyes' texture as they
 * came, CC0: LICENSE.txt; eyesTeeth.json written by tools/authoring/mhEyesTeeth.mjs from fit.json's numbers).
 *  - the eyes: each vertex its eye's middle as the head is drawn now (the ICT eyeball's) plus its offset turned by his
 *    gaze (faceAnim.js G: as faceRig.js turns the head's own eyeballs), skinned as the eyeball;
 *  - the teeth: each vertex the ICT tooth vertex it hangs on as drawn now plus its offset (the lower row with the jaw),
 *    skinned as it; (WP-HEADID) painted from his looks: the shade (teethShade, his teeth set's), gold crowns and a set's
 *    own stains, the gaps between them (teethGap: each narrowed along the arch) and the missing ones (face.missing, the
 *    set's, his seed's: folded away as the head's own are; sim/teethVary.js toothMoves);
 *  - (WP-HEADID) the eyes' iris his: the texture's brown iris recoloured by his iris colour (the face's, else his seed's:
 *    garment.js IRIS_GLSL, the head's own eyes' colour), its pattern and pupil kept by their brightness.
 *
 *   loadMhEyesTeeth()                       → Promise of the fitted sets (the eyes' texture loaded); null when not found
 *   eyeVertices(S, centre, axes, gaze, out, aim) → the eyes' places (pure: the tests use it); aim each eye's own over the gaze
 *   mhToothOf(D, S)                         → each MakeHuman tooth vertex's ICT tooth (0..31, -1 none) by its anchor
 *   mhTeethPaint(D, S, face, ctx)           → { tooth, gone (by ICT tooth), rgb (linear, by vertex), shrink } from his looks
 *   mhTeethPlace(D, S, P, off, paint, out)  → the teeth's places: the missing folded, the gaps opened (pure)
 *   new MhEyesTeethOnFigure(fig, M, { eyes, teeth })  .paint(face, ctx), .update() each frame after the figure's, .dispose()
 *   wearMhEyesTeeth(fig)                    (rig.js each frame) his looks' sets made, painted, placed; none: dropped
 *
 * (FEAT-348) each eye its own aim over the gaze (the figure's EyeLife: the vergence, a lazy eye; operator/eyeLife.js), the
 * pupil by the light and tiredness on the texture (operator/eyeShade.js EYE_MH: uEyP the figure's material's).
 */
import * as THREE from 'three';
import { headToFigure, ictHeadReady } from './ictHead.js';
import { MH_URL } from './mhBrowsLashes.js';
import { matUnique } from '../render/materials.js';
import { patchShader } from '../render/shaderPatch.js';
import { mhEyeShader, splice, SKIN_RULES } from './skinA6.js';
import { IRIS_GLSL } from './garment.js';
import { FX_N, faceTeeth } from '../sim/faceSculpt.js';
import { HEAD_SHAPE, teethShadeRgb } from '../sim/headShape.js';
import { toothMoves, ictSlot, stripSlot } from '../sim/teethVary.js';
import { teethSet, teethSetReady } from '../people/body/teethSet.js';

let LOADING = null, READY = null;
export function loadMhEyesTeeth({ fetch: F = globalThis.fetch, base = MH_URL } = {}) {
  return (LOADING ??= (async () => {
    const r = await F(base + 'eyesTeeth.json');
    if (!r.ok) return null;
    const file = await r.json();
    if (file?.format !== 'mhEyesTeeth') return null;
    const E = file.sets.eyes;
    if (E?.texture) {
      E.map = await new THREE.TextureLoader().loadAsync(base + E.texture);
      E.map.colorSpace = THREE.SRGBColorSpace;
      E.map.anisotropy = 4;
    }
    return (READY = file.sets);
  })().catch(() => null));
}
/** The fitted sets if read (else null; loadMhEyesTeeth reads them). */
export const mhEyesTeethReady = () => READY;

/**
 * The eyes' places: S the eyes' set (side, local), centre [his left eye's xyz, his right's] (the space drawn in), axes per
 * side { x, y, z } (the head's frame there in that space), gaze [x (rad, + to his left), y (rad, + up)], aim (null, or [his
 * left's x, y, his right's x, y] added to the gaze: uEyA's). → out (flat xyz).
 */
export function eyeVertices(S, centre, axes, gaze = [0, 0], out = new Float32Array(S.n * 3), aim = null) {
  const T = [0, 1].map((s) => {
    const gx = gaze[0] + (aim?.[s * 2] ?? 0), gy = gaze[1] + (aim?.[s * 2 + 1] ?? 0);
    return [Math.cos(gy), Math.sin(gy), Math.cos(gx), Math.sin(gx)];
  });
  for (let i = 0; i < S.n; i++) {
    const s = S.side[i], C = centre[s], A = axes[s], [cp, sp, cy, sy] = T[s];
    const x = S.local[i * 3], y = S.local[i * 3 + 1], z = S.local[i * 3 + 2];
    // (faceRig.js's eyeball: pitched by the gaze's y, then turned by its x)
    const y1 = y * cp + z * sp, z1 = -y * sp + z * cp, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = C[k] + A.x[k] * x2 + A.y[k] * y1 + A.z[k] * z2;
  }
  return out;
}

/** Each MakeHuman tooth vertex's ICT tooth (D.teeth: 0..31, each row from his left) by the head vertex it hangs on; -1 none. Cached on S. */
export function mhToothOf(D, S) {
  if (S.tooth?.length === S.n) return S.tooth;
  const T = D?.teeth ?? [], out = new Int8Array(S.n).fill(-1);
  for (let i = 0; i < S.n; i++) {
    const a = S.anchor[i];
    for (let t = 0; t < T.length; t++) if (a >= T[t].s && a < T[t].s + T[t].c) (out[i] = t), (t = T.length);
  }
  return (S.tooth = out);
}
const HEX = (h) => (/^#[0-9a-f]{6}$/i.test(h ?? '') ? [1, 3, 5].map((j) => parseInt(h.slice(j, j + 2), 16) / 255) : null);
/**
 * MakeHuman's teeth painted from his looks (face, ctx { seed }): each ICT tooth's colour (his teeth set's slot colour, a
 * gold crown (the set's, or the face's gold teeth): headShape.json mhTeeth.gold, else the shade: sim/faceSculpt.js
 * faceTeeth (the slider over his set's) through headShape.js teethShadeRgb), whether it is gone (sim/teethVary.js
 * toothMoves: the face's missing, the set's missing, his seed's), and how much each is narrowed along the arch (the gaps:
 * teethGap × mhTeeth.gap). → { tooth (mhToothOf), gone: Uint8Array(32), rgb: Float32Array(n × 3) linear, shrink }.
 */
export function mhTeethPaint(D, S, face = null, ctx = {}, R = HEAD_SHAPE) {
  const tooth = mhToothOf(D, S), set = face?.teeth ? teethSet(face.teeth) : null;
  const M = toothMoves(face, ctx, set), ft = faceTeeth(face), shade = teethShadeRgb(ft.shade, R.teeth);
  const gold = new Set(ft.gold.map(stripSlot)), G = R.mhTeeth ?? {};
  const gone = new Uint8Array(32), col = [];
  for (let t = 0; t < 32; t++) {
    const i = ictSlot(t), s = set?.slots?.[i];
    gone[t] = M[i]?.gone ? 1 : 0;
    col[t] = (HEX(s?.colour) ?? (s?.state === 'gold' || gold.has(i) ? G.gold : null) ?? shade).map((c) => Math.pow(Math.max(0, c), 2.2));
  }
  const rgb = new Float32Array(S.n * 3);
  for (let v = 0; v < S.n; v++) rgb.set(col[tooth[v]] ?? col[0] ?? [1, 1, 1], v * 3);
  return { tooth, gone, rgb, shrink: Math.max(0, Math.min(1, ft.gap || 0)) * (G.gap ?? 0) };
}
/**
 * The teeth's places (pure): each vertex its anchor's place in P (flat xyz, the head as drawn) plus its offset (off, flat),
 * a missing tooth's folded onto its anchors (no offset: nothing to see), then each tooth narrowed along the arch about its
 * middle by paint.shrink (the arch's way at a tooth: from the tooth before it to the one after, across the xz plane). → out.
 */
export function mhTeethPlace(S, P, off, paint = null, out = new Float32Array(S.n * 3)) {
  const tooth = paint?.tooth, gone = paint?.gone;
  for (let i = 0; i < S.n; i++) {
    const a = S.anchor[i] * 3, g = tooth && gone[tooth[i]] ? 0 : 1;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = P[a + k] + g * off[i * 3 + k];
  }
  const s = paint?.shrink ?? 0;
  if (!(s > 0) || !tooth) return out;
  const C = new Float64Array(32 * 3), N = new Uint32Array(32);
  for (let i = 0; i < S.n; i++) {
    const t = tooth[i];
    if (t < 0) continue;
    N[t]++;
    for (let k = 0; k < 3; k++) C[t * 3 + k] += out[i * 3 + k];
  }
  for (let t = 0; t < 32; t++) if (N[t]) for (let k = 0; k < 3; k++) C[t * 3 + k] /= N[t];
  const near = (t, d) => {
    const base = t < 16 ? 0 : 16;
    for (let u = t + d; u >= base && u < base + 16; u += d) if (N[u]) return u;
    return t;
  };
  const A = new Float64Array(32 * 2);
  for (let t = 0; t < 32; t++) {
    if (!N[t]) continue;
    const a = near(t, -1), b = near(t, 1);
    const ax = C[b * 3] - C[a * 3], az = C[b * 3 + 2] - C[a * 3 + 2], l = Math.hypot(ax, az);
    if (l > 1e-9) (A[t * 2] = ax / l), (A[t * 2 + 1] = az / l);
  }
  for (let i = 0; i < S.n; i++) {
    const t = tooth[i];
    if (t < 0 || gone[t]) continue;
    const ax = A[t * 2], az = A[t * 2 + 1], d = (out[i * 3] - C[t * 3]) * ax + (out[i * 3 + 2] - C[t * 3 + 2]) * az;
    out[i * 3] -= s * d * ax;
    out[i * 3 + 2] -= s * d * az;
  }
  return out;
}

/** A set's offsets in the figure's bind space (the head's frame at each anchor: headToFigure), as mhBrowsLashes.js's. */
function bindOffsets(D, S) {
  const n = S.n, H0 = new Float32Array(n * 3), H1 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      H0[i * 3 + k] = D.pos[S.anchor[i] * 3 + k];
      H1[i * 3 + k] = H0[i * 3 + k] + S.off[i * 3 + k];
    }
  const a = headToFigure(H0, n), b = headToFigure(H1, n);
  for (let i = 0; i < n * 3; i++) b[i] -= a[i];
  return b;
}
/** The head's frame (bind space) at head-local point c: its x, y, z axes (headToFigure is linear above the jaw line). */
function frameAt(c) {
  const H = Float32Array.from([...c, c[0] + 1, c[1], c[2], c[0], c[1] + 1, c[2], c[0], c[1], c[2] + 1]), F = headToFigure(H, 4);
  const ax = (j) => [0, 1, 2].map((k) => F[j * 3 + k] - F[k]);
  return { x: ax(1), y: ax(2), z: ax(3) };
}
const partOf = (D, name) => D.parts.find((p) => p.name === name);
/** An eyeball's middle: its box's (the fit's: tools/authoring/mhEyesTeeth.mjs). */
const midOf = (P, p) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = p.s; i < p.s + p.c; i++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
  return lo.map((v, k) => (v + hi[k]) / 2);
};

/** The chosen sets on one figure's ICT head (fig: rig.js OperatorFigure; M: loadMhEyesTeeth's; which: { eyes, teeth }). */
export class MhEyesTeethOnFigure {
  constructor(fig, M, which = {}) {
    this.fig = fig;
    this.sets = Object.entries(M ?? {})
      .filter(([k]) => which[k])
      .map(([k, S]) => {
        const g = new THREE.BufferGeometry();
        g.setIndex(S.idx);
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S.n * 3), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(S.uv), 2));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(S.n * 4), 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(S.n * 4), 4));
        const m = S.material ?? {}, teeth = k === 'teeth';
        // (WP-HEADID: the teeth's colour his looks', a colour a vertex: paint)
        if (teeth) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(S.n * 3).fill(1), 3));
        // (the material library's, one of its own; no wandering colour, dirt or settled cover on it)
        const mat = matUnique('organic', { ...(S.map ? { map: S.map } : {}), ...(teeth ? { vertexColors: true } : {}), color: teeth ? '#ffffff' : m.tint ?? '#ffffff', rough: m.roughness ?? 0.4, metal: 0, vary: 0, settle: 0 });
        // (FEAT-341, AAA A6: the eye's shading on its own material: the cornea shell left out, the iris refracted, the
        // cornea's highlight, the limbal ring by angle; operator/skinA6.js mhEyeShader, by the tier's eyeShade)
        if (k === 'eyes' && S.map) {
          // (FEAT-348: the pupil by the light and tiredness: his own material's uEyP, operator/eyeShade.js EYE_MH)
          const uEyP = fig.mat?.userData?.uEyP;
          // (and on the material, for the WebGPU path's port: render/tslLook.js eyeNode)
          if (uEyP) mat.userData.uEyP = uEyP;
          // (WP-EYES2: the key light, the figure's; render/tslLook.js eyeNode too)
          for (const k of ['uEyK', 'uEyC']) if (fig.mat?.userData?.[k]) mat.userData[k] = fig.mat.userData[k];
          // (WP-HEADID: the iris his, by his material's face uniforms: uFX[0] the face's colour, uFace2.w his seed's)
          const GU = fig.mat?.userData?.garment, iris = !!(GU?.uFX && GU?.uFace2);
          patchShader(mat, iris ? 'mhEye:a6:iris' : 'mhEye:a6', (sh) => {
            mhEyeShader(sh);
            if (uEyP) sh.uniforms.uEyP = uEyP;
            // (WP-EYES2: the key light on it, the figure's: operator/eyeAim.js)
            for (const k of ['uEyK', 'uEyC']) if (fig.mat?.userData?.[k]) sh.uniforms[k] = fig.mat.userData[k];
            if (iris) mhIrisShader(sh, GU);
          });
        }
        const mesh = new THREE.SkinnedMesh(g, mat);
        mesh.name = 'mh-' + k;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.visible = false;
        return { key: k, S, mesh, geo: null, ver: -1, gaze: null, R: null, paint: null };
      });
  }
  /** The teeth painted from his looks (mhTeethPaint: the colours now, the missing and the gaps at the next update). */
  paint(face = null, ctx = {}) {
    const D = ictHeadReady();
    for (const o of this.sets) {
      if (o.key !== 'teeth' || !D) continue;
      o.paint = mhTeethPaint(D, o.S, face, ctx);
      const c = o.mesh.geometry.getAttribute('color');
      c.array.set(o.paint.rgb);
      c.needsUpdate = true;
      o.ver = -1;
    }
    return this;
  }
  /** The sets placed on the head as drawn now, the eyes turned by his gaze; shown with the head. */
  update() {
    const f = this.fig, head = f.ictMesh, D = ictHeadReady();
    for (const o of this.sets) {
      // (on his own copy only: the near rung's shared copy keeps the head's own eyes, WP-HEADID)
      const on = !!(D && head && f.ictOn && head.visible && head.geometry === f.ictHead?.geometry);
      o.mesh.visible = on;
      if (!on) continue;
      if (o.mesh.parent !== head.parent) {
        head.parent.add(o.mesh);
        o.mesh.bind(head.skeleton, head.bindMatrix);
      }
      const src = head.geometry, P = src.getAttribute('position'), S = o.S;
      // (FEAT-348: each eye its own aim over the gaze, operator/eyeAim.js)
      const G = f.face?.G ?? [0, 0], aim = f.eyeLife?.aim ?? [0, 0, 0, 0], gaze = o.key === 'eyes' ? [G[0], G[1], ...aim] : null;
      if (o.geo === src && o.ver === P.version && (!gaze || (o.gaze && gaze.every((v, j) => o.gaze[j] === v)))) continue;
      const parts = o.key === 'eyes' ? [partOf(D, 'eyeL'), partOf(D, 'eyeR')] : null;
      if (o.geo !== src) {
        // (skinned as the head vertex each hangs on: the eyes as their eyeball's first vertex)
        const SI = src.getAttribute('skinIndex').array, SW = src.getAttribute('skinWeight').array;
        const si = o.mesh.geometry.getAttribute('skinIndex'), sw = o.mesh.geometry.getAttribute('skinWeight');
        for (let i = 0; i < S.n; i++) {
          const a = parts ? parts[S.side[i]].s : S.anchor[i];
          for (let k = 0; k < 4; k++) (si.array[i * 4 + k] = SI[a * 4 + k]), (sw.array[i * 4 + k] = SW[a * 4 + k]);
        }
        si.needsUpdate = sw.needsUpdate = true;
      }
      const p = o.mesh.geometry.getAttribute('position'), a = p.array;
      if (parts) {
        o.R ??= parts.map((q) => frameAt(midOf(D.pos, q)));
        eyeVertices(S, parts.map((q) => midOf(P.array, q)), o.R, gaze, a, aim);
      } else {
        o.R ??= bindOffsets(D, S);
        // (WP-HEADID: his missing teeth folded away, the gaps between them opened: mhTeethPlace)
        mhTeethPlace(S, P.array, o.R, o.paint, a);
      }
      p.needsUpdate = true;
      o.mesh.geometry.computeVertexNormals();
      o.geo = src;
      o.ver = P.version;
      o.gaze = gaze;
    }
  }
  dispose() {
    for (const o of this.sets) {
      o.mesh.parent?.remove(o.mesh);
      o.mesh.geometry.dispose();
      o.mesh.material.dispose();
    }
    this.sets = [];
  }
}

/**
 * (WP-HEADID) MakeHuman's iris recoloured his (patchShader's, after mhEyeShader): within the iris (a6Er < 1) the texture's
 * colour by his iris colour (garment.js IRIS_GLSL: the face's, else his seed's) times its brightness over the texture's
 * mean iris brightness (skin.json mhEye.irisLum), so its fibres and the pupil stay; GU his material's garment uniforms.
 */
export function mhIrisShader(sh, GU) {
  const ME = SKIN_RULES.mhEye;
  sh.uniforms.uFX = GU.uFX;
  sh.uniforms.uFace2 = GU.uFace2;
  sh.fragmentShader = splice(
    sh.fragmentShader,
    [
      ['#include <common>', `#include <common>
uniform vec4 uFX[${FX_N}];uniform vec4 uFace2;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
${IRIS_GLSL}`],
      ['diffuseColor*=sampledDiffuseColor;', `diffuseColor*=sampledDiffuseColor;
{float im=1.-smoothstep(${ME.irisEdge[0].toFixed(3)},${ME.irisEdge[1].toFixed(3)},a6Er);float il=dot(sampledDiffuseColor.rgb,vec3(.2126,.7152,.0722))/${ME.irisLum.toFixed(4)};diffuseColor.rgb=mix(diffuseColor.rgb,irisC()*il,im);}`],
    ],
    'MakeHuman iris',
  );
}

/**
 * (rig.js each frame, WP-HEADID) MakeHuman's eyes and teeth on his looks: face.mhEyes, face.mhTeeth (fig.faceNow). The sets
 * read once (none yet: read, his own drawn meanwhile); on his own ICT head (fig.ictHead) the chosen ones made, his own copy
 * drawn without the head's own (IctHead.setHide), the teeth painted again when his face (or its teeth set, once read)
 * changes, placed each frame. None chosen, or no ICT head: dropped, his own back. → fig.mhET or null.
 */
export function wearMhEyesTeeth(fig) {
  const f = fig.faceNow ?? null, want = { eyes: !!f?.mhEyes, teeth: !!f?.mhTeeth };
  const key = (want.eyes ? 'eyes' : '') + (want.teeth ? '+teeth' : '');
  const M = key ? READY : null;
  if (key && !M) loadMhEyesTeeth();
  if (!key || !M || !fig.ictHead) {
    if (fig.mhET) fig.mhET.dispose(), (fig.mhET = null);
    fig.ictHead?.setHide([]);
    return null;
  }
  if (fig.mhET?.key !== key) {
    fig.mhET?.dispose();
    fig.mhET = new MhEyesTeethOnFigure(fig, M, want);
    fig.mhET.key = key;
  }
  const E = fig.mhET, ready = f?.teeth ? teethSetReady(f.teeth) : true;
  if (E.face !== f || E.setReady !== ready) {
    E.face = f;
    E.setReady = ready;
    E.paint(f, fig.faceCtxNow ?? {});
  }
  fig.ictHead.setHide(Object.keys(want).filter((k) => want[k]));
  E.update();
  return E;
}
