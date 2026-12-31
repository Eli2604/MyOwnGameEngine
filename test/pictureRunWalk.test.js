// The editor's by-hand path walked by the script (FEAT-495, WP-GOWN2: scripts/pictureRunWalk.mjs): the screens and their
// actions derived from a run's fix.json, each on the editor's own elements (data-id), checked; node only (the walk itself
// needs the browser: the lead runs it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { walkPlan, carryOnStep } from '../scripts/pictureRunWalk.mjs';
import { parseArgs } from '../scripts/personFromPicture.mjs';
import * as PR from '../src/objects/pictureRun.js';

const PANEL = fs.readFileSync(path.resolve(import.meta.dirname, '../src/objects/panel.js'), 'utf8');

test('a run that fell to an object: opened, what it shows switched to a person, a gown set, rigged, saved; carried on from the subject step', () => {
  const fix = PR.fixAdvice({ id: 'subject', title: 'What the picture shows', checks: [] }, { dir: 'runs/a', regions: 'step05-regions.glb', shell: true });
  assert.match(fix.where, /What the picture shows/);
  assert.equal(carryOnStep(fix), 'subject');
  const P = walkPlan(fix, { dir: 'runs/a', url: 'http://127.0.0.1:5173', garment: 'gown', length: 'floor', rig: true });
  assert.deepEqual(P.map((s) => s.id), ['open', 'picture-run', 'subject', 'pieces', 'garment', 'rig', 'save']);
  const open = P[0].actions;
  assert.equal(open[0].url, 'http://127.0.0.1:5173/?mode=objects');
  const files = open.find((a) => a.op === 'files');
  assert.deepEqual(files.files.map((f) => path.basename(f)), ['step05-regions.glb', 'fix.json', 'state.json']);
  assert.ok(files.files.every((f) => path.isAbsolute(f)));
  assert.deepEqual(P[2].actions[0], { op: 'select', sel: '[data-id="objRunSubject"]', value: 'person' });
  assert.ok(P[4].expect.some((x) => x.value === 'gown') && P[4].expect.some((x) => x.value === 'floor'));
  assert.deepEqual(P.at(-1).files, ['edits/edits.json', 'edits/edited.glb']);
  // every control the walk clicks or reads is one of the editor's own (its data-id in objects/panel.js)
  const ids = new Set(P.flatMap((s) => [...s.actions, ...s.expect]).flatMap((a) => [a.sel, a.then]).filter(Boolean).map((s) => /data-id="([^"]+)"/.exec(s)?.[1]));
  for (const id of ids) {
    const base = id.replace(/^objTab-.*/, 'objTab-');
    assert.ok(base === 'objTab-' ? PANEL.includes('`objTab-${k}`') : PANEL.includes(`'${id}'`), `${id} in objects/panel.js`);
  }
  // the gown's options among the Picture run's kinds and lengths
  assert.ok(PR.GARMENT_TEMPLATES.gown && PR.LENGTHS.includes('floor'));
});

test('a failed dress step: no subject switch, no rig unless asked; a run that passed walks only when asked', () => {
  const fix = PR.fixAdvice({ id: 'dress', title: 'Dressed', checks: [{ name: 'dressed', ok: false }] }, { dir: 'r', regions: 'step05-regions.glb' });
  const P = walkPlan(fix, { dir: 'r', url: 'http://x' });
  assert.deepEqual(P.map((s) => s.id), ['open', 'picture-run', 'pieces', 'save']);
  assert.equal(carryOnStep(fix), 'dress');
  assert.deepEqual(walkPlan(null, {}), []);
  const rigFix = PR.fixAdvice({ id: 'rig', title: 'Rigged', checks: [] }, { dir: 'r', regions: 'x.glb', shell: true });
  assert.ok(walkPlan(rigFix, { dir: 'r', url: 'http://x' }).some((s) => s.id === 'rig'));
  assert.equal(path.basename(walkPlan(rigFix, { dir: 'r', regionsFile: 'x.glb', url: 'u' })[0].actions.find((a) => a.op === 'files').files[0]), 'x.glb');
  assert.equal(parseArgs(['--mock', '--out', 'x']).walkEditor, 'auto');
  assert.equal(parseArgs(['--walk-editor', 'always', '--out', 'x']).walkEditor, 'always');
  assert.equal(parseArgs(['--no-walk-editor']).walkEditor, false);
  assert.equal(parseArgs(['--walk-garment', 'gown', '--walk-length', 'floor']).walkGarment, 'gown');
});
