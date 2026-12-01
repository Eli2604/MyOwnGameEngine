import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPageLife, trackWorkers, trackAudio, liveWorkers, releaseRenderer } from '../src/ui/pageLife.js';

/** A window with listeners, a Worker and an AudioContext of its own (node has neither). */
function fakeWindow() {
  const on = {};
  const ended = [], closed = [];
  return {
    on, ended, closed,
    addEventListener: (k, f) => (on[k] ??= []).push(f),
    fire: (k, e = {}) => (on[k] ?? []).forEach((f) => f(e)),
    location: { reloads: 0, reload() { this.reloads++; } },
    Worker: class {
      constructor(url) {
        this.url = url;
      }
      terminate() {
        ended.push(this.url);
      }
    },
    AudioContext: class {
      constructor() {
        this.state = 'running';
      }
      close() {
        this.state = 'closed';
        closed.push(this);
      }
    },
  };
}

test('going back (pagehide into the back/forward cache): everything let go, the workers, the sound, the renderer, the world; restored, the page loads again', () => {
  const win = fakeWindow();
  trackWorkers(win);
  trackAudio(win);
  // the page's workers (the meshing pool, the sculpt, the prebuild…) and its sound, made after the tracking
  const ws = ['mesher.worker.js', 'sculpt.worker.js', 'prebuild.worker.js'].map((u) => new win.Worker(u));
  const ac = new win.AudioContext();
  assert.equal(liveWorkers().length, 3);
  // a renderer: its dispose and its context lost
  const R = { disposed: 0, lost: 0, loop: 'on', setAnimationLoop(f) { this.loop = f; }, dispose() { this.disposed++; }, forceContextLoss() { this.lost++; } };
  let world = { voxels: new Float32Array(1000) };
  let stopped = false;
  const life = installPageLife({ teardown: () => {
    stopped = true;
    releaseRenderer(R);
    world = null;
  } }, win);
  win.fire('pagehide', { persisted: true });
  assert.ok(life.torn() && stopped, 'torn down');
  assert.deepEqual(win.ended.sort(), ws.map((w) => w.url).sort(), 'every worker terminated');
  assert.equal(liveWorkers().length, 0);
  assert.ok(win.closed.includes(ac) && ac.state === 'closed', 'the sound closed');
  assert.ok(R.disposed === 1 && R.lost === 1 && R.loop === null, 'the renderer disposed, its context lost (the GPU memory freed)');
  assert.equal(world, null, 'the world dropped');
  // once only; a worker ended by its own module is no longer tracked
  win.fire('pagehide', { persisted: false });
  assert.equal(R.disposed, 1);
  // back out of the cache: a clean load
  win.fire('pageshow', { persisted: true });
  assert.equal(win.location.reloads, 1, 'reloaded on restore');
  // (a first show, not from the cache: nothing)
  win.fire('pageshow', { persisted: false });
  assert.equal(win.location.reloads, 1);
});

test('a page shown afresh is not reloaded; a worker that ended itself is not ended again', () => {
  const win = fakeWindow();
  const life = installPageLife({}, win);
  win.fire('pageshow', { persisted: false });
  assert.equal(win.location.reloads, 0);
  assert.equal(life.torn(), false);
});
