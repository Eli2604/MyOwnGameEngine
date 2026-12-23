// The jet pilot (render/pilotFigure.js) as a library object (WP-L): his flight suit, harness, life vest, helmet and
// visor, his limbs on their joints, the ejection seat and the parachute's canopy, each a piece on the pivot the figure
// turns (pelvis, shoulders, elbows, hips, knees, the vest and the canopy scaled), made from the old PilotFigure at rest
// (the canopy at its full size: the figure scales it as it fills). The risers (lines) stay in code.
const D = { suit: 'fabric', dark: 'fabric', helmet: 'plastic', visor: 'glass', vest: 'fabric' };

export default {
  source: 'src/render/pilotFigure.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'creatures/humans/jet-pilot',
      name: 'Jet pilot',
      tags: ['pilot', 'jet', 'flight suit', 'parachute', 'ejection seat', 'figure'],
      category: 'Creatures',
      kind: 'figure',
      kg: 85,
      notes: 'A jet pilot, light enough for a flight of eight (render/pilotFigure.js poses him: seated, ejecting, tumbling, hanging in the harness, steering, the parachute landing fall, standing, walking, afloat): his flight suit, harness and life vest, helmet and visor, his arms and legs on their joints (pivots pelvis, shoulderL/R, elbowL/R, hipL/R, kneeL/R), his boots; the ejection seat (seat) and the parachute’s canopy (chute, dome: it fills). Facing +x, up +y, his origin the seat of his pants.',
      zones: 3,
      pieces: ({ mod, THREE }) => {
        const F = new mod.PilotFigure();
        F.dome.scale.set(1, 1, 1);
        F.group.updateMatrixWorld(true);
        const meshes = (o) => o.children.filter((c) => c.isMesh);
        const [torso, harness] = meshes(F.body);
        const [helmet, visor] = meshes(F.head);
        const limb = (L, upper, lower, boot) => {
          const [u] = meshes(L.j), [l, b] = meshes(L.k);
          return [[upper, u], [lower, l], ...(boot ? [[boot, b]] : [])];
        };
        const [seat, back, pack] = meshes(F.seat);
        const list = [
          ['Torso', torso], ['Harness', harness], ['Vest', F.vest], ['Helmet', helmet], ['Visor', visor],
          ...limb(F.armL, 'Upper arm L', 'Forearm L'), ...limb(F.armR, 'Upper arm R', 'Forearm R'),
          ...limb(F.legL, 'Thigh L', 'Shin L', 'Boot L'), ...limb(F.legR, 'Thigh R', 'Shin R', 'Boot R'),
          ['Seat', seat], ['Seat', back], ['Seat pack', pack], ['Canopy', F.dome],
        ];
        const sim = { Torso: D.suit, Harness: D.dark, Vest: D.vest, Helmet: D.helmet, Visor: D.visor, Seat: 'steel', 'Seat pack': 'fabric', Canopy: 'fabric' };
        return list.map(([name, m]) => [name, m.geometry.clone().applyMatrix4(m.matrixWorld), m.material, sim[name] ?? 'fabric']);
      },
      pivots: ({ mod, THREE }) => {
        const F = new mod.PilotFigure();
        F.group.updateMatrixWorld(true);
        const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
        const P = (name, o, parts, parent) => ({ name, at: at(o), parts, ...(parent ? { parent } : {}) });
        return [
          P('pelvis', F.body, ['Torso', 'Harness']),
          P('vest', F.vest, ['Vest'], 'pelvis'),
          P('head', F.head, ['Helmet', 'Visor'], 'pelvis'),
          P('shoulderL', F.armL.j, ['Upper arm L'], 'pelvis'),
          P('elbowL', F.armL.k, ['Forearm L'], 'shoulderL'),
          P('shoulderR', F.armR.j, ['Upper arm R'], 'pelvis'),
          P('elbowR', F.armR.k, ['Forearm R'], 'shoulderR'),
          P('hipL', F.legL.j, ['Thigh L'], 'pelvis'),
          P('kneeL', F.legL.k, ['Shin L', 'Boot L'], 'hipL'),
          P('hipR', F.legR.j, ['Thigh R'], 'pelvis'),
          P('kneeR', F.legR.k, ['Shin R', 'Boot R'], 'hipR'),
          P('seat', F.seat, ['Seat', 'Seat pack']),
          P('chute', F.chute, []),
          P('dome', F.dome, ['Canopy'], 'chute'),
        ];
      },
    },
  ],
};
