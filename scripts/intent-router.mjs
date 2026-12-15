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

const ROLES = ['coding', 'test', 'review', 'general', 'editor', 'objects', 'generation', 'animation', 'annotations', 'strong', 'context', 'implementation', 'research', 'browser', 'hosting'];
const ROLE_ALIASES = {
  codebase: 'context',
  'codebase-context': 'context',
  code: 'implementation',
  implement: 'implementation',
  'browser-use': 'browser',
  browseruse: 'browser',
  deploy: 'hosting',
  publish: 'hosting',
  docs: 'research',
  web: 'research',
};
const normalizeRole = (role) => {
  const raw = String(role ?? 'general').trim().toLowerCase();
  const mapped = ROLE_ALIASES[raw] ?? raw;
  return ROLES.includes(mapped) ? mapped : 'general';
};

function fallback() {
  const lower = text.toLowerCase();
  let role = 'general';
  let intent = 'answer';
  let engine = null;
  if (/\b(test|failing|jest|node:test|npm test|bug|fix)\b/.test(lower)) {
    role = 'test'; intent = 'fix-test';
  } else if (/\b(deploy\w*|hosting|host\b|publish\w*|vercel|netlify|github pages|release)\b/.test(lower)) {
    role = 'hosting'; intent = 'hosting';
  } else if (/\b(research\w*|look up|search (the )?(web|docs)|documentation|latest version|compare)\b/.test(lower)) {
    role = 'research'; intent = 'research';
  } else if (/\b(browser|open the (page|site|editor)|screenshot|click|navigate to)\b/.test(lower)) {
    role = 'browser'; intent = 'browser';
  } else if (/\b(review|audit|check the (code|diff|changes?)|inspect the)\b/.test(lower)) {
    role = 'review'; intent = 'review';
  } else if (/\b(codebase|context|which file|where is|find (the )?file|read (the )?code|how does .* work)\b/.test(lower)) {
    role = 'context'; intent = 'context';
  } else if (/\b(implement\w*|refactor\w*|write (the )?(code|function|test))\b/.test(lower)) {
    role = 'implementation'; intent = 'implementation';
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

const routerPrompt = `Classify and split this request into bounded subtasks. Reply with only JSON:
{"intent":"fix-test|code|review|answer|context|implementation|research|browser|hosting|edit-world|edit-object|generate|animation|annotations|files","subtasks":[{"task":"short bounded task","role":"context|implementation|review|research|browser|hosting|coding|test|review|general|editor|objects|generation|animation|annotations|strong","engine":"scene|objects|generation|terrain|agents|groups|animation|annotations|materials|film|scripts|files|null"}]}
Split by kind of work when the request needs several: codebase context (find and read the code), implementation (change code), review (check changes or tests), research (docs or web facts), browser use (pages and clicks), hosting (deploy or publish), plus the editor's own roles. Each subtask must be small enough for one model turn with a bounded tool set.
Request: ${JSON.stringify(text)}`;

const routerModels = routerModel ? [routerModel, ...(config.routerFallbacks ?? [])].filter(Boolean) : [];
let route;
let routerError = routerModel ? null : 'No routerModel in .continue/intent-router.json';
for (const m of routerModels) {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: m,
        stream: false,
        format: 'json',
        messages: [{ role: 'user', content: routerPrompt }],
      }),
    });
    if (!r.ok) throw new Error(`Router model ${m} answered ${r.status}`);
    const j = await r.json();
    const got = jsonObject(j.message?.content ?? '');
    if (!got?.subtasks?.length) throw new Error(`Router model ${m} returned no subtasks`);
    got.subtasks = got.subtasks.slice(0, 6);
    got.routerModelUsed = m;
    route = got;
    break;
  } catch (e) {
    routerError = e.message;
  }
}
if (!route) {
  route = fallback();
  route.routerError = routerError;
}

const taskModels = config.taskModels ?? {};
const engineGroups = config.engineGroups ?? {};
route.routerModel = route.routerModelUsed ?? routerModel ?? null;
route.subtasks = route.subtasks.map((s) => {
  let role = normalizeRole(s.role);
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
