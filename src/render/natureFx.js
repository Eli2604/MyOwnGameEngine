import * as THREE from 'three';
import { particlesFor } from './particles.js';
import { cameraShake } from '../sim/shake.js';
import { cometTail, cometDir } from '../sim/nightSky.js';
import { RigPointLight } from './lightRig.js';
import { cullDynamic } from './culling.js';

/**
 * Nature's forces drawn (PLAN3 CZ; sim/nature.js and its parts). What the voxels and the other
 * renderers already show is theirs: a quake's fissures and slides, a crater and its rim (the
 * voxel mesh), a tornado's funnel (render/stirrers.js: it is a wind hose), the debris and the dust
 * (render/debris.js), a strike's fireball and fires (render/flames.js), the sea drawn back (the
 * ocean at the sea's level). Here:
 *
 *  - the tsunami's flood: the water over the land, column by column at its depth (a heightfield
 *    over the world, coarse on a large one), brown-green with what it carries, white at its front
 *    and where it runs fast and shallow; redrawn when the flood changes (four times a second);
 *  - a meteor's fireball: its glowing head and its trail behind it as it comes down, a flash
 *    lighting the ground where it strikes;
 *  - a shower's meteors: streaks across the sky from its radiant;
 *  - a comet: its head and its tails across the sky, pointing away from the sun (sim/nightSky.js
 *    cometTail: the straight blue ion tail and the broader, curved yellow-white dust tail), shown
 *    as the sky darkens;
 *  - the orbit camera shaken by the ground's tremble (a quake, a blast: sim/shake.js cameraShake;
 *    player/walk.js shakes the walking one).
 *
 * Cost: nothing without them; the flood's mesh (a vertex a column, or one in every few) rewritten
 * when the flood changes, a few hundred points for the sky.
 */
const FLOOD_MAX = 192; // vertices along a side at most
const TRAIL = 40;
const MAX_METEORS = 4;
const SKY_STREAKS = 24;
const STREAK_PTS = 10;
const COMET_PTS = 900;

export class NatureFxRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'nature-fx';
    parent.add(this.group);
    this.sprite = glowSprite();
    this.flood = null;
    this.floodSeen = -1;
    // the fireballs: heads and trails, one Points
    const mp = new Float32Array(MAX_METEORS * TRAIL * 3), mc = new Float32Array(MAX_METEORS * TRAIL * 3), ms = new Float32Array(MAX_METEORS * TRAIL);
    this.fire = points(mp, mc, ms, this.sprite, true);
    this.group.add(this.fire);
    // the shower's streaks and the comet: on the sky (round the eye)
    const sp = new Float32Array(SKY_STREAKS * STREAK_PTS * 3), sc = new Float32Array(SKY_STREAKS * STREAK_PTS * 3), ss = new Float32Array(SKY_STREAKS * STREAK_PTS);
    this.streaks = points(sp, sc, ss, this.sprite, false);
    this.group.add(this.streaks);
    const cp = new Float32Array(COMET_PTS * 3), cc = new Float32Array(COMET_PTS * 3), cs = new Float32Array(COMET_PTS);
    this.comet = points(cp, cc, cs, this.sprite, false);
    this.comet.userData.seed = Float32Array.from({ length: COMET_PTS * 3 }, (_, k) => hash(k));
    this.group.add(this.comet);
    // (in the scene from the start, dark until a strike: a light shown later changes the lights' count
    // and recompiles every lit shader in the scene: the strike's ~20-50 s stall, PLAN3 DC; render/enemies.js)
    this.flash = new RigPointLight(0xffd9a0, 0, 400, 1.6);
    this.group.add(this.flash);
    this.shakeOff = new THREE.Vector3();
    this.stats = { ms: 0 };
  }

  setWorld(world) {
    this.world = world;
    this.floodSeen = -1;
    if (this.flood) this.flood.visible = false;
  }

  /** The orbit camera off by the ground's tremble (undone first, before the controls move it). */
  unshake(camera) {
    if (this.shakeOff.lengthSq() > 0) camera.position.sub(this.shakeOff);
    this.shakeOff.set(0, 0, 0);
  }
  shakeCamera(camera, world, eye, time) {
    const k = world?.shake ? cameraShake(world, eye) : 0;
    if (k <= 0.01) return;
    const a = k * 0.35;
    this.shakeOff.set(Math.sin(time * 37.1) * a, Math.sin(time * 41.7 + 1) * a * 0.6, Math.sin(time * 33.3 + 2) * a);
    camera.position.add(this.shakeOff);
  }

  /** One frame: eye (world coordinates, as the sim's), the camera's far, the sun's direction (scene). */
  update(world, eye, { far = 2000, sunDir = null, time = 0 } = {}) {
    const t0 = performance.now();
    const N = world?.nature;
    this.updateFlood(world, N?.tsunami ?? null);
    this.updateMeteors(world, N);
    this.updateSky(world, N, eye, far, sunDir, time);
    this.stats.ms = performance.now() - t0;
  }

  updateFlood(w, T) {
    if (!T || !T.version) {
      if (this.flood) this.flood.visible = false;
      return;
    }
    if (T.version === this.floodSeen && this.flood?.visible) return;
    this.floodSeen = T.version;
    const { nx, nz, h } = w;
    const st = Math.max(1, Math.ceil(Math.max(nx, nz) / FLOOD_MAX));
    const gx = Math.ceil(nx / st), gz = Math.ceil(nz / st);
    if (!this.flood || this.flood.userData.gx !== gx || this.flood.userData.gz !== gz) {
      if (this.flood) {
        this.group.remove(this.flood);
        this.flood.geometry.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gx * gz * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gx * gz * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let z = 0; z < gz - 1; z++)
        for (let x = 0; x < gx - 1; x++) {
          const a = x + gx * z;
          idx.push(a, a + gx, a + 1, a + 1, a + gx, a + gx + 1);
        }
      g.setIndex(idx);
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.12, metalness: 0.05, depthWrite: false, side: THREE.DoubleSide });
      this.flood = new THREE.Mesh(g, m);
      this.flood.userData = { gx, gz, noAO: true };
      cullDynamic(this.flood, { pad: 0.2 }); // (the water's sheet written as it runs)
      this.flood.renderOrder = 2;
      this.group.add(this.flood);
    }
    const P = this.flood.geometry.attributes.position.array, C = this.flood.geometry.attributes.color.array;
    const lv = w.sea?.level ?? -Infinity;
    for (let z = 0; z < gz; z++)
      for (let x = 0; x < gx; x++) {
        const cx = Math.min(nx - 1, x * st), cz = Math.min(nz - 1, z * st);
        const c = cx + nx * cz;
        const g = (w.colTop[c] + 1) * h;
        const d = T.depth[c];
        const v = x + gx * z;
        const wet = d > 0.01;
        P[v * 3] = (cx + 0.5) * h;
        P[v * 3 + 1] = wet ? Math.max(g, lv) + d : Math.max(g, lv) - 0.05;
        P[v * 3 + 2] = (cz + 0.5) * h;
        // grey-green with silt; white at the bore's front and in the thin water at its edge
        const s = P[v * 3] * T.dir[0] + P[v * 3 + 2] * T.dir[1];
        const front = T.phase === 'run' ? Math.exp(-Math.max(0, T.front - s) / 4) : 0;
        const foam = wet ? Math.min(1, front + (d < 0.12 ? 0.35 : 0) + 0.15 * Math.min(1, Math.abs(T.speed[c]) / 10)) : 0;
        C[v * 4] = 0.16 + 0.74 * foam;
        C[v * 4 + 1] = 0.24 + 0.68 * foam;
        C[v * 4 + 2] = 0.22 + 0.7 * foam;
        C[v * 4 + 3] = wet ? Math.min(0.88, 0.45 + d * 0.5 + 0.3 * foam) : 0;
      }
    this.flood.geometry.attributes.position.needsUpdate = true;
    this.flood.geometry.attributes.color.needsUpdate = true;
    this.flood.geometry.computeVertexNormals();
    this.flood.visible = true;
  }

  updateMeteors(w, N) {
    const L = N?.meteors ?? [];
    const pos = this.fire.geometry.attributes.position.array, col = this.fire.geometry.attributes.color.array, size = this.fire.geometry.attributes.size.array;
    let n = 0;
    let flashK = 0, flashAt = null;
    const now = w?.time ?? 0;
    for (const M of L.slice(0, MAX_METEORS)) {
      if (!M.hit) {
        // its head and its trail back along its way, cooling from white to orange to red
        const dir = [M.from[0] - M.to[0], M.from[1] - M.to[1], M.from[2] - M.to[2]];
        const dl = Math.hypot(...dir) || 1;
        const len = Math.min(dl * M.u, 60 + 260 * M.u);
        for (let k = 0; k < TRAIL; k++) {
          const f = k / (TRAIL - 1);
          for (let c = 0; c < 3; c++) pos[n * 3 + c] = M.p[c] + (dir[c] / dl) * len * f;
          const hot = 1 - f;
          col[n * 3] = 1;
          col[n * 3 + 1] = 0.45 + 0.5 * hot ** 2;
          col[n * 3 + 2] = 0.15 + 0.8 * hot ** 4;
          size[n] = (k === 0 ? 34 : 18 * (1 - f) + 3) * (0.6 + 0.6 * M.size);
          n++;
        }
      } else {
        const a = now - M.hitT;
        if (a < 1.2) {
          flashK = Math.max(flashK, (1 - a / 1.2) ** 2);
          flashAt = M.to;
        }
      }
    }
    for (let k = n; k < MAX_METEORS * TRAIL; k++) size[k] = 0;
    // the fireball drawn by the one fire (render/particles.js: a stream of 'fireball', its colour the
    // blackbody's by its heat, as bright as the flames' gain against the scene's light: PLAN3 EB)
    const fx = particlesFor(this.group);
    if (fx) {
      const S = (this.fireStream ??= fx.stream('meteors', 'fireball', MAX_METEORS * TRAIL));
      S.begin();
      for (let k = 0; k < n; k++) {
        const f = (k % TRAIL) / (TRAIL - 1);
        S.add(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], size[k], 1, 1, 1, 0.9 * (1 - 0.6 * f), 1700 - 900 * f);
      }
      S.end();
      this.fire.visible = false;
    }
    this.fire.geometry.attributes.position.needsUpdate = true;
    this.fire.geometry.attributes.color.needsUpdate = true;
    this.fire.geometry.attributes.size.needsUpdate = true;
    if (!fx) this.fire.visible = n > 0;
    if (!(flashK > 0)) this.flash.intensity = 0;
    if (flashAt) {
      this.flash.position.set(flashAt[0], flashAt[1] + 8, flashAt[2]);
      this.flash.intensity = 3e4 * flashK;
    }
  }

  updateSky(w, N, eye, far, sunDir, time) {
    const R = far * 0.8;
    const e = eye ?? [0, 0, 0];
    const night = sunDir ? Math.max(0, Math.min(1, (-sunDir[1] + 0.03) / 0.14)) : 1;
    // the shower's streaks
    const S = N?.shower;
    {
      const pos = this.streaks.geometry.attributes.position.array, col = this.streaks.geometry.attributes.color.array, size = this.streaks.geometry.attributes.size.array;
      let n = 0;
      const now = w?.time ?? 0;
      if (S && night > 0.05) {
        const r0 = cometDir(S.radiant);
        // (two directions across the sky at the radiant)
        const ax = Math.abs(r0[1]) < 0.95 ? norm(cross(r0, [0, 1, 0])) : [1, 0, 0];
        const ay = cross(ax, r0);
        for (const m of S.visual.slice(-SKY_STREAKS)) {
          const u = (now - m.t0) / m.dur;
          if (u < 0 || u > 1) continue;
          const dirAt = (deg) => {
            const th = (deg * Math.PI) / 180;
            const off = [Math.cos(m.a) * ax[0] + Math.sin(m.a) * ay[0], Math.cos(m.a) * ax[1] + Math.sin(m.a) * ay[1], Math.cos(m.a) * ax[2] + Math.sin(m.a) * ay[2]];
            return norm([r0[0] * Math.cos(th) + off[0] * Math.sin(th), r0[1] * Math.cos(th) + off[1] * Math.sin(th), r0[2] * Math.cos(th) + off[2] * Math.sin(th)]);
          };
          const head = m.d0 + m.len * u;
          const bright = Math.min(1, (3 - m.mag) / 4) * night * Math.sin(Math.PI * Math.min(1, u * 1.2));
          for (let k = 0; k < STREAK_PTS; k++) {
            const d = dirAt(head - (k / STREAK_PTS) * Math.min(m.len * u, 8));
            if (d[1] < -0.02) continue;
            for (let c = 0; c < 3; c++) pos[n * 3 + c] = e[c] + d[c] * R;
            const f = 1 - k / STREAK_PTS;
            col[n * 3] = bright * (0.8 + 0.2 * f);
            col[n * 3 + 1] = bright * (0.85 + 0.15 * f);
            col[n * 3 + 2] = bright;
            size[n] = 1.5 + 2.5 * f;
            n++;
          }
        }
      }
      for (let k = n; k < SKY_STREAKS * STREAK_PTS; k++) size[k] = 0;
      this.streaks.geometry.attributes.position.needsUpdate = true;
      this.streaks.geometry.attributes.color.needsUpdate = true;
      this.streaks.geometry.attributes.size.needsUpdate = true;
      this.streaks.visible = n > 0;
    }
    // the comet
    const K = N?.comet;
    if (!K || night < 0.02) {
      this.comet.visible = false;
      return;
    }
    const c = K.dir ?? cometDir(K);
    const s = sunDir ? norm(sunDir) : [0, -1, 0];
    const t = cometTail(c, s);
    const side = norm(cross(c, t));
    const pos = this.comet.geometry.attributes.position.array, col = this.comet.geometry.attributes.color.array, size = this.comet.geometry.attributes.size.array;
    const seed = this.comet.userData.seed;
    const Lt = (K.tail * Math.PI) / 180;
    const b = (K.bright ?? 1) * night;
    for (let k = 0; k < COMET_PTS; k++) {
      const r1 = seed[k * 3], r2 = seed[k * 3 + 1], r3 = seed[k * 3 + 2];
      let th, spread, rgb, sz;
      if (k < 40) {
        // the head (coma): a tight bright cloud
        th = r1 * 0.004;
        spread = (r2 - 0.5) * 0.006;
        rgb = [0.85, 1, 0.9];
        sz = 3 + 4 * (1 - r1);
      } else if (k < 380) {
        // the ion tail: straight, narrow, blue
        th = Lt * r1 ** 1.3;
        spread = (r2 - 0.5) * 0.004 * (1 + 3 * r1);
        rgb = [0.45, 0.65, 1];
        sz = 1.4 + 1.6 * (1 - r1);
      } else {
        // the dust tail: broader, curving to one side, yellow-white
        th = Lt * 0.75 * r1 ** 1.1;
        spread = (r2 - 0.5) * 0.03 * r1 + 0.05 * r1 * r1;
        rgb = [1, 0.92, 0.75];
        sz = 1.2 + 1.8 * (1 - r1);
      }
      const d = norm([c[0] * Math.cos(th) + t[0] * Math.sin(th) + side[0] * spread, c[1] * Math.cos(th) + t[1] * Math.sin(th) + side[1] * spread, c[2] * Math.cos(th) + t[2] * Math.sin(th) + side[2] * spread]);
      for (let q = 0; q < 3; q++) pos[k * 3 + q] = e[q] + d[q] * R;
      const fade = b * (k < 40 ? 1 : (1 - r1) ** 1.5 * (0.5 + 0.5 * r3)) * (0.9 + 0.1 * Math.sin(time * 0.7 + k));
      col[k * 3] = rgb[0] * fade;
      col[k * 3 + 1] = rgb[1] * fade;
      col[k * 3 + 2] = rgb[2] * fade;
      size[k] = d[1] < -0.02 ? 0 : sz;
    }
    this.comet.geometry.attributes.position.needsUpdate = true;
    this.comet.geometry.attributes.color.needsUpdate = true;
    this.comet.geometry.attributes.size.needsUpdate = true;
    this.comet.visible = true;
  }
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const hash = (k) => {
  const x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Additive glowing points, each its own size (px, or m when `world`), its own colour. */
function points(pos, col, size, map, world) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uWorld: { value: world ? 1 : 0 } },
    vertexShader: `
      attribute float size;
      varying vec3 vCol;
      uniform float uWorld;
      void main() {
        vCol = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        // (a world size in metres: by its distance; else pixels)
        gl_PointSize = uWorld > 0.5 ? size * 600.0 / max(1.0, -mv.z) : size;
        if (size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec3 vCol;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vCol * a, a);
      }`,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const p = new THREE.Points(g, m);
  cullDynamic(p, { pad: 60 }); // (meteors, streaks, a comet: written on the CPU; a head is tens of metres of glare)
  p.visible = false;
  p.renderOrder = 4;
  p.userData.noAO = true;
  return p;
}

function glowSprite() {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2);
      const a = Math.max(0, 1 - r) ** 2;
      const o = (i + n * j) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}
