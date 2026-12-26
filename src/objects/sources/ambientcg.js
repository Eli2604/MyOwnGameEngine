/**
 * ambientCG (ambientcg.com, CC0; FEAT-336): API v3, no key, no CORS (so through the proxy). Downloads are
 * zips (<Id>_1K-JPG.zip: <Id>_1K-JPG_Color.jpg, _NormalGL, _Roughness, _AmbientOcclusion, _Displacement,
 * _Metalness; a model's <Id>_LQ-1K-JPG.zip: an .obj, its .mtl and the maps, a .usdc and a .blend). The zip's
 * contents were read live from its central directory (2026-12-24).
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.ambientcg;

/** v3's assets as items. */
export function itemsOf(json, type) {
  return (json?.assets ?? []).map((a) => ({
    source: 'ambientcg',
    id: a.id,
    title: a.title ?? a.id,
    thumb: a.thumbnails?.['256-PNG'] ?? a.thumbnails?.['128-PNG'] ?? Object.values(a.thumbnails ?? {})[0] ?? null,
    licenceLabel: S.licence,
    author: 'ambientCG',
    url: S.assetUrl + encodeURIComponent(a.id),
    type,
    formats: [...new Set((a.downloads ?? []).map((d) => d.attributes))],
    downloads: (a.downloads ?? []).map((d) => ({ attributes: d.attributes, extension: d.extension, url: d.url, size: d.size })),
    maps: a.maps ?? [],
    tags: a.tags ?? [],
  }));
}

/** The search URL. */
export function searchUrl({ q = '', type = 'textures', page = 0, pageSize = RULES.pageSize } = {}) {
  const p = new URLSearchParams({ type: S.typeNames[type] ?? type, sort: 'popular', limit: String(Math.min(pageSize, S.limits.pageMax)), offset: String(page * pageSize), include: 'downloads,thumbnails,maps,tags,title' });
  if (q) p.set('q', q);
  return `${S.api}?${p}`;
}

export async function search(get, opts = {}) {
  const type = opts.type ?? 'textures';
  if (!S.typeNames[type]) throw new Error(`ambientCG has no "${type}"`);
  const j = await get(searchUrl(opts));
  return { items: itemsOf(j, type), more: !!j.nextPageHttp, total: j.totalResults ?? null };
}

/** The download to take: the rules' attributes for the type (1K-JPG, LQ-1K-JPG, 1K-HDR…), else the smallest. */
export function plan(item) {
  const want = S.download[item.type];
  const D = item.downloads ?? [];
  const d = D.find((x) => x.attributes === want) ?? D.find((x) => x.attributes?.startsWith(want)) ?? [...D].sort((a, b) => (a.size ?? 0) - (b.size ?? 0))[0];
  if (!d) throw new Error(`ambientCG ${item.id}: no download`);
  if (d.extension === 'zip') return { kind: 'zip', url: d.url, size: d.size, name: `${item.id}_${d.attributes}.zip`, attributes: d.attributes };
  return { kind: 'file', url: d.url, size: d.size, name: `${item.id}_${d.attributes}.${d.extension}` };
}

export async function files(get, item) {
  if (item.downloads?.length) return plan(item);
  const j = await get(`${S.api}?id=${encodeURIComponent(item.id)}&include=downloads`);
  return plan({ ...item, downloads: itemsOf(j, item.type)[0]?.downloads ?? [] });
}

const SUFFIX = { color: /_color\.(jpe?g|png)$/i, normal: /_normalgl\.(jpe?g|png)$/i, rough: /_roughness\.(jpe?g|png)$/i, ao: /_ambientocclusion\.(jpe?g|png)$/i, metal: /_metalness\.(jpe?g|png)$/i, height: /_displacement\.(jpe?g|png)$/i };

/** A material zip's maps by role ({ color: name, normal, rough, ao, metal, height }) from its entry names. */
export function mapsInZip(names) {
  const out = {};
  for (const [k, re] of Object.entries(SUFFIX)) {
    const n = names.find((x) => re.test(x));
    if (n) out[k] = n;
  }
  return out;
}
