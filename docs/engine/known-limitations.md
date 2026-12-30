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

## Weapons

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
