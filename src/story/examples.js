import { newStory, addNode, addEdge } from './story.js';
import { newConversation, addLine, addReply } from './dialogue.js';

/**
 * The story the Story mode starts with when the library is empty: the guard at the castle gate of
 * the Fantasy world (the Fantasy world's file), who can be talked past, bribed or fought. Fixed
 * ids for its lines and replies, so its choices read plainly in the graph.
 */
export function gateStory() {
  const s = newStory('The castle gate');
  const start = s.nodes[0];
  const c = newConversation('The gate guard', '*', { id: 'gate', place: 'castle', text: 'Halt. The castle is shut to strangers. What is your business?' });
  const first = c.nodes[0];
  first.id = c.start = 'gate.halt';
  const lord = addLine(c, { id: 'gate.lord', text: 'Is he now? Nobody told me. Off with you, before I lose my temper.' });
  const smith = addLine(c, { id: 'gate.smith', text: 'The smith? Then show me the blade… Hm. Fine work. Go on through, and do not linger in the courtyard.' });
  const pass = addLine(c, { id: 'gate.pass', text: 'I did not see you. Go on, quickly: the captain walks the courtyard.' });
  const away = addLine(c, { id: 'gate.away', text: 'Good. And stay down the hill.' });
  const fight = addLine(c, { id: 'gate.fight', text: 'To arms! Intruder at the gate!' });
  const postern = addLine(c, { id: 'gate.postern', who: 'agent', text: 'Since you ask so nicely… there is a postern by the stables. I never told you that.' });
  addReply(c, first.id, { id: 'r.lord', text: 'I have come to see the lord. He expects me.', to: lord.id });
  addReply(c, first.id, { id: 'r.bribe', text: 'Perhaps five gold pieces would help you remember me. [5 gold]', to: pass.id, when: { counter: 'gold', atLeast: 5 }, set: { add: { gold: -5 }, flags: { bribed: true } }, attitude: 'pass' });
  addReply(c, first.id, { id: 'r.threat', text: 'Stand aside, or I make you.', to: fight.id, attitude: 'attack' });
  addReply(c, lord.id, { id: 'r.smith', text: 'The smith sent me: a blade for the garrison.', to: smith.id, when: { flag: 'smithErrand' }, attitude: 'pass' });
  addReply(c, lord.id, { id: 'r.ask', text: 'Is there another way in? Asking for a friend. [5 gold]', to: postern.id, when: { counter: 'gold', atLeast: 5 }, set: { add: { gold: -5 } }, tell: 'postern' });
  addReply(c, lord.id, { id: 'r.go', text: 'Fine. I am going.', to: away.id });
  addReply(c, lord.id, { id: 'r.alarm', text: 'Then I shall call on the captain myself.', to: fight.id, attitude: 'alarm' });
  s.conversations.push(c);

  const scene = addNode(s, { kind: 'scene', label: 'Up to the castle', scene: 'fantasy', place: 'castle', text: 'The castle gate: a guard keeps it (walk up to him, E to talk). You have 10 gold pieces.', x: 280, y: 200 });
  const talk = addNode(s, { kind: 'talk', label: 'The gate guard', with: '*', conversation: c.id, x: 480, y: 200 });
  const inside = addNode(s, { kind: 'moment', label: 'Through the gate', x: 700, y: 80 });
  const sneak = addNode(s, { kind: 'moment', label: 'The postern', text: 'The postern by the stables: through it, unseen.', x: 700, y: 200 });
  const fought = addNode(s, { kind: 'moment', label: 'A fight at the gate', x: 700, y: 320 });
  const endIn = addNode(s, { kind: 'ending', label: 'In the castle', text: 'You are in the castle.', x: 920, y: 140 });
  const endOut = addNode(s, { kind: 'ending', label: 'Sent away', text: 'Back down the hill.', x: 920, y: 260 });
  const endBlood = addNode(s, { kind: 'ending', label: 'Fought your way in', text: 'The gate is yours, the hard way.', x: 920, y: 380 });
  addEdge(s, start.id, scene.id, { label: 'Go up to the castle', set: { add: { gold: 10 } }, action: { load: 'fantasy', place: 'castle' } });
  addEdge(s, scene.id, talk.id, { label: 'At the gate', when: { reach: 'castle' } });
  addEdge(s, talk.id, inside.id, { label: 'Talked past (or bribed)', when: { any: [{ talked: c.id, ended: pass.id }, { talked: c.id, ended: smith.id }] } });
  addEdge(s, talk.id, sneak.id, { label: 'Told of the postern', when: { said: 'r.ask' } });
  addEdge(s, talk.id, fought.id, { label: 'Came to blows', when: { any: [{ talked: c.id, ended: fight.id }, { event: 'enemyDown' }] } });
  addEdge(s, talk.id, endOut.id, { label: 'Went away', when: { talked: c.id, ended: away.id } });
  addEdge(s, inside.id, endIn.id, { label: 'Into the courtyard', when: { time: 5 } });
  addEdge(s, sneak.id, endIn.id, { label: 'Through the postern', when: { time: 5 } });
  addEdge(s, fought.id, endBlood.id, { label: 'The gate guard down', when: { event: 'enemyDown' } });
  return s;
}

/**
 * Riots in the streets: the Port city world's city (?scenario=city), a riot breaking out on the
 * avenue near you (the story's first choice starts it: its action `riot`, src/world/life/riot.js
 * startRiot). Three people to talk to while it goes on (conversations open anytime in the city):
 * a rioter (join them), an officer of the riot police (help them), the shopkeeper at his door
 * (stand by his shop); or slip away along the highway. Each leads on to its own moments and
 * endings, on the riot's events (src/world/life/riot.js: riotStarted, policeLine, arrest, shopLooted,
 * riotDispersed). The flags the replies set (joinedRiot, helpedPolice, guardShop) the riot hears.
 */
export function riotStory() {
  const s = newStory('Riots in the streets');
  const start = s.nodes[0];
  // the rioter: join the crowd, or not
  const rio = newConversation('A rioter', 'rioter', { id: 'riot.rioter', place: 'city', anytime: true, text: 'You with us or with them? They shut the factory, they raise the rents, and now they send the vans. Grab a stone.' });
  const r0 = rio.nodes[0];
  r0.id = rio.start = 'rioter.hey';
  const rJoin = addLine(rio, { id: 'rioter.join', text: 'That is the spirit. Stay with the crowd, keep your face covered, and do not get close to the shields.' });
  const rNo = addLine(rio, { id: 'rioter.no', text: 'Then get off the street before the gas comes.' });
  const rWhy = addLine(rio, { id: 'rioter.why', text: 'Because nobody listens to a letter. They listen to this.' });
  addReply(rio, r0.id, { id: 'r.join', text: 'I am with you.', to: rJoin.id, set: { flags: { joinedRiot: true } } });
  addReply(rio, r0.id, { id: 'r.why', text: 'Why smash up your own street?', to: rWhy.id });
  addReply(rio, r0.id, { id: 'r.no', text: 'Not my fight.', to: rNo.id });
  addReply(rio, rWhy.id, { id: 'r.join2', text: 'Fair enough. Give me that stone.', to: rJoin.id, set: { flags: { joinedRiot: true } } });
  addReply(rio, rWhy.id, { id: 'r.no2', text: 'I will pass.', to: rNo.id });
  s.conversations.push(rio);
  // an officer of the riot police: help them
  const cop = newConversation('A riot officer', 'police', { id: 'riot.officer', place: 'city', anytime: true, text: 'Stay behind the line. This street is closed.' });
  const c0 = cop.nodes[0];
  c0.id = cop.start = 'officer.back';
  const cHelp = addLine(cop, { id: 'officer.help', text: 'You know this street? Good. If one of them comes at you, put him on the ground: we will cuff him.' });
  const cOff = addLine(cop, { id: 'officer.off', text: 'Then off you go. Not that way: down the side street.' });
  addReply(cop, c0.id, { id: 'r.help', text: 'I live here. Let me help.', to: cHelp.id, set: { flags: { helpedPolice: true } } });
  addReply(cop, c0.id, { id: 'r.leave', text: 'I am going.', to: cOff.id });
  s.conversations.push(cop);
  // the shopkeeper at his door
  const shop = newConversation('The shopkeeper', 'shopkeeper', { id: 'riot.shop', place: 'city', anytime: true, text: 'Thirty years this shop. They have smashed the baker’s already. Please: if you stand here with me, they might pass us by.' });
  const k0 = shop.nodes[0];
  k0.id = shop.start = 'shop.please';
  const kStay = addLine(shop, { id: 'shop.stay', text: 'Thank you. Stand by the door, where they can see you. They are not brave one by one.' });
  const kSorry = addLine(shop, { id: 'shop.sorry', text: 'I understand. Go, quickly.' });
  addReply(shop, k0.id, { id: 'r.protect', text: 'I will stand with you.', to: kStay.id, set: { flags: { guardShop: true } } });
  addReply(shop, k0.id, { id: 'r.sorry', text: 'I cannot. I am sorry.', to: kSorry.id });
  s.conversations.push(shop);

  const scene = addNode(s, { kind: 'scene', label: 'The avenue', scene: 'portCity', place: 'city', text: 'Shouting up the avenue: a crowd is gathering. People hurry indoors, shutters come down. (Walk up to someone, E to talk: a rioter, the police, the shopkeeper at his door.)', x: 280, y: 260 });
  const riot = addNode(s, { kind: 'moment', label: 'The riot', text: 'The crowd fills the avenue, chanting. Somewhere glass breaks.', x: 480, y: 260 });
  const crowd = addNode(s, { kind: 'moment', label: 'With the crowd', text: 'You are one of them now. The vans are coming.', x: 700, y: 60 });
  const line = addNode(s, { kind: 'moment', label: 'Behind the shields', text: 'Behind the line of shields. The stones start to fly.', x: 700, y: 200 });
  const guard = addNode(s, { kind: 'talk', label: 'The shopkeeper', with: 'shopkeeper', conversation: shop.id, text: 'At the shopkeeper’s door. Stay close to it.', x: 700, y: 340 });
  const away = addNode(s, { kind: 'moment', label: 'Slipping away', text: 'Away from the avenue, the noise behind you.', x: 700, y: 480 });
  const facing = addNode(s, { kind: 'moment', label: 'Face to face with the line', text: 'The riot police are here: a wall of shields across the avenue.', x: 920, y: 60 });
  const endCell = addNode(s, { kind: 'ending', label: 'A night in the cells', text: 'Cuffed and in the back of a van. A night in the cells.', x: 1140, y: 20 });
  const endFree = addNode(s, { kind: 'ending', label: 'Got away with it', text: 'The crowd melts away and you with it. Nobody saw your face.', x: 1140, y: 110 });
  const endOrder = addNode(s, { kind: 'ending', label: 'Order restored', text: 'The avenue is quiet again. The officer nods to you: thanks.', x: 1140, y: 200 });
  const endShop = addNode(s, { kind: 'ending', label: 'The shop still stands', text: 'The crowd passed by. Mr Haddad sweeps the glass from his neighbours’ doorsteps; his own window is whole.', x: 1140, y: 300 });
  const endLoot = addNode(s, { kind: 'ending', label: 'Looted anyway', text: 'They came through anyway. The shelves are bare.', x: 1140, y: 390 });
  const endAway = addNode(s, { kind: 'ending', label: 'Out of it', text: 'You are well out of it. The sirens fade behind you.', x: 1140, y: 480 });

  addEdge(s, start.id, scene.id, { label: 'Into the city', action: { load: 'portCity', place: 'city', riot: { size: 60 }, message: 'The city: something is happening on the avenue.' } });
  addEdge(s, scene.id, riot.id, { label: 'The riot breaks out', when: { event: 'riotStarted' } });
  addEdge(s, riot.id, crowd.id, { label: 'Joined the rioters', when: { flag: 'joinedRiot' } });
  addEdge(s, riot.id, line.id, { label: 'Helping the police', when: { flag: 'helpedPolice' } });
  addEdge(s, riot.id, guard.id, { label: 'Stood by the shopkeeper', when: { flag: 'guardShop' } });
  addEdge(s, riot.id, away.id, { label: 'Slipped away', when: { any: [{ reach: 'highway' }, { reach: 'harbour' }, { said: 'r.leave' }, { said: 'r.no' }, { said: 'r.no2' }] } });
  addEdge(s, crowd.id, endCell.id, { label: 'Arrested', when: { event: 'arrest', match: { suspect: 'player' } } });
  addEdge(s, crowd.id, facing.id, { label: 'The police line', when: { event: 'policeLine' } });
  addEdge(s, crowd.id, endFree.id, { label: 'The crowd breaks up', when: { event: 'riotDispersed' } });
  addEdge(s, facing.id, endCell.id, { label: 'Snatched from the crowd', when: { event: 'arrest', match: { suspect: 'player' } } });
  addEdge(s, facing.id, endFree.id, { label: 'The crowd breaks up', when: { event: 'riotDispersed' } });
  addEdge(s, line.id, endOrder.id, { label: 'The riot dispersed', when: { event: 'riotDispersed' } });
  addEdge(s, guard.id, endLoot.id, { label: 'The shop looted', when: { event: 'shopLooted', match: { keeper: true } } });
  addEdge(s, guard.id, endShop.id, { label: 'The riot passed', when: { event: 'riotDispersed' } });
  addEdge(s, guard.id, away.id, { label: 'Left him to it', when: { said: 'r.sorry' } });
  addEdge(s, away.id, endAway.id, { label: 'Well away', when: { time: 20 } });
  return s;
}

/**
 * Castaway on Wreck Point: a story of the Fantasy world that begins with the intro movie (a movie node:
 * public/examples/scenes/intro/, the passage on a frigate, the pirates, the kraken, the wreck). The movie hands you over
 * on the beach of Wreck Point, where the intro's scene (?scenario=intro: the Fantasy world with Wreck
 * Point, the intro's scene file) leaves you walking; the story waits till it ends or is skipped (Esc,
 * the skip button), then goes on: the beach, the wreck on the reef, the wreckage on the tideline, and
 * the night on the islet, or the sea if you wade out too far (swept).
 */
export function wreckStory() {
  const s = newStory('Castaway on Wreck Point');
  const start = s.nodes[0];
  const movie = addNode(s, { kind: 'movie', label: 'A passage on a frigate', film: 'intro', x: 280, y: 200 });
  const beach = addNode(s, { kind: 'scene', label: 'The beach at Wreck Point', scene: 'intro', place: 'wreck', text: 'You wake on the sand of Wreck Point. Out on the reef the frigate lies broken, her masts gone.', x: 480, y: 200 });
  const alone = addNode(s, { kind: 'moment', label: 'Alone on the sand', text: 'Nobody else came ashore. The tide is going out.', x: 700, y: 200 });
  const wreckage = addNode(s, { kind: 'moment', label: 'Wreckage on the tideline', text: 'The sea has given some of her back: a cask of biscuit, a coil of rope, a sailor’s knife among the spars.', x: 920, y: 200 });
  const endNight = addNode(s, { kind: 'ending', label: 'Castaway', text: 'Night falls on Wreck Point. You build a fire of her spars and watch for a sail.', x: 1140, y: 200 });
  const endSea = addNode(s, { kind: 'ending', label: 'Taken by the sea', text: 'The sea that spared you once takes you back.', x: 920, y: 360 });
  addEdge(s, start.id, movie.id, { label: 'The game begins' });
  addEdge(s, movie.id, beach.id, { label: 'Washed ashore (the movie over or skipped)' });
  addEdge(s, beach.id, alone.id, { label: 'On your feet', when: { time: 8 } });
  addEdge(s, alone.id, endSea.id, { label: 'Waded out to the wreck', when: { event: 'swept' } });
  addEdge(s, alone.id, wreckage.id, { label: 'Along the tideline', when: { time: 15 }, set: { flags: { salvaged: true } } });
  addEdge(s, wreckage.id, endSea.id, { label: 'Waded out to the wreck', when: { event: 'swept' } });
  addEdge(s, wreckage.id, endNight.id, { label: 'Night falls', when: { time: 45 } });
  return s;
}

/** A story's generated ids (st…, n…, e…, cv…, l…, r… with a time in them) made stable: s1, n1, e1… in order. */
export function stableStory(S, key) {
  const map = new Map();
  const gen = /^(st|n|e|cv|l|r)[0-9a-z]{6,}$/;
  const name = (id, p) => {
    if (typeof id !== 'string' || !gen.test(id) || map.has(id)) return;
    map.set(id, `${key}.${p}${[...map.values()].filter((v) => v.startsWith(`${key}.${p}`)).length + 1}`);
  };
  name(S.id, 's');
  for (const n of S.nodes) name(n.id, 'n');
  for (const e of S.edges) name(e.id, 'e');
  for (const c of S.conversations ?? []) {
    name(c.id, 'c');
    for (const l of c.nodes ?? []) {
      name(l.id, 'l');
      for (const r of l.replies ?? []) name(r.id, 'r');
    }
  }
  const walk = (v) => (typeof v === 'string' ? map.get(v) ?? v : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  const out = walk(S);
  out.id = `example-${key}`;
  return out;
}

/**
 * The default library: the stories the Story mode starts with (story/storyPage.js), each by its name; their ids
 * stable (stableStory), so the Story's seeded copy and its example file (public/examples/stories/, PLAN3 FW) are the same story.
 */
export const exampleStories = () => [stableStory(gateStory(), 'gate'), stableStory(riotStory(), 'riot'), stableStory(wreckStory(), 'wreck')];
