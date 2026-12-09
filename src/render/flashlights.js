import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { lod } from './lod.js';
import { beamFall, placePool, poolTexture } from './lamps.js';
import { RigSpotLight } from './lightRig.js';

/**
 * The lights of flashlights (ai/flashlight.js): weapon lights and hand torches. A spot light each
 * would be far too many (every light in the scene is in every lit material's shader), so there is
 * a small pool: a fixed number of SpotLights (made once, so the shaders never recompile), given
 * each frame to the sources that matter most: the biggest on the screen (render/lod.js: their
 * size there, a budget of `flashlight`), the nearest first. The rest show only what each figure
 * draws itself: the lens's glow and its beam in the air (render/lightBeams.js); and, given the world,
 * the spot each throws where its beam falls (a soft disc on that face, found again every few
 * frames: render/lamps.js beamFall), at most FLASHLIGHT.fakeMax of them, one instanced draw.
 *
 *   pool.update([{ pos, dir, kind, key }], world?)   (world space: THREE.Vector3 or [x, y, z])
 */
export const FLASHLIGHT = { pool: 3, intensity: 9, range: 32, angle: 0.34, penumbra: 0.55, decay: 1.6, shadows: 1, fakeMax: 24, fakeEvery: 6, fakeK: 0.45 };
const LEVELS = [16, 5]; // px (radius 1.5 m): a spot light above 16, the glow and beam only below

export class FlashlightPool {
  constructor(scene, n = FLASHLIGHT.pool) {
    this.scene = scene;
    this.lights = [];
    lod.budgets.flashlight ??= n;
    for (let i = 0; i < n; i++) {
      const l = new RigSpotLight('#fff3dc', 0, FLASHLIGHT.range, FLASHLIGHT.angle, FLASHLIGHT.penumbra, FLASHLIGHT.decay);
      l.castShadow = i < FLASHLIGHT.shadows;
      if (l.castShadow) {
        l.shadow.mapSize.set(512, 512);
        l.shadow.camera.near = 0.1;
        l.shadow.camera.far = FLASHLIGHT.range;
        l.shadow.bias = -0.0015;
        l.shadow.autoUpdate = false; // (its shadow drawn only while it is given to someone: update)
      }
      scene.add(l, l.target);
      this.lights.push(l);
    }
    this.states = new Map();
    this.used = 0;
    // the spots of the torches beyond the pool: soft discs where their beams fall
    this.fakes = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: poolTexture(), color: '#fff3dc', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      FLASHLIGHT.fakeMax,
    );
    this.fakes.count = 0;
    this.fakes.visible = false;
    cullDynamic(this.fakes);
    this.fakes.renderOrder = 2;
    scene.add(this.fakes);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this.frame = 0;
  }
  /** Give the pool's lights to the sources that matter most this frame. */
  update(sources, world = null) {
    const V = (v) => (Array.isArray(v) ? new THREE.Vector3(v[0], v[1], v[2]) : v);
    const ranked = [];
    const rest = [];
    for (const s of sources) {
      if (!s) continue;
      const pos = V(s.pos), dir = V(s.dir);
      const st = this.states.get(s.key ?? s) ?? {};
      if (s.key != null) this.states.set(s.key, st);
      // (where the beam falls counts too: a light shone at the camera from far off still lights its ground)
      const lv = lod.level(st, pos.x + dir.x * 4, pos.y + dir.y * 4, pos.z + dir.z * 4, 1.5, LEVELS, 'flashlight');
      if (lv === 0) ranked.push({ pos, dir, size: st.size ?? 0, st });
      else if (lv === 1) rest.push({ pos, dir, size: st.size ?? 0, st });
    }
    ranked.sort((a, b) => b.size - a.size);
    this.standIns(world ? ranked.slice(this.lights.length).concat(rest) : [], world);
    this.used = Math.min(ranked.length, this.lights.length);
    this.lights.forEach((l, i) => {
      const r = ranked[i];
      // (unused: dark, but still there: a light added or removed would recompile every shader)
      if (!r) {
        l.intensity = 0;
        if (l.castShadow) l.shadow.autoUpdate = false;
        return;
      }
      l.intensity = FLASHLIGHT.intensity;
      if (l.castShadow) l.shadow.autoUpdate = true;
      l.position.copy(r.pos);
      l.target.position.copy(r.pos).addScaledVector(r.dir, 5);
      l.target.updateMatrixWorld();
    });
    if (this.states.size > 200) this.states.clear();
  }
  /** The torches without a light of the pool: a soft spot where each beam falls (refound every few frames). */
  standIns(list, world) {
    this.frame++;
    let n = 0;
    for (const r of list) {
      if (n >= FLASHLIGHT.fakeMax) break;
      const st = r.st;
      if (!st.fall || this.frame - (st.fallF ?? -99) >= FLASHLIGHT.fakeEvery) {
        st.fall = beamFall(world, { p: [r.pos.x, r.pos.y, r.pos.z], dir: [r.dir.x, r.dir.y, r.dir.z], range: FLASHLIGHT.range * 0.8 });
        st.fallF = this.frame;
      }
      const F = st.fall;
      if (!F.hit) continue;
      const rad = Math.max(0.3, Math.tan(FLASHLIGHT.angle) * F.s * 1.1);
      const k = FLASHLIGHT.fakeK * Math.max(0, 1 - F.s / (FLASHLIGHT.range * 0.8)) ** 1.5;
      this.fakes.setMatrixAt(n, placePool(this._m, this._q, this._v, this._s, F, rad));
      this.fakes.setColorAt(n, this._c.setScalar(k));
      n++;
    }
    this.fakes.count = n;
    this.fakes.visible = n > 0;
    this.fakes.instanceMatrix.needsUpdate = true;
    if (this.fakes.instanceColor) this.fakes.instanceColor.needsUpdate = true;
  }
  dispose() {
    for (const l of this.lights) {
      this.scene.remove(l, l.target);
      l.dispose?.();
    }
    this.lights.length = 0;
    this.scene.remove(this.fakes);
    this.fakes.geometry.dispose();
  }
}
