/**
 * The assistant's studio tools (PLAN3 FR; editor/assistantTools.js's table, its "studio" part): what an AI client
 * needs to make a scene from nothing and people in it, through the editor's own data and commands, each edit
 * previewed and applied as one undo step as the other tools are (editor/assistantApi.js mixes these in):
 *
 *  - a new scene (newScene; then the terrain, the house: placeObject, paintTerrain, placeForest), the scene as its
 *    file (exportScene);
 *  - people: a new agent (newAgent: a copy of another, a dog of a breed), his body designed (designBody:
 *    sim/bodyDesign.js's handles: a design, a random body, bones, build, fat, muscle per group, fat per region,
 *    age, posture, asymmetry, the skin), brushed (sculptBody: the Rig's sculpt mode, sim/bodySculpt.js), his looks
 *    (setAgentLooks: groom and face merged), his clothes cut by patterns (dressAgent: sim/clothPattern.js), his skill
 *    tree (setAgentSkills, listSkills);
 *  - groups (makeGroup, placeGroup: ai/groups.js, library/models/agentGroup.json);
 *  - seeing it (showAgent: an agent on the Rig's stage by his layers, his level of detail, a shot; setCamera) and a
 *    movie of it (record, wait, getRecording: cinema/recorder.js on the movie's own clock).
 *
 * The plans (edits) run on what assistantApi's target() gives them: the agents' or the groups' library (a copy for a
 * preview), or the scene; the methods (read, view) on the editor.
 */
import { toolNamed } from './assistantTools.js';
import { setWiperMode, setRearWiper, wiperStatus, wiperBlades } from '../sim/carWipers.js';

const r2 = (v) => Math.round(v * 100) / 100;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const nextFrame = () => new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

/** The libraries these edit (their own undo entries). */
export const STUDIO_LIBRARY = { newAgent: 'agents', deleteAgent: 'agents', designBody: 'agents', sculptBody: 'agents', setAgentLooks: 'agents', dressAgent: 'agents', wearGarment: 'agents', kitItem: 'agents', setAgentSkills: 'agents', makeGroup: 'groups', setFactions: 'factions' };

/** The movie last recorded: { bytes, mime, seconds, frames, mode } (getRecording reads it). */
let lastMovie = null;

/**
 * FEAT-197: splat { object } — a throw at a library object in 📦 Objects, as its Physics › Splat it does (objects/splatTool.js:
 * a stand-in shows it, the object itself unchanged): the object named (an id or name; 'open': the one open) opened there,
 * a fluid (or a bucket, rain, snow) from a side at its middle, wait s of its time passed at once (× speed).
 */
async function splatObject(api, a) {
  const { docOf } = await import('./assistantObjects.js');
  const { st, D } = await docOf(api, a.object === 'open' ? {} : { object: a.object });
  const T = st.splat;
  if (!T) throw new Error('No Splat tool in this 📦 Objects.');
  const S = T.state;
  const map0 = T.ensure();
  if (!map0) throw new Error(`${D.entry.name}: nothing to throw at (no mesh shown).`);
  if (a.reset) (map0.clear(), (S.rainLeft = 0));
  if (a.speed != null) S.speed = Math.max(0, +a.speed || 0);
  if (a.amount != null) S.amount = Math.max(0.05, Math.min(2, +a.amount || 0));
  if (a.spread != null) S.radius = Math.max(0.01, Math.min(2, Math.tan(Math.min(1.2, +a.spread || 0)) * 0.7));
  if (a.colour && /^#?[0-9a-f]{6}$/i.test(a.colour)) S.colour = '#' + a.colour.replace('#', '');
  let hits = [];
  const what = a.preset === 'bucket' ? 'bucket' : a.fluid === 'rain' ? 'rainShower' : a.fluid ?? null;
  if (what) {
    S.what = what;
    const side = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0] }[a.side ?? 'front'] ?? [0, 0, 1];
    hits = T.throwAt(null, side) ?? [];
  }
  const t = Math.max(0, Math.min(600, a.wait ?? 0));
  if (t > 0) T.advance(t * S.speed);
  const { surfaceReadout } = await import('../sim/surfaceTrace.js');
  return { object: D.entry.name, hits: hits.length, readout: surfaceReadout(T.map()), speed: S.speed, note: 'a stand-in shows it in 📦 Objects (the object unchanged); splat { object, reset: true } cleans it.' };
}
/**
 * FEAT-243: splat { animal } — a throw at a creature on the Rig's stage (a dog, an animal, an ape or a monkey: its coat's
 * own trace map, rig/creatureSplat.js): animal the agent's name (listAgents; its stand-in put on the stage) or 'open'
 * (the one there now); a preset (the man's, scaled to it) or a fluid from a side at its middle; wait s.
 */
async function splatAnimal(api, a) {
  const ed = api.ed;
  if (a.animal !== 'open') {
    const { ensureLibrary } = await import('../ai/agents.js');
    const lib = ensureLibrary(api.o.storage);
    const want = String(a.animal);
    // (its name; else the first of that kind: a breed, a species, a creature's type)
    const A = lib.find((q) => q.name === want) ?? lib.find((q) => [q.dog?.breed, q.animal?.species, q.creature?.type].includes(want));
    if (!A) throw new Error(`No creature agent "${want}" (listAgents: a dog, an animal or a creature).`);
    if (!['dog', 'animal', 'creature'].includes(A.kind)) throw new Error(`${A.name} is a ${A.kind}: splat { animal } is for a dog, an animal or a creature (an ape, a monkey).`);
    if (ed.mode !== 'rig' || ed.rigAgent !== A.name) await ed.selectAgent(A.name);
  }
  await api.rigStage(true);
  for (let k = 0; k < 600 && !globalThis.__rigSplat?.creature; k++) await nextFrame();
  const S = globalThis.__rigSplat;
  if (!S?.creature) throw new Error('No creature on the Rig’s stage (splat { animal: <its agent> } puts one there).');
  if (a.reset) S.reset();
  if (a.speed != null) S.speed = a.speed;
  let r = { hits: 0 };
  if (a.preset || a.fluid) {
    const o = { amount: a.amount ?? 0.4, spread: a.spread ?? 0.15, side: a.side ?? 'left' };
    if (a.colour && /^#?[0-9a-f]{6}$/i.test(a.colour)) o.colour = [0, 2, 4].map((i) => parseInt(a.colour.replace('#', '').slice(i, i + 2), 16) / 255);
    r = S.throw(a.preset ? { preset: a.preset, ...(a.amount != null ? { amount: a.amount } : {}), ...(a.spread != null ? { spread: a.spread } : {}) } : { fluid: a.fluid === 'rain' ? 'water' : a.fluid, ...o });
  }
  const t = Math.max(0, Math.min(60, a.wait ?? 0));
  if (t > 0) await new Promise((res) => setTimeout(res, t * 1000));
  return { animal: a.animal, hits: r.hits ?? 0, readout: S.readout(), speed: S.speed, note: 'its coat keeps it (wet, mud, stains, sand); screenshot to see it; splat { animal, reset: true } cleans it.' };
}
let recorder = null;

function agentIn(T, a, api, kinds = null) {
  const name = a.name ?? api.ed.rigAgent;
  const i = T.lib.findIndex((q) => q.name === name);
  if (i < 0) throw new Error(name ? `No agent "${name}" (listAgents lists them; newAgent makes one).` : 'Which agent? Give his name (listAgents).');
  if (kinds && !kinds.includes(T.lib[i].kind)) throw new Error(`${name} is a ${T.lib[i].kind}: this is for a ${kinds.join(' or ')}.`);
  return { A: T.lib[i], i, name };
}

/** A group's faction (FEAT-268): one of the factions file's, or neutral; else an error naming them. */
async function checkFaction(f) {
  const { isFaction } = await import('../ai/groups.js');
  const { FACTION_IDS } = await import('../ai/factions.js');
  if (!isFaction(f)) throw new Error(`faction: one of neutral, ${FACTION_IDS.join(', ')} (listFactions; setFactions adds one).`);
}

/* ------------------------------------------------------------------ read and view */

export const studioMethods = {
  /** The factions (FEAT-268): each one's id, name, kind and flag colour, how each pair starts (src/files/rules/factions.json, the browser's edits). */
  async listFactions() {
    const F = await import('../ai/factions.js');
    const d = F.loadFactions(this.o.storage);
    const ids = Object.keys(d.factions);
    const pairs = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const is = F.fileRelationOf(ids[i], ids[j]);
      if (is !== d.relations.default) pairs.push({ a: ids[i], b: ids[j], is });
    }
    return { factions: ids.map((id) => ({ id, name: d.factions[id].name, kind: d.factions[id].kind, ...(d.factions[id].colour ? { colour: d.factions[id].colour } : {}), ...(d.factions[id].hostile ? { hostile: true } : {}) })), default: d.relations.default, pairs, note: 'neutral: nobody’s. A group’s faction: makeGroup, editGroup { faction }. A story’s action { relation: { a, b, is } } changes a pair while the game runs.' };
  },
  async listSkills({ query } = {}) {
    const { DISCIPLINES } = await import('../ai/skills.js');
    const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const [d, D] of Object.entries(DISCIPLINES)) {
      const nodes = Object.entries(D.nodes)
        .filter(([id, n]) => words.every((w) => `${d} ${D.label} ${id} ${n.label}`.toLowerCase().includes(w)))
        .map(([id, n]) => ({ id, label: n.label, tier: n.tier, ...(n.requires?.length ? { requires: n.requires } : {}), acts: n.acts }));
      if (nodes.length) out.push({ discipline: d, label: D.label, nodes });
    }
    return { disciplines: out, presets: 'setAgentSkills { preset: { archetype, level } } (archetypes: soldier, civilian, rescue, climber, pirate, jetPilot, reveller, knight, king, magician, kungfu, samurai, legionary, phalangite…)' };
  },
  async listLooks() {
    const [{ LOOKS }, F, G, P, { BREEDS }, { BODY_FIELDS }] = await Promise.all([import('../ai/agents.js'), import('../sim/faceSculpt.js'), import('../sim/groom.js'), import('../sim/clothPattern.js'), import('../files/creatures.js'), import('../sim/body.js')]);
    const T = await import('../people/body/teethSet.js');
    const TG = await import('../people/body/tongueSet.js');
    const HP = await import('../objects/headPreset.js');
    const FI = await import('../sim/faceIdentity.js');
    const AY = await import('../sim/ageYears.js');
    const NT = await import('../sim/neckTurn.js');
    const HJ = await import('../sim/headJewellery.js');
    const FS = await import('../sim/faceScars.js');
    const BS = await import('../sim/bodyScars.js');
    const TV = await import('../sim/teethVary.js');
    const { JEWELLERY } = await import('../ai/agentKit.js');
    const HM = await import('../sim/hairMask.js');
    const MS = await import('../sim/measure.js');
    return {
      // (FEAT-355: age in years: sim/ageYears.js, src/files/rules/ageYears.json)
      looks: Object.fromEntries(Object.entries(LOOKS).map(([k, f]) => [k, k === 'age' ? { label: 'Age (years: grey, lined, sagging as he ages)', value: AY.yearsOf(f.value), min: AY.AGE_YEARS.from, max: AY.AGE_YEARS.to } : { label: f.label, value: f.value, ...(f.options ? { options: f.options } : {}), ...(f.min !== undefined ? { min: f.min, max: f.max } : {}) }])),
      groom: { regions: G.HUMAN_REGIONS, fields: { len: 'length (m, 0..1.2)', dens: 'density 0..1', clump: '0..1', curl: '0..1', lie: 'how flat it lies 0..1', root: '#rrggbb', tip: '#rrggbb' }, hairStyles: Object.keys(G.HAIR_STYLES), beardStyles: Object.keys(G.BEARD_STYLES), moustacheStyles: Object.keys(G.MOUSTACHE_STYLES), moustache: 'looks.moustache: a moustache of its own (alone on a clean face, or with a beard: then groom.regions.moustache its fields); its guides in 🧵 Strands' },
      face: { sliders: Object.fromEntries(Object.entries(F.FACE_FIELDS).map(([k, f]) => [k, { label: f.label, min: f.min, max: f.max }])), identity: { use: 'these sliders move the realistic head through its identity modes (src/files/rules/faceIdentity.json; the same mapping the head uses), each mode at most limit standard deviations; noseWidth, noseBridge, noseTip and cheekbones move it by shape modes (src/files/rules/headShape.json sliders); the other face sliders are painted and shaped by the shader', limit: FI.FACE_IDENTITY.limit, sliders: Object.fromEntries(FI.identitySliders().map((k) => [k, { modes: FI.sliderModes(k).length, fit: FI.FACE_IDENTITY.sliders[k].fit }])) }, makeHuman: { use: 'face: { mhEyes: true, mhTeeth: true }: MakeHuman\'s CC0 eyes and teeth on the realistic head in place of its own, close up; the iris his colour, the teeth painted from his teeth sliders, set and missing ones' }, colours: F.FACE_COLOURS, irises: F.IRISES, pupilRatio: { use: 'his pupil as a share of the iris (none: the eye\'s own)', min: F.PUPIL_RATIO.min, max: F.PUPIL_RATIO.max, default: F.PUPIL_RATIO.base }, turn: { use: 'his look limits (rad; none: these): { yaw, up, down }', default: NT.NECK_TURN.look.max, range: { yaw: NT.NECK_TURN.look.person.yaw, up: NT.NECK_TURN.look.person.up, down: NT.NECK_TURN.look.person.down } }, presets: F.FACE_PRESET_KEYS, heads: { ids: HP.HEAD_PRESET_IDS, use: 'face: { head: <id> } (setAgentLooks): the realistic head to start from (a man, a woman, older, younger, broader, leaner); the face sliders on top; a preset with a body of its own brings it (the woman\'s head the woman\'s body; designBody adjusts it after)', bodies: Object.fromEntries((await Promise.all(HP.HEAD_PRESET_IDS.map(async (id) => [id, (await HP.loadHeadPreset(id))?.body ?? null]))).filter(([, b]) => b)) }, teethSets: { ids: T.TEETH_SET_IDS, use: 'face: { teeth: <id> } (or sculptFace { teeth }); the teeth sliders and missing (0..19: the front 20, ten a row from his right) over it; missingBack: the molars behind them by slot (0..2, 13..18, 29..31), so any of the 32 can be missing' }, braces: { styles: Object.fromEntries(Object.entries(TV.BRACES_STYLES).map(([k, B]) => [k, B.label])), use: 'face: { braces: <style> } (null: none): dental braces, a bracket on each present tooth from first molar to first molar and a wire a row' }, teethVary: { sliders: Object.keys(TV.TEETH_VARY_FIELDS), each: { use: 'face: { teethEach: { <slot 0..31: each row from his right, 0..15 upper>: { turn, along, out, tilt, len } } }: a tooth of his own, each -1..1', keys: TV.EACH_KEYS }, presets: Object.fromEntries(Object.entries(TV.TEETH_PRESETS).map(([k, P]) => [k, { label: P.label, face: P.face }])) }, tongueSets: { ids: TG.TONGUE_SET_IDS, use: 'face: { tongue: <id> } (or sculptFace { tongue }): its shape, colour and motions (flick, pant, lick, shot, curl)' } },
      garments: { templates: Object.fromEntries(Object.entries(P.CLOTH_TEMPLATES).map(([k, t]) => [k, t.label])), cloths: P.CLOTH_MATERIAL_KEYS, prints: P.PRINTS },
      dogBreeds: Object.fromEntries(Object.entries(BREEDS).map(([k, b]) => [k, b.label])),
      bones: Object.fromEntries(Object.entries(BODY_FIELDS).map(([k, f]) => [k, { label: f.label, min: f.min, max: f.max }])),
      // (FEAT-514, WP-MEASURE: his girths and lengths, sim/measure.js, src/files/rules/measure.json)
      measurements: { use: 'designBody { measurements: { <key>: cm } }: his body sized to them (his sliders moved: the height by the long bones, the head by its size, the frame\'s widths, the waist by his fatness; a target out of reach: the nearest, said); designBody { measure: true } (or measurements given): his measurements (cm) read from his body at rest in its result', sizable: MS.SIZABLE, all: Object.fromEntries(MS.MEASURE_KEYS.map((k) => [k, { label: MS.measureDef(k).label, kind: MS.GIRTHS[k] ? 'girth' : 'length', ...(MS.measureDef(k).sex ? { sex: MS.measureDef(k).sex } : {}) }])), averages: { source: MS.MEASURE.reference.source, male: Object.fromEntries(Object.entries(MS.MEASURE.reference.male).map(([k, v]) => [k, v[0]])), female: Object.fromEntries(Object.entries(MS.MEASURE.reference.female).map(([k, v]) => [k, v[0]])) } },
      // (FEAT-368: the head jewellery library and the face's scars, sim/headJewellery.js, sim/faceScars.js)
      jewellery: { use: 'looks.jewellery: a list of model ids (one a kind\'s place; "id@point" at a point of its kind\'s points, e.g. "ring-signet@indexR1", "wrist-cuff@wristR"; "id:metal" for its own metal; several rings at once, one entry a finger, e.g. ["ring-band@indexL1", "ring-signet@middleL1", "ring-stone@ringL1"]; "~over" or "~under" after a necklace, bracelet or arm band: worn over the clothes, on them, or under them, tucked and hidden where they cover it, e.g. "neck-pendant~under", "wrist-cuff@wristR~over"; else its kind\'s way: layers; in the hair (FEAT-459): haircrown, hairband, hairclip at its points, hairtie round a ponytail, bun or braids, the hair pressed under them) and the old kinds; looks.metal over the models\' own', layers: HJ.JEWEL_LAYERS.kinds, points: Object.fromEntries(Object.entries(HJ.JEWEL_KINDS).filter(([, K]) => K.points).map(([k, K]) => [k, K.points])), kinds: Object.fromEntries(Object.entries(HJ.JEWEL_KINDS).map(([k, K]) => [k, Object.fromEntries(K.models.map((id) => [id, HJ.jewelName(id)]))])), metals: Object.keys(HJ.JEWEL_METALS), oldKinds: Object.keys(JEWELLERY) },
      // (FEAT-417: where hair grows, painted per zone: sim/hairMask.js, src/files/rules/hairMask.json; paintHair, setHairZone)
      hairZones: { use: 'paintHair paints a zone (grow, shave, erase) at a preset or a spot; setHairZone makes one and sets its properties. Built-in zones keep their formula, the paint adds or takes away; scalp, brows and beard: setHairZone sets their len, dens, clump, curl, lie and colours in their groom region, thick and rootDark their own. Head frame: m, x his left, y up from the eyes, z forward; body zones: the bind pose (m, x his left).', builtIn: HM.BUILT_IN_ZONES, bases: Object.fromEntries(Object.entries(HM.HAIR_MASK.bases).filter(([, B]) => !B.creature).map(([k, B]) => [k, { frame: B.frame, len: B.len, strandsPerCm2: B.perCm2 }])), props: { len: 'm (by its base)', ...Object.fromEntries(Object.entries(HM.HAIR_MASK.props).map(([k, r]) => [k, r])), root: '#rrggbb', tip: '#rrggbb', flow: HM.HAIR_MASK.flows }, presets: Object.fromEntries(Object.entries(HM.HAIR_PRESETS).map(([k, P]) => [k, { label: P.label, zone: P.zone, base: P.base, ...(P.op ? { op: P.op } : {}) }])) },
      faceScars: { use: 'looks.face.scars: [{ x, y (head-local m: x his left, y up from the eyes), len, w (m), rot (deg, 0 across), age (0 fresh red .. 1 pale silver) }]', max: FS.SCAR_MAX, range: FS.FACE_SCARS.range },
      // (FEAT-462 WP-BODYSCARS: scars on the body, sim/bodyScars.js)
      bodyScars: { use: 'looks.bodyScars: [{ zone, x, y, z (a bind-pose point on his skin, m: x his left, y up, z ahead), len, w (m), rot (deg about the skin\'s normal: 0 round the limb or across the trunk, 90 along it), age (0 fresh red .. 1 old, pale and sunken) }]; the skin\'s four slots shared with wounds and bruises', max: BS.BODY_SCAR_MAX, zones: Object.fromEntries(Object.entries(BS.BODY_SCARS.zones).map(([k, Z]) => [k, Z.label])), range: BS.BODY_SCARS.range },
    };
  },
  async exportScene({ id } = {}) {
    const { toSceneFile } = await import('../files/sceneFile.js');
    const C = this.ed.ctx;
    return toSceneFile(C.scene, { weather: C.weather?.(), ...(id ? { id } : {}) });
  },
  listPeople({ near, radius } = {}) {
    const w = this.ed.ctx.sim?.world;
    if (!w) return { people: [], dogs: [], animals: 0, note: 'No world built.' };
    const pos = (p) => (p ? p.slice(0, 3).map(r2) : null);
    const ok = (p) => !near || !p || Math.hypot(p[0] - near[0], p[2] - near[1]) <= (radius ?? 15);
    const people = (w.enemies ?? []).filter((e) => ok(e.p)).map((e) => ({ name: e.name ?? e.id ?? null, ...(e.group ? { group: e.group } : {}), side: e.side ?? null, at: pos(e.p), anim: e.anim ?? null, ...(e.actTask ? { task: e.actTask } : {}), ...(e.dead ? { dead: true } : {}) }));
    const dogs = (w.dogs ?? []).filter((d) => ok(d.p)).map((d) => ({ name: d.name ?? null, breed: d.breed, ...(d.group ? { group: d.group } : {}), order: d.mode ?? null, at: pos(d.p), anim: d.anim ?? null }));
    return { people, dogs, animals: (w.animals ?? []).length };
  },
  /**
   * FEAT-355: someone looks at a person (followed as he moves: e.lookAtWho), a scene object (its middle), a point or the
   * camera (operator/faceAnim.js attendOf; his eyes first, his head and neck within his reach, his body past it:
   * operator/rig.js turnHead); off: his own glances again. A person in the running world, else the Rig's human (a point or
   * the camera).
   */
  async lookAt(a = {}) {
    const w = this.ed.ctx.sim?.world;
    const people = w?.enemies ?? [];
    const low = (v) => String(v ?? '').trim().toLowerCase();
    const find = (n) => people.find((e) => low(e.name ?? e.id) === low(n)) ?? null;
    const e = find(a.who);
    let point = null, whom = null, cam = false, what = null;
    if (!a.off) {
      if (Array.isArray(a.point)) (point = a.point.slice(0, 3)), (what = 'the point');
      else if (Number.isInteger(a.id)) {
        const o = this.ed.ctx.scene?.objects?.[a.id];
        if (!o) throw new Error(`No object ${a.id} (getScene).`);
        const x = +o.x || 0, z = +o.z || 0;
        point = [x, (typeof o.y === 'number' ? o.y : this.groundY(x, z)) + 0.5, z];
        what = `object ${a.id} (${o.type})`;
      } else if (low(a.at) === 'camera') (cam = true), (what = 'the camera');
      else if (a.at) {
        whom = find(a.at);
        if (!whom) throw new Error(`No one called "${a.at}" in the world (listPeople).`);
        if (whom === e) throw new Error('He cannot look at himself.');
        what = whom.name ?? a.at;
      } else throw new Error('Look at what: at (a person or camera), id (an object) or point; or off.');
    }
    if (e) {
      e.lookAt = point;
      e.lookAtWho = whom;
      e.lookAtCam = cam;
      return { who: e.name ?? a.who, at: what, ...(point ? { point: point.map(r2) } : {}), note: a.off ? 'his own glances again' : 'his eyes first, then his head within his reach, his body past it' };
    }
    // (the Rig's human: a point or the camera)
    if (this.ed.mode === 'rig' && this.ed.stage) {
      const st = await this.ed.stage('rig');
      const man = st?.selected;
      if (man?.fig && (!a.who || low(man.name) === low(a.who) || low(this.ed.rigAgent) === low(a.who))) {
        if (whom) throw new Error('On the Rig’s stage he looks at a point, an object or the camera.');
        const V = st.camera.position.constructor;
        man.fig.setLookAt(a.off ? null : cam ? st.camera.position : new V(...point));
        return { who: man.name, at: what, rig: true };
      }
    }
    throw new Error(`No one called "${a.who}" in the world (listPeople), nor on the Rig’s stage.`);
  },
  /**
   * FEAT-316, WP-PROPPLAY: a person in the running world plays a Rig clip keyed with objects on a placed one (rig/benchPlayWorld.js:
   * as a task of his, benchPlayTask, walking there first; walk false: put there at once, startObjectPlay); the AI held off him
   * till it is through. No object and no clip: what he can play, the nearest first.
   */
  async playBenchClip(a = {}) {
    const sim = this.ed.ctx.sim, w = sim?.world;
    if (!w) throw new Error('No world running: play (▶) first.');
    const low = (v) => String(v ?? '').trim().toLowerCase();
    const e = (w.enemies ?? []).find((p) => low(p.name ?? p.id) === low(a.who));
    if (!e) throw new Error(`No one called "${a.who}" in the world (listPeople).`);
    const B = await import('../rig/benchPlayWorld.js');
    const choices = B.benchPlayChoices(w, e);
    if (!a.object && !a.anim) return { who: e.name ?? a.who, choices: choices.slice(0, 20), note: choices.length ? 'playBenchClip { who, object, anim } plays one' : 'none: key a clip with an object in the Rig (its sub navigation’s 📦 Objects), then place that object' };
    const opts = { object: a.object ?? null, anim: a.anim ?? null };
    if (a.walk === false) B.startObjectPlay(w, e, opts);
    else B.benchPlayTask(sim, e, opts);
    const P = e.benchPlay ?? e.act ?? {};
    return { who: e.name ?? a.who, object: P.object ?? a.object ?? null, anim: P.anim ?? a.anim ?? null, walk: a.walk !== false, task: e.actTask ?? null, note: 'the AI holds off him till it is through; the object put down on what is under it' };
  },
  /**
   * FEAT-356: a car's wipers in the running world (sim/carWipers.js): the front ones' setting (auto: by the rain on
   * the glass; off, int, slow, fast; once: one sweep) and the rear one's (auto, off, on). The car by its name or its
   * scene object's id; none: the one you drive, else every car with wipers.
   */
  setWipers(a = {}) {
    const w = this.ed.ctx.sim?.world;
    const cars = (w?.cars ?? []).filter((c) => wiperBlades(c).length);
    if (!cars.length) throw new Error('No car with wipers in the running world.');
    const low = (v) => String(v ?? '').trim().toLowerCase();
    const nameOf = (c) => c.obj?.name ?? c.obj?.params?.name ?? c.name ?? c.label ?? null;
    let pick;
    if (a.car != null && a.car !== '') {
      const id = Number(a.car), o = Number.isInteger(id) ? this.ed.ctx.scene?.objects?.[id] : null;
      pick = cars.filter((c) => (o && c.obj === o) || (Number.isInteger(id) && c.owner === id) || low(nameOf(c)) === low(a.car));
      if (!pick.length) throw new Error(`No car "${a.car}" with wipers (getScene: its name or id).`);
      pick = pick.slice(0, 1);
    } else pick = cars.some((c) => c.player) ? cars.filter((c) => c.player) : cars;
    if (a.mode == null && a.rear == null) throw new Error('Give mode (auto, off, int, slow, fast, once) or rear (auto, off, on).');
    for (const c of pick) {
      if (a.mode != null) setWiperMode(c, a.mode);
      if (a.rear != null) setRearWiper(c, a.rear);
    }
    return { cars: pick.map((c) => ({ car: nameOf(c), ...wiperStatus(c) })) };
  },
  /**
   * FEAT-338 (WP-TRACK2 follow-up): a person in the running world set on someone's signs (ai/tracker.js startTrack: from
   * the nearest of them he reads, by his Tracking, to the end or to him); off: called off. whom: player / you, or a
   * person's, dog's or animal's name.
   */
  async trackOrder(a = {}) {
    const sim = this.ed.ctx.sim, w = sim?.world;
    if (!w) throw new Error('No world running: play (▶) first.');
    const T = await import('../ai/tracker.js');
    const low = (v) => String(v ?? '').trim().toLowerCase();
    const e = (w.enemies ?? []).find((p) => !p.dead && low(p.name ?? p.id) === low(a.who));
    if (!e) throw new Error(`No one called "${a.who}" in the world (listPeople).`);
    if (a.off) {
      T.cancelTrack(e);
      e.trackSpec = null;
      return { who: e.name ?? a.who, off: true };
    }
    const target = T.trackTarget(w, a.whom ?? 'player', sim.ai?.player);
    if (!target) throw new Error(`No one called "${a.whom}" to track (listPeople; or player).`);
    if (target === e) throw new Error('He cannot track himself.');
    const r = T.startTrack(sim, e, { target, run: !!a.run });
    if (!r.ok) throw new Error(`${e.name ?? a.who} cannot track: ${r.why}.`);
    return { who: e.name ?? a.who, whom: target === 'player' ? 'player' : target.name ?? a.whom, run: !!a.run, from: r.from ? r.from.map(r2) : null, note: r.from ? 'on the nearest of the signs he reads' : 'none of the signs he reads near him: he looks where he stands and ends at once if there are none' };
  },
  groundAt({ points }) {
    return { points: points.map(([x, z]) => [r2(x), r2(this.groundY(x, z)), r2(z)]) };
  },
  getRecording({ offset = 0, length = 4000000 } = {}) {
    if (recorder) return { recording: true, seconds: r2(recorder.t), frames: recorder.frames, mode: recorder.mode, note: 'record { action: "stop" } first.' };
    if (!lastMovie) return { recording: false, movie: null, note: 'Nothing recorded yet (record { action: "start" }).' };
    const B = lastMovie.bytes;
    const part = B.subarray(Math.min(offset, B.length), Math.min(B.length, offset + length));
    let bin = '';
    for (let k = 0; k < part.length; k += 0x8000) bin += String.fromCharCode.apply(null, part.subarray(k, k + 0x8000));
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(part).toString('base64');
    return { recording: false, mime: lastMovie.mime, bytes: B.length, seconds: lastMovie.seconds, frames: lastMovie.frames, mode: lastMovie.mode, offset, length: part.length, done: offset + part.length >= B.length, base64: b64 };
  },
  /** The Rig's stage, mounted (and shown when show). */
  async rigStage(show = false) {
    const ed = this.ed;
    if (show && ed.mode !== 'rig') await ed.setMode('rig');
    const st = await ed.stage('rig');
    await st.ready;
    return st;
  },
  /** FEAT-197: a throw at the human on the Rig's stage (rig/stage.js __rigSplat; his trace map sim/traceMap.js). */
  async splat(a = {}) {
    if (a.object != null && a.object !== '') return splatObject(this, a);
    if (a.animal != null && a.animal !== '') return splatAnimal(this, a);
    await this.rigStage(true);
    for (let k = 0; k < 120 && !globalThis.__rigSplat?.fig; k++) await nextFrame();
    const S = globalThis.__rigSplat;
    if (!S?.fig) throw new Error('No human on the Rig’s stage (showAgent one first).');
    const { TR_REGIONS, chartPoint, THROWS } = await import('../sim/traceMap.js');
    if (a.reset) S.reset();
    if (a.speed != null) S.speed = a.speed;
    let r = { hits: 0 };
    if (a.preset || a.fluid) {
      const o = { amount: a.amount ?? 0.4, spread: a.spread ?? 0.15 };
      if (a.colour && /^#?[0-9a-f]{6}$/i.test(a.colour)) o.colour = [0, 2, 4].map((i) => parseInt(a.colour.replace('#', '').slice(i, i + 2), 16) / 255);
      if (a.preset) {
        if (!THROWS[a.preset]) throw new Error(`No throw "${a.preset}": ${Object.keys(THROWS).join(', ')}.`);
        r = S.throw({ preset: a.preset, ...(a.amount != null ? { amount: a.amount } : {}), ...(a.spread != null ? { spread: a.spread } : {}) });
      } else {
        // (aimed at the region from the side asked: its surface's point facing that way most)
        const ri = Math.max(0, TR_REGIONS.indexOf(a.region ?? 'chest'));
        const want = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0] }[a.side ?? 'front'] ?? [0, 0, 1];
        let best = null;
        for (let i = 0; i < 24; i++) {
          const c = chartPoint(ri, (i + 0.5) / 24, 0.55);
          const s = c.n[0] * want[0] + c.n[1] * want[1] + c.n[2] * want[2];
          if (!best || s > best.s) best = { s, c };
        }
        const p = best.c.p, n = want;
        r = S.throw({ fluid: a.fluid, ...o, at: p, from: [p[0] + n[0] * 0.8, p[1] + n[1] * 0.8 + 0.05, p[2] + n[2] * 0.8] });
      }
    }
    const t = Math.max(0, Math.min(60, a.wait ?? 0));
    if (t > 0) await new Promise((res) => setTimeout(res, t * 1000));
    return { hits: r.hits ?? 0, readout: S.readout(), speed: S.speed, note: 'screenshot to see it; splat { reset: true } cleans him.' };
  },
  async showAgent(a = {}) {
    const ed = this.ed;
    const { ensureLibrary } = await import('../ai/agents.js');
    const name = a.name ?? ed.rigAgent;
    const A = ensureLibrary(this.o.storage).find((q) => q.name === name);
    if (!A) throw new Error(`No agent "${name}" (listAgents).`);
    // (a dog or an animal: its stand-in on the stage, PLAN3 FT: editor/assistantAuthoring.js showCreature)
    if (A.kind === 'dog' || A.kind === 'animal') return this.showCreature(A, a);
    if (A.kind !== 'human') throw new Error(`${name} is a ${A.kind}: the Rig shows the humans, dogs and animals (a ${A.kind} is seen in the world: placeGroup, setCamera).`);
    try {
      this.creature?.close?.();
    } catch {
      /* (gone already) */
    }
    this.creature = null;
    const S0 = globalThis.window?.rigSculpt;
    if (S0 && (ed.rigAgent !== name || !a.view || a.view === 'figure' || a.view === 'blueprint')) S0.close();
    if (ed.mode !== 'rig' || ed.rigAgent !== name) await ed.selectAgent(name);
    const st = await this.rigStage(true);
    for (let k = 0; k < 40 && st.selected?.name !== name; k++) await nextFrame();
    const man = st.selected;
    if (!man?.fig) throw new Error('The Rig has no figure yet.');
    // (the close rung back before the sculpt mode bakes his meshes: it draws on them)
    if (a.view && a.view !== 'figure' && a.view !== 'blueprint' && man.fig.detail === false && !globalThis.window?.rigSculpt) man.fig.setDetail(true);
    let view = 'figure';
    // (the simple shapes: a capsule on each bone, his hit zones (operator/rig.js ZONES), drawn solid over his bones)
    const { ZONES, showZones } = await import('../operator/rig.js');
    if (a.view === 'shapes') {
      for (const z of ZONES) Object.assign(z.fill, { visible: true, opacity: 0.92, depthTest: true, depthWrite: true, transparent: false }), Object.assign(z.wire, { visible: true, opacity: 0.6, depthTest: true }), (z.fill.needsUpdate = true);
    } else if (this.zonesShown) {
      for (const z of ZONES) Object.assign(z.fill, { transparent: true, depthWrite: false }), (z.fill.needsUpdate = true);
      showZones(false);
    }
    this.zonesShown = a.view === 'shapes';
    if (a.view && a.view !== 'figure' && a.view !== 'blueprint') {
      const S = globalThis.window?.rigSculpt ?? st.openSculpt();
      if (!S) throw new Error('The sculpt mode did not open.');
      await S.ready;
      for (let k = 0; k < 600 && S.waiting; k++) await nextFrame();
      S.setLayerView(a.view === 'shapes' ? 'skeleton' : a.view);
      view = a.view;
    }
    // (the blueprint view: the figure drawn as a blueprint, not a layer: the stage's own style, FEAT-1)
    st.setBlueprint?.(a.view === 'blueprint');
    if (a.view === 'blueprint') view = 'blueprint';
    const fig = st.selected.fig;
    // (the far rung's meshes only on the figure as he is drawn in the world: the sculpt mode's views are its close rung)
    if (a.detail && (view === 'figure' || view === 'blueprint')) {
      await fig.A.loReady;
      fig.setDetail(a.detail !== 'low');
    }
    if (a.clip) st.selected.play?.(a.clip);
    if (a.hold !== undefined) {
      const c = fig.current;
      fig.setPhase(a.hold && c ? c.time / Math.max(1e-3, c.getClip().duration) : null);
    }
    await nextFrame();
    const shot = this.frameShot(st, fig, a);
    await nextFrame();
    await nextFrame();
    // (his body's own meshes, as the ladder swaps them: the person's, the head's, the hands'; not the kit hidden)
    let tris = 0, meshes = 0;
    for (const [m] of fig.lod ?? []) {
      if (!m?.geometry || m.visible === false) continue;
      meshes++;
      tris += (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3;
    }
    return { agent: name, view, detail: fig.detail === false ? 'low' : 'high', shot, triangles: Math.round(tris), meshes, clip: fig.shown ?? null };
  },
  /** The Rig's camera on a figure: the shot's target and distance, turned. */
  frameShot(st, fig, a) {
    const V = st.camera.position.constructor;
    fig.group.updateMatrixWorld(true);
    const at = (b) => (fig.bones[b] ? fig.bones[b].getWorldPosition(new V()) : fig.group.getWorldPosition(new V()));
    const q = fig.group.getWorldQuaternion(new st.camera.quaternion.constructor());
    const fwd = new V(0, 0, 1).applyQuaternion(q).setY(0).normalize();
    const shot = a.shot ?? 'full';
    // (a close-up's distance by the camera's field of view: its subject, span m tall, two thirds of the picture's height;
    // the face forehead to chin, a hand wrist to fingertip)
    const fit = (span) => span / (0.65 * 2 * Math.tan((((st.camera.fov ?? 36) * Math.PI) / 180) / 2));
    const S = {
      full: [at('hips').add(new V(0, -0.02, 0)), 3.4, 0, 0.1],
      threeQuarter: [at('hips'), 3.2, 35, 0.12],
      upper: [at('chest').add(new V(0, 0.08, 0)), 1.5, 15, 0.05],
      face: [at('head').add(new V(0, 0.07, 0)), fit(0.21), 12, 0.0],
      hands: [at('handR'), fit(0.19), 30, 0.15],
      side: [at('hips'), 3.2, 90, 0.08],
      back: [at('hips'), 3.2, 180, 0.12],
      feet: [at('footR').add(at('footL')).multiplyScalar(0.5).add(new V(0, 0.08, 0)), 1.1, 20, 0.3],
    }[shot];
    const [target, dist0, turn0, up] = S;
    const d = a.distance ?? dist0;
    const ang = ((turn0 + (a.turn ?? 0)) * Math.PI) / 180;
    const dir = fwd.clone().applyAxisAngle(new V(0, 1, 0), ang);
    // (framed in the middle of the picture: the sculpt mode shifts it right of its panel, which a screenshot does not have)
    st.camera.clearViewOffset?.();
    st.camera.updateProjectionMatrix?.();
    st.controls.target.copy(target);
    st.camera.position.copy(target).addScaledVector(dir, d).add(new V(0, up * d, 0));
    // (nearer than the orbit's least distance (the Rig's 1 m): the least lowered, else its update holds the camera off
    // at it, a face shot's face a fifth of the picture)
    if (Number.isFinite(st.controls.minDistance) && st.controls.minDistance > d * 0.9) st.controls.minDistance = d * 0.9;
    st.controls.update();
    return { shot, target: target.toArray().map(r2), camera: st.camera.position.toArray().map(r2) };
  },
  /** The view shown: the Rig's stage in the Rig, else the world's. */
  viewNow() {
    const ed = this.ed;
    const rig = ed.mode === 'rig' ? ed.stages?.rig : null;
    if (rig?.renderer) return { kind: 'rig', canvas: rig.renderer.domElement, camera: rig.camera, controls: rig.controls, toWorld: (p) => p, toLocal: (p) => p };
    const v = ed.ctx.view;
    const root = v?.root;
    return {
      kind: 'world',
      canvas: v?.renderer?.domElement,
      camera: v?.camera,
      controls: v?.controls,
      toWorld: (p) => (root ? root.localToWorld(p) : p),
      toLocal: (p) => (root ? root.worldToLocal(p) : p),
    };
  },
  setCamera({ position, target, fov } = {}) {
    const N = this.viewNow();
    if (!N.camera) throw new Error('No view.');
    const V = N.camera.position.constructor;
    if (target && N.controls) N.controls.target.copy(N.toWorld(new V(...target)));
    if (position) N.camera.position.copy(N.toWorld(new V(...position)));
    if (fov) (N.camera.fov = fov), N.camera.updateProjectionMatrix();
    if (N.controls) N.controls.update();
    else if (target) N.camera.lookAt(N.toWorld(new V(...target)));
    const p = N.toLocal(N.camera.position.clone()), t = N.controls ? N.toLocal(N.controls.target.clone()) : null;
    return { view: N.kind, position: p.toArray().map(r2), target: t ? t.toArray().map(r2) : null, fov: N.camera.fov };
  },
  async record(a = {}) {
    if (a.action === 'start') {
      if (recorder) throw new Error('Already recording (record { action: "stop" }).');
      const { startRecording } = await import('../cinema/recorder.js');
      recorder = await startRecording({ source: () => this.viewNow().canvas, width: a.width, height: a.height, fps: a.fps, bitrate: a.bitrate, fixed: a.fixed, codec: a.codec, speed: a.speed });
      return { recording: true, mode: recorder.mode, width: recorder.width, height: recorder.height, fps: recorder.fps, bitrate: recorder.bitrate, speed: recorder.speed };
    }
    if (!recorder) throw new Error('Not recording (record { action: "start" }).');
    if (a.action === 'pause' || a.action === 'resume') {
      recorder.pause(a.action === 'pause');
      return { paused: a.action === 'pause', at: r2(recorder.t), frames: recorder.frames };
    }
    if (a.action === 'speed') {
      recorder.setSpeed(a.speed);
      return { speed: recorder.speed, at: r2(recorder.t), note: 'The page goes this many times as fast as the movie from the next frame (a time-lapse).' };
    }
    if (a.action === 'title') {
      recorder.title(a.text ? { text: a.text, sub: a.sub, dur: a.dur, at: a.at } : null);
      return { title: a.text ?? null, at: r2(recorder.t) };
    }
    const R = recorder;
    recorder = null;
    lastMovie = await R.stop();
    return { recording: false, mime: lastMovie.mime, bytes: lastMovie.bytes.length, seconds: lastMovie.seconds, frames: lastMovie.frames, mode: lastMovie.mode, error: lastMovie.error ?? null, next: 'getRecording { offset } reads it in pieces.' };
  },
  async playMovie({ sequence, stop = false, restart = true } = {}) {
    const D = this.ed.cinema?.director;
    if (!D) throw new Error('No movie player here.');
    if (stop) {
      D.stop();
      return { playing: false };
    }
    const { place, seq } = this.movieOf(this.ed.ctx.scene);
    if (!seq?.clips?.length) throw new Error('The movie has no shots yet (addShot).');
    // (restart false, in Play: the world as it is, the film's script puts its cast where it wants them)
    const C = this.ed.ctx, R = C.restart;
    if (restart === false && this.ed.mode === 'play') C.restart = () => {};
    try {
      await D.playMovie({ sequence });
    } finally {
      C.restart = R;
    }
    const { sequenceDuration } = await import('../cinema/timeline.js');
    return { playing: !!D.active, place: place.name ?? null, sequence: seq.name, seconds: sequenceDuration(seq), shots: seq.clips.length, beats: seq.script?.beats?.length ?? 0 };
  },
  async wait({ seconds = 1, orbit = 0, dolly = 1, ready = false } = {}) {
    // (the scene all in: the page's own measure, main.js sceneReady)
    const isReady = () => { try { return !!(this.ed.ctx.sceneReady ?? globalThis.fire?.sceneReady)?.()?.ready; } catch { return true; } };
    const N = this.viewNow();
    const V = N.camera?.position.constructor;
    const t0 = performance.now();
    const off = N.camera && N.controls ? N.camera.position.clone().sub(N.controls.target) : null;
    let f = 0;
    while (f < 1 && !(ready && isReady())) {
      await nextFrame();
      f = Math.min(1, (performance.now() - t0) / 1000 / Math.max(1e-3, seconds));
      if (off && (orbit || dolly !== 1)) {
        const e = f * f * (3 - 2 * f);
        const o = off.clone().applyAxisAngle(new V(0, 1, 0), (orbit * Math.PI * e) / 180).multiplyScalar(1 + (dolly - 1) * e);
        N.camera.position.copy(N.controls.target).add(o);
        N.controls.update();
      }
      if (!globalThis.requestAnimationFrame) break;
    }
    return { waited: r2((performance.now() - t0) / 1000), ...(ready ? { ready: isReady() } : {}), ...(recorder ? { movieAt: r2(recorder.t) } : {}) };
  },
};

/* ------------------------------------------------------------------ the edits */

export const studioPlans = {
  newScene(a, T) {
    const S = T.scene;
    const size = a.size ?? [60, 14, 60];
    const fresh = { name: a.name, description: a.description ?? '', world: { size: size.map((v) => Math.max(4, Math.min(400, v))), h: a.voxel ?? 0.25, ground: a.ground ?? 'soil' }, objects: [], view: { camera: [size[0] / 2 + 14, 9, size[2] / 2 + 18], target: [size[0] / 2, 1, size[2] / 2] } };
    for (const k of Object.keys(S)) if (k !== 'weather') delete S[k];
    Object.assign(S, fresh);
    if (T.weather) Object.assign(T.weather, { time: 16.5, sunshine: 0.85, rain: 0, fog: 0, windSpeed: 2 });
    return { summary: `A new scene "${a.name}": ${fresh.world.size.join(' × ')} m, voxel ${fresh.world.h} m, ${fresh.world.ground} ground`, select: null };
  },
  async loadScene(a, T) {
    const { readSceneFile, sceneOfFile } = await import('../files/sceneFile.js');
    const read = readSceneFile(a.file);
    const d = await sceneOfFile(read);
    const S = T.scene;
    const W = d.weather;
    delete d.weather;
    for (const k of Object.keys(S)) if (k !== 'weather') delete S[k];
    Object.assign(S, d);
    if (W && T.weather) Object.assign(T.weather, W);
    return { summary: `Open the scene "${read.name ?? d.name ?? 'Untitled'}" (${this.entries(S).length} objects)`, select: null };
  },
  async addShot(a, T) {
    const { MODELS } = await import('../models/index.js');
    const { migrateMovie, addClip, sequenceDuration } = await import('../cinema/timeline.js');
    const P = MODELS.camera?.params ?? {};
    // (motion blur along the camera's own move: the frames-before blur drew the people who walk through the shot as ghosts)
    const params = { name: a.name, look: 'point', focal: a.focal ?? 35, move: a.move ?? 'static', motionBlur: 'velocity' };
    const opt = (k, v) => {
      if (v === undefined) return;
      if (P[k]?.options && !P[k].options.includes(v)) throw new Error(`A camera's ${k} is one of: ${P[k].options.join(', ')}.`);
      params[k] = v;
    };
    opt('grade', a.grade);
    for (const k of ['travel', 'speed', 'grain', 'vignette', 'bloom', 'fstop', 'shake']) opt(k, a[k]);
    if (a.dof !== undefined) params.dof = a.dof;
    const [x, y, z] = a.position;
    const dist = Math.hypot(a.target[0] - x, a.target[1] - (y + this.groundY(x, z)), a.target[2] - z);
    params.focus = r2(Math.max(0.3, dist));
    if (a.move === 'orbit') params.radius = r2(Math.max(0.5, Math.hypot(a.target[0] - x, a.target[2] - z)));
    const node = { type: 'camera', params, x: r2(x), z: r2(z), y: r2(y), rotation: 0, aimPoint: a.target.map(r2) };
    // (the movie's sequence shown, made if the place has none)
    const { place } = this.movieOf(T.scene);
    place.movie = migrateMovie(place.movie);
    const seq = place.movie.sequences[place.movie.active ?? 0];
    if (a.first) {
      const gone = new Set(seq.clips.map((c) => c.camera));
      seq.clips.length = 0;
      T.scene.objects = (T.scene.objects ?? []).filter((o) => !(o.type === 'camera' && gone.has(o.params?.name)));
    }
    const old = (T.scene.objects ?? []).findIndex((o) => o.type === 'camera' && o.params?.name === a.name);
    if (old >= 0) T.scene.objects.splice(old, 1, node);
    else T.scene.objects.push(node);
    const start = a.start ?? sequenceDuration(seq);
    const clip = addClip(seq, a.name, start, a.dur ?? 4, { snap: false });
    if (clip) Object.assign(clip, { transition: a.transition ?? 'cut', ...(a.tdur !== undefined ? { tdur: a.tdur } : {}) });
    return { summary: `A shot "${a.name}" at ${clip?.start ?? start} s for ${a.dur ?? 4} s (${a.focal ?? 35} mm, ${params.move}${a.grade ? `, ${a.grade}` : ''}${a.transition && a.transition !== 'cut' ? `, a ${a.transition} in` : ''})`, ghost: { rings: [[x, z, 0.5]], colour: 0xffc040 }, filmOnly: false, result: { start: clip?.start ?? null, sequence: seq.name, shots: seq.clips.length } };
  },
  async newAgent(a, T) {
    const { newAgent, normalizeAgent, AGENT_PRESETS } = await import('../ai/agents.js');
    let from = '';
    let kind = a.kind;
    if (a.from) {
      const L = T.lib.find((q) => q.name === a.from);
      const P = AGENT_PRESETS.find((q) => q.name === a.from);
      if (!L && !P) throw new Error(`No agent or preset "${a.from}" (listAgents).`);
      from = L ? `l:${a.from}` : `p:${a.from}`;
      kind ??= (L ?? P).kind;
    }
    kind ??= a.breed ? 'dog' : 'human';
    const g = newAgent(T.lib, { name: a.name, kind, from });
    const i = T.lib.indexOf(g);
    if (a.breed && kind === 'dog') {
      const { BREEDS } = await import('../files/creatures.js');
      if (!BREEDS[a.breed]) throw new Error(`No breed "${a.breed}" (${Object.keys(BREEDS).join(', ')}).`);
      g.dog = { ...(g.dog ?? {}), breed: a.breed };
    }
    if (a.notes) g.notes = a.notes;
    // (his base sculpt, PLAN3 FT: his body, looks and clothes from an archetype's sculpt, ai/archetypes.js)
    if (a.sculpt) {
      if (kind !== 'human') throw new Error('sculpt: a human’s.');
      const X = await import('../ai/archetypes.js');
      if (!X.SCULPTS[a.sculpt]) throw new Error(`No sculpt "${a.sculpt}" (${X.SCULPT_KEYS.join(', ')}).`);
      Object.assign(g, { sculpt: a.sculpt, body: X.sculptBody(a.sculpt), looks: X.sculptedLooks(a.sculpt) });
    }
    T.lib[i] = normalizeAgent(g);
    return { summary: `A new ${kind} "${g.name}"${a.from ? ` (a copy of ${a.from})` : ''}${a.sculpt ? `, from the sculpt ${a.sculpt}` : ''}${a.breed ? `, a ${a.breed}` : ''}`, result: { name: g.name } };
  },
  deleteAgent(a, T) {
    const { i, name } = agentIn(T, a, this);
    T.lib.splice(i, 1);
    return { summary: `${name} taken out of the library` };
  },
  async designBody(a, T) {
    const D = await import('../sim/bodyDesign.js');
    const { normalizeBody, BODY_KEYS, POSTURE_FIELDS, ASYM_FIELDS } = await import('../sim/body.js');
    const { normalizeAgent } = await import('../ai/agents.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    let B = A.body ? clone(A.body) : null;
    const did = [], left = [];
    if (a.reset) (B = B?.sculpt ? normalizeBody({ sculpt: B.sculpt }) : null), did.push('the average man');
    if (a.design) {
      if (!D.DESIGNS[a.design]) throw new Error(`No design "${a.design}" (${D.DESIGN_KEYS.join(', ')}).`);
      B = D.designBody(a.design, B);
      did.push(`design ${a.design}`);
    }
    if (a.random) (B = D.randomBody(a.random.seed ?? 1, { sex: a.random.sex ?? null, keep: B })), did.push(`a random ${a.random.sex ?? 'body'} (seed ${a.random.seed ?? 1})`);
    if (a.bones) {
      const ok = Object.entries(a.bones).filter(([k, v]) => BODY_KEYS.includes(k) && Number.isFinite(v));
      for (const k of Object.keys(a.bones)) if (!BODY_KEYS.includes(k)) left.push(`bones.${k}`);
      if (ok.length) (B = normalizeBody({ ...(B ?? {}), ...Object.fromEntries(ok) })), did.push(`bones ${ok.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
    if (a.build !== undefined || a.definition !== undefined) {
      B = D.setBuild(B, a.build ?? D.buildOf(B), a.definition ?? null);
      did.push(`build ${a.build ?? D.buildOf(B)}${a.definition !== undefined ? `, definition ${a.definition}` : ''}`);
    }
    for (const [g, v] of Object.entries(a.muscle ?? {})) {
      if (!D.MUSCLE_GROUPS[g] || !v || typeof v !== 'object') {
        left.push(`muscle.${g}`);
        continue;
      }
      B = D.setGroup(B, g, v);
      did.push(`${g} ${JSON.stringify(v)}`);
    }
    if (a.fat !== undefined) (B = D.setBodyFat(B, a.fat)), did.push(`fat ${Math.round(a.fat * 100)} %`);
    for (const [r, k] of Object.entries(a.fatRegions ?? {})) {
      if (!Number.isFinite(k) || !(r in (await import('../sim/bodyLayers.js')).FAT_REGIONS)) {
        left.push(`fatRegions.${r}`);
        continue;
      }
      B = D.setFatRegion(B, r, k);
      did.push(`${r} fat ×${k}`);
    }
    // (FEAT-355: in years, sim/ageYears.js; an old script's 0..1 as before)
    if (a.age !== undefined) {
      const AY = await import('../sim/ageYears.js');
      const g = AY.ageInput(a.age);
      if (g != null) (B = D.setAge(B, g)), did.push(`age ${AY.yearsOf(g)} years`);
    }
    for (const [k, v] of Object.entries({ ...(a.posture ?? {}), ...(a.asym ?? {}) })) {
      if (!(k in POSTURE_FIELDS || k in ASYM_FIELDS) || !Number.isFinite(v)) {
        left.push(k);
        continue;
      }
      B = D.setPosture(B, k, v);
      did.push(`${k} ${v}`);
    }
    if (a.skin) {
      const { stiffness, ...rest } = a.skin;
      if (Object.keys(rest).length) {
        const L = D.layersFull(B);
        if (rest.veins !== undefined) L.skin.veins = rest.veins;
        if (rest.tendons !== undefined) L.skin.tendons = rest.tendons;
        if (rest.scars) L.skin.scars = rest.scars.filter((s) => s.length === 7 && s.every(Number.isFinite));
        B = normalizeBody({ ...(B ?? {}), layers: L });
        did.push(`skin ${Object.keys(rest).join(', ')}`);
      }
      // (WP-SAVEUNIFORM, 762: his head skin's stiffness, his body's (body.headSkin, sim/headCloth.js: the 🙂 Head tab's slider), in the rules' range)
      if (stiffness !== undefined) {
        const { normalizeHeadSkin, skinStiffOf } = await import('../sim/headCloth.js');
        if (!Number.isFinite(+stiffness) || +stiffness <= 0) left.push('skin.stiffness');
        else {
          const { headSkin, ...b } = B ?? {};
          const hs = normalizeHeadSkin(+stiffness);
          B = normalizeBody({ ...b, ...(hs ? { headSkin: hs } : {}) });
          did.push(`head skin stiffness ×${skinStiffOf(B)}`);
        }
      }
    }
    // (FEAT-514, WP-MEASURE: sized to measurements (cm) on his body's meshes, sim/measure.js solveSizing, operator/measureFig.js;
    // measure: his measurements read back in the result)
    let kit = null;
    if (a.measurements || a.measure) {
      const MS = await import('../sim/measure.js');
      const MF = await import('../operator/measureFig.js');
      kit = { MS, MF, ...(await MF.measureKit()) };
      const goal = {};
      for (const [k, v] of Object.entries(a.measurements ?? {})) if (MS.SIZABLE.includes(k) && Number.isFinite(+v) && +v > 0) goal[k] = +v;
      else left.push(`measurements.${k}`);
      if (Object.keys(goal).length) {
        const S = MS.solveSizing(B, goal, MF.assetsMeasurer(kit.A, { head: kit.head }));
        B = S.body;
        const miss = Object.entries(S.off).filter(([, d]) => Math.abs(d) > MS.MEASURE.solve.tolCm);
        did.push(`sized to ${Object.entries(goal).map(([k, v]) => `${k} ${v} cm`).join(', ')}${miss.length ? ` (the nearest he can be: ${miss.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${d} cm`).join(', ')})` : ''}`);
      } else if (a.measure) did.push('measured');
    }
    if (!did.length) throw new Error(`Nothing to design${left.length ? ` (not taken: ${left.join(', ')})` : ''}: give a design, random, bones, build, fat, muscle, fatRegions, age, posture, asym, skin, measurements or measure.`);
    T.lib[i] = normalizeAgent({ ...A, body: B });
    const stats = D.physicsText(T.lib[i].body);
    const measurements = kit ? kit.MS.measureNumbers(kit.MF.measureAssets(kit.A, T.lib[i].body, { head: kit.head })) : undefined;
    return { summary: `${name}’s body: ${did.join('; ')}${left.length ? ` (not taken: ${left.join(', ')})` : ''} → ${stats}${measurements ? ` · ${['height', 'chest', 'waist', 'hips', 'headCirc'].filter((k) => measurements[k]).map((k) => `${k} ${measurements[k]} cm`).join(', ')}` : ''}`, result: { stature: r2(D.stature(T.lib[i].body)), physics: stats, ...(measurements ? { measurements } : {}) } };
  },
  async sculptBody(a, T, live) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { normalizeBody } = await import('../sim/body.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const strokes = a.strokes;
    const words = strokes.map((s) => `${s.brush} at ${s.at}${s.side && s.side !== 'front' ? ` (${s.side})` : ''}${(s.dabs ?? 1) > 1 ? ` ×${s.dabs}` : ''}`);
    // a preview: what it would do (the brush needs his figure in the sculpt mode, which only applying opens)
    if (!T.live) return { summary: `${name}: ${strokes.length} stroke${strokes.length > 1 ? 's' : ''} (${words.join(', ')})${a.symmetry === false ? '' : ', mirrored'}` };
    const st = await this.rigStage(false);
    if (this.ed.rigAgent !== name || this.ed.mode !== 'rig') await this.ed.selectAgent(name);
    for (let k = 0; k < 40 && st.selected?.name !== name; k++) await nextFrame();
    const SC = globalThis.window?.rigSculpt ?? st.openSculpt();
    if (!SC) throw new Error('The sculpt mode did not open (the Rig on a human?).');
    await SC.ready;
    for (let k = 0; k < 600 && SC.waiting; k++) await nextFrame();
    const fig = st.selected.fig;
    const V = st.camera.position.constructor;
    fig.group.updateMatrixWorld(true);
    const q = fig.group.getWorldQuaternion(new st.camera.quaternion.constructor());
    const his = (v) => new V(...v).applyQuaternion(q);
    const SIDE = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0] };
    let hits = 0, missed = 0;
    for (const s of strokes) {
      const bone = fig.bones[s.at];
      if (!bone) throw new Error(`No bone "${s.at}" (head, neck, chest, spine, hips, upperArmL/R, foreArmL/R, handL/R, thighL/R, shinL/R, footL/R).`);
      const S = SC.api;
      const brush = { kind: s.brush, radius: s.radius ?? 0.04, strength: s.strength ?? 0.5, falloff: 'smooth', mirror: a.symmetry !== false };
      const n = s.dabs ?? 1;
      const dir = his(SIDE[s.side ?? 'front']);
      S.begin();
      for (let k = 0; k < n; k++) {
        const u = n > 1 ? k / (n - 1) - 0.5 : 0;
        const p = bone.getWorldPosition(new V()).add(his(s.offset ?? [0, 0, 0])).add(his(s.along ?? [0, 0, 0]).multiplyScalar(u));
        const o = p.clone().addScaledVector(dir, 0.6);
        const h = S.pick(o.toArray(), dir.clone().negate().toArray());
        if (!h) {
          missed++;
          continue;
        }
        S.stroke(brush, h);
        hits++;
      }
      S.end();
    }
    if (!hits) throw new Error('No stroke met his skin (an offset off him? the side he is seen from?).');
    const B = normalizeBody({ ...(A.body ?? {}), sculpt: SC.api.body().sculpt });
    // (made on him live: the library's put keeps the sculpt mode as it is; an undo puts him back whole)
    this.keepSculpt = true;
    T.lib[i] = normalizeAgent({ ...A, body: B });
    return { summary: `${name}: ${words.join(', ')} (${hits} dab${hits > 1 ? 's' : ''} on him${missed ? `, ${missed} missed` : ''})`, result: { dabs: hits, missed } };
  },
  async setAgentLooks(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { A, i, name } = agentIn(T, a, this);
    const want = clone(a.looks ?? {});
    // (FEAT-355: his age given in years, sim/ageYears.js; an old script's 0..1 read as before)
    if (want.age !== undefined) {
      const { ageInput } = await import('../sim/ageYears.js');
      const g = ageInput(want.age);
      if (g == null) delete want.age;
      else want.age = +g.toFixed(3);
    }
    const L = clone(A.looks ?? {});
    if (want.groom) {
      const g0 = L.groom ?? { v: 1 };
      const regions = { ...(g0.regions ?? {}) };
      for (const [k, r] of Object.entries(want.groom.regions ?? {})) regions[k] = { ...(regions[k] ?? {}), ...r };
      want.groom = { ...g0, ...want.groom, regions };
    }
    if (want.face) want.face = { ...(L.face ?? {}), ...want.face };
    const next = normalizeAgent({ ...A, looks: { ...L, ...want }, ...(a.dog && A.kind === 'dog' ? { dog: { ...A.dog, ...a.dog } } : {}) });
    const changed = Object.keys(want).filter((k) => JSON.stringify(next.looks[k]) !== JSON.stringify(L[k]));
    // (a new head preset with a body of its own brings it, FEAT-268 (3): the woman's head the woman's body, his sculpt kept; designBody adjusts it)
    const head = next.looks.face?.head;
    if (head && head !== L.face?.head) {
      const HP = await import('../objects/headPreset.js');
      const P = await HP.loadHeadPreset(head);
      if (P?.body && next.body?.preset !== P.body) {
        const { presetBody } = await import('../sim/body.js');
        next.body = presetBody(P.body, next.body);
        changed.push(`body (${P.body}, with the head)`);
      }
    }
    const dogCh = a.dog ? Object.keys(a.dog).filter((k) => JSON.stringify(next.dog?.[k]) !== JSON.stringify(A.dog?.[k])) : [];
    const kept = Object.keys(want).filter((k) => !changed.includes(k) && JSON.stringify(L[k]) !== JSON.stringify(want[k]) && k !== 'face' && k !== 'groom');
    // (a face's slider or a groom's field it does not know: said, not silently dropped)
    for (const k of Object.keys(a.looks?.face ?? {})) if (next.looks.face?.[k] === undefined) kept.push(`face.${k}`);
    for (const [r, R] of Object.entries(a.looks?.groom?.regions ?? {})) for (const k of Object.keys(R ?? {})) if (next.looks.groom?.regions?.[r]?.[k] === undefined) kept.push(`groom.${r}.${k}`);
    if (!changed.length && !dogCh.length) throw new Error(`Nothing changed${kept.length ? ` (not taken: ${kept.join(', ')})` : ''}. getAgent shows his looks.`);
    T.lib[i] = next;
    // (FEAT-337: what his face's sliders do to the realistic head, by the mapping the head uses: sim/faceIdentity.js)
    let ident = '';
    if (changed.includes('face')) {
      const { identitySummary } = await import('../sim/faceIdentity.js');
      const S = identitySummary(next.looks.face, { woman: next.body?.preset === 'woman' });
      const on = Object.entries(S).map(([k, o]) => `${k} ${o.value} (${o.modes} modes)`);
      if (on.length) ident = `; the head's identity: ${on.join(', ')}`;
    }
    return { summary: `${name}’s looks: ${[...changed, ...dogCh.map((k) => `dog.${k}`)].join(', ')}${kept.length ? ` (not taken: ${kept.join(', ')})` : ''}${ident}` };
  },
  async dressAgent(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const P = await import('../sim/clothPattern.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const bad = a.garments.filter((g) => !P.CLOTH_TEMPLATES[g.template]).map((g) => g.template);
    if (bad.length) throw new Error(`No garment ${bad.join(', ')} (the templates: ${P.CLOTH_TEMPLATE_KEYS.join(', ')}).`);
    const badMat = a.garments.filter((g) => g.material && !P.CLOTH_MATERIALS[g.material]).map((g) => g.material);
    if (badMat.length) throw new Error(`No cloth ${badMat.join(', ')} (${P.CLOTH_MATERIAL_KEYS.join(', ')}).`);
    const made = a.garments.map((g) => P.templateGarment(g.template, { ...(g.material ? { mat: g.material, thick: P.CLOTH_MATERIALS[g.material].thick } : {}), ...(g.colour ? { col: g.colour } : {}), ...(g.colour2 ? { col2: g.colour2 } : {}), ...(g.print ? { print: g.print } : {}), ...(g.ease !== undefined ? { ease: g.ease } : {}), ...(g.layer !== undefined ? { layer: g.layer } : {}), ...(g.name ? { n: g.name } : {}), ...(g.fasten && g.fasten !== 'none' ? { fasten: g.fasten } : {}), ...(g.open !== undefined ? { open: g.open } : {}), ...(g.pockets ? { pockets: g.pockets } : {}) }));
    const had = a.keep ? P.normalizeCloth(A.looks?.cloth)?.g ?? [] : [];
    const cloth = P.normalizeCloth({ v: 1, g: [...had, ...made] });
    const looks = { ...(A.looks ?? {}) };
    if (cloth) looks.cloth = P.encodeCloth(cloth);
    else delete looks.cloth;
    T.lib[i] = normalizeAgent({ ...A, looks });
    return { summary: `${name} dressed: ${made.length ? made.map((g) => `${g.n} (${g.mat}, ${g.col}${g.print !== 'plain' ? `, ${g.print}` : ''})`).join(', ') : 'nothing'}${had.length ? ` over what he wore (${had.length})` : ''}` };
  },
  /**
   * A garment of another figure on a human (FEAT-204): the 📦 object found by its id, its name, or its figure and piece
   * ("the pirate's hat": a garment whose source figure is the pirate), put in his kit's garments (or taken off).
   */
  async kitItem(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { KIT_ITEMS, kitItemOf, setKitItem } = await import('../ai/agentKit.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const item = kitItemOf(a.item);
    if (!item) throw new Error(`No kit piece "${a.item}" (${Object.keys(KIT_ITEMS).join(', ')}).`);
    const was = KIT_ITEMS[item].on(A.kit);
    const on = a.on ?? !was;
    T.lib[i] = normalizeAgent({ ...A, kit: setKitItem(A.kit ?? {}, item, on) });
    const what = KIT_ITEMS[item].label.toLowerCase();
    return { summary: on === was ? `${name} has his ${what} ${on ? 'on' : 'off'} already` : `${name} ${on ? 'puts on' : 'takes off'} his ${what}`, result: { item, on } };
  },
  async wearGarment(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { normalizeGear, MAX_GARMENTS } = await import('../ai/agentKit.js');
    const { findGarment } = await import('../objects/garmentTag.js');
    const { libraryEntries } = await import('../objects/modelLibrary.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    let list = libraryEntries();
    try {
      const { modelStore } = await import('../objects/modelStore.js');
      const own = (await modelStore().list()) ?? [];
      list = [...own, ...list.filter((e) => !own.some((o) => o.id === e.id))];
    } catch {
      /* (no store here: the registry's) */
    }
    const E = findGarment(list, a.object);
    if (!E) throw new Error(`No garment "${a.object}" in the 📦 library (${list.filter((e) => e.garment).map((e) => e.name).join(', ') || 'none saved: promotePiece { garment: "auto" } saves a piece as one'}).`);
    const gear = A.kit?.gear ?? {};
    const had = gear.garments ?? [];
    let garments;
    if (a.remove) {
      garments = had.filter((g) => g.object !== E.id);
      if (garments.length === had.length) throw new Error(`${name} does not wear ${E.name}.`);
    } else {
      if (had.some((g) => g.object === E.id)) throw new Error(`${name} wears ${E.name} already.`);
      if (had.length >= MAX_GARMENTS) throw new Error(`${name} wears ${MAX_GARMENTS} garments already.`);
      garments = [...had, { object: E.id, name: E.name }];
    }
    T.lib[i] = normalizeAgent({ ...A, kit: { ...(A.kit ?? {}), gear: normalizeGear({ ...gear, garments }) ?? {} } });
    const g = E.garment;
    return { summary: a.remove ? `${name} takes off ${E.name}` : `${name} wears ${E.name}${g ? ` (${g.kind}: ${g.fit === 'rigid' ? 'at his head' : 'fitted to his body as cloth'}, over his ${g.covers.join(', ')})` : ''}`, result: { object: E.id, garments: garments.map((q) => q.object) } };
  },
  async setAgentSkills(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { NODES, presetTree, closeTree, treePoints, levelFromTree } = await import('../ai/skills.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    let ids = a.preset ? presetTree(a.preset.archetype ?? A.archetype, a.preset.level ?? 'regular') ?? [] : A.skills ? A.skills.slice() : [];
    const bad = [...(a.add ?? []), ...(a.remove ?? [])].filter((id) => !NODES[id]);
    if (bad.length) throw new Error(`No skill ${bad.join(', ')} (listSkills lists them).`);
    if (a.add?.length) {
      // (with what each needs first)
      const S = new Set(ids);
      const need = (id) => {
        if (S.has(id) && !a.add.includes(id)) return;
        S.add(id);
        for (const r of NODES[id].requires ?? []) if (!S.has(r)) need(r);
      };
      a.add.forEach(need);
      ids = closeTree([...S]);
    }
    if (a.remove?.length) {
      const gone = new Set(a.remove);
      let more = true;
      while (more) {
        more = false;
        for (const id of ids) if (!gone.has(id) && (NODES[id].requires ?? []).some((r) => gone.has(r))) (gone.add(id), (more = true));
      }
      ids = ids.filter((id) => !gone.has(id));
    }
    if (!a.preset && !a.add?.length && !a.remove?.length) throw new Error('Give a preset, add or remove.');
    T.lib[i] = normalizeAgent({ ...A, skills: ids });
    return { summary: `${name}’s skills: ${ids.length} nodes (${treePoints(ids)} points, ${levelFromTree(ids, A.archetype)})${a.add?.length ? `, learnt ${a.add.join(', ')}` : ''}${a.remove?.length ? `, forgot ${a.remove.join(', ')}` : ''}`, result: { skills: ids } };
  },
  async makeGroup(a, T) {
    const G = await import('../ai/groups.js');
    const { ensureLibrary } = await import('../ai/agents.js');
    const agents = ensureLibrary(this.o.storage);
    const lib = T.lib;
    let g = G.groupByName(lib, a.name);
    const made = !g;
    if (!g) g = G.newGroup(lib, { name: a.name, kind: a.kind ?? 'squad' });
    const i = lib.indexOf(g);
    const missing = (a.members ?? []).filter((m) => m.agent && !agents.some((q) => q.name === m.agent)).map((m) => m.agent);
    if (missing.length) throw new Error(`No agent ${missing.join(', ')} in the library (newAgent).`);
    if (a.faction) await checkFaction(a.faction);
    const beh = a.behaviour ? { ...g.behaviour, ...clone(a.behaviour) } : g.behaviour;
    if (a.behaviour?.route) beh.route = a.behaviour.route.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1], wait: p[2] ?? 0, ...(p[2] ? { post: true } : {}) } : p));
    const next = G.normalizeGroup({ ...g, ...(a.kind ? { kind: a.kind } : {}), ...(a.side ? { side: a.side, faction: undefined } : {}), ...(a.faction ? { faction: a.faction } : {}), ...(a.members ? { members: a.members } : {}), ...(a.formation ? { formation: { ...g.formation, ...a.formation } } : {}), behaviour: beh, ...(a.notes !== undefined ? { notes: a.notes } : {}), name: g.name });
    lib[i] = next;
    return { summary: `${made ? 'A new group' : 'The group'} "${next.name}": ${G.describeGroup(next, agents)}`, result: { group: next.name, id: next.id } };
  },
  async placeGroup(a, T) {
    const G = await import('../ai/groups.js');
    const { ensureLibrary, loadAnimSets } = await import('../ai/agents.js');
    const g = G.groupByName(G.ensureGroups(this.o.storage), a.group);
    if (!g) throw new Error(`No group "${a.group}" (makeGroup makes one).`);
    const node = G.groupObject(g, ensureLibrary(this.o.storage), { animSets: loadAnimSets(this.o.storage) });
    Object.assign(node, { x: r2(a.x), z: r2(a.z), rotation: a.rotation ?? 0 });
    // (its home a place in the world: a terrain area of the scene, ai/placeAreas.js)
    if (a.home) {
      const { sceneAreaList, findPlace } = await import('../ai/placeAreas.js');
      const L = sceneAreaList(T.scene.objects);
      const P = findPlace(L, a.home);
      if (!P) throw new Error(`No terrain area "${a.home}" in the scene${L.length ? ` (${L.map((q) => q.name).join(', ')})` : ''}.`);
      node.params.homeArea = P.ref;
      // (set up round its rally point: a campfire, a military camp, FEAT-251)
      if (a.setup) {
        const { applyHomeSetup } = await import('../world/gen/terrain/homeSetups.js');
        applyHomeSetup(T.scene.objects, P.ref, { setup: a.setup }, T.scene.world?.h ?? 0.25);
      }
    }
    T.scene.objects.push(node);
    const id = this.entries(T.scene).findIndex((e) => e.node === node);
    return { summary: `Place the group ${g.name} at ${node.x}, ${node.z} (${G.describeGroup(g, ensureLibrary(this.o.storage))})`, ghost: { rings: [[node.x, node.z, Math.max(2, g.formation.spacing * 2)]], colour: 0x3fa0ff }, select: node, result: { id } };
  },
  /** A home place set up round its rally point (world/gen/terrain/homeSetups.js applyHomeSetup; FEAT-251). */
  async setHomeSetup(a, T) {
    const { applyHomeSetup, HOME_SETUPS } = await import('../world/gen/terrain/homeSetups.js');
    const r = applyHomeSetup(T.scene.objects, a.place, { setup: a.setup, x: a.x, z: a.z, turn: a.turn, tweaks: a.tweaks }, T.scene.world?.h ?? 0.25);
    const name = r.setup ? HOME_SETUPS[r.setup.preset]?.name ?? r.setup.preset : 'nothing';
    return { summary: `${r.area.name ?? 'The area'} set up as ${r.setup ? `a ${name.toLowerCase()}` : 'nothing'}${r.setup && (r.setup.at[0] || r.setup.at[1]) ? ` (its rally point ${r.setup.at.join(', ')} m from its middle)` : ''}`, select: r.terrain, result: { place: r.area.id || r.area.name, setup: r.setup } };
  },
  /** The factions (FEAT-268): one added or changed, one taken out, how pairs start (ai/factions.js; the Story's Factions pane). */
  async setFactions(a, T) {
    const F = await import('../ai/factions.js');
    const d = T.lib;
    const did = [];
    if (a.faction) {
      const { id, ...patch } = a.faction;
      if (!id || !/^[\w-]{1,40}$/.test(id) || id === 'neutral') throw new Error('faction.id: a short id (letters, digits, - or _; not neutral).');
      if (patch.kind && !['nation', 'side'].includes(patch.kind)) throw new Error('faction.kind: nation or side.');
      const was = d.factions[id];
      d.factions[id] = { ...(was ?? { name: id, adjective: id, kind: 'side', colour: 'red' }), ...patch };
      did.push(`${was ? 'changed' : 'added'} ${d.factions[id].name}`);
    }
    if (a.remove) {
      if (!d.factions[a.remove]) throw new Error(`No faction "${a.remove}" (listFactions).`);
      delete d.factions[a.remove];
      d.relations.pairs = d.relations.pairs.filter((p) => p.a !== a.remove && p.b !== a.remove);
      did.push(`took out ${a.remove}`);
    }
    for (const p of a.pairs ?? []) {
      for (const id of [p.a, p.b]) if (!d.factions[id]) throw new Error(`No faction "${id}" (listFactions).`);
      if (p.is != null && !F.RELATIONS.includes(p.is)) throw new Error(`is: one of ${F.RELATIONS.join(', ')} (null: the default)`);
      if (p.a === p.b) throw new Error('A pair is two factions.');
      const keep = d.relations.pairs.find((q) => (q.a === p.a && q.b === p.b) || (q.a === p.b && q.b === p.a));
      d.relations.pairs = d.relations.pairs.filter((q) => q !== keep);
      if (p.is != null) d.relations.pairs.push({ a: p.a, b: p.b, is: p.is, ...(keep?.note ? { note: keep.note } : {}) });
      did.push(`${d.factions[p.a].name} and ${d.factions[p.b].name}: ${p.is ?? d.relations.default}`);
    }
    if (!did.length) throw new Error('Nothing to change: faction, remove, pairs.');
    const result = { factions: Object.keys(d.factions).length, pairs: d.relations.pairs.length };
    return {
      summary: `The factions: ${did.join('; ')}`, result,
      // (WP-SAVEUNIFORM: save: true writes src/files/rules/factions.json through the dev server, as the Factions pane's 💾
      // does, once the change is in place; none: kept in this browser, said so)
      ...(a.save && T.live ? {
        afterApply: async () => {
          const { saveFactionsToProject } = await import('../files/rulesToProject.js');
          Object.assign(result, await saveFactionsToProject({ storage: this?.o?.storage }).then((r) => ({ saved: r.written }), (e) => ({ kept: 'this browser', notSaved: String(e?.message ?? e) })));
        },
      } : {}),
    };
  },
};

/** Whether a tool is one of these (the table has it). */
export const isStudio = (name) => !!toolNamed(name) && (name in studioMethods || name in studioPlans);
