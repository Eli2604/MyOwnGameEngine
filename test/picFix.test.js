// WP-PICFIX (FEAT-303, round 472): the lead's picture faults and the project links' query.
//  - the drone camp's picture all red: its pieces' drawn parts kept the fabric's default red (#994040) as their colour, the
//    world drawing them by their look tag and tint (render/villageDrawing.js), the picture and the camp page by their colour;
//    and their voxel-only blocks drawn over them in the picture (editor/objectThumb.js voxelParts, hideVoxelParts);
//  - the samurai's chest a dark slab: the blackened lamellar's plates near black and its lacing one thin dark line, his
//    outfit's lacquer and trim not used (kit.json lamellarLook, operator/kitGear.js paintLamellar, gear lacquer and lacing);
//  - the tongues' dark marks by the mouth's corners: the ICT head's upper gums in the tongue's box went out with it, up in
//    front of the upper lip (operator/ictHead.js ictTongue: only what goes down with the jaw; face.json ictTongue jaw, edge);
//  - ?project=<id> took no &zone=, &place=, &cam=, &look=, &time=: world/sceneQuery.js applySceneQuery, for both routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { voxelParts, hideVoxelParts, composedParts } from '../src/editor/objectThumb.js';
import { PALETTE } from '../src/render/villageDrawing.js';
import { PBR_LAYERS, PBR } from '../src/render/pbr.js';
import { applySceneQuery, askedStill } from '../src/world/sceneQuery.js';

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(fs.readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
const luma = (hex) => rgb(hex).reduce((a, v, k) => a + v * [0.2126, 0.7152, 0.0722][k], 0);

test('WP-PICFIX: the drone camp\'s pieces drawn in the colours the world draws them in (their look and tint), not the fabric\'s red', () => {
  const camp = entryOf('props/military/drone-camp');
  const ids = [...new Set(composedParts(camp).map((P) => P.object))];
  assert.ok(ids.length >= 8, `${ids.length} kinds of piece laid`);
  const seen = {};
  for (const id of ids) {
    const E = entryOf(id);
    for (const p of E.parts ?? []) {
      const look = (p.tags ?? []).find((t) => t.startsWith('look:'))?.slice(5);
      if (!look || (p.tags ?? []).includes('hidden')) continue;
      // (the world's colour: its palette's pattern's mean albedo times the palette's colour and the part's tint)
      const [pat, o] = PALETTE[look];
      const base = PBR_LAYERS[PBR[pat]].base, mult = o.color ?? [1, 1, 1], t = p.tint ?? [1, 1, 1];
      const want = base.map((b, a) => srgb(lin(b) * mult[a] * t[a]));
      rgb(p.color).forEach((v, a) => assert.ok(Math.abs(v - want[a]) < 2.5 / 255, `${id} ${p.name}: ${p.color}, the world's ${want.map((x) => x.toFixed(3))}`));
      assert.notEqual(p.color, '#994040', `${id} ${p.name}: not the fabric's default`);
      seen[`${id.split('/').pop()}:${p.name.replace('object / ', '')}`] = p.color;
    }
  }
  // (the HESCO liner and the sandbags sand, the tents' canvas khaki, the mast's foot and the pads' slabs grey: none of them red)
  const [lr, lg, lb] = rgb(seen['hesco-bastion:Liner']);
  assert.ok(lr > lb * 1.3 && lg > lb * 1.2 && lr < lg * 1.4, `the liner sand: ${seen['hesco-bastion:Liner']}`);
  const [cr, cg, cb] = rgb(seen['tent-crew:Canvas']);
  assert.ok(Math.abs(cr - cg) < 0.06 && cb < cg, `the canvas khaki: ${seen['tent-crew:Canvas']}`);
  for (const k of ['mast-foot:Foot', 'launch-pad:Slab']) {
    const c = rgb(seen[k]);
    assert.ok(Math.max(...c) - Math.min(...c) < 0.06, `${k} grey: ${seen[k]}`);
  }
  for (const [k, hex] of Object.entries(seen)) {
    const [r, g, b] = rgb(hex);
    // red: the fabric's hue (#994040's 0°), saturated; a brown (the ops desk's wooden top, #634327, 28°) is not red
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const hue = mx === mn ? 0 : mx === r ? (60 * (g - b) / (mx - mn) + 360) % 360 : mx === g ? 60 * (b - r) / (mx - mn) + 120 : 60 * (r - g) / (mx - mn) + 240;
    assert.ok(!((hue < 15 || hue > 345) && (mx - mn) / mx > 0.3), `${k} not red: ${hex} (hue ${hue.toFixed(0)}°)`);
  }
  // (their pictures made again: each a new rev, the index's the same)
  const I = JSON.parse(fs.readFileSync(new URL('index.json', LIB), 'utf8'));
  for (const id of [...ids, camp.id]) assert.equal(I.items.find((it) => it.id === id)?.rev, entryOf(id).rev, `${id}: the index's rev`);
});

test('WP-PICFIX: a picture leaves out the voxel-only blocks that double a drawn part, keeps one that stands for another drawer\'s (the mast)', () => {
  assert.deepEqual([...voxelParts(entryOf('props/military/tent-crew'))], ['Canvas (voxels)']);
  assert.deepEqual([...voxelParts(entryOf('props/military/mast-foot'))], ['Foot (voxels)'], 'the mast\'s column stays: render/campPower.js draws the mast');
  assert.deepEqual([...voxelParts(entryOf('props/military/hesco-bastion'))], [], 'the fill has no drawn part of its name');
  const E = { parts: [{ name: 'object / Canvas', tags: ['drawn'] }, { name: 'object / Canvas (voxels)', tags: ['hidden'] }, { name: 'object / Mast (voxels)', tags: ['hidden'] }] };
  const g = new THREE.Group();
  const mesh = (n) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    m.material.name = n;
    g.add(m);
    return m;
  };
  const [a, b, c] = ['Canvas', 'Canvas (voxels)', 'Mast (voxels)'].map(mesh);
  hideVoxelParts(g, E);
  assert.deepEqual([a.visible, b.visible, c.visible], [true, false, true]);
});

test('WP-PICFIX: the samurai\'s lamellar in his outfit\'s lacquer, laced in its trim, the lacing wide enough to read', async () => {
  const [{ dressFor, outfitDress, colourHex, outfitEntry }, { normalizeGear, LAMELLAR_LOOK }, { lamellarTones, paintLamellar }] = await Promise.all([
    import('../src/people/kit/outfits.js'),
    import('../src/ai/agentKit.js'),
    import('../src/operator/kitGear.js'),
  ]);
  const O = outfitEntry('samurai');
  const gear = outfitDress(dressFor('samurai', 7)).gear;
  assert.equal(gear.lacquer, colourHex(O.colours.lacquer), 'its lacquer the outfit\'s');
  assert.equal(gear.lacing, colourHex(O.colours.trim), 'laced in its trim');
  const G = normalizeGear(gear);
  assert.deepEqual([G.armour, G.lacquer, G.lacing], [['lamellar'], gear.lacquer, gear.lacing]);
  assert.deepEqual(normalizeGear({ armour: ['mail'], lacquer: '#ff0000', lacing: '#00ff00' }), { armour: ['mail'] }, 'no lamellar: no lacquer or lacing kept');
  // (the plates' tones: their middle the lacquer's gloss, lighter than their edges; the lacing apart from the plates)
  const tones = lamellarTones(G.lacquer, LAMELLAR_LOOK);
  assert.ok(luma(tones[1]) > luma(tones[0]) + 0.1, `a plate's gloss: ${tones}`);
  assert.ok(Math.abs(luma(G.lacing) - luma(tones[3])) > 0.15, `the lacing ${G.lacing} reads on the plates ${tones[3]}`);
  // (painted: the lacing's braid and cords a good share of the tile; it was 3 px a row of 43, 7 %)
  const W = 128, H = 128, px = new Uint8Array(W * H);
  let style = null;
  const ctx = {
    set fillStyle(v) { style = v; },
    get fillStyle() { return style; },
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect(x, y, w, h) {
      for (let j = Math.max(0, Math.floor(y)); j < Math.min(H, Math.ceil(y + h)); j++)
        for (let i = Math.max(0, Math.floor(x)); i < Math.min(W, Math.ceil(x + w)); i++) px[j * W + i] = style === G.lacing ? 1 : 0;
    },
  };
  paintLamellar(ctx, W, H, G.lacing, tones, LAMELLAR_LOOK);
  const share = px.reduce((a, v) => a + v, 0) / px.length;
  assert.ok(share > 0.25 && share < 0.6, `the lacing ${(share * 100).toFixed(0)} % of the tile`);
});

test('WP-PICFIX: every tongue set out at the picture\'s pose stays under the upper lip; the upper gums are not the tongue', async () => {
  const [{ parseIctHead, setIctHead, IctHead, ictTongue, ictAttributes, jawShares, ICT_TONGUE }, { SC }, { BI }, { FC }, { packTongue, resolveTongueSet, TONGUE_SET_IDS }, { DESIGNED }] = await Promise.all([
    import('../src/operator/ictHead.js'),
    import('../src/operator/sculpt.js'),
    import('../src/operator/rig.js'),
    import('../src/operator/faceRig.js'),
    import('../src/people/body/tongueSet.js'),
    import('../src/editor/designedThumb.js'),
  ]);
  const DIR = new URL('anatomy/heads/ict-face/', LIB);
  const BIN = fs.readFileSync(new URL('head.bin', DIR));
  const D = setIctHead(parseIctHead(JSON.parse(fs.readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const t = ictTongue(D), J = jawShares(D);
  // (what is the tongue goes down with the jaw: the box's upper gums (behind the upper teeth: none of the jaw's move) left out)
  assert.ok(ICT_TONGUE.jaw?.length === 2 && ICT_TONGUE.edge >= 1, 'face.json ictTongue jaw, edge');
  for (let j = 0; j < t.idx.length; j++) assert.ok(J[t.idx[j]] >= ICT_TONGUE.jaw[0], `tongue vertex ${t.idx[j]}: ${J[t.idx[j]].toFixed(2)} of the jaw's move`);
  assert.ok(t.idx.length > 500 && t.lipU.length > 50, `${t.idx.length} tongue vertices, ${t.lipU.length} of the upper lip`);
  const F0 = SC.P.H;
  const toH = (p, i) => {
    const x = p[i * 3] - F0.o[0], y = p[i * 3 + 1] - F0.o[1], z = p[i * 3 + 2] - F0.o[2];
    return [x * F0.x[0] + y * F0.x[1] + z * F0.x[2], x * F0.y[0] + y * F0.y[1] + z * F0.y[2], x * F0.z[0] + y * F0.z[1] + z * F0.z[2]];
  };
  assert.ok(Math.abs(D.pos[t.lipU[0] * 3 + 1] - FC.MY) < 0.017);
  const { uv } = ictAttributes(D, D.pos);
  const H = new IctHead(D, { BI });
  const p = H.geometry.getAttribute('position').array;
  const M = DESIGNED.mouth.tongue;
  const pose = { A: [M.jaw, 0, 0, M.wide ?? 0], B: [0, 0, 0, M.lipUp ?? 0], G: [0, 0, 0, 0], T: [M.tUp ?? 0, M.tOut, 0, 0], R: [0, 0, 0, 0] };
  const rows = [];
  for (const id of TONGUE_SET_IDS) {
    const S = new Float32Array(8);
    packTongue(resolveTongueSet(id), S, 0);
    H.pose(pose, S);
    // (the upper lip's underside by 2 mm across, and how far back and forward it reaches)
    const NB = 26, bot = new Float32Array(NB).fill(9), zA = new Float32Array(NB).fill(9), zB = new Float32Array(NB).fill(-9), bin = (x) => Math.floor((x + 0.026) / 0.002);
    for (const i of t.lipU) {
      const h = toH(p, i), b = bin(h[0]);
      if (b < 0 || b >= NB) continue;
      bot[b] = Math.min(bot[b], h[1]);
      zA[b] = Math.min(zA[b], h[2]);
      zB[b] = Math.max(zB[b], h[2]);
    }
    let n = 0, far = 0;
    for (const i of t.idx) {
      if (uv[i * 2 + 1] < 2.5) continue;
      const h = toH(p, i), b = bin(h[0]);
      if (b < 0 || b >= NB || bot[b] > 8 || h[2] <= zA[b] || h[2] >= zB[b] + 0.002) continue;
      if (h[1] > bot[b] + 0.001) (n++, (far = Math.max(far, h[1] - bot[b])));
    }
    rows.push(`${id.split('/').pop()} ${n}`);
    // (before: the human's 32 vertices up to 18 mm above it, the dog's 20 up to 11.5 mm: the dark marks above the corners)
    assert.equal(n, 0, `${id}: ${n} tongue vertices up to ${(far * 1000).toFixed(1)} mm into the upper lip`);
  }
  console.log('# the tongue into the upper lip, by set: ' + rows.join(' · '));
  H.dispose();
});

test('WP-PICFIX: a link\'s &zone=, &place=, &cam=, &look=, &time= and weather set up the scene, ?project=…\'s as ?scenario=…\'s', () => {
  const q = (s) => new URLSearchParams(s);
  const scene = () => ({
    zones: {
      harbour: { name: 'Harbour', view: { camera: [1, 2, 3], target: [0, 0, 0] } },
      city: { name: 'City', city: { layout: { y: 1, parks: [{ id: 'p0', rect: [0, 0, 20, 20] }] } }, weather: { ambient: 12 } },
    },
    weather: { ambient: 20 },
  });
  let sc = applySceneQuery(scene(), q('zone=harbour&cam=4,5,6&look=7,8,9&time=21:30'));
  assert.equal(sc.startZone, 'harbour');
  assert.deepEqual(sc.zones.harbour.view, { camera: [4, 5, 6], target: [7, 8, 9], walk: false });
  assert.equal(sc.weather.time, 21.5, 'the clock in the weather it starts in (the harbour has none of its own: the scene\'s)');
  sc = applySceneQuery(scene(), q('place=park&time=6&season=winter'));
  assert.equal(sc.startZone, 'city');
  assert.equal(sc.zones.city.view.walk, false);
  assert.ok(sc.zones.city.view.camera?.length === 3, 'the camera looking at the park');
  assert.equal(sc.zones.city.weather.time, 6);
  assert.equal(sc.zones.city.weather.season, 'winter');
  assert.equal(sc.weather.ambient, 20, 'the scene\'s own untouched');
  const warned = [];
  sc = applySceneQuery(scene(), q('place=nowhere&zone=nope'), { warn: (m) => warned.push(m) });
  assert.equal(sc.startZone, undefined);
  assert.equal(warned.length, 1);
  assert.equal(askedStill(q('place=park')), true);
  assert.equal(askedStill(q('place=park&walk=1')), false);
  assert.equal(askedStill(q('time=6')), false);
  // (both routes: main.js's ?scenario=… (sceneOfQuery) and ?project=… / ?scene=… (the start's and openPage's), the scene
  // set up before it is built: editor/fileMenu.js openRead's adjust)
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(main.includes('applySceneQuery(sc, qs);'), 'sceneOfQuery');
  assert.equal((main.match(/adjust: \(sc\) => applySceneQuery\(sc, qs?\), still: askedStill\(qs?\)/g) ?? []).length, 2, 'the project route at the start and in openPage');
  assert.ok(!/qs\.get\('place'\)/.test(main), 'no second copy of the query\'s reading in main.js');
  const menu = fs.readFileSync(new URL('../src/editor/fileMenu.js', import.meta.url), 'utf8');
  const at = menu.indexOf('if (adjust) adjust(scene);');
  assert.ok(at > 0 && at < menu.indexOf('this.startKey(scene)', at) && at < menu.indexOf('this.C.openScene', at), 'adjusted before its bake\'s key and its build');
  for (const fn of ['openExample(id, {', 'openUrl(url, {']) assert.ok(new RegExp(`${fn.replace(/[()[\]{}]/g, '\\$&')}[^}]*adjust = null, still = false`).test(menu), `${fn} takes adjust and still`);
});
