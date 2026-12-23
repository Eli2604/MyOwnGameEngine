// (FEAT-238 RT5: written by the local model, qwen2.5-coder:7b, plan 1 chunk 6 after one round of review; tested: test/airports.test.js)
/**
 * Calculates the vertical profile of a flight's climb, cruise, and descent.
 * @param {number} total - The total horizontal distance of the flight.
 * @param {number} y0 - The starting height of the flight.
 * @param {number} yCruise - The height at which the flight cruises.
 * @param {number} y1 - The ending height of the flight.
 * @param {number} climbGrad - The climb gradient (metres up per metre along).
 * @param {number} descentGrad - The descent gradient (metres down per metre along).
 * @returns {Object} - An object containing the distance of the climb, the distance of the descent, and the height of the cruise.
 */
export function verticalProfile(total, y0, yCruise, y1, climbGrad, descentGrad) {
    if (yCruise < Math.max(y0, y1)) {
        yCruise = Math.max(y0, y1);
    }

    let dClimb = (yCruise - y0) / climbGrad;
    let dTop = total - (yCruise - y1) / descentGrad;
    let top = yCruise;

    if (dClimb > dTop) {
        const d = (y1 + descentGrad * total - y0) / (climbGrad + descentGrad);
        dClimb = dTop = d;
        top = y0 + climbGrad * d;
    }

    if (top < Math.max(y0, y1)) {
        top = Math.max(y0, y1);
        dClimb = Math.min(Math.max((top - y0) / climbGrad, 0), total);
        dTop = Math.min(Math.max(total - (top - y1) / descentGrad, 0), total);
    }

    dClimb = Math.min(Math.max(dClimb, 0), total);
    dTop = Math.min(Math.max(dTop, 0), total);

    return { dClimb, dTop, top };
}
