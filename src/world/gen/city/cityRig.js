import { PhysicsWorld } from '../../../physics/world.js';
import { Box } from '../../../physics/shapes.js';
import { HingeJoint } from '../../../physics/joints.js';
import { rigOf } from '../../../rig/rigFiles.js';

/**
 * A city's buildings on their rig (public/examples/rigs/city-building.rig.json): their outside is their
 * 📦 object file's mesh (render/cityDrawing.js), their shell is the world's voxels (fire, char, collapse
 * and the voxel collider), and each door is a leaf on a hinge that the physics engine drives
 * (physics/joints.js HingeJoint in a PhysicsWorld of its own). A leaf's body collides with nothing (the
 * grid's door voxels and the world's doors stand for it): the physics engine drives how it swings, the
 * door's own state says where to (src/sim/doors.js).
 *
 *   attachCityRig(sim)   the place's city buildings' doors as hinged bodies (world.cityRig)
 *   stepCityRig(sim, dt) each step: a leaf's hinge motor drives it to its door's state (open or shut)
 *   cityDoorPose(R, pr)  a building's doors' poses for drawing: [{ door, position, quaternion }] (its frame)
 *
 * The rig is read by name, not by object: every city building of every kind is played by this one rig.
 */

const RIG = rigOf('city-building', 'cityBuilding');
const PH = RIG.physics?.door ?? {};
const J = RIG.joints?.door ?? {};
const OPEN = J.open ?? RIG.defaults?.open ?? -1.62;
const SPEED = J.speed ?? RIG.defaults?.speed ?? 2.4;
const GAIN = RIG.defaults?.gain ?? 9;
const TORQUE = J.torque ?? RIG.defaults?.torque ?? 420;
const DEAD = RIG.defaults?.deadband ?? 0.01;
const DAMPING = PH.damping ?? 0.6;

/** A point of a building's frame in the world (three's rotation about y: as render/cityDrawing.js). */
function toWorld(pr, q) {
  const c = Math.cos(pr.heading ?? 0), s = Math.sin(pr.heading ?? 0);
  return [pr.p[0] + c * q[0] + s * q[2], pr.p[1] + q[1], pr.p[2] - s * q[0] + c * q[2]];
}
/** A world point in the building's frame. */
function toLocal(pr, p) {
  const c = Math.cos(-(pr.heading ?? 0)), s = Math.sin(-(pr.heading ?? 0));
  const dx = p[0] - pr.p[0], dy = p[1] - pr.p[1], dz = p[2] - pr.p[2];
  return [c * dx - s * dz, dy, s * dx + c * dz];
}

/** Its heading as a quaternion about y. */
const qYaw = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

/** The place's city buildings' doors as hinged bodies; null when there are none. */
export function attachCityRig(sim) {
  const w = sim?.world;
  if (!w) return null;
  const props = (w.props ?? []).filter((p) => p.type === 'cityDrawing');
  if (!props.length || !(w.doors ?? []).length) return null;
  const PW = new PhysicsWorld({ collider: null, gravity: [0, 0, 0], fixedDt: 1 / 60, substeps: 2, sleep: { time: 1e9 } });
  const doors = [];
  for (const pr of props) {
    const W = pr.params?.width ?? 20, Dp = pr.params?.depth ?? 14;
    const top = (pr.params?.floors ?? 3) * (pr.params?.floorH ?? 2.8) + 1;
    (w.doors ?? []).forEach((door, k) => {
      const l = toLocal(pr, door.center);
      if (Math.abs(l[0]) > W / 2 + 1 || Math.abs(l[2]) > Dp / 2 + 1 || l[1] < -0.6 || l[1] > top) return;
      // (its voxels' box: where the leaf is, its size and the way it faces)
      let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (const i of door.voxels ?? []) {
        const [x, y, z] = w.coords(i);
        mn = [Math.min(mn[0], x), Math.min(mn[1], y), Math.min(mn[2], z)];
        mx = [Math.max(mx[0], x), Math.max(mx[1], y), Math.max(mx[2], z)];
      }
      if (!(mx[0] >= mn[0])) return;
      const h = w.h;
      const lo = mn.map((v) => v * h), hi = mx.map((v) => (v + 1) * h);
      const centre = lo.map((v, a) => (v + hi[a]) / 2);
      const half = lo.map((v, a) => Math.max(0.02, (hi[a] - v) / 2));
      // (the hinge on its edge: it swings across the way its panel is thin)
      const axisX = half[0] >= half[2];
      const hinge = centre.slice();
      if (axisX) hinge[0] -= half[0];
      else hinge[2] -= half[2];
      const body = PW.createBody({
        type: 'dynamic',
        shape: new Box(half[0], half[1], half[2]),
        position: toWorld(pr, centre),
        quaternion: qYaw(pr.heading ?? 0),
        mass: PH.mass ?? 32,
        material: PH.material ?? 'wood',
        angularDamping: DAMPING,
        linearDamping: 0.2,
        group: 0,
        mask: 0,
      });
      body.userData = { kind: 'cityDoor', building: pr.params?.file, door: door.name };
      const joint = new HingeJoint(null, body, toWorld(pr, hinge), J.axis ?? [0, 1, 0], {
        lower: J.lower ?? OPEN,
        upper: J.upper ?? 0,
        maxMotorTorque: TORQUE,
        motorSpeed: 0,
        friction: J.friction ?? 0.6,
      });
      PW.addJoint(joint);
      doors.push({ pr, state: k, body, joint, half, centre, door: door.name, open: !!door.open });
    });
  }
  if (!doors.length) return null;
  w.cityRig = { physics: PW, doors };
  return w.cityRig;
}

/** Each leaf's hinge motor drives it to its door's state: open, or shut. */
export function stepCityRig(sim, dt) {
  const R = sim?.world?.cityRig;
  if (!R || !(dt > 0)) return;
  for (const d of R.doors) {
    const state = sim.world.doors[d.state];
    const open = !!state?.open;
    const want = open ? OPEN : 0;
    const th = d.joint.angle();
    const err = want - th;
    if (Math.abs(err) > DEAD) {
      d.joint.maxMotorTorque = TORQUE;
      d.joint.motorSpeed = Math.max(-SPEED, Math.min(SPEED, err * GAIN));
      d.body.wake?.();
    } else d.joint.maxMotorTorque = 0;
    d.open = open;
  }
  R.physics.step(dt);
}

/**
 * A city building's doors as drawn: the pose of each of its leaves in its own frame (position, quaternion)
 * and its half sizes (render/cityDrawing.js).
 */
export function cityDoorPose(R, pr) {
  if (!R) return [];
  return R.doors
    .filter((d) => d.pr === pr)
    .map((d) => {
      const p = d.body.interpolated(R.physics.alpha ?? 1);
      const q = p.quaternion;
      return { door: d.door, half: d.half, angle: d.joint.angle(), position: toLocal(pr, p.position), quaternion: [q[0], q[1], q[2], q[3]] };
    });
}
