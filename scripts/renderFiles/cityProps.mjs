// The city's street furniture and roof plant (render/cityProps.js, phase AV), as library objects (WP-L): what it laid
// along every street and on the flat roofs, a file each; render/cityProps.js draws them instanced, render/routeProps.js
// the same lamp post, bin and bench along the routes, render/officeDress.js the same roof plant.
// (The window frames and sills stay in code: their size is the voxel's.)
const city = (mod, THREE) => new mod.CityProps(new THREE.Group()).parts;

export default {
  source: 'src/render/cityProps.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'props/city/lamp-post',
      name: 'Lamp post',
      tags: ['lamp', 'street', 'light', 'city', 'post'],
      kg: 180,
      notes: 'A city lamp post: a cast base, a tapered pole, a swept arm out over the road (−x) and a lantern head with its glass (Lens: lit by night). Drawn along every street (render/cityProps.js) and along the routes (render/routeProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Post', P.post.geo, P.post.mat, 'steel'], ['Lens', P.lens.geo, P.lens.mat, 'glass']];
      },
    },
    {
      id: 'props/city/litter-bin',
      name: 'Litter bin',
      tags: ['bin', 'litter', 'street', 'city'],
      kg: 25,
      notes: 'A street litter bin: an open drum on its post, a domed lid with its slot. Drawn by the city’s lamp posts (render/cityProps.js) and on the routes (render/routeProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Bin', P.bin.geo, P.bin.mat, 'steel']];
      },
    },
    {
      id: 'props/city/bench',
      name: 'Street bench',
      tags: ['bench', 'seat', 'street', 'city', 'park'],
      kg: 60,
      notes: 'A street bench: timber slats (four in the seat, three in the leaning back) on cast-iron ends with their armrests, 1.8 m long along z, its seat facing −x. Drawn along the city’s streets (render/cityProps.js) and on the routes (render/routeProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Slats', P.benchWood.geo, P.benchWood.mat, 'wood'], ['Ends', P.benchIron.geo, P.benchIron.mat, 'steel']];
      },
    },
    {
      id: 'props/city/bollard',
      name: 'Bollard',
      tags: ['bollard', 'street', 'city', 'post'],
      kg: 40,
      notes: 'A cast-iron bollard, domed, with a ring near its top. Drawn at the city’s street corners (render/cityProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Bollard', P.bollard.geo, P.bollard.mat, 'steel']];
      },
    },
    {
      id: 'props/city/ac-unit',
      name: 'Roof air-conditioning unit',
      tags: ['air conditioning', 'ac', 'roof', 'city', 'plant'],
      kg: 120,
      notes: 'A roof air-conditioning unit: the casing on its rails, louvres down its sides, the fan’s shroud (Casing) and the fan (Fan). On the city’s flat roofs (render/cityProps.js) and the office’s (render/officeDress.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Casing', P.ac.geo, P.ac.mat, 'steel'], ['Fan', P.acFan.geo, P.acFan.mat, 'steel']];
      },
    },
    {
      id: 'props/city/vent-stack',
      name: 'Vent stack',
      tags: ['vent', 'roof', 'city', 'pipe', 'plant'],
      kg: 15,
      notes: 'A roof vent stack with its cowl held over the pipe’s mouth. On the city’s flat roofs (render/cityProps.js) and the office’s (render/officeDress.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Stack', P.vent.geo, P.vent.mat, 'steel']];
      },
    },
    {
      id: 'props/city/skylight',
      name: 'Roof skylight',
      tags: ['skylight', 'roof', 'city', 'glass'],
      kg: 90,
      notes: 'A roof skylight: an upstand round the opening and a ridge of two panes. On the city’s bigger flat roofs (render/cityProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Frame', P.skyFrame.geo, P.skyFrame.mat, 'steel'], ['Glass', P.skyGlass.geo, P.skyGlass.mat, 'glass']];
      },
    },
    {
      id: 'props/city/entrance-canopy',
      name: 'Entrance canopy',
      tags: ['canopy', 'entrance', 'city', 'building'],
      kg: 900,
      notes: 'A canopy over a block’s main entrance: a concrete slab 1.4 m out from the wall (+x), 3 m wide, its underside 2.8 m up (Slab), on two tie rods to the wall above it, a painted fascia along its front edge (Fascia). Over the city blocks’ entrances (render/cityProps.js).',
      pieces: ({ mod, THREE }) => {
        const P = city(mod, THREE);
        return [['Slab', P.canopy.geo, P.canopy.mat, 'concrete'], ['Fascia', P.canopyMetal.geo, P.canopyMetal.mat, 'steel']];
      },
    },
  ],
};
