// (FEAT-238 RT5: written by the local model, qwen2.5-coder:7b, plan 1 chunk 7 after one round of review; tested: test/airports.test.js)
/**
 * Generates a holding circle through a fix.
 * @param {number[]} fix - The point the aircraft is at [x, y, z].
 * @param {number[]} dir - The direction of flight [dx, dz] (unit vector in the x-z plane).
 * @param {number} radius - The radius of the holding circle in metres.
 * @param {number} [n=24] - The number of segments in the circle.
 * @returns {number[][]} - An array of n + 1 points [x, y, z] forming the holding circle.
 */
export function holdingCircle(fix, dir, radius, n = 24) {
    const right = [-dir[1], dir[0]];
    const c = [fix[0] + right[0] * radius, fix[2] + right[1] * radius];
    const a0 = Math.atan2(fix[2] - c[1], fix[0] - c[0]);
    const s = (Math.cos(a0 + 0.01) * radius + c[0] - fix[0]) * dir[0] + (Math.sin(a0 + 0.01) * radius + c[1] - fix[2]) * dir[1] > 0 ? 1 : -1;
    const points = [];
    for (let k = 0; k <= n; k++) {
        const angle = a0 + s * 2 * Math.PI * k / n;
        points.push(k === n ? fix.slice() : [c[0] + radius * Math.cos(angle), fix[1], c[1] + radius * Math.sin(angle)]);
    }
    return points;
}
