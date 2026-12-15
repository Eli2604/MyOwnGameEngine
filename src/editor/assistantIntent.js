/**
 * Cheap intent routing for the assistant pane. A small local model classifies the request,
 * then each subtask gets only the tool groups and model most likely to finish it.
 *
 * Subtask roles cover the kinds of work a request can need: codebase context, implementation,
 * review, research (docs and web), browser use, hosting, and the editor's own domains (editor,
 * objects, generation, animation, annotations, coding).
 */
import { usageOf } from './assistantOllama.js';

export const INTENT_ROLES = [
  'general', 'editor', 'objects', 'generation', 'animation', 'annotations', 'coding',
  'context', 'implementation', 'review', 'research', 'browser', 'hosting',
];

/** Words a router model uses for a role, mapped to the role's canonical name. */
export const ROLE_ALIASES = {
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

export const INTENT_GROUPS = {
  general: ['look'],
  context: ['look'],
  implementation: ['look'],
  review: ['look'],
  research: ['look'],
  browser: ['look'],
  hosting: ['look'],
  editor: ['look', 'scene'],
  terrain: ['look', 'world'],
  objects: ['look', 'objects', 'materials'],
  generation: ['look', 'generate'],
  animation: ['look', 'animation', 'rig'],
  annotations: ['look', 'notes'],
  agents: ['look', 'agents', 'body'],
  groups: ['look', 'groups'],
  film: ['look', 'movie', 'scripts'],
  scripts: ['look', 'scripts'],
  files: ['look', 'files'],
};

/** Normalize a role from a router model: known role or an alias, else general. */
export function normalizeRole(role) {
  const raw = String(role ?? 'general').trim().toLowerCase();
  const mapped = ROLE_ALIASES[raw] ?? raw;
  return INTENT_ROLES.includes(mapped) ? mapped : 'general';
}

function jsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export function intentFallback(text = '', groups = ['look']) {
  const t = String(text).trim();
  let role = 'general';
  let intent = 'answer';
  let taskGroups = ['look'];
  if (/\b(photo|picture|image|attached|3d model|generate|porsche|trellis)\b/i.test(t)) {
    role = 'generation'; intent = 'generate'; taskGroups = ['look', 'generate'];
  } else if (/\b(objects?|mesh|bevel|extrud|inset|uv|boolean|sculpt|texture|material layers)\b/i.test(t)) {
    role = 'objects'; intent = 'edit-object'; taskGroups = ['look', 'objects', 'materials'];
  } else if (/\b(annotation|note|pin|marked|comment)\b/i.test(t)) {
    role = 'annotations'; intent = 'annotations'; taskGroups = ['look', 'notes'];
  } else if (/\b(animation|clip|mocap|motion|walk|pose|keyframe)\b/i.test(t)) {
    role = 'animation'; intent = 'animation'; taskGroups = ['look', 'animation'];
  } else if (/\b(deploy\w*|hosting|host\b|publish\w*|vercel|netlify|github pages|release)\b/i.test(t)) {
    role = 'hosting'; intent = 'hosting';
  } else if (/\b(research\w*|look up|search (the )?(web|docs)|documentation|latest version|compare)\b/i.test(t)) {
    role = 'research'; intent = 'research';
  } else if (/\b(browser|open the (page|site|editor)|screenshot|click|navigate to)\b/i.test(t)) {
    role = 'browser'; intent = 'browser';
  } else if (/\b(review|audit|check the (code|diff|changes?)|inspect the)\b/i.test(t)) {
    role = 'review'; intent = 'review';
  } else if (/\b(codebase|context|which file|where is|find (the )?file|read (the )?code|how does .* work)\b/i.test(t)) {
    role = 'context'; intent = 'context';
  } else if (/\b(implement\w*|refactor\w*|write (the )?(code|function|test)|fix\b|patch\b)\b/i.test(t)) {
    role = 'implementation'; intent = 'implementation';
  } else if (/\b(place|move|add|delete|remove|paint|terrain|forest|weather|selected|scene)\b/i.test(t)) {
    role = 'editor'; intent = 'edit-world'; taskGroups = ['look', 'scene', 'world'];
  } else if (groups.includes('objects')) {
    role = 'objects'; intent = 'edit-object'; taskGroups = ['look', 'objects'];
  }
  return {
    intent,
    subtasks: [{ task: t, role, groups: [...new Set(taskGroups)], purpose: intent }],
  };
}

/** Use an Ollama model with no tools to classify and split one request into bounded subtasks. */
export async function routeIntent({ base, model, text, groups = ['look'], fetch: f = globalThis.fetch } = {}) {
  if (!model) return intentFallback(text, groups);
  const u = String(base ?? 'http://127.0.0.1:11434').replace(/\/$/, '');
  const prompt = `Classify and split this editor request. Reply with only one JSON object:
{"intent":"answer|edit-world|edit-object|generate|animation|annotations|agents|film|scripts|files|context|implementation|review|research|browser|hosting","subtasks":[{"task":"one bounded task","role":"general|editor|objects|generation|animation|annotations|coding|context|implementation|review|research|browser|hosting","groups":["look","scene","objects","generate","world","notes","agents","animation","files","scripts","movie","groups","materials"]}]}
Split by kind of work when the request needs several: codebase context (find and read the code), implementation (change code), review (check changes or tests), research (docs or web facts), browser use (pages and clicks), hosting (deploy or publish), plus the editor's own roles. At most 6 subtasks. Each subtask must be small enough for one model turn with a bounded tool set.
Ask for a source photo before image generation. Do not place in the scene when the active navigation module is Objects.
Request: ${JSON.stringify(text)}
Tool groups already selected: ${JSON.stringify(groups)}
`;
  try {
    const r = await f(`${u}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [{ role: 'user', content: prompt }],
        format: 'json',
      }),
    });
    if (!r.ok) throw new Error(`Intent model answered ${r.status}`);
    const j = await r.json();
    const route = jsonObject(j.message?.content ?? '');
    if (!route?.subtasks?.length) throw new Error('Intent model returned no subtasks');
    const intent = String(route.intent ?? 'answer');
    let subtasks = route.subtasks.slice(0, 6).map((s) => {
      let role = normalizeRole(s.role);
      let taskGroups = Array.isArray(s.groups) ? s.groups.filter((g) => typeof g === 'string') : ['look'];
      const description = `${text} ${s.task ?? ''}`;
      if (/photo|picture|image|3d model|trellis|generate|porsche/i.test(description)) {
        role = role === 'coding' || role === 'implementation' ? role : 'generation';
        taskGroups = ['look', 'generate'];
      } else if (/mesh|object|uv|boolean|sculpt|texture|material/i.test(description)) {
        role = 'objects';
        taskGroups = ['look', 'objects', 'materials'];
      }
      return {
        task: String(s.task ?? text).slice(0, 4000),
        role,
        groups: [...new Set(taskGroups)],
        purpose: String(s.purpose ?? intent),
      };
    });
    if (!subtasks.length) subtasks = [{ task: text, role: 'general', groups: ['look'], purpose: intent }];
    return { intent, subtasks, usage: usageOf(j) };
  } catch (e) {
    const route = intentFallback(text, groups);
    route.error = e.message;
    return route;
  }
}
