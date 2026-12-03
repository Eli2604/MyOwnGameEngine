/**
 * A patch of weather of its own (PLAN2 E): a shower over one hill, fog lying in a valley, a gusty
 * ridge, snow on a mountain top (its air colder: what falls there is snow, and it lies). Over its ellipse (width × depth, turned with the object) its settings replace the
 * world's, blended in over its edge (m); a setting left at -1 keeps the world's. Nothing built:
 * sim/weatherZones.js reads it (the rain on the ground, the wind in the trees), the renderer
 * draws its rain and its fog (render/weatherZones.js).
 */
export default {
  label: 'Weather zone',
  params: {
    width: { value: 40, min: 4, max: 1000, step: 1, label: 'Width (m)' },
    depth: { value: 30, min: 4, max: 1000, step: 1, label: 'Depth (m)' },
    edge: { value: 8, min: 0.5, max: 200, step: 0.5, label: 'Blend at the edge (m)' },
    rain: { value: -1, min: -1, max: 60, step: 0.5, label: 'Rain (mm/h, -1: the world’s)' },
    hail: { value: -1, min: -1, max: 60, step: 0.5, label: 'Hail (mm/h of water, -1: the world’s)' },
    hailSize: { value: -1, min: -1, max: 120, step: 1, label: 'Hailstones (mm across, -1: the world’s)' },
    fog: { value: -1, min: -1, max: 1, step: 0.05, label: 'Fog (0..1, -1: the world’s)' },
    fogHeight: { value: 8, min: 1, max: 100, step: 0.5, label: 'Fog bank height (m)' },
    windSpeed: { value: -1, min: -1, max: 40, step: 0.5, label: 'Wind (m/s, -1: the world’s)' },
    temperature: { value: -99, min: -99, max: 45, step: 0.5, label: 'Air temperature (°C, -99: the world’s)' },
    dust: { value: -1, min: -1, max: 1, step: 0.05, label: 'Dust in the air (0..1: a still, dusty room; its motes in the sun’s shafts; -1: the world’s)' },
  },
  build(p) {
    return { prims: [], weatherZone: { ...p } };
  },
};
