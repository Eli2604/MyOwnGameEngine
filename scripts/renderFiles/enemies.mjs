// The guard (render/enemies.js figure(): the soldier drawn in Node and until the sculpted operator is in) as a library
// object (WP-L): his fatigues, plate carrier, helmet and visor, his limbs on their joints, his bullpup rifle, each piece
// a part of him on the pivot the figure is posed by (hips, torso, head, shoulders, thighs, shins, boots, upper arms,
// forearms, hands, rifle) in one material: a piece's name its part's and its stuff's ('Torso plate', 'Head light' …;
// render/enemies.js GUARD_LOOK gives each its material by the stuff). Made from the old EnemyRenderer at rest. The
// muzzle flash stays in code; his hand torch is the library's (kit/tools/torch), as the operator's.
const STUFF = { fatigue: 'cloth', fatigueDark: 'dark cloth', plate: 'plate', plateDark: 'dark plate', webbing: 'webbing', rubber: 'rubber', metal: 'metal', gun: 'gun', glass: 'visor' };
const SIM = { cloth: 'fabric', 'dark cloth': 'fabric', plate: 'plastic', 'dark plate': 'plastic', webbing: 'fabric', rubber: 'rubber', metal: 'steel', gun: 'steel', visor: 'glass', light: 'plastic' };

/** The old figure at rest and its joints by name (pivot name, the piece's prefix, its parent). */
function guard(mod, THREE) {
  const R = new mod.EnemyRenderer(new THREE.Group(), null);
  const f = R.figure();
  f.g.updateMatrixWorld(true);
  const side = (n, s) => [
    [`upperArm${s}`, `Upper arm ${s}`, f[n].upper, 'shoulders'],
    [`forearm${s}`, `Forearm ${s}`, f[n].lower, `upperArm${s}`],
    [`hand${s}`, `Glove ${s}`, f[n].hand, `forearm${s}`],
  ];
  const leg = (n, s) => [
    [`thigh${s}`, `Thigh ${s}`, f[n].upper, 'hips'],
    [`shin${s}`, `Shin ${s}`, f[n].lower, `thigh${s}`],
    [`foot${s}`, `Boot ${s}`, f[n].foot, `shin${s}`],
  ];
  const joints = [
    ['hips', 'Hips', f.hips, null],
    ['torso', 'Torso', f.torso, 'hips'],
    ['head', 'Head', f.head, 'torso'],
    ['shoulders', 'Shoulders', f.armL.upper.parent, 'torso'],
    ...leg('legL', 'L'), ...leg('legR', 'R'), ...side('armL', 'L'), ...side('armR', 'R'),
    ['rifle', 'Rifle', f.rifle, 'torso'],
  ];
  const stuffOf = new Map(Object.entries(R.mats).map(([k, m]) => [m, STUFF[k]]));
  stuffOf.set(f.glow, 'light');
  return { f, joints, stuffOf };
}

/** His meshes: [pivot, piece name, mesh, stuff] (the muzzle flash and the torch left out). */
function meshes(mod, THREE) {
  const { f, joints, stuffOf } = guard(mod, THREE);
  const out = [];
  for (const [pivot, label, node] of joints)
    for (const m of node.children) {
      if (!m.isMesh || m === f.flash || m === f.torch) continue;
      const stuff = stuffOf.get(m.material);
      if (!stuff) throw new Error(`guard: a mesh of ${label} in a material not his kit's`);
      out.push([pivot, `${label} ${stuff}`, m, stuff]);
    }
  return out;
}

export default {
  source: 'src/render/enemies.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'creatures/humans/guard',
      name: 'Guard',
      tags: ['guard', 'soldier', 'armour', 'helmet', 'rifle', 'figure', 'person'],
      category: 'Creatures',
      kind: 'figure',
      kg: 95,
      notes: 'An armoured guard (render/enemies.js poses him: patrol, look, alert, aim, down; the people drawn this way in Node and until the sculpted operator is in): fatigues, a plate carrier with pouches, a radio and a power pack, a helmet with a dark visor and a light strip, a breathing filter, knee and elbow pads, a bullpup rifle held at low ready. Each piece a part of him in one stuff (cloth, dark cloth, plate, dark plate, webbing, rubber, metal, gun, visor, light: the status lights), on the pivot he is posed by: hips, torso, head, shoulders, thighL/R, shinL/R, footL/R, upperArmL/R, forearmL/R, handL/R, rifle. Facing +z, up +y, his origin between his feet.',
      zones: 3,
      pieces: ({ mod, THREE }) => meshes(mod, THREE).map(([, name, m, stuff]) => [name, m.geometry.clone().applyMatrix4(m.matrixWorld), m.material, SIM[stuff]]),
      pivots: ({ mod, THREE }) => {
        const { joints } = guard(mod, THREE);
        const list = meshes(mod, THREE);
        const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
        return joints.map(([name, , node, parent]) => ({ name, at: at(node), parts: [...new Set(list.filter((x) => x[0] === name).map((x) => x[1]))], ...(parent ? { parent } : {}) }));
      },
    },
  ],
};
