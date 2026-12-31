import * as THREE from 'three';
import { lod } from './lod.js';
import { VoxelRenderer, shadeVoxel } from './voxels.js';
import { WorldSurface } from './worldSurface.js';
import { PropsRenderer } from './props.js';
import { TreeRenderer } from './trees.js';
import { VehicleRenderer } from './vehicles.js';
import { VolcanoRenderer } from './volcano.js';
import { WaterworksRenderer } from './waterworks.js';
import { FloatRenderer } from './floats.js';
import { TorchRenderer } from './torches.js';
import { DoorRenderer } from './doors.js';
import { F_HIDDEN } from '../sim/world.js';
import { mergeByMaterial, freezeMatrices } from './mergeStatic.js';
import { mat } from './materials.js';
import { LIVE } from './quality.js';
import { areaSchedule } from '../sim/areas.js';
import { CrowdFigures, figureLook, seedOf } from './crowdFigures.js';
import { CityLifeRenderer } from './cityLife.js';
import { InlandWaterRenderer } from './waterSurface.js';
import { waterSettings } from './waterOptics.js';
import { requestLight } from './lightRig.js';
import { MAT } from '../sim/materials.js';
import SCENERY from '../files/rules/scenery.json' with { type: 'json' };

/**
 * The places of a world you are not in, drawn as they are (the island seen from the flight deck:
 * its church, trees, house, volcano), with level of detail (render/lod.js) by their size on the
 * screen. Each from its frozen world (visited and left, or built ahead: sim/prebuild.js): drawn,
 * never simulated, its colours as they were when it froze.
 *
 *  - level 2 (small on the screen): the stand-in columns (render/proxies.js), or its placeholder
 *    before its world is built;
 *  - level 1: its surface as coarse voxels (several merged into one, ~0.5–0.8 m, coloured as the
 *    top voxel in each; what is built of voxels, a house's walls and roof, at its own voxel size:
 *    coarseSurface, src/files/rules/scenery.json), and its objects: props (the church, the hull, statues), trees, parked
 *    jets, volcanoes, each with its own level of detail as when you are there;
 *  - level 0 (large on the screen: close by): its voxels in full: as smooth, textured surfaces
 *    (render/worldSurface.js, meshed in the background a few ms a frame: the village seen from the
 *    great forest's edge was the cubes, its shore and terraces voxel steps), or the cubes when the
 *    world surface is set to them (the voxel renderer, shaded once); its torches, candles and doors too. At most `lod.budgets.place` places at once
 *    (one: a full voxel world is tens of MB on the GPU); the others stay at level 1.
 *
 * None of it casts shadows (the sun's shadow map is fitted to the place you are in).
 *
 * The boundaries have hysteresis (lod.js), and what is built for a level is kept a while after
 * leaving it (no rebuilding on a camera going back and forth). Building is spread over frames
 * (a few ms each), the coarse surface in slices; until it is ready the level below is shown.
 */
export const PLACE_LOD = [
  [460, 340], // full detail above ~400 px (radius of the place on the screen), back below ~340
  [44, 32], // coarse voxels and objects above ~38 px
];
lod.budgets.place ??= 1; // (the tier's areas.full: update)

const KEEP_OBJECTS = 8; // s an unused level's meshes are kept (then freed)
const KEEP_FULL = 4;

export class PlaceScenery {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = new Map(); // place name -> item
    this.jobs = []; // generators, run a few ms a frame
    this.sliceMs = 4;
    this.enabled = true;
    this.coarseMat = mat('rock', { color: 0xffffff, rough: 0.9, vary: 0, maps: false });
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
    this.time = 0;
    this.stats = { places: 0, levels: [0, 0, 0], coarse: 0, full: 0, jobs: 0 };
  }

  /**
   * Once a frame, after lod.begin: the places (the stand-ins' list, render/proxies.js: each
   * `it.zone` = { name, offset, world, size, sea }) and the view (its sun, season, voxel mode).
   */
  update(proxies, view, dt) {
    this.time += dt;
    const seen = new Set();
    const st = this.stats;
    st.levels.fill(0);
    st.coarse = st.full = 0;
    // (by the camera's distance to each place and the tier's budget: the nearest drawn in full, the far ones as
    // their stand-ins: sim/areas.js areaSchedule, render/quality.js areas; PLAN3 FS)
    this.schedule = this.scheduleOf(proxies);
    lod.budgets.place = LIVE.areas?.full ?? 1;
    if (this.enabled)
      for (const [name, p] of proxies.items) {
        const z = p.zone;
        if (!z?.world) continue;
        seen.add(name);
        let it = this.items.get(name);
        if (it && it.world !== z.world) {
          this.drop(it);
          it = null;
        }
        if (!it) {
          it = { name, world: z.world, group: new THREE.Group(), state: {}, sea: z.sea ?? 0, coarse: null, objects: null, full: null, used: { objects: 0, full: 0 } };
          it.group.matrixAutoUpdate = false; // (moved only when its offset changes: below)
          this.group.add(it.group);
          this.items.set(name, it);
        }
        if (it.group.position.x !== z.offset[0] || it.group.position.y !== z.offset[1] || it.group.position.z !== z.offset[2]) {
          it.group.position.set(...z.offset);
          it.group.updateMatrix();
        }
        // (drawn as it looks at any distance its level allows: far off the places overlay
        // outlines it instead of filling its box, render/places.js; only its stand-in gives way)
        this.place(it, z, view, dt);
        proxies.setCovered(name, it.shows);
      }
    for (const [name, it] of this.items)
      if (!seen.has(name)) {
        this.drop(it);
        this.items.delete(name);
      }
    // (the island group's terrain not drawn over the one in full beside you: render/archipelago.js setOther)
    let other = null;
    for (const it of this.items.values()) if (it.level === 0 && it.full?.ready && it.shows) {
      const o = it.group.position;
      other = [o.x, o.z, o.x + it.world.size[0], o.z + it.world.size[2]];
      break;
    }
    view.archipelago?.setOther?.(other);
    this.runJobs();
    st.places = this.items.size;
    st.jobs = this.jobs.length;
  }

  place(it, z, view, dt) {
    const [sx, sy, sz] = z.world.size;
    const o = z.offset;
    // its size on the screen: half its diagonal (a flat island: mostly its footprint)
    const r = 0.5 * Math.hypot(sx, sz, sy * 0.5);
    let lv = lod.level(it.state, o[0] + sx / 2, o[1] + sy * 0.3, o[2] + sz / 2, r, PLACE_LOD, 'place');
    // (the tier's budget by distance: a neighbour you stand by is drawn in full however big it is on the screen, the
    // village seen from the island's edge; one past coarseFar only as its stand-in)
    const sch = this.schedule?.get(it.name);
    if (sch?.draw === 'full') lv = 0;
    else if (sch?.draw === 'proxy') lv = 2;
    else if (sch && lv === 0 && (LIVE.areas?.full ?? 1) <= this.fullNow(it)) lv = 1;
    it.state.level = lv;
    it.level = lv;
    this.stats.levels[lv]++;
    const t = this.time;
    if (lv <= 1) it.used.objects = t;
    if (lv === 0) it.used.full = t;
    // what each level needs, built in the background (level 1's coarse surface and objects
    // first: they are what is seen on the way in)
    if (lv <= 1 && !it.coarse) this.startCoarse(it);
    if (lv <= 1 && !it.objects) this.startObjects(it, view);
    if (lv === 0 && !it.full && it.objects?.ready) this.startFull(it, view);
    // freed a while after they are no longer needed
    if (it.full && t - it.used.full > KEEP_FULL) this.dropFull(it);
    if (it.objects && t - it.used.objects > KEEP_OBJECTS) this.dropObjects(it);
    // (its full surface still being meshed: its samples gathered on this thread a few ms a frame, more when
    // you are near it or the frame has room: walking up to it quickly you see it whole sooner, PLAN3 FU)
    const S = it.full?.surface;
    if (S && !S.ready) S.firstSendMs = ((sch?.gap ?? Infinity) < 80 ? 8 : 4) + (dt > 0 && dt < 0.035 ? 4 : 0);
    // what is drawn: the finest that is ready (else the stand-in, render/proxies.js)
    const full = lv === 0 && it.full?.ready;
    const coarse = lv <= 1 && !full && it.coarse?.ready;
    const objects = lv <= 1 && it.objects?.ready && (full || coarse);
    if (it.coarse?.mesh) it.coarse.mesh.visible = !!coarse;
    if (it.full) it.full.group.visible = !!full;
    if (it.objects) it.objects.group.visible = !!objects;
    it.shows = !!(full || coarse);
    it.group.visible = it.shows;
    if (full) this.stats.full++;
    if (coarse) this.stats.coarse++;
    if (!it.shows) return;
    // their own levels of detail, with the camera in the place's own coordinates
    this.local(o, () => {
      if (objects) {
        const ob = it.objects;
        const cam = lod.cam;
        ob.props.update(dt);
        const season = view.season ?? 'summer';
        const snow = view.snowCover ?? 0;
        if (ob.trees.season.name !== season || ob.trees.season.snow !== snow) ob.trees.setSeason(season, snow);
        ob.trees.update(view.time ?? t, cam);
        // (the grass only in full: thousands of tufts, ~2 M triangles on the island, that are a
        // green blur at the coarse level, which its voxels' colour already gives)
        for (const g of ob.trees.items) if (g.grass) for (const m of g.meshes) m.visible = !!full;
        ob.vehicles.update(t);
        ob.volcanoes.update(t);
        ob.waterworks.update(dt, t); // (the fall, the river and the wheels go on: as they were when it froze)
        ob.floats.update(dt); // (its boats as they were when it froze)
        // (no shadows from a place you are not in: the sun's shadow map is fitted to where you are,
        // and drawing the church into it again doubles its cost; now and then: the jets come later)
        if ((ob.unshadowed = (ob.unshadowed ?? 0) - 1) < 0) {
          ob.unshadowed = 120;
          ob.group.traverse((m) => {
            if (!m.isMesh) return;
            m.castShadow = false;
            if (m.userData.lodShadow !== undefined) m.userData.lodShadow = false; // (props.js: what its level of detail restores)
          });
        }
      }
      if (full) {
        const f = it.full;
        // (frozen: shaded once, and again only if something changed it: a rocket from the jet)
        if (f.surface) {
          // (frozen: its chunks meshed again only if something changed them; shaded within a ms)
          f.surface.update(view.time ?? t, view.camera);
          if (f.surface.stats.meshed !== f.meshedSeen) {
            f.meshedSeen = f.surface.stats.meshed;
            f.surface.group.traverse((o) => o.isMesh && (o.castShadow = false));
          }
        } else if (f.voxels.version !== it.world.geomVersion || f.voxels.mode !== view.voxels.mode) {
          f.voxels.mode = view.voxels.mode;
          f.voxels.update(t);
          finishStatic(f.voxels.mesh);
        }
        f.torches.update(t);
        f.doors.update(dt);
        // (its people, its water, its lights: PLAN3 FU)
        this.neighbourLife(it, f, view, dt);
      }
      // (a city's residents and traffic: at the coarse level too, as soon as it runs; its full surface comes in last)
      if (objects || full) this.cityLife(it, view, dt);
      else if (it.cityLife) it.cityLife.group.visible = false;
    });
  }

  /**
   * What lives in a neighbour drawn in full (PLAN3 FU), within the tier's budget (render/quality.js areas):
   * its people as the far crowd's figures (render/crowdFigures.js: the last rung of the figures' ladder, the
   * same for anyone that far off), placed again five times a second (it runs at its lower rate, if at all);
   * its ponds' and channels' water (render/waterSurface.js InlandWaterRenderer, made again when its voxels
   * change); its burning torches and fires lit by the light rig (render/lightRig.js), the nearest first.
   */
  neighbourLife(it, f, view, dt) {
    const A = LIVE.areas ?? {};
    const w = it.world;
    const cam = lod.cam;
    const near = cam ? Math.hypot(cam[0] - w.size[0] / 2, cam[2] - w.size[2] / 2) - Math.hypot(w.size[0], w.size[2]) / 2 : 0;
    // its people
    const cap = (A.people ?? 0) > 0 && near < (A.peopleFar ?? 0) ? A.people : 0;
    if (cap > 0 && w.enemies?.length) {
      if (!f.people) {
        f.people = new CrowdFigures(Math.min(cap, 1500));
        f.people.mesh.castShadow = false;
        f.group.add(f.people.mesh);
        f.looks = new WeakMap();
      }
      f.peopleT = (f.peopleT ?? 1) + dt;
      f.people.uTime.value = view.time ?? this.time;
      if (f.peopleT >= 0.2) {
        f.peopleT = 0;
        const C = f.people;
        C.begin();
        for (const e of w.enemies) {
          if (C.n >= C.max) break;
          if (!e?.p || e.devoured || e.held || e.hidden) continue;
          let look = f.looks.get(e);
          if (!look) f.looks.set(e, (look = figureLook(e)));
          C.add(e.p[0], e.p[1], e.p[2], e.yaw ?? 0, look, { speed: e.moving && !e.dead ? Math.max(1, e.speed ?? 1.4) : 0, down: !!e.dead, seed: seedOf(e.name ?? e.id ?? C.n) });
        }
        C.end(view.time ?? this.time);
        C.parted = false; // (sorted for the eye in the world's frame, not this place's: all of them drawn)
      }
      f.people.mesh.visible = true;
    } else if (f.people) f.people.mesh.visible = false;
    // its water (ponds, channels, a pool: not the sea, the one sea drawn round you)
    if (!f.water) {
      f.water = new InlandWaterRenderer(f.group);
      f.water.world = w;
      f.waterV = -1;
    }
    if (f.waterV !== w.geomVersion) {
      f.waterV = w.geomVersion;
      f.water.build(waterSettings(view.waterWeather ?? {}), []);
      if (f.water.mesh) f.water.mesh.castShadow = false;
    }
    // its lights: the nearest burning torches and fires, a light each from the rig while it is drawn
    const nL = A.lights ?? 0;
    if (nL > 0 && cam && w.heaters?.length) {
      const o = it.group.position;
      const lit = [];
      for (const h of w.heaters) if (h.light && h.on && h.kind !== 'candle') lit.push([Math.hypot(h.pos[0] - cam[0], h.pos[1] - cam[1], h.pos[2] - cam[2]), h]);
      lit.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < Math.min(nL, lit.length); k++) {
        const h = lit[k][1];
        const fl = 0.8 + 0.2 * Math.sin(this.time * 13 + k) * Math.sin(this.time * 7.7 + k * 2);
        requestLight({ pos: [o.x + h.pos[0], o.y + h.pos[1] + 0.25, o.z + h.pos[2]], color: 0xff9a4a, intensity: 6.5 * fl, range: 9, decay: 2, ttl: 0, priority: 0.6, key: 'area:' + it.name + ':' + k });
      }
    }
  }

  /**
   * A neighbour city's residents out of doors and its traffic (src/world/life/life.js, world.city: a city that runs, near or
   * walked out of), drawn as the city you are in draws them far off (render/cityLife.js, a renderer of its own in the
   * place's group), within the tier's people and traffic (render/quality.js areas), placed five times a second; at its
   * coarse level too (its full surface is the last to come in); PLAN3 GF. Called in the place's own frame (local).
   */
  cityLife(it, view, dt) {
    const A = LIVE.areas ?? {};
    const w = it.world;
    const cam = lod.cam;
    const near = cam ? Math.hypot(cam[0] - w.size[0] / 2, cam[2] - w.size[2] / 2) - Math.hypot(w.size[0], w.size[2]) / 2 : 0;
    const cap = (A.people ?? 0) > 0 && near < (A.peopleFar ?? 0) ? A.people : 0;
    const capT = near < (A.peopleFar ?? 0) ? A.traffic ?? 0 : 0;
    if (!w.city || w.city.view || !(cap > 0 || capT > 0)) {
      if (it.cityLife) it.cityLife.group.visible = false;
      return;
    }
    if (!it.cityLife || it.cityLife.world !== w) {
      it.cityLife?.group.removeFromParent();
      it.cityLife = new CityLifeRenderer(it.group, { maxPeople: Math.max(1, cap), maxCars: Math.max(1, capT), countAs: 'city:' + it.name });
      it.cityLife.setWorld(w);
      it.cityLifeT = 1;
    }
    const L = it.cityLife;
    L.maxPeople = Math.min(L.people.max ?? cap, cap);
    L.maxCars = Math.min(L.bodies.sedan.cap, capT);
    it.cityLifeT += dt;
    if (it.cityLifeT >= 0.2) {
      it.cityLifeT = 0;
      L.update(dt, cam);
      L.group.traverse((o) => o.isMesh && (o.castShadow = false));
    }
    L.group.visible = true;
  }

  /**
   * A box cut out of what is drawn of the other places and their stand-ins (render/proxies.js): an indoor place
   * drawn with the place it is in round it (main.js updateProxies), the building that holds it (the HQ's shell,
   * its roof, its mast) is not drawn over it: its own world is what is drawn in its box. box: { min: [x, y, z],
   * max: [x, , z] } in the frame of the place you are in, from its floor up (nothing over it either), or null.
   * Clipping planes (three.js, renderer.localClippingEnabled) on the materials only these draw with: the coarse
   * surfaces', the stand-ins' columns', each place's full surface's (or voxels'); not the props', which share the
   * material library's with the place you are in (and no prop stands in a building's footprint).
   */
  setCut(box, proxies) {
    const key = box ? [...box.min, box.max[0], box.max[2]].join() : '';
    if (key === (this.cutKey ?? '')) return;
    this.cutKey = key;
    const P = (x, y, z, c) => new THREE.Plane(new THREE.Vector3(x, y, z), c);
    // (each plane's normal out of the box: inside it every distance is negative, and only there is it cut: clipIntersection)
    this.cut = box ? [P(-1, 0, 0, box.min[0]), P(1, 0, 0, -box.max[0]), P(0, 0, -1, box.min[2]), P(0, 0, 1, -box.max[2]), P(0, -1, 0, box.min[1])] : null;
    cutMaterial(this.coarseMat, this.cut);
    cutMaterial(proxies?.mat, this.cut);
    for (const it of this.items.values()) cutMaterial(it.full?.surface?.material ?? it.full?.voxels?.material, this.cut);
  }

  /** The schedule of the places by the camera's distance (sim/areas.js areaSchedule; the places' frame: the one you are in). */
  scheduleOf(proxies) {
    const cam = lod.cam;
    if (!cam || !this.enabled) return null;
    const areas = [];
    for (const [name, p] of proxies.items) {
      const z = p.zone;
      if (!z?.world) continue;
      const o = z.offset;
      const s = z.world.size;
      areas.push({ name, origin: o, size: s, min: o, max: [o[0] + s[0], o[1] + s[1], o[2] + s[2]] });
    }
    return areaSchedule(areas, null, cam, LIVE.areas ?? { full: 1, fullNear: 0 }, this.schedule);
  }

  /** How many places other than `it` the schedule draws in full this frame. */
  fullNow(it) {
    let n = 0;
    for (const [name, q] of this.schedule ?? []) if (name !== it.name && q.draw === 'full') n++;
    return n;
  }

  /** Run fn with the level-of-detail camera in a place's own coordinates (its origin at `o`). */
  local(o, fn) {
    const cam = lod.cam;
    const inView = lod.inView;
    if (cam) lod.cam = [cam[0] - o[0], cam[1] - o[1], cam[2] - o[2]];
    if (inView) lod.inView = (x, y, z, r) => inView(x + o[0], y + o[1], z + o[2], r);
    try {
      fn();
    } finally {
      lod.cam = cam;
      lod.inView = inView;
    }
  }

  startCoarse(it) {
    it.coarse = { ready: false, mesh: null };
    const c = it.coarse;
    this.jobs.push(coarseSurface(it.world, it.sea, this.box, this.coarseMat, (mesh) => {
      if (it.coarse !== c) return disposeCoarse(mesh);
      c.mesh = mesh;
      c.ready = true;
      it.group.add(mesh);
      freezeMatrices(it.group, new Set(it.group.children.filter((o) => o !== mesh)));
    }, () => it.coarse === c));
  }

  startObjects(it, view) {
    const ob = { ready: false, group: new THREE.Group() };
    it.objects = ob;
    it.group.add(ob.group);
    const w = it.world;
    const alive = () => it.objects === ob;
    let turning = new Set();
    this.jobs.push(
      (function* () {
        // (TreeRenderer.setWorld bumps the world's geometry version: that is ours, not a change)
        const v = w.geomVersion;
        ob.props = new PropsRenderer(ob.group);
        ob.props.sunLight = null; // (stained glass: lit as by a steady sun, not the active place's light)
        ob.props.sunDir = new THREE.Vector3(...(w.sunDir ?? view.sunDir ?? [0.6, 1.2, 0.4])).normalize();
        // (a prop a step, a tree or a patch of grass a step, a frame each at most: the area just walked out of
        // drawn beside you without a long frame, PLAN3 FU)
        for (const _ of ob.props.setWorldSteps(w)) {
          yield;
          if (!alive()) return;
        }
        // (its drawn parts follow their voxels only if they change: the place is not stepped)
        for (const d of ob.props.drawings ?? []) d.frozen = true;
        // (frozen: each prop's parts one mesh per kind of material, their colours in the vertices
        // (a church of parts each its own material to char by itself), all but what turns)
        turning = new Set(ob.props.spin.map((s) => s.o));
        for (const o of [...ob.props.group.children]) {
          mergeByMaterial(o, turning, { template: true });
          yield;
          if (!alive()) return;
        }
        ob.trees = new TreeRenderer(ob.group);
        // (frozen: shaded once, not twice a second; no shadows from a place you are not in)
        ob.trees.frozen = true;
        ob.trees.castShadows = false;
        ob.trees.grassCell = 48;
        const made = ob.trees.make(w);
        let st;
        while (!(st = made.next().value)?.done) {
          yield;
          if (!alive()) return;
        }
        ob.trees.setWorld(w, st);
        w.geomVersion = v;
        yield;
        if (!alive()) return;
        ob.vehicles = new VehicleRenderer(ob.group);
        ob.vehicles.mergeParts = true;
        ob.vehicles.setWorld(w);
        ob.volcanoes = new VolcanoRenderer(ob.group);
        ob.volcanoes.setWorld(w);
        ob.waterworks = new WaterworksRenderer(ob.group, { live: false });
        ob.waterworks.setWorld(w);
        ob.floats = new FloatRenderer(ob.group);
        ob.floats.setWorld(w);
        // (its props and trees stand still: their matrices not composed again every frame)
        ob.group.updateMatrixWorld(true);
        freezeMatrices(ob.props.group, turning);
        freezeMatrices(ob.trees.group, new Set(ob.trees.fur?.meshes ?? []));
        for (const g of [ob.group, ob.props.group, ob.trees.group]) g.matrixAutoUpdate = false;
        ob.ready = true;
      })(),
    );
  }

  startFull(it, view) {
    const f = { ready: false, group: new THREE.Group() };
    it.full = f;
    it.group.add(f.group);
    const w = it.world;
    const alive = () => it.full === f;
    const cut = () => this.cut ?? null; // (setCut's, when it is made)
    this.jobs.push(
      (function* () {
        if (view.surfaceMode === 'smooth') {
          const S = (f.surface = new WorldSurface(f.group));
          cutMaterial(S.material, cut());
          S.firstBudgetMs = 6; // (in the background: a few ms a frame, not the 120 of a scene's first meshing)
          S.budgetMs = 4;
          S.firstSendMs = 4; // (the workers' jobs gathered on this thread: 4 ms a frame of them, not as many as are free)
          S.shadeMs = 1;
          S.frozen = true; // (its shading as it froze: not swept again every 60 ms)
          S.assistMs = 0; // (meshed in the workers alone, where there are: render/meshPool.js)
          // (the area just walked out of, its surface still kept built by the view's: taken as it is, not meshed
          // again; walking back in, the view's takes it back: render/worldSurface.js adopt, PLAN3 FS)
          const kept = view.surface?.kept?.get(w);
          if (kept) {
            view.surface.kept.delete(w);
            S.kept = new Map([[w, kept]]);
          }
          S.setWorld(w);
          S.setVisible(true);
          while (!S.ready) {
            S.update(view.time ?? 0, view.camera);
            yield;
            if (!alive()) return;
          }
          S.update(view.time ?? 0, view.camera);
          S.group.traverse((o) => o.isMesh && (o.castShadow = false));
        } else {
          f.voxels = new VoxelRenderer(f.group);
          f.voxels.mode = view.voxels.mode;
          cutMaterial(f.voxels.material, cut());
          f.voxels.setWorld(w);
          f.voxels.update(0);
          finishStatic(f.voxels.mesh);
          if (f.voxels.mesh) freezeMatrices(f.group, new Set(f.group.children.filter((o) => o !== f.voxels.mesh)));
        }
        yield;
        if (!alive()) return;
        f.torches = new TorchRenderer(f.group);
        f.torches.setWorld(w);
        f.doors = new DoorRenderer(f.group);
        f.doors.setWorld(w);
        f.ready = true;
      })(),
    );
  }

  /** The background jobs, a few ms a frame (at least one step, so each moves on). */
  runJobs() {
    const t0 = performance.now();
    while (this.jobs.length && performance.now() - t0 < this.sliceMs) {
      const j = this.jobs[0];
      if (j.next().done) this.jobs.shift();
    }
  }

  dropFull(it) {
    if (!it.full) return;
    it.group.remove(it.full.group);
    it.full.voxels?.mesh?.geometry.dispose();
    it.full.voxels?.material.dispose();
    for (const b of it.full.surface?.batches ?? []) it.full.surface.disposeBatch(b);
    it.full.surface?.material.dispose();
    disposeTree(it.full.group);
    it.full = null;
  }

  dropObjects(it) {
    if (!it.objects) return;
    it.group.remove(it.objects.group);
    disposeTree(it.objects.group);
    it.objects = null;
  }

  drop(it) {
    if (it.cityLife) {
      it.cityLife.group.removeFromParent();
      it.cityLife.setWorld(null);
      it.cityLife = null;
    }
    this.dropFull(it);
    this.dropObjects(it);
    disposeCoarse(it.coarse?.mesh); // (its box and material are shared)
    it.coarse = null;
    this.group.remove(it.group);
  }

  /** Forget everything (a new scene). */
  clear() {
    for (const it of this.items.values()) this.drop(it);
    this.items.clear();
    this.jobs.length = 0;
  }
}

/** A material clipped by setCut's planes (null: not clipped). */
function cutMaterial(m, planes) {
  if (!m || (m.clippingPlanes ?? null) === planes) return;
  m.clippingPlanes = planes;
  m.clipIntersection = !!planes;
  m.needsUpdate = true;
}

/** A voxel mesh that no longer changes: no shadow of its own (far off), culled by its bounds. */
function finishStatic(mesh) {
  if (!mesh) return;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.frustumCulled = true;
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) {
      m.map?.dispose();
      m.dispose();
    }
  });
}

/** (the coarse level's numbers: src/files/rules/scenery.json coarse) */
const COARSE = SCENERY.coarse;
/** Whether a material is merged into the coarse cells (the ground, rock, water, the trees' voxels); else it is built: drawn at its own size. */
const MERGED_M = (() => {
  const a = new Uint8Array(256);
  for (const n of COARSE.merged) if (MAT[n] !== undefined) a[MAT[n]] = 1;
  return a;
})();
/**
 * A built voxel's faces, one kind for each side of it (-x, +x, -y, +y, -z, +z): a unit square on that side of the unit
 * cube at the origin, facing out, so a face's matrix is the voxel's (its size h, its corner). Shared by every place.
 */
const FACE_DIRS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
let FACES = null;
function faceGeometries() {
  if (FACES) return FACES;
  FACES = FACE_DIRS.map(([x, y, z]) => {
    const g = new THREE.PlaneGeometry(1, 1);
    // (a plane faces +z: turned to face the side's way, then moved onto that side of the cube)
    if (x) g.rotateY((x * Math.PI) / 2);
    if (y) g.rotateX((-y * Math.PI) / 2);
    if (z < 0) g.rotateY(Math.PI);
    g.translate(0.5 + 0.5 * x, 0.5 + 0.5 * y, 0.5 + 0.5 * z);
    return g;
  });
  return FACES;
}

/** A place's coarse surface let go: its cells' instances and its built faces' (the box, the faces' squares and the material are shared). */
export function disposeCoarse(mesh) {
  if (!mesh) return;
  for (const m of mesh.userData.fine ?? []) m.dispose();
  mesh.dispose();
}

/**
 * The coarse surface of a world (a generator: one slice a step): cells of k³ voxels (~0.5–0.8 m),
 * solid if any voxel in them is (as drawn: not the hidden ones, which are meshes), drawn where
 * one of their sides is open, coloured as the topmost voxel in them, as high as it (fitTops: the
 * shore and the terraces in steps of a voxel, not of a cell); none wholly under the sea. Only the
 * ground is merged so (scenery.json coarse.merged): what is built of voxels (the island's house,
 * mill and tavern, the castle's walls: FEAT-279, the far house seen from the village a lump of
 * 0.8 m cells) is drawn as its open faces at its own voxel size, one instanced mesh for each side
 * (mesh.userData.fine, children of the cells' mesh; userData.fineCell its size), at most
 * coarse.maxFineFaces of them (more: merged with the ground, as before).
 */
export function* coarseSurface(w, sea, box, mat, done, alive = () => true) {
  const { nx, ny, nz, h, mat: M, flags } = w;
  const k = Math.max(COARSE.minK ?? 2, Math.round((COARSE.cellM ?? 0.5) / h));
  const cx = Math.ceil(nx / k);
  const cy = Math.ceil(ny / k);
  const cz = Math.ceil(nz / k);
  const rep = new Int32Array(cx * cy * cz).fill(-1); // the cell's topmost voxel
  if (w.listDirty) w.rebuildLists();
  const solids = w.solids;
  const n = w.solidCount;
  const STEP = 120000;
  const cellOf = (i) => {
    const x = i % nx;
    const r = (i - x) / nx;
    const y = r % ny;
    const z = (r - y) / ny;
    return ((x / k) | 0) + cx * (((y / k) | 0) + cy * ((z / k) | 0));
  };
  const into = (i) => {
    const c = cellOf(i);
    const p = rep[c];
    if (p < 0 || ((i / nx) | 0) % ny > ((p / nx) | 0) % ny) rep[c] = i;
  };
  // what is built of voxels, apart: its voxels and their open sides (a bit a side, FACE_DIRS' order)
  const built = [];
  const sides = [];
  let faces = 0;
  const shown = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return false;
    const j = x + nx * (y + ny * z);
    return !!M[j] && !(flags[j] & F_HIDDEN);
  };
  for (let s = 0; s < n; s += STEP) {
    const e = Math.min(n, s + STEP);
    for (let q = s; q < e; q++) {
      const i = solids[q];
      if (!M[i] || flags[i] & F_HIDDEN) continue;
      if (MERGED_M[M[i]]) {
        into(i);
        continue;
      }
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      let open = 0;
      for (let d = 0; d < 6; d++) {
        const D = FACE_DIRS[d];
        if (!shown(x + D[0], y + D[1], z + D[2])) open |= 1 << d;
      }
      if (!open) continue; // (inside a wall: neither drawn nor a cell's)
      built.push(i);
      sides.push(open);
      for (let b = open; b; b &= b - 1) faces++;
    }
    yield;
    if (!alive()) return;
  }
  // (too much built for one place: merged with the ground, as every voxel was)
  const fine = faces > 0 && faces <= (COARSE.maxFineFaces ?? Infinity);
  if (!fine) for (const i of built) into(i);
  const cells = [];
  const cxy = cx * cy;
  const minTop = (sea ?? 0) - 0.6; // (wholly under the sea: not seen)
  for (let z = 0; z < cz; z++) {
    for (let y = 0; y < cy; y++)
      for (let x = 0; x < cx; x++) {
        const c = x + cx * (y + cy * z);
        if (rep[c] < 0) continue;
        if ((y + 1) * k * h < minTop) continue;
        const open =
          x === 0 || x === cx - 1 || z === 0 || z === cz - 1 || y === cy - 1 ||
          rep[c - 1] < 0 || rep[c + 1] < 0 || rep[c + cx] < 0 || (y > 0 && rep[c - cx] < 0) || rep[c - cxy] < 0 || rep[c + cxy] < 0;
        if (open) cells.push(c);
      }
    if (z % 16 === 15) {
      yield;
      if (!alive()) return;
    }
  }
  const mesh = new THREE.InstancedMesh(box, mat, Math.max(1, cells.length));
  const m = new THREE.Matrix4();
  const col = new Float32Array(Math.max(1, cells.length) * 3);
  const glow = new Float32Array(col.length);
  const s = k * h;
  // (placed and shaded a share a step: all at once, the area just left made coarse took 30 ms of a frame; PLAN3 GF)
  for (let j = 0; j < cells.length; j++) {
    const c = cells[j];
    const x = c % cx;
    const r = (c - x) / cx;
    const y = r % cy;
    const z = (r - y) / cy;
    // (open to the sky: as high as its top voxel, not the cell's top: FEAT-279's coarse voxel steps on the shore)
    let sy = Math.min(s, w.size[1] - y * s);
    if (COARSE.fitTops && (y === cy - 1 || rep[c + cx] < 0)) sy = Math.min(sy, (((((rep[c] / nx) | 0) % ny) + 1) * h) - y * s);
    m.makeScale(Math.min(s, w.size[0] - x * s), Math.max(h, sy), Math.min(s, w.size[2] - z * s));
    m.setPosition(x * s, y * s, z * s);
    mesh.setMatrixAt(j, m);
    shadeVoxel(w, rep[c], 0, 'realistic', col, glow, j * 3);
    if (j % 3000 === 2999) {
      yield;
      if (!alive()) return mesh.dispose();
    }
  }
  mesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
  mesh.count = cells.length;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.userData.cell = s;
  mesh.userData.fine = [];
  // what is built: each open side of its voxels a square of its own size, one instanced mesh a side
  if (fine) {
    const G = faceGeometries();
    const counts = new Int32Array(6);
    for (const o of sides) for (let d = 0; d < 6; d++) if (o & (1 << d)) counts[d]++;
    const F = G.map((g, d) => {
      const f = new THREE.InstancedMesh(g, mat, Math.max(1, counts[d]));
      f.userData.col = new Float32Array(Math.max(1, counts[d]) * 3);
      f.count = 0;
      return f;
    });
    const one = new Float32Array(3);
    const g1 = new Float32Array(3);
    for (let j = 0; j < built.length; j++) {
      const i = built[j];
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      m.makeScale(h, h, h);
      m.setPosition(x * h, y * h, z * h);
      shadeVoxel(w, i, 0, 'realistic', one, g1, 0);
      for (let d = 0; d < 6; d++) {
        if (!(sides[j] & (1 << d))) continue;
        const f = F[d];
        f.setMatrixAt(f.count, m);
        f.userData.col.set(one, f.count * 3);
        f.count++;
      }
      if (j % 4000 === 3999) {
        yield;
        if (!alive()) {
          for (const f of F) f.dispose();
          return mesh.dispose();
        }
      }
    }
    for (const f of F) {
      if (!f.count) {
        f.dispose();
        continue;
      }
      f.instanceColor = new THREE.InstancedBufferAttribute(f.userData.col, 3);
      delete f.userData.col;
      f.castShadow = false;
      f.receiveShadow = true;
      f.computeBoundingSphere();
      f.matrixAutoUpdate = false;
      f.updateMatrix();
      mesh.add(f);
      mesh.userData.fine.push(f);
    }
    mesh.userData.fineCell = h;
    mesh.userData.fineFaces = faces;
  }
  done(mesh);
}
