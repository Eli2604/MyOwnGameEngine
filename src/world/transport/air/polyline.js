// (FEAT-238 RT5: written by the local model, qwen2.5-coder:7b, plan 1 chunk 5 after one round of review; tested: test/airports.test.js)
/**
 * Calculate the length of a polyline.
 * @param {number[][]} points - Array of [x, y, z] points.
 * @returns {number} Length of the polyline.
 */
export function polylineLength(points) {
  if (points.length < 2) return 0;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [dx, dy, dz] = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]];
    length += Math.hypot(dx, dy, dz);
  }
  return length;
}

/**
 * Get the point at a given distance along a polyline.
 * @param {number[][]} points - Array of [x, y, z] points.
 * @param {number} s - Distance along the polyline.
 * @returns {{pos: number[], segment: number}} Point at distance s and the segment index.
 */
export function pointAtDistance(points, s) {
  if (s <= 0) return { pos: points[0].slice(), segment: 0 };
  if (points.length < 2) return { pos: points[0].slice(), segment: 0 };
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [dx, dy, dz] = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]];
    const segmentLength = Math.hypot(dx, dy, dz);
    if (segmentLength === 0) continue;
    if (length + segmentLength >= s) {
      const t = (s - length) / segmentLength;
      return {
        pos: [points[i - 1][0] + t * dx, points[i - 1][1] + t * dy, points[i - 1][2] + t * dz],
        segment: i - 1
      };
    }
    length += segmentLength;
  }
  return { pos: points[points.length - 1].slice(), segment: points.length - 2 };
}

/**
 * Get the heading of a segment in a polyline.
 * @param {number[][]} points - Array of [x, y, z] points.
 * @param {number} segment - Index of the segment.
 * @returns {number} Heading of the segment.
 */
export function headingAt(points, segment) {
  if (segment < 0 || segment >= points.length - 1) return 0;
  const [dx, dz] = [points[segment + 1][0] - points[segment][0], points[segment + 1][2] - points[segment][2]];
  if (Math.abs(dx) < Number.EPSILON && Math.abs(dz) < Number.EPSILON) {
    for (let i = segment + 2; i < points.length; i++) {
      const [dx2, dz2] = [points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]];
      if (Math.abs(dx2) > Number.EPSILON || Math.abs(dz2) > Number.EPSILON) {
        return Math.atan2(dx2, dz2);
      }
    }
    for (let i = segment - 1; i >= 0; i--) {
      const [dx2, dz2] = [points[i + 1][0] - points[i][0], points[i + 1][2] - points[i][2]];
      if (Math.abs(dx2) > Number.EPSILON || Math.abs(dz2) > Number.EPSILON) {
        return Math.atan2(dx2, dz2);
      }
    }
    return 0;
  }
  return Math.atan2(dx, dz);
}
