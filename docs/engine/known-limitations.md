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
