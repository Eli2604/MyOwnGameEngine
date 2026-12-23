import { newConversation, addLine, addReply } from './dialogue.js';
import { legOf } from '../world/transport/sea/route.js';

/**
 * Answering a voyage's crew (PLAN3 BK): walk up to one of a boat's crew (ashore at the camp or the
 * tavern, or aboard at a stop, the boat waiting to leave) and press E: a conversation of the story's
 * dialogue system (story/dialogue.js) made for him from where the voyage is, your replies in the
 * dialogue box (story/dialogueBox.js). A reply may carry a `crew` order, which changes what the crew
 * does (applyCrewReply, through the story runner's `crewReply` hook: story/runner.js):
 *
 *   { ask }                      a question (where bound, when they sail, what news): only his answer
 *   { order: 'sail' }            cast off now: the stay cut short (ashore: muster; aboard: away)
 *   { order: 'stay', s }         stay a while longer (a round on you): the stay or the wait longer by s
 *   { order: 'board' }           back to the boat (the muster, as 'sail' ashore)
 *   { trade: 'provisions' }      bought from them (give: the item; set.add gold −price)
 *   { join: 'passage' }          your passage to the next stop: the boat waits at the stop till you
 *                                are in it (a seat of its float with you in it: player/boatRow.js) or
 *                                CREW_TALK.passage s go by; landed at the next stop
 *
 * A story's own conversation with a crew (its `with` a voyage's name or a crewman's) is used in place
 * of this one when the story playing has it (main.js talkTo: story.talkNear first); its replies may
 * carry `crew` orders the same way. The conversation's id is `crew-<voyage id>`, so a story's
 * conditions can test what was said ({ said: 'crew-sail' }, { talked: 'crew-voyage0' }).
 *
 *   crewNear(sim, p, r?)          → { svc, V, c, e, aboard } the nearest crewman within reach of p
 *   crewConversation(near)        → a conversation (dialogue.js) for him, from the voyage's state
 *   applyCrewReply(sim, agent, crew) → what it did: [{ type, … }] world events (also pushed)
 *   passengerAboard(V)            → whether you sit in its boat
 */
export const CREW_TALK = {
  /** Within this of him (m): ashore; aboard (from the stage or the beach). */
  reach: 2.8,
  aboardReach: 4.5,
  /** The boat waits this long for its passenger (s). */
  passage: 120,
  /** A round on you: the stay longer by (s); its price; the provisions' price; the fare. */
  stay: 60,
  round: 2,
  provisions: 2,
  fare: 3,
};

/** The voyage service of the world that runs (world.voyages.svc). */
const svcOf = (sim) => sim?.world?.voyages?.svc ?? null;

/** The nearest of the voyages' crews within reach of p (the sim's frame): ashore or sitting in their boat. */
export function crewNear(sim, p, r = CREW_TALK.reach) {
  const svc = svcOf(sim), w = sim?.world;
  if (!svc || !p) return null;
  let best = null;
  for (const V of svc.voyages) {
    if (V.phase === 'lost' || V.phase === 'done') continue;
    for (const c of V.crew) {
      const e = c.e;
      if (!e || c.dead || e.dead || c.ew !== w) continue;
      const aboard = !!e.boat;
      const reach = aboard ? Math.max(r, CREW_TALK.aboardReach) : r;
      const d = Math.hypot(e.p[0] - p[0], e.p[2] - p[2]);
      if (d > reach || Math.abs(e.p[1] - p[1]) > 2.5 || (best && d >= best.d)) continue;
      best = { svc, V, c, e, aboard, d };
    }
  }
  return best;
}

const fmt = (s) => (s < 50 ? 'any moment now' : s < 100 ? 'in a minute or so' : s < 300 ? `in ${Math.round(s / 60)} minutes or so` : s < 3600 ? `in ${Math.round(s / 600) * 10} minutes or so` : 'come the morning');

/** Where it goes next, and when (s from now): the voyage's state. */
export function voyageOutlook(svc, V) {
  const stops = V.route.stops;
  const next = stops[(V.stop + 1) % stops.length];
  const here = stops[V.stop];
  const t = svc.t;
  let sail = 0, ashore = false, underway = false;
  if (['landing', 'ashore'].includes(V.phase)) (sail = Math.max(0, (V.leaveAt || t + 120) - t)), (ashore = true);
  else if (['muster', 'boarding'].includes(V.phase)) sail = 10;
  else if (V.phase === 'moored') sail = 120;
  else if (V.phase === 'aboard') sail = Math.max(0, V.until - t);
  else if (V.phase === 'underway') {
    underway = true;
    const L = legOf(V.route, V.leg);
    sail = Math.max(0, ((L?.length ?? 0) - V.s) / Math.max(0.3, V.cruise));
  }
  return { here, next: underway ? stops[(V.stop + 1) % stops.length] : next, sail, ashore, underway };
}

/** The crew's talk with you: built for this man from where the voyage is (its lines and your replies). */
export function crewConversation(near) {
  const { svc, V, c, aboard } = near;
  const O = voyageOutlook(svc, V);
  const skipper = c.role === 'skipper';
  const boss = V.crew.find((q) => q.role === 'skipper' && !q.dead) ?? V.crew.find((q) => !q.dead);
  const nextName = O.next?.name ?? 'the next stop';
  const hereName = O.here?.name ?? 'here';
  const conv = newConversation(`${V.name}'s crew`, V.name, { id: `crew-${V.id}`, anytime: true, text: '…' });
  conv.nodes = [];
  conv.start = null;
  conv.voyage = V.id;
  const hail = addLine(conv, {
    id: 'crew-hail',
    who: 'agent',
    text: aboard
      ? `${skipper ? 'Skipper of the ' : 'Aboard the '}${V.name}. We're for ${nextName}, ${fmt(O.sail)}.`
      : V.plan === 'tavern'
        ? `Evening. ${skipper ? `I've the ${V.name}, lying at ${hereName}.` : `Off the ${V.name}, me.`}`
        : `Pull up a log. ${skipper ? `The ${V.name}'s mine.` : `We're the ${V.name}'s.`}`,
  });
  const back = (n) => addReply(conv, n.id, { id: `crew-more-${n.id}`, text: 'Something else…', to: hail.id });
  const bye = (n, text = 'Fair winds.') => addReply(conv, n.id, { id: `crew-bye-${n.id}`, text, to: null });
  const line = (id, text) => addLine(conv, { id, who: 'agent', text });

  // questions
  const bound = line('crew-bound', `For ${nextName}${O.underway ? '' : `, then on round to ${V.route.stops[(V.stop + 2) % V.route.stops.length]?.name ?? hereName}`}. ${V.kind === 'sail' ? 'Wind willing.' : 'A good pull.'}`);
  const when = line('crew-when', O.underway ? `We'll raise ${nextName} ${fmt(O.sail)}.` : V.alarm ? `As soon as we're all in: there's ${V.alarm.why} about.` : `We sail ${fmt(O.sail)}${V.plan === 'camp' ? ', once the fire is out' : ''}.`);
  const seen = V.log.filter((q) => ['arrive', 'alarm', 'waitOff'].includes(q.what)).slice(-1)[0];
  const news = line('crew-news', V.alarm ? `Trouble: ${V.alarm.why}. We'll not stay for it.` : seen?.what === 'waitOff' ? `Had to lie off ${seen.stop ?? 'the last stop'}: the ${seen.for ?? 'other boat'} had our berth.` : seen ? `Quiet passage from the last stop. ${seen.took ? `Took us ${Math.round(seen.took)} s, ` : ''}nothing to tell.` : 'Nothing much. Fish are biting off the point.');
  addReply(conv, hail.id, { id: 'crew-ask-bound', text: 'Where are you bound?', to: bound.id, crew: { ask: 'bound' } });
  addReply(conv, hail.id, { id: 'crew-ask-when', text: 'When do you sail?', to: when.id, crew: { ask: 'when' } });
  addReply(conv, hail.id, { id: 'crew-ask-news', text: 'Any news?', to: news.id, crew: { ask: 'news' } });
  for (const n of [bound, when, news]) back(n), bye(n);

  // orders (the skipper's to take; a hand sends you to him)
  if (!O.underway && V.phase !== 'muster' && V.phase !== 'boarding') {
    if (skipper) {
      const sail = line('crew-sailing', aboard ? 'Cast off, then! Out oars.' : 'Fair enough. Lads, douse it and back to the boat!');
      addReply(conv, hail.id, { id: 'crew-sail', text: aboard ? 'Cast off now: don’t wait on my account.' : 'Time you were going: the weather’s turning.', to: sail.id, crew: { order: 'sail' } });
      bye(sail, 'Leave them to it.');
      const stay = line('crew-staying', aboard ? 'Half a minute, no more.' : 'One more round then, and thank you kindly.');
      addReply(conv, hail.id, { id: 'crew-stay', text: aboard ? 'Wait for me a moment.' : `Stay a while: the next round’s on me (${CREW_TALK.round} gold).`, to: stay.id, crew: { order: 'stay', s: aboard ? 30 : CREW_TALK.stay }, set: aboard ? undefined : { add: { gold: -CREW_TALK.round } } });
      back(stay), bye(stay);
    } else {
      const ask = line('crew-askSkipper', `Not mine to say. Ask ${boss?.name ?? 'the skipper'}.`);
      addReply(conv, hail.id, { id: 'crew-orders', text: 'Can you sail now?', to: ask.id });
      back(ask), bye(ask);
    }
  }
  // trade
  if (!O.underway) {
    const sold = line('crew-sold', 'Biscuit, cheese and a bit of salt fish. Here.');
    addReply(conv, hail.id, { id: 'crew-buy', text: `Can you spare some provisions? (${CREW_TALK.provisions} gold)`, to: sold.id, give: 'provisions', set: { add: { gold: -CREW_TALK.provisions } }, crew: { trade: 'provisions' }, when: { not: { said: 'crew-buy' } } });
    back(sold), bye(sold);
  }
  // passage
  if (!O.underway && !V.party) {
    const booked = V.passenger && V.passenger.to === (V.stop + 1) % V.route.stops.length;
    if (booked) {
      const wait = line('crew-booked', `We'll wait for you. Climb in aft when we're all aboard.`);
      addReply(conv, hail.id, { id: 'crew-held', text: 'Still holding my place?', to: wait.id });
      back(wait), bye(wait);
    } else if (skipper) {
      const ok = line('crew-passage', `${CREW_TALK.fare} gold to ${nextName}. Climb in aft when we're all aboard; we'll not leave without you.`);
      addReply(conv, hail.id, { id: 'crew-join', text: `Take me with you to ${nextName}. (${CREW_TALK.fare} gold)`, to: ok.id, set: { add: { gold: -CREW_TALK.fare }, flags: { passage: true } }, crew: { join: 'passage' } });
      back(ok), bye(ok);
    }
  }
  bye(hail, aboard ? 'Fair winds.' : 'Enjoy your evening.');
  return conv;
}

/** Whether you sit in its boat (a seat of its float with you in it: player/boatRow.js BoatRow.me). */
export function passengerAboard(V) {
  return !!V.f?.seats?.some((s) => s.who?.player);
}

/**
 * A reply's crew order carried out (agent: the crewman talked to; crew: the reply's `crew`). What
 * it did as world events (pushed into w.events too), and noted on the voyage's log.
 */
export function applyCrewReply(sim, agent, crew) {
  const svc = svcOf(sim), w = sim?.world;
  if (!svc || !agent || !crew) return [];
  const V = svc.voyages.find((q) => q.id === agent.voyageCrew);
  if (!V) return [];
  const t = svc.t;
  const time = w?.time ?? 0;
  const out = [];
  const ev = (name, extra = {}) => out.push({ type: 'voyage', time, name, voyage: V.id, ...extra });
  const log = (what, extra = {}) => {
    V.log.push({ t: +t.toFixed(2), what, stop: V.route.stops[V.stop]?.name, by: 'you', ...extra });
  };
  if (crew.order === 'sail' || crew.order === 'board') {
    if (V.phase === 'landing' || V.phase === 'ashore') {
      if (V.phase === 'landing') V.phase = 'ashore';
      V.leaveAt = t;
      log('ordered', { order: crew.order });
      ev(`the ${V.name}'s crew make for their boat`, { order: crew.order });
    } else if (V.phase === 'aboard' || V.phase === 'moored') {
      V.until = t;
      log('ordered', { order: crew.order });
      ev(`the ${V.name} casts off`, { order: crew.order });
    }
  } else if (crew.order === 'stay') {
    const s = crew.s ?? CREW_TALK.stay;
    if (V.phase === 'landing' || V.phase === 'ashore') V.leaveAt = Math.max(V.leaveAt || t, t) + s;
    else if (V.phase === 'aboard' || V.phase === 'moored') V.until = Math.max(V.until, t) + s;
    else return [];
    log('ordered', { order: 'stay', s });
    ev(`the ${V.name}'s crew stay a while longer`, { order: 'stay' });
  } else if (crew.trade) {
    log('traded', { item: crew.trade });
    ev(`bought ${crew.trade} from the ${V.name}'s crew`, { trade: crew.trade });
  } else if (crew.join) {
    V.passenger = { to: (V.stop + 1) % V.route.stops.length, until: null, from: V.stop };
    log('passage', { to: V.route.stops[V.passenger.to]?.name });
    ev(`your passage on the ${V.name} to ${V.route.stops[V.passenger.to]?.name ?? 'the next stop'}`, { join: crew.join });
  } else if (crew.ask) {
    log('asked', { ask: crew.ask });
  }
  if (w && out.length) (w.events ??= []).push(...out);
  return out;
}

/**
 * The voyage's passenger at the 'aboard' phase (voyages.js): it holds at the stop till you are in
 * the boat (CREW_TALK.passage s at most); true while it holds.
 */
export function holdForPassenger(svc, V) {
  const P = V.passenger;
  if (!P || P.boarded) return false;
  if (passengerAboard(V)) {
    P.boarded = true;
    V.log.push({ t: +svc.t.toFixed(2), what: 'passengerAboard', stop: V.route.stops[V.stop]?.name });
    return false;
  }
  P.until ??= svc.t + CREW_TALK.passage;
  if (svc.t < P.until) return true;
  V.log.push({ t: +svc.t.toFixed(2), what: 'passengerMissed', stop: V.route.stops[V.stop]?.name });
  V.passenger = null;
  return false;
}
/** Arrived at a stop: the passenger landed there (its passage over). */
export function passengerArrived(svc, V) {
  const P = V.passenger;
  if (!P || V.stop !== P.to) return;
  if (P.boarded) {
    V.log.push({ t: +svc.t.toFixed(2), what: 'passengerLanded', stop: V.route.stops[V.stop]?.name });
    svc.sim?.world?.events?.push({ type: 'voyage', time: svc.sim.world.time ?? 0, name: `the ${V.name} lands you at ${V.route.stops[V.stop]?.name}`, voyage: V.id, landed: true });
  }
  V.passenger = null;
}
