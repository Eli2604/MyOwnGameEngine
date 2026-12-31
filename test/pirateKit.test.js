import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { normalizeCloth, layered, templateGarment, sewn, HIDES_HAIR, HEAD_CLOTH } from '../src/sim/clothPattern.js';
import { drapeCloth, bodyDistance, layerOffsets, seatSides, followOver } from '../src/sim/clothDrape.js';
import { bandProfile } from '../src/operator/jiggleShader.js';
import SOFT_SKIN from '../src/files/rules/softSkin.json' with { type: 'json' };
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
  // (WP-PIRATEKIT3: its front, cut low over the ICT head's forehead, stands a little off the sculpted head's; fitted to
  // the ICT head it is drawn on, it is hugged snug: the tests below)
  assert.ok(d[Math.floor(d.length * 0.9)] < 0.014, `most of it on his head (90% within 14 mm): ${d[Math.floor(d.length * 0.9)]}`);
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
const { parseIctHead, setIctHead, ictHeadReady, skinEndOf, ICT_LANDMARKS } = await import('../src/operator/ictHead.js');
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

// FEAT-361 (WP-PIRATEKIT2, round 443): the lead's shots of human.html?outfit=pirate (the bench's man: person false, his ICT
// head the larger default one) front and from behind: the bandana only a rim at his hairline with his crown bare, no knot
// and his hair from behind, no gold hoop. The man as the page makes him; what is drawn checked, not only the drape.

/** Where a ray (o, d unit) meets triangle a b c: its t, or -1. */
function rayTri(o, d, a, b, c) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return -1;
  const t0 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = (t0[0] * p[0] + t0[1] * p[1] + t0[2] * p[2]) / det;
  if (u < 0 || u > 1) return -1;
  const q = [t0[1] * e1[2] - t0[2] * e1[1], t0[2] * e1[0] - t0[0] * e1[2], t0[0] * e1[1] - t0[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
  if (v < 0 || u + v > 1) return -1;
  return (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
}
const vtx = (P, j) => [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]];
/** The faces of a drape (its own positions P) whose way out (their winding: finish turns each panel's out) meets one of others' faces within reach. */
function facesUnder(D, P, others, keep = () => true, reach = 0.03) {
  let n = 0, under = 0;
  const I = D.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = vtx(P, I[t]), b = vtx(P, I[t + 1]), c = vtx(P, I[t + 2]);
    const o = [0, 1, 2].map((q) => (a[q] + b[q] + c[q]) / 3);
    if (!keep(o)) continue;
    const e1 = [0, 1, 2].map((q) => b[q] - a[q]), e2 = [0, 1, 2].map((q) => c[q] - a[q]);
    let w = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(w[0], w[1], w[2]);
    if (!(l > 0)) continue;
    w = w.map((x) => x / l);
    n++;
    let hit = false;
    for (const [O, PO] of others) {
      const J = O.idx;
      for (let u = 0; u < J.length && !hit; u += 3) {
        const r = rayTri(o, w, vtx(PO, J[u]), vtx(PO, J[u + 1]), vtx(PO, J[u + 2]));
        if (r > 0.0002 && r < reach) hit = true;
      }
      if (hit) break;
    }
    if (hit) under++;
  }
  return { n, under };
}

test("human.html's pirate (the bench's man): the bandana covers his ICT head's crown snugly, its knot at the back of his head; the baldric over the waistcoat; the gold hoop drawn; his scalp's hair hidden", async () => {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  f.setOutfit(dressFor('pirate', 7));
  // (as human.html makes its one figure: the bench's man, not a person by his seed)
  f.setLooks({ person: false, skin: 'light', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
  f.weapon = 'none';
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  const it = f.cloth.items.find((x) => x.g.t === 'bandana');
  const D = it.mesh.geometry.userData.drape;
  assert.ok(D?.fit?.hugged > 40, `fitted down onto his head (garments.json headCloth.hug): ${D?.fit?.hugged}`);
  const R = (f.ictHead?.rest ?? f.ictNear).geometry, se = skinEndOf(ictHeadReady());
  const HP = R.getAttribute('position').array, HN = R.getAttribute('normal');
  const crowns = it.g.panels.map((p, i) => (p.n.startsWith('crown') ? i : -1)).filter((i) => i >= 0), ki = it.g.panels.findIndex((p) => p.n === 'knot');
  // (1) his crown covered: every vertex of his ICT head's skin above the eyes' line by 7 cm and behind his hairline (head
  // frame z under 3 cm) has the bandana's crown over it along its way out, within 3 cm
  let top = 0, bare = 0;
  const bareAt = [];
  for (let k = 0; k < se; k++) {
    const h = vtx(HP, k), L = local(h);
    if (L[1] < 0.07 || L[2] >= 0.03) continue;
    top++;
    const d = [HN.getX(k), HN.getY(k), HN.getZ(k)];
    let hit = false;
    for (let t = 0; t < D.idx.length && !hit; t += 3) {
      if (!crowns.includes(D.panel[D.idx[t]])) continue;
      const r = rayTri(h, d, vtx(D.pos, D.idx[t]), vtx(D.pos, D.idx[t + 1]), vtx(D.pos, D.idx[t + 2]));
      if (r > -0.002 && r < 0.03) hit = true;
    }
    if (!hit) (bare++, bareAt.length < 4 && bareAt.push(L.map((x) => x.toFixed(3)).join(',')));
  }
  assert.ok(top > 200, `his crown's vertices: ${top}`);
  assert.equal(bare, 0, `his crown bare at ${bare} of ${top}: ${bareAt.join(' | ')}`);
  // (2) snug, as a head scarf: its crown at its own offset off his skin (none in him; 90 % within 8 mm; none past 15 mm)
  const sd = [];
  for (let v = 0; v < D.n; v++) {
    if (!crowns.includes(D.panel[v])) continue;
    const p = vtx(D.pos, v);
    let best = Infinity, bj = -1;
    for (let k = 0; k < se; k++) {
      const q = (HP[k * 3] - p[0]) ** 2 + (HP[k * 3 + 1] - p[1]) ** 2 + (HP[k * 3 + 2] - p[2]) ** 2;
      if (q < best) (best = q), (bj = k);
    }
    sd.push((p[0] - HP[bj * 3]) * HN.getX(bj) + (p[1] - HP[bj * 3 + 1]) * HN.getY(bj) + (p[2] - HP[bj * 3 + 2]) * HN.getZ(bj));
  }
  sd.sort((a, b) => a - b);
  assert.ok(sd[0] > 0.001, `none of it in his head: ${sd[0]}`);
  assert.ok(sd[Math.floor(sd.length * 0.9)] < 0.008, `snug: 90 % within 8 mm (${sd[Math.floor(sd.length * 0.9)]})`);
  assert.ok(sd[sd.length - 1] < 0.015, `nowhere tented: ${sd[sd.length - 1]}`);
  // (3) the knot on the back of his head (its top within 2 cm of his skin, behind it), its tails hanging behind his neck
  const K = [];
  for (let v = 0; v < D.n; v++) if (D.panel[v] === ki && D.pin[v]) K.push(vtx(D.pos, v));
  assert.ok(K.length >= 3, `the knot's top: ${K.length}`);
  for (const p of K) {
    let best = Infinity;
    for (let k = 0; k < se; k++) best = Math.min(best, (HP[k * 3] - p[0]) ** 2 + (HP[k * 3 + 1] - p[1]) ** 2 + (HP[k * 3 + 2] - p[2]) ** 2);
    assert.ok(Math.sqrt(best) < 0.02 && local(p)[2] < -0.07, `the knot on the back of his head: ${Math.sqrt(best).toFixed(3)} m off, ${local(p).map((x) => x.toFixed(3))}`);
  }
  // (4) drawn: near and bare, it shows (live or baked), and his scalp's hair (cards, clump, strands, his face's shells) does not
  assert.ok(it.mesh.visible || it.liveMesh?.visible, 'the bandana drawn');
  assert.equal(f.cloth.hidesHair, true);
  const H = f.hair;
  for (const m of [H.cards, H.clump, H.scalpStrands, ...(H.shells ?? []).filter((x) => x !== H.beardIct && !H.body)]) if (m) assert.equal(m.visible, false, `${m.userData?.hair ?? m.name} hidden under it`);
  const fake = { hair: { shells: [{ visible: true }, { visible: true }], body: true, beardIct: null } };
  fake.hair.beardIct = fake.hair.shells[1];
  clothHair(fake);
  assert.deepEqual(fake.hair.shells.map((m) => m.visible), [false, true], 'his face\'s shells hidden, his beard\'s kept');
  // (5) the baldric over the waistcoat, the shirt and the sash where it crosses his chest and his back, posed as drawn:
  // no face of it with theirs over it along its way out
  const of2 = (t) => f.cloth.items.find((x) => x.g.t === t);
  const B = of2('baldric'), U = ['waistcoat', 'shirt', 'sash'].map(of2);
  assert.ok(B && B.mesh.visible, 'the baldric drawn');
  const trunk = (o) => o[1] > 1.05 && o[1] < 1.42;
  const bind = facesUnder(B.D, B.D.pos, U.map((x) => [x.D, x.D.pos]), trunk);
  const posed = facesUnder(B.D, f.cloth.skinNow(B).slice(), U.map((x) => [x.D, f.cloth.skinNow(x).slice()]), (o) => o[1] > 1.0 && o[1] < 1.45);
  assert.ok(bind.n > 60, `its faces over his chest and back: ${bind.n}`);
  assert.equal(bind.under, 0, `the baldric under what he wears under it at ${bind.under} of ${bind.n} faces`);
  assert.ok(posed.under <= Math.ceil(posed.n * 0.02), `posed, the baldric under at ${posed.under} of ${posed.n} faces`);
  // (6) the gold hoop: in his drawn jewellery at the close rung, its piece at his left lobe and every parent of it shown (the
  // head's frame had been hidden with the boom mic: no radio, no hoop)
  assert.equal(f.jewelList()[0], 'ear-hoop-large@lobeL');
  assert.ok(f.jewels?.visible, 'his jewellery drawn at the close rung');
  const hoop = f.jewels.userData.parts.find((m) => m.userData.point === 'lobeL');
  assert.ok(hoop, 'a piece at his left lobe');
  for (let o = hoop; o; o = o.parent) assert.ok(o.visible, `${o.name || o.type} shown (the hoop under it)`);
  assert.equal(f.parts.mic.visible, false, 'no boom mic without a radio');
  assert.notEqual(f.parts.mic, f.headFrame, 'the mic a group of its own in the head\'s frame');
});

// FEAT-361 (WP-PIRATEKIT3, round 448): the lead's front shot of human.html?quality=high&head=ict&dist=1.2&outfit=pirate:
// the bandana sat too far back (a red band over the top of his crown, his forehead and the front half of his crown bare)
// and the baldric did not show on his chest. The bandana's front hem now low on his forehead, above his brows; the
// baldric over the waistcoat posed (the page's guard and hands at rest) and with the soft skin under them moving.

/** A ray's first hit (t, 0 < t < reach) on any face of the meshes (each [D, P]), or -1. */
function firstHit(o, d, meshes, reach) {
  let best = -1;
  for (const [O, PO] of meshes)
    for (let u = 0; u < O.idx.length; u += 3) {
      const r = rayTri(o, d, vtx(PO, O.idx[u]), vtx(PO, O.idx[u + 1]), vtx(PO, O.idx[u + 2]));
      if (r > 0.0002 && r < reach && (best < 0 || r < best)) best = r;
    }
  return best;
}

test("human.html's pirate from the front: the bandana's front hem low on his forehead (just above his brows, his forehead covered); the baldric's chest in front of the waistcoat, posed", async () => {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  f.setOutfit(dressFor('pirate', 7));
  f.setLooks({ person: false, skin: 'light', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
  // (the page's hands with no &hands: unarmed, a boxer's guard, the fists before his chest)
  f.weapon = 'fists';
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  // (1) the bandana: its crown panels' lowest point over the middle of his forehead within 1 to 4 cm over his brows'
  // landmarks (it had been 5 cm, its front at his crown's top); none of it down on his brows; his forehead above that
  // covered (each of his ICT head's skin vertices over it has the bandana along its way out)
  const it = f.cloth.items.find((x) => x.g.t === 'bandana'), D = it.mesh.geometry.userData.drape;
  const R = (f.ictHead?.rest ?? f.ictNear).geometry, se = skinEndOf(ictHeadReady());
  const HP = R.getAttribute('position').array, HN = R.getAttribute('normal');
  const LM = ictHeadReady().landmarks ?? ICT_LANDMARKS;
  const brows = [LM.browL, LM.browR].map((k) => local(vtx(HP, k)));
  const browY = (brows[0][1] + brows[1][1]) / 2, browZ = Math.min(brows[0][2], brows[1][2]);
  const crowns = it.g.panels.map((p, i) => (p.n.startsWith('crown') ? i : -1)).filter((i) => i >= 0);
  const C = [];
  for (let v = 0; v < D.n; v++) if (crowns.includes(D.panel[v])) C.push(local(vtx(D.pos, v)));
  const front = C.filter((p) => p[2] > browZ - 0.04);
  const mid = front.filter((p) => Math.abs(p[0]) < 0.015);
  assert.ok(mid.length >= 2, `its front over the middle of his forehead: ${mid.length}`);
  const hem = Math.min(...mid.map((p) => p[1])) - browY;
  assert.ok(hem > 0.01 && hem < 0.04, `its front hem ${(hem * 100).toFixed(1)} cm over his brows' line (1 to 4)`);
  const low = Math.min(...front.filter((p) => Math.abs(p[0]) < 0.05).map((p) => p[1])) - browY;
  assert.ok(low > 0.008, `his brows clear of it: its lowest over them ${(low * 100).toFixed(1)} cm over their line`);
  let fore = 0, bare = 0;
  for (let k = 0; k < se; k++) {
    const L = local(vtx(HP, k));
    if (Math.abs(L[0]) > 0.03 || L[2] < 0.03 || L[1] < browY + hem + 0.012) continue;
    fore++;
    const h = vtx(HP, k), d = [HN.getX(k), HN.getY(k), HN.getZ(k)];
    let hit = false;
    for (let t = 0; t < D.idx.length && !hit; t += 3) {
      if (!crowns.includes(D.panel[D.idx[t]])) continue;
      const r = rayTri(h, d, vtx(D.pos, D.idx[t]), vtx(D.pos, D.idx[t + 1]), vtx(D.pos, D.idx[t + 2]));
      if (r > -0.002 && r < 0.03) hit = true;
    }
    if (!hit) bare++;
  }
  assert.ok(fore > 30, `his forehead's vertices over its hem: ${fore}`);
  assert.equal(bare, 0, `his forehead bare over its hem at ${bare} of ${fore}`);
  // (2) the baldric across his chest, posed: in the page's guard and with his hands at rest, each of its front's faces
  // over his chest has no face of the waistcoat, the shirt or the sash over it before him (within 3 cm: his sleeve in his
  // guard is further out, before it), and most lie
  // on the waistcoat (it behind them within 3 cm)
  const of2 = (t) => f.cloth.items.find((x) => x.g.t === t);
  const B = of2('baldric'), fi = B.g.panels.findIndex((p) => p.n === 'front');
  const check = (pose) => {
    const PB = f.cloth.skinNow(B).slice();
    const U = ['waistcoat', 'shirt', 'sash'].map((t) => [of2(t).D, f.cloth.skinNow(of2(t)).slice()]);
    let n = 0, hidden = 0, onIt = 0;
    for (let t = 0; t < B.D.idx.length; t += 3) {
      if (B.D.panel[B.D.idx[t]] !== fi) continue;
      const a = vtx(PB, B.D.idx[t]), b = vtx(PB, B.D.idx[t + 1]), c = vtx(PB, B.D.idx[t + 2]);
      const o = [0, 1, 2].map((q) => (a[q] + b[q] + c[q]) / 3);
      if (o[1] < 1.15 || o[1] > 1.45 || o[2] < 0.03) continue;
      n++;
      if (firstHit(o, [0, 0, 1], U, 0.03) > 0) hidden++;
      if (firstHit(o, [0, 0, -1], U.slice(0, 1), 0.03) > 0) onIt++;
    }
    assert.ok(n > 40, `${pose}: its faces over his chest ${n}`);
    assert.equal(hidden, 0, `${pose}: the baldric behind what he wears under it at ${hidden} of ${n} faces over his chest`);
    assert.ok(onIt > n * 0.8, `${pose}: on the waistcoat at ${onIt} of ${n}`);
  };
  check('guard');
  f.weapon = 'none';
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 10);
  check('hands at rest');
  // (3) with the soft skin under them moving (operator/jiggleShader.js CLOTH_SOFT_VERT, done here on the CPU in the bind
  // pose): the band's press at its most and every lump swung 5 cm forward, the baldric still over the waistcoat on his
  // chest and at his waist (fitted snug at its own thickness, it had followed them half as much and the waistcoat came
  // through it; sim/clothDrape.js followOver)
  const band = f.cloth.band;
  assert.ok(band, 'his band (the trousers\' top)');
  const P = [band.c, band.h, SOFT_SKIN.band.max, SOFT_SKIN.band.max * SOFT_SKIN.band.bulge, 0, 0, 0, 0], J = [0, 0, 0.05];
  const soft = (I) => {
    const A = I.mesh.geometry.attributes, out = Float32Array.from(I.D.pos), F = I.mat.userData.cloth.uFol.value;
    for (let i = 0; i < I.D.n; i++) {
      const nr = [A.normal.array[i * 3], A.normal.array[i * 3 + 1], A.normal.array[i * 3 + 2]];
      const w = A.aJig.array[i * 4] + A.aJig.array[i * 4 + 2];
      let sj = J.map((x) => x * w);
      const sn = sj[0] * nr[0] + sj[1] * nr[1] + sj[2] * nr[2];
      sj = sj.map((x, q) => (x - nr[q] * sn) * F.x + nr[q] * (sn > 0 ? sn * F.z : sn * F.x));
      const pr = bandProfile(A.aBind.array[i * 3 + 1], P) * A.aPr.array[i * 3] * F.y;
      for (let q = 0; q < 3; q++) out[i * 3 + q] += sj[q] + nr[q] * pr;
    }
    return out;
  };
  const moved = facesUnder(B.D, soft(B), ['waistcoat', 'shirt', 'sash'].map((t) => [of2(t).D, soft(of2(t))]), (o) => o[1] > 1.0 && o[1] < 1.45 && o[2] > 0.03);
  assert.ok(moved.n > 60, `its faces over his front: ${moved.n}`);
  assert.equal(moved.under, 0, `the soft skin moving, the baldric under what he wears under it at ${moved.under} of ${moved.n} faces`);
});

test('followOver: a garment follows the soft skin at least as much as the cloth fitted under it', () => {
  const R = { reach: 0.05, over: 0.03 };
  // (alone: 1 at its offset, fading to 0 past it over reach)
  const own = followOver([], new Float32Array(9), 3, Float32Array.from([0.005, 0.03, 0.2]), 0.005, R);
  assert.equal(own[0], 1);
  assert.ok(own[1] > 0 && own[1] < 1 && own[2] === 0, `${[...own]}`);
  // (over a cloth under it that follows 0.9 a centimetre under it: 0.9; one far from it keeps its own)
  const under = { n: 1, pos: Float32Array.from([0, 1, 0.1]), fol: Float32Array.from([0.9]) };
  const over = followOver([under], Float32Array.from([0, 1, 0.11, 0, 1, 0.5]), 2, Float32Array.from([0.04, 0.06]), 0.005, R);
  assert.ok(Math.abs(over[0] - 0.9) < 1e-6 && over[1] === 0, `${[...over]}`);
  assert.deepEqual([...followOver([under], Float32Array.from([0, 1, 0.11]), 1, Float32Array.from([0.04]), 0.005, { ...R, over: 0 })], [...followOver([], Float32Array.from([0, 1, 0.11]), 1, Float32Array.from([0.04]), 0.005, R)], 'over 0: its own follow');
});
