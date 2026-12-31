// FEAT-409 (WP-FASTEN, round 371): garment fastenings and pockets as part of the cloth pattern: a zip, buttons, snaps and a
// hood's drawstring cut into the pattern (the front in two halves, its closure sewn where shut, parted where open), pockets
// that are pockets (a patch sewn on three sides and stood over the cloth, a flap with its button, a welt), saved in the
// look's fields; the teeth, slider, buttons, holes and lips drawn on the drape by the rung (operator/clothFasten.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CLOTH_TEMPLATES, templateGarment, normalizeCloth, normalizeGarment, encodeCloth, decodeCloth, refasten, sewn, garmentKey, fastenState } from '../src/sim/clothPattern.js';
import { FASTEN, fastenItems, pocketReach, openOf, splitAtCentre, buttonVs, bulgeOf } from '../src/sim/clothFasten.js';
import { drapeGarment, drapeCloth } from '../src/sim/clothDrape.js';
import { fastenRung, fastenHardware, fastenGeometry, fastenFrame, fastenClear, pocketPlaces, locate, hasFasten } from '../src/operator/clothFasten.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const names = (g) => g.panels.map((p) => p.n);
const count = (items, k) => items.filter((x) => x.k === k).length;

test('a template asked for no fastening is cut as it always was (its key, its panels)', () => {
  for (const t of ['tshirt', 'shirt', 'jacket', 'coat', 'smock', 'waistcoat', 'trousers', 'cargo', 'breeches', 'hood']) {
    const g = templateGarment(t);
    assert.equal(g.fasten, undefined, t);
    assert.ok(!g.panels.some((p) => p.half || p.lift), `${t}: no half, no pocket stood out`);
    assert.ok(!g.panels.some((p) => p.e.includes('fz') || p.e.includes('fo')), `${t}: no closure`);
  }
  // (the cargo trousers' two pinned side panels, as before)
  assert.deepEqual(names(templateGarment('cargo')).filter((n) => /^pocket/.test(n)), ['pocketL', 'pocketR']);
  // (a fastening its template has not: none)
  assert.equal(templateGarment('tshirt', { fasten: 'zip' }).fasten, undefined);
  assert.equal(templateGarment('shirt', { fasten: 'zip' }).fasten, undefined);
  assert.equal(templateGarment('dress', { pockets: 'patch' }).pockets, undefined);
});

test('a zip: the front in two halves placed as the whole, sewn up its shut part, its open part from the top down not sewn', () => {
  const shut = templateGarment('jacket', { fasten: 'zip' });
  assert.equal(shut.fasten, 'zip');
  assert.equal(shut.open, undefined, 'shut: no open kept');
  const L = shut.panels.find((p) => p.n === 'frontL'), R = shut.panels.find((p) => p.n === 'frontR');
  assert.ok(L && R && L.half === 1 && R.half === 1, 'two halves');
  assert.ok(!names(shut).includes('front'));
  assert.ok(L.e.includes('fz') && !L.e.includes('fo'), 'shut all the way');
  // the halves' own edges: each side its shoulder, armhole and side seam, both a piece of the neck and the hem
  for (const e of ['shL', 'ahL', 'sideL', 'neck', 'hem']) assert.ok(L.e.includes(e), 'left ' + e);
  for (const e of ['shR', 'ahR', 'sideR', 'neck', 'hem']) assert.ok(R.e.includes(e), 'right ' + e);
  assert.ok(L.pts.every((q) => q[0] >= -1e-9) && R.pts.every((q) => q[0] <= 1e-9), 'each on its side of the middle');
  // sewn to each other along the closure, to the back, the sleeves and the collar's halves
  const sw = (a, ea, b, eb) => shut.seams.some(([x, ex, y, ey]) => (names(shut)[x] === a && shut.panels[x].e[ex] === ea && names(shut)[y] === b && shut.panels[y].e[ey] === eb) || (names(shut)[y] === a && shut.panels[y].e[ey] === ea && names(shut)[x] === b && shut.panels[x].e[ex] === eb));
  assert.ok(sw('frontL', 'fz', 'frontR', 'fz'), 'the closure sewn where shut');
  assert.ok(sw('frontL', 'shL', 'back', 'shL') && sw('frontR', 'sideR', 'back', 'sideR'));
  assert.ok(sw('sleeveL', 'capF', 'frontL', 'ahL') && sw('sleeveR', 'capF', 'frontR', 'ahR'));
  assert.ok(sw('collarFL', 'bottom', 'frontL', 'neck') && sw('collarFR', 'bottom', 'frontR', 'neck'));
  assert.ok(sewn(shut));
  // half open: its top part open (fo), not sewn; the bottom shut
  const half = templateGarment('jacket', { fasten: 'zip', open: 0.5 });
  assert.equal(half.open, 0.5);
  const HL = half.panels.find((p) => p.n === 'frontL');
  assert.ok(HL.e.includes('fz') && HL.e.includes('fo'));
  assert.ok(sewn(half), 'its open part an opening');
  assert.ok(!half.seams.some(([a, ea]) => half.panels[a].e[ea] === 'fo'), 'the open part not sewn');
  // parted: the top crossing cut back from the middle, the open part's bottom at the middle
  const top = HL.pts[HL.e.indexOf('neck')];
  assert.ok(top[0] > 0.01, `cut back at the top: ${top[0]}`);
  // all open: no closure sewn, the hem parted too
  const open = templateGarment('jacket', { fasten: 'zip', open: 1 });
  assert.ok(!open.seams.some(([a, ea]) => open.panels[a].e[ea] === 'fz'));
  const OL = open.panels.find((p) => p.n === 'frontL');
  assert.ok(OL.pts[OL.e.indexOf('fo')][0] >= FASTEN.split.part.hem - 1e-3, 'parted at the hem');
  // the collar's front parted with it where the top is open
  assert.ok(half.panels.find((p) => p.n === 'collarFL').e.includes('fo'));
  assert.ok(shut.panels.find((p) => p.n === 'collarFL').e.includes('fz'));
  // a zip's open rounded to its step; different opens, different drapes
  assert.equal(openOf(CLOTH_TEMPLATES.jacket, 'zip', 0.52), 0.5);
  assert.notEqual(garmentKey(shut), garmentKey(half));
});

test('buttons: open by whole buttons from the top; the shirt parting between its holes; snaps alike', () => {
  const T = CLOTH_TEMPLATES.shirt;
  assert.equal(openOf(T, 'buttons', 0.3), Math.round((2 / 7) * 1000) / 1000);
  const g = templateGarment('shirt', { fasten: 'buttons', open: 0.3 });
  const items = fastenItems(g, T);
  assert.equal(count(items, 'button'), T.fastens.count, 'every button drawn');
  assert.equal(count(items, 'hole'), 2, 'two undone: their holes show');
  // the undone ones on the right half in from its edge, the done ones on the seam
  const R = names(g).indexOf('frontR'), L = names(g).indexOf('frontL');
  const undone = items.filter((x) => x.k === 'button' && x.open);
  assert.equal(undone.length, 2);
  assert.ok(undone.every((x) => x.p === R && x.u < -FASTEN.buttons.inset * 0.5), 'on the right half, in from its edge');
  assert.ok(items.filter((x) => x.k === 'hole').every((x) => x.p === L && x.u > 0), 'the holes on the left half');
  assert.ok(items.filter((x) => x.k === 'button' && !x.open).every((x) => x.p === L && Math.abs(x.u) < 1e-6), 'done: on the seam');
  // the opening ends between the second and third buttons
  const B = buttonVs(T, 0.07, 0.72);
  const fo = g.panels[L].pts[g.panels[L].e.indexOf('fo')];
  assert.ok(fo[1] > B[1] && fo[1] < B[2], `opened to between the 2nd and 3rd: ${fo[1]}`);
  // snaps: their sockets where open
  const s = templateGarment('shirt', { fasten: 'snaps', open: 1 });
  const si = fastenItems(s, T);
  assert.equal(count(si, 'snap'), T.fastens.count);
  assert.equal(count(si, 'socket'), T.fastens.count);
  // no buttons on its collar
  assert.ok(!items.some((x) => /^collar/.test(g.panels[x.p].n)));
});

test('a zip\'s teeth interleaved where shut, each side its own where open; its slider where they meet', () => {
  const T = CLOTH_TEMPLATES.jacket, Z = FASTEN.zip;
  const g = templateGarment('jacket', { fasten: 'zip', open: 0.5 });
  const items = fastenItems(g, T);
  const L = names(g).indexOf('frontL'), R = names(g).indexOf('frontR');
  const teeth = items.filter((x) => x.k === 'tooth');
  assert.ok(teeth.length > 100, `${teeth.length} teeth`);
  const shutT = teeth.filter((x) => !x.open && x.p === L);
  assert.ok(shutT.some((x) => x.side > 0) && shutT.some((x) => x.side < 0), 'both sides\' teeth down the shut part');
  assert.ok(teeth.some((x) => x.open && x.p === L) && teeth.some((x) => x.open && x.p === R), 'each side\'s own up the open part');
  const sl = items.filter((x) => x.k === 'slider');
  assert.equal(sl.length, 1, 'one slider');
  const fz = g.panels[L].pts[g.panels[L].e.indexOf('fo')];
  assert.ok(Math.abs(sl[0].v - fz[1]) < 1e-6, 'where the shut part ends');
  assert.ok(count(items, 'strip') >= 2, 'its tapes');
  // all shut: the slider at the top; all open: at the bottom of the right side
  const s0 = fastenItems(templateGarment('jacket', { fasten: 'zip' }), T).find((x) => x.k === 'slider');
  assert.ok(s0.v < 0.2, 'shut: at the top');
  const s1 = fastenItems(templateGarment('jacket', { fasten: 'zip', open: 1 }), T).find((x) => x.k === 'slider');
  assert.ok(s1.v > 0.6, 'open: at the bottom');
  // its pitch: about one tooth a side every pitch
  const len = 0.74 - 0.1;
  assert.ok(Math.abs(shutT.length - (len * 0.5 * 2) / Z.pitch) < 30, `${shutT.length}`);
});

test('the trousers\' fly: the centre front\'s top a closure of its own; the hood\'s drawstring', () => {
  const g = templateGarment('trousers', { fasten: 'zip', open: 1 });
  const L = g.panels.find((p) => p.n === 'frontL');
  assert.ok(L.e.includes('cf') && L.e.includes('fo') && !L.e.includes('fz'));
  assert.ok(sewn(g));
  const s = templateGarment('trousers', { fasten: 'zip' });
  assert.ok(s.seams.some(([a, ea, b, eb]) => s.panels[a].e[ea] === 'fz' && s.panels[b].e[eb] === 'fz'), 'the fly sewn shut');
  assert.ok(s.seams.some(([a, ea, b, eb]) => s.panels[a].e[ea] === 'cf' && s.panels[b].e[eb] === 'cf'), 'the crotch as it was');
  assert.ok(fastenItems(s, CLOTH_TEMPLATES.trousers).filter((x) => x.k === 'tooth').length > 20);
  const b = templateGarment('breeches', { fasten: 'buttons' });
  assert.equal(count(fastenItems(b, CLOTH_TEMPLATES.breeches), 'button'), CLOTH_TEMPLATES.breeches.fastens.count);
  const h = templateGarment('hood', { fasten: 'drawstring', open: 1 });
  assert.equal(h.open, undefined, 'a drawstring has no open');
  assert.equal(count(fastenItems(h, CLOTH_TEMPLATES.hood), 'cord'), 2, 'its two ends');
});

test('pockets: a patch sewn on three sides and stood out, a flap with its button, a welt; the hand\'s reach', () => {
  const P = FASTEN.pocket;
  const pt = templateGarment('shirt', { pockets: 'patch' });
  const pk = pt.panels.find((p) => p.n === 'pk0');
  assert.ok(pk, 'its chest pocket a panel');
  assert.equal(pk.lift, P.lift, 'stood over the cloth under it');
  assert.deepEqual(pk.pin.map((i) => pk.e[i]).sort(), ['bottom', 'l', 'r'], 'sewn on three sides');
  assert.ok(pk.e.includes('opening'), 'its top open');
  assert.ok(sewn(pt));
  const reach = pocketReach(pt, CLOTH_TEMPLATES.shirt);
  assert.equal(reach.length, 1);
  assert.ok(reach[0].depth >= P.reach * 0.9 - 1e-9, 'a hand goes in');
  // the cargo's: its old side panels for pockets with flaps, each with its button
  const c = templateGarment('cargo', { pockets: 'flap' });
  assert.ok(!names(c).some((n) => /^pocket/.test(n)), 'the old pinned panels gone');
  const n = CLOTH_TEMPLATES.cargo.pockets.length;
  assert.equal(names(c).filter((x) => /^pk\d/.test(x)).length, n);
  assert.equal(names(c).filter((x) => /^pf\d/.test(x)).length, n);
  assert.ok(c.panels.filter((p) => /^pf/.test(p.n)).every((p) => p.lift > P.lift && p.pin.map((i) => p.e[i]).join() === 'top'), 'a flap over its pocket, sewn along its top');
  assert.equal(count(fastenItems(c, CLOTH_TEMPLATES.cargo), 'button'), n, 'a button on each flap');
  // welts: no panel, their lips
  const w = templateGarment('trousers', { pockets: 'welt' });
  assert.ok(!names(w).some((x) => /^pk/.test(x)));
  assert.equal(count(fastenItems(w, CLOTH_TEMPLATES.trousers), 'welt'), 2);
  assert.equal(pocketReach(w, CLOTH_TEMPLATES.trousers).length, 2);
  // none: the cargo's side panels taken off too
  assert.ok(!names(templateGarment('cargo', { pockets: 'none' })).some((x) => /^(pocket|pk)/.test(x)));
  // a pocket on a front cut for its zip: on its half
  const j = templateGarment('jacket', { fasten: 'zip', pockets: 'patch' });
  assert.equal(names(j).filter((x) => /^pk/.test(x)).length, 2);
});

test('saved the one way: its fields in the look, the pattern left out where its template\'s cut for them; edited by hand kept', () => {
  const c = { g: [templateGarment('jacket', { fasten: 'zip', open: 0.4, pockets: 'flap' }), templateGarment('shirt', { fasten: 'buttons', open: 0.3 }), templateGarment('trousers', { fasten: 'zip', pockets: 'welt' }), templateGarment('hood', { fasten: 'drawstring' })] };
  const e = encodeCloth(c);
  assert.equal(e.g[0].fasten, 'zip');
  assert.equal(e.g[0].open, 0.4);
  assert.equal(e.g[0].pockets, 'flap');
  assert.equal(e.g[0].p, undefined, 'its panels its template\'s for them: left out');
  assert.ok(JSON.stringify(e).length < 1500, `${JSON.stringify(e).length} chars`);
  assert.deepEqual(normalizeCloth(decodeCloth(JSON.stringify(e))), normalizeCloth(c));
  // an outfit's or the assistant's fields (no panels): the pattern cut for them
  const n = normalizeCloth({ g: [{ t: 'jacket', fasten: 'zip', open: 1 }] });
  assert.ok(n.g[0].panels.find((p) => p.n === 'frontL').e.includes('fo'));
  // refasten: its template's pattern cut again; a pattern edited by hand kept as it is
  let g = templateGarment('jacket', { fasten: 'zip' });
  g = refasten(g, { open: 1 });
  assert.equal(g.open, 1);
  assert.ok(g.panels.find((p) => p.n === 'frontL').e.includes('fo'));
  g = refasten(g, { fasten: 'none' });
  assert.equal(g.fasten, undefined);
  assert.ok(names(g).includes('front'), 'whole again');
  const own = templateGarment('jacket', { fasten: 'zip' });
  own.panels[0].pts[3][0] += 0.02;
  const kept = refasten(own, { open: 0.5 });
  assert.equal(kept.panels[0].pts[3][0], normalizeGarment(own).panels[0].pts[3][0], 'its own pattern kept');
  assert.equal(kept.open, 0.5);
  assert.deepEqual(fastenState(CLOTH_TEMPLATES.jacket, { fasten: 'zip', open: 0 }), { fasten: 'zip', open: undefined, pockets: undefined });
});

test('the split\'s geometry: a curve cut at the middle keeps its shape (de Casteljau), its bulge read back', () => {
  const p = { n: 'x', part: 'torso', at: 0, y: 0, pts: [[-0.1, 0, 0.3], [0.1, 0, 0], [0.1, 0.5, 0], [-0.1, 0.5, 0]], e: ['neck', 'sideL', 'hem', 'sideR'], pin: [] };
  const [L, R] = splitAtCentre(p, {});
  assert.equal(L.n, 'xL');
  assert.equal(R.n, 'xR');
  // the neck's lowest point (its middle, 0.3 × 2 × 0.2 × ½ = 0.06 down) is where the halves meet
  assert.ok(Math.abs(L.pts[0][1] - 0.06) < 1e-3, `${L.pts[0][1]}`);
  assert.ok(L.e.includes('fz') && R.e.includes('fz'));
  assert.equal(bulgeOf([0, 0], [0.5, 0.25], [1, 0]), 0.125);
});

test('draped: the halves shut where the whole was; open, they part; a pocket over its cloth', () => {
  const whole = drapeGarment(templateGarment('jacket'));
  const at = (D, pi, v, side) => {
    let best = null;
    for (let i = 0; i < D.n; i++) {
      if (D.panel[i] !== pi || Math.abs(D.uv[i * 2 + 1] - v) > 0.015) continue;
      const u = side * D.uv[i * 2];
      if (u < -1e-4) continue;
      if (!best || u < best[0]) best = [u, i];
    }
    return best && [D.pos[best[1] * 3], D.pos[best[1] * 3 + 1], D.pos[best[1] * 3 + 2]];
  };
  const zW = at(whole, 0, 0.3, 1)[2];
  const gs = templateGarment('jacket', { fasten: 'zip' });
  const S = drapeGarment(gs);
  const Li = names(gs).indexOf('frontL'), Ri = names(gs).indexOf('frontR');
  const a = at(S, Li, 0.3, 1), b = at(S, Ri, 0.3, -1);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.006, 'shut: the halves meet');
  assert.ok(Math.abs(a[2] - zW) < 0.008, `where the whole was (${a[2]} / ${zW})`);
  const go = templateGarment('jacket', { fasten: 'zip', open: 1 });
  const O = drapeGarment(go);
  const c = at(O, names(go).indexOf('frontL'), 0.3, 1), d = at(O, names(go).indexOf('frontR'), 0.3, -1);
  assert.ok(Math.hypot(c[0] - d[0], c[2] - d[2]) > 0.05, `open: parted ${Math.hypot(c[0] - d[0], c[2] - d[2])}`);
  assert.ok(O.stats.seamGap < 0.01, 'its seams still shut');
  // a patch pocket stood over the cloth under it
  const gp = templateGarment('shirt', { pockets: 'patch' });
  const P = drapeGarment(gp);
  const pi = names(gp).indexOf('pk0');
  let dp = 0, np = 0, df = 0, nf = 0;
  for (let i = 0; i < P.n; i++) {
    if (P.panel[i] === pi) (dp += P.depth[i]), np++;
    else if (P.panel[i] === 0 && P.uv[i * 2 + 1] > 0.2 && P.uv[i * 2 + 1] < 0.3 && P.uv[i * 2] > 0.06 && P.uv[i * 2] < 0.14) (df += P.depth[i]), nf++;
  }
  assert.ok(np > 4 && nf > 0);
  assert.ok(dp / np > df / nf + FASTEN.pocket.lift * 0.5, `the pocket over the shirt: ${(dp / np).toFixed(4)} / ${(df / nf).toFixed(4)}`);
});

test('drawn on the drape: by the rung, wound outward, on the cloth, skinned as it; none past mid, nor under a tucked tail', () => {
  assert.equal(fastenRung('medium', 1), 'close');
  assert.equal(fastenRung('medium', 3), 'mid');
  assert.equal(fastenRung('medium', 20), null);
  assert.equal(fastenRung('low', FASTEN.rungs.close * 0.8), 'mid', 'a lower tier: the close rung nearer');
  assert.equal(fastenRung('ultra', 1, false), null, 'not his near meshes: none');
  const g = templateGarment('jacket', { fasten: 'zip', open: 0.5, pockets: 'welt' });
  const D = drapeGarment(g);
  const Hc = fastenHardware(D, g, 'close'), Hm = fastenHardware(D, g, 'mid');
  assert.ok(Hc && Hm);
  assert.ok(Hc.n > Hm.n * 5, `close ${Hc.n} verts, mid ${Hm.n}`);
  const geo = fastenGeometry(Hc, D, D.si, 1 + g.ease);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  let bad = 0;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * N[a] + cr[1] * N[a + 1] + cr[2] * N[a + 2] < 0) bad++;
  }
  assert.ok(bad <= I.length / 3 / 200, `${bad} faces wound in`);
  for (const x of P) assert.ok(Number.isFinite(x));
  // each piece within a couple of cm of the cloth it stands on
  for (const A of Hc.anchors) {
    const q = [0, 1, 2].map((k) => D.pos[A.a * 3 + k] * A.w0 + D.pos[A.b * 3 + k] * A.w1 + D.pos[A.c * 3 + k] * A.w2);
    assert.ok(Math.hypot(q[0] - D.pos[A.a * 3], q[1] - D.pos[A.a * 3 + 1], q[2] - D.pos[A.a * 3 + 2]) < 0.06);
  }
  const SW = geo.attributes.skinWeight.array;
  for (let i = 0; i < SW.length; i += 4) assert.ok(Math.abs(SW[i] + SW[i + 1] + SW[i + 2] + SW[i + 3] - 1) < 1e-4, 'its weights sum to one');
  assert.deepEqual(geo.groups.map((x) => x.materialIndex), [0, 1], 'the metal and the rest');
  assert.equal(fastenHardware(drapeGarment(templateGarment('jacket')), templateGarment('jacket'), 'close'), null, 'no fastening: nothing');
  // a tucked shirt's buttons under his waistband are not drawn
  const shirt = templateGarment('shirt', { fasten: 'buttons', tuck: 1 }), tr = templateGarment('trousers');
  const Ds = drapeCloth({ g: [tr, shirt] });
  const DS = Ds.find((x) => x?.t === 'shirt');
  const H = fastenHardware(DS, shirt, 'mid');
  assert.ok(H && H.anchors.length < CLOTH_TEMPLATES.shirt.fastens.count, `${H?.anchors.length} of the buttons above the waist`);
  assert.ok(H.anchors.length >= 3);
  // where a locate misses its panel
  assert.equal(locate(D, 99, 0, 0), null);
  // the pockets' openings: where a hand goes in
  const pc = pocketPlaces({ D, g });
  assert.equal(pc.length, 2);
  for (const p of pc) assert.ok(p.pos[2] > 0 && p.nrm[2] > 0.3, 'on his front, facing out');
});

test('each frame on his garments: skinned over the baked drape, placed on the live cloth, hidden far, taken off', () => {
  const g = templateGarment('shirt', { fasten: 'buttons', open: 0.3 });
  const D = drapeGarment(g);
  const bone = new THREE.Bone();
  bone.name = 'chest';
  const skel = new THREE.Skeleton([bone]);
  const person = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(D.nrm, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(D.n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(D.sw, 4));
  geo.setIndex(new THREE.BufferAttribute(D.idx, 1));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  person.add(mesh);
  mesh.bind(skel, new THREE.Matrix4());
  const it = { g, D, i: 0, mesh, liveMesh: null };
  const rig = { fig: { detail: true, skel }, on: true, items: [it] };
  fastenFrame(rig, 0.8, 'medium');
  const close = it.fasten.R.close.skinned;
  assert.ok(close?.visible && close.parent === person, 'close up: on his baked garment');
  assert.ok(close.isSkinnedMesh && close.skeleton === skel);
  // (WP-FASTEN round 507: the pieces cast shadows close and mid way, fastenings.json rungs.shadow)
  assert.equal(close.castShadow, true);
  fastenFrame(rig, 0.8, 'medium');
  assert.equal(it.fasten.R.close.skinned, close, 'the same next frame');
  fastenFrame(rig, 3, 'medium');
  assert.equal(close.visible, false, 'mid way: the close one hidden');
  assert.ok(it.fasten.R.mid.skinned.visible);
  assert.ok(it.fasten.R.mid.H.n < it.fasten.R.close.H.n);
  fastenFrame(rig, 30, 'medium');
  assert.ok(!close.visible && !it.fasten.R.mid.skinned.visible, 'far: none');
  // live: placed on the live cloth's own places each frame
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(D.pos, (x, i) => x + (i % 3 === 2 ? 0.05 : 0)), 3));
  lg.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(D.nrm), 3));
  const live = new THREE.Mesh(lg, new THREE.MeshBasicMaterial());
  person.add(live);
  it.liveMesh = live;
  mesh.visible = false;
  fastenFrame(rig, 0.8, 'medium');
  const L = it.fasten.R.close.live;
  assert.ok(L?.visible && !L.isSkinnedMesh && L.parent === person, 'on the live cloth');
  assert.equal(close.visible, false);
  const lp = L.geometry.attributes.position.array, sp = close.geometry.attributes.position.array;
  assert.ok(Math.abs(lp[2] - sp[2] - 0.05) < 1e-3, 'where the live cloth is');
  // (WP-CLOTHCOST) placed again only when the live cloth moved (its places' version), not every frame
  const ver = L.geometry.attributes.position.version;
  fastenFrame(rig, 0.8, 'medium');
  assert.equal(L.geometry.attributes.position.version, ver, 'the cloth still: not placed again');
  for (let i = 2; i < lg.attributes.position.array.length; i += 3) lg.attributes.position.array[i] += 0.01;
  lg.attributes.position.needsUpdate = true;
  fastenFrame(rig, 0.8, 'medium');
  assert.ok(L.geometry.attributes.position.version > ver && Math.abs(lp[2] - sp[2] - 0.06) < 1e-3, 'the cloth moved: placed again');
  // his far meshes, his clothes off
  rig.fig.detail = false;
  fastenFrame(rig, 0.8, 'medium');
  assert.equal(L.visible, false);
  fastenClear(rig);
  assert.equal(it.fasten, null);
  assert.equal(close.parent, null);
  assert.equal(L.parent, null);
  // (WP-CLOTHCOST) a garment without fastenings or pockets: no fastening work a frame, nothing made
  const plainG = templateGarment('tshirt');
  assert.equal(hasFasten(plainG), false);
  assert.equal(hasFasten(g), true);
  const it2 = { g: plainG, D: drapeGarment(plainG), i: 0, mesh, liveMesh: null };
  mesh.visible = true;
  fastenFrame({ fig: { detail: true, skel }, on: true, items: [it2] }, 0.8, 'medium');
  assert.equal(it2.fasten, undefined, 'none on a plain T-shirt');
});

test('in the Rig\'s Cloth tab, the assistant, the outfits\' files and the rules', async () => {
  const { clothTab } = await import('../src/rig/clothPanel.js');
  let saved = null;
  const tab = clothTab({ stored: () => null, save: (c) => (saved = c) });
  tab.api.add('jacket');
  tab.api.fasten({ fasten: 'zip', open: 0.5 });
  tab.api.fasten({ pockets: 'flap' });
  tab.close();
  const C = normalizeCloth(saved ?? tab.api.cloth());
  assert.equal(C.g[0].fasten, 'zip');
  assert.equal(C.g[0].open, 0.5);
  assert.equal(C.g[0].pockets, 'flap');
  assert.ok(C.g[0].panels.some((p) => p.n === 'pf0'));
  tab.api.fasten({ fasten: null });
  assert.equal(tab.api.cloth().g[0].fasten, undefined);
  assert.equal(tab.api.cloth().g[0].open, undefined);
  // the assistant's dressAgent takes them
  assert.match(read('src/editor/assistantTools.js'), /fasten: str\('Fastening/);
  assert.match(read('src/editor/assistantStudio.js'), /fasten: g\.fasten/);
  // the outfits: the police shirt buttoned with its pocket, the rioter's zip half open (the pirate's tucked shirt kept
  // without: cut in two halves it moved his trousers under his sash, test/kitFix.test.js)
  const { outfitDress } = await import('../src/people/kit/outfits.js');
  const pol = normalizeCloth(outfitDress({ id: 'police' }).cloth).g.find((x) => x.t === 'shirt');
  assert.equal(pol.fasten, 'buttons');
  assert.equal(pol.pockets, 'patch');
  assert.equal(normalizeCloth(outfitDress({ id: 'pirate' }).cloth).g.find((x) => x.t === 'shirt').fasten, undefined);
  const ri = normalizeCloth(outfitDress({ id: 'rioter' }).cloth).g.find((x) => x.t === 'jacket');
  assert.equal(ri.fasten, 'zip');
  assert.ok(ri.open > 0);
  // the numbers in the rules; sim imports nothing of the page
  for (const k of ['split', 'zip', 'buttons', 'snaps', 'drawstring', 'pocket', 'rungs']) assert.ok(FASTEN[k], k);
  const src = read('src/sim/clothFasten.js');
  assert.ok(!/from '\.\.\/(render|models|editor|ui)\//.test(src));
  assert.ok(!/from 'three'/.test(src));
});
