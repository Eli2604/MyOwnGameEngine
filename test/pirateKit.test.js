import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { normalizeCloth, layered, templateGarment, sewn, HIDES_HAIR, HEAD_CLOTH } from '../src/sim/clothPattern.js';
import { drapeCloth, bodyDistance, layerOffsets, seatSides } from '../src/sim/clothDrape.js';
import { dressFor, outfitDress } from '../src/people/kit/outfits.js';
import { SC } from '../src/operator/sculpt.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };

// FEAT-361 (WP-PIRATEKIT, round 440): the pirate's bandana (a head cloth knotted at the back of his head, fitted to his
// ICT head), his baldric (a leather shoulder belt from his right shoulder to his left hip) and a gold earring in his look;
// the trousers' two back panels no longer crossing at the seat's centre seam.

const H = SC.P.H;
/** A point in the head's frame (x his left, y up from the eyes' line, z forward). */
const local = (p) => {
  const x = p[0] - H.o[0], y = p[1] - H.o[1], z = p[2] - H.o[2];
  return [x * H.x[0] + y * H.x[1] + z * H.x[2], x * H.y[0] + y * H.y[1] + z * H.y[2], x * H.z[0] + y * H.z[1] + z * H.z[2]];
};
const pirate = () => {
  const C = normalizeCloth(outfitDress(dressFor('pirate', 7)).cloth), gs = layered(C);
  return { gs, D: drapeCloth(C) };
};
const P0 = pirate();
const of = (t) => {
  const i = P0.gs.findIndex((g) => g.t === t);
  return { g: P0.gs[i], D: P0.D[i] };
};
const verts = (D, pi = null) => {
  const out = [];
  for (let v = 0; v < D.n; v++) if (pi == null || pi.includes(D.panel[v])) out.push([D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]]);
  return out;
};

test('the pirate asked for by his id alone wears his bandana, his baldric and a gold hoop in his left ear; his cocked hat when asked for', () => {
  const o = dressFor('pirate', 7);
  assert.equal(o.hat, 'bandana');
  assert.ok(o.baldric && o.earring);
  const D = outfitDress(o);
  const ts = D.cloth.g.map((g) => g.t);
  for (const t of ['shirt', 'trousers', 'sash', 'waistcoat', 'boots', 'bandana', 'baldric']) assert.ok(ts.includes(t), `${t} in ${ts}`);
  assert.equal(D.cloth.g.find((g) => g.t === 'baldric').mat, 'leather');
  assert.deepEqual(D.jewellery, ['ear-hoop-large@lobeL'], 'the head jewellery library\'s gold hoop at his left lobe');
  assert.equal(D.gear, null, 'no kit belt nor the kit\'s two hoops');
  const T = outfitDress(dressFor('pirate', 7, { hat: 'tricorne', baldric: false, earring: false }));
  assert.equal(T.gear?.head, 'tricorne');
  assert.ok(!T.cloth.g.some((g) => g.t === 'bandana' || g.t === 'baldric') && !T.jewellery, 'a crew\'s own fields over the look');
});

test('the bandana and the baldric are sewn patterns; their numbers in the rules', () => {
  for (const t of ['bandana', 'baldric']) assert.ok(sewn(templateGarment(t)), `${t} sewn`);
  assert.ok(HIDES_HAIR.has('bandana'));
  assert.equal(HEAD_CLOTH, GARMENTS.headCloth);
  const g = templateGarment('bandana');
  assert.deepEqual(g.panels.map((p) => p.n), ['crownL', 'crownR', 'knot']);
  const knot = g.panels.find((p) => p.n === 'knot');
  assert.ok(knot.lift > 0 && knot.live === 1, 'the knot stands out over the cloth, its tails live close up');
  // snug: at its own thickness off his skin, not over every layer of his trunk
  const offs = layerOffsets(P0.gs);
  const bi = P0.gs.findIndex((x) => x.t === 'bandana'), li = P0.gs.findIndex((x) => x.t === 'baldric');
  assert.ok(offs[bi] < 0.008 && offs[li] < 0.008, `bandana ${offs[bi]}, baldric ${offs[li]}`);
});

test('draped, the bandana lies on his head: over his crown, its front at his hairline, its knot and tails at the back of his head', () => {
  const { g, D } = of('bandana');
  const crown = verts(D, [0, 1]);
  const d = crown.map((p) => bodyDistance(p)).sort((a, b) => a - b);
  assert.ok(d[0] > 0.002, `none in his head: ${d[0]}`);
  assert.ok(d[Math.floor(d.length * 0.9)] < 0.012, `most of it on his head (90% within 12 mm): ${d[Math.floor(d.length * 0.9)]}`);
  const L = crown.map(local);
  const top = Math.max(...L.map((p) => p[1]));
  assert.ok(top > 0.11 && top < 0.14, `over his crown: ${top}`);
  const front = Math.max(...L.map((p) => p[2]));
  assert.ok(front > 0.06, `its front at his hairline: ${front}`);
  // the knot: behind his head, low (at the nape's top); its tails hanging below it, behind, one to each side
  const ki = g.panels.findIndex((p) => p.n === 'knot'), KH = HEAD_CLOTH.bandana.knot.h;
  const K = [], T = [];
  for (let v = 0; v < D.n; v++) if (D.panel[v] === ki) (D.uv[v * 2 + 1] <= KH ? K : T).push(local([D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]]));
  assert.ok(K.length >= 4, `the knot's vertices ${K.length}`);
  assert.ok(K.every((p) => p[2] < -0.09 && Math.abs(p[0]) < 0.04 && p[1] < 0.02), `behind his head: ${JSON.stringify(K[0])}`);
  assert.ok(Math.min(...T.map((p) => p[1])) < -0.13 && T.every((p) => p[2] < -0.09), 'its tails hang behind');
  assert.ok(T.some((p) => p[0] > 0.02) && T.some((p) => p[0] < -0.02), 'one to each side');
});

test('draped, the baldric runs from his right shoulder across his chest and back to his left hip, over the waistcoat and the sash', () => {
  const { D } = of('baldric');
  const V = verts(D);
  const shoulder = V.filter((p) => p[1] > 1.45);
  assert.ok(shoulder.length && shoulder.every((p) => p[0] < -0.06), 'over his right shoulder');
  const hip = V.filter((p) => p[1] < 1.06);
  assert.ok(hip.length && hip.every((p) => p[0] > 0.1), 'at his left hip');
  assert.ok(V.some((p) => p[2] > 0.1) && V.some((p) => p[2] < -0.1), 'across his front and his back');
  // over what is under it: each vertex in front of the nearest vertex of the waistcoat and the sash near it
  for (const t of ['waistcoat', 'sash']) {
    const U = of(t).D;
    let near = 0, behind = 0;
    for (const p of V) {
      let best = 0.012 ** 2, bj = -1;
      for (let k = 0; k < U.n; k++) {
        const d = (U.pos[k * 3] - p[0]) ** 2 + (U.pos[k * 3 + 1] - p[1]) ** 2 + (U.pos[k * 3 + 2] - p[2]) ** 2;
        if (d < best) (best = d), (bj = k);
      }
      if (bj < 0) continue;
      near++;
      const s = [0, 1, 2].reduce((a, q) => a + (p[q] - U.pos[bj * 3 + q]) * U.nrm[bj * 3 + q], 0);
      if (s < 0.001) behind++;
    }
    assert.ok(near > 20, `${t}: near ${near}`);
    assert.equal(behind, 0, `${t}: the baldric behind it at ${behind} vertices`);
  }
});

/** The vertices of the two back panels past the seat's centre seam at their height (behind him), and the worst (m). */
function pastSeam(D, g) {
  const ids = ['backL', 'backR'].map((nm) => g.panels.findIndex((p) => p.n === nm));
  const side = ids.map((i) => (g.panels[i].part === 'legR' ? -1 : 1));
  const P = D.pos, SM = D.seams, on = new Uint8Array(D.n), line = [];
  for (let s = 0; s < SM.length; s += 4) {
    const v = SM[s], a = ids.indexOf(D.panel[v]), b = ids.indexOf(D.panel[SM[s + 1]]);
    if (a < 0 || b < 0 || a === b) continue;
    on[v] = on[SM[s + 1]] = on[SM[s + 2]] = 1;
    if (P[v * 3 + 2] < GARMENTS.seat.back) line.push([P[v * 3 + 1], P[v * 3]]);
  }
  line.sort((p, q) => p[0] - q[0]);
  const xAt = (y) => {
    if (y <= line[0][0]) return line[0][1];
    for (let k = 1; k < line.length; k++) if (y <= line[k][0]) return line[k - 1][1] + ((line[k][1] - line[k - 1][1]) * (y - line[k - 1][0])) / (line[k][0] - line[k - 1][0] || 1);
    return line[line.length - 1][1];
  };
  let n = 0, worst = 0;
  for (let i = 0; i < D.n; i++) {
    const k = ids.indexOf(D.panel[i]);
    if (k < 0 || on[i] || P[i * 3 + 2] >= GARMENTS.seat.back) continue;
    const y = P[i * 3 + 1];
    if (y < line[0][0] || y > line[line.length - 1][0]) continue;
    const d = (xAt(y) - P[i * 3]) * side[k];
    if (d > 0.0005) (n++, (worst = Math.max(worst, d)));
  }
  return { n, worst, seam: line.length };
}

test("the trousers' two back panels each on its own side of the seat's centre seam (they had crossed by up to 7 cm, the pirate's loose pair)", () => {
  const { g, D } = of('trousers');
  const R = pastSeam(D, g);
  assert.ok(R.seam > 10, `the seam's vertices ${R.seam}`);
  assert.equal(R.n, 0, `past the seam: ${R.n}, the worst ${(R.worst * 1000).toFixed(1)} mm`);
  for (const id of ['seaman', 'period', 'gentleman']) {
    const C = normalizeCloth(outfitDress(dressFor(id, 7)).cloth), gs = layered(C), DD = drapeCloth(C);
    const i = gs.findIndex((x) => x.t === 'trousers' || x.t === 'breeches');
    assert.equal(pastSeam(DD[i], gs[i]).n, 0, id);
  }
  // seatSides: a vertex past the seam put back on its own side, the seam's own left as they are
  assert.equal(seatSides({ panels: [{ n: 'front', part: 'torso' }] }, new Float32Array(3), new Uint8Array(1), 1, new Uint32Array(0)), 0, 'nothing to do without the two back panels');
});

// the faces page's figure: the bare body, the pirate's outfit by its id, the ICT head
installFakeDom();
const doc = globalThis.document;
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { parseIctHead, setIctHead, ictHeadReady, skinEndOf } = await import('../src/operator/ictHead.js');
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const { clothHair } = await import('../src/operator/kitGear.js');
const CF = await import('../src/operator/clothFigure.js');
const S = await loadSailorAssets({ lod: 'game', sync: true });
const AN = await loadAnatAssets({ lod: 'game', sync: true });
CF.prefetchAnat(() => AN, 'game');
const settle = async (f, n, dt = 1 / 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(dt);
  }
};

test("on the faces page's pirate: the bandana fitted to his ICT head (none of it in his head), his scalp's hair not drawn under it, the gold hoop in his jewellery", async () => {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  f.setOutfit(dressFor('pirate', 7));
  f.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  f.weapon = 'none';
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  const it = f.cloth.items.find((x) => x.g.t === 'bandana');
  assert.ok(it, f.cloth.items.map((x) => x.g.t).join(','));
  // fitted with his ICT head in the body (operator/clothFigure.js bodyWithNeck's head): each of its crown's vertices (bind
  // space) in front of the nearest vertex of his ICT head's skin at rest, along its normal
  assert.ok(it.mesh.geometry.userData.drape?.fit, 'fitted to his body as drawn');
  const R = (f.ictHead?.rest ?? f.ictNear).geometry, se = skinEndOf(ictHeadReady());
  const HP = R.getAttribute('position').array, HN = R.getAttribute('normal');
  const D = it.mesh.geometry.userData.drape, crowns = it.g.panels.map((p, i) => (p.n.startsWith('crown') ? i : -1)).filter((i) => i >= 0);
  let n = 0, inside = 0, least = Infinity;
  for (let v = 0; v < D.n; v++) {
    if (!crowns.includes(D.panel[v])) continue;
    const x = D.pos[v * 3], y = D.pos[v * 3 + 1], z = D.pos[v * 3 + 2];
    let best = 0.02 ** 2, bj = -1;
    for (let k = 0; k < se; k++) {
      const d = (HP[k * 3] - x) ** 2 + (HP[k * 3 + 1] - y) ** 2 + (HP[k * 3 + 2] - z) ** 2;
      if (d < best) (best = d), (bj = k);
    }
    if (bj < 0) continue;
    n++;
    const sd = (x - HP[bj * 3]) * HN.getX(bj) + (y - HP[bj * 3 + 1]) * HN.getY(bj) + (z - HP[bj * 3 + 2]) * HN.getZ(bj);
    least = Math.min(least, sd);
    if (sd < 0.0005) inside++;
  }
  assert.ok(n > 40, `its crown over his ICT head: ${n} vertices near it`);
  assert.equal(inside, 0, `the bandana in his ICT head at ${inside} of ${n} (the least ${(least * 1000).toFixed(1)} mm)`);
  // his scalp's hair not drawn under it; back once it is off
  assert.equal(f.cloth.hidesHair, true);
  const fake = { hair: { cards: { visible: true }, clump: { visible: true }, scalpStrands: { visible: true } } };
  clothHair(fake);
  assert.ok(!fake.hair.cards.visible && !fake.hair.clump.visible && !fake.hair.scalpStrands.visible);
  // his jewellery: his outfit's hoop at his left lobe, his looks' own beside it (a stud of his kept at his right lobe)
  const J = f.jewelList();
  assert.equal(J[0], 'ear-hoop-large@lobeL', J.join(', '));
  const mine = OperatorFigure.prototype.jewelList.call({ looks: { jewellery: ['ear-stud-ball:silver', 'necklace', 'earrings'] }, outfitDressed: { jewellery: ['ear-hoop-large@lobeL'] } });
  assert.deepEqual(mine, ['ear-hoop-large@lobeL', 'ear-stud-ball@lobeR:silver', 'necklace'], 'his stud at his other lobe, the kit\'s old pair off');
  f.setOutfit(dressFor('pirate', 7, { hat: 'tricorne' }));
  await settle(f, 4);
  assert.equal(f.cloth.hidesHair, false, 'the bandana off: his hair drawn again');
});
