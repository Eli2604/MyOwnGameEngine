/**
 * BlendKit (blendkit.com; FEAT-336): public search (Django REST: count, next, results), no key; licences
 * royalty_free and cc_zero. Only CC0 items fit the repo (its terms 5.4 and 5.8 forbid redistributing or
 * exporting Royalty Free models), so the search asks for license:cc_zero unless all are asked for. A file's
 * downloadUrl answers { filePath } (a signed URL); for a free CC0 item it did without a key (checked live
 * 2026-12-24). Most items are .blend; some have a .glb (fileType 'gltf'). Kept gentle: one search a page.
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.blendkit;

export function itemsOf(json, type) {
  return (json?.results ?? []).map((r) => ({
    source: 'blendkit',
    id: r.id,
    baseId: r.assetBaseId ?? null,
    title: r.displayName || r.name || r.id,
    thumb: r.thumbnailSmallUrl ?? r.thumbnailMiddleUrl ?? null,
    licenceLabel: r.license ?? 'unknown',
    author: [r.author?.firstName, r.author?.lastName].filter(Boolean).join(' ') || null,
    url: r.assetBaseId ? `${S.assetUrl}${r.assetBaseId}/` : S.site,
    type,
    formats: [...new Set((r.files ?? []).filter((f) => !f.isThumbnail && !/thumbnail/i.test(f.fileType)).map((f) => f.fileType))],
    files: (r.files ?? []).filter((f) => !f.isThumbnail).map((f) => ({ fileType: f.fileType, downloadUrl: f.downloadUrl, size: f.fileUploadSize ?? null })),
    free: r.isFree !== false,
    tags: r.tags ?? [],
  }));
}

export function searchUrl({ q = '', type = 'models', page = 0, pageSize = RULES.pageSize, all = false } = {}) {
  const parts = [`asset_type:${S.typeNames[type] ?? type}`, 'is_free:true'];
  if (!all) parts.push(`license:${S.searchLicence}`);
  parts.push(...String(q).split(/\s+/).filter(Boolean));
  return `${S.api}/search/?query=${parts.map(encodeURIComponent).join('+')}&page=${page + 1}&page_size=${pageSize}`;
}

export async function search(get, opts = {}) {
  const type = opts.type ?? 'models';
  if (!S.typeNames[type]) throw new Error(`BlendKit has no "${type}"`);
  const j = await get(searchUrl(opts));
  return { items: itemsOf(j, type), more: !!j.next, total: j.count ?? null };
}

const uuid = () => (globalThis.crypto?.randomUUID?.() ?? '00000000-0000-4000-8000-000000000000');

/** Which file to take: a .glb (fileType gltf) if there is one, else the .blend. */
export function pick(item) {
  return item.files?.find((f) => f.fileType === 'gltf') ?? item.files?.find((f) => f.fileType === 'blend') ?? null;
}

/** What to download: the file's signed URL from its downloadUrl. */
export async function files(get, item) {
  const f = pick(item);
  if (!f) throw new Error(`BlendKit ${item.title}: no .glb or .blend file`);
  const j = await get(`${f.downloadUrl}?scene_uuid=${uuid()}`);
  const url = j.filePath ?? j.filePaths?.[0]?.url;
  if (!url) throw new Error(`BlendKit ${item.title}: no file path in the answer`);
  return f.fileType === 'gltf' ? { kind: 'glb', url, size: f.size } : { kind: 'blend', url, size: f.size, name: `${item.id}.blend` };
}
