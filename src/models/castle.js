/**
 * A castle on a hilltop: a curtain wall round a courtyard with a round tower at each corner, a
 * gatehouse in the west wall (its passage through the wall, an iron portcullis that drops in a
 * slot at its outer end and a pair of oak gates behind it: both doors, E opens and shuts them),
 * battlements along the tops of the walls (merlons on the outer edge, a wall-walk behind them,
 * stone stairs up to it in the courtyard), a square keep (three storeys on timber floors, arrow
 * slits, a door to the courtyard), and in the courtyard the wooden buildings that burn: the
 * great hall (timber walls under a shingled roof) along the north wall and the stables (an open
 * timber shed with hay in it) along the south wall; a well. Torches by the gate.
 *
 * Frame: origin at the middle of the courtyard on the ground (put it with y 'auto' on level
 * ground; the walls and towers go `foundation` metres into it, so a little unevenness leaves no gap), the gate
 * to −x. Stone is anchored; the timber, the hay and the roofs are not (they burn and fall).
 */
import { primModel } from './primFile.js';
// (its shape is files now: FEAT-200, WP-E; what its builder made at 482bb6a5 for the scenes' parameters and its defaults,
// generated/castle/<hash>: scripts/makeCastleFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('castle', {
  label: 'Castle (curtain wall, towers, gatehouse and portcullis, keep, hall, stables)',
  // (its portcullis down or up and its gates open or shut do not shape it: its doors' state, put on them here)
  free: ['portcullisDown', 'gateOpen'],
  pass(out, p) {
    for (const q of out.prims) {
      if (q.door === 'portcullis') q.doorOpen = !p.portcullisDown;
      else if (q.door === 'castle gate') q.doorOpen = !!p.gateOpen;
    }
    return out;
  },
  params: {
    width: { value: 24, min: 14, max: 40, step: 0.5, label: 'Outer width along X (m)' },
    depth: { value: 20, min: 12, max: 36, step: 0.5, label: 'Outer depth along Z (m)' },
    wallHeight: { value: 6, min: 3, max: 12, step: 0.1, label: 'Curtain wall height (m)' },
    wallThickness: { value: 1.2, min: 0.6, max: 3, step: 0.1, label: 'Wall thickness (m)' },
    towerRadius: { value: 2.4, min: 1.5, max: 4, step: 0.1, label: 'Corner tower radius (m)' },
    towerHeight: { value: 9, min: 5, max: 16, step: 0.1, label: 'Corner tower height (m)' },
    gateWidth: { value: 3, min: 2, max: 5, step: 0.1, label: 'Gate passage width (m)' },
    portcullisDown: { value: false, label: 'Portcullis down' },
    gateOpen: { value: true, label: 'Gates open' },
    keep: { value: true, label: 'Keep' },
    keepHeight: { value: 12, min: 6, max: 20, step: 0.5, label: 'Keep height (m)' },
    hall: { value: true, label: 'Great hall (timber)' },
    stables: { value: true, label: 'Stables with hay' },
    roofs: { value: true, label: 'Wooden roofs on the corner towers' },
    well: { value: true, label: 'A well in the courtyard (off where a pond is: models/castleCourt.js)' },
    foundation: { value: 3, min: 0, max: 8, step: 0.1, label: 'Foundations into the ground (m)' },
    // (off: the curtain walls, their battlements and the stairs stand by their own weight, so what is
    // breached, undermined or knocked off them falls: a siege, the dragon at its walls
    // (ai/dragonWalls.js); on: they stand whatever is done to them. The towers, the gatehouse and
    // the keep are fixed either way)
    anchored: { value: true, label: 'Its curtain walls’ stone fixed (off: a breached wall comes down by its load)' },
    hoarding: { value: 0, min: 0, max: 20, step: 0.5, label: 'Timber hoarding on the south wall, from its east tower (m; a covered gallery of boards out over the wall’s foot: it burns)' },
  },
});
