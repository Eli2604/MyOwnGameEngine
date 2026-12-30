/**
 * The frigates of the intro movie (library/models/frigate.json; her layout src/vehicles/ship/frigateLayout.js, drawn by render/frigate.js)
 * as objects of the 📦 Objects library, their moving parts named and rigged on pivots (objects/rigFit.js 'pivots'):
 * one frigate, her flags her looks: the Spanish (her default), the British, the French, the Dutch and the pirates' (nations.js).
 *
 * Baked from the code that builds her, lighter than the drawing (some 9 000 triangles to its 375 000):
 *  - her hull lofted on the layout's half-breadths (render/frigateHull.js hullPoint), banded as she is painted:
 *    copper under the waterline, the black wales, the ochre strake along the gun deck's ports, the bulwarks; her
 *    transom; her decks (the layout's outlines: the upper deck, the quarterdeck, the forecastle, the gangways);
 *  - her masts, tops, bowsprit and jib boom; her yards (each mast's: one part, braced round together); her sails as
 *    the drawing sets them (render/frigate.js sailGrid: their belly), a mast's square sails one part, the staysails
 *    and jibs another, the spanker with the gaff and boom; her ensign and pennant (a part each, its cloth's uv: the flag a texture);
 *  - her guns (36: each barrel on its trunnions) on their carriages, the rudder and tiller, the double wheel, the
 *    capstan with its bars, the launch on the booms.
 *
 * Her rig: the body, and a pivot each for the rudder (about its stock), the wheel, the capstan, each mast's yards and
 * square sails (braced about the mast), the gaff and boom with the spanker and the ensign (swung about the mizzen),
 * and each gun's barrel (elevated about its trunnions). Her parts' physics (objects/partPhysics.js): a vehicle; the
 * hull its body, the masts and yards masts, the sails sails, the flags flags.
 *
 *   shipMesh({ nation: 'spain' | 'pirates' | …, flags? }) → { mesh, rig } (both base-centred: her keel on y = 0);
 *                       flags: { Ensign, Pennant } images ({ name, mime, data }) the parts' own maps
 *   flagImage(nation, 'ensign' | 'pennant') → { w, h, rgba } (rows from the top: the hoist at the left)
 *   frigateObject() → { mesh, rig, looks, files, lines, sails }: the library's frigate, a look a flag ('ships/ships/frigate#britain'),
 *                       each look's flags a PNG file of it (flag-<nation>-ensign.png, …); her default's in her .glb too
 *   frigateRigging(mesh, offset) → { lines, sails } (WP-OBJCABLE: her rigging as the object's own lines, models/objectLines.js):
 *                       her standing rigging (every mast's shrouds, futtock shrouds, backstays and stays; the bowsprit's
 *                       bobstays and shrouds) from her layout, each end tied to the part it is on (the mesh's nearest
 *                       region); the fore mast's three square sails as cloth laced to their yards (they stand for her mesh's
 *                       "Fore sails"), their clews held by their sheets
 */
import * as THREE from 'three';
import { frigateLayout, railY, sternX, stemX, KEEL_Y, DECK_Y } from '../vehicles/ship/frigateLayout.js';
import { hullPoint } from '../render/frigateHull.js';
import { NATIONS } from '../ai/nations.js';
import { MeshBuild, bar, block, hexOf, centreOnBase } from './meshBuild.js';
import { nearestRegion } from '../models/objectLines.js';

/** The flags' images' sizes (px): the ensign 3.6 by 2.4 m, the pennant 9 by 0.4 m. */
const FLAG_PX = { ensign: [96, 64], pennant: [128, 8] };
export const FLAG_LOOKS = ['spain', 'britain', 'france', 'netherlands', 'pirates'];

/** A flag as an image of the nation's colours (nations.js: u from the hoist, v down from the top). */
export function flagImage(nation, which = 'ensign') {
  const N = NATIONS[nation] ?? NATIONS.spain;
  const [w, h] = FLAG_PX[which];
  const f = which === 'pennant' ? N.pennant : N.ensign;
  const rgba = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = f((i + 0.5) / w, (j + 0.5) / h);
      // (its colours as the drawing's, sRGB)
      for (let k = 0; k < 3; k++) rgba[(j * w + i) * 4 + k] = Math.round(Math.min(1, Math.max(0, c[k])) * 255);
      rgba[(j * w + i) * 4 + 3] = 255;
    }
  return { w, h, rgba };
}
const flagFile = (nation, which) => `flag-${nation}-${which}.png`;

/**
 * The library's frigate: one hull and rig, her flags her looks (FEAT-200's '<id>#<variant>', render/importedModels.js):
 * each look's ensign and pennant a PNG of the object; her default (Spain) drawn in her .glb as well.
 */
export async function frigateObject() {
  const { encodePng } = await import('./materialLayers.js');
  const files = [], variants = {};
  for (const n of FLAG_LOOKS) {
    const maps = {}, colors = {};
    for (const [part, which] of [['Ensign', 'ensign'], ['Pennant', 'pennant']]) {
      const I = flagImage(n, which);
      const name = flagFile(n, which);
      files.push({ name, mime: 'image/png', data: await encodePng(I.rgba, I.w, I.h) });
      maps[part] = name;
      const F = which === 'pennant' ? NATIONS[n].pennant : NATIONS[n].ensign;
      colors[part] = hexOf(F(0.5, 0.5));
    }
    variants[n] = { name: NATIONS[n].name, nation: n, maps, colors };
  }
  const img = (part) => files.find((f) => f.name === variants.spain.maps[part]);
  const B = shipMesh({ nation: 'spain', flags: { Ensign: img('Ensign'), Pennant: img('Pennant') } });
  const looks = { default: 'spain', note: 'Her flags (src/ai/nations.js): a look each, its ensign and pennant the parts\' maps (files of hers); \'ships/ships/frigate#<look>\' places her under it.', variants };
  return { ...B, looks, files, ...frigateRigging(B.mesh, B.offset) };
}

/** Her standing rigging's kinds as the object's line kinds (models/objectLines.js OBJ_LINE_KINDS). */
const RIG_KIND = { shroud: 'shroud', futtock: 'shroud', bowspritShroud: 'shroud', backstay: 'stay', stay: 'stay', bobstay: 'stay' };
/** Her sails made cloth (the fore mast's square sails: her mesh's "Fore sails" part). */
export const CLOTH_SAILS = ['foreCourse', 'foreTopsail', 'foreTopgallant'];
const words = (id) => String(id).replace(/\./g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/**
 * Her rigging as the object's own lines and sails (WP-OBJCABLE, FEAT-450): each line's points from her layout moved
 * into the object's frame (offset: shipMesh's), each tied to its part: the piece of the mesh's nearest region
 * ('piece-<region>', objects/pieces.js defaultPieces). → { lines, sails }.
 */
export function frigateRigging(mesh, offset) {
  const L = frigateLayout();
  const mv = (p) => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]].map((v) => Math.round(v * 1e4) / 1e4);
  const partAt = (p) => {
    const r = nearestRegion(mesh, p).region;
    return r == null ? null : `piece-${r}`;
  };
  const sails = [];
  for (const id of CLOTH_SAILS) {
    const S = L.sails.find((q) => q.id === id);
    if (!S) continue;
    const C = Object.fromEntries(['headL', 'headR', 'footL', 'footR'].map((c) => [c, mv(S.corners[c])]));
    const head = C.headL.map((v, k) => (v + C.headR[k]) / 2);
    sails.push({ id, name: words(id), part: partAt([head[0] - 0.12, head[1] + 0.15, head[2]]), corners: C, replaces: ['Fore sails'] });
  }
  const lines = [];
  for (const R of L.rigging) {
    const kind = RIG_KIND[R.kind];
    if (!kind) continue;
    const pts = [R.from, ...(R.via ?? []), R.to].map(mv);
    lines.push({ id: R.id, name: words(R.id), kind, nodes: pts.map((at) => ({ part: partAt(at), at })) });
  }
  // (the cloth sails' sheets: from each clew, through their leads, to the pin they are belayed to)
  for (const R of L.rigging) {
    if (R.kind !== 'sheet' || !CLOTH_SAILS.includes(R.sail)) continue;
    const corner = R.side === 'starboard' ? 'footR' : 'footL';
    const S = sails.find((q) => q.id === R.sail);
    const pts = [...(R.via ?? []), R.to].map(mv);
    lines.push({ id: R.id, name: words(R.id), kind: 'sheet', nodes: [{ sail: R.sail, corner, at: S.corners[corner] }, ...pts.map((at) => ({ part: partAt(at), at }))] });
  }
  return { lines, sails };
}

const MAST_NAME = { fore: 'Fore', main: 'Main', mizzen: 'Mizzen' };

/**
 * A sail's rest shape as the drawing sets it (render/frigate.js buildSails, the same sums: its corners, its belly full
 * forward for a square sail and to port for a fore-and-aft one, a course's foot cut up in a curve): { nu, nv, rest }.
 */
export function sailGrid(S, nu = S.kind === 'square' ? 8 : 6, nv = S.kind === 'square' ? 7 : 6) {
  const square = S.kind === 'square';
  const C = S.corners;
  const V3 = (a) => new THREE.Vector3(...a);
  const [a, b, c, d] = square ? [V3(C.headL), V3(C.headR), V3(C.footL), V3(C.footR)] : S.shape === 'triangle' ? [V3(C.head), V3(C.head), V3(C.tack), V3(C.clew)] : [V3(C.throat), V3(C.peak), V3(C.tack), V3(C.clew)];
  const width = Math.max(a.distanceTo(b), c.distanceTo(d));
  const height = Math.max(a.distanceTo(c), b.distanceTo(d));
  const n = square ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const depth = square ? 0.085 * width : 0.07 * Math.max(width, height);
  const rest = new Float32Array(nu * nv * 3);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1), v = j / (nv - 1);
      const p = a.clone().lerp(b, u).lerp(c.clone().lerp(d, u), v);
      p.addScaledVector(n, depth * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12)));
      if (square) p.y += (S.below ? 0.25 : 0.6) * Math.sin(Math.PI * u) * v * v;
      rest.set([p.x, p.y, p.z], (j * nu + i) * 3);
    }
  return { nu, nv, rest };
}

/** A frigate baked: { mesh, rig } (see above). */
export function shipMesh({ nation = 'spain', flags = null } = {}) {
  const L = frigateLayout();
  const N = NATIONS[nation] ?? NATIONS.spain;
  const M = new MeshBuild();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const phys = (role) => ({ phys: { role } });
  const COPPER = M.region('Copper sheathing', '#c7764d', 'copper', phys('armour'));
  const BLACK = M.region('Hull: wales and upper works', '#24211e', 'oak', phys('body'));
  const OCHRE = M.region('Hull: ochre strake', '#efab4c', 'oak', phys('body'));
  const BULWARK = M.region('Bulwarks', '#b3803d', 'oak', phys('body'));
  const STERN = M.region('Stern (transom)', '#2b4579', 'oak', phys('body'));
  const DECKS = M.region('Decks', '#c9b08a', 'wood', phys('body'));
  const MASTS = M.region('Masts and bowsprit', '#b48d5c', 'pine', phys('mast'));

  // ---- her hull: each side a grid of stations by heights (the paint's bands seams of it), the transom, the keel's seam
  const levels = [KEEL_Y, -4.2, -3, -1.8, -0.7, 0.15, 1.2, 2.1, 3.05, 4.3, 5.5, 9];
  const xs = Array.from({ length: 41 }, (_, i) => -23.8 + (i * (23.4 + 23.8)) / 40);
  const band = (y) => (y < 0.15 ? COPPER : y < 1.2 ? BLACK : y < 3.05 ? OCHRE : y < 5.5 ? BLACK : BULWARK);
  const grid = (s) => xs.map((x) => levels.map((l) => hullPoint(x, Math.min(l, railY(Math.min(Math.max(x, sternX(l)), stemX(l)))), s)));
  const G = { port: grid(1), starboard: grid(-1) };
  for (const [side, rows] of Object.entries(G)) {
    const pos = [], idx = [];
    const nc = levels.length;
    for (const row of rows) for (const p of row) pos.push(...p);
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < nc - 1; j++) {
        const a = i * nc + j, b = (i + 1) * nc + j, c = (i + 1) * nc + j + 1, d = i * nc + j + 1;
        if (side === 'port') idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    M.triangles(pos, idx, (t, a, b, c) => band((pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3));
  }
  // (the two sides joined at her ends: the transom aft, the stem forward; and along her keel)
  const join = (pa, pb, region, flip) => {
    const pos = [...pa.flat(), ...pb.flat()], idx = [], n = pa.length;
    for (let j = 0; j < n - 1; j++) flip ? idx.push(j, n + j + 1, n + j, j, j + 1, n + j + 1) : idx.push(j, n + j, n + j + 1, j, n + j + 1, j + 1);
    M.triangles(pos, idx, region);
  };
  join(G.port[0], G.starboard[0], STERN, false);
  join(G.port.at(-1), G.starboard.at(-1), BLACK, true);
  join(G.port.map((r) => r[0]), G.starboard.map((r) => r[0]), COPPER, true);
  // her decks (the layout's outlines; the gun deck is inside her)
  for (const d of L.decks) {
    if (d.id === 'gun') continue;
    const contour = d.outline.map(([x, z]) => new THREE.Vector2(x, z));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const pos = d.outline.flatMap(([x, z]) => [x, d.y + 0.02, z]);
    const idx = [];
    for (const [a, b, c] of faces) {
      // (facing up)
      const ux = pos[b * 3] - pos[a * 3], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      if (uz * vx - ux * vz > 0) idx.push(a, b, c);
      else idx.push(a, c, b);
    }
    M.triangles(pos, idx, DECKS);
  }

  // ---- her masts, tops, bowsprit and jib boom (still)
  for (const m of L.masts) {
    for (const p of m.parts) M.geometry(bar(p.a, p.b, p.r0, p.r1, 8), MASTS);
    for (const T of m.tops) M.geometry(block([T.length, T.kind === 'top' ? 0.18 : 0.12, T.width], T.centre), MASTS);
  }
  for (const id of ['bowsprit', 'jibBoom']) M.geometry(bar(L.spars[id].a, L.spars[id].b, L.spars[id].r0, L.spars[id].r1, 8), MASTS);

  // ---- her yards and sails (each mast's square ones one part each: braced round about the mast together)
  const CANVAS = '#ece3cc';
  const yardsOf = {}, sailsOf = {};
  for (const m of L.masts) {
    yardsOf[m.id] = M.region(`${MAST_NAME[m.id]} yards`, '#a9824f', 'pine', phys('mast'));
    sailsOf[m.id] = M.region(`${MAST_NAME[m.id]} sails`, CANVAS, 'cotton', phys('sail'));
  }
  for (const Y of Object.values(L.yards)) {
    const [x, y] = Y.at;
    for (const s of [1, -1]) M.geometry(bar([x, y, 0], [x, y, (s * Y.length) / 2], Y.radius, Y.radius * 0.55, 8, false), yardsOf[Y.mast]);
  }
  const STAYSAILS = M.region('Staysails and jibs', CANVAS, 'cotton', phys('sail'));
  const SPANKER = M.region('Spanker', CANVAS, 'cotton', phys('sail'));
  const GAFF = M.region('Gaff and boom', '#a9824f', 'pine', phys('mast'));
  for (const id of ['gaff', 'boom']) M.geometry(bar(L.spars[id].a, L.spars[id].b, L.spars[id].r0, L.spars[id].r1, 8), GAFF);
  // (a square sail is a thin closed slab of cloth, its two faces and its edges: what a row of cells along her
  // length crosses goes in and out of it, so her voxels are the sail and not the air between two of them:
  // models/meshTools.js voxelizeTriangles fills between crossings; a fore-and-aft sail lies along the rows)
  for (const S of L.sails) {
    const g = sailGrid(S);
    const square = S.kind === 'square';
    const n = g.nu * g.nv;
    const pos = Array.from(g.rest), idx = [];
    if (square) for (let k = 0; k < n; k++) pos.push(g.rest[k * 3] - 0.06, g.rest[k * 3 + 1], g.rest[k * 3 + 2]);
    for (let j = 0; j < g.nv - 1; j++)
      for (let i = 0; i < g.nu - 1; i++) {
        const q = j * g.nu + i;
        idx.push(q, q + g.nu, q + 1, q + 1, q + g.nu, q + g.nu + 1);
        if (square) idx.push(n + q, n + q + 1, n + q + g.nu, n + q + 1, n + q + g.nu + 1, n + q + g.nu);
      }
    if (square) {
      const rim = [];
      for (let i = 0; i < g.nu; i++) rim.push(i);
      for (let j = 1; j < g.nv; j++) rim.push(j * g.nu + g.nu - 1);
      for (let i = g.nu - 2; i >= 0; i--) rim.push((g.nv - 1) * g.nu + i);
      for (let j = g.nv - 2; j > 0; j--) rim.push(j * g.nu);
      rim.forEach((a, k) => {
        const b = rim[(k + 1) % rim.length];
        idx.push(a, n + a, b, b, n + a, n + b);
      });
    }
    M.triangles(pos, idx, square ? sailsOf[S.mast] : S.id === 'spanker' ? SPANKER : STAYSAILS);
  }
  // her ensign at the gaff's peak (streaming aft), her pennant from the main topgallant's truck: a part each, its cloth's
  // uv the flag's (u from the hoist, v up), its look's image its map (frigateObject); without one, its middle's colour
  const flag = (anchor, w, h, nu, nv, colour, name) => {
    const pos = [], idx = [], uv = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        pos.push(anchor[0] - (i / nu) * w, anchor[1] - (j / nv) * h, anchor[2] + 0.12 * Math.sin((i / nu) * 3));
        uv.push(i / nu, 1 - j / nv);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = j * (nu + 1) + i;
        idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1);
      }
    const map = flags?.[name] ?? null;
    M.triangles(pos, idx, M.region(name, hexOf(colour(0.5, 0.5)), 'fabric', { ...phys('flag'), ...(map ? { map } : {}) }), uv);
  };
  const peak = L.spars.gaff.b;
  flag([peak[0] - 0.1, peak[1] - 0.15, 0], 3.6, 2.4, 24, 16, N.ensign, 'Ensign');
  const mm = L.masts.find((m) => m.id === 'main');
  flag([mm.x - 0.15, mm.parts[2].b[1] - 0.25, 0], 9, 0.4, 16, 1, N.pennant, 'Pennant');

  // ---- her guns: each barrel on its trunnions (a pivot each), its carriage under it
  const GUNS = M.region('Guns', '#2a2b2d', 'steel', phys('metal part'));
  const CARRIAGES = M.region('Gun carriages', '#8a3a24', 'oak');
  const pivots = [];
  for (const g of L.guns) {
    const big = g.level === 'gun';
    const dir = V(...g.muzzle).sub(V(...g.breech)).normalize();
    M.geometry(bar(g.breech, g.muzzle, big ? 0.21 : 0.16, big ? 0.15 : 0.11, 8), GUNS);
    const len = V(...g.muzzle).distanceTo(V(...g.breech));
    const c = V(...g.breech).addScaledVector(dir, 0.32 * len);
    M.geometry(block([big ? 0.9 : 0.75, 0.5, big ? 1.5 : 1.2], [c.x, g.at[1] + 0.27, c.z], new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(dir.x, 0, dir.z).normalize())), CARRIAGES);
    // (its trunnions a third of the way from the breech; turned about them by the right hand, + raises the muzzle)
    const tr = V(...g.breech).addScaledVector(dir, 0.4 * len);
    const axis = new THREE.Vector3().crossVectors(dir, V(0, 1, 0)).normalize();
    pivots.push({ name: g.id, label: `Gun ${g.side} ${g.index}${big ? '' : ` (${g.level})`}`, role: 'gun', at: [tr.x, tr.y, tr.z], axis: axis.toArray(), min: -0.12, max: 0.26, parts: ['Guns'] });
  }

  // ---- the rudder and its tiller (about the rudder's stock)
  const RUDDER = M.region('Rudder and tiller', '#3b2c1f', 'oak');
  const [foot, head] = L.rudder.axis.map((p) => V(...p));
  const up = head.clone().sub(foot).normalize();
  const aft = V(-up.y, up.x, 0);
  if (aft.x > 0) aft.negate();
  const blade = new THREE.Matrix4().makeBasis(aft, up, new THREE.Vector3().crossVectors(aft, up));
  const mid = foot.clone().lerp(head, 0.45).addScaledVector(aft, L.rudder.chord / 2);
  M.geometry(block([L.rudder.chord, foot.distanceTo(head) * 0.9, 0.34], [0, 0, 0]).applyMatrix4(blade).translate(mid.x, mid.y, mid.z), RUDDER);
  M.geometry(block([L.tiller.length, 0.18, 0.2], [L.tiller.pivot[0] + L.tiller.length / 2, L.tiller.y, 0]), RUDDER);
  pivots.push({ name: 'rudder', label: 'Rudder', role: 'rudder', at: foot.toArray(), axis: up.toArray(), min: (-L.rudder.maxAngle * Math.PI) / 180, max: (L.rudder.maxAngle * Math.PI) / 180, parts: ['Rudder and tiller'] });

  // ---- the wheel (double, on its drum) and its stand
  const W = L.wheel;
  const WHEEL = M.region('Wheel', '#6b4a2b', 'oak');
  const STAND = M.region('Wheel stand', '#3b2c1f', 'oak');
  const [wx, wy, wz] = W.centre;
  for (const dx of [-0.42, 0.42]) {
    M.geometry(new THREE.TorusGeometry(W.radius, 0.05, 4, 20).rotateY(Math.PI / 2).translate(wx + dx, wy, wz), WHEEL);
    for (let k = 0; k < W.spokes; k++) {
      const a = (k / W.spokes) * 2 * Math.PI;
      M.geometry(bar([wx + dx, wy, wz], [wx + dx, wy + Math.cos(a) * (W.radius + 0.18), wz + Math.sin(a) * (W.radius + 0.18)], 0.03, 0.025, 4), WHEEL);
    }
  }
  M.geometry(bar([wx - 0.5, wy, wz], [wx + 0.5, wy, wz], W.drum.radius, W.drum.radius, 10), WHEEL);
  for (const dx of [-0.55, 0.55]) M.geometry(block([0.12, wy - W.at[1] + 0.2, 0.3], [wx + dx, (wy + W.at[1]) / 2, wz]), STAND);
  pivots.push({ name: 'wheel', label: 'Wheel', role: 'wheel', at: [wx, wy, wz], axis: W.axis, min: -W.turnsLockToLock * Math.PI, max: W.turnsLockToLock * Math.PI, parts: ['Wheel'] });

  // ---- the capstan: its barrel, its head, its bars shipped
  const C = L.capstan;
  const CAP = M.region('Capstan', '#7a5a38', 'oak');
  const [cx, cy, cz] = C.at;
  M.geometry(bar([cx, cy, cz], [cx, C.drum.y0, cz], 0.55, 0.5, 10), CAP);
  M.geometry(bar([cx, C.drum.y0, cz], [cx, C.drum.y1, cz], C.drum.radius, C.drum.radius * 0.9, 10), CAP);
  M.geometry(bar([cx, C.head.y0, cz], [cx, C.head.y1, cz], C.head.radius, C.head.radius, 10), CAP);
  for (let k = 0; k < C.bars; k++) {
    const a = (k / C.bars) * 2 * Math.PI;
    const r0 = C.head.radius * 0.8, r1 = r0 + C.barLength;
    M.geometry(bar([cx + Math.cos(a) * r0, C.head.barY, cz + Math.sin(a) * r0], [cx + Math.cos(a) * r1, C.head.barY, cz + Math.sin(a) * r1], 0.05, 0.04, 4), CAP);
  }
  pivots.push({ name: 'capstan', label: 'Capstan', role: 'capstan', at: [cx, cy, cz], axis: [0, 1, 0], min: -100, max: 100, parts: ['Capstan'] });

  // ---- the launch on the booms
  const B = L.boats[0];
  const BOAT = M.region('Launch (boat)', '#8c6b4a', 'oak', phys('body'));
  {
    const ns = 10, nr = 6, pos = [], idx = [];
    for (let i = 0; i <= ns; i++) {
      const u = i / ns, x = B.at[0] + (u - 0.5) * B.length;
      const hb = (B.beam / 2) * Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), 0.45 + 0.25 * (1 - u));
      for (let j = 0; j <= nr; j++) {
        const a = (j / nr) * Math.PI; // (round from the port gunwale under her keel to the starboard one)
        pos.push(x, B.at[1] - B.depth * Math.sin(a) * (0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 4))), B.at[2] + hb * Math.cos(a));
      }
    }
    for (let i = 0; i < ns; i++)
      for (let j = 0; j < nr; j++) {
        const a = i * (nr + 1) + j, b = a + nr + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    M.triangles(pos, idx, BOAT);
  }

  // ---- the yards braced about their masts, the gaff swung about the mizzen
  for (const m of L.masts) pivots.push({ name: `${m.id}Yards`, label: `${MAST_NAME[m.id]} yards (braced)`, role: 'yard', at: [m.x, 0, 0], axis: [0, 1, 0], min: -0.65, max: 0.65, parts: [`${MAST_NAME[m.id]} yards`, `${MAST_NAME[m.id]} sails`] });
  const miz = L.masts.find((m) => m.id === 'mizzen');
  pivots.push({ name: 'gaff', label: 'Gaff, boom and spanker', role: 'gaff', at: [miz.x, 0, 0], axis: [0, 1, 0], min: -1, max: 1, parts: ['Gaff and boom', 'Spanker', 'Ensign'] });

  const mesh = M.mesh();
  const d = centreOnBase(mesh);
  const mv = (p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]].map((v) => Math.round(v * 1000) / 1000);
  let hi = 0, wx0 = Infinity, wx1 = -Infinity, half = 0;
  for (let i = 0; i < mesh.pos.length; i += 3) (hi = Math.max(hi, mesh.pos[i + 1])), (wx0 = Math.min(wx0, mesh.pos[i])), (wx1 = Math.max(wx1, mesh.pos[i])), (half = Math.max(half, Math.abs(mesh.pos[i + 2])));
  const rig = {
    kind: 'pivots',
    like: 'ship',
    forward: '+x',
    height: Math.round(hi * 100) / 100,
    length: Math.round((wx1 - wx0) * 100) / 100,
    width: Math.round(2 * half * 100) / 100,
    body: mv([0, 0, 0]),
    pivots: pivots.map((q) => ({ ...q, at: mv(q.at), axis: q.axis.map((v) => Math.round(v * 1e5) / 1e5) })),
  };
  return { mesh, rig, offset: d };
}
