# Humans and archetypes

The agent kind for people is the **human**; what a human is deployed as (soldier, knight, samurai, magician,
kung-fu fighter, a civilian) is its archetype, each with its kit, outfit, starting skills and its own sculpted
figure as data. The character Rig is where a human (and the other rig objects) is shown, posed and edited.
Related: [body.md](body.md) (skeleton, muscle, fat, body design), [anatomy.md](anatomy.md) (the body inside),
[skills-and-gear.md](skills-and-gear.md) (the skill tree), [clothes-and-kit.md](clothes-and-kit.md) (clothes by
patterns), [hair-and-faces.md](hair-and-faces.md) (grooming, faces).

## Humans

- The agent kind is `human` (`ai/human.js`); a soldier is one archetype a human is deployed as.
- Senses (`SENSES.human`, ai/perception.js), the Rig's object (`select({ kind: 'human' })`, `rig.humans`), film
  subjects (`human:Alpha:1`), body mass and declared impacts all use `human`.
- Older saves that say `soldier` (a scene's rig selection, a film's subject ids, declared impacts, a sense profile)
  are read as `human` (`normalizeKind`, `normalizeSubjectId`).

**Files:** `src/ai/human.js` (kind and id normalization), `src/ai/perception.js` (`SENSES`)

## Archetypes

`ai/archetypes.js`: what a human is deployed as. Each is a kit, an outfit, the skills it starts with and how it
fights.

| Archetype | Outfit | Fights with |
| --- | --- | --- |
| Soldier | uniform, plate carrier, helmet, pack | the soldier's weapons |
| Knight | great helm (turned on a profile: riveted brow band, a ridge down the face, two eye slits, the breaths in a cross: operator/rig.js `greatHelmGeometry`), breast- and backplate, pauldrons, greaves, a tabard with a cross | longsword |
| Samurai | lacquered kabuto with neck guard and crest, dō, sode, skirt plates | katana |
| Magician | robe, hood and mantle, a staff with a glowing stone | bare hands, magic |
| Kung-fu fighter | dark clothes, a red sash and headband, wrist wraps | bare hands |

- The outfits are pieces on the bones over the one sculpt (`OperatorFigure.setOutfit`): the uniform is recoloured
  (the shader's `uCloth`) and the soldier's carrier, helmet and pack are taken off.
- The knight, the king and the samurai are built from the blank person with their own kit (WP-REBASE, FEAT-274: their
  kits' `base: 'person'`; their belts their outfit's or none, their knife a dagger in its scabbard at the belt, none of
  the soldier's webbing); their skills, styles and clips as they were. The soldier's kit is his own load:
  [built from the blank person](clothes-and-kit.md#built-from-the-blank-person-with-his-own-kit-wp-rebase).
- The magician, the kung-fu fighter, the ninja, the legionary, the pikeman and the horse archer the same (WP-REBASE
  stage 2): their kits' `base: 'person'`, their AI loads kept (the IFAK and the litre of water a rifleman's base had left
  in them named in their kit: their first aid and weight as they were), carried in their outfit, not drawn as the
  soldier's pouches; [stage 2](clothes-and-kit.md#stage-2-the-other-archetypes-the-crews-the-civilians-the-squads-uniforms).

### Body, kit, skills and clips by archetype (WP-SKILLDOOR)

The user's browser check ([FEAT-456](../../plans/PLAN.md#feat-456), 2026-12-30): "the climber is still modeled from
soldier? And has the same skillset?" He was: the Climber agent (public/examples/agents/climber.agent.json) had been made
from the climber kit (WP-KITS) with the agent's defaults, deployed as a soldier, a rifleman, no tree of his own (no tree:
`can()` lets him do everything, and the Skills tab's preset is the soldier's), and a short, stocky build. Now each archetype
is reviewed the same way, and two are new: the **climber** and the **civilian** (ai/archetypes.js).

| Archetype | Body (its sculpt: `SCULPTS`) | Kit | Skills (disciplines; `extra` nodes) | Its own clips |
| --- | --- | --- | --- | --- |
| Soldier | average, athletic | the soldier's load (rifle, carrier, helmet, pack, radio) | military, cloak, swim, jump, parkour, equipment, vehicles; trail trace | every firearm clip, the rope clips, the breach |
| Knight | heavy, athletic, broad shoulders | longsword, soft armour, a dagger at the belt | kendo, grappling, equipment, jump; knife, horse | the sword's guard, cut, thrust, parry |
| King | heavy | longsword, soft armour | kendo, equipment; knife, horse | the sword's |
| Magician | tall and lean, skinny | nothing in his hands; first aid, water | magic, cloak | the spells |
| Kung-fu fighter | average, lean | bare hands | kungfu, grappling, parkour, jump | the strikes, kicks, sweeps |
| Samurai | short and stocky, athletic | katana, soft armour, knife | kendo, grappling, jump, cloak; knife | the sword's, the quick draw |
| Ninja | average, lean | shuriken, the hood, the rope, the blowpipe | ninja, cloak, parkour, jump; knife, trail/track/brush trace | the shuriken, the wall climb, the blowpipe |
| Legionary | average, athletic | gladius, scutum, pilum | drill, kendo, jump | the shield wall, the testudo, the pilum |
| Pikeman | short and stocky, lean | the sarissa | drill, jump | the pike drill, the square |
| Horse archer | average, lean | the composite bow | archery, kendo, jump; horse, horse archery, tracking | the bow, the Parthian shot |
| **Climber** (new) | **average bones, lean (10 % fat): long, strong forearms, light legs** | **no weapon, armour, helmet, pack or radio; the rope at the belt, climbing shoes, a chalk bag, a harness** | **climbing (chalk, bouldering, tying in, belaying, abseiling, leading, training, multi-pitch), jump, swim; vault, mantle, climb-jump, rock climbing, crimps, overhangs, dyno** | chalkUp, tieIn, belay, the climb on the holds (ai/climbAI.js), the doors |
| **Civilian** (new) | the civilian sculpt (his own looks over it) | the everyday kit (first aid, water) | swim, jump, vehicles (bicycle, car, horse, motorbike, off road, stunts, advanced driving) | walk, sit, the doors, the car's |

- **The climbing discipline** (ai/skills.js `climbing`): the sport beyond the moves on the holds (those stay parkour's,
  which the gym's and the crag's climbers have by their level: sim/climbGym.js SKILLS). Tier 1 chalk and a route read,
  bouldering, tying in; tier 2 belaying, abseiling; tier 3 leading, training; tier 4 multi-pitch. The vehicles discipline
  has a tier-4 node, advanced driving (the civilian's elite).
- **The presets** moved: the Climber is deployed as a climber, his sculpt the climber's, a lean climber's build, his tree
  the climber's veteran preset; the Civilian is deployed as a civilian (his own tree as it was).
  The rescue team: see the rescuer below (FEAT-468). The gym's members are climbers (`archetype: 'climber'`, their tree their level's), its staff civilians;
  the crag's climber (library/models/climber.json) a climber.
- **Old saves still load**: an archetype a save names is read as before (soldier, knight …); the archetypes are only
  added to. A browser's library keeps its own copies of the presets (seeded once, never replaced): once, the copies the
  user left as they were are brought up to the files (ai/agents.js `updateFromPresets`, src/files/rules/presetUpdates.json:
  the fields taken, and what they had been: a field he changed is his and kept).
- **Left as they are, reviewed**: the Guard, the Rifleman, the Foot soldier, the Medic, the Officer, the Sniper and the
  Veteran are soldiers; the Riot officer and the Miner soldiers with trees of their own (police, explosives). The Pirate,
  the Jet pilot and the Carnival reveller have their own archetypes since FEAT-468 (below).
- **The outfit** of the climber: a 📦 entry, kit/outfits/climber (his far meshes his top's colour; his climbing shoes and
  chalk bag); the civilian's is the existing kit/outfits/civilian.

### The rescuer, the pirate, the jet pilot, the reveller (FEAT-468, WP-PEOPLEREAL)

The user's 822 and 826: every person an agent of his own, not a soldier with his weapons taken off. Four archetypes are
added (ai/archetypes.js `ARCHETYPES`, `SCULPTS`; each a sculpt with its own build, groom and outfit, and a 📦 outfit entry):

| Archetype | Kit | Skills (tree) | Outfit |
|---|---|---|---|
| `rescue` (Rescuer) | no weapon, armour or pack; helmet, handheld radio, torch, rope, the medic's bag, 1.5 L water | rescue, swim, jump, vehicles; + medic, radio, rope, window entry | kit/outfits/rescue: trousers, shirt, boots, gloves (red) |
| `pirate` | sabre, flintlock pistol | kendo, crew, swim, jump; + firearms, knife | kit/outfits/pirate (existing) |
| `jetPilot` (Jet pilot) | pistol, helmet, handheld radio | vehicles, equipment, swim, jump; + firearms, radio, focus | kit/outfits/jet-pilot: flight suit as trousers, shirt, boots, gloves (olive) |
| `reveller` (Carnival reveller) | a costume's rapier, nothing else | jump, swim, vehicles; + vault | kit/outfits/reveller: trousers, shirt, riding boots, mantle (wine) |

- **The rescue team** (public/examples/agents, the rescueTeam scene and the rescue-team group): Lena (veteran), Tom, Ines
  and Ravi (regular) are rescuers, their trees the rescue preset's with their own skills kept; Jonas, the farmer they dig
  out, is a civilian; Kaya is the dog. Lena keeps her military helmet (`kit.gear.head`). The team is still a squad on the
  friend side, so it moves and holds as a group; unarmed, it does not fight.
- **Old browsers**: presetUpdates.json version 2 moves the library's Pirate, Jet pilot and Carnival reveller from
  `soldier` to their archetype where the user left them as they were.
- The assistant's tools list the new archetypes and sculpts (editor/assistantTools.js `ARCHETYPE_KEYS`, `SCULPT_KEYS`).

**Use:** the squad model's *Deployed as* sets a team's archetype; each man can be another in the Men list
(*Deployed as*). In the Rig: the **Skills** tab's *Deployed as* (kit, outfit and preset skill tree).

**Files:** `src/ai/archetypes.js` (archetypes, `archetypeOf`, `archetypeKit`), `src/operator/rig.js`
(`setOutfit`, `greatHelmGeometry`), `public/library/models/squad.json` (`src/ai/squadMen.js`) (team and per-man archetype)

History: [PLAN1 §3b Archetypes](../../plans/history/PLAN1.md#3b-archetypes-l-for-the-first-visual-pass-content-can-grow-afterwards)

## People dressed for where they are

People who are not soldiers wear clothes for the place (`dressedAs(kind, k, o)`, ai/archetypes.js): the civilian
sculpt's face and groom, each with his own hair, skin and age, clothes by patterns and no soldier's kit
(`CIVIL_KIT`: no weapons, armour, helmet, pack, radio, grenades or knife).

| `dressedAs` kind | Clothes |
| --- | --- |
| `home` | trousers or jeans, a shirt or a T-shirt, shoes |
| `winter` | a coat and a scarf over the home clothes |
| `climber` | light trousers, a bright T-shirt, climbing shoes |
| `gym` | shorts and trainers (`{ top }` option) |

**Use:** the furnished house's family (library/models/actor.json `dress: 'civilian'`), a civilian car crew (ai/battle.js; a
coat under 5 °C, e.g. the winter morning's driver), the crag's climbers (library/models/climber.json) and a portrait sitter's
`gym` dress (public/library/models/portrait.json) wear them.

**Limits:** no sculpted body for them (a man's `body` is also his ragdoll's in a crash).

**Files:** `src/ai/archetypes.js` (`dressedAs`, `CIVIL_KIT`), `public/library/models/actor.json`, `src/ai/battle.js`,
`public/library/models/climber.json`

## The door walk-through

WP-SKILLDOOR ([FEAT-456](../../plans/PLAN.md#feat-456)), the user's browser check: "the animation to open a door at a
wall (either slide it, or open it by handle) and then walking through it (and closing it or leaving it open) is still
missing? While climbers do enter and leave the gym?" A person at a shut door in a wall on his way (`sim/doorWalk.js`):

1. walks up to it (to a stand point before the leaf, in from its handle) and turns to face it;
2. takes the handle with the hand on the handle's side and opens it: a hinged leaf from the side it swings away from is
   **pushed** (`doorPush`, the left hand), from the side it swings to it is **pulled** (`doorPull`, the right hand: he
   steps back and aside as it comes, then goes round it); a sliding leaf is **slid** aside (`doorSlideL` / `doorSlideR`,
   by his side);
3. walks through, as far as the clip carries him (its travel);
4. closes it behind him, reaching back over his shoulder (`doorCloseR`; a sliding one `doorSlideCloseR` / `doorSlideCloseL`),
   or leaves it open (by the rules' `closeChance`, seeded per person; a door he pulled he always leaves: it swung back the
   way he came). It is not shut on anyone in the doorway.

- **In sync**: the door is opened (sim/doors.js `toggleDoor`) when the clip's open track first rises, so the leaf's swing
  (the door's own clip, rig/rigParts.js `doorSwing`, drawn by render/doors.js) keeps time with his hand; shut when the
  close clip's falls. His hand is on the handle where it is (sim/handContacts.js `startDoorFollow`, `touchHand`: the leaf
  as drawn), and the clip's own wrist target follows the handle too (sim/clipObjects.js `handTarget`: within the arm's
  reach), so far off, without the IK, the hand is still near it.
- **Both sides**: which side he is on (the shut leaf's frame: `closedLeaf`) picks push, pull or the sliding side.
- **Detail by distance**: the hand's IK on the handle only on the figure's close rungs (src/files/rules/handReach.json
  `lod.maxRung`, as every contact); past it the clip and the door's swing alone. The simulation does the same for all
  (a few numbers a step).
- **Locked or held**: he waits at it (`giveUp` s), then goes round (his route planned again).
- **Where**: the climbing gym's members, in and out by its front door (sim/climbGym.js `gymDoor`; a door left open swings
  shut by its closer after `closer` s, as the player's does), and the world's people walking a route through a shut door
  (ai/enemies.js `move`, at a walk; in a hurry or alerted they shove it open as before). Stage 2 (WP-DOORS2):
  - **squads** (ai/squad.js `doorOnHisWay`, `doorStep`): their nav grid takes an unlocked shut door for no wall
    (`squads.passDoors`; sim/simulation.js `navSolid`, as the guards' routes do); on a routine move at a walk a man
    walks through it by its handle (the points of his path behind him passed after); alerted, running or crawling he
    shoves it open as he comes to it (`squads.shoveReach` m). A door they leave open the squad shuts after
    `squads.closer` s, nobody in it. Locked or held: his way reported shut (ai/blockedWay.js), the squad goes round.
  - **the city's residents** near the camera (world/life/life.js `residentDoorAhead`, `stepResidentDoor`): a shut door
    of the world on the walk, its door mark `residents.lead` m ahead; the walk's clock held while he goes through, then
    on from where it left him. The same resident closes the same doors (a seed of his). A fast clock opens it as before.
  - **the house's family and every actor** (sim/acts.js: a shut door across an act's walk to its place, the act's clock
    held meanwhile; a run goes on as before): a member going to a seat or to another room. The actor's act `visit`
    (library/models/actor.json) goes to the target and back again and again, through the doors between.
- **Double doors** (WP-DOORS2): a door whose rig is `double` (a building file's door point `rig`, or the ctx's `rigs`:
  the temple's great door; rig/rigParts.js `doorDouble`) is drawn as two leaves of half its width, hinged at its two
  sides, swinging open together (render/doors.js). He opens both from its middle with both hands: pushed
  (`doorPushDouble`) or pulled with a step back clear of their swing (`doorPullDouble`); a hand on each leaf's handle
  (the clip's `hand` and `hand2`, sim/clipObjects.js `handTargets`; in the world each hand on its grip by the clip,
  `touchHand`). Behind him it is left to its closer (no clip closes two leaves at once).
- **Leaves of any width** (WP-DOORS2): each clip says how its door is laid for another width (clipObjects.json
  `widen`, sim/clipObjects.js `pivotFor`): the open clips keep him in from the handle (`free`), a double in its middle
  (`middle`), the push's close keeps the open leaf's free end where the clip has it (`openEnd`), the far side's and the
  sliding closes are laid by the hinge (`hinge`). Before the close clip he walks to where it starts for this leaf
  (when that is more than `reposition` m off: the gym's 2.2 m door, some 1.7 m).
- **A pulled door shut behind him from the far side** (WP-DOORS2, `doorCloseL`): through, he steps back into the doorway,
  takes the leaf with his left hand 0.4 m from its hinge (`hand.r`, higher than the handle: `hand.y`), pulls it to and
  steps away as it shuts. A door he pulled is now closed behind him as often as one he pushed (`closeChance`).
- **Numbers**: src/files/rules/doorWalk.json (trigger, approach, turn, closeChance, closer, giveUp, reposition, squads,
  residents), the clips' geometry and timing src/files/rules/clipObjects.json (the door they are made for, the double,
  the stand, the handle, the open, travel and hand tracks, `widen`).
- **In the Rig**: the clips are among the Clips; each shows its door in its wall, opening and closing with it
  ([clips that keep their object](../editor/animation-editor.md#clips-that-keep-their-object)).

**Files:** `src/sim/doorWalk.js`, `src/sim/clipObjects.js`, `src/files/rules/doorWalk.json`,
`src/files/rules/clipObjects.json`, `src/operator/rig.js` (`doorPose`, `DOOR_CLIPS`), `src/sim/climbGym.js` (`gymDoor`),
`src/ai/enemies.js` (`move`), `src/render/enemies.js`; stage 2: `src/ai/squad.js` (`doorOnHisWay`, `doorStep`,
`doorClosers`), `src/sim/simulation.js` (the squad host's `doorSim`, `navSolid`), `src/world/life/life.js`
(`residentDoorAhead`, `stepResidentDoor`), `src/sim/acts.js` (`visit`), `public/library/models/actor.json`, `src/render/doors.js`
(the double's two leaves), `src/models/buildingFile.js` (`rigs`), `src/models/temple.js`

`doorPose` (operator/rig.js) put the hand's target in `LTW` / `RTW` in stage 1, which the pose does not read (its
wrists are `lTW` / `rTW`): the door clips' hands only reached the handle by the world's IK. Stage 2 sets the real keys.

**Limits:** see [known limitations › people](../known-limitations.md): the figure's own clip is made for a 1 m leaf (a
1.8 m double); the world's IK takes the hand to a wider one's handle. A double door is not closed behind by hand. The
furnished house's doorways have no leaves, so its family walks through none there.

## A phone call and a text

WP-PHONECALL ([FEAT-458](../../plans/PLAN.md#feat-458)), the user's request "human rig: cellphone calling". A person
takes his phone (the 📦 library's `kit/tools/cellphone`: a smartphone made from numbers by
`scripts/bakeWornGear.mjs cellphone`, CC0, its object and two lighter levels) out of his right trouser pocket, looks at
it, and either holds it to his ear and talks or writes a text, then puts it back.

- **The clips** (operator/rig.js `phonePose`; the Rig's clip list and the assistant's `listClips` by their labels):
  `phoneTake` (out of the pocket, a look at its screen), `phoneToEar`, `phoneCall` (looped: at the ear, the elbow up
  and out, the head tilted a little to it, the free left hand making its point, a nod, the weight shifting),
  `phoneFromEar`, `phoneText` (looped: held in both hands before his chest, the head down, a small bob) and `phoneStow`
  (back into the pocket). The right hand goes to the phone's place by the grip's point and is turned to the phone's way
  (the pose's `kW`, `kDir`, `kEdge`: the knife's turn), so the phone in the hand's grip frame lies as the place says.
  Their places (the pocket, the look, the ear, the text), the gesture's and the bob's numbers: `src/files/rules/phoneCalls.json`.
- **The clip keeps its object** ([clips that keep their object](../editor/animation-editor.md#clips-that-keep-their-object)):
  `src/files/rules/clipObjects.json` has each phone clip with `object.type` `phone` and a `held` track (0 in his pocket ..
  1 in his hand; the clip editor keys it as the others). The figure holds it (`operator/phoneHold.js` `phoneStep`, from
  OperatorFigure.update after the pose): the phone on his right hand's grip (`inHand` in that frame), shown from held 0.5,
  so it moves with his hand in the Rig, the clip editor and the world alike.
- **By the figure's rung**: his fingers on it are the rig file's
  poses (public/examples/rigs/human.rig.json `phoneThumb`, `phoneTap`; the call hand a grip of `handPose.hold`'s radius)
  through `fig.handPose` (operator/figureDetail.js `handPoseOf`): the digits posed on the close rung, the hands drawn whole
  in that pose on the near rung, nothing further off; writing, the thumbs press in turn every `handPose.tapEvery` s. On
  the call his lips go on a murmur (`murmur.lines`, never heard) at his face's level 2 only, unless a line of his own is
  going. The phone's own levels (object, lod1, lod2) by its size on the screen.
- **The city's residents** (`src/world/life/life.js` `updateRecs`, `sim/phoneCalls.js` `residentPhone`): one of the near
  ones standing about at his place (`idle`, not on his way, not held by the police) checks every `city.tick` s and takes a
  call or writes a text with a chance of tick / `city.every` × his age's share (`city.ages`); `city.text` of them texts;
  a call's talk `city.callFor`, a text's `city.textFor` s; none started unless his plan keeps him there for all of it.
  The draw is a hash of the resident and the tick (no random stream taken from). Moved on (a danger, the police) the phone
  is gone at once.
- **Actors** (`library/models/actor.json`): the acts `phone` and `phoneText` (`sim/acts.js`, `sim/phoneCalls.js` `actorPhone`),
  again every `every` s.

**Limits:** see [known limitations › people](../known-limitations.md#people): only a standing resident takes a call (not
one seated or walking); the phone's place in the hand is the rules' numbers.

## Sculpted for the role

`SCULPTS` (ai/archetypes.js): each archetype, the soldier's roles (marksman, medic, officer) and the civilian is
its own figure as data:
- a **build** (sim/body.js bones, sim/bodyLayers.js muscle and fat): the knight heavy-boned and athletic with broad
  shoulders, the king heavy, the magician tall and skinny, the samurai short and stocky, the medic a woman's build,
  the officer tall and ageing, the kung-fu fighter lean;
- a **groom** (sim/groom.js): the knight's and the magician's beards (the magician's long and grey), the samurai's
  and the medic's ponytails, the kung-fu fighter's shaved head;
- an **outfit cut from patterns** (sim/clothPattern.js, stored as `encodeCloth` stores it: a template and what
  differs): the knight's quilted gambeson and tabard with its cross, the king's doublet, robe and cloak, the
  magician's long robe, hood and cloak, the samurai's wide hakama, kosode and tabi, the kung-fu fighter's loose
  trousers and silk jacket, the soldier's smock and cargo trousers.

API:
- `sculptKeyOf(man)` picks the sculpt: his own `sculpt`, else his role's as a soldier, else his archetype's.
- `sculptOf(key)` the sculpt; `sculptedLooks(key, own)` lays his own looks over it; `sculptBody(key)` gives (a copy
  of) its body.

Drawing:
- The agent presets use them (Foot soldier, Sniper, Knight, Samurai, Medic, Officer, Civilian), and a squad's
  knights, samurai, magicians... without looks of their own are drawn with theirs (public/library/models/squad.json). A soldier of a
  squad or a side without looks of his own wears his sculpt's uniform garments in his side's colour (WP-REBASE stage 2:
  ai/friendlyFire.js `sideUniform`, render/people.js dressNow); his far meshes keep the side's colour painted.
- Near the camera the garments and the groom are drawn (operator/clothFigure.js, operator/hairGroom.js), and the
  outfit's cloth-like pieces (a robe's cone, a sash, the old tabard; `userData.clothLike`) give way to them; the
  plate, the helm and the staff stay the outfit's pieces.
- Far off and in crowds the cheap path is kept: painted clothes, the outfit's pieces, the stand-ins.

**Files:** `src/ai/archetypes.js` (`SCULPTS`, `sculptKeyOf`, `sculptOf`, `sculptedLooks`, `sculptBody`),
`public/library/models/squad.json` (`src/ai/squadMen.js`), `src/operator/clothFigure.js`, `src/operator/hairGroom.js`

**Limits:** plate armour (a knight's helm and breastplate, a samurai's dō) is still the outfit's pieces on the
bones, not sculpted or draped. A sculpt's first drape takes seconds on the main thread (sim/clothDrape.js; cached
per design and build after it).

History: [PLAN1 §3b Archetypes](../../plans/history/PLAN1.md#3b-archetypes-l-for-the-first-visual-pass-content-can-grow-afterwards)

## The operator figure

Every human is drawn as a sculpted, rigged figure (`src/operator/`), its parts read from their baked files (a fraction
of a second; [below](#the-sculpt-baked-to-files)) and shared by all who use the same sculpt; until it is ready low-poly
stand-ins are drawn ([city-and-crowds.md](city-and-crowds.md#stand-ins-while-the-figures-load)).

- **Sculpt** (`operator/sculpt.js`, run in `sculpt.worker.js`): a signed-distance-field sculpt (body, multicam,
  plate carrier, backpack, high-cut helmet, beard and hair, gloves, a carbine), turned into meshes by surface nets
  with baked ambient occlusion. Each separable object is its own closed mesh.
- **Surface** (`operator/shader.js`): one physically based material, coloured per pixel by material id: multicam
  ripstop with seams and dust, MOLLE, shemagh weave, suede, skin, worn metal.
- **Rig** (`operator/rig.js`): a 21-bone skeleton (the digits and working muscles are added per joint by LOD:
  [body.md](body.md#digits-working-muscles-and-the-lod-per-joint)). The hands hold the rifle by inverse kinematics,
  so they can let go and come back. Clips baked from key poses: idle, walk, run (arm swing), crouch, aim, shoot,
  crouch aim/fire, aim-walk, prone aim/fire, reload (magazine out, a new one from the back pouch), throw a grenade,
  radio, draw the secondary, flame gun, jump, crawl, swim, hand signals, hit, die, pick up a rifle; each has an
  unarmed version.
- **Objects**: the person, the rifle (with its magazine), the helmet and the backpack are separate; any can drop
  off as a rigid body. Every soldier carries a compact carbine on his back and draws it when the rifle is gone. A
  flame trooper carries a flame gun (fires standing only).
- **Hit zones**: capsules on the bones (`ZONES` in operator/rig.js) with a damage multiplier each. Zones made in
  the Rig workbench (sim/humanZones.js holds the table's keys; sim/zoneTables.js, sim/itemZones.js) scale a
  wound by their × over the table's, add zones hit first, and play a changed zone's effect when its hit points run
  out (sim/wounds.js `zoneEffect`: bleeding, on fire, slowed, an arm useless, dead).

### The sculpt baked to files

The sculpt's parts are files (WP-RIGFAST, [FEAT-372](../../plans/PLAN.md#feat-372); [FEAT-200](../../plans/PLAN.md#feat-200):
the files are the source). `scripts/bakeFigureParts.mjs` sculpts each part the figures are built from (the soldier's
person, carrier, legs, face, hands, gun and magazine; the bare body's personBare, faceBare, handsBare and anat) at the
two spacings every figure uses (`operator/rig.js LOD` game and low) and writes one .glb per part and spacing into
`public/library/objects/creatures/humans/human/sculpt/` (`<part>@<spacing>.glb`, listed in its `index.json`; 22
files, 21 MB). A file holds the sculpt's arrays exactly (`files/figureSculpt.js encodePart`: position, normal and the
sculpt's own `_UV`, `_ID`, `_AO`, `_LB`, `_SK` as Float32, the indices as the sculpt made them, the face rig's numbers
in the mesh's extras): read back, the figure is the same vertex for vertex, its skin weights too. The model pipeline
leaves them alone (no 📦 entry lists them, their attributes are their own: [model pipeline](../rendering/model-pipeline.md#what-the-script-does)).

- **Reading** (`operator/rig.js sculptParts`): a part with a file is read (`files/figureSculpt.js loadBakedParts`,
  through `files/publicFiles.js readPublicBytes`; in node the operator/ sources it hashes through `readNodeText`, the
  node built-ins kept in publicFiles.js behind its node check), not sculpted; the rest as before: kept in this browser
  (`sculptCache.js`) or sculpted in workers. The default soldier's seven parts at game: about 11 MB, read and decoded in
  ~25 ms in node (they took ~14 s of sculpting on one thread, 5–8 s in four workers).
- **Which code**: each file records the hash of the code it was sculpted by (`partCodeVersion`: `sculpt.js`; the two
  faces also `faceRig.js` and `faceTeeth.js`, line endings as LF). Where those sources can be read (node, the dev
  server) a file of other code is not used: that part is sculpted, so a change to the sculpt shows at once, and
  `node scripts/bakeFigureParts.mjs --check` (test/figureSculptFiles.test.js) fails till the files are baked again
  (`--only <part>`). A built page has no sources: it reads the files. `?sculptLive=1` sculpts everything.
- **Not baked**: 'full' (the first-person arms' finer set, `loadViewModelAssets`, sculpted in the background) and 'far'
  (no caller); the helmet and pack are 📦 objects of their own (`operator/wornGear.js`).
- **The cache** (`sculptCache.js`, IndexedDB `fire-sculpt`): only for parts sculpted live, keyed per part by its code's
  hash (as above), so a change to the face's rig sculpts the faces again, not the body, the kit and the carbine.
- **The body first** (`loadOperatorBody`): his body, legs, face, gloved hands and pack, the kit (`KIT_UNITS`: armour,
  carbine, helmet) as empty geometries filled in place when asked for (`A.loadKit`); a figure asks for what it shows
  before it is drawn (`OperatorFigure.askKit`: the carrier if he wears armour, the helmet if it shows, the carbine if
  the rifle, its magazine or the carbine on his back shows). The Rig opens this way; `loadOperatorAssets` is the same
  set with all of it in, as every other caller had it; the seaman's bare set (`loadSailorAssets`) takes the kit as asked.
- **The bare hands under clothes** (`loadAnatAssets`) are marked as the seaman's are (`digitsRigid`: each digit's
  segment rigid past its knuckle, figureDetail.js fineSkin). They were not: once the body under the clothes came in,
  the nails were blended onto the joint before them and drawn black (found when the files made it come in time).

### The build kept between opens

WP-SCULPTCACHE ([FEAT-453](../../plans/PLAN.md#feat-453)); the user's check: "human lab: it takes quite some time to
load (sculpting...) can't this be cached too? (applies also for editor?)". With the parts read from their files, the
time under "sculpting…" went to what `operator/rig.js` still worked out from them on the page's thread on every open:

| step (`loadStats`) | what | node, game level, first open |
|---|---|---|
| `files` | the baked parts read and decoded | 0.12–0.3 s |
| `skinA6` | each skinned part's curvature and thinness (`skinA6.js bakeSkin`, its `bakeThin` most of it) | 1.8–2.5 s |
| `skinWeights` | each part's skin weights and body regions (`skinWeights`) | 0.5–0.8 s |
| `bareFeet` | the seaman's bare feet shrink-wrapped onto the bare body (`bareFeet`, `sculpt.js skinDepth`) | 0.7–2.1 s |
| `clips` | every animation clip (~1300) baked before the first figure | 1–3 s |
| `assemble` | putting the assets together (includes skinA6, skinWeights, bareFeet) | |

Nothing of it is a part's own: the curvature and thinness are worked out in the figure's space (after `toFigure`: the
grid `bakeThin` looks through is in it), the bare neck's weights read the Rig's live tuning (`ANAT_NECK`), and the bare
feet need the bare body's skin, so the bake (`bakeFigureParts.mjs`) was left as it is. Instead:

- **Kept in this browser** (`operator/figureCache.js`, IndexedDB `fire-figure`, rules `src/files/rules/figureCache.json`):
  the curvature, the weights and regions per part and spacing, and the bare feet's positions and normals, as typed
  arrays. `sculptParts` reads the entries for the parts it hands back in one go before it resolves (`warmFigureCache`);
  `geometryOf` and `bareFeet` take one if it was kept for the same inputs, else build as before and keep the result (a
  copy taken at once: the figure turns its arrays afterwards).
- **The key**: builder | version | part@spacing. The version: a hash of the builder's own functions' source
  (`Function.prototype.toString`: `skinWeights`, `skinRange`, `bakeSkin`, `bakeThin`… and `bareFeet`), the numbers it
  reads (skin.json's, the bones, the arms) and a constant bumped by hand; the bare feet's also the sculpt's code
  (`partCodeVersion`, a built page the bake's). The inputs: a hash of every byte of the part's arrays as they are when it
  is built (and the bare neck's numbers), kept in the entry and compared when it is taken: another body, another
  sculpt or a tuning changed builds afresh.
- **Bounded**: at most `maxMB` (256) and `maxEntries` (400); past either the entries of a builder's older version go
  first, then those used longest ago (each read notes its use). One figure's game, low and bare sets: ~25 entries,
  ~60 MB.
- **The clips** (`operatorClips`) are every name from the start but each baked when it is first read, and a figure's
  actions made as they are first played (as `weaponClips` and `swapClips` already did).
- **Everywhere**: human.html, the Rig (`rig/stage.js`), the Groups stage, a scene's people and the game's figures all
  load through `loadOperatorAssets`, `loadOperatorBody`, `loadSailorAssets` and `loadAnatAssets`: the same cache.
- **The same figure**: a cached figure's arrays are a fresh build's to the bit (test/sculptCache.test.js builds twice
  and compares every attribute; `node scripts/figureLoadTimes.mjs` prints it too).
- **Measuring**: human.html's `faceLab.times.steps` (and `faceLab.loadStats()` later: the far set, clips as played),
  `&loadStats=1` a table in the console, `?figureCache=0` the cache off for a visit. In node:
  `node scripts/figureLoadTimes.mjs [--lod low] [--figure] [--no-cache]` (two opens, the second reading the first's).

Measured in node (game level, one thread, the machine shared with other runs: ranges of three runs):

| | the seaman's assets (`loadSailorAssets`) | the bare body (`loadAnatAssets`) |
|---|---|---|
| before | 3.3–6.6 s | 0.45–1.4 s |
| after, first open (built and kept; the clips not baked) | 2.6–3.3 s | 0.36–0.52 s |
| after, the next opens (read back) | 0.3–0.54 s | 0.04–0.12 s |

At low level the next opens take 0.09 s and 0.01 s.

**The rest of the build (WP-SCULPTCACHE2).** The lead's timing after WP-SCULPTCACHE: human.html's first open 137 s,
the next 5 s to the assets, and then still built on every open, after the assets (read from the code; each now a step
of `loadStats`):

| step | what | where | kept as |
|---|---|---|---|
| `ict` | the ICT head at rest on his body (`ictHead.js ictRest`): the neck fitted to the body, its normals, the curvature and thinness of its ~25 000 vertices (`skinA6.js bakeSkin`, its `bakeThin` most of it, as the body's parts' were), the seam's shading and skin (`skinSeam.js`, `seamSkin`) | the page's thread, before the head shows | builder `ict`: its arrays (positions, normals, curvature, occlusion, skin) |
| `fine` | the close detail's skin on the digit bones (`figureDetail.js fineSkin`): each hand and foot vertex's segment, the joined digits parted, the weights smoothed over the mesh | the page's thread, the first frame he is close | builder `fine`: the skin and the folded index |
| `hairIct` | the hair grown on the ICT head: the strands, the clump cards and the scalp's cap, the brow and beard cards, the beard's fields (`hairStrands.js`, `hairCards.js`) | the page's thread, as he first shows | builder `hairIct`: their arrays |
| `hairWKept` | the hair's shells and cards on the sculpted face (`hairBuild.js hairArrays`) | the hair worker | builder `hairW`: the worker's result |
| `drapeKept` | the clothes' drapes (`sim/clothDrape.js drapeCloth`, 0.3–16 s a design) | the drape worker | builder `drape`: the worker's result |

Each is kept as the sculpt's build is (`operator/figureCache.js`, the same store, the same bounds), its key builder |
version | the inputs' hash:

- **The version**: the hash of the builder's modules and everything they import, on and on (`files/figureSculpt.js
  codeClosureVersion`: their texts as served; `ict`: `ictHead.js`; `hairIct`: `hairStrands.js`, `hairCards.js`;
  `hairW`: the hair worker and `hairBuild.js`; `drape`: the drape worker and `sim/clothDrape.js`, so `clothPattern.js`
  and the rest; a worker that sets its listener first and imports its modules after, `import('./x.js')`, counts as a
  module, its dynamic imports not followed, so its builder lists those modules too), and its
  own functions; `fine` its own functions only (`figureDetail.js` imports the whole of `rig.js`), its `v` bumped by
  hand. A change to any of that code builds afresh; a built page (one bundle, no sources) keeps none of these.
- **The inputs**: the ICT head's shape for his face (his identity, sliders, preset, mascara, asymmetry and teeth are all in
  it), the head's data, his body's arrays and which of them are his trunk, the bones and the head's numbers as tuned now;
  the digit skin's mesh arrays, nail plates, rigid or not, the rig's segments and `digitSkin` as tuned; the hair's rest
  head (`ictRest`'s own inputs' hash and the ICT head's version), groom, style, seed, bones and the body's capsules; a
  worker's job its whole message (the face's arrays and his looks; the clothes, his build's layers and the kit).
- **When it is read**: what is built on the page's thread is needed at once, so the latest entries of `ict`, `fine` and
  `hairIct` (rules `recent`: 6, 12, 12) are read with the parts' own before the assets resolve (`warmRecent`); a
  worker's job is looked up when it comes (`workerCached`), the worker sent it only on a miss.
- **The same figure**: a hit is the first open's arrays, copied when they were built; nothing about the first open
  changes (test/sculptCache2.test.js: the ICT head's and the digit skin's attributes to the bit).
- **Measuring**: human.html's `faceLab.times.ready` (the fourth frame) and `faceLab.times.settled` (his head shown, no
  hair or drape being made, his clothes on) with `faceLab.times.stepsSettled` (`loadStats` then). `faceLab.ready`, a
  shot's signal, waits for that settle and two frames after it (WP-SCALPHAIR: a shot at the fourth frame caught his hair
  half made, its shells in or not by how fast the worker or this cache answered), at most `&readyWait` s (60) after the
  fourth frame; `faceLab.settled` says whether it settled.

Not kept: the ICT head's far rung (`ictFar.js ictFarRest`: decimated, built a few a frame), the clothes fitted to his
body (`clothFigure.js fittedFor`, ~0.1 s), the neck's correctives (`neckBend.js`), the hands' design meshes and the body's
bake of his build (their own workers), the head preset and the files read ([known limitations](../known-limitations.md)).

**Files:** `src/operator/sculpt.js`, `sculpt.worker.js`, `sculptCache.js`, `figureCache.js`, `shader.js`, `rig.js`, `ragdoll.js`;
`src/files/figureSculpt.js`, `scripts/bakeFigureParts.mjs`, `public/library/objects/creatures/humans/human/sculpt/`;
`src/sim/humanZones.js`, `src/sim/zoneTables.js`, `src/sim/itemZones.js`, `src/sim/wounds.js`.

## The character Rig

The editor's *Rig* mode (`src/rig/stage.js`): a character on an empty field, to try every clip, the loadouts, the
weapon in hand, armour, reload speed and look, the hit zones, damage on click, the gear, grenades and
flash-bangs, with an FPS read-out. Squads, their AI, hostiles, walls and the deck are tried in the voxel world,
not here. `rig.html` only redirects to the editor's Rig mode (`./?mode=rig`, keeping its query).

What it shows (the **Object** drop-down, rig/objects.js `RIG_OBJECTS`): a human (soldier, knight, ...), a squad (a
fire team in formation, a member picked to work on), the dragon, the phoenix, a car, a jet, a jet flight, a pilot
(ejection seat, parachute), a boat, a helicopter (crew, door guns, fast-rope), a row boat, and vehicle parts, doors
and boarding.

A human's tabs:
- **Agent**: the agent picked (name, kind, notes; autosaved to the library), its kit, the squad designer.
- **Looks**: clothing (his garments by patterns, period garments), hair and beard, skin and age, tattoos (the older
  clothing colour, chains and rope are garments and kit now: [clothes-and-kit.md](clothes-and-kit.md#the-older-looks-as-garments-and-kit-wp-oldlooks)).
- **Body**: the skeleton's proportions, the body design, the x-ray and echo of his anatomy, 🗿 Sculpt…
  ([body.md](body.md), [anatomy.md](anatomy.md)).
- **Skills**: his skill tree and *Deployed as* ([skills-and-gear.md](skills-and-gear.md)).
- **Gear & loadout**: loadouts (rifle, shotgun, pistol, machine gun, flame gun), the weapon in hand, armour, lights,
  senses, recoil; the gear that comes off (dropped or knocked off as rigid bodies, re-equipped).
- **Clips**: every clip; a parkour act over its obstacle.
- **Hit zones**: shown, resized, with damage multipliers: operator/rig.js `ZONES` itself, so edits apply in the
  world too.

The dragon's tab shows the simulation's dragon (the same AI and renderer, in a small field with a wall to climb):
every act as a button (rest, walk, run, sniff, roar, breathe fire, bite, rear and stamp, climb, take off, fly,
glide, bank, land, hurt, die, shot down), a speed control, its hit zones shown and adjustable (radius, length,
damage; the simulation uses the same table, ai/dragon.js `DRAGON_ZONES`), and damage on click with an arrow, a
bullet or a rocket: the zone under the cursor flashes and bleeds. See
[dragon-and-phoenix.md](../creatures/dragon-and-phoenix.md).

**Use:**
- API: `const rig = mountRig(el, { onExit })` → `{ show, hide, select, selectAgent(name), showCreature(A), agents,
  dispose, ready }`. `rig.select({ kind: 'human', loadout: 'torch' })` (an old `'soldier'` still opens the human),
  `{ kind: 'squad' }`, `{ kind: 'dragon' }`, `{ kind: 'car' | 'jet' | 'boat', params? }`. Its markup and CSS stay
  inside `el` (class `rigst`, elements by `data-id`, CSS scoped to `.rigst`).
- URL options (`opts.params`, default `location.search`): `?anim=` `?anim2=` `?play=&at=` `?det=` `?load=`
  `?weapon=` `?armour=0` `?reload=` `?look=` `?zones=1` `?t=` `?cam=` `?nopanel=1` `?lod=` `?sync=1`
  `?tab=anim|hit|gear|dragon|skills|…`; `?pk=vaultSpeed|climbJump|…&pkh=<obstacle height m>` (a parkour act over its
  prop); `?obj=soldier|squad|dragon|car|jet|boat` (`&vact=` `&vzones=1` `&vhits=engine,fuel` for a vehicle); the
  dragon's `?dragon=1 ?dact= ?dzones=1 ?dhits= ?dsteps= ?dspeed= ?dfollow=1` (e.g. `?dragon=1&dact=fly&dzones=1`, or
  `?tab=dragon`); the phoenix's `?phoenix=1 ?pact= ?pzones=1 ?pspan= ?pheat= ?psize= ?pfly= ?phits= ?psteps= ?pspeed=
  ?pfollow=1 ?pdark=0`.
- `node scripts/build-rig-artifact.mjs [out.html]` builds the whole editor (index.html, with its Rig mode, workers,
  stages and models) as one self-contained HTML file.

**Files:** `src/rig/stage.js` (the stage, `mountRig`), `src/rig/objects.js` (`RIG_OBJECTS`), `src/rig/dragon.js`,
`src/rig/phoenix.js`, `src/rig/vehicles.js`, `src/operator/rig.js` (`ZONES`), `rig.html` (redirect),
`scripts/build-rig-artifact.mjs`

More on the Rig's panels: [editor: Agents and squads (the Rig)](../editor/rig.md).

## For authors of a new head or hand mesh: the nails and the beard are derived, not painted

The nails and the beard's and moustache's regions are not painted on the mesh: they come from the rig and the sculpt
data (the user's note of 2026-12-30, once appendplan.bat):

- **Nails**: `markNails` needs `userData.digitsRigid` on the hand mesh (past the knuckle each vertex wholly its
  segment's bone, [body](body.md)); the nail frames come from `SC.HANDS` and `HAND_RULES.nails`. A new hand mesh must
  carry `digitsRigid` and the hand rules.
- **Beard and moustache**: `beardCardsOnIct` builds the cards from the head's geometry (its vertices, normals and
  index) with the groom rules and a jaw line as the boundary ([hair and faces](hair-and-faces.md)). A new head mesh must
  provide that geometry and the jaw line.
