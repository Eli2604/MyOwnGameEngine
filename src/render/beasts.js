import * as THREE from 'three';
import { SPECIES, COATS } from '../files/creatures.js';
import { gaitOf } from '../sim/animals.js';
import { CREATURE_WX, COAT_WX_DECL, coatWeather, furSelfShadow, FUR_VERT_DECL, FUR_FRAG_DECL, furVertTan, furFragLight, furUniforms, WET_GLOSS } from './furShade.js';
import { COAT_VERT_DECL, COAT_VERTEX, COAT_FRAG_DECL, COAT_OFF, coatLook } from './furGroom.js';
import { patchShader } from './shaderPatch.js';
import { cullSkinned } from './culling.js';
import { FIGURE_FILE, figureFile, figureFileNow, readFigure } from '../objects/figureFile.js';
import { libraryId } from '../objects/libraryIds.js';
import { tuned } from '../rig/rigTuning.js';
import { groomBare, resolveGroom } from '../sim/groom.js';
import { FUR_RULES, hideRegions, hideGroom, kindFlows, beastGroom, ownGroomKey } from '../sim/kindGroom.js';
import { coatZones } from '../sim/coatZones.js';
import { furShadow, furShellDepth } from './furShadow.js';
import { FUR_CLOSE_GLSL, FC_U, furCloseGlsl, furCloseMaterial, shellPlaces, closeShellCount } from './furClose.js';
import { gaitNums, gaitValue, kindGait, legSwing, legTurn, hoofDown, hoofFeetOf } from '../sim/hoofGait.js';
import { TACK } from '../sim/animalTack.js';
import { hoofDigitTemplate, beastDigitState, CREATURE_DIGITS } from './creatureDigits.js';
import { beastFaceTemplate, beastCreatureFace, creatureFaceLod } from './creatureFace.js';

/**
 * A hoofed beast's hooves' bones and skin (FEAT-202, WP-CREATUREDIGITS; render/creatureDigits.js hoofDigitTemplate): the
 * pastern and the coffin joint a leg under its bone 3 (the fetlock), its hide and its hooves below the pastern theirs; for
 * the species of the rules (creatureDigits.json hoof.species), once for each hide and its bones' places (every coat and
 * variant sharing them). null: none (the others, a figure without the legs' bones).
 */
const HOOF_SKIN = new WeakMap(); // the hide's skinIndex array → Map(the bones' places → { digits, hide, plain })
function hoofDigits(sp, bones, H, P) {
  if (!CREATURE_DIGITS.hoof.species.includes(sp) || !H?.attributes?.skinIndex) return null;
  let M = HOOF_SKIN.get(H.attributes.skinIndex.array);
  if (!M) HOOF_SKIN.set(H.attributes.skinIndex.array, (M = new Map()));
  const key = JSON.stringify(bones.map((b) => b.pos)) + '|' + (P?.attributes?.skinIndex ? P.attributes.position.array.length : 0);
  if (M.has(key)) return M.get(key);
  const geo = (G) => (G?.attributes?.skinIndex ? { position: G.attributes.position.array, skinIndex: G.attributes.skinIndex.array, skinWeight: G.attributes.skinWeight.array } : null);
  const D = hoofDigitTemplate(bones, { hide: geo(H), plain: geo(P) });
  const attrs = (x) => (x ? { skinIndex: new THREE.Uint16BufferAttribute(x.skinIndex, 4), skinWeight: new THREE.BufferAttribute(x.skinWeight, 4) } : null);
  const out = D ? { digits: D, hide: attrs(D.skin.hide), plain: attrs(D.skin.plain) } : null;
  M.set(key, out);
  return out;
}

/**
 * The hoofed animals and the fox drawn (PLAN3 Z: red deer, wild boar, horses, cattle, sheep, the
 * red fox, the war elephant; WP-GOAT the goat, its figure made by scripts/creatureFigures/makeGoat.mjs; library/models/animal.json, sim/herds.js): each one skin over a skeleton, not a
 * body of parts. Their bodies are files (FEAT-200, PLAN3 GY): each species' figure.glb beside its 📦
 * library object (public/library/objects/creatures/animals/<species>/: objects/figureFile.js), read here and
 * drawn as it is; no code builds them.
 *
 *  - The figure file: the skeleton (body, hips, chest, the neck in two, the head and jaw, the ears,
 *    the tail in four, each leg in four, an elephant's trunk in four, a knight's lance and shield),
 *    and per variant (a coat, male or not, its tack: a saddle, a knight's barding, a howdah) its hide
 *    and its plain parts, skinned; what the variants share (the hide's shape) kept once. The hide:
 *    the body lofted from the buttock to the poll, the head, the legs through their stations into
 *    the hooves, the tail, the ears; its coat's colours by vertex (a deer's pale rump, a horse's
 *    points, its blaze and socks, a Hereford's white face, a fox's bib), its hair by vertex (aHair:
 *    length, pattern, long: a mane, a tail). The plain parts: hooves, eyes, noses, antlers, horns,
 *    tusks, a horse's saddle, bridle and reins, a caparison, a howdah (a horse's saddle, bridle, reins and its knight's
 *    barding no longer drawn from them: its kit's, render/animalTack.js, FEAT-461 and FEAT-465; the knight's lance and
 *    shield still the barding variant's, knightArms). Its look by species (the
 *    file's look: the shells of fur, the strands' density, roughness, sheen, curl, bump, how far
 *    the legs fold).
 *  - Its coat drawn: a Holstein's patches and a dapple grey's dapples in the shader; fur as shells
 *    (the hide drawn again a little further out, its strands where a noise is long enough: short
 *    and sleek on a horse, bristly on a boar, curly clumps of wool on a sheep, long streaks in a
 *    mane and a tail).
 *  - Two draws a creature (its fur's shells instanced); its geometry read once for each species,
 *    coat, sex and tack, shared by every one of them (each its own skeleton); far off fewer shells,
 *    no shadow.
 *  - The file read when the first of a species is drawn (or asked for: beastFiguresReady); till it
 *    has come none of them is built (render/animals.js waits for it: a frame or two at a scene's
 *    start). In node it is read from the project's folder at once.
 *  - Its gaits (sim/animals.js gaitOf): a walk (four beats, lateral sequence), a trot (diagonal
 *    pairs), a canter (three beats, rocking), a gallop (rotary, the spine flexing on a deer, a fox, a
 *    boar; a moment of suspension); the fore leg's knee and the hind's hock folding as it swings.
 *    Its acts: grazing (head down, chewing, a step at a time), rooting (a boar's snout working the
 *    ground), looking up and alert (head high, ears forward, a deer's tail up), lying with its legs
 *    folded under (chewing the cud), a horse dozing on three legs, a stag's bellow, a boar's charge
 *    (head low) and its tusks, a fox stalking low, its mousing jump, sitting, curled up, eating; a goat browsing a
 *    shrub or a low branch, its head up in it, now and then up on its hind legs (browse; a.rear).
 */
const TAU = Math.PI * 2;
const LEGS = ['LF', 'RF', 'LH', 'RH'];

/* ─────────────────────────────── the figures, from their files ─────────────────────────────── */

/** The 📦 library object whose figure.glb a species' body is (its species' own `object` where it names one: the goat's, src/files/rules/goat.json). */
export const beastObjectId = (sp) => libraryId(SPECIES[sp]?.object ?? sp);
/** The species drawn so (the hoofed and the fox). */
export const BEAST_SPECIES = ['horse', 'deer', 'cattle', 'sheep', 'goat', 'boar', 'fox', 'elephant'];

const FIGURES = new Map(); // species → its figure read | a Promise of it | Error (asked again after RETRY_MS)
const RETRY_MS = 5000;
const ENTRY_FILE = 'entry.json';
/** A library entry's bytes read (null: none, or not JSON). */
function entryOf(bytes) {
  if (!bytes) return null;
  try {
    return JSON.parse(typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
/**
 * Whether a species' coat has no fur to draw in shells (FEAT-322: "The elephtan up close starts to gain fur?"): its
 * groom in the creature's library entry (its coat's, else its first coat's) all shorter than the rig's bareBelow
 * (rigs/animals.rig.json hoofed) or of no density: a bare hide, drawn once at every level of detail.
 */
export function coatIsBare(entry, coatName) {
  const C = entry?.coats;
  if (!C || typeof C !== 'object') return false;
  const c = C[coatName] ?? Object.values(C)[0];
  return groomBare(c?.groom, HT.bareBelow ?? 0);
}
/** A species' figure file read (objects/figureFile.js), or null while it is coming (asked for here). */
export function beastFigure(sp) {
  const f = FIGURES.get(sp);
  if (f && !(f instanceof Promise) && !(f instanceof Error)) return f;
  // (a read that failed, a fetch under load: asked again a moment later, not given up on)
  if (f instanceof Error && !(Date.now() - (f.at ?? 0) > RETRY_MS)) return null;
  if (!f || f instanceof Error) {
    const id = beastObjectId(sp);
    const now = figureFileNow(id, FIGURE_FILE);
    if (now) {
      const r = readFigure(now);
      r.entry = entryOf(figureFileNow(id, ENTRY_FILE));
      FIGURES.set(sp, r);
      return r;
    }
    FIGURES.set(
      sp,
      // (its library entry with it: its coats' grooms, whether a coat has fur to draw in shells, FEAT-322)
      Promise.all([figureFile(id, FIGURE_FILE), figureFile(id, ENTRY_FILE).catch(() => null)])
        .then(([b, e]) => {
          const r = readFigure(b);
          r.entry = entryOf(e);
          FIGURES.set(sp, r);
          return r;
        })
        .catch((e) => {
          console.warn(`[beasts] the ${sp}'s figure (${id}/${FIGURE_FILE}) was not read`, e);
          const E = e instanceof Error ? e : new Error(String(e));
          E.at = Date.now();
          FIGURES.set(sp, E);
          return null;
        }),
    );
  }
  return null;
}
/** The figures of these species read (a scene's beasts asked for at once). → Promise. */
export function beastFiguresReady(species = BEAST_SPECIES) {
  return Promise.all([...new Set(species)].filter((sp) => BEAST_SPECIES.includes(sp)).map((sp) => (beastFigure(sp), FIGURES.get(sp))));
}

/** The variant of a figure nearest what is asked (its coat, male, its tack), its key. */
function variantOf(fig, coatName, male, tack) {
  const V = fig.data.variants;
  const want = `${coatName}|${male ? 1 : 0}|${tack || 0}`;
  if (V[want]) return want;
  const [c0, m0, t0] = fig.data.default.split('|');
  for (const k of [`${coatName}|${male ? 1 : 0}|0`, `${coatName}|0|${tack || 0}`, `${coatName}|0|0`, `${c0}|${male ? 1 : 0}|${tack || 0}`, `${c0}|${m0}|${t0}`]) if (V[k]) return k;
  return fig.data.default;
}

/**
 * A knight's lance and shield on his horse (FEAT-465): its figure's barding variant's plain parts on the lance's and the
 * shield's bones, alone (the barding's cloth and saddle left: its kit's, render/animalTack.js), shared by every knight's
 * horse of the species and coat. → BufferGeometry (skinned on the figure's bones) or null.
 */
const ARMS = new Map();
function knightArms(sp, coatName) {
  const fig = beastFigure(sp);
  if (!fig) return null;
  const key = `${sp}|${coatName}`;
  if (ARMS.has(key)) return ARMS.get(key);
  const keys = Object.keys(fig.data.variants);
  const vk = keys.find((k) => k.startsWith(coatName + '|') && k.endsWith('|barding')) ?? keys.find((k) => k.endsWith('|barding'));
  const G = vk ? fig.geometries[fig.data.variants[vk].plain] : null;
  const on = new Set(['lance', 'shield'].map((n) => fig.bones.findIndex((b) => b.name === n)).filter((k) => k >= 0));
  let g = null;
  if (G?.index && G.attributes.skinIndex && on.size) {
    const si = G.attributes.skinIndex.array, sw = G.attributes.skinWeight.array, I = G.index.array;
    // (a point's bone: its heaviest)
    const boneOf = (v) => {
      let b = -1, w = -1;
      for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) (w = sw[v * 4 + k]), (b = si[v * 4 + k]);
      return b;
    };
    const tris = [];
    for (let t = 0; t + 2 < I.length; t += 3) if (on.has(boneOf(I[t])) && on.has(boneOf(I[t + 1])) && on.has(boneOf(I[t + 2]))) tris.push(I[t], I[t + 1], I[t + 2]);
    if (tris.length) {
      const used = [...new Set(tris)].sort((a, b) => a - b), re = new Map(used.map((v, k) => [v, k]));
      g = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(G.attributes)) {
        const s = a.itemSize, src = a.array, out = new src.constructor(used.length * s);
        used.forEach((v, k) => {
          for (let c = 0; c < s; c++) out[k * s + c] = src[v * s + c];
        });
        g.setAttribute(n, n === 'skinIndex' ? new THREE.Uint16BufferAttribute(out instanceof Uint16Array ? out : Uint16Array.from(out), s) : new THREE.BufferAttribute(out, s, a.normalized));
      }
      g.setIndex(tris.map((v) => re.get(v)));
    }
  }
  ARMS.set(key, g);
  return g;
}

const TEMPLATES = new Map();
const asGeometry = (G, instanced) => {
  const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(G.attributes)) {
    const A = n === 'skinIndex' ? new THREE.Uint16BufferAttribute(a.array instanceof Uint16Array ? a.array : Uint16Array.from(a.array), a.itemSize) : new THREE.BufferAttribute(a.array, a.itemSize, a.normalized);
    g.setAttribute(n, A);
  }
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  return g;
};
// (an array a variant shares with another: one three.js attribute for both, one upload)
const ATTRS = new WeakMap();
const shared = (a, make) => {
  let A = ATTRS.get(a.array);
  if (!A) ATTRS.set(a.array, (A = make()));
  return A;
};

/** The shared geometry and materials of a species with a coat, male or not, saddled or not; null while its file is coming. */
function template(sp, coatName, male, tack) {
  const fig = beastFigure(sp);
  if (!fig) return null;
  const vk = variantOf(fig, coatName, male, tack);
  const key = `${sp}|${coatName}|${vk}`;
  let T = TEMPLATES.get(key);
  if (T) return T;
  const V = fig.data.variants[vk];
  const look = fig.data.look ?? {};
  const coat = COATS[coatName] ?? COATS[SPECIES[sp].coats[0]];
  const H = fig.geometries[V.hide], P = fig.geometries[V.plain];
  // the hide: its fur's shells instanced (at each level of detail a geometry of its own sharing the attributes: as many shells, half, one)
  const hideAttrs = Object.fromEntries(
    Object.entries(H.attributes).map(([n, a]) => [n, shared(a, () => (n === 'skinIndex' ? new THREE.Uint16BufferAttribute(a.array, a.itemSize) : new THREE.BufferAttribute(a.array, a.itemSize, a.normalized)))]),
  );
  const hideIndex = shared(H.index, () => new THREE.BufferAttribute(H.index.array, 1));
  // (a coat with no fur, an elephant's hide: one shell, the hide itself, at every level; FEAT-322)
  const bare = coatIsBare(fig.entry, coatName);
  const shells = bare ? 1 : look.shells ?? 4;
  // (WP-FURCLOSE2: more shells between them close up, the first `shells` as they were: render/furClose.js shellPlaces)
  const aShell = new THREE.InstancedBufferAttribute(shellPlaces(shells), 1);
  // (its kind's groom over the hide, WP-FUR: each region's length, density, tip and the way it lies, from its coat in its entry)
  const KG = beastKindGroom(sp, coatName, fig, H);
  hideAttrs.aKindG = KG.groom;
  hideAttrs.aKindF = KG.flow;
  // (its hooves' bones: the pastern and the coffin joint, the hide below the pastern on them; WP-CREATUREDIGITS)
  const bones = fig.bones.map((b, k) => ({ name: b.name, parent: b.parent, pos: V.bones?.[k] ?? b.pos }));
  const HD = hoofDigits(sp, bones, H, P);
  if (HD?.hide) (hideAttrs.skinIndex = HD.hide.skinIndex), (hideAttrs.skinWeight = HD.hide.skinWeight);
  // (a fourth, the close rung's: every shell, those between too; F.setClose)
  const lods = [shells, Math.min(shells, Math.max(2, Math.ceil(shells / 2))), 1, closeShellCount(shells)].map((n) => {
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, v] of Object.entries(hideAttrs)) g.setAttribute(k, v);
    g.setAttribute('aShell', aShell);
    g.setIndex(hideIndex);
    g.instanceCount = n;
    return g;
  });
  const plainGeo = asGeometry(P, false);
  if (HD?.plain) plainGeo.setAttribute('skinIndex', HD.plain.skinIndex), plainGeo.setAttribute('skinWeight', HD.plain.skinWeight);
  // (WP-ANIMALHEADS2: its face found on it, its plain eyes and nostrils on bones of their own after the hooves': its close
  // face drawn over them at the close rungs, render/creatureFace.js; a species without face data none)
  const allBones = [...bones, ...(HD ? HD.digits.bones.map((b) => ({ name: b.name, parent: b.parent, pos: b.pos })) : [])];
  const face = beastFaceTemplate(sp, allBones, plainGeo, H);
  const sphere = new THREE.Sphere(new THREE.Vector3(...V.sphere.center), V.sphere.radius);
  for (const g of [...lods, plainGeo]) g.boundingSphere = sphere;
  T = {
    sp,
    s: fig.data.s,
    B: look,
    // (the hooves' bones after the figure's: its skin's indices past them, render/creatureDigits.js)
    bones: [...allBones, ...(face?.bones ?? [])],
    face,
    hoof: HD?.digits ?? null,
    lods,
    plainGeo,
    hideMat: hideMaterial(look, coat, sp),
    plainMat: plainMaterial(),
    radius: V.radius,
    seats: V.seats ?? null,
    saddle: V.saddle ?? null,
    trunkTip: V.trunkTip ?? null,
    belly: V.belly,
    width: V.width,
    variant: vk,
    bare,
    flows: KG.flows,
    kindGroom: KG.regions,
    // (what an animal's own groom is drawn from, WP-GROOM2: setBeastGroom)
    coatName,
    hideSrc: H,
    own: new Map(),
  };
  TEMPLATES.set(key, T);
  return T;
}
/**
 * A hoofed beast's or the fox's groom over its hide (WP-FUR; sim/kindGroom.js): its coat's groom in its library entry
 * (the coat's, else its first), each vertex's region by its bone; the hide's own long hair (a mane's, a tail's: aHair.z
 * over the rules' hide.long) kept. own: the animal's own groom (WP-GROOM2: over its kind's coat, only the fields it sets;
 * sim/kindGroom.js beastGroom), null the kind's alone. Attributes: aKindG (length ×, density, the tip's shade), aKindF
 * (the lean along the surface); the template's when own is null (shared by every one of the kind).
 */
function beastKindGroom(sp, coatName, fig, H, own = null) {
  const C = fig.entry?.coats ?? {};
  const c = C[coatName] ?? Object.values(C)[0];
  const M = beastGroom(c?.groom ?? null, fig.entry?.groomFlow ?? null, own);
  const RG = resolveGroom('animal', { species: sp, coat: coatName }, M.groom, { SPECIES }), regions = RG.regions;
  const flows = kindFlows(M.flow);
  const A = H.attributes, n = A.position.array.length / 3;
  const hair = A.aHair?.array, hs = A.aHair?.itemSize ?? 3;
  const src = { count: n, normal: A.normal.array, skinIndex: A.skinIndex.array, skinWeight: A.skinWeight.array, own: (i) => (hair ? hair[i * hs] : 0), long: (i) => !!hair && hair[i * hs + 2] > FUR_RULES.hide.long };
  // (WP-FURBRUSH, the user's 657: its painted zones at each vertex's bind point, the hide's own frame)
  const Z = coatZones(RG.zones), P = A.position.array;
  if (Z) (src.zones = Z), (src.rest = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  const names = hideRegions(src, fig.bones.map((b) => b.name), regions);
  const G = M.groom ? hideGroom(src, names, regions, flows) : { groom: Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 === 3 ? 0 : 1)), flow: new Float32Array(n * 3), regions: {} };
  return { groom: new THREE.BufferAttribute(G.groom, 4), flow: new THREE.BufferAttribute(G.flow, 3), flows, regions: G.regions };
}

/**
 * An animal's groom on its hide (WP-GROOM2, AAA-10's Left): its kind's coat's by default (the template's shells, shared),
 * its own groom over it where it sets fields of its own (a.groom: a scene's, an agent's, the Rig's brushes): the hide's
 * levels as geometries of their own sharing every attribute of the template's but aKindG and aKindF, made once for each
 * own groom's key (sim/kindGroom.js ownGroomKey) and kept on the template (rules fur.json own.cache of them). Sets
 * F.lods (the hide's levels), F.flows (the way its coat lies: its cards'), F.kindGroom (its regions' sums),
 * F.groomOwn (the groom drawn, to see when it changes). → whether it draws a groom of its own.
 */
export function setBeastGroom(F, own = null) {
  const T = F?.T;
  if (!T?.own) return false; // (a fitted body's: none, render/fittedBeast.js)
  F.groomOwn = own ?? null;
  const key = ownGroomKey(own);
  let O = null;
  if (key) {
    O = T.own.get(key);
    const fig = !O ? beastFigure(T.sp) : null;
    if (!O && fig) {
      const KG = beastKindGroom(T.sp, T.coatName, fig, T.hideSrc, own);
      const lods = T.lods.map((g0) => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [k, v] of Object.entries(g0.attributes)) g.setAttribute(k, v);
        g.setAttribute('aKindG', KG.groom);
        g.setAttribute('aKindF', KG.flow);
        g.setIndex(g0.index);
        g.instanceCount = g0.instanceCount;
        g.boundingSphere = g0.boundingSphere;
        g.userData.ownGroom = key;
        return g;
      });
      O = { lods, flows: KG.flows, regions: KG.regions };
      T.own.set(key, O);
      // (past the rules' count the oldest dropped from the cache: its animals keep their geometries; never disposed here, the template's attributes are shared)
      while (T.own.size > Math.max(1, FUR_RULES.own?.cache ?? 24)) T.own.delete(T.own.keys().next().value);
    }
  }
  F.lods = O?.lods ?? T.lods;
  F.flows = O?.flows ?? T.flows;
  F.kindGroom = O?.regions ?? T.kindGroom;
  const hide = F.merged?.[0];
  if (hide) hide.geometry = F.lods[Math.min(2, F.lod ?? 0)];
  return !!O;
}

/* ─────────────────────────────── the materials ─────────────────────────────── */

/**
 * The shells' place (the colour pass's and the fur's shadow's, render/furShadow.js): out along the normal and along its
 * kind's flow (rules fur.json hide.lean), its length the groom's (aKindG.x), long hair falling, the winter coat longer.
 */
// (the shells' numbers, rules fur.json hideShell: read by the WebGPU port too, render/tslBeastShell.js, WP-BEASTSHELL)
const HS = FUR_RULES.hideShell;
const gl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
export const BEAST_HAIR_OFFSET = `// (the shells out along the normal and the coat's flow, at rest; long hair falling; the winter coat longer: uCoatWx.z, sim/animalLife.js)
float hairL = aHair.x * aKindG.x * (1.0 + ${gl(HS.winter)} * clamp(uCoatWx.z, 0.0, 1.0));
transformed += (normal + aKindF * ${FUR_RULES.hide.lean.toFixed(3)}) * aShell * hairL;`;
/** The shells hanging (after BEAST_HAIR_OFFSET; the colour pass's and the shadow's). */
const BEAST_HAIR_DROOP = `transformed.y -= aShell * aShell * hairL * (${gl(HS.droop[0])} + ${gl(HS.droop[1])} * aHair.z);`;

/**
 * The hide's highlight along the strand by species (WP-ONELOOK, FEAT-469; rules fur.json hideKK: the other coats' lobes,
 * render/furShade.js FUR_FRAG_LIGHT, its sharpness, the white lobe, the tinted one, the backlight).
 */
export const HIDE_KK = FUR_RULES.hideKK;
export const hideKK = (sp) => HIDE_KK[sp] ?? HIDE_KK.default;
const gl3 = (x) => x.toFixed(3);
/**
 * WP-ANIMALHEADS (FEAT-470): a sleek coat's relief (fur.json hideShell.relief) as its height's slope in the hide's rest frame:
 * vnD a value noise and its derivative (vn's own cells and curve), beastReliefG(p, fp, hair) the swell's, the lie's and the
 * veins' slopes summed (each faded out where it is finer than a pixel, fp the rest point's change a pixel), carried to the
 * screen by the rest point's derivatives (smooth across a triangle), not by dFdx of the height (one value each 2×2 pixels).
 * Its WebGPU port: render/tslBeastShell.js reliefGrad.
 */
const RELIEF = HS.relief;
const RELIEF_GLSL = `vec4 vnD(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = fh(i), b = fh(i + vec3(1, 0, 0)), c = fh(i + vec3(0, 1, 0)), d = fh(i + vec3(1, 1, 0));
  float e = fh(i + vec3(0, 0, 1)), f1 = fh(i + vec3(1, 0, 1)), g = fh(i + vec3(0, 1, 1)), h1 = fh(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f1, k7 = -a + b + c - d + e - f1 - g + h1;
  float v = a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
  return vec4(v, du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
vec3 beastReliefG(vec3 p, float fp, float hair) {
  #define RAA(f) (1.0 - smoothstep(${gl(RELIEF.aa[0])}, ${gl(RELIEF.aa[1])}, (f) * fp))
  vec4 s = vnD(p * ${gl(RELIEF.swell[1])});
  vec3 G = ${gl(RELIEF.swell[0] * RELIEF.swell[1])} * s.yzw * RAA(${gl(RELIEF.swell[1])});
  vec3 lf = vec3(${gl(RELIEF.lie[1])}, ${gl(RELIEF.lie[2])}, ${gl(RELIEF.lie[1])});
  vec4 l = vnD(p * lf);
  G += ${gl(RELIEF.lie[0])} * lf * l.yzw * RAA(${gl(Math.max(RELIEF.lie[1], RELIEF.lie[2]))});
  vec3 vf = vec3(${gl(RELIEF.vein[1])}, ${gl(RELIEF.vein[2])}, ${gl(RELIEF.vein[1])});
  vec4 v = vnD(p * vf);
  float x = v.x - 0.5, t = clamp(abs(x) / ${gl(RELIEF.vein[3])}, 0.0, 1.0);
  G -= ${gl(RELIEF.vein[0])} * (6.0 * t * (1.0 - t) / ${gl(RELIEF.vein[3])}) * sign(x) * vf * v.yzw * step(hair, ${gl(RELIEF.vein[4])}) * RAA(${gl(+(Math.max(RELIEF.vein[1], RELIEF.vein[2]) / RELIEF.vein[3]).toFixed(3))});
  #undef RAA
  return G;
}`;

/**
 * The coat: its colours by vertex, its fur in shells (strands, wool's clumps, a mane's streaks), patches or dapples; the
 * sheen and (WP-ONELOOK) the highlight along the strand, its species' lobes (hideKK), faded to fur.json hideKK.far where
 * the strands are finer than a pixel.
 */
function hideMaterial(B, coat, sp = null) {
  const sheen = B.sheen ?? 0.5;
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: B.rough, sheen, sheenRoughness: 0.45, sheenColor: new THREE.Color(...coat.base).lerp(new THREE.Color(1, 0.95, 0.85), 0.55) });
  m.userData.U = null;
  const U = {
    uPatch: { value: new THREE.Color(...coat.stripe) },
    uPattern: { value: (coat.pattern ?? 20) - 20 },
    uDensity: { value: B.density },
    uCurl: { value: B.curl ?? 0 },
    uBump: { value: B.bump ?? 1 },
    uTime: { value: 0 },
    // (the weather on it: render/furShade.js CREATURE_WX, phase 5's)
    uCoatWx: CREATURE_WX,
    // (WP-ONELOOK: the highlight along the strand, its species' lobes; uFurWx and uFurRime unused here: its wet is uCoatWx's)
    ...furUniforms(hideKK(sp)),
  };
  // (a near one's own copy of it while its coat has a map: its own uCt, uCtOn in its userData.coatU, render/coatTraceFx.js)
  // (its uniforms, read by its WebGPU port too: render/tslBeastShell.js beastShellNode, WP-BEASTSHELL)
  // (WP-FURCLOSE2: the close strands' soft edges, alpha to coverage where there are samples: render/furClose.js)
  furCloseMaterial(m);
  patchShader(m, 'beasts:1257', function (sh) {
    Object.assign(sh.uniforms, U, this?.userData?.coatU ?? COAT_OFF, FC_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nattribute vec3 aHair;\nattribute vec4 aKindG;\nattribute vec3 aKindF;\nuniform float uTime;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vHair;\nvarying vec4 vKindG;\n' + COAT_WX_DECL + '\n' + COAT_VERT_DECL + '\n' + FUR_VERT_DECL)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${COAT_VERTEX}
vShell = aShell;
vFP = position;
vHair = aHair;
vKindG = aKindG;
${BEAST_HAIR_OFFSET}
${BEAST_HAIR_DROOP}
// (WP-ONELOOK: the strand's way for its highlight, out along the normal and its kind's flow, skinned: render/furShade.js)
${furVertTan(`normal + aKindF * ${FUR_RULES.hide.lean.toFixed(3)}`)}
// (long hair, a mane's, a tail's, stirring as it moves and in the air)
transformed.x += aShell * aHair.z * aHair.x * ${gl(HS.sway.k)} * sin(uTime * ${gl(HS.sway.speed)} + position.z * ${gl(HS.sway.z)} + position.y * ${gl(HS.sway.y)});`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uPatch;
uniform float uPattern, uDensity, uCurl, uBump;
vec3 bumpN(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - g);
}
varying float vShell;
varying vec3 vFP;
varying vec3 vHair;
varying vec4 vKindG;
float beastCover = 0.0;
${FUR_FRAG_DECL}
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
${FUR_CLOSE_GLSL}
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float worley(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(fh(i + o), fh(i + o + 1.3), fh(i + o + 2.7)) * 0.8 - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
${RELIEF_GLSL}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // a height over the surface: the muscle's swell (broad), the coat's lie (fine, along the body), veins
  // (a sleek coat: ridged lines); an elephant's (pattern 3) net of creases, deep, and across its legs and trunk
  // (each term faded out where it is finer than a pixel: else its slope is noise, a speckle over the coat)
  float fp = length(fwidth(vFP));
  #define AA(f) (1.0 - smoothstep(0.2, 0.6, (f) * fp))
  float h = 0.0;
  vec3 rlG = vec3(0.0);
  if (uPattern > 2.5) {
    float n1 = abs(vn(vFP * 16.0) - 0.5), n2 = abs(vn(vFP * vec3(9.0, 60.0, 9.0)) - 0.5);
    h = -0.004 * (1.0 - smoothstep(0.0, 0.05, n1)) * AA(160.0) - 0.003 * (1.0 - smoothstep(0.0, 0.03, n2)) * AA(1000.0) + 0.0015 * vn(vFP * 50.0) * AA(50.0);
  } else {
    // (WP-ANIMALHEADS: a sleek coat's relief by its slope in the rest frame, fur.json hideShell.relief: the muscle's swell, the
    // coat's lie, the veins; no screen derivative of the height, whose 2×2 steps and steep crests were the hatching and the white lines)
    rlG = beastReliefG(vFP, fp, vHair.x);
  }
  float bk = uBump * (1.0 - vShell);
  h *= bk;
  rlG *= bk * ${gl(HS.bump)};
  rlG *= min(1.0, ${gl(RELIEF.slopeMax)} / max(length(rlG), 1e-6));
  normal = bumpN(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * ${gl(HS.bump)} + vec2(dot(rlG, dFdx(vFP)), dot(rlG, dFdy(vFP))), faceDirection);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  // the strands: a cell of the surface a strand (a mane's, a tail's drawn out downwards); past the
  // first shell only where it is long enough (wool in clumps)
  vec3 cp = vFP * uDensity;
  if (vHair.z > ${gl(HS.stretch.mane[0])}) cp *= vec3(1.0, ${gl(HS.stretch.mane[1])}, 1.0);
  else if (vHair.z > ${gl(HS.stretch.long[0])}) cp *= vec3(1.0, ${gl(HS.stretch.long[1])}, 1.0);
  vec3 q = floor(cp);
  float len = fh(q);
  if (uCurl > 0.0) len *= 0.3 + 0.95 * vn(vFP * uCurl);
  // (strands finer than a pixel: their hash is noise, a speckle crawling over the coat; there the
  // outer shells go and the strands' shades even out into a smooth, sleek coat)
  float fine = smoothstep(${gl(HS.fine[0])}, ${gl(HS.fine[1])}, length(fwidth(cp)));
  // (WP-HUMANLABFIX: at the close rungs finer, round and tapered strands, render/furClose.js; else as they were. WP-FURCLOSE3:
  // where its hair, vHair.x, is short a fine grain instead: the short coat)
  ${furCloseGlsl('cp', '1.0', 'vShell', 'q', 'len', `if (vShell > 0.01 && (len < vShell * ${gl(HS.cut[0])} + ${gl(HS.cut[1])} || vShell > 1.05 - fine)) discard;`, 'vHair.x')}
  // (its kind's groom, WP-FUR: fewer strands where it is thin; the strands resolved: the root's shade below, rules fur.json shadow)
  if (vShell > 0.01 && fh(q + 9.1) > vKindG.y) discard;
  beastCover = 1.0 - fine;
  vec3 c = diffuseColor.rgb;
  if (uPattern > 2.5) {
    // an elephant's hide: a net of creases, deeper and across the legs and the trunk
    float n1 = abs(vn(vFP * 16.0) - 0.5), n2 = abs(vn(vFP * vec3(9.0, 60.0, 9.0)) - 0.5);
    float crease = 1.0 - smoothstep(0.0, 0.05, n1) * 0.5 - (1.0 - smoothstep(0.0, 0.03, n2)) * 0.35;
    float fpc = length(fwidth(vFP));
    c *= mix(0.72 + 0.28 * crease + 0.08 * vn(vFP * 90.0), 0.86, smoothstep(0.2, 0.6, 400.0 * fpc));
  } else if (uPattern > 0.5 && uPattern < 1.5) {
    // a Holstein's patches: big, ragged at their edges
    float n = vn(vFP * 2.4 + 3.1) * 0.72 + vn(vFP * 7.5 + 1.7) * 0.28;
    c = mix(c, uPatch, smoothstep(0.5, 0.53, n) * vHair.y);
  } else if (uPattern > 1.5) {
    // a dapple grey: pale rounds in a darker net
    float d = worley(vFP * 10.0);
    c = mix(c * 1.1, c * 0.68, smoothstep(0.28, 0.55, d) * vHair.y);
  }
  // (each strand its own shade; darker at the root; WP-FURCLOSE2: the close rung's own shade and root occlusion, render/furClose.js)
  c *= mix(${gl(HS.strand[0])} + ${gl(HS.strand[1])} * fcV(fh(q + 3.7)), ${gl(HS.strand[2])}, fine) * fcAo;
  c *= 1.0 - ${gl(HS.root[0])} * (1.0 - vShell) * step(${gl(HS.root[1])}, vHair.x) * (1.0 - fine);
  // (the groom's tip over its root, by luminance: a tipped coat's darker tips)
  c *= mix(1.0, vKindG.z, vShell * (1.0 - fine));
  diffuseColor.rgb = c;
}`,
      )
      .replace('#include <common>', '#include <common>\n' + COAT_WX_DECL + '\n' + COAT_FRAG_DECL)
      // (close up its own coat's map: its one value off, the map's wet, mud, stains, sand and snow: FEAT-197)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + coatWeather('vShell', 'uCtOn.x') + '\n' + coatLook('vFP') + `
// (WP-ONELOOK: the highlight's wet, sharper and glossier: the weather's or its own map's, capped as every coat's, fur.json wet)
furWetL = max(clamp(uCoatWx.x, 0.0, 1.0) * (1.0 - uCtOn.x), uCtOn.x > 0.5 ? clamp(vCtA.x, 0.0, 1.0) : 0.0);
furGloss = min(1.0 + ${gl3(WET_GLOSS.gain)} * furWetL, ${gl3(WET_GLOSS.max)});`)
      // (WP-ONELOOK: the highlight along the strand, the other coats' (render/furShade.js FUR_FRAG_LIGHT), its lobes × fur.json
      // hideKK.far where the strands are finer than a pixel; then the coat's own shade, WP-FUR: the skin under resolved strands
      // darker at the root, the far side's depth: render/furShade.js)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // (WP-ANIMALHEADS: the highlight's height the tips' where the strands are finer than a pixel: no lit line where an outer
  // shell goes, fur.json hideKK.even)
  float furOut = mix(vShell, 1.0, smoothstep(0.0, ${gl3(HIDE_KK.even)}, 1.0 - beastCover));
  vec4 beastKK = vec4(uFurKK.x, uFurKK.yzw * mix(${gl3(HIDE_KK.far)}, 1.0, beastCover));
${furFragLight('beastKK')}
}
` + furSelfShadow('vShell', 'beastCover', 1));
  });
  m.customProgramCacheKey = () => 'beast-hide-v10';
  m.userData.U = U;
  return m;
}

/** The hide's shells' depth (render/furShadow.js): placed as the colour pass places them (BEAST_HAIR_OFFSET), shared. */
let BEAST_DEPTH = null;
function beastShellDepth() {
  return (BEAST_DEPTH ??= furShellDepth({
    key: 'beast',
    decl: 'attribute float aShell;\nattribute vec3 aHair;\nattribute vec4 aKindG;\nattribute vec3 aKindF;\n' + COAT_WX_DECL,
    vertex: BEAST_HAIR_OFFSET + '\n' + BEAST_HAIR_DROOP,
    uniforms: { uCoatWx: CREATURE_WX },
  }));
}

/** The plain parts: colours, roughness and metalness by vertex. */
function plainMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
  patchShader(m, 'beasts:1378', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPlain;\nvarying vec2 vPlain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlain;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPlain.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPlain.y;');
  });
  m.customProgramCacheKey = () => 'beast-plain-v1';
  return m;
}


/* ─────────────────────────────── one of them ─────────────────────────────── */

const IDENTITY = new THREE.Matrix4();

/**
 * One animal's figure: its skeleton over the shared geometry (render/animals.js AnimalRenderer); null while its
 * species' figure file is coming (asked for: built when it has come).
 */
export function buildBeast(species, coatName, size = 1, a = {}) {
  const S = SPECIES[species];
  const coat = COATS[coatName] ? coatName : S.coats[0];
  // (a horse's saddle and bridle its kit's, drawn over its untacked hide: render/animalTack.js, FEAT-461; a knight's horse's
  // barding its kit's too, FEAT-465: the figure's barding variant retired for horses; others' saddles their figure's)
  const horse = TACK.kinds.horse.species.includes(species);
  const saddle = a.tack === true || a.tack === 'saddle' ? (horse ? 0 : 'saddle') : a.tack === 'barding' && horse ? 0 : a.tack;
  const T = template(species, coat, !!a.male, saddle || (a.howdah ? 'howdah' : 0));
  if (!T) return null;
  const root = new THREE.Group();
  root.scale.setScalar(size);
  const bones = T.bones.map((b) => {
    const o = new THREE.Bone();
    o.name = b.name;
    return o;
  });
  let by = Object.fromEntries(bones.map((o) => [o.name, o]));
  T.bones.forEach((b, k) => {
    const o = bones[k];
    const pp = b.parent ? T.bones.find((x) => x.name === b.parent).pos : [0, 0, 0];
    o.position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
    o.userData.rest = o.position.clone();
    (b.parent ? by[b.parent] : root).add(o);
  });
  const inv = T.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2]));
  const skeleton = new THREE.Skeleton(bones, inv);
  // (the hooves' bones its skeleton's, not its pose's: posed by render/creatureDigits.js up close, at their bind far off)
  const allBones = by;
  if (T.hoof) {
    by = { ...by };
    for (const b of T.hoof.bones) delete by[b.name];
  }
  // (its face's bones not its pose's either: at nothing close up, render/creatureFace.js)
  if (T.face) {
    by = { ...by };
    for (const b of T.face.bones) delete by[b.name];
  }
  const hide = new THREE.SkinnedMesh(T.lods[0], T.hideMat);
  const plain = new THREE.SkinnedMesh(T.plainGeo, T.plainMat);
  for (const m of [hide, plain]) {
    m.bind(skeleton, IDENTITY);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.shared = true;
    root.add(m);
    cullSkinned(m, { pad: 0.05, hair: { attr: 'aHair', k: 3.5 } }); // (by its bones; the hair's shells stand off the hide: render/culling.js)
  }
  // (a knight's horse: his lance and shield on its frame, the barding variant's alone, FEAT-465; its cloth its kit's)
  const armsGeo = horse && a.tack === 'barding' ? knightArms(species, coat) : null;
  const arms = armsGeo ? new THREE.SkinnedMesh(armsGeo, T.plainMat) : null;
  if (arms) {
    armsGeo.boundingSphere ??= T.plainGeo.boundingSphere;
    arms.bind(skeleton, IDENTITY);
    arms.castShadow = arms.receiveShadow = true;
    arms.userData.shared = true;
    arms.name = 'beast:arms';
    root.add(arms);
    cullSkinned(arms, { pad: 0.05 });
  }
  // (its shells cast as drawn on the tiers that cast the fur's shadow, WP-FUR: render/furShadow.js; a bare hide its own shape)
  if (!T.bare) furShadow(hide, (T.furDepth ??= beastShellDepth()));
  const F = {
    kind: 'beast',
    beast: true,
    species,
    root,
    b: by,
    s: T.s,
    T,
    phase: (a.seed ?? Math.random()) % 1,
    merged: [hide, plain],
    shells: [],
    casters: arms ? [hide, plain, arms] : [hide, plain],
    details: [],
    cullR: T.radius * size,
    skeleton,
    arms,
  };
  F.setLod = (lod) => {
    F.lod = lod;
    hide.geometry = (F.lods ?? T.lods)[Math.min(2, lod)];
    hide.castShadow = plain.castShadow = lod < 2;
    if (arms) arms.castShadow = lod < 2;
    // (WP-ANIMALHEADS2: its close face at the close rungs only, creatureFace.json lodMax)
    if (F.face) creatureFaceLod(F, lod);
  };
  // (WP-FURCLOSE2: within the rules' close.shells.near its shells and those between them, the close level; render/animals.js)
  F.setClose = (on) => {
    const L = F.lods ?? T.lods;
    const g = on && !T.bare && L[3] ? L[3] : L[Math.min(2, F.lod ?? 0)];
    if (hide.geometry !== g) hide.geometry = g;
  };
  // (its hooves' digits: render/creatureDigits.js, WP-CREATUREDIGITS)
  if (T.hoof) beastDigitState(F, T.hoof, allBones);
  // (its face close up: the eyes, their pupils, the nostrils, the muzzle's hair; WP-ANIMALHEADS2, render/creatureFace.js)
  if (T.face) beastCreatureFace(F, T.face, species, allBones);
  // (its groom: its kind's coat's, its own over it where it sets fields, WP-GROOM2; a bare hide draws none)
  if (!T.bare) setBeastGroom(F, a.groom ?? null);
  else F.groomOwn = a.groom ?? null;
  return F;
}

/* ─────────────────────────────── the gaits and acts ─────────────────────────────── */

/**
 * The gaits' numbers: their rig file's tuning (public/examples/rigs/animals.rig.json hoofed, live; PLAN3 GY part 5): the
 * legs' phases (of the stride, phases[gait]), how long a foot is down (<gait>Duty), how far the legs swing (<gait>Swing,
 * rad), how much they fold (<gait>Fold), the stride (<gait>Stride, in shoulder heights; amble: an elephant's fast walk),
 * and how far down each lowers its neck to graze (graze[species]: the neck, its upper half, the head, the chest pitched
 * down: the nose to the ground).
 */
const HT = tuned('animals#hoofed');
const GAIT_NAMES = ['walk', 'trot', 'canter', 'gallop', 'amble', 'bound'];

function legCycle(F, id, p, G, k = 1) {
  const front = id[1] === 'F';
  const b = F.b;
  // (the swing and the fold as the simulation has them: sim/hoofGait.js, its prints made where this hoof lands)
  const { th, f } = legSwing(p, G);
  const fk = G.fold * f * k * (F.T.B.fold ?? 1);
  // (how far it is lifted, for its hoof's joints: render/creatureDigits.js hoofWant)
  if (F.legF) (F.legF[id] = f), (F.legS[id] = p < G.duty ? p / G.duty : -1);
  b[id + 0].rotation.x = legTurn(id, th);
  if (front) {
    b[id + 1].rotation.x = -0.3 * fk;
    b[id + 2].rotation.x = 1.45 * fk;
    b[id + 3].rotation.x = 0.7 * fk;
  } else {
    b[id + 1].rotation.x = 0.55 * fk;
    b[id + 2].rotation.x = -1.0 * fk;
    b[id + 3].rotation.x = 0.85 * fk;
  }
}

/** Fold its legs under it (lying down, kneeling): fore and hind, k how far. */
function foldLegs(F, k = 1, cocked = false) {
  const b = F.b;
  for (const id of LEGS) {
    const front = id[1] === 'F';
    const side = id[0] === 'L' ? 1 : -1;
    if (front) {
      b[id + 0].rotation.x = 0.45 * k;
      b[id + 1].rotation.x = -1.2 * k;
      b[id + 2].rotation.x = 2.5 * k;
      b[id + 3].rotation.x = 0.6 * k;
    } else {
      b[id + 0].rotation.x = -1.25 * k;
      b[id + 0].rotation.z = (cocked ? 0.25 : 0.12) * side * k;
      b[id + 1].rotation.x = 2.3 * k;
      b[id + 2].rotation.x = -2.2 * k;
      b[id + 3].rotation.x = 0.7 * k;
    }
  }
}

const _iv = new THREE.Matrix4();
const _P = new THREE.Vector3();
const _Tp = new THREE.Vector3();
const _G = new THREE.Vector3();
/**
 * An elephant's trunk: down to the grass, curled up to its mouth with what it has pulled, raised
 * and out when it trumpets or charges (a few rounds of cyclic coordinate descent, each joint bent
 * in the trunk's own plane towards the target); otherwise hanging, swinging.
 */
function poseTrunk(F, a, anim, t) {
  const b = F.b, s = F.s;
  const chain = [b.trunk0, b.trunk1, b.trunk2, b.trunk3];
  const seed = a.seed ?? 0;
  const sw = Math.sin(t * 0.9 + seed * 7);
  let G = null;
  const P0 = F.T.bones.find((x) => x.name === 'trunk0').pos;
  if (anim === 'graze' || anim === 'eat' || anim === 'root') G = Math.sin(t * 0.6 + seed * 5) > 0.45 ? [0, P0[1] - 0.06 * s, P0[2] + 0.04 * s] : [0.08 * s * sw, 0.03 * s, 0.75 * s];
  else if (anim === 'alert' || anim === 'trumpet' || anim === 'call' || anim === 'charge' || anim === 'rear') G = [0, 1.3 * s, 0.95 * s];
  if (!G) {
    chain.forEach((o, k) => {
      o.rotation.x += 0.06 * (k + 1) * Math.sin(t * 0.7 + seed * 3 - k * 0.6) + (k === 3 ? 0.25 : 0);
      o.rotation.z = 0.07 * sw * (k + 1);
    });
    return;
  }
  F.root.updateMatrixWorld(true);
  _iv.copy(F.root.matrixWorld).invert();
  _G.set(G[0], G[1], G[2]);
  const tip = F.T.trunkTip;
  for (let it = 0; it < 4; it++)
    for (let j = 3; j >= 0; j--) {
      const o = chain[j];
      o.updateMatrixWorld(true);
      _P.setFromMatrixPosition(o.matrixWorld).applyMatrix4(_iv);
      _Tp.set(tip[0], tip[1], tip[2]).applyMatrix4(chain[3].matrixWorld).applyMatrix4(_iv);
      let d = Math.atan2(_G.y - _P.y, _G.z - _P.z) - Math.atan2(_Tp.y - _P.y, _Tp.z - _P.z);
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      o.rotation.x = Math.max(-1.7, Math.min(1.7, o.rotation.x + d * 0.7));
    }
  for (let k = 0; k < 4; k++) chain[k].rotation.z = 0.04 * sw * (k + 1);
}

/**
 * A fitted elephant's trunk (FEAT-215; its four bones down its trunk: objects/rigFit.js fitTrunk): on the move, swung fore
 * and aft with its stride, a wave down it (each bone lagging the one above), swaying a little; at rest, curled a little
 * towards its mouth, swaying slowly. No reaching for things (no IK: the drawn elephant's poseTrunk does that). The
 * numbers: the rig file's elephant.trunkSwing, trunkSway, trunkLag, trunkCurl, trunkCurlMove, trunkRate. ph: the
 * stride's phase (rad) on the move, null at rest.
 */
export function swingTrunk(F, a, t, ph = null) {
  const b = F.b, K = kindGait('elephant');
  const chain = [b.trunk0, b.trunk1, b.trunk2, b.trunk3];
  const curl = K.trunkCurl ?? [0, 0, 0, 0], N = chain.length;
  const seed = a.seed ?? 0, lag = K.trunkLag ?? 0;
  chain.forEach((o, k) => {
    const share = (k + 1) / N;
    if (ph != null) {
      o.rotation.x += (curl[k] ?? 0) * (K.trunkCurlMove ?? 0) + ((K.trunkSwing ?? 0) / N) * Math.sin(ph - k * lag);
      o.rotation.z += ((K.trunkSway ?? 0) / N) * Math.sin(ph + 1.3 - k * lag);
    } else {
      const w = Math.sin(t * (K.trunkRate ?? 0) + seed * 7 - k * lag);
      o.rotation.x += (curl[k] ?? 0) * (1 + 0.25 * w);
      o.rotation.z += (K.trunkSway ?? 0) * 0.5 * share * Math.sin(t * (K.trunkRate ?? 0) * 0.6 + seed * 3 - k * lag) / N;
    }
  });
}

/** Pose figure F for animal a at time t (dt since the last). */
export function poseBeast(F, a, t, dt) {
  const b = F.b;
  const s = F.s;
  const sp = F.species;
  if (F.T.hideMat.userData.U) F.T.hideMat.userData.U.uTime.value = t;
  for (const o of Object.values(b)) {
    o.rotation.set(0, 0, 0);
    o.position.copy(o.userData.rest);
  }
  // (each leg on the ground till its stride lifts it, its stance's progress -1 standing: legCycle)
  if (F.digits) {
    F.legF ??= {};
    F.legS ??= {};
    for (const id of LEGS) (F.legF[id] = 0), (F.legS[id] = -1);
  }
  const v = a.speed ?? 0;
  const anim = a.anim ?? 'stand';
  const gait = gaitOf(sp, v, a);
  const moving = gait !== 'stand' && anim !== 'jump' && anim !== 'pounce';
  F.downOn = false;
  // (its stride's phase the simulation's where it keeps one, so its prints are made where and when its hooves land:
  // sim/hoofGait.js, FEAT-323; else its own, moved on by its speed)
  if (Number.isFinite(a.gaitPh)) F.phase = a.gaitPh;
  else if (moving) F.phase = (F.phase + (v * dt) / (gaitValue(sp, `${gait}Stride`) * s * (a.size ?? 1))) % 1;
  const ph = TAU * F.phase;
  const seed = a.seed ?? 0;
  const flexy = sp === 'deer' || sp === 'fox' || sp === 'boar' || sp === 'goat';
  // the tail: hanging, swishing (a horse, a cow: the flies), up in flight (a deer's white flag, a boar's)
  const swish = Math.sin(t * 1.3 + seed * 9);
  b.tail0.rotation.z = (sp === 'horse' || sp === 'cattle' ? 0.25 : 0.08) * swish;
  b.tail1.rotation.z = 0.15 * Math.sin(t * 1.3 + seed * 9 - 0.7);
  b.tail2.rotation.z = 0.12 * Math.sin(t * 1.3 + seed * 9 - 1.4);
  // (a cow's or a horse's swat at the flies on its hindquarters: the simulation's swing, sim/insects.js a.tailSwish; the tip lags and whips)
  if (Number.isFinite(a.tailSwish)) {
    const k = a.swat ? 1 : 0.6;
    b.tail0.rotation.z = a.tailSwish;
    b.tail1.rotation.z = a.tailSwish * 0.55 * k + (1 - k) * b.tail1.rotation.z;
    b.tail2.rotation.z = a.tailSwish * 0.45 * k + (1 - k) * b.tail2.rotation.z;
    if (a.swat) b.tail0.rotation.x += 0.35 * Math.abs(a.tailSwish); // (lifted off the hocks as it swings)
  }
  // the ears: now and then a flick
  const flick = Math.max(0, Math.sin(t * 0.7 + seed * 13)) ** 8;
  b.earL.rotation.z = 0.3 * flick;
  b.earR.rotation.z = -0.3 * Math.max(0, Math.sin(t * 0.6 + seed * 7)) ** 8;
  if (moving) {
    const gn = GAIT_NAMES.includes(gait) ? gait : 'walk', G = gaitNums(gn, sp);
    // (each hoof on the ground or not by its gait: its foot held there from when it lands, rig/beastClips.js footLock)
    const down = hoofFeetOf(sp) ? (F.down ??= {}) : null;
    for (const id of LEGS) {
      const p = (F.phase + G.off[id]) % 1;
      legCycle(F, id, p, G, anim === 'stalk' ? 0.6 : 1);
      if (down) down[id] = hoofDown(sp, gn, id, p);
    }
    F.downOn = !!down;
    if (gait === 'walk') {
      b.body.position.y -= gaitValue(sp, 'walkBob') * s * Math.abs(Math.cos(2 * ph));
      b.neck.rotation.x += 0.06 * Math.sin(2 * ph);
    } else if (gait === 'trot') {
      // (the rig file's trotBob, trotTail: a fox's level trot its own, FEAT-215)
      b.body.position.y += gaitValue(sp, 'trotBob') * s * Math.sin(2 * ph);
      b.tail0.rotation.x += gaitValue(sp, 'trotTail');
    } else if (gait === 'amble') {
      // (an elephant's fast walk, FEAT-215: smooth, no moment in the air, no bound: its body bobbing a little twice a
      // stride, its head nodding; the rig file's ambleBob (× shoulder), ambleNod (rad))
      b.body.position.y -= (HT.ambleBob ?? 0) * s * Math.abs(Math.cos(2 * ph));
      b.neck.rotation.x += (HT.ambleNod ?? 0) * Math.sin(2 * ph);
    } else if (gait === 'canter') {
      b.body.rotation.x = 0.07 * Math.sin(ph);
      b.neck.rotation.x += -0.12 * Math.sin(ph + 0.6);
      b.tail0.rotation.x += gaitValue(sp, 'canterTail');
    } else {
      // (a gallop, or a goat's bound: FEAT-215, thrown up by the rig file's gallopLift, boundLift)
      b.body.rotation.x = 0.06 * Math.sin(ph);
      b.body.position.y += gaitValue(sp, gait === 'bound' ? 'boundLift' : 'gallopLift') * s * Math.max(0, Math.sin(ph + 1.2));
      if (flexy) {
        b.chest.rotation.x = 0.12 * Math.sin(ph + 0.4);
        b.hips.rotation.x = -0.14 * Math.sin(ph + 0.4);
      }
      b.neck.rotation.x += 0.18 - 0.14 * Math.sin(ph + 0.8);
      b.tail0.rotation.x += gaitValue(sp, 'gallopTail');
      b.earL.rotation.x = b.earR.rotation.x = -0.6;
    }
    // (its head carried as its kind carries it on the move: a boar's low; the rig file's <species>.moveHead: the neck, the head)
    const mh = kindGait(sp).moveHead;
    if (mh && anim !== 'charge') (b.neck.rotation.x += mh[0] ?? 0), (b.head.rotation.x += mh[1] ?? 0);
    // (its tail carried so: a fox's brush held out behind it; the rig file's <species>.moveTail, its root, middle, tip)
    const mt = kindGait(sp).moveTail;
    if (mt) (b.tail0.rotation.x += mt[0] ?? 0), (b.tail1.rotation.x += mt[1] ?? 0), (b.tail2.rotation.x += mt[2] ?? 0);
    if (a.fear) {
      if (sp === 'deer') b.tail0.rotation.x += 1.1;
      if (sp === 'boar') b.tail0.rotation.x += 1.6;
      b.earL.rotation.x = b.earR.rotation.x = -0.5;
    }
  }
  const [gn, gn2, gh, gc] = HT.graze[sp] ?? HT.graze.horse;
  switch (anim) {
    case 'graze':
    case 'root':
    case 'eat':
    case 'sniff': {
      const k = anim === 'sniff' && sp !== 'fox' ? 0.6 : 1;
      b.neck.rotation.x += gn * k;
      b.neck2.rotation.x += gn2 * k;
      b.head.rotation.x += gh * k;
      b.chest.rotation.x += gc * k;
      if (!moving) {
        // (the fore legs a little apart and forward, one ahead)
        b.LF0.rotation.x = -0.2 - (anim === 'graze' ? 0.08 : 0);
        b.RF0.rotation.x = -0.2;
        b.LF0.rotation.z = 0.1;
        b.RF0.rotation.z = -0.1;
      }
      if (anim === 'root') {
        b.neck.rotation.x += 0.2;
        b.head.rotation.x += 0.25 + 0.2 * Math.sin(t * 5);
        b.head.rotation.y = 0.15 * Math.sin(t * 2.3);
      } else if (anim === 'sniff') b.head.rotation.z = 0.25 * Math.sin(t * 0.8); // (head cocked, listening)
      b.jaw.rotation.x = 0.12 * Math.max(0, Math.sin(t * 8.5));
      b.earL.rotation.z += 0.25;
      b.earR.rotation.z -= 0.25;
      break;
    }
    case 'browse': {
      // (WP-GOAT) a browser's head up in a shrub or a low branch, chewing; up on its hind legs to reach (a.rear: the sim's,
      // sim/herds.js): its body pitched up about its hind feet, its fore legs folded, its neck and head forward over them
      // (the rig file's hoofed browse, browseUp, browseRear, browseLift, browseBack, browseFore, browseHind)
      const up = a.rear && !moving;
      const [bn, bn2, bh, bc] = (up ? HT.browseUp : HT.browse) ?? [0, 0, 0, 0];
      b.neck.rotation.x += bn;
      b.neck2.rotation.x += bn2;
      b.head.rotation.x += bh + 0.08 * Math.sin(t * 1.7 + seed * 3);
      b.chest.rotation.x += bc;
      b.head.rotation.y = 0.12 * Math.sin(t * 0.9 + seed * 5);
      b.jaw.rotation.x = 0.1 * Math.max(0, Math.sin(t * 7.5));
      if (up) {
        b.body.rotation.x = -(HT.browseRear ?? 0);
        b.body.position.y += (HT.browseLift ?? 0) * s;
        b.body.position.z -= (HT.browseBack ?? 0) * s;
        const [f0, f1, f2, f3] = HT.browseFore ?? [0, 0, 0, 0], [h0, h1, h2] = HT.browseHind ?? [0, 0, 0];
        for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = f0), (b[id + 1].rotation.x = f1), (b[id + 2].rotation.x = f2), (b[id + 3].rotation.x = f3);
        for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = h0), (b[id + 1].rotation.x = h1), (b[id + 2].rotation.x = h2);
      }
      break;
    }
    case 'look':
    case 'alert': {
      b.neck.rotation.x -= 0.22;
      b.head.rotation.x += 0.12;
      b.earL.rotation.x = b.earR.rotation.x = 0.25;
      b.earL.rotation.z = b.earR.rotation.z = 0;
      if (anim === 'alert' && sp === 'deer') {
        b.tail0.rotation.x += 0.6;
        // a fore foot stamped
        const st = Math.max(0, Math.sin(t * 3 + seed * 5));
        b.LF2.rotation.x = 1.2 * st ** 4;
        b.LF0.rotation.x = -0.15 * st ** 4;
      }
      if (sp === 'fox') b.tail0.rotation.x += 0.2;
      break;
    }
    case 'lie':
    case 'ruminate': {
      b.body.position.y -= F.T.belly * 0.93;
      b.body.rotation.z = 0.1;
      foldLegs(F, 1);
      b.neck.rotation.x -= 0.12;
      b.head.rotation.x += 0.1;
      if (anim === 'ruminate') {
        b.jaw.rotation.x = 0.08 * Math.max(0, Math.sin(t * 5));
        b.jaw.rotation.y = 0.06 * Math.sin(t * 5);
      }
      if (sp === 'fox') {
        // curled up, its brush round its nose
        b.neck.rotation.y = 0.9;
        b.neck.rotation.x += 0.5;
        b.tail0.rotation.y = 0.9;
        b.tail1.rotation.y = 0.7;
      }
      break;
    }
    case 'sit': {
      // (a fox): on its haunches, the fore legs straight
      b.body.rotation.x = -0.55;
      b.body.position.y -= 0.16 * s;
      b.LH0.rotation.x = b.RH0.rotation.x = -1.05;
      b.LH1.rotation.x = b.RH1.rotation.x = 1.6;
      b.LH2.rotation.x = b.RH2.rotation.x = -1.5;
      b.LF0.rotation.x = b.RF0.rotation.x = 0.5;
      b.neck.rotation.x += 0.35;
      b.tail0.rotation.x += 0.3;
      break;
    }
    case 'doze': {
      // a horse resting a hind leg, head low, ears lopped
      b.neck.rotation.x += 0.45;
      b.RH0.rotation.x = 0.05;
      b.RH1.rotation.x = 0.15;
      b.RH2.rotation.x = -0.35;
      b.RH3.rotation.x = 0.8;
      b.body.rotation.z = -0.025;
      b.earL.rotation.z += 0.5;
      b.earR.rotation.z -= 0.5;
      break;
    }
    case 'call': {
      // a stag's bellow: neck out, nose up, mouth wide
      const k = Math.min(1, ((t * 2) % 7) / 1.2);
      b.neck.rotation.x -= 0.15 * k;
      b.neck2.rotation.x -= 0.2 * k;
      b.head.rotation.x -= 0.55 * k;
      b.jaw.rotation.x = 0.45 * k;
      break;
    }
    case 'charge': {
      b.neck.rotation.x += 0.3;
      b.head.rotation.x += 0.15;
      b.earL.rotation.x = b.earR.rotation.x = -0.7;
      break;
    }
    case 'gore': {
      b.head.rotation.x -= 0.5;
      b.neck.rotation.x -= 0.2;
      break;
    }
    case 'stalk': {
      // low, slow, the head level and forward, ears pricked
      b.body.position.y -= 0.12 * s;
      for (const id of ['LF', 'RF']) (b[id + 1].rotation.x -= 0.35), (b[id + 2].rotation.x += 0.45);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x -= 0.3), (b[id + 1].rotation.x += 0.55), (b[id + 2].rotation.x -= 0.3);
      b.neck.rotation.x += 0.45;
      b.head.rotation.x -= 0.2;
      b.earL.rotation.x = b.earR.rotation.x = 0.3;
      break;
    }
    case 'crouch': {
      b.body.position.y -= 0.22 * s;
      for (const id of ['LF', 'RF']) (b[id + 1].rotation.x -= 0.7), (b[id + 2].rotation.x += 1.0);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x -= 0.7), (b[id + 1].rotation.x += 1.2), (b[id + 2].rotation.x -= 0.8);
      b.neck.rotation.x += 0.4;
      b.earL.rotation.x = b.earR.rotation.x = -0.6;
      break;
    }
    case 'jump':
    case 'pounce': {
      // in the air: a deer's, a horse's leap, its legs tucked; a fox's mousing jump, up and nose down onto it
      const f = a.leapF ?? 0.5;
      if (anim === 'pounce') {
        b.body.rotation.x = -0.7 + 1.9 * f;
        for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.9 + 0.4 * f), (b[id + 2].rotation.x = 0.2);
        for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.6 - 0.3 * f), (b[id + 2].rotation.x = -0.2);
        b.neck.rotation.x += 0.3 * f;
        b.tail0.rotation.x += 0.6;
      } else {
        b.body.rotation.x = -0.25 + 0.5 * f;
        for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.7), (b[id + 2].rotation.x = 1.8);
        for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.5), (b[id + 2].rotation.x = -0.6);
      }
      break;
    }
    case 'rear': {
      // a horse shying: up on its hind legs, fore legs folded, head up
      b.body.rotation.x = -0.75;
      b.body.position.y += 0.12 * s;
      for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.5), (b[id + 1].rotation.x = -0.4), (b[id + 2].rotation.x = 1.6);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.55), (b[id + 1].rotation.x = 0.4), (b[id + 2].rotation.x = -0.5);
      b.neck.rotation.x -= 0.3;
      b.earL.rotation.x = b.earR.rotation.x = -0.7;
      break;
    }
    case 'dead': {
      // on its side (the renderer lays it over), legs out, neck out
      for (const id of LEGS) b[id + 0].rotation.x = id[1] === 'F' ? -0.25 : 0.2;
      b.neck.rotation.x -= 0.2;
      b.head.rotation.x -= 0.3;
      b.jaw.rotation.x = 0.1;
      break;
    }
    case 'trumpet': {
      // an elephant trumpeting: head up, ears spread, the trunk raised
      b.neck.rotation.x -= 0.25;
      b.head.rotation.x -= 0.2;
      b.jaw.rotation.x = 0.3;
      break;
    }
    default:
      if (!moving && sp !== 'elephant') b.head.rotation.y = 0.15 * Math.sin(t * 0.3 + seed * 5);
      if (!moving) {
        // (never quite still: the weight shifting, the head and neck moving)
        b.neck.rotation.x += 0.05 * Math.sin(t * 0.37 + seed * 3);
        b.body.rotation.z = 0.012 * Math.sin(t * 0.23 + seed * 11);
        b.head.rotation.x += 0.04 * Math.sin(t * 0.51 + seed * 2);
      }
  }
  if (sp === 'elephant') {
    // (a rigged object moving as an elephant: its trunk's four bones as its fit found them (objects/rigFit.js fitTrunk),
    // swung and curled (swingTrunk); one fitted before it has none: its trunk with its head)
    // its ears: fanned slowly (cooling), spread wide when alert, trumpeting or charging, back in flight
    const wide = anim === 'alert' || anim === 'trumpet' || anim === 'charge' || anim === 'look';
    const flap = wide ? 0.75 + 0.08 * Math.sin(t * 3) : a.fear && moving ? -0.15 : 0.18 + 0.22 * Math.max(0, Math.sin(t * 1.2 + seed * 4)) ** 2;
    b.earL.rotation.set(0, flap, 0);
    b.earR.rotation.set(0, -flap, 0);
    if (F.T.trunkTip) poseTrunk(F, a, anim, t);
    else if (F.T.trunkChain) swingTrunk(F, a, t, moving ? ph : null);
  }
  // a knight's lance and shield: on his horse's frame while he rides it; the lance upright, couched (level) in a charge
  const armed = !!a.rider && a.tack === 'barding';
  b.lance.scale.setScalar(armed && a.lance !== false ? 1 : 1e-4);
  b.shield.scale.setScalar(armed ? 1 : 1e-4);
  if (armed) b.lance.rotation.x = a.lance === 'couched' ? 0.04 : -1.32;
}

/** The ears, tail, a ridden horse's: how far down its lying body drops, for a test (and the lift of one dead on its side). */
export const beastLift = (F) => F.T.width;
