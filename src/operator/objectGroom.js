/**
 * An object's hair groom drawn (FEAT-212): the shells and cards that objects/hairGroom.js makes
 * from the object's hair piece, as three.js meshes in the object's own frame. Used by the
 * Objects stage (objects/stage.js) and by the world's imported models (render/importedModels.js).
 *
 * The shells are one instanced draw (6 layers from the skin to the tip: each layer along
 * aHairDir by aHairA.x); the cards are ribbons along the locks (aSide across, aCard along).
 * Colour: the groom's root to tip, the paint and the pattern already in aRoot/aTip.
 */
import * as THREE from 'three';
import { patchShader } from '../render/shaderPatch.js';
import { shellArrays, cardArrays } from '../objects/hairGroom.js';

const SHELLS = 6;

function geometryOf(r, instanced) {
  if (!r) return null;
  const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  for (const [k, [a, w, n]] of Object.entries(r.attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, w, n));
  g.setIndex(new THREE.BufferAttribute(r.index, 1));
  Object.assign(g.userData, r.userData);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 0.3;
  if (instanced) g.instanceCount = SHELLS;
  return g;
}

function shellMaterial() {
  const U = { uShells: { value: SHELLS } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0 });
  m.userData.groom = U;
  patchShader(m, 'objectGroom:shells', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uShells;
attribute vec4 aHairA;
attribute vec4 aHairDir;
attribute vec3 aRoot;
attribute vec3 aTip;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
varying vec4 vHA;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float ogS = (float(gl_InstanceID) + 1.0) / max(1.0, uShells);
vec3 ogDir = normalize(aHairDir.xyz + normal * 0.05 + 1e-5);
transformed += ogDir * ogS * aHairA.x + normal * 0.0002;
vHA = aHairA;
vOut = ogS;
vRoot = aRoot;
vTip = aTip;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
float ogHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
varying vec4 vHA;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 ogQ = floor(gl_FragCoord.xy);
  float ogR = ogHash(ogQ);
  float ogLen = 0.45 + 0.55 * ogHash(ogQ + 5.3);
  if (ogR > vHA.y || vOut > ogLen) discard;
  vec3 ogC = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vOut / ogLen));
  ogC *= 0.62 + 0.38 * vOut;
  diffuseColor.rgb = ogC;
}`,
      );
  });
  return m;
}

function cardMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  patchShader(m, 'objectGroom:cards', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aSide;
attribute vec4 aCard;
attribute vec3 aRoot;
attribute vec3 aTip;
varying vec2 vCard;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed += aSide * (aCard.y - 0.5);
vCard = vec2(aCard.y, aCard.x);
vOut = aCard.x;
vRoot = aRoot;
vTip = aTip;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
float ogHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
varying vec2 vCard;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float ogU = vCard.x * 12.0;
  float ogK = floor(ogU);
  float ogFx = fract(ogU) - 0.5;
  float ogLen = 0.7 + 0.3 * ogHash(vec2(ogK, 2.3));
  if (vCard.y > ogLen || abs(ogFx) > 0.42 * (1.0 - 0.6 * vCard.y / ogLen)) discard;
  vec3 ogC = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vCard.y));
  ogC *= 0.7 + 0.3 * vCard.y;
  diffuseColor.rgb = ogC;
}`,
      );
  });
  return m;
}

/**
 * The object's groom drawn: a Group with its shells (instanced) and its cards where the hair is
 * long. G: resolveObjectGroom's result; hf: objectHairFaces's result. null when nothing grows.
 */
export function buildObjectGroom(mesh, G, hf) {
  const shells = geometryOf(shellArrays(mesh, G, hf), true);
  const cards = geometryOf(cardArrays(mesh, G, hf), false);
  if (!shells && !cards) return null;
  const group = new THREE.Group();
  group.name = 'objectGroom';
  if (shells) {
    const m = new THREE.Mesh(shells, shellMaterial());
    m.name = 'groomShells';
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
  }
  if (cards) {
    const m = new THREE.Mesh(cards, cardMaterial());
    m.name = 'groomCards';
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** Taken off the stage or the model: its geometries and materials freed. */
export function disposeObjectGroom(group) {
  if (!group) return;
  group.traverse((o) => {
    o.geometry?.dispose?.();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose?.();
    }
  });
  group.removeFromParent?.();
}
