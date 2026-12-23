import { serveScripts } from './scriptSandbox.js';

/**
 * The game scripts' worker (FEAT-152, logic/scriptSandbox.js): the scene's scripts run here, away from
 * the page, so one that never ends is stopped by the page (terminated) and the editor goes on.
 */
const handle = serveScripts((m) => self.postMessage(m));
self.onmessage = (e) => handle(e.data);
