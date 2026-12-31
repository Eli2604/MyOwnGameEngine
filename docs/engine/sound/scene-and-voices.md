# The scene's sound and the voices

Who owns what is playing (one owner per scene, so nothing outlives it), the ambience made from what is in
the scene, insects and blades, the vehicles heard through one pool and one engine voice, and a voice of
his or her own for every human, synthesised.

Main files: `audio/sceneSound.js`, `audio/ambience.js`, `audio/sound.js` (the SoundScape),
`audio/radio.js`, `audio/insectSounds.js`, `audio/blades.js`, `audio/vehicleVoices.js`, `audio/voice.js`.

## The scene's sound

### One owner (audio/sceneSound.js)

The page's `sceneSound` owns every sound of the scene: the walk-through's SoundScape (and over it the
car, boat and helicopter voices, the sea, the forest, the smithy, the cues), the radio (audio/radio.js:
its own context for the squelch, and the browser's speech synthesis for voices and shouts) and the
intro's sound (audio/introSound.js).

- `context(ctx, name, { close })` wraps a context's source makers (buffer sources, oscillators, constant
  sources) so each source it starts is kept till its `ended`.
- `own(name, { dispose })` for things with an end of their own (the SoundScape, the intro's sound);
  `speak(u)` for speech.
- `leave(why)` (main.js `load`: another scene, a restart, Play stopped through the editor's restart; the
  page's teardown): every live source stopped and disconnected, the owned things disposed, the scene's
  contexts closed (the radio's kept, silent, for the next scene), the speech cancelled; returns its
  counts. No shout or radio voice carries into the next scene.
- `hold(why)` / `release()`: the page hidden (visibilitychange) or the world held still (main.js
  `pausePage`, the showcase's grid): contexts suspended, speech cancelled, back on release.
- `info()` (`window.fire.sceneSound.info()`): the scene, the sources playing, the contexts, the owned, the
  last leave: the audio log of the checks.

### The ambience from what is in the scene (audio/ambience.js)

`sceneAmbience(w, o)` reads: guns (a man with a firearm, a mounted gun, your own), radios (a man with a
working set), engines (cars, helicopters, motor boats, trains, the terminal), period (every man of a time
before radio, or the place's era), outdoors, birds (outdoors, by day, something growing underfoot or
trees, nothing fired for 25 s, no songbirds of its own, not in rain or a gale), the people near (a
street's agents, the civilians round you). The walk's sound state carries it (every 2 s); the SoundScape
sings a bird's song now and then from 12–32 m round you (the forest's songbird voices:
audio/forestSounds.js) and murmurs a crowd's voices in front of you (the feast's chatter voice, by how
many).

`sceneKit(w)`: `'civilian'` where every man is of a time before radio (main.js's walk hook: no breathing
set, no helmet lamp in the arena, the dojo yard, the 1780s docks). Gunfire, radio and engines come only
from what fires, keys a set or runs. A period man (ai/comms.js `periodMan`, by his outfit or his
archetype) makes no radio calls and does not shout the fire team's drill (`periodShout`: a call for help
or a charge in his words). A shout is not repeated within 5 s nor queued behind a voice still waiting
(radio.js `shoutSay`).

### The insects (audio/insectSounds.js)

sim/insects.js sends `insectBuzz` four times a second for the nearest only (two bees in the air within
5 m, a hive within 14, a host's flies within 9; four at most), each a short burst through SoundScape
`place` that runs into the next:

- a bee: a saw at ~230 Hz through a band, its pitch wavering as it turns (a bumblebee ~150 Hz, softer; a
  guard 15 % higher, louder);
- a hive: three detuned voices and a breath of noise by how many (higher, 1.6× louder roused);
- flies: two or three glides round 175–215 Hz by how many are in the air (sitting ones are silent);
- `sting`: a short rising zip.

### The blades

audio/blades.js, pure numbers; `BLADES`: a longsword 0.95 m, a katana 0.72 m, a knife, a sabre, a
machete, a spear's shaft.

- **The swing** (`swingWhoosh`): vortices shed off the blade at the Strouhal frequency f = 0.2·v/d (d its
  thickness across the flow: a longsword's cut at 15 m/s ≈ 500 Hz at the tip), a band swept up from the
  hilt's to the tip's speed and down; its power a compact dipole's, ∝ ρv⁶Ld/c³ (+60 dB a decade of
  speed): a fast cut a loud whoosh, a slow one a breath. ai/soldier.js `swordFight`/`knifeFight` call the
  host's `swing` as the cut starts; the event's delay puts its peak on the blow; SoundScape `swish` plays
  it.
- **The blow** (`targetOf`, `bladeHit`): what the edge meets (a parry: the other blade; a thrust: a
  knight's plate, a samurai's lamellar, a shield; a cut: where the armour is not, flesh) as an impact's
  fields for audio/physics.js `impactSound`: the material pair, the shapes (the blade a bar ringing across
  its width, edge to edge: 260 Hz, 0.7, 1.4, 2.3 kHz for a longsword; a plate on its padding damped;
  lamellar scales; oak), the effective mass at the centre of percussion, the edge's speed and its small
  contact (bright on metal).
  - Blade on blade rings for seconds and binds: the scrape (`bladeScrape`: a rough band as long as the
    slide over its speed, brighter the faster, the blade's own partials under it; SoundScape `scrape`).
  - A thrust on plate clangs, and what gets between the plates thuds after it; flesh is a dull thud.
  - sim/simulation.js `slash` sends them; SoundScape `impact` passes an event's `shapes`, `thick` and
    `damp` on to `impactSound`.

## The vehicles heard: one pool, one engine voice (audio/vehicleVoices.js)

One pool, **`VehicleVoices`** (the SoundScape's `vehicleVoices`, disposed by its stop; every source on its
context, which the scene's sound owner tracks), with a **kind** per vehicle (`CAR_VOICE`, `BOAT_VOICE`,
`HELI_VOICE` in audio/carVoices.js, boatVoices.js, heliVoices.js: `params(x, listener)` from
audio/carSound.js, boatSound.js, heliSound.js; `make(B, V)` its layers with the voice's builder `B`
(`gain`, `filter`, `noise`, `osc` with a pulse wave's shape); `set(V, P, at)`; `sfx`, `pos`, `max`, `tau`,
`levelK`, `airQ`). Each voice: the nearest, the HRTF panner, the air's low-pass, the Doppler, the
one-shots.

| call | what |
|---|---|
| `new VehicleVoices(scape, { max })` `.kind(name, K)` | the pool and its kinds |
| `update(name, items, listener)` | a kind's vehicles heard: the loudest of the kind (its `max`: cars 4, boats 3, helicopters 3), then the loudest across every kind updated in the last second (`MAX_VEHICLE_VOICES` = 8, one budget); the rest fade out over ~2 s and are let go; new `sfx` one-shots played (place / noiseTo / impact) |
| `of(name)`, `clear(name?)`, `dispose()` | the voices of a kind; let go |
| `engineVoice(B, V, o)`, `setEngine(V, E, at, o)` | **one engine voice**: a pulse train at the firing frequency through the exhaust's low-pass (opening with the load), the crank's order under it (the rumble), the intake's hiss; `E { on, fire, cutoff, gain, crank, rumble, intake }` from the kind's parameters |
| `ENGINES` | per-vehicle parameters: `car` (the petrol four: a sharp pulse, odd orders stronger, Q 1.4, rumble and intake) and `outboard` (a twin: a blunter pulse, Q 1.2, no crank's rumble); their response times |
| `firingHz(rpm, cyl, strokes)` | rpm / 60 × cylinders / 2 (× cylinders for a two-stroke); carSound and boatSound re-export it |

The car keeps its rattle (a diesel's, on the engine's pulse), starter, tyres, wind, brakes, horn and
electric drive; the boat its gears' whine, cavitation, water, line and sail; the helicopter its rotor,
tail rotor and turbine (a turbine's whine stays its own). Tests: test/smallMerges.test.js (the budget
across two kinds, the engine voice's parameters, the boat's and helicopter's voices built by the same
pool, every source stopped on clear); test/heliSound.test.js through the pool.

## A voice of his or her own (audio/voice.js)

Every human has a voice, set in the Rig's Agent tab (Voice) or made from the body, and every sound a
human makes comes from it.

    normalizeVoice(v)                         // as kept: only the fields set, clamped; nothing: null
    voiceFromBody({ body, looks, seed })      // sex (hips/shoulders, a full beard), frame (height, neck), age (looks), rasp (heavy, old), the rest by the seed
    resolveVoice(own, { body, looks, seed, vary })   // what was set over the body's; vary: a squad member's own on top
    voiceOf(e)                                // a man's (the sim's, a squad's, a group's, an agent): cached on him; seed = name|unit|squad (or e.voiceSeed)
    playerVoice() / setPlayerVoice(v)         // yours (ui/settings.js voice; main.js at start; the Rig's 🎮 My voice)
    voiceParams(V)                            // { f0, fScale, oq, jitter, shimmer, aspir, sub, tremor, loud, rate }
    vocalState(e) → { breath, hurt, fear, mask, underwater }; applyState(P, s) → { P, post: 'mask'|'helmet'|'water'|'radio'|'' }
    renderVocal(kind, V, { sr, formants, state, seed }) → { data: Float32Array, sr, dur, ms }
    VocalCache(max).get(kind, V, o)           // rendered once per voice, state, LOD and take
    vocalLod(dist, voiceDetail, voiceNear)    // { formants, sr }
    speechFor(V, speechSynthesis.getVoices(), { shout, rate, volume }) → { voice, pitch, rate, volume }
    speechVolumeAt(d, ref)                    // the speech's loudness by distance (it has no 3D)

**The fields**: `sex` 0 female … 1 male, `pitch` semitones, `frame` the vocal tract's length (0.8…1.25:
formants ∝ 1/frame^0.85), `age` (0 a child: f0 → 275 Hz, formants ×1.28; past 0.55 a tremor of up to
4.5 % at 5.5 Hz, a man's voice a little higher and a woman's lower), `breath`, `rough`, `loud`, `rate`,
`lang`, `speech`. A man's f0 ~115 Hz, a woman's ~210 Hz.

**The synthesiser**: a Rosenberg glottal pulse (open phase a raised cosine, the closing sharp, its
derivative the lips' radiation) with jitter, shimmer and a subharmonic (every other pulse weaker: the
rasp), aspiration noise gated by the glottis, through a cascade of Klatt resonators at the vowels'
formants (Peterson & Barney, ×fScale) gliding from one vowel to the next, and a first difference. Each
sound is a recipe of segments (`vocalRecipe`: the pitch contour as × f0, the vowels, voiced and noise
amounts, the envelope): shout ("hey!"), scream, pain ("agh!"), grunt, cough (1–3 bursts), pant (out and
in), laugh ("ha" ×4–6 falling), cry (sobs and gasps), whistle (tones). The state's filter after: a mask
(low-pass 1.4 kHz and a boxy 1 kHz resonance), a helmet (a 1.2 ms comb, dulled), under water (two poles at
380 Hz), a radio (300 Hz–3 kHz and tanh clipping).

**In the SoundScape** (`audio/sound.js`): `vocal(kind, p, V, vs, { delay })` renders (or takes from the
cache), then plays one buffer through `place()` (inverse square, air absorption, the walls between, the
room's reverb send, the one-shot budget) or, with p null, straight in your head. At most `vocalVoices`
sound at once: a quieter one gives way, yours never. The events that make one: `shout`, `lightSeen`,
`vocal` (`e.vocal` the kind), `cough`, `enemyHit` with a voice (pain), `enemyDown` with a voice (a last
cry), `swing` with a voice (a grunt now and then); each carries `voice` (voiceOf the man) and `vs`
(vocalState) from where it is pushed (ai/enemies.js, sim/simulation.js, sim/gas.js, sim/senses.js,
sim/wounds.js, sim/alarms.js, sim/animals.js, sim/quake.js, story/dialogue.js, player/walk.js). `shout(p)`
and `cough()` remain as the walk calls them, made the same way.

**The speech** (`audio/radio.js`): `radioSay(text, { reply, voice })`, `shoutSay(text, { voice, volume
})`, `voiceSay(text, V, { now, idle, volume })` build the utterance from `speechFor` (the voice named,
else one of the language and sex by the seed; the pitch his f0 over the voice's own, ~115 or ~210 Hz).
render/enemies.js speaks the radio and the shouts in the event's voice, a shout as loud as he is near, a
word said ashore within 10 m when nobody else is speaking; story/dialogueBox.js speaks his lines in his
voice and yours in yours. `playVocal(kind, V)`: the Rig's ▶.

**Saved**: `voice` on the agent (ai/agents.js normalizeAgent, agentToMan), a squad's men and the enemies
built (public/library/models/squad.json), a group's members (ai/groupBehaviour.js, with `voiceSeed` = group|agent|index),
and so in scene files (the library's agents, the squads' params); ui/settings.js `voice` for the player.

**Costs**: 0.2–2.3 ms a render near at 16 kHz, a third to half that far; a cache hit none; ≤ 6 nodes a
call. Tiers: render/quality.js `voiceDetail`, `voiceNear`, `vocalVoices`.

## Limits

- The orbit view has no sound of its own (the radio and the shouts excepted): the swords and the
  ambience are heard walking (Play › Walk through).

## History

[PLAN3 DX](../../plans/history/plan3-do-dz.md#phase-dx--one-engine-bodies-that-collide-sound-that-belongs-to-its-scene),
[PLAN3 FC](../../plans/history/plan3-fa-fn.md#phase-fc--insects-bees-from-the-hive-to-the-flowers-flies-round-the-herds-the-dung-and-the-dead),
[PLAN3 EH](../../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps),
[PLAN3 EN](../../plans/history/plan3-ea-en.md#phase-en--a-voice-of-his-or-her-own).
