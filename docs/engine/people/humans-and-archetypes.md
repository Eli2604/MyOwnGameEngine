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

**Use:** the squad model's *Deployed as* sets a team's archetype; each man can be another in the Men list
(*Deployed as*). In the Rig: the **Skills** tab's *Deployed as* (kit, outfit and preset skill tree).

**Files:** `src/ai/archetypes.js` (archetypes, `archetypeOf`, `archetypeKit`), `src/operator/rig.js`
(`setOutfit`, `greatHelmGeometry`), `src/models/squad.js` (team and per-man archetype)

History: [PLAN1 §3b Archetypes](../../plans/PLAN1.md#3b-archetypes-l-for-the-first-visual-pass-content-can-grow-afterwards)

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

**Use:** the furnished house's family (models/actor.js `dress: 'civilian'`), a civilian car crew (ai/battle.js; a
coat under 5 °C, e.g. the winter morning's driver), the crag's climbers (models/climber.js) and a portrait sitter's
`gym` dress (models/portrait.js) wear them.

**Limits:** no sculpted body for them (a man's `body` is also his ragdoll's in a crash).

**Files:** `src/ai/archetypes.js` (`dressedAs`, `CIVIL_KIT`), `src/models/actor.js`, `src/ai/battle.js`,
`src/models/climber.js`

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
  knights, samurai, magicians... without looks of their own are drawn with theirs (models/squad.js; soldiers keep
  the painted uniform and their side's colour).
- Near the camera the garments and the groom are drawn (operator/clothFigure.js, operator/hairGroom.js), and the
  outfit's cloth-like pieces (a robe's cone, a sash, the old tabard; `userData.clothLike`) give way to them; the
  plate, the helm and the staff stay the outfit's pieces.
- Far off and in crowds the cheap path is kept: painted clothes, the outfit's pieces, the stand-ins.

**Files:** `src/ai/archetypes.js` (`SCULPTS`, `sculptKeyOf`, `sculptOf`, `sculptedLooks`, `sculptBody`),
`src/models/squad.js`, `src/operator/clothFigure.js`, `src/operator/hairGroom.js`

**Limits:** plate armour (a knight's helm and breastplate, a samurai's dō) is still the outfit's pieces on the
bones, not sculpted or draped. A sculpt's first drape takes seconds on the main thread (sim/clothDrape.js; cached
per design and build after it).

History: [PLAN1 §3b Archetypes](../../plans/PLAN1.md#3b-archetypes-l-for-the-first-visual-pass-content-can-grow-afterwards)

## The operator figure

Every human is drawn as a sculpted, rigged figure (`src/operator/`), built once in the browser (in workers, a few
seconds) and shared by all who use the same sculpt; until it is ready (and in Node) low-poly stand-ins are drawn
([city-and-crowds.md](city-and-crowds.md#stand-ins-while-the-figures-load)).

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
  the Rig workbench (models/humanZones.js holds the table's keys; sim/zoneTables.js, sim/itemZones.js) scale a
  wound by their × over the table's, add zones hit first, and play a changed zone's effect when its hit points run
  out (sim/wounds.js `zoneEffect`: bleeding, on fire, slowed, an arm useless, dead).

**Files:** `src/operator/sculpt.js`, `sculpt.worker.js`, `sculptCache.js`, `shader.js`, `rig.js`, `ragdoll.js`;
`src/models/humanZones.js`, `src/sim/zoneTables.js`, `src/sim/itemZones.js`, `src/sim/wounds.js`.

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
- **Looks**: clothing (colour, camouflage, period garments), hair and beard, skin and age, tattoos, chains, ropes.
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

More on the Rig's panels: [editor: Agents and squads (the Rig)](../editor-and-tools.md#agents-and-squads-the-rig).
