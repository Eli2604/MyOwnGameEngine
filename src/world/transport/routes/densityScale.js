// (FEAT-238 WP-TRAFFIC2: written by the local model, qwen2.5-coder:7b, plan 7 chunk 14 after one round of review; tested: test/routeTraffic.test.js)
/**
 * A road's density slider read (world/transport/routes/flowSpec.js scale: × the road's curve over the day; 0: none). Not set or
 * not a number: 1; else between 0 and max, to two decimals.
 */
export function densityScale(value, max) {
  let v = Number(value);
  if (!Number.isFinite(v) || value === null || value === undefined || value === '') return 1;
  v = Math.min(Math.max(v, 0), max);
  return Math.round(v * 100) / 100;
}
