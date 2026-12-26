/**
 * The shader programs a scene asks for, counted without a GPU (WP-RIGLOAD, FEAT-372): three makes one program for each
 * material kind and its own key (customProgramCacheKey, the patches: render/shaderPatch.js) and each way it is drawn
 * that changes the shader: skinned or not, instanced, batched, morph targets, vertex colours (and their alpha), the
 * extra uv sets, tangents, which side, transparency, the physical lobes it has on (sheen, clearcoat, iridescence,
 * transmission: three compiles them in only when above 0). The lights, fog and environment are the scene's, the same
 * for all its materials. Close enough to three's own key to count variants and to catch one coming back (the figure's
 * program twice, skinned for his body and unskinned for what hangs on a bone: test/rigPrograms.test.js).
 *
 *   programKey(object, material) → string
 *   programVariants(root, { visibleOnly = true }) → Map(key → { type, name, objects: [names], physical })
 */
export function programKey(o, m) {
  const a = o.geometry?.attributes ?? {};
  const custom = typeof m.customProgramCacheKey === 'function' ? String(m.customProgramCacheKey()) : '';
  const morph = o.morphTargetInfluences && o.geometry?.morphAttributes ? Object.keys(o.geometry.morphAttributes).join('+') : '';
  const lobes = ['sheen', 'clearcoat', 'iridescence', 'transmission', 'dispersion', 'anisotropy'].filter((k) => m[k] > 0).join('+');
  return [
    m.type,
    m.isShaderMaterial ? m.name || m.uuid : '',
    custom,
    o.isSkinnedMesh ? 'skin' : '',
    o.isInstancedMesh ? 'inst' : '',
    o.isBatchedMesh ? 'batch' : '',
    o.isPoints ? 'pts' : o.isLine ? 'line' : o.isSprite ? 'sprite' : '',
    morph,
    m.vertexColors ? 'vc' + (a.color?.itemSize === 4 ? 'a' : '') : '',
    a.uv1 ? 'uv1' : '',
    a.uv2 ? 'uv2' : '',
    a.uv3 ? 'uv3' : '',
    a.tangent && m.normalMap ? 'tan' : '',
    m.side ?? 0,
    m.transparent ? 'tr' : '',
    m.alphaTest > 0 ? 'at' : '',
    m.map ? 'map' : '',
    m.normalMap ? 'nmap' : '',
    lobes,
  ].join('|');
}

export function programVariants(root, { visibleOnly = true } = {}) {
  const out = new Map();
  const visit = (o) => {
    if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite) || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || m.visible === false) continue;
      const k = programKey(o, m);
      let e = out.get(k);
      if (!e) out.set(k, (e = { type: m.type, name: m.name ?? '', objects: [], physical: !!m.isMeshPhysicalMaterial }));
      e.objects.push(o.name || o.type);
    }
  };
  if (visibleOnly) root.traverseVisible(visit);
  else root.traverse(visit);
  return out;
}
