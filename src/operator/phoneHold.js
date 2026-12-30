/**
 * The phone in his hand through the phone clips (FEAT-458 WP-PHONECALL; docs/engine/people/humans-and-archetypes.md#a-phone-call-and-a-text):
 * the clip keeps its object (src/files/rules/clipObjects.json: type phone, its track held), and the figure holds it, so
 * the Rig, the clip editor and the world all show it moving with his hand.
 *
 *   phoneStep(fig, dt)    OperatorFigure.update (operator/rig.js), after his pose: the 📦 library's phone
 *                         (src/files/rules/phoneCalls.json object: kit/tools/cellphone, its file's levels) on his right
 *                         hand's grip (fig.A.knifeHand: the grip's frame, the phone in it by the rules' inHand), shown while
 *                         the clip's held track is ≥ 0.5 (out of the pocket); his fingers on it (fig.handPose: the call
 *                         hand's grip, both thumbs over the screen writing, one pressing in turn; the rig file's poses,
 *                         operator/figureDetail.js: posed on the close rungs only, the hands drawn whole in that pose on
 *                         the near rung); on the call his lips on a murmur (his face's level 2 only: close up), unless a
 *                         line of his own is going. Off the phone clips: the phone hidden, his hands' pose given back.
 *   PHONE_ID              the library object's id
 */
import * as THREE from 'three';
import { clipObjectOf, clipObjectState } from '../sim/clipObjects.js';
import { PHONE_RULES, phoneHandPose, murmurLine } from '../sim/phoneCalls.js';
import { kitObjectModel } from './kitGear.js';

export const PHONE_ID = PHONE_RULES.object;

/** The phone on his right hand's grip (made the first time he takes it out). */
function phoneOn(fig) {
  if (fig.phoneObj) return fig.phoneObj;
  const hand = fig.bones?.handR;
  if (!hand) return null;
  const g = new THREE.Group();
  g.name = 'phone';
  const T = fig.A?.knifeHand;
  const I = PHONE_RULES.inHand ?? {};
  const at = new THREE.Vector3(...(I.at ?? [0, 0, 0]));
  if (T) {
    g.position.copy(T.p).add(at.applyQuaternion(T.q));
    g.quaternion.copy(T.q);
  } else g.position.copy(at);
  g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(I.rot ?? [0, 0, 0]))));
  const M = kitObjectModel(PHONE_ID);
  g.add(M);
  g.visible = false;
  hand.add(g);
  fig.phoneObj = g;
  return g;
}

export function phoneStep(fig, dt = 0) {
  const name = String(fig.shown ?? '').replace(/_[uks]$/, '');
  const C = clipObjectOf(name);
  const on = C?.object?.type === 'phone' && !fig.dead;
  const t = fig.current?.time ?? 0;
  const held = on && (clipObjectState(name, t)?.held ?? 0) >= 0.5;
  const P = held ? phoneOn(fig) : fig.phoneObj;
  if (P) P.visible = held;
  // (his fingers on it: the rig file's poses, over whatever pose the Rig gave his hands; theirs back after)
  const want = held ? phoneHandPose(name, fig.clock ?? 0) : null;
  if (want) {
    if (!fig.phonePosed) {
      fig.phonePosed = true;
      fig.phonePrevPose = fig.handPose ?? null;
    }
    fig.handPose = { ...(fig.phonePrevPose ?? {}), ...want };
  } else if (fig.phonePosed) {
    fig.phonePosed = false;
    fig.handPose = fig.phonePrevPose;
    fig.phonePrevPose = null;
  }
  // (on the call: his lips on a murmur, close up only, as a tavern's talk: never heard)
  if (held && name === 'phoneCall' && fig.faceLevel === 2 && fig.face && !fig.face.speaking && typeof fig.say === 'function') fig.say(murmurLine(fig.clock ?? 0));
}
