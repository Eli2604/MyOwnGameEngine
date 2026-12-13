#!/usr/bin/env node
/**
 * Cheap first-pass intent router for Continue and local editor agents.
 * It only classifies and produces a bounded plan: it never edits files or calls editor tools.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const configPath = path.join(root, '.continue', 'intent-router.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (e) {
  process.stderr.write(`Intent router config is missing or invalid: ${configPath}: ${e.message}\n`);
  process.exit(2);
}

const argv = process.argv.slice(2);
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
const base = arg('--base') ?? 'http://127.0.0.1:11434';
const text = argv.filter((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--base' && argv[argv.indexOf(a) - 1] !== '--model').join(' ').trim();
const modelOverride = arg('--model');
const routerModel = modelOverride || config.routerModel;
if (!text) {
  process.stderr.write('Usage: npm run intent-route -- "Your task" [--model cheap-model]\n');
  process.exit(2);
}

function fallback() {
  const lower = text.toLowerCase();
  let role = 'general';
  let intent = 'answer';
  let engine = null;
  if (/\b(test|failing|jest|node:test|npm test|bug|fix)\b/.test(lower)) {
    role = 'test'; intent = 'fix-test';
  } else if (/\b(code|implement|refactor|source|file|function|class|component)\b/.test(lower)) {
    role = 'coding'; intent = 'code';
  }
  if (/\b(photo|picture|image|3d model|generate|trellis)\b/.test(lower)) engine = 'generation';
  else if (/\b(mesh|object|uv|boolean|sculpt|texture|material)\b/.test(lower)) engine = 'objects';
  else if (/\b(animation|clip|mocap|motion|pose)\b/.test(lower)) engine = 'animation';
  else if (/\b(annotation|note|pin)\b/.test(lower)) engine = 'annotations';
  else if (/\b(place|terrain|forest|weather|move|delete|scene)\b/.test(lower)) engine = 'scene';
  else if (/\b(script|story|conversation|dialogue)\b/.test(lower)) engine = 'scripts';
  const subtasks = [{ task: text, role, purpose: intent, engine }];
  return { intent, subtasks };
}

function jsonObject(textValue) {
  const start = textValue.indexOf('{');
  const end = textValue.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try { return JSON.parse(textValue.slice(start, end + 1)); } catch { return null; }
}

let route;
try {
  if (!routerModel) throw new Error('No routerModel in .continue/intent-router.json');
  const r = await fetch(`${base.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: routerModel,
      stream: false,
      format: 'json',
      messages: [{
        role: 'user',
        content: `Classify and split this request into bounded subtasks. Reply with only JSON:
{"intent":"fix-test|code|review|answer|edit-world|edit-object|generate|animation|annotations|files","subtasks":[{"task":"short bounded task","role":"coding|test|review|general|editor|objects|generation|animation|annotations|strong","engine":"scene|objects|generation|terrain|agents|groups|animation|annotations|materials|film|scripts|files|null"}]}
Request: ${JSON.stringify(text)}`
      }],
    }),
  });
  if (!r.ok) throw new Error(`Router model answered ${r.status}`);
  const j = await r.json();
  route = jsonObject(j.message?.content ?? '');
  if (!route?.subtasks?.length) throw new Error('Router model returned no subtasks');
  route.subtasks = route.subtasks.slice(0, 6);
} catch (e) {
  route = fallback();
  route.routerError = e.message;
}

const taskModels = config.taskModels ?? {};
const engineGroups = config.engineGroups ?? {};
route.routerModel = routerModel ?? null;
route.subtasks = route.subtasks.map((s) => {
  let role = String(s.role ?? 'general');
  let engine = s.engine && s.engine !== 'null' ? String(s.engine) : null;
  if (/generator|generate|generation/i.test(role)) role = 'generation';
  if (/porsche|photo|picture|image|3d model|trellis|generate/i.test(`${text} ${role} ${s.task}`)) {
    role = role === 'coding' || role === 'test' ? role : 'generation';
    engine = 'generation';
  }
  if (/mesh|object|uv|boolean|sculpt|texture|material/i.test(`${text} ${s.task}`) && !/generate|photo|picture|image/i.test(`${text} ${s.task}`)) engine = 'objects';
  if (engine === 'scene' && !/place|move|terrain|forest|weather|delete|scene/i.test(`${text} ${s.task}`)) engine = null;
  return {
    task: String(s.task ?? text).slice(0, 4000),
    role,
    purpose: String(s.purpose ?? route.intent ?? 'answer'),
    taskModel: taskModels[role] ?? taskModels.general ?? null,
    engine,
    engineTools: engine && engineGroups[engine] ? engineGroups[engine] : null,
  };
});

process.stdout.write(`${JSON.stringify(route, null, 2)}\n`);
