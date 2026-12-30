/**
 * The anatomy view as a small group of its own for the editors (WP-ANATOMY2, FEAT-439 stage 2;
 * docs/engine/people/anatomy-view.md): the Rig's right pane (?mode=rig, on the selected agent: rig/stage.js gives the
 * target, rig/rigWorkbenchPanel.js shows it) and the Objects editor's properties (a creature object: objects/stage.js,
 * objects/panel.js). A toggle (data-id anatomyOn), and under it human.html's group (ui/anatomyPanel.js: Skin, Muscles,
 * Skeleton, X-ray, Frame), on the target only while the toggle is on.
 *
 *  - The target (target()): { fig } a person (an OperatorFigure: his skeleton and muscles, fitted to his body), or
 *    { group, label } a creature (an animal's stand-in, a creature object's mesh): no anatomy data for it yet, so its
 *    skin and the x-ray only, the group saying so (anatomy.json species.noData; docs/engine/known-limitations.md);
 *    null: nothing the view applies to (a vehicle, a prop), said so (species.noTarget).
 *  - Turned on, the target is framed whole, head to soles, for any height (anatomyLayers.js anatomyFraming); the Frame
 *    list frames a region. The camera is the editor's orbit (camera, controls: its target moved, the view's way kept).
 *  - Detail by distance: the layers are a close-up feature (anatomy.json rungs: the close rung within 4 m of his chest,
 *    the mid within 14 m, nothing further); no Graphics switch.
 *
 *   const G = anatomyGroup({ target, camera, controls, load, title })
 *   G.el (kept across the pane's redraws), G.update() each frame, G.toggle(on), G.on(), G.panel (anatomyPanel's API),
 *   G.refresh() (the target changed: its note and boxes), G.dispose()
 */
import { anatomyPanel } from './anatomyPanel.js';
import { ANATOMY } from '../operator/anatomyFit.js';

/** The camera moved onto a framing (anatomyLayers.js anatomyFraming): its orbit's target the centre, the view's way kept. */
export function orbitTo(camera, controls, F) {
  if (!camera || !F) return false;
  const tgt = controls?.target;
  const way = tgt ? camera.position.clone().sub(tgt) : camera.getWorldDirection(F.centre.clone()).negate();
  if (way.lengthSq() < 1e-8) way.set(0, 0, 1);
  way.normalize();
  tgt?.copy(F.centre);
  camera.position.copy(F.centre).addScaledVector(way, F.dist);
  if (controls?.minDistance > F.dist) controls.minDistance = Math.max(0.05, F.dist * 0.5);
  controls?.update?.();
  if (!tgt) camera.lookAt(F.centre);
  return true;
}

export function anatomyGroup({ target = () => null, camera = () => null, controls = () => null, load, title = '🦴 Anatomy view' } = {}) {
  const doc = globalThis.document;
  let on = false;
  // (a creature's own fig-like, one per its group: the same key while it stays)
  let bare = null;
  const figOf = (T) => {
    if (!T) return null;
    if (T.fig) return T.fig;
    if (!T.group) return null;
    if (bare?.group !== T.group || bare.label !== (T.label ?? 'it')) bare = { group: T.group, label: T.label ?? 'it' };
    return bare;
  };
  const lab = {
    get figs() {
      const f = on ? figOf(target()) : null;
      return f ? [f] : [];
    },
  };
  const P = anatomyPanel(lab, {
    ...(load ? { load } : {}),
    camera,
    onFrame: (F) => orbitTo(camera(), controls(), F),
    dataFor: (f) => !!f?.skel,
    labelOf: (f) => f?.label ?? 'it',
  });
  const el = doc.createElement('div');
  el.dataset.id = 'anatomyView';
  el.className = 'wbRow';
  el.style.cssText = 'display:grid;gap:3px';
  const L = doc.createElement('label');
  L.title = 'The body as skin, muscles and skeleton (BodyParts3D), with an x-ray: a close-up (within 14 m)';
  const I = Object.assign(doc.createElement('input'), { type: 'checkbox', checked: false });
  I.dataset.id = 'anatomyOn';
  I.addEventListener('change', () => toggle(I.checked));
  const head = doc.createElement('strong');
  head.textContent = title;
  L.append(I, ' ', head);
  const none = Object.assign(doc.createElement('div'), { style: 'font-size:11px;color:#aaa' });
  none.dataset.id = 'anatomyNone';
  el.append(L, none, P.el);

  let shown = null;
  const show = () => {
    I.checked = on;
    const T = target();
    shown = !!T;
    none.textContent = T ? '' : ANATOMY.species.noTarget;
    none.hidden = !!T;
    P.el.hidden = !on || !T;
  };

  /** The view on or off: on, its layers on the target and the target framed whole; off, every layer taken off. */
  async function toggle(v = !on) {
    on = !!v;
    show();
    if (!on) return void P.release();
    await P.set({});
    P.frame('whole');
    return P.state();
  }

  show();
  return {
    el,
    panel: P,
    toggle,
    on: () => on,
    update() {
      // (the target there or gone since: its note)
      const has = !!target();
      if (has !== shown) (shown = has), show();
      if (!on && !P.stats().length) return;
      P.update(camera());
    },
    refresh() {
      show();
      if (on) P.refresh();
    },
    dispose() {
      on = false;
      P.release();
    },
  };
}
