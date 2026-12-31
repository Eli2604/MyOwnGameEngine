/**
 * A light's icon (WP-LIGHTUX, FEAT-452): what Edit world (editor/lightMarkers.js) and human.html draw
 * at a light so you can see, click, move and aim it. A bulb for an omni light; for a directional one
 * a spotlight with its cone, its aim line and two handles: the aim handle at the aim line's end (drag:
 * the light aims at the pointer) and the rim handle on the cone's rim (drag: the cone widens or
 * narrows). Drawn over everything (no depth test), never cast or lit, its size by iconScale so it
 * stays clickable far off. Its sizes and colours: src/files/rules/lightUx.json icons.
 *
 *   const I = new LightIcon(); parent.add(I.group);
 *   I.update({ p, dir, cone, kind, colour, scale, selected, foot, handles });
 *   I.pickables()   the meshes a ray may hit (userData.light: true; userData.handle: 'aim' | 'cone')
 *   I.aimPoint, I.rimPoint   the handles' points (the parent's frame)
 */
import * as THREE from 'three';
import { LIGHT_UX, dirOf } from '../render/lightAim.js';

const I = LIGHT_UX.icons;
const Z = new THREE.Vector3(0, 0, 1);
const overlay = (m, order = 20) => {
  m.renderOrder = order;
  m.castShadow = m.receiveShadow = false;
  m.frustumCulled = false;
  return m;
};
const basic = (colour, opacity = I.opacity) => new THREE.MeshBasicMaterial({ color: colour, depthTest: false, depthWrite: false, transparent: true, opacity, fog: false, toneMapped: false });
const lineMat = (colour, opacity = I.opacity) => new THREE.LineBasicMaterial({ color: colour, depthTest: false, depthWrite: false, transparent: true, opacity, fog: false, toneMapped: false });

export class LightIcon {
  constructor({ name = 'light icon' } = {}) {
    const g = (this.group = new THREE.Group());
    g.name = name;
    g.userData.noShadow = true;
    // the body: a bulb (omni), or a spotlight's can (directional), at the light
    this.body = new THREE.Group();
    this.bulb = overlay(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), basic(I.colours.omni)), 22);
    this.socket = overlay(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.6, 10), basic(I.colours.stem)), 22);
    this.socket.position.y = 1.1;
    const canGeo = new THREE.CylinderGeometry(0.55, 1, 1.6, 14, 1, true);
    canGeo.rotateX(Math.PI / 2);
    canGeo.translate(0, 0, 0.2);
    this.can = overlay(new THREE.Mesh(canGeo, basic(I.colours.directional)), 22);
    this.can.material.side = THREE.DoubleSide;
    this.body.add(this.bulb, this.socket, this.can);
    for (const m of [this.bulb, this.socket, this.can]) m.userData.light = true;
    // the beam: its aim line, its cone's outline, the handles (in a frame along the beam, +z its way)
    this.beam = new THREE.Group();
    this.aimLine = overlay(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), Z.clone()]), lineMat(I.colours.aim)), 21);
    this.coneLines = overlay(new THREE.LineSegments(new THREE.BufferGeometry(), lineMat(I.colours.cone, I.coneOpacity)), 21);
    this.beam.add(this.aimLine, this.coneLines);
    this.aimHandle = overlay(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), basic(I.colours.aim)), 23);
    this.aimHandle.userData.handle = 'aim';
    this.rimHandle = overlay(new THREE.Mesh(new THREE.OctahedronGeometry(1), basic(I.colours.cone)), 23);
    this.rimHandle.userData.handle = 'cone';
    // the stem: down from the light to its foot (where the gizmo is)
    this.stem = overlay(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), lineMat(I.colours.stem, 0.5)), 20);
    g.add(this.body, this.beam, this.aimHandle, this.rimHandle, this.stem);
    this.coneDeg = null;
    this.aimPoint = [0, 0, 0];
    this.rimPoint = [0, 0, 0];
    this.state = {};
  }

  /** The cone's outline for cone degrees across, its length 1 along +z: four edges and the rim. */
  setCone(deg) {
    if (deg === this.coneDeg) return;
    this.coneDeg = deg;
    const half = ((Math.min(170, Math.max(1, deg)) / 2) * Math.PI) / 180;
    const r = Math.sin(half), z = Math.cos(half);
    const pts = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      pts.push(0, 0, 0, Math.cos(a) * r, Math.sin(a) * r, z);
    }
    const n = 32;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2;
      pts.push(Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(b) * r, Math.sin(b) * r, z);
    }
    this.coneLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.coneLines.geometry.computeBoundingSphere();
  }

  /**
   * Draw it: p the light ([x, y, z], the parent's frame), dir its beam (world, unit), cone degrees
   * across, kind omni | directional, colour its light's (the bulb tinted), scale (iconScale),
   * selected (highlighted), foot (where its object stands: the stem's end), handles (false: none).
   */
  update({ p, dir = null, cone = 50, kind = 'omni', colour = null, scale = 1, selected = false, foot = null, handles = true, showCone = true }) {
    this.state = { p, dir, cone, kind, scale };
    const s = scale * I.size;
    const D = dir ?? dirOf(0, 35);
    const directional = kind === 'directional';
    this.group.position.set(0, 0, 0);
    this.body.position.set(p[0], p[1], p[2]);
    this.body.scale.setScalar(s);
    const q = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(D[0], D[1], D[2]).normalize());
    this.body.quaternion.copy(directional ? q : new THREE.Quaternion());
    this.bulb.visible = this.socket.visible = !directional;
    this.can.visible = directional;
    const tint = selected ? I.colours.selected : colour ?? (directional ? I.colours.directional : I.colours.omni);
    (directional ? this.can : this.bulb).material.color.set(tint);
    // the beam (directional): its aim line and cone, the handles at the aim's end and on the rim
    const L = scale * I.aimLength;
    this.beam.visible = directional;
    this.beam.position.set(p[0], p[1], p[2]);
    this.beam.quaternion.copy(q);
    this.beam.scale.setScalar(L);
    this.coneLines.visible = directional && showCone;
    this.setCone(cone);
    const half = ((cone / 2) * Math.PI) / 180;
    this.aimPoint = [p[0] + D[0] * L, p[1] + D[1] * L, p[2] + D[2] * L];
    const rim = new THREE.Vector3(Math.sin(half), 0, Math.cos(half)).multiplyScalar(L).applyQuaternion(q);
    this.rimPoint = [p[0] + rim.x, p[1] + rim.y, p[2] + rim.z];
    const hs = scale * I.size * I.handle;
    this.aimHandle.visible = directional && handles;
    this.rimHandle.visible = directional && handles && showCone;
    this.aimHandle.position.set(...this.aimPoint);
    this.rimHandle.position.set(...this.rimPoint);
    this.aimHandle.scale.setScalar(hs * 1.6);
    this.rimHandle.scale.setScalar(hs * 1.4);
    // the stem down to its foot
    this.stem.visible = !!foot && Math.abs(foot[1] - p[1]) > 1e-3;
    if (this.stem.visible) {
      const a = this.stem.geometry.attributes.position;
      a.setXYZ(0, p[0], p[1], p[2]);
      a.setXYZ(1, foot[0], foot[1], foot[2]);
      a.needsUpdate = true;
      this.stem.geometry.computeBoundingSphere();
    }
  }

  /** The meshes a ray may hit: the body (its light), the handles shown. */
  pickables() {
    return [this.bulb, this.socket, this.can, this.aimHandle, this.rimHandle].filter((m) => m.visible && m.parent?.visible !== false);
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    this.group.parent?.remove(this.group);
  }
}

/** Where a ray ({ origin, dir }) meets the plane through `through` with normal n; null when parallel or behind. */
export function rayPlane(ray, through, n) {
  const den = n[0] * ray.dir[0] + n[1] * ray.dir[1] + n[2] * ray.dir[2];
  if (Math.abs(den) < 1e-6) return null;
  const k = (n[0] * (through[0] - ray.origin[0]) + n[1] * (through[1] - ray.origin[1]) + n[2] * (through[2] - ray.origin[2])) / den;
  if (k <= 0) return null;
  return ray.origin.map((o, i) => o + ray.dir[i] * k);
}
