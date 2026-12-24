import * as THREE from 'three';
import { carShapeOf, shapeFor } from '../sim/carShape.js';
import { wearRain } from './glassRain.js';
import { patchShader } from './shaderPatch.js';
import { matUnique } from './materials.js';
import { drawsFrom, objectFile, objectModel } from './objectFiles.js';
import { rigOf, BUILTIN_RIG_FILES } from '../rig/rigFiles.js';
import { DASH } from '../models/car.js';

/**
 * A plain car of the world (sim/cars.js world.cars: the car model, its voxels doing the physics)
 * drawn as a shaped body instead of the model's boxes, from the 📦 object of its family (FEAT-200,
 * PLAN3 GX: vehicles/road/sedan, vehicles/road/suv, vehicles/road/van, vehicles/road/truck; sim/carShape.js familyOf picks it
 * by its size): the lofted body (the bonnet, the belt, the boot; its wheel arches over its axles),
 * the glasshouse, the lamps, the grille, plates, mirrors, the seats and the dash seen through the
 * glass, the four wheels on their own (each in a steer group and a spin group, as
 * rig/vehicleMeshes.js buildCarMesh has them: render/cars.js turns them). Its rig file
 * (public/examples/rigs/shaped-cars.rig.json) says what each piece is and the size its file was made at.
 *
 * Its file is fitted to the car's size along its family's lines (fitShape): each line of the shape
 * at the file's size (sim/carShape.js shapeFor: the belt, the windscreen's foot and top, the glass's
 * stations, the arches, the roof …) moved to where it is at the car's, between them stretched; so the
 * winter's sheets (sim/carWinter.js), the windscreen that cracks (sim/crashGlass.js) and the mirrors lie
 * on it as they lie on the car's shape. The wheels keep their size, at the car's axles.
 *
 * The paint is clear-coated (its look in the file; on the lowest tier the rig's coarse look),
 * vertex coloured: white where it is paint (the material's colour: the car's), dark where it is trim;
 * its colours are kept (userData.base) so the voxels' char can burn them per vertex (render/cars.js).
 * Its rime (uniforms.uRime: the frost on its paint after a clear night, sim/carWinter.js bodyFrost) is
 * drawn in its shader on what faces the sky.
 *
 *   await loadObjectFiles(SHAPED_OBJECTS)       (main.js reads them before a scene opens: drawsFrom)
 *   const m = buildShapedCar(c, { detail })     // detail: render/quality.js carBody (0..2: the file's level 2..0)
 *   m: { group, body, wheels: [{ steer, spin, front, side, r, x }], glass: [mesh], paint, paintMat, lamps, shape, shaped: true, dispose }
 *   shapedGeometry(S, detail)                   the body's geometries fitted to shape S: { paint, glass, detail, heads, tails }
 */

const RIG_FILE = 'shaped-cars';
// (each family one file or more, made at sizes of its own: rigs with `family`, else the rig's id is the family)
const ALL = Object.keys(BUILTIN_RIG_FILES[RIG_FILE].rigs).map((id) => rigOf(RIG_FILE, id));
const RIGS = {};
for (const R of ALL) (RIGS[R.family ?? R.id] ??= []).push(R);
/** The objects the shaped cars are drawn from (one per family). */
export const SHAPED_OBJECTS = ALL.map((R) => R.object);
drawsFrom(...SHAPED_OBJECTS);
/** The object a car's shaped body is drawn from. */
export const shapedObjectOf = (c) => rigFor(carShapeOf(c)).object;

/**
 * The file a shape is drawn from: of its family's, the one whose lines lie most nearly in the order of the shape's
 * (fitted along them, a pair that crosses is lost: a long truck's front arch reaches behind its cab, the 7.5 m one's
 * does not), the nearest in length among those as near. Cached per shape.
 */
const rigCache = new WeakMap();
function rigFor(S) {
  if (rigCache.has(S)) return rigCache.get(S);
  // (lines that meet at one size may part at the other: compared to a millimetre)
  const q = (X) => X.map((x) => Math.round(x * 1000) / 1000);
  const X1 = q(shapeLines(S)[0]);
  // (how many pairs of lines lie the other way round at the file's size)
  const crossed = (R) => {
    const X0 = q(shapeLines(shapeFor(S.family, ...R.made))[0]);
    let n = 0;
    for (let i = 0; i < X0.length; i++) for (let j = i + 1; j < X0.length; j++) if (Math.sign(X0[j] - X0[i]) * Math.sign(X1[j] - X1[i]) < 0) n++;
    return n;
  };
  const R = RIGS[S.family].map((R) => [R, crossed(R), Math.abs(R.made[0] - S.L)]).sort((a, b) => a[1] - b[1] || a[2] - b[2])[0][0];
  rigCache.set(S, R);
  return R;
}

/** The paint's rime and the clear coat (a patch of its shader: uRime, uUpView). */
function paintMaterial(color, detail, look, coarse) {
  const L = detail >= 1 ? look : coarse;
  const M = matUnique(L.kind, { ...(look.draw ?? {}), ...(detail >= 1 ? {} : coarse.draw ?? {}), vertexColors: true, color, side: THREE.DoubleSide });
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

/**
 * A shape's lines as three lists (along x, up y, across |z|): the same lines, in the same order, for
 * every shape of a family (sim/carShape.js shapeFor), so a shape's and another's pair up; soft: the places along x
 * that give way where they cross the body's lines (the arches over the axles, the seats: a long truck's arch
 * reaches behind its cab at one size and not at another; the cab's back wall is kept where it is).
 */
function shapeLines(S) {
  const X = [], Y = [], Z = [], soft = new Set();
  const xy = (p) => (X.push(p[0]), Y.push(p[1]));
  const xyz = (p) => (X.push(p[0]), Y.push(p[1]), Z.push(p[2]));
  S.top.forEach(xy);
  S.foot.forEach(xy);
  for (const p of S.hw) X.push(p[0]), Z.push(p[1]);
  for (const g of S.glass ?? []) X.push(g.x), Y.push(g.y0, g.y1), Z.push(g.hw0, g.hw1);
  if (S.roofLine) X.push(S.roofLine.x0, S.roofLine.x1), Y.push(S.roofLine.y0, S.roofLine.y1), Z.push(S.roofLine.hw0, S.roofLine.hw1);
  for (const G of [S.ws, S.rear]) xy(G.foot), xy(G.top), Z.push(G.hf, G.ht);
  const D = S.side;
  X.push(D.x0f, D.x1f, D.x0t, D.x1t), Y.push(D.y0, D.y1), Z.push(D.zf, D.zt);
  for (const k of ['roof', 'bonnet', 'boot']) X.push(S[k].x0, S[k].x1), S[k].line.forEach(xyz);
  const soft0 = X.length;
  for (const a of S.axles) X.push(a - S.arch, a, a + S.arch);
  for (let i = soft0; i < X.length; i++) soft.add(i);
  if (S.cab) X.push(S.cab.x0), Y.push(S.cab.H);
  // (inside: the seats where the sim seats its people, sim/cars.js carSeats: the front seats' backs 0.85 m
  // behind the firewall at 0.2 L, the rear bench, the dash; a van's cab its bulkhead and steering wheel. The files'
  // seats were made there; a van's and a truck's people now sit in its cab, sim/carShape.js cabSeat, and the
  // steering wheel is drawn by their driver's seat, render/cars.js: these lines stay where the files' seats are)
  const fx = 0.2 * S.L - DASH.seatBack;
  const soft1 = X.length;
  if (S.glass) {
    const sx = Math.min(S.ws.foot[0] - 0.95, fx - 0.17);
    X.push(sx, Math.max(S.rear.top[0] + 0.25, sx - 0.95), S.ws.foot[0] - 0.22);
  } else if (S.family === 'van') X.push(Math.min(S.side.x0f - 0.12, fx - 0.55), fx - 0.22, fx + 0.55, S.ws.foot[0] - 0.35);
  for (let i = soft1; i < X.length; i++) soft.add(i);
  // (the seats' heights: not a truck's, whose windscreen would bend at them; it has none drawn)
  if (S.family !== 'truck') Y.push(S.belt + 0.1, S.belt + 0.42);
  X.push(-S.L / 2, S.L / 2), Y.push(0, S.wr, S.arch, S.belt, S.H), Z.push(0, S.W / 2 - S.ww, S.W / 2);
  return [X, Y, Z, soft];
}

/**
 * A map along one axis through the pairs (from → to): piecewise linear, steady past its ends; the pairs that would
 * turn it back dropped, the soft ones (indices) first. → { at(v), slope(v) }
 */
function lineMap(from, to, soft = null) {
  const P = from.map((a, i) => [a, to[i], !soft?.has(i)]).sort((p, q) => p[0] - q[0]);
  // (lines that meet at the file's size: where they meet, their mean; hard if one of them is)
  const G = [];
  for (let i = 0; i < P.length; ) {
    let j = i, s = 0, hard = false;
    for (; j < P.length && P[j][0] - P[i][0] < 1e-4; j++) (s += P[j][1]), (hard = hard || P[j][2]);
    G.push([P[i][0], s / (j - i), hard]);
    i = j;
  }
  const xs = [], ys = [];
  // (the body's lines first, in order; then the soft ones where they fit between them)
  for (const [x, y] of G.filter((g) => g[2])) if (!ys.length || y > ys[ys.length - 1] + 1e-4) xs.push(x), ys.push(y);
  for (const [x, y] of G.filter((g) => !g[2])) {
    let k = 0;
    while (k < xs.length && xs[k] < x) k++;
    if ((k === 0 || y > ys[k - 1] + 1e-4) && (k === xs.length || y < ys[k] - 1e-4)) xs.splice(k, 0, x), ys.splice(k, 0, y);
  }
  const seg = (v) => {
    let lo = 0, hi = xs.length - 1;
    if (v <= xs[0] || v >= xs[hi]) return -1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] <= v) lo = m;
      else hi = m;
    }
    return lo;
  };
  return {
    at(v) {
      if (v <= xs[0]) return ys[0] + v - xs[0];
      const n = xs.length - 1;
      if (v >= xs[n]) return ys[n] + v - xs[n];
      const k = seg(v);
      return ys[k] + ((ys[k + 1] - ys[k]) * (v - xs[k])) / (xs[k + 1] - xs[k]);
    },
    slope(v) {
      const k = seg(v);
      return k < 0 ? 1 : (ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]);
    },
  };
}

/** A geometry of the file's (shape S0) moved onto shape S (its points along the maps, its normals turned with them). */
function fitGeometry(g, M) {
  const out = g.clone();
  const p = out.attributes.position, n = out.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const az = Math.abs(z);
    p.setXYZ(i, M.x.at(x), M.y.at(y), Math.sign(z) * M.z.at(az));
    if (n) {
      const nx = n.getX(i) / M.x.slope(x), ny = n.getY(i) / M.y.slope(y), nz = n.getZ(i) / M.z.slope(az);
      const l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(i, nx / l, ny / l, nz / l);
    }
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** The file's level for a tier's body (render/quality.js carBody 2, 1, 0 → its levels 0, 1, 2). */
const levelOf = (F, detail) => Math.max(0, Math.min(F.levels.length - 1, 2 - Math.round(detail)));

const fitCache = new Map();
/**
 * The body's geometries fitted to shape S (cached per family, size and level): { paint, glass, detail, heads, tails }
 * (the file's Body, Glass, Trim, Head lamps, Tail lamps). null: its file not read yet (render/objectFiles.js).
 */
export function shapedGeometry(S, detail = 1) {
  const R = rigFor(S);
  const F = objectFile(R.object);
  if (!F) return null;
  const lv = levelOf(F, detail);
  const key = `${R.object}:${S.L}:${S.W}:${S.H}:${lv}`;
  if (fitCache.has(key)) return fitCache.get(key);
  const S0 = shapeFor(S.family, ...R.made);
  const [X0, Y0, Z0, soft] = shapeLines(S0), [X1, Y1, Z1] = shapeLines(S);
  const M = { x: lineMap(X0, X1, soft), y: lineMap(Y0, Y1), z: lineMap(Z0, Z1) };
  const piece = (name) => {
    const gs = F.levels[lv].regions.filter((r) => F.pieceOf.get(r.name) === name).map((r) => r.geometry);
    return gs.length ? fitGeometry(gs[0], M) : null;
  };
  const G = { paint: piece(R.paint.pieces[0]), glass: piece(R.glass.pieces[0]), detail: piece(R.trim.pieces[0]), heads: piece(R.lamps.head.pieces[0]), tails: piece(R.lamps.tail.pieces[0]) };
  fitCache.set(key, G);
  return G;
}

let glassMat = null;
const lampMats = new Map();
const lampMat = (L) => {
  const k = `${L.color}:${L.gain}`;
  if (!lampMats.has(k)) lampMats.set(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(...L.color).multiplyScalar(L.gain ?? 1) }));
  return lampMats.get(k);
};

/** The shaped body of car c (in its frame: the group at its pose, the body on its springs). null: its file not read yet. */
export function buildShapedCar(c, { detail = 1 } = {}) {
  const S = carShapeOf(c);
  const R = rigFor(S);
  const G = shapedGeometry(S, detail);
  if (!G) return null;
  const F = objectFile(R.object);
  const lv = levelOf(F, detail);
  const model = objectModel(R.object, { level: lv });
  const group = model.group;
  const body = new THREE.Group();
  body.name = 'car:body';
  group.add(body);
  const meshOf = (name) => model.meshesOf(name).find((m) => m.visible) ?? null;
  const look = (name) => F.levels[0].regions.find((r) => F.pieceOf.get(r.name) === name)?.look ?? {};
  // the paint: its own (the char burns it per vertex, the dents move it), the car's colour, the rime
  const paintMat = paintMaterial(c.params?.bodyColor ?? '#2f5fa8', detail, look(R.paint.pieces[0]), R.paint.coarse);
  const paintGeo = G.paint.clone();
  const paint = new THREE.Mesh(paintGeo, paintMat);
  paint.castShadow = paint.receiveShadow = true;
  paint.name = 'car:paint';
  paint.userData.base = paintGeo.attributes.color.array.slice();
  paint.userData.ownGeo = true;
  paint.userData.rest = paintGeo.attributes.position.array.slice();
  // the glass: its own (cut where it broke), the rain on it
  glassMat ??= wearRain(matUnique('glass', { ...look(R.glass.pieces[0]).draw, side: THREE.DoubleSide }));
  const glass = new THREE.Mesh(G.glass.clone(), glassMat);
  glass.name = 'car:glass';
  glass.renderOrder = 1;
  // the trim: the file's look, shared by the cars of its size
  const det = new THREE.Mesh(G.detail, meshOf(R.trim.pieces[0])?.material);
  det.castShadow = true;
  det.name = 'car:detail';
  det.userData.shared = true;
  body.add(paint, glass, det);
  // (the lamps lit: render/cars.js shows head and tail separately, by their own piece schedules)
  const lamps = new THREE.Group();
  lamps.name = 'car:lamps';
  const headLamps = new THREE.Group();
  headLamps.name = 'car:headlamps';
  const tailLamps = new THREE.Group();
  tailLamps.name = 'car:taillamps';
  const indicatorLamps = new THREE.Group();
  indicatorLamps.name = 'car:indicatorL';
  const indicatorRLamps = new THREE.Group();
  indicatorRLamps.name = 'car:indicatorR';
  const fogFrontLamps = new THREE.Group();
  fogFrontLamps.name = 'car:fogFront';
  const fogRearLamps = new THREE.Group();
  fogRearLamps.name = 'car:fogRear';
  lamps.add(headLamps, tailLamps, indicatorLamps, indicatorRLamps, fogFrontLamps, fogRearLamps);
  for (const [grp, kind, g, L] of [[headLamps, 'car:headlamp', G.heads, R.lamps.head], [tailLamps, 'car:taillamp', G.tails, R.lamps.tail]]) {
    if (!g) continue;
    const m = new THREE.Mesh(g, lampMat(L));
    m.name = kind;
    m.userData.shared = true;
    m.userData.noDent = true;
    grp.add(m);
  }
  // indicator and fog lamps (small glowing lamps at the corners)
  const L = S.L, W = S.W;
  const fx = L / 2 - 0.18, rx = -L / 2 + 0.18, sz = W / 2 - 0.14, y = 0.55;
  const addLamp = (grp, color, positions) => {
    const geo = new THREE.SphereGeometry(0.06, 8, 6);
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6, toneMapped: false });
    for (const [x, yy, z] of positions) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, yy, z);
      m.userData.shared = true;
      m.userData.noDent = true;
      grp.add(m);
    }
  };
  addLamp(indicatorLamps, 0xffa020, [[fx, y, -sz], [rx, y, -sz]]);
  addLamp(indicatorRLamps, 0xffa020, [[fx, y, sz], [rx, y, sz]]);
  addLamp(fogFrontLamps, 0xfff4d8, [[fx, 0.42, -sz * 0.7], [fx, 0.42, sz * 0.7]]);
  addLamp(fogRearLamps, 0xb3221a, [[rx, 0.42, -sz * 0.7], [rx, 0.42, sz * 0.7]]);
  lamps.visible = false;
  headLamps.visible = false;
  tailLamps.visible = false;
  indicatorLamps.visible = false;
  indicatorRLamps.visible = false;
  fogFrontLamps.visible = false;
  fogRearLamps.visible = false;
  lamps.userData.head = headLamps;
  lamps.userData.tail = tailLamps;
  lamps.userData.indicatorL = indicatorLamps;
  lamps.userData.indicatorR = indicatorRLamps;
  lamps.userData.fogFront = fogFrontLamps;
  lamps.userData.fogRear = fogRearLamps;
  lamps.head = headLamps;
  lamps.tail = tailLamps;
  lamps.indicatorL = indicatorLamps;
  lamps.indicatorR = indicatorRLamps;
  lamps.fogFront = fogFrontLamps;
  lamps.fogRear = fogRearLamps;
  body.add(lamps);
  // (the file's own pieces of the body: drawn fitted above)
  for (const name of [R.paint.pieces[0], R.glass.pieces[0], R.trim.pieces[0], R.lamps.head.pieces[0], R.lamps.tail.pieces[0]]) model.pieces.get(name)?.removeFromParent();
  // the wheels: their own size, at the car's axles (a spin in a steer)
  const wheels = [];
  for (const [jn, J] of Object.entries(R.joints)) {
    if (!J.wheel) continue;
    const steer = model.nodes.get(jn), spin = model.nodes.get(J.wheel);
    const at = steer.userData.at;
    const front = at[0] > 0, side = Math.sign(at[2]);
    const x = S.axles[front ? 0 : 1];
    steer.position.set(x, S.wr, side * (S.W / 2 - S.ww / 2));
    for (const m of model.meshesOf(R.joints[J.wheel].pieces[0])) m.userData.noDent = true;
    wheels.push({ steer, spin, front, side, r: S.wr, x });
  }
  return {
    group, body, wheels, glass: [glass], paint, paintMat, lamps, headLamps, tailLamps, indicatorLamps, indicatorRLamps, fogFrontLamps, fogRearLamps, model, shape: S, shaped: true, dims: [S.L, S.H, S.W], params: c.params ?? {},
    dispose() {
      // (what is its own: the paint's and the glass's geometry, the paint; a crash's clones of the rest)
      body.traverse((o) => {
        if (o.isMesh && !o.userData.noDent && !o.userData.shared) o.geometry?.dispose();
      });
      paintMat.dispose();
    },
  };
}
