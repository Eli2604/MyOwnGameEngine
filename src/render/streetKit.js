import * as THREE from 'three';
import { material } from './pbr.js';
import { fileShapeAt, fileShapesReady, drawsShapesFrom } from './fileShapes.js';
import { STREET_KIT } from '../world/gen/city/streetKit.js';

/**
 * The city's street kit drawn (FEAT-412, WP-STREETKIT): its fire hydrants and speed limit signs where
 * src/world/gen/city/streetKit.js lays them (world.city.S.hydrants, S.signs), instanced, as the library's
 * props/city/fire-hydrant and props/city/speed-limit-sign (made by scripts/bakeStreetKit.mjs), each sign's number its
 * road's own limit stood on its face from props/city/sign-digits.
 *
 * Detail by distance from the eye (src/files/rules/streetKit.json lod; no Graphics switch): within lod.near m the
 * file's close level, every piece (a hydrant's nut, bolts and chains, a sign's clamps); within lod.far its far level
 * (lod1.glb) without the small pieces; further none. A sign's digits within lod.digits (close level within near). The
 * rungs given out again when the eye has moved lod.step m. Their looks the material library's in the rules' colours.
 *
 *   const K = new StreetKitProps(parent); K.build(city, yAt) (render/cityProps.js, once a city is there); K.update(eye)
 */
export const STREET_KIT_FILES = { hydrant: 'props/city/fire-hydrant', sign: 'props/city/speed-limit-sign', digits: 'props/city/sign-digits' };
drawsShapesFrom(Object.values(STREET_KIT_FILES));

const LOD = STREET_KIT.lod, BK = STREET_KIT.bake;
/** Each object's pieces and the look each is drawn in (src/files/rules/streetKit.json looks). */
export const STREET_KIT_PIECES = {
  hydrant: { Body: 'hydrant', Caps: 'hydrantCap', 'Nut (small)': 'hydrantCap', 'Bolts (small)': 'chain', 'Chains (small)': 'chain' },
  sign: { Post: 'post', Back: 'post', Face: 'face', Ring: 'ring', 'Clamps (small)': 'post' },
  digits: Object.fromEntries(Array.from({ length: 10 }, (_, d) => [`Digit ${d}`, 'digit'])),
};
const small = (name) => /\(small\)$/.test(name);

/** Where a sign's face is, out from its post's axis (m; as scripts/bakeStreetKit.mjs makes it). */
export const SIGN_FACE_X = BK.sign.post.r + BK.sign.plate.gap + BK.sign.plate.t + BK.sign.ring.t;

/** A hydrant's or sign's rung d m from the eye: 0 close (every piece, level 0), 1 far (level 1, no small piece), 2 none. */
export const rungAt = (d) => (d < LOD.near ? 0 : d < LOD.far ? 1 : 2);
/** A sign's digits' rung d m from the eye: 0 within near, 1 within digits, 2 none. */
export const digitRungAt = (d) => (d < LOD.near ? 0 : d < LOD.digits ? 1 : 2);

/** A limit's digits on a sign's face: [{ d, u }] (u: the glyph's centre, m to the right as read from its middle). */
export function digitLayout(text) {
  const s = String(text).replace(/[^0-9]/g, '');
  return [...s].map((ch, i) => ({ d: +ch, u: (i - (s.length - 1) / 2) * BK.digits.advance }));
}

/**
 * Digit d of a sign at its place (matrix M: the sign's) as an instance's matrix (out): on its face, centred u m to the
 * right as read, the file's digit (at z = −d × pitch) moved there.
 */
export function digitMatrix(M, d, u, out = new THREE.Matrix4()) {
  const off = new THREE.Matrix4().makeTranslation(SIGN_FACE_X, BK.sign.plate.y, -u + d * BK.digits.pitch);
  return out.multiplyMatrices(M, off);
}

export class StreetKitProps {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'streetKit';
    parent.add(this.group);
    this.mats = {};
    for (const [k, L] of Object.entries(STREET_KIT.looks)) if (k !== '_') this.mats[k] = material(L.kind, { color: L.color, roughness: L.roughness, metalness: L.metalness, space: 'object' });
    this.items = null;
    this.meshes = [];
    this.eye = null;
  }

  /** Its files read (render/fileShapes.js). */
  filesReady() {
    return fileShapesReady(Object.values(STREET_KIT_FILES));
  }

  /** From the city's streets (S.hydrants, S.signs), on the ground (yAt(x, z)). */
  build(city, yAt) {
    this.dispose();
    const S = city?.S;
    if (!S) return;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const place = (x, z, yaw) => {
      const y = yAt(x, z);
      return { x, y, z, M: m4.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), one).clone() };
    };
    const items = { hydrant: [], sign: [], digits: [] };
    for (const H of S.hydrants ?? []) items.hydrant.push(place(H.x, H.z, H.yaw));
    for (const G of S.signs ?? []) {
      const it = place(G.x, G.z, G.yaw);
      items.sign.push(it);
      for (const { d, u } of digitLayout(G.text ?? G.limit)) items.digits.push({ x: it.x, y: it.y, z: it.z, M: digitMatrix(it.M, d, u), piece: `Digit ${d}` });
    }
    this.items = items;
    // (a mesh a piece a rung, as many instances as could be drawn there; how many are its count)
    for (const [kind, pieces] of Object.entries(STREET_KIT_PIECES)) {
      const list = items[kind];
      if (!list.length) continue;
      for (const [piece, look] of Object.entries(pieces)) {
        const n = kind === 'digits' ? list.filter((it) => it.piece === piece).length : list.length;
        if (!n) continue;
        for (const rung of [0, 1]) {
          if (rung === 1 && small(piece)) continue;
          const geo = fileShapeAt(STREET_KIT_FILES[kind], piece, rung);
          if (!geo) continue;
          const mesh = new THREE.InstancedMesh(geo, this.mats[look], n);
          mesh.count = 0;
          mesh.castShadow = kind !== 'digits';
          mesh.receiveShadow = true;
          mesh.name = `streetKit.${kind}.${piece}.${rung}`;
          mesh.userData = { kind, piece, rung };
          this.group.add(mesh);
          this.meshes.push(mesh);
        }
      }
    }
    this.eye = null;
  }

  /** The rungs given out by the eye ([x, y, z], the city's frame) once it has moved lod.step m. */
  update(eye) {
    if (!this.items || !eye) return;
    if (this.eye && Math.hypot(eye[0] - this.eye[0], eye[1] - this.eye[1], eye[2] - this.eye[2]) < LOD.step) return;
    this.eye = [eye[0], eye[1], eye[2]];
    const rungOf = (it, kind) => {
      const d = Math.hypot(it.x - eye[0], it.y - eye[1], it.z - eye[2]);
      return kind === 'digits' ? digitRungAt(d) : rungAt(d);
    };
    const R = {};
    for (const kind of Object.keys(this.items)) R[kind] = this.items[kind].map((it) => rungOf(it, kind));
    for (const mesh of this.meshes) {
      const { kind, piece, rung } = mesh.userData;
      let n = 0;
      this.items[kind].forEach((it, i) => {
        if (R[kind][i] !== rung || (kind === 'digits' && it.piece !== piece)) return;
        mesh.setMatrixAt(n++, it.M);
      });
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (n) mesh.computeBoundingSphere();
    }
  }

  dispose() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose?.();
    }
    this.meshes = [];
    this.items = null;
    this.eye = null;
  }
}
