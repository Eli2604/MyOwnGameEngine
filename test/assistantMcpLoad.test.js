// PLAN3 GG: the MCP server's tools loaded on demand (loadTools / unloadTools, notifications/tools/list_changed)
// over stdio with a fake editor page; the word patterns that pick the groups (GG, GH); the groups' sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOOLS, TOOL_GROUPS, pickToolGroups, toolsOfGroups, mcpToolTokens } from '../src/editor/assistantTools.js';

/** The server over stdio: rpc() answers, and the notifications it sends (seen). */
function startBridge(token, extra = []) {
  const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
  const p = spawn(process.execPath, [script, '--port', '0', '--token', token, ...extra], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiting = new Map();
  const seen = [];
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.method) seen.push({ method: m.method, after: [...waiting.keys()].length });
      else waiting.get(m.id)?.(m);
    }
  });
  const port = new Promise((res) => {
    let err = '';
    p.stderr.on('data', (d) => {
      err += d;
      const m = /listening on 127\.0\.0\.1:(\d+)/.exec(err);
      if (m) res(+m[1]);
    });
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((res) => {
      const k = ++id;
      waiting.set(k, (m) => (waiting.delete(k), res(m)));
      p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    });
  return { p, port, rpc, seen };
}
/** A fake editor page: each request answered by answer(q). */
function fakePage(port, token, answer) {
  return new Promise((res) => {
    const q = http.get({ host: '127.0.0.1', port, path: `/page/events?token=${token}`, headers: { Origin: 'http://localhost:5244' } }, (r) => {
      let buf = '';
      r.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /event: (\w+)/.exec(block)?.[1];
          const data = /data: (.*)/.exec(block)?.[1];
          if (ev === 'hello') res(q);
          if (ev === 'request') {
            const rq = JSON.parse(data);
            const body = JSON.stringify({ id: rq.id, result: answer(rq) });
            const w = http.request({ host: '127.0.0.1', port, path: '/page/reply', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Token': token, Origin: 'http://localhost:5244' } }, (x) => x.resume());
            w.end(body);
          }
        }
      });
    });
  });
}
const names = async (B) => (await B.rpc('tools/list', {})).result.tools.map((t) => t.name);
const until = async (f, ms = 3000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 10))) if (f()) return true;
  return false;
};
const INIT = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } };

test('loadTools / unloadTools: a group added and dropped while connected, the client told (list_changed), its tools then callable', async (t) => {
  const token = 'tok_' + Math.random().toString(36).slice(2, 12);
  const B = startBridge(token, ['--tools', 'look,addAnnotation']);
  t.after(() => B.p.kill());
  const port = await B.port;
  const init = await B.rpc('initialize', INIT);
  assert.equal(init.result.capabilities.tools.listChanged, true, 'a subset: the list can change');
  assert.match(init.result.instructions, /loadTools/);
  let N = await names(B);
  for (const n of ['getScene', 'addAnnotation', 'bridgeStatus', 'loadTools', 'unloadTools']) assert.ok(N.includes(n), n);
  assert.ok(!N.includes('editMesh'));
  const list = (await B.rpc('tools/list', {})).result.tools;
  const load = list.find((x) => x.name === 'loadTools');
  assert.ok(load.inputSchema.properties.groups.items.enum.includes('objects') && !load.inputSchema.properties.groups.items.enum.includes('look'), 'only the groups not loaded');
  assert.match(load.description, /objects \(the 📦 Objects/);
  assert.deepEqual(list.find((x) => x.name === 'unloadTools').inputSchema.properties.groups.items.enum, ['look']);
  // not offered yet: the refusal names the group to load
  const refused = await B.rpc('tools/call', { name: 'editMesh', arguments: { op: 'extrude' } });
  assert.match(refused.error.message, /loadTools adds its group \(objects\)/);
  // loaded: the answer first, then the notification; the list has the group's tools
  const r = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['objects'] } });
  const L = JSON.parse(r.result.content[0].text);
  assert.deepEqual(L.loaded, ['objects']);
  assert.ok(L.tools.includes('editMesh') && L.tokens > 1000, JSON.stringify(L).slice(0, 200));
  assert.ok(await until(() => B.seen.some((s) => s.method === 'notifications/tools/list_changed')), 'list_changed sent');
  N = await names(B);
  for (const n of TOOL_GROUPS.objects.tools) assert.ok(N.includes(n), n);
  assert.ok(!(await B.rpc('tools/list', {})).result.tools.find((x) => x.name === 'loadTools').inputSchema.properties.groups.items.enum.includes('objects'));
  // its tools are called through the page
  const page = await fakePage(port, token, (q) => (q.name === 'getObject' ? { name: 'Crate', faces: 12 } : { error: 'no' }));
  t.after(() => page.destroy());
  const got = await B.rpc('tools/call', { name: 'getObject', arguments: {} });
  assert.match(got.result.content[0].text, /"faces": 12/);
  // loading it again changes nothing (no notification)
  const n0 = B.seen.length;
  const again = JSON.parse((await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['objects'] } })).result.content[0].text);
  assert.deepEqual(again.loaded, []);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(B.seen.length, n0);
  // a group that is not one: an error listing those there are
  const bad = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['nope'] } });
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /No group nope.*scene/);
  // dropped: gone from the list (a single tool given by name stays)
  const d = JSON.parse((await B.rpc('tools/call', { name: 'unloadTools', arguments: { groups: ['objects', 'look'] } })).result.content[0].text);
  assert.deepEqual(d.dropped, ['objects', 'look']);
  assert.ok(await until(() => B.seen.filter((s) => s.method === 'notifications/tools/list_changed').length === 2));
  N = await names(B);
  assert.ok(!N.includes('editMesh') && !N.includes('getScene') && N.includes('addAnnotation') && N.includes('bridgeStatus'));
  assert.ok(!N.includes('unloadTools'), 'nothing left to drop');
});

test('the MCP server: all tools by default or --no-load: no loadTools, the list does not change', async (t) => {
  for (const extra of [[], ['--tools', 'look,objects', '--no-load']]) {
    const B = startBridge('tok_' + Math.random().toString(36).slice(2, 12), extra);
    t.after(() => B.p.kill());
    await B.port;
    const init = await B.rpc('initialize', INIT);
    assert.equal(init.result.capabilities.tools.listChanged, false, extra.join(' '));
    const N = await names(B);
    assert.ok(!N.includes('loadTools') && !N.includes('unloadTools') && N.includes('bridgeStatus'));
    assert.equal(N.length, extra.length ? toolsOfGroups(['look', 'objects']).length + 1 : TOOLS.length + 1);
    const c = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['scene'] } });
    assert.match(c.error.message, /Unknown tool/);
  }
});

test('pickToolGroups: object work calls for objects, other questions do not', () => {
  const objectWork = [
    'bevel the crate and put rust on its edges',
    'extrude the top face of the box by 20 cm',
    'inset the front faces and extrude them inwards',
    'add a loop cut along x in the middle',
    'cut a cylinder hole through the barrel with a boolean',
    'unwrap the uv of the crate',
    'import a texture into the lid’s normal slot',
    'put a decal of a skull on the door',
    'add edge wear to the metal trim',
    'show the object in wireframe from the top',
    'switch the view to x-ray',
    'in 📦 make the lid thicker',
    'open the crate in the objects module',
    // GH: a shared word with an object's word beside it
    'make the lid thicker',
    'put a layer of rust on the barrel',
    'bridge the two holes in the box',
    'give the crate a wood texture',
    'smooth the edges of the object',
  ];
  for (const q of objectWork) assert.ok(pickToolGroups(q).includes('objects'), q);
  const other = [
    'make it rain at dusk',
    'add a jet fighter on the carrier’s deck',
    'give the soldier a beard',
    'a new cue in the script',
    'what is selected?',
    'record a video of the movie',
    'make a squad of four medics',
    'move the tree two metres north',
    // GH: the world's bridges, layers, rust and textures (FEAT-133)
    'build a bridge over the river',
    'add layers of snow on the roofs',
    'park a rusty car by the gate',
    'change the textures of the wall to brick',
    'make the wall thicker',
    'blow a hole in the fence',
  ];
  for (const q of other) assert.ok(!pickToolGroups(q).includes('objects'), q);
});

test('pickToolGroups: every group, by phrasings that must pick it and near misses that must not (GH)', () => {
  const cases = {
    generate: { yes: ['make a 3D model from this photo', 'build a two-storey brick house with 3 windows a side', 'turn these pictures into 3D models', 'mesh this point cloud', 'import the scan.ply as an object', 'an animation from this video of me dancing', 'motion capture from a video', 'generate a 3D model of the camel', 'rig the camel like a horse', 'make the palm sway in the wind'], no: ['take a picture of the scene', 'record a video of the battle', 'paint the photo frame red', 'scan the area for enemies', 'open the rig clip', 'set the wind to 8 m/s'] },
    worldbuild: { yes: ['make a 3D house from this floor plan', 'build the terrain from a map area', 'import this world map from OpenStreetMap', 'use the floor plan tool with ilu'], no: ['paint the photo frame red', 'put the crate on the ground', 'take a picture of the scene'] },
    scene: { yes: ['put a crate next to the house', 'make the wall taller', 'delete the selected car'], no: [] },
    cables: { yes: ['hang a cable from the pole', 'lay a rope along the edges of the roof', 'a cable along the bezier curve', 'put a hook on the cable at 2 m'], no: ['put a crate next to the house', 'make it rain at dusk', 'hang the picture on the wall'] },
    lights: { yes: ['add a light by the door', 'dim the lamp at night', 'make the spotlight brighter'], no: ['light rain at dusk', 'make the wall taller'] },
    vfx: { yes: ['make a fire particle shader effect', 'more sparks on the explosion', 'key the portal vfx at 2 s'], no: ['set fire to the barn', 'make it rain at dusk'] },
    speech: { yes: ['add a text to speech line angry', 'make him say hello', 'speak the line aloud'], no: ['change his voice to deeper', 'the conversation’s reply to Mara'] },
    world: { yes: ['make it rain at dusk', 'pause the simulation', 'set the time to 6 o’clock'], no: ['play the movie from the start', 'play the conversation with Mara'] },
    terrain: { yes: ['raise the ground by the river', 'plant a forest on the hill', 'put a coral reef off the beach'], no: ['put the crate on the ground', 'plant a bomb at the door'] },
    files: { yes: ['open the rescue team example', 'export the scene as a file', 'save the scene', 'import this agent file'], no: ['open the door of the barn', 'the soldier opens up with his rifle'] },
    notes: { yes: ['answer the notes the user left', 'resolve the comment on the tower', 'any open questions in the scene?'], no: ['I have a question about the bridge', 'what is selected?'] },
    agents: { yes: ['give the soldier a rifle', 'make a new dog called Rex', 'change his voice to deeper', 'change his looks'], no: ['how does the tower look', 'what it looks like at night'] },
    body: { yes: ['give the soldier a beard', 'sculpt his nose wider', 'make his body more muscular', 'design her face'], no: ['turn the car to face north', 'a body of water by the cliff', 'give the wall a coat of paint', 'a brick pattern on the floor', 'dress him in a wool coat'] },
    clothes: { yes: ['dress him in a wool coat', 'take off his glasses', 'put the pirate’s hat on him', 'make the jacket sleeves longer'], no: ['give the wall a coat of paint', 'give the soldier a beard', 'a coat of snow on the roof'] },
    animation: { yes: ['make a new climbing clip', 'pose his arm at 2 s', 'animate the wave gesture'], no: ['what is selected?'] },
    layout: { yes: ['put a window every 2 m along the south wall on both storeys', 'add a seat at the bow', 'mark an ignite point in the kitchen'], no: ['make a new climbing clip', 'paint the wall as brick', 'build a two-story house'] },
    lipsync: { yes: ['lip sync a face from a video', 'capture face motion onto the head'], no: ['play the movie'] },
    groups: { yes: ['make a squad of four medics', 'place the patrol by the gate', 'change the team’s formation to a wedge'], no: ['the wall is 3 units of metres', 'put the clip in the Moving group in the animations'] },
    materials: { yes: ['make a new material of rough steel', 'paint the wall as brick', 'change the textures of the wall to marble'], no: ['plant woods on the hill'] },
    objects: { yes: ['make the lid thicker', 'bevel the edges of the crate', 'unwrap the barrel'], no: ['build a bridge over the river', 'park a rusty car by the gate'] },
    objectParts: { yes: ['split the crate into pieces', 'give the crate physics, 20 kg', 'put rust on the barrel’s edges', 'add a texture to the lid'], no: ['split the team in two', 'park a rusty car by the gate', 'make the lid thicker'] },
    movie: { yes: ['record a video of the movie', 'add a camera shot of the harbour', 'play the movie'], no: ['the soldier was shot in the leg', 'place a security camera on the wall'] },
    logic: { yes: ['add a game rule: when the gate opens, say hello', 'write a javascript game script that counts the kills', 'fix the logic of the scene'], no: ['measure the wall with a ruler', 'a new cue in the script'] },
    transport: { yes: ['make a bus line through the three stations every 10 minutes', 'lay a railway from the port to the town', 'what are the next departures at Market Square?', 'a ferry between the two islands', 'show the timetable of the tram', 'make the side streets quieter', 'cars run as flow beyond 300 m' /* WP-ANS (FEAT-247 (5)-(7), (9)): setRoadTraffic, getCityLife, setCityLife */], no: ['train the soldier to shoot', 'train him in archery', 'the soldier takes his battle station', 'draw a line on the wall', 'make a new climbing clip'] },
    tuning: { yes: ['tune the frigate’s gust peak', 'set sail.tornSim to 500', 'what are the crane rig’s numbers?', 'make the rifle’s bullet hole bigger', 'a darker blood colour on the wounds', 'what size is a fist’s bruise?' /* WP-WOUNDTUNE: tuneHitMarks */], no: ['make a new climbing clip', 'paint the wall as brick', 'the soldier takes his battle station'] },
    ground: { yes: ['set the snow under the horse 40 cm deep', 'show his footprints in mud', 'the soil under the tank: sand', 'turn View › Ground on with wet ground'], no: ['put the crate on the ground', 'raise the ground by the river', 'a coat of snow on the roof'] },
    emotions: { yes: ['make a new emotion called smirk', 'what facial expressions can a face show?', 'tweak the fear expression'], no: ['sculpt his nose wider', 'speak the line aloud', 'make it rain at dusk'] },
    scripts: { yes: ['a new cue in the script', 'add a step to the story', 'the conversation’s reply to Mara', 'when the event fires, start the beat'], no: ['build a two-story house', 'move him two steps forward', 'pull the trigger', 'add steps up to the porch'] },
  };
  const fails = [];
  let n = 0;
  for (const [g, { yes, no }] of Object.entries(cases)) {
    for (const q of yes) { n++; if (!pickToolGroups(q).includes(g)) fails.push(`${g} not picked: ${q}`); }
    for (const q of no) { n++; if (pickToolGroups(q).includes(g)) fails.push(`${g} picked: ${q}`); }
  }
  assert.deepEqual(fails, []);
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(TOOL_GROUPS).filter((g) => g !== 'look').sort(), 'every group');
  assert.ok(n >= 30, `${n} phrasings`);
  assert.deepEqual(pickToolGroups('what is this?'), ['look', 'scene'], 'nothing called: look and scene (moreTools for the rest)');
});

test('the groups’ sizes (tools/list JSON, chars/4): every group trimmed (GG, GH), look + objects fits a small window', () => {
  const size = (g) => mcpToolTokens(toolsOfGroups(g));
  // GH's sizes with a little room: a description grown back past these is a regression to look at
  // (HJ: the lights out of scene, the clothes out of body and agents, the pieces, textures and physics
  // out of objects; world + paintRiver, editRiver; animation + updateClip, deleteClip and the rig's
  // events and detail (HA); movie + keyCamera; vfx, speech, lights, clothes and objectParts new)
  const ceiling = { cables: 2600 /* WP-CABLES3 (FEAT-395, 397, 398, 404, 407): addCurve, editCurve, addCableFromCurve, addCableFromEdges, addHangingCable, attachCable, setCableHook, and editCables shared with scene (2470) */, look: 1100, scene: 5600 /* WP-FREAD (FEAT-227): setParams names a file's parameters (+4); FEAT-394: addCable (1706); cable commands (FEAT-400, 406, 407): createCable, editCable, addPathNodes, addHook, removeHook, addStrand, removeStrand, splitCable, importBlenderCables */, lights: 1300, world: 2400, terrain: 3750 /* HJ merge: paintTerrain, rivers, placeReef, placeForest out of world; + placeDunes, placeLava (the Dunes brush); + placeIvy (the Ivy brush, its climbable cliff faces); WP-W4 (FEAT-235): + layWaterPath, putOnPath, operateWater (+717) */,
    lipsync: 1400 /* WP-LIPSYNC2 (FEAT-213): + lipSyncFromAudio, a recording kept with an object's head (+297: 984 → 1281) */, vfx: 950 /* WP-LIGHTPAINT (FEAT-365): setVfx attach, trail, lightPaint; keyVfx trail (886); WP-LIGHTPAINT2: + setVfx world, the held prop (about +31) */, speech: 2200, files: 1540 /* WP-DUPLICATE (FEAT-451): + duplicate, an agent, group or object copied (about +176, its apply with it) */, notes: 1100, agents: 2200, body: 4200 /* GT: + splat; WP-HAIRZONE1 (FEAT-417): + paintHair, setHairZone (+882: 2925 → 3807); WP-BANDAGE (FEAT-435): + bandage (+304: 3807 → 4111; 4129 with WP-FURBRUSH merged) */, clothes: 1750, animation: 2474 /* WP-ASSISTRIG (FEAT-7): keyClip's setKeys, its keys (+49); WP-EMOKEYS: keyClip's emotion keys, deleteEmotion (about +22) */, layout: 700 /* HH: getRigLayout, editRigLayout */, tuning: 726 /* WP-ANS (FEAT-247 (3)): getRigTuning, setRigTuning; WP-WOUNDTUNE (FEAT-273): + tuneHitMarks (+226: 373 → 599) */, groups: 1800 /* WP-SAVEUNIFORM: setFactions save (+16: 1733 → 1749); WP-CAMP: + setHomeSetup, placeGroup's setup; WP-ANS (FEAT-268): + listFactions, setFactions, a group's faction */, materials: 1270, objects: 2550, objectParts: 3996 /* WP-HEADHINT (FEAT-211): saveObjectRig, makeObjectRigGroup (about +304); WP-HAIRZONE6 (FEAT-422): + paintObjectHair (+536: 3438 → 3974) */, generate: 2635 /* WP-ASSISTRIG (FEAT-7): rigModel, "rig this" (+235) */, worldbuild: 1700 /* floor plan and world map tools, external tools + local helpers */, movie: 2949 /* WP-ASSISTRIG (FEAT-7): moveCamera (+284); WP-EMOKEYS: editFilmScript's feel action (about +12) */, scripts: 6510 /* WP-EMOKEYS: addScriptStep's feel action (about +9) */, logic: 1305 /* FEAT-152: the scene's rules and game scripts; WP-EMOKEYS: the feel world action (about +2) */, transport: 1550 /* FEAT-238 RT4: layRoute, makeLine, listTransport, getDepartures; WP-ANS (FEAT-247): + setRoadTraffic, getCityLife, setCityLife (1477) */, ground: 300 /* FEAT-258: setRigGround */, emotions: 640 /* FEAT-375: listEmotions, defineEmotion; WP-FACEEDIT: defineEmotion's side, save (+40) */ };
  for (const [g, max] of Object.entries(ceiling)) assert.ok(size([g]) < max, `${g} ${size([g])} (under ${max})`);
  assert.deepEqual(Object.keys(ceiling).sort(), Object.keys(TOOL_GROUPS).sort(), 'a ceiling for every group');
  assert.ok(size(['look', 'objects']) < 3600, `look,objects ${size(['look', 'objects'])}`);
  // (4200 in GH; + paintRiver, editRiver in world since)
  assert.ok(size(['look', 'scene', 'world']) < 8600, `look,scene,world ${size(['look', 'scene', 'world'])}`);
  // (27000 in GH; 27300 with objectMotion: a rig and the wind for the library's objects, one tool;
  // 39200 with HI's buildHouse; 38800 with HG's placeReef and the terrain group; 38500 in HJ: + the lights and camera keys, VFX, speech lines, rivers, garments and kit, the
  // rig's events and detail, the objects' pieces, physics and remesh: 141 tools; a model gets groups)
  // (39600: + placeDunes, the Dunes brush, after HJ's 38500; the ceiling kept a little over it)
  // (40400: + the worldbuild group: floor plan and world map tools)
  // (43400: + the logic group, FEAT-152: the scene's rules and game scripts)
  // (44800: + the transport group, FEAT-238 RT4 / FEAT-236 SR3, 930: four tools (lay a route of any kind with its
  // stations, make a line with its timetable, list the network, a station's departures) where the total stood at 43795,
  // 5 under the old ceiling: a new group raises it, as worldbuild and logic did; each of its tools trimmed to what it needs)
  // (+ splat on a library object, FEAT-197: about 20)
  // (45175 after the 2026-12-24 round: + setHomeSetup and placeGroup's setup (WP-CAMP), splat at an animal (WP-FOLLOW), head presets in setAgentLooks (WP-HEADP))
  // (45478 with WP-ANS's factions, FEAT-268: listFactions, setFactions, makeGroup's and editGroup's faction)
  // (46403 with WP-ANS's FEAT-247: getRigTuning, setRigTuning (the tuning group), setRoadTraffic, getCityLife, setCityLife)
  // (+ the ground group, FEAT-258 WP-TRACE2: setRigGround, about 154)
  // (+ WP-ASSISTRIG, FEAT-7: rigModel, moveCamera, keyClip's setKeys: 567, 46644 → 47211)
  // (+ WP-W4, FEAT-235: layWaterPath, putOnPath, operateWater: 717, 47211 → 47928)
  // (+ WP-HEADEDIT, FEAT-355: lookAt in world, the age in years, the pupil and look limits in setAgentLooks: about 235, → 48153)
  // (+ WP-WIPERS, FEAT-356: setWipers in world, a car's wipers: about 176, → 48329)
  // (+ the emotions group, WP-EMOTE, FEAT-375: listEmotions, defineEmotion, about 300, 48487 → 48795: a new group raises it)
  // (+ WP-PROPPLAY, FEAT-316: playBenchClip in world, a person plays a Rig clip with its objects: about 189, → 48984)
  // (+ WP-TRACK2, FEAT-338: trackOrder in world, someone set on another's signs: about 164, → 49148)
  // (+ WP-LIGHTPAINT2, FEAT-365: setVfx's world (in Play and films) and the held prop: about 31)
  // (+ WP-HEADHINT, FEAT-211: saveObjectRig, makeObjectRigGroup in objectParts: about 304)
  // (+ FEAT-394: addCable in scene, a cable through points: about 300, → 49488)
  // (+ the cable command tools (FEAT-400, 406, 407): createCable, editCable, addPathNodes, addHook, removeHook, splitCable, importBlenderCables: about 2200, → 51723)
  // (+ WP-HAIRZONE1, FEAT-417: paintHair, setHairZone in body: about 882, 53535 → 54417)
  // (+ WP-HAIRZONE6, FEAT-422: paintObjectHair in objectParts: 536, 54417 → 54953)
  // (+ WP-WOUNDTUNE, FEAT-273: tuneHitMarks in tuning, the wounds' sizes and the blood's colour: 226, 54953 → 55179)
  // (+ WP-FACEEDIT, FEAT-375: defineEmotion's side (one side only when asked) and save (to the project file): about 40, 55179 → 55219)
  // (+ WP-EMOKEYS, FEAT-375: emotions keyed: keyClip's emotion keys and deleteEmotion, the film's and the scripts' feel action, the rules' feel: about 45, → 55264)
  // (+ WP-LIPSYNC2, FEAT-213: lipSyncFromAudio in lipsync, a recording kept with an object's head: 297, 55277 → 55574)
  // (+ WP-SAVEUNIFORM, FEAT-273: save on setFactions and setRigTuning, designBody's skin.stiffness: 51, 55574 → 55625)
  // (+ WP-BANDAGE, FEAT-435: bandage in body, bandages on a person: 284, 55625 → 55909; with WP-FURBRUSH's tools merged: 56004)
  // (+ WP-DUPLICATE, FEAT-451: duplicate in files, an agent, group or object copied as "<name> (copy)": about 176)
  // (+ WP-CABLES3, the cables group: addCurve, editCurve, addCableFromCurve, addCableFromEdges, addHangingCable, attachCable, setCableHook: about 2100, → 58282; a new group raises it)
  assert.ok(mcpToolTokens(TOOLS) < 58700,`all ${mcpToolTokens(TOOLS)}`);
});
