/**
 * What a picture shows, and what is made of it (FEAT-166, WP-PICPERSON; the user's answer 717, 2026-12-30): "a person
 * made from a picture becomes the blank human dressed in library garments matched to the picture", and "how will you
 * know from the picture it's a human or animal to rig and apply cloth to?".
 *
 *  1. What it shows: MediaPipe's Pose Landmarker on the picture (objects/photoPose.js, in a browser) finding a whole
 *     person → a person; else the TRELLIS mesh's shape (its legs: their count and length; its length against its
 *     height; wings) nearest one of the library's species (src/files/rules/pictureSubject.json species) → an animal;
 *     else an object. The import shows it as a choice, the found one picked, the user able to change it.
 *  2. A person: the blank person (src/files/rules/blankPerson.json) sized and shaped by the picture (his height, his
 *     build, his face's proportions from the landmarks, his skin and hair colour), dressed in library garments matched
 *     to the picture (each garment's kind, colour, cut and length read from the picture's regions between the
 *     landmarks). The TRELLIS mesh is only a guide (its depth: his build), never drawn.
 *  3. An animal: the species' agent (its rig and coat) with the picture's colour and its size.
 *
 * Pure and three-free (node runs it: scripts/personFromPicture.mjs, test/pictureSubject.test.js; the page and the
 * 📦 Objects panel call it with what they read). The numbers: src/files/rules/pictureSubject.json.
 *
 *   meshShape(pos, idx, R)              → { legs, legShare, lengthShare, wings, height, levels } | null
 *   matchSpecies(shape, R)              → [{ id, label, distance }] nearest first
 *   parseSubject(s)                     → { kind: 'auto' | 'person' | 'animal' | 'object', species } ('animal:horse')
 *   classifySubject({ pose, shape, choice }, R) → { found: { kind, species, why }, kind, species, choice, nearest }
 *   subjectOptions(c, R)                → the choice's options: [{ value, label, found }]
 *   pictureMeasures(pose, px, R)        → the person's measures in the picture (over his height; the face's over its ears)
 *   shapePerson(pose, px, o, R)         → { body, face, looks: { skin, hair, hairColour, beard }, numbers, faceColour }
 *   dressPerson(pose, px, shaped, R)    → { garments: [{ slot, t, object, n, col, ease, cut, length }], regions, top, legs, feet }
 *   readSexAge(pose, px, shaped, face)  → the face's sex and age read (FEAT-437: a heuristic, its confidence honest)
 *   sexOptions(read)                    → the import's sex choice, the read one marked
 *   personOver(shaped, dressed, o)      → the fields put over the blank person (ai/agents.js blankPerson; o.sexAge: his
 *                                         sex and age)
 *   animalOf(id, px, o, R)              → { agent, coat, colour, size }
 *   subjectStep / shapeStep / sexAgeStep / dressStep / animalStep → the script's steps (objects/pictureSteps.js stepOf)
 *   averagePose(R, size)                → the average man's pose in a size × size picture (the mock's)
 *   mockPicture(R)                      → { px, pose }: the average man drawn by code on white (the mock's picture)
 *
 * px: { data (RGBA bytes), w, h } (the picture; its background transparent or white). pose: objects/photoPose.js's
 * { lm: [33 [x, y, visibility]] (0..1 of the picture), box, aspect }.
 */
import RULES from '../files/rules/pictureSubject.json' with { type: 'json' };
import { wholeBody } from './photoPose.js';
import { stature, BODY_FIELDS } from '../sim/body.js';
import { normalizeLayers } from '../sim/bodyLayers.js';
import { FACE_FIELDS } from '../sim/faceSculpt.js';
import { ageOf, yearsOf } from '../sim/ageYears.js';
import { SPECIES, COATS } from '../files/creatures.js';
import { stepOf, check, boundsOf } from './pictureSteps.js';
import { SEG_CLASS, classIn, classColour, hairPixels } from './photoSegment.js';
import { solveSizing } from '../sim/measure.js';
import { normalizeBody } from '../sim/body.js';
import { sexBody } from '../sim/bodyDesign.js';

export const SUBJECT_RULES = RULES;
export const SUBJECT_KINDS = ['person', 'animal', 'object'];
/** The Pose Landmarker's 33 points by name (L: the person's left). */
export const LM = { nose: 0, eyeInnerL: 1, eyeL: 2, eyeOuterL: 3, eyeInnerR: 4, eyeR: 5, eyeOuterR: 6, earL: 7, earR: 8, mouthL: 9, mouthR: 10, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20, thumbL: 21, thumbR: 22, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, footL: 31, footR: 32 };

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const rgbOf = (h) => {
  const n = parseInt(String(h).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/* ------------------------------------------------------------------ 1. the mesh's shape */

/**
 * The cells of a slice (key ix * 65536 + iz) that the mesh's surface crosses at height y: each triangle's cut by the
 * plane walked in steps under half a cell (an outline: a leg's ring, the body's). No triangles: its points within half
 * a cell of y.
 */
function sliceCells(pos, idx, y, cell, mn, S) {
  const cells = new Set();
  const put = (x, z) => cells.add(Math.floor((x - mn[0]) / cell) * 65536 + Math.floor((z - mn[2]) / cell));
  if (!idx || !idx.length) {
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1] - y) <= cell / 2) put(pos[i], pos[i + 2]);
    return cells;
  }
  const cut = [];
  for (let t = 0; t < idx.length; t += 3) {
    cut.length = 0;
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e] * 3, b = idx[t + ((e + 1) % 3)] * 3;
      const ya = pos[a + 1] - y, yb = pos[b + 1] - y;
      if ((ya < 0) === (yb < 0) || ya === yb) continue;
      const u = ya / (ya - yb);
      cut.push([pos[a] + (pos[b] - pos[a]) * u, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * u]);
    }
    if (cut.length < 2) continue;
    const [p, q] = cut;
    const n = Math.max(1, Math.min(S.maxSteps, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (0.4 * cell))));
    for (let i = 0; i <= n; i++) put(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
  }
  return cells;
}

/** A slice's connected pieces (8 neighbours), each { n, cx, cz } (its middle, in cells), at least minCells. */
function piecesOf(cells, minCells) {
  const seen = new Set(), out = [];
  for (const k of cells) {
    if (seen.has(k)) continue;
    seen.add(k);
    const q = [k];
    let n = 0, sx = 0, sz = 0;
    while (q.length) {
      const c = q.pop();
      const ix = Math.floor(c / 65536), iz = c - ix * 65536;
      n++, (sx += ix), (sz += iz);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const m = (ix + dx) * 65536 + (iz + dz);
          if (cells.has(m) && !seen.has(m)) seen.add(m), q.push(m);
        }
    }
    if (n >= minCells) out.push({ n, cx: sx / n, cz: sz / n });
  }
  return out;
}

/**
 * The mesh's shape as the species are matched by: it stands on its lowest point, y up. → { legs, legShare,
 * lengthShare, wings, height (its units), levels: [[share, pieces]] } or null (no height).
 */
export function meshShape(pos, idx = null, R = RULES) {
  const S = R.shape;
  if (!pos || pos.length < 9) return null;
  const B = boundsOf(pos);
  const H = B.size[1];
  if (!(H > 1e-9)) return null;
  const cell = S.cell * H;
  const levels = [];
  for (let k = 0; ; k++) {
    const f = S.levels.from + k * S.levels.step;
    if (f > S.levels.to + 1e-9) break;
    levels.push({ f: r3(f), P: piecesOf(sliceCells(pos, idx, B.mn[1] + f * H, cell, B.mn, S), S.minCells) });
  }
  // the legs: the most common count near the ground (one piece there: none)
  const counts = new Map();
  for (const L of levels) if (L.f <= S.baseTo + 1e-9 && L.P.length) counts.set(L.P.length, (counts.get(L.P.length) ?? 0) + 1);
  let base = 0, most = 0;
  for (const [c, m] of counts) if (m > most || (m === most && c > base)) (base = c), (most = m);
  const legs = base <= 1 ? 0 : Math.min(base, S.maxLegs);
  // each leg followed up: where two meet, or one ends, is the legs' top
  let legShare = 0;
  if (legs) {
    const start = levels.findIndex((L) => L.f <= S.baseTo + 1e-9 && L.P.length === base);
    let at = levels[start].P.map((p) => [p.cx, p.cz]);
    legShare = levels[levels.length - 1].f;
    const step = (S.trackStep * H) / cell;
    for (let k = start + 1; k < levels.length; k++) {
      const P = levels[k].P;
      const took = at.map(([x, z]) => {
        let best = -1, bd = step;
        P.forEach((p, i) => {
          const d = Math.hypot(p.cx - x, p.cz - z);
          if (d <= bd) (bd = d), (best = i);
        });
        return best;
      });
      if (took.some((i) => i < 0) || new Set(took).size < took.length) {
        legShare = levels[k].f;
        break;
      }
      at = took.map((i) => [P[i].cx, P[i].cz]);
    }
  }
  const lengthShare = Math.max(B.size[0], B.size[2]) / H;
  return { legs, legShare: r3(legShare), lengthShare: r3(lengthShare), wings: legs === 2 && lengthShare >= S.wingsSpan, height: r3(H), levels: levels.map((L) => [L.f, L.P.length]) };
}

/** The library's species nearest the shape: [{ id, label, distance }], nearest first. */
export function matchSpecies(shape, R = RULES) {
  const M = R.match;
  const out = [];
  for (const [id, sp] of Object.entries(R.species)) {
    if (id === '_') continue;
    const d =
      M.legs * Math.min(M.legsCap, Math.abs(shape.legs - sp.legs)) +
      M.legShare * Math.abs(shape.legShare - sp.legShare) +
      M.length * Math.abs(Math.log(Math.max(1e-3, shape.lengthShare) / Math.max(1e-3, sp.lengthShare))) +
      (!!shape.wings !== !!sp.wings ? M.wings : 0);
    out.push({ id, label: sp.label, distance: r3(d) });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/* ------------------------------------------------------------------ what it shows */

/** A choice: 'auto' (or none), 'person', 'animal', 'animal:<species id>', 'object'. → { kind, species }. Throws on others. */
export function parseSubject(s, R = RULES) {
  const v = String(s ?? 'auto').trim();
  if (!v || v === 'auto') return { kind: 'auto', species: null };
  const [kind, species = null] = v.split(':');
  if (!SUBJECT_KINDS.includes(kind)) throw new Error(`subject: auto, person, animal, animal:<species> or object (not "${v}")`);
  if (species && (kind !== 'animal' || !R.species[species] || species === '_')) throw new Error(`subject: no species "${species}" (${Object.keys(R.species).filter((k) => k !== '_').join(', ')})`);
  return { kind, species };
}

/**
 * What the picture shows. pose: the Pose Landmarker's (or null: none found, or it could not run); shape: meshShape's
 * (or null); choice: the user's (parseSubject's text; 'auto' the found one). → { found: { kind, species, distance, why },
 * kind, species (the chosen), choice, nearest (the species nearest first, R.match.top of them) }.
 */
export function classifySubject({ pose = null, shape = null, choice = 'auto', px = null } = {}, R = RULES) {
  const nearest = shape ? matchSpecies(shape, R) : [];
  let found;
  const hidden = pose && !wholeBody(pose) ? hiddenLegs(pose, px, R, shape) : null;
  if (pose && wholeBody(pose)) found = { kind: 'person', species: null, distance: null, why: 'a whole person found in the picture (the Pose Landmarker: shoulders, hips, knees or ankles)' };
  else if (hidden?.ok) found = { kind: 'person', species: null, distance: null, legsHidden: true, why: `a whole person found in the picture, her legs hidden (a long skirt or a gown): ${hidden.why}` };
  else if (nearest.length && nearest[0].distance <= R.match.maxDistance)
    found = { kind: 'animal', species: nearest[0].id, distance: nearest[0].distance, why: `${pose ? 'not a whole person in the picture' : 'no person found in the picture'}; the mesh's shape (${shape.legs} legs, their top at ${shape.legShare} of its height, ${shape.lengthShare} × its height long${shape.wings ? ', wings' : ''}) nearest the ${nearest[0].label}` };
  else found = { kind: 'object', species: null, distance: nearest[0]?.distance ?? null, why: `${pose ? `not a whole person in the picture${hidden ? ` (${hidden.why})` : ''}` : 'no person found in the picture'}; ${shape ? `the mesh's shape near no species (the nearest, the ${nearest[0]?.label ?? '-'}, at ${nearest[0]?.distance ?? '-'}, over ${R.match.maxDistance})` : 'no mesh to match'}` };
  const C = parseSubject(choice, R);
  const kind = C.kind === 'auto' ? found.kind : C.kind;
  const species = kind === 'animal' ? C.species ?? (found.kind === 'animal' ? found.species : nearest[0]?.id ?? Object.keys(R.species).find((k) => k !== '_')) : null;
  return { found, kind, species, choice: C.kind === 'auto' ? 'auto' : kind === 'animal' ? `animal:${species}` : kind, nearest: nearest.slice(0, R.match.top) };
}

/**
 * A person whose legs are hidden (FEAT-495, WP-GOWN2: a floor-length skirt or gown, where the Pose Landmarker places the
 * knees and ankles but is not sure of them; R.hiddenLegs): the shoulders and hips sure (at least sure), the nose seen, each
 * side's knee and ankle placed below its hip in order (any visibility), the hips to the ankles legShare (of the shoulders
 * to the hips) in range, and with pixels the subject reaching down at least to the ankles (floor of the ankles' height
 * from the bottom); the mesh (shape: meshShape's) on no more than maxMeshLegs legs. → { ok, why }.
 */
export function hiddenLegs(pose, px = null, R = RULES, shape = null) {
  const Hl = R.hiddenLegs, lm = pose?.lm;
  if (!lm) return { ok: false, why: 'no pose' };
  // (the mesh on more legs than a person's: an animal's, not a gown's)
  if (shape && shape.legs > Hl.maxMeshLegs) return { ok: false, why: `the mesh on ${shape.legs} legs` };
  const vis = (i) => lm[i]?.[2] ?? 0, y = (i) => lm[i]?.[1];
  if (![11, 12, 23, 24].every((i) => vis(i) >= Hl.sure)) return { ok: false, why: 'the shoulders or hips not sure' };
  if (vis(0) < Hl.sure) return { ok: false, why: 'no face' };
  for (const [hip, knee, ankle] of [[23, 25, 27], [24, 26, 28]]) if (!(y(knee) > y(hip) && y(ankle) > y(knee))) return { ok: false, why: 'the knees or ankles not below the hips' };
  const trunk = (y(23) + y(24)) / 2 - (y(11) + y(12)) / 2, legs = (y(27) + y(28)) / 2 - (y(23) + y(24)) / 2;
  const share = trunk > 0 ? legs / trunk : 0;
  if (share < Hl.legShare[0] || share > Hl.legShare[1]) return { ok: false, why: `the legs ${r3(share)} × the trunk, out of ${Hl.legShare.join('..')}` };
  if (px) {
    const b = subjectBounds(px, R), ankleY = Math.max(y(27), y(28)) * px.h;
    if (!b || b[3] < ankleY - Hl.floor * px.h) return { ok: false, why: 'the subject does not reach down to the ankles' };
  }
  const low = Math.max(vis(25), vis(26), vis(27), vis(28));
  return { ok: true, why: `shoulders and hips sure, the knees and ankles placed below them (seen at most ${r3(low)}), the legs ${r3(share)} × the trunk` };
}

/** The import's choice: person, each species (the nearest first), object; the found one marked. */
export function subjectOptions(c, R = RULES) {
  const isFound = (kind, sp = null) => c?.found?.kind === kind && (kind !== 'animal' || c.found.species === sp);
  const order = [...(c?.nearest ?? []).map((n) => n.id), ...Object.keys(R.species).filter((k) => k !== '_')];
  const sp = [...new Set(order)];
  return [
    { value: 'person', label: 'Person (the blank person, dressed from the picture)', found: isFound('person') },
    ...sp.map((id) => ({ value: `animal:${id}`, label: `Animal: ${R.species[id].label}`, found: isFound('animal', id) })),
    { value: 'object', label: 'Object (the mesh as it is)', found: isFound('object') },
  ];
}

/* ------------------------------------------------------------------ the picture's pixels */

const isBg = (px, i, B) => px.data[i + 3] <= B.alphaMax || (px.data[i] >= 255 - B.whiteTol && px.data[i + 1] >= 255 - B.whiteTol && px.data[i + 2] >= 255 - B.whiteTol);
const bgAt = (px, x, y, B) => {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= px.w || yi >= px.h) return true;
  return isBg(px, (yi * px.w + xi) * 4, B);
};
/** The median of each channel. */
function median(cols) {
  if (!cols.length) return null;
  return [0, 1, 2].map((k) => {
    const v = cols.map((c) => c[k]).sort((a, b) => a - b);
    return v[v.length >> 1];
  });
}
/** The subject's bounds in pixels: [x0, y0, x1, y1] (null: none). */
export function subjectBounds(px, R = RULES) {
  let x0 = px.w, y0 = px.h, x1 = -1, y1 = -1;
  for (let y = 0; y < px.h; y++)
    for (let x = 0; x < px.w; x++)
      if (!isBg(px, (y * px.w + x) * 4, R.background)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}
/**
 * A strip of the picture from a to b (pixels), t0..t1 of the way, half px each side: { col (its subject pixels' median,
 * RGB) | null, n (subject pixels), total, share }.
 */
export function stripColour(px, a, b, t, half, R = RULES) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!px || !(len > 0)) return { col: null, n: 0, total: 0, share: 0 };
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const along = Math.max(2, Math.min(64, Math.ceil(len * (t[1] - t[0])))), across = Math.max(1, Math.min(24, Math.ceil(2 * half)));
  const cols = [];
  // (FEAT-495, WP-GOWN3: the picture's classes (px.seg, objects/photoSegment.js): its skin's, its clothes' and its hair's pixels
  // apart, the background's never; the strip's colour then its clothes' or its skin's, whichever has more of it)
  const seg = px.seg?.w === px.w && px.seg?.h === px.h ? px.seg : null;
  const by = seg ? { skin: [], cloth: [], hair: [] } : null;
  let total = 0;
  for (let i = 0; i <= along; i++) {
    const s = (t[0] + ((t[1] - t[0]) * i) / along) * len;
    for (let j = 0; j <= across; j++) {
      const o = across ? -half + (2 * half * j) / across : 0;
      const x = a[0] + ux * s - uy * o, y = a[1] + uy * s + ux * o;
      total++;
      if (bgAt(px, x, y, R.background)) continue;
      const p = Math.round(y) * px.w + Math.round(x), k = p * 4;
      const c = [px.data[k], px.data[k + 1], px.data[k + 2]];
      if (by) {
        const cl = seg.cls[p];
        if (cl === SEG_CLASS.background) continue;
        (cl === SEG_CLASS.hair ? by.hair : cl === SEG_CLASS.bodySkin || cl === SEG_CLASS.faceSkin ? by.skin : by.cloth).push(c);
      }
      cols.push(c);
    }
  }
  const out = { col: median(cols), n: cols.length, total, share: r3(cols.length / Math.max(1, total)) };
  if (by) {
    const n = Math.max(1, cols.length);
    Object.assign(out, { skinShare: r3(by.skin.length / n), clothShare: r3(by.cloth.length / n), hairShare: r3(by.hair.length / n) });
    out.col = median(by.cloth.length >= by.skin.length ? (by.cloth.length ? by.cloth : by.hair) : by.skin);
    out.classSkin = by.skin.length > by.cloth.length;
  }
  return out;
}
/** A box's colour (x0, y0, x1, y1 in pixels): stripColour's. */
function boxColour(px, x0, y0, x1, y1, R) {
  const mx = (x0 + x1) / 2;
  return stripColour(px, [mx, y0], [mx, y1], [0, 1], Math.abs(x1 - x0) / 2, R);
}
/** The silhouette's width (px) across c along the unit direction d: out each way till the background (0: c is background). */
function widthAcross(px, c, d, maxPx, R) {
  if (!px || bgAt(px, c[0], c[1], R.background)) return 0;
  let w = 0;
  for (const s of [1, -1])
    for (let k = 1; k <= maxPx; k++) {
      if (bgAt(px, c[0] + d[0] * k * s, c[1] + d[1] * k * s, R.background)) break;
      w++;
    }
  return w + 1;
}

/** The share of a strip's subject pixels (stripColour's strip) that pass test(rgb). */
export function stripShare(px, a, b, t, half, test, R = RULES) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!px || !(len > 0)) return 0;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const along = Math.max(2, Math.min(64, Math.ceil(len * (t[1] - t[0])))), across = Math.max(1, Math.min(24, Math.ceil(2 * half)));
  let n = 0, yes = 0;
  // (FEAT-495, WP-GOWN3: test(rgb, its class) when the picture's classes are read: px.seg; -1 without; its background skipped)
  const seg = px.seg?.w === px.w && px.seg?.h === px.h ? px.seg : null;
  for (let i = 0; i <= along; i++) {
    const sv = (t[0] + ((t[1] - t[0]) * i) / along) * len;
    for (let j = 0; j <= across; j++) {
      const o = -half + (2 * half * j) / across;
      const x = a[0] + ux * sv - uy * o, y = a[1] + uy * sv + ux * o;
      if (bgAt(px, x, y, R.background)) continue;
      const p = Math.round(y) * px.w + Math.round(x), k = p * 4;
      if (seg && seg.cls[p] === SEG_CLASS.background) continue;
      n++;
      if (test([px.data[k], px.data[k + 1], px.data[k + 2]], seg ? seg.cls[p] : -1)) yes++;
    }
  }
  return n ? r3(yes / n) : 0;
}

/**
 * A thin line across a strip (WP-SCRIPTRUN1: a strap a few pixels wide over a bare shoulder, which the picture's classes
 * read as skin): the share of the strip's lines along a → b (each at its offset across it) in which at least one pixel
 * passes test(rgb) by its colour alone. A strap crossing the strip crosses every line; bare skin none.
 */
export function stripCross(px, a, b, t, half, test, R = RULES) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!px || !(len > 0)) return 0;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const along = Math.max(2, Math.min(256, Math.ceil(len * (t[1] - t[0])))), across = Math.max(1, Math.min(24, Math.ceil(2 * half)));
  let n = 0, yes = 0;
  for (let j = 0; j <= across; j++) {
    const o = -half + (2 * half * j) / across;
    let seen = 0, hit = false;
    for (let i = 0; i <= along && !hit; i++) {
      const sv = (t[0] + ((t[1] - t[0]) * i) / along) * len;
      const x = a[0] + ux * sv - uy * o, y = a[1] + uy * sv + ux * o;
      if (bgAt(px, x, y, R.background)) continue;
      seen++;
      const k = (Math.round(y) * px.w + Math.round(x)) * 4;
      if (test([px.data[k], px.data[k + 1], px.data[k + 2]])) hit = true;
    }
    if (seen) (n++, hit && yes++);
  }
  return n ? r3(yes / n) : 0;
}

/**
 * A picture with a background (FEAT-495, WP-GOWN2): the subject cut out first, onto white (as TRELLIS is given it and the
 * readings take it). Its border not white nor transparent (R.cut.whiteBorder of it at most): the background flooded in from
 * the border, a pixel taken while it is within R.cut.step of its neighbour's colour (a wall's gradient, a floor's), then
 * of what is left only the largest piece kept (8 neighbours: the subject; a window or a picture on the wall dropped).
 * → { px (a new picture, or the same when it was on white), cut (whether it was cut), share (of the picture taken away) }.
 */
export function backgroundCut(px, R = RULES) {
  const B = R.background, C = R.cut, w = px.w, h = px.h, N = w * h;
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const onWhite = border.filter((i) => isBg(px, i * 4, B)).length / border.length;
  if (onWhite >= C.whiteBorder) return { px, cut: false, share: 0 };
  const D = px.data, gone = new Uint8Array(N), q = new Int32Array(N);
  let qh = 0, qt = 0;
  for (const i of border) if (!gone[i]) (gone[i] = 1), (q[qt++] = i);
  const near = (i, j) => Math.max(Math.abs(D[i * 4] - D[j * 4]), Math.abs(D[i * 4 + 1] - D[j * 4 + 1]), Math.abs(D[i * 4 + 2] - D[j * 4 + 2])) <= C.step || isBg(px, j * 4, B);
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (!gone[j] && near(i, j)) (gone[j] = 1), (q[qt++] = j);
    }
  }
  // (of what is left, the largest piece: the subject)
  const piece = new Int32Array(N).fill(-1);
  let best = -1, bestN = 0, id = 0;
  for (let s0 = 0; s0 < N; s0++) {
    if (gone[s0] || piece[s0] >= 0) continue;
    qh = qt = 0;
    q[qt++] = s0;
    piece[s0] = id;
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (!gone[j] && piece[j] < 0) (piece[j] = id), (q[qt++] = j);
        }
    }
    if (qt > bestN) (bestN = qt), (best = id);
    id++;
  }
  const out = new Uint8Array(D);
  let taken = 0;
  for (let i = 0; i < N; i++)
    if (piece[i] !== best) {
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = 255;
      taken++;
    }
  // (too little left to be the subject: the flood ran into it; the picture kept as it was)
  if (bestN < C.minKeep * N) return { px, cut: false, share: 0, failed: true };
  return { px: { data: out, w, h }, cut: true, share: r3(taken / N) };
}

/* ------------------------------------------------------------------ the person's measures */

/** The pose's points in pixels by name, with the middles (shoulderMid, hipMid, kneeMid, ankleMid, eyeMid, mouthMid, earMid). */
export function posePoints(pose, w, h) {
  const P = {};
  for (const [n, i] of Object.entries(LM)) P[n] = [pose.lm[i][0] * w, pose.lm[i][1] * h];
  const mid = (a, b) => [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2];
  Object.assign(P, { shoulderMid: mid('shoulderL', 'shoulderR'), hipMid: mid('hipL', 'hipR'), kneeMid: mid('kneeL', 'kneeR'), ankleMid: mid('ankleL', 'ankleR'), eyeMid: mid('eyeL', 'eyeR'), mouthMid: mid('mouthL', 'mouthR'), earMid: mid('earL', 'earR') });
  return P;
}
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const perp = (a, b) => {
  const l = D(a, b) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
};

/** The average man's pose in a size × size picture (as the mock draws him): { pose, k (px a metre), top (px) }. */
export function averagePose(R = RULES, size = R.mock.size) {
  const A = R.person.average;
  const k = (size * (1 - 2 * R.mock.margin)) / A.stature;
  const top = size * R.mock.margin;
  const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
  for (const [n, i] of Object.entries(LM)) {
    const j = A.joints[n];
    if (j) lm[i] = [Math.round(((size / 2 + j[0] * k) / size) * 1e6) / 1e6, Math.round(((top + (A.stature - j[1]) * k) / size) * 1e6) / 1e6, 1];
  }
  return { pose: { lm, box: [0, 0, 1, 1], aspect: 1 }, k, top, size };
}

/**
 * The person's measures in the picture: lengths over his height in it (the subject's bounds; without pixels, from the
 * landmarks by the average man's proportions), the face's over its ears' span, the silhouette's widths over his height.
 * o.heightPx: his height in pixels (else from px). → { heightPx, shoulders, hips, upperArm, foreArm, thigh, shin, torso,
 * head, eyeSpacing, eyeSize, mouthWidth, noseLength, faceWidth, widths: { waist, thigh, shin } (null: no pixels) }.
 */
export function pictureMeasures(pose, px, R = RULES, o = {}) {
  const w = px?.w ?? o.w ?? 1, h = px?.h ?? o.h ?? 1;
  const P = posePoints(pose, w, h);
  const A = R.person.average;
  let heightPx = o.heightPx ?? null, top = null;
  if (heightPx == null && px) {
    const b = subjectBounds(px, R);
    if (b) (heightPx = b[3] - b[1]), (top = b[1]);
  }
  // (no pixels: the nose-to-ankle way over the average man's share of his height)
  if (!heightPx) heightPx = (P.ankleMid[1] - P.nose[1]) / ((A.joints.nose[1] - A.joints.ankleL[1]) / A.stature);
  // (the soles below the ankles by the average man's share; the top his height above them)
  if (top == null) top = P.ankleMid[1] + heightPx * (A.joints.ankleL[1] / A.stature) - heightPx;
  const H = Math.max(1, heightPx);
  const two = (a, b) => (D(P[a + 'L'], P[b + 'L']) + D(P[a + 'R'], P[b + 'R'])) / 2;
  const earSpan = Math.max(1e-6, D(P.earL, P.earR));
  const eyeW = (D(P.eyeInnerL, P.eyeOuterL) + D(P.eyeInnerR, P.eyeOuterR)) / 2;
  const m = {
    heightPx: r3(heightPx),
    top: r3(top),
    shoulders: D(P.shoulderL, P.shoulderR) / H,
    hips: D(P.hipL, P.hipR) / H,
    upperArm: two('shoulder', 'elbow') / H,
    foreArm: two('elbow', 'wrist') / H,
    thigh: two('hip', 'knee') / H,
    shin: two('knee', 'ankle') / H,
    torso: D(P.shoulderMid, P.hipMid) / H,
    head: (P.shoulderMid[1] - top) / H,
    eyeSpacing: D(P.eyeL, P.eyeR) / earSpan,
    eyeSize: eyeW / earSpan,
    mouthWidth: D(P.mouthL, P.mouthR) / earSpan,
    noseLength: (P.nose[1] - P.eyeMid[1]) / Math.max(1e-6, P.mouthMid[1] - P.eyeMid[1]),
    faceWidth: earSpan / Math.max(1e-6, D(P.shoulderL, P.shoulderR)),
    widths: null,
  };
  if (px) {
    const M = R.person.measureAt;
    const sideways = [1, 0];
    const across = (a, b, t) => {
      const c = lerp2(a, b, t);
      return widthAcross(px, c, Math.abs(perp(a, b)[0]) > 0.5 ? perp(a, b) : sideways, Math.round(0.4 * H), R) / H;
    };
    m.widths = {
      waist: widthAcross(px, lerp2(P.shoulderMid, P.hipMid, M.waist), sideways, Math.round(0.4 * H), R) / H,
      thigh: (across(P.hipL, P.kneeL, M.thigh) + across(P.hipR, P.kneeR, M.thigh)) / 2,
      shin: (across(P.kneeL, P.ankleL, M.shin) + across(P.kneeR, P.ankleR, M.shin)) / 2,
      // (WP-SCRIPTRUN1: the bust's width, across the chest below the shoulders)
      bust: widthAcross(px, lerp2(P.shoulderMid, P.hipMid, M.bust), sideways, Math.round(0.4 * H), R) / H,
    };
    // (WP-SCRIPTRUN1: the legs joined by what she wears between them, a skirt or a long dress (its clothes, not her
    // skin or the background, half way between the two legs): their silhouette is the garment's, not her legs')
    const seg = px.seg?.w === px.w && px.seg?.h === px.h ? px.seg : null;
    const joined = (a, b) => {
      const [x, y] = lerp2(a, b, 0.5);
      if (bgAt(px, x, y, R.background)) return false;
      return !seg || seg.cls[Math.round(y) * px.w + Math.round(x)] === SEG_CLASS.clothes;
    };
    m.legsJoined = { thigh: joined(lerp2(P.hipL, P.kneeL, M.thigh), lerp2(P.hipR, P.kneeR, M.thigh)), shin: joined(lerp2(P.kneeL, P.ankleL, M.shin), lerp2(P.kneeR, P.ankleR, M.shin)) };
  }
  for (const k of Object.keys(m)) if (typeof m[k] === 'number' && k !== 'heightPx' && k !== 'top') m[k] = Math.round(m[k] * 1e4) / 1e4;
  if (m.widths) for (const k of Object.keys(m.widths)) m.widths[k] = Math.round(m.widths[k] * 1e4) / 1e4;
  return m;
}
/** The average man's measures (the pose's from his joints, his widths from his own). */
export function averageMeasures(R = RULES) {
  const A = averagePose(R);
  const m = pictureMeasures(A.pose, null, R, { w: A.size, h: A.size, heightPx: A.k * R.person.average.stature });
  m.widths = Object.fromEntries(Object.entries(R.person.average.widths).map(([k, v]) => [k, v / R.person.average.stature]));
  return m;
}

/* ------------------------------------------------------------------ 2. a person: shaped */

const LENGTHS = ['head', 'neck', 'chest', 'waist', 'shoulders', 'hips', 'upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot'];
/** The skin tone (ai/agents.js LOOKS.skin) nearest a colour. */
export function skinTone(col, R = RULES) {
  let best = 'medium', bd = Infinity;
  for (const [k, h] of Object.entries(R.person.skinTones)) {
    const d = dist3(col, rgbOf(h));
    if (d < bd) (bd = d), (best = k);
  }
  return best;
}

/**
 * The blank person shaped by the picture. o: { height (m), guide (the TRELLIS mesh's size: { width, depth, height },
 * objects/pictureSteps.js sizeStep's; or null) }. → { body (sim/body.js factors), face (sim/faceSculpt.js sliders) |
 * null, looks: { skin, hair, hairColour, beard }, faceColour (RGB | null), numbers }.
 */
export function shapePerson(pose, px, o = {}, R = RULES) {
  const PR = R.person;
  const height = o.height ?? PR.height;
  const m = pictureMeasures(pose, px, R);
  const a = averageMeasures(R);
  const ratio = (k) => (a[k] > 0 && Number.isFinite(m[k]) ? m[k] / a[k] : 1);
  // the build: the silhouette's waist (when the pixels are read), and the TRELLIS mesh's depth as a guide
  const fromPicture = m.widths ? m.widths.waist / a.widths.waist : 1;
  const fromGuide = o.guide?.depth && o.guide?.height ? o.guide.depth / o.guide.height / PR.guide.depthShare : null;
  const build = fromGuide == null ? fromPicture : (1 - PR.guide.weight) * fromPicture + PR.guide.weight * fromGuide;
  // (the legs' widths from their silhouette, unless a skirt or a long dress joins them there: then the build's, WP-SCRIPTRUN1)
  const legOf = (k) => (m.widths && !m.legsJoined?.[k] ? m.widths[k] / a.widths[k] : build);
  const legW = m.widths ? (legOf('thigh') + legOf('shin')) / 2 : build;
  const B = {
    head: ratio('head'), neck: 1, chest: ratio('torso'), waist: ratio('torso'), shoulders: ratio('shoulders'), hips: ratio('hips'),
    upperArm: ratio('upperArm'), foreArm: ratio('foreArm'), hand: 1, thigh: ratio('thigh'), shin: ratio('shin'), foot: 1,
    torsoW: build, neckW: build, upperArmW: build, foreArmW: build, thighW: legW, shinW: legW,
  };
  // his height: every length scaled so his stature is it
  const s = height / stature(B);
  for (const k of LENGTHS) B[k] *= s;
  const body = { preset: 'average' };
  let clamped = 0;
  for (const [k, v] of Object.entries(B)) {
    const F = BODY_FIELDS[k];
    const c = clamp(v, F.min, F.max);
    if (Math.abs(c - v) > 1e-6) clamped++;
    body[k] = r3(c);
  }
  // the face's proportions from its landmarks
  const face = {};
  for (const k of ['eyeSpacing', 'eyeSize', 'mouthWidth', 'noseLength', 'faceWidth']) {
    const F = FACE_FIELDS[k];
    const v = r2(clamp(PR.face.gain * (ratio(k) - 1), F.min, F.max));
    if (v) face[k] = v;
  }
  // the skin: the face between the nose and the mouth
  const P = posePoints(pose, px?.w ?? 1, px?.h ?? 1);
  const eyeD = D(P.eyeL, P.eyeR);
  const fc = px ? stripColour(px, P.nose, P.mouthMid, [0.2, 0.8], 0.25 * eyeD, R) : { col: null };
  const faceColour = fc.col;
  // (FEAT-495, WP-SCRIPTRUN2: with the picture's classes, her skin's lit pixels, body and face: PR.skinSeen)
  // (FEAT-495, WP-SCRIPTRUN2: her torso's widths from the front on her clothes' class: the script fits the made body to them)
  const torso = px ? torsoWidths(px, P, m.heightPx, height, R) : null;
  // (FEAT-495, WP-SCRIPTRUN3: her bare arms' widths from the front on her skin's class: the script fits the made arms to them)
  const arms = px ? armWidths(px, P, m.heightPx, height, R) : null;
  const skinSeen = px?.seg && PR.skinSeen ? classColour(px, px.seg, [SEG_CLASS.bodySkin, SEG_CLASS.faceSkin], null, PR.skinSeen) : null;
  const looks = { skin: skinSeen ? skinTone(skinSeen, R) : faceColour ? skinTone(faceColour, R) : 'medium' };
  // the hair: the top of the head
  const Hh = PR.hair, tol = R.dress.skinTol;
  // (FEAT-495: from the side the ears are one over the other: their span at least earMin of his height)
  const earSpan = Math.max(D(P.earL, P.earR), (Hh.earMin ?? 0) * m.heightPx);
  let hairRead = null;
  if (px?.seg && px.seg.w === px.w && px.seg.h === px.h) {
    // (FEAT-495, WP-GOWN3: her hair from its own class, joined to her head: its colour, its reach, its length and waves)
    hairRead = segHair(px, P, m, earSpan, height, R);
    Object.assign(looks, hairRead.looks);
  } else if (px && faceColour) {
    const x0 = P.nose[0] - earSpan / 2, x1 = P.nose[0] + earSpan / 2;
    const top = Math.max(0, m.top);
    const hc = boxColour(px, x0, top, x1, top + Hh.hairTo * (P.eyeMid[1] - top), R);
    const bald = !hc.col || hc.share < Hh.minShare || dist3(hc.col, faceColour) <= tol;
    looks.hair = bald ? 'none' : 'short';
    if (!bald) {
      looks.hairColour = hex(hc.col);
      // long: the strips beside the neck below the ears in its colour
      const yTo = P.earMid[1] + Hh.longTo * (P.shoulderMid[1] - P.earMid[1]);
      // (FEAT-495: either side's strip enough: from three quarters or the side the hair falls down one side, behind)
      let same = 0, all = 0, oneSide = 0;
      for (const side of [1, -1]) {
        const e = side > 0 ? (P.earL[0] > P.earR[0] ? P.earL : P.earR) : P.earL[0] > P.earR[0] ? P.earR : P.earL;
        const s2 = stripColour(px, [e[0] + (side * Hh.longOut * earSpan) / 2, e[1]], [e[0] + (side * Hh.longOut * earSpan) / 2, yTo], [0, 1], (Hh.longOut * earSpan) / 2, R);
        all += s2.total;
        if (s2.col && dist3(s2.col, hc.col) <= R.dress.sameTol) (same += s2.n), (oneSide = Math.max(oneSide, s2.n / Math.max(1, s2.total)));
      }
      if (same / Math.max(1, all) >= Hh.longShare || oneSide >= Hh.longOneSide) looks.hair = hairWaves(px, P, hc.col, m, height, R) >= Hh.wavyAmp ? 'longWavy' : 'long';
      // a beard: the chin in the hair's colour
      const nm = P.mouthMid[1] - P.nose[1];
      const mw = D(P.mouthL, P.mouthR);
      const ch = boxColour(px, P.mouthMid[0] - mw / 2, P.mouthMid[1] + Hh.chinFrom * nm, P.mouthMid[0] + mw / 2, P.mouthMid[1] + Hh.chinTo * nm, R);
      looks.beard = ch.col && dist3(ch.col, faceColour) > tol && dist3(ch.col, hc.col) <= R.dress.sameTol ? 'full' : 'clean';
    }
  }
  return {
    body,
    face: Object.keys(face).length ? face : null,
    looks,
    faceColour,
    skinSeen,
    numbers: { height, ...(torso ? { torso } : {}), ...(arms ? { arms } : {}), ...(skinSeen ? { skinSeen: hex(skinSeen), skin: looks.skin } : {}), stature: r3(stature(body)), build: r3(build), fromPicture: r3(fromPicture), fromGuide: fromGuide == null ? null : r3(fromGuide), clamped, measures: m, ...(hairRead ? { hair: hairRead.numbers } : {}) },
  };
}

/** A piecewise line through knots [[x, y], …] (flat outside). */
const knotLine = (K, x) => {
  if (!K?.length) return 0;
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (x <= K[i][0]) return K[i - 1][1] + ((K[i][1] - K[i - 1][1]) * (x - K[i - 1][0])) / Math.max(1e-9, K[i][0] - K[i - 1][0]);
  return K[K.length - 1][1];
};
/**
 * Her hair from the picture's classes (FEAT-495, WP-GOWN3; px.seg: objects/photoSegment.js; rules segment.hair): the hair
 * pixels joined to those by her head (headPad of the ears' span round it, from her top to below her ears), so hair-like
 * leaves are never hers; none when under minShare of the top of her head (to the eyes) is hair. Its colour their median,
 * its root's and its tip's (the top and the bottom rootTip of its height); its reach by its lowest row (her ears, neck,
 * shoulders, chest, waist, hips); long past the shoulders (longPast of her head's height), long and wavy when its edge
 * waves (hairWaves on its own pixels) at least the person's wavyAmp; its length the crown to its lowest row (m), its curl
 * by the waves (knots). → { looks: { hair, hairColour, groom }, numbers }.
 */
export function segHair(px, P, m, earSpan, height, R = RULES) {
  const seg = px.seg, G = R.segment.hair, Hh = R.person.hair, H = m.heightPx, perM = H / height;
  const top = Math.max(0, m.top);
  const cx = (P.nose[0] + P.earMid[0]) / 2, half = (0.5 + G.headPad) * earSpan;
  const y1 = P.earMid[1] + 0.5 * (P.shoulderMid[1] - P.earMid[1]);
  const seeds = [];
  for (let y = Math.max(0, Math.floor(top - 0.02 * H)); y < Math.min(px.h, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(cx - half)); x < Math.min(px.w, Math.ceil(cx + half)); x++) if (seg.cls[y * px.w + x] === SEG_CLASS.hair) seeds.push(y * px.w + x);
  const crown = classIn(seg, P.nose[0] - earSpan / 2, top, P.nose[0] + earSpan / 2, top + Hh.hairTo * (P.eyeMid[1] - top));
  const crownShare = crown.n ? crown.counts[SEG_CLASS.hair] / Math.max(1, crown.n - crown.counts[SEG_CLASS.background]) : 0;
  const numbers = { from: 'the picture\'s classes (MediaPipe\'s Image Segmenter)', crownShare: r3(crownShare), pixels: 0 };
  if (!seeds.length || crownShare < G.minShare) return { looks: { hair: 'none' }, numbers };
  const mask = hairPixels(seg, seeds);
  let y0 = px.h, yB = -1, n = 0;
  for (let y = 0; y < px.h; y++) {
    let row = 0;
    for (let x = 0; x < px.w; x++) row += mask[y * px.w + x];
    if (row) y0 = Math.min(y0, y);
    if (row >= 3) yB = y;
    n += row;
  }
  numbers.pixels = n;
  const keep = (i) => mask[i] === 1;
  const seen = classColour(px, seg, [SEG_CLASS.hair], keep, G.lum) ?? [96, 72, 48];
  const span = Math.max(1, yB - y0);
  const col = hairPigment(seen, G.pigment);
  const root = hairPigment(classColour(px, seg, [SEG_CLASS.hair], (i) => keep(i) && Math.floor(i / px.w) <= y0 + G.rootTip * span, G.lum) ?? seen, G.pigment);
  // (its ends' colour from their lighter strands, the shadowed ones between them left out: sun-lightened ends, a balayage,
  // read as dark as the roots otherwise; WP-SCRIPTRUN1)
  const tip0 = hairPigment(classColour(px, seg, [SEG_CLASS.hair], (i) => keep(i) && Math.floor(i / px.w) >= yB - G.rootTip * span, G.tipLum ?? G.lum) ?? seen, G.pigment);
  // (ends lighter than the roots read lighter still: the segmenter leaves the lightest strands out; WP-SCRIPTRUN2)
  const tip = tipLifted(root, tip0, G.tipLift);
  const yS = P.shoulderMid[1], yH = P.hipMid[1];
  const marks = [['hips', yH], ['waist', yS + G.waist * (yH - yS)], ['chest', yS + G.chest * (yH - yS)], ['shoulders', yS], ['neck', P.earMid[1] + 0.5 * (yS - P.earMid[1])]];
  const reach = marks.find(([, y]) => yB >= y)?.[0] ?? 'ears';
  const long = yB >= yS + G.longPast * Math.max(1, yS - top);
  const waves = long ? hairWaves(px, P, null, m, height, R, (k) => mask[k >> 2] === 1) : 0;
  const len = r2((yB - top) / perM);
  const curl = r2(knotLine(G.curl, waves));
  const hair = long ? (waves >= Hh.wavyAmp ? 'longWavy' : 'long') : 'short';
  Object.assign(numbers, { reach, length: len, waves, curl, style: hair, seen: hex(seen), colour: hex(col), root: hex(root), tipSeen: hex(tip0), tip: hex(tip) });
  // (grown as her groom: its length, curl and colours root to tip over the style's: operator/hairGroom.js, sim/groom.js)
  const groom = { v: 1, regions: { scalp: { len, curl, ...(Number.isFinite(G.clump) ? { clump: G.clump } : {}), root: hex(root), tip: hex(tip) } } };
  return { looks: { hair, hairColour: hex(col), beard: 'clean', groom }, numbers };
}

/**
 * The ends' colour lifted where they read lighter than the roots (FEAT-495, WP-SCRIPTRUN2; pictureSubject.json
 * segment.hair.tipLift { from, l, max }): an ombre, a balayage, sun-lightened ends, their lightest strands missed by the
 * segmenter, made lighter by l (HSL lightness, at most max), hue and saturation kept. Ends no lighter: as read. → [r, g, b]
 */
export function tipLifted(root, tip, lift) {
  if (!lift) return tip;
  const L = (c) => (Math.max(...c) + Math.min(...c)) / 510;
  const l0 = L(tip);
  if (l0 - L(root) < lift.from) return tip;
  const l1 = Math.min(lift.max, l0 + lift.l);
  if (l1 <= l0) return tip;
  // (towards white keeping the hue and saturation: each channel moved as HSL lightness moves it)
  const k = l0 >= 0.5 ? (1 - l1) / (1 - l0) : null;
  return tip.map((v) => {
    const u = v / 255;
    const w = k != null ? 1 - (1 - u) * k : l1 <= 0.5 ? u * (l1 / l0) : 1 - (1 - u * (0.5 / l0)) * ((1 - l1) / 0.5);
    return Math.round(Math.max(0, Math.min(1, w)) * 255);
  });
}

/**
 * A hair colour as the picture shows it (lit by its light: a sunset's warm grey) made a hair's own (FEAT-495, WP-GOWN3; the
 * user: the blond hair read as grey): its hue kept within natural hair's (pg.hue, degrees: from red-brown to golden), its
 * saturation at least pg.minSat, its lightness as seen; a grey (saturation under pg.greyBelow) left grey. rgb → [r, g, b].
 */
export function hairPigment(rgb, pg) {
  if (!pg) return rgb;
  const [r, g, b] = rgb.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s0 = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s0 < pg.greyBelow) return rgb;
  let h = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  h = h > 270 ? pg.hue[0] : Math.min(pg.hue[1], Math.max(pg.hue[0], h));
  const s = Math.max(s0, pg.minSat), C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m0 = l - C / 2;
  const [a1, b1, c1] = h < 60 ? [C, X, 0] : [X, C, 0];
  return [a1, b1, c1].map((v) => Math.round(Math.min(1, Math.max(0, v + m0)) * 255));
}

/**
 * How much long hair's edges wave (FEAT-495, WP-GOWN2; m): down from below the ears (wavyFrom of the way to the shoulders)
 * to wavyTo past them, the outermost pixel of the hair's colour each row each side; its wobble about its own moving mean
 * (over wavyWindow m), root mean square, the larger side's (a side with at least wavyRows rows).
 */
export function hairWaves(px, P, hairCol, m, height, R = RULES, isHair = null) {
  const Hh = R.person.hair, H = m.heightPx, perM = H / height;
  const y0 = Math.round(P.earMid[1] + Hh.wavyFrom * (P.shoulderMid[1] - P.earMid[1])), y1 = Math.round(P.shoulderMid[1] + Hh.wavyTo * perM);
  const reach = Math.round(Hh.wavyReach * perM), cx = P.earMid[0];
  let best = 0;
  for (const side of [1, -1]) {
    const xs = [];
    for (let y = Math.max(0, y0); y <= Math.min(px.h - 1, y1); y++) {
      let out = null;
      for (let d = reach; d >= 0; d--) {
        const x = Math.round(cx + side * d);
        if (x < 0 || x >= px.w) continue;
        const k = (y * px.w + x) * 4;
        if (isBg(px, k, R.background)) continue;
        if (isHair ? isHair(k) : dist3([px.data[k], px.data[k + 1], px.data[k + 2]], hairCol) <= R.dress.sameTol) {
          out = d;
          break;
        }
      }
      if (out != null) xs.push(out);
      else if (xs.length) break;
    }
    if (xs.length < Hh.wavyRows) continue;
    const win = Math.max(2, Math.round((Hh.wavyWindow * perM) / 2));
    let ss = 0, n = 0;
    for (let i = win; i < xs.length - win; i++) {
      let mean = 0;
      for (let j = i - win; j <= i + win; j++) mean += xs[j];
      mean /= 2 * win + 1;
      ss += (xs[i] - mean) ** 2;
      n++;
    }
    if (n) best = Math.max(best, Math.sqrt(ss / n) / perM);
  }
  return r3(best * 1000) / 1000;
}

/* ------------------------------------------------------------------ 2. a person: the face's sex and age (FEAT-437) */

/** A piecewise line through knots [[x, y], …] at x (flat outside). */
function knotsAt(K, x) {
  if (!K?.length || !Number.isFinite(x)) return 0;
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (x <= K[i][0]) return K[i - 1][1] + ((K[i][1] - K[i - 1][1]) * (x - K[i - 1][0])) / Math.max(1e-9, K[i][0] - K[i - 1][0]);
  return K[K.length - 1][1];
}
/** A colour's saturation and value (HSV, 0..1). */
function satVal(c) {
  const mx = Math.max(...c) / 255, mn = Math.min(...c) / 255;
  return { sat: mx > 0 ? (mx - mn) / mx : 0, val: mx };
}
/** The cheeks' skin's roughness: the mean |Laplacian| of the luminance over 255, over pixels near the face's colour (null: none read). */
function cheekRoughness(px, P, faceColour, R) {
  const tol = R.dress.skinTol, lum = (k) => 0.299 * px.data[k] + 0.587 * px.data[k + 1] + 0.114 * px.data[k + 2];
  const skin = (x, y) => {
    if (x < 1 || y < 1 || x >= px.w - 1 || y >= px.h - 1 || bgAt(px, x, y, R.background)) return false;
    const k = (y * px.w + x) * 4;
    return dist3([px.data[k], px.data[k + 1], px.data[k + 2]], faceColour) <= tol;
  };
  const d = P.mouthMid[1] - P.eyeMid[1];
  let sum = 0, n = 0;
  for (const [outer, eye] of [[P.eyeOuterL, P.eyeL], [P.eyeOuterR, P.eyeR]]) {
    const x0 = Math.round(Math.min(outer[0], eye[0])), x1 = Math.round(Math.max(outer[0], eye[0]));
    const y0 = Math.round(P.eyeMid[1] + 0.35 * d), y1 = Math.round(P.eyeMid[1] + 0.8 * d);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!skin(x, y) || !skin(x - 1, y) || !skin(x + 1, y) || !skin(x, y - 1) || !skin(x, y + 1)) continue;
        const k = (y * px.w + x) * 4, w = px.w * 4;
        sum += Math.abs(4 * lum(k) - lum(k - 4) - lum(k + 4) - lum(k - w) - lum(k + w));
        n++;
      }
  }
  return n ? sum / n / 255 : null;
}
/**
 * The face's sex and age read from the picture (R.sexAge, a heuristic with an honest confidence: no open-licence classifier
 * was found). pose: the Pose Landmarker's; px: the picture (or null); shaped: shapePerson's (its hair, beard, face colour,
 * measures); face: the Face Landmarker's points ({ lm: [[x, y], …478] 0..1 of the picture }) or null. → { sex ('male' |
 * 'female'), pMale, sexConfidence (0..1), sexSure ('sure' | 'unsure' | 'a guess'), ageYears, ageRange [lo, hi],
 * ageConfidence (0..1), child, cues: [{ cue, value, effect }], from ('pose' | 'pose+face') }.
 */
export function readSexAge(pose, px, shaped, face = null, R = RULES) {
  const S = R.sexAge.sex, G = R.sexAge.age;
  const cues = [];
  const capped = (C, ratio) => clamp(C.gain * (ratio - C.mid), -C.cap, C.cap);
  // the sex: a score towards a man
  let score = S.bias;
  if (shaped?.looks?.beard === 'full') (score += S.beard), cues.push({ cue: 'a beard', value: 'full', effect: S.beard });
  if (shaped?.looks?.hair === 'long') (score += S.longHair), cues.push({ cue: 'long hair', value: 'long', effect: S.longHair });
  const m = shaped?.numbers?.measures ?? pictureMeasures(pose, px, R);
  if (m.hips > 0 && m.shoulders > 0) {
    const r = m.shoulders / m.hips, e = capped(S.shoulderHip, r);
    score += e;
    cues.push({ cue: 'shoulders over hips', value: r3(r), effect: r3(e) });
  }
  const F = Array.isArray(face?.lm) && face.lm.length >= 468 ? face.lm : null;
  if (F) {
    const w = px?.w ?? 1, h = px?.h ?? 1, I = S.points;
    const p = (k) => [F[I[k]][0] * w, F[I[k]][1] * h];
    const faceH = Math.max(1e-6, D(p('top'), p('chin')));
    const ratios = {
      jaw: D(p('jawL'), p('jawR')) / Math.max(1e-6, D(p('cheekL'), p('cheekR'))),
      brow: ((p('lidL')[1] - p('browL')[1]) + (p('lidR')[1] - p('browR')[1])) / 2 / faceH,
      lips: D(p('lipTop'), p('lipBottom')) / Math.max(1e-6, D(p('mouthL'), p('mouthR'))),
    };
    const words = { jaw: 'the jaw over the cheeks', brow: 'the brows over the lids', lips: 'the lips\' fullness' };
    for (const [k, r] of Object.entries(ratios)) {
      if (!Number.isFinite(r)) continue;
      const e = capped(S[k], r);
      score += e;
      cues.push({ cue: words[k], value: r3(r), effect: r3(e) });
    }
  }
  const told = cues.length > 0;
  const pMale = told ? 1 / (1 + Math.exp(-score)) : 0.5;
  const sex = pMale >= 0.5 ? 'male' : 'female';
  const sexConfidence = r2(Math.abs(2 * pMale - 1));
  const sexSure = sexConfidence >= S.sure ? 'sure' : sexConfidence >= S.unsure ? 'unsure' : 'a guess';
  // the age: a child by his head's share of his height, else an adult and what greys, bares and lines him
  const a = averageMeasures(R);
  const headK = a.head > 0 && m.head > 0 ? m.head / a.head : 1;
  let years, spread, child = false, ageCues = 0;
  if (headK >= G.childFrom) {
    child = true;
    years = knotsAt(G.child, headK);
    spread = G.childSpread;
    cues.push({ cue: 'the head\'s share of the height (a child)', value: r3(headK), effect: `${Math.round(years)} years` });
  } else {
    years = G.adult;
    const hc = shaped?.looks?.hairColour ? rgbOf(shaped.looks.hairColour) : null;
    if (hc) {
      const { sat, val } = satVal(hc);
      const grey = clamp((G.grey.sat[0] - sat) / (G.grey.sat[0] - G.grey.sat[1]), 0, 1) * clamp((val - G.grey.val[0]) / (G.grey.val[1] - G.grey.val[0]), 0, 1);
      const add = grey * G.grey.years;
      years += add;
      ageCues++;
      cues.push({ cue: 'grey in the hair', value: r2(grey), effect: `+${Math.round(add)} years` });
    }
    if (shaped?.looks?.hair === 'none' && sex === 'male') (years += G.bald), ageCues++, cues.push({ cue: 'a bare head (a man)', value: 'none', effect: `+${G.bald} years` });
    const P = px && shaped?.faceColour ? posePoints(pose, px.w, px.h) : null;
    if (P && D(P.earL, P.earR) >= G.wrinkles.minFacePx) {
      const rough = cheekRoughness(px, P, shaped.faceColour, R);
      if (rough != null) {
        const add = knotsAt(G.wrinkles.knots, rough);
        years += add;
        ageCues++;
        cues.push({ cue: 'lines on the cheeks', value: r3(rough), effect: `${add >= 0 ? '+' : ''}${Math.round(add)} years` });
      }
    }
    years = clamp(years, G.min, G.max);
    spread = Math.max(G.minSpread, G.adultSpread - G.cueCut * ageCues);
  }
  const ageYears = Math.round(years);
  return {
    sex, pMale: r2(pMale), sexConfidence, sexSure,
    ageYears, ageRange: [Math.max(0, ageYears - spread), ageYears + spread], ageConfidence: r2(clamp(1 - spread / G.adultSpread, 0, 1)), child,
    cues, from: F ? 'pose+face' : 'pose',
  };
}
/** The import's sex choice: the read one marked. */
export function sexOptions(read) {
  const mark = (k) => (read?.sex === k && read.sexConfidence > 0 ? ` (read: ${read.sexSure}, ${Math.round(100 * (k === 'male' ? read.pMale : 1 - read.pMale))} %)` : '');
  return [['male', `Man${mark('male')}`], ['female', `Woman${mark('female')}`]];
}

/* ------------------------------------------------------------------ 2. a person: dressed */

/**
 * The garments read from the picture (R.dress). shaped: shapePerson's (its face's colour: the skin; its build: the cut).
 * → { garments: [{ slot, t, object, n, col, ease, cut, length }], regions: { name: { col (hex) | null, share, skin } },
 * top, sleeves, hem, legs, feet }.
 */
export function dressPerson(pose, px, shaped, R = RULES) {
  const Dr = R.dress, Gw = Dr.gown;
  const P = posePoints(pose, px.w, px.h);
  // (FEAT-495: the view, by the shoulders' span over her height; from three quarters or the side the regions sized as from the front)
  const Hpx = shaped.numbers?.measures?.heightPx ?? pictureMeasures(pose, px, R).heightPx;
  const view = viewOf(P, Hpx, R);
  const span = view === 'front' ? D(P.shoulderL, P.shoulderR) : Math.max(D(P.shoulderL, P.shoulderR), Gw.minSpan * Hpx);
  const skin = shaped.faceColour ?? rgbOf(R.person.skinTones[shaped.looks?.skin ?? 'medium']);
  const reg = {};
  // (from three quarters or the side an arm hangs over her middle: the torso's strip as wide as her waist there)
  const waistHalf = view === 'front' ? 0 : 0.45 * widthAcross(px, lerp2(P.shoulderMid, P.hipMid, R.person.measureAt.waist), [1, 0], Math.round(0.4 * Hpx), R);
  for (const [n, G] of Object.entries(Dr.regions)) {
    const s = stripColour(px, P[G.from], P[G.to], G.t, n === 'torso' ? Math.max(G.half * span, waistHalf) : G.half * span, R);
    // (FEAT-495, WP-GOWN3: with the picture's classes skin is its skin's class, not a colour near the face's: stone stairs are not a leg)
    reg[n] = { ...s, skin: !!s.col && (s.classSkin != null ? s.classSkin : dist3(s.col, skin) <= Dr.skinTol) };
  }
  // (FEAT-495, WP-GOWN3: the clothes' class from her chest down: one garment of one colour to the knees or lower is a dress)
  const sg = px.seg?.w === px.w && px.seg?.h === px.h ? segGarment(px, P, R) : null;
  const both = (a, b) => {
    const A = reg[a], B = reg[b];
    const col = A.col && B.col ? A.col.map((v, k) => (v + B.col[k]) / 2) : A.col ?? B.col;
    return { col, skin: (A.skin || !A.col) && (B.skin || !B.col) && !!col, n: A.n + B.n, share: (A.share + B.share) / 2 };
  };
  const same = (a, b) => !!a && !!b && dist3(a, b) <= Dr.sameTol;
  const torso = reg.torso, up = both('upperArmL', 'upperArmR'), fore = both('foreArmL', 'foreArmR');
  const thigh = both('thighL', 'thighR'), shin = both('shinL', 'shinR');
  let foot = both('footL', 'footR');
  const bt = reg.betweenThighs, bs = reg.betweenShins;
  const filled = (r) => r.share >= Dr.filledShare && !!r.col;
  const garments = [];
  const E = Dr.ease;
  // the cut: the silhouette's width over the body's (its build): ease, tight .. loose
  const m = shaped.numbers?.measures ?? null, a = averageMeasures(R);
  const cutOf = (sil, built) => {
    const e = sil != null && built > 0 ? r3(clamp(E.gain * (sil / built - 1), E.min, E.max)) : 0;
    return { ease: e, cut: e < E.tightBelow ? 'tight' : e > E.looseAbove ? 'loose' : 'fitted' };
  };
  const add = (t, col, extra = {}) => {
    const T = Dr.templates[t];
    garments.push({ slot: T.slot, t, object: T.object, n: T.label, col: hex(col), ...extra });
  };
  // the top
  let top = 'none', sleeves = 'none', hem = 'none';
  if (sg?.one) {
    sleeves = up.skin || !up.col ? 'none' : fore.skin || !fore.col ? 'short' : 'long';
    hem = sg.below === 'knee' ? 'knee' : 'ankle';
    top = 'dress';
    const c = cutOf(m?.widths?.waist, a.widths.waist * (shaped.numbers?.build ?? 1));
    add(top, sg.col, { ...c, length: hem, sleeves });
    torso.col = sg.col;
    torso.skin = false;
  } else if (torso.col && !torso.skin) {
    sleeves = up.skin || !up.col ? 'none' : fore.skin || !fore.col ? 'short' : 'long';
    hem = filled(bt) && same(bt.col, torso.col) ? (filled(bs) && same(bs.col, torso.col) ? 'ankle' : 'knee') : 'hip';
    const legsShow = shin.col && !shin.skin && !same(shin.col, torso.col) && (!reg.shinL.col || !reg.shinR.col || same(reg.shinL.col, reg.shinR.col));
    top = hem === 'hip' ? (sleeves === 'long' ? 'shirt' : sleeves === 'short' ? 'tshirt' : 'waistcoat') : hem === 'knee' && legsShow ? 'coat' : 'dress';
    const c = cutOf(m?.widths?.waist, a.widths.waist * (shaped.numbers?.build ?? 1));
    add(top, torso.col, { ...c, length: hem, sleeves });
  }
  // the legs (under a dress: none of their own)
  let legs = 'none';
  if (top !== 'dress') {
    const c = cutOf(m?.widths?.thigh, a.widths.thigh * (shaped.body?.thighW ?? 1));
    if (top === 'coat') {
      if (shin.col && !shin.skin) (legs = 'trousers'), add('trousers', shin.col, { ...c, length: 'ankle' });
    } else if (filled(bt) && thigh.col && !thigh.skin && same(bt.col, thigh.col)) {
      legs = 'skirt';
      add('skirt', thigh.col, { ...c, length: filled(bs) && same(bs.col, thigh.col) ? 'ankle' : 'knee' });
    } else if (thigh.col && !thigh.skin) {
      legs = shin.col && !shin.skin && same(shin.col, thigh.col) ? 'trousers' : shin.skin ? 'breeches' : 'trousers';
      add(legs, thigh.col, { ...c, length: legs === 'breeches' ? 'knee' : 'ankle' });
    }
  }
  // the feet: boots, heeled shoes (FEAT-495: the heel landmark raised over the toe's), sandals (a skin foot strapped), bare
  const height = shaped.numbers?.height ?? R.person.height;
  const heel = heelOf(P, Hpx, height, R);
  let feet = 'bare';
  // (WP-SCRIPTRUN1: under a long dress one foot hidden by its hem (in its colour), the other seen: her shoes read from the
  // one seen alone, not the two mixed)
  let feetSeen = ['footL', 'footR'];
  if (top === 'dress' && torso.col) {
    const hid = feetSeen.filter((n) => reg[n]?.col && same(reg[n].col, torso.col));
    if (hid.length === 1) {
      feetSeen = feetSeen.filter((n) => !hid.includes(n));
      const r = reg[feetSeen[0]];
      foot = { col: r.col, skin: r.skin, n: r.n, share: r.share };
    }
  }
  if (foot.col && !foot.skin) {
    feet = heel > 0 ? 'heels' : 'boots';
    // (under a gown to the floor her shoes are hidden: the gown's colour on her feet, her shoes made in a plain one)
    const hidden = torso.col && same(foot.col, torso.col) && top === 'dress';
    add(feet, hidden ? rgbOf(Gw.hiddenShoes) : foot.col, { ease: 0, cut: 'fitted', length: 'ankle', ...(heel > 0 ? { heel } : {}) });
  } else if (foot.col) {
    const strapped = Math.max(...feetSeen.map((n) => stripShare(px, P[Dr.regions[n].from], P[Dr.regions[n].to], Dr.regions[n].t, Dr.regions[n].half * span, (c) => dist3(c, skin) > Dr.skinTol, R)));
    if (strapped >= Gw.sandalStraps) {
      feet = 'sandals';
      // (strapped: thin straps, an ankle strap; silver or metallic straps read as such: metalStraps, WP-SCRIPTRUN2)
      const metal = metalStraps(px, P, span, R, feetSeen);
      add('sandals', metal ? metal.col : [...strapColour(px, P, skin, span, R, feetSeen)], { ease: 0, cut: 'fitted', length: 'ankle', straps: 1, ...(metal ? { mat: Gw.metal.mat, metal: metal.n } : {}), heel: Math.max(heel, 0) || undefined });
      if (!garments.at(-1).heel) delete garments.at(-1).heel;
    }
  }
  // (FEAT-495: a dress read as a gown, a skirt to its style, a sleeveless top over bare shoulders as a corset)
  const ctx = { P, px, Hpx, height, heel, view, span, skin, reg, R };
  const body = garments.find((g) => g.slot === 'body');
  if (body && top === 'dress') {
    body.t = 'gown';
    body.n = Dr.templates.gown.label;
    body.object = Dr.templates.gown.object;
    body.style = gownReading(ctx, rgbOf(body.col), torso.col, false);
    body.length = body.style.length;
  } else if (body && top === 'waistcoat' && (reg.chestTop?.skin || narrowWaist(ctx, torso.col))) {
    Object.assign(body, { t: 'corset', n: Dr.templates.corset.label, object: Dr.templates.corset.object });
    top = 'corset';
  }
  const sk = garments.find((g) => g.t === 'skirt');
  if (sk) {
    sk.style = gownReading(ctx, rgbOf(sk.col), null, true);
    sk.length = sk.style.length;
  }
  const regions = Object.fromEntries(Object.entries(reg).map(([k, r]) => [k, { col: r.col ? hex(r.col) : null, share: r.share, skin: r.skin }]));
  return { garments, regions, top, sleeves, hem, legs, feet, view, heel, ...(sg ? { segment: { one: sg.one, below: sg.below, col: sg.col ? hex(sg.col) : null, top: sg.top, skirt: sg.skirt, shares: sg.shares } } : {}) };
}

/** The view (FEAT-495): front, threeQuarter or side, by the shoulders' span over her height (dress.gown.view). */
export function viewOf(P, Hpx, R = RULES) {
  const V = R.dress.gown.view, r = D(P.shoulderL, P.shoulderR) / Math.max(1, Hpx);
  return r >= V.front ? 'front' : r >= V.threeQuarter ? 'threeQuarter' : 'side';
}
/** Her heel (m, FEAT-495): the heel landmarks over the toes', less a bare foot's (flatRaise); 0 under heelMin. */
export function heelOf(P, Hpx, height, R = RULES) {
  const Gw = R.dress.gown;
  const raise = ((P.footL[1] - P.heelL[1] + (P.footR[1] - P.heelR[1])) / 2 / Math.max(1, Hpx)) * height;
  const h = raise - Gw.flatRaise;
  return h >= Gw.heelMin ? r3(h) : 0;
}
/**
 * A sandal's straps' colour: the foot strips' pixels that are not skin (their median); with the picture's classes read, its
 * other things' (a shoe's class, not her skin's shadow; WP-SCRIPTRUN1).
 */
function strapColour(px, P, skin, span, R, feet = ['footL', 'footR']) {
  const cols = [];
  const seg = segOf(px);
  for (const n of feet) {
    const G = R.dress.regions[n], a = P[G.from], b = P[G.to], half = G.half * span;
    const len = D(a, b) || 1;
    for (let i = 0; i <= 24; i++)
      for (let j = -4; j <= 4; j++) {
        const t = G.t[0] + ((G.t[1] - G.t[0]) * i) / 24, o = (half * j) / 4;
        const x = Math.round(a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / len) * o), y = Math.round(a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / len) * o);
        if (x < 0 || y < 0 || x >= px.w || y >= px.h) continue;
        const k = (y * px.w + x) * 4;
        if (isBg(px, k, R.background)) continue;
        const c = [px.data[k], px.data[k + 1], px.data[k + 2]];
        if (seg ? seg.cls[k >> 2] === SEG_CLASS.others : dist3(c, skin) > R.dress.skinTol) cols.push(c);
      }
  }
  return median(cols) ?? [96, 64, 40];
}
/**
 * A sandal's metal straps (FEAT-495, WP-SCRIPTRUN2; pictureSubject.json dress.gown.metal): in a box round each seen foot,
 * her pixels grey and light (silver, a metallic leather). → { col (RGB, their median), n } or null (under minN of them).
 */
export function metalStraps(px, P, span, R = RULES, feet = ['footL', 'footR']) {
  const M = R.dress.gown?.metal;
  if (!M || !px) return null;
  const seg = segOf(px), pad = M.pad * span, cols = [];
  for (const n of feet) {
    const s = n.slice(-1), pts = [P['ankle' + s], P['heel' + s], P['foot' + s]].filter(Boolean);
    if (!pts.length) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[0])) - pad)), x1 = Math.min(px.w - 1, Math.ceil(Math.max(...pts.map((q) => q[0])) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[1])) - pad)), y1 = Math.min(px.h - 1, Math.ceil(Math.max(...pts.map((q) => q[1])) + pad / 2));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = (y * px.w + x) * 4;
        if (seg ? seg.cls[k >> 2] === SEG_CLASS.background : isBg(px, k, R.background)) continue;
        const r = px.data[k] / 255, g = px.data[k + 1] / 255, b = px.data[k + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        const sat = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
        if (sat < M.sat && l > M.light) cols.push([px.data[k], px.data[k + 1], px.data[k + 2]]);
      }
  }
  return cols.length >= M.minN ? { col: median(cols), n: cols.length } : null;
}
/** (FEAT-495, WP-GOWN3) the picture's classes when read and the size of its pixels (px.seg), else null. */
const segOf = (px) => (px?.seg && px.seg.w === px.w && px.seg.h === px.h ? px.seg : null);
/** Is the pixel (its RGBA index i) the garment of colour col: its clothes' class when the classes are read, else its colour. */
function garmentAt(px, i, col, R) {
  const seg = segOf(px);
  if (seg) return seg.cls[i >> 2] === SEG_CLASS.clothes;
  return dist3([px.data[i], px.data[i + 1], px.data[i + 2]], col) <= R.dress.sameTol;
}
/** Is the pixel skin: its body skin's class when the classes are read (a stone step is not a leg), else near the skin's colour. */
function skinAt(px, i, c, skin, R) {
  const seg = segOf(px);
  if (seg) return seg.cls[i >> 2] === SEG_CLASS.bodySkin;
  return dist3(c, skin) <= R.dress.skinTol;
}
/**
 * One garment from her chest down (FEAT-495, WP-GOWN3; px.seg; rules segment.gown): the clothes' class among her clothes and
 * skin in the rows from her chest (segment.hair.chest of the way from the shoulders to the hips) to her hips, from her hips to
 * her knees, and from her knees to her ankles; one when the first two are at least oneShare clothes and their colours one
 * (the dress's sameTol), down to the ankles when the third is too. → { one, below ('knee' | 'ankle'), col, top, skirt, shares }.
 */
export function segGarment(px, P, R = RULES) {
  const seg = segOf(px), G = R.segment, Dr = R.dress;
  const yS = P.shoulderMid[1], yH = P.hipMid[1], yK = P.kneeMid[1], yA = Math.max(P.ankleMid[1], yK + 1);
  const band = (a, b) => {
    let cl = 0, sk = 0;
    const cols = [];
    const y0 = Math.max(0, Math.round(a)), y1 = Math.min(px.h, Math.round(b)), stride = Math.max(1, Math.round(Math.sqrt(((y1 - y0) * px.w) / 60000)));
    for (let y = y0; y < y1; y += stride)
      for (let x = 0; x < px.w; x += stride) {
        const p = y * px.w + x, k = seg.cls[p];
        if (k === SEG_CLASS.clothes) cl++, cols.push([px.data[p * 4], px.data[p * 4 + 1], px.data[p * 4 + 2]]);
        else if (k === SEG_CLASS.bodySkin) sk++;
      }
    return { share: r3(cl / Math.max(1, cl + sk)), col: median(cols), n: cl };
  };
  const top = band(yS + G.hair.chest * (yH - yS), yH), hips = band(yH, yK), low = band(yK, yA);
  const same = (p, q) => !!p && !!q && dist3(p, q) <= Dr.sameTol;
  const one = top.share >= G.gown.oneShare && hips.share >= G.gown.oneShare && same(top.col, hips.col);
  const below = low.share >= G.gown.oneShare && same(low.col, hips.col) ? 'ankle' : 'knee';
  const all = [top, hips, low].filter((b) => b.col);
  const col = all.length ? [0, 1, 2].map((k) => Math.round(all.reduce((s, b) => s + b.col[k] * b.n, 0) / Math.max(1, all.reduce((s, b) => s + b.n, 0)))) : null;
  return { one: one && !!col, below, col, top: top.col ? hex(top.col) : null, skirt: hips.col ? hex(hips.col) : null, shares: { top: top.share, hips: hips.share, low: low.share } };
}
/**
 * A row's garment out from x (px each way): across the subject (an arm or a leg over it crossed), to a gap of more than
 * 2 px of background; how far its colour reaches each way: [left, right].
 */
function runAt(px, y, cx, col, R) {
  const out = [0, 0];
  if (y < 0 || y >= px.h) return out;
  [-1, 1].forEach((d, s) => {
    let gap = 0, last = 0;
    for (let k = 0; k < px.w; k++) {
      const x = Math.round(cx + d * k);
      if (x < 0 || x >= px.w) break;
      const i = (y * px.w + x) * 4;
      if (isBg(px, i, R.background)) {
        if (++gap > 2) break;
        continue;
      }
      gap = 0;
      if (garmentAt(px, i, col, R)) last = k;
    }
    out[s] = last;
  });
  return out;
}
/** Whether its waist is laced in (a corset): the waist's width over the hips' under dress.gown.corsetWaist. */
function narrowWaist(ctx, col) {
  const { P, px, R } = ctx;
  if (!col) return false;
  const yw = Math.round(P.shoulderMid[1] + R.person.measureAt.waist * (P.hipMid[1] - P.shoulderMid[1]));
  const w = runAt(px, yw, P.hipMid[0], col, R), hp = runAt(px, Math.round(P.hipMid[1]), P.hipMid[0], col, R);
  const ww = 2 * Math.min(...w), hw = 2 * Math.min(...hp);
  return hw > 0 && ww / hw < R.dress.gown.corsetWaist;
}
/**
 * A gown's or a skirt's style read from the picture (FEAT-495, WP-GOWN2; sim/clothPattern.js gownStyle's fields): rows
 * from the hips down in its colour (col; bodice: the bodice's colour, if its own). → { top, silhouette, length, slit,
 * train, bodice, hemAt (m over the floor), widths: { hips, knee, hem } (m) }.
 */
export function gownReading(ctx, col, bodice, skirt) {
  const { P, px, Hpx, height, heel, view, reg, R } = ctx;
  const Gw = R.dress.gown, perM = Hpx / height, cx = P.hipMid[0];
  const b = subjectBounds(px, R), floorY = b ? b[3] - 1 : P.ankleMid[1] + 0.1 * perM;
  // (its hem: the lowest row its run reaches from the middle)
  let hemY = Math.round(P.hipMid[1]);
  for (let y = hemY; y <= floorY; y++) {
    const [l, r] = runAt(px, y, cx, col, R);
    if (l + r > 0.02 * perM) hemY = y;
    else if (y > P.kneeMid[1] && y - hemY > 0.03 * perM) break;
  }
  // (its width: twice its further reach (a leg through a slit may hide one side); from the side its hem's by its front, a train behind)
  const facing = Math.sign(P.nose[0] - P.earMid[0]) || 1;
  const width = (y, front = false) => {
    const [l, r] = runAt(px, Math.round(y), cx, col, R);
    return (2 * (front && view !== 'front' ? (facing > 0 ? r : l) : Math.max(l, r))) / perM;
  };
  const body = height - heel;
  const over = Math.max(0, (floorY - hemY) / perM - (floorY - hemY < 0.02 * perM ? 0 : heel));
  let length = 'floor', bd = Infinity;
  for (const [k, v] of Object.entries(Gw.hemOver)) {
    if (skirt && k === 'hip') continue;
    const d = Math.abs((over * Gw.stature) / body - v);
    if (d < bd) (bd = d), (length = k);
  }
  let topY = Math.round(P.hipMid[1] - 0.15 * perM);
  while (topY < hemY && runAt(px, topY, cx, col, R).reduce((a, v) => a + v, 0) <= 0.02 * perM) topY++;
  const hipsW = width(Math.max(P.hipMid[1], topY + 0.03 * perM));
  const kneeW = hemY > P.kneeMid[1] + 0.05 * perM ? width(P.kneeMid[1]) : null;
  const hemW = width(hemY - Gw.hemUp * perM, true);
  let silhouette = 'fitted';
  if (kneeW != null && hipsW > 0) {
    if (kneeW / hipsW > Gw.flaredKnee) silhouette = 'flared';
    else if (hemW / Math.max(1e-6, kneeW) >= Gw.mermaidHem) silhouette = 'mermaid';
  } else if (hipsW > 0 && hemW / hipsW > Gw.flaredKnee) silhouette = 'flared';
  // a slit: skin closed in by the garment, in rows below her hands, running down to the hem
  const handY = Math.max(P.indexL[1], P.indexR[1], P.pinkyL[1], P.pinkyR[1]) + 0.03 * perM;
  let runTop = null, runN = 0, sx = 0, sn = 0, lastRow = null;
  for (let y = Math.round(Math.max(handY, P.hipMid[1])); y <= hemY; y++) {
    let first = -1, last = -1;
    const row = [];
    for (let x = 0; x < px.w; x++) {
      const i = (y * px.w + x) * 4;
      if (isBg(px, i, R.background)) continue;
      const c = [px.data[i], px.data[i + 1], px.data[i + 2]];
      if (garmentAt(px, i, col, R)) (last = x), first < 0 && (first = x);
      else if (skinAt(px, i, c, ctx.skin, R)) row.push(x);
    }
    const pad = Gw.slitPad * perM;
    const inside = row.filter((x) => x > first - pad && x < last + pad);
    if (first >= 0 && inside.length >= Gw.slitPx) {
      if (runTop == null || lastRow !== y - 1) (runTop = y), (runN = 0), (sx = 0), (sn = 0);
      runN++;
      lastRow = y;
      for (const x of inside) (sx += x), sn++;
    }
  }
  let slit = null;
  // (down to the hem, or to her ankles under a gown to the floor)
  if (runTop != null && runN >= Gw.slitRows && Math.min(hemY, P.ankleMid[1]) - lastRow <= 0.04 * perM) slit = { side: sx / sn >= cx ? 'L' : 'R', height: r3((floorY - runTop) / perM - heel) };
  // a train: from the side, the garment on the floor further behind her than before her; from the front, its floor row spread
  let train = 0;
  if (length === 'floor') {
    const yF = Math.round(floorY - Gw.floorRow * perM);
    const [l, r] = runAt(px, yF, cx, col, R);
    if (view !== 'front') {
      const behind = facing > 0 ? l : r, before = facing > 0 ? r : l;
      const t = (behind - before) / perM;
      if (t > Gw.trainSide) train = r3(t);
    } else {
      const wF = (l + r) / perM, wA = width(yF - Gw.trainUp * perM) ;
      if (wA > 0 && wF / wA > Gw.trainFront) train = r3(((wF - wA) / 2) * Gw.trainPerWidth);
    }
  }
  // its top (a gown's): sleeves, straps over bare shoulders, strapless; its bodice: a corset laced in or in its own colour
  let topOf = 'none', bod = 'plain';
  if (!skirt) {
    const Dr = R.dress, torsoCol = bodice ?? col;
    const strapIn = (n) => {
      const G = Dr.regions[n];
      return stripShare(px, P[G.from], P[G.to], G.t, G.half * ctx.span, (c, k) => (k >= 0 ? k === SEG_CLASS.clothes : dist3(c, torsoCol) <= Dr.sameTol), R);
    };
    const straps = view === 'front' ? Math.max(strapIn('strapL'), strapIn('strapR')) : stripShare(px, P.shoulderMid, P.hipMid, [0, 0.12], 0.03 * Hpx, (c, k) => (k >= 0 ? k === SEG_CLASS.clothes : dist3(c, torsoCol) <= Dr.sameTol), R);
    // (thin straps, a few pixels across: a line of the garment's colour crossing the strap regions, WP-SCRIPTRUN1)
    const crossIn = (n) => {
      const G = Dr.regions[n];
      return stripCross(px, P[G.from], P[G.to], Gw.strapCross.t, G.half * ctx.span, (c) => dist3(c, torsoCol) <= Dr.sameTol, R);
    };
    const thin = view === 'front' ? Math.max(crossIn('strapL'), crossIn('strapR')) : 0;
    const up = reg.upperArmL?.skin && reg.upperArmR?.skin;
    topOf = !up && reg.upperArmL?.col ? 'sleeves' : reg.chestTop?.skin ? (straps >= Gw.strapShare || thin >= Gw.strapCross.rows ? 'straps' : 'strapless') : 'straps';
    // (straps on up round her neck, over her shoulders or nearer her neck: a halter, WP-SCRIPTRUN2)
    if ((topOf === 'straps' || topOf === 'strapless') && view === 'front' && halterRead(px, P, ctx.span, torsoCol, R).halter) topOf = 'halter';
    if ((bodice && col && dist3(bodice, col) > Dr.sameTol) || (view !== 'side' && narrowWaist(ctx, torsoCol))) bod = 'corset';
  }
  return { top: topOf, silhouette, length, slit, train, bodice: bod, hemAt: r3(over), widths: { hips: r3(hipsW), knee: kneeW == null ? null : r3(kneeW), hem: r3(hemW) } };
}

/**
 * Straps going on up round her neck (FEAT-495, WP-SCRIPTRUN2; pictureSubject.json dress.gown.halter): the rows between her
 * shoulders' line and her ears' (rows of the way up) each side of her neck holding a thin run of the garment's colour (not
 * her hair's class). → { halter, L, R } (each side's share of rows with one).
 */
export function halterRead(px, P, span, col, R = RULES) {
  const H = R.dress.gown?.halter;
  if (!H || !px || !col || !P.earMid || !P.shoulderMid) return { halter: false, L: 0, R: 0 };
  const seg = segOf(px), cx = P.shoulderMid[0], ys = P.shoulderMid[1], ye = P.earMid[1], maxRun = Math.max(2, H.maxRun * span);
  const at = (x, y) => {
    const i = y * px.w + x, k = i * 4;
    if (seg && (seg.cls[i] === SEG_CLASS.hair || seg.cls[i] === SEG_CLASS.background)) return false;
    return dist3([px.data[k], px.data[k + 1], px.data[k + 2]], col) <= R.dress.sameTol;
  };
  const side = (sg) => {
    let rows = 0, hit = 0;
    for (let y = Math.round(ys - H.rows[0] * (ys - ye)); y >= Math.round(ys - H.rows[1] * (ys - ye)); y--) {
      if (y < 0 || y >= px.h) continue;
      rows++;
      let run = 0, thin = false;
      for (let d = Math.round(H.inner * span); d <= H.neck * span; d++) {
        const x = Math.round(cx + sg * d);
        if (x < 0 || x >= px.w) break;
        if (at(x, y)) run++;
        else {
          if (run >= 1 && run <= maxRun) thin = true;
          run = 0;
        }
      }
      if (thin) hit++;
    }
    return rows ? r3(hit / rows) : 0;
  };
  const L = side(1), Rr = side(-1);
  return { halter: Math.max(L, Rr) >= H.share, L, R: Rr };
}

/**
 * Her torso's widths from the front (FEAT-495, WP-SCRIPTRUN2; pictureSubject.json person.torso): at each row the run of
 * her clothes' class through the middle of her torso (her arms, her hands and her skin out of it), over her height in
 * pixels × her height. → { chest, underBust, waist, hips } (m) or null (no classes, or one not read).
 */
export function torsoWidths(px, P, heightPx, height, R = RULES) {
  const T = R.person.torso, seg = segOf(px);
  if (!T || !seg || !P?.shoulderMid || !P?.hipMid || !(heightPx > 0)) return null;
  const perM = heightPx / height;
  const runAt = (t) => {
    const [cx, cy] = lerp2(P.shoulderMid, P.hipMid, t), y = Math.round(cy), x = Math.round(cx);
    if (y < 0 || y >= px.h || x < 0 || x >= px.w || seg.cls[y * px.w + x] !== SEG_CLASS.clothes) return 0;
    let a = x, b = x;
    while (a > 0 && seg.cls[y * px.w + a - 1] === SEG_CLASS.clothes) a--;
    while (b < px.w - 1 && seg.cls[y * px.w + b + 1] === SEG_CLASS.clothes) b++;
    return b - a + 1 >= T.minPx ? b - a + 1 : 0;
  };
  const over = ([f, t], pick) => {
    let best = 0;
    for (let i = 0; i <= 24; i++) {
      const w = runAt(f + ((t - f) * i) / 24);
      if (w > 0) best = best ? pick(best, w) : w;
    }
    return best;
  };
  const m = (w) => (w > 0 ? r3(w / perM) : null);
  const out = { chest: m(runAt(T.chest)), underBust: m(runAt(T.underBust)), waist: m(over(T.waist, Math.min)), hips: m(over(T.hips, Math.max)) };
  return Object.values(out).some((v) => v == null) ? null : out;
}

/**
 * Her arms' widths from the front (FEAT-495, WP-SCRIPTRUN3; pictureSubject.json person.arms): across each bare arm, square to
 * its bone in the picture, the run of her skin's class (bodySkin) through it, at upperArm of the way from the shoulder to the
 * elbow and at wrist of the way from the elbow to the wrist (sim/measure.js's upperArm and wrist girths' places); a gap of at
 * most gapPx pixels of another class bridged, a run under minPx or one touching the picture's edge not read; the two arms'
 * mean (one arm alone when the other is not read), over her height in pixels × her height. → { upperArm, wrist } (m) or null
 * (no classes, sleeves, or neither arm read at one of the places).
 */
export function armWidths(px, P, heightPx, height, R = RULES) {
  const A = R.person.arms, seg = segOf(px);
  if (!A || !seg || !(heightPx > 0)) return null;
  const perM = heightPx / height, skin = SEG_CLASS.bodySkin;
  const isSkin = (x, y) => {
    const X = Math.round(x), Y = Math.round(y);
    return X >= 0 && Y >= 0 && X < px.w && Y < px.h && seg.cls[Y * px.w + X] === skin;
  };
  // (the run through c across the bone a → b: out each way while skin, a gap of gapPx bridged; the centre the nearest skin
  // pixel within searchPx along the line across, the landmark a few pixels off the arm's middle)
  const runAt = (a, b, t) => {
    if (!a || !b) return 0;
    const c = lerp2(a, b, t), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 0)) return 0;
    const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    let s0 = null;
    for (let k = 0; k <= A.searchPx && s0 == null; k++) for (const sg of k ? [1, -1] : [1]) if (s0 == null && isSkin(c[0] + n[0] * k * sg, c[1] + n[1] * k * sg)) s0 = k * sg;
    if (s0 == null) return 0;
    const out = (sg) => {
      let k = s0, last = s0, gap = 0;
      for (;;) {
        k += sg;
        const x = c[0] + n[0] * k, y = c[1] + n[1] * k;
        if (x < 0 || y < 0 || x >= px.w || y >= px.h) return null;
        if (isSkin(x, y)) (last = k), (gap = 0);
        else if (++gap > A.gapPx) return last;
      }
    };
    const hi = out(1), lo = out(-1);
    if (hi == null || lo == null) return 0;
    const w = hi - lo + 1;
    return w >= A.minPx ? w : 0;
  };
  const both = (f) => {
    const w = ['L', 'R'].map(f).filter((v) => v > 0);
    return w.length ? r3(w.reduce((x, y) => x + y, 0) / w.length / perM) : null;
  };
  const upperArm = both((s) => runAt(P['shoulder' + s], P['elbow' + s], A.upperArm));
  const wrist = both((s) => runAt(P['elbow' + s], P['wrist' + s], A.wrist));
  return upperArm && wrist ? { upperArm, wrist } : null;
}

/**
 * The made body's arms fitted to the picture's (FEAT-495, WP-SCRIPTRUN3; pictureSubject.json person.arms): photo (armWidths's,
 * m); measure(B, keys) → { key: cm } the body's arm widths at sim/measure.js's upperArm and wrist girths (each girth over π:
 * the width of the round arm it would be, whichever way the arm is turned in the bind pose it is measured in). Her
 * arms' fat (fat.arms) and their muscles' volume (biceps, triceps, deltoids, forearms) brought down together by slim (0..1:
 * the arms' fat to fat[0] of hers and the muscles' v by muscle) while the bones' widths are at their least and her arm is still
 * wider than the picture's; then sim/measure.js solveSizing on the upper arm's and the forearm's widths (upperArmW, foreArmW).
 * → { body, photo, before, after (cm each), slim }.
 */
export function fitArms(body, photo, measure, R = RULES) {
  const A = R.person.arms, keys = ['upperArm', 'wrist'];
  const cm = Object.fromEntries(Object.entries(photo).map(([k, v]) => [k, Math.round(v * 1000) / 10]));
  // (the wrist at most wristMax of the upper arm: never a forearm sized past the upper arm)
  if (cm.upperArm > 0 && cm.wrist > A.wristMax * cm.upperArm) cm.wrist = Math.round(A.wristMax * cm.upperArm * 10) / 10;
  const before = measure(body, keys);
  const L0 = body.layers ?? normalizeLayers({ fat: {} }) ?? { muscle: {}, fat: {} };
  const slimmed = (B, s) => {
    if (!(s > 0)) return B;
    const fat = { ...(L0.fat ?? {}), arms: r3((L0.fat?.arms ?? 1) + (A.fat[0] - (L0.fat?.arms ?? 1)) * s) };
    const muscle = { ...(L0.muscle ?? {}) };
    for (const k of A.muscles) {
      const m = L0.muscle?.[k] ?? { v: 0, d: 0.3 };
      muscle[k] = { v: r3(Math.max(Math.min(m.v, A.vMin ?? -1), m.v + A.muscle * s)), d: m.d };
    }
    const L = normalizeLayers({ ...L0, fat, muscle });
    return normalizeBody({ ...B, layers: L }) ?? B;
  };
  // (the forearm's bone never wider than foreMax of the upper arm's)
  const capped = (B) => (B && A.foreMax && (B.foreArmW ?? 1) > A.foreMax * (B.upperArmW ?? 1) ? normalizeBody({ ...B, foreArmW: r3(A.foreMax * (B.upperArmW ?? 1)) }) ?? B : B);
  const sized = (B) => capped(solveSizing(B, { upperArm: cm.upperArm, wrist: cm.wrist }, measure, { tol: A.tolCm }).body ?? B);
  // (the bones alone first; slimmer flesh only when they reach their least and the arm is still wider than the picture's)
  let B = sized(body), s = 0;
  const over = (B) => {
    const g = measure(B, keys);
    return Math.max(g.upperArm - cm.upperArm, g.wrist - cm.wrist);
  };
  if (over(B) > A.tolCm) {
    let lo = 0, hi = 1;
    if (over(sized(slimmed(body, 1))) > A.tolCm) lo = hi;
    else
      for (let i = 0; i < A.steps; i++) {
        const m = (lo + hi) / 2;
        if (over(sized(slimmed(body, m))) > A.tolCm) lo = m;
        else hi = m;
      }
    s = r3(hi);
    B = sized(slimmed(body, s));
  }
  return { body: B, photo: cm, before, after: measure(B, keys), slim: s };
}

/** A body with her chest's fat (sim/bodyLayers.js fat.chest) set to c, the rest as it was. */
const withChestFat = (B, c) => {
  const L = normalizeLayers({ ...(B.layers ?? {}), fat: { ...(B.layers?.fat ?? {}), chest: r3(c) } });
  return L ? normalizeBody({ ...B, layers: L }) ?? B : B;
};
/**
 * The made body's torso fitted to the picture's (FEAT-495, WP-SCRIPTRUN2; pictureSubject.json person.torso): photo
 * (torsoWidths's, m); measure(B, keys) → { key: cm } the body's front widths at sim/measure.js's girths (chest, underBust,
 * waist, hips: their loops' extent across). sim/measure.js solveSizing sizes the chest, waist and hips widths (torsoW,
 * fatness, hips), then her chest's fat by a secant so her bust over her under-bust is the picture's; passes times.
 * → { body, photo, before, after (cm each), ratio: { photo, before, after } (bust over under-bust) }.
 */
export function fitTorso(body, photo, measure, R = RULES) {
  const T = R.person.torso, keys = ['chest', 'underBust', 'waist', 'hips'];
  const cm = Object.fromEntries(Object.entries(photo).map(([k, v]) => [k, Math.round(v * 1000) / 10]));
  const before = measure(body, keys);
  const want = photo.chest / photo.underBust;
  const clampC = (c) => Math.min(T.chestFat[1], Math.max(T.chestFat[0], c));
  let B = body;
  for (let pass = 0; pass < T.passes; pass++) {
    B = solveSizing(B, { chest: cm.chest, waist: cm.waist, hips: cm.hips }, measure, { tol: T.tolCm }).body ?? B;
    const at = (c) => {
      const b = withChestFat(B, c), g = measure(b, ['chest', 'underBust']);
      return { b, c, e: g.chest / g.underBust - want };
    };
    let A0 = at(clampC(B.layers?.fat?.chest ?? 1));
    let A1 = at(clampC(A0.c + (A0.e < 0 ? 0.4 : -0.4)));
    for (let i = 0; i < 5 && Math.abs(A1.e) > 0.004 && A1.e !== A0.e && A1.c !== A0.c; i++) {
      const c2 = clampC(A1.c - (A1.e * (A1.c - A0.c)) / (A1.e - A0.e));
      A0 = A1;
      A1 = at(c2);
    }
    B = (Math.abs(A1.e) <= Math.abs(A0.e) ? A1 : A0).b;
  }
  const after = measure(B, keys);
  const ratio = (g) => (g.chest > 0 && g.underBust > 0 ? r3(g.chest / g.underBust) : null);
  return { body: B, photo: cm, before, after, ratio: { photo: r3(want), before: ratio(before), after: ratio(after) } };
}

/**
 * The fields put over the blank person (ai/agents.js blankPerson): his name, notes, body, and looks (the blank's own
 * looks under them: blankLooks), his clothes the garments read (none read: the blank's base layer kept). sexAge (FEAT-437,
 * WP-KITPIC: readSexAge's, or the user's choice over it): { sex ('male' | 'female'), ageYears }: a woman's body and head
 * (body preset 'woman', face fem 1, no beard) or a man's, and his age (looks.age, sim/ageYears.js: it drives the whole
 * person, sim/ageLook.js); none: the blank person's sex and age.
 */
export function personOver(shaped, dressed, { name = 'Person from a picture', blankLooks = {}, from = null, sexAge = null } = {}) {
  const looks = { ...blankLooks, ...shaped.looks };
  if (shaped.face) looks.face = { ...(blankLooks.face ?? {}), ...shaped.face };
  // (FEAT-495, WP-SCRIPTRUN5, the lead: "a bulky, crumpled silver rope round her neck": her looks said no jewellery, so her seed's
  // crowd person (sim/personLooks.js) put a bead necklace and a wrist chain on her; the picture's jewellery is not read, so
  // none: an empty list, kept by ai/agents.js normalizeAgent)
  if (looks.jewellery === undefined) looks.jewellery = [];
  let body = shaped.body;
  const said = [];
  if (sexAge?.sex === 'female' || sexAge?.sex === 'male') {
    const woman = sexAge.sex === 'female';
    body = { ...body, preset: woman ? 'woman' : body?.preset === 'woman' ? 'average' : body?.preset ?? 'average' };
    // (WP-SCRIPTRUN3, the lead: "her arms and shoulders bulky and muscular, a man's deltoids and biceps": a woman's flesh is the
    // female body's (sim/bodyDesign.js sexBody: her muscle under the average man's, softly defined; her fat where a woman's is),
    // not the average man's under her bones; layers already made (a fit) kept)
    if (woman && !body.layers) body = { ...body, layers: sexBody('female').layers };
    // (WP-SCRIPTRUN1: a woman's bust from the picture: the silhouette's width at the bust over the waist's, her chest's fat by
    // the rules' knots (person.bust); her other layers as they were)
    const bw = shaped.numbers?.measures?.widths;
    // (WP-SCRIPTRUN2: not where her torso was fitted to the picture's widths on the made body: shaped.torsoFit, fitTorso)
    if (woman && !shaped.torsoFit && bw?.bust > 0 && bw?.waist > 0) {
      const chest = r3(knotLine(RULES.person.bust.chest, bw.bust / bw.waist));
      const L = normalizeLayers({ ...(body.layers ?? {}), fat: { ...(body.layers?.fat ?? {}), chest } });
      if (L) body = { ...body, layers: L };
    }
    looks.face = { ...(looks.face ?? {}), fem: woman ? 1 : 0 };
    if (woman) looks.beard = 'clean';
    said.push(woman ? 'a woman' : 'a man');
  }
  if (Number.isFinite(sexAge?.ageYears)) {
    looks.age = r3(ageOf(sexAge.ageYears));
    said.push(`${yearsOf(looks.age)} years old`);
  }
  // (FEAT-495: on heels her own stature less by the heel, her lengths scaled; a gown's or a skirt's style, a shoe's heel)
  const heel = Math.max(0, ...(dressed?.garments ?? []).map((g) => +g.heel || 0));
  if (heel > 0 && body) {
    const was = stature(body), k = (was - heel) / was;
    body = { ...body };
    for (const key of LENGTHS) if (Number.isFinite(body[key])) body[key] = r3(clamp(body[key] * k, BODY_FIELDS[key].min, BODY_FIELDS[key].max));
    said.push(`on ${heel} m heels`);
  }
  const STYLE = ['top', 'silhouette', 'length', 'slit', 'train', 'bodice'];
  if (dressed?.garments?.length)
    looks.cloth = {
      v: 1,
      g: dressed.garments.map((g) => ({ t: g.t, n: g.n, col: g.col, ease: g.ease, ...(g.style ? { style: Object.fromEntries(STYLE.map((k) => [k, g.style[k]])) } : {}), ...(g.heel ? { heel: g.heel } : {}), ...(g.straps ? { straps: 1 } : {}), ...(g.mat ? { mat: g.mat } : {}) })),
    };
  const worn = (dressed?.garments ?? []).map((g) => `${g.n.toLowerCase()} (${g.col}, ${g.cut}, to the ${g.length}: ${g.object})`).join('; ');
  return {
    name: String(name).slice(0, 40),
    notes: `Made from a picture${from ? ` (${from})` : ''} (WP-PICPERSON): the blank person sized and shaped by it${said.length ? ` (${said.join(', ')})` : ''}, dressed in the library's garments matched to it${worn ? `: ${worn}` : ''}.`.slice(0, 500),
    body,
    looks,
  };
}

/* ------------------------------------------------------------------ 3. an animal */

/** The subject's colour: the median of its pixels (a stride over the picture). */
export function subjectColour(px, R = RULES) {
  if (!px) return null;
  const step = Math.max(1, Math.floor(Math.sqrt((px.w * px.h) / 20000)));
  const cols = [];
  for (let y = 0; y < px.h; y += step)
    for (let x = 0; x < px.w; x += step) {
      const i = (y * px.w + x) * 4;
      if (!isBg(px, i, R.background)) cols.push([px.data[i], px.data[i + 1], px.data[i + 2]]);
    }
  return median(cols);
}

/**
 * An animal of the species id (R.species): its agent (kind animal with the coat of its own nearest the picture's
 * colour, or a dog of its breed) at its size (o.height over the species' height, else 1). → { agent, coat, colour, size, entry }.
 */
export function animalOf(id, px, o = {}, R = RULES) {
  const sp = R.species[id];
  if (!sp || id === '_') throw new Error(`No species "${id}" in the rules.`);
  const colour = subjectColour(px, R);
  const size = o.height ? r2(o.height / sp.height) : 1;
  const name = String(o.name ?? `${sp.label} from a picture`).slice(0, 40);
  let coat = null;
  if (sp.agent.kind === 'animal') {
    const coats = SPECIES[sp.agent.species]?.coats ?? [];
    coat = coats[0] ?? 'auto';
    if (colour) {
      let bd = Infinity;
      for (const c of coats) {
        const b = COATS[c]?.base;
        if (!b) continue;
        const d = dist3(colour, b.map((v) => v * 255));
        if (d < bd) (bd = d), (coat = c);
      }
    }
  }
  const agent = sp.agent.kind === 'dog' ? { name, kind: 'dog', dog: { breed: sp.agent.breed, size } } : { name, kind: 'animal', animal: { species: sp.agent.species, coat, size } };
  agent.notes = `Made from a picture (WP-PICPERSON): the library's ${sp.label.toLowerCase()} (${sp.entry})${coat ? `, its coat ${coat}${colour ? ` nearest the picture's colour ${hex(colour)}` : ''}` : ''}.`;
  return { agent, coat, colour: colour ? hex(colour) : null, size, entry: sp.entry, species: id };
}

/* ------------------------------------------------------------------ the script's steps */

/** Step: what the picture shows (classifySubject's c; pose: whether the Pose Landmarker ran: 'ran' | 'mock' | an error). */
export function subjectStep(c, { pose = null, poseFrom = 'none', shape = null } = {}, R = RULES) {
  const numbers = { kind: c.kind, species: c.species, found: c.found.kind + (c.found.species ? `:${c.found.species}` : ''), choice: c.choice, why: c.found.why, pose: poseFrom, wholeBody: !!(pose && wholeBody(pose)), shape: shape ? { legs: shape.legs, legShare: shape.legShare, lengthShare: shape.lengthShare, wings: shape.wings } : null, nearest: c.nearest.slice(0, 3).map((n) => `${n.id} ${n.distance}`) };
  return stepOf('subject', 'What the picture shows', numbers, [
    check('a person, an animal or an object', SUBJECT_KINDS.includes(c.kind), c.kind, SUBJECT_KINDS.join(' | ')),
    check('the mesh\'s shape read', !!shape, shape ? `${shape.legs} legs` : 'none', 'legs, length, wings'),
    check('an animal of the library\'s species', c.kind !== 'animal' || !!R.species[c.species], c.species ?? '-', 'a species of the rules'),
  ]);
}
/**
 * Step: the blank person shaped (shapePerson's s; want: the height asked). sexAge (FEAT-437): { read (readSexAge's), chosen
 * ({ sex, ageYears } he is made with) }: sexAgeStep's numbers and checks in this step's.
 */
export function shapeStep(s, want, R = RULES, sexAge = null) {
  const numbers = { height: s.numbers.height, stature: s.numbers.stature, build: s.numbers.build, guide: s.numbers.fromGuide, skin: s.looks.skin, hair: s.looks.hair ?? '-', hairColour: s.looks.hairColour ?? '-', beard: s.looks.beard ?? '-', face: s.face ?? {}, body: s.body };
  const checks = [
    check('his stature his height', Math.abs(s.numbers.stature - want) <= R.person.height * 0.03, s.numbers.stature, `${want} ± ${r3(R.person.height * 0.03)} m`),
    check('his skin read from his face', !!s.faceColour, s.faceColour ? hex(s.faceColour) : 'no pixels', 'a colour'),
    check('his hair read', !!s.looks.hair, s.looks.hair ?? 'not read', 'none | short | long'),
  ];
  if (sexAge?.read) {
    const X = sexAgeStep(sexAge.read, sexAge.chosen ?? {}, R);
    numbers.sexAge = X.numbers;
    checks.push(...X.checks);
  }
  return stepOf('shape', 'The blank person, shaped by the picture', numbers, checks);
}
/** Step: the face's sex and age (readSexAge's r; chosen: { sex, ageYears } the person is made with: the read ones unless given). */
export function sexAgeStep(r, chosen = {}, R = RULES) {
  const sex = chosen.sex ?? r.sex, years = chosen.ageYears ?? r.ageYears;
  return stepOf('sexAge', 'The face\'s sex and age, read from the picture', { sex: r.sex, pMale: r.pMale, sexConfidence: r.sexConfidence, sexSure: r.sexSure, ageYears: r.ageYears, ageRange: r.ageRange, ageConfidence: r.ageConfidence, child: r.child, from: r.from, cues: r.cues.map((c) => `${c.cue} ${c.value}: ${c.effect}`), made: { sex, ageYears: years } }, [
    check('a sex', sex === 'male' || sex === 'female', sex, 'male | female'),
    check('an age in years', Number.isFinite(years) && years >= 0 && years <= 150, years, '0..150'),
    check('its confidence said', Number.isFinite(r.sexConfidence) && Number.isFinite(r.ageConfidence), `sex ${r.sexConfidence}, age ${r.ageConfidence}`, '0..1 each'),
    check('the age read within its range', r.ageYears >= r.ageRange[0] && r.ageYears <= r.ageRange[1] && r.ageYears >= 0 && r.ageYears <= R.sexAge.age.max, r.ageRange.join('..'), 'lo <= years <= hi'),
  ]);
}
/** Step: dressed from the picture (dressPerson's d; has(id): the library has that garment). */
export function dressStep(d, has = () => true) {
  const checks = [check('the picture\'s regions read', Object.values(d.regions).filter((r) => r.share > 0).length >= 8, Object.values(d.regions).filter((r) => r.share > 0).length, '>= 8 regions with the person in them')];
  checks.push(check('dressed (a top, legs or feet)', d.garments.length > 0, d.garments.map((g) => g.t).join(', ') || 'none', '>= 1 garment'));
  for (const g of d.garments) checks.push(check(`${g.t}: its library garment`, has(g.object), g.object, 'in public/library/objects/'));
  return stepOf('dress', 'Dressed from the picture', { top: d.top, sleeves: d.sleeves, hem: d.hem, legs: d.legs, feet: d.feet, garments: d.garments.map((g) => `${g.t} ${g.col} ${g.cut} ${g.length}${g.style ? ` (${styleWords(g.style)})` : ''}${g.heel ? ` (heel ${g.heel} m)` : ''}${g.straps ? ` (strapped${g.mat ? ` in ${g.mat}` : ''})` : ''}`), ...(d.view ? { view: d.view } : {}), regions: d.regions }, checks);
}
/** A gown's or a skirt's style in words (FEAT-495): its top, silhouette, slit, train, bodice. */
export const styleWords = (st) => [st.top !== 'none' ? st.top : null, st.silhouette, st.slit ? `a slit ${st.slit.side} to ${st.slit.height} m` : null, st.train ? `a train of ${st.train} m` : null, st.bodice !== 'plain' ? st.bodice : null].filter(Boolean).join(', ');
/** Step: the animal (animalOf's a; has(id): the library has its entry). */
export function animalStep(a, has = () => true) {
  return stepOf('animal', 'The library\'s animal, coloured by the picture', { species: a.species, entry: a.entry, coat: a.coat ?? '-', colour: a.colour ?? '-', size: a.size, agent: a.agent.kind }, [
    check('its library entry', has(a.entry), a.entry, 'in public/library/objects/'),
    check('its agent', a.agent.kind === 'dog' ? !!a.agent.dog.breed : !!SPECIES[a.agent.animal.species], a.agent.kind === 'dog' ? a.agent.dog.breed : a.agent.animal.species, 'a species of library/models/animal.json or a breed'),
    check('its coat', a.agent.kind === 'dog' || !!a.coat, a.coat ?? '-', 'one of its species\''),
  ]);
}

/* ------------------------------------------------------------------ the mock's picture */

/** The average man drawn by code from the front on white (R.mock): { px: { data, w, h }, pose }. */
export function mockPicture(R = RULES) {
  const Mk = R.mock, A = R.person.average, S = Mk.size;
  const { pose, k, top } = averagePose(R, S);
  const data = new Uint8Array(S * S * 4).fill(255);
  const X = (x) => S / 2 + x * k, Y = (h) => top + (A.stature - h) * k;
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    (data[i] = c[0]), (data[i + 1] = c[1]), (data[i + 2] = c[2]), (data[i + 3] = 255);
  };
  const box = (pts) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.max(0, Math.floor(Math.min(...xs))), Math.max(0, Math.floor(Math.min(...ys))), Math.min(S - 1, Math.ceil(Math.max(...xs))), Math.min(S - 1, Math.ceil(Math.max(...ys)))];
  };
  const capsule = (a, b, r, c) => {
    const p = [X(a[0]), Y(a[1])], q = [X(b[0]), Y(b[1])], rp = r * k;
    const [x0, y0, x1, y1] = box([[p[0] - rp, p[1] - rp], [q[0] + rp, q[1] + rp], [p[0] + rp, p[1] + rp], [q[0] - rp, q[1] - rp]]);
    const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / L2, 0, 1);
        if (Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t) <= rp) put(x, y, c);
      }
  };
  const polygon = (pts, c) => {
    const P = pts.map(([x, h]) => [X(x), Y(h)]);
    const [x0, y0, x1, y1] = box(P);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let inside = false;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++)
          if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
        if (inside) put(x, y, c);
      }
  };
  const ellipse = (cx, ch, rx, rh, c) => {
    const [x0, y0, x1, y1] = box([[X(cx - rx), Y(ch + rh)], [X(cx + rx), Y(ch - rh)]]);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = (x - X(cx)) / (rx * k), v = (y - Y(ch)) / (rh * k);
        if (u * u + v * v <= 1) put(x, y, c);
      }
  };
  const C = Object.fromEntries(Object.entries(Mk.colours).map(([n, h]) => [n, rgbOf(h)]));
  const J = A.joints, W = A.widths;
  // the trousers (the seat, the legs), the boots, the shirt (the trunk, the sleeves), the hands, the neck, the head, the hair
  polygon([[-0.17, 0.99], [0.17, 0.99], [0.17, 0.87], [-0.17, 0.87]], C.trousers);
  for (const s of ['L', 'R']) capsule(J['hip' + s], J['knee' + s], W.thigh / 2, C.trousers), capsule(J['knee' + s], J['ankle' + s], W.shin / 2, C.trousers);
  for (const s of ['L', 'R']) {
    const x = J['ankle' + s][0];
    polygon([[x - 0.045, 0], [x + 0.045, 0], [x + 0.045, 0.13], [x - 0.045, 0.13]], C.boots);
  }
  polygon([[-0.17, 1.46], [0.17, 1.46], [W.waist / 2, 1.13], [0.17, 0.93], [-0.17, 0.93], [-W.waist / 2, 1.13]], C.shirt);
  for (const s of ['L', 'R']) capsule(J['shoulder' + s], J['elbow' + s], W.upperArm / 2, C.shirt), capsule(J['elbow' + s], J['wrist' + s], W.foreArm / 2, C.shirt), capsule(J['wrist' + s], J['index' + s], 0.04, C.skin);
  polygon([[-W.neck / 2, 1.6], [W.neck / 2, 1.6], [W.neck / 2, 1.44], [-W.neck / 2, 1.44]], C.skin);
  // (the hair a little over the head; below its line the face, skin, and the hair's rim off)
  ellipse(0, A.stature - 0.11, W.head / 2 + 0.004, 0.114, C.hair);
  const line = 1.7;
  for (let y = Math.ceil(Y(line)); y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x - X(0)) / ((W.head / 2 + 0.004) * k), v = (y - Y(A.stature - 0.11)) / (0.114 * k);
      if (u * u + v * v <= 1) {
        const i = (y * S + x) * 4;
        const uu = (x - X(0)) / ((W.head / 2) * k), vv = (y - Y(A.stature - 0.11)) / (0.11 * k);
        if (uu * uu + vv * vv <= 1) (data[i] = C.skin[0]), (data[i + 1] = C.skin[1]), (data[i + 2] = C.skin[2]);
        else (data[i] = data[i + 1] = data[i + 2] = 255);
      }
    }
  return { px: { data, w: S, h: S }, pose };
}
