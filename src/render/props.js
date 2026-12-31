import * as THREE from 'three';
import { buildCarrierHull } from './hull.js';
import { buildCryptVault } from './cryptVault.js';
import { StatueDrawing } from './statue.js';
import { loadPolyHavenModel } from './assets.js';
import { ChurchDrawing } from './church.js';
import { lod } from './lod.js';
import { campPowerDrawing, CampPowerDrawing } from './campPower.js';
import { groundPropsDrawing } from './groundProps.js';
import { pickObject } from './pickThings.js';
import { VillageDrawing } from './villageDrawing.js';
import { CityDrawing } from './cityDrawing.js';
import { FrigateDrawing, frigatePartsFailed } from './frigate.js';
import { villageDecals } from './decals.js';
import { railDrawing } from './rail.js';
import { ShipyardDrawing } from './shipyardDrawing.js';
import { CastleCourtDrawing } from './castleCourt.js';
import { GreatHallDrawing } from './greatHall.js';
import { ClimbGymDrawing } from './climbGym.js';
import { OfficeDress } from './officeDress.js';
import { colossusFigure } from './colossusFigure.js';
import { mat } from './materials.js';
import { tickAnimatedTextures } from './animTextures.js';
import { mergeByMaterial } from './mergeStatic.js';
import { SpaceshipDrawing } from './spaceship.js';
import { followPose, gangwayGroup } from './floatPoses.js';
import { KitSeams } from './kitSeams.js';
import { kitSnapOf } from '../objects/vertexPaint.js';
import { getEntry } from '../objects/modelLibrary.js';

/** Props' level of detail: the sizes on the screen (px) where they drop their shadow, and drop out. */
export const PROP_LOD = [24, 1];

/**
 * Each frigate prop's drawing (render/frigate.js), kept by the prop: carried into another place with
 * you aboard (src/vehicles/ship/frigateWorld.js carryFrigate: the same prop in the next place's world), she
 * is drawn on by the same drawing, not built again (~0.35 s of building, her crew's figures and her
 * sails' cloth started again: the hitch at the place's change).
 */
export const FRIGATE_DRAWN = new WeakMap();

/**
 * Detail that is drawn but not simulated (`props` of a model): the mast, radars
 * and antennas on a carrier's island, catapult tracks and arresting wires on its
 * deck, the safety nets along the deck edge, painted numbers. They follow the
 * model's position and heading; radars turn.
 */
function canvasText(text, w, h, color = '#e8e8e0') {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = color;
  ctx.font = `bold ${Math.round(c.height * 0.9)}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height * 0.53);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The props built of plain parts here (build), merged by material when placed. */
const MERGED = new Set(['mast', 'radarArray', 'radarDish', 'catapult', 'wires', 'net']);

/** Pixels a metre of a deck's markings' decal (case 'deckMarks'; at most a 4096 texture). */
export const DECK_PPM = 16;

export class PropsRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.spin = [];
    // (render/materials.js: painted steel, black hardware, bare steel, rubber)
    this.m = {
      grey: mat('paint', { color: 0x7d8186, rough: 0.55, metal: 0.3, wear: 0.2, dirt: 0.2 }),
      dark: mat('gunmetal', { color: 0x2a2c2e, rough: 0.7, metal: 0.4, dirt: 0.2 }),
      metal: mat('steel', { color: 0x9a9ea2, rough: 0.4, dirt: 0.15 }),
      black: mat('rubber', { color: 0x121212, rough: 0.9 }),
      white: mat('paint', { color: 0xdedede, rough: 0.55, wear: 0.15, dirt: 0.2 }),
      net: mat('fabric', { color: 0x3c3f42, rough: 0.9, opacity: 0.55, depthWrite: true, side: THREE.DoubleSide }),
    };
  }

  setWorld(world) {
    // (the place left kept built, hidden, while `keep` allows (render/quality.js keepPlaces): back to
    // it, its props shown again as they were, not built again (the docks' ~2 s on a jump back))
    const K = this.kept?.get(world);
    if (K) this.kept.delete(world);
    if (this.world && this.world !== world && this.keep > 0) {
      this.kept ??= new Map();
      this.kept.delete(this.world);
      this.decals?.off();
      this.kept.set(this.world, { children: [...this.group.children], spin: this.spin, drawings: this.drawings, lodItems: this.lodItems, decals: this.decals, kit: this.kit, propsBuilt: this.propsBuilt });
    } else {
      this.decals?.dispose();
      this.kit?.dispose();
    }
    // (at most `keep` kept: the tier may have dropped it, none on the lowest)
    while (this.kept?.size > (this.keep ?? 0)) {
      const [w, old] = this.kept.entries().next().value;
      old.decals?.dispose();
      old.kit?.dispose();
      this.kept.delete(w);
    }
    this.decals = null;
    this.kit = null;
    this.group.clear();
    if (K) {
      this.world = world;
      // (a frigate that has sailed off into another place since is not here; one carried back is drawn
      // by the drawing she sailed with: FRIGATE_DRAWN)
      const gone = (pr) => pr?.type === 'frigate' && !(world.props ?? []).includes(pr);
      for (const o of K.children) if (!gone(o.userData.prop)) this.group.add(o);
      this.spin = K.spin;
      this.drawings = K.drawings.filter((d) => !(d instanceof FrigateDrawing && gone(d.pr)));
      for (const d of this.drawings) if (d instanceof FrigateDrawing) d.rehome(world);
      K.lodItems = K.lodItems.filter((it) => !gone(it.o.userData.prop));
      this.lodItems = K.lodItems;
      this.propsBuilt = K.propsBuilt ?? world.props?.length ?? 0;
      this.kit = K.kit ?? null;
      this.decals = K.decals?.apply(this.sunDir ? [this.sunDir.x, this.sunDir.z] : null) ?? null;
      this.restored = (this.restored ?? 0) + 1;
      return;
    }
    this.spin = [];
    this.drawings = []; // props with a life of their own (the church: glass, timber that burns)
    this.lodItems = [];
    this.world = world;
    for (const pr of world.props ?? []) this.place(pr);
    this.propsBuilt = world.props?.length ?? 0;
    // the village's decals (render/decals.js): streaks from its sills and eaves, soot over its
    // flues and, once they have burnt, its openings; read by every library material
    this.decals = villageDecals(world, this.drawings.filter((d) => d instanceof VillageDrawing), this.sunDir ? [this.sunDir.x, this.sunDir.z] : null);
  }

  /**
   * setWorld built a prop a step (a generator), nothing kept: render/scenery.js builds a place beside you
   * so, not all its props in one frame (the docks' ~2 s; PLAN3 FU).
   */
  *setWorldSteps(world) {
    this.decals?.dispose();
    this.decals = null;
    this.kit?.dispose();
    this.kit = null;
    this.group.clear();
    this.spin = [];
    this.drawings = [];
    this.lodItems = [];
    this.world = world;
    for (const pr of world.props ?? []) {
      this.place(pr);
      yield;
    }
    this.propsBuilt = world.props?.length ?? 0;
    this.decals = villageDecals(world, this.drawings.filter((d) => d instanceof VillageDrawing), this.sunDir ? [this.sunDir.x, this.sunDir.z] : null);
  }

  /**
   * The props of world w built ahead, off the scene (the area you are walking into: render/view.js
   * prepareWorld, PLAN3 FU), within ms this frame (at least a prop); kept as a place left is, so
   * setWorld(w) shows them as built. Whether they are ready.
   */
  prepare(w, ms = 3) {
    if (!w || w === this.world || !(this.keep > 0)) return false;
    if (this.kept?.has(w)) return true;
    const A = this.ahead?.world === w ? this.ahead : (this.ahead = { world: w, R: null, gen: null });
    if (!A.R) {
      A.R = new PropsRenderer(new THREE.Group());
      A.R.sunLight = this.sunLight;
      A.R.sunDir = this.sunDir;
      A.gen = A.R.setWorldSteps(w);
    }
    const t0 = performance.now();
    do {
      if (A.gen.next().done) {
        const R = A.R;
        this.ahead = null;
        // (its decals made: this world's back on, its own off till it is shown)
        R.decals?.off();
        this.decals?.apply(this.sunDir ? [this.sunDir.x, this.sunDir.z] : null);
        this.kept ??= new Map();
        this.kept.set(w, { children: [...R.group.children], spin: R.spin, drawings: R.drawings, lodItems: R.lodItems, decals: R.decals, kit: R.kit, propsBuilt: R.propsBuilt });
        R.group.clear();
        return true;
      }
    } while (performance.now() - t0 < ms);
    return false;
  }

  /** The seams between this place's modular kit pieces (render/kitSeams.js): made with the first piece, beside the props. */
  kitSeams() {
    if (!this.kit) {
      this.kit = new KitSeams();
      this.group.add(this.kit.group);
    }
    return this.kit;
  }

  /** A prop of the world built and put in its place. */
  place(pr) {
    const spun = this.spin.length;
    const o = this.build(pr);
    if (!o) return;
    // (the deck's fittings built here of parts (a mast's lattice, a radar's elements, the wires' supports): a mesh a
    // material, what turns merged within itself: PLAN3 GK, ENG-90)
    if (MERGED.has(pr.type)) {
      const turning = this.spin.slice(spun).map((s) => s.o);
      mergeByMaterial(o, new Set(turning));
      for (const t of turning) mergeByMaterial(t);
    }
    o.position.set(pr.p[0], pr.p[1], pr.p[2]);
    o.rotation.y = pr.heading ?? 0;
    o.traverse((c) => {
      if (c.isMesh) {
        // (light patches and shafts neither cast nor take shadows)
        c.castShadow = !c.userData.noShadow && !c.userData.decal; // (a decal lies on what it is painted on: no shadow of its own)
        c.receiveShadow = !c.userData.noShadow;
      }
    });
    o.userData.prop = pr;
    // (drawn where the simulation moves it: a library ship afloat, her gangway; render/floatPoses.js, FEAT-269)
    if (pr.follow) this.drawings.push(followPose(o, pr, this));
    this.group.add(o);
    this.lodItems.push({ o, state: {}, r: 0, c: new THREE.Vector3(), seen: -1 });
  }

  /**
   * Level of detail (render/lod.js) for every prop, by its size on the screen: 0 as built;
   * 1 (under ~24 px) no shadow (a scanned statue's or candelabrum's shadow is the whole scan
   * drawn again); 2 (under ~1 px) not drawn. Its bounds are taken again now and then (a scan
   * arrives after it is placed).
   */
  updateLod() {
    for (const it of this.lodItems ?? []) {
      // (taken out of the world: a Story's removeObject, story/objectActions.js)
      if (it.o.userData.prop?.gone) {
        it.o.visible = false;
        continue;
      }
      if (it.seen < 0 || (lod.frame - it.seen) % 120 === 0) {
        if (it.seen < 0) it.seen = lod.frame;
        const box = new THREE.Box3().setFromObject(it.o);
        if (box.isEmpty()) continue;
        box.getCenter(it.c);
        it.r = box.getSize(new THREE.Vector3()).length() / 2;
        if (this.group.parent) this.group.parent.worldToLocal(it.c); // (the world's own coordinates)
      }
      if (!it.r) continue;
      const lv = lod.level(it.state, it.c.x, it.c.y, it.c.z, it.r, PROP_LOD);
      // (an object of the library switches its own mesh levels by the same screen size; objects/lod.js)
      it.o.userData.drawing?.applyLod?.(it.state.size);
      it.o.visible = lv < 2;
      const shadow = lv === 0;
      if (shadow === it.shadow && (lod.frame - it.seen) % 120 !== 1) continue;
      it.shadow = shadow;
      it.o.traverse((c) => {
        if (!c.isMesh) return;
        if (!shadow && c.userData.lodShadow === undefined) {
          c.userData.lodShadow = c.castShadow;
          c.castShadow = false;
        } else if (shadow && c.userData.lodShadow !== undefined) {
          c.castShadow = c.userData.lodShadow;
          delete c.userData.lodShadow;
        }
      });
    }
  }

  mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  /** A lattice of struts between corner points (a mast). */
  lattice(parent, h, w0, w1, levels) {
    const M = this.m;
    for (let k = 0; k < levels; k++) {
      const y0 = (h * k) / levels;
      const y1 = (h * (k + 1)) / levels;
      const a = w0 + ((w1 - w0) * k) / levels;
      const b = w0 + ((w1 - w0) * (k + 1)) / levels;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p0 = new THREE.Vector3(sx * a, y0, sz * a);
        const p1 = new THREE.Vector3(sx * b, y1, sz * b);
        this.strut(parent, p0, p1, 0.035, M.grey);
        // cross braces
        const q1 = new THREE.Vector3(-sx * b, y1, sz * b);
        if (sx > 0) this.strut(parent, p0, q1, 0.02, M.grey);
      }
    }
  }

  strut(parent, a, b, r, mat) {
    const d = b.clone().sub(a);
    const m = this.mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), mat, parent);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  }

  build(pr) {
    const M = this.m;
    const g = new THREE.Group();
    switch (pr.type) {
      case 'mast': {
        // a tapering lattice mast with yardarms, lights and whip antennas
        const h = pr.h ?? 8;
        this.lattice(g, h, 0.55, 0.18, 6);
        for (const [y, w] of [[h * 0.55, 2.4], [h * 0.85, 1.6]]) {
          const yard = this.mesh(new THREE.BoxGeometry(0.08, 0.08, w), M.grey, g, 0, y, 0);
          void yard;
          for (const s of [-1, 1]) this.mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 4), M.black, g, 0, y + 0.7, (s * w) / 2);
        }
        this.mesh(new THREE.CylinderGeometry(0.02, 0.03, 2.5, 6), M.black, g, 0, h + 1.25, 0); // top antenna
        this.mesh(new THREE.SphereGeometry(0.07, 8, 6), mat('plastic', { color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 1.5 }), g, 0, h + 2.55, 0);
        return g;
      }
      case 'radarArray': {
        // a rotating flat array antenna on a pedestal
        const spin = new THREE.Group();
        g.add(spin);
        this.mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.5, 10), M.dark, g, 0, 0.25, 0);
        const w = pr.w ?? 4;
        const h = pr.h ?? 1.6;
        const face = this.mesh(new THREE.BoxGeometry(0.12, h, w), M.grey, spin, 0.25, 0.5 + h / 2, 0);
        face.rotation.z = 0.12;
        for (let k = 0; k < 8; k++) this.mesh(new THREE.BoxGeometry(0.04, h * 0.92, 0.03), M.dark, spin, 0.32, 0.5 + h / 2, -w / 2 + ((k + 0.5) * w) / 8);
        this.spin.push({ o: spin, rate: pr.rate ?? 1.2 });
        return g;
      }
      case 'radarDish': {
        // a big open-mesh parabolic dish (air search)
        const spin = new THREE.Group();
        g.add(spin);
        this.mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.6, 10), M.dark, g, 0, 0.3, 0);
        const r = pr.r ?? 2.5;
        const dish = this.mesh(new THREE.SphereGeometry(r, 18, 8, -0.75, 1.5, Math.PI / 2 - 0.35, 0.7), M.net, spin, -r * 0.85, 0.9, 0);
        dish.rotation.y = Math.PI / 2;
        const frame = this.mesh(new THREE.TorusGeometry(r * 0.72, 0.03, 4, 24, Math.PI * 0.6), M.grey, spin, 0.15, 0.9, 0);
        frame.rotation.set(0, Math.PI / 2, Math.PI * 0.2);
        this.strut(spin, new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0.9, 0.9, 0), 0.04, M.grey); // feed arm
        this.spin.push({ o: spin, rate: pr.rate ?? -0.8 });
        return g;
      }
      case 'whip':
        this.mesh(new THREE.CylinderGeometry(0.012, 0.025, pr.h ?? 4, 5), M.black, g, 0, (pr.h ?? 4) / 2, 0);
        return g;
      case 'catapult': {
        // a catapult track along x: the slot, and the shuttle at its start
        const len = pr.len ?? 30;
        this.mesh(new THREE.BoxGeometry(len, 0.02, 0.3), M.dark, g, len / 2, 0.012, 0);
        this.mesh(new THREE.BoxGeometry(len, 0.024, 0.06), M.black, g, len / 2, 0.014, 0);
        this.mesh(new THREE.BoxGeometry(0.6, 0.18, 0.2), M.metal, g, 0.3, 0.09, 0); // shuttle
        return g;
      }
      case 'wires': {
        // arresting wires across the landing area, each on two low supports
        const n = pr.n ?? 4;
        const w = pr.w ?? 16;
        for (let k = 0; k < n; k++) {
          const x = k * (pr.step ?? 12);
          const wire = this.mesh(new THREE.CylinderGeometry(0.018, 0.018, w, 6), M.metal, g, x, 0.11, 0);
          wire.rotation.x = Math.PI / 2;
          for (const s of [-1, 1]) this.mesh(new THREE.BoxGeometry(0.35, 0.14, 0.2), M.dark, g, x, 0.07, (s * w) / 2);
        }
        return g;
      }
      case 'net': {
        // a safety net along the deck edge (x), sloping outwards and down
        const len = pr.len ?? 30;
        const net = this.mesh(new THREE.PlaneGeometry(len, 1.4, 1, 1), M.net, g, len / 2, -0.25, 0.65);
        net.rotation.x = -Math.PI / 2 + 0.35;
        for (let x = 0; x <= len; x += 2) this.strut(g, new THREE.Vector3(x, -0.05, 0), new THREE.Vector3(x, -0.5, 1.3), 0.03, M.grey);
        this.strut(g, new THREE.Vector3(0, -0.5, 1.3), new THREE.Vector3(len, -0.5, 1.3), 0.025, M.grey);
        return g;
      }
      case 'number': {
        // a painted number on the deck
        const t = canvasText(pr.text ?? '68', pr.w ?? 6, pr.h ?? 4);
        if (!t) return null;
        const m = this.mesh(new THREE.PlaneGeometry(pr.w ?? 6, pr.h ?? 4), mat('paint', { map: t, transparent: true, depthWrite: true, rough: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), g, 0, 0.02, 0);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = pr.turn ?? 0;
        return g;
      }
      case 'deckMarks': {
        // a deck's painted markings as one decal over it (library/models/carrierDeck.json, its file's: lines, the foul line, the
        // spots' rings): drawn on a canvas at DECK_PPM pixels a metre (as far as the GPU's texture
        // goes), mipmapped, filtered anisotropically: crisp near, not blurred to the far mesh's metre
        if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
        const L = pr.L, B = pr.B;
        const ppm = Math.min(DECK_PPM, 4096 / Math.max(L, B));
        const cv = document.createElement('canvas');
        cv.width = Math.round(L * ppm);
        cv.height = Math.round(B * ppm);
        const ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, cv.width, cv.height);
        const [ox, oz] = pr.o ?? [pr.p[0], pr.p[2]];
        const css = (c) => `rgb(${c.map((v) => Math.round(Math.min(1, v) * 255)).join(',')})`;
        for (const k of pr.marks) {
          ctx.globalCompositeOperation = k.clear ? 'destination-out' : 'source-over';
          ctx.fillStyle = k.clear ? '#000' : css(k.color);
          if (k.box) ctx.fillRect((k.box[0] - ox) * ppm, (k.box[1] - oz) * ppm, (k.box[2] - k.box[0]) * ppm, (k.box[3] - k.box[1]) * ppm);
          else {
            ctx.beginPath();
            ctx.arc((k.disc[0] - ox) * ppm, (k.disc[1] - oz) * ppm, k.disc[2] * ppm, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalCompositeOperation = 'source-over';
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        // (worn paint on a steel deck: matt, a little rougher than the deck's own)
        const m = this.mesh(new THREE.PlaneGeometry(L, B), mat('paint', { map: t, alphaTest: 0.45, rough: 0.82, metal: 0.05, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), g, L / 2, 0.012, B / 2);
        m.rotation.x = -Math.PI / 2;
        m.receiveShadow = true;
        m.userData.decal = true;
        return g;
      }
      case 'helipad': {
        // a helicopter spot's number painted in its ring (the ring itself is the deck's voxels)
        const t = canvasText(pr.text ?? 'H', 2.6, 2.6, '#f0d22a');
        if (!t) return null;
        const m = this.mesh(new THREE.PlaneGeometry(2.6, 2.6), mat('paint', { map: t, transparent: true, depthWrite: true, rough: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), g, 0, 0.02, 0);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = Math.PI / 2;
        return g;
      }
      case 'colossusFigure':
        // the sea colossus's figure, smooth (render/colossusFigure.js; its voxels hidden under it)
        return colossusFigure(pr);
      case 'statueMesh': {
        // a scanned object over its voxels, losing what is blown off, sooted, glowing (render/statue.js)
        const d = new StatueDrawing(pr, this.world, g, this.windU);
        g.userData.drawing = d;
        this.drawings.push(d);
        // (a modular kit piece: its seams with the pieces it meets laid once it is in, FEAT-366: render/kitSeams.js)
        if (pr.imported && kitSnapOf(getEntry(pr.imported))) this.kitSeams().add(g, d);
        return g;
      }
      case 'gangway':
        // a ship's gangway rigged from her deck to the quay (its own library object: render/floatPoses.js, sim/shipAfloat.js)
        return gangwayGroup(pr);
      case 'gltf': {
        // TRIAL: a ready-made model (a photo-scanned statue, brass candelabra: CC0, Poly Haven)
        if (typeof document === 'undefined') return null;
        loadPolyHavenModel(pr.polyhaven)
          .then((scene) => {
            const o = scene.clone(true);
            o.scale.setScalar(pr.scale ?? 1);
            o.traverse((c) => {
              if (c.isMesh) {
                c.castShadow = true;
                c.receiveShadow = true;
                if (pr.hideFlames && /flame/i.test(c.material?.name ?? '')) c.visible = false;
              }
            });
            g.add(o);
          })
          .catch((e) => console.warn('model', pr.file, e));
        return g;
      }
      case 'cryptVault':
        // the smooth vault of the underground church (render/cryptVault.js)
        return buildCryptVault(pr);
      case 'carrierHull': {
        // the whole ship around the simulated slice of its deck (render/hull.js); drawn only, it
        // floats by sim/buoyancy.js: a click on it is the ship (draft, list, flooding)
        const o = buildCarrierHull(pr);
        this.drawings.push({ group: o, update() {}, pick: (ray) => pickObject(ray, o, null, null, { kind: 'carrier' }) });
        return o;
      }
      case 'church': {
        // the gothic church: everything that is more than its voxels (render/church.js)
        const d = new ChurchDrawing(pr.spec, this.world, pr, this.sunDir, this.sunLight);
        this.drawings.push(d);
        return d.group;
      }
      case 'rail': {
        // the railway (library/models/rail*.json): its line, stations, bridge, level crossing, a standing train (render/rail.js)
        const d = railDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'village': {
        // the harbour village's houses and props, modelled over their voxels (render/villageDrawing.js)
        const d = new VillageDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'cityBuilding': {
        // a city building's modelled parts over its hidden voxels (render/cityDrawing.js: its file's assembled mesh)
        const d = new CityDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'castleCourt': {
        // the castle's pond, fountain wall, ditch and drawbridge (render/castleCourt.js)
        const d = new CastleCourtDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'officeDress': {
        // the office building's finishes over its voxels (render/officeDress.js: the office movie)
        const d = new OfficeDress(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'greatHall': {
        // the castle's great hall and the feast in it (render/greatHall.js)
        const d = new GreatHallDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'climbGym': {
        // the climbing gym: its hall, bar, mats, training area, the city through its windows; its drinks and dust (render/climbGym.js)
        const d = new ClimbGymDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'shipyard': {
        // the shipyard's people, the brow and what a repair rigs on a ship (render/shipyardDrawing.js; the docks themselves: a 'village' prop)
        const d = new ShipyardDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'frigate': {
        // the frigate: its hull modelled over its voxels, its rig, sails, guns and what moves (render/frigate.js)
        // (carried in from another place: the drawing she had there, FRIGATE_DRAWN)
        const had = FRIGATE_DRAWN.get(pr);
        const d = had && had.world && had.world !== this.world ? had : new FrigateDrawing(pr, this.world);
        if (d === had) d.rehome(this.world);
        FRIGATE_DRAWN.set(pr, d);
        this.drawings.push(d);
        return d.group;
      }
      case 'spaceship': {
        // the spaceship from her file over her hidden voxels, giving way to them where she is holed (render/spaceship.js)
        const d = new SpaceshipDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'windTurbine':
      case 'solarPark':
      case 'droneCamp': {
        // the camp island's turbine, solar park and camp, with their power (render/campPower.js)
        const d = campPowerDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      case 'groundProp': {
        // a cart behind its horse, a ball, a crate: drawn from their 📦 objects where the sim has them (render/groundProps.js, FEAT-258)
        const d = groundPropsDrawing(pr, this.world);
        this.drawings.push(d);
        return d.group;
      }
      default:
        return null;
    }
  }

  /**
   * Its things drawn from their files once those are in (FEAT-200): every frigate's parts fitted (render/frigate.js
   * fitParts, her hull built again with them and from her hull's own files, render/frigateHull.js), not only read: the scene is not ready while her drawing is still to
   * change (its readiness must not go back).
   */
  filesReady() {
    // (and the church, the castle court, the great hall, the office's fittings and the camp's kit built from their parts'
    // files, render/church.js, castleCourt.js, greatHall.js, officeDress.js, campPower.js: asked for when they are drawn;
    // the docks' too, render/docks.js through render/villageDrawing.js: waiting till their file is in)
    return this.drawings.every((d) => (!(d instanceof FrigateDrawing) || d.partsFitted || frigatePartsFailed()) && (!(d instanceof ChurchDrawing || d instanceof CastleCourtDrawing || d instanceof GreatHallDrawing || d instanceof OfficeDress || d instanceof CampPowerDrawing) || d.built) && !(d instanceof VillageDrawing && d.waiting));
  }

  update(dt) {
    // (props that came later: an object a Story put into the running world, story/objectActions.js)
    const W = this.world;
    if (W?.props && W.props.length > (this.propsBuilt ?? 0)) {
      for (let k = this.propsBuilt ?? 0; k < W.props.length; k++) this.place(W.props[k]);
      this.propsBuilt = W.props.length;
    }
    for (const s of this.spin) s.o.rotation.y += s.rate * dt;
    for (const d of this.drawings ?? []) d.update(dt);
    tickAnimatedTextures(dt); // (the objects' GIF textures' frames; movies update themselves)
    this.decals?.update(dt);
    this.updateLod();
  }
}
