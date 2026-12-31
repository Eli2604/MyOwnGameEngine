/**
 * Dunes behind a beach, shaped by the wind (PLAN3 AB, the shores): each a ridge across the
 * prevailing wind with a gentle windward (stoss) slope the sand is driven up, a crest, and a steep
 * lee slope (the slip face: the sand falls down it at its angle of repose). They stand in rows
 * across the wind, their crests wandering and rising and falling along the row (saddles between
 * the heads). Through them: a blow-out (a hollow the wind scoured through a crest where the marram
 * was lost, the sand it took laid down as a lobe behind it) and paths (trodden, cut low through
 * the ridges). Marram grass grows in tufts on the crests and the sides (it holds the sand), not in
 * the blow-out nor on the paths.
 *
 * The frame is the beach's (tools/authoring/lands/beach.js): s1 metres downwind into the dunes from their
 * windward edge (the beach), `along` metres along the rows.
 */

/** The slopes (degrees): the windward mean, the slip face (dry sand's angle of repose is 30–34°). */
export const DUNE = { windward: 12, lee: 32 };
const TW = Math.tan((DUNE.windward * Math.PI) / 180);
const TL = Math.tan((DUNE.lee * Math.PI) / 180);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** How long (m, along the wind) a dune H high is: its windward slope and its slip face. */
export const duneLength = (H) => H / TW + H / TL;
/** Where its crest stands (m downwind of its windward toe). */
export const duneCrest = (H) => H / TW;

/**
 * A dune's cross-section along the wind: its height u metres downwind of its windward toe. The
 * windward slope eases up from the toe and rounds over into the crest (12° in the mean, ~18° at its
 * steepest); past the crest the slip face falls straight at 32°.
 */
export function duneProfile(u, H) {
  if (!(H > 0) || u <= 0) return 0;
  const Lw = H / TW;
  if (u < Lw) return H * smooth(u / Lw);
  return Math.max(0, H - (u - Lw) * TL);
}

/**
 * The dunes' ground s1 metres downwind into them, `along` metres along their rows. o: dunes (the
 * depth of the field, m), rows, duneHeight (the highest heads, m), seed, blowout ({ along, width,
 * row }), paths ([{ along, width }]). Returns { y (m over the dunes' base), row (whose dune this is,
 * −1: none), rel (0 at its foot .. 1 on its crest), lee (on its slip face), blow, path (0..1: in the
 * blow-out, on a path) }.
 */
export function duneField(s1, along, o = {}) {
  const rows = Math.max(1, Math.round(o.rows ?? 1));
  const depth = o.dunes ?? 7;
  const dh = o.duneHeight ?? 1.2;
  const seed = o.seed ?? 1;
  const pitch = depth / rows;
  let y = 0, row = -1, rel = 0, lee = false;
  const rowAt = (r) => {
    // (the foredune lower than the ridges behind it; heads and saddles along each row)
    // (its crest's line first: towards the back of its strip, wandering along the shore; the dune
    // no higher than its windward slope has room for in front of it)
    const crest = (r + 0.64) * pitch + pitch * 0.1 * (Math.sin(along * 0.19 + seed * 1.3 + r * 2.4) + 0.5 * Math.sin(along * 0.47 + r * 5.1 + seed));
    const H = Math.min(dh * (r === 0 && rows > 1 ? 0.78 : 1) * (0.74 + 0.26 * Math.sin(along * 0.31 + r * 1.9 + seed * 0.7)), Math.max(0.05, crest - 0.2) * TW);
    return { H, toe: crest - duneCrest(H) };
  };
  for (let r = 0; r < rows; r++) {
    const { H, toe } = rowAt(r);
    const yy = duneProfile(s1 - toe, H);
    if (yy > y) {
      y = yy;
      row = r;
      rel = yy / H;
      lee = s1 - toe > duneCrest(H);
    }
  }
  // the blow-out: a trough scoured through a row's crest, a bowl between steep sides, the sand
  // it lost laid down as a lobe behind (downwind of) it
  let blow = 0;
  const B = o.blowout;
  if (B) {
    const { H, toe } = rowAt(Math.min(rows - 1, B.row ?? 0));
    const hw = (B.width ?? 4) / 2;
    const u = s1 - toe;
    const across = 1 - ((along - B.along) / hw) ** 2;
    const L = duneLength(H);
    if (across > 0 && u > -1 && u < L + 1.5) {
      blow = smooth(across * 1.6) * smooth((u + 1) / 2) * smooth((L + 1.5 - u) / 2.5);
      y += (0.1 * H * (1 - across) - y) * blow;
    }
    // (the lobe: past the slip face's foot)
    const du = (u - L - 1.2) / 2.2, da = (along - B.along) / (hw * 1.3);
    y += 0.3 * H * Math.exp(-du * du - da * da);
  }
  // the paths: trodden low through the ridges (a saddle a quarter of the dune's height), winding
  let path = 0;
  for (const P of o.paths ?? []) {
    const c = P.along + 1.4 * Math.sin(s1 * 0.22 + P.along);
    const hw = (P.width ?? 1.4) / 2;
    const k = smooth((hw + 1.1 - Math.abs(along - c)) / 1.1);
    if (k > path) path = k;
  }
  y *= 1 - 0.74 * path;
  return { y, row, rel: y > 0 ? rel : 0, lee, blow, path };
}

/**
 * How thick the marram stands (0..1) on a spot of the dunes (d: duneField's): thick on the crests,
 * thinner down the sides (less on the slip face, where the sand slides), a little at the feet,
 * none in the blow-out (bare, that is why it blows) nor on a path (trodden out).
 */
export function marramCover(d) {
  if (d.row < 0 || d.path > 0.25 || d.blow > 0.3) return 0;
  const crest = smooth((d.rel - 0.3) / 0.5);
  const side = d.rel > 0.1 ? 0.3 : 0.04;
  return Math.max(side, crest) * (d.lee ? 0.6 : 1);
}
