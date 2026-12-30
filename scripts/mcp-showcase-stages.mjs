/**
 * The MCP test drive's stages (scripts/mcp-showcase.mjs runs them; docs/showcase/rescue-team-script.md tells them):
 * each only tool calls, as an AI client makes them, looking (screenshot, getAgent, getScene) before the next.
 * ctx: { tool(name, args), edit(name, args) (applied), shot(name), log, sleep, state }.
 */

export const STAGES = {
  /** What there is to work with. */
  async probe({ tool, shot }) {
    await tool('listAgents');
    await tool('listObjectTypes', { query: 'house' });
    await tool('listClips', { query: 'casualty' });
    await tool('listClips', { query: 'aid' });
    await tool('listLooks');
    await tool('listSkills', { query: 'medic' });
    await shot('00-probe');
  },

  /** 1. The land: a new scene, a terrain of hills, a ridge, a pond, a yard levelled for the house, a path; brushed; forests. */
  async terrain({ tool, edit, shot, state }) {
    await edit('newScene', { name: 'Search and rescue at the farmhouse', description: 'A farmhouse in a fold of the hills at the end of an autumn afternoon: a search-and-rescue team (a rescuer, her colleagues and their dog) built through the engine’s MCP tools from the base body up, searching the house and bringing a casualty out (PLAN3 FR; docs/showcase/rescue-team-script.md).', size: [56, 16, 56], voxel: 0.25 });
    const area = (o) => ({ enabled: true, shape: 'ellipse', rotation: 0, mode: 'add', slope: 4, profile: 'smooth', noise: 0, surface: 'grass', moisture: null, tall: null, level: -0.2, snow: 0.3, ...o });
    const t = await edit('placeObject', {
      type: 'terrain', x: 28, z: 28,
      params: {
        width: 56, depth: 56, base: 1.5, surface: 'grass', moisture: 0.42, tall: 0.12, edge: 0, seed: 7,
        areas: [
          area({ name: 'The hill', x: -15, z: -15, width: 30, depth: 24, rotation: 20, height: 4.5, slope: 11, noise: 0.7 }),
          area({ name: 'The ridge', x: 10, z: -22, width: 34, depth: 10, rotation: -8, height: 2.6, slope: 7, noise: 0.5 }),
          area({ name: 'Rocks on the hill', x: -18, z: -17, width: 7, depth: 5, rotation: 35, height: 0.8, slope: 1.2, noise: 0.5, surface: 'rock' }),
          area({ name: 'The pond’s shore', x: 15, z: 13, width: 14, depth: 11, height: 0, slope: 0, surface: 'mud' }),
          area({ name: 'The pond', x: 15, z: 13, width: 11, depth: 8, height: -1.3, slope: 2.2, surface: 'water', level: -0.35 }),
          area({ name: 'The yard', shape: 'rectangle', x: -2, z: 2, width: 17, depth: 14, height: 0, mode: 'level', slope: 3, surface: 'gravel' }),
          area({ name: 'The track', shape: 'rectangle', x: -2, z: 18, width: 3.2, depth: 20, height: 0, slope: 1, surface: 'soil' }),
        ],
      },
    });
    state.terrain = t.id;
    // the brush over it: the hill roughened, its foot smoothed into the yard; mud where the track meets the yard
    await edit('paintTerrain', { tool: 'noise', points: [[10, 10], [14, 8], [18, 12]], radius: 6, strength: 0.4 });
    await edit('paintTerrain', { tool: 'smooth', points: [[18, 22], [20, 24]], radius: 4, strength: 0.6 });
    await edit('paintTerrain', { tool: 'paint', surface: 'mud', points: [[26, 38], [26, 40], [26, 42]], radius: 1.8 });
    // the woods: needles on the hill, broadleaves along the ridge and by the pond
    await edit('placeForest', { x: 9, z: 9, radius: 8, forest: 'needle' });
    await edit('placeForest', { x: 44, z: 6, radius: 7, forest: 'broadleaf' });
    await edit('placeForest', { x: 52, z: 46, radius: 5, forest: 'broadleaf' });
    await edit('placeForest', { x: 6, z: 48, radius: 6, forest: 'broadleaf' });
    await edit('setWeather', { season: 'autumn', time: 17.2, sunshine: 0.85, windSpeed: 2.5, windDir: 60, humidity: 0.6, ambient: 12 });
    await tool('setMode', { mode: 'edit' });
    await tool('setCamera', { position: [52, 16, 60], target: [26, 1.5, 26], fov: 45 });
    await tool('wait', { seconds: 90, ready: true });
    await shot('01-terrain');
    await tool('setCamera', { position: [6, 9, 52], target: [30, 2, 22], fov: 45 });
    await tool('wait', { seconds: 1 });
    await shot('01-terrain-b');
  },

  /** 2. The house: a farmhouse (furnished: its furniture as bodies) on the levelled yard. */
  async house({ tool, edit, shot, state }) {
    const types = await tool('listObjectTypes', { query: 'house' });
    const all = types.groups.flatMap((g) => g.types.map((t) => t.type));
    const type = all.includes('furnishedHouse') ? 'furnishedHouse' : all[0];
    const h = await edit('placeObject', { type, x: 26, z: 29, rotation: 0, params: { furnished: true, lamps: true } });
    state.house = h.id;
    await tool('describe', { id: h.id });
    await tool('setCamera', { position: [36, 6, 46], target: [26, 2.5, 30], fov: 45 });
    await tool('wait', { seconds: 90, ready: true });
    await shot('02-house');
    // as it plays (no editor's marks): the house from the track, the land from the hill
    await tool('setMode', { mode: 'play' });
    await tool('setCamera', { position: [33, 4.5, 47], target: [26, 2.8, 30], fov: 40 });
    await tool('wait', { seconds: 90, ready: true });
    await shot('02-house-play');
    await tool('setCamera', { position: [12, 12, 55], target: [28, 2, 26], fov: 50 });
    await tool('wait', { seconds: 2 });
    await shot('02-land-play');
    await STAGES.save(arguments[0]);
  },

  /** The scene kept by the client (exportScene) and opened again in a later session (loadScene). */
  async save({ tool, fs, path, OUT, log }) {
    const file = await tool('exportScene', { id: 'rescueTeam' }, { quiet: true });
    fs.writeFileSync(path.join(OUT, 'scene.json'), JSON.stringify(file));
    log('SAVED', path.join(OUT, 'scene.json'));
  },
  async load({ tool, edit, fs, path, OUT }) {
    await edit('loadScene', { file: JSON.parse(fs.readFileSync(path.join(OUT, 'scene.json'), 'utf8')) });
    await tool('setMode', { mode: 'play' });
  },

  /**
   * 3. The body, from the simple shapes to the close rung: the base body at the far rung (its bones, then its bare
   * skin: blocks of a few thousand triangles); the skeleton's proportions; muscle per group; fat per region; posture;
   * the brush on the shoulders and the calves; the skin's veins, tendons, a scar; the close rung (the highest
   * resolution) shown against the far one.
   */
  async body({ tool, edit, shot, state, log }) {
    const lib = await tool('listAgents');
    // (from the civilian: a person's own sculpt, not a soldier's, whose plate carrier is baked over his body)
    const base = lib.agents.find((a) => a.name === 'Civilian') ? 'Civilian' : lib.agents.find((a) => a.kind === 'human').name;
    if (lib.agents.some((a) => a.name === 'Lena')) await edit('deleteAgent', { name: 'Lena' });
    await edit('newAgent', { name: 'Lena', from: base, notes: 'Search-and-rescue team leader, a paramedic and dog handler.' });
    await edit('designBody', { name: 'Lena', reset: true });
    // the simple shapes: a capsule on each bone; then the base body at the far rung (the figure as the world draws it far off)
    await tool('showAgent', { name: 'Lena', view: 'shapes', shot: 'threeQuarter' });
    await shot('03-body-01-simple-shapes');
    const low = await tool('showAgent', { name: 'Lena', view: 'figure', detail: 'low', shot: 'threeQuarter' });
    state.lowTris = low.triangles;
    await shot('03-body-02-base-far-rung');
    const hi0 = await tool('showAgent', { name: 'Lena', view: 'figure', detail: 'high', shot: 'threeQuarter' });
    log('LADDER', 'far rung', low.triangles, 'close rung', hi0.triangles);
    await shot('03-body-02b-base-close-rung');
    // her skeleton: a tall woman's, a little longer in the leg, the shoulders of someone who carries
    await edit('designBody', { name: 'Lena', design: 'tallWoman', bones: { shoulders: 0.94, thigh: 1.03, shin: 1.04, neck: 1.04, hand: 0.93, foot: 0.93 } });
    await tool('showAgent', { name: 'Lena', view: 'skeleton', detail: 'high', shot: 'threeQuarter' });
    await shot('03-body-03-skeleton-proportions');
    // her muscle: fit, a worker's back and legs
    await edit('designBody', { name: 'Lena', build: 0.25, definition: 0.55, muscle: { shoulders: { v: 0.35, d: 0.6 }, back: { v: 0.4, d: 0.55 }, arms: { v: 0.25, d: 0.6 }, forearms: { v: 0.3, d: 0.65 }, thighs: { v: 0.45, d: 0.6 }, calves: { v: 0.4, d: 0.7 }, glutes: { v: 0.35, d: 0.5 }, abs: { v: 0.2, d: 0.5 } } });
    await tool('showAgent', { name: 'Lena', view: 'muscle', detail: 'high', shot: 'threeQuarter' });
    await shot('03-body-04-muscle');
    // her fat: lean, a woman's share at the hips and chest; posture: upright, the right arm the stronger
    await edit('designBody', { name: 'Lena', fat: 0.21, fatRegions: { belly: 0.6, hips: 1.25, buttocks: 1.25, thighs: 1.15, chest: 2.1, arms: 0.85, face: 0.9 }, posture: { stoop: 0.05, sway: 0.1 }, asym: { armW: -0.03 } });
    // the brush: the deltoids' caps rounded, the calves' heads drawn up (mirrored)
    await edit('sculptBody', { name: 'Lena', strokes: [
      { brush: 'inflate', at: 'upperArmL', side: 'left', offset: [0.02, -0.03, 0], along: [0, -0.05, 0], dabs: 4, radius: 0.035, strength: 0.25 },
      { brush: 'inflate', at: 'shinL', side: 'back', offset: [0, -0.1, -0.02], along: [0, -0.08, 0], dabs: 4, radius: 0.03, strength: 0.25 },
      { brush: 'smooth', at: 'chest', side: 'front', offset: [0, -0.15, 0.1], dabs: 3, along: [0.1, 0, 0], radius: 0.06, strength: 0.4 },
    ] });
    // the skin: veins on the forearms, tendons; a scar on her left forearm
    await edit('designBody', { name: 'Lena', skin: { veins: 0.3, tendons: 0.35, scars: [[0.33, 1.05, 0.04, 0.36, 0.98, 0.05, 0.004]] } });
    const high = await tool('showAgent', { name: 'Lena', view: 'skin', detail: 'high', shot: 'threeQuarter' });
    state.highTris = high.triangles;
    await shot('03-body-05-skin-close-rung');
    await tool('showAgent', { name: 'Lena', view: 'skin', detail: 'high', shot: 'face' });
    await shot('03-body-06-face-bare');
    await tool('showAgent', { name: 'Lena', view: 'skin', detail: 'high', shot: 'hands' });
    await shot('03-body-07-hands');
    await tool('getAgent', { name: 'Lena' });
  },

  /** 4. Grooming, cloth, garments, kit, voice. */
  async groom({ tool, edit, shot }) {
    const L = await tool('listLooks');
    void L;
    await edit('setAgentLooks', { name: 'Lena', looks: {
      skin: 'light', hair: 'ponytail', hairColour: '#5a3a22', beard: 'clean', age: 0.32,
      groom: { regions: { scalp: { len: 0.34, dens: 0.92, clump: 0.38, curl: 0.22, lie: 0.7, root: '#3b2414', tip: '#7c5534' }, brows: { dens: 0.8, len: 0.008, root: '#3b2414' } } },
      face: { fem: 1, cheekbones: 0.2, jaw: -0.15, noseWidth: -0.1, eyeSize: -0.15, upperLip: 0.1, lowerLip: 0.12, browArch: 0.15, iris: '#4f7a4a', lips: '#b07068' },
    } });
    await tool('showAgent', { name: 'Lena', view: 'skin', detail: 'high', shot: 'face', turn: 25 });
    await shot('04-groom-01-face');
    await tool('showAgent', { name: 'Lena', view: 'skin', detail: 'high', shot: 'face', turn: 120 });
    await shot('04-groom-02-hair');
    // the garments cut on her body: a rescue jacket in signal red over a shirt, cargo trousers, boots, gloves
    await edit('dressAgent', { name: 'Lena', garments: [
      { template: 'tshirt', material: 'cotton', colour: '#3c4148', layer: 0 },
      { template: 'cargo', material: 'canvas', colour: '#2d3034', layer: 0 },
      { template: 'jacket', material: 'nylon', colour: '#c0321e', colour2: '#e8e2cf', print: 'plain', ease: 0.08, layer: 2 },
      { template: 'boots', material: 'leather', colour: '#2b2420' },
      { template: 'gloves', material: 'leather', colour: '#3a332c' },
    ] });
    await tool('showAgent', { name: 'Lena', view: 'clothes', detail: 'high', shot: 'threeQuarter' });
    await shot('04-groom-03-garments');
    // her kit: no weapon; a radio, a medical pack, a rope, a torch, a helmet
    await edit('setAgentKit', { name: 'Lena', kit: { primary: 'none', sidearm: 'none', frag: 0, smoke: 0, flash: 0, mags: 0, sideMags: 0, helmet: true, armour: 'none', medkit: 'bag', radio: 'handheld', rope: true, torch: true, pack: 'assault', water: 1.5 } }).catch(() => null);
    await tool('getAgent', { name: 'Lena' });
    await edit('setAgentVoice', { name: 'Lena', voice: { sex: 0.1, pitch: 1, frame: 0.92, rate: 1.05 } }).catch(() => null);
    await tool('showAgent', { name: 'Lena', view: 'figure', detail: 'high', shot: 'threeQuarter', clip: 'idle' });
    await shot('04-groom-04-kit');
  },

  /** 5. The rig and her skills: the skeleton moving under her (a clip), the work she can do. */
  async rig({ tool, edit, shot }) {
    await tool('listSkills', { query: 'medic' });
    await tool('listSkills', { query: 'radio' });
    await tool('listSkills', { query: 'rescue' });
    // (FEAT-468: the rescuer's own tree, ai/archetypes.js rescue: search and rescue with first aid, the radio and the ropes)
    await edit('setAgentSkills', { name: 'Lena', preset: { archetype: 'rescue', level: 'veteran' }, add: ['medic', 'radio', 'searchRubble', 'triage', 'dogHandling', 'rescueCommand'] });
    await tool('showAgent', { name: 'Lena', view: 'skeleton', detail: 'high', shot: 'full', clip: 'liftCasualty' });
    await tool('wait', { seconds: 1.2 });
    await shot('05-rig-01-skeleton-lift');
    await tool('showAgent', { name: 'Lena', view: 'figure', detail: 'high', shot: 'threeQuarter', clip: 'firstAid' });
    await tool('wait', { seconds: 1.5 });
    await shot('05-rig-02-first-aid');
  },

  /**
   * 6. The team: three more like her (copies of Lena, each body drawn at random within a family of fit rescuers, their
   * own hair, skin and face; the same red jackets), a Belgian Malinois search dog, a casualty; the team made a group.
   */
  async team({ tool, edit, shot }) {
    const have = new Set((await tool('listAgents')).agents.map((a) => a.name));
    const crew = [
      { name: 'Tom', sex: 'man', seed: 11, build: 0.35, looks: { skin: 'medium', hair: 'short', hairColour: '#2b1d13', beard: 'stubble', age: 0.45, groom: { regions: { scalp: { len: 0.03, dens: 0.85 }, beard: { len: 0.004, dens: 0.7 } } }, face: { fem: 0, jaw: 0.35, chin: 0.2, noseWidth: 0.15, browThick: 0.3, iris: '#5a3a1e' } } },
      { name: 'Ines', sex: 'woman', seed: 23, build: 0.1, looks: { skin: 'tan', hair: 'long', hairColour: '#1c1410', beard: 'clean', age: 0.25, groom: { regions: { scalp: { len: 0.45, dens: 0.95, curl: 0.55, clump: 0.45 } } }, face: { fem: 1, eyeSize: 0.12, upperLip: 0.25, lowerLip: 0.3, cheekbones: 0.25, iris: '#2e1d10' } } },
      { name: 'Ravi', sex: 'man', seed: 37, build: 0.5, looks: { skin: 'dark', hair: 'short', hairColour: '#120d0a', beard: 'full', age: 0.38, groom: { regions: { scalp: { len: 0.02, dens: 0.9, curl: 0.8 }, beard: { len: 0.02, dens: 0.9, curl: 0.6 } } }, face: { fem: 0, jaw: 0.25, noseWidth: 0.3, iris: '#2e1d10' } } },
    ];
    for (const c of crew) {
      if (have.has(c.name)) await edit('deleteAgent', { name: c.name });
      await edit('newAgent', { name: c.name, from: 'Lena', notes: 'Search-and-rescue team: a rescuer.' });
      await edit('designBody', { name: c.name, random: { seed: c.seed, sex: c.sex }, build: c.build, definition: 0.5 });
      await edit('setAgentLooks', { name: c.name, looks: c.looks });
    }
    if (!have.has('Kaya')) await edit('newAgent', { name: 'Kaya', kind: 'dog', breed: 'malinois', notes: 'Search dog: finds people in buildings and rubble, sits and barks where they are.' });
    await edit('setAgentLooks', { name: 'Kaya', dog: { size: 0.95, search: 0.95, tracking: 0.9, guarding: 0.5, hunting: 0.2 } });
    if (!have.has('Jonas')) await edit('newAgent', { name: 'Jonas', from: 'Civilian', notes: 'The casualty: the farmer, hurt in a fall inside his house.' });
    await edit('designBody', { name: 'Jonas', design: 'oldMan' });
    await edit('setAgentKit', { name: 'Jonas', kit: { primary: 'none', sidearm: 'none', helmet: false, pack: 'none', armour: 'none', radio: 'none' } }).catch(() => null);
    await edit('dressAgent', { name: 'Jonas', garments: [{ template: 'shirt', material: 'cotton', colour: '#7a8aa0', print: 'check', colour2: '#3a4456' }, { template: 'trousers', material: 'denim', colour: '#34425a' }, { template: 'boots', colour: '#3b2c20' }] });
    // the team: a squad of their own, on our side, in a line; Kaya at Lena's heel
    await edit('makeGroup', { name: 'Rescue team', kind: 'squad', side: 'friend', members: [{ agent: 'Lena', count: 1 }, { agent: 'Tom', count: 1 }, { agent: 'Ines', count: 1 }, { agent: 'Ravi', count: 1 }, { agent: 'Kaya', count: 1 }], formation: { shape: 'line', spacing: 1.6 }, behaviour: { mode: 'hold' }, notes: 'Search and rescue: Lena leads, Kaya searches, Tom and Ravi carry, Ines on the radio.' });
    await edit('makeGroup', { name: 'Casualty', kind: 'squad', side: 'neutral', members: [{ agent: 'Jonas', count: 1 }], formation: { shape: 'line', spacing: 1 }, behaviour: { mode: 'hold' }, notes: 'The farmer, down in his hall.' });
  },
  async portraits({ tool, shot }) {
    for (const n of ['Lena', 'Tom', 'Ines', 'Ravi']) {
      await tool('showAgent', { name: n, view: 'figure', detail: 'high', shot: 'upper', turn: 10 });
      await shot(`06-team-${n}`);
    }
  },

  /** 7. The team placed at the house: the group on the track, the casualty inside; seen in Play. */
  async place({ tool, edit, shot, state }) {
    const sc = await tool('getScene', { limit: 400 });
    for (const o of sc.objects.filter((q) => q.type === 'agentGroup').reverse()) await edit('deleteObject', { id: o.id }).catch(() => null);
    await edit('placeGroup', { group: 'Rescue team', x: 26, z: 45, rotation: 180 });
    await edit('placeGroup', { group: 'Casualty', x: 24, z: 31 });
    await tool('setMode', { mode: 'play' });
    await tool('wait', { seconds: 120, ready: true });
    const P = await tool('listPeople');
    state.people = P;
    await tool('setCamera', { position: [31, 3.2, 52], target: [26, 1.9, 44], fov: 40 });
    await tool('wait', { seconds: 2 });
    await shot('07-team-at-the-house');
    await STAGES.save(arguments[0]);
  },

  /**
   * 8. The work: the film's script on the place's movie (editFilmScript): Kaya sent to search the house, finds the
   * casualty and barks; Lena gives first aid, Tom lifts him and carries him out, Ines on the radio, Ravi at the door;
   * the camera shots laid on its timeline (addShot); then played (playMovie) and looked at.
   */
  async work({ tool, edit, shot, state, log }) {
    const P = await tool('listPeople');
    log('PEOPLE', JSON.stringify(P).slice(0, 600));
    // the places it happens: the door, the hall, the yard; the floor's height at each
    const spots = { door: [27, 33.6], hall: [25.4, 31.4], aid: [25.4, 32.1], kneel: [26.3, 31.7], yardIn: [26, 36], yard: [26.4, 38.6], line: [26, 40], radio: [29.6, 41], dogYard: [26.8, 36.4], casualty: [24.6, 31.4] };
    const G = await tool('groundAt', { points: Object.values(spots) });
    const at = {};
    Object.keys(spots).forEach((k, i) => (at[k] = G.points[i]));
    const beats = [
      { id: 'arrive', title: 'The search', dur: 9, cues: [
        { at: 0, do: [
          { act: 'put', who: 'Jonas', at: at.casualty, anim: 'downed', face: at.door },
          // (everyone where the beat starts: it must stand on its own, and the world's own settling put two of them under the yard)
          { act: 'put', who: 'Lena', at: [at.line[0], at.line[1], at.line[2] + 2], anim: 'idle', face: at.door },
          { act: 'put', who: 'Tom', at: [at.line[0] - 1.6, at.line[1], at.line[2] + 2.4], anim: 'idle', face: at.door },
          { act: 'put', who: 'Ravi', at: [at.line[0] + 1.6, at.line[1], at.line[2] + 2.4], anim: 'idle', face: at.door },
          { act: 'put', who: 'Ines', at: [at.line[0] + 3, at.line[1], at.line[2] + 3], anim: 'idle', face: at.door },
          { act: 'put', who: 'Kaya', at: [at.line[0] + 0.8, at.line[1], at.line[2] + 1.4], anim: 'stand', face: at.door },
          { act: 'say', who: 'Lena', name: 'Lena', text: 'Kaya — search!' },
          { act: 'run', who: 'Kaya', to: [at.dogYard], speed: 3.2, anim: 'sniff' },
          { act: 'walk', who: 'Lena', to: [at.yardIn], speed: 1.5, anim: 'signalMove', face: at.door },
          { act: 'walk', who: 'Tom', to: [[at.yardIn[0] - 1.4, at.yardIn[1], at.yardIn[2] + 1]], speed: 1.4, anim: 'idle', face: at.door },
          { act: 'walk', who: 'Ravi', to: [[at.yardIn[0] + 1.5, at.yardIn[1], at.yardIn[2] + 1.2]], speed: 1.4, anim: 'idle', face: at.door },
          { act: 'walk', who: 'Ines', to: [at.radio], speed: 1.3, anim: 'radio', face: at.door },
        ] },
        { at: 3, do: [{ act: 'walk', who: 'Kaya', to: [at.door, at.hall], speed: 2.2, anim: 'bark', face: at.casualty }] },
        { at: 6.5, do: [{ act: 'say', who: 'Ines', name: 'Ines', text: 'Control, the dog has a find. Ground floor, the hall.' }] },
      ] },
      { id: 'found', title: 'First aid', dur: 9, cues: [
        { at: 0, do: [
          { act: 'walk', who: 'Lena', to: [at.door, at.aid], speed: 2.4, anim: 'firstAid', face: at.casualty },
          { act: 'walk', who: 'Tom', to: [at.door, at.kneel], speed: 2.2, anim: 'crouch', face: at.casualty },
          { act: 'walk', who: 'Ravi', to: [[at.door[0] + 0.8, at.door[1], at.door[2] + 0.8]], speed: 1.6, anim: 'idle', face: at.door },
        ] },
        { at: 2.5, do: [{ act: 'put', who: 'Kaya', at: [at.hall[0] - 0.9, at.hall[1], at.hall[2] - 0.6], anim: 'sit', face: at.casualty }, { act: 'say', who: 'Lena', name: 'Lena', text: 'Good girl. He’s breathing — bleeding from the leg.' }] },
      ] },
      { id: 'out', title: 'Out of the house', dur: 12, cues: [
        { at: 0, do: [{ act: 'play', who: 'Tom', clip: 'liftCasualty', dur: 2.6 }, { act: 'play', who: 'Jonas', clip: 'lifted', dur: 2.6 }, { act: 'say', who: 'Tom', name: 'Tom', text: 'Got him. Moving.' }] },
        { at: 2.6, do: [
          { act: 'walk', who: 'Tom', to: [at.door, at.yard], speed: 1.1, gait: 'fireCarry', anim: 'putDownCasualty' },
          { act: 'walk', who: 'Jonas', to: [at.door, at.yard], speed: 1.1, gait: 'carried', anim: 'downed' },
          { act: 'walk', who: 'Lena', to: [at.door, [at.yard[0] + 1, at.yard[1], at.yard[2] + 0.6]], speed: 1.1, anim: 'firstAid', face: at.yard },
          { act: 'walk', who: 'Kaya', to: [at.door, at.dogYard], speed: 1.3, anim: 'sit' },
        ] },
        { at: 9, do: [{ act: 'say', who: 'Ines', name: 'Ines', text: 'Casualty out. All of the team out.' }] },
      ] },
    ];
    await edit('editFilmScript', { op: 'replace', script: { look: { grade: 'Warm', grain: 0.12, vignette: 0.35 }, beats } });
    state.beats = beats;
    // the shots: the land, the yard, the door, the hall, the yard again
    const S = [
      { name: 'Cam 1 · the yard', position: [33, 2.2, 47], target: [26.5, 1.8, 37], dur: 5, focal: 32, move: 'dolly', travel: 3 },
      { name: 'Cam 2 · the door', position: [29.6, 1.6, 38.2], target: [26.8, 1.9, 33.4], dur: 4, focal: 45 },
      { name: 'Cam 3 · the hall', position: [27.6, 1.6, 36.2], target: [25.4, 2.6, 31.4], dur: 9, focal: 28, shake: 0.15, transition: 'dissolve', tdur: 0.6 },
      { name: 'Cam 4 · out', position: [30.5, 1.7, 40.5], target: [26.4, 1.9, 35.5], dur: 12, focal: 40, move: 'truck', travel: -2 },
    ];
    for (const [i, s] of S.entries()) await edit('addShot', { grade: 'Warm', grain: 0.12, vignette: 0.35, bloom: 0.5, dof: true, fstop: 4, ...(i === 0 ? { first: true } : {}), ...s });
    await tool('getFilmScript');
  },

  /** The movie played, looked at in stills. */
  async play({ tool, shot }) {
    // (the edits built the world again: its surface meshed before the film starts)
    await tool('wait', { seconds: 120, ready: true });
    await tool('playMovie', { restart: false });
    for (const [t, n] of [[2.5, 'a'], [6, 'b'], [9, 'c'], [13, 'd'], [19, 'e'], [24, 'f'], [29, 'g']]) {
      await tool('wait', { seconds: t - ([2.5, 6, 9, 13, 19, 24, 29][['a', 'b', 'c', 'd', 'e', 'f', 'g'].indexOf(n) - 1] ?? 0) });
      await shot(`08-work-${n}`);
    }
    await tool('playMovie', { stop: true });
  },

  /**
   * 9. The teaser: recorded in the page (record: WebCodecs VP9 on the movie's own clock), cut between the shots
   * (pause, set up, resume), titles over it; the land, the house, the body from the simple shapes to dressed, the team,
   * the work at the house; then read back (getRecording) into public/media/rescue-team-teaser.webm.
   */
  async movie({ tool, fs, MOVIE, log, state }) {
    const cut = async (fn) => {
      await tool('record', { action: 'pause' });
      await fn();
      await tool('record', { action: 'resume' });
    };
    const title = (text, sub, dur = 3, at = 'lower') => tool('record', { action: 'title', text, sub, dur, at });
    // everything made once before (the bare body, the shells of the hair, the scene's surface): no wait in the movie
    await tool('setMode', { mode: 'play' });
    await tool('wait', { seconds: 120, ready: true });
    for (const v of ['shapes', 'skeleton', 'muscle', 'skin', 'clothes']) await tool('showAgent', { name: 'Lena', view: v, shot: 'threeQuarter' });
    await tool('showAgent', { name: 'Lena', view: 'figure', detail: 'high', shot: 'threeQuarter' });
    await tool('setMode', { mode: 'play' });
    await tool('wait', { seconds: 60, ready: true });
    await tool('setCamera', { position: [54, 20, 64], target: [28, 1.5, 27], fov: 42 });
    await tool('record', { action: 'start', width: 1280, height: 720, fps: 30, bitrate: 3500000 });
    // the land, the house
    await title('Built through MCP', 'an AI client and the editor’s tools: nothing else', 3.6, 'middle');
    await tool('wait', { seconds: 4, orbit: -20, dolly: 0.85 });
    await title('The land', 'newScene · a terrain’s hills, ridge, pond and yard · brushes · forests', 3.2);
    await tool('wait', { seconds: 3.5, orbit: -15, dolly: 0.8 });
    await cut(() => tool('setCamera', { position: [37, 5.5, 47], target: [26, 2.6, 30], fov: 40 }));
    await title('The house', 'placeObject: a furnished farmhouse on the levelled yard', 3);
    await tool('wait', { seconds: 3.5, orbit: 12, dolly: 0.8 });
    // the body, from the simple shapes
    const body = [
      ['shapes', 'From simple shapes', 'a capsule on each bone', 'threeQuarter'],
      ['skeleton', 'Her skeleton', 'designBody: a tall woman’s bones, longer legs', 'threeQuarter'],
      ['muscle', 'Muscle per group', 'build, shoulders, back, thighs, calves', 'threeQuarter'],
      ['skin', 'Fat, skin, the brush', 'fat per region · sculptBody · veins, tendons, a scar', 'threeQuarter'],
      ['skin', 'Her face', 'the face’s sliders · the groomed hair', 'face'],
      ['clothes', 'Garments cut on her body', 'dressAgent: shirt, cargo trousers, a rescue jacket, boots', 'threeQuarter'],
      ['figure', 'Kit, voice, skills', 'setAgentKit · setAgentVoice · setAgentSkills: medic, search and rescue', 'threeQuarter'],
    ];
    for (const [view, t, sub, shotName] of body) {
      await cut(() => tool('showAgent', { name: 'Lena', view, detail: 'high', shot: shotName, turn: -20 }));
      await title(t, sub, 2.6);
      await tool('wait', { seconds: 2.4, orbit: 35 });
    }
    // the team
    await cut(() => tool('showAgent', { name: 'Tom', view: 'figure', detail: 'high', shot: 'upper', turn: 10 }));
    await title('Her team', 'newAgent from her · a random body in her family · their own faces and hair', 3.6);
    for (const n of ['Tom', 'Ines', 'Ravi']) {
      if (n !== 'Tom') await cut(() => tool('showAgent', { name: n, view: 'figure', detail: 'high', shot: 'upper', turn: 10 }));
      await tool('wait', { seconds: 1.4, orbit: 15 });
    }
    // the work at the house: the place's movie played (its shots, its script)
    await cut(async () => {
      await tool('setMode', { mode: 'play' });
      await tool('wait', { seconds: 120, ready: true });
      await tool('playMovie', { restart: false });
    });
    await title('At work', 'makeGroup · placeGroup · the film’s script · Kaya finds the farmer', 3.5);
    const P = await tool('getFilmScript');
    log('FILM', JSON.stringify(P).slice(0, 300));
    await tool('wait', { seconds: 22 });
    await title('Search and rescue at the farmhouse', 'every step an MCP tool call: scripts/mcp-showcase.mjs', 3.5, 'middle');
    await tool('wait', { seconds: 3.6 });
    const R = await tool('record', { action: 'stop' });
    log('MOVIE', JSON.stringify(R));
    // read back in pieces
    const parts = [];
    for (let off = 0; ; ) {
      const g = await tool('getRecording', { offset: off, length: 3000000 }, { quiet: true });
      parts.push(Buffer.from(g.base64, 'base64'));
      off += g.length;
      if (g.done || !g.length) break;
    }
    fs.mkdirSync(MOVIE.replace(/[\\/][^\\/]+$/, ''), { recursive: true });
    fs.writeFileSync(MOVIE, Buffer.concat(parts));
    log('WROTE', MOVIE, Buffer.concat(parts).length, 'bytes');
    state.movie = R;
    await tool('playMovie', { stop: true }, { soft: true });
  },
};
