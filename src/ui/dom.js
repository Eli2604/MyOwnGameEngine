/**
 * The panels' DOM helpers: one copy (PLAN3 EH; were `el()` in 8 editor files, `mk()` in 11 panels, a
 * props-style `el()` in 5 of the rig's, `slider()` in 9, each a little different).
 *
 *   el(tag, attrs, ...kids)   attributes: `class`, `style` (its css text), `html` (inner HTML), `on…`
 *                             (a listener), true (an empty attribute), false / null (left out), any other
 *                             set as an attribute; kids flattened, null and false left out, text as text
 *   h(tag, props, ...kids)    the element's own properties assigned (className, textContent, type, value…)
 *   mk(tag, cls, ...kids)     a class and its text (one string or number) or its children
 *   slider(label, o, on, { onStart })   a labelled range: o { value, min, max, step, show (its read-out),
 *                             id (the input's data-id), rowId (the row's), title, cls ('sl'), out ('output'), live (on(v, false) while it
 *                             is moved: default), commit (on(v, true) when let go) } → the label, with
 *                             .set(v) and .input
 */
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(typeof c === 'object' ? c : String(c));
  return e;
}

export function h(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

export function mk(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (kids.length === 1 && (typeof kids[0] === 'string' || typeof kids[0] === 'number')) e.textContent = kids[0];
  else for (const c of kids) if (c != null) e.append(c);
  return e;
}

export function slider(label, { value, min, max, step, show = (v) => String(v), id = '', rowId = '', title = '', cls = 'sl', out = 'output', live = true, commit = false }, on, { onStart = null } = {}) {
  const r = mk('label', cls);
  if (title) r.title = title;
  if (rowId) r.dataset.id = rowId;
  const i = document.createElement('input');
  i.type = 'range';
  i.min = min;
  i.max = max;
  i.step = step;
  i.value = value;
  if (id) i.dataset.id = id;
  const o = mk(out, null, show(+value));
  i.addEventListener('input', () => {
    onStart?.();
    o.textContent = show(+i.value);
    if (live) on(+i.value, false);
  });
  if (commit) i.addEventListener('change', () => on(+i.value, true));
  r.append(mk('span', null, label), i, o);
  r.set = (v) => {
    i.value = v;
    o.textContent = show(+v);
  };
  r.input = i;
  return r;
}
