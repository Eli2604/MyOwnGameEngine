/**
 * Poly Haven (polyhaven.com, CC0; FEAT-336): its public API, no key. The list of a type (/assets?t=…) is
 * searched here by name, tags and categories (the list is small: ~85 furniture models, a few hundred
 * textures); /files/<id> gives each format's files at each resolution. Shapes checked live 2026-12-24.
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };

const S = RULES.sources.polyhaven;
const T = { models: 'models', textures: 'textures', hdris: 'hdris' };
const FORMATS = { models: ['gltf', 'fbx', 'blend', 'usd'], textures: ['jpg', 'png', 'exr'], hdris: ['hdr', 'exr'] };

/** The /assets list (an object keyed by id) as items, the words of q all found in its name, tags or categories. */
export function itemsOf(list, type, q = '') {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(list ?? {})
    .filter(([id, a]) => {
      const hay = [id, a.name, ...(a.tags ?? []), ...(a.categories ?? [])].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => (b[1].download_count ?? 0) - (a[1].download_count ?? 0))
    .map(([id, a]) => ({
      source: 'polyhaven',
      id,
      title: a.name ?? id,
      thumb: a.thumbnail_url ?? null,
      licenceLabel: S.licence,
      author: Object.keys(a.authors ?? {}).join(', ') || null,
      url: S.assetUrl + id,
      type,
      formats: FORMATS[type],
      // (its real size, mm: a texture's tile in metres)
      dims: Array.isArray(a.dimensions) ? a.dimensions : null,
      tags: a.tags ?? [],
    }));
}

/** Search: { items, more }. */
export async function search(get, { q = '', type = 'models', page = 0, pageSize = RULES.pageSize } = {}) {
  if (!T[type]) throw new Error(`Poly Haven has no "${type}"`);
  const all = itemsOf(await get(`${S.api}/assets?t=${T[type]}`), type, q);
  return { items: all.slice(page * pageSize, (page + 1) * pageSize), more: all.length > (page + 1) * pageSize, total: all.length };
}

const MAPS = { color: 'Diffuse', normal: 'nor_gl', arm: 'arm', ao: 'AO', rough: 'Rough', metal: 'Metal', height: 'Displacement' };

/** What /files/<id> says to download for the item, at res ('1k'…). */
export function plan(files, item, res = RULES.importResolution) {
  if (item.type === 'models') {
    const g = files.gltf?.[res]?.gltf;
    if (!g) throw new Error(`Poly Haven ${item.id}: no ${res} glTF`);
    return { kind: 'gltf', main: { name: g.url.split('/').pop(), url: g.url, size: g.size, md5: g.md5 }, include: Object.entries(g.include ?? {}).map(([path, f]) => ({ path, url: f.url, size: f.size, md5: f.md5 })) };
  }
  if (item.type === 'textures') {
    const maps = {};
    for (const [k, n] of Object.entries(MAPS)) {
      const f = files[n]?.[res]?.jpg;
      if (f) maps[k] = { url: f.url, size: f.size, md5: f.md5 };
    }
    if (!maps.color) throw new Error(`Poly Haven ${item.id}: no ${res} colour map`);
    return { kind: 'maps', maps, tile: item.dims ? +(item.dims[0] / 1000).toFixed(2) : null };
  }
  const h = files.hdri?.[res]?.hdr;
  if (!h) throw new Error(`Poly Haven ${item.id}: no ${res} .hdr`);
  return { kind: 'file', name: h.url.split('/').pop(), url: h.url, size: h.size, md5: h.md5 };
}

/** What to download (its /files). */
export async function files(get, item, { res } = {}) {
  return plan(await get(`${S.api}/files/${encodeURIComponent(item.id)}`), item, res);
}
