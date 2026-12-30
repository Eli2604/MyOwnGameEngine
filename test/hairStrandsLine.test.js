import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { scalpMask, ictSkull, bodyCapsules, skullField, tableAt, HAIR_RULES } from '../src/operator/hairStrands.js';
import { scalpCapArrays } from '../src/operator/hairCards.js';
import { HAIR_CARD_COLOUR } from '../src/operator/hairCardMaterial.js';
import { scalpStrandArrays, STRANDS, hairlineIn, vellusSkin, overhangK } from '../src/operator/scalpStrands.js';
import { hairlineDist, recedeOf, peakOf, HAIRLINE } from '../src/operator/hairline.js';
import { toHead } from '../src/operator/hairBuild.js';
import { resolveGroom } from '../src/sim/groom.js';
import { ageOf } from '../src/sim/ageYears.js';

// WP-HAIRLINE (round 409, FEAT-463): the lead's shots after WP-HAIRSTRANDS2 (human.html?expr=frown&dist=0.5&age=70, ?dist=0.9&age=75,
// &age=90, WebGL2): the hairline a clean, hard-cut curve, and a fringe of straight strands round the cap's outline at the temples.
// The cap's edge was ~1.3 mm of height along the head's triangles; the strands stood on the skull field, 7-9 mm over the skin at the
// temples. Now the hairline is a distance in metres (operator/hairline.js) the cap and the strands both thin out over, and the
// strands lie on the skin (test/hairStrandsClose.test.js: none far over the cap).

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let t = 0; t < I.length; t += 3) {
  const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += nn[k];
}
for (let i = 0; i < n; i++) {
  const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
}
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skin: (i) => i < se, skull: ictSkull(H, se), caps: bodyCapsules(RAG), bones: { head: 5, neck: 4, chest: 3 } };
const MAN = resolveGroom('human', { hair: 'short', hairColour: '#3b2a1a' }, null);
const S = scalpStrandArrays(src, MAN, 'short', { seed: 1 });
const L = STRANDS.hairline;

/** Each strand's root and tip (head-local) by its vertex range; (WP-BROWHAIRS) the scalp's strands, or (vellus) the vellus hairs. */
function strands(R, vellus = false) {
  const card = R.attrs.aCard[0], pos = R.attrs.position[0], lay = R.attrs.aLay[0], nv = card.length / 4, roots = [];
  for (let v = 0; v < nv; v += 2) if (card[v * 4] === 0) roots.push(v);
  const mid = (v) => toHead(...[0, 1, 2].map((k) => (pos[v * 3 + k] + pos[(v + 1) * 3 + k]) / 2));
  return roots.map((v0, i) => ({ root: mid(v0), tip: mid((roots[i + 1] ?? nv) - 2), vel: lay[v0 * 4 + 3] < 0.999 })).filter((s) => s.vel === vellus);
}

test('the rules: a band of millimetres, lone hairs in front, the temple corners receding with age, the strands hugging the head', () => {
  assert.equal(HAIRLINE, L);
  // (WP-BROWHAIRS: 1-2 cm, the lead's "feather it over 1-2 cm"; was 5-15 mm)
  assert.ok(L.band[1] - L.band[0] >= 0.012 && L.band[1] - L.band[0] <= 0.02, 'a 12-20 mm band');
  assert.ok(L.front < L.band[0] && L.lone > 0 && L.lone < 0.5);
  assert.ok(L.len > 0 && L.len < 1 && L.width > 0 && L.width < 1);
  assert.ok(L.recede.mm > 0 && L.recede.mm < 0.015 && L.recede.years[0] < 70 && L.recede.years[1] <= 90);
  const C = STRANDS.capUnder;
  assert.ok(C.band[1] - C.band[0] >= 0.005 && C.streak.across > C.streak.along && C.streak.soft > 0 && C.streak.soft < 0.5);
  assert.ok(STRANDS.hug.out[0] < STRANDS.hug.out[1] && STRANDS.hug.out[1] <= 0.005);
});

test('hairlineDist: metres inside the hairline, square to it at the temples, a painted bald patch nearer, the noise millimetres', () => {
  const front = [0, 0.094 + 0.005, 0.09];
  assert.ok(Math.abs(hairlineDist(front, undefined, { noise: false }) - 0.005) < 3e-4, 'over the line at the front');
  assert.ok(hairlineDist([0, 0.094 - 0.004, 0.09], undefined, { noise: false }) < -0.0035, 'in front of it');
  // (the temples' corner: the line falls fast round the head, the distance square to it less than the height over it)
  const az = 1.7, y = tableAt(HAIR_RULES.hairline.y, az), h = [Math.sin(az) * 0.08, y + 0.006, Math.cos(az) * 0.08];
  const d = hairlineDist(h, undefined, { noise: false });
  assert.ok(d > 0 && d < 0.006 * 0.9, `${(d * 1000).toFixed(2)} mm square to the line`);
  assert.ok(hairlineDist(front, 0.2, { noise: false }) < 0, 'a painted grow lower than the line\'s: its own distance');
  let lo = 1, hi = -1;
  for (let i = 0; i < 100; i++) {
    const p = [Math.sin(i * 0.05) * 0.08, 0.09, Math.cos(i * 0.05) * 0.08], dn = hairlineDist(p, undefined, {}) - hairlineDist(p, undefined, { noise: false });
    (lo = Math.min(lo, dn)), (hi = Math.max(hi, dn));
  }
  assert.ok(hi - lo > L.noise * 0.5 && hi <= L.noise + 1e-9 && lo >= -L.noise - 1e-9, `uneven along it by ${((hi - lo) * 1000).toFixed(1)} mm`);
});

test('the temple corners recede with age: from recede.years, round recede.az, not at the front', () => {
  assert.equal(recedeOf(ageOf(40), L.recede.az), 0);
  assert.ok(recedeOf(ageOf(75), L.recede.az) > L.recede.mm * 0.5 && recedeOf(ageOf(90), L.recede.az) <= L.recede.mm + 1e-9);
  assert.ok(recedeOf(ageOf(75), 0) < L.recede.mm * 0.01, 'not at the front');
  const OLD = resolveGroom('human', { hair: 'short', hairColour: '#3b2a1a', age: ageOf(75) }, null);
  assert.equal(OLD.age, ageOf(75), 'the groom keeps his age');
  const h = [Math.sin(L.recede.az) * 0.08, 0.06, Math.cos(L.recede.az) * 0.08];
  assert.ok(hairlineDist(h, undefined, { age: OLD.age }) < hairlineDist(h, undefined, {}) - 0.003);
  // (fewer strands rooted at his temple corners)
  const So = scalpStrandArrays(src, OLD, 'short', { seed: 1 });
  const corner = (R) => strands(R).filter(({ root: r }) => Math.abs(Math.abs(Math.atan2(r[0], r[2])) - L.recede.az) < 0.2 && r[1] < 0.07).length;
  assert.ok(corner(So) < corner(S), `${corner(So)} at 75 against ${corner(S)}`);
});

test('the cap carries the hairline in metres (aCard.x), its strands\' own', () => {
  const C = scalpCapArrays(src, MAN, 'short', {});
  const card = C.attrs.aCard[0], lay = C.attrs.aLay[0], pos = C.attrs.position[0];
  let k = 0, inside = 0, front = 0;
  for (let v = 0; v < card.length / 4; v++) {
    if (lay[v * 4 + 2] !== 1) continue;
    const d = card[v * 4];
    assert.ok(d >= -0.05 - 1e-6 && d <= 0.05 + 1e-6);
    if (d > L.band[1]) inside++;
    if (d < 0) front++;
    k++;
  }
  assert.ok(inside > k * 0.5 && front > 20, `${inside} inside, ${front} in front of ${k}`);
  assert.ok(pos.length > 0);
});

test('the strands at the hairline: a few lone ones in front, thinning in over the band, shorter and finer there', () => {
  const all = strands(S).map((s) => ({ ...s, d: hairlineDist(s.root, scalpMask(s.root), {}) }));
  const lone = all.filter((s) => s.d < L.band[0]).length, mid = all.filter((s) => s.d >= L.band[0] && s.d < (L.band[0] + L.band[1]) / 2).length;
  const inner = all.filter((s) => s.d >= L.band[1] && s.d < L.band[1] + (L.band[1] - L.band[0]) / 2).length;
  assert.ok(lone > 3 && lone < all.length * 0.01, `${lone} lone strands in front of the band`);
  assert.ok(lone < mid && mid < inner * 2, `thinning: ${lone} in front, ${mid} in the band's outer half, ${inner} over as wide inside`);
  assert.ok(all.every((s) => s.d >= L.front - L.fine - 0.001), 'none far in front');
  const len = (s) => Math.hypot(...[0, 1, 2].map((k) => s.tip[k] - s.root[k]));
  const mean = (l) => l.reduce((x, s) => x + len(s), 0) / l.length;
  const edge = all.filter((s) => hairlineIn(s.d) < 0.3), deep = all.filter((s) => hairlineIn(s.d) >= 1);
  assert.ok(mean(edge) < mean(deep) * 0.8, `shorter at the hairline (${(mean(edge) * 1000).toFixed(1)} against ${(mean(deep) * 1000).toFixed(1)} mm)`);
});

test('the skin by direction: the skull field without its neighbours\' growth, never over it', () => {
  const keep = (i) => i < se && H[i * 3 + 1] > -0.09;
  const F1 = skullField(H, keep, n), F0 = skullField(H, keep, n, 64, 32, 0);
  for (let i = 0; i < F1.R.length; i++) assert.ok(F0.R[i] <= F1.R[i] + 1e-9);
});

test('the shader (WebGL and WebGPU): under the strands the cap fades by its metres inside the hairline, in streaks along its comb', () => {
  assert.match(HAIR_CARD_COLOUR, /float hcDn = vCard\.y \+ \(hcVN\(vCapP \* /);
  assert.match(HAIR_CARD_COLOUR, /float hcSf = smoothstep\([0-9.]+, [0-9.]+, 1\.0 \/ max\(fwidth\(hcXs \* /);
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /const dn = vCard\.y\.add\(cN\(vCapP\.mul\(CU\.scale\[0\]\)\)/);
  assert.match(tsl, /const ra = smoothstep\(CU\.band\[0\], CU\.band\[1\], dn\);/);
});

// WP-BROWHAIRS (round 423): the lead's close-ups after WP-HAIRLINE (human.html?expr=frown&dist=0.5&age=70, ?dist=0.9&age=75, &age=90):
// the hairline still a straight cut. Now a wider band, a more irregular line, a widow's peak with age and fine vellus hairs in front.
test('WP-BROWHAIRS: the hairline feathered: a widow\'s peak with age, fine short pale vellus hairs on the bare skin in front of it', () => {
  const V = L.vellus;
  assert.ok(L.noise >= 0.003 && L.recede.peak.mm > 0 && L.recede.peak.w < 0.4);
  assert.equal(peakOf(ageOf(40), 0), 0, 'no peak young');
  assert.ok(peakOf(ageOf(75), 0) > L.recede.peak.mm * 0.5 && peakOf(ageOf(75), 1) < L.recede.peak.mm * 0.01, 'a peak at the middle only');
  const mid = [0, 0.094 + 0.002, 0.09];
  assert.ok(hairlineDist(mid, undefined, { age: ageOf(75), noise: false }) > hairlineDist(mid, undefined, { noise: false }) + 0.002, 'the middle forward at 75');
  const vel = strands(S, true), all = strands(S);
  assert.ok(vel.length > all.length / V.every * 0.7 && vel.length < all.length / V.every * 1.3, `${vel.length} vellus hairs, every ${V.every}th`);
  const len = (s) => Math.hypot(...[0, 1, 2].map((k) => s.tip[k] - s.root[k]));
  let front = 0;
  for (const s of vel) {
    const d = hairlineDist(s.root, scalpMask(s.root), {});
    assert.ok(d > V.band[0] - 0.004 && d < V.band[1] + 0.004, `in its band: ${(d * 1000).toFixed(1)} mm`);
    assert.ok(s.root[1] >= V.y - 0.002 && Math.abs(Math.atan2(s.root[0], s.root[2])) <= V.az + 0.05, 'the forehead and temples');
    assert.ok(len(s) < V.len[1] * 1.6, `short: ${(len(s) * 1000).toFixed(1)} mm`);
    if (d < L.front) front++;
  }
  assert.ok(front > vel.length * 0.2, `${front} of ${vel.length} in front of the scalp strands' reach`);
  // (pale: their colour nearer paleCol than the scalp strands')
  const c = S.attrs.aRoot[0], lay = S.attrs.aLay[0];
  let pv = 0, nv = 0, ps = 0, ns = 0;
  for (let v = 0; v < lay.length / 4; v += 2) (lay[v * 4 + 3] < 0.999 ? ((pv += c[v * 3]), nv++) : ((ps += c[v * 3]), ns++));
  assert.ok(pv / nv > ps / ns + 10, 'paler');
});

// WP-HAIRSPECKS (round 425): the lead's shots after WP-BROWHAIRS (human.html?expr=frown&dist=0.5&age=70&quality=ultra, ?dist=0.9&age=90&
// quality=ultra, WebGL2): the vellus hairs near-black specks (shaded as scalp roots: self-shadowed, the roots darker, a mid brown);
// a dark strip behind the feathered edge (the cap's dark mass over the band); the fringe's tips one straight line at 90.
test('WP-HAIRSPECKS: the vellus hairs the outer layer, near his skin, thinner and flatter; the fringe\'s tips feathered', () => {
  const V = L.vellus;
  assert.equal(V.layer, 1, 'no self-shadow, the indirect whole');
  assert.ok(V.pale >= 0.7 && V.width <= 0.35 && V.lift <= 0.00025 && V.out <= 0.0005 && V.skinLift >= 1);
  assert.ok(V.paleCol[0] > 0.75 && V.paleCol[0] > V.paleCol[1] && V.paleCol[1] > V.paleCol[2], 'a light skin\'s colour');
  const c = S.attrs.aRoot[0], t = S.attrs.aTip[0], lay = S.attrs.aLay[0];
  let n = 0;
  for (let v = 0; v < lay.length / 4; v++) {
    if (lay[v * 4 + 3] >= 0.999) continue;
    n++;
    assert.equal(lay[v * 4], 1);
    // (his dark brown 15 % of it at most: within a few bytes of paleCol)
    for (let m = 0; m < 3; m++) assert.ok(Math.abs(c[v * 3 + m] / 255 - V.paleCol[m]) < (1 - V.pale) * V.paleCol[m] + 0.01, `root near paleCol (${c[v * 3 + m]})`);
    assert.ok(Math.abs(c[v * 3] - t[v * 3]) < 8, 'root and tip alike (no darker share)');
  }
  assert.ok(n > 0);
  // (his own skin: the vellus hairs' colours moved, the scalp strands' kept; none without a skin)
  const dark = vellusSkin(c, t, lay, [0.35, 0.22, 0.15, 1]);
  assert.ok(dark && dark.aRoot !== c && dark.aRoot.length === c.length);
  for (let v = 0; v < lay.length / 4; v += 7) {
    if (lay[v * 4 + 3] >= 0.999) assert.equal(dark.aRoot[v * 3], c[v * 3]);
    else assert.ok(dark.aRoot[v * 3] < c[v * 3] - 60, 'a dark skin\'s vellus darker');
  }
  assert.equal(vellusSkin(c, t, lay, { x: 0.8, y: 0.6, z: 0.5, w: 0 }), null, 'w 0: no skin of his own');
  // (the fringe: a strand combed forward over the line shortened so its tip overhangs by no more than over, by its root in the band)
  assert.ok(L.over[0] < L.over[1] && L.overJitter > 0 && L.overJitter < 1);
  assert.equal(overhangK(0.01, 0.02), 1, 'combed back: kept');
  assert.equal(overhangK(0.02, 0.02 - L.over[1] * 0.5), 1, 'inside its reach: kept');
  assert.ok(Math.abs(overhangK(L.band[0], L.band[0] - 0.01) - L.over[0] / 0.01) < 1e-9, 'at the band\'s foot over[0]');
  assert.ok(overhangK(L.band[1] + 0.01, L.band[1] + 0.01 - 0.04, L, 1) < overhangK(L.band[1] + 0.01, L.band[1] + 0.01 - 0.04, L, 0), 'less by its seed');
  const OLD = resolveGroom('human', { hair: 'short', hairColour: '#3b2a1a', age: ageOf(90) }, null);
  const So = scalpStrandArrays(src, OLD, 'short', { seed: 1 });
  for (const s of strands(So)) {
    const dr = hairlineDist(s.root, scalpMask(s.root), { age: OLD.age }), dt = hairlineDist(s.tip, undefined, { age: OLD.age });
    if (Number.isFinite(dr) && dr < L.band[1]) assert.ok(dr - dt <= L.over[0] + (L.over[1] - L.over[0]) * hairlineIn(dr) + 0.004, `tip ${((dr - dt) * 1000).toFixed(1)} mm forward of a root ${(dr * 1000).toFixed(1)} mm in`);
  }
});

test('WP-HAIRSPECKS: the shader leaves a vellus hair\'s root as it is and fades the cap\'s darkening across its band (WebGL and WebGPU)', () => {
  assert.match(HAIR_CARD_COLOUR, /uHcVary\.w \* step\(0\.999, vLay\.w\)/);
  assert.match(HAIR_CARD_COLOUR, /hcOpen = \(1\.0 - hcRa\) \* hcOn;/);
  assert.match(HAIR_CARD_COLOUR, /hcThick = \(1\.0 - mix\(clamp\(vLay\.x, 0\.0, 1\.0\), 1\.0, hcOpen\)\)/);
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /vary\.w\.mul\(step\(0\.999, vLay\.w\)\)/);
  assert.match(tsl, /const open = float\(1\)\.sub\(ra\)/);
  assert.match(tsl, /n\.aoNode = mix\(self\.w, 1\.0, clamp\(layP\.add/);
});
