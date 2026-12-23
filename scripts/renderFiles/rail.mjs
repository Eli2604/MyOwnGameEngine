// The railway's sleeper (render/rail.js: a concrete monoblock every 0.6 m, its four clips on the rails' feet) as a
// library object (WP-L): made from the old trackParts laying one sleeper on a straight track, its origin the sleeper's
// top in the track's middle (where the rails' feet sit), along x the track, across it z. render/rail.js instances its
// two pieces with one matrix a sleeper. The rails (their lengths the track's) stay in code.
export default {
  source: 'src/render/rail.js',
  rev: 'b624eaa5',
  append: 'export { trackParts as trackParts_, SLEEPER as SLEEPER_, CLIP as CLIP_, RAIL_H as RAIL_H_ };',
  objects: [
    {
      id: 'props/rail/sleeper',
      name: 'Railway sleeper',
      tags: ['rail', 'railway', 'sleeper', 'tie', 'track', 'concrete'],
      category: 'Props',
      kg: 280,
      notes: 'A concrete monoblock sleeper, 2.6 m across the track, with its four galvanised clips holding the rails’ feet (standard gauge). Its origin the top of the sleeper in the track’s middle, the track along x. Laid every 0.6 m along the railway’s tracks (render/rail.js).',
      pieces: async ({ mod, THREE }) => {
        const { railMat } = await import('../../src/render/railKit.js');
        const t = { points: [[0, mod.RAIL_H_ + 0.005, 0], [0.5, mod.RAIL_H_ + 0.005, 0]], length: 0.5 };
        const sleepers = [], clips = [];
        mod.trackParts_({ beam() {} }, t, sleepers, clips);
        // (in the sleeper's frame: its top in the middle the origin)
        const inv = sleepers[0].clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.1, 0)).invert();
        const at = (geo, m) => geo.clone().applyMatrix4(inv.clone().multiply(m));
        const S = at(mod.SLEEPER_, sleepers[0]);
        const C = clips.map((m) => at(mod.CLIP_, m));
        return [['Sleeper', S, railMat('sleeper'), 'concrete'], ...C.map((g) => ['Clips', g, railMat('galv'), 'steel'])];
      },
    },
  ],
};
