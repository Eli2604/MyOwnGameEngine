/**
 * A creature's coat shown on the 📦 Objects stage with its groom's own fur (WP-COATS2, FEAT-275): the coat picked in
 * the Coat row drawn as the world draws the animal in it, by the world's own renderers (render/animals.js the animals
 * and birds: their merged fur's shells, a hoofed one's hide and its shells, the guard-hair cards close up, a bird's
 * feathers; render/dogs.js a dog's breed; render/apes.js an ape), standing on the turntable, its fur's shells and cards
 * by its distance from the stage's camera as at that rung in the world (render/animals.js animalLod, render/coatCards.js
 * CoatCardRung, render/furClose.js shellsAt). Not a tint of the mesh's parts by the coat's root colours any more: that
 * stays only for a coat no renderer draws (the monkeys: objects/objectLooks.js coatColors).
 *
 *   coatPreviewMember(E, key, { SPECIES, BREEDS, APES })  → { kind: 'animals' | 'dogs' | 'apes', member } the member of
 *                                                            the preview's world that wears coat key of entry E, or null
 *   const P = coatPreview(parent)   its group under parent (the stage's scene)
 *   await P.show(E, key)            → whether it is drawn with fur (false: no renderer draws that coat; nothing shown)
 *   P.update(dt, eye)               each frame: the renderer's update, eye the camera's place (the rung by its distance)
 *   P.box()                         its bounds once drawn (THREE.Box3), else null; P.clear(); P.shown; P.kind
 *
 * The preview's world is the renderers' world of one member (as the Groups' stage's: editor/groups/stage.js), at the
 * stage's middle, facing as the world's yaw 0; its groom its species' coat's (a kept preset in this browser over its
 * entry's, sim/groomPresets.js), as the world's animal without a groom of its own.
 */
import * as THREE from 'three';
import { objectCoats } from './objectLooks.js';
import { lod } from '../render/lod.js';

/** The member wearing coat key of creature entry E (its coat's species drawn by a renderer), or null. */
export function coatPreviewMember(E, key, { SPECIES = null, BREEDS = null, APES = [] } = {}) {
  const L = objectCoats(E)?.list.find((l) => l.key === key);
  if (!L) return null;
  const at = { p: [0, 0, 0], yaw: 0, size: 1, speed: 0, anim: 'stand', seed: 1 };
  if (SPECIES?.[L.species]) return { kind: 'animals', member: { ...at, species: L.species, coat: key } };
  if (L.species === 'dog' && BREEDS?.[key]) return { kind: 'dogs', member: { ...at, breed: key, mode: 'heel' } };
  if (APES.includes(L.species)) return { kind: 'apes', member: { ...at, species: L.species, role: L.species === 'gorilla' ? 'silverback' : null, phase: 0, troop: 0, pitch: 0 } };
  return null;
}

/** The models the members are read against (library/models/animal.json SPECIES, library/models/dog.json BREEDS, the apes' figures). */
async function previewModels() {
  const [{ SPECIES }, { BREEDS }, { APE_FIGURES }] = await Promise.all([import('../files/creatures.js'), import('../files/creatures.js'), import('../render/apeAnatomy.js')]);
  return { SPECIES, BREEDS, APES: Object.keys(APE_FIGURES) };
}

/** A renderer of the world's for kind, under group (made once, kept). */
async function rendererOf(kind, group) {
  if (kind === 'animals') return new (await import('../render/animals.js')).AnimalRenderer(group);
  if (kind === 'dogs') return new (await import('../render/dogs.js')).DogRenderer(group);
  return new (await import('../render/apes.js')).ApeRenderer(group);
}

const EMPTY = () => ({ time: 0, animals: [], dogs: [], apes: [] });

export function coatPreview(parent) {
  const group = new THREE.Group();
  group.name = 'coatPreview';
  parent.add(group);
  const R = {};
  let world = null, kind = null, seq = 0, warned = false;
  /** Its member taken off its renderer (an empty world drawn: the renderer drops the figures it no longer sees). */
  function clear() {
    if (world && kind && R[kind]) {
      try {
        R[kind].update(EMPTY(), world.time, 0, null);
      } catch (e) {
        console.warn('coat preview: clearing', e);
      }
    }
    world = null;
    kind = null;
  }
  return {
    group,
    get shown() {
      return !!world;
    },
    get kind() {
      return kind;
    },
    async show(E, key) {
      const s = ++seq;
      const M = key ? coatPreviewMember(E, key, await previewModels()) : null;
      if (!M) {
        if (s === seq) clear();
        return false;
      }
      // (the species' coats read first: its groom and its cards by them, sim/groomPresets.js; its body from its file)
      const { loadSpeciesPresets } = await import('../sim/groomPresets.js');
      await loadSpeciesPresets().catch((e) => console.warn('coat preview: the creatures’ coats not read', e));
      if (M.kind === 'animals') await (await import('../render/animals.js')).animalFiguresReady([M.member.species]);
      else if (M.kind === 'dogs') await (await import('../render/dogs.js')).dogFigureReady();
      R[M.kind] ??= await rendererOf(M.kind, group);
      if (s !== seq) return false;
      clear();
      world = { ...EMPTY(), [M.kind]: [M.member] };
      kind = M.kind;
      warned = false;
      return true;
    },
    clear() {
      ++seq;
      clear();
    },
    /** Drawn dt s on, seen from eye (THREE.Vector3 in the scene's frame: the rung by its distance). */
    update(dt, eye) {
      if (!world) return;
      world.time += dt;
      // (the world view's frustum is not this stage's: none while it is drawn, render/lod.js)
      const was = lod.inView;
      lod.inView = null;
      try {
        R[kind].update(world, world.time, dt, eye);
      } catch (e) {
        if (!warned) console.warn('coat preview', e);
        warned = true;
      } finally {
        lod.inView = was;
      }
    },
    box() {
      if (!world) return null;
      const b = new THREE.Box3().setFromObject(group);
      return b.isEmpty() ? null : b;
    },
  };
}
