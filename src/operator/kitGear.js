import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mat, matUnique } from '../render/materials.js';
import { traceGlass } from './traceFig.js';
import { templateGarment } from '../sim/clothPattern.js';
import { REST, greatHelmGeometry } from './rig.js';
import {
  normalizeGear, normalizeMarks, SHIELD_KINDS, SHIELD_MATS, ARMOUR_METALS, TOOLS, HEADGEAR, FACEGEAR, HAND_WEAPONS, SPOT_GEO, limbEffects, kitObject, DEFAULT_FACE,
} from '../ai/agentKit.js';
import { attachPoints } from '../rig/attachPoints.js';
import { wornParts, wornFarLevel, onWornReady } from './wornObjects.js';
import { wearGarment, garmentFrame, unwearGarments } from './garmentWear.js';
import { rigFile } from '../rig/rigFiles.js';

/**
 * What an agent carries and wears, drawn on the operator figure (PLAN3 EV; the choices: ai/agentKit.js, the Rig's Agent
 * tab: rig/agentPanel.js). Procedural: every piece is made here from primitives, lathes and extruded outlines, with the
 * material library's stuffs (render/materials.js mat: steel, iron, bronze, wood, leather, fabric, paint, rubber, glass)
 * and a few textures painted once on a canvas (a shield's design or the chosen picture on it, mail's rings, a quilted
 * gambeson, a mask's paint, the tattoos). The cloth over the armour (a cloak, a mantle, a surcoat, a tabard, a hood) is
 * cut by a pattern (sim/clothPattern.js) and draped on him (operator/clothFigure.js drapedPiece, as a knight's tabard).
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
/** Lamellar: small plates in rows, laced (the plates' edges dark, the lacing in a colour). */
const lamellarTexture = (lace) =>
  paintedTexture(`lamellar:${lace}`, 128, 128, (g, w, h) => {
    g.fillStyle = '#c8c8c8';
    g.fillRect(0, 0, w, h);
    const pw = w / 8, ph = h / 3;
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 8; c++) {
        const x = c * pw + (r % 2 ? pw / 2 : 0), y = r * ph;
        const grd = g.createLinearGradient(x, 0, x + pw, 0);
        grd.addColorStop(0, '#8a8a8a');
        grd.addColorStop(0.5, '#e8e8e8');
        grd.addColorStop(1, '#7a7a7a');
        g.fillStyle = grd;
        g.fillRect(x + 1, y + 1, pw - 2, ph - 4);
      }
    g.fillStyle = lace;
    for (let r = 0; r < 3; r++) g.fillRect(0, r * ph + ph - 4, w, 3);
  }, { repeat: [8, 3] });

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
 * A hand weapon (ai/agentKit.js HAND_WEAPONS) in the grip's frame: the fist round the origin, the blade or the haft's
 * head up +y, an edge towards +x (as operator/rig.js holds the knife). null: one the figure draws itself (a longsword,
 * a katana, the gladius, the machete, a spear, the bow: OperatorFigure.setSword; the firearms: setPrimary).
 */
export function weaponModel(kind, G = null) {
  const g = new THREE.Group();
  g.userData.kind = kind;
  const steel = mat('steel', { color: '#c9ccd0', rough: 0.22 });
  const dark = mat('steel', { color: '#8d9196', rough: 0.45 });
  const iron = mat('iron');
  const grip = mat('leather', { color: '#3a2a1c', rough: 0.75 });
  const ash = mat('wood', { color: '#8a6a44', rough: 0.8 });
  const brass = mat('brass', { color: '#9a7a3a', rough: 0.4 });
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  // a straight double-edged blade: its outline (width w at the guard, tapering to the point), extruded thin, the fuller dark
  const blade = (len, w, y0 = 0.06, taper = 0.55, thick = 0.005) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(-(w / 2) * taper, len * 0.86);
    s.lineTo(0, len);
    s.lineTo((w / 2) * taper, len * 0.86);
    s.lineTo(w / 2, 0);
    s.lineTo(-w / 2, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: thick * 0.4, bevelEnabled: true, bevelThickness: thick * 0.3, bevelSize: Math.min(w * 0.18, 0.006), bevelSegments: 1, curveSegments: 4 });
    geo.translate(0, y0, -thick * 0.2);
    add(geo, steel);
    add(new THREE.BoxGeometry(w * 0.22, len * 0.62, thick * 1.05), dark, 0, y0 + len * 0.36);
  };
  // a curved single-edged blade (a sabre, a wakizashi): its back and edge as arcs
  const curved = (len, w, curve, y0 = 0.06) => {
    const s = new THREE.Shape();
    const n = 10;
    const pt = (t, side) => {
      const y = t * len, bend = curve * t * t;
      const ww = w * (1 - 0.65 * t * t);
      return [bend + (side > 0 ? ww / 2 : -ww / 2), y];
    };
    s.moveTo(...pt(0, -1));
    for (let k = 1; k <= n; k++) s.lineTo(...pt(k / n, -1));
    s.lineTo(curve * 1.02, len * 1.01);
    for (let k = n; k >= 0; k--) s.lineTo(...pt(k / n, 1));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.003, bevelSegments: 1, curveSegments: 2 });
    geo.translate(0, y0, -0.001);
    add(geo, steel);
  };
  const hilt = (len = 0.12, r = 0.014, m = grip) => {
    add(new THREE.CylinderGeometry(r, r * 1.08, len, 10), m, 0, -0.01);
    for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(r * 1.02, 0.0016, 4, 10), m, 0, -0.01 - len / 2 + ((i + 0.5) * len) / 4, 0, Math.PI / 2);
  };
  const haft = (len, from = -0.5, r = 0.016) => add(new THREE.CylinderGeometry(r, r * 1.1, len, 8), ash, 0, from + len / 2);
  if (kind === 'shuriken') {
    // a four-point throwing star: a flat steel plate with a hole in the middle, held flat between two fingers
    const s = new THREE.Shape();
    const R = 0.09, r = 0.038, pts = [];
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 4;
      const rr = k % 2 ? r : R;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.016, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.0025, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1, curveSegments: 8 });
    geo.translate(0, 0.055, -0.00125);
    add(geo, steel);
  } else if (kind === 'dagger') {
    hilt(0.1, 0.013);
    add(new THREE.BoxGeometry(0.08, 0.012, 0.018), brass, 0, 0.045);
    add(new THREE.SphereGeometry(0.017, 10, 8), brass, 0, -0.07);
    blade(0.24, 0.034, 0.05, 0.4);
  } else if (kind === 'shortsword') {
    hilt(0.11);
    add(new THREE.BoxGeometry(0.17, 0.014, 0.02), steel, 0, 0.055);
    add(new THREE.SphereGeometry(0.022, 10, 8), steel, 0, -0.08);
    blade(0.6, 0.05, 0.062);
  } else if (kind === 'twoHander') {
    hilt(0.34, 0.016);
    add(new THREE.SphereGeometry(0.03, 12, 8), steel, 0, -0.2);
    // (the crossguard wide and its quillons turned, the parrying lugs on the ricasso)
    add(new THREE.BoxGeometry(0.36, 0.02, 0.024), steel, 0, 0.17);
    for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.012, 0.04, 6), steel, s * 0.19, 0.18, 0, 0, 0, s * 1.2);
    add(new THREE.BoxGeometry(0.03, 0.18, 0.012), grip, 0, 0.27);
    for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.01, 0.05, 4), steel, s * 0.04, 0.36, 0, 0, 0, s * -1.5);
    blade(1.05, 0.055, 0.18);
  } else if (kind === 'sabre') {
    hilt(0.12);
    // (the knuckle bow from the guard to the pommel)
    const bow = new THREE.TorusGeometry(0.07, 0.004, 5, 16, Math.PI);
    add(bow, brass, 0.03, -0.0, 0, 0, Math.PI / 2, Math.PI / 2);
    add(new THREE.BoxGeometry(0.1, 0.012, 0.02), brass, 0, 0.055);
    curved(0.8, 0.035, 0.07, 0.06);
  } else if (kind === 'rapier') {
    hilt(0.12, 0.012, mat('leather', { color: '#1a1414' }));
    // (the swept hilt: quillons, a ring and the bars round the fist)
    add(new THREE.BoxGeometry(0.24, 0.008, 0.008), steel, 0, 0.06);
    add(new THREE.TorusGeometry(0.032, 0.003, 5, 16), steel, 0, 0.075, 0.0, Math.PI / 2);
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.06, 0.003, 5, 14, Math.PI), steel, 0, 0.0, s * 0.015, 0, Math.PI / 2, Math.PI / 2);
    add(new THREE.SphereGeometry(0.02, 10, 8), steel, 0, -0.075);
    blade(0.98, 0.018, 0.07, 0.6, 0.006);
  } else if (kind === 'wakizashi') {
    add(new THREE.CylinderGeometry(0.013, 0.014, 0.15, 10), mat('leather', { color: '#1a1418' }), 0, -0.03);
    add(new THREE.CylinderGeometry(0.033, 0.033, 0.006, 16), brass, 0, 0.05);
    curved(0.48, 0.028, -0.035, 0.055);
  } else if (kind === 'handAxe' || kind === 'battleAxe' || kind === 'warAxe') {
    // the haft, the head: an iron wedge, its edge a crescent (a battle axe's bearded: the edge long below)
    const L = kind === 'handAxe' ? 0.45 : kind === 'battleAxe' ? 0.8 : 1.5;
    haft(L, kind === 'warAxe' ? -0.55 : -0.12);
    const top = (kind === 'warAxe' ? -0.55 : -0.12) + L - 0.05;
    const s = new THREE.Shape();
    const b = kind === 'handAxe' ? 0.06 : 0.11, h = kind === 'handAxe' ? 0.07 : 0.14;
    s.moveTo(0, 0.025);
    s.lineTo(b * 0.6, 0.02);
    s.quadraticCurveTo(b, h * 0.5, b + 0.015, h * 0.55);
    s.quadraticCurveTo(b + 0.03, 0, b + 0.015, -h * (kind === 'handAxe' ? 0.5 : 1));
    s.quadraticCurveTo(b * 0.7, -h * 0.4, 0, -0.025);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1, curveSegments: 6 });
    geo.translate(0.014, top, -0.003);
    add(geo, iron);
    add(new THREE.BoxGeometry(0.034, 0.07, 0.03), iron, 0, top);
    add(new THREE.BoxGeometry(0.012, 0.012, 0.012), steel, b + 0.026, top, 0);
  } else if (kind === 'halberd') {
    haft(2.0, -0.7, 0.017);
    const top = 1.28;
    add(new THREE.ConeGeometry(0.02, 0.34, 4), steel, 0, top + 0.17, 0, 0, Math.PI / 4);
    const s = new THREE.Shape();
    s.moveTo(0, 0.06);
    s.lineTo(0.16, 0.1);
    s.quadraticCurveTo(0.2, 0, 0.16, -0.1);
    s.lineTo(0, -0.06);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 1 });
    geo.translate(0.015, top - 0.06, -0.002);
    add(geo, steel);
    add(new THREE.ConeGeometry(0.014, 0.12, 4), steel, -0.08, top - 0.04, 0, 0, 0, Math.PI / 2 + 0.3); // the back spike (the hook)
    add(new THREE.CylinderGeometry(0.021, 0.021, 0.2, 8), iron, 0, top - 0.06); // the langets
  } else if (kind === 'goedendag') {
    // a heavy club of ash, thicker to its head, banded in iron, a spike out of its top
    add(new THREE.CylinderGeometry(0.035, 0.018, 1.45, 10), ash, 0, 0.2);
    for (const y of [0.78, 0.86]) add(new THREE.CylinderGeometry(0.038, 0.038, 0.025, 10), iron, 0, y);
    add(new THREE.ConeGeometry(0.013, 0.16, 4), steel, 0, 1.0, 0, 0, Math.PI / 4);
  } else if (kind === 'mace') {
    haft(0.55, -0.12, 0.014);
    const top = 0.38;
    add(new THREE.SphereGeometry(0.028, 10, 8), iron, 0, top);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.005, 0.1, 0.034), dark, Math.cos(a) * 0.026, top, Math.sin(a) * 0.026, 0, -a, 0);
    }
    add(new THREE.ConeGeometry(0.012, 0.04, 6), iron, 0, top + 0.07);
  } else if (kind === 'warHammer') {
    haft(0.6, -0.12, 0.014);
    const top = 0.44;
    add(new THREE.BoxGeometry(0.06, 0.04, 0.04), iron, 0.03, top);
    add(new THREE.CylinderGeometry(0.022, 0.024, 0.03, 8), dark, 0.075, top, 0, 0, 0, Math.PI / 2); // the hammer face
    add(new THREE.ConeGeometry(0.016, 0.12, 4), iron, -0.06, top + 0.01, 0, 0, 0, Math.PI / 2 + 0.25); // the beak
    add(new THREE.ConeGeometry(0.01, 0.07, 4), steel, 0, top + 0.05);
  } else if (kind === 'bannerSpear' || kind === 'spear') {
    add(new THREE.CylinderGeometry(0.014, 0.016, 2.3, 8), ash, 0, 0.4);
    add(new THREE.ConeGeometry(0.03, 0.26, 4), steel, 0, 1.68, 0, 0, Math.PI / 4);
    add(new THREE.CylinderGeometry(0.018, 0.016, 0.08, 8), steel, 0, 1.52);
    if (kind === 'bannerSpear') {
      // the banner: a swallow-tailed cloth below the head, its colour the gear's (its stiffness a little wave)
      const col = G?.banner ?? '#b3161b';
      const geo = new THREE.PlaneGeometry(0.55, 0.36, 8, 2);
      const P = geo.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) + 0.275, y = P.getY(i);
        P.setZ(i, 0.04 * Math.sin(x * 9) * (x / 0.55));
        if (x > 0.5) P.setX(i, P.getX(i) - (Math.abs(y) < 0.05 ? 0.12 : 0));
      }
      geo.computeVertexNormals();
      const flag = add(geo, mat('fabric', { color: col, side: THREE.DoubleSide }), 0.29, 1.3, 0);
      flag.userData.banner = true;
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.58, 4), ash, 0.29, 1.48, 0, 0, 0, Math.PI / 2);
    }
  } else if (kind === 'pike') {
    add(new THREE.CylinderGeometry(0.018, 0.022, 5.5, 7), ash, 0, 1.4);
    add(new THREE.ConeGeometry(0.03, 0.3, 4), steel, 0, 4.3, 0, 0, Math.PI / 4);
  } else if (kind === 'crossbow') {
    // the stock along the forearm, the prod across its front, the string drawn back to the nut, a bolt laid
    const wood = mat('woodDark');
    add(new THREE.BoxGeometry(0.04, 0.72, 0.05), wood, 0, 0.18);
    add(new THREE.BoxGeometry(0.03, 0.14, 0.07), wood, 0, -0.18, -0.02);
    const prod = new THREE.TorusGeometry(0.33, 0.01, 6, 20, Math.PI * 0.7);
    add(prod, mat('steel', { color: '#8d9196' }), 0, 0.42, 0.0, Math.PI / 2, 0, Math.PI * 0.15);
    const str = new THREE.BufferGeometry().setFromPoints([V(-0.29, 0.52, 0), V(0, 0.2, 0.03), V(0.29, 0.52, 0)]);
    g.add(new THREE.Line(str, new THREE.LineBasicMaterial({ color: 0xe8e2d0 })));
    add(new THREE.CylinderGeometry(0.004, 0.004, 0.34, 5), ash, 0, 0.37, 0.03);
    add(new THREE.ConeGeometry(0.008, 0.03, 4), steel, 0, 0.55, 0.03);
    add(new THREE.BoxGeometry(0.012, 0.08, 0.012), iron, 0, -0.05, 0.03); // the trigger lever
  } else return null;
  return mergeByMaterial(g);
}

/** A scabbard (a leather sheath with its chape and locket) for a blade of this length, the blade's way up +y (empty). */
function scabbardModel(kind) {
  const L = { dagger: 0.26, shortsword: 0.64, twoHander: 1.1, sabre: 0.84, rapier: 1.0, wakizashi: 0.52, longsword: 0.9, katana: 0.76, gladius: 0.52, machete: 0.47 }[kind];
  if (!L) return null;
  const g = new THREE.Group();
  const lea = mat('leather', { color: kind === 'katana' || kind === 'wakizashi' ? '#16101a' : '#3a2416', rough: 0.55 });
  const tip = mat('brass', { color: '#9a7a3a' });
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.014, L, 10), lea);
  s.scale.set(1, 1, 0.45);
  s.position.y = L / 2 + 0.05;
  s.castShadow = true;
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.05, 10), tip);
  c.scale.set(1, 1, 0.5);
  c.position.y = L + 0.04;
  const lk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10), tip);
  lk.scale.set(1, 1, 0.5);
  lk.position.y = 0.07;
  g.add(s, c, lk);
  g.userData.len = L;
  return g;
}
/** Where a blade hangs sheathed: its bone, the scabbard's mouth (figure space), its way down the blade (unit), its edge. */
const SHEATH_AT = {
  hip: { bone: 'hips', at: [0.19, 0.98, 0.06], down: [0.12, -0.97, -0.2], edge: [0, 0, 1] },
  back: { bone: 'chest', at: [-0.12, 1.5, -0.16], down: [0.52, -0.85, 0.05], edge: [0, 0, -1] },
  thigh: { bone: 'thighR', at: [-0.19, 0.95, 0.0], down: [0.0, -1, 0.06], edge: [0, 0, 1] },
};
const sheathFrame = (where, flip = false) => {
  const S = SHEATH_AT[where] ?? SHEATH_AT.hip;
  // (the blade's +y up out of the mouth: the frame's y the reverse of its way down; x along the edge)
  const y = V(...S.down).normalize().negate();
  const xRaw = V(...S.edge);
  const x = xRaw.sub(y.clone().multiplyScalar(xRaw.dot(y))).normalize();
  const z = x.clone().cross(y);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  // (the blade's own y points down into the scabbard: turned over)
  const down = flip ? q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI)) : q;
  return { bone: S.bone, p: V(...S.at).sub(REST[S.bone]), q: down };
};

/* ---------------------------------------------------------------- shields */

/** A shield's outline (in its plane, m: x across, y up, centred), as points. */
function outline(kind, w, h) {
  const pts = [];
  if (kind === 'kite') {
    for (let k = 0; k <= 12; k++) {
      const a = Math.PI - (k / 12) * Math.PI;
      pts.push([(w / 2) * Math.cos(a), h * 0.32 + (w / 2) * Math.sin(a) * 0.55]);
    }
    pts.push([w * 0.36, -h * 0.05], [w * 0.16, -h * 0.35], [0, -h * 0.5], [-w * 0.16, -h * 0.35], [-w * 0.36, -h * 0.05]);
  } else if (kind === 'heater') {
    pts.push([-w / 2, h / 2], [w / 2, h / 2]);
    for (let k = 1; k <= 12; k++) {
      const t = k / 12;
      pts.push([(w / 2) * Math.cos((t * Math.PI) / 2) ** 0.8, h / 2 - h * (1 - (1 - t) ** 1.6) - (t > 0.99 ? 0 : 0)]);
    }
    for (let k = 11; k >= 1; k--) {
      const t = k / 12;
      pts.push([-(w / 2) * Math.cos((t * Math.PI) / 2) ** 0.8, h / 2 - h * (1 - (1 - t) ** 1.6)]);
    }
  } else {
    // a rectangle with its corners rounded (tower, riot, scutum)
    const r = kind === 'riot' ? 0.05 : kind === 'scutum' ? 0.04 : 0.12;
    const arc = (cx, cy, a0) => {
      for (let k = 0; k <= 4; k++) {
        const a = a0 + (k / 4) * (Math.PI / 2);
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
    };
    arc(w / 2 - r, h / 2 - r, 0);
    arc(-w / 2 + r, h / 2 - r, Math.PI / 2);
    arc(-w / 2 + r, -h / 2 + r, Math.PI);
    arc(w / 2 - r, -h / 2 + r, Math.PI * 1.5);
  }
  return pts;
}
/**
 * A shield (ai/agentKit.js SHIELD_KINDS, SHIELD_MATS): its face towards +z, the grip behind its middle at the origin.
 * Round ones (a round shield, a buckler, an aspis) a dished disc with a boss; the others an outline extruded and bent
 * round his body (a kite's, a tower's, a scutum's curve); its face painted (shieldTexture), its rim iron or rawhide, the
 * riot shield clear polycarbonate with its viewing window. kg on userData.
 */
export function shieldModel(gear) {
  const G = normalizeGear(gear) ?? {};
  const kind = G.shield;
  const S = SHIELD_KINDS[kind];
  if (!S?.shape) return null;
  const M = SHIELD_MATS[G.shieldMat ?? S.mat ?? 'wood'];
  const g = new THREE.Group();
  g.userData.kind = kind;
  const tex = kind === 'riot' ? null : shieldTexture({ ...G, shieldMat: G.shieldMat ?? S.mat });
  const face =
    kind === 'riot'
      ? mat('glass', { color: '#c8d8e8', opacity: 0.45, rough: 0.12, side: THREE.DoubleSide })
      : tex
        ? matUnique(M.face === 'steel' ? 'paint' : M.face === 'metal' ? 'bronze' : 'paint', { map: tex, rough: M.face === 'metal' ? 0.4 : 0.6, wear: 0.25 })
        : mat('paint', { color: G.shieldPaint ?? M.colour, wear: 0.25 });
  const rimM = M.rim || M.face === 'steel' ? mat('iron') : M.face === 'metal' ? mat('bronze') : kind === 'riot' ? mat('rubber') : mat('leather', { color: '#4a3020' });
  const back = mat('wood', { color: '#6a4e32' });
  const put = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    o.receiveShadow = true;
    g.add(o);
    return o;
  };
  const th = M.face === 'steel' ? 0.008 : kind === 'riot' ? 0.008 : 0.018;
  if (S.shape === 'round') {
    const r = S.w / 2;
    // the face: a shallow dish (its middle forward), its uv from its middle
    const dish = new THREE.SphereGeometry(r * 3, 48, 4, 0, Math.PI * 2, 0, Math.asin(1 / 3));
    dish.rotateX(Math.PI / 2);
    const P = dish.attributes.position, UV = dish.attributes.uv;
    const z0 = r * 3 * Math.cos(Math.asin(1 / 3));
    for (let i = 0; i < P.count; i++) {
      P.setZ(i, P.getZ(i) - z0);
      UV.setXY(i, 0.5 + P.getX(i) / (2 * r), 0.5 + P.getY(i) / (2 * r));
    }
    dish.computeVertexNormals();
    put(dish, face, 0, 0, 0.01);
    const backGeo = new THREE.CircleGeometry(r * 0.99, 32);
    put(backGeo, back, 0, 0, -0.002, 0, Math.PI, 0);
    put(new THREE.TorusGeometry(r, kind === 'buckler' ? 0.008 : 0.011, 6, 48), rimM, 0, 0, 0.004);
    if (S.boss || kind === 'buckler' || M.rim) {
      const br = kind === 'buckler' ? r * 0.45 : r * 0.17;
      const boss = new THREE.SphereGeometry(br, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      boss.rotateX(Math.PI / 2);
      put(boss, mat('iron', { color: '#55585c' }), 0, 0, 0.012);
      put(new THREE.TorusGeometry(br, 0.006, 5, 20), mat('iron'), 0, 0, 0.012);
    }
  } else {
    const pts = outline(S.shape, S.w, S.h);
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    if (S.shape === 'riot') {
      // (its viewing window: the clear panel's top with a darker frame)
      put(new THREE.BoxGeometry(S.w * 0.7, 0.012, 0.012), mat('rubber'), 0, S.h * 0.22, 0.012);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1, curveSegments: 6 });
    // (bent round him: z back by the square of the way across; a scutum and a tower shield most)
    const bend = S.shape === 'scutum' ? 0.9 : S.shape === 'tower' ? 0.45 : S.shape === 'kite' ? 0.35 : S.shape === 'heater' ? 0.25 : 0.12;
    const P = geo.attributes.position, UV = geo.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i);
      P.setZ(i, P.getZ(i) - bend * x * x);
      UV.setXY(i, 0.5 + x / S.w, 0.5 + y / S.h);
    }
    geo.computeVertexNormals();
    put(geo, face, 0, 0, -th / 2);
    // the rim: a tube round its outline, on the bent face
    const rim = new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, th / 2 - bend * x * x)), true);
    put(new THREE.TubeGeometry(rim, pts.length * 3, kind === 'riot' ? 0.009 : 0.007, 5, true), rimM);
    if (S.boss) {
      const boss = new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      boss.rotateX(Math.PI / 2);
      put(boss, mat('iron'), 0, 0, th / 2);
    }
  }
  // the grip behind it (an iron bar, a leather strap for the forearm)
  put(new THREE.BoxGeometry(0.1, 0.022, 0.03), mat('iron'), 0, 0, -0.03);
  put(new THREE.BoxGeometry(0.03, 0.14, 0.008), mat('leather'), 0, 0.12, -0.02);
  g.userData.kg = S.kg;
  return g;
}
/** Where his shield is held (figure space): before his left side, its face a little out to the left; slung on his back. */
const SHIELD_HOLD = { at: [0.2, 1.08, 0.34], rot: [0, 0.32, 0], back: [0, 1.25, -0.2], backRot: [0, Math.PI, 0] };

/* ---------------------------------------------------------------- tools, wands, headgear, masks, accessories */

/** A tool (ai/agentKit.js TOOLS) as a group: its handle's top at the origin and its length down −y (hung or held). */
export function toolModel(id) {
  const g = new THREE.Group();
  g.userData.kind = id;
  const ash = mat('wood', { color: '#8a6a44', rough: 0.8 });
  const iron = mat('iron');
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  if (id === 'hammer') {
    add(new THREE.CylinderGeometry(0.012, 0.014, 0.32, 8), ash, 0, -0.16);
    add(new THREE.BoxGeometry(0.11, 0.035, 0.035), iron, 0.01, -0.01);
    add(new THREE.ConeGeometry(0.016, 0.05, 4), iron, -0.06, -0.01, 0, 0, 0, Math.PI / 2);
  } else if (id === 'pickaxe') {
    add(new THREE.CylinderGeometry(0.016, 0.018, 0.9, 8), ash, 0, -0.45);
    const pick = new THREE.TorusGeometry(0.2, 0.014, 5, 16, Math.PI * 0.55);
    add(pick, iron, 0, -0.17, 0, 0, 0, Math.PI * 0.22);
  } else if (id === 'shovel') {
    add(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 8), ash, 0, -0.45);
    add(new THREE.TorusGeometry(0.04, 0.008, 5, 12, Math.PI), ash, 0, 0.0, 0, 0, 0, 0);
    const blade = new THREE.BoxGeometry(0.2, 0.26, 0.006);
    const P = blade.attributes.position;
    for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) + 0.03 * (P.getX(i) / 0.1) ** 2);
    blade.computeVertexNormals();
    add(blade, mat('steel', { color: '#7d8186', rough: 0.55, dirt: 0.5 }), 0, -1.02);
  } else if (id === 'crowbar') {
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.6, 6), mat('paint', { color: '#7a1e18', wear: 0.5 }), 0, -0.3);
    add(new THREE.TorusGeometry(0.04, 0.011, 5, 10, Math.PI * 0.8), mat('steel', { color: '#7d8186' }), 0.04, 0.0, 0, 0, 0, 0);
  } else if (id === 'lantern') {
    const glass = mat('glass', { color: '#ffe8b0', opacity: 0.55, emissive: '#ffb040', emissiveIntensity: 1.2 });
    add(new THREE.TorusGeometry(0.035, 0.004, 4, 12, Math.PI), iron, 0, 0, 0, 0, 0, 0);
    add(new THREE.CylinderGeometry(0.05, 0.06, 0.04, 8), iron, 0, -0.06);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), glass, 0, -0.14);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 8), iron, 0, -0.21);
    add(new THREE.SphereGeometry(0.014, 8, 6), mat('ceramic', { color: '#ffd080', emissive: '#ffa020', emissiveIntensity: 3 }), 0, -0.15);
    g.userData.light = true;
  } else if (id === 'torch') {
    add(new THREE.CylinderGeometry(0.018, 0.014, 0.5, 8), ash, 0, -0.18);
    add(new THREE.CylinderGeometry(0.028, 0.022, 0.1, 8), mat('fabric', { color: '#3a2a1a' }), 0, 0.07);
    const flame = add(new THREE.ConeGeometry(0.045, 0.2, 8, 1, true), mat('ceramic', { color: '#ffb040', emissive: '#ff7010', emissiveIntensity: 4, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }), 0, 0.2);
    flame.castShadow = false;
    flame.userData.flame = true;
    g.userData.light = true;
  } else if (id === 'rope') {
    const coil = add(new THREE.TorusGeometry(0.15, 0.024, 8, 28), mat('rope', { color: '#a88a55' }), 0, -0.15, 0, 0, 0, 0);
    coil.scale.set(1, 1.1, 1);
  } else if (id === 'flask') {
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 12), mat('leather', { color: '#5a3a22' }), 0, -0.11);
    add(new THREE.CylinderGeometry(0.014, 0.018, 0.04, 8), mat('brass'), 0, -0.0);
    add(new THREE.TorusGeometry(0.046, 0.004, 4, 16), mat('leather', { color: '#2a1a10' }), 0, -0.07, 0, Math.PI / 2);
  } else if (id === 'pouch') {
    add(new THREE.BoxGeometry(0.11, 0.12, 0.05), mat('leather', { color: '#4a3020' }), 0, -0.07);
    add(new THREE.BoxGeometry(0.115, 0.04, 0.055), mat('leather', { color: '#3a2416' }), 0, -0.02);
  } else if (id === 'radio') {
    add(new THREE.BoxGeometry(0.06, 0.13, 0.035), mat('plastic', { color: '#202224' }), 0, -0.08);
    add(new THREE.CylinderGeometry(0.005, 0.006, 0.14, 6), mat('rubber'), 0.018, 0.04);
  } else return null;
  return g;
}
/** Where the belt's slots are (figure space, on the hips bone): right front, right back, back, left back, left front. */
const BELT = [[-0.17, 0.95, 0.07], [-0.15, 0.95, -0.1], [0.0, 0.95, -0.17], [0.15, 0.95, -0.1], [0.17, 0.95, 0.07]];
/** A long tool (a pickaxe, a shovel) slung across his back instead. */
const BACK_SLOT = { at: [0.05, 1.45, -0.19], rot: [0, 0, 0.5] };

function wandModel(kind) {
  const g = new THREE.Group();
  if (kind === 'staff') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 1.75, 8), mat('wood', { color: '#5a3d22' }));
    s.position.y = 0.3;
    // (its head: the wood split round a stone that glows)
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 1), mat('glass', { color: '#9cc8ff', opacity: 0.85, emissive: '#3a70ff', emissiveIntensity: 1.6 }));
    stone.position.y = 1.2;
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 4, 10, Math.PI), mat('wood', { color: '#4a3018' }));
      c.position.y = 1.2;
      c.rotation.set(0, (k * Math.PI) / 3, Math.PI / 2);
      g.add(c);
    }
    g.add(s, stone);
  } else {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.009, 0.34, 8), mat('woodDark'));
    w.position.y = 0.14;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), mat('ceramic', { color: '#e8f0ff', emissive: '#a0c0ff', emissiveIntensity: 1.5 }));
    tip.position.y = 0.31;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 8), mat('leather', { color: '#2a1a12' }));
    g.add(w, tip, grip);
  }
  for (const m of g.children) m.castShadow = true;
  return g;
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
 * A 📦 library object hung on him at its attach point (operator/wornObjects.js: its parts, the library's or its recipe's;
 * its far level of detail beside its full mesh when it has one and is not small kit). item: { object, at, offset, rot,
 * scale, small (the close rungs only; auto: by its size), silhouette, trace (glasses: each figure's own materials reading
 * his traces) }. → true when it is on him (false: not known yet; it comes when it is read).
 */
export function wearObject(fig, K, put, item) {
  const pts = kitAttachPoints();
  const P = pts[item.at] ?? pts.chest;
  K.objects.push(item.object);
  wears(fig, item.object);
  const W = wornParts(item.object);
  if (!W?.parts?.length) return false;
  K.revs = (K.revs ?? '') + `${item.object}@${W.rev ?? 'file'};`;
  let small = item.small;
  if (small === undefined || item.auto) {
    let r = 0;
    for (const p of W.parts) {
      if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
      r = Math.max(r, p.geometry.boundingSphere.center.length() + p.geometry.boundingSphere.radius);
    }
    small = r * (item.scale ?? 1) < 0.09;
  }
  const far = small ? 0 : wornFarLevel(item.object);
  const WF = far ? wornParts(item.object, { level: far }) : null;
  const M = pointMatrix(P, item);
  const own = (K.traceCache ??= new Map());
  for (const [set, tag] of WF?.parts?.length ? [[W, 'near'], [WF, 'far']] : [[W, null]])
    for (const part of set.parts) {
      let m = part.material;
      if (item.trace) {
        if (!own.has(m)) {
          const c = traceGlass(m.clone());
          own.set(m, c);
          (K.traceMats ??= []).push(c.userData.trace);
        }
        m = own.get(m);
      }
      const o = new THREE.Mesh(part.geometry, m);
      o.applyMatrix4(M);
      put(o, P.bone, null, { small, silhouette: item.silhouette ?? !small, tag });
    }
  return true;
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
  const key = JSON.stringify([G, kit?.primary ?? null, kit?.helmet ?? null]);
  fig.kitGearKit = kit;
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
  const mesh = (geo, m) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  };
  const C = (rt, rb, h, n = 20, open = true) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open);
  const between = (a, b, r0, r1, m, bone, open = true, sc = null) => {
    const A = V(...a), B = V(...b);
    const geo = C(r0, r1, A.distanceTo(B) * 1.02, 16, open);
    const o = mesh(geo, m);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), A.clone().sub(B).normalize());
    if (sc) o.scale.set(sc[0], sc[1], sc[2]);
    return put(o, bone, A.clone().lerp(B, 0.5).toArray());
  };
  const metalCol = ARMOUR_METALS[G.metal ?? 'steel']?.colour ?? '#a9adb2';
  const metal = mat(G.metal === 'bronze' ? 'bronze' : G.metal === 'gilt' ? 'gold' : G.metal === 'iron' || G.metal === 'blackened' ? 'iron' : 'steel', { color: metalCol, rough: G.metal === 'blackened' ? 0.5 : 0.3 });
  const R = REST;
  const arm = (s) => ({ sh: R['upperArm' + s].toArray(), el: R['foreArm' + s].toArray(), wr: R['hand' + s].toArray() });
  const leg = (s) => ({ hip: R['thigh' + s].toArray(), kn: R['shin' + s].toArray(), an: R['foot' + s].toArray() });
  const layers = new Set(G.armour ?? []);
  // (how far the cloth over him stands off: the layers' thickness under it)
  let thick = 0;

  /* --- armour, under to over --- */
  if (layers.has('gambeson')) {
    const q = quiltTexture();
    const cloth = mat('fabric', { color: '#b9a88a', rough: 0.95, ...(q ? { map: q, bumpMap: q, bumpScale: 3 } : {}) });
    put(mesh(C(0.168, 0.178, 0.5, 24), cloth), 'chest', [0, 1.24, 0.005], { scale: [1.05, 1, 0.82] });
    put(mesh(C(0.185, 0.2, 0.2, 24), cloth), 'hips', [0, 0.86, 0.0], { scale: [1.05, 1, 0.85] });
    for (const s of ['L', 'R']) between(arm(s).sh, arm(s).el, 0.058, 0.05, cloth, 'upperArm' + s);
    thick = Math.max(thick, 0.018);
  }
  if (layers.has('mail')) {
    const tx = mailTexture();
    const mm = matUnique('steel', { color: metalCol, rough: 0.45, ...(tx ? { map: tx, bumpMap: tx, bumpScale: 2.5 } : {}) });
    put(mesh(C(0.176, 0.186, 0.52, 28), mm), 'chest', [0, 1.24, 0.005], { scale: [1.06, 1, 0.84] });
    // (the hauberk's skirt to the knee, split front and back for riding: two halves)
    put(mesh(C(0.192, 0.235, 0.36, 28), mm), 'hips', [0, 0.8, 0.0], { scale: [1.05, 1, 0.88] });
    for (const s of ['L', 'R']) {
      between(arm(s).sh, arm(s).el, 0.062, 0.054, mm, 'upperArm' + s);
      between(arm(s).el, V(...arm(s).el).lerp(V(...arm(s).wr), 0.55).toArray(), 0.05, 0.045, mm, 'foreArm' + s);
    }
    // the coif under the helmet (or bare): a hood of mail round the face
    if (!G.head || G.head === 'nasal' || G.head === 'greatHelm' || G.head === 'none') {
      const coif = new THREE.SphereGeometry(0.128, 20, 14, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.72);
      put(mesh(coif, mm), 'headFrame', [0, 0.03, -0.005], { scale: [1, 1.08, 1.04] });
      put(mesh(C(0.11, 0.17, 0.1, 20), mm), 'headFrame', [0, -0.12, -0.01]);
      K.hidesHair = true;
    }
    thick = Math.max(thick, 0.024);
  }
  if (layers.has('lamellar')) {
    const tx = lamellarTexture('#7a1414');
    const lm = matUnique(G.metal === 'blackened' ? 'paint' : 'steel', { color: G.metal === 'blackened' ? '#2a2526' : metalCol, rough: 0.35, ...(tx ? { map: tx } : {}) });
    put(mesh(C(0.182, 0.19, 0.44, 28), lm), 'chest', [0, 1.26, 0.005], { scale: [1.07, 1, 0.85] });
    for (const [x, z, ry] of [[0, 0.16, 0], [0, -0.16, 0], [0.17, 0, Math.PI / 2], [-0.17, 0, Math.PI / 2]]) put(mesh(new THREE.BoxGeometry(0.2, 0.26, 0.012), lm), 'hips', [x, 0.84, z], { rot: [0, ry, 0] });
    for (const s of ['L', 'R']) put(mesh(new THREE.BoxGeometry(0.035, 0.18, 0.16), lm), 'upperArm' + s, [(s === 'L' ? 1 : -1) * 0.25, 1.32, 0.01]);
    thick = Math.max(thick, 0.03);
  }
  if (layers.has('breastplate')) {
    // a breastplate turned on its profile: full at the chest, nipped at the waist, a ridge down its middle; the backplate;
    // the fauld's lames over the belly
    const prof = [[0.15, -0.22], [0.172, -0.16], [0.19, -0.02], [0.192, 0.1], [0.17, 0.2], [0.11, 0.24]].map(([r, y]) => new THREE.Vector2(r, y));
    const plate = new THREE.LatheGeometry(prof, 32);
    put(mesh(plate, metal), 'chest', [0, 1.3, 0.008], { scale: [1.06, 1, 0.86] });
    put(mesh(new THREE.BoxGeometry(0.012, 0.38, 0.01), metal), 'chest', [0, 1.3, 0.172], { rot: [-0.08, 0, 0] });
    for (let k = 0; k < 3; k++) put(mesh(C(0.178 + k * 0.006, 0.186 + k * 0.006, 0.05, 28, true), metal), 'hips', [0, 1.04 - k * 0.045, 0.004], { scale: [1.05, 1, 0.86] });
    thick = Math.max(thick, 0.04);
    K.coverChest = true;
  }
  if (layers.has('plateArms')) {
    for (const s of ['L', 'R']) {
      const x = s === 'L' ? 1 : -1;
      put(mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), metal), 'upperArm' + s, [x * 0.21, 1.44, 0.01], { scale: [1.1, 0.9, 1.1], rot: [0, 0, -x * 0.4], silhouette: true });
      between(V(...arm(s).sh).lerp(V(...arm(s).el), 0.25).toArray(), arm(s).el, 0.056, 0.05, metal, 'upperArm' + s, false);
      put(mesh(new THREE.SphereGeometry(0.045, 12, 8), metal), 'foreArm' + s, arm(s).el);
      between(V(...arm(s).el).lerp(V(...arm(s).wr), 0.1).toArray(), V(...arm(s).el).lerp(V(...arm(s).wr), 0.85).toArray(), 0.048, 0.04, metal, 'foreArm' + s, false);
      put(mesh(new THREE.BoxGeometry(0.075, 0.05, 0.1), metal), 'hand' + s, arm(s).wr, { small: false });
    }
  }
  if (layers.has('plateLegs')) {
    for (const s of ['L', 'R']) {
      const L = leg(s);
      between(V(...L.hip).lerp(V(...L.kn), 0.12).toArray(), V(...L.hip).lerp(V(...L.kn), 0.92).toArray(), 0.082, 0.064, metal, 'thigh' + s, false, [1, 1, 0.9]);
      put(mesh(new THREE.SphereGeometry(0.05, 12, 8), metal), 'shin' + s, V(...L.kn).add(V(0, 0, 0.03)).toArray());
      between(V(...L.kn).lerp(V(...L.an), 0.08).toArray(), V(...L.kn).lerp(V(...L.an), 0.9).toArray(), 0.06, 0.05, metal, 'shin' + s, false);
      put(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.24), metal), 'foot' + s, V(...L.an).add(V(0, -0.04, 0.06)).toArray());
    }
  }

  /* --- over the armour: cloth by a pattern, draped (operator/clothFigure.js) --- */
  if (G.over) {
    const col = G.overColour ?? '#5a3a24';
    let gm = null;
    if (G.over === 'cloak' || G.over === 'mantle') {
      gm = templateGarment('cloak', { col, mat: 'wool' });
      if (G.over === 'mantle') for (const p of gm.panels) p.pts = p.pts.map(([u, v, b]) => [u * 0.85, v * 0.42, b]);
    } else {
      gm = templateGarment('tabard', { col, mat: 'wool', ...(G.over === 'surcoat' ? { thick: 1.4 } : {}) });
      if (G.over === 'surcoat') for (const p of gm.panels) p.pts = p.pts.map(([u, v, b]) => [u * (v > 0.3 ? 1.12 : 1), v * 1.08, b]);
    }
    try {
      const piece = fig.clothPiece?.(gm, { off: 0.016 + thick, tag: `kit:${G.over}:${thick}`, extra: K.coverChest ? BREAST_SDF : undefined });
      if (piece) {
        piece.userData.clothLike = true;
        piece.userData.loose = G.over === 'cloak' || G.over === 'mantle';
        K.cloth.push(piece);
        K.silhouette.push(piece);
      }
    } catch {
      /* (no anatomy loaded: the cloth comes when it is) */
    }
  }

  /* --- the head and the face --- */
  if (G.head && G.head !== 'none') {
    const H = HEADGEAR[G.head];
    K.coverHead = true;
    if (H.hides) K.hidesHair = true;
    if (kitObject('head', G.head)) {
      // (a 📦 library object: the hat, the cap, the nasal helm; FEAT-198)
      wearObject(fig, K, put, { ...kitObject('head', G.head), silhouette: true });
    } else if (G.head === 'military') {
      if (fig.parts?.helmet) {
        K.helmetForced = true;
        K.helmetWas = fig.parts.helmet.visible;
        fig.parts.helmet.visible = true;
        K.coverHead = false;
      }
    } else if (G.head === 'greatHelm') {
      put(mesh(greatHelmGeometry(), metal), 'headFrame', [0, 0, 0.005], { silhouette: true });
      const dark = mat('rubber', { color: '#0c0c0d' });
      for (const x of [-1, 1]) put(mesh(new THREE.BoxGeometry(0.072, 0.011, 0.03), dark), 'headFrame', [x * 0.05, 0.068, 0.13], { rot: [0, x * 0.37, 0] });
      put(mesh(new THREE.BoxGeometry(0.024, 0.25, 0.012), metal), 'headFrame', [0, 0.03, 0.137], { rot: [-0.03, 0, 0] });
      put(mesh(C(0.139, 0.139, 0.02, 28, true), metal), 'headFrame', [0, 0.094, 0.005]);
      K.hidesFace = true;
    } else if (G.head === 'hood') {
      try {
        const piece = fig.clothPiece?.(templateGarment('hood', { col: G.overColour ?? '#3a2e4a' }), { off: 0.012, tag: 'kit:hood' });
        if (piece) (K.cloth.push(piece), K.silhouette.push(piece));
      } catch {
        /* (no anatomy) */
      }
    }
  }
  if (G.face === 'gasMask') {
    K.maskForced = true;
    fig.setMask?.(true);
  } else if (G.face === 'balaclava') {
    const knit = mat('fabric', { color: '#141516', rough: 0.98 });
    // (the head covered but for a band over the eyes: the crown and back, the face below the eyes)
    put(mesh(new THREE.SphereGeometry(0.124, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), knit), 'headFrame', [0, 0.03, -0.004], { scale: [1, 1.12, 1.06], silhouette: true });
    put(mesh(new THREE.SphereGeometry(0.124, 22, 12, Math.PI * 0.85, Math.PI * 1.3, Math.PI * 0.38, Math.PI * 0.2), knit), 'headFrame', [0, 0.03, -0.004], { scale: [1, 1.12, 1.06] });
    put(mesh(new THREE.SphereGeometry(0.124, 22, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.36), knit), 'headFrame', [0, 0.03, -0.002], { scale: [1, 1.16, 1.1] });
    put(mesh(C(0.1, 0.12, 0.12, 20, true), knit), 'headFrame', [0, -0.13, -0.01]);
    K.hidesHair = true;
    K.hidesFace = true;
  } else if (FACEGEAR[G.face]?.glasses) {
    // glasses (clear, sun, reading: 📦 library objects at his eyes, the lenses where the soldier's sunglasses were);
    // what is thrown at him beads and runs on them (traceFig.js traceGlass: each figure's own materials, his map's)
    wearObject(fig, K, put, { ...kitObject('face', G.face), trace: true });
    K.glassesWorn = true;
    fig.glasses = true;
  } else if (G.face === 'carnival' || G.face === 'ritual') {
    const carnival = G.face === 'carnival';
    const tx = maskTexture(G.face, carnival ? (G.overColour ?? '#7a1630') : '#c8a030');
    const mm = tx ? matUnique(carnival ? 'paint' : 'wood', { map: tx, alphaTest: 0.5, side: THREE.DoubleSide, rough: carnival ? 0.35 : 0.7 }) : mat('paint', { color: '#7a1630' });
    // (a band round the eyes, its uv the cylinder's own; a carved face: the sphere's front, its uv remapped across it)
    const geo = carnival ? new THREE.CylinderGeometry(0.138, 0.138, 0.075, 24, 1, true, -1.05, 2.1) : new THREE.SphereGeometry(0.15, 24, 16, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.22, Math.PI * 0.58);
    if (!carnival) {
      const P = geo.attributes.position, UV = geo.attributes.uv;
      for (let i = 0; i < P.count; i++) UV.setXY(i, 0.5 + P.getX(i) / 0.24, 0.5 + P.getY(i) / 0.2);
    }
    put(mesh(geo, mm), 'headFrame', carnival ? [0, 0.07, 0.0] : [0, 0.03, 0.02], { scale: carnival ? [1, 1, 1.03] : [1, 1.2, 0.95], silhouette: !carnival });
    if (carnival) {
      // gilt feathers fanned up from its side
      for (let k = 0; k < 5; k++) put(mesh(new THREE.ConeGeometry(0.012, 0.16, 5), mat('gold')), 'headFrame', [0.1, 0.17 + k * 0.005, 0.07 - k * 0.012], { rot: [-0.3 + k * 0.12, 0, -0.35], small: true });
    } else {
      for (const s of [-1, 1]) put(mesh(new THREE.ConeGeometry(0.02, 0.14, 6), mat('bone', { color: '#e8e0cc' })), 'headFrame', [s * 0.09, 0.2, 0.06], { rot: [0.2, 0, -s * 0.5], silhouette: true });
      K.hidesFace = true;
    }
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
    if (w) {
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

  /* --- tools: on the belt, or in the hand that is free --- */
  let slot = 0;
  const leftFree = !G.shield && !G.offhand && prim !== 'bow' && prim !== 'crossbow' && HAND_WEAPONS[prim]?.hands !== 2;
  let handUsed = !leftFree;
  for (const t of G.tools ?? []) {
    const m = toolModel(t.id);
    if (!m) continue;
    if (t.at === 'hand' && !handUsed) {
      handUsed = true;
      const T = gripFrame(fig, 'L');
      m.position.copy(T.p);
      m.quaternion.copy(T.q);
      // (held by its handle: the tool hangs down its length from the fist, a torch's flame up)
      if (t.id !== 'torch' && t.id !== 'lantern') m.rotateZ(Math.PI);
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
      if (s === 'L') handUsed = true;
    } else if (G.wandAt === 'back' || G.wand === 'staff') put(w, 'chest', [0.08, 0.9, -0.2], { rot: [0, 0, -0.35], silhouette: true });
    else put(w, 'hips', [0.19, 0.98, 0.02], { rot: [Math.PI, 0, 0.15] });
  }

  /* --- accessories (small kit) --- */
  for (const a of G.acc ?? []) {
    if (kitObject('acc', a)) wearObject(fig, K, put, kitObject('acc', a));
    else if (a === 'belt') {
      put(mesh(C(0.178, 0.18, 0.045, 28, true), mat('leather', { color: '#2e2016' })), 'hips', [0, 0.985, 0.002], { scale: [1.04, 1, 0.86] });
      put(mesh(new THREE.BoxGeometry(0.05, 0.045, 0.012), mat('brass')), 'hips', [0, 0.985, 0.158], { small: true });
    } else if (a === 'pouch') {
      for (const x of [-0.1, 0.1]) {
        const p = toolModel('pouch');
        put(p, 'hips', [x, 0.97, 0.15], { small: true });
      }
    } else if (a === 'chalkBag') {
      put(mesh(C(0.045, 0.04, 0.11, 14, false), mat('fabric', { color: '#2a5a9a' })), 'hips', [0, 0.9, -0.2], { small: true });
    } else if (a === 'harness') {
      const web = mat('fabric', { color: '#d8a020', rough: 0.7 });
      put(mesh(new THREE.TorusGeometry(0.17, 0.012, 5, 28), web), 'hips', [0, 0.96, 0.002], { rot: [Math.PI / 2, 0, 0], scale: [1.04, 0.86, 1] });
      for (const s of ['L', 'R']) put(mesh(new THREE.TorusGeometry(0.085, 0.01, 5, 20), web), 'thigh' + s, [(s === 'L' ? 1 : -1) * 0.1, 0.83, 0.01], { rot: [Math.PI / 2, 0, 0] });
      put(mesh(new THREE.TorusGeometry(0.02, 0.006, 5, 12), mat('aluminium')), 'hips', [0, 0.9, 0.17], { small: true });
    }
  }

  /* --- footwear over his boots --- */
  if (G.feet === 'riding' || G.feet === 'climbing' || G.feet === 'sandals') {
    const lea = mat('leather', { color: G.feet === 'climbing' ? '#2a5aa8' : '#2a1a10', rough: 0.5 });
    for (const s of ['L', 'R']) {
      const L = leg(s);
      if (G.feet === 'riding') between(V(...L.kn).lerp(V(...L.an), 0.05).toArray(), V(...L.an).add(V(0, 0.04, 0)).toArray(), 0.058, 0.05, lea, 'shin' + s, true);
      else if (G.feet === 'climbing') put(mesh(new THREE.BoxGeometry(0.095, 0.07, 0.25), lea), 'foot' + s, V(...L.an).add(V(0, -0.055, 0.055)).toArray(), { scale: [1, 1, 1] });
      else for (const dz of [0, 0.07]) put(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.014), lea), 'foot' + s, V(...L.an).add(V(0, -0.05, 0.04 + dz)).toArray(), { small: true });
    }
  }

  /* --- limbs: the crutch --- */
  const X = limbEffects(G);
  if (X.crutch) {
    const side = G.limbs?.legL ? 'R' : 'L';
    const freeSide = G.limbs?.['arm' + side] === 'paralysed' ? (side === 'L' ? 'R' : 'L') : side;
    const cr = new THREE.Group();
    const al = mat('aluminium', { color: '#b8bcc2' });
    const tube = mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 8), al);
    tube.position.y = -0.5;
    const cuff = mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 12, Math.PI * 1.3), mat('plastic', { color: '#333' }));
    cuff.position.y = 0.2;
    const arm2 = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6), al);
    arm2.position.y = 0.1;
    const tip = mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.04, 8), mat('rubber'));
    tip.position.y = -1.0;
    cr.add(tube, cuff, arm2, tip);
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
/** (a knight's breastplate as a distance, for the surcoat to drape over: operator/rig.js's BREASTPLATE) */
const BREAST_SDF = (p) => {
  const qx = Math.abs(p[0]) - 0.2 + 0.03, qy = Math.abs(p[1] - 1.3) - 0.2 + 0.03, qz = Math.abs(p[2] - 0.005) - 0.16 + 0.03;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.03;
};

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
  garmentFrame(fig);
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
/**
 * His kit over his clip (OperatorFigure.update, after the IK pose; kitBent restored before the next clip): the blade
 * in its scabbard when he is not fighting (sheathed by choice), his left hand on his shield's grip, a dead arm hanging,
 * a weak one sagging, a paralysed leg stiff at the knee, the crutch upright under his hand.
 */
export function kitPose(fig) {
  const K = fig.kitGear;
  if (!K || !fig.bones) return;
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
  const busy = fig.shown === 'die' || /^(crawl|prone|swim|climb|rope|rappel|fastRope|bike|car|horse|sit)/.test(fig.shown ?? '') || !!fig.ikPose;
  if (busy) return;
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
}
/** His hand towards a world point (the arm's two bones, the elbow out and down), eased by k. */
function reachTo(fig, s, T, k = 1) {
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
  for (let i = L.length - 1; i >= 0; i--) L[i][0].quaternion.copy(L[i][1]);
  fig.kitBent = null;
}
/** His hair hidden under a helmet, a hood or a balaclava (after the groom's own level of detail: hairGroom.js). */
export function kitHair(fig) {
  const K = fig.kitGear;
  if (!K?.hidesHair || !fig.hair) return;
  for (const m of fig.hair.shells ?? []) m.visible = false;
  if (fig.hair.cards) fig.hair.cards.visible = false;
}
