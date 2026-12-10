import { BODY_FIELDS, BODY_PRESETS, BODY_PRESET_KEYS, BODY_KEYS, normalizeBody, presetBody, bodyStats } from '../sim/body.js';
import { mountDesignSection } from './bodyDesignPanel.js';

/**
 * The Rig's Body section (the Agent tab, in the properties panel on the right): the skeleton's
 * proportions of the selected man (sim/body.js), the sculpting tool's first layer.
 *  - A preset to start from (the average man, tall and lean, short and stocky, heavy, a woman, a
 *    teenager), then each bone's length and width on its own slider (the head, the neck, the spine's
 *    two lengths, the torso's width, the shoulders and hips, each arm and leg bone, hands and feet),
 *    shown on the figure as it moves.
 *  - What follows, read out: his height (the bones' lengths added up), mass, reach and stride.
 *  - 🦴 X-ray (his bones) and 🫀 Echo (his vessels and organs) on the stage's figures: his own
 *    anatomy, what a round or a blade meets in him, following the body and every clip.
 *
 *  - 🗿 Sculpt…: the sculpt mode (rig/sculptPanel.js): his muscle, fat and skin, and brushes on him.
 *    What it made (the body's `layers` and `sculpt`) is kept through these sliders.
 *
 *  - **The design** (PLAN3 FH, rig/bodyDesignPanel.js; above the bones): whole designs, a random body, the build,
 *    body fat and age, muscle by group, fat by region, posture and his left against his right, the layers shown
 *    (skeleton, + muscle, + fat and skin, + clothes: drawn by the sculpt mode, opened on that view), the clothes'
 *    pattern editor, and what the design does in the simulation, read out.
 *
 * mountBodySection(el, { get: () => body | null, set(body), anatomy(mode: 'off' | 'xray' | 'echo'),
 *   anatomyMode: () => mode, sculpt?() → the sculpt mode (its setLayerView, setTab) }) → { refresh }
 */
export function mountBodySection(el, o) {
  const box = document.createElement('div');
  box.className = 'bodySec';
  el.append(box);
  let B = { ...BODY_PRESETS.average, preset: 'average' };
  // (his muscle, fat, skin and sculpt: the sculpt mode's, kept as they are)
  let extra = {};
  const sliders = {};
  const read = document.createElement('div');
  read.className = 'sumbox';
  read.dataset.id = 'bodyStats';
  const fill = (b) => {
    const n = normalizeBody(b);
    extra = { ...(n?.layers ? { layers: n.layers } : {}), ...(n?.sculpt ? { sculpt: n.sculpt } : {}), ...(n?.posture ? { posture: n.posture } : {}), ...(n?.asym ? { asym: n.asym } : {}) };
    B = { preset: b?.preset ?? 'average', ...Object.fromEntries(BODY_KEYS.map((k) => [k, n?.[k] ?? 1])) };
  };
  const shown = (k) => {
    const F = BODY_FIELDS[k], v = B[k];
    return F.cm ? `${Math.round(F.cm * v)} cm` : `×${v.toFixed(2)}`;
  };
  const readOut = () => {
    const S = bodyStats(normalizeBody({ ...B, ...extra }));
    read.textContent = `Height ${S.stature.toFixed(2)} m (from his bones) · ${Math.round(S.mass)} kg · ${Math.round(S.fat * 100)} % fat · reach ${Math.round(S.reach * 100)} cm · stride ×${S.stride.toFixed(2)}`;
    for (const k of BODY_KEYS) if (sliders[k]) (sliders[k].input.value = B[k]), (sliders[k].val.textContent = shown(k));
  };
  const apply = () => {
    o.set?.(normalizeBody({ ...B, ...extra }));
    readOut();
  };
  const draw = () => {
    box.replaceChildren();
    // the preset
    const r = document.createElement('label');
    r.className = 'sl ag';
    const s = document.createElement('span');
    s.textContent = 'Start from';
    const sel = document.createElement('select');
    sel.dataset.id = 'bodyPreset';
    for (const k of BODY_PRESET_KEYS) sel.add(new Option(BODY_PRESETS[k].label, k, false, k === B.preset));
    sel.addEventListener('change', () => {
      // (the heavy man's and the woman's muscle and fat with their bones: the build shows under his clothes and kit)
      fill({ ...(presetBody(sel.value, extra) ?? {}), preset: sel.value });
      apply();
    });
    r.append(s, sel);
    // the design (rig/bodyDesignPanel.js): his muscle, fat, posture, whole designs; the layers shown and his clothes in the sculpt mode
    const dh = document.createElement('div');
    dh.className = 'bodyGroup';
    dh.style.cssText = 'font-size:11px;opacity:.75;margin-top:4px';
    dh.textContent = 'Design (muscle, fat, posture)';
    // (the sculpt mode mounts the design itself and these bones under it: o.design false)
    const sculptOf = () => (typeof window !== 'undefined' && window.rigSculpt) || o.sculpt?.();
    if (o.design !== false) box.append(dh);
    if (o.design !== false) mountDesignSection(box, {
      get: () => normalizeBody({ ...B, ...extra }),
      set: (b) => {
        fill(b ? { ...b } : null);
        o.set?.(normalizeBody({ ...B, ...extra }));
        readOut();
        sel.value = B.preset;
      },
      view: () => (typeof window !== 'undefined' && window.rigSculpt?.state?.layerView) || 'clothes',
      setView: o.sculpt ? (k) => sculptOf()?.setLayerView?.(k) : null,
      openClothes: o.sculpt ? () => sculptOf()?.setTab?.('cloth') : null,
    });
    const sh = document.createElement('div');
    sh.className = 'bodyGroup';
    sh.style.cssText = 'font-size:11px;opacity:.75;margin-top:6px';
    sh.textContent = 'Skeleton';
    box.append(sh, r, read);
    // each bone, by group
    let group = null;
    for (const k of BODY_KEYS) {
      const F = BODY_FIELDS[k];
      if (F.group !== group) {
        group = F.group;
        const h = document.createElement('div');
        h.className = 'bodyGroup';
        h.style.cssText = 'font-size:11px;opacity:.75;margin-top:4px';
        h.textContent = group;
        box.append(h);
      }
      const row = document.createElement('label');
      row.className = 'sl';
      row.title = `${F.label}${F.note ? ` (${F.note})` : ''}: × the average man's${F.cm ? ` (${F.cm} cm)` : ''}`;
      const name = document.createElement('span');
      name.textContent = F.label;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = F.min;
      input.max = F.max;
      input.step = 0.01;
      input.value = B[k];
      input.dataset.body = k;
      const val = document.createElement('output');
      input.addEventListener('input', () => {
        B[k] = +input.value;
        apply();
      });
      row.append(name, input, val);
      box.append(row);
      sliders[k] = { input, val };
    }
    // see into him: his bones, his vessels and organs (on the stage's figures)
    const row = document.createElement('div');
    row.className = 'row';
    const mode = o.anatomyMode?.() ?? 'off';
    for (const [m, label, title] of [['xray', '🦴 X-ray', 'His bones, through him (what a round or a blade meets)'], ['echo', '🫀 Echo', 'His vessels and organs, through him'], ['off', 'Off', 'The figure as it is']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.dataset.anatomy = m;
      if (m === mode && m !== 'off') b.className = 'on';
      if (m !== 'off') b.setAttribute('aria-pressed', String(m === mode));
      // (a toggle: the one shown clicked again turns it off)
      b.addEventListener('click', () => {
        const now = o.anatomyMode?.() ?? 'off';
        o.anatomy?.(m !== 'off' && m === now ? 'off' : m);
        draw();
      });
      row.append(b);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = '↺ Average';
    reset.title = 'Back to the average man';
    reset.addEventListener('click', () => {
      const keep = extra; // (his bones back to the average man's; his muscle, fat and sculpt kept)
      fill(null);
      extra = keep;
      apply();
      draw();
    });
    row.append(reset);
    if (o.sculpt) {
      const sc = document.createElement('button');
      sc.type = 'button';
      sc.textContent = '🗿 Sculpt…';
      sc.title = 'His muscle, fat and skin, and brushes on him (the figure large, beside the panel)';
      sc.dataset.id = 'openSculpt';
      sc.addEventListener('click', () => o.sculpt());
      row.append(sc);
    }
    box.append(row);
    readOut();
  };
  const refresh = () => {
    fill(o.get?.());
    draw();
  };
  refresh();
  return { refresh };
}
