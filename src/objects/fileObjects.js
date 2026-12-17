/**
 * The 📦 objects whose files are their source (FEAT-200): no code builds them any more. Each was baked from the
 * code that built it (FEAT-177, objects/bakedObjects.js …) and that code deleted; the file in the project library
 * (public/library/objects/<id>/: entry.json, its main .glb, its levels) is what the user edits and what the world
 * draws (render/objectFiles.js). A recipe of objects/codeObjects.js says so with `file: true`: objects/examples.js
 * reads it from its folder instead of building it, and scripts/codeObjects.mjs checks it instead of making it again.
 *
 *   readObjectFiles(id)          → { entry, files: [{ name, data }] } (node: from public/; a browser: next to the page):
 *                                its whole folder, for objects/examples.js to copy into a library
 *
 * The check is objects/fileCheck.js checkObjectFiles' (scripts/codeObjects.mjs --check runs it on every object no
 * code makes); what the world draws is read by render/fileModels.js (render/objectFiles.js draws it rigged).
 */
import { objectPath, resolveObjectId } from './libraryIds.js';
/**
 * The recipes of the objects whose files are their source, by domain (objects/codeObjects.js lists them with the
 * others): { id, file: true, rig (its rig file), notes } — the rest (name, tags, category, kind, weight, pieces, rig, levels) is the file's.
 */
export const FILE_OBJECT_RECIPES = [
  // the vehicles and aircraft (PLAN3 GX)
  { id: 'vehicles/air/jet-detailed', file: true, rig: 'jet', notes: 'The fighter jet the world flies, its file its source (FEAT-200): drawn by render/jetMesh.js and moved by its rig file (public/examples/rigs/jet.rig.json). Fuselage, canopy on its hinge, wings with their flaps on theirs, tail, fins, engine, gear and eight rockets on their rails as pieces; its levels of detail.' },
  { id: 'vehicles/military/rocket-truck', file: true, rig: 'rocket-truck', notes: 'The rocket launcher truck the world drives, its file its source (FEAT-200): drawn by rig/rocketTruckMesh.js and moved by its rig file (public/examples/rigs/rocket-truck.rig.json). Truck, the turntable and the pod’s cradle on their pivots, six tubes, six wheels on theirs; its levels of detail.' },
  { id: 'vehicles/military/tank', file: true, rig: 'tank', notes: 'The main battle tank the world drives, its file its source (FEAT-200): drawn by rig/tankMesh.js and moved by its rig file (public/examples/rigs/tank.rig.json; its hatches parts.rig.json, its crew vehicle.rig.json tankEnter). Hull, turret and gun on their pivots, seven road wheels, a sprocket and an idler a side on theirs, the track; hit zones for the hull, tracks, turret and gun; its levels of detail.' },
  { id: 'vehicles/air/helicopter-detailed', file: true, rig: 'heliMesh', notes: 'The helicopter the world flies, its file its source (FEAT-200): drawn by render/heliMesh.js and moved by its rig file (public/examples/rigs/heli.rig.json, heliMesh). Fuselage (its panels’ texture and bump kept in the file), glass, engines, skids; the main rotor, its four blades and the tail rotor on their pivots, the boom on its own, the sliding doors on theirs; the stub and torn end the boom leaves; its levels of detail.' },
  { id: 'vehicles/air/helicopter', file: true, notes: 'A plain helicopter, its file its source (FEAT-200): fuselage, glass, tail, skids, its main and tail rotors on pivots, and hit zones.' },
  { id: 'vehicles/siege/catapult', file: true, notes: 'The catapult, its file its source (FEAT-200): frame, its wheels and its throwing arm (bucket and rope) on their pivots, and hit zones.' },
  { id: 'vehicles/air/jet', file: true, notes: 'A plain fighter jet, its file its source (FEAT-200): fuselage, canopy, wings, tail and exhaust, its rudder on a pivot, and hit zones; the vehicles’ rig events use it (public/examples/rigs/vehicles.rig.json).' },
  { id: 'vehicles/road/car', file: true, rig: 'vehicle', notes: 'The plain car, its file its source (FEAT-200): body, doors, trunk (lid and box), glass and each wheel its rim, tyre and spring as pieces (their physics: rigid, soft, spring); its four wheels on pivots (each its rim and tyre); hit zones. Its rig events (public/examples/rigs/vehicle.rig.json): enter the car (F), drive and leave.' },
  { id: 'vehicles/road/plain-car', file: true, rig: 'car', notes: 'The plain car the world drives (and its jeep, truck and cart: one file, sized by its rig), its file its source (FEAT-200): drawn by rig/vehicleMeshes.js buildCarMesh and sized and moved by its rig file (public/examples/rigs/car.rig.json). Body, glasshouse and roof, seats, fuel tank, bumpers and lights as pieces (a crash tears the bumpers and headlights off); the doors and the four wheels (a spin in a steer) on their pivots; the roof gun (MG or HMG) and the electric pack shown by its parameters; its levels of detail.' },
  { id: 'vehicles/road/luxury-suv', file: true, rig: 'suv', notes: 'The luxury SUV the world drives (models/suv.js: per-wheel dynamics, its parts dented, sprung open and torn off), its file its source (FEAT-200): drawn by rig/suvMesh.js and moved by its rig file (public/examples/rigs/suv.rig.json). Its lofted body, glasshouse and trim, the mirrors, headlights, tail lights and bumpers as pieces; the four doors, the bonnet and the tailgate on their hinges, the four wheels (a spin in a steer, the calliper on the steer) on theirs; what comes off drawn from its pieces; its levels of detail.' },
  { id: 'vehicles/road/sedan', file: true, rig: 'shaped-cars', notes: 'The shaped sedan the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, sedan). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/suv', file: true, rig: 'shaped-cars', notes: 'The shaped SUV the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, suv). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/van', file: true, rig: 'shaped-cars', notes: 'The shaped van the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, van). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/truck', file: true, rig: 'shaped-cars', notes: 'The shaped truck the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, truck). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/long-truck', file: true, rig: 'shaped-cars', notes: 'The shaped long truck the world drives (a truck of 10 m or more: its front arch reaches behind its cab, sim/carShape.js shapeFor), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each long truck\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, truckLong). Its lofted cab and cargo box (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim, the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  // (with the vehicles: the train's station)
  { id: 'buildings/station', file: true, notes: 'The train station, its file its source (FEAT-200), 75 m long: platforms, paving, station building with glazing and roofs, canopies, footbridge over the ballast and benches; its doors on hinge pivots.' },
  // the ships and the sea (PLAN3 GW)
  { id: 'vehicles/military/torpedo', file: true, notes: 'The torpedo the submarines fire and rack, its file its source (FEAT-200): drawn by render/submarine.js (faceted, instanced, every torpedo running or racked). Its body (the warhead’s ogive, the tail cone) and its fins, 7.2 m; warhead, body and motor hit zones; it floats.' },
  { id: 'ships/parts/ship-gun', file: true, notes: 'The frigate’s 18-pounder on its carriage, its file its source (FEAT-200): render/frigate.js draws every gun of both frigates from it (the barrel about its trunnions, the 8-pounders scaled; the carriage red, its trucks oak). The barrel elevates on its pivot.' },
  { id: 'ships/parts/bower-anchor', file: true, notes: 'The frigate’s bower anchor, its file its source (FEAT-200): shank, arms and palms of iron, its oak stock banded; render/frigate.js draws both of each frigate’s from it, hung from its ring (its pivot).' },
  { id: 'ships/parts/capstan', file: true, notes: 'The frigate’s capstan, its file its source (FEAT-200): drum with its whelps and the cable’s turns, head and hoops, bars shipped, the pawls and their rim; render/frigate.js draws it, the drum, head and bars turning on its pivot.' },
  { id: 'ships/parts/port-lid', file: true, notes: 'A gun deck port’s lid, its file its source (FEAT-200): ochre outside, red inside, its hinges; render/frigate.js draws every one of both frigates from it, swung on its hinge (its pivot, at its head).' },
  { id: 'ships/parts/ship-wheel', file: true, notes: 'The frigate’s double wheel on its drum with its stands, its file its source (FEAT-200): render/frigate.js draws it, the wheel turning on its pivot.' },
  { id: 'ships/parts/rudder', file: true, notes: 'The frigate’s rudder (copper under the waterline) and its tiller, its file its source (FEAT-200): render/frigate.js draws it turning about its stock (its pivot).' },
  { id: 'ships/parts/gun-deck-lantern', file: true, notes: 'A lantern of the frigate’s gun deck, its file its source (FEAT-200): its iron frame and its glass; render/frigate.js hangs one under each of her beams that has one.' },
  { id: 'ships/parts/stern-lantern', file: true, notes: 'The frigate’s stern lantern, its file its source (FEAT-200): gilt, six-sided, a dome and a finial, its glass, its iron bracket; render/frigate.js draws the three on her taffrail from it (the quarters’ smaller), the bracket laid to each.' },
  { id: 'ships/parts/figurehead', file: true, notes: 'The frigate’s figurehead, a crowned lion rampant in gilt, its file its source (FEAT-200): render/frigateHull.js sets it on the knee of the head (its mount), a part of her hull (it chars and burns with her).' },
  { id: 'ships/boats/rowboat', file: true, notes: 'A rowing boat, its file its source (FEAT-200): baked from the hull it floats by (sim/buoyancy.js rowBoatHull, 4.3 × 1.45 m): hull, deck, thwarts and oars, the oars on a pivot; it floats.' },
  { id: 'ships/boats/motorboat', file: true, notes: 'A motor boat, its file its source (FEAT-200): the same hull, 5.6 m, with its cabin, windscreen and outboard on a steering pivot; it floats.' },
  { id: 'ships/boats/sailing-dinghy', file: true, notes: 'A sailing dinghy, its file its source (FEAT-200): the same hull, 4.6 m: mast, boom and its cloth sail (the wind), the rudder on a pivot; it floats.' },
  { id: 'ships/boats/canoe', file: true, notes: 'A canoe, its file its source (FEAT-200): the same hull long and narrow, two paddles on a pivot; it floats.' },
  { id: 'ships/parts/oar', file: true, notes: 'A rowing boat’s oar, its file its source (FEAT-200): its shaft and blade about the rowlock (its pivot) and its dip; render/rowBoatMesh.js draws every boat’s oars with it, out in the rowlocks and laid along the thwarts (stretched to the boat).' },
  { id: 'ships/parts/rowlock', file: true, notes: 'A rowlock, its file its source (FEAT-200): render/rowBoatMesh.js sets two on the gunwale by the middle thwart.' },
  { id: 'ships/parts/outboard-motor', file: true, notes: 'An outboard motor, its file its source (FEAT-200): its head, shaft, handle and propeller, tilting on the transom, steering and the propeller spinning on their pivots; render/rowBoatMesh.js stretches its shaft to the boat’s transom.' },
  { id: 'ships/parts/canoe-paddle', file: true, notes: 'A canoe’s paddle, its file its source (FEAT-200): from the paddler’s grip (its pivot); render/rowBoatMesh.js sweeps it.' },
  { id: 'ships/parts/dinghy-spars', file: true, notes: 'A sailing dinghy’s mast, boom and tiller, their file their source (FEAT-200): the boom on its gooseneck, the tiller at the rudder head (their pivots); render/rowBoatMesh.js sizes the mast and boom to its rig, the sail between them its own (it fills and flogs).' },
  { id: 'ships/boats/launch', file: true, notes: 'The frigate’s launch on the booms, its file its source (FEAT-200): its shell black outside with an ochre strake, oiled inside, its transom, thwarts and oars; render/frigateHull.js sets it on its chocks (its mount), its regions parts of her hull.' },
  { id: 'ships/ships/submarine', file: true, notes: 'The submarine the world sails, her file her source (FEAT-200): hull, casing and sail, her bow and stern planes, rudder, screws and hatches on their pivots. render/submarine.js draws her moving parts from it (each about its pivot; the fins ahead of the stern planes from a stern plane\'s foil); her hull, with the holes torpedoes and shells make in it, her inside and her crew are still drawn by that code.' },
].map((R) => ({ ...R, file: true }));

const BASE = 'library/objects/';
const isNode = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;

/** An object's folder read: its entry and the files it lists. */
export async function readObjectFiles(id) {
  const get = async (name) => {
    if (isNode) {
      const { readFile } = await import('node:fs/promises');
      return new Uint8Array(await readFile(new URL(`../../public/${BASE}${objectPath(resolveObjectId(id))}/${encodeURIComponent(name)}`, import.meta.url)));
    }
    const r = await fetch(`${BASE}${objectPath(resolveObjectId(id))}/${encodeURIComponent(name)}`);
    if (!r.ok) throw new Error(`${id}/${name}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const entry = JSON.parse(new TextDecoder().decode(await get('entry.json')));
  const names = (entry.files ?? []).map((f) => f.name);
  const files = [];
  for (const name of names) files.push({ name, data: await get(name) });
  return { entry, files };
}
