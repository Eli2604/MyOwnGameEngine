// WP-DARKWALLS2 (round 265): the harbour's terminal (worldSurface, its voxel walls) drew black at quality=high with GTAO's
// bent normals (aoBent) and the specular occlusion (specOcc) both on, lit with either off (the lead's bench; SSR and the
// probe lookup ruled out). The cause: the bent-normal specular occlusion (render/specularOcclusion.js conesSO, the GLSL
// soCones on GTAO's blend and the SSR) narrows the visibility cone alike on every side of the bent normal (cos =
// sqrt(1 - ao)); at a grazing view (a wall seen from above, its reflection near the horizon) any ao under 1 left the
// reflection's cone outside it: an open wall with GTAO's ao 0.85 to 0.95 kept 0 to 0.2 of its reflection, and on a metal
// (all of its light specular: the blend's factor the so alone) the wall went black. Now the cones' occlusion is never under
// 1 - specFloor x (1 - ao) (src/files/rules/volumetricFog.json bent.specFloor). These tests are a JS twin of the blend
// (SO_BLEND_FRAG), not a render.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BENT_RULES, SO_GLSL, SO_BLEND_FRAG, bentDiffuse, bentSpecFloor, capsIntersection, conesSO, lagardeSO, specShare,
} from '../src/render/specularOcclusion.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const mix = (a, b, t) => a + (b - a) * t;
const UP = [0, 1, 0];

/** The blend's factor (SO_BLEND_FRAG's main, with the bent normals and the specular occlusion on), in world space. */
function blend({ ao, B, N, V, rough, metal, intensity = 0.85, so = 1, bent = 1 }) {
  const fd = mix(1, mix(ao, bentDiffuse(ao, dot(B, UP), dot(N, UP)), bent), intensity);
  const NdotV = Math.max(0, Math.min(1, dot(N, V)));
  const R = V.map((v, i) => -v + 2 * dot(N, V) * N[i]);
  let s = lagardeSO(NdotV, fd, rough);
  s = mix(s, conesSO(dot(B, R), dot(N, R), fd, rough), bent);
  return { o: mix(fd, s, specShare(NdotV, rough, metal) * so), fd, s };
}

/** The cones as they were before WP-DARKWALLS2 (no floor): to show the cause. */
function conesRaw(cosBR, cosNR, ao, rough) {
  const a = rough * rough;
  const cosAv = Math.sqrt(1 - Math.min(1, Math.max(0, ao)));
  const cosAs = Math.pow(2, -3.321928 * a * a);
  const open = capsIntersection(0, cosAs, cosNR);
  const so = open > 1e-4 ? Math.min(1, Math.max(0, capsIntersection(cosAv, cosAs, cosBR) / open)) : 1;
  const t = Math.min(1, Math.max(0, (a - 0.01) / 0.08));
  return 1 + (so - 1) * t * t * (3 - 2 * t);
}

// the terminal's outer wall facing +z, seen from high above the harbour: the eye's direction mostly up
const N = [0, 0, 1];
const views = [0.3, 0.15, 0.05].map((ndv) => norm([0.1, Math.sqrt(1 - ndv * ndv), ndv]));
// its bent normal: the normal, or tilted a little up by the ground at its foot (GTAO takes the ground for an occluder)
const bents = [N, norm([0, 0.17, 1])];

test('the cause: the cones alone gave an open wall at a grazing view next to nothing', () => {
  const V = views[1], R = V.map((v, i) => -v + 2 * dot(N, V) * N[i]);
  for (const ao of [0.9, 0.85]) {
    const raw = conesRaw(dot(N, R), dot(N, R), ao, 0.3);
    assert.ok(raw < 0.2, `ao ${ao}: ${raw.toFixed(3)} of the reflection kept before`);
  }
});

test('an open outer wall keeps its light at high, metal or not, at any grazing view', () => {
  for (const V of views)
    for (const B of bents)
      for (const ao of [0.9, 0.95, 1])
        for (const rough of [0.3, 0.5, 0.85])
          for (const metal of [0, 1]) {
            const { o, s } = blend({ ao, B, N, V, rough, metal });
            assert.ok(o >= 0.8, `ao ${ao} NdotV ${dot(N, V).toFixed(2)} rough ${rough} metal ${metal}: ${o.toFixed(3)} >= 0.8`);
            assert.ok(s >= 0.8, `its specular occlusion ${s.toFixed(3)} >= 0.8`);
          }
});

test('a deep crease still gets its occlusion: under 0.5', () => {
  // the inner corner of the wall and the ground: GTAO's ao 0.2, the bent normal turned up out of it, the eye in front and
  // above (the reflection down into the corner's ground)
  const B = norm([0, 0.8, 0.6]);
  for (const ndv of [0.9, 0.6, 0.3]) {
    const V = norm([0, Math.sqrt(1 - ndv * ndv), ndv]);
    for (const rough of [0.3, 0.6, 0.85]) {
      const { o, s } = blend({ ao: 0.2, B, N, V, rough, metal: 1 });
      assert.ok(o < 0.5 && s < 0.5, `NdotV ${ndv.toFixed(2)} rough ${rough}: ${o.toFixed(3)} < 0.5`);
    }
    assert.ok(blend({ ao: 0.2, B, N, V, rough: 1, metal: 0 }).o < 0.5, 'the diffuse too');
  }
});

test('the floor: 1 - specFloor x (1 - ao), only on the cones; the diffuse untouched by it', () => {
  const k = BENT_RULES.specFloor;
  assert.ok(k >= 1 && k <= 3, `specFloor ${k} in [1, 3]`);
  assert.equal(bentSpecFloor(1), 1);
  assert.ok(Math.abs(bentSpecFloor(0.9) - (1 - k * 0.1)) < 1e-12);
  assert.equal(bentSpecFloor(0.2), Math.max(0, 1 - k * 0.8));
  for (const [b, n, a, r] of [[0.1, 0.1, 0.9, 0.3], [0.2, 0.9, 0.3, 0.6], [1, 1, 0.5, 0.5], [-0.3, 0.2, 0.7, 0.85]]) {
    const v = conesSO(b, n, a, r);
    assert.ok(v >= bentSpecFloor(a) - 1e-12 && v <= 1, `${v} within [floor, 1]`);
    assert.ok(Math.abs(v - Math.max(conesRaw(b, n, a, r), bentSpecFloor(a))) < 1e-12, 'the cones or the floor, the greater');
  }
  // a matte dielectric (no specular share to speak of): the factor the diffuse's alone, as with the specular occlusion off
  const V = views[0];
  for (const B of bents) {
    const on = blend({ ao: 0.9, B, N, V, rough: 1, metal: 0 }), off = blend({ ao: 0.9, B, N, V, rough: 1, metal: 0, so: 0 });
    assert.ok(Math.abs(on.o - off.o) < 0.01, `${on.o.toFixed(3)} ~ ${off.o.toFixed(3)}`);
  }
  // close to the medium-like Lagarde's (no bent normals) on the open wall
  for (const V2 of views) {
    const hi = blend({ ao: 0.9, B: bents[1], N, V: V2, rough: 0.5, metal: 1 }).o;
    const lag = blend({ ao: 0.9, B: N, N, V: V2, rough: 0.5, metal: 1, bent: 0 }).o;
    assert.ok(Math.abs(hi - lag) < 0.15, `bent ${hi.toFixed(3)} against Lagarde's ${lag.toFixed(3)}`);
  }
});

test('the GLSL as the CPU\'s: SO_FLOOR from the rules in soCones; the call sites and the WebGPU path unchanged', () => {
  const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  assert.ok(SO_GLSL.includes(`#define SO_FLOOR ${f(BENT_RULES.specFloor)}`), 'its define');
  assert.ok(SO_GLSL.includes('return max(mix(1.0, so, smoothstep(0.01, 0.09, a)), clamp(1.0 - SO_FLOOR * (1.0 - clamp(ao, 0.0, 1.0)), 0.0, 1.0));'), 'the floor in soCones');
  assert.ok(SO_BLEND_FRAG.includes('soCones(B, N, reflect(-V, N), fd, rough)'), 'GTAO\'s blend as before');
  assert.match(src('render/ssr.js'), /soCones\(soBent\(aoT\.gb, -V\), N, reflect\(V, N\), aoV, rough\)/);
  for (const p of ['render/nodePost.js', 'render/tslFog.js']) assert.ok(!src(p).includes('specFloor') && !src(p).includes('soCones'), `${p} untouched`);
});
