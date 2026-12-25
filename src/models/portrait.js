/**
 * A sitter: a man or a woman who stands for his portrait (PLAN3 ET, a showcase of the one level-of-detail ladder for a
 * human and of faces that live: render/people.js, operator/faceAnim.js). He stands where he is put, facing `facing`
 * (degrees, the world's: 0 towards +z), goes through his expressions in turn (each `every` s: the face's muscles), says
 * his lines in his own voice (audio/voice.js: his lips by the visemes, a laugh, a cough, crying as vocal sounds), and
 * shows what his looks give him: freckles, jewellery, a blind eye, bruises, tears. Dressed for the day as a civilian
 * (ai/archetypes.js dressedAs: a shirt or a T-shirt, or a winter coat and scarf), or as an archetype (a knight: his helm,
 * a magician: his robe and cloak), or as one of the agents' examples (public/examples/agents/: his own body, head, clothes
 * and gear; WP-KITS: the kits that were are agents, an old file's `kit` read as the agent it became). The cold of the scene's weather gives him goosebumps where his skin is bare
 * (sim/bodyWeather.js chill). Stepped by sim/acts.js (the actors' 'pose' act: portraitStep). Something thrown at him
 * (FEAT-197: `splat`, a throw of sim/traceMap.js THROWS: a glass of wine in the face, a bucket, mud, blood) at
 * `splatAt` s and again every `splatEvery` s, washed clean first: a throw replayed (render/traceFx.js draws it on him).
 */
import { dressedAs, sculptedLooks, SCULPTS } from '../ai/archetypes.js';
import { normalizeGroom } from '../sim/groom.js';
import { voiceOf } from '../audio/voice.js';
import { exampleAgent, AGENT_EXAMPLE_IDS } from '../ai/kitAgents.js';
import { PRIMARY } from '../ai/loadout.js';
import { DESIGN_KEYS, designBody, randomBody } from '../sim/bodyDesign.js';
import { THROWS } from '../sim/traceMap.js';
import FACE_LIFE from '../files/rules/faceLife.json' with { type: 'json' };

export const PORTRAIT_DRESS = ['home', 'winter', 'gym', 'knight', 'magician', 'king', 'soldier'];
/** A bare chest far off (the figure's outfit colour, linear): by his skin. */
const SKIN_FAR = { light: [0.62, 0.4, 0.28], medium: [0.45, 0.26, 0.15], tan: [0.36, 0.2, 0.1], dark: [0.15, 0.08, 0.04] };
// (FEAT-355: every expression the face has, read from faceLife.json so the list cannot drift from the face: crying, embarrassed,
// worried, frown, tired, sad and the rest; the face test's list, rig/faceTest.js FACE_TEST_EXPRESSIONS, is the same)
export const PORTRAIT_EXPRESSIONS = Object.keys(FACE_LIFE.emotions).filter((k) => !k.startsWith('_'));

export default {
  label: 'Sitter (a face to look at: expressions, lines, freckles, jewellery, tears)',
  params: {
    dress: { value: 'home', options: PORTRAIT_DRESS, label: 'Dressed as' },
    seed: { value: 1, min: 0, max: 99, step: 1, label: 'Who (his looks and clothes)' },
    facing: { value: 180, min: -180, max: 180, step: 5, label: 'Facing (° of the world: 0 towards +z)' },
    expressions: { value: 'calm,joy,surprise,fear,anger,pain,disgust', label: `Expressions in turn (${PORTRAIT_EXPRESSIONS.join(', ')})` },
    every: { value: 4, min: 1, max: 60, step: 0.5, label: 'Each for (s)' },
    lines: { value: '', label: 'His lines (| between them; laugh!, cough!, cry! for those sounds)' },
    lineEvery: { value: 7, min: 2, max: 60, step: 0.5, label: 'A line every (s)' },
    freckles: { value: 0, min: 0, max: 1, step: 0.05, label: 'Freckles' },
    jewellery: { value: '', label: 'Jewellery (necklace, chain, earrings, studs, ring, ringR)' },
    blindEye: { value: 'none', options: ['none', 'left', 'right'], label: 'A blind eye' },
    blindKind: { value: 'clouded', options: ['clouded', 'scarred'], label: 'Blind: clouded or scarred' },
    bruises: { value: '', label: 'Bruises (head, torso, armL, armR, legL, legR)' },
    crying: { value: false, label: 'Crying (tears, red eyes)' },
    woman: { value: false, label: 'A woman' },
    // his body as designed (sim/bodyDesign.js DESIGNS, PLAN3 FH: his skeleton, muscle, fat and posture; 'random': one drawn
    // within plausible ranges by who he is), and the moves he goes through so it shows: what is soft on him swings
    body: { value: 'none', options: ['none', ...DESIGN_KEYS, 'random'], label: 'His body (a design: skeleton, muscle, fat, posture)' },
    moves: { value: '', label: 'Moves in turn (clips: idle, run, walk, jump, crouch…; none: he stands)' },
    moveEvery: { value: 4, min: 1, max: 60, step: 0.5, label: 'Each move for (s)' },
    skin: { value: 'seed', options: ['seed', 'light', 'medium', 'tan', 'dark'], label: 'Skin (seed: by who he is)' },
    hair: { value: 'seed', options: ['seed', 'short', 'long', 'ponytail', 'cropped'], label: 'Hair (seed: by who he is)' },
    // one of the agents' examples (public/examples/agents/, WP-KITS): his body, head, clothes and gear as his file has them
    // (none: dressed as above); an old file's `kit` (the kits that were, ai/kitAgents.js) read as the agent it became
    agent: { value: 'none', options: ['none', ...AGENT_EXAMPLE_IDS], label: 'As the agent (the agents’ examples)' },
    // a throw at him (FEAT-197: sim/traceMap.js THROWS), replayed: first at splatAt s, then every splatEvery s (0: once)
    glasses: { value: false, label: 'Glasses (clear: what is thrown at him beads and runs on them)' },
    splat: { value: 'none', options: ['none', ...Object.keys(THROWS)], label: 'Thrown at him (wine in the face, a bucket, mud, blood…)' },
    splatAt: { value: 3, min: 0, max: 120, step: 0.5, label: 'The throw at (s)' },
    splatEvery: { value: 0, min: 0, max: 600, step: 1, label: 'Again every (s; 0: once)' },
  },
  build(p) {
    const k = Math.round(p.seed ?? 1);
    let looks, kit = { primary: 'none' }, outfit = null;
    // (a design's body: a woman's by its skeleton; a random one a man's or a woman's as asked)
    let body = p.body === 'random' ? randomBody('sitter' + k, { sex: p.woman ? 'woman' : 'man' }) : p.body && p.body !== 'none' ? designBody(p.body) : p.woman ? { preset: 'woman' } : null;
    let woman = body?.preset === 'woman';
    if (p.dress === 'home' || p.dress === 'winter' || p.dress === 'gym') {
      const D = dressedAs(p.dress, k, { top: woman });
      looks = { ...D.looks };
      kit = { ...D.kit, primary: 'none' };
      outfit = D.outfit; // (his clothes' colours on his low meshes and in the crowd far off: render/people.js dressOf)
    } else if (SCULPTS[p.dress]) looks = sculptedLooks(p.dress, null);
    else looks = {};
    // (as an agent of the examples: built from scratch, his own body, head, clothes by patterns and gear; none of the
    // soldier's. An old file's kit: the agent it became, ai/kitAgents.js)
    const X = exampleAgent(p.agent && p.agent !== 'none' ? p.agent : p.kit);
    let xBody = null;
    if (X) {
      looks = JSON.parse(JSON.stringify(X.looks ?? {}));
      kit = JSON.parse(JSON.stringify(X.kit ?? { primary: 'none' }));
      // (his clothes' colours on his low meshes and the crowd far off: his top garment's, ai/archetypes.js civilian outfit)
      outfit = null;
      xBody = X.body ?? null;
    }
    if (xBody && !body) (body = xBody), (woman = body?.preset === 'woman');
    const list = (s) => String(s ?? '').split(/[ ,]+/).filter(Boolean);
    const HAIR = { short: [0.03, 0.2], long: [0.2, 0.3], ponytail: [0.24, 0], cropped: [0.012, 0] };
    if (p.glasses && (!kit.gear?.face || kit.gear.face === 'none')) kit = { ...kit, gear: { ...(kit.gear ?? {}), face: 'glasses' } };
    if (p.skin && p.skin !== 'seed') looks = { ...looks, skin: p.skin };
    if (HAIR[p.hair]) looks = { ...looks, hair: p.hair === 'cropped' ? 'short' : p.hair, groom: normalizeGroom({ regions: { scalp: { len: HAIR[p.hair][0], curl: HAIR[p.hair][1] } } }, 'human') };
    // (a woman by her body: no beard; bare-chested in shorts: his far figure in his skin's colour, not his shorts')
    if (woman) looks = { ...looks, beard: 'clean' };
    if (p.dress === 'gym' && !woman && outfit) outfit = { ...outfit, cloth: SKIN_FAR[looks.skin] ?? SKIN_FAR.medium };
    looks = {
      ...looks,
      seed: `sitter${k}`,
      ...(p.freckles > 0 ? { freckles: p.freckles } : {}),
      ...(list(p.jewellery).length ? { jewellery: list(p.jewellery) } : {}),
      ...(p.blindEye !== 'none' ? { blindEye: p.blindEye, blindKind: p.blindKind } : {}),
      ...(list(p.bruises).length ? { bruises: list(p.bruises).map((zone, i) => ({ zone, age: 0.15 + 0.3 * i })) } : {}),
    };
    const portrait = {
      expressions: list(p.expressions),
      every: p.every,
      lines: String(p.lines ?? '').split('|').map((s) => s.trim()).filter(Boolean),
      lineEvery: p.lineEvery,
      moves: list(p.moves),
      moveEvery: p.moveEvery ?? 4,
      facing: p.facing,
      crying: !!p.crying,
      ...(p.splat && p.splat !== 'none' ? { splat: p.splat, splatAt: p.splatAt ?? 3, splatEvery: p.splatEvery ?? 0 } : {}),
      // (no soldier: his hands at rest, not a fighter's guard; drawn as the crowd far off: render/enemies.js)
      civilian: !X && p.dress !== 'knight' && p.dress !== 'soldier',
      outfit,
    };
    return {
      prims: [],
      // (a kitted sitter: neutral, no side's enemy, ai/sides.js)
      enemies: [{ p: [0, 0, 0], ...(X ? { side: 'neutral' } : {}), name: X ? X.name : `Sitter ${k}`, actor: { act: 'pose', delay: 0, target: [0, 1.6, 2], portrait }, guardCtl: true, loadout: X ? PRIMARY[kit.primary]?.loadout ?? 'rifle' : 'unarmed', kit, looks, ...(X?.sculpt ? { sculpt: X.sculpt } : {}), archetype: X ? (X.archetype !== 'soldier' ? X.archetype : undefined) : SCULPTS[p.dress] && p.dress !== 'soldier' ? p.dress : undefined, ...(body ? { body } : {}) }],
    };
  },
};

/**
 * A sitter's step (sim/acts.js stepActors: the 'pose' act): his facing, his expression in turn, his line when it is time
 * (a vocal sound for 'laugh!', 'cough!', 'cry!', or a line said: an event with his voice, heard (audio/sound.js, render/enemies.js
 * voiceSay) and seen on his face (render/enemies.js voiceToFace)), crying.
 */
export function portraitStep(w, e, t) {
  const R = e.actor.portrait ?? {};
  e.yaw = ((R.facing ?? 180) * Math.PI) / 180;
  e.guardCtl = true;
  e.moving = false;
  if (R.civilian) e.civilian = true;
  if (R.outfit && !e.outfit) e.outfit = R.outfit;
  const X = R.expressions?.length ? R.expressions : ['calm'];
  const i = Math.floor(Math.max(0, t) / Math.max(0.5, R.every ?? 4));
  e.expression = X[i % X.length];
  e.crying = !!R.crying;
  e.mood = e.expression === 'joy' ? 'joy' : R.crying ? 'sad' : null;
  const L = R.lines ?? [];
  if (L.length) {
    const n = Math.floor(Math.max(0, t - 1) / Math.max(1, R.lineEvery ?? 7));
    if (n !== R.said && t >= 1) {
      R.said = n;
      const line = L[n % L.length];
      const vocal = /^(laugh|cough|cry|shout|scream|grunt|pant|whistle)!$/.exec(line)?.[1];
      const face = [e.p[0], e.p[1] + 1.6, e.p[2]];
      if (vocal) w.events?.push({ type: 'vocal', vocal, pos: face, time: w.time, name: e.name, voice: voiceOf(e) });
      else {
        R.lineAt = t;
        R.lineDur = 0.6 + line.length * 0.06;
        w.events?.push({ type: 'say', pos: face, time: w.time, name: `${e.name}: “${line}”`, who: e.name, text: line, voice: voiceOf(e) });
      }
    }
  }
  // the throw at him (FEAT-197), washed clean first each time it is replayed; he is drawn close up (a trace map) while it is on
  if (R.splat && t >= R.splatAt) {
    const n = R.splatEvery > 0 ? Math.floor((t - R.splatAt) / R.splatEvery) : 0;
    if (n !== R.splatN) {
      R.splatN = n;
      (e.splats ??= []).push({ preset: R.splat, fresh: true });
    }
  }
  if (R.splat) e.closeUp = true;
  // (talking with his hands while a line is under way; else his moves in turn (on the spot: a run, a jump), or standing at rest)
  const mv = R.moves?.length ? R.moves[Math.floor(Math.max(0, t) / Math.max(0.5, R.moveEvery ?? 4)) % R.moves.length] : 'idle';
  e.anim = t - (R.lineAt ?? -99) < (R.lineDur ?? 0) && mv === 'idle' ? 'talk' : mv;
}
