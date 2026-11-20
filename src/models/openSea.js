/**
 * The open sea (a place with no land in it: ?scenario=seaBattle): a sand bottom across the place
 * and the world's sea at `level` over it (off the place's grid the sea is deep everywhere:
 * src/ship/frigateWorld.js floorAt).
 */
export default {
  label: 'Open sea (a sand bottom, the sea over it)',
  params: {
    width: { value: 60, min: 10, max: 400, step: 1, label: 'Width, X (m)' },
    depth: { value: 60, min: 10, max: 400, step: 1, label: 'Depth, Z (m)' },
    level: { value: 8, min: 1, max: 40, step: 0.5, label: "The sea's level over the bottom (m)" },
  },
  build(p, { h }) {
    const prims = [{ shape: 'box', min: [-p.width / 2, 0, -p.depth / 2], max: [p.width / 2, h, p.depth / 2], material: 'beachSand', anchored: true, color: [0.62, 0.56, 0.42] }];
    return { prims, sea: { level: p.level, box: [0, 0, 0, 0] } };
  },
};
