// FEAT-409 (WP-FASTEN, round 507): the fastenings as the look keeps them and as the library's garments wear them: the
// compact encoding round-trips (and leaves the template's seams out), a jacket zipped shut has no gap and open parts by its
// cut, a shirt with two top buttons undone parts above the third, a patch pocket stands proud of its panel and outside the
// body, a buckle on a waistband and a baldric, and the library garments (the shirt, the jacket, the cargo trousers) worn by
// a modern outfit get their fastening shut by default without their closed look changing (fastenings.json library).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLOTH_TEMPLATES, templateGarment, normalizeCloth, encodeCloth, decodeCloth, clothBytes } from '../src/sim/clothPattern.js';
import { FASTEN, fastenItems, openOf, buttonVs, bandAt, libraryFasten } from '../src/sim/clothFasten.js';
import { drapeGarment } from '../src/sim/clothDrape.js';
import { fastenHardware, fastenRung } from '../src/operator/clothFasten.js';
import { outfitDress } from '../src/people/kit/outfits.js';
import { fastenOf, outfitFor } from '../src/ui/humanLabUx.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const names = (g) => g.panels.map((p) => p.n);
/** The drape's point of a panel at row v nearest its closure (u = 0), on its side (side: +1 its u ≥ 0, −1 its u ≤ 0). */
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
/** How far apart a front's two halves are at row v on the drape. */
const gapAt = (g, D, v) => {
  const a = at(D, names(g).indexOf('frontL'), v, 1), b = at(D, names(g).indexOf('frontR'), v, -1);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};

test('the look keeps them: the compact encoding round-trips, the template\'s pattern and seams left out', () => {
  const c = {
    g: [
      templateGarment('jacket', { fasten: 'zip', open: 0.5, pockets: 'flap' }),
      templateGarment('shirt', { fasten: 'buttons', open: 2 / 7, pockets: 'patch' }),
      templateGarment('cargo', { fasten: 'zip', pockets: 'welt' }),
      templateGarment('baldric', { fasten: 'buckle' }),
      templateGarment('waistband', { fasten: 'buckle' }),
      templateGarment('hood', { fasten: 'drawstring' }),
    ],
  };
  const e = encodeCloth(c);
  for (const x of e.g) {
    assert.equal(x.p, undefined, `${x.t}: its template's panels left out`);
    assert.equal(x.s, undefined, `${x.t}: its template's seams left out`);
  }
  assert.deepEqual(e.g[0], { t: 'jacket', fasten: 'zip', open: 0.5, pockets: 'flap' });
  assert.equal(e.g[1].open, openOf(CLOTH_TEMPLATES.shirt, 'buttons', 2 / 7));
  assert.equal(e.g[3].fasten, 'buckle');
  assert.equal(e.g[3].open, undefined, 'a buckle is not undone from the top');
  assert.deepEqual(normalizeCloth(decodeCloth(JSON.stringify(e))), normalizeCloth(c));
  assert.ok(clothBytes(c) < 400, `${clothBytes(c)} chars`);
  // a plain T-shirt: its template's name alone
  assert.deepEqual(encodeCloth({ g: [templateGarment('tshirt')] }).g[0], { t: 'tshirt' });
  // edited seams kept
  const g = templateGarment('shirt', { fasten: 'buttons' });
  g.seams.splice(1, 1);
  const back = normalizeCloth(decodeCloth(encodeCloth({ g: [g] })));
  assert.deepEqual(back.g[0].seams, normalizeCloth({ g: [g] }).g[0].seams);
});

test('a jacket zipped shut has no gap; open, the fronts part by their cut', () => {
  const S = templateGarment('jacket', { fasten: 'zip' });
  const DS = drapeGarment(S);
  for (const v of [0.15, 0.3, 0.5, 0.7]) assert.ok(gapAt(S, DS, v) < 0.006, `shut at ${v}: ${gapAt(S, DS, v).toFixed(4)}`);
  const O = templateGarment('jacket', { fasten: 'zip', open: 1 });
  const DO = drapeGarment(O);
  // (each half cut back by split.part.top at the top and part.hem at the hem: apart at least that much, both sides)
  const P = FASTEN.split.part;
  for (const v of [0.15, 0.3, 0.5, 0.7]) assert.ok(gapAt(O, DO, v) > P.hem * 2 * 0.9, `open at ${v}: ${gapAt(O, DO, v).toFixed(4)}`);
  // half open: parted above the slider, shut under it
  const H = templateGarment('jacket', { fasten: 'zip', open: 0.5 });
  const DH = drapeGarment(H);
  assert.ok(gapAt(H, DH, 0.15) > 0.05, `half: parted at the top ${gapAt(H, DH, 0.15).toFixed(4)}`);
  assert.ok(gapAt(H, DH, 0.6) < 0.006, `half: shut under the slider ${gapAt(H, DH, 0.6).toFixed(4)}`);
  for (const D of [DS, DO, DH]) assert.ok(D.stats.seamGap < 0.01, 'its seams shut');
  // the slider where the shut part meets the open
  const sl = fastenItems(H, CLOTH_TEMPLATES.jacket).find((x) => x.k === 'slider');
  const fz = H.panels.find((p) => p.n === 'frontL');
  assert.ok(sl && fz.e.includes('fz') && fz.e.includes('fo'));
});

test('a shirt with its two top buttons undone parts above the third, buttoned under it', () => {
  const T = CLOTH_TEMPLATES.shirt;
  const g = templateGarment('shirt', { fasten: 'buttons', open: 2 / T.fastens.count });
  const D = drapeGarment(g);
  const items = fastenItems(g, T);
  const buttons = items.filter((x) => x.k === 'button').sort((a, b) => a.v - b.v);
  assert.equal(buttons.length, T.fastens.count);
  assert.equal(buttons.filter((x) => x.open).length, 2, 'two undone');
  assert.equal(items.filter((x) => x.k === 'hole').length, 2, 'their holes on the other side');
  const third = buttons[2].v;
  assert.ok(!buttons[2].open, 'the third buttoned');
  // parted above the third (the top of the closure to the second), shut from the third down
  assert.ok(gapAt(g, D, buttons[1].v) > 0.03, `parted at the second: ${gapAt(g, D, buttons[1].v).toFixed(4)}`);
  for (const v of [third + 0.01, third + 0.1, third + 0.25]) assert.ok(gapAt(g, D, v) < 0.006, `shut at ${v.toFixed(3)}: ${gapAt(g, D, v).toFixed(4)}`);
  // its buttons where buttonVs puts them
  const F = g.panels.find((p) => p.n === 'frontL');
  assert.ok(F && buttonVs(T, 0, 1).length === T.fastens.count);
});

test('a patch pocket stands proud of its panel and outside the body; cargo flaps too', () => {
  // (t, its pocket kind, the spot whose panel is weighed against its host's cloth under it)
  for (const [t, kind, si] of [['shirt', 'patch', 0], ['cargo', 'flap', 2]]) {
    const g = templateGarment(t, { pockets: kind });
    const D = drapeGarment(g);
    const k = 1 + (g.ease ?? 0);
    const s = CLOTH_TEMPLATES[t].pockets[si];
    const pi = names(g).indexOf('pk' + si), hi = names(g).indexOf(s.host);
    assert.ok(pi >= 0 && hi >= 0, `${t}: its pocket's panel and its host`);
    let n = 0, sum = 0, min = Infinity, nh = 0, sh = 0;
    for (let i = 0; i < D.n; i++) {
      if (D.panel[i] === pi) (n++, (sum += D.depth[i]), (min = Math.min(min, D.depth[i])));
      // (the host's cloth under its middle: its opening's u ± a third of its width, from under the opening to most of its depth)
      const u = D.uv[i * 2] / k, v = D.uv[i * 2 + 1];
      if (D.panel[i] === hi && Math.abs(u - s.u) < s.w / 3 && v > s.v + 0.01 && v < s.v + s.h * 0.8) (nh++, (sh += D.depth[i]));
    }
    assert.ok(n > 4 && nh > 0, `${t}: drawn (${n}, ${nh})`);
    assert.ok(min > 0, `${t}: none of it inside the body (${min.toFixed(4)})`);
    assert.ok(sum / n > sh / nh + FASTEN.pocket.lift * 0.5, `${t}: out over the cloth under it (${(sum / n).toFixed(4)} / ${(sh / nh).toFixed(4)})`);
  }
});

test('a buckle where a template asks: on the waistband\'s front, along the baldric\'s strap; drawn by the rung', () => {
  const wb = templateGarment('waistband', { fasten: 'buckle' });
  const b = bandAt(wb, CLOTH_TEMPLATES.waistband);
  assert.deepEqual([b.u, b.du, b.dv], [0, 1, 0]);
  const bd = templateGarment('baldric', { fasten: 'buckle' });
  const s = bandAt(bd, CLOTH_TEMPLATES.baldric);
  assert.ok(s.du > 0.3 && s.dv > 0.5, 'along the strap, down to his left hip');
  assert.equal(names(bd).join(), names(templateGarment('baldric')).join(), 'nothing cut');
  const D = drapeGarment(bd);
  const close = fastenHardware(D, bd, 'close'), mid = fastenHardware(D, bd, 'mid');
  assert.ok(close && mid && close.n > mid.n, 'its prong close up only');
  assert.equal(fastenRung('medium', 50), null, 'none far off');
  assert.deepEqual(FASTEN.rungs.shadow, ['close', 'mid']);
  assert.match(read('src/operator/clothFasten.js'), /castShadow = FASTEN\.rungs\.shadow/);
  assert.equal(normalizeCloth(outfitDress({ id: 'pirate', baldric: true }).cloth).g.find((x) => x.t === 'baldric').fasten, 'buckle');
});

test('the library\'s garments get theirs by default, shut, their closed look as it was', () => {
  // by the outfit: the modern ones' library shirt, jacket, smock and cargo trousers; a tucked or a period shirt none
  const of = (id, t, o = {}) => normalizeCloth(outfitDress({ id, ...o }).cloth).g.find((x) => x.t === t);
  assert.equal(of('riot-police', 'cargo').fasten, 'zip');
  assert.equal(of('soldier', 'cargo').fasten, 'zip');
  assert.equal(of('soldier', 'smock').fasten, 'zip');
  assert.equal(of('soldier', 'smock').open, undefined, 'shut');
  assert.equal(of('police', 'trousers').fasten, 'zip');
  assert.equal(of('police', 'shirt').pockets, 'patch', 'its own kept');
  assert.equal(of('rioter', 'jacket').open, 0.4, 'its own kept');
  assert.equal(of('pirate', 'shirt').fasten, undefined, 'a tucked shirt kept without');
  assert.equal(of('legionary', 'shirt').fasten, undefined, 'not a modern outfit');
  assert.equal(of('gentleman', 'breeches').fasten, 'buttons', 'a period fly buttoned');
  assert.equal(libraryFasten('kit/garments/shirt', 'shirt', { tuck: 1 }, ['modern']), null);
  assert.deepEqual(libraryFasten('kit/garments/shirt', 'shirt', {}, ['modern']), { fasten: 'buttons' });
  // the figure's own (human.html's &fasten=) over both
  assert.equal(of('soldier', 'smock', { fasten: { smock: { open: 1 } } }).open, 1);
  assert.equal(of('soldier', 'cargo', { fasten: { cargo: { fasten: 'none' } } }).fasten, undefined);
  assert.deepEqual(fastenOf('jacket:zip:0.5,shirt:buttons:0.3:patch'), { jacket: { fasten: 'zip', open: 0.5 }, shirt: { fasten: 'buttons', open: 0.3, pockets: 'patch' } });
  assert.deepEqual(outfitFor('riot-police', 7, 'auto', { jacket: { open: 1 } }).fasten, { jacket: { open: 1 } });
  // shut, its drape where the plain one's was (each vertex near the plain's cloth, the same box)
  for (const [t, f] of [['shirt', 'buttons'], ['jacket', 'zip'], ['smock', 'zip'], ['cargo', 'zip']]) {
    const A = drapeGarment(templateGarment(t)), B = drapeGarment(templateGarment(t, { fasten: f }));
    const box = (D) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < D.n; i++) for (let q = 0; q < 3; q++) (lo[q] = Math.min(lo[q], D.pos[i * 3 + q])), (hi[q] = Math.max(hi[q], D.pos[i * 3 + q]));
      return [...lo, ...hi];
    };
    const ba = box(A), bb = box(B);
    for (let q = 0; q < 6; q++) assert.ok(Math.abs(ba[q] - bb[q]) < 0.01, `${t}: its box ${q} ${ba[q].toFixed(4)} / ${bb[q].toFixed(4)}`);
    const far = [];
    for (let i = 0; i < B.n; i += 3) {
      let d = Infinity;
      for (let j = 0; j < A.n; j++) d = Math.min(d, Math.hypot(B.pos[i * 3] - A.pos[j * 3], B.pos[i * 3 + 1] - A.pos[j * 3 + 1], B.pos[i * 3 + 2] - A.pos[j * 3 + 2]));
      far.push(d);
    }
    far.sort((a, b) => a - b);
    const p95 = far[Math.floor(far.length * 0.95)];
    assert.ok(p95 < 0.02, `${t} with its ${f} shut: 95 % of it within ${p95.toFixed(4)} m of the plain one`);
  }
});

test('the rules, the panel and the layering', () => {
  for (const k of ['buckle', 'library', 'fixed']) assert.ok(FASTEN[k], k);
  assert.ok(FASTEN.kinds.includes('buckle'));
  assert.match(read('src/rig/clothPanel.js'), /FASTEN\.fixed\.includes\(g\.fasten\)/);
  assert.match(read('human.html'), /fastenOf\(qs\)/);
  const src = read('src/sim/clothFasten.js');
  assert.ok(!/from '\.\.\/(render|models|editor|ui)\//.test(src));
});
