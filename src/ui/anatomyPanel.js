/**
 * The Anatomy group of human.html's controls (WP-ANATOMY stage 1, FEAT-439; docs/engine/people/anatomy-view.md): the
 * layers skin, muscles and skeleton, each a checkbox, and an x-ray slider that fades his skin and clothes; the link's
 * &anatomy=skeleton|muscles|both (and &xray=0..1) for shots. Every figure on the page gets the same layers
 * (operator/anatomyLayers.js); the parts are read on the first use (a link that asks for them: before the first frame).
 *
 *   const P = anatomyPanel(lab, { qs })    P.el (the group, kept across the pane's redraws), P.ready (a promise: the
 *                                           link's layers on), P.set({ skin, muscles, skeleton, xray }), P.state(),
 *                                           P.update(camera) each frame, P.stats(), P.viewDist (the link's framing, m)
 * While the x-ray is above 0 the skin's SSS pass is off (its mask is in the alpha the fade needs): LIVE.figureLadder.sss.
 */
import { ANATOMY } from '../operator/anatomyFit.js';
import { AnatomyLayers, loadAnatomy, anatomyModeOf } from '../operator/anatomyLayers.js';
import { LIVE } from '../render/quality.js';

export function anatomyPanel(lab, { qs = new URLSearchParams(), load = loadAnatomy } = {}) {
  const want = anatomyModeOf(qs.get('anatomy'));
  const state = { skin: true, muscles: false, skeleton: false, xray: 0, ...(want ?? {}) };
  if (want && qs.has('xray')) state.xray = Math.max(0, Math.min(1, +qs.get('xray') || 0));
  const layers = new Map(); // figure → AnatomyLayers
  let A = null, failed = null, loading = null, sss = null;
  const doc = globalThis.document;

  const el = doc.createElement('div');
  el.dataset.id = 'anatomyGroup';
  const title = Object.assign(doc.createElement('div'), { textContent: 'Anatomy', style: 'font-weight:bold;margin-top:6px' });
  const note = Object.assign(doc.createElement('div'), { style: 'margin:2px 0;font-size:11px;color:#aaa' });
  const box = (key, label, tip) => {
    const L = doc.createElement('label');
    L.title = tip;
    L.style.marginRight = '8px';
    const I = Object.assign(doc.createElement('input'), { type: 'checkbox', checked: state[key] });
    I.dataset.id = 'anatomy' + key[0].toUpperCase() + key.slice(1);
    I.addEventListener('change', () => set({ [key]: I.checked }));
    L.append(I, ' ' + label);
    return [L, I];
  };
  const [skinL, skinI] = box('skin', 'Skin', 'His body, head, hair, clothes and kit');
  const [musL, musI] = box('muscles', 'Muscles', 'The muscles (BodyParts3D), skinned between the bones they span');
  const [skelL, skelI] = box('skeleton', 'Skeleton', 'The bones (BodyParts3D), each on its rig bone');
  const xrL = doc.createElement('label');
  xrL.textContent = 'X-ray ';
  xrL.title = 'Fades his skin and clothes (hidden at the top); &xray=0..1';
  const xrI = Object.assign(doc.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.05, value: state.xray });
  xrI.dataset.id = 'anatomyXray';
  const xrV = doc.createElement('span');
  xrI.addEventListener('input', () => set({ xray: +xrI.value }));
  xrL.append(xrI, xrV);
  el.append(title, skinL, musL, skelL, doc.createElement('br'), xrL, note);

  const show = () => {
    skinI.checked = state.skin;
    musI.checked = state.muscles;
    skelI.checked = state.skeleton;
    xrI.value = state.xray;
    xrV.textContent = ` ${Math.round(state.xray * 100)}%`;
    note.textContent = failed ? `Not fetched: run node scripts/fetchAnatomy.mjs (${failed})` : A ? `${A.index.parts.length} parts · ${A.index.credit}` : loading ? 'reading the parts…' : 'BodyParts3D (CC BY 4.0), local-only: node scripts/fetchAnatomy.mjs';
  };

  /** The anatomy read and laid on every figure (once). */
  const ensure = () => {
    if (A || failed) return Promise.resolve(A);
    loading ??= load().then(
      (a) => {
        A = a;
        for (const f of lab.figs) if (!layers.has(f)) layers.set(f, new AnatomyLayers(f, A));
        lay();
        // (the layers drawn from the first frame: the rung picked without a camera until update has one)
        for (const L of layers.values()) L.update(null);
        return A;
      },
      (e) => {
        failed = String(e?.message ?? e);
        show();
        return null;
      },
    );
    show();
    return loading;
  };

  const lay = () => {
    for (const L of layers.values()) L.set(state);
    // (the skin's SSS mask is in the alpha the fade needs: off while it fades)
    if (state.xray > 0 && !sss) (sss = { was: LIVE.figureLadder?.sss }), (LIVE.figureLadder = { ...LIVE.figureLadder, sss: 0 });
    else if (state.xray === 0 && sss) (LIVE.figureLadder = { ...LIVE.figureLadder, sss: sss.was }), (sss = null);
    show();
  };

  function set(o = {}) {
    for (const k of ['skin', 'muscles', 'skeleton']) if (k in o) state[k] = !!o[k];
    if ('xray' in o) state.xray = Math.max(0, Math.min(1, +o.xray || 0));
    if (state.muscles || state.skeleton || state.xray > 0 || !state.skin) return ensure().then(() => (lay(), { ...state }));
    lay();
    return Promise.resolve({ ...state });
  }

  show();
  const ready = want ? ensure().then(() => lay()) : Promise.resolve();
  return {
    el,
    ready,
    viewDist: want ? ANATOMY.view.dist : null,
    set,
    state: () => ({ ...state, loaded: !!A, failed }),
    update(camera) {
      // (a figure made since: laid on too)
      for (const f of lab.figs) {
        if (!A || layers.has(f)) continue;
        const L = new AnatomyLayers(f, A);
        L.set(state);
        layers.set(f, L);
      }
      for (const L of layers.values()) L.update(camera);
    },
    stats: () => [...layers.values()].map((L) => L.stats()),
  };
}
