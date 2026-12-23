# Vehicle parts, doors and getting in and out (🚪 Parts)

The Rig's object **Vehicle parts, doors & boarding (clips, sound)** (or **🚪 Parts & boarding…** in a vehicle's
Acts section) puts a vehicle or a door on the stage with its moving parts rigged, and edits the clips that move
them: each part's open and close, and the two-actor clips of a person getting in and out. The world plays the same
clips. Back to the [editor index](../editor-and-tools.md); the clips are played on the Rig's one transport
([animation-editor.md](animation-editor.md#the-transport-bar)).

## The pane: Parts, clips & sound

- **Rig**: a car, an SUV, a van, a tank, the helicopter, a boat, the jet; a door (hinged), a sliding door, a double
  door, a barrier gate.
- **Parts**: each on its **pivot**, about its **axis** (the vehicle's frame: x forward, y up, z to its right),
  within its **limits** (rad for a hinge, shown in °; m for a slide). Where the mesh has the part it is that part
  (the car's front doors, the SUV's four doors, bonnet and tailgate, the helicopter's sliding doors, the jet's
  canopy on a hinge at its back edge); where it has none a panel is put on (the car's back doors, boot and bonnet;
  the van's cab doors, sliding door, rear doors, loading ramp, bonnet; the tank's commander's and loader's hatches
  on the turret roof and the driver's sliding hatch; the boat's gunwale step, stern ladder, cabin door; a door's
  leaf, a double door's two, the barrier's arm). A slider moves one (held at its limits); its limits are two fields
  (kept: rig/rigParts.js `partDef` lays them over the rig's).
- **Clips**: each part's **open** and **close** (`car.doorFL.open`, …, with their sound), and the **two-actor**
  clips (👥: a person and the part together): the car's and SUV's *open the door, step in, sit, close* and *open,
  step out, close* (`car.getIn`, `car.getOut`), the van's through its sliding door, the tank's *up onto the hull,
  open the hatch, climb in, close it* and out, the helicopter's *slide the door back, up on the skid, in, sit, slide
  it shut* and out, the boat's *over the side by the gunwale step* and back ashore, and *from the water up the
  ladder*. Played on the **one transport** (Space, ←, →, the scrub): the person is the Rig's figure playing his
  clips at their phases (carEnter, crouch, tankHatch, boatSit…).
- **Editing** (paused at a time): a part's slider **keys** it there (its openness 0..1 between shut and open,
  eased between keys); the person's line is three channels keyed the same way: **in** (0 at his stand outside the
  door or side, 1 in the seat), **up** (m over that line: a climb), **turn** (0 facing in, 1 along the vehicle,
  2 facing out); his clip from that time (a name). **✕ Keys here** takes the keys at the time out. A track `@door`
  (`@hatch`) is the door of the seat being got into (`doorFor`: its side, front or back; the van's sliding door for
  its back; the tank's hatch).
- **🔊 Soundtrack** on the clip shown (editor/soundtrackPanel.js, as for figure clips:
  [animation-editor.md](animation-editor.md#the-soundtrack-of-a-clip--editorsoundtrackpaneljs-audiocuesjs)).
- **💾 Save clip** keeps it in the browser (`fireSim.partClips`: `{ clips, limits }`), over the built-in;
  **↺ Revert** goes back to the built-in.

## The data

The rigs (each kind's parts) and the built-in boarding clips are in the rig file
[public/examples/rigs/parts.rig.json](../../../public/examples/rigs/parts.rig.json) (each rig's `parts` and
`boarding`, attached to its 📦 object; read by rig/rigParts.js through `rigFile('parts')`); the open and close clips
are made from the parts (`openCloseClips`). A part:

```
{ label, type: 'hinge' | 'slide', axis: 'x'|'y'|'z', min, max, closed, open,
  pivot: [x, y, z], size, at (a panel's size and centre from the pivot), node (the mesh's own part: 'door:0', 'suv:doorFL', 'heli:L', 'jet:canopy') }
```

A part clip:

```
{ id, label, kind, length (s), loop: false,
  parts: { partId | '@door' | '@hatch': [[t, v (0 shut .. 1 open)]] },
  person: { w: [[t, v]], up: [[t, m]], turn: [[t, v]] } | null,
  poses: [[t, figure clip]], end: 'in' | 'out' | null, cues: [cue] }
```

Values between keys are eased (smoothstep).

## In the world

- **Getting in and out**: the AI and you board vehicles by these clips (sim/boarding.js; each man of a squad at the
  clip's time, an edited clip's length taken): [vehicles.md](../vehicles/people-in-vehicles.md#getting-in-and-out-by-the-rigged-clips).
  Their cues fire as the figures' do.
- **Doors and gates** (render/doors.js, render/gates.js): a door opens and shuts by its rig's open and close clip
  (rig/rigParts.js `doorSwing`: from where it is, eased, its creak cued where it stands); a hinged leaf is swung, a
  sliding one (a prim's `doorRig: 'sliding'`; `doorRigOf`) run along its width; a barrier's arm rises by the gate's
  clip at the sim's progress (`gateOpenness`; sim/gates.js still decides when it is passable).
- A clip edited and saved in the Rig is the one the world plays.

## Files

- src/rig/partsRig.js (the stage and pane), src/rig/rigParts.js (rigs, clips, the library, `doorSwing`,
  `gateOpenness`), src/rig/objects.js (the Rig's object entry), src/rig/stage.js (🚪 Parts & boarding… in Acts)
- Meshes: src/rig/vehicleMeshes.js, src/rig/suvMesh.js, src/rig/tankMesh.js, src/render/heliMesh.js
- World: src/sim/boarding.js, src/sim/occupants.js, src/render/doors.js, src/render/gates.js, src/sim/gates.js
- Data: public/examples/rigs/parts.rig.json; the browser's `fireSim.partClips`
- Tests: test/rigParts.test.js, test/rigBoardAI.test.js, test/soundtrack.test.js

## Limits

- The world draws a double door as one leaf (its clip times only); the Rig draws both.
- The car's back doors, boot and bonnet, the van's parts and the tank's hatches are panels over the mesh, not cut
  from it.
- The person on a two-actor clip goes along a straight line from his stand to the seat (in, up, turn); his hands
  are not pinned to the handle.
- An imported audio file is decoded on its first play (a moment's delay).
- The tank crews and the frigate's boats keep their own ways aboard.

## History

- [Phase DA](../../plans/history/plan3-da-dn.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack): rigged vehicles and doors, getting in and out by a clip, a clip's soundtrack.
- [Phase GR](../../plans/history/plan3-gr-hb.md#phase-gr--the-rigs-as-files-rigfiles): the parts' rigs moved into a rig file.
