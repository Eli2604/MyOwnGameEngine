/**
 * The 📦 Objects library in the Rig (Gear & loadout › Props from 📦 Objects): the objects named in the
 * library, listed with their size and what they are made of, each opening in the Objects module. An
 * agent carrying one in hand or on his back is not made yet (the list is where it will be picked).
 */
import { modelStore } from '../editor/modelStore.js';
import { categoryOf } from './library.js';

export async function fillObjectProps(box, { open = null, store = modelStore() } = {}) {
  if (!box) return;
  const all = await store.list().catch(() => []);
  box.replaceChildren();
  if (!all.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'No objects yet: make them in 📦 Objects (the top bar).';
    box.append(p);
    return;
  }
  for (const E of all) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.object = E.id;
    const size = (E.shape?.size ?? []).map((v) => v.toFixed(2)).join(' × ');
    b.textContent = `📦 ${E.name}`;
    b.title = `${categoryOf(E)} · ${size} m · ${[...new Set(E.parts.map((q) => q.material))].join(', ')}${open ? ': open it in 📦 Objects' : ''}`;
    if (open) b.addEventListener('click', () => open(E.id));
    box.append(b);
  }
}
