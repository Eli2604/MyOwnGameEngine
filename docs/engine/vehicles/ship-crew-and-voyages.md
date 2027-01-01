# The frigate's crew, boats on voyages, the shipyard

The people who work ships: the frigate's fifty seamen (orders, gun drill, clips, drawing), boats and
frigates sailing routes from harbour to harbour with their crews going ashore, and the shipyard at the
docks that mends a damaged ship. The ship itself: [frigate.md](frigate.md); fighting:
[sea-battle.md](sea-battle.md).

Main files: src/ai/crews/crew.js, src/ai/crews/crewClips.js, src/vehicles/ship/stations.js (on src/vehicles/core/stations.js), src/vehicles/ship/machine.js,
src/ai/crews/crewGroups.js, render/frigateCrew.js, ui/frigateOrders.js, src/world/transport/sea/route.js, src/world/transport/sea/ (voyages.js,
ships.js; story/crewTalk.js), render/voyages.js, public/library/models/voyage.json (campSite.json, tavern.json), render/rowBoatMesh.js, src/world/transport/sea/shipyard.js,
src/story/yardTalk.js, render/shipyardDrawing.js.

## The frigate's crew

Fifty seamen aboard her (`new Crew(ship, { size, seed, pace })`, made by src/vehicles/ship/frigateWorld.js
`addFrigate` for every frigate prop: its `crew` param, 50 if not given, 0 none; `crewDemo: false` no
routine; `gunPace` the crews' pace), each a small state machine walking a plan of steps, set to work by
orders. They drive the ship only through her controls ([frigate.md: controls](frigate.md#her-controls-and-state))
and only as fast as they work: nothing sets, turns or fires unless the men are at it.

**Their ways** (`crewNav`, built once): lanes along each deck (the gun deck inboard of the guns' crews,
the waist either side of the hatches and capstan, the gangways, quarterdeck and forecastle), joined across
where clear and by the companion ladders and the ladders at the breaks; next hops between all ~130 nodes by
Floyd–Warshall. A route: the nearest node, the hops, the point; segments `walk` or `ladder` (the stairs
clips). **Aloft** (`aloftRoute`): from the deck onto the rail, up the lower ratlines, over the futtock
shrouds to the top's rim, up the topmast ratlines, onto the crosstrees and up the topgallant shrouds, as
high as the yard's footrope is now, then out along the footrope to his place; a yard's points are in its
own frame (`onYard`), so the men on it go round with its brace. Coming down is the way up reversed.
On the ratlines (`ratlinePose`, FEAT-241) his hands and feet are on the rungs as drawn (`ratlineAt`: the straight rung
between each pair of neighbouring shrouds, from the set's first rung `y0` every `spacing` up), moved two at a time,
his hands on the shrouds over the top rung; his left on his left (he faces in: out × up), and the drawing's IK bends
his elbows and knees out to his own sides (render/frigateCrew.js `climbLeft`). Its numbers: the frigate's rig
file, `crew.climbLimbs` (the rungs his hands reach above his feet, the spread, the offsets).

**Everything is in the ship's frame** (x forward, y up, z to port; `ship.toWorld` / `toShip`): places,
paths and poses, so they ride with her as she heaves, rolls and sails. The drawing is a group under hers.

### Orders

`crew.order(kind, arg, opts)` → its task `{ state, done, ok, reason, history }`. The panel
(ui/frigateOrders.js `FrigateOrders`) shows at the bottom left while the camera is within 180 m of her:
`\` opens it, then a key or a click; under the orders what the crew is about and the last orders;
`cancel` (no key) drops every task and sends the men back to their duties.

| Order | Key | What the men do |
|---|---|---|
| `setSail` id / `furl` id; `setAll`, `furlAll` (`{ only }`) | 1 / 2 (`setAll`, `furlAll`) | square: topmen up to the yard to cast off the gaskets, then in off it; the gang at the halyard and sheets hauls hand over hand (set and hoist rising at `CREW.setRate`, `hoistRate` × the share of the gang hauling; nobody hauling, nothing moves), then belays. Furling: clewlines and buntlines hauled (yard lowered), topmen waiting in the top, then out on the yard gathering it and passing the gaskets. Fore-and-aft: the halyard, or downhaul and brails. All sail: three at a time |
| `brace` angle, `trim` | 3 (`trim`: for the apparent wind) | men on each mast's braces in turn, yards swung at `CREW.braceRate` while they haul |
| `tack`, `wear` | | the helm put over (`steer`), yards braced round as the wind comes over the other side |
| `letGo` anchor (`{ scope }`) | 4 (first bower still stowed) | a man knocks the capstan's pawls out with a maul, another the stopper off at the cathead: the anchor falls, the cable runs out, the capstan spins backwards (bars out, everyone clear); stoppered at its scope |
| `weigh` anchor | 5 | 8–12 men ship the bars and heave round, leaning in, feet planted; each pushes `CREW.pushF` (650 N) standing, nothing at `CREW.pushV` (1.35 m/s): the rate is where their torque meets the cable's: ~0.55 rad/s slack, ~0.2 heaving her up, near stalling as it breaks out. Pawls click (`capstan.clicks`); a fiddler plays when hands are spare (seen, not heard). At the cathead the bars are unshipped and two men cat and fish her |
| `beatToQuarters` side (`{ guns }`) | 6 / 7 | four to a gun (captain, sponger who also rams, loader, a tackle man who trains it), gun deck first from amidships, a powder boy to every four guns: 60 men man the side's 13 eighteen-pounders and one more |
| `fire` side (`{ mode: 'broadside' \| 'ripple' \| 'atWill', force }`) | 8 / 9 | each ready gun's captain touches off; reloaded, they wait for the next order (at will: fire as they come ready) |
| `secure` | 0 | crews finish what is in hand and stand down |
| `demo` | (on/off) | the scene's routine (on in the Fantasy world unless `crewDemo` is false): topsails and courses set, furled, the anchor let go, a salute broadside to seaward, secured, weighed; and round again |
| (the sailing master) | = | his turn round the bay ([`sailDemo`](frigate.md#the-demonstration)); again: home to her berth |

### As a group: stations, orders as data, her machine

(See [People and AI: crews at stations](../people/squad-tactics.md#crews-at-stations-on-a-moving-object).)
Her stations in her frame (src/vehicles/ship/stations.js `frigateStations`): `gun.<gun>.<role>` (captain,
sponger, loader, tackle, boy), `brace.<line>.<k>`, `line.<line>.<k>`, `yard.<yard>.<k>` (aloft),
`capstan.<bar>.<0|1>`, `helm.<k>`, `pump.<k>`, `anchor.<id>.<task>`; a man with a station stands by at it
when idle. The orders are data (crew.js `CREW_ORDERS`, ai/orders.js) with priorities: a task claims men
through `crew.pick` (a sail's topmen by role, its gang tailing on), and a higher order takes men off a
lower one as its `preempt` rules allow: the fire party (priority 80, src/vehicles/ship/fire.js) after 3 s off
anything below 60, after 10 s below 80; the brace (priority 45) at once off anything below 61, the guns too
(bracing is the crew's first job: at quarters every free hand is at the guns, and a brace order waited behind them,
the yards braced for the old wind, FEAT-241); the task gives them up (`onPreempt`: a sail's gang refilled when
they come back, a gun's crew doubling up, the boy reassigned; a man called off his gun to another task goes back
to it when that is done, `GunCrew.manUp`, a powder boy to his guns) and the set rises only as fast as those left
haul. Standing orders (`when`: start, underWay, atAnchor, fire, leaks, quarters) are posted each second;
`carpenter` sends her carpenters to the lowest leak (`ship.repairHands`).

Her machine (src/vehicles/ship/machine.js `shipMachine`): the guns' controls, `brace`, `letGo`, `weigh`; the
pivots `capstan.pawls`, `capstan.bars`, `capstan.angle`, `<gun>.lid`, `<gun>.run`, `<gun>.elevation`,
`<yard>.brace`, struck by the clips' acts (crewClips.js `GUN_DRILL_ACTS`, `CAPSTAN_ACTS`; each act logged
on the gun's crew: by, role, clip, u). A man down, the gun's others double his post and the drill is slower
(`shortHandedK`); no boy, the cartridge takes twice as long.

**From a group file** (src/ai/crews/crewGroups.js `crewFromGroup`; the frigate's `crewGroup` param, or a group
with `behaviour.vessel: 'frigate'` placed): the agents Gunner, Topman, Able seaman, Helmsman, Ship's
carpenter, Ship's boy; public/examples/groups/frigate-crew.group.json (50 at their stations, her orders)
and gun-crew.group.json (one gun's five, to quarters from the start). A group crew has no demo routine.

### The gun drill

Each gun's `GunCrew` runs its steps as clips with tools in hand, the guns.js call at the clip's act: port
lid hauled up (`openPort`); run in on the train tackle (`runIn`); sponge down the bore and out (`sponge`);
the powder boy's cartridge from the magazine scuttle into the muzzle (`loadCartridge`), a wad (`loadWad`),
a ball from the rack (`loadShot`); the rammer, two strokes (`ram`); the captain's pricker and horn at the
vent (`prime`); run out on the side tackles, men leaning back (`runOut`); handspike under the carriage,
the captain sighting and the quoin (`elevate`: level with the sea, her heel taken out); everyone clear,
the captain beside the breech with the lit linstock. On the order the match goes to the vent (`fire(gun,
{ lit, at: the match's tip, by })`). Nobody may be in the recoil's path (`inRecoilPath`: the carriage's
run back and a body's breadth): the captain waits for them to stand clear; forced, whoever is there is
struck down (`m.hurt`, up after 12 s). A trained crew (`pace` 1): ~2 min to quarters with the first load,
~85 s shot to shot (`pace` 2 twice as quick).

### The clips (src/ai/crews/crewClips.js)

Installed as custom clips in the Rig's group 'Ship' (the animation editor lists and edits them): haul,
belay, climb, lay out, gaskets (loose), furl the sail, capstan, ship a bar, maul, sponge, load, ram,
prime, handspike, sight, touch off, pick up, coil, swab, the rail, the fiddle, stand by; plus the sea
battle's (swim, treadWater, boardVault, boardRope, pistol, cut, thrust, parry, onGuard, kneel, sitBound,
guard: [sea-battle.md](sea-battle.md#boarding)). Each has root keys (lowered, leant), some IK keys for the
editor's preview, and its acts as events (`actsBetween`). Aboard, the logic holds each man's clip at its
phase and lays his IK pose over it (render/frigateCrew.js → operator/rig.js `setIKPose`): hands on rope,
bar, rungs, staff, vent; feet on rungs, footrope, deck; hips and torso placed (climbing, over a yard,
crouched at the gun). Long tools (sponge, rammer, linstock, maul, handspike, swab, a bar) are held in his
palms: after the IK puts the wrists on the logic's points each arm is solved again so the palm
(operator/rig.js `PALM`) is there, and the staff is laid through both palms (`staffInHands`: the hands
whose points lie on it, their places along it and its length kept; a sponge or rammer in the bore turned
about its head; one hand on it, carried with that palm). A cartridge or a ball rides his palm.

**On her heeling deck**: a man standing, working or walking on deck (not aloft, climbing, on a ladder,
seated, down or jumping: `onDeck`) stands upright to the world (`CREW_DECK.upright`, 0.92 of the way),
turned about his feet; the feet his clip leaves free are put on the deck's plane by the IK
(operator/rig.js `setIKPose` `ground` → `groundFeet`: each as far over the deck as the clip has it over a
level floor, hips down by what the lower foot needs (up to 25 cm), the sole turned to the deck while down,
legs restored next frame: `keepBone`). Heeled 15–20° and pitched 5–7° both feet stay within 3 cm of their
height over the deck and do not slide (under 5 cm in her frame); walking across a 13° heel no foot goes
into the deck (test/frigateCrewFeet.test.js).

**Idle**: coiling down lines at the pin rails, swabbing, at the rail, yarning; a new duty every half minute
to two minutes.

### Drawing and cost

Full figures (operator/rig.js, the `sailor` outfit: a shirt plain or striped, knee breeches, a kerchief, a
knitted cap or tarred hat, bare calves and feet or stockings and shoes) for the 18 nearest within 38 m of
the camera, two built a frame; the instanced low-poly seaman (render/crowdFigures.js, `new
CrowdFigures(n, { kind: 'sailor' })`) farther (walking, climbing, leaning on a line or a bar, down),
nobody beyond 520 m.

**The seaman's body** (operator/rig.js `loadSailorAssets`): the soldier's sculpt (operator/sculpt.js)
polygonised without the shemagh (`personBare`: shirt open, the neck going into it under the kerchief) and
the head without the headset's ear cups, glasses and beard (`faceBare`: his own ears, eyes in their
sockets, id 16 in operator/shader.js with iris and pupil from its uv, shaven); both closed meshes, their
occlusion worked against the bare body. His hands are the gloved ones with the gloves' id drawn as skin;
his feet the boots shrink-wrapped onto the bare feet (`bareFeet`: heel, arch, toes; shoes painted on). The
soldier's knife sheath and flash-bang are hidden on him (render/frigateCrew.js). Everything else (legs,
kit, clips, the `low` set) is the operator's, shared. The two bare parts cost two more sculpt jobs in the
workers (~2 s once, when the first seaman is near) and have fewer triangles than the soldier's (body and
head ~137k against ~164k at `game`; ~12k at `low`). Until those assets load, wearers are drawn as the far
crowd's low-poly figure.

The stand-in seaman (`sailorFigureGeometry`, ~480 triangles, one instanced draw for all): loose shirt with
sleeves rolled, knee breeches, calves and feet bare or in white stockings and black shoes
(`FIG_FLAG.bare`), the kerchief in its own colour (the instance's `extra`), knitted cap, hair, or tarred
hat with brim (`FIG_FLAG.brim`). Its colours are the full figure's (shirt sRGB as its shader takes it;
breeches, kerchief, cap linear as setOutfit's materials have them), a striped shirt the mix of cloth and
stripe, each shirt a shade washed or not.

The same bare body clothes the other seamen and villagers of the age (boatmen, voyages' crews, taverns'
keepers and locals, shipwrights): [People and AI: their clothes](../people/city-and-crowds.md#seamens-and-villagers-clothes).

Logic cost: ~0.02–0.05 ms a step for 50–60 men at work in node (test bound 0.5 ms), worst step under 1 ms.

Tests: test/frigateCrew.test.js (ways reach every deck; aloft routes; a sail set by topmen and a gang
whose haul alone moves it, furled back; a gang that stops stops the sail; let go with the pawls out first;
weighed only while they push, slower under tension; the drill in order with tools in hand, fired only
primed, run out and match at the vent, recoil clear; a man in the path makes them wait, forced he is
struck; a broadside of the side's 14 guns within 3 min, fired within 3 s, reloaded in 60–120 s; cost;
clips), test/frigateCrewFeet.test.js.

## The boats' fittings (render/rowBoatMesh.js)

The oars, rowlocks, outboard, canoe paddle and the sailing dinghy's mast, boom and tiller are library files
(ships/parts/oar, rowlock, outboard-motor, canoe-paddle, dinghy-spars), read once (`boatFittings`), each
piece in the frame its group moves it in: the oar about its rowlock (laid along the thwarts it is turned
flat and stretched to half the boat), the outboard in its steering frame with its shaft stretched to the
transom's depth and the propeller at its foot, mast and boom stretched to the rig. Hull, stripe, strake,
transom, floorboards and thwarts are the shape the boat floats by (sim/buoyancy.js `rowBoatHull`), drawn
from it. A boat drawn before the files are in gets them as they come; the scene waits for them
(render/floats.js `filesReady`).

## Boats on voyages (src/world/transport/sea/voyages.js)

**A ferry on a timetable.** A voyage given a `timetable` (`{ schedules: [{ days, every, first, last } | { days, times }],
firstWeekday }`, the schedules of the one route and service model: [routes, stations and services](../world/transport.md))
leaves its first stop at its times by the clock and keeps to them as the trains do (`keepToTime`: early, it waits for its
time; late, it leaves at once); its crew stays aboard at the stops (no camp, no tavern), a stop's `stay` its dwell there.
A voyage with none goes round as below. A boat line drawn in the Terrain editor (a sea route with its piers and a line
whose vehicle is a `boat`; a ferry line is sailed by the 40 m ferry afloat, run by the service: FEAT-250 WP-FERRY,
[routes, stations and services](../world/transport.md))
is sailed by boats of these voyages (WP-TR2, `world/transport/routes/ferryVoyages.js`: two for a there-and-back line, one
at each end, a motor launch by the ferry rig's `launch.*`): their timetable's `ends` (both ends) are where they keep to
it, its `group` (the line) shares its departures among them (each slot at a stop taken by one boat), its
`firstWeekday` absent the calendar's for the world's year; the service shows them in their place
([routes, stations and services](../world/transport.md#its-users-the-railway-the-voyages-the-citys-bus)).

Boats go from harbour to harbour with a crew: the crew goes ashore at each stop and makes camp or goes to
the tavern ([People and AI: voyages](../people/city-and-crowds.md#voyages-crews-ashore)), then they come back, board
and sail on.

**A route** (src/world/transport/sea/route.js) is a round of stops, each: its place (in a world of places), its kind
(`stage`, `pier`, `beach`, `anchor`), where the boat lies and its heading, where its painter is made fast,
where the crew steps ashore, how long they stay, camp or tavern (which site, which tavern). Each leg is
planned once: A* on a 2 m grid over the water (water where the depth under the still sea is at least the
boat's draft plus a margin there and 1.6 m round it: the world of places' land function,
`scene.voyageLand`, or a single scene's voxels), the ends joined to the nearest water, the path pulled
tight over deep water, kept clear of `keepOff` circles (the frigate at anchor). `nextWaypoint` gives the
mark to steer for (marks reached or passed dropped; the last is the stop, approached slowly);
`pointAlong` / `sAlong` a point on a leg and back.

**Under way** (src/world/transport/sea/voyages.js) the boat is a float of the world (vehicles/boat/rowBoat.js: rowing boat,
motor launch, sailing dinghy, canoe; Archimedes on the waves, sim/buoyancy.js) **with voxels of its own**
(voxelised by models/voxelizer.js `placeObject` under an owner number of its own, from `VOYAGE.owner`
(32000) down, one a voyage: a moving body, stamped where it is; they burn, round shot and blasts break
them, the sea comes in through holes as in any boat). It is put on the water while it is in the running
place (taken out of the grid when it leaves, what was lost kept in `V.lost` and lost again where it is put
on the water next; within 3 m of the place's edge, or with `VOYAGE.voxels` off, a float without voxels,
holed by its hull's shape). Its skipper in the drive seat rows, motors or sails it for each mark
(sim/boats.js `f.row.goal`: rowToward, sailToward), the rest seated (sim/boatCrew.js). Off a beach it
first backs off astern; stuck under way it backs a few strokes; held up within a few metres of its berth
it counts as there. At the stop it is made fast (its painter drawn) and held in its berth by its lines (a
soft spring to where it came to lie; the waves still rock it).

**A world of places** has one service (`scene.voyages` → `sceneVoyages`), attached to each place as it
runs (createSimulation, main.js `activateZone`): a boat inside the place's box (6.5 m in) is put on its
water under way at the leg's point and heading; one within 3.4 m of the edge is taken off and goes on as
arithmetic (`s` m along its leg at cruising speed: rowing 1.25 m/s, motor 3.2; a sailing dinghy by the
wind, `offStageSpeed`: its heading's angle to the wind on a polar, nothing within 40°, close-hauled at 45°
~0.55 of its best 2.2 m/s, a reach the best, running ~0.8, times the wind's strength (best at ~6 m/s, ~0.3
in a light air); to windward it beats, making good what it does close-hauled; becalmed, rowed at a third),
drawn there from wherever you are (render/voyages.js: hull at its draft, rocking on the waves); at a stop in
another place its crew's stay is a clock. Indoors (the catacombs) it all runs as arithmetic.

**Models** (model files: public/library/models/voyage.json, campSite.json, tavern.json, WP-MODELFILES5B; the editor's *Voyages* group): `voyage` (name; stops as text in its own
frame: `name x,z[,heading°] kind stay ashore [land=dx,dz]; …`; boat kind and colour; crew 1–4; the start
stop; how long it lies there first; the sea route it sails, by the name it was drawn under), `campSite` (id, bedrolls, wood moisture), `tavern` (name, size,
tables, locals). A voyage model needs a sea (an island, a fantasyLand, a world's `sea`).

**The Fantasy world** (public/examples/scenes/fantasy/fantasy.scene.json, `scene.voyages` and
`scene.shipRoutes`): the *Gull* (rowing boat) between the village's landing stage and the old island's
south beach (tavern there, camp here); the *Heron* (motor launch) between the colossus's point (camp) and
the village beach (tavern); the *Otter* (motor launch) round the island, the point and the village. Each
has its own berth at each harbour.

**A berth taken** (`berthTaken`: another voyage lying within 6 m of it, alongside or with its crew
ashore): a boat coming in lies off `VOYAGE.waitOff` (22 m) short along its leg (on stage its helmsman holds
it; off stage the arithmetic stops), an event, `V.waiting`; the berth free, it comes in.

### A drawn sea route

A route drawn with Terrain › ⛴ Sea route ([terrain tools: sea routes](../editor/terrain-tools.md#sea-routes); FEAT-236
SR1, src/world/transport/sea/drawnRoute.js) is the way a voyage sails between its stops: a voyage spec's `seaRoute`
(the route, or in a world its name: the Voyage model's *Sea route* field, `withSeaRoutes` finds it in the terrains'
layers and moves it into the world's frame). `drawnVoyageRoute` makes the voyage's route: its stops (none: the
drawn line's first point, and on a there-and-back route its last), visited in turn and, on a there-and-back
route, back through them the same way. `planDrawnRoute` (in place of `planRoute`) makes each leg the drawn way's
section from the stop to the next (on a loop, on round past the first point), the stop joined to the line straight
where that is clear and by the planner where it is not; where a drawn leg crosses land or shallows the planner's
way round is taken for that leg (`seaRoutePath`). The water needed is the deeper of the boat's and the route's
draught plus 0.3 m. On stage and off stage the boat then goes as on any route. The one route record shared with
the railway and the timetabled service are FEAT-236 SR2.

### Frigates on routes (src/world/transport/sea/ships.js)

`scene.shipRoutes` (`[{ nation, route: { name, stops: [{ name, p }], keepOff } }]`): each leg, planned for
her draft (at least 9 m of water, a 20 m grid, wide of the far islands), is given to her sailing master
through `P.goTo(marks)` in the frame of the place she is in, the next when she has run it out. A fight
(src/ai/commanders/battle.js) takes her course and gives back what was left of the leg. `pilotLeg(route, k)` is a
leg as a Pilot's `{ route, anchorAt }`. In the Fantasy world the cruising British frigate goes round the
isle by four marks and a stop off Colossus point; the Spanish one at the docks keeps her own routine.

**A stop where she anchors and sends her boat ashore** (an `anchor` stop with `landing`: a harbour stop
for a boat, its `stay` and `ashore`; `party`: how many go, 2–6): she comes to anchor there (`goTo` with
`anchorAt`: home to its line, rounded up, let go); anchored, her boat is lowered at her entry port and a
party pulls ashore in it (a voyage of its own, `svc.addVoyage`, from her side to the landing and back; on
stage a real boat with voxels and real men, ashore at the tavern or a camp as any crew; off stage
arithmetic); back at her side the boat is hoisted in (`V.party.done`), and she weighs (`P.go('riding')`,
ride 0) and sails for her next stop. The British cruise anchors off Colossus point (12 m of water, 94 m off
its beach) and sends four men to camp on the point (its berth is the Heron's: if taken, her boat lies off).

### Talking to a crew (src/story/crewTalk.js)

Your replies change what the voyage does ([People and AI](../people/city-and-crowds.md#voyages-crews-ashore)). The
skipper's *sail now* sets the stay's end to now (ashore: the muster; at the 'aboard' or 'moored' phase:
away), *stay a while* puts it off (a minute ashore, half a minute aboard); a passage booked (`V.passenger`
{ to, from, until, boarded }) holds the boat at 'aboard' (voyages.js `holdForPassenger`) till you sit in
it (a seat of its float whose `who.player`: player/boatRow.js) or `CREW_TALK.passage` (120 s) passes
(`passengerMissed`); at the next stop it is over (`passengerLanded`). Each order goes on the voyage's log
(`ordered`, `traded`, `passage`, `asked`) and out as a `voyage` world event.

**Cost** (node, 20 steps a second, `stepVoyages` all in): the Fantasy village with its three voyages (two
boats on its water, the third arithmetic, three crew in the tavern with its keeper and two locals) 0.39 ms
a step, ~0.13 ms a boat and crew; the colossus's point with one boat and crew 0.16 ms; one boat, three men
and a camp with its fire 0.17–0.31 ms. Off stage a voyage is a few arithmetic operations (µs). The crew's
walks use the guards' A* (~0.1 ms a node in a fine place), each search kept to what the walk needs
(300–1 400 nodes), replanned at most every 3 s, a failed search followed by a straight walk; leg plans are
made once when the service is attached (~70 ms for the Fantasy world's seven legs). Per frame: a matrix per
boat drawn off stage, a few visibility flags per camp.

Tests: test/voyages.test.js, test/voyageTalk.test.js (orders on a bare service; the story runner's hook;
told to sail, the crew at the tavern leave long before their 300 s stay is out).

## The 40 m ferry's people, voxels and look-out (FEAT-250, WP-FERRY2)

The ferry lines' 40 m ferry (src/world/transport/routes/ferryAfloat.js) carries people as the frigate does, in its
own frame on its decks, but by a deck nav of its decks as drawn rather than lanes of a crew (ferryPlan.js
`deckNav`, ferryPeople.js): two deckhands (their rounds under way, at the lines at a berth) and a share of its riders
on its open decks, sitting on its benches, at its rails, strolling and up and down its stairs, coming out of and going
back into its saloons at a berth; people of the world near the eye (the city's crowd records, tilted with its deck
near), stand-ins farther, none far off. Near the eye its hull, decks, saloons and benches are voxels as a boat's
planking is (ferryVoxels.js: a moving body; they burn, are shot through, its hull floods where holed), and two ferries
under way give way to each other by the collision regulations (ferryAvoid.js). The whole of it:
[transport.md](../world/transport.md#its-users-the-railway-the-voyages-the-citys-bus); its numbers
src/files/rules/ferryAboard.json; test/ferryAboard.test.js.

## The shipyard: a damaged ship mended

(src/world/transport/sea/shipyard.js) At the docks where the frigate lies ([the docks](../world/fantasy-world.md#the-docks-and-the-shipyard):
public/library/models/docks.json, its 'shipyard' prop) a **master shipwright and eight shipwrights** work on the hull on
the stocks: one dresses a timber with the adze, two caulk and drive treenails at her planking (mallet and
iron), a pair saw a log over the sawpit (top sawyer on the log, pitman under it), one planes at the
workshop's bench, one stirs the pitch, one tends the steam box; now and then a man walks to the timber
stack and back. They wear the seaman's shirt and breeches under a **leather apron**, a knitted cap or tarred
hat; the master a plain coat. A ship's **captain** (blue coat with gold facings, cocked hat) stands on the
quay at the foot of her brow with his papers while she is sound; in a fight, or away from the quay, he is
aboard.

### A repair

When a damaged ship lies at the quay (`damageState` shows anything; not in a fight, struck or abandoned)
the yard takes her in hand by itself after 4 s, or a director orders it:

```js
const yard = sim.world.shipyard;          // (the first of sim.world.shipyards)
const job = yard.repair(ship, { pace });  // ship: F, its Frigate or its prop → { state, tasks, talk, log, eta } or { ok: false, reason }
yard.jobOf(ship); yard.docked(ship); yard.damaged(ship); yard.needs(ship); yard.summary();
yard.spots;                               // the place's frame: captain, master, guest, browFoot, browTop, gate, berth, stairs, slip, camera
```

1. **`report`**: her captain leaves her (gangway, entry port, down the brow) and walks up to the master.
2. **`talk`**: five lines, 3.4 s each, said as world events (`type: 'shipyard'`, *The captain: …*) and
   kept on the job (`job.talk.lines`, `job.talk.conversation`: a dialogue-system conversation,
   story/dialogue.js). He says what she needs (*"3 shot holes at the waterline, 63 tons of water in the
   well, the mizzen mast gone by the board…"*); the master names his time (`job.eta`).
3. **`muster`**: the gang takes its tools from the workshop, every other man a plank (or canvas) on his
   shoulder, one brings the hand cart down with planks, oakum, a pitch kettle and canvas; master and
   captain go to the brow's foot.
4. **`work`**: aboard, each task as fast as the men at it, calling `repair(ship, part, amount)`
   (src/vehicles/ship/damage.js, [repairs](sea-battle.md#repairs)) as they go, so `damageState` comes back bit
   by bit:

   | damage | what they do | rate (pace 1) |
   |---|---|---|
   | shot holes | a stage slung over the side they are on (both sides: two), two men on it with mallet and iron | a hole plugged and planked every 26 s (`repair(ship, 'holes', 1)`) |
   | water | four men at the pumps' brakes in the waist | 0.5 m³/s, more when she is deep (dry within ~200 s) |
   | a mast gone | four at the falls: sheers raised over its step (16 s), the new spar swayed up and stepped (70 s) | `repair(ship, 'masts', id)` when it is in |
   | sails | three hauling new canvas aloft | a whole new suit in 110 s (`'sails'`, a little each step) |
   | lines | two splicing at the pin rails | a line every 4.5 s a man |
   | hull | caulking and paying with tar from the stages, once the holes are stopped | 0.45 % of her soundness a man a second |
   | a mast struck | two fishing it (last: it also rights the sails on it) | 22 s |

   The gang of eight is shared out by need (holes, pumps, a mast, lines, hull, sails); a task with nobody
   at it does not move.
5. **`return`**, **`done`**: sound again (hull 1, no holes, dry, sails whole, masts standing, no line
   parted), the gang goes back to the workshop, the cart home; her captain goes aboard to his
   quarterdeck: `F.repaired` (world time), event *"… is repaired: her captain is aboard, she may sail"*.

A battered frigate (three holes, 60 m³ of water, a mast gone and one struck, torn sails, five lines, hull
at 55 %) takes ~5 minutes at pace 4 (walking is not paced).

**Any frigate**: one alongside the quay is boarded by the brow; one lying still (anchored or held) within
220 m is served by **the yard's launch** from the boat steps (the captain comes ashore in it, the gang rows
out eight at a time and climbs her side). One job at a time. A ship that gets under way or is attacked
breaks the work off (the men go back; put ashore if she left with them).

**Her timbers put back.** Her voxels as built are recorded once at her berth (`F.pattern`,
src/vehicles/ship/frigateWorld.js `takePattern`: each one's cell, material, tint, density, flags, moisture, fuel,
paint; ~90 000 for the Spanish frigate, ~1 MB, a 10 ms scan); what is missing (shot away, burnt through:
`missingVoxels`) is a need of its own (`needs().voxels`, *"her planking shot through"*): the hole stages go
over the side where they are (`holeSpots`) and with each hole's work (26 s) its share is put back, at least
`YARD.plank` (12), nearest the stage first (`refillHoles`: new oak as built, at the air's heat, unburnt; at
her berth into the grid, at anchor into her stash).

**An order to bring her in** (`yard.bringIn(ship)`, or `F.captain.order('quay', yard)`;
src/vehicles/ship/frigateWorld.js `toQuay`): the quay's berth becomes hers (`yard.quayBerth()`: berth, heading, the
anchorage 70 m off it); under way her sailing master takes her there (sail made if under bare poles, home
to the anchorage's line, rounded up, let go: `F.toQuay` phase 'sailing'), then she is warped in (anchor
weighed, towed to the anchorage, head to the berth's heading, hauled in sideways: 'warping'); alongside, an
event, and a hurt ship is taken in hand by itself. At anchor within 250 m she is warped in at once. Refused
for a ship whose own voxels lie at another berth. From 300 m off in 8 m/s: alongside in ~15–25 minutes.

**The brow's voxels** (`yard.browCells()`: the docks' own over the brow's line and its steps inboard) are
taken up when the ship alongside leaves (`rigBrow(false)`, state kept) and put back when one lies there
again (`rigBrow(true)`), checked once a second with the yard's look round (`scan`); its drawing comes and
goes with them (render/shipyardDrawing.js).

### About the yard

A man walking keeps out of others' way and yours (`giveWay`: someone within 1.8 m ahead and closer to his
line than 0.7 m (you: 0.9, `sim.ai.player`), he steps round to the side of the line he is on, to his right
when dead ahead (the other does too); too close at his side, they part; on the apron he keeps 0.35 m off
the quay's edge). The yard's ways are its own few points (not the voxel walkers' A*).

**The talk on the screen** (src/story/yardTalk.js): standing by the captain and master (within 7 m of
either, 1.2 s still) while they talk, each line goes into the dialogue box (story/dialogue.js,
story/dialogueBox.js) as said, the speaker named; *Stand by and hear them out* (`job.talk.listener`), or
*Walk on* (1, Esc): the box closes and the talk is left to them. The world is not held. main.js
`yardTalk.frame` runs each frame in the walk-through; voyage crews talking ashore show the same way
(`chatNear`) with a third choice, *Speak to them* (src/story/crewTalk.js, main.js `talkTo`).

**The hull on the stocks** (`yard.build`, `stepBuild`; `SLIP`): planked from the keel up
(`SLIP.planking` 1 200 s at pace 1, from the first strakes the docks are drawn with), launched down the
ways (25 s), afloat off the slip (90 s), towed off; a new keel laid, its frames going up from the stern
(45 s each), then its planking. Not while the men are away mending a ship. Its voxels follow
(`slipVoxels`: keel on the slip, frames that are up; none once launched) and its drawing
(render/shipyardDrawing.js `slipHull`: render/docks.js `slipHull`, rebuilt a frame or a strake at a time,
slid down the ways; the docks' own drawing leaves it out, `slipHull: false`), with events at each stage.

How it is made: a dozen men, each a plan of steps (walk along a few points of the yard's ways or her decks,
src/ai/crews/crew.js `crewNav`; act with a pose until the task is done), kept in the yard's frame, a man aboard
in the ship's and put into the yard's each step. Drawn by render/shipyardDrawing.js with the crew's drawing
(render/frigateCrew.js: full figure near, instanced stand-in farther) and their tools (adze, mallet, iron,
pit saw, plane, tar brush, pump brake, plank, canvas, papers).

**Cost** (node): at rest 0.05 ms a step, in a repair 0.1–0.15 ms (max ~1 ms when a task is planned).
Tests: test/shipyard.test.js.

## Limits

- Crew: no chanty or fiddle heard (the capstan's pawls are: audio/sound.js `capstanPawl`); some feet twist
  in the capstan's gait (its feet are the logic's points); the far stand-ins stand square to her heeled
  deck (the full figures stand upright, feet on it by the IK). Close-ups of the feet and of a staff in two
  hands have not been captured in the browser.
- The seaman's body is sculpted from the soldier's held-rifle pose: his hands keep the gloves' shape
  (drawn as skin); his feet are boots shrink-wrapped onto bare feet with shoes painted on.
- The clothes on the bare body (boatmen, voyages' seamen, taverns' keeper and locals in the `period`
  outfit, the shipwrights' aprons, the intro's `gentleman`) have not been seen in the browser; the 'period'
  outfit is a few simple pieces over the body, no cloth. Soldiers of a squad in a boat and you are still the
  soldier's and the firefighter's figure.
- The boats afloat (no running up a beach, open boats in a gale: going over ahull, no way against a gale,
  bailing and the sea anchor not drawn, the flat floor, the drawn sea unsheltered): see
  [Floating: Limits](../physics/floating.md#limits). With her people at it a launch lies to a sea anchor
  head to the seas, bracing and bailing, and rides a gale out.
- Shipyard: the men keep out of each other's way but are not the voxel walkers (no A* over the voxels, not
  hurt by fire or shot); a part of her hull's drawing gone with its voxels is not drawn again when they are
  put back; you cannot join the talk with lines of your own; only frigates (the open boats have no damage of
  this kind); one ship in hand at a time; nothing is paid. The yard at work, a repair and the hull on the
  stocks getting on have not been seen in the browser (node tests only).

## History

[PLAN3 BB](../../plans/history/plan3-ba-bz.md#phase-bb--the-frigates-crew),
[BK](../../plans/history/plan3-ba-bz.md#phase-bk--voyages-boats-from-harbour-to-harbour-their-crews-ashore),
[BL](../../plans/history/plan3-ba-bz.md#phase-bl--the-docks-and-the-shipyard),
[GO](../../plans/history/plan3-ga-gq.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups),
[GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships)
