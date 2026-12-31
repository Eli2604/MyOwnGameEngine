/**
 * The assistant's generation tools (FEAT-3, FEAT-4; editor/assistantTools.js's "generate" group), the same for the
 * editor's own Chat, Continue and any MCP client:
 *
 *   modelFromPhoto       a picture → a full 3D model (cut out here, TRELLIS.2 by the local trellis.cpp server,
 *                        or a rented GPU server when allowed in 📦 Objects: objects/generate.js), into the 📦 Objects library;
 *                        what it shows found (subject: a person, an animal of a species, an object; WP-PICPERSON,
 *                        objects/pictureSubject.js) and, make: true, made (the blank person dressed from the picture, or
 *                        the species' agent, into the agents' library); objectOnly: true (FEAT-478) just the object,
 *                        nothing looked at, made or rigged by itself
 *   pictureStep          one step on demand on an object made from a picture (FEAT-478): find what it shows, or make it
 *   modelFromPointCloud  a point cloud (PLY, XYZ, PTS…) meshed (objects/scan.js), into the 📦 Objects library
 *   clipFromVideo        a video of a person → an animation clip of our skeleton (MediaPipe: rig/videoMocapRun.js,
 *                        rig/videoMocap.js), into the Rig's clip library
 *   objectMotion         an object rigged as a four-legged animal (objects/rigFit.js: a camel moving as a horse),
 *                        or its trunk and leaves swaying in the wind (objects/wind.js: a palm)
 *   saveObjectToProject  an object written to the project (public/library/objects/: git; objects/projectLibrary.js)
 *   buildHouse           a house file written by the house generator from its parameters (world/gen/building/houseGenerator.js:
 *                        "a two-storey brick house with 3 windows a side"); placeObject { type: 'house', params: { file } }
 *
 * They take minutes and make one thing each, so they are done when called (no preview): the object is the
 * library's like any imported one (placeObject { object } puts it in the world), the clip one undo step.
 * The picture, cloud or video: a data URL, base64 (with mime), or a URL the page can fetch; through the MCP
 * server also a file on this machine (file: its path, read by the server: scripts/mcp-server.mjs).
 */
import { objectsStage } from './assistantObjects.js';

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'application/octet-stream': 'bin', 'application/pdf': 'pdf', 'image/vnd.dxf': 'dxf', 'image/vnd.dwg': 'dwg', 'image/svg+xml': 'svg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/flac': 'flac' };

/** A tool's media argument (a data URL, base64, a URL) as a File named name (its extension from its type). */
export async function mediaFile(src, { name = 'file', mime = null, what = 'file' } = {}) {
  src = String(src ?? '');
  let type = mime, data;
  const du = /^data:([a-z]+\/[a-z0-9.+-]+)?(;[^,]*)?,(.*)$/is.exec(src);
  if (du) {
    type = du[1] ?? type;
    data = /;base64/i.test(du[2] ?? '') ? Uint8Array.from(atob(du[3]), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(du[3]));
  } else if (/^(https?:|\/|blob:)/.test(src)) {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`${src}: ${r.status}`);
    type ??= r.headers.get('content-type')?.split(';')[0] ?? null;
    data = new Uint8Array(await r.arrayBuffer());
    if (!/\.[a-z0-9]+$/i.test(name)) name = `${name}${src.match(/(\.[a-z0-9]{2,4})(?:[?#].*)?$/i)?.[1] ?? ''}`;
  } else if (src) data = Uint8Array.from(atob(src.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  if (!data?.length) throw new Error(`${what}: a data URL, base64 (with its mime), or a URL the page can fetch (through MCP: file, a path on this machine).`);
  if (!/\.[a-z0-9]+$/i.test(name) && EXT[type]) name = `${name}.${EXT[type]}`;
  return new File([data], name, { type: type ?? '' });
}

const nameOf = (a, fallback) => String(a.name ?? a.fileName ?? fallback).replace(/\.[^.]+$/, '');
/** An object of the library by name or id (else the one open in 📦 Objects): → { P (its panel), id }. */
export async function libraryObject(api, object) {
  const st = await objectsStage(api, false);
  const P = st.panel;
  let id = P.doc?.().entry?.id;
  if (object) {
    const all = (await P.store?.list?.()) ?? [];
    const w = String(object).toLowerCase();
    const E = all.find((e) => e.id === object) ?? all.find((e) => e.name.toLowerCase() === w) ?? all.find((e) => e.name.toLowerCase().includes(w));
    if (!E) throw new Error(`No object "${object}" in the 📦 Objects library (${all.slice(0, 12).map((e) => e.name).join(', ')}).`);
    id = E.id;
  }
  if (!id) throw new Error('Name the object (object), or open one in 📦 Objects.');
  return { P, id };
}
const brief = (E) => (E ? { id: E.id, name: E.name, source: E.source, ...(E.shape?.size ? { size: E.shape.size.map((v) => +(+v).toFixed(2)) } : {}) } : null);
/**
 * A model just imported whole (a photo, a point cloud): propose how it splits into pieces from
 * what it is (objects/pieces.js proposePieces: names, materials, connected parts), kept on the
 * object (its pieces and tags) so the editor shows them in the hierarchy and exploded.
 */
async function proposeOnImport(P, entry) {
  try {
    const { loadDesign } = await import('../objects/library.js');
    const { proposePieces } = await import('../objects/pieces.js');
    const { normalizeEntry } = await import('../objects/modelLibrary.js');
    const D = await loadDesign(P.store, entry.id);
    if (!D?.mesh) return null;
    const r = proposePieces(entry, D.mesh);
    const E = normalizeEntry({ ...entry, pieces: r.pieces, tags: [...new Set([...(entry.tags ?? []), ...r.tags])] });
    await P.store.save(E);
    if (P.doc?.().entry?.id === entry.id) await P.select?.(entry.id);
    return r;
  } catch (e) {
    console.warn('propose pieces', e);
    return null;
  }
}

export const generateMethods = {
  async modelFromPhoto(a) {
    const st = await objectsStage(this);
    const P = st.panel;
    if (!P.modelFromPhoto) throw new Error('This editor’s 📦 Objects has no photo-to-model.');
    const file = await mediaFile(a.image, { name: nameOf(a, 'photo'), mime: a.mime, what: 'image' });
    // (a.server: a rented GPU server; the user's "Allow a rented GPU server" box in 📦 Objects is still required)
    if (a.subject) (await import('../objects/pictureSubject.js')).parseSubject(a.subject);
    // (objectOnly, FEAT-478: just the object, kept as it came; nothing looked at, split, made or rigged by itself)
    if (a.objectOnly && a.make) throw new Error('objectOnly keeps just the object: make it later (pictureStep { step: "make" }), or drop objectOnly.');
    const r = await P.modelFromPhoto(file, { matte: a.matte ?? 'auto', res: a.resolution ?? 512, ...(a.server ? { server: a.server } : {}), name: a.name ?? null, subject: a.subject ?? 'auto', objectOnly: !!a.objectOnly });
    if (a.objectOnly)
      return {
        summary: `${r.entry?.name ?? 'The model'}: made from ${file.name} by TRELLIS.2 in ${r.seconds} s (background: ${r.how}); kept as just the object in the 📦 Objects library (not looked at, sculpted, dressed or rigged). Each step on demand: pictureStep { step: "find" } (what it shows), pictureStep { step: "make" }, objectMotion { rig: "person" }, or by hand in 📦 Objects.`,
        object: brief(r.entry),
        objectOnly: true,
        seconds: r.seconds,
        background: r.how,
      };
    const prop = r.entry ? await proposeOnImport(P, r.entry) : null;
    // (what it shows, WP-PICPERSON: found on import, the choice given over it; made when asked)
    const S = r.subject ?? null;
    const made = a.make && r.entry && P.makeFromPicture ? await P.makeFromPicture(r.entry.id, { choice: a.subject ?? null }) : null;
    const shows = S ? ` It shows ${S.kind === 'animal' ? `an animal (${S.species})` : `a${S.kind === 'object' ? 'n' : ''} ${S.kind}`}${S.choice === 'auto' ? ` (found: ${S.found.why})` : ` (chosen; found: ${S.found.kind})`}.${made ? ` ${made.summary}` : S.kind !== 'object' ? ` make: true (or 📦 Objects › Physics › What the picture shows › Make it) makes it.` : ''}` : '';
    return {
      summary: `${r.entry?.name ?? 'The model'}: made from ${file.name} by TRELLIS.2 in ${r.seconds} s (background: ${r.how}); in the 📦 Objects library, open there. placeObject { object: "${r.entry?.name}" } puts it in the world.${shows} A person in it as a mesh is rigged only when asked: objectMotion { rig: "person" } (its joints from the photo this session).${prop ? ` Proposed pieces: ${prop.pieces.map((p) => p.name).join(', ')}${prop.tags.length ? ` (tags: ${prop.tags.join(', ')})` : ''}; edit or explode them in 📦 Objects (setObjectPieces, promotePiece).` : ''}`,
      object: brief(r.entry),
      ...(S ? { subject: { kind: S.kind, species: S.species, found: S.found.kind + (S.found.species ? `:${S.found.species}` : ''), why: S.found.why, nearest: S.nearest.map((n) => n.id) } } : {}),
      ...(made ? { made: { kind: made.kind, agent: made.agent?.name ?? null, garments: (made.garments ?? []).map((g) => ({ kind: g.t, object: g.object, colour: g.col, cut: g.cut, length: g.length })) } } : {}),
      ...(prop ? { pieces: prop.pieces.map((p) => ({ name: p.name, material: p.material ?? null, tags: p.tags ?? [] })), tags: prop.tags } : {}),
      seconds: r.seconds,
      background: r.how,
    };
  },
  async modelFromPointCloud(a) {
    const st = await objectsStage(this);
    const P = st.panel;
    const file = await mediaFile(a.cloud, { name: nameOf(a, 'cloud'), mime: a.mime ?? 'application/octet-stream', what: 'cloud' });
    if (!/\.[a-z0-9]+$/i.test(file.name)) throw new Error('cloud: its file name with the extension (name: "scan.ply"; PLY, XYZ, PTS, TXT, CSV).');
    const E = await P.importCloud(file, { throws: true, res: a.cell ?? null });
    if (!E) throw new Error('Nothing was made from it.');
    const prop = await proposeOnImport(P, E);
    return {
      summary: `${E.name}: ${E.stats ? `${E.stats.points.toLocaleString()} points → ${E.stats.tris.toLocaleString()} faces` : 'imported'}; in the 📦 Objects library, open there. placeObject { object: "${E.name}" } puts it in the world.${prop ? ` Proposed pieces: ${prop.pieces.map((p) => p.name).join(', ')}; edit or explode them in 📦 Objects.` : ''}`,
      object: brief(E),
      ...(prop ? { pieces: prop.pieces.map((p) => ({ name: p.name, material: p.material ?? null, tags: p.tags ?? [] })), tags: prop.tags } : {}),
    };
  },
  /** The house generator's parameters (world/gen/building/houseGenerator.js HOUSE_PARAMS) → its file, written to the project. */
  async buildHouse(a = {}) {
    const { HOUSE_PARAMS, houseParams, generateHouse } = await import('../world/gen/building/houseGenerator.js');
    const bad = Object.keys(a).filter((k) => !(k in HOUSE_PARAMS));
    if (bad.length) throw new Error(`Not a house parameter: ${bad.join(', ')} (they are ${Object.keys(HOUSE_PARAMS).join(', ')}).`);
    const r = await generateHouse(a);
    const p = houseParams(a);
    return {
      summary: `A ${p.width} × ${p.depth} m house of ${p.storeys} storey${p.storeys > 1 ? 's' : ''}, ${p.wallMaterial} walls, ${p.windowsPerSide} windows a side: ${r.saved === 'there' ? 'its file was there already' : r.saved ? 'its file written to the project' : `its file kept in this page (${r.error})`}, ${r.id}. placeObject { type: "house", params: { file: "${r.id}" }, x, z } puts it in the world.`,
      file: r.id,
      params: p,
    };
  },
  async saveObjectToProject(a = {}) {
    const { P, id } = await libraryObject(this, a.object);
    const { saveToProject } = await import('../objects/projectLibrary.js');
    const r = await saveToProject(P.store, id);
    return { summary: `${r.item.name}: saved to the project (public/library/objects/${r.item.id}/, ${r.written.length} files); every editor of the project loads it.`, written: r.written, id: r.item.id };
  },
  /** One step on demand on an object made from a picture this session (FEAT-478): find what it shows, or make it. */
  async pictureStep(a = {}) {
    const { P, id } = await libraryObject(this, a.object);
    if (a.subject) (await import('../objects/pictureSubject.js')).parseSubject(a.subject);
    if (!P.findSubject || !P.cutouts?.has?.(id)) throw new Error('Not made from a picture in this session (its cut-out is kept for the session only): modelFromPhoto first.');
    if (a.step === 'find') {
      const S = await P.findSubject(id, { choice: a.subject ?? 'auto' });
      await P.redraw?.();
      return { summary: `It shows ${S.kind === 'animal' ? `an animal (${S.species})` : `a${S.kind === 'object' ? 'n' : ''} ${S.kind}`} (${S.choice === 'auto' ? `found: ${S.found.why}` : `chosen; found: ${S.found.kind}`}). Make it: pictureStep { step: "make" }; rig it: objectMotion { rig: "person" }.`, subject: { kind: S.kind, species: S.species, found: S.found.kind } };
    }
    if (a.step === 'make') {
      const made = await P.makeFromPicture(id, { choice: a.subject ?? null });
      return { summary: made.summary, made: { kind: made.kind, agent: made.agent?.name ?? null, garments: (made.garments ?? []).map((g) => ({ kind: g.t, object: g.object, colour: g.col, cut: g.cut, length: g.length })) } };
    }
    throw new Error('step: "find" (what it shows) or "make" (the person or animal from it).');
  },
  /** rig: 'fit' (a four-legged skeleton) | 'person' (the operator's bones, the Rig's clips on it: objects/humanFit.js) | 'none'; wind: how its leaves are found | 'none'; parts { name: trunk | leaves | none }. */
  async objectMotion(a = {}) {
    const { P, id } = await libraryObject(this, a.object);
    const M = await import('../objects/motionEdit.js');
    const rigging = a.rig ?? (a.forward || a.height || a.like ? 'fit' : null);
    const winding = a.wind ?? (a.parts || a.kind || a.strength != null ? 'keep' : null);
    if (!rigging && !winding) throw new Error('rig: "fit" (a four-legged animal), "person", or wind: how its leaves are found ("colour", "height", "parts"; "none": still).');
    const out = { id, summary: '' };
    if (rigging === 'none') out.summary = `${(await M.unrigObject(P.store, id)).name}: its rig taken off.`;
    else if (rigging === 'person') {
      // (the Objects' 🧍 Rig as a person: the photo's pose when it was made from one this session, else its 3D model)
      const r = P.rigPerson ? await P.rigPerson(id, { forward: a.forward, height: a.height }) : await M.rigObject(P.store, id, { kind: 'human', forward: a.forward, height: a.height });
      Object.assign(out, { summary: r.summary, rig: { kind: 'human', forward: r.rig.forward, height: r.rig.height, from: r.rig.from, joints: r.from ?? 'mesh' }, share: r.share });
    }
    else if (rigging) {
      const r = await M.rigObject(P.store, id, { forward: a.forward, like: a.like, height: a.height });
      Object.assign(out, { summary: r.summary, rig: { forward: r.rig.forward, height: r.rig.height, length: r.rig.length, shoulder: r.rig.shoulder, like: r.rig.like }, share: r.share });
    }
    if (winding) {
      const wind = winding === 'keep' ? (a.strength != null ? { strength: a.strength } : undefined) : winding === 'none' ? null : { leaves: winding, ...(a.strength != null ? { strength: a.strength } : {}), ...(a.leafFrom != null ? { leafFrom: a.leafFrom } : {}) };
      const r = await M.setObjectWind(P.store, id, wind, a.parts ?? null, a.kind ?? null);
      out.summary = [out.summary, r.summary].filter(Boolean).join(' ');
      if (r.leaves != null) out.leaves = Math.round(r.leaves * 100) / 100;
    }
    if (P.doc?.().entry?.id === id) await P.select(id);
    return out;
  },
  async clipFromVideo(a) {
    const { trackVideo } = await import('../rig/videoMocapRun.js');
    const { retarget, restLocalOf } = await import('../rig/videoMocap.js');
    const { REST, loadOperatorAssets } = await import('../operator/rig.js');
    const { newClip, saveAsClip, loadCustom, saveCustom, installCustom } = await import('../ai/customAnims.js');
    const file = await mediaFile(a.video, { name: nameOf(a, 'video'), mime: a.mime, what: 'video' });
    const frames = await trackVideo(file, { model: a.model ?? 'full', from: a.from, to: a.to });
    // (the rest pose the clip's keys play over: the figure's own, as the Rig has it; cached once loaded)
    const restClip = (await loadOperatorAssets({ lod: 'game' })).clips._rest;
    const r = retarget(frames, { rest: REST, restLocal: restLocalOf(restClip), mirror: !!a.mirror });
    if (!r) throw new Error(`Nobody was found in the video (${frames.length} frames looked at): the whole body should be in view.`);
    const name = a.name ?? nameOf(a, 'Motion capture');
    const c = newClip({ name, label: name, group: a.group ?? 'Moving', length: r.length, loop: !!a.loop });
    Object.assign(c, { length: r.length, bones: r.bones, root: r.root });
    const before = loadCustom(this.o.storage);
    const after = loadCustom(this.o.storage);
    const id = saveAsClip(after, c, { name });
    const put = (v) => (saveCustom(v, this.o.storage), installCustom(v));
    put(after);
    const entry = { label: `A clip "${name}" from a video`, undo: () => put(before), redo: () => put(after) };
    if (this.ed.pushUndo) this.ed.pushUndo(entry);
    else (this.ed.undo ??= []).push(entry);
    return {
      summary: `A clip "${name}" (${id}): ${r.length.toFixed(1)} s from ${r.seen} of ${r.frames} frames of ${file.name}; in the Rig’s clips (🦴 Rig › Clips), one undo step.`,
      clipId: id,
      length: +r.length.toFixed(2),
      frames: r.frames,
      seen: r.seen,
    };
  },
};
