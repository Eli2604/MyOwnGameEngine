import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { material } from './pbr.js';
import { MAT } from '../sim/materials.js';
import { mat } from './materials.js';
import { whenIsOn } from '../sim/lightWhen.js';
import { worldLampCtx } from '../rig/pieceLightWorld.js';
import { fileShape, fileShapesReady, drawsShapesFrom } from './fileShapes.js';
// (its fire hydrants and speed limit signs, by rung; the lamps where src/world/gen/city/streetKit.js knows them: FEAT-412)
import { StreetKitProps } from './streetKit.js';
import { lampStations } from '../world/gen/city/streetKit.js';

/**
 * The props' shapes are library files (WP-L: made by git e0001b44:scripts/makeRenderFiles.mjs from the code that made them here,
 * git e0001b44:scripts/renderFiles/cityProps.mjs): props/city/lamp-post, litter-bin, bench, bollard, ac-unit, vent-stack, skylight
 * and entrance-canopy, each piece one shared geometry (render/fileShapes.js); their looks are drawn here. The window
 * frames and sills stay made here: their size is the voxel's.
 */
export const CITY_PROP_FILES = { lamp: 'props/city/lamp-post', bin: 'props/city/litter-bin', bench: 'props/city/bench', bollard: 'props/city/bollard', ac: 'props/city/ac-unit', vent: 'props/city/vent-stack', skylight: 'props/city/skylight', canopy: 'props/city/entrance-canopy' };
/** [file, piece] of each kind of prop drawn here. */
drawsShapesFrom(Object.values(CITY_PROP_FILES));
const SHAPE_OF = {
  post: ['lamp', 'Post'],
  lens: ['lamp', 'Lens'],
  bin: ['bin', 'Bin'],
  benchWood: ['bench', 'Slats'],
  benchIron: ['bench', 'Ends'],
  bollard: ['bollard', 'Bollard'],
  ac: ['ac', 'Casing'],
  acFan: ['ac', 'Fan'],
  vent: ['vent', 'Stack'],
  skyFrame: ['skylight', 'Frame'],
  skyGlass: ['skylight', 'Glass'],
  canopy: ['canopy', 'Slab'],
  canopyMetal: ['canopy', 'Fascia'],
};

/**
 * A city's street furniture as modelled props (phase AV): on the city's metre grid a lamp post
 * was a stack of 1 m voxels. From the streets (src/world/gen/city/streets.js, world.city.S), instanced:
 *
 *  - lamp posts along one side of every road every ~30 m (where library/models/cityStreets.json put its
 *    voxel ones on a fine grid; on the coarse one it leaves them to this): a cast base, a tapered
 *    pole, a swept arm and a lantern head with its glass under it;
 *  - a litter bin by every second post, a bench (timber slats on cast-iron ends) by every third,
 *    facing the road;
 *  - bollards at the corners, where the pavements meet the crossings;
 *  - fire hydrants along the pavements and speed limit signs at the roads' entries (FEAT-412: render/streetKit.js,
 *    drawn by the eye's distance, its own group);
 *  - on the flat roofs (not the houses' gables): air-conditioning units, vent stacks with their
 *    cowls, a skylight or two on the bigger ones (the roof itself drawn as ballast gravel:
 *    render/worldSurface.js streetLayer);
 *  - a canopy over a block's main entrance (on the coarse grid only: library/models/cityBuilding.json lays a
 *    thin slab of voxels on a fine one, and leaves it out at a metre, where it was a metre-thick
 *    lump): a slab on two tie rods to the wall above it, a painted fascia along its front edge;
 *  - the windows: the city's panes are its glass voxels, a metre each; round every pane that
 *    looks out a frame (its jambs, head and a mullion, standing a few cm proud of the wall) and a
 *    sill under it, so a facade reads as windows set in a wall, not a grid of dark blobs (the pane
 *    itself the library's glass: dark, mirroring the sky).
 *
 * Painted dark green-grey metal (the library's steel and iron), timber slats, a little dirt.
 *
 *   const P = new CityProps(parent); P.update(world, eye)   (each frame: builds once a city is there; eye [x, y, z]: the street kit's rungs)
 */
export class CityProps {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'cityProps';
    parent.add(this.group);
    this.built = null;
    this.kit = new StreetKitProps(parent);
    const paint = material('steel', { color: '#3a4a42', roughness: 1.6, metalness: 0.35, space: 'object' });
    const iron = material('wroughtIron', { color: '#2a2e2c', space: 'object' });
    const wood = material('timberPlanks', { color: '#a77a52', scale: 0.4, space: 'object' });
    const glass = mat('glass', { color: 0xfff2d0, emissive: 0xffd9a0, emissiveIntensity: 0.25, rough: 0.2, transparent: false, opacity: 1 });
    const pale = material('steel', { color: '#c9ccc8', roughness: 1.8, metalness: 0.3, space: 'object' });
    const pane = material('glass', { transparent: false, roughness: 0.15, space: 'object' });
    this.parts = {
      post: { geo: null, mat: paint },
      lens: { geo: null, mat: glass },
      bin: { geo: null, mat: paint },
      benchWood: { geo: null, mat: wood },
      benchIron: { geo: null, mat: iron },
      bollard: { geo: null, mat: iron },
      ac: { geo: null, mat: pale },
      acFan: { geo: null, mat: iron },
      vent: { geo: null, mat: pale },
      skyFrame: { geo: null, mat: pale },
      skyGlass: { geo: null, mat: pane },
      canopy: { geo: null, mat: material('concrete', { color: '#d9d7d2', space: 'object' }) },
      // (its fascia and rods painted a light grey, matt: in the lamp posts' black paint the fascia hid
      // the slab and the canopy drew as a black bar across the front; as brushed steel (metalness 0.6)
      // it mirrored the dusk sky and the street and still drew as a dark navy bar)
      canopyMetal: { geo: null, mat: material('steel', { color: '#d0d2cf', roughness: 1.8, metalness: 0.05, space: 'object' }) },
      winFrame: { geo: null, mat: material('steel', { color: '#e4e2dc', roughness: 2.2, metalness: 0.05, space: 'object' }) },
      winSill: { geo: null, mat: material('stoneAshlar', { color: '#d8d4cc', scale: 0.5, space: 'object' }) },
    };
  }

  update(world, eye = null) {
    const city = world?.city;
    if (!city?.S) return;
    // (the lamp lenses: lit by night, dark by day: sim/lightWhen.js)
    this.parts.lens.mat.emissiveIntensity = whenIsOn('night', worldLampCtx(world)) ? 0.9 : 0.05;
    if (this.built === city) {
      this.kit.update(eye);
      return;
    }
    // (built once its files are in)
    if (!this.filesReady()) return;
    for (const [kind, [file, piece]] of Object.entries(SHAPE_OF)) this.parts[kind].geo = fileShape(CITY_PROP_FILES[file], piece);
    this.build(world, city);
  }

  /** Its props' files read (render/fileShapes.js). */
  filesReady() {
    return fileShapesReady(Object.values(CITY_PROP_FILES)) && this.kit.filesReady();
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
      // (every ~30 m, the side the lamps stand on as library/models/cityStreets.json: +z of a road along x, +x of one along z;
      // src/world/gen/city/streetKit.js lampStations, its hydrants kept clear of them)
      const lamps = lampStations(S, e);
      for (let i = 0; i < lamps.length; i++) {
        const { x, z, sx, sz } = lamps[i];
        const k = i + 1;
        const yawRoad = Math.atan2(sz, -sx); // (+x of the prop towards the road: -side)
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
    // the fire hydrants and speed limit signs (render/streetKit.js: drawn by the eye's distance)
    this.kit.build(city, yAt);
    // the park's benches (src/world/life/life.js parkBenches: those resting in the park sit on them; FEAT-292)
    for (const B of city.benches ?? []) {
      put('benchWood', B.x, B.z, B.yaw);
      put('benchIron', B.x, B.z, B.yaw);
    }
    // the parks' lamps and bins along their walks (a park's plan, src/world/gen/city/parks.js; side: away from the walk,
    // the prop's +x toward it as the street's: FEAT-479)
    for (const P of city.parkLamps ?? []) {
      const yaw = Math.atan2(P.side[1], -P.side[0]);
      put('post', P.x, P.z, yaw);
      put('lens', P.x, P.z, yaw);
    }
    for (const P of city.parkBins ?? []) put('bin', P.x, P.z, Math.atan2(P.side[1], -P.side[0]));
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
      // (the lamps' glass casts none; nor the window frames and sills, 6 cm off the wall: ~10 000 of them in the Port
      // city, 0.8 M triangles drawn again into the shadow map for a shadow the map cannot show; FEAT-319)
      mesh.castShadow = !NO_SHADOW.has(kind);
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
    this.kit?.dispose();
    this.built = null;
  }
}

/** The props that throw no shadow (build: mesh.castShadow). */
export const NO_SHADOW = new Set(['lens', 'winFrame', 'winSill']);

// ---- the window frames' shape (metres; the others are files: CITY_PROP_FILES)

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

function merge(list) {
  // (one layout of attributes for all: position, normal, uv)
  const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)), false);
  for (const x of list) x.dispose();
  return g;
}
