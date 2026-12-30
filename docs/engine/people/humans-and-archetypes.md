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

**Use:** the squad model's *Deployed as* sets a team's archetype; each man can be another in the Men list
(*Deployed as*). In the Rig: the **Skills** tab's *Deployed as* (kit, outfit and preset skill tree).

**Files:** `src/ai/archetypes.js` (archetypes, `archetypeOf`, `archetypeKit`), `src/operator/rig.js`
(`setOutfit`, `greatHelmGeometry`), `src/models/squad.js` (team and per-man archetype)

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
  knights, samurai, magicians... without looks of their own are drawn with theirs (models/squad.js). A soldier of a
  squad or a side without looks of his own wears his sculpt's uniform garments in his side's colour (WP-REBASE stage 2:
  ai/friendlyFire.js `sideUniform`, render/people.js dressNow); his far meshes keep the side's colour painted.
- Near the camera the garments and the groom are drawn (operator/clothFigure.js, operator/hairGroom.js), and the
  outfit's cloth-like pieces (a robe's cone, a sash, the old tabard; `userData.clothLike`) give way to them; the
  plate, the helm and the staff stay the outfit's pieces.
- Far off and in crowds the cheap path is kept: painted clothes, the outfit's pieces, the stand-ins.

**Files:** `src/ai/archetypes.js` (`SCULPTS`, `sculptKeyOf`, `sculptOf`, `sculptedLooks`, `sculptBody`),
`src/models/squad.js`, `src/operator/clothFigure.js`, `src/operator/hairGroom.js`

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
  the Rig workbench (models/humanZones.js holds the table's keys; sim/zoneTables.js, sim/itemZones.js) scale a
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

At low level the next opens take 0.09 s and 0.01 s. Still built on every open: the hair (its groom's cards and shells,
0.6–1.5 s in node), the clothes' drapes (in a worker), the close detail (`figureDetail.js` fineSkin) and the ICT head's
own processing ([known limitations](../known-limitations.md)).

**Files:** `src/operator/sculpt.js`, `sculpt.worker.js`, `sculptCache.js`, `shader.js`, `rig.js`, `ragdoll.js`;
`src/files/figureSculpt.js`, `scripts/bakeFigureParts.mjs`, `public/library/objects/creatures/humans/human/sculpt/`;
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
