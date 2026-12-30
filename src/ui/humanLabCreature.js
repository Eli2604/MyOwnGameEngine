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
 *                                 eyes(hex), focus(v) (its head's world point into v), update(t, dt), state() }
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

export function labCreature({ scene }) {
  let F = null, D = null, building = null, on = false, faceId = 'calm', bodyId = 'still';
  const d = { anim: 'stand', speed: 0, p: [0, 0, 0], seed: CREATURE.seed, mood: creatureMood() };
  const L = { mood: true, twitch: true, hackles: true, face: true };
  const build = async () => {
    D ??= await import('../render/dogs.js');
    await D.dogFigureReady();
    F = D.buildDog(CREATURE.breed, 1);
    if (!F) throw new Error('the dog\'s figure was not read');
    F.root.position.fromArray(CREATURE.at);
    F.root.rotation.y = (CREATURE.yaw * Math.PI) / 180;
    // (its eyes' own material, so their colour is this dog's)
    for (const e of F.eyes ?? []) e.traverse?.((o) => o.isMesh && (o.material = o.material.clone()));
    scene.add(F.root);
    return F;
  };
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
    coat(hex) {
      const C = coatOf(hex);
      for (const m of F?.mats ?? []) {
        const U = m.userData?.furU;
        if (!U) continue;
        U.uBack.value.setRGB(...C.back);
        U.uBody.value.setRGB(...C.body);
        U.uBelly.value.setRGB(...C.belly);
        U.uMask.value.setRGB(...C.mask);
      }
      return C;
    },
    eyes(hex) {
      for (const e of F?.eyes ?? []) e.traverse?.((o) => o.isMesh && o.material?.color?.set(hex));
      return hex;
    },
    focus(v) {
      const H = F?.head ?? F?.neck ?? F?.root;
      return H ? H.getWorldPosition(v) : v;
    },
    update(t, dt) {
      if (!on || !F) return;
      D.poseDog(F, d, t, dt);
      D.poseDogMood(F, d, t, L);
    },
    state: () => ({ shown: on && !!F, face: faceId, body: bodyId, mood: { ...d.mood } }),
  };
  return api;
}
