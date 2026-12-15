/**
 * The page recorded to a movie (PLAN3 FR: the assistant's `record` tool, editor/assistantStudio.js): the view's canvas
 * (the world's, or the Rig's stage: whichever is shown) drawn each frame into a frame of the movie's size, with a title
 * over it when one is set, encoded with WebCodecs (VP8, or VP9 when asked: codec 'vp9') and written as WebM (cinema/webmWriter.js).
 *
 * **On a fixed clock** (`fixed: true`, the default): while it records, the page's time is the movie's: every frame the
 * page draws is one frame of the movie (1/fps s later than the one before), whatever it took to draw: the world's
 * step, the clips, the cameras, the film's script all see that time (performance.now and requestAnimationFrame's
 * timestamp are the movie's clock), so a slow machine (headless Chrome, software encoding) makes a smooth movie, only
 * slower to make. When the encoder falls behind, the clock waits for it (no frame dropped). Without WebCodecs: the
 * browser's MediaRecorder on the frame canvas, in real time (a slow machine's movie then plays as it ran).
 *
 *   const R = await startRecording({ source: () => canvas, width: 1280, height: 720, fps: 30, bitrate: 4e6 });
 *   R.title({ text: 'The team', sub: 'search and rescue', until: 4 })   (s of the movie)
 *   const { bytes, seconds, frames, mime } = await R.stop();
 *
 * **A time-lapse** (`speed`, FEAT-1's build film): each recorded frame still lasts 1/fps s of the movie,
 * but the page's clock goes `speed` times as fast (4: four seconds of work in one second of the movie).
 * Set it at the start of a shot and change it for the next (`R.setSpeed`), a cut between them. Only on
 * the fixed clock: a real-time recording plays as it ran.
 */
import { WebmWriter } from './webmWriter.js';

let active = null;
export const recording = () => active;

/** Draw the source into the frame: its middle cut to the frame's shape (no bars), then the title over it. */
function compose(g, src, W, H, T, t) {
  const sw = src.width || W, sh = src.height || H;
  const k = Math.max(W / sw, H / sh);
  const cw = W / k, ch = H / k;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  try {
    g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
  } catch {
    /* (a canvas lost a frame: black) */
  }
  if (T && t >= T.from && t < T.until) {
    const fade = Math.min(1, (t - T.from) / 0.6, (T.until - t) / 0.6);
    g.save();
    g.globalAlpha = Math.max(0, fade);
    const big = Math.round(H * (T.size ?? 0.075));
    const y = T.at === 'middle' ? H * 0.46 : H * 0.83;
    if (T.shade !== false) {
      const gr = g.createLinearGradient(0, y - big * 1.6, 0, y + big * 1.4);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, y - big * 1.6, W, big * 3);
    }
    g.textAlign = 'center';
    g.fillStyle = '#f4efe6';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = big * 0.25;
    g.font = `600 ${big}px Georgia, 'Times New Roman', serif`;
    g.fillText(T.text ?? '', W / 2, y);
    if (T.sub) {
      g.font = `${Math.round(big * 0.42)}px 'Segoe UI', Arial, sans-serif`;
      g.fillStyle = '#d9d2c4';
      g.fillText(T.sub, W / 2, y + big * 0.75);
    }
    g.restore();
  }
}

async function encoderConfig(width, height, fps, bitrate, prefer = 'vp8') {
  if (typeof VideoEncoder === 'undefined') return null;
  // (VP8 first: two to three times as fast to encode in software as VP9, which a slow machine's movie waits on)
  const C = [['vp8', 'V_VP8'], ['vp09.00.10.08', 'V_VP9']];
  if (prefer === 'vp9') C.reverse();
  for (const [codec, id] of C) {
    const cfg = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' };
    try {
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { cfg, id };
    } catch {
      /* (the next) */
    }
  }
  return null;
}

/**
 * Start recording. o: { source: () => canvas, width, height, fps (30), bitrate (bits/s), fixed (true: the movie's
 * clock), speed (1: the page's time as the movie's; 4: a 4× time-lapse; 0.1 … 64), keyEvery (s, 2) }. → the
 * recording's handle (one at a time: a second start stops the first's clock).
 */
export async function startRecording(o = {}) {
  if (active) throw new Error('Already recording: stop it first.');
  const W = Math.max(64, Math.round((o.width ?? 1280) / 2) * 2), H = Math.max(64, Math.round((o.height ?? 720) / 2) * 2);
  const fps = Math.max(1, Math.min(60, o.fps ?? 30)), bitrate = Math.max(2e5, Math.min(4e7, o.bitrate ?? 4e6));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const R = { width: W, height: H, fps, bitrate, frames: 0, t: 0, startedAt: Date.now(), titleNow: null, error: null, mode: null };
  const cfg = await encoderConfig(W, H, fps, bitrate, o.codec);
  const keyEvery = Math.max(1, Math.round((o.keyEvery ?? 2) * fps));
  /** How fast the page's time goes against the movie's (a time-lapse): 1 is as it runs. */
  R.speed = Math.max(0.1, Math.min(64, Number(o.speed) > 0 ? Number(o.speed) : 1));
  /** Set the time-lapse speed (the next frame on): a shot of its own, after a cut. */
  R.setSpeed = (v) => (R.speed = Math.max(0.1, Math.min(64, Number(v) > 0 ? Number(v) : 1)));
  const realRaf = window.requestAnimationFrame.bind(window);
  const realCancel = window.cancelAnimationFrame.bind(window);
  const realNow = performance.now.bind(performance);
  let restore = () => {};
  if (cfg) {
    R.mode = `webcodecs ${cfg.cfg.codec}${o.fixed === false ? '' : ', fixed clock'}${o.fixed !== false && R.speed !== 1 ? `, ${R.speed}× time-lapse` : ''}`;
    const writer = new WebmWriter({ width: W, height: H, codec: cfg.id, fps });
    const enc = new VideoEncoder({ output: (chunk) => {
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      writer.add(b, chunk.timestamp, chunk.type === 'key');
    }, error: (e) => (R.error = String(e?.message ?? e)) });
    enc.configure(cfg.cfg);
    R.writer = writer;
    R.enc = enc;
    const grab = () => {
      compose(g, o.source?.(), W, H, R.titleNow, R.t);
      const f = new VideoFrame(canvas, { timestamp: Math.round((R.frames * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: R.frames % keyEvery === 0 });
      f.close();
      R.frames++;
      R.t = R.frames / fps;
    };
    if (o.fixed === false) {
      const loop = () => {
        if (active !== R) return;
        grab();
        R.raf = realRaf(loop);
      };
      R.raf = realRaf(loop);
    } else {
      // the page's clock is the movie's: every animation frame advances it by 1/fps s
      const t0 = realNow();
      let clock = t0, queue = [], seq = 0;
      const ids = new Map();
      window.requestAnimationFrame = (cb) => {
        const id = ++seq;
        queue.push([id, cb]);
        return id;
      };
      window.cancelAnimationFrame = (id) => {
        queue = queue.filter((q) => q[0] !== id);
        void ids;
      };
      performance.now = () => clock;
      const tick = () => {
        if (active !== R) return;
        // (the encoder behind: the clock waits for it)
        if (enc.encodeQueueSize > 3 && !R.paused) return void (R.raf = realRaf(tick));
        // (paused: the page runs on as the real clock goes, nothing recorded: a cut while the next shot is set up)
        const now = realNow();
        clock += R.paused ? Math.min(100, Math.max(0, now - (R.lastReal ?? now))) : (1000 / fps) * R.speed;
        R.lastReal = now;
        const q = queue;
        queue = [];
        for (const [, cb] of q) {
          try {
            cb(clock);
          } catch (e) {
            console.warn('recorder: a frame', e);
          }
        }
        if (!R.paused) grab();
        R.raf = realRaf(tick);
      };
      R.raf = realRaf(tick);
      restore = () => {
        window.requestAnimationFrame = realRaf;
        window.cancelAnimationFrame = realCancel;
        // (the movie's clock ahead of the real one, on a fast machine: kept ahead by as much, so no frame's time goes back)
        const ahead = clock - realNow();
        performance.now = ahead > 0 ? () => realNow() + ahead : realNow;
        // (the page's loops waiting in the queue go on, on the real clock)
        for (const [, cb] of queue) realRaf(cb);
        queue = [];
      };
    }
    R.stop = async () => {
      active = null;
      realCancel(R.raf);
      restore();
      await enc.flush();
      enc.close();
      const bytes = writer.finish();
      return { bytes, mime: 'video/webm', seconds: +(writer.duration / 1000).toFixed(2), frames: R.frames, mode: R.mode, error: R.error };
    };
  } else {
    // (no WebCodecs: MediaRecorder on the frame canvas, in real time)
    R.mode = `mediarecorder (real time${R.speed !== 1 ? `, ${R.speed}× not applied` : ''})`;
    const stream = canvas.captureStream(fps);
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? 'video/webm';
    const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
    const parts = [];
    mr.ondataavailable = (e) => e.data?.size && parts.push(e.data);
    mr.start(1000);
    const t0 = realNow();
    let pausedFor = 0, pausedAt = 0;
    R.pause = (on) => {
      if (on && !R.paused) (pausedAt = realNow()), mr.pause();
      if (!on && R.paused) (pausedFor += realNow() - pausedAt), mr.resume();
      R.paused = !!on;
    };
    const loop = () => {
      if (active !== R) return;
      if (R.paused) return void (R.raf = realRaf(loop));
      R.t = (realNow() - t0 - pausedFor) / 1000;
      compose(g, o.source?.(), W, H, R.titleNow, R.t);
      R.frames++;
      R.raf = realRaf(loop);
    };
    R.raf = realRaf(loop);
    R.stop = async () => {
      active = null;
      realCancel(R.raf);
      await new Promise((r) => ((mr.onstop = r), mr.stop()));
      const bytes = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer());
      return { bytes, mime: 'video/webm', seconds: +R.t.toFixed(2), frames: R.frames, mode: R.mode, error: R.error };
    };
  }
  /** Paused (true) or going on (false): a cut (the fixed clock: the page on the real clock meanwhile). */
  R.pause ??= (on) => (R.paused = !!on);
  /** A title over the movie from now (or `from`, s of the movie) to `until` (or for `dur` s): { text, sub, at: 'lower' | 'middle', size }. */
  R.title = (T) => {
    if (!T || !T.text) return void (R.titleNow = null);
    const from = T.from ?? R.t;
    R.titleNow = { ...T, from, until: T.until ?? from + (T.dur ?? 4) };
  };
  active = R;
  return R;
}
