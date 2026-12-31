import { lap, PROF } from './profile.js';
// (what smoke and steam in a place's air still count as next to none, for Simulation.quiet: a city's traffic exhaust, FEAT-319)
import QUIET from '../files/rules/quiet.json' with { type: 'json' };
import { voiceOf, vocalState } from '../audio/voice.js';
import { stepFragments } from './fragments.js';
import { stepCollapse, watchBuilt } from './collapse.js';
import { rainField } from './weatherZones.js';
import { stepLaunchers } from './launchers.js';
import { stepGunRests } from './gunRest.js';
import { stepCatapults } from './catapult.js';
import { stepActs, stepActors, puffDart } from './acts.js';
import { stepDarts, stepAllTips } from './darts.js';
import { stepCenotes } from './cenote.js';
import { gravityAt } from './gravity.js';
import { stepZoneModelled } from './zoneModelled.js';
import { zonePhysics, stepZoneRates, zoneAirBegin, zoneAirEnd, voxelRates, STILL } from './timeZones.js';
import { stepZoneBodies, zoneHazard } from './zoneBodies.js';
import { stepZoneWater } from './zoneWater.js';
import { stepWaterForce, carsInWater } from './waterForce.js';
import { stepVoxelFlow, VOXEL_FLOW } from './voxelFlow.js';
import { stepAlarms } from './alarms.js';
import { stepSurveil } from './surveil.js';
import { stepLights, FIRE_SAMPLE } from './lights.js';
import { stepWindows, catchWindowGlass, breakPane } from './windows.js';
import { stepGlassHurt, shardStab } from './glassHurt.js';
import { stepImpactLab } from './impactLab.js';
import { stepCarMirrors } from './carMirrors.js';
import { stepPuddles } from './rainPuddles.js';
import { stepOpenWater } from './openWater.js';
import { stepSeaState } from './seaState.js';
import { stepFoliage } from './foliage.js';
import { stepMoss } from './mossLife.js';
import { brushThrough, stepBends, cutPlants } from './undergrowth.js';
import { tread, stepTrails, hasGrass, findTrail, followTrail } from './trails.js';
import { findSigns, followSigns } from './tracking.js';
import { wade, stepRings, safeToWade } from './wading.js';
import { stepWaveSpray } from './waveSpray.js';
import { stepHullSpray } from './hullSpray.js';
import { stepWaterFx } from './waterWake.js';
import { stepSeaBodies } from './seaDisplace.js';
import { stepBloodWater } from './bloodWater.js';
import { runWorldSteps } from './worldSteps.js';
import { stepKrakens } from './kraken.js';
import { stepSubs } from '../vehicles/sub/world.js';

import { stepMud, mudAt, mudSlow, stepIn } from './mud.js';
import { laySigns, stepGroundSigns } from './groundSigns.js';
import { stepSand } from './sand.js';
import { footfall, stampMark, stepMarks } from './groundMarks.js';
import { footSpecOf } from '../ai/agentKit.js';
import { nockWorld } from '../ai/archery.js';
import { stepDust } from './groundDust.js';
import { stepDustLayer } from './dustLayer.js';
import { stepOccupants } from './occupants.js';
import { stepDogs } from './dogs.js';
import { stepAnimalLife, stepMoods } from './animalLife.js';
import { stepBoatPatrols } from './boatPatrol.js';
import { stepVoyages } from '../world/transport/sea/voyages.js';
import { stepTransit } from '../world/transport/routes/service.js';
import { stepTravellers } from '../world/life/travellers.js';
import { stepAnimals, birdWing } from './animals.js';
import { stepGroupFlows } from './groupFlows.js';
import { stepGroundProps, groundLoadOf } from './groundProps.js';
import { stepForestLife } from './forestLife.js';
import { stepInsects } from './insects.js';
import { stepSea } from './seaLife.js';
import { stepShake } from './shake.js';
import { stepNature } from './nature.js';
import { wiredAt, wireAcross, wireCrossing, cutWire } from './wire.js';
import { stepClimbers } from './climbers.js';
import { castSpell, stepMagic } from '../ai/magic.js';
import { stepMagicAI } from '../ai/magicAI.js';
import { stepCornered, stepSupport } from '../ai/fireSupport.js';
import { grab, grabPerson, release, stepTelekinesis } from '../ai/telekinesis.js';
import { stepIntel } from '../ai/intel.js';
import { PRIMARY as PRIMARY_KIT } from '../ai/loadout.js';
import { bladeHit, targetOf, edgeSpeed, swingWhoosh } from '../audio/blades.js';
import { knows } from '../ai/skills.js';
import { EXPERIENCE } from '../ai/experience.js';
import { MATERIALS, MAT, TBL, CP, cpAt, cpCorrect, enthalpyAt, heatTo } from './materials.js';
import { F_LIQUID, F_FALLING, F_ANCHOR, F_BURNING, F_SMOLDER, F_BROKEN, F_HIDDEN, O2_AIR, TMAX_STEP } from './world.js';
import { deriveWeather } from './weather.js';
import { skyState } from './sky.js';
import { stepVessels, stepDebris, launchVoxel } from './vessels.js';
import { stepBatteries } from './batteries.js';
import { stepStirrers } from './stirrers.js';
import { stepRivers } from './river.js';
import { stepProjectiles, stepGasPipes, explode } from './explosions.js';
import { updateActivity, solidFields, solidAtRestIn } from './activity.js';
import { stepWounds } from './wounds.js';
import { stepBrass, ejectCase, dropMag, portOf } from './brass.js';
import { stepCamRounds, spawnCamRound } from './camRound.js';
import { attachEffects } from '../ai/attachments.js';
import { GUN, gunKey } from '../ai/weaponState.js';
import { stepVolcanoes } from './volcano.js';
import { stepGeothermal } from './geothermal.js';
import { stepSprinklers, stepWater, stepFlood, stepLeaks, waterDamage } from './water.js';
import { stepFloats } from './buoyancy.js';
import { stepCars } from './cars.js';
import { stepCity } from '../world/life/life.js';
import { stepRail } from '../world/transport/rail/trains.js';
import { beginVehicleFrame, endVehicleFrame } from '../physics/vehicleCore.js';
import { stepGates } from './gates.js';
import { stepCastleCourt } from './castleCourt.js';
import { stepFeasts } from './feast.js';
import { stepHomeCamps } from './homeCamp.js';
import { stepClimbGyms } from './climbGym.js';
import { stepBodies } from './bodies.js';
import { updateRegions, takeO2, resyncO2 } from './oxygen.js';
import { EnemyAI } from '../ai/enemies.js';
import { DragonAI } from '../ai/dragon.js';
import { PhoenixAI } from '../ai/phoenix.js';
import { SquadAI } from '../ai/squad.js';
import { periodMan, periodWords, periodShout } from '../ai/comms.js';
import { stepRopes } from '../ai/rope.js';
import { stepLines } from './lines.js';
import { stepAnimalTack } from './animalTack.js';
import { stepLinkLines } from './animalLink.js';
import { stepSoftBodies } from './softBodies.js';
import { stepFairground } from './fairground.js';
import { stepClothWorld, bladeStroke, clothAhead } from './clothCut.js';
import { sheetAhead, bargeBlocked, bargeSlowK } from './crush.js';
import { nearestDoor } from './doors.js';
import { DOOR_WALK } from './doorWalk.js';
import { stepSignalFlares, considerFlares } from './signalFlares.js';
import { lowerRope } from '../ai/ropeTeam.js';
import { isDark, ambientLight, beamsIn, LOUDNESS, emitSound, wildCall } from '../ai/perception.js';
import { stepOnBoard } from './boards.js';
import { dangers } from '../ai/evade.js';
import { stepWorldFlights } from '../ai/flight.js';
import { HeliAI } from '../ai/helicopter.js';
import { stepFlyerLift } from './flyerLift.js';
import { stepWingWash } from './wingWash.js';
import { stepWingVortex, useBirdWing } from './wingVortex.js';
useBirdWing(birdWing);
import { stepAirOverWater } from './airOverWater.js';
import { sideOf, squadHostiles, hostile, PLAYER_SIDE } from '../ai/sides.js';
import { applyMelee } from '../ai/melee.js';
import { stepThrowPairs } from './thrown.js';
import { stepClose, landClose, nearestLoose, takeLoose, kickLoose } from './closeCombat.js';
import { stepWallMoves, wallGrip, failWall } from './wallMoves.js';
import { stepFlung, applyHarm } from './flung.js';
import { stepFallingThroughTrees } from './trees.js';
import { passDrag } from './passThrough.js';
import { stepFormations, loose as looseMissile } from './formations.js';
import { shieldStrike, HAND_WEAPONS } from '../ai/agentKit.js';
import { stepBubbles, breathOut, stepBubblePatches } from './waterBody.js';
import { stepBodyHarm, trySever } from './bodyHarm.js';
import { stepDulled } from './senses.js';
import { shoot, wound, anatomyRecord, ricochetRisk } from './wounds.js';
import { posed, toWorld, SEGMENT } from './anatomy.js';
import { stepVacuum } from './vacuum.js';
import { stepBreach } from './breach.js';
import { stepSnow, initSnow, snowShare } from './snow.js';
import { stepSnowDrift } from './snowDrift.js';
import { stepHail } from './hail.js';
import { stepIce, initIce } from './ice.js';
import { stepRoadIce, initRoadIce } from './roadIce.js';
import { stepCups } from './tea.js';
import { stepExhaust } from './exhaust.js';
import { stepCarWinter } from './carWinter.js';
import { stepCarWipers } from './carWipers.js';
import { stepFurniture, igniteFurniture } from './furniture.js';
import { stepSmithies } from './smithy.js';
import { stepPower } from './power.js';
import { impact, bodyLanding, shockwave, groundMaterial } from './impact.js';
import { stepLightning } from './lightning.js';
import { stepCloudLife } from './clouds.js';
import { radiationGain, FLAME_TEMP } from './air.js';
import { AirSolver } from './solverBackend.js';
import { stepFlameWind } from './flameWind.js';
import { stepWebs } from './webs.js';
import { stepGroundCover } from './groundCover.js';
import { throwCanister, stepGasExposure, stepThrowBack } from './gas.js';
import { stepPhysiology } from './physiology.js';
import { farRadiation } from './farRadiation.js';
import { stepTerminal } from '../world/transport/port/terminal.js';
import { stepCityRig } from '../world/gen/city/cityRig.js';
import { simRandom } from './rng.js';
import { carryGroups } from './groupCrossing.js';
import { stepAboard } from '../world/transport/routes/ferryArrival.js';

const SIGMA = 5.670374e-8; // Stefan–Boltzmann
const LV = 2.26e6; // latent heat of vaporisation of water, J/kg
const CW = 4186; // specific heat of water, J/(kg·K)
const RAD_FRACTION = 0.3; // share of combustion heat leaving as radiation
const THERMO_HZ = 20; // the heat, air and fire step at most this often (step())
/**
 * The main loop's fixed step (Simulation.tick): dt (s of the world at a time scale of 1: a 60 Hz
 * screen's frame), at most maxSteps a frame (maxScaled at a time scale whose steps are the world's own
 * dt: a 60 Hz frame's due × 1.5), a backlog of at most maxLag s (× the time scale) kept.
 */
export const TICK = { dt: 1 / 60, maxSteps: 4, maxScaled: 8, maxLag: 0.25 };
// ... and while nothing burns, heats or smokes (Simulation.quiet): the air at ambient, the solids at
// rest; every heat step there is most of a frame's time in a big place, and there is nothing to follow closely
export const QUIET_HZ = 10;
const MAX_TEMP = 3000;
/** 0..1 how freely a flame can burn at oxygen mass fraction o (0 below ~15 % by volume). */
/** The masonry materials (structure: it cannot hang), made once. */
let MASONRY_MATS = null;
let GRANULAR = null;
/** Per material: granular (sand, gravel: it trickles), as a typed lookup for the per-voxel scans. */
function granularOf() {
  if (!GRANULAR || GRANULAR.length !== MATERIALS.length) GRANULAR = Uint8Array.from(MATERIALS, (m) => (m?.granular ? 1 : 0));
  return GRANULAR;
}

export function oxygenFactor(o) {
  const f = (o - 0.135) / (O2_AIR - 0.135);
  return f < 0 ? 0 : f > 1 ? 1 : f;
}

/**
 * How much slower a bulk fuel (a log, a plank, a hull: one that burns per exposed area) burns for
 * the water in it (× its dry rate), mo its moisture (kg water / kg dry). It burns as fast as the heat
 * reaching its surface gasifies it: each kg of dry wood takes its heat of gasification (L ≈ 1.8 MJ/kg,
 * Tewarson) and, wet, its water heated and boiled off with it (cw·80 K + Lv ≈ 2.59 MJ/kg):
 * × L / (L + 2.59 mo). Its burnRate is its rate at its own moisture (M.moisture: as the tables give
 * it, for wood conditioned to ~10-15 %), so wetter than that it is × (1 + 1.44 m0) / (1 + 1.44 mo):
 * pine (12 %) soaked to 100 %: 0.48; at 30 %: 0.82. The dry skin it lit on burns down into the wet
 * wood under it. (Fine fuels, grass and leaves, burn out in a residence time set for their usual
 * dead-fuel moisture; too wet, past their moisture of extinction, they do not burn at all.)
 */
export function moistureDamping(mo, m0 = 0) {
  return mo > m0 ? (1 + 1.44 * m0) / (1 + 1.44 * mo) : 1;
}

const SKIN_DEPTH = 0.004; // m, thickness of the surface layer of bulk materials
/** Density factor (thickness / voxel) under which a voxel is a plank or board: two broad faces. */
const PLANK_DENS = 0.5;
/**
 * The share of a voxel's heat capacity in its skin (the two-node model of solidPassB), or 0: one
 * node (thin sheets, liquids, fine fuels). A plank (dens < PLANK_DENS) counts its two broad faces
 * only and keeps a skin as long as it is under 60 % of its thickness (a 16 mm plank: 2 × 4 mm).
 */
export function skinShare(M, flags, ex, dens, h) {
  if (ex <= 0 || flags & F_LIQUID || M.burnTime !== 0) return 0;
  const plank = dens < PLANK_DENS;
  const s = ((plank && ex > 2 ? 2 : ex) * SKIN_DEPTH) / (h * dens);
  return s < (plank ? 0.6 : 0.45) ? s : 0;
}
const LIQUID_MIXING = 10; // effective conductivity boost for convecting melts
const POOL_FEEDBACK = 0.2; // share of a candle flame heating its melt pool
const CONTACT_SHARE = 0.5; // max share of the total heat release reaching surfaces by flame contact
const W_CRIT = 0.004; // kg/(m²·s): water application rate that quenches a flaming surface (fire research: ~2–6 g/m²·s)

/** Hand-held extinguishers (typical 6–9 kg/l units). rate kg/s, range m (nozzle to target). */
export const AGENTS = {
  water: { label: "Water (9 l)", capacity: 9, rate: 0.45, range: 6, radius: 0.5 },
  foam: { label: "Foam AFFF (9 l)", capacity: 9, rate: 0.45, range: 5, radius: 0.6 },
  co2: { label: "CO2 (5 kg)", capacity: 5, rate: 0.5, range: 2.5, radius: 0.6 },
  powder: { label: "Dry powder ABC (6 kg)", capacity: 6, rate: 0.5, range: 4, radius: 0.7 },
  hose: { label: "Fire hose, fog nozzle (unlimited)", capacity: 1e9, rate: 2.5, range: 10, radius: 0.8 },
  reel: { label: "Hose reel (first aid, 24 l/min)", capacity: 1e9, rate: 0.4, range: 8, radius: 0.5 },
};

/**
 * Advances a World in time. All physics lives here and in air.js; the
 * renderer only reads the World's arrays.
 *
 * Per step:
 *  1. heaters (burners, torches) inject heat into the air
 *  2. solid pass A: conduction between touching voxels, convection to the air
 *     cell in front of every exposed face, radiation emission/absorption
 *  3. solid pass B: temperature update, rain wetting, drying/boiling of
 *     moisture (steam), melting/solidifying, pyrolysis smoke, ignition,
 *     burning (heat, flames, smoke), burn-out to char/ash, glass breaking
 *  4. air: implicit heat exchange with solids, buoyancy + wind velocity field,
 *     semi-Lagrangian advection of heat/smoke/steam, mixing, weather decay
 *  5. structure: liquids flow, ash piles, unsupported parts fall
 */
/**
 * Where a blow or a blade from e meets a part of h (an anatomy segment: sim/anatomy.js), as he
 * stands, crouches or lies now: on that part, on e's side of it, a little inside its surface; and
 * the way it goes in. { p (world), dir }.
 */
function bladeAt(e, h, segId) {
  const P = posed(h).find((x) => x.seg.id === segId);
  const c = P ? toWorld(h, [(P.a[0] + P.b[0]) / 2, (P.a[1] + P.b[1]) / 2, (P.a[2] + P.b[2]) / 2]) : [h.p[0], h.p[1] + 1.2, h.p[2]];
  const dx = c[0] - e.p[0];
  const dz = c[2] - e.p[2];
  const l = Math.hypot(dx, dz) || 1;
  const dir = [dx / l, -0.1, dz / l];
  const back = (SEGMENT[segId]?.r ?? 0.12) * 0.7;
  return { p: [c[0] - dir[0] * back, c[1], c[2] - dir[2] * back], dir };
}

/** The bulk transfer coefficient of a surface's evaporation (m of air per m of wind: vapour kg/m³ to kg/m²/s). */
export const EVAP_CE = 2e-3;
/** Saturated water vapour (kg/m³) at T °C (Magnus, as render/smoke.js steamDepth). */
export const vapourSat = (T) => { const t = Math.min(100, T); return (611.2 * Math.exp((17.67 * t) / (t + 243.5))) / (461.5 * (t + 273.15)); };

export class Simulation {
  /**
   * The sun and the moon now, by the sky's clock of the weather (sim/sky.js): sunDir (unit,
   * towards the sun, y up; also `sun`), its elevation and azimuth (°), moonDir, the moon's
   * illumination (its light left: dimmed in the Earth's shadow), night 0..1 (by the sky's darkness:
   * a total eclipse of the sun is a deep twilight), sunLight (the share of the sun's light an
   * eclipse leaves), aurora 0..1. (What solar panels and the like follow; the agents' night sight.)
   * Cached per moment.
   */
  get sky() {
    const W = this.weather;
    if (!W || !Number.isFinite(W.time)) return null;
    const key = `${W.day}|${W.season}|${W.year}|${W.time}|${W.latitude}|${W.longitude}|${W.utcOffset}|${W.kp}`;
    if (this._skyKey !== key) {
      const S = skyState(W);
      this._skyKey = key;
      this._sky = { sunDir: S.sun.dir, sun: S.sun.dir, elevation: S.sun.elevation, azimuth: S.sun.azimuth, moonDir: S.moon.dir, moonIllumination: S.moon.light ?? S.moon.illumination, night: S.night, sunLight: S.sunLight ?? 1, aurora: S.aurora?.strength ?? 0, outdoors: W.sky !== false };
    }
    return this._sky;
  }

  constructor(world, weather) {
    this.world = world;
    this.weather = weather;
    this.radScale = 1;
    this.contactScale = 1;
    this.lastStructureCheck = -1e9;
    this.seed = 12345;
    this.dt = this.computeDt();
    this.radGain = radiationGain(world);
    // where the air model runs: the CPU (sim/air.js) unless the app opts in to the GPU (sim/solverBackend.js)
    this.airSolver = new AirSolver();
    this.stats = { hrr: 0, burning: 0, maxT: world.ambient, smoke: 0, steam: 0, liquid: 0, falling: 0, steps: 0 };
    this.burnouts = [];
    this.movers = [];
    if (world.listDirty) world.rebuildLists();
    world.lazyDerived = true; // (thermoStep updates the air's view of the solids)
    this.ai = new EnemyAI(this);
    this.dragonAI = new DragonAI(this); // after the guards: it wraps their hit test
    this.phoenixAI = new PhoenixAI(this);
    this.heliAI = new HeliAI(this); // helicopters (w.helis): their parts in the way of bullets, arrows, rockets, blasts
  }

  rand() {
    // xorshift32, deterministic for tests
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  /** Stable explicit time step for the materials and resolution in use. */
  computeDt() {
    // The solid update is linearised-implicit (unconditionally stable), so the
    // step is limited by the air: keep the semi-Lagrangian backtrace within
    // ~3 cells for a 3 m/s plume, and never above 0.2 s.
    return Math.min(0.2, this.world.ah);
  }

  /**
   * The simulation let go (a scene left or restarted, main.js load): its air's GPU buffers, the one
   * thing it holds outside the page's memory (the workers are the modules' pools: sim/prebuild.js,
   * ai/climbPlan.js). Safe to call twice.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.airSolver?.release();
  }

  /**
   * `simSeconds` on, in steps of the world's `dt` (the last one what is left), at most `maxSteps` of
   * them (a work count: the same on every machine; was a wall-clock budget in ms, hazard 11). For a
   * test, a link's ?advance=, the editor's "Advance 1 s": the main loop steps by `tick`. Returns the
   * seconds done.
   */
  advance(simSeconds, maxSteps = Infinity) {
    let done = 0, n = 0;
    while (done + 1e-9 < simSeconds && n < maxSteps) {
      const dt = Math.min(this.dt, simSeconds - done);
      const stalled = this.step(dt) === false;
      done += dt;
      n++;
      if (stalled) break; // (waiting for the GPU's air step: the rest next frame)
    }
    return done;
  }

  /**
   * Whole steps of the world's `dt` only, up to `seconds`, at most `maxSteps`: what is short of a step
   * stays for the caller's next call (a detail patch following its coarse world: sim/patches.js).
   */
  stepWhole(seconds, maxSteps = Infinity) {
    const dt = this.dt;
    let done = 0, n = 0;
    while (done + dt <= seconds + 1e-9 && n < maxSteps) {
      const stalled = this.step(dt) === false;
      done += dt;
      n++;
      if (stalled) break;
    }
    return done;
  }

  /**
   * The main loop's step (PLAN3 EH, hazard 11): a frame's seconds × `rate` (the time scale) on in
   * fixed steps of TICK.dt × rate (never more than the world's dt), what is short of a step carried
   * to the next frame. So the world is stepped the same on every machine and at every frame rate; only
   * how much of it a frame shows differs. At most `maxSteps` a frame (a work count, not ms: the page
   * never stalls on a slow machine); more due than that: the frame does what it may (`lastTick.capped`:
   * the caller defers its own work: the detail patches, the prebuild), the backlog kept up to
   * `maxLag` s of the world's and the rest let go (the world slower than real time there, as before,
   * each step the same). Returns the seconds done.
   */
  tick(frameSeconds, { rate = 1, maxSteps = null, maxLag = TICK.maxLag } = {}) {
    const T = (this.lastTick ??= { steps: 0, capped: false, dropped: 0, h: TICK.dt });
    T.steps = 0;
    T.capped = false;
    if (!(rate > 0) || !(frameSeconds > 0)) return 0;
    const h = Math.min(this.dt, TICK.dt * rate);
    T.h = h;
    // (a frame may do what a 60 Hz frame needs at this time scale, with room for a slow frame: at
    // least TICK.maxSteps, at most TICK.maxScaled: fast forward through a fire's hours)
    maxSteps ??= Math.min(TICK.maxScaled, Math.max(TICK.maxSteps, Math.ceil((1.5 * TICK.dt * rate) / h - 1e-9)));
    this.tickAcc = (this.tickAcc ?? 0) + frameSeconds * rate;
    let done = 0;
    while (this.tickAcc + 1e-9 >= h && T.steps < maxSteps) {
      const stalled = this.step(h) === false;
      this.tickAcc -= h;
      done += h;
      T.steps++;
      if (stalled) break; // (waiting for the GPU's air step: the rest next frame)
    }
    if (this.tickAcc + 1e-9 >= h && T.steps >= maxSteps) {
      T.capped = true;
      const keep = Math.max(h, maxLag * rate);
      if (this.tickAcc > keep) {
        T.dropped += this.tickAcc - keep;
        this.tickAcc = keep;
      }
    }
    return done;
  }

  step(dt) {
    const w = this.world;
    if (w.listDirty) w.rebuildLists();
    // (from its first step what is built is built: a structure's first voxel lost surveys it as built, sim/collapse.js)
    if (!w.beforeClear) watchBuilt(w);
    const W = this.weather;
    const D = deriveWeather(W);
    w.ambient = W.ambient;
    // The heat, the air, the fire and the weather (the costly part) step at most THERMO_HZ
    // times a second: at 60 frames a second they take every third frame's time, with all
    // that time at once (they are stable at far longer steps: up to 0.2 s). The soldiers,
    // projectiles, debris and water move every step. Steps of 1/THERMO_HZ s or longer
    // (every test, a scene running fast) are as before.
    this.frameDt = dt;
    this.thermoAcc = (this.thermoAcc ?? 0) + dt;
    // (half as often while the place is quiet, and nothing that heats is about now: Simulation.quiet)
    const hz = this.quiet && this.quietThermo !== false && !this.heatAbout() ? QUIET_HZ : THERMO_HZ;
    // what moving things (a burning arrow, a rocket's exhaust, burning debris) add to the air's
    // heat and flames is a rate: it counts for its share of the time till the air next steps
    this.airShare = Math.min(1, dt * hz);
    // (with the air on the GPU: while its last step is still on the way back, the thermal step
    // waits for it, up to MAX_GPU_WAIT s: sim/solverBackend.js)
    let stalled = false;
    // (thermoHold: a director holds the place's heat, air and weather on its voxels while what it films is
    // far off its grid, out at sea: public/examples/scenes/intro/; what moves still moves. The time held is not made up.)
    if (this.thermoHold) {
      this.thermoAcc = 0;
      // (the cars' exhaust as it looks, its puffs off the pipe: nothing put into the held air, sim/exhaust.js)
      stepExhaust(this, dt, D, { air: false });
    } else if ((this.thermoAcc + 1e-9 >= 1 / hz || this.noSleep) && !(stalled = this.airSolver.wait(this.thermoAcc))) {
      const tdt = this.thermoAcc;
      this.thermoAcc = 0;
      this.thermoStep(tdt, W, D);
    }
    this.motionStep(dt, D);
    w.time += dt;
    this.stats.steps++;
    if (PROF.on) PROF.steps++;
    return !stalled;
  }

  /** The heat, the air, fire and smoke, the weather: dt is the time since they last stepped. */
  thermoStep(dt, W, D) {
    const w = this.world;
    this.thermoSteps = (this.thermoSteps ?? 0) + 1;
    this.thermoDt = dt; // (sim/activity.js: how often it looks at what sleeps)
    lap('derived fields, air spaces'); // (the profiler: sim/profile.js)
    this.inThermo = true;
    // (the sources the air takes in are cleared once it has: what moving things added since
    // the last air step is in them)
    this.stats.ventHrr = 0;
    // the solids changed: the air's faces, occupancy and roofs (in real time at most 5 times a
    // second; with steps of 1/THERMO_HZ s or longer every step)
    if ((w.derivedDirty || w.derivedPatch?.size) && (this.frameDt >= 1 / THERMO_HZ || w.time - (this.lastDerived ?? -Infinity) >= 0.2)) {
      // (only the cells a moving body changed, if nothing else did: sim/movingBody.js)
      if (w.derivedDirty) w.updateDerived();
      else w.applyDerivedPatch();
      this.lastDerived = w.time;
    }
    // the air's connected spaces (sim/oxygen.js): again when walls / doors / windows changed, at most
    // twice a second (falling debris, a moving car, torn ground change the faces all the time: each
    // a flood fill of the whole air grid), at once when a door is opened or shut, and every step
    // while something burns (what burns away opens the spaces its fire draws its oxygen from), the
    // furniture too (sim/furniture.js: a sofa on fire with nothing else alight)
    if (w.regionUrgent || (this.stats?.hrr ?? 0) > 0 || (w.furnitureStats?.burning ?? 0) > 0 || w.time - (w.regionT ?? -9) >= 0.5) {
      updateRegions(w);
      w.regionT = w.time;
      w.regionUrgent = false;
    }

    lap('heaters, water');
    this.applyHeaters(dt);
    if (w.geothermal) stepGeothermal(this, dt); // volcanic ground, steam vents, hot springs (sim/geothermal.js)
    this.applyWater(dt, D);
    lap('snow, ice, cups, power');
    // snow: falls when it is freezing, lies, settles, melts in a fire's heat, packs under feet
    // (snow falls in the world's cold, or in a zone's: sim/weatherZones.js)
    const zoneSnow = w.zoneDT && w.rainField && (this.weather.rain ?? 0) + (w.rainMax ?? 0) > 0 && w.zoneDT.some((d) => snowShare(this.weather.ambient + d) > 0);
    // (hail lies as the snow does: a layer of ice pellets in its field, melting by its heat balance: sim/hail.js)
    const zoneHail = (w.weatherZones ?? []).some((Z) => Z.params.hail > 0);
    if (!w.snow && !w.noSnow && (D.snowRate > 0 || zoneSnow || D.hailRate > 0 || zoneHail) && !initSnow(w)) w.noSnow = true;
    // hail: the stones of this step thrown statistically, what they break, dent, shred, hurt (sim/hail.js)
    if (D.hailRate > 0 || zoneHail || w.hailNow) stepHail(this, dt, D);
    if (w.snow) stepSnow(this, dt, D);
    if (w.snow && !w.noSnowDrift) stepSnowDrift(this, dt, D); // the snow blown by the wind: scoured, drifting in the lee (sim/snowDrift.js)
    // ice on the ponds, the canal and the rivers: forms in a frost, thickens, bears, melts
    if (!w.ice && !w.noIce && (this.weather.ambient <= 0 || (this.weather.iceCover ?? 0) > 0) && !initIce(w, this.weather.iceCover ?? 0)) w.noIce = true;
    if (w.ice) stepIce(this, dt, D);
    // frost, black ice and freezing rain's glaze on the roads and everything open to the sky (sim/roadIce.js)
    if (!w.roadIce && !w.noRoadIce && (this.weather.ambient <= 6 || this.weather.freezingRain || (this.weather.roadWet ?? 0) > 0) && !initRoadIce(w, this, D)) w.noRoadIce = true;
    if (w.roadIce) stepRoadIce(this, dt, D);
    stepCups(this, dt, D); // cups of tea: they cool, steam, freeze
    stepExhaust(this, dt, D); // the cars' exhaust into the air: heat, steam, soot (sim/exhaust.js)
    stepCarWinter(this, dt, D); // the cars' snow, frost and misted glass, the heater (sim/carWinter.js)
    stepPower(this, dt, D); // wind turbines, solar parks and the camps they power (sim/power.js)
    // the clouds forming, growing and merging, raining themselves out (sim/clouds.js, PLAN3 DE)
    this.cloudLife = stepCloudLife(this.cloudLife, this.weather, dt);
    stepLightning(this, dt);
    stepVessels(this, dt);
    stepBatteries(this, dt); // lithium-ion packs: thermal runaway, cell to cell, venting (sim/batteries.js)
    lap('activity (sleeping parts)');
    updateActivity(this, D); // which parts are doing anything at all (the rest sleeps)
    lap('solids: heat, fire (pass A)');
    this.solidPassA(dt, D);
    this.fireAudio?.step(w, dt); // (only while something listens: sim/fireAudio.js)
    lap('solids: pass B, vacuum');
    this.solidPassB(dt, D);
    stepVacuum(this, dt);
    lap('air solver');
    if (w.timeZones) zoneAirBegin(this); // (a time zone's air cells: their change this step at their rate, sim/timeZones.js)
    this.airSolver.step(w, W, D, dt, this); // sim/air.js stepAir + blurRadiation, on the CPU or the GPU
    if (w.timeZones) zoneAirEnd(this);
    lap('flames in the wind, webs, far radiation');
    stepFlameWind(this, dt); // candles and torches in the moving air: lean, flicker, blown out (sim/flameWind.js)
    stepWebs(this, dt, D); // spider webs: the air at them, dew, heat (sim/webs.js)
    stepGroundCover(this, dt); // mushrooms, grass tufts, flowers: wilt and burn in the heat (sim/groundCover.js)
    farRadiation(w); // further out: what a burning car radiates onto the house next to it
    w.airG.fill(0);
    w.airGT.fill(0);
    w.airQ.fill(0);
    w.radSrc.fill(0);
    w.flameAcc.fill(0);
    this.inThermo = false;
    lap(null);
    // jet flames from vents and fireballs count as heat release too, and the burning furniture
    // (sim/furniture.js: bodies, not voxels; what it put into the air since the last air step)
    let extra = this.stats.ventHrr + (w.furnitureStats?.hrr ?? 0);
    for (const ht of w.heaters) if ((ht.fireball || ht.jet) && ht.on && !(ht.start !== undefined && w.time < ht.start)) extra += ht.power;
    this.stats.hrr += extra;
    // quiet: nothing burning, no heat released, next to no smoke or steam in the air, most of it
    // asleep (sim/activity.js), nothing sprayed: the next heat steps at QUIET_HZ (step)
    this.quiet = !this.noSleep && !(this.stats.hrr > 0) && !((this.stats.smoke ?? 0) > QUIET.smoke) && !((this.stats.steam ?? 0) > QUIET.steam) && (w.asleep ?? 0) > 0.5 && !this.spray && !(w.furnitureStats?.burning > 0) && !w.sprinklers.some((s) => s.active);
  }

  /** What moves: falling voxels, debris, projectiles, water, the soldiers, the dragon. */
  motionStep(dt, D) {
    const w = this.world;
    // one physics world for the debris and the vehicles (physics/vehicleCore.js): each does its part
    // before its step as it comes (the boats' models, the drivers, the pilots), the world steps once
    // for all of them at the end (endVehicleFrame), then each takes what it did
    beginVehicleFrame(w, dt);
    // gravity and time zones (sim/gravity.js, sim/timeZones.js; the spells' zones: ai/zoneMagic.js, stepped with
    // the magic): the rates of the men, dogs and animals, who floats, who is pinned; nothing without a zone
    stepZoneRates(this);
    if (w.gravityZones || w.zoneFloaters) stepZoneBodies(this, dt);
    if (w.waterDrops?.length || w.globes?.length || w.waterJets?.length || w.gravityZones) stepZoneWater(this, dt);
    lap('structure (collapse)');
    this.structure(dt);
    // the voxel water's own flow on its columns: a breach floods with a front, the current pushes what is in it (sim/voxelFlow.js, FEAT-26)
    if (this.movers.length || w.voxelFlow?.awake) stepVoxelFlow(this, dt, this.movers);
    // (the cars standing in it: their hulls' lift, a parked one woken to float off: sim/waterForce.js carsInWater)
    if (w.cars?.length && w.voxelFlow?.stats.wet > 0 && (w._carsWetAcc = (w._carsWetAcc ?? 0) + dt) >= VOXEL_FLOW.car.check) {
      w._carsWetAcc = 0;
      carsInWater(this);
    }
    lap('debris, rigid bodies, furniture');
    // (what moves in a gravity zone moves as a modelled thing, before the voxels' debris fly: loose things as bodies, debris as
    // fragments, a basin's water across the pull: sim/zoneModelled.js, FEAT-261)
    if (w.gravityZones) stepZoneModelled(this, dt);
    stepDebris(this, dt);
    if (w.blastFrags?.length) stepFragments(this, dt); // a blast's tracked fragments (sim/fragments.js)
    if (w.collapse || w.buried?.length) stepCollapse(this, dt); // walls failing under their load, men buried (sim/collapse.js)
    // water with weight and force: containers filling and tipping, spouts, a hose's push, sluice gates, the flood waking what it reaches (sim/waterForce.js)
    if (w.spouts?.length || w.sluices?.length || w.reservoirsPending || w.furniture?.length || w.waterJets?.length || w.puddles?.total > 0) stepWaterForce(this, dt);
    this.rigid?.step(dt); // rigid bodies: debris chunks, knocked loose things, fragments (physics/simPhysics.js)
    if (w.furniture?.length) stepFurniture(this, dt); // the furniture as bodies: shoved, broken, burning, its seats (sim/furniture.js)
    stepStirrers(this, dt); // whirlpools and wind hoses: what floats and what is light goes with them
    if (w.rivers?.length || w.mills?.length) stepRivers(this, dt); // rivers, the waterfall, water mills (sim/river.js)
    lap('projectiles, wounds, magic, climbers');
    stepProjectiles(this, dt);
    // a blowpipe's darts and what their tips do to the men they prick (sim/darts.js, FEAT-239)
    if (w.darts?.length) stepDarts(this, dt);
    stepAllTips(this, dt);
    // spent cases and dropped magazines falling, bouncing, settling (sim/brass.js: nothing while all lie still);
    // a visible round for the bullet cam (sim/camRound.js: its hitscan fired when it arrives)
    if (w.brass?.awake) stepBrass(w, dt);
    if (w.camRounds?.length) stepCamRounds(this, dt);
    stepWounds(this, dt); // bleeding, drops of blood
    stepPhysiology(this, dt); // what the wounds do: blood, shock, pain, his limbs, self-aid (sim/physiology.js)
    stepGasExposure(this, dt); // tear gas breathed in: coughing, streaming eyes, out of the fight (sim/gas.js)
    stepDulled(this, dt); // blinded, deafened, dizzy, dust in the eyes and coughing (sim/senses.js)
    stepThrowBack(this, dt); // an elite man throwing a canister back (sim/gas.js)
    stepMagic(this.magicHost(), dt); // spells: focus back, gusts spent, fire bolts flying (ai/magic.js)
    stepMagicAI(this, dt);
    stepSupport(this, dt); // fire missions: ETA, danger close, the strike (ai/fireSupport.js) // the magicians cast in a fight: bolts, gusts, fog, rain on fire, wind, night (ai/magicAI.js)
    if (this.world.climbRocks?.length) stepClimbers(this, dt); // the climbers of a scene (library/models/climber.json)
    // (gravity and time zones: the rigid bodies, the vehicles' and debris' shared world feel them too: sim/timeZones.js)
    if (w.gravityZones || w.timeZones) {
      zonePhysics(this.rigid?.physics, w);
      zonePhysics(w._physicsWorld, w);
    }
    lap('launchers, actors, alarms, windows, foliage');
    stepLaunchers(this, dt); // the rocket trucks' pods, naval launchers, tanks firing (sim/launchers.js)
    if (this.world.gunRests) stepGunRests(this, dt); // a range's firing points (sim/gunRest.js, PLAN3 BN)
    stepCatapults(this, dt); // catapults and their crews, the arm's swing, the bolts loosed (sim/catapult.js)
    if (w.cenotes) stepCenotes(this, dt); // a cenote's weather: the pours and drips off its rim, its mist, the sun in its shaft (sim/cenote.js)
    stepActors(this, dt); // the scene's actors start their acts (library/models/actor.json)
    stepActs(this, dt); // men's acts: a C4 breach, sitting, bound hands, a spear, a bow, the cutter (sim/acts.js)
    stepAlarms(this, dt); // flood lights on and off, alarms' sensors and sirens, the guards sent (sim/alarms.js)
    stepWindows(this, dt); // the windows' panes breaking by their glass, the shards falling and lying (sim/windows.js)
    if (w.loose?.length) stepImpactLab(this, dt); // the impact lab's things let go and thrown in their turn (sim/impactLab.js; the one collision rule: sim/contact.js)
    stepGlassHurt(this, dt); // the shards cutting whoever they fall on, crunching and cutting underfoot, picked up as mirrors (sim/glassHurt.js)
    stepLights(this, dt); // the light the eyes see by: the sky (sun, moon, clouds), fires, lamps, torches, flashes, headlights (sim/lights.js)
    stepSurveil(this, dt); // security cameras, their power and server, mirrors the agents see by and break (sim/surveil.js)
    stepFoliage(this, dt); // leaves and blossom through the year, shed by the season and the weather, litter whirled (sim/foliage.js)
    stepMoss(this, dt); // the mosses on the trees growing over wet days and drying in dry ones (sim/mossLife.js; AAA-12)
    stepBends(w, dt); // the branches people pushed aside springing back (sim/undergrowth.js)
    stepTrails(w, dt); // trodden grass rising again (sim/trails.js)
    stepGroundSigns(this, dt); // the rain and wind on bent grass, kicked leaves, mud splashes (sim/groundSigns.js)
    stepRings(w); // the ripples from people wading (sim/wading.js)
    if (w.sea) stepSeaState(this, dt); // the tide on the sea, its floor's field for the waves near the shore (sim/seaState.js)
    if (w.sea) stepWaveSpray(this, dt); // the waves breaking on what stands in the sea: impacts, run-up, surges (sim/waveSpray.js)
    for (const m of this.world.enemies) if (m.tk) stepTelekinesis(m, dt);
    if (this.playerMage?.tk) stepTelekinesis(this.playerMage, dt);
    lap('volcanoes, water, flood');
    if (w.volcanoes.length) stepVolcanoes(this, dt);
    stepWater(this, dt);
    stepFlood(this, dt);
    lap('boats, ships, kraken');
    if (w.floats?.some((f) => f.patrol)) stepBoatPatrols(this, dt); // a boat on patrol: its helmsman takes it round its route (sim/boatPatrol.js)
    if (w.voyages || w.voyageSpecs || w.voyageSpots) stepVoyages(this, dt); // boats on voyages from harbour to harbour, their crews ashore (src/world/transport/sea/voyages.js)
    if (w.transit) stepTransit(this, dt); // the scene's lines: buses, trams, trains, ferries between their stations by their timetables (src/world/transport/routes/service.js)
    if (w.transit && (w.aboard || this.spawn?.aboard)) stepAboard(this, w.transit); // the ferry start: you walk in on a ferry's deck as it arrives (src/world/transport/routes/ferryArrival.js, WP-FALKLANDS2)
    if (w.travellers) stepTravellers(this, dt); // an airport's travellers on them: through the terminal to the gates, off the flights, cars in the tower (src/world/life/travellers.js)
    stepFloats(this, dt); // rowing boats afloat (Archimedes: sim/buoyancy.js), on the waves, taking water
    if (w.floats?.length) stepHullSpray(this, dt); // the waves on their sides, their bow's spray, slams, wake, oars (sim/hullSpray.js)
    if (w.frigates?.length || w.floats?.length || w.seaBodies?.size || w.seaSwirls?.length) stepSeaBodies(this, dt); // big bodies going down: their air, their swirl; the field's scale (sim/seaDisplace.js, FEAT-265)
    if (w.wake || w.cars?.length || w.floats?.length) stepWaterFx(this, dt); // the waves and splashes of bodies moving through the water (sim/waterWake.js)
    if (w.bloodWater) stepBloodWater(this, dt); // blood in the water: spreading, carried, thinning (sim/bloodWater.js)
    if (w.bubbles?.n) stepBubbles(w, dt); // the air let go under water rising, bursting at the surface (sim/waterBody.js)
    if (w.bubblePlumes?.length || w.bubblePatches?.length) stepBubblePatches(w, dt, this.weather); // a breath's plume boiling up as a patch of foam rings (sim/waterBody.js, PLAN3 EO)
    runWorldSteps('ships', this, dt); // the frigate: her hull on the waves, her sails, anchors and guns (src/vehicles/ship/frigateWorld.js, registered: sim/worldSteps.js)
    if (w.krakens?.length || !w._krakenScan) stepKrakens(this, dt); // the kraken: its body, its arms on a ship, the ships it sinks (sim/kraken.js)
    if (w.subs?.length || w.torpedoes?.length || !w._subScan) stepSubs(this, dt); // submarines: dived and surfaced, their torpedoes (src/vehicles/sub/world.js)
    runWorldSteps('yards', this, dt); // the shipyard at the docks: its shipwrights, a damaged ship taken in hand (src/world/transport/sea/shipyard.js, registered: sim/worldSteps.js)
    lap('gates, rail, city');
    // the scenes' groups running their behaviour graphs: their stages driving their squads', patrols' and herds' own AIs;
    // the scene's copies driving the city (sim/groupFlows.js, WP-GROUPFLOW5): nothing in a world with none
    if (!w._groupFlowScan || w.groupFlows?.length) stepGroupFlows(this, dt);
    stepGates(this, dt); // gates that are run (sim/gates.js): the arm swinging, the radio calls answered, a sentry at the control
    if (w.fountains || w.drawbridges) stepCastleCourt(this, dt); // the castle's fountain and drawbridge (sim/castleCourt.js)
    if (w.homeCamps?.length) stepHomeCamps(this, dt); // a group at home in its camp: asleep in the tents, eating round the fire, sentries at the posts (sim/homeCamp.js, FEAT-251)
    if (w.feasts) stepFeasts(this, dt); // the king's feast in the great hall, the jester's fire show (sim/feast.js)
    if (w.climbGyms) stepClimbGyms(this, dt); // a climbing gym's people, their routines and its bar (sim/climbGym.js)
    if (w.rail) stepRail(this, dt); // the railway's trains: the timetable, the dynamics in this place, signals, doors (src/world/transport/rail/trains.js)
    if (w.terminal) stepTerminal(this, dt); // a container terminal at work: its cranes and straddle carriers (src/world/transport/port/terminal.js)
    if (w.cityRig) stepCityRig(this, dt); // a city's doors swung by their hinges (src/world/gen/city/cityRig.js)
    if (w.city) stepCity(this, dt); // a city's life: its residents' days, its traffic (src/world/life/life.js)
    if (w.roadTraffic) runWorldSteps('roads', this, dt); // the traffic on the routes drawn in the Terrain editor (src/world/transport/routes/flow.js, registered: sim/worldSteps.js)
    lap('cars, occupants');
    stepCars(this, dt); // cars driven (you, an AI): their dynamics, their voxels moved with them (sim/cars.js)
    if (this.world.cars?.length) stepCarMirrors(this, dt); // their mirrors folding, swinging, struck by rounds, blows, bodies, other cars (sim/carMirrors.js, PLAN3 EQ)
    if (w.cars?.length) stepCarWipers(this, dt, D); // their wipers by the rain on the glass or as set, clearing it (sim/carWipers.js, FEAT-356)
    if (w.cars?.length) stepOccupants(this, dt); // getting in; a crash on the people in it (sim/occupants.js)
    if (w.enemies.some((e) => e.throwPair)) stepThrowPairs(this, dt); // sparring pairs (library/models/throwPair.json)
    lap('close combat');
    stepClose(this, dt); // close combat (sim/closeCombat.js, PLAN3 ES): weapons on the floor, pins, the fight pairs
    stepWallMoves(this, dt); // a parkour course's runners (sim/wallMoves.js, PLAN3 FB): nothing with none
    lap('formations');
    if (w.formationsLinked ? w.formations?.length : w.enemies.length) stepFormations(this, dt); // the historic formations: their drill, shields, pikes, horse archers, morale (sim/formations.js)
    stepFlung(this, dt); // men flung (thrown, blasted, crashed, knocked off): through the air, off walls, down, into the water, up again (sim/flung.js)
    stepFallingThroughTrees(this, null, dt); // a man in the air falling through a tree: leaves part and shed, limbs snap (sim/trees.js)
    for (const e of w.enemies) if (e.breathOut && !e.dead) breathOut(w, e, e.p, dt, e.breathOut); // what a man under water lets go as he breathes (ai/swim.js m.breathOut: his set, his held breath; PLAN3 EO)
    if (w.enemies.length || w.bodyParts?.length) stepBodyHarm(this, dt); // men on fire, rolling; severed parts flying (sim/bodyHarm.js)
    lap('leaks, breach, smithies, inert gas');
    stepLeaks(this, dt);
    stepBreach(this, dt); // a hull breach: the sea pushes loose things in, the escaping air pulls them out
    stepSmithies(this, dt); // a smith at his forge (sim/smithy.js): the fire, the blade, the quench, the shop
    // automatic inert-gas systems (server rooms): a heat detector under the ceiling
    // releases the gas once; it only works if the room is closed
    for (const s of w.inertSystems) {
      if (s.fired) continue;
      // heat detectors spread over the ceiling: the hottest gas within 3 m (same room) counts
      const a = this.airCellAt(...s.p);
      if (a < 0) continue;
      const ah = w.ah;
      const R0 = s.radius ?? 3;
      const reg = w.region?.[a] ?? -1;
      let hot = -Infinity;
      for (let dz = -R0; dz <= R0 && hot < s.trigger; dz += ah)
        for (let dy = -ah; dy <= ah && hot < s.trigger; dy += ah)
          for (let dx = -R0; dx <= R0; dx += ah) {
            const c = this.airCellAt(s.p[0] + dx, s.p[1] + dy, s.p[2] + dz);
            if (c < 0 || (reg >= 0 && w.region[c] !== reg)) continue;
            if (w.airT[c] > hot) hot = w.airT[c];
          }
      if (hot < s.trigger) continue;
      s.fired = true;
      s.result = this.inertRoom(s.p);
      w.events.push({ type: 'inertSystem', pos: s.p.slice(), time: w.time, name: `${s.label ?? 'inert-gas system'} released${s.result.open ? ' (room open: the gas escapes)' : ''}` });
      w.noises.push({ p: s.p.slice(), loud: 40, time: w.time, kind: 'gas' });
    }
    if (w.enemies.length) {
      // (where each was: what he went through this step, after: sim/undergrowth.js)
      // (always: the water they wade through, sim/wading.js, needs it too)
      const plants = w.enemies.map((e) => e.p?.slice());
    lap('guards AI (enemies)');
      this.ai.step(dt);
      if (w.enemies.some((e) => e.squad)) {
        // one squad AI per unit: the soldiers' fire teams and every guard team (ai/enemies.js enlist)
        this.squadMap ??= new Map();
        for (const e of w.enemies) {
          const u = e.unit ?? 'Alpha';
          if (e.squad && !this.squadMap.has(u)) this.squadMap.set(u, this.makeSquadAI(u));
        }
        this.squads = [...this.squadMap.values()];
        lap('squads AI');
        for (const s of this.squads) s.step(dt);
        // the headcams to the command's board, its contacts back to the linked teams (ai/intel.js)
        stepIntel(w, this.squads);
        // a team closing in on a cornered enemy: the report, the cordon, the call for fire (ai/fireSupport.js)
        stepCornered(this, this.squads);
        considerFlares(this, this.squads); // a flare for help, light over the enemy at night (sim/signalFlares.js)
      }
      // every body solid: the overlaps undone, the shoves felt (sim/bodies.js: one step for the men, the player, the dogs and the animals)
      stepBodies(this, dt, plants);
      if (plants) this.menInPlants(plants, dt);
      this.ai.debrisHits();
    } else if (w.dogs?.length || w.animals?.length) stepBodies(this, dt); // (the player among the animals)
    lap('dogs, animals, sea life, ropes');
    if (w.dogs?.length || w.animals?.length) stepAnimalLife(this, dt), stepMoods(this, dt); // their days, years and moods: sleep, hunt, graze, the seasons; ears, tails, hackles (sim/animalLife.js)
    if (w.dogs?.length) stepDogs(this, dt); // working dogs: their senses, orders, tracking and hunting (sim/dogs.js)
    if (w.animals?.length) stepAnimals(this, dt); // cats, squirrels, rabbits: their days, their fears, a tiger's hunt (sim/animals.js)
    if (w.dogs?.length || w.animals?.length) stepAnimalTack(this, dt); // a dog's lead, a horse's reins as lines; a tied one by its post (sim/animalTack.js, FEAT-461)
    if (w.animals?.length) stepLinkLines(this); // the lead of a cat or a goat on a lead to a person (sim/animalLink.js, FEAT-481)
    if (w.groundProps?.length) stepGroundProps(this, dt); // carts behind their horses, balls kicked, crates pushed and dragged: their traces (sim/groundProps.js, FEAT-258)
    if (!w._forestScan || w.giantSpiders?.length || w.monkeys?.length || w.apes?.length || w.apeThrown?.length || w.songbirds) stepForestLife(this, dt); // the forest's giant spider, its monkeys, its birdsong (sim/forestLife.js)
    if (w.beyondBuilt) carryGroups(w); // a placed group's members walked over into the next zone handed to its world (sim/groupCrossing.js, WP-FALKLANDS2)
    stepInsects(this, dt); // bees round the flowers and their hive, flies round the herds, the dung and the dead (sim/insects.js)
    if (w.seaSpawns?.length) stepSea(this, dt); // sharks, fish schools, octopuses, crabs, rays; kelp and seagrass laid out (sim/seaLife.js)
    // men on ropes and cables (ai/rope.js): rappelling, fast-roping (a helicopter's rope), on a zipline; the player's stand-in too
    if (w.ropes?.length || w.ropeRiders?.length) stepRopes(this, dt);
    // every rope, cable, chain, cord and hanging cloth (sim/lines.js: one line simulation)
    // (cloth in the way of the moving: hands drawing it aside, vehicles, grabs, the walkers: sim/clothCut.js; PLAN3 EX)
    if (w.lines?.length) stepClothWorld(this, dt);
    // soft bodies (sim/softBodies.js; PLAN3 FF): what each meets, its wind, its lift, its heat; the fairground's darts and shots
    if (w.fairground) stepFairground(this, dt);
    if (w.lines?.length) stepSoftBodies(this, dt);
    if (w.lines?.length) stepLines(this, dt);
    if (w.signalFlares?.length || w.flareBeams?.length) stepSignalFlares(this, dt); // signal and illumination flares: flight, light, landing, who sees them
    lap('dragons, phoenix, flights, helicopters');
    if (w.dragons.length) this.dragonAI.step(dt);
    if (w.phoenixes.length) this.phoenixAI.step(dt);
    if (w.flights?.length) stepWorldFlights(this, dt);
    // (and the battle's step: crews put in cars and boats, mounted guns, ordnance: even with no helicopter)
    if (w.helis?.length || w.cars?.some((c) => !c.manned && (c.params?.crewMen ?? 0) > 0) || w.ordnance?.length) this.heliAI.step(dt);
    // (the flyers' lift, the wind on them, their flight answering: their rig files' physics, as on the Rig's stage; FEAT-201)
    if (w.dragons.length || w.phoenixes.length || w.helis?.length) stepFlyerLift(this, dt);
    stepNature(this, dt); // earthquakes, tsunamis, tornadoes and dust devils, meteors (sim/nature.js, PLAN3 CZ): nothing while none is on
    // (the flyers' wing beats pushing the air: dragons, phoenixes, birds and flocks, sim/wingWash.js, FEAT-364)
    if (w.dragons.length || w.phoenixes.length || w.animals?.length) stepWingWash(this, dt);
    // (and their trailing vortices in cruise: two counter-rotating trails sinking and decaying, sim/wingVortex.js, WP-WASH3)
    if (w.dragons.length || w.phoenixes.length || w.animals?.length || w.vortex?.segs.length) stepWingVortex(this, dt);
    if (w.shake || w.cars?.length || w.helis?.length || w.flights?.length || w.wingSrc?.length) stepShake(this, dt); // the ground shaken, the air pushed: tanks, rotors, jets, wings, blasts (sim/shake.js)
    stepAirOverWater(this, dt); // the air blowing hard over water: ripples, cat's paws, spray (sim/airOverWater.js, FEAT-364)
    lap('vehicle physics');
    endVehicleFrame(w);
    if (w.gasPipes.length && this.stats.steps % 5 === 0) stepGasPipes(this);
    lap(null);
    void D;
  }

  /**
   * The men who moved this step through leaves and twigs (sim/undergrowth.js): slowed by them
   * (the step taken back by that share), the branches pushed aside, the twigs snapped, the rustle
   * heard. One with a machete (his kit's primary, or e.machete) cuts his way through thick stuff.
   * And the grass under their feet trodden down: their trail (sim/trails.js).
   */
  menInPlants(prev, dt) {
    const w = this.world;
    const trees = !!w.trees?.length;
    w.enemies.forEach((e, k) => {
      const q = prev[k];
      // (a rider on his horse or in a howdah: his mount's feet press the ground, not his: FEAT-278)
      if (!q || !e.p || e.dead || e.hp <= 0 || e.vehicle || e.inCar || e.onBike || e.mount) return;
      const dx = e.p[0] - q[0], dz = e.p[2] - q[2];
      const d = Math.hypot(dx, dz);
      if (d > 2 || dt <= 0) return;
      // through a wall made fluid (sim/passThrough.js): wading, the step taken back by its drag
      if (w.passCells && d > 0) {
        const k = passDrag(w, e.p);
        if (k < 1) {
          e.p[0] = q[0] + dx * k;
          e.p[2] = q[2] + dz * k;
        }
      }
      // in the water: the current's push (or swept off his feet: carried, whatever he meant to do), the rings he makes
      const wd = wade(w, { p: e.p, v: [dx / dt, dz / dt], mass: 80 + (e.kitKg ?? 15), source: e, wade: e.wade }, dt);
      e.wade = wd.state;
      if (wd.swept) {
        if (!e.swept) w.events.push({ type: 'swept', pos: e.p.slice(), time: w.time, name: 'enemy' });
        e.swept = true;
        e.p[0] = q[0] + wd.drift[0];
        e.p[2] = q[2] + wd.drift[1];
        e.repath = 0;
        return;
      }
      e.swept = false;
      if (wd.drift[0] || wd.drift[1]) {
        e.p[0] += wd.drift[0];
        e.p[2] += wd.drift[1];
      }
      // his weight, his footwear's sole (size, tread, grooves), and whether he is sliding (downhill,
      // into cover, or a body dragged over the ground)
      const weight = 80 + (e.kitKg ?? 15);
      const foot = e.foot ?? (e.foot = footSpecOf(e.kit?.gear));
      const sliding = e.anim === 'slide' || e.trav?.kind === 'slideCover' || e.thrown?.phase === 'ground' || !!e.sliding;
      // mud (sim/mud.js): slower, footprints, the mud on him (washed off wading; sliding soils his cloth more)
      if (w.mud) {
        const m = mudAt(w, e.p[0], e.p[2]);
        if (m > 0.05 && d > 0) {
          const k = mudSlow(m);
          e.p[0] = q[0] + (e.p[0] - q[0]) * k;
          e.p[2] = q[2] + (e.p[2] - q[2]) * k;
        }
        e.mud = stepIn(w, { mud: e.mud, crawl: e.stance === 'prone' || e.crawl, wading: wd.depth, speed: d / dt, slide: sliding ? 1 : 0, source: e }, e.p, Math.atan2(dx, dz), d * (m > 0.05 ? mudSlow(m) : 1), dt);
      } else if (e.mud && wd.depth > 0.1) e.mud = stepIn(w, { mud: e.mud, wading: wd.depth }, e.p, 0, 0, dt);
      if (d > 1e-3) tread(w, e.p, Math.atan2(dx, dz), d, { source: e, weight });
      // (the small signs of his way for a tracker: bent grass, kicked leaves, mud splashes, sim/groundSigns.js)
      if (d > 1e-3) laySigns(w, (e.signSt ??= {}), e.p, Math.atan2(dx, dz), d, d / dt, e);
      if (sliding) {
        // sliding: a wide drag trail pressed by his weight, smeared, grass flattened, mud thrown
        stampMark(w, { kind: 'slide', by: 'person', x: e.p[0], y: e.p[1], z: e.p[2], yaw: Math.atan2(dx, dz), dist: d, dt, weight, foot, speed: d / dt, from: [q[0], q[2]], crush: 1 });
      } else {
        // his feet: prints in sand, soil, mud, grass laid flat, scuffed where he turns or fights (sim/groundMarks.js)
        footfall(w, (e.feet ??= {}), e.p, Math.atan2(dx, dz), d, dt, { by: 'person', src: e, weight, foot, sole: e.sole ?? (e.archetype === 'kungfu' ? 'shoe' : 'boot'), crawl: e.stance === 'prone' || e.crawl, fight: (e.animUntil ?? -1) > (w.time ?? 0) && (e.meleeKind || e.guardKind) ? 1 : 0, traction: groundLoadOf(e, w.time ?? 0).traction });
      }
      // (the leaves and twigs of the trees, a crop field's corn: sim/crops.js)
      if (!trees && !w.crops) return;
      const r = brushThrough(w, { p: e.p, speed: d / dt, crawl: e.stance === 'prone' || e.crawl, source: e, brush: e.brush }, dt);
      e.brush = r.state;
      if (r.slow < 1 && d > 0) {
        e.p[0] = q[0] + dx * r.slow;
        e.p[2] = q[2] + dz * r.slow;
      }
      const machete = e.machete || e.kit?.primary === 'machete';
      if (machete && r.slow < 0.8 && d > 1e-3 && w.time >= (e.cutAt ?? 0)) {
        e.cutAt = w.time + 0.7;
        e.anim = 'swing';
        cutPlants(w, [e.p[0], e.p[1] + 1.1, e.p[2]], [dx / d, -0.15, dz / d], { reach: 1.2, radius: 0.5, source: e });
      }
    });
  }

  /**
   * Water and extinguishing agents arriving this step.
   * Rain falls down every column: each surface it meets intercepts part of it
   * (porous fuels and thin parts let some drip through to what is below), and
   * the drops falling through hot gas partly evaporate (cooling the plume and
   * damping the flames, making steam).
   */
  applyWater(dt, D) {
    const w = this.world;
    const { colTop, nx, nz, h } = w;
    stepSprinklers(this, dt);
    // (weather zones: the rain per column, a shower over one hill: sim/weatherZones.js)
    const RF = rainField(w, this.weather);
    w.rainingNow = D.rainRate > 0 || RF ? 1 : 0;
    if (D.rainRate > 0 || RF) {
      const per0 = D.rainRate * h * h * dt;
      const liquid = D.rainRate > 0 ? D.rainRate / Math.max(1e-9, (this.weather.rain ?? 0) / 3600) : snowShare(this.weather.ambient) >= 1 ? 0 : 1;
      const R = rainFields(w);
      for (let z = 0; z < nz; z++)
        for (let x = 0; x < nx; x++) {
          const top = colTop[x + nx * z];
          if (top < 0) continue;
          // (a zone's own temperature: where it is cold, what falls is snow, sim/snow.js)
          const liq = w.zoneDT ? 1 - snowShare(this.weather.ambient + w.zoneDT[x + nx * z]) : liquid;
          const per = RF ? (RF[x + nx * z] / 3600) * liq * h * h * dt : per0;
          if (per <= 0) continue;
          rainColumn(R, x, z, top, per);
        }
      const { anx, any, anz, ah, airT, airQ, steam, fgas, occ } = w;
      const perCell = (RF ? (w.rainMax ?? 0) / 3600 : D.rainRate) * ah * ah * dt;
      for (let az = 0; az < anz; az++)
        for (let ax = 0; ax < anx; ax++) {
          let m = perCell;
          for (let ay = any - 1; ay >= 0; ay--) {
            const a = ax + anx * (ay + any * az);
            if (occ[a] > 0.6) break; // under a roof
            // (coolGas does nothing at 100 °C or less: nearly all the air the rain falls through)
            if (airT[a] > 100) this.coolGas(a, m * Math.min(0.5, (airT[a] - 100) / 1500), dt, airT, airQ, steam, fgas);
          }
        }
    }
    if (this.spray) this.applySpray(dt);
    // the rain water standing on the ground: puddles in the hollows, soaking and drying away (sim/rainPuddles.js)
    stepPuddles(this, dt, D);
    stepOpenWater(this, dt, D); // ponds and rivers evaporating, rivers running out over the world's edge (sim/openWater.js)
    stepMud(this, dt); // soaked ground turning to mud, drying (sim/mud.js)
    stepSand(this, dt); // dry sand blown by the wind, drifting in the lee (sim/sand.js)
    stepMarks(w, dt, this); // the ground's marks weathering: rain in the ruts, the wind on sand, prints filling (sim/groundMarks.js)
    stepDust(w, dt); // the dust raised off the ground carried by the air, settling (sim/groundDust.js)
    if (w.dustLayer || w.dustCoversPending) stepDustLayer(this, dt); // dust, sand and snow settled on things: the wind, rain, melt, what it hid (sim/dustLayer.js)
  }

  /**
   * The air a flame on a surface draws from: the cell in front of it and its open
   * neighbours (a flame entrains air from all around, not from one grid cell).
   */
  airNear(a) {
    const w = this.world;
    const { anx, any, anz, occ } = w;
    const out = (this._near ??= new Int32Array(7));
    const ax = a % anx;
    const ay = ((a - ax) / anx) % any;
    const az = (a - ax - ay * anx) / (anx * any);
    let n = 0;
    out[n++] = a;
    const add = (b) => {
      if (occ[b] < 0.95) out[n++] = b;
    };
    if (ax > 0) add(a - 1);
    if (ax + 1 < anx) add(a + 1);
    if (ay + 1 < any) add(a + anx);
    if (ay > 0) add(a - anx);
    if (az > 0) add(a - anx * any);
    if (az + 1 < anz) add(a + anx * any);
    this._nearN = n;
    return out;
  }

  /** Oxygen available to a flame at cell a (the mean over the air it draws from). */
  o2Near(a) {
    const near = this.airNear(a);
    const o2 = this.world.o2;
    let s = 0;
    for (let k = 0; k < this._nearN; k++) s += o2[near[k]];
    return s / this._nearN;
  }

  /** Burning q watts: the oxygen comes from the cells around the flame, most from where most is left. */
  consumeO2Near(a, q, dt) {
    const near = this.airNear(a);
    const n = this._nearN;
    const o2 = this.world.o2;
    let s = 0;
    for (let k = 0; k < n; k++) s += Math.max(0, o2[near[k]] - 0.1);
    if (s <= 0) return this.consumeO2(a, q, dt);
    const ids = Array.from(near.subarray(0, n));
    for (const b of ids) this.consumeO2(b, (q * Math.max(0, o2[b] - 0.1)) / s, dt);
  }

  /** Burning q watts uses q/13.1 MJ kg/s of oxygen from air cell a (Thornton's rule). */
  consumeO2(a, q, dt) {
    takeO2(this.world, a, (q * dt) / 13.1e6);
  }

  /**
   * Flood the enclosed space around p with inert gas (an inerting system, or
   * nitrogen injected by the fire service): oxygen in every air cell that can
   * be reached through open faces drops to ~3 % by volume. If the space is open
   * to the outside, only the cells within reach of p are treated.
   */
  inertRoom(p, limit = 60000) {
    const w = this.world;
    const start = this.airCellAt(...p);
    if (start < 0) return { cells: 0, open: true };
    const { anx, any, anz, passX, passY, passZ, o2 } = w;
    const sxy = anx * any;
    const seen = new Uint8Array(w.NA);
    const queue = [start];
    seen[start] = 1;
    let open = false;
    for (let q = 0; q < queue.length && queue.length < limit; q++) {
      const a = queue[q];
      const ax = a % anx;
      const ay = ((a - ax) / anx) % any;
      const az = (a - ax - ay * anx) / sxy;
      const go = (b, pass) => {
        if (pass > 0.5 && !seen[b]) {
          seen[b] = 1;
          queue.push(b);
        }
      };
      if (ax + 1 < anx) go(a + 1, passX[a]); else if (passX[a] > 0.5) open = true;
      if (ax > 0) go(a - 1, passX[a - 1]); else open = true;
      if (ay + 1 < any) go(a + anx, passY[a]); else open = true;
      if (ay > 0) go(a - anx, passY[a - anx]);
      if (az + 1 < anz) go(a + sxy, passZ[a]); else open = true;
      if (az > 0) go(a - sxy, passZ[a - sxy]); else open = true;
    }
    // an open space: only treat the part close to p
    const r = open ? 3 : Infinity;
    let n = 0;
    for (const a of queue) {
      if (open) {
        const ax = a % anx;
        const ay = ((a - ax) / anx) % any;
        const az = (a - ax - ay * anx) / sxy;
        const d = Math.hypot((ax + 0.5) * w.ah - p[0], (ay + 0.5) * w.ah - p[1], (az + 0.5) * w.ah - p[2]);
        if (d > r) continue;
      }
      o2[a] = Math.min(o2[a], 0.035);
      n++;
    }
    resyncO2(w);
    w.events.push({ type: 'inerted', pos: p, time: w.time, name: open ? 'open space' : 'closed room', cells: n });
    return { cells: n, open };
  }

  addWater(i, m) {
    const w = this.world;
    if (!w.waterIn[i]) w.waterList.push(i);
    w.waterIn[i] += m;
  }

  /**
   * Rain on voxel i (m kg this step). On a solid at rest (sim/activity.js solidAtRest: at the air's
   * temperature, not burning) it does what solidPassB would do with it there: it soaks in as far
   * as the material takes it, wets the surface, the rest runs off (puddles) — at once, without
   * waking its block (which kept every block in the rain awake, and with rain over the whole world
   * all of them). Anything else gets it as water arriving (solidPassB: boiling off, cooling, quenching).
   */
  rainOn(i, m) {
    const w = this.world;
    const { nx } = w;
    const x = i % nx;
    const r = (i - x) / nx;
    const y = r % w.ny;
    rainVoxel(rainFields(w), i, m, x + nx * ((r - y) / w.ny), y);
  }

  /** Evaporate water mass m (kg) in air cell a if it is hot: cooling, steam, weaker flames. */
  coolGas(a, m, dt, airT, airQ, steam, fgas) {
    if (m <= 0 || airT[a] <= 100) return;
    const E = m * (LV + CW * 80);
    airQ[a] -= (E / dt) * (this.inThermo ? 1 : this.airShare ?? 1);
    steam[a] += m;
    fgas[a] = Math.max(0, fgas[a] - E * 0.5);
  }

  /**
   * A hand-held extinguisher: `spray` = { agent, nozzle, target, radius, tank: { remaining } }.
   * Mechanisms per agent:
   *  water   cools (boiling off), wets, and quenches above the critical application rate
   *  foam    mostly water (cooling) + a blanket that smothers and insulates surfaces
   *  co2     displaces oxygen in the gas around the fire (inerting), slight cooling
   *  powder  interrupts the flame chemistry in the gas (very effective per kg) and
   *          leaves a thin smothering layer on surfaces
   */
  applySpray(dt) {
    const w = this.world;
    const s = this.spray;
    const ag = AGENTS[s.agent];
    const m = Math.min(ag.rate * dt, s.tank.remaining);
    if (m <= 0) return;
    s.tank.remaining -= m;
    const { airT, airQ, steam, fgas, supp, smoke, smokeR, smokeG, smokeB, ah, h } = w;
    const A = h * h;

    // along the jet: water droplets cross the hot gas above the fire
    const [nx0, ny0, nz0] = s.nozzle;
    const [tx, ty, tz] = s.target;
    if (s.agent === 'water' || s.agent === 'foam' || s.agent === 'hose' || s.agent === 'reel') {
      for (let k = 1; k <= 12; k++) {
        const t = k / 12;
        const a = this.airCellAt(nx0 + (tx - nx0) * t, ny0 + (ty - ny0) * t, nz0 + (tz - nz0) * t);
        // a fog nozzle puts far more fine droplets into the hot gas
        const share = s.agent === 'hose' ? 0.6 : 0.25;
        if (a >= 0) this.coolGas(a, (m * share * Math.min(0.5, (airT[a] - 100) / 1500)) / 12, dt, airT, airQ, steam, fgas);
      }
    }

    // where it lands
    const r = Math.max(s.radius, h);
    if (s.agent === 'water' || s.agent === 'foam' || s.agent === 'hose' || s.agent === 'reel') {
      const hits = [];
      this.forSphere(s.target, r, (i) => {
        if (w.expo[i] > 0) hits.push(i);
      });
      if (!hits.length) return;
      const share = (m * 0.85) / hits.length;
      for (const i of hits) {
        this.addWater(i, s.agent === 'foam' ? share * 0.7 : share);
        // foam: expanded ~8x, 1 = a ~2 cm blanket
        if (s.agent === 'foam') w.coat[i] = Math.min(1.5, w.coat[i] + (share * 0.4) / A);
      }
      return;
    }
    // gaseous / powder agents fill the air cells around the target
    const cells = [];
    const rr = r * 1.5;
    for (let az = Math.max(0, Math.floor((tz - rr) / ah)); az <= Math.min(w.anz - 1, Math.floor((tz + rr) / ah)); az++)
      for (let ay = Math.max(0, Math.floor((ty - rr) / ah)); ay <= Math.min(w.any - 1, Math.floor((ty + rr) / ah)); ay++)
        for (let ax = Math.max(0, Math.floor((tx - rr) / ah)); ax <= Math.min(w.anx - 1, Math.floor((tx + rr) / ah)); ax++) {
          const dx = (ax + 0.5) * ah - tx;
          const dy = (ay + 0.5) * ah - ty;
          const dz = (az + 0.5) * ah - tz;
          if (dx * dx + dy * dy + dz * dz <= rr * rr) cells.push(w.airIdx(ax, ay, az));
        }
    if (!cells.length) return;
    const airMass = 1.2 * ah ** 3;
    const per = m / cells.length;
    for (const a of cells) {
      if (s.agent === 'co2') {
        // CO2 displaces the air: oxygen falls (34 % CO2 by volume ≈ 14 % O2 puts flames out)
        takeO2(w, a, w.o2[a] * (1 - airMass / (airMass + per)) * airMass);
        airQ[a] -= (per * (843 * (airT[a] + 78) + 571e3)) / dt; // cold gas + sublimation
        steam[a] += per * 0.3; // the cold jet condenses moisture: a white cloud
      } else {
        // dry chemical: ~0.2 kg per kg of air near the flame is enough
        supp[a] = Math.min(1.5, supp[a] + (per * 0.7) / airMass / 0.2);
        const vis = per * 0.04; // visible powder cloud
        smoke[a] += vis;
        smokeR[a] += vis * 0.95;
        smokeG[a] += vis * 0.95;
        smokeB[a] += vis * 0.9;
      }
    }
    if (s.agent === 'powder') {
      const hits = [];
      this.forSphere(s.target, r, (i) => {
        if (w.expo[i] > 0) hits.push(i);
      });
      for (const i of hits) w.coat[i] = Math.min(1.2, w.coat[i] + (m * 0.3 * 0.3) / hits.length / A);
    }
  }

  airCellAt(px, py, pz) {
    const w = this.world;
    const ax = Math.floor(px / w.ah);
    const ay = Math.floor(py / w.ah);
    const az = Math.floor(pz / w.ah);
    if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return -1;
    return w.airIdx(ax, ay, az);
  }

  applyHeaters(dt) {
    const w = this.world;
    const { anx, any, anz, ah } = w;
    w.heaters = w.heaters.filter((ht) => ht.until === undefined || ht.until > w.time);
    // a gas burner's premixed flame is hotter than a fire's (heater.flameTemp, °C): the
    // cells it fills say so for the flame contact in solidPassA (cleared each step)
    const hot = w.hotFlameCells;
    if (hot) {
      for (const a of hot) w.flameT[a] = 0;
      hot.length = 0;
    }
    for (const ht of w.heaters) {
      if (!ht.on || ht.power <= 0) continue;
      // delayed sources (a pipe that bursts after some time)
      if (ht.start !== undefined && w.time < ht.start) continue;
      if (ht.start !== undefined && !ht.started) {
        ht.started = true;
        w.events.push({ type: ht.event ?? 'ignition', pos: ht.pos.slice(), time: w.time, name: ht.label ?? 'source' });
        // an electrical fault sets what it touches alight
        if (ht.igniteRadius) ht.caught = this.ignite(ht.pos, ht.igniteRadius, null, !!ht.igniteDry) > 0;
        // a burst that goes off as an explosion (fuel vapour): a blast where it is
        if (ht.blast) explode(this, ht.blast.p, ht.blast.energy, { name: ht.label ?? 'explosion' });
      } else if (ht.started && ht.igniteRadius && ht.igniteDry && !ht.caught) {
        // sparks keep landing while it lasts: they catch once the fuel there has dried enough
        ht.caught = this.ignite(ht.pos, ht.igniteRadius, null, true) > 0;
      }
      const [px, py, pz] = ht.pos;
      let r = Math.max(ht.radius, ah * 0.5);
      let len = Math.max(ht.height, ah);
      // flame axis: straight up for burners, any direction for a jet (burst pipe)
      let [dx, dy, dz] = ht.dir ?? [0, 1, 0];
      // in a gravity zone (sim/gravity.js) a burner's flame stands against the pull there, as tall
      // as its buoyancy (√ of the pull over Earth's): sideways in a sideways field, weightless a
      // ball round the burner (as wide as it would be tall over its fuel: its gas spreads all round)
      let anyWay = !!ht.dir;
      if (!ht.dir && w.gravityZones) {
        const g = gravityAt(w, ht.pos, (this._htG ??= [0, 0, 0]));
        const G = Math.hypot(g[0], g[1], g[2]);
        if (Math.abs(g[1] + 9.81) > 1e-3 || G > 9.82 || G < 9.8) {
          const k = Math.min(1.5, Math.sqrt(G / 9.81));
          if (G > 1e-3) [dx, dy, dz] = [-g[0] / G, -g[1] / G, -g[2] / G];
          const tall = len;
          len = Math.max(ah, tall * k);
          if (k < 0.6) r = Math.max(r, Math.min(tall * 0.45, r * 2.2) * (1 - k / 0.6) + r * (k / 0.6));
          anyWay = true;
        }
      }
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      const ex = px + dx * len;
      const ey = py + dy * len;
      const ez = pz + dz * len;
      const rMax = r * (ht.jet ? 1.4 : 1) + ah;
      const cells = [];
      const x0 = Math.max(0, Math.floor((Math.min(px, ex) - rMax) / ah));
      const x1 = Math.min(anx - 1, Math.floor((Math.max(px, ex) + rMax) / ah));
      const y0 = Math.max(0, Math.floor((Math.min(py, ey) - (anyWay ? rMax : 0)) / ah));
      const y1 = Math.min(any - 1, Math.floor((Math.max(py, ey) + (anyWay ? rMax : 0)) / ah));
      // (a weightless ball: all round the burner, behind its axis too)
      const tMin = anyWay && !ht.dir && len < r * 2 ? -r / len : -0.05;
      const z0 = Math.max(0, Math.floor((Math.min(pz, ez) - rMax) / ah));
      const z1 = Math.min(anz - 1, Math.floor((Math.max(pz, ez) + rMax) / ah));
      for (let az = z0; az <= z1; az++)
        for (let ay = y0; ay <= y1; ay++)
          for (let ax = x0; ax <= x1; ax++) {
            const cx = (ax + 0.5) * ah - px;
            const cy = (ay + 0.5) * ah - py;
            const cz = (az + 0.5) * ah - pz;
            let t = (cx * dx + cy * dy + cz * dz) / len;
            if (t < tMin || t > 1.05) continue;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = cx - dx * t * len;
            const qy = cy - dy * t * len;
            const qz = cz - dz * t * len;
            // a burner flame narrows with height, a jet widens with distance
            const rr = (ht.jet ? r * (0.5 + 0.9 * t) : r * Math.max(0.35, 1 - 0.6 * t)) + ah * 0.5;
            const a = w.airIdx(ax, ay, az);
            // flames go around solid objects, not through them
            if (qx * qx + qy * qy + qz * qz <= rr * rr && w.occ[a] < 0.75) cells.push(a);
          }
      if (!cells.length) continue;
      if (ht.flameTemp) {
        w.flameT ??= new Float32Array(w.NA);
        w.hotFlameCells ??= [];
        for (const a of cells) {
          if (w.flameT[a] < ht.flameTemp) w.flameT[a] = ht.flameTemp;
          w.hotFlameCells.push(a);
        }
      }
      let wsum = 0;
      for (const a of cells) wsum += 1 - w.occ[a];
      for (const a of cells) {
        // gas burns only where there is oxygen (unburnt gas otherwise just escapes)
        const share = ((ht.power * (1 - w.occ[a])) / wsum) * oxygenFactor(w.o2[a]);
        this.consumeO2(a, share, dt);
        w.airQ[a] += share * (1 - RAD_FRACTION);
        w.radSrc[a] += share * RAD_FRACTION;
        // (a candle's flame is a few cm: no flame filling a coarse air cell, burning whoever
        // passes; it is drawn as itself, close up by its detail patch: sim/patches.js)
        if (ht.kind !== 'candle') w.flameAcc[a] += share;
        if (ht.smokeYield) {
          const sm = (share * dt * ht.smokeYield) / 50e6;
          w.smoke[a] += sm;
          w.smokeR[a] += sm * 0.08;
          w.smokeG[a] += sm * 0.08;
          w.smokeB[a] += sm * 0.08;
        }
      }
    }
    void dt;
  }

  solidPassA(dt, D) {
    const w = this.world;
    const { nx, ny, nz, h, mat, temp, dE, expo, faceAir, anx, any, flags, dens } = w;
    const { airT, airG, airGT, radSrc, radField, flame, vx, vy, vz, waterIn, coat, supp, sfac } = w;
    const contactScale = this.contactScale;
    const radFar = w.farRad?.nv ? w.radFar : null; // a fire's radiation further out (sim/farRadiation.js)
    let contactDemand = 0;
    const A = h * h;
    const K = TBL.k;
    const SF = TBL.sf;
    const EPS = TBL.eps;
    const TambK = w.ambient + 273.15;
    const TambK4 = TambK * TambK * TambK * TambK;
    // only the awake solids (sim/activity.js): the sleeping ones are at rest
    const solids = w.activeSolids ?? w.solids;
    const n = w.activeSolids ? w.activeCount : w.solidCount;
    const radScale = this.radScale;
    const windBoost = Math.sqrt(Math.hypot(D.windX, D.windZ));
    let radDemand = 0;
    let radEmit = 0;
    // thin parts' real geometry (World.setThin): their faces' real areas, their contact conductance
    const TA = w.thinArea;
    const TC = w.thinContact;

    const { gsum, dEs, gext, skin, flameT } = w;
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      dE[i] = 0;
      gsum[i] = 0;
    }
    const nxy = nx * ny;
    const sxy = anx * any;
    // time zones (sim/timeZones.js): each voxel's step at the rate of the air cell over it; in stasis none
    const VR = w.timeZones ? voxelRates(w) : null;
    const dtAll = dt;

    for (let k = 0; k < n; k++) {
      const i = solids[k];
      let dt = dtAll;
      if (VR !== null) {
        const xr = i % nx, rr = (i - xr) / nx, yr = rr % ny, rate = VR[(xr >> 1) + anx * ((yr >> 1) + any * (((rr - yr) / ny) >> 1))];
        if (rate < STILL) continue;
        dt = dtAll * rate;
      }
      const m = mat[i];
      const Ti = temp[i]; // core: conduction with neighbouring voxels
      const Ts = skin[i]; // surface: exchange with gas and radiation
      const burningNow = flags[i] & F_BURNING; // its own flame feedback is in selfHeating
      // Suppression of combustion at this surface (1 = burns freely):
      //  water arriving faster than the critical application rate quenches it,
      //  a foam/powder blanket smothers it, CO2/powder in the gas starves the flame.
      let sf = 1;
      const wIn = waterIn[i];
      if (wIn > 0) sf *= Math.max(0, 1 - wIn / (A * dt * W_CRIT));
      const ct = coat[i];
      if (ct > 0) sf *= 1 - Math.min(1, ct);
      const sp0 = supp[faceAir[i]];
      if (sp0 > 0) sf *= Math.max(0, 1 - sp0);
      sfac[i] = sf;
      const shield = 1 - 0.85 * Math.min(1, ct); // a foam blanket insulates against heat
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      const ki = (flags[i] & F_LIQUID ? K[m] * LIQUID_MIXING : K[m]) * dens[i]; // melts circulate; sheets conduct less
      const sfi = SF[m];
      const own = (x >> 1) + anx * ((y >> 1) + any * (z >> 1));
      let dEi = 0; // core energy change
      let gs = 0; // core conductances (implicit diagonal)
      let dEx = 0; // surface energy change
      let gx = 0; // surface conductances
      let ex = 0;
      let exA = 0; // exposed area over h² (ex, but for a thin part its real faces)
      let fa = -1;
      const hci = TC === null ? 0 : TC[i];

      for (let d = 0; d < 6; d++) {
        // faces: +x, -x, +z, -z, -y, +y (+y last so flames prefer leaving upwards)
        let xn = x;
        let yn = y;
        let zn = z;
        let off;
        if (d === 0) { xn++; off = 1; }
        else if (d === 1) { xn--; off = -1; }
        else if (d === 2) { zn++; off = nxy; }
        else if (d === 3) { zn--; off = -nxy; }
        else if (d === 4) { yn--; off = -nx; }
        else { yn++; off = nx; }
        let a;
        if (xn < 0 || zn < 0 || xn >= nx || zn >= nz || yn >= ny) {
          a = own; // open domain boundary
        } else if (yn < 0) {
          continue; // insulating ground below the bottom layer
        } else {
          const j = i + off;
          const mj = mat[j];
          if (mj) {
            // conduction, each pair handled once (from the positive direction)
            if (d === 0 || d === 2 || d === 5) {
              const kj = (flags[j] & F_LIQUID ? K[mj] * LIQUID_MIXING : K[mj]) * dens[j];
              let G = ((2 * ki * kj) / (ki + kj)) * h;
              if (TC !== null) {
                // a thin part against another solid (World.setThin): its contact conductance over
                // its real face, in series with the other voxel's half cell (through its own
                // thickness a thin part is near enough isothermal: not its diluted k·dens)
                const hcj = TC[j];
                if (hci > 0 !== hcj > 0) {
                  const ax = d === 0 ? 0 : d === 2 ? 2 : 1;
                  const ai = TA[3 * i + ax], aj = TA[3 * j + ax];
                  const Gc = (hci > 0 ? hci : hcj) * A * (ai < aj ? ai : aj);
                  const Gh = 2 * (hci > 0 ? kj : ki) * h;
                  G = (Gc * Gh) / (Gc + Gh);
                }
              }
              const q = G * (temp[j] - Ti) * dt;
              dEi += q;
              dE[j] -= q;
              gs += G;
              gsum[j] += G;
            }
            continue;
          }
          a = (xn >> 1) + anx * (yn >> 1) + sxy * (zn >> 1);
        }
        // convection with the gas in front of the face (flame contact included)
        const sp = Math.abs(vx[a]) + Math.abs(vy[a]) + Math.abs(vz[a]);
        const fl = flame[a];
        const af = TA === null ? 1 : TA[3 * i + (d < 2 ? 0 : d < 4 ? 2 : 1)];
        const g = (6 + 3.5 * Math.sqrt(sp) + windBoost + 100 * fl) * A * sfi * af;
        const Ta = airT[a];
        dEx += g * (Ta - Ts) * dt;
        gx += g;
        // (in a time zone the air takes its heat at the zone's rate)
        const gA = VR === null ? g : (g * dt) / dtAll;
        airG[a] += gA;
        airGT[a] += gA * Ts;
        // Flame contact: the gas touching the surface is at flame temperature.
        // That heat comes out of the flames' heat release (global budget below).
        const fT = (flameT !== undefined && flameT[a] > 0 ? flameT[a] : FLAME_TEMP) * fl;
        if (fT > Ta && fT > Ts) {
          const want = g * (fT - (Ta > Ts ? Ta : Ts));
          if (burningNow) dEx += want * sf * dt; // a burning surface sits inside its own flame
          else {
            contactDemand += want;
            dEx += want * contactScale * shield * dt;
          }
        }
        ex++;
        exA += af;
        if (fa < 0 || d === 5) fa = a;
      }
      if (fa < 0) fa = own;
      expo[i] = ex;
      faceAir[i] = fa;

      if (ex > 0) {
        // Thermal radiation: emit (net vs. ambient surroundings) and absorb.
        // Same effective area for both, so nothing gets hotter than its source.
        const eps = EPS[m];
        const Tk = Ts + 273.15;
        const area = A * exA * (sfi < 3 ? sfi : 3);
        const Tk3 = Tk * Tk * Tk;
        const P = eps * SIGMA * (Tk3 * Tk - TambK4) * area;
        dEx -= P * dt;
        gx += 4 * eps * SIGMA * Tk3 * area;
        if (P > 0) {
          radSrc[own] += VR === null ? P : (P * dt) / dtAll;
          radEmit += P;
        }
        const absorb = eps * 0.5 * area * (radFar === null ? radField[own] : radField[own] + radFar[i]);
        radDemand += absorb;
        dEx += absorb * radScale * shield * dt;
      }
      dE[i] += dEi;
      gsum[i] += gs;
      dEs[i] = dEx;
      gext[i] = gx;
    }

    // Keep the approximate radiation exchange from creating energy: total
    // absorption may not exceed what was emitted.
    const target = radDemand > 0 ? Math.min(1, (0.85 * (radEmit + this.lastHeaterRad())) / radDemand) : 1;
    this.radScale += (target - this.radScale) * 0.5;
    // Flame contact may take at most a share of all flames' heat release.
    const flamePower = this.stats.hrr + this.heaterPower();
    const cTarget = contactDemand > 0 ? Math.min(1, (CONTACT_SHARE * flamePower) / contactDemand) : 1;
    this.contactScale += (cTarget - this.contactScale) * 0.5;
  }

  heaterPower() {
    let p = 0;
    for (const ht of this.world.heaters) if (ht.on) p += ht.power;
    return p;
  }

  lastHeaterRad() {
    let p = 0;
    for (const ht of this.world.heaters) if (ht.on) p += ht.power * RAD_FRACTION;
    return p + this.stats.hrr * RAD_FRACTION;
  }

  solidPassB(dt, D) {
    const w = this.world;
    const { nx, ny, h, mat, temp, fuel, moist, melt, char, tmax, flags, hrr, dE, dEs, gext, skin, wetSkin, skinMelt, expo, faceAir, colTop, waterIn, coat, sfac } = w;
    const { airQ, radSrc, flameAcc, smoke, smokeR, smokeG, smokeB, steam } = w;
    const A = h * h;
    const V = A * h;
    // only the awake solids (sim/activity.js): the sleeping ones are at rest
    const solids = w.activeSolids ?? w.solids;
    const n = w.activeSolids ? w.activeCount : w.solidCount;
    const Tamb = w.ambient;
    const windO2 = 1 + 0.08 * Math.hypot(D.windX, D.windZ);
    const rainRate = D.rainRate;
    // (a damp surface warmer than the air dries no faster than the air carries its vapour off it: the
    // bulk formula, EVAP_CE x (wind + 0.5) x (the vapour at its surface less the air's) per m² of its
    // exposed faces. Without it a sudden cold (the snow spell: -4 °C over a 16 °C court) had every wet
    // voxel fume ~13 mm of water an hour, the whole ground a white veil of steam in the cold air)
    const evapWind = EVAP_CE * (Math.hypot(D.windX, D.windZ) + 0.5);
    const vapAir = D.rh * vapourSat(Tamb);
    const burnouts = this.burnouts;
    burnouts.length = 0;
    const spallList = (this.spallList = this.spallList ?? []);
    spallList.length = 0;
    (this.flakeList = this.flakeList ?? []).length = 0;
    let hrrTotal = 0;
    let burning = 0;
    // (one burning voxel in FIRE_SAMPLE, for the fires' light the eyes see by: sim/lights.js)
    const fireSamples = (this.fireSamples ??= []);
    fireSamples.length = 0;
    const fau = this.fireAudio ?? null; // the fire's sound sources (sim/fireAudio.js), while listened to
    let maxT = -Infinity;
    let liquids = 0;
    // time zones (sim/timeZones.js): its burning, drying, charring at the rate of the air cell over it; in stasis none
    const VR = w.timeZones ? voxelRates(w) : null;
    const dtAll = dt, anx = w.anx, any = w.any;

    for (let k = 0; k < n; k++) {
      const i = solids[k];
      let dt = dtAll;
      // (vr: its rate; what it gives the air as a power, W, at that rate of the world's time)
      let vr = 1;
      if (VR !== null) {
        const xr = i % nx, rr = (i - xr) / nx, yr = rr % ny;
        vr = VR[(xr >> 1) + anx * ((yr >> 1) + any * (((rr - yr) / ny) >> 1))];
        if (vr < STILL) continue;
        dt = dtAll * vr;
      }
      const m = mat[i];
      const M = MATERIALS[m];
      const rho = M.density * w.dens[i]; // thin sheets/panels have a lower effective density
      // specific heat at its temperature (materials.js CP: steel's magnetic peak, wood rising
      // with T...); the energy this step brings is turned back into temperature through the
      // enthalpy of that c(T) at the end (cpCorrect), so no heat is made or lost on the way
      const cpT = CP[m];
      const c = cpT === null ? M.specificHeat : cpAt(m, temp[i]);
      const me0 = melt[i];
      const res = M.residue;
      const comb = M.combustible;
      const massFrac = comb ? res + (1 - res) * fuel[i] : 1;
      const dry = rho * V * (massFrac > 0.05 ? massFrac : 0.05);
      let mo = moist[i];
      let f = flags[i];
      const ex = expo[i];
      const fa = faceAir[i];
      const x = i % nx;
      const ry = (i - x) / nx;
      const y = ry % ny;
      const z = (ry - y) / ny;
      const Ctot = dry * (c + mo * CW);

      // --- temperature update. Bulk materials use two nodes: a thin skin that
      // exchanges heat with the gas and radiation, and the core that conducts
      // to the neighbouring voxels. Both solved implicitly together.
      let T;
      let Ts;
      let Cs = 0;
      let C = Ctot;
      // (thin sheets are all "skin": single node. A plank, a board thinner than half a voxel (a
      // boat's planking: 16 mm) has two broad faces, whatever the voxel's staircase leaves open (its
      // other open faces are its edges); its skin is a skin on each, over its own thickness: a
      // 16 mm plank is thermally thick for a flame (wood heats ~3 mm deep in a minute), its surface
      // reaches ignition long before its core: skinShare)
      const skinFrac = skinShare(M, f, ex, w.dens[i], h);
      const twoNode = skinFrac > 0;
      if (twoNode) {
        Cs = Ctot * skinFrac;
        C = Ctot - Cs;
        const plank = w.dens[i] < PLANK_DENS;
        const g = ((M.conductivity * A * (plank && ex > 2 ? 2 : ex)) / (0.5 * h * (plank ? w.dens[i] : 1))) * dt;
        const a1 = Cs + dt * gext[i];
        const b1 = C + dt * w.gsum[i];
        const R1 = a1 * skin[i] + dEs[i];
        const R2 = b1 * temp[i] + dE[i];
        const det = (a1 + g) * (b1 + g) - g * g;
        Ts = (R1 * (b1 + g) + g * R2) / det;
        T = (R2 * (a1 + g) + g * R1) / det;
        // A melting surface stays at the melting point until the thin skin
        // layer has taken up its latent heat; after that the molten surface
        // can heat further (thermoplastics pyrolyse and ignite this way).
        const mp = M.meltingPoint;
        if (Ts > mp && melt[i] < 1 && M.latentHeat > 0) {
          let sm = skinMelt[i];
          if (sm < 1) {
            const skinLatent = M.latentHeat * dry * (Cs / Ctot);
            const excess = (Ts - mp) * Cs;
            const need = (1 - sm) * skinLatent;
            if (excess <= need) {
              sm += excess / skinLatent;
              Ts = mp;
            } else {
              sm = 1;
              Ts = mp + (excess - need) / Cs;
            }
            skinMelt[i] = sm;
          }
        } else if (Ts < mp - 5 && skinMelt[i] > 0) skinMelt[i] = 0;
      } else {
        T = temp[i] + (dE[i] + dEs[i]) / (Ctot + dt * (w.gsum[i] + gext[i]));
        Ts = T;
      }
      // energy removal / addition helpers act on the skin when there is one
      const Csurf = Cs > 0 ? Cs : Ctot;

      // --- water arriving (rain, extinguisher): boils off a hot surface (cooling,
      // steam); whatever does not boil soaks in / wets the surface
      let ws = wetSkin[i];
      // (a sealed battery pack: little of it reaches the cells: sim/batteries.js)
      const water = waterIn[i] * (M.waterReach ?? 1);
      if (water > 0) {
        let rest = water;
        if (Ts > 100) {
          const per = CW * (100 - Tamb) + LV;
          const evap = Math.min(water, ((Ts - 100) * Csurf) / per);
          Ts -= (evap * per) / Csurf;
          steam[fa] += evap;
          if (fau) fau.steam(x, y, z, evap);
          rest -= evap;
        }
        if (rest > 0) {
          if (Ts > Tamb) Ts -= Math.min(Ts - Tamb, (rest * CW * (Ts - Tamb)) / Csurf);
          const take = Math.min(rest, Math.max(0, (M.maxMoisture - mo) * dry));
          mo += take / dry;
          ws = 1;
          // what it cannot absorb runs off and collects (puddles; on water: it joins it, a puddle
          // on its surface becomes a water voxel on top: sim/water.js; on the open ground the rain
          // water's field has it: groundRunoff)
          if (rest - take > 0) {
            const c = x + nx * z;
            if (!groundRunoff(w, i, c, rest - take)) {
              w.runoff[c] += rest - take;
              (w.runoffY ??= new Int16Array(nx * w.nz))[c] = y;
            }
          }
        }
        // cold water on a hot brittle wall: thermal shock cracks it
        if (waterDamage(this, i, M, Ts, water, dt, A) && !(f & (F_FALLING | F_ANCHOR | F_BROKEN))) {
          f |= F_FALLING | F_BROKEN;
          w.structureDirty = true;
          if (M.spalling) this.spallList.push(i);
        }
      }
      // a foam or powder blanket slowly breaks down, faster on hot surfaces
      if (coat[i] > 0) coat[i] *= Math.exp(-dt / (Ts > 100 ? 90 : 900));

      // --- dead fuels exchange moisture with the air
      if (M.deadFuel && T < 60) mo += (D.emc - mo) * Math.min(1, dt / M.timeLag);

      // --- drying and boiling off moisture -> steam (surface first, then core)
      if (mo > 0) {
        if (Cs > 0) {
          // only the water in the skin layer has to go before the surface heats up
          if (Ts > 100 && ws > 0) {
            const water = mo * dry * (Cs / Ctot) * ws;
            const ev = Math.min(water, ((Ts - 100) * Cs) / LV);
            ws = water > 0 ? ws * (1 - ev / water) : 0;
            mo -= ev / dry;
            Ts -= (ev * LV) / Cs;
            steam[fa] += ev;
          } else if (Ts < 60 && ws < 1) ws += (1 - ws) * Math.min(1, dt / 600); // moisture migrates back
        } else if (Ts > 100) {
          const ev = Math.min(mo * dry, ((Ts - 100) * Csurf) / LV);
          mo -= ev / dry;
          Ts -= (ev * LV) / Csurf;
          steam[fa] += ev;
        }
        if (Cs > 0 && T > 100 && mo > 0) {
          const ev = Math.min(mo * dry, ((T - 100) * C) / LV);
          mo -= ev / dry;
          T -= (ev * LV) / C;
          steam[fa] += ev;
        } else if (Ts > Tamb + 3 && Ts <= 100 && ex > 0) {
          const ev = Math.min(mo * dry, mo * dry * 4e-4 * ((Ts - Tamb) / 60) * (1.1 - D.rh) * ex * dt, evapWind * Math.max(0, vapourSat(Ts) - vapAir) * ex * A * dt);
          mo -= ev / dry;
          Ts -= (ev * LV) / Csurf;
          steam[fa] += ev;
        }
        if (mo < 0) mo = 0;
      }
      if (Cs === 0) {
        T = Ts;
        C = dry * (c + mo * CW);
      }

      // --- melting / solidifying (latent heat)
      const mp = M.meltingPoint;
      if (mp !== Infinity) {
        const L = M.latentHeat;
        let me = melt[i];
        if (T > mp && me < 1) {
          if (L <= 0) me = 1;
          else {
            const dm = ((T - mp) * C) / (L * dry);
            if (me + dm >= 1) {
              T = mp + ((me + dm - 1) * L * dry) / C;
              me = 1;
            } else {
              me += dm;
              T = mp;
            }
          }
          if (me >= 1 && !(f & F_LIQUID)) {
            f |= F_LIQUID;
            w.structureDirty = true;
          }
        } else if (T < mp && me > 0) {
          if (L <= 0) me = 0;
          else {
            const dm = ((mp - T) * C) / (L * dry);
            if (me - dm <= 0) {
              T = mp - ((dm - me) * L * dry) / C;
              me = 0;
            } else {
              me -= dm;
              T = mp;
            }
          }
          if (me < 1 && f & F_LIQUID) {
            f &= ~F_LIQUID;
            w.structureDirty = true;
          }
        }
        melt[i] = me;
        if (Cs === 0 || f & F_LIQUID) Ts = T;
      }

      const Thot = Ts > T ? Ts : T;
      // --- thermal shock: glass panes crack and fall out
      if (Thot > M.shatterTemp && !(f & (F_FALLING | F_LIQUID)) && this.rand() < dt * 0.08) {
        f |= F_FALLING;
        w.structureDirty = true;
        this.glassNoise(i);
        // a cracked pane in a hot layer falls out as a whole: the window opens and the fire gets air
        if (Thot > M.shatterTemp + 130) (this.paneOut ??= []).push(i);
      }
      // --- fire resistance breakdown: thin steel buckles, tile binder burns out,
      // calcined plasterboard crumbles: the part breaks away (and may bring
      // what it supports down with it)
      if (Thot > M.failTemp && !(f & (F_FALLING | F_LIQUID | F_ANCHOR | F_BROKEN)) && this.rand() < dt * 0.12 * Math.min(3, 1 + (Thot - M.failTemp) / 100)) {
        f |= F_FALLING | F_BROKEN;
        w.structureDirty = true;
        this.stats.failures = (this.stats.failures ?? 0) + 1;
      }
      // --- soaked plasterboard / ceiling tiles go soft and fall
      if (mo > M.wetFail && !(f & (F_FALLING | F_LIQUID | F_ANCHOR | F_BROKEN)) && this.rand() < dt * 0.1) {
        f |= F_FALLING | F_BROKEN;
        w.structureDirty = true;
      }
      // --- charred branches lose their strength and break off
      if (char[i] > M.charFail && !(f & (F_FALLING | F_LIQUID | F_ANCHOR | F_BROKEN)) && this.rand() < dt * 0.25) {
        f |= F_FALLING | F_BROKEN;
        if (f & 64 && this.isTree(w.owner[i])) f &= ~64;
        w.structureDirty = true;
        this.stats.failures = (this.stats.failures ?? 0) + 1;
      }
      // --- spalling: the moisture in quickly heated concrete turns to steam
      // behind the surface, which bursts off in pieces
      if (M.spalling && ex > 0 && Ts > 250 && mo > 0.01 && Ts - T > 120 && y > 0 && !(f & F_ANCHOR) && this.rand() < dt * 0.0004 * Math.min(3, (Ts - 250) / 150)) {
        this.spallList.push(i);
      }
      // --- paint on walls: discolours, blisters (and smokes), then peels off in flakes
      const pt = w.paint[i];
      if (pt > 1 && Ts > 110 && ex > 0) {
        const dmg = (dt * (Ts - 110) * 255) / 900;
        let np = pt - dmg;
        if (np > 2 && np < 128 && Ts > 220) {
          // blistered paint softens and smokes a little
          const sm = 2e-7 * A * 1e4 * dt;
          smoke[fa] += sm;
          smokeR[fa] += sm * 0.3;
          smokeG[fa] += sm * 0.28;
          smokeB[fa] += sm * 0.25;
        }
        if (np <= 2 || (np < 90 && Ts > 330)) {
          np = 1; // peeled off: the bare wall shows
          this.flakeList.push(i);
        }
        w.paint[i] = np;
      }

      // --- metals / paint / masonry discolour when hot
      // (the hottest the surface has been stays on it: temper colours, scorching; render/heatColor.js)
      const tq = Thot * (1 / TMAX_STEP);
      if (tq > tmax[i]) tmax[i] = tq < 255 ? tq : 255;
      if (Thot > M.oxidizeTemp && char[i] < 1) char[i] = Math.min(1, char[i] + (dt * (Thot - M.oxidizeTemp)) / 4000);

      // --- combustion: driven by the surface temperature
      let q = 0;
      const sf = sfac[i];
      // sealed contents of a tank have no oxygen and cannot burn
      if (comb && fuel[i] > 0 && w.vesselTag[i] >= 0) {
        const fuelMass0 = rho * V * (1 - res);
        // a dry skin can burn on a still-moist core
        const wetOk = Cs > 0 ? ws < 0.2 || mo < M.extinctionMoisture : mo < M.extinctionMoisture;
        // oxygen at the surface: flames weaken below fresh air and die below ~15 % by volume
        // (glowing char, forge charcoal: it burns at its surface as fast as oxygen reaches it,
        // in proportion to the oxygen there, with no flame to blow out below ~15 %)
        const ox = M.glows ? Math.min(1, this.o2Near(fa) / O2_AIR) : oxygenFactor(this.o2Near(fa));
        if (ex > 0 && !(f & F_BURNING) && Ts >= M.ignitionTemp && wetOk && sf > 0.5 && ox > 0.3) {
          f |= F_BURNING;
        }
        if (f & F_BURNING) {
          // quenched, smothered or starved of oxygen: the flame goes out
          if (ex === 0 || Ts < M.ignitionTemp - 120 || !wetOk || (sf < 0.35 && this.rand() < (0.35 - sf) * dt * 3) || (ox < 0.1 && this.rand() < dt * 2)) {
            f &= ~F_BURNING;
          } else {
            // hotter surfaces pyrolyse faster; more exposed faces = more oxygen
            let tf = 0.6 + (Ts - M.ignitionTemp) / 500;
            if (tf > 1.2) tf = 1.2;
            const faces = ex < 3 ? ex : 3;
            let dm =
              M.burnTime > 0
                ? ((fuelMass0 / M.burnTime) * tf * windO2 * dt * faces) / 3 // fine fuel: residence time
                : M.burnRate * A * faces * tf * windO2 * dt; // bulk fuel: regression per surface area
            dm *= sf * ox; // water, foam, powder, and the oxygen left, set how fast it can burn
            // the water in it: what burns must be dried first (moistureDamping: a soaked log's dry
            // skin burned as fast as a dry one's)
            if (mo > M.moisture && !(M.burnTime > 0)) dm *= moistureDamping(mo, M.moisture);
            // forge charcoal: blown air (the bellows through the tuyere: sim/smithy.js) burns it
            // faster and hotter: the forced air's speed through the air cell in front of it
            // (world.forcedAir, m/s, written by what blows: not the fire's own updraught, or a
            // fire would fan itself)
            let blast = 0;
            if (M.draught > 0 && w.forcedAir) {
              blast = w.forcedAir[fa];
              dm *= 1 + M.draught * blast;
            }
            let Hc = M.heatOfCombustion;
            let smokeYield = M.smokeYield;
            let sc = M.smokeColor;
            // only the tip of a wick draws wax; a fixed mass rate per wick (resolution independent)
            if (M.wickIds && !(y + 1 < ny && mat[i + nx] === m)) {
              // A burning wick draws molten wax up and burns that instead.
              const src = this.findWickFuel(x, y, z, M.wickIds);
              if (src >= 0) {
                const S = MATERIALS[mat[src]];
                const srcMass0 = S.density * V * w.dens[src];
                // molten wax feeds the wick fully; solid wax only through the
                // small melt pool at the wick's base (below voxel resolution)
                let feed = 1;
                if (!(flags[src] & F_LIQUID)) {
                  feed = (temp[src] - (S.meltingPoint - 30)) / 30;
                  feed = feed < 0.3 ? 0.3 : feed > 1 ? 1 : feed;
                }
                const want = M.wickRate * dt * feed * sf;
                const take = Math.min(want, fuel[src] * srcMass0);
                fuel[src] -= take / srcMass0;
                if (fuel[src] <= 1e-6) burnouts.push(src);
                Hc = S.heatOfCombustion;
                smokeYield = S.smokeYield;
                sc = S.smokeColor;
                q = (take * Hc) / dt;
                dm *= 0.02; // the wick itself is barely consumed while fed
              }
            }
            dm = Math.min(dm, fuel[i] * fuelMass0);
            fuel[i] -= dm / fuelMass0;
            q += (dm * M.heatOfCombustion) / dt;
            // the water in what burnt (wetter than the material as its rate was measured: moistureDamping)
            // boiled off at the burning surface, its heat the surface's: its steam into the flame. It
            // went with its fuel for nothing, and a soaked plank's lit skin burned on as a dry one's
            const wet = mo - M.moisture;
            if (wet > 0 && dm > 0 && !M.wickIds && !(M.burnTime > 0)) {
              const wq = wet * dm;
              Ts -= (wq * (CW * Math.max(0, 100 - T) + LV)) / Csurf;
              steam[fa] += wq;
            }
            // part of the heat keeps the fuel surface hot (pyrolysis)...
            const selfQ = q * M.selfHeating * dt;
            const cap = blast > 0 ? Math.min(M.maxBlastTemp, M.maxBurnTemp + M.draughtHeat * blast) : M.maxBurnTemp;
            let toAir = q * (1 - M.selfHeating - RAD_FRACTION);
            if (Ts < cap) {
              const room = (cap - Ts) * Csurf;
              if (selfQ <= room) Ts += selfQ / Csurf;
              else {
                Ts = cap;
                toAir += (selfQ - room) / dt;
              }
            } else toAir += selfQ / dt;
            // ...the rest heats the gas above (flames) and radiates. A wick flame
            // sits around the wick, down to the wax surface (that melts the pool).
            const fc = M.wickIds ? (x >> 1) + w.anx * ((y >> 1) + w.any * (z >> 1)) : fa;
            if (M.wickIds && q > 0) {
              // part of a candle flame's heat goes back into the wax around the wick
              const back = q * POOL_FEEDBACK;
              if (this.heatPool(x, y, z, back * dt, M.wickIds)) toAir -= back;
            }
            airQ[fc] += toAir * vr;
            radSrc[fc] += q * RAD_FRACTION * vr;
            if (M.wickIds) this.consumeO2(fc, q, dt);
            else this.consumeO2Near(fc, q, dt);
            // a candle flame stands off the pool: its burning gas starts above the wick tip
            flameAcc[M.wickIds && y + 2 < ny ? (x >> 1) + w.anx * (((y + 2) >> 1) + w.any * (z >> 1)) : fa] += q * vr;
            const sm = (q * dt * smokeYield) / Hc;
            smoke[fc] += sm;
            smokeR[fc] += sm * sc[0];
            smokeG[fc] += sm * sc[1];
            smokeB[fc] += sm * sc[2];
            const ch = 0.35 + 0.65 * (1 - fuel[i]);
            if (char[i] < ch) char[i] = ch;
            if (fuel[i] <= 1e-6) burnouts.push(i);
            if (burning++ % FIRE_SAMPLE === 0) fireSamples.push(x, y, z);
            if (fau) fau.burn(x, y, z, q, m, mo, Ts);
          }
        }
        if (!(f & F_BURNING) && Ts > M.pyrolysisTemp && ex > 0) {
          // Smouldering / pyrolysis: smoke without flame, slow mass loss.
          const s = Math.min(1, (Ts - M.pyrolysisTemp) / Math.max(20, M.ignitionTemp - M.pyrolysisTemp));
          const base = M.burnTime > 0 ? fuelMass0 / M.burnTime / 3 : M.burnRate * A;
          const dm = Math.min(base * ex * 0.04 * s * dt, fuel[i] * fuelMass0);
          fuel[i] -= dm / fuelMass0;
          const sm = dm * Math.min(0.5, M.smokeYield * 6 + 0.05);
          const sc = M.smolderColor;
          smoke[fa] += sm;
          smokeR[fa] += sm * sc[0];
          smokeG[fa] += sm * sc[1];
          smokeB[fa] += sm * sc[2];
          f |= F_SMOLDER;
          if (char[i] < s * 0.4) char[i] = s * 0.4;
          if (fuel[i] <= 1e-6) burnouts.push(i);
        } else f &= ~F_SMOLDER;
      }
      hrr[i] = q * vr;
      hrrTotal += q * vr;

      if (Cs === 0) T = Ts;
      if (cpT !== null) {
        // the step was taken with c at the start's temperature: the same energy through h(T)
        // (not while melting or setting: the latent heat pins it at the melting point)
        const cw = moist[i] * CW;
        if (!(M.meltingPoint !== Infinity && (melt[i] !== me0 || T === M.meltingPoint))) T = cpCorrect(m, temp[i], T, c, cw);
        if (Cs === 0 || f & F_LIQUID) Ts = T;
        else if (Ts !== M.meltingPoint) Ts = cpCorrect(m, skin[i], Ts, c, cw);
      }
      if (T > MAX_TEMP) T = MAX_TEMP;
      else if (T < -60) T = -60;
      if (Ts > MAX_TEMP) Ts = MAX_TEMP;
      else if (Ts < -60) Ts = -60;
      if (Ts > maxT) maxT = Ts;
      if (T > maxT) maxT = T;
      if (f & F_LIQUID) liquids++;
      if (fau && M.conductivity > 15) fau.metal(x, y, z, T - temp[i], m); // (metals tick as they heat and cool)
      temp[i] = T;
      skin[i] = ex > 0 ? Ts : T;
      wetSkin[i] = mo > 0 ? ws : 0;
      moist[i] = mo;
      flags[i] = f;
    }

    for (const i of w.waterList) waterIn[i] = 0;
    w.waterList.length = 0;

    // spalled concrete pieces fly off the wall, peeled paint falls as flakes
    for (const i of spallList) this.spall(i);
    for (const i of this.flakeList) this.flake(i);

    // Burnt-out voxels turn into their residue (char -> ash) or vanish.
    for (const i of burnouts) {
      const m = mat[i];
      if (!m || fuel[i] > 1e-6) continue;
      const M = MATERIALS[m];
      if (M.residueId) {
        const T = Math.max(temp[i], skin[i]);
        const R = MATERIALS[M.residueId];
        // (as much of it as is left: the residue's share of what burnt, at its own density; a cell of
        // grass, 4 kg/m³, leaves a film of ash, not a full cell of it at 150 kg/m³: that held its heat
        // for days, a 1 m cell of it glowing at 1000 °C a minute on, molten-looking, armourRange)
        // (ash; a combustible residue, charcoal, keeps the cell: its embers burn on as before)
        const dens = R.combustible ? undefined : Math.min(1, Math.max(0.004, ((w.dens[i] ?? 1) * M.density * (M.residue ?? 0.1)) / (R.density || 1)));
        w.setVoxel(i, M.residueId, { temp: T, moisture: 0, owner: w.owner[i], variation: 0.15, density: dens });
        w.char[i] = 1;
        if (R.combustible && T >= R.ignitionTemp) w.flags[i] |= F_BURNING;
      } else {
        // the voxel is consumed; its remaining heat goes into the gas
        const mass = M.density * w.dens[i] * V * 0.05;
        airQ[faceAir[i]] += (mass * (enthalpyAt(m, temp[i]) - enthalpyAt(m, Tamb))) / dt;
        w.clearVoxel(i);
      }
    }

    const s = this.stats;
    s.hrr = hrrTotal;
    s.burning = burning;
    s.maxT = maxT === -Infinity ? Tamb : maxT;
    s.liquid = liquids;
  }

  /** Breaking glass is loud: one noise (and sound) per spot and moment. */
  /** The glass connected to voxel i (one pane, up to a few hundred voxels) falls out. */
  /** Is this owner a tree (models/tree.js)? */
  isTree(owner) {
    const w = this.world;
    if (!w.trees?.length) return false;
    if (this._treeOwners?.n !== w.trees.length) this._treeOwners = { n: w.trees.length, set: new Set(w.trees.map((t) => t.owner)) };
    return this._treeOwners.set.has(owner);
  }

  dropPane(i) {
    const w = this.world;
    const { nx, ny, nz, mat, flags } = w;
    const g = mat[i];
    const seen = new Set([i]);
    const q = [i];
    while (q.length && seen.size < 600) {
      const j = q.pop();
      flags[j] |= F_FALLING;
      const x = j % nx;
      const y = ((j / nx) | 0) % ny;
      const z = (j / (nx * ny)) | 0;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const xx = x + dx, yy = y + dy, zz = z + dz;
        if (xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= nz) continue;
        const k = xx + nx * (yy + ny * zz);
        if (mat[k] === g && !seen.has(k) && !(flags[k] & F_LIQUID)) {
          seen.add(k);
          q.push(k);
        }
      }
    }
    w.structureDirty = true;
  }

  /**
   * The takedown from behind (ai/takedown.js): e's knife across h's throat, a hand over his mouth.
   * The wound at the front of his neck (the carotids: sim/anatomy.js), down at once, hardly a sound.
   * e: a man, or you ({ p }).
   */
  takedown(e, h) {
    const w = this.world;
    if (!h || h.dead) return false;
    const P = posed(h).find((x) => x.seg.id === 'neck');
    const c = P ? toWorld(h, [(P.a[0] + P.b[0]) / 2, (P.a[1] + P.b[1]) / 2, (P.a[2] + P.b[2]) / 2 + 0.025]) : [h.p[0], h.p[1] + 1.5, h.p[2]];
    // (drawn across him, from his left to his right)
    const s = Math.sin(h.yaw ?? 0);
    const k = Math.cos(h.yaw ?? 0);
    const dir = [-k, 0, s];
    h.lastHitT = w.time;
    wound(this, h, 'head', 'knife', [c[0] - dir[0] * 0.03, c[1], c[2] - dir[2] * 0.03], dir, { underArmour: true });
    this.ai?.damage(h, Math.max(1000, (h.health ?? 0) + 1));
    h.silenced = true;
    emitSound(w, { pos: c, loudness_dB: 28, kind: 'takedown', source: e?.unit ? e : null });
    w.events.push({ type: 'takedown', pos: c, time: w.time, by: e?.unit ?? 'player' });
    return true;
  }

  glassNoise(i) {
    const w = this.world;
    const p = w.center(...w.coords(i));
    for (const e of w.noises) if (e.kind === 'glass' && w.time - e.time < 0.5 && Math.hypot(e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]) < 1.5) return;
    w.noises.push({ p, loud: 30, time: w.time, kind: 'glass' });
    w.events.push({ type: 'glass', pos: p, time: w.time, name: 'glass' });
    // a shard of it: a man close by who knows the trick takes one to look round corners with (ai/peek.js)
    for (const m of w.enemies) if (!m.dead && !m.mirror && Math.hypot(m.p[0] - p[0], m.p[2] - p[2]) < 4 && knows(m, 'mirrorPeek')) m.mirror = 'shard';
  }

  /** Burst a spalling piece off a concrete surface, away from the wall. */
  spall(i) {
    const w = this.world;
    if (!w.mat[i]) return;
    const [x, y, z] = w.coords(i);
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]];
    for (const d of dirs) {
      const xx = x + d[0];
      const yy = y + d[1];
      const zz = z + d[2];
      if (!w.inBounds(xx, yy, zz) || w.mat[w.idx(xx, yy, zz)]) continue;
      const v = 2 + this.rand() * 4;
      launchVoxel(w, i, [d[0] * v + (this.rand() - 0.5), d[1] * v + this.rand(), d[2] * v + (this.rand() - 0.5)]);
      this.stats.spalls = (this.stats.spalls ?? 0) + 1;
      w.events.push({ type: 'spall', pos: w.center(x, y, z), time: w.time, name: 'concrete' });
      return;
    }
  }

  /** A few flakes of peeled paint drift down (visual only). */
  flake(i) {
    const w = this.world;
    const [x, y, z] = w.coords(i);
    const c = w.center(x, y, z);
    for (let k = 0; k < 3; k++) {
      w.debris.push({
        flake: true,
        p: [c[0] + (this.rand() - 0.5) * w.h, c[1] + (this.rand() - 0.5) * w.h, c[2] + (this.rand() - 0.5) * w.h],
        v: [(this.rand() - 0.5) * 0.4, this.rand() * 0.3, (this.rand() - 0.5) * 0.4],
        mat: w.mat[i], temp: w.temp[i], skin: w.skin[i], fuel: 0, moist: 0, melt: 0, char: 0.6, flags: 0, dens: 0.002, owner: -1,
        tint: [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]], age: 0,
      });
    }
  }

  /** Spread energy E (J) over the exposed wax surface around a wick. */
  heatPool(x, y, z, E, ids) {
    const w = this.world;
    const { nx, ny, nz, mat, expo, temp, skin } = w;
    const V = w.h ** 3;
    const list = this._pool ?? (this._pool = []);
    list.length = 0;
    for (let dy = 0; dy >= -3; dy--) {
      const yy = y + dy;
      if (yy < 0) break;
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          const zz = z + dz;
          if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
          const j = xx + nx * (yy + ny * zz);
          if (mat[j] && ids.includes(mat[j]) && expo[j] > 0) list.push(j);
        }
    }
    if (!list.length) return false;
    const e = E / list.length;
    for (const j of list) {
      const S = MATERIALS[mat[j]];
      const dT = e / (S.density * w.dens[j] * S.specificHeat * V);
      temp[j] += dT;
      skin[j] += dT;
    }
    return true;
  }

  /** Find wax a wick can draw: same level or down to ~2.5 cm below, molten preferred. */
  findWickFuel(x, y, z, ids) {
    const w = this.world;
    const { nx, ny, nz, mat, flags } = w;
    let fallback = -1;
    // (down to ~2.5 cm under the tip whatever the voxel size: at 5 mm, three voxels would
    // leave a thin candle's wick dry as soon as its pool has spilled)
    const reach = Math.max(3, Math.round(0.025 / w.h));
    for (let dy = 0; dy >= -reach; dy--) {
      const yy = y + dy;
      if (yy < 0) break;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const zz = z + dz;
          if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
          const j = xx + nx * (yy + ny * zz);
          const mj = mat[j];
          if (!mj || !ids.includes(mj)) continue;
          if (flags[j] & F_LIQUID) return j;
          if (fallback < 0) fallback = j;
        }
    }
    return fallback;
  }

  // ---------------------------------------------------------------------------
  // Structure: liquids flow, granular ash settles, unsupported parts fall.
  structure(dt) {
    const w = this.world;
    if (w.listDirty) w.rebuildLists();
    let { solids } = w;
    const { nx, ny, nz, mat, flags } = w;
    let n = w.solidCount;
    const nxy = nx * ny;

    if (w.structureDirty && w.time - this.lastStructureCheck > 0.5) {
      this.checkSupport();
      this.lastStructureCheck = w.time;
    }

    // Pieces that broke loose fall under gravity as real fragments (with speed, so
    // their impact counts); a very large collapse still slides down cell by cell.
    // (one look at every solid's flags: most steps nothing falls, flows or trickles, and the
    // second look for what moves is not needed)
    const G = granularOf();
    let anyMove = false;
    // (the movers gathered in the same look at every solid: a second look at all of them for the movers was
    // half of structure()'s time where a pool of water rests, ~2.4 k movers in ~460 k solids; looked again
    // only if the lists are made again below; PLAN3 GC)
    const movers = this.movers;
    const vesselTag = w.vesselTag;
    movers.length = 0;
    const stamp0 = w.listStamp;
    {
      let loose = [];
      for (let k = 0; k < n; k++) {
        const i = solids[k];
        const f = flags[i];
        if (!(f & (F_FALLING | F_LIQUID)) && !G[mat[i]]) continue;
        anyMove = true;
        if (f & F_FALLING && !(f & F_LIQUID) && !G[mat[i]]) loose.push(i);
        if (!(f & F_LIQUID && !(f & F_FALLING) && vesselTag[i] < 0)) movers.push(k);
      }
      // (in a weightless zone a piece knocked loose stays where it is: it floats: sim/gravity.js)
      if (loose.length && w.gravityZones) {
        const g = [0, 0, 0];
        loose = loose.filter((i) => {
          const x = ((i % nx) + 0.5) * w.h, y = ((Math.floor(i / nx) % ny) + 0.5) * w.h, z = (Math.floor(i / nxy) + 0.5) * w.h;
          gravityAt(w, [x, y, z], g);
          if (Math.hypot(g[0], g[1], g[2]) >= 0.5) return true;
          flags[i] &= ~F_FALLING;
          return false;
        });
      }
      // a window's glass knocked loose: its pane breaks by its glass (sim/windows.js), not as voxels
      if (loose.length && w.windowVox?.size) {
        const before = loose.length;
        loose = catchWindowGlass(this, loose);
        if (loose.length !== before) {
          w.rebuildLists();
          solids = w.solids;
          n = w.solidCount;
        }
      }
      // with rigid bodies (physics/simPhysics.js) the pieces fall as bodies: tumbling, landing whole
      if (this.rigid && loose.length) {
        const before = loose.length;
        loose = this.rigid.capture(loose);
        if (loose.length !== before) {
          w.rebuildLists();
          solids = w.solids;
          n = w.solidCount;
        }
      }
      if (loose.length && loose.length <= 2500) {
        for (const i of loose) {
          // broken glass shatters into shards that scatter and settle (they do not
          // land back in the frame as a new pane)
          const glass = MATERIALS[mat[i]].shatterTemp !== Infinity;
          launchVoxel(w, i, glass ? [(this.rand() - 0.5) * 2, 0.5, (this.rand() - 0.5) * 2] : [(this.rand() - 0.5) * 0.3, 0, (this.rand() - 0.5) * 0.3]);
          if (glass && w.debris.length) w.debris[w.debris.length - 1].flake = true;
        }
        w.rebuildLists();
        solids = w.solids;
        n = w.solidCount;
      }
    }

    let rescan = false;
    if (this.paneOut?.length) {
      anyMove = true;
      rescan = true; // (a pane broken or dropped: voxels taken out, the movers' indices looked for again)
      for (const i of this.paneOut) {
        // (a window's pane cracked by the heat: it breaks as its glass does)
        const win = w.windowVox?.get(i);
        if (win) breakPane(this, win[0], win[1], { side: 1, speed: 1 });
        else if (w.mat[i]) this.dropPane(i);
      }
      this.paneOut.length = 0;
    }
    // collect movers (again only if the lists were made again above: their indices changed)
    const seaMask = w.seaMask; // cells that are open sea (water must not leave the hull there)
    if (w.listStamp !== stamp0) rescan = true;
    if (rescan) movers.length = 0;
    for (let k = 0; anyMove && rescan && k < n; k++) {
      const i = solids[k];
      const f = flags[i];
      // (a sealed vessel's contents stay in it: the vessel model holds them, sim/vessels.js; a leak
      // or a burst clears their tag and they run. At coarse voxels a thin tank's shell does not
      // always close round them: a 0.5 m truck's tank is one layer of petrol, no floor under it)
      if (f & F_LIQUID && !(f & F_FALLING) && w.vesselTag[i] < 0) continue;
      if (f & (F_FALLING | F_LIQUID) || G[mat[i]]) movers.push(k);
    }
    if (!movers.length) {
      this.stats.falling = 0;
      return;
    }
    // bottom first so stacked voxels move together
    movers.sort((a, b) => (((solids[a] / nx) | 0) % ny) - (((solids[b] / nx) | 0) % ny));

    let falling = 0;
    let moved = false;
    for (const k of movers) {
      const i = solids[k];
      const m = mat[i];
      if (!m) continue;
      const f = flags[i];
      const x = i % nx;
      const y = ((i - x) / nx) % ny;
      const z = ((i - x) / nx - y) / ny;
      if (y === 0) {
        if (f & F_FALLING) flags[i] &= ~F_FALLING;
        continue;
      }
      const below = i - nx;
      if (!mat[below] && !(seaMask && seaMask[below] && f & F_LIQUID)) {
        w.moveVoxel(i, below);
        solids[k] = below;
        moved = true;
        if (f & F_FALLING) falling++;
        continue;
      }
      if (f & F_FALLING) {
        if (flags[below] & F_FALLING) {
          falling++;
          continue; // wait for the voxel below
        }
        flags[i] &= ~F_FALLING; // landed
        w.structureDirty = true;
        if (!(f & F_LIQUID) && !MATERIALS[m].granular) continue;
      }
      const M = MATERIALS[m];
      const p = Math.min(1, M.fluidity * dt * 20);
      if (this.rand() > p) continue;
      // try to slide diagonally down
      const start = (this.rand() * 4) | 0;
      let done = false;
      for (let t = 0; t < 4 && !done; t++) {
        const d = (start + t) & 3;
        const dx = d === 0 ? 1 : d === 1 ? -1 : 0;
        const dz = d === 2 ? 1 : d === 3 ? -1 : 0;
        const xx = x + dx;
        const zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
        const side = i + dx + nxy * dz;
        if (mat[side] || (seaMask && seaMask[side])) continue; // the sea pushes back: water does not run out below the waterline
        const diag = side - nx;
        if (!mat[diag]) {
          w.moveVoxel(i, diag);
          solids[k] = diag;
          done = true;
        } else if (!M.granular && f & F_LIQUID && (y + 1 < ny && flags[i + nx] & F_LIQUID ? true : this.rand() < (M.fluidity >= 0.95 ? 0.6 : 0.15))) {
          // spread sideways over a surface (pushed by liquid above)
          w.moveVoxel(i, side);
          solids[k] = side;
          done = true;
        }
      }
      if (done) moved = true;
    }
    // (in a running simulation the air's view of the solids at most 5 times a second, thermoStep: a river's water
    // sliding down its race every step redid the whole grid's faces each step, FEAT-235 W3)
    if (moved) {
      if (w.lazyDerived) w.derivedDirty = true;
      else w.updateDerived();
    }
    this.stats.falling = falling;
  }

  /** Flood fill from the ground/anchors through structural voxels (26-connected). */
  checkSupport() {
    const w = this.world;
    const { nx, ny, nz, mat, flags, solids, group } = w;
    const n = w.solidCount;
    if (!this.visit || this.visit.length !== w.N) {
      this.visit = new Uint32Array(w.N);
      this.gen = 0;
    }
    const visit = this.visit;
    const gen = ++this.gen;
    if (!this.queue || this.queue.length < n) this.queue = new Int32Array(n + 1024);
    const queue = this.queue;
    let qh = 0;
    let qt = 0;
    const G = granularOf();
    const structural = (i) => {
      const m = mat[i];
      return m !== 0 && !(flags[i] & (F_LIQUID | F_FALLING)) && !G[m];
    };
    // laid masonry (stone, ashlar, brick: no mortar holds it up from above) cannot hang: it is held
    // from below or beside, never from what is over it; a column whose foot is blown away comes down
    // (a lintel, an arch, a slab are held from the walls beside them)
    const masonry = (MASONRY_MATS ??= new Set(['stone', 'ashlar', 'brick', 'sandstone'].map((nm) => MAT[nm]).filter((v) => v != null)));
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      if (!structural(i)) continue;
      const y = ((i / nx) | 0) % ny;
      if (y === 0 || flags[i] & F_ANCHOR) {
        visit[i] = gen;
        queue[qt++] = i;
      }
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % nx;
      const y = ((i - x) / nx) % ny;
      const z = ((i - x) / nx - y) / ny;
      for (let dz = -1; dz <= 1; dz++) {
        const zz = z + dz;
        if (zz < 0 || zz >= nz) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= ny) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= nx) continue;
            const j = xx + nx * (yy + ny * zz);
            if (visit[j] === gen || !structural(j)) continue;
            if (dy < 0 && masonry.has(mat[j]) && !(flags[j] & F_ANCHOR)) continue;
            // separate panels (ceiling tiles) rest on the grid, not on each other
            const gi = group[i];
            const gj = group[j];
            if (gi && gj && gi !== gj) continue;
            visit[j] = gen;
            queue[qt++] = j;
          }
        }
      }
    }
    let detached = 0;
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      if (visit[i] !== gen && structural(i)) {
        flags[i] |= F_FALLING;
        // a tree's part that comes down (cut through by a blast, burnt through) is no longer
        // drawn as the tree (render/trees.js): its voxels are, as they fall and lie
        if (flags[i] & 64 && this.isTree(w.owner[i])) flags[i] &= ~64;
        detached++;
      }
    }
    w.structureDirty = false;
    return detached;
  }

  /** The fire team's AI (ai/squad.js) on this world: voxel walls for cover, real rounds and grenades. */
  makeSquadAI(unit) {
    const w = this.world;
    const mine = () => w.enemies.filter((e) => e.squad && (e.unit ?? 'Alpha') === unit && !e.dead);
    const squad = w.enemies.filter((e) => e.squad && (e.unit ?? 'Alpha') === unit);
    // the floor they are on (guards may be upstairs): the mean height of the team
    let refT = -1, ref = squad[0].p[1];
    const refY = () => {
      if (refT !== w.time) {
        refT = w.time;
        const al = mine();
        if (al.length) ref = al.reduce((a, e) => a + e.p[1], 0) / al.length;
      }
      return ref;
    };
    const pl = () => (this.ai.player && !this.ai.player.dead ? this.ai.player : null);
    // (ai/sides.js: the squad model's side param, 'red' unless they say otherwise or came in a friendly helicopter)
    const side = sideOf(squad[0]);
    // a soldier of another side (the squads fight each other: blue with you, red against you)
    const foe = (h) => h && h !== pl() && w.enemies.includes(h) && hostile(side, sideOf(h));
    const ai = new SquadAI({
      // what the team has drilled together (ai/squadSkills.js; none: everything)
      squadSkills: squad[0]?.squadSkills ?? null,
      // rock faces a climber can go up (models/climbRock.js; ai/climbAI.js), and a fall off one
      climbRocks: () => w.climbRocks ?? [],
      // a wall's grip (its material, wet: sim/wallMoves.js) and a wall move that failed (down as a body: failWall)
      wallMu: (x, y, z) => wallGrip(this, x, y, z),
      wallFail: (m) => failWall(this, m),
      fallen: (m, h) => {
        if (h > 2) this.ai?.damage(m, (h - 2) * 13);
        bodyLanding(this, m, { height: h });
      },
      // an ambush to lay (the model's Mission: ai/ambush.js)
      ambush: squad[0]?.ambush ?? null,
      // (the world: the command's intel board, ai/intel.js)
      world: w,
      event: (ev) => w.events.push({ ...ev, time: w.time, unit }),
      members: () => w.enemies,
      solid: (x, y, z) => this.ai.solidAt(x, y, z),
      // wire on a wall's top: not climbed over (sim/wire.js)
      wired: (x, z) => !!wiredAt(w, x, z),
      wireAcross: (p, q) => !!wireAcross(w, p, q),
      // (wire cutters: where a way crosses it, a gap cut in it: ai/wireCut.js)
      wireCrossing: (p, q) => wireCrossing(w, p, q),
      cutWire: (at, gap) => cutWire(w, at, gap),
      // trails in the grass (sim/trails.js)
      findTrail: (p, r, o) => findTrail(w, p, r, o),
      followTrail: (p, o) => followTrail(w, p, o),
      // the tracking core (FEAT-338, sim/tracking.js): the signs a man of the team reads, by his skill tree
      findSigns: (m, p, o) => findSigns(this, m, p, o),
      followSigns: (m, p, o) => followSigns(this, m, p, o),
      floor: (x, z, m) => {
        const from = m ? m.p[1] : refY();
        const y = this.ai.floorAt(x, z, from + 1.2);
        return y ?? from;
      },
      // the grid they plan on: round the team and the threat (a big world would be too many cells)
      get bounds() {
        const pts = mine().map((e) => e.p);
        if (ai?.threat) pts.push(ai.threat);
        if (ai?.inv) pts.push(ai.inv.p);
        if (!pts.length) return [0.6, 0.6, w.size[0] - 0.6, w.size[2] - 0.6];
        const pad = 25;
        const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
        return [Math.max(0.6, Math.min(...xs) - pad), Math.max(0.6, Math.min(...zs) - pad), Math.min(w.size[0] - 0.6, Math.max(...xs) + pad), Math.min(w.size[2] - 0.6, Math.max(...zs) + pad)];
      },
      threat: squad[0].threat,
      // guards: the guard AI moves them on their patrol and when they run from fire (ai/enemies.js)
      // (and a man on a rope or a cable: ai/rope.js moves him until he is off it)
      // (afloat in a gravity zone, held in a time zone's stasis: sim/zoneBodies.js, sim/timeZones.js)
      zoneHazard: (p) => !!w.gravityZones && zoneHazard(w, p),
      ownMove: (m) => !!m.guardCtl || !!m.rope || !!m.zoneFloat || (m.timeRate !== undefined && m.timeRate < STILL),
      // at a drop too deep to jump: a rope there, or one lowered by a man who carries one (m.ropes:
      // the squad model's coils), and down it (ai/ropeTeam.js, ai/rope.js); nobody has one: not that way
      rappel: (m, dir) => lowerRope(ai, m, dir),
      // "this way is blocked" (ai/blockedWay.js): a door closed and locked just ahead; a place too
      // hot or smoky to go through (the guard AI's hazard: heat, flames, smoke); loose debris
      // (the doors they walk through: sim/doorWalk.js, ai/squad.js doorOnHisWay; FEAT-456 WP-DOORS2) and their nav grid
      // taking an unlocked shut door for no wall (doorWalk.json squads.passDoors), as the guards' routes do
      doorSim: () => this,
      navSolid: (x, y, z) => {
        const A = this.ai, was = A.passDoors;
        A.passDoors = DOOR_WALK.squads?.passDoors !== false;
        try {
          return A.solidAt(x, y, z);
        } finally {
          A.passDoors = was;
        }
      },
      doorAhead: (p, q) => {
        const k = nearestDoor(w, [q[0], q[1] + 1, q[2]], 1.2);
        const d = k >= 0 ? w.doors[k] : null;
        return d && !d.open && d.locked ? { locked: true, center: d.center } : null;
      },
      hazard: (x, y, z) => this.ai.hazard(x, y, z),
      rubbleAt: (x, y, z) => {
        const i = w.voxelAt?.(x, y + 0.3, z) ?? -1;
        return i >= 0 && !!w.mat[i] && !w.owner?.[i]; // (nobody's: fallen there)
      },
      // the world the rope drill works on (ai/ropeTeam.js: overwatch on a descent, the team rope-down)
      ropeSim: this,
      // what threatens a man (a grenade by him, a rocket, rounds cracking past, a dragon): he rolls out of it (ai/evade.js)
      dangers: (m) => dangers(w, m),
      // you (to a team not on your side): seen through doorways, not through walls or thick smoke;
      // and the soldiers (other teams) and helicopters of every other side (ai/sides.js)
      hostiles: () => squadHostiles(w, side, pl()),
      // their side (ai/retreatRadio.js: who hears their calls, whose orders they take)
      side,
      lineOfSight: (a, b) => this.ai.sees([a[0], a[1] + 1.6, a[2]], [b[0], b[1] + 1.5, b[2]]),
      // from an eye to a point (ai/perception.js: crouched, standing, peeking over a wall or round a corner)
      // (through glass as it is: dirty, misted, a blind down, the light either side: ai/glass.js)
      sightLine: (eye, at) => this.ai.seeLine(eye, at),
      // the mirrors and panes a sight line may bounce off (sim/surveil.js, ai/reflect.js)
      mirrors: () => w.mirrors,
      unit,
      // fog: how far they can see; the dark: night or underground (the sky's light: sim/lights.js);
      // the light at a point (the sky's, indoors less, the fires, lamps, flares, headlights near:
      // ai/perception.js ambientLight) and the lights carried on: each man sees by them, as his
      // eyes or his night vision let him (the dark is no longer a flat 12 m)
      visibility: () => 30 + 600 * (1 - Math.min(1, this.weather?.fog ?? 0)),
      dark: () => isDark(w),
      lightAt: (p) => ambientLight(w, p).level,
      beams: () => beamsIn(w),
      // (not the calls of the wild: a rabbit thumping, a snake hissing, a deer barking, a monkey troop's alarm: ai/perception.js wildCall)
      noises: () => w.noises.filter((n) => !wildCall(n)).map((n) => ({ p: n.p, loud: n.loud, dB: n.dB, time: n.time, kind: n.kind, source: n.source, squad: n.source?.unit ?? (n.kind === 'enemy' && w.enemies.find((e) => e.squad && Math.hypot(e.p[0] - n.p[0], e.p[2] - n.p[2]) < 1)?.unit) })),
      peers: () => this.squads ?? [],
      // the place's age (scene world.era: the 1780s docks): no radio there; a man of that age shouts in his words
      era: () => w.era ?? null,
      radio: (e, text, kind) => {
        if (periodMan(e, w.era ?? null)) {
          const line = periodWords(text, kind);
          if (line) w.events.push({ type: 'shout', pos: [e.p[0], e.p[1] + 1.6, e.p[2]], time: w.time, name: line, voice: voiceOf(e), vs: vocalState(e) });
          return;
        }
        w.events.push({ type: 'radio', pos: [e.p[0], e.p[1] + 1.6, e.p[2]], time: w.time, name: text, kind, voice: voiceOf(e), vs: vocalState(e) });
      },
      fire: (e, target, weapon = 'rifle') => {
        const muzzle = [e.p[0] + Math.sin(e.yaw) * 0.6, e.p[1] + 1.1, e.p[2] + Math.cos(e.yaw) * 0.6];
        const dir = [target[0] - muzzle[0], target[1] - muzzle[1], target[2] - muzzle[2]];
        // (blinded, dizzy, coughing in dust: his aim off by that much, sim/senses.js)
        const err = e.dulled?.aim ?? 0;
        if (err > 0) {
          const L0 = Math.hypot(...dir);
          for (let k = 0; k < 3; k++) dir[k] += (this.rand() - 0.5) * 2 * err * L0;
        }
        // (he knows a round off a steel plate or a wall at a graze goes on and hurts whoever it finds:
        // with his own men near its way off the face, he holds his fire: sim/wounds.js ricochetRisk)
        const friends = w.enemies.filter((o) => o !== e && !o.dead && !hostile(side, sideOf(o)) && Math.abs(o.p[0] - e.p[0]) + Math.abs(o.p[2] - e.p[2]) < 60);
        if (friends.length && ricochetRisk(this, muzzle, dir, friends, { weapon }) > 0.3) {
          e.holdFire = { time: w.time, why: 'ricochet' };
          return;
        }
        // what is fitted to his weapon (ai/attachments.js: a suppressor quieter, a little slower, its flash small)
        const gun = e.weapon === 'secondary' ? e.secArms ?? 'secondary' : e.kit?.primary ?? weapon;
        const fx = e.weapon !== 'secondary' && e.kit?.attach ? attachEffects(gun, e.kit.attach) : null;
        e.flashUntil = w.time + 0.06 * (fx?.flashK ?? 1);
        // his spent case out of the port, a thing in the world (sim/brass.js)
        const L = Math.hypot(...dir) || 1;
        const P = portOf(muzzle, [dir[0] / L, dir[1] / L, dir[2] / L]);
        ejectCase(w, P.port, P.right, GUN[gunKey(gun)]?.case ?? 'c556', { back: P.back, rand: () => this.rand() });
        const opts = { shooter: e, ignore: (o) => !hostile(side, sideOf(o)), player: hostile(side, PLAYER_SIDE) ? pl() : null, weapon, ...(fx?.suppressed ? { suppressed: true, dB: fx.dB, velK: fx.velK } : {}) };
        // the bullet cam on a sniper's shot (cinema/followCam.js; player/walk.js Shift+F7): a visible round, the hitscan when it arrives
        if (w.followSnipers && weapon === 'marksman') {
          const r = spawnCamRound(this, muzzle, dir, opts);
          w.camWanted = r.id;
          return;
        }
        const hit = shoot(this, muzzle, dir, opts);
        if (hit?.player) w.playerHits.push({ zone: hit.zone, time: w.time, from: muzzle, weapon });
      },
      // a magazine out in his reload (ai/soldier.js manage: ai/weaponState.js phases): it drops at his side and lies there
      magDrop: (e, gun, rounds = 0) => {
        const s = Math.sin(e.yaw ?? 0), c = Math.cos(e.yaw ?? 0);
        dropMag(w, [e.p[0] + s * 0.3 + c * 0.1, e.p[1] + (e.crawling ? 0.3 : 1.0), e.p[2] + c * 0.3 - s * 0.1], [s * 0.3, -0.5, c * 0.3], gun, rounds, { rand: () => this.rand(), yaw: e.yaw });
      },
      grenade: (e, from, vel) => this.throwGrenade(from, vel, 8e5, 2.5),
      // a wire at a door (ai/retreat.js): drawn while it is there (render/markers.js w.traps); its
      // charge set off: the blast (sim/explosions.js: debris, fire, the men near it hurt), the
      // shockwave through the floor (sim/impact.js: people near staggered, knocked down), fragments into you
      trap: (t) => (w.traps ??= []).push(t),
      explode: (p, E, o = {}) => {
        explode(this, p, E, { name: o.name ?? 'charge' });
        shockwave(this, w, p, E, 4.5);
        const P = pl();
        const d = P ? Math.hypot(P.p[0] - p[0], P.p[1] - p[1], P.p[2] - p[2]) : Infinity;
        if (d < 6) for (let i = 0; i < (d < 2 ? 3 : d < 4 ? 2 : 1); i++) w.playerHits.push({ zone: i ? 'torso' : 'legs', time: w.time, from: p.slice(), weapon: 'fragment' });
      },
      // landing from a drop, a vault, a roll: the force and its sound (sim/impact.js)
      landing: (e, o) => bodyLanding(this, e, o),
      // a blow, a throw (rig/objects.js ACT_IMPACTS; sim/impact.js): impact(sim, { ... })
      impact: (o) => impact(this, o),
      flashbang: (e, from, vel) => w.projectiles.push({ type: 'flash', p: from.slice(), v: vel.slice(), fuse: 1.5, by: e.unit, resting: false }),
      // a tear-gas or smoke canister (sim/gas.js)
      canister: (e, kind, from, vel) => throwCanister(w, kind, from, vel, e),
      // smoke to screen something (a man down being dragged clear: ai/casualty.js): thrown by e onto `at`
      smoke: (e, at) => {
        if ((e.smokes ?? 1) <= 0) return false;
        e.smokes = (e.smokes ?? 1) - 1;
        const from = [e.p[0], e.p[1] + 1.6, e.p[2]];
        const d = Math.hypot(at[0] - from[0], at[2] - from[2]);
        const T = Math.max(0.9, Math.min(1.6, d / 12));
        throwCanister(w, 'smoke', from, [(at[0] - from[0]) / T, (at[1] - from[1] + 4.905 * T * T) / T, (at[2] - from[2]) / T], e);
        return true;
      },
      // the knife: into you (the torso, or the neck over the collar of your gear)
      // (or into a soldier of another side)
      stab: (e, h) => {
        // (a shard of glass for a blade: short, brittle, cutting his own hand bare: sim/glassHurt.js)
        if (e.blade === 'shard') return void shardStab(this, e, h, { skill: e.skill === 'veteran' ? 1.15 : 1 });
        // (the sound of it: the blade going in)
        const hp = h?.p ?? (h === pl() ? h.p : null);
        if (hp) w.events.push({ type: 'impact', pos: [hp[0], hp[1] + 1.2, hp[2]], materials: ['steel', 'flesh'], energy: 25, mass: 0.3, speed: 4, radius: 0.002, size: 0.3, sizeA: 0.05, time: w.time, kind: 'stab' });
        // (the knife through the cloth between them, and his clothes where it goes in: sim/clothCut.js)
        if (hp && (w.lines?.length || h.looks?.cloth)) bladeStroke(this, e, 'stab', { blade: e.blade === 'shard' ? 'shard' : 'knife', target: h === pl() ? null : h, wear: h !== pl() });
        if (h === pl()) w.playerHits.push({ zone: simRandom() < 0.3 ? 'head' : 'torso', time: w.time, from: [e.p[0], e.p[1] + 1.3, e.p[2]], weapon: 'knife' });
        else if (foe(h)) {
          h.lastHitT = w.time;
          // the blade goes in where it meets him, along the line from the man who holds it: a
          // wound there (sim/anatomy.js), bleeding from where it went in (sim/physiology.js)
          // (where the plates are not: the belly under the carrier, or the neck)
          const neck = simRandom() < 0.3;
          const at = bladeAt(e, h, neck ? 'neck' : 'abdomen');
          wound(this, h, neck ? 'head' : 'torso', 'knife', at.p, at.dir, { underArmour: true });
          this.ai.damage(h, 25);
        }
      },
      // a bolt, an arrow, or a dagger, a hand axe, a spear thrown at h (ai/soldier.js swordFight; PLAN3 EV): the one
      // projectile of the formations' missiles (sim/formations.js loose), led a little on a moving man
      loose: (e, h, kind = 'arrow') => {
        if (!h?.p) return false;
        // (an archer's arrow from his string's nock at full draw, under his jaw on the aim: ai/archery.js, WP-BOW3)
        const from = kind === 'arrow' && e.kit?.primary === 'bow' ? nockWorld(e) : [e.p[0], e.p[1] + 1.45, e.p[2]];
        const spread = { elite: 0.25, veteran: 0.4, regular: 0.6, recruit: 0.9 }[e.skill] ?? 0.6;
        const to = [h.p[0] + (simRandom() - 0.5) * spread, h.p[1] + 1.2 + (simRandom() - 0.5) * spread * 0.6, h.p[2] + (simRandom() - 0.5) * spread];
        looseMissile(this, e, from, to, { kind });
        w.events.push({ type: 'swing', pos: from, blade: kind === 'bolt' || kind === 'arrow' ? 'spear' : kind === 'handAxe' ? 'machete' : kind === 'dagger' || kind === 'shuriken' ? 'knife' : 'spear', move: 'throw', speed: 12, time: w.time, voice: voiceOf(e) });
        return true;
      },
      // a ninja's dart blown at h (ai/soldier.js, FEAT-239: the puff of his blowpipe, sim/acts.js puffDart): at his chest
      blowDart: (e, h) => (h?.p ? !!puffDart(this, e, [h.p[0], h.p[1] + 1.25, h.p[2]], h) : false),
      // a stone thrown to land at `at` (a diversion: ai/military): heard where it lands
      stone: (e, at) => {
        const from = [e.p[0], e.p[1] + 1.6, e.p[2]];
        const d = Math.hypot(at[0] - from[0], at[2] - from[2]);
        const T = Math.max(0.6, Math.min(1.6, d / 14));
        this.throwStone(from, [(at[0] - from[0]) / T, (at[1] - from[1] + 4.905 * T * T) / T, (at[2] - from[2]) / T], e);
        return true;
      },
      // the takedown from behind (ai/takedown.js; the simulation does it: Simulation.takedown)
      takedown: (e, h) => (foe(h) ? this.takedown(e, h) : false),
      // a blade swung (ai/soldier.js swordFight, knifeFight): its whoosh through the air, at its fastest
      // when it lands (audio/blades.js swingWhoosh: the Strouhal band, the dipole's power by its speed)
      swing: (e, move, hitIn = 0.4) => {
        const kind = e.blade === 'shard' ? 'knife' : PRIMARY_KIT[e.kit?.primary]?.sword ?? 'knife';
        const power = { elite: 1.15, veteran: 1.05, regular: 1, recruit: 0.9 }[e.skill] ?? 1;
        const s = Math.sin(e.yaw ?? 0), c = Math.cos(e.yaw ?? 0);
        const v = edgeSpeed(kind, move, power);
        const W = swingWhoosh({ blade: kind, move, speed: v });
        w.events.push({ type: 'swing', pos: [e.p[0] + s * 0.7, e.p[1] + 1.3, e.p[2] + c * 0.7], blade: kind, move, speed: v, delay: Math.max(0, hitIn - W.rise), time: w.time, voice: voiceOf(e), vs: vocalState(e) });
      },
      // a sword (ai/soldier.js swordFight): a cut where armour is not (the neck, an arm, a leg), a
      // thrust into the body (plates may turn it); a man with a sword who has learnt to parry may
      // turn it aside (ai/skills.js kendo)
      // cloth hanging in a man's way (sim/clothCut.js): what he does about it, the share of his pace he keeps
      clothAhead: (m, dt, sp) => (w.lines?.length ? clothAhead(this, m, dt, { speed: sp }) : 1),
      // a thin wall across a man's way (plasterboard, a pane: FEAT-363, sim/crush.js): is one there, his shove at it by the
      // one failure rule, the share of his pace he keeps just after
      sheetAhead: (m, dir, reach) => sheetAhead(w, m.p, dir, reach),
      barge: (m, dir, sp) => bargeBlocked(this, m, dir, sp),
      bargeSlowK: (m) => (m.bargeSlow ? bargeSlowK(m, w.time) : 1),
      slash: (e, h, move) => {
        const kind = PRIMARY_KIT[e.kit?.primary]?.sword ?? 'longsword';
        const hp = h?.p;
        if (!hp) return;
        // (the blade's stroke through whatever cloth hangs in its way: a curtain, a banner, a tent's wall, and the clothes of
        // the man it lands on: sim/clothCut.js; PLAN3 EX)
        if (w.lines?.length || h.looks?.cloth) bladeStroke(this, e, move === 'thrust' ? 'thrust' : 'cut', { blade: kind, target: h === pl() ? null : h, wear: h !== pl() });
        // (his shield in the way of a blow he sees coming: ai/agentKit.js shieldStrike, PLAN3 EV; a second blade in his
        // other hand, learnt (dualWield), parries more often)
        const reactK = Math.max(0, 1 - (EXPERIENCE[h.skill]?.react ?? 1));
        const shielded = h !== pl() && h.shield?.kind && !h.slashAt && !!shieldStrike(h, move === 'thrust' ? 'torso' : 'armL', kind, [hp[0] - e.p[0], 0, hp[2] - e.p[2]], { melee: true, rand: simRandom, skillK: 0.8 + reactK });
        const parried = !shielded && h !== pl() && !!PRIMARY_KIT[h.kit?.primary]?.sword && knows(h, 'parry') && !h.slashAt && simRandom() < 0.3 + 0.3 * reactK + (h.offhand && knows(h, 'dualWield') ? 0.15 : 0);
        // the sound of it by what the edge meets (audio/blades.js): blade on blade rings and scrapes in
        // the bind, on plate it clangs, on lamellar it clacks, into a shield it knocks, into flesh it thuds
        const power = { elite: 1.15, veteran: 1.05, regular: 1, recruit: 0.9 }[e.skill] ?? 1;
        const target = shielded ? 'shield' : targetOf(h === pl() ? null : h, move, parried);
        if (shielded) {
          w.events.push({ type: 'impact', pos: [hp[0], hp[1] + 1.25, hp[2]], ...bladeHit({ blade: kind, target: 'shield', move, speed: edgeSpeed(kind, move, power) * 0.8 }), time: w.time, kind: 'block', target: 'shield' });
          w.events.push({ type: 'shieldBlock', pos: [hp[0], hp[1] + 1.25, hp[2]], time: w.time, name: h.shield.kind });
          return;
        }
        const hit = bladeHit({ blade: kind, target, move, speed: edgeSpeed(kind, move, power) * (target === 'blade' ? 0.6 : 0.8), other: PRIMARY_KIT[h.kit?.primary]?.sword });
        w.events.push({ type: 'impact', pos: [hp[0], hp[1] + (parried ? 1.3 : 1.2), hp[2]], ...hit, time: w.time, kind: parried ? 'parry' : 'slash', target });
        if (parried) {
          w.events.push({ type: 'parry', pos: [hp[0], hp[1] + 1.3, hp[2]], time: w.time });
          return;
        }
        // (the plate turns the point: a clang, then what gets through between the plates is a wound as before)
        if (target !== 'flesh') w.events.push({ type: 'impact', pos: [hp[0], hp[1] + 1.15, hp[2]], ...bladeHit({ blade: kind, target: 'flesh', move, speed: edgeSpeed(kind, move, power) * 0.3 }), delay: 0.03, time: w.time, kind: 'slash', target: 'flesh' });
        if (h === pl()) {
          w.playerHits.push({ zone: move === 'thrust' ? 'torso' : simRandom() < 0.3 ? 'head' : 'legs', time: w.time, from: [e.p[0], e.p[1] + 1.3, e.p[2]], weapon: 'knife' });
          return;
        }
        if (!foe(h)) return;
        h.lastHitT = w.time;
        const seg = move === 'thrust' ? (simRandom() < 0.5 ? 'abdomen' : 'chest') : ['neck', 'upperArmL', 'upperArmR', 'foreArmR', 'thighL', 'thighR'][Math.floor(simRandom() * 6)];
        const at = bladeAt(e, h, seg);
        // (a cut goes where the plates are not; a thrust into the body meets them)
        // (his layers meet a cut where they cover him: mail, plate pieces; a two-handed weapon held in one hand, his
        // other arm paralysed, strikes weaker: ai/agentKit.js limbEffects)
        const oneK = e.limbs && !e.limbs.twoHands && HAND_WEAPONS[e.kit?.primary]?.hands === 2 ? 0.6 : 1;
        const res = wound(this, h, SEGMENT[seg].zone, kind, at.p, at.dir, { underArmour: move !== 'thrust', noShield: true, dmgK: oneK });
        // a cut through a limb or the neck may take it off (sim/bodyHarm.js: by the blade and the bone)
        if (move !== 'thrust' && !res?.stopped) trySever(this, h, seg, kind, at.dir, { power: { elite: 1.3, veteran: 1.15, regular: 1, recruit: 0.85 }[e.skill] ?? 1 });
      },
      // hand-to-hand (ai/melee.js): a punch, a kick or a throw into you
      melee: (e, h, res) => {
        // (the sound of it: a fist, a foot, a body thrown down)
        if (res.hit && h?.p) w.events.push({ type: 'impact', pos: [h.p[0], h.p[1] + (res.zone === 'head' ? 1.6 : res.zone === 'legs' ? 0.6 : 1.2), h.p[2]], materials: ['flesh', 'flesh'], energy: res.blocked ? 40 : 120, mass: 1.5, speed: 7, radius: 0.04, size: 0.4, time: w.time, kind: 'blow' });
        // a bruise where it landed (a split brow on the head: it bleeds a little): sim/anatomy.js
        if (res.hit && h?.p && foe(h)) {
          const at = bladeAt(e, h, res.zone === 'head' ? 'head' : res.zone === 'legs' ? 'thighL' : 'chest');
          const rec = anatomyRecord(h, res.zone === 'legs' ? 'legL' : res.zone, 'fist', at.p, at.dir);
          if (rec) (h.woundList ??= []).push({ ...rec, t: w.time, ...(res.zone === 'head' && !res.blocked ? { bleed: 0.05, vessels: [] } : {}) });
        }
        if (h === pl()) w.playerHits.push({ zone: res.zone === 'legs' ? 'legs' : res.zone, time: w.time, from: [e.p[0], e.p[1] + 1.3, e.p[2]], weapon: 'fist', melee: res.kind, down: res.down });
        else if (foe(h) && res.hit) {
          // a soldier of another side: the damage through the guard AI (his death), the daze and the fall
          if (res.dmg) this.ai.damage(h, res.dmg);
          applyMelee(h, { ...res, dmg: 0 }, w.time, e, { flight: true }); // (thrown: as a body, sim/thrown.js)
        }
      },
      // close combat beyond the blow (ai/closeCombat.js; sim/closeCombat.js landClose): a disarm, a kick,
      // a takedown, a pin, a counter, on you or a soldier of another side
      close: (e, h, res) => {
        if (h !== pl() && !foe(h)) return;
        landClose(this, e, h, res);
        if (res.pin) w.ccPins = true;
      },
      // a weapon lying near him (sim/closeCombat.js): to pick up, or kick away
      looseNear: (e, r = 3) => nearestLoose(w, e.p, r),
      takeLoose: (e, it) => takeLoose(w, it),
      kickLoose: (e, it, dir) => kickLoose(w, it, dir, 5),
      // (a man of a time before radio, a knight in the arena: no fire team's drill calls, "moving!", "frag out!": ai/comms.js periodShout)
      shout: (e, text) => {
        const line = periodMan(e, w.era ?? null) ? periodShout(text) : text;
        if (line) w.events.push({ type: 'shout', pos: [e.p[0], e.p[1] + 1.6, e.p[2]], time: w.time, name: line, voice: voiceOf(e), vs: vocalState(e) });
      },
      now: () => w.time,
      // a way to another floor (stairs): the guard AI's 3D paths over floors and stairs (ai/enemies.js)
      path3d: (a, b) => this.ai.path(a, b, 6000),
      // raised places with a view up stairs (a deck: library/models/deck.json), only where the world has
      // any: a rifleman climbs one to look round, the gunner takes one as overwatch; without
      // them (every other scene) the host has no lookouts and routes stay on the team's floor
      get lookouts() {
        return w.lookouts?.length ? () => w.lookouts : undefined;
      },
      // under a roof (a building: worth clearing floor by floor), not out on a hillside
      indoors: (p) => {
        for (let y = p[1] + 2.2; y < p[1] + 8; y += w.h) if (this.ai.solidAt(p[0], y, p[2])) return true;
        return false;
      },
      // the water (ai/swim.js): they wade the shallows, swim the deep, ditch gear or drown under a load
      water: (x, z, y) => this.ai.waterAt(x, z, y),
      // water too fast and deep to wade (sim/wading.js): not crossed
      unsafeWater: (x, z, y) => !safeToWade(w, x, z, y),
      drown: (e, hp) => this.ai.damage(e, hp),
      log: (e, text) => w.events.push({ type: 'log', pos: [e.p[0], e.p[1] + 1.6, e.p[2]], time: w.time, name: text }),
      // their footsteps and gear rattle (ai/perception.js stepNoise): heard by the other side, on the ground under them
      sound: (n) => emitSound(w, n),
      // the boards under them (sim/boards.js): a creak, heard by the other side and in the mix
      creak: (p, surface, o) => stepOnBoard(w, p, surface, o),
      surface: (p) => {
        const sn = w.snow, j = sn ? sn.cell(p[0], p[2]) : -1;
        return j >= 0 && sn.depth[j] > 0.05 ? 'snow' : groundMaterial(w, p);
      },
      // the flame gun: burning fuel along a 2-7 m stream; it lights what it reaches
      flame: (e, target) => {
        const d = [target[0] - e.p[0], target[2] - e.p[2]], l = Math.hypot(...d) || 1;
        for (let r = 2; r <= Math.min(7, l + 0.5); r += 1) {
          const p = [e.p[0] + (d[0] / l) * r, e.p[1] + 1.1 - r * 0.08, e.p[2] + (d[1] / l) * r];
          const a = this.airCellAt(...p);
          if (a >= 0) w.flameAcc[a] += 50000;
          if (r >= l - 1) this.ignite(p, 0.6);
        }
      },
    });
    return ai;
  }

  // ---------------------------------------------------------------------------
  // Interaction tools

  /** The squad AI of a unit (a fire team or a guard team), or null. */
  squadFor(unit) {
    return this.squadMap?.get(unit ?? 'Alpha') ?? null;
  }

  /** The first fire team's AI (or null). */
  get squadAI() {
    return this.squads?.[0] ?? null;
  }

  /** Throw a hand grenade (energy in J; ~0.18 kg of explosive ≈ 0.8 MJ). */
  /** A stone thrown from p with velocity v (a diversion: where it lands it is heard); by: who threw it. */
  throwStone(from, vel, by = null) {
    this.world.projectiles.push({ type: 'stone', p: from.slice(), v: vel.slice(), resting: false, by });
  }

  /** A tear-gas or smoke canister thrown from p with velocity v (you: the walk-through). */
  /** What the spells work through (ai/magic.js). */
  magicHost() {
    const sim = this;
    return (this._magicHost ??= {
      world: this.world,
      solid: (x, y, z) => {
        const w = this.world;
        const i = w.voxelAt(x, y, z);
        return i >= 0 && w.mat[i] !== 0;
      },
      ignite: (p, r) => this.ignite(p, r),
      // (the live weather settings: the weather spells change them, ai/weatherMagic.js)
      // (in the browser the settings the panels show, sim.weatherSettings: the sim's weather is made
      // from them, and made again when a spell changes them, sim.onWeatherChange: src/main.js)
      weather: () => this.weatherSettings?.() ?? this.weather,
      weatherChanged: () => this.onWeatherChange?.(),
      casters: () => [...this.world.enemies.filter((e) => e.focus != null), ...(this.playerMage ? [this.playerMage] : [])],
      // (read live: rigid bodies are enabled after this host may first be built, at a scene's
      // start in createSimulation; the book spells need it, ai/bookMagic.js)
      get rigid() { return sim.rigid ?? null; },
      // (you: an invisibility on yourself or your circle, ai/magic.js castInvisibility)
      player: () => this.ai?.player ?? null,
      playerMage: () => this.playerMage ?? null,
      // (one caught in a wall made fluid when it is broken: sim/passThrough.js; you: your own damage, player/walk.js)
      hurt: (b, hp) => (b === this.ai?.player ? (this.world.playerHits ??= []).push({ zone: 'torso', time: this.world.time, weapon: 'crush', dmgK: hp / 30 }) : applyHarm(this, b, hp)),
    });
  }
  /** A spell cast by m (a man of the world, or the player's mage: player/walk.js): ai/magic.js. */
  castSpell(m, spell, o = {}) {
    return castSpell(this.magicHost(), m, spell, o);
  }
  /** Telekinesis: the body nearest his aim (in range), taken hold of; or what he holds thrown. */
  telekinesis(m, throwSpeed = 14) {
    if (m.tk) return { ok: true, thrown: !!release(m, { throw: throwSpeed }) };
    const bodies = this.rigid?.physics?.bodies ?? [];
    const e = [m.p[0], m.p[1] + 1.5, m.p[2]];
    const d = m.aimDir ?? [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
    let best = null, bs = Infinity;
    for (const b of bodies) {
      if (!b.invMass || b.userData?.vehicle) continue;
      const v = [b.pos[0] - e[0], b.pos[1] - e[1], b.pos[2] - e[2]];
      const t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
      if (t < 0.5 || t > 12) continue;
      const off = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
      if (off < 1 + 0.1 * t && off < bs) (best = b), (bs = off);
    }
    // (a man in the way, nearer his aim, for one who has learnt it: him: ai/telekinesis.js grabPerson)
    let man = null, ms = Infinity;
    for (const q of this.world.enemies) {
      if (q === m || q.dead || !q.p) continue;
      const v = [q.p[0] - e[0], q.p[1] + 1 - e[1], q.p[2] - e[2]];
      const t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
      if (t < 0.5 || t > 12) continue;
      const off = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
      if (off < 0.8 + 0.08 * t && off < ms) (man = q), (ms = off);
    }
    if (man && ms < bs && grabPerson(m, man, { now: this.world.time }).ok) return { ok: true, person: man };
    if (!best) return { ok: false, why: 'nothing loose there to take hold of' };
    return grab(m, best);
  }

  throwCanister(kind, from, vel) {
    throwCanister(this.world, kind, from, vel, null);
  }

  throwGrenade(from, vel, energy = 8e5, fuse = 2.5) {
    this.world.projectiles.push({ p: from.slice(), v: vel.slice(), fuse, energy, resting: false });
  }

  /** A fire arrow from p with velocity v (m/s). */
  shootArrow(from, vel) {
    this.world.projectiles.push({ type: 'arrow', p: from.slice(), v: vel.slice(), resting: false });
    emitSound(this.world, { pos: from, loudness_dB: LOUDNESS.bow, kind: 'bow', source: this.ai?.player ?? null });
  }

  /** A rocket: motor for a few seconds, explodes on impact (energy J). */
  fireRocket(from, vel, energy = 1.5e6) {
    this.world.projectiles.push({ type: 'rocket', p: from.slice(), v: vel.slice(), resting: false, energy, burn: 3 });
    emitSound(this.world, { pos: from, loudness_dB: LOUDNESS.rocket, kind: 'rocket' });
  }

  /** A hand-held fire torch: a burning jet that follows the aim point while held. */
  holdTorch(p, power, radius) {
    const w = this.world;
    let ht = this.handTorch;
    if (!ht || !w.heaters.includes(ht)) {
      ht = this.handTorch = { pos: p.slice(), power, radius, height: radius * 3, on: true, temporary: true, jet: true, label: 'torch' };
      w.heaters.push(ht);
    }
    ht.pos = [p[0], p[1] - radius, p[2]];
    ht.power = power;
    ht.radius = radius;
    ht.height = radius * 3;
    ht.until = w.time + 0.4; // goes out shortly after you let go
  }

  /** Light everything combustible within `radius` metres of a point (a match / lighter). */
  ignite(p, radius, materials = null, dryOnly = false) {
    const w = this.world;
    this.quiet = false; // (the heat steps at their full rate again from the next)
    let count = 0;
    this.forSphere(p, radius, (i) => {
      const M = MATERIALS[w.mat[i]];
      // a battery's cells (asked for by name): a fault in them, an internal short: thermal runaway (sim/batteries.js)
      if (M.runaway && materials?.includes(w.mat[i])) {
        w.crack[i] = Math.max(w.crack[i], 0.6);
        count++;
        return;
      }
      if (!M.combustible) return;
      if (materials && !materials.includes(w.mat[i])) return;
      // (a spark, an ember: it catches only on fuel dry enough to burn)
      if (dryOnly && w.moist[i] > M.extinctionMoisture * 0.8) return;
      w.moist[i] = Math.min(w.moist[i], M.extinctionMoisture * 0.3);
      // a flame heats the surface; the core only warms (and must not melt)
      w.temp[i] = M.burnTime > 0 ? Math.max(w.temp[i], M.ignitionTemp + 150) : Math.max(w.temp[i], Math.min(M.ignitionTemp, M.meltingPoint - 10) * 0.6);
      w.skin[i] = Math.max(w.skin[i], M.ignitionTemp + 150);
      // (a thin sheet: all skin, one temperature (solidPassB: skinShare 0), the flame heats it through;
      // lit only on its surface it would cool back to its core's 180 °C at once and go out)
      if (M.burnTime === 0 && !skinShare(M, w.flags[i], Math.max(1, w.expo[i]), w.dens[i], w.h)) w.temp[i] = Math.max(w.temp[i], Math.min(w.skin[i], M.meltingPoint - 10));
      w.flags[i] |= F_BURNING;
      count++;
    });
    // (and the furniture's bodies: sim/furniture.js)
    if (w.furniture?.length && w.furnitureReady) count += igniteFurniture(this, p, radius, materials);
    return count;
  }

  /** A blow torch / burner held at a point for `duration` seconds. */
  addTorch(p, power, duration, radius) {
    const w = this.world;
    const ht = { pos: [p[0], p[1] - radius, p[2]], power, radius, height: radius * 3, on: true, until: w.time + duration, temporary: true };
    w.heaters.push(ht);
    return ht;
  }

  /** Douse with water: cools, wets and extinguishes. */
  douse(p, radius, litres = 5) {
    const w = this.world;
    const cells = [];
    this.forSphere(p, radius, (i) => cells.push(i));
    if (!cells.length) return 0;
    const V = w.h ** 3;
    const perVoxel = litres / cells.length;
    for (const i of cells) {
      const M = MATERIALS[w.mat[i]];
      const dry = M.density * w.dens[i] * V;
      let water = perVoxel * (M.waterReach ?? 1);
      if (w.temp[i] > 100) {
        // the heat it has above 100 °C (its own c(T): materials.js) boils what it can
        const m = w.mat[i];
        const need = (dry * (enthalpyAt(m, w.temp[i]) - enthalpyAt(m, 100))) / (CW * 85 + LV);
        const used = Math.min(water, need);
        w.temp[i] = heatTo(m, w.temp[i], -(used * (CW * 85 + LV)) / dry);
        w.skin[i] = Math.min(w.skin[i], w.temp[i]);
        water -= used;
        const [x, y, z] = w.coords(i);
        w.steam[w.airIndexOfVoxel(x, Math.min(w.ny - 1, y + 1), z)] += used;
      }
      w.moist[i] = Math.min(M.maxMoisture, w.moist[i] + water / dry);
      w.flags[i] &= ~(F_BURNING | F_SMOLDER);
    }
    // cool the air too
    const ah = w.ah;
    const r = radius * 1.5;
    for (let az = 0; az < w.anz; az++)
      for (let ay = 0; ay < w.any; ay++)
        for (let ax = 0; ax < w.anx; ax++) {
          const dx = (ax + 0.5) * ah - p[0];
          const dy = (ay + 0.5) * ah - p[1];
          const dz = (az + 0.5) * ah - p[2];
          if (dx * dx + dy * dy + dz * dz < r * r) {
            const a = w.airIdx(ax, ay, az);
            w.airT[a] = Math.min(w.airT[a], 100);
          }
        }
    return cells.length;
  }

  /** Something about now that heats or stirs the air whatever the last heat step found (step: no quiet rate then). */
  heatAbout() {
    const w = this.world;
    return w.heaters.some((h) => h.on) || w.projectiles.length > 0 || w.debris.length > 0 || (w.furnitureHot?.length ?? 0) > 0 || w.leaks.length > 0 || !!this.spray || !!(w.vacuum && w.decompressing);
  }

  forSphere(p, radius, fn) {
    const w = this.world;
    const h = w.h;
    const r = Math.max(radius, h * 0.75);
    const x0 = Math.max(0, Math.floor((p[0] - r) / h));
    const x1 = Math.min(w.nx - 1, Math.floor((p[0] + r) / h));
    const y0 = Math.max(0, Math.floor((p[1] - r) / h));
    const y1 = Math.min(w.ny - 1, Math.floor((p[1] + r) / h));
    const z0 = Math.max(0, Math.floor((p[2] - r) / h));
    const z1 = Math.min(w.nz - 1, Math.floor((p[2] + r) / h));
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = w.idx(x, y, z);
          if (!w.mat[i]) continue;
          const dx = (x + 0.5) * h - p[0];
          const dy = (y + 0.5) * h - p[1];
          const dz = (z + 0.5) * h - p[2];
          if (dx * dx + dy * dy + dz * dz <= r * r) fn(i);
        }
  }

  /** Human readable state of one voxel (inspect tool). */
  describe(i) {
    const w = this.world;
    const m = w.mat[i];
    if (!m) return null;
    const M = MATERIALS[m];
    const f = w.flags[i];
    const state = [];
    if (f & F_BURNING) state.push('burning');
    if (f & F_SMOLDER) state.push('smouldering');
    if (f & F_LIQUID) state.push('molten');
    else if (w.melt[i] > 0) state.push(`melting ${(w.melt[i] * 100).toFixed(0)}%`);
    if (f & F_FALLING) state.push('falling');
    if (!state.length) state.push('solid');
    return {
      material: M.label,
      temperature: w.temp[i],
      surface: w.skin[i],
      fuel: M.combustible ? w.fuel[i] : null,
      moisture: w.moist[i],
      heatRelease: w.hrr[i],
      state: state.join(', '),
      owner: w.owner[i],
    };
  }
}

/** What rain on the solids reads and writes (rainColumn, rainVoxel), the world's fields at hand. */
function rainFields(w) {
  const S = solidFields(w, w.ambient);
  const { nx, ny, waterIn, waterList, fuel, dens, moist, wetSkin, runoff, runoffY, mat } = w;
  return { w, S, nx, ny, h3: w.h ** 3, waterIn, waterList, fuel, dens, moist, wetSkin, runoff, runoffY: runoffY ?? null, mat };
}

/**
 * Rain (per kg) down column x, z from its top: each surface it meets intercepts part of it
 * (Simulation.applyWater), till less than 3 % of it is left.
 */
function rainColumn(R, x, z, top, per) {
  const { nx, ny, mat } = R;
  const c = x + nx * z;
  let water = per;
  for (let y = top; y >= 0 && water > per * 0.03; y--) {
    const i = x + nx * (y + ny * z);
    const m = mat[i];
    if (!m) continue;
    const M = MATERIALS[m];
    // a roof, a wall top, a car body shed the rain (it does not soak through
    // into the house); foliage, grass and loose fuel let part of it through
    const intercept = y === 0 || M.burnTime === 0 ? 1 : 0.45;
    const take = water * intercept;
    rainVoxel(R, i, take, c, y);
    water -= take;
  }
}

/** Rain on voxel i (m kg this step; c its column, y its height): Simulation.rainOn. */
function rainVoxel(R, i, m, c, y) {
  const { waterIn } = R;
  if (waterIn[i] > 0 || !solidAtRestIn(R.S, i)) {
    // (Simulation.addWater)
    if (!waterIn[i]) R.waterList.push(i);
    waterIn[i] += m;
    return;
  }
  const M = MATERIALS[R.mat[i]];
  const rest = m * (M.waterReach ?? 1);
  if (!(rest > 0)) return;
  const massFrac = M.combustible ? M.residue + (1 - M.residue) * R.fuel[i] : 1;
  const dry = M.density * R.dens[i] * R.h3 * (massFrac > 0.05 ? massFrac : 0.05);
  const moist = R.moist;
  const mo = moist[i];
  const take = Math.min(rest, Math.max(0, (M.maxMoisture - mo) * dry));
  moist[i] = mo + take / dry;
  if (moist[i] > 0) R.wetSkin[i] = 1;
  if (rest - take > 0 && !groundRunoff(R.w, i, c, rest - take)) {
    R.runoff[c] += rest - take;
    (R.runoffY ??= R.w.runoffY ??= new Int16Array(R.nx * R.w.nz))[c] = y;
  }
}

/**
 * Water running off voxel i (the top of column c, kg) onto the open ground: the rain water's field
 * (sim/rainPuddles.js) has it, so it does not stand as voxels there too. While it rains the field
 * has its own rain (true: gone); else (a hose, a sprinkler, the snow melting) it is put into the
 * field. False: not the field's ground (no field, a roof, water).
 */
function groundRunoff(w, i, c, kg) {
  const P = w.puddles;
  // (off what is drawn by its own mesh, its voxels hidden under it: a parked car's roof, bonnet and boot
  // shed it onto the ground under it; it stood on them as squares of water at their height, out round
  // the car's shaped body: the hailstorm's blue-grey sheets, PLAN3 DS)
  if (w.flags[i] & F_HIDDEN) {
    if (P && P.top[c] >= 0 && !P.sink[c] && !(w.flags[P.top[c]] & F_HIDDEN) && !(w.rainingNow > 0)) P.depth[c] += kg / (1000 * P.h * P.h);
    return true;
  }
  if (!P || P.top[c] !== i || P.sink[c]) return false;
  if (!(w.rainingNow > 0)) P.depth[c] += kg / (1000 * P.h * P.h);
  return true;
}
