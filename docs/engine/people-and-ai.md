# People and AI: soldiers, squads and skills

The operator rig, soldiers and fire teams, their bodies, senses, weapons, gear and tactics, the squad's skills, magic, climbing, hand-to-hand and throws as bodies (ragdolls), river patrols (day trips, a patrol dog, a boat), ropes and the retreat; wire on walls; the city's life, its residents and its traffic; and the city's police, its crime and its riots, with the story "Riots in the streets" (the city itself, its buildings and their insides are in [world-and-places.md](world-and-places.md#the-city-its-layout-its-buildings-their-insides)).

## Soldiers: the operator rig and fire teams

**Humans.** The agent kind is the **human** (`ai/human.js`); a soldier is what a human is
deployed as (an archetype). Senses (`SENSES.human`), the rig's object (`select({ kind: 'human' })`,
`rig.humans`), film subjects (`human:Alpha:1`), body mass and declared impacts all say `human`.
What was saved with `soldier` (a scene's rig selection, a film's subject ids, declared impacts,
a sense profile) is read as the human (`normalizeKind`, `normalizeSubjectId`).

**Archetypes** (`ai/archetypes.js`): what a human is deployed as. Each is a kit, an outfit, the
skills it starts with and how it fights:
- **Soldier**: as before.
- **Knight**: great helm (turned on a profile, a riveted brow band, a ridge down the face, two eye
  slits, the breaths in a cross: operator/rig.js `greatHelmGeometry`; it was a plain cylinder),
  breast- and backplate, pauldrons, greaves, a tabard with a cross.
- **Samurai**: lacquered kabuto with its neck guard and crest, dō, sode, skirt plates.
- **Magician**: robe, hood and mantle, a staff with a glowing stone.
- **Kung-fu fighter**: dark clothes, a red sash and headband, wrist wraps.

The squad model's *Deployed as* sets the team's archetype; each man can be another in the Men
list (*Deployed as*). The outfits are pieces on the bones over the one sculpt
(`OperatorFigure.setOutfit`), with the uniform recoloured (the shader's `uCloth`) and the soldier's
carrier, helmet and pack taken off. Magicians and kung-fu fighters fight bare-handed.

**People who are no soldiers, dressed for where they are** (ai/archetypes.js `dressedAs`; browser check
round 5: men in full kit sat on the furnished house's sofa, drove the winter car and climbed the crag):
the civilian sculpt's face and groom with each his own hair, skin and age, clothes by patterns and no
soldier's kit (`CIVIL_KIT`): `home` (trousers or jeans, a shirt or a T-shirt, shoes), `winter` (a coat
and a scarf over them), `climber` (light trousers, a bright T-shirt, climbing shoes). The furnished
house's family (models/actor.js `dress: 'civilian'`), a civilian car crew (ai/battle.js; a coat under
5 °C: the winter morning's driver) and the crag's climbers (models/climber.js) wear them. (No sculpted
body for them: a man's `body` is also his ragdoll's in a crash.)

**Sculpted for the role** (`SCULPTS`, ai/archetypes.js; PLAN1 §3b visual pass 2): each archetype, and
the soldier's own roles (a marksman, a medic, an officer) and the civilian, is its own figure as data:
- a **build** (sim/body.js bones and sim/bodyLayers.js muscle and fat): the knight heavy-boned and
  athletic with broad shoulders, the king heavy, the magician tall and skinny, the samurai short and
  stocky, the medic a woman's build, the officer tall and ageing, the kung-fu fighter lean;
- a **groom** (sim/groom.js): the knight's and the magician's beards (the magician's long and grey),
  the samurai's and the medic's ponytails, the kung-fu fighter's shaved head;
- an **outfit cut from patterns** (sim/clothPattern.js, kept as `encodeCloth` keeps it: a template and
  what differs): the knight's quilted gambeson and his tabard with its cross, the king's doublet, robe
  and cloak, the magician's long robe, hood and cloak, the samurai's wide hakama, kosode and tabi, the
  kung-fu fighter's loose trousers and silk jacket, the soldier's smock and cargo trousers.

`sculptKeyOf(man)` picks it (his own `sculpt`, his role's as a soldier, else his archetype's);
`sculptedLooks(key, own)` lays his own looks over it, `sculptBody(key)` gives its body. The agent presets
use them (Foot soldier, Sniper, Knight, Samurai, Medic, Officer, Civilian), and a squad's knights,
samurai, magicians... without looks of their own are drawn with theirs (models/squad.js; soldiers keep
the painted uniform and their side's colour). Near the camera the garments and the groom are drawn
(operator/clothFigure.js, operator/hairGroom.js) and the outfit's cloth-like pieces (a robe's cone, a
sash, the old tabard) give way to them (`userData.clothLike`); the plate, the helm and the staff stay
the outfit's pieces. Far off and in the crowds the cheap path is kept: the painted clothes, the
outfit's pieces, the stand-ins.

**Swords**: a knight carries a longsword and a samurai a katana (`ai/loadout.js` PRIMARY,
`OperatorFigure.setSword`). With an enemy within 12 m he closes in and cuts or thrusts, as his
kendo nodes allow (`ai/soldier.js` swordFight).
- **A cut** goes where the plates are not (the neck, an arm, a thigh) and opens what it meets.
- **A thrust** goes into the body, where plates may turn it.
- **Wounds**: both are cuts in the anatomy (`sim/simulation.js` host.slash) and bleed as
  physiology has it.
- **Parrying**: a man with a sword who has learnt to parry turns some aside, a clash of steel.
- **The strikes** are drawn with the knife's clips for now.

**Skill tree** (`ai/skills.js`): ten disciplines (military, kung-fu, grappling,
kendo, swim, jump, parkour, magic, cloak, equipment), each of nodes.
- **Nodes**: each unlocks acts (the move and clip names the AI already uses: a roll, a speed vault,
  a flashbang, a rappel, a hip throw...), may need other nodes first, and has a tier (1 basic to 4
  master).
- **Who has a tree**: `m.skills` (node ids) is a man's tree. A soldier without one can do everything,
  as before. The other archetypes start with their disciplines' nodes up to their level
  (`presetTree`), and a tree of his own in the Men list sets how experienced he is
  (`levelFromTree`).
- **The gate**: `can(m, act)` is his weapon (`ai/weapons.js`), what he has learnt, and his body
  (only crawling: what is done lying down; an arm out: nothing two-handed). `whyNot` says which
  ("Not trained: Speed vault (Parkour)").
- **Where it applies**: parkour (`ability`), evasion (a roll not learnt: a side step), hand-to-hand
  (a pure grappler clinches and throws), peeking, ropes, the knife, firing, grenades, flash-bangs,
  tear gas, and the figure's own `allows` (the rig's greyed buttons).
- **Seeing and editing it** (`editor/skillTree.js`): the tree as it grows from the man in its middle
  (his archetype, how experienced it makes him, its points). Round him are the disciplines, each
  with an arc for how far into it he is.
  - Click a discipline: it opens beside the middle, the others close up round the side its nodes
    leave free, and its nodes fan out in rows by tier (a tier with more than its row holds takes the
    next row out), each joined to what it needs.
  - However many disciplines and nodes are added in the Rig (ai/customAnims.js: a new discipline,
    the Ship clips placed in one), nothing sits on anything else: the ring is spaced for however
    many there are and grows outward, a last pass pushes apart what still touches (labels counted),
    and the drawing's frame (`layoutTree(...).view`) grows past its square to take it all in. Node
    labels wrap to two lines; the discs are solid, so no line shows through one.
  - Click a node to learn it or forget it (and what needs it). Hovering one plays its first act on
    the figure.
  - It is in the rig's **Skills** tab (`?tab=skills`), with **Deployed as** (the archetype: its
    kit, outfit and preset tree) and a reset to the preset, and in the editor under each man of a
    squad.

Every enemy is drawn as a sculpted, rigged soldier (`src/operator/`), built once in the browser
(in workers, a few seconds) and shared by all of them; until it is ready (and in Node) the old
guard figures stand in.

- **Sculpt** (`operator/sculpt.js`): a signed-distance-field sculpt (body, multicam, plate
  carrier, backpack, high-cut helmet, beard and hair, gloves, a carbine), turned into meshes by
  surface nets with baked ambient occlusion. Each separable object is its own closed mesh.
- **Surface** (`operator/shader.js`): one physically based material, coloured per pixel by
  material id: multicam ripstop with seams and dust, MOLLE, shemagh weave, suede, skin, worn metal.
- **Rig** (`operator/rig.js`): 21 bones; the hands hold the rifle by inverse kinematics, so they
  can let go and come back. 24 clips: idle, walk, run (arm swing), crouch, aim, shoot, crouch
  aim/fire, aim-walk, prone aim/fire, reload (magazine out, a new one from the back pouch),
  throw a grenade, radio, draw the secondary, flame gun, jump, crawl, swim, three hand signals,
  hit, die, pick up a rifle; each with an unarmed version.
- **Objects**: the person, the rifle (with its magazine), the helmet and the backpack are
  separate; any can drop off as a rigid body. Everyone carries a compact carbine on his back
  and draws it when the rifle is gone. A flame trooper carries a flame gun (fires standing only).
- **Hit zones**: cylinders on the bones with a damage multiplier each. The user's zones made in the Rig workbench (models/humanZones.js the table's keys; sim/zoneTables.js, sim/itemZones.js) scale a wound by their × over the table's, add zones hit first, and play a changed zone's effect when its hit points run out (sim/wounds.js `zoneEffect`: bleeding, on fire, slowed, an arm useless, dead).

**Fire teams** (`ai/squad.js`, model `squad`): a commander, a gunner and two riflemen advance on
a threat by bounding overwatch, from cover to cover (walls and crates: models `wall`, `crate`),
covering each other with real rounds, throwing grenades, crawling and firing prone when both legs
are hit. Teams talk on the radio (spoken, `audio/radio.js`): contact, the threat moving, a man
down; the first team leads and sends the others to a flank, tells them to hold off or continue,
and calls a pursuit when the threat moves away. Scenario **Squad on a range**; the tool *Squad:
set the threat* moves the threat.

**Sides**: each team has a *Side* param (`ai/sides.js`): *red* (the default) fight you and the blue
teams, *blue* are on your side and fight the red ones (never you: their rounds pass you by, and on a
drawn patrol their guards do not take you for an enemy), *green* is a third side against both.
Teams of different sides fight each other: each sees the other's men as it sees you
(`ai/perception.js`: distance, light, smoke, walls, a moment to notice), the nearest one made out is
its threat and each man fires at the nearest he sees; rounds of another side crack past them
(`m.shotAt`: pinned down), knives and fists land on them too. The leader counts **every hostile he
knows of**: the ones his men see, saw in the last 30 s (`sq.known`, `knownHostiles()`) or that a
friendly team within 60 m sees; and the men standing in the friendly teams fighting beside him (within
40 m) count for his strength, so it is the team that is outnumbered that falls back
(`ai/strategy.js assess`: `a.enemies`, `a.friends`); a team that knows it is outnumbered two to one
weighs it at once, even far off (it breaks contact; pinned down or losing men, it retreats). Each team needs a call sign of its own (two
teams with one call sign are one team). Scenario **Squad against squad**: two blue teams meet a red
one on a long range; outnumbered, the red team retreats.

The range has a **lookout**: model `deck` (`models/deck.js`), a concrete deck 3 m up on pillars
(width, depth and height are parameters), a straight staircase up one side (a step per voxel
layer, so the 3D paths of `ai/enemies.js` and the walk-through climb it) and glass rails round it,
open at the head of the stairs. It gives the world its lookouts (`world.lookouts`: the deck's
corners and the middles of its open sides, at deck height), and the simulation's squads get them
as `host.lookouts` (only in worlds that have any): before contact a rifleman climbs up to look
round, on contact a gunner takes it as overwatch when it sees the threat, and the climb goes by
the stairs (`host.path3d`, the guards' path finder over floors and stairs).


**Character rig** (`src/rig/stage.js`, the editor's *Rig* mode; `rig.html` mounts it on a page of
its own): the soldiers on an empty field, with every clip, the loadouts (rifle, shotgun, pistol, machine gun, flame gun), the
weapon in hand, armour, reload speed and look, the hit areas (shown, resized, damage multipliers:
`operator/rig.js` `ZONES` itself, so edits apply in the world too), damage on click, the gear
(dropped or knocked off as rigid bodies, re-equipped), grenades and flash-bangs, and an FPS
readout. The range it used to have (walls, crates, the deck, squads and their AI, hostiles,
noises, fog and night) is gone: squads are tried out in the voxel world now. The editor mounts it
with `mountRig(el, { onExit })` → `{ show, hide, select, dispose }`; `select({ kind: 'human',
loadout: 'torch' })` (an old `'soldier'` still opens the human) or `select({ kind: 'dragon' })` picks what it shows; its markup and CSS stay
inside `el` (class `rigst`, elements by `data-id`). URL options: `?anim=`, `?zones=1`, `?t=`,
`?tab=anim|hit|gear|dragon`, `?cam=`, `?nopanel=1` and the dragon's below.
Its *Dragon* tab shows the simulation's dragon instead (the same AI and renderer, in a small
field of its own with a wall to climb): every act as a button (rest, walk, run, sniff, roar,
breathe fire, bite, rear and stamp, climb, take off, fly, glide, bank, land, hurt, die, shot
down), a speed control, its hit zones shown and adjustable (radius, length, damage; the
simulation uses the same table), and damage on click with an arrow, a bullet or a rocket: the
zone under the cursor flashes and bleeds (`ai/dragon.js` `DRAGON_ZONES` itself).
`?dragon=1&dact=fly&dzones=1` (or `?tab=dragon`) opens it.
`node scripts/build-rig-artifact.mjs [out.html]` builds `rig.html` as one self-contained HTML file.

### The body inside: anatomy, x-ray and echo vision (sim/anatomy.js, render/anatomyVision.js)

Every person is 17 segments: head, neck, chest, abdomen, pelvis, the arms, hands, thighs, shins
and feet; and the structures that do not run along one segment's axis (`STRUCTURES`). Checked
against real anatomy (PLAN3 DQ): the table and its sources are below.
- **Segments**: each is a capsule in his own frame (posed as he stands, crouches or lies), with
  its bone, its muscles as volumes (each a sector of the segment: the deltoid, biceps, brachialis,
  triceps, the forearm's flexors and extensors, the quadriceps, hamstrings, adductors, the calf,
  tibialis anterior, peroneals, the pectorals, serratus, latissimus, trapezius, erector spinae, the
  rectus abdominis and the obliques, the neck's) and the vessels along it (each by its run: its
  angle round the axis and depth where it turns). The trunk's cross-section is an ellipse (its depth
  `dz` × its breadth: 31 × 25 cm at the chest, ANSUR II's 29 × 25.4 cm at the nipples).
- **Structures** (`STRUCTURES`, moved and scaled with the segment each belongs to): the rib cage (12
  ribs a side from their vertebrae round to their costochondral junctions, the costal cartilages to
  the sternum and the costal margin, with intercostal spaces a round can pass between), the sternum,
  the clavicles, the scapulae, the spinous processes, the pelvis's wings, rami, sockets and sacrum;
  the great vessels (the aorta and its arch, the abdominal aorta to its bifurcation at L4, the iliacs,
  the brachiocephalic, the subclavians and axillaries, the carotids' roots, the pulmonary arteries,
  the venae cavae, the brachiocephalic, subclavian, axillary and iliac veins, the common femorals at
  the groin); the organs as ellipsoids at their size and shape (the brain and brainstem, the trachea,
  the heart on its long axis, the lungs filling the cage, the liver's two lobes under the right ribs,
  the spleen, stomach, pancreas, kidneys, bowel, bladder: a lung is not where the heart or the liver
  is); the glutes and the iliopsoas.
- **Hits**: a hit is the segment the round is in (`hitAt`; the head and neck before the trunk where
  the trunk's rounded top fills the shoulders). His own left and right: the old box zones had them
  mirrored.
- **Wound records**: every wound records what it went through (`e.woundList`: the bones, cartilage,
  vessels cut, organs, muscles, how much they bleed, how deep each was, where it went in, and
  `junctional`: an artery cut where no limb tourniquet reaches it).
- **Cost** (`pathThrough`): the segments' bones, vessels and muscles by centimetre steps along the
  wound (refined to a quarter step where one is met); the structures by ray (an ellipsoid's
  interval, a tube's closest approach), only those whose box the wound's way crosses, posed once a
  body and stance. A rifle round's way ~50–60 µs in node against ~45–50 before (the same machine, under load; ~1.2×); the hit test (`hitAt`) as before.

#### Checked against real anatomy: the reference (PLAN3 DQ)

The average man is 1.80 m (sim/body.js); his landmarks are ANSUR II's men's means (n = 4,082)
scaled by 1.80 / 1.756. Positions are his own frame standing (y up from his soles, z forward, x his
left); they move and scale with his own body (`segmentsOf`, `structuresOf`). A vessel's place on a
limb is its angle round the axis (0 front, +π/2 his left) and its offset (× the segment's radius)
along the segment (t 0 at its top), so it scales with him. Bleed rates are the model's rule: an
artery by its cross-section from the femoral's 2.5 L/min at 8 mm (∝ d², capped at the heart's
5 L/min); a vein a tenth of an artery its size (~10 mmHg driving it against ~90).

| Landmark (ANSUR II mean, scaled) | Model |
| --- | --- |
| Chest breadth × depth at the nipples 28.9 × 25.4 cm; nipple height 1.32 m | chest ellipse 31 × 25.4 cm |
| Waist breadth × depth 32.6 × 23.8 cm; omphalion 1.083 m | abdomen 30 × 23.7 cm; aortic bifurcation (L4) 1.085 m |
| Suprasternale 1.474 m | jugular notch 1.46 m |
| Tenth rib (lowest of the costal margin) 1.149 m | rib 10's front end 1.144 m |
| Axilla 1.362 m; acromion 1.477 m; biacromial breadth 42.6 cm | axillary artery to the teres major at 1.33 m; acromion ±0.18 m |
| Iliocristale 1.088 m; trochanterion 0.923 m | iliac crests 1.07 m; hip joints 0.92 m |
| Cervicale 1.555 m; stature 1.80 m | T1 1.475 m (C7 just above); crown 1.80 m (the head's capsule reached 1.86 m) |

| Structure | Reference position and size | Model | Depth under the skin (model) |
| --- | --- | --- | --- |
| Ribs 1–12 | posterior end at their vertebra, falling forward; 1–7 to the sternum by cartilage, 8–10 to the cartilage above (costal margin), 11–12 floating; ~13 × 6 mm | tubes r 6.5 mm (+3 mm a round's half width); a frontal round at the midclavicular line meets a rib or cartilage ~65 % of the time, from the side ~80 % | 3–5 cm in front (chest wall at the 2nd–5th intercostal space ~4–5 cm), ~3 cm at the side |
| Sternum | jugular notch (T2/3) to the xiphoid (T9–10), ~18–20 cm; manubrium ~5 cm wide, body ~3 cm | 1.46 → 1.25 m, tilted forward going down | ~1.5–2.5 cm |
| Clavicle | S-shaped, sternum to acromion, ~15 cm, ~13 mm thick, subcutaneous | tube r 6.5 mm | < 1.5 cm |
| Scapula | on ribs 2–7 behind, medial border ~6 cm from the midline; spine to the acromion | plate 9 × 14 cm, its spine and neck | ~1–2 cm |
| Spine | thoracic bodies ~4–6 cm in front of the back's skin, the lumbar bodies deeper (lordosis) | thoracic column 5 cm, lumbar 3.5 cm behind the trunk's axis; spinous processes behind | ~3–7 cm from behind |
| Brachial artery | from the teres major's lower border down the medial bicipital groove (between biceps and triceps) to the cubital fossa, medial to the biceps tendon; ~4–4.5 mm | medial: angle −1.6 → −0.4 (his own side), offset 0.55 → 0.45; 4.4 mm, 0.76 L/min | ~2–3 cm |
| Axillary artery | from the 1st rib's outer border through the armpit to the teres major; ~6–7 mm; junctional | tube 7 mm, 1.9 L/min, junctional | — |
| Subclavian artery | over the 1st rib behind the clavicle; ~8–9 mm; junctional | tube 9 mm, 3.2 L/min, junctional | ~3–5 cm from the front |
| Aorta | root by the heart, arch at the sternal angle, down the left of the spine, hiatus at T12; 28–31 mm thoracic | 29 → 23 mm, 5 L/min | — |
| Abdominal aorta | on the lumbar bodies a little left, to its bifurcation at L4 (the navel); suprarenal ~17 mm, infrarenal ~14 mm, < 20 mm | 21 → 17 mm, 5 L/min | ~11 cm from the front |
| Iliac arteries | common ~10 mm to the sacroiliac joint, external ~8 mm to the inguinal ligament | 10 mm (3.9 L/min), 8 mm (2.5), internal 6 mm | — |
| Common femoral artery | from the inguinal ligament's midpoint to the profunda's origin (~4 cm), on the pubic ramus; junctional | tube 9 mm, 3.2 L/min, junctional | ~5 cm |
| Femoral artery | anteromedial in the femoral triangle, medial and deeper down the adductor canal under the sartorius, through the adductor hiatus; 5–9 mm | angle −0.45 → −1.25 → −1.9, offset 0.7 → 0.45; 7 mm, 1.9 L/min | ~4–5 cm mid-thigh |
| Deep femoral artery | posteromedial, deep, by the femur | 5 mm, 1.0 L/min | — |
| Popliteal artery | behind the knee, deepest structure of the fossa; ~6.9 mm | angle ≈ π (behind), 6.6 mm, 1.7 L/min | ~3–4 cm from behind |
| Tibial arteries | anterior on the interosseous membrane, posterior behind the medial malleolus; ~2.5–3 mm | 2.6 and 3 mm | — |
| Radial, ulnar arteries | front of the forearm, the radial on the thumb's side; ~2.5 mm | 2.4 and 2.6 mm | — |
| Carotid, jugular, vertebral | the carotid ~2–3 cm off the midline in the carotid sheath, the jugular lateral to it, the vertebral in the transverse foramina | 6.8 mm (1.8 L/min), 12 mm vein, 4 mm (0.6) | ~2 cm |
| Venae cavae | superior right of the ascending aorta into the right atrium; inferior right of the aorta, through the liver; 20–25 mm | 20 and 22 mm | — |
| Heart | ~12 × 9 × 6–7 cm, behind the sternum's body, its apex in the left 5th intercostal space at the midclavicular line | ellipsoid 13 × 9.6 × 8 cm on its long axis, ~0.52 L | ~3.5 cm |
| Lungs | apex 2–3 cm over the clavicle's medial third to the diaphragm (6th rib in front, 10th behind), mediastinum to the ribs; ~2–3 L each | 2.0–2.1 L each, not where the heart, liver, spleen or stomach are; ~59 % of the cage's cross-section at 1.33 m (inside the ribs, 23 × 17 cm) | ~2.5–4 cm |
| Liver | right upper quadrant under the right dome (5th rib) to the costal margin, the left lobe across the midline; ~1.5 L, ~21 cm across | right lobe 13 × 14 × 14 cm, left lobe; 1.5 L | ~4 cm from the front and the side |
| Spleen | left 9th–11th ribs, mid-axillary; ~12 × 7 × 4 cm, ~150–200 mL | 0.21 L | ~3 cm from the side |
| Kidneys | T12–L3, the right lower; ~11 × 6 × 3.5 cm | 11 × 5.6 × 3.6 cm, 0.12 L | ~5 cm from the back |
| Stomach, pancreas, bowel, bladder | left upper quadrant; across L1–L2 behind the stomach; the abdomen below; behind the symphysis | ellipsoids | bowel ~4 cm from the front |
| Brain, brainstem | ~1.3–1.4 L; the brainstem at the skull's base | 1.42 L; the brainstem (instant, as the brain) | ~1.5–3 cm |
| Pelvis | iliac wings to the crests, the sacrum, the pubic rami to the symphysis, the ischium, the acetabulum | plates, tubes, the hip joint | ~5–7 cm from the front |
| Muscles | the main groups as the atlases place them | sectors of the segments (front, sides, back; deep or superficial), the glutes and psoas as volumes | — |

| Bone | Model threshold (J: a cut's, sim/bodyHarm.js severChance) | Reference |
| --- | --- | --- |
| Femur | 600 | dynamic three-point bending: 458 ± 95 N·m (Funk et al. 2004), 412 N·m (Kerrigan et al. 2003), ~4.3 kN |
| Tibia and fibula | 400 | lower than the femur's (the same studies' leg tests) |
| Humerus, radius and ulna | 220, 160 | — |
| Pelvis | 900 | side impact 7–13 kN for men (sim/injury.js: 5 kN fractured, 10 kN unstable) |
| Ribs | 40 | a rib's dynamic bending: lateral specimens stronger than anterior (Kemper et al. 2007) |
| Clavicle, sternum, scapula | 60, 120, 150 | — |
| Skull | 80 | sim/injury.js: HIC ≈ 1000 (a 5.5 m/s impact) a fracture |

A round or a fragment that meets a bone breaks it (as before); the threshold is what a blade's cut
needs to take the part off.

**Bleeding and the drill**: a tourniquet only on a limb and only where it lies above the cut
(`physiology.js tourniquetable`: a limb's wound, not `junctional`): the brachial, the femoral below
the profunda, the popliteal, the tibials, the radial and ulnar. Junctional bleeds (the common
femoral at the groin, the external iliac, the axillary in the armpit, the subclavian, the carotid at
the neck's base) and the trunk's (the aorta, the venae cavae, the iliacs) need packing and pressure
(TCCC: the axilla, the groin and the neck's base are junctional; packing with a hemostatic dressing
and pressure). The aorta, the venae cavae and every artery do not clot shut; the other veins clot.

**Sources**: ANSUR II (Gordon et al. 2014, *2012 Anthropometric Survey of U.S. Army Personnel:
Methods and Summary Statistics*, NATICK/TR-15/007; the men's public data, https://www.openlab.psu.edu/ansur2/,
the means computed from it); Gray's *Anatomy of the Human Body* (20th ed., 1918, public domain:
the ribs, the sternum, the scapula, the vessels' courses); Kenhub, *Brachial artery*
(https://www.kenhub.com/en/library/anatomy/brachial-artery) and *Medial bicipital groove*
(https://en.wikipedia.org/wiki/Medial_bicipital_groove); Radiopaedia, *Abdominal aorta* and *Aorta*
(https://radiopaedia.org/articles/abdominal-aorta-1, https://radiopaedia.org/articles/aorta: L4, 28 mm
thoracic to < 20 mm infrarenal); normal abdominal aortic and iliac diameters
(https://pmc.ncbi.nlm.nih.gov/articles/PMC9692199/: 16.8 mm suprarenal, 13.6 mm infrarenal); the
level of the bifurcation (https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12427873/: L4 in 68.5 %);
brachial diameter ~4.4 mm (flow-mediated dilation studies, e.g. https://pubmed.ncbi.nlm.nih.gov/29195110/);
the common femoral 5–9 mm (StatPearls), the popliteal 6.9 mm (reference values); Funk, Kerrigan,
Crandall 2004 and Kerrigan et al. 2003 (femur bending:
https://pmc.ncbi.nlm.nih.gov/articles/PMC3217417/); Kemper et al. 2007, *The Biomechanics of Human
Ribs* (https://saemobilus.sae.org/content/2007-22-0011); junctional hemorrhage and packing (NCBI
Bookshelf https://www.ncbi.nlm.nih.gov/books/NBK597371/, the TCCC guidelines); a femoral arterial
puncture losing 18.8 % of the blood volume in 45 s (swine, https://pmc.ncbi.nlm.nih.gov/articles/PMC3786550/).
The organ sizes are the anatomy texts' usual adult values.

**Left** (not modelled): the diaphragm as a sheet (the lungs and the liver meet at an ellipsoid's
edge), the heart's chambers, the oesophagus, the spinal cord's own effects (a hit spine is a
fracture, no paralysis), the ribs as flat bands (round tubes), the trunk's back corners (an
ellipse is rounder than a back), the lying pose's depth (he lies on his back).

**Physiology** (`sim/physiology.js`): what the wounds do.
- **Blood** (~5 L): each wound bleeds at what it cut (the common femoral ~3.2 L/min, the femoral ~1.9, an organ its rate,
  flesh a little). What is not arterial clots in a minute or two; moving keeps it open.
- **Shock** by the share lost: class II past 15 %, III past 30 %, IV past 40 % (down,
  unconscious); past half he dies. A round through the brain or the heart kills at once.
- **Pain** from fractures, organs, flesh and blows fades over minutes; pills and morphine ease it.
  It and shock spoil his aim (`m.painK`).
- **His limbs** (`m.limbs`): a broken bone leaves 0.15, a round through the muscle 0.5. A limb under
  half takes the rifle away (the knife stays); a leg under 0.4 limps, both crawl. A splint gives
  some back. A tourniquet stops the bleeding, and over half an hour the limb goes with it.
- **Treatment** follows the drill (`treatNext`): massive bleeding first (a tourniquet on a limb,
  packing elsewhere and for a junctional bleed: the groin, the armpit, the shoulder, the neck), then bandages, a splint, something for the pain, from the kit (`MED_KIT`:
  an IFAK, a medic's bag).
  - Self-aid: a man with a limb's artery bleeding (not junctional), a tourniquet and a good arm puts it on himself.
  - The casualty drill's first aid treats by the drill with the rescuer's kit.
- The old fields (`bleed`, `canFire`, `speedFactor`, `crawling`) are kept, worked out from this.

**Vision**: see into people, through their clothes and through walls.
- **X-ray**: a radiograph: greys added up where they overlap (the denser, the brighter) over the scene
  darkened (one draw over the screen); the body's soft tissue translucent, brightest where it is
  thickest, rounded (capsules, not cylinders); the bones in their shapes, bright at their edges (the
  cortex): the skull with its face and jaw, the cervical, thoracic and lumbar vertebrae, the ribs
  curving round from the spine to the sternum, the clavicles and scapulae, the pelvis's wings, sacrum
  and rings, long bones swelling to their ends (two in the forearm and the shin, the femur's neck and
  head), the hands' and feet's small bones; a broken bone marked red. Each segment's bones are one
  mesh, posed point by point into the stance.
- **Echo**: an ultrasound's look: arteries in muted red, veins in muted blue, glowing softly through
  each other with a speckle, the organs and the muscle and fat as soft shells; the vessels wander
  along their run, narrow toward their ends and send off side branches (they were straight tubes); a
  bleeding wound pulsing where it went in.
- **What they wear and carry** (`dressForVision`, operator/rig.js `visionKit`, render/enemies.js): drawn
  see-through after the darkening, graded by density, not as dark slabs over the radiograph (browser
  check round 5: the knights' great helms and plate hid the head and the vessels). In the x-ray metal
  (plate, a helm, the weapons) a pale translucent shell, brightest edge-on, faint face-on so the skull
  shows through; cloth and polymer fainter; in the echo all but gone. Their own materials come back at
  off (`VISION.mode`, set by `AnatomyVision.setMode`).
- **How to switch it**: **Y** in the walk-through cycles normal / x-ray / echo; `?vision=xray|echo`;
  a film camera's **Vision**.
- **His own body**: each man's figure is built for his body (`e.body`, below): a tall man's skeleton is
  drawn tall.
- **Cheap**: a figure is one mesh a see-through material (`mergeByMaterial`: 2 draws x-ray, 5 echo; they
  were 34 and 67 a man, and four men's x-ray and echo in the Rig fell to 8–17 fps at ~480 draw calls);
  the Rig's is skinned to his bones (operator/rig.js `showAnatomy`: each segment's vertices wholly on
  its bone). The world's vision draws a man further than `LOD_FAR` (14 m) with a coarser build
  (`DETAIL`: fewer sides to the bones, vessels and organs, ~half the triangles).

### His body: the skeleton's proportions (sim/body.js)

The sculpting tool's first layer (PLAN3 phase CM, phase 1): each bone's length and width, kept with the
agent (ai/agents.js `body`) and carried into scenes and Play (models/squad.js men, the world's man
`e.body`, models/voxelizer.js). Null is the average man (1.80 m, 80 kg).
- **Fields** (`BODY_FIELDS`, factors of the average man's): head size; neck length and width; the
  chest (thoracic spine) and waist (lumbar) lengths; the torso's width; shoulder and hip width; each
  arm and leg bone's length and width; hand and foot size. **Presets** (`BODY_PRESETS`): average,
  tall and lean (1.98 m), short and stocky (1.60 m), heavy (120 kg), woman (1.69 m), teenager (1.61 m).
  Picked in the Rig (rig/bodyPanel.js) or as an agent preset, the heavy man and the woman bring their
  muscle and fat too (`presetBody`, `PRESET_FLESH`: sim/bodyLayers.js LAYER_PRESETS of the same name),
  so his clothes and plate carrier, baked over his muscle and fat (operator/sculptLayers.js), show the
  build (the belly 4 cm out, the bust 2.7 cm; the bones alone barely read dressed); the other presets
  keep his layers. His brush sculpt is kept.
- **Height is the result**: `stature(B)` adds the bones up, feet to crown; no field scales the whole.
- **What follows** (`bodyStats`): mass (each segment's share by its volume), reach, the height he
  reaches, stride, strength (the limbs' cross-section; muscle comes in phase 2).
  - Mobility (ai/loadout.js `mobility(total, { build })`, `applyKit` from `m.body`): his mass carries
    the load, his stride sets the walk, run and sprint (by the square root, as the Froude number
    has it), his reach the jump climb, his legs the vault.
  - Rock climbing (ai/climb.js `climbDims`, `newClimber(H, start, { body })`): his arm's reach, legs,
    shoulders and hips decide which holds he reaches and where his body hangs.
- **The layout** (`layout(nodes, B, ground)`): a tree of joints, each with its bone's map (along its
  axis by the length, across by the width); a child joint is the parent's mapped joint plus the
  parent's map of the offset (the shoulders' own width); the whole put back on his feet. The figure
  and the anatomy both use it.
- **The anatomy follows** (sim/anatomy.js `segmentsOf(B)`, cached per body): every segment's axis
  where his bones put it, its radius, bone (radius, fracture energy by the cross-section, the spine
  behind the axis), vessels (round the axis as a fraction of the radius) and organs (moved and scaled
  with their segment). `posed`, `hitAt`, `pathThrough` and the wound records use the man's own;
  crouched and lying he folds at his own knees and hips. So a round at 1.45 m goes through a tall
  man's heart and a short man's skull. The x-ray and echo draw each body's own (`figure(mode,
  stance, body)`; `anatomyGroups` for a figure to wear on its bones).
- **The figure** (operator/rig.js `OperatorFigure.setBody`, render/enemies.js per man; pooled
  figures take each man's):
  - The bones are moved to his joints, and the shared sculpt is bound to them through each bone's
    map in the skeleton's inverses (`v' = J' + M (v − J)`). The same meshes, material and shader skin
    onto any body: nothing re-sculpted, no program compiled. Meshes bound later (a beard, a coat's
    skirts) keep his inverses (bound with an identity bind matrix).
  - The clips stay the average man's. Each frame `fitPose` fits them to him: his hips drop by his
    legs' length (the feet planted where the clip has them, on the ground); the weapon is placed with
    his shoulders; each hand reaches its grip (or, free, swings with his arm's length), and each foot
    is put back when thigh and shin are of different proportions (two-bone IK in the parent's frame,
    the end bone turned as the clip has it). It is undone at the start of the next frame, as the
    twist and look are. Bone transforms only, nothing allocated: about 2–5 µs a man a frame (node).
  - What hangs on his bones moves with them (`fitBody`): the pack, the belt's kit, the sheath, the
    hats, helmet and goggles (scaled with his head); his hit zones (`ZONES`) on his bones' new
    lengths and widths. Re-fitted after setLooks, setLoadout, setOutfit and the weapon setters.
  - `showAnatomy('xray' | 'echo' | 'off')`: his own anatomy on his bones (the limbs turned from the
    anatomy's standing axis onto the bone's), so it follows every clip.
- Tests: test/body.test.js (the height from the bones, the presets, the anatomy inside the body for
  the extremes, a hit meeting different structures in a tall and a short man, feet on the ground and
  hands on the grips across clips, the bind, the x-ray on the figure, save and load through the
  library into a squad and Play, the climber's reach).

### His muscle, fat and skin, and brush sculpting (sim/bodyLayers.js, sim/bodySculpt.js)

The sculpting tool's second layer (PLAN3 phase CM, phase 2), kept in his body (`B.layers`, `B.sculpt`:
sim/body.js normalizeBody), so it goes wherever phase 1's body goes: the agent, the squad's men, the
world's man `e.body`, his figure and his anatomy (the brush sculpt alone changes neither anatomy nor mass).
- **Muscle** (`MUSCLES`): neck, deltoids, chest, biceps, triceps, forearms, back (lats, traps), core,
  glutes, quads, hamstrings, calves; each a volume (−1 wasted .. +1 a bodybuilder's) and a definition
  (drawn as the edges of the muscle pressed in and its middle fuller, as far as his leanness lets it).
  **Fat**: his body fat (4–45 %, the average man 18 %) and where it sits (belly, hips, buttocks, thighs (PLAN3 FH:
  the seat and the thighs split off "hips and seat"; a file with the hips' value alone gives all three that), chest,
  arms, face and chin). **Skin**: veins and tendons (by default by his leanness and muscle), age,
  up to four scars (segments in the bind pose). Presets: lean, athletic, bodybuilder, skinny, heavy,
  obese, old. Null is the average man.
- **The surface**: each vertex of the shared sculpt gets its share of every muscle and fat region once
  (`surfaceWeights`, by its region and place along a limb from rig.js skinWeights' `aG`, its height
  and facing; the upper arm's biceps on the inside of the elbow's bend, whatever pose the bind holds the
  arms in): `surfaceBasis`, shared by every body. A body's displacement along the normal (the normals
  evened over the mesh, `smoothDirs`: a navel does not fold in) is those shares × his values
  (`surfaceValues`, `surfaceOffset`).
  - **The shares are the muscles' forms** (1 at a belly's middle, 0 at its edges and in its tendons): the
    pectorals a fan from the sternum to the arm, the lower edge a shelf rising to the armpit, the serratus'
    fingers under it; the deltoid a cap (all round but the armpit) narrowing to its insertion; the biceps a
    belly with its tendon to the elbow, the brachialis beside it; the triceps' horseshoe (the outer and the
    long head, the flat tendon above the elbow); the forearm full below the elbow, tapering into the
    wrist's tendons; the lats the back's V, the trapezius' diamond; the abs' blocks (three tendinous lines
    across, the linea alba down the middle) and the obliques; the glutes' domes; the quads (rectus, the
    outer sweep, the teardrop over the knee, the adductors), the hamstrings parting at the knee; the
    calf's two heads (the inner lower), the soleus, the tibialis. Fat: the belly (lowest in front, out to
    the flanks), the hips, seat and outer thighs, the chest (a woman's breasts: that region up to 3×), the
    backs of the arms, the cheeks and under the chin. A volume of 1 moves a belly's middle by its
    `thick` (2.6–3.4 cm for the big groups). The presets (skinny, lean, athletic, bodybuilder, heavy,
    obese, old, woman: the woman's also sets her skeleton, sim/body.js's woman, in the Rig) each have a
    silhouette of their own (test/sculptFigure.test.js *the builds*: the arm, the thigh, the belly, the
    chest's width and the bust measured on the bare body).
- **The hit anatomy follows** (sim/anatomy.js `withTissue`, `tissueAt`): each segment's radius grows
  or shrinks by his muscle and fat over the average man's there (`tissueOf`); the vessels stay where
  they run round the bone (half the muscle's growth over them), so the depth from his skin to an
  artery is his. `pathThrough` reports `depths` (how deep under his skin each bone, vessel and organ
  was met) and `tissue` (the fat and muscle over the segment it went in at); the wound records keep
  both. A fragment that reaches a skinny man's femoral artery stops short of an obese man's.
  **Mass and strength** (`layersStats` in body.js bodyStats): lean mass by the muscle, fat by his
  fraction; so mobility and the climber see them.
- **The bare body** (operator/sculpt.js `anat`, `handsBare`; operator/rig.js `loadAnatAssets`): the man
  under his clothes, sculpted as a base mesh for sculpting: the ribcage, the clavicles and the
  trapezius' slope, the pectorals' plates, the lats and the shoulder blades, the spine's ridges, the
  rectus and the obliques, the navel, the glutes; the deltoids, biceps, brachialis, triceps, the elbow,
  the forearm's muscles; the thighs' quads, adductors and hamstrings, the knee and its cap, the calf's
  heads, the tibialis, the ankle's bones, a bare foot with its toes; dark briefs (drawn by the mesh's uv,
  skinShader.js); his bare head (faceBare) and bare hands (no gloves, cuffs or knuckle pads). Torso,
  arms and legs are one closed mesh (labels 6 and 7 the legs, skinned as the legs' mesh), at the
  person's spacing, sculpted in workers when the sculpt mode first opens (a few seconds), never in the
  game. **His clothes sit over it**: every garment vertex (the person, the legs, the plate carrier) knows
  how far it is out from the bare body's skin (`skinDepth`, worked out as it is sculpted: geometry
  `userData.skinDepth`), and reads his sculpt and his muscles' shares there (sim/bodySculpt.js
  `anchorsOf`), so the clothes follow the body he was sculpted as.
- **Brush sculpting** (sim/bodySculpt.js): offsets on the base body in the bind pose, kept in a sparse
  lattice (6 mm cells, bricks of 8³ while edited), so they belong to places on the body, not to one
  mesh's vertices: the bare body, the clothes over it and the near and coarse meshes take the same
  sculpt, and it skins with every clip and phase 1's bone maps. A dab at the default radius (4 cm) and
  strength (0.5) moves the middle ~4 mm. Layers (named, strength 0..2), a mask (invertible), symmetry (`mirrorHit`),
  undo and redo by stroke (`SculptDoc`); the brushes (`SculptSession`) work on the displayed mesh's
  vertices (neighbours for smooth, the plane under the brush for flatten and pinch, the held vertices
  for grab) and write each vertex's change into the active layer's cells by the trilinear weights.
  **Saved sparse, quantized and delta-coded** (`encodeField`, version 2; version 1 still read): the
  touched cells as rows along x (a start and a length each), the offsets at the layer's own step as the
  change from the cell before in the row, Rice-coded, base64: ~1.4 characters a cell (a stroke's 2,000
  cells ~3 kB; version 1 took ~5.6 a cell).
- **The figure** (operator/sculptLayers.js; OperatorFigure.setBody calls `fleshFigure`, setDetail
  `fleshDetail`): his design (`fleshKey`) baked once into his own copy of the body's meshes (person
  and plate carrier): positions (Float32) and normals (bytes); every other attribute, the index, the
  material and the program shared. Near the camera the full meshes' bake, further off the coarse
  ('low') one; shared by every figure of the design; within `FLESH_BUDGET` (12 near, 64 coarse
  designs), past it the average body. Nothing of it runs per frame.
  - Cost (node, scripts/sculptCost.mjs): one near design 2.45 MB and ~60 ms to bake (163 k vertices);
    a coarse one ~0.2 MB and ~8 ms (13.7 k). 4 agents (all near): 9.8 MB; 20 (4 near): 13.1 MB;
    100 of their own designs (4 near, 64 coarse kept, the rest the average body): 22.8 MB. A frame's
    update per man the same as the plain figure's (a few µs either way, noise).
  - The skin's detail (operator/skinShader.js, uniforms of his material; one shared program
    'operator-v10'): veins on the forearms, the backs of the hands and the neck; tendons; age;
    scars; the sculpt view (`skinView`: his clothes drawn as his skin, when he is sculpted clothed); the
    bare body's briefs. **Veins** are the superficial veins where anatomy runs them, raised (a rounded rise
    ~5 mm wide, ~1 mm high in the bump, bluish), as strong as his leanness and muscle show them: the
    cephalic up the forearm's thumb side and the biceps' outer edge, the basilic up the little finger's
    side, the median cubital across the elbow's front, the median vein up the forearm, a lean man's branch
    across it, the back of the hand's arch and its veins, the external jugular down the neck's side
    (behind the jaw to the collarbone; the anatomy's jugular, sim/anatomy.js, runs deep under it). Each
    in its bone's own frame (along it, round it at right angles: constants of the one program,
    `VEIN_FRAMES`, `HAND_FRAMES`), so it stays on the arm whatever its muscle; on the forearm the
    cephalic and basilic wind round to its back towards the wrist, and a vein runs up the back's middle
    (a pronated forearm, the rifle's hold, shows its back). Program 'operator-v11'.
  - **Weather masks** for phase 5 (`skinMasks(fig)`): 18 regions (head, neck, chest, belly, back,
    seat, each upper arm, forearm, hand, thigh, shin, foot) × wet, mud, snow, sweat, a uniform array
    (no texture): `set(region, channel, v)`, `each`, `clear`, `mud(M)`. Wet darkens and glosses,
    snow settles on what faces up, sweat glosses skin and darkens cloth. The world's mud (sim/mud.js,
    render/enemies.js) goes through `mud()`: the coarse `uMud` as before, and its regions — until the
    weather on him (phase 5, below: [the weather on the body](#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs))
    steps; then his masks are its, with `uWxE` (the mud's colour and dryness, the water line, the rime).
  - The Rig's sculpt mode edits a live copy (`startSculpt(fig, B, { anat })`): on the bare body (its
    meshes in the person's place, the legs' mesh hidden), the brushes' vertices moved in place and
    uploaded by range; `skinPositions` and `pickMeshes` find the brush on his posed meshes on the CPU
    (any clip, any body) and take it back to the bind pose.
  - **The sculpt mode** (rig/sculptPanel.js): opens on his clothed meshes and moves onto the bare body
    when it is in (`ready`); everything on his bones but his body's meshes is hidden (kit, weapons,
    pouches, holster, sling, the belt's kit, a beard's shell; by their render layers, not their
    visibility: the figure shows its sling by the clip every frame, which was the "strap" drawn over his
    shoulders; 🎒 Kit shows them); 👕 Clothes shows him
    dressed over the body as sculpted (and brushes through them). The brush is painted on his skin
    under the mouse (its radius, its falloff; warm for the brushes, blue for the mask) and each dab
    shows as it is made; **View**: front, side, back, ⛶ frame him (F), ⌖ the last place brushed
    (Shift+F); the wheel zooms.
- Tests: test/bodyLayers.test.js (the layers on the surface and in the anatomy, a hit's depths in a
  heavy and a lean man, the codec, the brushes, symmetry, masks, layers, undo, save and load into a
  squad), test/sculptFigure.test.js (the bake, offsets through five clips and two skeletons, the
  budget and the memory of 4, 20 and 100 agents, the weather masks, the sculpt mode's live copy),
  test/sculptPanel.test.js (the Rig's panel: the bare body, the kit hidden, the views, the cursor),
  test/sculptFigure.test.js *the bare body* (one closed skin mesh, the clothes' skin depths, a sculpted
  chest the shirt follows) and *the builds* (the presets' silhouettes, the pectorals' shelf, the abs'
  blocks).

### His hair and a creature's coat: grooming (sim/groom.js, operator/hairGroom.js, render/furGroom.js)

The sculpting tool's third layer (PLAN3 CM, phase 3): a man's hair, beard, brows and body hair,
a dog's and an animal's coat, groomed with brushes and drawn by tier and distance.
- **The groom** (sim/groom.js), kept with the agent and compact: a man's in his looks
  (`looks.groom`), a dog's in `dog.groom`, an animal's in `animal.groom` (ai/agents.js
  normalizeAgent cleans it; it goes into squads, `agentToMan`, and with the dogs' and animals' scene
  params into the world: models/dog.js, models/animal.js). Null is the base alone.
  - **The style base** (`groomBase`): a man's hairstyle and beard from his looks (none, short, long,
    ponytail, beard; clean, stubble, full: `HAIR_STYLES`, `BEARD_STYLES`, brows, body hair), his hair's
    colour, grey at the tips with age; a dog's breed (each part's length from models/dog.js BREEDS'
    fur as render/dogs.js builds it, the tail by its kind), an animal's species and coat (a lion's mane).
  - **Per region** (a man: scalp, brows, beard, body; a creature: trunk, leg, head, tail, muzzle,
    mane, pale): length, density, clump, curl, lie (straight out .. flat along the comb), the colour at
    the root and at the tip (null: the coat's own), a pattern (spots, stripes, brindle, saddle,
    tipped) and its colour. Only what differs from the base is kept.
  - **Per place**: the brushes' sparse grid over the bind (rest) pose (12 mm cells a man; by its size
    a creature), 12 channels of a byte each (length as log2, density, clump, curl, the comb's lean,
    the paint's colour and weight, the pattern's weight), sampled trilinearly, so any mesh over the
    body reads it (`groomAt`). Saved sparse: each cell's key delta-coded and only its non-zero
    channels, base64 (~10 characters a cell; a stroke of a hundred cells ~1 kB).
- **Brushes** (`GROOM_BRUSHES`, `GroomDoc`): comb (the strands laid along the stroke, on the
  surface; a dab writes the cells of a disc under the brush, not the ball round it), grow and cut, fill and thin, clump, curl and straighten, paint (a colour), pattern (the
  region's markings), reset; the mask (paint, erase, invert, clear); radius, strength, falloff;
  symmetry (a man's head mirrored by its own frame: the head is sculpted turned to its aim, so its
  middle is not the figure's x = 0: hairGroom.js `mirrorGroomHit`). Undo and redo by stroke.
- **A man's hair drawn** (operator/hairGroom.js `HairRig`, attached by OperatorFigure.setLooks;
  `fig.hair`):
  - **shells** over the skin where it grows: his face mesh's scalp (id 19), the beard (faceRig.js
    beardMask), the brows' arch (`browMask`, where garment.js paints them), on the bare body (the sculpt
    mode) his body hair by his bones (chest, forearms, shins). One instanced draw of the hair-bearing
    triangles, the short layer up to 3 cm (`SHELL_MAX`: what is longer hangs as cards), each strand a
    cell of the surface laid along the comb (as long along it as the strand, ~1.6 mm across),
    waved by the curl, drawn into locks by the clump, thinning to its tip, its colour root to tip; the
    skin's own painted hair (shader.js id 19, garment.js's beard and brows) is the root under them;
  - **cards** for what grows long (long hair, a ponytail, whatever the grow brush made longer than
    6 cm): locks as ribbons from roots on the scalp, laid along the comb then hanging under gravity
    round an ellipsoid of his head and a column of his neck and torso, waved by the curl; a ponytail's
    gathered at its tie and hanging from it. 720 locks long, 420 a ponytail, in one random order:
    drawn as a prefix (the LOD), wider as there are fewer;
  - **by tier and distance** (`hairLod`, render/quality.js `hair`, `hairNear`): ultra 12 shells and
    every card within 6 m; high 8 shells and 60 % of the cards within 4 m; shells only at medium
    (4, a quarter of the cards; within 7.5 m: the laptop's tier stays cheap, two draws at most); past
    2.5 × hairNear, and on low and lowest, the painted hair alone (long hair keeps an eighth of its
    cards, its silhouette). The distance from the camera that draws his body (seen once a frame);
  - both skinned to his skeleton as his face (bound with his body's inverses: phase 1's bone maps
    carry them). The geometry cached per face mesh and groom (16 a mesh, shared by every man of the
    same looks), the cards built only when first drawn.
- **The dogs' and animals' coats** (render/furGroom.js): their merged fur (render/animals.js
  mergeCreature, one instanced draw of every shell) keeps each vertex's place in the creature's rest
  frame, its part and its part's frame; `applyCreatureGroom` sets, by vertex, the length (× the
  part's own: 1 where the breed's coat is kept), the density, clump and curl, the comb's lean (in the
  part's frame), the paint and the markings (`uMarkKind`, their colour the region's or the coat's).
  DogRenderer and AnimalRenderer apply `d.groom` / `a.groom` when it changes (a groom of nothing
  draws the coat as before). The hoofed beasts and the fox (render/beasts.js, skinned, shared per
  species), the apes and monkeys (render/apes.js) keep their coats (the weather only, below).
- **Species presets** (FEAT-180, PLAN3 GS; sim/groomPresets.js): each species and coat a groom as data,
  public/library/grooms/species.groom.json (`fireSim.groomPresets`: 41 presets, the coat's colours at
  each region's root and tip, its markings as pattern and patCol). The Groom tab on an animal: **Use the
  preset** (its regions into the groom, to brush over), **Save as species preset** (`keepGroomPreset`, kept
  in this browser) and **Forget**. AnimalRenderer draws a kept preset on every animal of that species and
  coat without a groom of its own (`groomPresetOf`: two map lookups an animal a frame, ~30 ns); with none
  kept the coat shaders draw it as before (the groom's six patterns only come near their markings).
  `groomPresetsFile` writes the project's presets with the kept ones over them. The Rig workbench's
  **Apply coat preset** (`speciesGroomPreset`) reads the same data.
- **The shading** (render/furShade.js, shared): an anisotropic highlight along the strand in two
  lobes (Kajiya-Kay, the second shifted to the root and tinted, as Marschner has it) for each
  directional light, and backlight scatter (the sun through the strands, at their tips).
- **Wind and motion**: `FUR_WIND` (the wind at the figures; `setFurWind`), one spring per figure
  (`FurSpring`: the wind less his head's or the creature's velocity, damped; it swings on when he
  stops) bends the shells and cards by the square of how far out along the strand; each lock
  flutters by the wind's strength.
- **The weather hooks for phase 5**: a man's hair reads his head's weather mask (operator/
  sculptLayers.js skinMasks: head's wet and snow), a creature's fur `d.wx` / `a.wx` ({ wet, snow }) or
  `creatureWeather(F, wet, snow)`, the shared coats `setCreatureWeather` (`CREATURE_WX`). Wet clumps
  and flattens the strands (they hang and stick: a quarter shorter, more droop), darkens (× 0.55) and
  glosses them (the highlight three times as strong and sharper); snow sits white on the strands that
  face up, their outer shells (sim/groom.js `wetGroom` says the same numbers). Phase 5 drives them
  ([the weather on the body](#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs)):
  his hair the wettest of his head, his face's lower half (the beard) and a sweating brow; rime
  (`uFurRime`, a hard frost) whitening the tips whichever way they face; each figure's spring its own
  wind (`windLocal`) where the weather gives it one.
- **The Rig**: the sculpt mode's **✂ Groom** tab (rig/groomPanel.js, beside 🗿 Body): the brushes on
  his head and body (picked on his skin, under the hair, in whatever pose he holds), his style
  (hairstyle, beard), each region's fields, a preview of wet, snow and wind; each stroke drawn at once
  (his hair rebuilt at most every 120 ms while it goes on) and saved into his looks (the agent's, by
  agentPanel `setGroom`). A dog's or an animal's agent: **✂ Groom…** in its Looks opens the same tab
  on a stand-in of its kind on the stage (`openCreatureGroom`: built and merged as the world builds
  it, standing; picked in its rest frame, `pickCreature`), its breed or coat as the base, saved with it.
  - **The waiting state**: the first time the sculpt mode opens his bare body is made (a few seconds,
    in workers); till then "Preparing the body…" with a spinner, over the stage and in the panel, and
    the figure hidden (it was his clothed body drawn as skin, without legs).
- **Cost** (node, the 'game' meshes): a man's shells 1.7 MB of geometry
  once per look (17 k vertices: the scalp's, the beard's, the brows'), long hair's cards 1.4 MB (720
  locks × 22 vertices), a ponytail's 0.8 MB; built in 80–160 ms the first time a look is drawn (a
  second man of the same looks: under 1 ms, cached); a frame's update 2–6 µs a man (the level, the
  spring, the mask). At medium two draws at most for his hair (the shells instanced; the cards one
  draw). A dog's groom applied in ~2 ms; its fur +72 kB of attributes and 81 kB of rest data, still
  one draw.
- Tests: test/groom.test.js (the brushes' fields, symmetry, undo, save and load with the agent, the
  level of detail by tier and distance, a breed's default coat, the wet), test/groomFigure.test.js
  (the hairstyles on the figure, the LOD and its draws at medium, a combed and cut groom drawn, the
  wind's spring and the head's mask, a dog's and an animal's coat from their groom, the sculpt mode's
  waiting state and Groom tab, a dog groomed on a stand-in).

### His clothes by patterns (sim/clothPattern.js, sim/clothDrape.js, operator/clothFigure.js)

The sculpting tool's fourth layer (PLAN3 CM, phase 4): garments made as a tailor makes them, from
flat panels sewn round the body, draped on his bare sculpted body and drawn by tier and distance.
They replace the clothes painted on the soldier's body; whoever has no pattern (the crowd, the
period figures, a far man) keeps the old ones.
- **The pattern** (sim/clothPattern.js), kept in his looks (`looks.cloth`: { v: 1, g: [garments] },
  ai/agents.js normalizeAgent keeps it compact): a garment is panels and seams.
  - **A panel**: its outline as points (u across, v down, metres), each edge's curve by a bulge
    (its handle: the middle pushed off the chord), edges named (neck, shL, ahL, side, hem, cuff,
    waist, cf…); where it goes on him (`part`: the torso, the neck, the head, an arm, a leg), its
    angle round the part (`at`: 0 the front, π the back; an arm's 0 its top), how far down (`y`) and
    the angle it covers (`span`); edges pinned (held on him: a waistband, a collar, a cloak's neck);
    whether it moves live (a skirt, a cape, a coat's tails, a scarf's end, an apron).
  - **A seam** joins two edges along their lengths (`[panel, edge, panel, edge]`), their direction
    the nearer pairing of their ends when placed; an edge a little longer than the one it is sewn
    to (a sleeve's cap) eases in.
  - **Per garment**: material (`CLOTH_MATERIALS`: cotton, wool, leather, canvas, denim, silk, nylon:
    stretch, bend, weight, friction, roughness, sheen, its thickness), colour, print and its colour
    (plain, stripes, check, camo, dots, herringbone, a cross), fit (`ease`: × 1 + ease across, −10 %
    tight to +50 % loose), thickness (mm), layer (0 next to the skin: a shirt 1, a jacket or smock 2,
    a coat 3, a cloak, a tabard or an apron 4, a scarf 5).
  - **Templates** (`CLOTH_TEMPLATES`, the average man's measures in the held-rifle bind pose): T-shirt,
    shirt (long sleeves, collar, cuffs), jacket, coat to the knee, combat smock (camo), trousers,
    cargo trousers (pinned side pockets), breeches to the knee, skirt, dress, waistcoat, period coat
    (cut away in front, turned cuffs), cloak or cape, hood, tabard, apron, scarf; boots and gloves as
    shells.
  - **Saved compact** (`encodeCloth`): a template's panels and seams left out where they are
    unchanged (a T-shirt, cargo trousers and boots: ~100 characters), an edited outline in mm (an
    edited shirt ~1.9 kB).
- **The drape** (sim/clothDrape.js), pure JS (node, a worker, the page):
  - *the body*: the bare anatomical body's distance field (operator/sculpt.js `SC.skinDepth`, the
    clothes' skin depths' own), sampled lazily into a 1.5 cm grid once (3 MB when all of it is
    asked for), his head an ellipsoid; grown by his muscle and fat exactly as his body's bake
    grows his skin (`growOf`: sim/bodyLayers.js surfaceWeights and surfaceOffset at the skin's point
    under the cloth: a heavy man's belly, a bodybuilder's quads; cached by place);
  - *cut* (`panelMesh`): a 2.5 cm square grid over the outline, the cells with a corner inside kept,
    the corners outside put on the outline, close ones welded; each border vertex knows its edge
    and how far along it it is, each corner exact;
  - *placed* (`placePanel`): wrapped round its part (the torso an ellipse; an arm along shoulder →
    elbow → wrist, a leg from the waist to the ankle, their frames carried down them), its width over
    its span, each vertex taken out from the part's axis to where it first leaves the body (the
    shoulder's top, not the arm beyond it; a bodice's top rays tilted up over the shoulders);
  - *sewn and settled* (`drapeGarment`): position-based, 70 steps of 12 passes: the edges' lengths
    as cut (stretch held by the material, compression soft so it folds), bending across each inner
    edge (the material's bend), the seams drawn together (eased in over the first third), the pinned
    edges held where they were put on him, a bodice's shoulder seams held once they have closed (it
    hangs from them), each vertex of a pinned or hung panel never further from its anchor than the
    cloth between them (long-range attachments), the strain kept under 12 % a step, gravity by its
    weight, the body pushed out of with friction; the layers each over the ones under it (half its
    thickness and the thicknesses under it, a gap each: `layerOffsets`) and pushed out over the
    garments under it (simple: each vertex in front of the nearest vertex under it by its own
    thickness, along that one's normal: a shirt over the trousers' waist); the trousers are put on
    first (layer 0), a shirt over them;
  - *skinned* (`weightsAt`) by where each vertex is, whatever panel it is in, so a seam's two sides
    move together: the trunk by height, an arm by its place from the shoulder to the wrist (blended
    into the trunk round the armhole), a leg from the hip to the ankle; a skirt's and a coat's tails
    half with the thighs;
  - *boots* a tube swept down each leg from the shaft's top to the toe, drawn in onto the bare foot,
    a sole under it; *gloves* his gloved hands (the soldier's);
  - cost: a T-shirt 1.4 k vertices in ~0.3 s, trousers 2 k in ~0.3 s, a coat 3.1 k in ~0.5 s (node,
    the shared machine); once per design and build, shared by every figure of the same.
- **On the figure** (operator/clothFigure.js `ClothRig`, OperatorFigure.setLooks `attachCloth`;
  `fig.cloth`):
  - *his bare body under them*: the anatomical body (operator/rig.js loadAnatAssets, made once in
    workers when the first clothed man is seen; till then his old clothes) in his person's meshes'
    place near the camera (`fig.A` swapped, `clothBase` the old one), his flesh baked on it; the
    soldier's legs' mesh (trousers and boots) not drawn; his far ('low') meshes keep the old
    painted clothes and no garment is drawn there (the crowd's level of detail);
  - *baked* most of the time: each garment a skinned mesh bound with his body's inverses (phase 1's
    bone maps carry it), nothing per frame;
  - *live close up* (`clothLod`, quality.js `cloth`, `clothNear`): the panels marked live simulated
    on the CPU (`LiveCloth`: only the constraints with a live end; the rest where his skin carries it,
    skinned on the CPU; what is live tethered to there by live × 35 cm) against capsules of his posed
    limbs, with the wind (`FUR_WIND`) and his motion; a plain mesh draws it in the skinned one's
    place. Ultra 8 iterations twice a frame within 10 m, high 5 within 7 m, medium 3 within 4 m,
    low and lowest never;
  - *kit over cloth*: his plate carrier pushed out round his torso by what he wears under it (`kitCap`:
    the thicknesses and gaps of the torso's garments, less the soldier's shirt; the carrier's geometry
    cached per amount), his pack back by as much; the clothes under the carrier held within that of
    his skin by the drape (`kit`);
  - *the weather* (phase 5's hooks): each garment reads his weather masks (operator/sculptLayers.js
    skinMasks) over the regions it covers, the most of each: wet darkens it (× 0.55), glosses it,
    makes the live cloth heavier and pulls the cloth in towards his skin (clinging: by how far it
    stood off); snow lies white on what faces up. Phase 5 drives them, and each point of a garment
    reads his masks by its own region (its strongest bone and its bind-pose place: `aWxR`, `aBind`;
    his own arrays, nothing copied): wet to the water line, mud in the ground's colour drying paler,
    sweat's dark patches spreading from the back's middle, the chest's middle and the armpits;
  - *its material* (`clothMaterial`): a MeshStandardMaterial with the print drawn by the pattern's own
    coordinates (it follows the cut), a weave, the material's roughness and sheen; both sides drawn.
- **The Rig** (rig/clothPanel.js, the sculpt mode's **👕 Cloth** tab beside 🗿 Body and ✂ Groom):
  his garments in the order he puts them on (▲ ▼, ✕; ＋ a template; the soldier's set: a combat
  smock, cargo trousers, boots, gloves); per garment its name, material, colour, print and its
  colour, fit, thickness, layer (a shell its shaft); its pattern laid flat on a canvas: the points as
  square handles and the curves as round ones (dragged), a point added on an edge (double-click) or
  taken off (Alt+click), seams drawn in a colour of their own on both edges, sewn by clicking two
  edges (✂ Sew), unpicked (Unpick), an edge pinned (📌 Pin), a panel live or still, back to its
  template (↺); every change draped again on him (at most every 400 ms) and saved into his looks
  (the agent's: 💾 Save agent); a whole set at once (`replace`). On the Body and Groom tabs his garments are put away (the bare body
  to sculpt), and 👕 Clothes shows them.
- **The period garments** (operator/rig.js buildOutfit): the tavern keeper's long apron and a
  village woman's long skirt are draped patterns now (`clothPiece`, operator/clothFigure.js
  drapedPiece: once per design, over the painted clothes), the knight's tabard too (front and back
  sewn at the shoulders, draped over his breastplate to his knees, a cross on it; it was two boards);
  the felt, round and tarred hats sit on the head (their band where the head is as wide as the
  crown; they floated over it).
- **Seen in the browser** (2026-11-28, the Rig's sculpt mode, `%TEMP%\claude\sculptCloth-shots\`): the Cloth tab and its
  pattern editor (cloth-01), a shirt and trousers on a lean and an obese build (cloth-02: the obese
  man's shirt over his belly and chest), a cape and a coat's tails live in the wind (cloth-03), a
  shirt under a combat smock with cargo trousers and boots (cloth-04), a period coat with breeches,
  waistcoat and boots (cloth-05), the knight's tabard over his breastplate with its cross
  (cloth-06), the keeper's felt hat on his head and a woman's long skirt (cloth-07). What showed:
  where the obese chest meets the arm the skin pokes through the shirt in one place, a few small
  slits at the shoulder seams and the armpits, the shirt's hem over the trousers patchy where both
  stand off alike (the layers' push since); the gloves are the bare hands in the sculpt mode (his
  bare body's hands there).
- **Cost** (node, test/clothFigure.test.js, the medium tier): a frame's update of a man in a shirt,
  cargo trousers and boots, baked, the same as a man in the old clothes (0.06 against 0.09 ms: the
  noise); far (his low meshes) nothing; a live coat's tails within 4 m ~1.1 ms a frame (the CPU
  skinning of its 3.1 k vertices and three passes). Memory: the drapes' geometry once per design
  (a shirt, cargo trousers and boots ~6 k vertices, ~0.5 MB), the field's grid 3 MB at most.
- Tests: test/clothPattern.test.js (the templates cut and sewn, a closed garment, settled without
  passing through the body on three builds, a heavier build stretching the same pattern, the
  materials' drape, the live cloth's LOD and tether and the wind, save and load, the kit's cap),
  test/clothFigure.test.js (the garments on his bare body and his old clothes far off, two builds,
  a cape live in the wind, saved with the agent, the carrier over the cloth, the period garments and
  the tabard, the Rig's Cloth tab, the cost per frame).

**Since PLAN3 EX** the live cloth is a net of the one line simulation (sim/lines.js `makeMeshCloth`,
`stepNet`): `LiveCloth` keeps its interface (`step(dt, skinned, capsules, wind, opts)` → `pos`) and holds the
net (`LiveCloth.net`: the drape's live vertices and the held ones their edges reach; the tether 0.35 m × live;
the tier's `iters` × `sub` as 2–6 small steps; the wind's pull by its speed, 0.3 of it at 12 m/s, sheltered
by him). A blade that lands on him cuts what he wears: sim/clothCut.js `bladeStroke` leaves the stroke in his
own frame (`e.clothCuts`), `applyClothCuts(fig, e)` (operator/clothFigure.js, called from render/enemies.js
when `e.clothCutN` changed) takes it into every garment by a pattern (`LiveCloth.cut` on the drape's bind
pose) and every draped piece on him (a kit's cloak or mantle, a tabard, an apron): the triangles the stroke
passed through are gone from the baked, the far and the live mesh (a geometry of the figure's own, the drape's
attributes shared), the net's edges it crossed parted, so close up the cloth either side of the gash moves
free. Not yet: a garment ripped by a pull or a snag; a piece cut right off falling (it stays within its
tether).

**Cloth in his way** (sim/clothCut.js `clothAhead`; operator/rig.js, the section "cloth in his way"): asked as
he moves (ai/squad.js `move` through `host.clothAhead`, ai/enemies.js `move`, the walkers of
models/clothWorks.js `clothWalker`), it answers with the share of his pace he keeps and, when he does
something about it, `m.clothAct` and `m.clothClip`. The clips: `curtainAside` (1.25 s, walking: the left hand
off the weapon, out ahead at shoulder height, swept out to his left with the forearm upright, his chest and
eyes after it) and `clothSlash` (1.25 s: the knife in above his head and drawn down to the ground as he drops
into his knees, the free hand on the canvas beside the cut). render/enemies.js plays `clothClip` while
`clothAct` runs, for a guard, a squad's man or a walker. The times are `CLOTH_CLIPS` (rig) and `CLOTH_ACT`
(sim), kept equal.

### The weather on his body, hair, fur and clothes (sim/bodyWeather.js, render/bodyWeatherFx.js)

The sculpting tool's phase 5 (PLAN3 CM): the weather and the ground make people and animals wet,
muddy, snowed on and sweaty, region by region, and the wind moves their hair, fur and cloth.
**Simulated, not painted**: each figure's 18 regions (operator/sculptLayers.js `WX_REGIONS`) × wet,
mud, snow, sweat are stepped from the scene's weather (sim/weather.js) and the world at him, and
everything reads them: his skin (operator/skinShader.js `wxSurf`), his hair (operator/hairGroom.js),
his clothes by patterns (operator/clothFigure.js), a dog's or an animal's fur (render/furGroom.js).

- **The model** (sim/bodyWeather.js, pure, no three.js; `stepBodyWeather(st, env, act, dt)`):
  - *rain*: each region catches the drops by its share facing up over their fall and its side by how
    much of their slant comes at it (`catchOf`: rain falls ~6.5 m/s, snow ~1 m/s, the wind carries
    them aslant: the side facing the wind soaks first), times how open the sky is along that slant
    (`skyOpen`: up from his head to 14 m, a roof stops it, leaves let ~a quarter less through each
    voxel, rain driven in under the eaves from the windward side). 2 mm/h soaks his shoulders in about
    five minutes; under a roof he stays dry;
  - *the water*: wading, wet up to the water line (its height on him by how he holds himself:
    kneeling the same water reaches higher; swimming all of him); the line's **mark** kept on him
    (`line`, `lineWet`: drawn crisp on his skin and clothes) while it dries; the mud and snow under it
    washed off;
  - *splashes*: a puddle run through (his boots and, running, his shins), a car going by fast through
    a puddle or mud within 4 m (his side facing it, low), a wave breaking on him (w.waveImpacts);
  - *drying*: by the vapour's deficit at his surface (a few degrees over the air: his body's warmth),
    the wind (× 1 + 0.32 m/s) and the sun (× 1 + W/m² / 500); little in the rain; boots and seat
    slower, skin faster. Warm, dry and windy in sun: dry in minutes; cool and damp: most of an hour;
  - *mud and dirt by the ground* (`groundDirt`: sim/mud.js mud, sand (sim/sand.js; wet sand sticks
    three times as much), dust on dry soil and ash on a dry day, fresh blood on the floor (sim/wounds.js
    decals), the ground voxel's own colour mixed in): his boots walking (by the distance and how much
    sticks), the shins running (it is kicked up) or in deep mud, the knees kneeling, the seat sitting,
    his front and hands crawling, a side and his front at once when he falls, his back lying in it;
    one colour per man (`mudCol`, mixed by amount); fresh it is wet and dark, drying it goes paler and
    cracks (`mudDry`), caked dry it flakes off (most of it in an hour or two); washed off wading and,
    slowly, by rain (what faces up first);
  - *snow*: settling on what faces up (his head, shoulders, the back's top and a pack: the shader puts
    it on whatever faces up in the region, a helmet's or a pack's top too) when it falls on him and the
    air is below ~1.5 °C; melting into wet in warmth and sun (and slowly from his body's warmth);
    shaken off running; walked into his boots and up his shins in snow lying (sim/snow.js depth);
    **rime** (`frost`) on his beard and brows in a hard frost (below −5 °C), thawing above −1 °C;
  - *sweat*: his body's heat (`heat`) rising with his effort (his pace, carrying, climbing, fighting:
    `activityOf` from his clip and his speed) and the air's heat and sun, falling at rest; sweat made
    above it on the back, chest, armpits, brow and neck; drying when he rests;
  - *wind*: the air's wind at him (sim/airAt.js where the air has run: sheltered by walls and round
    corners; the weather's otherwise; none indoors) and its gusts (`wind`), and a lean into it past
    7 m/s (`lean`, to 0.2 rad, standing or walking);
  - *drips* (`drip`, drops a second: soaked, in the rain, just out of the water) and his breath's rate
    (`breath`, by his heat).
  - creatures (`stepCreatureWeather`): one value each of wet, snow, mud (clotting its coat: read as
    wet, clumped and darker), and the **shake-off** when it leaves the water soaked (or is heavy with
    snow): a second and a bit, most of the wet and nearly all the snow off.
- **On the figure** (operator/bodyWeatherFig.js `applyBodyWeather`): his skin masks' uniform and its
  extras `uWxE` (the mud's colour and dryness, the water line's height and wetness, the rime), only
  when his weather has stepped or the figure is another's (80 floats); the coarse mud uniform cleared
  (the masks draw his mud now, in its colour). `windOnFigure`: his wind (`windLocal`: his hair's
  spring and his live cloth use it instead of the view's) and his lean eased in, swaying with the
  gusts (operator/rig.js `windLean`: the spine and chest bent over his clip, as the look and twist are).
  The look: wet skin darker and glossier, hair and fur clumped, flattened, darker and glossier, cloth
  darker, glossier, heavier and clinging; mud caked in the ground's colour, cracking and paler dry;
  snow white on what faces up; rime pale on the beard and brows (skin and hair tips); sweat a sheen on
  the skin and dark patches in cloth.
- **In the scenes** (render/bodyWeatherFx.js, from render/view.js after the people and animals are
  posed): every man of `w.enemies` (soldiers, a city's people, a voyage's crews), dog and animal.
  - stepped **4 times a second** (`BW.rate`), each at its own phase (staggered: a hundred men are some
    seven steps a frame); who has no figure (the far crowd's stand-ins) once a second; the world
    sampled only then (`sampleEnv`: the sky over him, the air at him, the water at his feet,
    sim/wading.js, the puddle, the ground's dirt, splashes);
  - **near the camera only** (within 14 m, `BW.drawNear`): drops falling off him from his hands, chin,
    forearms and chest (render/bodyDrips.js: one draw of points, at most 900 alive), a dog's
    shake-off flinging a ring of them and its body twisting fast about its length; further off only
    the masks' colours; the breath in the cold (render/breath.js) at his effort's rate;
  - the shared coats (apes, hoofed beasts: `setCreatureWeather`) by the animals' weather on average.
- **The Rig's 🌧 Weather tab** (rig/weatherPanel.js, the sculpt mode's fifth tab beside 🗿 Body,
  ✂ Groom and 👕 Cloth, in the left dock): rain, snow, wind and its direction, temperature, humidity,
  sun, the ground (hard, mud, sand, dust, snow, blood: how much), the water he stands in, what he does
  (stand, walk, run, crawl, kneel, carry, climb) and the time's speed (×1 to ×120: to watch him dry or
  the snow melt), run on him by the same model; ▶ Run / ⏸ Pause, ↺ Dry and clean, 👕 Dressed (his
  clothes on, their weather too); presets (soaked in the rain, after wading, a muddy crossing, a
  blizzard in a hard frost, a hot run); a read-out of the most of each channel, his heat, the rime,
  the water line and his lean. Rain and snow fall round him, drops run off him, his breath shows in
  the cold, the wind moves his hair and live cloth, he leans into a gale.
- **Cost** (node, this laptop, test/bodyWeatherFig.test.js and a warmed run of the driver alone): a
  step 4 µs, the world sampled for it 1.6 µs; the driver per frame (stepping, the figures given their
  weather, their wind and lean, the drops) **4 men ≤ 0.015 ms, 20 men ≤ 0.045 ms, 100 men 0.08–0.15 ms**
  (cold, in the test: 0.12, 0.10 and 0.62 ms); the drops one draw of points; on the GPU the masks' branch
  only where a figure has weather, a garment one uniform lookup more per point. Memory: 80 floats a
  figure, the drops 900 × 14 floats.
- **Seen in the browser** (2026-11-28, the Rig's sculpt mode, `%TEMP%\claude\bodyWeather-shots\`): the Weather tab
  the sky through leaves and under the eaves, wading to the water line and its mark, drying by the
  air, mud by the surface on the boots walking, the shins running, the front crawling, the knees
  kneeling, a fall's side, its colour; washed off in rain and wading, drying paler and flaking; snow
  settling when cold and melting when warm, rime; sweat from effort and heat, drying at rest; the
  lean; a dog's shake-off; the update rate staggered and the step's cost), test/bodyWeatherFig.test.js
  (the masks and extras on his material, the lean over his clip, his clothes reading them per region,
  the rime on hair, the scene's driver and its cost for 4, 20 and 100 men, drops only near the camera,
  a dog's shake-off, the Rig's Weather tab and its presets, the tab in the sculpt mode).

### Traces up close: wet, mud, stains and sand where they touched (sim/traceMap.js, PLAN3 GT, FEAT-197)

The masks above are one value a region. A near figure has a **trace map** as well: what touched him, where.

- **The chart** (sim/traceMap.js `TR_CHART`, the same numbers in GLSL: operator/traceFig.js `TRACE_GLSL`): each of the
  18 regions unwrapped round its axis in the bind pose into a tile of one atlas (the head 4 × 2 cells of an 8 × 4 grid;
  the trunk's front and back halves their own tiles); `chartOf(p, r)` / `chartPoint(r, u, v)` go between a point and its
  texel. Four layers on it: skin, cloth (the regions his clothes cover), hair (his scalp's and beard's), hard (his
  glasses). A texel holds wet, mud, sand, the flowing amount, the stain's amount, colour, dryness and fluid.
- **The model** (`TraceMap`, pure): `splat`, `throwFluid` (drops through a proxy of his body: capped cylinders, the
  head's ellipsoid, the glasses' shell), `rain`, `wash` (wading), `clear`, `step(dt)` at 10 Hz over the texels in use
  only: runs downhill and across tiles and layers (chin → collar, a lens's rim → cheek and off as a drip, the hair's
  ends → skin), soaking and wicking in cloth, beads and a film on the hard layer, drying by the air, mud caking, sand
  sticking only where wet or muddy. `regions()` folds it back into the masks (and `stain`, the middle distance's tint)
  when he goes off; `encode` writes the texture (RGBA8, 2N × 4N), dirty texels only. Presets: `THROWS`.
- **On him** (operator/traceFig.js `attachTraces`, `stepTraces`, `splatFigure`, `traceGlass`): the skin's program,
  garments (colour, cling, weight: `traceWet` into LiveCloth's mass), the hair (per vertex: wet locks, drying from the
  roots) and his kit's clear glasses (ai/agentKit.js FACEGEAR `glasses`) read it.
- **Who gets one** (render/traceFx.js `TraceFx`, from render/bodyWeatherFx.js): `traceTiers` by distance and the
  quality's `traceN`, `traceNear`, `traceMax` (ultra 128 texels / 12 m / 8 figures … low 32 / 3 m / 2, lowest none);
  a close-up (`e.closeUp`: the portrait's throw) always. Fed by `e.splats` (a preset or a throw), rain, wading, mud and
  sand underfoot.
- **Runs, wicking, drips** (the second pass): cloth wicks without making water (down most, across less, up least) and
  soaks till full, the rest running on down in streaks (a texel's hold varies by its column); a drop off him lands on
  what is below (`proxyHit` straight down: the chin's onto the collar) and is drawn in its fluid's colour
  (render/bodyDrips.js, a colour a drop); `map.dripN` and TraceFx `stats.drips` count them. The lookups (`trUV`) are
  warped by a coherent noise a little over a texel: no texel blocks, a soft edge. Hair and beard read the skin under
  them too.
- **Cost** (the browser, quality high, N 128, the wineInFace scene, one figure): 0.3–1.1 ms a frame while the wine runs
  (300–1500 texels in use), 0 once it has settled; the map's own step 0.2–0.7 ms; 4–6 ms on the frame of the throw itself (the
  drops traced and splatted; a Reset writes only what had something on it: it was 19 ms); uploads only the changed rows (about 75 of 512 rows, ~75 KB, per step at 10 Hz at
  most). Middle distance: one uniform array (18 vec4) a figure; far: nothing.
- Tests: test/traceMap.test.js, test/wineInFace.test.js (the user's case: wine in the face of a man in glasses).

### Faces that move

(operator/faceRig.js, operator/faceAnim.js; PLAN3 BV.) The lab page `faces.html` shows a sailor and
a soldier close up (`hair=beard`, `clay=1|2`, `cy=`).

- **The rig.** At the sculpt's full and game spacings the head has an orbit's hollow and a pit for
  each eye; a bare head gets eyeballs (turned by the gaze), lids (patches of a sphere placed by the
  vertex shader, shutting edge to edge at any spacing) and lashes. Every head's skin is cut along the
  mouth's line, with the lips' rims, the mouth's inside and two rows of teeth; below the line the
  skin turns with the jaw. Brows, the mouth's corners and the lips move by smooth fields. All of it
  runs in the figures' vertex shader from twelve numbers (uFA, uFB, uFG): no morph targets, no extra
  bones, no memory per figure. The soldier's eyes stay behind his glasses (modelled: lenses, frames,
  arms); the far and low sculpts keep the painted face. A beard is a shell over the jaw's own skin
  (faceRig.js beardShell), moved by the rig.
- **The animation.** Blinks and glances; a look target (the eyes first, the head part of the way:
  `OperatorFigure.setLookAt`); the lips from a line's text (visemes from its spelling, timed to its
  duration: `say`); expressions (calm, strain, fear, pain, anger, shout, dead) from the agent's state
  (`faceStateOf`: a hit, a shot passed close, fleeing, firing, carrying or climbing). The dialogue
  box's speaker and the intro's yard captain speak their lines.
- **Level of detail** by the tier (render/quality.js `faceNear` / `faceFar`: 9 / 18 m on ultra down to
  2 / 3.5 m on lowest): within faceNear all of it, out to faceFar blinks only, beyond it still. A long
  lens brings a face near; `faceCloseUp` forces it; capped by his rung of the one ladder (PLAN3 ET: the close rung alive,
  the near rung blinking, below it still; [the ladder](#one-ladder-for-a-human-faces-that-live-skin-goosebumps-renderpeoplejs-plan3-et)). The logic costs ~1.6 µs a face a frame animated,
  0.3 µs blinking; a rigged head is ~590 vertices more.
- Apes and monkeys have faces of their own on the same animation (render/apeFace.js: brows, lids,
  lips, corners; the display's bared teeth, the pant-hoot).

### His face sculpted: eyes, mouth, teeth, brows, the woman's head (sim/faceSculpt.js, rig/facePanel.js)

(PLAN3 DB.) The sculpting tool's face: sliders, presets and the body's brushes in
the sculpt mode's **😀 Face** tab, kept in his looks (`looks.face`, only what differs from the base
face: ai/agents.js normalizeAgent cleans it; it goes into squads with his looks, `agentToMan`).
- **What it holds** (`FACE_FIELDS`, each −1..1 or 0..1, 0 the base face): the **eyes**: the iris's
  colour (null: his seed's, garment.js faceOf), the pupil, the sclera yellowed and bloodshot, the limbal
  ring; the eyes' size, spacing, height, tilt; the upper and lower lid's arc, a hood, a monolid. The
  **mouth**: width, the upper and lower lip's fullness, the cupid's bow, the corners, the lips' colour.
  The **teeth**: shade (white to stained), size, gaps, and which of the twenty are missing (0..9 the
  upper row from his right, 10..19 the lower). The **brows**: arch, angle (a peak at the outer third),
  thickness, height, the gap between them, colour (null: his hair's). **The rest**: the nose (length,
  width, bridge, tip), cheekbones, jaw, chin, ears (size, out), forehead, the face's width, age lines
  over his age's; and **fem**, the woman's head. Presets (`FACE_PRESETS`): whole faces (the woman's
  head, delicate, rugged, broad, narrow and long, weathered, an old salt; the colours kept) and parts
  laid over his face (almond, round, hooded, monolid eyes; straight, arched, angled brows).
- **Drawn by one uniform array, one program** (`faceUniforms` → the operator material's `uFX`, 13
  vec4s; operator/shader.js 'operator-v12'): no mesh, no morph target and no program per man; the
  figure sets it (OperatorFigure.applyFace, from setLooks and setBody). In the vertex shader
  (operator/faceRig.js): the eyes moved and scaled about their middles (`eyeMove`: the eyeball, its
  lids, lashes and a far head's painted eye all of the way, the skin round them less out to 3.4 cm, so
  the pit follows), the lids' arcs and a monolid's fuller lid in `lidPoint`, the teeth longer from their
  roots; then the face's own shape (`faceShape`, FACE_SHAPE_GLSL: smooth fields round each feature, from
  where the vertex is at rest; at the mouth's line both lips alike, so a shut mouth stays shut). The
  same maths in JS for the tests and the hair. In the fragment shader (operator/garment.js): the
  eyeball's iris as it grows (fibres from the pupil, the collarette, crypts, a warm ring round the
  pupil, the limbal ring; its fine detail only where it resolves, `aF`: full near, plain far), the
  pupil's size, the sclera's tint and veins; a far head's painted eye in the same colours; the lips'
  colour and their painted shape (width, fullness, the bow); the teeth's shade, the gaps between them,
  a missing tooth the mouth's dark; the brows' line (`browY`), thickness, gap and colour; age lines.
- **The animation drives it as before**: the pose (uFA, uFB, uFG: the jaw, the blinks, the gaze, the
  brows, the lips by speech, the expressions) moves the head first, the sculpt's fields after; the
  teeth show only when the jaw opens (speech, fear, a shout). The level of detail is the face's (its
  rig near, painted far, faceAnim.js by distance); the sculpt's fields apply at every spacing.
- **The woman's head** (fem): a woman's body (sim/body.js preset 'woman', the Rig's Woman build) gets
  it unless her face says otherwise (`fem: 0` keeps a man's head under it): her proportions as deltas
  over the sliders (`FEM`: a narrower jaw and smaller chin, a smaller nose with an upturned tip, fuller
  lips and a bow, higher cheekbones, larger eyes, higher, thinner, more arched brows, a narrower face,
  a rounder forehead, smaller ears) and a softer brow ridge and rounder jaw angle in the shader.
- **His hair follows** (operator/hairGroom.js): the groom's shells are moved by the same fields
  (`shellGeometry` with the figure's `faceFX`: his brows, beard and hairline stay on his skin), the
  brows' region by the sculpted line (`browMask(x, y, z, X)`) and colour; cached by the face's key
  (`faceKey`), rebuilt when it changes.
- **The 😀 Face tab** (rig/facePanel.js, beside 🗿 Body in the sculpt mode): his face framed close when
  it opens; presets; the groups (👁 Eyes with iris swatches and any colour, 👄 Mouth, 🦷 Teeth with each
  tooth's toggle, 〰 Brows, 👃 the rest); a preview (🗣 a line said: his lips and teeth; the expressions;
  ⌖ the face); the body's brushes on his head (sim/bodySculpt.js, as on 🗿 Body). Each slider shown at
  once (the uniforms only), saved in his looks as it ends (agentPanel `setGroom` carries `face`).
- **Cost**: 208 bytes of uniforms a figure; the vertex shader's fields ~60 ALU on the head's vertices
  only (skipped when the sliders are 0); a saved face is tens of bytes (`{"eyeSize":0.5,"iris":"#6a5a8c"}`).
- Tests: test/faceSculpt.test.js (the compact face, its slots, the sliders moving the face where they
  are, the iris's colour, the teeth hidden shut and seen open on the base, a sculpted and the woman's
  face, the animation on a sculpted face, the brows' mask, saving with the agent), test/sculptPanel.test.js
  *the 😀 Face tab* (live and saved, the iris, a tooth out, the presets, the brushes there, speech, a
  woman's build giving her head).

### The takedown from behind (ai/takedown.js)

Up close (1.3 m) behind a man who has not noticed him, the knife across his throat and a hand over
his mouth: a cut throat (the carotids), down at once, a sound of under 30 dB.
- **When**: only from behind (more than 120° off the way he faces: he sees ~200° forward), with
  the knife, having learnt it (the military node *Takedown from behind*, which needs *Sneaking*).
- **The AI** does it in close combat when it finds itself there.
- **You**: **G** behind a guard who has not seen you does it instead of a punch.

### A stone as a diversion

A stone thrown (you: **3** again until *A stone*; the squads' `host.stone(m, at)`) is heard where it
lands: a knock on stone, metal or wood (72 dB), a thud on soil or grass (54 dB). A guard who hears
it goes to look there, away from where it was thrown from (`Simulation.throwStone`, the 'stone'
projectile).

### A mirror round the corner (ai/peek.js)

A man with a mirror (the kit's *Inspection mirror*, or a shard he takes from a pane that breaks
near him) who has learnt it (*A mirror round the corner*) would rather look round a corner with it.
- His eye (what the mirror shows) goes out round the edge while his head stays in cover
  (`headOf`): others do not see him.
- He sees less in it (exposure × 0.6).
- He crouches at the corner meanwhile.

### What a team has drilled: the squad's skill tree (ai/squadSkills.js)

The squad model's **Training** (all, recruit, regular, veteran, elite) gives the team its tree.
- **Strategies**: defend, break contact, suppress and flank, retreat under fire, envelopment,
  the ambush.
- **Drills**: passing the word, the room breach, the tripwire, the team rope-down, the
  counter-ambush.
- **Comms**: hand signals, radio discipline.
- **The gate**: the leader chooses only among the strategies the team has drilled; a breach, a
  rope-down or a wire only if drilled. The frontal bounding assault is what any team can do.
- **All** (the default) is everything, as before.

### The ambush (ai/ambush.js)

The squad model's **Mission: ambush** gives a kill zone (X, Z from the team, a radius) instead of
a threat to go for. A team that has drilled it (veteran and up) lays the ambush:
- **Occupy**: a spot for each man in an arc round the zone on the team's side, 7 m out from its
  edge, each with a clear line into it (cover in front preferred); the gunner in the middle. They
  go there sneaking, in radio silence, lights off.
- **Wait**: down, still, facing the zone; hard to make out (exposure 0.12, 0.07 with the Cloak's
  camouflage; lying, a small target). They hold what they see: no contact, no patrol, no reports.
- **Lure** (*Lure*: auto with a man who has learnt the stone throw, noise, none): an enemy seen
  within 40 m of the zone but outside it gets a stone into its middle (every 12 s at most).
- **Spring** (*Spring when*: any, half or all of those seen in the zone), or at once if one of
  them has made out one of the team, or after a long wait: "Ambush, ambush, fire!", everyone out
  of hiding, the threat where the enemy is; the squad's fight takes over. An `ambushSprung` event.
- **In open ground** a slow approach in daylight (or through thermals in fog) gives the ambush
  away before the zone; it then springs early, as it should.

### Radios that can be shot (ai/comms.js)

Each man carries the set his kit says: none, a handheld in a pouch high on the left of his chest,
or a manpack in his pack. A man without a kit has a handheld.
- **A shot set**: a round through it (`radioStrike`: the pouch from in front, the pack from behind)
  breaks it (`m.radioBroken`, a crack and a burst of static), and the set takes some of the round.
- **The radio man** is the one with a working set (the commander first). With no set left, the
  team's calls are shouts and hand signals.
- **Between teams**: a call (contact, orders, pursuit, backup, the retreat) goes out only from a
  team with a working set and reaches only the teams that have one (`radioPeers`). A team that
  loses its last set drops out of the net, and the others say so ("lost comms with Bravo").
- **Intel**: what the other teams see reaches a team by radio within 60 m, and without the radio
  only from men near enough to shout (25 m).

### Magic and telekinesis (ai/magic.js, ai/telekinesis.js)

Spells drive the world's physics (not hit points). Each is an act of the Magic branch of the skill
tree, costs focus (100, back at 6 a second) and has a cooldown. On foot, **U** picks the next
spell and **I** casts it where you look.
- **Fire bolt**: flies where you aim; where it strikes it lights what will burn there, nothing else.
- **Gust**: a blast of air from your hands for a moment (a jet in the air grid): it blows candles
  out, pushes gas and smoke, sways webs.
- **Ward**: a wall of mist across where you point; nobody sees through it.
- **Blink**: you are at the furthest free spot in sight on that line, up to 9 m.
- **Telekinesis**: I takes hold of the loose body nearest your aim (debris, a chunk knocked off, a
  part torn off a car) and holds it in front of you on a spring (it swings and catches on things);
  I again throws it. The most you can lift goes with your skill (~20 kg to ~300 kg); holding it
  drains your focus by its mass, and at none it drops.
- **Telekinesis on people** (its own node, tier 4): a man nearer your aim than any loose body is
  lifted off his feet, his middle on your aim 2.5 m out and his feet never under 1.1 m off the floor
  (`personHold`: aimed at his chest he is up, not a hand's breadth off it), helpless while he is held; let go he drops, thrown he
  flies as a thrown man does (ai/thrown.js: into what is there, down, rolling, hurt by it).

**The weather and the day** (ai/weatherMagic.js; their own nodes under Gust, Ward and Clear sky:
storm wind 40 focus / 25 s, fog 35 / 25 s, clear sky 40 / 30 s, rain 45 / 30 s, snow 50 / 40 s,
hail 55 / 40 s, turn the day 60 / 60 s). Each drives the real weather settings (sim/weather.js),
eased in over 6 s (the clouds gather, the wind rises): **storm wind** (16 m/s the way he points),
**rain** (a 90 mm/h downpour: it puts a fire out), **fog**, **hail** (the weather's real hail,
[sim/hail.js](weather-sky-water.md#hail-simhailjs-plan3-bq): 30 mm/h of 30 mm stones, with a storm
sky, cold rain and gusts), **snow** (below freezing, falling), **clear sky**, and **turn the day** (the
clock on to dawn, noon, dusk or night, round the night if it has to). Global by default; `local`:
a weather zone 60 m across round the caster (its rain, fog, temperature, and the hail spell's hail). In the browser the
spells change the settings the panels show (src/main.js sim.weatherSettings), and the sim's
weather is made again from them.

**Casting** (operator/rig.js castSpell, castSky): the staff thrust out along the cast; for the
weather and the day both arms raised to the sky, head back, while the clouds gather. What is seen
of it (render/spellFx.js): the glow at the staff's head in the spell's colour (and its light), a
fire bolt in flight with its trail, a blink's flash, a gust's streaks, a ring of cloud swirling up
and widening over him while the sky turns.

**The magician in a fight** (ai/magicAI.js): a man deployed as a magician casts what fits, every
0.6 s, if he has learnt it and has the focus: rain on a fire burning by him; hurt and pressed, fog
round him and a blink away; by day with the enemy about and not onto him, night (once a fight); a
fire by him with the enemy beyond it, a storm wind driving it at them; an enemy at arm's length
lifted and flung, or blown back by a gust; an enemy in sight within 26 m, a fire bolt at his feet.

**Gravity and time** (ai/zoneMagic.js; nodes under Telekinesis, Blink and Ward): weightless (0),
light (1.6 m/s²), heavy (30: pinned), lift (7 m/s² up), well (12 m/s² to its middle), push (25
m/s² out, falling off as a blast spreads: full to 0.6 of its circle, then 1/d, sim/gravity.js `PUSH_CORE`; its
zone half its soft edge past the circle; a man thrown out of it lands rolling, sim/zoneBodies.js `LAND_ROLL`); slow (a quarter), haste (twice), stasis (frozen); and dispel (the spell zone nearest
where he aims ends). Each a sphere on the point he aims at (or along his aim to the first solid) or
round himself (`self`), its radius × (0.7 + 0.6 s) and duration × (0.6 + 0.8 s) by s, his share of
the Magic branch (8–9 s at none for those that last, about 20 s at full skill; lift and push short);
it comes on over 0.4 s and goes over 0.6 s. You cast them too: U / Shift+U to pick, I to cast where you look (walk/walk.js). Costed, cooled down, cast with the
spell clip and its flash like the rest; the zone itself is any zone
([physics-and-sound.md](physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs)).
The magician uses them (ai/zoneTactics.js, before all but rain on a fire): stasis on a grenade
coming in; a dispel of the enemy's zone over his own; heavy (or stasis) on a man charging him; lift
on a man on a roof or out of his sight in cover; a well in the open between him and two in cover
together; weightless on three bunched; slow on three crossing open ground; haste round two of his
own going in; stasis on a fire spreading by him.

**Men in the zones** (sim/zoneBodies.js, sim/timeZones.js): weightless they float off their feet,
drift, grab holds and pull themselves out (their AI off till they land); light, they jump higher and
fall slowly; heavy, slowed; pinned, flat; their way-finding keeps out of a zone they would float or
be pinned in. In a time zone they and their clips run at its rate, held in stasis.

**The spell hall** (?scenario=spellHall, src/spellHall/; [PLAN3 DW](../plans/PLAN3.md#phase-dw--the-spell-hall)): every
spell seen one by one. A courtyard (walls of stone, brick, wood and steel, a house with its
door, a pond, straw training dummies, three brutes, two apprentices, a dog, a brazier, things to
lift) where a magician steps through the Magic branch's nodes in the tree's order, a film beat each
(cinema/filmScript.js data, made from ai/skills.js when it plays: a node added later gets a beat by
itself, cast at the brutes by the default rule until spellRules.js gives it a target). Each beat:
the hall put back as it was (spellHall/hallReset.js: a snapshot of the weather, the spells' zones and
areas, the solid voxels and the air, the rigid bodies, the men and the dog, restored), a caption with
the spell and its node, its setup (a grey sky to clear, a zone to dispel, men walking into a zone,
things tossed up), the cast at its target (spellRules.js: a point and a circle, `self`, a way, the
hour; telekinesis takes the chair or a brute and throws it), time to watch it end, the camera over
his shoulder at the target and then on it. The magician has no tree of his own (every act); the film
holds him from the magic AI (magicAI skips a film's man). The film pane lists one beat per spell
(a click plays from it); Esc hands the hall to you, everyone in it on your side.

### Rock climbing (models/climbRock.js, ai/climb.js, walk/rockClimb.js)

(What is new: your own fall ends as a ragdoll, pushed off the face, limp on the rock's and the
ground's voxels, the camera following you down, up where you come to rest and hurt by the height;
a rock's `topRope`, ai/topRope.js: a climber is tied in, a fall is caught by the slack and the
rope's stretch, k = EA / the rope out, ~2 kN on the harness, he hangs under the anchor and gets back
on or is lowered; the ropes drawn from harness to anchor to belayer. A rock's holds are found in a
worker as soon as it is drawn, models/climbHolds.js; until then the AI does not plan up it and its
climbers wait. The squad's strategy **take the high ground**, ai/strategy.js highGround: a rock
near the fight whose top sees the enemy, its climbers up a lane by the climb links while the rest
are the base of fire; overwatch from the top, then the others go in.)

Scenario **Crag**: a cliff, a slab and an overhang side by side. Walk up to a face and press E.
On foot anywhere, **H** switches to third person (you drawn as the operator figure, the camera
behind your shoulder, pulled in where a wall is in the way) and back to your eyes.
- **The rock** (*Climbing rock* model): a signed distance field: a slab of rock leaning at an
  angle (cliff, slab, overhang, boulder) with features by grade: jugs, crimps, foot ledges,
  pockets, slopers, cracks. It is simulated as stone voxels and drawn as a fine mesh of its face
  (surface nets at 3 cm, render/climbRock.js).
- **Its holds** are found from the SDF the first time anyone climbs it: rays at the surface round
  each feature, grouped by which way they face and classified by depth, curvature and recess
  (jug, ledge, crimp, pocket, sloper, undercling, crack). Each has a pull direction, a friction,
  a strength (the share of your weight one hand can hold) and a pump rate.
- **Statics**: your four contacts must hold your weight and turn you neither way (the barn door
  too), each force in its hold's friction cone and within its strength (non-negative least
  squares). Your hips go where your arms work least: out over your feet on a slab, in close on
  a vertical face, tucked in under an overhang. With no stance you fall.
- **Moving**: W/A/S/D picks the next limb (going up: a hand while your hands are not far above
  your feet, else a foot) and the hold in reach that gets you furthest with the least arm work;
  hold the key to keep climbing. Your hands and feet go onto the holds by IK (operator/rig.js
  setIKPose); the camera is behind your shoulder, further out under an overhang.
- **Pump**: each forearm tires with the load on it, faster on crimps and slopers. Q shakes the more
  pumped arm out (if you can hang without it); a pumped hand lets go. X lets go; a fall from
  more than 2 m hurts. E tops out at the top or steps off at the bottom.
- **Skills** (Parkour › Rock climbing): needed to get on at all; *Crimps and pockets* for those
  holds; *Overhangs* for a face leaning out; your level (regular, veteran, elite) sets your grip
  strength and how fast you pump.
- **The dyno** (Space, *Dyno* learnt): a jump for a hold out of reach. You land with your feet on
  what is below it; you catch a jug surely, a crimp or a sloper less so, and a miss is a fall.
- **Soldiers climb too** (ai/climbAI.js): a rock's top is ground to stand on in a squad's
  routes, linked from the foot of each lane a climber can get up (each lane tried once: its
  moves and time). A man who has learnt it, with both arms whole, is routed up the face when that
  is his way. He climbs a move at a time at his level's pace, one man at a time on a lane,
  pumps, falls if he loses his stance, and mantles over the top. He is drawn with his hands and
  feet on the holds.
- **How he moves** (fixed 2026-12-01: the user saw his legs crossed as he pushed up, and a jump
  straight up at the ledge): his left is −x in the rock's frame (ai/climb.js `sideX`, as the figure
  draws him); each limb goes to holds on its own side of its pair (the left foot never across the
  right, the hands at most a matched hold over). Up, hand and foot by turns, the one across from the
  limb that last moved (the right hand, then the left foot), a foot first when he is stretched out,
  a hand when bunched up. A hand: his hips over first, then the reach. A foot: the step up first,
  then he stands up on it (~0.9 s). His trunk stays within ~50° of the line up the face whatever
  his hands do (low on a slab, out to the side). **The top-out** (ai/climbAI.js `topOutStep`,
  `TOP_OUT`): his hands one after the other onto the top behind the lip; the press, his hips up to
  the lip and his chest over the top, his feet walking up the face; a knee up (his left foot on the
  top by his hand, the knee forward over it: render/enemies.js climbIK `mantle`); standing, a step
  back from the edge. 2.2–3 s by his level, longer when his hips have far to go (from under an
  overhang: no faster than ~0.8 m/s). The scene's climbers and the squad's stand on the top after
  it (no parkour mantle clip again there); a squad's high-ground plan is not changed while a man is
  on the rock. Tests: test/climber.test.js (by turns, never crossed, the mantle on all three faces),
  test/overhang.test.js, test/climbAI.test.js.

### Climbing technique: the rules the climbers follow (ai/climbTech.js, ai/climbPlan.js)

(PLAN3 [DP](../plans/PLAN3.md#phase-dp--climbing-that-moves-like-a-climber-technique-the-planned-route-the-crags-rock); the user, 2026-12-03: "the movement is still not natural".) Written down from climbing coaching sources, then built into the climbers (ai/climb.js, ai/climbAI.js) as below. The sources: [GL] Wikipedia, *Glossary of climbing terms* (en.wikipedia.org/wiki/Glossary_of_climbing_terms); [WB] Wikibooks, *Rock Climbing/Technique*; [V1] [V2] VDiff Climbing, *Footwork* and *Movement* (vdiffclimbing.com/sport-technique-footwork/, …-movement/); [C1] Climbing magazine, *How to improve your footwork* (Jorgeson), [CL1] *How to heel hook*, [CL2] *Effective resting* (climbing.com/skills/…); [GR] Gripped, *A comprehensive guide to climbing technique* and [G1] *10 techniques for overhangs* (gripped.com); [CH] Climbing House, *Flagging technique guide*; [TFC] Training for Climbing (Hörst), drop knee and flagging, [TFC2] the G-Tox shake; [NI] Nicros, *Slowing the pump clock*; [A1] Alpine Institute, *Outside edge, flag and drop knee*, [AI] *Hand jamming*; [FL1] Friction Labs, *How to dropknee*, [FL2] *The mantle*; [MV] [MV2] [M2] Movement Gyms, *Common holds*, *Open hand, full crimp and three-finger drag*, *7 more moves*; [99] 99Boulders, *Climbing holds*; [AD] Advnture, *Climbing holds*; [SE] Send Edition, *22 climbing techniques*; [PR1] [PR2] Philadelphia Rock Gyms, *High stepping*, *Deadpointing*; [AP] Wikipedia, *Ape index*; [LT] Lattice Training, *Does ape index matter*. (Fetched 2026-12-03.)

**Footwork**
- An edge is stood on with the inside edge of the shoe, under the big toe, the weight over it; the body square to the wall [V1][C1]. Built: `footEdges`, edge 'inside' by default.
- The outside edge (the little toe's side) with the hip turned in, the knee down: a **backstep**, the default on steep rock; it brings the hips to the wall and lets the hand on that side reach further [C1][V2][A1]. Built: a foot across under him towards the other side on a vertical or steep face stands on its outside edge, his pelvis turned in on that side (`twist` +0.3); the knee drawn in and down (render/enemies.js climbIK).
- **Smearing**: no edge, the sole pressed on the face, the heel low, the weight over it [V1][WB]. Built: a foot with no hold (ai/climb.js contactOf: rubber's friction μ 1.1); drawn with its sole on the face, the toes up (`footFrame` 'smear').
- **Heel hook**: a hold at or above the hip, out to the side (an arête, a lip, a roof); the heel pulls with the hamstring and draws the hips in [CL1][G1]. **Toe hook**: the top of the foot pulls in under a hold, on overhangs, against the feet swinging off [GL][G1][M2]. Built: ai/climb.js footTech (by where the hold is beside his hips), the hook's pull a force towards the hold and in to the wall in his statics; drawn heel or instep on it (`footFrame`).
- **Drop knee**: on steep rock, a foothold out to the side at about knee height on its outside edge, the knee turned down and in, that hip to the wall, the other foot pressing out; the hand opposite reaches far [G1][TFC][FL1][M2]. Built: ai/climb.js footTech 'drop' on an overhang, the pelvis turned 0.6 rad, the hips allowed closer (CLEAR.drop); its edge 'outside'.
- **High step** (a foot above the other's knee) and **rock-over** (up near the hips, the weight moved over it and the leg straightened, not pulled up by the arms) [PR1][GL][M2]. Built: `moveKind` 'highStep' / 'rockover'; the foot first, then he stands up on it (ai/climbAI.js poseOf).
- **Foot swaps** and **matching** (a foot onto the other's hold, a hand by the other on one hold) [PR1][WB]: `moveKind` 'footSwap', 'match'.
- **Stemming** (bridging): two feet pressing out on the opposite walls of a corner [GL][M2]: two footholds facing across each other are 'stem' (`footEdges`); the dihedral of the natural rock has small edges on its two walls for it.

**Body position and efficiency**
- **Hips close to the wall**, every move led with the hips [GR][WB][V2]; **straight arms**, hanging from the skeleton, pushing with the legs [G1][V2][SE]; **weight over the feet** [WB]. Built (as before, ai/climb.js bodyPosition): his hips where his arms work least in equilibrium (non-negative least squares over the friction cones), his chest and head clear, his hips in close under an overhang.
- **Weight shift, then reach**: stand up on the feet and move the weight towards the next hold before the hand goes [WB][GR]. Built: before a hand moves, his hips go to where the other three hold him (`bodyPosition` on them: `C.from.mid`), and only then the reach (ai/climbAI.js poseOf: ~40 % shift, the rest the reach and the settle).
- **The barn door** (a swing open about the line of his contacts on one side) is stopped by a **flag**, a backstep or a hook [GL][CH][WB][CL1]. The flags [CH][GR][TFC]: an **outside flag** (the free leg out to its own side, pressed on the wall: the hand on that side and the other foot weighted), a **rear flag** (the free leg behind the standing one to the far side: a hand and the foot of one side weighted, the move to the other), an **inside flag** (in front of the standing leg, between it and the wall: saves a foot swap, rarely the best). Built: with one foot on and the other free his statics try each (`flagOptions`: the leg's weight, 16 % of him, its centre half-way down it, moves his centre of mass), and keep the one that holds him with the least on his arms (a flag costs a little, an inside flag more); the free foot drawn there, the knee by the flag.
- **Twisting into the wall** (the hip on the reaching side turned in, raising that shoulder without bending the arm) [99][SE]: the backstep's and the drop knee's `twist`.
- **Three points of contact** steady him before one limb moves [SE]: he moves one limb at a time, the hand-shift on the other three.
- **Rest before the pump**: a straight arm, the body still, each arm shaken below the heart in turn (the G-Tox: below and above the heart) [CL2][V2][TFC2]. Built: his route's rests (below); each arm in turn off its hold, hanging straight down by his side and shaken, 1.6 s each, while he hangs on the other three.
- **Read the route first** (the hand sequence, the rests, the crux, then the feet; an alternative in mind) [RR: route-reading guides, from a search summary]. Built: the planned route (below).

**Holds and moves**
- A **jug** wrapped by the whole hand, a rest [99][MV]. **Crimps**: open hand (weakest, safest), half crimp (the compromise), full crimp (the thumb over: the strongest, hardest on the A2 pulley: sparingly) [MV][MV2][AD]. Built (`gripFor`): a beginner opens his hand (×0.85 of the hold's strength), a regular climber half-crimps, a veteran or elite full-crimps (×1.12, pumping ×1.15) a small edge (< 1.6 cm), at the crux or pumped (over-gripping [NI]).
- A **sloper** open-handed on its friction, the body low under it, the feet first [MV][AD]; a **pinch**, the thumb against the fingers [MV][AD]; a **pocket** with two or three fingers [MV][AD]; an **undercling** palm up, the feet high, pulled out [GL][AD][99][V2]; a **side-pull** leaned away from, the body opposite [V2]; a **gaston** thumb down, elbow out, pushed away (weaker: ×0.9) [GL][V2][99]; a crack's **hand jam** (thumb up, the hand edge-on in it) [AI]. Built: each a grip (`gripFor`: a side-pull or a gaston by which way the hold faces from his body), its strength and pump in his statics (ai/climb.js contactOf, stepPump), his hand turned to it when near (`handFrame`: palm and fingers; operator/rig.js orientBone), the elbow by it (a gaston's out and up, an undercling's down).
- A **lay-back** (both hands pulling to the side on one edge, the feet pushing the other way) [GL][M2] and the **mantle** (a palm press, the foot up by the hands, rock over: ai/climbAI.js topOutStep) [FL2][PR1].
- A **deadpoint** (from straight arms, the legs drive the hips up and in, the hand catches the hold at the top of the arc where he weighs nothing, a foot staying on) when a static reach is out of range; a **dyno** (both hands off) only beyond that; a **lock-off** (one arm bent, holding him) for a precise long reach; **campusing** (feet off) a last resort [PR2][SE][GL][G1]. Built (`moveKind`, by how far the hold is beyond his arm from his shoulder): static within 0.25 m, a lock-off (veteran and better) 0.12–0.25 m, a deadpoint to 0.42 m (not a novice), a dyno to 0.8 m (an elite's); drawn: a dip, the drive (his hips 5 cm past where they will hang, a dyno 12 cm, the other hand off a moment), the hand caught at the top (0.45 s); his feet cut loose only when no stance holds him (ai/climb.js, a move's cost +2 in the plan).

**Timing and fatigue**
- Feet first, then the weight shift, then the reach; no more than ~5 s on a hold that is no rest; move quickly through the pumpiest part [WB][GR][NI]. Built: MOVE_T a move by level (0.85–1.4 s), a reach 0.6–0.7 s, a step up and standing on it 0.9 s, a deadpoint 0.45 s.
- The pump: over-gripping, bent arms and fear pump him; pumped, a climber is slower and his feet sloppier [NI][WB][V2]. Built: his forearms' pump (ai/climb.js stepPump, by the grip too), and his fatigue over the climb (`stepTired`: with the load on his arms, slower for a stronger climber, draining while he rests): his moves slower (×(1 + 0.6 pump + 0.5 fatigue)), a fuller crimp, and now and then a foot set down a few centimetres off its spot and put right.
- Reach: the ape index (span ÷ height) of an average man ~1.03 [AP][LT]; his reach from his own body (sim/body.js through ai/climb.js climbDims).

**The planned route** (ai/climbPlan.js). At the foot of the wall he reads it and plans the whole way up: a beam search (3 stances kept a depth, one per pair of hand holds first) over his stances, a move at a time: the next limb by turns (a hand, then the foot across from it), the holds in its reach on its own side by a quick score, the best few that hold him tried in full (his statics, his body, a flag); each move's cost 1 + 1.2 × the load on his arms after it + the grip's cost for his skill + a poor hold + the move's kind (a lock-off 0.25, a deadpoint 0.8, a dyno 2.2) + two of a kind in a row 0.4 + feet cut loose 2, plus ~1.6 a 0.45 m of height left; nothing from a stance and every limb and hold are tried. Then gone through with his pump and fatigue: a rest where he is tired and the stance is good (both feet on, under 0.6 of his weight on his arms), the crux the dearest move. In workers in the browser (ai/climbPlan.worker.js, up to three side by side: the holds by their ids), so he stands reading the wall (looking up it) while the frames go on; kept on the rock by lane, level and body (the scene's climbers read their wall once). He climbs it (ai/climbAI.js: the planned hold and grip each move) and reads it again from where he hangs when a hold breaks (`breakHold`), when a planned stance does not hold him, or when he is stuck; on the rock he holds on while he reads (at most 6 s, then on as he sees fit, the old greedy way). A squad's man reads his on his first holds.

**Shown in the view** (render/climbRoute.js; the toggle 🧗 Routes in the editor's Scene tools and the Rig's bar, one setting kept in this browser, ui/routeToggle.js; Help: *Climbing routes*): his route as a numbered line over its holds (hands orange, feet blue, the crux red, R a rest, the moves done greyed) and translucent ghosts of him at the stances along it (every 4th move, the rests and the crux, at most 5): his own figure's meshes on a skeleton of their own (rig/animGhost.js), posed once per route by his IK at that stance (`poseGhost`: the figure put there, its IK laid on, its bones copied, the figure given back).

**The crag's rock** (models/climbRock.js `relief: 'natural'`): no longer a tilted slab with holds in even rows. An arête on one side (its last ~0.5 m turned back 38°: flakes for side-pulls and pinches along its edge), a dihedral on the other half (an open book 0.2–0.26 m deep, a crack up its back in 0.6 m pieces: jams and a lay-back; small edges on its walls for stemming), a roof band on the overhang (underclings under it, jugs on its lip) or a bulge elsewhere (slopers and pockets on it), a rest ledge (a shelf 0.8–1.2 m) part-way up, the rock's low swell; the other holds placed by Poisson-disc darts (no two closer than ~0.7 of the spacing) by the grade's mix, foot ledges more often low, flakes and underflakes (side-pulls, gastons, underclings) among them. Each feature turned with the relief under it. The climbers' clearances and the drawn face follow the relief (`F.off`). The plain rock is as it was (relief 'plain', the default).

**Cost** (node, warm; this machine): a route read 2.4–5 s (1,100–2,800 of his statics; in a worker in the browser: no frame cost); the crag's three climbers (sim/climbers.js, a 0.2 s sim step) a median 0.12 ms a step, p90 9.5 ms, p99 22 ms, at most 39 ms (a move: its statics and the weight shift's) where the greedy climb before cost a median 0.06, p90 52, p99 108, at most 159 ms (its move tried every hold in reach); his pose with the grips' and feet's frames ~7 µs a climber; the drawn grips and feet within 16 m of the camera only (render/enemies.js CLIMB_NEAR: further, the limbs on the holds only, as before). The ghosts: built once per route, only with 🧗 Routes on.

Tests: test/climbTech.test.js (grips by hold and skill and the palm into the hold, the feet's frames, move kinds; a flag that takes weight off his arms, a drop knee on its outside edge; natural rock's features and holds not in rows; a planned route to the top within his reach and over his support; techniques on the crag's routes; a hold broken on his route: read again, never used, up; the ghosts' stances), test/climber.test.js, test/overhang.test.js, test/climbAI.test.js.
Left: the fingers are not bones (the hand turned as a whole to its grip); no lay-back or stem chosen as a move of its own (they arise from the holds); the squad's lanes are still found greedily (climbLanes) and his route read on his first holds; the player's own climb (walk/rockClimb.js) keeps its keys and does not use the plan; the rest's shake not below/above the heart in turn (the G-Tox).

### The headset camera and the command's intel board (ai/intel.js)

The kit's **Headset camera** (`headcam`): a small camera on the left ear cup of his headset,
cabled to his radio.
- **Linked**: a working set, the camera whole, not jammed (`w.jammers`: comms jamming; GNSS
  jamming leaves the radio alone), and within the set's range of the command post if the world
  has one (`w.commandPost`: a handheld 1.5 km, a manpack 6 km).
- **The board** (`w.intel[side]`): each linked man streams what he sees; it reaches the command
  after the link's latency (1 s) and ages out after 60 s (its confidence falling meanwhile). The
  feeds (one per streaming man) are shown on the command post's monitor wall.
- **The command post** (models/commandPost.js, *Military base* › Command post): `w.commandPosts`
  (the first is the board's `w.commandPost`), its desk, its screens, a map table, a radio mast.
- **The monitor wall** (render/commandWall.js): each streaming man's headcam rendered from his eye
  (`eyeOf`: his posture and peek, looking where he faces) into a small render target, a few a frame
  in turn (`scheduleFeeds`: round-robin, the tier's budget and rate; medium 160 × 120, two a frame at
  4 Hz each; only while the eye is within ~30 m of the wall). Each man keeps his screen
  (`assignScreens`); a team in contact goes first, taking a lost man's screen or a quiet one's when
  none is free. Over each: his unit, team and name, LIVE or a red CONTACT frame; a man gone from the
  board (his camera shot, jammed) leaves SIGNAL LOST for 8 s; an empty screen NO FEED. A strip under
  the screens shows the guns: READY, the rounds left, a mission's splash countdown, FIRING n/m.
- **The command's own artillery** (ai/artillery.js): the post's `artillery` (mortars: 4 rounds, 22 s,
  danger close 50 m; howitzers: 6 rounds, 40 s, 90 m), `ammo` rounds with them. A fire mission from
  the post (`callArtillery(sim, side, p)`: "Thunder, Command: fire mission, grid …") or by one of its
  teams through the command (fire support's `artillery`, picked when no sniper, tank or helicopter of
  its side is at hand and the guns reach). Danger close clears its own men first; the rounds are the
  existing ordnance (a rocket with its motor off: a shell plunging from up-range onto a spot within the
  guns' spread of the point, its blast `explode`).
- **Back to the teams**: a linked team knows what the board knows, however far off it was seen
  (`knownHostiles`), and the command says so on the radio once: "Bravo, Command: two hostiles
  300 metres north-east of your position, seen by Alpha".
- **Cut**: a round through the camera (a head hit at his left ear) stops his view reaching the
  board, his radio still working; a shot radio, jamming or range cut the link. Without it a team
  works off what it sees and hears itself.

### Closing in, the cordon, and fire support (ai/fireSupport.js)

A team (either side) with its enemy in sight within 45 m, the enemy hemmed in (5 of 8 ways out
blocked within 6 m, or a friendly team on its other side) or outnumbered two to one, reports it to
all stations once: "All stations, Alpha: enemy cornered, grid 0055 0020, two men, static, closing
in". Its last words fit how far off the team still is (`closing`): over 20 m "28 metres out, moving
up", nearer "closing in", under 8 m "going in". Once a contact: a man of them dropping out of sight
and back does not make it a new one; only a man not reported yet does, and not within 30 s of the
last call. Likewise "threat has moved, now …" is said only when it is news (`threatNews`: moved 5 m,
or a quarter of how far off it is, from where it was last said, 8 s on), not for every metre a
guard paces. The other teams of its side on the net, not in a fight, answer and move to cut off its ways
out (to points on its far side, spread round it). The leader calls fire support: a sniper of his
side near (an aimed shot, sim/wounds.js shoot), or a tank crewed by his side (its gun laid on the
mark, HE: ai/tankCrew.js fireMission), else through the command an air strike, a helicopter's gun
run (rockets from where it is) or a jet's (out of the sky; a flight of the side, if there is one, is
ordered to engage). The mark: red smoke thrown on it within 30 m, else a laser on it (drawn:
render/spellFx.js), else a grid reference. The unit acknowledges with its ETA (heli 18 s, jet 25 s,
sniper 4 s, tank 8 s) and strikes when it is up. Danger close: every man of the caller's side within
its danger radius of the mark (heli 30 m, jet 70 m, tank 18 m) is pulled back out of it first; it
strikes only once they are clear (else, after 30 s, "check fire").

### Squads: senses, the commander's calls, cover

Fire teams also find their enemy themselves: they see hostiles as far as fog, smoke and darkness
allow (thermal goggles see further), hear noises and send two men to investigate (under radio
silence), mark what they see as the threat and follow it, and go back to the last known position
when they lose it. The commander orders thermals, lights on or off (not when that would give them
away), radio silence and backup; cover at the ends of walls and edges of crates is preferred and
the gunner takes higher ground a little behind.

**Guards are fire teams.** The simulation's guards are the same agents: each guard team gets a
call sign and roles (its leader the commander). While nothing is going on the guard AI keeps
them on their patrol (in file, through doors, on their round); once the team sees you, hears
something or notices a lamp, the squad AI has them, and gives them back afterwards. Heat, fire
and the dragon still make them run, and one may still slip off to light a lure.

### Senses: sight and hearing for every agent; peeking; flashlights

**Perception** (`ai/perception.js`) is one set of rules for everyone who senses: the squads and the
guards (`ai/squad.js`, `ai/enemies.js`), the dragons (`ai/dragon.js`), the phoenix (`ai/phoenix.js`),
a jet's pilot (a profile, `SENSES.pilot`).
- **Parameters per agent**: `sightRange` (m, in clear daylight), `fov` (degrees; a man and a guard
  ~200° forward, so who comes up behind him is not seen; 360: all round), `hearing` (× how far a sound carries), `nightSight`; the defaults
  per kind keep what each did before (the squads as far as the weather lets them, up to 400 m; a
  guard alone 22 m; the dragon 45 m, 13 m dozing; the phoenix 9 m). The models' params (squad,
  enemies, dragon: *Sight*, *Field of view*, *Hearing*) and the rig's Gear tab (*Senses*) set them;
  **experience** scales them (`SKILL_SENSES`: an elite man sees further and notices sooner).
- **Sight**: from his eye (standing, crouched, prone, peeking: `eyeOf`), in his field of view
  (slower at its edge), through the voxels (walls and roofs block it; glass and foliage dim it;
  smoke builds up and blocks it). **Noticing builds up** (`perceive`): close and plain a fraction
  of a second; far, in the dark, through smoke, half behind cover, still, camouflaged: seconds or
  never. Seen a moment ago, or where the threat is known to be: at once.
- **Light**: the world's light level if it has one (a time of day: `world.lightAt(p)`,
  `world.light.level`, `world.lightLevel`, `world.ambient`, `world.sun.light`), else its `dark`
  flag. Darkness shortens sight (by `nightSight`); a beam (a flashlight) lights what it falls on, so
  the man with the light sees there; and **a light carried on gives its carrier away** from far off
  (further for whoever looks into it).
- **A patch of bubbles on the water** (`noticePatch`, PLAN3 EO): a diver's breath boiling up, noticed only
  where he looks, by its size, how long it shows, the light, the surface and his alertness; a guard watching
  the water (ai/enemies.js `watchWater`) goes to the bank, follows the trail and fires into it; a breathing diver
  is located by `perceive` only once his patch is noticed. See [weather-sky-water.md](weather-sky-water.md#breath-bubbles-that-give-a-diver-away-plan3-eo).
- **Hearing**: sounds are events `{ pos, loudness_dB, kind, source }` (`emitSound(world, ...)`, for
  the impact and sound modules too) in `world.noises`. A sound carries to the threshold of hearing,
  spreading and absorbed on the way (`rangeFromDb`: a rifle shot ~3 km, a walk on stone ~20 m);
  each wall between takes 12 dB off (a low wall it goes over does not); a keen ear hears further.
  Where it came from is uncertain (the further, the less sure): that is where they go to look, if it
  is near enough to bother (`investigate`: soldiers 250 m, guards 120 m). Gunshots (per weapon),
  grenades and explosions, flash-bangs, rockets, the bow, and your footsteps (by pace and ground:
  running on stone is loud, a crawl on grass hardly) are sounds; older noises with a range in metres
  are the same thing (`dbFromRange`).

**Peeking** (`ai/peek.js`; the rig's *Peek* group): **over a low wall** (`peekWall`: from the crouch
he rises just enough for his eyes to clear the top, looks left and right, drops back), **round a
corner** (`leanLeft` / `leanRight`: the weight onto that leg, the spine rolled over it, the head
level; a right-handed shooter leans out right more naturally, further to the left; with a pistol
one-handed, the other hand on the wall) and **slicing the pie** (`sliceLeft` / `sliceRight`). A squad
man in cover who has lost sight of the enemy (seen before, gone a few seconds) peeks to find him:
over the wall in front of him, round its edge, or slicing where there is room. The more experienced,
the shorter (`PEEK_T`: 2.6 s a recruit, 1.1 s elite) and the less predictable (another place or side,
irregular waits). His eye is where the peek puts it, so the peek finds what is there, and **his
head shows** while it lasts (others see it: `headOf`). In the walk-through: **Z / X** held lean you
out left / right (as far as there is room), and low behind a low wall **Z and X together** raise you
just enough to look over it.

**Flashlights** (`ai/flashlight.js`): a **weapon light** is an attachment (the rifle, carbine and
shotgun have one by default; the models' *Weapon lights*: standard, all, none; per weapon
`m.weaponLight`), shining along the muzzle where he aims. Without one, the **hand torch** from the
pouch on the left of his belt (the models' *A hand torch on the belt*), **only with a hand free**:
the knife, the pistol (held one-handed; the torch under the wrist, the **Harries** hold, or out to
the side and high, the **FBI** hold) or bare hands. With a two-handed weapon and no light on it he
cannot, unless he switches weapons. Drawn and put back by hand (`drawTorch` / `stowTorch`); the
left arm holds it by its own inverse kinematics over whatever clip plays, pointing it where he looks.
The team switches lights on in the dark once in contact (not while stealthy, on patrol), and the men
searching (a last known position, a blast, clearing a building) use theirs. The lights themselves
are a small pool (`render/flashlights.js`: three spot lights, given each frame to the biggest on the
screen, `render/lod.js`'s budget `flashlight`); every light has its lens's glow and a faint beam in
the air. In the walk-through **N** is your flashlight: the rifle's light, or with a hand free (bare
hands, the fire torch, a grenade) the torch from your belt; not with two hands on the hose, the bow
or the extinguisher. Your light (and the helmet lamp, L) shows you to the guards in the dark.

### Reflections, glass and the light

(ai/reflect.js, ai/glass.js, sim/lights.js, sim/surveil.js; PLAN3 CB.) Try it: `?scenario=surveilPost`.

- **Seeing by reflection.** When the straight sight line fails, `perceive` (ai/perception.js) tries
  one bounce off a reflective surface in the looker's field of view, within 60 m: placed mirrors
  (models/surveillance.js `mirror`: wall, convex (a wide, small image), polished metal, still water),
  both faces of every window (a pane is a mirror against a dark room behind it, measured each
  second), the cars' wing mirrors and paint. How well it shows depends on the kind, size, angle and
  light; it counts for less than a direct sighting (`via`, `unsure` on the result) and works both
  ways. Dangers (charges, traps, lasers and their dots) and hiding places are spotted directly or
  in a mirror.
- **Breaking them.** An agent who thinks a mirror shows him to the enemy (sim/surveil.js
  `waryOfMirrors`, every 0.5 s) shoots it, strikes it within reach, or picks the spot least on show.
- **Glass.** A window's or a glass door's state (clear, dirty, tinted, misted, frosted, wet, a blind,
  a curtain: the window's params or `W.glass` at run time) and the light on each side (a lit room is
  seen from the dark, not the other way round; glare by day) dim the guards' and squads' noticing
  line through it (ai/enemies.js `seeLine`).
- **The light.** What an agent sees at a point is by the light there (sim/lights.js): the sky's (the
  sun's height, the moon by its phase and height, the cloud cover; a third of it indoors, none
  underground) and the local lights (fires, wall torches and candles, lit lamps, muzzle flashes, a
  lit room's windows, flood lights, flares and headlights as beams). The naked eye keeps ~0.4 of its
  range under a full moon, ~0.1 on a moonless night; night vision gives back 0.8 of the loss,
  thermals and a camera's infrared all of it. Guards switch their torches on at night; in the dark
  everyone hears 1.25× further.
- **Drawn**: planar mirrors (Reflector) on ultra (three, 1024 px), high (one, 512) and medium (one,
  256); below, and beyond the nearest, glass on silver lit by the room's lamps (render/surveil.js,
  `SURVEIL_QUALITY`).

### Security cameras and their power

(models/surveillance.js, sim/surveil.js, ai/darken.js, render/surveil.js; PLAN3 CC.) Try it:
`?scenario=surveilPost` (its scene file): a guarded office at night, five cameras, a power
cabinet, a server room and a guard at a monitor wall.

- **Cameras**: fixed (a view cone), pan (sweeping its arc) or dome, on a wall, a pole or a ceiling;
  hardening plain, vandal-proof or armoured. They look with `perceive` (infrared while powered,
  through glass). A guard watching the monitor wall raises the guards in ~1 s (alarms.js
  sendGuards); a server with analytics in 3 s; else it is only recorded.
- **The cables** (sim/surveil.js cableRoute, drawn by render/surveil.js as they run): each camera's
  power cable to its cabinet and data cable to its recorder go up to just under the ceiling and
  along it square to the walls (z, then x), then down to what they feed; a pole camera's down its
  pole and along the ground; the cabinets' main cables at their feet. One instanced mesh; a cut one
  shows its gap where it was cut (`L.at`).
- **Killing one**: cut its cable (it runs down the pole or along the ceiling: cutCable, or a round
  within 4 cm); the cabinet (its switch, its main cable, rounds, a charge); the servers (shot, blown,
  burnt over 75 °C, soaked by a sprinkler for 3 s); the camera itself by its hardening against each
  round's energy, a blow or a blast. The cabinet's lamps and the monitor wall go out with it; the
  guards notice a dead feed and a power cut and send a man.
- **Lit rooms** (PLAN3 DI): a flood light under a ceiling lights its room as a point light too
  (sim/lights.js: what its walls and ceiling throw back), and a man where it is lit (≥ 0.15) keeps his
  own light off (ai/squad.js). In surveilPost the guard at the monitors was spread 4 m over the
  office's west wall and walked it outside, his torch on the team at 36 m in the 4th second; kept
  inside, his room dark to him, his light showed him through the window at 40 m in the first second.
  Now the team comes from the south-east, out of the guard room window's sight, and the first contact
  comes at ~18 s or later (a guard's torch past the building's side).
- **A squad** whose objective is watched (ai/darken.js) cuts the power at the cabinet, or shoots each
  camera from a spot out of its view, or cuts an armoured one's cable.
- **Drawn**: the housings, the pan head turning, the LED; each monitor shows its camera's picture as
  CCTV does (rendered to texture: 512 px at 15 Hz on ultra down to 96 px at 1 Hz on lowest; infrared
  grey by night, the name and time, VIDEO LOSS for a dead camera, black when the power is cut:
  sim/surveil.js `screenState`).

### Soldiers: expertise, ammunition, armour, the knife

Each soldier (`ai/soldier.js`) has an **expertise**: recruit, regular, veteran or elite (the
squad model's *Expertise*; mixed: a veteran commander, regulars, a recruit; guards likewise). It
sets how far his rounds scatter (more when moving, wounded in an arm, or far off) and how fast
he reloads and switches weapons. **Ammunition is limited** for everyone: magazines (the gunner a
belt), reloading with the animation; dry, he goes to the compact secondary, then the knife, and
says so on the radio. Your rifle has 30 rounds and 4 spare magazines (or what your loadout says); the magazines, the reload and the cases are the same for you as for them (below: *Weapons as things*). **Body armour** (plates,
helmet; the model's *Body armour*) stops most rounds to the torso (a heavy round more often gets
through, a knife never) and the helmet turns some. **Damage depends on the weapon and where it
hits** (`sim/wounds.js` `WEAPONS`): rifle, the gunner's heavier round, buckshot, a pistol, the secondary's pistol
calibre, the knife, fragments, arrows; rifle rounds hit the dragon's zones too. **Close
combat**: an enemy within ~2 m and the rifle goes away, the knife comes out (an animation each
way); he closes in and stabs. A man **badly hit** is called in by the nearest of his team
("Medic!"); under **heavy fire from one side** someone throws a grenade that way and shouts it.

### Weapons: how each is held, and what it lets a man do

The weapon in a man's hands changes his animations and his moves (`ai/weapons.js` `HANDLING`, one
profile per weapon; `operator/rig.js` `WEAPON_STYLE` holds them on the figure). Primaries: the
**rifle**, a **pump shotgun** (12 gauge, 7 shells), a **pistol** (9 mm), the gunner's **machine
gun** and the **flame gun** (its tanks on his back); the carbine is everyone's secondary.

| Weapon | Grip | Carry / aim | Not with it (what he does instead) |
|---|---|---|---|
| Rifle, carbine | pistol grip; foregrip (the carbine: magazine well) | low ready / at the shoulder, bladed | everything allowed |
| Pump shotgun | grip; the left hand on the pump, worked back and forward after every round | muzzle lower / shoulder, weight forward | everything allowed (sprint ×0.97) |
| Pistol | one hand on the move; aimed, the left cupping the right | compressed ready at the chest / arms out, square to the target | everything allowed |
| Machine gun | left hand over the top of the handguard | hip carry / shoulder, leaning in | no roll (a dive flat into cover, or a crouched side step), no speed vault (side vault ×1.25), no jump climb, mantle ×1.3, no landing roll, no slide; crawl ×0.7, sprint ×0.85 |
| Flame gun | trigger grip and the wand's grip | hip carry / from the hip, the nozzle raised | no roll or dive (a crouched side step), no crawling or going prone, no climbing or mantling, side or step-over vaults ×1.4 only, drops up to 1.6 m, no slide; sprint ×0.72 |

- **Clips per weapon**, baked once each and shared (as the firing clips are per recoil): every
  armed clip held that weapon's way (grip offsets along the weapon, carry, aim, stance), its
  own reload (the shotgun's shells one at a time from the belt, the pistol's magazine), and
  the firing clips from its recoil (`ai/recoil.js`: the shotgun's heavy single kick, then the
  pump stroke; the pistol's muzzle rise). The figure swaps them as the weapon in his hands
  changes (drawing the carbine, back to the primary); the shotgun's pump slides with the hand.
- **The AI respects them**: `ai/evade.js` picks a crouched **side step** (`sidestepLeft` /
  `sidestepRight`) or a **dive into cover** where the weapon rules a roll out; `ai/parkour.js`
  `ability()` leaves out the moves it rules out (the route planner goes round), slows the rest;
  the squad's pace follows it (`gaitK`). Guards and the dragon's victims too.
- **The player**: the rifle and the hand-held fire torch have profiles of their own (the fire
  torch: no roll or dive while lit, a side step instead; slower climbs).
- **Models**: the squad's *Riflemen carry* (rifle, shotgun, pistol, mixed) and the guards'
  *Weapon* (rifle, shotgun, pistol, mixed).
- **Rig**: the Gear tab's *Primary* select shows each weapon's poses (Animate tab), lists its
  grip, carry, aim and what it rules out, and greys out the acts it does not allow.

### Weapons as things: magazines, cases, reloads, attachments (ai/weaponState.js, ai/attachments.js; PLAN3 CV)

The same weapon rules for the soldiers and for you ([ai/weaponState.js](../../src/ai/weaponState.js)):

- **Rounds**: each shot takes one from the magazine and throws its spent case out of the port: a
  thing in the world ([sim/brass.js](../../src/sim/brass.js)) that falls, bounces, rolls, ticks as it
  lands and lies there (see [physics-and-sound.md › Cases and magazines](physics-and-sound.md#cases-and-magazines-as-things-simbrassjs)).
- **Spare magazines** are counted one by one with their rounds. A **tactical reload** (yours, R with
  rounds left) puts the part-used magazine back in the pouch; a dry one drops the empty magazine,
  which lies where it fell; one with rounds in it is picked up with E.
- **The reload is in phases**: the magazine released, a new one drawn from the pouch, inserted, and,
  the gun dry, the bolt worked (the charging handle, the pistol's slide, the MG's feed cover and belt;
  a pump shotgun loaded shell by shell). Firing is held back until it is done; the time is the gun's
  (the AI's old base times: 2.8 s, × 1.6 the gunner's belt, × 1.4 the shotgun, × 0.65 the pistol) ×
  the experience's reload factor × what is fitted (`handlingK`). The AI drops its magazine at the
  release (`host.magDrop`).
- **Attachments** ([ai/attachments.js](../../src/ai/attachments.js); `kit.attach`, saved with the
  agent): the optic (iron sights; a red dot ×1.5; a 4–12× scope with a mil-dot reticle), a
  **suppressor** (the report 27 dB down: the AI hears it over a much shorter range; the flash small;
  the round 2 % slower; 18 cm longer, 0.55 kg), a foregrip (the muzzle rises ×0.85), an under-barrel
  **40 mm grenade launcher** (its own rounds, an arc, its own reload of 2.4 s), a **bipod** (deployed
  lying or rested: the sway ×0.12, the rise ×0.35), a light, a laser. What fits which gun (no launcher
  on the marksman rifle, no scope on a pistol, no suppressor on the shotgun); the marksman rifle comes
  with its scope and bipod, the rifle and carbine with a red dot. Counted in the loadout's weight
  (`kitMass`) and drawn on the weapon ([operator/attachMeshes.js](../../src/operator/attachMeshes.js)).
- **The sniper**: the **marksman branch** of the skill tree (Marksman: the sniper rifle; the
  telescopic sight; the bipod; breath control; the ghillie suit), in no archetype's own list: the
  Sniper agent has it (with a scope, bipod, suppressor and a ghillie suit: camo 0.7 to the enemy's
  eyes). Without it the scope on a marksman rifle and the bipod are greyed out in the Rig.
- **The sway and the breath** ([ai/sway.js](../../src/ai/sway.js)): aiming, the sight wanders on two
  slow sines and the breathing swing, its size 3.2 mrad for a regular standing at a resting pulse,
  × (heart / 70)^1.3, × the stance (kneeling 0.62, prone 0.34, rested 0.24, on the bipod 0.12), ×
  (1 + 1.4 · fatigue), × experience; each heartbeat twitches it. Holding the breath stills it to
  × 0.22 for 3–7 s (experience, fitness), then the shake returns stronger (up to × 2.4, the heart
  climbing) until you breathe; a recovery (× 1.8 easing back) follows, during which it cannot be held.
  Your heart climbs while you run and eases standing. **The AI marksman** uses the same model: on
  target he holds his breath and fires at the first steady moment, or before his hold runs out
  (`sniperTrigger`); his round goes where his reticle is (`aimPoint`).
- **Your weapon handling** ([walk/arms.js](../../src/walk/arms.js)) is one module for both views:
  aim (the right button), fire, R (reload; the launcher's in its mode), 7 again (to the launcher and
  back), the wheel (the zoom while aiming), Shift while aiming (the breath), F7 (the bullet cam on
  your next round). The HUD: rounds / magazine, spare magazines, reloading, the launcher's rounds,
  the zoom, the breath. Long shots drop and drift ([sim/bulletFlight.js](../../src/sim/bulletFlight.js)):
  hold over by the reticle's dots.
- **First or third person** (the game menu's Controls › View; H or F6 in play; kept as the setting:
  [walk/viewMode.js](../../src/walk/viewMode.js)): the same logic either way (test/arms.test.js plays
  one script in both and compares every event); only the camera and what is drawn differ. In first
  person the **viewmodel** ([walk/viewModel.js](../../src/walk/viewModel.js) `buildViewModel`): the
  figure's sculpted rifle (the one the soldiers carry) with what is fitted to it, its magazine, the
  figure's gloved hands and its sleeves from the elbow, all in one skinned mesh drawn with the
  figure's material (lit and textured as the soldiers are; one draw), on its own camera layer
  (`VIEWMODEL_LAYER`: only your eyes' camera draws it). Three bones: the gun (the right hand on its
  grip goes with it), the left hand and the magazine; the reload (`reloadPose`, by the plan's phases)
  takes the left hand to the magazine, the empty one drops, the hand goes down to the pouch and comes
  back with a fresh one, seats it and works the charging handle; the gun cants a little, it does not
  tip. The hands hold it (browser check round 5: the gloves were big tan balls): each glove's cuff
  turned with its sleeve and a little slimmer (`bendCuff`: they pointed at the figure's rest-pose
  elbows, the right one a hand's breadth from your eye), the forefinger curled from along the receiver
  onto the trigger (`fingerOnTrigger`, `TRIGGER`), the left hand moved from the vertical grip onto the
  handguard, under it, its fingers up its sides (`moveGrip`, `SUPPORT` per gun; the rifle's vertical
  grip left out). The pistol its own (`pistolParts`: the slide with its serrations, ejection port and
  sights, the frame, the guard and trigger, the raked grip, the base plate), raised onto the line of
  sight (`PISTOL_LIFT`) and held out at arm's length in a two-handed grip, the left hand cupped round
  the right; aimed, the forearms fall away to the lower corners (`ELBOW_PISTOL`: down and out, PLAN3 FO;
  back along the line of sight they hid the hands and the grip and filled the lower third of the view with
  sleeves), the pistol at 0.56 m. Where it sits before the eye is the viewmodel's (`VM_HOLD`: at the hip far enough out
  that both hands and the gun show). The breathing apparatus's readout sits low on the left, clear of
  the weapon, and the visor's vignette is softer (src/style.css). Until the figure's assets are in,
  the old box model stands in. In third your whole figure
  over the shoulder (made with the weapon in your hands: the rifle's figure or the bare-handed one,
  each kept once made; your loadout worn: pack, helmet, carrier, pouches) playing the aim, the shots
  and the reload, the shot from your muzzle to what the crosshair is on. The figures' program (a
  large one, tens of seconds the first time on D3D) is compiled in the background from the walk's
  start (`warmOperator`); started only when H was pressed, your figure was the async compile's flat
  grey stand-in all that while (browser check round 3). Its stand-in while it compiles is khaki. What you breathe, reach, light and shoot from is
  your eyes in both (`eyeP`): before, in third person, the face's air and heat, the helmet lamp's
  glare, the flashlight's beam, a strike's reach and the muzzle were all taken at the camera 2.6 m
  behind you. Through a scope the view is the scope's in both.

### Solid bodies: one step for every body (sim/bodies.js; PLAN3 DX)

Every man is a solid body, and so are you and the animals big enough to be in the way: no one walks
through another. **The audit** (before): the guards were nudged apart by `separate` in ai/enemies.js
(1.2 m/s at most, the squads' men skipped: the arena's knights and samurai walked into each other),
stopped short by `crowded` when another stood where they stepped; the city's agents had their own pass
(src/city/crowd.js `avoidCrowd`) and steering (velocity obstacles); the squads' men (ai/squad.js
`move`), the climbing gym's and the feast's people (w.enemies, moved by their routines), the throw
pairs, the dogs and the animals had none; the player walked through everyone. Now one step:

- **The body** (`manBody`, `animalBody`): a disc on the ground, an upright capsule seen from above, its
  radius from the shoulders (0.27 m), a shield's 0.13 m more, lying along the ground 0.08 m more; its
  mass his own (78 kg × his build) and his kit's and armour's (`kitKg`, `BODIES.armour`). An animal a
  disc round its middle from its shoulder height and its mass (a sheep, a horse, an elephant; a cat, a
  rabbit or a bird not: they go between the feet). Height apart more than 1.2 m: one is above the other.
- **Apart** (`resolveBodies`, once a step after everyone has moved: `stepBodies` in
  sim/simulation.js after the squads, before the plants): two closer than their radii pushed apart
  by their inverse masses, the one driving into the other counted heavier by his speed into him
  (`BODIES.lean`: at 1.5 m/s his mass double), so a man running into one standing shoves him along and
  is slowed, two walking into each other share it; never into a wall or off a ledge (each body's
  `free`: the floor there within 0.45 m and nothing solid; the move that is not free goes to the other);
  `anchor` (down, seated, at his spot in the gym, a routine that puts him somewhere, guard-controlled
  and still) pushed by nobody; meant pairs (`meantClose`: a clinch, a sparring pair of one object, one
  carrying or dragging another, a rider and his mount) left close; out of it altogether: in a car, on
  a mount, thrown through the air, on a rope or a rock face, mid-vault.
- **A shove** (the impulse of the closing speed, J = μ·v, μ the reduced mass; one a body each
  `BODIES.cooldown`): over `BODIES.stagger` (95 N·s: a jog into a man standing) he staggers (the
  melee's hit reaction), over `BODIES.knock` (210 N·s: a sprint; from behind or the side he is less
  braced, ×1.15, facing it ×0.8) he goes over backwards along the shove (ai/melee.js `applyMelee`'s
  knock-down, up again by `stepKnocked`); the thud of it an impact event (`bodyMaterial`: flesh, a
  knight's plate, a shield's oak).
- **Round each other** (`avoidOthers`: the city crowd's velocity obstacles, moved here and used by
  crowd.js too): a walker looks 2.2 m and 2.5 s ahead, bends off the soonest and closest of those near
  him (head on: all to the same side), slows behind one standing in his way. The guards
  (`ai/enemies.js move`) and the squads' men (`ai/squad.js move`, not when in a file through a narrow
  place) steer by the last step's grid (`steerBodies`); the man at the end of his path (the one he
  goes for) is not gone round: a fight keeps its range (the sword's 2 m, the fists' reach).
- **The player** (walk/walk.js): `ai.player` carries your velocity, your mass (90 kg, 110 with the
  firefighter's kit) and `moveBy` (you are moved only where you can stand): you shove a man aside and
  are stopped by one braced against a wall.
- **Cost**: a spatial hash of 1.2 m cells (reused, no garbage), the candidate pairs once (3×3 cells,
  near enough to touch this step), two passes over them: 0.03 ms for 10 bodies, 0.16 ms for 50,
  0.43 ms for 200 packed shoulder to shoulder, 1.6 ms for 500 (Node); in the arena 0.1–0.2 ms a step
  (`w.bodyStats`: n, pairs, moved, shoves, ms). Its state is kept off the world's enumerable keys (a
  saved game plays on the same: test/saveGame.test.js).

Left: the bodies are discs (a man lying down, a horse: one round body, not a capsule along it); heavy
furniture does not block people (light pieces are pushed: sim/furniture.js `pushByPeople`), and their
routes do not know it; a shove does not throw a man as a ragdoll; the animals push each other only by
their herds' rules; cloth is not pushed aside by bodies yet.

### Hand-to-hand: boxing and judo

A man with no weapon (loadout *unarmed*: the squad's *Riflemen carry*, the guards' *Weapon*; or
out of ammunition with the knife gone) fights with his fists, feet and throws (`ai/melee.js`). Unarmed is the most
agile profile (`ai/weapons.js` `unarmed`: every move allowed, a little quicker). From a **boxing
guard** (left fist forward, the right by the chin, light on his feet) he closes in and picks by
the distance and his man's state: **jab, cross, hook, uppercut**, a **front kick, roundhouse kick,
low kick** further out, the **clinch** close in, and from the clinch (or with his man dazed) a
**hip throw** (o-goshi), **shoulder throw** (seoi-nage) or **foot sweep** (de-ashi-barai). Each
move lands at its time if the other man is still within its reach (out of it: a miss) for its
damage and a daze; a **block** takes three quarters off, a **slip** makes a punch to the head miss.
Hard blows can **knock him down**; a thrown man lands on his back over the thrower (the throws and
the clinch are paired clips, the thrower's and the thrown man's, in step), lies there, and
**gets back up**. In the walk-through: **G** punch, **V** kick, **B** throw the man in front of
you. The rig's Animate tab has a *Hand-to-hand* group: each strike against a sparring partner
who takes it, the throws and the clinch with the partner in the other half of the pair.

**Boarding at sea** (src/ship/tactics.js `stepBoarding`): the frigates' crews fight hand to hand
with the same moves when one boards the other: each man goes for the nearest of the other side
(`pickMelee`, `startMelee`, `resolveMelee` and `applyMelee` on his own melee state, his place
on the defender's deck; `defendAgainst` for the block or the slip, `stepKnocked` for the man down),
a cutlass's cut 3.5 × a blow's damage, a pistol fired once at a few paces before it. Seamen
abandoning a ship swim with `swimAbility` (src/ai/swim.js): see
[Vehicles: tactics](vehicles.md#tactics-running-abandoning-ship-ramming-boarding-srcshiptacticsjs).

### Throws as bodies (ragdolls)

In a world, a man thrown goes as a body, not only a clip that ends where it ends (`ai/thrown.js`,
stepped and judged by `sim/thrown.js`; drawn limp as a ragdoll from `m.limp`, `operator/ragdoll.js`,
its hips kept each frame on the sim's body: render/enemies.js):

- **Held**: his clip (`<throw>_d`) until he leaves the thrower (`THROW_FLIGHT.release`).
- **In the air**: let go from the release point (over the thrower's hip or shoulder; off his swept
  foot) with the throw's momentum (a hip throw ~3.2 m/s along, a shoulder throw ~3.6, a sweep 2
  back), under gravity, his body a ball round his hips.
- **A wall** in the way: he hits it at the speed into it (an impact, `sim/impact.js`: flesh on
  brick or concrete; it hurts) and comes back off it (a third of that speed), sliding down it.
- **Landing**: on his back, rolled onto. The throw's own landing is in its damage already; only
  what is beyond it hurts: thrown **off a ledge or down stairs** he goes over and down, and the
  drop hurts as a fall does. **On open ground** he lands and rolls and slides on to a stop.
- **Lying** a moment (the rest of the daze), then he **gets up** (getUp); badly hurt (under 30
  health) he stays down (woundedDown) a long while.
- **You** are thrown the same way in the walk-through (by an unarmed soldier's throw): the view
  tumbles with you, into the wall or down the drop, then you get up.
- Cost: nothing unless someone is in the air; ~0.03 ms a thrown man a step.

The *Dojo yard* scene (`?scenario=dojo`): three sparring pairs (`models/throwPair.js`), thrown into a
brick wall, off a terrace and onto open ground, again and again.

### Close combat beyond the blow: disarms, kicks, takedowns, counters (ai/closeCombat.js; PLAN3 ES)

The moves beyond the punches, kicks and throws of ai/melee.js, for the men and for you alike. The
logic is pure (ai/closeCombat.js); what touches the world is sim/closeCombat.js; each move has its
clip in operator/rig.js (the paired ones with the other man's `<move>_d`); the skill tree's nodes
(ai/skills.js) say who knows them.

| move | kind | node | what it does |
|---|---|---|---|
| wristLock | disarm | grappling `disarms` | his knife or pistol twisted out of his hand: into yours |
| forearmStrike | disarm | `disarms` | a blow to the forearm: it falls at his feet |
| kickDisarm | disarm | `disarms` | kicked out of his hand: it flies off across the floor |
| holsterStrip | disarm | `disarms` | his pistol out of its holster: yours |
| pushKick | kick | kung-fu `kickTech` | drives him back (by the two men's strength); off balance already he goes down |
| stomp | kick | `kickTech` | on a man down (he may roll clear) |
| kickAway | kick | `kickTech` | a weapon on the floor kicked away across it |
| tackle | takedown | grappling `takedowns` | from a run-in (0.9–2.6 m): driven back and down |
| doubleLeg | takedown | `takedowns` | close in: the legs taken, down |
| pin | ground | `groundControl` | holds a man down (4 s), he kneels over him |
| turnOver | ground | `groundControl` | rolls the pinned man onto his front, an arm behind him |
| sprawl / hipBlock / catchKick / wristEscape | counter | grappling `counters` (tier 4) | against the takedowns / the throws and the sweep / the kicks / the disarms |
| escape | counter | grappling `escape` | out from under a pin or the turn-over |

**Who wins** (`closeOdds`, `counterOdds`): each move has a base chance; it is scaled by the attacker's
power against the defender's resistance, `base × 2A / (A + D)`. A = his skill at the move's node
(`skillAt`: his experience's melee × 1 if he has learnt the node, ½ if not × how far into its
discipline) × his strength (`strengthOf`: his weight^0.67, his fitness, his health, his arms as the
anatomy leaves them, m.limbs or m.wounds) × his own balance. D for a takedown, a throw or a kick: the
defender's skill at the counters × his strength × his balance against the way the move takes him
(`balanceAgainst`). For a disarm: his grip (his weapon arm) and his skill at keeping it, less when the
hand is out there (stabbing, aiming). A counter up in time (`counterUp`, put up within
`COUNTER_WINDOW` 0.45 s of the move landing) beats the move by `counterOdds` and turns it on its
maker (`BACK`: the tackler flattened by the sprawl, the kicker's standing leg swept, the throw stopped
at the hip, the disarm twisted free, the pin broken).

**Balance** (`comOf`, `balanceAgainst`): his centre of mass against the base his stance gives him (the
half-width `STANCE`: a guard 0.28 m, standing 0.2, walking 0.15, running 0.1, on one leg mid-kick
0.06, crouched 0.32; legs hurt narrow it). What moves it: the move he is making (into a punch or a
throw forward, a kick leaning back, a tackle far over his front foot), his run (ahead of his feet), a
push or a blow that rocked him (`m.ccLean`, fading at 2.2/s). Against a move driving him `dir`: 0 his
centre past his base that way, 1 all on the other side, 0.5 square on his feet. A throw pulls him in
and over (towards the thrower), the rest drive him back.

**The AI** (`pickClose`, ai/soldier.js handFight; the fight pairs): an unarmed man facing a knife or a
pistol takes it (the disarm that reaches); a man down is stamped on or pinned, and a pinned one turned
over; a man coming on fast is kept off with the push kick; from a run-in a grappler tackles; a weapon on
the floor at his feet with the other man near is kicked away, and one by him when the other is down or
away is picked up (`giveTo`: a knife in his hand, a pistol as his sidearm, used as the AI uses them:
knifeFight, the squad's fire). He counters what is coming (`counterFor`, by his reaction time) before
he blocks or slips (ai/melee.js). A knife wielder (knifeFight) puts up the wrist escape. Otherwise the
strikes, the clinch and the throws of ai/melee.js, whose throws and kicks his counters also meet
(`meleeCountered`).

**In the world** (sim/closeCombat.js `landClose`, the host's `close(m, h, res)`): the harm through the
guard AI (sim.ai.damage), the blow on the part it lands on through the anatomy (sim/flung.js
`flungHit`: the stamp on the chest, the boot on the forearm, at the foot's or the hand's speed, what
comes in behind it), a man taken down flung as a body with the drive of it (sim/flung.js `fling`:
the point body, the jointed ragdoll near the camera; his landing hurt as the anatomy has it), the
weapon struck or kicked out falling or flying onto the floor as a loose weapon (`w.ccLoose`:
it falls, slides on its friction (a knife μ 0.35, a pistol 0.45, rougher off soil) and stops against a
wall; `kickLoose`, `nearestLoose`, `takeLoose`), an 'impact' event (its sound) and a 'close' event (the
news: kind, hit, countered, disarm, down). On you: w.playerHits ({ close: true, disarm, down, push,
drive }).

**You** (walk/walk.js): Shift+G a disarm (by the distance: a wrist lock up to 1 m, a blow to the
forearm to 1.15 m, a kick from further; his holster if his hand is empty), Shift+V a push kick (a
weapon at your feet and nobody near: kicked away), Shift+B a tackle (a double-leg close in); on a man
down V stomps, B pins him and B again turns him over. As a man's move comes at you, the same key
counters it (`playerCounter`: G a wrist escape, V the kick caught, B a sprawl or a hip block). A knife
you take: G stabs with it (sim/wounds.js, where the plates are not); a pistol: your gun (7) with the
rounds it had; E picks one up off the floor. A man's disarm takes yours (into his hand, or onto the
floor); his takedown sends you down as a body.

**The fight pairs** (models/fightPair.js, sim/closeCombat.js `stepFightPairs`): two men fighting
bout after bout, a style each (knife, pistol, holster, kicks, grapple), their experience and trees set
by it, the second man heavier by a parameter; a bout ends with one beaten (health under 30), held at
gunpoint, or after 45 s; then they walk back to their marks, whole again. The showcase
`?scenario=fightYard` (the example project `fightYard`) has five.

Clips (operator/rig.js, the Animations panel's *Close combat* group): wristLock(_d), forearmStrike,
kickDisarm, holsterStrip(_d), pushKick, stomp, kickAway, tackle(_d), doubleLeg(_d), pin(_d), pinHold,
pinned, turnOver(_d), pinnedFront, sprawl, hipBlock, catchKick, wristEscape, escape, disarmed, pushed.
render/closeCombat.js draws the loose weapons and the weapon the code has a man hold (m.ccHeld: the
rig's knife in his fist, a pistol; m.ccHolster: the rig's sidearm in its holster).

Tests: test/closeCombat.test.js (balance, the odds by skill, weight and a hurt arm, the disarms, the
kicks, the takedowns, the pin and the turn-over, the counters, the AI's choice by situation, the tree
and the clips, the player's keys, in the world: the flung body, the dropped knife sliding and kicked,
a soldier's handFight going for the knife, the showcase's pairs using every kind).

### The martial arts: tricking, capoeira, kung fu (ai/martialArts.js; PLAN3 FB)

Moves of the one close-combat table: `MARTIAL` is spread into ai/closeCombat.js `CLOSE`, so `closeOdds`,
`counterOdds`, `resolveClose`, `applyClose`, `startClose`, `pickClose` and sim/closeCombat.js `landClose` serve them
as they serve the disarms and takedowns. Fields beyond `CLOSE`'s: `art` ('tricking' | 'capoeira' | 'kungfu'), `v`
(m/s: the foot's or hand's speed into the part, for the anatomy), `down` (the chance a clean hit drops a man square on
his feet), `air` ([from, to] s off the floor), `spin`, `low` (hands on the floor), `open` (s open after a miss),
`hits` (a chain's blows), `move` (m sideways: the aú).

| Art | Moves | Nodes (ai/skills.js) |
| --- | --- | --- |
| Tricking | `tornadoKick`, `kick540`, `butterflyKick`, `hook360` | kung-fu `tricking` (tier 4, needs `kungfuKicks`) |
| Capoeira | `ginga` (stance), `au` (evade), `esquiva` (counter), `martelo`, `armada`, `meiaLua`, `rasteira` (sweep) | capoeira `ginga`, `esquiva`, `au`, `capoeiraKicks`, `rasteira`, `compasso` |
| Kung fu | `horseStance` (stance), `palmStrike`, `chainPunch`, `sideKick`, `crescentKick`, `dragonSweep`, `tanSao` (counter) | kung-fu `horseStance`, `palmStrikes`, `kungfuBlocks`, `kungfuKicks`, `kungfuSweeps` |

- **Balance**: `STANCE` gains `air` (0.02 m: in the air), `low` (0.34: a tripod), `ginga` (0.24), `horse` (0.42).
  `inAir(m, now)`, `midMove(m, now)` (in the air, or turning on one leg): a hit on such a man drops him, whatever
  it is (the fight pairs' and the soldiers' strikes check it too).
- **`resolveMartial`** (inside `resolveClose` for a move with `art`): a sweep succeeds by the balance and the base he
  has (0.95 mid-move); a strike or kick lands by `closeOdds`; blocked (his forearms up) it does 35 % and never drops
  him; a clean one drops him with `down × (1.5 − balance)`; a miss: `res.whiff = { stun, down }` (`applyClose` opens
  him; `landClose` flings him if he came down badly).
- **Counters**: `COUNTERS_OF[move]` lists every counter to a move (the ES ones first; `COUNTER_OF` is its first);
  `counterFor` puts up the first he has learnt; `counterOdds(def, att, kind, { counter })`. The esquiva answers blows
  at the head (punches, round and spinning kicks); the tan sao punches and palms; `catchKick` the standing kicks of
  the arts (`CATCHABLE`), never one in the air. The aú: `evading(m, now)` makes a blow miss; `stepSlide` moves him.
- **Picking**: `artNodes(m)` (the arts' nodes of a man with a tree of his own, else null: then nothing here is
  picked and no roll is spent); `pickMartial(m, foe, d, ctx)`; `idleStance(m)` ('ginga' | 'horseStance' | 'guard');
  `playerMartial(what, d, knows, { run, nobody })` for Alt+G / V / B.
- **Clips** (operator/rig.js `MARTIAL_CLIPS`): one per move; `ginga` and `horseStance` loop.
- **Fight pairs** (models/fightPair.js): styles `tricking`, `capoeira`, `kungfu`, `arts`. `?scenario=martialYard`.

Tests: test/moves.test.js.

### Parkour wall moves: wall run, wall flip, tic-tac, cat leap (ai/wallMoves.js; PLAN3 FB)

Beside ai/parkour.js (its `surface`, `clear`, `mono`, `ability`), pure:

- `GRIP`, `gripOf(material, wet)`: a shoe's friction on a wall (brick 0.85 … glass 0.32; wet × 0.55, smooth ones
  × 0.4). `footPush(vn, mu)`: the lift a planted foot gives (≤ `LEG` 3.4 m/s). `planWallRun(v, mu, k)` → `{ len, T,
  steps, rise, endUp, support }`. `ticTacReach(v, mu)`, `catLeapRange(v, h)`. `wallSkill(m)` (his level, fitness).
- Probes on `solid(x, y, z)`: `sideWall`, `wallLength`, `gapAhead`, `wallAhead`, `blockedAhead`.
- `planWall(solid, m, p, dir, speed, { mu }, { want, free })` → `{ kind, geo, dur, odds, mu, why }` or null: the wall
  run needs a wall within 1 m beside him and (unless `free`) a gap to cross; the cat leap a gap with an edge 0.5–1.7 m
  above his floor; the tic-tac a standable ledge above what he jump-climbs (≤ 3 m) with a wall within 1.5 m beside the
  take-off; the flip (only when wanted) a wall of 1.6 m or more. He must have learnt it (`knows`), run at its
  `minSpeed`, and be whole (`ability`).
- `startWall(m, P, dir, now, rand)` → `m.wallMove` (`failAt`: where it fails, decided here by `P.odds`), his clip
  (`wallRunR` with the wall on his right); `stepWall(m, dt)` → 'go' | 'done' | 'fail' (then `W.v`, `W.away`);
  `wallRoot(kind, u, geo)` → `{ f, up, side, yaw }`; `wallEye` for the player's camera.

In the world (sim/wallMoves.js): `wallGrip(sim, x, y, z, wet)`; `failWall(sim, m)` (sim/flung.js `fling`, cause
'fall'); `stepWallMoves(sim, dt)` from the simulation's step (nothing without runners); the runners' states `wait` →
`run` → `move` → `out` → `back` (`fell` after a fall). Events: `wallMove` `{ kind, ok (null: started or declined),
odds, mu, why }`. The model: `wallRunner` (`move`, `level`, `heading`, `speed`, `up`, `every`, `delay`, `wet`,
`dare`, `lane`, `laneSide`). `?scenario=wallCourse`.

Tests: test/moves.test.js.

### Gear: carrying, switching, dropping, picking up; experience

- **Where each weapon rides** (`ai/weapons.js` `HANDLING[k].slot`): the rifle, shotgun and machine gun
  slung across the back, the carbine across the back on the other diagonal, the pistol in a holster
  on the right hip, the knife in its sheath on the right thigh, the flame gun's wand clipped at the
  right side (its tanks on his back). **Switching** puts the one in his hands away to its place (the
  right hand's own path: over the shoulder, down to the hip) and draws the next from its place;
  `carried(m)` lists what a man has (his primary, the carbine, the knife, bare hands), and the rig's
  Gear tab shows them as buttons; the AI picks among them by the situation (dry: the carbine; close
  in: the knife; no knife: the fists). In the walk-through, 8 is bare hands.
- **Drop weapon** (`OperatorFigure.dropWeapon`): whatever is in his hands (rifle, shotgun, pistol,
  machine gun, carbine, knife, the flame gun's wand) falls as a rigid body; he is bare-handed after
  (fists up). On death the same.
- **Pack off** (`dropPack`): the chest and waist buckles, the right shoulder strap, then the left,
  the pack swung round to the front and lowered to the ground in front of him; a flame trooper's
  tanks (and the wand) come off with it, and with them what the tanks ruled out.
- **Pick up** (`pickUp`): he goes to what he dropped, bends down and takes it (both hands for a long
  gun or the pack, one for a pistol, the knife, the helmet), or takes it up in a forward roll over it
  (`rollPickup`). The AI's disarmed men already go and pick their rifle up.
- **Experience** (`ai/soldier.js` `SKILL`, `SKILL_INFO`): recruit, regular, veteran, elite, per man
  and per squad / guard group (the models' *Experience*; the rig's Gear tab per soldier): aim
  (scatter), recoil control (`ai/recoil.js`), reaction (and blocking a blow), reload, switch, drop
  and pick-up speed, nerve under fire (how readily he flinches into a roll), hand-to-hand (how hard
  and how well he picks his move).
- **Contacts for the impact model**: `ai/melee.js` `IMPACTS` declares, as plain data, when and with
  what each strike, throw landing, knock-down, dropped weapon and lowered pack touches what
  (`{ t, part, material, target }`); `meleeDamage` is the one place the damage is computed.

### Parkour: over, up and down obstacles (ai/parkour.js, operator/rig.js)

The moves (`MOVES`): the step vault, the speed vault, the side vault, the jump climb, the mantle,
the drop (and the drop with a landing roll), the slide into cover. ai/parkour.js says which one gets
a man over what lies ahead (`probe`, `moveFor`: by the obstacle's height and thickness, his wounds,
his load, the weapon in his hands and his skill tree) and the root's path through it (`rootAt`: the
point the AI, the player's walk and the rig stage carry along). operator/rig.js bakes each move's
clip from key poses laid out in the obstacle's frame (`PK_KEYS`, `pkClip`), the root path taken off.

**The legs on the obstacle.** The poses key the hands (`lp` / `rp`) and the **feet** (`lf` / `rf`:
the ankles, in the obstacle's frame; the knee's direction `lk` / `rk`) on points, and the solver
(`solve` → `legIK`) puts each leg on its point with the sole level. So:
- the **step vault** steps up onto the top with the right foot (the left arm out), swings the left leg
  over it and down onto the far side, the right foot after;
- the **side vault** is a safety vault: the left hand and the right foot on the top, the left leg
  swung over between them;
- the **speed vault** plants the left hand and tucks both legs over the top on the right side, clear
  of it (the feet never touch it);
- the **jump climb** steps on the wall's face, the feet scramble on it while the arms pull, the right
  knee goes onto the edge, then both feet on the top; the **mantle** the same from a standstill;
- the **drops** lift the back foot off the edge before it goes forward over it; the **slide** keeps the
  tucked leg on the ground and the leading foot short of the cover.

The vaults' root paths hold the top's height while he is over it, so a foot put on the top is on it
whatever its height (the Obstacle slider's range, and what the AI's probe finds): the body rises and
falls with the root. Where one foot is on the floor and the other on the top at once (the step up,
the step down) the one off the top's usual height is off by a few centimetres at the slider's ends.

Tests: test/parkourObstacles.test.js plays every move over its obstacle at its lowest, usual and
highest height and samples the legs (the knees, ankles, mid-thighs and mid-shins with a leg's
thickness, the soles, toes and heels) and the seat against the box: none in it, a foot on the top
of the step and side vaults for a quarter of the clip, none on the speed vault's, the pelvis over the
top while he is over it, the climbs ending on the top; test/parkour.test.js (the moves chosen, the
root paths, the routes).

### Team tactics: formations, files, splitting, rooms, floors

`ai/tactics.js` measures the ground on the squad's grid (how wide it is, the rooms, junctions).
- **Formations** (the commander decides each change and signals it by hand): far from the
  threat in the open the team moves as one: two side by side, three in a wedge, four in a
  diamond (a square at a halt), more in a wedge; each man watches his sector (front, flanks,
  rear). Near the threat, or under fire, he signals bounding overwatch.
- **Narrow places**: they line up in file (also while bounding: each waits for the man ahead).
- **A T in a corridor**: the commander may split the team; the gunner becomes acting commander
  of the other half and takes the other branch; they join up at the objective (or on contact).
- **Into a room** they have not cleared: they stack up beside the door, one throws a
  **flashbang** in (it stuns whoever sees it and whites out your view), and they go in right
  after the bang.
- **Buildings**: to reach something on another floor they work their way up (or down) by the
  stairs, clearing each floor room by room ("Clear!", "floor 1 clear").
- **Stairs and hills**: going up or down stairs (or a steep climb) they use the stairs clips (knees
  high, leaning in; knees bent, eyes on the steps); down a steep hill outdoors they slide, seated,
  feet first. The guards too.

A **lookout** (`host.lookouts`: a raised place, such as a deck): before contact a rifleman climbs
it to look round, and on contact the gunner takes it as his overwatch when it sees the threat; he
stays up there while the team is within reach, and comes down by the stairs.

### River patrols: day trips, a patrol dog, a boat on patrol

The great forest's river (`?scenario=riverPatrol`: the Fantasy world's great forest at 07:45, the
sky's clock running a minute a second; `src/fantasyWorld.js` RIVER_PATROLS). The river runs west to
east between two banks of rainforest (the south bank its own strip of land down to the sea:
`models/fantasyIsland.js`); on its north bank the patrol base (`models/riverCamp.js`: two tents, the
fire, sandbags, a jetty, a footbridge on piles to the south bank).
- **A day trip** is a drawn patrol path (`ai/patrol.js`, back and forth) with two new stop options:
  `till8` holds the leader there till that time of day by the sky's clock (from when he gets there
  to the next time the clock shows it; got there late, more than LATE_H = 20 h short of the next
  one, it is only the stop’s pause; with the clock standing still, the pause), and `halt`: while he
  holds there the others take a ring of 4 m round him (its spots half a step off the way he came,
  each man the free one nearest him, so nobody walks through him), each facing out, every other
  one down on a knee (sentries). Alpha leaves the camp at 08:00, Bravo at 08:15 over the bridge; both go upstream
  on their own bank in file (a rifleman on point, the leader, the gunner, the rear guard, who faces
  back whenever the file stops), halt at their turn till 15:30 and come back to the camp, where the
  stop till 08:00 keeps them for the night. The patrol panel shows and edits both (pause, hold
  till, halt per waypoint).
- **Their bank**: a guard's route (`ai/enemies.js` findPath) crosses no running water whose
  current would sweep him off (`safeToWade`, sim/wading.js: a river is forded only where it is
  shallow and slow), no standing water deeper than `WADE_MAX` = 0.6 m (in a world without rivers),
  and pays for the water it does wade (2 + 10 per metre of depth on the cost of a step), so a team
  keeps to its bank; a waypoint's height is the ground's there (within 3 m). In a coarse place
  (0.5 m voxels) a voxel of ground up is a step, not a wall (`stepUp`), a diagonal step does not
  cut a trunk's corner (the corner checked over the higher of the two floors, so a route can still
  step down off a ledge or a perch: the phoenix's), and a stride takes him past an edge to the
  next point of his route. A leg that
  takes long (thick undergrowth, the bridge) is planned again, not skipped (a skipped one could
  leave the next across the river); a file on the narrow bridge passes its own waiting men.
- **The undergrowth**: they push through the rainforest's leaves and twigs (slowed, the rustle and
  the snaps heard: `sim/undergrowth.js`) and tread a trail in the grass (`sim/trails.js`); on
  contact the squad AI has them as anywhere (cover, bounding, the radio, a trail followed).
- **The patrol dog** (`models/dog.js` start `range`, handler 1: Alpha's leader): it ranges ahead of
  the point man (RANGE_AHEAD 5 m in front, quartering ±3 m, never more than 15 m from its handler,
  `sim/dogs.js`), nose down; when the file stops it sits by its handler. What it scents (downwind
  of you, far) or sees, it goes to and indicates, and its squad looks into it. Squads take no notice
  of a rabbit's thump or a snake's hiss (the host's `noises`).
- **The boat** (`sim/boatPatrol.js`; here a rowing boat (it turns on the spot in the narrow river), any rowing or motor boat with a route drawn, `lap`, and
  `crewMen`): a soldier at its oars or helm (seated, posed, held there: no guard or squad AI moves him)
  takes it from its berth at the jetty up the river to the turn and back down the other side,
  between `dayFrom` and `dayTo` (07:30-18:30), made fast at the jetty between rounds, lying to at
  the turn; under way he looks from bank to bank. Seeing you, he throttles back, lies to, takes up
  his rifle and fires while he sees you, and reports it on the radio ("Boat, contact, 23 metres
  south-west, on the south bank, holding on the water") to the squads of his side: each looks into
  it (or moves its threat there) and answers in turn. Out of sight for 12 s, he goes on.

### Ropes and cables: rappelling, fast-roping, the zipline

`ai/rope.js` (pure logic) takes a man down a rope or along a cable; while he is on it (`m.rope =
{ rope, s, phase, ... }`) it moves and poses him, and his squad AI (`host.ownMove`) and the guard
AI leave him alone. A rope is a plain object in `world.ropes`: `{ id, kind: 'fastrope' | 'zipline'
| 'rappel', top: [x, y, z], bottom: [x, y, z], owner?, attached? }`; its `top` may move every step
(a hovering helicopter writes it) and whoever is on it goes with it (an `attached` fast rope hangs
straight down from its top). `startRope(sim, m, rope)` puts a man on one (false if he cannot:
dead, both arms hit, or the rope taken too close to its top), `stepRopes(sim, dt)` moves everyone
on ropes (the simulation's step, after the squads).
- **Rappel**: at the edge he clips in and turns his back to the drop, sits back into the rope over
  the edge (`rappelStart`), bounds down the wall, feet on it, leaning back, the brake hand letting
  rope run in each swing out (`rappel`, at most 1.7 m a bound, the depth split into equal bounds:
  about 1 m/s, never over 3), stands up on the ground and unclips (`rappelEnd`), and the rifle
  comes back round off his back. A squad man whose way leads over a drop too deep to jump (a roof
  edge) goes down a rope there, or one lowered by a man who carries one (the rope drill below;
  the rope stays for the next man); the player with **Space** at such an edge rigs his own
  (`rappelFrom`).
- **Fast rope** (a helicopter's, or model `rope`'s gantry): he swings onto the rope, both hands on
  it and the rope clamped between his boots (`fastRope`), slides down braking with hands and feet
  (towards 4.5 m/s, slower with a heavy load, braking to land at 1.6 m/s), lands in a crouch and
  runs 3 m clear, each man a different way. Men on one rope keep 3.2 m apart, and nobody comes
  down onto a man who has not cleared the bottom.
- **Zipline** ("vaulting along a cable"): from the high end he hangs from a pulley on the cable
  (`zipline`) and runs down it with the slope (g sin θ less the pulley's friction and the air's
  drag; a gloved hand keeps him under 9 m/s), brakes in to the low end, lets go and drops to the
  ground. Too flat (or rising): hand over hand (`zipHand`).
- **Hit on the rope** (a wound: `sim/wounds.js`; a round the plate stops only rocks him): his
  hands open and he falls (`ropeFall`), landing through `sim/impact.js`; a rappeller keeps the guide
  hand on the rope and slides down it out of control. The weapon is slung all the way (its carry
  slot, `ai/weapons.js` `HANDLING`).
- **Placed ropes**: model `rope` (editor group *Cover & buildings*): a fast rope from a gantry, a
  zipline between a tall and a short pole (height, span, drop), or a rappel anchor at a roof edge
  (with or without a rappel tower of its own); the voxelizer puts its rope in `world.ropes`.
  `render/ropes.js` draws every rope and cable (and the pulleys); the figure draws the rope
  through his hands while rappelling or fast-roping (`operator/rig.js` `updateRope`).
- **Player**: Space at the top of a rope (a fast rope, a rappel anchor, a zipline's high end
  overhead) or at a drop too deep to jump: down it as the soldiers go (a stand-in rider in
  `world.ropeRiders`); hit on the rope, you fall.

#### The rope drill: overwatch on a descent, ropes as gear, the team rope-down

`ai/ropeTeam.js` (pure logic, stepped by each squad AI after its senses) is what the rest of a fire
team does round the man on the rope. A man it has (`m.ropeTask`: `watch`, `wait`, `rig`, `stack`,
`hold`) is not the squad AI's to move (`host.ownMove`); the squad gets him back when the drill ends.
- **Overwatch** (any descent: a helicopter's fast ropes, a gantry, a rappel off a roof): the first
  man down goes ~4.5 m off the rope's foot (5 m under a helicopter), drops to one knee facing out
  (`kneelAim`: his sector away from the rope), weapon up, scanning; a hostile the team has
  identified (`ai/perception.js` through the squad's senses) in his line of sight he fires on in
  bursts (`kneelShoot`), covering the man on the rope. Each man down after him joins and the
  sectors are split again (off a wall: an arc of ±72° away from it; in the open: the full circle);
  the men waiting their turn at the top kneel back from the edge, one behind the other, facing out
  over the drop and covering the ground below, and go as soon as the rope takes them (a
  helicopter's troops by its doors crouch in them, covering, as before). All down: the perimeter holds 2 s, then each man
  is on his way again.
- **Rope as gear**: a man carries rope coils (`m.ropes`; the squad model's **Rope coils carried**,
  one a man, the riflemen first; default 2). At a drop too deep to jump (`host.rappel` →
  `lowerRope`) he uses a rope already there (queueing for it), or with a coil kneels at the edge and
  ties it off round something solid (a parapet, a post; else round the edge itself: `anchorRope`),
  stands and throws it down (`throwRope`; "Rope!"), and goes down it; without one he calls the
  nearest man who has one ("rope up here") and waits while he lowers it. Nobody in the team has a
  rope: not that way (`'cannot'`: the squad drops it and looks for another). `host.autoRig`: men
  with no coils listed rig as many as they need (the old behaviour).
- **Team rope-down**: up on a roof or a cliff with the objective (their goal, the threat, what they
  investigate) more than 2.2 m below and an edge towards it within 22 m, with two or more ropes in
  the team, the leader takes them down together (the squad model's **Team rope-down**). He signals
  it ("rope up, on my mark": a hand signal, and on the radio unless they keep radio silence); each
  man with a rope goes to his own spot along the edge, 1.7 m apart, anchors and drops his rope and
  kneels there ready (a man without one waits behind the nearest rope). Set, one throws a flashbang
  down onto the landing area (the room-breach flashbang: whoever is below with it in view is
  blinded and deafened for a few seconds); on the bang ("Go, go, go!") they all go over at once, a
  quick assault rappel (`rappelQuick`: a short sit-back, 3.2 m bounds, ~2.8 m/s), land, take
  kneeling cover round the foot of the ropes, and the squad carries on from down there (the grid
  rebuilt on the new level; they do not rope down from that level again).

### Window entry, a blocked way, laser marks and flares

(PLAN3 CA.) Try it: `?scenario=windowEntry` (dusk, glass breakers) and `?scenario=windowEntryNight`
(no breakers: the swing in; flares).

- **In through the windows off the roof** (ai/windowEntry.js over ai/ropeTeam.js and ai/rope.js;
  models/officeShell.js): each man with a rope goes to the edge over his window, ties off, throws it
  down; they go over together and hang braced beside the panes; each sets a glass breaker and on
  "Go!" the panes shatter at once and they go in; or (the squad's Window entry "swing", or no
  breakers) each swings out from the wall and comes back in through the pane feet first. Inside each
  takes his side of the window and the leader calls the room clear. Clips: rappelHold, placeBreaker,
  windowSwing (operator/rig.js).
- **"This way is blocked"** (ai/blockedWay.js): a locked door, rubble or an obstacle, fire, a drop
  without a rope, deep water, wire: called on the radio or shouted; the mark closes the squad's grid
  there for a time and the teams that hear it reroute. A man whose route took deep water knowingly
  goes in (ditching gear, or gearing up first).
- **Laser marking** (ai/laserMark.js, in ai/fireSupport.js; drawn by render/soldierFx.js): the beam
  and its dot, the call with grid and description, the strike on the dot (a tank's and a sniper's
  fire follow it), a moving target followed; off when the marker is hit or loses sight.
- **The flare gun** (sim/signalFlares.js): red and green signal stars and illumination flares: the
  rise, the parachute, the drift, the light for the AI's eyes (`w.flareBeams`); one that lands
  burning sets fire to what it lands on; friends come, enemies look.

### The retreat: peeling back, the wounded, a wire on the door

`ai/retreat.js` is one of the leader's strategies (`ai/strategy.js`: suppress and flank,
envelop, bound, defend, withdraw, **retreat**). There is no button for it: the squad decides,
signals and reports by itself (`ai/retreatRadio.js`); once begun it is seen through.
- **Deciding**: the leader weighs, in order, and logs the first reason that holds with its facts
  (`sq.retreatWhy`, `sq.retreatLog`: `retreat:decide:<why> · <men standing, enemy strength,
  under fire, ammunition>`): *ordered*; *the commander is down*; *heavy casualties* (men down and
  an enemy as strong as the men standing); *outgunned* (enemy strength, a man 1, a vehicle 4, a
  helicopter 6, the dragon 8, twice theirs with heavy weapons among them, or three times theirs);
  *flanked* (enemies seen well off the line to the threat); *pinned down* (two or more men hit or
  with rounds cracking past, `m.shotAt`); *low on ammunition*. Plain numbers, two to one, still
  mean the older team-by-team withdraw.
- **The word in the squad**: the leader shouts "Fall back! Fall back to the rally point!" and
  gives the hand signal (clip *signalFallBack*: arm up, circling, swept to the rear; repeated while
  anyone lacks the word). A man **hears** the shout if it carries over the din (~40 dB quiet, ~65
  dB in the fight: some 10 m) less the walls between (`perception.js wallLoss`); he **sees** the
  signal when he looks over (every second or two) and has the leader in sight, within what the
  weather and the dark allow; otherwise the next man who has it **relays** it ("Rifleman two, fall
  back, pass it on!", or the signal), a second or so later. Under radio silence there is no shout,
  only signals. A man who has nothing but sees his mates pull back follows; one alone goes after a
  while. Each man **acknowledges** ("Falling back!", or a thumbs-up under silence) after his
  reaction time, and **no man peels back before he has the word**
  (`sq.strategy.word.men`: how, from whom, when, acknowledged).
- **Calling it in**: once the squad has it, the radio man calls all friendly stations (the retreat
  breaks radio silence): position (grid), why, the enemy's strength and kind and where, the rally
  point. Only teams on the same side hear it (`host.side`, else the men's `m.side`, else all one
  side; the lead's orders, reports and backup calls also go to friendly teams only). Each answers in
  turn and acts: a team **within 50 m** moves up to an overwatch beside them, towards the threat,
  and puts suppressive fire on it (`sq.supporting`); one **in contact beside them, facing the same
  way**, its flank open now, falls back too ("our flank is exposed"); one **already falling back**
  says so; one **further off** acknowledges, holds and notes the rally point. Voices go out as
  radio events (`audio/radio.js` speaks them), the lines over the men's heads (`m.signal`).
- **Rally point**: a param, else where they started (if that is behind them), else ~20 m back
  out of the enemy's sight; each man has a slot there.
- **Peeling back** (bounding overwatch backwards): one man at a time, the one nearest the enemy
  first, goes to the next cover behind the rearmost man ("Moving!" / "Covering!" / "Set!"), the
  others firing at what they see; a short bound he backs off with his weapon up (clip
  *aimWalkBack*), a long one he turns and runs. A man moves only while another covers.
- **A man down**: carried or left behind, by the param or (auto) by the best carrier's
  experience, how close the enemy is, whether he can still fight, how badly hurt he is and how
  many are left. **Carried**: the carrier runs to him, slings his weapon, takes his pack off (the
  staged pack drop), lifts him into a fireman's carry (*liftCasualty* / *lifted*), walks him back
  slowly, unable to shoot (*fireCarry* / *carried*), puts him down at the rally point
  (*putDownCasualty* / *setDown*) and takes his weapon up again. **Left behind**: he stays where
  he lies and, if he still can, gives covering fire, prone, his aim the worse for his wounds,
  for as long as he has rounds.
- **The tripwire**: the last man back through a doorway (a gap in a wall on his way, room on
  both sides) stops, kneels and strings a wire across it at ankle height with a charge on the
  jamb (*setTripwire*), then moves on. An enemy whose feet cross it sets it off: the blast
  (`sim/explosions.js`), its shockwave (`sim/impact.js`), fragments into you. The squad's own men
  step over it. It is drawn (the charge, the wire) until it goes off.

Squad model params: *Strategy on contact* (auto: the squad decides; retreat: forced, back at once;
no retreat: never),
*Rally point offset X/Z*, *A man down in a retreat* (auto, carry, leave), *tripwire*. In code:
`host.retreat = { order, auto, rally, casualties, tripwire, wires, dropPack }`, or
`orderRetreat(sq, rally, why)` at any time; `host.din(p)` (dB) for the noise a shout must carry over. The rig's *Casualty* acts show the carry (both men) and
the wire.

**Hosted**: `scripts/build-rig-artifact.mjs` builds the editor as one file (the rig and the camp
inside it), to host anywhere.

## Wire on walls

(Wire cutters: a squad with no way round wire, its route finding none, sends the man with the
cutters, the leader's or the engineer's kit, to the wire where the way meets it; six seconds of
snipping and a 1.4 m gap is cut (sim/wire.js cutWire), the grid built again, the men sent on
through it: ai/wireCut.js. The AI does not vault a wired wall on the fly either.)

A wall can carry barbed or razor wire along its top (its `topping`; the military camp's blast walls
have barbed wire: sim/wire.js, drawn by render/wire.js). The agents do not vault it or climb over it:
their parkour finds no top to stand on where it runs and no move across it, so they go round by a
gate or a gap. You can get over it, slowly, snagged and cut.

## The city's life: residents and traffic

A city place with a layout (src/city/layout.js: its roads, blocks, buildings and their units)
lives (`cityLife(sim, layout, { residents, cars, seed, origin })`, src/city/life.js; a scene's or
a place's `city: { layout, residents, cars, seed }` starts it, sim/createSimulation.js; it steps
in sim/simulation.js while `world.city` is there):

- **Residents** (civilians, side *neutral*: nobody's enemy): a home (a flat, a house: a bed in
  it), most adults a job (an office desk, a shop counter, a classroom, a ward, the police, the
  fire station), the children their school, some a car parked near home. Each day a plan by the
  world's clock and date (sim.weather's time and day; the day of the week from the date): up,
  cooking and breakfast, to work, the desk, lunch (at the desk or in a café), the shop or the
  park on the way home, cooking and dinner, the TV or a book, bed. Shifts: the hospital's and the
  police's early, late and night (22:00–06:00, then sleeping by day); the fire station's 24
  hours every third day, asleep in its dormitory. The retired and those without work: the park,
  the shops, a café, a nap. The weekend: up late, the shops, the park.
- **Ways**: inside, from the spot through the rooms' doors and down the dog-leg stairs of the
  building's core (src/city/indoor.js: the building's floor plan, src/city/plan.js, as a graph of
  rooms and doors), out of its door, along the pavements (a graph of the walking lines down each
  side of each road, joined round the corners and over the crossings: src/city/streets.js), in
  at the other door and up to the desk; by car when it is far and the car near. Clips: walk,
  stairsUp/Down, run, sitChair (tables, sofas, a café), deskSit, *sleep* (in bed: a new clip),
  idle (a counter, a stove, a ward), carDrive. The spots are worked out from the room's rectangle
  (src/city/indoor.js `spotIn`); at rest a resident goes from there onto the nearest free seat or
  bed body within ~3 m (src/city/life.js `onFurniture`, `world.seats`, `world.beds`: in the
  interior you are in, where the furniture is bodies: [Furniture as bodies](physics-and-sound.md#furniture-as-bodies-simfurniturejs-plan2-k)),
  sitting on it or lying along it; with none there he stands about.
- **Traffic** (src/city/traffic.js): cars on the road graph's lanes, keeping right; their speed
  by the intelligent driver model (to the road's speed; braking for the car in front with a gap
  of 2.5 m + 1.3 s, for a red or amber light at the stop line, to give way, for people on a
  crossing it turns across, at the end of the way); junctions of four roads or with an avenue
  have lights (two phases, 24 s green, 3 s amber, 2 s all red; offsets along the grid), a T of
  streets a give-way (the stem waits for the through road and for a clear junction); a car does
  not drive into a junction it cannot leave. The inner lane to turn left, the outer to turn
  right. Kerb bays along the streets and the car parks' bays: out when the lane is clear behind,
  in at the end of the way. Buses round a loop with stops (20 s at each, every ~180 m; two lines
  in the Port city's city, 822 and 548 m round). Ambient cars drive from bay to bay.
- **By bus** (src/city/life.js `byBus`, `BUS`; traffic.js `busEta`, `busAtStop`): a resident
  without a car to take who goes 140 m or more takes a bus when it gets him there sooner than his
  feet would, his liking for it counted (the old more, the children too, everyone in the rain):
  from the stop within 170 m of where he is to the one within 170 m of where he goes, on the same
  line, the bus's real time to his stop counted as his wait. His trip's legs: the walk to the stop,
  the bus, the walk from the stop. At the stop he stands about by its post (a little apart from
  the others, facing the road; near you a person of the world); when his bus stands at the stop
  with a seat free (60 aboard at most) he gets on and is aboard (where the bus is, out of sight:
  its passengers' heads at its windows, render/cityLife.js), off when it stands at his stop, and
  on with his trip. No bus in 25 min: he walks. Riders do not flee (on, away) and a trip given up
  takes them off the bus. The stops drawn as a post with its sign. In the Port city's city ~40–50
  rides in a weekday morning's two hours (test/cityLife.test.js).
- **Crossings**: people step onto a lit crossing only in their walk phase (the cars across held;
  not in its last 5 s), onto a zebra when no car is within 3 s of it or in the junction; the cars
  turning across a crossing in use wait for them.
- **Danger**: a fire (an ignition, the burning voxels found a slice of the solids a step, heat and
  smoke where a near resident is), an explosion, gunfire (its noise): those within its reach
  (35, 90, 110 m) run (3.3 m/s) out of their building and along a *flee field* (one Dijkstra per
  danger: from every pavement point the way to the nearest point far enough away) to safety,
  wait there a quarter of an hour or more, and do not go back while it lasts (45 min). The first
  calls the fire brigade or the police (`world.events`: `{ type: 'call', service }`); a fire
  engine or a police car comes from its station through the traffic, lights flashing, through
  red lights, stays a quarter of an hour, goes back.
- **Level of detail**: every resident's place is a function of the clock (his activity's spot,
  or s along his way at his pace: no pathfinding, no physics); the nearest out of doors (within
  80 m of the player, or of the camera when nobody walks; a difference in height counting double;
  at most 32: `LIFE` in src/city/life.js) are also people of the world (`world.enemies` records,
  `civilian`, drawn by render/enemies.js in their clothes' colours, hurt like anyone), who wait
  at the crossings and open the doors they pass. Switching keeps s (near → far: the way's clock
  start set back so the clock gives the same s). The nearest cars (within 70 m, at most 4, the
  clock at real time) are the world's cars (sim/cars.js dynamics, ai/carDriver.js at the wheel
  along the lane's points, its speed the lane model's); the rest move on their lanes. The far
  ones are drawn as instances (render/cityLife.js), the lights too: the far people as the
  instanced low-poly human in their clothes, walking in its vertex shader (render/crowdFigures.js:
  [Performance and rendering](performance-and-rendering.md#many-people-full-figures-within-a-budget-the-far-crowd-instanced)).
- **Inside a building** (the Port city, src/portCity.js: its buildings shells in the city's place,
  each one's inside a place of its own, `city-<id>`): the city's place starts its life (its `city`,
  kept going while you are elsewhere: `persist`); the people at home or at work stay with their
  units, by their plans. Go in by a building's door and the same city goes on, its people in that
  building (that band of floors) the world's, in the interior's frame (`cityInterior(sim, zoneKey)`
  in src/city/life.js, called by sim/createSimulation.js); back out, the city's place again.
- **Clock**: the world's sky clock when it runs (a jump of it puts everyone where their plan has
  them); else the city's own from the world's time of day, at real time (`timeSpeed` to change).
- **Cost** (node, test/cityLife.test.js: 400 residents, 122 cars, the player in the middle of a
  300 m city, 07:54 on a Tuesday): ~0.3 ms a step for the residents and the lane traffic, ~0.7 ms
  for each car under the world's dynamics (4 at most: ~3–6 ms in all with them); at ×60 time
  ~0.9 ms mean. In the Port city's place (300 × 300 m at 1 m voxels, 300 residents, 92 cars) the
  city's part of a step ~1.1 ms mean at real time (11:00), ~2.3 ms mean at ×60 through the morning rush
  (the place itself ~60–140 ms a step at dt 0.2 on a loaded machine).

## The city's police and riots

The city's police and its crime (src/city/police.js) and its riots (src/city/riot.js) go on in
the city's step (src/city/life.js advanceCity), on its streets and in its traffic. Their people
on foot who are not residents (the officers out of their cars, a riot's crowd, the riot police,
a shopkeeper) are agents of src/city/crowd.js: they walk to their goals on the street level by
the city's clock, straight when nothing is in the way, else round it (`pathFor`: a building
between him and the goal, its footprint on a grid of a metre a cell, a little wider, checked along
the line, sends him along the pavements from the nearest point of one he can walk to straight,
over the crossings, to the one by the goal, the corners cut where the line is clear; planned
again when the goal moves 2 m; test/crowdPaths.test.js). They go **round each other and round the cars standing still** (crowd.js `AVOID`: each a disc of 0.3 m, each parked or stopped car a box of its length and width 0.3 m wider): a car's box across his way within 3.2 m sends him to the nearer of its corners as he sees them (the shorter way round), and on; the others within 2.2 m are velocity obstacles (the time to the closest approach from both velocities: the sooner and closer, the harder he steers off; head on, all to the same side), slower when one stands close in his way; a car whose box holds his goal (his patrol car's door, the van) is not in his way. After everyone has moved, `avoidCrowd` (life.js advanceCity) undoes what still overlaps: two closer than 0.6 m pushed apart, half each (one down, held, dead or in the shield line pushed by nobody), a man inside a car out by its nearest side, never into a building. Near a shared goal and no nearer for 1.6 s with someone at it: there. Getting no nearer his goal for 4 s (a patrol car at the kerb by a narrow pavement, both ways round it into a building), he goes through the others and the cars for 4 s. Only at a walk's step of the clock (at most 1.6 m a step); with the clock running fast they go as before. A step of 20 agents ~0.05 ms (test/crowdAvoid.test.js). The nearest to the player (within 70 m, at most 24) are people of the
world (`world.enemies` records in their outfits: operator/rig.js `police`, `riotPolice` with its
helmet, visor and shield, `rioter` with his hood and scarf), the rest are drawn as instances.

- **Patrols**: police cars (white, a blue band along each side, a light bar: dark on patrol,
  flashing blue on a call, red and blue with the siren) out of the police station, two officers
  each, round a loop of the roads of their beat (six sectors round the city's middle, three
  junctions of each: src/city/traffic.js `patrolLoop`; a bus's loop the same way). They are part
  of the traffic: on their lanes far off, the world's car dynamics near the player. Two by day,
  four from 20:00 to 06:00 (`POLICE.patrols`); at 06:00, 14:00 and 22:00 each comes in to the
  station and goes out again with a new crew (`shiftChange`).
- **Crime**: 3% of the adults are felons, each with a 2% chance an hour of a felony suited to
  the hour (`commitCrime(city, r, kind)` does one at once): a **burglary** (a flat within 400 m
  whose people are all out, by day, or all asleep, at night: he walks there, forces its door,
  the world's door opened and `forced` when it is there, takes a few things, the unit marked
  `burgled`: `burglary`), a **car stolen** (at night: a parked car driven off to a bay across the
  city, he at its wheel: near you the car is under the world's dynamics and he is its driver,
  seated in it, a person of the world (traffic.js `setDriver`, a stolen car first among those the
  dynamics take); further off he is in its instanced box; at the bay he gets out and goes on to
  what his day has him doing, from there), a **robbery** or an **assault** (out to a busy pavement by a shop, someone passing
  within 6 m: the victim stands there shaken, the robber runs off along the pavements).
- **Calls** (`policeCall`): a witness out of doors near it (at once), the victim (a minute on),
  the household coming home to the burgled flat, the owner finding the bay empty. In
  `world.events`: `{ type: 'call', service: 'police', crime, at, suspect }` and `callPolice`.
  The residents' own calls (gunfire, an explosion: life.js `alarm`) go the same way.
- **Dispatch**: the nearest free patrol car (none out: one from the station) drives there with
  lights and siren, at 1.25× the road's speed, through red lights; the cars ahead of it on its
  road slow, pull over to the kerb and wait (traffic.js `yieldTo`, `aside`) while it goes by
  them; at the scene it stops at the kerb (the traffic passes it). The siren is heard
  (audio/sound.js, the alarms' siren: walk/walk.js gives it the city's cars on a call).
- **A stolen car chased on the road** (src/city/pursuit.js): a car theft called in while the thief
  still drives it sends the patrol car after the car itself (`startPursuit`), its way planned again
  to the stolen car's lane every 1.5 s; the thief flees (`flee`: through red lights, 1.15× the
  road's speed, pulling over for nobody, by the cars pulled over), the patrol car is the quicker
  (1.25×) and keeps close behind it (traffic.js `pursuing`: a gap of 1 m + 0.35 s). A second free
  patrol car goes to a point of its way ahead that it can reach 4 s first and stops across the road
  (`city.blocks`: every lane of that side held; planned again further on if he gets past it first).
  It ends **boxed in** (stopped, the patrol car within 12 m behind, or the roadblock within 16 m
  ahead), by the **PIT** (close behind it on a straight, both between 4 and 24 m/s, for 2 s, once
  the chase has gone on 12 s: it spins half round to a stop; under the world's dynamics a yaw kick
  and a slide), or **parked** where he was going. Then the thief gets out and the officers' chase on
  foot and arrest go as for any suspect; the stolen car is left where it stopped (towed after a
  quarter of an hour). Lost: over 350 m off for 90 s, or 15 minutes. Events `pursuit`, `roadblock`,
  `boxedIn`, `pit`, `pursuitEnd`, `pursuitLost` (test/cityPursuit.test.js: called in, closed on
  from 73 m, boxed in after 45 s, the thief run down and arrested; the PIT on a straight).
- **On the scene**: the officers get out; one walks to the caller (who stands for it, out of
  doors; indoors, at his building's door) and questions him (40 s), the other searches the
  pavements within 30 m of the scene (after a robbery or an assault, once the victim has said
  which way he ran: round where he went). An officer who sees the suspect out of doors within
  28 m starts a **chase on foot** (both of them, at 4.4 m/s; he runs along the pavements at
  3.3): caught, he gives up (65%) or **resists** (near the player: a hip throw, ai/melee.js;
  far: a struggle of a few seconds, and one in ten breaks free) and is **arrested** (`arrest`),
  his hands bound, walked to the car and driven to the station: the **cells** for 12 hours, then
  let go. Lost (out of sight, 60 m off, 25 s), or nobody seen in two and a half minutes: the
  **report** by the car on the radio (`report`), then back on patrol.
- **The player's crimes**: a shot fired (the residents hear it: the call's suspect `player`), a
  car taken that is not his, a door blown or forced (`breach`, `doorBroken`), a blow at a
  resident or an officer (their records hurt with him close by). The officers chase him while
  they see him; caught: `{ type: 'arrest', suspect: 'player' }`.
- **A resident the police have hold of** (`r.ctl`: questioned, a victim, arrested, in the cells)
  is off his plan; life.js `holdResident` / `releaseResident`.

**Riots** (`startRiot(sim, { at, size })`; a story's action `{ riot: { size } }`; `?riot=60`):

- **The crowd as a group**: its centre on the nearest avenue's axis (its straight run through
  the junctions), each rioter a slot round it (along and across, on the road and its pavements)
  that he walks to; its will (`morale`) against each one's boldness. Cheap at any size.
- **Gathering** (a minute): they come in along the avenue from both ways (`riotStarted` at
  once). The residents out of doors within 70 m go in (home if it is within 150 m, else the
  nearest shop; those within 25 m run), the shops within 50 m close (`unit.shut`; riot.js
  `shutShop`, `city.shutters`: a roller shutter 7 m across its front, 3.2 m high, comes down in 8 s
  of the clock, its slats and its box over the front drawn by render/cityLife.js; a shop smashed
  has its shutter forced: half up, bent out at the foot; up again half an hour after the riot is
  over, the shop open), a shopkeeper stands at the nearest one's door. After 45 s someone at a window calls it
  in (`callPolice`, crime `riot`): the riot police are sent (two to four vans of four, by its size).
- **Marching**: along the avenue at 0.7 m/s, chanting (a noise every 4 s), turning back at the
  end of its run, stopping short of the police; every ~15 s something: a shop window smashed
  (the shop's glass voxels by its door knocked out in a world that has them, their sound:
  sim/impact.js; `shopSmashed`), a smashed shop looted (three of them in at its door:
  `shopLooted`, `unit.looted`), a parked car set on fire (burnt black; a 1.2 MW fire of the
  world's for a quarter of an hour: sim.addTorch, its flames and smoke; `carBurning`; the
  `fire` event calls the fire brigade), a bin set on fire.
- **The police line**: the vans stop ~50 m ahead of the crowd, the riot police form a line of
  shields across the avenue and its pavements (`policeLine`), advance at 0.45 m/s to 9 m from
  the crowd's front and hold; the bold rioters come to the front and throw stones and bottles
  (near the player a stone of the world's, sim.throwStone; a hit mostly on a shield; a hurt
  officer goes back to his van; now and then a petrol bomb's fire); tear gas into the crowd
  every 25 s (a canister of sim/gas.js where the world has its air; a cloud the crowd feels
  either way: `tearGas`); every 15 s a snatch of one who came too close (`arrest`, `rioter`).
- **Dispersal**: the gas, the line close, each arrest and the time wear the crowd's will down;
  one by one they run off along the avenue and are gone; at a fifth left it is over
  (`riotDispersed`), the police back into their vans and to the station.
- **The player in it** (the flags a story's replies set, which the riot hears): `joinedRiot`
  (close to the line, he is snatched too: `arrest`, suspect `player`), `helpedPolice` (a rioter
  he knocks down is arrested), `guardShop` (the shopkeeper's shop is not smashed or looted
  while he is by its door).
- **Riot gear for you** (riot.js `riotKitNear`, `riotGearHit`; walk/walk.js): <kbd>E</kbd> within
  5 m of a riot police van stopped in the street (or at the police station's door) takes a shield
  and a helmet (E there again: back). In view: the shield's clear polycarbonate low on your left
  with its POLICE band (knocked back when hit), the helmet's rim over your brow and its visor's
  faint tint; from behind your shoulder (H) you wear the riot police's outfit. With the police
  (the story's `helpedPolice`, or in their gear) and within 28 m of a bold rioter at the line, a
  stone or a bottle comes at you now and then (a stone of the world's that flies; half of them land
  on you: `world.playerHits`, weapon `stone` or `bottle`, a bruise or a cut: 0.3 and 0.4 of a round's
  harm). The shield takes what comes from within 60° of where you face (stones, bottles, a fist,
  a knife: no harm, its knock heard), the helmet a blunt blow to the head (a quarter of it).

**The story** “Riots in the streets” (src/story/examples.js `riotStory`, in the Story mode's
default library beside “The castle gate”): its first choice loads the city (`portCity`, place
`city`) and starts a riot of 60 near you (the runner's `riot` hook: main.js starts it once the
city is there). Three conversations open anytime in the city: a rioter (join them), a riot
officer (help them, or leave), the shopkeeper (stand by him, or not); or slip away to the
highway. Its endings: a night in the cells, got away with it, order restored, the shop still
stands, looted anyway, out of it.

**Cost** (node, test/riots.test.js; 400 residents, 120 cars, the player by the avenue; real time,
1/30 s steps; a loaded machine). These are the **city's own step** (src/city/life.js advanceCity:
the residents, the lane traffic, the police and the riot), not the world's whole step: life only
0.54 ms mean (0.40 median), with the police 0.52 ms (0.44), with a riot of 80 in its confrontation
(the police line, 16 riot police, 24 agents and 32 residents people of the world) 0.81 ms mean
(0.67 median, 1.59 p95), the police and the riot ~0.2 ms of it. The 4 cars under the world's
dynamics near the player (sim/cars.js, not the city's) ~10-12 ms more on that machine. The whole
step of the city scene (`?scenario=city`: the heat, the air, the people of the world, the cars, and
the city's step above) is far more: 67–78 ms a step measured in node, almost all of it the world's
own, not the riot's (listed in [Performance and rendering: known limits](performance-and-rendering.md#step-and-frame-times)).

## Voyages: crews ashore

A voyage's crew (src/voyage/ashore.js; the boat and its route in [Vehicles](vehicles.md#boats-on-voyages))
are people of the place they are in: `world.enemies` records, civilians (side `neutral`, nobody's
enemy), each with his own looks and clothes, drawn as full figures close up. The guard AI leaves
them (`actTask: 'voyage'`); they walk the voxels by the guards' paths (ai/enemies.js `path`, `move`:
the floors, the steps, round what is hot; a search kept to what the walk needs, straight on for a
step where the grid shows no way), sit on the world's chairs (sim/acts.js `sit`, `stand`), and
walk round furniture rather than shoving it (`careful`: sim/furniture.js).

At each stop (`ashore`: `camp`, `tavern` or `auto`: what is there, the time of day, a crew of
soldiers camps, each second visit the other):

- **Landing**: one by one out of the boat (0.6 s apart), climbing out with a clip (operator/rig.js's
  parkour clips at the pace of the move: `climbClip`): up onto a stage or a pier over 0.6 m a
  `mantle` (pulled up on his hands, most of the height first, then over the edge), a step over the
  gunwale (`vaultStep`) onto a beach; then up to where they gather.
- **Camp** (a `campSite`: a pit of logs on kindling in a ring of stones, where the tent goes, the
  bedrolls, where wood lies about): one pitches the tent, one gathers wood (two armfuls, picked up
  and carried to the pit) and lights the fire (`sim.ignite` in the kindling: real fire, it burns as
  the logs do), one lays the bedrolls and, once it burns, cooks (crouched at it, the pot on its
  tripod); they sit round it on its windward side (the smoke drifts the other way; a man in its
  smoke moves round), eat, talk, and at night (21:00–06:00 by the sky's clock) sleep in their
  bedrolls. Leaving, one douses it — a bucket every couple of seconds poured on what burns,
  smoulders or is hot in the pit (`pour`: sim.douse on each, its surface cooled) until nothing does —
  another strikes the tent and rolls the bedrolls; then to the boat.
- **Tavern** (a `tavern`: The Anchor in the Fantasy world's village): the skipper stands at the bar
  with a mug (`drinkBar`) and talks with the keeper, who answers (`talk`; between times he wipes his
  counter, `wipeBar`); the others sit at a free chair (`eatSit`, `drinkSit`, `talkSit`); two locals
  sit at the tables. **In their hands** (`handPropOf`, drawn by render/enemies.js `drawHandProps`:
  at the figure's hand bones, or where the stand-in's hands are for the clip) a pewter mug drinking
  and at the bar, a wooden plate (and the mug) eating; at the fire a plate. What is said goes to the
  event log (`say`: who, the line) and into **a conversation of the story's dialogue system**
  (`openChat`: story/dialogue.js `newConversation`/`addLine`, a chain of lines, each on to the next,
  its speaker on each; the bar's, the table's, the fire's; the last few on `world.voyageChats`):
  standing by them (within 6 m, 1.2 s still) you hear it in the dialogue box, line by line
  (src/ship/yardTalk.js `chatNear`), and may walk on, or **speak to them**.
- **Answering the crews** (src/voyage/crewTalk.js): <kbd>E</kbd> by one of a crew (ashore, or in
  their boat at a stop, from the stage or the beach within 4.5 m), or *Speak to them* in the box
  while you overhear them, opens a conversation of the dialogue system made for him from where the
  voyage is (`crewConversation`, id `crew-<voyage id>`): where they are bound, when they sail, any
  news (the berth taken, the alarm); the **skipper's orders** (sail now: the stay cut short, they
  muster and go; stay a while, a round on you, 2 gold: a minute longer; aboard: wait for me, half a
  minute, or cast off now), a hand sends you to the skipper; **provisions** bought (2 gold, the item
  `provisions`, once); **your passage** to the next stop (3 gold, the flag `passage`): the boat waits
  at the stop after boarding till you sit in it (walk/boatRow.js, a seat with you in it) or two
  minutes go by, and lands you there (`passengerLanded`). A reply's order is its `crew` field
  (story/dialogue.js), carried out through the story runner's `crewReply` hook (main.js:
  `applyCrewReply`), so a Story's own conversation with a crew (its `with` the voyage's name; open
  where the story has it, used before this one) may carry the same orders; the replies are
  `said` events for the story's conditions. test/voyageTalk.test.js.
- **A second house**: the old island has a restaurant over its beach (The Gull's Rest: a `tavern`
  with three tables and two locals); the island's stops know it (`tavern`), so a crew there on
  `auto` eats there by day and camps at night.
- **Back**: they gather side by side at the landing (within reach of their spot: the boat run up on
  a beach has voxels now and may be in the way of one), climb down into the boat one by one (a
  `dropDown` off a stage, a `vaultStep` over the gunwale from a beach; then their seats:
  sim/boatCrew.js poses them) and the boat leaves.

Threats: heat and flames where a man is hurt him and can set him alight; the hazard the guards'
paths avoid (heat, smoke, flames, gas) over his threshold sends him off to a cooler spot and the
crew back to the boat (`V.alarm`); so do a blast, a shot or a fight within earshot, and the dragon
awake within 22 m (or hunting within 45). They leave at once (the fire left as it is). The dragons
hunt them as they hunt guards.

Clips (operator/rig.js, unarmed): `eatSit`, `drinkSit`, `talkSit` (at a table), `drinkBar`, `talk`,
`wipeBar` (standing), `sitGround`, `eatGround` (on the ground at the fire), `warmHands` (crouched at
it, stirring the pot), `kneelWork` (pegging the tent, laying a bedroll, the fire lit or doused).

Off stage (the stop's place not the one running) the stay is a clock (`abstractAshore`): the tent
up and the fire lit a minute in, the meal, out when they muster. Made the place that runs mid-stay,
each man is put where his task has him (round the fire, in his bedroll, at the bar, at a table) and
the pit's fire set burning or out as the camp has it (`placeAshore`).

### Their clothes: seamen and villagers of the age

Nobody of the 1780s' sea wears the soldier's kit. The people who are no soldiers are drawn on
**the bare body** (render/bareFigure.js: operator/rig.js `loadSailorAssets`, the sculpt without
the soldier's ear defenders, glasses and neck scarf, his own ears and eyes; the frigate's crew's
body, [Vehicles: the frigate's crew](vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)),
`stripKit` hiding the rest of the soldier's kit (armour, the knife's sheath on his thigh, the
flash-bang on his belt, the headset's microphone). A voyage's people are `world.enemies` records
with `body: 'bare'` (render/enemies.js draws them on it; until its assets have loaded they wait as
the far crowd's low-poly figure) and carry no kit (src/voyage/ashore.js `CREW_KIT`: no weapon,
armour, helmet, pack, radio or knife). The outfits (operator/rig.js `setOutfit`, a few simple
pieces over the body, no cloth):

| who | outfit | what he wears |
|---|---|---|
| the voyages' crews (src/voyage/voyages.js), the boats' boatmen (render/boatCrew.js) | `sailor` (src/voyage/dress.js `seamanOutfit(seed)`: the seed picks among the usual ones) | a shirt plain or striped, knee breeches, a kerchief, a knitted cap, a tarred hat or nothing |
| a tavern's keeper and locals (src/voyage/ashore.js `PERIOD`) | `period` | the keeper a shirt, a waistcoat and a long apron over breeches; the men a waistcoat and breeches, stockings and buckled shoes, a felt hat; the women a long skirt and a shawl over the shoulders, a linen cap |
| the shipwrights (src/ship/shipyard.js) | `sailor` with an `apron` or a `coat` | the seaman's shirt and breeches under a leather apron, a knitted cap or a tarred hat; the master a plain coat; the ship's captain a blue coat with gold facings and a cocked hat |
| the intro movie's passengers (src/intro/introScript.js `CAST`) | `gentleman` | a coat with skirts to the knee and turned-back cuffs, a waistcoat, a white stock, knee breeches, white stockings, buckled shoes; a tricorne, a round hat or none |

A seaman's or a villager's clothes are his own (a pooled figure, given to the next one, builds the
next one's: `setOutfit` keys them by what they are). The soldiers of a squad in a boat are still
the soldier's figure, and you the firefighter's (after the intro movie's hand-over too: the
townsman is the film's figure, not the walk-through's).

Not done ([known limits](#known-limits)): **not yet seen in the browser** (the
node test, test/voyages.test.js *dressed for the age*, checks the outfits and that no soldier's kit
is given); the clothes are a few rigid pieces over the body, not cloth; the seaman's body is
sculpted from the soldier's held-rifle pose (his hands keep the gloves' shape, drawn as skin; his
boots stay under the bare feet or shoes); no pirate dress (pirates wear the navy's outfit). The keeper's apron and a woman's long skirt are draped patterns (cloth that folds, not a board or a cone); the felt, round and tarred hats sit on the head.

### While the figures load: the stand-ins (render/crowdFigures.js)

The full figures are sculpted in workers when the first people come near (render/enemies.js
`useOperator`: `opLoading`, then `loadOperatorAssets`, the figures' shaders compiled ahead in
`warmUp`, then `op`; a crew's or the yard's people: render/frigateCrew.js `CrewDrawing.assets`,
`loadSailorAssets`). A failed load is said in the console and tried again 5 s later. Until they
are in, and beyond their distance, people are the **instanced stand-in**, one draw for all of them
(~1000 triangles each): a turned torso with rounded shoulders, hips, a head with its jaw, nose, ears
and dark eyes, mitten hands with a thumb, shoes; in the outfit's colours (`figureLook`): the
coat or shirt, the breeches or trousers, the calves (trousers, white stockings, or bare), the
waistcoat showing in front of an open coat (or the seaman's kerchief), his hair or his hat. Pieces
folded away in its vertex shader unless the look has them (`FIG_FLAG`): a round hat's crown and
brim (`brim`), a cocked hat or tricorne (`tri`), a coat's skirts to the knee (`coat`; a woman's
long skirt too), the riot shield, the hood. The 1780s' outfits (`gentleman`, `period`, `sailor`)
map onto them: the intro's passengers in coat, waistcoat, breeches, stockings and tricorne or
round hat; the yard's captain (`CrewDrawing.lookOf`) in his blue coat with its skirts and his
cocked hat.

On a motorcycle or a bicycle the stand-in sits **astride** (`add(..., { astride, pedal, quat, pivot })`,
`FIG_FLAG.astride`): turned with the bike, its hips on the saddle, the thighs forward and the shins
bent back about the knee (`CROWD_ASTRIDE`), the legs out either side by the pegs, pedalling in turn on
a bicycle, the arms forward to the bars; `footAt` / `astrideLeg` are the shader's legs in JS for the
tests (render/enemies.js `bikeStandIn`; the plain soldier is posed the same way). Before, a rider
waiting for his figure stood (or walked) on the bike, his feet at the pegs' height.

`window.fire.figures()` says whether they are in: `{ ready, people: { loading, ready, lo }, crews:
[{ name, loading, ready, lo }] }`. A still or a check waits on it (the capture helper's `FIGS=<s>`)
rather than on a fixed time.

**Why they took minutes headless.** Not the tab's visibility (`document.visibilityState` is
'visible' in a tab opened through the DevTools protocol; bringing it to the front and emulating
focus changed nothing), nor the workers (the nine parts sculpt in ~10 s in a bare page) nor a
fetch: their results wait in the page's main thread's queue, and on a starved machine (the
workstation at ~95 % CPU with <1 GB of memory free, the GPU Chrome's processes paged down to tens
of MB) that thread did not run them for 100+ s. On a free machine they are in within seconds.

**The captain's papers** (src/ship/shipyard.js `papers`, `reading`): at the brow's foot or by a
repair he holds them up before his chest in both hands at their sides, tilted to his eyes, his
head bowed over them (the pose's `pitch`: `setLook`); speaking (`m.speaking`, set by the intro's
dialogue) in his left hand by its edge, the right out; walking, in his left hand; seated in the
launch, on his lap. Drawn (render/frigateCrew.js Props) on his hands' bones when his full figure
is, a few sheets, the top one written over; at the pose's point beside the stand-in otherwise.

## The climbing gym's people: members, belayers, the bar (sim/climbGym.js; PLAN3 DR)

The climbing gym in the Port city (world-and-places.md "The climbing gym") has a life of its own,
pure logic in [sim/climbGym.js](../../src/sim/climbGym.js), stepped with the world (sim/simulation.js);
its people are people of the world (`w.enemies`: civilians, nobody's enemy, their AI held off with
`actTask 'gym'`), drawn as anyone is (render/enemies.js: the figures' detail by distance, the faces
near), their drinks, gear and the chalk dust by render/climbGym.js.

**Who comes, when.** `busyAt(hour)`: closed from 23:00 to 07:00, quiet mornings (0.15–0.3), a lunch
bump (0.5 at 12:30), packed evenings (1.0 at 18:30–20:30), emptying by 22:30. The target is
`cap × busyAt × members` (the model's `members` param), `cap` = `GYM.cap` (22) × the quality's
`crowdNear` (medium and below 22, high 33, ultra 44): the gym full is bounded. On the first step it
is already as busy as the hour makes it (people mid-session); then arrivals every ~9 s at the
busiest, fewer as it fills, none past the target; at closing everyone's stay is up.

**A member** (`newMember`): a name, his own looks (ai/archetypes.js `dressedAs`: street clothes,
a coat when it is cold; climbing clothes — light trousers, a bright T-shirt, climbing shoes — the same
face, hair and skin), a level (regular, veteran, elite: the hardest route he tries, `MAX_D`), what he
comes for (bouldering, ropes — most in a pair who arrive together — or training), his pace, his stay
(7–17 minutes of the world's time), whether he is thirsty after and what he drinks.

**His visit**, a list of tasks done in turn (`stepPerson`), his ways along the hall's way-points
(`gymLayout` nodes and edges, the shortest path: `nodePath`), the floor under him the mats' tops where
he is on them (`floorAt`):

1. along the street from either end, in at the door, to the **desk**: his card scanned, a word with
   the receptionist (a `cardPay` event);
2. into the **changing room** (men's or women's): on the bench by the lockers, out of his street
   clothes into his climbing ones (`dress`: his looks and outfit swapped, his gear on: shoes, a chalk
   bag, a harness for the ropes);
3. the **warm-up** mats: stretching (the `stretch` clip: arms up and side bends, arm circles, a fold),
   then chalking up;
4. **his session**, until his stay is up:
   - a **boulder problem** (`stepClimb`): a free route not too hard for him; to its foot on the mats,
     chalk up (`chalkUp`), read it (ai/climbPlan.js: his route's colour only — `m.route`; in a worker
     in the browser), climb it (ai/climbAI.js: the technique rules, PLAN3 DP); at the top hold
     (`'topHold'`: a gym's wall is not topped out) matched a moment, then let go: a drop onto the mats,
     knees bent (`matLand`); on a route near his limit he comes off now and then (`maybeFall`: a foot
     slips — more often the nearer it is to his hardest), the climb's own fall onto the mats;
   - **a roped pair** (`stepRopePair`, on the top-rope or the lead wall): both to the route's foot;
     tying in (`tieIn`), the partner check ("On belay?" "Belay on." "Climbing." "Climb on."); one climbs,
     the other belays (`belay`: looking up at him, the guide hand up the rope, the brake hand low,
     taking in); on the lead wall he clips the quickdraws as his hands pass them (`ropeClip`) and the
     rope runs through those he has clipped (`m.onRock.rope.via`): a fall is a lead fall from the last
     clip, the slack and the rope's stretch (ai/topRope.js `ropeCatch`, its anchor the last clip); at the
     top "Take!" and he is lowered off (ai/climbAI.js `lowerOff`); then they swap;
   - **an auto-belay**: alone, clipped to its strap; let down slowly at the top or after a fall;
   - **training**: sets on a hangboard (seven seconds hanging, `hang`, a rest, `shakeOut`), ladders up
     the campus board (`campus`), problems on the system board;
   - **a rest** on a bench before the walls he climbs on, watching whoever climbs near him (his head
     turned to the climber), a word with the one beside him now and then (a talk of the story's
     dialogue, story/dialogue.js, on `w.voyageChats` for the dialogue box);
5. **the bar** (most, after): see below;
6. back to the changing room (his street clothes again), out by the door and away along the street.

**The bar** (`stepBar`, `stepBarman`). A queue at the counter (its places `G.bar.queue`); at its head,
when the bartender is free, he orders (a word each), pays (`payCard`: the card on the reader; the
takings counted), and waits at the pick-up end. The bartender makes it where it is made: the espresso
machine (`makeCoffee`: grinding, tamping, the shot, the milk steamed; 16 s for a flat white), the tap
(`pourWine`: 9 s for a pint), the fridge (a bottle out and opened); carries it to the pick-up end
(`carryDrink`) and sets it down. The member takes it to a free seat at a table (more likely one where
someone sits already), sets it before him and drinks (`drinkSit`; `talkSit` when there are others at
the table, a talk opened), its level going down; he leaves the empty on the table. When a few empties
stand and no one waits, the bartender goes round the end of the counter, collects them onto his tray
and washes them at the sink. Each drink's state: ordered, making, carried, ready, held, table, empty,
tray, clean.

**The climbers' detail** (`climbLod`): the climbs are the costly part (a climber's step ~1 ms in node:
his statics, his pose). The nearest few to the focus (the player walking, else the camera:
render/climbGym.js sets `G.focus`; `CLIMB_LOD.full` 3 × crowdNear) within 14 m every step, the rest
within 26 m every 2nd, beyond every 3rd (the time gone by in one: their moves keep their pace, their
drawn pose updates less often); a fall, a catch and a lowering every step.

**Cost** (node, warm; the gym full at 18:36, 22 people, ~5–6 on the walls): the gym's world (0.3 m, 1.12 M cells) a
7.3 ms step empty (it was 24.8 at 0.25 m: the grid made coarser for it); full a median 14 ms, a mean 24 ms a 0.2 s step, of
which the climbs ~14 ms (a climber's step a median 0.86 ms, p90 9.9, p99 52: the long ones are his route read again —
ai/climbPlan.js, in a worker in the browser, here in the step) and the rest of the people and the bar ~0.3 ms. In the
browser (headless GPU Chrome, medium): the gym's step 2.6–3.2 ms on average (the climbs with their LOD, the routes read
off the main thread), a frame a median 34 ms, p95 64 (no baseline taken). Bounded: at most 22 people (× crowdNear: 33
high, 44 ultra), the climbs one a route, the far climbers stepped every 2nd or 3rd step; the gear and its meshes only
within 22 m; the dust a few hundred points.

**Clips** (operator/rig.js ACT_CLIPS): `stretch`, `chalkUp`, `tieIn`, `belay`, `hang`, `campus`,
`shakeOut`, `payCard`, `carryDrink`, `makeCoffee`; with the bar's (`drinkBar`, `talk`, `wipeBar`,
`pourWine`), the seated ones (`sitChair`, `drinkSit`, `talkSit`) and the climb's own.

## Recoil, fragments and falling masonry on a man (PLAN3 DC)

- **His weapon's kick** (ai/recoil.js `riseFor`, `shotReaction`; sim/reaction.js): each round's
  momentum and its gases' (I = m v + m_c · 1500 m/s; 6.3 N·s a 5.56 mm round, 9.5 a 7.62) goes back
  into the gun (I / M), his shoulder and arms (I / (M + 6 kg); on a bipod his body, 40 kg) and him
  (I / (M + 85 kg)). The muzzle's rise is one rule for the AI and for you: the weapon's own aimed,
  1/0.6 of it at the hip, 0.35 on a bipod; the AI's climb (`stepClimb`) takes it whole, your view
  `VIEW_SHARE` of it. `m.recoilPush` (m/s of his shoulder, eased off in ~0.1 s) and
  `m.recoilImpulse` are kept on the man. A mounted gun's gunner (ai/mountedGuns.js) takes 30 % of each
  round in his grips: `m.recoilLean` (rad), eased off in 0.25 s.
- **Fragments** (sim/fragments.js; [physics-and-sound.md](physics-and-sound.md#fragments-simfragmentsjs)):
  a grenade's, a shell's, a rocket's pieces wound him where they go in, by the anatomy (sim/wounds.js
  `wound`, kind `fragment`: `e.woundList` has the segment, the vessels and organs on its path), a
  piece's damage by its energy over a rifle round's; a wall between him and the burst takes them. The
  blast's impulse and his pieces' momentum, over his mass, stagger him (Δv 0.6 m/s) or knock him
  down (1.5: a grenade within ~1 m). Lying down he presents a fifth of his standing area.
- **Falling masonry** (sim/collapse.js; [physics-and-sound.md](physics-and-sound.md#walls-that-fall-under-their-own-weight-simcollapsejs)):
  a piece of a wall coming down on him hurts him by its energy, where it lands by his zones (the head
  1.6×), knocks him down by its momentum (`e.crushWounds`, event `crushed`). Rubble lying in his room
  buries him (`e.buried`, `e.pinned`, `e.down`): he cannot move, its weight hurts him slowly; a friend
  of his side within 1.6 m digs him out a piece every 0.7 s (`f.digging`), `digOut(sim, e, n)` for
  anyone else; free of it he gets up (event `dugOut`).

## What can happen to a body, the senses dulled, spells aimed and unseen (PLAN3 DF)

**Burning** (sim/bodyHarm.js `stepBodyHarm`, `stepBurn`; for every man of the world): what puts
`e.onFire` on him (flames over 0.3 at his knees, caught at 2 a second, looked at every 0.25 s; a fire
arrow; the dragon; a fire bolt's burst) sets his clothes alight on a region (`e.burn`: per region of
sim/bodyWeather.js's 18, `r` the flames, `fuel` the clothes left, `char`, `pre` the heat building in
the cloth next to it). The flames grow on the cloth (on bare skin to a third), spread up ×2.2, round ×1,
down ×0.5, ×1.6 when he runs; his harm 9 /s with all of him alight. He **panics** (runs where he faces,
turning off walls, shouting) for 1.2 s (elite) to 4.5 s (a recruit, a civilian), then **stops, drops and
rolls** (rollLeft / rollRight in turn, 1.6 m a roll; nothing grows while he rolls, 0.45 of each
region's flames off a second), and gets up once out (`getUp`). Water (wading over 0.6 m, swimming) or a
downpour over 20 mm/h puts him out. A dead or downed man burns where he is till his clothes are gone.
While alight his AI is off (`e.bodyCtl`: the guards' and the squads' leave him be). The char is drawn as
a soot crust through his weather masks' mud channel (sim/bodyWeather.js `act.char`: black-brown, where
it burnt); the flames per region alight (render/bodyHarmFx.js; LOD by his distance).

**Crushed** (`crushBody`, from sim/collapse.js): each piece of falling masonry adds to `e.crushed.zones`
(its energy over 1500 J); his figure's bones there squashed across the blow (the head flattened, the
chest pressed in, a shin or forearm flattened; the bones beyond scaled back); a skull past 600 J or a
chest past 1400 J kills; blood pressed out under him.

**Thrown by a blast** (`blastThrow`, from sim/fragments.js's push on him: the blast's impulse over his
area and his fragments' momentum): past 2.2 m/s he flies as a thrown body (sim/thrown.js kind 'blast':
out along the push, up by 0.45 of it, at most 14 m/s; walls, drops, rolling, hurt by what he meets;
drawn limp, the ragdoll). A grenade throws only who is on it; a charge of 3 MJ a metre off throws him.

**Severed** (`sever`, `trySever`, `blastSever`; `PARTS`): the head (at the neck), an arm (at the
shoulder), a forearm, a hand, a leg (at the hip), a lower leg. A sword's cut (sim/simulation.js slash:
the neck, an upper arm, a forearm, a thigh) takes it off by `severChance` = clamp((E − 0.6 F) / 1.2 F)
(E the blade's cut, 120–140 J × his hand: elite 1.3, recruit 0.85; F the bone's fracture energy: a
forearm 160, an upper arm 220, the neck 200 × 0.6, a thigh 600: never). A blast tears a limb off by its
impulse at the limb (past 380 Pa·s, surely by 1030; the head a quarter as likely; two at most). Then:
`e.severed` (the segments gone: sim/anatomy.js `posed` leaves them out, so a shot where the arm was
finds nothing), `e.cuts` (the bone folded on his figure, the cut's anatomy: `cutOf`: the segment's
radius, the bone's, the marrow, the fat), a wound of type 'amputation', the stump bleeding its artery
(a thigh 6 health /s, an arm 3.5, a forearm 1.8), an arm off and he cannot fire, a leg off and he
crawls, the head off and he is dead. The part goes into `w.bodyParts` (24 at most): thrown off along the
cut or the blast, tumbling (its axis turned by its spin), bouncing off the ground and walls, rolling to
rest; it bleeds from its cut end for 6 s and leaves a pool. Drawn (render/bodyHarmFx.js): a limb of his
clothes' colour with the hand or the boot, the head with its hair; at the cut a disc of the anatomy
(skin, fat, muscle in bundles, the bone's ivory ring and its marrow; the radius and ulna, the tibia and
fibula; the neck's spine, windpipe and carotids); on his figure the bone scaled to nothing at its joint,
the same cut disc on the stump facing along the limb; restored when the pool hands the figure on.

**The senses dulled** (sim/senses.js; `e.dulled`, made when something first dulls him and dropped when
it has worn off; you: walk/walk.js `this.dulled`, the same rules):
- a **flash** (`flashAt`, the flashbang: sim/explosions.js `flashbang`, whose old stun stays): who has
  it in sight is blinded up to 5 s, by how he faces it (in front all of it, the side 0.35, behind 0.08)
  and its distance (14 m nothing); blinded he sees 3 m;
- a **bang** (`bangAt`: every explosion and the flashbang): its level at his ears (`earDb`: dB at 1 m −
  20 log₁₀ d − the walls between, ai/perception.js `wallLoss`; ear protection −25 dB) over 140 dB
  deafens him 0.6 s a dB (a grenade at 3 m ~15 s, at 30 m ~3 s; at most 30 s), his hearing down to ×0.06;
  over 158 dB he is dizzy 0.6 s a dB (a grenade within ~2 m): he sways, stumbles now and then, his aim off;
- **dust** (`dustCloud`: a blast on sand, soil, ash or tephra, by the ground's dustiness; growing over
  2.2 s to 3.2× the blast's radius, carried by the wind, thinning and settling in ~14 s; `stormDust`:
  the blowing sand of sim/sand.js where he stands, or a gale over dry sand): looked at four times a second
  (staggered); grit in his eyes (cleared in 3.5 s out of it; goggles, `kit.goggles`, or his mask keep
  it out), a cough every 1.2–3 s over 0.25 (heard, 62 dB: it gives him away).
- What it does (`stepDulledState`): `sightK` (his sight range ×; ai/perception.js `senses`), `hearK`
  (how far he hears ×), `aim` (radians added to his shots: the squads' (sim/simulation.js fire) and the
  guards' (ai/enemies.js fireAt) spread), `sway` and `stumble` (dizzy).
- **You** (walk/walk.js `stepSenses`, `bangOnMe`): the flash's white lingers as blindness and comes
  back blurred (the visor overlay and render/post.js's senses pass), dust a sandy haze and blur, dizzy
  the picture doubled and the view rolling and wandering (your aim with it), deafened the world muffled
  (audio/sound.js: the master's low-pass down to 400 Hz) and a ringing near 4 kHz fading as your hearing
  comes back; you cough in the dust (the guards hear it).

**Invisibility** (ai/magic.js `castInvisibility`, `stepInvisibility`; the Magic branch's *Invisibility*,
cost 40, 20 s): on himself (or you on yourself), or aimed: everyone of his side in his circle; 12 s ×
(0.7 + 0.8 skill); `e.invisible` { k (fading in 0.6 s, out 1 s), until }; a shot of his own (his muzzle
flash) shows him to 35 % for a moment. Perception (ai/perception.js `invisK`, `INVIS`): still, 2 % of
him shows and only within 2.5 m; moving, 12 % + 6 % a m/s (at most 60 %), out to 30 m: noticed slowly,
close. Heat sights (thermals: `m.thermal`, the squads' gear; `prof.heat`) see him as ever; dogs smell
him (sim/dogs.js never looks). A squad with an unseen enemy within 80 m switches to thermals; a hurt
magician pressed casts it on himself, if the man on him has no thermals on (ai/magicAI.js). Drawn:
his figure hidden; render/post.js's senses pass bends the picture behind his outline (a capsule from his
feet to his head, a flowing noise, a faint bright edge where it bends most): faint still, strong running;
the 4 nearest within 80 m (render/bodyHarmFx.js). Without the post (the low tiers): hidden still, seen
running.

**Spells aimed at a place, with a radius** (ai/magic.js `SPELL_AREA`, `spellArea`, `spellAim`;
`castSpell(host, m, spell, { at, r })`): each spell's circle (r0 its usual radius, rMin–rMax, range: a
fire bolt 0.6 m, 0.4–3, 30 m; a gust 1.5, 1–4, 12 m; a ward 2.5, 1.5–6, 20 m; invisibility 2.5, 0.6–6, 25
m; the local weather 30, 8–45, 60 m; a gravity or time zone its radius by skill, ½–1.6×, 30 m); the
point pulled in to the range, the radius clamped, the cost × r / r0 (at least 0.6; invisibility, `law: 'area'`,
× (r / r0)²: it covers the people on that ground), and no circle wider than a full focus pays for (`affordR`:
spellArea caps rMax, `capped`; invisibility at ~3.95 m). The wheel that sizes your circle says its radius, cost,
your focus and when it is the widest (walk.js `sayCircle`; [PLAN3 DY](../plans/PLAN3.md#phase-dy--the-spell-halls-findings)). Cast: a fire bolt
flies to the point and bursts over the circle (fires round its edge, the men in it alight); a gust's jet
reaches it, as wide as the circle; a ward as wide as its diameter; a weather spell a zone there of that
size (ai/weatherMagic.js `o.at`, `o.r`); a zone spell that big (ai/zoneMagic.js `o.r`). The area kept
for its look while it lasts (`w.spellAreas`). You: **I** held shows the circle where you look
(`w.spellAim`; red when it cannot be cast, its cost), the **mouse wheel** sizes it, letting go of **I**
casts; telekinesis and the global weather (storm wind, turning the day) cast at once.
**Drawn** (render/spellAreas.js): the targeting circle (a crisp ring, a dashed ring turning inside, a
cross at its middle) and each area as a disc on the voxels' tops with a **fluid edge**: four octaves of
noise, its domain warped by itself and carried round and outwards, a band of curls round a wandering rim,
a veil inside; the gravity and time zones' spheres (render/zoneFx.js) flow the same way at their rim, at
the zone's pace, with a disc under them.

**Costs** (node, 40 men; the laptop under load, so a range): idle 6–45 µs a simulation step (the catch-fire
lookups, nothing else), busy 80–370 µs (10 men burning, 10 blinded, a dust cloud, 6 parts flying). Drawn:
see PLAN3 DF.

## The pass-through spell: a wall made fluid for a while (sim/passThrough.js; PLAN3 ER)

A node of the Magic branch (`passThrough`, tier 3 after blink; ai/skills.js), a spell of ai/magic.js
(`SPELLS.passThrough`: cost 30 at its usual size, cooldown 6 s), cast by a man of the world, the spell
hall's magician, the AI (ai/magicAI.js) and you (U to it, I: at the wall you look at; held, the wheel its width).

**The area** (`planPass(w, eye, dir, { at, r, floor })`): where his aim meets a wall (the first solid on the
ray, within `PASS.range` 6 m of his eyes), a doorway 2r wide (r 0.4–1.3, 0.6 by default) and ~2 m high
(`hMin`..`hMax` by r) from the floor he stands on, through the wall's whole thickness (no more than
`maxThick` 1.6 m: it must open on the far side); on a floor or a ceiling a square of 2r. Stone, brick,
concrete, wood, earth flow; metal and glass do not (`flows`: by sim/ballistics.js's class; a steel wall
refuses it, a steel bar in a brick wall stays). Its cost: 30 × max(0.6, area / 2.4 m²) × max(0.6, thickness
/ 0.5 m) (a half-metre brick wall at r 0.6: 30; a metre of stone: 60; a 2 m doorway at r 1: ~80); its time
`PASS.dur` 14 s × (0.6 + 0.8 × his Magic skill) × its power (`host.passPower`), after `fadeIn` 0.6 s.

**The world** (`castPassThrough` → `w.passAreas`, `w.passCells`): the voxels stay as they are — their
material, their strength, the load they carry (sim/collapse.js sees nothing change) — and their indices are
marked fluid in one set (`w.passCells`, null while there is none: every check below is one null test then).
The walkers' rules read it: sim/undergrowth.js `passable` (the guards' and the player's solid tests, the
squads' host, the nav grid's `blocks`) and sim/ground.js `groundAt` (with `through: 'plants'`, a walker's:
no floor in it). Opened and set it pushes a `navChange` event round itself, so sim/nav.js builds its tiles
there again: the paths (`pathTo`, the guards' lattice) go through it while it is open and not after.

**Passing through** (`stepPassThrough`, from `stepMagic` while there is one): for the men, you and the dogs,
each area keeps who is in it (`A.bodies`: its frame's s across, t up, depth into it); a face crossed is a
ring on it (`A.ripples`: face, place, time, strength; the first a crown), and while a body is through a
face the face is pushed in round him (`A.dents`: a Mexican hat as sim/waterBody.js `pressCavity`'s, its
rim raised). A walker wades: `passDrag(w, p)` 0.32 of his speed (the men's step taken back by it in
sim/simulation.js `menInPlants`; your speed in walk/walk.js; the spell hall's walked men in its director).
A round (sim/wounds.js `shoot`): the shot up to its face, a ring in, `PASS.waterR` 1200 J lost a metre in it
(a rifle round keeps ~2/3 through half a metre; a pistol's stops in ~0.4 m: `{ fluid }`), a ring out, and on
from the far side as a round through a wall (`next`). A thrown thing (sim/explosions.js: a grenade, a stone,
a canister): slowed by `objDrag` (× e^−2.5 t) in it, a ring where it goes in and out (`passRipple`).

**Its end**: at its time it sets over `setT` 0.8 s (`state` open → setting → set → gone); whoever is in it
then is pushed out to the nearer side (`passOut`; you through `w.passPlayerPush`). A dispel (ai/zoneMagic.js
`dispelAt`: the nearer of a zone and a fluid doorway) breaks it (`breakPass`): it sets at once and whoever
is in it is hurt (`PASS.hurt` 35: `host.hurt`, sim/flung.js `applyHarm`; you a hit). A thing thrown still in
it when it sets stays set in the wall. `clearPass(w)`: all gone at once (the spell hall's reset).

**The AI** (ai/magicAI.js): a magician with a way to go (`m.passGoal`, an order: a film's, a script's)
walks it (`state` investigate, his goal); `goThrough`: with a wall on the line within his reach
(`planThrough(w, from, goal)`: the first solid at chest height, flowing, thin enough) and the way round
over 1.6 × the straight line + 4 m, or none (sim/nav.js `pathTo`), he faces it, casts, and walks through.
A magician who knows dispel breaks an enemy's open doorway within 12 m (`REACH.sense`: he senses the spell).

**Drawn** (render/passThrough.js `PassThroughRenderer`, view.passFluid): its voxels hidden (F_HIDDEN, a
geomVersion step, as a door's leaf is drawn in their place) and a slab in the area's frame instead, its two
faces a grid (`TIER_SECTIONS.passFluid.seg` cells a metre) in the material library's material for the wall's
stuff (render/materials.js: brick, stone, concrete, wood… its texture showing), patched ('passFluid'): its
roughness down to a wet sheen as it turns fluid (the sky's light in it), a little see-through (a man in it a
shadow), a soft ripple, the sim's rings and dents moving the faces (their normals by the slope), its edge
flowing (noise along it, a faint band of the spell's colour, by the flames' gain), a slow sheen over it; as
it sets the ripples still; set, the voxels are shown again. Its program (one for every kind: the library's textured one
with this patch) is compiled when a world comes (view.passFluid.precompile) and the voxels hidden only once it is ready
(view.passFluid.ready): the engine compiles in the background and draws nothing transparent meanwhile. Tiers: seg 28/22/16/10/6, rings 10/8/6/4/2,
dents 4/4/3/2/1, the sheen from medium up.

**Costs** (node, a 40 × 40 m court, h 0.25, 20 men): the cast 2.4 ms (80 cells); `stepMagic` with an area
and a man in it ~11 µs a step (0.9 without); `groundAt` 0.15 → 0.24 µs a call while an area exists,
`passable` +~15 ns; the nav tiles round it built again on the next query (a path through it 7 ms with the
build). The renderer: one slab an area (~2,000 vertices on medium), its update a few µs a frame.

**The showcase**: the spell hall's beat `spell:passThrough` (src/spellHall/: spellRules.js `stoneWall`,
spellFilm.js `PASS_ACTS`): from in front of the stone wall he casts it, walks in and out of its far face,
a rifle round and a thrown stone go through it from the court, and it sets again; filmed over his shoulder,
from the side, from the far side, and as it sets.

```js
import { castSpell } from './ai/magic.js';
castSpell(sim.magicHost(), mage, 'passThrough', { at: [x, y, z], r: 0.6 });   // → { ok, why }
import { passDrag, planThrough, breakPass } from './sim/passThrough.js';
mage.passGoal = [x, y, z];   // ai/magicAI.js: through the wall if the way round is long or none
```

## Crews and groups by their skills; training; securing a vehicle (PLAN3 DG)

**The posts** (ai/crewSkills.js). A man's skill at a post — the driver, the gunner, the loader, the
commander, the helmsman, a topman, the carpenter, the fire party, the medic, the archer with fire
arrows, the marksman — from his skill tree (ai/skills.js: two new disciplines, ⚓ *Crew posts*: helm,
seamanship, gunnery, loading, tank driving, command, damage control, the fire party; 🏹 *Archery*: the
bow, fire arrows, volleys; neither in any archetype's own list, so the old presets are unchanged) and
his level (m.skill): `postSkill(m, post, kind)` 0..1, the post's own node counted whole, the ones that
help it half; an untrained man next to nothing. A man with neither tree nor level is *unrated*:
`null`, and everything he does is as before (×1). `timeK(s)` (× a job's time: by level alone a
regular 1, an elite 0.72, a recruit 1.14; trained at the post a regular ~0.82, an elite ~0.72;
untrained ~1.3) and `errK(s)` (× a lay's scatter). Costs: `crewOf` ~13 µs (every 2 s a vehicle),
`shipPosts` 1.5–3 ms (every 5 s a rated ship), `stepTraining` ~1.5 µs a trainee a frame.

- **Filling posts** (`assignPosts(men, slots)`): in their order of need, each post to the free man
  best at it less what he would be worth at a post still to fill that nobody else could do as well
  (the archer who can drive is kept for his bow while another drives better).
- **A vehicle's crew** (`crewOf(V)`, kept on `V.crewK`, looked at every 2 s; ai/tankCrew.js asks it):
  the loader's skill on the reload (sim/tankDynamics.js `fireGun`: 6 s × it; one man at the gun and
  the rounds 15 % slower), the gunner's on the lay (a gunner worse than a regular lays off by up to
  ~1.5 mrad, a different way each round), the driver's.
- **Who takes the wheel** (ai/vehicles.js `assignSeats`): as before the man before the last, unless
  another is clearly better at the wheel, the helm or the oars (or his group made him its driver,
  `m.post`).
- **A ship's crew** (`rateCrew(crew, { level, seed })`; the frigate model's *Her crew's skill*): every
  man a seaman (seamanship, loading, the fire party), one in eight a gunner, two helmsmen, the
  carpenter and his mates, the boys only loading; levels about the crew's. `shipPosts(F)` (every 5 s
  under way, src/ship/shipParts.js) puts her best helmsman at the wheel (`ship.helmK`: the rudder put
  over as quick as he is), her carpenters at the damage party (`F.crewK.repair`), and her gangs'
  skill on the sails (`ship.sailK`: the rate they haul) and her fire party's on dousing
  (`F.crewK.fire`). Each gun's four (src/ship/crew.js GunCrew) are put in their places by skill
  (`gunPosts`: the best gunlayer the captain, the best loader the loader) and their drill takes
  `timeK` of theirs. Unrated (the default): as before.
- **A group** (`groupTactics(men, squadSkills, { vehicle })`; ai/agents.js `squadFromAgents`, the
  👥 Groups and the Rig's squad designer): its members at their posts (`m.post`, saved with the scene's
  men: the driver, the medic, the fire archers, a marksman, riflemen) and what its skills make of its
  tactics: *fire* (two or more fire archers: they open with fire from range), *standoff* (a marksman
  and no breach drills: engage from range, hold), *assault* (veterans drilled to breach), else
  *steady*; the squad's aggression and morale (models/squad.js, the leader's choices in
  ai/strategy.js) from it, a medic with them steadying it.

**Training** (ai/training.js). A place teaches some disciplines to a tier: a training camp (soldiering,
driving, the bow, swimming… to tier 3), a school (the crew posts, vehicles, swimming, to tier 2), a
master (only what he knows, to tier 4, half again as quick). `startTraining(w, who, place)`; while he
stays within its reach (12 m) he learns the next node he can take there (its prerequisites had; what
he came for and what leads to it first, then the cheapest), each after its cost × 40 s of training
(× 1.3 the first of a discipline he knows nothing of). Each learnt is a `skillLearnt` world event
({ node, discipline, who }), the end a `trainingDone`. A man with no tree is given his archetype's at
his level first. In the Story (story/runner.js): the action `{ train: { place, at?, r?, disciplines?,
nodes?, who?, master? } }` starts it (for you, or an agent by name), the runner steps it each frame,
and an edge can wait for `{ event: 'skillLearnt', match: { node: 'fireArrows' } }`. The Story editor
has a form for it on a choice (*Then train*: trainForm / trainOfForm, PLAN3 DI).

**Securing a vehicle before getting in** (ai/squadVehicle.js, a phase between *gather* and *board*):
under a threat, or suspecting one (`sq.suspect`, or the vehicle's `ref.suspect`: left standing, it may
be watched or rigged), the squad secures it first: the leader calls "Secure the vehicle! Covering
arcs!" (`vehicle:secure:arcs:<n>`), the men take a full ring round it 3.2 m out, each facing out over
his arc (the first on the threat's side: `arcSlots`); one man (two with five or more, each half of it)
goes round it, down on a knee at each corner to look under it and at the door to look in
(`vehicle:secure:check:<role>`); all looked at and the ring in place, "Vehicle clear!"
(`vehicle:secure:clear`), and they board as before, the ring holding its arcs as their posts. A hostile
within 8 m of it meanwhile: "Contact at the vehicle!", the boarding given up
(`vehicle:abort:contact at the vehicle`). When (`host.secureVehicle`): *auto* (default) when they
suspect a threat, or a threat is known and they are not falling back under it (a retreat already
guards the vehicle as they get in, as before); *always*; *never*.

## Drawn: one way of drawing people (render/people.js; PLAN3 ED)

Every renderer that draws a person asks one module the same three things, so a robe, a seaman's bare feet
or a civilian's coat look the same whoever draws him, and one budget holds when a crew and a riot meet
(the API and its costs: [performance: one way of drawing people](performance-and-rendering.md#one-way-of-drawing-people-plan3-ed)):

- **Which level** (`people.ask(owner, who, d, { crowd, state })`): 0 his full sculpt (within the tier's
  `figDetail` and among its `figFull` nearest of everyone's people), 1 the full figure on its low meshes
  (within `figFar`: `PEOPLE_FAR`, render/enemies.js `FIGURE_FAR` is the same object), 2 the instanced crowd
  figure (farther, or past the tier's cap of full figures, `figFull × 6`, the nearest winning across all
  owners). An owner with no far form (a driver, a man in a boat) gets 0 or 1 and counts against the cap.
- **How often he is posed** (`people.every(d)`, `people.due(state, d)`): the tier's `animRates` by
  `figDetail`, `figFar`, 2 × `figFar`, staggered; between posings a seated man is only moved with his seat.
- **What he wears** (`dressOf(who, world)`): his own outfit or looks with clothes; else his archetype's
  outfit and sculpt (a magician's robe, a knight's tabard: ai/archetypes.js `SCULPTS`); else the scene's
  casting (`castOf`: a military scene's soldier; a 1780s scene's seaman; anyone else unarmed a civilian
  dressed for the day by ai/archetypes.js `dressedAs`, a coat and a scarf under 5 °C). `dressFigure` puts it
  on an operator figure (the soldier's kit off when he is no soldier); `farDressOf` gives the crowd figure
  the same (render/crowdFigures.js `figureLook`: a robe to the ground with its hood, a knight's plate and
  helm, a samurai's armour, a kung-fu fighter's black).

The owners: render/enemies.js (the world's people: soldiers, townsfolk, the gym's, the spell hall's, the
knights; owner `enemies`), render/cars.js (occupants not in the world: `cars`), render/boatCrew.js (`boats`),
render/frigateCrew.js (the frigate's `crew`, the yard's `yard`), render/cityLife.js (the city's far crowd,
counted: `city`), render/submarine.js (her crew, counted: `submarine`). `fire.people.stats()` in the page
gives last frame's levels per owner and the cap.

**His clothes by patterns far off.** Past the detail distance a figure keeps the garments that make his
silhouette (operator/clothFigure.js `LOOSE`: a robe, a dress, a coat, a cloak, a hood, a skirt, a tabard, an
apron, a smock), baked (no per-frame work), over his old painted low meshes; the close-fitting ones (a shirt,
trousers, boots) are what the painted clothes show there, and are not drawn (a draw each, and its shadow's:
the gym's 22 people in T-shirts and trousers cost 300 more draws with them). It was the outfit's low-poly
pieces, a magician's cone of a robe, from 6 m on medium. The bare body is sculpted ahead with the
scene's figures when anyone wears patterns (`prefetchAnat`; render/enemies.js `anatNeeded`), the
garments' program compiled with the figures' (`warmUp`), and the scene is not ready till it is in
(main.js `figuresStatus`: `people.anat`).

## One ladder for a human: faces that live, skin, goosebumps (render/people.js; PLAN3 ET)

The further a person is from the camera, the less of him is drawn and simulated, **rung by rung, every feature by
the same rung** (PLAN3 ET; the API and its costs:
[performance: the ladder](performance-and-rendering.md#one-ladder-for-a-human-plan3-et)):

| rung | who | his face | his skin | his hair | his clothes, his mantle | jewellery, small kit |
|---|---|---|---|---|---|---|
| 0 close | within `faceNear` and among the tier's `figureLadder.closeN` nearest of everyone's people (`people.close`) | alive: expressions by its muscles, the gaze on what he attends to, saccades, blinks, the lids, the mouth with his voice, the nostrils and ears, tears, red eyes | fine: pores, freckles, bruises and scars in relief, goosebumps | the tier's (`hair`: strands and cards) | the tier's (`cloth`: simulated within `clothNear`) | drawn |
| 1 near | his full sculpt (`people.ask` 0: `figDetail`, `figFull`) | blinks only | baked: freckles, bruises, scars as colour | the shells | skinned (the baked drape on his bones) | not drawn |
| 2 figure | his low meshes (`people.ask` 1: `figFar`) | painted | none | a painted cap | baked (a robe, a cloak kept: `LOOSE`) | not drawn |
| 3 crowd | the instanced crowd figure (`people.ask` 2) | — | — | — | the colours | — |

The **silhouette** stays at every rung: the helmet, the shield, the weapon, the mantle (the crowd figure's helm and
plate, its shield, a robe to the ground with its hood, and his weapon slung across his back: render/crowdFigures.js
`FIG_FLAG.weapon`, `armedLook`). **Per-agent kit**: what the ladder draws of him is what he wears and carries (his
looks' `jewellery`, his kit's helmet and weapon, his outfit's cloak): the Rig's Agent tab's choices come through the same
fields ([what an agent carries and wears](#what-an-agent-carries-and-wears-aiagentkitjs-operatorkitgearjs-plan3-ev): the
small kit close and near, the shield, helm, weapon and mantle at every rung).

**His face** (operator/faceAnim.js, operator/faceRig.js, the one operator program: operator/garment.js):
- **Expressions** (`EXPRESSIONS`, `expressionOf`, `faceStateOf`): calm, strain (effort), fear, pain, anger, shout,
  dead, and now **joy** (the corners up and back, the cheeks raised under the eyes: a true smile), **surprise** (the
  brows up, the lids wide, the jaw dropped), **disgust** (the upper lip raised, the nose wrinkled, the corners down);
  from his state: hit or in pain, shouting, under fire or fleeing, startled (`e.startleAt`), disgusted (`e.disgust`),
  in a fight, straining, glad (`e.mood` 'joy', laughing, cheering); or the one a scene sets (`e.expression`).
- **His life besides the pose** (`lifeOf(e, time)`, `OperatorFigure.setLife`; two more uniforms, `uFL`, `uFM`): the
  **nostrils** flared by effort, anger, fear and disgust (with each hard breath), the **ears** twitching now and then
  (a surprise holds them up), **tears** (crying, tear gas `e.gasK`, grit `e.dull.eyes`, smoke: the lower lid's rim wet
  and a wet, glossy track from the inner corner down beside the nose), **red eyes** (the same, a blow to the head: the
  whites and the lids' rims reddened), the **flush** of effort and heat (his body's warmth, sim/bodyWeather.js `heat`;
  pale with fear), a **blind eye** (his looks' `blindEye` 'left' | 'right' | 'both', `blindKind` 'clouded': milky over
  the iris and pupil, or 'scarred': dull, a pale raised line through the brow and lids), **freckles** (`looks.freckles`
  0..1: over the nose and cheeks, the shoulders and arms).
- **The gaze by what he attends to** (`attendOf(e, cam, speaking)`): what he is told to look at, his target, the one
  he talks to, where he last saw you while he hunts you, where a noise drew him; else you while he speaks.
- **The mouth with his voice** (PLAN3 EN): a line at his voice's pace (`speak(text, dur, voice)`: its rate, the jaw
  opened by its loudness); his vocal sounds each with its mouth and its face (`vocal(kind, dur)`: a shout, a scream,
  pain, a grunt, a cough, panting, a laugh, crying, a whistle; `VOCAL_FACE`), from the events that carry his voice
  (render/enemies.js `voiceToFace`: the man whose voice it is, nearest the sound, at the close rung).
- Anyone drawn bare under clothes by patterns now has eyes of his own to move (a seaman's head before; a soldier's
  stay behind his glasses).

**His skin by the rung** (`uSkM.z`: 1 none, 2 baked colours, 3 the fine detail; 0, unset, all of it as before): the
pores, a scar's and a bruise's relief and the goosebumps at the close rung only; **bruises** (`bruisesOf`: where he was
hurt, `e.wounds` by zone, fresh from his last hit and yellowing over ten minutes; his looks' `bruises`) in the scars'
free slots (a width < 0: a soft blotch, red-purple to yellow-green by its age). **Goosebumps** (item 41): his chill
(sim/bodyWeather.js `chillOf`, `st.chill`: the air as it feels on him, the wind's chill and wet skin colder, less his
warmth, eased over half a minute) or fear raise the follicles on his bare trunk, arms and legs in small bumps, the skin
paler and bluish, the fine hairs up (a little fuzz in the sheen); at the close rung only.

**Jewellery** (`looks.jewellery`: necklace, chain, earrings, studs, ring, ringR; `looks.metal` gold or silver): a few
small meshes on his bones (operator/rig.js `jewelMeshes`), drawn at the close rung only, no shadow.

**A sitter** (models/portrait.js, the `portrait` object; sim/acts.js's 'pose' act): a man who stands for his portrait,
facing where he is told, through his expressions in turn, saying his lines in his own voice (events: heard, and seen on
his lips), with freckles, jewellery, a blind eye, bruises, crying. The showcase `faceGallery` sets them out at the
ladder's distances on a cold day.

## Body design: a human from the skeleton out (sim/bodyDesign.js; PLAN3 FH)

A design **is** a body (sim/body.js: the skeleton's factors, `posture`, `asym`; `layers`: sim/bodyLayers.js muscle,
fat, skin; `sculpt`), kept with the agent (`body`), so squads, groups, scene files and Play carry it as before and
an older file loads as it was. sim/bodyDesign.js is the one place that reads and writes those layers by a designer's
handles and says what follows from them; the Rig's Body section is its panel
([editor: Body](editor-and-tools.md#agents-and-squads-the-rig)).

- **Handles**: `MUSCLE_GROUPS` (neck, shoulders, chest, back, arms, forearms, abs, glutes, thighs, calves: each one or
  two of the twelve of `MUSCLES`), `groupOf(B, g)` / `setGroup(B, g, { v, d })`; `buildOf` / `setBuild(B, v)` (every
  group by the same amount: their differences kept); `setBodyFat`, `setFatRegion` (belly, hips, buttocks, thighs,
  chest, arms, face and neck), `setAge`, `setPosture(B, key, v)` (a posture's or an asymmetry's field). Each returns a
  normalized body (null: the average man).
- **Posture** (`POSTURE_FIELDS`: stoop 0..1, sway −1..1 the lower back's hollow, head 0..1 carried forward, lean
  −1..1) and **left against right** (`ASYM_FIELDS`: arm ±8 % length, armW ±20 %, legW ±15 % width), kept only where
  set. On the figure: `postureBends` (operator/rig.js) bends the spine, chest, neck and head in their own frames over
  every clip (undone before the next frame's); the arms' and legs' maps take `asymK(B, key, side)`.
- **Whole designs** (`DESIGNS`, `designBody(key, keep)`): runner, athlete, strongman, builder, heavyMan, tallWoman,
  shortWoman, oldMan, teenager: a skeleton preset with factors over it, muscle and fat, a posture. Their keys are none
  of the skeleton's or the builds' presets'.
- **A random body** (`randomBody(seed, { sex, keep })`): the same for the same seed; the long bones by one length
  factor (σ 3.8 %), the legs against the trunk a little, the widths by a frame factor (σ 4 %), fat skewed up (a man's
  about 10–32 %, a woman's 18–38 %), muscle −0.5..0.8, both rising with the frame, each group a little its own, a
  little posture, a dominant arm. 300 seeds: 1.45–2.05 m, BMI 15.5–42 (test/bodyDesign.test.js).
- **The layers shown** (`LAYER_VIEWS`: skeleton, muscle, skin, clothes; `viewLayers(view, L)`: 'muscle' is his own
  muscle under the least fat, every definition shown: a view, nothing of it kept).

### Fat and muscle that jiggle (operator/rig.js `jiggleStep`, sim/softBodies.js `jiggle`)

What is soft on a body swings against its bones. `jiggleSpec(B, { tense })` gives a body's eight lumps (`JIG_LUMPS`:
belly on the spine, chest, the seat on the hips, each thigh, each upper arm, the cheeks on the head): each
`{ t, k, c, max, sag }` from the tissue there. `t` is his fat at that region (the region's average thickness × his
body fat over the average × the region's share) plus the loose part of the muscle under it. The tissue rides on what
is under it as a layer in shear: stiffness falls with thickness and mass rises, so **k ∝ 1/t²** (`kRef (ref / t)²`,
held to 190–6500 1/s²: 2.2–13 Hz), damping ratio 0.3, reach `0.55 t` (5 cm at most); muscle under it firms it, a
tensed body by five, age loosens it by a third and lets it hang (`sag`).

| | belly t | k (1/s²) | reach | running, the peak |
|---|---|---|---|---|
| thin runner (8 %) | 1.2 cm | 6500 | 0.7 cm | 1–3 mm |
| average man (18 %) | 4.1 cm | 1277 | 2.3 cm | about 1 cm |
| heavy man (34 %) | 12 cm | 190 | 5 cm | 2.5–4 cm |

A limb's lumps (the thighs, the upper arms) are firmer for their thickness and reach less far (`kRef` 900, `reach`
0.3 and 0.35 of the tissue): bound round the bone, and the limb's own swing is fast. **Under clothes by patterns**
(operator/clothFigure.js: their meshes are their own and do not swing) what a garment covers swings a quarter as far
(a shirt: belly, chest, arms; trousers, breeches, a skirt, a coat, a robe: seat and thighs), so no skin comes through
the cloth.

**On the figure** (`OperatorFigure.jiggleStep(dt)`, called from `update` after the ladder's step): each lump's place
in the world (its bone's matrix of the last frame drawn × its offset on the bone) differenced twice gives its
acceleration, softened over 50 ms (a keyframe's kink is no hammer blow) and held to 40 m/s², turned into the bone's
frame, with 0.3 of gravity's turn from where it hangs standing (on his back a belly flattens, bent over it hangs);
`jiggle(lump, a, dt)` steps the spring (120 Hz substeps), and the offset goes into his material's `uJig` (8 × vec4;
`uJig[0].w` the switch). `fig.tense` (0..1; a strike's clip gives 0.5) stiffens every lump; `jigKick(dir, dv)`
(called by `hitFlash`: a blow) gives them a speed. `JIGGLE_COST` adds up the figures stepped and the ms.

**Drawn** by the one operator program (operator/jiggleShader.js `JIGGLE_VERT`, after the garment's vertex code): the
vertices of each region moved by the lump's offset times a weight worked out there from `aG` (the region and the
place along a limb), the bind position and the normal, as the fat's own domes are laid (sim/bodyLayers.js
`surfaceWeights`); only on the body's own materials (skin, camouflage, trousers, the carrier, webbing, the beard).
No attribute, no mesh and no program of its own; with the switch off it is one branch a vertex.

**The ladder** (render/people.js): the **close rung only** (`rungAllows(…).jiggle`: the tier's
`figureLadder.jiggle`, 1 from ultra to low, 0 at the lowest; the rung's budget `closeN` 8/5/3/2/1). On the near,
figure and crowd rungs nothing is stepped and the uniform holds age's sag alone, written once: they keep the
silhouette his muscle and fat bake gives them (the full bake near, the coarse one on the low meshes). Cost: 1.6–1.9 µs
a figure a frame in node; 10–60 µs in the browser (PLAN3 FH), 0.03–0.06 ms a frame for the figures on the rung.

### Digits, muscles that work and the LOD per joint (operator/figureDetail.js, rig/rigDetail.js; PLAN3 HA, FEAT-202)

The fingers, the toes and the muscles are the **rig file's**, not code: a rig's `digits`, `chains`, `poses`,
`muscles` and `bones` (public/examples/rigs/human.rig.json, written by scripts/rigDigits.mjs from the sculpted hands:
`node scripts/rigDigits.mjs --check` says whether the file still matches). An alien with three fingers and two
thumbs, or a tentacle of six joints, is a rig file with other digits; nothing in the engine counts to five.

- `digits`: `{ id: { parent (a bone), joints: [{ name, at, axis, min, max }], thumb?, toe?, lod } }`. The human's: five
  fingers a hand (three joints each, the thumb's base its own joint: 30) and a toe joint a foot at the ball (2).
- `chains`: `{ handR: { digits: [...], lod: 'close', whole: 'near' } }`: a chain's `whole` is the rung down to which
  its pose is still shown, baked into the mesh as a whole (no bones); the feet have none (no toes at near).
- `poses`: `{ open, relaxed, fist, grip, pinch, point, crimp }`, each a curl per digit (0 straight, 1 the joint's
  limit) or `grip: true, radius`: closed round a handle of that radius (`gripCurl`: each joint bent until the segment
  meets the cylinder; a held object's rig file may give its own radius). `poseCurl(rig, pose, digitId)`.
- `muscles`: `{ bicepsR: { joint, maxTorque, strength, slot, vein?, face?, lod } }`: the load is the joint's torque
  over its maximum (`jointTorque(joint, parts, g, forces)`, `muscleLoad`), from the segments' masses as posed, what the
  hands carry, the ground's answer and FEAT-201's forces of his clip; the human's nine: biceps (60 N·m), forearms
  (14), quads (220), calves (90), the neck (25, it strains the face).
- `bones`: a `lod` per skeleton bone (the human's 22 all `crowd`: always there).

`lod` is the lowest rung it is on at (close, near, figure, crowd); `effectiveLod(lod, cap)`, `lodOn(lod, rung, cap)`,
`detailAt(rig, rung, caps)` say what is on. **The quality can only lower it**: `figureLadder.digits` (2 every joint
at close and the pose whole at near; 1 the whole pose only; 0 none: 2 from ultra to low, 1 at the lowest) and
`figureLadder.muscles` (1 ultra to medium, 0 at low and the lowest).

**On the figure** (`detailStep(fig, dt)`, from `update` after `jiggleStep`; `fig.rung` from the ladder):

| rung | what he has | per frame |
|---|---|---|
| close | the digit bones (made once, children of the hand and foot bones; his meshes swap to a shared skin with the digit bones' weights and a skeleton of 22 + 32), the pose (`handPoseOf`: `fig.handPose`, the climbing hold's `crimp`, a fist unarmed or in a fight, the rifle's grip), the toes bent at the ball when the foot is pitched on it, the muscles working | the joints posed, the torque of 9 muscles |
| near | the hands' pose baked into the hands' mesh once per pose (cached per mesh and pose), 22 bones, no toes, no muscles | nothing (a key compared) |
| figure, crowd | the skeleton's own bones | nothing |

The working muscles: `uMus` (3 × vec4, operator/jiggleShader.js: the biceps, forearms, quads, calves and the neck
bulging along their bone, `uMus[2].w` the switch, one branch a vertex when off) and `uVn` (operator/skinShader.js:
the veins of the arms, the neck and the hands up with the strain); `fig.musTense` hardens FH's lumps over them;
the neck's and the arms' strain over 0.6 gives the face `vocalExpr = { expr: 'strain' }`. `forcesNow(fig)` lists what
acts on him now (his clip's FEAT-201 tracks, the ground under each foot or the ball of it, what each hand carries or
holds him by, `fig.loads`) for the Rig's View › Forces; `detailStats(fig)` what he has on; `DETAIL_COST` adds up the
figures stepped and the ms, the skins and bakes made, the mesh grips solved. Tests: test/rigDetail.test.js.

**A grip on the held thing's mesh**: what a hand holds (the knife in his right hand, a carried object in one or both;
`heldObject(fig, s)`) closes its fingers on its own mesh, not on a radius: `gripOnMesh(rig, ids, points)` takes the
object's vertices within a hand's span of the palm, in the rig's bind frame (the hand bone's, his body's map undone), and
closes each digit from its `open` pose toward its `fist` (`solveGrip`: all its joints together; a bone stops where its
flesh, the joint's `r`, meets a point, the joints past it keep closing and wrap on; nothing met: a fist). Solved once
when it is put in the hand (the real knife: 2–4 ms in the browser, ~9 ms the first time) and again only when it moves in
the hand (a centimetre, a few degrees); its pose `mesh:<s>:<hash>` is shared by every figure with the same grip, and the
near rung bakes it as any pose. A carried object with `solve: false` keeps its radius.

**The fingers' contacts** (FEAT-201): a contact of the rig file with `digits` and `u` acts on those digits' joints (0
their roots, 1 their tips), on the bones up close and where they are on the hand farther off: the human's `knucklesR`,
`knucklesL` (index and middle knuckles, a 45 × 22 mm patch, 3 kg behind it) land the chain punch (its strike track's
contact; sim/closeCombat.js `moveContact` takes the move's own contact for the blow). `gripR`, `gripL` give a grip's
friction (μ 0.6) and a pad's area: `gripForces(rig, ids, kg, { mu, hook, squeeze, touching })` is the force each digit
holds with (Σ N = m g / μ, the thumb against the fingers together, the middle finger most; hanging from a crimp the
fingers take his weight, the thumb none), and `forcesNow` lists each digit's `grip` force (internal: it holds the thing,
it does not push him) where it touches, into what it rests on; the forearm's load counts them (a 2 cm lever a finger).

**Cost** (PLAN3 HA): in node 8.5 µs a figure for the digits, the muscles stepped 15 times a second; in Chrome (headless,
this laptop) 0.61 ms a frame for a figure at close (240 skinned bones against 176 off), 0.037 ms at near (no bones
added: the baked hands), nothing at figure and crowd; four figures close in bodyParade 0.95 ms, the GPU unchanged; the
squad in windowEntry at the game's view has none close: 0 ms. Draw calls and triangles are the same on and off.

**In the Rig** time is held (the frame shown: dt 0): the digits, toes and muscles settle at once there.

### What a design does in the simulation (`bodyPhysics`, `physOf`)

`bodyPhysics(B)` → `{ stature, mass, fat, fatKg, leanKg, volume, density, lift, floats, strength, muscleK, carryKg,
fatLoad, staminaK, comH, stability, bmi }`; `physOf(B)` keeps it by the body's object; `physicsText(B)` is the Rig's
read-out. Where the engine reads it:

| what | where | how |
|---|---|---|
| strength | ai/closeCombat.js `strengthOf` | × `muscleK` (his muscle: sim/bodyLayers.js layersStats), his body's mass where no `bodyKg` or `mass` is said |
| balance | ai/closeCombat.js `comOf` | the base of his stance × `stability` (√(hips × foot) × the average centre of mass's height over his; 0.75–1.3) |
| fatigue | ai/loadout.js `mobility` | a body with layers: his lean mass at the average man's fat (`carryKg`) bears the load, the fat over that share (`fatLoad`) is carried like kit: the drain, the speeds and the climb follow |
| floating | sim/waterBody.js `manVolume({ fat })`, `startPlunge({ fat })` | his tissue's volume by fat 900 kg/m³ and the rest 1038 (so 18 % gives the 1010 of a body nobody described); sim/thrown.js and sim/cenote.js pass `fatOf(m)` |
| the voice | audio/voice.js `voiceFromBody` | a thick-muscled neck the larger frame; body fat past 24 % the rough edge |
| the kit's fit, his clothes | operator/rig.js `fitBody`, operator/clothFigure.js | as before: what hangs on his bones moves with them, his clothes are draped again on his layers |

A body without layers, posture or asymmetry reads everywhere as it did. Known limits: [Known limits](#known-limits)
and PLAN3 FH's "Left" (clothes by patterns do not move with the jiggle; the crowd rung has no build; no posture in the
anatomy or the ragdoll).

**In a scene**: a sitter (models/portrait.js) takes `body` (a design's key or `random`), `moves` (clips in turn, on
the spot) and the `gym` dress (ai/archetypes.js `dressedAs('gym', k, { top })`: shorts and trainers); the showcase
`bodyParade` sets seven designs and some random builds side by side.

## What an agent carries and wears (ai/agentKit.js, operator/kitGear.js; PLAN3 EV)

Chosen in the Rig's Agent tab under **Kit** (rig/agentKitPanel.js; [editor: the Agent tab](editor-and-tools.md#agents-and-squads-the-rig)),
kept where his kit and looks already go, drawn by the one figure and acting through the systems that were there: **no
parallel system** (docs/engine/engine-audit.md).

**Where it is kept.** His kit (ai/loadout.js) has one more field, `gear` (`KIT_FIELDS.gear`, an object: ai/agentKit.js
`normalizeGear` keeps only what was chosen, none no key, so an old kit, agent or scene file loads as it was): the hand, a
second weapon, the sheath and whether drawn, a spear's banner, the shield (kind, stuff, two colours, a design or a picture as
a data URL of at most `MAX_IMAGE`), tools (belt or hand), armour layers and their metal, what is worn over them and its
colour, footwear, a wand or a staff and where, headgear, a mask, accessories, limbs and a crutch. The hand weapons are
**primaries** of the one loadout (`PRIMARY`: a dagger, a short sword, a two-handed sword, a sabre, a rapier, a wakizashi, a
hand axe, a battle axe, a war axe, a spear with a banner, a halberd, a goedendag, a mace, a war hammer, a crossbow, beside
the longsword, katana, gladius, machete, spear, pike, bow and the firearms that were). His looks keep the skin's marks:
`marks` (tattoos: up to four, `normalizeMarks`), `jewellery` (now with a bracelet and nose, brow and lip piercings),
`freckles`, `bruises`, `blindEye`; scars go into his body's skin layer (`body.layers.skin.scars`, sim/bodyLayers.js:
the sculpt mode's own; `scarAt` makes one at a spot). So it goes with the agent into the library, a squad's men
(`agentToMan`, models/squad.js `squadMen`), the Groups, the scene files and the world's man.

**What it does** (ai/loadout.js `applyKit` → ai/agentKit.js `applyGear`; numbers in the tables of ai/agentKit.js):
- **Weight**: `kitMass` lists every piece (`gearItems`): a shield by its kind and stuff (a heater 3.5 kg in wood, a tower
  shield 11, iron-rimmed × 1.25), a gambeson 3.5 kg, mail 10, a breastplate 7, plate arms 4.5, plate legs 6, a great helm 3,
  tools and accessories, a second weapon, boots for footwear (barefoot lighter than the uniform's boots); so `mobility` and
  the paces: a knight in full plate over mail with a helm and a shield carries ~40 kg more, runs at < 0.8 × and tires > 1.3 ×
  sooner (test/agentKit.test.js).
- **Protection**: each armour layer stops blows by their class (`WEAPON_CLASS`: cut, pierce, blunt, arrow, pistol, rifle,
  fragment) at the zones it covers; `gearZones` makes them one armour level of zones (`m.gearArmour`: the chance a blow
  of a kind gets through every layer there, and the damage of one that does), read by sim/wounds.js `armourStops` before
  the loadout's own and by `wound`'s damage. A sword's cut, which went "where the plates are not", now meets the layers
  that cover that zone (mail on the arms and legs). Headgear by `HEADGEAR.stop` (`headPen`): the great helm narrows his
  view (`m.fovK` 0.45). Mail turns a cut (0.9), not a hammer's blow (0.1); a breastplate turns a pistol round half the
  time, a rifle's hardly.
- **The shield** (`m.shield`; `shieldStrike`): held before his left side. A missile from his front (the left more) at a
  zone it covers meets it through the one impact model (sim/ballistics.js `resolveImpact`, as the formations' shields do):
  its face (wood, hide, bronze, steel, polycarbonate: a new class `polymer`) and plies, longer the slanter; a glance, stuck,
  or through with what is left (its damage scaled by it). A steel shield stops a pistol round, not a rifle's; a riot shield a
  stone, not a bullet; a hide-faced kite shield an arrow. A blade he sees coming is blocked by its `block` chance (his
  skill), with the shield's sound (audio/blades.js 'shield'). Events `shieldHit` { outcome }, `shieldBlock`.
- **The weapons**: each hand weapon fights as the swords do (ai/soldier.js `swordFight`), its wound by its kind
  (sim/wounds.js `WEAPONS`: an axe chops, a mace's and a hammer's blows get through plate more, a bolt is an arrow harder).
  A crossbow, or a bow when he knows it, looses at range (the formations' one projectile, sim/formations.js `loose`:
  `MISSILES.bolt`); his tree's **throwing a blade** (kendo `throwBlade`) throws a dagger, a hand axe or a spear once from
  4–14 m (`MISSILES.dagger`, `handAxe`, `spear`), then he fights with the weapon in his other hand or his fists; **two
  weapons at once** (`dualWield`) adds to his parries with a second blade.
- **Limbs** (`limbEffects`): a paralysed leg ×0.38 his pace (×0.55 on a crutch), a weak one ×0.85; a dead arm takes his
  climbing and his two-handed grip (a two-handed weapon strikes ×0.6); both legs: he crawls. On `m.paceK` and `m.mob`, so
  every AI that moves him by them.
- **Tools**: a lantern or a torch is his light (`m.light`), a rope a coil (`m.ropes`), a crowbar a way through
  (`m.pry`), a pickaxe or a shovel digs (`m.dig`: the hooks; nothing digs yet), a gas mask worn `m.maskOn`; a wand's or a
  staff's focus (`m.spellFocus`).

**Drawn** (operator/kitGear.js; OperatorFigure.setLoadout calls `wearKitGear` once per design): procedural, every piece
from primitives, lathes, extruded outlines and tubes in the material library's stuffs; textures painted once on a canvas
(a shield's face by its design, or the chosen picture over its field, with scuffs and a darker rim; riveted mail; a
gambeson's quilting; lamellar's plates and lacing; a carnival or a ritual mask's paint). The weapons hang in the grip's frame
(`weaponModel`, the left hand the right's mirror: `gripFrame`); the shield before his left side on the chest, his left hand
on its grip (`kitPose`: the arm's two bones to it); the armour on his bones (the breastplate turned on a profile, the mail's
hauberk and coif, plate's pauldrons, couters, vambraces, cuisses, poleyns, greaves and sabatons); a cloak, a mantle, a
surcoat, a tabard and a hood cut by a pattern (sim/clothPattern.js) and draped over the armour (operator/clothFigure.js
`drapedPiece`, as the knight's tabard is). A blade sheathed by choice rides in its scabbard until he fights (the sword
clips); a dead arm hangs, a weak one sags, a paralysed leg is held stiff at the knee, the crutch upright under his hand
(`kitPose`, over the clip and undone before the next: `kitUnpose`). What the kit has of its own hides his outfit's
(`kitCover`: the knight's helm under a hat, the legionary's scutum when he carries another shield, the magician's staff);
his hair under a helmet, a hood or a balaclava (`kitHair`). **Tattoos** (`tattooArt`): each a box in his bind pose at its
spot (`SPOT_GEO`: the limb's axis, its radius, the side it faces), its picture one slot of an atlas, projected by the
operator's own program onto his bare skin only (operator/shader.js `TATTOO_ART`: four boxes, one texture; under his clothes
nothing). Piercings and a bracelet are jewellery (operator/rig.js `jewelMeshes`).

**By the ladder** (render/people.js `RUNG`): the small kit (pouches, a flask, a radio, the belt's buckle, a chalk bag, the
mask's feathers) at the close and near rungs only (`kitLadder`, from `applyLadder`); jewellery and piercings at the close
rung (as before); the helmet, the shield, the weapon, a mantle or cloak at every rung the figure draws, and in the crowd far
off (render/crowdFigures.js `kitLook`: his shield, a cloak or mantle as the coat's skirts in its colour, a surcoat's
colour, a helm's metal or a hat's brim, a hood, a balaclava's dark head, the metal of mail or plate; his weapon as before).
The kit's pose (the shield's grip, a dead arm) is done near the camera only (`fig.detail`); far off the blade's place is all.

**The showcase** `armoury` (src/scenarios.js; models/portrait.js `kit`: a sitter kitted as one of `KIT_EXAMPLES`):
twelve sitters kitted differently and two squads of kitted agents fighting (crusaders, a halberdier, a standard-bearer
against Vikings, axe-throwing raiders and a Flemish militiaman). In node over 70 s: shields blocked 4 blows, armour stopped
8, 4 parries, both raiders threw their axes, 2 men died; the step's median 2.8 ms.

API: ai/agentKit.js `HAND_WEAPONS`, `WEAPON_GROUPS`, `dualOk`, `SHIELD_KINDS`, `SHIELD_MATS`, `DESIGNS`, `TOOLS`,
`ARMOUR_LAYERS`, `ARMOUR_METALS`, `OVER`, `FOOTWEAR`, `WANDS`, `HEADGEAR`, `FACEGEAR`, `ACCESSORIES`, `LIMBS`,
`MARK_SPOTS`, `SPOT_GEO`, `TATTOOS`, `JEWELLERY`, `normalizeGear`, `normalizeMarks`, `gearItems`, `gearZones`,
`headPen`, `limbEffects`, `applyGear`, `shieldStrike`, `scarAt`, `KIT_EXAMPLES`; operator/kitGear.js `wearKitGear`,
`removeKitGear`, `kitPose`, `kitUnpose`, `kitLadder`, `kitCover`, `kitHair`, `tattooArt`, `tattooBox`,
`weaponModel`, `shieldModel`, `shieldTexture`, `toolModel`, `gripFrame`; render/crowdFigures.js `kitLook`.

Limits: the hand weapons fight with the sword's two clips (a cut, a thrust: an axe and a mace swing as a sword does; a
halberd and a pike are thrust as a spear); a thrown blade is the arrow's projectile (it does not tumble, it is gone after);
the crossbow is held as a sword and loosed from the aim clip; the shield is the chest's (it does not swing out to meet a
blow; its block is a chance), and the left hand reaches for its grip over whatever the clip does with it; barefoot and
sandals do not take off a sculpted soldier's boots (the clothes by patterns' bare feet do); tattoos project flat (a large one
round a thin limb stretches at its sides) and the spots are the average man's (a heavy build's skin stands a little off
them); the scars' slots are four (shared with bruises); a dead arm hangs by its bones only (no ragdoll); nothing digs with
a pickaxe yet.

### Worn objects: the library's, at attach points (FEAT-198; PLAN3 GU)

What he wears on his head and face and his small things are **📦 library objects, one copy**: an edit in Objects is
what every figure wears (a new revision of the entry: the wearers dressed again, `onWornReady`).

- **Attach points** (public/examples/rigs/human.rig.json `rigs.human.attach`; rig/attachPoints.js): head, eyes, face,
  ears, neck, chest, back, belt, hips, wristL/R, handL/R, fingerL/R, thighL/R, footL/R, each `{ label, bone, at [m],
  rot [°] }`, the bone one of operator/rig.js BONES or `headFrame` (the sculpted head's frame: x his left, y up, z
  forward, scaled with his head: a woman's, a child's). Edited in the Rig's Skeleton & IK ([editor](editor-and-tools.md#rig-files-every-items-rig-as-a-file-plan3-gr-feat-171-175-176)).
- **Kit items as objects** (ai/agentKit.js `KIT_OBJECTS`): head `hat` → kit/headgear/hat, `cap` → kit/headgear/cap, `nasal` →
  kit/headgear/nasal-helm (at `head`); face `glasses` → kit/headgear/glasses (clear), `sunglasses` → kit/headgear/sunglasses,
  `reading` → kit/headgear/reading-glasses (at `eyes`, small); accessories `watch` → kit/jewellery/watch (`wristL`), `ringL`,
  `ringR` → kit/jewellery/ring (`fingerL/R`), `necklace` → kit/jewellery/necklace (`neck`), `earrings` → kit/jewellery/earrings
  (`ears`). Their recipes are code (src/objects/kit/worn.js, headgear.js) written into the library by
  scripts/codeObjects.mjs (the hat, cap and helm with a decimated level). **Any object** worn at any point:
  `gear.worn` [{ object, at, name, offset, rot, scale }] (`normalizeWorn`, at most `MAX_WORN` 8).
- **Drawn** (operator/kitGear.js `wearObject`, operator/wornObjects.js `wornParts`): the object's meshes (its library
  file, the level asked: `wornFarLevel` its coarsest non-billboard one for far off; else its code recipe while the
  file loads) put on the point's bone (`pointMatrix`), merged by material with the rest of his kit and skinned into
  **one SkinnedMesh per material** (`skinMerge`). The merged buffers are shared by every figure dressed alike (a key of
  the kit, his head's frame, the objects' revisions and the points': `SHARED`), so a squad in the same kit uploads them
  once. Glasses' lenses take the traces (`traceGlass`, FEAT-197: `fig.glasses`, the hard layer on the lens).
- **The soldier's sunglasses** are no longer modelled into his sculpted head (operator/sculpt.js: his eyes of his
  own under them): the head marked `soldierFace` wears kit/headgear/sunglasses as an object by default (`wearDefaultFace`,
  `fig.faceWorn`) unless his kit says a face (`Face` *None* bare-faced, or other glasses), a gas mask or a helm that
  hides the face.
- **By the ladder**: worn small things (glasses, a watch, rings, a necklace, earrings, the default sunglasses) at the
  close and near rungs only (`kitLadder`, `K.small`); a hat or a helm at every rung (its far level beyond the near).
- **Weight and protection from the parts** (ai/agentKit.js `objectStats`, operator/wornObjects.js `wornStats`): the
  object's mass from its parts' material and volume (models/modelLibrary.js `solidMass`) or the entry's `kg`; a head
  object with metal armour parts stops by its stuff (`STUFF_STOP`: `m.headStop`, read by sim/wounds.js `headPen`),
  glasses shield his eyes (`m.eyesShielded`); the tables (`HEADGEAR`, `ACCESSORIES`) are the defaults when the object
  says nothing.

- **Cost** (measured before and after on the same machine: a count in node of a figure's kit meshes by rung, and
  Chrome at medium). A soldier with no gear: +2 draw calls at the close and near rungs (the sunglasses' frame and lens,
  once in his sculpt), none farther. A figure in a hat, glasses, a watch, a ring, a necklace and earrings: 11 near
  (each object's materials: before, 5 for what the tables drew), **2 beyond the near rung** (the hat's level; before
  3); four figures dressed alike share their buffers (11 geometries for four, before 20), dressing one more 5.6 ms
  (before 10.5; the first of a kind 39 ms, the objects built once). windowEntry (the squad) in Chrome: the frame's GPU
  16.8 ms (before 16.6), CPU 17.9 (18.0), draw calls up to 480 (480); near the squad 376 calls (373), GPU 55.8 ms
  (59.2). faceGallery (portraits to the far crowd): GPU 288 ms against 279 in headless Chrome (its frame is the
  hair's and faces' and was not changed here), calls up to 214 (195: the first run caught the figures still swapping).

API: rig/attachPoints.js `ATTACH_BONES`, `ATTACH_KEYS`, `attachPoints`, `setAttachPoint`, `nearestPoint`,
`normalizeAttachPoints`; ai/agentKit.js `KIT_OBJECTS`, `kitObject`, `normalizeWorn`, `objectStats`, `OBJECT_INFO`,
`DEFAULT_FACE`; operator/kitGear.js `kitAttachPoints`, `useAttachPoints`, `pointMatrix`, `wearDefaultFace`;
operator/wornObjects.js `wornParts`, `wornFarLevel`, `wornStats`, `onWornReady`, `setWornLoader`. Tests:
test/wornGear.test.js.

- **The rest of his kit as objects** (FEAT-198 part 2): shields (`SHIELD_OBJECTS`, kit/shields/*: the face painted
  with his device, the rim his metal), armour layers (`KIT_OBJECTS.armour`: kit/armour/gambeson, mail, lamellar,
  breastplate, plate-arms, plate-legs), the great helm, the gas mask (`KIT_OBJECTS.mask`; the soldier's `setMask` by
  `pointObject`), belt, harness, chalk bag. **Fitted** objects (`at: 'body'`): each piece named `"<label> @<bone>"`
  in bind space (`@headFrame`: the head's frame), `" (small)"` at the close rungs only (kitGear.js `wornPiece`);
  their kit's look applied at wear time (`armourDress`: mail rings, quilt, lamellae, plates of his metal; the coif
  off under a helm). Tests: test/kitWornObjects.test.js (bounds equal to the old code's, test/kitWornGolden.json).

Limits: cloaks, mantles, surcoats, tabards and hoods (pattern cloth), the military helmet (his sculpt), balaclava and
masks, three footwear kinds, the scabbard, crutch, banner cloth and crossbow string are still kitGear's code;
the looks' jewellery (`jewelMeshes`) is still drawn apart from the worn rings and necklace; a worn object is placed
rigid on one bone (a necklace does not drape); the cap lost its tint by the over-garment's colour and the nasal helm
its metal's colour (the object's own colours now).

### Garments of other figures: a piece worn by another (FEAT-204; PLAN3 HD)

A figure split into pieces in 📦 Objects (the pirate as a picture makes him: `creatures/humans/pirate`) gives his hat, jacket
and boots to another: each piece saved as an object **tagged as a garment** (📦 Objects › Pieces › 👕, or the
assistant's `promotePiece { garment: 'auto' }`), then worn by a human of the Rig (`kit.gear.garments`):

- **The tag** (objects/garmentTag.js `garmentTagFor`, on the entry as `garment`): its kind (`GARMENT_KINDS`: headwear,
  eyewear, top, shirt, vest, cloak, dress, trousers, skirt, footwear, handwear, belt, scarf), proposed from its name,
  else its place on the figure, the user's to change (the object's panel: 👕 Garment, kind and fit); what it covers,
  rigid or cloth, its layer and slot; the source figure's box and arms (`garment.source`), from which it is fitted.
- **Rigid** (headwear, eyewear: sim/garmentFit.js `rigidFit`): at the head's attach point, where it sat on his head,
  lifted off the wearer's crown if it would sink in.
- **Cloth** (the rest: `fitGarment`): taken bone by bone from the source figure's pose (his bones guessed from his
  box: `sourceFrame`) to the wearer's bind pose, a sleeve kept to its arm; fitted to the skin (pushed out, taken in to
  its ease, the hem loose), smoothed; weighted to his bones from the body (`weightsAt`); drawn as SkinnedMeshes on
  his skeleton with the fabric shader (operator/clothFigure.js `clothMaterial`), so it bends with his arms, crouches,
  walks and falls limp with him (FEAT-203). The fits are cached and shared between men wearing the same.
- **What it replaces** (operator/garmentWear.js `garmentFrame`): a top hides the soldier's plate carrier, headwear his
  helmet, any garment his pattern-cut clothes of the same slot (`garmentSlot`, `slotOfTemplate`).
- **His own clothes cut where covered** (operator/shader.js `coverCut`, set by garmentWear.js `coverOf` / `setCover`):
  not a stand-off. Each wear measures the fitted garments' height range on his bind pose; his own figure's material
  discards there, on his skinned meshes only (a mesh hung on a bone, his pack, rifle or helmet, is not cut): under footwear's top his own boots and feet (so no tan toe or sole shows through the pirate's
  boots), within trousers' range his legs' own cloth (not his skin), within a top's range his uniform's cloth. It is
  his bind-pose height (`vObj`), so it holds when he walks, crouches and falls limp; the far rung's lite material
  shares the same uniforms; a garment taken off clears it.
- **On and off** (ai/agentKit.js `KIT_ITEMS`, `kitItemOf`, `setKitItem`): his glasses (a library object at his eyes,
  FEAT-198: `gear.face` 'none' off) and his backpack (`kit.pack` 'none' off, the one he had kept in
  `gear.packWas` and put back on), his headset and his scarf (`gear.headset` / `gear.scarf` false: baked in his sculpt,
  so off his head and body are drawn bare: operator/rig.js `setBare` swaps his head and body meshes for the seaman's
  bare ones at his sculpt level, `BARE.load`, sculpted once and shared, his far meshes too; the boom mic goes with the
  headset; the bare head is shaven, so his sculpted stubble goes with it). The Rig: Agent › Kit › 🕶 On him, a toggle
  each; the assistant: `kitItem { name, item, on }` ("take off his glasses", "drop the backpack"; without `on`
  toggled).
- **His weather and traces**: the garments' cloth takes his wet and snow by the regions it covers and the stains,
  mud and sand of FEAT-197 (`K.traceMats`: traceFig.js `materialsOf`).
- **By the ladder**: near the object's own file, far its coarsest level (its LOD made when saved: `GARMENT_LEVELS`).
- **Where**: the Rig (drop it on him: the chooser's 👕 Wear; Agent › Kit › 👕 Garments of other figures), the
  assistant (`wearGarment { name, object, remove }`: "give the soldier the pirate's hat"), saved in the agent's kit
  (his file, the library) and worn again when he is loaded; at most `MAX_GARMENTS` 8, 0.6 kg each in his load.

API: objects/garmentTag.js `GARMENT_KINDS`, `garmentTagFor`, `normalizeGarment`, `kindByPlace`, `findGarment`,
`garmentSlot`, `slotOfTemplate`; sim/garmentFit.js `sourceFrame`, `mapPoint`, `fitGarment`, `rigidFit`,
`splitFitted`; operator/garmentWear.js `wearGarment`, `garmentFrame`, `unwearGarments`, `GARMENT_STATS`,
`clearGarmentFits`; ai/agentKit.js `normalizeGarments`, `MAX_GARMENTS`, `KIT_ITEMS`, `kitItemOf`, `setKitItem`; operator/rig.js `setBare`, `BARE`; objects/library.js `promotePiece`
(`garment`), `figureBox`; objects/kit/figures.js `pirateMesh`. Tests: test/garmentTransfer.test.js.

- **His own shape, cloth close up**: the fit is made on the body he is sculpted as (his flesh's muscle and fat
  layers, `growOf`; his proportions by his skeleton) and made again when that changes (`garmentFrame` returns
  'refit', kitLadder dresses him again); the fit's loose cloth (a coat's skirts) is a LiveCloth at the close rung
  within the quality's cloth tier (`stepGarments`, sim/clothDrape.js `clothLod`), skinned past it.

Limits: his own clothes cut by height bands (a garment lower or higher on one side than the other cuts by its range);
the headset and the shemagh come off as his head and body drawn bare, not as objects of their own; the pack is
his kit's own sculpted pack (its drop, pick-up, the dive's stowage and the antenna hang on it), not a library object; the source figure read as standing straight.

## Historic battle formations (ai/formations.js, sim/formations.js; PLAN3 EM)

Bodies of men that fight as one: the Roman cohort's shield wall and testudo, the phalanx and the pike square, the
steppe's horse archers in their cantabrian circle, and a line of archers loosing volleys. The logic is pure
(ai/formations.js: no three.js, no world; test/formations.test.js); sim/formations.js runs it on the world with the
shared systems (the one projectile and hit, the ballistics of a surface, riding, the flung body, the solid bodies).

| kind | what it is | spacing | pace (m/s) | its men |
|---|---|---|---|---|
| `testudo` | shields locked in front (the front rank), at the sides (the outer files), behind (the rear rank) and overhead (everyone else, tilted ~20° to the front like roof tiles) | 0.72 m | 0.75 | legionaries (scutum, pilum, gladius) |
| `shieldWall` | a line, the front rank's shields square, the second's high over their heads | 0.8 m | 1.1 | legionaries |
| `phalanx` | ranks of pikes (the 5.5 m sarissa): the first five levelled, the rest up; points only at its front | 0.95 m | 1.0 | pikemen (sarissa, a small aspis) |
| `pikeSquare` | rings from its edge inwards, the outer two levelled and facing out on every side | 1.0 m | 0.45 | pikemen |
| `cantabrian` | horse archers riding a loop (radius 16 m) whose near edge stays 32 m from the target | 7 m | 7 (a canter; 12 to catch up) | horse archers (composite bow) |
| `volleyLine` | archers in a line, a volley together every ~6 s, loosed high (≥ 26°) past 40 m | 1.6 m | 1.2 | archers |

**The drill** (`newFormation(kind, men, o)`, `order(F, what, arg)`, `stepDrill(F, dt, { rough, contact, underFire })`):
its slots (`drillSlots`: ranks and files in its own frame, the front −z; each slot a rank, a file, a face, a stance),
the men placed by skill (`placeBySkill`: the best in the front rank and on the outer files, the next best closing the
rear, the rawest inside), its centre and heading moved by the order: **form**, **advance** (in step, to a point or
straight on; turning towards it no faster than it wheels), **halt**, **wheel** (the whole front turned: 0.04 rad/s a
square, 0.06 a phalanx, 0.1 a testudo), **close**, **open** (the ranks out to 1.8× to throw the pila, closed again 6 s on),
**charge** (at its run), **retreat** (back, still facing the enemy). A man down is replaced by the next of his file
(`fillGaps`; the square's and the loop's rings from the ring inside); in action (under fire or at grips within the last
10 s) the front rank is relieved every 45 s (`relieveFront`: the first two of each file change places). Broken ground
under its front (the floor's rise across it, sim/formations.js `roughAt`) slows it and, for pikes, loses its order:
the cohesion drops, the hedge's reach with it, and some points go up.

**Shields by their angle and stuff** (`shieldNormals`, `shieldCover(F, k, d)`, `shieldStrike(F, k, d, v, E, rand)`):
each stance holds its shield (and a testudo's roof over the ranks in front): the best normal facing the missile (seen at
more than ~10° from edge-on) is struck, through the one impact model (sim/ballistics.js `resolveImpact`): the face it
meets (`hide` over wood: a scutum's, critical angle ~27° for an arrow's 50 m/s; 10% of it the iron boss; an aspis bronze)
decides a glance; else the plies it must go through, longer the slanter it comes (a scutum ~74 J square on: a 80 J war
arrow pokes its point through and does no harm, `HARMLESS` 20 J; a pilum's 320 J comes through and wounds). Raw men's
shields are not locked edge to edge: a gap one time in 2–3 (0.04 + 0.4 × (1 − drill), more with the cohesion lost).
`MISSILES`: an arrow 65 g at 50 m/s, a pilum 2 kg at 18 m/s, a sling stone 50 g at 30 m/s.

**The hedge of pikes and the horse** (`pikeFront(F, p)`: how far a point is from the points on a face that has them; a
phalanx none at its flanks or rear; `horseAtPikes(v, dist, will)`): a horse notices the points 6 m + 0.8 s of its way
off; if it can stop (v²/2a, a = 6.5 m/s²) it refuses: it rears and bolts away (ai/riding.js its spook); carried on (too
fast, or driven on: a barded war horse at the gallop one approach in four, less each time it has refused) it is impaled
among them: it dies, its rider is thrown over its neck (sim/flung.js `fling`), the pikeman it comes onto knocked down.

**The horse archers** (`circleGoal(F, k, t, target)`, `bowShot(p, yaw, target)`, `stepHorseArchers(F, dt, enemy)`): the
loop's centre stands out from the target on the side they came from, each rider spaced round it, the loop ridden the way
that has the target on his left (the bow hand's side) as he passes its near edge; he shoots as he passes ('left', the
target 12–75 m off and on his left), and the next takes his place. When the enemy comes out at them (its pace towards
the loop over 1.5 m/s) they **feign a retreat**: the loop slides away at 7 m/s for 9 s, shooting back over the rump (the
Parthian shot: 'back', the target behind him), then they turn and circle again; when it breaks they **close** on its
fleeing men with the sword. On the world each rider's horse is ridden to his point (ai/riding.js `rideHorse`: its gaits,
its turning), his arrow led on a moving man and spread by the range and his skill.

**Morale** (`stepMorale(F, dt, { hits, blocked, losses, flank, charge, contact, victory })`): wounds, men lost, the din
of missiles on the shields (the raw only), cavalry charging it (a pike formation shrugs it off), a threat at its flank,
being at grips, each take it down, the more the rawer the men; quiet, drilled men get it back. It breaks below
0.12 + 0.28 × (1 − drill), or with too few left: its men run from the enemy (still the formation's: away at a run, the
arrows still finding them).

**Members by skill**: the skill tree's **Drill** discipline (ai/skills.js: close order; the shield wall; the testudo; the
pilum; pike drill; the pike square; horse archery (needs riding and the bow); command of a formation); a man's drill for
a kind (`drillSkill`) is that discipline's share with its node for the kind most of it; the formation's drill is its
men's mean. The archetypes `legionary`, `phalangite` (a pikeman) and `horseArcher` (ai/archetypes.js: their sculpts,
kits and outfits) and the agents Legionary, Pikeman and Horse archer (ai/agents.js).

**In the editor** (👥 Groups): the kinds **Cohort** (foot in close order) and **Horse** (a troop of riders); the six
shapes beside the line, wedge, column, circle, herd and cloud (ai/groups.js `FORMATIONS`, `formationSlots`: the leader
at the origin as in the others); the behaviour **Drill** (`behaviour.drill`: its first order, the next and after how
long; the threat is its target) played in the preview (ai/groupBehaviour.js `drill`: each man walked to his slot, turned
to its face, posed in its stance); presets Roman cohort (testudo), Pike square, Horse archers. Placed in a scene the group
is a formation in Play (models/agentGroup.js → models/formation.js, its men as designed). The **Formation** object
(models/formation.js) on its own: kind, men, men abreast, side, drill (raw, regular, veteran, mixed), facing, first
order, then, after, target.

**On the world** (sim/formations.js `stepFormations` every step, after the animals and before the flung bodies): the men
of one formation object (`e.drill`: key, kind, slot, orders, target) made into a formation once, taken from their own AI
(`actTask 'drill'`, `guardCtl`: the renderer plays `e.anim`; nor enlisted in the guards' squads) and its riders' horses from sim/mounts.js (`cav.drill`: it
places the riders and leaves the reins here). Its orders on their timeline (the next after `after` s: advance and charge
on the target or the nearest enemy formation); the drill's own answers: a cohort with pila opens its ranks at 24 m, its
first two ranks throw, it closes and charges 7 s later; a column galled by horse archers (4 wounds within ~15 s) goes out
after them for 12 s, then on its way; a line of archers looses its volleys at the nearest enemy formation in 8–150 m.
Missiles are plain arrows of the one projectile (`loose(sim, by, from, to, o)`: w.projectiles `type: 'arrow', plain`
(no burning rag, gone when it strikes a man or a shield, lying 15 s where it lands), its flight solved for its speed and
elevation) and hit the one way (ai/enemies.js `hit` → `drillHit`: a glance flies on off the shield, a man's own
formation is not hit by its own volleys). The front strikes what is within its reach (a sword 1.5 m, a levelled pike
4.4 m) in front of it. Events: `order`, `volley`, `pila`, `shieldHit` { outcome: glance | stuck | through }, `drillStrike`,
`horseRefuses`, `impaled`, `formationBroken`.

**Drawn** (operator/rig.js): the clips `shieldFront`, `shieldOver`, `shieldHigh`, `shieldRest`, `shieldSide`,
`shieldBack`, `pikeLevel`, `pikeUp` (each with a `…Walk` in step but `shieldHigh`, `shieldRest`), `pilumThrow`, and on
horseback `horseBow` (drawn to his left) and `horseBowBack` (turned back over the rump); the outfits `legionary` (galea,
lorica's bands, the tunic's skirt, the scutum), `phalangite` (bronze helmet, linothorax, aspis, the sarissa) and
`horseArcher` (cap, quiver); the shield and the pike are the outfit's, held where the clip's stance holds them
(`setDrillStance`, `DRILL_HOLD`). Far off (or past the full figures' cap) a formation's men on foot are the far crowd
(render/crowdFigures.js), a shield on their arm.

**Cost** (the showcase's armies: 133 men and 8 riders in five formations, 6 knights): the formations' own step
0.1–0.4 ms in node, 1–1.5 ms in the browser. A formation's men are no guards (ai/enemies.js `enlist` leaves out
`e.drill`): enlisted, the 139 made 13 squads of four, each looking at every enemy every step (535 ms a step in node;
41 ms without). Far off, or past the full figures' cap (render/people.js), its men on foot are the far crowd; the frame
on the laptop: PLAN3 EM.

**The showcase** `battleFormations` (src/scenarios.js; its film: 🎬 Movie or `?scene=battleFormations&as=movie`): the
cohort in testudo advancing under a line of archers' volleys, the pike square holding against six knights, eight horse
archers circling a column on the march.

API: ai/formations.js `DRILLS`, `ORDERS`, `SHIELDS`, `MISSILES`, `drillSlots`, `newFormation`, `order`, `stepDrill`,
`slotWorld`, `fillGaps`, `relieveFront`, `stepMorale`, `shieldNormals`, `shieldCover`, `shieldStrike`, `pikeFront`,
`horseAtPikes`, `circleGoal`, `bowShot`, `stepHorseArchers`, `drillSkill`, `placeBySkill`; sim/formations.js
`stepFormations`, `drillHit`, `loose`, `FORMATION_COST`.

Limits: the men inside a testudo cannot fight out of it (only its front rank strikes, and only when it charges); a
phalanx is tested falling apart on broken ground (test/formations.test.js) but the showcase's plain is flat; the far
crowd's figures carry a shield but no pike; a man's shield is the stance's, not a body of its own (a missile glances by
the stance's normal; nothing knocks a shield aside); horses do not mill and push against the square (they refuse, bolt
and come again); the horse archers' loop meets the world's edge as a wall.

## Crews at stations on a moving object, orders as data, working a machine (PLAN3 GO)

A group can man a vehicle: its members stand at **stations** in the object's own frame, are set to work by **orders**
that are data, and work it through its **machine** (its pivots and controls by name) by their clips' acts. The ship's
crew is the first (docs/engine/vehicles.md, *The frigate's crew*); the submarine's men have home stations too.

- **Stations** (ai/stations.js): a provider names an object's stations in its frame (`registerStations(test, list)`;
  `stationsOf(obj)`, cached; `stationAt(obj, id)`; `matchStations(obj, pattern)`: `*` within a dot, `**` across). A
  formation slot `station:<id or pattern>` (the `stations` formation of ai/groups.js; its `slots` kept only when given)
  puts a member there (`slotStations`, `m.stationSlot`); where it is in the world is `obj.toWorld` of it
  (`stationWorld`, `memberWorld`), so the man goes round and heels with her; `holdStation` walks him back to it.
- **Orders** (ai/orders.js): `{ id, order, priority, when, arg, o, claim { role, strict, n, min, near }, do, drives {
  control, by: 'share' | 'man', rate, ratePerMan, max }, preempt [{ after, below }] }`. `normalizeOrder` fills it;
  `mergeOrders(defaults, group's)` field by field; `pickMembers(men, spec, { busy, at, t })` takes the free (by the
  claim's roles in order, then nearest), then men off tasks of a lower priority (none counts 0) as its `preempt` rules
  allow with time; `driveRate(drives, have, need)` the rate the control is driven at; `whenHolds(when, ctx)` for a
  standing order. A group's `behaviour.orders` (kept only when given) is merged over its vessel's.
- **A machine** (ai/machineOps.js): `machineOf(obj)` its `{ pivots, controls }`; `operate(machine, binding, ctx)` for
  a binding `{ act, control, args, with }` (a control called) or `{ act, pivot, set | by }` (a pivot set or moved,
  clamped); `actHandlers(bindings, ctx)` makes the plan step's `on` table so a clip's act strikes it; `drivePivot`.
- **Short-handed** (ai/crewSkills.js `shortHandedK(have, need)` = (need / have)^0.7 in [1, 2.6]; `crewTimeK` = `timeK`
  × it): a crew short of men takes longer.
- **Group files**: a group's `behaviour.vessel` (`frigate`, `submarine`) makes it a vessel's crew: placed
  (models/agentGroup.js) it is the vessel carrying it (groups.js `groupVehicles`). In the library: *Ships’ crews*,
  frigate-crew and gun-crew (src/ship/crewGroups.js).

## Known limits

What the people and the AI do not do yet, and what still looks wrong (moved from docs/TODO.md on
2026-11-28; the ones to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The period figures (operator/garment.js: clothes drawn on the skinned body, faces painted): they are still the soldier's sculpt underneath, so a seaman's or a gentleman's legs keep a trace of the combat trousers' thigh pockets and knee pads (pulled in, not gone) and his feet the boots shrink-wrapped onto the bare body's feet (operator/rig.js `bareFeet`; shoes and bare feet painted on them); the shoulders are the soldier's (broad, padded); the coat's skirts are one skinned shell (no cloth simulation: in a deep crouch or a stride a thigh can show through); the folds are bump only (the silhouette is the body's); hats, kerchiefs and a woman's shawl are still rigid pieces on the bones (the keeper's apron, a woman's long skirt and the knight's tabard are draped patterns: [his clothes by patterns](#his-clothes-by-patterns-simclothpatternjs-simclothdrapejs-operatorclothfigurejs)); the eyes are real now at the full and game spacings (operator/faceRig.js: eyeballs, lids, the mouth cut; painted only on the far and low sculpts; the mouth's corners sealed since faces2: PLAN3 BV). A sculpt of its own for the bare body (no pockets, no boots, a neck and shoulders of a civilian, the real eye opening) would take these away. The clothed figure costs ~25 % more GPU time per covered pixel than before (figure lab, five figures filling the frame: ~57 → ~71 ms on the shared machine), with half the draw calls (81 against 172).
- Weapons as things (PLAN3 CV, node-tested): the AI never makes a tactical reload and its grenadiers do not use the under-barrel launcher; your first-person arms are blocks and the reload is the gun tipping (no hands on the magazine); the ghillie suit is not drawn on the figure and its camo is not tied to the green round him; the scope is the camera's zoom with an overlay (no lens distortion, no range card); only your rounds past 100 m are bent by drop and wind (the AI's long shots are hitscans: he is taken to dial the range).
- X-ray / echo vision draws the anatomy's simple pose per stance (standing, crouched, lying): the
  arms hang at the sides even when the figure holds its rifle up. Drive it from the figure's
  animated bones instead.
- Intel board (ai/intel.js): a drone sees what is under it in the open (40 m round its point; no line-of-sight test from its height). The monitor wall (render/commandWall.js, node-tested) draws the scene again from each man's eye with no night-vision or infrared look; the command's guns (ai/artillery.js) are off the map (no battery to find or knock out), their shells fly from 420 m up-range (not from the guns themselves) and sound as rockets.
- Sculpted archetypes (ai/archetypes.js SCULPTS): the plate armour (a knight's helm and breastplate, a samurai's dō) is still the outfit's pieces on the bones, not sculpted or draped; a sculpt's first drape takes seconds on the main thread (sim/clothDrape.js; cached per design and build after it).
- Fire support (ai/fireSupport.js): the air strikes are rockets put on the mark (the helicopter's from
  where it is; the jet's from an off-map run, a flight of the side ordered to engage as well); a
  helicopter is not flown on the run itself; the command's guns are ai/artillery.js's (off the map); "cornered" is from walls round the enemy
  or a team on its other side, not from the ground's escape routes.
- Wire cutters (ai/wireCut.js): the cut is drawn by the work clip only (no cutters in his hand).
- Gas thrown back: you pick it up and throw it at once (no held canister, no burn of your hand
  beyond a little health).
- Magic (ai/magic.js, ai/weatherMagic.js, ai/magicAI.js): a man held by telekinesis is drawn standing (no struggling clip); the
  magician does not teach his spells to you (yours are your skill tree's).
- What can happen to a body (PLAN3 DF): a severed part is a simple limb of his clothes' colour, not his
  figure's own skinned mesh cut off; a crushed part is squashed by its bones, not dented by the blow;
  the burning man's roll is the side roll on flat ground; the dust cloud is not drawn of its own (the
  blast's puffs are what shows) and a sandstorm's dust is the sand's flux where he stands; you do not see
  your own shimmer; the unseen without the post pass are hidden still and seen running; the AI does not
  shield its eyes from a flash or put goggles on in a storm.
- ~~While the figures load (render/enemies.js: the low-poly stand-ins, render/crowdFigures.js), a man
  thrown by a throw flies upright~~ (PLAN3 EK: a flung man's stand-in is posed from his body, the
  ragdoll's bones near the camera, his point body's tilt far off: sim/bodyRagdoll.js `pointBones`).
- The full figures take minutes to come in headless on the loaded workstation (their sculpt's
  results wait for the page's main thread; [people-and-ai.md](#while-the-figures-load-the-stand-ins-rendercrowdfiguresjs)):
  a still taken on a fixed time shows the stand-ins. Wait on `window.fire.figures().ready` (the
  capture helper's `FIGS=<s>`). (`opLoading` is reset 5 s after a failed load, and tried again.)
  (renderPerf: `ready` now false for a crew that has not looked or started loading
  (render/frigateCrew.js crewReady); `ms` says how long the sculpt and the compile took; the
  figures' programs compile before the first is drawn, the stand-ins meanwhile. The dock's
  shaders are much smaller (the point lights a loop, render/lightLoops.js; the library's sampling
  and the figures' noise loops bounded by uniforms) but a program still takes seconds on D3D.)
- The stand-ins (render/crowdFigures.js) have no arms that hold anything: a captain's papers float
  at the pose's point beside his stand-in until his full figure is drawn.
