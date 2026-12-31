# Squad tactics

How fire teams fight and move: bounding overwatch, sides, closing in and calling fire support, formations and room
clearing, ambushes, the retreat, window entry, wire, river patrols, and crews manning a vehicle by stations and orders.
How they sense and share what they see is in [senses-and-intel.md](senses-and-intel.md); what a team has drilled (the
squad's skill tree) in [skills-and-gear.md](skills-and-gear.md); historic close-order formations in
[battle-formations.md](battle-formations.md).

## Fire teams

A team (`ai/squad.js`, model `squad`) is a commander, a gunner and two riflemen. They advance on a threat by bounding
overwatch, from cover to cover (walls and crates: models `wall`, `crate`), covering each other with real rounds,
throwing grenades, crawling and firing prone when both legs are hit. Teams talk on the radio (spoken, `audio/radio.js`):
contact, the threat moving, a man down; the first team leads and sends the others to a flank, tells them to hold off or
continue, and calls a pursuit when the threat moves away. "Threat has moved, now …" is said only when it is news
(`threatNews`, `THREAT_NEWS`: moved 5 m, or a quarter of how far off it is, from where it was last said, 8 s on).

**Use:** scenario **Squad on a range** (`squadRange`); the tool *Squad: set the threat* moves the threat.
**Files:** `src/ai/squad.js`, `public/library/models/squad.json` (`src/ai/squadMen.js`), `src/audio/radio.js`.

### Sides

Each team has a *Side* param (`ai/sides.js`): *red* (the default) fight you and the blue teams; *blue* are on your side
and fight the red ones (never you: their rounds pass you by, and on a drawn patrol their guards do not take you for an
enemy); *green* is a third side against both. Teams of different sides fight each other, unless the factions file
(src/files/rules/factions.json, `ai/factions.js` `relationOf`: the sides and the nations in one file, FEAT-243) or a
story's `relation` action makes them allies or neutral: each sees the other's men as
it sees you (`ai/perception.js`: distance, light, smoke, walls, a moment to notice), the nearest one made out is its
threat and each man fires at the nearest he sees; rounds of another side crack past them (`m.shotAt`: pinned down),
knives and fists land on them too.

The leader counts **every hostile he knows of**: the ones his men see, saw in the last 30 s (`sq.known`,
`knownHostiles()`) or that a friendly team within 60 m sees; and the men standing in friendly teams fighting beside him
(within 40 m) count for his strength, so it is the team that is outnumbered that falls back (`ai/strategy.js assess`:
`a.enemies`, `a.friends`). A team that knows it is outnumbered two to one weighs it at once, even far off: it breaks
contact; pinned down or losing men, it retreats. Each team needs a call sign of its own (two teams with one call sign
are one team).

**Use:** scenario **Squad against squad** (`squadClash`): two blue teams meet a red one on a long range; outnumbered, the
red team retreats.
**Files:** `src/ai/sides.js`, `src/ai/strategy.js`.

### The lookout

Model `deck` (`models/deck.js`): a concrete deck 3 m up on pillars (width, depth and height are params), a straight
staircase up one side (a step per voxel layer, so the 3D paths of `ai/enemies.js` and the walk-through climb it) and
glass rails round it, open at the head of the stairs. It gives the world its lookouts (`world.lookouts`: the deck's
corners and the middles of its open sides, at deck height); the squads get them as `host.lookouts` (only in worlds that
have any). Before contact a rifleman climbs up to look round; on contact the gunner takes it as his overwatch when it
sees the threat, stays up while the team is within reach, and comes down by the stairs (`host.path3d`, the guards' path
finder over floors and stairs).

**Files:** `src/models/deck.js`, `src/ai/squad.js`.

## Team tactics: formations, files, splitting, rooms, floors

`ai/tactics.js` measures the ground on the squad's grid (how wide it is, the rooms, junctions).
- **Formations** (the commander decides each change and signals it by hand): far from the threat in the open the team
  moves as one: two side by side, three in a wedge, four in a diamond (a square at a halt), more in a wedge; each man
  watches his sector (front, flanks, rear). Near the threat, or under fire, he signals bounding overwatch.
- **Narrow places**: they line up in file (also while bounding: each waits for the man ahead).
- **A T in a corridor**: the commander may split the team; the gunner becomes acting commander of the other half and
  takes the other branch; they join up at the objective (or on contact).
- **Into a room** they have not cleared: they stack up beside the door, one throws a **flashbang** in (it stuns whoever
  sees it and whites out your view), and they go in right after the bang.
- **Buildings**: to reach something on another floor they work their way up (or down) by the stairs, clearing each
  floor room by room ("Clear!", "floor 1 clear").
- **Stairs and hills**: on stairs (or a steep climb) they use the stairs clips (up: knees high, leaning in; down: knees
  bent, eyes on the steps); down a steep hill outdoors they slide, seated, feet first. The guards too.

**Files:** `src/ai/tactics.js`, `src/ai/squad.js`.

## The takedown from behind

Up close (1.3 m, `REACH`) behind a man who has not noticed him: the knife across his throat and a hand over his mouth;
a cut throat (the carotids), down at once, a sound of under 30 dB.
- **When**: only from behind (more than 120° off the way he faces, `BEHIND`: he sees ~200° forward), with the knife,
  having learnt it (the military node *Takedown from behind*, which needs *Sneaking*).
- **The AI** does it in close combat when it finds itself there.

**Use:** in the walk-through **G** behind a guard who has not seen you does it instead of a punch.
**Files:** `src/ai/takedown.js` (`behind`, `canTakedown`).

## The ambush

The squad model's **Mission: ambush** gives a kill zone (*kill zone X, Z* from the team, a radius) instead of a threat to
go for. A team that has drilled it (veteran and up) lays the ambush:
- **Occupy**: a spot for each man in an arc round the zone on the team's side, 7 m out from its edge, each with a clear
  line into it (cover in front preferred); the gunner in the middle. They go there sneaking, in radio silence, lights
  off. (*Already laid when the scene starts*: each man in place, hidden.)
- **Wait**: down, still, facing the zone; hard to make out (exposure 0.12, 0.07 with the Cloak's camouflage; lying, a
  small target). They hold what they see: no contact, no patrol, no reports.
- **Lure** (*Lure*: auto with a man who has learnt the stone throw, noise, none): an enemy seen within 40 m of the zone
  but outside it gets a stone into its middle (every 12 s at most; see
  [a stone as a diversion](senses-and-intel.md#a-stone-as-a-diversion)).
- **Spring** (*Spring when*: any, half or all of those seen in the zone), or at once if one of them has made out one of
  the team, or after a long wait: "Ambush, ambush, fire!", everyone out of hiding, the threat where the enemy is; the
  squad's fight takes over. An `ambushSprung` event.
- **In open ground** a slow approach in daylight (or through thermals in fog) gives the ambush away before the zone; it
  then springs early.

**Use:** squad params *Mission*, *Ambush: kill zone X / Z / radius*, *Lure*, *Spring when*, *already laid*; scene
`ambushValley`.
**Files:** `src/ai/ambush.js`, `public/library/models/squad.json` (`src/ai/squadMen.js`).

## Closing in, the cordon, and fire support

`ai/fireSupport.js` (`CORNER`, `SUPPORT`, `stepCornered`, `pickSupport`, `requestSupport`, `stepSupport`).
- **Cornered**: a team (either side) with its enemy in sight within 45 m, the enemy hemmed in (5 of 8 ways out blocked
  within 6 m, `waysBlocked`, or a friendly team on its other side) or outnumbered two to one, reports it to all stations
  once: "All stations, Alpha: enemy cornered, grid 0055 0020, two men, static, closing in". The last words fit how far
  off the team still is (`closing`): over 20 m "28 metres out, moving up", nearer "closing in", under 8 m "going in". A
  man dropping out of sight and back does not make a new contact; only a man not reported yet does, and not within 30 s
  of the last call. Grid references are 1 m, four figures each way (`gridRef`: x, then z).
- **The cordon**: the other teams of its side on the net, not in a fight, answer and move to cut off its ways out (to
  points on its far side, spread round it).
- **Fire support**: the leader calls a sniper of his side nearby (an aimed shot, sim/wounds.js `shoot`), or a tank
  crewed by his side (its gun laid on the mark, HE: ai/tankCrew.js `fireMission`), else through the command an air
  strike: a helicopter's gun run (rockets from where it is) or a jet's (out of the sky; a flight of the side, if there
  is one, is ordered to engage), or the command's own guns ([artillery](senses-and-intel.md#the-headset-camera-and-the-commands-intel-board)).
- **The mark**: red smoke thrown on it within 30 m, else a laser on it ([laser marking](#window-entry-a-blocked-way-laser-marks-and-flares)), else a grid
  reference.
- **ETA and danger close** (`SUPPORT`): the unit acknowledges with its ETA (heli 18 s, jet 25 s, sniper 4 s, tank 8 s,
  artillery by its guns) and strikes when it is up. Every man of the caller's side within the danger radius of the mark
  (heli 30 m, jet 70 m, tank 18 m, sniper 2 m, mortars 50 m, howitzers 90 m) is pulled back out of it first; it strikes
  only once they are clear (else, after 30 s, "check fire").

**Files:** `src/ai/fireSupport.js`, `src/ai/tankCrew.js`, `src/ai/artillery.js`, `src/sim/wounds.js`.
**Limits:** the air strikes are rockets put on the mark (the helicopter's from where it is; the jet's from an off-map
run, a flight of the side ordered to engage as well); a helicopter is not flown on the run itself; the command's guns are
off the map; "cornered" is from walls round the enemy or a team on its other side, not from the ground's escape routes.

## Window entry, a blocked way, laser marks and flares

Try it: `?scenario=windowEntry` (dusk, glass breakers) and `?scenario=windowEntryNight` (no breakers: the swing in;
flares).

- **In through the windows off the roof** (ai/windowEntry.js over ai/ropeTeam.js and ai/rope.js; library/models/officeShell.json):
  each man with a rope goes to the edge over his window, ties off, throws it down; they go over together and hang braced
  beside the panes; each sets a glass breaker and on "Go!" the panes shatter at once and they go in. Or (the squad's
  *Window entry* "swing", or no breakers) each swings out from the wall and comes back in through the pane feet first.
  Inside each takes his side of the window and the leader calls the room clear. Clips: `rappelHold`, `placeBreaker`,
  `windowSwing` (operator/rig.js).
- **"This way is blocked"** (ai/blockedWay.js: `reportBlocked`, `stepBlocked`): a locked door, rubble or an obstacle,
  fire, a drop without a rope, deep water, wire; called on the radio or shouted. The mark closes the squad's grid there
  for a time and the teams that hear it reroute. A man whose route takes deep water knowingly goes in (ditching gear, or
  gearing up first).
- **Laser marking** (ai/laserMark.js, used by ai/fireSupport.js; drawn by render/soldierFx.js): the beam
  and its dot, the call with grid and description, the strike on the dot (a tank's and a sniper's fire follow it), a
  moving target followed; off when the marker is hit or loses sight (`LASER`: range 800 m). The beam is seen only
  where the air scatters it (render/soldierFx.js `beamScatter`, `BEAM_SCATTER`: smoke and dust, a thick fog
  past half): in clear air, rain and the dark only its dot on the target shows (FEAT-242).
- **The flare gun** (sim/signalFlares.js): red and green signal stars and illumination flares: the rise, the parachute,
  the drift, the light for the AI's eyes (`w.flareBeams`); one that lands burning sets fire to what it lands on; friends
  come, enemies look.

**Files:** `src/ai/windowEntry.js`, `src/ai/ropeTeam.js`, `src/ai/rope.js`, `public/library/models/officeShell.json`,
`src/ai/blockedWay.js`, `src/ai/laserMark.js`, `src/render/soldierFx.js`, `src/sim/signalFlares.js`.
History: [PLAN3 phase CA](../../plans/history/plan3-ca-cz.md#phase-ca--soldiers-in-through-the-windows-a-blocked-way-laser-marks-flares)

## The retreat: peeling back, the wounded, a wire on the door

`ai/retreat.js` is one of the leader's strategies (`ai/strategy.js`: suppress and flank, envelop, bound, defend,
withdraw, **retreat**). There is no button for it: the squad decides, signals and reports by itself
(`ai/retreatRadio.js`); once begun it is seen through.
- **Deciding**: the leader weighs, in order, and logs the first reason that holds with its facts (`sq.retreatWhy`,
  `sq.retreatLog`: `retreat:decide:<why> · <men standing, enemy strength, under fire, ammunition>`): *ordered*; *the
  commander is down*; *heavy casualties* (men down and an enemy as strong as the men standing); *outgunned* (enemy
  strength, a man 1, a vehicle 4, a helicopter 6, the dragon 8, twice theirs with heavy weapons among them, or three
  times theirs); *flanked* (enemies seen well off the line to the threat); *pinned down* (two or more men hit or with
  rounds cracking past, `m.shotAt`); *low on ammunition*. Plain numbers, two to one, give the team-by-team withdraw
  instead.
- **The word in the squad**: the leader shouts "Fall back! Fall back to the rally point!" and gives the hand signal
  (clip *signalFallBack*: arm up, circling, swept to the rear; repeated while anyone lacks the word). A man **hears** the
  shout if it carries over the din (~40 dB quiet, ~65 dB in the fight: some 10 m) less the walls between
  (`perception.js wallLoss`); he **sees** the signal when he looks over (every second or two) and has the leader in
  sight, within what the weather and the dark allow; otherwise the next man who has it **relays** it ("Rifleman two,
  fall back, pass it on!", or the signal) a second or so later. Under radio silence there is no shout, only signals. A
  man who has nothing but sees his mates pull back follows; one alone goes after a while. Each man **acknowledges**
  ("Falling back!", or a thumbs-up under silence) after his reaction time, and **no man peels back before he has the
  word** (`sq.strategy.word.men`: how, from whom, when, acknowledged).
- **Calling it in**: once the squad has it, the radio man calls all friendly stations (the retreat breaks radio
  silence): position (grid), why, the enemy's strength, kind and where, the rally point. Only teams on the same side
  hear it (`host.side`, else the men's `m.side`, else all one side; the lead's orders, reports and backup calls also go
  to friendly teams only). Each answers in turn and acts: a team **within 50 m** moves up to an overwatch beside them,
  towards the threat, and puts suppressive fire on it (`sq.supporting`); one **in contact beside them, facing the same
  way**, its flank now open, falls back too ("our flank is exposed"); one **already falling back** says so; one
  **further off** acknowledges, holds and notes the rally point. Voices go out as radio events (`audio/radio.js` speaks
  them), the lines over the men's heads (`m.signal`).
- **Rally point**: a param, else where they started (if that is behind them), else ~20 m back out of the enemy's sight;
  each man has a slot there.
- **Peeling back** (bounding overwatch backwards): one man at a time, the one nearest the enemy first, goes to the next
  cover behind the rearmost man ("Moving!" / "Covering!" / "Set!"), the others firing at what they see; on a short bound
  he backs off with his weapon up (clip *aimWalkBack*), on a long one he turns and runs. A man moves only while another
  covers.
- **A man down**: carried or left behind, by the param or (auto) by the best carrier's experience, how close the enemy
  is, whether he can still fight, how badly hurt he is and how many are left (`decideCasualty`). **Carried**: the carrier
  runs to him, slings his weapon, takes his pack off (the staged pack drop), lifts him into a fireman's carry
  (*liftCasualty* / *lifted*), walks him back slowly, unable to shoot (*fireCarry* / *carried*), puts him down at the
  rally point (*putDownCasualty* / *setDown*) and takes his weapon up again. **Left behind**: he stays where he lies and,
  if he still can, gives covering fire, prone, his aim the worse for his wounds, for as long as he has rounds.
- **The tripwire**: the last man back through a doorway (a gap in a wall on his way, room on both sides) stops, kneels
  and strings a wire across it at ankle height (`WIRE_H` 0.15 m) with a charge on the jamb (*setTripwire*; ~0.2 kg,
  `WIRE_E`), then moves on. An enemy whose feet cross it sets it off: the blast (`sim/explosions.js`), its shockwave
  (`sim/impact.js`), fragments into you. The squad's own men step over it. It is drawn (the charge, the wire) until it
  goes off.

**Use:** squad model params *Strategy on contact* (auto: the squad decides; retreat: forced, back at once; no retreat:
never), *Rally point offset X/Z*, *A man down in a retreat* (auto, carry, leave), *tripwire*. In code:
`host.retreat = { order, auto, rally, casualties, tripwire, wires, dropPack }` (`RETREAT_DEFAULTS`), or
`orderRetreat(sq, rally, why)` at any time; `host.din(p)` (dB) for the noise a shout must carry over. The rig's
*Casualty* acts show the carry (both men) and the wire.
**Files:** `src/ai/retreat.js`, `src/ai/retreatRadio.js`, `src/ai/strategy.js`.

## Wire on walls

A wall can carry barbed or razor wire along its top (its `topping`; the military camp's blast walls have barbed wire:
sim/wire.js, drawn by render/wire.js). The agents do not vault or climb over it: their parkour finds no top to stand on
where it runs and no move across it, so they go round by a gate or a gap. You can get over it, slowly, snagged and cut.

**Wire cutters** (ai/wireCut.js): a squad with no way round wire, its route finding none, sends the man with the
cutters (the leader's or the engineer's kit) to the wire where the way meets it; six seconds of snipping and a 1.4 m gap
is cut (sim/wire.js `cutWire`), the grid built again, the men sent on through it.

**Files:** `src/sim/wire.js`, `src/render/wire.js`, `src/ai/wireCut.js`.
**Limits:** the cut is drawn by the work clip only (no cutters in his hand).

## River patrols: day trips, a patrol dog, a boat on patrol

The great forest's river (`?scenario=riverPatrol`: the Fantasy world's great forest at 07:45, the sky's clock running a
minute a second; the patrols are squads with drawn paths in the fantasy scene,
public/examples/scenes/fantasy/fantasy.scene.json). The river runs west to east between two banks of rainforest (the
south bank its own strip of land down to the sea: `tools/authoring/lands/dragonIsle.js`); on its north bank the patrol base
(`library/models/riverCamp.json`: two tents, the fire, sandbags, a jetty, a footbridge on piles to the south bank).

- **A day trip** is a drawn patrol path (`ai/patrol.js` `patrolPath`, back and forth) with two stop options. `till8`
  holds the leader there till that time of day by the sky's clock (from when he gets there to the next time the clock
  shows it; if he got there more than `LATE_H` = 20 h short of the next one, it is only the stop's pause; with the clock
  standing still, the pause). `halt`: while he holds there the others take a ring of 4 m round him (spots half a step
  off the way he came, each man the free one nearest him, so nobody walks through him), each facing out, every other one
  down on a knee (sentries). Alpha leaves the camp at 08:00, Bravo at 08:15 over the bridge; both go upstream on their
  own bank in file (a rifleman on point, the leader, the gunner, the rear guard, who faces back whenever the file
  stops), halt at their turn till 15:30 and come back to the camp, where the stop till 08:00 keeps them for the night.
- **Their bank**: a guard's route (`ai/enemies.js` findPath) crosses no running water whose current would sweep him off
  (`safeToWade`, sim/wading.js: a river is forded only where shallow and slow), no standing water deeper than
  `WADE_MAX` = 0.6 m (in a world without rivers), and pays for the water it does wade (2 + 10 per metre of depth on a
  step's cost), so a team keeps to its bank; a waypoint's height is the ground's there (within 3 m). In a coarse place
  (0.5 m voxels) a voxel of ground up is a step, not a wall (`stepUp`); a diagonal step does not cut a trunk's corner
  (checked over the higher of the two floors, so a route can still step down off a ledge or a perch); a stride takes him
  past an edge to the next point of his route. A leg that takes long (thick undergrowth, the bridge) is planned again,
  not skipped; a file on the narrow bridge passes its own waiting men.
- **The undergrowth**: they push through the rainforest's leaves and twigs (slowed, the rustle and snaps heard:
  `sim/undergrowth.js`) and tread a trail in the grass (`sim/trails.js`); on contact the squad AI has them as anywhere.
- **The patrol dog** (`public/library/models/dog.json` start `range`, handler 1: Alpha's leader): it ranges ahead of the point man
  (`RANGE_AHEAD` 5 m in front, quartering ±3 m, never more than 15 m from its handler: `sim/dogs.js`), nose down; when
  the file stops it sits by its handler. What it scents (downwind of you, far) or sees, it goes to and indicates, and its
  squad looks into it. Squads take no notice of a rabbit's thump or a snake's hiss (the host's `noises`).
- **The boat** (`sim/boatPatrol.js`; any rowing or motor boat with a route drawn, `lap`, and `crewMen`; here a rowing
  boat, which turns on the spot in the narrow river): a soldier at its oars or helm (seated, posed, held there: no guard
  or squad AI moves him) takes it from its berth at the jetty up the river to the turn and back down the other side,
  between `dayFrom` and `dayTo` (07:30–18:30), made fast at the jetty between rounds, lying to at the turn; under way he
  looks from bank to bank. Seeing you, he throttles back, lies to, takes up his rifle and fires while he sees you, and
  reports it on the radio ("Boat, contact, 23 metres south-west, on the south bank, holding on the water") to the squads
  of his side: each looks into it (or moves its threat there) and answers in turn. Out of sight for 12 s, he goes on.

**Use:** the patrol panel shows and edits both patrols (pause, hold till, halt per waypoint); path syntax
`"x,z opts; …"` with opts `4s` (pause), `till8` / `till13:30`, `halt`, `look`, `crouch`, `walk` / `patrol` / `run`.
**Files:** `src/ai/patrol.js`, `src/ai/enemies.js`, `src/sim/wading.js`, `src/sim/dogs.js`, `src/sim/boatPatrol.js`,
`public/library/models/riverCamp.json`, `tools/authoring/lands/dragonIsle.js`.

## Crews at stations on a moving object

A group can man a vehicle: its members stand at **stations** in the object's own frame, are set to work by **orders**
that are data, and work it through its **machine** (its pivots and controls by name) by their clips' acts. The ship's
crew is the first ([vehicles.md](../vehicles/ship-crew-and-voyages.md#the-frigates-crew));
the submarine's men have home stations too.

- **Stations** (ai/stations.js): a provider names an object's stations in its frame (`registerStations(test, list)`,
  `station(id, at, facing)`; `stationsOf(obj)`, cached; `stationAt(obj, id)`; `matchStations(obj, pattern)`: `*` within
  a dot, `**` across). A formation slot `station:<id or pattern>` (the `stations` formation of ai/groups.js; its `slots`
  kept only when given) puts a member there (`slotStations`, `m.stationSlot`); where it is in the world is
  `obj.toWorld` of it (`stationWorld`, `memberWorld`), so the man goes round and heels with her; `holdStation` walks him
  back to it.
- **Orders** (ai/orders.js): `{ id, order, priority, when, arg, o, claim { role, strict, n, min, near }, do, drives {
  control, by: 'share' | 'man', rate, ratePerMan, max }, preempt [{ after, below }] }`. `normalizeOrder` fills it;
  `mergeOrders(defaults, group's)` merges field by field; `pickMembers(men, spec, { busy, at, t })` takes the free men
  (by the claim's roles in order, then nearest), then men off tasks of a lower priority (none counts 0) as its `preempt`
  rules allow with time; `driveRate(drives, working, total)` is the rate the control is driven at; `whenHolds(order,
  ctx)` for a standing order (`ORDER_WHENS`: ordered, start, underWay, atAnchor, fire, leaks, quarters). A group's
  `behaviour.orders` (kept only when given) is merged over its vessel's.
- **A machine** (ai/machineOps.js): `machineOf(obj)` gives its `{ pivots, controls }`; `operate(machine, binding, …)`
  for a binding `{ act, control, args, with }` (a control called) or `{ act, pivot, set | by }` (a pivot set or moved,
  clamped); `actHandlers(machine, bindings, extra)` makes the plan step's `on` table so a clip's act strikes it;
  `drivePivot(machine, name, rate, dt)`.
- **Short-handed** (ai/crewSkills.js `shortHandedK(have, need)` = (need / have)^0.7 in [1, 2.6]; `crewTimeK` = `timeK`
  × it): a crew short of men takes longer.
- **Group files**: a group's `behaviour.vessel` (`frigate`, `submarine`) makes it a vessel's crew: placed
  (public/library/models/agentGroup.json) it is the vessel carrying it (groups.js `groupVehicles`). In the library: *Ships' crews*,
  frigate-crew and gun-crew (src/ai/crews/crewGroups.js).

**Files:** `src/ai/stations.js`, `src/ai/orders.js`, `src/ai/machineOps.js`, `src/ai/crewSkills.js`, `src/ai/groups.js`,
`src/models/groupExpand.js` (`public/library/models/agentGroup.json`), `src/ai/crews/crewGroups.js`.
History: [PLAN3 phase GO](../../plans/history/plan3-ga-gq.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups)

## Groups of groups and fleets

(FEAT-193.) A group's member may be a group (a sub-group) or a vessel with her crew
([a group's members](../editor/groups.md#a-group)); `src/ai/fleets.js` is their chain of command, pure logic, its
numbers in `src/files/rules/fleets.json`.

- **The tree** (`commandTree(g, { groups, lib })`): a node per group (level `fleet` when it holds vessels or fleets,
  else `group`, its own men counted), per vessel (`vessel`) and under each vessel her officers' **divisions**
  (`orders.officers`: the sailing master's sails and braces, the gunner's guns' crews, the lieutenant of the
  boarders), her crew's men shared out to them by their roles (`bindCrew`).
- **Orders down the chain** (`giveOrder`): captain → officers → sub-groups → men. A fleet's order (`lineAhead`,
  `lineAbreast`, `close`, `engage`, `board`, `breakOff`) goes to its squadrons and vessels; each vessel's becomes
  her strategy (`orders.fleet`: close → the weather gauge, engage → rake, …) and that her captain's order
  (`orders.vessel[*].captain`: src/ai/commanders/battle.js `captainOrder` engage, board, flee; none in line ahead)
  and each officer's (a crew order of src/ai/crews/crew.js, `hold` or `standBy`), set on his men (`m.fleetOrder`).
  Every step is logged on the root (`log`: `{ t, level: fleet | vessel | officer | men | morale, from, to, order }`).
- **Morale up and down** (`stepVesselMorale`, `stepCommand`): a vessel's level by ai/groupMorale.js (her crew's men
  down since the last look, round shot striking her, outnumbered within `morale.reach`; struck, sunk or taken:
  broken outright); a parent's is its members' weighted by their men (`weightedLevel`), and it breaks under its
  `breakAt` or when `breakShare` of them (by men) are broken. A parent breaking shakes its vessels (`shock` off
  their levels, broken if that takes them under theirs) and passes `breakOff` down whatever it was told (its
  standing order kept); rallied, it passes its standing order down again.
- **A vessel's strategies** (src/ai/strategy.js `VESSEL_STRATEGIES`, `chooseVesselStrategy(order, vesselAssess(…))`):
  line ahead, the weather gauge, raking, closing to board, breaking off; broken she breaks off whatever the order,
  short of men (under `strategy.men` × his) she rakes instead of boarding, far and to leeward she works up for the
  gauge first.
- **At sea** (src/ai/commanders/fleet.js): `bindFleet(sim, def, ships)` binds a fleet's vessels to her frigates (the
  scene's, tagged by `groupVehicles`: `bindSceneFleets`, once, from `stepWorldFleets`, the
  ships' world step after the frigates', src/vehicles/ship/register.js, which steps `world.fleets`); `fleetOrder(sim, fleet, order, { enemy })`; every `every.think` s
  each ship's morale is read off her, the chain's rolled up and down, and each vessel's strategy carried out by her
  captain and crew; in line ahead her sailing master steers for her station `line.spacing` m astern of the ship
  ahead (ai/tactics.js `lineStations`). Her enemy: the ship at her own place in the enemy fleet's line, else the
  nearest hostile; once boarding or boarded her order stands.

**Files:** `src/ai/fleets.js`, `src/ai/commanders/fleet.js`, `src/ai/strategy.js`, `src/ai/tactics.js`,
`src/ai/groups.js`, `src/files/rules/fleets.json`; test/fleets.test.js (two fleets in line: one breaks on morale,
the other boards). **Limits:** a crew group's own sub-groups are not divisions of her (her divisions are the rules'
officers); the strategies' weather gauge and raking are her captain's own closing (up wind of him, across his bow),
not a separate manoeuvre; no line abreast station-keeping (`lineAbreast` keeps line ahead); a fleet's order is
given by code or a test (no Story or editor control yet); not seen in the browser.

## Known limits

- Gas thrown back: you pick it up and throw it at once (no held canister, no burn of your hand beyond a little health).
- Fire support and wire cutters: see their sections above.
