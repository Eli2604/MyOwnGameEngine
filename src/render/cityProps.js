import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { material } from './pbr.js';
import { MAT } from '../sim/materials.js';
import { mat } from './materials.js';
import { whenIsOn } from '../models/lightWhen.js';
import { worldLampCtx } from '../models/pieceLightWorld.js';

/**
 * A city's street furniture as modelled props (phase AV): on the city's metre grid a lamp post
 * was a stack of 1 m voxels. From the streets (src/city/streets.js, world.city.S), instanced:
 *
 *  - lamp posts along one side of every road every ~30 m (where models/cityStreets.js put its
 *    voxel ones on a fine grid; on the coarse one it leaves them to this): a cast base, a tapered
 *    pole, a swept arm and a lantern head with its glass under it;
 *  - a litter bin by every second post, a bench (timber slats on cast-iron ends) by every third,
 *    facing the road;
 *  - bollards at the corners, where the pavements meet the crossings;
 *  - on the flat roofs (not the houses' gables): air-conditioning units, vent stacks with their
 *    cowls, a skylight or two on the bigger ones (the roof itself drawn as ballast gravel:
 *    render/worldSurface.js streetLayer);
 *  - a canopy over a block's main entrance (on the coarse grid only: models/cityBuilding.js lays a
 *    thin slab of voxels on a fine one, and leaves it out at a metre, where it was a metre-thick
 *    lump): a slab on two tie rods to the wall above it, a painted fascia along its front edge;
 *  - the windows: the city's panes are its glass voxels, a metre each; round every pane that
 *    looks out a frame (its jambs, head and a mullion, standing a few cm proud of the wall) and a
 *    sill under it, so a facade reads as windows set in a wall, not a grid of dark blobs (the pane
 *    itself the library's glass: dark, mirroring the sky).
 *
 * Painted dark green-grey metal (the library's steel and iron), timber slats, a little dirt.
 *
 *   const P = new CityProps(parent); P.update(world)   (each frame: builds once a city is there)
 */
export class CityProps {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'cityProps';
    parent.add(this.group);
    this.built = null;
    const paint = material('steel', { color: '#3a4a42', roughness: 1.6, metalness: 0.35, space: 'object' });
    const iron = material('wroughtIron', { color: '#2a2e2c', space: 'object' });
    const wood = material('timberPlanks', { color: '#a77a52', scale: 0.4, space: 'object' });
    const glass = mat('glass', { color: 0xfff2d0, emissive: 0xffd9a0, emissiveIntensity: 0.25, rough: 0.2, transparent: false, opacity: 1 });
    const pale = material('steel', { color: '#c9ccc8', roughness: 1.8, metalness: 0.3, space: 'object' });
    const pane = material('glass', { transparent: false, roughness: 0.15, space: 'object' });
    this.parts = {
      post: { geo: lampPost(), mat: paint },
      lens: { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.02, 12).translate(-1.05, 5.86, 0), mat: glass },
      bin: { geo: litterBin(), mat: paint },
      benchWood: { geo: benchSlats(), mat: wood },
      benchIron: { geo: benchEnds(), mat: iron },
      bollard: { geo: bollard(), mat: iron },
      ac: { geo: acUnit(), mat: pale },
      acFan: { geo: new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16).translate(0, 0.92, 0), mat: iron },
      vent: { geo: ventStack(), mat: pale },
      skyFrame: { geo: skylightFrame(), mat: pale },
      skyGlass: { geo: skylightGlass(), mat: pane },
      canopy: { geo: canopySlab(), mat: material('concrete', { color: '#d9d7d2', space: 'object' }) },
      // (its fascia and rods painted a light grey, matt: in the lamp posts' black paint the fascia hid
      // the slab and the canopy drew as a black bar across the front; as brushed steel (metalness 0.6)
      // it mirrored the dusk sky and the street and still drew as a dark navy bar)
      canopyMetal: { geo: canopyMetal(), mat: material('steel', { color: '#d0d2cf', roughness: 1.8, metalness: 0.05, space: 'object' }) },
      winFrame: { geo: null, mat: material('steel', { color: '#e4e2dc', roughness: 2.2, metalness: 0.05, space: 'object' }) },
      winSill: { geo: null, mat: material('stoneAshlar', { color: '#d8d4cc', scale: 0.5, space: 'object' }) },
    };
  }

  update(world) {
    const city = world?.city;
    if (!city?.S) return;
    // (the lamp lenses: lit by night, dark by day: models/lightWhen.js)
    this.parts.lens.mat.emissiveIntensity = whenIsOn('night', worldLampCtx(world)) ? 0.9 : 0.05;
    if (this.built === city) return;
    this.build(world, city);
  }

  build(world, city) {
    this.dispose();
    this.built = city;
    const S = city.S;
    const { nx, nz, h, colTop } = world;
    const yAt = (x, z) => {
      const i = Math.floor(x / h), k = Math.floor(z / h);
      if (i < 0 || k < 0 || i >= nx || k >= nz) return S.y + h;
      return (colTop[i + nx * k] + 1) * h;
    };
    const at = { post: [], lens: [], bin: [], benchWood: [], benchIron: [], bollard: [], ac: [], acFan: [], vent: [], skyFrame: [], skyGlass: [], canopy: [], canopyMetal: [], winFrame: [], winSill: [] };
    // (yaw: the prop's +x towards the road)
    const put = (kind, x, z, yaw) => at[kind].push([x, yAt(x, z), z, yaw]);
    for (const e of S.edges) {
      const A = S.nodes[e.a];
      const alongX = Math.abs(e.uz) < 1e-6;
      const off = e.halfW + 0.6;
      const n = Math.floor(e.len / 30);
      // the side the lamps stand on (as models/cityStreets.js: +z of a road along x, +x of one along z)
      const sx = alongX ? 0 : 1, sz = alongX ? 1 : 0;
      const yawRoad = Math.atan2(sz, -sx); // (+x of the prop towards the road: -side)
      for (let k = 1; k < n; k++) {
        const s = (e.len * k) / n;
        const x = A.x + e.ux * s + sx * off, z = A.z + e.uz * s + sz * off;
        put('post', x, z, yawRoad);
        put('lens', x, z, yawRoad);
        const tx = e.ux, tz = e.uz;
        if (k % 2 === 0) put('bin', x + tx * 1.4 + sx * 0.25, z + tz * 1.4 + sz * 0.25, yawRoad);
        if (k % 3 === 1) {
          const bx = x - tx * 3.5 + sx * 0.9, bz = z - tz * 3.5 + sz * 0.9;
          put('benchWood', bx, bz, yawRoad);
          put('benchIron', bx, bz, yawRoad);
        }
      }
      // bollards at the corners: across the pavement's end by each crossing
      for (const [N, sg, base] of [[A, 1, 0], [S.nodes[e.b], -1, e.len]]) {
        if (N.deg < 3) continue;
        const cw = N.cw?.get(e.i);
        if (!(cw > 0)) continue;
        const s = base + sg * (cw + 2.2);
        for (const side of [-1, 1]) {
          const px = -e.uz * side, pz = e.ux * side;
          for (const d of [0, 1.2]) {
            const o = e.halfW + 0.35;
            put('bollard', A.x + e.ux * (s + sg * d) + px * o, A.z + e.uz * (s + sg * d) + pz * o, 0);
          }
        }
      }
    }
    // the flat roofs' plant
    const [ox, , oz] = S.O ?? [0, 0, 0];
    for (const b of city.layout?.buildings ?? []) {
      if (b.kind === 'house' || !b.rect) continue;
      const [x0, z0, x1, z1] = b.rect.map((v, i) => v + (i % 2 ? oz : ox));
      const w = x1 - x0, d = z1 - z0;
      // (a canopy over its main entrance, out from the wall it faces the street by: on the coarse grid)
      const out = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[b.facing];
      const E = b.entrances?.find((q) => q.kind === 'main' && !q.floor) ?? null;
      if (h > 0.3 && out && E) {
        const yaw = Math.atan2(-out[1], out[0]);
        for (const kind of ['canopy', 'canopyMetal']) at[kind].push([E.p[0] + ox, yAt(E.p[0] + ox + out[0] * 1.5, E.p[1] + oz + out[1] * 1.5), E.p[1] + oz, yaw]);
      }
      if (w < 6 || d < 6) continue;
      let seed = (b.seed ?? 1) * 9301 + 49297;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const inner = (m) => [x0 + m + rnd() * (w - 2 * m), z0 + m + rnd() * (d - 2 * m)];
      const nAc = 1 + Math.floor(rnd() * Math.min(4, (w * d) / 120));
      const yaw = rnd() < 0.5 ? 0 : Math.PI / 2;
      for (let k = 0; k < nAc; k++) {
        const [x, z] = inner(2.2);
        put('ac', x, z, yaw);
        put('acFan', x, z, yaw);
      }
      for (let k = 0, n = 2 + Math.floor(rnd() * 3); k < n; k++) {
        const [x, z] = inner(1.2);
        put('vent', x, z, rnd() * 6.28);
      }
      if (w * d > 300)
        for (let k = 0, n = 1 + Math.floor(rnd() * 2); k < n; k++) {
          const [x, z] = inner(3);
          put('skyFrame', x, z, yaw);
          put('skyGlass', x, z, yaw);
        }
    }
    // the windows: every glass voxel of a building's outer walls with air outside it
    this.parts.winFrame.geo ??= windowFrame(h);
    this.parts.winSill.geo ??= new THREE.BoxGeometry(0.1, 0.06, h + 0.12).translate(0.05, 0.03, 0);
    const G = MAT.glass, { ny, mat } = world;
    const id = (x, y, z) => (x < 0 || z < 0 || x >= nx || z >= nz || y < 0 || y >= ny ? -1 : x + nx * (y + ny * z));
    const seen = new Set();
    for (const b of city.layout?.buildings ?? []) {
      if (!b.rect) continue;
      const x0 = Math.floor((b.rect[0] + ox) / h) - 1, z0 = Math.floor((b.rect[1] + oz) / h) - 1;
      const x1 = Math.ceil((b.rect[2] + ox) / h) + 1, z1 = Math.ceil((b.rect[3] + oz) / h) + 1;
      const yTop = Math.min(ny - 1, Math.ceil((S.y + (b.height ?? 30) + 2) / h));
      for (let z = Math.max(0, z0); z <= Math.min(nz - 1, z1); z++)
        for (let x = Math.max(0, x0); x <= Math.min(nx - 1, x1); x++) {
          // (the perimeter band only: the walls)
          if (x > x0 + 2 && x < x1 - 2 && z > z0 + 2 && z < z1 - 2) continue;
          for (let y = 0; y <= yTop; y++) {
            const i = id(x, y, z);
            if (i < 0 || mat[i] !== G || seen.has(i)) continue;
            seen.add(i);
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const o = id(x + dx, y, z + dz);
              if (o < 0 || mat[o] !== 0) continue;
              // (the face's middle; +x of the frame outwards)
              const fx = (x + 0.5 + dx * 0.5) * h, fz = (z + 0.5 + dz * 0.5) * h, fy = y * h;
              const yaw = Math.atan2(-dz, dx);
              at.winFrame.push([fx, fy, fz, yaw]);
              // (a sill under the lowest pane of a window)
              if (mat[id(x, y - 1, z)] !== G) at.winSill.push([fx, fy - 0.03, fz, yaw]);
            }
          }
        }
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const [kind, list] of Object.entries(at)) {
      if (!list.length) continue;
      const { geo, mat } = this.parts[kind];
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      // (y given: as it is (the windows); else on the ground there, yAt)
      list.forEach(([x, y, z, yaw], i) => mesh.setMatrixAt(i, m4.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), one)));
      mesh.castShadow = kind !== 'lens';
      mesh.receiveShadow = true;
      mesh.name = `cityProps.${kind}`;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  dispose() {
    for (const m of [...this.group.children]) {
      this.group.remove(m);
      m.dispose?.();
    }
    this.built = null;
  }
}

// ---- the props' shapes (metres; y up from the pavement; +x towards the road)

function lampPost() {
  const g = [];
  // the cast base: a fluted drum, a collar
  g.push(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 12).translate(0, 0.35, 0));
  g.push(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 12).translate(0, 0.74, 0));
  // the pole, tapering
  g.push(new THREE.CylinderGeometry(0.055, 0.09, 5.2, 10).translate(0, 3.3, 0));
  // the arm: out and a little up towards the road, in three bends
  const pts = [new THREE.Vector3(0, 5.6, 0), new THREE.Vector3(-0.35, 5.95, 0), new THREE.Vector3(-0.8, 6.05, 0), new THREE.Vector3(-1.05, 6.0, 0)];
  g.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.04, 6));
  g.push(new THREE.CylinderGeometry(0.06, 0.055, 0.2, 10).translate(0, 5.8, 0));
  // the lantern head: a shallow hood over the glass
  g.push(new THREE.CylinderGeometry(0.08, 0.24, 0.14, 12).translate(-1.05, 5.95, 0));
  g.push(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 12).translate(-1.05, 5.88, 0));
  return merge(g);
}

function litterBin() {
  const g = [];
  g.push(new THREE.CylinderGeometry(0.25, 0.22, 0.82, 14, 1, true).translate(0, 0.45, 0));
  g.push(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14).translate(0, 0.05, 0));
  // the lid, domed, with its slot's lip
  g.push(new THREE.CylinderGeometry(0.2, 0.27, 0.08, 14).translate(0, 0.9, 0));
  g.push(new THREE.SphereGeometry(0.2, 14, 5, 0, Math.PI * 2, 0, Math.PI / 3).scale(1, 0.5, 1).translate(0, 0.92, 0));
  // its post, to the side
  g.push(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).translate(0, 0.45, -0.3));
  return merge(g);
}

function benchSlats() {
  const g = [];
  // the seat: four slats; the back: three, leaning
  for (let k = 0; k < 4; k++) g.push(new THREE.BoxGeometry(0.085, 0.035, 1.8).translate(-0.18 + k * 0.1, 0.45, 0));
  for (let k = 0; k < 3; k++) {
    const b = new THREE.BoxGeometry(0.03, 0.085, 1.8);
    b.rotateZ(-0.25);
    b.translate(0.2 + k * 0.025, 0.6 + k * 0.11, 0);
    g.push(b);
  }
  return merge(g);
}

function benchEnds() {
  const g = [];
  for (const z of [-0.75, 0.75]) {
    g.push(new THREE.BoxGeometry(0.06, 0.45, 0.05).translate(-0.2, 0.22, z));
    g.push(new THREE.BoxGeometry(0.06, 0.45, 0.05).translate(0.17, 0.22, z));
    g.push(new THREE.BoxGeometry(0.46, 0.05, 0.05).translate(0, 0.43, z));
    const back = new THREE.BoxGeometry(0.05, 0.42, 0.05);
    back.rotateZ(-0.25);
    back.translate(0.23, 0.66, z);
    g.push(back);
    // the armrest
    g.push(new THREE.BoxGeometry(0.4, 0.04, 0.06).translate(0, 0.66, z));
  }
  return merge(g);
}

function bollard() {
  const g = [];
  g.push(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 10).translate(0, 0.425, 0));
  g.push(new THREE.SphereGeometry(0.085, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.85, 0));
  g.push(new THREE.TorusGeometry(0.09, 0.012, 4, 12).rotateX(Math.PI / 2).translate(0, 0.72, 0));
  return merge(g);
}

function windowFrame(h) {
  // a pane's surround, h a side, in the plane x = 0 (the wall's face), standing out to +x: the
  // jambs, the head and the bottom rail, a mullion down the middle, a transom at two thirds
  const g = [], t = 0.07, d = 0.06;
  g.push(new THREE.BoxGeometry(d, h, t).translate(d / 2, h / 2, -h / 2 + t / 2));
  g.push(new THREE.BoxGeometry(d, h, t).translate(d / 2, h / 2, h / 2 - t / 2));
  g.push(new THREE.BoxGeometry(d, t, h).translate(d / 2, h - t / 2, 0));
  g.push(new THREE.BoxGeometry(d, t, h).translate(d / 2, t / 2, 0));
  g.push(new THREE.BoxGeometry(d * 0.7, h, 0.04).translate(d * 0.35, h / 2, 0));
  g.push(new THREE.BoxGeometry(d * 0.7, 0.04, h).translate(d * 0.35, h * 0.68, 0));
  return merge(g);
}

/** A roof's air-conditioning unit (also render/officeDress.js's). */
export function acUnit() {
  const g = [];
  // the casing on its rails, louvres down its sides, the fan's shroud on top
  g.push(new THREE.BoxGeometry(1.3, 0.8, 0.9).translate(0, 0.5, 0));
  for (const z of [-0.3, 0.3]) g.push(new THREE.BoxGeometry(1.5, 0.1, 0.08).translate(0, 0.05, z));
  for (let k = 0; k < 7; k++) g.push(new THREE.BoxGeometry(0.02, 0.5, 0.92).translate(-0.6 + k * 0.2, 0.5, 0));
  g.push(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16, 1, true).translate(0, 0.92, 0));
  return merge(g);
}

/** A vent stack with its cowl (also render/officeDress.js's). */
export function ventStack() {
  const g = [];
  g.push(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10).translate(0, 0.45, 0));
  g.push(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10).translate(0, 0.02, 0));
  // the cowl: a cap held over the pipe's mouth
  g.push(new THREE.ConeGeometry(0.2, 0.14, 10).translate(0, 1.05, 0));
  for (const a of [0, 2.1, 4.2]) g.push(new THREE.BoxGeometry(0.015, 0.1, 0.015).translate(Math.cos(a) * 0.1, 0.94, Math.sin(a) * 0.1));
  return merge(g);
}

function skylightFrame() {
  const g = [];
  // an upstand round the opening, the glazing's ridge and hips
  g.push(new THREE.BoxGeometry(2.4, 0.3, 0.12).translate(0, 0.15, -0.94));
  g.push(new THREE.BoxGeometry(2.4, 0.3, 0.12).translate(0, 0.15, 0.94));
  g.push(new THREE.BoxGeometry(0.12, 0.3, 2.0).translate(-1.14, 0.15, 0));
  g.push(new THREE.BoxGeometry(0.12, 0.3, 2.0).translate(1.14, 0.15, 0));
  g.push(new THREE.BoxGeometry(2.3, 0.05, 0.05).translate(0, 0.62, 0));
  return merge(g);
}

function skylightGlass() {
  // a ridge of two panes over the opening
  const g = [];
  for (const s of [-1, 1]) {
    const p = new THREE.PlaneGeometry(2.25, 1.02);
    p.rotateX(-Math.PI / 2 + s * 0.33);
    p.translate(0, 0.46, s * 0.47);
    g.push(p);
  }
  return merge(g);
}

/** A canopy's slab: 1.4 m out from the wall (+x), 3 m wide, its underside 2.8 m up. */
export function canopySlab() {
  return new THREE.BoxGeometry(1.4, 0.14, 3).translate(0.7, 2.87, 0);
}
function canopyMetal() {
  const g = [new THREE.BoxGeometry(0.05, 0.26, 3.04).translate(1.42, 2.88, 0)];
  // two tie rods from the wall 1.3 m above the slab down to its front edge
  for (const z of [-1.2, 1.2]) {
    const rod = new THREE.CylinderGeometry(0.02, 0.02, Math.hypot(1.35, 1.25), 6);
    rod.rotateZ(Math.atan2(1.35, 1.25));
    rod.translate(0.68, 2.94 + 0.62, z);
    g.push(rod, new THREE.BoxGeometry(0.03, 0.18, 0.12).translate(0.015, 4.2, z));
  }
  return merge(g);
}

function merge(list) {
  // (one layout of attributes for all: position, normal, uv)
  const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)), false);
  for (const x of list) x.dispose();
  return g;
}
