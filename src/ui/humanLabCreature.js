/**
 * human.html's creature (WP-HUMANLABUX, the user's check 2026-12-30: "we also had emotions for animals, and the pane isn't
 * updated so we can't see them, nor can we change the hair colour, retina, etc."): with 🐕 Dog chosen the whole dog of the
 * game stands where the man stood (render/dogs.js buildDog, its breed's coat and fur), its moods drawn as the game draws
 * them (poseDogMood: the ears, the eyes, the lips off the teeth, the tail, the hackles; sim/animalLife.js's mood fields),
 * so the pane's groups act on it: emotions (facial and body), eyes (their colour), the coat's colour. The numbers and the
 * lists in src/files/rules/humanLabUx.json creature.
 *
 *   CREATURE                    the rules
 *   CREATURE_FACE, CREATURE_BODY  the facial and the body expressions' ids (the emotions tab's buttons)
 *   creatureMood(face, body)    → the mood (sim/animalLife.js moodStep's fields) for a facial and a body expression
 *   coatOf(hex)                 → { back, body, belly, mask } linear rgb: the coat from one colour (rules creature.coat)
 *   labCreature({ scene })      → { show(on) (→ Promise: built the first time), get shown, face(id), body(id), coat(hex),
 *                                 eyes(hex), focus(v) (its head's world point into v), framing(focus, camera), update(t, dt,
 *                                 eye) (eye: the camera's world position: its fur's shells and fringe by its distance), state() }
 * WP-FURCLOSE2: its coat's fringe (render/coatCards.js buildPartFins: fins along its outline, close up) built with it, their
 * colours with the coat's; its shells between the far rungs' within fur.json close.shells.near of the eye, its fins hidden
 * past fringe.far (render/furClose.js shellsAt).
 *   frameBounds(box, camera, o)  → { centre, dist }: the camera's distance from the box's centre at which the box takes o.fill
 *                                 of the view's height or width (the tighter), plus its half depth (WP-HUMANLABFIX)
 * WP-ANIMALTOOLS (FEAT-466, the triage's 807: "a coat colour set on one is not carried to the other"): the lab's dog is two
 * models (this whole dog, and the close-up head with its skin as cloth, ui/headClothLab.js), its colours kept in one place:
 *   dogLooks()                  → { get(), set({ coat, eyes }) (hex; null: as built), on(fn) (fn(looks) now and at each set;
 *                                 → off) }: what both draw from; labCreature({ scene, looks }) and the head
 *                                 (models/dogHead.js tintDogHead) each follow it, so a colour set while either shows is on both
 */
import * as THREE from 'three';
import RULES from '../files/rules/humanLabUx.json' with { type: 'json' };

export const CREATURE = RULES.creature;
export const CREATURE_FACE = Object.keys(CREATURE.face);
export const CREATURE_BODY = Object.keys(CREATURE.body);

export const creatureMood = (face = 'calm', body = 'still') => ({ ...CREATURE.base, ...(CREATURE.face[face] ?? {}), ...(CREATURE.body[body] ?? {}) });

const lin = (hex) => new THREE.Color(hex).toArray();
export function coatOf(hex) {
  const c = lin(hex), K = CREATURE.coat;
  const by = (k) => c.map((v) => Math.min(1, v * k));
  return { back: by(K.back), body: c, belly: by(K.belly), mask: by(K.mask) };
}

/**
 * (WP-HUMANLABFIX) The distance at which box fills o.fill of a perspective camera's view: its height by the vertical field of
 * view, its width (the larger of its x and z extents: the view turns round it) by the aspect, the tighter of the two, plus
 * half its depth (the near side of the box is nearer the camera than its centre). → { centre, dist }.
 */
export function frameBounds(box, camera, { fill = 0.6 } = {}) {
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const t = Math.tan(((camera?.fov ?? 24) * Math.PI) / 360), aspect = camera?.aspect ?? 1.6;
  const across = Math.max(size.x, size.z), deep = Math.min(size.x, size.z);
  const dist = Math.max(size.y / 2 / t, across / 2 / (t * aspect)) / Math.max(0.05, fill) + deep / 2;
  return { centre, dist };
}

/** WP-ANIMALTOOLS: the lab dog's colours, one source for its two models (the whole dog, its close-up head). */
export function dogLooks(init = {}) {
  const S = { coat: init.coat ?? null, eyes: init.eyes ?? null };
  const fns = new Set();
  return {
    get: () => ({ ...S }),
    set(patch = {}) {
      for (const k of ['coat', 'eyes']) if (k in patch) S[k] = patch[k] || null;
      for (const fn of fns) fn({ ...S });
      return { ...S };
    },
    on(fn) {
      fns.add(fn);
      fn({ ...S });
      return () => fns.delete(fn);
    },
  };
}

export function labCreature({ scene, looks = null }) {
  let F = null, D = null, CC = null, FC = null, building = null, on = false, faceId = 'calm', bodyId = 'still';
  const recolour = () => CC?.recolourPartFins(F);
  const _e = new THREE.Vector3();
  const d = { anim: 'stand', speed: 0, p: [0, 0, 0], seed: CREATURE.seed, mood: creatureMood() };
  const L = { mood: true, twitch: true, hackles: true, face: true };
  const build = async () => {
    D ??= await import('../render/dogs.js');
    await D.dogFigureReady();
    F = D.buildDog(CREATURE.breed, 1);
    if (!F) throw new Error('the dog\'s figure was not read');
    // (WP-FURCLOSE2: its coat's fringe along its outline close up, its parts' own fins)
    CC ??= await import('../render/coatCards.js');
    FC ??= await import('../render/furClose.js');
    CC.buildPartFins(F, CREATURE.seed ?? 1);
    F.root.position.fromArray(CREATURE.at);
    F.root.rotation.y = (CREATURE.yaw * Math.PI) / 180;
    // (its eyes' own material, so their colour is this dog's)
    for (const e of F.eyes ?? []) e.traverse?.((o) => o.isMesh && (o.material = o.material.clone()));
    scene.add(F.root);
    // (WP-ANIMALTOOLS: the colours set before it was built, or on the head meanwhile: the one store's)
    if (looks) paint(looks.get());
    return F;
  };
  /** Its coat from one colour (null: as built: nothing changed). */
  const paintCoat = (hex) => {
    if (!hex) return null;
    const C = coatOf(hex);
    for (const m of F?.mats ?? []) {
      const U = m.userData?.furU;
      if (!U) continue;
      U.uBack.value.setRGB(...C.back);
      U.uBody.value.setRGB(...C.body);
      U.uBelly.value.setRGB(...C.belly);
      U.uMask.value.setRGB(...C.mask);
    }
    // (its fringe's fins in the coat's colours too, WP-FURCLOSE2)
    if (F) recolour();
    return C;
  };
  const paintEyes = (hex) => {
    if (hex) for (const e of F?.eyes ?? []) e.traverse?.((o) => o.isMesh && o.material?.color?.set(hex));
    return hex;
  };
  const paint = (L) => (paintCoat(L.coat), paintEyes(L.eyes));
  // (each set: drawn on it as it is, once it is built)
  looks?.on((L) => F && paint(L));
  const api = {
    async show(v) {
      on = !!v;
      if (on && !F) await (building ??= build());
      if (F) F.root.visible = on;
      return on;
    },
    get shown() {
      return on && !!F;
    },
    face(id) {
      if (CREATURE.face[id]) faceId = id;
      d.mood = creatureMood(faceId, bodyId);
      return faceId;
    },
    body(id) {
      if (CREATURE.body[id]) bodyId = id;
      d.mood = creatureMood(faceId, bodyId);
      return bodyId;
    },
    /** Its coat from one colour; with looks, set there (the head takes it too: WP-ANIMALTOOLS). → coatOf(hex). */
    coat(hex) {
      if (looks) return looks.set({ coat: hex }), coatOf(hex);
      return paintCoat(hex) ?? coatOf(hex);
    },
    eyes(hex) {
      if (looks) return looks.set({ eyes: hex }), hex;
      return paintEyes(hex);
    },
    /**
     * (WP-HUMANLABFIX, the lead's shot: under the head focus the dog was framed at the man's head distance, its head filling
     * the view) its framing by its own bounds: Focus on head its head (with its ears and muzzle), any other its whole body
     * (rules creature.frame). → { centre, dist, yaw } or null (not shown).
     */
    framing(focus, camera) {
      if (!on || !F) return null;
      const R = CREATURE.frame[focus === 'head' ? 'head' : 'body'];
      F.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(focus === 'head' ? F.head ?? F.root : F.root);
      if (box.isEmpty()) return null;
      return { ...frameBounds(box, camera, R), yaw: R.yaw ?? null };
    },
    focus(v) {
      const H = F?.head ?? F?.neck ?? F?.root;
      return H ? H.getWorldPosition(v) : v;
    },
    update(t, dt, eye = null) {
      if (!on || !F) return;
      D.poseDog(F, d, t, dt);
      D.poseDogMood(F, d, t, L);
      // (WP-FURCLOSE2: its shells between the far rungs' and its fringe by its head's distance from the eye)
      const dist = eye ? api.focus(_e).distanceTo(eye) : null;
      F.root.traverse((o) => o.isInstancedMesh && o.geometry?.attributes?.aFurK && FC.setShellCount(o, FC.shellsAt(D.DOG_SHELLS, dist)));
      CC.setCoatFins(F, dist == null || dist < CC.FRINGE.far);
    },
    state: () => ({ shown: on && !!F, face: faceId, body: bodyId, mood: { ...d.mood } }),
  };
  return api;
}
