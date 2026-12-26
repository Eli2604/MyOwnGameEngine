# Magic

Spells drive the world's physics, not hit points. Each is an act of the Magic branch of the skill tree
([skills-and-gear.md](skills-and-gear.md#skill-tree)), costs focus and has a cooldown; men of the world, the AI
magician and you cast them. What they do to bodies (fire, thrown men) is in
[weather-and-harm.md](weather-and-harm.md); the gravity and time zones themselves in
[physics-and-sound.md](../physics/gravity-and-time-zones.md#gravity-and-time-zones).

## Spells, focus and telekinesis

Focus: `m.focus`, 0..100 (`FOCUS_MAX`), back at 6 a second (`FOCUS_REGEN`). A spell not learnt, without the
focus or before its cooldown is not cast (`whyNotSpell`).

| spell | cost | cooldown | what it does |
|---|---|---|---|
| Fire bolt | 20 | 1.2 s | flies where you aim (28 m/s, 30 m); where it strikes it lights what will burn there, nothing else |
| Gust | 18 | 2.5 s | a blast of air from the hands for 1.4 s (a jet in the air grid): blows candles out, pushes gas and smoke, sways webs |
| Ward | 30 | 8 s | a wall of mist (5 m) across where you point; nobody sees through it |
| Blink | 25 | 5 s | you are at the furthest free spot in sight on that line, up to 9 m (`BLINK_R`) |
| Invisibility | 40 | 20 s | see [Invisibility](#invisibility) |
| Pass through | 30 | 6 s | see [The pass-through spell](#the-pass-through-spell) |

- **Telekinesis** (ai/telekinesis.js): I takes hold of the loose body nearest your aim (debris, a chunk
  knocked off, a part torn off a car) and holds it in front of you on a spring (it swings and catches on
  things); I again throws it. The most you can lift goes with skill (`MAX_KG`: novice 20, regular 60, veteran
  140, elite 300 kg); holding drains focus by its mass, and at none it drops.
- **Telekinesis on people** (its own node, tier 4): a man nearer your aim than any loose body is lifted off
  his feet, his middle on your aim 2.5 m out and his feet never under 1.1 m off the floor (`personHold`: aimed
  at his chest he is up, not a hand's breadth off it), helpless while held; let go he drops, thrown he flies as
  a thrown man does (ai/thrown.js: into what is there, down, rolling, hurt by it).
- The Magic branch also holds the spell book's nodes (ai/bookMagic.js: *pull objects in, vanish them*,
  *force push*, *shield round himself*).

**Use:** on foot, **U** picks the next spell (Shift+U the previous), **I** casts it where you look; for aimed
spells hold I (see [Spells aimed at a place](#spells-aimed-at-a-place)).
**Files:** `src/ai/magic.js` (`SPELLS`, `castSpell`, `stepMagic`), `src/ai/telekinesis.js`.

## Weather and the day

ai/weatherMagic.js; nodes under Gust, Ward and Clear sky. Each drives the real weather settings
(sim/weather.js), eased in over 6 s (clouds gather, the wind rises).

| spell | cost / cooldown | effect |
|---|---|---|
| Storm wind | 40 / 25 s | 16 m/s the way he points |
| Call the fog | 35 / 25 s | fog |
| Clear the sky | 40 / 30 s | clear sky |
| Call the rain | 45 / 30 s | a 90 mm/h downpour: it puts a fire out |
| Call the snow | 50 / 40 s | below freezing, falling |
| Call the hail | 55 / 40 s | the weather's real hail ([sim/hail.js](../weather/snow-ice-and-hail.md#hail)): 30 mm/h of 30 mm stones, a storm sky, cold rain and gusts |
| Turn the day | 60 / 60 s | the clock on to dawn, noon, dusk or night (round the night if it has to) |

Global by default; `local`: a weather zone 60 m across (`LOCAL_R`) round the caster or at the aimed point
(its rain, fog, temperature, and the hail spell's hail). In the browser the spells change the settings the
panels show (src/main.js `sim.weatherSettings`) and the sim's weather is made again from them.

**Files:** `src/ai/weatherMagic.js`.

## Casting and its look

operator/rig.js `castSpell`, `castSky`: the staff thrust out along the cast; for the weather and the day both
arms raised to the sky, head back, while the clouds gather. render/spellFx.js: the glow at the staff's head in
the spell's colour (and its light), a fire bolt in flight with its trail, a blink's flash, a gust's streaks, a
ring of cloud swirling up and widening over him while the sky turns.

**Files:** `src/operator/rig.js`, `src/render/spellFx.js`.

## The magician in a fight

ai/magicAI.js: a man deployed as a magician casts what fits every 0.6 s, if he has learnt it and has the focus:
- rain on a fire burning by him;
- hurt and pressed: fog round him and a blink away;
- by day with the enemy about and not onto him: night (once a fight);
- a fire by him with the enemy beyond it: a storm wind driving it at them;
- an enemy at arm's length: lifted and flung, or blown back by a gust;
- an enemy in sight within 26 m: a fire bolt at his feet.

Zone spells come first (ai/zoneTactics.js, before everything but rain on a fire): stasis on a grenade coming
in; a dispel of the enemy's zone over his own; heavy (or stasis) on a man charging him; lift on a man on a roof
or out of sight in cover; a well in the open between him and two in cover together; weightless on three
bunched; slow on three crossing open ground; haste round two of his own going in; stasis on a fire spreading
by him. Invisibility and pass-through choices: see their sections.

**Files:** `src/ai/magicAI.js`, `src/ai/zoneTactics.js`.

## Gravity and time

ai/zoneMagic.js; nodes under Telekinesis, Blink and Ward.

| spell | cost / cooldown | effect |
|---|---|---|
| Weightless | 30 / 12 s | gravity 0 |
| Light gravity | 20 / 10 s | 1.6 m/s² |
| Heavy gravity | 30 / 12 s | 30 m/s²: pinned |
| Lift | 35 / 14 s | 7 m/s² up |
| Gravity well | 40 / 16 s | 12 m/s² to its middle |
| Gravity push | 35 / 14 s | 25 m/s² out, falling off as a blast spreads: full to 0.6 of its circle, then 1/d (sim/gravity.js `PUSH_CORE`); its zone half its soft edge past the circle; a man thrown out lands rolling (sim/zoneBodies.js `LAND_ROLL`) |
| Slow time | 35 / 15 s | a quarter speed |
| Haste | 35 / 18 s | twice the speed |
| Stasis | 50 / 25 s | frozen |
| Dispel | 15 / 3 s | the spell zone nearest his aim ends (or a fluid doorway, see below) |

Each is a sphere on the point he aims at (or along his aim to the first solid) or round himself (`self`); its
radius × (0.7 + 0.6 s) and duration × (0.6 + 0.8 s), s his share of the Magic branch (8–9 s at none for those
that last, about 20 s at full skill; lift and push short); it comes on over 0.4 s and goes over 0.6 s. Costed,
cooled down and cast with the spell clip and its flash like the rest.

**Men in the zones** (sim/zoneBodies.js, sim/timeZones.js): weightless they float off their feet, drift, grab
holds and pull themselves out (their AI off till they land); light, they jump higher and fall slowly; heavy,
slowed; pinned, flat; their way-finding keeps out of a zone they would float or be pinned in. In a time zone
they and their clips run at its rate, held in stasis.

**Use:** U / Shift+U to pick, I to cast where you look (player/walk.js).
**Files:** `src/ai/zoneMagic.js`, `src/sim/gravity.js`, `src/sim/timeZones.js`, `src/sim/zoneBodies.js`,
`src/render/zoneFx.js`.

## Invisibility

ai/magic.js `castInvisibility`, `stepInvisibility`; the Magic node *Invisibility* (tier 3, after Ward; cost 40,
cooldown 20 s).
- On himself (or you on yourself), or aimed: everyone of his side in his circle. Lasts 12 s × (0.7 + 0.8 skill).
- `e.invisible` { k (fading in 0.6 s, out 1 s: `INVIS_FADE`), until }; a shot of his own (muzzle flash) shows
  him to 35 % for a moment.
- Perception (ai/perception.js `invisK`, `INVIS`): still, 2 % of him shows and only within 2.5 m; moving,
  12 % + 6 % per m/s (at most 60 %), out to 30 m: noticed slowly, close.
- Heat sights (thermals: `m.thermal`, the squads' gear; `prof.heat`) see him as ever; dogs smell him
  (sim/dogs.js never looks).
- AI: a squad with an unseen enemy within 80 m switches to thermals; a hurt magician pressed casts it on
  himself if the man on him has no thermals on (ai/magicAI.js).
- Drawn: his figure hidden; render/post.js's senses pass bends the picture behind his outline (a capsule from
  feet to head, a flowing noise, a faint bright edge where it bends most): faint still, strong running; the 4
  nearest within 80 m (render/bodyHarmFx.js). Without the post pass (the low tiers): hidden when still, seen
  running.

**Limits:** you do not see your own shimmer; without the post pass the unseen are simply hidden still and
seen running.

## Spells aimed at a place

ai/magic.js `SPELL_AREA`, `spellArea`, `spellAim`, `areaCost`, `affordR`;
`castSpell(host, m, spell, { at, r })`. Each spell's circle:

| spell | r0 | rMin–rMax | range |
|---|---|---|---|
| Fire bolt | 0.6 m | 0.4–3 | 30 m |
| Gust | 1.5 | 1–4 | 12 m |
| Ward | 2.5 | 1.5–6 | 20 m |
| Invisibility (`law: 'area'`) | 2.5 | 0.6–6 | 25 m |
| Pass through (`law: 'area'`, half the doorway's width) | 0.6 | 0.4–1.3 | 6 m |
| Local weather | 30 | 8–45 | 60 m |
| Gravity / time zone | by skill, ½–1.6× | | 30 m |

- The point is pulled in to the range, the radius clamped, the cost × r / r0 (at least 0.6); for `law: 'area'`
  × (r / r0)² (invisibility covers the people on that ground).
- No circle wider than a full focus pays for (`affordR`: spellArea caps rMax, `capped`; invisibility at
  ~3.95 m). The wheel that sizes your circle says its radius, cost, your focus and when it is the widest
  (walk.js `sayCircle`).
- Cast: a fire bolt flies to the point and bursts over the circle (fires round its edge, the men in it
  alight); a gust's jet reaches it, as wide as the circle; a ward as wide as its diameter; a weather spell a
  zone there of that size (ai/weatherMagic.js `o.at`, `o.r`); a zone spell that big (ai/zoneMagic.js `o.r`).
  The area is kept for its look while it lasts (`w.spellAreas`).
- **Drawn** (render/spellAreas.js): the targeting circle (a crisp ring, a dashed ring turning inside, a cross
  at its middle) and each area as a disc on the voxels' tops with a **fluid edge**: four octaves of noise, its
  domain warped by itself and carried round and outwards, a band of curls round a wandering rim, a veil
  inside. The gravity and time zones' spheres (render/zoneFx.js) flow the same way at their rim, at the zone's
  pace, with a disc under them.

**Use:** hold **I** to show the circle where you look (`w.spellAim`; red when it cannot be cast, with its
cost), the **mouse wheel** sizes it, letting go of I casts. Telekinesis and the global weather (storm wind,
turning the day) cast at once.

**Cost** (node, 40 men; laptop under load): idle 6–45 µs a simulation step, busy 80–370 µs (10 men burning,
10 blinded, a dust cloud, 6 parts flying; see [weather-and-harm.md](weather-and-harm.md#what-can-happen-to-a-body)).

**Files:** `src/ai/magic.js`, `src/render/spellAreas.js`, `src/render/zoneFx.js`, `src/player/walk.js`.

History: [PLAN3 phase DF](../../plans/history/plan3-da-dn.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled),
[PLAN3 phase DY](../../plans/history/plan3-do-dz.md#phase-dy--the-spell-halls-findings)

## The pass-through spell

A wall made fluid for a while (sim/passThrough.js). A Magic node (`passThrough`, tier 3 after Blink;
ai/skills.js), a spell of ai/magic.js (`SPELLS.passThrough`: cost 30 at its usual size, cooldown 6 s), cast by
a man of the world, the spell hall's magician, the AI (ai/magicAI.js) and you.

- **The area** (`planPass(w, eye, dir, { at, r, floor })`): where his aim meets a wall (the first solid on the
  ray within `PASS.range` 6 m of his eyes), a doorway 2r wide (r 0.4–1.3, 0.6 by default) and ~2 m high
  (`hMin`..`hMax` by r) from the floor he stands on, through the wall's whole thickness (at most `maxThick`
  1.6 m: it must open on the far side); on a floor or ceiling a square of 2r. Stone, brick, concrete, wood,
  earth flow; metal and glass do not (`flows`, by sim/ballistics.js's class: a steel wall refuses it, a steel
  bar in a brick wall stays).
- **Cost**: 30 × max(0.6, area / 2.4 m²) × max(0.6, thickness / 0.5 m) (a half-metre brick wall at r 0.6: 30;
  a metre of stone: 60; a 2 m doorway at r 1: ~80). **Time**: `PASS.dur` 14 s × (0.6 + 0.8 × Magic skill) ×
  its power (`host.passPower`), after `fadeIn` 0.6 s.
- **The world** (`castPassThrough` → `w.passAreas`, `w.passCells`): the voxels stay as they are (material,
  strength, the load they carry: sim/collapse.js sees nothing change); their indices are marked fluid in one
  set (`w.passCells`, null while there is none, so every check is one null test). Read by sim/undergrowth.js
  `passable` (guards' and player's solid tests, the squads' host, the nav grid's `blocks`) and sim/ground.js
  `groundAt` (with `through: 'plants'`, a walker's: no floor in it). Opening and setting push a `navChange`
  event, so sim/nav.js rebuilds its tiles there: paths (`pathTo`, the guards' lattice) go through it while it
  is open and not after.
- **Passing through** (`stepPassThrough`, from `stepMagic`): for men, you and dogs, each area keeps who is in
  it (`A.bodies`: s across, t up, depth into it). A face crossed gets a ring (`A.ripples`: face, place, time,
  strength; the first a crown); while a body is through a face, the face is pushed in round him (`A.dents`: a
  Mexican hat like sim/waterBody.js `pressCavity`'s, rim raised).
  - A walker wades: `passDrag(w, p)` 0.32 of his speed (the men's step in sim/simulation.js `menInPlants`;
    yours in player/walk.js; the spell hall's walked men in its director).
  - A round (sim/wounds.js `shoot`): up to its face, a ring in, `PASS.waterR` 1200 J lost per metre in it (a
    rifle round keeps ~2/3 through half a metre; a pistol's stops in ~0.4 m: `{ fluid }`), a ring out, and on
    from the far side as a round through a wall (`next`).
  - A thrown thing (sim/explosions.js: a grenade, a stone, a canister): slowed by `objDrag` (× e^−2.5 t) in it,
    a ring where it goes in and out (`passRipple`).
- **Its end**: at its time it sets over `setT` 0.8 s (`state` open → setting → set → gone); whoever is in it is
  pushed out to the nearer side (`passOut`; you via `w.passPlayerPush`). A dispel (ai/zoneMagic.js `dispelAt`:
  the nearer of a zone and a fluid doorway) breaks it (`breakPass`): it sets at once and whoever is in it is
  hurt (`PASS.hurt` 35: `host.hurt`, sim/flung.js `applyHarm`; you a hit). A thing thrown still in it when it
  sets stays set in the wall. `clearPass(w)` removes all at once (the spell hall's reset).
- **The AI** (ai/magicAI.js): a magician with a way to go (`m.passGoal`, an order: a film's, a script's) walks
  it (state investigate, his goal). `goThrough`: with a wall on the line within reach (`planThrough(w, from,
  goal)`: the first solid at chest height, flowing, thin enough) and the way round over 1.6 × the straight line
  + 4 m, or none (sim/nav.js `pathTo`), he faces it, casts and walks through. A magician who knows dispel
  breaks an enemy's open doorway within 12 m (`REACH.sense`: he senses the spell).
- **Drawn** (render/passThrough.js `PassThroughRenderer`, `view.passFluid`): its voxels hidden (F_HIDDEN, a
  geomVersion step, as a door's leaf is drawn in their place) and a slab in the area's frame instead. Its two
  faces are a grid (`TIER_SECTIONS.passFluid.seg` cells a metre) in the material library's material for the
  wall's stuff (render/materials.js: brick, stone, concrete, wood, texture showing), patched (`'passFluid'`):
  roughness down to a wet sheen as it turns fluid (the sky's light in it), a little see-through (a man in it a
  shadow), a soft ripple, the sim's rings and dents moving the faces (normals by the slope), its edge flowing
  (noise along it, a faint band of the spell's colour, by the flames' gain), a slow sheen over it; as it sets
  the ripples still; set, the voxels are shown again. Its program (one for every kind: the library's textured
  one with this patch) is compiled when a world comes (`view.passFluid.precompile`), and the voxels are hidden
  only once it is ready (`view.passFluid.ready`). Tiers: seg 28/22/16/10/6, rings 10/8/6/4/2, dents
  4/4/3/2/1, the sheen from medium up.

**Use:** U to it, I at the wall you look at; held, the wheel sets its width.

```js
import { castSpell } from './ai/magic.js';
castSpell(sim.magicHost(), mage, 'passThrough', { at: [x, y, z], r: 0.6 });   // → { ok, why }
import { passDrag, planThrough, breakPass } from './sim/passThrough.js';
mage.passGoal = [x, y, z];   // ai/magicAI.js: through the wall if the way round is long or none
```

**Showcase**: the spell hall's beat `spell:passThrough` (its scene file's film: cast at the stone wall's south
face, then a walk, a `shoot` and a `throwStone`): from in front of the stone wall he casts it, walks in and out of its far face, a
rifle round and a thrown stone go through it from the court, and it sets again; filmed over his shoulder, from
the side, from the far side, and as it sets.

**A new spell's beat** (FEAT-247 (8); cinema/spellBeats.js): a spell new in the skill tree (ai/skills.js, a magic
node) with no `spell:<id>` beat in the spell hall's film is offered in the 🎬 film pane ("New spells in the skill
tree", **✨ + Add the beats of …**): its beat made from the first spell beat, its spell swapped in, put before the
closing beat, the captions' "n/N" recounted.

**Cost** (node, a 40 × 40 m court, h 0.25, 20 men): the cast 2.4 ms (80 cells); `stepMagic` with an area and a
man in it ~11 µs a step (0.9 without); `groundAt` 0.15 → 0.24 µs a call while an area exists, `passable`
+~15 ns; the nav tiles round it rebuilt on the next query (a path through it 7 ms with the build). Renderer: one
slab an area (~2,000 vertices on medium), its update a few µs a frame.

**Files:** `src/sim/passThrough.js` (`PASS`, planning, the world, passing, end), `src/render/passThrough.js`,
`src/ai/magicAI.js`, `public/examples/scenes/spellHall/spellHall.scene.json` (its film).

History: [PLAN3 phase ER](../../plans/history/plan3-eo-ez.md#phase-er--the-pass-through-spell-a-wall-made-fluid)

## The spell hall

`?scenario=spellHall` (src/spellHall/): every spell seen one by one. A courtyard (walls of stone, brick, wood
and steel, a house with its door, a pond, straw training dummies, three brutes, two apprentices, a dog, a
brazier, things to lift) where a magician steps through the Magic branch's nodes in the tree's order, a film
beat each: its scene file's `film` (FEAT-244: data, played by the one film director through generic actions of
cinema/worldActions.js; a node added to the tree needs its beat in the file, test/spellHall.test.js says so).
- Each beat: the cast taken by name (`adopt`), the hall put back as it was (`restore`, cinema/hallReset.js: a snapshot of the weather, the spells' zones
  and areas, the solid voxels and the air, the rigid bodies, the men and the dog, restored), a caption with the
  spell and its node, its setup (a grey sky to clear, a zone to dispel, men walking into a zone, things tossed
  up), the cast at its target (`cast`: a Spot and a circle, `self`, a way, the hour; `grab` and `fling`: telekinesis
  takes the chair or a brute and throws it), time to watch it end, the camera over his shoulder at the target and
  then on it.
- The magician has no tree of his own (every act); the film holds him from the magic AI (magicAI skips a
  film's man).

**Use:** the film pane lists one beat per spell (a click plays from it); Esc hands the hall to you, everyone in
it on your side.
**Files:** `public/examples/scenes/spellHall/spellHall.scene.json` (`spellHall`: where everything stands; `film`),
`src/cinema/worldActions.js`, `src/cinema/hallReset.js`, `src/cinema/filmScript.js`.

History: [PLAN3 phase DW](../../plans/history/plan3-do-dz.md#phase-dw--the-spell-hall)

## Limits

- A man held by telekinesis is drawn standing (no struggling clip).
- The magician does not teach his spells to you (yours are your skill tree's).
