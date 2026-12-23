/**
 * Keys held, with how far (PLAN3 phase BU): the walk's set of held key codes (player/walk.js keys),
 * which a gamepad's sticks and triggers also hold part way (ui/input.js). has(code) is a key held
 * (a key, or a stick past half way); level(code) 0..1 is how far: 1 for a key, the stick's or the
 * trigger's travel past its dead zone for the gamepad. What drives, flies and sails reads the
 * level (keyLevel), so a stick steers a car a little and a trigger opens the throttle part way.
 */
export class AnalogKeys extends Set {
  constructor(it) {
    super(it);
    this.analog = new Map();
  }
  level(code) {
    const a = this.analog.get(code) ?? 0;
    // (a key held: all the way, unless a stick holds it, part way)
    return a > 0 ? a : super.has(code) ? 1 : 0;
  }
  clear() {
    super.clear();
    this.analog?.clear();
  }
}

/** How far a key is held, 0..1: a set of keys (1 if held), or an AnalogKeys (its level). */
export const keyLevel = (keys, code) => (keys?.level ? keys.level(code) : keys?.has(code) ? 1 : 0);
/** The most of several codes (a key and its arrow). */
export const keysLevel = (keys, ...codes) => Math.max(0, ...codes.map((c) => keyLevel(keys, c)));

/** A stick's or a trigger's value past the dead zone dz, rescaled to 0..1 beyond it. */
export function pastDeadZone(v, dz) {
  const a = Math.abs(v);
  return a <= dz ? 0 : Math.min(1, (a - dz) / (1 - dz));
}
