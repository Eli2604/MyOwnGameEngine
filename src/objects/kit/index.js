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
  { id: 'kit/weapons/short-sword', notes: 'A short (arming) sword as an object of pieces: Blade, Fuller, Grip and Guard; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/longsword', notes: 'A two-handed longsword as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel. The hand-and-a-half sword of HAND_WEAPONS.' },
  { id: 'kit/weapons/dagger', notes: 'A fighting knife as an object of pieces: Blade, Fuller, Grip and Guard (the crossguard and pommel); thrown or held in the offhand; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/katana', notes: 'A katana as an object of pieces: a curved Blade in three pieces, Tsuba, Grip and Pommel; the companion wakizashi is a second hand weapon (DUAL_PAIRS).' },
  { id: 'kit/weapons/sword-grip', notes: 'A sword or dagger grip as its own piece object: a wrapped Grip (Capsule) you can absorb into any sword (objects/pieces.js absorbObject pattern); its material decides what its leather does in fire and wear.' },
  { id: 'kit/weapons/spear', notes: 'A spear as an object of pieces: Shaft and Spearhead (its socket); a thrown or two-handed polearm; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y) (a banner spear: this with its banner, coloured by the gear).' },
  { id: 'kit/weapons/halberd', notes: 'A halberd as an object of pieces: Shaft, Blade (the spike, the axe blade, the back hook) and Langets; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/hand-axe', notes: 'A hand axe (hatchet) as an object of pieces: Haft, Axe head and Rivet; a dual-wielded, throwable hand weapon; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/mace', notes: 'A flanged mace as an object of pieces: Haft, Mace head (the head and its spike) and its seven Flanges; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/bow', notes: 'A bow as an object of pieces: two Bow limbs, a Grip and a Bowstring; arrows fly from it (HAND_WEAPONS bow).' },
  { id: 'kit/weapons/rifle', notes: 'Gear as an object of pieces: the stock, the barrel and the magazine (each with its material and hit physics); it can be rigged as a piece of a figure (hand).' },
  { id: 'kit/weapons/pistol', notes: 'A 9 mm pistol as an object of pieces: Slide, Frame, Grip and Magazine; a one-handed firearm.' },
  { id: 'kit/weapons/crossbow', notes: 'A crossbow as an object of pieces: Stock, Prod, Trigger and a Bolt laid (Bolt, Bolt head); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y) (its string drawn there).' },
  { id: 'kit/weapons/shuriken', notes: 'A shuriken as an object: one flat steel star, four points round a hole; thrown again and again by a ninja (HAND_WEAPONS shuriken); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/two-handed-sword', notes: 'A two-handed sword (zweihänder) as an object of pieces: Blade (its parrying lugs), Fuller, Grip and Guard (the wide crossguard, its quillons); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/sabre', notes: 'A sabre (curved, one-handed) as an object of pieces: Blade, Grip and Guard (its knuckle bow); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/rapier', notes: 'A rapier (a thrusting sword) as an object of pieces: Blade (the swept hilt’s quillons, ring and bars), Fuller and Grip; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/wakizashi', notes: 'A wakizashi (the katana’s short companion) as an object of pieces: Blade, Grip and Guard (its tsuba); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/battle-axe', notes: 'A bearded battle axe as an object of pieces: Haft, Axe head and Rivet; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/war-axe', notes: 'A war axe (a long-hafted Dane axe) as an object of pieces: Haft, Axe head and Rivet; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/goedendag', notes: 'A goedendag as an object of pieces: the Club of ash, its iron Bands and the Spike out of its top; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/war-hammer', notes: 'A war hammer as an object of pieces: Haft, Hammer head, Hammer face and the Spike (the beak on its head); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/weapons/pike', notes: 'A pike (5.5 m) as an object of pieces: Shaft and Spearhead; what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' },
  { id: 'kit/shields/round-shield', notes: 'A Viking round shield as an object of pieces: a dished Shield face, Back, Rim, Boss and its ring, Grip and Strap. What a figure carries (operator/kitGear.js shieldModel: this file, its face painted by his gear on its uv, its rim by the shield’s material): SHIELD_KINDS round.' },
  { id: 'kit/shields/heater-shield', notes: 'A knight’s heater shield as an object of pieces: its bent Shield face (painted by the gear), Rim, Grip and Strap; what a figure carries (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/tower-shield', notes: 'A pavise tower shield as an object of pieces: a tall bent Shield face, Rim, Grip and Strap; it covers nearly all of its man (cover 0.85); what a figure carries (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/buckler', notes: 'A steel buckler as an object of pieces: Shield face, Back, Rim, a large Boss and its ring, Grip and Strap; a fist shield that blocks cuts (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/riot-shield', notes: 'A clear riot shield as an object of pieces: a polycarbonate Shield face (glass role: it crazes, never bends), its Window frame, Rim, Grip and Strap (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/kite-shield', notes: 'A Norman kite shield as an object of pieces: a tall Shield face narrowing to a point, Rim, Grip and Strap (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/scutum', notes: 'A legionary’s scutum as an object of pieces: a curved Shield face, Rim, Boss, Grip and Strap (operator/kitGear.js shieldModel).' },
  { id: 'kit/shields/aspis', notes: 'A hoplite’s aspis as an object of pieces: a broad bronze Shield face, Back, Rim, Grip and Strap (operator/kitGear.js shieldModel).' },
  { id: 'kit/headgear/military-helmet', notes: 'The soldier’s helmet, his sculpt’s (operator/sculpt.js) at the four spacings he is sculpted at (its levels), worn at the head point: Shell, Rails, Chin straps, NVG mount, Flag patch and Counterweight pouch, drawn by his own shader’s materials (operator/wornGear.js). It hides his hair and stops most cuts, arrows and pistol rounds (HEADGEAR military); a rigid garment any figure can wear.' },
  { id: 'kit/headgear/great-helm', notes: 'A knight’s great helm worn at the head point (its origin the crown’s seat): Helm (in the wearer’s armour metal) and its Eye slits. It stops nearly every cut but leaves him half his view, and hides his face.' },
  { id: 'kit/headgear/nasal-helm', notes: 'A conical nasal helm as an object of pieces: Dome, Skirt and a Nasal bar down the face.' },
  { id: 'kit/headgear/cap', notes: 'A peaked cap as an object of pieces: Crown, Peak and Band (cloth, no protection).' },
  { id: 'kit/headgear/hat', notes: 'A brimmed felt hat as an object of pieces: Crown, Brim and Band.' },
  { id: 'kit/headgear/hood', notes: 'A hood, its pattern draped on his head (operator/kitGear.js kitClothPattern), worn through the garment fit as cloth (the kit’s Hood, in his kit’s colour); it hides his hair.' },
  { id: 'kit/headgear/gas-mask', notes: 'A gas mask worn at the face point: a rubber Facepiece, two Lenses, a Filter canister on the left cheek and the Head harness; what a man wears in gas (operator/rig.js setMask) and the kit’s Gas mask; ¾ of his view.' },
  { id: 'kit/headgear/ritual-mask', notes: 'A carved wooden ritual mask as an object of pieces: Mask, Eye slit and Mouth slit; it hides his face.' },
  { id: 'kit/armour/gambeson', notes: 'A quilted gambeson fitted on his bones (each piece’s bone after its @): Gambeson, its skirt and two sleeves (quilted by his kit). Under everything else: it stops cuts and arrows, not bullets.' },
  { id: 'kit/armour/mail', notes: 'A mail hauberk fitted on his bones: Mail, Mail skirt, sleeves and cuffs, and the Coif (on his head’s frame; left off under a hat, a cap or a hood), in his kit’s metal with its rings. It stops cuts and arrows; a spear point slips some rings.' },
  { id: 'kit/armour/lamellar', notes: 'Lamellar armour fitted on his bones: the Lamellar body, Tassets and Shoulder plates, laced (in his kit’s metal or blackened). Strong against arrows and cuts.' },
  { id: 'kit/armour/breastplate', notes: 'A breastplate fitted on his chest bone (its ridge down the middle) and the Fauld’s lames on his hips, in his kit’s metal. Plate over mail over a gambeson.' },
  { id: 'kit/armour/plate-arms', notes: 'Plate arms fitted on his bones: Pauldrons and rerebraces, Vambraces and couters, Gauntlets, both arms, in his kit’s metal.' },
  { id: 'kit/armour/plate-legs', notes: 'Plate legs fitted on his bones: Cuisses, Greaves with their knee cops, Sabatons, both legs, in his kit’s metal.' },
  { id: 'kit/garments/cloak', notes: 'A hooded cloak to the calf, its pattern draped on the bind pose, worn through the garment fit over his armour (the kit’s Cloak, in his kit’s colour); its loose hem simulated close up.' },
  { id: 'kit/garments/mantle', notes: 'A mantle, a short cape over the shoulders (the cloak’s pattern cut short), worn through the garment fit over his armour; its loose hem simulated close up.' },
  { id: 'kit/garments/surcoat', notes: 'A sleeveless surcoat to the knee (the tabard’s pattern, wider and longer), worn through the garment fit over his armour (over a breastplate: Surcoat over a breastplate).' },
  { id: 'kit/garments/tabard', notes: 'A tabard, front and back panels open at the sides, its pattern draped on the bind pose and worn through the garment fit over his armour.' },
  { id: 'kit/garments/cloak-over-plate', notes: 'The Cloak draped over a knight’s breastplate (its stand-off and shape): what the kit’s cloak is over a breastplate.' },
  { id: 'kit/garments/mantle-over-plate', notes: 'The Mantle draped over a knight’s breastplate (its stand-off and shape): what the kit’s mantle is over a breastplate.' },
  { id: 'kit/garments/surcoat-over-plate', notes: 'The Surcoat draped over a knight’s breastplate, hanging off its front: the crusader’s surcoat.' },
  { id: 'kit/garments/tabard-over-plate', notes: 'The Tabard draped over a knight’s breastplate (its stand-off and shape): what the kit’s tabard is over a breastplate.' },
  { id: 'kit/garments/tunic', notes: 'A garment as an object of pieces: the cloth body and the belt (cloth flaps in the wind as the physics of a garment part).' },
  { id: 'kit/garments/shirt', notes: 'A shirt as an object of pieces: a Cloth body and two Sleeves.' },
  { id: 'kit/garments/trousers', notes: 'Trousers as an object of pieces: two Trouser legs and a Waistband.' },
  { id: 'kit/garments/dress', notes: 'A dress as an object of pieces: a Bodice and a flaring Skirt (cloth, fluttering).' },
  { id: 'kit/garments/boots', notes: 'Combat boots as an object of pieces: Boot leg, Boot foot and Sole for each foot; the sole is soft rubber.' },
  { id: 'kit/garments/sandals', notes: 'Sandals as an object of pieces: a wooden Sole and a Strap for each foot; quiet and light (FOOTWEAR sandals).' },
  { id: 'kit/garments/gloves', notes: 'Gloves as an object of pieces: a Palm and a Cuff for each hand.' },
  { id: 'kit/garments/scarf', notes: 'A scarf as an object of pieces: a Neck loop and a hanging Scarf end (cloth).' },
  { id: 'kit/garments/belt', notes: 'A leather belt and its brass Buckle (small kit), fitted round his hips (the kit’s A belt).' },
  { id: 'kit/tools/harness', notes: 'A climbing harness fitted on his bones: the Waist strap, a Leg loop round each thigh and the Buckle ring (small kit).' },
  { id: 'kit/tools/hammer', notes: 'A hammer as an object of pieces: Handle, Hammer head and Peen; carried on the belt or in the hand (operator/kitGear.js draws it from this file: its handle’s top at the origin, its length down −y).' },
  { id: 'kit/tools/pickaxe', notes: 'A pickaxe as an object of pieces: Handle and Pick; slung across the back or held (operator/kitGear.js draws it from this file: its handle’s top at the origin).' },
  { id: 'kit/tools/shovel', notes: 'A shovel as an object of pieces: Handle, Grip loop and Blade; slung across the back or held (operator/kitGear.js draws it from this file: its handle’s top at the origin).' },
  { id: 'kit/tools/crowbar', notes: 'A crowbar (a pry bar) as an object of pieces: Crowbar and Crowbar hook; on the belt or held (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/lantern', notes: 'An oil lantern as an object of pieces: Handle (the bail), Frame top, Glass, Frame base and the Light (a light he carries); on the belt or held up (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/torch', notes: 'A torch (a burning brand) as an object of pieces: Torch handle, Pitch head and the Light (its flame, casting no shadow); held up (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/rope', notes: 'A rope coil (30 m) as an object: the Rope coil, slung over the shoulder (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/flask', notes: 'A water flask (1 l) as an object of pieces: Flask body, Neck and Strap; on the belt (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/pouch', notes: 'A pouch as an object of pieces: Pouch body and Flap; on the belt (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/chalk-bag', notes: 'A climber’s chalk bag (small kit) fitted at the back of his hips (the kit’s A chalk bag).' },
  { id: 'kit/tools/radio', notes: 'A handheld radio as an object of pieces: Radio body and Antenna; on the belt (operator/kitGear.js draws it from this file).' },
  { id: 'kit/tools/backpack', notes: 'The soldier’s assault pack, his sculpt’s at the four spacings he is sculpted at, worn at the back point (Pack, Buckles, Webbing straps: his own shader’s materials, operator/wornGear.js), with what hangs on it as its pieces: the radio’s Antenna, the Rope coil and its strap, the rucksack’s Bedroll, the Manpack radio and its Whip antenna (shown by his loadout).' },
  { id: 'kit/weapons/wand', notes: 'A magician’s wand as an object of pieces: Wand, Crystal (its glowing tip) and Grip; held at its grip, the origin (operator/kitGear.js draws it from this file).' },
  { id: 'kit/weapons/staff', notes: 'A magician’s staff as an object of pieces: Staff shaft, the glowing Stone and the Stone band of split wood round it; held at its grip, the origin (operator/kitGear.js draws it from this file).' },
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
