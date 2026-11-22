import * as THREE from 'three';

/**
 * Shader programs compiled in the background (KHR_parallel_shader_compile) instead of when first
 * drawn. three compiles a program the first time something is drawn with it and then waits for it
 * at once (its uniforms are looked up straight after): on D3D (ANGLE) a large program took seconds,
 * the page frozen meanwhile, and a scene coming in froze it for as long as all its programs took.
 *
 * installAsyncCompile(renderer) wraps renderer.renderBufferDirect: something about to be drawn
 * with a material it has not been drawn with before (as this kind of object: plain, instanced,
 * skinned, batched; to the screen or to a target) is not drawn this frame; it is queued, and after
 * the frame (flush) the queue is compiled with renderer.compile (which only starts the compiles)
 * and then waited on, polling the programs' completion, while the frames go on. Once its program is
 * ready it is drawn as usual. What would compile in a moment shows a frame or two late; what takes
 * seconds no longer stops the page. Meanwhile an opaque mesh is drawn with a plain stand-in
 * material (a small program, its colour the material's), so nothing is missing while it compiles
 * (a large program took a minute on the loaded machine: the ground was black till then).
 * Without the extension it does nothing (the compile would block anyway). The shadow pass (no
 * scene) is left alone: its depth programs are small.
 *
 *   const ac = installAsyncCompile(renderer);  ...each frame after drawing: ac.flush(scene, camera)
 *   ac.stats  { skipped, compiled, pending }
 */
const WHITE = new THREE.Color(1, 1, 1);

export function installAsyncCompile(renderer) {
  const gl = renderer.getContext();
  const on = !!renderer.extensions?.has?.('KHR_parallel_shader_compile') || !!gl?.getExtension?.('KHR_parallel_shader_compile');
  // (slowest: the longest waits, ms, by material: where a scene's compile time goes)
  const stats = { on, skipped: 0, compiled: 0, pending: 0, slowest: [] };
  if (!on) return { stats, flush() {}, uninstall() {} };
  const seen = new WeakMap(); // material -> Set of kinds drawn (ready)
  const waiting = new WeakMap(); // material -> Set of kinds queued or compiling
  // (target|scene) -> { scene, target, camera, items: [[object, material]] }: a list, not a map by
  // object: one object drawn with several materials (groups) had all but its last left waiting for good
  let queue = new Map();
  const inflight = []; // { material, kind, at }
  // (what else picks the program: the geometry's attributes (a colour with alpha, tangents, more uvs))
  const geoOf = (a) => (a ? `${a.color?.itemSize === 4 ? 'c' : ''}${a.tangent ? 't' : ''}${a.uv1 ? '1' : ''}${a.uv2 ? '2' : ''}${a.uv3 ? '3' : ''}` : '');
  const kindOf = (object, target) => geoOf(object.geometry?.attributes) + `${object.isInstancedMesh ? 'i' : ''}${object.isSkinnedMesh ? 's' : ''}${object.isBatchedMesh ? 'b' : ''}${object.morphTargetInfluences ? 'm' : ''}${object.isPoints ? 'p' : object.isLine ? 'l' : ''}${target ? 'T' : ''}`;
  const has = (map, m, k) => map.get(m)?.has(k);
  const add = (map, m, k) => {
    let s = map.get(m);
    if (!s) map.set(m, (s = new Set()));
    s.add(k);
  };
  // the stand-ins: plain Lambert, with or without vertex colours (shared: two small programs a kind)
  const stand = [false, true].map((vc) => new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: vc }));
  const standFor = (m, object) => {
    if (!object.isMesh || m.transparent || m.visible === false || m.colorWrite === false || m.isShaderMaterial) return null;
    const s = stand[m.vertexColors ? 1 : 0];
    s.color.copy(m.color ?? WHITE).multiplyScalar(m.userData?.pbr ? 0.55 : 1);
    s.side = m.side;
    return s;
  };
  const orig = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (scene && scene.isScene && material && !material.isRawShaderMaterial) {
      const target = renderer.getRenderTarget();
      const kind = kindOf(object, target);
      if (!has(seen, material, kind)) {
        // (once per material and kind: one already compiled is ready at the next flush, a frame late)
        stats.skipped++;
        if (!has(waiting, material, kind)) {
          add(waiting, material, kind);
          const key = (target?.uuid ?? 'screen') + '|' + scene.uuid;
          let q = queue.get(key);
          if (!q) queue.set(key, (q = { scene, target, camera, items: [] }));
          q.items.push([object, material]);
        }
        const s = standFor(material, object);
        if (s) return orig.call(this, camera, scene, geometry, s, object, group);
        return;
      }
    }
    return orig.call(this, camera, scene, geometry, material, object, group);
  };

  function flush() {
    // the compiles under way: drawn from the frame their program is ready (or after 2 min regardless)
    const now = performance.now();
    for (let i = inflight.length - 1; i >= 0; i--) {
      const f = inflight[i];
      let ready = true;
      try {
        const prog = renderer.properties.get(f.material)?.currentProgram;
        ready = !prog || prog.isReady() || now - f.at > 120000;
      } catch {
        ready = true;
      }
      if (ready) {
        add(seen, f.material, f.kind);
        waiting.get(f.material)?.delete(f.kind);
        inflight.splice(i, 1);
        stats.compiled++;
        const ms = Math.round(now - f.at);
        if (ms > 500) {
          stats.slowest.push([f.material.name || f.material.type, f.kind, ms]);
          stats.slowest.sort((x, y) => y[2] - x[2]);
          stats.slowest.length = Math.min(stats.slowest.length, 8);
        }
      }
    }
    if (queue.size) {
      const was = renderer.getRenderTarget();
      for (const q of queue.values()) {
        const objs = [...new Set(q.items.map((it) => it[0]))];
        // (renderer.compile walks what it is given: these objects only, with the scene's lights)
        const only = { isScene: false, traverseVisible() {}, traverse: (cb) => objs.forEach((o) => cb(o)) };
        try {
          renderer.setRenderTarget(q.target ?? null);
          renderer.compile(only, q.camera, q.scene);
        } catch {
          // (drawn as usual then: compiled when drawn)
        }
        for (const [o, m] of q.items) inflight.push({ material: m, kind: kindOf(o, q.target), at: now });
      }
      renderer.setRenderTarget(was);
      queue = new Map();
    }
    stats.pending = inflight.length;
  }

  return {
    stats,
    flush,
    uninstall() {
      renderer.renderBufferDirect = orig;
    },
  };
}
