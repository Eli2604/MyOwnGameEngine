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
- **A pistol's look is only its look (WP-REBASE).** The pirate's flintlock (kit/weapons/flintlock, `gear.pistol`) is drawn
  in place of the 9 mm in his holster and his hand, but it fights as the loadout's pistol: its magazine, its reload clip
  and its muzzle flash are the 9 mm's (the flash a few centimetres inside the longer barrel's end). A muzzle-loader of its
  own would be a sidearm of the loadout (ai/loadout.js SIDEARM, a firearms rig) with its own reload clip. See
  [built from the blank person](people/clothes-and-kit.md#built-from-the-blank-person-with-his-own-kit-wp-rebase).
- **An own knife in his hand is the figure's fighting knife (WP-REBASE).** A knight's, king's or samurai's knife rides as
  the library's dagger in its scabbard at his belt; when he draws it, the dagger's blade leaves the scabbard and the knife
  in his hand is the figure's own fighting knife (operator/rig.js holdKnife), not the dagger's shape. The knife clips are
  made for that knife's grip.
- **The knight's, king's and samurai's protection is still the loadout's vest numbers (WP-REBASE).** Their archetype kits
  keep `armour: 'soft'` (the knight agent's `plates`) for the hits it stops, as before; no vest is drawn under their
  outfit (setOutfit takes the carrier off), their drawn armour is their outfit's and kit's objects (mail, plate,
  lamellar). Their skills and fights are kept as they were, so the numbers are too.
