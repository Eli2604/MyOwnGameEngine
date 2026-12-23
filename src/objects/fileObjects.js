/**
 * The 📦 objects whose files are their source (FEAT-200): no code builds them any more. Each was baked from the
 * code that built it (FEAT-177, objects/bakedObjects.js …) and that code deleted; the file in the project library
 * (public/library/objects/<id>/: entry.json, its main .glb, its levels) is what the user edits and what the world
 * draws (render/objectFiles.js). A recipe of objects/codeObjects.js says so with `file: true`: objects/examples.js
 * reads it from its folder instead of building it, and scripts/codeObjects.mjs checks it instead of making it again.
 *
 *   readObjectFiles(id)          → { entry, files: [{ name, data }] } (node: from public/; a browser: next to the page):
 *                                its whole folder, for objects/examples.js to copy into a library
 *   readObjectDesign(id)         → { entry, mesh }: its mesh as the Objects module edits it (objects/design.js' form,
 *                                its regions named: objects/library.js loadDesign), where code once built it (the tests)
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
  { id: 'vehicles/rail/train-car', file: true, notes: 'The single car (a cab at either end, the pantograph on its roof): a car of the Port city railway’s electric multiple unit (render/railTrain.js buildTrain draws the train from its car files and the door leaf), its file its source (FEAT-200): the body (its windows and doorways cut out, the stripe, the roof and its air-conditioning units, the bogies and the equipment between them), its inside (piece Inside: the floor, lining, seats, poles, screens; it throws no shadow) and its doors shut (piece Doors shut, hidden while a door is open: then each leaf is vehicles/rail/train-door); its looks the railway’s textured materials (render/pbr.js).' },
  { id: 'vehicles/rail/train-car-body', file: true, notes: 'The body of a car of the Port city railway’s train (render/railTrain.js puts each car together from it, a cab and the pantograph), its file its source (FEAT-200): the body with its windows and doorways, the roof, the bogies and the equipment between them, its inside (the floor, lining, seats, poles, screens: no shadow), its ends to the next car (Gangway A at +x, B at −x: hidden where a cab is), its air-conditioning units (Roof units: hidden on the pantograph’s car), the traction motors (Motors: a powered car’s) and its doors shut (hidden while a door is open).' },
  { id: 'vehicles/rail/train-cab', file: true, notes: 'A cab end of the train (render/railTrain.js: at a car’s front, turned round at its back), its file its source (FEAT-200): the nose, the windscreen, the lights, the coupler and the plough, the cab’s side windows, the driver’s desk, seat and the partition behind him (Cab inside: no shadow).' },
  { id: 'vehicles/rail/train-pantograph', file: true, notes: 'The train’s pantograph (render/railTrain.js: on its car’s roof, raised to the contact wire), its file its source (FEAT-200): its insulators, frame, arms and head, and the air-conditioning units of its car either side of it.' },
  { id: 'vehicles/rail/train-door', file: true, notes: 'A sliding plug door leaf of the train (render/railTrain.js), its file its source (FEAT-200): in its own frame (its closing edge at x = 0, its foot at y = 0), mirrored for the other leaf of a doorway and for the other side; drawn while a door of its car is open.' },
  { id: 'vehicles/siege/catapult', file: true, notes: 'The catapult, its file its source (FEAT-200): frame, its wheels and its throwing arm (bucket and rope) on their pivots, and hit zones.' },
  { id: 'vehicles/siege/catapult-arm', file: true, notes: 'The catapult’s throwing arm as the world draws it (render/catapult.js), its file its source (FEAT-200): the oak beam, the iron cup at its end and the axle, made for an arm of 4 m (the axle at the origin, the arm up +y): each catapult’s beam fitted to its length and its cup moved to its end.' },
  { id: 'vehicles/siege/catapult-bolt', file: true, notes: 'The catapult’s fire bolt (render/catapult.js: in the cup, in the pile, in the loader’s hands), its file its source (FEAT-200): its oak shaft, its iron head and the tow behind it (its own material, lit and burning with the shot).' },
  { id: 'vehicles/siege/catapult-torch', file: true, notes: 'The torch the catapult’s torch man carries (render/catapult.js), its file its source (FEAT-200): its handle; its flame the fire’s glow.' },
  { id: 'vehicles/siege/catapult-frame', file: true, notes: 'The catapult’s frame as the world draws it over its hidden voxels (render/catapult.js; render/voxelShell.js), its file its source (FEAT-200): oak beams and wheels, uprights, the padded crossbar and the windlass; where its voxels burn or are blown away the file gives way to them.' },
  { id: 'vehicles/air/spaceship', file: true, notes: 'The spaceship as the world draws her over her hidden voxels (render/spaceship.js, render/voxelShell.js), its file its source (FEAT-200): made on the 0.2 m voxels her place makes of her, her boxes exact; her hull, bulkheads, windows, fittings, engines and dish (her doors are render/doors.js’s).' },
  { id: 'vehicles/air/drone', file: true, notes: 'The drone camp’s quadcopter (render/campPower.js CampDrawing draws one on each pad), its file its source (FEAT-200): body, arms and skids, its four rotors on pivots and its status light (piece Light, switched with the camp’s power).' },
  { id: 'vehicles/air/drone-fpv', file: true, notes: 'The operator’s small FPV quadcopter (operator/rig.js: taken out of his pack and flown), its file its source (FEAT-200): its body, arms, motors, camera and skids, its four props on their pivots (spun in flight).' },
  { id: 'props/fpv-goggles', file: true, notes: 'The operator’s FPV goggles (operator/rig.js, worn while he flies the drone), its file its source (FEAT-200): in the head’s frame, over his glasses, the strap round his helmet.' },
  { id: 'props/drone-controller', file: true, notes: 'The operator’s drone controller (operator/rig.js, held in front of his chest while he flies), its file its source (FEAT-200): its case, sticks and antenna.' },
  { id: 'vehicles/air/jet', file: true, notes: 'A plain fighter jet, its file its source (FEAT-200): fuselage, canopy, wings, tail and exhaust, its rudder on a pivot, and hit zones; the vehicles’ rig events use it (public/examples/rigs/vehicles.rig.json).' },
  { id: 'vehicles/road/car', file: true, rig: 'vehicle', notes: 'The plain car, its file its source (FEAT-200): body, doors, trunk (lid and box), glass and each wheel its rim, tyre and spring as pieces (their physics: rigid, soft, spring); its four wheels on pivots (each its rim and tyre); hit zones. Its rig events (public/examples/rigs/vehicle.rig.json): enter the car (F), drive and leave.' },
  { id: 'vehicles/road/plain-car', file: true, rig: 'car', notes: 'The plain car the world drives (and its jeep, truck and cart: one file, sized by its rig), its file its source (FEAT-200): drawn by rig/vehicleMeshes.js buildCarMesh and sized and moved by its rig file (public/examples/rigs/car.rig.json). Body, glasshouse and roof, seats, fuel tank, bumpers and lights as pieces (a crash tears the bumpers and headlights off); the doors and the four wheels (a spin in a steer) on their pivots; the roof gun (MG or HMG) and the electric pack shown by its parameters; its levels of detail.' },
  { id: 'vehicles/road/luxury-suv', file: true, rig: 'suv', notes: 'The luxury SUV the world drives (models/suv.js: per-wheel dynamics, its parts dented, sprung open and torn off), its file its source (FEAT-200): drawn by rig/suvMesh.js and moved by its rig file (public/examples/rigs/suv.rig.json). Its lofted body, glasshouse and trim, the mirrors, headlights, tail lights and bumpers as pieces; the four doors, the bonnet and the tailgate on their hinges, the four wheels (a spin in a steer, the calliper on the steer) on theirs; what comes off drawn from its pieces; its levels of detail.' },
  { id: 'vehicles/road/city-sedan', file: true, notes: 'The city traffic’s car body (a car, a police car, an SUV scaled taller) (render/carBodies.js carFamily, drawn instanced by render/cityLife.js over every car of its family, scaled to its kind’s size), its file its source (FEAT-200): its paint (white where the instance’s colour goes, near black where it is trim), its glass and its detail (tyres, rims, lamps, grille, mirrors, plates) as pieces, their colours in their vertices.' },
  { id: 'vehicles/road/city-van', file: true, notes: 'The city traffic’s van body (render/carBodies.js carFamily, drawn instanced by render/cityLife.js over every car of its family, scaled to its kind’s size), its file its source (FEAT-200): its paint (white where the instance’s colour goes, near black where it is trim), its glass and its detail (tyres, rims, lamps, grille, mirrors, plates) as pieces, their colours in their vertices.' },
  { id: 'vehicles/road/city-bus', file: true, notes: 'The city traffic’s bus body (a bus, a fire engine) (render/carBodies.js carFamily, drawn instanced by render/cityLife.js over every car of its family, scaled to its kind’s size), its file its source (FEAT-200): its paint (white where the instance’s colour goes, near black where it is trim), its glass and its detail (tyres, rims, lamps, grille, mirrors, plates) as pieces, their colours in their vertices.' },
  { id: 'vehicles/road/sedan', file: true, rig: 'shaped-cars', notes: 'The shaped sedan the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, sedan). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/suv', file: true, rig: 'shaped-cars', notes: 'The shaped SUV the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, suv). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/van', file: true, rig: 'shaped-cars', notes: 'The shaped van the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, van). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/truck', file: true, rig: 'shaped-cars', notes: 'The shaped truck the world drives (a plain car of its size: sim/carShape.js familyOf), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each car\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, truck). Its lofted body (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim (lamps, grille, plates, mirrors, the seats and dash behind the glass), the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/road/long-truck', file: true, rig: 'shaped-cars', notes: 'The shaped long truck the world drives (a truck of 10 m or more: its front arch reaches behind its cab, sim/carShape.js shapeFor), its file its source (FEAT-200): drawn by render/carShape.js buildShapedCar, fitted to each long truck\'s size along its family\'s lines and moved by its rig file (public/examples/rigs/shaped-cars.rig.json, truckLong). Its lofted cab and cargo box (vertex coloured: paint and trim; clear-coated, the rime and the char on it), glass, trim, the lamps lit and the four wheels (a spin in a steer) on their pivots; its levels of detail the tiers\' bodies.' },
  { id: 'vehicles/two-wheel/motorcycle', file: true, rig: 'motorcycle', notes: 'The trail bike the world rides, its file its source (FEAT-200): drawn by rig/motorcycleMesh.js on the rider\'s points and moved by its rig file (public/examples/rigs/motorcycle.rig.json). Its moving groups as pieces (frame with the engine, exhaust and tank; the steering: fork, bars, lamp; each wheel; the side stand) on their pivots, each part\'s look in its region (look.bike: roughness, metalness, mud, clear coat, emission; the paint the bike\'s colour); its levels the near build of the lower tiers and the far build.' },
  { id: 'vehicles/two-wheel/bicycle', file: true, rig: 'motorcycle', notes: 'The hardtail bicycle the world rides, its file its source (FEAT-200): drawn by rig/motorcycleMesh.js on the rider\'s points and moved by its rig file (public/examples/rigs/motorcycle.rig.json). Its moving groups as pieces (frame, steering, each wheel, the cranks and each pedal, the side stand) on their pivots, each part\'s look in its region (look.bike); its levels the near build of the lower tiers and the far build.' },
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
  { id: 'ships/boats/motor-launch', file: true, rig: 'boats', notes: 'The Rig’s motor launch, its file its source (FEAT-200, WP-E; made by scripts/makeMotorLaunchFile.mjs from the code that drew it): drawn by rig/vehicleMeshes.js buildBoatMesh and moved by its rig file (public/examples/rigs/boats.rig.json motorBoat). Hull (its paint the boat’s colour), strake, floor, foredeck, cabin, glass, wheel, bench and fuel tank as pieces; the outboard and its propeller on their pivots.' },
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
  { id: 'ships/ships/submarine', file: true, notes: 'The submarine the world sails, her file her source (FEAT-200, PLAN3 GW): her hull (over her waterline and under it), casing, sail and fittings outside, a region by the look each is drawn with; her bow and stern planes, rudder, screws, hatches, the tubes\' outer doors and the periscopes on their pivots; her inside (regions Inside …). render/submarine.js draws all of her from it (the fins ahead of the stern planes a stern plane\'s foil); her crew, her ensign\'s cloth and the reloads are drawn apart.' },
  // the buildings and props objects/codeObjects.js built only to make their files (PLAN3 HN; their builders deleted)
  { id: 'buildings/house', notes: 'A timber-framed house in the manner of models/house.js: plaster walls, tiled gable roof, chimney, framed windows and a front door on a hinge pivot; walls, roof, door, windows, timber and floor as pieces.' },
  { id: 'props/lights/brazier', notes: 'The iron brazier in code (models/brazier.js) baked as an object: bowl, coals and legs as pieces; the coals catch fire when hit.' },
  { id: 'buildings/parts/fence', notes: 'The timber fence in code (models/fence.js) baked as an object: posts and rails as pieces, with breakable hit zones.' },
  { id: 'buildings/brick-house', notes: 'A brick house in the manner of models/furnishedHouse.js baked as an object: brick walls, plaster skin, flat concrete roof, chimney, framed windows, hinged front door and kitchen units inside; every part a piece.' },
  { id: 'furniture/chair', notes: 'The chair of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/armchair', notes: 'The armchair of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/sofa', notes: 'The sofa of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/coffee-table', notes: 'The coffee table of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/dining-table', notes: 'The dining table of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/desk', notes: 'The desk of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/wardrobe', notes: 'The wardrobe of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/bookshelf', notes: 'The bookshelf of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/bed', notes: 'The bed of models/furniturePieces.js baked as an object: its parts grouped by material into pieces.' },
  { id: 'furniture/floor-lamp', notes: 'The floor lamp of models/furniturePieces.js baked as an object: its parts grouped by material into pieces, its bulb a light piece.' },
  { id: 'furniture/table-lamp', notes: 'The table lamp of models/furniturePieces.js baked as an object: its parts grouped by material into pieces, its bulb a light piece.' },
  { id: 'furniture/couch', notes: 'The couch of models/couch.js baked as an object: wooden frame and legs, foam upholstery (soft, burns), seat and back cushions, and a wool plaid over one arm; each a piece.' },
  { id: 'buildings/shipyard', notes: 'The shipyard of models/docks.js and models/port.js baked as an object: quay and water, twin slipways, a timber shed, a crane whose jib slews on a pivot, stacked timber and barrels; quay, slipway, shed, crane, cable, timber and barrels as pieces.' },
  { id: 'buildings/terminal', notes: 'A terminal hall baked as an object: the glazed hall and its roof, a control tower with its cab, desks, lit screens and a front door on a hinge pivot; hall, glazing, roof, tower, desks, screens and door as pieces.' },
  { id: 'nature/rocks/cenote', notes: 'The cenote of models/cenote.js baked as an object: a limestone rim and inner rock walls round a deep water hole, with hanging roots; rim, walls, water and roots as pieces.' },
  { id: 'buildings/climb-gym', notes: 'The climbing gym of models/climbGym.js baked as an object: the glazed hall, a bouldering wall and a 12.5 m rope wall with holds, crash mats, belay lines and benches, and a front door on a hinge pivot; hall, glazing, roof, walls, holds, mats, lines, benches and door as pieces.' },
  // the ground cover, the webs and the reef bed (PLAN3 HN): render/groundCover.js, treeDetail.js, webs.js and underseaDressing.js draw their shapes from their figure.glb (render/coverFigures.js); render/groundCoverMeshes.js and render/seabed deleted
  { id: 'nature/plants/mushrooms', notes: 'The forest floor’s mushrooms, their file their source (FEAT-200): fly agaric, porcini, chanterelle, honey fungus, champignon and a bracket, each a piece; its figure.glb each one’s shape as the world instances it (render/groundCover.js, render/treeDetail.js’s honey fungus).' },
  { id: 'nature/plants/grass-tufts', notes: 'The ground cover’s grasses, their file their source (FEAT-200): a tussock, seed heads, sedge and fescue, each a piece; its figure.glb each one’s shape as the world instances it (render/groundCover.js).' },
  { id: 'nature/plants/flower-bed', notes: 'The wild flowers the world draws in its beds and meadows, their file their source (FEAT-200): daisy, poppy, cornflower, buttercup, bluebell, clover and foxglove, each a piece; its figure.glb each one’s shape as the world instances it and its height as made (render/groundCover.js).' },
  { id: 'nature/spider-web-orb', notes: 'An orb web (models/spiderWeb.js; the world draws a web from its threads, render/webs.js webGeometry), its file its source (FEAT-200): its radials and spiral; its figure.glb the garden spider the world draws in a web.' },
  { id: 'nature/spider-web-tangle', notes: 'A tangle web (models/spiderWeb.js; the world draws a web from its threads, render/webs.js webGeometry), its file its source (FEAT-200).' },
  { id: 'nature/sea/sea-bed', notes: 'What lies on a painted reef’s bed, its file its source (FEAT-200): a cowrie, a conch, a clam, a scallop, an urchin’s test, coral rubble, a sponge and a stone, each a piece; its figure.glb each one’s shape a unit long and its sizes, colours and zones, from which render/underseaDressing.js scatters and instances them (render/seabed deleted). The shells, the test and the rubble are calcium carbonate: the sim’s limestone, stone; the sponge foam.' },
  // the village's props (PLAN3 HN; the user's decision of 2026-12-19: one file a prop, the per-placement seed shrunk to a few parameters kept in the scene): models/villageProp.js voxelizes and render/villageDrawing.js draws them from their files; written by scripts/makePropFiles.mjs from render/villageProps.js' builders (deleted)
  { id: 'props/village/barrel', notes: 'The village’s barrels, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/crate', notes: 'The village’s crates, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/cart', notes: 'The village’s hand cart, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/well', notes: 'The village’s well, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/fence', notes: 'The village’s village fence, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/woodpile', notes: 'The village’s woodpile, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/sacks', notes: 'The village’s sacks, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/lantern', notes: 'The village’s lantern post, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/stall', notes: 'The village’s market stall, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/forge', notes: 'The village’s forge, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/hive', notes: 'The village’s beehive, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  { id: 'props/village/dung', notes: 'The village’s dung heap, its file its source (FEAT-200): its drawing part by part as render/villageProps.js drew it at seed 1, its repeated shapes stored once (props/village/parts) and placed by its layout, its voxels meshes of what models/villageProp.js voxelized; its parameters (the entry’s params) set per placement, laid out by its layout.' },
  // the tree, plant and rock objects, the props, furniture and buildings, and the frigate: their files the source (FEAT-200,
  // 2026-12-19: the terrain sprays trees, hedges and the climbing boulder as these objects; the ship and the rest too)
  { id: 'ships/ships/frigate', notes: 'The intro movie’s Spanish frigate (models/frigate.js, src/ship/frigateLayout.js): 36 guns, three masts. Her moving parts named and on pivots: the rudder, the wheel, the capstan, each mast’s yards and sails, the gaff, each gun’s barrel.' },
  { id: 'nature/trees/oak', notes: 'Oak' },
  { id: 'nature/trees/willow', notes: 'Weeping willow' },
  { id: 'nature/trees/pine', notes: 'Pine' },
  { id: 'nature/trees/birch', notes: 'Birch' },
  { id: 'nature/trees/maple', notes: 'Maple' },
  { id: 'nature/trees/plane', notes: 'Plane tree' },
  { id: 'nature/trees/poplar', notes: 'Lombardy poplar' },
  { id: 'nature/trees/spruce', notes: 'Spruce' },
  { id: 'nature/trees/fir', notes: 'Fir' },
  { id: 'nature/trees/apple', notes: 'Apple tree' },
  { id: 'nature/trees/palm', notes: 'Palm' },
  { id: 'nature/trees/kapok', notes: 'Kapok (rainforest giant)' },
  { id: 'nature/trees/fig', notes: 'Fig tree' },
  { id: 'nature/trees/tree-fern', notes: 'Tree fern' },
  { id: 'nature/trees/larch', notes: 'Larch' },
  { id: 'nature/trees/dwarf-pine', notes: 'Dwarf pine' },
  { id: 'nature/trees/juniper', notes: 'Juniper (shrub)' },
  { id: 'nature/plants/shrub', notes: 'Shrub (broadleaf bush)' },
  { id: 'nature/trees/ancient-oak', notes: 'Ancient oak' },
  { id: 'nature/trees/beech', notes: 'Beech' },
  { id: 'nature/trees/jungle-giant', notes: 'Jungle giant' },
  { id: 'nature/trees/banana', notes: 'Banana (large broad-leaved plant)' },
  { id: 'nature/trees/fern', notes: 'Fern (ground fern)' },
  { id: 'nature/trees/bamboo', notes: 'Bamboo (a clump of culms)' },
  { id: 'nature/trees/sakura', notes: 'Japanese cherry (sakura)' },
  { id: 'nature/plants/hedge', notes: 'Hedge (conifer)' },
  { id: 'nature/plants/hedge-privet', notes: 'Hedge (privet)' },
  { id: 'nature/trees/dead-log', notes: 'Dead log' },
  { id: 'nature/trees/dead-stump', notes: 'Tree stump' },
  { id: 'nature/rocks/boulder', notes: 'Boulder' },
  { id: 'nature/rocks/climb-rock', notes: 'Climbing boulder' },
  { id: 'props/lights/burner', notes: 'Gas burner' },
  { id: 'props/lights/candle', notes: 'Candle' },
  { id: 'props/metal-bar', notes: 'Metal bar on bricks' },
  { id: 'props/containers/gas-cylinder', notes: 'Gas cylinder' },
  { id: 'props/signs/spike-strip', notes: 'Spike strip' },
  { id: 'props/range/range-target', notes: 'Range target (steel)' },
  { id: 'props/range/range-target-wood', notes: 'Range target (pine)' },
  { id: 'props/range/gun-rest', notes: 'Gun rest' },
  { id: 'props/range/training-dummy', notes: 'Training dummy' },
  { id: 'props/film-camera', notes: 'Film camera' },
  { id: 'furniture/side-table', notes: 'Side table' },
  { id: 'props/city/clothesline', notes: 'Clothesline' },
  { id: 'furniture/curtain', notes: 'Curtains' },
  { id: 'props/city/garden-fountain', notes: 'Garden fountain' },
  { id: 'buildings/parts/window', notes: 'Window' },
  { id: 'buildings/parts/wall-segment', notes: 'Wall segment (brick)' },
  { id: 'buildings/parts/wall-razor', notes: 'Wall segment (concrete, razor wire)' },
  { id: 'props/wood-pile', notes: 'Wood pile (fire)' },
  { id: 'buildings/city-shop', notes: 'City building (shop)' },
  { id: 'buildings/city-house', notes: 'City building (town house)' },
  { id: 'buildings/city-apartments', notes: 'City building (apartments)' },
  { id: 'machines/comms/operator-desk', notes: 'Drone operator desk' },
  { id: 'machines/comms/jammer', notes: 'Jammer' },
  { id: 'props/containers/container-40', notes: 'Shipping container (40 ft)' },
  { id: 'props/containers/container-20', notes: 'Shipping container (20 ft)' },
].map((R) => ({ ...R, file: true }));

const BASE = 'library/objects/';
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';

/** An object's folder read: its entry and the files it lists. */
/** An object's file read as its design mesh (what its code's MeshBuild made): { entry, mesh }. */
export async function readObjectDesign(id) {
  const F = await readObjectFiles(id);
  const { loadDesign } = await import('./library.js');
  return loadDesign({ get: async () => F.entry, files: async () => F.files }, id);
}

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
