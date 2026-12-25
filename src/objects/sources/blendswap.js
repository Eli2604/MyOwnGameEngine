/**
 * Blend Swap (blendswap.com; FEAT-336): REST API with the user's own key (bsk_live_…) for search too (a
 * search without one answered 401 "Missing, invalid, or revoked API key", 2026-12-24). The answers' shapes were
 * not seen (no account used): read loosely here, the likely names each. Licences are declared by the uploader
 * (not verified by the site). Downloads draw on the user's daily allowance, then credits: one at a time.
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.blendswap;
const first = (...v) => v.find((x) => x != null && x !== '');

export function itemsOf(json) {
  const list = Array.isArray(json) ? json : first(json?.data, json?.assets, json?.results, json?.items) ?? [];
  return list.map((r) => {
    const id = String(first(r.id, r.slug, r.uuid));
    const lic = first(r.license?.slug, r.license?.name, typeof r.license === 'string' ? r.license : null, r.licence);
    return {
      source: 'blendswap',
      id,
      title: first(r.title, r.name, id),
      thumb: first(r.thumbnail_url, r.thumbnail, r.image_url, r.preview_url, r.images?.[0]?.url, r.images?.[0]) ?? null,
      licenceLabel: lic ?? 'unknown',
      author: first(r.author?.username, r.author?.name, typeof r.author === 'string' ? r.author : null, r.user?.username, r.uploader) ?? null,
      url: first(r.url, r.html_url, S.assetUrl + id),
      type: 'models',
      formats: (first(r.formats, r.file_formats, r.files?.map((f) => f.format)) ?? []).map((f) => String(f.format ?? f).toLowerCase()),
      licenceVerified: false,
    };
  });
}

export function searchUrl({ q = '', page = 0, all = false, format = null } = {}) {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (!all) p.set('license', S.searchLicence);
  if (format) p.set('format', format);
  if (page) p.set('page', String(page + 1));
  return `${S.api}/assets?${p}`;
}

export async function search(get, opts = {}) {
  if ((opts.type ?? 'models') !== 'models') throw new Error('Blend Swap: models only');
  const j = await get(searchUrl(opts));
  const more = !!first(j?.next, j?.links?.next, j?.meta?.next_page, j?.has_more, j?.pagination?.next);
  return { items: itemsOf(j), more };
}

/** The format to ask for: a glTF/GLB, an FBX or OBJ, else the .blend. */
export function pickFormat(formats = []) {
  return ['glb', 'gltf', 'fbx', 'obj', 'blend'].find((f) => formats.includes(f)) ?? 'blend';
}

/** The download's answer → what to take. */
export function plan(j, format) {
  const url = first(j?.url, j?.download_url, j?.data?.url, j?.data?.download_url);
  if (!url) throw new Error(`Blend Swap: no download URL in the answer${j?.error ? ` (${j.message ?? j.error})` : ''}`);
  const ext = (/\.([a-z0-9]+)(?:[?#]|$)/i.exec(new URL(url).pathname)?.[1] ?? format).toLowerCase();
  const kind = ext === 'glb' ? 'glb' : ext === 'blend' ? 'blend' : ext === 'zip' ? 'zip' : ['fbx', 'obj', 'gltf'].includes(ext) ? 'file' : 'zip';
  return { kind, url, name: `model.${ext}` };
}

export async function files(get, item) {
  const format = pickFormat(item.formats);
  return plan(await get(`${S.api}/downloads`, { method: 'POST', body: { asset_id: item.id, format } }), format);
}
