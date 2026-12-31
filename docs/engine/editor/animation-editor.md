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
(public/library/models/squad.json → models/voxelizer.js `animAdjust`) and onto his figure (render/enemies.js `adjustFigure`).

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

### Keyed by the assistant (FEAT-7)

The assistant keys a clip of your own as this editor does (`keyClip`, editor/assistantAuthoring.js): one key
(`setKey`) or a whole motion at once (`setKeys`: "wave the right hand twice over 2 s" as the model writes it,
`[{ bone, t, rot: [x°, y°, z°] }]`, one undo step). The bones are the Bones section's; a bone not there is refused
and the call names those there are. Each turn is clamped into its joint's limits (src/rig/clipKeys.js; the degrees
per axis over the base pose in src/files/rules/assistRig.json `limits`: a knee does not bend sideways, a head turns
70° at most) and the answer says what was clamped. The clip is made first (`makeClip`: blank or a copy). The
assistant also rigs a library object (`rigModel`: "rig this", opened here in the Rig) and moves the view's camera
(`moveCamera`): [the assistant](../assistant-architecture.md#rigging-clip-keys-camera-moves-and-streamed-replies-feat-7).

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

The same format carries clips made in code: the frigate's crew's (src/ai/crews/crewClips.js `customClipDefs`: haul,
belay, climb, lay out, the capstan, the gun drill… with root and IK keys and their acts as sound events) are
installed by render/frigateCrew.js in the group **Ship**, so both editors show and adjust them
([Vehicles: the frigate's crew](../vehicles/ship-crew-and-voyages.md#the-frigates-crew)).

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
  built-in (src/files/clips.js), Revert goes back to the shipped edit.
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

### Into the project's data (src/files/clips.js)

- **src/files/clips.js** holds the animations shipped with the game: `export default { kind: 'fireSim.clips',
  version, clips, disciplines, overrides }`. The boot's `installCustom` lays it under the browser's own library
  (`shippedLibrary`, `mergeLibraries`: the browser's edit of the same clip wins).
- **⇪ To the project** (the Save row) puts the animations saved in this browser into it, over what is there
  (`projectLibrary`):
  - with the dev server's save on, `node scripts/serve.mjs [port] --dev-save` (or `FIRESIM_DEV_SAVE=1`):
    `POST /__dev/clips` writes **src/files/clips.js and nothing else** (scripts/clipData.mjs), only from this machine
    (a loopback address, the Host localhost or 127.0.0.1, the Origin this server), JSON of at most 8 MB, normalized
    as the game loads it. Off by default (`GET /__dev/clips` says whether it is on);
  - otherwise it says so and the animations stay in this browser: nothing is downloaded by itself (WP-SAVEUNIFORM,
    [one way to save everywhere](projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform)).
    The library's ⤓ Export hands them over; `node scripts/clips.mjs merge clips.json` puts such a file in
    (`--only id,id` for some of them). `node scripts/clips.mjs list` shows what is shipped,
    `remove <id> …` takes one out.
  - Commit src/files/clips.js like any source file.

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
  and the films the walk's SoundScape (player/walk.js). Heard by the man's distance from the camera (full within 6 m,
  none past 80 m). The parts' clips and the world's getting in and out fire theirs the same way (sim/boarding.js).

### His face's emotion keys (WP-EMOKEYS)

A clip can carry its face: `emotions: [{ u, emotion, amount?, for?, side?, easeIn?, easeOut? }]` (u its phase, `for` in
s). The clip is saved with them (ai/customAnims.js `normalizeClip`, sim/emotionKeys.js `normalizeEmotionKeys`; a clip
with none has no `emotions`). As the clip plays, operator/rig.js `clipEvents` samples them (`emotionTrackAt`: the last
key started that still shows) onto his face (`FaceAnim.setFeel`). Each key eases in, holds and eases out over his
state's face, by src/files/rules/emotionKeys.json. This happens only where his face shows its expression (level 2,
close up); a far face costs nothing. The keys are set by hand on the clip timeline's emotion lane (below), by the
assistant (`keyClip` `setKeys` with `{ t, emotion, amount, for, side }` keys, `deleteEmotion` at t; `getClip` lists
them) or in the clip's file: all three are the same `emotions` list. See
[emotions keyed](../people/hair-and-faces.md#emotions-keyed-over-time-wp-emokeys).

### The emotion lane (WP-EMOLANE)

**😀 Emotions** is a section of the Rig's Clips folder, under **Keys** and beside the bones' keys. It is also in the
new-animation editor. It is a lane the clip's length (editor/clipEditor.js `drawEmotions`; rig/emotionLane.js; its
numbers in src/files/rules/emotionLane.json):

- **What it shows**: each key as a diamond along the top, coloured by its emotion and named; under it each key's own
  ease in, hold and ease out, faint and dashed (as if it were alone); and, filled, **the blend that plays**: at each time
  the key showing (`emotionTrackAt`'s own answer, so the lane draws exactly what the clip gives his face), its height
  its weight × amount, its colour its emotion's. A blank stretch is his state's own face.
- **Scrub**: a click or a drag on the lane away from a key holds the clip at that time, as the transport's scrub does
  (rig/stage.js `trSeek`). His face follows live: while the transport holds a clip that has emotion keys, the face
  keeps its own time (`faceHeldDt`; the body stays held). It shows close up only (the face's level 2), as in play.
- **Add**: **＋ Key here** at the time shown, or a double click on an empty part of the lane. A new key copies the last
  picked key's emotion, amount, hold, ease and side. With nothing picked it takes the rules file's `newKey` (joy,
  amount 1, held 1 s, ease in 0.4 s, ease out 0.6 s). Its numbers are written onto the key, so the file keeps what the
  lane showed.
- **Pick and move**: a click on a key picks it (Ctrl or Shift: more; **All**, **None**); a drag moves the picked keys
  together, and the time follows the grabbed key; **◀ ▶** move them a frame.
- **Copy and paste, delete**: **⧉ Copy** the picked with their spacing, **📋 Paste here** from the time shown,
  **✕ Delete**.
- **Set**: under the lane, the picked keys' **emotion** (any in the emotion table, the ones made in ✎ Emotions too),
  **amount** (0 to 1.5), **held** (s), **ease in** and **ease out** (s), and **side** (his left or right for a sided
  emotion such as a smirk). A change goes to every picked key.
- **The same keys**: the lane edits the clip's `emotions` list itself, `{ u, emotion, amount?, for?, side?, easeIn?,
  easeOut? }` (`normalizeEmotionKeys`), and nothing is converted. Keys from the file or the assistant show on the lane,
  and keys made on the lane are what the file and `getClip` show. They play in films and the game as before
  (operator/rig.js `clipEvents`).
- **Undo and redo**: every lane edit is a step of the clip's own history (↶ ↷, Ctrl+Z, Ctrl+Y). A drag is one step
  (cut when it is let go), and so is a button press or a slider's run. **💾 Save** and **⇪ To the project** save it
  with the clip, by the clip's save path.

## Motion matching and foot locking

FEAT-340 (AAA roadmap A10). Decision D9: **no mocap data packs** (no 100STYLE, no CMU): the database is our own
clips; capture from video (FEAT-3) and a BVH the user brings come in as clips like any other.

**What was there before (the audit, 2026-12-24):**

| | Before | Now |
| --- | --- | --- |
| Clip format | procedural pose functions sampled at 30 a second into the mixer's tracks (operator/rig.js `makeClip`); custom clips as keys over `_rest` (ai/customAnims.js); in place, the game moves the figure | the same |
| Clip blending | the mixer's cross-fade (0.25 s by default, an adjustment's blend in and out) | the same, and inertial blending of matched frames |
| Foot IK | two-bone IK (animAdjust.js `solveLimb`, rig.js `legIK`, `groundFeet`, the parkour fit) | the same, used by the lock |
| Foot locking | an adjustment's `footLock` (a foot within 3 cm of its lowest held), off unless set in the animation editor | contacts from the clips (height and speed), on by tier for the near figures, with or without matching |
| The walk and run | the knee bent while the planted leg swept back: the foot went **forward** along the ground while down (2.5 m/s of slide walking, 9 running) | the knee's bend phased after the thigh's swing (rig.js `GAIT`, human.rig.json `gait.walkKnee` 2.67, `gait.runKnee` 2.51 rad; 0 is the old walk) |
| Motion matching | none | operator/motionMatch.js over src/files/motionDb.json |
| BVH | none | rig/bvhImport.js, in both + New clip forms |
| MediaPipe face capture | in the assistant's lip-sync tools (rig/faceMocapRun.js) | the same: a button in the Rig is left |

### The database (src/files/motionDb.json)

Built offline: `node scripts/motionDb.mjs` (`--check`: is the file this build) with operator/motionDb.js
`buildMotionDb` from the takes in **src/files/rules/motionMatching.json**. A take is our clips played along a root
path: keys `[time, clip, speed m/s, turn rad/s]`, eased between keys, a key's clip blended in from the one before
over the interval; each clip at its own pace (a moving clip at speed / its `MOVING` speed, at least 0.4 of it). The
17 takes: idle; walk at 0.85, 1.35 and 1.8 m/s; run at 2.6, 3.4 and 4.3; walk and run turning left and right; walk
and run starts and stops; walk to run and back. 1 147 frames at 30 a second, 184 KB, loaded on its own when
matching first runs (src/files/motionDb.js, its own chunk).

A frame holds its clips and phases (`src`: clip a, phase, clip b, phase, b's weight), its **features** (28 numbers in
the root's frame, the root on the ground under the hips facing his +z: the ankles' positions and velocities over the
ground, the hips' velocity and height; the root's positions and facings 0.33, 0.67 and 1 s ahead) and its
**contacts** (a foot down: its ankle within `contact.height` 8 cm of the lowest any ankle goes, and slower over the
ground than `contact.speed` 0.6 m/s or `contact.speedRel` 0.75 of the speed he goes at; gaps and blips under
`contact.minRun` 3 frames filled and dropped). Each feature group is divided by its spread over the database and
weighted (`weights`: feet positions 0.75, feet velocities 1, hips velocity 1, hips height 0.5, trajectory positions 1,
facings 1.5).

### Matching (operator/motionMatch.js)

`FigureMotion`, one a figure, made by `OperatorFigure.update` for a figure whose owner sets `fig.motionNear`: the
player's (player/walk.js, third person) and the agents at the nearest level of detail (render/enemies.js
`lodBefore`). After the mixer (`pose(dt)`):

- **What he is doing** is measured from his figure: its velocity, acceleration and turn over the ground and its
  facing's turn (smoothed over 80 ms). The trajectory ahead (`predictTrajectory`): the speed eases from now's to
  now's plus 0.3 s of the acceleration (half-life 0.25 s, `predict`), along a heading turning at his turn; the facing
  at its rate.
- **The search** every `searchEvery` 0.1 s (and at the end of a take that does not loop): brute force over every
  frame, each frame's sum stopped once past the best so far, the frame playing now the first best, so he jumps only
  to a better one; one within 0.2 s of the same take (`sameFrame`) is no jump. When matching starts, the trajectory
  alone decides.
- **The pose**: the frame's clips, the figure's own (his weapon's and kit's variants: `clipName`), sampled at their
  phases and blended by the frame's weight; a frame and the next interpolated. Every track of the clip is written (the
  weapon's, the pack's), so nothing of the clip he was told to play shows through.
- **Inertial blending**: on a jump, the offset from the pose shown to the new one is kept and decays (half-life
  `halfLife` 0.1 s): no pop, into matching, between frames, and out of it (back to the mixer's pose).
- **The fallback** is the clip-driven locomotion as before: matching is on only while he plays one of the
  database's clips (idle, walk, run; `state` and `shown` the same: not during a reload or a throw), for a human,
  near, on a tier that matches. Far agents, the crowd and every other kind keep their clips.

**The switch**: the rules' `enabled`, the tiers' `match` and `footLock` (ultra and high both; medium the feet only;
low and lowest neither), and Graphics › People's motion (ui/settings.js `graphics.motionMatching`: auto the tier's,
on, off; main.js `setMotionSetting`). The tier is render/quality.js `LIVE.name` (unset in node and before the first
quality: off).

**Costs** (node, this laptop class): a search over the 1 147 frames 0.013 ms (0.004 trajectory only), about 0.03 ms
with the bookkeeping; with ten searches a second that is under 0.001 ms a frame per figure; the pose (two clips'
tracks sampled, blended, the offsets decayed) about 0.01 ms a frame; the foot lock under 0.01 ms on the legs (the
full figure's matrices updated once more when a foot is held, as the adjustment layer's IK does).

### Foot locking

`FootLock`, after the body's fit (`feet(dt)`), with matching or without: a foot in contact (the matched frame's, or
the clip's own: `clipContacts`, the same rule run once per clip over its tracks, the clip's ground speed from
`MOVING`) is pinned at the world point where it came down, the leg reaching it (two-bone IK), eased on over
`footLock.blendIn` 0.06 s; it lets go when the foot lifts, or when the leg would be stretched past `reach` of its
length and further than the clip itself has it, easing off over `release` 0.12 s; gone `maxDrift` 0.35 m from where
the clip has it (a jump in place) it lets go at once. Plain clips are held only in `footLock.clips` (idle, walk, run,
aim-walk, aim, crouch, the guards, stairs); a walk held still (time scale ~0) is not. An adjustment's own `footLock`
(the animation editor's) takes precedence on its clip.

**Measured against the slope** (AAA-23 stage 3, WP-ANIM3: `footLock.onSlope`, `lockReach`): where his feet are put on
uneven ground (below), the reach is measured as that will have the leg: the hip lowered by the ground fit's last `dh`,
the held foot and the clip's foot raised or lowered by the ground's height over his level floor there (its `o`,
weighed by how far the fit is on). Up a steep slope the level floor's measure let the foot go a little early.

## Feet on uneven ground

AAA-23 stage 1 (WP-ANIM1): full-body IK on uneven ground, over the clips (made on a level floor through the root),
the matching and the foot locking above. operator/groundIK.js `groundFit` (OperatorFigure.update's hook, right after
`motion.feet`) for people; rig/beastGround.js `groundBeast` (render/animals.js, after `poseAnimal`) for the
skinned four-legged beasts; `groundParted` for the animals of parts (the cats, the dogs, the small ones). Its numbers:
src/files/rules/groundIK.json; the joints' ranges: the rig files, each kind's own beside its joints (the animals'
`jointRanges`, [below](#each-kinds-joint-ranges-with-its-joints); public/examples/rigs/human.rig.json `ragdoll` hinges and `tuning` `joint.ankle` −20…45°, `joint.ankleRoll` 15°,
read by operator/jointLimits.js); the sole's point: the human rig's `ground.contacts` (`soleL.at`).

**A person.** Each frame, for each foot:

- **The probe** (`groundProbeOf(world)`, one per world; its owner sets `fig.groundProbe`: render/enemies.js
  `driveOperator`, player/walk.js `thirdView`): sim/ground.js `groundAt` with its normal, looked for down from
  `probeUp` 0.6 m over the foot; the terrain read as the plane through its column's top along its neighbours' normal
  (a slope of voxels is a slope, not stairs of 5 cm columns); a structure's floor (a step, a kerb, a stair's tread,
  a deck) level. Ground more than `maxStep` 0.45 m from his root's: not reached for (the clip's foot as it is). A
  planted foot's probe is kept while it stays within `reprobe` 1 cm.
- **The sole** kept as far over the ground, along its normal, as the clip has it over the level floor (3 cm at rest;
  a stride's swing keeps its own height over the ground under it); turned to the ground while it is down (fully
  within `alignFull` 4 cm of its rest height, the clip's turn past `alignNone` 14 cm), then back within the ankle's
  range (`limitEnd`): on a step up with the knee over the toes the heel comes a little off, as it does.
- **The hips** lowered by as much as the lower foot needs (`maxDrop` 0.3 m; raised at most `maxRise` 4 cm where
  both soles are higher, facing up a slope), a lifting foot's need left out as it lifts (`hipLiftFrom` … `hipLiftTo`).
- **The legs**: two-bone IK (animAdjust.js `solveLimb`: the least turn from the clip's leg, so nothing pops), the
  knee towards where the clip bends it leant forward; bent past the knee's range (the rig's ragdoll hinge), about
  its own hinge within it (jointLimits.js `hingeIK`); two passes, the second taking up what the ankle's range left.
- **The upper body** over the feet: the pelvis rolled towards the lower foot (`rollShare` of the feet's difference
  across the hips, up to `rollMax`, both feet down) with the spine turned back upright; the back leant into a slope
  ahead (`leanShare`, up to `leanMax`).

**With A10's foot locking.** The lock holds a foot where it came down in x and z; this sets its height and turn on the
ground there. A locked foot is down: its sole at its rest height over the ground (the lock's own height is that of
his level floor when it came down, wrong once his root has gone up or down the slope since) and flat on it, whatever
turn its leg gives it as his body goes on over it. So a held foot stays put on a slope (test: under 1 cm).

**Eased.** On and off over `blend` 0.15 s (from the clip's pose: about 7 mm a frame at most coming onto a 20° slope);
the ground followed with a time constant of `follow` 0.05 s; off, the ground last seen kept while it eases out.

**When.** Only at the close rungs of detail (`fig.lodRung`: render/enemies.js `lodBefore`'s level, 0 the nearest; the
player's 0; a figure with none is near when its owner marks `fig.motionNear`): see [by the rung of
detail](#by-the-rung-of-detail), while he plays one of `human.clips` (idle, walk, run, aim, aim-walk, crouch, the guards, talk, at the bar …), upright,
and no other IK has his legs (an IK pose: a rider, a climber, the crew on a heeling deck with their own
`groundFeet`; a vault, `fitParkour`; a wall move, `fitWall`). The stairs' own clips (stairsUp, stairsDown) are made
for stairs and left as they are; standing on stairs plays idle, and that is fitted. Its readings: `fig.groundIK`
(`w`, `dh`, `roll`, `lean`, per side `o`, `t`, `lift`; `stats.probes`). **No setting** (WP-HANDLOD, the user's
answer 701): the Graphics › Feet and hands switch is gone (ui/settings.js drops an old save's `graphics.bodyIK`); the
feet, the paws and the hands go by the rung of detail alone, as the head does, how far by the tier (below).

### By the rung of detail

WP-ANIM3 (round 295; the user: on at the close rungs, where it can be seen and the machine has the budget, off at the
far rungs, where nobody notices): the feet and paws are fitted by the figure's rung of detail, not by a Graphics
switch. operator/groundIK.js `feetFitAt(rung, family)`: a person's on at the tier's last close rung and nearer
(render/enemies.js's levels 0–3; the player 0). A figure's rung: `fig.lodRung`, `F.lodRung` (its owner's); off, it
eases back to the clip over its blend and asks the ground nothing.

**The close ranges by tier** (WP-HANDLOD, the user's answer 702): how far "close" reaches is a per-tier setting, as the
body hair's card budget is: render/quality.js `figureLadder.close` (ultra 4, high 3, medium 2, low 1, lowest 0) picks a
step of src/files/rules/groundIK.json `lod.close` (`closeRanges`):

| step (tier) | people: rungs fitted (feet, hands) | beasts' feet | dogs' and small animals' paws |
|---|---|---|---|
| 4 (ultra) | the nearest 3 (close, near, figure) | within 50 m | within 20 m |
| 3 (high) | the nearest 2 (close, near) | within 40 m | within 16 m |
| 2 (medium, the reference) | the nearest 2 | within 30 m | within 12 m |
| 1 (low) | the close rung | within 22 m | within 9 m |
| 0 (lowest) | the close rung | within 15 m | within 6 m |

The animals go by their distance from the eye (`F.fitDist`, set by render/animals.js and render/dogs.js;
`feetFitWithin(dist, family)`), no longer by `animalLod`'s rungs × `creatureLod`; with no eye (a test, a lab) by
their rung against the rules' fallback `lod.beasts` 1, `lod.parted` 0. The hands use the same people's step
(operator/handReach.js `handsOnRung`; `handReach.json lod.maxRung` only where there is no table).

**A beast** (horse, deer, cattle, goat, boar, fox …: render/beasts.js, its legs `LF`, `RF`, `LH`, `RH` as chains
of bones 0–2 to the hoof 3, rig/beastClips.js `ikHandles`): each hoof's ground probed; the body (its pelvis and chest
together: the `body` bone, `hips` and `chest` under it) pitched by the difference between the fore and hind feet's
ground over their span (up to `beasts.maxPitch` 0.45 rad), the head kept up by `headKeep` of it; then
lowered by as much as the hoof furthest below its place, carried with it, still needs (`maxDrop`; raised at most
`maxRise`: across a slope the downhill legs reach and the uphill ones fold); each leg onto its hoof's place, the hoof
turned to the ground where it is down (standing, or down by its gait). Over its foot lock (beastClips.js
`footLock`). At the close rungs (`F.lodRung`, the rules' `lod.beasts`: [by the rung of detail](#by-the-rung-of-detail)),
upright (no pitch of its own), not in `skipAnims` (a leap, lying, the air).

- **Within its joints' ranges** (stage 2, WP-ANIM2: `beastLimits`): a leg that must be shorter is first folded as its
  gait folds it (`beasts.fold`: bones 0–2 turned about x per unit of fold, render/beasts.js `legCycle`'s, by as much
  as brings the hoof as near the hip as its place is), then reached by CCD (`iters` 12) with each joint put back in
  its range after each turn: each joint's range its own rig file's, beside the joint ([each kind's joint ranges with
  its joints](#each-kinds-joint-ranges-with-its-joints): bone 0 its upper leg's ball cone, bone 1 the elbow or the
  stifle, bone 2 the fore knee or the hock, hinges about x only: no sideways bend). A range is never narrower than
  where the clip itself has the joint (lying, a rear: the clip's own), so nothing snaps as it eases in.

**An animal of parts** (stage 2: rig/beastGround.js `groundParted`; a cat, a big cat, a rabbit, a squirrel and (round
295) a mouse from render/animals.js, a dog from render/dogs.js, each at the close rungs (`lod.parted`); the kinds
`parted.kinds`; a mouse sniffing up on its hind legs left alone, `skipByKind`): the same probe, pitch (its `body` part turned, its neck kept up by `headKeep`) and
drop, its lengths in its legs' length (top to paw); each leg of two parts (`top`, `low`) bent in its own plane by
two-bone IK: the low part's fold from the lengths, its way the clip's where the clip bends it past `bendTrust` 0.2 rad,
else `fold` (front −1, hind +1, as the dogs' gait folds them), the top turned to bring the paw onto its place; both
within its own rig file's ranges (`partedLimits`; or the clip's own). Sitting, lying, asleep, howling, a leap: none
(`skipAnims`). On a 15° slope or a step of a quarter of its legs' length its paws stay on the ground within a
centimetre or so (test/anim3Ground.test.js).

- **Paws turned to the ground** (stage 3, WP-ANIM3: `pawTurn`, `parted.paw`): the lower leg's lowest part (its paw:
  the part lowest down of a lower leg of two or more drawn parts; a lower leg of one piece is left alone) turned about
  its sole's middle from the clip's turn over the level floor towards the ground's normal, within its rig's
  `<leg>paw` `pitch` (about the leg's hinge; the house cat's ±0.6 rad) and `roll` (across it; ±0.3 rad); fully where the clip has the paw within
  `downFull` of the level floor, not at all past `downNone` (in its legs' length: a swinging paw keeps the clip's
  turn). Its rest under the lower leg is put back each frame before the clip's turn is read, and when the fit has
  eased off. Readings: `F._gik.pawTurn` (per leg [pitch, roll] rad).

### Each kind's joint ranges with its joints

WP-ANIM3 (round 295; the user: keep the joint ranges stored with the joints, model by model): each four-legged kind's
legs' ranges for the living animal are in its own rig file, an entry beside each joint (`jointRanges`, keyed by the
joint's bone; each with its `joint`'s name and `type`), and the ground fit reads them from there and nowhere else
(rig/beastGround.js `beastLimits`, `partedLimits`; `rangesFrom` says which rig they came from and whether it was the
kind's own). The rules hold no shared range tables any more (gone: `beasts.joints` `cone`, `fore1`, `hind1`;
`parted.joints`; `parted.paw` `pitch`, `roll`).

| Kind | Rig | Joints |
| --- | --- | --- |
| horse, deer, cattle, sheep, goat, boar, fox, elephant | rigs/<species>.rig.json | `<leg>0` the shoulder or the hip (a ball: `cone`), `<leg>1` the elbow or the stifle, `<leg>2` the fore knee or the hock (hinges about x: `lower`, `upper`) |
| house cat | animals.rig.json `parted` | `<leg>top` the shoulder or the hip, `<leg>low` the elbow or the stifle (hinges), `<leg>paw` (`pitch`, `roll`) |
| dog (every breed: one body) | animals.rig.json `dog` | as the cat's |
| mouse | animals.rig.json `mouse` (its legs' ranges only, no ragdoll) | as the cat's |
| tiger, leopard, lion, rabbit, squirrel | rigs/<species>.rig.json | as the cat's |

`<leg>` is LF, RF, LH, RH (right as left). The values by anatomy: the balls' cones and the skinned beasts' lower hinges
as their ragdolls' (WP-RAGDOLL5); the elbow and the stifle by species (the horse's as before, −1…0.4 and −0.4…1.5
rad; the deer's, the goat's and the fox's further, the cattle's and the boar's less, the elephant's least); the
animals of parts' (WP-RAGDOLL6's ragdolls within them): the house cat's as the rules had them, the leopard the most
supple of the big cats and the lion the stiffest, the rabbit's hind legs folding furthest, the squirrel's paws turning
most. Which rig a kind of parts reads: `parted.rigs` (dog, cat, mouse in animals.rig.json), else its species' own
file. **The fallbacks** (only for a kind with no ranges of its own): a skinned beast with no rig file (a species not
in the library, a fitted body moving as one) the horse's (`beasts.joints.fallback`); an animal of parts with none
the house cat's (`parted.fallback`). Every quadruped in the library has its own, so none uses them today.

## Clips that keep their object

An interaction clip names the object it works on, so the Rig's stage shows it and moves it with the clip
(WP-SKILLDOOR). The clips and their objects are in `src/files/rules/clipObjects.json`: per clip the object type
(`curtain`, `door`, `doorSliding`, `doorDouble`, `car`), its pivot or attach point in the figure frame (x his left, y up,
z ahead), whether it faces him (`turn` 180), and three tracks against time: how far it is open (`open` 0..1 or
`gather`), where his feet are (`travel` [t, x, z]) and which hand is on the handle (`hand` {s, w}).

- `src/sim/clipObjects.js` reads it (pure): `clipObjectState(name, t)` gives the open amount and the travel,
  `handleAt` the handle's place as the leaf swings or slides, `handTarget` the hand's target clamped to his reach.
- The figure clips in `operator/rig.js` follow it: `curtainAside` and the door clips (`doorPush`, `doorPull`,
  `doorSlideL`, `doorSlideR`, `doorCloseR`, `doorSlideCloseL`, `doorSlideCloseR`; WP-DOORS2: `doorCloseL`, a pulled door
  shut from the far side, and `doorPushDouble`, `doorPullDouble`, both leaves of a double door) put the hand (a
  double's two: `hand` and `hand2`, `handTargets`) on the handle from the same numbers, and the legs walk only while
  the travel track moves, so he stands while he opens. A hand may take the leaf elsewhere than its handle (`hand.r`
  along it from the hinge, `hand.y` high). Each door clip says how its door is laid for a leaf of another width
  (`widen`: `pivotFor`), so the world's walk stands at any leaf by its own width.
- `src/rig/clipObjectPreview.js` draws the object on the Rig's stage beside the selected figure: the door rigs of
  `parts.rig.json` (built by `partsModel` in `rig/partsRig.js`; the double door's two leaves), the library's cloth
  curtain (`furniture/curtain`: its rail, posts and cloth, the cloth gathered to his left as he draws it; a rail and
  panels while it loads), and for `carEnter`, `carDoorClose`, `carSit` and `carExit` the scene's own vehicle (the
  car, suv or van last on the Rig's parts pane or vehicles' stage, else the person's squad's, else the car: clipObjects.json
  `vehicles`) played by its own part clips (`car.getIn` → `suv.getIn`, `van.getOut` …, the stretch's times scaled by
  the two clips' lengths: sim/clipObjects.js `vehicleClip`) at the clip's time. The object moves back by the travel, so
  it stays put while he walks.
- **The curtain** no longer walks him forward while he draws it: he stands for `curtain.stepFrom` s (at
  `curtain.standPace` in the world's cloth act, `sim/clothCut.js`) and steps through after.

The world uses the same clips for doors: see [The door walk-through](../people/humans-and-archetypes.md#the-door-walk-through).

- **A thing held in the hand** (FEAT-458 WP-PHONECALL): the phone clips (`phoneTake`, `phoneToEar`, `phoneCall`,
  `phoneFromEar`, `phoneText`, `phoneStow`) keep the phone (`object.type` `phone`, `object.id` its library object) with a
  `held` track (0 in his pocket .. 1 in his hand). The stage draws nothing for it: the figure holds it on his hand's grip
  (operator/phoneHold.js), so it moves with the hand wherever the clip is played. See
  [A phone call and a text](../people/humans-and-archetypes.md#a-phone-call-and-a-text).

### The object's tracks in the clip editor

WP-DOORS2. A clip that keeps its object opens in the animation editor (✏️ Edit) with a section **The object (its tracks,
keyed over the clip)** (editor/animEditor.js `drawObject`; its handle `rig/clipObjectEdits.js` `clipObjectEdits`):

- each track the clip has (how far open or drawn aside, his feet's travel x and z, each hand's weight on it) as curves
  over the clip, its keys as dots (a click goes to that time), the playhead with the Rig's transport;
- a slider per channel at the time shown: moving it keys it there (a key within 0.02 s: its value); **✕ Key** takes the
  key at that time out (not the last);
- the Rig's stage shows the object moving by the edit at once (sim/clipObjects.js `setClipObjectTracks`, laid over the
  rules' tracks; the world's door walk in this page reads it too);
- **💾 Keep in this browser** (localStorage `rig.clipObjects.v1`, laid over the rules again as the Rig opens:
  `loadClipObjectEdits`), **↺ The rules'** (the edit dropped), **⧉ As JSON** (the clip's entry with its tracks as they
  are now, copied, for src/files/rules/clipObjects.json).

A car clip's object is its vehicle's own part clip: edited in the parts pane, not here.

## Hands on what they touch

AAA-23 stage 2 (WP-ANIM2). **The contact hook** (sim/handContacts.js): the action a person is at puts a contact on
him per hand, `e.handTouch = { L, R }`, each `{ p, n, kind, until }` (a world point of the surface, its normal out
of it, a kind of the rules', the world time it holds to: an action that goes on sets it again each step, so it lets
go by itself when he stops). His owner hands it to his figure (`fig.handTouch`: render/enemies.js `driveOperator`,
`liveTouch`), and operator/handReach.js `handReach` (OperatorFigure.update's hook, after an IK pose's turn) puts that
hand's palm on the point. Its numbers: src/files/rules/handReach.json.

- **The hand** turned with its palm against the surface (palm to −n) and its fingers the kind's way (`kinds.*.fingers`,
  in his frame, laid on the surface), then back within the wrist's range (jointLimits.js `limitEnd`: the rig's
  `joint.wristSwing` 75°, `joint.wristTwist` 80°): with the forearm down to a counter the palm is flat within some
  30°, as far as the wrist bends.
- **The wrist** where that palm lands on the point (the palm's middle `palm.along` 7.5 cm from the wrist along the
  fingers, `palm.off` 2.2 cm off the bone); the arm bent onto it by two-bone IK from the clip's arm (`solveLimb`, the
  elbow where the clip bends it leant back, down and out a little: `elbowBias`), past the elbow's range (the rig's
  ragdoll hinge) about its own hinge within it (`hingeIK`); `passes` 3, the palm's point again from where the wrist's
  range left the hand (test: under 1 cm, elbow, wrist and shoulder in range).
- **The shoulders** following a little: the chest turned towards it (`shoulderShare` 0.3 of the way the hand goes,
  more where the arm does not reach `reachFrac` of its length; at most `shoulderMax` 0.14 rad), undone next frame.
- **Eased** on over the kind's `in` and off over its `out` (smoothstep from the clip's: no step either way); a moving
  contact followed with a time constant of `follow` 0.06 s; a rail's or a rung's fingers closed round it (`hand`
  `grip:<r>`: `fig.ikHand`, operator/figureDetail.js).
- **When**: near only (`fig.motionNear`; `fig.handNear`: the hands only, render/frigateCrew.js's crew), on a close rung
  of the people's ladder (below: [by the figure's rung](#hand-holds-and-idle-reach)), no other IK on his arms (an IK
  pose: a car door's handle, a belay, a rider; a wall move; a vault), not in `skipClips` (dying, prone, swimming,
  throwing …). Its readings: `fig.handReach` (`L`, `R`: `w`, `kind`, `reach` m the palm is off).

**Wired.** At the bar (the voyages' crews ashore at a tavern, world/transport/sea/ashore.js; the climbing gym's
drinker standing at the pick-up end, sim/climbGym.js): `touchBar`, his left forearm on the counter as the drinkBar
clip has it, the counter's near edge found ahead of him (`bar.aheadFrom` … `aheadTo`, a counter's height
`heightMin` … `heightMax` over his feet; the gym's counter top known), the hand `inset` in from it. Opening a door
(ai/enemies.js, a closed door in his way): `touchDoor`, his right palm on its face at the handle (its voxels' thin way
its normal, towards him; `handleOut` off its middle on his right, `handleY` up).

**Leaning, ladders, the player** (stage 3, WP-ANIM3; the numbers `lean` and `ladder` in handReach.json):

- **Leaning on a wall or a railing** (`findLean`, `leanOn`): where he stands still, looked for once a place
  (`e.leanSpot`; again when he has moved `lean.moved` 0.3 m, gone up or down, or turned some 20°): beside him (his
  left, then his right), then ahead, `lean.from` 0.25 … `to` 0.6 m out from his middle in steps of the world's
  voxels. A wall (solid at `wallY` 1.3 m over his feet and `wallSpan` over that): that side's hand (ahead: the right)
  flat on its face at `wallY` (`touchWall`, normal towards him). Else a railing's top (the highest solid between
  `railMin` 0.8 and `railMax` 1.2 m with `railRoom` free over it): that side's hand closed round it, ahead both
  hands `railApart` 0.5 m apart (`touchRail`). Something lower in the way stops the look that way. Wired: a guard
  held at a waypoint of his round standing easy (ai/enemies.js: patrol, not moving, not aiming, no stance), a climber
  resting on his feet at the gym (sim/climbGym.js `stepRest`), a voyage's crew waiting on the quay for the boat
  (world/transport/sea/ashore.js `waitBoat`).
- **Holding a ladder** (`ladderGrip`, `touchLadder`, `touchRung`): a ladder `{ foot, top, width }` where his feet
  are. A steep one (pitch at least `ladder.steep` 60°) by its rungs (`step` 0.25 m apart from its foot): each hand
  on the rung nearest `reach` 1.2 m over his feet, the left and the right a rung apart by turns as he climbs (hand
  over hand), `inset` in from its sides, the palm to the rung's face; a companion ladder (a ship's, 45°) by its hand
  ropes either side (`ropeOut` outside its sides, `ropeY` 0.95 m over its treads, `ropeAhead` 0.25 m ahead of him
  along it), closed round them. His left is the side to his left as he faces (up it facing it; down a companion
  ladder facing the way he goes). Wired: the frigate's crew going up or down her
  companion ladders (ai/crews/crew.js `placeOnSeg`: the grip in her frame on the pose, `pose.touch`;
  render/frigateCrew.js `touchWorld` turns it to the world for `fig.handTouch`, `fig.handNear`).
- **The player's own hands** (player/walk.js `touchMe`: you as the hook has a person, your feet and your heading;
  `thirdView` hands `liveTouch` of it to your figure): a door you open (`touchDoor` from `use`); standing still
  (idle) for `lean.after` 1.5 s, a wall or a railing beside you (`leanOn`). Your figure in third person (`handsOn`);
  in first person the view model's free hand (stage 4, below).

**A swinging leaf, the first-person hands, the shipyard's ladders** (stage 4, WP-ANIM4; the numbers `door`, `ladder`
and `viewModel` in handReach.json):

- **A door's leaf followed as it swings** (`followDoor`, `doorLeaf`): `touchDoor` also starts a follow on him
  (`e.doorTouch`): the point his hand took, in the leaf's own frame. Each step (ai/enemies.js for the people,
  player/walk.js `handsOn` for you) it is turned with the leaf to the world again and set as his contact, its normal
  with it, so the palm stays where it took the leaf as it opens. The leaf as it is: a city building's door on its
  physics hinge (world/gen/city/cityRig.js, `w.cityRig`: the leaf's body), else the door as drawn (render/doors.js
  publishes `d.leafDrawn` each frame: its pivot at the hinge edge, the hinge's angle from the Rig's door clip, a
  sliding leaf's run), else (nothing draws it: a test, a headless run) measured from its voxels as render/doors.js
  measures them and swung `door.openAngle` 1.55 rad over `door.swing` 0.9 s. He lets go when the leaf has not moved
  for `door.settle` 0.35 s, the point is `door.letGo` 0.8 m from him (he walked on through) or after `door.follow`
  2.5 s; the hand then eases off by the kind's `out`.
- **The first-person hands** (player/view/vmReach.js; walk.js `vmHandOn` from `updateGun`): the view model's free
  hand (its left bone; the right stays on the weapon's grip, the weapon where it is) goes to the contact the hook has
  on you (`handsOn`: a door you open and its swinging leaf, a wall or a railing you stand by, a rung), the left contact
  first, else the right. The point brought into the camera's frame and within the view model's own arm
  (`viewModel.shoulder` in camera space, at most `reach` 0.62 m from it; one farther than `letGo` × reach is not
  reached), then into the gun group's frame: the left bone's offset is that point less where its grip sits
  (viewModel.js `vmLeftRest`), blended over the reload's and the pistol's offsets by the weight, eased on and off by
  the kind's `in` and `out` and following it (`follow`). Not while aiming (over `aimMax` 0.5), reloading or firing.
- **The shipyard's men on her ladders** (world/transport/sea/shipyard.js `onLadder`, from `go`): going up or down
  a ladder (her entry's battens, a stage's ladder over her side: `climb`; a companion ladder between her decks), the
  ladder from where that leg began to where it goes (her entry's own: `ENTRY_LADDER`, a batten a step), his hands on
  its rungs or hand ropes (`ladderGrip`, which now takes a ladder's own `step`: `pose.touch`, mapped from her frame
  into the yard's with the rest of his pose; render/frigateCrew.js `touchWorld`), his feet on a steep one's rungs
  (`ladderFeet`: each ankle `ladder.footUp` 0.08 m over a rung at or under his feet, `footBack` towards him,
  `footOut` either side, a rung apart by turns: `pose.feet`, the figure's leg IK), and on a steep one he faces it going
  down as going up. Feet only in an IK pose leave his hands to the hook (`handsFree`: operator/handReach.js).

### Hand holds and idle reach

AAA-23, WP-REACH (round 296; the user's answers 335, 364 and the LOD answer of 2026-12-30). Numbers: `idle` and `lod` in
src/files/rules/handReach.json, the kind `stile` (a ladder's side gripped: the fingers round it across).

- **Hand holds** (sim/handHolds.js): what offers a hand somewhere to rest, tagged in its data. A library object's
  entry.json `holds` (its frame): `{ kind: 'rail' | 'bar' | 'table' | 'wall', a, b, n?, out? }` a line along it (a
  railing's top, a counter's or a table's near edge, a wall's face at its foot), the surface's normal, the side one
  stands on (none: either); `{ kind: 'ladder', a: foot, b: top, width, out? }`. Tagged so far: the wooden fence
  (buildings/parts/fence: its top rail), the dining table and the desk (furniture/dining-table, furniture/desk: their
  long edges). public/library/models/imported.json `holdsOf` (at the copy's scale; kept in a scene's embedded copy), models/voxelizer.js
  `placeHolds` turns and moves them with the object into `w.handHolds`. A ship's from her layout: ai/crews/crew.js
  `frigateHolds` (her rail along each side at `railY`, `idle.ship.inboard` in from her inner face, in straight pieces of
  `idle.ship.piece` m; her ladders), in her frame.
- **Found near a person** (`findHold`): the nearest of an act's kinds within `idle.find` 0.9 m of his feet across the
  ground, its height over his feet in the kind's band (`idle.bands`, × his size), on its `out` side.
- **The idle acts** (`idleGrip`, `idleReach`): **railLean** both hands on the rail's top `railApart` 0.5 m apart
  about the point nearest him, his left hand to his left; **wallLean** the hand on the wall's side (ahead: his right)
  flat on its face at `wallY` 1.3 m; **barRest** the hand nearer the edge (ahead: his left) `barInset` onto a bar top
  or a table, `barSide` along it; **ladderHold** both hands round its sides (`stile`) at `ladderY` 1.25 m over his
  feet. Each hand only within `armReach` 0.7 m (× size) of his shoulder (`shoulderY`, `shoulderOut`): one farther
  off is left off, never stretched past his arm (the figure's IK keeps the elbow, wrist and shoulder in their ranges,
  operator/handReach.js). Set again each step and held `idle.hold` s, so the hands stay on while the clip breathes and
  shifts his body under them; `endIdle` (or the act no longer called) lets go, the hands eased off by their kind's
  `out`. The hold found once a place (`e.idleHold`, again past `idle.moved`); none tagged: railLean and wallLean
  take what the voxels show (`findLean`). `opts.face` turns him to a rail, a wall or a ladder.
- **Wired**: the actor's acts (library/models/actor.json, sim/acts.js `stepActors`): **railLean**, **wallLean**, **barRest**,
  **ladderHold**, on for `idle.actor.lean` 12 s then free `rest` 4 s, again (the scene *Men at work*, actsYard: a man
  at the fence's rail, one with a hand on a brick wall). **The frigate's crew at her rail** (ai/crews/crew.js
  `IDLE_POSE.rail`): his spot's rail found in `frigateHolds`, his hands on it through the hook (`pose.touch`; no IK
  hands, so render/frigateCrew.js marks the pose `handsFree` with his back leant `idle.ship.lean` swaying `sway` with
  his breath); her rail not found (a boy too small for it): the IK hands as before.
- **By the figure's rung, not a Graphics setting** (the user, 2026-12-30): `handsOnRung` (operator/handReach.js): the
  hands reach at rungs up to the tier's last close rung (WP-HANDLOD: groundIK.json `lod.close` people by
  render/quality.js `figureLadder.close`, the feet's own: close and near on medium and high, also figure on ultra, close
  only on low and lowest; `lod.maxRung` 1 where there is no table; render/people.js RUNG, `fig.rung` from
  operator/rig.js `ladderStep`), not beyond (far off nobody sees it, the clip plays as it is while the idle act still
  runs). A figure with no rung yet: on its low meshes the figure rung, else close. There is no Graphics › Feet and hands
  setting any more (WP-HANDLOD; the first-person view model's own reach, player/view/vmReach.js, is unchanged).
- **What the ships could reuse next** (studied: ai/crews/crew.js, render/frigateCrew.js, vehicles/ship/frigateLayout.js,
  world/transport/sea/shipyard.js, ai/commanders/naval.js; only the rail lean built):
  1. *Climbing the shrouds* (crew.js `aloftRoute`, `ratlineAt`: the hands now put by the frigate's own IK pose,
     `pose.hands` with `out`, limbIK, no joint ranges): the ratlines as ladder holds in `frigateHolds` (a shroud a
     side, a ratline a rung) and the hands through `ladderGrip`'s rungs hand over hand, the feet left to the pose
     (`handsFree`) as the shipyard's ladders do. Recommended first: the most seen, and it puts the climbers' arms in
     their ranges.
  2. *Holding on in a heavy sea*: when she heels or pitches past a rule's angle (her `ship.state.heel`), a man on deck
     with no task takes the nearest rail or ladder of `frigateHolds` with the hand on her low side (`findHold`,
     one-hand `railLean`), his feet already fitted to her deck (`ground`). Recommended second.
  3. *Waiting at a ladder's foot* (a man sent below, the watch changing): `ladderHold` on her companion ladders, already
     in `frigateHolds`.
  4. *Over the rail when boarding* (naval.js, crewClips.js `boardVault`: the left hand on the rail and the shroud keyed
     in the clip): the rail's point from `frigateHolds` as the left hand's contact, so it lands on her rail at any heel.
  5. *The boats' crews* (render/boatCrew.js) and *the shipyard's stagings* (shipyard.js): gunwales and staging rails
     tagged the same way; low priority.

### A BVH or FBX file (rig/bvhImport.js, rig/skeletonMotion.js)

**+ New clip › 🦴 From a BVH or FBX file** (the workbench's Animations) or **+ New animation › A BVH or FBX file**
(the editor's form): `parseBVH` (the hierarchy, channels in their order, degrees; end sites), the joints found by name
(**src/files/rules/bvhNames.json**: Mixamo's with or without `mixamorig:`, CMU's, Blender's, the common ones; a
skeleton missing one says which), each frame posed and its joints' points made into the landmarks the video capture
gives (shoulders, elbows, wrists, hips, knees, ankles, heels under the ankles, toes; nose and ears from the head's
turn) and retargeted by **the same code as the video** (rig/videoMocap.js `retarget`, FEAT-3): each bone's direction
and twist onto ours. Its own rest pose and bone axes do not matter; its axes (up from the hips to the head, left from
the right hip to the left: a Z-up or -Z-facing file comes out standing and facing ahead) and its size (its legs
against ours) are corrected. In place, unless **keep its travel**: the hips' travel over the ground in the root keys,
scaled to our legs. The clip is a custom clip like the video's (keys over `_rest`), edited in the clip editor.
test/fixtures/stepAndBend.bvh is a hand-written test file of our own.

**An FBX, GLB or glTF** (FEAT-369: a Mixamo download, with skin or without; an FBX exported from an Agora community
rig): `rig/skeletonMotion.js` reads it with three's FBXLoader (or GLTFLoader), takes its bones and its first
animation and samples them at 30 a second (`skeletonMaps.json` `sampleFps`) into what `parseBVH` gives, with its
**bind row** (its bones' rest turns: an FBX's bones have their own, a BVH's are zero). The retarget above is shared;
points fixed to a joint (the ears, the toes' fallback) turn with it from its bind pose.

- **The bone map** (`src/files/rules/skeletonMaps.json`): a skeleton told by its prefix (Mixamo:
  `^mixamorig\d*:?`, so `mixamorig:Hips` as exported and `mixamorigHips` as FBXLoader leaves it) and 80 % of its
  names; its bones onto ours: `Hips` → hips, `Spine` → spine, `Spine2` → chest, `Neck`, `Head`, `LeftArm` →
  upperArmL (not `LeftShoulder`, the collarbone), `LeftForeArm` → foreArmL, `LeftHand` → handL, `LeftUpLeg` →
  thighL, `LeftLeg` → shinL, `LeftFoot` → footL, `LeftToeBase` → the toe point, the same on the right; then
  `roleOfBone`: each of our bones as the point where it starts (upperArmL → the left shoulder…). Another skeleton's
  joints are found by name (`bvhNames.json`).
- **Local-only:** a Mixamo clip is marked `source: { from: 'mixamo', licence: 'Mixamo', localOnly: true }` (its
  raw animation files may not be redistributed; the user's decision 2026-12-25); so is any clip with **🔒
  local-only** ticked (an Agora rig's). It is kept in this browser's library and left out of **⇪ To the project**
  (`ai/customAnims.js` `projectLibrary`). See [free asset sources](../free-asset-sources.md#mixamo).
- **Tests:** test/mixamoRetarget.test.js (a synthetic Mixamo skeleton with rest turns of its own).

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
- The assistant's keys: src/rig/clipKeys.js, src/files/rules/assistRig.json (`limits`); test/assistRig.test.js
- Shipped data: src/files/clips.js; scripts/clips.mjs, scripts/clipData.mjs, scripts/serve.mjs (`--dev-save`)
- Motion matching and foot locking: src/operator/motionMatch.js, src/operator/motionDb.js, scripts/motionDb.mjs,
  src/files/motionDb.json (+ motionDb.js), src/files/rules/motionMatching.json; BVH: src/rig/bvhImport.js,
  src/files/rules/bvhNames.json; test/motionMatching.test.js (+ test/fixtures/stepAndBend.bvh); FBX (Mixamo, Agora):
  src/rig/skeletonMotion.js, src/files/rules/skeletonMaps.json; test/mixamoRetarget.test.js
- Feet on uneven ground: src/operator/groundIK.js, src/rig/beastGround.js, src/files/rules/groundIK.json;
  test/groundIK.test.js, test/groundIKBeasts.test.js, test/anim3.test.js (paws, the lock's reach, the setting)
- Hands on what they touch: src/operator/handReach.js, src/sim/handContacts.js, src/files/rules/handReach.json;
  test/handReach.test.js, test/anim3.test.js (leaning, ladders), test/anim4.test.js (a door's leaf, the view model's hand,
  the shipyard's ladders); the first-person hands: src/player/view/vmReach.js; the close ranges by tier: src/render/quality.js `figureLadder.close`,
  groundIK.json `lod.close`; test/handLod.test.js (WP-HANDLOD)
- Code-made clips: src/ai/crews/crewClips.js, src/render/frigateCrew.js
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
- Motion matching: no strafing or backward takes (the player's third-person figure faces where you look; walking
  sideways it plays the nearest forward frame); no aim-walk, crouch or weapon-specific takes; the takes are our
  procedural clips, so the matched motion is only as rich as they are (capture from video and BVH clips are not in
  the database yet); an edited (overridden) walk or run is played but the database's features are the built-in's.
- The run's stance is short (its thigh swings faster than the ground goes by): its feet are held a fifth of the cycle.
- Feet on uneven ground: the foot lock's reach test is measured against his level floor, so walking up a steep slope
  it lets go a little early; the birds and the snakes are not fitted; one dog body's ranges for every breed (a
  breed's own would be a rig of its own); a person's close rungs are whole rungs, so high reaches no farther than medium
  for people (only for the animals: WP-HANDLOD).
- Hands on what they touch: the fingers keep their own pose on a flat surface (no spread palm); the door's hand is put
  where `touchDoor` puts it (its middle and `handleOut` on his right) and kept there on the leaf, not on the drawn
  handle's own place; the first-person hands are the rifle view model's (other tools show no hands); you have no
  ladder to climb in the walk (a hatch or a ladder takes you to another zone), so the view model reaches a rung only
  where something sets one; the shipyard's men's feet on a companion ladder's treads are the walk's.
- Figure sound cues play only for custom clips and edited built-ins (the built-ins as made have none); an imported
  audio file is decoded on its first play (a moment's delay).

## History

- [Phase V](../../plans/history/plan3-m-az.md#phase-v--squads-as-groups-skill-tree-and-animations-as-overlays): the animations as overlays beside the figure.
- [Phase AQ](../../plans/history/plan3-m-az.md#phase-aq--the-rigs-overlays-agent-kinds-and-sword-clips): the sword clips.
- [Phase BG](../../plans/history/plan3-ba-bz.md#phase-bg--the-rigs-animation-editor): the animation editor (adjustments).
- [Phase BH](../../plans/history/plan3-ba-bz.md#phase-bh--custom-animations-in-the-skill-tree): new animations, in the skill tree.
- [Phase CL](../../plans/history/plan3-ca-cz.md#phase-cl--editing-any-animation-in-the-rig-parkour-against-its-obstacles): editing any clip, the transport, undo, keys, bake, src/files/clips.js, the crowd's gait, parkour feet, the skeleton and flow.
- [Phase DA](../../plans/history/plan3-da-dn.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack): a clip's soundtrack.
- [FEAT-7](../../plans/PLAN.md#feat-7) (WP-ASSISTRIG): the assistant keys a whole motion (`keyClip` `setKeys`) within the joints' limits.
- [FEAT-340](../../plans/PLAN.md#feat-340) (AAA A10, WP-MOTION): motion matching over our own clips, foot locking, the walk's and run's knee phase, a BVH import.
- [AAA-23](../../plans/PLAN.md#aaa-23) stage 1 (WP-ANIM1): feet on uneven ground, a person's and a beast's.
- [AAA-23](../../plans/PLAN.md#aaa-23) stage 2 (WP-ANIM2): hands on what they touch (the contact hook), the beasts'
  legs within their rig files' ranges, dogs and cats on uneven ground.
- [AAA-23](../../plans/PLAN.md#aaa-23) stage 4 (WP-ANIM4): a door's swinging leaf followed, the first-person hands on
  what they touch, the shipyard's men's hands and feet on her ladders.
