/**
 * A page's stage from its file (FEAT-492, WP-PAGESCENES): the backdrop of public/library/stages/<id>.stage.json
 * (src/files/pageStages.js) put in a page's scene: its background, its fog, its planes and its blocks. No light of its
 * own (the labs' light is the editor's stage's, render/stage.js; the clouds page makes its sun from the file's).
 *
 *   stageColor(c)                  '#rrggbb' (sRGB, as a hex number was) or [r, g, b] (linear, as THREE.Color(r, g, b))
 *   stageBackdrop(scene, S, o)     S's background, fog, planes and blocks into scene → { planes: { name: mesh }, blocks: [mesh] }
 *     o.patch(material)            each material of a plane or the blocks marked cloudShadow (the clouds page's addCloudShadow)
 *
 * The planes and blocks are plain surfaces of a colour and a roughness, as the pages had them: a library material
 * (render/materials.js mat) carries the world's weather patch and would change their look (known limitations).
 */
import * as THREE from 'three';

export const stageColor = (c) => (Array.isArray(c) ? new THREE.Color(c[0], c[1], c[2]) : new THREE.Color(c));

/** A surface of a colour and a roughness (a plane's or the blocks'), patched when it takes the clouds' shadows. */
function surface(spec, patch) {
  const m = new THREE.MeshStandardMaterial({ color: stageColor(spec.color), roughness: spec.roughness ?? 1 });
  return spec.cloudShadow && patch ? patch(m) ?? m : m;
}

export function stageBackdrop(scene, S, { patch = null } = {}) {
  if (S.background != null) scene.background = stageColor(S.background);
  const F = S.fog;
  if (F) scene.fog = F.kind === 'exp2' ? new THREE.FogExp2(stageColor(F.color), F.density) : new THREE.Fog(stageColor(F.color), F.near, F.far);
  const planes = {};
  for (const P of S.planes ?? []) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(P.size, P.size), surface(P, patch));
    m.rotation.x = -Math.PI / 2;
    m.position.y = P.y ?? 0;
    if (P.receiveShadow) m.receiveShadow = true;
    m.name = P.name ?? '';
    scene.add(m);
    planes[m.name] = m;
  }
  const blocks = [];
  const B = S.blocks;
  if (B) {
    const mat = surface(B, patch);
    for (let k = 0; k < B.count; k++) {
      const a = k * B.turn, r = B.r0 + k * B.dr;
      const b = new THREE.Mesh(new THREE.BoxGeometry(B.size, B.height + (k % B.heightCycle) * B.heightStep, B.size), mat);
      b.position.set(Math.sin(a) * r, b.geometry.parameters.height / 2, Math.cos(a) * r);
      scene.add(b);
      blocks.push(b);
    }
  }
  return { planes, blocks };
}
