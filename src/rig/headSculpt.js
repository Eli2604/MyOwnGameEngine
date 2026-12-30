/**
 * From 📦 Objects › Heads to sculpting the head (FEAT-383, WP-RIGPANES): one way in, the head's tools in one place, saved
 * back as a preset.
 *
 *   ?mode=rig&sculpt=head&head=<preset id>   the Rig opens in 🗿 sculpt mode on its figure wearing that head preset
 *                                           (objects/headPreset.js: 'anatomy/heads/female' or 'female'), framed on the
 *                                           head, on the 🙂 Head tab (rig/sculptPanel.js; rig/stage.js reads the query)
 *   the 🙂 Head tab                          the head's tools, which were spread out, gathered; each module mounted as it
 *                                           is: the head preset, the face's shape sliders, lips (cracks, chapped:
 *                                           sim/lipCracks.js), teeth (sim/teethVary.js), the 🎬 face test with ✎ Emotions
 *                                           (rig/emotionEditor.js), 💍 jewellery and scars (rig/headJewelPanel.js): all the
 *                                           Face tab's (rig/facePanel.js, rig/faceTest.js); 🧵 hair strands
 *                                           (rig/strandEditTab.js, the Groom tab's); 🫨 the skin as cloth (stiffness, shake:
 *                                           operator/headClothFig.js, as ui/headClothLab.js has it in human.html; the
 *                                           stiffness saved with his body, body.headSkin, WP-HEADCLOTH4; 🤏 Pull the skin:
 *                                           the Rig's tool, rig/skinPull.js)
 *   💾 Save as preset                        the head's numbers now (its preset's identity with the face's shape sliders
 *                                           on it: operator/ictHead.js ictCoeffs) written as a head preset: over the one it
 *                                           wears or as a new id under anatomy/heads/, through the library's save path
 *                                           (this browser's 📦 library, then the project's: objects/projectLibrary.js
 *                                           saveToProject, as the Groom's species preset is saved)
 *
 *   headSculptQuery(qs)                     → { head } (its preset id, or null) when the query asks for it, else null
 *   presetIdFor(name)                       → 'anatomy/heads/<slug>' or null
 *   headPresetEntry(base, { id, name, c, woman, about })   → the 📦 entry of a preset (base: an entry to copy its form)
 *   faceAfterSave(face, id)                 → the face wearing the new preset, its identity sliders taken off (they are in it)
 *   saveHeadPreset({ store, save, id, name, c, woman, base })   → Promise of the id
 *   headTab(env)                            → { draw(box), close(), state }: the tab (DOM)
 */
import { HEAD_FOLDER, headPresetId, headPreset, HEAD_PRESET_IDS, registerHeadPreset, loadHeadPreset } from '../objects/headPreset.js';
import { identitySliders } from '../sim/faceIdentity.js';
import { h as el } from '../ui/dom.js';
import { HEAD_CLOTH } from '../sim/headCloth.js';

export function headSculptQuery(qs) {
  if (!qs || qs.get?.('sculpt') !== 'head') return null;
  return { head: headPresetId(qs.get('head') ?? '') };
}

export function presetIdFor(name) {
  const slug = String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug ? headPresetId(`${HEAD_FOLDER}/${slug}`) : null;
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;

export function headPresetEntry(base = null, { id, name, c, woman = false, about = null } = {}) {
  const E = base ? JSON.parse(JSON.stringify(base)) : {};
  const P = E.headPreset ?? {};
  return {
    ...E,
    id,
    name: name ?? E.name ?? `Head: ${id.split('/').pop()}`,
    tags: [...new Set([...(E.tags ?? ['head', 'face', 'anatomy', 'preset']), 'preset'])],
    category: E.category ?? 'Anatomy: heads',
    design: E.design ?? { from: 'headPreset' },
    rev: (E.rev ?? 0) + 1,
    headPreset: { ...P, v: 1, base: P.base ?? 'anatomy/heads/ict-face', woman: !!woman, about: about ?? P.about ?? 'Sculpted in the Rig’s 🙂 Head tab (FEAT-383).', c: Array.from(c, r4) },
  };
}

export function faceAfterSave(face, id) {
  const out = { ...(face ?? {}), head: id };
  for (const k of identitySliders()) delete out[k];
  delete out.ident;
  return out;
}

export async function saveHeadPreset({ store, save = null, id, name = null, c, woman = false, base = null }) {
  if (!headPresetId(id)) throw new Error(`“${id}” is not a head preset’s id (anatomy/heads/<name>)`);
  if (!c?.length) throw new Error('No head numbers to save (the head not read yet)');
  if (!store) throw new Error('no 📦 library to save it in');
  const own = (await store.get(id)) ?? null;
  const from = own ?? base ?? (await store.get(HEAD_PRESET_IDS[0])) ?? null;
  const E = headPresetEntry(from, { id, name: name ?? own?.name ?? null, c, woman });
  await store.save(E);
  await (save ?? (await import('../objects/projectLibrary.js')).saveToProject)(store, id);
  registerHeadPreset(E);
  return id;
}

/**
 * The 🙂 Head tab. env: { face: the Face tab (rig/facePanel.js faceTab: draw(box)), strands: the Groom tab's 🧵 Strands
 * (rig/strandEditTab.js) or null, cloth(): the skin as cloth on his head (operator/headClothFig.js HeadClothOnFigure,
 * made when first asked) or null, skin: { get() → his body's head skin's stiffness, set(s): saved with his body } (WP-HEADCLOTH4),
 * pullTool: { on(), set(v) } the Rig's 🤏 Pull the skin tool or null, looks(), setLook(k, v), coeffs() → his head's 32 numbers now or null, woman(),
 * store() → this browser's 📦 library, save (tests: the project's save), frame() }.
 */
export function headTab(env) {
  const state = { open: new Set(['face']), name: '', msg: '', stiff: null };
  let box = null;
  const btn = (label, fn, title, on = false, id = null) => {
    const b = el('button', { type: 'button', textContent: label, title: title ?? '', className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const current = () => headPresetId(env.looks()?.face?.head ?? '') ?? null;
  async function saveAs(newOne) {
    const c = env.coeffs?.();
    const id = newOne ? presetIdFor(state.name) : current() ?? presetIdFor(state.name);
    if (!id) return say(newOne ? 'Give the new preset a name.' : 'He wears no preset: name a new one.');
    if (!newOne && HEAD_PRESET_IDS.includes(id) && !state.over) return say(`${id} is one of the shipped presets: tick “over it” to write over it, or save a new one.`);
    try {
      await saveHeadPreset({ store: await env.store?.(), save: env.save ?? null, id, name: newOne ? `Head: ${state.name.trim()}` : null, c, woman: !!env.woman?.() });
      env.setLook('face', faceAfterSave(env.looks()?.face, id));
      say(`💾 Saved as ${id} (this browser’s 📦 library and the project’s); he wears it now.`);
    } catch (e) {
      say(`Not saved: ${e?.message ?? e}`);
    }
  }
  const say = (m) => ((state.msg = m), draw(), m);
  const fold = (id, label, title, fill) => {
    const open = state.open.has(id);
    const h = btn(`${open ? '▾' : '▸'} ${label}`, () => (open ? state.open.delete(id) : state.open.add(id), id === 'strands' && !open ? env.strands?.setOn?.(true) : null, draw()), title, open, `headFold-${id}`);
    h.style.cssText = 'display:block;width:100%;text-align:left;font-weight:600;margin-top:6px';
    box.append(h);
    if (!open) return;
    const b = el('div', {});
    b.dataset.id = `head-${id}`;
    box.append(b);
    fill(b);
  };
  function draw() {
    if (!box) return;
    box.replaceChildren();
    const cur = current();
    const P = cur ? headPreset(cur) : null;
    const head = el('div', { className: 'row' });
    head.dataset.id = 'headBar';
    head.append(el('strong', { textContent: `🙂 ${P?.name ?? (cur ? cur : 'his own head (no preset)')}` }), btn('⌖', () => env.frame?.(), 'His head framed close', false, 'headFrame'));
    box.append(head);
    const sv = el('div', { className: 'row' });
    sv.dataset.id = 'headSave';
    const name = el('input', { type: 'text', placeholder: 'new preset’s name', value: state.name });
    name.style.width = '120px';
    name.addEventListener('input', () => (state.name = name.value));
    const over = el('input', { type: 'checkbox', checked: !!state.over });
    over.addEventListener('change', () => (state.over = over.checked));
    sv.append(
      btn('💾 Save as preset', () => saveAs(false), cur ? `His head’s numbers now written over ${cur}` : 'He wears no preset: saved as the new one named here', false, 'headSaveOver'),
      el('label', { title: 'Write over a shipped preset (male, female, older…)' }, over, el('span', { textContent: ' over it' })),
      name,
      btn('💾 As new', () => saveAs(true), 'Saved as a new preset under anatomy/heads/ (its name here)', false, 'headSaveNew'),
    );
    box.append(sv);
    if (state.msg) box.append(el('div', { className: 'sumbox', textContent: state.msg }));
    fold('face', 'Face: preset, shape, lips, teeth, 🎬 test and ✎ emotions, 💍 jewellery, scars', 'The Face tab’s tools (rig/facePanel.js, rig/faceTest.js)', (b) => env.face.draw(b));
    if (env.strands) fold('strands', '🧵 Hair strands', 'His hair’s guide strands as an overlay: moved, lengthened, their thickness (rig/strandEditTab.js)', (b) => env.strands.draw(b));
    if (env.cloth)
      fold('cloth', '🫨 Skin as cloth', 'His head’s soft skin: how stiff it is (saved with his body), shaken, pulled with the mouse (FEAT-377)', (b) => {
        const C = env.cloth();
        if (!C) return void b.append(el('div', { className: 'sumbox', textContent: 'His head’s skin as cloth needs the realistic (ICT) head.' }));
        const r = el('div', { className: 'row' });
        // (WP-HEADCLOTH4: his body's: read from it, on his skin as it moves, saved with his body as it is let go)
        const ST = HEAD_CLOTH.stiffness;
        const st = el('input', { type: 'range', min: String(Math.log(ST.min)), max: String(Math.log(ST.max)), step: '0.05', value: String(Math.log(state.stiff ?? env.skin?.get?.() ?? ST.value)) });
        st.dataset.id = 'headStiff';
        st.title = 'His skin’s stiffness: × every spring holding it to the skull and to itself (his body’s: saved with it)';
        st.addEventListener('input', () => ((state.stiff = Math.exp(+st.value)), C.stiffness(state.stiff)));
        st.addEventListener('change', () => env.skin?.set?.(state.stiff));
        r.append(el('span', { textContent: 'Stiffness' }), st, btn('🫨 Shake', () => C.shake(), 'The head shaken: the loose skin thrown and settling', false, 'headShake'));
        if (env.pullTool) {
          const on = !!env.pullTool.on?.();
          r.append(btn('🤏 Pull the skin', () => (env.pullTool.set?.(!env.pullTool.on?.()), draw()), 'Drag on his face to pull the skin (shift-drag always does); let go and it springs back', on, 'headSkinPull'));
        }
        b.append(r);
      });
  }
  return {
    state,
    draw: (b) => ((box = b), draw()),
    saveAs,
    close() {
      box = null;
    },
  };
}

/** The preset read before the figure wears it (the browser reads it from its file). */
export const readyHead = (id) => (id ? loadHeadPreset(id).catch(() => null) : Promise.resolve(null));
