import * as THREE from 'three';
import RULES from '../files/rules/buildingTrim.json' with { type: 'json' };
import { MAT, MATERIALS } from '../sim/materials.js';
import { mat, matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic } from './culling.js';
import { boxPiece, seamStrips, mergeStrips, EDGE_RULES } from '../objects/edgeDecals.js';
import { EdgeDecals } from './edgeDecals.js';

/**
 * The buildings' trim and the rooms behind their windows (FEAT-345, AAA A13; docs/engine/world/models.md#trim-and-windows;
 * numbers in src/files/rules/buildingTrim.json). The voxel buildings (the house generator's, the city's, the village's:
 * models/buildingFile.js) lose what is thinner than a voxel: a window is a hole with glass in it, a roof ends in a stair
 * of tiles. Read from the world's voxels by rule, so every building has them alike:
 *
 *   findPanes(world, rules)   the windows: flat runs of glass in a wall, their outside the side open to the sky
 *   findEaves(world, rules)   the roofs' lower edges: a roof voxel over air, open out and down
 *   trimBoxes(panes, h, rules) the boxes (sill, the frame's four members, a lintel on masonry) of each window, on the
 *                             wall's face, in the world's metres
 *   BuildingTrim              draws them: two instanced draws in the library's stone and paint (tinted by the wall's
 *                             material) and, on high and up, the rooms: one instanced quad a window just inside the glass,
 *                             the library's plaster with a named patch ('trim:interior'): a box room drawn by the eye's
 *                             ray through it (interior mapping, van Dongen 2008), lit by the irradiance probe inside the
 *                             window (render/probeGI.js through three's lights chunks: no sun), a lamp in some by night
 *
 *   paneSeams(panes)          the seam decals where the trim meets the wall and its members meet each other (FEAT-366:
 *                             objects/edgeDecals.js seamStrips; drawn with the edge decals' tier, faded by distance)
 *
 * Built when the world is set and again when its shape changed (geomVersion, at most every rebuildS s).
 */
export const TRIM_RULES = RULES;
const TIERS = Object.fromEntries(Object.entries(RULES.tiers).filter(([k]) => k !== '_'));
export const TRIM_TIERS = TIERS;

const idsOf = (names) => new Set(names.map((n) => MAT[n]).filter((v) => v > 0));

/**
 * The windows of a world: [{ axis 'x'|'z' (the wall's normal), s (±1: the outside), plane (m: the glass's middle along
 * the axis), inner, outer (m: the glass's inside and outside faces), face (m: the wall's outside face), u0, u1 (m along the wall), v0, v1
 * (m up), wall (the wall's material name) }].
 */
export function findPanes(world, rules = RULES) {
  const R = rules.panes, { nx, ny, nz, h, mat } = world;
  const glass = MAT.glass;
  const seen = new Set(); // (the glass voxels visited: few, the world may be tens of millions)
  const out = [];
  const list = world.listDirty || !world.solids ? null : world.solids.subarray(0, world.solidCount);
  const at = (x, y, z) => (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz ? mat[x + nx * (y + ny * z)] : 0);
  const skyOpen = (x, y, z) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz) return true;
    for (let yy = Math.max(0, y); yy < ny; yy++) if (mat[x + nx * (yy + ny * z)]) return false;
    return true;
  };
  const stack = [];
  const visit = (i0) => {
    stack.length = 0;
    stack.push(i0);
    seen.add(i0);
    let n = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1;
    while (stack.length) {
      const i = stack.pop();
      n++;
      const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (n > R.maxVoxels) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = x + dx, Y = y + dy, Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const j = X + nx * (Y + ny * Z);
        if (seen.has(j) || mat[j] !== glass) continue;
        seen.add(j);
        stack.push(j);
      }
    }
    return { n, x0, y0, z0, x1, y1, z1 };
  };
  const consider = (i) => {
    if (mat[i] !== glass || seen.has(i) || out.length >= R.maxPanes) return;
    const c = visit(i);
    if (c.n > R.maxVoxels) return;
    const ex = c.x1 - c.x0 + 1, ey = c.y1 - c.y0 + 1, ez = c.z1 - c.z0 + 1;
    // (one or two voxels thick across x or z; not a skylight)
    const axis = ex <= 2 && ez > 2 ? 'x' : ez <= 2 && ex > 2 ? 'z' : null;
    if (!axis) return;
    const W = (axis === 'x' ? ez : ex) * h, H = ey * h;
    if (W < R.minM || H < R.minM || W > R.maxW || H > R.maxH) return;
    if (c.n / (ex * ey * ez) < R.fill) return;
    // the outside: the side open to the sky probeOut off the glass (at its middle, half way up), the other roofed
    const k = Math.max(2, Math.ceil(R.probeOut / h));
    const ym = Math.floor((c.y0 + c.y1) / 2);
    const um = axis === 'x' ? Math.floor((c.z0 + c.z1) / 2) : Math.floor((c.x0 + c.x1) / 2);
    const lo = axis === 'x' ? c.x0 : c.z0, hi = axis === 'x' ? c.x1 : c.z1;
    const cell = (a, u, y) => (axis === 'x' ? [a, y, u] : [u, y, a]);
    const openP = skyOpen(...cell(hi + k, um, ym)), openN = skyOpen(...cell(lo - k, um, ym));
    if (openP === openN) return;
    const s = openP ? 1 : -1;
    // the wall's face: from the glass out along the jamb beside it (half way up) to the air
    const u0v = axis === 'x' ? c.z0 : c.x0, u1v = axis === 'x' ? c.z1 : c.x1;
    let a = s > 0 ? hi : lo, steps = 0;
    const jamb = u0v - 1;
    const wallId = at(...cell(a, jamb, ym)) || at(...cell(a, u1v + 1, ym)) || at(...cell(a, um, c.y0 - 1));
    while (steps < k && at(...cell(a + s, jamb, ym)) && at(...cell(a + s, jamb, ym)) !== glass) {
      a += s;
      steps++;
    }
    const outerVox = s > 0 ? hi : lo;
    const face = (s > 0 ? a + 1 : a) * h;
    const glassOuter = (s > 0 ? outerVox + 1 : outerVox) * h;
    const inner = (s > 0 ? lo : hi + 1) * h;
    out.push({
      axis, s,
      plane: (((axis === 'x' ? c.x0 + c.x1 : c.z0 + c.z1) + 1) / 2) * h,
      inner, outer: glassOuter, face,
      u0: u0v * h, u1: (u1v + 1) * h, v0: c.y0 * h, v1: (c.y1 + 1) * h,
      wall: MATERIALS[wallId]?.name ?? null,
    });
  };
  if (list) for (let k = 0; k < list.length; k++) consider(list[k]);
  else for (let i = 0; i < world.N; i++) if (mat[i] === glass) consider(i);
  return out;
}

/** The roofs' lower edges: [{ x, y, z (the voxel), dx, dz (the way out) }], at most rules.eaves.max. */
export function findEaves(world, rules = RULES) {
  const E = rules.eaves, roof = idsOf(E.materials), { nx, ny, nz, mat } = world;
  const out = [];
  const air = (x, y, z) => x < 0 || z < 0 || x >= nx || z >= nz || y < 0 || y >= ny || !mat[x + nx * (y + ny * z)];
  const scan = (i) => {
    if (!roof.has(mat[i]) || out.length >= E.max) return;
    const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    if (y < 2 || !air(x, y - 1, z) || !air(x, y - 2, z)) return;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (air(x + dx, y, z + dz) && air(x + dx, y - 1, z + dz) && air(x + dx, y - 2, z + dz)) out.push({ x, y, z, dx, dz });
  };
  const list = world.listDirty || !world.solids ? null : world.solids.subarray(0, world.solidCount);
  if (list) for (let k = 0; k < list.length; k++) scan(list[k]);
  else for (let i = 0; i < world.N; i++) if (mat[i]) scan(i);
  return out;
}

/**
 * The trim's boxes of the windows (world metres): [{ kind 'sill'|'frame'|'lintel', c [x, y, z] its centre, s [x, y, z]
 * its size, wall }].
 */
export function trimBoxes(panes, rules = RULES) {
  const S = rules.sill, F = rules.frame, L = rules.lintel, masonry = new Set(L.walls);
  const out = [];
  for (const p of panes) {
    const W = p.u1 - p.u0, um = (p.u0 + p.u1) / 2;
    // (a box given along the wall (u), up (v) and out from the face (n0 .. n1, m outward of it))
    const box = (kind, u, v, du, dv, n0, n1) => {
      const a0 = p.face + p.s * n0, a1 = p.face + p.s * n1, ac = (a0 + a1) / 2, da = Math.abs(a1 - a0);
      out.push({ kind, wall: p.wall, c: p.axis === 'x' ? [ac, v, u] : [u, v, ac], s: p.axis === 'x' ? [da, dv, du] : [du, dv, da] });
    };
    // the sill: under the opening, from the glass out past the face
    box('sill', um, p.v0 - S.thick / 2, W + 2 * S.ext, S.thick, -Math.abs(p.face - p.outer), S.project);
    // the frame round the opening on the face: two jambs, a head (the sill is its foot)
    const fw = F.width;
    for (const sd of [-1, 1]) box('frame', um + sd * (W / 2 + fw / 2), (p.v0 + p.v1) / 2, fw, p.v1 - p.v0, 0, F.project);
    box('frame', um, p.v1 + fw / 2, W + 2 * fw, fw, 0, F.project);
    if (masonry.has(p.wall)) box('lintel', um, p.v1 + fw + L.height / 2, W + 2 * L.ext, L.height, 0, L.project);
  }
  return out;
}

/**
 * The seams of each window's trim (FEAT-366): its boxes and the wall's face round the opening (four boxes, margin m past
 * the trim, the opening left open: no seam over the glass) as pieces; a grime line where a frame or a lintel stands on
 * the wall, a joint line where a jamb meets the head. → strips merged (objects/edgeDecals.js), or null.
 */
export function paneSeams(panes, rules = RULES, E = EDGE_RULES.seam) {
  const F = rules.frame, L = rules.lintel, S = rules.sill, M = E.margin, masonry = new Set(L.walls);
  // (a window's seams made once for its kind (its wall's axis and side, size, masonry or not, its glass's depth) at the
  // origin, then moved to each window of that kind: a city's windows are few kinds)
  const kinds = new Map();
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const list = [];
  for (const p of panes) {
    const W = p.u1 - p.u0, H = p.v1 - p.v0, mas = masonry.has(p.wall);
    const key = [p.axis, p.s, r3(W), r3(H), mas, r3(p.face - p.outer), r3(p.face - p.inner)].join(',');
    let K = kinds.get(key);
    if (K === undefined) {
      const q = { ...p, u0: 0, u1: W, v0: 0, v1: H, face: 0, outer: p.outer - p.face, inner: p.inner - p.face, plane: p.plane - p.face };
      const boxes = trimBoxes([q], rules).filter((b) => b.kind !== 'sill');
      const pieces = boxes.map((b) => boxPiece(b.c.map((v, k) => v - b.s[k] / 2), b.c.map((v, k) => v + b.s[k] / 2)));
      // the wall's face round the opening: a box from the face 0.1 m into the wall, given along it (u), up (v)
      const top = H + F.width + (mas ? L.height : 0) + M, bot = -S.thick - M;
      const U0 = -F.width - M, U1 = W + F.width + M;
      const a0 = 0, a1 = -q.s * 0.1;
      const wall = (u0, u1, v0, v1) => {
        const lo = [Math.min(a0, a1), v0, u0], hi = [Math.max(a0, a1), v1, u1];
        const pc = q.axis === 'x' ? boxPiece(lo, hi) : boxPiece([lo[2], lo[1], lo[0]], [hi[2], hi[1], hi[0]]);
        pc.group = 'wall';
        return pc;
      };
      pieces.push(wall(U0, 0, bot, top), wall(W, U1, bot, top), wall(0, W, bot, 0), wall(0, W, H, top));
      K = seamStrips(pieces);
      kinds.set(key, K);
    }
    if (!K) continue;
    // moved to this window (its wall's face, along it, up), its atlas shifted by its place (not all alike)
    const off = p.axis === 'x' ? [p.face, p.v0, p.u0] : [p.u0, p.v0, p.face];
    const pos = K.pos.slice(), uv = K.uv.slice();
    for (let i = 0; i < pos.length; i += 3) (pos[i] += off[0]), (pos[i + 1] += off[1]), (pos[i + 2] += off[2]);
    const du = Math.round(((Math.sin(p.u0 * 12.9898 + p.v0 * 78.233 + p.face * 37.719) * 43758.5453) % 1) * 8) / 4;
    for (let i = 0; i < uv.length; i += 2) uv[i] += du;
    list.push({ ...K, pos, uv });
  }
  return mergeStrips(list);
}

const hex = (s) => new THREE.Color(s ?? '#ffffff');
const colourOf = (wall, k) => hex((RULES.colours[wall] ?? RULES.colours._default)[k]);

// a seeded random 0..1 from a window's place (the same room each time)
const rand = (a, b, c, k = 0) => {
  let h = Math.imul(Math.round(a * 97) ^ Math.imul(Math.round(b * 131), 2654435761) ^ Math.imul(Math.round(c * 61) + k, 40503), 2246822519);
  h ^= h >>> 15;
  h = Math.imul(h, 3266489917);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

/** The room's patch: a box behind the glass by the eye's ray (its local frame: x, y the quad's, −z into the room). */
function interiorPatch(U) {
  return function interior(sh) {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoom;\nvarying vec4 vRoom;\nvarying vec3 vRoomO;\nvarying vec3 vRoomD;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    mat4 roomM = modelMatrix;
    #ifdef USE_INSTANCING
      roomM = modelMatrix * instanceMatrix;
    #endif
    vec3 roomCam = ( inverse( roomM ) * vec4( cameraPosition, 1.0 ) ).xyz;
    vRoom = aRoom;
    vRoomO = position;
    vRoomD = position - roomCam;
  }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRoomWall;\nuniform vec3 uRoomFloor;\nuniform vec4 uRoomK;\nuniform vec4 uRoomL;\nvarying vec4 vRoom;\nvarying vec3 vRoomO;\nvarying vec3 vRoomD;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    // the room: x, y in −0.5 .. 0.5, z from 0 (the glass) to −1 (its back wall)
    vec3 rd = vRoomD;
    rd.x = abs( rd.x ) < 1e-5 ? 1e-5 : rd.x;
    rd.y = abs( rd.y ) < 1e-5 ? 1e-5 : rd.y;
    rd.z = min( rd.z, -1e-5 );
    float tx = ( sign( rd.x ) * 0.5 - vRoomO.x ) / rd.x;
    float ty = ( sign( rd.y ) * 0.5 - vRoomO.y ) / rd.y;
    float tz = ( -1.0 - vRoomO.z ) / rd.z;
    float t = min( min( tx, ty ), tz );
    vec3 p = vRoomO + rd * t;
    vec3 wallC = uRoomWall * mix( vec3( 0.86, 0.9, 1.0 ), vec3( 1.06, 1.0, 0.9 ), vRoom.x );
    vec3 alb = wallC;
    if ( t == tz ) {
      alb *= uRoomL.y;
      // (a doorway in the back wall, darker, where the seed puts it)
      float dx = mix( -0.3, 0.3, fract( vRoom.x * 7.13 ) );
      if ( abs( p.x - dx ) < 0.12 && p.y < 0.25 ) alb *= 0.45;
    } else if ( t == ty ) alb = rd.y < 0.0 ? uRoomFloor * mix( 0.8, 1.15, vRoom.z ) : uRoomWall * uRoomL.x;
    alb *= mix( 1.0, 0.55, clamp( -p.z, 0.0, 1.0 ) );
    diffuseColor.rgb = alb;
  }`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = -normal; // (the room\'s light: the probe inside the window)')
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = reflectedLight.indirectDiffuse + diffuseColor.rgb * vRoom.y * uRoomK.z * uRoomK.w;
  {
    // (faded out near, dithered: a real room's inside seen there)
    float roomFade = smoothstep( uRoomK.x, uRoomK.y, length( vViewPosition ) );
    if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > roomFade ) discard;
  }
#include <opaque_fragment>`,
      );
  };
}

export class BuildingTrim {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'building trim';
    parent.add(this.group);
    this.tier = TIERS.high;
    this.world = null;
    this.version = -1;
    this.builtAt = -Infinity;
    this.meshes = [];
    const I = RULES.interior;
    const plaster = mat('plaster', { maps: false }).color, wood = mat('wood', { maps: false }).color;
    this.U = {
      uRoomWall: { value: plaster.clone() },
      uRoomFloor: { value: wood.clone() },
      uRoomK: { value: new THREE.Vector4(I.fade[0], I.fade[1], I.lamp, 0) },
      uRoomL: { value: new THREE.Vector4(I.ceiling, I.back, 0, 0) },
    };
    this.stoneM = mat('stone', { rain: 1 });
    this.paintM = mat('paint', { color: 0xffffff });
    this.roomM = matUnique('plaster', { maps: false, rain: 0, settle: 0 });
    patchShader(this.roomM, 'trim:interior', interiorPatch(this.U));
    this.panes = [];
    this.eaves = [];
  }

  /** The quality's preset (render/quality.js TIER_SECTIONS.buildingTrim). */
  configure(P) {
    const T = P?.buildingTrim ?? TIERS.high;
    const was = this.tier;
    this.tier = T;
    if (!was || was.trim !== T.trim || was.interior !== T.interior) this.version = -1;
    // (the trim's seam decals: on by the edge decals' tier, FEAT-366)
    const seams = !!(P?.edgeDecals ?? EDGE_RULES.tiers.high).on;
    if (seams !== this.seams) (this.seams = seams), (this.version = -1);
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.clear();
  }

  clear() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry?.dispose();
      m.dispose?.();
    }
    this.meshes = [];
  }

  /** Each frame: built again when the world's shape changed (at most every rebuildS s); the night's lamps (night 0..1). */
  update(time = 0, night = 0) {
    this.U.uRoomK.value.w = night;
    const w = this.world;
    if (!w) return;
    const v = w.geomVersion ?? 0;
    if (v === this.version) return;
    if (this.version !== -1 && time - this.builtAt < RULES.rebuildS) return;
    this.version = v;
    this.builtAt = time;
    this.build();
  }

  build() {
    this.clear();
    const w = this.world, T = this.tier ?? TIERS.high;
    if (!w || !(T.trim || T.interior)) return;
    this.panes = findPanes(w);
    this.eaves = T.trim ? findEaves(w) : [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    const add = (geo, material, items, place, name) => {
      if (!items.length) return null;
      const M = new THREE.InstancedMesh(geo, material, items.length);
      M.name = name;
      items.forEach((it, k) => place(it, k, M));
      M.instanceMatrix.needsUpdate = true;
      if (M.instanceColor) M.instanceColor.needsUpdate = true;
      M.computeBoundingSphere();
      M.castShadow = name !== 'trim:rooms';
      M.receiveShadow = true;
      cullDynamic(M, { pad: 0.2 });
      this.group.add(M);
      this.meshes.push(M);
      return M;
    };
    if (T.trim) {
      const boxes = trimBoxes(this.panes);
      const stone = boxes.filter((b) => b.kind !== 'frame'), paint = boxes.filter((b) => b.kind === 'frame');
      const placeBox = (b, k, M) => {
        M.setMatrixAt(k, m4.compose(pos.fromArray(b.c), q.identity(), sc.fromArray(b.s)));
        M.setColorAt(k, colourOf(b.wall, b.kind === 'frame' ? 'frame' : 'sill'));
      };
      add(new THREE.BoxGeometry(1, 1, 1), this.stoneM, stone, placeBox, 'trim:stone');
      // the fascia boards: on each roof edge voxel's outer face, hanging from its top
      const h = w.h, [fh, ft] = RULES.eaves.fascia;
      const fascia = this.eaves.map((e) => {
        const cx = (e.x + 0.5) * h + e.dx * (h / 2 + ft / 2), cz = (e.z + 0.5) * h + e.dz * (h / 2 + ft / 2), cy = (e.y + 1) * h - fh / 2;
        return { kind: 'fascia', wall: null, c: [cx, cy, cz], s: e.dx ? [ft, fh, h] : [h, fh, ft] };
      });
      add(new THREE.BoxGeometry(1, 1, 1), this.paintM, [...paint, ...fascia], (b, k, M) => {
        M.setMatrixAt(k, m4.compose(pos.fromArray(b.c), q.identity(), sc.fromArray(b.s)));
        M.setColorAt(k, colourOf(b.wall, 'frame'));
      }, 'trim:paint');
      // the seams where the trim meets the wall and its members meet (FEAT-366): one merged mesh, faded by distance
      const S = this.seams !== false ? paneSeams(this.panes) : null;
      if (S) {
        const D = new EdgeDecals(S, { always: true });
        D.name = 'trim:seams';
        this.group.add(D);
        this.meshes.push(D);
      }
    }
    if (T.interior && this.panes.length) {
      const I = RULES.interior, room = new Float32Array(this.panes.length * 4);
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.setAttribute('aRoom', new THREE.InstancedBufferAttribute(room, 4));
      const up = new THREE.Vector3(0, 1, 0);
      add(geo, this.roomM, this.panes, (p, k, M) => {
        const um = (p.u0 + p.u1) / 2, vm = (p.v0 + p.v1) / 2, a = p.inner - p.s * I.inset;
        const r0 = rand(p.axis === 'x' ? a : um, vm, p.axis === 'x' ? um : a);
        const depth = I.depth[0] + (I.depth[1] - I.depth[0]) * rand(um, vm, a, 1);
        // (the quad faces out of the house: +z its outside, −z into the room)
        q.setFromAxisAngle(up, Math.atan2(p.axis === 'x' ? p.s : 0, p.axis === 'z' ? p.s : 0));
        pos.set(p.axis === 'x' ? a : um, vm, p.axis === 'x' ? um : a);
        M.setMatrixAt(k, m4.compose(pos, q, sc.set(p.u1 - p.u0, p.v1 - p.v0, depth)));
        room.set([r0, rand(um, vm, a, 2) < I.lit ? 1 : 0, rand(um, vm, a, 3), 0], k * 4);
      }, 'trim:rooms');
    }
  }

  dispose() {
    this.clear();
    this.group.parent?.remove(this.group);
    this.roomM.dispose();
  }
}
