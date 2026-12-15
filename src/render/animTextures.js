/**
 * Animated textures drawn in the page (objects/animTexture.js keeps their data): a movie (MP4, WebM, …)
 * as a three.js VideoTexture over a muted video element that plays on its own; an animated GIF decoded
 * frame by frame (ImageDecoder) onto a canvas texture, played by tickAnimatedTextures (the world's
 * props update and the Objects' stage loop call it each frame).
 *
 *   createAnimatedTexture(anim)   → handle { texture, kind, tick(dt), dispose() } (null: not in a browser)
 *   tickAnimatedTextures(dt)      each live handle's tick (the video's update; the GIF's next frame)
 *   rectangle(handle, repeat, offset)  the texture's tiling, as a region's tex keeps it
 */
import * as THREE from 'three';

const live = new Set();

/** A texture's tiling and offset (a region's tex: repeat [u, v], offset [u, v]). */
export function rectangle(texture, repeat, offset) {
  if (!texture) return texture;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (repeat) texture.repeat.set(repeat[0] ?? 1, repeat[1] ?? 1);
  if (offset) texture.offset.set(offset[0] ?? 0, offset[1] ?? 0);
  return texture;
}

/** A movie or a GIF as an animated texture; null without its bytes or a browser. */
export function createAnimatedTexture(anim) {
  if (!anim?.data || typeof document === 'undefined') return null;
  const h = anim.mime === 'image/gif' ? gifTexture(anim) : videoTexture(anim);
  if (!h) return null;
  live.add(h);
  const stop = h.dispose.bind(h);
  h.dispose = () => {
    live.delete(h);
    stop();
  };
  return h;
}

/** Each live animation's tick: dt seconds since the last frame. */
export function tickAnimatedTextures(dt = 0) {
  for (const h of live) h.tick?.(dt);
}

function videoTexture(anim) {
  const url = URL.createObjectURL(new Blob([anim.data], { type: anim.mime || 'video/mp4' }));
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.loop = anim.loop !== false;
  video.preload = 'auto';
  const speed = Math.max(0.05, Math.min(4, anim.speed ?? 1));
  try {
    video.playbackRate = speed;
  } catch {
    /* (set again when it can play) */
  }
  video.src = url;
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const play = () => {
    try {
      video.playbackRate = speed;
    } catch {
      /* (older browsers) */
    }
    const p = video.play?.();
    if (p?.catch) p.catch(() => {});
  };
  video.addEventListener('loadeddata', play);
  video.addEventListener('canplay', play);
  play();
  return {
    texture,
    kind: 'video',
    video,
    tick() {
      // (where requestVideoFrameCallback is missing, VideoTexture updates itself here)
      texture.update();
    },
    dispose() {
      try {
        video.pause();
      } catch {
        /* (already gone) */
      }
      video.removeAttribute('src');
      video.load?.();
      URL.revokeObjectURL(url);
      texture.dispose();
    },
  };
}

function gifTexture(anim) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const speed = Math.max(0.05, Math.min(4, anim.speed ?? 1));
  const loop = anim.loop !== false;
  let frames = null;
  let total = 1;
  let t = 0;
  let shown = -1;
  const h = {
    texture,
    kind: 'gif',
    tick(dt) {
      if (!frames?.length) return;
      t += dt * speed;
      if (t >= total) {
        if (!loop) {
          t = total;
          if (shown !== frames.length - 1) draw(frames.length - 1);
          return;
        }
        t %= total;
      }
      let acc = 0;
      for (let i = 0; i < frames.length; i++) {
        acc += frames[i].dur;
        if (t < acc) {
          if (i !== shown) draw(i);
          return;
        }
      }
    },
    closed: false,
    dispose() {
      h.closed = true;
      if (frames) for (const f of frames) f.image?.close?.();
      frames = null;
      texture.dispose();
    },
  };
  function draw(i) {
    const f = frames?.[i];
    if (!f) return;
    shown = i;
    try {
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(f.image, 0, 0, canvas.width, canvas.height);
    } catch {
      /* (a frame closed meanwhile) */
    }
    texture.needsUpdate = true;
  }
  const blob = new Blob([anim.data], { type: 'image/gif' });
  if (typeof ImageDecoder !== 'undefined') {
    (async () => {
      const dec = new ImageDecoder({ data: anim.data, type: 'image/gif' });
      try {
        await dec.tracks.ready;
        const n = Math.min(600, dec.tracks.selectedTrack?.frameCount ?? 1);
        const list = [];
        let cw = 0, ch = 0;
        for (let i = 0; i < n; i++) {
          const { image } = await dec.decode({ frameIndex: i });
          if (!cw) {
            cw = image.displayWidth || image.codedWidth || 2;
            ch = image.displayHeight || image.codedHeight || 2;
            canvas.width = cw;
            canvas.height = ch;
          }
          list.push({ image, dur: Math.max(0.02, (image.duration ?? 100000) / 1e6) });
        }
        if (!h.closed) {
          frames = list;
          total = list.reduce((s, f) => s + f.dur, 0) || 1;
          draw(0);
        } else for (const f of list) f.image?.close?.();
      } catch {
        /* (not decodable: stays as it is) */
      } finally {
        try {
          dec.close();
        } catch {
          /* (closed) */
        }
      }
    })();
  } else {
    // (no ImageDecoder: its first frame, still)
    createImageBitmap(blob)
      .then((bmp) => {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        g.drawImage(bmp, 0, 0);
        texture.needsUpdate = true;
      })
      .catch(() => {});
  }
  return h;
}
