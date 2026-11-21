/**
 * A giant spider (src/sim/giantSpider.js: a hunting orb-weaver as big as a pony, its lair a huge
 * web strung between two trunks; drawn by render/giantSpider.js). No voxels: a 'giantSpider' prop
 * where it lives, which the simulation makes the animal of (stepGiantSpiders); its web between the
 * two trunks nearest lairX, lairZ (m from where it stands), with its prey wrapped in it.
 */
export default {
  label: 'Giant spider (lives in a huge web between two trees)',
  params: {
    span: { value: 3.4, min: 1.5, max: 6, step: 0.1, label: 'Its legs’ span (m)' },
    lairX: { value: 0, min: -10, max: 10, step: 0.1, label: 'Its web: between the trunks round here (x, m from it)' },
    lairZ: { value: 0, min: -10, max: 10, step: 0.1, label: 'Its web (z, m from it)' },
    lair: { value: true, label: 'A web of its own (no: it roams the ground)' },
    cocoons: { value: 3, min: 0, max: 6, step: 1, label: 'Wrapped prey hanging in its web' },
    state: { value: 'web', options: ['web', 'ground'], label: 'At the start: at its web’s hub, or on the ground' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p) {
    return { prims: [], props: [{ type: 'giantSpider', params: { ...p }, p: [0, 0, 0] }] };
  },
};
