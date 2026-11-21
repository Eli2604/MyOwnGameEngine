/**
 * A file the app made, handed to you to keep (PLAN3 phase BU): a film recorded by the director
 * (cinema/director.js), a scene, a story, an animation exported as JSON.
 *
 * On a shared page (the editor built as one file, scripts/build-rig-artifact.mjs, published on
 * claude.ai) the page runs in a sandbox where a plain download link does nothing: there it asks
 * the page's `downloads` capability (published with capabilities: { downloads: true }), which
 * shows the viewer a confirmation and saves the file if they accept. Anywhere else (the app
 * served as it is, a file opened locally) a download link, as before.
 *
 *   saveFile(data, filename) → Promise<'saved' | 'declined' | 'link'>
 *   (data: a Blob, a string, an ArrayBuffer or a typed array)
 */

/** The page's downloads capability (claude.ai's runtime), or null: asked once. */
let cap;
function downloads() {
  if (cap !== undefined) return cap;
  const use = typeof window !== 'undefined' ? window.claude?.use : null;
  if (typeof use !== 'function') return (cap = Promise.resolve(null));
  // (no answer within a few seconds: not on such a page after all)
  cap = Promise.race([use.call(window.claude, 'downloads').catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 4000))]);
  return cap;
}

/** A download link clicked (outside a shared page). */
function link(data, filename) {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  return 'link';
}

export async function saveFile(data, filename) {
  const d = await downloads();
  if (!d) return link(data, filename);
  try {
    await d.save({ filename, data });
    return 'saved';
  } catch (e) {
    if (e?.code === 'declined') return 'declined';
    if (e?.code === 'rate_limited') throw new Error('Another file is waiting to be saved: try again in a moment.');
    if (e?.code === 'too_large') throw new Error('The file is too large to hand over here.');
    if (e?.code === 'rejected_extension' || e?.code === 'extension_not_enabled') throw new Error(`This page cannot save a .${filename.split('.').pop()} file.`);
    // (unavailable, not granted, a lifecycle code: as an ordinary download)
    return link(data, filename);
  }
}

/** (for the tests: forget the capability asked for) */
export function resetSaveFile() {
  cap = undefined;
}
