/**
 * A patrol base on a river bank (the great forest's river: the Fantasy world's file): two tents of
 * canvas on its levelled ground, a stone ring for the fire (the fire itself a woodPile beside it in
 * the scene), sandbags along its back, a jetty of planks on piles out into the river where its
 * patrol boat lies, and a footbridge across the river on piles to the far bank (the team on that
 * bank goes out over it and comes back over it).
 *
 * Frame: its origin on the water (y 0: the river's level), x east, z south (the river to +z, the
 * far bank beyond it). `ground`: the level of its ground over the water. The jetty and the bridge
 * are given in this frame: the jetty from (jettyX, jettyZ0) out to jettyZ1, its deck `jettyDeck`
 * over the water; the bridge along z at bridgeX from bridgeZ0 to bridgeZ1, its deck at the banks'
 * heights at its ends (bridgeY0, bridgeY1) rising to `bridgeRise` over the water in the middle.
 * Everything is voxels: the canvas burns, a blast tears it, the planks char.
 */
import { primModel } from './primFile.js';
// (its shape is files now: FEAT-200, WP-E; what its builder made at 16f1383c for the scenes' parameters and its defaults,
// generated/riverCamp/<hash>: scripts/makeRiverCampFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('riverCamp', {
  label: 'River patrol base (tents, fire ring, jetty, footbridge)',
  params: {
    ground: { value: 1.5, min: 0, max: 10, step: 0.05, label: 'Its ground over the water (m)' },
    tents: { value: 2, min: 0, max: 4, step: 1, label: 'Tents' },
    tentMoisture: { value: 0.25, min: 0.02, max: 1, step: 0.01, label: 'Canvas moisture (kg/kg: damp in the rainforest)' },
    jettyX: { value: -3, min: -30, max: 30, step: 0.1, label: 'Jetty: across (m)' },
    jettyZ0: { value: 4.5, min: -30, max: 30, step: 0.1, label: 'Jetty: from (m, along z)' },
    jettyZ1: { value: 9, min: -30, max: 30, step: 0.1, label: 'Jetty: out to (m)' },
    jettyDeck: { value: 0.6, min: 0.1, max: 3, step: 0.05, label: 'Jetty: its deck over the water (m)' },
    bridgeX: { value: 2, min: -30, max: 30, step: 0.1, label: 'Footbridge: across (m)' },
    bridgeZ0: { value: 4, min: -30, max: 40, step: 0.1, label: 'Footbridge: from (m, along z)' },
    bridgeZ1: { value: 21, min: -30, max: 40, step: 0.1, label: 'Footbridge: to (m)' },
    bridgeY0: { value: 1.3, min: -1, max: 10, step: 0.05, label: 'Footbridge: deck at its near end (m over the water)' },
    bridgeY1: { value: 1.0, min: -1, max: 10, step: 0.05, label: 'Footbridge: deck at its far end (m)' },
    bridgeRise: { value: 1.8, min: 0.5, max: 10, step: 0.05, label: 'Footbridge: deck over the middle (m)' },
    bridgeWidth: { value: 1.5, min: 0.8, max: 3, step: 0.1, label: 'Footbridge: width (m)' },
  },
});
