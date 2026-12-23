// The ossuary walls' bones (render/ossuary.js) as a library object (WP-L): the skull and the bone ends the walls are
// stacked of, instanced by the thousand, each a piece of props/ossuary-bones, in the code's units (about 1 across:
// the walls scale each copy, a skull ×0.08, an end ×0.037, a lying bone ×0.02), their vertex colours the cavities' and
// the grime's shading.
const PIECES = [['Skull', 0], ['Ball end', 1], ['Knuckle end', 2], ['Long bone', 3], ['Broken end', 4], ['Knob end', 5]];

export default {
  source: 'src/render/ossuary.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'props/ossuary-bones',
      name: 'Ossuary bones',
      tags: ['bones', 'skull', 'ossuary', 'catacombs'],
      layout: 'row',
      kg: 2,
      notes: 'The bones an ossuary wall is stacked of, as in the catacombs of Paris (render/ossuary.js instances them by the thousand, each scaled and tinted): a skull (face +z, its eye sockets, nose and sutures darkened), the bone ends seen end-on (+z: a femur’s ball head, its knuckles, a broken shaft with its marrow hollow, a tibia’s top) and a whole long bone lying along x. In units of about 1 (a skull 2 long): the walls scale each copy.',
      pieces: ({ mod, THREE }) => {
        const R = new mod.OssuaryRenderer(new THREE.Group());
        const G = R.geometries();
        return PIECES.map(([name, k]) => [name, G[k], R.material, 'bone']);
      },
    },
  ],
};
