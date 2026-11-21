import { openKvStore } from '../ui/saveStore.js';

/**
 * A scene's version history (PLAN3 phase GL): snapshots of the scene as it was (its JSON, as undo
 * keeps it: editor/editor.js state()), kept in this browser (IndexedDB 'fireSimVersions'), per
 * scene, newest first. Kept by hand (Version history › Keep this version, with a note), and by
 * themselves: on Save in this browser, and while you edit, every few minutes that something
 * changed. A version is opened again as the scene (undo can take you back to before it).
 * At most KEEP_AUTO automatic ones per scene (the oldest go); those kept by hand stay.
 *
 *   const V = new SceneVersions(store?); await V.keep(sceneName, json, { note, auto })
 *   await V.list(sceneName) → [{ id, scene, note, auto, savedAt, size }]; V.get(id) → json; V.remove(id)
 *   V.maybeAuto(sceneName, json, now) → kept one if AUTO_EVERY ms have passed and it differs
 */
export const KEEP_AUTO = 20;
export const AUTO_EVERY = 5 * 60 * 1000;

export class SceneVersions {
  constructor(store = null) {
    this.store = store ? Promise.resolve(store) : openKvStore('fireSimVersions', 'versions', 'versionMeta');
    this.lastAuto = new Map(); // scene → { t, json }
    this.n = 0;
  }

  async keep(scene, json, { note = '', auto = false, now = Date.now() } = {}) {
    const S = await this.store;
    const id = `${scene}|${now}|${this.n++}`;
    await S.put(id, { scene, note, auto, savedAt: now, size: json.length }, json);
    if (auto) {
      this.lastAuto.set(scene, { t: now, json });
      const autos = (await this.list(scene)).filter((v) => v.auto);
      for (const v of autos.slice(KEEP_AUTO)) await S.remove(v.id);
    }
    return id;
  }

  async list(scene) {
    const all = await (await this.store).list();
    return all.filter((v) => v.scene === scene).sort((a, b) => b.savedAt - a.savedAt);
  }

  async get(id) {
    return (await (await this.store).get(id))?.bytes ?? null;
  }

  async remove(id) {
    return (await this.store).remove(id);
  }

  /** While editing: a version of its own every AUTO_EVERY ms, if the scene changed since the last. */
  async maybeAuto(scene, json, now = Date.now()) {
    const last = this.lastAuto.get(scene);
    if (last && (now - last.t < AUTO_EVERY || last.json === json)) return null;
    if (!last) {
      // (the first change of a session: from now; the scene as it was opened is a version already if it was kept)
      this.lastAuto.set(scene, { t: now, json });
      return null;
    }
    return this.keep(scene, json, { auto: true, now, note: 'while editing' });
  }
}
