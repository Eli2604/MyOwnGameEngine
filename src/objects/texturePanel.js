/**
 * The 📦 Objects' Textures & UV section (PLAN3 FZ; the DOM only, src/objects/panel.js mounts it): the ★
 * region's texture slots (base colour, normal, roughness, metalness, occlusion, emissive), each a
 * thumbnail with Replace… and ✕, its tint, tiling and offset; the object's uv: unwrapped (objects/uv.js)
 * and its islands shown over the ★ region's base colour (or a checker) in a small uv editor: a click
 * picks an island, a drag moves it, the wheel scales it, ⟳ turns it a quarter; each change one step of
 * the undo.
 *
 *   drawTexturesUv(to, ctx)  ctx: { doc(), region(), applyMesh(m, what, label), changed(what), say(t), redraw(), edit, o }
 */
import { mk } from '../ui/dom.js';
import { unwrap, islands, moveIsland, UNWRAPS, uvStretch } from './uv.js';
import { isAnimFile, animMimeOf, ANIM_ACCEPT } from './animTexture.js';

export const TEX_SLOTS = { map: 'Base colour', normal: 'Normal', rough: 'Roughness', metal: 'Metalness', ao: 'Occlusion', emissive: 'Emissive' };
const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp';
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

/** A region's map in a slot (map: its base colour, the rest in its maps). */
export const slotOf = (r, k) => (k === 'map' ? r.map ?? null : r.maps?.[k] ?? null);
/** A region with a map put in a slot (null: taken out). → the region changed in place. */
export function setSlot(r, k, T) {
  if (k === 'map') {
    if (T) r.map = T;
    else delete r.map;
  } else {
    r.maps = { ...(r.maps ?? {}) };
    if (T) r.maps[k] = T;
    else delete r.maps[k];
    if (!Object.keys(r.maps).length) delete r.maps;
  }
  return r;
}
/** An image file as a map: { name, mime, data }. */
export async function imageMap(file) {
  const data = new Uint8Array(await (file.arrayBuffer ? file.arrayBuffer() : file.data));
  const e = String(file.name).split('.').pop().toLowerCase();
  return { name: file.name, mime: MIME[e] ?? 'image/png', data };
}
/** A movie or a GIF as a region's animated texture: { name, mime, data, loop, speed }. */
export async function animMap(file) {
  const data = new Uint8Array(await (file.arrayBuffer ? file.arrayBuffer() : file.data));
  return { name: String(file.name ?? 'anim.mp4').slice(0, 120), mime: animMimeOf(file.name, file.type) ?? 'video/mp4', data, loop: true, speed: 1 };
}

const urls = new WeakMap();
const urlOf = (T) => {
  if (!T?.data || typeof URL === 'undefined' || typeof Blob === 'undefined') return '';
  if (!urls.has(T.data)) urls.set(T.data, URL.createObjectURL(new Blob([T.data], { type: T.mime || 'image/png' })));
  return urls.get(T.data);
};
/** A blob URL of an animation's bytes (for its thumbnail video). */
const animUrlOf = (A) => urlOf({ data: A.data, mime: A.mime || 'video/mp4' });

export function drawTexturesUv(to, ctx) {
  const D = ctx.doc();
  const m = D.mesh;
  const k = ctx.region();
  const r = m.regions[k];
  const btn = (text, fn, title = '', id = '', cls = '') => {
    const b = mk('button', cls, text);
    b.type = 'button';
    if (title) b.title = title;
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const pick = (label, fn, id, title = '', accept = IMAGE_ACCEPT) => {
    const i = mk('input');
    i.type = 'file';
    i.accept = accept;
    i.hidden = true;
    i.addEventListener('change', () => {
      const f = i.files?.[0];
      i.value = '';
      if (f) fn(f);
    });
    const box = mk('span');
    box.append(btn(label, () => i.click(), title, id), i);
    return box;
  };
  const num = (value, step, onChange, id) => {
    const n = mk('input');
    n.type = 'number';
    n.step = step;
    n.value = value;
    n.dataset.id = id;
    n.addEventListener('change', () => onChange(+n.value || 0));
    return n;
  };
  /** A slot given a map (one step of the undo); the object unwrapped first when it has no uv. The base colour takes a movie or a GIF too. */
  async function put(slot, file) {
    const animated = !!file && slot === 'map' && isAnimFile(file);
    const T = file && !animated ? await imageMap(file) : null;
    const A = animated ? await animMap(file) : null;
    const apply = (R) => {
      setSlot(R, slot, T);
      if (slot === 'map') {
        if (A) R.anim = A;
        else delete R.anim;
      }
    };
    const name = (A ?? T)?.name;
    const what = TEX_SLOTS[slot].toLowerCase();
    if ((T || A) && !ctx.doc().mesh.uv) {
      const U = unwrap(ctx.doc().mesh, 'smart', { seams: ctx.edit.seams });
      apply(U.regions[k]);
      ctx.applyMesh(U, 'uv', `${r.name}: ${what} ${name}${A ? ' (animated)' : ''}; it had no uv: unwrapped (smart) first.`);
      return;
    }
    ctx.changed(() => apply(ctx.doc().mesh.regions[k]), name ? `${r.name}: ${what} ${name}${A ? ' (animated)' : ''}.` : `${r.name}: no ${what} map.`);
  }

  to.append(mk('div', 'lab', `Textures of ★ ${r.name}`));
  if (!m.uv) to.append(mk('p', 'hint', 'It has no uv yet: a texture given unwraps it first (smart), or unwrap it below.'));
  for (const [slot, label] of Object.entries(TEX_SLOTS)) {
    const T = slotOf(r, slot);
    // (the base colour may be an animated texture: a movie or a GIF playing on the region)
    const A = slot === 'map' ? r.anim ?? null : null;
    const row = mk('div', 'row obj-slot');
    row.dataset.slot = slot;
    if (A) {
      const v = mk('video');
      v.className = 'obj-tex';
      v.width = v.height = 34;
      v.muted = true;
      v.loop = A.loop !== false;
      v.autoplay = true;
      v.playsInline = true;
      v.dataset.id = `objTexAnim-${slot}`;
      v.src = animUrlOf(A);
      row.append(v);
    } else {
      const img = mk('img', 'obj-tex');
      img.alt = '';
      img.width = img.height = 34;
      if (T) img.src = urlOf(T);
      row.append(img);
    }
    row.append(mk('span', 'slot', label));
    row.append(pick(T || A ? 'Replace…' : 'Load…', (f) => put(slot, f), `objTex-${slot}`, slot === 'map' ? `${label}: an image (PNG, JPG, WebP) or a movie (MP4, WebM, MOV; also an animated GIF)` : `${label}: an image (PNG, JPG, WebP)`, slot === 'map' ? `${IMAGE_ACCEPT},${ANIM_ACCEPT}` : IMAGE_ACCEPT));
    if (T || A) row.append(btn('✕', () => put(slot, null), `Take the ${label.toLowerCase()} map off`, `objTexOff-${slot}`));
    if (T || A) row.append(mk('span', 'hint', (A ?? T).name ?? ''));
    to.append(row);
    // (a movie's or a GIF's playing: loop, speed)
    if (A) {
      const ar = mk('div', 'row obj-anim');
      const setAnim = (patch, text) => ctx.changed(() => {
        const R = ctx.doc().mesh.regions[k];
        R.anim = { ...R.anim, ...patch };
      }, text);
      const loop = mk('input');
      loop.type = 'checkbox';
      loop.checked = A.loop !== false;
      loop.dataset.id = 'objAnimLoop';
      loop.addEventListener('change', () => setAnim({ loop: loop.checked }, `${r.name}: its ${A.name} ${loop.checked ? 'loops' : 'plays once'}.`));
      const speed = num(A.speed ?? 1, 0.1, (v) => {
        const s = Math.max(0.05, Math.min(4, v || 1));
        setAnim({ speed: s }, `${r.name}: its ${A.name} at ${s}× speed.`);
      }, 'objAnimSpeed');
      ar.append(loop, mk('span', null, 'Loop'), mk('span', null, 'Speed ×'), speed);
      to.append(ar);
    }
    // (its own tiling, over the region's: PLAN3 GE)
    if (T || A) {
      const own = r.tex?.slots?.[slot];
      const tr2 = mk('div', 'row obj-slot-tile');
      const setOwn = (rep) =>
        ctx.changed(() => {
          const R = ctx.doc().mesh.regions[k];
          const t0 = R.tex ?? { tint: '#ffffff', repeat: [1, 1], offset: [0, 0] };
          const slots = { ...(t0.slots ?? {}) };
          if (rep) slots[slot] = { repeat: rep, offset: own?.offset ?? [0, 0] };
          else delete slots[slot];
          R.tex = { ...t0, slots };
          if (!Object.keys(slots).length) delete R.tex.slots;
        }, rep ? `${r.name}: its ${label.toLowerCase()} map tiled ${rep.join(' × ')} of its own.` : `${r.name}: its ${label.toLowerCase()} map tiled as the region.`);
      const cur = own?.repeat ?? r.tex?.repeat ?? [1, 1];
      tr2.append(mk('span', 'hint', 'its tiling'), num(cur[0], 0.1, (v) => setOwn([v || 1, cur[1]]), `objSlotRepU-${slot}`), num(cur[1], 0.1, (v) => setOwn([cur[0], v || 1]), `objSlotRepV-${slot}`));
      if (own) tr2.append(btn('↺', () => setOwn(null), 'Tiled as the region', `objSlotRepOff-${slot}`));
      to.append(tr2);
    }
  }
  const tex = r.tex ?? { tint: '#ffffff', repeat: [1, 1], offset: [0, 0] };
  const setTex = (patch, label) => ctx.changed(() => (ctx.doc().mesh.regions[k].tex = { ...tex, ...patch }), label);
  const tr = mk('div', 'row');
  const tint = mk('input');
  tint.type = 'color';
  tint.value = tex.tint ?? '#ffffff';
  tint.dataset.id = 'objTexTint';
  tint.addEventListener('change', () => setTex({ tint: tint.value }, `${r.name}: its maps tinted ${tint.value}.`));
  tr.append(mk('span', null, 'Tint'), tint, mk('span', null, 'Tiling'), num(tex.repeat[0], 0.1, (v) => setTex({ repeat: [v || 1, tex.repeat[1]] }), 'objTexRepU'), num(tex.repeat[1], 0.1, (v) => setTex({ repeat: [tex.repeat[0], v || 1] }), 'objTexRepV'));
  to.append(tr);
  const or = mk('div', 'row');
  or.append(mk('span', null, 'Offset'), num(tex.offset[0], 0.05, (v) => setTex({ offset: [v, tex.offset[1]] }), 'objTexOffU'), num(tex.offset[1], 0.05, (v) => setTex({ offset: [tex.offset[0], v] }), 'objTexOffV'));
  to.append(or);
  to.append(mk('p', 'hint', 'Kept in its .glb (each map embedded, its tint and tiling in the material’s extras), in the OBJ’s .mtl (norm, map_Pr, map_Pm, map_Ke, map_ao) and in its .object.json. An imported glTF’s, OBJ’s or FBX’s maps come in their slots. A movie or a GIF in the base colour plays on the object here and where it is placed in the world; its file is kept beside its .glb in the object’s files.'));

  // the uv
  to.append(mk('div', 'lab', 'UV'));
  const uw = mk('div', 'row');
  const sel = mk('select');
  sel.dataset.id = 'objUnwrapKind';
  for (const [v, l] of Object.entries(UNWRAPS)) sel.add(new Option(l, v, false, v === (ctx.uvKind ?? 'smart')));
  sel.addEventListener('change', () => (ctx.uvKind = sel.value));
  uw.append(sel, btn('Unwrap', () => {
    const kind = sel.value;
    const U = unwrap(ctx.doc().mesh, kind, { seams: ctx.edit.seams });
    ctx.applyMesh(U, 'uv', `Unwrapped (${UNWRAPS[kind].split(' (')[0].toLowerCase()}): ${islands(U).length} islands${ctx.edit.seams?.size ? `, parted at ${ctx.edit.seams.size} seams` : ''}.`);
  }, 'Its uv made anew (one step of the undo); the seams marked in Edit part the smart one’s charts', 'objUnwrap'));
  to.append(uw);
  if (m.uv) {
    const { islands: isl, stretch: st } = uvStats(m);
    to.append(mk('p', 'hint', `${isl.length} islands; stretch ${Number.isFinite(st) ? st.toFixed(2) : '–'} (0: none; View › UV checker shows it on the object).`));
    to.append(uvEditor(ctx, k));
  }
}

// (its islands and stretch, once a mesh: a model made from a photo has 100 000 faces and more)
const UV_STATS = new WeakMap();
function uvStats(m) {
  let s = UV_STATS.get(m);
  if (!s) UV_STATS.set(m, (s = { islands: islands(m), stretch: uvStretch(m) }));
  return s;
}

/** The uv editor: the islands over the ★ region's base colour (or a checker); pick, drag, wheel, turn. */
function uvEditor(ctx, k) {
  const S = 232;
  const box = mk('div', 'obj-uved');
  const c = mk('canvas');
  c.width = c.height = S;
  c.dataset.id = 'objUvEditor';
  c.title = 'A click picks an island; drag it, the wheel scales it';
  box.append(c);
  const tools = mk('div', 'row');
  // (what is picked kept across the panel drawn again: each change redraws it)
  const st = ctx.uv;
  st.list = null;
  st.drag = null;
  const g = c.getContext?.('2d');
  const m0 = () => ctx.doc().mesh;
  const I = () => (st.list ??= uvStats(m0()).islands);
  let img = null;
  const T = m0().regions[k]?.map;
  if (T?.data && typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    img = new Image();
    img.onload = () => draw();
    img.src = URL.createObjectURL(new Blob([T.data], { type: T.mime || 'image/png' }));
  }
  // the view: uv 0..1 (and the box of all) fitted
  const fit = () => {
    const m = m0();
    let lo = [0, 0], hi = [1, 1];
    for (let i = 0; i < m.uv.length; i += 2) (lo = [Math.min(lo[0], m.uv[i]), Math.min(lo[1], m.uv[i + 1])]), (hi = [Math.max(hi[0], m.uv[i]), Math.max(hi[1], m.uv[i + 1])]);
    const s = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 1.04;
    st.view = [lo[0] - s * 0.02, lo[1] - s * 0.02, s];
  };
  const toPx = (u, v) => [((u - st.view[0]) / st.view[2]) * S, S - ((v - st.view[1]) / st.view[2]) * S];
  const toUv = (x, y) => [st.view[0] + (x / S) * st.view[2], st.view[1] + ((S - y) / S) * st.view[2]];
  function draw(uvOver = null) {
    if (!g) return;
    const m = m0();
    const uv = uvOver ?? m.uv;
    g.fillStyle = '#1e2024';
    g.fillRect(0, 0, S, S);
    const [x0, y0] = toPx(0, 1), [x1, y1] = toPx(1, 0);
    if (img?.complete && img.naturalWidth) g.drawImage(img, x0, y0, x1 - x0, y1 - y0);
    else
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          g.fillStyle = (x + y) % 2 ? '#3a3d44' : '#2c2f35';
          g.fillRect(x0 + ((x1 - x0) * x) / 8, y0 + ((y1 - y0) * y) / 8, (x1 - x0) / 8 + 1, (y1 - y0) / 8 + 1);
        }
    g.strokeStyle = '#6a6f78';
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    const selSet = st.sel != null ? new Set(I()[st.sel].faces) : null;
    g.lineWidth = 1;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? '#ff9a4a' : 'rgba(230,235,240,.55)';
      g.beginPath();
      // (no arrays made per face: a photo's model has 100 000 and more)
      const [vx, vy, vs] = st.view;
      const sx = S / vs;
      const X = (i) => (uv[i * 2] - vx) * sx, Y = (i) => S - (uv[i * 2 + 1] - vy) * sx;
      const faces = pass ? (selSet ?? []) : null;
      const one = (t) => {
        const a = m.idx[t * 3], b = m.idx[t * 3 + 1], c = m.idx[t * 3 + 2];
        g.moveTo(X(a), Y(a));
        g.lineTo(X(b), Y(b));
        g.lineTo(X(c), Y(c));
        g.closePath();
      };
      if (pass) for (const t of faces) one(t);
      else for (let t = 0; t < m.idx.length / 3; t++) if (m.reg[t] === k && !selSet?.has(t)) one(t);
      g.stroke();
    }
  }
  const at = (e) => {
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S];
  };
  const hit = (u, v) => {
    const m = m0();
    const L = I();
    for (let i = 0; i < L.length; i++)
      for (const t of L[i].faces) {
        const p = [0, 1, 2].map((q) => [m.uv[m.idx[t * 3 + q] * 2], m.uv[m.idx[t * 3 + q] * 2 + 1]]);
        const s = (a, b) => (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]);
        const d = [s(p[0], p[1]), s(p[1], p[2]), s(p[2], p[0])];
        if ((d[0] >= 0 && d[1] >= 0 && d[2] >= 0) || (d[0] <= 0 && d[1] <= 0 && d[2] <= 0)) return i;
      }
    return null;
  };
  /** The island picked through M (2×3), as one step of the undo. */
  const commit = (M, label) => {
    if (st.sel == null) return;
    const faces = I()[st.sel].faces;
    const keep = st.sel;
    ctx.applyMesh(moveIsland(m0(), faces, M), 'uv', label);
    st.list = null;
    st.sel = keep;
  };
  const centre = () => {
    const b = I()[st.sel].box;
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  };
  c.addEventListener('pointerdown', (e) => {
    const [x, y] = at(e);
    st.sel = hit(...toUv(x, y));
    st.drag = st.sel != null ? { x, y, du: 0, dv: 0 } : null;
    c.setPointerCapture?.(e.pointerId);
    draw();
  });
  c.addEventListener('pointermove', (e) => {
    if (!st.drag) return;
    const [x, y] = at(e);
    st.drag.du = ((x - st.drag.x) / S) * st.view[2];
    st.drag.dv = (-(y - st.drag.y) / S) * st.view[2];
    draw(moveIsland(m0(), I()[st.sel].faces, [1, 0, 0, 1, st.drag.du, st.drag.dv]).uv);
  });
  c.addEventListener('pointerup', () => {
    const d = st.drag;
    st.drag = null;
    if (d && (d.du || d.dv)) commit([1, 0, 0, 1, d.du, d.dv], 'An island moved.');
  });
  c.addEventListener('wheel', (e) => {
    if (st.sel == null) return;
    e.preventDefault();
    const s = e.deltaY < 0 ? 1.05 : 1 / 1.05;
    const [cu, cv] = centre();
    commit([s, 0, 0, s, cu - s * cu, cv - s * cv], 'An island scaled.');
  });
  tools.append(
    btnOf('⟳ 90°', () => {
      if (st.sel == null) return ctx.say('Pick an island first (click it).');
      const [cu, cv] = centre();
      commit([0, 1, -1, 0, cu + cv, cv - cu], 'An island turned a quarter.');
    }, 'objUvTurn'),
    btnOf('Flip', () => {
      if (st.sel == null) return ctx.say('Pick an island first (click it).');
      const [cu] = centre();
      commit([-1, 0, 0, 1, 2 * cu, 0], 'An island flipped.');
    }, 'objUvFlip'),
    btnOf('Fit view', () => (fit(), draw()), 'objUvFit'),
  );
  box.append(tools);
  fit();
  // (after the panel is shown: a big mesh's faces take a moment to draw)
  (globalThis.requestAnimationFrame ?? ((f) => f()))(() => draw());
  return box;
}
function btnOf(text, fn, id) {
  const b = mk('button', '', text);
  b.type = 'button';
  b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
}
