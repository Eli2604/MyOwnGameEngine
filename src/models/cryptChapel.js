/**
 * An underground church cut into the limestone (next to the catacombs): a short
 * passage leads in from the catacombs' passage to the west, into a barrel-vaulted
 * nave with pillars along its walls and rows of benches, a raised dais and a stone
 * altar under a wooden cross in a round apse at the far end, torches on the walls.
 * The candles on the altar and on their stands are separate objects (models/candle.js:
 * in a scene this coarse they are drawn, and burn as small flames that light it).
 *
 * Local frame: origin on the floor in the middle of the nave, the nave along z (the
 * altar at +z), the entrance passage leaving west (-x) for `passage` metres.
 */
import { primModel } from './primFile.js';
// (its shape is files now: FEAT-200, WP-E; what its builder made at 3b48ab19 for the scenes' parameters and its defaults,
// generated/cryptChapel/<hash>: scripts/makeCryptChapelFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('cryptChapel', {
  label: 'Underground church (crypt chapel)',
  params: {
    length: { value: 13, min: 8, max: 20, step: 0.5, label: 'Nave length (m)' },
    width: { value: 7.2, min: 4, max: 10, step: 0.2, label: 'Nave width (m)' },
    passage: { value: 8.6, min: 1, max: 15, step: 0.2, label: 'Passage west to the catacombs (m)' },
    benches: { value: 6, min: 0, max: 10, step: 1, label: 'Rows of benches' },
  },
});
