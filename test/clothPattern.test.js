import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOTH_TEMPLATES, CLOTH_TEMPLATE_KEYS, CLOTH_MATERIALS, templateGarment, normalizeCloth, encodeCloth, decodeCloth, clothBytes, sewn, garmentKey, edgeLength, panelArea, layered } from '../src/sim/clothPattern.js';
import { drapeGarment, drapeCloth, panelMesh, bodyDistance, growOf, clothLod, kitCap, LiveCloth, bodyCapsules, BONE_NAMES } from '../src/sim/clothDrape.js';
import { layersPreset } from '../src/sim/bodyLayers.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };

// Cloth by patterns (the sculpting tool's phase 4): panels cut, placed round the bare body, sewn and
// settled (sim/clothPattern.js, sim/clothDrape.js); the figure and the Rig's tab: test/clothFigure.test.js.

const finite = (a) => Array.from(a).every(Number.isFinite);
/** Rays out from the torso's axis at heights ys round n angles: the share that meet the cloth (a hole lets one through). */
function cover(D, ys, n = 32) {
  const P = D.pos, I = D.idx;
  let hit = 0, all = 0;
  for (const y of ys)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const o = [0, y, -0.005], d = [Math.sin(a), 0, Math.cos(a)];
      all++;
      for (let t = 0; t < I.length; t += 3) {
        const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
        const e1 = [P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]], e2 = [P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]];
        const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
        const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        if (Math.abs(det) < 1e-12) continue;
        const s = [o[0] - P[A], o[1] - P[A + 1], o[2] - P[A + 2]];
        const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
        if (u < -0.02 || u > 1.02) continue;
        const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
        const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        if (v < -0.02 || u + v > 1.04) continue;
        if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 0) {
          hit++;
          break;
        }
      }
    }
  return hit / all;
}

test('the templates: every one a garment, its panels cut into triangles, its edges sewn where they are not openings', () => {
  for (const k of CLOTH_TEMPLATE_KEYS) {
    const g = templateGarment(k);
    assert.ok(g, k);
    assert.equal(g.t, k);
    if (CLOTH_TEMPLATES[k].shell) {
      assert.ok(g.shell && g.h > 0, `${k}: a shell`);
      continue;
    }
    assert.ok(g.panels.length >= 1, k);
    for (const p of g.panels) {
      assert.ok(panelArea(p) > 0.005, `${k}.${p.n}: an area`);
      const M = panelMesh(p, 0.025, g.ease);
      assert.ok(M.n > 6 && M.idx.length >= 9, `${k}.${p.n}: triangles`);
      assert.ok([...M.corner].every((c) => c >= 0), `${k}.${p.n}: every corner exact`);
      // each edge's vertices from its start to its end
      M.onEdge.forEach((L, e) => assert.ok(L.length >= 2 && L[0][1] === 0 && L[L.length - 1][1] === 1, `${k}.${p.n} edge ${e}`));
    }
    // the seams join edges of about the same length (a sleeve's cap a little fuller than its armhole)
    for (const [a, ea, b, eb] of g.seams) {
      const la = edgeLength(g.panels[a], ea), lb = edgeLength(g.panels[b], eb);
      assert.ok(Math.max(la, lb) / Math.min(la, lb) < 1.25, `${k}: ${g.panels[a].n}.${g.panels[a].e[ea]} ${la.toFixed(3)} ~ ${g.panels[b].n}.${g.panels[b].e[eb]} ${lb.toFixed(3)}`);
    }
  }
  for (const k of ['tshirt', 'shirt', 'jacket', 'trousers', 'cargo', 'skirt', 'hood', 'periodCoat', 'breeches']) assert.ok(sewn(templateGarment(k)), `${k}: sewn`);
  // an edge left open is not sewn
  const g = templateGarment('tshirt');
  g.seams.pop();
  assert.equal(sewn(g), false);
});

test('panels sew into a closed garment: the T-shirt and the trousers round him without a hole, their seams closed', () => {
  const t = drapeGarment(templateGarment('tshirt'));
  assert.ok(finite(t.pos) && finite(t.nrm));
  assert.ok(t.stats.seamGap < 0.03, `the T-shirt's seams within ${t.stats.seamGap.toFixed(3)} m`);
  const c = cover(t, [1.0, 1.12, 1.25, 1.35]);
  assert.ok(c > 0.97, `the T-shirt round his chest and belly: ${(c * 100).toFixed(1)} % of the rays meet it`);
  // it hangs from his shoulders (not slid off): its top at the shoulders, its hem at the hips
  let lo = 9, hi = -9;
  for (let i = 1; i < t.pos.length; i += 3) (lo = Math.min(lo, t.pos[i])), (hi = Math.max(hi, t.pos[i]));
  assert.ok(hi > 1.45 && lo > 0.75 && lo < 0.95, `the T-shirt from ${lo.toFixed(2)} to ${hi.toFixed(2)} m`);
  const tr = drapeGarment(templateGarment('trousers'));
  assert.ok(tr.stats.seamGap < 0.11, `the trousers' seams within ${tr.stats.seamGap.toFixed(3)} m`);
  const ct = cover(tr, [0.92, 1.0]);
  assert.ok(ct > 0.95, `the trousers round his hips: ${(ct * 100).toFixed(1)} %`);
  // skinned: every vertex's weights sum to 1, on bones the figure has
  for (let i = 0; i < tr.n; i++) {
    let s = 0;
    for (let k = 0; k < 4; k++) (s += tr.sw[i * 4 + k]), assert.ok(tr.si[i * 4 + k] < BONE_NAMES.length);
    assert.ok(Math.abs(s - 1) < 1e-4);
  }
  // a seam's two sides skinned alike (an armhole's and its sleeve's cap: they move together)
  const D = t;
  for (let s = 0; s < D.seams.length; s += 4) {
    const v = D.seams[s], j = D.seams[s + 3] < 0.5 ? D.seams[s + 1] : D.seams[s + 2];
    const w = (i) => {
      const o = new Float32Array(BONE_NAMES.length);
      for (let k = 0; k < 4; k++) o[D.si[i * 4 + k]] += D.sw[i * 4 + k];
      return o;
    };
    const a = w(v), b = w(j);
    let diff = 0;
    for (let k = 0; k < a.length; k++) diff += Math.abs(a[k] - b[k]);
    assert.ok(diff < 0.7, `seam pair ${v}/${j}: weights differ by ${diff.toFixed(2)}`);
  }
});

test('the drape settles on the body without passing through it (the average man, a heavy one, the layers over each other)', () => {
  for (const L of [null, layersPreset('heavy'), layersPreset('skinny')])
    for (const k of ['tshirt', 'trousers', 'skirt', 'cloak', 'hood']) {
      const D = drapeGarment(templateGarment(k), { L });
      const grow = growOf(L);
      let worst = Infinity, deep = 0;
      for (let i = 0; i < D.n; i++) {
        const d = bodyDistance([D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]], grow);
        worst = Math.min(worst, d);
        if (d < -0.003) deep++;
      }
      // (none deeper than a centimetre; past 3 mm at most a vertex or two in a crotch's or an armpit's fold)
      assert.ok(deep <= Math.max(2, D.n * 0.002), `${k}: ${deep} vertices in him`);
      assert.ok(worst > -0.01, `${k} on ${L ? 'a build' : 'the average man'}: ${worst.toFixed(4)} m from his skin at its worst`);
      assert.ok(D.stats.stretch < 1.1, `${k}: stretch ${D.stats.stretch.toFixed(3)}`);
    }
  // layered: a jacket over a shirt, each further out (its offset over the shirt's thickness)
  const C = normalizeCloth({ g: [templateGarment('jacket'), templateGarment('shirt')] });
  const [shirt, jacket] = drapeCloth(C);
  assert.equal(layered(C)[0].t, 'shirt', 'the shirt put on first');
  assert.ok(jacket.off > shirt.off + 0.0009, `the jacket ${jacket.off.toFixed(4)} out over the shirt ${shirt.off.toFixed(4)}`);
  assert.ok(jacket.stats.meanDepth > shirt.stats.meanDepth, 'the jacket further out on the whole');
});

test('a heavier build stretches the same pattern', () => {
  const g = templateGarment('tshirt');
  const avg = drapeGarment(g);
  const heavy = drapeGarment(g, { L: layersPreset('obese') });
  assert.ok(heavy.stats.stretch > avg.stats.stretch + 0.005, `stretch ${heavy.stats.stretch.toFixed(4)} over ${avg.stats.stretch.toFixed(4)}`);
  // the belly pushes it out in front
  const front = (D) => {
    let z = -9;
    for (let i = 0; i < D.n; i++) if (Math.abs(D.pos[i * 3 + 1] - 1.05) < 0.05 && Math.abs(D.pos[i * 3]) < 0.05) z = Math.max(z, D.pos[i * 3 + 2]);
    return z;
  };
  assert.ok(front(heavy) > front(avg) + 0.02, `the belly: ${front(heavy).toFixed(3)} against ${front(avg).toFixed(3)}`);
});

test('materials differ in drape: leather stands off and stays stiff where silk falls close and soft', () => {
  const D = {};
  for (const m of ['silk', 'cotton', 'leather']) D[m] = drapeGarment(templateGarment('skirt', { mat: m, thick: CLOTH_MATERIALS[m].thick }));
  // the hem's mean distance from his legs' axis
  const flare = (X) => {
    let s = 0, n = 0;
    for (let i = 0; i < X.n; i++) if (X.pos[i * 3 + 1] < 0.62) (s += Math.hypot(X.pos[i * 3], X.pos[i * 3 + 2])), n++;
    return s / Math.max(1, n);
  };
  const f = Object.fromEntries(Object.entries(D).map(([k, X]) => [k, flare(X)]));
  assert.ok(f.leather > f.silk + 0.004, `the leather skirt's hem ${f.leather.toFixed(3)} out against silk's ${f.silk.toFixed(3)}`);
  // and its folds: the bending the material resists (the mean angle between neighbouring normals) smaller in leather
  const crease = (X) => {
    let s = 0, n = 0;
    for (let e = 0; e < X.edges.length; e += 2) {
      const a = X.edges[e] * 3, b = X.edges[e + 1] * 3;
      s += 1 - (X.nrm[a] * X.nrm[b] + X.nrm[a + 1] * X.nrm[b + 1] + X.nrm[a + 2] * X.nrm[b + 2]);
      n++;
    }
    return s / n;
  };
  assert.ok(crease(D.silk) > crease(D.leather), `silk creases more: ${crease(D.silk).toFixed(4)} > ${crease(D.leather).toFixed(4)}`);
  assert.notEqual(garmentKey(templateGarment('skirt', { mat: 'silk' })), garmentKey(templateGarment('skirt', { mat: 'leather' })));
});

// (FEAT-408: the glitter and faux fur cloths: a material that is dropped or whose numbers break stops here, and each
// still drapes round him as the leather and silk do)
test('the glitter and faux fur cloths are there and drape', () => {
  const keys = new Set();
  for (const m of ['glitter', 'fauxFur']) {
    const M = CLOTH_MATERIALS[m];
    assert.ok(M, `${m}: in CLOTH_MATERIALS`);
    assert.ok(M.thick > 0 && [M.stretch, M.bend, M.weight, M.friction, M.rough, M.sheen].every(Number.isFinite), `${m}: its numbers`);
    const g = templateGarment('skirt', { mat: m, thick: M.thick });
    keys.add(garmentKey(g));
    const X = drapeGarment(g);
    assert.ok(X.n > 100, `${m}: a drape of ${X.n} vertices`);
    assert.ok(finite(X.pos), `${m}: every vertex a finite place`);
    // the hem's mean distance from his legs' axis: the cloth is round him, not left flat where it was cut
    let s = 0, n = 0;
    for (let i = 0; i < X.n; i++) if (X.pos[i * 3 + 1] < 0.62) (s += Math.hypot(X.pos[i * 3], X.pos[i * 3 + 2])), n++;
    const r = s / Math.max(1, n);
    assert.ok(n > 50 && r > 0.12 && r < 0.6, `${m}: the skirt round him at ${r.toFixed(3)} m`);
  }
  assert.equal(keys.size, 2, 'glitter and faux fur are two cloths, not one');
  // (the shader's numbers: a pile of real hairs and clumps, and a rim and a wet dark that show)
  const F = GARMENTS.fur;
  for (const k of ['hair', 'clump', 'rim', 'wet', 'dark', 'tip']) assert.ok(Number.isFinite(F[k]) && F[k] > 0, `fur.${k}`);
  assert.ok(F.hair > 0.002 && F.hair < 0.03, `a pile ${F.hair * 1000} mm long`);
  assert.ok(F.clump > F.hair * 2, 'clumps wider than the hairs');
  assert.ok(F.rim <= 1 && F.wet <= 1, 'the rim and the wet dark stay within the colour');
  for (const k of ['gain', 'fleck', 'tilt', 'sharp']) assert.ok(Number.isFinite(GARMENTS.glitter[k]), `glitter.${k}`);
});

test('the live cloth only runs close up (by tier and distance), tethered, moved by the wind', () => {
  assert.equal(clothLod(1, 2, 4).mode, 'live');
  assert.equal(clothLod(1, 6, 4).mode, 'baked', 'medium: past its near, baked');
  assert.equal(clothLod(0, 1, 4).mode, 'baked', 'low: never live');
  assert.ok(clothLod(3, 1, 10).iters > clothLod(1, 1, 4).iters, 'ultra more iterations than medium');
  // a cape: only its live vertices simulated; the wind moves them, the tether holds them
  const D = drapeGarment(templateGarment('cloak'));
  const C = new LiveCloth(D);
  assert.ok(C.active > 0 && C.active < D.n, `${C.active} of ${D.n} live`);
  const caps = bodyCapsules().map((c) => ({ a: c.a, b: c.b, r: c.r }));
  const still = new LiveCloth(D), windy = new LiveCloth(D);
  for (let k = 0; k < 60; k++) {
    still.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
    windy.step(1 / 30, D.pos, caps, [0, 0, -12, 0.5], { iters: 4 });
  }
  let move = 0, tether = 0;
  for (let i = 0; i < D.n; i++) {
    const dz = windy.pos[i * 3 + 2] - still.pos[i * 3 + 2];
    move += dz;
    if (!(D.live[i] > 0)) assert.equal(windy.pos[i * 3], D.pos[i * 3], 'what is not live stays where the skin carries it');
    tether = Math.max(tether, Math.hypot(windy.pos[i * 3] - D.pos[i * 3], windy.pos[i * 3 + 1] - D.pos[i * 3 + 1], windy.pos[i * 3 + 2] - D.pos[i * 3 + 2]) - D.live[i] * 0.35);
  }
  assert.ok(move / C.active < -0.01, `the wind from the front blows the cape back: ${(move / C.active).toFixed(3)} m`);
  assert.ok(tether < 1e-4, 'never past its tether');
  assert.ok(finite(windy.pos));
});

test('save and load: compact, the template left out where unchanged, edited panels kept to the mm', () => {
  const c = { g: [templateGarment('tshirt', { col: '#334455', print: 'stripes' }), templateGarment('cargo'), templateGarment('boots')] };
  const e = encodeCloth(c);
  assert.ok(JSON.stringify(e).length < 300, `unchanged templates: ${JSON.stringify(e).length} chars`);
  assert.deepEqual(normalizeCloth(decodeCloth(JSON.stringify(e))), normalizeCloth(c));
  const g = templateGarment('shirt');
  g.panels[0].pts[3][0] += 0.0213;
  g.panels[2].pts[1][2] = 0.2;
  g.seams.splice(2, 1);
  const c2 = { g: [g] };
  const back = normalizeCloth(decodeCloth(encodeCloth(c2)));
  assert.deepEqual(back, normalizeCloth(c2), 'an edited pattern back as it was');
  assert.ok(clothBytes(c2) < 4000, `an edited shirt ${clothBytes(c2)} chars`);
  // rubbish in: cleaned
  assert.equal(normalizeCloth({ g: [{ t: 'nope', panels: 'x' }] }), null, 'a garment of no template dropped');
  assert.equal(normalizeCloth({ g: [{ t: 'tshirt', panels: 'x', col: 'red' }] }).g[0].col, CLOTH_TEMPLATES.tshirt.col, 'a bad field: its template’s');
  assert.equal(normalizeCloth(null), null);
  assert.equal(normalizeCloth({ g: [] }), null);
});

test('kit sits over cloth: under a plate carrier the clothes are held to their own thickness', () => {
  const C = normalizeCloth({ g: [templateGarment('shirt'), templateGarment('jacket', { ease: 0.35 })] });
  const cap = kitCap(layered(C));
  const D = drapeCloth(C, { kit: true });
  const free = drapeCloth(C);
  let worst = 0, freeWorst = 0;
  // (the trunk's cloth: not a sleeve round the forearm held across his chest in the bind pose, which the carrier does
  // not hold and which since WP-FIT3 stays on the forearm, its cuff off his skin by the hand)
  const trunk = (X, i) => /^(torso|neck)$/.test(X.panelParts?.[X.panel[i]] ?? 'torso');
  const under = (X, i) => trunk(X, i) && X.pos[i * 3 + 1] > 1.02 && X.pos[i * 3 + 1] < 1.44 && Math.abs(X.pos[i * 3]) < 0.13;
  for (const [X, F] of [[D[1], free[1]]])
    for (let i = 0; i < X.n; i++) {
      if (under(X, i)) worst = Math.max(worst, bodyDistance([X.pos[i * 3], X.pos[i * 3 + 1], X.pos[i * 3 + 2]]));
      if (under(F, i)) freeWorst = Math.max(freeWorst, bodyDistance([F.pos[i * 3], F.pos[i * 3 + 1], F.pos[i * 3 + 2]]));
    }
  assert.ok(worst <= cap + 0.004, `under the carrier the jacket is within ${worst.toFixed(3)} m of his skin (cap ${cap.toFixed(3)})`);
  assert.ok(freeWorst > worst, `without it the loose jacket stands off further (${freeWorst.toFixed(3)})`);
});
