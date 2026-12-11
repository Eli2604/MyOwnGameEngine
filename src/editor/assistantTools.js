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
/** The studio's lists (PLAN3 FR; test/assistant.test.js checks them against the engine's own). */
export const BODY_DESIGNS = ['runner', 'athlete', 'strongman', 'builder', 'heavyMan', 'tallWoman', 'shortWoman', 'oldMan', 'teenager'];
export const MUSCLE_GROUPS = ['neck', 'shoulders', 'chest', 'back', 'arms', 'forearms', 'abs', 'glutes', 'thighs', 'calves'];
export const FAT_REGIONS = ['belly', 'hips', 'buttocks', 'thighs', 'chest', 'arms', 'face'];
export const SCULPT_BRUSHES = ['push', 'pull', 'smooth', 'inflate', 'pinch', 'flatten', 'crease'];
export const BODY_VIEWS = ['shapes', 'figure', 'skeleton', 'muscle', 'skin', 'clothes'];
export const SHOTS = ['full', 'threeQuarter', 'upper', 'face', 'hands', 'side', 'back', 'feet'];
export const AGENT_KINDS = ['human', 'dog', 'animal', 'vehicle'];
export const GROUP_KINDS = ['squad', 'patrol', 'crew', 'flock', 'herd', 'pack', 'school', 'troop', 'cohort', 'horse'];
const V3 = (description) => ({ type: 'array', items: { type: 'number', description: 'metres' }, minItems: 3, maxItems: 3, description });
const NAME = str('The agent’s name (listAgents; default: the Rig’s agent).');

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
  // ---------------------------------------------------------------- the studio (PLAN3 FR): a scene from nothing, people designed, groups, the camera, a movie
  { name: 'listSkills', kind: 'read', title: 'Skills', description: 'The skill tree’s disciplines and their nodes (id, label, tier, what each needs first, the acts it unlocks): what setAgentSkills takes. query narrows them (e.g. "medic", "rescue").', input: obj({ query: str('Words to look for in a node’s id, label or discipline.') }) },
  { name: 'listLooks', kind: 'read', title: 'Looks, groom, face, garments', description: 'What an agent’s looks can be (setAgentLooks, dressAgent, designBody): the looks’ fields and their options, the groom’s regions and fields, the face sculpt’s sliders (with their ranges) and colours, the garments’ templates, cloths and prints, the dog breeds, the body’s bones (designBody).', input: obj() },
  { name: 'exportScene', kind: 'read', title: 'Export the scene', description: 'The open scene as its file (the .scene.json the editor saves: its world, weather, objects, film, notes): to keep it, or to make it an example.', input: obj({ id: str('The file’s id (e.g. "rescueTeam").') }) },
  { name: 'listPeople', kind: 'read', title: 'The people in the world', description: 'Who is in the world now (as it runs): the people (their name, group, side, where they stand [x, y, z], what they do: their clip, their task), the dogs (name, breed, order, where), the animals in short. The names are what a film script’s actions take (who).', input: obj({ near: POINT, radius: num('Only those this near (m).', { minimum: 0.1 }) }) },
  { name: 'groundAt', kind: 'read', title: 'The ground’s height', description: 'The height of the ground (or a floor: the first air over something solid, from the bottom up) at points of the world: where to put people and the film’s walks ([x, y, z]).', input: obj({ points: { type: 'array', items: POINT, minItems: 1, maxItems: 64, description: 'The points [x, z].' } }, ['points']) },
  { name: 'getRecording', kind: 'read', title: 'The recording', description: 'The recording (record): while it runs, how long and how many frames; once stopped, the movie (WebM) in base64 pieces: offset and length in bytes (at most 4 MB a call) until done.', input: obj({ offset: int('From this byte (default 0).', { minimum: 0 }), length: int('At most this many bytes (default 4000000).', { minimum: 1, maximum: 4000000 }) }) },
  {
    name: 'showAgent', kind: 'view', title: 'Show an agent', description: 'An agent of the library on the Rig’s stage, as you want to see him: his layers (shapes: the simple shapes he starts from, a capsule on each bone over his skeleton, his hit zones; figure: dressed with his kit; skeleton: his bones only; muscle: his muscle; skin: him bare; clothes: his clothes by patterns, no kit), the level of detail (low: the far rung; high: the close rung), the shot (full, threeQuarter, upper, face, hands, side, back, feet), turned, a clip played or held. A screenshot then shows him.',
    input: obj({ name: NAME, view: str('His layers shown.', { enum: BODY_VIEWS }), detail: str('figure: low the far rung (a few thousand triangles), high the close rung (the other views are the sculpt mode’s: the close rung).', { enum: ['low', 'high'] }), shot: str('The camera on him.', { enum: SHOTS }), turn: num('The camera turned round him (degrees, + to his left).'), distance: num('The camera this far from what it frames (m); left out: the shot’s own.', { minimum: 0.2, maximum: 30 }), clip: str('A clip he plays (listClips; e.g. idle, walk, firstAid).'), hold: { type: 'boolean', description: 'true: his clip stopped where it is (a pose).' } }),
  },
  { name: 'setCamera', kind: 'view', title: 'The camera', description: 'Where the view’s camera stands and what it looks at (the world’s view in Play and Edit world; the Rig’s stage in the Rig): position and target [x, y, z] in metres (the world’s frame: getScene’s positions, y up), and the lens (vertical field of view, degrees).', input: obj({ position: V3('Where it stands [x, y, z].'), target: V3('What it looks at [x, y, z].'), fov: num('Its vertical field of view (degrees).', { minimum: 5, maximum: 120 }) }) },
  { name: 'record', kind: 'view', title: 'Record a movie', description: 'Record the view to a movie (WebM, VP8 or VP9): start (its size, frames a second, bitrate; on the movie’s own clock: every frame drawn is a frame of the movie, however slow the machine), title (a title over it: text, sub, for dur s), pause and resume (a cut: the page runs on, nothing recorded, while the next shot is set up), stop (then getRecording reads it).', input: obj({ action: str('What to do.', { enum: ['start', 'title', 'pause', 'resume', 'stop'] }), width: int('Its width (px, default 1280).', { minimum: 64, maximum: 3840 }), height: int('Its height (px, default 720).', { minimum: 64, maximum: 2160 }), fps: int('Frames a second (default 30).', { minimum: 1, maximum: 60 }), bitrate: int('Bits a second (default 4000000).', { minimum: 200000, maximum: 40000000 }), fixed: { type: 'boolean', description: 'false: real time (the page’s own clock); default true: the movie’s clock.' }, codec: str('vp8 (default: fast to encode) or vp9 (smaller, slower).', { enum: ['vp8', 'vp9'] }), text: str('title: its text (empty: the title taken off).'), sub: str('title: a line under it.'), dur: num('title: how long (s of the movie, default 4).', { minimum: 0.2 }), at: str('title: where.', { enum: ['lower', 'middle'] }) }, ['action']) },
  { name: 'wait', kind: 'view', title: 'Wait', description: 'Let the page run this many seconds (of the movie’s clock while recording, else of the page’s): the world steps, the clips play, the film’s script goes on. orbit: the camera turned round its target meanwhile (degrees over the wait).', input: obj({ seconds: num('How long (s, at most 120).', { minimum: 0, maximum: 120 }), orbit: num('Degrees the camera turns round its target over the wait.'), dolly: num('The camera’s distance to its target × this by the end (e.g. 0.6: in).', { minimum: 0.1, maximum: 10 }), ready: { type: 'boolean', description: 'true: until the scene is all in (the world’s surface meshed, its figures sculpted, its programs compiled), at most seconds; a screenshot before shows the rough first look.' } }, ['seconds']) },
  { name: 'playMovie', kind: 'view', title: 'Play the movie', description: 'Play the place’s movie (its sequence: the camera shots addShot laid on its timeline, its script editFilmScript wrote, played on the world from its start), as ▶ Play movie does; stop: it stops. wait then lets it run (and record records it).', input: obj({ sequence: { type: ['integer', 'string'], description: 'The sequence (its number or name; default the one set to play).' }, stop: { type: 'boolean', description: 'true: stop it.' }, restart: { type: 'boolean', description: 'false: on the world as it is now (in Play; not built again from its start: no wait while its surface is meshed again).' } }) },
  {
    name: 'addShot', kind: 'edit', title: 'A camera shot', description: 'A shot of the place’s movie: a film camera put in the scene where it stands, aimed at a point, with its lens and its look (a grade, grain, vignette, bloom, depth of field, a handheld shake) and its move (static, dolly, truck, crane, orbit), laid on the movie’s timeline (from start, or after the last shot) for dur s, coming in by a cut, a dissolve or a fade. playMovie plays them.',
    input: obj({ name: str('The camera’s name (e.g. "Cam 1: the land").'), position: V3('Where it stands [x, y, z] (y: m over the ground there).'), target: V3('What it looks at [x, y, z] (y: m in the world).'), start: num('Its start on the timeline (s; default: after the last shot).', { minimum: 0 }), dur: num('How long (s, default 4).', { minimum: 0.2 }), transition: str('How it comes in (default cut).', { enum: ['cut', 'dissolve', 'fade', 'wipe', 'iris'] }), tdur: num('The transition’s length (s).', { minimum: 0 }), focal: num('Focal length (mm, default 35).', { minimum: 4, maximum: 400 }), move: str('Its move (default static).', { enum: ['static', 'dolly', 'truck', 'crane', 'orbit'] }), travel: num('Dolly, truck or crane travel (m).'), speed: num('Orbit speed (°/s).'), grade: str('Its colour grade (Neutral, Warm, Cool, Teal & orange, Bleach bypass, Black & white…).'), grain: num('Film grain 0..1.', { minimum: 0, maximum: 1 }), vignette: num('Vignette 0..1.', { minimum: 0, maximum: 1 }), bloom: num('Bloom 0..2.', { minimum: 0, maximum: 2 }), dof: { type: 'boolean', description: 'Depth of field (focused on the target).' }, fstop: num('Aperture (f-stop).', { minimum: 1, maximum: 22 }), shake: num('Handheld shake 0..1.', { minimum: 0, maximum: 1 }), first: { type: 'boolean', description: 'true: the timeline cleared first (its shots taken off, their cameras too): the first of a new cut.' } }, ['name', 'position', 'target']),
  },
  { name: 'newScene', kind: 'edit', title: 'A new scene', description: 'Start a new, empty scene (as File › New): its name, its world’s size and voxel, the ground; then build it with placeObject (a terrain first), paintTerrain, placeForest. Undo brings the old one back.', input: obj({ name: str('Its name.'), description: str('What it is about.'), size: V3('The world’s size [x, y, z] (m; default [60, 14, 60]).'), voxel: num('The voxel (m; default 0.25).', { minimum: 0.05, maximum: 1 }), ground: str('The ground under all (default soil).', { enum: ['soil', 'concrete', 'sand', 'none'] }) }, ['name']) },
  { name: 'loadScene', kind: 'edit', title: 'Open a scene file', description: 'Open a scene from its file (what exportScene gave, a .scene.json: its world, weather, objects, film), in place of the open one. Undo brings the old one back.', input: obj({ file: { type: 'object', description: 'The scene file (format fireSim.scene) or a scene description.' } }, ['file']) },
  { name: 'newAgent', kind: 'edit', title: 'A new agent', description: 'A new agent in the library (as the Rig’s + New agent…): its name, its kind (human, dog, animal, vehicle), what it starts from: another agent of the library (a copy: his body, looks, kit and skills) or a preset (listAgents); a dog’s breed (shepherd, malinois, labrador, husky…).', input: obj({ name: str('Its name (made unique if taken).'), kind: str('Its kind (default: the kind of what it starts from, else human).', { enum: AGENT_KINDS }), from: str('The agent it starts from (its name; a copy of him).'), breed: str('A dog’s breed (models/dog.js: shepherd, malinois, labrador, husky, wolf…).'), notes: str('What he is, in a few words.') }, ['name']) },
  { name: 'deleteAgent', kind: 'edit', title: 'Delete an agent', description: 'Take an agent out of the library (the groups that name him keep their copies of him where they were placed; undo brings him back).', input: obj({ name: str('The agent’s name.') }, ['name']) },
  {
    name: 'designBody', kind: 'edit', title: 'Design a body', description: 'A human’s body designed from the inside out (the Rig’s Body design): start from a whole design or a random body, then his skeleton’s proportions (bones: factors of the average man’s, sim/body.js: head, neck, chest, waist, torsoW, shoulders, hips, upperArm, foreArm, hand, thigh, shin, foot and their widths), his build and body fat, muscle per group (volume −1..1, definition 0..1), fat per region (× the average share), age, posture, his left against his right, the skin (veins, tendons; scars as segments on him). The fields given are changed, the rest kept.',
    input: obj({ name: NAME, design: str('Start from a whole design.', { enum: BODY_DESIGNS }), random: obj({ seed: int('Its seed (the same seed, the same body).'), sex: str('man or woman (left out: drawn).', { enum: ['man', 'woman'] }) }, [], 'Start from a random body within plausible ranges.'), reset: { type: 'boolean', description: 'true: the average man first (his brush sculpt kept).' }, bones: { type: 'object', description: 'Skeleton factors (1: the average man’s), e.g. { shoulders: 1.08, thigh: 1.03 }.' }, build: num('Every muscle together (−1 wasted, 0 average, 1 a bodybuilder).', { minimum: -1, maximum: 1 }), definition: num('Every muscle’s definition (0..1).', { minimum: 0, maximum: 1 }), fat: num('Body fat (a fraction: 0.04..0.45; 0.18 the average man).', { minimum: 0.04, maximum: 0.45 }), age: num('The skin’s age and sag (0..1).', { minimum: 0, maximum: 1 }), muscle: { type: 'object', description: `Per group (${MUSCLE_GROUPS.join(', ')}): { v: volume −1..1, d: definition 0..1 }.` }, fatRegions: { type: 'object', description: `Per region (${FAT_REGIONS.join(', ')}): × the average share (0..2; chest to 3).` }, posture: { type: 'object', description: 'stoop 0..1, sway −1..1, head 0..1, lean −1..1.' }, asym: { type: 'object', description: 'arm −0.08..0.08, armW −0.2..0.2, legW −0.15..0.15 (+ his left the larger).' }, skin: obj({ veins: num('0..1 (left out: by his leanness).', { minimum: 0, maximum: 1 }), tendons: num('0..1.', { minimum: 0, maximum: 1 }), scars: { type: 'array', items: { type: 'array', items: { type: 'number', description: 'm' }, description: '[x1, y1, z1, x2, y2, z2, width] in his bind pose (m: feet at 0, facing +z)' }, maxItems: 4, description: 'Scars, each a segment on him.' } }, [], 'The skin’s details.') }),
  },
  {
    name: 'sculptBody', kind: 'edit', title: 'Sculpt a body', description: 'Brush strokes on a human’s skin (the Rig’s sculpt mode, sim/bodySculpt.js): push, pull, smooth, inflate, pinch, flatten, crease; each stroke at a part of him (a bone: head, neck, chest, spine, hips, upperArmL/R, foreArmL/R, handL/R, thighL/R, shinL/R, footL/R) seen from a side (front, back, left, right), offset from it (m, his frame: x his left, y up, z forward), a radius, a strength, dabs along a line; mirrored across his middle unless symmetry is false. Kept in his body’s sculpt (it skins and animates with him). Needs the editor’s Rig.',
    input: obj({ name: NAME, strokes: { type: 'array', minItems: 1, maxItems: 40, items: obj({ brush: str('The brush.', { enum: SCULPT_BRUSHES }), at: str('The bone it is at (e.g. chest, foreArmL, head).'), side: str('Seen from (default front).', { enum: ['front', 'back', 'left', 'right'] }), offset: V3('From the bone’s joint (m, his frame).'), along: V3('The stroke drawn along this (m, his frame; left out: one place).'), dabs: int('Dabs along it (default 1; at most 24).', { minimum: 1, maximum: 24 }), radius: num('The brush’s radius (m, default 0.04).', { minimum: 0.005, maximum: 0.3 }), strength: num('Its strength (0..1, default 0.5).', { minimum: 0, maximum: 1 }) }, ['brush', 'at'], 'A stroke.'), description: 'The strokes, in order.' }, symmetry: { type: 'boolean', description: 'Mirrored across his middle (default true).' } }, ['strokes']),
  },
  { name: 'setAgentLooks', kind: 'edit', title: 'An agent’s looks', description: 'An agent’s looks (getAgent shows them): skin (light, medium, tan, dark), hair (none, short, long, ponytail, beard), hairColour, beard (clean, stubble, full), age, tattoos, garment…; his groom (groom: { regions: { scalp, brows, beard, body: { len (m), dens, clump, curl, lie (0..1), root, tip (#rrggbb) } } }: his hair’s length, density and colour, the beard, the brows, body hair); his face (face: the face sculpt’s sliders, e.g. { jaw: 0.3, noseWidth: -0.2, cheekbones: 0.4, iris: "#4f7a4a" }; listLooks lists them); a dog’s (dog: { breed, size, markings, tracking, hunting, guarding, search }). The fields given are changed; groom and face are merged into his own.', input: obj({ name: NAME, looks: { type: 'object', description: 'The looks’ fields to change (groom and face merged).' }, dog: { type: 'object', description: 'A dog’s fields.' } }) },
  { name: 'dressAgent', kind: 'edit', title: 'Dress an agent', description: 'A human’s clothes cut by patterns on his body (the Rig’s 👕 Cloth: sim/clothPattern.js): garments from their templates (tshirt, shirt, jacket, coat, smock, trousers, cargo, breeches, skirt, dress, waistcoat, periodCoat, cloak, hood, tabard, apron, scarf, boots, gloves…), each in a cloth (cotton, wool, leather, canvas, denim, silk, nylon), its colours and print (plain, stripes, check, camo, dots, herringbone, cross), its ease (looser +, tighter −) and layer. They drape on his body as it is.', input: obj({ name: NAME, garments: { type: 'array', maxItems: 12, items: obj({ template: str('The garment’s template.'), material: str('Its cloth.'), colour: str('#rrggbb.'), colour2: str('A print’s second colour (#rrggbb).'), print: str('Its print.'), ease: num('Looser (+) or tighter (−), −0.1..0.5.', { minimum: -0.1, maximum: 0.5 }), layer: int('Its layer (0 next to the skin … 9).', { minimum: 0, maximum: 9 }), name: str('Its name.') }, ['template'], 'A garment.'), description: 'The garments (an empty list: none).' }, keep: { type: 'boolean', description: 'true: added to what he wears; default: in place of it.' } }, ['garments']) },
  { name: 'setAgentSkills', kind: 'edit', title: 'An agent’s skills', description: 'A human’s skill tree (listSkills): a preset (his archetype’s nodes up to a level), nodes added (with what they need first) or taken away (with what needs them).', input: obj({ name: NAME, preset: obj({ archetype: str('An archetype (soldier, medic, civilian, knight…).'), level: str('recruit, regular, veteran or elite.', { enum: ['recruit', 'regular', 'veteran', 'elite'] }) }, [], 'Start from a preset tree.'), add: { type: 'array', items: str('A node id.'), description: 'Nodes to learn.' }, remove: { type: 'array', items: str('A node id.'), description: 'Nodes to forget.' } }) },
  { name: 'makeGroup', kind: 'edit', title: 'Make a group', description: 'A group in the 👥 Groups library (made, or the one of that name changed): its kind (squad, patrol, crew, pack, herd…), side (friend, enemy, neutral), members ([{ agent, count }] of the library: humans and dogs; or [{ species, count }]), formation ({ shape: line, wedge, column, circle, herd; spacing m; facing °}), behaviour ({ mode: tactics, patrol, follow, hold…; route: [[x, z, wait]] for a patrol, in the group’s frame; follow }), notes. placeGroup puts it in the scene.', input: obj({ name: str('Its name.'), kind: str('Its kind.', { enum: GROUP_KINDS }), side: str('Its side.', { enum: ['friend', 'enemy', 'neutral'] }), members: { type: 'array', items: { type: 'object', description: '{ agent: name, count } or { species, count }' }, description: 'Its members.' }, formation: { type: 'object', description: '{ shape, spacing, facing }' }, behaviour: { type: 'object', description: '{ mode, route: [[x, z, wait]], follow, threat: [x, z] }' }, notes: str('What it is, in a few words.') }, ['name']) },
  { name: 'placeGroup', kind: 'edit', title: 'Place a group', description: 'A group of the 👥 Groups library put into the scene (one object that expands into its members, in its formation, with its behaviour; its agents’ definitions copied in, so the scene stands on its own).', input: obj({ group: str('The group’s name.'), x: num('x (m).'), z: num('z (m).'), rotation: num('Its turn (degrees).') }, ['group', 'x', 'z']) },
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
