/**
 * A drone camp in the world (the props of the Military camp page, src/editor/camp/stage.js, as objects of
 * the voxel world): a ring of HESCO bastions (earth-filled wire baskets) with a gate, the command
 * tent with the drone operations desk (a monitor per drone and the tactical map), two tents for
 * the crews, launch pads with quadcopters parked on them, a radio mast, jammers (electronic
 * warfare: they cut GNSS or the radio link round them), floodlights on poles and the power panel
 * where the cables from the solar park and the wind turbine come in.
 *
 * It runs on its grid (`grid`, sim/power.js): the operations (monitors, radios, chargers) take
 * `opsLoad`, the floodlights `lightsLoad` at night. Short of power the lights go out first, then
 * the monitors go dark (render/campPower.js).
 *
 * The bastions and tents are library objects (FEAT-200, WP-E: CAMP_FILES, made by git e0001b44:scripts/makeCampFiles.mjs): a HESCO
 * cell (its mesh cage, liner and fill) and the command and crew frame tents (canvas on an aluminium frame, guy ropes).
 * The camp lays them out by its parameters (the ring round its radius, the gap at its gate) as a file of its layout kept
 * in memory (campFile: models/buildingFile.js registerLayoutFile); their voxels the pieces' (the earth fill, anchored;
 * the canvas at its thickness, fabric: it burns, a blast tears it), hidden, and drawn over by render/villageDrawing.js
 * (its kind 'camp': one instanced draw a piece's part, each copy tied to its voxels). So are its small pieces (the
 * user's "yes" of 2026-12-23): the operations desk and its rack, the launch pads, the mast's foot (and the mast's
 * voxels), the jammers' cases, the power panel, the floodlights' poles and the sandbags by the gate, each its file
 * (props/military/*) laid where campSpots says. The small things that light up or move (screens, drones, lamp heads,
 * antennas, the mast's lattice) are drawn by render/campPower.js.
 */
import { buildingPrims, buildingRig, registerLayoutFile, hasBuildingFile, CAMP_FILES } from './buildingFile.js';
import { layoutPoint } from '../rig/rigLayout.js';

const [BASTION, COMMAND_TENT, CREW_TENT, DESK, PAD, JAMMER, PANEL, MAST_FOOT, LAMP_POLE, SANDBAGS] = CAMP_FILES;
/** A bastion's cell along the ring (m: its cage's width, the cells sharing their walls). */
const CELL = 1.1;

/** Where the gate is: its compass bearing (°; 90: east, +x) as the angle in x-z (0 = +x). */
const gateAngle = (gate) => {
  const g = (gate * Math.PI) / 180;
  return Math.atan2(-Math.cos(g), Math.sin(g));
};

/** Where the camp's small things stand (m, the camp's frame; by its radius, gate, drones and jammers). */
export function campSpots(R, gate, drones = 4, jammers = 2) {
  const gateDir = gateAngle(gate);
  // the launch pads: east of the tents, inside the ring
  const padSpots = [[5.2, -5.4], [7.2, -2.6], [5.2, 5.4], [7.2, 2.6], [3, -7.2], [3, 7.2], [-1, -7.6], [-1, 7.6]];
  const pads = padSpots.slice(0, Math.max(drones, 2)).filter(([x, z]) => Math.hypot(x, z) < R - 1.2);
  return {
    // the operations desk across the command tent, the screens on it facing east
    desk: [2.6, 0, 0],
    pads,
    mast: [-6.8, 0, 1.6],
    jammers: [[-6.6, -1.8], [-7.6, -0.4], [-6.2, 3.9], [-5.6, -3.4]].slice(0, jammers).map(([x, z], k) => ({ p: [x, 0, z], kind: k % 2 ? 'comms' : 'gnss' })),
    // where the cables come in (between the crews' tents)
    panel: [-4.2, 0, 1.4],
    // floodlights on poles (the two by the crews' tents east of them)
    lamps: [[0.8, -R + 1.6], [0.8, R - 1.6], [R - 2.2, 0.2], [-R + 1.8, -2.6]].map(([x, z]) => [x, 5.2, z]),
    // sandbags by the gate
    sandbags: [Math.cos(gateDir) * (R - 1.6), 0, Math.sin(gateDir) * (R - 1.6) - 0.8],
  };
}

/** The camp's layout (its parts: the pieces laid by the ring's radius, the gate's bearing, its drones and jammers). */
export function campLayout(R, gate, drones = 4, jammers = 2) {
  const gateDir = gateAngle(gate);
  const mid = (id) => {
    const S = buildingRig(id)?.shape;
    return S ? [0, 1, 2].map((a) => (S.min[a] + S.max[a]) / 2) : [0, 0.68, 0];
  };
  const parts = [];
  // the bastion ring: a cell each CELL round it, turned to face out; a gap of ~4.4 m for the gate
  const m = mid(BASTION);
  const n = Math.round((2 * Math.PI * R) / CELL);
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    const off = Math.abs(Math.atan2(Math.sin(t - gateDir), Math.cos(t - gateDir)));
    if (off < 2.2 / R) continue;
    parts.push({ object: BASTION, inst: 'bastion', at: [Math.cos(t) * R, m[1], Math.sin(t) * R], rot: [0, (-t * 180) / Math.PI, 0], name: `bastion ${k + 1}` });
  }
  // the command tent: its ridge along x, open to the east (the gate's side as made); the desk inside
  const c = mid(COMMAND_TENT);
  parts.push({ object: COMMAND_TENT, inst: 'commandTent', at: [1.6 + c[0], c[1], c[2]], rot: [0, 0, 0], name: 'command tent' });
  // the crews' tents: west of it, their ridges round the ring (clear of the bastions, the mast and the jammers)
  const w = mid(CREW_TENT);
  for (const s of [-1, 1]) {
    const phi = s * (120 * Math.PI) / 180, r = 5.4;
    const yaw = -(phi + Math.PI / 2);
    parts.push({ object: CREW_TENT, inst: 'crewTent', at: [r * Math.cos(phi) + w[0], w[1], r * Math.sin(phi) + w[2]], rot: [0, (yaw * 180) / Math.PI, 0], name: `crew tent ${s < 0 ? 'north' : 'south'}` });
  }
  // the small pieces, each its file where campSpots puts it (unturned, as the camp's boxes were): its maker's origin
  // (its layout's point `origin`, in its file's frame: git e0001b44:scripts/makeCampFiles.mjs) at the spot
  const S = campSpots(R, gate, drones, jammers);
  const put = (object, inst, [x, y, z], name) => {
    const q = mid(object), E = buildingRig(object), o = (E && layoutPoint(E, 'origin')?.position) ?? [0, 0, 0];
    parts.push({ object, inst, at: [x + q[0] - o[0], y + q[1] - o[1], z + q[2] - o[2]], rot: [0, 0, 0], name });
  };
  put(DESK, 'desk', S.desk, 'operations desk');
  S.pads.forEach(([x, z], k) => put(PAD, 'pad', [x, 0, z], `launch pad ${k + 1}`));
  put(MAST_FOOT, 'mast', S.mast, 'radio mast');
  S.jammers.forEach((j, k) => put(JAMMER, 'jammer', j.p, `jammer ${k + 1}`));
  put(PANEL, 'panel', S.panel, 'power panel');
  S.lamps.forEach(([x, , z], k) => put(LAMP_POLE, 'lampPole', [x, 0, z], `floodlight ${k + 1}`));
  put(SANDBAGS, 'sandbags', S.sandbags, 'sandbags');
  return { parts };
}

/** The camp's layout file for a radius, a gate, its drones and jammers (kept in memory, made once each): its id. */
export function campFile(R, gate, drones = 4, jammers = 2) {
  const id = `props/military/drone-camp@${+R}/${+gate}/${+drones}/${+jammers}`;
  if (!hasBuildingFile(id)) registerLayoutFile(id, campLayout(+R, +gate, +drones, +jammers), { name: 'Drone camp (its pieces laid out)' });
  return id;
}

export default {
  label: 'Drone camp (tents, ops desk, launch pads, mast, jammers)',
  params: {
    radius: { value: 9, min: 5, max: 16, step: 0.5, label: 'Bastion ring radius (m)' },
    gate: { value: 90, min: 0, max: 359, step: 5, label: 'Gate faces (compass °; 90: east, +x)' },
    drones: { value: 4, min: 0, max: 8, step: 1, label: 'Drones on launch pads' },
    monitors: { value: 6, min: 1, max: 9, step: 1, label: 'Monitors on the ops desk' },
    jammers: { value: 2, min: 0, max: 4, step: 1, label: 'Jammers' },
    opsLoad: { value: 1.6, min: 0.1, max: 20, step: 0.1, label: 'Operations load (kW: monitors, radios, chargers)' },
    lightsLoad: { value: 1.2, min: 0, max: 10, step: 0.1, label: 'Floodlights (kW, at night)' },
    grid: { value: 'camp', label: 'Grid it runs on' },
    tentMoisture: { value: 0.08, min: 0.02, max: 1, step: 0.01, label: 'Tent canvas moisture (kg/kg)' },
  },
  build(p, { h }) {
    const R = p.radius;
    const prims = [];
    // every piece of it (bastions, tents, desk, pads, mast's foot, jammers, panel, poles, sandbags): their files laid by
    // the camp's layout (their voxels hidden: render/villageDrawing.js draws them), the tents' canvas as wet as it says
    const file = campFile(R, p.gate, p.drones, p.jammers);
    const laid = buildingPrims(file, h);
    if (!laid) console.warn(`droneCamp: its pieces are not read (${CAMP_FILES.join(', ')}: models/buildingFile.js loadBuildingFiles)`);
    for (const q of laid ?? []) prims.push(q.material === 'fabric' ? { ...q, moisture: p.tentMoisture } : q);
    const { desk, pads, mast, jammers, panel, lamps } = campSpots(R, p.gate, p.drones, p.jammers);
    return {
      prims,
      loads: [{ grid: p.grid, ops: p.opsLoad * 1000, lights: p.lightsLoad * 1000, p: desk.slice(), label: 'drone camp' }],
      props: [
        {
          type: 'droneCamp',
          p: [0, 0, 0],
          grid: p.grid,
          desk,
          monitors: p.monitors,
          pads: pads.map(([x, z]) => [x, 0.12, z]),
          drones: p.drones,
          mast,
          jammers,
          lamps,
          panel,
          ring: R,
        },
        // (its bastions and tents drawn over their voxels: render/villageDrawing.js, kind 'camp')
        { type: 'village', kind: 'camp', params: { file, camp: [R, p.gate, p.drones, p.jammers], ctx: {} }, p: [0, 0, 0] },
      ],
    };
  },
};
