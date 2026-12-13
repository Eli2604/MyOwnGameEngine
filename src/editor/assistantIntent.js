/**
 * Cheap intent routing for the assistant pane. A small local model classifies the request,
 * then each subtask gets only the tool groups and model most likely to finish it.
 */
export const INTENT_ROLES = ['general', 'editor', 'objects', 'generation', 'animation', 'annotations', 'coding'];

export const INTENT_GROUPS = {
  general: ['look'],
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

function jsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export function intentFallback(text = '', groups = ['look']) {
  const t = String(text).trim();
  const lower = t.toLowerCase();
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
{"intent":"answer|edit-world|edit-object|generate|animation|annotations|agents|film|scripts|files","subtasks":[{"task":"one bounded task","role":"general|editor|objects|generation|animation|annotations|coding","groups":["look","scene","objects","generate","world","notes","agents","animation","files","scripts","movie","groups","materials"]}]}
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
    const allowed = new Set(groups.concat(['look']));
    const intent = String(route.intent ?? 'answer');
    let subtasks = route.subtasks.slice(0, 6).map((s) => {
      let role = INTENT_ROLES.includes(s.role) ? s.role : 'general';
      let taskGroups = Array.isArray(s.groups) ? s.groups.filter((g) => typeof g === 'string') : ['look'];
      const description = `${text} ${s.task ?? ''}`;
      if (/photo|picture|image|3d model|trellis|generate|porsche/i.test(description)) {
        role = role === 'coding' || role === 'test' ? role : 'generation';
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
    return { intent, subtasks };
  } catch (e) {
    const route = intentFallback(text, groups);
    route.error = e.message;
    return route;
  }
}
