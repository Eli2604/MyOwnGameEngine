import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

// FEAT-300 (the user, ?scenario=winterMorning: "the lod of the human is also not good because I guess this is a kit (far
// away helmet, closer hair)"; ?scenario=climbGym: "The human has lod issues again due to kit I guess"): one figure at
// every rung, his head wear and his clothes the same near, at the figure rung and in the far crowd:
//  - the winter morning's driver (a civilian of the blue side, ai/battle.js manVehicles) drawn in his car by
//    render/cars.js (render/people.js dressFigure): the soldier's helmet, armour and pack were left on him because he
//    has a side, under his own hair; now none of them, at either rung, and the kit given him put on;
//  - the far crowd (render/crowdFigures.js figureLook) in the colours of his garments by patterns: the climber's
//    shirt and trousers, the driver's coat; not his outfit's colour made linear twice (near black) and his trousers
//    the shirt's; a helm far off only where he wears one close up.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { dressedAs } = await import('../src/ai/archetypes.js');
const { dressOf, farDressOf, dressFigure } = await import('../src/render/people.js');
const { figureLook, FIG_FLAG } = await import('../src/render/crowdFigures.js');
const { exampleAgent } = await import('../src/ai/kitAgents.js');

const _c = new THREE.Color();
const lin = (h) => (_c.set(h), [_c.r, _c.g, _c.b]);
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
/** The winter morning's driver as ai/battle.js makes him; the gym's climber as sim/climbGym.js does (its person, kit without gear). */
const driver = (i) => ({ p: [0, 0, 0], side: 'blue', loadout: 'none', armour: false, helmet: false, civilian: true, guardCtl: true, name: `car driver ${i}`, ...dressedAs('winter', i) });
const climber = (i) => {
  const d = dressedAs('climber', i);
  return { p: [0, 0, 0], side: 'neutral', civilian: true, actTask: 'gym', looks: d.looks, outfit: d.outfit, kitGiven: true, kit: { primary: 'none', helmet: false }, loadout: 'unarmed', armour: false, helmet: false, name: `climber ${i}` };
};
const TRUNK = ['cloak', 'coat', 'dress', 'smock', 'tabard', 'jacket', 'waistcoat', 'shirt', 'tshirt'], LEGS = ['dress', 'skirt', 'trousers', 'cargo', 'breeches'];

test('far off, the crowd figure wears his garments\' colours and his head as close up', () => {
  const who = [...[3, 7, 11, 15].map(driver), ...[2, 7, 15, 21].map(climber)];
  for (const name of ['miner', 'climber', 'carnival-reveller', 'wizard']) who.push({ ...exampleAgent(name), p: [0, 0, 0] });
  for (const w of who) {
    const L = figureLook(farDressOf(w, {}));
    const g = dressOf(w, {}).looks?.cloth?.g ?? [];
    const top = TRUNK.map((t) => g.find((x) => x.t === t)).find(Boolean);
    const legs = LEGS.map((t) => g.find((x) => x.t === t)).find(Boolean);
    const G = w.kit?.gear ?? {};
    const over = G.over === 'cloak' || G.over === 'mantle' || G.over === 'surcoat' || G.over === 'tabard' || (G.armour ?? []).some((a) => a === 'breastplate' || a === 'mail' || a === 'lamellar');
    if (top && !over) assert.ok(near(L.cloth, lin(top.col)), `${w.name}: far, his ${top.t}'s colour`);
    if (legs && !(G.armour ?? []).includes('plateLegs')) assert.ok(near(L.legs, lin(legs.col)), `${w.name}: far, his ${legs.t}' colour`);
    // (a helm far off only where he wears one close up: a helmet, a helm, a cap)
    const helmed = !!(w.kit?.helmet && !w.civilian) || ['greatHelm', 'nasal', 'military', 'cap'].includes(G.head);
    assert.equal(!!(L.flags & FIG_FLAG.helm), helmed, `${w.name}: ${helmed ? 'his helm' : 'his hair'} far off`);
  }
});

test('the winter morning\'s driver in his car: no soldier\'s helmet, armour or pack at any rung; the same garments near and far', async () => {
  const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  const Lo = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  await loadAnatAssets({ lod: 'game', sync: true });
  await loadAnatAssets({ lod: 'low', sync: true });
  const shown = (o) => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const garments = (f) => (f.cloth?.items ?? []).filter((it) => it.mesh.visible || it.liveMesh?.visible).map((it) => it.g.t).sort();
  for (const i of [3, 11]) {
    const m = driver(i);
    const f = new OperatorFigure({ ...G, lo: Lo }, { zones: false, loadout: m.loadout });
    f.play('carSit', { fade: 0 });
    dressFigure(f, m, {});
    for (let k = 0; k < 4; k++) {
      await new Promise((r) => setTimeout(r, 0));
      f.update(1 / 30);
    }
    if (f.cloth) f.cloth.force = 30;
    const rows = {};
    for (const [rung, detail] of [['near', true], ['far', false]]) {
      f.setDetail(detail);
      f.update(1 / 30);
      f.group.updateMatrixWorld(true);
      for (const part of ['helmet', 'pack', 'carrier']) {
        const o = f.parts?.[part] ?? f.lod?.find(([, k]) => k === part)?.[0];
        if (o) assert.ok(!shown(o), `${m.name}: no soldier's ${part} ${rung}`);
      }
      rows[rung] = garments(f);
    }
    assert.deepEqual(rows.far, rows.near, `${m.name}: the same garments near and far`);
    assert.ok(rows.near.includes('coat'), `${m.name}: his winter coat`);
  }
});
