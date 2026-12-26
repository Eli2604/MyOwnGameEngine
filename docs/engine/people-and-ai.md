# People and AI: soldiers, squads and skills

This page was split by subject into [people/](people/README.md). It is kept as an index so that old links and code
comments that cite its sections still land: every old section heading is below, with where its content is now.
The new files describe the engine as it is now; the history is in [PLAN3](../plans/PLAN3.md) and in git, and what
the rewrite dropped as out of date is listed in [dropped-people.md](../plans/history/dropped-people.md).

## The new files

- [people/humans-and-archetypes.md](people/humans-and-archetypes.md): humans, archetypes, the operator figure, the character Rig
- [people/anatomy.md](people/anatomy.md): the body inside, physiology, x-ray and echo vision
- [people/body.md](people/body.md): skeleton, muscle, fat and skin, sculpting, body design, jiggle, digits
- [people/hair-and-faces.md](people/hair-and-faces.md): grooming, faces, how people are drawn
- [people/clothes-and-kit.md](people/clothes-and-kit.md): clothes by patterns, kit, worn objects
- [people/weather-and-harm.md](people/weather-and-harm.md): weather and traces on the body, what can happen to a body
- [people/magic.md](people/magic.md): spells, telekinesis, the pass-through spell
- [people/skills-and-gear.md](people/skills-and-gear.md): skill trees, gear, experience, training
- [people/senses-and-intel.md](people/senses-and-intel.md): senses, cameras, radios, the intel board
- [people/squad-tactics.md](people/squad-tactics.md): fire teams, tactics, the retreat, crews at stations
- [people/battle-formations.md](people/battle-formations.md): historic battle formations
- [people/combat-and-weapons.md](people/combat-and-weapons.md): weapons, solid bodies, close combat, martial arts
- [people/climbing-parkour-ropes.md](people/climbing-parkour-ropes.md): climbing, parkour, ropes
- [people/city-and-crowds.md](people/city-and-crowds.md): the city's people, police and riots, crews ashore

## Old sections

### Soldiers: the operator rig and fire teams

Humans, archetypes, the operator figure and the Rig: [people/humans-and-archetypes.md](people/humans-and-archetypes.md) ([humans](people/humans-and-archetypes.md#humans), [archetypes](people/humans-and-archetypes.md#archetypes), [dressed for where they are](people/humans-and-archetypes.md#people-dressed-for-where-they-are), [sculpted for the role](people/humans-and-archetypes.md#sculpted-for-the-role), [the operator figure](people/humans-and-archetypes.md#the-operator-figure), [the character Rig](people/humans-and-archetypes.md#the-character-rig)). Swords: [combat-and-weapons.md](people/combat-and-weapons.md#swords). The skill tree: [skills-and-gear.md](people/skills-and-gear.md#skill-tree). Fire teams and sides: [squad-tactics.md](people/squad-tactics.md#fire-teams), [sides](people/squad-tactics.md#sides).

### The body inside: anatomy, x-ray and echo vision (sim/anatomy.js, render/anatomyVision.js)

[people/anatomy.md](people/anatomy.md#segments-and-structures): segments and structures, [physiology](people/anatomy.md#physiology-what-the-wounds-do), [x-ray and echo vision](people/anatomy.md#x-ray-and-echo-vision).

### Checked against real anatomy: the reference (PLAN3 DQ)

[people/anatomy.md, the anatomy reference](people/anatomy.md#the-anatomy-reference).

### His body: the skeleton's proportions (sim/body.js)

[people/body.md, skeleton proportions](people/body.md#skeleton-proportions).

### His muscle, fat and skin, and brush sculpting (sim/bodyLayers.js, sim/bodySculpt.js)

[people/body.md, muscle, fat and skin](people/body.md#muscle-fat-and-skin), [brush sculpting](people/body.md#brush-sculpting), [the sculpt mode](people/body.md#the-sculpt-mode).

### His hair and a creature's coat: grooming (sim/groom.js, operator/hairGroom.js, render/furGroom.js)

[people/hair-and-faces.md, grooming](people/hair-and-faces.md#grooming-hair-and-a-creatures-coat).

### His clothes by patterns (sim/clothPattern.js, sim/clothDrape.js, operator/clothFigure.js)

[people/clothes-and-kit.md, clothes by patterns](people/clothes-and-kit.md#clothes-by-patterns).

### The weather on his body, hair, fur and clothes (sim/bodyWeather.js, render/bodyWeatherFx.js)

[people/weather-and-harm.md, weather on the body](people/weather-and-harm.md#weather-on-body-hair-fur-and-clothes).

### Traces up close: wet, mud, stains and sand where they touched (sim/traceMap.js, PLAN3 GT, FEAT-197)

[people/weather-and-harm.md, traces up close](people/weather-and-harm.md#traces-up-close).

### Faces that move

[people/hair-and-faces.md, faces that move](people/hair-and-faces.md#faces-that-move).

### His face sculpted: eyes, mouth, teeth, brows, the woman's head (sim/faceSculpt.js, rig/facePanel.js)

[people/hair-and-faces.md, the face sculpt](people/hair-and-faces.md#face-sculpt).

### The takedown from behind (ai/takedown.js)

[people/squad-tactics.md, the takedown from behind](people/squad-tactics.md#the-takedown-from-behind).

### A stone as a diversion

[people/senses-and-intel.md, a stone as a diversion](people/senses-and-intel.md#a-stone-as-a-diversion).

### A mirror round the corner (ai/peek.js)

[people/senses-and-intel.md, a mirror round the corner](people/senses-and-intel.md#a-mirror-round-the-corner).

### What a team has drilled: the squad's skill tree (ai/squadSkills.js)

[people/skills-and-gear.md, the squad's skill tree](people/skills-and-gear.md#the-squads-skill-tree).

### The ambush (ai/ambush.js)

[people/squad-tactics.md, the ambush](people/squad-tactics.md#the-ambush).

### Radios that can be shot (ai/comms.js)

[people/senses-and-intel.md, radios that can be shot](people/senses-and-intel.md#radios-that-can-be-shot).

### Magic and telekinesis (ai/magic.js, ai/telekinesis.js)

[people/magic.md, spells, focus and telekinesis](people/magic.md#spells-focus-and-telekinesis).

### Rock climbing (models/climbRock.js, ai/climb.js, player/climb.js)

[people/climbing-parkour-ropes.md, rock climbing](people/climbing-parkour-ropes.md#rock-climbing).

### Climbing technique: the rules the climbers follow (ai/climbTech.js, ai/climbPlan.js)

[people/climbing-parkour-ropes.md, climbing technique](people/climbing-parkour-ropes.md#climbing-technique).

### The headset camera and the command's intel board (ai/intel.js)

[people/senses-and-intel.md, the headset camera and the intel board](people/senses-and-intel.md#the-headset-camera-and-the-commands-intel-board).

### Closing in, the cordon, and fire support (ai/fireSupport.js)

[people/squad-tactics.md, closing in, the cordon and fire support](people/squad-tactics.md#closing-in-the-cordon-and-fire-support).

### Squads: senses, the commander's calls, cover

[people/senses-and-intel.md, squads find their enemy](people/senses-and-intel.md#squads-find-their-enemy).

### Senses: sight and hearing for every agent; peeking; flashlights

[people/senses-and-intel.md, perception](people/senses-and-intel.md#perception-sight-and-hearing-for-every-agent), [peeking](people/senses-and-intel.md#peeking), [flashlights](people/senses-and-intel.md#flashlights).

### Reflections, glass and the light

[people/senses-and-intel.md, reflections, glass and the light](people/senses-and-intel.md#reflections-glass-and-the-light).

### Security cameras and their power

[people/senses-and-intel.md, security cameras](people/senses-and-intel.md#security-cameras-and-their-power).

### Soldiers: expertise, ammunition, armour, the knife

[people/skills-and-gear.md, expertise, ammunition, armour and the knife](people/skills-and-gear.md#expertise-ammunition-armour-and-the-knife).

### Weapons: how each is held, and what it lets a man do

[people/combat-and-weapons.md, how each weapon is held](people/combat-and-weapons.md#how-each-weapon-is-held).

### Weapons as things: magazines, cases, reloads, attachments (ai/weaponState.js, ai/attachments.js; PLAN3 CV)

[people/combat-and-weapons.md, weapons as things](people/combat-and-weapons.md#weapons-as-things-magazines-cases-reloads-attachments).

### Solid bodies: one step for every body (sim/bodies.js; PLAN3 DX)

[people/combat-and-weapons.md, solid bodies](people/combat-and-weapons.md#solid-bodies).

### Hand-to-hand: boxing and judo

[people/combat-and-weapons.md, hand-to-hand](people/combat-and-weapons.md#hand-to-hand-boxing-and-judo).

### Throws as bodies (ragdolls)

[people/combat-and-weapons.md, throws as bodies](people/combat-and-weapons.md#throws-as-bodies-ragdolls).

### Close combat beyond the blow: disarms, kicks, takedowns, counters (ai/closeCombat.js; PLAN3 ES)

[people/combat-and-weapons.md, close combat](people/combat-and-weapons.md#close-combat-beyond-the-blow-disarms-kicks-takedowns-counters).

### The martial arts: tricking, capoeira, kung fu (ai/martialArts.js; PLAN3 FB)

[people/combat-and-weapons.md, the martial arts](people/combat-and-weapons.md#the-martial-arts-tricking-capoeira-kung-fu).

### Parkour wall moves: wall run, wall flip, tic-tac, cat leap (ai/wallMoves.js; PLAN3 FB)

[people/climbing-parkour-ropes.md, parkour wall moves](people/climbing-parkour-ropes.md#parkour-wall-moves-wall-run-wall-flip-tic-tac-cat-leap).

### Gear: carrying, switching, dropping, picking up; experience

[people/skills-and-gear.md, gear](people/skills-and-gear.md#gear-carrying-switching-dropping-picking-up), [experience](people/skills-and-gear.md#experience).

### Parkour: over, up and down obstacles (ai/parkour.js, operator/rig.js)

[people/climbing-parkour-ropes.md, parkour](people/climbing-parkour-ropes.md#parkour-over-up-and-down-obstacles).

### Team tactics: formations, files, splitting, rooms, floors

[people/squad-tactics.md, team tactics](people/squad-tactics.md#team-tactics-formations-files-splitting-rooms-floors).

### River patrols: day trips, a patrol dog, a boat on patrol

[people/squad-tactics.md, river patrols](people/squad-tactics.md#river-patrols-day-trips-a-patrol-dog-a-boat-on-patrol).

### Ropes and cables: rappelling, fast-roping, the zipline

[people/climbing-parkour-ropes.md, ropes and cables](people/climbing-parkour-ropes.md#ropes-and-cables-rappelling-fast-roping-the-zipline).

### The rope drill: overwatch on a descent, ropes as gear, the team rope-down

[people/climbing-parkour-ropes.md, the rope drill](people/climbing-parkour-ropes.md#the-rope-drill-overwatch-on-a-descent-ropes-as-gear-the-team-rope-down).

### Window entry, a blocked way, laser marks and flares

[people/squad-tactics.md, window entry](people/squad-tactics.md#window-entry-a-blocked-way-laser-marks-and-flares).

### The retreat: peeling back, the wounded, a wire on the door

[people/squad-tactics.md, the retreat](people/squad-tactics.md#the-retreat-peeling-back-the-wounded-a-wire-on-the-door).

### Wire on walls

[people/squad-tactics.md, wire on walls](people/squad-tactics.md#wire-on-walls).

### The city's life: residents and traffic

[people/city-and-crowds.md, the city's life](people/city-and-crowds.md#the-citys-life-residents-and-traffic).

### The city's police and riots

[people/city-and-crowds.md, the city's police and riots](people/city-and-crowds.md#the-citys-police-and-riots).

### Voyages: crews ashore

[people/city-and-crowds.md, voyages: crews ashore](people/city-and-crowds.md#voyages-crews-ashore).

### Their clothes: seamen and villagers of the age

[people/city-and-crowds.md, seamen's and villagers' clothes](people/city-and-crowds.md#seamens-and-villagers-clothes).

### While the figures load: the stand-ins (render/crowdFigures.js)

[people/city-and-crowds.md, stand-ins while the figures load](people/city-and-crowds.md#stand-ins-while-the-figures-load).

### The climbing gym's people: members, belayers, the bar (sim/climbGym.js; PLAN3 DR)

[people/climbing-parkour-ropes.md, the climbing gym's people](people/climbing-parkour-ropes.md#the-climbing-gyms-people-members-belayers-the-bar).

### Recoil, fragments and falling masonry on a man (PLAN3 DC)

[people/weather-and-harm.md, recoil, fragments and falling masonry](people/weather-and-harm.md#recoil-fragments-and-falling-masonry).

### What can happen to a body, the senses dulled, spells aimed and unseen (PLAN3 DF)

[people/weather-and-harm.md, what can happen to a body](people/weather-and-harm.md#what-can-happen-to-a-body); [invisibility](people/magic.md#invisibility) and [spells aimed at a place](people/magic.md#spells-aimed-at-a-place) in magic.md.

### The pass-through spell: a wall made fluid for a while (sim/passThrough.js; PLAN3 ER)

[people/magic.md, the pass-through spell](people/magic.md#the-pass-through-spell).

### Crews and groups by their skills; training; securing a vehicle (PLAN3 DG)

[people/skills-and-gear.md, crews and groups by their skills](people/skills-and-gear.md#crews-and-groups-by-their-skills), [training](people/skills-and-gear.md#training), [securing a vehicle](people/skills-and-gear.md#securing-a-vehicle).

### Drawn: one way of drawing people (render/people.js; PLAN3 ED)

[people/hair-and-faces.md, one way of drawing people](people/hair-and-faces.md#one-way-of-drawing-people).

### One ladder for a human: faces that live, skin, goosebumps (render/people.js; PLAN3 ET)

[people/hair-and-faces.md, one ladder for a human](people/hair-and-faces.md#one-ladder-for-a-human).

### Body design: a human from the skeleton out (sim/bodyDesign.js; PLAN3 FH)

[people/body.md, body design](people/body.md#body-design).

### Fat and muscle that jiggle (operator/rig.js `jiggleStep`, sim/softBodies.js `jiggle`)

[people/body.md, fat and muscle that jiggle](people/body.md#fat-and-muscle-that-jiggle).

### Digits, muscles that work and the LOD per joint (operator/figureDetail.js, rig/rigDetail.js; PLAN3 HA, FEAT-202)

[people/body.md, digits, working muscles and the LOD per joint](people/body.md#digits-working-muscles-and-the-lod-per-joint).

### What a design does in the simulation (`bodyPhysics`, `physOf`)

[people/body.md, what a design does in the simulation](people/body.md#what-a-design-does-in-the-simulation).

### What an agent carries and wears (ai/agentKit.js, operator/kitGear.js; PLAN3 EV)

(FEAT-313: a tool in hand with a grip rig, the miner's pickaxe and the shaman's torch, `tools.rig.json` `pickaxe`,
`torch`, is held by its grips as the weapons are: `operator/heldItems.js` `GRIP_RIGS`, `shaftGrip`.)

[people/clothes-and-kit.md, what an agent carries and wears](people/clothes-and-kit.md#what-an-agent-carries-and-wears).

### Worn objects: the library's, at attach points (FEAT-198; PLAN3 GU)

[people/clothes-and-kit.md, worn objects](people/clothes-and-kit.md#worn-objects-at-attach-points).

### Garments of other figures: a piece worn by another (FEAT-204; PLAN3 HD)

[people/clothes-and-kit.md, garments of other figures](people/clothes-and-kit.md#garments-of-other-figures).

### Historic battle formations (ai/formations.js, sim/formations.js; PLAN3 EM)

[people/battle-formations.md](people/battle-formations.md#historic-battle-formations).

### Crews at stations on a moving object, orders as data, working a machine (PLAN3 GO)

[people/squad-tactics.md, crews at stations](people/squad-tactics.md#crews-at-stations-on-a-moving-object).

### Known limits

Each file lists its limits with its subject (the **Limits:** lines). The old list went to: the period figures → [clothes-and-kit.md](people/clothes-and-kit.md#clothes-by-patterns) and [city-and-crowds.md](people/city-and-crowds.md#seamens-and-villagers-clothes); weapons as things → [combat-and-weapons.md](people/combat-and-weapons.md#weapons-as-things-magazines-cases-reloads-attachments); x-ray pose → [anatomy.md](people/anatomy.md#x-ray-and-echo-vision); intel board → [senses-and-intel.md](people/senses-and-intel.md#the-headset-camera-and-the-commands-intel-board); sculpted archetypes → [humans-and-archetypes.md](people/humans-and-archetypes.md#sculpted-for-the-role); fire support, wire cutters, gas thrown back → [squad-tactics.md](people/squad-tactics.md#closing-in-the-cordon-and-fire-support); magic → [magic.md](people/magic.md#limits); what can happen to a body → [weather-and-harm.md](people/weather-and-harm.md#what-can-happen-to-a-body); slow figure loads and the stand-ins → [city-and-crowds.md](people/city-and-crowds.md#stand-ins-while-the-figures-load).
