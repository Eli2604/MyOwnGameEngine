import * as THREE from 'three';
import { loft, merge, part, wheel, box } from './carBodies.js';
import { DASH } from '../models/car.js';
import { carShapeOf, lerpKeys } from '../sim/carShape.js';
import { wearRain } from './glassRain.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';

/**
 * A plain car of the world (sim/cars.js world.cars: the car model, its voxels doing the physics)
 * drawn as a shaped body (sim/carShape.js: its family and lines from its size) instead of the
 * model's boxes: the body lofted from rounded sections along its length (the bonnet, the belt, the
 * boot; its wheel arches cut over its axles), the glasshouse (a raked windscreen, side windows
 * leaning in, the rear window) and its roof, the lamps, the grille, plates, mirrors, the seats'
 * backs and the dash seen through the glass, the four wheels on their own (each in a steer group
 * and a spin group, as rig/vehicleMeshes.js buildCarMesh has them: render/cars.js turns them).
 *
 * The paint is clear-coated (a MeshPhysicalMaterial on the better tiers), vertex coloured: white
 * where it is paint (the material's colour: the car's), dark where it is trim; its colours are
 * kept (userData.base) so the voxels' char can burn them per vertex (render/cars.js). Its rime
 * (uniforms.uRime: the frost on its paint after a clear night, sim/carWinter.js bodyFrost) is drawn
 * in its shader on what faces the sky.
 *
 *   const m = buildShapedCar(c, { detail })  // detail: render/quality.js carBody (0..2)
 *   m: { group, body, wheels: [{ steer, spin, front, side, r, x }], glass: [mesh], paint, paintMat, shape, shaped: true, dispose }
 */

const TRIM = [0.06, 0.06, 0.065], LAMP = [1.0, 0.97, 0.88], TAIL = [0.62, 0.04, 0.03], PLATE = [0.9, 0.9, 0.86], AMBER = [0.95, 0.5, 0.08];
const SEAT = [0.09, 0.09, 0.1];

/** The paint's rime and the clear coat (a patch of its shader: uRime, uUpView). */
function paintMaterial(color, detail) {
  const M = detail >= 1 ? matUnique('carPaint', { vertexColors: true, color, rough: 0.32, metal: 0.4, side: THREE.DoubleSide }) : matUnique('paint', { vertexColors: true, color, rough: 0.36, metal: 0.4, side: THREE.DoubleSide });
  const U = { uRime: { value: 0 }, uUpView: { value: new THREE.Vector3(0, 1, 0) } };
  M.userData.rime = U;
  patchShader(M, 'carShape:35', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRimeP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRimeP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uRime;
uniform vec3 uUpView;
varying vec3 vRimeP;
float rimeH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <lights_physical_fragment>', `
  if (uRime > 0.001) {
    // the rime: a white fur of hoar crystals on what faces the sky (thinner down the sides), grainy
    float up = dot(normal, uUpView);
    float g = rimeH(floor(vRimeP * 140.0)) * 0.5 + rimeH(floor(vRimeP * 37.0)) * 0.5;
    float k = uRime * smoothstep(-0.35, 0.55, up) * (0.55 + 0.45 * g);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.93), clamp(k, 0.0, 0.92));
    roughnessFactor = mix(roughnessFactor, 0.85, clamp(k * 1.3, 0.0, 1.0));
  }
#include <lights_physical_fragment>`);
  });
  M.customProgramCacheKey = () => `carPaintRime${detail >= 1 ? 1 : 0}`;
  return M;
}

/** A bar from p0 to p1 (car frame), w wide along wv (squared to its run), t thick: a pillar. */
function bar(p0, p1, wv, w, t, rgb = [1, 1, 1]) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
  const ex = b.clone().sub(a);
  const len = ex.length();
  ex.normalize();
  const ez = new THREE.Vector3(...wv);
  ez.addScaledVector(ex, -ez.dot(ex)).normalize();
  const ey = new THREE.Vector3().crossVectors(ez, ex);
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(ex.multiplyScalar(len + 0.04), ey.multiplyScalar(t), ez.multiplyScalar(w)).setPosition(a.add(b).multiplyScalar(0.5)));
  return part(g, rgb);
}

/**
 * The glasshouse's pillars (a shaped car with S.glass): the A pillars up the windscreen's sides,
 * the B pillars between the doors, the wide C pillars down the rear window's sides; without them
 * the roof stood on its glass alone (a plate over a clear wedge).
 */
function pillars(S) {
  const out = [];
  const ws = S.ws, rr = S.rear, sd = S.side;
  const xB = (sd.x0f + sd.x1f) / 2 + 0.12, xBt = (sd.x0t + sd.x1t) / 2 + 0.08;
  for (const s of [-1, 1]) {
    out.push(bar([ws.foot[0], ws.foot[1] - 0.02, s * (ws.hf + 0.0)], [ws.top[0], ws.top[1] + 0.02, s * (ws.ht + 0.0)], [0, 0, 1], 0.11, 0.06));
    out.push(bar([rr.foot[0], rr.foot[1] - 0.02, s * (rr.hf - 0.02)], [rr.top[0], rr.top[1] + 0.02, s * (rr.ht - 0.02)], [0, 0, 1], 0.2, 0.06));
    out.push(bar([xB, sd.y0 - 0.03, s * (sd.zf - 0.01)], [xBt, sd.y1 + 0.04, s * (sd.zt - 0.01)], [1, 0, 0], 0.09, 0.05, [0.08, 0.08, 0.085]));
  }
  return out;
}

/** The body's stations along x: every ~0.2 m, the shape's keys, dense over the arches. */
function stations(S, step) {
  const xs = new Set();
  const L = S.L;
  for (let x = -L / 2; x <= L / 2 + 1e-6; x += step) xs.add(+x.toFixed(4));
  for (const [x] of S.top) xs.add(x);
  for (const [x] of S.hw) xs.add(x);
  for (const [x] of S.foot) xs.add(x);
  for (const c of S.axles) for (let k = -6; k <= 6; k++) xs.add(+(c + (k / 6) * S.arch * 0.995).toFixed(4));
  return [...xs].filter((x) => x >= -L / 2 - 1e-6 && x <= L / 2 + 1e-6).sort((a, b) => a - b);
}

/** The geometry of a shape (cached by family and size). */
const geoCache = new Map();
export function shapeGeometry(S, detail = 1) {
  const key = `${S.family}:${S.L}:${S.W}:${S.H}:${detail}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const arc = detail >= 2 ? 6 : detail >= 1 ? 5 : 3;
  const { L, W, axles, wr, arch } = S;
  const box1 = S.family === 'van' || S.family === 'truck';
  const foot = (x) => {
    let y = lerpKeys(S.foot, x);
    for (const c of axles) if (Math.abs(x - c) < arch) y = Math.max(y, wr + Math.sqrt(arch * arch - (x - c) ** 2) * 0.92);
    return y;
  };
  const top = (x) => lerpKeys(S.top, x);
  const hw = (x) => lerpKeys(S.hw, x);
  const lowBand = S.family === 'sedan' ? 0.46 : 0.55;
  const paintCol = (x, y, z) => {
    if (Math.abs(x) > L / 2 - 0.25 && y < lowBand) return TRIM; // (the bumpers' lower band)
    if (y < (box1 ? 0.42 : 0.36)) return [0.12, 0.12, 0.12]; // (the sills)
    for (const c of axles) if (Math.abs(x - c) < arch && y < foot(x) + 0.03 && Math.abs(z) < W / 2 - 0.04) return [0.03, 0.03, 0.03];
    return [1, 1, 1];
  };
  const xs = stations(S, detail >= 2 ? 0.14 : detail >= 1 ? 0.2 : 0.35);
  // (a van's cab open inside behind its glass: the body up to the windows' sill from the bulkhead
  // behind the front seats forward, its roof, pillars and the panels round the side windows apart;
  // the driver and his mate seen through the windscreen. Its load space behind stays a box.)
  const cab = S.family === 'van' && !S.glass ? vanCab(S, top, hw) : null;
  const xsB = cab ? [...new Set([...xs, cab.xc - 0.004, cab.xc])].sort((a, b) => a - b) : xs;
  const body = loft(xsB.map((x) => ({ x, y0: foot(x), y1: cab && x >= cab.xc ? Math.min(top(x), cab.sill) : top(x), hw0: hw(x) - 0.04, hw1: hw(x) - (box1 ? 0.02 : 0), r: box1 ? 0.22 : 0.45 })), paintCol, arc);
  const paints = [body];
  if (cab) paints.push(...cab.paint(arc));
  let glass;
  if (S.glass) {
    const R = S.roofLine;
    const roofX = [R.x0, R.x0 + 0.1, (R.x0 + R.x1) / 2, R.x1 - 0.1, R.x1];
    // (the roof a panel with an edge to it: its drip rails; a plate 5 cm thick read as floating)
    paints.push(loft(roofX.map((x, k) => ({ x, y0: R.y0 - 0.05, y1: k === 0 || k === roofX.length - 1 ? R.y0 + 0.02 : R.y1, hw0: R.hw0 + 0.01, hw1: R.hw1, r: 0.6 })), () => [1, 1, 1], arc));
    paints.push(...pillars(S));
    glass = loft(S.glass.map((s) => ({ ...s, r: 0.25 })), () => [1, 1, 1], arc);
  } else {
    // a box to the roof: its glass panes just proud of it
    const quads = [];
    const ws = S.ws, sd = S.side, rr = S.rear;
    const off = 0.008;
    const raked = (G, s) => {
      const dx = G.top[0] - G.foot[0], dy = G.top[1] - G.foot[1], l = Math.hypot(dx, dy);
      const n = s > 0 ? [dy / l, -dx / l] : [-dy / l, dx / l];
      quads.push([[G.foot[0] + n[0] * off, G.foot[1] + n[1] * off, -G.hf], [G.foot[0] + n[0] * off, G.foot[1] + n[1] * off, G.hf], [G.top[0] + n[0] * off, G.top[1] + n[1] * off, G.ht], [G.top[0] + n[0] * off, G.top[1] + n[1] * off, -G.ht]]);
    };
    raked(ws, 1);
    raked(rr, -1);
    for (const s of [-1, 1]) quads.push([[sd.x0f, sd.y0, s * sd.zf], [sd.x1f, sd.y0, s * sd.zf], [sd.x1t, sd.y1, s * sd.zt], [sd.x0t, sd.y1, s * sd.zt]]);
    const pos = [], idx = [];
    for (const q of quads) {
      const b = pos.length / 3;
      for (const p of q) pos.push(...p);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    glass = new THREE.BufferGeometry();
    glass.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    glass.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3));
    glass.setIndex(idx);
    glass.computeVertexNormals();
  }
  // the detail: lamps, grille, plates, the handles' line, the seats and the dash behind the glass
  const det = [];
  const nose = top(L / 2 - 0.08), tail = top(-L / 2 + 0.08);
  const hwF = hw(L / 2 - 0.05), hwR = hw(-L / 2 + 0.05);
  for (const s of [-1, 1]) {
    det.push(box(0.06, 0.11, Math.min(0.34, hwF * 0.36), LAMP, [L / 2 - 0.04, nose - 0.08, s * hwF * 0.66]));
    det.push(box(0.05, 0.05, 0.08, AMBER, [L / 2 - 0.05, nose - 0.16, s * hwF * 0.86]));
    det.push(box(0.06, box1 ? 0.3 : 0.12, box1 ? 0.14 : Math.min(0.36, hwR * 0.4), TAIL, [-L / 2 + 0.03, box1 ? S.belt : tail - 0.08, s * hwR * (box1 ? 0.9 : 0.64)]));
    // (the door mirrors: render/carMirrors.js, shaped, aimed, folding and broken by sim/carMirrors.js)
    det.push(box(Math.max(0.5, S.side.x1f - S.side.x0f - 0.2), 0.008, 0.006, [0.2, 0.2, 0.21], [(S.side.x0f + S.side.x1f) / 2, S.belt - 0.09, s * (hw((S.side.x0f + S.side.x1f) / 2) + 0.003)]));
    for (const hx of [S.side.x1f - 0.35, (S.side.x0f + S.side.x1f) / 2 - 0.2]) det.push(box(0.14, 0.025, 0.025, [0.5, 0.51, 0.53], [hx, S.belt - 0.13, s * (hw(hx) + 0.008)]));
  }
  det.push(box(0.04, 0.16, Math.min(0.8, hwF * 0.85), TRIM, [L / 2 - 0.025, nose - 0.22, 0]));
  det.push(box(0.03, 0.11, 0.5, PLATE, [L / 2 + 0.005, 0.42, 0]));
  det.push(box(0.03, 0.11, 0.5, PLATE, [-L / 2 - 0.005, box1 ? 0.58 : 0.58, 0]));
  if (cab) det.push(...cab.inside());
  if (S.glass) {
    // (seen through the glass: the front seats' backs and head rests, the rear bench, the dash)
    const cabF = S.ws.foot[0], cabR = S.rear.top[0];
    // (the front seats' backs behind where the front seats are, sim/cars.js carSeats: the cushion 0.85 m behind
    // the firewall at 0.2 L; drawn ahead of it the head rests stood where the driver's eyes are)
    const sx = Math.min(cabF - 0.95, 0.2 * L - 0.85 - 0.17), rx = Math.max(cabR + 0.25, sx - 0.95);
    for (const s of [-1, 1]) {
      det.push(box(0.1, 0.55, 0.46, SEAT, [sx, S.belt + 0.05, s * (W / 2 - 0.45)]));
      det.push(box(0.09, 0.16, 0.24, SEAT, [sx - 0.02, S.belt + 0.42, s * (W / 2 - 0.45)]));
    }
    det.push(box(0.1, 0.5, W - 0.4, SEAT, [rx, S.belt + 0.02, 0]));
    det.push(box(0.35, 0.12, W - 0.3, [0.07, 0.07, 0.075], [cabF - 0.22, S.belt - 0.02, 0]));
  }
  // the lamps' glow (drawn while the engine runs: render/cars.js): just proud of the lamps, the
  // headlights warm white, the tail lights red (with the bloom they read at dusk, in the rain)
  const heads = [], tails = [];
  for (const s of [-1, 1]) {
    heads.push(box(0.012, 0.1, Math.min(0.32, hwF * 0.34), [1, 1, 1], [L / 2 - 0.005, nose - 0.08, s * hwF * 0.66]));
    tails.push(box(0.012, box1 ? 0.28 : 0.11, box1 ? 0.12 : Math.min(0.34, hwR * 0.38), [1, 1, 1], [-L / 2 + 0.005, box1 ? S.belt : tail - 0.08, s * hwR * (box1 ? 0.9 : 0.64)]));
  }
  const G = { paint: merge(paints), glass, detail: merge(det), heads: merge(heads), tails: merge(tails) };
  geoCache.set(key, G);
  return G;
}

/**
 * A van's cab drawn open (shapeGeometry): where its bulkhead is (xc: behind the front seats, sim/cars.js
 * carSeats), the sill the body stops at under the windows; paint(arc): its roof, the panels between the
 * bulkhead and the side windows and over them, the A pillars down the windscreen's edges, the cowl under
 * it; inside(): the dash, the steering wheel (the driver's side: left, -z), the seats' backs and head rests.
 */
function vanCab(S, top, hw) {
  const L = S.L, W = S.W;
  const fx = 0.2 * L - DASH.seatBack; // (the front seats' x: sim/cars.js carSeats)
  const xc = Math.min(S.side.x0f - 0.12, fx - 0.55);
  const sill = S.belt + 0.1;
  const roofTop = (x) => top(x);
  const xr = S.ws.top[0];
  const cabH = top(xr - 0.2);
  const white = [1, 1, 1];
  return {
    xc,
    sill,
    paint(arc) {
      const out = [];
      // the roof over the cab (its front edge on the windscreen's top), as thick as the body's skin and a lining
      const rx = [];
      for (let x = xc - 0.02; x < xr; x += 0.15) rx.push(+x.toFixed(3));
      rx.push(xr);
      out.push(loft(rx.map((x) => ({ x, y0: roofTop(x) - 0.09, y1: roofTop(x), hw0: hw(x) - 0.03, hw1: hw(x) - 0.03, r: 0.4 })), () => white, arc));
      for (const s of [-1, 1]) {
        const z = s * (hw(xc) - 0.035);
        // between the bulkhead and the side window (the door's back), and over the window (its header)
        const h0 = cabH - 0.09 - sill;
        out.push(part(new THREE.BoxGeometry(S.side.x0f - xc + 0.02, h0, 0.05), white, [(xc + S.side.x0f) / 2, sill + h0 / 2, z]));
        const hh = cabH - 0.09 - S.side.y1;
        if (hh > 0.01) out.push(part(new THREE.BoxGeometry(S.side.x1t - S.side.x0f + 0.04, hh + 0.02, 0.05), white, [(S.side.x0f + S.side.x1t) / 2, S.side.y1 + hh / 2, z]));
        out.push(part(new THREE.BoxGeometry(S.side.x1f - S.side.x0f, S.side.y0 - sill + 0.02, 0.05), white, [(S.side.x0f + S.side.x1f) / 2, (sill + S.side.y0) / 2, z]));
        // the A pillar: along the windscreen's edge, from its foot to the roof, the side's front corner with it
        const a = [S.ws.foot[0] - 0.04, sill], b = [xr + 0.02, cabH - 0.06];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const g = new THREE.BoxGeometry(len, 0.16, 0.16);
        out.push(part(g, white, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, s * (hw((a[0] + b[0]) / 2) - 0.08)], [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]));
      }
      // the cowl under the windscreen, across
      out.push(part(new THREE.BoxGeometry(0.12, 0.07, 2 * hw(S.ws.foot[0]) - 0.12), white, [S.ws.foot[0] - 0.02, sill + 0.03, 0]));
      return out;
    },
    inside() {
      const out = [];
      const dashX = S.ws.foot[0] - 0.35;
      out.push(box(0.5, 0.16, W - 0.3, [0.06, 0.06, 0.065], [dashX, sill - 0.02, 0])); // the dash
      out.push(box(0.3, 0.05, W - 0.4, [0.04, 0.04, 0.045], [dashX + 0.12, sill + 0.07, 0])); // its top, under the screen
      const zd = -Math.max(0.3, W * 0.24);
      out.push(part(new THREE.TorusGeometry(0.19, 0.025, 6, 18), [0.04, 0.04, 0.045], [fx + 0.55, sill + 0.06, zd], [0, Math.PI / 2, -0.45]));
      out.push(box(0.3, 0.05, 0.05, [0.05, 0.05, 0.05], [fx + 0.7, sill - 0.02, zd]));
      for (const s of [-1, 1]) {
        const z = s * Math.max(0.3, W * 0.24);
        out.push(box(0.12, 0.62, 0.48, SEAT, [fx - 0.22, sill + 0.05, z]));
        out.push(box(0.1, 0.18, 0.26, SEAT, [fx - 0.24, sill + 0.46, z]));
      }
      return out;
    },
  };
}

/** A wheel's geometry about its own centre (its axis along z, its face out on side s). Cached. */
const wheelCache = new Map();
function wheelGeometry(r, w, s) {
  const key = `${r}:${w}:${s}`;
  if (!wheelCache.has(key)) {
    const g = merge(wheel(0, s * 1e-3, r, w));
    g.translate(0, -r, -s * 1e-3);
    wheelCache.set(key, g);
  }
  return wheelCache.get(key);
}

let glassMat = null, detailMat = null, wheelMat = null, headMat = null, tailMat = null;
function shared() {
  // (glass, not a mirror: metalness 0, its reflection the Fresnel's; a metal-like 0.7 threw the bright
  // sky of a dusk in the rain back off the windscreen white, the cab behind it lost)
  glassMat ??= wearRain(matUnique('glass', { color: 0x18242b, rough: 0.06, opacity: 0.56, side: THREE.DoubleSide, envMapIntensity: 0.75 }));
  detailMat ??= mat('plastic', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25 });
  wheelMat ??= mat('rubber', { color: 0xffffff, vertexColors: true, rough: 0.7, metal: 0.3 });
  headMat ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.93, 0.8).multiplyScalar(1.4) });
  tailMat ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.05, 0.03).multiplyScalar(1.1) });
  return { glassMat, detailMat, wheelMat, headMat, tailMat };
}

/** The shaped body of car c (in its frame: the group at its pose, the body on its springs). */
export function buildShapedCar(c, { detail = 1 } = {}) {
  const S = carShapeOf(c);
  const G = shapeGeometry(S, detail);
  const { glassMat, detailMat, wheelMat, headMat, tailMat } = shared();
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const paintMat = paintMaterial(c.params?.bodyColor ?? '#2f5fa8', detail);
  // (the paint's geometry its own: the char burns it per vertex, the dents move it)
  const paintGeo = G.paint.clone();
  const paint = new THREE.Mesh(paintGeo, paintMat);
  paint.castShadow = paint.receiveShadow = true;
  paint.name = 'car:paint';
  paint.userData.base = paintGeo.attributes.color.array.slice();
  paint.userData.ownGeo = true;
  paint.userData.rest = paintGeo.attributes.position.array.slice();
  const glass = new THREE.Mesh(G.glass.clone(), glassMat);
  glass.name = 'car:glass';
  glass.renderOrder = 1;
  const det = new THREE.Mesh(G.detail, detailMat);
  det.castShadow = true;
  det.name = 'car:detail';
  det.userData.shared = true;
  body.add(paint, glass, det);
  // (the lamps lit: render/cars.js shows them while its engine runs)
  const lamps = new THREE.Group();
  lamps.name = 'car:lamps';
  for (const [g, m] of [[G.heads, headMat], [G.tails, tailMat]]) {
    const L = new THREE.Mesh(g, m);
    L.userData.shared = true;
    L.userData.noDent = true;
    lamps.add(L);
  }
  lamps.visible = false;
  body.add(lamps);
  const wheels = [];
  for (const x of S.axles)
    for (const s of [-1, 1]) {
      const steer = new THREE.Group();
      steer.position.set(x, S.wr, s * (S.W / 2 - S.ww / 2));
      const spin = new THREE.Group();
      const m = new THREE.Mesh(wheelGeometry(S.wr, S.ww, s), wheelMat);
      m.castShadow = true;
      m.userData.noDent = true;
      spin.add(m);
      steer.add(spin);
      group.add(steer);
      wheels.push({ steer, spin, front: x > 0, side: s, r: S.wr, x });
    }
  return {
    group, body, wheels, glass: [glass], paint, paintMat, lamps, shape: S, shaped: true, dims: [S.L, S.H, S.W], params: c.params ?? {},
    dispose() {
      // (what is its own: the paint's and the glass's geometry, the paint; a crash's clones of the rest)
      body.traverse((o) => {
        if (o.isMesh && o.geometry !== G.detail && !o.userData.noDent && !o.userData.shared) o.geometry?.dispose();
      });
      paintMat.dispose();
    },
  };
}
