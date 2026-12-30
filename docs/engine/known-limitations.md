# Known limitations

Limits the engine has by design or by a technical ceiling, kept here rather than asked about again. Each line says
what happens, why, and where the code is. What is simply not built yet is in [the plan](../plans/PLAN.md), each item's
"Left".

## People

- **The teeth strip's ten slots a row (WebGPU and WebGL).** A molar past the strip's ten slots takes the end slot's
  shade and cannot be marked missing or gold on its own. More slots would need more than the 20 mask bits the
  strip has. See [the painted strip's missing teeth](people/hair-and-faces.md). (The user's question 599, 2026-12-30.)
- **A person's speech sound is kept in this browser's localStorage** (WP-LIPSYNC2), as his whole library is: at most
  `lipAudio.json speech.agentMaxBytes` (1.5 MB, about 17 s of 44.1 kHz 16-bit mono WAV); a longer one previews but is not
  kept (a compressed file, MP3 or OGG, keeps far longer lines). An object's sound is a file of its entry (IndexedDB), up to
  `maxSoundBytes`. See [speech kept with the rigged object](lip-sync-and-lip-reading-tools.md#8-speech-kept-with-the-rigged-object-wp-lipsync2).
- **A placed object speaks without its sound in the world** (WP-LIPSYNC2): its head plays the saved mouth and emotion
  on a loop; the sound plays in the 📦 Objects preview and the assistant's `lipSyncFromAudio`. A world sound that starts
  with a line (a trigger, distance, one at a time) belongs to the scene's sounds, not to the object.
- **An object's head with no morph targets shows only the emotion's jaw** (WP-LIPSYNC2): brows, lids and mouth corners
  need ARKit morph targets (`browInnerUp`, `mouthSmileLeft` …); the simple rig turns only the jaw's vertices.
- **The skin's direct light on WebGPU is multiplied by the skin mask** where WebGL skips it with a branch. If a
  value upstream were ever NaN this could show as a black spot where the albedo is fine; none has been seen. To change
  only if a shot shows it. (The user's question 605, 2026-12-30.)
- **A person's close range is whole rungs.** The tiers' close ranges (WP-HANDLOD) reach farther for animals on high
  than on medium (metres), but a person's feet and hands go by whole rungs of his ladder, so high fits the same two
  rungs as medium and only ultra reaches a third. See [hands by detail level](people/body.md#hands-by-detail-level).
- **The hands' fat is in steps of 0.1.** His hands follow his body's fat in steps (hands.json fat.fromBody.step), so
  a crowd shares a few hand meshes; two bodies a little apart in fat may wear the same hands. See
  [one fat, age and stiffness](people/body.md#one-fat-age-and-stiffness).
- **The WebGPU glitter's sun direction** comes from the GLSL material's last onBeforeRender, not a node update of its own. (673)
- **A speaking head without morph targets** (a simple jaw rig) replays its jaw vertices' old rest positions while it is sculpted, until the next redraw. (680)
- **The skin's painted beard under the hair shells** still uses its formula, not the painted zones (the fragment budget). (694)
- **WebGPU TAA motion vectors** leave out the neck's move (a millimetre or two). (743)
- **The hair shadow map's 'sum' material** compiles on its first draw (a small hitch). (745)
- **The blood colour setting** does not recolour a wound's own wet red in the skin shader (it keeps the shader keys). (753)
- **The rivulets' phase wraps every 40 m** of running (about 10 minutes): one small jump then. (766)
- **Bare and gloved hand meshes of one design** take two slots of the 24-mesh hand cache, so a gloved crowd fills it sooner. (580)
- **An evicted hand mesh** is freed 2 s after it is last worn; a figure drawn but not stepped holds it. (583)
