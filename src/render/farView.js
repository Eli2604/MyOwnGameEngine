import FAR from '../files/rules/farView.json' with { type: 'json' };
import CITY from '../files/rules/cityRules.json' with { type: 'json' };
import { screenSize, REF_PROJECTION } from './lod.js';

/**
 * A world of many places seen from afar (FEAT-318, the region): which places are built and drawn as they are, which
 * only as their far rung, and what that costs. Plain numbers only (no three.js), so a node test can plan the start
 * view's load and draw list as the page does. Its numbers: src/files/rules/farView.json.
 *
 *   farGroup(zone)                 whether a place's group is drawn so (rules `groups`)
 *   placeRadius(zone)              its radius for its size on the screen (render/scenery.js place's)
 *   placePx(offset, size, cam, proj, bias)   that radius on the screen (px) from the camera (the place's frame offset)
 *   farPlan(zones, current, cam, opts)       each other place in the open: { name, px, build, far }
 *   farRung(zone)                  the far rung's boxes: the ground (and a coast's sea) and the buildings; with the
 *                                  zone's proxy.field, the ground its heightfield instead (boxes.field; WP-ISLANDS2);
 *                                  with its proxy.houses, its houses' walls (boxes) and gabled roofs (shape 'gable';
 *                                  WP-ISLANDS3: an island group's far settlements)
 *   farField(field, sx, sz)        that heightfield read: { nx, nz, sx, sz, y (m), ci, palette }
 *   farCost(boxes)                 its draws and triangles (one instanced mesh of boxes, and its heightfield's mesh)
 *   placeSwitch(...)               whether the camera's target may make another place the one that runs
 *   vehicleFar(distance) / boardFar(distance)   a train drawn plain, a departure board hidden
 *   placeLands(zones, current)     each place's land (and sea) height in the frame of `current` (WP-REGION2)
 *   landAt(lands, x, z, mode)      the ground (a sea vehicle's water) of the place at (x, z), or null
 *   otherFar(distance)             a vehicle in another place: 'hide', 'plain' or null (drawn as near ones are)
 *   groundNear(distance)           near enough to stand on the other place's own ground when it is built
 */
export const FAR_VIEW = FAR;

/** Whether a place (a zone of a world of places) is drawn from afar as its far rung (its group listed). */
export const farGroup = (zone) => !!zone?.group && FAR.groups.includes(zone.group);

/** Its radius for its size on the screen: half its diagonal (a flat place: mostly its footprint). */
export const placeRadius = (zone) => {
  const [sx, sy, sz] = zone.world.size;
  return 0.5 * Math.hypot(sx, sz, sy * 0.5);
};

/** A place's radius on the screen (px), its box at `offset` (in the frame the camera `cam` is in). */
export function placePx(offset, size, cam, proj = REF_PROJECTION, bias = 1) {
  const [sx, sy, sz] = size;
  const r = 0.5 * Math.hypot(sx, sz, sy * 0.5);
  const d = Math.hypot(offset[0] + sx / 2 - cam[0], offset[1] + sy * 0.3 - cam[1], offset[2] + sz / 2 - cam[2]);
  return screenSize(r, d, proj, bias);
}

/** A place's origin in the world of places (a building's inside: none, it is not drawn from afar). */
const originOf = (z) => (z?.interior ? null : z?.origin ?? null);

/** The distance from a point to a box [min, min + size] (0 inside it). */
export function boxGap(p, min, size) {
  return Math.hypot(...[0, 1, 2].map((k) => Math.max(0, min[k] - p[k], p[k] - (min[k] + size[k]))));
}

/**
 * The plan for the places of a world seen from the camera (`cam` in the frame of the place `current`): for each other
 * place in the open, its size on the screen (`px`), the camera's distance to its box (`gap`) and whether it is built
 * ahead (`build`: within buildNear, or already built (`built` names those) and not yet beyond dropFar) or drawn as its
 * far rung only. Places not of a far group (`far` false) keep the old rule: built from 36 px (main.js updateProxies).
 * Nearest first.
 */
export function farPlan(zones, current, cam, { proj = REF_PROJECTION, bias = 1, built = null } = {}) {
  const here = originOf(zones?.[current]);
  if (!here || !cam) return [];
  const out = [];
  for (const [name, z] of Object.entries(zones)) {
    const o = originOf(z);
    if (!o || name === current) continue;
    const offset = o.map((v, k) => v - here[k]);
    const px = placePx(offset, z.world.size, cam, proj, bias);
    const gap = boxGap(cam, offset, z.world.size);
    const far = farGroup(z);
    const has = built?.has?.(name) ?? false;
    const build = far ? gap <= FAR.buildNear || (has && gap <= FAR.dropFar) : px > 36;
    out.push({ name, offset, px, gap, build, far });
  }
  return out.sort((a, b) => a.gap - b.gap);
}

/** A seed's pick of a list. */
const pick = (list, seed) => list[Math.abs(Math.round(seed ?? 0)) % list.length];

/**
 * The far rung of a place, in its own frame: boxes { x, y, z, w, h, d, rot (rad about y), color '#rrggbb' } (x, z the
 * box's middle, y its foot): the ground a plate at its land (a coast: its land strip and its sea), its buildings as
 * boxes their height in their walls' colour, a darker band for their roofs.
 */
export function farRung(zone) {
  const R = FAR.farRung;
  const [sx, , sz] = zone.world.size;
  const hint = zone.proxy ?? {};
  // (its land: its terrain's base and one voxel over it, as the place's own ground stands)
  const land = landOf(zone);
  const out = [];
  const field = hint.field ? farField(hint.field, sx, sz) : null;
  if (field) {
    // (its land a heightfield, WP-ISLANDS2: an island group's place, its hills seen from afar; the sea a plate just
    // under the sea's level over its bed, under the sea drawn round the place you are in)
    out.field = field;
    if (hint.field.sea != null) out.push({ x: sx / 2, y: hint.field.sea - R.fieldSea - R.plateH, z: sz / 2, w: sx, h: R.plateH, d: sz, rot: 0, color: R.sea });
  } else if (hint.sea != null) {
    // (a coast: its land along its inland (north) edge, the sea beyond it at its level)
    const L = Math.min(sz, R.coastLand);
    out.push({ x: sx / 2, y: hint.sea, z: sz / 2 + L / 2, w: sx, h: R.plateH, d: sz - L, rot: 0, color: R.sea });
    out.push({ x: sx / 2, y: hint.sea, z: L / 2, w: sx, h: Math.max(R.plateH, land - hint.sea), d: L, rot: 0, color: hint.color ?? '#777777' });
  } else out.push({ x: sx / 2, y: land - R.plateH, z: sz / 2, w: sx, h: R.plateH, d: sz, rot: 0, color: hint.color ?? '#777777' });
  for (const o of zone.objects ?? []) {
    if (o.type !== 'cityBuilding') continue;
    const P = o.params ?? {};
    const h = Math.max(R.minFloors, P.floors ?? 1) * (P.floorH ?? CITY.floorH ?? 3);
    const walls = CITY.walls?.[P.kind]?.[1] ?? ['#9a9a9a'];
    const rot = ((o.rotation ?? 0) * Math.PI) / 180;
    const y = o.y ?? land;
    out.push({ x: o.x, y, z: o.z, w: P.width ?? 8, h: h * (1 - R.roof), d: P.depth ?? 8, rot, color: pick(walls, P.seed) });
    out.push({ x: o.x, y: y + h * (1 - R.roof), z: o.z, w: P.width ?? 8, h: h * R.roof, d: P.depth ?? 8, rot, color: shade(pick(walls, P.seed), 0.6) });
  }
  // (an island group's houses at the far LOD, WP-ISLANDS3: [x, z, w, d, yaw°, wallH, roofH, y, wall, roof] each, its walls
  // a box, its roof a gable over it, the ridge along its width)
  const H = hint.houses;
  for (const q of H?.b ?? []) {
    const [x, z, w, d, yaw, wh, rh, y, wi, ri] = q;
    const rot = ((yaw ?? 0) * Math.PI) / 180;
    out.push({ x, y, z, w, h: wh, d, rot, color: H.walls?.[wi] ?? '#c8c0b0' });
    if (rh > 0) out.push({ x, y: y + wh, z, w, h: rh, d, rot, color: H.roofs?.[ri] ?? '#7a4a3a', shape: 'gable' });
  }
  return out;
}

/** Run-length text ("v*n" runs, comma separated: world/gen/terrain/terrainLayer.js encodeRle's) back into n whole numbers. */
function runs(t, n) {
  const a = new Int32Array(n);
  let i = 0;
  for (const tok of String(t ?? '').split(',')) {
    if (!tok || i >= n) continue;
    const star = tok.indexOf('*');
    const v = +(star < 0 ? tok : tok.slice(0, star)), c = star < 0 ? 1 : +tok.slice(star + 1);
    if (!Number.isFinite(v) || !(c > 0)) continue;
    a.fill(v, i, Math.min(n, i + c));
    i += c;
  }
  return a;
}

/**
 * A far rung's heightfield (a zone's proxy.field: { nx, nz, y (dm, run-length), c (palette indices, run-length),
 * palette, sea }) over the place's box sx × sz: { nx, nz, sx, sz, y: Float32Array (m, in the place's frame), ci, palette }.
 */
export function farField(F, sx, sz) {
  const nx = Math.max(2, F.nx | 0), nz = Math.max(2, F.nz | 0), n = nx * nz;
  const dm = runs(F.y, n);
  const y = new Float32Array(n);
  for (let c = 0; c < n; c++) y[c] = dm[c] / 10;
  return { nx, nz, sx, sz, y, ci: runs(F.c, n), palette: F.palette?.length ? F.palette : ['#777777'] };
}

/** A place's land in its own frame: its terrain's base and one voxel over it, as the place's own ground stands. */
function landOf(zone) {
  const ter = (zone.objects ?? []).find((o) => o.type === 'terrain')?.params;
  return ter?.base != null ? ter.base + (zone.world.h ?? 1) : zone.proxy?.height ?? 2;
}

/**
 * The land (and a coast's sea) of a world's places in the open, in the frame of the place `current` (FEAT-272,
 * WP-REGION2: a vehicle of the service in another place drawn on that place's ground, not on the ground at this
 * place's nearest edge): [{ name, min: [x, z], max: [x, z], land, sea (null: none) }], heights in current's frame.
 */
export function placeLands(zones, current) {
  const here = originOf(zones?.[current]);
  if (!here) return [];
  const out = [];
  for (const [name, z] of Object.entries(zones)) {
    const o = originOf(z);
    if (!o || z.indoor || !z.world?.size) continue;
    const d = o.map((v, k) => v - here[k]);
    const sea = z.proxy?.sea;
    out.push({ name, min: [d[0], d[2]], max: [d[0] + z.world.size[0], d[2] + z.world.size[2]], land: landOf(z) + d[1], sea: sea != null ? sea + d[1] : null });
  }
  return out;
}

/** The ground at (x, z) of the place it is in (placeLands; a sea vehicle: its water where it has one), or null. */
export function landAt(lands, x, z, mode = 'road') {
  for (const P of lands ?? []) {
    if (x < P.min[0] || z < P.min[1] || x > P.max[0] || z > P.max[1]) continue;
    return mode === 'sea' && P.sea != null ? P.sea : P.land;
  }
  return null;
}

/** A vehicle in another place this far from the camera: not drawn ('hide'), a plain body ('plain'), else null. */
export const otherFar = (d) => (d > FAR.vehicles.otherHide ? 'hide' : d > FAR.vehicles.otherPlain ? 'plain' : null);
/** A vehicle in another place this near the camera stands on that place's own ground (when it is built). */
export const groundNear = (d) => d <= FAR.vehicles.groundNear;

/** A colour '#rrggbb' darker by k (0..1: its share kept). */
function shade(hex, k) {
  const n = parseInt(String(hex).slice(1), 16);
  const c = (s) => Math.round(((n >> s) & 255) * k);
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

/**
 * A far rung's cost: one instanced mesh of boxes (one draw; 12 triangles a box), one of gables (a house's roof,
 * WP-ISLANDS3: one draw; 8 triangles a gable), and its heightfield's mesh (one draw).
 */
export const farCost = (boxes) => {
  const F = boxes.field;
  const gables = boxes.filter((b) => b.shape === 'gable').length, plain = boxes.length - gables;
  return { draws: (plain ? 1 : 0) + (gables ? 1 : 0) + (F ? 1 : 0), triangles: plain * 12 + gables * 8 + (F ? 2 * (F.nx - 1) * (F.nz - 1) : 0) };
};

/**
 * Whether the place under the camera's target (`to`, its box distance from the target `dTarget`, from the camera
 * `dCam`) may become the one that runs: within switchNear of the camera, and built (or being of no far group).
 */
export function placeSwitch({ dCam, built, far }) {
  if (!far) return true;
  return dCam <= FAR.switchNear && !!built;
}

/** A train this far from the camera is drawn as a plain body (not its cars' models). */
export const vehicleFar = (d) => d > FAR.vehicles.modelFar;
/** A departure board this far from the camera is hidden (and not painted). */
export const boardFar = (d) => d > FAR.vehicles.boardFar;

/**
 * The boxes of a world's places in the open, in the frame of the place `current` (its group's and itself): the
 * boxes main.js updatePlaces hands render/places.js placeNear (there from its overlay's list). A place without an origin (below deck, the catacombs) none.
 */
export function placeBoxes(zones, current) {
  const here = originOf(zones?.[current]);
  if (!here) return [];
  const group = zones[current].group;
  return Object.entries(zones)
    .filter(([name, z]) => originOf(z) && (name === current || (group && z.group === group)))
    .map(([name, z]) => {
      const min = z.origin.map((v, k) => v - here[k]);
      return { name, active: name === current, min, max: min.map((v, k) => v + z.world.size[k]) };
    });
}

/**
 * The view kept as another place takes over (main.js activateZone keepView): the camera and the point it orbits
 * ([x, y, z] in the old place's frame) moved together into the new place's frame (its origin `to`, the old one's
 * `from`): the same spot, looking at the same point. FEAT-318: the orbit's point had been put along the view at the
 * depth of the new place's middle, a metre ahead of the camera when that middle was behind it.
 */
export function keptView(camera, target, from, to) {
  const d = from.map((v, k) => v - to[k]);
  return { camera: camera.map((v, k) => v + d[k]), target: target.map((v, k) => v + d[k]) };
}
