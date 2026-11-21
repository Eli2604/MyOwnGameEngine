/**
 * An alarm (PLAN2 F): a siren or a bell, set off by its button (E: you, or a guard who has seen
 * you running to it), a motion sensor (someone, or a vehicle, coming into its field), a tripwire
 * across its front, or a door near it opened. While it sounds, the guards of its side are sent to
 * where it was set off, and the flood lights of its group come on (sim/alarms.js).
 * A camera alarm (trigger: camera) is a gate camera: it watches the road in front of it and
 * reports what comes (a vehicle, people) to the guards before it is at the gate.
 */
export const ALARM_TRIGGERS = ['button', 'motion', 'tripwire', 'door', 'camera'];

export default {
  label: 'Alarm',
  params: {
    trigger: { value: 'button', options: ALARM_TRIGGERS, label: 'Set off by' },
    sound: { value: 'siren', options: ['siren', 'bell'], label: 'Sound' },
    side: { value: 'red', options: ['red', 'blue', 'green', 'none'], label: 'Whose (its guards answer it)' },
    group: { value: '', label: 'Group (its flood lights come on)' },
    range: { value: 12, min: 1, max: 80, step: 0.5, label: 'Sensor reach (m)' },
    field: { value: 100, min: 10, max: 360, step: 5, label: 'Sensor field (° across)' },
    width: { value: 4, min: 0.5, max: 20, step: 0.1, label: 'Tripwire length (m)' },
    duration: { value: 45, min: 5, max: 600, step: 5, label: 'Sounds for (s)' },
    response: { value: 'careful', options: ['careful', 'rush'], label: 'Its guard teams: look carefully (two men), or all run to it' },
    mount: { value: 'pole', options: ['pole', 'wall'], label: 'Mount' },
    height: { value: 2.4, min: 0.5, max: 8, step: 0.1, label: 'Height (m)' },
  },
  build(p) {
    const prims = [];
    const H = p.height;
    if (p.mount === 'pole') prims.push({ shape: 'box', min: [-0.05, 0, -0.05], max: [0.05, H, 0.05], material: 'steel', color: [0.3, 0.31, 0.33], anchored: true });
    // the siren / bell box, a button box under it, a camera's housing
    prims.push({ shape: 'box', min: [-0.15, H - 0.1, 0.05], max: [0.15, H + 0.2, 0.3], material: 'steel', color: p.trigger === 'camera' ? [0.85, 0.85, 0.82] : [0.75, 0.1, 0.08], anchored: true, hidden: true });
    if (p.trigger === 'button' && p.mount === 'pole') prims.push({ shape: 'box', min: [-0.08, 1.1, 0.05], max: [0.08, 1.3, 0.15], material: 'plastic', color: [0.85, 0.75, 0.1], anchored: true });
    return { prims, alarm: { p: [0, H, 0.2], face: [0, 0, 1], button: [0, 1.2, 0.2], ...p } };
  },
};
