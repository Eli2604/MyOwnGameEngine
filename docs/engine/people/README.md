# People: bodies, clothes, behaviour

How the engine's people work: what a human is, his body and what is drawn of it, what he wears and carries, how
he senses, fights, climbs and works with his squad, and the people of the city and the voyages. Each file describes
the engine as it is now: what a part does, how to use it, its files and its limits. What was done when is in
[PLAN3](../../plans/PLAN3.md) and in git.

| File | What is in it |
|---|---|
| [humans-and-archetypes.md](humans-and-archetypes.md) | The human agent kind, archetypes (soldier, knight, samurai, magician, kung-fu fighter, civilians), sculpts per role, the operator figure (sculpt, surface, rig, hit zones), the character Rig |
| [anatomy.md](anatomy.md) | The body inside (bones, muscles, vessels, organs), physiology of wounds, x-ray and echo vision, the anatomy reference |
| [anatomy-view.md](anatomy-view.md) | The anatomy view: any person as skin, muscles and skeleton (BodyParts3D, fetched locally), fitted and skinned to his rig, the x-ray (WP-ANATOMY) |
| [body.md](body.md) | Skeleton proportions, muscle, fat and skin, brush sculpting, body design, jiggle, digits and the LOD per joint, what a design does in the simulation |
| [hair-and-faces.md](hair-and-faces.md) | Grooming (hair, beards, an animal's coat), faces that move (the mouth, tongue and lips, the close eye, teeth sets; the human.html lab), the face sculpt, the one way people are drawn and its ladder (faces that live, skin, goosebumps) |
| [hair-zones.md](hair-zones.md) | Where hair grows, painted: the zones' masks and presets, the beard, moustache, brows and scalp grown from them, the short body hair from the same mask (cold, wet), the one brush in the Rig, 📦 Objects and the assistant, the budgets |
| [age-and-skin.md](age-and-skin.md) | Age on every part (the skin, the face's sliders, the body's shape and stoop, the hands) from one age and the rules' curves; the skin by region (oil, dry, red, under the eyes, the joints) and its specular (FEAT-455) |
| [eyes.md](eyes.md) | The eyes' own life: the pupil by the light and the focus, the eyes converging, a lazy eye, tiredness, the iris by seed, the cornea mirroring the scene, the inner corner |
| [clothes-and-kit.md](clothes-and-kit.md) | Clothes cut from patterns and draped, what an agent carries and wears, worn library objects at attach points, garments of other figures, the outfits as files, the kitted people as agents |
| [weather-and-harm.md](weather-and-harm.md) | Weather on body, hair, fur and clothes, traces up close, recoil, fragments and masonry, what can happen to a body |
| [magic.md](magic.md) | Spells, focus and telekinesis, spells aimed at a place, invisibility, the pass-through spell |
| [skills-and-gear.md](skills-and-gear.md) | The skill tree, the squad's drilled tree, expertise, ammunition, armour, gear and experience, crews by their skills, training |
| [senses-and-intel.md](senses-and-intel.md) | Sight and hearing for every agent, tracking (following another's path by scent, prints, grass, blood, twigs), peeking, flashlights, reflections and glass, security cameras, mirrors, a stone as a diversion, radios, the headset camera and the intel board |
| [squad-tactics.md](squad-tactics.md) | Fire teams and sides, takedowns, ambushes, the cordon and fire support, team tactics, river patrols, window entry, the retreat, wire, crews at stations |
| [battle-formations.md](battle-formations.md) | Historic formations: shield wall, testudo, phalanx, pike square, cantabrian circle, volley lines |
| [combat-and-weapons.md](combat-and-weapons.md) | Swords, how each weapon is held, weapons as things, solid bodies, hand-to-hand, throws as ragdolls, close combat, martial arts |
| [climbing-parkour-ropes.md](climbing-parkour-ropes.md) | Rock climbing and its technique, parkour and wall moves, ropes and cables, the rope drill, the climbing gym's people |
| [city-and-crowds.md](city-and-crowds.md) | The city's residents and traffic, police and riots, voyages' crews ashore, period clothes, the stand-ins while figures load |

Related: the animals are in [creatures/](../creatures/README.md), walking through a scene yourself in
[walk-through.md](../walk-through.md). The old single page [people-and-ai.md](../people-and-ai.md) is now an index
from its old sections to these files.
