/**
 * Shared builders for the kit objects (objects/kit/): one painted region per piece, so
 * saveDesign (objects/library.js) turns each region into a piece (objects/pieces.js) with
 * its material, physics and tags. The same helpers the plain examples use
 * (objects/examples.js), plus spheres, cones, capsules, tori and quarter-turn rotations.
 * Pure data: three.js only inside objects/design.js's primitive().
 */
import { primitive, transformMesh, mergeMeshes } from '../design.js';

/** Column-major scale + translate (as below), then optional rotations: T · Rx · Ry · Rz · S. */
const mul = (a, b) => {
  const c = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++)
    for (let k = 0; k < 4; k++) c[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
  return c;
};
const S = (x, y, z, tx = 0, ty = 0, tz = 0) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, tx, ty, tz, 1];
const rotX = (a) => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const rotY = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
const rotZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** The matrix for one piece: size sx,sy,sz at tx,ty,tz, turned by rot [rx, ry, rz] (radians). */
export function pieceMatrix(sx, sy, sz, tx, ty, tz, rot = null) {
  const sc = S(sx, sy, sz);
  if (!rot) return S(sx, sy, sz, tx, ty, tz);
  const R = mul(rotX(rot[0] ?? 0), mul(rotY(rot[1] ?? 0), rotZ(rot[2] ?? 0)));
  const T = S(1, 1, 1, tx, ty, tz);
  return mul(T, mul(R, sc));
}

export const paint = (m, region) => ((m.regions = [region]), m);
export const mergeAll = (ms) => ms.reduce((a, b) => mergeMeshes(a, b));

const piece = (kind, name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'body' }, rot = null, detail = 0.25) =>
  paint(transformMesh(primitive(kind, { size: 1, detail }), pieceMatrix(sx, sy, sz, tx, ty, tz, rot)), { name, color, material, phys });

/** A box piece: size x,y,z at tx,ty,tz. */
export const pbox = (name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, detail) => piece('box', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, detail);
/** A cylinder piece (axis y). */
export const pcyl = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'metal part' }, rot = null, detail = 0.3) => piece('cylinder', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, detail);
/** A sphere piece. */
export const psph = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'body' }, rot = null) => piece('sphere', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, 0.3);
/** A cone piece (point up +y). */
export const pcone = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'body' }, rot = null) => piece('cone', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, 0.3);
/** A capsule piece (axis y). */
export const pcaps = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'body' }, rot = null) => piece('capsule', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, 0.3);
/** A torus piece (its ring in the xy plane). */
export const ptorus = (name, sx, sy, sz, tx, ty, tz, color, material, phys = { role: 'metal part' }, rot = null) => piece('torus', name, sx, sy, sz, tx, ty, tz, color, material, phys, rot, 0.3);

/* Common physics (objects/partPhysics.js roles). */
export const BLADE = { role: 'metal part', hit: 'armour' };
export const METAL = { role: 'metal part', hit: 'armour' };
export const GRIP = { role: 'handle', hit: 'normal' };
export const WOODPART = { role: 'body', hit: 'weak' };
export const ARMOUR = { role: 'armour', hit: 'armour' };
export const CLOTH = { role: 'body', body: 'cloth', wind: 'flutter', stiffness: 0.4, hit: 'weak' };
export const CLOTHSTILL = { role: 'body', body: 'cloth', wind: 'none', stiffness: 0.6, hit: 'weak' };
export const GLASS = { role: 'glass', hit: 'weak' };

export const STEEL = '#9aa0a6';
export const DARKSTEEL = '#3a3d42';
export const BRASS = '#c9a24a';
export const WOOD = '#7a4a28';
export const DARKWOOD = '#4a3220';
