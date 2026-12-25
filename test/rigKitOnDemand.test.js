// The Rig opens with the body first (WP-RIGFAST, FEAT-372: "is all of this required immediately when opening it?"):
// operator/rig.js loadOperatorBody resolves with his body, the kit (armour, helmet, carbine) empty till it is asked
// for; a figure asks for what it shows (OperatorFigure.askKit), the geometry filled in place; loadOperatorAssets is
// the same set with all of it, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorBody, loadOperatorAssets, OperatorFigure, KIT_UNITS, sculptStatus } = await import('../src/operator/rig.js');

test('the body first, the kit only as the man shows it: unarmed and bare-headed he never reads the carbine or the helmet', async () => {
  const A = await loadOperatorBody({ lod: 'low', sync: true, distant: false, kit: [] });
  assert.deepEqual(Object.keys(KIT_UNITS).filter((u) => A.kitIn(u)), [], 'no kit read yet');
  for (const g of A.person) assert.ok(g.index.count > 0, 'his body there');
  const rifle = A.rifle, helmet = A.helmet, carrier = A.carrier;
  for (const g of [rifle, helmet, carrier, A.mag, A.secondary]) assert.equal(g.index.count, 0, 'the kit empty');
  const fig = new OperatorFigure(A, { zones: false });
  // (what an agent unarmed, without a helmet, in his armour shows)
  fig.parts.rifle.visible = fig.parts.mag.visible = fig.parts.secondary.visible = false;
  fig.parts.helmet.visible = false;
  fig.setArmour?.(true);
  await fig.askKit();
  assert.ok(A.kitIn('armour'), 'his armour read');
  assert.ok(!A.kitIn('carbine') && !A.kitIn('helmet'), 'not the carbine nor the helmet');
  assert.equal(A.carrier, carrier, 'filled in place');
  assert.ok(carrier.index.count > 0 && carrier.attributes.skinIndex.count === carrier.attributes.position.count, 'skinned as before');
  assert.equal(fig.parts.carrier.geometry, carrier, 'the figure shows it');
  assert.equal(rifle.index.count, 0);
  // (he puts the helmet on and takes the carbine: each read as it shows)
  fig.parts.helmet.visible = true;
  fig.parts.secondary.visible = true;
  await fig.askKit();
  assert.ok(A.kitIn('helmet') && A.kitIn('carbine'));
  assert.ok(helmet.index.count > 0 && rifle.index.count > 0 && A.mag.index.count > 0);
  assert.equal(A.secondary.index.count, rifle.index.count, 'the compact carbine follows the rifle');
  assert.ok(A.tris > 0);
  // (all in: the same assets loadOperatorAssets gives)
  assert.equal(await loadOperatorAssets({ lod: 'low', sync: true, distant: false }), A);
});

test('loadOperatorAssets: every part in, read from the files (nothing sculpted)', async () => {
  const s0 = sculptStatus();
  const A = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  const s1 = sculptStatus();
  assert.equal(s1.onPage - s0.onPage, 0, 'nothing sculpted');
  assert.equal(s1.fromFiles - s0.fromFiles, 7, 'body, legs, face, hands, carrier, gun, magazine from their files');
  for (const g of [...A.person, A.carrier, A.pack, A.helmet, A.rifle, A.mag, A.secondary]) assert.ok(g.index.count > 0);
  assert.equal(A.wornFrom, 'file');
});
