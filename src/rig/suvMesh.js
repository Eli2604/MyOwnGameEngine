import * as THREE from 'three';
import { wearRain } from '../render/glassRain.js';
import { matUnique } from '../render/materials.js';
import { drawsFrom, objectModel, pieceDebris } from '../render/objectFiles.js';
import { rigOf } from './rigFiles.js';

/** The SUV's rig (public/examples/rigs/suv.rig.json): its object, its hinges (joints), paint, glass, mirrors and debris. */
const RIG = rigOf('suv');
const JOINTS = RIG.joints;
export const SUV_OBJECT = RIG.object;
drawsFrom(SUV_OBJECT);

/*
 * The luxury SUV (library/models/suv.json), after the third-generation Cayenne's proportions and design cues (4.92 × 1.98 × 1.70 m,
 * 2.90 m wheelbase), without badges or brand marks: its lofted body's profile (BODY: the bonnet, the beltline, the sill,
 * the half-width, the glasshouse; the seats and the ragdoll's car fit by it) and its mesh from its file (buildSuvMesh).
 */
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/** A profile given as [x, value] knots (x from the nose +2.46 back to −2.46), smooth between. */
function knots(pts) {
  return (x) => {
    if (x >= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++)
      if (x >= pts[i][0]) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        return lerp(y0, y1, smooth((x0 - x) / (x0 - x1)));
      }
    return pts[pts.length - 1][1];
  };
}

// the lower body: its top (the bonnet, then the beltline), its sill, its half-width, the bonnet's dip between the wings
export const BODY = {
  L: 4.92, W: 1.98, H: 1.7, wheelbase: 2.9, wheelR: 0.365, track: 1.67,
  top: knots([[2.47, 0.8], [2.42, 0.9], [2.25, 0.96], [1.9, 1.01], [1.1, 1.05], [0.2, 1.06], [-1.6, 1.09], [-2.25, 1.08], [-2.42, 1.0], [-2.47, 0.88]]),
  bottom: knots([[2.46, 0.5], [2.2, 0.42], [1.8, 0.36], [-1.8, 0.36], [-2.2, 0.42], [-2.46, 0.52]]),
  half: knots([[2.46, 0.78], [2.36, 0.92], [2.1, 0.97], [1.45, 0.985], [0.6, 0.97], [-0.6, 0.97], [-1.45, 0.99], [-2.15, 0.96], [-2.38, 0.9], [-2.46, 0.8]]),
  dip: knots([[2.46, 0.02], [2.2, 0.05], [1.3, 0.04], [1.08, 0.0], [-2.46, 0.0]]),
  // the glasshouse (from the windscreen's foot to the spoiler): its roof line, its half-width at the belt and the roof
  g0: 1.08, g1: -2.27,
  roof: knots([[1.08, 1.05], [0.75, 1.32], [0.25, 1.59], [-0.1, 1.67], [-1.2, 1.67], [-1.75, 1.6], [-2.1, 1.4], [-2.27, 1.18]]),
  gBelt: knots([[1.08, 0.86], [0.5, 0.9], [-1.5, 0.9], [-2.27, 0.82]]),
  gRoof: knots([[1.08, 0.86], [0.25, 0.68], [-1.2, 0.68], [-1.8, 0.62], [-2.27, 0.66]]),
};

/**
 * The luxury SUV's mesh from its library object (FEAT-200: public/library/objects/vehicles/road/luxury-suv, baked once from the
 * builder that lofted it, then that builder deleted). Its rig file (suv.rig.json) names its object, its hinges (the doors,
 * the bonnet, the tailgate: the file's pivots, turned by poseSuvParts), its paint (another colour tinted from the one it
 * was made in), its glass (its own per car, the rain on it, on the glass of every piece), the mirrors render/carMirrors.js
 * replaces and what comes off it drawn from its pieces (suvDebris). Its parts (parts[id]) are the file's pieces and
 * pivots: the body, the cabin, the four doors, the bonnet, the tailgate, the two bumpers; its wheels the file's (a spin
 * in a steer, the calliper on the steer). Its pieces are as finely divided as the loft was, for the dents
 * (render/suvParts.js). Throws when the file is not read yet (main.js reads it before a scene opens: drawsFrom).
 */
export function buildSuvMesh(params = {}) {
  const color = params.bodyColor ?? RIG.paint.draw.color;
  const tint = color !== RIG.paint.draw.color ? { kind: RIG.paint.kind, from: RIG.paint.draw.color, to: color } : null;
  const model = objectModel(SUV_OBJECT, { tint });
  if (!model) throw new Error(`buildSuvMesh: ${SUV_OBJECT}'s files are not read yet (render/objectFiles.js loadObjectFiles)`);
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  body.add(model.group);
  // (the file's geometries are every copy's, its looks the library's: kept when this one is freed)
  const keep = new Set(model.materials);
  model.group.traverse((m) => m.isMesh && keep.add(m.geometry));
  const glassM = wearRain(matUnique(RIG.glass.kind, { ...RIG.glass.draw, side: THREE.DoubleSide })); // (rain beads on it: render/glassRain.js)
  const glass = [];
  let paint = null;
  for (const [name, g] of model.pieces)
    g.traverse((m) => {
      if (!m.isMesh) return;
      const kind = m.material.userData?.matSrc?.kind;
      if (kind === RIG.glass.kind) {
        m.material = glassM;
        m.castShadow = false;
        if (RIG.glass.pieces.includes(name)) glass.push(m);
      } else if (kind === RIG.paint.kind) paint ??= m.material;
      // (in the world: render/carMirrors.js's in its place)
      if (RIG.mirrors.includes(name)) m.name = 'suv:mirror';
    });
  // its parts: the hinged ones the file's pivots, the rest its pieces
  const parts = { body: model.pieces.get('Body'), cabin: model.pieces.get('Glass'), bumperF: model.pieces.get('Bumper F'), bumperR: model.pieces.get('Bumper R') };
  parts.bumperF.userData.part = 'bumperF';
  parts.bumperR.userData.part = 'bumperR';
  const doors = [];
  for (const [id, J] of Object.entries(JOINTS)) {
    const n = model.nodes.get(id);
    if (!n) continue;
    n.userData = { ...n.userData, part: id, hinge: id.startsWith('door') ? 'door' : id, ...(J.side ? { side: J.side } : {}) };
    parts[id] = n;
    if (id === 'doorFL' || id === 'doorFR') doors.push(n);
  }
  // the wheels on the ground, not on the springs
  const wheels = [];
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    const steer = model.nodes.get(`steer${k}`);
    group.add(steer);
    wheels.push({ steer, spin: model.nodes.get(`wheel${k}`), front: k[0] === 'F', side: k[1] === 'L' ? -1 : 1, r: BODY.wheelR, x: steer.position.x });
  }
  const dispose = () => {
    group.traverse((o) => o.geometry && !keep.has(o.geometry) && o.geometry.dispose());
    glassM.dispose();
  };
  return { group, body, paint, doors, wheels, glass, parts, model, dims: [BODY.L, BODY.H, BODY.W], params, dispose };
}

/** What came off it (world.carParts: a part's record, its id), drawn from its pieces in its colour; null: not one of its pieces. */
export function suvDebris(rec, color = RIG.paint.draw.color) {
  const names = RIG.debris[rec.id];
  if (!names) return null;
  const tint = color !== RIG.paint.draw.color ? { kind: RIG.paint.kind, from: RIG.paint.draw.color, to: color } : null;
  return pieceDebris(SUV_OBJECT, names, { tint });
}

/** Its hinged parts drawn as the sim has them (sim/suvParts.js c.parts: open angles; parts gone hidden). */
export function poseSuvParts(m, c) {
  for (const [id, o] of Object.entries(m.parts ?? {})) {
    const st = c.parts?.[id];
    if (!st) continue;
    o.visible = st.attached;
    // (its joint, the rig file's: a door hangs back from its pivot at its front edge, turned by side × open its
    // back edge goes out; the bonnet's front rises; the tailgate swings up and back)
    const J = JOINTS[id];
    if (J) o.rotation[J.axis] = st.open * J.scale;
  }
}
