# The AAA plan: what is still in the way, and what to integrate rather than build

Written 2026-12-11 (branch `aaaPlan`) in answer to the user's question: *"make a plan for what's still in the way,
what source information or opensource tools do you need to be able to make it AAA?"*

**How to read it.** Each area gives the gap today (with its evidence: a screenshot in
[docs/showcase/shots](../../showcase/shots), a PLAN3 phase verdict, a line of the old [TODO](TODO.md), now in section 8), the target (what AAA
means there, against a named game or reference), the sources and tools that would close it (licence checked
2026-12-11 on the licence page or LICENSE file itself; "secondary" where the site refused automated reads), what we
build ourselves, the cost by tier, and a priority. The ordered roadmap, the decisions the user needs to make and a
licence table of everything proposed come at the end.

**The ground rules kept** (from [assistant-architecture](../../engine/assistant-architecture.md) and the memory notes):
procedural first; the engine's code stays plain ES modules in the browser with **no new npm dependencies** (a small
permissively licensed file may be *vendored*, with its licence beside it, if the user agrees: decision D2); anything
that needs a big GPU (TRELLIS.2, image-to-material models, Audio2Face) is an **offline tool or a separate service**,
never linked in; copyleft tools (Blender GPL, MakeHuman AGPL, OpenMVS AGPL) are used only as separate programs whose
*outputs* (CC0 or our own) come in; the laptop's integrated GPU gets the best baseline it can run (medium), a discrete
GPU more (high, ultra), per-character detail by distance (render/people.js ladder).

**The one-line verdict.** The engine has the *systems* (one material library with scanned CC0 sets, GTAO, bloom,
SMAA, PMREM, a ladder for people, grooms, cloth, feathers, trees in detail, volumetric clouds); what keeps it from
reading as AAA is mostly **(1) the people's base data** (a hand-made head and skin with no scanned detail, hair from
1.2 cm cells, cloth with no weave), **(2) the light** (no indirect light: anything in shade goes near-black, no
temporal AA so fine things shimmer or are dithered), and **(3) the renderer's age** (three r169: most of three's
AAA-grade passes, TRAA, SSR, SSGI, contact shadows, probe grids, arrived in r170–r187 and most of them for the
WebGPU/TSL renderer only). Free, open data closes most of (1); our own work, guided by open papers, closes (2);
(3) is an upgrade the user has to decide on.

---

## 1. What is in the way, by area

### 1.1 People: faces, eyes, teeth

**Gap.** [04-groom-01-face.jpg](../../showcase/shots/04-groom-01-face.jpg),
[04-groom-03-garments.jpg](../../showcase/shots/04-groom-03-garments.jpg): the face sliders on the base head read as a
caricature at a close-up (eyes too large and staring, a hard nasolabial line, a long woman's head); no scanned or
high-frequency base, no detail normal per region (the old TODO "The MCP test drive's look, against photoreal": AAA-1). The far face
is the low sculpt's painted one, no baked texture of his own face; the tongue has no shapes of its own (PLAN3 ET
*Left*). No tool for the face's own brushes (FR gaps). Lips by sound, wrinkles, beards (BV) are approximations.

**Target.** The Last of Us Part II / Hellblade II at gameplay distance; a MetaHuman at a close-up. Concretely: a
head with real proportions from scanned data; pores and fine wrinkles from a detail normal per region (forehead,
nose, cheeks, lips) that stretch and compress with expression (wrinkle maps); eyes with a refracting cornea, an
iris with depth (parallax), a limbal ring, a wet meniscus and caruncle, eye occlusion (the lids' shadow on the
ball); teeth and gums with SSS; a FACS-like expression set (about 50 shapes) driven by clips, by the voice and by
a webcam. And the face lives in every state and interaction: the pupils widen and narrow with fear, anger, pain and
light; the eyes move (the gaze on what he attends to, saccades, blinks, the lids with the gaze); the mouth follows
speech (visemes from the voice) over the emotion on the face (anger, a smile, fear, surprise, pain, disgust, sadness);
and who or what he interacts with shows on the face (a person, an object he handles, a threat). The head is a piece of
the body: a head imported as a mesh (.glb, a scan or the user's own sculpt) replaces the base head, fitted at the neck
and rigged to the head and neck bones and the face's controls, so one body can wear any head. His voice changes with
his emotion as his face does, in spoken lines and in the vocal sounds alike.

**What is genuinely unavailable as open source.** High-quality *scanned* heads are almost all non-commercial
(FaceScape, FaceVerse, NPHM, FLAME's non-"Open" models, Digital Emily 2, the 3D Scan Store free heads). MetaHuman's
assets are not open: Epic's licence (widened in 2025 to allow use outside Unreal; not re-verified here) is a
proprietary EULA and its raw files cannot go into a public repo.

**Best legal sources.**
- **ICT-FaceKit light model** (USC ICT, **MIT**, verified): a production head topology with 100 identity modes and
  53 expression blendshapes close to ARKit's 52, plus eye and teeth geometry. The best open *structure*: identity
  sliders that stay human (a statistical space, not free sliders) and a FACS set that maps 1:1 to MediaPipe's
  ARKit-style output. Untextured.
- **MakeHuman / MPFB system assets** (**CC0**, verified; the programs themselves are AGPL/GPL, so offline only):
  base mesh, eyes, teeth, tongue, eyebrows 01, eyelashes 01, skins 01–03, visemes and "faceunits".
- **Lee Perry-Smith head scan** (Infinite Realities, **CC-BY 3.0**, verified in three.js's repo): 4K colour,
  normal, displacement. A real person's likeness, so use it **for its pore and wrinkle detail only** (baked into
  tiling region maps), not as a face to show (decision D4).
- **FLAME 2023 Open** (**CC-BY 4.0**, verified): a second parametric head space if ICT's identity modes are too
  narrow; cite the paper.
- **Blender Studio Human Base Meshes** (**CC0**, secondary): clean sculpting bases (heads, hands, feet).
- Commercial option, not open (decision D10): a head scan bought with a commercial licence (e.g. 3D Scan Store,
  Texturing.xyz micro-detail), kept out of the public repo.

**What we build.** A new base head for operator/rig.js's sculpt: ICT topology fitted to our skeleton (eyes, jaw,
neck seams), its identity modes behind the face sliders (setAgentLooks face, the Rig's face panel, the MCP tool)
with limits from the PCA's own variance (no caricature), its 53 shapes as the face's life (`uFL`, `uFM`) and
the visemes; a per-region detail normal set (pores, fine lines) baked from the Lee Perry-Smith displacement and
procedural pores, blended by wrinkle masks from the expression weights; the eye shader (below); a far-face bake
per person (the face's own albedo and normal into the low rung). A face brush tool over the same mesh (FR's gap).

**Cost.** The ICT mesh is ~26 k vertices for the full face: the close rung only (ultra 8 within 9 m, high 5), the
near rung a decimated copy, the far rung a baked texture on the low sculpt. Shapes on the GPU as a morph texture:
~0.1 ms a face on the laptop (estimate, to measure). Laptop: one close face at medium.

**Priority: 1** (the teaser and every Rig close-up; highest impact, L effort).

### 1.2 People: skin

**Gap.** [03-body-05-skin-close-rung.jpg](../../showcase/shots/03-body-05-skin-close-rung.jpg): plastic-smooth at the
close rung (pores and subsurface do not show), a soft line across the upper chest where the bare body's layers
meet; visible faceting on the torso in 04-groom-01; the fine body hairs a sheen, sweat beads missing (ET *Left*).

**Target.** Skin that scatters light (red bleed at shadow edges, glowing ears and nostrils against the light),
two specular lobes (oily sheen and rough skin), micro-detail that holds at a hand's breadth, cavity occlusion.

**Sources.**
- Technique, open references: d'Eon & Luebke, *Advanced Techniques for Realistic Real-Time Skin Rendering*, GPU
  Gems 3 ch. 14 (free online at developer.nvidia.com/gpugems); Penner, *Pre-Integrated Skin Shading*, SIGGRAPH 2011
  Advances; Jimenez et al., *Separable Subsurface Scattering* (2015) and *Next-Generation Character Rendering*
  (GDC 2013, iryoku.com); Filament's *Physically Based Rendering* (Apache-2.0 docs) for the lobes; Unreal's
  "Subsurface Profile" and MetaHuman skin documentation as references only.
- Code: **separable-sss** (Jorge Jimenez, BSD-2-style, verified, with a **required attribution line in the
  binary/credits**): a reference to port, a screen-space blur by a skin mask.
- Data: MakeHuman skins (CC0) as albedo bases (we already paint ours; their value is the regions' colour
  variation); procedural pores (safest, no data), Lee Perry-Smith's displacement for real pore statistics.

**What we build.** On the operator program (one program, by the ladder): pre-integrated diffuse (a LUT, cheap,
every tier from low) + a dual-lobe specular + detail normals (1.1); on high and ultra, a separable SSS pass on a
skin stencil/mask in render/post.js (two 1-D blurs at half resolution), with the attribution line in CREDITS; a
transmission term for thin parts (ears, nose, fingers) from the thickness the sculpt knows. The chest seam: one skin
mesh or a matched normal at the layers' join (operator/rig.js).

**Cost.** Pre-integrated: a texture lookup, ~0. Separable SSS: ~0.6–1.0 ms at 1080p on a discrete GPU, ~1.5 ms at
half resolution on the laptop (estimates; Jimenez reports ~0.5 ms at 720p on 2012 hardware): high and ultra only.

**Priority: 2** (with 1.1; M).

### 1.3 People: hair, beards, eyebrows, body hair

**Gap.** TODO (now AAA-3): short hair and the shells read as square tiles at a close-up (the 1.2 cm groom cells,
[04-groom-01-face.jpg](../../showcase/shots/04-groom-01-face.jpg): the hairline is a noisy fringe of dots); body hair
at 0.08 reads as a pelt; a long-haired groom's cards hang over the face (ET). The strands' budget is the close
rung's.

**Target.** Strand-like hair: clumps with flyaways, a soft root-to-tip silhouette, two highlights (primary white,
secondary tinted, shifted along the strand), self-shadowing and depth (dark interior), no alpha sorting artefacts.
Reference: The Last of Us Part II's hair cards; Frostbite's strand hair (Tafuri, *Strand-based Hair Rendering in
Frostbite*, SIGGRAPH 2019 Advances) on ultra.

**Sources.**
- Shading: Kajiya-Kay (1989); Marschner et al., *Light Scattering from Human Hair Fibers* (SIGGRAPH 2003); the
  Scheuermann (ATI) practical two-lobe model; d'Eon's energy-conserving model; Unreal's hair shading docs (reference).
- Code to port, not link: **TressFX** (AMD, **MIT**, verified; DX12/Vulkan) for strand simulation, shading and
  order-independent transparency; **frostbitten-hair-webgpu** (scthe, **MIT**, verified; raw WebGPU) for the
  software-rasterised strands, a WebGPU-era option.
- Data: MakeHuman **Hair 01, Eyebrows 01, Eyelashes 01 (CC0)**, Hair 02/03 (CC-BY); no open commercial hair-card
  library or strand dataset exists (USC-HairSalon and Hair20K research-only, CT2Hair CC BY-NC).

**What we build.** The groom (operator/hairGroom.js) generates **cards from its guide strands** instead of cells:
clumped ribbons with an atlas of strand textures we render ourselves from procedural strands (a "hair card bake",
like a groomer's tool), alpha-to-coverage plus dithered coverage resolved by TAA (roadmap A2); the two-lobe shader
with a tangent shift and a depth/opacity map for self-shadow; strands (line or ribbon geometry) only for the close
rung on ultra; eyelashes and eyebrows as cards from the CC0 sets. Body hair: a fuzz term in the skin shader plus
sparse cards, not a shell pelt.

**Cost.** Cards: ~20–40 k triangles a head, one draw; ~0.3 ms a close head on the laptop (estimate). Strands on
ultra: 10–20 k strands, ~1–2 ms on a discrete GPU.

**Priority: 3** (L; depends on A2 TAA for the dithered coverage).

### 1.4 People: body and hands

**Gap.** FH *Left*: the lumps are eight springs, not a soft skin; the muscle view is the skin drawn red; the crowd
rung has no build. The hands in 04-groom-01 are long and claw-like at a close-up, nails missing.

**Target.** Anatomically right proportions and hand shapes, corrective shapes at the shoulders, elbows, knees and
fingers (no candy-wrapper twist), nails, knuckle creases.

**Sources.** Blender Studio **Human Base Meshes (CC0)** for the hands' and feet's forms; MakeHuman base and its
proportions targets (CC0); anatomy references (open: *Anatomy for Sculptors* is not open; use Wikimedia Commons
public-domain plates, e.g. Gray's Anatomy 1918 plates, public domain).

**What we build.** Hands re-sculpted on the CC0 base; pose-space corrective shapes driven by joint angles (our
sculpt, render/sculpt.js); the crowd rung baked per build (3 builds). **Priority: 6** (M).

### 1.5 Clothing and cloth

**Gap.** [04-groom-03-garments.jpg](../../showcase/shots/04-groom-03-garments.jpg) and
[teaser-p05.jpg](../../showcase/shots/teaser-p05.jpg): the patterns' cloth reads as smooth coloured plastic (no weave,
no seams, few folds); **the body and the trousers poke through the jacket** (the dark patches at the hem and the
shoulder); the boots' shell did not show in the Rig. The clothes by patterns do not move with the jiggle (FH).
No cloth can be set sheer: voile, organza, chiffon and gauze — every garment material is opaque (operator/clothFigure.js
FABRICS has cotton, denim, wool, knit, canvas, nylon, silk and leather only).

**Target.** Fabric you can name at a glance (denim, cotton twill, ripstop nylon, leather), seams with stitching and
piping, wrinkles where the body bends, no clipping, and sheer cloth you can see through: voile, organza, chiffon and
gauze. A fabric's openness is set per fabric: the body and the garment under it show through, light passes through the
weave (backlit at the edges), it is layered over opaque cloth, clings a little and turns darker and heavier when wet.
Reference: Red Dead Redemption 2's clothing.

**Sources.** **Poly Haven fabrics (CC0**, 43 sets: denim, cotton, wool, fleece, knit, leather, velvet, satin…) and
**ambientCG's Fabric category (CC0)** into the material library (render/materials.js, render/pbr.js layers, the
same fetch-and-pack script as assets/textures); stitch, seam and zip trims drawn procedurally; Material Maker (MIT,
offline) for weaves we cannot find. Technique: wrinkle maps blended by compression (the cloth solver knows the
strain), Filament's cloth BRDF (sheen, Charlie distribution: Apache-2.0 docs; three's MeshPhysicalMaterial has
`sheen` already).

**What we build.** A fabric layer per garment pattern (operator/clothFigure.js) with a real-world tile size, a
seam/stitch decal along each pattern edge (the panels' edges are known), a strain-driven wrinkle normal; a
**skin-under-garment mask** (the body's triangles under a closed garment hidden or pushed in: fixes the
poke-through, the teaser's worst artefact); sheen on the cloth's material; **sheer fabrics** (voile, organza, chiffon,
gauze): a `sheer` value on each fabric in FABRICS (opacity or transmission, the weave's open gaps), drawn over the skin
and the garment under it (the close rung's mask, or the layers drawn inside first), light through the weave at the
edges, the cloth's mass and cling by it.

**Cost.** The mask and the fabric maps are free at run time (a texture array layer). **Priority: 2** (the clipping
fix is S and first; fabrics M).

### 1.6 Animals: fur and feathers

**Gap.** FQ's verdict: *"Not AAA yet: at a metre the plumage still reads as layers of like cards (rows banded by
their lift and shading, a shingled look on the small birds), with no occlusion between the layers; from above the
eagle's small coverts read as rows of planks."* FK: the cards cast no shadow of their own. Fur on the dogs: shells.

**Target.** A groomed feather coat (feathers by tract, sizes and directions varied, occlusion between layers); fur
with clumps and a silhouette. Reference: Red Dead Redemption 2's animals; Horizon Forbidden West's birds.

**Sources.** No open fur or feather strand dataset exists. References: Smithsonian **CC0** bird specimens
(3d.si.edu; check each model's badge: some are "usage conditions apply"); Poly Haven fur textures (CC0); papers:
*Real-Time Fur over Arbitrary Surfaces* (Lengyel et al. 2001), Unreal/Frostbite fur and feather talks (reference).

**What we build.** FQ's own next step: the feather coat as a groom (the cards' sizes and directions by feather
tract), a cheap layer occlusion (a darkening by depth in the coat), the shadow-only pool of the nearest birds;
the fur on the hair cards' system (1.3) so dogs share it. **Priority: 8** (M; after 1.3).

### 1.7 Foliage and trees

**Gap.** [01-terrain-b.jpg](../../showcase/shots/01-terrain-b.jpg), [02-house-play.jpg](../../showcase/shots/02-house-play.jpg),
[07-team-at-the-house.jpg](../../showcase/shots/07-team-at-the-house.jpg): the broadleaf crowns one size and shape
(lollipops, flat-bottomed "mushroom" crowns); the grass sparse white-tipped blades over dark soil (it reads as
stubble); FJ *Left*: no parallax or displaced bark (16 flat sides close up), noise not scanned bark, ivy only on the
bole.

**Target.** Ghost of Tsushima / Red Dead Redemption 2: dense, varied grass with colour variation and clumps,
crowns built from branches (gaps, sky holes, a ragged silhouette), translucent leaves, wind in three levels (trunk,
branch, leaf flutter), far trees as impostors that match.

**Sources.**
- **Poly Haven plants, trees and ground cover (CC0**: 57 plants, 20 trees, 32 ground-cover scans): leaf, twig and
  grass-clump atlases (baked to cards), bark (24 bark textures).
- **EZ-Tree** (Dan Greenheck, **MIT**, three.js, verified; its bundled textures have no stated licence, so not
  those) as a reference/port for branch structure; **proctree.js** (**BSD-3**) likewise. SpeedTree is not open;
  Blender's Sapling add-on is GPL (offline only); The Grove is commercial.
- **octahedral-impostor** (agargaro, **MIT**) for far trees, after Ryan Brucks's *Octahedral Impostors* (2018).
- Quixel Megascans on Fab: free again since Nov 2026 under the Fab licence, **not open** (no standalone
  redistribution; a web build exposes the files): keep out of the public repo (decision D8).

**What we build.** Crowns from a branch graph (render/trees.js already grows trees by kind: the crown's leaf cards
placed along twigs, not on a sphere), size and shape variety per tree, leaf atlases from the CC0 scans; grass as
clumps (several blades, bent, colour by blade and patch) at a density by tier; parallax occlusion on the bark close
up (FJ's next step); octahedral impostors baked per kind for the far rung.

**Cost.** Grass at the right density is the classic budget item: clumps instanced, ~0.8 ms at medium on the laptop
for 150 k blades (estimate); impostors cut far trees to 2 triangles each. **Priority: 4** (L, high impact on every
outdoor scene).

### 1.8 Terrain and ground

**Gap.** TODO (now AAA-7): *the terrain's edge a cliff into the base plane*; [01-terrain-b.jpg](../../showcase/shots/01-terrain-b.jpg)
the paths flat dark textures with hard edges, the horizon a flat plane; CW/CX: the looks not judged, browser
captures dark.

**Target.** A horizon that continues (low-detail far land or a backdrop), blended material transitions (height-based
blending, not lines), displacement or parallax on paths and rock, macro variation that kills tiling at a distance.
Reference: Horizon Forbidden West, Microsoft Flight Simulator's ground at low altitude.

**Sources.** Poly Haven / ambientCG (CC0) at 2K for high and ultra (we ship 1K now); erosion: **SimpleHydrology /
SoilMachine** (Nick McDonald, **MIT** stated in the README only: ask or treat as reference) for the maths; Gaea and
World Machine are proprietary. Papers: Mei et al., *Fast Hydraulic Erosion Simulation and Visualization on GPU*
(2007); height-based texture blending (Mikkelsen / the "height blend" of Andrey Mishkinis, 2013). Clipmaps:
Losasso & Hoppe, *Geometry Clipmaps* (2004); geo-clipmap (tschie, MIT) as a reference.

**What we build.** A far-land ring around every scene (the terrain's edge carried out to the horizon at a coarse
LOD, faded into aerial perspective), height-blended layers with the scans' height channel (we already pack height in
`nh.jpg`), parallax occlusion on the near paths, the erosion pass in the Terrain editor (sim side). **Priority: 5** (M).

### 1.9 Water

**Gap.** TODO (now AAA-6): *the pond's water a flat grey disc at dusk*; ER *Left*: no refraction of what is behind; CX: one
shore wave of the peak period.

**Target.** Small water: depth-tinted absorption, refraction, Fresnel reflection of the sky and the banks, ripples
from wind and rain, a soft shoreline. The sea: FFT waves with cascades, foam from the Jacobian, subsurface glow in
the crests. Reference: Sea of Thieves, Assassin's Creed IV.

**Sources.** Tessendorf, *Simulating Ocean Water* (2001); **web-ocean** (noniv, **MIT**, WebGPU/WGSL, 6 cascades) to
port into TSL compute later; **waves** (David Li, MIT, WebGL) and **fft-ocean** (jbouny, MIT, 2015) as WebGL
references; three's Water/Water2 (MIT, in r169) for the planar case.

**What we build.** One small-water shader for ponds, puddles and rivers (render/waterSurface.js) that reads the scene
depth and colour (refraction, absorption by depth), the sky/probe for reflection, wind and rain ripple normals;
screen-space reflection (A5) on high and ultra (**done on its branch**: AAA-14, WP-SSR, 2026-12-25,
[screen-space reflections](../../engine/rendering/reflections-and-mirrors.md#screen-space-reflections-aaa-14)); the sea's FFT cascades on the WebGPU path (A15). **Priority: 6** (M).

### 1.10 Buildings, props and materials

**Gap.** [02-house-play.jpg](../../showcase/shots/02-house-play.jpg): the farmhouse a brick box (no roof overhang,
sills, frames, gutters), its windows flat mirrors of a smudged sky map (EQ *Left*: windows, paint, glass, chrome stay
on the sky's map), dark blotches over the brick; CT *Left*: imported models' normal and roughness maps not used.

**Target.** Architecture with trims (eaves, sills, lintels, frames, downpipes), interiors seen through windows
(interior mapping), box-projected local reflections, wear masks (edges, grime runs). Reference: The Last of Us Part
II's buildings.

**Sources.** **Poly Haven models (CC0**, 522: furniture, props, building parts); **Smithsonian CC0** objects;
**TRELLIS.2** (Microsoft, **MIT** code and weights; Linux, NVIDIA ≥24 GB; its nvdiffrast/nvdiffrec dependencies carry
NVIDIA's own licences, to check) for new props from a photo, on a GPU machine (decision D6); Material Maker (MIT),
ArmorPaint (zlib) offline; the interior-mapping technique (van Dongen 2008, open article).

**What we build.** A trim kit for the voxel houses' meshing (eaves, sills, frames by rule), interior-mapped windows
with a box-projected probe (EQ's probe cube used by the windows), the imported models' full PBR maps (CT's gap), a
glTF pipeline (A1). **Priority: 7** (M).

### 1.11 Lighting and global illumination

**Gap.** [07-team-at-the-house.jpg](../../showcase/shots/07-team-at-the-house.jpg): the team in the house's shade is
near-black, the shaded side of the wall the same colour as the lit one only darker (no sky or bounce fill), the
interior (windows) gets the same light as outside; the Rig's stage until FR was a flat gradient, now a grey studio
with no environment map for a portrait. The old TODO "Later": global illumination, reflections (AAA-24).

**Target.** Indirect light: sky fill in shade, coloured bounce from the ground and walls, rooms darker than outside,
light leaking through doors; a portrait studio with soft key, fill and rim lights and an HDRI. Reference: any UE5
Lumen title at low; Ghost of Tsushima's baked + probe lighting.

**Sources.**
- **Poly Haven HDRIs (CC0)** for the Rig's studio and for image-based light in the scenes' moods (we have PMREM).
- Technique: Majercik et al., *Dynamic Diffuse Global Illumination with Ray-Traced Irradiance Fields* (JCGT 2019,
  open access); McGuire et al., *Real-Time Global Illumination using Precomputed Light Field Probes* (2017);
  Crassin et al., *Interactive Indirect Illumination Using Voxel Cone Tracing* (2011) — **our world is already
  voxels**, which is the hard part of every one of these.
- Code: **speedball-gi** (MIT, WebGPU only, three 0.185+) as a DDGI reference; three's **LightProbeGrid** (r184,
  WebGL variant r186) and **LightMapper** (r187) after the upgrade; **lightmapper.h** (public domain) and
  **xatlas / xatlas.js** (MIT) for baked lightmaps of static props; **three-mesh-bvh** (MIT) for rays.
  NVIDIA RTXGI-DDGI is under NVIDIA's proprietary RTX SDK licence: **not usable**.

**What we build.** A **voxel irradiance volume**: probes on a coarse grid over the voxel world, each traced against
the voxel grid (a CPU worker now, WebGPU compute later: "Later: grid solvers on WebGPU"), stored as L1/L2 spherical
harmonics in a 3D texture, refreshed a few probes a frame (the fire's light, day and night); every material reads
it in place of the flat ambient (one chunk in render/shaderPatch.js). Plus specular occlusion from GTAO, and the
Rig's studio as an HDRI + three-point light rig.

**Cost.** Sampling: one 3D-texture fetch a pixel, ~0.2 ms. Update: 64–256 probes a frame in a worker
(~1–2 ms CPU off the main thread, estimate). Every tier from low (lowest: a fixed sky ambient). **Priority: 1**
(the largest single gain for every scene; L).

### 1.12 Shadows

**Gap.** One sun map fitted to the world (DK: steady, but coarse up close: blocky shadow edges at a person's feet in
teaser-p05), `shadowEvery` 2 below high; no contact shadows; the feather cards' and hair's own shadows missing.

**Target.** Cascaded shadows with soft penumbrae (PCSS), contact shadows at feet, fingers and facial features,
hair self-shadow. **Sources.** three's **csm/CSM.js** (MIT, in r169's addons) or **three-csm** (MIT); three's
**webgl_shadowmap_pcss** chunk (MIT); Bend Studio's screen-space shadows (Days Gone, SIGGRAPH 2023 talk, reference);
three's SSSNode (r181, WebGPU). **What we build.** 2–3 cascades on high/ultra keeping DK's steadiness rules (texel
snapping, steps with room), PCSS on the near cascade, a screen-space contact-shadow pass in post.js.
**Cost.** +1 cascade ~0.5–1 ms on the laptop (medium keeps one map). **Priority: 5** (M).

### 1.13 Atmosphere, sky and clouds

**Gap.** Good already (BW/DE volumetric clouds, the sky); the horizon a hard line where land meets sky
(07-, 02-), no aerial perspective colour over distance; the river mist written but off (AV).

**Target.** Hillaire's physically based sky with aerial perspective (the far hills blue-grey), light shafts.
**Sources.** Hillaire, *A Scalable and Production Ready Sky and Atmosphere Rendering Technique* (EGSR 2020) and its
sample **UnrealEngineSkyAtmosphere** (MIT); **@takram/three-atmosphere / three-clouds** (MIT, WebGL2 via pmndrs
postprocessing (Zlib), three ≥0.170); Schneider, *The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn*
(SIGGRAPH 2015). **What we build.** The LUTs (transmittance, multi-scattering, sky-view, aerial-perspective froxels)
as our own pass in render/sky.js (porting from the MIT sample), the aerial perspective applied to every material;
takram's code a reference (vendoring it would pull in pmndrs postprocessing). **Cost.** LUTs ~0.3 ms.
**Priority: 7** (M).

### 1.14 Post-processing and anti-aliasing

**Gap.** SMAA/FXAA only: no temporal AA, so thin things (grass, hair, wires, the feathers' barbs) shimmer or need
hard alpha; the renderer cannot accumulate cheap stochastic effects (dithered hair, SSR, SSS noise, soft shadows); no
upscaling (`scale` 0.35 on lowest is blurry). No motion blur per object, depth of field basic.

**Target.** TAA (or TAAU: render below native, upscale with history) as in every AAA game since 2014; sharpening;
filmic motion blur and bokeh DOF for the films. **Sources.** Karis, *High Quality Temporal Supersampling*
(SIGGRAPH 2014 Advances); Salvi's variance clipping (GDC 2016); **FSR1** (AMD, **MIT**: EASU upscale + RCAS sharpen,
GLSL-portable) and **web-fsr** (MIT, WebGL); **FSR2** (MIT, DX12/Vulkan) as a TAAU reference (FSR3/4 in the
FidelityFX SDK are binary-only, **not usable**); three's TRAANode (r170, WebGPU); **realism-effects** (0beqz, MIT,
stale since 2023) for its WebGL TRAA/motion-blur code; **N8AO** (CC0) if GTAO's cost on the laptop is the
problem. **What we build.** A velocity buffer (camera + skinned + instanced motion: every moving program writes its
previous position: the hard part, our shader patches), TAA with neighbourhood clipping and a reactive mask (fire,
particles), FSR1's RCAS after it; on medium/low, TAAU at 0.67–0.75 scale + EASU. **Cost.** TAA ~0.5 ms, the velocity
pass ~0.5–1 ms (or written as an MRT in the main pass). **Priority: 1** (M–L; it unlocks hair, SSR, SSS, soft
shadows and lets the laptop render at lower scale; everything thin looks better).

### 1.15 Animation: mocap, blending, IK, facial

**Gap.** The old TODO "Later" (AAA-23): motion-captured clips and smooth blending; procedural clips today; BV: lips by sound,
wrinkles approximated; FEAT-3 (was TODO 39: mocap from video, MediaPipe) not built.

**Target.** Locomotion from mocap with motion matching (For Honor, The Last of Us Part II), foot locking and
full-body IK on uneven ground, a FACS face driven by clips, the voice and a webcam.

**Sources.**
- **100STYLE** (Ian Mason, **CC-BY 4.0**, verified): 4 M frames of locomotion in 100 styles, BVH — the best open
  commercial locomotion set (credit needed).
- **CMU Graphics Lab mocap** (custom terms: free, may be in a product sold commercially, **no resale of the data**,
  even converted; citation requested; secondary): ~2,500 clips. Baked into our clips only; never published as a pack.
- **Not usable**: LAFAN1 (CC BY-NC-ND), Bandai Namco (CC BY-NC), AMASS and SMPL-based tools (non-commercial),
  Mixamo (Adobe terms: no raw redistribution, no ML training: avoid in a public repo).
- Motion matching: Clavet, *Motion Matching and The Road to Next-Gen Animation* (GDC 2016); Holden et al.,
  *Learned Motion Matching* (SIGGRAPH 2020); Holden's **Motion-Matching** repo (**MIT**, C++) to port.
- Face: **MediaPipe Face Landmarker** (Apache-2.0, browser, 52 ARKit-style blendshapes) onto the ICT shapes (1.1);
  **Rhubarb Lip Sync** (MIT, native CLI, offline visemes); **wawa-lipsync** (MIT, Web Audio, live visemes, young);
  NVIDIA Audio2Face-3D (SDK MIT, **weights NVIDIA Open Model License**, Audio2Emotion restricted): offline bake
  only, decision D6.
- IK: three's CCDIKSolver (MIT, in r169); our own (operator/rig.js `setIKPose`, render/riderIK.js).

**What we build.** A BVH importer and retargeter (FEAT-3's retargeting, was TODO 39, is the same step) into the clip library;
a motion-matching database over the retargeted 100STYLE/CMU clips (features: foot positions, hip velocity,
trajectory) for the player and the close agents (the far ones keep clips); foot locking; MediaPipe face capture in the
Rig. **Cost.** Matching search ~0.1 ms an agent every few frames (KD-tree or brute force over ~100 k frames).
**Priority: 4** (L; a motion that reads as human sells the people as much as the face).

### 1.16 Performance and streaming

**Gap.** CF: the laptop holds medium, still short of 30 fps in big scenes; loading 65–96 s for the intro; textures
JPEG decoded to RGBA (4 bytes a texel in GPU memory); no texture compression; 17 `onBeforeCompile` sites and the render/shaderPatch.js chain (used across ~64 files) patch three's shaders
(`onBeforeCompile`), which ties us to WebGLRenderer.

**Target.** Compressed GPU textures, compressed meshes, streaming in and out by distance, impostors for the far,
GPU-driven culling on WebGPU.

**Sources.** **Basis Universal** (Apache-2.0) / **KTX-Software** `toktx` (Apache-2.0) → KTX2 (UASTC for normals,
ETC1S for albedo), loaded by three's **KTX2Loader** (in r169); **meshoptimizer/gltfpack** (MIT) + three's
**MeshoptDecoder**; **Draco** (Apache-2.0) as an alternative; **glTF-Transform** (MIT, Node) as the build pipeline;
**three-virtual-geometry** (MIT, WebGPU, three ≥0.180) as a Nanite-like reference later.

**What we build.** scripts/fetch-textures.mjs extended to emit KTX2 (the tool run offline, the transcoder is three's
own WASM shipped with three), a model import pipeline (glTF-Transform + gltfpack) for CC0 models, and the
streaming of texture mips by distance. **Cost.** KTX2 cuts GPU memory 4–8× and upload time (faster loads, room for
2K on high). **Priority: 3** (M; it pays for 2K textures, scans and foliage atlases).

---

## 2. The renderer question: three r169, WebGL2, and WebGPU

The research found that almost every AAA-grade pass three.js now offers arrived after r169 and most only for the
WebGPU/TSL renderer (which can also run on a WebGL2 backend, but **does not run `onBeforeCompile` shader patches**):

| feature in three | first in | renderer |
|---|---|---|
| SSR node, TRAA node, CSMShadowNode, SMAA/SSAA nodes, ProgressiveLightMapGPU | r170 | WebGPU/TSL |
| SSGI node, SSSNode (screen-space *contact* shadows, not skin) | r181 | WebGPU/TSL |
| LightProbeGrid (L2 SH irradiance grid) | r184 (WebGL variant r186: `LightProbeGridWebGL`, read by the core shaders) | WebGPU; WebGL |
| clustered lights | r185 | WebGPU/TSL |
| LightMapper addon | r187 | WebGPU/TSL (imports `three/webgpu`) |
| SunLight (two-cascade CSM sun, read by WebGLLights), soft PCF (hardware compare + Vogel disk, r182), improved indirect specular and PMREM (r181, r187) | r182–r187 | WebGL |
| already in r169: KTX2Loader, MeshoptDecoder, CCDIKSolver, csm/CSM.js, GTAO, Water2 | | WebGL |

So the plan has **two renderer steps**: **A1** bumps three from 0.169.0 to the current release on the WebGL path
(a version bump of an existing dependency, not a new one; everything re-checked: the shader chunks our 17
`onBeforeCompile` sites and the patch chain in render/shaderPatch.js depend on may have moved), which brings the
WebGL probe grid and takram/Spark compatibility; **A15** (later, XL) ports the materials to TSL on WebGPURenderer
(planned already for the grid solvers), which brings SSGI, TRAA, SSR and contact shadows as maintained nodes. Until
A15, the passes the plan needs on WebGL2 (TAA, SSR, SSS, contact shadows, probe GI) are written by us from the papers,
with the MIT/BSD code above as references.

---

## 3. The asset pipeline

```mermaid
flowchart LR
  subgraph Sources["Sources (open data)"]
    PH["Poly Haven<br/>textures, HDRIs, models<br/>CC0"]
    ACG["ambientCG<br/>materials CC0"]
    SI["Smithsonian 3D<br/>CC0 (per badge)"]
    MH["MakeHuman system assets<br/>skins, eyes, teeth, hair 01<br/>CC0"]
    ICT["ICT-FaceKit<br/>head + 53 shapes, MIT"]
    LPS["Lee Perry-Smith scan<br/>CC-BY 3.0 (detail only)"]
    MOC["100STYLE (CC-BY 4.0)<br/>CMU mocap (no resale)"]
    PHOTO["Our own photos<br/>and video"]
  end
  subgraph Tools["Offline tools (separate programs)"]
    FETCH["scripts/fetch-textures.mjs<br/>(ours)"]
    BASIS["basisu / toktx<br/>Apache-2.0 → KTX2"]
    GLTF["glTF-Transform MIT<br/>gltfpack MIT"]
    BL["Blender GPL<br/>MakeHuman AGPL<br/>(outputs only)"]
    PG["Meshroom MPL-2.0<br/>COLMAP BSD-3"]
    MM["Material Maker MIT"]
    RH["Rhubarb MIT<br/>(visemes)"]
    GPU["GPU service (optional)<br/>TRELLIS.2 MIT"]
  end
  subgraph Engine["Engine (browser, our code)"]
    LIB["render/materials.js, pbr.js<br/>material library"]
    PEOPLE["operator/rig.js, hairGroom.js<br/>clothFigure.js, render/people.js"]
    CLIPS["clip library<br/>BVH retarget, motion matching"]
    MODELS["model library<br/>importedModels.js"]
    Q["render/quality.js tiers<br/>culling.js, people ladder"]
  end
  MCP["MCP tools<br/>setAgentLooks, dressAgent,<br/>importModel, makeClip, generateModel"]
  PH & ACG --> FETCH --> BASIS --> LIB
  PH & SI --> GLTF --> MODELS
  MH & ICT & LPS --> BL --> GLTF --> PEOPLE
  MOC --> CLIPS
  PHOTO --> PG --> GLTF
  PHOTO --> GPU --> GLTF
  MM --> BASIS
  RH --> CLIPS
  LIB & PEOPLE & CLIPS & MODELS --> Q
  MCP --> PEOPLE & CLIPS & MODELS & LIB
```

Every source keeps its row in a **CREDITS file** (assets/CREDITS.md, from assets/textures/README.md's table) with
source, author, licence and URL; CC-BY items are also listed on an in-app credits screen.

---

## 4. The roadmap

The standard techniques one by one (noise, PBR maps, AO, shadows, SSS, reflections, caustics, rim light, fog, bloom, tone mapping), and whether to go further with each: [standard-techniques.md](../../engine/rendering/standard-techniques.md).

Each phase is one agent's work in its own worktree; at most **two at a time**, and only one of them running the full
test suite or headless Chrome at once (memory: agent load limits). Sizes: S (a day's agent run), M (two to three),
L (a week), XL (several). Before every push: syntax-check all of src and load a scene in the browser (memory: check
before push). The look bench (A0) is re-shot at the end of each phase.

| # | phase | size | depends on | what it delivers | main evidence it fixes |
|---|---|---|---|---|---|
| A0 | **The look bench and credits** — **done on its branch** (WP-BENCH, [the look bench](../../engine/rendering/look-bench.md)) | S | — | Fixed cameras for the teaser's shots, the Rig close-ups and three outdoor scenes, shot at every tier before and after each phase; a Poly Haven HDRI studio for the Rig (CC0); assets/CREDITS.md; a licence check in the fetch script | every screenshot |
| A1 | **three r169 → current (WebGL path)** — **done** (PLAN3 FV, r187) | L | A0 | The version bump, all 17 `onBeforeCompile` sites and the shader-patch chain re-verified, tests and every scene loaded. Done: three 0.187.0; every shader-patch anchor checked by test/shaderAnchors.test.js (none lost); fixed the media pass's sun shadow (depth-texture shadow maps, r182), the point-light loop's guard, the pixel-storage cache (r184), the PMREM cube target on a scene change (r187), Lambert/Phong no longer lit twice by the sky (r187 gives them the scene environment) and the deprecations (Clock, SMAAPass size, iridescence range, inverseTransformDirection). Adopted by the upgrade itself: soft PCF, the better indirect specular and PMREM, multi-scatter compensation. Available on WebGL for later phases: LightProbeGridWebGL (A4), SunLight CSM (A12) | §2 |
| A2 | **Temporal AA, velocity, upscaling** — **done on its branch** (WP-TAA, FEAT-339: [temporal AA, velocity and upscaling](../../engine/rendering/temporal-aa.md); the GLSL to be compiled on a GPU by the bench; the SSR built on it: AAA-14, WP-SSR, [screen-space reflections](../../engine/rendering/reflections-and-mirrors.md#screen-space-reflections-aaa-14)) | M–L | A1 | Velocity MRT for every moving program, TAA with clipping and a reactive mask, RCAS sharpen, TAAU on medium/low. Done: the velocity as the scene target's second output through one shared patch (three's vertex chunks and a shaderSource hook: every program writes it; skinning by last frame's bones, the trees' and grass's wind by its last time, particles by their path, hair, fur, feathers and blended surfaces reactive, the camera's own motion from the depth); TAA (Halton 2,3 jitter, the motion pass, YCoCg variance clip, reactive mask, luminance weighting) and RCAS; TAAU on medium and low (the canvas at the device's pixels); TRAANode on the WebGPU path; the bench's history held after one jitter cycle. Left: rigid movers' previous matrix, the sea's and cloth's own motion, TAAU on WebGPU | shimmer, the dithered hair |
| A3 | **Garments: no clipping, real fabrics** — **done on its branch** (WP-GARMENTS, 2026-12-24: [on the figure](../../engine/people/clothes-and-kit.md#on-the-figure); numbers in src/files/rules/garments.json) | M | A0 | Skin-under-garment mask; Poly Haven/ambientCG fabrics in the library; seams and stitching; cloth sheen; boots in the Rig. Done: the mask closed at the joins under one cloth (the hip, the armpit, the inside of the elbow: sim/clothDrape.js joinCover), nothing cut under sheer cloth; eight CC0 Poly Haven fabric sets (5.4 MB) in assets/textures/ drawn in each garment's pattern on medium and up; wrinkles from the cloth's strain (aStr; live cloth's from its pose); voile, organza, chiffon and gauze blended by their openness; the boots' shell on the build and fitted to the drawn body. Seams, stitching and sheen were GJ's. Left: light through the weave, posed wrinkles on baked cloth, cloth-through-cloth in creases, the Rig's boots checked in a browser | teaser-p05, 04-groom-03 |
| A4 | **Voxel irradiance probes (GI)** | L | A1 | Probe grid traced over the voxels in a worker, SH in a 3D texture, read by every material; specular occlusion — **done on its branch** (WP-GI, FEAT-343, 2026-12-24: render/probeGI.js (the grid in three's light-probe-grid hook, one shared chunk in three's lights chunks: every lit material reads it, no compile on a change of tier), render/probeTrace.js and render/probeGI.worker.js (rays over the voxels: sky, sun with its shadow, one bounce; L1 harmonics, the visibility), numbers in src/files/rules/probeGI.json and TIER_SECTIONS.probeGI (off on lowest, 4 / 3 / 2 / 1.5 m); [probe-gi.md](../../engine/rendering/probe-gi.md); left: the WebGPU path, L2 on ultra, a near cascade, probe relocation, the fire's light as a bounce, the bench shots) | 07-team-at-the-house |
| A5 | **A head of real proportions** — **done on its branch** (WP-HEAD, FEAT-337: [A5 against the code](../../engine/people/hair-and-faces.md#a5-against-the-code-feat-337); WP-FARFACE, round 488: each person's far head draws his own face's bake, one program for all, [done on its branch](../../engine/people/hair-and-faces.md#each-persons-far-head-wears-his-own-bake-wp-farface)) | L | A0 | ICT-FaceKit head on our rig, identity modes behind the face sliders (MCP setAgentLooks face too), its 53 shapes as the face's life, MakeHuman CC0 eyes, teeth, brows, lashes; a far-face bake | 04-groom-01 |
| A6 | **Skin and eyes** — **done on its branch** (WP-SKIN, FEAT-341: [skin and eyes](../../engine/people/hair-and-faces.md#skin-and-eyes-feat-341); procedural pores (D4), the SSS from the paper; numbers in src/files/rules/skin.json) | M | A5, A2 | Pre-integrated diffuse, dual-lobe specular, region detail normals and wrinkle maps (pores from LPS + procedural), separable SSS on high/ultra (attribution line), the eye shader (cornea refraction, iris parallax, occlusion) | 03-body-05 |
| A7 | **Hair cards from the groom** — **done on its branch** (WP-HAIR, FEAT-342: [hair cards from the groom](../../engine/people/hair-and-faces.md#hair-cards-from-the-groom-feat-342); the atlas baked at load, strands on ultra as a share of the fine cards; numbers in src/files/rules/hairCards.json, figureLadder.hairCards) | L | A2 | Cards generated from guide strands, a strand-atlas bake, two-lobe shading, self-shadow, alpha-to-coverage + TAA; brows, lashes; strands on ultra | 04-groom-01 |
| A8 | **KTX2 and the model pipeline** ([the model pipeline](../../engine/rendering/model-pipeline.md), FEAT-330: in JS, no KTX2) — **done** (WP-MODELS, merged 2026-12-25) | M | A1 | KTX2 (Basis) for the material library, 2K on high/ultra, gltfpack/meshopt models, CC0 Poly Haven props imported with full PBR | load times, CT's gap |
| A9 | **Grass and crowns** — **done on its branch** (WP-CROWNS, [terrain and vegetation](../../engine/world/terrain-and-vegetation.md#grass-clumps-crowns-from-their-branch-graphs-far-trees-as-impostors)) | L | A8 | Grass clumps with colour variety; crowns from branch graphs, leaf atlases from CC0 scans; octahedral impostors. Done: grass in clumps of 0.8 m (height, lean, colour by clump, dried by the ground's moisture, the season; blades a tuft by tier); each leaf card on the twig nearest its voxel, the kinds' leaf size, density, clustering and colour range in src/files/rules/crowns.json; octahedral impostors (12 × 12 hemi-octahedral views, three blended) per kind and age class past 260/190/130/85/55 m, baked by scripts/bakeImpostors.mjs in a browser (not run yet); pasture's forest within its budget at every tier (render/forestCost.js). The leaf pictures stay procedural (no CC0 leaf scan fetched) | 01-, 02-, 07- |
| A10 | **Mocap and motion matching** — **done on its branch** (WP-MOTION, FEAT-340, 2026-12-24: [motion matching and foot locking](../../engine/editor/animation-editor.md#motion-matching-and-foot-locking)) | L | — | BVH import + retarget (shared with FEAT-3, was TODO 39), ~~100STYLE (credited) and CMU clips baked in~~ (D9: our own clips), motion matching for the player and the close agents, foot locking; MediaPipe face capture in the Rig. **Done:** a database of our own clips along 17 takes (src/files/motionDb.json, scripts/motionDb.mjs), matching with inertial blending for the player and the nearest agents on high and ultra (a setting and the rules' switch), foot locking from the clips' contacts (medium up, with or without matching), the walk's and run's knee phase fixed (their feet slid forward while down), the BVH import in both + New clip forms (the video's retargeting shared). **Left:** MediaPipe face capture as a Rig button (it is in the assistant's lip-sync tools); strafe, backward and aim-walk takes; captured and BVH clips in the database | "Later: animation" |
| A11 | **Terrain to the horizon; water** | M | A4 | Far-land ring, height-blended layers, POM on paths; one small-water shader (refraction, absorption, ripples) — **done on its branch** (WP-HORIZON, FEAT-335, 2026-12-24: render/farLand.js, render/groundBlend.js with pbr.js pbrHB and pbrPom, render/smallWater.js; numbers in src/files/rules/horizon.json; [terrain](../../engine/world/terrain-and-vegetation.md#the-land-to-the-horizon), [small water](../../engine/weather/land-water.md#the-one-small-water-shader); left: the linings' smooth mesh, the world's generator past the box, the bench shots) | the pond, the cliff edge |
| A12 | **Shadows** — **done on its branch** (WP-SHADOWS, FEAT-346, 2026-12-24: [shadows.md](../../engine/rendering/shadows.md): the sun's own map the far cascade, a shadow-only sun light (three's sun-light uniforms) with 2 / 3 near cascades on high / ultra in one atlas, each fitted by its view slice's bounding sphere and snapped to its texels (no shimmer; the TAA's jitter moves none), blended into the next and the far map, the far map every 3rd / 2nd frame; PCSS on the nearest by stepped comparisons; screen-space contact shadows after the scene; the hair and coat cards' opacity shadows; numbers in src/files/rules/shadows.json and TIER_SECTIONS.cascades; medium and below as before; left: the contact shadows inside the sun's term, PCSS on the far cascades, the WebGPU path, measured costs) | M | A2 | Cascades with DK's steadiness, PCSS near, screen-space contact shadows; hair and feather shadow pools | teaser-p05's feet |
| A13 | **Sky with aerial perspective; buildings' trim and windows** — **done on its branch** (WP-SKY, FEAT-345, 2026-12-24: [the physical sky](../../engine/weather/sky-and-clouds.md#the-physical-sky), [trim and windows](../../engine/world/models.md#trim-and-windows); numbers in src/files/rules/sky.json and buildingTrim.json) | M | A4 | Hillaire LUT sky ported, aerial perspective on all materials; eaves, sills, frames by rule; interior-mapped windows with the probe. Done: render/atmosphere.js (transmittance, multi-scattering and sky-view LUTs on the CPU, baked when the haze or the sun change, a tier's rows a frame), drawn into the dome by day at the keyed sky's brightness from the same sun as the light and the clouds; render/aerialPerspective.js (one named addition to three's fog chunks: the sky's colour that way from a small table, the air's extinction per channel; medium and up, the haze's stand-in; low and lowest the old fog); render/buildingTrim.js (windows and roof edges read from the voxels: sills, frames, lintels, fascia in the library's stone and paint; rooms behind the glass on high and up, interior mapping on the library's plaster lit by the probe inside the window). Left: aerial-perspective froxels and light shafts, the LUTs on the GPU, the WebGPU path, gutters and downpipes, furniture in the rooms, box-projected reflections in the glass, the bench shots | 02-house-play, house-windows |
| A14 | **Feathers and fur as coats** | M | A7 | FQ's next step (feather coat by tract, layer occlusion), dogs on the card system. **Done on its branch** (WP-COATS, FEAT-334, 2026-12-24): tracts in the birds' entries with occlusion by layer following the wing's fold; guard-hair cards over the shells on dogs, beasts, cats, apes and monkeys by region and rung, budget per tier in rules/coats.json | FQ's verdict |
| A15 | **WebGPU/TSL materials** | XL | A1, all above | The materials as TSL nodes on WebGPURenderer (WebGL2 backend kept), three's SSGI/SSR/TRAA nodes, LightProbeGrid, FFT ocean in compute (web-ocean, MIT, as reference); with the grid solvers on WebGPU ([ENG-15](engine-plan.md#solvers-and-physics-cores)). **Stage 1 done (FEAT-332, 2026-12-24)**: the second renderer by `?gpu=webgpu` or Graphics › Renderer with WebGL2 as default and fallback, the core materials in TSL (library, PBR sets, voxel surface, figure, cloth, open sea, sky), node post (bloom, tone map, grade, FXAA), the GL adapter; what is left listed ([renderer-core.md](../../engine/rendering/renderer-core.md#the-webgpu-path)). **Stage 2 done on its branch (WP-WGPU2, 2026-12-24)**: the hair and coat cards, MakeHuman's eye, the skin's pores and wrap, the irradiance probes, the particles, the moon, the smoke as sprites, the flat clouds for the volume, the settled cover, decals and clouds' shadow through shared TSL helpers; left: feathers and fur shells, the sea's shore and foam, the figure's own surface, the aerial perspective (FEAT-345) | §2 |

Pairs that can run together (different domains): A1 ‖ A3; A2 ‖ A5; A4 ‖ A10; A6 ‖ A8; A7 ‖ A9; A11 ‖ A12; A13 ‖ A14.

**The top ten, in order:** A0 bench and credits → A3 garments (the clipping fix is the cheapest visible gain) →
A1 three upgrade → A2 TAA → A5 head → A4 GI probes → A6 skin and eyes → A7 hair → A8 KTX2 → A9 grass and crowns.

### Hardware by tier

| tier | GPU | what it gets from this plan |
|---|---|---|
| lowest, low | integrated (Intel UHD) at 0.35–0.6 scale | GI probes (fixed refresh), pre-integrated skin, cards hair, TAAU, KTX2, impostors |
| medium (the laptop's target) | integrated (Intel UHD / Iris Xe) | + one close face with shapes and detail normals, grass clumps, one shadow map + contact shadows |
| high | discrete, ~GTX 1660 / RTX 3050 class | + separable SSS, 2 cascades + PCSS, SSR, 2K textures, more probes a frame |
| ultra | discrete, RTX 3070 class and up | + strands on the close rung, 3 cascades, full-rate probes, 4K hero textures, (after A15) SSGI |

A discrete GPU machine is needed to **measure** high and ultra (CF: "a discrete GPU not measured").

---

## 5. What the user needs to provide or decide

**Decided by the user on 2026-12-11.** The table below keeps the questions and the recommendations as they were asked;
the answers and what they change in the roadmap are here.

| # | decision | the user's answer |
|---|---|---|
| D1 | three upgrade | **Done** (A1, PLAN3 FV: r187) |
| D2 | vendored permissive files | **Yes**: small, self-contained files under src/vendor/ with their licence beside them (MIT, BSD, Apache-2.0, ISC, CC0); still no npm dependencies |
| D3 | CC-BY assets | **No: CC0 only** for assets (textures, HDRIs, models, scans, mocap, hair). No credits screen. Code under a permissive licence vendored per D2 keeps its licence file, which is not an on-screen credit |
| D4 | a real person's scan | **No scan at all** (it is CC-BY, so out under D3): pores and wrinkles procedural |
| D5 | asset storage | **Everything in the repo** (no LFS, no CDN); keep sizes in check by resolution per tier |
| D6 | a big NVIDIA GPU | **Not needed for TRELLIS.2 (2026-12-12):** trellis.cpp (MIT, a C++/GGML port, Windows binaries for Vulkan) runs it on the laptop's AMD Radeon 780M as a local service (FEAT-4). UniRig stays NVIDIA-only (CUDA libraries): our own skeleton fitting instead |
| D7 | offline tools on the laptop | **No installs**: no Blender, MakeHuman, basisu/toktx, gltfpack, Rhubarb, Meshroom. Asset work done in the engine or by node scripts |
| D8 | non-open free assets out of the repo | **Yes** (implied by D3: Megascans/Fab and Mixamo are not used at all) |
| D9 | mocap data | **No mocap data** (100STYLE is CC-BY; CMU not used either): hand-made and procedural clips; capture from video (FEAT-3, MediaPipe, Apache-2.0 code) later |
| D10 | purchases | **No purchases** |
| D11 | a discrete GPU to measure high/ultra | **Available**: A6, A7, A12 are tuned and measured on it as well as on the laptop |
| D12 | when to start A15 (WebGPU/TSL) | **After A1–A9**, together with the GPU grid solvers. **Moved forward by the user (2026-12-24)**: the AAA pipeline first; stage 1 (FEAT-332) started then |
| A8 | texture compression without the CLI tools (asked with D7) | **Skip compression**: textures stay PNG/JPG/WebP; A8 keeps only model optimisation done in JS |

**What this changes in the roadmap:**
- **A0:** the studio HDRI from Poly Haven (CC0) stays; assets/CREDITS.md becomes a plain list of CC0 sources (no credits screen).
- **A3 garments:** fabrics from Poly Haven / ambientCG (CC0) only.
- **A5 head:** ICT-FaceKit (MIT, its licence file kept, D2) and MakeHuman's CC0 eyes, teeth, brows and lashes; not FLAME 2023 Open (CC-BY).
- **A6 skin:** no Lee Perry-Smith detail; pores and wrinkle maps procedural. The separable-SSS port needs a required line in binaries: write the SSS from the paper instead (Jimenez et al.), or keep pre-integrated skin plus a screen-space blur of our own.
- **A7 hair:** MakeHuman Hair 01 (CC0) and our own groom; not Hair 02/03 (CC-BY).
- **A8:** no KTX2/Basis (no encoder without installs, and none vendored); model optimisation (meshopt-style reindexing, quantisation) in JS; textures at 1K in the repo and 2K/4K only where a tier needs them, as WebP where the browser decodes it.
- **A9:** leaf atlases from CC0 scans only, or made procedurally.
- **A10:** no 100STYLE or CMU data: motion matching over the engine's own clips (hand-made and procedural), foot locking and the BVH import kept for clips the user brings; MediaPipe face capture in the Rig stays (code, Apache-2.0).
- **FEAT-4:** TRELLIS.2 through trellis.cpp's local server on this laptop (Vulkan, AMD Radeon 780M; D6), reached through the assistant's tools as an outside service; a bigger GPU only makes it faster.
- **The repo's size (D5, no compression):** each phase that adds textures reports the MB it adds; 2K/4K only for high and ultra.

The questions as they were put:

| # | decision | recommendation |
|---|---|---|
| D1 | Upgrade three from 0.169.0 to the current release (a version bump, the same dependency) | Yes, as A1, before the renderer work |
| D2 | Allow **vendored** permissive files (e.g. src/vendor/: FSR1's shader (MIT), N8AO (CC0), csm (MIT), a ported separable-SSS (BSD-2 + attribution)) with their licences beside them, or write everything ourselves from the papers | Allow vendoring for small, self-contained files; no npm dependencies |
| D3 | Accept **CC-BY attribution** (a CREDITS file and an in-app credits screen): Lee Perry-Smith scan, 100STYLE, FLAME 2023 Open, MakeHuman Hair 02/03, Blender Studio CC-BY assets; and separable-SSS's required line | Yes; without it the best open locomotion data and pore detail are out |
| D4 | Use a real person's scan (Lee Perry-Smith) at all | Only for pore and wrinkle *detail*, never his face as a character |
| D5 | **Asset storage**: the repo holds 19 MB of textures now; 2K sets, HDRIs, foliage atlases and models would add 200–500 MB | Keep KTX2 1K in the repo; 2K/4K, HDRIs and models on a CDN or Git LFS, fetched by the scripts (choose one) |
| D6 | A **GPU machine** (NVIDIA, ≥24 GB, Linux) or a rented cloud GPU for TRELLIS.2 (and, optionally, Audio2Face, image-to-material models, Meshroom's depth maps) | Optional; the plan's top ten needs none of it |
| D7 | Install the **offline tools** on the dev machine: Blender (GPL), MakeHuman 1.x (AGPL), basisu/toktx, gltfpack, Rhubarb; optionally Meshroom/COLMAP | Yes, as separate programs (their outputs only enter the repo) |
| D8 | Keep **non-open free assets** (Quixel Megascans/Fab, Mixamo) out of the public repo | Yes: their terms bar redistribution and a web build exposes the files |
| D9 | CMU mocap: allowed only baked into the engine's clips, never as a data pack | Accept, or use 100STYLE only |
| D10 | Optional **purchases**: a commercially licensed head scan (e.g. 3D Scan Store) or Texturing.xyz skin micro-detail, kept out of the public repo | Not needed at first; revisit after A6 if the procedural + CC-BY detail falls short |
| D11 | A **discrete GPU** to measure high and ultra | Needed before tuning A6, A7, A12 |
| D12 | When to start **A15 (WebGPU/TSL)** | After A1–A9; together with the GPU grid solvers (the user moved it forward on 2026-12-24: stage 1 is FEAT-332) |

---

## 6. Licence table (everything proposed)

Checked 2026-12-11 on the licence page or LICENSE file unless marked *secondary* (the site refused automated reads:
the terms come from quotes of the official page).

| name | what | licence | commercial | attribution | runtime / use | status |
|---|---|---|---|---|---|---|
| three.js | renderer | MIT | yes | notice | browser | in use (r169); current r187 |
| Poly Haven | textures, HDRIs, models | CC0 1.0 (no scraping: API or by hand) | yes | no | data | in use |
| ambientCG | materials | CC0 1.0 | yes | no | data | in use |
| Smithsonian Open Access 3D | models | CC0 on badged models only (*secondary*) | yes | no | data | check each |
| Blender Studio Human Base Meshes | base meshes | CC0 (*secondary*) | yes | no | data via Blender | proposed |
| Blender Studio other assets | characters, hair | CC-BY 4.0 by default, per asset | yes | yes | data | optional |
| MakeHuman / MPFB programs | modelling tools | AGPL / GPL | tool only | — | offline program | proposed (D7) |
| MakeHuman system assets, skins 01–03, Hair 01, Eyebrows 01, Eyelashes 01 | human assets | CC0 | yes | no | data | proposed |
| MakeHuman Hair 02/03, 02/03 clothes | assets | CC-BY | yes | yes | data | optional |
| ICT-FaceKit (light) | head, 53 shapes, eyes, teeth | MIT | yes | notice | data | proposed |
| Lee Perry-Smith head | scan | CC-BY 3.0 | yes | yes | data (detail only) | proposed (D4) |
| FLAME 2023 Open | parametric head | CC-BY 4.0 | yes | yes + cite | data | optional |
| 100STYLE | mocap | CC-BY 4.0 | yes | yes | data | proposed |
| CMU Graphics Lab mocap | mocap | custom: free, no resale of data (*secondary*) | in a product | requested | data | proposed (D9) |
| EZ-Tree | procedural trees | MIT (its textures: no licence, not used) | yes | notice | browser, reference | reference |
| proctree.js | procedural trees | BSD-3 (in header) | yes | notice | browser, reference | reference |
| octahedral-impostor | impostors | MIT | yes | notice | three | proposed |
| N8AO | AO | CC0 (repo) / ISC (npm) | yes | no | WebGL2 | optional |
| realism-effects | SSGI/SSR/TRAA | MIT | yes | notice | WebGL2, stale | reference |
| pmndrs postprocessing | post stack | Zlib | yes | notice | WebGL2 | not proposed (dependency) |
| three-csm | cascades | MIT | yes | notice | WebGL | optional (three's csm/ in r169) |
| FSR1 (FidelityFX-FSR) | upscale, sharpen | MIT | yes | notice | port to GLSL | proposed |
| FSR2 | TAAU | MIT | yes | notice | reference | reference |
| web-fsr | FSR1 in WebGL | MIT | yes | notice | WebGL | reference |
| separable-sss | skin SSS | BSD-2-style + required line in binaries | yes | **yes (line)** | port | proposed (D3) |
| TressFX | hair | MIT | yes | notice | reference | reference |
| frostbitten-hair-webgpu | strand hair | MIT | yes | notice | WebGPU reference | reference |
| speedball-gi | DDGI | MIT | yes | notice | WebGPU reference | reference |
| lightmapper.h | lightmap baker | public domain (header) | yes | no | offline | optional |
| xatlas / xatlas.js | UV unwrap | MIT / MIT | yes | notice | WASM | optional |
| three-mesh-bvh | BVH | MIT | yes | notice | browser | optional |
| UnrealEngineSkyAtmosphere | sky sample | MIT | yes | notice | port | proposed |
| @takram/three-atmosphere, three-clouds | sky, clouds | MIT | yes | notice | WebGL2 + postprocessing, three ≥0.170 | reference |
| web-ocean | FFT ocean | MIT | yes | notice | WebGPU reference | reference |
| waves (David Li), fft-ocean | ocean | MIT | yes | notice | WebGL reference | reference |
| SimpleHydrology / SoilMachine | erosion | MIT (README only) | likely | notice | reference | reference |
| geo-clipmap | terrain LOD | MIT | yes | notice | reference | reference |
| three-virtual-geometry | cluster LOD | MIT | yes | notice | WebGPU, three ≥0.180 | later |
| Basis Universal | texture codec | Apache-2.0 | yes | notice | offline + three's WASM | proposed |
| KTX-Software (toktx) | KTX2 tools | Apache-2.0 (+ permissive parts) | yes | notice | offline | proposed |
| meshoptimizer / gltfpack | mesh compression | MIT | yes | notice | offline + decoder | proposed |
| Draco | mesh compression | Apache-2.0 | yes | notice | WASM | optional |
| glTF-Transform | glTF pipeline | MIT | yes | notice | Node, offline | proposed |
| Rhubarb Lip Sync | visemes | MIT | yes | notice | offline CLI | proposed |
| MediaPipe Face/Pose Landmarker | capture | Apache-2.0 (code and models) | yes | notice | browser WASM | proposed (chosen for FEAT-3, was TODO 39) |
| wawa-lipsync | live visemes | MIT | yes | notice | browser | optional |
| Motion-Matching (Holden) | motion matching | MIT | yes | notice | port | proposed |
| Audio2Face-3D | audio → face | SDK MIT; **weights NVIDIA Open Model License**; Audio2Emotion restricted | check | — | offline, NVIDIA | optional (D6) |
| Meshroom / AliceVision | photogrammetry | MPL-2.0 | yes | — | offline | optional |
| COLMAP | SfM | BSD-3 | yes | — | offline | optional |
| Material Maker | material authoring | MIT | yes | — | offline | optional |
| ArmorPaint | texture painting | zlib | yes | — | offline | optional |
| Instant Meshes | retopology | BSD-3 | yes | — | offline | optional |
| Blender | DCC | GPL | tool only | — | offline | proposed (D7) |
| TRELLIS.2 | image → 3D | MIT code and weights; through trellis.cpp (MIT, no nvdiffrast); its image encoder DINOv3 under Meta's own licence (to check) | yes | notice | any Vulkan GPU (780M: test 2026-12-12) | already chosen (D6) |
| Spark (World Labs) | Gaussian splats | MIT | yes | notice | WebGL2, three ≥0.180 | later (scanned backdrops) |

**Red flags (not to use, or only with care).**
- **Non-commercial, do not use:** FLAME (except 2023 Open), AMASS and SMPL, Bandai Namco motion (CC BY-NC), Ubisoft
  LAFAN1 (CC BY-NC-ND), CT2Hair (CC BY-NC), Hair20K, USC-HairSalon (unverified, assume research-only), FaceScape,
  FaceVerse (explicitly no games or films), NPHM, Digital Emily 2, the 3D Scan Store free heads, GVHMR (already
  ruled out).
- **Proprietary:** NVIDIA RTXGI-DDGI (RTX SDK licence); AMD FidelityFX SDK FSR3/4 (binary only, no reverse
  engineering); MetaHuman (Epic EULA); Quixel Megascans/Fab and Mixamo (free, but no raw redistribution); SpeedTree,
  The Grove, Gaea, World Machine, Texturing.xyz (paid).
- **Copyleft (separate programs only, never in the engine):** OpenMVS (AGPL-3.0), MakeHuman (AGPL), MPFB (GPL),
  Blender and its Sapling add-on (GPL).
- **Restrictive model weights:** Marigold-IID (OpenRAIL++), StableMaterials (OpenRAIL), MaterialPalette (uses SD 1.5,
  CreativeML OpenRAIL-M), MatFusion (weights unstated, trained partly on CC BY-NC-ND data), Audio2Face weights:
  legal review before any commercial use. Hunyuan3D excludes the EU (already ruled out).
- **Unclear terms:** EZ-Tree's bundled textures; Sketchfab "Human Materials 1 (CC0)" (CC-BY in its licence field:
  treat as CC-BY); SimpleHydrology's licence only in its README; N8AO CC0 vs ISC; Triplegangers' samples.
- **Real people:** scans of real people are likeness and biometric data under the GDPR; use the CC-BY scan for
  detail only, and our own scans (Meshroom/COLMAP) only with the sitter's written consent.

## 7. Knowledge sources (open to read)

- Filament, *Physically Based Rendering in Filament* (google.github.io/filament/Filament.html; Apache-2.0): lobes,
  cloth, clear coat, lights, exposure.
- Karis, *Real Shading in Unreal Engine 4* and Lagarde & de Rousiers, *Moving Frostbite to PBR* (SIGGRAPH 2013 and
  2014 *Physically Based Shading* courses, blog.selfshadow.com).
- Karis, *High Quality Temporal Supersampling* (SIGGRAPH 2014 Advances, advances.realtimerendering.com).
- Jimenez et al., *Practical Real-Time Strategies for Accurate Indirect Occlusion* (GTAO, 2016); *Separable
  Subsurface Scattering* (2015); *Next-Generation Character Rendering* (GDC 2013, iryoku.com).
- d'Eon & Luebke, GPU Gems 3 ch. 14 (skin); GPU Gems 1–3 and GPU Pro chapters on water, grass and shadows
  (developer.nvidia.com/gpugems, free to read).
- Penner, *Pre-Integrated Skin Shading* (SIGGRAPH 2011 Advances).
- Marschner et al. 2003; Tafuri, *Strand-based Hair Rendering in Frostbite* (SIGGRAPH 2019 Advances); AMD TressFX
  docs (GPUOpen).
- Majercik et al., *DDGI* (JCGT 2019); Crassin et al., *Voxel Cone Tracing* (2011).
- Hillaire, *A Scalable and Production Ready Sky and Atmosphere Rendering Technique* (EGSR 2020); Schneider,
  *Horizon Zero Dawn's cloudscapes* (SIGGRAPH 2015).
- Tessendorf, *Simulating Ocean Water* (2001).
- Brucks, *Octahedral Impostors* (2018); Losasso & Hoppe, *Geometry Clipmaps* (2004).
- Clavet, *Motion Matching* (GDC 2016); Holden et al., *Learned Motion Matching* (SIGGRAPH 2020).
- Epic's MetaHuman and Unreal "Digital Humans" documentation, Unity's *The Heretic* / *Enemies* digital-human
  write-ups: references for skin, eyes and hair set-ups (not their assets).

---

## 8. Backlog absorbed from the TODO

Added 2026-12-11 (branch `todoPlans`, PLAN3 FX) when [docs/TODO.md](TODO.md) was split into three plans: every
look note of the old list (the "not AAA" verdicts, the look bugs, the old "Later" rendering line) is here, mapped to
the roadmap step (section 4) that closes it, or "no step yet". The roadmap A0–A15 and the decisions D1–D12 above are
unchanged. How the engine runs is in the [engine plan](engine-plan.md); what you can do and the behaviour bugs, in the
[features plan](features-plan.md).

**How an item reads.** `AAA-n` is its stable ID; "(was TODO 32)" its number in the old list (the list before the split
is in git at 9f1b188c, docs/TODO.md). Then its **status** (open, in progress, done — with its PLAN3 phase), its
**priority** (P1 next, P2 soon, P3 later), its **size** (S/M/L as in section 4) and its **step**. **The priorities are
first guesses** from the old list's wording and order (and section 4's top ten), for the user to adjust.

Counts: 24 items — all open; P1 5, P2 13, P3 6.

### People

The MCP test drive's look, against photoreal ([FR](../PLAN3.md#phase-fr--the-mcp-test-drive-a-scene-a-person-and-a-team-built-by-an-ai-client-and-their-teaser);
the screenshots of [docs/showcase/rescue-team-script.md](../../showcase/rescue-team-script.md)), is AAA-1 to AAA-8.

- **AAA-1** · partly done (PLAN3 [GM](../PLAN3.md#phase-gm--faces-at-a-close-up-the-clothes-fitted-to-the-sculpted-body-p1body)) · P1 · L · A5, A6 — **Faces**: the face sliders on the base head read as a caricature at a close-up
  (large eyes, a hard nasolabial line, a long woman's head); no scanned or high-frequency base, no detail normal map per
  region; the head cannot be imported as a piece of the body (1.1).
  *Done (GM):* the eyes' size slider ±8 % (was ±14 %: a doll's eyeball at 1; the look of a large or small eye is the
  lids' opening, the arcs); the nasolabial fold a soft crease under the cheek's fullness (was a 1.1 mm groove 2.7 mm
  wide) and its painted line a soft shade; the lids' shade on the eyeball by where this pose's lid edges are (lid,
  squint, the sculpt's arcs) and turned with the gaze (was a shade by height that turned with the eye, the white bright
  round the iris); the lips deeper towards the line between them, the upper's pale roll at its border, the lower's
  middle wetter.   *Left:* the woman's long head (the fem deltas), a scanned or high-frequency base, detail normals by
  region, the slider ranges past these. The face must also live at this close-up (PLAN3 ET did the gaze, saccades,
  blinks, the mouth's visemes, joy, surprise, disgust and the rest): the pupils widen and narrow with fear, anger, pain
  and light (today pupil size is a look slider only, sim/faceSculpt.js; the cats' pupils already widen in fear,
  render/animals.js); the mouth from the voice's sound, not its spelling only; a sad expression (ET has no 'sad' face);
  and expressions that answer who or what he interacts with — the one he talks to, a thing he handles, a threat —
  beyond the gaze on the talk partner and the expressions from his own state only. The head is a piece of the body that
  can be imported: a scanned or sculpted head mesh (.glb) replaces the base head on any figure, fitted at the neck with
  no seam, rigged to the head and neck bones and the face's own controls (lids, jaw, eyes, brows, the gaze), with its
  own skin detail and colours; today the head is only the sculpted base (operator/sculpt.js, faceRig.js) and imported
  models go only to the object library.
- **AAA-2** · partly done (PLAN3 [GJ](../PLAN3.md#phase-gj--fabric-you-can-name-skin-that-takes-the-light-p1look)) · P1 · M · A6 — **Skin**: plastic-smooth at the close rung in the Rig's studio (the pores and the
  subsurface do not show); a soft line across the upper chest where the bare body's layers meet (1.2).
  *Done (GJ):* the operator program's direct diffuse wrapped round the terminator per channel where it is skin (red
  the furthest: pre-integrated scattering's shape without its table), its red lit by the normal before the relief, the
  occlusion warmer on skin (every rung and tier, a few instructions a light); at the close rung pores as small pits
  (larger on the nose and cheeks, rougher and darker in them), the skin's criss-cross of fine lines, the highlight
  broader where they are too fine to see. *Left:* a dual specular lobe, a screen-space SSS blur on high/ultra, the ears'
  and nostrils' transmission, the chest's seam.
- **AAA-3** · open · P1 · L · A7 — **Hair**: short hair and the shells read as square tiles at a close-up (the 1.2 cm
  groom cells); body hair at a density of 0.08 reads as a pelt (1.3).
- **AAA-4** · partly done (PLAN3 [GJ](../PLAN3.md#phase-gj--fabric-you-can-name-skin-that-takes-the-light-p1look)) · P1 · M · A3 — **Garments**: the patterns' cloth reads as smooth coloured plastic (no weave, no
  seams or stitching, few folds); the boots' shell did not show in the Rig; no cloth can be set sheer (voile, organza,
  chiffon, gauze) — every garment material is opaque (1.5).
  *Done (GJ):* each garment's material is the material library's (render/materials.js `matUnique`, its new `sheen`
  option: the fibres' Charlie sheen tinted by the albedo) with a procedural fabric by cloth (operator/clothFigure.js
  FABRICS: plain cotton, denim twill with gold topstitching, wool twill or knit, canvas, nylon ripstop, silk satin,
  leather grain): the weave's relief as a surface-gradient bump in the pattern's metres, the yarn's streaks, a soft
  crumple, a fold and welt along every panel edge with a row of stitches (each vertex's nearness to its panel's edge,
  `seamNearness`), each band-limited to the pixel and off on low/lowest (the library's detail); before, the cloth was a
  smooth tint.   *Left:* the strain-driven wrinkle normal, CC0 fabric scans, the boots' shell in the Rig, the clipping (AAA-9: fitted in GM but for the posed creases), sheer and translucent fabrics (voile, organza, chiffon, gauze: a per-fabric openness, the skin and the garment under it seen through, light through the weave, layers over opaque cloth; today every garment material is opaque).
- **AAA-5** · open · P2 · S · A0 (bench), A4 — **The Rig's stage**: a saturated blue gradient over a flat sand floor, no
  environment for a portrait (1.11).
- **AAA-9** · mostly done (PLAN3 [GM](../PLAN3.md#phase-gm--faces-at-a-close-up-the-clothes-fitted-to-the-sculpted-body-p1body)) · P1 · M · A3 — **Cloth through the body** (CM, sculpting phase 4): an obese chest pokes through the
  shirt where it meets the arm; small slits at the shoulder seams and armpits — seen 2026-12-10 in `faceGallery`'s
  close rung (FP `F-fg-face0.png`) as large ragged holes under both arms and at the neckline of the home shirts, the
  skin through them (1.5).
  *Done (GM):* the drape (made on the average skeleton against the layers' field) fitted to the body as drawn, when the
  garments are built and again when the build changes (sim/clothDrape.js `fitDrapes`, operator/clothFigure.js
  `ClothRig.fit`): both taken into the build's rest space (its bone maps), each garment pushed out of the sculpted mesh
  to its offset, the push spread to the cloth round it, layered over the garments under it, skinned near the skin as
  the skin under it at its offset (the body's weights at the nearest triangle: a jacket moves with the shirt under it),
  then back to the bind pose; in the Rig's sculpt mode to the live copy, once a stroke rests. No garment vertex inside
  the body at rest on the obese, heavy, woman, bodybuilder and average builds (before: up to 40 a garment, 15 mm deep).
  *Left:* posed, the deep creases (the buttock on the thigh, the armpit in a crouch or an aim) where the body meets
  itself; a mask of the skin under a garment would hide them.
- **AAA-10** · open · P2 · M · A7, A12, A14 — **Hair and fur** (CM, sculpting phase 3): long hair reads as flat stringy
  cards and pokes through helmets and hats; short hair, stubble and brows are heavy close up; a groomed dog's coat looks
  patchy with shaggy pale leg columns; the wet highlight can glare on a beard; the hair casts no shadow; hoofed beasts,
  the fox, apes and monkeys have no groom of their own (1.3, 1.6).
- **AAA-19** (was TODO 50's left) · open · P3 · M · no step yet (1.4) — **Bodies, the parade's**
  ([FH](../PLAN3.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle),
  `bodyParade`): the far crowd has one silhouette for every build; the muscle view is the skin drawn as muscle over his
  lean bake, not modelled muscles; the skinny neck and the woman's neck seam (not looked at since the sculpt fix).
- **AAA-20** (was TODO 26, 41, 42's left) · open · P2 · M · A5, A6, A7 — **Faces that live, further; the face gallery**
  ([ET](../PLAN3.md#phase-et--one-ladder-for-a-human-faces-that-live-goosebumps-the-first-person-hands)): the pupils widen
  and narrow with fear, anger, pain and light (today pupil size is a look slider only; the cats' pupils widen in fear);
  the tongue's own   shapes (the visemes move the jaw and lips, the tongue lies on the mouth's floor); the mouth from the
  voice's sound (today visemes come from the line's spelling only); a sad expression (calm, strain, fear, pain, anger,
  shout, dead, asleep, joy, surprise, disgust exist); expressions that answer what he interacts with (the gaze already
  goes to his target, the one he talks to, a noise; the expression comes from his own state only); the voice changed by
  his emotion (today audio/voice.js applyState changes vocal sounds with hurt, fear and breath; spoken lines use the
  browser's speech voice at the voice's fixed pitch, rate and loudness; no anger, joy or sadness in the voice); sweat beads (the body weather's
  sheen only); the ears' and nose's size are the face sculpt's (DB); the far face is the low sculpt's painted one (no
  baked texture of his own face); small kit beyond jewellery (buckles, a watch) not yet meshes of their own;
  goosebumps' fine body hairs drawn as hairs. `faceGallery`'s close rung (FP): the three nearest sitters stand 0.65 m
  apart and rub their hands in front of them in the cold, their forearms through the neighbour's body
  (`F-fg-default.png`); their shirts: AAA-9.
- **AAA-22** · open · P3 · S · no step yet (1.4) — **Your hands in first person**: the gloves read as smooth coyote
  mitts rather than fingered hands at the aimed pistol's distance (FO); CV listed the first-person arms as blocks and
  the reload a tip of the gun (the hands, sleeves and rifle sculpted since, ET: check what is left).
- **AAA-23** · open · P2 · L · A10 — **Animation** (old "Later"): motion-captured clips and smooth blending; full-body
  IK on uneven ground (done: a driver's hands on the wheel, operator/rig.js `wheelHands`; the crew's hands and feet on
  ropes, bars, rungs and footropes, `setIKPose`; a rider's hips, grips and pegs, render/riderIK.js); facial animation
  beyond the rig (BV). Motion capture from video: [FEAT-3](features-plan.md#open-requests).

### Animals and plants

- **AAA-11** (was TODO 32's left) · open · P3 · M · A14 — **Feathers**
  ([FQ](../PLAN3.md#phase-fq--the-feathers-modelled-as-the-fur-is-barbs-shells-light-through-the-vane)): the user's AAA
  path (2026-12-10, "the feathers modelled like the fur") is built in FQ; its verdict, **not AAA yet**: at a metre the
  plumage still reads as layers of like cards (rows banded by their lift and shading, a shingled look on the small
  birds), with no occlusion between the layers; from above the eagle's small coverts read as rows of planks; a few
  feathers at the back of the crown stand out; the iridescence is subtle in the aviary's dusk light; small birds are
  still hidden by grass taller than they are. Left from FK and FQ: no moult or broken feathers, no feathers shed by a
  hit; a bat stays furless; no preening by the beak through a feather; chickens cannot flutter up onto a perch; no
  magpie and no mallard (their sheen is ready in `plumageOf`'s iri, neckIri, tailIri) (1.6).
- **AAA-8** · open · P2 · M · A9 — **Crowns**: the broadleaf forest's crowns one size (lollipops) (FR; 1.7).
- **AAA-12** (was TODO 33's left) · open · P2 · M · A9 (bark relief: A11's POM) — **Trees and plants close up**
  ([FJ](../PLAN3.md#phase-fj--trees-in-detail-close-up-each-kinds-bark-moss-fungi-ivy-ants)): the bark's relief is the
  texture's normal and a bump, no parallax or displaced bark; the growths do not burn or fall with the tree (they go as
  its bark chars, none on a felled tree); ivy stays on the bole (not out along the limbs); no wasps flying at the nest;
  the ants do not react to you, carry nothing and have no mound; the litter and the roots take the ground as level; the
  mosses do not grow or dry over the days. From CW: the sea plants are voxels (no swaying, the fish not placed by
  them); lianas without leaves along them (1.7).

### Ground, water, sky

- **AAA-6** · open · P2 · S · A11 — **The pond**: its water a flat grey disc at dusk (FR; 1.9).
- **AAA-7** · open · P2 · S · A11 — **The terrain's edge**: a cliff into the base plane (FR; 1.8).
- **AAA-13** · open · P2 · M · A11 — **Water and shore look bugs**: the frigate's lowest strakes make a stepped edge in
  a trough ([vehicles: known limits](../../engine/vehicles.md#known-limits)); two straight dotted dark lines across the dry
  sand and the dunes, seen again 2026-12-10 in `dunes`' opening view, cause not found
  ([BX](../PLAN3.md#phase-bx--shores-sand-banks-the-swash-and-dunes)); the armour range pond's sheet still shows stepped
  sides over the bank's near edge (DC); coarse swash far off (the sea's mesh; DS); the seaSpray causeway's foam in hard
  squares (AV); the wet boat (a drying front tried, not changed; DS) (1.9).
- **AAA-16** · open · P2 · M · A11, A4 — **Snow and ground look bugs**: far snow bright under a high sun; the snow's
  column-step border with the grass and the slits; the armour range's grass strips with a faint grid (DS, AV); the
  winter yard's shadows on the snow a very dark brown at sunrise (AV); snow on the windscreen's foot and in the wheel
  arches not drawn (the polish fixes); the motocross ground's silhouette is not displaced and puddles form in the ruts
  only when it rains (DT) (1.8).
- **AAA-17** · open · P3 · S · A13, A2 — **Sky and night look bugs**: faint vertical stripes in the dark sky in every
  capture, cause not looked into ([CU](../PLAN3.md#phase-cu--the-night-sky)); the aurora's ribbons end in a straight
  vertical edge seen edge-on; clouds: a faint lattice under a closed storm deck at a few frames a second (a rotated or
  blue-noise jitter would take it; [weather: known limits](../../engine/weather-sky-water.md#known-limits)); tankDuel at
  night: its conjured fog barely shows (1.13).

### Light, materials, the frame

- **AAA-14** (was TODO 21's left) · open · P2 · M · A2/A15 (SSR), A4 — **Reflections**
  ([EQ](../PLAN3.md#phase-eq--the-cars-mirrors-and-reflections-by-distance)): the windows' glass, the cars' paint, glass
  and chrome, and the polished floors stay on the sky's map (the probe's cube is there for them: their materials'
  envMap, PMREM'd, at the cost of a program and a blur per update); no screen-space reflections; the convex
  surveillance mirrors keep their own cube (render/surveil.js) (1.11).
- **AAA-15** (was TODO 29's left) · open · P3 · S · A2 — **Lens**: emissive surfaces as flare sources; object motion
  blur by velocity (EL; 1.14).
- **AAA-18** · open · P2 · M · A8, A12, A2, A7, A3, A9, A11 — **The quality tiers' missing rungs**
  ([CF](../PLAN3.md#phase-cf--quality-scales-with-the-hardware-the-audit)): 2K textures on ultra (A8), shadow cascades
  (A12), screen-space reflections (A2/A15), hair and cloth on figures (A7, A3), forest billboards (A9), the view
  distance (A11). Measuring them needs a discrete GPU (D11; [ENG-25](engine-plan.md#tests-and-verification)).
- **AAA-21** · open · P3 · S · no step yet (1.10) — **Kit and props**: the plate armour not sculpted, no night look on
  the command post's monitor wall (PLAN1's leftovers); the crag's rock still a tilted slab with its holds in even rows
  (where they are is the model's, models/climbRock.js features, which the climbers' routes use).
- **AAA-24** · open · P2 · L · A2, A4, A8, A12, no step yet — **Rendering** (old "Later: scale and rendering"): global
  illumination (A4), better shadows (A12), temporal anti-aliasing (A2), reflections (AAA-14); volumetric smoke, steam
  and fog instead of particles (no step yet); authored models (A8). (Streaming:
  [ENG-14](engine-plan.md#seamless-areas-and-streaming).)
