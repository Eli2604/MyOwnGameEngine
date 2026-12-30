import * as THREE from 'three';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

/**
 * The fur close up (WP-HUMANLABFIX, round 357, FEAT-454; the lead's shot of the lab's dog: its coat blocky and square at that
 * range and over its eyes. WP-FURCLOSE2, round 360: the next shot, still a mosaic of dithered square cells with a
 * stair-stepped outline). Shared by every shell coat (render/dogs.js, render/animals.js, render/beasts.js and their WebGPU
 * ports render/tslFur.js, render/tslBeastShell.js); the numbers in src/files/rules/fur.json close and face.
 *
 *  - **Round, tapered strands at the close rungs.** Past the rules' far distance a shell's strands are what they were: a cell
 *    of the surface a strand, cut square where it ends (cheap, nothing changed far off). Within close.near they are round:
 *    each a ball about a point jittered in its cell, sliced by the shell, its radius tapering to its tip (close.taper), its
 *    last share (close.tip) fading out. Its cells finer (close.fine × the coat's density, a whole number: they nest in the
 *    old cells) where a fine cell is over close.px[1] pixels, the old cell's one round strand under px[0].
 *  - **No pixel mosaic** (WP-FURCLOSE2). What read as dithered squares: (1) the rung chosen pixel by pixel by a still dither,
 *    the two cuts interleaved in a speckle: now each old cell (a whole strand's place) takes one or the other by its own hash,
 *    and the fine or coarse strands likewise; (2) the undercoat (the first shell, never cut) shaded a flat colour a cell:
 *    a 4.5 mm square mosaic on a dog. Now a smooth mottle there (close.mottle), darker as the strands' shade (close.ao[0]).
 *  - **Soft edges.** Each strand's coverage worked out from its distance and the pixel's size (at least close.soft of its
 *    radius): alpha to coverage where the target being drawn into has samples (uFcAa.x, set before each draw: the editor
 *    stage's MSAA target, an antialiased canvas; as the hair cards' cardMsaa), else a dither against it that moves each frame
 *    under the TAA (VEL_OUT; uFcAa.y the frame), so its history resolves it into a soft edge; still without either.
 *  - **Root occlusion and round strands**: a strand from close.ao[0] at its root to 1 at ao[1] of the shells, darker to its
 *    rim (close.round): a lit cylinder, not a flat disc.
 *  - **More shells close up** (close.shells): the coats' shells built with `between` more between each two (their places
 *    after the far rungs' own, so the first n are as they were); within shells.near m all drawn (shellsAt).
 *  - **The short coat** (WP-FURCLOSE3, round 362; the lead's shot: the dog's muzzle a grey cylinder with a grid on it; rules
 *    fur.json short). Short strands on the lattice, standing straight up, were seen end on: rows and columns of dots, each
 *    cell its own shade. Where the fur (the shader's own length, the optional L of furCloseGlsl) is under short.len[0] m the
 *    close rung draws a fine grain instead (two octaves of smooth noise, short.grain × the coat's density), each shell
 *    covering where the grain is over its threshold (short.cover from the root to the tips), soft by the pixel; over len[1]
 *    the round strands; between by a smooth noise (no squares). The far rungs as they were.
 *  - **Short fur round the eyes, the muzzle and the nose** (`shortFaceFur`): each furred part's vertices a share of the fur's
 *    length (aFurK, 1 elsewhere) by their distance from the eyes (× the eye's own radius) and from the nose (the front-most fur
 *    within face.noseReach × the eyes' spacing; × the eyes' distance to it), never under face.min. The shells over the eyes
 *    lie flat, the eyes and the nose show. render/animals.js mergeCreature carries it into the merged fur's length (aFurA.x)
 *    and keeps it (groomRest.face) for the coat cards: none where the fur is shorter than face.card (render/coatCards.js).
 *
 *   FUR_CLOSE                       the rules (fur.json close)
 *   FUR_CLOSE_GLSL                  the GLSL, after #include <common>: uFcAa, fcVary, fcAo, fcH(p), fcIgn(p), fcN(p),
 *                                   fcDither(), fcV(x) (the strand's shade: fcVary where set, else x), fcStrand(gP, S, w, s,
 *                                   q, len) (→ its coverage; out q its cell, len its length)
 *   furCloseGlsl(gP, D, s, q, len, far, L)  the GLSL statement in a shell's colour (before the old cut): at the close rungs the
 *                                   round strands' cut (q and len set to its cell's; fcVary, fcAo, diffuseColor.a), else `far`
 *                                   (the old cut as it was). The shader shades by fcV(its hash) × fcAo. L (optional, an
 *                                   expression): the fur's length there (m): the short coat's grain where it is short
 *                                   (WP-FURCLOSE3)
 *   FUR_SHORT                       the rules (fur.json short)
 *   FC_U, furCloseAa(renderer)      the shared uniforms (uFcAa) and their setting before a draw; furCloseMaterial(m) a shell's
 *                                   or a card's material set for it (alpha to coverage, the setting before its draws)
 *   shellPlaces(n), closeShellCount(n), shellsAt(n, d), setShellCount(mesh, n)   the shells close up
 *   (the WebGPU path's: render/tslFur.js furCloseTsl, kept there: this file is the WebGL path's too, which loads no TSL)
 *   shortFaceFur(F)                 the creature F's fur shortened round its eyes and nose (its furred parts' aFurK) → bool
 *   FUR_FACE                        the rules (fur.json face)
 */
export const FUR_CLOSE = FUR_RULES.close;
export const FUR_FACE = FUR_RULES.face;
/** The short coat's rules (fur.json short, WP-FURCLOSE3). */
export const FUR_SHORT = FUR_RULES.short;
const C = FUR_CLOSE;
const SC = FUR_SHORT;
const gl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** The shared uniforms: uFcAa x 1 where the target has samples (alpha to coverage), y the frame (0..63, the TAA's dither). */
export const FC_U = { uFcAa: { value: new THREE.Vector2(0, 0) } };
/** Set before a draw (a fur material's onBeforeRender): alpha to coverage where the target being drawn into has samples. */
export function furCloseAa(r) {
  const t = r?.getRenderTarget?.();
  const on = t ? (t.samples ?? 0) > 0 : !!r?.getContext?.()?.getContextAttributes?.()?.antialias;
  FC_U.uFcAa.value.set(on ? 1 : 0, (r?.info?.render?.frame ?? 0) % 64);
}
/** A shell's or a card's material set for the close strands' edges: alpha to coverage (used only where there are samples). */
export function furCloseMaterial(m) {
  m.alphaToCoverage = true;
  m.onBeforeRender = furCloseAa;
  return m;
}

export const FUR_CLOSE_GLSL = `
uniform vec2 uFcAa;
float fcVary = -1.0;
float fcAo = 1.0;
float fcH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// (interleaved gradient noise: a dither by the pixel)
float fcIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float fcN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fcH(i), fcH(i + vec3(1, 0, 0)), f.x), mix(fcH(i + vec3(0, 1, 0)), fcH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fcH(i + vec3(0, 0, 1)), fcH(i + vec3(1, 0, 1)), f.x), mix(fcH(i + vec3(0, 1, 1)), fcH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// (the edge's dither: moving each frame under the TAA, whose history averages it into a soft edge; else still)
float fcDither() {
#ifdef VEL_OUT
  return fcIgn(gl_FragCoord.xy + 5.588238 * uFcAa.y);
#else
  return fcIgn(gl_FragCoord.xy);
#endif
}
// (WP-FURCLOSE3: the short coat's grain, two octaves of smooth noise: no lattice, no cell's own shade)
float fcGrain(vec3 p) { return fcN(p) * 0.6 + fcN(p * 2.7 + 5.3) * 0.4; }
// (a strand's shade: the close rung's where it set one, else the shader's own hash)
float fcV(float x) { return fcVary < 0.0 ? x : fcVary; }
// (a round strand about a point jittered in its cell (cells S a metre, w the pixel in cells), tapering to its tip, its last
// share fading: its coverage; its root's occlusion and its round shade into fcAo)
float fcStrand(vec3 gP, float S, float w, float s, out vec3 q, out float len) {
  vec3 p = gP * S;
  q = floor(p);
  len = ${gl(C.len[0])} + ${gl(C.len[1])} * fcH(q);
  vec3 f = fract(p) - 0.5 - (vec3(fcH(q + 1.3), fcH(q + 2.7), fcH(q + 4.1)) - 0.5) * ${gl(C.jitter)};
  float t = s / max(len, 0.05);
  float r = ${gl(C.r)} * (1.0 - ${gl(C.taper)} * clamp(t, 0.0, 1.0));
  float d = length(f);
  float a = clamp((r - d) / max(w, ${gl(C.soft)} * r) + 0.5, 0.0, 1.0) * (1.0 - smoothstep(${gl(1 - C.tip)}, 1.0, t));
  float e = clamp(d / max(r, 1e-4), 0.0, 1.0);
  fcAo = mix(${gl(C.ao[0])}, 1.0, smoothstep(0.0, ${gl(C.ao[1])}, s)) * (1.0 - ${gl(C.round)} * e * e);
  return a;
}
`;

/**
 * (WP-FURCLOSE3) The short coat's part of the close cut: where the fur is short (fcShort, chosen by furCloseGlsl by a smooth
 * noise between short.len[0] and len[1], not by cell: no squares), a fine grain (short.grain × the coat's density D) each shell
 * covers where it is over its threshold (short.cover, the root's to the tips'), soft by the pixel (fcPf: the pixel in fine
 * cells); q its grain cell (a groom's thinning by it: no square holes), the strand's shade the grain, the root's shade by the
 * shell. WP-ANIMALHEADS: where the grain is finer than a pixel (its cell under short.minPx pixels, by the old cell's hash) its
 * coverage would be a fraction everywhere (alpha to coverage's pattern, a hatching): there the shells up to short.solid are
 * drawn whole and those over it go (a sleek coat). Opens an `if (fcShort) { … } else {` the round strands go in (furCloseGlsl
 * closes it).
 */
const shortCoatGlsl = (gP, D, s, q) => `
      if (fcShort) {
        float fcGs = (${D}) * ${gl(SC.grain)};
        float fcG = fcGrain(${gP} * fcGs);
        ${q} = floor(${gP} * fcGs);
        fcVary = fcG;
        fcAo = mix(${gl(C.ao[0])}, 1.0, smoothstep(0.0, ${gl(C.ao[1])}, ${s}));
        if (${s} > 0.01) {
          if (smoothstep(${gl(SC.minPx[0])}, ${gl(SC.minPx[1])}, fcPx / ${gl(SC.grain)}) > fcH(fcQ0 + 6.6)) {
            float fcCov = clamp((fcG - mix(${gl(+(1 - SC.cover[0]).toFixed(4))}, ${gl(+(1 - SC.cover[1]).toFixed(4))}, ${s})) / max(fcPf * ${gl(SC.grain / C.fine)}, ${gl(SC.soft)}) + 0.5, 0.0, 1.0);
            if (uFcAa.x > 0.5) {
              if (fcCov < ${gl(C.msaaCut)}) discard;
              diffuseColor.a = fcCov;
            } else if (fcCov <= fcDither()) discard;
          } else if (${s} > ${gl(SC.solid)}) discard;
        }
      } else {`;

/**
 * The close rung's cut in a shell's colour chunk: gP the strand's point, D the density (expressions), s the shell, q and len
 * the shader's own variables (its cell and length, reassigned to the round strand's at the close rung), far the old cut's
 * statement (kept as it was past the close rung). The pixel's distance from vViewPosition (every lit material's). The
 * derivatives first, before any branch. WP-ANIMALHEADS: an old cell under close.minPx pixels takes the far cut too (round
 * strands finer than a pixel: a fractional coverage everywhere, alpha to coverage's pattern or the dither's stipple).
 */
export const furCloseGlsl = (gP, D, s, q, len, far, L = null) => `{
    float fcPf = max(length(fwidth(${gP} * (${D}))) * ${gl(C.fine)}, 1e-5);
    vec3 fcQ0 = floor(${gP} * (${D}));
    // (the old cell in pixels)
    float fcPx = ${gl(C.fine)} / fcPf;
    bool fcNear = 1.0 - smoothstep(${gl(C.near)}, ${gl(C.far)}, length(vViewPosition)) > fcH(fcQ0 + 7.7) && smoothstep(${gl(C.minPx[0])}, ${gl(C.minPx[1])}, fcPx) > fcH(fcQ0 + 3.3);${L ? `
    bool fcShort = fcNear && 1.0 - smoothstep(${gl(SC.len[0])}, ${gl(SC.len[1])}, ${L}) > fcN(${gP} * (${D}) * 0.7 + 9.0);` : ''}
    if (fcNear) {${L ? shortCoatGlsl(gP, D, s, q) : ''}
      bool fcFine = smoothstep(${gl(C.px[0])}, ${gl(C.px[1])}, 1.0 / fcPf) > fcH(fcQ0 + 5.1);
      float fcS = (${D}) * (fcFine ? ${gl(C.fine)} : 1.0);
      if (${s} > 0.01) {
        float fcCov = fcStrand(${gP}, fcS, fcFine ? fcPf : fcPf / ${gl(C.fine)}, ${s}, ${q}, ${len});
        if (uFcAa.x > 0.5) {
          if (fcCov < ${gl(C.msaaCut)}) discard;
          diffuseColor.a = fcCov;
        } else if (fcCov <= fcDither()) discard;
      } else {
        // (the undercoat: a soft mottle, not a flat colour a cell; in the strands' shade)
        fcVary = fcN(${gP} * fcS * ${gl(C.mottle)});
        fcAo = ${gl(C.ao[0])};
      }${L ? '\n      }' : ''}
    } else {
      ${far}
    }
  }`;

/* ───────────────────────── more shells close up ───────────────────────── */

const SH = C.shells;
/** The shells' places (aShell): n evenly from the skin to the tips, then `between` more between each two (the close rung's). */
export function shellPlaces(n, between = SH.between) {
  const out = [];
  for (let k = 0; k < n; k++) out.push(k / Math.max(1, n - 1));
  if (n > 1) for (let j = 1; j <= between; j++) for (let k = 0; k < n - 1; k++) out.push((k + j / (between + 1)) / (n - 1));
  return Float32Array.from(out);
}
/** How many shells there are of n at the close rung (n and those between). */
export const closeShellCount = (n, between = SH.between) => (n > 1 ? n + (n - 1) * between : n);
/** The shells drawn of n at d m from the eye (null: unknown, n): all of them within the rules' shells.near. */
export const shellsAt = (n, d) => (d != null && d < SH.near ? closeShellCount(n) : n);
/** A shells' mesh's count drawn (an InstancedMesh's count, else its geometry's instance count). */
export function setShellCount(m, n) {
  if (m.isInstancedMesh) {
    if (m.count !== n) m.count = Math.min(n, m.instanceMatrix.count);
  } else if (m.geometry && m.geometry.instanceCount !== n) m.geometry.instanceCount = Math.min(n, m.geometry.attributes.aShell?.count ?? n);
}

/* ───────────────────────── the face's short fur ───────────────────────── */

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _b = new THREE.Box3();
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
};

/** A furred part's own length share (aFurK, one a vertex, 1: its fur as long as its part's): render/dogs.js, render/animals.js furred. */
export function furKAttribute(geo) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aFurK', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  return geo;
}

/**
 * The creature F's fur short round its eyes and its nose (its rest pose: call it as it is built, before it is posed or
 * merged): each furred part's aFurK (render/dogs.js, render/animals.js furred) by the rules' face. F.eyes its eyes (none: left
 * as it is). → true when shortened; F.faceFur { eyes: [{ c, r }], nose } in its root's frame.
 */
export function shortFaceFur(F, R = FUR_FACE) {
  const eyes = (F?.eyes ?? []).filter((e) => e?.isObject3D);
  if (!eyes.length || !F.root) return false;
  F.root.updateMatrixWorld(true);
  _inv.copy(F.root.matrixWorld).invert();
  const E = [];
  for (const e of eyes) {
    _b.setFromObject(e);
    if (_b.isEmpty()) continue;
    _b.applyMatrix4(_inv);
    const s = _b.getSize(new THREE.Vector3());
    E.push({ c: _b.getCenter(new THREE.Vector3()), r: Math.max(s.x, s.y, s.z) / 2 });
  }
  if (!E.length) return false;
  const parts = [];
  F.root.traverse((o) => o.isInstancedMesh && o.geometry?.attributes?.aFurK && parts.push(o));
  if (!parts.length) return false;
  const mid = E.reduce((a, e) => a.add(e.c), new THREE.Vector3()).divideScalar(E.length);
  const spacing = E.length > 1 ? Math.max(...E.map((e) => e.c.distanceTo(mid))) * 2 : E[0].r * 6;
  const reach = R.noseReach * spacing;
  // (each part's vertices in the root's frame)
  const rest = parts.map((o) => {
    _m.multiplyMatrices(_inv, o.matrixWorld);
    const P = o.geometry.attributes.position, out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) _v.fromBufferAttribute(P, i).applyMatrix4(_m).toArray(out, i * 3);
    return out;
  });
  // (the nose: the front-most fur (+z, the creature's rest frame) near the eyes)
  let nose = null;
  for (const a of rest)
    for (let i = 0; i < a.length; i += 3) {
      _v.fromArray(a, i);
      if (_v.distanceTo(mid) <= reach && (!nose || _v.z > nose.z)) nose = _v.clone();
    }
  const L = nose ? Math.max(nose.distanceTo(mid), 1e-3) : 0;
  parts.forEach((o, k) => {
    const a = rest[k], K = o.geometry.attributes.aFurK;
    for (let i = 0; i < K.count; i++) {
      _v.fromArray(a, i * 3);
      let t = 1;
      for (const e of E) t = Math.min(t, ss(e.r * R.eye[0], e.r * R.eye[1], _v.distanceTo(e.c)));
      if (nose) t = Math.min(t, ss(L * R.nose[0], L * R.nose[1], _v.distanceTo(nose)));
      K.setX(i, R.min + (1 - R.min) * t);
    }
    K.needsUpdate = true;
  });
  F.faceFur = { eyes: E.map((e) => ({ c: e.c.toArray(), r: e.r })), nose: nose?.toArray() ?? null };
  return true;
}
