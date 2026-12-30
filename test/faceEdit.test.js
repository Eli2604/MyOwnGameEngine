// WP-FACEEDIT (round 306, FEAT-374 and FEAT-375; the user's answers 384, 387: "make uniform", and 389: one side "has to be
// stated specifically to agent or enabled by user, the default is both sides").
//  - A strand edit saved from human.html lands where the Rig keeps it (the agent's looks.groom in the Rig's library,
//    ai/agentLooksSave.js) and reads back; the face's points moved with it (looks.face).
//  - A new emotion saved as the editor's other project saves are (the dev server's POST /__dev/rules writing
//    src/files/rules/faceEmotions.json, scripts/devRules.mjs; files/rulesToProject.js), and listed by name for crowds
//    and the assistant.
//  - The emotion editor: a drag moves both sides by default; One side only (the switch) moves the handle's own side.
//  - The assistant's defineEmotion: both sides unless side: 'left' | 'right'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
// (the strands panel drags itself by the document's mouse events: the fake document has none of its own)
doc.addEventListener ??= () => {};
doc.removeEventListener ??= () => {};
const FE = await import('../src/sim/faceEmotions.js');
const { LIFE, EXPRESSIONS, expressionOf } = await import('../src/operator/faceAnim.js');
const { emotionEditor } = await import('../src/rig/emotionEditor.js');
const { FACE_FIELDS } = await import('../src/sim/faceSculpt.js');
const { emotionMethods, EMOTION_TOOLS } = await import('../src/editor/assistantEmotions.js');
const { saveLooksToAgent, agentLooksOf, humanAgentNames } = await import('../src/ai/agentLooksSave.js');
const { loadLibrary } = await import('../src/ai/agents.js');
const { normalizeGroom } = await import('../src/sim/groom.js');
const { mountStrandPanel } = await import('../src/rig/strandEditTab.js');
const { saveEmotionsToProject, saveRulesToProject } = await import('../src/files/rulesToProject.js');
const { writeRules, formatRules, WRITABLE } = await import('../scripts/devRules.mjs');
const RULES_TEXT = readFileSync(new URL('../src/files/rules/faceEmotions.json', import.meta.url), 'utf8');
const FILE = JSON.parse(RULES_TEXT);
const SHIPPED = JSON.parse(readFileSync(new URL('../src/files/rules/faceLife.json', import.meta.url), 'utf8'));

/** A storage as the browser's. */
const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const EDITS = [{ at: [0.012, 0.118, -0.051], k: 1.5, w: 2, x: 'round' }];

/* ------------------------------------------------------------------ strand edits: one place, the agent */

test('a strand edit saved from the human page lands in the agent as the Rig keeps it, and reads back', () => {
  const S = memStore();
  const r = saveLooksToAgent('Lena', { groom: { v: 1, guides: EDITS }, face: { corners: 0.2 } }, { storage: S });
  assert.equal(r.name, 'Lena');
  assert.equal(r.created, true, 'a new person made');
  // (where the Rig reads it: the library's agent, his looks' groom: rig/sculptPanel.js looksOf().groom)
  const A = loadLibrary(S).find((a) => a.name === 'Lena');
  assert.ok(A && A.kind === 'human');
  assert.deepEqual(A.looks.groom.guides, normalizeGroom({ v: 1, guides: EDITS }, 'human').guides);
  assert.equal(A.looks.face.corners, 0.2);
  assert.deepEqual(agentLooksOf('Lena', S).groom.guides, A.looks.groom.guides, 'read back');
  assert.ok(humanAgentNames(S).includes('Lena'), 'listed as the Rig\'s picker lists people');
  // (saved again: the same agent, his other looks kept; undefined takes one away)
  const r2 = saveLooksToAgent('Lena', { groom: undefined }, { storage: S });
  assert.equal(r2.created, false);
  assert.equal(agentLooksOf('Lena', S).groom, undefined);
  assert.equal(agentLooksOf('Lena', S).face.corners, 0.2);
  assert.throws(() => saveLooksToAgent('Nobody', {}, { storage: S, create: false }), /No agent/);
  assert.equal(agentLooksOf('Nobody', S), null);
});

test('the human page\'s strands panel: 💾 Save to agent, 📂 From agent, every change then kept in him; no download-only save', () => {
  const S = memStore();
  const hair = { looks: { groom: { v: 1, guides: EDITS } }, set(L) { this.looks = L; }, setGuides() {} };
  const fig = { looks: { face: { chin: 0.1 } }, hair };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const P = mountStrandPanel({ fig, scene, camera, canvas: doc.createElement('canvas'), bar: doc.createElement('div'), looks: () => ({ face: fig.looks.face }), storage: S });
  for (const id of ['strandSave', 'strandLoad', 'strandAgent', 'strandAgentNew', 'strandExport', 'strandImport']) assert.ok(P.panel.querySelector(`[data-id="${id}"]`), id);
  assert.equal(P.save('Mira'), 'Mira');
  assert.equal(P.agent, 'Mira', 'bound');
  assert.deepEqual(agentLooksOf('Mira', S).groom.guides, normalizeGroom({ v: 1, guides: EDITS }, 'human').guides);
  assert.equal(agentLooksOf('Mira', S).face.chin, 0.1, 'his face with it');
  // (a change: kept at once)
  hair.looks = { groom: { v: 1, guides: [{ ...EDITS[0], k: 0.6 }] } };
  P.touch();
  assert.equal(agentLooksOf('Mira', S).groom.guides[0].k, 0.6);
  // (another page reads him back)
  const hair2 = { looks: {}, set(L) { this.looks = L; }, setGuides() {} };
  const fig2 = { looks: {}, hair: hair2 };
  let applied = null;
  const P2 = mountStrandPanel({ fig: fig2, scene, camera, canvas: doc.createElement('canvas'), bar: doc.createElement('div'), applyLooks: (L) => (applied = L), storage: S });
  assert.equal(P2.fromAgent('Mira'), true);
  assert.equal(P2.groom().guides[0].k, 0.6);
  assert.equal(applied.face.chin, 0.1);
  assert.equal(P2.fromAgent('Nobody'), false);
  // (the page's source: the agent passed, Move points saved with it)
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(html, /agent: qs\.get\('agent'\)/);
  assert.match(html, /lab\.strands\.touch\(\)/);
});

/* ------------------------------------------------------------------ emotions: into the project's file */

test('the dev server writes the emotions key of faceEmotions.json only, in the file\'s own layout', async () => {
  // (the file as it is: its layout written back unchanged)
  assert.equal(formatRules(FILE), RULES_TEXT.replace(/\r\n/g, '\n'));
  assert.deepEqual(Object.keys(WRITABLE), ['faceEmotions.json', 'hitMarks.json', 'factions.json']); // (WP-WOUNDSAVE: the wounds' numbers, the factions)
  assert.deepEqual(Object.keys(WRITABLE['faceEmotions.json']), ['emotions']);
  const root = mkdtempSync(join(tmpdir(), 'faceedit-'));
  try {
    mkdirSync(join(root, 'src', 'files', 'rules'), { recursive: true });
    const p = join(root, 'src', 'files', 'rules', 'faceEmotions.json');
    writeFileSync(p, RULES_TEXT);
    const r = await writeRules(root, { file: 'faceEmotions.json', key: 'emotions', value: { ...FILE.emotions, awe: { pose: { jaw: 0.3, browIn: 0.6 } } } });
    assert.deepEqual(r.written, ['src/files/rules/faceEmotions.json']);
    const text = readFileSync(p, 'utf8');
    assert.ok(text.includes('\r\n'), 'CRLF on disk');
    const J = JSON.parse(text);
    assert.deepEqual(J.emotions.awe.pose, { jaw: 0.3, browIn: 0.6 });
    assert.deepEqual(J.handles, FILE.handles, 'the rest as it was');
    await assert.rejects(writeRules(root, { file: 'faceEmotions.json', key: 'handles', value: {} }), /key/);
    await assert.rejects(writeRules(root, { file: 'faceLife.json', key: 'emotions', value: {} }), /file/);
    await assert.rejects(writeRules(root, { file: 'faceEmotions.json', key: 'emotions', value: { 'Bad name': { pose: {} } } }), /name/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a new emotion saved from the editor as the other project saves are, listed by name for crowds and the assistant', async () => {
  const fig = { group: new THREE.Group(), looks: { face: {} }, face: { expr: 'calm' }, headPoint: (x, y, z, out = new THREE.Vector3()) => out.set(x, y + 1.6, z) };
  const posts = [];
  const fetch = async (url, o) => (posts.push([url, JSON.parse(o.body)]), { ok: true, status: 200, json: async () => ({ written: ['src/files/rules/faceEmotions.json'] }) });
  const E = emotionEditor({ figs: () => [fig], camera: new THREE.PerspectiveCamera(), canvas: doc.createElement('canvas'), fields: FACE_FIELDS, express: (n) => (fig.face.expr = n), current: () => fig.face.expr, face: () => ({}), setFace: () => {}, saveRules: () => saveEmotionsToProject({ fetch, storage: memStore() }) });
  const box = E.panel();
  assert.ok(box.querySelector('[data-id="emoSave"]'), '💾 Save to the project');
  assert.ok(box.querySelector('[data-id="emoExport"]'), 'the Export an extra');
  assert.equal(E.create('marvel'), 'marvel');
  assert.equal(await E.saveToProject(), 'saved');
  const [url, body] = posts.at(-1);
  assert.equal(url, '/__dev/rules');
  assert.equal(body.file, 'faceEmotions.json');
  assert.equal(body.key, 'emotions');
  assert.ok(body.value.marvel, 'the new one in the file');
  // (taken by name: a person's, a crowd's (expressionOf), the assistant's list)
  assert.equal(expressionOf({ expression: 'marvel' }), 'marvel');
  assert.ok(EXPRESSIONS.marvel);
  assert.ok(emotionMethods.listEmotions().emotions.some((e) => e.name === 'marvel'));
  // (no dev server: kept in this browser, said so; never a download in its place)
  const E2 = emotionEditor({ figs: () => [fig], camera: new THREE.PerspectiveCamera(), canvas: doc.createElement('canvas'), fields: FACE_FIELDS, face: () => ({}), setFace: () => {}, saveRules: () => saveRulesToProject('faceEmotions.json', 'emotions', {}, { fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }) }) });
  E2.panel();
  assert.equal(await E2.saveToProject(), 'kept');
  assert.match(E2.state.msg, /npm run dev/);
  E.revert();
  E.close();
  E2.close();
});

/* ------------------------------------------------------------------ one side only when asked */

test('the editor: a drag moves both sides by default, whatever the emotion; One side only moves the handle\'s own side', () => {
  const fig = { group: new THREE.Group(), looks: { face: {} }, face: { expr: 'joy' }, headPoint: (x, y, z, out = new THREE.Vector3()) => out.set(x, y + 1.6, z) };
  const E = emotionEditor({ figs: () => [fig], camera: new THREE.PerspectiveCamera(), canvas: doc.createElement('canvas'), fields: FACE_FIELDS, express: (n) => (fig.face.expr = n), current: () => fig.face.expr, face: () => ({}), setFace: () => {} });
  const box = E.panel();
  assert.ok(box.querySelector('[data-id="emoOneSide"]'), 'the switch');
  assert.equal(E.state.mirror, true, 'both sides');
  // (joy's corner is at its range's top, 1: dragged down)
  const c0 = LIFE.emotions.joy.pose.corner;
  E.dragHandle('corner_L', [0, -0.003]);
  assert.ok(LIFE.emotions.joy.pose.corner < c0, 'the shared corner');
  assert.equal(LIFE.emotions.joy.pose.cornerL, undefined, 'no side of its own');
  // (a sided emotion picked: still both sides)
  E.select('smirk');
  assert.equal(E.state.mirror, true, 'both sides for a sided emotion too');
  E.select('joy');
  // (the switch on: his left only; it stays on through another pick)
  assert.equal(E.oneSide(true), true);
  const c1 = LIFE.emotions.joy.pose.corner;
  E.dragHandle('corner_L', [0, -0.003]);
  assert.equal(LIFE.emotions.joy.pose.corner, c1, 'the shared corner kept');
  assert.ok(LIFE.emotions.joy.pose.cornerL < 0, 'his left corner');
  assert.equal(LIFE.emotions.joy.pose.cornerR, undefined);
  E.select('calm');
  assert.equal(E.state.mirror, false, 'as the user left it');
  E.oneSide(false);
  E.select('joy');
  E.revert();
  assert.deepEqual(LIFE.emotions.joy, SHIPPED.emotions.joy);
  E.close();
});

test('the assistant: both sides unless the call says side; a side\'s own channel only with its side', () => {
  const def = EMOTION_TOOLS.find((t) => t.name === 'defineEmotion');
  assert.deepEqual(def.input.properties.side.enum, ['left', 'right']);
  assert.equal(def.input.properties.save.type, 'boolean');
  const both = emotionMethods.defineEmotion({ name: 'halfGrin', from: 'calm', pose: { corner: 0.4 } });
  assert.equal(both.side, 'both');
  assert.equal(both.pose.corner, 0.4);
  assert.equal(FE.isSided(both.pose), false, 'no side of its own');
  assert.throws(() => emotionMethods.defineEmotion({ name: 'halfGrin', pose: { cornerL: 0.4 } }), /side/);
  const left = emotionMethods.defineEmotion({ name: 'halfGrin', side: 'left', pose: { corner: 0.5, jaw: 0.1 } });
  assert.equal(left.side, 'left');
  assert.equal(left.pose.cornerL, 0.5, 'his left only');
  assert.equal(left.pose.corner, 0.4, 'the shared one kept');
  assert.equal(left.pose.jaw, 0.1);
  assert.deepEqual(left.bothSides, ['jaw'], 'the jaw has no side');
  const right = emotionMethods.defineEmotion({ name: 'halfGrin', side: 'right', pose: { browInR: 0.3 } });
  assert.equal(right.pose.browInR, 0.3);
  assert.throws(() => emotionMethods.defineEmotion({ name: 'halfGrin', side: 'right', pose: { browInL: 0.3 } }), /side/);
  assert.throws(() => emotionMethods.defineEmotion({ name: 'halfGrin', side: 'up' }), /side/);
  assert.match(both.kept, /this browser/);
  emotionMethods.defineEmotion({ name: 'halfGrin', remove: true });
  assert.equal(FE.emotionOf('halfGrin'), null);
});

test('saved, the file\'s emotions: nothing more kept in the browser for them', () => {
  const S = memStore();
  FE.defineEmotion('dread', { pose: { browIn: 0.7, lid: -0.3 } }, { storage: S });
  assert.ok(JSON.parse(S.getItem(FILE.kept)).emotions.dread, 'kept before');
  const toSave = FE.emotionsToSave();
  assert.ok(toSave.dread);
  FE.emotionsSaved(toSave, { storage: S });
  assert.equal(JSON.parse(S.getItem(FILE.kept)).emotions.dread, undefined, 'the file has it now');
  FE.removeEmotion('dread', { storage: S });
  FE.emotionsSaved(FE.emotionsToSave(), { storage: memStore() });
});
