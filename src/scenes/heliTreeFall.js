/**
 * The helicopter over the tree (FEAT-165's test scene): a helicopter hovers over a big oak, its rotor wash blowing down on the crown so the leaves and branches move (the
 * wash is sim/shake.js; the renderer bends the crown by it, render/trees.js + shakeView).
 *
 * The test (test/heliTreeFall.test.js) plays one story on it, from the physics alone:
 * a rocket takes the tail rotor (ai/helicopter.js hit: gone, shed, fail('tail')), the airframe
 * spins up (HELI.tailSpin to HELI.tailSpinMax), and a trooper standing in the open door is
 * thrown off by the spin with the door's tangential velocity (sim/flung.js fling): he falls
 * through the crown, the leaves part and shed (sim/trees.js stepFallingThroughTrees), the
 * branches he lands on snap, and he reaches the ground slower than a free fall. The steering
 * pilot gets out the other side and comes down under a parachute (sim/ejection.js Chute,
 * stepped here with its own AI, like ai/flight.js jet pilots). The airframe goes on spinning
 * down (stepFailure's tail branch: collective down, a steep descent) and crashes: any failure
 * at touchdown crashes (crash: severity, hurts aboard, rolls over, sheds the blades flying).
 */
export const HELI_TREE_FALL_SCENE = {
  id: 'heliTreeFall',
  name: 'Helicopter over a tree: a rocket, a spin, a fall (FEAT-165)',
  description: 'A helicopter hovers over a big oak; its rotor wash blows the leaves and branches about. A rocket takes its tail rotor; the machine spins, a man trips out of the door into the crown, shedding leaves and snapping branches, the pilot jumps with a parachute, and the wreck comes down hard (sim/trees.js, ai/helicopter.js, sim/ejection.js).',
  world: { size: [60, 30, 60], h: 0.25, ground: 'soil' },
  weather: { ambient: 15, windSpeed: 1, season: 'summer' },
  objects: [
    { type: 'tree', params: { species: 'oak', height: 11, crownRadius: 4.6, trunkRadius: 0.4, seed: 3, branches: 8 }, x: 30, z: 30, y: 'auto' },
    {
      type: 'helicopter',
      params: {
        mission: 'hover', start: 'air', side: 'enemy', soldiers: 1, doorGuns: 'none', armament: 'none',
        // (where it comes from, from its own place over the tree: 20 m west, the world's x 10; it was given as
        // the world's (10, 30), so it began at the world's edge, z 60, and came down there at once)
        fromX: -20, fromZ: 0, altitude: 25, cruise: 30, hoverAlt: 20, ropeLength: 30, orbitRadius: 30,
      },
      x: 30, z: 30,
    },
    { type: 'enemy', params: { count: 1, patrol: 'wander', spread: 0.5 }, x: 22, z: 30 },
  ],
};
