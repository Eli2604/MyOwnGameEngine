/**
 * Meshes drawn empty till their library file is in (FEAT-200: render/frigate.js fitParts, render/rowBoatMesh.js
 * boatFittings). Never culled meanwhile, so their materials' programs compile with the rest of the scene
 * (render/asyncCompile.js counts a program in when it is drawn; an empty mesh culled by its empty bounds is never
 * drawn, and its programs then compiled when its shape came in, after the scene had said it was ready: its
 * readiness went back, render/sceneReady.js). Once their shapes are in they are culled by their bounds again.
 *
 *   waitingForFile(root)   every empty mesh under root: not culled, marked
 *   unwaiting(root)        those given their shapes: culled again by their bounds (render/culling.js measures an instanced one's anew: its geometry changed)
 */
export function waitingForFile(root) {
  root.traverse((o) => {
    if (o.isMesh && !o.geometry?.attributes.position?.count) {
      o.frustumCulled = false;
      o.userData.waitsFile = true;
    }
  });
}

export function unwaiting(root) {
  root.traverse((o) => {
    if (!o.userData?.waitsFile || !o.geometry.attributes.position.count) return;
    o.frustumCulled = true;
    delete o.userData.waitsFile;
    o.geometry.computeBoundingSphere();
  });
}

/**
 * Something drawn now and then (spray, bubbles, a torpedo's track: empty or culled most of the time) drawn once,
 * empty or not, the first frame it is in the scene: not culled till then, so its program compiles with the scene's,
 * not at its first use after the scene said it was ready. Then culled as before (its culling.js sphere kept).
 */
export function drawnFirstFrame(o) {
  if (!o.frustumCulled) return o;
  const was = o.onBeforeRender;
  o.frustumCulled = false;
  // (marked: the culler's skipEmpty leaves it in though it is empty, render/culling.js)
  o.userData.firstFrame = true;
  o.onBeforeRender = function (...a) {
    o.frustumCulled = true;
    delete o.userData.firstFrame;
    o.onBeforeRender = was;
    return was.apply(this, a);
  };
  return o;
}
