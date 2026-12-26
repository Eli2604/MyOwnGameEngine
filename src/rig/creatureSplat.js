import * as THREE from 'three';
import { attachCoat, detachCoat, stepCoat, CoatTraceFx } from '../render/coatTraceFx.js';
import { surfaceReadout } from '../sim/surfaceTrace.js';
import { THROWS } from '../sim/traceMap.js';

/**
 * FEAT-243: the Rig's Splat on a creature stand-in (a dog, an animal, a hoofed beast, a bird, an ape, a monkey): a throw
 * at its coat's own trace map (render/coatTraceFx.js, as the world gives a near one), stepped at the Splat's speed,
 * drips off it, the readout (sim/surfaceTrace.js surfaceReadout). Also the assistant's `splat { animal }`.
 *
 *   creatureThrow(F, o)       → { fluid, amount, spread, colour, from, at } in the world: o's own from/at (world), a
 *                               human's preset scaled to it (its direction, its height share), else at its middle
 *                               from a side (o.side: front, back, left, right, top)
 *   new CreatureSplat()       .throw(F, o, N) → { hits, readout }; .reset(); .readout(); .step(dt, drips); .release()
 */
export const SPLAT_SIDES = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0] };
/** A human's height (m): his presets' points are his bind pose's. */
const MAN_TALL = 1.8;
const _box = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();

/** Its box in the world (its root's meshes as drawn). */
function boxOf(F) {
  F.root.updateMatrixWorld(true);
  _box.makeEmpty();
  F.root.traverse((o) => {
    if (o.isMesh && o.visible !== false && o.geometry?.attributes?.position) _box.expandByObject(o, false);
  });
  if (_box.isEmpty()) _box.setFromCenterAndSize(F.root.getWorldPosition(_c), _s.set(0.5, 0.5, 0.5));
  return _box;
}

/** What is thrown at it and from where (the world). */
export function creatureThrow(F, o = {}) {
  const P = o.preset ? THROWS[o.preset] : null;
  if (o.preset && !P) throw new Error(`No throw "${o.preset}": ${Object.keys(THROWS).join(', ')}.`);
  const fluid = (P?.fluid ?? o.fluid ?? 'water') === 'puddle' ? 'water' : P?.fluid ?? o.fluid ?? 'water';
  const out = { fluid, amount: o.amount ?? P?.amount ?? 0.4, spread: o.spread ?? P?.spread ?? 0.15, ...(o.colour ? { colour: o.colour } : {}) };
  if (o.world && o.at && o.from) return { ...out, at: [...o.at], from: [...o.from] };
  const B = boxOf(F);
  B.getCenter(_c);
  B.getSize(_s);
  const reach = Math.max(0.5, Math.max(_s.x, _s.y, _s.z));
  if (P) {
    // (the man's throw scaled to it: at its height's share of his, from the same way round in its frame)
    _d.set(P.from[0] - P.at[0], P.from[1] - P.at[1], P.from[2] - P.at[2]).normalize().transformDirection(F.root.matrixWorld);
    const at = [_c.x, B.min.y + _s.y * Math.min(1, Math.max(0, P.at[1] / MAN_TALL)), _c.z];
    return { ...out, at, from: [at[0] + _d.x * reach, at[1] + _d.y * reach, at[2] + _d.z * reach] };
  }
  const side = SPLAT_SIDES[o.side ?? 'left'] ?? SPLAT_SIDES.left;
  _d.set(...side).transformDirection(F.root.matrixWorld);
  const at = [_c.x, _c.y, _c.z];
  return { ...out, at, from: [at[0] + _d.x * reach, at[1] + _d.y * reach + 0.05, at[2] + _d.z * reach] };
}

export class CreatureSplat {
  constructor() {
    this.F = null;
    this.speed = 1;
    this.fx = new CoatTraceFx();
  }

  /** Its figure now (another: the one before's map let go). */
  bind(F) {
    if (F !== this.F) {
      if (this.F?.coatTrace) detachCoat(this.F);
      this.F = F ?? null;
    }
    return this.F;
  }

  /** A throw at it (creatureThrow's o; N its map's texels a side). → { hits, readout } */
  throw(F, o = {}, N = 48) {
    this.bind(F);
    if (!F) throw new Error('No creature on the stage.');
    const T = F.coatTrace ?? attachCoat(F, { N });
    if (!T) return { hits: 0, readout: 'Nothing to throw at (no coat to keep it).' };
    const s = creatureThrow(F, o);
    let hits = 0;
    for (const t of this.fx.splatsOf(F, { splats: [s] })) hits += T.map.throwFluid(t).length;
    return { hits, readout: this.readout() };
  }

  reset() {
    this.F?.coatTrace?.map.clear();
    return this.readout();
  }

  readout() {
    const m = this.F?.coatTrace?.map;
    return m ? surfaceReadout(m) : 'Clean and dry.';
  }

  /** Stepped (dt × its speed); drops off it into drips (a BodyDrips) where it runs off. */
  step(dt, drips = null, floor = 0) {
    const F = this.F;
    if (!F?.coatTrace) return null;
    const map = stepCoat(F, dt * this.speed);
    if (map?.drips.length && drips) this.fx.dripsOff(F, map, drips, null, floor);
    if (map) map.drips.length = 0;
    return map;
  }

  /** Its map let go (its coat's one value drawn again). */
  release() {
    this.bind(null);
  }
}
