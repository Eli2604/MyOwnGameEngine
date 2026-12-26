/**
 * Sketchfab (sketchfab.com; FEAT-336): search needs no token (and allows this page's origin), the download
 * needs the user's own token (pasted in the pane, kept in this browser). Results show the licence, the author
 * and "Models provided by Sketchfab", as its rules ask. license=cc0 on search was checked live 2026-12-24:
 * every result's label "CC0 Public Domain". The download's URLs expire within moments: never kept.
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.sketchfab;

/** The picture nearest 256 px wide. */
export function thumbOf(images = []) {
  return [...images].sort((a, b) => Math.abs((a.width ?? 0) - 256) - Math.abs((b.width ?? 0) - 256))[0]?.url ?? null;
}

export function itemsOf(json) {
  return (json?.results ?? []).map((r) => ({
    source: 'sketchfab',
    id: r.uid,
    title: r.name ?? r.uid,
    thumb: thumbOf(r.thumbnails?.images),
    licenceLabel: r.license?.label ?? 'unknown',
    author: r.user?.displayName ?? r.user?.username ?? null,
    authorUrl: r.user?.profileUrl ?? (r.user?.username ? `https://sketchfab.com/${r.user.username}` : null),
    url: r.viewerUrl ?? S.assetUrl + r.uid,
    type: 'models',
    formats: Object.keys(r.archives ?? {}),
    faces: r.faceCount ?? null,
    downloadable: r.isDownloadable !== false,
  }));
}

/** The search URL; all: every licence (shown greyed out), else the rules' (cc0). */
export function searchUrl({ q = '', page = 0, pageSize = RULES.pageSize, all = false } = {}) {
  const p = new URLSearchParams({ type: 'models', downloadable: 'true', count: String(pageSize) });
  if (q) p.set('q', q);
  if (!all) p.set('license', S.searchLicence);
  if (page) p.set('cursor', String(page * pageSize));
  return `${S.api}/search?${p}`;
}

export async function search(get, opts = {}) {
  if ((opts.type ?? 'models') !== 'models') throw new Error('Sketchfab: models only');
  const j = await get(searchUrl(opts));
  return { items: itemsOf(j), more: !!j.next };
}

/** The download's answer → what to take: the .glb if offered, else the glTF zip. */
export function plan(j) {
  if (j?.glb?.url) return { kind: 'glb', url: j.glb.url, size: j.glb.size ?? null };
  if (j?.gltf?.url) return { kind: 'zip', url: j.gltf.url, size: j.gltf.size ?? null, name: 'model.gltf.zip' };
  throw new Error('Sketchfab: the download offers no glTF');
}

/** What to download (needs the user's token: the pane passes it through the proxy). */
export async function files(get, item) {
  return plan(await get(`${S.api}/models/${encodeURIComponent(item.id)}/download`));
}

/** The token as the Authorization header's value: as pasted when it names its scheme, else the rules' (Token). */
export const authValue = (key) => (/^(Bearer|Token)\s/i.test(String(key)) ? String(key) : `${S.key.scheme} ${key}`);
