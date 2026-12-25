/**
 * The free asset sources (FEAT-336, WP-SOURCES): the adapters, the licence gate and the fetch through the
 * local proxy. The numbers and lists (hosts, licences, terms, limits): src/files/rules/assetSources.json;
 * the sources themselves: docs/engine/free-asset-sources.md.
 *
 * An adapter (one module a source) is pure but for the `get` it is given:
 *   search(get, { q, type, page })  → { items: [item], more }   item: { source, id, title, thumb, licence,
 *                                       licenceLabel, author, url, type, formats, … }
 *   files(get, item)                → { kind: 'gltf'|'glb'|'zip'|'file'|'maps'|'blend', … } what to download
 * get(url, { key, method, body, as }) fetches the source's URL through the proxy (/asset-proxy/<source>/<host>/<path>),
 * as 'json' (default), 'bytes' or 'text'.
 *
 * Local-only (FEAT-369, the user's decision 2026-12-25): a source marked localOnly (Fab, CGTrader, Mixamo, the Agora
 * community) may bring in what its licence lets be used but not redistributed: importMode says 'local', and the import
 * keeps it out of git, marked, and out of exports and builds (rules: localOnly). A source marked manual has no download
 * here: the user downloads the file on the site (signed in there) and drops it on the pane with its licence.
 */
import RULES from '../../files/rules/assetSources.json' with { type: 'json' };
import * as polyhaven from './polyhaven.js';
import * as ambientcg from './ambientcg.js';
import * as sketchfab from './sketchfab.js';
import * as blendkit from './blendkit.js';
import * as blendswap from './blendswap.js';
import * as fab from './fab.js';

export { RULES };
export const ADAPTERS = { polyhaven, ambientcg, sketchfab, blendkit, blendswap, fab };

/** A licence label as a site gives it (CC0 Public Domain, cc_zero, CC Attribution-NonCommercial…) → its key: 'CC0', 'CC-BY-NC-SA'…, 'Royalty Free', or 'unknown'. */
export function licenceKey(label) {
  if (!label) return 'unknown';
  const n = ` ${String(label).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const alias = RULES.licenceAliases[n.trim()];
  if (alias) return alias;
  if (/ cc0 | cc ?zero | public domain /.test(n)) return 'CC0';
  if (/ (cc|creative commons|attribution) /.test(n)) {
    const nc = / nc | noncommercial | non commercial /.test(n);
    const sa = / sa | sharealike | share alike /.test(n);
    const nd = / nd | noderivs | noderivatives | no derivatives /.test(n);
    if (/ by | attribution /.test(n)) return ['CC-BY', nc && 'NC', sa && 'SA', nd && 'ND'].filter(Boolean).join('-');
  }
  if (/ royalty free /.test(n)) return 'Royalty Free';
  if (/ editorial /.test(n)) return 'Editorial';
  if (/ standard /.test(n)) return 'Standard';
  return 'unknown';
}

/**
 * The licence gate: may this be imported into the repo? → { ok, why }. allowed: the licences allowed
 * (default: the rules', CC0 only). A source whose rules say no import (FreePBR) is refused whatever it says.
 */
export function licenceGate(source, licence, allowed = RULES.allowedLicences) {
  const S = RULES.sources[source];
  if (!S) return { ok: false, why: `unknown source "${source}"` };
  if (S.import === false) return { ok: false, why: `${S.label}: its terms do not let files be redistributed (link only, see docs/engine/free-asset-sources.md)` };
  const key = licenceKey(licence);
  if (allowed.includes(key)) return { ok: true, why: `${key}: allowed` };
  return { ok: false, why: `${key === 'unknown' ? `licence "${licence ?? '?'}" is unknown` : key}: not allowed here (only ${allowed.join(', ')}: the repo is redistributed and has no credits screen; src/files/rules/assetSources.json)` };
}

/**
 * How an item may come in → { mode, why }: 'repo' (the licence gate lets it into the repo), 'local' (local-only: a source
 * marked localOnly and a licence of the rules' localOnly.licences: kept out of git, exports and builds), or 'no'.
 */
export function importMode(source, licence) {
  const g = licenceGate(source, licence);
  if (g.ok) return { mode: 'repo', why: g.why };
  const S = RULES.sources[source];
  if (!S?.localOnly || S.import === false) return { mode: 'no', why: g.why };
  const key = licenceKey(licence);
  const L = RULES.localOnly;
  if (L.licences.includes(key)) return { mode: 'local', why: `${key}: local-only (its licence does not let the repo share it: kept in this browser and ${L.folder}/, out of git, exports and builds)` };
  return { mode: 'no', why: `${key === 'unknown' ? `licence "${licence ?? '?'}" is unknown` : key}: not imported (${key === 'Editorial' ? 'news use only' : 'not a licence local-only allows'}; src/files/rules/assetSources.json localOnly)` };
}

/** A source URL as the proxy's: https://host/path?q → <base>/asset-proxy/<source>/host/path?q. Throws for a host not allowed. */
export function proxied(source, url, base = '') {
  const u = new URL(url);
  const S = RULES.sources[source];
  if (!S || !S.hosts.includes(u.hostname) || u.protocol !== 'https:') throw new Error(`${source}: ${u.hostname} is not one of its hosts`);
  return `${base}${RULES.proxyPrefix}${source}/${u.hostname}${u.pathname}${u.search}`;
}

/**
 * A `get` for a source's adapter: through the proxy (base: the dev server's origin, '' in the page), the user's key
 * (if any) in the key header for the proxy to pass on. fetchFn: fetch (a stub in tests).
 */
export function sourceGet(source, { fetchFn = globalThis.fetch, base = '', key = null } = {}) {
  return async (url, { method = 'GET', body = null, as = 'json', auth = true } = {}) => {
    const headers = {};
    if (key && auth) headers[RULES.keyHeader] = key;
    if (body != null) headers['content-type'] = 'application/json';
    const r = await fetchFn(proxied(source, url, base), { method, headers, body: body == null ? undefined : JSON.stringify(body) });
    if (!r.ok) {
      let msg = `${r.status}`;
      try {
        const j = await r.json();
        msg += `: ${j.error ?? j.message ?? j.detail ?? JSON.stringify(j).slice(0, 200)}`;
      } catch {
        /* no JSON */
      }
      throw new Error(`${RULES.sources[source]?.label ?? source}: ${msg}`);
    }
    if (as === 'bytes') return new Uint8Array(await r.arrayBuffer());
    if (as === 'text') return r.text();
    return r.json();
  };
}

/** The sources the pane lists: { id, label, types, key, pack, linkOnly, attribution }. */
export function sourceList() {
  return Object.entries(RULES.sources).map(([id, S]) => ({ id, label: S.label, types: S.types, key: S.key ?? null, pack: !!S.pack, linkOnly: !!S.linkOnly, attribution: S.attribution ?? null, site: S.site, manual: !!S.manual, search: !!ADAPTERS[id], localOnly: !!S.localOnly, licences: S.licences ?? null, howTo: S.howTo ?? null }));
}

/** An item checked by the gate: the item with `importable`, `mode` ('repo', 'local', 'no'; importMode), `localOnly` and `why` set. */
export const gated = (item, allowed) => {
  const lic = item.licenceLabel ?? item.licence;
  const g = licenceGate(item.source, lic, allowed);
  const m = g.ok ? { mode: 'repo', why: g.why } : importMode(item.source, lic);
  return { ...item, licence: licenceKey(lic), importable: m.mode !== 'no', mode: m.mode, localOnly: m.mode === 'local', why: m.why };
};

/** Search a source: its adapter's results, each through the gate. */
export async function searchSource(source, get, opts) {
  const A = ADAPTERS[source];
  if (!A) throw new Error(`${source}: no search (a pack source: drop its zip on the library)`);
  const r = await A.search(get, opts);
  return { ...r, items: r.items.map((it) => gated(it)) };
}

/** A plain id for a folder: lower case, dashes. */
export const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'asset';
