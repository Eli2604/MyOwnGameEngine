import { BODY_FIELDS, BODY_PRESETS, BODY_PRESET_KEYS, BODY_KEYS, normalizeBody, bodyPreset, bodyStats } from '../sim/body.js';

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
 * mountBodySection(el, { get: () => body | null, set(body), anatomy(mode: 'off' | 'xray' | 'echo'),
 *   anatomyMode: () => mode }) → { refresh }
 */
export function mountBodySection(el, o) {
  const box = document.createElement('div');
  box.className = 'bodySec';
  el.append(box);
  let B = { ...BODY_PRESETS.average, preset: 'average' };
  const sliders = {};
  const read = document.createElement('div');
  read.className = 'sumbox';
  read.dataset.id = 'bodyStats';
  const fill = (b) => {
    const n = normalizeBody(b);
    B = { preset: b?.preset ?? 'average', ...Object.fromEntries(BODY_KEYS.map((k) => [k, n?.[k] ?? 1])) };
  };
  const shown = (k) => {
    const F = BODY_FIELDS[k], v = B[k];
    return F.cm ? `${Math.round(F.cm * v)} cm` : `×${v.toFixed(2)}`;
  };
  const readOut = () => {
    const S = bodyStats(normalizeBody(B));
    read.textContent = `Height ${S.stature.toFixed(2)} m (from his bones) · ${Math.round(S.mass)} kg · reach ${Math.round(S.reach * 100)} cm · stride ×${S.stride.toFixed(2)}`;
    for (const k of BODY_KEYS) if (sliders[k]) (sliders[k].input.value = B[k]), (sliders[k].val.textContent = shown(k));
  };
  const apply = () => {
    o.set?.(normalizeBody(B));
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
      fill({ ...(bodyPreset(sel.value) ?? {}), preset: sel.value });
      apply();
    });
    r.append(s, sel);
    box.append(r, read);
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
      b.addEventListener('click', () => {
        o.anatomy?.(m);
        draw();
      });
      row.append(b);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = '↺ Average';
    reset.title = 'Back to the average man';
    reset.addEventListener('click', () => {
      fill(null);
      apply();
      draw();
    });
    row.append(reset);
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
