/**
 * The 📦 Objects module's Modifiers step (Model › Modifiers, FEAT-143): the open object's modifier stack
 * (objects/modifiers.js) listed, added to, reordered, each turned on or off, its values edited, applied into the
 * mesh or taken out. The stack is kept in the entry (design.modifiers); the mesh edited and sculpted is the base,
 * the result is what the stage shows (in the sections that do not pick its faces), what is saved for the world and
 * what LOD levels are made from (objects/library.js saveDesign's base: base.glb beside object.glb).
 *
 *   const M = modifierStack({ doc, store, say, active, changed(what), redraw(what), drawProps, applyBase(mesh, label, step), record(step) });
 *   (record({ before, after, what, withMesh }): a change of the stack as one step of the Objects' undo; applyBase's
 *   step is the same for an apply, to go with the mesh's own step)
 *   M.stack(); M.edit(action); M.draw(to); M.view() → { mesh, ghost } | null; await M.result(doc) → the mesh to save
 */
import { mk } from '../ui/dom.js';
import { MODIFIERS, MODIFIER_KINDS, normalizeStack, editStack, stackActive, describeModifier, evaluateStack, applyModifier, StackCache, meshKey, booleanTool } from './modifiers.js';
import { booleanAsync, CSG_WORKER } from './csg.js';
import { loadDesign, isDesigned } from './library.js';

/** The sections whose tools pick the mesh's own faces or points: they show the base (the stack's result elsewhere). */
export const BASE_SECTIONS = ['edit', 'sculpt', 'materials', 'uv', 'groom', 'head'];

const btn = (text, fn, title = '', id = '') => {
  const b = mk('button', '', text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
const numIn = (value, P, onChange, id) => {
  const n = mk('input');
  n.type = 'number';
  if (P.min != null) n.min = P.min;
  if (P.max != null) n.max = P.max;
  n.step = P.type === 'int' ? 1 : P.step ?? 0.01;
  n.value = value;
  n.dataset.id = id;
  n.addEventListener('change', () => onChange(+n.value));
  return n;
};

/**
 * What the stage frames (FEAT-143): the mesh's bounds and the stack's result's (meshBounds' { min, max }) as one box,
 * in the stage's frame (the mesh stood on the floor: y from the base's lowest point), so a long array or a mirror
 * stays on screen. → { min, max, size, center, framed: true }.
 */
export function stackFraming(base, shown = null) {
  const min = base.min.map((v, k) => (shown ? Math.min(v, shown.min[k]) : v));
  const max = base.max.map((v, k) => (shown ? Math.max(v, shown.max[k]) : v));
  const lo = base.min[1];
  min[1] -= lo;
  max[1] -= lo;
  return { min, max, size: max.map((v, k) => v - min[k]), center: max.map((v, k) => (v + min[k]) / 2), framed: true };
}
/** Box B inside the box framed F (slack: a share of F's largest size): no new framing needed. */
export function framedWithin(B, F, slack = 0.02) {
  if (!F?.min || !B?.min) return false;
  const tol = slack * Math.max(...F.size, 1e-6);
  for (let k = 0; k < 3; k++) if (B.min[k] < F.min[k] - tol || B.max[k] > F.max[k] + tol) return false;
  return true;
}

/** What a stack edit did, in words (the undo's “Undone: …”): a, an action as editStack's; was, the stack before it. */
export function stackEditSays(a, was = []) {
  const label = (m) => (m ? (MODIFIERS[m.kind]?.label ?? m.kind) : 'a modifier');
  const at = was[a.index];
  switch (a.action ?? 'add') {
    case 'add':
      return `Added ${label(normalizeStack([a.modifier ?? { kind: a.kind }])[0])}`;
    case 'remove':
      return `Took out ${label(at)}`;
    case 'move':
      return `Moved ${label(at)}`;
    case 'toggle':
      return `Turned ${label(at)} ${a.on === false || (a.on == null && at?.on) ? 'off' : 'on'}`;
    case 'set':
      return `Changed ${label(at)}`;
    case 'clear':
      return 'Cleared the modifier stack';
    default:
      return 'Modifier stack changed';
  }
}

export function modifierStack(o) {
  const cache = new StackCache(24);
  // (the boolean's tool objects read from the library: id → { rev, mesh })
  const tools = new Map();
  let last = null; // { key, mesh, steps, doc }
  let job = null; // { key, promise }
  let focus = -1;
  let ghostOf = null;
  let names = null;

  const D = () => o.doc();
  const stack = () => normalizeStack(D()?.entry?.design?.modifiers);
  const keyNow = () => {
    const d = D();
    if (!d?.mesh) return null;
    const S = stack();
    return `${meshKey(d.mesh)}|${JSON.stringify(S.map(({ id: _i, name: _n, ...m }) => m))}|${[...tools].map(([k, v]) => `${k}@${v.rev}`).join(',')}`;
  };
  /** The tool objects the stack's booleans use, read (again when their revision changed). */
  async function loadTools(S, self) {
    for (const m of S) {
      if (m.kind !== 'boolean' || m.tool !== 'object' || !m.object || !m.on) continue;
      if (m.object === self) continue;
      const E = await o.store.get(m.object).catch(() => null);
      if (!E) continue;
      const had = tools.get(m.object);
      if (had && had.rev === (E.rev ?? 0)) continue;
      const L = await loadDesign(o.store, m.object).catch(() => null);
      if (L) tools.set(m.object, { rev: E.rev ?? 0, mesh: L.mesh });
    }
  }
  const ctx = () => ({
    cache,
    objects: { get: (id) => (id === D()?.entry?.id ? null : tools.get(id)?.mesh), has: (id) => tools.has(id) },
    objectRev: (id) => tools.get(id)?.rev ?? 'none',
    ...(CSG_WORKER.on ? { boolean: (a, b, op) => booleanAsync(a, b, op) } : {}),
    image: async (m) => (await (await import('./remesh.js')).decodeImages(m)).find((im) => im.slot === 'map') ?? null,
  });
  /** The stack's result for the document now (made, or the one being made). */
  function run() {
    const d = D();
    if (!d?.mesh) return Promise.resolve(null);
    const S = stack();
    const k0 = keyNow();
    if (last?.doc === d && last.key === k0) return Promise.resolve(last);
    if (job?.key === k0 && job.doc === d) return job.promise;
    const promise = (async () => {
      await loadTools(S, d.entry?.id);
      const key = keyNow();
      const base = d.mesh;
      const R = await evaluateStack(base, S, ctx());
      const out = { key, mesh: R.mesh, steps: R.steps, doc: d };
      if (D() === d && d.mesh === base) {
        last = out;
        o.redraw?.('modifiers');
        if (o.active?.() === 'modifiers') o.drawProps?.();
      }
      return out;
    })().finally(() => {
      if (job?.promise === promise) job = null;
    });
    job = { key: k0, doc: d, promise };
    return promise;
  }
  /** What the stage shows in the object's place: the stack's result (and the focused boolean's tool as a wire), or null (the base). */
  function view() {
    const d = D();
    if (!d?.mesh || d.level || BASE_SECTIONS.includes(o.active?.()) || !stackActive(d.entry?.design?.modifiers)) return null;
    const k = keyNow();
    if (!(last?.doc === d && last.key === k)) {
      void run().catch((e) => o.say?.(`The modifiers could not be made: ${e.message}`));
      if (last?.doc !== d) return null;
    }
    return { mesh: last.mesh, ghost: ghost() };
  }
  /** The focused boolean's tool (its wire on the stage, in this step only). */
  function ghost() {
    const S = stack();
    const m = S[focus];
    if (o.active?.() !== 'modifiers' || !m || m.kind !== 'boolean' || !m.on) return null;
    const key = JSON.stringify([m, tools.get(m.object)?.rev]);
    if (ghostOf?.key === key) return ghostOf;
    try {
      ghostOf = { key, mesh: booleanTool(m, { objects: ctx().objects }) };
    } catch {
      ghostOf = null;
    }
    return ghostOf;
  }
  /** The mesh to save as the object (the base when the stack does nothing). */
  async function result(d = D()) {
    if (!d?.mesh || !stackActive(d.entry?.design?.modifiers)) return d?.mesh ?? null;
    if (D() !== d) {
      const S = normalizeStack(d.entry.design.modifiers);
      return (await evaluateStack(d.mesh, S, ctx())).mesh;
    }
    return (await run())?.mesh ?? d.mesh;
  }
  /** The stack changed (an action of editStack's): kept in the entry, shown, saved; one step of the Objects' undo. */
  function edit(a, said = '') {
    const d = D();
    if (!d?.entry) return null;
    const was = stack();
    const S = editStack(was, a);
    if (a.action === 'add') focus = a.at ?? S.length - 1;
    else if (a.index != null) focus = a.action === 'move' ? Math.max(0, Math.min(S.length - 1, a.to ?? a.index + Math.sign(a.by || 0))) : a.index;
    return set(S, said, { what: stackEditSays(a, was) });
  }
  /**
   * The stack given (the assistant's, an undo's): kept in the entry, shown, saved. A change is one step of the
   * Objects' undo (o.record) unless record is false (an undo or redo putting a stack back); withMesh: the step goes
   * with the mesh's step just made (undone together).
   */
  function set(S0, said = '', { record = true, what = 'Modifier stack changed', withMesh = false } = {}) {
    const d = D();
    if (!d?.entry) return null;
    const was = stack();
    const S = normalizeStack(S0);
    if (record && JSON.stringify(was) !== JSON.stringify(S)) o.record?.({ before: was, after: S, what, withMesh });
    if (focus >= S.length) focus = S.length - 1;
    d.entry = { ...d.entry, design: { ...(d.entry.design ?? {}), modifiers: S } };
    o.changed?.('modifiers');
    o.redraw?.('modifiers');
    if (said) o.say?.(said);
    if (o.active?.() === 'modifiers') o.drawProps?.();
    return S;
  }
  /** The modifiers up to k baked into the base (one step of its undo), taken out of the stack. */
  async function apply(k) {
    const d = D();
    if (!d?.mesh) return;
    const S = stack();
    try {
      await loadTools(S, d.entry?.id);
      const R = await applyModifier(d.mesh, S, k, ctx());
      if (D() !== d) return;
      d.entry = { ...d.entry, design: { ...(d.entry.design ?? {}), modifiers: R.stack } };
      focus = -1;
      const done = S.slice(0, k + 1).filter((m) => m.on).map((m) => MODIFIERS[m.kind].label).join(', ') || 'nothing';
      // (one step of the undo: the mesh and the stack as they were come back together)
      o.applyBase?.(R.mesh, `✓ Applied ${done} into the mesh (undo takes the mesh back and the modifiers into the stack; the stack keeps ${R.stack.length}).`, { before: S, after: normalizeStack(R.stack), what: `Applied ${done}` });
    } catch (e) {
      o.say?.(`Not applied: ${e.message}`);
    }
  }
  /** The library's objects a boolean may use as its tool (designed ones, not this one). */
  async function objectNames() {
    if (names) return names;
    const all = (await o.store.list().catch(() => [])) ?? [];
    names = all.filter((E) => isDesigned(E) && E.id !== D()?.entry?.id).map((E) => [E.id, E.name]);
    setTimeout(() => (names = null), 5000)?.unref?.();
    return names;
  }
  function paramRow(m, i, k, P) {
    const id = `objMod-${i}-${k}`;
    const set = (v) => edit({ action: 'set', index: i, modifier: { [k]: v } });
    const r = mk('label', 'gf');
    r.append(mk('span', null, P.label ?? k));
    if (P.type === 'bool') {
      const c = mk('input');
      c.type = 'checkbox';
      c.checked = !!m[k];
      c.dataset.id = id;
      c.addEventListener('change', () => set(!!c.checked));
      r.append(c);
    } else if (P.type === 'pick') {
      const s = mk('select');
      s.dataset.id = id;
      for (const [v, l] of Object.entries(P.opts)) s.add(new Option(l, v, false, v === m[k]));
      s.value = m[k];
      s.addEventListener('change', () => set(s.value));
      r.append(s);
    } else if (P.type === 'vec') {
      const w = mk('span', 'row');
      const v = m[k].slice();
      ['x', 'y', 'z'].forEach((a, q) => w.append(numIn(+(+v[q]).toFixed(4), P, (x) => ((v[q] = x), set(v.slice())), `${id}-${a}`)));
      r.append(w);
    } else if (P.type === 'text' && k === 'object') {
      if (m.tool !== 'object') return null;
      const s = mk('select');
      s.dataset.id = id;
      s.add(new Option('(pick an object)', '', false, !m.object));
      if (m.object) s.add(new Option(m.object, m.object, false, true));
      s.value = m.object;
      s.addEventListener('change', () => set(s.value));
      void objectNames().then((L) => {
        for (const o2 of [...s.options]) if (o2.value) o2.remove();
        for (const [v, l] of L) s.add(new Option(l, v, false, v === m.object));
        s.value = m.object;
      });
      r.append(s);
    } else if (P.type === 'text') {
      const t = mk('input');
      t.type = 'text';
      t.value = m[k];
      t.dataset.id = id;
      t.addEventListener('change', () => set(t.value));
      r.append(t);
    } else r.append(numIn(m[k], P, set, id));
    return r;
  }
  function draw(to) {
    const d = D();
    if (!d?.entry || !d.mesh) {
      to.append(mk('p', 'hint', 'Open an object to give it modifiers.'));
      return;
    }
    if (d.level) {
      to.append(mk('p', 'hint', 'A LOD level is being edited: its modifiers are the full mesh’s.'));
      return;
    }
    const S = stack();
    to.append(mk('div', 'lab', 'Modifier stack'));
    to.append(mk('p', 'hint', 'Operations kept as a list, top first, not done to the mesh: the mesh you edit and sculpt stays as it is; the stack’s result is what is shown here, saved for the world and made into LOD levels. Edit, Sculpt, Materials and UV show the mesh under the stack.'));
    const add = mk('div', 'row');
    const kind = mk('select');
    kind.dataset.id = 'objModKind';
    for (const k of MODIFIER_KINDS) kind.add(new Option(MODIFIERS[k].label, k));
    add.append(kind, btn('+ Add', () => edit({ action: 'add', modifier: { kind: kind.value, ...(kind.value === 'boolean' ? boolStart(d.mesh) : {}) } }, `${MODIFIERS[kind.value].label} added: ${MODIFIERS[kind.value].note}.`), 'Add the modifier at the end of the stack', 'objModAdd'));
    to.append(add);
    const steps = last?.doc === d ? last.steps : [];
    S.forEach((m, i) => {
      const K = MODIFIERS[m.kind];
      const box = mk('div', `obj-mod${i === focus ? ' on' : ''}`);
      box.dataset.id = `objMod-${i}`;
      box.style.cssText = 'border:1px solid #33363b;border-radius:6px;padding:4px 6px;margin:6px 0';
      const head = mk('div', 'row');
      const on = mk('input');
      on.type = 'checkbox';
      on.checked = m.on;
      on.title = 'On (shown, saved) or off (kept, not applied)';
      on.dataset.id = `objMod-${i}-on`;
      on.addEventListener('change', () => edit({ action: 'toggle', index: i, on: !!on.checked }));
      const st = steps.find((s) => s.id === m.id);
      const title = mk('b', null, `${i + 1}. ${describeModifier(m)}`);
      title.title = K.note;
      title.style.cursor = 'pointer';
      title.addEventListener('click', () => ((focus = i), o.redraw?.('modifiers'), o.drawProps?.()));
      head.append(on, title);
      const acts = mk('div', 'row');
      acts.append(
        btn('▲', () => edit({ action: 'move', index: i, by: -1 }), 'Up the stack (earlier)', `objMod-${i}-up`),
        btn('▼', () => edit({ action: 'move', index: i, by: 1 }), 'Down the stack (later)', `objMod-${i}-down`),
        btn('Apply', () => apply(i), i ? 'Bake it into the mesh, with those above it (they leave the stack too)' : 'Bake it into the mesh (it leaves the stack)', `objMod-${i}-apply`),
        btn('✕', () => edit({ action: 'remove', index: i }, `${K.label} taken out of the stack.`), 'Take it out of the stack', `objMod-${i}-remove`),
      );
      box.append(head, acts);
      if (st) acts.append(mk('span', 'hint', st.error ? `⚠ passed over: ${st.error}` : st.off ? 'off' : `→ ${st.faces.toLocaleString()} faces${st.cached ? '' : ` · ${st.ms} ms`}`));
      for (const [k, P] of Object.entries(K.params)) {
        const r = paramRow(m, i, k, P);
        if (r) box.append(r);
      }
      to.append(box);
    });
    if (!S.length) to.append(mk('p', 'hint', 'No modifiers yet: pick one and Add.'));
    else {
      const R = mk('div', 'row');
      const f = last?.doc === d ? last.mesh.idx.length / 3 : null;
      R.append(mk('span', 'hint', `Mesh ${(d.mesh.idx.length / 3).toLocaleString()} faces${f != null ? ` → shown ${f.toLocaleString()}` : ' (making…)'}`));
      R.append(btn('Apply all', () => apply(S.length - 1), 'Bake the whole stack into the mesh', 'objModApplyAll'));
      to.append(R);
    }
  }
  /** A new boolean's tool: half its smallest size, at its top's middle (as Shape's boolean starts). */
  function boolStart(m) {
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], m.pos[i + k])), (hi[k] = Math.max(hi[k], m.pos[i + k]));
    const size = +Math.max(0.05, Math.min(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.5).toFixed(3);
    return { size, at: [+((lo[0] + hi[0]) / 2).toFixed(3), +hi[1].toFixed(3), +((lo[2] + hi[2]) / 2).toFixed(3)] };
  }
  /** Another object opened: what was made for the last one let go. */
  function reset() {
    last = null;
    job = null;
    focus = -1;
    ghostOf = null;
    cache.clear();
  }
  return { stack, edit, set, apply, draw, view, result, run, reset, active: () => stackActive(D()?.entry?.design?.modifiers), steps: () => (last?.doc === D() ? last.steps : []) };
}
