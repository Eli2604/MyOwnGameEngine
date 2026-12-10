/**
 * The AI assistant's tools (TODO 37; PLAN3 FM): one table of what a model may ask of the editor,
 * as data only (no three.js, no DOM), so that the page (editor/assistantApi.js: their
 * implementations, through the editor's own commands and undo), the Ollama pane
 * (editor/assistantPane.js, editor/assistantOllama.js) and the MCP bridge (scripts/mcp-server.mjs)
 * all list the same tools with the same JSON schemas.
 *
 * A tool: { name, title, description, kind, input (JSON schema of its arguments) }.
 *   kind 'read'   reads the editor; changes nothing (MCP readOnlyHint).
 *   kind 'view'   changes what the editor shows (the selection, the mode, play or pause): no undo,
 *                 nothing in the scene changes.
 *   kind 'edit'   changes the scene (or the agents' or the clips' library): called without
 *                 apply it returns a preview (what would change, a ghost in the view) and changes
 *                 nothing; with apply: true (or the user's Apply in the Assistant pane, or
 *                 applyPreview) it is done as one undo step (Ctrl+Z, or the undo tool).
 *
 * Object ids are the editor's numbers of the scene's objects (depth first, as the outliner lists
 * them: getScene, getSelection); left out, the tools that take one use the selected object.
 * Positions are metres in the world (x east, z south, y up), as the scene file has them.
 *
 * The scene's annotations (TODO 43; PLAN3 FN; editor/annotations.js): listAnnotations and
 * getAnnotation read them with what they point at; addAnnotation, replyToAnnotation and
 * resolveAnnotation are edits (previewed, applied as one undo step, the world not rebuilt), the
 * assistant's notes authored 'assistant'.
 *
 * Room left for TODO 49 (models made from text or photos: 'edit' tools on the model library,
 * reviewed step by step as previews are).
 */

const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const int = (description, extra = {}) => ({ type: 'integer', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });
const ID = int('The object’s id (its number in getScene’s list). Left out: the selected object.', { minimum: 0 });
const POINT = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z] in metres in the world' };

export const FORESTS = ['needle', 'broadleaf', 'jungle', 'bamboo'];
export const BRUSHES = ['raise', 'lower', 'smooth', 'flatten', 'noise', 'paint', 'vegetation', 'erase'];
export const FILM_OPS = ['addBeat', 'setBeat', 'removeBeat', 'addCue', 'removeCue', 'replace'];
export const MODES = ['play', 'edit', 'terrain', 'rig'];

/** The tools, in the order a model sees them. */
export const TOOLS = [
  // ---------------------------------------------------------------- reading
  { name: 'getScene', kind: 'read', title: 'The scene', description: 'The open scene: its name, the world’s size, the editor’s mode, the weather, and its objects (id, type, label, position, what they are in).', input: obj({ limit: int('At most this many objects listed (default 200).', { minimum: 1 }) }) },
  { name: 'getSelection', kind: 'read', title: 'What is selected', description: 'What is marked in the editor now: the selected object (its id, type, parameters, position), the Rig’s agent and object, the terrain edited, the mode.', input: obj() },
  { name: 'describe', kind: 'read', title: 'Describe an object', description: 'One object in full: its type and label, every parameter with its value, options and range, its position and turn, what it is in and what is in it.', input: obj({ id: ID }) },
  { name: 'listObjectTypes', kind: 'read', title: 'Object types', description: 'The kinds of object that can be placed (the editor’s + Add palette), by group, with their labels. query narrows them.', input: obj({ query: str('Words to look for in the type or its label (e.g. "tree", "wall").') }) },
  { name: 'listAgents', kind: 'read', title: 'Agents', description: 'The agents of the library (the Rig’s picker): humans, dogs, animals, vehicles, with what each is in a few words.', input: obj() },
  { name: 'getAgent', kind: 'read', title: 'An agent', description: 'One agent of the library in full: his kit, body, voice, looks, skills.', input: obj({ name: str('The agent’s name.') }, ['name']) },
  { name: 'listMaterials', kind: 'read', title: 'Materials', description: 'The materials: the simulation’s (what a voxel is made of) and the material library’s kinds (how a surface looks); for an object, which of its parameters take a material and their options.', input: obj({ id: ID }) },
  { name: 'listClips', kind: 'read', title: 'Animation clips', description: 'The animation clips a figure can play (built-in and made in the Rig), their ids and labels. query narrows them (e.g. "climb").', input: obj({ query: str('Words to look for in the clip’s id or label.') }) },
  { name: 'getFilmScript', kind: 'read', title: 'The film script', description: 'The script of the place’s movie (the 🎬 Movie’s sequence shown): its beats, their cues and actions; and the scene’s own film if it has one.', input: obj() },
  { name: 'getWeather', kind: 'read', title: 'The weather', description: 'The weather where you are: temperature, wind, rain or snow, fog, sunshine, season, time of day.', input: obj() },
  { name: 'screenshot', kind: 'read', title: 'Screenshot', description: 'A picture of the editor’s view as it is now (a JPEG data URL).', input: obj({ width: int('Its width in pixels (default 800, at most 1600).', { minimum: 64, maximum: 1600 }) }) },
  { name: 'help', kind: 'read', title: 'Help', description: 'The editor’s help: without a topic, the topics’ ids and titles; with one, its text.', input: obj({ topic: str('A topic id (e.g. "editor-edit", "editor-terrain", "editor-assistant").') }) },
  { name: 'listAnnotations', kind: 'read', title: 'Annotations', description: 'The notes pinned in the scene (to an object, a place on the terrain, a part of a rig, a moment of a clip or the film) by the user or by you: their id, status (open, question, done), author, text, where they are. Filter by status, author, or near an object or a point.', input: obj({ status: str('Which: open, question, done, unresolved (open and question) or all (default: all).', { enum: ['open', 'question', 'done', 'unresolved', 'all'] }), author: str('Whose: user, assistant or all.', { enum: ['user', 'assistant', 'all'] }), near: int('Only those near this object (its id).', { minimum: 0 }), x: num('Only those near this point: x (m).'), z: num('…and z (m).'), radius: num('How near (m, default 15).', { minimum: 0.1 }) }) },
  { name: 'getAnnotation', kind: 'read', title: 'An annotation', description: 'One note in full, with what it points at: the object (its id, type, position, parameters), the terrain spot, the rig part, the clip’s or film’s moment; its thread of replies; and what is selected now. Left out: the open note nearest the selection.', input: obj({ id: str('The note’s id (e.g. "n3": listAnnotations).') }) },
  // ---------------------------------------------------------------- the view
  { name: 'select', kind: 'view', title: 'Select', description: 'Select an object (as a click on it in Edit world does); -1 selects nothing.', input: obj({ id: int('The object’s id; -1: nothing.', { minimum: -1 }) }, ['id']) },
  { name: 'setMode', kind: 'view', title: 'Mode', description: 'Switch the editor’s mode: play (the simulation runs), edit (Edit world), terrain, rig.', input: obj({ mode: str('The mode.', { enum: MODES }) }, ['mode']) },
  { name: 'play', kind: 'view', title: 'Play', description: 'Run the simulation (Play).', input: obj() },
  { name: 'pause', kind: 'view', title: 'Pause', description: 'Stop the simulation where it is.', input: obj() },
  { name: 'undo', kind: 'view', title: 'Undo', description: 'Undo the editor’s last change (Ctrl+Z): one of the assistant’s or the user’s.', input: obj() },
  { name: 'redo', kind: 'view', title: 'Redo', description: 'Redo what undo took back (Ctrl+Y).', input: obj() },
  { name: 'applyPreview', kind: 'view', title: 'Apply a preview', description: 'Apply a change previewed before (its previewId), as one undo step.', input: obj({ previewId: str('The previewId a preview returned.') }, ['previewId']) },
  { name: 'discardPreview', kind: 'view', title: 'Discard a preview', description: 'Drop a change previewed before (its ghost leaves the view).', input: obj({ previewId: str('The previewId; left out: every preview.') }) },
  // ---------------------------------------------------------------- changes (previewed, then applied as one undo step)
  {
    name: 'placeObject', kind: 'edit', title: 'Place an object', description: 'Put a new object into the scene (as + Add does): its type (listObjectTypes), where, its turn and parameters.',
    input: obj({ type: str('The object’s type (e.g. "wall", "crate", "oakTree", "house").'), x: num('x (m) in the world.'), z: num('z (m) in the world.'), y: num('Its height (m) over the ground (on a roof, a deck: that height); left out: on the ground.'), rotation: num('Its turn about the vertical (degrees).'), params: { type: 'object', description: 'Its parameters (describe or listObjectTypes says which); the rest at their defaults.' } }, ['type', 'x', 'z']),
  },
  { name: 'moveObject', kind: 'edit', title: 'Move an object', description: 'Move or turn an object: what is given changes (x, z in the frame of what it is in: the world’s for most).', input: obj({ id: ID, x: num('x (m).'), z: num('z (m).'), y: num('Height (m) over the ground.'), rotation: num('Turn (degrees).') }) },
  { name: 'deleteObject', kind: 'edit', title: 'Delete an object', description: 'Remove an object (and what is in it) from the scene.', input: obj({ id: ID }) },
  { name: 'setParams', kind: 'edit', title: 'Set parameters', description: 'Change an object’s parameters (describe lists them with their options and ranges).', input: obj({ id: ID, params: { type: 'object', description: 'The parameters to change and their new values.' } }, ['params']) },
  { name: 'setMaterial', kind: 'edit', title: 'Set the material', description: 'What an object is made of (e.g. paint this wall as brick): its material parameter set to one of its options (listMaterials), and a colour if given.', input: obj({ id: ID, material: str('The material (e.g. "brick", "concrete", "wood", "steel").'), color: str('A colour (#rrggbb) for its colour parameter, if it has one.'), param: str('Which of its material parameters (e.g. "wallMaterial", "roofMaterial"); left out: the first.') }) },
  { name: 'paintTerrain', kind: 'edit', title: 'Terrain brush', description: 'A stroke of the Terrain mode’s brushes over the scene’s terrain: raise, lower, smooth, flatten, noise, paint a surface, plant vegetation, erase.', input: obj({ tool: str('The brush.', { enum: BRUSHES }), points: { type: 'array', items: POINT, minItems: 1, description: 'The stroke’s points, [x, z] in the world (one: a dab).' }, radius: num('The brush’s radius (m, default 3).', { minimum: 0.2 }), strength: num('Its strength (m for raise, lower, noise; 0..1 for smooth, flatten; default 0.6).'), surface: str('paint: the surface (grass, sand, mud, gravel, rock, snow, water…).'), id: int('The terrain’s id (default: the one edited, else the first).', { minimum: 0 }) }, ['tool', 'points']) },
  { name: 'placeForest', kind: 'edit', title: 'Plant a forest', description: 'A forest planted round a point (the Terrain mode’s Plant brush with a forest’s mix; without a terrain: a vegetation patch).', input: obj({ x: num('x (m).'), z: num('z (m).'), radius: num('Its radius (m, default 10).', { minimum: 1 }), forest: str('Which forest.', { enum: FORESTS }) }, ['x', 'z']) },
  { name: 'setWeather', kind: 'edit', title: 'Set the weather', description: 'The weather where you are: any of ambient (°C), windSpeed (m/s), windDir (°), rain (mm/h; snow at ≤ 0 °C), fog (0..1), sunshine (0..1), humidity (0..1), season, time (hour of day).', input: obj({ ambient: num('°C.'), windSpeed: num('m/s.', { minimum: 0 }), windDir: num('Degrees the wind blows towards.'), rain: num('mm/h.', { minimum: 0 }), fog: num('0..1.', { minimum: 0, maximum: 1 }), sunshine: num('0..1.', { minimum: 0, maximum: 1 }), humidity: num('0..1.', { minimum: 0, maximum: 1 }), season: str('The season.', { enum: ['spring', 'summer', 'autumn', 'winter'] }), time: num('Hour of the day (0..24).', { minimum: 0, maximum: 24 }) }) },
  { name: 'setTime', kind: 'edit', title: 'Set the time of day', description: 'The time of day where you are (hours, 0..24).', input: obj({ hour: num('Hour of the day.', { minimum: 0, maximum: 24 }) }, ['hour']) },
  { name: 'setAgentKit', kind: 'edit', title: 'An agent’s kit', description: 'Change an agent’s kit (what he carries: primary, sidearm, helmet, armour, pack…): the fields given are changed.', input: obj({ name: str('The agent’s name (default: the Rig’s agent).'), kit: { type: 'object', description: 'The kit’s fields to change (getAgent shows them).' } }, ['kit']) },
  { name: 'setAgentBody', kind: 'edit', title: 'An agent’s body', description: 'Change an agent’s body (his skeleton’s proportions, sim/body.js: height, build…): the fields given are changed.', input: obj({ name: str('The agent’s name (default: the Rig’s agent).'), body: { type: 'object', description: 'The body’s fields to change.' } }, ['body']) },
  { name: 'setAgentVoice', kind: 'edit', title: 'An agent’s voice', description: 'Change an agent’s voice (audio/voice.js: pitch, rate, accent…): the fields given are changed.', input: obj({ name: str('The agent’s name (default: the Rig’s agent).'), voice: { type: 'object', description: 'The voice’s fields to change.' } }, ['voice']) },
  { name: 'makeClip', kind: 'edit', title: 'Make a clip', description: 'A new animation clip in the Rig’s library (as + New animation does): a duplicate of a clip (listClips, e.g. a climb) to key further in the Rig, or blank.', input: obj({ name: str('Its name (e.g. "Climbing the wall").'), from: str('The clip it starts from (an id from listClips); left out: blank, the rest pose.'), length: num('Its length (s).', { minimum: 0.1 }), loop: { type: 'boolean', description: 'Loops (true) or plays once.' }, group: str('Its group in the animations (e.g. "Moving").') }, ['name']) },
  { name: 'editFilmScript', kind: 'edit', title: 'Edit the film script', description: 'Change the script of the place’s movie: addBeat {title, dur}, setBeat {beat, title?, dur?}, removeBeat {beat}, addCue {beat, at, actions}, removeCue {beat, cue}, replace {script}. Actions are the film script’s ({ act: "say", who, text } …: getFilmScript, help editor-filmScript).', input: obj({ op: str('What to do.', { enum: FILM_OPS }), beat: { type: ['integer', 'string'], description: 'The beat: its number (0…) or id.' }, cue: { type: ['integer', 'string'], description: 'The cue: its number in the beat or id.' }, title: str('A beat’s title.'), dur: num('A beat’s length (s).', { minimum: 0.1 }), at: num('A cue’s time (s into its beat).', { minimum: 0 }), actions: { type: 'array', items: { type: 'object' }, description: 'A cue’s actions.' }, script: { type: 'object', description: 'replace: the whole script ({ beats: [...] }).' } }, ['op']) },
  // ---------------------------------------------------------------- annotations (your own notes, previewed like other edits)
  {
    name: 'addAnnotation', kind: 'edit', title: 'Leave a note', description: 'Leave your own note in the scene: a question where you are unsure, a done mark at the place you changed. Pinned to an object (id: it follows it), a point of the world (x, z: on the ground there), a part of a rig (agent and part), or a moment of a clip or the film (clip or film, time). Left out: the selected object.',
    input: obj({ text: str('What it says (short).'), status: str('question: you ask the user; done: you did something here; open: a remark (default question).', { enum: ['open', 'question', 'done'] }), id: int('Pin it to this object (its id).', { minimum: 0 }), x: num('…or at this point: x (m).'), z: num('…and z (m).'), y: num('Its height (m) over the ground there or over the object’s origin (default 1.5).'), agent: str('…or on a rig: the agent’s name.'), part: str('…and the part (a bone or region: head, chest, hips, foreArmL…).'), clip: str('…or at a moment of a clip: its id (listClips).'), film: str('…or of the film: the sequence’s name or a beat’s id.'), time: num('The moment (s).', { minimum: 0 }) }, ['text']),
  },
  { name: 'replyToAnnotation', kind: 'edit', title: 'Reply to a note', description: 'Answer a note in its thread (and set its status if given: done when you did what it asked, question when you need to know more).', input: obj({ id: str('The note’s id.'), text: str('Your reply.'), status: str('Its status after the reply.', { enum: ['open', 'question', 'done'] }) }, ['id', 'text']) },
  { name: 'resolveAnnotation', kind: 'edit', title: 'Resolve a note', description: 'Mark a note done (what it asked is done), with a last word in its thread if given.', input: obj({ id: str('The note’s id.'), text: str('What was done (optional).') }, ['id']) },
];

/** The edit tools take apply: true to be done at once (else: a preview). */
const APPLY = { type: 'boolean', description: 'true: do it now (one undo step). Left out or false: only a preview of what would change.' };
for (const T of TOOLS) if (T.kind === 'edit') T.input.properties.apply = APPLY;

export const TOOL_NAMES = TOOLS.map((t) => t.name);
export const toolNamed = (name) => TOOLS.find((t) => t.name === name) ?? null;

/** MCP's tools/list entries: name, title, description, inputSchema, annotations. */
export function mcpTools(tools = TOOLS) {
  return tools.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.kind === 'edit' ? `${t.description} Without apply: true it only previews (nothing changes); applied, it is one undo step.` : t.description,
    inputSchema: t.input,
    annotations: { title: t.title, readOnlyHint: t.kind === 'read', destructiveHint: t.name === 'deleteObject' || t.name === 'editFilmScript', idempotentHint: t.kind !== 'edit', openWorldHint: false },
  }));
}

/**
 * Ollama's tool definitions (/api/chat tools: { type: 'function', function: { name, description,
 * parameters } }). Its edits are previewed for the user to apply in the pane: apply and applyPreview
 * are left out unless the user lets the model apply them itself (autoApply).
 */
export function ollamaTools(tools = TOOLS, { autoApply = false } = {}) {
  return tools
    .filter((t) => autoApply || (t.name !== 'applyPreview' && t.name !== 'discardPreview'))
    .map((t) => {
      const p = JSON.parse(JSON.stringify(t.input));
      if (!autoApply) delete p.properties.apply;
      return { type: 'function', function: { name: t.name, description: t.description, parameters: p } };
    });
}

/**
 * Arguments checked against a tool's schema (the subset the table uses: object, properties,
 * required, additionalProperties false, type, enum, minimum, maximum, items, minItems, maxItems).
 * → a list of problems (empty: fine).
 */
export function checkArgs(schema, value, path = 'args') {
  const out = [];
  const types = [].concat(schema.type ?? []);
  const isType = (t) => (t === 'integer' ? Number.isInteger(value) : t === 'number' ? typeof value === 'number' && Number.isFinite(value) : t === 'array' ? Array.isArray(value) : t === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value) : typeof value === t);
  if (types.length && !types.some(isType)) return [`${path}: should be ${types.join(' or ')}`];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${path}: one of ${schema.enum.join(', ')}`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${path}: at most ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${path}: at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${path}: at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => out.push(...checkArgs(schema.items, v, `${path}[${i}]`)));
  }
  if (schema.properties && value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (value[k] === undefined) out.push(`${path}.${k}: required`);
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const s = schema.properties[k];
      if (!s) {
        if (schema.additionalProperties === false) out.push(`${path}.${k}: not a field of this tool`);
        continue;
      }
      out.push(...checkArgs(s, v, `${path}.${k}`));
    }
  }
  return out;
}

/** Help topics out of help.html: [{ id, title, text }]. */
export function helpTopics(html) {
  const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return [...String(html).matchAll(/<article class="topic" id="([^"]+)">([\s\S]*?)<\/article>/g)].map((m) => ({ id: m[1], title: strip(/<h3>([\s\S]*?)<\/h3>/.exec(m[2])?.[1] ?? m[1]), text: strip(m[2]) }));
}
