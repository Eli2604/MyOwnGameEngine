import * as THREE from 'three';
import { objectModel, drawsFrom } from './objectFiles.js';
import { rigOf, compileJoints, jointsPose } from '../rig/rigFiles.js';

/**
 * The fighter jet as the world draws it: its 📦 object (public/library/objects/vehicles/air/jet-detailed: its pieces, its
 * levels, the canopy's and the flaps' hinges) moved by its rig file (public/examples/rigs/jet.rig.json), not built
 * here (FEAT-200, PLAN3 GX; the code that built it was baked into the file and deleted). A twin-engine fighter in the
 * manner of the MiG-29: nose +x, wings along ±z, up +y, wheels on y = 0 (the frame the simulation flies it in).
 *
 *   const j = buildJetMesh(color, rockets)   (its file read before: render/objectFiles.js, main.js reads the world's)
 *     j.group, j.parts { wingL, wingR, tail, fin, engine } (each a group of its pieces: darkened alone, shadeJetPart),
 *     j.canopy, j.gear, j.racks (the rockets on their rails, in firing order), j.flaps [left, right] (their hinges:
 *     rotation.z), j.flame (the engines' flames: y its length), j.anchors (the rig file's: pilot, glow),
 *     j.model (objectFiles.js'), j.pose(state) (the rig's joints: { canopy 0..1, flaps rad })
 *
 * The flames are an effect, not the object: drawn here where the rig file puts them.
 */
export const JET_OBJECT = 'vehicles/air/jet-detailed';
drawsFrom(JET_OBJECT);

export function buildJetMesh(color = '#7a8590', rockets = 8) {
  const R = rigOf('jet', 'jet');
  const paint = R.paint ?? {};
  const parts = R.parts ?? {};
  const M = objectModel(R.object ?? JET_OBJECT, {
    // (each jet its own: the world and the flight darken its parts by their char and damage)
    unique: true,
    apart: Object.values(parts).flat(),
    tint: color && paint.color && color.toLowerCase() !== paint.color.toLowerCase() ? { kind: paint.kind ?? 'paint', from: paint.color, to: color } : null,
  });
  if (!M) throw new Error(`The jet's file (${R.object ?? JET_OBJECT}) is not read yet: render/objectFiles.js loadObjectFiles first`);
  const g = M.group;
  const piece = (n) => M.pieces.get(n) ?? new THREE.Group();
  // a part of the flight model: its pieces as one (shown, darkened together)
  const part = (names) => {
    const list = names.map(piece);
    if (list.length === 1) return list[0];
    const P = { isPart: true, pieces: list };
    Object.defineProperty(P, 'visible', { get: () => list[0].visible, set: (v) => list.forEach((q) => (q.visible = v)) });
    return P;
  };
  const racks = (R.racks ?? []).map(piece);
  racks.forEach((r, k) => (r.visible = k < rockets));
  // the engines' flames (scaled by the flight model: y = length)
  const A = R.anchors ?? {};
  const flame = new THREE.Group();
  flame.position.set(...(A.flame ?? [-7.6, 1.55, 0]));
  flame.rotation.z = -Math.PI / 2; // local -y points backwards
  const fm = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.7, depthWrite: false });
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.5, 12), fm);
    c.position.set(0, -1.25, s * (A.flameSpread ?? 0.95));
    c.rotation.z = Math.PI;
    flame.add(c);
  }
  g.add(flame);
  const joints = compileJoints(R.joints, Object.fromEntries(M.nodes));
  return {
    group: g,
    model: M,
    parts: Object.fromEntries(Object.entries(parts).map(([k, names]) => [k, part(names)])),
    canopy: piece(R.canopy ?? 'Canopy'),
    gear: piece(R.gear ?? 'Gear'),
    racks,
    flaps: [M.nodes.get('flapL'), M.nodes.get('flapR')].filter(Boolean),
    flame,
    anchors: A,
    pose: (state) => jointsPose(joints, state),
    dispose() {
      M.dispose();
      fm.dispose();
      flame.traverse((o) => o.geometry?.dispose());
    },
  };
}

/** The meshes of a part (a piece's group, or a part of several). */
export const partMeshes = (p) => {
  const out = [];
  for (const q of p?.isPart ? p.pieces : [p]) q?.traverse((m) => m.isMesh && out.push(m));
  return out;
};

/** A part darkened by its damage (0..1: × 1 − dark × d), its roughness raised by rough × d (its own materials).
 * Every frame: its meshes found once (its levels built so far), its materials touched only when d changes. */
export function shadeJetPart(p, d, dark = 0.6, rough = 0) {
  if (!p) return;
  const S = (p._shade ??= { d: 0, n: -1, meshes: null });
  const n = p.isPart ? p.pieces.reduce((s, q) => s + q.children.length, 0) : p.children?.length ?? 0;
  if (S.n !== n) (S.meshes = partMeshes(p)), (S.n = n), (S.d = NaN);
  if (S.d === d) return;
  S.d = d;
  for (const m of S.meshes) {
    const M = m.material;
    M.userData.base ??= M.color.clone();
    M.userData.rough0 ??= M.roughness;
    M.color.copy(M.userData.base).multiplyScalar(1 - dark * d);
    if (rough) M.roughness = M.userData.rough0 + rough * d;
  }
}
