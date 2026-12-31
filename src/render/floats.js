import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { F_HIDDEN } from '../sim/world.js';
import { buildRowBoatMesh, boatFittingsReady } from './rowBoatMesh.js';
import { toWorld } from '../sim/buoyancy.js';
import { bodyStats, clearFlag } from '../sim/movingBody.js';
import { BoatCrewRenderer } from './boatCrew.js';
import { sagAt } from '../sim/lines.js';
import ISLE from '../files/rules/isleFrames.json' with { type: 'json' };

const LINE_N = 12;

/**
 * What floats (world.floats: rowing boats, vehicles/boat/rowBoat.js), drawn in its pose on the water:
 * where sim/buoyancy.js has it (heave, roll, pitch: Archimedes on the waves), or, in a place
 * not simulated yet, as it was built (at rest at its draft). Its voxels are hidden: they heat,
 * char and burn as its wood (or aluminium, GRP) does, and the hull blackens with them; when most
 * of its planking has gone (burnt, blown away), what is left of it shows as voxels.
 */
export class FloatRenderer {
  constructor(parent, opts = {}) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    this.check = 0;
    // (the boats' meshes kept by params, and how many were built, taken from those kept, made ahead: WP-ISLEFRAMES)
    this.spares = new Map();
    this.made = { built: 0, kept: 0, ahead: 0 };
    // the people aboard (render/boatCrew.js): you seen from outside, the boatmen; the squad's men are render/enemies.js's
    this.crew = new BoatCrewRenderer(this.group, { assets: opts.assets ?? null });
  }

  setWorld(world) {
    // (the boats drawn in the world left kept by their params for this one's: a crossing; WP-ISLEFRAMES)
    this.release();
    this.world = world;
    this.version = world.floatsVersion ?? 0;
    // (a float drawn by its own renderer, `drawnBy`: the ferry afloat, render/transit.js; WP-FERRY)
    for (const f of world.floats ?? []) if (!f.drawnBy) this.add(f);
  }

  /**
   * A boat's drawn mesh for these params: one kept from a boat of them taken off the water or made ahead (prepare),
   * else built now (WP-ISLEFRAMES, ENG-122: a voyage's boat put on the water again, or the first time once it was made
   * ahead, builds nothing). Counted in this.made.
   */
  meshFor(params) {
    const key = JSON.stringify(params ?? {});
    const list = this.spares?.get(key);
    if (list?.length) {
      this.made.kept++;
      const m = list.pop();
      m.group.visible = true;
      return m;
    }
    this.made.built++;
    const m = buildRowBoatMesh(params ?? {});
    m.key = key;
    return m;
  }

  /** A mesh no longer drawn: kept for the next boat of its params (at most isleFrames.json boats.spare in all), else disposed of. */
  keepMesh(m) {
    this.spares ??= new Map();
    let n = 0;
    for (const l of this.spares.values()) n += l.length;
    if (n >= (ISLE.boats.spare ?? 0) || m.key == null) {
      this.group.remove(m.group);
      return m.dispose();
    }
    // (as built: unburnt, oars shipped)
    for (const mt of [...m.hullMats, ...m.woodMats]) if (mt.userData.base) mt.color.copy(mt.userData.base);
    m.setOars?.(null);
    m.group.visible = false;
    let l = this.spares.get(m.key);
    if (!l) this.spares.set(m.key, (l = []));
    l.push(m);
  }

  /**
   * Meshes made ahead for boats coming (the voyages' boats, their params: world/transport/sea/voyages.js V.drawn), one a
   * call, hidden in the group, so that render/view.js prepareWorld can compile and upload them before they are drawn.
   * → whether one of each is there.
   */
  prepare(paramsList) {
    this.spares ??= new Map();
    for (const p of paramsList) {
      const key = JSON.stringify(p ?? {});
      if (this.items.some((it) => it.m.key === key) || this.spares.get(key)?.length) continue;
      const m = buildRowBoatMesh(p ?? {});
      m.key = key;
      this.made.ahead++;
      this.group.add(m.group);
      this.keepMesh(m);
      return false;
    }
    return true;
  }

  /** A float drawn (its hull, its painter). */
  add(f) {
    const m = this.meshFor(f.params);
    m.group.rotation.order = 'YXZ'; // (R = Ry(yaw) · Rx(roll) · Rz(pitch): sim/buoyancy.js rot)
    this.group.add(m.group);
    // its painter, when it is moored (sim/boats.js f.mooring): from its stem to the ring ashore
    const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * LINE_N), 3)), new THREE.LineBasicMaterial({ color: 0xd8cfb4 }));
    cullDynamic(line);
    line.visible = false;
    this.group.add(line);
    const it = { f, m, line, char: 0, gone: false };
    this.items.push(it);
    this.place(it);
    return it;
  }

  /**
   * The floats as the world has them now: a boat put on its water while it runs (a voyage's, coming
   * into the place: src/world/transport/sea/voyages.js) drawn, one taken off it no longer (world.floatsVersion).
   */
  sync() {
    const w = this.world;
    this.version = w.floatsVersion ?? 0;
    const now = new Set(w.floats ?? []);
    for (const it of [...this.items]) {
      if (now.has(it.f)) continue;
      this.crew?.drop(it.f);
      this.group.remove(it.line);
      it.line.geometry.dispose();
      it.line.material.dispose();
      // (kept, hidden, for the next boat of its params: a voyage's coming back into the place; WP-ISLEFRAMES)
      if (!it.gone) this.keepMesh(it.m);
      else (this.group.remove(it.m.group), it.m.dispose());
      this.items.splice(this.items.indexOf(it), 1);
    }
    const had = new Set(this.items.map((it) => it.f));
    for (const f of w.floats ?? []) if (!had.has(f) && !f.drawnBy) this.add(f);
  }

  /** The boats drawn let go of: their meshes kept (keepMesh) for the next boats of their params, their painters freed. */
  release() {
    this.crew?.clear();
    for (const it of this.items) {
      if (it.line) {
        this.group.remove(it.line);
        it.line.geometry.dispose();
        it.line.material.dispose();
      }
      if (it.gone) (this.group.remove(it.m.group), it.m.dispose());
      else this.keepMesh(it.m);
    }
    this.items = [];
  }

  clear() {
    this.crew?.clear();
    for (const it of this.items) {
      this.group.remove(it.m.group);
      if (it.line) {
        this.group.remove(it.line);
        it.line.geometry.dispose();
        it.line.material.dispose();
      }
      it.m.dispose();
    }
    this.items = [];
    for (const l of this.spares?.values() ?? [])
      for (const m of l) {
        this.group.remove(m.group);
        m.dispose();
      }
    this.spares?.clear();
  }

  /** In its pose: the hull's frame (keel amidships) where the simulation has it, or as built. */
  place(it) {
    const { f, m } = it;
    const pose = f.body?.pose;
    if (pose) {
      m.group.position.set(pose.p[0], pose.p[1], pose.p[2]);
      m.group.rotation.set(pose.roll, pose.yaw, pose.pitch);
      m.setOars?.(f.row ?? null);
      m.setRig?.(f, it.dt ?? 0); // (the sail, the outboard, the paddle: render/rowBoatMesh.js)
      this.placeLine(it);
    } else {
      const k = f.spec?.keelY ?? 0;
      m.group.position.set(f.at[0], f.at[1] + k, f.at[2]);
      m.group.rotation.set(0, f.yaw ?? 0, 0);
    }
  }

  /** The mooring line: a sagging curve from its stem to where it is made fast (taut: straight). */
  placeLine(it) {
    const { f, line } = it;
    const mo = f.mooring;
    if (!line || !mo || !f.body) {
      if (line) line.visible = false;
      return;
    }
    const a = toWorld(f.body, mo.at);
    const b = mo.anchor;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const sag = Math.sqrt(Math.max(0, mo.length * mo.length - d * d)) * 0.5;
    const pos = line.geometry.attributes.position;
    const q = [0, 0, 0];
    for (let k = 0; k < LINE_N; k++) {
      sagAt(a, b, sag, k / (LINE_N - 1), null, null, q);
      pos.setXYZ(k, q[0], q[1], q[2]);
    }
    pos.needsUpdate = true;
    line.visible = true;
  }

  /** Its boats' fittings drawn from their files once those are in (FEAT-200: render/rowBoatMesh.js). */
  filesReady() {
    return !this.items.length || boatFittingsReady();
  }

  update(dt, camera = null) {
    if (this.world && (this.world.floatsVersion ?? 0) !== this.version) this.sync();
    for (const it of this.items) {
      it.dt = dt;
      if (!it.gone) this.place(it);
    }
    this.crew.update(this.world, this.items.filter((it) => !it.gone && !it.f.body?.sunk).map((it) => it.f), dt, camera);
    this.check -= dt;
    if (this.check > 0 || !this.world) return;
    this.check = 0.5;
    const w = this.world;
    for (const it of this.items) {
      const f = it.f;
      // (its voxels go with it, wherever it is: sim/movingBody.js, f.mb; its planking tagged 1)
      if (it.gone || !f.mb) continue;
      const st = bodyStats(w, f.mb, 1);
      // gone (burnt, shattered): what is left of it shows as voxels (and they go on moving with it)
      if (st.n && st.left < st.n * 0.35) {
        it.gone = true;
        it.m.group.visible = false;
        this.crew?.drop(f);
        clearFlag(w, f.mb, F_HIDDEN);
        continue;
      }
      // charring: the paint and the wood blacken as its voxels char
      const c = st.char;
      if (Math.abs(c - it.char) > 0.03) {
        it.char = c;
        for (const mt of [...it.m.hullMats, ...it.m.woodMats]) mt.color.copy(mt.userData.base).multiplyScalar(1 - 0.85 * c);
      }
    }
  }
}
