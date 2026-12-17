/**
 * The 📦 Objects library in the Rig (Gear & loadout › Props from 📦 Objects): what the selected man
 * carries (objects/carryProps.js: in a hand, on his back or belt; held in one hand, two, or over the
 * shoulder; its offset, turn and size), each drawn on him (objects/carry.js), and the library's
 * objects to give him (✋ Carry) or open in the Objects module. Saved with the agent (ai/agents.js
 * `props`: the agent panel's autosave reads the man's), carried by his figure in the world.
 *
 *   const ui = await fillObjectProps(box, { open(id), man() → the selected man (his props, fig), onChange(), store, wear(id) })
 *
 * Each object can also be worn (FEAT-198): dragged onto a man on the stage (its id as application/x-fire-object),
 * or 🧥 Wear: the stage asks at which attach point (rig/attachPoints.js) and puts it in his kit's worn objects.
 *   ui.refresh()   (another man selected, an agent put on him)
 */
import { modelStore } from '../editor/modelStore.js';
import { categoryOf } from './library.js';
import { CARRY_AT, CARRY_GRIPS, MAX_PROPS, normalizeProps, propFor } from './carryProps.js';
import { mk } from '../ui/dom.js';


export async function fillObjectProps(box, { open = null, store = modelStore(), man = () => null, onChange = () => {}, carry = null, wear = null } = {}) {
  if (!box) return { refresh() {}, draw() {} };
  let all = [];
  const lib = () => carry ?? import('./carry.js');
  const carryNow = async (e) => {
    if (e?.fig) (await lib()).carryOn(e.fig, e.props ?? null);
  };
  /** (his props changed: kept on him, drawn again, his agent saved) */
  const set = (e, list) => {
    e.props = normalizeProps(list);
    carryNow(e);
    onChange();
    draw();
  };
  const num = (v, step, on, id, title) => {
    const i = mk('input');
    i.type = 'number';
    i.step = step;
    i.value = v;
    i.title = title;
    i.dataset.id = id;
    i.style.width = '52px';
    i.addEventListener('change', () => on(+i.value || 0));
    return i;
  };
  const sel = (opts, v, on, id) => {
    const s = mk('select');
    s.dataset.id = id;
    for (const [k, l] of Object.entries(opts)) s.add(new Option(l, k, false, k === v));
    s.value = v;
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  function draw() {
    box.replaceChildren();
    const e = man();
    const list = e?.props ?? [];
    // what he carries
    if (e) {
      box.append(mk('div', 'sub', list.length ? `${e.name ?? 'He'} carries` : `${e.name ?? 'He'} carries nothing of the library`));
      list.forEach((p, k) => {
        const row = mk('div', 'carry');
        row.dataset.carry = String(k);
        const head = mk('div', 'row');
        head.append(mk('span', null, `📦 ${p.name || p.object}`));
        const del = mk('button', null, '✕');
        del.type = 'button';
        del.title = 'Put it down (off him)';
        del.dataset.id = `carryDel-${k}`;
        del.addEventListener('click', () => set(e, list.filter((_, j) => j !== k)));
        head.append(del);
        row.append(head);
        const how = mk('div', 'row');
        how.append(sel(CARRY_AT, p.at, (v) => set(e, list.map((q, j) => (j === k ? { ...q, at: v } : q))), `carryAt-${k}`), sel(CARRY_GRIPS, p.grip, (v) => set(e, list.map((q, j) => (j === k ? { ...q, grip: v } : q))), `carryGrip-${k}`));
        row.append(how);
        // its place on the socket: moved at once on the figure (not loaded again)
        const move = async (patch) => {
          e.props = normalizeProps(e.props.map((q, j) => (j === k ? { ...q, ...patch } : q)));
          const P = e.props[k];
          const h = e.fig?.carried?.[k];
          if (h) {
            const C = await lib();
            h.userData.carry = P;
            C.placeHolder(h, P, C.socketOf(e.fig, P).at);
          } else carryNow(e);
          onChange();
        };
        const off = mk('div', 'row');
        off.append(mk('span', null, 'at'));
        ['x', 'y', 'z'].forEach((a, i) => off.append(num(p.offset[i], 0.01, (v) => move({ offset: e.props[k].offset.map((q, j) => (j === i ? v : q)) }), `carryOff-${k}-${a}`, `Offset ${a} (m)`)));
        row.append(off);
        const rot = mk('div', 'row');
        rot.append(mk('span', null, 'turn'));
        ['x', 'y', 'z'].forEach((a, i) => rot.append(num(p.rot[i], 5, (v) => move({ rot: e.props[k].rot.map((q, j) => (j === i ? v : q)) }), `carryRot-${k}-${a}`, `Turn about ${a} (degrees)`)));
        rot.append(mk('span', null, '×'), num(p.scale, 0.05, (v) => move({ scale: v }), `carryScale-${k}`, 'Its size (× the library’s)'));
        row.append(rot);
        box.append(row);
      });
    }
    // the library
    box.append(mk('div', 'sub', 'The library'));
    if (!all.length) {
      box.append(mk('p', 'hint', 'No objects yet: make them in 📦 Objects (the top bar).'));
      return;
    }
    for (const E of all) {
      const row = mk('div', 'row');
      const b = mk('button', null, `📦 ${E.name}`);
      b.type = 'button';
      b.dataset.object = E.id;
      const size = (E.shape?.size ?? []).map((v) => v.toFixed(2)).join(' × ');
      b.title = `${categoryOf(E)} · ${size} m · ${[...new Set(E.parts.map((q) => q.material))].join(', ')}${open ? ': open it in 📦 Objects' : ''}`;
      if (open) b.addEventListener('click', () => open(E.id));
      // (dragged onto a man on the stage: worn at the point it is dropped by, FEAT-198)
      b.draggable = true;
      b.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('application/x-fire-object', E.id);
        ev.dataTransfer.setData('text/plain', E.name);
        ev.dataTransfer.effectAllowed = 'copy';
      });
      row.append(b);
      if (e) {
        const c = mk('button', null, '✋ Carry');
        c.type = 'button';
        c.dataset.carryObject = E.id;
        c.title = list.length >= MAX_PROPS ? `He carries ${MAX_PROPS} already` : 'Give it to him: in his right hand (then its place, grip, offset and turn above)';
        c.disabled = list.length >= MAX_PROPS;
        c.addEventListener('click', () => set(e, [...list, propFor(E)]));
        row.append(c);
        if (wear) {
          const w = mk('button', null, '🧥 Wear');
          w.type = 'button';
          w.dataset.wearObject = E.id;
          w.title = 'Wear it at a point of his rig (glasses at his eyes, a watch at his wrist; or drag it onto him)';
          w.addEventListener('click', () => wear(E.id));
          row.append(w);
        }
      }
      box.append(row);
    }
  }
  const refresh = async () => {
    all = await store.list().catch(() => []);
    draw();
  };
  await refresh();
  return { refresh, draw };
}
