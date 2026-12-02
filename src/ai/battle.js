/**
 * The battle's own step, once per simulation step after the helicopters (ai/helicopter.js HeliAI;
 * a test calls it itself): the cars and boats a scene gives a crew (their `crewMen` param: soldiers
 * of their `side` put in their seats, the first at the wheel; a car's `driveToX` / `driveToZ`: where
 * its driver takes it), the guns mounted on cars and boats (ai/mountedGuns.js), the ordnance in the
 * air (sim/ordnance.js: rounds, rockets, missiles, flares), the cars set burning by it (their men
 * out, their tanks bursting).
 *
 *   stepBattle(ctx, dt)   ctx: sim/ordnance.js battleCtx(world, sim?)
 *   manVehicles(ctx)      the crews in (once each)
 */
import { boardSequence, doorOf, feetOnGround } from '../sim/occupants.js';
import { stepOrdnance, stepVehicleFires, battleCtx } from '../sim/ordnance.js';
import { stepMountedGuns } from './mountedGuns.js';
import { boardCar } from '../sim/cars.js';
import { carToWorld } from '../sim/carPhysics.js';
import { boardSeat, seatWorld } from '../sim/boats.js';
import { driveTo } from './carDriver.js';
import { vehicleKind } from './vehicleSides.js';
import { dressedAs } from './archetypes.js';

export function stepBattle(ctx, dt) {
  manVehicles(ctx);
  stepMountedGuns(ctx, dt);
  stepOrdnance(ctx, dt);
  stepVehicleFires(ctx, dt);
}

const SIDE = { friendly: 'blue', enemy: 'red' };

/** The crews the scene asks for, in their seats (once): soldiers of the vehicle's side, held there. */
export function manVehicles(ctx) {
  const w = ctx.world;
  for (const v of [...(w.cars ?? []), ...(w.floats ?? [])]) {
    if (v.manned) continue;
    const n = Math.min(4, v.crewMen ?? v.params?.crewMen ?? 0);
    // (a civilian crew: a man going to work in his own car, unarmed: params.crewKind)
    const civ = v.params?.crewKind === 'civilian';
    const sideP = v.side ?? v.params?.side;
    const side0 = civ && (!sideP || sideP === 'auto' || sideP === 'neutral') ? 'blue' : sideP;
    const side = SIDE[side0] ?? side0;
    if (!n || !side || side === 'auto' || side === 'neutral') {
      v.manned = true;
      continue;
    }
    const kind = vehicleKind(v);
    if (kind === 'boat' && !v.seats) continue; // (afloat once stepped: sim/boats.js initBoat)
    v.manned = true;
    for (let i = 0; i < n; i++) {
      const m = {
        p: [0, 0, 0], home: [0, 0, 0], health: 100, state: 'patrol', yaw: 0, side, unit: `${v.label ?? kind} crew`,
        loadout: civ ? 'none' : 'rifle', skill: i === n - 1 ? 'veteran' : 'regular', armour: !civ, helmet: !civ, civilian: civ || undefined,
        guardCtl: true, // (in his seat: neither the guard AI nor a squad moves him)
        name: `${v.label ?? kind} ${i === 0 ? 'driver' : i === n - 1 && (v.mountedGun ?? v.params?.mountedGun) ? 'gunner' : `crew ${i + 1}`}`,
      };
      // (a civilian in his own clothes, no soldier's kit; a coat and a scarf on a cold day: ai/archetypes.js dressedAs)
      if (civ) Object.assign(m, dressedAs((w.ambient ?? 15) < 5 ? 'winter' : 'home', i + Math.round(Math.abs(v.x ?? 0) * 7 + Math.abs(v.z ?? 0) * 3)));
      if (v.bk && i === 0 && v.params?.crewStart === 'vault') {
        // a stunt rider: off to its side; he runs at it and vaults on (sim/bikeDynamics.js stepRiders)
        m.p = carToWorld(v, [-4, 0, -4.5]);
        m.p[1] = v.y;
        v.lapRider = m;
        m.home = m.p.slice();
        (w.enemies ??= []).push(m);
        continue;
      }
      if (kind === 'car' && (v.params?.crewBoard ?? 'seated') === 'walk in' && !v.bk) {
        // they walk up and get in (sim/occupants.js): a few metres off its doors, then to them
        const order = [0, 3, 2, 1];
        const s = v.seats[order[i]] ?? v.seats.find((q) => !q.who && !q.coming);
        if (!s) continue;
        const D = doorOf(v, s);
        m.p = carToWorld(v, [D.stand[0] - 1.5, 0, D.stand[2] + D.side * 3]);
        // (on the ground there, not 0.3 m under it as before: sim/occupants.js feetOnGround keeps him on it)
        feetOnGround(w, m, v.y);
        m.belted = v.params?.belts !== 'off';
        boardSequence(v, m, v.seats.indexOf(s));
      } else if (kind === 'car') {
        // the driver, then the back (the gunner's seat last), then the front passenger
        const order = [0, 3, 2, 1];
        if (boardCar(v, m, order[i]) < 0) continue;
        const s = v.seats.find((q) => q.who === m);
        m.p = carToWorld(v, [s.at[0], s.at[1] - 0.45, s.at[2]]);
        m.inCar = v;
        m.anim = s.drive ? 'carDrive' : 'carSit';
      } else {
        if (boardSeat(v, m) < 0) continue;
        m.p = seatWorld(v, m.boatSeat).p;
      }
      m.home = m.p.slice();
      (w.enemies ??= []).push(m);
    }
    const to = [v.params?.driveToX, v.params?.driveToZ];
    if (kind === 'car' && to.every((x) => typeof x === 'number' && x !== 0)) driveTo(v, [to[0], ctx.ground(to[0], to[1]), to[1]], { speed: 7, radius: 6 });
  }
}

export { battleCtx };
