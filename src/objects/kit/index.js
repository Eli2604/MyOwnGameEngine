/**
 * The kit as 📦 library objects whose files are their source (FEAT-200, PLAN3 HN): gear, garments, helmets and weapons
 * (extracted from ai/agentKit.js and operator/kitGear.js on 2026-12-15 as objects of pieces built in code, objects/kit's
 * weapons, shields, headgear, armour, garments, tools and worn gear; baked into public/library/objects/kit/ and that
 * code deleted in HN, each file held to it first: its .glb the same to the bit). Each is its folder now
 * (public/library/objects/<id>/: entry.json, object.glb and its levels): what the user edits in 📦 Objects, what a
 * figure wears (operator/wornObjects.js reads its file) and what scripts/codeObjects.mjs --check checks as a file
 * (objects/fileCheck.js).
 *
 *   KIT_EXAMPLES      the recipes: { id, file: true, notes } (the rest, name, tags, kind, kg, category, transform,
 *                     pieces, levels, is the file's), in picker order: weapons, shields, headgear, armour, garments,
 *                     tools, worn gear (glasses, a watch, a ring, a necklace, earrings: FEAT-198, each authored at
 *                     its attach point)
 *   FIGURE_EXAMPLES   a figure as a picture makes him, split into pieces (FEAT-204): the pirate
 *   KIT_CATEGORY      their heading in the 📦 Objects picker (each entry's category)
 */

/** Its heading in the 📦 Objects picker. */
export const KIT_CATEGORY = 'Kit (gear, garments, helmets, weapons)';

/** Every kit object, its file its source, in picker order. */
export const KIT_EXAMPLES = [
  { id: 'kit/weapons/short-sword', notes: 'Gear as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel (each with its material and hit physics); a hand weapon an agent holds, carries on his hip or in the other hand.' },
  { id: 'kit/weapons/longsword', notes: 'A two-handed longsword as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel. The hand-and-a-half sword of HAND_WEAPONS.' },
  { id: 'kit/weapons/dagger', notes: 'A fighting knife as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel; thrown or held in the offhand.' },
  { id: 'kit/weapons/katana', notes: 'A katana as an object of pieces: a curved Blade in three pieces, Tsuba, Grip and Pommel; the companion wakizashi is a second hand weapon (DUAL_PAIRS).' },
  { id: 'kit/weapons/sword-grip', notes: 'A sword or dagger grip as its own piece object: a wrapped Grip (Capsule) you can absorb into any sword (objects/pieces.js absorbObject pattern); its material decides what its leather does in fire and wear.' },
  { id: 'kit/weapons/spear', notes: 'A spear as an object of pieces: Spearhead, Socket, Shaft and Butt cap; a thrown or two-handed polearm. The banner spear adds a Banner piece in these pieces (cloth).' },
  { id: 'kit/weapons/halberd', notes: 'A halberd as an object of pieces: Axe blade, Spike, Beak, Shaft and Butt cap: axe, spike and hook on one haft.' },
  { id: 'kit/weapons/hand-axe', notes: 'A hand axe (hatchet) as an object of pieces: Axe bit, Axe eye, Poll and Haft; a dual-wielded, throwable hand weapon.' },
  { id: 'kit/weapons/mace', notes: 'A flanged mace as an object of pieces: Mace head, Mace cap and Haft; a blunt one-handed weapon.' },
  { id: 'kit/weapons/bow', notes: 'A bow as an object of pieces: two Bow limbs, a Grip and a Bowstring; arrows fly from it (HAND_WEAPONS bow).' },
  { id: 'kit/weapons/rifle', notes: 'Gear as an object of pieces: the stock, the barrel and the magazine (each with its material and hit physics); it can be rigged as a piece of a figure (hand).' },
  { id: 'kit/weapons/pistol', notes: 'A 9 mm pistol as an object of pieces: Slide, Frame, Grip and Magazine; a one-handed firearm.' },
  { id: 'kit/weapons/crossbow', notes: 'A crossbow as an object of pieces: Prod, Tiller, Stirrup and Bolt groove; it shoots bolts.' },
  { id: 'kit/weapons/shuriken', notes: 'A shuriken as an object of pieces: four Shuriken points round a hub, with a hole in the middle; thrown again and again by a ninja (HAND_WEAPONS shuriken).' },
  { id: 'kit/shields/round-shield', notes: 'A Viking round shield as an object of pieces: Shield face, Rim, Boss, Grip and Plank pieces (wood, iron-rimmed). Held before its man: SHIELD_KINDS round.' },
  { id: 'kit/shields/heater-shield', notes: 'A knight’s heater shield as an object of pieces, with a painted Cross (fabric) over its wooden face.' },
  { id: 'kit/shields/tower-shield', notes: 'A pavise tower shield as an object of pieces: a tall Shield face, Rim, Grip and Plank pieces; it covers nearly all of its man (cover 0.85).' },
  { id: 'kit/shields/buckler', notes: 'A steel buckler as an object of pieces: Shield face, Rim and a large Boss; a fist shield that blocks cuts.' },
  { id: 'kit/shields/riot-shield', notes: 'A clear riot shield as an object of pieces: a polycarbonate Shield face (glass role: it crazes, never bends), Rim and Grip.' },
  { id: 'kit/shields/kite-shield', notes: 'A Norman kite shield as an object of pieces: a tall Shield face narrowing to a point, with a Boss.' },
  { id: 'kit/shields/scutum', notes: 'A legionary’s scutum as an object of pieces: a curved Shield face in four pieces, Rim, Boss and Grip.' },
  { id: 'kit/shields/aspis', notes: 'A hoplite’s aspis as an object of pieces: a broad bronze Shield face, Rim, Boss and Grip.' },
  { id: 'kit/headgear/military-helmet', notes: 'A modern steel helmet as an object of pieces: Dome, Brim and a Chin strap on each side. It hides his hair and stops most cuts, arrows and pistol rounds (HEADGEAR military).' },
  { id: 'kit/headgear/great-helm', notes: 'A knight’s great helm as an object of pieces: Helm, Sight slit, Cross slit and a cloth Crest. It stops nearly every cut but leaves him half his view.' },
  { id: 'kit/headgear/nasal-helm', notes: 'A conical nasal helm as an object of pieces: Dome, Skirt and a Nasal bar down the face.' },
  { id: 'kit/headgear/cap', notes: 'A peaked cap as an object of pieces: Crown, Peak and Band (cloth, no protection).' },
  { id: 'kit/headgear/hat', notes: 'A brimmed felt hat as an object of pieces: Crown, Brim and Band.' },
  { id: 'kit/headgear/hood', notes: 'A hood as an object of pieces: a cloth Hood and Capelet; it hides his hair.' },
  { id: 'kit/headgear/gas-mask', notes: 'A gas mask as an object of pieces: Mask, two Filters and a Lens; facegear that leaves him ¾ of his view.' },
  { id: 'kit/headgear/ritual-mask', notes: 'A carved wooden ritual mask as an object of pieces: Mask, Eye slit and Mouth slit; it hides his face.' },
  { id: 'kit/armour/gambeson', notes: 'A quilted gambeson as an object of pieces: a padded torso and two sleeves (cloth). Under everything else: it stops cuts and arrows, not bullets.' },
  { id: 'kit/armour/mail', notes: 'A mail hauberk as an object of pieces: Mail torso, a Mail skirt and sleeves of steel rings. It stops cuts and arrows; a spear point slips some rings.' },
  { id: 'kit/armour/lamellar', notes: 'Lamellar armour as an object of pieces: rows of Lamellar plates laced over a Torso lining. Strong against arrows and cuts.' },
  { id: 'kit/armour/breastplate', notes: 'A breastplate and backplate as an object of pieces: Breastplate, Backplate and a Fauld of steel. Plate over mail over a gambeson.' },
  { id: 'kit/armour/plate-arms', notes: 'Plate arms as an object of pieces: Pauldrons, Vambraces and Gauntlets for both arms.' },
  { id: 'kit/armour/plate-legs', notes: 'Plate legs as an object of pieces: Cuisses, Greaves and Sabatons for both legs.' },
  { id: 'kit/garments/cloak', notes: 'A hooded cloak as an object of pieces: a Hood and a Cloth body hanging behind (cloth body type: it flutters).' },
  { id: 'kit/garments/mantle', notes: 'A mantle as an object of pieces: a short cape over the shoulders and its collar.' },
  { id: 'kit/garments/surcoat', notes: 'A surcoat as an object of pieces: a sleeveless cloth Surcoat over the armour, with a skirt.' },
  { id: 'kit/garments/tabard', notes: 'A tabard as an object of pieces: Tabard front and back panels, open at the sides.' },
  { id: 'kit/garments/tunic', notes: 'A garment as an object of pieces: the cloth body and the belt (cloth flaps in the wind as the physics of a garment part).' },
  { id: 'kit/garments/shirt', notes: 'A shirt as an object of pieces: a Cloth body and two Sleeves.' },
  { id: 'kit/garments/trousers', notes: 'Trousers as an object of pieces: two Trouser legs and a Waistband.' },
  { id: 'kit/garments/dress', notes: 'A dress as an object of pieces: a Bodice and a flaring Skirt (cloth, fluttering).' },
  { id: 'kit/garments/boots', notes: 'Combat boots as an object of pieces: Boot leg, Boot foot and Sole for each foot; the sole is soft rubber.' },
  { id: 'kit/garments/sandals', notes: 'Sandals as an object of pieces: a wooden Sole and a Strap for each foot; quiet and light (FOOTWEAR sandals).' },
  { id: 'kit/garments/gloves', notes: 'Gloves as an object of pieces: a Palm and a Cuff for each hand.' },
  { id: 'kit/garments/scarf', notes: 'A scarf as an object of pieces: a Neck loop and a hanging Scarf end (cloth).' },
  { id: 'kit/garments/belt', notes: 'A belt with its buckle and two pouches as an object of pieces: Belt, Buckle and Pouch ×2.' },
  { id: 'kit/tools/harness', notes: 'A climbing harness as an object of pieces: Waist strap, two Leg loops and a Buckle ring.' },
  { id: 'kit/tools/hammer', notes: 'Hammer as an object of pieces (TOOLS hammer: build).' },
  { id: 'kit/tools/pickaxe', notes: 'Pickaxe as an object of pieces (TOOLS pickaxe: dig).' },
  { id: 'kit/tools/shovel', notes: 'Shovel as an object of pieces (TOOLS shovel: dig).' },
  { id: 'kit/tools/crowbar', notes: 'Crowbar (a pry bar) as an object of pieces (TOOLS crowbar: pry).' },
  { id: 'kit/tools/lantern', notes: 'Lantern (oil) as an object of pieces (TOOLS lantern: light). Its Light piece is a light (rig/pieceLights.js).' },
  { id: 'kit/tools/torch', notes: 'Torch (a burning brand) as an object of pieces (TOOLS torch: light). Its Light piece is a light (rig/pieceLights.js).' },
  { id: 'kit/tools/rope', notes: 'Rope coil (30 m) as an object of pieces (TOOLS rope: rope).' },
  { id: 'kit/tools/flask', notes: 'Water flask (1 l) as an object of pieces (TOOLS flask: water).' },
  { id: 'kit/tools/pouch', notes: 'Pouch as an object of pieces (TOOLS pouch: carry).' },
  { id: 'kit/tools/radio', notes: 'Radio (handheld) as an object of pieces (TOOLS radio: radio).' },
  { id: 'kit/weapons/wand', notes: 'A magician’s wand as an object of pieces: a Wand shaft and a Crystal. It gives his spells focus (ai/magic.js).' },
  { id: 'kit/weapons/staff', notes: 'A magician’s staff as an object of pieces: Staff shaft, a glowing Stone and its band.' },
  { id: 'kit/weapons/scabbard', notes: 'A blade’s scabbard as an object of pieces: Scabbard and Throat; a sheathed sword rides in it on the hip, back or thigh (gear.sheath).' },
  { id: 'kit/headgear/glasses', notes: 'Clear glasses worn at the eyes (the nose’s bridge its origin): two Lenses on a shell round the face and the Frame. What is thrown at him beads and runs on the lenses (FEAT-197).' },
  { id: 'kit/headgear/sunglasses', notes: 'Dark sunglasses worn at the eyes: the soldier’s, once sculpted into his head (operator/sculpt.js), now an object he wears.' },
  { id: 'kit/headgear/reading-glasses', notes: 'Half-moon reading glasses low on the nose, a thin gold wire frame.' },
  { id: 'kit/jewellery/watch', notes: 'A wristwatch worn at the left wrist (y along the forearm, its face on the back of the wrist): a leather Strap, a steel Case, the Dial, Hands and Crystal.' },
  { id: 'kit/jewellery/ring', notes: 'A gold ring with a red stone, worn on a ring finger (y along it).' },
  { id: 'kit/jewellery/necklace', notes: 'A gold chain round the neck’s base with a pendant at the front.' },
  { id: 'kit/jewellery/earrings', notes: 'A pair of gold hoops, one at each lobe (the origin between the ears).' },
].map((R) => ({ ...R, file: true, category: KIT_CATEGORY }));

/**
 * A figure as a picture makes him (objects/photo.js, TRELLIS: one standing shell, no skeleton), split into pieces in
 * 📦 Objects so his garments can be worn by another (FEAT-204, PLAN3 HD): the pirate, taller and broader than the
 * soldier, his arms out at about 14°, +z ahead, his soles at y 0. Its file its source (FEAT-200, PLAN3 HN).
 */
export const FIGURE_EXAMPLES = [
{ id: 'creatures/humans/pirate', notes: 'A pirate as a picture makes a figure (TRELLIS: one standing shell, no skeleton), split into pieces: Head, Hands, Hat (a tricorne), Jacket (a long red coat), Shirt collar, Belt, Trousers and Boots. Save a piece as a garment (📦 Objects › Pieces › 👕) and another figure wears it (FEAT-204): the hat at his head, the jacket and boots fitted to his body and skinned to his bones.' },
].map((R) => ({ ...R, file: true, category: 'Figures (as a picture makes them)' }));
