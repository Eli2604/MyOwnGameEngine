/**
 * A flood light (PLAN2 F): a lamp on a pole or on a wall bracket, aimed (pan, tilt down), its cone,
 * reach, colour and strength. When it is on (always, at night, when its group's alarm goes off, or
 * by its switch: E at its foot), it lights the world (render/lamps.js) and what is in its light
 * can be seen in the dark (ai/perception.js beamsIn: sim/alarms.js puts the lit lamps there).
 */
import { composeWhen, SEASONS, WHEN_MODES } from './lightWhen.js';
export const LAMP_WHEN = [...WHEN_MODES, 'hours', 'alarm'];
export const LAMP_SEASONS = ['all', ...SEASONS];

/** Its direction (local): pan (° round, 0: along +z, out of its wall) and tilt (° down). */
export function lampDir(pan, tilt) {
  const p = (pan * Math.PI) / 180, t = (tilt * Math.PI) / 180;
  return [Math.sin(p) * Math.cos(t), -Math.sin(t), Math.cos(p) * Math.cos(t)];
}

export default {
  label: 'Flood light',
  params: {
    mount: { value: 'pole', options: ['pole', 'wall'], label: 'Mount' },
    height: { value: 6, min: 1, max: 20, step: 0.1, label: 'Height (m)' },
    pan: { value: 0, min: -180, max: 180, step: 1, label: 'Aim: round (°)' },
    tilt: { value: 30, min: -10, max: 90, step: 1, label: 'Aim: down (°)' },
    cone: { value: 50, min: 5, max: 140, step: 1, label: 'Cone (° across)' },
    range: { value: 35, min: 3, max: 150, step: 1, label: 'Reach (m)' },
    colour: { value: '#fff1d6', color: true, label: 'Colour' },
    intensity: { value: 1, min: 0.1, max: 5, step: 0.1, label: 'Strength (×)' },
    when: { value: 'night', options: LAMP_WHEN, label: 'On (hours: use from/to)' },
    from: { value: 17, min: 0, max: 24, step: 0.5, label: 'On from (hour, when: hours)' },
    to: { value: 23, min: 0, max: 24, step: 0.5, label: 'On to (hour, when: hours)' },
    season: { value: 'all', options: LAMP_SEASONS, label: 'Season (winter: only then)' },
    group: { value: '', label: 'Group (an alarm of it turns it on)' },
  },
  build(p) {
    const steel = { material: 'steel', color: [0.32, 0.33, 0.34], anchored: true };
    const prims = [];
    const H = p.height;
    if (p.mount === 'pole') {
      prims.push({ shape: 'box', min: [-0.07, 0, -0.07], max: [0.07, H, 0.07], ...steel });
      prims.push({ shape: 'box', min: [-0.25, 0, -0.25], max: [0.25, 0.15, 0.25], material: 'concrete', color: [0.6, 0.6, 0.58], anchored: true });
    } else prims.push({ shape: 'box', min: [-0.05, H - 0.1, -0.05], max: [0.05, H + 0.05, 0.3], ...steel });
    // the lamp head (drawn by its own mesh, aimed)
    prims.push({ shape: 'box', min: [-0.22, H - 0.05, 0.1], max: [0.22, H + 0.25, 0.4], material: 'aluminium', color: [0.55, 0.56, 0.58], anchored: true, hidden: true });
    return {
      prims,
      lamp: { p: [0, H + 0.1, 0.42], dir: lampDir(p.pan, p.tilt), cone: ((p.cone / 2) * Math.PI) / 180, range: p.range, colour: p.colour, intensity: p.intensity, when: p.when === 'alarm' ? 'alarm' : composeWhen({ when: p.when ?? 'night', from: p.from, to: p.to, season: p.season }), group: p.group },
    };
  },
};
