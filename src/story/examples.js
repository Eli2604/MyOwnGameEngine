import { newStory, addNode, addEdge } from './story.js';
import { newConversation, addLine, addReply } from './dialogue.js';

/**
 * The story the Story mode starts with when the library is empty: the guard at the castle gate of
 * the Fantasy world (fantasyWorld.js castlePlace), who can be talked past, bribed or fought. Fixed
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
