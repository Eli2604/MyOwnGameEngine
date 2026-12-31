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
 *   keyStudioBackground(px, R)          → { px (a copy, its backdrop pure white) | null, keyed, share, holes, colour, why }: a
 *                                         near-uniform light studio backdrop keyed to white (WP-SCRIPTRUN1)
 *
 * px: { data (RGBA bytes), w, h } (the picture; its background transparent or white). pose: objects/photoPose.js's
 * { lm: [33 [x, y, visibility]] (0..1 of the picture), box, aspect }.
 */
import RULES from '../files/rules/pictureSubject.json' with { type: 'json' };
import { wholeBody } from './photoPose.js';
import { stature, BODY_FIELDS } from '../sim/body.js';
import { FACE_FIELDS } from '../sim/faceSculpt.js';
import { ageOf, yearsOf } from '../sim/ageYears.js';
import { SPECIES, COATS } from '../files/creatures.js';
import { stepOf, check, boundsOf } from './pictureSteps.js';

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
export function classifySubject({ pose = null, shape = null, choice = 'auto' } = {}, R = RULES) {
  const nearest = shape ? matchSpecies(shape, R) : [];
  let found;
  if (pose && wholeBody(pose)) found = { kind: 'person', species: null, distance: null, why: 'a whole person found in the picture (the Pose Landmarker: shoulders, hips, knees or ankles)' };
  else if (nearest.length && nearest[0].distance <= R.match.maxDistance)
    found = { kind: 'animal', species: nearest[0].id, distance: nearest[0].distance, why: `${pose ? 'not a whole person in the picture' : 'no person found in the picture'}; the mesh's shape (${shape.legs} legs, their top at ${shape.legShare} of its height, ${shape.lengthShare} × its height long${shape.wings ? ', wings' : ''}) nearest the ${nearest[0].label}` };
  else found = { kind: 'object', species: null, distance: nearest[0]?.distance ?? null, why: `${pose ? 'not a whole person in the picture' : 'no person found in the picture'}; ${shape ? `the mesh's shape near no species (the nearest, the ${nearest[0]?.label ?? '-'}, at ${nearest[0]?.distance ?? '-'}, over ${R.match.maxDistance})` : 'no mesh to match'}` };
  const C = parseSubject(choice, R);
  const kind = C.kind === 'auto' ? found.kind : C.kind;
  const species = kind === 'animal' ? C.species ?? (found.kind === 'animal' ? found.species : nearest[0]?.id ?? Object.keys(R.species).find((k) => k !== '_')) : null;
  return { found, kind, species, choice: C.kind === 'auto' ? 'auto' : kind === 'animal' ? `animal:${species}` : kind, nearest: nearest.slice(0, R.match.top) };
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
/**
 * A near-uniform light studio backdrop (light grey, off-white) keyed to pure white (WP-SCRIPTRUN1; R.background.studio):
 * its colour the border's median; keyed only when the border is near that colour all round and light, and not white
 * already; a flood from the border through pixels near it (a shadow darker but of its hue, each step near the last).
 * → { px (a copy, its backdrop white; null: left as it is), keyed (pixels), share (of the picture), colour (hex), why }.
 */
export function keyStudioBackground(px, R = RULES) {
  const B = R.background, K = B.studio;
  const { w, h, data } = px;
  const border = [];
  for (let y = 0; y < h; y += K.step)
    for (let x = 0; x < w; x += K.step) if (x < K.border || y < K.border || x >= w - K.border || y >= h - K.border) border.push(y * w + x);
  const cols = border.filter((p) => data[p * 4 + 3] > B.alphaMax).map((p) => [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]);
  const bg = median(cols);
  const none = (why) => ({ px: null, keyed: 0, share: 0, colour: bg ? hex(bg) : null, why });
  if (!bg || cols.length < border.length * K.uniformShare) return none('the border is transparent: a cut-out');
  if (bg.every((v) => v >= 255 - B.whiteTol)) return none('on white already');
  if (Math.min(...bg) < K.minLight) return none(`its backdrop is not light (${hex(bg)})`);
  const spread = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
  const sb = spread(bg);
  const strict = (i) => Math.abs(data[i] - bg[0]) <= K.tol && Math.abs(data[i + 1] - bg[1]) <= K.tol && Math.abs(data[i + 2] - bg[2]) <= K.tol;
  const near = (i) => {
    let down = 0, up = 0;
    for (let k = 0; k < 3; k++) {
      const d = data[i + k] - bg[k];
      if (d > up) up = d;
      if (-d > down) down = -d;
    }
    if (up > K.tol) return false;
    if (down <= K.tol) return true;
    return down <= K.tol + K.shadow && Math.abs(spread([data[i], data[i + 1], data[i + 2]]) - sb) <= K.spreadTol;
  };
  const uniform = cols.filter((c) => c.every((v, k) => Math.abs(v - bg[k]) <= K.tol)).length / cols.length;
  if (uniform < K.uniformShare) return none(`its border is not one colour (${r2(uniform)} near ${hex(bg)})`);
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && near((y * w + x) * 4)) (seen[y * w + x] = 1), stack.push(y * w + x);
  let keyed = 0;
  while (stack.length) {
    const p = stack.pop();
    keyed++;
    const x = p % w, y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx;
      if (seen[q] || !near(q * 4)) continue;
      if (Math.max(Math.abs(data[q * 4] - data[p * 4]), Math.abs(data[q * 4 + 1] - data[p * 4 + 1]), Math.abs(data[q * 4 + 2] - data[p * 4 + 2])) > K.stepTol) continue;
      seen[q] = 1;
      stack.push(q);
    }
  }
  // (the backdrop through a gap: each piece near its colour not reached from the border, when large enough)
  let holes = 0;
  for (let p0 = 0; p0 < w * h; p0++) {
    if (seen[p0] || !strict(p0 * 4)) continue;
    const piece = [p0];
    seen[p0] = 2;
    for (let k = 0; k < piece.length; k++) {
      const p = piece[k], x = p % w, y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!seen[q] && strict(q * 4)) (seen[q] = 2), piece.push(q);
      }
    }
    if (piece.length >= K.holeMin * w * h) {
      for (const p of piece) seen[p] = 1;
      keyed += piece.length;
      holes++;
    }
  }
  const share = r3(keyed / (w * h));
  if (share > K.maxShare) return none(`it would key ${share} of the picture: the subject is like its backdrop`);
  const out = new Uint8Array(data);
  for (let p = 0; p < w * h; p++) if (seen[p] === 1) (out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = 255), (out[p * 4 + 3] = 255);
  return { px: { data: out, w, h }, keyed, share, holes, colour: hex(bg), why: `a light studio backdrop (${hex(bg)}) keyed to white${holes ? ` (and ${holes} gap${holes > 1 ? 's' : ''} through the subject)` : ''}` };
}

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
  let total = 0;
  for (let i = 0; i <= along; i++) {
    const s = (t[0] + ((t[1] - t[0]) * i) / along) * len;
    for (let j = 0; j <= across; j++) {
      const o = across ? -half + (2 * half * j) / across : 0;
      const x = a[0] + ux * s - uy * o, y = a[1] + uy * s + ux * o;
      total++;
      if (bgAt(px, x, y, R.background)) continue;
      const k = (Math.round(y) * px.w + Math.round(x)) * 4;
      cols.push([px.data[k], px.data[k + 1], px.data[k + 2]]);
    }
  }
  return { col: median(cols), n: cols.length, total, share: r3(cols.length / Math.max(1, total)) };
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
    };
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
  const legW = m.widths ? (m.widths.thigh / a.widths.thigh + m.widths.shin / a.widths.shin) / 2 : build;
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
  const looks = { skin: faceColour ? skinTone(faceColour, R) : 'medium' };
  // the hair: the top of the head
  const Hh = PR.hair, tol = R.dress.skinTol;
  const earSpan = D(P.earL, P.earR);
  if (px && faceColour) {
    const x0 = P.nose[0] - earSpan / 2, x1 = P.nose[0] + earSpan / 2;
    const top = Math.max(0, m.top);
    const hc = boxColour(px, x0, top, x1, top + Hh.hairTo * (P.eyeMid[1] - top), R);
    const bald = !hc.col || hc.share < Hh.minShare || dist3(hc.col, faceColour) <= tol;
    looks.hair = bald ? 'none' : 'short';
    if (!bald) {
      looks.hairColour = hex(hc.col);
      // long: the strips beside the neck below the ears in its colour
      const yTo = P.earMid[1] + Hh.longTo * (P.shoulderMid[1] - P.earMid[1]);
      let same = 0, all = 0;
      for (const side of [1, -1]) {
        const e = side > 0 ? (P.earL[0] > P.earR[0] ? P.earL : P.earR) : P.earL[0] > P.earR[0] ? P.earR : P.earL;
        const s2 = stripColour(px, [e[0] + (side * Hh.longOut * earSpan) / 2, e[1]], [e[0] + (side * Hh.longOut * earSpan) / 2, yTo], [0, 1], (Hh.longOut * earSpan) / 2, R);
        all += s2.total;
        if (s2.col && dist3(s2.col, hc.col) <= R.dress.sameTol) same += s2.n;
      }
      if (same / Math.max(1, all) >= Hh.longShare) looks.hair = 'long';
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
    numbers: { height, stature: r3(stature(body)), build: r3(build), fromPicture: r3(fromPicture), fromGuide: fromGuide == null ? null : r3(fromGuide), clamped, measures: m },
  };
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
  const Dr = R.dress;
  const P = posePoints(pose, px.w, px.h);
  const span = D(P.shoulderL, P.shoulderR);
  const skin = shaped.faceColour ?? rgbOf(R.person.skinTones[shaped.looks?.skin ?? 'medium']);
  const reg = {};
  for (const [n, G] of Object.entries(Dr.regions)) {
    const s = stripColour(px, P[G.from], P[G.to], G.t, G.half * span, R);
    reg[n] = { ...s, skin: !!s.col && dist3(s.col, skin) <= Dr.skinTol };
  }
  const both = (a, b) => {
    const A = reg[a], B = reg[b];
    const col = A.col && B.col ? A.col.map((v, k) => (v + B.col[k]) / 2) : A.col ?? B.col;
    return { col, skin: (A.skin || !A.col) && (B.skin || !B.col) && !!col, n: A.n + B.n, share: (A.share + B.share) / 2 };
  };
  const same = (a, b) => !!a && !!b && dist3(a, b) <= Dr.sameTol;
  const torso = reg.torso, up = both('upperArmL', 'upperArmR'), fore = both('foreArmL', 'foreArmR');
  const thigh = both('thighL', 'thighR'), shin = both('shinL', 'shinR'), foot = both('footL', 'footR');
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
  if (torso.col && !torso.skin) {
    sleeves = up.skin || !up.col ? 'none' : fore.skin || !fore.col ? 'short' : 'long';
    hem = filled(bt) && same(bt.col, torso.col) ? (filled(bs) && same(bs.col, torso.col) ? 'ankle' : 'knee') : 'hip';
    const legsShow = shin.col && !shin.skin && !same(shin.col, torso.col);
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
  // the feet
  let feet = 'bare';
  if (foot.col && !foot.skin) {
    feet = 'boots';
    add('boots', foot.col, { ease: 0, cut: 'fitted', length: 'ankle' });
  }
  const regions = Object.fromEntries(Object.entries(reg).map(([k, r]) => [k, { col: r.col ? hex(r.col) : null, share: r.share, skin: r.skin }]));
  return { garments, regions, top, sleeves, hem, legs, feet };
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
  let body = shaped.body;
  const said = [];
  if (sexAge?.sex === 'female' || sexAge?.sex === 'male') {
    const woman = sexAge.sex === 'female';
    body = { ...body, preset: woman ? 'woman' : body?.preset === 'woman' ? 'average' : body?.preset ?? 'average' };
    looks.face = { ...(looks.face ?? {}), fem: woman ? 1 : 0 };
    if (woman) looks.beard = 'clean';
    said.push(woman ? 'a woman' : 'a man');
  }
  if (Number.isFinite(sexAge?.ageYears)) {
    looks.age = r3(ageOf(sexAge.ageYears));
    said.push(`${yearsOf(looks.age)} years old`);
  }
  if (dressed?.garments?.length) looks.cloth = { v: 1, g: dressed.garments.map((g) => ({ t: g.t, n: g.n, col: g.col, ease: g.ease })) };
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
  return stepOf('dress', 'Dressed from the picture', { top: d.top, sleeves: d.sleeves, hem: d.hem, legs: d.legs, feet: d.feet, garments: d.garments.map((g) => `${g.t} ${g.col} ${g.cut} ${g.length}`), regions: d.regions }, checks);
}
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
