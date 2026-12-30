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

- **A person from a picture is read from the front, one picture (WP-PICPERSON).** His build, face and clothes come from
  the Pose Landmarker's 33 points and the picture's colours between them (src/objects/pictureSubject.js): a person seen
  from the side or the back, sitting, or partly hidden is not a whole person (the mesh's shape then decides); the face's
  proportions are the eyes', mouth's, nose's and the ears' span only (no jaw, cheeks or brows: the pose's face points
  are few); his sex and age are not read (the blank person's); a loose garment and a wide body look alike in a
  silhouette (the TRELLIS mesh's depth weighs in, 0.4); legs held together read as no gap between the thighs, so
  trousers may read as a skirt; the same colour above and below the hips (a matching suit) reads as one long garment.
  Headwear, jewellery, weapons, prints and patterns are not read (a plain colour a garment); his garments are the
  library's templates in the picture's colours, not their cut. See
  [a person shaped and dressed by the picture](local-3d-generation.md#a-person-the-blank-person-shaped-and-dressed-by-the-picture).
- **An animal from a picture is matched by its mesh's shape only (WP-PICPERSON).** The legs' count and length, its
  length against its height and wings are compared with the 24 species of src/files/rules/pictureSubject.json: species
  of a like build (a deer and a goat, the eagle and the buzzard) are told apart by little, a bird with its wings
  folded shows none, an animal lying down or with its legs hidden reads as legless (a snake or an object), and a picture
  gives no scale (its size is its species' unless a height is given). The import shows the nearest first for the user
  to change. See [what the picture shows](local-3d-generation.md#what-the-picture-shows-a-person-an-animal-or-an-object).
- **MediaPipe is fetched on a picture's import (WP-PICPERSON).** What the picture shows is found as it is imported, so
  the Pose Landmarker's runtime and model come from their CDNs then (once a session; it was only on 🧍 Rig as a
  person). Offline it cannot run, and the mesh alone decides (no person is found).
- **A pistol's look is only its look (WP-REBASE).** The pirate's flintlock (kit/weapons/flintlock, `gear.pistol`) is drawn
  in place of the 9 mm in his holster and his hand, but it fights as the loadout's pistol: its magazine, its reload clip
  and its muzzle flash are the 9 mm's (the flash a few centimetres inside the longer barrel's end). A muzzle-loader of its
  own would be a sidearm of the loadout (ai/loadout.js SIDEARM, a firearms rig) with its own reload clip. See
  [built from the blank person](people/clothes-and-kit.md#built-from-the-blank-person-with-his-own-kit-wp-rebase).
- **An own knife in his hand is the figure's fighting knife (WP-REBASE).** A knight's, king's or samurai's knife rides as
  the library's dagger in its scabbard at his belt; when he draws it, the dagger's blade leaves the scabbard and the knife
  in his hand is the figure's own fighting knife (operator/rig.js holdKnife), not the dagger's shape. The knife clips are
  made for that knife's grip.
- **The knight's, king's and samurai's protection is still the loadout's vest numbers (WP-REBASE).** Their archetype kits
  keep `armour: 'soft'` (the knight agent's `plates`) for the hits it stops, as before; no vest is drawn under their
  outfit (setOutfit takes the carrier off), their drawn armour is their outfit's and kit's objects (mail, plate,
  lamellar). Their skills and fights are kept as they were, so the numbers are too.
