import * as THREE from 'three';
import { material } from './pbr.js';
import { CITY_PROP_FILES } from './cityProps.js';
import { fileShape, fileShapesReady, loadFileShapes } from './fileShapes.js';
import { cabinetLive } from '../sim/surveil.js';
import { F_HIDDEN } from '../sim/world.js';
import { patchShader } from './shaderPatch.js';
import { mat } from './materials.js';
import { cullDynamic } from './culling.js';

/**
 * The office building's finishes (library/models/officeBlock.json, the office movie: src/office/), drawn over
 * its voxels: on the 0.25 m grid its walls were blotches of the library's concrete and plaster, a
 * box of voxels. Here, in the building's frame (the prop's place and heading are its):
 *
 *  - outside: precast concrete facade panels with their joints, a dark band at the upper floor's
 *    slab, the window reveals and aluminium cills (the windows' frames and glass are their own:
 *    render/windows.js), the entrance's glazed doors and canopy, the lab door's steel frame; on
 *    the roof a membrane with its laps, an aluminium coping round its edge, the plant room's
 *    louvred cladding, air-conditioning units and vent stacks;
 *  - inside: painted plaster walls with skirtings (the lab and its store white), suspended ceilings
 *    of 600 mm tiles in their grid with light panels in it (lit while their cabinet's power is on:
 *    Cabinet A the offices, Cabinet B the lab, sim/surveil.js), carpet tiles in the offices and the
 *    security room, porcelain in the lobby and the corridor, the lab's epoxy floor, the server
 *    room's raised floor with its perforated tiles, the upper corridor's oak; door frames and the
 *    doors standing open against the wall.
 *
 * The surfaces are tiles (≤ 0.5 m; each kind one instanced mesh, one shader program for all: the
 * library's material with a pattern of its own: joints, grids, skirtings), each tied to the voxel
 * behind it: a voxel blown away or burnt out takes its tile with it (a tile whose voxel in front is
 * solid, under a wall or a heap of rubble, is not drawn either), checked a slice a frame. Each tile
 * is put on the face its voxels really have (the grid's: a wall of the model may come out a voxel
 * thicker, or shifted by one), found by probing them; the faces' rectangles run a little into the
 * walls at their ends, so no seam of the voxels shows in a corner.
 *
 *   const d = new OfficeDress(pr, world);   // pr: the 'officeDress' prop (library/models/officeBlock.json)
 *   d.group; d.update(dt); d.counts         // tiles by kind
 */
const TILE = 0.5;
const OFF = 0.012; // (a tile's lift off the voxels' face)

// the pattern kinds (the shader's uDK)
const K = { plain: 0, facade: 1, wall: 2, ceiling: 3, carpet: 4, porcelain: 5, epoxy: 6, raised: 7, membrane: 8, louvre: 9, wood: 10 };

const DRESS_GLSL = /* glsl */ `
uniform float uDK;
uniform vec4 uDP;
uniform vec3 uDCol;
uniform vec3 uDO;
uniform vec2 uDR;
uniform vec4 uDY;
uniform float uDEmit;
float dLine(float u, float period, float width) {
  float f = abs(fract(u / period + 0.5) - 0.5) * period;
  float fw = max(fwidth(u), 1e-4);
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + fw, f);
}
float dHash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 dressPattern(inout PbrS s, vec3 nw) {
  vec3 d = vPbrP - uDO;
  vec3 lp = vec3(uDR.x * d.x - uDR.y * d.z, d.y, uDR.y * d.x + uDR.x * d.z);
  vec3 ln = vec3(uDR.x * nw.x - uDR.y * nw.z, nw.y, uDR.y * nw.x + uDR.x * nw.z);
  int k = int(uDK + 0.5);
  vec3 em = vec3(0.0);
  float u = abs(ln.x) > 0.5 ? lp.z : lp.x;
  if (k == 1) {
    // precast panels: vertical joints every uDP.x, horizontal every uDP.y from uDP.z; a band at the slab
    float j = max(dLine(u, uDP.x, 0.018), dLine(lp.y - uDP.z, uDP.y, 0.018));
    float band = step(uDP.w, lp.y) * step(lp.y, uDP.w + 0.5);
    s.a *= mix(vec3(1.0), uDCol, band);
    s.a *= 1.0 - 0.62 * j;
    s.r = mix(s.r, 1.0, j);
    s.a *= 1.0 - 0.18 * smoothstep(0.7, 0.0, lp.y); // (splashed dirt along the foot)
  } else if (k == 2) {
    // painted plaster: emulsion over it evens its colour out and fills its pores (the scan's
    // trowel marks and specks, magnified at this scale, read as a rough stucco); a skirting at the
    // foot (uDY: the floors' tops)
    s.a = mix(s.a, uPbrBase[int(uPbrLayer + 0.5)] * uPbrTint, 0.8);
    s.n = normalize(mix(s.n, nw, 0.75));
    float fy = lp.y < uDY.y - 0.3 ? uDY.x : uDY.y;
    float sk = step(lp.y - fy, 0.1);
    s.a = mix(s.a, uDCol, sk);
    s.r = mix(s.r, 0.45, sk);
  } else if (k == 3) {
    // a suspended ceiling: 600 mm tiles in a white grid, a light panel (1.2 x 0.6) in some
    float g = max(dLine(lp.x + 0.3, 0.6, 0.026), dLine(lp.z + 0.3, 0.6, 0.026));
    vec2 c = floor(lp.xz / 0.6 + 0.5);
    float panel = (mod(c.x, 4.0) < 1.5 && mod(c.x, 4.0) > -0.5 && mod(c.y, 3.0) < 0.5) ? 1.0 : 0.0;
    s.a = mix(s.a * (0.97 + 0.06 * dHash(c)), vec3(0.92), panel);
    s.r = mix(s.r, 0.3, panel);
    em = panel * (1.0 - g) * uDEmit * vec3(1.0, 0.97, 0.9);
    s.a = mix(s.a, vec3(0.78), g);
    s.m = mix(s.m, 0.6, g);
    s.r = mix(s.r, 0.4, g);
  } else if (k == 4) {
    // carpet tiles (0.5 m), laid quarter-turned: each a shade of its own, the seams faint
    vec2 c = floor(lp.xz / 0.5);
    float q = mod(c.x + c.y, 2.0);
    float rib = 0.5 + 0.5 * sin((q > 0.5 ? lp.x : lp.z) * 260.0);
    s.a *= (0.93 + 0.1 * dHash(c)) * (0.96 + 0.05 * rib);
    s.a *= 1.0 - 0.18 * max(dLine(lp.x, 0.5, 0.006), dLine(lp.z, 0.5, 0.006));
    s.r = 1.0;
  } else if (k == 5) {
    // porcelain (600 mm): grout lines, each tile a little its own shade, polished
    float g = max(dLine(lp.x, 0.6, 0.005), dLine(lp.z, 0.6, 0.005));
    vec2 c = floor(lp.xz / 0.6);
    s.a *= 0.96 + 0.07 * dHash(c);
    s.a = mix(s.a, uDCol, g);
    s.r = mix(s.r * 0.35, 0.9, g);
  } else if (k == 6) {
    // the lab's epoxy floor: seamless, glossy, a faint mottle; a yellow line along the benches' aisle
    s.r *= 0.3;
    float line = step(abs(lp.z + uDP.x), 0.04) * step(uDP.y, lp.x) * step(lp.x, uDP.z);
    s.a = mix(s.a, vec3(0.75, 0.6, 0.06), line);
  } else if (k == 7) {
    // a raised floor: 600 mm panels on their pedestals, every other row perforated
    float g = max(dLine(lp.x, 0.6, 0.006), dLine(lp.z, 0.6, 0.006));
    vec2 c = floor(lp.xz / 0.6);
    float perf = mod(c.y, 2.0) < 0.5 ? 1.0 : 0.0;
    vec2 h = fract(lp.xz / 0.03) - 0.5;
    float hole = perf * step(length(h), 0.22) * step(0.06, fract(lp.x / 0.6)) * step(fract(lp.x / 0.6), 0.94) * step(0.06, fract(lp.z / 0.6)) * step(fract(lp.z / 0.6), 0.94);
    s.a *= (1.0 - 0.75 * g) * (1.0 - 0.7 * hole);
    s.r = mix(s.r * 0.6, 1.0, max(g, hole));
  } else if (k == 8) {
    // the roof's membrane: its sheets' laps every metre, a seam a little proud and lighter
    float lap = dLine(lp.x, 1.0, 0.05);
    s.a *= 1.0 + 0.12 * lap;
    s.r = mix(s.r, 0.55, lap);
  } else if (k == 9) {
    // louvred cladding: horizontal blades every 0.1 m, the gap under each dark
    float f = fract(lp.y / 0.1);
    s.a *= 0.45 + 0.55 * smoothstep(0.0, 0.35, f);
  }
  return em;
}
`;

/** The dress's patch, after the library's (pbr.js; chained: render/shaderPatch.js): its pattern (one program for all of its materials). */
function dressCompile(shader) {
  Object.assign(shader.uniforms, this.userData.dress);
  shader.fragmentShader = shader.fragmentShader
    .replace('PbrS pbrMain(vec3 nw) {', `${DRESS_GLSL}\nPbrS pbrMain(vec3 nw) {`)
    .replace('PbrS pbr = pbrMain(pbrNw);', 'PbrS pbr = pbrMain(pbrNw);\nvec3 dressEmit = dressPattern(pbr, pbrNw);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += dressEmit;');
}
function dressMaterial(layer, opts, kind, D, extra = {}) {
  const m = material(layer, { space: 'world', ...opts });
  m.userData.dress = {
    uDK: { value: kind },
    uDP: { value: new THREE.Vector4(...(extra.p ?? [0, 0, 0, 0])) },
    uDCol: { value: new THREE.Color().setRGB(...(extra.col ?? [0.2, 0.2, 0.2]), THREE.SRGBColorSpace) },
    uDO: D.origin,
    uDR: D.rot,
    uDY: D.floors,
    uDEmit: { value: extra.emit ?? 0 },
  };
  patchShader(m, 'officeDress:156', dressCompile);
  m.customProgramCacheKey = () => 'pbr|world|false|officeDress';
  m.name = `officeDress:${extra.name ?? layer}`;
  return m;
}

/** The quaternion that turns a quad's +z to a face's normal (its x along the face's u, y its v). */
const Q = {
  '+z': new THREE.Quaternion(),
  '-z': new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
  '+x': new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
  '-x': new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2),
  '+y': new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
  '-y': new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
};
/** A tile's points its voxels are probed at: its middle and four round it (fractions of its sides). */
const SAMPLES = [[0, 0], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]];
/** Those points of tile q (local): its u along x (z for a face along x), v along y (z for a floor). */
function samples(q) {
  return SAMPLES.map(([a, b]) => {
    const da = a * q.su, db = b * q.sv;
    if (q.nk[1] === 'z') return [q.c[0] + da, q.c[1] + db, q.c[2]];
    if (q.nk[1] === 'x') return [q.c[0], q.c[1] + db, q.c[2] + da];
    return [q.c[0] + da, q.c[1], q.c[2] + db];
  });
}
const N = { '+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0] };

/**
 * A rectangle of a face, minus its holes, as cells: (a0, a1) × (b0, b1) in the face's two axes,
 * holes [[a0, a1, b0, b1]] left out (cut exactly at their edges).
 */
export function rectCells(a0, a1, b0, b1, holes = []) {
  const hs = holes.filter((h) => h[1] > a0 && h[0] < a1 && h[3] > b0 && h[2] < b1);
  const as = [...new Set([a0, a1, ...hs.flatMap((h) => [Math.max(a0, h[0]), Math.min(a1, h[1])])])].sort((x, y) => x - y);
  const bs = [...new Set([b0, b1, ...hs.flatMap((h) => [Math.max(b0, h[2]), Math.min(b1, h[3])])])].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i + 1 < as.length; i++)
    for (let j = 0; j + 1 < bs.length; j++) {
      const ca = (as[i] + as[i + 1]) / 2, cb = (bs[j] + bs[j + 1]) / 2;
      if (as[i + 1] - as[i] < 1e-4 || bs[j + 1] - bs[j] < 1e-4) continue;
      if (hs.some((h) => ca > h[0] && ca < h[1] && cb > h[2] && cb < h[3])) continue;
      out.push([as[i], as[i + 1], bs[j], bs[j + 1]]);
    }
  return out;
}

export class OfficeDress {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'officeDress';
    const O = pr.p ?? [0, 0, 0];
    const a = pr.heading ?? 0;
    this.cs = [Math.cos(a), Math.sin(a)];
    this.O = O;
    const B = this.p.B;
    // the uniforms every material shares (the building's frame, its floors)
    this.D = {
      origin: { value: new THREE.Vector3(0, 0, 0) },
      rot: { value: new THREE.Vector2(this.cs[0], this.cs[1]) },
      floors: { value: new THREE.Vector4(B.floors[0], B.floors[1], B.ceilings[0], B.ceilings[1]) },
    };
    this.tiles = new Map(); // material key -> { mat, list: [{ c, n, su, sv }] }
    this.mats = this.makeMaterials();
    this.build();
    this.finish();
    this.statics();
    this.lightT = 0;
    this.k = 0;
  }

  makeMaterials() {
    const D = this.D;
    const B = this.p.B;
    return {
      facade: dressMaterial('plaster', { scale: 0.35, color: [1.0, 0.99, 0.96], dirt: 0.12, moss: 0, normalScale: 0.6 }, K.facade, D, { name: 'facade', p: [1.5, 1.25, 0.0, B.ceilings[0]], col: [0.42, 0.43, 0.44] }),
      reveal: dressMaterial('plaster', { scale: 0.35, color: [1.0, 0.99, 0.96], dirt: 0.05, moss: 0, normalScale: 0.6 }, K.plain, D, { name: 'reveal' }),
      wall: dressMaterial('plaster', { scale: 0.8, color: [1.05, 1.02, 0.96], dirt: 0, decal: 0, normalScale: 0.4, moss: 0, roughness: 0.9 }, K.wall, D, { name: 'wall', col: [0.28, 0.27, 0.26] }),
      wallLab: dressMaterial('plaster', { scale: 0.8, color: [1.16, 1.17, 1.18], dirt: 0, decal: 0, normalScale: 0.3, moss: 0, roughness: 0.7 }, K.wall, D, { name: 'wallLab', col: [0.55, 0.57, 0.6] }),
      wallHall: dressMaterial('plaster', { scale: 0.8, color: [0.98, 0.96, 0.9], dirt: 0, decal: 0, normalScale: 0.4, moss: 0, roughness: 0.9 }, K.wall, D, { name: 'wallHall', col: [0.22, 0.22, 0.23] }),
      ceilA: dressMaterial('plaster', { scale: 0.25, color: [1.12, 1.12, 1.1], dirt: 0, moss: 0, decal: 0 }, K.ceiling, D, { name: 'ceilingA', emit: 1.6 }),
      ceilB: dressMaterial('plaster', { scale: 0.25, color: [1.14, 1.15, 1.16], dirt: 0, moss: 0, decal: 0 }, K.ceiling, D, { name: 'ceilingB', emit: 1.6 }),
      carpet: dressMaterial('cloth', { scale: 0.6, color: [0.52, 0.56, 0.62], dirt: 0.2, moss: 0, roughness: 1.2 }, K.carpet, D, { name: 'carpet' }),
      carpetGrey: dressMaterial('cloth', { scale: 0.6, color: [0.5, 0.5, 0.5], dirt: 0.2, moss: 0, roughness: 1.2 }, K.carpet, D, { name: 'carpetGrey' }),
      porcelain: dressMaterial('concrete', { scale: 0.3, color: [1.25, 1.22, 1.16], dirt: 0.1, moss: 0, normalScale: 0.3 }, K.porcelain, D, { name: 'porcelain', col: [0.36, 0.35, 0.33] }),
      epoxy: dressMaterial('concrete', { scale: 0.4, color: [0.95, 1.02, 1.0], dirt: 0.05, moss: 0, normalScale: 0.15 }, K.epoxy, D, { name: 'epoxy', p: [3.5, 2.6, 11.6, 0] }),
      raised: dressMaterial('steel', { scale: 0.5, color: [0.78, 0.8, 0.8], dirt: 0.1, metalness: 0.2, roughness: 1.6 }, K.raised, D, { name: 'raised' }),
      oak: dressMaterial('timberPlanks', { scale: 0.32, color: [1.05, 0.88, 0.7], dirt: 0.2, moss: 0 }, K.plain, D, { name: 'oak' }),
      membrane: dressMaterial('concrete', { scale: 0.5, color: [0.42, 0.42, 0.43], dirt: 0.8, moss: 0.4 }, K.membrane, D, { name: 'membrane' }),
      louvre: dressMaterial('steel', { scale: 0.6, color: [0.78, 0.8, 0.8], metalness: 0.5, roughness: 1.2 }, K.louvre, D, { name: 'louvre' }),
    };
  }

  /** A face's rectangle tiled: on plane `at` (along the normal's axis), its cells (a: x or z, b: y; floors: a x, b z). */
  face(key, nk, at, cells, o = {}) {
    const T = (this.tiles.get(key) ?? this.tiles.set(key, { list: [] }).get(key)).list;
    const n = N[nk];
    for (const [a0, a1, b0, b1] of cells) {
      const na = Math.max(1, Math.ceil((a1 - a0) / TILE - 1e-6)), nb = Math.max(1, Math.ceil((b1 - b0) / TILE - 1e-6));
      const da = (a1 - a0) / na, db = (b1 - b0) / nb;
      for (let i = 0; i < na; i++)
        for (let j = 0; j < nb; j++) {
          const ca = a0 + (i + 0.5) * da, cb = b0 + (j + 0.5) * db;
          let c;
          if (nk[1] === 'z') c = [ca, cb, at];
          else if (nk[1] === 'x') c = [at, cb, ca];
          else c = [ca, at, cb];
          T.push({ c, n, nk, su: da, sv: db, lift: o.lift ?? OFF });
        }
    }
  }

  /** The room (its key) a point of a storey is in. */
  roomAt(x, z, storey) {
    for (const [k, r] of Object.entries(this.p.B.rooms)) if (r[4] === storey && x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) return k;
    return null;
  }

  build() {
    const P = this.p, B = P.B;
    const W = B.W / 2, D = B.D / 2, t = B.wall;
    const [g, u] = B.floors;
    const [c0, c1] = B.ceilings;
    const wins = B.windows ?? [];
    const lab = new Set(['lab', 'store']);
    // the openings of each outer wall, in its own (along, y): the windows, the entrance, the lab's door
    const openings = { S: [], N: [], E: [], W: [] };
    for (const q of wins) {
      const side = q.rot === 0 ? 'S' : q.rot === 180 ? 'N' : q.rot === 90 ? 'E' : 'W';
      const m = side === 'S' || side === 'N' ? q.x : q.z;
      openings[side].push([m - q.w / 2, m + q.w / 2, q.y, q.y + q.h]);
    }
    const [ex] = B.entrance;
    openings.S.push([ex - 1, ex + 1, g, g + 2.5]);
    const E = 0.14; // (how far a face runs on into the walls at its ends)
    const [, lz] = B.labDoor;
    openings.E.push([lz - 0.55, lz + 0.55, g, g + B.doorH + 0.1]);
    // outside: the facades, the full height (ground to the roof's top)
    this.face('facade', '+z', D + OFF, rectCells(-W, W, 0, B.roof, openings.S));
    this.face('facade', '-z', -D - OFF, rectCells(-W, W, 0, B.roof, openings.N));
    this.face('facade', '+x', W + OFF, rectCells(-D, D, 0, B.roof, openings.E));
    this.face('facade', '-x', -W - OFF, rectCells(-D, D, 0, B.roof, openings.W));
    // the openings' reveals (through the wall), cills under the windows (statics)
    for (const [side, list] of Object.entries(openings))
      for (const [m0, m1, y0, y1] of list) {
        const along = side === 'S' || side === 'N' ? 'x' : 'z';
        const out = side === 'S' || side === 'E' ? 1 : -1;
        const plane = along === 'x' ? D : W; // (its outer face at out * plane, its inner at out * (plane - t))
        const depth = [out * (plane - t), out * plane].sort((p, q) => p - q);
        if (along === 'x') {
          this.face('reveal', '+x', m0 + OFF, [[depth[0], depth[1], y0, y1]]);
          this.face('reveal', '-x', m1 - OFF, [[depth[0], depth[1], y0, y1]]);
          this.face('reveal', '-y', y1 - OFF, [[m0, m1, depth[0], depth[1]]]);
          if (y0 > g + 0.05) this.face('reveal', '+y', y0 + OFF, [[m0, m1, depth[0], depth[1]]]);
        } else {
          this.face('reveal', '+z', m0 + OFF, [[depth[0], depth[1], y0, y1]]);
          this.face('reveal', '-z', m1 - OFF, [[depth[0], depth[1], y0, y1]]);
          // (floors' cells: a along x, b along z)
          this.face('reveal', '-y', y1 - OFF, [[depth[0], depth[1], m0, m1]]);
          if (y0 > g + 0.05) this.face('reveal', '+y', y0 + OFF, [[depth[0], depth[1], m0, m1]]);
        }
      }
    // the roof's membrane (where the plant room and the hatch stand its tiles are hidden: solid in front)
    this.face('membrane', '+y', B.roof + OFF, rectCells(-W, W, -D, D));
    const [px0, py0, pz0, px1, py1, pz1] = P.plant;
    this.face('louvre', '+z', pz1 + OFF, [[px0, px1, py0, py1]]);
    this.face('louvre', '-z', pz0 - OFF, [[px0, px1, py0, py1]]);
    this.face('louvre', '+x', px1 + OFF, [[pz0, pz1, py0, py1]]);
    this.face('louvre', '-x', px0 - OFF, [[pz0, pz1, py0, py1]]);
    this.face('membrane', '+y', py1 + OFF, [[px0, px1, pz0, pz1]]);
    // inside, each storey: the outer walls' inner faces (by the room they are in), the partitions' both faces
    const wallKey = (x, z, storey) => {
      const r = this.roomAt(x, z, storey);
      return r && lab.has(r) ? 'wallLab' : r === 'hall' || r === 'hall2' || r === 'lobby' ? 'wallHall' : 'wall';
    };
    // (a face split into cells, each cell its room's)
    const roomFace = (nk, at, cells, storey, probe) => {
      for (const cl of cells) {
        const [a0, a1, b0, b1] = cl;
        // (split along a at 0.5 m so each piece takes its own room's finish)
        const n = Math.max(1, Math.ceil((a1 - a0) / TILE - 1e-6));
        for (let i = 0; i < n; i++) {
          const s0 = a0 + ((a1 - a0) * i) / n, s1 = a0 + ((a1 - a0) * (i + 1)) / n;
          const [x, z] = probe((s0 + s1) / 2);
          this.face(wallKey(x, z, storey), nk, at, [[s0, s1, b0, b1]]);
        }
      }
    };
    for (const [storey, y0, y1] of [[0, g, c0], [1, u, c1]]) {
      const inside = (side) => openings[side].filter((o) => o[3] > y0 && o[2] < y1);
      roomFace('-z', D - t - OFF, rectCells(-W + t - E, W - t + E, y0 - E, y1 + E, inside('S')), storey, (a) => [a, D - t - 0.3]);
      roomFace('+z', -D + t + OFF, rectCells(-W + t - E, W - t + E, y0 - E, y1 + E, inside('N')), storey, (a) => [a, -D + t + 0.3]);
      roomFace('-x', W - t - OFF, rectCells(-D + t - E, D - t + E, y0 - E, y1 + E, inside('E')), storey, (a) => [W - t - 0.3, a]);
      roomFace('+x', -W + t + OFF, rectCells(-D + t - E, D - t + E, y0 - E, y1 + E, inside('W')), storey, (a) => [-W + t + 0.3, a]);
    }
    for (const [along, at, a, b, y0, y1, gaps] of P.partitions ?? []) {
      const storey = y0 > 1 ? 1 : 0;
      const holes = gaps.map(([m, w = 1]) => [m - w / 2, m + w / 2, y0, y0 + B.doorH]);
      const cells = rectCells(a - E, b + E, y0 - E, y1 + E, holes);
      if (along === 'x') {
        roomFace('+z', at + t / 2 + OFF, cells, storey, (m) => [m, at + 0.3]);
        roomFace('-z', at - t / 2 - OFF, cells, storey, (m) => [m, at - 0.3]);
        for (const [m, w = 1] of gaps) {
          // the jambs and the head of its opening
          this.face(wallKey(m, at + 0.3, storey), '+x', m - w / 2 + OFF, [[at - t / 2, at + t / 2, y0, y0 + B.doorH]]);
          this.face(wallKey(m, at + 0.3, storey), '-x', m + w / 2 - OFF, [[at - t / 2, at + t / 2, y0, y0 + B.doorH]]);
          this.face(wallKey(m, at + 0.3, storey), '-y', y0 + B.doorH - OFF, [[m - w / 2, m + w / 2, at - t / 2, at + t / 2]]);
        }
      } else {
        roomFace('+x', at + t / 2 + OFF, cells, storey, (m) => [at + 0.3, m]);
        roomFace('-x', at - t / 2 - OFF, cells, storey, (m) => [at - 0.3, m]);
      }
    }
    // the floors and ceilings: each room's own, inset from its walls (an outer wall's full thickness)
    const FLOOR = { lobby: 'porcelain', security: 'carpetGrey', store: 'epoxy', labOffice: 'carpetGrey', server: 'raised', stairs: 'porcelain', lab: 'epoxy', hall: 'porcelain', nw: 'carpet', n: 'carpet', ne: 'carpet', sw: 'carpet', s: 'carpet', se: 'carpet', hall2: 'oak' };
    for (const [key, [x0, x1, z0, z1, storey]] of Object.entries(B.rooms)) {
      const ins = (v, outer) => (Math.abs(Math.abs(v) - outer) < 1e-6 ? t : t / 2);
      const r = [x0 + ins(x0, W) - E, x1 - ins(x1, W) + E, z0 + ins(z0, D) - E, z1 - ins(z1, D) + E];
      this.face(FLOOR[key] ?? 'porcelain', '+y', B.floors[storey] + OFF, [r]);
      this.face(lab.has(key) || key === 'labOffice' ? 'ceilB' : 'ceilA', '-y', B.ceilings[storey] - OFF, [r]);
    }
    // the thresholds under the doors: the corridor's floor through the wall
    for (const d of P.doors ?? []) {
      const key = d.storey ? 'oak' : 'porcelain';
      // (a hair over the rooms' floors where they run into the doorway)
      if (d.along === 'x') this.face(key, '+y', d.y0 + OFF * 1.6, [[d.x - d.w / 2, d.x + d.w / 2, d.z - t / 2 - 0.1, d.z + t / 2 + 0.1]], { lift: OFF * 1.6 });
      else this.face(key, '+y', d.y0 + OFF * 1.6, [[d.x - t / 2 - 0.1, d.x + t / 2 + 0.1, d.z - d.w / 2, d.z + d.w / 2]], { lift: OFF * 1.6 });
    }
  }

  /** The tiles as instanced meshes, each tile tied to its voxels (behind it, in front of it: at its middle and four points round it). */
  finish() {
    const w = this.world;
    const quad = new THREE.PlaneGeometry(1, 1);
    const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    this.meshes = [];
    this.counts = {};
    const toW = (x, y, z) => [this.O[0] + this.cs[0] * x + this.cs[1] * z, this.O[1] + y, this.O[2] - this.cs[1] * x + this.cs[0] * z];
    const vox = (q) => (w?.voxelAt ? w.voxelAt(q[0], q[1], q[2]) : -1);
    const h = (w?.h ?? 0.25) * 0.5;
    for (const [key, T] of this.tiles) {
      const L = T.list;
      if (!L.length) continue;
      for (const q of L) this.snap(q);
      const mesh = new THREE.InstancedMesh(quad, this.mats[key], L.length);
      mesh.name = `officeDress:${key}`;
      cullDynamic(mesh, { pad: 0.05 });
      const behind = new Int32Array(L.length * SAMPLES.length), front = new Int32Array(L.length * SAMPLES.length);
      const mats = new Float32Array(L.length * 16);
      L.forEach((q, i) => {
        pos.set(q.c[0], q.c[1], q.c[2]);
        sc.set(q.su, q.sv, 1);
        m4.compose(pos, Q[q.nk], sc);
        m4.toArray(mats, i * 16);
        samples(q).forEach((p, k) => {
          behind[i * SAMPLES.length + k] = vox(toW(p[0] - q.n[0] * h, p[1] - q.n[1] * h, p[2] - q.n[2] * h));
          front[i * SAMPLES.length + k] = vox(toW(p[0] + q.n[0] * h, p[1] + q.n[1] * h, p[2] + q.n[2] * h));
        });
      });
      const it = { key, mesh, behind, front, mats, on: new Uint8Array(L.length), n: L.length };
      for (let i = 0; i < L.length; i++) this.place(it, i, this.ok(it, i));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.noShadow = true; // (the voxels cast its shadows; set again in update: props.js sets both)
      this.group.add(mesh);
      this.meshes.push(it);
      this.counts[key] = L.length;
    }
  }
  /** Is tile i of `it` on a face still: at one of its points a solid voxel behind it and none in front? */
  ok(it, i) {
    const S = SAMPLES.length;
    for (let k = 0; k < S; k++) if (this.solid(it.behind[i * S + k]) !== false && !this.solid(it.front[i * S + k])) return true;
    return false;
  }
  /**
   * A tile put on the face its voxels have: along its normal, the nearest face of the grid (within
   * two voxels of where the model says) with a solid voxel behind and nothing (or a drawn-as-a-mesh
   * one: a window's glass) in front, at its middle or one of the points round it (a tile part under
   * a wall). The building square to the grid only (its heading a multiple of 90°: the office's).
   */
  snap(q) {
    const w = this.world;
    if (!w?.voxelAt) return;
    const [c, s] = this.cs;
    if (Math.abs(c * s) > 1e-6) return;
    const h = w.h;
    const toW = (x, y, z) => [this.O[0] + c * x + s * z, this.O[1] + y, this.O[2] - s * x + c * z];
    const nW = [c * q.n[0] + s * q.n[2], q.n[1], -s * q.n[0] + c * q.n[2]].map(Math.round);
    const ax = nW[0] ? 0 : nW[1] ? 1 : 2, sg = nW[ax];
    const lift = q.lift ?? OFF;
    for (const p of samples(q)) {
      const P = toW(p[0] - q.n[0] * lift, p[1] - q.n[1] * lift, p[2] - q.n[2] * lift); // (where its face should be)
      const f0 = Math.round(P[ax] / h) * h;
      for (const k of [0, -1, 1, -2, 2]) {
        const f = f0 + k * h;
        const b = P.slice(), a = P.slice();
        b[ax] = f - sg * h * 0.5;
        a[ax] = f + sg * h * 0.5;
        const ib = w.voxelAt(...b), ia = w.voxelAt(...a);
        if (ib < 0 || !w.mat[ib]) continue;
        if (ia >= 0 && w.mat[ia] && !(w.flags[ia] & F_HIDDEN)) continue;
        // (moved by the difference along its normal, in its own frame)
        const dl = (f - P[ax]) * sg;
        q.c = [q.c[0] + q.n[0] * dl, q.c[1] + q.n[1] * dl, q.c[2] + q.n[2] * dl];
        return;
      }
    }
  }
  /** A voxel solid? (none there, out of the world: as if solid behind, empty in front: drawn) */
  solid(i) {
    if (i < 0 || !this.world) return i < 0 ? null : true;
    // (a voxel drawn as a mesh, a window's glass, is no face: as if empty)
    return this.world.mat[i] !== 0 && !(this.world.flags[i] & F_HIDDEN);
  }
  place(it, i, on) {
    on = on !== false; // (null: no voxel to tell: drawn)
    if (!!it.on[i] === on) return false;
    it.on[i] = on ? 1 : 0;
    const m4 = _m4.fromArray(it.mats, i * 16);
    if (!on) m4.makeScale(0, 0, 0);
    it.mesh.setMatrixAt(i, m4);
    return true;
  }

  /** What is not tiles: the cills, the coping, the entrance, frames and doors, the roof's units. */
  statics() {
    const P = this.p, B = P.B;
    const W = B.W / 2, D = B.D / 2, t = B.wall;
    const [g] = B.floors;
    const alu = material('steel', { color: [0.78, 0.8, 0.82], roughness: 0.7, metalness: 0.7, space: 'object' });
    const darkAlu = material('steel', { color: [0.25, 0.26, 0.28], roughness: 0.9, metalness: 0.6, space: 'object' });
    const paintW = material('plaster', { color: [1.12, 1.1, 1.05], roughness: 0.6, dirt: 0.1, moss: 0, space: 'object' });
    const leafM = material('timberPlanks', { color: [1.05, 0.86, 0.66], scale: 0.3, moss: 0, space: 'object' });
    const unitM = material('steel', { color: '#c9ccc8', roughness: 1.8, metalness: 0.3, space: 'object' });
    const glassM = mat('glass', { color: 0x1d2a30, rough: 0.05, metal: 0, opacity: 0.35, side: THREE.DoubleSide, rain: 0 });
    const frameM = material('steel', { color: [0.42, 0.47, 0.46], roughness: 1.0, metalness: 0.35, dirt: 0.2, space: 'object' });
    // (the fume hood's sash: clear glass, a little of the room in it; its airflow monitor's green readout)
    const sashM = mat('glass', { color: 0xd8e6ea, rough: 0.04, metal: 0.15, opacity: 0.2, side: THREE.DoubleSide, rain: 0 });
    const litM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 0.5) });
    const geos = { alu: [], dark: [], white: [], leaf: [], unit: [], glass: [], frame: [], sash: [], lit: [] };
    const bx = (list, sx, sy, sz, x, y, z, ry = 0) => {
      const b = new THREE.BoxGeometry(sx, sy, sz);
      if (ry) b.rotateY(ry);
      b.translate(x, y, z);
      list.push(b);
    };
    // the windows' cills: aluminium, a little proud of the facade, a drip under
    for (const q of B.windows ?? []) {
      const s = q.rot === 0 ? [0, 1] : q.rot === 180 ? [0, -1] : q.rot === 90 ? [1, 0] : [-1, 0];
      const along = s[0] === 0;
      const ox = along ? q.x : (s[0] > 0 ? W : -W) + s[0] * 0.04;
      const oz = along ? (s[1] > 0 ? D : -D) + s[1] * 0.04 : q.z;
      bx(geos.alu, along ? q.w + 0.12 : 0.1, 0.04, along ? 0.1 : q.w + 0.12, ox, q.y - 0.02, oz);
    }
    // the coping round the roof's edge
    const R = B.roof;
    for (const s of [-1, 1]) {
      bx(geos.alu, B.W + 0.08, 0.07, 0.32, 0, R + 0.035, s * (D - 0.12));
      bx(geos.alu, 0.32, 0.07, B.D + 0.08, s * (W - 0.12), R + 0.035, 0);
    }
    // the entrance: an aluminium frame, two glazed doors, a canopy over them
    const [ex, ez] = B.entrance;
    for (const x of [ex - 1, ex, ex + 1]) bx(geos.dark, 0.08, 2.5, 0.12, x, g + 1.25, ez - t / 2);
    bx(geos.dark, 2.08, 0.1, 0.12, ex, g + 2.45, ez - t / 2);
    bx(geos.dark, 2.0, 0.08, 0.12, ex, g + 2.2, ez - t / 2);
    for (const x of [ex - 0.5, ex + 0.5]) {
      bx(geos.glass, 0.92, 2.1, 0.02, x, g + 1.12, ez - t / 2);
      bx(geos.alu, 0.03, 0.5, 0.05, x + (x < ex ? 0.36 : -0.36), g + 1.05, ez - t / 2 + 0.05);
    }
    bx(geos.dark, 3.4, 0.14, 1.6, ex, g + 2.95, ez + 0.8);
    // the lab's door (its leaf: render/doors.js 'security'): a pressed-steel frame, its jambs and
    // head lining the opening through the wall, an architrave lip round it both faces, a stainless
    // threshold
    const [lx, lz] = B.labDoor;
    const Hd = B.doorH;
    for (const s of [-1, 1]) {
      bx(geos.frame, t + 0.06, Hd + 0.08, 0.05, lx - t / 2, g + (Hd + 0.08) / 2, lz + s * 0.525);
      for (const fx of [lx + 0.025, lx - t - 0.025]) bx(geos.frame, 0.05, Hd + 0.14, 0.09, fx, g + (Hd + 0.14) / 2, lz + s * 0.57);
    }
    bx(geos.frame, t + 0.06, 0.05, 1.1, lx - t / 2, g + Hd + 0.075, lz);
    for (const fx of [lx + 0.025, lx - t - 0.025]) bx(geos.frame, 0.05, 0.09, 1.23, fx, g + Hd + 0.12, lz);
    bx(geos.alu, t + 0.1, 0.015, 1.04, lx - t / 2, g + 0.0075, lz);
    // the lab's fume hood (its voxels hidden: library/models/officeBlock.json): a base cabinet of two doors,
    // an epoxy worktop, the hood's white enamelled body over it with its sash (glass in an aluminium
    // frame, raised a hand's height: the gap the air goes in through), its baffle at the back, an
    // airflow monitor on its post, a duct up to the ceiling
    if (P.hood) {
      const [x0, y0, z0, x1, y1, z1] = P.hood;
      const hw = x1 - x0, hd = z1 - z0, cx = (x0 + x1) / 2;
      const zf = z1; // (its front: +z, into the lab)
      // the base cabinet, its two doors, their pulls, the plinth
      bx(geos.white, hw, 0.8, hd - 0.05, cx, y0 + 0.45, z0 + (hd - 0.05) / 2);
      bx(geos.dark, hw - 0.04, 0.08, hd - 0.12, cx, y0 + 0.04, z0 + (hd - 0.12) / 2);
      for (const s of [-1, 1]) {
        bx(geos.white, hw / 2 - 0.03, 0.72, 0.02, cx + s * (hw / 4), y0 + 0.47, zf - 0.04);
        bx(geos.alu, 0.12, 0.015, 0.025, cx + s * 0.12, y0 + 0.75, zf - 0.015);
      }
      bx(geos.dark, 0.006, 0.72, 0.02, cx, y0 + 0.47, zf - 0.035);
      // the worktop (dark epoxy, a raised lip at its front)
      bx(geos.dark, hw + 0.02, 0.04, hd, cx, y0 + 0.87, z0 + hd / 2);
      bx(geos.dark, hw + 0.02, 0.02, 0.03, cx, y0 + 0.9, zf - 0.01);
      // the body: side panels with their airfoil posts, the top with the monitor, the back's baffle
      for (const s of [-1, 1]) {
        bx(geos.white, 0.1, y1 - y0 - 0.89, hd, cx + s * (hw / 2 - 0.05), y0 + 0.89 + (y1 - y0 - 0.89) / 2, z0 + hd / 2);
        bx(geos.alu, 0.05, y1 - y0 - 1.0, 0.06, cx + s * (hw / 2 - 0.1), y0 + 0.92 + (y1 - y0 - 1.0) / 2, zf - 0.02);
      }
      bx(geos.white, hw, 0.36, hd, cx, y1 - 0.18, z0 + hd / 2);
      bx(geos.dark, hw - 0.2, 0.08, 0.02, cx, y1 - 0.3, zf + 0.006);
      bx(geos.unit, hw - 0.2, y1 - y0 - 1.3, 0.03, cx, y0 + 0.9 + (y1 - y0 - 1.3) / 2, z0 + 0.06);
      for (const y of [y0 + 1.15, y0 + 1.5]) bx(geos.dark, hw - 0.24, 0.02, 0.012, cx, y, z0 + 0.08);
      bx(geos.dark, 0.1, 0.14, 0.03, x1 - 0.12, y0 + 1.75, zf + 0.005);
      bx(geos.lit, 0.07, 0.035, 0.005, x1 - 0.12, y0 + 1.78, zf + 0.022);
      // the sash, raised: glass in its frame, a handle bar along its bottom rail
      const sy0 = y0 + 1.22, sy1 = y1 - 0.38;
      bx(geos.sash, hw - 0.26, sy1 - sy0 - 0.06, 0.008, cx, (sy0 + sy1) / 2, zf - 0.03);
      bx(geos.alu, hw - 0.22, 0.04, 0.035, cx, sy0, zf - 0.03);
      bx(geos.alu, hw - 0.22, 0.03, 0.035, cx, sy1, zf - 0.03);
      for (const s of [-1, 1]) bx(geos.alu, 0.03, sy1 - sy0, 0.035, cx + s * (hw / 2 - 0.13), (sy0 + sy1) / 2, zf - 0.03);
      bx(geos.alu, hw * 0.6, 0.02, 0.02, cx, sy0 - 0.02, zf + 0.0);
      // the duct up from its top to the ceiling
      const c0 = B.ceilings[0];
      if (c0 > y1 + 0.05) {
        const duct = new THREE.CylinderGeometry(0.14, 0.14, c0 - y1, 16);
        duct.translate(cx + 0.3, (c0 + y1) / 2, z0 + hd * 0.45);
        geos.unit.push(duct);
      }
    }
    // the doors inside: an architrave round each opening (both faces), the leaf open against the wall
    for (const d of P.doors ?? []) {
      const H = B.doorH;
      const y0 = d.y0;
      for (const side of [-1, 1]) {
        const off = side * (t / 2 + 0.012);
        if (d.along === 'x') {
          for (const m of [d.x - d.w / 2 - 0.035, d.x + d.w / 2 + 0.035]) bx(geos.white, 0.07, H + 0.07, 0.024, m, y0 + (H + 0.07) / 2, d.z + off);
          bx(geos.white, d.w + 0.14, 0.07, 0.024, d.x, y0 + H + 0.035, d.z + off);
        } else {
          for (const m of [d.z - d.w / 2 - 0.035, d.z + d.w / 2 + 0.035]) bx(geos.white, 0.024, H + 0.07, 0.07, d.x + off, y0 + (H + 0.07) / 2, m);
          bx(geos.white, 0.024, 0.07, d.w + 0.14, d.x + off, y0 + H + 0.035, d.z);
        }
      }
      if (d.w > 1.2 || d.along !== 'x') continue; // (the lobby's wide opening has none)
      // the leaf: swung right round, flat against the room side of the wall beside its opening (+x of it)
      const room = d.z > 0 ? 1 : -1;
      const lz2 = d.z + room * (t / 2 + 0.06);
      const lx2 = d.x + d.w; // (on the side of its opening away from the corridor's shots into the lab)
      bx(geos.leaf, d.w - 0.04, H - 0.02, 0.04, lx2, y0 + (H - 0.02) / 2 + 0.005, lz2);
      bx(geos.alu, 0.12, 0.025, 0.05, lx2 + (d.w - 0.04) / 2 - 0.1, y0 + 1.02, lz2 + room * 0.04);
    }
    // on the roof: air-conditioning units by the plant room, vent stacks (the city's: their files,
    // props/city/ac-unit and vent-stack, render/fileShapes.js; drawn once they are in)
    const [px0, py0, pz0, px1, , pz1] = P.plant;
    const PLANT = [CITY_PROP_FILES.ac, CITY_PROP_FILES.vent];
    const plant = (list) => {
      const ac = fileShape(CITY_PROP_FILES.ac, 'Casing'), vs = fileShape(CITY_PROP_FILES.vent, 'Stack');
      if (ac) for (const [x, z, r] of [[px0 - 1.4, pz0 + 0.8, 0], [px0 - 1.4, pz1 - 0.6, 0], [-2.5, 3.5, Math.PI / 2]]) list.push(ac.clone().rotateY(r).translate(x, py0, z));
      if (vs) for (const [x, z] of [[-9, -2.5], [-3, -5], [2.5, 4.8], [10.5, 2]]) list.push(vs.clone().translate(x, py0, z));
      return list;
    };
    if (fileShapesReady(PLANT)) plant(geos.unit);
    const add = (list, mat, shadow = true) => {
      if (!list.length) return;
      const merged = mergeAll(list);
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
    };
    add(geos.alu, alu);
    add(geos.dark, darkAlu);
    add(geos.white, paintW, false);
    add(geos.leaf, leafM);
    add(geos.unit, unitM);
    add(geos.glass, glassM, false);
    add(geos.frame, frameM);
    add(geos.sash, sashM, false);
    add(geos.lit, litM, false);
    // (the roof plant's files not in yet: added when they are)
    if (!fileShapesReady(PLANT)) loadFileShapes(PLANT).then(() => add(plant([]), unitM));
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    // (the building's frame for the patterns: where its group is drawn, the place's origin with it)
    this.group.updateWorldMatrix(true, false);
    this.D.origin.value.setFromMatrixPosition(this.group.matrixWorld);
    if (!this.shadowsSet) {
      // (props.js sets both shadow flags from noShadow: the tiles take shadows, the voxels cast them)
      for (const it of this.meshes) (it.mesh.castShadow = false), (it.mesh.receiveShadow = true);
      this.shadowsSet = true;
    }
    // a slice of the tiles checked against their voxels each frame (the whole lot every few frames)
    let budget = 1500;
    for (const it of this.meshes) {
      if (budget <= 0) break;
      let changed = false;
      const n = Math.min(it.n, budget);
      for (let c = 0; c < n; c++) {
        const i = (it.cursor = ((it.cursor ?? -1) + 1) % it.n);
        if (this.place(it, i, this.ok(it, i))) changed = true;
      }
      budget -= n;
      if (changed) it.mesh.instanceMatrix.needsUpdate = true;
    }
    // the light panels: lit while their cabinet's power is on (Cabinet A the offices, B the lab)
    this.lightT -= dt;
    if (this.lightT <= 0) {
      this.lightT = 0.25;
      const cab = (name) => (w.cabinets ?? []).find((C) => C.name === name);
      for (const [key, name] of [['ceilA', 'Cabinet A'], ['ceilB', 'Cabinet B']]) {
        const C = cab(name);
        const on = !C || cabinetLive(C);
        this.mats[key].userData.dress.uDEmit.value = on ? 1.6 : 0;
      }
    }
  }
}
const _m4 = new THREE.Matrix4();

/** Geometries merged (position, normal, uv), each made non-indexed first if any is. */
function mergeAll(list) {
  const pos = [], nrm = [], uv = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
    if (g.attributes.uv) uv.push(...g.attributes.uv.array);
    else for (let k = 0; k < g.attributes.position.count; k++) uv.push(0, 0);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
