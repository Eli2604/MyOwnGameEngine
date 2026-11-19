/**
 * A very small DOM for the UI tests in node (no jsdom here): elements with children, attributes,
 * classes, dataset, text, click listeners and simple selectors ('.cls', 'tag', '[data-x="y"]',
 * '[attr]', combined without spaces). Enough for ui/overlay.js, editor/skillTree.js,
 * editor/animations.js and rig/agentPanel.js. installFakeDom() sets globalThis.document, window and
 * Option (once) and returns the document.
 */
class Node {
  constructor(tag, ns = null) {
    this.tagName = String(tag).toUpperCase();
    this.ns = ns;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this._text = '';
    this.className = '';
  }
  get isConnected() {
    let n = this;
    while (n.parentNode) n = n.parentNode;
    return n === globalThis.document?.documentElement;
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v);
  }
  get classList() {
    const me = this;
    const list = () => me.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => list().includes(c),
      add: (c) => (me.className = [...new Set([...list(), c])].join(' ')),
      remove: (c) => (me.className = list().filter((x) => x !== c).join(' ')),
      toggle: (c, on) => ((on ?? !list().includes(c)) ? this.classList.add(c) : this.classList.remove(c)),
    };
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k) {
    return k === 'class' ? this.className : (this.attrs[k] ?? null);
  }
  append(...xs) {
    for (let x of xs) {
      if (x == null) continue;
      if (typeof x === 'string') {
        const t = new Node('#text');
        t._text = x;
        x = t;
      }
      x.parentNode?.removeChild(x);
      x.parentNode = this;
      this.children.push(x);
    }
  }
  appendChild(x) {
    this.append(x);
    return x;
  }
  add(opt) {
    this.append(opt);
    if (opt.selected) this.value = opt.value;
  }
  removeChild(x) {
    this.children = this.children.filter((c) => c !== x);
    x.parentNode = null;
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  replaceChildren(...xs) {
    for (const c of this.children) c.parentNode = null;
    this.children = [];
    this._text = '';
    this.append(...xs);
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  removeEventListener(type, fn) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn);
  }
  dispatch(type, ev = {}) {
    const e = { target: this, stopPropagation() {}, preventDefault() {}, ...ev };
    for (const fn of this.listeners[type] ?? []) fn(e);
  }
  click() {
    if (this.disabled) return;
    this.dispatch('click');
    this.onclick?.({ target: this });
  }
  getBoundingClientRect() {
    return { left: 16, top: 16, right: 776, bottom: 1064, width: 760, height: 1048 };
  }
  matches(sel) {
    for (const part of sel.match(/(\.[\w-]+|\[[^\]]+\]|^[\w-]+)/g) ?? []) {
      if (part[0] === '.') {
        if (!this.className.split(/\s+/).includes(part.slice(1))) return false;
      } else if (part[0] === '[') {
        const m = /^\[([\w-]+)(?:="?([^"\]]*)"?)?\]$/.exec(part);
        const k = m[1];
        const v = k.startsWith('data-') ? this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] : this.attrs[k];
        if (v === undefined || (m[2] !== undefined && String(v) !== m[2])) return false;
      } else if (this.tagName !== part.toUpperCase()) return false;
    }
    return true;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (c.tagName !== '#TEXT' && c.matches(sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

export function installFakeDom() {
  if (globalThis.document?.fake) return globalThis.document;
  const root = new Node('html');
  const head = new Node('head');
  const body = new Node('body');
  root.append(head, body);
  const doc = {
    fake: true,
    documentElement: root,
    head,
    body,
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t, ns),
    getElementById: (id) => root.querySelectorAll('*').find?.((n) => n.id === id) ?? walkId(root, id),
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => root.querySelectorAll(s),
    activeElement: null,
  };
  const walkId = (n, id) => {
    for (const c of n.children) {
      if (c.id === id) return c;
      const r = walkId(c, id);
      if (r) return r;
    }
    return null;
  };
  doc.getElementById = (id) => walkId(root, id);
  globalThis.document = doc;
  const winL = {};
  globalThis.window ??= {};
  globalThis.window.addEventListener ??= (t, f) => (winL[t] ??= []).push(f);
  globalThis.window.removeEventListener ??= (t, f) => (winL[t] = (winL[t] ?? []).filter((x) => x !== f));
  globalThis.Option ??= function Option(text, value, _d, selected) {
    const o = new Node('option');
    o.textContent = text;
    o.value = value;
    o.selected = !!selected;
    return o;
  };
  globalThis.alert ??= () => {};
  return doc;
}
