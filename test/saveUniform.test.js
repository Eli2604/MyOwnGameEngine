// WP-SAVEUNIFORM (FEAT-273; the user's rule of 384/387 "make uniform", the lead's sorting of 748, 755, 762, 771, 772,
// 2026-12-30): saving works the same way everywhere. Every editor block that edits a rules or data file keeps its edits
// in the browser at once; 💾 Save to the project writes the file through the dev server (one shared helper,
// ui/projectSave.js, on files/rulesToProject.js); ⇩ Export is always there; nothing is downloaded by itself; without the
// dev server 💾 says to run npm run dev and Export still works. The Rig's rig files (its Tuning, layout, weights, events)
// saved the same way (POST /__dev/rules { rig, text }: scripts/devRules.mjs writeRigFile); the assistant's setFactions and
// setRigTuning have save: true as tuneHitMarks and defineEmotion do; designBody sets the head skin's stiffness (762).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installFakeDom } from './fakeDom.js';
import { SAVE_LABEL, EXPORT_LABEL, saveToProject, exportFile, saveTitle } from '../src/ui/projectSave.js';
import { saveRigFileToProject, saveRulesToProject, NO_DEV_SAVE, DEV_SAVE_HINT } from '../src/files/rulesToProject.js';
import { writeRigFile, RIGS_DIR } from '../scripts/devRules.mjs';
import { rigFile, rigFileText } from '../src/rig/rigFiles.js';

const src = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const fakeFetch = (status, body, posts = []) => async (url, o) => (posts.push([url, JSON.parse(o.body)]), { ok: status < 300, status, json: async () => body });

test('the shared helper: 💾 saved, kept (no dev server: run npm run dev) or failed (the server\'s reason); never a download', async () => {
  assert.equal(SAVE_LABEL, '💾 Save to the project');
  assert.equal(EXPORT_LABEL, '⇩ Export');
  assert.match(saveTitle('src/files/rules/x.json'), /src\/files\/rules\/x\.json.*npm run dev/);
  const ok = await saveToProject(async () => ({ written: ['src/files/rules/x.json'], n: 3 }), { file: 'src/files/rules/x.json', detail: (r) => `${r.n} changed` });
  assert.equal(ok.out, 'saved');
  assert.equal(ok.msg, 'Saved to the project: src/files/rules/x.json (3 changed).');
  // no dev server (none answered, a 404, a page in its place): said so, kept in this browser
  for (const fetch of [async () => { throw new Error('refused'); }, fakeFetch(404, {}), async () => ({ ok: true, status: 200, json: async () => { throw new Error('html'); } })]) {
    const R = await saveToProject(() => saveRulesToProject('x.json', 'k', 1, { fetch }), { file: 'src/files/rules/x.json' });
    assert.equal(R.out, 'kept');
    assert.match(R.msg, /^Kept in this browser, not in the project: .*npm run dev.*⇩ Export/);
  }
  const bad = await saveToProject(() => saveRulesToProject('x.json', 'k', 1, { fetch: fakeFetch(400, { error: 'k: a number' }) }), { file: 'x.json' });
  assert.equal(bad.out, 'failed');
  assert.match(bad.msg, /^Not saved: .*k: a number \(kept in this browser\)/);
  assert.match(DEV_SAVE_HINT, /npm run dev/);
  assert.equal(NO_DEV_SAVE, 'noDevSave');
});

test('⇩ Export: the file handed over, declined said, a failure said', async () => {
  const got = [];
  const R = await exportFile('{"a":1}\n', 'x.json', { save: async (t, n) => (got.push([t, n]), 'link'), dir: 'src/files/rules/' });
  assert.equal(R.out, 'exported');
  assert.equal(R.msg, 'x.json handed over: put it in src/files/rules/.');
  assert.deepEqual(got, [['{"a":1}\n', 'x.json']]);
  assert.equal((await exportFile('x', 'x.json', { save: async () => 'declined' })).out, 'declined');
  assert.equal((await exportFile('x', 'x.json', { save: async () => { throw new Error('too large'); } })).out, 'failed');
});

test('no block downloads by itself: the save paths call the dev server, only ⇩ Export hands a file over', () => {
  // (the wounds, the factions, the emotions: their 💾 through ui/projectSave.js, no saveFile in their save)
  for (const f of ['rig/woundTune.js', 'story/factionsPane.js', 'rig/emotionEditor.js', 'rig/rigWorkbenchPanel.js', 'rig/rigEventsPanel.js', 'rig/rigFileMenu.js']) {
    assert.match(src(f), /from '\.\.\/ui\/projectSave\.js'/, `${f}: the shared helper`);
  }
  assert.doesNotMatch(src('rig/woundTune.js'), /handed over instead|'downloaded'/);
  assert.doesNotMatch(src('story/factionsPane.js'), /handed over instead|'downloaded'/);
  // (the rig files: kept in this browser by default, downloaded only when asked)
  assert.match(src('rig/rigWorkbenchPanel.js'), /async saveToFile\(\{ download = false, project = false \} = \{\}\)/);
  assert.match(src('rig/rigWorkbenchPanel.js'), /async keepWeights\(\{ save = true, download = false, project = true \} = \{\}\)/);
  assert.match(src('rig/rigEventsPanel.js'), /async saveRigFile\(name = this\.fileOf\[this\.id\], \{ download = false, project = false \} = \{\}\)/);
  assert.match(src('objects/panel.js'), /function saveRigFile\(\{ download = false \} = \{\}\)/);
  assert.match(src('objects/panel.js'), /function makeRigGroup\(\{ download = false \} = \{\}\)/);
  // (the clips' ⇪ To the project: no download in its place)
  assert.doesNotMatch(src('rig/stage.js'), /saveFile\(new Blob\(\[json\], \{ type: 'application\/json' \}\), 'clips\.json'\)/);
});

test('the Rig\'s rig file: 💾 Save to the project kept here and written through the dev server; none: said so; ⇩ Export the only download', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const posts = [];
  const exported = [];
  const dock = document.createElement('div');
  document.body.append(dock);
  const P = mountRigWorkbenchPanel({ dock, storage: memStorage(), itemId: 'props/tea-cup', saveRigFile: async () => ({ written: ['public/examples/rigs/tea.rig.json'] }), save: async (t, n) => (exported.push(n), 'link') });
  assert.equal(P.fileOf().file, 'tea');
  // (kept only: no post, no download)
  const f0 = await P.saveToFile();
  assert.ok(f0.rigs, 'the file');
  assert.equal(exported.length, 0, 'no automatic download');
  assert.doesNotMatch(P.status, /project/);
  const f1 = await P.saveToFile({ project: true });
  assert.ok(f1.rigs);
  assert.match(P.status, /Saved to the project: public\/examples\/rigs\/tea\.rig\.json/);
  assert.equal(exported.length, 0);
  await P.saveToFile({ download: true });
  assert.deepEqual(exported, ['tea.rig.json'], '⇩ Export');
  assert.match(P.status, /tea\.rig\.json handed over: put it in public\/examples\/rigs\//);
  // (no dev server: said so, kept in this browser)
  const P2 = mountRigWorkbenchPanel({ dock, storage: memStorage(), itemId: 'props/tea-cup', saveRigFile: () => saveRigFileToProject('tea', 'x', { fetch: fakeFetch(404, {}, posts) }) });
  await P2.saveToFile({ project: true });
  assert.match(P2.status, /Kept in this browser, not in the project: .*npm run dev/);
  assert.deepEqual(posts.at(-1), ['/__dev/rules', { rig: 'tea', text: 'x' }]);
});

test('the dev server writes a rig file of the project whole (CRLF), refuses another name or a text that is no rig file', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'saveuniform-'));
  try {
    const dir = join(root, ...RIGS_DIR);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(join(dir, 'index.json'), JSON.stringify({ kind: 'fireSim.rigIndex', version: 1, files: ['tea'], items: {} }));
    fs.writeFileSync(join(dir, 'tea.rig.json'), '{}\r\n');
    const text = rigFileText(rigFile('tea'));
    const r = await writeRigFile(root, { rig: 'tea', text });
    assert.deepEqual(r, { written: ['public/examples/rigs/tea.rig.json'], rig: 'tea' });
    const disk = fs.readFileSync(join(dir, 'tea.rig.json'), 'utf8');
    assert.ok(disk.includes('\r\n'), 'CRLF on disk');
    assert.equal(disk.replace(/\r\n/g, '\n'), text, 'its text as sent');
    await assert.rejects(writeRigFile(root, { rig: 'dragon', text }), /one of the project's rig files \(tea\)/);
    await assert.rejects(writeRigFile(root, { rig: '../x', text }), /a rig file's name/);
    await assert.rejects(writeRigFile(root, { rig: 'tea', text: '{"kind":"other"}' }), /a rig file \(kind fireSim\.rigEvents/);
    assert.equal(fs.readFileSync(join(dir, 'tea.rig.json'), 'utf8').replace(/\r\n/g, '\n'), text, 'nothing written by a refusal');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the assistant\'s setRigTuning save: true: its rig file kept here and written through the dev server (none: notSaved)', async () => {
  const { rigTuningMethods, rigTuningPlans } = await import('../src/rig/rigTuningTools.js');
  const rows = rigTuningMethods.getRigTuning.call({ lib: {} }, { rig: 'props/tea-cup' }).rows;
  const row = rows.find((x) => typeof x.value === 'number');
  assert.ok(row, 'a number to set');
  const T = { lib: {}, live: true };
  const r = rigTuningPlans.setRigTuning.call({ o: { storage: memStorage() } }, { rig: 'props/tea-cup', key: row.key, value: row.value, save: true }, T);
  await r.afterApply();
  assert.equal(r.result.kept, 'this browser');
  assert.match(r.result.notSaved, /npm run dev/);
  // (not asked: nothing posted, nothing said of it)
  const r2 = rigTuningPlans.setRigTuning.call({ o: { storage: memStorage() } }, { rig: 'props/tea-cup', key: row.key, value: row.value }, { lib: {}, live: true });
  await r2.afterApply();
  assert.equal(r2.result.notSaved, undefined);
  assert.match(r2.summary, /save: true, or the Rig’s 💾 Save to the project/);
});

test('the tools\' tables: save on setFactions, setRigTuning, tuneHitMarks, defineEmotion; designBody\'s head skin stiffness', async () => {
  const { TOOLS } = await import('../src/editor/assistantTools.js');
  const props = (n) => TOOLS.find((t) => t.name === n)?.input?.properties ?? {};
  for (const n of ['setFactions', 'setRigTuning', 'tuneHitMarks', 'defineEmotion']) assert.equal(props(n).save?.type, 'boolean', `${n} save`);
  assert.equal(props('designBody').skin.properties.stiffness.type, 'number');
});
