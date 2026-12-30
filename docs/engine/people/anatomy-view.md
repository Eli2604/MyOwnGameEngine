# The anatomy view: the body as skeleton and muscles

Any person can be shown as layers: his skin (with his hair, clothes and kit), his muscles and his skeleton, each on
or off, with an x-ray slider that fades his skin and clothes. The bones and muscles are fitted to his body and
skinned to his rig, so they move with him in every pose and clip. Stage 1 (WP-ANATOMY, FEAT-439, round 341) is the
view in human.html. The body's inside for wounds, x-ray and echo vision is a separate model:
[anatomy.md](anatomy.md).

## Source and licence

- **BodyParts3D 4.0** (the Database Center for Life Science, Japan):
  <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/>. Licence **CC BY 4.0**, checked on
  [its licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) on 2026-12-30. The credit:
  "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International".
- **Its IS-A tree** is the one used. Its muscles are complete enough: the deltoid's and pectoralis major's parts,
  the quadriceps, and the biceps', triceps' and gastrocnemius' heads are all there. The PART-OF tree lacks most of
  the big muscles.
- **Z-Anatomy is not used.** It is built on BodyParts3D but is CC BY-SA 4.0, and some of its parts are CC BY-NC,
  such as the inner ear and the kidney. BodyParts3D already has the skeleton and the major muscles under the
  looser licence. No non-commercial part is fetched: `anatomyFit.js refusedLicence` drops any part marked NC or
  ND, and the test checks the index.
- **Local-only.** The repo keeps CC BY assets out of git. This follows the user's decision of 2026-12-25: there is
  no credits screen ([free asset sources](../free-asset-sources.md#bodyparts3d-and-z-anatomy)).
  - The parts are fetched into the git-ignored `local-assets/anatomy/`, with a `LICENSE.txt` giving the source,
    the credit and the changes.
  - They are never committed, and they are not in `assets/CREDITS.md`, which lists only what the repo holds.
  - human.html shows the credit under the Anatomy group.

## Fetching

```
node scripts/fetchAnatomy.mjs                 fetch what is missing (~143 MB), then bake both rungs (~20 s)
node scripts/fetchAnatomy.mjs --sample 12     a small bake: 12 parts of each kind, plus the joints' bones
node scripts/fetchAnatomy.mjs --fetch-only    the downloads only
```

1. **Downloads.** The script fetches the IS-A element list, its names and its meshes' zip into
   `local-assets/anatomy/src/`.
   - The downloads resume: a file cut short goes on from where it stopped (HTTP Range).
   - A whole file is kept.
2. **Picks.** It keeps:
   - the bones: the concept *bone organ*;
   - the muscles: *muscle organ*, plus the zones and heads the big muscles are modelled as.

   It leaves out:
   - the head's small muscles: the eye's, the tongue's and the palate's;
   - the inner muscles by name: the larynx's and pharynx's, the deep spinal ones, the small muscles of the hand and
     foot, the diaphragm, and the intercostals, which would hide the ribs;
   - anything under 1.2 cm;
   - all organs, vessels and nerves.

   The result is about 191 bones and 277 muscles (`anatomy.json pick`).
3. **Reads.** Each OBJ is read into metres and the figure's axes: x his left, y up, z forward.
   - The source's joints are found from its own bones (`landmarks`):
     - the shoulder, elbow and wrist from the humerus, radius and ulna;
     - the hip, knee and ankle from the femur and talus;
     - the base of the neck from C7, the base of the skull from the atlas, and the crown from the parietal bones;
     - the hand's and foot's ends from the middle finger and the second toe.
   - A part's side comes from where it lies, not from its name. A few of the source's names have their sides
     swapped.
4. **Cuts.** Each part is welded and decimated by `objects/decimate.js`, the decimator `bakeIctFar.mjs` uses. A
   rung's budget for the bones and for the muscles is shared among the parts by their surface (`rungs`):

   | Rung | Bones | Muscles | Total | Size |
   | --- | --- | --- | --- | --- |
   | close | 90k | 90k | ~177k triangles | 2.4 MB |
   | mid | 16k | 16k | ~45k triangles | 0.6 MB |

5. **Writes.** The output is:
   - `index.json`: each part's id, FMA concept, name, kind, group, side, licence, centre and ranges, plus the
     joints and the credit;
   - `close.bin` and `mid.bin`: float32 positions, int8 normals and uint16 local indices (`encodeRung`);
   - `LICENSE.txt`.

## Fitting and skinning

The fit is `src/operator/anatomyFit.js`, plain JS. It runs once per page in the browser, about 0.5 s for both
rungs.

- **Onto the rest pose.** The parts are registered once to the blank person's rest pose (`operator/rig.js REST`,
  the average man with his arms in the rifle pose).
  - **The trunk** is mapped piece by piece up its height (`trunkMap`). Its knots are the source's hip joints,
    shoulder joints, the base of the neck, the base of the skull and the crown. Each knot goes to the rig's height
    there (`anatomy.json trunk`).
  - Across, the hips and shoulders are scaled so the joints land on the rig's thighs and upper arms. In depth, the
    trunk takes the whole man's scale.
  - **Each limb bone** is mapped from the source's joints onto the rig's (`limbFrame`). Along the bone it is scaled
    by the ratio of their lengths. Across it takes the whole man's scale. It is turned the least way from the
    source's hanging arm or leg onto the rig's, then by the rules' `roll`.
  - The hand's end follows the figure's hand's middle (`sculpt.js P.WRc`). The foot's end follows `limbs.footDir`.
  - At every joint both bones' maps give the same point: the elbow is one place on the humerus and the radius, and
    the hip bone meets the femur's head.
- **Bones are rigid.** Each bone is bound whole to one rig bone by its name (`bones.rig`): the humerus to the upper
  arm, the ribs to the chest, L4 and L5 and the pelvis to the hips, the skull's bones to the head. A bone no rule
  names goes to the nearest rig bone.
- **Muscles are skinned between the bones they span.** Each vertex finds the nearest bones of the skeleton (the mid
  rung's, on a 3 cm grid) among its group's candidates (`muscleBones`):
  - an arm muscle: the chest and its own arm's bones;
  - a leg muscle: the hips and its own leg's;
  - a trunk muscle: the trunk's and its side's upper arm.

  It takes the two nearest. The second is blended in while it is within 3 cm of the first's distance, and weighs
  half where they are equally near. So the biceps bends with both the upper arm and the forearm, and the pectoralis
  major's insertion goes with the arm.
- **Each person.** The meshes are bound to his own skeleton (`fig.skel`, bind identity), whose bind is his body's
  (`rig.js setBody`). His height, proportions, sex and age fit the anatomy exactly as they fit his skin: a taller man
  has a taller skeleton, his feet still on the ground.
  - His muscle (`sim/bodyDesign.js muscleOf`) stands the muscles out along their normals by up to
    `look.muscleInflate` (1.2 cm at a bodybuilder's, none at the average).
  - His fat moves only his skin.

## The view

- **human.html's Anatomy group.** The group is in the controls tab, or in the right pane with the body focus. It has
  three checkboxes and a slider:
  - **Skin**: his body, head, hair, clothes and kit;
  - **Muscles**;
  - **Skeleton**;
  - **X-ray**, a slider from 0 to 1.

  The note under them says how many parts there are, with their credit, or "Not fetched: run node
  scripts/fetchAnatomy.mjs". The parts are read the first time a layer is asked for.
- **The link.** `&anatomy=skeleton|muscles|both` turns those layers on with the x-ray at its top
  (`anatomy.json view.xray`). It frames him whole (`view.dist`, the body focus), and the parts are read before the
  first frame. `&xray=0..1` sets the slider.
- **The x-ray.**
  - Each of his own materials fades to 1 − x-ray: transparent, its depth not written.
  - A shared library material's mesh is hidden from `xray.hideShared` up, and all of him from `xray.hideAt`.
  - At 0 every material gets back its own transparency, opacity and depth.
  - While the slider is above 0 the skin's SSS pass is off, because its mask is in the alpha the fade needs
    (`LIVE.figureLadder.sss`).
  - Hidden means his meshes' layers are emptied and given back afterwards, so his own visible switches (LOD, ICT
    head) are left alone.
- **Materials.** The parts use the material library's kinds (`render/materials.js`), the same on WebGL and WebGPU:
  - **bone**: a bone-white;
  - **organic**: a raw red, its fibres stripes in the vertices' colours round the limb's axis (`look.muscle`).

  Nothing is added to the figure's own program, so its WebGPU vertex outputs stay as they were.
- **Cost.** Each figure has two draws per rung: the bones' and the muscles'. The close rung is used within 4 m of
  his chest and the mid rung within 14 m (`rungs.*.within`). Beyond that nothing is drawn.
- **Code.**
  - `src/operator/anatomyLayers.js`: `loadAnatomy`, `AnatomyLayers` (set, update, stats, dispose) and
    `anatomyModeOf`.
  - `src/ui/anatomyPanel.js`: the group and the link.
  - The page's `lab.anatomy` gives `set`, `state` and `stats`.

## Limits

These are also listed in [known limitations](../known-limitations.md#people).

- **Missing muscles.** BodyParts3D has no latissimus dorsi, rectus abdominis, masseter or temporalis. The back's
  sides, the belly's front and the jaw show bone or nothing.
- **The source is one man**, Japanese and about 1.72 m tall. His proportions are fitted to the rig by joints, not by
  the skin's surface.
  - Where the figure's own sculpt differs (the chest's depth, the shoulders' slope), a bone can come near or
    through the skin, or a muscle can sit inside it with a gap.
  - The neck between C7 and the atlas is stretched about 1.2–1.5× to meet the rig's neck and head joints
    (`trunk.neckBase`, `skullBase`).
- **The hand and the foot are rigid.** Each finger's bones follow the hand bone (the rig has no finger bones), so
  the bones do not curl round a grip. They lie along the hand's way, turned the least way from the source's open
  hand, so the palm can face a little off. `limbs.roll` turns it per bone.
- **Muscles bend by linear blending** of two bones. A sharply bent elbow or knee pinches the muscle at the joint,
  as the skin's own weights do.
- **The x-ray on WebGPU.** The fade relies on three's node materials reading the classic material's opacity. If a
  ported figure program ignores it, the skin steps from whole to hidden at `xray.hideAt` instead of fading (the
  lead's shot checks). With the SSS pass on, WebGL's alpha holds its mask, which is why the panel turns the pass
  off.
- **Stage 1 is human.html only.** Still to come:
  - the Rig's and the Objects editor's view;
  - the crowd, which needs a far rung and instancing;
  - the muscles driving the body's bulge and jiggle.
