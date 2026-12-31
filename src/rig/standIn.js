/**
 * A dog's, an animal's or a vehicle's agent on the Rig's stage (the Rig's own figure is the human:
 * an agent of another kind stood in for by its own, as the world builds it); and a rigged object of the
 * 📦 Objects library that is no four-legged animal ('rigged': an octopus, its arms in chains; a ship's
 * moving parts on pivots: render/riggedObject.js), its moves by code (objects/rigFit.js RIG_CLIPS). Its clips (editor/
 * animations.js animationGroups: a dog's, its species', the vehicle's) played on it, from a stand
 * (held until one is picked: nothing plays by itself); its skills as its kind has them. A rig of a rig file with no
 * figure of its own ('rigItem', WP-F: the volcano, the feast, the smithy …: rig/rigItems.js) stands as its 📦 object drawn
 * from its file, or as a marker when it has none, so its workbench (tuning, layout, events) has it on the stage. A person
 * whose body is a 📦 object rigged as one (his looks.shell, FEAT-472 WP-SHELLCLOTH: a picture's shell) stands on that
 * object's figure (render/fittedPerson.js) in his clothes and kit (render/shellCloth.js): his Looks, Gear and clips the
 * human's, as any person's.
 *
 *   STAND_IN_KINDS · standsIn(A) · standInKey(A) · clipMotion(A, id) → { anim, speed } · birdAirAct(A, clip, playing)
 *   skillRows(A) → [{ label, value, hint? }] (what the Skills section shows beside the editable ones)
 *   buildStandIn(A) → { root, kind, tall, clip, playing, play(id), pause(), resume(), update(dt), dispose() }
 *
 * No three.js at the top: the pure parts are tested as they are (test/rigStandIn.test.js).
 */
import { SPECIES } from '../files/creatures.js';
import { VEHICLE_TYPES, shellOf } from '../ai/agents.js';
import { vehiclePosts, POSTS } from '../ai/crewSkills.js';
import { rigTargetForCreature } from './objects.js';
import { rigItemRows } from './rigItems.js';
import { heelSpot as simHeelSpot } from '../sim/companions.js';
import { RIG_CLIPS, RIG_KIND_LABELS } from '../objects/rigFit.js';
import { CREATURE_STAND_INS } from './creatureStandIns.js';

export const STAND_IN_KINDS = ['dog', 'animal', 'vehicle', 'rigged', 'creature', 'rigItem'];
/** Is this agent stood in for (not the human figure)? A person whose body is a shell (his looks.shell) is. */
export const standsIn = (A) => !!A && (STAND_IN_KINDS.includes(A.kind) || !!shellOf(A));
/** A short fingerprint of a groom (sim/groom.js): the stand-in built again when it is groomed. */
function hashOf(v) {
  if (!v) return '0';
  const s = JSON.stringify(v);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
/** What the stand-in is built from (a change in it, its groom too: built again). */
export function standInKey(A) {
  if (!standsIn(A)) return null;
  // (a person on a shell: its object, and what he wears: his clothes and his kit's gear)
  if (shellOf(A)) return `shell:${shellOf(A)}:${hashOf(A.looks?.cloth)}:${hashOf(A.kit?.gear)}`;
  if (A.kind === 'dog') return `dog:${A.dog?.breed}:${A.dog?.size}:${hashOf(A.dog?.groom)}:${hashOf(A.kit?.gear)}`;
  if (A.kind === 'animal') return `animal:${A.animal?.species}:${A.animal?.coat}:${A.animal?.size}:${A.animal?.body ?? ''}:${hashOf(A.animal?.groom)}:${hashOf(A.kit?.gear)}`;
  // (a rigged object: its entry, and its rig as it is: fitted again, built again)
  if (A.kind === 'rigged') return `rigged:${A.rigged?.entry ?? A.entry}:${A.rigged?.rev ?? 0}:${A.rigged?.kind ?? ''}`;
  // (a creature of a renderer of its own: rig/creatureStandIns.js)
  if (A.kind === 'creature') return `creature:${A.creature?.type}`;
  // (a rig of a rig file: rig/rigItems.js)
  if (A.kind === 'rigItem') return `rigItem:${A.rigItem?.file}#${A.rigItem?.id}`;
  return `vehicle:${A.vehicle?.type}:${A.vehicle?.paint}`;
}

/** A dog's gaits (m/s: render/dogs.js poseDog walks under 2.2, trots under 5.5, gallops above). */
const DOG_SPEED = { walk: 1.2, trot: 3.6, gallop: 8 };
/** An animal's moving clips that are one of its gaits by another name. */
const GAIT_ALIAS = { bound: 'run', hop: 'walk', scurry: 'trot', slither: 'walk', run: 'run', walk: 'walk', trot: 'trot', canter: 'canter', gallop: 'run' };
/** The vehicles' moving clips. */
const VEHICLE_MOVING = new Set(['drive', 'ride', 'taxi', 'cruise', 'row', 'steer', 'lean', 'wheelie']);

/** A clip of the agent's as its figure's pose: { anim, speed } (on the spot: a treadmill). */
export function clipMotion(A, id) {
  if (A?.kind === 'dog') return { anim: id, speed: DOG_SPEED[id] ?? 0 };
  // (a rigged object's moves are on the spot: render/riggedObject.js poseRigged)
  if (A?.kind === 'rigged' || A?.kind === 'creature' || A?.kind === 'rigItem' || shellOf(A)) return { anim: id, speed: 0 };
  if (A?.kind === 'animal') {
    const g = SPECIES[A.animal?.species]?.gaits ?? {};
    const k = GAIT_ALIAS[id];
    const speed = k ? g[k] ?? g.walk ?? 1 : 0;
    return { anim: id, speed };
  }
  return { anim: id, speed: VEHICLE_MOVING.has(id) ? (id === 'wheelie' ? 6 : 8) : 0 };
}

const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
/** What the Skills section shows of the agent's kind (read-only: its kind's own; a dog's sliders are the agent panel's). */
export function skillRows(A) {
  if (A?.kind === 'animal') {
    const S = SPECIES[A.animal?.species] ?? SPECIES.cat;
    const g = S.gaits ?? {};
    const rows = [
      { label: 'Sight', value: `${S.sight ?? '–'} m`, hint: 'How far it sees a man' },
      { label: 'Hearing', value: `× ${S.hear ?? 1}`, hint: 'Its ears against a man’s noise' },
      { label: 'Nose', value: `× ${S.nose ?? 1}`, hint: 'Its scent of a man upwind' },
      { label: 'Alert at', value: `${S.alertAt ?? '–'} m` },
      { label: 'Flees at', value: S.fleeAt != null ? `${S.fleeAt} m (${S.flee ?? 'away'})` : '–' },
      { label: 'Top speed', value: `${Math.max(0, ...Object.values(g))} m/s` },
    ];
    if (S.jump != null) rows.push({ label: 'Jumps', value: `${S.jump} m` });
    if (S.bite) rows.push({ label: 'Bite', value: `${S.bite}`, hint: 'A hunter’s: it stalks a man when set to hunt' });
    if (S.gore) rows.push({ label: 'Gore', value: `${S.gore}` });
    if (S.strikeAt) rows.push({ label: 'Strikes at', value: `${S.strikeAt} m` });
    return rows;
  }
  if (A?.kind === 'vehicle') {
    const t = A.vehicle?.type ?? 'car';
    const posts = vehiclePosts(t === 'tank' ? 'tank' : 'car', t === 'motorcycle' ? 1 : t === 'tank' ? 4 : 3);
    return [
      { label: 'Type', value: VEHICLE_TYPES[t]?.label ?? t },
      ...posts.map((p, i) => ({ label: `Seat ${i + 1}`, value: POSTS[p]?.label ?? p, hint: `Its crew’s skill at it: ${(POSTS[p]?.[t === 'tank' ? 'tank' : 'nodes'] ?? POSTS[p]?.nodes ?? []).join(', ')}` })),
    ];
  }
  if (A?.kind === 'rigged') {
    const R = A.rigged ?? {};
    const rows = [{ label: 'Rigged as', value: RIG_KIND_LABELS[R.kind] ?? R.kind ?? '–' }];
    if (R.bones != null) rows.push({ label: 'Bones', value: String(R.bones), hint: 'Its 🦴 Keys turn them; 🦴 Bones draws them' });
    if (R.chains != null) rows.push({ label: 'IK chains', value: String(R.chains), hint: 'Each dragged by its end in 🦴 Keys (an arm by its tip)' });
    if (R.pivots?.length) rows.push({ label: 'Pivots', value: R.pivots.join(', ') });
    // (what the Rig's weather moves on it, FEAT-169: render/rigShipWeather.js)
    if (R.kind === 'pivots')
      rows.push(
        R.pivots?.includes('yard')
          ? { label: 'In the wind', value: 'sails, flags, cords', hint: 'Her simulation in the Rig’s weather (Weather tab): her sails’ cloth, her rigging sagging by its load, her flags; her yards trimmed to it' }
          : { label: 'In the wind', value: 'stands', hint: 'Its parts are all rigid (no antenna, tarp or flag on it): the wind moves nothing' },
      );
    if (R.kind === 'mapped') {
      rows.push({ label: 'Motion map', value: R.model ?? 'rigid', hint: 'objects/motionMap.js: its parts and their forces (📦 Objects › Physics, or Its parts’ forces here)' });
      rows.push({ label: 'Skeleton', value: R.rigFile ?? 'made from its shape', hint: 'Its rig file’s (FEAT-181: Prepare rig, Save rig file), else a trunk and crown or a top made from its shape' });
    }
    rows.push({ label: 'Its moves', value: Object.keys(R.clips ?? RIG_CLIPS[R.kind] ?? {}).join(', ') || '–' });
    return rows;
  }
  if (A?.kind === 'rigItem') return rigItemRows(A.rigItem);
  if (A?.kind === 'creature') {
    const C = CREATURE_STAND_INS[A.creature?.type];
    return [{ label: 'Its moves', value: Object.keys(C?.clips ?? {}).join(', ') || '–', hint: 'Each keyable in 🦴 Keys: a clip saved plays over its move in the world, by its species' }];
  }
  if (A?.kind === 'dog') {
    const d = A.dog ?? {};
    return [{ label: 'Tracking', value: pct(d.tracking) }, { label: 'Hunting', value: pct(d.hunting) }, { label: 'Guarding', value: pct(d.guarding) }, { label: 'Search', value: pct(d.search) }];
  }
  return [];
}

/* ---------- a human's companion at his heel (the agent's companion: ai/agents.js normalizeCompanion) ---------- */
/**
 * Where it walks: at his side, 0.9 m out and 0.3 m back (the world's heel: sim/companions.js heelSpot, sim/dogs.js), on his left
 * (or right). p: his position, yaw: his heading.
 */
export function heelSpot(p, yaw, side = 'left') {
  return simHeelSpot({ p, yaw }, side);
}
/** The companion as an agent its stand-in is built from (a breed's, a species', or the library's agent), or null. */
export function companionAgent(c, lib = []) {
  if (!c?.pick) return null;
  if (c.pick.startsWith('agent:')) {
    const a = lib.find((q) => q.name === c.pick.slice(6) && (q.kind === 'dog' || q.kind === 'animal'));
    return a ?? null;
  }
  return rigTargetForCreature(c.pick)?.standIn ?? null;
}
/**
 * One step at heel: C { p, yaw, still } (its own; changed here) after the man (man { p, yaw }). It goes
 * to its spot at a gait for how far off it is, faces his way there, sits (a dog) when he has stood a
 * moment. → { anim, speed } (its clip: rig/standIn.js clipMotion's).
 */
export function heelStep(C, man, dt, kind = 'dog') {
  const want = heelSpot(man.p, man.yaw ?? 0, C.side);
  const dx = want[0] - C.p[0], dz = want[2] - C.p[2], dd = Math.hypot(dx, dz);
  if (dd > 0.25 && dt > 0) {
    const v = Math.min(dd > 6 ? 9 : dd > 2 ? 4 : 1.4, dd / dt);
    C.p[0] += (dx / dd) * v * dt;
    C.p[2] += (dz / dd) * v * dt;
    // (heading where it goes: the same yaw as the men's, x = cos, z = -sin)
    C.yaw = Math.atan2(-dz, dx);
    C.still = 0;
    const anim = kind === 'dog' ? (v > 5.5 ? 'gallop' : v > 2.2 ? 'trot' : 'walk') : v > 3 ? 'run' : 'walk';
    return { anim, speed: v };
  }
  C.yaw = man.yaw ?? 0;
  C.still = (C.still ?? 0) + dt;
  return { anim: kind === 'dog' && C.still > 1.5 ? 'sit' : 'stand', speed: 0 };
}

/**
 * An animal's move on the spot, as the Rig plays it (and objects/riggedGlb.js bakes it): what the world adds to the
 * poses: a leap's arc and its legs through it, a rear up and down again, the dead laid on its side (sim/animals.js,
 * render/animals.js); here over and over. pose: render/animals.js poseAnimal (or render/beasts.js poseBeast). face
 * (WP-ANIMALFACE2, the Rig's stand-in): { mood (its mood shown, or null), step(F, a, dt) after each pose: its close face
 * live, the pupils by the light and the mood, a bird's blink }.
 * → poseFn({ anim, speed }, t, dt).
 */
export function animalPoser(F, sp, tall, pose, root = F.root, face = null) {
  return (m, t, dt) => {
    const anim = m.anim;
    let lift = 0;
    // (on the spot: a snake reads its track from where its head is, render/animals.js poseSnake)
    const a = { species: sp, anim, speed: m.speed, p: [0, 0, 0], yaw: 0 };
    if (anim === 'jump' || anim === 'pounce') {
      const u = (t % 1.6) / 1.6;
      if (u < 0.6) {
        const f = u / 0.6;
        a.leapF = f;
        lift = 4 * 0.35 * tall * f * (1 - f);
      } else a.anim = 'stand';
    } else if (anim === 'rear' && (t % 3) / 3 > 0.55) a.anim = 'stand';
    // (a bird's moves in the air: in the air on the spot, its wings beating by their phase; its 'wingbeat' clip over them)
    else if (BIRD_AIR[anim] && SPECIES[sp]?.kind === 'bird') (a.anim = BIRD_AIR[anim]), (a.air = true);
    a.dead = a.anim === 'dead';
    if (face?.mood) a.mood = face.mood;
    pose(F, a, t, dt);
    face?.step?.(F, a, dt);
    root.position.y = lift;
    root.rotation.z = a.dead ? Math.PI / 2 : 0;
  };
}

/**
 * WP-ANIMALFACE2: the mood a page's address asks a stand-in to show (?mood=fear|calm|alert|anger|joy: the rules'
 * creatureFace.json mood.bench preset over a calm mood's every key, as sim/animalLife.js keeps one), or null.
 */
export function benchMood(search = '', presets = {}) {
  const k = new URLSearchParams(search ?? '').get('mood');
  const P = k ? presets?.[k] : null;
  if (!P) return null;
  return { fear: 0, anger: 0, joy: 0, alert: 0, rest: 0, earYaw: 0, prick: 0, flat: 0, droop: 0, tail: 'low', wag: 0, tuck: 0, lash: 0, high: 0, hackles: 0, arch: 0, snarl: 0, eyes: 0.5, heard: null, seenN: 0, ...P };
}

/** A bird's clips in the air (editor/animations.js ANIMAL_CLIPS.bird) as the simulation's acts (sim/animals.js wingbeat). */
const BIRD_AIR = { fly: 'flap', wingbeat: 'flap', takeOff: 'takeoff', glide: 'glide', soar: 'soar', land: 'land' };
/**
 * What a bird standing in does with its wings in the clip it plays (the simulation's act: 'flap', 'takeoff', 'glide',
 * 'soar', 'land'), or null (not a bird, on the ground, held still): its wash on the stage (rig/birdFlyer.js, WP-WASH4).
 */
export function birdAirAct(A, clip, playing = true) {
  if (!playing || A?.kind !== 'animal' || SPECIES[A.animal?.species]?.kind !== 'bird') return null;
  return BIRD_AIR[clip] ?? null;
}

/** A rig with no object of its own stood for (WP-F): a stone plinth, a post and a ring, 1.6 m high. */
function rigItemMarker(THREE) {
  const g = new THREE.Group();
  g.name = 'rigItemMarker';
  const stone = new THREE.MeshStandardMaterial({ color: 0x6d6a64, roughness: 0.9 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89b4a, roughness: 0.35, metalness: 0.8 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.2, 24), stone);
  plinth.position.y = 0.1;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 12), brass);
  post.position.y = 0.8;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 10, 32), brass);
  ring.position.y = 1.4;
  g.add(plinth, post, ring);
  return g;
}
/**
 * Its tack on it as the world draws it (FEAT-461, render/animalTack.js: its kit's gear; the lead hanging, the reins on its
 * neck: no line on the stage), after each pose. → the pose.
 */
async function withTack(F, e, pose) {
  if (!e.gear) return pose;
  const T = await import('../render/animalTack.js');
  if (!T.wearTack(F, e)) return pose;
  return (m, t, dt) => {
    pose(m, t, dt);
    T.updateTack(F, e, { rung: 0, dist: 0 });
  };
}
/** The figure built as the world builds it, standing at the origin. */
export async function buildStandIn(A) {
  const THREE = await import('three');
  let F = null, root, poseFn, tall = 1, M = null, C = null, SW = null, BW = null, SH = null;
  if (shellOf(A)) {
    // (a person whose body is a 📦 object rigged as one: its own mesh on the operator's bones, the Rig's clips on it, his
    // clothes fitted to it and his kit's hat and belt on it: render/shellCloth.js)
    const R = await import('../render/fittedPerson.js');
    const SC = await import('../render/shellCloth.js');
    F = await SC.buildShellPerson(shellOf(A));
    SH = await SC.dressShell(F, A);
    root = F.root;
    tall = Math.max(0.5, F.tall);
    let last = 0;
    poseFn = (m, t) => {
      R.posePerson(F, m.anim, t);
      SH.update(Math.max(0, Math.min(0.1, t - last)));
      last = t;
    };
  } else if (A.kind === 'dog') {
    const dogs = await import('../render/dogs.js');
    const animals = await import('../render/animals.js');
    const { BREEDS } = await import('../files/creatures.js');
    await dogs.dogFigureReady(); // (its body read from its file first: render/partFigures.js)
    F = dogs.buildDog(A.dog?.breed ?? 'shepherd', A.dog?.size ?? 1);
    if (!F.beast && !F.world) animals.mergeCreature(F);
    // (its coat as groomed, as the world draws it: render/furGroom.js)
    try {
      dogs.applyDogGroom(F, { breed: A.dog?.breed ?? 'shepherd', size: A.dog?.size ?? 1, groom: A.dog?.groom ?? null });
    } catch (e) {
      console.warn('[rig] stand-in fur', e);
    }
    root = F.root;
    tall = (BREEDS[A.dog?.breed]?.withers ?? 0.6) * (A.dog?.size ?? 1);
    poseFn = (m, t, dt) => dogs.poseDog(F, { anim: m.anim, speed: m.speed }, t, dt);
    poseFn = await withTack(F, { breed: A.dog?.breed ?? 'shepherd', size: A.dog?.size ?? 1, gear: A.kit?.gear ?? null }, poseFn);
  } else if (A.kind === 'animal') {
    const animals = await import('../render/animals.js');
    const { COATS } = await import('../files/creatures.js');
    const sp = SPECIES[A.animal?.species] ? A.animal.species : 'cat';
    const coat = A.animal?.coat && A.animal.coat !== 'auto' && COATS[A.animal.coat] ? A.animal.coat : SPECIES[sp].coats[0];
    // (a hoofed one's body read from its file first: render/beasts.js)
    await animals.animalFiguresReady([sp]);
    F = animals.buildAnimal(sp, coat, A.animal?.size ?? 1, A.animal?.body ? { meshId: A.animal.body } : {});
    if (!F.beast && !F.world) animals.mergeCreature(F);
    // (its coat or fur as groomed; a skinned beast, a bird, a snake have none: render/furGroom.js)
    if (!F.beast)
      try {
        animals.applyAnimalGroom(F, { species: sp, coat, size: A.animal?.size ?? 1, groom: A.animal?.groom ?? null });
      } catch (e) {
        console.warn('[rig] stand-in fur', e);
      }
    root = F.root;
    tall = (SPECIES[sp]?.shoulder ?? 0.4) * (A.animal?.size ?? 1);
    // (WP-ANIMALFACE2: its close face live as in the world: the pupils by the light and the mood (?mood=), a bird's blink)
    const CF = await import('../render/creatureFace.js');
    const face = { mood: benchMood(globalThis.location?.search, CF.CREATURE_FACE.mood?.bench), step: (G, a, dt) => G.face && (CF.creatureFaceMood(G, a, dt), CF.creatureFaceLight(G, dt), CF.creatureFaceBlink(G, dt, a)) };
    poseFn = animalPoser(F, sp, tall, animals.poseAnimal, root, face);
    if (F.beast && !F.fitted) poseFn = await withTack(F, { species: sp, size: A.animal?.size ?? 1, gear: A.kit?.gear ?? null }, poseFn);
  } else if (A.kind === 'rigged') {
    // (a rigged object of the library, no four-legged one: its own mesh on its skeleton, fitted to the stage)
    const { getEntry } = await import('../objects/modelLibrary.js');
    const R = await import('../render/riggedObject.js');
    const E = getEntry(A.rigged?.entry ?? A.entry);
    if (!E) throw new Error(`${A.name ?? 'Its object'} is not in the library (📦 Objects)`);
    if (A.rigged?.kind === 'mapped') {
      // (a mapped object, FEAT-169: its rig file's skeleton or one from its shape, its parts' forces in the Rig's weather)
      const W = await import('./weatherPanel.js');
      F = R.buildMappedFigure(E, { fit: 3.6, ref: A.rigged.rigFile ?? null, rigs: await import('./rigFiles.js'), weather: W.rigWeather });
      poseFn = (m, t, dt) => R.poseMapped(F, m.anim, t, dt);
    } else {
      F = R.buildRiggedFigure(E, { fit: 3.6 });
      poseFn = (m, t) => R.poseRigged(F, m.anim, t);
    }
    root = F.root;
    tall = Math.max(0.5, F.tall);
    // (a rig of pivots in the Rig's weather, FEAT-169: the frigate's sails, flags and cords on her simulation's
    // cloth and lines, render/rigShipWeather.js; the tank's parts all rigid: none)
    if (F.rigKind === 'pivots') {
      const W = await import('./weatherPanel.js');
      SW = await (await import('../render/rigShipWeather.js')).shipWeather(F, E, W.rigWeather, { rigs: await import('./rigFiles.js') }).catch((e) => (console.warn('[rig] ship weather', e), null));
      if (SW) {
        F.shipWeather = SW;
        const pose = poseFn;
        poseFn = (m, t, dt) => (pose(m, t, dt), SW.update(m.anim, t, dt));
      }
    }
  } else if (A.kind === 'creature') {
    // (an ape, a monkey, the giant spider, a sea creature: its figure as its renderer builds it, its pose by code on the
    // spot, its saved clips played by its own pose as in the world: rig/creatureStandIns.js)
    C = await (await import('./creatureStandIns.js')).creatureStandIn(A.creature?.type);
    F = C.F;
    root = C.root;
    tall = C.tall;
    poseFn = (m, t, dt) => C.pose(m.anim, t, dt);
  } else if (A.kind === 'rigItem') {
    // (a rig of a rig file, WP-F: its 📦 object as drawn from its file, in its own frame; a marker when it has none or it
    // will not read: a place or a routine, the volcano's, the feast's)
    root = new THREE.Group();
    root.name = `rigItem:${A.rigItem?.item ?? A.rigItem?.id}`;
    const id = A.rigItem?.object;
    // (FEAT-243: a rig whose joints carry the object's pieces, the container crane's: drawn with them, its keyed
    // animations played on them, rig/jointPieces.js)
    let rig = null;
    try {
      rig = A.rigItem?.file ? (await import('./rigFiles.js')).rigOf(A.rigItem.file, A.rigItem.id) : null;
    } catch {
      rig = null;
    }
    const jointed = rig?.joints && Object.values(rig.joints).some((J) => J?.pieces?.length);
    if (id)
      try {
        const OF = await import('../render/objectFiles.js');
        await OF.wantObjectFile(id);
        M = OF.objectModel(id, jointed ? { joints: rig.joints } : {});
      } catch (e) {
        console.warn('[rig] its object not read', id, e?.message ?? e);
        M = null;
      }
    if (M?.group) root.add(M.group);
    else root.add(rigItemMarker(THREE));
    const box = new THREE.Box3().setFromObject(root);
    tall = Math.max(0.5, box.max.y - box.min.y);
    const JP = jointed && M?.group ? (await import('./jointPieces.js')).jointPoser(rig, M.group) : null;
    poseFn = JP ? (m, t) => JP(m.anim, t) : () => {};
  } else {
    const t = A.vehicle?.type ?? 'car';
    const params = VEHICLE_TYPES[t]?.paint ? { bodyColor: A.vehicle?.paint } : {};
    if (t === 'suv') {
      const V = await import('./suvMesh.js');
      await (await import('../render/objectFiles.js')).wantObjectFile(V.SUV_OBJECT);
      M = V.buildSuvMesh(params);
    }
    else if (t === 'tank') M = (await import('./tankMesh.js')).buildTankMesh(params);
    else if (t === 'motorcycle') {
      const B = await import('./motorcycleMesh.js');
      await (await import('../render/objectFiles.js')).wantObjectFile(B.BIKE_OBJECTS[params.kind === 'bicycle' ? 'bicycle' : 'motorcycle']);
      M = B.buildMotorcycleMesh(params);
    }
    else {
      const V = await import('./vehicleMeshes.js');
      await (await import('../render/objectFiles.js')).wantObjectFile(V.CAR_OBJECT);
      M = V.buildCarMesh(params);
    }
    root = M.group;
    const box = new THREE.Box3().setFromObject(root);
    tall = Math.max(0.5, box.max.y - box.min.y);
    let spin = 0;
    poseFn = (m, time, dt) => {
      // (on the spot: its wheels turned at its speed, its body on its springs)
      spin += (m.speed * dt) / 0.35;
      // (a car of its rig file's joints by them, FEAT-176: car.rig.json)
      if (M.pose) M.pose({ spinF: spin, spinR: spin });
      else for (const w of M.wheels ?? []) if (w.spin) w.spin.rotation.z = -spin;
      if (M.wheelF) M.wheelF.rotation.z = -spin;
      if (M.wheelR) M.wheelR.rotation.z = -spin;
      if (M.body) {
        M.body.position.y = m.anim === 'idle' ? 0.004 * Math.sin(time * 30) : m.speed ? 0.01 * Math.sin(time * 9) : 0;
        M.body.rotation.x = m.anim === 'lean' || m.anim === 'steer' || m.anim === 'turn' ? 0.12 * Math.sin(time * 1.5) : 0;
        M.body.rotation.z = m.anim === 'wheelie' ? 0.35 : 0;
      }
    };
  }
  // (a dog or an animal in the Rig's wind, FEAT-169: its tail, ears, head and lean, its fur; a fitted one's motion map
  // names its parts' forces: rig/rigWind.js; walking into a gale, its stride shortened)
  if (F && (A.kind === 'dog' || A.kind === 'animal')) {
    const W = await import('./weatherPanel.js');
    let motion = null;
    if (A.animal?.body) motion = (await import('../objects/modelLibrary.js')).getEntry(A.animal.body)?.motion ?? null;
    BW = (await import('./rigWind.js')).beastWind(F, W.rigWeather, { motion });
    const pose = poseFn;
    poseFn = (m, t, dt) => (pose(BW.pace(m), t, dt), BW.apply(t, dt));
  }
  root.traverse?.((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  // (its fur's wind and weather each frame it is drawn, as in the world)
  if (F?.shells?.length) {
    const fg = await import('../render/furGroom.js');
    let last = performance.now();
    for (const m of F.shells)
      m.onBeforeRender = () => {
        const now = performance.now();
        fg.updateCreatureFur(F, Math.min(0.1, (now - last) / 1000));
        last = now;
      };
  }
  // (a dog's or an animal's clips by keys, rig/beastClips.js: a saved one plays in place of its built-in move; the editor's own while it is open)
  let BC = F ? await import('./beastClips.js') : null;
  if (BC && !Object.keys(BC.bonesOf(F)).length) BC = null;
  const first = shellOf(A) ? 'idle' : A.kind === 'rigItem' ? 'stand' : A.kind === 'creature' ? CREATURE_STAND_INS[A.creature?.type]?.first ?? 'stand' : A.kind === 'vehicle' ? 'idle' : A.kind === 'rigged' ? 'stand' : A.kind === 'animal' && SPECIES[A.animal?.species]?.kind === 'snake' ? 'coil' : 'stand';
  const S = {
    root,
    kind: A.kind,
    figure: F ?? M,
    tall,
    clip: first,
    motion: clipMotion(A, first),
    /** Held (the Rig opens on a still pose: nothing plays until a clip is picked or ▶ pressed). */
    playing: false,
    t: 0,
    /** A beast's: its clips by keys (rig/beastClips.js), the key they are kept under, the one being edited (or null). */
    keys: BC,
    figKey: BC ? BC.figureKey(F) : null,
    editing: null,
    /** The clip that plays now: the one edited, a saved one of this id, else null (its built-in move). */
    keyed() {
      return S.editing ?? (BC ? BC.clipFor(S.figKey, S.clip) : null);
    },
    /** How long one of its moves by code is (s; a rigged object's: RIG_CLIPS), else null (rig/beastClipPanel.js bakes 2 s). */
    lenOf: (id) => (A.kind === 'rigged' ? (A.rigged?.clips ?? RIG_CLIPS[A.rigged?.kind])?.[id]?.len ?? null : null),
    /** Its built-in move id at t (for a bake): the pose by code, as if nothing were saved. */
    poseBuiltIn(id, t, dt) {
      // (its saved clips not played by its pose here: the stage plays them itself, rig/beastClips.js clipOf)
      if (F) F.noClips = true;
      try {
        poseFn(typeof id === 'string' ? clipMotion(A, id) : id, t, dt);
      } finally {
        if (F) F.noClips = false;
      }
    },
    play(id) {
      S.clip = id;
      S.motion = clipMotion(A, id);
      S.playing = true;
    },
    pause() {
      S.playing = false;
    },
    resume() {
      S.playing = true;
    },
    /** Moved by another (at heel): its pose this frame. */
    drive(m) {
      S.clip = m.anim;
      S.motion = m;
      S.playing = true;
    },
    update(dt) {
      const d = S.playing ? dt : 0;
      S.t += d;
      // (the one edited: its keys as they are, on the timeline's time; a saved one over its built-in move, as in the
      // world: a gait by the stride's phase, replacing, layered or added by its weight, rig/beastClips.js playClip)
      if (S.editing) {
        // (a creature's: its pose by code first, its keys' places on it; its flat bones from its keys after: C.keyed)
        if (C) S.poseBuiltIn(S.motion, S.t, 0);
        BC.applyPose(F, BC.sampleClip(S.editing, S.t), root);
        C?.keyed?.();
      } else if (C) poseFn(S.motion, S.t, d);
      else {
        const K = S.keyed();
        S.poseBuiltIn(S.motion, S.t, d);
        if (K) BC.playClip(F, K, S.t, root);
      }
      root.updateMatrixWorld?.(true);
    },
    dispose() {
      root.parent?.remove(root);
      SH?.dispose();
      SW?.dispose();
      BW?.dispose();
      if (M?.dispose) M.dispose();
      else root.traverse?.((o) => o.geometry?.dispose?.());
    },
  };
  S.update(0);
  return S;
}
