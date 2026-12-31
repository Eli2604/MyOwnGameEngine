# Sound from physics

The sounds are synthesised, not recorded, and take their parameters from the state of their source:
struck solids by modal synthesis, fire by its heat release and fuel, flows by their speed, gunfire by the
round, the sea and the ship by what they do, and wooden floors that creak under a step.

Main files: `audio/physics.js` (the synthesis), `audio/sound.js` (the SoundScape that plays it),
`sim/materials.js` (`mechanics()`), `sim/fireAudio.js`, `audio/seaVoices.js`, `audio/introSound.js`,
`sim/boards.js`, `audio/footsteps.js`.

## The synthesis

- **Struck solids** (modal synthesis): each body rings at modes set by its material's stiffness and
  density (c = √(E/ρ)) and its size and shape (flexural f ∝ c·t/L², solid f = c/2L: bigger is lower,
  stiffer is higher), each decaying with the material's loss factor (τ = 1/(π f η): steel clangs for
  seconds, wood knocks, flesh only thuds). The contact time decides how high they are excited (hard on
  hard: bright). The level is 10·log10 of the radiated energy (a share of the impact's, by material).
  Glass and ice shatter into ringing shards, water splashes with bubbles at their Minnaert frequency
  (3.3 kHz at 1 mm), a very big impact adds a ground boom. Mechanical and acoustic properties per
  material: `sim/materials.js mechanics()` (also flesh, scales, feathers, a ceramic plate, kevlar, ice).
  The impacts that drive it: [impacts-and-quakes.md](../physics/impacts-and-quakes.md#impacts-force-damage-shockwaves).
- **Fire**, per burning region of the simulation (`sim/fireAudio.js`, gathered in the solid pass only
  while the sound runs):
  - the roar is turbulent combustion noise (~2·10⁻⁶ of the heat release, louder in wind), its spectrum
    peaking at ~160/√D Hz (a bigger fire rumbles lower), puffing at 1.5/√D Hz;
  - the crackle is a pulse train per material whose rate comes from its moisture (steam pockets
    bursting: most at ~20 %, less when soaked), resin (pine pops more than oak) and grain (grass
    crackles fast and small, logs seldom and loud);
  - paper flutters, books smoulder quietly, plastics and fuels whoosh; water on hot surfaces hisses by
    the steam made; metals tick as they heat and cool; a region flaring up all at once whoomps.
- **Flows**: the jet engine from its thrust (exhaust velocity, Lighthill's V⁸, Strouhal 0.2, the turbine
  whine from the spool speed), a breach in a hull from the pressure across it, a gas leak from its mass
  flow, wind (Aeolian tones), rain (drop rate, bubbles), the dragon's and the phoenix's wings from their
  area and beat, gunshots from the cartridge's energy, explosions from theirs.
- **Propagation**: inverse-square, the air absorbing the highs with distance, the speed of sound (a far
  crash comes late and dull), muffled through walls (line of sight) and under water.
- **CPU**: at most 28 one-shots at a time (a quiet one is dropped for a louder), three fire voices (the
  loudest regions, the rest merged), less detail with distance.
- **Debris landings**: at most `LANDINGS` (16) a step are heard (sim/vessels.js), so a strike's ejecta do
  not synthesise hundreds at once.

## Gunfire, rounds and what they hit

Every shot is a `shot` event (`sim/wounds.js shoot`): muzzle, where the round ended, weapon, its speed and
energy (`BALLISTICS`: rifle 910 m/s, MG 850, shotgun 400, a subsonic 9 mm 330).

- **The report** of every other gun is placed where it was fired: by its energy, late and dull from far.
  Your own shots are played by the walk-through. A suppressed shot is a dull cough at ~5 % of the gain,
  the supersonic crack still there ([suppressor](../physics/ballistics-and-blasts.md#a-bullets-flight-drop-drift-and-the-bullet-cam-simbulletflightjs-simcamroundjs)).
- **A round past you** (`audio/physics.js bulletPass`):
  - supersonic: its crack, the Mach cone sweeping over you (at (t + d/tan θ)/v, sin θ = c/v), before
    the report from the muzzle, louder the nearer it passes (an N-wave, ~d^−¾);
  - subsonic: a whizz falling in pitch, heard only within a few metres.
- **What it hits** (`audio/physics.js bulletStrike`; `audio/sound.js bulletImpact`), by the stuff, the
  angle and the speed ([bullets](../physics/ballistics-and-blasts.md#bullets-ricochet-penetration-embedding-simballisticsjs)):
  steel pings and clangs (a ricochet rings higher and longer), concrete and stone crack and patter, brick
  cracks duller, wood thuds with its fibres' crack, earth and sand thump, water plops, glass shatters.
- **A ricochet's whine** (`ricochetWhine`; SoundScape `whine`): the tumbling round's tone (1.5–3.8 kHz, by
  its speed) through the Doppler curve of its way past you (f/(1 − v_r/c), clamped at 0.6 c: up as it
  comes, sliding down as it passes), wobbling at the tumble's rate.
- **Rounds into people**: a smack, or the knock and ring of a plate that stops it. The knife and the fists
  have impact sounds too (the blades: [scene-and-voices.md](scene-and-voices.md#the-blades)).
- **Glass**: a breaking pane throws glinting shards (`render/shards.js`) that tinkle as they land.
- **Brass**: a case landing faster than 0.7 m/s is a `brassTick` (brass on what it hit, or a steel
  magazine's knock).
- **A sonic boom**: two cracks and the windows' rattle (`plant`, kind `'boom'`;
  [vibration](../physics/impacts-and-quakes.md#vibration-and-pressure-waves-simshakejs)).

## The sea's and the ship's voices (audio/seaVoices.js)

Gulls (falling nasal calls), timbers creaking (stick-slip pulses), beds of wind, gale, sea, harbour, surf,
rain and storm (looped noise through a band, swelling), thunder (a crack near, a long low roll), a
broadside (booms rippling down her side), the capstan's pawls (`capstanPawl` events from
src/vehicles/ship/frigateWorld.js: a clack per tooth).

- The **chanty** ("Drunken Sailor", traditional: the men in unison through an "ah"'s formants) and the
  **fiddle** (a bowed saw with vibrato) while the fiddler stands on the capstan's head and the men heave
  (its tempo follows the capstan's rate).
- The **kraken** (`krakenEvent`): a sub-bass voice of 25–90 Hz through broad formants, growling, its
  breath and the sea churning; a roar surfacing, a groan gripping and dragging, a shriek hurt; the
  timbers it cracks; a groan every 6–14 s while it holds a ship.

## The intro movie's sound (audio/introSound.js)

Played by the film player (cinema/filmPlayer.js, `IntroSound`) in its own context:

- each beat's ambience (its film's data since FEAT-492: the scene file's `film.sound.ambience`, a beat's beds by level
  and its one-shots by their [min, max] seconds apart, handed in by cinema/films.js `filmSound`; the office raid's
  the same in its file: the rain and the building's hum. The intro's: the harbour with gulls, creaking and ropes at the dock; sea and
  wind and the pawls sailing out; storm, gale, rain and thunder at night; the sea, the distant guns and
  the gale with the pirates; the storm and the kraken's groans; the surf at Wreck Point and in the
  morning, gulls again), crossfaded at the cuts;
- what happens in the place it films (its guns, the kraken's events, lightning, round shot striking);
- a voice's babble under each line of the dialogue (syllables at the speaker's pitch through vowel
  formants: no recorded speech).

Started by the click that plays it; a browser that starts it suspended is resumed by the first key or
click. Its context is owned by the [scene's sound](scene-and-voices.md#one-owner-audioscenesoundjs).

## Wooden floors creak (sim/boards.js)

The wood a floor is laid of creaks (wood, oak, pine, willow, planks, parquet; not bark, steel decks,
stone or earth).

- Each board (1.6 m along the run, 0.2 m wide; `w.boardAxis`) has its own character from where it lies:
  age, loose (12 % of them) or nailed, its pitch and ring, a nail's squeak. `setBoard(w, p, props)`
  places a known loose board.
- Wet boards swell tight and go quieter; frozen ones creak sharper with a tick.
- The step (crawl, sneak, walk, run, sprint, land, shift) and the weight set the chance and the level:
  sneaking is quieter and rarer, never silent; a loose board creaks every step at a walk, the same voice
  each time, heard 2–3× further than a sneaking step.
- A man who felt a board give (`m.knownBoards`) treads its nailed edge the next time.

Wired to the soldiers' footfalls and weight shifts, the player's steps, landings and rolls; heard as a
`'creak'` noise by guards and squads (a guard goes to look at a loose board a sneaking man stepped on).
The voice (audio/footsteps.js `creakVoice`, audio/sound.js `creak`) is a stick-slip sawtooth through the
board's ring, by the tier (`creakDetail` 0–3, `creakVoices` 2–8). ~2 µs a step on wood.

## Limits

- The ricochet whine, the strikes and the sea's voices (the chanty, the fiddle, the pawls, the kraken,
  the intro's ambience) have not been heard in a browser (headless captures have no sound).
- A soft body's burst has no sound yet
  ([soft bodies](../physics/lines-cloth-and-soft-bodies.md#soft-bodies-closed-skins-in-the-line-solver-simsoftbodiesjs)).

## History

[PLAN3 BN](../../plans/history/plan3-ba-bz.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds),
[PLAN3 CD](../../plans/history/plan3-ca-cz.md#phase-cd--wooden-floors-creak).
