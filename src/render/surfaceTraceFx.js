import * as THREE from 'three';
import { netSample, resample, relink, wetMass, dryMass } from '../sim/surfaceTrace.js';
import { sampleEnv, dryRate } from '../sim/bodyWeather.js';
import { attachSurface, detachSurface, stepSurface, netLayout, setSurfaceUv } from '../operator/surfaceTraceFig.js';
import { LIVE } from './quality.js';

/**
 * Objects' cloth keeps what touched it (FEAT-197, PLAN3 GT): the hanging cloths of the line simulation
 * (render/hangingCloth.js ClothSheets: sails, tents, awnings, flags, banners, the wash on its line) near
 * the camera get a trace map (sim/surfaceTrace.js) on their sheet, by the LOD as a figure's:
 *  - **near** (within twice the quality's traceNear of the camera, the nearest `max`): a map of 48 texels a
 *    side (64 at high and up) over the cloth's own grid; the rain and the snow on whichever side faces them
 *    (its weather sampled at its middle: the sky open over it, the wind), drying by the air, the runs down
 *    the way it hangs now (relinked every second: a sail filled by the wind), heavier where wet (its points'
 *    masses by their wet and the cloth's soak: sim/surfaceTrace.js wetMass), what is thrown at it
 *    (`net.splats`: [{ fluid, amount, from, at, … }], the assistant's and a scene's);
 *  - beyond: no map (its look's own wetness as it was made: sim/lines.js wet), its points' masses dry again.
 * `stats`: maps, texels stepped, uploads.
 */
const DRY0 = dryRate({ T: 20, RH: 0.6 });
/** The scene's weather as the view last gave it (render/ropes.js): for the cloths drawn elsewhere (a ship's sails, render/frigateSail.js). */
const LAST = { weather: null };
const _c = new THREE.Vector3();

/** A cloth's uv onto its map (render/hangingCloth.js rebuild: 'unit' once over it with v up, else metres over its look's period). */
export function netUvK(net, look) {
  const W = Math.max(1e-6, (net.cols - 1) * net.dx), H = Math.max(1e-6, (net.rows - 1) * net.dy);
  if (look?.uv === 'unit') return [1, -1, 0, 1];
  const per = look?.per ?? 0.05;
  return [per / W, -per / H, 0, per / H];
}

export class SurfaceTraceFx {
  constructor() {
    this.held = new Map(); // net -> { C, T, mass, relinkT, envT, env }
    this.stats = { maps: 0, texels: 0, uploads: 0, ms: 0 };
  }

  /**
   * Each frame after the sheets are drawn. sheets: a ClothSheets; o: { dt, cam (Vector3), world, weather }. Where there
   * is no world and no camera (the Rig's stage, render/rigShipWeather.js): o.all (every sheet, the largest first, no
   * camera needed), o.env (the weather on them as sampleEnv gives it: { rain (mm/h), snow, wind [x, z], T, RH, sun,
   * open }), o.max (how many maps at most: 16 at most).
   */
  update(sheets, o = {}) {
    const t0 = performance.now();
    if (o.weather) LAST.weather = o.weather;
    const S = this.stats;
    S.texels = 0;
    const N = LIVE.traceN ? (LIVE.traceN >= 128 ? 64 : 48) : 0;
    const near = (LIVE.traceNear ?? 5) * 2, max = Math.max(0, Math.min(o.max != null ? 16 : 8, o.max ?? (LIVE.traceMax ?? 3) + 1));
    const cand = [];
    if (N && (o.cam || o.all) && sheets?.cloths) {
      for (const [net, C] of sheets.cloths) {
        if (net.look?.kind === 'beads' || net.look?.kind === 'strips' || !C.mesh?.geometry) continue;
        // (all of them: the largest sheets first)
        if (o.all) {
          cand.push([-(net.cols - 1) * (net.dx ?? 0) * (net.rows - 1) * (net.dy ?? 0), net, C]);
          continue;
        }
        if (!C.mesh.geometry.boundingSphere) continue;
        const bs = C.mesh.geometry.boundingSphere;
        _c.copy(bs.center).applyMatrix4(C.mesh.matrixWorld);
        const d = _c.distanceTo(o.cam) - bs.radius;
        if (d < near || net.splats?.length) cand.push([d, net, C]);
      }
      cand.sort((a, b) => a[0] - b[0]);
    }
    const keep = new Set(cand.slice(0, max).map((c) => c[1]));
    for (const [net, H] of this.held) if (!keep.has(net) || !sheets.cloths.has(net) || sheets.cloths.get(net) !== H.C) this.free(net);
    for (const [, net, C] of cand.slice(0, max)) {
      let H = this.held.get(net);
      if (!H) {
        const L = netLayout(net, N, net.material === 'pvc' || net.material === 'leather' ? 'hard' : 'cloth');
        C.mesh.updateMatrixWorld();
        relink(L, C.mesh.matrixWorld.elements);
        const T = attachSurface(C.mesh, { layout: L, uvK: netUvK(net, C.look) });
        H = { C, T, mass: {}, relinkT: 0, envT: 1, env: null };
        this.held.set(net, H);
      }
      this.feed(net, H, o);
      const map = stepSurface(H.T, o.dt ?? 0);
      S.texels += map.cost.texels;
      map.cost.texels = 0;
      map.drips.length = 0;
      if ((net.lod ?? 'sim') === 'sim') wetMass(map, net, H.mass);
    }
    S.maps = this.held.size;
    S.uploads = [...this.held.values()].reduce((a, H) => a + H.T.uploads, 0);
    S.ms = performance.now() - t0;
    return S;
  }

  /** Its weather (rain, snow, the air's drying), its shape now, what was thrown at it. */
  feed(net, H, o) {
    const map = H.T.map, dt = o.dt ?? 0, L = map.L;
    for (const s of net.splats?.splice(0) ?? []) {
      if (s.fresh) map.clear();
      if (s.uv) map.splatUV(s.uv[0], s.uv[1], s);
      else if (s.p) map.splatAt(s.p, s);
      else map.throwFluid(s);
    }
    if ((H.relinkT += dt) > 1) {
      H.relinkT = 0;
      resample(L, netSample(net));
      H.C.mesh.updateMatrixWorld();
      relink(L, H.C.mesh.matrixWorld.elements);
      setSurfaceUv(H.T, netUvK(net, H.C.look));
    }
    if (o.env) H.env = o.env;
    else if ((H.envT += dt) > 0.5 && o.world) {
      H.envT = 0;
      const bs = H.C.mesh.geometry.boundingSphere;
      _c.copy(bs.center).applyMatrix4(H.C.mesh.matrixWorld);
      try {
        H.env = sampleEnv(o.world, o.weather ?? LAST.weather ?? {}, [_c.x, _c.y - 1.85, _c.z]);
      } catch {
        H.env = null;
      }
    }
    const env = H.env;
    if (!env) return;
    map.env.dry = Math.max(0.05, Math.min(6, dryRate(env) / DRY0));
    map.env.T = env.T ?? 10;
    map.env.sun = env.sun ?? 0;
    if (env.rain > 0) map.rain(env.rain, env.wind ?? [0, 0], dt, env.open ?? 1);
    if (env.snow > 0) map.snow(env.snow, env.wind ?? [0, 0], dt, env.open ?? 1);
  }

  /** A cloth's map freed: its material and its points' masses as they were. */
  free(net) {
    const H = this.held.get(net);
    if (!H) return;
    detachSurface(H.C.mesh);
    dryMass(net, H.mass);
    this.held.delete(net);
  }
  clear() {
    for (const net of [...this.held.keys()]) this.free(net);
  }
}
