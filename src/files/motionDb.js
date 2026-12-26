// The human's motion database (FEAT-340): built by node scripts/motionDb.mjs from src/files/rules/motionMatching.json
// and our own clips (operator/motionDb.js). Loaded on its own (operator/motionMatch.js motionDb: import() of this
// module) when matching first runs, so a page that never matches never fetches it.
import DB from './motionDb.json' with { type: 'json' };

export default DB;
