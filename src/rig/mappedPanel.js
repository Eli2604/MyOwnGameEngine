/**
 * A mapped object's own controls in the Rig (FEAT-169; on its stand-in, rig/stage.js drawStandIn): the wind it stands
 * in (the Rig's weather, rig/weatherPanel.js rigWeather / setRigWeather: what its "In the Rig's weather" clip sways
 * it by), and its parts' forces (objects/motionMap.js: each mapped part's wind response, stiffness, damping and
 * mass) changed live on the figure (render/riggedObject.js setMappedPart) and kept on its entry's motion map
 * (setMotionPartPhys, saved in the library a moment later: objects/modelStore.js).
 *
 *   mappedSection(F, { save }) → an element (save(id, fields): the entry's motion fields kept; else the library's store)
 */
import { mk, slider } from '../ui/dom.js';
import { normalizePhys, WIND_RESPONSES } from '../objects/partPhysics.js';
import { setMotionPartPhys, swayParams } from '../objects/motionMap.js';
import { rigWeather, setRigWeather } from './weatherPanel.js';

/** The library entry's motion fields kept (its store; the entry registered again: the world reads it). */
async function keepFields(id, fields) {
  const { modelStore } = await import('../objects/modelStore.js');
  const { normalizeEntry } = await import('../objects/modelLibrary.js');
  const S = modelStore();
  const E = await S.get(id);
  if (!E) return null;
  return S.save(normalizeEntry({ ...E, ...fields }));
}

export function mappedSection(F, { save = keepFields } = {}) {
  const box = mk('div', 'mappedRig');
  box.dataset.id = 'mappedRig';
  if (!F || F.rigKind !== 'mapped') return box;
  // the wind it stands in: the Rig's weather (its clip “In the Rig’s weather” sways it)
  box.append(mk('div', 'lab', 'Its weather (the Rig’s)'));
  const W = rigWeather();
  box.append(
    slider('Wind (m/s)', { value: W.speed, min: 0, max: 30, step: 0.5, show: (v) => v.toFixed(1), id: 'mappedWind', title: 'The Rig’s wind: play “In the Rig’s weather” to see it act (a palm in a gale: 24 m/s)' }, (v) => setRigWeather('wind', v)),
    slider('Wind towards (°)', { value: Math.round((W.dir * 180) / Math.PI), min: 0, max: 359, step: 1, show: (v) => `${Math.round(v)}°`, id: 'mappedWindDir', title: '0: +x, 90: +z' }, (v) => setRigWeather('windDir', v)),
  );
  // its parts' forces (the motion map's)
  box.append(mk('div', 'lab', 'Its parts’ forces (its motion map)'));
  if (!F.swayParts.length) box.append(mk('p', 'hint', 'None of its parts moves: map them in 📦 Objects › Physics (a trunk bends, leaves flutter), or prepare its rig from its parts (FEAT-181).'));
  let saveT = 0;
  const keep = (name, phys) => {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      try {
        const { getEntry } = await import('../objects/modelLibrary.js');
        const E = getEntry(F.entry) ?? { id: F.entry, motion: F.motion };
        await save(F.entry, setMotionPartPhys({ ...E, motion: { ...(E.motion ?? {}), model: F.model, parts: F.motion.parts, ...(String(F.skeletonFrom).includes('#') ? { rigFile: F.skeletonFrom } : {}) } }, name, phys));
      } catch (e) {
        console.warn('[rig] motion map not kept', e);
      }
    }, 600);
  };
  for (const p of F.swayParts) {
    const row = mk('div', 'mappedPart');
    row.dataset.part = p.name;
    const P = normalizePhys(p.phys) ?? {};
    const set = (patch) => {
      const next = normalizePhys({ ...P, ...patch, role: P.role });
      Object.assign(P, next);
      const mp = F.motion.parts.find((q) => q.name === p.name);
      if (mp) mp.phys = next;
      else F.motion.parts.push({ name: p.name, phys: next });
      p.phys = next;
      p.params = swayParams(next);
      keep(p.name, next);
      info.textContent = describe(p);
    };
    const info = mk('span', 'hint', describe(p));
    const sel = mk('select', '');
    sel.dataset.id = 'mappedResponse';
    for (const [k, l] of Object.entries(WIND_RESPONSES)) sel.append(Object.assign(document.createElement('option'), { value: k, textContent: l, selected: k === P.wind }));
    sel.addEventListener('change', () => set({ wind: sel.value }));
    row.append(
      mk('b', '', p.name),
      sel,
      slider('Stiffness', { value: P.stiffness ?? 1, min: 0, max: 1, step: 0.01, show: (v) => v.toFixed(2), id: 'mappedStiff' }, (v) => set({ stiffness: v })),
      slider('Damping', { value: P.damping ?? 0, min: 0, max: 1, step: 0.01, show: (v) => v.toFixed(2), id: 'mappedDamp' }, (v) => set({ damping: v })),
      slider('Mass (kg)', { value: p.params.mass, min: 0.1, max: 2000, step: 0.1, show: (v) => v.toFixed(1), id: 'mappedKg' }, (v) => set({ kg: v })),
      info,
    );
    box.append(row);
  }
  box.append(mk('p', 'hint', `Skeleton: ${F.skeletonFrom === 'made' ? 'made from its shape (prepare its rig from its parts for its own)' : F.skeletonFrom}. Its bones in 🦴 Bones and 🦴 Keys (IK on its chains); its weights painted in 📦 Objects.`));
  return box;
}

const describe = (p) => `${(p.params.omega / (2 * Math.PI)).toFixed(2)} Hz, gives ${Math.round(p.params.give * 100)} %`;
