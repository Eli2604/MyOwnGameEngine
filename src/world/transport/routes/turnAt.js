// (FEAT-238 WP-TRAFFIC2: written by the local model, qwen2.5-coder:7b, plan 7 chunk 13 after one round of review; tested: test/cityFlow.test.js)
/**
 * The turn at a junction (world/transport/routes/flow.js: the lane a driver keeps to before it; world/transport/routes/traffic.js: MOBIL
 * left alone on a straight). (ux, uz): the road it is on, (vx, vz): the road it goes on into (unit). A U-turn counts as
 * left. Keep right: the left turn from the innermost lane (0), the right from the outermost (lanes - 1); straight: any.
 * @returns {{side: number, lane: number|null}} side -1 left, 0 straight, 1 right
 */
export function turnAt(ux, uz, vx, vz, lanes) {
  const cross = ux * vz - uz * vx;
  const dot = ux * vx + uz * vz;
  let side = 0;
  if (dot < -0.9) side = -1;
  else if (cross > 0.35) side = 1;
  else if (cross < -0.35) side = -1;
  let lane = null;
  if (side === -1) lane = 0;
  else if (side === 1) lane = lanes - 1;
  return { side, lane };
}
