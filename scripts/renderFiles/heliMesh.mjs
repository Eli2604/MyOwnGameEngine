// The helicopter's guns and weapons (render/heliMesh.js) as a library object (WP-L): the door gun (its receiver and
// barrel; its ammunition box), the stub wing, the rocket pod, a missile and the chin gun (its ball and cannon), each a
// piece of vehicles/air/heli-weapons in the frame render/heliMesh.js lays it in (a door gun in its swivel's, the chin
// gun in its turret's; the wing, the pod and the missile about their middles), laid side by side in the file. Made from
// the old buildHeliMesh, armed. Their muzzle flashes stay in code.

export default {
  source: 'src/render/heliMesh.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'vehicles/air/heli-weapons',
      name: 'Helicopter weapons',
      tags: ['helicopter', 'weapons', 'door gun', 'rocket pod', 'missile', 'chin gun', 'stub wing'],
      category: 'Vehicles',
      kind: 'prop',
      layout: 'row',
      kg: 600,
      notes: 'What arms the helicopter (render/heliMesh.js lays each where ai/heliArms.js MOUNT says): the door gun on its swivel (its receiver and barrel, pointing out along +z; its ammunition box), a stub wing, a rocket pod and a missile (along y: laid on their sides there), the chin gun (its ball and cannon along +z, turned to where it aims).',
      pieces: async ({ mod }) => {
        const m = mod.buildHeliMesh({ arms: { rockets: 1, atgm: 2, aam: 0, gun: true } });
        const local = (o) => (o.updateMatrix(), o.geometry.clone().applyMatrix4(o.matrix));
        const [recv, barrel, belt] = m.guns.R.g.children;
        const W = m.weapons;
        const wing = m.body.children.find((c) => c.isMesh && c.geometry.parameters?.width === 0.9 && c.geometry.parameters?.depth === 1.6);
        const [ball, cannon] = W.turret.children;
        const dark = recv.material;
        return [
          ['Door gun', local(recv), dark, 'steel'],
          ['Door gun', local(barrel), dark, 'steel'],
          ['Ammo box', local(belt), belt.material, 'steel'],
          ['Stub wing', wing.geometry.clone(), wing.material, 'aluminium'],
          ['Rocket pod', W.pods[0].geometry.clone(), W.pods[0].material, 'aluminium'],
          ['Missile', W.rails[0].geometry.clone(), W.rails[0].material, 'aluminium'],
          ['Chin gun', local(ball), ball.material, 'steel'],
          ['Chin gun', local(cannon), cannon.material, 'steel'],
        ];
      },
    },
  ],
};
