# The eyes: light, focus, aim, tiredness, reflections

[FEAT-348](../../plans/PLAN.md#feat-348) (WP-EYES2, 2026-12-25). What a person's eyes do on their own besides the gaze
and the blinks ([faces that move](hair-and-faces.md#faces-that-move)) and the eye's shading
([skin and eyes, FEAT-341](hair-and-faces.md#skin-and-eyes-feat-341)). It works on the Rig's head and on every agent:
the same figure (operator/rig.js `OperatorFigure`), the same program, no new material. Every number is in
`src/files/rules/eyes.json`.

## What it does

| | How | Where it is set |
|---|---|---|
| **The pupil by the light** | The illuminance reaching his eyes from the scene's lights (below) → the luminance he adapts to (as a grey card: × `reflect` / π) → the diameter by Moon and Spencer (1944), `D = a − b tanh(c log10 L)`, 2 to 8 mm: about 2.2 mm in sunlight, 3.5 in a room, 5 under a street lamp, 7 by moonlight | his surroundings, each frame his face is close |
| **Constriction faster than dilation** | Eased toward the target with a 0.3 s time constant narrowing and 2.5 s widening (`pupil.constrict`, `dilate`) | |
| **The near response** | Focused near, the pupil narrows: up to 1.2 mm less at 0.25 m, none past 2 m (`pupil.near`) | his look-at target's distance (`setLookAt`); nothing to look at: 6 m (`idleFocus`) |
| **The eyes converge** | Each eye turned in by atan(ipd / 2 / d) toward what he looks at (ipd 63 mm, at most 0.25 rad), eased | the same distance |
| **A lazy eye** (strabismus) | One eye's aim off the other's by the sculpt's `lazyX` (−1 in .. 1 out, × 0.3 rad) and `lazyY` (−1 down .. 1 up, × 0.18 rad), on his left eye with `lazyLeft` ≥ 0.5, else his right; added after every gaze and the vergence, so it is kept through look-at, glances and captured faces | the Rig's 😀 Face tab › 👁 Eyes (three sliders), `looks.face` on an agent, the assistant's face tool (its fields are the sliders) |
| **Tiredness** | 0..1: the white reddened toward its edge, the bloodshot veins drawn (the sculpt's pattern, × 0.9), the lid margins and the inner corner reddened; eased in and out (0.4 /s) | `setLife({ tired })`; agents: `lifeOf` → `tiredOf(e)`: their `fatigue` (or `tiredEyes`), else what their `stamina` lacks × 0.6, exhausted 1; or the **tired** face state (faceLife.json emotions: lids heavy, brows and corners down, a little pale), its share × 0.85; the larger |
| **Crying's red** | Its own input, 0..1: the whites, the margins and the inner corner reddened, no veins (WP-FACEEMO's crying sets it) | `setLife({ cryRed })` (the older `red`, the red eyes of gas, smoke and grit, `uFL.w`, is unchanged) |
| **The iris by seed** | An agent with no iris of his own: his seed's (garment.js `faceOf` face2.w) bin of a palette by weight: dark brown 14 %, brown 40 %, amber 4 %, hazel 12 %, green 8 %, grey 6 %, blue 16 %, a little lighter or darker within it (a dark skin's seed stays under 0.25: brown) | `iris.seed`; the editor's swatches (brown, dark, hazel, amber, green, blue, grey, violet) or any colour set `looks.face.iris` over it |
| **The cornea mirrors the scene** | Its tear film: 0.02 roughness over the cornea, 0.08 the sclera (wet; the key light's highlight sharp in it), the sky's image-based light and the light probes as before (three's env map, probe GI's specular occlusion). On **high and ultra** at the close rung, the view's one reflection probe (render/reflections.js: a cube map round the camera, drawn a face or two a second) in place of the sky's map on the cornea and, a third as much, the sclera: the room, the street, the people behind the camera seen in his eyes, not a fixed studio; Fresnel from 0.025; none under the lids | `reflect` |
| **The inner corner** | On the ICT head: the caruncle (pink, moist, 0.16 roughness, a fine grain), the plica's fold by the ball (paler, 0.1) and the wet lid margin all round the eye (0.12), each a soft region measured on the head's mesh (the margins meet at 20.4 mm from the middle, the caruncle in front of them); reddened by tiredness and crying | `innerCorner` |

The sculpt's own **pupil** slider scales the light's diameter (its 0 is 4 mm); the far painted eye (the sculpt's far
and low heads) takes the same scale. A person's own **pupil size** (FEAT-355, `face.pupilRatio`, eyes.json `pupilRatio`: the pupil as a share of the iris at
the base light, the Face tab's *Pupil: share of the iris* or an agent's looks) scales the drawn pupil by ratio / 0.341 (the
ICT eye's own; none set: 1), the light and the focus working on it as ever; his **iris** colour (`face.iris`) wins over
his seed's palette ([the head's settings](hair-and-faces.md#the-heads-settings-by-editor-and-agent-feat-355)).

## The light at his eyes

`operator/eyeAim.js eyeLuxAt(scene, p, n)`: the scene's lights in its top two levels (the sun, the sky, an editor
stage's studio, the light rig's pool of lamps and torches: render/lightRig.js), looked for again every 30 calls, each
read in the engine's units (`light`): a directional light × 40 000 lux by the angle to his face's front (a little from
behind: wrap 0.25); the hemisphere's sky and ground × 9000 by how much he faces up; an ambient light × 9000; the sky's
image-based light × 3000 × its intensity; a point or spot light × 60 / d² within its distance and cone. Then × the
view's exposure^0.5 (render/view.js `exposureAt`: the engine's lights are not physical, so a scene drawn brighter
counts as brighter). Starlight at least (0.002 lux).

**Shadows** (WP-EYES2, FEAT-477 point 6): every `shadow.every` (6) frames a figure, `eyeShadow` marches the view's voxel
world (render/view.js hands it in as `EYE_VIEW.solid`, the root's inverse and the voxel's size with it) from his eyes toward
the key light (the brightest shown directional light: the sun) and twice for the sky (straight up, and up past his face's
front), from 0.3 m out to 40 m in steps of the voxel (at most 0.25 m). The sun hidden: its light × `sunHidden` (0.006: direct
sun ~100 000 lux, a room off its windows a few hundred); the sky's (hemisphere, ambient, image-based) × 0.08 .. 1 by the open
rays. A helmet worn (or `fig.eyeBrim`, 0..1, any hat's) takes `helmetBrim` (0.55) of the sun when it is high (its
elevation's sine over his head's up past `brimAbove` 0.35). A face indoors dilates (about 2.2 mm outside to 3 mm and more
in), under a roof, a tree's leaves, a bridge. No world (an editor stage, human.html): nothing hidden.

**Not counted:** the light bounced off walls (left to the sky's share), emissive surfaces, a hat from an outfit (only the
helmet and `fig.eyeBrim`), the figure's own body (his arm over his eyes).

## The key light on the eye (WP-EYES2, FEAT-477 point 6)

[FEAT-477](../../plans/PLAN.md#feat-477) point 6 (2026-12-31), written from the papers (Jimenez et al., *Next-Generation
Character Rendering*, the eyes; no code copied). The key light (operator/eyeAim.js `keyLightOf`: the brightest shown directional
light) is bound each frame his face is close (level 2) on the tiers `key.tiers` lists (medium, high, ultra; low and lowest
off): `uEyK` its world direction and its elevation over his head's up × how much it is in front of his face, `uEyC` its colour
× intensity / π × what reaches his face (the voxel test, a brim) and its share of the light at his eyes (0: off). The shader
(operator/eyeShade.js `eyKeyL`, in the eyeball's own branch, each inlined once: none of it in the lights' loops) adds it as
light on the albedo, after the eye's surface. Every number in eyes.json `key`.

| | How |
|---|---|
| **The sclera scatters** | A soft white, not a hard one: the wrapped diffuse's extra over N.L ((N.L + 0.45) / 1.45 − max(N.L, 0)), warm pink (`scatter.color` × 0.55), past the terminator and into the shade; none on the iris. The white greyer and a little bluer toward the limbus (× `limbus` at the iris's edge, back to 1 at 1.35 × its radius: the thinner sclera there); the veins wider (× 1.7) and fainter (× 0.7), as under the surface |
| **The iris's caustic** | The cornea's lens focuses the key on the iris's far side: the light's sine to the ball's normal s (grazing 1) and the iris's outward way at the point (skinA6.js `a6EyeUV`'s `eyT`, from the surface's derivatives) give far (1 on the side away from the light); a crescent g × far^mix(6, 1.5, s) × 2.4 on the outer iris (r 0.3..0.9), g = smoothstep(0.25, 0.85, s) × the light entering (N.L above −0.35): none with frontal light, growing and widening as it grazes; the side toward the light darker (× 1 − 0.35 g); the fibres (`eyF`, the iris's fibre height) catch it |
| **The lids' and lashes' shade** | The band under the upper lid (garment.js's id 23: the lid's edge by faceRig's lid pose) widened as the lid closes (0.22 rad × 1 + 0.8 × its closing); the upper lashes' fine striped shadow under the edge when the key is above his face (dark 0.3 × the key's share, its band 0.1 × (1 − elevation) below the edge: nearer the edge as the key rises); the corners' occlusion, the close eye's occlusion shell and the wet line on the lower lid (skin.json eye.wetLine) as before |
| **The pupil's ruff** | A dark ring just past the pupil's edge (0.55 at 0.012 out, 0.009 wide), where the close eye's detail resolves |
| **The close shadow's hook** | `eyKeySh()` (GLSL, `EYE_KEY_SHADOW_HOOK`: returns 1) and `EYE_KEY_SHADOW.node` (render/tslLook.js) multiply the key's terms: WP-FACELIGHT's per-figure close shadow map replaces them with the key's shadow at the point |
| **MakeHuman's eye** | The same `eyKeyL` on its own material (skinA6.js `mhEyeShader`: its emission at three's emissive chunk), the figure's `uEyK`, `uEyC` (mhEyesTeeth.js); the fibres flat (its texture's own) |
| **WebGPU** | render/tslFace.js (the ICT head's eyeball: the scattering, the caustic, the limbus, the veins, the ruff) and render/tslLook.js `eyeNode` (MakeHuman's) through `eyeKeyNode`; the lashes' shadow and the widened band are not: the lids' shade on the ball is not ported (gpuPath.json) |

**Not done:** the sclera in the separable SSS pass (render/skinSSS.js): the pass has one kernel in mm on the skin and the
alpha carries only the specular's share; the sclera's scattering is far shorter (sub-mm), and its blur at the skin's width
would smear the veins and the limbus into the iris and the lids; a second width would need the mask to carry it and the pass a
branch a tap. The wrapped term gives the soft look for a few instructions. Only the key light (one directional) gets the
caustic and the scattering, not the lamps.

**Cost:** a close eyeball pixel ~25 instructions more on medium and up (one normalize, a pow, a few smoothsteps); the figure's
fragment 96 830 → 97 856 characters (shaderCompile.json's ceilings raised with a note). CPU: a close figure's light scan once
more for the key, and every 6 frames three voxel marches (~160 lookups each at most).

## Sight: blindness and the eyes ageing (FEAT-460)

[FEAT-460](../../plans/PLAN.md#feat-460) (WP-SIGHT, 2026-12-30; the user: "a blindness slider, allowing to simulate also bad
sight getting older of the eye"). How well he sees is one number, **1 sharp .. 0 blind**: his looks' `sight`, or, left
out, his age's (`src/sim/eyeSight.js`, numbers in `src/files/rules/eyeSight.json`). The same number draws his eyes and is
his sight in the game.

| | How | Where it is set |
|---|---|---|
| **By his age** (the default) | sight = 1 − `age.loss` at his years (his stored age, sim/ageYears.js; his body's own skin age first, as the age look's): none in a child or a young man, presbyopia and the lens clouding from the mid-forties, faster after 60 (0.97 at 55, 0.92 at 65, 0.82 at 75, 0.68 at 85) | his age: human.html's age, the Rig's, an agent's `looks.age` |
| **His own** | `looks.sight` 0..1 over his age's; none (undefined) his age's again | human.html's 👁 eyes tab: **Sight** and **↺ Sight by age** (`&sight=0..1`, `faceLab.sight(v)`, null his age's), kept in the agent bound as his face is (🧵 Strands' 💾 Save to agent, `&agent=`); the Rig's agent panel › 🩹 Skin › *Sight* (✕ by his age), saved with the agent; an agent's own `sight` in a scene (over his looks') |
| **The lens's haze** (a cataract) | `look.haze` by the loss: a milky haze over the pupil (0.12 at a loss of 0.15), spreading over the iris as it thickens (its edge at `hazeR` 0.1 + 0.3 × haze of the ball's uv radius, the iris's edge 0.425); 1 (blind) the clouded blind eye's milky white-grey over the iris and pupil | uFM.x (his left eye), uFM.y (his right): operator/faceAnim.js `eyesM`; a blind eye of his looks (`blindEye`, `blindKind`) wins on its side |
| **The arcus** (arcus senilis) | a grey-white ring just inside the iris's edge (r 0.4, 0.018 wide), the larger of `arcusAge` (from 45 years, 0.7 at 75) and `arcusLoss` (by the loss), × `arcus.mix` 0.7 | uEyP.w's fraction (its whole part the cornea probe's flag): operator/eyeLife.js |
| **The pupil** | slower (its time constants × 1 + 2.5 × loss) and swinging less about the eye's base (× 1 − 0.85 × loss): a blind eye's hardly moves | `pupil`: operator/eyeLife.js `EyeLife.step`'s `sight` |
| **In the game** | ai/perception.js `senses` (every AI that senses through it: the squads, the guards): his sight range × `game.range` by his sight (0.42 at 0.6, 0.7 at 0.8: a short-sighted man sees less far), his time to notice × 1 + loss, his hearing × 1 + 0.35 × loss; `perceive`: a target's size × `game.acuity` (the detail he makes out). Below `blindBelow` (0.05) he sees nothing (range 0) and goes by his ears | the same number (`agentSight`: an agent's own `sight`, else his looks') |

**Detail by distance** (`lod`): the graded haze and the arcus on the close eyeball only (the face's level 2: the close rung);
further out only a haze of `farHaze` (0.5) or more, which the far painted eye draws as its milky blind look; no arcus.
On **WebGPU** the same on the ICT head's eyeball (render/tslFace.js, with the blind eye it lacked before).

## Cost

- At the face's **level 2** only (close): per figure a frame, the lights' sum (a few to ~20 lights) and the EyeLife's
  step; levels 0 and 1 nothing but a lazy eye's four numbers. The uniforms are bound once (his material's `uEyA`,
  `uEyP`, shared with his ICT head's material).
- The shader: an eyeball pixel a few instructions more (the pupil's scale, the tint, the tear film's roughness); on high
  and ultra with the probe one cube lookup and a Fresnel term; the inner corner a skin pixel of the ICT head three
  ellipsoid tests (it returns at once away from the eyes).
- The probe: the view's existing one (render/reflections.js `eyesWant`), drawn while a close face on high or ultra wants
  it: its tier's faces a second (high 6, ultra 12 faces/s at 96 and 128 texels), the same as for one mirror.

## Files

`src/operator/eyeLife.js` (the logic, pure: pupil, vergence, lazy eye, tiredness, iris by seed), `src/operator/eyeAim.js`
(on a figure: the light, the focus, the probe's request and binding), `src/operator/eyeShade.js` (the GLSL and its
splices), `src/files/rules/eyes.json`, `test/eyes2.test.js`; touched: `src/operator/skinA6.js` (the eyes' splices and
uniforms after A6's; MakeHuman's eye: the pupil remapped on its texture, the white reddened), `src/operator/faceRig.js`
(`FACE_VERT`: each eyeball its own aim), `src/operator/mhEyesTeeth.js` (each MakeHuman eye its own aim, its `uEyP`),
`src/operator/rig.js` (`updateFace` → `stepEyes`, `setLife`'s `tired`, `cryRed`), `src/operator/faceAnim.js`
(`lifeOf`'s `tired`), `src/files/rules/faceLife.json` (the `tired` emotion), `src/sim/faceSculpt.js` (`lazyX`, `lazyY`,
`lazyLeft`), `src/render/reflections.js` (`eyesWant`), `src/render/view.js` (the exposure, the probe asked and bound).

(WP-EYES2, FEAT-477) eyes.json `key`, `shadow`; eyeShade.js `EYE_KEY_GLSL` (`eyKeyL`, the hook), the splices; eyeAim.js `keyLightOf`,
`eyeShadow`, `openToward`; skinA6.js (`eyT`, MakeHuman's eye); render/view.js (`EYE_VIEW.solid`); render/tslFace.js, tslLook.js
`eyeKeyNode`, `EYE_KEY_SHADOW`; `test/eyesKey.test.js`.

(FEAT-460) `src/sim/eyeSight.js`, `src/files/rules/eyeSight.json`, `test/eyeSight.test.js`; `eyeShade.js` `EYE_SIGHT_GLSL`
(garment.js's eyeball), render/tslFace.js, ai/perception.js `senses`, `perceive`.

**Not done here:** the WebGPU path (render/tslLook.js `eyeNode`, MakeHuman's eye; the operator figure's port) has none of
it, as it has none of A6's eye; the screen-space reflection (the probe stands for it); the pupil's own hippus (its small
restless swing); the iris's colour on MakeHuman's eye texture (its own).
