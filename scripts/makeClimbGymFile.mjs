/**
 * The climbing gym as library files (FEAT-200; PLAN3 DR, models/climbGym.js, render/climbGym.js before):
 * the hall inside (its floors, walls, glass front, trusses, ducts, mats, rooms, training area, bar, the
 * city seen through the glass, the LED high-bays) and the building outside in the city (cladding, glass
 * front, sign, canopy), each a 📦 object (public/library/objects/buildings/climb-gym-hall and
 * buildings/climb-gym-exterior). Made once from the old drawing code at REV (render/climbGym.js
 * ClimbGymDrawing, which drew them from code before), piece by piece:
 *
 *   - the hall's pieces: Hall, Mats, Rooms, Training, Bar, City, Lights; its menu board its own region;
 *   - the exterior's pieces: Cladding, Sign (with its lit letters), Glass front;
 *   - the canvas-drawn textures (the sign, the menu board, the facades' lit windows) rendered here to
 *     PNGs the file keeps (sharp: SVG → pixels), so the file draws as the code did.
 *
 * Geometry and looks only: what moves (the drinks, the climbers' gear, the chalk dust, the real
 * lights) stays in render/climbGym.js; the walls to climb are the climbRock objects of the scene
 * (models/climbRock.js, procedural).
 *
 *   node scripts/makeClimbGymFile.mjs             write both files
 *   node scripts/makeClimbGymFile.mjs --check     their triangles, regions, pieces and rig against the stored files
 */
import * as THREE from 'three';
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { writeObject } from './devObjects.mjs';
import { readObjectFile } from './objectFileEdit.mjs';

export const GYM_FILE_REV = process.env.REV ?? '490efbfd';
export const GYM_HALL_FILE = 'buildings/climb-gym-hall';
export const GYM_EXTERIOR_FILE = 'buildings/climb-gym-exterior';

/* ---------------------------------------------------------------- the canvas shim: record the 2D calls, paint them with sharp */

/** A 2D context that records what render/climbGym.js' canvasOf draws, for svgOf to make an SVG of it. */
function fakeContext(c) {
  const st = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic' };
  c.__state = st;
  c.__ops = [];
  return {
    get fillStyle() { return st.fillStyle; }, set fillStyle(v) { st.fillStyle = v; },
    get strokeStyle() { return st.strokeStyle; }, set strokeStyle(v) { st.strokeStyle = v; },
    get lineWidth() { return st.lineWidth; }, set lineWidth(v) { st.lineWidth = v; },
    get font() { return st.font; }, set font(v) { st.font = v; },
    get textAlign() { return st.textAlign; }, set textAlign(v) { st.textAlign = v; },
    get textBaseline() { return st.textBaseline; }, set textBaseline(v) { st.textBaseline = v; },
    fillRect(x, y, w, h) { c.__ops.push({ t: 'rect', x, y, w, h, fill: st.fillStyle }); },
    strokeRect(x, y, w, h) { c.__ops.push({ t: 'srect', x, y, w, h, stroke: st.strokeStyle, lw: st.lineWidth }); },
    fillText(s, x, y) { c.__ops.push({ t: 'text', s: String(s), x, y, fill: st.fillStyle, font: st.font, textAlign: st.textAlign, textBaseline: st.textBaseline }); },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, arc() {}, fill() {},
  };
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function svgOf(c) {
  const w = c.width, h = c.height;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;
  for (const op of c.__ops ?? []) {
    if (op.t === 'rect') {
      if (typeof op.fill !== 'string') continue;
      s += `<rect x="${op.x}" y="${op.y}" width="${op.w}" height="${op.h}" fill="${esc(op.fill)}"/>`;
    } else if (op.t === 'srect') {
      s += `<rect x="${op.x}" y="${op.y}" width="${op.w}" height="${op.h}" fill="none" stroke="${esc(op.stroke)}" stroke-width="${op.lw}"/>`;
    } else if (op.t === 'text') {
      const m = /^(bold )?([\d.]+)px (.*)$/.exec(op.font) ?? [];
      const bold = !!m[1], size = +(m[2] || 16), fam = (m[3] || 'Arial').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
      const anchor = op.textAlign === 'center' ? 'middle' : op.textAlign === 'right' || op.textAlign === 'end' ? 'end' : 'start';
      // (a middle baseline: the glyphs centred on y, as canvas draws them)
      const dy = op.textBaseline === 'middle' ? size * 0.35 : op.textBaseline === 'top' ? size * 0.85 : 0;
      s += `<text x="${op.x}" y="${op.y + dy}" font-family="${esc(fam)}" font-size="${size}" font-weight="${bold ? 'bold' : 'normal'}" text-anchor="${anchor}" fill="${esc(op.fill)}">${esc(op.s)}</text>`;
    }
  }
  return s + '</svg>';
}

/** The builder's canvas textures (CanvasTexture over the fake canvas) turned to DataTextures (the pixels as the canvas drew them). */
async function paintCanvases(root) {
  const sharp = (await import('sharp')).default;
  const made = new Map();
  for (const m of meshesOf(root)) {
    const S = m.material?.userData?.matSrc;
    if (!S?.opts) continue;
    for (const k of ['map', 'emissiveMap', 'bumpMap']) {
      const T = S.opts[k];
      const img = T?.image;
      if (!T?.isTexture || !img?.__ops || made.has(img)) continue;
      made.set(img, (async () => {
        const svg = svgOf(img);
        const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        // (a DataTexture's first row is v = 0: the canvas' bottom row)
        const flipped = new Uint8Array(data.length);
        for (let y = 0; y < info.height; y++) flipped.set(data.subarray((info.height - 1 - y) * info.width * 4, (info.height - y) * info.width * 4), y * info.width * 4);
        const dt = new THREE.DataTexture(flipped, info.width, info.height, THREE.RGBAFormat);
        dt.colorSpace = T.colorSpace;
        dt.name = `${(T.name || 'canvas').replace(/[^\w-]+/g, '-')}.png`;
        dt.needsUpdate = true;
        return dt;
      })());
    }
  }
  const done = new Map();
  for (const [img, p] of made) done.set(img, await p);
  for (const m of meshesOf(root)) {
    const S = m.material?.userData?.matSrc;
    if (!S?.opts) continue;
    for (const k of ['map', 'emissiveMap', 'bumpMap']) {
      const T = S.opts[k];
      if (T?.isTexture && T.image?.__ops) S.opts[k] = done.get(T.image);
    }
  }
}
const meshesOf = (root) => {
  const out = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => o.isMesh && !o.isInstancedMesh && out.push(o));
  return out;
};

/* ---------------------------------------------------------------- the drawing at REV, its parts recorded */

const OLD = await oldModule(GYM_FILE_REV, 'src/render/climbGym.js');
const OLD_MODEL = (await import('../src/models/climbGym.js'));
const { bakeObject, bakedTextures } = await import('../src/objects/bakedObjects.js');

const PARTS = {
  inside: { buildHall: 'Hall', buildMats: 'Mats', buildRooms: 'Rooms', buildTraining: 'Training', buildBar: 'Bar', buildCity: 'City', buildLights: 'Lights', buildLife: 'Life' },
  outside: { buildOutside: 'Cladding' },
};
/** ClimbGymDrawing with each of its build steps' meshes recorded under its part's name. */
function SplitDrawing(part) {
  const base = OLD.ClimbGymDrawing;
  class D extends base {
    constructor(pr, world) {
      super(pr, world);
    }
  }
  for (const [fn, partName] of Object.entries(PARTS[part])) {
    const orig = base.prototype[fn];
    D.prototype[fn] = function (...a) {
      const from = this.group.children.length;
      const r = orig.apply(this, a);
      const kids = this.group.children.slice(from);
      for (const k of kids) {
        // (a group added as one, its meshes too: the campus board)
        const list = [];
        k.traverse((o) => o.isMesh && !o.isInstancedMesh && list.push(o));
        for (const m of list) {
          // (the exterior's lit sign is its own piece: it carries the canvas texture; the glass front its glow)
          const named = partName === 'Cladding' && m.material?.userData?.matSrc?.opts?.map ? 'Sign' : partName === 'Cladding' && m.material?.userData?.matSrc?.kind === 'screen' ? 'Glass front' : partName;
          (this.__parts ??= []).push([named, m]);
        }
      }
      return r;
    };
  }
  return D;
}

async function gymObject(part) {
  // (the canvas shim, only while the old drawing makes its textures)
  const hadDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => {
      if (tag !== 'canvas') return null;
      const cv = { width: 0, height: 0 };
      cv.getContext = (t) => (t === '2d' ? fakeContext(cv) : null);
      return cv;
    },
  };
  const L = OLD_MODEL.gymLayout();
  const params = part === 'inside' ? { part, ...L } : { part, W: L.W, D: L.D, H: L.H, door: L.door };
  let d;
  try {
    d = new (SplitDrawing(part))({ p: [0, 0, 0], heading: 0, params, owner: 0 }, { climbGyms: [] });
  } finally {
    if (hadDoc === undefined) delete globalThis.document;
    else globalThis.document = hadDoc;
  }
  await paintCanvases(d.group);
  const byName = new Map();
  for (const [name, mesh] of d.__parts ?? []) {
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(mesh);
  }
  const parts = [...byName.entries()];
  const B = bakeObject(d.group, parts, {
    looks: 'mat',
    frame: 'own',
    hp: nameHp(part),
    zones: part === 'inside' ? 3 : 2,
    effect: 'none',
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  });
  await bakedTextures(B);
  // (the hall's regions: the menu board and the facades KEEP their own maps; the rest have their looks)
  return { ...B, params };
}

const nameHp = (part) => (part === 'inside' ? 20000 : 6000);

const triangleList = (m) => {
  const out = [];
  for (let t = 0; t < m.reg.length; t++) {
    const P = [];
    for (let c = 0; c < 3; c++) {
      const i = m.idx[t * 3 + c] * 3;
      P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]].map((v) => Math.round(v * 1000) / 1000).join(','));
    }
    out.push(P.sort().join('|') + '@' + m.reg[t]);
  }
  return out.sort();
};

const IDS = { inside: GYM_HALL_FILE, outside: GYM_EXTERIOR_FILE };
const NAMES = { inside: 'Climbing gym hall', outside: 'Climbing gym exterior' };
const NOTES = {
  inside:
    'The climbing gym’s hall inside (models/climbGym.js; render/climbGym.js drew it from code before), made by scripts/makeClimbGymFile.mjs from that drawing: the polished concrete floor and oak café boards, the walls, the glass front and its mullions, the roof trusses, deck and ducts, the crash mats, the changing rooms, reception desk and benches, the training frame, hangboards and campus board, the bar (counter, espresso machine, tap, fridge, tables and chairs), the city beyond the glass (its facades lit at dusk) and the LED high-bays; Hall, Mats, Rooms, Training, Bar, City and Lights as pieces. What moves (the drinks, the climbers’ gear, the chalk dust) is render/climbGym.js’s; the walls to climb are the scene’s climbRock objects.',
  outside:
    'The climbing gym building outside in the Port city (models/climbGym.js; render/climbGym.js drew it from code before), made by scripts/makeClimbGymFile.mjs from that drawing: its steel cladding and ribs, dark plinth and roof capping, the lit glass front and its mullions, the BLOC & ROPE sign over the door (its canvas texture kept as a PNG in the file) and the canopy; Cladding, Sign and Glass front as pieces.',
};

async function checkFile(part) {
  const made = await gymObject(part);
  const { entry, mesh } = await readObjectFile(IDS[part]);
  const out = [];
  const A = triangleList(made.mesh), S = triangleList(mesh);
  if (A.length !== S.length) out.push(`triangles: ${A.length} vs stored ${S.length}`);
  else {
    let k = 0;
    while (k < A.length && A[k] === S[k]) k++;
    if (k < A.length) out.push(`${A.length - k} triangles differ (first: made ${A[k]} / stored ${S[k]})`);
  }
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, { entry: { ...entry, rig: made.rig ?? null, pieces: made.pieces, hitZones: made.hitZones, physics: made.physics, parts: undefined } });
  if (JSON.stringify(entry.pieces ?? null) !== JSON.stringify(E.pieces ?? null)) out.push(`pieces differ (made ${JSON.stringify(made.pieces)} vs stored ${JSON.stringify(entry.pieces)})`);
  if (JSON.stringify(entry.hitZones ?? null) !== JSON.stringify(made.hitZones ?? null)) out.push('hit zones differ');
  return { made, saved: E, out };
}

async function writeFile(part) {
  const made = await gymObject(part);
  let old = null;
  try {
    old = (await readObjectFile(IDS[part])).entry;
  } catch {}
  const store = new ModelStore();
  const E0 = await saveDesign(store, made.mesh, {
    entry: {
      ...(old ?? {}),
      id: IDS[part],
      name: NAMES[part],
      tags: ['building', 'climbgym', 'climbing', 'gym', ...(part === 'inside' ? ['interior'] : ['exterior'])],
      source: 'designed',
      category: 'Buildings',
      kind: 'thing',
      notes: NOTES[part],
      pieces: made.pieces,
      rig: made.rig ?? null,
      hitZones: made.hitZones,
      physics: made.physics,
      rev: (old?.rev ?? 0) + 0,
    },
  });
  const files = (await store.files(IDS[part])).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  await writeObject(ROOT, { entry: E0, files });
  console.log(`${IDS[part]}: ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces (${made.pieces.map((p) => p.name).join(', ')}), ${files.map((f) => f.name).join(', ')}`);
}

const checkOnly = process.argv.includes('--check');
if (process.argv[1] && process.argv[1].endsWith('makeClimbGymFile.mjs')) {
  if (checkOnly) {
    let bad = 0;
    for (const part of ['inside', 'outside']) {
      const { made, out } = await checkFile(part);
      if (out.length) {
        bad++;
        for (const d of out) console.error(`${part} file: ${d}`);
      } else console.log(`${part} file: ${made.mesh.pos.length / 3} points, ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces: the stored file is as the drawing makes it`);
    }
    if (bad) process.exit(1);
  } else {
    for (const part of ['inside', 'outside']) await writeFile(part);
  }
}
