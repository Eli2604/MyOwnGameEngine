import { HAND_RULES, FINGERS, NAIL_SHAPES, normalizeHands, bodyHands, looksHands, fingerOf, polishOf } from '../sim/handShape.js';

/**
 * The Rig's Hands section (FEAT-378, WP-HANDSCULPT; the Agent tab's Body pane, under his skeleton, and its Looks pane): his hands
 * (sim/handShape.js), drawn on him as they change (operator/handSculpt.js, operator/handShader.js).
 *  - A finger (all, the thumb .. the little finger) on both hands or one: its length and thickness.
 *  - The nails: their length past the fingertip (mm) and shape (rounded, square, pointed).
 *  - The polish: on all nails, one hand, or the finger picked above (on that hand or both): its colour and gloss; Bare takes it off there.
 *  - The hand's fat (0 lean: the knuckles, tendons and veins show; 1 plump: dimples over the knuckles); "body's" leaves it to his body's fat.
 *
 * WP-HANDSPLIT (the user 2026-12-30: body variations apart from look variations): part 'body' the anatomy alone (the fingers,
 * the fat: the Body pane, his body.hands), part 'looks' the styling alone (the nails, the polish: the Looks pane, his
 * looks.hands); none: all of them (a lab's, the tests').
 *
 * mountHandsSection(el, { part?: 'body' | 'looks', get: () => hands | null, set(hands | null) }) → { refresh }
 */
export function mountHandsSection(el, o) {
  const part = o.part === 'body' || o.part === 'looks' ? o.part : null;
  const trim = part === 'body' ? bodyHands : part === 'looks' ? looksHands : normalizeHands;
  const box = document.createElement('div');
  box.className = 'handsSec';
  el.append(box);
  let H = {};
  const sel = { finger: 'all', side: 'both' };
  const mk = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const head = (t) => {
    const h = mk('div', 'bodyGroup', t);
    h.style.cssText = 'font-size:11px;opacity:.75;margin-top:4px';
    box.append(h);
  };
  const row = (label, input, out = null) => {
    const r = mk('label', 'sl');
    r.append(mk('span', null, label), input);
    if (out) r.append(out);
    box.append(r);
    return r;
  };
  const range = (id, min, max, step, value, on) => {
    const i = document.createElement('input');
    i.type = 'range';
    Object.assign(i, { min, max, step, value });
    i.dataset.id = id;
    const out = document.createElement('output');
    i.addEventListener('input', () => on(+i.value, out));
    return [i, out];
  };
  const select = (id, opts, value, on) => {
    const s = document.createElement('select');
    s.dataset.id = id;
    for (const [v, t] of opts) s.add(new Option(t, v, false, v === value));
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  const apply = () => {
    const n = trim(H);
    H = n ? JSON.parse(JSON.stringify(n)) : {};
    o.set?.(n);
  };
  /** The key the finger sliders write: the role or all for both hands, the digit's id for one. */
  const fkey = () => (sel.side === 'both' ? sel.finger : (sel.finger === 'all' ? 'index' : sel.finger) + sel.side);
  const probe = () => (sel.finger === 'all' ? 'index' : sel.finger) + (sel.side === 'L' ? 'L' : 'R');
  const draw = () => {
    box.replaceChildren();
    head(part === 'body' ? 'Hands (fingers, fat: his body)' : part === 'looks' ? 'Hands (nails, polish: his looks)' : 'Hands (fingers, nails, polish, fat)');
    const anat = part !== 'looks', style = part !== 'body';
    // (the finger picked: the anatomy's sliders, and where the polish goes on that finger)
    row('Finger', select(part === 'looks' ? 'nailFinger' : 'handFinger', [['all', 'All'], ...FINGERS.map((f) => [f, f[0].toUpperCase() + f.slice(1)])], sel.finger, (v) => ((sel.finger = v), draw())));
    row('Hand', select(part === 'looks' ? 'nailSide' : 'handSide', [['both', 'Both (mirrored)'], ['L', 'Left'], ['R', 'Right']], sel.side, (v) => ((sel.side = v), draw())));
    const F = fingerOf(H, probe());
    if (anat) fingersUI(F);
    if (style) nailsUI();
    if (anat) fatUI();
    else resetUI();
  };
  const fingersUI = (F) => {
    const setF = (k, v) => {
      H.fingers ??= {};
      H.fingers[fkey()] = { ...(H.fingers[fkey()] ?? {}), [k]: v };
      apply();
    };
    const [len, lo] = range('handLen', HAND_RULES.len.min, HAND_RULES.len.max, 0.01, F.len, (v, out) => ((out.textContent = `×${v.toFixed(2)}`), setF('len', v)));
    lo.textContent = `×${F.len.toFixed(2)}`;
    row('Length', len, lo);
    const [th, to] = range('handThick', HAND_RULES.thick.min, HAND_RULES.thick.max, 0.01, F.thick, (v, out) => ((out.textContent = `×${v.toFixed(2)}`), setF('thick', v)));
    to.textContent = `×${F.thick.toFixed(2)}`;
    row('Thickness', th, to);
  };
  const nailsUI = () => {
    head('Nails');
    const nl = H.nails?.len ?? 0;
    const [nlen, nlo] = range('nailLen', 0, HAND_RULES.nails.len.max * 1000, 0.5, nl * 1000, (v, out) => ((out.textContent = `${v.toFixed(1)} mm`), (H.nails = { ...(H.nails ?? {}), len: v / 1000 }), apply()));
    nlo.textContent = `${(nl * 1000).toFixed(1)} mm`;
    row('Length past the tip', nlen, nlo);
    row('Shape', select('nailShape', NAIL_SHAPES.map((k) => [k, k[0].toUpperCase() + k.slice(1)]), H.nails?.shape ?? HAND_RULES.nails.shape, (v) => ((H.nails = { ...(H.nails ?? {}), shape: v }), apply())));
    // the polish: where (all, a hand, the finger above), its colour and gloss
    head('Polish');
    const tgt = select('polishTarget', [['all', 'All nails'], ['L', 'Left hand'], ['R', 'Right hand'], ['finger', 'The finger above']], sel.target ?? 'all', (v) => ((sel.target = v), draw()));
    row('On', tgt);
    const where = () => (sel.target === 'L' || sel.target === 'R' ? sel.target : sel.target === 'finger' ? fkey() : null);
    const cur = (where() ? H.polish?.nails?.[where()] : H.polish?.colour ? H.polish : null) ?? polishOf(H, probe());
    const colour = document.createElement('input');
    colour.type = 'color';
    colour.value = cur && cur !== 'none' ? cur.colour : HAND_RULES.polish.colours[0];
    colour.dataset.id = 'polishColour';
    const [gl, glo] = range('polishGloss', 0, 1, 0.05, cur && cur !== 'none' ? cur.gloss : HAND_RULES.polish.gloss, (v, out) => ((out.textContent = v.toFixed(2)), put()));
    glo.textContent = (+gl.value).toFixed(2);
    const put = (bare = false) => {
      const p = bare ? 'none' : { colour: colour.value, gloss: +gl.value };
      const w = where();
      if (!w) {
        const keep = H.polish?.nails;
        H.polish = bare ? (keep ? { nails: keep } : undefined) : { ...p, ...(keep ? { nails: keep } : {}) };
      } else H.polish = { ...(H.polish ?? {}), nails: { ...(H.polish?.nails ?? {}), [w]: p } };
      apply();
    };
    colour.addEventListener('input', () => put());
    row('Colour', colour);
    row('Gloss', gl, glo);
    const pr = mk('div', 'row');
    const bare = mk('button', null, 'Bare');
    bare.type = 'button';
    bare.dataset.id = 'polishBare';
    bare.title = 'No polish there (the nail as it is)';
    bare.addEventListener('click', () => (put(true), draw()));
    pr.append(bare);
    box.append(pr);
  };
  const fatUI = () => {
    head('Fat');
    const own = Number.isFinite(H.fat);
    const [fat, fo] = range('handFat', HAND_RULES.fat.min, HAND_RULES.fat.max, 0.01, own ? H.fat : HAND_RULES.fat.neutral, (v, out) => ((out.textContent = v.toFixed(2)), (H.fat = v), apply()));
    fo.textContent = own ? (+fat.value).toFixed(2) : "body's";
    const fr = row('Lean … plump', fat, fo);
    fr.title = 'Lean: the knuckles\' bones, the tendons and the veins show; plump: fuller fingers and backs, dimples over the knuckles';
    const r2 = mk('div', 'row');
    const bf = mk('button', null, "↺ Body's fat");
    bf.type = 'button';
    bf.dataset.id = 'handFatBody';
    bf.addEventListener('click', () => (delete H.fat, apply(), draw()));
    const reset = mk('button', null, '↺ As sculpted');
    reset.type = 'button';
    reset.dataset.id = 'handsReset';
    reset.addEventListener('click', () => ((H = {}), apply(), draw()));
    r2.append(bf, reset);
    box.append(r2);
  };
  /** (the looks' part: its own reset, no fat) */
  const resetUI = () => {
    const r2 = mk('div', 'row');
    const reset = mk('button', null, '↺ Bare nails');
    reset.type = 'button';
    reset.dataset.id = 'nailsReset';
    reset.addEventListener('click', () => ((H = {}), apply(), draw()));
    r2.append(reset);
    box.append(r2);
  };
  const refresh = () => {
    const n = trim(o.get?.());
    H = n ? JSON.parse(JSON.stringify(n)) : {};
    draw();
  };
  refresh();
  return { refresh };
}
