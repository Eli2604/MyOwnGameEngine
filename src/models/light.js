/**
 * A light placed in a scene (request 2026-12-15): an omni light (a bulb: all round) or a
 * directional one (a beam: pan, tilt, cone), with its colour, strength, reach and when it is on.
 * It has no voxels; render/sceneLights.js gives it a real light from the view's light rig
 * (render/lightRig.js). Placed in Edit world (+ Add › Lights) or by the assistant's addLight.
 */
export const LIGHT_KINDS = { omni: 'Omni (a bulb: all round)', directional: 'Directional (a beam: aimed)' };
export const LIGHT_WHEN = ['always', 'night', 'off'];

export default {
  label: 'Light',
  about: 'A light source: omni (all round) or directional (a beam), its colour, strength, reach and when it is on',
  inert: true,
  paramGroups: ['Light', 'Direction', 'Position'],
  params: {
    name: { value: 'Light', label: 'Name' },
    kind: { value: 'omni', options: Object.keys(LIGHT_KINDS), label: 'Kind (omni: all round; directional: a beam)', group: 'Light' },
    colour: { value: '#ffffff', color: true, label: 'Colour', group: 'Light' },
    intensity: { value: 12, min: 0, max: 200, step: 0.5, label: 'Strength', group: 'Light' },
    range: { value: 18, min: 1, max: 200, step: 0.5, label: 'Reach (m)', group: 'Light' },
    when: { value: 'always', options: LIGHT_WHEN, label: 'On', group: 'Light' },
    castShadow: { value: false, label: 'Cast shadows', group: 'Light' },
    cone: { value: 50, min: 2, max: 160, step: 1, label: 'Beam cone (° across)', group: 'Direction' },
    pan: { value: 0, min: -180, max: 180, step: 1, label: 'Aim: round (°)', group: 'Direction' },
    tilt: { value: 35, min: -90, max: 90, step: 1, label: 'Aim: down (°)', group: 'Direction' },
    height: { value: 2.5, min: 0.1, max: 60, step: 0.1, label: 'Height (m)', group: 'Position' },
  },
  build(p) {
    const pan = (p.pan * Math.PI) / 180;
    const tilt = (p.tilt * Math.PI) / 180;
    const dir = [Math.sin(pan) * Math.cos(tilt), -Math.sin(tilt), Math.cos(pan) * Math.cos(tilt)];
    return {
      prims: [],
      light: {
        name: p.name,
        kind: p.kind === 'directional' ? 'directional' : 'omni',
        colour: p.colour,
        intensity: p.intensity,
        range: p.range,
        cone: ((p.cone / 2) * Math.PI) / 180,
        when: LIGHT_WHEN.includes(p.when) ? p.when : 'always',
        castShadow: !!p.castShadow,
        p: [0, p.height, 0],
        dir,
      },
    };
  },
};
