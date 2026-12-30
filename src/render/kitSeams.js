import * as THREE from 'three';
import { seamStrips, splitStrips, EDGE_RULES } from '../objects/edgeDecals.js';
import { EdgeDecals } from './edgeDecals.js';

/**
 * The seams between a scene's placed modular kit pieces (FEAT-366 left, WP-EDGEKIT; FEAT-367's kit, tagged `modular`:
 * docs/engine/world/modular-kit.md; docs/engine/rendering/materials.md#edge-decals). Each placed piece's drawing
 * (render/statue.js, made by render/props.js) tells this when its full mesh is in; a moment later (the file's
 * kitSeams.delay, so a street loading piece by piece is laid once) every piece's mesh is taken in the props' frame (its
 * see-through parts left out: the pane) and objects/edgeDecals.js seamStrips lays the joints where one meets another:
 * two walls end to end a flat strip across the joint, a trim on a wall's top or a wall on a floor tile one folded into
 * the corner. The strips are cut into squares (kitSeams.cell m) each its own EdgeDecals, so they are drawn near only
 * as an object's edge decals are (TIER_SECTIONS.edgeDecals).
 *
 *   const K = new KitSeams()     K.group goes beside the props (render/props.js)
 *   K.add(group, drawing)        a placed kit piece: its group (in the props' frame) and its StatueDrawing
 *   K.rebuild()                  laid again now (else K.schedule(): after the delay)
 *   K.stats()                    { pieces, strips, meshes }
 *   K.dispose()
 *
 * Limits: a piece's seams are laid where it was placed (a piece blown apart keeps its strips till the scene is built
 * again); a wall run into a corner column (its end inside the column) meets it along no edge of either: no seam there.
 */
const K = EDGE_RULES.kitSeams;
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();
const _v = new THREE.Vector3();

/** A placed piece's meshes as one piece ({ pos, idx }) in its group's parent's frame (see-through parts left out). null: none. */
export function kitPieceOf(group, meshes) {
  group.updateMatrix();
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const pos = [];
  for (const m of meshes ?? []) {
    const M = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!m.geometry || M?.transparent || /glass|pane/i.test(M?.name ?? '')) continue;
    const P = m.geometry.getAttribute('position');
    if (!P) continue;
    // (its place in the props' frame: the group's own matrix over the mesh's place in the group)
    _m.multiplyMatrices(group.matrix, _r.multiplyMatrices(inv, m.matrixWorld));
    const I = m.geometry.index;
    const n = I ? I.count : P.count;
    for (let k = 0; k < n; k++) {
      _v.fromBufferAttribute(P, I ? I.getX(k) : k).applyMatrix4(_m);
      pos.push(_v.x, _v.y, _v.z);
    }
  }
  if (pos.length < 9) return null;
  return { pos: Float32Array.from(pos), idx: Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) };
}

export class KitSeams {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'kit seams';
    this.items = [];
    this.timer = null;
    this.last = { pieces: 0, strips: 0, meshes: 0 };
  }

  /** A placed kit piece: its group (in the props' frame) and its drawing (told when its full mesh is in). */
  add(group, drawing) {
    this.items.push({ group, drawing });
    drawing.onBuilt = () => this.schedule();
  }

  /** Laid again after the file's delay (a street's pieces coming in one by one: laid once). */
  schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.rebuild();
    }, K.delay);
  }

  /** Every placed piece's seams laid again now. */
  rebuild() {
    this.clearMeshes();
    const pieces = [];
    for (const { group, drawing } of this.items) {
      if (group.userData.prop?.gone || !drawing.drawnByLevel?.[0]) continue;
      const p = kitPieceOf(group, drawing.drawnByLevel[0]);
      if (p) pieces.push(p);
    }
    const S = pieces.length > 1 ? seamStrips(pieces, { tint: K.color, opacity: K.opacity }) : null;
    const parts = splitStrips(S, K.cell);
    for (const { key, strips } of parts) {
      const e = new EdgeDecals(strips);
      e.name = `kit seams ${key}`;
      this.group.add(e);
    }
    this.last = { pieces: pieces.length, strips: S?.count ?? 0, meshes: parts.length };
    return this.last;
  }

  stats() {
    return { ...this.last };
  }

  clearMeshes() {
    for (const c of this.group.children) c.dispose?.();
    this.group.clear();
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.clearMeshes();
    this.items = [];
  }
}
