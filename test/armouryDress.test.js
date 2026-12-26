import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

// FEAT-313 (the user, the armoury: "flicker stil there but due to cloth loading one by one? and adding the gear as
// well?"; "the red cross knights in the back have armour and cloths too big"):
//  - a figure is shown only once dressed (operator/dressing.js): while his garments' drapes, his kit's objects or his
//    hair are still coming he is drawn whole as his stand-in (render/enemies.js), never piece by piece; once dressed he
//    stays a figure; a file that never comes does not keep him a stand-in past DRESS.wait;
//  - the squads behind the sitters dress as their agents (public/examples/agents/): the crusaders in the back wore a
//    second, blue tabard by patterns under their plate and surcoat (copied from a template), so they stood out
//    bulkier than the crusader in the front row; the armour on them as near his body as on the average man's.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { figureDressing, dressGate, undressed, DRESS } = await import('../src/operator/dressing.js');

const read = (p) => JSON.parse(readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const S = read('examples/scenes/armoury/armoury.scene.json');
const MEN = S.scene.objects.filter((o) => o.type === 'squad').flatMap((o) => o.params.men);
const AGENT = { Crusader: 'crusader', Halberdier: 'halberdier', 'Standard-bearer': 'standard-bearer', Viking: 'viking', 'Raider (dual axes)': 'raider', 'Flemish militiaman': 'flemish-militiaman' };

test('a figure is drawn as his stand-in till he is dressed, then as himself; not kept a stand-in past the wait', () => {
  const kitG = new THREE.Group();
  const fig = { group: new THREE.Group(), kitGear: { parts: [] }, cloth: { dressing: true }, hair: { waiting: 1 } };
  fig.group.add(kitG);
  kitG.userData.kitLoading = true;
  assert.deepEqual(figureDressing(fig).sort(), ['cloth', 'hair', 'kit']);
  assert.equal(dressGate(fig, 0), true, 'his garments, his helm and his hair coming: his stand-in');
  fig.cloth.dressing = false;
  assert.equal(dressGate(fig, 1), true, 'his garments in, his helm not yet: still his stand-in, not a figure without his helm');
  kitG.userData.kitLoading = false;
  fig.hair.waiting = 0;
  assert.equal(dressGate(fig, 2), false, 'all in: himself');
  // (once dressed he stays a figure: a later change shows as it comes)
  fig.cloth.dressing = true;
  assert.equal(dressGate(fig, 3), false, 'dressed once: not a stand-in again');
  // (given to another man: dressed afresh)
  undressed(fig);
  assert.equal(dressGate(fig, 10), true);
  assert.equal(dressGate(fig, 10 + DRESS.wait + 0.1), false, 'a file that never comes: shown after the wait');
});

test('the armoury\'s squads dress as their agents: the crusaders in the back as the one in front', () => {
  assert.ok(MEN.length >= 8);
  for (const m of MEN) {
    const id = AGENT[m.name];
    assert.ok(id, `${m.name}: an agent of the examples`);
    const A = read(`examples/agents/${id}.agent.json`).agents[0];
    assert.deepEqual(m.looks.cloth.g.map((g) => g.t), A.looks.cloth.g.map((g) => g.t), `${m.name}: his agent's garments`);
    assert.deepEqual(m.body, A.body, `${m.name}: his agent's body`);
  }
  const cru = MEN.filter((m) => m.name === 'Crusader');
  for (const m of cru) assert.ok(!m.looks.cloth.g.some((g) => g.t === 'tabard'), 'no second tabard under his plate and surcoat');
});

test('a crusader\'s armour as near his heavy body as on the average man (its pieces mapped with his body: not a fixed size)', async () => {
  const { loadOperatorAssets, loadAnatAssets, OperatorFigure, BONES } = await import('../src/operator/rig.js');
  const { fullKit } = await import('../src/ai/loadout.js');
  const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  await loadAnatAssets({ lod: 'game', sync: true });
  const man = MEN.find((m) => m.name === 'Crusader');
  const names = BONES.map(([n]) => n);
  const pts = (f, pick) => {
    f.group.updateMatrixWorld(true);
    f.skel.update();
    const out = [], v = new THREE.Vector3();
    f.group.traverse((m) => {
      if (!m.isMesh || !m.visible || !pick(m) || !m.geometry?.attributes?.position) return;
      const si = m.geometry.attributes.skinIndex;
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        m.getVertexPosition(i, v);
        v.applyMatrix4(m.matrixWorld);
        out.push([v.x, v.y, v.z, si ? si.getX(i) : -1]);
      }
    });
    return out;
  };
  /** The median gap from each armour point on his chest and hips to the nearest point of his body (m). */
  const gap = (kit, body) => {
    const cell = 0.05, H = new Map(), k = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    for (const p of body) (H.get(k(...p)) ?? H.set(k(...p), []).get(k(...p))).push(p);
    const d = [];
    for (const p of kit) {
      let best = 0.25;
      const [cx, cy, cz] = [p[0], p[1], p[2]].map((x) => Math.floor(x / cell));
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) for (const q of H.get(`${cx + a},${cy + b},${cz + c}`) ?? []) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      d.push(best);
    }
    d.sort((a, b) => a - b);
    return d[d.length >> 1];
  };
  const out = {};
  for (const [name, body] of [['average', null], ['his', man.body]]) {
    const f = new OperatorFigure(G);
    f.play('idle', { fade: 0 });
    f.setBody(body);
    f.setLooks({ seed: 'armoury', ...man.looks });
    f.setLoadout(fullKit(undefined, man.kit));
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 0));
      f.update(1 / 30);
    }
    const bodyP = pts(f, (m) => m.isSkinnedMesh && m.name !== 'kit' && !String(m.name).startsWith('cloth'));
    const kit = pts(f, (m) => m.name === 'kit').filter((p) => ['chest', 'spine', 'hips'].includes(names[p[3]]));
    assert.ok(kit.length > 500, `${name}: his armour on his trunk`);
    out[name] = gap(kit, bodyP);
  }
  console.log(`  the crusader's armour on his trunk: ${(out.his * 100).toFixed(1)} cm from his body (the average man's ${(out.average * 100).toFixed(1)} cm)`);
  assert.ok(out.his < out.average + 0.015, `his armour ${(out.his * 100).toFixed(1)} cm off his body against ${(out.average * 100).toFixed(1)} cm on the average man`);
  assert.ok(out.his < 0.05, 'within 5 cm of his body');
});
