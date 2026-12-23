# Reflections by distance, and the cars' mirrors (PLAN3 EQ)

One system for every reflecting surface (render/reflections.js `Reflections`, `view.reflections`), its numbers one
section of the one quality table (render/quality.js `TIER_SECTIONS.reflect`); and the cars' mirrors that use it. PLAN3
[EQ](../../plans/history/plan3-eo-ez.md#phase-eq--the-cars-mirrors-and-reflections-by-distance). The water's own planar mirror is
render/waterMirror.js ([quality-tiers.md](quality-tiers.md#what-medium-and-below-leave-out)).

## Reflections by distance

A surface is registered once and drawn each frame at the level its distance, its size on the screen and the tier give
it:

| level | what it shows | its cost |
|---|---|---|
| `grey` | past `envFar`, or no sky light: a plain sheen (the library's `mirror`) | none |
| `env` | the sky's environment map (the scene's image-based light) or the surface's own material (`plain`) | none |
| `probe` | within `probeNear`: one shared cube map round the eye, `probeRes` a face, a face or two drawn again at `probeHz` | one face a few times a second, to `probeReach` |
| `planar` | within `near` and at least `minPx` across: a real planar reflection (three's Reflector) | the scene drawn again, to `reach` |

- **The budget**: at most `live` planar reflections at once (the biggest on the screen: `px × prio`), at most `renders`
  drawn in one frame, the water's own mirror (`waterMirror.drawn`) one of them in the frame it is drawn; each drawn every
  `every[0..2]` frames by the third of `near` it is in (the longest overdue first), keeping its last image between (its
  texture and its matrix together). Its texels by its size on the screen (`planarRes`: a power of two, `px` texels a
  pixel, within `minRes`..`res`), made again only when they should halve or double. A planar one shows the probe (or
  the sky) until it has its first image.
- **Hysteresis** at each edge (15 % for planar, 10 % for the probe) so a surface does not flicker between two.
- **Users**: the cars' mirrors (render/carMirrors.js), the placed flat mirrors (render/surveil.js; the convex ones keep
  their own cube), the shard held round a corner (render/shardMirror.js: `prio` 8, it always wins); the water's mirror
  counted.
- The planar draws by other cameras see what the eye's occlusion hides ([culling](draw-calls-and-culling.md)).

```js
const S = view.reflections.add({ root, geometry, w, h, tint, max: 'planar', prio: 1, plain }); // root: the glass in z = 0, facing +z
view.reflections.hide(S, true); view.reflections.remove(S);
view.reflections.frame(view, dt);   // render/view.js, after the water's mirror is prepared
view.reflections.stats;             // the last frame: { levels, live, renders, water, probeFaces, ms }
view.reflections.cost();            // over the frames since the last call: renders, water, probe faces, CPU ms a frame
reflectLevel(T, { dist, px, facing, inView, max, hasEnv, was }), planarRes(T, px), planarEvery(T, dist), planBudget(cands, T, { frame, water })
```

## The cars' mirrors (sim/carMirrors.js, render/carMirrors.js)

Every car, SUV, van, truck and bus has two door mirrors (`L` the driver's side, `R`) and, but in a truck's cab, the
inside one (`I`), placed by its body (sim/carShape.js: the side window's front foot on the belt, the half width there;
the SUV's own; a bus's on long arms from the roof's corners, forward of its windscreen) and sized by it
(`MIRROR_GLASS`). Each glass is aimed for the driver's eyes (its normal halves the way back to them and the way it shows:
the lane alongside, a little out; the inside one straight back), adjusted (`adjustMirror`, ±0.35 rad), folded by its
motor (`foldMirrors`). None on a bike, a tank, a rocket truck.

**Struck** (`strikeMirror(sim, c, key, E, { kind, p, d })`) by the energy into it (`MIRROR_BREAK`, J):

- ≥ 3 the glass cracks (the crash glass's web, render/crashDamage.js `webTexture`, from where it was struck);
- ≥ 12 it bursts (float glass pieces into `world.shards`, the bigger a hand's breadth: picked up as a mirror or a blade,
  sim/glassHurt.js);
- ≥ 30 the housing snaps off and hangs on its cable (a pendulum swung by the car's accelerations; torn off at 22 m/s after
  2.5 s);
- ≥ 90 it is torn off and falls (`world.carParts`, drawn by render/suvParts.js);
- a blow from ahead or behind between 5 and 30 J folds it on its detent instead.

What strikes it, each step (`stepCarMirrors`): a round's way (the `shot` events: 15 J + 3 % of its energy into the
housing it goes through), a blast, a man it is driven into or who runs into it (½ m v² of the housing at the speed
between them, ≥ 2 m/s), another car's flank; a side impact (`crashMirrors`, from sim/crashGlass.js); a frontal crash's
torn-off mirror (sim/crashDeform.js `mirrorTorn`). You strike one with F. The agents see by them as they are
(`mirrorSurfaces` → ai/reflect.js; none folded, hanging or burst; a cracked one shows less).

**Driving** (player/carDrive.js): V your eyes in the driver's seat, Z / X / C held a glance at the left, right and inside
mirror (I / K, J / L adjust it), M folds them.

## Costs and limits

- One planar draw is ~20–29 ms of draw calls on the laptop; medium draws one every 3rd–6th frame (+4.6 ms on the median
  frame from a driver's seat). The cost per tier is in PLAN3 EQ.
- Not yet on it: windows, car paint, glass and chrome, polished floors (they show the sky's map).
