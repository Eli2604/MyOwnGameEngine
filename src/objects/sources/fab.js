/**
 * Fab (fab.com, Epic; FEAT-369, WP-SOURCES3): search only. Fab has no public API; the site's own listing search
 * (https://www.fab.com/i/listings/search: q, is_free, listing_types, licenses=cc-by, a cursor) answers without an account
 * and was recorded 2026-12-25 (test/fixtures/assetSources/fab-search.json). It is undocumented and may change: if the
 * search breaks, open fab.com and drop the file. Downloads need the user's Epic account on the site, so nothing is
 * downloaded here: a result opens its listing, and the file the user downloaded there is dropped on the pane with the
 * listing's licence (CC-BY or the Fab Standard licence: both local-only, src/files/rules/assetSources.json localOnly).
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.fab;
const TYPE_OF = Object.fromEntries(Object.entries(S.typeNames).map(([k, v]) => [v, k]));

/** The picture nearest 256 px wide of a listing's first gallery. */
export function thumbOf(thumbnails = []) {
  const images = thumbnails?.[0]?.images ?? [];
  return [...images].sort((a, b) => Math.abs((a.width ?? 0) - 256) - Math.abs((b.width ?? 0) - 256))[0]?.url ?? null;
}

/** A listing's licences → the label the gate reads: 'CC-BY' when it offers one, else the Standard licence's tiers. */
export function licenceOf(licenses = []) {
  if (licenses.some((l) => l.isCc || /^cc/i.test(l.name ?? ''))) return 'CC-BY';
  const tiers = licenses.map((l) => l.name).filter(Boolean);
  return tiers.length ? `Fab Standard (${tiers.join(', ')})` : 'unknown';
}

export function itemsOf(json) {
  return (json?.results ?? []).map((r) => ({
    source: 'fab',
    id: r.uid,
    title: r.title ?? r.uid,
    thumb: thumbOf(r.thumbnails),
    licenceLabel: licenceOf(r.licenses),
    author: r.user?.sellerName ?? null,
    url: S.assetUrl + r.uid,
    type: TYPE_OF[r.listingType] ?? r.listingType ?? 'models',
    formats: (r.assetFormats ?? []).map((f) => f.assetFormatType?.code).filter(Boolean),
    tags: (r.tags ?? []).map((t) => t.slug ?? t.name).filter(Boolean),
    free: !!r.isFree,
    manual: true,
  }));
}

/** The search URL: free listings of the type; all: every licence (else the rules' cc-by); cursor: the next page's. */
export function searchUrl({ q = '', type = 'models', all = false, cursor = null, pageSize = RULES.pageSize } = {}) {
  const p = new URLSearchParams({ is_free: '1', listing_types: S.typeNames[type] ?? S.typeNames.models, count: String(pageSize) });
  if (q) p.set('q', q);
  if (!all) p.set('licenses', S.searchLicence);
  if (cursor) p.set('cursor', cursor);
  return `${S.api}/search?${p}`;
}

/** → { items, more, cursor } (cursor: pass it back for the next page). */
export async function search(get, opts = {}) {
  const j = await get(searchUrl(opts));
  return { items: itemsOf(j), more: !!(j?.cursors?.next ?? j?.next), cursor: j?.cursors?.next ?? null };
}

/** Nothing is downloaded from Fab here: its downloads need the user's Epic account on the site. */
export async function files(_get, item) {
  throw new Error(`Fab: open ${item?.url ?? S.site}, download it there (signed in), then drop the file on this pane`);
}
