import RULES from '../files/rules/isleFrames.json' with { type: 'json' };

/**
 * The textures of what is made ahead uploaded before it is first drawn (WP-ISLEFRAMES, ENG-122): three uploads a texture
 * the first time a material that reads it is drawn, in that frame, on the page's thread (texImage2D, and its mipmaps
 * made); an area walked into drew its props', trees', boats' and people's maps for the first time in the frames after
 * the crossing. Here they go up while you walk to the border (render/view.js prepareWorld), at most
 * src/files/rules/isleFrames.json textures.perCall a call, each through renderer.initTexture (what three does at a
 * first draw, done now).
 *
 *   uploadAhead(renderer, object, perCall) → whether every texture under it is up (call again on the next frame if not)
 *   texturesOf(object) → the textures its materials read (maps of every slot, a ShaderMaterial's sampler uniforms)
 */
const UP = new WeakSet();

export function texturesOf(object) {
  const out = new Set();
  const take = (v) => {
    if (v?.isTexture && !v.isRenderTargetTexture && !v.isFramebufferTexture && !v.isVideoTexture) out.add(v);
  };
  const ofMaterial = (m) => {
    if (!m) return;
    for (const k in m) if (k !== 'userData') take(m[k]);
    for (const u of Object.values(m.uniforms ?? {})) {
      take(u?.value);
      if (Array.isArray(u?.value)) u.value.forEach(take);
    }
  };
  object?.traverse?.((o) => {
    if (Array.isArray(o.material)) o.material.forEach(ofMaterial);
    else ofMaterial(o.material);
  });
  return [...out];
}

export function uploadAhead(renderer, object, perCall = RULES.textures.perCall) {
  if (!renderer?.initTexture || !object) return true;
  let n = 0;
  for (const t of texturesOf(object)) {
    // (one not there yet (a file still coming: no image) waits for its first draw; one up already is left)
    if (UP.has(t) || (t.isTexture && !t.isDataTexture && !t.isCompressedTexture && !t.isCubeTexture && !t.image)) continue;
    if (n >= perCall) return false;
    try {
      renderer.initTexture(t);
    } catch {
      // (uploaded at its first draw, then)
    }
    UP.add(t);
    n++;
  }
  return true;
}
