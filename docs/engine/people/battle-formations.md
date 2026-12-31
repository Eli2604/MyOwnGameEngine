# Historic battle formations

Bodies of men that fight as one: the Roman cohort's shield wall and testudo, the phalanx and the pike square, the
steppe's horse archers in their cantabrian circle, and a line of archers loosing volleys. The logic is pure
(`ai/formations.js`: no three.js, no world; test/formations.test.js); `sim/formations.js` runs it on the world with the
shared systems (the one projectile and hit, the ballistics of a surface, riding, the flung body, the solid bodies).
Modern fire teams are in [squad-tactics.md](squad-tactics.md); groups and their editor in the 👥 Groups mode.

History: [PLAN3 phase EM](../../plans/history/plan3-ea-en.md#phase-em--historic-battle-formations)

## The kinds

`DRILLS` (ai/formations.js):

| kind | what it is | spacing | pace (m/s) | wheel (rad/s) | its men |
|---|---|---|---|---|---|
| `testudo` | shields locked in front (the front rank), at the sides (the outer files), behind (the rear rank) and overhead (everyone else, tilted ~20° to the front like roof tiles) | 0.72 m | 0.75 | 0.1 | legionaries (scutum, pilum, gladius) |
| `shieldWall` | a line, the front rank's shields square, the second's high over their heads | 0.8 m | 1.1 | 0.15 | legionaries |
| `phalanx` | ranks of pikes (the 5.5 m sarissa): the first five levelled, the rest up; points only at its front | 0.95 m | 1.0 | 0.06 | pikemen (sarissa, a small aspis) |
| `pikeSquare` | rings from its edge inwards, the outer two levelled and facing out on every side | 1.0 m | 0.45 | 0.04 | pikemen |
| `cantabrian` | horse archers riding a loop (radius 16 m) whose near edge stays 32 m from the target | 7 m | 7 (a canter; 12 to catch up) | — | horse archers (composite bow) |
| `volleyLine` | archers in a line, a volley together every ~6 s, loosed high (≥ 26°) past 40 m | 1.6 m | 1.2 | 0.2 | archers |

## The drill

`newFormation(kind, men, o)`, `order(F, what, arg)`, `stepDrill(F, dt, { rough, contact, underFire })`.
- **Slots** (`drillSlots`): ranks and files in its own frame (the front −z); each slot a rank, a file, a face, a stance.
- **Placing** (`placeBySkill`): the best in the front rank and on the outer files, the next best closing the rear, the
  rawest inside.
- **Orders** (`ORDERS`): **form**, **advance** (in step, to a point or straight on; turning towards it no faster than it
  wheels), **halt**, **wheel** (the whole front turned at its wheel rate), **close**, **open** (the ranks out to 1.8× to
  throw the pila, closed again 6 s on), **charge** (at its run), **retreat** (back, still facing the enemy).
- **Gaps**: a man down is replaced by the next of his file (`fillGaps`; the square's and the loop's rings from the ring
  inside). In action (under fire or at grips within the last 10 s) the front rank is relieved every 45 s
  (`relieveFront`: the first two of each file change places).
- **Broken ground** under its front (the floor's rise across it, sim/formations.js `roughAt`) slows it and, for pikes,
  loses its order: the cohesion drops, the hedge's reach with it, and some points go up.

## Shields by their angle and stuff

`shieldNormals`, `shieldCover(F, k, d)`, `shieldStrike(F, k, d, v, E, rand)`. Each stance holds its shield (and a
testudo's roof over the ranks in front). The best normal facing the missile (seen at more than ~10° from edge-on) is
struck, through the one impact model (sim/ballistics.js `resolveImpact`):
- the face it meets decides a glance (`hide` over wood on a scutum, critical angle ~27° for an arrow at 50 m/s; 10% of
  it the iron boss; an aspis bronze);
- else the plies it must go through, longer the slanter it comes: a scutum stops ~74 J square on; an 80 J war arrow
  pokes its point through and does no harm (`HARMLESS` 20 J); a pilum's 320 J comes through and wounds.
- Raw men's shields are not locked edge to edge: a gap one time in 2–3 (0.04 + 0.4 × (1 − drill), more with the
  cohesion lost).

`MISSILES`: an arrow 65 g at 50 m/s, a pilum 2 kg at 18 m/s, a sling stone 50 g at 30 m/s (`missileE` their energy).

## The hedge of pikes and the horse

`pikeFront(F, p)`: how far a point is from the points on a face that has them (a phalanx has none at its flanks or
rear). `horseAtPikes(v, dist, will)`: a horse notices the points 6 m + 0.8 s of its way off; if it can stop (v²/2a,
a = `HORSE_BRAKE` 6.5 m/s²) it refuses: it rears and bolts away (ai/riding.js, its spook). Carried on (too fast, or
driven on: a barded war horse at the gallop one approach in four, less each time it has refused) it is impaled among
them: it dies, its rider is thrown over its neck (sim/flung.js `fling`), the pikeman it comes onto knocked down.

## The horse archers

`circleGoal(F, k, t, target)`, `bowShot(p, yaw, target)`, `stepHorseArchers(F, dt, enemy)`.
- The loop's centre stands out from the target on the side they came from, each rider spaced round it, ridden the way
  that has the target on his left (the bow hand's side) as he passes its near edge; he shoots as he passes ('left', the
  target 12–75 m off and on his left), and the next takes his place.
- When the enemy comes out at them (its pace towards the loop over 1.5 m/s) they **feign a retreat**: the loop slides
  away at 7 m/s for 9 s, shooting back over the rump (the Parthian shot: 'back', the target behind him), then they turn
  and circle again. When it breaks they **close** on its fleeing men with the sword.
- On the world each rider's horse is ridden to his point (ai/riding.js `rideHorse`: its gaits, its turning), his arrow
  led on a moving man and spread by the range and his skill.

## Morale

`stepMorale(F, dt, { hits, blocked, losses, flank, charge, contact, victory })`: wounds, men lost, the din of missiles
on the shields (the raw only), cavalry charging it (a pike formation shrugs it off), a threat at its flank, being at
grips, each take it down, the more the rawer the men; quiet, drilled men get it back. It breaks below
0.12 + 0.28 × (1 − drill), or with too few left: its men run from the enemy (still the formation's: away at a run, the
arrows still finding them).

## Members by skill

The skill tree's **Drill** discipline (ai/skills.js: close order; the shield wall; the testudo; the pilum; pike drill;
the pike square; horse archery (needs riding and the bow); command of a formation). A man's drill for a kind
(`drillSkill`) is that discipline's share with its node for the kind most of it; the formation's drill is its men's
mean. The archetypes `legionary`, `phalangite` (a pikeman) and `horseArcher` (ai/archetypes.js: their sculpts, kits and
outfits) and the agents Legionary, Pikeman and Horse archer (ai/agents.js). See
[skills-and-gear.md](skills-and-gear.md) and [humans-and-archetypes.md](humans-and-archetypes.md).

## In the editor

**Use:** 👥 Groups: the kinds **Cohort** (foot in close order) and **Horse** (a troop of riders); the six shapes beside
the line, wedge, column, circle, herd and cloud (ai/groups.js `FORMATIONS`, `formationSlots`: the leader at the origin as
in the others); the behaviour **Drill** (`behaviour.drill`: its first order, the next and after how long; the threat is
its target), played in the preview (ai/groupBehaviour.js `drill`: each man walked to his slot, turned to its face, posed
in its stance); presets Roman cohort (testudo), Pike square, Horse archers. Placed in a scene the group is a formation in
Play (public/library/models/agentGroup.json → public/library/models/formation.json, its men as designed).

The **Formation** object (public/library/models/formation.json) on its own: kind, men, men abreast, side, drill (raw, regular, veteran,
mixed), facing, first order, then, after, target.

## On the world

`sim/formations.js` `stepFormations` runs every step, after the animals and before the flung bodies.
- The men of one formation object (`e.drill`: key, kind, slot, orders, target) are made into a formation once, taken
  from their own AI (`actTask 'drill'`, `guardCtl`: the renderer plays `e.anim`; not enlisted in the guards' squads:
  ai/enemies.js `enlist` leaves out `e.drill`) and its riders' horses from sim/mounts.js (`cav.drill`: it places the
  riders and leaves the reins here).
- Its orders run on their timeline (the next after `after` s: advance and charge on the target or the nearest enemy
  formation). The drill's own answers: a cohort with pila opens its ranks at 24 m, its first two ranks throw, it closes
  and charges 7 s later; a column galled by horse archers (4 wounds within ~15 s) goes out after them for 12 s, then on
  its way; a line of archers looses its volleys at the nearest enemy formation in 8–150 m.
- Missiles are plain arrows of the one projectile (`loose(sim, by, from, to, o)`: `w.projectiles` `type: 'arrow',
  plain`: no burning rag, gone when it strikes a man or a shield, lying 15 s where it lands; its flight solved for its
  speed and elevation) and hit the one way (ai/enemies.js `hit` → `drillHit`: a glance flies on off the shield; a man's
  own formation is not hit by its own volleys).
- The front strikes what is within its reach (a sword 1.5 m, a levelled pike 4.4 m) in front of it.
- Events: `order`, `volley`, `pila`, `shieldHit` { outcome: glance | stuck | through }, `drillStrike`, `horseRefuses`,
  `impaled`, `formationBroken`.

## Drawn

operator/rig.js: the clips `shieldFront`, `shieldOver`, `shieldHigh`, `shieldRest`, `shieldSide`, `shieldBack`,
`pikeLevel`, `pikeUp` (each with a `…Walk` in step, except `shieldHigh` and `shieldRest`), `pilumThrow`, and on
horseback `horseBow` (drawn to his left) and `horseBowBack` (turned back over the rump); the outfits `legionary` (galea,
lorica's bands, the tunic's skirt, the scutum), `phalangite` (bronze helmet, linothorax, aspis, the sarissa) and
`horseArcher` (cap, quiver). The shield and the pike are the outfit's, held where the clip's stance holds them
(`setDrillStance`, `DRILL_HOLD`). Far off, or past the full figures' cap (render/people.js), a formation's men on foot
are the far crowd (render/crowdFigures.js), a shield on their arm.

## Cost

The showcase's armies (133 men and 8 riders in five formations, 6 knights): the formations' own step 0.1–0.4 ms in node,
1–1.5 ms in the browser (`FORMATION_COST`). Keeping its men out of the guards' squads matters: enlisted, the 139 made 13
squads of four, each looking at every enemy every step (535 ms a step in node against 41 ms without).

## The showcase

`battleFormations` (public/examples/scenes/battleFormations/; its film: 🎬 Movie or `?scene=battleFormations&as=movie`):
the cohort in testudo advancing under a line of archers' volleys, the pike square holding against six knights, eight
horse archers circling a column on the march.

## API

ai/formations.js `DRILLS`, `ORDERS`, `SHIELDS`, `MISSILES`, `drillSlots`, `newFormation`, `order`, `stepDrill`,
`slotWorld`, `fillGaps`, `relieveFront`, `stepMorale`, `shieldNormals`, `shieldCover`, `shieldStrike`, `pikeFront`,
`horseAtPikes`, `circleGoal`, `bowShot`, `stepHorseArchers`, `drillSkill`, `placeBySkill`; sim/formations.js
`stepFormations`, `drillHit`, `loose`, `FORMATION_COST`.

**Files:** `src/ai/formations.js` (pure drill logic), `src/sim/formations.js` (on the world), `public/library/models/formation.json` (`src/ai/drillMen.js`),
`src/models/groupExpand.js` (`public/library/models/agentGroup.json`), `src/ai/groups.js`, `src/ai/groupBehaviour.js`, `src/operator/rig.js` (clips, outfits).

## Limits

- The men inside a testudo cannot fight out of it (only its front rank strikes, and only when it charges).
- A phalanx falling apart on broken ground is tested (test/formations.test.js) but the showcase's plain is flat.
- The far crowd's figures carry a shield but no pike.
- A man's shield is the stance's, not a body of its own (a missile glances by the stance's normal; nothing knocks a
  shield aside).
- Horses do not mill and push against the square (they refuse, bolt and come again).
- The horse archers' loop meets the world's edge as a wall.
