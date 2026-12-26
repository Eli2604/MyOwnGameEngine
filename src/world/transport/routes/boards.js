/**
 * Departure boards as signs in the world (FEAT-238 RT4's last piece, WP-TR2; no three.js, no DOM): where each station's
 * board stands and what its screen says. render/transit.js stands the library's board (props/signs/departure-board) at
 * each place and draws the text on its two screens; its numbers are public/examples/rigs/transit.rig.json's
 * (rig departureBoard: setback, along, the screen, rows, refresh).
 *
 *   BOARD                          the defaults (the rig file's when it reads)
 *   boardTuning()                  the rig's numbers over the defaults
 *   boardPlaces(svc, o)            [{ station, name, x, z, yaw, mode }]: a board a station, `setback` m to the side of its
 *                                  route (the side its stop stands on; a sea route's twice as far: on the quay), `along` m
 *                                  on; yaw turns the board's +x (a screen's face) toward the route's left (three.js's y turn)
 *   boardText(board, t)            what its screen says: { title, clock, rows: [{ time, line, to, status, late }] } from
 *                                  routing.js stationBoards' rows (expected: 'on time', '+n min', or the time)
 */
import { tuningOf } from '../../../rig/rigTuning.js';
import { pointAt, MODE_OF_KIND } from './routes.js';
import { hhmm } from './schedule.js';

export const BOARD = { setback: 4, along: 3, screenX: 0.1, screenY: 2.26, screenW: 1.68, screenH: 0.62, rows: 4, refresh: 5 };

export function boardTuning() {
  try {
    return tuningOf('transit#departureBoard', BOARD);
  } catch {
    return { ...BOARD };
  }
}

export function boardPlaces(svc, o = BOARD) {
  const out = [];
  for (const [id, { stop, route }] of svc?.stations ?? []) {
    const mode = route.mode ?? MODE_OF_KIND[route.kind] ?? 'road';
    // (a flight's gate has its terminal: no board on the airfield)
    if (mode === 'air') continue;
    const side = (+stop.lat || 0) < 0 ? -1 : 1;
    const back = (mode === 'sea' ? 2 : 1) * (o.setback ?? BOARD.setback) + (route.width ?? 4) / 2;
    const p = pointAt(route, (+stop.s || 0) + (o.along ?? BOARD.along), (+stop.lat || 0) + side * back);
    // (its screens face across the route: the board's +x along the route's left (dz, −dx); a turn θ about y takes +x to
    // (cos θ, −sin θ))
    const yaw = Math.atan2(p.dx, p.dz);
    out.push({ station: id, name: stop.name, x: p.x, z: p.z, yaw, mode });
  }
  return out;
}

export function boardText(board, t) {
  const rows = (board?.rows ?? []).map((r) => ({
    time: r.time,
    line: r.line,
    to: r.to,
    late: r.delay > 0,
    status: r.delay > 0 ? `+${r.delay} min` : r.expected && r.expected !== r.time ? r.expected : 'on time',
  }));
  return { title: board?.name ?? '', clock: t == null ? '' : hhmm(t), rows };
}
