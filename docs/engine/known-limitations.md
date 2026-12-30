# Known limitations

Limits the engine has by design or by a technical ceiling, kept here rather than asked about again. Each line says
what happens, why, and where the code is. What is simply not built yet is in [the plan](../plans/PLAN.md), each item's
"Left".

## People

- **The teeth strip's ten slots a row (WebGPU and WebGL).** A molar past the strip's ten slots takes the end slot's
  shade and cannot be marked missing or gold on its own. More slots would need more than the 20 mask bits the
  strip has. See [the painted strip's missing teeth](people/hair-and-faces.md). (The user's question 599, 2026-12-30.)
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
- **Shaved hair falls as short clippings**, not as whole long locks: a shave or a cut on long hair drops hairs of at most 6 cm (barber.json clippings.len) from the hair drawn under the brush; the hair itself goes when the stroke ends. See [at the barber](people/hair-and-faces.md#at-the-barber-shaved-hair-falls-one-undo-history-wp-barber). (WP-BARBER, 668)
- **Clippings collide with his hair's colliders** (the head, the torso padded by what he wears, a collar, the upper arms), not his exact skin or cloth mesh, and they land on his feet's floor (his frame's y = 0), not on props or the terrain round him. They are 1-pixel lines and are stepped only while drawn. (WP-BARBER, 668)
- **The groom's undo history lives while the Rig's sculpt mode is open** (100 steps, barber.json history.max): closing it keeps the groom but not its steps. The brush mask (🖌 Mask, 🧽 Unmask) is a tool aid, not a step. (WP-BARBER, 685)
- **His hair is not made again when nothing it is made from changed** (HairRig.drawKey): a stroke that changes data that does not show (a shave over skin already bare) still makes it again. (WP-BARBER, 669)
