import * as THREE from 'three';
import { buildCarrierHull } from './hull.js';
import { F_HIDDEN } from '../sim/world.js';
import { material } from './pbr.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from './materials.js';

/**
 * A unit gable (WP-ISLANDS3: a house's roof at the far LOD) in the box's frame: its foot 0..1 in x and z, its ridge
 * along x at z 0.5, 1 high; two slopes, two ends and its foot (8 triangles), each face its own normal.
 */
export function gableGeometry() {
  const P = (x, y, z) => [x, y, z];
  const a = P(0, 0, 0), b = P(1, 0, 0), c = P(1, 0, 1), d = P(0, 0, 1), r0 = P(0, 1, 0.5), r1 = P(1, 1, 0.5);
  const tris = [[d, c, r1], [d, r1, r0], [b, a, r0], [b, r0, r1], [a, d, r0], [c, b, r1], [a, b, c], [a, c, d]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat(2)), 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Cheap stand-ins for the zones you are not in (seen from the jet): the other
 * ship / island as columns from the sea up to the top of each voxel column,
 * coloured like the top voxel. Zones not built yet get a simple placeholder.
 */
export class ProxyRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = new Map(); // zone name -> { obj, version }
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
    this.gable = gableGeometry();
    this.mat = mat('rock', { color: 0xffffff, rough: 0.9, vary: 0, maps: false });
  }

  /**
   * zones: [{ name, offset: [x,y,z] relative to the active zone, world?, hint?, size, sea }];
   * hint.cell: the columns' size (m; ~0.8 by default, finer for the places of a world)
   */
  update(zones) {
    const keep = new Set();
    const t = performance.now();
    let stale = 0;
    for (const z of zones) {
      keep.add(z.name);
      let it = this.items.get(z.name);
      // (one put aside or made ahead for this world: the area you just left, its stand-in made on the way to
      // the border (prepare), not in the frame of the crossing, 17 ms on the harbour; PLAN3 GF)
      const st = !it && this.stash?.get(z.name);
      if (st && st.world === (z.world ?? null)) {
        this.stash.delete(z.name);
        it = st;
        it.t = t; // (made again, if its world changed while it was aside, 2 s on: not in the crossing's frames)
        this.items.set(z.name, it);
        this.group.add(it.obj);
        it.obj.visible = it.allowed;
      }
      // (a place of a world seen from afar (render/farView.js, FEAT-318): its far rung, one instanced mesh of boxes,
      // built or not: the columns of a kilometre-wide place were hundreds of thousands of instances)
      const far = z.far ?? null;
      const version = far ? -2 : z.world ? z.world.geomVersion : -1;
      // (another world, or none before: made now; the same world changed since (a crater, a fire's
      // char): made again once it is 2 s old, one a call: a stand-in far off a moment behind)
      const redo = far ? !it || it.far !== far : !it || it.far || it.world !== (z.world ?? null) || (it.version !== version && t - (it.t ?? 0) > 2000 && !stale++);
      if (redo) {
        if (it) this.drop(it);
        it = { obj: far ? this.farMesh(far) : z.world ? this.built(z) : this.placeholder(z), version, world: far ? null : z.world ?? null, far, t, allowed: it?.allowed ?? true, covered: false };
        this.items.set(z.name, it);
        this.group.add(it.obj);
        it.obj.visible = it.allowed;
      }
      it.zone = z; // (its place: render/scenery.js draws its real scenery close up)
      it.obj.position.set(...z.offset);
    }
    for (const [name, it] of this.items)
      if (!keep.has(name)) {
        this.items.delete(name);
        this.put(name, it);
      }
  }

  /** A stand-in no longer listed (the area you walked into) put aside, built, for when it is listed again. */
  put(name, it) {
    if (!it.world) return this.drop(it);
    this.group.remove(it.obj);
    this.stash ??= new Map();
    const old = this.stash.get(name);
    if (old && old !== it) this.drop(old);
    this.stash.delete(name);
    this.stash.set(name, it);
    while (this.stash.size > 4) {
      const [n0, o] = this.stash.entries().next().value;
      this.stash.delete(n0);
      this.drop(o);
    }
  }

  /**
   * A zone's stand-in made ahead (z as update's), put aside till it is listed: the area you are in, made on
   * your way to a border (main.js prepareNext), so the crossing's frame does not make it. Whether it is made.
   */
  prepare(z) {
    // (a far rung: made when listed, a few hundred boxes)
    if (!z.world || z.far || this.items.has(z.name)) return true;
    const st = this.stash?.get(z.name);
    if (st?.world === z.world) return true;
    this.put(z.name, { obj: this.built(z), version: z.world.geomVersion, world: z.world, t: performance.now(), allowed: true, covered: false });
    return true;
  }

  /** Show or hide a zone's stand-in (a place far off is drawn as its box: render/places.js). */
  setVisible(name, v) {
    const it = this.items.get(name);
    if (!it) return;
    it.allowed = v;
    it.obj.visible = v && !it.covered;
  }

  /** Whether a zone's stand-in is drawn by its real scenery instead (render/scenery.js). */
  setCovered(name, c) {
    const it = this.items.get(name);
    if (!it) return;
    it.covered = c;
    it.obj.visible = it.allowed && !c;
  }

  drop(it) {
    this.group.remove(it.obj);
    it.obj.traverse?.((o) => {
      if (o.isInstancedMesh) o.dispose?.();
      if (o.geometry && o.geometry !== this.box && o.geometry !== this.gable) o.geometry.dispose();
    });
  }

  /**
   * A built place's stand-in: its columns; a giant statue's place (hint.shape 'statue') its columns
   * only up to its rock, the figure itself the smooth stand-in (statueStandIn): in columns of
   * ~0.8 m it was a blocky voxel statue on the skyline from the quay.
   */
  built(z) {
    if (z.hint?.shape !== 'statue') return this.fromWorld(z.world, z.sea, z.hint?.cell);
    const k = (z.hint.height ?? 24) / 24;
    const g = new THREE.Group();
    g.add(this.fromWorld(z.world, z.sea, z.hint?.cell, (z.sea ?? 0) + STATUE_ROCK * k));
    g.add(statueStandIn(z.hint, z.sea ?? 0));
    return g;
  }

  fromWorld(w, seaLevel, cell = 0.8, maxTop = Infinity) {
    const s = Math.max(1, Math.round(cell / w.h)); // ~0.8 m columns
    const { nx, nz, ny, h } = w;
    const base = seaLevel ?? 0;
    const cols = [];
    // a ship drawn round its simulated slice (render/hull.js): drawn the same here, and only
    // what stands above its deck (the island, aircraft) as columns
    const ship = (w.props ?? []).find((q) => q.type === 'carrierHull');
    const above = ship ? ship.p[1] + ship.D + 0.3 : -Infinity;
    for (let z = 0; z < nz; z += s)
      for (let x = 0; x < nx; x += s) {
        let top = -1;
        let ti = -1;
        for (let dz = 0; dz < s && z + dz < nz; dz++)
          for (let dx = 0; dx < s && x + dx < nx; dx++) {
            let t = w.colTop[x + dx + nx * (z + dz)];
            // (under what is drawn as a mesh, not as voxels: the wash on a line, a torch)
            while (t > 0 && (w.flags[w.idx(x + dx, t, z + dz)] & F_HIDDEN || !w.mat[w.idx(x + dx, t, z + dz)])) t--;
            if (t > top) {
              top = t;
              ti = w.idx(x + dx, t, z + dz);
            }
          }
        if (top < 1 || (top + 1) * h <= base + 0.05 || (top + 1) * h < above) continue;
        cols.push([x, z, Math.min(maxTop, (top + 1) * h), ti]);
      }
    const mesh = new THREE.InstancedMesh(this.box, this.mat, Math.max(1, cols.length));
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    cols.forEach(([x, z, top, ti], k) => {
      m.makeScale(s * h, top - base, s * h);
      m.setPosition(x * h, base, z * h);
      mesh.setMatrixAt(k, m);
      c.setRGB(w.tint[ti * 3] / 255, w.tint[ti * 3 + 1] / 255, w.tint[ti * 3 + 2] / 255, THREE.SRGBColorSpace);
      mesh.setColorAt(k, c);
    });
    mesh.count = cols.length;
    mesh.castShadow = true;
    void ny;
    if (!ship) return mesh;
    const g = new THREE.Group();
    g.add(mesh);
    const hull = buildCarrierHull(ship);
    hull.position.set(...ship.p);
    hull.rotation.y = ship.heading ?? 0;
    g.add(hull);
    return g;
  }

  /**
   * A far rung (render/farView.js farRung: boxes { x, y, z, w, h, d, rot, color }, x and z a box's middle, y its foot):
   * one instanced mesh of the stand-ins' box, in their colours. No shadows.
   */
  farMesh(boxes) {
    // (the gables (a house's roof at the far LOD, WP-ISLANDS3) a second instanced mesh of their own shape)
    const gables = boxes.filter((b) => b.shape === 'gable');
    const plain = gables.length ? boxes.filter((b) => b.shape !== 'gable') : boxes;
    const mesh = this.instances(this.box, plain);
    mesh.name = 'far rung';
    if (!boxes.field && !gables.length) return mesh;
    // (its ground a heightfield, render/farView.js farField: an island group's place, WP-ISLANDS2; one mesh more)
    const g = new THREE.Group();
    g.name = 'far rung';
    if (plain.length) g.add(mesh);
    else mesh.dispose();
    if (gables.length) {
      const roofs = this.instances(this.gable, gables);
      roofs.name = 'far rung roofs';
      g.add(roofs);
    }
    if (boxes.field) g.add(this.fieldMesh(boxes.field));
    return g;
  }

  /** One instanced mesh of a unit shape (its corner at 0: the box's, the gable's) for a list of boxes, in their colours. */
  instances(geo, boxes) {
    const mesh = new THREE.InstancedMesh(geo, this.mat, Math.max(1, boxes.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const c = new THREE.Color();
    boxes.forEach((b, k) => {
      q.setFromAxisAngle(up, b.rot ?? 0);
      // (the box's corner at its foot: its middle at x, z)
      p.set(-b.w / 2, 0, -b.d / 2).applyQuaternion(q).add(sc.set(b.x, b.y, b.z));
      m.compose(p, q, sc.set(b.w, b.h, b.d));
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, c.set(b.color));
    });
    mesh.count = boxes.length;
    return mesh;
  }

  /** A far rung's heightfield (farView.js farField: its heights and its cover's colours) as one mesh. No shadows. */
  fieldMesh(F) {
    const { nx, nz, sx, sz } = F;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
    const c = new THREE.Color();
    const cols = F.palette.map((h) => c.set(h).toArray());
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const n = i + nx * k;
        pos.set([(i / (nx - 1)) * sx, F.y[n], (k / (nz - 1)) * sz], n * 3);
        col.set(cols[F.ci[n]] ?? cols[0], n * 3);
      }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let k = 0; k < nz - 1; k++)
      for (let i = 0; i < nx - 1; i++) {
        const a = i + nx * k, b = a + 1, d = a + nx, e = d + 1;
        idx.set([a, d, b, b, d, e], q);
        q += 6;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat('rock', { color: 0xffffff, rough: 0.95, vary: 0, maps: false, vertexColors: true }));
    m.name = 'far rung field';
    return m;
  }

  placeholder(z) {
    const [sx, , sz] = z.size;
    const hint = z.hint ?? {};
    if (hint.shape === 'carrier') {
      // a carrier not built yet: its hull and a block for its island
      const g = new THREE.Group();
      const L = hint.length ?? 40;
      const B = hint.beam ?? 18;
      const Dk = hint.deck ?? 7;
      const hull = buildCarrierHull({ hx: L / 2, hz: B / 2, D: Dk, draft: hint.draft ?? 2.5 });
      const at = hint.at ?? [sx / 2, 0, sz / 2];
      hull.position.set(...at);
      g.add(hull);
      // (its island as the carrier deck's file has it)
      const IL = Math.max(11, B * 0.45);
      const IW = Math.max(4.5, B * 0.15);
      const IH = Math.max(6, B * 0.19) + 3;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(IL, IH, IW), mat('paint', { color: 0x8a8f95, rough: 0.7 }));
      tower.position.set(at[0] + (L / 2) * (L > 80 ? 0.15 : 0.25), at[1] + Dk + IH / 2, at[2] + B / 2 - IW / 2 - 0.75);
      g.add(tower);
      return g;
    }
    // a statue on its rock in the sea (the colossus not built yet): its figure in the round, in stone
    // (a box the place's height stood in the sea for it: a grey slab)
    if (hint.shape === 'statue') return statueStandIn(hint, z.sea ?? 0);
    // (shape 'none': nothing until it is built, its real stand-in then: a film's world hides a place's rough box)
    if (hint.shape === 'none') return new THREE.Group();
    const geo = hint.shape === 'hill' ? new THREE.ConeGeometry(0.5, 1, 24).translate(0.5, 0.5, 0.5) : this.box.clone();
    const mesh = new THREE.Mesh(geo, mat('concrete', { color: new THREE.Color(hint.color ?? '#777777'), rough: 1, maps: false }));
    mesh.scale.set(sx * (hint.fill ?? 0.9), hint.height ?? 4, sz * (hint.fill ?? 0.9));
    const g = new THREE.Group();
    mesh.position.set(sx * 0.05, z.sea ?? 0, sz * 0.05);
    g.add(mesh);
    return g;
  }
}

/**
 * A stand-in for a giant statue on a rock in the sea (hint: at [x, z] in its place's frame, height:
 * to its crown over the sea): the rock, the legs, the robed body, the head, one arm raised with a
 * torch, the other at its side; in the material library's stone. Two draws.
 */
/** The stand-in's rock: its top this high over the sea (m, a 24 m statue's). */
export const STATUE_ROCK = 3.4;
/**
 * The statue stand-in's stone, one for every stand-in made: it is made again as its place's stand-in is (each time
 * new materials were new programs to render/asyncCompile.js, every few seconds, and the scene's readiness went
 * back with each; they were never let go either).
 */
let STATUE_MATS = null;
export function statueStandIn(hint, sea) {
  const H = hint.height ?? 24;
  const k = H / 24;
  const [ax, az] = hint.at ?? [0, 0];
  const cyl = (r0, r1, h, x, y, z, rx = 0, rz = 0) => {
    const g = new THREE.CylinderGeometry(r1 * k, r0 * k, h * k, 14);
    g.translate(0, (h * k) / 2, 0);
    if (rx || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)));
    return g.translate(ax + x * k, sea + y * k, az + z * k);
  };
  const rock = new THREE.CylinderGeometry(7 * k, 9 * k, 5 * k, 11, 2);
  {
    const p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const n = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7);
      p.setXYZ(i, p.getX(i) * n, p.getY(i) + (p.getY(i) > 0 ? 0.6 * Math.sin(a * 5) * k : 0), p.getZ(i) * n);
    }
    rock.translate(ax, sea - 1.5 * k, az);
    rock.computeVertexNormals();
  }
  const head = new THREE.SphereGeometry(1.5 * k, 14, 10).translate(ax, sea + 21.5 * k, az);
  const torch = new THREE.CylinderGeometry(0.9 * k, 0.4 * k, 1.4 * k, 10).translate(ax + 3.2 * k, sea + 27.2 * k, az);
  const body = mergeGeometries([
    cyl(1.1, 1.0, 9, -0.9, 1, 0),
    cyl(1.1, 1.0, 9, 0.9, 1, 0),
    cyl(2.9, 2.2, 10, 0, 9.5, 0), // (the robe and the chest)
    cyl(0.8, 0.8, 1.2, 0, 19.5, 0), // (the neck)
    cyl(0.75, 0.6, 7.5, 2.4, 17.8, 0, 0, -0.18), // (the raised arm)
    cyl(0.75, 0.6, 7, -2.6, 11, 0, 0, 0.12), // (the arm at its side)
    head,
    torch,
  ].map((g) => (g.index ? g.toNonIndexed() : g)));
  body.computeVertexNormals();
  const g = new THREE.Group();
  STATUE_MATS ??= [material('rock', { scale: 1.5 }), material('stoneAshlar', { color: [0.82, 0.8, 0.74] })];
  g.add(new THREE.Mesh(rock, STATUE_MATS[0]));
  g.add(new THREE.Mesh(body, STATUE_MATS[1]));
  return g;
}
