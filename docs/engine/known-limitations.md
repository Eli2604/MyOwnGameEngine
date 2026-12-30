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

- **Shaved hair falls as short clippings**, not as whole long locks: a shave or a cut on long hair drops hairs of at most 6 cm (barber.json clippings.len) from the hair drawn under the brush; the hair itself goes when the stroke ends. See [at the barber](people/hair-and-faces.md#at-the-barber-shaved-hair-falls-one-undo-history-wp-barber). (WP-BARBER, 668)
- **Clippings collide with his hair's colliders** (the head, the torso padded by what he wears, a collar, the upper arms), not his exact skin or cloth mesh, and they land on his feet's floor (his frame's y = 0), not on props or the terrain round him. They are 1-pixel lines and are stepped only while drawn. (WP-BARBER, 668)
- **The groom's undo history lives while the Rig's sculpt mode is open** (100 steps, barber.json history.max): closing it keeps the groom but not its steps. The brush mask (🖌 Mask, 🧽 Unmask) is a tool aid, not a step. (WP-BARBER, 685)
- **His hair is not made again when nothing it is made from changed** (HairRig.drawKey): a stroke that changes data that does not show (a shave over skin already bare) still makes it again. (WP-BARBER, 669)
- **The hair's locks are a few chains, not every strand** (WP-HAIRCHAINS): a fringe, a bob's sides and a long beard swing as at most 12 locks round the head and 5 across the chin (hairStyles.json locks.bins, beard.bins), each the mean of its guides; a card between two locks is blended between them, and two locks never collide with each other (no hair-to-hair collision, as the ring's chains). See [hair that swings above the nape](people/hair-and-faces.md#a-fringe-a-bobs-sides-a-bun-and-a-long-beard-swinging-wp-hairchains).
- **The face is kept off the hanging hair by an ellipsoid** round the skull (hairStyles.json locks.colliders.skull) and a cylinder under the chin, not by the face's own mesh: the nose and the brow ridge stand a little out of it, so a fringe swung hard can touch them by a few mm. (WP-HAIRCHAINS)
- **A bun or an updo swings as one mass** on its tie (one chain through its coil): the coil itself is not loosened or bounced strand by strand. (WP-HAIRCHAINS)
- **The strands' overlay of a long beard does not swing** with its locks (it follows the head and the neck by height, as before); the scalp's overlay rides its locks. The beard's cards keep the shader's whole wind bend on top of their locks' swing (the scalp's cards keep `flowOnChains` of it). (WP-HAIRCHAINS)
- **A scalp rig always has the locks' bones** (16 chains × 4 links after the ring's 60, also for long hair with no locks), so a rig's bone count never changes when its hair is grown again; the bones of no lock stay still. (WP-HAIRCHAINS)
