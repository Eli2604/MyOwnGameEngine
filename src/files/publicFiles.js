/**
 * A file of the site's public/ folder read as JSON, the same in the page, a module worker and node (WP-O: one reader
 * for the files the code reads at start, by an index in their folder: the rig files, rig/rigFiles.js; the agents' and
 * groups' examples, files/exampleItems.js). In node (tests, scripts) from the disk; in the page fetched next to it.
 *
 *   readPublicJson('examples/rigs/index.json')   → its JSON (throws with the reason)
 *   readPublicBytes(path)                        → its bytes (Uint8Array; throws with the reason)
 *   readNodeText(url)                            node only: a file's text from the disk (files/figureSculpt.js: the
 *                                                operator/ sources it hashes); a page fetches instead
 *   servedBase(href)                             where the page is served from, for a module worker's address
 *
 * Pure: no three.js, no DOM.
 */

// (node, a fake DOM installed or not: tests install one; the page has no process)
export const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/**
 * Where the page is served from: the document's base; in a module worker (sim/prebuild.worker.js) its own
 * address less /src/… (the dev server) or /assets/… (the build), the page's folder either way.
 */
export const servedBase = (href) => String(href ?? '').replace(/\/(src|assets)\/[^?#]*(?:[?#].*)?$/, '/');
const pageBase = () => globalThis.document?.baseURI ?? servedBase(globalThis.location?.href);

/** A file of public/ (its path there) read as JSON: from the disk in node, else fetched next to the page. */
export async function readPublicJson(path) {
  if (isNode) {
    const fs = process.getBuiltinModule('node:fs');
    return JSON.parse(fs.readFileSync(new URL(`../../public/${path}`, import.meta.url), 'utf8'));
  }
  const r = await fetch(new URL(path, pageBase()));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

/** A file of public/ (its path there) read as bytes (a Uint8Array): from the disk in node, else fetched next to the page. */
export async function readPublicBytes(path) {
  if (isNode) {
    const fs = process.getBuiltinModule('node:fs');
    return new Uint8Array(fs.readFileSync(new URL(`../../public/${path}`, import.meta.url)));
  }
  const r = await fetch(new URL(path, pageBase()));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Node only (behind isNode): a file's text from the disk by its file: URL (throws with the reason). */
export function readNodeText(url) {
  if (!isNode) throw new Error('readNodeText: node only');
  return process.getBuiltinModule('node:fs').readFileSync(url, 'utf8');
}
