// The route network's showcase objects (render/routeProps.js) as library objects (WP-L): each made by the old
// RouteProps itself, built for a route network of that one thing at the origin (its meshes as it placed them, a piece
// a material). Its streetlights, benches and bins are the city's (props/city/lamp-post, bench, litter-bin: cityProps.mjs)
// and its traffic lights the city's signal (props/signs/traffic-signal): not made again. The bridge decks (their length
// the route's) and the signs' lettering (the name's) stay in code.

/** The old RouteProps built for a network of `what`: its groups (each a prop as placed), in order. */
function built({ mod, THREE }, what) {
  const P = new mod.RouteProps(new THREE.Group());
  const net = { nodes: [{ id: 'a', x: 0, z: 0, edges: [] }], edges: [], routes: [], ...what };
  P.build(null, net);
  return { groups: P.group.children, mats: P.mats };
}
/** The meshes of a group as pieces: [name, its geometry placed as the mesh was, its material, sim material]. */
function piecesOf(THREE, meshes, names) {
  return meshes.map((m, k) => {
    m.updateMatrix();
    const [name, sim] = names[k];
    return [name, m.geometry.clone().applyMatrix4(m.matrix), m.material, sim];
  });
}
const showcase = (old, type) => built(old, { showcase: [{ type, x: 0, z: 0 }] }).groups[0].children;

export default {
  source: 'src/render/routeProps.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'props/city/bus-shelter',
      name: 'Bus shelter',
      tags: ['bus', 'shelter', 'stop', 'street', 'route'],
      kg: 600,
      notes: 'A bus shelter: its roof on four posts, the back wall, a bench inside (Shelter) and the glass of its back (Glass). At a bus route’s ends and a bus-stop showcase (render/routeProps.js), with a sign post saying Bus.',
      pieces: (old) => piecesOf(old.THREE, built(old, { stations: [{ kind: 'bus', node: 'a', x: 0, z: 0 }] }).groups[0].children, [['Shelter', 'concrete'], ['Glass', 'glass']]),
    },
    {
      id: 'props/city/train-station',
      name: 'Train station',
      tags: ['train', 'station', 'platform', 'railway', 'route'],
      kg: 40000,
      notes: 'A small train station: the platform with its canopy on eight posts and the station building behind it (Platform), the building’s roof (Roof), the canopy’s beam (Beam: a route’s station only), the name board on its two posts over the canopy (Sign posts, Sign board: the name lettered on it in code). At a train route’s ends and a train-station showcase (render/routeProps.js).',
      pieces: (old) => {
        const { groups } = built(old, { stations: [{ kind: 'train', node: 'a', x: 0, z: 0, name: 'Station' }] });
        return [
          ...piecesOf(old.THREE, groups[0].children, [['Platform', 'concrete'], ['Roof', 'tiles'], ['Beam', 'steel']]),
          ...piecesOf(old.THREE, groups[1].children, [['Sign posts', 'steel'], ['Sign posts', 'steel'], ['Sign board', 'aluminium']]),
        ];
      },
    },
    {
      id: 'props/signs/sign-post',
      name: 'Sign post',
      tags: ['sign', 'post', 'board', 'street', 'route'],
      kg: 25,
      notes: 'A sign post: a pole with a blue board at 2.3 m (its text lettered on it in code, both faces). Render/routeProps.js puts one at a bus stop, a crossing, a roundabout, a kiosk, an arch and for any showcase of another name.',
      pieces: (old) => piecesOf(old.THREE, built(old, { crossings: [{ x: 0, z: 0 }] }).groups[0].children, [['Pole', 'steel'], ['Board', 'aluminium']]),
    },
    {
      id: 'props/city/fountain',
      name: 'Fountain',
      tags: ['fountain', 'water', 'square', 'park', 'route'],
      kg: 6000,
      notes: 'A stone fountain: a round basin 3.8 m across, a column and a bowl on it (Basin), its water and the jet’s ball (Water). A fountain showcase of the routes (render/routeProps.js).',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'fountain'), [['Basin', 'stone'], ['Water', 'water']]),
    },
    {
      id: 'props/city/statue',
      name: 'Statue',
      tags: ['statue', 'monument', 'square', 'route'],
      kg: 3000,
      notes: 'A plain stone statue on its plinth. A statue showcase of the routes (render/routeProps.js).',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'statue'), [['Statue', 'stone']]),
    },
    {
      id: 'props/city/planter',
      name: 'Planter',
      tags: ['planter', 'plants', 'street', 'route'],
      kg: 300,
      notes: 'A planter box with three round shrubs, all green. A planter showcase of the routes (render/routeProps.js).',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'planter'), [['Planter', 'leaves']]),
    },
    {
      id: 'props/city/kiosk',
      name: 'Kiosk',
      tags: ['kiosk', 'stall', 'shop', 'street', 'route'],
      kg: 1500,
      notes: 'A street kiosk: its body, the overhanging roof and the counter flap (Kiosk), a blue board over its front (Board). A kiosk showcase of the routes (render/routeProps.js), with a sign post of its name.',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'kiosk'), [['Kiosk', 'wood'], ['Board', 'aluminium']]),
    },
    {
      id: 'props/city/arch',
      name: 'Gate arch',
      tags: ['arch', 'gate', 'monument', 'route'],
      kg: 20000,
      notes: 'A stone arch: two piers and the lintel over them, 5.2 m wide. An arch showcase of the routes (render/routeProps.js), with a sign post of its name.',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'arch'), [['Arch', 'stone']]),
    },
    {
      id: 'props/city/billboard',
      name: 'Billboard',
      tags: ['billboard', 'advert', 'sign', 'route'],
      kg: 400,
      notes: 'A billboard: a 4.2 × 2.1 m board (Board: its poster lettered on it in code) on two posts (Posts). A billboard showcase of the routes (render/routeProps.js).',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'billboard'), [['Posts', 'steel'], ['Board', 'aluminium']]),
    },
    {
      id: 'props/city/flag',
      name: 'Flag pole',
      tags: ['flag', 'pole', 'route'],
      kg: 60,
      notes: 'A 6 m flag pole (Pole) with a red flag (Flag). A flag showcase of the routes (render/routeProps.js).',
      pieces: (old) => piecesOf(old.THREE, showcase(old, 'flag'), [['Pole', 'steel'], ['Flag', 'fabric']]),
    },
    {
      id: 'props/city/roundabout-island',
      name: 'Roundabout island',
      tags: ['roundabout', 'island', 'road', 'route'],
      kg: 4000,
      notes: 'A roundabout’s planted island, 5.6 m across. At each roundabout of the routes (render/routeProps.js), with a sign post.',
      pieces: (old) => piecesOf(old.THREE, built(old, { roundabouts: [{ x: 0, z: 0 }] }).groups[0].children, [['Island', 'grass']]),
    },
  ],
};
