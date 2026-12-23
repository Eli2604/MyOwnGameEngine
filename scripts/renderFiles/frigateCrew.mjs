// What the frigate's crew hold (render/frigateCrew.js) as a library object (WP-L): the heads and ends of the gun
// crew's and the shipwrights' tools, and the things in a hand or at a point, each a piece of kit/tools/ship-tools in
// the frame the crew's drawing lays it in (a head at the staff's head, along +y; an end at its end). The staves
// themselves (a rod or a blade scaled to the staff's length) stay in code.
const HEAD = { sponge: 'Sponge head', rammer: 'Rammer head', saw: 'Saw top handle' };
const END = { maul: 'Maul head', swab: 'Swab head', adze: 'Adze blade', mallet: 'Mallet head', saw: 'Saw bottom handle', tarBrush: 'Tar brush' };
const POINT = { ball: 'Ball', cartridge: 'Cartridge', wad: 'Wad', horn: 'Powder horn', coil: 'Coil', cutlass: 'Cutlass', pistol: 'Pistol', plane: 'Plane' };
const SIM = { wood: 'wood', pale: 'wood', dark: 'wood', iron: 'steel', blade: 'steel', wool: 'fabric', flannel: 'fabric', swab: 'fabric', rope: 'fabric', horn: 'bone', tar: 'pitch', paper: 'paper' };
/** The cannon ball's radius (the code's is 1, scaled to p.r, 0.066 m when not given). */
export const BALL_R = 0.066;

export default {
  source: 'src/render/frigateCrew.js',
  rev: 'b624eaa5',
  append: 'export { KIND as KIND_, POINT as POINT_, MAT as MAT_ };',
  objects: [
    {
      id: 'kit/tools/ship-tools',
      name: 'Ship’s tools',
      tags: ['tools', 'ship', 'frigate', 'gun crew', 'shipwright', 'sponge', 'rammer', 'cutlass', 'pistol'],
      category: 'Kit',
      kind: 'prop',
      layout: 'row',
      kg: 30,
      notes: 'What the frigate’s men hold (render/frigateCrew.js lays each where the crew’s logic has it): the heads of the sponge and the rammer, the maul’s, the swab’s, the adze’s blade, the caulking mallet’s head, the pit saw’s handles, the tar brush (each on its staff, made in code to the staff’s length: the head along +y from the staff’s head, an end at its end); a cannon ball (6.6 cm), a cartridge, a wad, a powder horn, a coil of line, a cutlass, a boarding pistol, the captain’s papers (the top sheet’s writing a piece of its own: its face), a jack plane, the linstock’s match.',
      pieces: ({ mod, THREE }) => {
        const { KIND_: K, POINT_: P, MAT_: M } = mod;
        const out = [];
        const put = (name, [geo, mat]) => out.push([name, geo.clone(), M[mat], SIM[mat]]);
        for (const [k, n] of Object.entries(HEAD)) put(n, K[k].head);
        for (const [k, n] of Object.entries(END)) put(n, K[k].end);
        for (const [k, n] of Object.entries(POINT)) {
          const [geo, mat] = P[k];
          out.push([n, k === 'ball' ? geo.clone().scale(BALL_R, BALL_R, BALL_R) : geo.clone(), M[mat], SIM[mat]]);
        }
        // the papers: the top sheet's written face (its material group 1) a piece of its own
        const pg = P.papers[0].toNonIndexed();
        const take = (ranges) => {
          const g = new THREE.BufferGeometry();
          for (const k of ['position', 'normal', 'uv']) {
            const A = pg.attributes[k], n = A.itemSize, parts = [];
            for (const [a, b] of ranges) parts.push(...A.array.slice(a * n, b * n));
            g.setAttribute(k, new THREE.Float32BufferAttribute(parts, n));
          }
          return g;
        };
        const W = pg.groups.find((q) => q.materialIndex === 1);
        out.push(['Papers', take(pg.groups.filter((q) => q.materialIndex === 0).map((q) => [q.start, q.start + q.count])), M.paper, 'paper']);
        out.push(['Writing', take([[W.start, W.start + W.count]]), M.paper, 'paper']);
        out.push(['Match', new THREE.SphereGeometry(0.018, 6, 4), M.match, 'wood']);
        return out;
      },
    },
  ],
};
