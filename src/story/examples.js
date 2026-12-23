/**
 * The Story mode's example storylines (FEAT-205: their files are the source, public/examples/stories/: each a story
 * file and its entry in the folder's index, read by files/exampleItems.js before this module's importers run; their
 * ids stable, so the Story's seeded copy and its example file are the same story). An empty library starts with them
 * (story/storyPage.js); one added since is offered once to a library that has stories of its own.
 *
 *   The castle gate (gateStory): the guard at the castle gate of the Fantasy world, who can be talked past, bribed or
 *     fought (fixed ids for its lines and replies, so its choices read plainly in the graph).
 *   Riots in the streets (riotStory): the Port city world's city, a riot breaking out on the avenue near you (the
 *     story's first choice starts it: its action `riot`, src/world/life/riot.js startRiot); a rioter, an officer of the
 *     riot police and a shopkeeper to talk to; its moments and endings on the riot's events (riotStarted, policeLine,
 *     arrest, shopLooted, riotDispersed); the flags the replies set (joinedRiot, helpedPolice, guardShop) the riot hears.
 *   Castaway on Wreck Point (wreckStory): a story of the Fantasy world that begins with the intro movie (a movie node:
 *     public/examples/scenes/intro/); the story waits till it ends or is skipped, then goes on: the beach, the wreck on
 *     the reef, the wreckage on the tideline, and the night on the islet, or the sea if you wade out too far.
 *
 *   exampleStories()   copies of them all, in the index's order
 *   gateStory(), riotStory(), wreckStory()   a copy of one (by its id: example-gate, example-riot, example-wreck)
 */
import { readExampleItems } from '../files/exampleItems.js';

const STORIES = (await readExampleItems('stories')).flatMap((e) => e.file?.stories ?? []);
const copy = (v) => JSON.parse(JSON.stringify(v));
/** A copy of an example story by its id, or null. */
export const exampleStory = (id) => copy(STORIES.find((s) => s.id === id) ?? null);
export const gateStory = () => exampleStory('example-gate');
export const riotStory = () => exampleStory('example-riot');
export const wreckStory = () => exampleStory('example-wreck');
/** The default library: the stories the Story mode starts with (story/storyPage.js), each by its name. */
export const exampleStories = () => copy(STORIES);
