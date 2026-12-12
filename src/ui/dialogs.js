/**
 * The editor's own small dialogs and its one place for messages (in place of the browser's prompt,
 * confirm and alert, and of each module's own toast): the same look everywhere, never blocking the page.
 *
 *   await askText('Rename the agent to:', name)        → the text, or null (cancelled)
 *   await askConfirm('Delete "X"?', { ok: 'Delete' }) → true | false
 *   notify('Saved.')  notify('Could not save: …', { error: true })   (a message for a few seconds;
 *     the same key replaces the one before: notify(m, { key: 'rig' }))
 *
 * Without a page (the tests in Node) they fall back on globalThis.prompt / confirm / alert when there
 * are some (a test may stub them), else: null, true, nothing.
 */
const hasDom = () => typeof document !== 'undefined' && !!document.body;

let styled = false;
function style() {
  if (styled || !hasDom()) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = `
.uiDlgBack{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center}
.uiDlg{min-width:320px;max-width:min(520px,92vw);background:#1f2228;color:#e8e8ea;border:1px solid #3a3f48;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.5);padding:16px 18px;font:14px system-ui,sans-serif}
.uiDlg p{margin:0 0 12px;white-space:pre-wrap;line-height:1.4}
.uiDlg input{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:6px;border:1px solid #4a505c;background:#14161a;color:inherit;font:inherit;margin-bottom:12px}
.uiDlg .row{display:flex;justify-content:flex-end;gap:8px}
.uiDlg button{padding:6px 14px;border-radius:6px;border:1px solid #4a505c;background:#2b2f37;color:inherit;font:inherit;cursor:pointer}
.uiDlg button.ok{background:#2f6fd1;border-color:#2f6fd1;color:#fff}
.uiDlg button.ok.danger{background:#c23b3b;border-color:#c23b3b}
.uiToasts{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:1001;display:flex;flex-direction:column-reverse;align-items:center;gap:6px;pointer-events:none}
.uiToast{background:rgba(18,18,22,.92);color:#eee;padding:9px 15px;border-radius:8px;font:14px system-ui,sans-serif;max-width:min(640px,90vw);box-shadow:0 4px 18px rgba(0,0,0,.35);transition:opacity .25s}
.uiToast.error{background:rgba(120,24,24,.95)}
`;
  document.head.append(s);
}

/** A small dialog: its message, a field (text: its value) or none, OK / Cancel. → the value | true, or null. */
function dialog(message, { text = null, ok = 'OK', cancel = 'Cancel', danger = false } = {}) {
  style();
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'uiDlgBack';
    const box = document.createElement('div');
    box.className = 'uiDlg';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const p = document.createElement('p');
    p.textContent = message;
    box.append(p);
    let field = null;
    if (text != null) {
      field = document.createElement('input');
      field.type = 'text';
      field.value = text;
      field.setAttribute('aria-label', message);
      box.append(field);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const no = document.createElement('button');
    no.type = 'button';
    no.textContent = cancel;
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'ok' + (danger ? ' danger' : '');
    yes.textContent = ok;
    if (cancel) row.append(no);
    row.append(yes);
    box.append(row);
    back.append(box);
    const prev = document.activeElement;
    const done = (v) => {
      back.remove();
      document.removeEventListener('keydown', key, true);
      prev?.focus?.();
      resolve(v);
    };
    const key = (e) => {
      if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), done(null));
      else if (e.key === 'Enter') (e.preventDefault(), e.stopPropagation(), done(field ? field.value : true));
      else e.stopPropagation(); // (typing in it is not the editor's shortcuts)
    };
    no.onclick = () => done(null);
    yes.onclick = () => done(field ? field.value : true);
    back.addEventListener('pointerdown', (e) => e.target === back && done(null));
    document.addEventListener('keydown', key, true);
    document.body.append(back);
    (field ?? yes).focus();
    field?.select();
  });
}

/** A line of text asked for (value: what it starts as). → the text, or null when cancelled. */
export async function askText(message, value = '') {
  if (!hasDom()) return typeof globalThis.prompt === 'function' ? globalThis.prompt(message, value) : null;
  return dialog(message, { text: String(value ?? '') });
}

/** Yes or no. o.ok: the yes button's word ('Delete'…); o.danger: it is red. → true | false. */
export async function askConfirm(message, o = {}) {
  if (!hasDom()) return typeof globalThis.confirm === 'function' ? !!globalThis.confirm(message) : true;
  return (await dialog(message, { ok: o.ok ?? 'OK', danger: !!o.danger })) === true;
}

/** A message to read, with only OK (a problem the user should see before going on). */
export async function tell(message) {
  if (!hasDom()) return void globalThis.alert?.(message);
  await dialog(message, { cancel: null });
}

const shown = new Map();
/** A message for a few seconds, in the one place (bottom middle). o: { error, ms, key (the same key: replaced) }. */
export function notify(message, o = {}) {
  if (!hasDom()) {
    if (o.error) globalThis.alert?.(message);
    return;
  }
  style();
  let host = document.querySelector('.uiToasts');
  if (!host) {
    host = document.createElement('div');
    host.className = 'uiToasts';
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  let d = o.key ? shown.get(o.key) : null;
  if (!d || !d.isConnected) {
    d = document.createElement('div');
    host.append(d);
    if (o.key) shown.set(o.key, d);
  }
  d.className = 'uiToast' + (o.error ? ' error' : '');
  d.textContent = message;
  d.style.opacity = '1';
  clearTimeout(d.h);
  d.h = setTimeout(() => {
    d.style.opacity = '0';
    setTimeout(() => d.style.opacity === '0' && d.remove(), 300);
  }, o.ms ?? (o.error ? 6000 : 3500));
}

/** A problem reported (notify, as an error). */
export const fail = (message) => notify(String(message), { error: true });
