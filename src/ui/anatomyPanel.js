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
 *
 * Stage 2 (WP-ANATOMY2): the same group in the Rig (on the selected agent) and the Objects editor (a creature object):
 * ui/anatomyGroup.js. lab.figs may change (a getter): a figure no longer listed has its layers taken off (disposed).
 *  - **Frame** (data-id anatomyRegion, ⤢ anatomyFrame): a region of him (rules frame.regions: the whole body, head and
 *    neck, trunk, arms, hands, legs, feet) framed for any height of figure (anatomyLayers.js anatomyFraming): the page's
 *    onFrame({ centre, dist, region }) moves its camera. P.framing(fig, camera) the region's live framing; P.frame(region).
 *    &anatomyRegion=<region> picks one from the link.
 *  - **No anatomy data** (a creature: dataFor(fig) false; default: a figure with no skeleton of his own): its skin and the
 *    x-ray only, the muscles and skeleton boxes off, the note says so (rules species.noData, its label: labelOf(fig)).
 *  - P.release(): every figure's layers taken off and the SSS given back (the Rig's toggle off).
 */
import { ANATOMY } from '../operator/anatomyFit.js';
import { AnatomyLayers, loadAnatomy, anatomyModeOf, anatomyFraming } from '../operator/anatomyLayers.js';
import { LIVE } from '../render/quality.js';

export const ANATOMY_REGIONS = Object.keys(ANATOMY.frame.regions);

export function anatomyPanel(lab, { qs = new URLSearchParams(), load = loadAnatomy, onFrame = null, camera = null, dataFor = (f) => !!f?.skel, labelOf = (f) => f?.label ?? 'it' } = {}) {
  const want = anatomyModeOf(qs.get('anatomy'));
  const state = { skin: true, muscles: false, skeleton: false, xray: 0, ...(want ?? {}) };
  if (want && qs.has('xray')) state.xray = Math.max(0, Math.min(1, +qs.get('xray') || 0));
  let region = ANATOMY_REGIONS.includes(qs.get('anatomyRegion')) ? qs.get('anatomyRegion') : 'whole';
  const layers = new Map(); // figure → AnatomyLayers
  let A = null, failed = null, loading = null, sss = null;
  const doc = globalThis.document;
  const figs = () => [...(lab.figs ?? [])].filter(Boolean);

  const el = doc.createElement('div');
  el.dataset.id = 'anatomyGroup';
  const title = Object.assign(doc.createElement('div'), { textContent: 'Anatomy', style: 'font-weight:bold;margin-top:6px' });
  const note = Object.assign(doc.createElement('div'), { style: 'margin:2px 0;font-size:11px;color:#aaa' });
  note.dataset.id = 'anatomyNote';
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
  // (WP-ANATOMY2: a region of him framed, for any height of figure)
  const frL = doc.createElement('label');
  frL.textContent = 'Frame ';
  frL.title = 'The camera framed on a region of him (his whole body, head included, for any height); &anatomyRegion=';
  const frS = doc.createElement('select');
  frS.dataset.id = 'anatomyRegion';
  for (const [k, R] of Object.entries(ANATOMY.frame.regions)) frS.add(new Option(R.label, k));
  frS.value = region;
  frS.addEventListener('change', () => frame(frS.value));
  const frB = Object.assign(doc.createElement('button'), { type: 'button', textContent: '⤢', title: 'Frame it again (it moved, or the view was turned away)' });
  frB.dataset.id = 'anatomyFrame';
  frB.addEventListener('click', () => frame(region));
  frL.append(frS, ' ', frB);
  el.append(title, skinL, musL, skelL, doc.createElement('br'), xrL, doc.createElement('br'), frL, note);

  /** Any figure with anatomy data / without (a creature) among them now. */
  const someData = () => figs().some((f) => dataFor(f));
  const bare = () => figs().filter((f) => !dataFor(f));

  const show = () => {
    skinI.checked = state.skin;
    musI.checked = state.muscles;
    skelI.checked = state.skeleton;
    xrI.value = state.xray;
    xrV.textContent = ` ${Math.round(state.xray * 100)}%`;
    frS.value = region;
    const F = figs();
    // (no anatomy data for any of them (a creature): its skin and the x-ray only; a creature has no regions, only whole)
    const none = F.length > 0 && !someData();
    musI.disabled = skelI.disabled = none;
    frS.disabled = none;
    const noData = bare().map((f) => ANATOMY.species.noData.replace('{label}', labelOf(f)));
    const data = failed ? `Not fetched: run node scripts/fetchAnatomy.mjs (${failed})` : A ? `${A.index.parts.length} parts · ${A.index.credit}` : loading ? 'reading the parts…' : 'BodyParts3D (CC BY 4.0), local-only: node scripts/fetchAnatomy.mjs';
    note.textContent = [...new Set(noData)].concat(none ? [] : [data]).join(' ');
  };

  /** The layers on every figure listed now (with data: once the parts are read; without: at once), off the others. */
  const sync = () => {
    const F = figs();
    for (const [f, L] of layers) if (!F.includes(f)) (L.dispose(), layers.delete(f));
    for (const f of F) {
      if (layers.has(f)) continue;
      const has = dataFor(f);
      if (has && !A) continue;
      const L = new AnatomyLayers(f, has ? A : null);
      L.set(state);
      layers.set(f, L);
    }
  };

  /** The anatomy read (once) and laid on every figure with data. */
  const ensure = () => {
    if (A || failed || !someData()) return Promise.resolve(A);
    loading ??= load().then(
      (a) => {
        A = a;
        sync();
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
    sync();
    for (const L of layers.values()) L.set(state);
    // (the skin's SSS mask is in the alpha the fade needs: off while it fades)
    const fading = state.xray > 0 && layers.size > 0;
    if (fading && !sss) (sss = { was: LIVE.figureLadder?.sss }), (LIVE.figureLadder = { ...LIVE.figureLadder, sss: 0 });
    else if (!fading && sss) (LIVE.figureLadder = { ...LIVE.figureLadder, sss: sss.was }), (sss = null);
    show();
  };

  function set(o = {}) {
    for (const k of ['skin', 'muscles', 'skeleton']) if (k in o) state[k] = !!o[k];
    if ('xray' in o) state.xray = Math.max(0, Math.min(1, +o.xray || 0));
    if (state.muscles || state.skeleton || state.xray > 0 || !state.skin) return ensure().then(() => (lay(), { ...state }));
    lay();
    return Promise.resolve({ ...state });
  }

  /** The region's framing on a figure (default the first) for this camera: { centre, dist, region } or null. */
  const framing = (fig = figs()[0], cam = camera?.()) => (fig ? anatomyFraming(fig, cam, dataFor(fig) ? region : 'whole') : null);
  /** A region picked (default the one picked) and framed: the page's onFrame moves its camera. → the framing or null. */
  function frame(r = region) {
    if (ANATOMY_REGIONS.includes(r)) region = r;
    show();
    const F = framing();
    if (F) onFrame?.(F);
    return F;
  }

  show();
  const ready = want ? ensure().then(() => lay()) : Promise.resolve();
  return {
    el,
    ready,
    viewDist: want ? ANATOMY.view.dist : null,
    set,
    state: () => ({ ...state, loaded: !!A, failed }),
    region: () => region,
    framing,
    frame,
    update(camera) {
      // (a figure made since, or one no longer listed: laid on, or taken off)
      if (layers.size || state.muscles || state.skeleton || state.xray > 0 || !state.skin) {
        const n = layers.size;
        sync();
        if (layers.size !== n) show();
      }
      for (const L of layers.values()) L.update(camera);
    },
    /** Every figure's layers taken off (his own meshes given back) and the SSS given back. */
    release() {
      for (const L of layers.values()) L.dispose();
      layers.clear();
      if (sss) (LIVE.figureLadder = { ...LIVE.figureLadder, sss: sss.was }), (sss = null);
      show();
    },
    /** Its figures listed again (the Rig's selection changed): the boxes and the note. */
    refresh: () => (sync(), lay()),
    stats: () => [...layers.values()].map((L) => L.stats()),
  };
}
