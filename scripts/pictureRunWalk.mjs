/**
 * The editor's by-hand path walked by the script itself (FEAT-495, WP-GOWN2; the user, 2026-12-31: "when not fully
 * automatic, then let the script go through the screen steps itself and make pictures so I can verify it works in the
 * end"). A person-from-a-picture run that needs a hand step (it fell to an object, a step failed, or one asks for a hand
 * edit: its fix.json) is opened in 📦 Objects in the same headless browser and put right as a user would, through the
 * editor's own elements over the DevTools protocol (mouse clicks at their place on the screen, typed text, the file
 * chooser given the run's files): Import… › Open a picture run… (its step05-regions.glb, fix.json, state.json), Physics ›
 * Picture run, what it shows switched to a person, a garment set, its pieces shown, 🧍 Rig as a person, 💾 Save for the
 * script (the dev server's /__dev/picture-run). Each screen is a numbered picture in the run's folder (editor-01-open.png
 * …) with a caption bar, checked (the control it expects is there, the value took) with a PASS/FAIL line; the script then
 * carries on with --from (scripts/personFromPicture.mjs main).
 *
 *   walkPlan(fix, o)       the actions, derived from fix.json (pure: node-tested)
 *   walkEditor(plan, o)    done in a tab of the browser → { ok, screens: [{ n, id, file, kept, ok, checks }] } (FEAT-495,
 *                          WP-GOWN3: a screen pictured only when it changed from the last kept: o.readPng, PNG bytes → pixels)
 *   carryOnStep(fix)       the step the script carries on from (fix.then's --from)
 */
import fs from 'node:fs';
import path from 'node:path';
import { signature, changeOf, CHANGE_RULES } from '../src/objects/frameChange.js';

const q = (id) => `[data-id="${id}"]`;
const pad = (n) => String(n).padStart(2, '0');

/** The step the run carries on from after the walk (fix.then's --from; fix.step otherwise). */
export function carryOnStep(fix) {
  return /--from (\w+)/.exec(fix?.then ?? '')?.[1] ?? fix?.step ?? null;
}

/**
 * The walk's screens from fix.json. o: { dir (the run's folder), regionsFile (its regions' .glb there), url (the editor's
 * server), garment (a template id to set the first garment to: --walk-garment), length (its length), subject (what it
 * shows: 'person' when the run fell to an object), rig (🧍 Rig as a person: a --shell run, or the fix at the rig step) }.
 * → [{ id, caption, actions: [{ op: navigate | click | files | select | input | wait | waitText, … }], expect: [{ what,
 * sel, value?, text? }] }].
 */
export function walkPlan(fix, o = {}) {
  if (!fix) return [];
  const dir = o.dir ?? '.';
  const files = [o.regionsFile ?? 'step05-regions.glb', 'fix.json', 'state.json'].map((f) => path.resolve(dir, f));
  const step = fix.step;
  const subject = o.subject ?? (step === 'subject' ? 'person' : null);
  const garment = o.garment ?? null;
  const rig = o.rig ?? step === 'rig';
  const P = [];
  P.push({
    id: 'open',
    caption: '📦 Objects › Import… › Open a picture run… (its regions, fix.json, state.json)',
    actions: [
      { op: 'navigate', url: `${o.url}/?mode=objects` },
      { op: 'wait', sel: q('objTab-io'), ms: 120e3 },
      { op: 'click', sel: q('objTab-io') },
      { op: 'wait', sel: q('objIoImport') },
      { op: 'click', sel: q('objIoImport') },
      { op: 'wait', sel: q('objPictureRun') },
      { op: 'files', sel: `${q('objPictureRun')} + input[type=file]`, files },
      { op: 'waitText', sel: q('objStatus'), text: 'The run opened', ms: 60e3 },
    ],
    expect: [{ what: 'the run opened (its shell, a piece a region)', sel: q('objStatus'), text: 'The run opened' }],
  });
  P.push({
    id: 'picture-run',
    caption: `Physics › Picture run: stopped at ${step}: ${fix.what ?? ''}`.slice(0, 140),
    actions: [{ op: 'click', sel: q('objTab-physics') }, { op: 'wait', sel: q('objRunSave') }],
    expect: [{ what: 'the Picture run section', sel: q('objRunSave') }, { what: 'what it shows, height', sel: q('objRunSubject') }],
  });
  if (subject)
    P.push({
      id: 'subject',
      caption: `Picture run › What it shows: ${subject}`,
      actions: [{ op: 'select', sel: q('objRunSubject'), value: subject }],
      expect: [{ what: `what it shows: ${subject}`, sel: q('objRunSubject'), value: subject }],
    });
  P.push({
    id: 'pieces',
    caption: 'Its pieces: a region each (skin, hair, each garment, shoes): paint, split, merge or rename them here',
    actions: [{ op: 'click', sel: q('objTab-materials') }, { op: 'wait', sel: q('objTab-materials') }],
    expect: [{ what: 'the Materials section (its regions)', sel: q('objTab-materials') }],
  });
  if (garment) {
    const acts = [{ op: 'click', sel: q('objTab-physics') }, { op: 'wait', sel: q('objRunSave') }, { op: 'clickIfNone', sel: q('objRunGarmentKind'), then: q('objRunGarmentAdd') }, { op: 'wait', sel: q('objRunGarmentKind') }, { op: 'select', sel: q('objRunGarmentKind'), value: garment }];
    const exp = [{ what: `the first garment a ${garment}`, sel: q('objRunGarmentKind'), value: garment }];
    if (o.length) acts.push({ op: 'select', sel: q('objRunGarmentLength'), value: o.length }), exp.push({ what: `to the ${o.length}`, sel: q('objRunGarmentLength'), value: o.length });
    P.push({ id: 'garment', caption: `Picture run › Garments: ${garment}${o.length ? ` to the ${o.length}` : ''}`, actions: acts, expect: exp });
  }
  if (rig)
    P.push({
      id: 'rig',
      caption: '🧍 Rig as a person: the skeleton fitted to the shell (its joints moved in the 🦴 Rig if wanted)',
      actions: [{ op: 'click', sel: q('objTab-physics') }, { op: 'wait', sel: q('objRigPerson') }, { op: 'click', sel: q('objRigPerson') }, { op: 'waitText', sel: q('objStatus'), text: /rig|skeleton|joints/i, ms: 120e3 }],
      expect: [{ what: 'rigged as a person', sel: q('objStatus'), text: /rig|skeleton|joints/i }],
    });
  P.push({
    id: 'save',
    caption: '💾 Save for the script: edits/edited.glb and edits/edits.json into the run (the dev server)',
    actions: [{ op: 'click', sel: q('objTab-physics') }, { op: 'wait', sel: q('objRunSave') }, { op: 'click', sel: q('objRunSave') }, { op: 'waitText', sel: q('objStatus'), text: /Saved into the run|Downloaded/, ms: 60e3 }],
    expect: [{ what: 'saved into the run\'s edits/ (needs the dev server: serve.mjs --dev-save, or npm run dev)', sel: q('objStatus'), text: 'Saved into the run' }],
    files: ['edits/edits.json', 'edits/edited.glb'],
  });
  return P;
}

/** A page's JavaScript for an element's middle on the screen and whether it is shown → { x, y, shown } | null. */
const boxOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: r.width > 0 && r.height > 0 }; })()`;
const valueOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? ('value' in e ? String(e.value) : e.textContent) : null; })()`;
const textOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent : null; })()`;
const matches = (t, want) => (t == null ? false : want instanceof RegExp ? want.test(t) : String(t).includes(want));

/**
 * The walk done in a new tab of the browser (B: objectThumbs.mjs startBrowser's; T: objectThumbs.mjs). Clicks are the
 * mouse's at the element's place, a select's choice by the keyboard's arrows on it, a file chooser given the files.
 * o: { dir, log, caption (a bar on each picture: true) }. → { ok, screens }.
 */
export async function walkEditor(plan, { B, T, dir, log = () => {}, stepMs = 15e3, readPng = null, change = CHANGE_RULES } = {}) {
  const tab = await T.openTab(B.base, log);
  // (the tab's send answers the protocol's whole message, { id, result } or { id, error }: its result taken here, an error
  // thrown; WP-SCRIPTRUN1: the file chooser's DOM.getDocument and the screenshots read the message itself before)
  const send = async (method, params) => {
    const m = await tab.send(method, params);
    if (m?.error) throw new Error(`${method}: ${m.error.message ?? JSON.stringify(m.error)}`);
    return m?.result ?? {};
  };
  await send('Page.enable').catch(() => {});
  await send('DOM.enable').catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }).catch(() => {});
  const ev = (expr, ms = stepMs) => tab.evaluate(expr, ms);
  const waitFor = async (fn, ms) => {
    const t0 = Date.now();
    for (;;) {
      const v = await fn().catch(() => null);
      if (v) return v;
      if (Date.now() - t0 > ms) return null;
      await T.sleep(250);
    }
  };
  const click = async (sel) => {
    const b = await waitFor(() => ev(boxOf(sel)).then((r) => (r?.shown ? r : null)), stepMs);
    if (!b) throw new Error(`no ${sel} to click`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 });
  };
  const screens = [];
  let ok = true, lastSig = null, lastFile = null;
  // (FEAT-495, WP-GOWN3: a screen pictured only when it changed from the last one kept (objects/frameChange.js), its caption
  // bar left out of the comparison; one that did not is checked all the same and says which picture it looks like)
  const sigOf = (b64) => {
    try {
      return readPng ? signature(readPng(Buffer.from(b64, 'base64')), change) : null;
    } catch {
      return null;
    }
  };
  for (let k = 0; k < plan.length; k++) {
    const S = plan[k];
    const checks = [];
    try {
      for (const a of S.actions) {
        if (a.op === 'navigate') await tab.navigate(a.url);
        else if (a.op === 'wait') {
          if (!(await waitFor(() => ev(boxOf(a.sel)), a.ms ?? stepMs))) throw new Error(`${a.sel} did not show`);
        } else if (a.op === 'waitText') await waitFor(() => ev(textOf(a.sel)).then((t) => matches(t, a.text)), a.ms ?? stepMs);
        else if (a.op === 'click') await click(a.sel);
        else if (a.op === 'clickIfNone') {
          if (!(await ev(boxOf(a.sel)))) await click(a.then);
        } else if (a.op === 'files') {
          // (the file chooser: the hidden input the button opens, given the run's files, as the browser's own dialog would)
          const { root } = await send('DOM.getDocument', { depth: -1, pierce: true });
          const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: a.sel });
          if (!nodeId) throw new Error(`no ${a.sel}`);
          await send('DOM.setFileInputFiles', { nodeId, files: a.files.filter((f) => fs.existsSync(f)) });
        } else if (a.op === 'select') {
          // (a select chosen from the keyboard: focused by a click, its option reached by the arrows, Enter)
          await click(a.sel);
          const at = await ev(`(() => { const s = document.querySelector(${JSON.stringify(a.sel)}); return s ? [s.selectedIndex, [...s.options].findIndex((o) => o.value === ${JSON.stringify(a.value)})] : null; })()`);
          if (!at || at[1] < 0) throw new Error(`${a.sel} has no ${a.value}`);
          const key = at[1] > at[0] ? 'ArrowDown' : 'ArrowUp';
          for (let i = 0; i < Math.abs(at[1] - at[0]); i++) for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: key === 'ArrowDown' ? 40 : 38 });
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
          await T.sleep(300);
        } else if (a.op === 'input') {
          await click(a.sel);
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
          await send('Input.insertText', { text: String(a.value) });
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        }
      }
    } catch (e) {
      checks.push({ name: 'its actions done', ok: false, value: e.message, want: 'done' });
    }
    for (const x of S.expect) {
      const v = x.value != null ? await ev(valueOf(x.sel)).catch(() => null) : x.text != null ? await ev(textOf(x.sel)).catch(() => null) : await ev(boxOf(x.sel)).catch(() => null);
      const pass = x.value != null ? v === x.value : x.text != null ? matches(v, x.text) : !!v;
      checks.push({ name: x.what, ok: pass, value: typeof v === 'object' ? (v ? 'shown' : 'not there') : String(v ?? 'not there').slice(0, 120), want: x.value ?? String(x.text ?? 'shown') });
    }
    for (const f of S.files ?? []) checks.push({ name: `${f} written`, ok: fs.existsSync(path.join(dir, f)), value: fs.existsSync(path.join(dir, f)) ? 'yes' : 'no', want: 'in the run\'s folder' });
    // the screen with its caption bar (an overlay of the page, taken off after the picture)
    const file = `editor-${pad(k + 1)}-${S.id}.png`;
    const cap = `${pad(k + 1)} ${S.caption}`;
    let kept = true;
    try {
      const raw = sigOf((await send('Page.captureScreenshot', { format: 'png' })).data);
      if (raw && lastSig && changeOf(lastSig, raw, change).share < change.keep) kept = false;
      else if (raw) lastSig = raw;
    } catch {
      /* (pictured as before) */
    }
    if (kept) await ev(`(() => { const d = document.createElement('div'); d.id = '__walkCaption'; d.textContent = ${JSON.stringify(cap)}; Object.assign(d.style, { position: 'fixed', left: 0, right: 0, bottom: 0, padding: '10px 16px', font: '600 18px system-ui, sans-serif', color: '#fff', background: 'rgba(20,24,32,.88)', zIndex: 2147483647 }); document.body.append(d); return true; })()`).catch(() => {});
    if (kept)
      try {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, file), Buffer.from(shot.data, 'base64'));
        lastFile = file;
      } catch (e) {
        checks.push({ name: 'its picture', ok: false, value: e.message, want: 'a PNG' });
      }
    else fs.rmSync(path.join(dir, file), { force: true });
    await ev(`(document.getElementById('__walkCaption')?.remove(), true)`).catch(() => {});
    const sOk = checks.every((c) => c.ok);
    ok &&= sOk;
    screens.push({ n: k + 1, id: S.id, caption: S.caption, file: kept ? file : lastFile, kept, ok: sOk, checks });
    log(`${sOk ? 'PASS' : 'FAIL'} E${pad(k + 1)} ${S.id.padEnd(11)} ${S.caption}${kept ? '' : ` (the screen as ${lastFile}: not pictured again)`}`);
    for (const c of checks) if (!c.ok) log(`       ✗ ${c.name}: ${c.value} (wanted ${c.want})`);
  }
  try {
    tab.close();
  } catch {
    /* (gone) */
  }
  return { ok, screens };
}
