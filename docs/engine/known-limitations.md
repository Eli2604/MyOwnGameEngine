# Known limitations

Limits the engine has by design or by a technical ceiling, kept here rather than asked about again. Each line says
what happens, why, and where the code is. What is simply not built yet is in [the plan](../plans/PLAN.md), each item's
"Left".

## People

- **A sleeve's own folds at the bent elbow** (WP-HUMANWORDS): the garments are draped in the bind pose with the elbows
  bent, and the drape's crease there keeps a few faces turned in (the pirate's shirt: 9 of 121 round the right elbow);
  their skin is smoothed (`garments.json` `clear.smooth`) so straightening the arm turns no more, but those the drape
  made stay until the live cloth takes over close up. ([clothes and kit](people/clothes-and-kit.md))

- **Body measurements** (FEAT-514, WP-MEASURE; [the body › Measurements](people/body.md#measurements-the-ruler-and-the-tape-feat-514)):
  - The tape is on his skin as the meshes give it: his clothed meshes taken in by their depth over the skin (the depth
    the sculpt is read at, clamped to −1.5..9 cm), not a separate bare body; the boots' and gloves' depths make the
    ankle, the wrist and the hand within a centimetre or two of a bare one. A garment's own drape (cloth) is not measured.
  - A figure is measured on the measuring body (`measureFig.js measureKit`: the operator's coarse meshes and an ICT
    head) with his body's numbers, not on the meshes he shows (WP-MEASURE2: the seaman's bare feet carry the boots'
    depths, the anatomical body under patterns is another surface): his own face's shape (a head preset, a sculpted head)
    is not in the head's tape, and the coarse meshes read 1–3 cm off the full ones he shows close up (the chest, the
    thigh). The first measuring on a page waits for it to be made (*Measuring…*).
  - The seaman's legs with bare feet (`rig.js bareFeet`) keep the boots' `userData.skinDepth` (the clone shares it), so
    anything reading the sculpt under them (`sculptLayers.js` anchors) reads it a boot's depth inside the foot; the
    measuring no longer reads them.
  - The drawn height (his body's top) is about 4 cm under `sim/body.js stature` (1.80 m for the average man: its crown's
    0.20 m over the head joint is more than the ICT head's); the panel and the ruler show the drawn one.
  - The limbs measured are his right's; a left one of another width (`asym`) is not listed.
  - The free tape is straight between its two points, not along the skin.
  - Some measurements have no knob of their own (under-bust, ankle, inside leg, back length, head length and breadth):
    they follow the others. The neck's width moves the neck's tape little (its narrowest is where the ICT head's own neck
    takes over); a neck past about 41 cm puts the neck's width at its end. Targets that pull against each other within
    the knobs' ranges (a woman's waist up and hips down by more than her bones allow) give the nearest body.

- **The pirate's bandana, baldric and earring** (FEAT-361, WP-PIRATEKIT; [the pirate's kit](people/clothes-and-kit.md#the-pirates-bandana-baldric-and-earring-wp-piratekit)):
  - Under the bandana his scalp's hair (its cards, the clump, the close strands, his face's shells) is not drawn at all, not pressed under the
    cloth: hair that would show below its hem (sideburns, the nape) is gone too; a long groom's chains still hang from
    his head below it.
  - The bandana is draped on the drape's head (an ellipsoid) and fitted down onto his own ICT head only when he is near
    and bare (the fit's rung, WP-PIRATEKIT2 `headCloth.hug`); further off the drape's is drawn: on the larger default ICT
    head (the bench's man) up to 9 mm into it at the crown's sides, up to 3 cm off it elsewhere. Fitted, each crown vertex
    is brought onto his skin by itself (no folds of its own where the pattern is too wide for his head). The knot is moved
    whole onto the back of his head; its tails are pushed out of him in the fit only, live they keep off his neck's capsule.
  - Its crown panels are cut for the ICT head (WP-PIRATEKIT3: the front hem low on his forehead): on the sculpted head
    (the drape, before the fit) its front stands up to 2.6 cm off his forehead. The crown is a coarse mesh (about 2.5 cm
    between vertices), so its front hem is a line of straight pieces that long.
  - Close up the garments follow the soft skin's lumps and the band's press (FEAT-24) by the weights of the body nearest
    each, so two layers still move a little apart (WP-PIRATEKIT3 keeps a garment's follow at least its under layer's,
    not the same); a lump swung far out can still bring a few millimetres of one through the next where they lie closest.
  - Only the bandana and the baldric are snug (`headCloth.snug`): a hood (the wizard's, the ninja's) still stands off his
    head by every layer of his trunk.
  - The baldric holds no sword of its own: a scabbard hangs at his left hip only when his kit carries a blade.
  - The seat's back panels are kept apart in the drape and the fit; the close rung's live cloth starts from that and is
    not held apart while it moves.
- **Hair on the collar, kit with no garments** (FEAT-257, WP-FIT5; [hair on his clothes](people/clothes-and-kit.md#his-hair-on-his-clothes-his-kit-with-no-garments-wp-fit5)):
  - The hair is laid on his garments where they are in the pose he had when it was fitted (in its bind pose through its
    skin); as he moves far from it (arms raised, head bowed) a strand can go back into the cloth, and the close rung's
    live cloth moving over it is not followed. A handful of vertices a figure stay in (where a strand meets two layers'
    edges at once): at most 0.06 % of the long hair's, to 3.4 cm.
  - The shells on his scalp, face and neck are not fitted: a full beard's shells on his neck lie under his collar (2 % of
    them more than 1 cm in it), hidden by it.
  - A fit costs 90-270 ms (node) the first time a long-haired figure in garments is near (again when his garments or
    his hair change), not spread over frames.
  - The pikeman's neck under his collar's back (9 vertices, to 1.3 cm, his small build's neck outside his ICT one there)
    and the sniper's elbow in the smock's sleeve (15, to 0.6 cm) still come through as he stands.
  - Jewellery is not kit: a neck pendant skinned to him under a painted uniform's collar lies in it.
- **Marks on the face** (FEAT-476, WP-FACEMARKS; [marks on the face](people/weather-and-harm.md#marks-on-the-face)):
  - No move is an elbow or a head butt yet: the rules' `elbow` and `headButt` spots are used by a move named with them
    (none in ai/melee.js, ai/closeCombat.js or ai/martialArts.js today).
  - Where on the face a blow lands is drawn from the move's shares, not from where the fist met the head.
  - A fall on the face is told by his being held face down or flung the way he faces (sim/flung.js `faceFirst`), not by
    the ragdoll head's own turn.
  - You, the player, get none (first person).
  - The black eye and the split lip share the skin's four scar slots with wounds, scars and bruises. With more than
    four, the newest wounds come first, then the face's marks, and the zone bruises last.
  - Far away there is nothing: no tint in the weather masks for the face's blood, and no slots past `lod.slots`.
  - The blood needs his trace map (the near figures', render/traceFx.js). In the Rig only the selected figure's map is
    made and stepped.
  - The swelling is on his own moving head only. The near rung's shared still head and the far meshes have none. The
    skin-as-cloth (FEAT-377) steps over the swollen shape as it is.
  - The split lip's cut and the black eye's bruise use the skin's scar colours. Whether the ICT head's lip paint lies
    over the cut is to be seen in the lead's shot.
  - Repainting the blood at a new stage fades all the blood within a little over a centimetre of the points painted
    before, including a hit mark's blood that lies there.
  - In a game the face's blood is on the near figures' maps at the quality's size (`TR_QUALITY`: 128 at high and ultra),
    where the face's texel is about 1.1 cm across: a nosebleed's trickle is a soft smear a centimetre wide, not a few
    millimetres. Only human.html makes its map at `lod.traceN` (256) (WP-FACEMARKS2).
  - The face's blood can be no finer than about one texel of his trace map: the soft brush (WP-FACEMARKS3) keeps the
    streak smooth, but at 256 it is never narrower than about a centimetre across. A thinner, sharper trickle needs the
    skin to draw the streak itself (a line in the skin program, which is full) or a bigger map.
  - The split lip's colour is the skin's wound colour (operator/skinShader.js: open and wet, a saturated red); only its
    width, length and freshness come from the rules. A darker cut needs skin shader code, which is full.
  - The leaning-forward drip rate comes from his head bone's tilt. The trace map's runs go down the face's chart, not
    down the world as his head is turned.

- **A sneeze in the game is heard unplaced** (WP-TONGUESNEEZE, FEAT-457; FEAT-468 WP-PEOPLEREAL): its sound (audio/voice.js
  `sneeze`, its own) is a cue on the face (`FaceAnim.takeCue`), which plays only where his face is alive (near the
  camera); render/enemies.js plays it in his voice as loud as his distance lets a voice be (audio/radio.js `playVocal`,
  `speechVolumeAt`), not placed in 3D or through the room as the world's events' vocal sounds are (audio/sound.js
  `vocal`: render/ sends no world events). A far man's sneeze is not heard: his face does not play it.
- **A sneeze's arm is human.html's only** (WP-TONGUESNEEZE): the sneeze into the elbow is the lab's body expression (the
  IK pose over the clip; FEAT-468: the arm by his handedness, ui/humanPose.js handedArm); in a scene the sneeze moves his
  face, head and trunk, not his arm (no clip of it).
- **An aged body is baked by five-year steps** (FEAT-468, WP-PEOPLEREAL): his looks' age reshapes his body (sim/ageLook.js
  `bodyAtAge`: the belly, the muscle, the stoop) with its shape's age snapped to ageLook.json `body.stepYears`, so a crowd
  shares a few bakes (operator/sculptLayers.js `FLESH_BUDGET`; past it the far ones the average body, as before); human.html's
  slider reshapes him when let go, not while it moves (a bake each step). A body read back off an aged figure has his
  age's skin age, so it is never aged twice; set again with a later age it keeps the earlier shape (his own skin age wins:
  storedAgeOf) unless it is the body he was given (`fig.bodyGiven`) that is set.
- **A rescuer's outfit hides the soldier's pack** (FEAT-468, WP-PEOPLEREAL): an outfit of its own (kit/outfits/rescue)
  hides the soldier's helmet and pack pieces, so Lena wears her military helmet as gear (`kit.gear.head`) and her assault
  pack is not drawn; the rescuers' gear (rope, radio, medic's bag) is in their kit, not on their backs.
- **The tongue stuck out is drawn close up only** (WP-TONGUESNEEZE): the tongue exists on the close rung's heads (the
  face's level 2); further out sticking out the tongue shows as the open jaw and the face's pose.
- **The ICT tongue's edge shares triangles with the mouth's inside** (WP-PICFIX): the gums and tongue are one mesh, so
  a triangle with tongue and gum corners blends the tongue's colour into the dark inside; a thin seam can show inside the
  tongue's outline (no longer past the lips: `face.json` `ictTongue` `jaw`, `edge` and the lip clearances).

- **Body scars are four at most and share their slots** (FEAT-462, WP-BODYSCARS): his material has four scar slots
  (`uScA[4]`, `uScB[4]`), shared by his body layer's own scars, his looks' body scars, his wounds and his bruises; a fifth
  scar is not laid, a wound takes the last scar's slot while it shows (the scar back when it goes) and a bruise shows only
  in a free slot. More would mean more slots in a fragment program with no room (87 962 of 88 000 characters).
- **A body scar is a straight line** (WP-BODYSCARS): a segment wrapped round its zone's axis as a cylinder; across a narrow
  limb it is shortened (an 8 cm scar round a forearm is drawn ~3 cm), and on a flat or hollow part (the chest's middle,
  the small of the back) a long scar across may fade a little at its ends. No curved or zigzag scars, no surgical stitch
  marks and no burn patches (the face's scars have neither either); its age gives fresh red and raised .. old pale and
  sunken, not a choice of raised (keloid) or sunken at the same age.
- **A body scar is laid on his body as built then** (WP-BODYSCARS): a body made much fatter or thinner since moves its
  middle to his skin (the nearest vertex), its ends wrapped at that distance; a scar laid near a joint (the elbow, the
  knee's back) is not bent with the joint's crease, as none of the skin's marks are.

- **human.html's wind is one wind on all of him** (WP-HAIRWIND): the weather's 2 m wind with its gusts at his feet, not by
  height (his hair at 1.7 m gets the 2 m wind, as the scenes' men do) and not the air grid's sheltered wind (the page has no
  walls). Stubble and short body hair painted on the skin (the far rungs, past the cards and shells) do not sway; only the
  shells, cards and chains do.
- **The scenes' men get the weather's gusts each frame, at his feet** (WP-HAIRWIND): the wind his body weather sampled a few
  times a second, × `gustAt` there and then; where the air grid runs, its own wind without the weather's gusts.
- **The anatomy view's parts are one man's** (BodyParts3D, WP-ANATOMY): fitted to the rig joint to joint, not to the
  skin's surface, so where the figure's sculpt differs a bone can come near or through the skin, the neck between C7
  and the atlas is stretched (1.2–1.5×) to the rig's neck and head joints, and the source has no latissimus dorsi,
  rectus abdominis, masseter or temporalis. See [the anatomy view](people/anatomy-view.md#limits).
- **The anatomy view's hands and feet are rigid** (WP-ANATOMY): the rig has no finger or toe bones, so the hand's and
  foot's bones follow the hand and the foot whole (not curled round a grip; the palm turned the least way,
  anatomy.json limbs.roll), and muscles bend by two bones' linear blend (a sharp elbow pinches them).
- **The anatomy view's x-ray fade on WebGPU** (WP-ANATOMY) relies on the node materials reading the classic
  material's opacity; where one does not, the skin steps from whole to hidden at anatomy.json xray.hideAt. The skin's
  SSS pass is off while the x-ray is above 0 (its mask is in the alpha). The parts are local-only (CC BY), so a fresh
  checkout shows "Not fetched" until `node scripts/fetchAnatomy.mjs` runs.
- **No anatomy data for animals** (WP-ANATOMY2): BodyParts3D is one human body, and no permissive (CC0 or CC BY)
  skeleton and muscle set for the game's dogs and animals is known. A creature's anatomy view (the Rig's stand-in, the
  Objects editor's creature object) keeps its skin and the x-ray, which fade its own meshes the same way; its Muscles
  and Skeleton boxes are off and its note says so (anatomy.json `species.noData`). Its Frame list frames it whole
  only (its meshes' box: a creature has no rig bones named like a person's). See
  [the anatomy view](people/anatomy-view.md#limits).
- **The anatomy view's framing is by his bones** (WP-ANATOMY2): his crown, soles and fingers' ends are set from his
  head, foot and hand joints at the blank person's offsets × his size (anatomy.json `frame`), not from his mesh, so tall
  hair or a helmet's top can sit just above the whole-body frame (the margin, 8 %, covers most).

- **A figure's first open in a browser builds as before** (WP-SCULPTCACHE, WP-SCULPTCACHE2): the curvature, skin
  weights, bare feet, the ICT head at rest, the digit skin, the hair and the drapes are kept in IndexedDB (`fire-figure`,
  `operator/figureCache.js`) only after they are built once, one entry per person's looks and build; a private window, a
  browser that refuses storage or a full quota keeps them for that page only. A code change to a builder's modules or
  anything they import builds it afresh on the next open (the first open after a merge is slow again). See
  [the build kept between opens](people/humans-and-archetypes.md#the-build-kept-between-opens).
- **What is built on the page's thread is read by recency** (WP-SCULPTCACHE2): the ICT head at rest, the digit skin and
  the hair on the ICT head are needed the moment they are built, but their inputs are known only then, so the latest
  entries of each (rules `figureCache.json recent`: 6, 12, 12) are read before the figure is made. A scene of more people
  than that builds the rest as before; the read entries not used stay in memory for the page (an ICT head's ~2 MB).
- **Not kept between opens** (WP-SCULPTCACHE2): the ICT head's far rung (decimated, a few a frame), the clothes fitted to
  his body (~0.1 s a design and body), the neck's correctives, the hands' design meshes and the body's bake of his build
  (their own workers), a groom painted with the brush (its grid: G.doc; built as before), and on a built page (one
  bundle) everything of WP-SCULPTCACHE2: its version is its modules' text, which a bundle does not serve.
- **The digit skin's cache trusts its version** (WP-SCULPTCACHE2): `fine` hashes only `figureDetail.js`'s own functions
  (its module imports the whole of `rig.js`): a change to something else they call needs its `v` bumped by hand.
- **A clip is baked when it is first played** (WP-SCULPTCACHE): the operator's ~1300 clips are no longer all baked
  before the first figure shows, so the first play of a clip costs its bake (a few ms; a burst of new moves, more) in
  that frame, and a clip first played after the Rig's tuning changed is baked with the new tuning (before, all were
  baked with the tuning at load).
- **The figure cache trusts a builder's version.** Its key hashes the builders' own functions and numbers; a change to
  a helper they call that is outside those (rig.js's `V3`, three.js) needs `v` bumped in `rig.js skinVersion` or
  `feetSlot` by hand, else an older entry is read for the same inputs. `?figureCache=0` builds afresh for a visit.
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
- **A pile cloth's shells sit on its skinned drape.** They do not follow the soft-body jiggle or a wet cling, and they are hidden while the garment is simulated close up (its live mesh). See [cloths beyond the weaves](people/clothes-and-kit.md#cloths-beyond-the-weaves-by-tier-and-distance). (WP-CLOTHMAT)
- **A pile cloth's shells cast their shadow only on high and ultra**, where the hair and coat cards cast theirs; on medium the shells are drawn but the shadow is the garment's own. Only up to 3 of the drawn shells go into the shadow pass (clothKinds.json `pileShadow.shells`), dithered by the fur's opacity × the cloth's strand share, so the shadow's fringe is an average and not each strand. The shadow pass's offset leaves out the trace map's frizz, and on WebGL the sway is added before skinning. See [the pile's shadow](people/clothes-and-kit.md#cloths-beyond-the-weaves-by-tier-and-distance). A worn library garment's far level has no shells and no glitter dust (only its near level goes through the tier's path). (WP-CLOTHMAT, WP-ONELOOK, WP-PILELOOK)
- **A closure is a butt seam, not an overlap.** A zip's or a button front's two halves meet at the middle; there is no placket strip lying over the other side, and a shut button sits on the seam. Open, the halves part by the pattern's cut-back (fastenings.json `split.part`) and the drape, not by a lapel folding back. The front parts the same at every open of a given amount; the wind and his motion part it more only where the garment is live. See [fastenings and pockets](people/clothes-and-kit.md#fastenings-and-pockets). (WP-FASTEN)
- **The fastenings' pieces are rigid on the cloth.** Each tooth, button and lip is a small rigid piece turned with the cloth at its anchor; a long tape is a ribbon through its anchors. They do not follow the soft-body jiggle or the wrinkles' normal, and are hidden on his far meshes; they cast shadows only at the close and mid rungs (round 507). A pattern edited by hand keeps its own panels when its fastening is changed; only its closure edges (`fz`, `fo`) say what is drawn. (WP-FASTEN)
- **No hand goes into a pocket yet.** A pocket's opening is given on the drape (operator/clothFasten.js `pocketPlaces`), but no pose or clip reaches into it, and the pocket's bag inside is not drawn (a welt is its lips and a dark slit). A patch pocket on a live garment may settle onto the cloth under it (its lift is the drape's). A tucked shirt cut in two for its buttons changes the drape of the trousers over it a little at the waist: the pirate (under his sash, test/kitFix.test.js) keeps his shirt without, so no outfit shows an open shirt yet (the Rig does). A buckle is drawn only on the waistband and the baldric, as a frame on the band: there is no belt by pattern with holes and a tongue through them (FEAT-411). The buckle stands on the strap's hem lip as drawn at the full quality share; on a lower tier the lip is drawn lower (garments.json folds.tiers: low 0.7, lowest none), so there the buckle stands up to 1.5 mm (low) or 5 mm (lowest, at the strap's edges) over it, and it does not follow the cloth's fold puff at a bent waist (WP-FASTEN2). The worn library garments get a fastening by default only in modern outfits, only shut, and never pockets; a tucked shirt gets none, nor the breeches: their fly cut moved the gentleman's period coat onto his waistcoat at the chest (test/kitFix2.test.js), so the period outfits keep theirs uncut (fastenings.json `library`). A saved look keeps a garment's template seams (`s`) even where unchanged (sim/clothPattern.js `encodeCloth` compares them with none): leaving them out would rewrite every agent and group file's cloth (`scenes.mjs check` drift), so it waits for a round that re-exports them. (WP-FASTEN)
- **A speaking head without morph targets** (a simple jaw rig) replays its jaw vertices' old rest positions while it is sculpted, until the next redraw. (680)
- **The skin's painted beard under the hair shells** still uses its formula, not the painted zones (the fragment budget). (694)
- **WebGPU TAA motion vectors** leave out the neck's move (a millimetre or two). (743)
- **The hair shadow map's 'sum' material** compiles on its first draw (a small hitch). (745)
- **The blood colour setting** does not recolour a wound's own wet red in the skin shader (it keeps the shader keys). (753)
- **The rivulets' phase wraps every 40 m** of running (about 10 minutes): one small jump then. (766)
- **The wrist band's rivulets run by the forearm's slope** (WP-GPUVEINS): the arm mesh's band past the wrist has its own
  phase (sim/bodyWet.js `RIV_WRIST`), wet as the hand's region and run along the forearm's bone, so with the wrist bent
  hard it runs as the forearm does, not as the hand's back past the joint; the hand's own mesh runs by the hand's bone. (767)
- **The WebGPU head's jugular is worked out on every head fragment** (WP-GPUVEINS): one small function (`tsl_jugular`, its
  window by head-local height a select) where WebGL's branch skips it off the neck; no bone or vein lines of the head's
  own region exist in skinRelief.json, so the head's relief draws nothing on either path (the clavicles and the neck's
  foot are the trunk's, on the body's mesh). (671)
- **Bare and gloved hand meshes of one design** take two slots of the 24-mesh hand cache, so a gloved crowd fills it sooner. (580)
- **An evicted hand mesh** is freed 2 s after it is last worn; a figure drawn but not stepped holds it. (583)
- **The head skin collides node against node** (WP-SKINCOLLIDE): its self-collision keeps the cloth's nodes (a 14 mm grid)
  10.5 mm apart, not its triangles, so where two folds meet between nodes the skin's vertices may touch or cross by a
  millimetre or two; the lids are one or two nodes each at that grid (kept off the eye and each other, not as two sheets the
  way the lips are); the eyes' keep-out is the eyeball's rest sphere (a blink's lid shape is not followed). Only at the close
  rung, and only nodes moving more than `wake` ask the hash. See [the skin like cloth](people/hair-and-faces.md#the-skin-like-cloth-pulled-shaken-a-dogs-head-feat-377).
- **A creature's clippings meet its body as rounded boxes** (WP-APEFUR): one a bone (the dog head: clusters of its
  vertices), fitted in its pose when the first clipping falls and moved with its bones since (operator/hairClippings.js
  `bodyColliders`), its coat's depth one pad (barber.json `clippings.coat.collide.pad`), not each hair's; between two
  boxes (an armpit, under the chin) a clipping may rest a little in or off the skin. A clipping that has come to rest on its
  back stays where it lay if the creature moves on (it is no longer stepped). See [the apes' fur in the coat zones](people/hair-and-faces.md#the-apes-fur-in-the-coat-zones-clippings-on-the-body-the-dog-heads-groom-in-its-entry-wp-apefur).
- **An object zone's mirrored side grows only on the pieces brushed** (WP-FURBRUSH, 700): a stroke on the left of a
  head piece mirrored onto a separate right-hand piece keeps only the left piece in `pieces`, so the mirror does not grow
  there until that piece is brushed too.
- **A creature's own coat zone does not lengthen its guard-hair cards** (WP-FURBRUSH): the cards (`render/coatCards.js`)
  only drop where the coat is shaved; a longer zone of its own is drawn by the shells (or the hide) alone.
- **An ape's or a monkey's coat zone colours its hair, not its skin** (WP-APEFUR): a zone's colours go on its shells and
  its coat cards (render/apes.js `groomSculptFur`); the skin under them keeps the sculpt's colours, so a thinned pale
  patch on a dark ape shows dark skin between its hairs. An ape's own groom with no zones of its own keeps its kind's coat
  cards (their regions its kind's).
- **The dog head's groom is saved into its entry by the dev server** (WP-APEFUR, `saveAnimalHeadGroom`): without one
  (a built game, `npm run serve` without `--dev-save`) it stays a draft in this browser (localStorage `moge.dogHeadGroom`)
  and the panel says so.
- **A creature's zone overlay is depth-tested among its fur** (WP-FURBRUSH): on a long coat the painted mask's points can
  hide under the shells.
- **A creature's close eye has no socket or lids of its own** (WP-ANIMALEYES): it is moved out along its axis till its iris
  is before the head's surface at its middle and, on average, round it (render/creatureFace.js `eyeOut`); where the
  head's side is oblique to an eye looking ahead (a cat's, a tiger's) the iris's inner edge stays under the skin there,
  as the figure's own ball's did, and the head's surface is not cut round it.
- **A dog head's own zone does not grow on its bare skin** (the nose, the eyes: `creature.dogHead.bare`); a shave there
  changes nothing.
- **The face's short fur is the dogs' and the parted animals'** (WP-HUMANLABFIX, render/furClose.js `shortFaceFur`): found by
  the eyes among a creature's parts; the hoofed beasts' and the fox's hide (render/beasts.js) keep their hide's own hair
  round the eyes, and a parted animal whose figure names no eyes (the rabbit's) keeps its parts' lengths. The shortening is
  by vertex, so on a coarse head (a dog's, ~3 cm between vertices) it eases over a vertex or two.
- **The close strands are balls in a 3-D grid sliced by the shell** (WP-HUMANLABFIX): a strand's width at the root varies
  with where the surface cuts its ball (some thin, a few missing). Between `fur.json` `close.near` and `close.far` each
  old cell is one rung or the other by its hash (WP-FURCLOSE2: whole strands, not a pixel speckle), so that band shows a
  few cells of each, not a blend.
- **The close strands' soft edge is a dither where there is no MSAA** (WP-FURCLOSE2, render/furClose.js): alpha to coverage
  needs a target with samples (the editor stage's high and ultra, an antialiased canvas); elsewhere the coverage is cut
  against a dither, which the TAA resolves (it moves each frame) but which shows as a fine grain at its rim with the TAA
  off (`lowest`, `?taa=0`). The WebGPU path has no MSAA: its dither is still (no frame uniform there).
- **The fringe's fins take no markings** (WP-FURCLOSE2, WP-ONELOOK, render/coatCards.js): their colour is the fur's by
  part and the groom's paint, a cat's stripes and spots by the shells' own function (`coatStripe`), a hide's patches
  and dapples; the merged coat's markings (the groom's `uMarkKind`: spots, brindle, ticking, a saddle, tipped) and its
  coat map's stains are the shells' only. A cat's pattern on a fin's strand is read at the strand's own place, so it
  turns along a long strand where a stripe's edge crosses it. The fins come with the coat cards (the tier's near ones
  within the budget); the apes' and monkeys' coat has none, and the parted dog's (human.html) has no pattern.
- **The short coat has no direction of its own** (WP-FURCLOSE3, render/furClose.js): where the fur is short the close rung's
  grain is a smooth noise, the same every way (no streaks along the coat's lie), and it follows the surface only through
  the shells; between `fur.json` `short.len[0]` and `len[1]` its patches and the round strands' meet along a smooth
  noise's edge. The nose leather's pebbled maps are the tiers' with the PBR maps on leather (render/noseLeather.js: the
  dogs', cats', big cats' and small animals'); the hoofed beasts', the fox's and the birds' noses and beaks keep their plain
  material. A parted creature's nose is the front-most plain part of its head (WP-ANIMALTOOLS): a figure whose nose is not
  its own part shows its plain material. The leather is drawn at the close rungs only (WP-ANIMALFIX, `fur.json`
  `nose.lodMax`): it switches to the plain nose at the near rung's edge (30 m × the tier's creature distance), where it is
  a few pixels; a merged creature whose nose shares the leather's draw with another part keeps it at every rung.
- **A creature's close face: every family's, not a snake's** (WP-ANIMALHEADS, 2 and 3, render/creatureFace.js,
  creatureFace.json): the cats, the dogs, the small mammals, the hoofed animals, the fox, the boar, the elephant, the
  birds, the apes and the monkeys have theirs; the adder and the grass snake keep their plain eyes. A beast drawn from its
  own rigged library body gets one only where its mesh has its eyes as pieces of their own (a camel made from a photo,
  its eyes in its texture, none). The shapes are made on the figure's ellipsoid parts as it is built (a part that is not
  an ellipsoid is left as it is, its whiskers and lips on its surface as it is: a dog's tapered muzzle gets no whisker
  pads or philtrum) and stay at every rung: the head and muzzle finer (about 700 vertices each) in the merged fur at the
  far rungs too.
- **A skinned beast's face is found by its shapes** (WP-ANIMALHEADS2, `beastFaceTemplate`): its eyes are the highest pair
  of balls mirrored across its head bone in its plain parts, its nostrils the front-most pair below them, else its nose
  the front-most piece in its middle; a figure made otherwise (an eye not a ball, a nose of two parts) gets none or the
  wrong one. Its close eyes, pupils, nostrils and muzzle hair are rigid on its head bone: the eyelids do not close over
  them (a beast does not blink) and the jaw does not move the lower lip's hairs. A goat's bar pupil does not turn to stay
  level as it lowers its head to graze; a horse's iris has no corpora nigra (the dark lumps over its pupil). Its muzzle's
  hair is on its hide's points (about a thousand on the head), so a hair's root may sit a millimetre off the skin. Its close parts are eleven meshes of
  their own (not merged into its two draws) at the close rungs.
- **A bird's close face** (WP-ANIMALHEADS3): its eye ring, nictitating membrane, nares, cere and brow ridge are rigid
  parts on its eye and head (WP-ANIMALFACE2: the membrane sweeps across the eye as it blinks, its vertices rewritten on
  the CPU for the frames of a blink; the bird has no lids that close over it); a crow's and a magpie's nares are open, not hidden under their nasal bristles; the brow
  ridge is a plain shelf in the plumage's base colour, not feathered (its feathers' shader and cards stop at the head's
  egg). The beak found is the plain part in the head's middle longest along it: a figure with a beak of two parts gets
  its nares on the longer one. A bird's merged close face is five to seven draws more at the close rungs (its irises,
  corneas, eye rings, membranes and nares; a cere; a brow), the membrane a material seen through (sorted with the
  cornea, not by its own render order once merged).
- **Brow whiskers and the pupils by the mood** (WP-ANIMALFACE2): the brow whiskers are rigid tubes on the head (they do
  not bend in the wind, nor flatten with the ears in fear) and their roots are found on the head's plain surface, under
  the fur's shells; there are no seals or sea lions among the creatures (src/files/creatures.js has none), so no seal has
  its brow whiskers. A creature without a mood of its own (a hoofed beast, a bird, a rabbit) has
  its pupils' mood read off what it does (fleeing, alert, charging, running, lying), not from what it hears; a dog's
  close pupils follow its mood in the world but the Rig's dog stand-in shows none (`?mood=` is read for the animals'
  stand-ins, not the dogs').
- **The boar's and the elephant's close faces** (WP-ANIMALHEADS3): the boar's nostrils lie in its disc's face as the
  figure has it (`nostrils.facing`), so as its snout roots they do not flare; the elephant's are two ovals in its trunk's
  last bone's end, rigid, the trunk's fingers at its tip not modelled, and its long eyelashes are not drawn. Each is ten
  or eleven meshes of its own at the close rungs, as a hoofed animal's.
- **A fitted beast's face is found on its mesh as it was read** (WP-ANIMALHEADS3, render/fittedBeast.js `faceProbe`):
  its points welded by place (to 10 µm) and those of its neck and head ahead of its chest taken as its head's; a mesh
  whose eyes touch its head's skin (one piece with it) or whose head reaches behind its chest bone gets none or the wrong
  pair. Its face is found per animal as its mesh is read (a few milliseconds for 10,000 points), not shared.
- **A primate's close eyes are over its painted ones** (WP-ANIMALHEADS3, `sculptCreatureFace`): the close eye is a
  ball 1 % larger than the sculpt's eyeball (whose bone is at nothing close up), its cornea kept within the lids' shells
  (`eye.dome` 0.18), so a blink still closes over it; its white is the iris texture's edge (`eye.sclera`), with no
  veins or wet line at the lids. Its nostrils are dark slits found on the prims' nose (`fieldAt`), not cut into the
  sculpt; its lips are a rim on each lip's bone along the mouth's line to three quarters of its half width (the corners'
  bones move apart from it in a grin). Ten meshes an ape or a monkey at its two finer sculpt levels, its geometry made
  once per build.
- **The made pupils follow the light, not the mood** (WP-ANIMALHEADS2): a dog's, a small animal's or a beast's pupil (the
  figure has none of its own) widens in the dark (the brighter eye's light, both together) but not in fear; the cat
  figure's (the cat's and the big cats') follow both (render/animals.js `poseCatMood`).
- **A creature's cornea is a reflection, not a lens** (WP-ANIMALHEADS): the iris is really set back under it (its depth
  shows as the head turns) but is not bent by it; the cornea adds its highlight and the sky, so it brightens what is
  under it where the sky is bright, and draws no darker. Its pupil is a flat lens on the iris, its width the light at its
  eyes only in the world (the animals' renderer): the Rig's stand-in keeps its base width.
- **The whiskers and the lips are rigid** (WP-ANIMALHEADS): drawn on the head, they do not bend against what they touch,
  move with the whisker pads' muscles or follow the jaw; the lips' line is the upper lip's (on the muzzle), the lower
  lip none. The whiskers are a few pixels wide close up: they alias without MSAA or the TAA.
- **The close strands' lie is the comb's, by creature** (WP-ANIMALHEADS, fur.json `close.lie`): a merged coat's short
  fur lies along its comb within `close.near` of the creature (by its root's distance, not the pixel's), so a creature
  crossing that distance has its short strands fold down over `near`..`far`; a parted coat (human.html's dog) and the
  hide's shells keep their own lean.
- **A coat finer than a pixel is the far cut's** (WP-ANIMALHEADS, fur.json `close.minPx`, `short.minPx`): where the close
  strands' or the grain's cells are under a pixel the shells go as further off (or the short coat's go solid), so a
  coat framed whole close by is sleek, not stranded; between the two each old cell is one or the other.
- **A parted creature's fins take its part's way as built** (WP-FURCLOSE3, render/coatCards.js `buildPartFins`): the
  coat's way by part (`fur.json` `flow`) turned into each part's frame at its rest pose, one way a part (an ear's fins lie
  the head's way, back over the poll); a merged creature's and a hide's lie by their cards' way, vertex by vertex.
- **The monkeys' coats are tinted on the 📦 Objects stage, not drawn with their fur** (WP-COATS2, objects/coatPreview.js):
  the coat preview draws a coat with the world's renderers (the animals and birds, the dogs, the gorilla and the
  chimpanzee); the macaque, capuchin and langur are drawn by the monkeys' own troop code, not one of those, so their
  coat still tints the mesh's parts by its root colours. The preview's animal stands as the world's yaw 0, not turned to
  the mesh's own facing, and a coat's fur is the species' coat as the world draws it (a preset kept in this browser over
  the entry's), not a groom being brushed in the Rig.
- **The coats' colours are read at load from 26 creature entries** (WP-COATS2, src/files/coatColours.js): the renderers
  read `COATS` as they draw, so the entries are imported with the page (about 0.9 MB of JSON), not fetched when a
  creature is first drawn; a new creature entry with `colours` is added to that file's list (test/coats2.test.js says so).
- **The hide's highlight along the strand takes the strand's way at rest** (WP-ONELOOK, render/beasts.js): out along the
  normal and the kind's flow, not the long hair's droop or sway; on WebGPU its light uses the surface's own normal, not
  the bump's (as the other coats' port, tslGroom.js `furLit`).

- **The old sculpted head's mesh is still built, never drawn** (WP-NOSCULPTHEAD). The ICT head is drawn at every rung,
  but his hair's shells and cards, the brows' and beard's zones, the soldier's sunglasses' place and the sculpt mode's pick
  still grow on (or read) the sculpted head's mesh (sculpt.js `face`, `faceBare`, their baked files) and are moved onto the
  ICT skull from there. Its code (faceRig.js's face parts, faceTeeth.js's close-up teeth, tslTeeth.js, the painted
  face's eyes) and its files go once the hair grows on the ICT head directly. It costs no draw call and no upload.
  See [the far rung](people/hair-and-faces.md#the-far-rung-wp-nosculpthead).
- **The far-face bake** (FEAT-337, WP-FARFACE; [each person's far head wears his own bake](people/hair-and-faces.md#each-persons-far-head-wears-his-own-bake-wp-farface)):
  - The far head's program is its own text (`operator-far-v5` since WP-OPCOMPILE4, `#define OP_FAR`, WP-OPCOMPILE; [the figure's far
    program](rendering/renderer-core.md#the-figures-far-program-wp-opcompile)): one more program in all (not one a person),
    what the far rung draws only, ~47 % of the close program's inlined size under the pasture's lights (54 421 of 115 821;
    before, a copy, 127 472), its vertex stage ~21 % (10 442 of 49 632). It still keeps the skin's whole look for ids 1
    and 21 (skinSurf's common layers, the age, the scars, the weather, the eye's iris and its corner), so it is three times
    the stand-in's (16 327), not the stand-in's size; his stand-in is drawn at the far rung until it is in, however long
    the driver takes (render/asyncCompile.js: a material with its own stand-in is never let through still compiling).
    What it leaves out draws nothing there (no garments, hands, lids, teeth, body hair on the far head; the close rung's
    pores, freckles, lip texture, wrinkles, tears and sweat off at uSkM.z 1), and the noise octaves at or over
    `far.fadeFreq` (150 a metre) are written as their mean, which aF fades them to beyond ~4 m anyway; the bones'
    relief, veins and tendons, the wet skin's beads and the iris's fibres are left out as under a pixel there. Not
    measured in a browser yet (the lead's `?scenario=pasture&quality=high&shaderStats=1`).
  - The picture is a front view: the sides of the face and the ears take none of it (`runtime.front`); a head turned far
    on its neck reads it by its bind place, so it turns with him.
  - Both the far head's own paint (the brows' line, the lips' outline, the eyeballs) and the picture draw the features:
    the brows and lips a little darker than up close (`runtime.weight` 0.8 tunes it). The eyeballs keep their own surface.
  - Per person: his face's shape, his landmarks and his brows' colour (his hair's); the lips and the eyes' colours are the
    rules' (his iris is the eyeball's own). His hair, beard and make-up are not in it.
  - None while his own identity's far head waits its turn (`ictFar.json build.perFrame`) or before the ICT files are read
    (the default man's far head). A step of the bake can run past the frame's budget (~5 ms while the JIT warms, cold).
- **The far rung is one shape for all of a face's sliders until his own is built**: his own identity's far head (about 3-5
  ms each, `ictFar.json` `build.perFrame` a frame across all figures) waits its turn behind the default man's; a crowd
  of new faces fills in over a second or so. Each far head is its own geometry of about 2000 vertices (about 150 kB), not
  one shared mesh as the sculpted low head was. Before the far rung's 100 kB bake is read a figure shows no head (a
  frame or two); where it cannot be read at all, none. Its painted cap of hair is the sculpted head's scalp, not his
  hairline or style (as the sculpted far head's was).

- **Bandages (WP-BANDAGE): the sling's arm is posed only in human.html** (&arm=slingL|slingR). In the game and the Rig the
  sling is drawn round the forearm where his arm is; the clips do not hold the arm in it. See [bandages](people/clothes-and-kit.md#bandages-feat-435).
- **A chin wrap follows the head, not the jaw**: it is skinned to the head bone, so when he opens his mouth wide the jaw
  moves under it by a few millimetres.
- **A bandage under a garment is hidden by the garment's cover**, not pressed under it: a wrap under a tight sleeve does
  not bulge the sleeve. `layer: 'over'` lays it on the garment instead.
- **A finger's bandage is a rigid piece on the digit bone** (WP-BANDAGE2: fitted to his hands' own mesh in the bind
  pose): where the finger bends the flesh at the knuckle creases a little, the wrap does not; a joint's wrap that spans
  the knuckle (`finger` at a segment's end) can show the flesh poking through by a millimetre in a tight fist.
- **A head wrap lies over his hair by one fixed lift** (`fit.hairLift`, short hair): long or full grooms' strands and
  cards are not pushed under it, they pass through it; a bald head's wrap stands that lift off the scalp round the back.
  Hats, helmets and hoods are not read: a forehead wrap under a helmet is inside the helmet.
- **The sling's strap is laid on him in the bind pose**: in the sling's pose (`&arm=slingL|slingR`) its hanging lengths
  are skinned between his neck and his forearm, so where the arm sits lower or nearer than in the bind pose a length can
  stand off his chest or touch it by a centimetre; it does not slide over his shoulder as he moves. The cradle's bottom is
  the bind pose's down: an arm held up (not in the sling's pose) carries the cradle round with it.
- **The sling's cradle is a trough, not a knotted triangle**: no knot at the neck, no point folded at the elbow.
- **The bandages' shared shapes** (one per body mesh and entry, at most 256) are kept while the body mesh lives; a crowd
  of many different bandages on many different bodies fits each one's own.
- **The crowd's instanced rung draws no bandage** (ladder crowd: none): only the figures drawn one by one show them.
- **The creatures' toes are bones in a blob** (WP-CREATUREDIGITS, [the creatures' digits](people/body.md#the-creatures-digits-posed-up-close)):
  a dog's and a big cat's paw is one rounded mesh, not toes; its front skinned to the toe bones bends and spreads as
  a whole, the pads and the claws are not shapes of their own (a cat's claws out are its paw's front turned down). The
  dog's dewclaw has no shape on the leg's mesh: its bones are posed, nothing follows them.
- **A cloven hoof moves as one** (WP-ANIMALTOOLS): the deer's, cattle's, sheep's, goats' and boars' hooves take the
  horse's digit (`horse.rig.json` horse: the pastern and the coffin joint a leg, scaled by its cannon); their two claws
  are one shape on the coffin bone and do not part under the weight, and their dewclaws are not posed.
- **A hoofed beast's fetlock does not drop under its weight** (WP-CREATUREDIGITS): the fetlock is the leg's bone 3, posed by the
  gait and the planted-hoof fit; turning it under the load would slide the planted hoof. The pastern and the coffin
  joint flex through the stance and the hoof is turned back level, the cannon is not lowered.
- **A bird's minor wing digit has no vertices of its own** (WP-CREATUREDIGITS): the hand panel has no shape for it; it is
  posed beside the major digit, whose joints are the feather rays nearest them. The alula is the panel's leading edge
  near the wrist (its first row), not a feather tuft; the feather cards near the camera are not moved by it.
- **The coat cards and fins on a paw follow its skin, their comb its paw's** (WP-CREATUREDIGITS): a toe's cards ride its
  bones but lie as the paw combs them.
- **The door walk-through's figure clips are made for a 1 m leaf** (WP-SKILLDOOR, WP-DOORS2; `clipObjects.json` door.W,
  double.W 1.8 m): he stands at any leaf by its own width and the world's IK takes his hand to its handle (on the close
  rungs: past `handReach.json` lod.maxRung the door just swings), but the clip's own wrist target is the 1 m leaf's, so
  far off on a wider leaf the hand is off the handle as the leaf swings. One clip is baked per name: a width per door
  would be a clip per door.
- **A double door is not closed behind by hand** (WP-DOORS2): both leaves are opened together; behind him it is left to
  its closer (the squad's, the city's, the gym's; the enemies' `closeBehind`). Each leaf's hand is on its grip by the
  clip, not following the drawn leaf (one `doorTouch` a man).
- **The house's family walks through no door in the furnished house** (WP-DOORS2): its doorways and front door are
  openings without leaves (furnishedHouseDesign.js); the walk-through is there for any shut door across an actor's
  walk (`visit`, a seat), e.g. a village house's.
- **The city's residents walk through doors only at the world's pace** (WP-DOORS2): with the clock over 1.5× (and far
  from the camera) the door opens as they pass, as before. Squads shove a door open when alerted, running or crawling.
- **The clip editor's object tracks move the stage's object, not the baked figure clip** (WP-DOORS2): the figure's door
  clips are made from clipObjects.json as the page loads; an edit kept in this browser shapes the figure's clip after the
  page is opened again only where the clip is made after the Rig mounts. Copy it into the rules (⧉ As JSON) to keep it.
- **The Rig's curtain is the library's Curtains object** (WP-DOORS2): its cloth is gathered by a scale towards his left,
  not draped (the world's curtains, the cloth works' model files (library/models/curtain.json, tent.json …), are simulated cloth).

- **A phone call is taken standing** (FEAT-458, sim/phoneCalls.js): a city resident takes a call or writes a text only
  standing about at his place, not seated (a café, a desk, a bench) nor on his way; there is no seated or walking phone
  clip. Off his place mid-call the phone is gone at once (no stow played). The phone's place in his hand and his hand's
  turn are the rules' numbers (phoneCalls.json inHand, places), set without a look in a browser: the lead's shot tunes them.
  A child and an old man use the same clips. (WP-PHONECALL)
- **Hair accessories** (FEAT-459, WP-HAIRACC; [hair accessories](people/hair-and-faces.md#hair-accessories-a-tiara-a-hairband-clips-a-hair-tie-feat-459)):
  - the hair is pressed where it is built (its guides, cards and strands kept inside the band, the clip or the tie's ring),
    not simulated against it: the hair's chains swing below the nape as before, so a braid's tie rides its chain but the
    hair above a band does not slide under it as the head turns; a band is rigid on the head frame;
  - a band's shape is bent to the ICT head's skull at rest (his identity); on the sculpted head (no ICT head drawn) it keeps
    its made round shape and may sit off or into the hair by a few millimetres; a band crossing bare skin (a diadem across
    the forehead) stands the hair's gap (5.5 mm) off the skin there, as if a fringe lay under it;
  - short hair (a style that does not hang as strands) is pressed only in its shells' length: its short cards and the close
    rung's scalp strands (WP-HAIRSTRANDS) are not pushed under a band;
  - a hair tie needs a tied style (a ponytail, a bun or an updo, braids): on loose hair it is not drawn; its ring is scaled
    across to the rules' hair radius at the tie (`hairAccessories.json` ties), not to the hair as grown;
  - the hair is made again (its cards and strands, the shells' length) when what he wears in it changes, a fraction of a
    second on the page's thread for long hair; a groom being brushed in the Rig's Groom tab takes the change when it is
    set again;
  - drawn at the close and near rungs (`hairAccessories.json` lod.rung); past them nothing (the hair is a painted cap), and
    the crowd is not given any by chance yet.
- **A person whose body is a picture's shell wears his cloth with these limits (WP-SHELLCLOTH, FEAT-472).** See
  [the shell itself, dressed in cloth](local-3d-generation.md#the-shell-itself-dressed-in-cloth---shell-wp-shellcloth):
  - in the world (WP-SHELLWORLD, [the shell in the world](local-3d-generation.md#the-shell-in-the-world-and-kept-in-the-library-wp-shellworld))
    he is drawn by the people's renderer of the scenes and Play (render/enemies.js); the other renderers that draw
    people on figures of their own (a car's or a bike's occupants, the boats' and the frigate's crews, a city's far
    residents) draw an agent with `looks.shell` as the human figure in his clothes and kit;
  - in the world his shell follows the figure under it bone by bone: its IK (feet on a slope, hands on a bar or a door)
    is the average man's (the figure under the shell keeps the average body, not the shell's proportions), so on uneven
    ground or at a touch his feet and hands can be off by the difference of their lengths; what he holds is carried onto
    the shell's hands from the figure's (a long gun's place on his chest scaled by his height), not gripped anew; the
    figure's other kit (a helmet, a pack, holsters, a sheath) is not drawn on the shell, only his clothes and the kit's
    hat and belt;
  - his shell is built when he first comes near (its file read, his clothes draped and fitted: a fraction of a second to
    a second or two on the page's thread), drawn as his stand-in meanwhile (at most `shellCloth.json world.wait` s),
    and its materials compile when first drawn (not in the people's warm-up);
  - his far rung's shell is the entry's LOD level (the library's pirate's lod1; a picture's shell kept by the script:
    its far version); an entry with no level draws the full shell there; the far version made by the script only
    takes triangles away over the same points (its file as big as the full one's, and a uv seam can smear across a
    merged corner far off);
  - the script keeps the shell local-only, in `local-assets/library/`, read by the editor only through the dev server
    (`npm run dev`, or `npm run serve -- --dev-save`): a build, another machine or the page opened without it does not
    have it, and his agent then stands as the human figure (his entry not found); his agent file is not put in the
    Rig's library by the script (open `person.agent.json` there);
  - only his `looks.cloth` garments and the kit's hat and belt (accessories worn at `body`) are fitted to the shell; his
    archetype's outfit, other worn objects (jewellery, bandages, weapons in holsters), gloves and boots as library
    objects, and the garments of other figures that are not a belt or headwear are not drawn on him;
  - the garments are draped on the average man and carried onto the shell bone by bone: they are pushed out of the
    shell where it is bigger, never taken in where it is thinner (they stand at least the average man's girth), and a
    garment's live panels (a coat's tails) collide with his limbs' capsules scaled from the average man's, not his own;
  - the shell's painted clothes are sunk along their normals under the cloth, not removed: where the paint stood far
    in front of the cloth (a painted coat's tails wider than the cloth's, a painted hat's brim with no hat worn) it can
    still show; the check's poke share is an upper bound (the armpits and the crotch count as poking);
  - a painted piece is hidden only when the shell keeps it as its own mesh or material (the library's pirate: its Hat);
    a TRELLIS shell is one piece, so its painted hat stays and the cocked hat is fitted over it;
  - the change from his live panels to baked (by distance) is a cut, not eased; ClothRig's extras (pile, fastenings'
    pieces, weather on the cloth, jiggle) and the Body tab's sculpt do not apply to the shell.

## Weapons

- **The archer's draw grip is a pose, not a grip solved on the string** (WP-BOW3): the human rig's `bowString` hand pose (a
  fist hooked on the string) at the bow's `draw.handRung` or closer, a plain fist further; the fingers are not closed on
  the string's mesh, and the arrow carried from the quiver to the string is in the relaxed hand, not pinched. See
  [Bows](people/combat-and-weapons.md#bows).
- **The sim does not know the archer walked on with his bow in hand** (WP-BOW3): the figure keeps it in his hand on the
  move past `draw.stowAfter` (operator/bowRig.js), but the act's and the soldier's `m.bowHeldUntil` runs out by the clock,
  so his next shot plays `bowTake` with the bow already in his hand; the figure keeps it in the hand through that take
  (the hand's reach over his shoulder still plays).

- **The handling kind `carbine` is the compact 9 mm secondary's way of holding** (ai/weapons.js `HANDLING.carbine`, ai/recoil.js
  `GUNS.carbine`, the clips baked from them). A man with the 5.56 mm carbine as his primary is held as it and weighs 2.7 kg
  in `HANDLING` (his own gun is 3.49 kg loaded); his rounds, wound and recoil are the 5.56 carbine's and the rifle's. Renaming
  the handling kind would touch every baked clip and the Rig's lists. See [how each weapon is held](people/combat-and-weapons.md#how-each-weapon-is-held). (WP-SIDEARM)
- **The kit's word for the secondary is still `carbine`** (`sidearm: 'carbine'` in the kit, agent and scene files,
  ai/loadout.js `SIDEARM.carbine`); the gun, its round and its wound are `secondary`. (WP-SIDEARM)
- **The machine gun weighs 11 kg loaded** (7.9 kg empty, firearms.rig.json `mg`): light for a 7.62 mm GPMG (12 to 14 kg
  with a belt). Kept so its recoil and firing clips stay as tuned. (WP-SIDEARM)
- **The hand torch's, the sword's and the knife's handling masses are still ai/weapons.js numbers**: they have no rig of
  their own (the sword's handling stands for several blades). The firearms' and the flame gun's are their rigs'. (WP-SIDEARM)
- **The recoil's bullet mass, muzzle speed and powder charge** (ai/recoil.js `GUNS`) are its own numbers, not the
  munitions' (the rifle 940 m/s there against its round's 910); only its mass is the rig's. (WP-SIDEARM)
- **A wound-size edit kept in a browser for `carbine`** (the Rig's ▸ Wounds, before WP-SIDEARM) now sizes the 5.56 mm
  carbine's marks, not the 9 mm secondary's (now `secondary`). Set it again under `secondary`. (WP-SIDEARM)

- **A person from a picture is read from the front, one picture (WP-PICPERSON).** His build, face and clothes come from
  the Pose Landmarker's 33 points and the picture's colours between them (src/objects/pictureSubject.js): a person seen
  from the side or the back, sitting, or partly hidden is not a whole person (the mesh's shape then decides); the face's
  proportions are the eyes', mouth's, nose's and the ears' span only (no jaw, cheeks or brows: the pose's face points
  are few); a loose garment and a wide body look alike in a
  silhouette (the TRELLIS mesh's depth weighs in, 0.4); legs held together read as no gap between the thighs, so
  trousers may read as a skirt; the same colour above and below the hips (a matching suit) reads as one long garment.
  Headwear, jewellery, weapons, prints and patterns are not read (a plain colour a garment); his garments are the
  library's templates in the picture's colours, not their cut. See
  [a person shaped and dressed by the picture](local-3d-generation.md#a-person-the-blank-person-shaped-and-dressed-by-the-picture).
- **A woman in a long dress from a photo keeps these limits (WP-SCRIPTRUN1 to WP-SCRIPTRUN5, the user's photo runs of
  2026-12-31 and 2027-01-01).**
  - In the stride a long gown's skirt still wraps each leg (the live cloth is tethered to where the CPU skins her); the
    slit opens for the leg on its side and the step is shorter, but without a slit the back leg's shin can still pass
    out through a fitted floor-length skirt.
  - Her sandals' straps are bands cut from the library's closed sandal shell (WP-SCRIPTRUN3: on her skin, a thin sole, an
    ankle band and a back stay; no clear straps); their edges are ragged (the shell's rings cut, not modelled straps), the
    foot under them the body's plain foot (no toes of its own), the heel post a stick behind it.
  - The halter's cord (WP-SCRIPTRUN4: lower on the neck, tied at the nape with two ends down the back; WP-SCRIPTRUN5: drawn
    as round cords of a few mm over its panels' places) still follows its cloth panels, skinned to her, not live: its ends
    lie on her back stiffly, the knot is a crossed cord and two ends, not a tied bow, and at the neck's sides it can stand a
    few millimetres off;
    the bodice's sides by the arms can show small gaps where the corset's cut meets them.
  - Thin straps are read by a line of the dress's colour crossing the strap regions (`stripCross`): dark hair lying over
    a bare shoulder in the dress's colour also reads as a strap, and a halter is told from straps by where the strap's
    pixels lean (towards the neck), so a strap seen at a slant can read as a halter.
  - Her bust, under-bust, waist and hips are read as widths across from the front (the arms beside her can widen them; the
    depth is not seen); the body's frame has its limits (`torsoW` at its narrowest, a slim waist comes out wider than
    the picture's).
  - Her hair's ends take their lighter pixels' colour lifted from the roots' within natural hair's hues (`hairPigment`): a
    pale beige blonde comes out more golden (WP-SCRIPTRUN3: the hairline's short hair and shells end by their length
    towards the tip, no longer all tip).
  - Her skin's pigments are fitted to the photo's lit pixels, not to the light it was taken in (no white balance): a warm
    studio light reads as warmer skin.
  - Her arms' widths (WP-SCRIPTRUN3) are read on bare skin seen from the front only (sleeves, gloves or an arm across her
    body: not read, the body's own kept); the wrist's reading is held to 0.85 of the upper arm's (a hand or a bangle beside
    it reads wider); the bones stop at their least width (0.75) and the flesh is slimmed only so far (muscle at least -0.6),
    so a very slender arm comes out up to ~1 cm wider than the picture's. The bind pose holds a rifle, so a girth over π is
    taken as the arm's width, a round arm's.
  - A calm hand in a gown (WP-SCRIPTRUN5) is put against her own thigh on her close rungs only (her hands reach by the
    rung, as every touch): further off it hangs at the clip's place (`CALM_HANDS.near`), a few centimetres out from a
    narrow thigh. The thumb lies a little apart from the hand, and the thigh is read from her bare body, not the gown over
    it (`rest.gap` stands for the cloth). The wrist is one skin, but the hands are still sculpted round the rifle grip:
    straightened, the wrist's crease side is stretched over 2 cm and can look thin, with a dark ring where the hands'
    mesh meets the arm's. The elbow, sculpted bent 110°, keeps a soft rounded bulge behind it when the arm hangs straight
    (WP-SCRIPTRUN5 spread the skin's blend over it and the ledge under it is gone; a corrective shape for the straight
    arm, or a body bound straight, is not done).
  - The ICT head's neck still meets her body's neck in a faint collar line in front on a slim neck (WP-SCRIPTRUN4 smoothed
    the body's side of the seam and the fit's outline): the head's neck crosses into the body nearly along its surface, so
    where the two meet is ragged. WP-SCRIPTRUN5 measured it: in the fit's own numbers (the bind, the drawn close mesh) the
    head's foot is 2-5 cm inside the body below the fit's top and 2 mm out above it, yet drawn its ragged edge shows
    outside the body in front; not the skin's cover, a garment's press, the pose (also in the bind) or another body mesh.
    Following the body under the top (its near, its inside or between) gave a skirt outside or no change, and was left
    out. A neck shaped as one surface with the body's is not done.
  - The bodice is pushed off her skin between its vertices in its drape (4 mm); in her rest the cloth follows its own skin
    weights, and a pin-hole can still show at its side by the arm.
  - The soft wave is drawn on the guides' 16 points: its wavelength at least ~0.3 m, longer than a real loose wave's; the
    cards' own small curl gives the crinkle between.
  - Jewellery (a necklace, earrings, a ring) is not read: a person from a picture wears none (WP-SCRIPTRUN5: not her seed's
    crowd jewellery).
  - The hairline (WP-SCRIPTRUN5) is the scalp shells fading in over 2 cm in front of the cap's line, the roots' colour
    there: a soft band, still a little lacy close up (the shells' layers over bare skin), not single hairs at the edge.
  - On the mock's capsule shell (`--mock --shell`) a long dress with heels fails the shell's `pokeMax` check (a little
    over the 0.1 of the covered paint allowed through it): the shoe shell and the hems on thin capsules; a real TRELLIS shell of
    her is the test.
  - The bench draws about 554 000 triangles (her body at the close rung at 3 m, her hair's strands, their shadows): the
    rules keep full detail at that distance. The runs draw with software WebGL (SwiftShader), so the 0.3-0.7 fps they
    log is the software rasterizer's, not a GPU's; her shape, dress and animate steps take minutes.
- **A person's sex and age from a picture are a rough heuristic (WP-KITPIC, FEAT-437).** No open-licence age or sex
  classifier small enough for the browser was found: the usual ones are trained on UTKFace, Adience or IMDB-WIKI (their
  licences for non-commercial research only), InsightFace's genderage model the same; MediaPipe's Face Landmarker
  (Apache-2.0) gives points, not a sex or an age. So the sex is a score of capped cues (a beard, long hair, the shoulders'
  span over the hips', and when the 📦 import's page found the face, the jaw over the cheeks, the brows' height and the
  lips' fullness) and the age an adult's 35 years moved by grey hair, a man's bare head and the cheeks' lines, or a child's
  by the head's share of the height (big hair reads as a bigger head: a younger child). The cues' numbers are rough guesses
  at the average adult's, not fitted to data; the confidence is said (sex: a guess, unsure or sure; age: its range) and the
  import's choice shows both for the user to change. A picture with no cue makes the blank person's sex; make-up, a
  child's face shape, skin texture under ~90 px across and anyone seen from the side are not read. The script
  (scripts/personFromPicture.mjs) reads the pose's points only (no face points: its page runs the Pose Landmarker), so
  `--sex` and `--age` override it. See
  [his sex and age](local-3d-generation.md#his-sex-and-age-read-from-the-face).
- **An animal from a picture is matched by its mesh's shape only (WP-PICPERSON).** The legs' count and length, its
  length against its height and wings are compared with the 24 species of src/files/rules/pictureSubject.json: species
  of a like build (a deer and a goat, the eagle and the buzzard) are told apart by little, a bird with its wings
  folded shows none, an animal lying down or with its legs hidden reads as legless (a snake or an object), and a picture
  gives no scale (its size is its species' unless a height is given). The import shows the nearest first for the user
  to change. See [what the picture shows](local-3d-generation.md#what-the-picture-shows-a-person-an-animal-or-an-object).
- **MediaPipe is fetched on a picture's import (WP-PICPERSON).** What the picture shows is found as it is imported, so
  the Pose Landmarker's runtime and model come from their CDNs then (once a session; it was only on 🧍 Rig as a
  person). Offline it cannot run, and the mesh alone decides (no person is found). A person found also fetches the Face
  Landmarker (its sex and age, WP-KITPIC); offline his sex and age are read from the pose's points alone.
- **A pistol's look is only its look (WP-REBASE).** The pirate's flintlock (kit/weapons/flintlock, `gear.pistol`) is drawn
  in place of the 9 mm in his holster and his hand, but it fights as the loadout's pistol: its magazine, its reload clip
  and its muzzle flash are the 9 mm's (the flash a few centimetres inside the longer barrel's end). A muzzle-loader of its
  own would be a sidearm of the loadout (ai/loadout.js SIDEARM) with its own reload clip. Its numbers are in its rig
  (firearms.rig.json `flintlock`, WP-SIDEARM: a .54 ball of 14 g at 250 m/s, one shot, reload × 6, 1.2 kg loaded; a primary
  of the Agent tab that fights as the pistol too) but nothing fires them yet as the pirate's sidearm. See
  [built from the blank person](people/clothes-and-kit.md#built-from-the-blank-person-with-his-own-kit-wp-rebase).
- **An own knife in his hand is the figure's fighting knife (WP-REBASE).** A knight's, king's or samurai's knife rides as
  the library's dagger in its scabbard at his belt; when he draws it, the dagger's blade leaves the scabbard and the knife
  in his hand is the figure's own fighting knife (operator/rig.js holdKnife), not the dagger's shape. The knife clips are
  made for that knife's grip.
- **The knight's, king's and samurai's protection is still the loadout's vest numbers (WP-REBASE).** Their archetype kits
  keep `armour: 'soft'` (the knight agent's `plates`) for the hits it stops, as before; no vest is drawn under their
  outfit (setLoadout draws no carrier under an outfit of his own, WP-REBASE stage 2), their drawn armour is their
  outfit's and kit's objects (mail, plate, lamellar). Their skills and fights are kept as they were, so the numbers are
  too. The legionary's, the pikeman's and the horse archer's `soft`, the riot police's helmet and armour the same.
- **An IFAK and water under an outfit of his own are carried unseen (WP-REBASE stage 2).** The archetypes, the civilians,
  the seamen and the police keep the IFAK and the litre of water their AI load always had (their first aid and weight);
  under their outfit the soldier's olive pouches are not drawn (operator/rig.js setLoadout, `ownOutfit`) and no pouch of
  their own is drawn either. A belt pouch or a water skin as a library object would be his kit's own.
  See [stage 2](people/clothes-and-kit.md#stage-2-the-other-archetypes-the-crews-the-civilians-the-squads-uniforms).
- **The police's duty kit is rigid and one size (WP-KITPIC, FEAT-436).** The patrol officer's 9 mm rides in the black
  polymer duty holster (kit/tools/duty-holster, `gear.holster: 'duty'`); the duty belt with its cuff case, radio and
  torch pouches (kit/tools/duty-belt, the police and riot police outfits' `acc`) is fitted on the hips of the average man's
  bind pose and moves with the hips bone only: on a much wider or narrower man it stands off or sinks in, and it does not
  bend with the spine. The riot police wear the belt but no holster (their kit carries no pistol: arming them is their AI's
  change); the cuffs, radio and torch are not taken out (no clip uses them), and the radio is drawn, not the kit's `radio`
  field (the AI's comms).
- **A squad's soldier's side colour far off is still painted (WP-REBASE stage 2).** Close up he wears his side's uniform
  as garments (ai/friendlyFire.js `sideUniform`); his figure's own far meshes, which have no garments, keep the side's
  colour painted over the camouflage (`teamLooks`), so the side reads at every distance. The far crowd's colours come
  from the garments.
- **Game saves are not migrated (WP-REBASE stage 3).** An old save's people are read as the blank person with their own
  kit, or as the soldier, in agent, group, scene and project files and the browser's agents, presets and groups
  (ai/oldKits.js `fromOldKit`, through normalizeAgent and readSceneFile). A game saved in Play (ui/saveStore.js, the
  running world's snapshot) holds its men's kits made whole (ai/loadout.js fullKit), not records, and is restored as it
  was. See [stage 3](people/clothes-and-kit.md#stage-3-old-saves).
- **An old person is told a soldier by his kit (WP-REBASE stage 3).** Deployed as a soldier, in the soldier's outfit, he
  is read as the soldier when he holds a firearm or wears the soldier's helmet, plates or pack (a field his kit left out
  read as the rifleman's base has it); else as the blank person. An old file of someone else who carried a rifle in the
  soldier's outfit (a hunter, a guard of a scene of your own) stays a soldier, with the soldier's webbing; give his kit
  `"base": "person"` in the Rig's Loadout panel ("Starts from") to make him the blank person. Only the pirate and the
  ships' crews are known by name or role (src/files/rules/oldKits.json `byName`, `byRole`).
- **An old person in the soldier's outfit read as the blank person loses the rifleman's IFAK and water (WP-REBASE
  stage 3).** A soldier's archetype's old person read as the blank person keeps what the rifleman's base gave him that his
  kit left out only where it does not show as the soldier's: what he holds and its magazines always, his IFAK and litre
  of water under an outfit of his own (carried unseen, as stage 2's), not in the soldier's outfit, where they would be the
  soldier's olive pouches at his belt (oldKits.json `keep`; as the library's pirate, civilian and climber lost theirs
  with WP-BLANKBODY). He is a little lighter and has no first aid of his own.

- **Shaved hair falls as short clippings**, not as whole long locks: a shave or a cut on long hair drops hairs of at most 6 cm (barber.json clippings.len) from the hair drawn under the brush; the hair itself goes when the stroke ends. See [at the barber](people/hair-and-faces.md#at-the-barber-shaved-hair-falls-one-undo-history-wp-barber). (WP-BARBER, 668)
- **Clippings collide with his hair's colliders** (the head, the torso padded by what he wears, a collar, the upper arms), not his exact skin or cloth mesh, and they land on his feet's floor (his frame's y = 0), not on props or the terrain round him. They are 1-pixel lines and are stepped only while drawn. (WP-BARBER, 668)
- **The groom's undo history lives while the Rig's sculpt mode is open** (100 steps, barber.json history.max): closing it keeps the groom but not its steps. The brush mask (🖌 Mask, 🧽 Unmask) is a tool aid, not a step. (WP-BARBER, 685)
- **His hair is not made again when nothing it is made from changed** (HairRig.drawKey): a stroke that changes data that does not show (a shave over skin already bare) still makes it again. (WP-BARBER, 669)
- **The emotion keys hand over; they do not cross-fade.** When a later key starts while an earlier one still shows, the earlier one stops at once and the later one eases in from his state's face. The face's pose follows at emotionKeys.json `follow` (14 a second), so the switch is quick but not a blend of the two emotions. The emotion lane draws this as it plays (`emotionTrackAt`). See [the emotion lane](editor/animation-editor.md#the-emotion-lane-wp-emolane). (WP-EMOLANE)
- **The emotion lane shows on his face close up only** (the face's level 2, as in play): zoom in on him in the Rig to see a scrub. The docked editors (the card's ✏️ editor, the new-animation editor) have the lane, but only the Clips folder holds his face live while paused. (WP-EMOLANE)
- **A key past the clip's end is cut at the end**: a key's hold and ease out that run past the clip's length are not drawn on the lane and are not played past the end (a looping clip starts its keys again). (WP-EMOLANE)

## The editor's tools

- **Play without the editor opens no project file** (WP-EDITORSPLIT2, [Play without the editor](editor/editor-internals.md#play-without-the-editor-srcuiplayshelljs)):
  a project or a scene file (`?project=…`, File › Open, a file dropped) is opened by the editor's files
  (editor/fileMenu.js: its libraries merged, its bake). On `?play=1` the editor is loaded for it; a game page
  (`<html data-game>`) has none and says so. A game's scenes are the examples' keys, opened by Play itself.
- **Play without the editor has none of the editor's Play panels** (WP-EDITORSPLIT2): the game logic pane showing the
  rules firing, the routing pane's live counts, the scene's starts bar and the 🎬 Movie panel are the editor's; the
  rules, routes and movies still run.

- **The 🔌 Cable tool finds an object by its voxels** (WP-CABLEUX, editor/cableTool.js): an object with no voxels (a
  cable, a camera, a light) is not boxed on hover, and a click on it is not an object hit, so it cannot be linked by a
  click. Link it with the assistant's `createCable` (an attach node naming it).
- **The 🔌 Cable tool's auto node kind treats only a terrain as ground** (cableTool.json `groundTypes`): a floor, a deck
  or a road made as an object is an object, so a click on it makes an attach node hooked to it, not a point. Pick the
  point node kind in Properties for a plain anchor there. See [the Cable tool](physics/cables.md#editor-api).
- **A cable follows a curve only in the editor; objects and their parts in Play only where they are drawn or simulated as
  moving** (WP-CABLES3, WP-CABLES4: objects/cableSources.js, sim/pinFollow.js): a curve node is worked out again when
  the scene is built, but its pin stays in Play (a curve does not move there). An object's pin follows in Play its
  drawn group of the props renderer (library objects with their meshes and bones as loaded, floating ships) or its moving body of the
  simulation (`cableShapes.json` `follow.movers`: cars, boats afloat); the scene's people and animals (drawn by
  render/enemies.js, render/animals.js) and the code-drawn vehicles with no moving body are neither, so a cable's end
  on them stays where it was built. Play with no view (headless) has no drawn frames: only the moving bodies.
- **A part of an object is found by its name in the drawn model** (WP-CABLES4, render/cableFollow.js): a prop whose
  meshes are merged by material (render/props.js `MERGED`), an object drawn as voxels only and a mesh with no names
  have no parts, so the 🔌 Cable tool takes the whole object there; a name two nodes share is passed over. A part
  renamed or gone from its file is followed as the whole object. In the editor a part's node follows its object (its
  frame), not a part posed apart from it (a door set open in its parameters after the cable was tied); Play puts the
  pin on the part where it was picked (`partLocal`). The drawn frame is last frame's: the pin lags the part one frame.
- **Edges are read from the drawn mesh round the click** (WP-CABLES3, cableShapes.json `edges`): only the triangles
  within `radius` m of the click (at most `maxTris`), so a chain stops at that reach; skinned meshes (people, animals)
  and the instanced voxels give no edges (their box's then).
- **A hook put on a hanging cable pins it on the line between its anchors** (WP-CABLES3): the hook's node lies on the
  straight line through the strand's nodes, not on the sagging cable drawn, so an anchor hook there lifts the cable to
  it; a load or free hook is not pinned and hangs where the solver puts it.
- **Curves are for cables only in the Scene editor** (WP-CABLES3): the Objects editor's lines take edges, hanging
  and hooks, but no curve object of their own yet.
- **An object's own lines are tied where they were drawn, not to its moving parts** (WP-OBJCABLE, objects/objectLines.js):
  each node is a fixed pin of the line solver at its point in the placed copy's frame. A part on a pivot (the frigate's
  yards braced round, her gaff swung) moves without its lines; a copy moved in Play (a floating ship, a carried object)
  leaves them behind, so a copy afloat (`sim/shipAfloat.js`) gets none and keeps its mesh only. See
  [an object's own lines](physics/cables.md#an-objects-own-lines-and-sails-wp-objcable).
- **A sail's clew and its sheet are held at one point, not pulled by each other** (objectLines.json `sail.clewStrength`):
  the sheet's end and the sail's clew are both pinned where the sheet is tied, so hauling or easing a sheet does not
  trim the sail; the cloth fills between its laced head and its held clews. The Objects tool hangs only square sails
  (four corners under a part); a fore-and-aft sail's corners are typed into the entry (none is drawn by the tool).
- **The Objects editor shows the mesh's own sails under a cloth sail that stands for them** (objCableTool.js): the cloth
  is drawn see-through over the object; only a placed copy hides the part it `replaces` (render/statue.js `hideParts`).
  An object's lines are kept in its frame against its mesh's box when tied: a mesh later grown or cut (its box moved)
  leaves them where they were.
- **The library frigate's running rigging is not lines yet** (objects/shipObject.js frigateRigging): her standing rigging
  (133 lines) and the fore mast's three square sails with their six sheets are; her other sails stay her mesh's (the
  main, mizzen, staysails, jibs, spanker), and her braces, halyards, lifts, clewlines, buntlines, tacks and ratlines
  are not drawn on the library object (the code-made frigate, render/frigate.js, has them all).

- **The Rig's ✏️ Clip pane shows the soundtrack as a lane of its own under the keys** (WP-RIGLAYOUT, rig/stage.js
  `trMountEditor` `after`): its strip (rig/soundtrackPanel.js) is the clip's length as the keys' line is, but it is
  drawn and scrubbed on its own, not on the keys' timeline; picking several keys does not pick the cues between them.
  Drawing the cues on the keys' own line would mean one timeline widget for both, a rewrite of both editors.
- **The Rig's ✏️ Clip and 〰 Flow panes are a person's** (rigLayout.json `panes` `only`): another kind's keys are its
  🦴 Keys & IK timeline (rig/beastClipPanel.js) and its flow is not drawn; while it is on the stage those panes are
  hidden (kept open, they come back with a person).
- **A Rig pane has two closes** (WP-RIGLAYOUT, rig/rigSubPanes.js): its **✕ Close** (and Esc) closes it; the editor's
  pane ✕ in its corner (ui/panes.js) folds it to a tab at its edge, as every pane's does. Esc closes the pane used last,
  not one chosen, and not while typing in a field.

- **The Rig stage's objects are boxes to the man** (WP-RIGFIX5, rig/stageObstacles.js): a bench object is its upright
  bounding box (a turned or hollow one is solid all over its box), the force test's object its own turned box. Only his
  root is pushed out of them (an arm or a leg may still pass into a box's edge), his hand is laid on a face the frame
  after it came near (the hands' IK reads it next frame), and nothing else on the stage (a stand-in, a vehicle) is kept
  out. A box he stands on raises his root to its top at once, not by a step.
- **The Rig's Face view's upper arms and legs** (WP-RIGFIX5, WP-RIGLAYOUT2, WP-RIGCLOSE): the worn garments' cut while
  hidden (WP-RIGFIX5) and the 5 cm near plane (WP-RIGLAYOUT2) were fixed before; WP-RIGCLOSE hid the outlines that covered
  the close-ups and found the skin weights' seams (the legs stitched on at the hips, the arms torn at the shoulder:
  [rig.md](editor/rig.md#close-ups-by-region-wp-riglayout2)). Measured in node by how far a pose stretches the meshes'
  edges, not seen: the lead's browser shots (WebGL and WebGPU, `?mode=rig&closeUp=face`, `&closeUp=body` and the
  sculpt mode's 😀 Face) are still to show that nothing else hides his upper arms there. Edges still stretch where the
  body folds (the seat and the backs of the knees in a crouch, the shoulder with the arm raised in a run): spread over a
  few centimetres now, not one edge. The clothed body's elbow crease keeps a jump of about half (its sleeve folds onto
  itself, each side read from its own bone); the soldier's jacket hem stays with his hips while his trousers follow his
  thighs (as a jacket does).
- **Smoothing the bare body's seams costs ~85 ms** (operator/rig.js `smoothSkinSeams`, the game level's 64,000 vertices)
  on the main thread the first time the bare body is made in a browser; kept in the figure cache after.
- **The close-ups by region filter by rules, not by what a control does** (WP-RIGLAYOUT2, rig/closeUp.js): a Gear & loadout
  group shows in each region its rules name (the jewellery group whole in the face, head, hands and body, not ring by ring);
  a control no rule names shows in every region; Skeleton & IK's and Tuning's rows go by their name's start. An animal's
  close-ups (WP-ANIMALTOOLS: its head, body, front and hind paws) are framed at its bones by name: a creature, a vehicle or
  a plant has none, and a bird's or a snake's paws frame the bones it has of those names (none: nothing to frame). Both
  paws' regions show every leg's rows (their names do not say front or hind by their start). A close-up frames its region
  from the bones' places when it is picked (WP-ANIMALFIX): a clip played after moves the head or paws out of the middle
  (pick the region again), and the workbench's left pane over the stage is not allowed for (the region framed in the
  middle of the whole canvas).
- **✋ Pull the cloth on what he wears of his kit** (WP-RIGFIX5): a worn garment's part pulled is its whole part live
  (its pinned edges only from the fit, not a garment cut by pattern's pins), so a tight jacket may sag a little while the
  pull is on; it is live at the cloth's tier 2 whatever the distance while the pull is on, as a pattern garment's pull is.

- **A light's gizmo is at its foot, not at its bulb** (WP-LIGHTUX, editor/lightMarkers.js): the gizmo moves the light's
  object (its x, z and height above what it stands on); the bulb is its *Height* above that, joined by the stem. Set
  the bulb's height in Properties, or place it with *the point clicked*.
- **A light's kind changes when let go, not live** (editor/lightPanel.js): omni and directional are different lights of
  the rig, so the world is built again for it; colour, strength, reach, cone, aim, height and shadow show live.
- **Aim and cone handles are for the scene's own lights** (`light` objects): a flood light's or a lamp's light is
  drawn as an icon and selects its object, but is aimed by that object's own settings.
- **Cameras keep their own drawn pick** (editor/cinemaPanel.js): the light icons' pick is not shared with them; a cable
  with no voxels still can't be linked by a click (see the Cable tool above).
- **human.html's studio lights are suns** (render/lightAim.js studioLights): its key and rim are the stage's directional
  lights, so the panel shows colour, strength, shadow (the key) and aim only; reach, cone and kind would need lights of
  the page's own, which the editor's one stage does not allow (test/editorStages.test.js). Moving one keeps it aimed at
  his head; the fill (the sky's hemisphere light) is not a light of the model. Its settings are not saved with the page.

- **A placed group's graph drives its members' own AIs, not each body** (WP-GROUPFLOW5, sim/groupFlows.js): a move sends
  the squad (its goal, in formation then bounding) or the patrol's leader (his next leg) there, a herd's home is moved and
  it drifts there at its own pace; nobody is walked step by step as in the arena. A formation act changes nothing in
  Play (the squad AI and the herds keep their own spacing); an order only marks whom it takes (`task`); the rules' world
  acts (spawn, alarm …) are not done; a behave act's mode (graze, flock …) is the arena's: in Play it gives them back their own AI whatever the mode; `say` is a `groupSay` event, not spoken. Its dogs only have their home moved, its
  fish and a drill's or a ship crew's men read and call but are not moved by it. An ape group runs a graph only as its
  troop's machine, a copy of the apes graph; a graph of its own drawn otherwise is not run for it.
- **A point in a placed group's graph is round where it was placed, not turned with it** (sim/groupFlows.js
  `ctx.origin`): `at: [10, 0]` is 10 m east of the group's object whatever way the object faces.
- **A placed group keeps the graph it had when it was placed** (public/library/models/agentGroup.json `params.def`, as the rest of its
  definition): a change in the Groups editor afterwards reaches the scene when the group is placed again.
- **The graph's moments in Play are the group's as a whole** (sim/groupFlows.js): alarm is the first of its members
  alerted, afraid or falling back; seen is within groupFlow.json `play.thingRange` m of its centre, the nearest
  `play.maxThings` things, a line of sight by the guard AI's (walls and smoke, not glass); two placings of one group under
  one name are one group in Play.
- **The graph's moves are the group's, not each member's** (WP-GROUPFLOW): an act moves the whole group (the leader to
  the point, the others in their places behind him, or all fleeing together); a member does not act on his own, and
  *play an order* only marks whom it takes (ai/orders.js `pickMembers`: `task`), it does not run the order's steps.
- **The arena's way round is planned on a 1 m grid round the origin** (groupFlow.json `arena.grid`: 120 m across, at
  most 24 members planning their own way in a step, again every second): a gap narrower than a cell and the body's
  pad is shut, a member past the grid's edge goes straight, and the others beyond the planners slide along what is in
  their way. A follower whose place falls inside a wall waits at its side.
- **A vault in the arena is the man's vault clip played in place** (groupFlow.json `arena.vault.anim`): his feet are not
  fitted to the wall (the parkour's `trav` is not set) and a dog's body is lifted on a sine over it; flying birds and
  fish pass over everything.
- **The arena is flat and 2D** (ai/groupArena.js): an obstacle is a box on the ground; seeing is blocked by one taller
  than the eye (1.5 m) whatever its height, a fire is a circle that burns nothing and does not spread.
- **The arena's drills are the group's, not a fight** (WP-GROUPGRAPH1, ai/groupBehaviour.js `takeCover`, `breach`): the
  enemy is a marker that is seen and taken cover from, it neither shoots nor moves, and nobody fires at it; cover is the
  nearest place behind a crate, low wall, wall or car on its face away from the threat (each man to the free one nearest
  him, the leader first, even one behind them), whether it hides him is not checked; a breach is the stack, the
  leader's kick and the door open after `arena.drill.breach.time` s (no flash-bang, no charge, nothing behind the door to
  clear); the breached door is open for that run only (↺ Reset shuts it). A drill's poses (crouched, the kick) are the
  clips played in place, his feet not fitted.
- **The drills' moments in Play: inCover and doorBreached are a squad's** (WP-GROUPGRAPH3, sim/groupFlows.js `moments`): they are told from the squad AI's own cover
  (cells it picks while bounding, ai/squad.js) and its own room breach (ai/tactics.js); a patrol's men (the guard AI) and
  animals hold on a cover act and are never told `inCover`, and a patrol's breach act is a walk to its point.
- **A breach act needs a room on the squad's grid** (ai/groupFlowPlay.js `breachRoomOf`): a room is an enclosed wide
  area of the floor the squad's grid was built on; a room on another floor, or a building whose way in the grid does not
  find (rescueTeam's house: the team reaches its front and climbs, the route ends there), is not reached and
  `groupArrived` is not told; the arena's 🔒 shut door is not a scene door (a scene's locked door is blown by the squad's
  own sapper, if it has one). A contact seen on the way ends the move (ai/squad.js, as a clearing), and the room is not
  told reached.
- **A grazing flock or a ridden patrol does not go to a move's point** (campHome's sheep keep to their grazing area,
  pasture's elephant ride to its ride's route: sim/herds.js and the ride's own legs), so a route of moves for them never
  arrives; a squad's or a plain patrol's does.
- **The rescue team, unarmed, falls back from its preset threat** when the squad AI meets it (low on ammunition): a graph
  that should keep it on its route needs a stage `retreat` no link reaches (the gate, `play.retreatStage`); the retreat
  decided in the very first steps, before its graph has run, is not put to it.
- **A scene's group converted from its old fields runs its own behaviour from its graph, not as stages of moves**
  (WP-GROUPGRAPH2, ai/groupGraphs.js `groupGraphOf`): its graph's first stage runs its layer stack as it is (`behave
  'layers'`), so its route stays the patrol's own (`behaviour.route`, the scene's `patrolPath`: posts, waits, the
  order), its formation the group's, its flight the flee layer's and the herd's (sim/herds.js), its contact the squad
  AI's; the graph's second stage (alarmed) marks the moment and runs the same again. A route as stages of `move` acts
  is drawn by hand (Play tells `groupArrived` since WP-GROUPGRAPH3, above; a ridden animal, the pasture's elephant, does
  not take its legs from the graph); the conversion keeps the positions the old way gave (test/groupGraph2.test.js: the same places
  within groupFlow.json `convert.same.tol` m over `convert.same.secs` s).
- **The squads, guard posts and guarded offices are not groups yet** (WP-GROUPGRAPH2; the camp patrols and cavalry are since
  WP-GROUPGRAPH4, below): the scenes' squad, enemy and guarded-office objects (14 scenes have a squad, 15 an enemy post) are
  models of their own with their AIs' parameters, not groups with a definition; they run as before and have no graph.
- **A camp patrol or cavalry made a group keeps its old team** (WP-GROUPGRAPH4, ai/groupTeams.js, models/groupExpand.js): its
  members are built by its old model (library/models/campPatrol.json, cavalry.json) from what the group says of them, so
  they are the same men and mounts and move the same (test/groupGraph4.test.js: the very records, and the same places over
  groupTeams.json `same.secs` s headless as the files before the change); what the group says: its men's count (a camp
  patrol), how many it rides and its route (cavalry: *Ridden animal* and the route), its side (cavalry: friend blue, enemy
  red), a camp patrol's route changed (walked as a drawn path: the round's in-file walk becomes the drawn path's guard
  walk) and the drawn path, area and home where it is placed. The rest stays the team's, not the editor's: the camp
  patrol's call sign (Kilo, Lima: not one of the Groups' Alpha … Echo), expertise, armour and recoil, the cavalry's cloth,
  king, archers and seed; the members' agents are the team's names for them (their kit, looks and seats the model's, not
  the agent's); a camp patrol's side is the model's (red); the group's formation, layers, tactics and morale are not read
  for its members (their AIs are the model's: the camp patrol's fire team, sim/mounts.js's cavalry). A group of its own
  members (agents with their kits, a ride by ai/groupRide.js) is a group without a team: taking it out of
  `behaviour.team` in the file makes one, its men then a squad of the group's and its riders the ride's, which do not walk
  or ride as the old team did. Its graph runs its own behaviour as any converted group's (above); the scenes' camp patrols
  and cavalry were converted once (convertSceneTeams), an old file with them still loads them as the old objects.
- **The rescue team's film moves its people itself** (rescueTeam's movie script: put, walk, play): its two groups' graphs
  run their own behaviour (hold) under it, as their layers did; the film's cues are the scene's, not the graph's.
- **The arena's dock is the editor's, not the group's** (WP-GROUPGRAPH2, editor/groups/arenaDock.js): below or beside the
  graph and its size are kept for the next visit in this browser (localStorage), not in the group or the project; the
  arena is a 3D view drawn at the size it is given (a narrow dock is a narrow view, groupFlow.json `flow.view.min` px at
  the least).
- **The wolves, the herds and the gangs are not run from their graphs** (WP-GROUPFLOW3; wolfPack.json and herds.json
  `driver` 'code'): they have no machine of their own to run: each wolf picks each turn by its priorities (a man near,
  asleep, the howl, the hunt, rest, roam), each beast of a herd is afraid or on the alert on its own (the herd's alarm
  reaching it a beat later by distance), each gang member's state is the squad AI's (ai/enemies.js, set man by man in
  several places). Their graphs are the group's summary, read from them (the watch); a copy of them changes a group's
  preview, not the world. Running them would need a run per wolf, beast or man with links from every stage to every other.
- **The police's and the apes' graphs take the code's choices, not its numbers** (WP-GROUPFLOW3; police.js `crimeTo`,
  sim/apes.js `troopTo`): a link is a moment of the code (a call, a car sent, the suspect seen, a man within reach, fed),
  so a copy can drop a choice or send it elsewhere, but when a moment comes (the distances, the times) stays the rules
  file's; an outcome (there, stopped, lost, caught, the report; calm, the man gone, there, the display done) is the
  code's and only told to the graph: a copy without its link leaves the graph's stage behind the code's. Within the car
  chase the roadblock and the PIT are the graph's choices (WP-GROUPFLOW6: its pursuit stage's rules `block` and `pit`,
  an order each; a copy can drop them), but where the roadblock stands (the first point ahead on the fleeing car's route
  the second car reaches police.json `margin` s before him) and when the PIT is tried stay the code's; a refused PIT
  is asked again `pitHold` s on. A moment told in a stage with no link out on it stays among the stage's events, and a
  link on it added by a copy fires later on.
- **The apes reach their graph only once the presets have loaded** (sim/flowHost.js): the sim imports nothing of ai/,
  ai/groupFlowPresets.js sets the hook as it loads (the city's code and the scene's models load it with the simulation:
  public/library/models/agentGroup.json, WP-GROUPFLOW5); a sim built without them runs its code's own whatever apes.json says.
- **A group's copy drives the city where it is in the scene, or the editor is open** (ai/groupFlowPresets.js
  `setSceneFlows`, WP-GROUPFLOW5; `adoptCityFlows` when the editor starts): a game run without the editor runs the copy
  saved in the scene playing (a group placed in it), else the preset; a copy in the library only, not placed, drives
  the city only while the editor is open. With the editor open its copies go before the scene's.
- **The riot's share of the crowd still in it is measured after the crowd's step** (riot.js `riotFlowStep`), as the
  code did: an edge on `share` fires at the end of the step, other edges at its start.
- **The riot's rampage and fire-setting are stages by time** (WP-GROUPFLOW6; riot.json `rampageAfter`, `firesAfter`):
  the crowd escalates after so many seconds of marching, not by its mood or by what it met; a police line that forms
  sooner skips them (the line's stage smashes and burns as before). The windows broken are the shops' by their doors
  (their glass voxels where the world has them), not the flats' above; the fires are the parked cars and the pavement's
  bins (sim.addTorch where the world has its air; the 'fire' event either way).
- **The alarm graph calls only the services cityAlarm.json names** (life.js `SERVICES`: the fire brigade, the police,
  an ambulance): a `call` act for another service is ignored.
- **The ambulance's stretcher slides through its closed back doors** (WP-GROUPFLOW6, WP-RESCUEGEAR; world/life/ambulance.js):
  the van's back doors do not open; the stretcher slides in and out through them, and the hurt lies on it on the
  van's floor, drawn there (seen through its windows, if at all). The stretcher's head end is the end nearer the way
  the crew came: the hurt lies on it as he lay (his head to the end it was nearer), so now and then he is carried
  feet first and loaded so. He is lifted across by the two kneeling (no log roll, no scoop stretcher, no wheeled
  trolley). The foot man is placed on the head man's way (a towed trailer's), not walked round what is in it: at a
  corner he can cut across a car or a building's edge. With nobody to carry, the empty stretcher is picked up at once
  (no lift clip). Far from the focus the stretcher is where they are (the same stages and times). Only a resident is
  carried away to the hospital (someone hurt in an assault, a crash's driver, a resident who fell, the one down nearest
  a danger with nobody named); a soldier or guard of the world and a crash's car the player drove are treated on the
  spot and left there. You (FEAT-471) are carried on the stretcher only after a fall of your own (your health at most
  `ambulance.player.badly`): a car crash, a blow, a shot or a car hitting you does not call the ambulance for you;
  while you lie there the view is a fixed one from where you lie (player/walk.js), your figure is not drawn on the
  stretcher in the first-person view, and you cannot wave them off. The hospital is a door (the
  patient out of sight inside for cityAlarm.json `ambulance.stay` s), not a ward. Far from the focus the crew are where
  they are going at once (the same stages and times, nothing walked). The ambulance is drawn as a white van with the
  emergency lights (render/carBodies.js family 'van'), not an ambulance of its own.
- **A crash and a fall are dangers where the world sees them** (WP-GROUPFLOW6; life.js `crashDanger`, `fallDanger`):
  a crash is a car under the world's dynamics near the focus (sim/occupants.js 'crash' events); the city's cars further
  off, on their lanes, do not crash. A fall is a landing at cityAlarm.json `fall.speed` m/s or more (sim/impact.js
  `bodyLanding`: the player, a guard, a climber), a fall from a rope, a rider thrown; the residents of the city never
  fall of their own. Who fell is found by place (a resident within `fall.near` m, a person of the world), not by the
  event, which does not say; at your own landing nobody else is taken to be hurt.
- **Onlookers gather in a plain ring** (WP-GROUPFLOW3, FEAT-471; life.js `onlooker`, `ringSpot`): those up to
  cityAlarm.json `onlookers.beyond` m past a danger's reach, out of doors and on foot, walk to a spot of a loose ring
  round it and stand facing it (their idle pose) for a while; the spots are not checked against buildings, parked cars
  or the road (one can stand in a wall's face or in the lane), they do not film it, point or talk, the ring keeps its
  radius when the danger grows, and someone coming by later stops only if the danger is raised again. Someone hurt comes from a felon's assault in the city's own life (or a story's `alarm(city,
  'hurt', p)`), a car crash and a fall (WP-GROUPFLOW6); a car hitting someone on foot and the player's blows are not
  dangers of their own.
- **A speeder is seen by distance** (WP-GROUPFLOW3, FEAT-471; police.js `stepSpeeders`, `stepPlayerSpeeding`): a
  resident's car now and then, and your car; the patrol sees it by distance (police.json `speeder.sight`), not by its
  officers' eyes, and the limit is the nearest road's (`speeder.player.offRoad` m off a road: not measured). A
  resident speeder's ticket is the officers' report by their own car (nobody at his window, he never gets out); yours
  is written at your window. The fine is a number (`world.playerFines`, the 'fine' event): the game has no money to
  take it from, and nothing follows an unpaid one. Your pulling over is read from your speed alone (no indicator, no
  kerb); the patrol's lane point behind you is the nearest road's near side, so on a two-way street it can stop on the
  other side of the road. The PIT on your car is a push under the world's dynamics, not a contact of the two bodies;
  the roadblock's car is the world's (solid) only while it stands near you.
- **The watch maps the code's states to the graph's stages** (ai/groupFlowWatch.js): for the gangs, the wolves and the
  herds (and the police and the apes run by their code) a stage is read from the machine's own state, so a stage the code passes through within one step is not
  seen; the herds' numbers per species stay in public/library/models/animal.json `SPECIES`, the morale defaults in ai/groupMorale.js.

## The editor's saving

- **A new rig file joins the project by hand (WP-SAVEUNIFORM).** 💾 Save to the project writes a rig file the folder
  already has (public/examples/rigs/index.json lists it: scripts/devRules.mjs `writeRigFile`); a new one (📦 Objects'
  *Save rig file*, a rig file imported under a new name) is kept in this browser and handed over by ⇩ Export, to put in
  the folder with its line in index.json. Writing the index too would let a browser add files the game then loads at
  start. See [one way to save everywhere](editor/projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform).
- **A rig file is written whole, in the browser's layout (WP-SAVEUNIFORM).** The rig file sent is the editor's
  `rigFileText` (two spaces, short lists on a line), as the examples are written; a file laid out by hand differently is
  rewritten in that layout on its first save from the editor. At most 2 MB a save (the endpoint's limit; the largest rig
  file today, frigate.rig.json, is about 0.13 MB); a larger one is refused and said so.
- **The animations' ⇪ To the project needs `npm run serve -- --dev-save` (WP-SAVEUNIFORM).** `POST /__dev/clips` is
  scripts/serve.mjs's only; `npm run dev` (Vite) does not write src/files/clips.js, so there it says no dev server and
  keeps the animations in this browser (the library's ⤓ Export hands them over).
- **What 💾 wrote is not read back until the page loads again (WP-SAVEUNIFORM).** The page keeps playing the edits (kept
  in this browser) it saved; the rules and rig files the code read at load are read again on the next load. A rule
  file's browser copy is dropped once saved (it is the file's now); a rig file's browser copy is kept (the same as the
  file written), till ↺ Built-in.
- **A duplicate keeps what its library keeps (WP-DUPLICATE).** ⧉ Duplicate copies every field of the item, those its
  library does not know yet too (files/duplicate.js `keepUnknown`), but the library saves through its own normalizer
  (ai/agents.js `normalizeAgent`, ai/groups.js `normalizeGroup`, objects/modelLibrary.js `normalizeEntry`): a field
  that normalizer drops (a group's `behaviour.graph`, an object's lines, until their packages add them) is on the copy
  in memory but not kept once saved, as it is not kept on the original either. See
  [Duplicate](editor/projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate).
- **A duplicated object's rig file is not copied (WP-DUPLICATE).** The copy's entry keeps its `rig` (the skeleton fitted,
  how it moves) and its clips, but a rig file of the Rig's that names the original (rig/rigFiles.js `rigsOfObject`)
  still names the original: 📦 Objects' *Save rig file* on the copy makes its own. A rig file is the project's, by name;
  copying it would add a file the project's index does not list.
- **The assistant's `duplicate` copies an object without its library pieces (WP-DUPLICATE).** It goes through the
  object's file (its entry and files), as Export and Import do; the pieces made library objects of their own (its
  `children`) are copied by the editor's ⧉ Duplicate only. It copies agents, groups and objects, not scenes (File ›
  ⧉ Duplicate… does: a scene's copy opens it, which the assistant's preview cannot undo as one library step).
- **Ctrl+Z takes a duplicate back only while the copy is as made (WP-DUPLICATE).** Once the copy is edited Ctrl+Z is the
  module's own undo; undoing those edits back to the copy as made makes Ctrl+Z take the copy back again. An agent the
  Rig re-saves on open in another form (an old save read anew) is no longer "as made": delete it with 🗑 instead.
  A scene's duplicate undone opens the scene it was made from again, which empties the scene's redo.

- **The hair's locks are a few chains, not every strand** (WP-HAIRCHAINS): a fringe, a bob's sides and a long beard swing as at most 12 locks round the head and 5 across the chin (hairStyles.json locks.bins, beard.bins), each the mean of its guides; a card between two locks is blended between them, and two locks never collide with each other (no hair-to-hair collision, as the ring's chains). See [hair that swings above the nape](people/hair-and-faces.md#a-fringe-a-bobs-sides-a-bun-and-a-long-beard-swinging-wp-hairchains).
- **The face is kept off the hanging hair by an ellipsoid** round the skull (hairStyles.json locks.colliders.skull) and a cylinder under the chin, not by the face's own mesh: the nose and the brow ridge stand a little out of it, so a fringe swung hard can touch them by a few mm. (WP-HAIRCHAINS)
- **A bun or an updo swings as one mass** on its tie (one chain through its coil): the coil itself is not loosened or bounced strand by strand. (WP-HAIRCHAINS)
- **The strands' overlay of a long beard does not swing** with its locks (it follows the head and the neck by height, as before); the scalp's overlay rides its locks. The beard's cards keep the shader's whole wind bend on top of their locks' swing (the scalp's cards keep `flowOnChains` of it). (WP-HAIRCHAINS)
- **A scalp rig always has the locks' bones** (16 chains × 4 links after the ring's 60, also for long hair with no locks), so a rig's bone count never changes when its hair is grown again; the bones of no lock stay still. (WP-HAIRCHAINS)

## Pictures of the objects made by their design (FEAT-270, FEAT-303, WP-DESIGNTHUMBS)

- **A designed figure's picture fails when his bare body or drapes are not in within the rules' time** (WP-DESIGNTHUMBS3:
  src/files/rules/objectThumbs.json `designed.settle.maxSec`, counted from the start of his build, inside the bake's
  `bake.objectTimeoutSec`): on a slow fresh page the bake lists him as FAIL and he is baked again, rather than kept in his
  old painted clothes. An outfit with no garments of its own pictures in the plain dress, not the clothes its wearer would
  be given in the game (the civilian's chosen by `ai/archetypes.js` `dressedAs`).
- **A teeth set's or tongue set's picture is framed on the lips, not the teeth's own bounds** (WP-DESIGNTHUMBS2:
  editor/designedThumb.js mouthBox, the ICT head's lip landmarks as posed): the teeth are placed by the head's shader
  (operator/faceTeeth.js), so no CPU bounds of them are at hand; a long tongue (the chameleon's, the frog's) may reach past
  the tongue frame (src/files/rules/objectThumbs.json `designed.frames.tongue` half, shift). With no ICT head shown in
  time, the frame falls back to a fixed place on the head (`at`).
- **A head, teeth or tongue picture shows the figure in a plain neutral top** (`designed.plain`), not bare-chested: the
  bare body is drawn only under garments by patterns; with none he wears the soldier's painted clothes
  (operator/clothFigure.js).
- **The frigate's cabin light is pictured as its gallery lights alone** (three panes of her lit cabin glass and their
  gilt mullions, as render/frigateHull.js lays them), not the stern they sit in: the object is the light's schedule, it
  has no shape of its own.
- **The water wheel is pictured without its piers and flume**: they are hidden voxels laid from its axle by its model
  file (public/library/models/waterWheel.json), which the picture page does not evaluate; the wheel and its axle show.

## Shaders compiled once

- **A group placed shows a moment later** (WP-PLACEFAST, ui/rebuildAhead.js): its place is built again in a worker and
  the group appears when that world is in (the worker's build, ~0.1–1 s; the first placement after Edit world opened may
  wait for the worker's modules too). Meanwhile the place is the one before it, and the selection's box stands at the
  group's point without its height. In a world of places (zones) and without workers the place is built at once, as
  before: the placing frame there still costs the world's build. Other edits (moving, deleting, the properties) still
  start the place again at once ([ENG-80](../plans/PLAN.md#eng-80)).
- **An edit's worker is one more copy of the place builder's modules** (ui/rebuildAhead.js: a worker of its own beside
  the places' prebuild, made as Edit world opens), and the edited place's arrays are built twice over while it is on its
  way (the world drawn and the one coming). (WP-PLACEFAST)
- **A program can still be compiled at its first draw** when three asks for a new one without the material changing:
  the scene's lights or shadows counted otherwise (the light rig keeps them fixed: render/lightRig.js), a new fog or
  environment map; and a material changed more than src/files/rules/placeFast.json `compile.staleMax` times, or drawn
  outside the view's scene (the overlay's flames and particles, a one-off render). (WP-PLACEFAST)
- **The first open on a new browser profile, or after a browser, GPU driver or Windows graphics update, still compiles
  every program** (the figure's ~105 s cold on a Radeon 780M through ANGLE/D3D11, behind its stand-in). A page cannot
  store compiled programs (WebGL has no program binary, WebGPU no pipeline cache); the browser's own GPU shader disk
  cache keeps them, keyed by the text and dropped when the browser, the driver or the profile changes. The engine only
  makes the text the same from load to load (WP-SHADERCACHE). See [shaders compiled once](rendering/renderer-core.md#shaders-compiled-once-wp-shadercache).
- **A new build, an edited shader, or another quality tier compiles its programs again** (their text is new): the
  tiers' programs differ by their lights, shadows and cascades. Switching back to a tier used before comes from the
  cache again. (WP-SHADERCACHE)
- **The browser's cache has a size limit of its own** (Chrome's and Edge's GPU caches are some tens of MB): a session
  that walks through many scenes can push the main page's programs out, and its next open compiles those again.
  (WP-SHADERCACHE)
- **After the loading screen has gone, far and off-screen things may still be drawn as their plain stand-ins** for as
  long as their programs take (the loading screen waits only for what is on the screen and within
  src/files/rules/shaderCompile.json `load.nearM`, 80 m); a transparent far thing is not drawn at all till then.
  (WP-SHADERCACHE)
- **`?shaderStats=1` measures WebGL only**: on the WebGPU path the texts (WGSL) are not hashed or compared. Its kept table
  replaces the last load's, so two loads of different scenes compare as mostly `new`. (WP-SHADERCACHE)
- **human.html's bare feet keep his looks' own shoes**: the Feet pane takes off his outfit's shoes (its cloth garments of slot
  feet, the painted ones far off); clothes his looks carry of their own (`&dress=gym`, a person's own cloth) win over the outfit
  and keep theirs. The kit's footwear objects (sandals, climbing shoes, riding boots) are fitted on his legs as the Rig's.
  (WP-HUMANLABUX)
- **human.html's face answer is a made-up meeting**: "His face answers" shows the expression the game's rules give
  (faceAnswer.json), at least humanLabUx.json `answer.minShown` so it is seen on the bench; nobody is placed in the view and
  his gaze does not turn to them. (WP-HUMANLABUX)
- **human.html's dog: two models**: the moods, eye and coat colours are shown on the game's whole dog (render/dogs.js); the
  skin as cloth and the coat's groom on the dog's close-up head (render/dogHead.js), shown instead while the actions tab or
  its groom is open. Their coat and eye colours are one (ui/humanLabCreature.js `dogLooks`, WP-ANIMALTOOLS); the head's
  eyes are the vertices nearest the sculpt's eye colour, so a vertex blended between the eye and its lid takes the nearer.
  The moods are the whole dog's only. The hands, body and feet panes still act on the hidden man. (WP-HUMANLABUX)
- **A crowd person's hair class is set with his looks**: a change of quality tier while he stands there changes his
  distance limits (paintNear, cardsNear) at once, but which share of the crowd keeps its drawn face and body zones changes
  only when his looks are set again (a new figure, a scene loaded). (WP-CROWDHAIR)
- **A man's body hair masks are kept on a 16 mm grid** (hairMask.json pack.coarse.bind): a body zone painted in the Rig is
  saved at that grid, each coarse cell the strongest of the fine ones it covers, so a stroke's soft edge widens by up to a
  cell. The body hair's chart reads them no finer. (WP-CROWDHAIR)
- **A preset's reference with the 🌱 eraser goes back to the default**, not to the preset: the eraser works on the whole
  mask and the reference keeps what is left as his changes. There are no coat presets yet, so an animal's zones are never
  references. (WP-CROWDHAIR)
- **Body hair's cards are wet by four groups, not left and right** (trunk, arms, legs, hands: the material's one vec4
  `uBhWet`): a wet left forearm wets the right forearm's cards too, while the paint under them stays dry. The cold's lift
  turns each hair about its root by the mean tilt's gap to `cards.coldTilt` (its own jitter kept on top), and the cold's
  fuzz in the sheen is WebGL only (the WebGPU skin has no sheen). The figure's fragment has ~50 characters left under its
  budget after it (test/bodyFix.test.js, 87 948 of 88 000). (WP-HAIRCOLD)

## Age and skin (FEAT-455)

- **His sight's look is the ICT head's own eyeball's** (WP-SIGHT, FEAT-460): MakeHuman's eyes (`face.mhEyes`, their own
  material and texture) show neither the lens's haze nor the arcus; the haze is one for both eyes (his sight is one
  number), a blind eye of his looks on its side only. The haze is drawn as a milky layer over the iris's colour, not
  light scattered in the lens (no glow round the pupil against a light); presbyopia is in the age curve's loss of range
  and detail, not a near-only blur. The figure's fragment after it: 87 958 of 88 000 characters, inlined 161 838 of
  162 000 (lines of the eye's GLSL joined and two needless ifs dropped to pay for it).

- **The figure's WebGL fragment is near its limit**: ~87,950 of the 88,000 characters test/bodyFix.test.js allows
  (the ANGLE/D3D11 compile time). (WP-OPCOMPILE, 2026-12-31: the surface's per-part noises, the cloths' and the
  folds' one call a slot, the same values: the text 87 808 → 88 417 of a limit raised to 88 500, for the inlined size,
  what D3D actually compiles, 127 036 → 115 821 under the pasture's lights and 161 931 → 150 716 of shaderCompile.json's
  `figure.maxInlined`, lowered 162 000 → 153 000, under the studio's: ~2 300 inlined characters of room now, ~80
  characters of text. The close program is still one for the close and near rungs, the body and the ICT head: it keeps
  ~30 copies of the value noise through the skin's unconditional layers and its two RE_Direct copies; a near-rung program
  without the close-only paths, and one light loop for every light, are what is left, test/opCompile.test.js.) The face's regions are a uniform array (`uSkG`) read in a loop for that reason; a
  further look in skinSurf needs something else taken out first. (WP-AGESKIN) (WP-OPCOMPILE2, 2026-12-31: the sun and
  directional lights' RE_Direct stored and called once in a loop, render/lightLoops.js oneDirectCall: the text 88 417 →
  88 664 of a limit raised to 89 000, the inlined size 115 821 → 110 171 under the pasture's lights and 150 716 → 133 474
  under the studio's, figure.maxInlined 153 000 → 136 000. A near-rung program now draws the near rung and further,
  [the figure's near program](rendering/renderer-core.md#the-figures-near-program-and-one-light-loop-wp-opcompile2).) WP-AGESKIN2 made room for the old look by
  short literals (eyeShade.js, skinA6.js, faceWrinkles.js: no leading 0) and a short name for smoothstep in the
  wrinkles and the skin's look (`#define smS smoothstep`, render/skinLook.js SMS): ~50 characters under where it was.
  WP-AGESKIN3's creases (~170 characters more: `wkC`, the noise, the fan, the red's share) were paid for by the same short
  name on 43 more of skinSurf's, the eye's and the garments' smoothsteps (those no test or other file quotes): the fragment 87 874 of 88 000 and
  the inlined program 161 741 of shaderCompile.json's 162 000 after integrate-dec24 of 2026-12-30. WP-BODYSCARS (FEAT-462) added 14 for an old body scar's sunken line (skinDetail's scar loop): 87 948 → 87 962, inlined 161 815 → 161 829.
- **A figure over the close rung's budget sees the near program's faded octaves** (WP-OPCOMPILE2): the near program
  (operator/shader.js makeOperatorNearMaterial) writes the noise octaves at or over shaderCompile.json `near.fadeFreq`
  (200 a metre) as their mean, exact past every tier's close reach (faceNear); a figure inside that reach but past the
  tier's closeN nearest is on the near rung and, nearer than ~0.7 of the reach, loses those fine octaves (sub-millimetre
  grain) as well as the close rung's pores. The near program is ~91 k inlined, not the ~70 k aimed at.
- **The near program's surface is still ~60 k of its inlined size** (WP-OPCOMPILE3): under the test's sun and sky the near
  program is 88 827 inlined (test/opCompile2.test.js), not the ~70 k aimed at; under the pasture's own lights 109 951
  (137 513 before WP-OPCOMPILE3, which took the light rig's and the shadows' code from ~45 k to ~20 k of it:
  [the figure's programs by their parts](rendering/renderer-core.md#the-figures-programs-by-their-parts-wp-opcompile3)).
  What is left is what the near rung draws: the surface's ~63 value-noise calls (each ~260 inlined characters: FXC writes
  every one out), the skin (skinSurf ~12 k), the weather (wxSurf ~10 k), the garments, the eyes. Each noise call shared
  between branches that never run together is a few hundred characters with the same pixels; no single cut of that kind
  is large, and `node test/helpers/figurePrograms.mjs pasture` lists them by their share. (WP-OPCOMPILE4: 102 301 under
  the pasture's lights, 81 181 under the test's; its value-noise copies 63 → 39: what the fades left constant folded
  out, the raw noises over the fade as their mean, up to four noises batched in one loop: operator/shader.js FADE_FOLDS,
  vn4, fbm4. Left: the skin (skinSurf ~12 k inlined: its six noises, the face's marks, the brows and lashes), the
  garments (garment.js: five noises, the cloth), the eyes' veins: each further batch or near cut there is in garment.js's
  text; a baked map for the near rung was not taken: the program's cost is its inlined text, not the noise's
  arithmetic, and a texture would be one more sampler of the 16 the light rig's shadows are fitted to, render/textureUnits.js.)
- **The figure's shadow taps are loops on D3D** (WP-OPCOMPILE3): three's five PCF taps, the near cascades' PCSS search and
  filter, the close map's eight reads and the probes' eight corners are loops bounded by a uniform (uLightLoop0, 0) in the
  figure's programs, not written out: the same reads and sums, one copy each for FXC. WP-SHADOWS' first cascades lost the
  tab on a Radeon 780M (every loop then of a constant count, no break or continue round a read: these keep the latter).
  If a GPU misbehaves on the figure's shadows, src/files/rules/shaderCompile.json `figure.shadowLoops` false puts three's
  and the cascades' own text back (the lights' one loop and the cascades' one-read structure stay).
- **The sun lights' block is left out of the figure's programs** (WP-OPCOMPILE3, render/lightLoops.js oneLightLoop): the
  engine's only sun light is the near cascades' shadow-only one (black: its block never lit anything; test/opCompile3.test.js
  holds that no other file makes a sun light). A sun light that gives light would need the block back.
- **The near program follows the rig file's muscles**: it leaves the muscles' bulge out of its vertex stage because
  human.rig.json gives every muscle lod `close` (test/opCompile2.test.js checks it); a muscle given a further lod would
  need it back.
- **A program can still hold the page at its first draw** on ANGLE/D3D11: its completion status says ready, but ANGLE
  compiles another variant of it when drawn with a vertex input layout (an integer attribute read as floats: three's
  skinIndex is Uint16) or draw buffers (the velocity's and the SSR's outputs) its link did not foresee, synchronously
  on the GPU process. Not measured yet: ?shaderStats=1 now names the programs whose first draw a long frame followed
  (render/shaderStats.js stalls); a figure's skinIndex as floats would be the fix if it is the vertex one. (WP-OPCOMPILE3:
  as ANGLE's D3D11 back end is written, a program's pixel shader is linked for its first output alone, so every program
  drawn into the scene's target with the velocity (and the SSR's) outputs is compiled a second time at that first draw,
  the page waiting; for the figure's near program that is about its own compile time, the likely ~30-40 s the lead saw.
  The stall line now names the draw buffers of each first draw ('[draw buffers 0,1,2]'); the engine cannot ask ANGLE for
  that variant in the background, so the cut is the program's size (render/lightLoops.js oneLightLoop and the rest).)
  (WP-OPCOMPILE4: the figure's programs are now drawn with what their link made: their first output alone, their motion
  and material outputs by a small twin each (render/velocity.js velocitySolo), their integer attributes as floats
  (render/drawLayout.js); [never compiled at their first draw](rendering/renderer-core.md#the-figures-programs-never-compiled-at-their-first-draw-wp-opcompile4).
  Every other program drawn into the scene's target still gets its second, small, pixel compile at its first draw (a
  frame's hitch each, not seconds); a large program of another kind would need velocitySolo and a twin too.)
- **A figure's motion twin is per part, and late** (WP-OPCOMPILE4, render/velocity.js velocitySolo, operator/shader.js
  makeOperatorMotion): the SSR's roughness and metalness on a figure are his part's (src/files/rules/shaderCompile.json
  motion.byId), not the pixel's (the wet skin's gloss, the mud's, a metal buckle's wear do not change what the SSR traces
  there), and the normal map's detail none (128). Until a twin's own program is in (a few seconds, in the background) his
  pixels keep the motion of what was drawn under them (the TAA may ghost a moving figure for those seconds). The twin's
  depth is LEQUAL a hair nearer (motion.polygonOffset): its motion may reach a pixel past his silhouette.
  (WP-OPCOMPILE5: its vertex stage is now its own, lighter text, the positions by the same expressions, operator/shader.js
  MOTION_DROPS: a compiler that rounds them otherwise by more than motion.polygonOffset covers would leave a seam of
  missing motion on him; motion.lightVertex false gives the twin his whole vertex stage again.)
- **Every other large lit program is still compiled again at its first draw into the scene's target** (ANGLE on D3D11,
  WP-OPCOMPILE5): its pixel shader linked for its first output alone, compiled again with the velocity's and the SSR's
  outputs when first drawn so, synchronously, the page waiting about as long as its compile (test/opCompile5.test.js lists
  them in a pasture-like scene: a figure's kit's library materials mat:fabric and mat:gunmetal, 110-135 k characters
  under the pasture's lights, the ground's own; the likely ~20 s freeze the lead saw ~60 s in, as those first drew). The
  figure's own programs are drawn solo with a twin (WP-OPCOMPILE4); render/velocity.js autoSoloOf does the same for any
  three standard or physical material over src/files/rules/shaderCompile.json motion.autoSolo.minFragment characters,
  but it is off (`on` false; ?autoSolo=1 for a visit) until the lead has timed it and looked: with it, such a surface's
  SSR reads the material's own roughness and metalness, not its maps', and no normal-map detail; it has one more draw a
  frame; its pixels keep what was drawn under them till its twin is in. A program that discards a pixel of its own or sets
  its own reactivity is never twinned (a twin would write motion where it drew nothing): the PBR library's materials
  (render/pbr.js uPbrCut's cut-out, mat:fabric among them), hair, feathers, a dithered fade keep their second compile.
- **The motion twin does not share the figure's compiled vertex shader**: ANGLE writes each program's vertex HLSL after
  both stages are known (its varyings' packing), so two programs never share D3D's compiled vertex shader, however alike
  their GLSL (WP-OPCOMPILE5; the light twin is the cut instead).
- **The near and far rungs' raw noises over the fade are their mean** (WP-OPCOMPILE4, operator/shader.js FADE_FOLDS'
  means, shaderCompile.json near.rawMeans and far.rawMeans): the nails' tint (near), the rime's break-up, the mouth's
  inside and the eye's inner corner, value noises of the position at 260-2600 cycles a metre that no aF band-limits, were
  drawn there as a pixel's sample of them (a stipple that crawled as he moved); now their mean, as the fade gives every
  other octave there. Not the same pixels; false in the rules puts them back.
- **The wrinkles' variation is the close and near rungs'** (uSkM.z not 1): the far rung keeps the regular, unbroken lines
  (sub-pixel there). **The under-eye lines are the crow's feet's rays** reaching in under the eye, shallower; they do
  not follow the lower lid's curve as concentric arcs. (WP-AGESKIN3)
- **The old crow's feet do not branch** (WP-HAIRSOFT): their rays are fewer, finer, curve apart and each has its own length
  and breaks, but a ray never forks into two; a fork would need a second crease call a pixel, and the figure's program has
  no room for it (87 896 of 88 000 characters, inlined 161 763 of 162 000).
- **Old age's finer skin signs are not drawn** (WP-AGESKIN4): no broken veins (telangiectasia) on the nose and cheeks (only
  their redness, the red map's age share) and the pores do not grow with age (only the crepe is coarser); each would need new
  fragment text and the figure's program has ~58 characters left (87 942 of 88 000). The old shape (headShape.json `aged`) is
  the ICT head's only (its rest, near and far rungs): the sculpted head, the fallback before the ICT head is read, keeps the
  younger shape (`"sculpted": false`). The folds' and marionette lines' grooves are as fine as the ICT mesh (a few mm); the
  sharper crease on them is the wrinkles' shading. The brows' long strays are straight cards, not curling hairs (WP-BROWHAIRS:
  now wiry, curling to a side over their three segments, a coarse arc, not a kinked hair).
- **The age spots are on every skin part alike** (WP-AGESKIN5): small, soft and of uneven depth, but not gathered on the
  sun-exposed temples, forehead, cheekbones and backs of the hands (the face's regions are not read for them), and they are
  one value noise cut by a band, not each its own irregular outline. They go with the pixel's size (none from ~2 m off) at
  every rung, not by the rung itself. Gathering them by region would need the regions' weight in the common skin look
  (more fragment text); the figure's program has 47 characters left (87 953 of 88 000) and its inlined size 64 (161 936 of
  162 000). **75 is a little different from before** (WP-AGESKIN5, the old ramp ending at 90 instead of 75): the skin's
  age at 75 is 0.78 (was 0.85), and what reads that age directly rather than the old ramp (the crepe and the dryness, the
  elbows' and knees' darkening, the oil's loss) is ~8 % less at 75; the crow's feet reach a little less far under the eye at 75.
- **The brows by distance** (WP-BROWHAIRS): the hairs are the close rung's on high and ultra only (medium and lower, and the
  near rung's shared head, keep the painted band, full strength); the faint band under the hairs is one colour mixed in (his
  skin's base colour to the brows'), not the skin under each hair, so on a blotched or flushed patch it is a shade off. Where
  his own brow cards are drawn the band's colour slots (`uFX[8].z`, `uFX[9]`) of his ICT head's material are the faint
  shade, so the Rig's Face tab shows his chosen brow colour on the hairs (browTint) but not on that band while they are drawn.
  WebGPU never painted the band (its hairs alone). The hair count follows the groom's brows' density by a share of a fixed
  prefix (no new roots): an old man's brows are sparser all over, not thinned at the tail first. **The forehead's folds are
  one symmetric profile** (c^sharp with its ridges): lit from above each roll's upper side is lit and its lower side shaded,
  but the crease has no overhanging lip of its own (an asymmetric profile would need fragment text, and the program has ~52
  characters left: 87 948 of 88 000, inlined 161 931 of 162 000). **The vellus hairs** in front of the hairline are the close
  rung's strands (every 20th, so the scalp's strands are 5 % fewer there), on the forehead and temples only (WP-HAIRSPECKS:
  drawn to his skin's colour, taken from his ICT head when his strands are made; a later change of his skin keeps the old
  colour on them until his hair is made again); the cards' and shells' cap past 1.6 m keeps the mask's line (no feathering, no
  widow's peak: up to 9 mm of change at the step).
- **Hair a pixel wide off the skin and the screen's AO** (WP-HAIRSPECKS): GTAO takes its normals from the depth, so a hair a pixel
  wide standing millimetres off the skin reads to it as a deep crease (a dark dash on and round the hair). The brows draw without
  writing the depth (their AO is the skin's under them), and the vellus hairs lie within 0.6 mm of the skin. The scalp's strands
  still write it (they need it among themselves: one opaque draw); their lone hairs in front of the hairline, 0.8-3 mm over the
  skin, can catch a little of it on high and ultra. Sorting the brows' overlapping hairs without the depth is by their order in
  the draw (thin, blended: not seen).
- **The frown's lines and the procerus are one weight for both sides** (WP-FACEFOLDS): the brow lowerer's larger side
  deepens both (the middle's vec4 has no room for two); the forehead's sides, the crow's feet, the folds and the nose's
  lines are each side's own. **At the near rung the folds follow the pose, both sides alike** (the head there is a shared
  still copy, its shapes not his own), and past it only the age's lines show. **The nose's lines are a pattern on the
  skin** (a cosine in a patch either side of the bridge), not the ICT head's geometry folding.
- **A hair card's inside is partly covered again** (WP-HAIRSOFT, `alpha.edge.crisp.soft`; WP-SCALPHAIR2: where the hair is
  blended, below, neither this grain nor the sharpening applies): through alpha to coverage
  the GPU dithers a partial coverage over a fixed pattern, so inside a card (over the hair or the cap behind it, little
  contrast) a faint still grain can show; the faint edge (under alpha 0.1), the cap's hairline and the single strands stay
  sharp, so the hairline's speckle does not come back. A larger `soft` is softer and grainier, a smaller one harder.
- **A figure's hair comes in parts while it loads** (WP-SCALPHAIR): the cap and the cards are made on the page's thread at
  once, the shells (and a long groom's lock cards) in the hair worker or read from the figure cache a moment later, so the
  first frames of an open can show the cap and cards without the shells. human.html's `faceLab.ready` waits for them (at
  most `&readyWait`, 60 s); the Rig and the scenes draw the hair as it comes. The cap's highlights are a fixed share
  (`cap.spec`), not a light's path through the cards over it.
- **The hair cards' sharpened coverage** (hairCards.json `alpha.edge.crisp`): a faint, even area of coverage (strands
  finer than a pixel, the atlas's coarse mips) is drawn wholly or not at all by `mid`, so a fringe far off reads as
  clumps with clean edges rather than a soft haze; the atlas's `mipBoost` keeps most of it in. On WebGPU (no alpha to
  coverage on that path) the still dither stays, on the strands' edges only. (WP-AGESKIN3)
- **The hair blended where no TAA averages it** (WP-SCALPHAIR2, hairCards.json `alpha.blend`): on WebGL2 without the TAA
  writing the velocity (human.html, the Rig, the labs, the game with its TAA off) the hair cards, the cap, the shells and
  the fine strand cards are alpha-blended by their coverage with the depth written, in one pass, in the order of their
  index (the cap first) and of their meshes (cards, then shells, after everything opaque). Where a nearer card's faint
  edge was drawn before a farther card, the farther one is hidden there and the cap (the hair's colour) shows through:
  a slightly thinner look, never the skin. Something opaque drawn after the hair (a renderOrder above 2: the hit zones,
  the anatomy overlays) is hidden behind its faint edges. An object that blends itself is drawn after the hair as before.
  A hair pixel half over the skin marks the skin's SSS mask (high, ultra) by its blended alpha, one or the other. With
  the TAA writing the velocity the edge is the moving dither as before; on WebGPU (no blend there) the still dither.
- **The close rung's strands are short hair's** (WP-HAIRSTRANDS, round 386, hairCards.json `strands`): within 1.6 m (the
  reference view's) short hair on the ICT head is drawn as strands from its guides; a style that hangs (long, a bob, curls, a
  ponytail, the tied styles) keeps its cards, its fine strand cards and its cap there (their hanging guides would need chains
  for strands and ~4 × the triangles). The step from cards to strands at 1.6 m is a switch, not a blend. Off the ICT head
  (the sculpted far head) none. The strands are at least 0.8 pixels wide (`minPx`, so the samples see each one): wider than a real
  hair (~0.07 mm), ~0.5 mm at 0.6 m and wider further out; they are fewer than a real scalp's (up to 7800 against ~100 000), the dark cap
  filling between (WP-HAIRSTRANDS2: the cap drawn as their mass, their colour and sheen, not dark; at 70 the grey is mixed
  evenly into every strand and the cap, not salt and pepper: no strand is wholly white). The cap's uneven edge is a value
  noise on WebGL2 and WebGPU alike, soft only where it is blended (WebGL2's stage); with alpha to coverage or WebGPU's
  still dither it is sharpened to the pixel, uneven but not soft. The skin past the cap (a forehead under a fringe) is darkened only by the strands' shadows, not by a
  cover term (the skin's program is at its size limit). Each strand is a flat ribbon at 45°: seen exactly along it, thinner.
  WP-HAIRLINE: the close hairline is a distance in metres (operator/hairline.js), the built-in line's height over it divided by
  its slope (not the true distance on the skin; at the temples' steep corner within ~10 %), a painted zone's own only through its
  grow's ±8 mm ramp; on the blended stage it fades to the skin over ~12 mm, with alpha to coverage or WebGPU's still dither it
  is sharpened into streaks along the comb (and, past ~1 m where a streak is under 1.5 pixels, into an uneven crisp line: no
  soft fade there). The temple corners recede by age only at the close rung (the cards' and the shells' cap at 1.6 m and
  further keep the mask's line: up to 6 mm of change at the step). The strands lie on the skin's radius by direction (64 × 32
  bins, its error at each root taken off), within ~0.5 mm of the cap along a strand; the guides, the short cards and the
  shells still lie on the skull field (several mm over the skin at the temples).
- **The old look's lip lines and paler, drier lips are the close rung's** (sim/lipCracks.js: the lips' texture is drawn
  at the skin's close rung only); further off an old mouth is thinner and its corners down, not lined. (WP-AGESKIN2)
- **The thin skin of old age is a tint, not more light through it**: the temples, under the eyes and the backs of the
  hands go paler and bluish (skinLook.json old.thin); the subsurface's own amount (sSSS) is a 0..1 mix and is not raised
  there. (WP-AGESKIN2)
- **The old face's shape is built at rest**: the jowls, the folds, the eye bags and the softer jaw are the ICT head's
  region moves (headShape.json sag) and the face sliders, not expression-driven; they do not deepen as he smiles (the
  folds' relief does). (WP-AGESKIN2)
- **A saved body with its own skin age is not re-aged** (sim/ageLook.js `bodyAtAge`): `setLooks` with an older age
  reshapes the body (FEAT-468), but a body that carries its own skin age is taken as aged already, so changing only the
  looks' age of such a person leaves his shape as saved. (WP-AGESKIN, WP-PEOPLEREAL)
- **The aged face is a different face to the ICT head's build**: an old person's head is built from his aged sliders,
  so a cache of built heads keyed by the face holds one per age step the sliders take. (WP-AGESKIN)
- **The brows thin through the groom's density** (sim/groom.js); MakeHuman's brow cards are not thinned. (WP-AGESKIN)
- **The skin's regions and oil are the operator figure's**: the far stand-in (its own lite material) and the crowd's
  impostors keep one specular and roughness. (WP-AGESKIN)
- **The old skin's crêpe is the close rung's, with skinShade 3 and the detail map loaded** (WP-AGEING, FEAT-500): further away,
  and on medium and lower, only skinDetail's procedural crepe shows. Its creases lie along each of the map's three projection
  planes (finer up and down than across: on the face and neck mostly level), not along the skin's own tension lines (Langer's
  lines). On the body it is on every bare part alike (the arms, the legs), not only the backs of the hands. The figure's
  fragment after it: 98 201 of 99 200 characters, inlined 166 888 of 168 000 (with WP-OPCOMPILE and WP-OPCOMPILE2 after
  WP-MAINMERGE: 98 673 of 98 900, inlined 138 435 of 141 000). The detail map is the close program's only: neither the near
  nor the far program has it (render/shaderPatch.js notNear, notFar).
- **The old sagging is the ICT head's only** (WP-AGEING, headShape.json `ageSag`, `"sculpted": false` as `aged`): the sculpted
  head (the fallback before the ICT head is read) keeps it out. The hood is a pull of the skin, not a fold that rests on the
  lashes; the lids' own blink and squint shapes are as built for the young lid, added on top.

## Animal tack (FEAT-461)

- **The hands do not close on the line**: the lead and each rein are pinned to the hand's grip point (the wrist and
  `hand.posed.grip` m on along the forearm), not held by posed fingers; the handler's walk clip swings his arm as it
  would empty-handed, and the rider's clip does not answer a pull on the reins (nor the horse). (WP-TACKREINS)
- **The rider's and the handler's posed hands at the close rung only** (`hand.posed.rung`); further off, and for the old
  plain guards and the far crowd's stand-ins, the reins go to the fixed point above the withers and a lead to the
  rules' hand estimate. (WP-TACKREINS, detail by distance)
- **A placed dog's handler and post**: a Dog with a leash and no squad is taken by the nearest man of its side among
  the simulation's men (`world.enemies`), never by you; at its first look with no one near it is tied to another
  creature's tie post or one in `world.tiePosts`, not to a fence, a hitching rail or a tree. (WP-TACKREINS)
- **The lines' body proxy is coarse**: a lead or the reins drape over a few capsules (a dog's back and neck; a horse's
  barrel, neck and face), not the hide itself: over the withers, the chest's sides or a thick coat they lie a few cm
  off or into it, and the head is left out (a rein can pass through the jaw or the cheek when pulled across it). The
  capsules follow the posed bones only where the renderer has drawn the animal; elsewhere they are at its rest pose.
  The lines do not touch other animals, the rider's legs or the saddle. (WP-TACK3)
- **The hanging lead and the resting reins are rigid**: drawn as part of the object on the neck, they do not swing.
  (WP-TACK)
- **Dogs, horses, cattle, goats and elephants wear tack**: there is no donkey, mule or camel species in the engine (a
  📦 camel is an imported mesh fitted to another species' rig, and fitted beasts wear no tack), so they have none; one
  added as a hoofed species gets the horse's by a kind entry and `node scripts/measureTackFit.mjs`. The elephant wears
  only its howdah (no collar, bridle or reins: a mahout steers it with his feet). (WP-TACK, WP-TACK3)
- **Cattle are not ridden**: their saddle is a pack saddle for their bags (the riding seat and the rider's pose are the
  horse figure's alone); a goat wears no saddle, only its saddlebags. (WP-TACK3)
- **A fitted species' tack is the horse's reshaped**: each vertex is moved by the species' measures (its spine chain and
  16 × 5 cross-sections a link), so the bridle's noseband on a broad bovine muzzle, the stirrup irons and the buckles
  bend a little, and a piece crossing from one link of the chain to the next (the cheekpieces at the poll) may kink
  slightly; the fit is measured on the species' default coat's figure (a goat buck's variant wears the doe's fit).
  (WP-TACK3)
- **A beast's lead has no object of its own**: it is drawn only as a line (within `lines.sim.within` m of the eye);
  further off, or with nobody holding it and no line, nothing hangs from the collar's ring. (WP-TACK3)
- **A horse cloth's legs and rider** (FEAT-465, WP-TACK2): the simulated barding or caparison collides with the
  horse's barrel, neck and upper legs (capsules), not its lower legs, its tail or its rider's legs; baked (near, far)
  it is skinned to the body's bones and a striding foreleg or the rider's boot can pass through its front or sides.
- **A horse cloth's head**: the caparison stops behind the ears; there is no cloth hood with eye holes, no crinet
  armour or chanfron. (WP-TACK2)
- **The knight's lance and shield** are still the old barding variant's mesh on the horse's frame (render/beasts.js
  `knightArms`), not kit objects. (WP-TACK2)
- **One sheet, two sides**: the cloth is a single surface drawn both sides (no thickness at its hem); its heraldry is a
  repeated tile, one device a tile, not a coat of arms placed on each flank. (WP-TACK2)
- **A dog's blanket and coat, a horse's blanket, harness, pack and pouches are still not drawn** (data only, as before);
  only the dog's harness and the horse's saddlebags are objects. (WP-TACK)
- **The 📦 Objects stage does not show the tack** on a creature's preview; it is worn once placed. (WP-TACK)
- **A rigged creature body** (a fitted beast from a photo, `meshId`) wears no tack: its bones are not the horse
  figure's. (WP-TACK)

## An animal tied to a person (FEAT-481)

- **The leash is held at the hand's grip point**: the contact hook (kind `leash`) closes the fist and draws the arm out
  towards the collar at the close rungs; the walk clip is not changed by the pull (no lean back, no step against it),
  and further off the lead hangs from the rules' hand estimate. (WP-LEASH, detail by distance)
- **The lead is drawn near the eye only**: within the line simulation's reach (animalTack.json `lines.sim`, 40 m);
  beyond it a dog's hanging-lead object is shown to its own distance (`lod.far.leash`, 30 m), so from 30 to 40 m the
  line, past 40 m no lead at all; another creature's lead (a cat's, a goat's) has no object, only the line. (WP-LEASH)
- **A lead is kept by pulling the animal, never the person**: past the lead's length the animal is pulled along; a
  strong dog does not tow its owner, and the lead does not snag on posts or trees between them (it hangs through
  them). (WP-LEASH)
- **Another creature's collar point is estimated**: a cat's or a goat's lead is clipped at a point by its species'
  shoulder height (animalLink.json `line`), not on a collar object (only dogs wear tack). (WP-LEASH)
- **The city's dogs are with their near walkers only**: a dog walker beyond the near people (the crowd's rungs) is
  drawn without his dog; it appears at his side as he becomes one of the near ones, and goes when he leaves them.
  A walker caught by a flight from danger mid-way keeps his dog only if he set off from the walk. (WP-LEASH)
- **Called by code only**: `callAnimal` brings a free dog to heel; no key, voice command or story action calls it yet.
  (WP-LEASH)

## An animal as a group's vehicle (FEAT-480)

- **No getting on or off**: the riders are on their seats from the start (seated as the world is made); there is no
  ladder, no kneeling elephant and no climb up its side, and a rider leaves it only by falling, killed. (WP-ANIMALRIDE)
- **The route's waits and posts are not kept by the animals**: they ride the route's points without stopping; the men
  on foot keep them. A route's order (back and forth, one way) is ridden as a loop. (WP-ANIMALRIDE)
- **The seats follow the body bone, the riders do not lean**: each rider is put on his seat's posed place each step,
  turned with the elephant's heading only, not with its body's roll or pitch; at the close rung there is no balancing
  of his upper body to its sway. The pose is the one last drawn (a frame behind). (WP-ANIMALRIDE)
- **The mahout's legs and the ears**: his feet are placed behind the ears by numbers (src/files/rules/animalRide.json
  `astride`), not fitted to the neck, and the ears' flaps can pass through his shins. (WP-ANIMALRIDE)
- **The Groups editor's preview** (its stage) shows the members on foot, not on the animal; the ride is seen placed in
  a scene. (WP-ANIMALRIDE)
- **Only the elephant has a howdah**: the horse rides one man in its saddle; a camel, a donkey or a cart's horse are
  not offered, and an elephant carries the howdah's seven only. (WP-ANIMALRIDE)
- **The animals do not take a city's streets**: they go straight from point to point of the route, not along the
  roads or round buildings (the made city's crowds and parks do not use them yet). (WP-ANIMALRIDE)

## Detail baked into the rungs (FEAT-464)

- **No cage mesh**: the bake's rays start a fixed share of the object's size out from the rung (lodBake.json
  `bake.cageOffset`) and fall back to the nearest point of the full mesh; detail deeper than `rayDistance` or a rung far
  off the full mesh (a dropped part) is lost or smeared. (WP-LODBAKE)
- **The colour from the script is the region's colour**: `scripts/optimizeModels.mjs` (node) decodes no images, so a
  full mesh's image maps are not in the baked colour (its region colours and vertex colours are). (WP-LODBAKE)
- **The Objects editor does not bake**: a ladder made or made again there has no baked maps (its old ones are dropped)
  until `node scripts/optimizeModels.mjs --bake --only <id>` runs. (WP-LODBAKE)
- **A billboard's card is baked from one direction** (its card's normal); its back shows the same. (WP-LODBAKE)
- **A ladder with a locked level** (made by hand or imported) is not baked again by `--bake`. (WP-LODBAKE)
- **The vehicles' lighter rungs** (render/objectFiles.js) draw their baked maps on a clone of the material, which the
  vehicle's paint tint does not reach. (WP-LODBAKE)
- **The walls' parallax on WebGPU** ignores the hex tiling's offset; the crypt's procedural stone
  (render/patterns.js) fades its parallax by distance on WebGL only (its patch is not ported). (WP-LODBAKE)
- **The worn edges' relief in the bake** is laid along the strip's frame, an estimate of the full mesh's. (WP-LODBAKE)
- **The bake takes time**: 20–40 s an object in node; the library's ladders are baked by `--bake`, not on load.
  (WP-LODBAKE)

## Parks in the made city (FEAT-479)

- **The Park city's buildings are made as it opens**: its 59 building sets the library has not got are not written
  (written they were 382 files, 9.3 MB, nearly doubling the city building files and their meshes past
  test/cityFiles.test.js's budget), so the page makes them in memory before its first build (models/cityFiles.js
  loadCityFiles; a few seconds more to open, again in the worker that builds it ahead). Written by `node
  tools/authoring/makeCity.mjs buildings` only if it is made one of CITY_SCENES. (WP-PARKS2) test/sceneFiles.test.js builds
  every scene file as the page does, its city buildings' files read first (loadCityFiles: the Park city's sets made in
  memory, some 10 s more), rather than a marker on the scene: the test then checks what the page builds. (WP-PARKS3)
- **A library object stands as the missing sign while its entry is not known**: the page now reads the entries a scene
  names before it builds it (objects/sceneEntries.js), but one placed later from a browser's own library that has
  not read them (an object only in another browser) still stands as the magenta and black cube until it is in the
  library. (WP-PARKS2)
- **A library object whose mesh could not be read shows its bare voxels until the scene is built again**
  (render/statue.js): it does not try again when its files come later (a dev server that was down, a file not in the
  project). The entries read ahead for a scene now find their files (objects/modelStore.js files, WP-PARKS3). (WP-PARKS3)
- **The ground under a park's shrubs is litter where they are thick**: the forest floor (render/forestFloor.js
  canopyOf) counts every leaf voxel over a column, a shrub's hidden ones too, so under a dense shrub the turf is drawn
  as leaf litter in ragged patches, as under a tree's crown. (WP-PARKS4)
- **The ground carried past the box's sides is the edge columns' alone** (render/worldSurface.js setLandAround): what
  stands at the edge (a wall, a building) is not carried on, and two areas side by side each carry their ground to
  their own side only; a place whose land round it is not its own ground (open water, `view.around`) is closed as
  before. (WP-PARKS4)
- **The parks' detail is the ground's metre**: the walks, the track, the pond and the pitches are painted on the city's
  terrain at its 1 m cell, so a curve or an ellipse is stepped and a pitch has no white lines; the pond is a metre down,
  filled as the terrain's water fills. (WP-PARKS1)
- **The people's play is a ring**: players run a ring round a pitch's middle (no ball, no teams, no game), children
  stand about at the playground (not on the swings), nobody rows on the lake (the dog walkers came with WP-LEASH: [an animal tied to a
  person](#an-animal-tied-to-a-person-feat-481)). The café's tables are not sat at. (WP-PARKS1)
- **An OpenStreetMap park's layout is a rectangle inside its outline**: an L-shaped or long thin park gets its layout
  on its largest middle rectangle (none when thinner than 12 m), only its planting over the rest; its own paths and
  ponds from the map are not read. (WP-PARKS1)
- **Older cities keep their old parks**: a city baked before (the region's) keeps its two crossing paths, benches and
  random trees until it is baked again; its people use them as before. (WP-PARKS1)

## Street kit (FEAT-412)

- **The fire crew's hose and water are simple** (WP-RESCUEGEAR; world/life/fireCrew.js, src/files/rules/rescueGear.json):
  one hose an engine, from the hydrant's side outlet straight to the nozzle (no supply line from the hydrant to the
  engine's pump, no dividing breeching, no second line); while it is being walked out it is its plain path, and only
  once charged, near the focus, a line of the line simulation (it does not stiffen nor kink with the pressure; it
  lies on the ground and is pushed by bodies, not by cars, and goes through walls). The water is aimed at the
  danger's point, not at what burns; the world's fire is put out by a douse there every `water.every` s
  (`sim.douse`, radius `water.radius`) and its torches (a riot's car or bin) at the knock-down, the drops drawn only
  near the eye. From the engine's own tank the water lasts `water.tank` / `water.flow` s; if that is under
  `water.knockDown` the fire is left burning (no second engine, no refill: 'tankEmpty'). A riot's burnt car keeps its
  mark (`car.burning`). (WP-STREETKIT, WP-RESCUEGEAR)
- **A driver reads the road's limit, not the sign he passed**: every road has its own limit and a sign stands wherever
  it changes, so the two agree; a road whose limit changes along it is not possible. (WP-STREETKIT)
- **The signs stand on the city's own streets only**: the terrain's drawn roads (the editor's road tools) have a
  speed limit (Speed limit in Routes in this terrain) that their traffic keeps to, but no sign is stood along them.
  (WP-STREETKIT)
- **Hydrants and signs are drawn, not bodies**: a car or a person goes through them; nothing knocks one over. (WP-STREETKIT)

## Hair zones (FEAT-417 to FEAT-422)

Where hair grows, painted: [hair zones](people/hair-zones.md). The skin's painted beard under the shells and the
creatures' zones have their own lines under [People](#people).

- **The far rungs draw formulas, not the painted zones**: the painted rung's skin hairline (render/tslFigure.js, past the
  shells' reach) and the skin's painted beard under the shells (operator/garment.js `beardM`) keep their formulas
  (the fragment budget), so a receding hairline or a shaved cheek shows only where the strands, cards and shells are
  drawn. (WP-HAIRZONE2B, 694)
- **The sculpted head grows a painted face zone as shells only**: it has no beard cards, so a goatee on it is a shell
  patch. (WP-HAIRZONE2A)
- **A painted hairline regrows every scalp guide** (a new seed): the guides edited by hand are found again by their roots
  (12 mm), and those on skin painted bare are dropped. (WP-HAIRZONE1)
- **The hair regrows when a stroke ends, not during it** in the Rig (the strands take 95–160 ms to build); on an
  object at most every `objectHair.json redrawMs`. (WP-HAIRZONE3, WP-HAIRZONE6)
- **The Rig's overlay on a body zone** follows each point's nearest bone (a preview, not skinned by weights): a point
  between two bones follows one. (WP-HAIRZONE3)
- **On a library object no brush ring and no tinted mask are shown while painting**: the brush's size is the slider's,
  and the stroke is seen as the hair it grows. (WP-HAIRZONE6)
- **Body hair painted where his region's amount is 0** (a woman's chest, a boy's) shows nothing: the chart is × the
  region's amount by sex, age and growth (`sim/bodyHair.js bodyHairAmounts`). (WP-HAIRZONE4)
- **The trunk's side strip** (|z| < 3 cm) blends the chest's and the back's amounts by the old formulas' blend, so a man
  whose chest and back amounts differ has the strip a little off. (WP-HAIRZONE4)
- **One body-hair colour**: the paint takes the head hair's colour × `look.dark` (or the looks' override); a body zone's
  own colour is not drawn by the skin's shader. (WP-HAIRZONE4)
- **A figure's own body-hair chart is baked on the page's thread** (a few tens of ms when his body zones change; no
  worker). (WP-HAIRZONE4)
- **The body hair cards' wet is by four groups** (trunk, arms, legs, hands), not left and right: a wet left forearm wets
  the right's cards too (one vec4 uniform). (WP-HAIRCOLD)
- **The cold lifts a whole body hair about its root** by the mean tilt (its own jitter kept on top), and the cold's fuzz
  in the sheen is WebGL only (the WebGPU skin has no sheen). The head hair, the beard and the brows are not raised by
  the cold. (WP-HAIRCOLD)

## The moustache a groom of its own (FEAT-513, WP-MOUSTACHE)

What it is: [the moustache a groom of its own](people/hair-and-faces.md#the-moustache-a-groom-of-its-own-wp-moustache).

- **The lips are kept clear by their front, not their shape**: a moustache point over the lips' height is held 1.2 mm in
  front of the most forward lip vertex of its 2.5 mm column and both neighbours (`hairStyles.json moustache.guard`), so a
  hair over a pursed or smiling mouth may stand a little further off the lip than a strand lying on it would. The first
  3 mm of each hair (`guard.skip`) are not held (they leave the skin above the lips).
- **The teeth and the open mouth are kept out by the lips' front**: the guard has no teeth of its own; it holds the hair in
  front of the lips, the teeth being behind them. A tongue put out past the lips is not a collider.
- **A full beard without a moustache style keeps its upper lip hair in the beard's guides** (as before): pick a moustache
  style (Plain is the old short one) to groom the moustache apart.
- **A hanging moustache (or any moustache style that hangs over the lips) draws the whole beard in 8 steps a card** (the
  merged geometry has one step count: `face.long.segs`), as a beard with a guide edited does: about 2.2 × the beard's
  vertices on the close rungs, the same draws.
- **The painted far look of a moustache with a beard is the beard's**: the shells and the skin's paint far off are the
  beard region's (8 cm at most); a moustache alone paints its own zone. The far-face bake does not read the cards (as the
  beard's).
- **A Fu Manchu's tails swing on the beard's locks** (5 across the chin, binned by x): a tail and a long beard at the same x
  share a lock. A waxed handlebar does not swing (stiff on the upper lip's skin).
- **The sculpted head** (never drawn, the hair's scaffold) has no moustache guides.

**Left (FEAT-513)**: the lead's close-up shots of each style (WebGL and WebGPU); a crowd's moustache styles are drawn as their
beard's by the tier (no class of their own).

## Models from files (FEAT-200, WP-MODELFILES)

- **A parameter set no scene used has no baked file, and the editor cannot bake one**: the catacombs' (or any model
  read from generated files) builder is no longer code, so another set of the parameters that shape it lays nothing;
  the object's Parameters say *needs a bake* with the command (`node tools/authoring/primFiles.mjs <model>`), which
  runs the old builder from git for the sets the saved scenes place, from a shell. A file-driven builder (data and a
  generic builder) would lift this; for the catacombs' seeded grid it is a later stage. (WP-MODELFILES)
- **A land with settings no file was made for lays nothing** (WP-MODELFILES7, the lands as land files): the island,
  the camp island, a beach, the coasts and the dragon isle's windows are a land file per parameter set and voxel size;
  a new set (another size, another seed) needs `node tools/authoring/landFiles.mjs <model>` run from a shell (the
  editor cannot bake one; its file line says so). The seed is one of the parameters: a land's rng is baked for each
  seed a scene uses, not for any seed. A world built at another voxel size (Graphics › voxel scale) takes the file made
  at the nearest size: its cells that size, voxelized at the world's (blockier ground when finer). (WP-MODELFILES7)
- **The land files are float64 for the levels and the beach's fades** (so a land laid from its file is its generator's
  to the bit): 1.8 MB for the 26 files (the dunes' beach 360 KB, the shakeSea beach 230 KB, the carrier's camp island
  170 KB, an island 50–130 KB, a coast or a window of the dragon isle 1–25 KB), each read only with the scene that
  places it. (WP-MODELFILES7)
- **A model file's hooks are a fixed set** (portalsTo, points, units, with, record: models/fileModel.js): a behaviour
  none of them describes still needs a hook added there (generic, for any model), not a model's own code. (WP-MODELFILES)
- **A label that lists options is written out in its file**: the sitter's "Expressions in turn (calm, strain, …)" names
  the expressions as they were when it became a file (src/files/rules/faceLife.json); the code built that label from the
  table, so an expression added there is offered but missing from the label until the file is edited. A template over a list (`${list}`) would lift this. (WP-MODELFILES4B)
- **A city's streets are slower to lay from their file**: public/library/models/cityStreets.json works out its sums for
  every edge, crossing and lamp of the layout (some 1400 shapes): 25–50 ms a city where the code took under 1 ms. A city is
  laid once as its scene opens. (WP-MODELFILES6B)
- **A model's build keeps a few makers of code** (models/recordModel.js): the group's reading of its definition
  (`expandGroup`, shared with crews and the Story), an imported model's test functions over its library entry's cells
  (`importedBuild`), a library object's solid as boxes (`solidBoxes`) and the car's body (`carBuild`). Their reasons are in
  [code to files](../plans/history/code-to-files.md#inventory-of-srcmodels-2026-12-30-wp-modelfiles). (WP-MODELFILES4B)

## The showcase audit (FEAT-482, WP-SCENEAUDIT)

- **A ring repeat has no inputs in the Rig workbench** (FEAT-485, WP-AUDITPORT2): the layout format's ring (rig/rigLayout.js
  `{ ring: { r, count | spacing, from, span, gap, face } }`, the drone camp's HESCO bastions) is kept as it is when a
  layout is edited, but the Layout section's repeat row edits a linear repeat only: a ring is changed in its file's
  JSON. A ring's copies all lie in its frame's x-z plane (about y). (WP-AUDITPORT2)
- **The camp page lays only the camp file's ring** (camp.html, FEAT-485): its tents are its scene file's placements of
  library objects (bigger and placed for the operator's walk, not the world camp's), its desk, chair and sandbags boxes
  with hand-made materials (FEAT-492); the camp file's kit (tents, desk, pads, mast, jammers, floodlights, sandbags) is
  laid off there (`kit: false`). The page draws each ring piece on the ground at the file's x, z and turn (the file's
  height, the piece's middle, not read). (WP-AUDITPORT2)
- ~~**A variant opens its base at one place and adds nothing**~~ (WP-SCENEAUDIT): a world on another (`base` and `patch`,
  files/scenePatch.js) adds, takes away and changes places, objects and settings; the intro, heliBattle and the region
  are such now, no copies ([FEAT-493](../plans/PLAN.md#feat-493), WP-VARIANTPLACES).
- **A world on another's array edits go by position** (files/scenePatch.js `$seq`, FEAT-493): its patch keeps, drops
  and patches its base's items by their place in the list (a place's objects, a city's parking spaces), not by an id.
  An object added to or taken from such a list in the base (the Fantasy world's village, the carrier's deck, the Port
  city's two cities) moves what the variant's edits there land on: after such a change to a base, save each world on it
  again from its scene as it was (open it before the base changes, Save after; or `node scripts/scenes.mjs vary <id>
  <base>` on its whole copy). A key of an object (a place, a setting) is by name and does not move. `scenes.mjs check`
  says when a patch no longer applies (a `$from` whose place is gone), not when an edit landed on another object.
  (WP-VARIANTPLACES)
- **tools/authoring/makeRegion.mjs writes the region whole** (FEAT-493): its run makes the region a copy again;
  `node scripts/scenes.mjs vary region portCity` after it makes it a world on the Port city again. (WP-VARIANTPLACES)
- **A tree's branching and the climbing rock's distance field are no file shape**: a recursive growth from a seed and a
  signed distance field with its holds found from it stay generators (the user's decision of 2026-12-19 too); what can
  be files is their parameter lists and numbers ([FEAT-490](../plans/PLAN.md#feat-490)). (WP-SCENEAUDIT)
- **The kept generators' numbers are named by the code, not by meaning** (src/files/rules/trees.json, climbRock.json,
  terrain.json's step sections): moved mechanically so every value stays the same, each key is the variable, call or field
  the number is bound to, a list in the code's order; numbers that go together (a loop's count and the count it divides
  by, a start hold's height on either side) are separate entries, so changing one alone breaks the pair. The tables
  (kinds, grades, surfaces, mixes, forests, the scatter's numbers) are named by meaning. (WP-AUDITPORT4)
- **The audit counts placements, not what they expand into**: a scene's objects are read from its file; what the
  build adds from them (a vegetation patch's trees, a setup's pieces, a city's streets and lamps from its layout, a
  group's members) is counted as the placement that makes it ([the showcase audit](files/showcase-audit.md)). (WP-SCENEAUDIT)
- **The Port city's coast object lays no ground** (public/library/models/portLand.json, FEAT-488): its places' ground is
  their baked terrains, so a coast object placed from the palette (or a baked place unbaked, coastBake.js
  `unbakeCoastZone`) is the sea and the ramp only; the voxel coast is the authoring tool's (tools/authoring/lands/portCoast.js
  `coastLand`, which makePortFiles.mjs terrain puts in while it bakes). A new coast place starts from a terrain instead. (WP-AUDITPORT3)
- **The land drawn round the Port city is a 1 m grid** (public/library/lands/portCoast.land.json, heights in 1 cm steps,
  bilinear between its points): on its whole metres it is the coast's function to the centimetre; between them an
  upright step of the function (the quay's wall, the bank where a place's box ends, the river's channel) is a slope
  over the metre (0.13 % of points off the grid more than 10 cm out, the most 16 m at the quay's wall). The archipelago
  draws it as a polar mesh whose rings are metres apart there, and the places stand on their own terrains and the
  patches over them (coastBake.js `coastLandPatches`), so it is not seen. (WP-AUDITPORT3)

## The place drawings as library parts (FEAT-491, WP-PLACEPARTS1)

- **The church's parts are made for its one drawing**: buildings/parts/church/* hold what render/church.js drew for the
  spec in buildings/church's point `drawing` (the church has no parameters). A change to that spec (its windows,
  vaults, beams) needs `node tools/authoring/makeChurchParts.mjs` again; the maker builds the old drawing from git at
  its REV (scripts/creatureFigures/lib.mjs oldModule, as WP-L's render files), so a new kind of detail is added to a
  copy of that code first. The painting of the glass and the sun through it still follow the spec (render/church.js
  windowLayout). (WP-PLACEPARTS1)
- **Within the model pipeline's quantisation**: the parts are optimised with their triangles in order (0.3 mm, 0.4°
  from the code's at most), not to the bit; their normals are the drawing's own, not creased, so the Objects module
  shows them as drawn until it welds and creases them on an edit. They have no detail ladder: the church is drawn
  whole as before (its parts hide with their voxels). (WP-PLACEPARTS1)
- **The castle's court and hall: a file a parameter set**: their shapes follow their model's numbers, so
  buildings/parts/castle/ holds a file for each set the scenes place and the models' defaults (render/placeParts.js
  `placePartsId`). A placement with other numbers (the editor's slider moved, a new scene) has no file till
  `node tools/authoring/makeCastleParts.mjs` runs: it draws the jets, the bridge's motion and the hollows only (the
  court's masonry shows as its voxels, the hall's furniture as nothing) and warns. (WP-PLACEPARTS2)
- **The court's look no longer follows its owner**: the old drawing seeded the stones' tints, the blocks' lengths and the
  lilies by the placement's owner (its index in the scene); the file keeps the look of the first scene that placed the
  set (the Fantasy world's castle: owner 4; the defaults: 0) for every owner since. The hall's carried things are the
  shapes the first servant took (the old code made each dish's roast anew). (WP-PLACEPARTS2)
- **A village house is a file a kind, not a house a seed**: the houses vary by kind (sizes, storeys, ground floor,
  roof, plaster, jetty, seed: src/files/rules/villageHouses.json), and each kind is one file (buildings/village/*,
  buildings/stone-house, buildings/cottage) whose seeded shutters, tiles and moss are fixed in it; two houses of one
  kind in a scene are the same house (turned as placed). A new kind is a line in villageHouses.json and
  `node tools/authoring/makeVillageHouses.mjs <id>`, which builds it with the old generator read from git (its REV;
  the plan and kit today's): a new kind of detail goes into a copy of that code first. (WP-PLACEPARTS3)
- **The houses' drawn normals are creased, not the code's**: the file's drawing creases each part's triangles at 36°
  (render/villageKit.js partsFromDrawing; test/placeParts3.test.js holds every corner to the old triangles creased so),
  which differs from the code's own shading since FEAT-200 HI, measured over the nine houses: the round things it
  shaded smooth show their facets, each no further off than the old normal was off its own face (the downpipes 22.5°,
  the hinge pins 30°, the thatch's 4- and 5-sided spars 45°, the ridge roll 18°, the gutter 9°); the hard edges it
  smoothed over now show hard (three's LatheGeometry rounds a chimney pot's flat rim into its walls, up to 83° off the
  rim's face; the thatch's grid did the same over its eaves' lip, up to 81°): drawn flat, as the shape is; and the
  lumps it drew flat-shaded (the flower boxes' leaves and petals, the straw mattress) are smooth, up to 27°. The
  positions, tints and order are the code's. The houses' files store a welded, creased mesh for their voxels too, so
  keeping the code's own normals (objects/glb.js crease `'kept'`, as the church's parts) would need a second mesh in
  each file. (WP-PLACEPARTS3)
- **The office's fittings are a file a parameter set**: buildings/parts/office/ holds one for each set of the office
  block's finishes record the scenes place (the office movie's, the same as the defaults'). An office with other
  numbers has no fittings till `node tools/authoring/makeOfficeParts.mjs` runs: it draws its tiles and the roof plant
  only and warns. (WP-PLACEPARTS4)
- **The camp's kit is one file of pieces about their own origins**: its fourteen pieces overlap in the file (a
  monitor's housing inside the chair's seat), so its picture shows a heap; a rig of pivots to lay them side by side
  would make it a rigged object to the editors. A new camp shape (a fourth whip, another chair) is a piece in a copy of
  render/campPower.js at its REV first, then the maker. (WP-PLACEPARTS4)
- **The docks are a file a parameter set, their look the first scene's**: buildings/parts/docks/ holds one for each
  set of the quay's level, the berth and the seed the scenes place (the Fantasy world's, the same as the defaults'),
  with the look the old drawing gave its owner there (owner 1: render/villageDrawing.js seeds by the owner); another
  set has no drawing till `node tools/authoring/makeDocksParts.mjs` runs (its voxels show) and warns. (WP-PLACEPARTS5)
- **The docks asked for with their hull draw it after the rest**: `slipHull` not false (the model always passes false:
  the yard draws her) puts the hull on the stocks after the file's parts, its tints from a fresh seed, where the old code
  drew it among them (so its tints, and those of what came after it, differed). The hull stays code: it is framed and
  planked as the yard gets on, and its ribbands', planks' and shores' tints follow how many frames are up. (WP-PLACEPARTS5)
- **The frigate's hull is a file a seed for its look**: ships/parts/frigate/ holds a hull-<key> for each seed the scenes
  place (1, 2, 3, 5: the carvings' lumps and every part's tint); a frigate of another seed is drawn with the default
  seed's look till `node tools/authoring/makeFrigateParts.mjs` runs, and warns. Her hull draws nothing till its files
  are read (her voxels hidden meanwhile; the scene waits: render/props.js `filesReady`). (WP-PLACEPARTS6)
- **The frigate's hawse holes drawn as discs**: the old drawing took their two indexed discs' 16 points as unindexed
  triangles (five stray triangles each, and every later shipPitch triangle a point out); the files hold their
  triangles, so the holes are dark discs and the pitch after them in its place. (WP-PLACEPARTS6)
- **The frigate's blocks are one shape**: the old drawing made each frigate's rigging block a lump of `Math.random`'s
  (a little different in every frigate, every load); ships/parts/frigate/rig-kit holds one (drawn on sim/rng.js
  `seedRandom(1)`), the same in every frigate. Her rig draws no spars till its files are read (built bare, its
  materials made, fitted with her other files: the scene waits, render/props.js `filesReady`). (WP-PLACEPARTS8)

## The page stages (FEAT-492, WP-PAGESCENES)

- **A page stage is not an example scene**: creatures.html's and the clouds page's stages are files of their own
  (public/library/stages/*.stage.json, format `fireSim.pageStage`), not projects in public/examples/scenes/: an example
  there is listed in the editor's Open dialog and the showcase, and opening a page scene switches the editor to a mode
  of its own (rig, camp) that these labs do not have. Their `sim` part is a scene file's world, weather and objects.
  (WP-PAGESCENES)
- **The stages' planes and blocks are a colour and a roughness, not a library material**: a library material
  (render/materials.js `mat`) carries the world's weather patch, which would change the labs' look; render/pageStage.js
  makes a plain surface from the file's numbers, as the pages did. (WP-PAGESCENES)
- **The clouds page's weather to light is its own**: how the hour and the moon light the sky is the world view's rule
  (render/skyLight.js, src/files/rules/skyLight.json: the sun's, the moon's and the night sky's strength, the clouds'
  light, the sky's light by day; WP-PAGESCENES2), but the page has no world: its grey and storm from the rain, fog and
  lightning, its fog, its sky's light by night (light.night in its stage file) and its exposure are the page's, as
  before (the view's come from the scene's weather, ai/perception.js's night and render/nightLight.js). In an eclipse
  the page now lights as the view does (the sun cut to what passes the moon, the moon dimmed in the Earth's shadow),
  and with the sun just under the horizon (-2° to about -1.9°) the clouds keep the night sky's floor; its old copy did
  neither. (WP-PAGESCENES2)
- **The camp page's desk, monitors, chair and sandbags are the library's materials**: buildings/parts/camp/desk,
  desk-monitor, desk-chair and sandbag (tools/authoring/makeCampDesk.mjs) carry the material library's painted metal
  and canvas (render/materials.js) in the old colours and roughness, so they take its wandering colour and the
  weather patch as the tents beside them do; the page's jammer masts and a drone drawn before its file is read are the
  same painted metal (render/materials.js `mat`), still shapes in code (a mast a cylinder, a drone a box): the drones'
  sim (vendor/drones) places them per jammer and drone. (WP-PAGESCENES2)
- **A film's events table maps an event's type, then one field**: film.sound.events gives an event type a one-shot,
  or picks one by a single field of the event (the kraken's `kind`, an explosion's `name`); a sound by two fields
  or by a number (a blast's size) is not expressible. (WP-PAGESCENES2)

## Corn field (FEAT-473)

The field: [A corn field](world/terrain-and-vegetation.md#a-corn-field). Numbers: src/files/rules/crowns.json `corn`.

- **The corn does not burn, wilt or take snow**: it is drawn, not voxels (the ground cover's tufts wilt and burn by the
  heat steps; the corn's typed arrays are not in that list), and the snow lying does not bury it. (WP-CORNFIELD; sim/crops.js)
- **A stalk's sway is a straight shear about its foot** (no curve along the stem, no flutter of a leaf of its own); the
  card stalks sway without parting round a walker; the canopy cards far off are still. (WP-CORNFIELD; render/cornField.js swayOf)
- **The far rung is shapes in vertex colours, not a baked picture**: crossed cards with a ragged top and a lid, as tall
  as the cell's standing stalks; no impostor is baked of the corn (no picture baked). (WP-CORNFIELD; render/cornField.js cornCanopyGeometry)
- **A broken stalk's fallen top is the whole stalk's shape squeezed to its length** (its lower leaves with it), and the
  tops are drawn, not bodies: they do not rest on one another (each falls as far as till its tip lies on the ground)
  and nothing lands on them or is stopped by them. (WP-CORNFIELD; render/cornField.js stalkPieces)
- **Only people are slowed by it**: the player and the agents (sim/undergrowth.js brushThrough); the animals and the
  vehicles break it without slowing, and the path finding pays nothing for it (plantCost reads the voxels). (WP-CORNFIELD)
- **The sight through it counts the standing stalks by 0.5 m cells and their mean top**: a bent stalk hides as a standing
  one; the field hides nothing from the player's own eyes but by what is drawn. (WP-CORNFIELD; sim/crops.js cropSight)
- **A bent (not broken) stalk keeps its share of the lean for good** (no slow rising, as the trodden grass has), and a
  vehicle's wheels share one maker's key by its kind: two cars through the same stalks within `passGap` s count as one
  pass. (WP-CORNFIELD; sim/crops.js pushCrop)
- **The stalks stand where the ground was when the scene was built**: ground dug or blown away under them later leaves
  them where they were. (WP-CORNFIELD; sim/crops.js plantCrops)
- **Checked in node only**: not yet seen in a browser (the bench's shots: the lead's). (WP-CORNFIELD)

## An island group from its place (FEAT-474)

[islands-from-place.md](world/islands-from-place.md), scripts/islandsFromPlace.mjs (WP-GEOISLANDS, stage 1; WP-ISLANDS2, the far land and the sea bed; WP-ISLANDS3, the far houses, the holes and the house files):

- **In a place's voxels the sea bed is held to 9.5 m** under the sea (`sea.maxDepth`), and cliffs are cut down to that
  depth. The voxels are dense: a metre more of base is about 27 MB in a focus tile (600 × 600 m at 1 m) and ten metres
  about 200 MB in a far place (16.2 km at 10 m), so the base stays 10 m. The real bed, bounded at `seaBed.maxDepth`
  (120 m), is drawn round the place you are in (the scene's archipelago field) and gives the sea its colour. Inside a
  built neighbour the bed is still its 9.5 m voxels, though the sea's colour there comes from the deeper field. Only the
  focus tiles are shelves (the field eased up to their floor at their edges); at a far place's edge, when that far place
  is the one you are in, the deep field can show its 10 m voxel floor's side under the water.
- **The real bed is the far grid's**, resampled at 200 m (coarser for a big region: about 350 m for the Falklands,
  within 400 000 nodes). Its shape near the shore is bounded by a slope (`seaBed.slope`), not measured, and it is
  drawn only within `seaBed.extent` (8 km) of the place you are in.
- **The coast follows OSM's coastline only near it**: within `coast.band` (24 m; a far place 150 m) of the line. Where
  the heights' coast lies farther from OSM's, a strip between the two keeps the heights' side. The side comes from the
  line's direction (the land on its left), so a coastline drawn the wrong way round in OSM turns its strip inside out.
  Lakes' shores are OSM's water polygons, not the coastline. The mock has no coastline (the unit tests use made-up lines).
- **The far rung's heightfield is made when the scene is written** (`proxy.field`): a terrain edited afterwards in the
  editor keeps its old far rung until the scene is made again. It has 65 vertices along a far place's side (250 m apart
  over 16.2 km), so a coast's detail and the roads do not show in it, and its sea bed is the voxels' 9.5 m under a plate
  of the sea's colour.
- **The far land's islets outside every place** are drawn by the sea bed's field (its land kept), at its 200 m cell, in
  the archipelago's colours (sand, grass, rock by height and slope), not the biome's cover.
- **A focus tile can be tall**: 600 × 600 m at 1 m voxels, as high as its relief plus the 10 m base. A steep focus
  area (Stanley's hills, Viti Levu's slopes) gives tall worlds. Their load time has not been measured.
- **Big scene files**: each focus tile's layer stores a height for every 2 m cell (about 0.4 MB of text per tile). The
  mock's 27 tiles come to about 11 MB, and a real run with 6 focus areas comes to about 40 to 60 MB.
- **Polygons with holes** (WP-ISLANDS3): a multipolygon's inner rings are cut out of the land, the water and the cover,
  each given to the outer ring its first point lies in. An inner ring that crosses its outer ring, or a multipolygon
  whose ways do not close into rings, loses that ring. A lake's island is a hole of the lake only when OSM maps it as
  one; an island mapped on its own (`place=islet` over a lake) is painted over by the lake. The far rung's heightfield
  does not show a lake (its 250 m vertices), nor its islands. The terrain's water area is the lake's outer ring (its
  shape has no holes): its islands stay dry because the layer paints them land over it and raises their ground to at
  least `water.isleMin` over the lake's level, so an island lower than that in the heights is raised.
- **House files per footprint only for houses of the generator's sizes** (WP-ISLANDS3): a footprint of a house's kind
  fitting 4 to 14 × 3 to 12 m gets its own file (its levels, roof pitch and materials, walls); the generator makes
  rectangular gabled houses, so an L-shaped or round footprint is its oriented box, a hipped or flat roof is a gable
  of that roof's pitch (a flat roof 10°), and `roof:colour` and `building:colour` are not read. At most
  `houseFiles.max` (40) files a run (the most used; about a second each to make); the rest, and churches, sheds, offices
  and buildings bigger than the generator's, are the library's nearest house or building scaled (at most ×4), as
  before. A real run writes its house files into the project's library and its index (as the editor's House panel
  does): each file holds the generator's parameters only (sizes rounded to the metre, storeys, roof, walls), nothing of
  the place; they show in `git status` until removed or kept.
- **The far houses are boxes with a gabled roof** (WP-ISLANDS3), in the biome's colours (not OSM's `building:colour`),
  their walls at their levels × 2.8 m; a settlement without footprints is filled on a spiral round its middle, not
  along its streets, and only on dry land (no slope test). They are drawn by the far rung only: inside a built far
  place they are still the far rung's boxes (not walkable, no collision; you cannot enter them). Their footprints are
  asked for round at most 24 settlements outside the focus areas (`farHouses.queryPlaces`), within the settlement's
  radius (`towns.radius`); a town bigger than that keeps its outskirts' footprints only where the focus queries had them.
  The far rung is made when the scene is written: houses added in the editor do not appear in it.
- **Mangroves, cane and diddle-dee are approximations**: figs on mud, bamboo shrubs on soil, and low shrubs with red
  flowers, because the engine has no mangrove, sugar cane or dwarf-shrub kinds of its own.
- **Ferries keep to a timetable from the rules** (every 120 min, 07:30 to 18:30) because OSM has no timetables. They
  are the service's ferries, which run across places, not the voyages' launches.
- **The local frame is a flat plane** (equirectangular round the region's middle). Over the Falklands' 1.45° of latitude, east-west lengths
  are off by up to about 2 % at the north and south edges. Every OSM feature and height goes through the same frame, so they
  stay aligned with each other.
- **The editor's views and the flight have not been shot** by the package itself: no browser was run. The browser
  part is untested until the lead's run.

## A movie scene from the islands and the people (FEAT-475)

[movie-scene.md](world/movie-scene.md), scripts/movieScene.mjs (WP-MOVIESCENE):

- **The ferry start needs a ferry stop and clear water in the start's zone**: the stop within `walkIn.aboard.near` m
  (the walk-in moved to dry land by a stop in another zone when its own has none); the ferry comes in only over this
  zone's water (a world's edge, `minOut` m at least, straight in when its line leaves the zone soon); a straight way
  in is tested for water depth at 5 m steps, not for rocks between them or other boats. Otherwise you start on the quay
  and `w.aboard.why` says why. (world/transport/routes/ferryArrival.js, src/files/rules/ferryStart.json)
- **The deck is boxes**: the walk body is its decks, saloons, stairs and benches as boxes of the plan's numbers
  (src/files/rules/ferryAboard.json `plan`, kept by hand with the ferry model's authoring numbers), not the model's own
  surfaces; the rails are in the walk body but not drawn on the model; the saloons and the wheelhouse inside and the
  gangway are not walkable. (ferryAfloat.js deckBoxes, ferryPlan.js planBoxes)
- **The story's memory of other zones lasts one run**: what a zone's world showed (a group down, an agent's feeling) is
  remembered from when you were last there (or a running neighbour showed it) and is not saved with the scene; a zone
  never visited reads as nothing. The optional `worlds()` hook (other running zones' worlds) is not wired in main.js:
  a deferred action for another zone applies when you enter it. (story/zoneMemory.js, story/runner.js)
- **The places are found from the objects and the heights, not from a map of uses**: the harbour from the piers' or the
  boats' ends, the town from the houses, the camp, pasture, shore and coast on rings round them. On a small focus area a
  place can fall back ("by the town", the nearest dry land): the step says which, and does not fail. (geoCast.js findSpots)
- **The townsfolk are groups, not the city's crowd system**: two neutral groups (a patrol round the town, a crowd on the
  quay), not FEAT-26's crowds; no shops, homes or schedules. (movieScene.groups.json)
- **The penguin's and the goose's bodies are the birds' parts** (WP-SEABIRDS: each its own figure now): made with the
  birds' old builder, so their necks are one fixed curve turned at its root (a goose's does not bend along its length:
  grazing and preening turn it whole, its preen not reaching round to its wing as a goose's would), the face's white band
  is patches on the head, not painted feathers, and the feet are not planted (no IK, as the other birds'). Their library
  pictures are not baked yet (the lead's bake). (scripts/creatureFigures/makeSeabirds.mjs, bodies/seabirds.body.json)
- **The penguin's dive is drawn, not simulated**: the sim floats it at the surface as a duck (sim/animals.js floatOn);
  the renderer draws it under, porpoising, while it swims. It does not dive deep, hunt or hold its breath, and its body
  under the water is not hidden by it any more than a duck's feet are. Its belly slide is by its seed when it runs, on
  any ground (not only snow or ice). (render/animals.js poseSeabird, birds.json dive, slide)
- **The baked meshes' colours are about**: the penguin's and the goose's object.glb (what the editor and the picture
  show) colour its feathered parts by their coat's base and belly, not by the feathers' shader. (seabirdObject.mjs)
- **Chickens and penguins are no flying group species**: GROUP_SPECIES' `flies` is now false for grounded birds,
  so a chicken group keeps to the ground (it already did in the bird life). (src/ai/groups.js)
- **Members crossing zones go into a parked world**: a group member walking past the edge is handed to the neighbour's
  world, which only runs while it is a zone you are in or a running neighbour; there it waits until that zone runs.
  Squad AI and story references held to the member in the old world are not moved; a whole group crossing leaves its
  group definition in both. Routes cross only where the cast asks (`cross`) and the way is over land; in the mock
  none does (camp and town lie in one zone). (sim/groupCrossing.js, geoCast.js castGroups)
- **Objects face their place roughly**: turned toward the harbour, town or camp spot, nudged in steps to free ground;
  not set along a quay's edge or a street. (movieScene.json objects)
- **A person's shell must be in the local library to be drawn as himself**: `--mock`'s people are made into the run's
  own folder, so their `local/pictures/…` entry is not in local-assets/library and they walk as the ordinary figure. Real
  `--shell` runs keep theirs. (personFromPicture --shell step 8)
- **The story's texts are English only** and the storyline is one (data: movieScene.story.json); the greeter is the
  first person given, else a Civilian.
- **The scene is large**: the mock's is about 11 MB (the islands' terrain layers); a real island group more.
- **Checked in node only**: the browser's views and flight, the play link and the story running in Play have not been
  seen by the package (no browser was run): the lead's run and the user's checks.

## The Fantasy world's load (FEAT-279, WP-FANTASYLOAD)

- **The page not answering in headless Edge** (the lead, 2026-12-31: no screenshot within 60 s after 150 and 240 s) was
  not reproduced in node. The village built and drawn headless (the view on a stand-in renderer, the other places built
  as the prebuild's worker builds them, the figures' drapes off the frame as their worker makes them) has no long block:
  the world 0.6 s, setWorld 0.5 s, the first frame 1.6-1.9 s (the first figure's body baked, 0.5 s; the horse and the
  bird, 0.3 s), then 0.2-0.8 s for about six frames while the figures are dressed. What node cannot time: the shader
  programs' compile in the browser's GPU process (software, in headless Edge) and the drape worker failing (each of the
  village's nine clothes designs then draped on the page's thread, 1.4-4.7 s each, 19 s in all in node).
- **A figure's first body bake** (operator/sculptLayers.js bakeBody, about 0.5 s the first time) is still one task on
  the page's thread: the pool's budget lets only one such figure into a frame, it does not split it.
- **The coarse level's built faces** are flat squares coloured as their voxel (no smoothing, no texture): a house seen
  from the next place keeps its shape and its colours, not its surface's relief.

## The Fantasy isle's frames after a crossing (ENG-122, WP-ISLEFRAMES)

- **Measured in node only**: the boats' cost, the draws and the queries are counted in node (test/isleFrames.test.js,
  the whole view on a stand-in GL); the browser's frame times on the laptop are the lead's to take.
- **A boat warmed for its usual state only**: its rest and tuning are worked out ahead with nobody aboard and with its
  whole crew aboard (78 kg each, seated as seatCrew seats them), on sea water. A boat that comes in with some of its crew
  ashore, holed or with water in it, or on fresh water still works its rest out as it is put on the water (once, then
  kept).
- **A kept figure is dressed in the frames after the crossing**: the pool gives the area left's figures to the new
  area's people of the same kind, built already, but their looks, hair and clothes are put on as they take them
  (render/enemies.js dressOperator), within the pool's budget a frame.
- **A texture whose picture is still coming** is uploaded at its first draw, as before (render/uploadAhead.js skips it).
- **The dragon's merged parts** move only with their parent: a tooth can no longer be knocked out or hidden on its own
  (none is now).
- **Still in the crossing's frame**: the renderers' setWorld (in node the volcanoes 15 ms, the smoke 10, the doors 9, the
  waterworks 8), and the props' separate draws (about 100 in the island's main pass) are not merged.

## The Port city following its edits (FEAT-269, WP-PORTROUTES)

- **A city's track moved bends at its place's edge**: the station's rail routes moved, the line's tracks in that city
  follow them (and its crossovers), not the railway place's: the line is kinked where the places meet, by as much as
  the route was moved there. The signals' and platforms' places are along the tracks (`at`), not moved apart.
- **A world built in the prebuild's worker reads the line's copy**: the trains and the drawn tracks run the scene's
  line as followed (src/world/transport/rail/line.js setRailLine, from sim/createSimulation.js), but what a worker
  builds ahead (a rail bed's voxels in another place) has the copy until `node scripts/scenes.mjs export` writes it.
- **A turned block's layout rects are bounds**: its buildings' rects and their rooms' rects (what the city's people
  read) are the turned shapes' axis-aligned bounds; the footprints and entrances are turned exactly.
- **A redrawn street's old ground is the terrain's own**: its old carriageway and pavements go back to the ground's
  surface and vegetation, so paint laid there by hand (or a car park's edge under them) goes too.
- **The drawn land in a coast place is whole metres**: its terrain's columns (voxel tops), not the coast's function's
  smooth slopes (the crossroad's embankments within a metre of it); its sea where it has no ground is the function's.
- **A car under the crossroad's bridge is drawn at the ground just beyond it**: a road dipping under a bridge is drawn
  level there.

## The fly-through of a city and the movie scripts' frame rate (FEAT-478, FEAT-477)

[films.md](editor/films.md#the-fly-through-of-a-city-feat-478), [movie-scene.md](world/movie-scene.md#the-frame-rate-of-a-run-feat-477) (WP-FLYTHROUGH):

- **The flight knows the buildings' footprints, not the trees, lamps or bridges**: low it keeps to the streets' middles
  and the parks' walks, clear of the buildings' rects; a tree's crown over a walk, a lamp post at a junction's corner or
  a footbridge can pass through the picture for a moment. (src/cinema/flyThrough.js; heights in src/files/rules/flyThrough.json)
- **It looks at where the life is, not at a person**: the square, the parks' playgrounds, pitches, ponds and walks,
  ahead along the streets; the crowd is simulated as it plays, so who is in the frame is whoever is there (a park at
  night is nearly empty). A shot that must follow someone is a camera of its own (follow / look at a subject).
- **A town of a region scene is read from its houses and roads**: its houses' heights and footprints are the rules'
  (`town.houseHeight`, `houseFoot`), its ground the terrain's base plus the layer's heights (a few metres off where the
  engine smooths the terrain), its road ends joined within `town.merge` m (two roads crossing between their points are
  not a junction). (tools/authoring/makeFlyThrough.mjs townOfZone)
- **The harbour is another place**: in the Port city the flight ends flying out towards the harbour's place, drawn from
  the city as the places round it are drawn; it does not cross into that place.
- **A stored flight follows its city only when made again**: moving a building or a park in the editor leaves the
  Fly-through's keys as they were; run tools/authoring/makeFlyThrough.mjs (or makeCity.mjs) again.
- **The frame rate in the page is the page's**: the probe times the browser's frames (requestAnimationFrame) while the
  scripts drive a headless page, so its numbers compare runs on the same machine, not machines; the draw calls and
  triangles are the renderer's last draw of each frame (three.js `info.render`, reset each draw). The person page has no
  frame loop: its numbers are its step drawn again, timed to the GPU finishing it (a pixel read back), not a frame's
  cadence. The maps drawn in node are not measured. (scripts/fpsLog.mjs, tools/personFromPicture.js fps)
- **Without a browser the numbers are made up** (`mock`: stable for each step, so the comparison's code runs; they say
  nothing of the engine).

## The 40 m ferry's people, voxels and look-out (FEAT-250, WP-FERRY2)

[transport.md](world/transport.md#its-users-the-railway-the-voyages-the-citys-bus), src/world/transport/routes/ferryPlan.js,
ferryPeople.js, ferryVoxels.js, ferryAvoid.js; numbers in src/files/rules/ferryAboard.json:

- **Only its open decks have people**: the saloons and the wheelhouse are closed boxes behind dark glass; the riders
  in them are counted, not drawn or walked, and nobody goes in or out of a saloon but at its doors (they appear and
  vanish there). The upper deck forward of the upper saloon is out of reach (its side decks are blocked by the
  liferafts): nobody walks there. Its master is not drawn.
- **The deck plan is kept by hand with the model**: the decks, saloons, stairs and benches are the plan's numbers,
  copied from tools/authoring/makeTransitFiles.mjs's ferry; the stairs, the benches and the rails are in the walk
  body and the nav but not drawn on the model (it has none). A changed ferry model needs its plan changed too.
- **People walk through each other**: each keeps to the nav's clear ways and takes a seat or a rail spot nobody else
  has, but two walkers on crossing ways do not step aside. They do not react to a fire on the deck, to the ferry
  heeling hard or to shots (a person shot is dead where he fell and is carried with the deck).
- **Its voxels are hidden and near only**: within `voxels.near` m of the eye; the drawn ferry is the library's mesh,
  so a hole burnt or shot in it is not cut out of the drawing (its fire and smoke are drawn where they burn). Out
  past the ring the fire stops (its voxels are taken out of the grid; what burnt away is remembered and gone again
  when they come back, the holes it had in its hull stay). A 40 m ferry at a 0.25 m grid is about 24 000 voxels,
  restamped while it moves or rolls; two ferries near the eye together are twice that. The rails and the stairs are
  not voxels.
- **The look-out is between ferries only**: other boats, the voyages' launches, the frigate and the ships at their
  berths are not seen; near a berth (`avoid.berth` m) the ferries do not give way, and the give way is a fixed turn
  added to the master's mark (no plan round several others at once: the nearest danger leads).
