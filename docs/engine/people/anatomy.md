# Anatomy: the body inside

Every person carries an anatomy (bones, muscles, vessels, organs) that a round, a fragment or a blade goes
through; the wounds it records drive bleeding, shock, pain and the limbs (physiology), and x-ray and echo vision
draw it. The anatomy follows each man's own body ([body.md](body.md): skeleton, muscle and fat). Archetypes and
the Rig: [humans-and-archetypes.md](humans-and-archetypes.md); what else can happen to a body:
[weather-and-harm.md](weather-and-harm.md). The body drawn as real bones and muscles (BodyParts3D, human.html's
Anatomy group): [anatomy-view.md](anatomy-view.md).

## Segments and structures

Every person is 17 segments (head, neck, chest, abdomen, pelvis, the upper arms, forearms, hands, thighs, shins
and feet) plus the structures that do not run along one segment's axis (`STRUCTURES`).
- **Segments**: each a capsule in his own frame (posed as he stands, crouches or lies), with
  - its bone;
  - its muscles as volumes, each a sector of the segment: deltoid, biceps, brachialis, triceps, the forearm's flexors
    and extensors, quadriceps, hamstrings, adductors, calf, tibialis anterior, peroneals, pectorals, serratus,
    latissimus, trapezius, erector spinae, rectus abdominis and the obliques, the neck's;
  - the vessels along it, each by its run (its angle round the axis and its depth where it turns).
  - The trunk's cross-section is an ellipse (depth `dz` × breadth: 31 × 25 cm at the chest).
- **Structures** (moved and scaled with the segment each belongs to):
  - bones: the rib cage (12 ribs a side from their vertebrae round to the costochondral junctions, the costal
    cartilages to the sternum and the costal margin, with intercostal spaces a round can pass between), the
    sternum, clavicles, scapulae, spinous processes, the pelvis's wings, rami, sockets and sacrum;
  - the great vessels: the aorta and its arch, the abdominal aorta to its bifurcation at L4, the iliacs, the
    brachiocephalic, subclavians and axillaries, the carotids' roots, the pulmonary arteries, the venae cavae, the
    brachiocephalic, subclavian, axillary and iliac veins, the common femorals at the groin;
  - the organs as ellipsoids at their size and shape: brain and brainstem, trachea, the heart on its long axis, the
    lungs filling the cage, the liver's two lobes under the right ribs, spleen, stomach, pancreas, kidneys, bowel,
    bladder (a lung is not where the heart or the liver is);
  - the glutes and the iliopsoas.
- **Hits**: a hit is the segment the round is in (`hitAt`; the head and neck are tested before the trunk where the
  trunk's rounded top fills the shoulders), in his own left and right.
- **Wound records** (`e.woundList`): what each wound went through: bones, cartilage, vessels cut, organs, muscles,
  how much they bleed, how deep each was, where it went in, and `junctional` (an artery cut where no limb tourniquet
  reaches it).
- **Path** (`pathThrough`): the segments' bones, vessels and muscles by centimetre steps along the wound (refined to
  a quarter step where one is met); the structures by ray (an ellipsoid's interval, a tube's closest approach), only
  those whose box the wound's way crosses, posed once per body and stance. Cost: a rifle round's way ~50–60 µs in
  node.
- **His own body**: `segmentsOf(B)` and `structuresOf(B)` (cached per body) place everything where his bones put it;
  muscle and fat change the segments' radii (`withTissue`, `tissueAt`): see
  [body.md](body.md#skeleton-proportions) and [body.md](body.md#muscle-fat-and-skin).

**Files:** `src/sim/anatomy.js` (`STRUCTURES`, `segmentsOf`, `structuresOf`, `hitAt`, `pathThrough`, `posed`),
`src/sim/simulation.js` (wounds), `src/sim/bodyHarm.js` (severing)

**Limits (not modelled):** the diaphragm as a sheet (lungs and liver meet at an ellipsoid's edge), the heart's
chambers, the oesophagus, the spinal cord's own effects (a hit spine is a fracture, no paralysis), the ribs as flat
bands (they are round tubes), the trunk's back corners (an ellipse is rounder than a back), the lying pose's depth
(he lies on his back).

History: [PLAN3 phase DQ](../../plans/history/plan3-do-dz.md#phase-dq--the-bodys-anatomy-checked-against-real-anatomy)

## The anatomy reference

The average man is 1.80 m (sim/body.js); his landmarks are ANSUR II's men's means (n = 4,082) scaled by
1.80 / 1.756. Positions are in his own frame standing (y up from his soles, z forward, x his left); they move and
scale with his own body (`segmentsOf`, `structuresOf`). A vessel's place on a limb is its angle round the axis (0
front, +π/2 his left) and its offset (× the segment's radius) along the segment (t 0 at its top), so it scales
with him.

**Bleed rates** (the model's rule): an artery by its cross-section from the femoral's 2.5 L/min at 8 mm (∝ d²,
capped at the heart's 5 L/min); a vein a tenth of an artery its size (~10 mmHg driving it against ~90).

### Landmarks

| Landmark (ANSUR II mean, scaled) | Model |
| --- | --- |
| Chest breadth × depth at the nipples 28.9 × 25.4 cm; nipple height 1.32 m | chest ellipse 31 × 25.4 cm |
| Waist breadth × depth 32.6 × 23.8 cm; omphalion 1.083 m | abdomen 30 × 23.7 cm; aortic bifurcation (L4) 1.085 m |
| Suprasternale 1.474 m | jugular notch 1.46 m |
| Tenth rib (lowest of the costal margin) 1.149 m | rib 10's front end 1.144 m |
| Axilla 1.362 m; acromion 1.477 m; biacromial breadth 42.6 cm | axillary artery to the teres major at 1.33 m; acromion ±0.18 m |
| Iliocristale 1.088 m; trochanterion 0.923 m | iliac crests 1.07 m; hip joints 0.92 m |
| Cervicale 1.555 m; stature 1.80 m | T1 1.475 m (C7 just above); crown 1.80 m |

### Structures

| Structure | Reference position and size | Model | Depth under the skin (model) |
| --- | --- | --- | --- |
| Ribs 1–12 | posterior end at their vertebra, falling forward; 1–7 to the sternum by cartilage, 8–10 to the cartilage above (costal margin), 11–12 floating; ~13 × 6 mm | tubes r 6.5 mm (+3 mm a round's half width); a frontal round at the midclavicular line meets a rib or cartilage ~65 % of the time, from the side ~80 % | 3–5 cm in front (chest wall at the 2nd–5th intercostal space ~4–5 cm), ~3 cm at the side |
| Sternum | jugular notch (T2/3) to the xiphoid (T9–10), ~18–20 cm; manubrium ~5 cm wide, body ~3 cm | 1.46 → 1.25 m, tilted forward going down | ~1.5–2.5 cm |
| Clavicle | S-shaped, sternum to acromion, ~15 cm, ~13 mm thick, subcutaneous | tube r 6.5 mm | < 1.5 cm |
| Scapula | on ribs 2–7 behind, medial border ~6 cm from the midline; spine to the acromion | plate 9 × 14 cm, its spine and neck | ~1–2 cm |
| Spine | thoracic bodies ~4–6 cm in front of the back's skin, the lumbar bodies deeper (lordosis) | thoracic column 5 cm, lumbar 3.5 cm behind the trunk's axis; spinous processes behind | ~3–7 cm from behind |
| Brachial artery | from the teres major's lower border down the medial bicipital groove (between biceps and triceps) to the cubital fossa, medial to the biceps tendon; ~4–4.5 mm | medial: angle −1.6 → −0.4 (his own side), offset 0.55 → 0.45; 4.4 mm, 0.76 L/min | ~2–3 cm |
| Axillary artery | from the 1st rib's outer border through the armpit to the teres major; ~6–7 mm; junctional | tube 7 mm, 1.9 L/min, junctional | — |
| Subclavian artery | over the 1st rib behind the clavicle; ~8–9 mm; junctional | tube 9 mm, 3.2 L/min, junctional | ~3–5 cm from the front |
| Aorta | root by the heart, arch at the sternal angle, down the left of the spine, hiatus at T12; 28–31 mm thoracic | 29 → 23 mm, 5 L/min | — |
| Abdominal aorta | on the lumbar bodies a little left, to its bifurcation at L4 (the navel); suprarenal ~17 mm, infrarenal ~14 mm, < 20 mm | 21 → 17 mm, 5 L/min | ~11 cm from the front |
| Iliac arteries | common ~10 mm to the sacroiliac joint, external ~8 mm to the inguinal ligament | 10 mm (3.9 L/min), 8 mm (2.5), internal 6 mm | — |
| Common femoral artery | from the inguinal ligament's midpoint to the profunda's origin (~4 cm), on the pubic ramus; junctional | tube 9 mm, 3.2 L/min, junctional | ~5 cm |
| Femoral artery | anteromedial in the femoral triangle, medial and deeper down the adductor canal under the sartorius, through the adductor hiatus; 5–9 mm | angle −0.45 → −1.25 → −1.9, offset 0.7 → 0.45; 7 mm, 1.9 L/min | ~4–5 cm mid-thigh |
| Deep femoral artery | posteromedial, deep, by the femur | 5 mm, 1.0 L/min | — |
| Popliteal artery | behind the knee, deepest structure of the fossa; ~6.9 mm | angle ≈ π (behind), 6.6 mm, 1.7 L/min | ~3–4 cm from behind |
| Tibial arteries | anterior on the interosseous membrane, posterior behind the medial malleolus; ~2.5–3 mm | 2.6 and 3 mm | — |
| Radial, ulnar arteries | front of the forearm, the radial on the thumb's side; ~2.5 mm | 2.4 and 2.6 mm | — |
| Carotid, jugular, vertebral | the carotid ~2–3 cm off the midline in the carotid sheath, the jugular lateral to it, the vertebral in the transverse foramina | 6.8 mm (1.8 L/min), 12 mm vein, 4 mm (0.6) | ~2 cm |
| Venae cavae | superior right of the ascending aorta into the right atrium; inferior right of the aorta, through the liver; 20–25 mm | 20 and 22 mm | — |
| Heart | ~12 × 9 × 6–7 cm, behind the sternum's body, its apex in the left 5th intercostal space at the midclavicular line | ellipsoid 13 × 9.6 × 8 cm on its long axis, ~0.52 L | ~3.5 cm |
| Lungs | apex 2–3 cm over the clavicle's medial third to the diaphragm (6th rib in front, 10th behind), mediastinum to the ribs; ~2–3 L each | 2.0–2.1 L each, not where the heart, liver, spleen or stomach are; ~59 % of the cage's cross-section at 1.33 m (inside the ribs, 23 × 17 cm) | ~2.5–4 cm |
| Liver | right upper quadrant under the right dome (5th rib) to the costal margin, the left lobe across the midline; ~1.5 L, ~21 cm across | right lobe 13 × 14 × 14 cm, left lobe; 1.5 L | ~4 cm from the front and the side |
| Spleen | left 9th–11th ribs, mid-axillary; ~12 × 7 × 4 cm, ~150–200 mL | 0.21 L | ~3 cm from the side |
| Kidneys | T12–L3, the right lower; ~11 × 6 × 3.5 cm | 11 × 5.6 × 3.6 cm, 0.12 L | ~5 cm from the back |
| Stomach, pancreas, bowel, bladder | left upper quadrant; across L1–L2 behind the stomach; the abdomen below; behind the symphysis | ellipsoids | bowel ~4 cm from the front |
| Brain, brainstem | ~1.3–1.4 L; the brainstem at the skull's base | 1.42 L; the brainstem (instant, as the brain) | ~1.5–3 cm |
| Pelvis | iliac wings to the crests, the sacrum, the pubic rami to the symphysis, the ischium, the acetabulum | plates, tubes, the hip joint | ~5–7 cm from the front |
| Muscles | the main groups as the atlases place them | sectors of the segments (front, sides, back; deep or superficial), the glutes and psoas as volumes | — |

### Bones

A round or a fragment that meets a bone breaks it; the threshold below is the energy a blade's cut needs to take
the part off.

| Bone | Model threshold (J: a cut's, sim/bodyHarm.js `severChance`) | Reference |
| --- | --- | --- |
| Femur | 600 | dynamic three-point bending: 458 ± 95 N·m (Funk et al. 2004), 412 N·m (Kerrigan et al. 2003), ~4.3 kN |
| Tibia and fibula | 400 | lower than the femur's (the same studies' leg tests) |
| Humerus, radius and ulna | 220, 160 | — |
| Pelvis | 900 | side impact 7–13 kN for men (sim/injury.js: 5 kN fractured, 10 kN unstable) |
| Ribs | 40 | a rib's dynamic bending: lateral specimens stronger than anterior (Kemper et al. 2007) |
| Clavicle, sternum, scapula | 60, 120, 150 | — |
| Skull | 80 | sim/injury.js: HIC ≈ 1000 (a 5.5 m/s impact) a fracture |

### Bleeding and the drill

- A tourniquet works only on a limb and only above the cut (`physiology.js tourniquetable`: a limb's wound, not
  `junctional`): the brachial, the femoral below the profunda, the popliteal, the tibials, the radial and ulnar.
- Junctional bleeds (the common femoral at the groin, the external iliac, the axillary in the armpit, the
  subclavian, the carotid at the neck's base) and the trunk's (the aorta, the venae cavae, the iliacs) need packing
  and pressure (TCCC: the axilla, the groin and the neck's base are junctional; packing with a hemostatic dressing
  and pressure).
- The aorta, the venae cavae and every artery do not clot shut; the other veins clot.

### Sources

ANSUR II (Gordon et al. 2014, *2012 Anthropometric Survey of U.S. Army Personnel: Methods and Summary Statistics*,
NATICK/TR-15/007; the men's public data, https://www.openlab.psu.edu/ansur2/, the means computed from it); Gray's
*Anatomy of the Human Body* (20th ed., 1918, public domain: the ribs, the sternum, the scapula, the vessels'
courses); Kenhub, *Brachial artery* (https://www.kenhub.com/en/library/anatomy/brachial-artery) and *Medial
bicipital groove* (https://en.wikipedia.org/wiki/Medial_bicipital_groove); Radiopaedia, *Abdominal aorta* and
*Aorta* (https://radiopaedia.org/articles/abdominal-aorta-1, https://radiopaedia.org/articles/aorta: L4, 28 mm
thoracic to < 20 mm infrarenal); normal abdominal aortic and iliac diameters
(https://pmc.ncbi.nlm.nih.gov/articles/PMC9692199/: 16.8 mm suprarenal, 13.6 mm infrarenal); the level of the
bifurcation (https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12427873/: L4 in 68.5 %); brachial diameter ~4.4 mm
(flow-mediated dilation studies, e.g. https://pubmed.ncbi.nlm.nih.gov/29195110/); the common femoral 5–9 mm
(StatPearls), the popliteal 6.9 mm (reference values); Funk, Kerrigan, Crandall 2004 and Kerrigan et al. 2003 (femur
bending: https://pmc.ncbi.nlm.nih.gov/articles/PMC3217417/); Kemper et al. 2007, *The Biomechanics of Human Ribs*
(https://saemobilus.sae.org/content/2007-22-0011); junctional hemorrhage and packing (NCBI Bookshelf
https://www.ncbi.nlm.nih.gov/books/NBK597371/, the TCCC guidelines); a femoral arterial puncture losing 18.8 % of
the blood volume in 45 s (swine, https://pmc.ncbi.nlm.nih.gov/articles/PMC3786550/). The organ sizes are the
anatomy texts' usual adult values.

**Files:** `src/sim/anatomy.js` (the values), `src/sim/bodyHarm.js` (`severChance`), `src/sim/physiology.js`
(`tourniquetable`), `src/sim/injury.js`

History: [PLAN3 phase DQ](../../plans/history/plan3-do-dz.md#phase-dq--the-bodys-anatomy-checked-against-real-anatomy)

## Physiology: what the wounds do

`sim/physiology.js`:
- **Blood** (~5 L): each wound bleeds at what it cut (the common femoral ~3.2 L/min, the femoral ~1.9, an organ its
  rate, flesh a little). What is not arterial clots in a minute or two; moving keeps it open. Its drops fall from
  where the wound is now (sim/wounds.js `woundPoint`): standing, where it went in; lying (down, dead, crawling,
  prone, thrown), near the floor under it (`LYING_WOUND` 0.22 m); on a ragdoll, its bone (FEAT-242).
- **Shock** by the share lost: class II past 15 %, III past 30 %, IV past 40 % (down, unconscious); past half he
  dies. A round through the brain or the heart kills at once.
- **Pain** from fractures, organs, flesh and blows fades over minutes; pills and morphine ease it. Pain and shock
  spoil his aim (`m.painK`).
- **Limbs** (`m.limbs`): a broken bone leaves 0.15, a round through the muscle 0.5. An arm under half takes the
  rifle away (the knife stays); a leg under 0.4 limps, both crawl. A splint gives some back. A tourniquet stops the
  bleeding, and over half an hour the limb goes with it.
- **Treatment** follows the drill (`treatNext`): massive bleeding first (a tourniquet on a limb, packing elsewhere
  and for a junctional bleed: the groin, the armpit, the shoulder, the neck), then bandages, a splint, something for
  the pain, from the kit (`MED_KIT`: an IFAK, a medic's bag).
  - Self-aid: a man with a limb's artery bleeding (not junctional), a tourniquet and a good arm puts it on himself.
  - The casualty drill's first aid treats by the drill with the rescuer's kit.
- The simple fields (`bleed`, `canFire`, `speedFactor`, `crawling`) are kept, worked out from this.

**Files:** `src/sim/physiology.js` (`treatNext`, `MED_KIT`, `tourniquetable`)

## X-ray and echo vision

See into people, through their clothes and through walls.
- **X-ray**: a radiograph: greys added up where they overlap (the denser, the brighter) over the scene darkened (one
  draw over the screen). The soft tissue translucent, brightest where it is thickest, rounded (capsules); the bones
  in their shapes, bright at their edges (the cortex): the skull with its face and jaw, the cervical, thoracic and
  lumbar vertebrae, the ribs curving round from the spine to the sternum, the clavicles and scapulae, the pelvis's
  wings, sacrum and rings, long bones swelling to their ends (two in the forearm and the shin, the femur's neck and
  head), the hands' and feet's small bones; a broken bone marked red. Each segment's bones are one mesh, posed point
  by point into the stance.
- **Echo**: an ultrasound look: arteries in muted red, veins in muted blue, glowing softly through each other with
  a speckle; the organs, muscle and fat as soft shells; the vessels wander along their run, narrow toward their
  ends and send off side branches; a bleeding wound pulses where it went in.
- **What they wear and carry** (`dressForVision`, operator/rig.js `visionKit`, render/enemies.js): drawn see-through
  after the darkening, graded by density. In the x-ray metal (plate, a helm, the weapons) is a pale translucent
  shell, brightest edge-on, faint face-on so the skull shows through; cloth and polymer fainter; in the echo all but
  gone. Their own materials come back at off (`VISION.mode`, set by `AnatomyVision.setMode`).
- **His own body**: each man's figure is built for his body (`e.body`; `figure(mode, stance, body)`): a tall man's
  skeleton is drawn tall.
- **Cost**: a figure is one mesh per see-through material (`mergeByMaterial`: 2 draws x-ray, 5 echo). The Rig's is
  skinned to his bones (operator/rig.js `showAnatomy('xray' | 'echo' | 'off')`: each segment's vertices wholly on its
  bone, the limbs turned from the anatomy's standing axis onto the bone's), so it follows every clip. The world's
  vision draws a man further than `LOD_FAR` (14 m) with a coarser build (`DETAIL`: fewer sides to the bones, vessels
  and organs, ~half the triangles).

**Use:** **Y** in the walk-through cycles normal / x-ray / echo; `?vision=xray|echo`; a film camera's **Vision**;
the Rig's Body tab (x-ray and echo on the figure).

**Files:** `src/render/anatomyVision.js` (`AnatomyVision`, `VISION`, `dressForVision`, `mergeByMaterial`,
`anatomyGroups`, `LOD_FAR`, `DETAIL`), `src/operator/rig.js` (`showAnatomy`, `visionKit`), `src/render/enemies.js`

**Limits:** the world's x-ray and echo draw the anatomy's simple pose per stance (standing, crouched, lying): the
arms hang at the sides even when the figure holds its rifle up (only the Rig's figure is skinned to the animated
bones). Driving it from the figure's animated bones would fix it.
