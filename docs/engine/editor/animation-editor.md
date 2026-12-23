# The animation editors: adjusting, making and editing clips

The Rig has three ways of changing how a figure moves, all played by **one transport bar** under the stage:
the **animation editor** (✏️ Edit on a clip card: adjustments laid over a clip for one agent or an archetype),
the **new-animation editor** (+ New animation: clips of one's own, keyed from blank, a duplicate or a recording)
and **editing any clip in place** (the ✏️ Edit the clip folder: a built-in or custom clip keyed at the paused
frame, saved as an override everywhere it is played). The clips themselves are made by operator/rig.js (pose
functions sampled into the mixer's tracks). Back to the [editor index](../editor-and-tools.md).

## The animation editor (✏️ Edit on a clip)

**✏️ Edit** on a card in 🎬 Open clips opens it on that clip (rig/overlays.js `openAnimEditor`,
editor/animEditor.js `mountAnimEditor`), docked down the left like the other overlays, the figure playing the clip
live beside it. It lays **adjustments** over the clip: one agent's way of playing it.

| Section | What it sets |
| --- | --- |
| **Timing** | its length (s) and speed (the period shown: length / speed); looping or once; ease in/out of the whole clip (slow at its ends, quicker between, the period the same); blend in and blend out (the cross-fade from and to another clip; "as called" leaves the caller's) |
| **Preview** | the time read-out, the keys' marks and the onion skin (play, step and scrub are the transport bar's: Space and the arrows) |
| **Bones** | a bone from the list, or clicked on the figure (a ring marks it): its **amplitude** (its motion about its mean over the clip: 0 holds it there, 2 doubles it) and its **rotation** x, y, z at the time shown: moving a slider keys it there (◆ Key here, ✕ Key); its three **curves** under it, the keys as dots (a click goes to one), the time as a line |
| **Root** | the hips' height, the lean (at the spine) and the sway, keyed the same way, with their curves |
| **IK** | per hand and foot, on what the clip has it (`clipInfo`: the weapon, a target such as the wheel or a hold, the ground, the pedals): its **target** moved (cm, figure space), its **weight** (the clip's limb ↔ the solved one), the **elbow or knee** as the clip bends it or pointed, its **reach** (of the limb's length; "out of reach by" shown); targets on the figure as balls (orange in use) dragged with a gizmo; **lock the feet** to the ground (each foot held where it was set down while it is down), with how fast the clip's feet slide while down |
| **Compare** | before / after: the clip as made, a see-through ghost over him at the same moment |
| **Save** | for **him** (his `anim`, kept with him in the agent library) or for **everyone deployed as** his archetype (`loadAnimSets` / `saveAnimSets`, beside the library); ↺ Reset (as made; for the archetype too when that is chosen); ⤓ Export and ⤒ Import (JSON) |

### How adjustments are played

operator/animAdjust.js; operator/rig.js `OperatorFigure.setAnimAdjust`. An adjustment set is

```
{ clip: { length, speed, loop, ease, blendIn, blendOut,
          bones: { bone: { amp, keys: [[phase, x, y, z]] } },
          root: [[phase, height, lean, sway]],
          ik: { handL|handR|footL|footR: { w, off, pole, reach } },
          footLock } }
```

kept normalized (`normalizeAdjust`; what changes nothing is left out: `cleanSet`). Each clip's set is compiled once
(`compileAdjust`: the keys, Catmull-Rom between them and round the end on a loop, into tables over the phase; the
ease's rate over the phase) and laid over the mixer's pose each frame by the figure's `AdjustLayer`, without
allocating: amplitude about the bone's mean, the keyed rotation in the bone's own frame, the root, then the IK (two
bones to the moved target, the pole or the clip's own bend, clamped to the reach, blended by the weight) and the
foot lock. The bones it changed are put back as the mixer left them before the next mixer update, so nothing
accumulates; while one clip fades into another both adjustments apply by their weights. Length and speed set the
action's time scale (the clip's own seconds kept, so its events, a grenade's release, a knife's grip, stay where
they are); the ease changes it through the clip. **A figure without adjustments is not touched** (one null check a
frame); with them the test's bound is under 1 ms a frame per figure, the heap steady.

**Where they are played**: in the Rig, the selected man's figure (his own set over his archetype's); in the world,
an agent's `anim` (ai/agents.js `normalizeAgent`, `animOf`) goes into his squad's men (`agentToMan`,
`squadFromAgents(design, { animSets })`: the archetype's folded in, so the scene stands on its own), onto the man
(models/squad.js → models/voxelizer.js `animAdjust`) and onto his figure (render/enemies.js `adjustFigure`).

## New animations (+ New animation)

**+ New animation** heads the animations overlay (and is in both editors). The form (editor/clipEditor.js
`mountNewClip`) asks for its **name** (its id: `c_` and the name, e.g. `c_palmStrike`), its **label**, its
**group** (one of the animations' groups or a new one) and what it **starts from**:

- **blank**: the rest pose (operator/rig.js `_rest`: standing, the weapon slung, the arms down), its length and
  loop or once set there;
- **a duplicate** of a clip: that clip plays under its keys (its base), at its length;
- **a recording** of a clip: its poses sampled into keys over the rest pose (eight over it, ai/customAnims.js
  `recordFrom`).

Its editor (`mountClipEditor`, rig/overlays.js `openClipEditor`, the figure live beside it):

| Section | What it sets |
| --- | --- |
| **Clip** | its label and group; length; looping or once; blend in and out |
| **Preview** | the time read-out, the keys (◆) and events (⚔ ♪ ➶ 👣) marked under the timeline (a click goes there); **onion skin**: the poses at the keys before and after the time shown as two ghosts (rig/animGhost.js `poseAt`) |
| **Bones** | the whole body: per bone x, y, z (±180°) at the time shown, keyed there; its curves (an edited built-in's own motion drawn under them: see *The base line*) |
| **Root** | the hips moved (x, y, z m) and turned (pitch, turn, roll), keyed: jumps, rolls, steps (the figure's `adjLayer.rootMotion` says where the body is now, for whoever moves him) |
| **IK** | per hand and foot, a point (figure space) and a weight keyed: 📌 Pin it here (snap the limb to its target at this key), Let go here (weight 0), the point's sliders; its ball on the figure dragged keys it at the time shown |
| **Keys** | every key time on one line, picked several at once (see *Undo, redo and keys*) |
| **Pose tools** | ⇆ mirror the pose here (arms' and legs' keys swapped, the spine's turn and roll and the root's sideways reversed, the IK points across) or the whole clip; ⧉ copy the pose, 📋 paste it at another time |
| **Events** | at the time shown: a **sound**, a **hit window** (its end, damage, reach, where it lands, hand or foot), a **release** (a throw), a **footstep** |
| **Needs** | what he must have in his hands (anything, empty hands, a long gun, a pistol, a sword, a knife, a bow, a spear, the flame gun, a hand torch: ai/customReg.js `HANDS`) and which kinds play it (human, dog, animal, vehicle) |
| **In the skill tree** | a node in an existing discipline (its tier, cost in points, the nodes it needs first) or in a **new discipline** made here (name, icon, colour: drawn in that colour in the tree) |
| **Save** | 💾 into the library (in this browser, in use at once), 🗑 delete, ⤓ export / ⤒ import: the agents, the archetypes' adjustments, the clips and disciplines as one JSON (`exportAll` / `importAll`) |

### A custom clip in use

ai/customAnims.js `installCustom`, run at start by main.js and the Rig and again on each save:

- its label among the animations' (operator/rig.js `LABELS`; `ONCE` for a clip played once);
- its card in its group (editor/animations.js `animationGroups`; `clipAllowed`: the kind, what is in his hands, and
  its node: "needs Palm strike" for a man who has not learnt it);
- its node in `DISCIPLINES`, `NODES` and `ACT_NODE` (ai/skills.js: `can` / `knows`, `presetTree` for an archetype
  whose disciplines hold it, its cost in `treePoints`); a new discipline in `DISCIPLINE_KEYS` and the tree;
- what it needs in his hands in ai/weapons.js's rules.

The figure plays it on its base clip with its keys compiled into the same tables as the adjustments
(operator/animAdjust.js `compileCustom`: bones, root6, keyed IK, events), with no allocation a frame. Its events go
to `onClipEvent(ev, figure)`, a release to `onRelease` (as a grenade's); while a hit window is open `hitWindow` is it.

The same format carries clips made in code: the frigate's crew's (src/ship/crewClips.js `customClipDefs`: haul,
belay, climb, lay out, the capstan, the gun drill… with root and IK keys and their acts as sound events) are
installed by render/frigateCrew.js in the group **Ship**, so both editors show and adjust them
([Vehicles: the frigate's crew](../vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)).

**What the AI does with a custom clip on its own**:

| Use | Automatic? |
| --- | --- |
| A clip with a **hit window** is a melee move (ai/melee.js `MELEE[id]`: kind strike, its hit time, window, reach, damage, stun, zone). A man fighting hand to hand (ai/soldier.js through `pickMelee`) picks it when the foe is in its reach and he has learnt its node; `resolveMelee` lands it | yes |
| Played in the Rig, on the world's figures wherever something sets it as a man's clip (`e.anim`), and in a scene's men, by its id | yes |
| An emote while idle, a signal, a throw thrown by the AI | no hook: the clip plays when told; its release event says when |

**Stored and missing**: the library is kept under localStorage `fireSim.customAnims` (`{ clips, disciplines,
overrides }`). A scene keeps only clip ids, so a world opened where the library lacks one plays **idle** for it,
with one console warning ("operator: no clip c_… (a custom animation not in this library): idle instead").
Stand-ins and crowd figures (render/enemies.js `standIns`) show the built-in pose of the clip's group
(`fallbackClip`: Moving walks, Close combat a jab, …; else idle).

### Swords in both hands (built-in clips)

operator/rig.js: a knight's longsword or a samurai's katana is held in both hands: *Sword: on guard*
(`swordGuard`, chūdan), *cut* (`swordCut`: over the shoulder and down across), *thrust* (`swordThrust`: off a
lunge), and walking, running, crouching and jumping at the ready (`walk_s`, `run_s`, `crouch_s`, `jump_s`). With a
sword in hand his idle, aim and guard clips become the guard and his stabs the cut (`SWORD_AS`); the knights and
samurai fight with them (ai/soldier.js). They are in the animations' Blades group, needing a sword.

## Editing any clip in the Rig

Every clip the selected man plays in the Rig, built-in or custom, can be paused and edited at a frame
(rig/clipTransport.js, rig/stage.js `TR`, editor/clipEditor.js, ai/customAnims.js).

### The transport bar

At the bottom middle of the stage, above the hint line (it sits above it however many lines the hint wraps to:
`stackBottom`):

- ▶ / ⏸ (**Space**), ◀ ▶| a frame back and on (**←** **→**), the scrub, the time and frame (`0.44 / 0.85 s · 13/26`),
  the frame a step goes (1/24, 1/30, 1/60 s), the speed (×0.1 to ×2), ⟲ loop (off: it stops on its last frame; on:
  a once clip plays again), 〰 Paths, 🦴 Skeleton, ↶ ↷ (undo, redo), and what plays with its mark
  (**● overridden**: a built-in edited and saved; **● edited, not saved**).
- It follows him while he plays; paused, stepped or scrubbed he is **held** at the transport's time
  (`TransportClock`: exact, not snapped to a frame, so pausing holds the very pose he was in); a parkour act's root
  is held on its path there too (`trHold`: the stage gives his update no time and poses him).
- **One transport for all three editors**: the docked animation editor and new-animation editor are played by the
  same bar and clock (`transport: true` on editor/animEditor.js and editor/clipEditor.js); their Preview keeps only
  the read-out, the marks and the onion skin; Space and the arrows are the bar's.

### Edit at the paused frame (✏️ Edit the clip)

A folder under the Clips section, on the right: the clip editor's Bones, Root and IK sections
(`mountClipEditor` with `sections`, `keys: false`, `keyAt`).

- A bone is picked in the list or by a click on him; it is turned with its x, y, z fields or with the **rotate
  gizmo** put on it (a TransformControls on a proxy: the turn keyed over what the clip has there).
- The hand and foot balls are dragged (keyed where they are let go) or **📌 pinned here**; the root moved and turned
  with its six fields.
- **〰 Paths**: the paths of the hands (yellow, orange) and feet (blue, green) over the whole clip, drawn as lines
  (sampled a frame each when the clip is taken up and again after each edit); an edited copy shows the built-in's
  paths beside its own, faint and dashed.

**A built-in clip** is edited as **a copy over it** (`overrideClip`: its base the built-in itself, no keys, so it
plays exactly as the built-in). The first edit puts the copy in use (`OVERRIDE[id]`: operator/rig.js plays it in
the built-in's place) and keys the change at the frame shown. Its keys are laid over the generated motion (not a
resampling: nothing of the built-in is lost, its weapon variants, root path, planted hands), each set with
`keyLocal`: where there is no key within a span either side (about a quarter of a second, 4–20 % of the clip:
`spanFor`) one is put there holding the curve as it was, so the edit eases in and out and the rest of the clip is
unchanged. A pinned hand or foot is at weight 0 at those holds. **A custom clip** is edited itself (its keys set as
its own editor sets them).

### Save, Save as, Revert

On the Rig's second row, after the section buttons:

- **💾 Save** a built-in's copy: it **overrides the built-in everywhere it is played** (the Rig, Play, the agents,
  the movies: every OperatorFigure plays `OVERRIDE[id]` for `id`); the cards mark it as edited. A custom clip is
  kept.
- **Save as…**: a new animation with a **name** and a **group** (`saveAsClip`), in the cards and the skill tree like
  any custom clip; a built-in's copy keeps the built-in as its base.
- **↺ Revert to original**: the saved copy (and any unsaved edit) dropped. Where the project ships an edit of that
  built-in (src/data/clips.js), Revert goes back to the shipped edit.
- **⤓ Bake to keys** and **⇪ To the project**: below.
- Edits not saved are dropped when the Rig is left (the world plays what is saved).
- **Persisted** as custom clips are: the browser's library (`fireSim.customAnims`), the library export (⤓ Export:
  `exportAll` / `importAll`) and into the project.

### Undo, redo and keys several at once

- **↶ ↷**, **Ctrl+Z** and **Ctrl+Y** (or Ctrl+Shift+Z) undo and redo each edit of the clip shown
  (rig/clipHistory.js `ClipHistory`, one per clip): a gizmo's drag or a slider's run is one step (changes within
  350 ms of each other, cut where the drag is let go); the clip is put back in the very object that is played; a
  bake is a step too. Save, Save as and Revert start it afresh. The docked editors' own edits are not on it.
- **Keys** (a section of the Clips folder and of the new-animation editor): every key time over the bones, the root
  and the IK on one line; a click picks one, Ctrl or Shift picks more, All, None. The picked are moved a frame
  earlier or later (◀ ▶), copied and pasted at the time shown (every channel's keys at those times, with their
  spacing), deleted, or scaled in time about the first (×0.8 quicker, ×1.25 slower) (`moveKeys`, `copyKeys` /
  `pasteKeys`, `deleteKeys`, `scaleKeys`).

### The base line, and Bake to keys

- An edited copy's keys are only the changes. The curves show the **built-in's own motion under them** as a faint
  dashed line (its bones' turns from the rest pose and its hips' move: ai/customAnims.js `sampleBase`, from the
  clip the figure plays for his weapon), the keyed curve over it as the whole. On the stage the built-in's hand and
  foot paths are drawn beside the copy's, faint and dashed (sampled with the copy out of use, once per clip and
  obstacle height).
- **⤓ Bake to keys** (the Save row): the whole clip recorded into keys over the rest pose (`bakeClip`: at 12 a
  second, 8..96 samples, each bone's turn rest⁻¹ · built-in · its key, the root the hips' move plus the root keys;
  IK pins and events kept; `base: '_rest'`, `baked: <id>`), so it can be retimed as a whole with the Keys section. A
  baked copy is keyed with plain keys (no ease-in span). Not baked: the built-in's other tracks (the weapon's, the
  fingers') and what is laid over it at run time (planted hands); a parkour act keeps its root path by its `act`.

### Into the project's data (src/data/clips.js)

- **src/data/clips.js** holds the animations shipped with the game: `export default { kind: 'fireSim.clips',
  version, clips, disciplines, overrides }`. The boot's `installCustom` lays it under the browser's own library
  (`shippedLibrary`, `mergeLibraries`: the browser's edit of the same clip wins).
- **⇪ To the project** (the Save row) puts the animations saved in this browser into it, over what is there
  (`projectLibrary`):
  - with the dev server's save on, `node scripts/serve.mjs [port] --dev-save` (or `FIRESIM_DEV_SAVE=1`):
    `POST /__dev/clips` writes **src/data/clips.js and nothing else** (scripts/clipData.mjs), only from this machine
    (a loopback address, the Host localhost or 127.0.0.1, the Origin this server), JSON of at most 8 MB, normalized
    as the game loads it. Off by default (`GET /__dev/clips` says whether it is on);
  - otherwise **clips.json** is downloaded: `node scripts/clips.mjs merge clips.json` puts it in (also any ⤓ Export
    of the library; `--only id,id` for some of them). `node scripts/clips.mjs list` shows what is shipped,
    `remove <id> …` takes one out.
  - Commit src/data/clips.js like any source file.

### Where the overrides are played

- Every OperatorFigure (the Rig, Play, the agents, the movies, the frigate's near crew, the boats' crews) plays
  `OVERRIDE[id]` for `id`.
- The far crowd and the stand-ins (render/crowdFigures.js: the instanced low-poly figures of render/enemies.js
  `standIns`, render/cityLife.js, the frigate's far seamen, the submarine's crew) have no clips: their walk is a
  swing in the vertex shader. Where the walk or run is overridden they follow it: ai/crowdGait.js `gaitOf` measures
  the override's thigh swing and period against the built-in's, and CrowdFigures scales its swing and stride rate
  by them (`CROWD_GAIT`, read at each `begin()`). Their other poses (seated, climbing, lying) are unchanged.
- **A Save-as of a parkour act** (or a duplicate or recording of one) keeps its move (`act`: ai/customAnims.js
  `parkourMoveOf`): the Rig carries it along the act's root path over its obstacle at the Obstacle slider's height,
  its feet fitted as the act's are (operator/rig.js `fitParkour`).
- **Parkour feet at any obstacle height**: the figure is told the obstacle (`fig.pkFit = { kind, geo, clip }`: the
  Rig's stage, render/enemies.js for the AI's men) and each foot is put back where it belongs (its height in the
  obstacle's frame stretched from the nominal top to this one: within 10 cm of the floor kept, within 10 cm of the
  top or above moved by the difference, between in proportion), the leg reaching it; thigh and shin are restored at
  the next update. The vaults' soles are within 1.5 cm of the top at every height (test/parkourObstacles.test.js).

### Seeing the moves: the skeleton and the flow (rig/motionViz.js)

- **🦴 Skeleton** (the bar): off, over the body, the body ghosted (a see-through material), or the skeleton alone
  (the body hidden), playing or paused; the picked bone orange, the rest pale blue. On whatever the Rig shows: a
  human's bones (`figureSkeleton`, the squad's members too), any skinned object (`boneSkeleton`), the dragon's
  chains (`chainSkeleton` over ai/dragon.js `dragonZones`: head, neck, body, tail, wings, legs; on the dragon the
  bar shows only this).
- **The flow of the moves** (the "〰 The flow of the moves" folder under the Clips folder), from the clip sampled
  once (a frame each, 12..96, when it is taken up and after each edit: `samplesFrom`; built by `FlowViz.update` only
  when that changes, shown each frame by toggling visibility):
  - **Trails** of the chosen joints (hands, feet, head, pelvis, the weapon's muzzle), coloured by speed (blue slow,
    green, yellow, red at 5 m/s), a tick at each frame and a longer white one at each key;
  - **Onion**: the whole skeleton a few frames before (blue) and after (orange) the one shown, fading (how many
    each side, every how many frames);
  - **Strobe**: the skeleton at every Nth frame along the root path (a vault as one picture);
  - **➶** the velocity of the picked bone (or the chosen joint) where it is now.
  A parkour act is sampled in the world along its path; a clip played in place is sampled in his frame (the flow
  goes with him).

### The soundtrack of a clip (🔊: editor/soundtrackPanel.js, audio/cues.js)

- **🔊 Soundtrack (sounds, music)**, a folder under the Clips folder (and in the parts' pane:
  [vehicle-parts.md](vehicle-parts.md)): the clip on the transport as a strip its length, each cue a mark at its
  time (♪; a music track ♫ on a lane of its own, as long as it plays), the time shown as a line; a click on a mark
  goes there. Under it a row per cue:
  - what it plays: a **sound of the library** (synthesised, audio/cueSounds.js, by group: Doors (latch and swing,
    hinge creak, slam, a sliding door's run and thud, a hatch's clang, a gate's motor), Vehicles (starter and idle,
    a seat, water on the hull), Steps (ground, steel, a ladder's rung, a knock on wood), Effects (splash, whoosh,
    thump, glass, a shot), Music (tension, march, calm: beds of chords)), or a **file imported** with the clip;
  - its **time** (s; ◆ to the time shown), **volume** (0–2), **loop** (to the clip's end, or for its length), its
    **length** (a loop's or a music bed's; empty: to the end), ▶ to hear it, ✕ to take it out; a music track's name.
- **+ Sound here** (the library's sound picked, at the time shown), **+ Music track** (a bed and its name, from the
  time shown to the end), **⤒ Import audio…** (a file of one's own, at most 1.5 MB: audio/cues.js
  `MAX_AUDIO_BYTES`, kept with the clip as a data URL in its `audio`; "as music" puts it on the music lane).
- **Saved with the clip**: a cue is `{ t, sound | file, volume, loop, dur, music, track }` in the clip's `cues`
  (ai/customAnims.js `normalizeClip`; a clip with none has no `cues`). A built-in's cues are its override's, so they
  go with **💾 Save** (and Revert) like the keys: into the browser's library, the export and ⇪ To the project; a
  custom clip's with its own save. The parts' clips keep theirs in their own library.
- **Played** wherever the clip is: the figure passes them as it plays (operator/rig.js `clipEvents` →
  audio/cues.js `fireCues`: each once, round the end of a looping clip, none while held) to the sink set by the page
  (`setCueSink`): in the Rig the Force box's sound (rig/stage.js: ▶ on a clip with cues turns the sound on), in Play
  and the films the walk's SoundScape (walk/walk.js). Heard by the man's distance from the camera (full within 6 m,
  none past 80 m). The parts' clips and the world's getting in and out fire theirs the same way (sim/boarding.js).

## Files

- Editors: src/editor/animEditor.js (✏️ Edit), src/editor/clipEditor.js (+ New animation, the in-place sections,
  Keys), src/editor/animations.js (the cards, `animationGroups`), src/editor/soundtrackPanel.js
- Rig: src/rig/overlays.js (`openAnimEditor`, `openClipEditor`), src/rig/clipTransport.js, src/rig/stage.js (`TR`,
  the Save row), src/rig/clipHistory.js, src/rig/motionViz.js, src/rig/animGhost.js
- Playing: src/operator/rig.js (clips, `OVERRIDE`, `LABELS`, `ONCE`, `fitParkour`, `clipEvents`, swords),
  src/operator/animAdjust.js (`normalizeAdjust`, `compileAdjust`, `compileCustom`), src/render/enemies.js
  (`adjustFigure`, `standIns`, `fallbackClip`), src/render/crowdFigures.js, src/ai/crowdGait.js
- Custom clips: src/ai/customAnims.js (`installCustom`, `recordFrom`, `overrideClip`, `keyLocal`, `bakeClip`,
  `sampleBase`, `saveAsClip`, `parkourMoveOf`, `exportAll` / `importAll`), src/ai/customReg.js (`HANDS`),
  src/ai/skills.js, src/ai/melee.js, src/ai/weapons.js
- Sound: src/audio/cues.js, src/audio/cueSounds.js
- Shipped data: src/data/clips.js; scripts/clips.mjs, scripts/clipData.mjs, scripts/serve.mjs (`--dev-save`)
- Code-made clips: src/ship/crewClips.js, src/render/frigateCrew.js
- Storage: localStorage `fireSim.customAnims`; the archetypes' sets beside the agent library (`loadAnimSets` /
  `saveAnimSets`)
- Tests: test/animAdjust.test.js, test/animEditor.test.js, test/customAnims.test.js, test/clipEditor.test.js,
  test/clipTransport.test.js, test/clipOverride.test.js, test/clipHistory.test.js, test/clipShip.test.js,
  test/motionViz.test.js, test/parkourObstacles.test.js, test/soundtrack.test.js, test/rigOverlay.test.js

## Limits

- The docked editors' own edits are not on the clip's undo history; the Story and the Rig's other panels have no
  undo of their own (the editor's and Terrain's undo is whole-scene, 60 steps).
- An emote, a signal or an AI throw has no automatic hook: a custom clip plays only when something sets it.
- A scene keeps clip ids only: a clip missing from the library plays idle.
- Bake to keys does not record the weapon's and fingers' tracks or run-time layers (planted hands).
- The dog and the other animals are not on the Rig's stage, so the skeleton view does not show them yet (with
  bones, `boneSkeleton` would draw them).
- The far crowd follows an overridden walk or run only; its other poses ignore overrides.
- Figure sound cues play only for custom clips and edited built-ins (the built-ins as made have none); an imported
  audio file is decoded on its first play (a moment's delay).

## History

- [Phase V](../../plans/history/plan3-m-az.md#phase-v--squads-as-groups-skill-tree-and-animations-as-overlays): the animations as overlays beside the figure.
- [Phase AQ](../../plans/history/plan3-m-az.md#phase-aq--the-rigs-overlays-agent-kinds-and-sword-clips): the sword clips.
- [Phase BG](../../plans/history/plan3-ba-bz.md#phase-bg--the-rigs-animation-editor): the animation editor (adjustments).
- [Phase BH](../../plans/history/plan3-ba-bz.md#phase-bh--custom-animations-in-the-skill-tree): new animations, in the skill tree.
- [Phase CL](../../plans/history/plan3-ca-cz.md#phase-cl--editing-any-animation-in-the-rig-parkour-against-its-obstacles): editing any clip, the transport, undo, keys, bake, src/data/clips.js, the crowd's gait, parkour feet, the skeleton and flow.
- [Phase DA](../../plans/history/plan3-da-dn.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack): a clip's soundtrack.
