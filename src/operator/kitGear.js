import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mat, matUnique } from '../render/materials.js';
import { traceGlass } from './traceFig.js';
import { templateGarment } from '../sim/clothPattern.js';
import { REST } from './rig.js';
import { SC } from './sculpt.js';
import {
  normalizeGear, normalizeMarks, SHIELD_KINDS, SHIELD_MATS, ARMOUR_METALS, ARMOUR_ORDER, LAMELLAR_LOOK, TOOLS, HEADGEAR, FACEGEAR, HAND_WEAPONS, SPOT_GEO, limbEffects, kitObject, DEFAULT_FACE, KIT_GARMENTS, OWN_KNIFE,
} from '../ai/agentKit.js';
import { attachPoints } from '../rig/attachPoints.js';
import { wornParts, wornFarLevel, onWornReady } from './wornObjects.js';
import { wearGarment, garmentFrame, unwearGarments } from './garmentWear.js';
import { rigFile } from '../rig/rigFiles.js';
import { gearRigs } from '../ai/gearRigs.js';
import { objectModel, wantObjectFile } from '../render/objectFiles.js';
import { gripSpec, shaftGrip } from './heldItems.js';
import { headJewelParts, layerOf, clothUnder, overLift } from './headJewels.js';
import { isHeadJewel, jewelEntry, jewelLayer, JEWEL_METALS, JEWEL_LEGACY, HEAD_JEWELLERY } from '../sim/headJewellery.js';
import { skinCover } from './clothFigure.js';
import { bareHands } from './handSculpt.js';

/**
 * What an agent carries and wears, drawn on the operator figure (PLAN3 EV; the choices: ai/agentKit.js, the Rig's Agent
 * tab: rig/agentPanel.js). Procedural: every piece is made here from primitives, lathes and extruded outlines, with the
 * material library's stuffs (render/materials.js mat: steel, iron, bronze, wood, leather, fabric, paint, rubber, glass)
 * and a few textures painted once on a canvas (a shield's design or the chosen picture on it, mail's rings, a quilted
 * gambeson, a mask's paint, the tattoos). The cloth over the armour (a cloak, a mantle, a surcoat, a tabard) and the hood
 * are 📦 library garments (WP-D: kit/garments/*, kit/headgear/hood, their patterns' drapes: kitClothPattern), worn through
 * the garment fit (operator/garmentWear.js) over his armour in his kit's colour, their loose cloth live close up; the
 * military helmet is his own (operator/rig.js: its file's, operator/wornGear.js).
 * The tools and the wands are their 📦 kit objects' files (FEAT-200, PLAN3 HN: kit/tools/<id>, kit/weapons/wand and
 * staff; render/objectFiles.js draws them with the same shared materials), no longer built here; so are the balaclava,
 * the carnival and ritual masks, the riding boots, climbing shoes and sandals (fitted pieces, wearObject), the scabbard,
 * the crutch, a spear's banner and the crossbow's string (WP-F198), and his looks' jewellery (wearJewellery).
 *
 *   wearKitGear(fig, kit)   his kit's gear on him (once per design: kept while it is the same), off again for none
 *   kitPose(fig)            each frame after his clip (OperatorFigure.update): a blade sheathed or drawn, the shield's
 *                           grip in his left hand, a dead arm hanging, a stiff leg, the crutch upright
 *   kitLadder(fig)          the ladder (render/people.js RUNG): the small kit (pouches, a flask, the belt's buckle, the
 *                           tattoos' detail, glasses, a watch, rings) at the close and near rungs only; the silhouettes
 *                           (a helmet, the shield, a weapon, a mantle) at every rung the figure draws, a worn object's
 *                           far level of detail (objects/lod.js) at the figure rung; and his default face (wearDefaultFace)
 *
 * What is a 📦 library object (FEAT-198: ai/agentKit.js KIT_OBJECTS: the hat, the cap, the nasal helm, the glasses, the
 * watch, rings, a necklace, earrings; and any object in gear.worn, dropped on him in the Rig) is placed, not drawn: its
 * parts (operator/wornObjects.js: the library's, an edit in Objects included, else its recipe) hung at its attach point
 * (rig/attachPoints.js: a bone and an offset in the human's rig file), fitted to his body by the skin's bone maps and to
 * his head by its frame, merged into his skinned kit like the rest (the same geometry and materials for every figure,
 * and his merged buffers shared with every figure dressed the same).
 *   wearDefaultFace(fig)    what a soldier's face wears when his kit chooses none: the sunglasses (once in his sculpt)
 *   kitCover(fig)           what his outfit had where the kit has its own (a knight's helm under a chosen hat, the
 *                           legionary's scutum when he carries another shield) hidden
 *   tattooArt(fig, marks)   his tattoos (his looks' marks) as boxes projecting their pictures on his bare skin (the
 *                           operator shader: operator/shader.js TATTOO_ART)
 *   weaponModel(kind, gear) a hand weapon in the grip's frame (the blade up +y out of the fist, its edge +x): the
 *                           figure's setSword hangs it in either hand
 *   shieldModel(gear)       a shield, its face towards +z; shieldTexture its painted face
 */

const DEG = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function canvas(w, h) {
  if (typeof document !== 'undefined') return Object.assign(document.createElement('canvas'), { width: w, height: h });
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

/* ---------------------------------------------------------------- textures, made once */

const TEX = new Map();
/** A texture painted once on a canvas and kept (null where there is no canvas: node). */
function paintedTexture(key, w, h, draw, { srgb = true, repeat = null } = {}) {
  if (TEX.has(key)) return TEX.get(key);
  const c = canvas(w, h);
  if (!c) return null;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}
const FILE_UV = new WeakMap();
/**
 * A painted texture as a 📦 file's uv reads it (glTF's v down the image, objects/glb.js: not turned over), its image
 * shared with the texture (a picture loaded later shows on both). null stays null (node).
 */
function onFileUv(t) {
  if (!t) return t;
  if (!FILE_UV.has(t)) {
    const c = t.clone();
    c.flipY = false;
    c.needsUpdate = true;
    FILE_UV.set(t, c);
  }
  return FILE_UV.get(t);
}
/** Riveted mail: rows of rings, each overlapping the next (grey on dark: the map and the bump). */
const mailTexture = () =>
  paintedTexture('mail', 128, 128, (g, w, h) => {
    g.fillStyle = '#1a1a1c';
    g.fillRect(0, 0, w, h);
    const r = 5.2;
    for (let y = -1; y < h / (r * 1.5) + 1; y++)
      for (let x = -1; x < w / (r * 1.9) + 1; x++) {
        const cx = x * r * 1.9 + (y % 2 ? r * 0.95 : 0), cy = y * r * 1.5;
        g.strokeStyle = '#d8dadd';
        g.lineWidth = 1.8;
        g.beginPath();
        g.ellipse(cx, cy, r, r * 0.82, 0, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#7d8084';
        g.lineWidth = 0.8;
        g.beginPath();
        g.ellipse(cx + 0.6, cy + 0.7, r - 1.4, r * 0.82 - 1.4, 0, 0.2, 2.2);
        g.stroke();
      }
  }, { srgb: false, repeat: [6, 5] });
/** A gambeson's quilting: diamond stitches pressing the padding into pillows. */
const quiltTexture = () =>
  paintedTexture('quilt', 128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.7);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(1, '#a8a8a8');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5a5a5a';
    g.lineWidth = 3;
    g.setLineDash([5, 3]);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, h);
    g.moveTo(w, 0);
    g.lineTo(0, h);
    g.stroke();
  }, { srgb: false, repeat: [5, 4] });
/**
 * Lamellar: small plates in rows, laced (kit.json lamellarLook; WP-PICFIX). plate: the plates' own tones [left edge, middle,
 * right edge, ground]: a lacquered lamellar's its lacquer's (lamellarTones; the material white, so the lacing keeps its
 * colour), else greys for the metal's colour to tint. The lacing a braid across the foot of each row and cords run down each
 * plate (kebiki odoshi). WP-DESIGNTHUMBS4 painted the lacquer's tones in, its material white; still the samurai's chest came
 * out one dark slab in his picture: the blackened tones near black (#1e1a1b to #5a4f51) and the lacing one thin dark red line
 * a row, his outfit's own lacquer and trim (red, gold: the crowd figure's far off) not used. Now the plates his lacquer, the
 * lacing his trim, the braid and the cords wide enough to read.
 */
export function lamellarTones(hex, L = LAMELLAR_LOOK) {
  const c = [1, 3, 5].map((k) => parseInt(String(hex).slice(k, k + 2), 16) / 255);
  const h = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return (L.tones ?? [[0.6, 0], [1.1, 0.14], [0.55, 0], [0.85, 0.02]]).map(([k, add]) => '#' + c.map((v) => h(v * k + add)).join(''));
}
/** The lamellar's painting (pure on the canvas it is given): its plates in rows, the lacing's braid and cords over them. */
export function paintLamellar(g, w, h, lace, plate, L = LAMELLAR_LOOK) {
  g.fillStyle = plate[3];
  g.fillRect(0, 0, w, h);
  const pw = w / 8, ph = h / 3;
  const band = Math.max(3, Math.round(ph * (L.band ?? 0.1)));
  const cords = L.cords ?? 0, cw = Math.max(1, Math.round(pw * (L.cordWidth ?? 0.12)));
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 8; c++) {
      const x = c * pw + (r % 2 ? pw / 2 : 0), y = r * ph;
      const grd = g.createLinearGradient(x, 0, x + pw, 0);
      grd.addColorStop(0, plate[0]);
      grd.addColorStop(0.5, plate[1]);
      grd.addColorStop(1, plate[2]);
      g.fillStyle = grd;
      g.fillRect(x + 1, y + 1, pw - 2, ph - band - 1);
    }
  g.fillStyle = lace;
  for (let r = 0; r < 3; r++) {
    // (the braid across the row's foot)
    g.fillRect(0, r * ph + ph - band, w, band - 1);
    // (the cords down each plate, from the braid above: a plate's offset row by row, wrapped)
    for (let c = 0; c < 8; c++)
      for (let k = 0; k < cords; k++) {
        const x = (c * pw + (r % 2 ? pw / 2 : 0) + (pw * (k + 1)) / (cords + 1) - cw / 2) % w;
        g.fillRect(x, r * ph, cw, ph - band);
      }
  }
}
const lamellarTexture = (lace, plate, L = LAMELLAR_LOOK) =>
  paintedTexture(`lamellar:${lace}:${plate.join()}:${L.band}:${L.cords}:${L.cordWidth}`, 128, 128, (g, w, h) => paintLamellar(g, w, h, lace, plate, L), { repeat: [8, 3] });

/**
 * A shield's painted face (256²): its field and charge by the design (ai/agentKit.js DESIGNS) in its two colours, the
 * chosen picture over the field ('image', a data URL, drawn when it has loaded), worn: scuffs and a darker rim.
 */
export function shieldTexture(G) {
  const design = G.shieldDesign ?? 'plain';
  const c1 = G.shieldPaint ?? SHIELD_MATS[G.shieldMat ?? SHIELD_KINDS[G.shield]?.mat ?? 'wood']?.colour ?? '#8a6a44';
  const c2 = G.shieldPaint2 ?? '#e8d7a5';
  const key = `shield:${design}:${c1}:${c2}:${design === 'image' ? (G.shieldImage ?? '').length + (G.shieldImage ?? '').slice(-32) : ''}`;
  if (TEX.has(key)) return TEX.get(key);
  const c = canvas(256, 256);
  if (!c) return null;
  const g = c.getContext('2d');
  const W = 256;
  const draw = (img = null) => {
    g.fillStyle = c1;
    g.fillRect(0, 0, W, W);
    g.fillStyle = c2;
    g.strokeStyle = c2;
    const m = W / 2;
    if (design === 'cross') (g.fillRect(m - 22, 0, 44, W), g.fillRect(0, m - 30, W, 44));
    else if (design === 'saltire') {
      g.lineWidth = 42;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(W, W);
      g.moveTo(W, 0);
      g.lineTo(0, W);
      g.stroke();
    } else if (design === 'chevron') {
      g.beginPath();
      g.moveTo(0, W * 0.82);
      g.lineTo(m, W * 0.32);
      g.lineTo(W, W * 0.82);
      g.lineTo(W, W * 0.62);
      g.lineTo(m, W * 0.12);
      g.lineTo(0, W * 0.62);
      g.fill();
    } else if (design === 'quartered') (g.fillRect(0, 0, m, m), g.fillRect(m, m, m, m));
    else if (design === 'pale') g.fillRect(m, 0, m, W);
    else if (design === 'bend') {
      g.lineWidth = 56;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(W, W);
      g.stroke();
    } else if (design === 'star' || design === 'sun') {
      const n = design === 'star' ? 5 : 16, R = design === 'star' ? 92 : 104, r = design === 'star' ? 38 : 64;
      g.beginPath();
      for (let k = 0; k < n * 2; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / n;
        const rr = k % 2 ? r : R;
        g.lineTo(m + Math.cos(a) * rr, m + Math.sin(a) * rr);
      }
      g.fill();
      if (design === 'sun') {
        g.fillStyle = c1;
        g.beginPath();
        g.arc(m, m, 40, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = c2;
        g.beginPath();
        g.arc(m, m, 32, 0, Math.PI * 2);
        g.fill();
      }
    } else if (design === 'rings') {
      g.lineWidth = 16;
      for (const r of [96, 60, 24]) {
        g.beginPath();
        g.arc(m, m, r, 0, Math.PI * 2);
        g.stroke();
      }
    } else if (design === 'dragon') {
      // a wyvern rampant: the body an S, two wings up, the tail curling under
      g.save();
      g.translate(m, m);
      g.beginPath();
      g.moveTo(-10, 70);
      g.bezierCurveTo(-60, 60, -50, 20, -10, 10);
      g.bezierCurveTo(30, 0, 30, -40, 10, -60);
      g.lineTo(26, -78);
      g.lineTo(2, -74);
      g.bezierCurveTo(-14, -44, 16, -24, -14, 0);
      g.bezierCurveTo(-36, 18, -30, 42, 6, 52);
      g.bezierCurveTo(40, 60, 60, 90, 20, 100);
      g.bezierCurveTo(50, 80, 30, 70, -10, 70);
      g.fill();
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, -20);
        g.lineTo(s * 96, -96);
        g.lineTo(s * 80, -40);
        g.lineTo(s * 96, -30);
        g.lineTo(s * 70, 0);
        g.lineTo(s * 84, 14);
        g.lineTo(s * 10, 4);
        g.fill();
      }
      g.restore();
    }
    if (img) {
      // (the picture over the field, as large as fits)
      const k = Math.min((W * 0.86) / img.width, (W * 0.86) / img.height);
      g.drawImage(img, m - (img.width * k) / 2, m - (img.height * k) / 2, img.width * k, img.height * k);
    }
    // wear: scuffs and nicks, the paint thinner at the rim
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.globalAlpha = 0.18;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    for (let k = 0; k < 40; k++) {
      const x = rnd() * W, y = rnd() * W, a = rnd() * 6.28, l = 4 + rnd() * 14;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    g.globalAlpha = 1;
    const rim = g.createRadialGradient(m, m, W * 0.32, m, m, W * 0.72);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = rim;
    g.fillRect(0, 0, W, W);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  TEX.set(key, t);
  if (design === 'image' && G.shieldImage && typeof Image !== 'undefined') {
    const im = new Image();
    im.onload = () => {
      draw(im);
      t.needsUpdate = true;
    };
    im.src = G.shieldImage;
  }
  return t;
}

/* ---------------------------------------------------------------- the hand weapons */

/**
 * The kit objects kitGear's hand weapons are (ai/agentKit.js HAND_WEAPONS keys): each weapon rig's `object` (WP-LOADOUT,
 * FEAT-200 a: ai/gearRigs.js; its `drawnFrom` when it has no object of its own: a banner spear the spear's), but those
 * the figure draws itself (`drawnBy: 'figure'`: the longsword, the katana, the bow, the pistol, the rifle:
 * OperatorFigure.setSword, setPrimary) and those with no object (the gladius, the machete, the other firearms).
 */
export const WEAPON_OBJECTS = Object.fromEntries(
  gearRigs('weapon')
    .filter(({ rig }) => rig.drawnBy !== 'figure' && (rig.drawnFrom ?? rig.object))
    .map(({ id, rig }) => [id, rig.drawnFrom ?? rig.object]),
);

/**
 * A kit object drawn from its file (FEAT-200, FEAT-210): make(M) at once where its file is read already (node reads it
 * at once; M: render/objectFiles.js objectModel), else a group made now and make(M) put in it when the file comes. A
 * page does not read the 29 tool, wand and weapon files before a scene opens (903 KB with their levels): a figure asks
 * for one when it first carries it, and the simulation never waits for it. The late meshes cast shadows unless put()
 * said the group is small (g.userData.kitShadow).
 */
function fromFile(id, make) {
  const M = objectModel(id);
  if (M) return make(M) ?? new THREE.Group();
  const g = new THREE.Group();
  // (still coming: the figure that wears it is drawn whole as his stand-in till it is in, operator/dressing.js, FEAT-313)
  g.userData.kitLoading = true;
  const fill = (M) => {
    g.userData.kitLoading = false;
    const inner = M ? make(M) : null;
    if (!inner) return;
    const cs = g.userData.kitShadow ?? true;
    inner.traverse((m) => {
      if (m.isMesh && !cs) m.castShadow = false;
    });
    g.add(inner);
  };
  wantObjectFile(id)
    .then(() => fill(objectModel(id)))
    .catch((e) => ((g.userData.kitLoading = false), console.warn('kit file', id, e?.message ?? e)));
  return g;
}

/**
 * A hand weapon (ai/agentKit.js HAND_WEAPONS) in the grip's frame: the fist round the origin, the blade or the haft's
 * head up +y, an edge towards +x (as operator/rig.js holds the knife). Its kit object's file (FEAT-200, PLAN3 HN:
 * WEAPON_OBJECTS, made from the builder kitGear had and held to it), its meshes merged by material (a crossbow's
 * prod, string and bolt kept their own: operator/crossbowRig.js draws them through the shot); a banner spear's banner
 * (its colour the gear's) drawn here. null: one the figure draws itself (a
 * longsword, a katana, the gladius, the machete, the bow: OperatorFigure.setSword; the firearms: setPrimary). Its
 * file not read yet: the group now, the weapon in it when the file comes (fromFile).
 */
export function weaponModel(kind, G = null) {
  if (!WEAPON_OBJECTS[kind]) return null;
  const out = fromFile(WEAPON_OBJECTS[kind], (M) => weaponOf(M, kind, G));
  // (merged by material: mergeByMaterial's group, or the one its file is coming into)
  out.userData.kind = kind;
  return out;
}
/** The crossbow file's pieces that move in the shot (operator/crossbowRig.js): not merged with the others. */
const CROSSBOW_MOVING = new Set(['Prod', 'String', 'Bolt', 'Bolt head']);
/** The kit objects drawn with a weapon or on him that are not his kit's choices (WP-F198, FEAT-198: once built here). */
export const GEAR_OBJECTS = { scabbard: 'kit/weapons/scabbard', crutch: 'kit/tools/crutch', banner: 'kit/weapons/banner' };
/**
 * The weapon from its file (M; the crossbow's string is a piece of its file), a banner spear's banner its own 📦 object
 * (kit/weapons/banner, in the grip's frame: its cloth in the gear's colour).
 */
function weaponOf(M, kind, G) {
  const g = new THREE.Group();
  g.userData.kind = kind;
  const list = [];
  M.group.traverse((m) => m.isMesh && list.push(m));
  for (const m of list) {
    m.castShadow = true;
    m.receiveShadow = false;
    // (the crossbow's moving pieces their own meshes: its string drawn, its prod bent, its bolt laid and loosed by
    // operator/crossbowRig.js)
    if (kind === 'crossbow' && CROSSBOW_MOVING.has(m.name)) m.userData.keep = true;
    g.add(m);
  }
  if (kind === 'bannerSpear') {
    // the banner: a swallow-tailed cloth below the head, its colour the gear's (stiff, a little wave in it)
    const col = G?.banner ?? '#b3161b';
    g.add(kitFileModel(GEAR_OBJECTS.banner, (b) => {
      const cloth = b.getObjectByName('Banner');
      cloth?.traverse((m) => {
        if (m.isMesh) m.material = mat('fabric', { color: col, side: THREE.DoubleSide });
      });
      if (cloth) cloth.userData.banner = true;
    }));
  }
  return mergeByMaterial(g);
}

/** The scabbard's file is made for a blade this long (kit/weapons/scabbard: a longsword's). */
const SCABBARD_L = 0.9;
/**
 * A scabbard (its 📦 object, kit/weapons/scabbard: a leather sheath with its chape and locket) for a blade of this
 * length, the blade's way up +y: its sheath stretched to the blade (about its mouth's end), its chape moved to the end;
 * a katana's and a wakizashi's black lacquer. null: no blade with a scabbard.
 */
function scabbardModel(kind, black = null) {
  const L = { dagger: 0.26, shortsword: 0.64, twoHander: 1.1, sabre: 0.84, rapier: 1.0, wakizashi: 0.52, longsword: 0.9, katana: 0.76, gladius: 0.52, machete: 0.47 }[kind];
  if (!L) return null;
  // (black: lacquered whatever its blade, a samurai's tanto beside his katana: OWN_KNIFE.lacquerWith)
  const lacquer = black ?? (kind === 'katana' || kind === 'wakizashi');
  const g = kitFileModel(GEAR_OBJECTS.scabbard, (s) => {
    const body = s.getObjectByName('Scabbard'), chape = s.getObjectByName('Chape');
    if (body) {
      body.scale.y = L / SCABBARD_L;
      body.position.y = 0.05 * (1 - L / SCABBARD_L);
      if (lacquer) body.traverse((m) => m.isMesh && (m.material = mat('leather', { color: '#16101a', rough: 0.55 })));
    }
    if (chape) chape.position.y = L - SCABBARD_L;
  }, { merge: true });
  g.userData.len = L;
  return g;
}
/** Where a blade hangs sheathed: its bone, the scabbard's mouth (figure space), its way down the blade (unit), its edge. */
const SHEATH_AT = {
  hip: { bone: 'hips', at: [0.19, 0.98, 0.06], down: [0.12, -0.97, -0.2], edge: [0, 0, 1] },
  back: { bone: 'chest', at: [-0.12, 1.5, -0.16], down: [0.52, -0.85, 0.05], edge: [0, 0, -1] },
  thigh: { bone: 'thighR', at: [-0.19, 0.95, 0.0], down: [0.0, -1, 0.06], edge: [0, 0, 1] },
};
const sheathFrame = (where, flip = false) => frameOfSheath(SHEATH_AT[where] ?? SHEATH_AT.hip, flip);
/** A scabbard's frame on its bone from its place (SHEATH_AT's, or a table's: kit.json ownKnife): { bone, p, q }. */
function frameOfSheath(S, flip = false) {
  // (the blade's +y up out of the mouth: the frame's y the reverse of its way down; x along the edge)
  const y = V(...S.down).normalize().negate();
  const xRaw = V(...S.edge);
  const x = xRaw.sub(y.clone().multiplyScalar(xRaw.dot(y))).normalize();
  const z = x.clone().cross(y);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  // (the blade's own y points down into the scabbard: turned over)
  const down = flip ? q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI)) : q;
  return { bone: S.bone, p: V(...S.at).sub(REST[S.bone]), q: down };
}

/* ---------------------------------------------------------------- shields */

/**
 * The kit objects a shield is (ai/agentKit.js SHIELD_KINDS keys; FEAT-198: kitGear's primitives baked into them): each
 * shield rig's `object` (WP-LOADOUT, FEAT-200 a: shields.rig.json, ai/gearRigs.js).
 */
export const SHIELD_OBJECTS = Object.fromEntries(gearRigs('shield').filter(({ rig }) => rig.object).map(({ id, rig }) => [id, rig.object]));
/**
 * A shield (ai/agentKit.js SHIELD_KINDS, SHIELD_MATS): its face towards +z, the grip behind its middle at the origin.
 * Its 📦 kit object's file (FEAT-198: kit/shields/<kind>, the dished disc or the bent outline, rim, boss, grip and strap
 * kitGear drew from primitives, baked into it and that code deleted), dressed in the gear's choices: its Shield face
 * painted (shieldTexture, on the file's uv) or the riot shield's clear polycarbonate, its Rim iron or rawhide by the
 * material; the rest as the file draws them. kg on userData. Its file not read yet: the group now, the shield in it
 * when the file comes (fromFile).
 */
export function shieldModel(gear) {
  const G = normalizeGear(gear) ?? {};
  const kind = G.shield;
  const S = SHIELD_KINDS[kind];
  if (!S?.shape || !SHIELD_OBJECTS[kind]) return null;
  const out = fromFile(SHIELD_OBJECTS[kind], (M) => shieldOf(M, G, kind));
  out.userData.kind = kind;
  out.userData.kg = S.kg;
  return out;
}
/** The shield from its file (M), its face and rim in the gear's materials. */
function shieldOf(M, G, kind) {
  const S = SHIELD_KINDS[kind];
  const Mt = SHIELD_MATS[G.shieldMat ?? S.mat ?? 'wood'];
  const tex = kind === 'riot' ? null : onFileUv(shieldTexture({ ...G, shieldMat: G.shieldMat ?? S.mat }));
  const face =
    kind === 'riot'
      ? null
      : tex
        ? matUnique(Mt.face === 'steel' ? 'paint' : Mt.face === 'metal' ? 'bronze' : 'paint', { map: tex, rough: Mt.face === 'metal' ? 0.4 : 0.6, wear: 0.25 })
        : mat('paint', { color: G.shieldPaint ?? Mt.colour, wear: 0.25 });
  const rim = kind === 'riot' ? null : Mt.rim || Mt.face === 'steel' ? mat('iron') : Mt.face === 'metal' ? mat('bronze') : mat('leather', { color: '#4a3020' });
  const g = new THREE.Group();
  g.userData.kind = kind;
  const list = [];
  M.group.traverse((m) => m.isMesh && m.visible && list.push(m));
  for (const m of list) {
    const piece = m.parent?.name ?? '';
    if (piece === 'Shield face' && face) m.material = face;
    else if (piece === 'Rim' && rim) m.material = rim;
    m.castShadow = true;
    m.receiveShadow = true;
    m.updateWorldMatrix(true, false);
    const c = new THREE.Mesh(m.geometry, m.material);
    c.applyMatrix4(m.matrixWorld);
    c.castShadow = c.receiveShadow = true;
    c.name = piece;
    g.add(c);
  }
  g.userData.kg = S.kg;
  return g;
}
/** Where his shield is held (figure space): before his left side, its face a little out to the left; slung on his back. */
const SHIELD_HOLD = { at: [0.2, 1.08, 0.34], rot: [0, 0.32, 0], back: [0, 1.25, -0.2], backRot: [0, Math.PI, 0] };
/** A second weapon worn on the belt when his left hand has the shield (figure space, on the hips: right hip, blade down). */
const OFF_BELT = { at: [-0.2, 0.98, 0.05], rot: [Math.PI, 0, -0.12] };

/* ---------------------------------------------------------------- tools, wands, headgear, masks, accessories */

/**
 * A kit object drawn from its file (FEAT-200, PLAN3 HN: public/library/objects/<id>/, made from the builder kitGear had
 * and held to it: every point, the same shared materials, render/materials.js mat) in its own frame: a copy of its
 * meshes (its file's geometry and materials, shared), casting shadows; dress(M.group) once it is there (merge: its
 * meshes then merged by material, as his kit's are, also when it comes late). A group now: its model in it when its
 * file is read (fromFile: node at once, a page when a figure first carries it).
 */
function kitFileModel(id, dress = null, { merge = false } = {}) {
  return fromFile(id, (M) => {
    const g = M.group;
    g.traverse((m) => {
      if (m.isMesh) (m.castShadow = true), (m.receiveShadow = false);
    });
    dress?.(g);
    return merge ? mergeByMaterial(g) : g;
  });
}
/**
 * A kit object of the library drawn whole, its meshes merged by material (a group now, the object in it when its file
 * comes): the pirate's holster and flintlock (WP-REBASE: operator/rig.js setLoadout puts them in the pistol's frame).
 */
export const kitObjectModel = (id) => kitFileModel(id, null, { merge: true });
/** The kit objects a tool or a wand is (ai/agentKit.js TOOLS, WANDS keys). */
const toolObject = (id) => `kit/tools/${id}`;
const wandObject = (kind) => (kind === 'staff' ? 'kit/weapons/staff' : 'kit/weapons/wand');

/** A tool (ai/agentKit.js TOOLS) as a group: its handle's top at the origin and its length down −y (hung or held). */
export function toolModel(id) {
  if (!TOOLS[id]) return null;
  // (the torch's flame casts no shadow)
  const g = kitFileModel(toolObject(id), id === 'torch' ? (t) => {
    for (const m of t.getObjectByName('Light')?.children ?? []) if (m.isMesh) (m.castShadow = false), (m.userData.flame = true);
  } : null);
  g.userData.kind = id;
  // (a lantern, a torch: a light he carries)
  if (TOOLS[id].use === 'light') g.userData.light = true;
  return g;
}
/** Where the belt's slots are (figure space, on the hips bone): right front, right back, back, left back, left front. */
const BELT = [[-0.17, 0.95, 0.07], [-0.15, 0.95, -0.1], [0.0, 0.95, -0.17], [0.15, 0.95, -0.1], [0.17, 0.95, 0.07]];
/** A long tool (a pickaxe, a shovel) slung across his back instead. */
const BACK_SLOT = { at: [0.05, 1.45, -0.19], rot: [0, 0, 0.5] };

/** A wand or a staff (ai/agentKit.js WANDS) as a group, held at its grip (the origin), from its kit object's file. */
export function wandModel(kind) {
  return kitFileModel(wandObject(kind));
}

/* (the hat's brim and the glasses' lenses: their objects' files now, kit/headgear/hat and kit/headgear/glasses, FEAT-198, FEAT-200) */

/** A mask's painted face (carnival: gilt over a colour, the eyes cut out; ritual: wood, painted stripes, dark holes). */
const maskTexture = (kind, col) =>
  paintedTexture(`mask:${kind}:${col}`, 256, 128, (g, w, h) => {
    if (kind === 'carnival') {
      g.fillStyle = col;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e8c15a';
      g.lineWidth = 6;
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        g.arc(w / 2, h * 1.3, 60 + k * 18, Math.PI * 1.15, Math.PI * 1.85);
        g.stroke();
      }
      g.fillStyle = '#ffffff';
      g.globalCompositeOperation = 'destination-out';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(w / 2 + s * 32, h * 0.52, 16, 11, s * 0.25, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      const grd = g.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#8a5a32');
      grd.addColorStop(1, '#5a3820');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(30,18,8,0.35)';
      for (let k = 0; k < 30; k++) {
        g.beginPath();
        g.moveTo(0, k * 4.5);
        g.bezierCurveTo(w * 0.3, k * 4.5 + 6, w * 0.6, k * 4.5 - 6, w, k * 4.5);
        g.stroke();
      }
      g.fillStyle = col;
      for (const s of [-1, 1]) g.fillRect(w / 2 + s * 70 - 8, 10, 16, h - 20);
      g.fillStyle = '#f0eadc';
      g.fillRect(w / 2 - 5, 8, 10, h * 0.55);
      g.fillStyle = '#0a0806';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(w / 2 + s * 40, h * 0.42, 18, 10, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.ellipse(w / 2, h * 0.82, 26, 8, 0, 0, Math.PI * 2);
      g.fill();
    }
  });

/* ---------------------------------------------------------------- tattoos: pictures projected on the skin */

/** A tattoo's design (ai/agentKit.js TATTOOS) drawn in ink on a clear square (its slot of the atlas). */
function drawTattoo(g, x0, size, T, img) {
  g.save();
  g.translate(x0 + size / 2, size / 2);
  const ink = T.colour ?? '#16202e';
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const s = size / 256;
  g.scale(s, s);
  const d = T.design;
  if (img) {
    const k = Math.min(230 / img.width, 230 / img.height);
    g.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
  } else if (d === 'anchor') {
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(0, -90);
    g.lineTo(0, 80);
    g.moveTo(-50, -60);
    g.lineTo(50, -60);
    g.stroke();
    g.beginPath();
    g.arc(0, -104, 16, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 10, 80, 0.25 * Math.PI, 0.75 * Math.PI);
    g.stroke();
    for (const x of [-57, 57]) {
      g.beginPath();
      g.moveTo(x, 66);
      g.lineTo(x + (x > 0 ? 18 : -18), 46);
      g.stroke();
    }
  } else if (d === 'rose') {
    g.lineWidth = 6;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.arc(0, -30, 14 + k * 11, k * 1.1, k * 1.1 + 4.4);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, 30);
    g.bezierCurveTo(10, 70, -10, 90, 4, 120);
    g.stroke();
    for (const s2 of [-1, 1]) {
      g.beginPath();
      g.ellipse(s2 * 26, 66, 22, 10, s2 * 0.6, 0, Math.PI * 2);
      g.fill();
    }
  } else if (d === 'tribal') {
    g.lineWidth = 3;
    for (const s2 of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, -110);
      g.bezierCurveTo(s2 * 90, -80, s2 * 20, -20, s2 * 100, 10);
      g.bezierCurveTo(s2 * 40, 0, s2 * 60, 60, 0, 110);
      g.bezierCurveTo(s2 * 30, 50, s2 * 10, 0, s2 * 40, -30);
      g.bezierCurveTo(s2 * 10, -50, s2 * 20, -80, 0, -110);
      g.fill();
    }
  } else if (d === 'skull') {
    g.beginPath();
    g.arc(0, -20, 70, Math.PI * 0.85, Math.PI * 2.15);
    g.lineTo(40, 70);
    g.lineTo(-40, 70);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (const x of [-28, 28]) {
      g.beginPath();
      g.arc(x, -10, 20, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.moveTo(0, 20);
    g.lineTo(-10, 40);
    g.lineTo(10, 40);
    g.fill();
    for (let x = -30; x <= 30; x += 15) g.fillRect(x - 2, 55, 4, 16);
    g.globalCompositeOperation = 'source-over';
  } else if (d === 'dragon') {
    g.lineWidth = 18;
    g.beginPath();
    g.moveTo(-90, 100);
    g.bezierCurveTo(-120, 20, 60, 40, 30, -20);
    g.bezierCurveTo(0, -70, -60, -40, -30, -90);
    g.stroke();
    g.beginPath();
    g.moveTo(-30, -90);
    g.lineTo(-10, -120);
    g.lineTo(0, -88);
    g.lineTo(-30, -90);
    g.fill();
    g.lineWidth = 4;
    for (let k = 0; k < 9; k++) {
      const t = k / 8;
      g.beginPath();
      g.moveTo(-80 + t * 100, 90 - t * 170);
      g.lineTo(-70 + t * 100, 70 - t * 170);
      g.stroke();
    }
  } else if (d === 'stars') {
    for (const [x, y, r] of [[-50, -40, 30], [40, 0, 24], [-10, 60, 20]]) {
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        g.lineTo(x + Math.cos(a) * (k % 2 ? r * 0.42 : r), y + Math.sin(a) * (k % 2 ? r * 0.42 : r));
      }
      g.fill();
    }
  } else {
    g.font = 'bold 64px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(T.text || 'MOTHER', 0, 0, 240);
  }
  g.restore();
}
/**
 * His tattoos (his looks' marks: ai/agentKit.js normalizeMarks) on his material: each a box in his bind space at its
 * spot (SPOT_GEO: the limb's axis, its radius, the side it faces), as large as its scale says and turned by its rot, the
 * pictures in one atlas (four slots across). On the operator shader's skin only (operator/shader.js TATTOO_ART): under
 * his clothes nothing shows. The old forearms' pattern (looks.tattoos) stays as it was.
 */
export function tattooArt(fig, marks) {
  const T = fig.mat?.userData?.tattooArt;
  if (!T) return;
  const L = (normalizeMarks(marks) ?? []).slice(0, 4);
  const key = JSON.stringify(L);
  if (fig.tattooKey === key) return;
  fig.tattooKey = key;
  T.n.value = 0;
  if (!L.length) return;
  L.forEach((M, i) => tattooBox(M, T.p.value[i]));
  T.n.value = L.length;
  const c = canvas(1024, 256);
  if (!c) return;
  const g = c.getContext('2d');
  const tex = (fig.tattooTex ??= new THREE.CanvasTexture(c));
  tex.image = c;
  tex.colorSpace = THREE.SRGBColorSpace;
  const redraw = (imgs) => {
    g.clearRect(0, 0, 1024, 256);
    L.forEach((M, i) => drawTattoo(g, i * 256, 256, M, imgs[i]));
    tex.needsUpdate = true;
  };
  const imgs = L.map(() => null);
  redraw(imgs);
  T.tex.value = tex;
  L.forEach((M, i) => {
    if (!M.image || typeof Image === 'undefined') return;
    const im = new Image();
    im.onload = () => {
      imgs[i] = im;
      if (fig.tattooKey === key) redraw(imgs);
    };
    im.src = M.image;
  });
}
/** A mark's box (its matrix: bind space → the box: x, y the picture's across [-0.5, 0.5], z the axis out [0, 0.5]). */
export function tattooBox(M, out = new THREE.Matrix4()) {
  const S = SPOT_GEO[M.at];
  const a = V(...S.a), b = V(...S.b);
  const axis = b.clone().sub(a).normalize();
  const out0 = V(...S.dir);
  const z = out0.sub(axis.clone().multiplyScalar(out0.dot(axis))).normalize();
  let y = axis.clone();
  let x = y.clone().cross(z).normalize();
  // (turned about its face by rot)
  const r = (M.rot ?? 0) * DEG;
  const xr = x.clone().multiplyScalar(Math.cos(r)).add(y.clone().multiplyScalar(Math.sin(r)));
  y = y.clone().multiplyScalar(Math.cos(r)).sub(x.clone().multiplyScalar(Math.sin(r)));
  x = xr;
  const c = a.clone().lerp(b, S.t ?? 0.5);
  const size = S.size * (M.scale ?? 1);
  const depth = 2 * (S.r + 0.04);
  const W = new THREE.Matrix4().makeBasis(x.multiplyScalar(size), y.multiplyScalar(size), z.multiplyScalar(depth));
  W.setPosition(c);
  return out.copy(W.invert());
}

/* ---------------------------------------------------------------- on the figure */

/* ---------------------------------------------------------------- armour: its objects in his kit's metal */

/** How far each armour layer stands off his body (m): the cloth over it drapes that much farther out. */
const ARMOUR_THICK = { gambeson: 0.018, mail: 0.024, lamellar: 0.03, breastplate: 0.04 };
/**
 * What an armour layer's pieces are drawn in (FEAT-198: its object's file has the bright steel's or the quilt's plain
 * look; his kit chooses the metal, the mail's rings, the quilting, the lamellar's lacing): part → a material, or null
 * for the file's own (a piece the user added of another stuff: its own look).
 */
function armourDress(layer, G, metal, metalCol) {
  const isMetal = (part) => part.kind === 'steel' || part.kind === 'iron' || part.kind === 'paint';
  if (layer === 'gambeson') {
    const q = onFileUv(quiltTexture());
    const cloth = mat('fabric', { color: '#b9a88a', rough: 0.95, ...(q ? { map: q, bumpMap: q, bumpScale: 3 } : {}) });
    return (p, part) => (part.kind === 'fabric' ? cloth : null);
  }
  if (layer === 'mail') {
    const tx = onFileUv(mailTexture());
    const mm = tx ? matUnique('steel', { color: metalCol, rough: 0.45, map: tx, bumpMap: tx, bumpScale: 2.5 }) : mat('steel', { color: metalCol, rough: 0.45 });
    return (p, part) => (isMetal(part) ? mm : null);
  }
  if (layer === 'lamellar') {
    // (lacquered (his gear's lacquer, the samurai's his outfit's; or blackened: the look's lacquer): its tones painted in the
    // plates and the lacing on them, the material white; else grey plates tinted by the metal. The lacing his gear's, else the
    // look's: kit.json lamellarLook, WP-PICFIX)
    const L = LAMELLAR_LOOK;
    const lacquer = G.lacquer ?? (G.metal === 'blackened' ? L.lacquer ?? '#2a2526' : null);
    const tx = onFileUv(lamellarTexture(G.lacing ?? L.lacing ?? '#7a1414', lacquer ? lamellarTones(lacquer, L) : L.greys ?? ['#8a8a8a', '#e8e8e8', '#7a7a7a', '#c8c8c8'], L));
    const lm = matUnique(lacquer ? 'paint' : 'steel', { color: lacquer ? (tx ? '#ffffff' : lacquer) : metalCol, rough: lacquer ? L.lacquerRough ?? 0.25 : L.rough ?? 0.35, ...(tx ? { map: tx } : {}) });
    return (p, part) => (isMetal(part) ? lm : null);
  }
  return (p, part) => (isMetal(part) ? metal : null);
}

/* ---------------------------------------------------------------- worn 📦 library objects (FEAT-198) */

/** The figures wearing each object (dressed again when its library version comes in or changes). */
const WEARERS = new Map();
/** Merged skinned buffers by what made them (a kit, a head's frame, the objects' versions): shared by figures alike. */
const SHARED = new Map();
onWornReady((id) => {
  for (const f of [...(WEARERS.get(id) ?? [])]) {
    if (f.kitGear?.objects?.includes(id)) {
      f.kitGearKey = null;
      wearKitGear(f, f.kitGearKit);
    }
    if (f.faceWorn?.object === id) dropDefaultFace(f);
    if (f.jewelObjects?.includes(id)) wearJewellery(f, f.jewelKey, f.jewelMetal, f.jewelHeadNow);
  }
});
const wears = (fig, id) => (WEARERS.get(id) ?? WEARERS.set(id, new Set()).get(id)).add(fig);
/** His head's frame as a key (the sculpted head's: a woman's, a child's). */
const headKey = (fig) => (fig.headFrame ? fig.headFrame.matrix.elements.map((v) => v.toFixed(4)).join(',') : '');

let PTS = null, PTS_FILE = null, PTS_OWN = null, PTS_REV = 0;
/** The human's attach points (his rig file's; the Skeleton & IK's while being edited: useAttachPoints). */
export function kitAttachPoints() {
  if (PTS_OWN) return PTS_OWN;
  const f = rigFile('human');
  if (f !== PTS_FILE || !PTS) (PTS_FILE = f), (PTS = attachPoints(f)), PTS_REV++;
  return PTS;
}
/**
 * Attach points to wear by (the workbench's edit, before it is saved; null: the rig file's): every figure that
 * wears a library object puts it on again at the moved point.
 */
export function useAttachPoints(T = null) {
  PTS_OWN = T;
  PTS = null;
  PTS_REV++;
  const figs = new Set();
  for (const S of WEARERS.values()) for (const f of S) figs.add(f);
  for (const f of figs) {
    f.kitGearKey = null;
    wearKitGear(f, f.kitGearKit);
    if (f.faceWorn) dropDefaultFace(f), wearDefaultFace(f);
  }
}
const _e = new THREE.Euler(), _qa = new THREE.Quaternion();
/** A point's frame (and an item's own offset, turn and size within it) as a matrix in its bone's frame. */
export function pointMatrix(P, item = {}) {
  const D = Math.PI / 180;
  const M = new THREE.Matrix4().compose(V(...P.at), new THREE.Quaternion().setFromEuler(_e.set(P.rot[0] * D, P.rot[1] * D, P.rot[2] * D)), V(1, 1, 1));
  if (item.offset || item.rot || item.scale) {
    const r = item.rot ?? [0, 0, 0], s = item.scale ?? 1;
    M.multiply(new THREE.Matrix4().compose(V(...(item.offset ?? [0, 0, 0])), _qa.setFromEuler(_e.set(r[0] * D, r[1] * D, r[2] * D)), V(s, s, s)));
  }
  return M;
}
/**
 * A worn object's piece by its name (FEAT-198): "<label> @<bone>" is fitted, drawn on his bind pose and hung on that
 * bone (operator/rig.js BONES, or headFrame: the head's frame as if it sat at the head bone's rest), the rest at the
 * object's point; "(small)" at its end: small kit, drawn close up only (kitLadder). → { label, bone, small }.
 */
export function wornPiece(name) {
  const m = /^(.*?)(?:\s+@(\w+))?(\s+\(small\))?$/.exec(String(name ?? ''));
  return { label: m[1], bone: m[2] ?? null, small: !!m[3] };
}
/** A fitted piece's frame: its bone's bind place taken off (the head's frame: the head bone's). */
const fittedMatrix = (bone) => {
  const R = REST[bone === 'headFrame' ? 'head' : bone];
  return R ? new THREE.Matrix4().makeTranslation(-R.x, -R.y, -R.z) : null;
};
/**
 * A 📦 library object hung on him at its attach point (operator/wornObjects.js: its parts, the library's or its recipe's;
 * its far level of detail beside its full mesh when it has one and is not small kit). item: { object, at ('body': each
 * piece fitted on its own bone, wornPiece), offset, rot, scale, small (the close rungs only; auto: by its size; a
 * "(small)" piece always), silhouette, trace (glasses: each figure's own materials reading his traces), dress(part) → a
 * material of the kit's own for that part (his armour's metal, the mail's rings) or null, skip(part) → true: left off
 * (the coif under a helm) }. → true when it is on him (false: not known yet; it comes when it is read).
 */
export function wearObject(fig, K, put, item) {
  const pts = kitAttachPoints();
  const fitted = item.at === 'body';
  const P = pts[item.at] ?? pts.chest;
  K.objects.push(item.object);
  wears(fig, item.object);
  const W = wornParts(item.object);
  if (!W?.parts?.length) return false;
  K.revs = (K.revs ?? '') + `${item.object}@${W.rev ?? 'file'};`;
  let small = item.small;
  if (fitted) small ??= false;
  else if (small === undefined || item.auto) {
    let r = 0;
    for (const p of W.parts) {
      if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
      r = Math.max(r, p.geometry.boundingSphere.center.length() + p.geometry.boundingSphere.radius);
    }
    small = r * (item.scale ?? 1) < 0.09;
  }
  const far = small ? 0 : wornFarLevel(item.object);
  const WF = far ? wornParts(item.object, { level: far }) : null;
  const M = fitted ? null : pointMatrix(P, item);
  const own = (K.traceCache ??= new Map());
  for (const [set, tag] of WF?.parts?.length ? [[W, 'near'], [WF, 'far']] : [[W, null]])
    for (const part of set.parts) {
      const pc = wornPiece(part.name);
      if (item.skip?.(pc, part)) continue;
      // (a small piece: close up only, its full mesh; a fitted piece on its own bone)
      const tiny = small || pc.small;
      if (tiny && tag === 'far') continue;
      const bone = fitted ? (pc.bone && (pc.bone === 'headFrame' || fig.bones?.[pc.bone]) ? pc.bone : null) : P.bone;
      if (!bone) continue;
      let m = item.dress?.(pc, part) ?? part.material;
      if (item.trace) {
        if (!own.has(m)) {
          const c = traceGlass(m.clone());
          own.set(m, c);
          (K.traceMats ??= []).push(c.userData.trace);
        }
        m = own.get(m);
      }
      const o = new THREE.Mesh(part.geometry, m);
      o.applyMatrix4(M ?? fittedMatrix(bone));
      put(o, bone, null, { small: tiny, silhouette: item.silhouette ?? !tiny, tag: tiny ? null : tag });
    }
  return true;
}

/**
 * A 📦 library object at an attach point as a plain group on its bone, not merged into his kit (what the figure shows
 * and hides itself: his gas mask, operator/rig.js setMask): its parts at the point, filled when its file is read and
 * again when the library's version comes in or changes (an edit in Objects). → the group.
 */
export function pointObject(fig, id, at) {
  const P = kitAttachPoints()[at] ?? kitAttachPoints().head;
  const par = P.bone === 'headFrame' ? fig.headFrame : fig.bones?.[P.bone];
  const g = new THREE.Group();
  g.name = `worn:${id}`;
  const fill = () => {
    const W = wornParts(id);
    if (!W?.parts?.length) return;
    g.clear();
    const M = pointMatrix(P);
    for (const part of W.parts) {
      const o = new THREE.Mesh(part.geometry, part.material);
      o.applyMatrix4(M);
      o.castShadow = true;
      o.name = part.name;
      g.add(o);
    }
  };
  fill();
  const off = onWornReady((x) => {
    if (!g.parent) return off();
    if (x === id) fill();
  });
  par?.add(g);
  return g;
}

/** The looks' jewellery's metal parts (by their look's kind): in his looks' metal. */
const JEWEL_METAL = new Set(['gold', 'silver', 'brass']);
/**
 * His looks' jewellery (looks.jewellery: necklace, chain, earrings, studs, bracelet, nose, brow, lip, ring, ringR) as
 * their 📦 objects (ai/agentKit.js KIT_OBJECTS.jewel: the kit's own necklace, earrings and ring where it has them; FEAT-198),
 * each part on its bone, its metal parts in his looks' metal (gold, silver): [{ bone (a BONES name or 'headFrame'),
 * mesh (in its bone's frame), object }], .objects the objects asked for (one not read yet: left out, wearJewellery
 * dresses him again when it comes). None cast a shadow. The head jewellery library's models (FEAT-368: an entry 'id' or
 * 'id:metal', sim/headJewellery.js) at their points on his head (operator/headJewels.js; head: his head's model and shape at
 * rest, { model, H, n }), in the entry's metal, else his looks', else their own.
 */
export function jewelParts(kinds, metal = null, head = null) {
  const out = [];
  out.objects = [];
  const M = mat(JEWEL_METALS[metal] ? metal : 'gold');
  const pts = kitAttachPoints();
  for (const k of new Set(kinds)) {
    if (isHeadJewel(jewelEntry(k).id)) {
      const H = headJewelParts(k, metal, head);
      out.objects.push(...H.objects);
      out.push(...H);
      continue;
    }
    // (an old kind's object, its layer after it: 'chain~under', FEAT-368 WP-JEWEL3)
    const kid = jewelEntry(k).id, I = kitObject('jewel', kid);
    if (!I) continue;
    out.objects.push(I.object);
    const W = wornParts(I.object);
    if (!W?.parts?.length) continue;
    const P = I.at === 'body' ? null : pts[I.at];
    const PM = P ? pointMatrix(P, I) : null;
    for (const part of W.parts) {
      const bone = P ? P.bone : wornPiece(part.name).bone;
      if (!bone) continue;
      const m = new THREE.Mesh(part.geometry, JEWEL_METAL.has(part.kind) ? M : part.material);
      m.applyMatrix4(PM ?? fittedMatrix(bone));
      m.castShadow = false;
      m.name = 'jewel';
      const O = JEWEL_LEGACY[kid], Ly = O ? layerOf(k, O.kind, O.at[0], bone, m, null, true) : null;
      if (Ly) m.userData.layer = Ly;
      out.push({ bone, mesh: m, object: I.object });
    }
  }
  return out;
}
/**
 * His looks' jewellery on him (OperatorFigure.setJewellery; list: its kinds, an array or 'a, b'): jewelParts hung on his
 * bones (his head's frame for what sits at the ears), one group shown and hidden together (fig.jewels: the ladder's
 * close rung, applyLadder); again when an object of it comes in or is edited in Objects. → fig.jewels or null.
 */
export function wearJewellery(fig, list = null, metal = null, head = null) {
  if (fig.jewels) {
    for (const m of fig.jewels.userData.parts) m.parent?.remove(m);
    fig.jewels = null;
  }
  for (const id of fig.jewelObjects ?? []) WEARERS.get(id)?.delete(fig);
  fig.jewelObjects = null;
  fig.jewelMetal = metal;
  fig.jewelHeadNow = head;
  const L = Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[ ,]+/).filter(Boolean) : [];
  if (!L.length) return null;
  const parts = jewelParts(L, metal, head);
  fig.jewelObjects = parts.objects;
  for (const id of parts.objects) wears(fig, id);
  const J = { userData: { parts: [] } };
  for (const { bone, mesh } of parts) {
    const b = bone === 'headFrame' ? fig.headFrame : fig.bones?.[bone];
    if (!b) continue;
    b.add(mesh);
    J.userData.parts.push(mesh);
  }
  // (shown and hidden together; a piece under his clothes or kit never: jewelsUnder)
  // (FEAT-459: what he wears in his hair by its own rungs, hairAccessories.json lod (setHair: the close and near ones); a tie
  // not drawn till his hair hangs it where it is tied, operator/hairGroom.js placeTies)
  let shown = J.userData.parts[0]?.visible ?? false, hairShown = shown;
  J.shownOf = (m) => (m.userData.hairAcc ? hairShown : shown) && !m.userData.under && !m.userData.unplaced;
  Object.defineProperty(J, 'visible', { get: () => shown, set: (v) => ((shown = !!v), J.userData.parts.forEach((m) => (m.visible = J.shownOf(m)))) });
  J.setHair = (v) => {
    if (hairShown === !!v) return;
    hairShown = !!v;
    for (const m of J.userData.parts) if (m.userData.hairAcc) m.visible = J.shownOf(m);
  };
  fig.jewels = J;
  jewelsUnder(fig);
  return J;
}
const UNDER = HEAD_JEWELLERY.bodyPoints.under;
const _jp = new THREE.Vector3();
/** A point's place along his arm (s 'L' | 'R', bind space): 0 the shoulder .. 1 the elbow .. 2 the wrist (sim/clothDrape.js coverOfDrapes' arms). */
function armPlace(p, s) {
  const S = REST['upperArm' + s], E = REST['foreArm' + s], W = REST['hand' + s];
  if (!S || !E || !W) return null;
  const on = (a, b) => {
    const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
    return [t, a.clone().addScaledVector(ab, t).distanceTo(p)];
  };
  const [u, du] = on(S, E), [v, dv] = on(E, W);
  return dv < du ? 1 + v : u;
}
/**
 * His jewellery's pieces under his clothes or kit hidden (FEAT-291, WP-PERSONFIX; src/files/rules/headJewellery.json
 * bodyPoints.under): every crowd person wears his own since WP-PERSON2, and a chain lay 4 cm inside the sniper team's
 * smocks, a ring inside a glove. A chain or necklace under his garments' cover of his trunk, a bracelet or armband under a
 * sleeve, a ring on a gloved hand, an ear's piece under a helmet, hood or coif, a face's under a balaclava or a mask. Again
 * when what covers him changes (OperatorFigure.applyLadder, each frame: cheap when it has not).
 * FEAT-368 (WP-JEWEL3, the user's answer 341: a necklace is mostly worn over the shirt): a necklace, bracelet or arm band
 * worn over his clothes (its entry's '~over', a necklace's own way: sim/headJewellery.js jewelLayer) is never hidden by
 * them: laid on his garments' outer surface (operator/headJewels.js overLift), hidden only where it would have to spread
 * past the rules' most (a coat buttoned over a choker); one worn under them (tucked; a bracelet's and arm band's own way)
 * hidden where they cover it, as before.
 */
export function jewelsUnder(fig) {
  const J = fig.jewels;
  if (!J) return;
  const C = skinCover(fig), K = fig.kitGear, bare = bareHands(fig), helm = !!(K?.hidesHair || fig.parts?.helmet?.visible), face = !!K?.hidesFace;
  const Ds = C ? (fig.cloth?.items ?? []).map((it) => it.D) : [];
  const U = J.underOf;
  if (U && U.C === C && U.bare === bare && U.helm === helm && U.face === face && U.Ds.length === Ds.length && U.Ds.every((D, i) => D === Ds[i])) return;
  J.underOf = { C, bare, helm, face, Ds };
  const over = new Map();
  for (const m of J.userData.parts) {
    let under = false;
    const bone = m.parent === fig.headFrame ? 'headFrame' : m.parent?.name ?? '';
    // (FEAT-459: in his hair: under a helmet, a hood or a coif)
    if (m.userData.hairAcc) under = helm;
    else if (bone === 'headFrame') under = UNDER.ears.includes(m.userData.point) ? helm : face;
    else if (m.userData.digit || /^hand[LR]$/.test(bone)) under = !bare;
    else if (REST[bone]) {
      _jp.copy(REST[bone]).add(m.position);
      const s = bone.match(/(upperArm|foreArm)([LR])$/)?.[2];
      if (s) {
        const t = armPlace(_jp, s);
        under = !!C && t != null && t >= C.arms[0] - UNDER.arm && t <= C.arms[1] + UNDER.arm;
      } else under = !!C && _jp.y >= C.trunk[0] && _jp.y <= C.trunk[1] + UNDER.trunk;
      // (worn over his clothes: on them, not hidden by them; its piece's meshes laid on them together below)
      const Ly = m.userData.layer;
      if (Ly && jewelLayer(Ly.entry) === 'over') {
        let G = over.get(Ly.key);
        if (!G) over.set(Ly.key, (G = { Ly, meshes: [] }));
        G.meshes.push(m);
        under = false;
      }
    }
    m.userData.under = under;
    m.visible = J.shownOf ? J.shownOf(m) : J.visible && !under;
  }
  if (!over.size) return;
  const cloth = C ? clothUnder(fig) : [];
  for (const { Ly, meshes } of over.values()) {
    const R = overLift(meshes, Ly, cloth);
    for (const m of meshes) {
      m.userData.lift = R.s;
      if (!R.far) continue;
      m.userData.under = true;
      m.visible = false;
    }
  }
}

/** (his face's mesh: the soldier's own, his sunglasses' place (operator/rig.js assemble marks it)) */
const soldierFace = (fig) => !!fig.lod?.find?.(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry?.userData?.soldierFace;
function dropDefaultFace(fig) {
  const F = fig.faceWorn;
  if (!F) return;
  for (const m of F.parts) m.parent?.remove(m);
  WEARERS.get(F.object)?.delete(fig);
  fig.faceWorn = null;
  if (!fig.kitGear?.glassesWorn) fig.glasses = undefined;
}
/**
 * What a soldier's face wears when his kit chooses nothing for it (ai/agentKit.js DEFAULT_FACE: his sunglasses, once
 * sculpted into his head, an object now): made once (his own skinned meshes, the buffers shared by every soldier with
 * his head), shown when his kit's face is unset and nothing covers it (a helm over the face, a gas mask), at the close and
 * near rungs. Called by wearKitGear and each frame by kitLadder (cheap: it looks, it makes nothing twice).
 */
export function wearDefaultFace(fig, fresh = false) {
  const want = soldierFace(fig) && !!fig.skel;
  if (!want) return dropDefaultFace(fig);
  let F = fig.faceWorn;
  if (!F || (fresh && F.head !== headKey(fig))) {
    dropDefaultFace(fig);
    const body = fig.lod?.[0]?.[0];
    if (!body?.parent) return;
    const id = kitObject('face', DEFAULT_FACE).object;
    F = { object: id, head: headKey(fig), parts: [], small: [], silhouette: [], near: [], far: [], objects: [] };
    const holders = new Map();
    const put = (o, bone, _at, { small = false } = {}) => {
      const par = bone === 'headFrame' ? fig.headFrame : fig.bones[bone];
      if (!par) return o;
      const hk = (bone === 'headFrame' ? 'headFrame' : bone) + (small ? ':small' : '');
      let h = holders.get(hk);
      if (!h) {
        h = new THREE.Group();
        par.add(h);
        holders.set(hk, h);
        F.parts.push(h);
      }
      o.castShadow = false;
      h.add(o);
      return o;
    };
    wearObject(fig, F, put, { ...kitObject('face', DEFAULT_FACE), small: true, trace: true });
    for (const h of holders.values()) mergeByMaterial(h);
    skinMerge(fig, F, holders, `face|${F.head}|${F.revs ?? ''}|${PTS_REV}`);
    fig.faceWorn = F;
  }
  const K = fig.kitGear;
  const free = !K?.G?.face && !K?.hidesFace && !fig.gasMask?.visible;
  const on = free && (fig.rung ?? 0) <= 1;
  if (F.shown !== on) {
    F.shown = on;
    for (const m of F.parts) m.visible = on;
  }
  // (what is thrown at him meets his glasses: sim/traceMap.js's lenses)
  fig.glasses = free || !!K?.glassesWorn || undefined;
}

/** Remove what wearKitGear hung on him. */
export function removeKitGear(fig) {
  const K = fig.kitGear;
  if (!K) return;
  unwearGarments(fig, K);
  for (const m of K.parts) m.parent?.remove(m);
  for (const m of K.cloth) {
    m.parent?.remove(m);
  }
  if (fig.offSword) (fig.offSword.parent?.remove(fig.offSword), (fig.offSword = null));
  if (K.helmetForced && fig.parts?.helmet) fig.parts.helmet.visible = K.helmetWas;
  if (K.maskForced) fig.setMask?.(false);
  if (K.glassesWorn) fig.glasses = undefined;
  for (const id of K.objects ?? []) WEARERS.get(id)?.delete(fig);
  fig.kitGear = null;
  fig.kitGearKey = null;
  kitCover(fig);
}

/**
 * His kit's gear on him (kit: ai/loadout.js, its gear ai/agentKit.js): the pieces on his bones, his second weapon in his
 * other hand, his shield before his left side, his tools on his belt or in his hand, his headgear and mask, the cloth
 * over his armour. Built once per design (fig.kitGearKey); none: what was hung taken off. Returns fig.kitGear.
 */
export function wearKitGear(fig, kit) {
  const G = normalizeGear(kit?.gear);
  // (a knife of his own: a kit from the blank person that has one, WP-REBASE)
  const ownKnife = kit?.base === 'person' && !!kit?.knife && !!OWN_KNIFE;
  const key = JSON.stringify([G, kit?.primary ?? null, kit?.helmet ?? null, ownKnife]);
  fig.kitGearKit = kit;
  // (a blowpipe carried on his back from the start, FEAT-240: operator/blowpipeRig.js draws it from its file, his clips take it)
  if (G?.pipe) fig.carriesPipe = true;
  if (fig.kitGearKey === key) return fig.kitGear;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  removeKitGear(fig);
  fig.kitGearKey = key;
  if (!G || !fig.bones) return (kitCover(fig), wearDefaultFace(fig, true), null);
  const K = (fig.kitGear = { G, parts: [], small: [], near: [], far: [], cloth: [], silhouette: [], objects: [], hidesHair: false, hidesFace: false, coverHead: false, coverShield: false, sword: null, sheath: null, shield: null, crutch: null, held: {} });
  const put = (obj, bone, at = null, { rot = null, scale = null, small = false, silhouette = false, tag = null } = {}) => {
    const par = bone === 'headFrame' ? fig.headFrame : fig.bones[bone];
    if (!par) return obj;
    if (at) {
      if (bone === 'headFrame') obj.position.set(at[0], at[1], at[2]);
      else obj.position.copy(V(...at).sub(REST[bone]));
    }
    if (rot) obj.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) obj.scale.set(scale[0], scale[1], scale[2]);
    // (a kit file's group filled when its file comes: its meshes then cast shadows as these, fromFile)
    if (small) obj.userData.kitShadow = false;
    obj.traverse?.((o) => {
      if (o.isMesh) o.castShadow = !small;
    });
    // (a plain piece into its bone's holder, small or not: merged by material at the end, a draw a stuff a bone)
    if (obj.isMesh && !obj.isSkinnedMesh) {
      const hk = (bone === 'headFrame' ? 'headFrame' : bone) + (small ? ':small' : '') + (tag ? ':' + tag : '');
      let h = holders.get(hk);
      if (!h) {
        h = new THREE.Group();
        h.name = 'kit:' + hk;
        par.add(h);
        holders.set(hk, h);
        K.parts.push(h);
        if (small) K.small.push(h);
      }
      h.add(obj);
      if (silhouette) K.silhouette.push(h);
      return obj;
    }
    par.add(obj);
    K.parts.push(obj);
    if (small) K.small.push(obj);
    if (silhouette) K.silhouette.push(obj);
    return obj;
  };
  const holders = new Map();
  const metalCol = ARMOUR_METALS[G.metal ?? 'steel']?.colour ?? '#a9adb2';
  const metal = mat(G.metal === 'bronze' ? 'bronze' : G.metal === 'gilt' ? 'gold' : G.metal === 'iron' || G.metal === 'blackened' ? 'iron' : 'steel', { color: metalCol, rough: G.metal === 'blackened' ? 0.5 : 0.3 });
  const layers = new Set(G.armour ?? []);
  // (how far the cloth over him stands off: the layers' thickness under it)
  let thick = 0;

  /* --- armour, under to over: 📦 library objects fitted on his bones (FEAT-198), in his kit's metal --- */
  // (the mail's coif: under a nasal helm or a great helm, or bare-headed; not under a hat, a cap or a hood)
  const coif = !G.head || G.head === 'nasal' || G.head === 'greatHelm' || G.head === 'none';
  for (const layer of ARMOUR_ORDER) {
    if (!layers.has(layer) || !kitObject('armour', layer)) continue;
    const dress = armourDress(layer, G, metal, metalCol);
    wearObject(fig, K, put, { ...kitObject('armour', layer), dress, skip: (p) => layer === 'mail' && !coif && /^Coif\b/.test(p.label) });
    if (layer === 'mail' && coif) K.hidesHair = true;
    // (how far the cloth over him stands off: the layers' thickness under it)
    thick = Math.max(thick, ARMOUR_THICK[layer] ?? 0);
    if (layer === 'breastplate') K.coverChest = true;
  }

  /* --- over the armour: a 📦 library garment (its pattern's drape, baked: kit/garments/*), fitted over what he wears (WP-D) --- */
  if (G.over && KIT_GARMENTS.over[G.over]) {
    // (stood off his armour: its layers' thickness; over a breastplate the one draped over it, the plate's stand-off
    // its own (its tag's off), the plate's shape kept; his kit's colour on its cloth)
    const plate = !!K.coverChest;
    const object = plate ? KIT_GARMENTS.overPlate[G.over] : KIT_GARMENTS.over[G.over];
    const under = plate ? Math.max(0, thick - ARMOUR_THICK.breastplate) : thick;
    wearGarment(fig, K, put, { object, under, extra: plate ? { key: 'breastplate', fn: BREAST_SDF } : null, look: kitClothPattern(G.over, G.overColour), clothLike: true, noCover: true }, { wears, points: kitAttachPoints(), pointMatrix });
  }

  /* --- the head and the face --- */
  if (G.head && G.head !== 'none') {
    const H = HEADGEAR[G.head];
    K.coverHead = true;
    if (H.hides) K.hidesHair = true;
    if (kitObject('head', G.head)) {
      // (a 📦 library object: the hat, the cap, the nasal helm, the great helm (in his metal, its eye slits dark); FEAT-198)
      wearObject(fig, K, put, { ...kitObject('head', G.head), silhouette: true, ...(G.head === 'greatHelm' ? { dress: (p, part) => (part.kind === 'steel' ? metal : null) } : {}) });
      if (G.head === 'greatHelm') K.hidesFace = true;
    } else if (G.head === 'military') {
      // (his own helmet: the 📦 library's kit/headgear/military-helmet, his sculpt's levels, operator/wornGear.js)
      if (fig.parts?.helmet) {
        K.helmetForced = true;
        K.helmetWas = fig.parts.helmet.visible;
        fig.parts.helmet.visible = true;
        K.coverHead = false;
      }
    } else if (KIT_GARMENTS.head[G.head]) {
      // (the hood: a 📦 library garment, its pattern's drape on his head, fitted as cloth: WP-D)
      wearGarment(fig, K, put, { object: KIT_GARMENTS.head[G.head], under: 0, look: kitClothPattern(G.head, G.overColour), noCover: true }, { wears, points: kitAttachPoints(), pointMatrix });
    }
  }
  if (G.face === 'gasMask') {
    K.maskForced = true;
    fig.setMask?.(true);
  } else if (G.face === 'balaclava') {
    // (the head covered but for a band over the eyes: the 📦 object kit/headgear/balaclava fitted on his head's frame)
    wearObject(fig, K, put, { ...kitObject('face', 'balaclava'), silhouette: true });
    K.hidesHair = true;
    K.hidesFace = true;
  } else if (FACEGEAR[G.face]?.glasses) {
    // glasses (clear, sun, reading: 📦 library objects at his eyes, the lenses where the soldier's sunglasses were);
    // what is thrown at him beads and runs on them (traceFig.js traceGlass: each figure's own materials, his map's)
    wearObject(fig, K, put, { ...kitObject('face', G.face), trace: true });
    K.glassesWorn = true;
    fig.glasses = true;
  } else if (G.face === 'carnival' || G.face === 'ritual') {
    // (the 📦 objects kit/headgear/carnival-mask (a band round the eyes, its gilt feathers small) and ritual-mask (a carved
    // face, its horns), fitted on his head's frame; the mask's face painted here on the file's uv: the carnival's in his
    // kit's colour)
    const carnival = G.face === 'carnival';
    const tx = maskTexture(G.face, carnival ? (G.overColour ?? '#7a1630') : '#c8a030');
    const mm = tx ? matUnique(carnival ? 'paint' : 'wood', { map: tx, alphaTest: 0.5, side: THREE.DoubleSide, rough: carnival ? 0.35 : 0.7 }) : null;
    wearObject(fig, K, put, { ...kitObject('face', G.face), silhouette: !carnival, dress: (p) => (p.label === 'Mask' ? mm : null) });
    if (!carnival) K.hidesFace = true;
  }

  /* --- the shield: before his left side (the left hand on its grip: kitPose) --- */
  if (G.shield) {
    const sh = shieldModel(G);
    if (sh) {
      K.shield = put(sh, 'chest', SHIELD_HOLD.at, { rot: SHIELD_HOLD.rot, silhouette: true });
      K.coverShield = true;
    }
  }

  /* --- a second weapon, a scabbard --- */
  const prim = kit?.primary ?? 'none';
  const hand = G.hand === 'left' ? 'L' : 'R';
  if (G.offhand) {
    const w = weaponModel(G.offhand, G);
    if (w && G.shield && hand === 'R') {
      // (his left hand holds the shield: the second weapon on his belt at the right hip, the blade down, not in the
      // shield's fist through its boards: FEAT-271)
      put(w, 'hips', OFF_BELT.at, { rot: OFF_BELT.rot });
      K.offBelt = w;
    } else if (w) {
      fig.offSword = w;
      const T = gripFrame(fig, hand === 'R' ? 'L' : 'R');
      w.position.copy(T.p);
      w.quaternion.copy(T.q);
      fig.bones['hand' + (hand === 'R' ? 'L' : 'R')]?.add(w);
      K.held.offhand = w;
      K.silhouette.push(w);
    }
  }
  const sc = scabbardModel(prim);
  if (sc && G.sheath !== undefined) {
    const F = sheathFrame(G.sheath ?? 'hip');
    sc.position.copy(F.p);
    sc.quaternion.copy(F.q).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI));
    fig.bones[F.bone]?.add(sc);
    K.parts.push(sc);
    K.sheath = { frame: sheathFrame(G.sheath ?? 'hip'), where: G.sheath ?? 'hip' };
  } else if (sc) {
    // (a blade with no place chosen: its scabbard at his left hip all the same)
    const F = sheathFrame('hip');
    sc.position.copy(F.p);
    sc.quaternion.copy(F.q).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI));
    fig.bones[F.bone]?.add(sc);
    K.parts.push(sc);
    K.sheath = { frame: F, where: 'hip' };
  }
  K.drawn = G.drawn !== false;
  /* --- a knife of his own (WP-REBASE, FEAT-274: a kit from the blank person that has one, the knight's, the king's, the
     samurai's; the soldier's fighting knife and its sheath on his thigh are the soldier's): the library's dagger in its
     scabbard at his belt (kit.json ownKnife: where, and black lacquer beside a katana); the blade hidden while it is in
     his hand (operator/rig.js holdKnife) --- */
  if (ownKnife) {
    const F = frameOfSheath(OWN_KNIFE);
    const down = F.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI));
    const sc2 = scabbardModel(OWN_KNIFE.blade, (OWN_KNIFE.lacquerWith ?? []).includes(prim));
    const bl = weaponModel(OWN_KNIFE.blade);
    for (const m of [sc2, bl]) {
      if (!m) continue;
      m.position.copy(F.p);
      m.quaternion.copy(down);
      fig.bones[F.bone]?.add(m);
      K.parts.push(m);
    }
    K.ownKnife = { scabbard: sc2, blade: bl };
  }

  /* --- tools: on the belt, or in the hand that is free --- */
  let slot = 0;
  const leftFree = !G.shield && !G.offhand && prim !== 'bow' && prim !== 'crossbow' && HAND_WEAPONS[prim]?.hands !== 2;
  let handUsed = !leftFree;
  for (const t of G.tools ?? []) {
    const m = toolModel(t.id);
    if (!m) continue;
    if (t.at === 'hand' && !handUsed) {
      handUsed = true;
      const S = gripSpec(t.id);
      if (S) {
        // (held by its grip, its rig file's (tools.rig.json: the pickaxe near the haft's end, the head up; the torch under
        // its head, the flame up), each frame where he stands, marches or works: operator/heldItems.js gripShafts, FEAT-313)
        const F = shaftGrip(fig, 'L', S.across);
        m.quaternion.copy(F.q);
        m.position.copy(F.p).addScaledVector(V(0, 1, 0).applyQuaternion(F.q), -S.main);
      } else {
        const T = gripFrame(fig, 'L');
        m.position.copy(T.p);
        m.quaternion.copy(T.q);
        // (held by its handle: the tool hangs down its length from the fist, a lantern's light up)
        if (t.id !== 'lantern') m.rotateZ(Math.PI);
      }
      fig.bones.handL?.add(m);
      K.parts.push(m);
      K.silhouette.push(m);
      K.held.tool = m;
      continue;
    }
    if (TOOLS[t.id].long || t.id === 'rope') {
      put(m, 'chest', t.id === 'rope' ? [0.02, 1.3, -0.17] : BACK_SLOT.at, { rot: t.id === 'rope' ? [0.1, 0, 0.6] : BACK_SLOT.rot, silhouette: t.id !== 'rope' });
      continue;
    }
    // (on the belt: the next slot, not the sheath's side)
    if (K.sheath?.where === 'hip' && slot === 4) slot++;
    const at = BELT[slot % BELT.length];
    slot++;
    put(m, 'hips', at, { small: t.id === 'flask' || t.id === 'pouch' || t.id === 'radio' });
  }

  /* --- a wand or a staff --- */
  if (G.wand) {
    const w = wandModel(G.wand);
    const freeR = prim === 'none';
    if ((G.wandAt ?? 'hand') === 'hand' && (freeR || !handUsed)) {
      const s = freeR ? 'R' : 'L';
      const T = gripFrame(fig, s);
      w.position.copy(T.p);
      w.quaternion.copy(T.q);
      if (G.wand === 'staff') w.position.y -= 0.0;
      fig.bones['hand' + s]?.add(w);
      K.parts.push(w);
      K.silhouette.push(w);
      K.held.wand = w;
      w.userData.wand = G.wand;
      if (s === 'L') handUsed = true;
    } else if (G.wandAt === 'back' || G.wand === 'staff') put(w, 'chest', [0.08, 0.9, -0.2], { rot: [0, 0, -0.35], silhouette: true });
    else put(w, 'hips', [0.19, 0.98, 0.02], { rot: [Math.PI, 0, 0.15] });
  }

  /* --- accessories (small kit) --- */
  for (const a of G.acc ?? []) {
    // (the belt, the harness, the chalk bag, the watch, rings, a necklace, earrings: 📦 library objects, FEAT-198)
    if (kitObject('acc', a)) wearObject(fig, K, put, kitObject('acc', a));
    else if (a === 'pouch') {
      for (const x of [-0.1, 0.1]) {
        const p = toolModel('pouch');
        put(p, 'hips', [x, 0.97, 0.15], { small: true });
      }
    }
  }

  /* --- footwear over his boots: the 📦 objects kit/garments/riding-boots, climbing-shoes, sandals (fitted on his legs) --- */
  if (kitObject('feet', G.feet)) wearObject(fig, K, put, { ...kitObject('feet', G.feet), silhouette: false });

  /* --- limbs: the crutch --- */
  const X = limbEffects(G);
  if (X.crutch) {
    const side = G.limbs?.legL ? 'R' : 'L';
    let freeSide = G.limbs?.['arm' + side] === 'paralysed' ? (side === 'L' ? 'R' : 'L') : side;
    // (not in the hand his weapon is in when the other can take it: the crutch in one hand, the weapon in the other;
    // WP-ARMS2, FEAT-271: the veteran's crutch and pistol were both in his right)
    if (freeSide === 'R' && prim !== 'none' && G.limbs?.armL !== 'paralysed') freeSide = 'L';
    // (its 📦 object, kit/tools/crutch, held at its handle; set upright under his hand by kitPose)
    const cr = kitFileModel(GEAR_OBJECTS.crutch, null, { merge: true });
    // (its handle where the wrist's pivot was before WP-HANDS3 moved it back for a man's palm (sculpt.js WRc, WLc): in his palm
    // as the attach points and carry sockets were kept, not 3 cm towards his wrist)
    const W0 = freeSide === 'R' ? [SC.P.WRc, SC.P.WR] : [SC.P.WLc, SC.P.WL];
    cr.position.set(W0[0][0] - W0[1][0], W0[0][1] - W0[1][1], W0[0][2] - W0[1][2]);
    fig.bones['hand' + freeSide]?.add(cr);
    K.parts.push(cr);
    K.crutch = { obj: cr, side: freeSide };
  }
  K.limbs = G.limbs ?? null;
  K.hand = hand;
  /* --- any 📦 library object worn at an attach point (dropped on him in the Rig: FEAT-198) --- */
  for (const w of G.worn ?? []) wearObject(fig, K, put, { ...w, auto: true });
  /* --- a garment of another figure (FEAT-204: the pirate's hat, jacket, boots): at its point, or fitted to him as cloth --- */
  for (const g of G.garments ?? []) wearGarment(fig, K, put, g, { wears, points: kitAttachPoints(), pointMatrix });

  // (its pieces merged by material: a holder's per bone, a weapon's, a shield's, a tool's own: fewer draws)
  for (const p of K.parts) if (!p.isSkinnedMesh) mergeByMaterial(p);
  // (and the bones' pieces into one skinned mesh a stuff: the plate on fourteen bones one draw, not fourteen; the same
  // buffers for every figure dressed the same: his kit, his head's frame, the worn objects' versions)
  skinMerge(fig, K, holders, `kit|${key}|${headKey(fig)}|${K.revs ?? ''}|${PTS_REV}`);
  kitCover(fig);
  wearDefaultFace(fig, true);
  // (what it took to put on: the Agent tab's readout, the cost scripts)
  fig.kitMs = typeof performance !== 'undefined' ? +(performance.now() - t0).toFixed(1) : 0;
  return K;
}
/**
 * A group's meshes merged by material into one mesh each, under the group (their transforms baked; skinned meshes, lines
 * and anything marked userData.keep left as they are): a weapon of a dozen pieces in two or three stuffs, two or three
 * draws. Returns the group.
 */
export function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const by = new Map();
  root.traverse((m) => {
    if (m === root || !m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.userData.keep) return;
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(m);
  });
  const _M = new THREE.Matrix4();
  for (const [material, list] of by) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.clearGroups();
      g.applyMatrix4(_M.multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mm = new THREE.Mesh(merged, material);
    mm.castShadow = list.some((m) => m.castShadow);
    mm.receiveShadow = list.some((m) => m.receiveShadow);
    mm.name = 'merged';
    for (const m of list) m.parent?.remove(m);
    root.add(mm);
  }
  return root;
}
/**
 * The pieces in the bones' holders (each a mesh a stuff, after mergeByMaterial) made one skinned mesh a stuff for the whole
 * figure (and one for the small kit): each vertex on the bone its piece hung from, wholly (the figure's bind pose has his
 * bones unturned, so a piece's bind place is its bone's rest place and its own transform; the head frame's its own). Bound
 * to his skeleton as his body is. The holders taken off; K.parts and K.small hold the skinned meshes instead.
 */
function skinMerge(fig, K, holders, shareKey = null) {
  const body = fig.lod?.[0]?.[0];
  if (!fig.skel || !body?.parent || !holders.size) return;
  const groups = new Map();
  const _M = new THREE.Matrix4(), _T = new THREE.Matrix4();
  // (the buffers of a figure dressed the same before: his materials, the same geometry; FEAT-198's shared buffers)
  const shared = shareKey ? SHARED.get(shareKey) : null;
  for (const [hk, h] of holders) {
    const [bone, ...flags] = hk.split(':');
    const small = flags.includes('small'), tag = flags.includes('near') ? 'near' : flags.includes('far') ? 'far' : '';
    const B = bone === 'headFrame' ? fig.bones.head : fig.bones[bone];
    const bi = fig.skel.bones.indexOf(B);
    if (bi < 0) continue;
    const R = REST[bone === 'headFrame' ? 'head' : bone];
    _T.makeTranslation(R.x, R.y, R.z);
    if (bone === 'headFrame') _T.multiply(fig.headFrame.matrix);
    for (const m of h.children) {
      if (!m.isMesh) continue;
      const key = m.material.uuid + (small ? ':small' : '') + (tag ? ':' + tag : '');
      if (shared) {
        if (!groups.has(key)) groups.set(key, { material: m.material, small, tag, geos: [], shadow: false });
        groups.get(key).shadow ||= m.castShadow;
        continue;
      }
      m.updateMatrix();
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      g.clearGroups();
      g.applyMatrix4(_M.multiplyMatrices(_T, m.matrix));
      const n = g.attributes.position.count;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) (si[v * 4] = bi), (sw[v * 4] = 1);
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      if (!groups.has(key)) groups.set(key, { material: m.material, small, tag, geos: [], shadow: false });
      const G = groups.get(key);
      G.geos.push(g);
      G.shadow ||= m.castShadow;
    }
  }
  const made = [];
  const geos = [];
  let gi = 0;
  for (const G of groups.values()) {
    let geo;
    if (shared) geo = shared[gi++] ?? null;
    else {
      geo = G.geos.length > 1 ? mergeGeometries(G.geos) : G.geos[0];
      if (G.geos.length > 1) for (const g of G.geos) g.dispose();
      geos.push(geo);
    }
    if (!geo) continue;
    const sm = new THREE.SkinnedMesh(geo, G.material);
    sm.name = 'kit';
    sm.frustumCulled = false;
    sm.castShadow = G.shadow && !G.small;
    sm.receiveShadow = true;
    body.parent.add(sm);
    sm.bind(fig.skel, new THREE.Matrix4());
    made.push(sm);
    if (G.small) K.small.push(sm);
    if (G.tag === 'near') K.near?.push(sm);
    if (G.tag === 'far') K.far?.push(sm);
  }
  if (shareKey && !shared) {
    if (SHARED.size >= 64) SHARED.delete(SHARED.keys().next().value);
    SHARED.set(shareKey, geos);
  }
  K.shared = !!shared;
  const hs = new Set(holders.values());
  for (const h of hs) h.parent?.remove(h);
  K.parts = K.parts.filter((p) => !hs.has(p)).concat(made);
  K.small = K.small.filter((p) => !hs.has(p));
  K.silhouette = K.silhouette.filter((p) => !hs.has(p)).concat(made.filter((m) => !K.small.includes(m)));
  K.skinned = made.length;
}
/** (a knight's breastplate as a distance, for the surcoat to hang over: operator/rig.js's BREASTPLATE) */
export const BREAST_SDF = (p) => {
  const qx = Math.abs(p[0]) - 0.2 + 0.03, qy = Math.abs(p[1] - 1.3) - 0.2 + 0.03, qz = Math.abs(p[2] - 0.005) - 0.16 + 0.03;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.03;
};
/**
 * The pattern a kit cloth over his armour is cut by (sim/clothPattern.js): a cloak (its mantle a short one, cut at
 * 0.85 × 0.42), a tabard (its surcoat wider below the chest, longer, thicker), the hood; col: the kit's colour (else
 * its own). What its 📦 library garment was draped from (scripts/bakeWornGear.mjs, WP-D) and its cloth's look when he
 * wears it (operator/garmentWear.js: item.look).
 */
export function kitClothPattern(kind, col = null) {
  if (kind === 'hood') return templateGarment('hood', { col: col ?? '#3a2e4a' });
  col ??= '#5a3a24';
  let gm;
  if (kind === 'cloak' || kind === 'mantle') {
    gm = templateGarment('cloak', { col, mat: 'wool' });
    if (kind === 'mantle') for (const p of gm.panels) p.pts = p.pts.map(([u, v, b]) => [u * 0.85, v * 0.42, b]);
  } else {
    gm = templateGarment('tabard', { col, mat: 'wool', ...(kind === 'surcoat' ? { thick: 1.4 } : {}) });
    if (kind === 'surcoat') for (const p of gm.panels) p.pts = p.pts.map(([u, v, b]) => [u * (v > 0.3 ? 1.12 : 1), v * 1.08, b]);
  }
  return gm;
}

/** The grip's frame in a hand (the knife's, operator/rig.js knifeHand; the left hand's its mirror: the bow's way). */
export function gripFrame(fig, side = 'R') {
  const T = fig.A?.knifeHand;
  if (!T) return { p: V(0, 0, 0), q: new THREE.Quaternion() };
  if (side === 'R') return { p: T.p.clone(), q: T.q.clone() };
  const M = new THREE.Matrix4().makeRotationFromQuaternion(T.q);
  const x = V(), y = V(), z = V();
  M.extractBasis(x, y, z);
  const mx = (v) => V(-v.x, v.y, v.z);
  const E = mx(x), B = mx(y);
  return { p: mx(T.p), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, B, E.clone().cross(B))) };
}

/**
 * What his outfit had where his kit has its own (setOutfit calls it after it shows the outfit): the outfit's pieces on
 * his head under a chosen headgear, the formation's shield and the magician's staff when he carries others, hidden.
 */
export function kitCover(fig, fresh = false) {
  const K = fig.kitGear;
  const list = fig.outfitParts?.[fig.outfitKey] ?? [];
  const B = fig.bones ?? {};
  const A = new Set(K?.G?.armour ?? []);
  const props = fig.drillProps?.[fig.outfit] ?? {};
  for (const m of list) {
    // (shown again as the outfit had it; just shown by setOutfit (fresh): its own visibility stands)
    if (m.userData.kitHidden) {
      if (!fresh) m.visible = true;
      m.userData.kitHidden = false;
    }
    if (!K) continue;
    const par = m.parent;
    const onHead = par === fig.headFrame;
    const isShield = props.shield === m;
    const isStaff = fig.outfit === 'magician' && par === B.handR;
    // (his outfit's own armour where the kit has its: a knight's breastplate, pauldrons, greaves, gauntlets; a tabard
    // under a chosen surcoat or tabard)
    const plate =
      !m.userData.clothLike && !isShield && props.pike !== m &&
      (((A.has('breastplate') || A.has('lamellar')) && par === B.chest) || (A.has('plateArms') && (par === B.upperArmL || par === B.upperArmR || par === B.handL || par === B.handR)) || (A.has('plateLegs') && (par === B.shinL || par === B.shinR)));
    const tabard = m.userData.clothLike && (K.G.over === 'surcoat' || K.G.over === 'tabard') && (m.isSkinnedMesh || par === B.chest);
    if ((onHead && (K.coverHead || K.hidesFace)) || (isShield && K.coverShield) || (isStaff && K.G.wand) || plate || tabard) {
      if (m.visible) (m.visible = false), (m.userData.kitHidden = true);
    }
  }
}

/** The small kit at the close and near rungs only (render/people.js RUNG); the rest at every rung he is drawn. */
export function kitLadder(fig) {
  wearDefaultFace(fig);
  const K = fig.kitGear;
  if (!K) return;
  // (a garment of another figure fitted on a shape he no longer has: dressed again on his own, FEAT-204)
  if (garmentFrame(fig) === 'refit') {
    fig.kitGearKey = null;
    wearKitGear(fig, fig.kitGearKit);
    return kitLadder(fig);
  }
  const show = (fig.rung ?? 0) <= 1;
  if (K.smallShown === show) return;
  K.smallShown = show;
  for (const m of K.small) m.visible = show;
  // (a worn object's full mesh near, its far level of detail at the figure rung: objects/lod.js)
  for (const m of K.near ?? []) m.visible = show;
  for (const m of K.far ?? []) m.visible = !show;
  // (and his kit's shadow near only: far off a shield's or a helm's shadow is a few pixels, its draw a whole one; the
  // armoury's 20 kitted on medium drew 269 more calls with it)
  const set = (o) =>
    o?.traverse?.((m) => {
      if (!m.isMesh) return;
      m.userData.castWas ??= m.castShadow;
      m.castShadow = show && m.userData.castWas;
    });
  for (const p of [...K.parts, ...K.cloth, fig.sword, fig.offSword]) set(p);
}

/* ---------------------------------------------------------------- each frame, after the clip */

const _a = V(), _b = V(), _c = V(), _t = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
/** A bone turned (world) so its child's way from it goes to `to`, eased by k; the old local rotation kept to restore. */
function aimBone(fig, bone, child, to, k = 1) {
  bone.getWorldPosition(_a);
  child.getWorldPosition(_b);
  const from = _b.sub(_a).normalize();
  _q.setFromUnitVectors(from, _t.copy(to).normalize());
  if (k < 1) _q.slerp(_q2.identity(), 1 - k);
  (fig.kitBent ??= []).push([bone, bone.quaternion.clone()]);
  const wq = bone.getWorldQuaternion(new THREE.Quaternion());
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(_q.multiply(wq)));
  bone.updateMatrixWorld(true);
}
const SWORD_CLIPS = /^(sword|cut|thrust|parry|stab|knife|block)/;
/** Clips that have his arms and body their own way (dying, crawling, swimming, climbing, riding, a pose laid over): no kit's pose over them. */
const kitBusy = (fig) => fig.shown === 'die' || /^(crawl|prone|swim|climb|rope|rappel|fastRope|bike|car|horse|sit)/.test(fig.shown ?? '') || !!fig.ikPose;
/**
 * His kit over his clip (OperatorFigure.update, after the IK pose; kitBent restored before the next clip): the blade
 * in its scabbard when he is not fighting (sheathed by choice), his left hand on his shield's grip, a dead arm hanging,
 * a weak one sagging, a paralysed leg stiff at the knee, the crutch upright under his hand.
 */
export function kitPose(fig) {
  const K = fig.kitGear;
  fig.kitClear = false;
  if (!fig.bones) return;
  // (no kit of his own: a weapon of the Agent tab's in his hand all the same, held by its grips and kept clear)
  if (!K) return void (fig.kitClear = !!fig.sword && fig.detail !== false && !kitBusy(fig));
  const B = fig.bones;
  const sw = fig.sword;
  // the blade drawn or sheathed (sheathed by choice: in its scabbard unless he fights)
  if (sw && K.sheath && sw.userData.kind && !/axe|mace|hammer|halberd|spear|pike|goedendag|bow/i.test(sw.userData.kind)) {
    const drawn = K.drawn || SWORD_CLIPS.test(fig.shown ?? '');
    const want = drawn ? 'hand' : 'sheath';
    if (sw.userData.at !== want) {
      sw.userData.at = want;
      if (drawn) {
        const T = gripFrame(fig, K.hand);
        sw.position.copy(T.p);
        sw.quaternion.copy(T.q);
        B['hand' + K.hand]?.add(sw);
      } else {
        const F = K.sheath.frame;
        sw.position.copy(F.p);
        // (the blade down into the scabbard: its frame turned over)
        sw.quaternion.copy(F.q).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI));
        sw.position.add(V(0, 0.04, 0).applyQuaternion(F.q));
        B[F.bone]?.add(sw);
      }
    }
  }
  const L = K.limbs ?? {};
  // (posed near the camera only: far off, his low meshes, the blade's place is all)
  if (fig.detail === false) return;
  if (kitBusy(fig)) return;
  fig.group.updateMatrixWorld(true);
  // his left hand on the shield's grip (not while it is dead)
  if (K.shield && L.armL !== 'paralysed') {
    K.shield.getWorldPosition(_c);
    const back = V(0, 0, -0.05).applyQuaternion(K.shield.getWorldQuaternion(_q2));
    _c.add(back);
    reachTo(fig, 'L', _c, 0.85);
  }
  // a dead arm hangs; a weak one sags
  for (const s of ['L', 'R']) {
    const st = L['arm' + s];
    if (!st) continue;
    const k = st === 'paralysed' ? 1 : 0.4;
    const down = V(s === 'L' ? 0.12 : -0.12, -1, 0.04).applyQuaternion(fig.group.getWorldQuaternion(_q2));
    aimBone(fig, B['upperArm' + s], B['foreArm' + s], down, k);
    aimBone(fig, B['foreArm' + s], B['hand' + s], V(0, -1, 0.15).applyQuaternion(fig.group.getWorldQuaternion(_q2)), k);
  }
  // a paralysed leg stiff at the knee (the shin along the thigh); a weak one half so
  for (const s of ['L', 'R']) {
    const st = L['leg' + s];
    if (!st) continue;
    B['thigh' + s].getWorldPosition(_a);
    B['shin' + s].getWorldPosition(_b);
    const along = _b.clone().sub(_a).normalize();
    aimBone(fig, B['shin' + s], B['foot' + s], along, st === 'paralysed' ? 0.85 : 0.35);
  }
  // the crutch: his hand at his side, the crutch upright under it
  if (K.crutch) {
    const s = K.crutch.side;
    B.hips.getWorldPosition(_c);
    const gq = fig.group.getWorldQuaternion(_q2);
    _c.add(V(s === 'L' ? 0.3 : -0.3, -0.12, 0.12).applyQuaternion(gq));
    reachTo(fig, s, _c, 1);
    const o = K.crutch.obj;
    o.parent.updateMatrixWorld(true);
    const pq = o.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    o.quaternion.copy(pq.multiply(gq));
  }
  // (what he holds is then kept clear of his shield and his own body once the kit on his chest has followed his back:
  // operator/rig.js update, heldItems.js clearHeld; FEAT-271)
  fig.kitClear = true;
}
/** His hand towards a world point (the arm's two bones, the elbow out and down), eased by k. */
export function reachTo(fig, s, T, k = 1) {
  const B = fig.bones;
  const up = B['upperArm' + s], fore = B['foreArm' + s], hand = B['hand' + s];
  up.getWorldPosition(_a);
  fore.getWorldPosition(_b);
  hand.getWorldPosition(_c);
  const a = _a.distanceTo(_b), b = _b.distanceTo(_c);
  const d = Math.min(a + b - 1e-3, _a.distanceTo(T));
  const dir = T.clone().sub(_a).normalize();
  // (the elbow: out to his side and down)
  const pole = V(s === 'L' ? 1 : -1, -1, -0.3).applyQuaternion(fig.group.getWorldQuaternion(_q2)).normalize();
  const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const side = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  const E = _a.clone().add(dir.clone().multiplyScalar(Math.cos(Math.acos(cosA)) * a)).add(side.multiplyScalar(Math.sin(Math.acos(cosA)) * a));
  aimBone(fig, up, fore, E.clone().sub(_a), k);
  fore.getWorldPosition(_b);
  aimBone(fig, fore, hand, T.clone().sub(_b), k);
}
/** Back as the clip had them (before the next clip: OperatorFigure.update). */
export function kitUnpose(fig) {
  const L = fig.kitBent;
  if (!L) return;
  for (let i = L.length - 1; i >= 0; i--) {
    L[i][0].quaternion.copy(L[i][1]);
    // (a bone moved as well as turned: the weapon bone's firearm kept on the hand, operator/heldItems.js)
    if (L[i][2]) L[i][0].position.copy(L[i][2]);
  }
  fig.kitBent = null;
}
/** His hair hidden under a helmet, a hood or a balaclava (after the groom's own level of detail: hairGroom.js). */
export function kitHair(fig) {
  const K = fig.kitGear;
  if (!K?.hidesHair || !fig.hair) return;
  for (const m of fig.hair.shells ?? []) m.visible = false;
  if (fig.hair.cards) fig.hair.cards.visible = false;
}
/**
 * His scalp's hair under a head cloth of his clothes by patterns (FEAT-361, WP-PIRATEKIT: the bandana; garments.json
 * headCloth.hidesHair): its cards, the clump of cards from the guides and the close rung's strands not drawn (they stood
 * through the cloth), nor his scalp's shells (WP-PIRATEKIT2: the lead's shot from behind, round 443: where the close rung's
 * strands were not on, they stood through the snug cloth and he showed his hair; his face's shells on the ICT head are his
 * scalp's, its beard and brows grown by the head itself, hairGroom.js ictShellDrop); his brows, his beard (its own shells)
 * and his body's shells kept, a long groom's chains hanging below it as they are.
 */
export function clothHair(fig) {
  const H = fig.hair;
  if (!H) return;
  for (const m of [H.cards, H.clump, H.scalpStrands]) if (m) m.visible = false;
  // (the face's shells: the first; with body hair (the sculpt mode's) the body's come after them)
  for (const m of H.shells ?? []) if (m && m !== H.beardIct && (!H.body || m === H.shells[0])) m.visible = false;
}
