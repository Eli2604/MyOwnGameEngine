/**
 * The Rig's Attachments panel (Gear & loadout › Attachments): what is fitted to the selected man's
 * primary (ai/attachments.js): the optic (red dot, scope), the muzzle (suppressor), under the barrel
 * (foregrip, the 40 mm launcher and its rounds), the bipod, a light, a laser. Kept in his kit
 * (kit.attach: saved with the agent, counted in the loadout's weight), drawn on his weapon
 * (operator/attachMeshes.js). What does not fit that gun is greyed out; the sniper's gear (the scope
 * on a marksman rifle, the bipod) wants the marksman's branch of his tree when he has one
 * (ai/skills.js marksman: sniperScope, bipod; the ghillie suit: ghillie).
 *
 * mountAttachPanel(box, { targets, kitOf, wear, changed, knows, frameWeapon }) → { refresh(e) }
 *   frameWeapon(e, on)  the stage's camera close on his weapon (on), or back (false: it could not)
 *   targets()  the men it applies to (the selected one, or all)
 *   kitOf(e)   his kit;  wear(e, kit)  put a kit on him;  changed()  the stage's change hook
 */
import { ATTACH, GL, fits, normalizeAttach, attachSummary, attachEffects } from '../ai/attachments.js';
import { PRIMARY } from '../ai/loadout.js';
import { attachToFigure } from '../operator/attachMeshes.js';
import { knows as knowsAct } from '../ai/skills.js';

/** May he fit it (his tree, when he has one)? '' if so, else why not. */
export function attachWhyNot(m, gun, slot, value, knows = knowsAct) {
  if (!fits(gun, slot, value === true ? true : value)) return 'Does not fit this weapon';
  if (gun === 'marksman' && slot === 'optic' && value === 'scope' && !knows(m, 'sniperScope')) return 'Not trained: the telescopic sight (Marksman)';
  if (slot === 'bipod' && value && !knows(m, 'bipod')) return 'Not trained: the bipod (Marksman)';
  return '';
}

/** Draw what his kit has fitted on his figure (once per change). */
export function drawAttachments(e) {
  const f = e?.fig;
  if (!f?.parts?.rifle) return;
  const A = e.kit?.attach;
  const key = A ? f.primaryKind + JSON.stringify(A) : '';
  if (f.attachKey === key) return;
  f.attachKey = key;
  attachToFigure(f, A ?? {}, f.primaryKind);
}

export function mountAttachPanel(box, o = {}) {
  if (!box || typeof document === 'undefined') return { refresh() {} };
  const knows = o.knows ?? knowsAct;
  const mk = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  box.replaceChildren();
  box.appendChild(mk('summary', 'lab', 'Attachments (on the primary)'));
  const body = mk('div');
  body.style.cssText = 'display:grid;gap:6px';
  box.appendChild(body);
  const ctl = {};
  const row = (label, input) => {
    const l = mk('label', 'sl');
    l.append(mk('span', null, label), input);
    input.style.gridColumn = '2/4';
    body.appendChild(l);
    return l;
  };
  for (const slot of ['optic', 'muzzle', 'under']) {
    const s = mk('select');
    s.setAttribute('aria-label', slot);
    for (const [k, O] of Object.entries(ATTACH[slot])) s.appendChild(Object.assign(mk('option', null, O.label), { value: k }));
    s.addEventListener('change', () => apply({ [slot]: s.value }));
    ctl[slot] = s;
    row({ optic: 'Optic', muzzle: 'Muzzle', under: 'Under the barrel' }[slot], s);
  }
  const flags = mk('div', 'row');
  for (const f of ['bipod', 'light', 'laser']) {
    const b = mk('button', null, { bipod: 'Bipod', light: 'Light', laser: 'Laser' }[f]);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.title = ATTACH[f].label;
    b.addEventListener('click', () => apply({ [f]: b.getAttribute('aria-pressed') !== 'true' }));
    ctl[f] = b;
    flags.appendChild(b);
  }
  body.appendChild(flags);
  // a close framing of his weapon (o.frameWeapon: the stage's camera on it; again: back to the view before)
  const close = mk('button', null, 'Close up on the weapon');
  close.type = 'button';
  close.dataset.id = 'weaponClose';
  close.setAttribute('aria-pressed', 'false');
  close.title = 'The camera close on his weapon and what is fitted to it (again: back)';
  close.hidden = !o.frameWeapon;
  close.addEventListener('click', () => {
    const on = close.getAttribute('aria-pressed') !== 'true';
    if (o.frameWeapon?.(cur, on) !== false) close.setAttribute('aria-pressed', String(on));
  });
  body.appendChild(close);
  const gl = mk('input');
  Object.assign(gl, { type: 'range', min: 0, max: GL.maxRounds, step: 1 });
  const glOut = mk('output');
  const glRow = row('40 mm rounds', gl);
  gl.style.gridColumn = '2/3';
  glRow.appendChild(glOut);
  gl.addEventListener('input', () => apply({ glRounds: +gl.value }));
  const info = mk('p', 'hint');
  body.appendChild(info);
  const hint = mk('p', 'hint', 'The marksman rifle comes with its scope and bipod; a suppressor quietens the report (the enemy hears it over a much shorter range), the launcher has its own rounds and reload (in play: 7 again). In play the wheel steps the scope’s zoom, Shift holds your breath.');
  body.appendChild(hint);

  let cur = null;
  const gunOf = (e) => PRIMARY[(o.kitOf?.(e) ?? e.kit ?? {}).primary]?.arms ?? null;
  function apply(change) {
    for (const e of o.targets?.() ?? []) {
      const kit = o.kitOf?.(e) ?? e.kit ?? {};
      const gun = gunOf(e);
      if (!gun) continue;
      const next = normalizeAttach(gun, { ...(kit.attach ?? {}), ...change });
      // (what he is not trained for stays off)
      if (attachWhyNot(e, gun, 'optic', next.optic, knows)) next.optic = kit.attach?.optic && !attachWhyNot(e, gun, 'optic', kit.attach.optic, knows) ? kit.attach.optic : 'none';
      if (next.bipod && attachWhyNot(e, gun, 'bipod', true, knows)) next.bipod = false;
      o.wear?.(e, { ...kit, attach: next });
      drawAttachments(e);
    }
    o.changed?.();
    refresh(cur, true);
  }
  function refresh(e, force = false) {
    cur = e ?? cur;
    const m = cur;
    if (!m) return;
    const kit = o.kitOf?.(m) ?? m.kit ?? {};
    const gun = gunOf(m);
    box.hidden = !gun;
    if (!gun) return;
    const A = normalizeAttach(gun, kit.attach);
    const key = JSON.stringify([gun, A, m.skills ?? null]);
    drawAttachments(m);
    if (!force && key === refresh.key) return;
    refresh.key = key;
    for (const slot of ['optic', 'muzzle', 'under']) {
      const s = ctl[slot];
      if (document.activeElement !== s) s.value = A[slot];
      for (const opt of s.options) {
        const why = opt.value === 'none' ? '' : attachWhyNot(m, gun, slot, opt.value, knows);
        opt.disabled = !!why;
        opt.title = why;
      }
    }
    for (const f of ['bipod', 'light', 'laser']) {
      const why = attachWhyNot(m, gun, f, true, knows);
      ctl[f].setAttribute('aria-pressed', String(!!A[f]));
      ctl[f].disabled = !!why && !A[f];
      ctl[f].title = why || ATTACH[f].label;
    }
    glRow.hidden = A.under !== 'gl';
    gl.value = A.glRounds;
    glOut.textContent = String(A.glRounds);
    const E = attachEffects(gun, A);
    const ghillie = kit.ghillie && !knows(m, 'ghillie') ? ' · the ghillie suit wants the marksman’s ghillie skill' : '';
    info.textContent = `${attachSummary(gun, A)}${E.suppressed ? ' · flash small, the round 2 % slower' : ''}${ghillie}`;
  }
  return { refresh };
}
