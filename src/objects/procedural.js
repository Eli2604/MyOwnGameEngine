/**
 * Procedural regions of the library's objects (FEAT-200): a region (a part) of an object whose geometry is
 * generated when the object is drawn, not stored in its mesh, like a region's own texture or a painted
 * region of the terrain. The object's entry says which generator the part uses, in `gen`
 * ({ kind, ... its own settings }): nature/rocks/climb-rock has a part Rock with gen { kind: 'climbFace' },
 * and the drawer (render/objectFiles.js objectModel) gives that region's piece to the generator, with the
 * placement's params (a scene object's parameters, the rock's spec) over the entry's params' values.
 *
 * A generator is registered by the renderer that knows how to make it (render/climbRock.js registers
 * 'climbFace'; render/climbGymWall.js makes the wall): defineGenerator. It is a function (gen, ctx) → THREE.Object3D in the region's
 * frame (the object's own), or null: the region is then drawn from its stored mesh.
 *
 *   defineGenerator(kind, make)
 *   regionGenerator(gen)            its generator's make, or null
 *   makeRegion(gen, ctx)            the region's drawn object, or null
 *   partGens(entry)                 Map(plain part name → gen) of an entry's parts that are procedural
 *   plainPartName(name)             'object / Rock 2' → 'Rock'
 *   entryDefaults(entry)            the values of an entry's params ({ name: { value, … } })
 */
const G = new Map();

/** Register a region generator by its kind (a renderer says how its own regions are made). */
export function defineGenerator(kind, make) {
  if (typeof kind === 'string' && typeof make === 'function') G.set(kind, make);
}
/** The generator of a region's `gen`, or null. */
export const regionGenerator = (gen) => (gen && typeof gen.kind === 'string' ? G.get(gen.kind) ?? null : null);
/** The region's drawn object (ctx: { params, region, entry, unique }), or null when no generator knows it. */
export function makeRegion(gen, ctx) {
  const make = regionGenerator(gen);
  return make ? make(gen, ctx) : null;
}
/** A part's plain name (its region's). */
export const plainPartName = (n) => String(n ?? '').replace(/^object \/ /, '').replace(/\s+\d+$/, '').trim();
/** The procedural parts of an entry: Map(plain part name → its gen). */
export function partGens(entry) {
  const out = new Map();
  for (const p of entry?.parts ?? []) if (p?.gen && typeof p.gen.kind === 'string') out.set(plainPartName(p.name), p.gen);
  return out;
}
/** The values of an entry's params (the controls as the Objects module keeps them: { name: { value, … } }). */
export function entryDefaults(entry) {
  const out = {};
  for (const [k, s] of Object.entries(entry?.params ?? {})) out[k] = s && typeof s === 'object' && 'value' in s ? s.value : s;
  return out;
}
