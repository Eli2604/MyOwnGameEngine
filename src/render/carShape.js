import * as THREE from 'three';
import { carShapeOf, shapeFor } from '../sim/carShape.js';
import { wearRain, setWipeMask, dropWipeMask } from './glassRain.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { drawsFrom, objectFile, objectModel } from './objectFiles.js';
import { rigOf, BUILTIN_RIG_FILES } from '../rig/rigFiles.js';
import { DASH } from '../sim/carPhysics.js';
import { shapeDoors, inDoor, doorOpenness, doorAngle } from '../sim/carDoors.js';
import { wiperBlades, bladeAngle } from '../sim/carWipers.js';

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
 *   m: { group, body, wheels: [{ steer, spin, front, side, r, x }], glass: [mesh], paint, paintMat, lamps, shape, shaped: true, doors, dispose }
 *   shapedGeometry(S, detail)                   the body's geometries fitted to shape S: { paint, glass, detail, heads, tails, doors, doorGlass }
 *   poseShapedDoors(m, c)                       its doors as the sim has them open (sim/occupants.js setDoor)
 *
 * Its doors (FEAT-260: sim/carDoors.js, their numbers the rig file's `doors`) are rigged parts of the body: the
 * paint's triangles over each door (its skin, clear of the arches) carry the door's number (aDoor) and swing on
 * its hinge in the paint's shader (uDoor: each door's hinge and angle, or a slide's way back; its shadow too),
 * so the paint stays one mesh (its char, its dents, its rime); the side glass over each door is a mesh of its own
 * on the door's pivot (car:door:<id>).
 *
 * Its wipers (FEAT-356: sim/carWipers.js, their numbers the rig file's `wipers`) are rigged parts too: each an arm
 * and its blade on a pivot on the scuttle (car:wiper:<id>: the pane's frame, turned about its normal), parked low
 * along the glass's foot and swept as the sim has them (poseShapedWipers); not on the lowest tier. A car with
 * wipers has its glass's material of its own, so the drops are left off where its blades have just been
 * (render/glassRain.js setWipeMask).
 *
 *   poseShapedWipers(m, c)                      its wipers as the sim has them, the drops off behind them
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
  // its doors (FEAT-260): the paint over each marked to swing, the side glass over each cut out to swing on its own
  G.doors = shapeDoors(S);
  if (G.doors && G.paint) G.paint = doorSplit(G.paint, G.doors, (D, x, y, z) => inDoor(D, x, y, z, S));
  if (G.doors && G.glass) [G.glass, G.doorGlass] = doorGlass(G.glass, G.doors);
  fitCache.set(key, G);
  return G;
}

/* ---------- the doors (FEAT-260) ---------- */
/** At most this many doors a body swings in its shader. */
export const MAX_DOORS = 4;
const triOf = (g) => (g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i));

/**
 * A geometry (the paint's; a winter sheet on the side glass) with each triangle over a door (its middle in the
 * door: on(door, x, y, z), e.g. on its skin, sim/carDoors.js inDoor) marked with the door's number (aDoor: 1.. in
 * the doors' order; 0 the body), its points shared with the body's triangles copied, so the door comes away along
 * its own edges and nothing is stretched as it swings.
 */
export function doorSplit(g, doors, on) {
  const ids = Object.keys(doors).slice(0, MAX_DOORS);
  const pos = g.attributes.position, idx = triOf(g), nT = idx.length / 3;
  const cls = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) (x += pos.getX(idx[t * 3 + k])), (y += pos.getY(idx[t * 3 + k])), (z += pos.getZ(idx[t * 3 + k]));
    for (let k = 0; k < ids.length; k++) if (on(doors[ids[k]], x / 3, y / 3, z / 3)) (cls[t] = k + 1), (k = ids.length);
  }
  const first = new Int8Array(pos.count).fill(-1);
  const extra = new Map(), src = [], kOf = [];
  const out = new Uint32Array(idx.length);
  let n = pos.count;
  for (let t = 0; t < nT; t++)
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k], c = cls[t];
      if (first[v] < 0 || first[v] === c) {
        first[v] = c;
        out[t * 3 + k] = v;
        continue;
      }
      const key = v * 8 + c;
      let j = extra.get(key);
      if (j === undefined) extra.set(key, (j = n++)), src.push(v), kOf.push(c);
      out[t * 3 + k] = j;
    }
  const G = new THREE.BufferGeometry();
  for (const [name, A] of Object.entries(g.attributes)) {
    const s = A.itemSize, arr = new A.array.constructor(n * s);
    arr.set(A.array.subarray(0, pos.count * s));
    for (let i = 0; i < src.length; i++) for (let q = 0; q < s; q++) arr[(pos.count + i) * s + q] = A.array[src[i] * s + q];
    G.setAttribute(name, new THREE.BufferAttribute(arr, s, A.normalized));
  }
  const D = new Float32Array(n);
  for (let v = 0; v < pos.count; v++) D[v] = Math.max(0, first[v]);
  for (let i = 0; i < kOf.length; i++) D[pos.count + i] = kOf[i];
  G.setAttribute('aDoor', new THREE.BufferAttribute(D, 1));
  G.setIndex(new THREE.BufferAttribute(out, 1));
  for (const gr of g.groups) G.addGroup(gr.start, gr.count, gr.materialIndex);
  G.computeBoundingBox();
  G.computeBoundingSphere();
  G.userData.doors = ids;
  return G;
}

/**
 * The glass cut by the doors: [the body's glass, { id: the door's side glass }] (a triangle facing out of the side,
 * its middle over the door's span above its sill: that door's; the same points, each its own index).
 */
export function doorGlass(g, doors) {
  const pos = g.attributes.position, idx = triOf(g), nT = idx.length / 3;
  const keep = [], by = {};
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < nT; t++) {
    a.fromBufferAttribute(pos, idx[t * 3]);
    b.fromBufferAttribute(pos, idx[t * 3 + 1]);
    c.fromBufferAttribute(pos, idx[t * 3 + 2]);
    const m = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const nz = Math.abs(b.clone().sub(a).cross(c.clone().sub(a)).normalize().z);
    let to = null;
    if (nz > 0.5) for (const D of Object.values(doors)) if (Math.sign(m.z) === D.side && m.x > D.x0 + 0.02 && m.x < D.x1 - 0.02 && m.y > D.y0) to = D.id;
    (to ? (by[to] ??= []) : keep).push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
  }
  const sub = (I) => {
    const G = g.clone();
    G.setIndex(I);
    G.computeBoundingSphere();
    return G;
  };
  return [Object.keys(by).length ? sub(keep) : g, Object.fromEntries(Object.entries(by).map(([id, I]) => [id, sub(I)]))];
}

/** The paint's doors in its shader (and in its shadow's; the winter sheets on its side glass, render/carWinter.js): uniforms uDoor[k] = (hinge x, hinge z, angle, 0) or a slide's (dx, dz, 0, 1). */
export const DOOR_GLSL = `
attribute float aDoor;
uniform vec4 uDoor[${MAX_DOORS}];
vec3 carDoorMove(vec3 p, bool dir) {
  int k = int(aDoor + 0.5) - 1;
  if (k < 0) return p;
  vec4 D = uDoor[k];
  if (D.w > 0.5) return dir ? p : p + vec3(D.x, 0.0, D.y);
  float c = cos(D.z), s = sin(D.z);
  if (dir) return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  vec2 d = p.xz - D.xy;
  return vec3(D.x + c * d.x + s * d.y, p.y, D.y - s * d.x + c * d.y);
}`;
function doorShader(M, U) {
  patchShader(M, 'carDoors:1', (sh) => {
    sh.uniforms.uDoor = U.uDoor;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${DOOR_GLSL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = carDoorMove(transformed, false);');
    if (sh.vertexShader.includes('#include <beginnormal_vertex>')) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = carDoorMove(objectNormal, true);');
  });
  return M;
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
  // its doors (FEAT-260): swung in its shader (and its shadow), their side glass on their pivots
  const doorU = { uDoor: { value: Array.from({ length: MAX_DOORS }, () => new THREE.Vector4()) } };
  const doorIds = paintGeo.userData.doors ?? G.paint.userData?.doors ?? [];
  if (doorIds.length) {
    doorShader(paintMat, doorU);
    paint.customDepthMaterial = doorShader(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), doorU);
  }
  // the glass: its own (cut where it broke), the rain on it
  glassMat ??= wearRain(matUnique('glass', { ...look(R.glass.pieces[0]).draw, side: THREE.DoubleSide }));
  // (a car with wipers: its own, so the drops can be left off where its blades have been, FEAT-356)
  const blades = wiperBlades(c);
  const ownGlass = blades.length ? wearRain(matUnique('glass', { ...look(R.glass.pieces[0]).draw, side: THREE.DoubleSide })) : null;
  const glass = new THREE.Mesh(G.glass.clone(), ownGlass ?? glassMat);
  glass.name = 'car:glass';
  glass.renderOrder = 1;
  // the trim: the file's look, shared by the cars of its size
  const det = new THREE.Mesh(G.detail, meshOf(R.trim.pieces[0])?.material);
  det.castShadow = true;
  det.name = 'car:detail';
  det.userData.shared = true;
  body.add(paint, glass, det);
  const doors = doorIds.map((id, k) => {
    const D = G.doors[id];
    const pivot = new THREE.Group();
    pivot.name = `car:door:${id}`;
    pivot.position.set(D.hinge[0], 0, D.hinge[2]);
    body.add(pivot);
    const dg = G.doorGlass?.[id];
    let gm = null;
    if (dg) {
      gm = new THREE.Mesh(dg.clone(), glassMat);
      gm.name = 'car:glass';
      gm.renderOrder = 1;
      gm.position.set(-D.hinge[0], 0, -D.hinge[2]);
      pivot.add(gm);
    }
    return { id, k, D, pivot, glass: gm, u: 0 };
  });
  // its wipers (FEAT-356): each an arm and its blade, on its pivot on the scuttle, in the pane's frame
  const wipers = detail > 0 ? blades.map((b) => wiperRig(b, body)) : [];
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
    group, body, wheels, glass: [glass, ...doors.map((d) => d.glass).filter(Boolean)], doors, doorU, wipers, ownGlass, paint, paintMat, lamps, headLamps, tailLamps, indicatorLamps, indicatorRLamps, fogFrontLamps, fogRearLamps, model, shape: S, shaped: true, dims: [S.L, S.H, S.W], params: c.params ?? {},
    dispose() {
      // (what is its own: the paint's and the glass's geometry, the paint; a crash's clones of the rest)
      body.traverse((o) => {
        if (o.isMesh && !o.userData.noDent && !o.userData.shared) o.geometry?.dispose();
      });
      paintMat.dispose();
      paint.customDepthMaterial?.dispose();
      if (ownGlass) (dropWipeMask(ownGlass), ownGlass.dispose());
    },
  };
}

/** (the wipers' arms and blades: one box, scaled; their look the library's, shared) */
let wiperBox = null;
const WIPER_LOOK = { color: 0x141517, rough: 0.55, metal: 0.4 };
/**
 * Blade b's rig on the body: a pivot in the pane's frame (x: the way it parks, y: up the glass, z: out of it) a
 * hair off the glass, turned about its normal by the blade's angle; on it the arm (pivot to the blade's middle)
 * and the blade across its tip, along it.
 */
function wiperRig(b, body) {
  wiperBox ??= new THREE.BoxGeometry(1, 1, 1);
  const m = mat('gunmetal', WIPER_LOOK);
  const base = new THREE.Group();
  base.name = `car:wiper:${b.id}`;
  const X = new THREE.Vector3(...b.U).multiplyScalar(b.dir), Y = new THREE.Vector3(...b.V), Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  base.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  base.position.set(b.at[0] + b.N[0] * 0.014, b.at[1] + b.N[1] * 0.014, b.at[2] + b.N[2] * 0.014);
  const spin = new THREE.Group();
  base.add(spin);
  const part = (len, w, h, x, name) => {
    const q = new THREE.Mesh(wiperBox, m);
    q.scale.set(len, w, h);
    q.position.set(x, 0, 0);
    q.castShadow = true;
    q.name = name;
    q.userData.shared = true;
    q.userData.noDent = true;
    spin.add(q);
    return q;
  };
  // (the blade's middle at the arm's tip; the arm a hair further off the glass than the blade's rubber)
  const arm = part(b.arm, 0.014, 0.012, b.arm / 2, 'car:wiperArm');
  arm.position.z = Math.sign(Z.dot(new THREE.Vector3(...b.N))) * 0.008;
  part(b.len, 0.02, 0.016, b.arm, 'car:wiperBlade');
  spin.rotation.z = b.park;
  body.add(base);
  return { b, base, spin };
}

/** Its wipers as the sim has them (sim/carWipers.js: each blade's angle from its park line), the drops off behind them. */
export function poseShapedWipers(m, c) {
  for (const w of m.wipers ?? []) w.spin.rotation.z = bladeAngle(c, w.b);
  if (m.ownGlass) setWipeMask(m.ownGlass, c);
}

/**
 * Its doors as the sim has them (sim/occupants.js setDoor: c.doorOpen; sim/carDoors.js): each door's skin turned
 * on its hinge in the paint's shader, its side glass on its pivot; a slide out from the body and back along it.
 * Returns how many are open.
 */
export function poseShapedDoors(m, c) {
  let open = 0;
  for (const d of m.doors ?? []) {
    const u = doorOpenness(c, d.id);
    d.u = u;
    const D = d.D, V = doorUniform(D, u, m.doorU.uDoor.value[d.k]);
    if (u > 0) open++;
    if (D.type === 'slide') {
      d.pivot.position.set(D.hinge[0] + V.x, 0, D.hinge[2] + V.y);
      d.pivot.rotation.y = 0;
    } else d.pivot.rotation.y = V.z;
  }
  return open;
}
/** Door D at openness u as the shader has it (DOOR_GLSL uDoor): a hinge's (x, z, angle, 0), a slide's (dx, dz, 0, 1). */
export function doorUniform(D, u, V = new THREE.Vector4()) {
  if (D.type === 'slide') return V.set(-D.open * u, D.side * Math.min(1, u * 4) * 0.07, 0, 1);
  return V.set(D.hinge[0], D.hinge[2], doorAngle(D, u), 0);
}
