/**
 * A training dummy (the spell hall, src/spellHall/: a target for a fire bolt, a gust, a gravity
 * zone): a post of oak sunk in the ground, a crossbar for its arms, a body and a head of straw
 * bound in sacking. Voxels like any object: the straw (dry twigs) and the sacking (fabric) catch
 * at once, the post burns slowly; a blast knocks it about.
 */
export default {
  label: 'Training dummy (straw on a post)',
  params: {
    height: { value: 1.75, min: 1, max: 2.4, step: 0.05, label: 'Height (m)' },
    girth: { value: 0.22, min: 0.12, max: 0.4, step: 0.01, label: 'Body radius (m)' },
    moisture: { value: 0.08, min: 0.03, max: 0.5, step: 0.01, label: 'Straw moisture (kg/kg)' },
  },
  build(p) {
    const H = p.height, R = p.girth;
    const oak = { material: 'wood', moisture: 0.12, color: [0.42, 0.3, 0.18], anchored: true };
    const straw = { material: 'twigs', moisture: p.moisture, color: [0.78, 0.66, 0.38] };
    const sack = { material: 'fabric', moisture: p.moisture, color: [0.62, 0.52, 0.36] };
    const chest = H * 0.72;
    return {
      prims: [
        // the post and its arms
        { shape: 'cylinder', a: [0, 0, 0], b: [0, H - 0.15, 0], r: 0.05, ...oak },
        { shape: 'box', min: [-0.42, chest - 0.04, -0.035], max: [0.42, chest + 0.04, 0.035], ...oak },
        // the body: straw in a sacking skin, bound at the waist
        { shape: 'cylinder', a: [0, H * 0.4, 0], b: [0, chest + 0.12, 0], r: R, ...sack },
        { shape: 'cylinder', a: [0, H * 0.42, 0], b: [0, chest + 0.1, 0], r: R * 0.75, ...straw },
        // the arms' straw, the head
        { shape: 'cylinder', a: [-0.4, chest, 0], b: [0.4, chest, 0], r: 0.07, ...straw },
        { shape: 'sphere', c: [0, H - 0.14, 0], r: 0.14, ...sack },
      ],
    };
  },
};
