# Grid solvers on the GPU (WebGPU)

The air model (`sim/air.js` `stepAir`: buoyancy, entrainment, the ceiling jet, wind and turbulence through open faces,
semi-Lagrangian advection of gas temperature, smoke and its colour, steam, burning gas, powder and oxygen, mixing, rain
and humidity decay, the implicit heat exchange with the solids, flames) and the radiation blur (`blurRadiation`) can
run as WebGPU compute shaders. Everything else (solids, combustion, water, snow, the AI, rendering) stays on the CPU.
The air step is the largest single grid solver in every scene (22–44 % of a step); the solid passes touch only the
awake solids and are small in comparison.

## How it is built

`src/sim/solverBackend.js`, `src/sim/gpu/`:

- **`AirSolver`** (one per `Simulation`, `sim.airSolver`) is the backend interface. The CPU backend is `stepAir` +
  `blurRadiation` as they are: the reference, and what headless runs and the tests use.
  `configure('auto' | 'cpu' | 'gpu', ctx)` opts a simulation in (the app does for the scene being played). Each
  thermal step `chooseAirBackend` picks the GPU when asked for, the device is ready and the world has nothing the
  kernels do not model (wind hoses and jets, `sim/stirrers.js`, run on the CPU); else the CPU. A failed step or a lost
  device falls back to the CPU for good (reload the page to try the GPU again), with the reason shown.
- **`gpu/airLayout.js`**: the buffer layout. Six structure-of-arrays f32 storage buffers (the fields carried from step
  to step, the advected scratch copies, geometry, sources, the radiation field, per-row tables) and one uniform block,
  shared with the emulation.
- **`gpu/airKernels.js`**: the WGSL kernels, line for line the CPU's math (same discretisation, constants,
  boundaries): `velocity`, `advect`, `mixHeat` (mixing + heat exchange + flames, fused), `radiation` (the separable box
  blur, 8 dispatches).
- **`gpu/gpuAir.js`**: the data stays resident on the GPU. Before a step only what the CPU changed since the GPU last
  saw it goes up: each mirrored array is compared in 4096-cell blocks with a shadow of the GPU's copy (the sources the
  solids put in, the cells heaters, water and combustion touched; the geometry when walls change; the faces and
  occupancy only when `passVersion` changes). The velocities are never uploaded. After the step the fields the CPU
  reads come back with one asynchronous `mapAsync`; what the CPU changed while the step was in flight is added on top
  of the GPU's result. A late GPU step that is dropped does not invalidate the mirrors: the shadows take what came
  back and only the blocks that differ go. Velocities can be read back at a reduced rate (`velocityEvery`).
- **One step late**: `Simulation.step` lets the next thermal step wait (up to 0.2 s of simulated time,
  `MAX_GPU_WAIT`; `advance` ends the frame early) until the previous GPU step is back, so the CPU and GPU never own
  the air at once. The solids see the air as the CPU path would; what moves (projectiles, the AI, the renderer) sees
  it up to one air step later. If the GPU is later than that, the CPU takes that step and the GPU's result is dropped.
- **`gpu/gpuContext.js`**: feature detection (`navigator.gpu`, an adapter, a device with the adapter's largest storage
  buffers); device loss sets the context to lost.
- **`gpu/airEmulation.js`**: each kernel's math in JS on the same buffers and uniform block; `gpu/emulatedDevice.js`
  a stand-in WebGPU device that runs it, so the whole host side (offsets, uploads, dispatch order, blur passes,
  readback, merge) runs in node.

`Simulation.dispose()` releases the air's GPU buffers.

## On the WebGPU path

With the renderer on WebGPU (`?gpu=webgpu`, [the WebGPU path](renderer-core.md#the-webgpu-path)) a second device
for the air beside the renderer's would share the same GPU; there the air runs on the renderer's own device through
three's node compute (TSL) instead (ENG-15 stage 3, AAA roadmap A15; `src/files/rules/gpuSolvers.json` `air.onWebGPU`:
`tsl`, or `own` for the device of its own as on WebGL). The WebGL path is as above, unchanged.

- **The kernels are not written twice.** `sim/gpu/airFunctions.js` rewrites the one WGSL module of `airKernels.js`
  into plain functions: the bindings become the storage nodes three declares by name (`air_fields.value[…]`, …),
  the uniform block a read-only u32 storage buffer (`air_params`) unpacked into a private `P` at the start of each
  kernel, each entry point `fn air_<name>(a: u32, …) -> u32` with the cell (three's `instanceIndex`) passed in, the
  blur pass as four arguments. So what runs here is line for line what `test/gpuAir.test.js` checks against the CPU.
- **`render/tslAir.js`**: `airComputeNodes` makes one compute node per kernel (`wgslFn` with the shared code as its
  include, the eight blur passes eight nodes with their pass as constants), on `StorageBufferAttribute`s (which the
  node materials can read too); `TslAirSolver` (a `GpuAirSolver`) keeps its host side (what changed goes up, the
  merge on top of the CPU's edits, the step one late, the fallbacks) and puts its device calls on three: the changed
  blocks into the attributes' arrays with update ranges (three sends only those), one `renderer.compute()` a step,
  the readback by `renderer.getArrayBufferAsync` into kept `ReadbackBuffer`s.
- **Only what the sim needs comes back** (`gpuSolvers.json` `air.readEvery`): the gas temperature, smoke, steam,
  burning gas, powder, oxygen, flames and the radiation field every step; the smoke's colour (read only by
  `render/smoke.js` and `render/volume.js`) and the velocities (convection, drift) every other step, the GPU stepping
  them in between; neighbouring fields in one copy. 8 of 14 fields on the odd steps (43 % less read back).
- **The sim does not know**: `rendererGpuContext(renderer)` is a GPU context of `gpuContext.js`'s shape (ready with
  the renderer's device, lost with it) whose `makeAirSolver` gives `sim/solverBackend.js` this solver; `main.js`
  hands it to the scene's `AirSolver` on this path (`useSolver`). A context changed under an `AirSolver` drops the
  old solver's step in flight and frees it.
- The WebGPU path asks the adapter for its largest storage buffers (`render/gpuPath.js` `openRenderer`
  `requiredLimits`, as `gpuContext.js` does for the air's own device).
- *Air runs on* reads `GPU (<vendor> <architecture>, the renderer's device)`; the HUD adds the KB read back.

`test/gpuTslAir.test.js`: the rewrite keeps every line of every kernel; the compute nodes compile to WGSL offline
(every buffer bound, read-only where only read, the pass constants); the solver on a stand-in renderer (its compute
runs the kernels' emulation on its own copies of the attributes, as three would send them up) matches the CPU step,
sends only what changed, keeps the CPU's edits, reads back by the rules; a whole simulation on it follows the CPU's;
no device, device loss, a context switch. Node has no WebGPU: the WGSL on a real device is the browser check below.

## In the app

*Simulation › Grid solvers (air)*: Auto (GPU when available, the default), CPU, GPU (WebGPU). *Air runs on* shows
which runs it and why (`CPU (no WebGPU here)`, `GPU (intel gen-12lp …)`); the HUD shows the GPU round trip and what
went up. `?solver=cpu|gpu|auto` sets it from the link. *Voxel size › Scene voxels › Fine (0.5×)* rebuilds with 8×
the air cells.

## Cost

Node with Dawn (the `webgpu` package) on an Intel UHD (gen-12lp) laptop GPU, D3D12, machine under load (compare
within a row). CPU-side cost per air step (submit + merge back), against the CPU solver on the same state:

| Scene | Air cells | CPU solver | GPU path, CPU-side cost | GPU round trip |
|---|---|---|---|---|
| Camp island | 368 640 | 420 ms | 58 ms (20 submit + 38 merge) | 74 ms |
| Lake house | 365 750 | 684 ms | 82 ms | 113 ms |
| Carrier deck | 275 600 | 331 ms | 79 ms | 88 ms |
| Hallway | 67 830 | 83 ms | 26 ms | 32 ms |
| Hallway, voxels 0.5× | 542 640 | 648 ms | 219 ms | 267 ms |

The air step's CPU cost drops 3–8×; what is left is scanning the mirrored arrays for changes and copying the results
back, which scales with the grid, not the fire (roughly 10–20 ms for a 370 000-cell grid on an unloaded machine,
against ~90 ms for the CPU solver). On the shared laptop iGPU the round trip can be 0.25–1 s in the browser, so part
of the steps go to the CPU ([costs-and-limits.md](costs-and-limits.md#step-and-frame-times)).

## Tests

`test/gpuAir.test.js`: each kernel's emulation against the CPU step on a burning hallway and on randomised grids that
take every branch (sleeping cells, ceilings, closed faces, a vacuum's suction, rain, fog, open boundaries); the layout
and uniform block round-trip (and the WGSL struct matches the JS one); the host side end to end on the emulated device
(only changed blocks uploaded, edits made while a step is in flight kept); a whole simulation with the air on the
emulated GPU; backend choice, no WebGPU, failure, device loss, the wait. With WebGPU in node they also run the real
WGSL against the CPU (to f32 tolerance): `npm i --no-save webgpu` (or `WEBGPU_MODULE=<path to the package>`), then
`npm test`; otherwise those two are skipped.

## Checking it in a browser

Chrome / Edge 113+ on Windows, macOS, ChromeOS; Firefox 141+ on Windows; Safari 26.

1. `npm run dev`, open the printed URL with `?scenario=campIsland` (or any scene).
2. Open *Simulation*: *Grid solvers (air)* is *Auto*; *Air runs on* should read `GPU (…)`. `CPU (no WebGPU here)`
   means the browser has no `navigator.gpu` (check `chrome://gpu`, *WebGPU: Hardware accelerated*).
3. Light a fire (Tools › Ignite); the smoke and hot gas should rise and spread as on the CPU. Switch *Grid solvers* to
   *CPU* and back: the scene continues without a jump.
4. Compare the FPS / *x real time* figures in the HUD with *CPU* and *GPU* at a high time scale (e.g. 20×), and the
   *Air solver* row (round trip, KB up).
5. *Voxel size › Scene voxels › Fine (0.5×)* rebuilds with 8× the air cells.
6. Opening `chrome://gpucrash` in another tab loses the device: *Air runs on* turns to `CPU (GPU device lost …)` and
   the simulation goes on.
7. The WebGPU path: the same link with `&gpu=webgpu`. *Air runs on* reads `GPU (…, the renderer's device)`, the HUD's
   *Air solver* row adds `KB back` (about 60 % of it every other step). A fire's smoke and hot gas move as on the WebGL
   path; the smoke's colour may lag one air step more. A validation error in the browser's console naming `air_`
   means the rewritten kernels did not compile on that device: *Air runs on* then shows `CPU (GPU failed: …)`.

## Limits

- The solid passes (conduction, convection, radiation exchange, combustion, melting, the state machine of every voxel)
  stay on the CPU: they walk a sparse list of awake solids, scatter into the air's sources and drive events, and
  uploading the voxel temperatures each step would cost more than conduction itself; moving them means moving pass B
  with them.
- Wind hoses and jets (`sim/stirrers.js`) run their steps on the CPU.
- On the WebGL path the renderer cannot read WebGPU buffers, so it reads the CPU copy. On the WebGPU path the air's
  fields are three's storage attributes on the renderer's device, but the smoke's sprites and the media pass still
  read the CPU copy (drawing them from the attributes is the next stage).
- The fine-detail patches (`sim/patches.js`) are small and stay on the CPU.
- The GPU computes every cell, awake or not (the sleeping-block mask is honoured, so results match); the totals of
  smoke and steam count every cell.
- Finer voxels still cost on the CPU (the solid passes, activity, `updateDerived`, the change scan grow with the
  grid).
- The lighter readback is on the WebGPU path only (the WebGL path reads every field every step). A list of touched
  cells instead of the compare scans, a readback of only the awake region, the solid passes, water and snow on the GPU
  are not done ([ENG-15](../../plans/PLAN.md#eng-15)).
- The TSL compute nodes carry the WGSL as `wgslFn` functions, not node graphs written in TSL: the same text as the
  checked kernels, three's pipeline, buffers and readbacks around it. A kernel written as a TSL graph could not be
  checked against the CPU in node (no WebGPU there) as the emulation checks the WGSL.
- The params come from a storage buffer read once per kernel per cell (a uniform block on the WebGL path's device).
