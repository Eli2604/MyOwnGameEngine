// FEAT-203 (PLAN3 HB): the ragdolls built from the rig files' `ragdoll` sections (dragon.rig.json, human.rig.json)
// fall as the code-built ones did (test/fixtures/ragdollGolden.json, recorded from physics/dragonRagdoll.js and
// humanRagdollSpec before the move: `node test/ragdollGolden.mjs --write`): the same masses and joints, the same
// start, the same crash, the same pose after the fall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capture } from './ragdollGolden.mjs';

const GOLD = JSON.parse(readFileSync(new URL('./fixtures/ragdollGolden.json', import.meta.url), 'utf8'));
/** The largest difference between two values of the same shape (numbers compared, the rest must match). */
function diff(a, b, path = '', out = { max: 0, at: '' }) {
  if (typeof a === 'number' && typeof b === 'number') {
    const d = Math.abs(a - b);
    if (d > out.max) Object.assign(out, { max: d, at: path });
  } else if (a && b && typeof a === 'object') {
    assert.deepEqual(Object.keys(a), Object.keys(b), `the same keys at ${path}`);
    for (const k of Object.keys(a)) diff(a[k], b[k], `${path}.${k}`, out);
  } else assert.equal(a, b, `the same at ${path}`);
  return out;
}

test('ragdolls from the rig files: the same masses, joints and falls as the code built (golden)', { timeout: 5 * 60 * 1000 }, async () => {
  const now = await capture();
  for (const [name, g] of Object.entries(GOLD)) {
    const n = now[name];
    assert.ok(Math.abs(n.mass - g.mass) < 1e-6 * g.mass, `${name}: the same mass (${n.mass} kg, was ${g.mass})`);
    assert.ok(diff(n.joints, g.joints).max < 1e-4, `${name}: the same joints and limits`);
    const m0 = diff(n.at0.map((b) => b.mass), g.at0.map((b) => b.mass));
    assert.ok(m0.max < 1e-6 * g.mass, `${name}: each part the same mass`);
    const s0 = diff(n.at0, g.at0);
    assert.ok(s0.max < 2e-3, `${name}: the same start (${s0.max.toExponential(2)} at ${s0.at})`);
    if ('crash' in g) assert.ok(Math.abs(n.crash - g.crash) <= 1 && n.mode === g.mode, `${name}: it crashes when it did (step ${n.crash}, was ${g.crash})`);
    // (positions within 5 cm, its rolls within 0.1 rad: a size other than 9 m scales the file's numbers, a last-digit
    // rounding the fall's contacts grow to millimetres and centimetres; a 9 m dragon and the man fall exactly as before)
    const { rolls = null, ...rest } = n.pose ?? { end: n.end };
    const { rolls: g0 = null, ...grest } = g.pose ?? { end: g.end };
    const e = diff(rest, grest), r = diff(rolls, g0);
    assert.ok(e.max < 0.05, `${name}: the same pose after the fall (${e.max.toExponential(2)} m at ${e.at})`);
    assert.ok(r.max < 0.1, `${name}: the same rolls along its spine (${r.max.toExponential(2)} rad at ${r.at})`);
    console.log(`${name}: start ${s0.max.toExponential(2)}, end ${e.max.toExponential(2)} m (${e.at}), rolls ${r.max.toExponential(2)} rad`);
  }
});
