import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GYM_WALLS } from '../src/sim/climbGymLayout.js';
import { rockSpec } from '../src/models/climbRock.js';
import { readRoute, holdsOf } from '../src/ai/climbAI.js';
import { stancesOf } from '../src/ai/climbPlan.js';
import { newClimber, startHolds, LIMBS } from '../src/ai/climb.js';
import { SKILLS, MAX_D } from '../src/sim/climbGym.js';

// FEAT-306 (WP-GYM3): the gym's set rope routes climbable to their tops. The planner stopped on them (a lead route at
// 1.9 m, top-rope routes at 3.4, 5.0 and 5.7 m): a foot chip left out at random at each move (the feet 0.6-0.9 m under
// the next), slopers set on the 16° lead wall where a ball that steep has no top to hold (no hold found: a gap in the
// route), the hands started on the foot chips above the taped start holds, a beam that died at its first dead end with
// the other foot's step untried, an elite's dyno landing where no foot went back on, and 70 moves for a 12.5 m wall.
// Every rope route read as the gym's climbers read it (ai/climbAI.js readRoute: his level's skills, his route's colour)
// by every level the gym sends up it (sim/climbGym.js MAX_D), from its foot to a hand on its top.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('every set rope route of the gym planned to its top by each level that climbs it, every move within his reach', () => {
  let n = 0;
  for (const Wd of GYM_WALLS.filter((W) => W.use === 'rope')) {
    const rec = { spec: rockSpec({ ...Wd.p, surface: 'gym', depth: 0.3 }) };
    const S = rec.spec;
    for (const rt of S.routes)
      for (const level of Object.keys(MAX_D)) {
        if (rt.d > MAX_D[level]) continue;
        const who = `${Wd.id} ${rt.colour} (${rt.grade}) by a ${level}`;
        const e = { skills: SKILLS[level], route: rt.id };
        const R = readRoute(e, rec, { x: rt.u, ok: true });
        assert.ok(R, `${who}: a start on its own holds`);
        while (!R.done) R.step(1e9);
        const P = R.result;
        const hands = P.steps.filter((s) => s.limb.startsWith('hand')).map((s) => s.hold.p[1]);
        assert.ok(P.ok, `${who}: a way up (${P.why}; to ${Math.max(0, ...hands).toFixed(2)} m)`);
        assert.ok(Math.max(...hands) > S.h - 0.55, `${who}: a hand by the top`);
        // (his route's colour only, and every move within his reach from the stance's shoulders and hips)
        assert.ok(P.steps.every((s) => s.hold.route == null || s.hold.route === rt.id), `${who}: on its own colour`);
        const D = newClimber(holdsOf(rec), startHolds(holdsOf(rec), [rt.u, 0, 0]), { level }).dims;
        const st = stancesOf(P);
        P.steps.forEach((s, i) => {
          for (const l of LIMBS) {
            const a = st[i][l];
            if (!a?.hold) continue;
            const sd = l.endsWith('L') ? -1 : 1;
            const hand = l.startsWith('hand');
            const root = hand ? [s.com[0] + s.up[0] * D.shoulderUp + sd * D.shoulderW, s.com[1] + s.up[1] * D.shoulderUp, s.com[2] + s.up[2] * D.shoulderUp] : [s.com[0] + sd * D.hipW, s.com[1], s.com[2]];
            assert.ok(dist(root, a.hold.p) <= (hand ? D.arm : D.leg) + 0.05, `${who} move ${i + 1}: ${l} in reach (${dist(root, a.hold.p).toFixed(2)} m)`);
          }
          if (s.kind === 'dyno') assert.equal(level, 'elite', `${who}: only an elite dynos`);
        });
        n++;
      }
  }
  assert.ok(n >= 15, `${n} routes and levels`);
});

test('the set: a foot chip at every move, every sloper on a wall leaning past 15° found as a hold, the hands started on the taped holds', () => {
  for (const Wd of GYM_WALLS) {
    const S = rockSpec({ ...Wd.p, surface: 'gym', depth: 0.3 });
    const H = holdsOf({ spec: S });
    // (WP-GYMCAVE round 304, the user's 379b: slopers back on the steep walls, their tops judged against the face's up so
    // each is a hold: WP-GYM3 had taken them off, no hold found on a ball that steep: test/gymCave.test.js)
    if (Wd.p.lean > 15)
      for (const f of S.features.filter((q) => q.type === 'sloper'))
        assert.ok(H.holds.some((h) => h.kind === 'sloper' && h.route === f.route && Math.abs(h.p[0] - f.u) < 0.2 && Math.abs(h.p[1] - f.v) < 0.2), `${Wd.id}: the sloper at ${f.u}, ${f.v} a hold`);
    for (const rt of S.routes) {
      // (the line's holds, past the start's feet and hands: a chip with each)
      const mine = S.features.filter((f) => f.route === rt.id && f.v > 0.4 && !f.top && !f.start);
      const chips = mine.filter((f) => f.type === 'ledge' && f.size < 0.4).length;
      assert.equal(chips, mine.length - chips, `${Wd.id} ${rt.colour}: ${chips} foot chips for ${mine.length - chips} holds`);
      const st = startHolds(H, [rt.u, 0, 0], (h) => h.route === rt.id);
      assert.ok(st.handL?.start && st.handR?.start, `${Wd.id} ${rt.colour}: the hands on its start holds`);
    }
  }
});
