/**
 * The command post (PLAN1 §7): where a side's command sits. The intel board (ai/intel.js) has it as
 * `w.commandPost` (the radios' range is measured to it: LINK_R); its monitor wall shows each linked
 * man's headcam (render/commandWall.js: a few small render targets, filled in turn), labelled and with
 * his status over it; and the command's own guns (`artillery`: mortars or howitzers, off the map
 * behind it) answer fire missions called from the post or by its teams (ai/artillery.js).
 *
 * Local frame: the wall faces +z (where the officers sit), x across it.
 */
export const commandPost = {
  label: 'Command post (the headcams on its monitor wall, its own artillery)',
  params: {
    side: { value: 'blue', options: ['blue', 'red', 'green'], label: 'Whose' },
    cols: { value: 4, min: 1, max: 6, step: 1, label: 'Screens across' },
    rows: { value: 2, min: 1, max: 4, step: 1, label: 'Screens up' },
    artillery: { value: 'mortars', options: ['none', 'mortars', 'howitzers'], label: 'Its own guns (fire missions from the post)' },
    ammo: { value: 24, min: 0, max: 200, step: 1, label: 'Rounds with the guns' },
  },
  build(p) {
    const W = p.cols * 0.5, H = p.rows * 0.3;
    const prims = [
      // the desk under the wall, the wall's backing (its screens: render/commandWall.js)
      { shape: 'box', min: [-W / 2 - 0.25, 0, 0.1], max: [W / 2 + 0.25, 0.74, 0.85], material: 'wood', color: [0.3, 0.28, 0.24], anchored: true },
      { shape: 'box', min: [-W / 2 - 0.05, 0.9, -0.08], max: [W / 2 + 0.05, 0.98 + H, 0.06], material: 'steel', color: [0.07, 0.07, 0.08], anchored: true },
      // the map table in front of it
      { shape: 'box', min: [-0.8, 0, 1.9], max: [0.8, 0.9, 2.9], material: 'wood', color: [0.34, 0.31, 0.25], anchored: true },
      // the radio mast at its corner
      { shape: 'box', min: [W / 2 + 0.5, 0, -0.3], max: [W / 2 + 0.56, 6, -0.24], material: 'steel', color: [0.5, 0.5, 0.52], anchored: true },
    ];
    return {
      prims,
      commandPost: {
        side: p.side,
        p: [0, 0, 1.4],
        wall: { p: [0, 0.94 + H / 2, 0.07], face: [0, 0, 1], w: W, h: H, cols: p.cols, rows: p.rows },
        artillery: p.artillery,
        ammo: p.ammo,
      },
    };
  },
};
