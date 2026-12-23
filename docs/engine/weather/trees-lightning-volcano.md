# Trees, lightning, the volcano, breath and the weather on people

Trees and grass in the wind and in blasts, wet leaves and rain on glass, lightning strikes, the volcano and
lava in water, breath, dew and frost, the weather on people and animals, and candles close up. The water on
the land (the waterfall, the river and the mill) is in [water on the land](land-water.md).

History: [PLAN3 DM](../../plans/history/plan3-da-dn.md#phase-dm--glass-and-hail-light-through-glass-shards-hail-as-ice-and-its-damage).

## Wet leaves and grass; rain on the glass

- In the rain the leaves and the blades are wet through, a quarter darker and glossy (the water a film; its
  drops knocked off by the next).
- Dew beads (a fixed pattern of cells on each leaf, glinting) sit only on still leaves in damp air when it is
  not raining; none of them glow (only hoar frost's crystals do).
- The beads on the panes (render/glassRain.js, sim/glassDrops.js) are a 512-texel texture over a 0.4 m tile,
  each bead's cap tilt smooth to its rim (0.8 there: a contact angle of ~70°), mipmapped so that at a distance
  they come to their mean, a faint wet sheen; clear water (a touch lighter at its top). See them on the car
  windows in rainyYard and hailstorm.

## Trees and grass in the wind; detail by distance

render/trees.js. The trees sway with the wind (more towards the top, in its gusts), their branches swing, more
towards their tips, and the leaves flutter; the grass bends. Close up every leaf card and twig is drawn;
further off the crown is thinned evenly to fewer, bigger cards, the thin twigs are left out and the leaves
cast no shadows; the grass thins out to fewer, wider tufts and is gone past ~70 m (the turf shows). Their
simulation is the scene's voxels (a crown is ~100 m³: finer voxels for a tree close up would cost far more
than a candle's patch).

## Trees and blasts

sim/explosions.js, sim/trees.js. A blast shreds a tree's leaves and blows them off (further out than it throws
anything), snaps its branches (the thicker, the nearer: right at it the wood is thrown, further off a branch
breaks and drops), and splinters its trunk close to it. The trunk's damage adds up blast after blast: a
grenade at the bark gouges it, a second one (or a rocket) cuts it through, and when half of its cross-section
is gone the rest snaps. A tree cut through comes down as one: it swings over about the cut, away from the
blast, slowly at first and faster, and lies along the ground (on top of what is there), the stump left
standing; its voxels lie where it came down (it burns there).

## Lightning

sim/lightning.js. **Use it**: Weather: "Lightning (strikes a minute)" (the Storm preset sets 3), "Lightning
strike now"; `&strike=x,z` in the link.

- In a thunderstorm a strike goes to what stands highest round where it comes down (a tree, the church's tower
  and roof, a mast).
- Where it hits, the current heats what it passes in an instant: the wood under it for a few metres is
  scorched and split along its length, a burst of steam at the top blows off leaves, bark and loose parts (a
  roof's tiles crack), and what can burn there catches (a struck tree burns, the grass round it catches). A tree
  is split by a strike and now and then breaks and comes down (more likely struck a second time).
- Drawn as a jagged, forking channel that flickers two or three times in a quarter of a second, the sky
  lighting up with it; thunder (the crack, then the rumble). The flashes inside the clouds are
  [the clouds'](sky-and-clouds.md#clouds-by-the-weather).
- Not under cover: indoors, underground, in space.

## The volcano

models/volcano.js, sim/volcano.js, render/volcano.js. It stands on the island's main hill and sleeps until a
dragon moves within 6 m of its crater; then it erupts: a blast in the crater (heard far off), lava welling up
in the vent at 1.5 m³/s (molten basalt at 1200 °C, which fills the crater, runs over the rim and down the
flanks as a liquid, sets grass, trees and houses alight and sets into dark rock as it cools), glowing lava
bombs thrown out of the crater, and a hot ash column over it. After three minutes it calms down.

Its voxels are hidden and the cone is drawn as a mountain over them: dark basalt with rough clinker on the old
flows, grey ash streaks, red-brown oxidised scoria and sulphur crusts round the crater, scrub on the lower
flanks; while it erupts the crater and the vent glow. Fresh lava open to the air crusts over: dark rock
glowing dull red, with bright cracks that shift as the flow moves under it.

### Lava in water

sim/volcano.js. Lava that runs into the sea is quenched: it sets within seconds and the sea boils off it in
clouds of steam. Lava that runs into the canal or the pond boils them where it touches: ~1 MW/m² of contact
(three times that while it is molten and shatters), the water heats to boiling and goes up as steam, a voxel
of it boiled dry is gone, and the lava sets with a dark crust against it. (A pond's bed holds its water: it
seeps into the soil only as far as the soil is not wet through.)

## Breath, dew and frost

render/breath.js, render/trees.js; Weather: "Misty morning", `&dew=1`. In cold air the guards' breath and
your own show (what you breathe out is warm and saturated: mixed into cold air it condenses, more the colder
and damper; every few seconds, faster when running). When the air is at its dew point the grass and the
leaves of the trees bead with dew (wet, glossy, the drops glinting); below freezing they are white with hoar
frost. Dead fuels take up water towards what the damp air holds (they are harder to light).

## The weather on people and animals

sim/bodyWeather.js, render/bodyWeatherFx.js; described in
[People and AI: the weather on the body](../people-and-ai.md#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs).

- The rain wets each man region by region, from above and the wind's side, as open as the sky is over him
  along the drops' slant (a roof keeps it off, a tree's leaves some, the wind drives it in under the eaves).
- Wading wets him to the water line and leaves its mark while it dries; puddles, passing cars and breaking
  waves splash him; he dries by the air's temperature, humidity, wind and sun.
- The ground under his feet cakes his boots, shins, knees, front or side with mud, sand, dust or blood in its
  colour, washed off by water and rain, drying paler and flaking.
- Snow settles on his head and shoulders in the cold and melts in warmth; a hard frost rimes his beard; his
  breath shows at his effort's rate; he sweats with effort and heat.
- Hair, fur and live cloth move with the wind at him; he leans into a gale.
- Dogs and animals the same, one value each, and they shake off when they leave the water.
- Stepped four times a second per figure (staggered), drops near the camera only. The Rig's sculpt mode has a
  Weather tab to set it all by hand on the agent.

## Light close up

Candles standing together (an altar's, a candelabra's) are one soft light over them, each about a twentieth of
a torch's (their heat release); the helmet lamp dims with how near what it falls on is (the eye adapts): a
white altar cloth a metre off is not burnt white.
