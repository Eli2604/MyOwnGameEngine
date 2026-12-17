/**
 * A creature's 📦 library object from its figure file (FEAT-200, PLAN3 GY): the figure (objects/figureFile.js:
 * figure.glb beside the object, the source of what the world draws) read, its default variant at rest made the
 * object's mesh (what the Objects module opens and edits: object.glb, its levels), its regions by the bones its
 * vertices follow (the body, the neck, the head, the legs, the tail, the trunk; its plain parts — hooves, eyes, horns,
 * a saddle — each by its bone too), its colours by vertex as the world draws them; a four-legged skeleton fitted to
 * it (objects/rigFit.js), its pieces, part physics and hit zones. No code builds the creature: this reads its file.
 *
 *   figureMesh(fig, variant, groupOf)  → a design mesh (objects/design.js: pos, idx, reg, regions, col) of a variant
 *   beastObject(sp)                    → the recipe's { mesh, rig, pieces, hitZones, physics } of a hoofed one or the fox
 */
import { figureFile, figureFileNow, readFigure, FIGURE_FILE } from './figureFile.js';
import { centreOnBase } from './meshBuild.js';
import { fitQuadruped } from './rigFit.js';
import { SPECIES } from '../models/animal.js';

const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255).toString(16).padStart(2, '0')).join('');

/** A figure file of a library object read (node: at once; the browser: fetched). → { fig, bytes } */
export async function readFigureOf(id) {
  const bytes = figureFileNow(id, FIGURE_FILE) ?? (await figureFile(id, FIGURE_FILE));
  return { fig: readFigure(bytes), bytes };
}

/**
 * A variant's geometries (fig.data.variants[variant]: its hide and plain keys, or every geometry named in keys) as one
 * design mesh. groupOf(boneName, plain) → the region's part name. Regions: one a part and whether plain, coloured by
 * the mean of their vertices' colours; the vertices' own colours kept (col).
 */
export function figureMesh(fig, variant, groupOf, keys = null) {
  const V = fig.data.variants?.[variant];
  const parts = keys ?? [V.hide, V.plain].filter(Boolean);
  const P = [], C = [], I = [], R = [];
  const regions = [], regOf = new Map(), sums = [];
  for (const key of parts) {
    const G = fig.geometries[key];
    if (!G) throw new Error(`figure: no geometry ${key}`);
    const plain = /^plain\b/.test(key);
    const pos = G.attributes.position.array, col = G.attributes.color?.array, si = G.attributes.skinIndex?.array, sw = G.attributes.skinWeight?.array;
    const base = P.length / 3;
    const n = pos.length / 3;
    const vreg = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      C.push(col ? col[i * 3] : 0.6, col ? col[i * 3 + 1] : 0.6, col ? col[i * 3 + 2] : 0.6);
      // (its part: the bone it follows most)
      let best = 0;
      if (si && sw) for (let j = 1; j < 4; j++) if (sw[i * 4 + j] > sw[i * 4 + best]) best = j;
      const bone = si ? fig.bones[si[i * 4 + best]]?.name ?? '' : '';
      const part = groupOf(bone, plain);
      const k = `${part}|${plain ? 1 : 0}`;
      if (!regOf.has(k)) {
        regOf.set(k, regions.length);
        regions.push({ name: part, plain });
        sums.push([0, 0, 0, 0]);
      }
      vreg[i] = regOf.get(k);
    }
    const idx = G.index?.array ?? Uint32Array.from({ length: n }, (_, i) => i);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      I.push(base + a, base + b, base + c);
      const r = vreg[a];
      R.push(r);
      const S = sums[r];
      for (const v of [a, b, c]) (S[0] += C[(base + v) * 3]), (S[1] += C[(base + v) * 3 + 1]), (S[2] += C[(base + v) * 3 + 2]), S[3]++;
    }
  }
  if (regions.length > 255) throw new Error(`${regions.length} regions: more than a mesh holds`);
  const named = regions.map((r, k) => {
    const S = sums[k];
    const same = regions.slice(0, k).filter((q) => q.name === r.name).length;
    return { name: r.plain ? `${r.name} (${same ? 'plain ' + (same + 1) : 'plain'})` : same ? `${r.name} ${same + 1}` : r.name, color: S[3] ? hex(S[0] / S[3], S[1] / S[3], S[2] / S[3]) : '#999999', material: r.plain ? 'bone' : 'skin', part: r.name };
  });
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions: named, col: Float32Array.from(C), uv: null, texture: null };
}

/* ------------------------------------------------------------------ the hoofed ones and the fox (render/beasts.js) */

/** A beast's bone → its part. */
const BEAST_PART = (bone) => {
  if (/^(L|R)(F|H)\d$/.test(bone)) return 'Legs';
  if (/^tail/.test(bone)) return 'Tail';
  if (/^trunk/.test(bone)) return 'Trunk';
  if (/^(head|jaw|ear)/.test(bone)) return 'Head';
  if (/^neck/.test(bone)) return 'Neck';
  if (bone === 'lance' || bone === 'shield') return 'Arms';
  return 'Body';
};
const RIG_LIKE = { horse: 'horse', deer: 'deer', cattle: 'cattle', sheep: 'sheep', boar: 'sheep', fox: 'deer', elephant: 'cattle' };

/**
 * A hoofed one's (or the fox's) object from its figure file (example-<sp>/figure.glb, render/beasts.js draws it): its
 * default variant at rest, its parts as pieces, rigged (fitQuadruped), part physics, head, body and leg hit zones.
 */
export async function beastObject(sp) {
  const S = SPECIES[sp];
  const { fig, bytes } = await readFigureOf(`example-${sp}`);
  const m = figureMesh(fig, fig.data.default, (bone) => BEAST_PART(bone));
  const rig = fitQuadruped(m.pos, { forward: '+z', like: RIG_LIKE[sp] ?? 'horse' });
  const d = centreOnBase(m);
  const s = S.shoulder;
  const B = rig.bones;
  const at = (x, y, z) => [+(x + d[0]).toFixed(3), +(y + d[1]).toFixed(3), +(z + d[2]).toFixed(3)];
  // (the body's size from the mesh: its length, its width and depth at the barrel)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let c = 0; c < 3; c++) (lo[c] = Math.min(lo[c], m.pos[i + c])), (hi[c] = Math.max(hi[c], m.pos[i + c]));
  const L = hi[2] - lo[2], W = hi[0] - lo[0];
  const { reg, regions } = m;
  const piece = (name, material, phys) => {
    const idx = regions.map((r, k) => (r.part === name ? k : -1)).filter((k) => k >= 0);
    return idx.length && reg.some((r) => idx.includes(r)) ? { id: `piece-${name.toLowerCase()}`, name, regions: idx, material, phys, tags: [] } : null;
  };
  const pieces = [
    piece('Body', 'skin', { role: 'body' }),
    piece('Neck', 'skin', { role: 'body' }),
    piece('Head', 'skin', { role: 'body' }),
    piece('Trunk', 'skin', { role: 'body' }),
    piece('Legs', 'skin', { role: 'body' }),
    piece('Tail', 'cotton', { role: 'tail' }),
    piece('Arms', 'oak', { role: 'metal part' }),
  ].filter(Boolean);
  m.regions = regions.map(({ part: _p, ...r }) => r);
  return {
    mesh: m,
    rig,
    pieces,
    hitZones: [
      { id: 'zone-body', name: 'Body', shape: 'sphere', center: at(B.body[0], B.body[1], B.body[2]), size: [+(W * 0.9).toFixed(3), +(s * 0.7).toFixed(3), +(L * 0.5).toFixed(3)], multiplier: 1.0, hp: Math.max(30, Math.round(S.kg * 0.45)), effect: 'blood', linkedPart: 'Body' },
      { id: 'zone-head', name: 'Head', shape: 'sphere', center: at(B.head[0], B.head[1], B.head[2]), size: [+(s * 0.3).toFixed(3), +(s * 0.32).toFixed(3), +(s * 0.45).toFixed(3)], multiplier: 2.0, hp: Math.max(10, Math.round(S.kg * 0.12)), effect: 'fatal', linkedPart: 'Head' },
      { id: 'zone-legs', name: 'Legs', shape: 'box', center: at(0, s * 0.28, 0), size: [+(W * 0.7).toFixed(3), +(s * 0.56).toFixed(3), +(L * 0.45).toFixed(3)], multiplier: 1.4, hp: Math.max(15, Math.round(S.kg * 0.15)), effect: 'slow', linkedPart: 'Legs' },
    ],
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
    // (its figure kept with it: the source; the object's mesh made from it)
    files: [{ name: FIGURE_FILE, type: 'model/gltf-binary', data: bytes }],
  };
}
