import BENCH from '../../public/library/objects/props/city/bench/entry.json' with { type: 'json' };

/**
 * Where one sits on a seat of the library, read from its object's entry (`seat`: its front, the object's axis its
 * seat faces, away from its back; `out`: the sitter's point that far from its middle line, frontwards). FEAT-319: the
 * park's sitters faced the bench's back (the bench drawn with its +x to the path, its seat facing -x).
 *
 *   SEATS['props/city/bench']   { front: [x, y, z], out }
 *   seatYaw(seat, [fx, fz])     the object's yaw (about +y, as three.js turns it) that puts its front along (fx, fz)
 *
 * Pure: no three.js, no DOM.
 */
export const SEATS = { [BENCH.id]: BENCH.seat };

/** The yaw that turns the seat's front (in the object's frame) to face along (fx, fz) in the world's. */
export function seatYaw(seat, [fx, fz]) {
  // (a yaw a turns the object's (x, z) to (x cos a + z sin a, −x sin a + z cos a): the angle atan2(−z, x) grows by a)
  const F = seat?.front ?? [1, 0, 0];
  return Math.atan2(-fz, fx) - Math.atan2(-F[2], F[0]);
}
