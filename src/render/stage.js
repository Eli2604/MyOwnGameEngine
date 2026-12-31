import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { LightRig, theRig } from './lightRig.js';
import { SkyRenderer, skyColors, sunColor } from './sky.js';
import { CLOUD_UNIFORMS } from './clouds.js';
import { Owned } from './rendererSet.js';
import { installAsyncCompile } from './asyncCompile.js';
import { applyShaderChecks } from './shaderChecks.js';
import { installStableShaderText } from './shaderText.js';
import { StylePass } from './filmStylePass.js';
import { pbrDrawsWith, pbrStageContext } from './pbr.js';
import { FILM_LOOK_TIERS, styleSettings } from '../cinema/filmStyles.js';
import { stageSkinSSS } from './skinSSS.js';
import { StageDof } from './depthOfField.js';
import { HairOpacityMap } from './hairOpacity.js';
import { FigureShadowMap } from './figureShadow.js';
import STUDIO_LIGHTS from '../files/rules/studioLights.json' with { type: 'json' };
import { LIVE } from './quality.js';
import { openRenderer, gpuWanted, guardUniformLimit } from './gpuPath.js';
import { guardVertexBuffers } from './gpuVertexBuffers.js';
import { stageSetting } from './gpuChoice.js';
import { resolveTone } from './toneCurve.js';
import { load as loadSettings } from '../ui/settings.js';
import { isWebGPU, makePMREM, rendererLabel, setWebGPUModule } from './gpuAdapter.js';
import './lightLoops.js'; // (three's chunks as the view has them: the point lights' loop, Lambert without the environment's light)

/**
 * The editor's one stage (PLAN3 EJ; docs/engine/engine-audit.md §11): every editor view that shows
 * one thing on its own (the Rig's figure and vehicles, sculpt, the Objects module, the Groups
 * preview, the camp, the model library's pictures and its object editor, the face and creature labs)
 * draws through one WebGLRenderer, lit by one studio: the world's sun as the key, the world's sky as
 * the fill (its hemisphere light and an environment map made from the same sky dome, render/sky.js),
 * a cool rim behind, the dynamic lights through a light rig (render/lightRig.js), the world's tone
 * mapping and exposure, and the world's grade (render/post.js GRADE's contrast and saturation) as the
 * picture is copied out. A figure or a model looks the same in its editor as in the game.
 *
 * Each view keeps its own canvas (a 2D one: events, the captures, its size on the screen); the stage
 * draws into its own canvas, grown to the largest view, and copies the view's part out:
 *
 *   const S = editorStage();                            // the one stage, made the first time
 *   const v = S.view({ canvas, scene, camera, shadow: { half: 17, far: 50, at: [0, 1, 0] }, pixelRatio: 1.5 });
 *   const renderer = v.renderer;   // the shared renderer as this view sees it: domElement its canvas,
 *                                  // setSize / setPixelRatio / getPixelRatio / setAnimationLoop its own,
 *                                  // render(scene, camera) drawn and copied into it (into a render target as three does)
 *   v.setSize(w, h); v.render(); v.dispose();
 *   await S.thumb(object, { size: 128 })                // a picture (data URL), queued: one a frame
 *   S.stats()   // { views, thumbs, queued, canvas: [w, h], rig }
 *   S.compileAsync(scene)   // a view's scene whose new programs compile in the background (render/asyncCompile.js;
 *                           // plain stand-ins drawn meanwhile): the Groups' preview (?groupsAsync=0: not, WP-FIX13); → its stats
 *   disposeEditorStage()                                // the editor gone (editor.js: its life)
 *   await prepareEditorStage(surface)                   // its path chosen before it is made (WP-GPUSWITCH): 'stage' (the
 *                                                       // editor's, main.js) or 'faces' (human.html); → S.gpu's record
 *
 * Its path (WP-GPUSWITCH, FEAT-332): WebGL2 as ever, or three's WebGPURenderer where the editor chose it for this surface
 * (render/gpuChoice.js; the editor's ▦ View menu, human.html's corner; ?stagegpu= for one visit), opened by
 * prepareEditorStage before the stage is made (WebGPU's init is awaited; editorStage() stays synchronous), WebGL2
 * where there is no WebGPU. On WebGPU the views draw into the top of the stage's canvas (WebGPU's viewport is from the
 * top) and are copied out as on WebGL, the node materials hooked in (render/tslMaterials.js, the PBR sets with the
 * stage's copies), and what is GLSL only is left: the skin's SSS pass (the skin's wrapped light instead) and the
 * blueprint view (drawn plain). S.gpu: { path, want, from, reason, auto, surface, label }.
 */
export const STUDIO = {
  // the world's (render/view.js): ACES filmic (or the tone curve chosen: setTone), its exposure by day
  exposure: 1.0,
  // the sky the environment map is made from: the sun this high (°), clear
  sunEl: 40,
  // the key: the world's sun (its colour and strength); from front left, high
  key: { color: 0xfff2dd, intensity: 2.2, dir: [-0.45, 0.68, 0.57] },
  // the fill: the world's hemisphere light, its share by day with the image-based light on (render/view.js iblHemiShare)
  fill: { sky: 0xdfeeff, ground: 0x4a3f30, intensity: 1.1 * 0.4 },
  // the rim: cool, from behind
  rim: { color: 0xa8ccff, intensity: 0.7, dir: [0.4, 0.45, -0.8] },
  // the world's environment intensity (render/view.js: preset.ibl)
  env: 0.9,
  // the world's grade (render/post.js GRADE: contrast 1.06, saturation 1.08), cheaply as the picture is copied out
  grade: 'contrast(1.06) saturate(1.08)',
  shadow: { map: 2048, bias: -0.0005, normalBias: 0.03, radius: 2 },
  // the light rig's slots (fixed from the start: no shader compiles when a flash or a lamp comes on)
  lights: { point: 6, spot: 4, pointShadows: 0, spotShadows: 1 },
  // the model library's pictures: their size and background (the panels' grey)
  thumb: { size: 128, background: 0x2a2d33, type: 'image/webp', quality: 0.86 },
};

const _v = new THREE.Vector3();

/** (WP-FACELIGHT, FEAT-358) The stage's light sets: src/files/rules/studioLights.json ('sky' the game's, the default; 'studio'). */
export const STUDIO_SETS = STUDIO_LIGHTS;
/** A light set's name from a page's query (?light=studio), else the rules' default. */
export function lightingOf(search = globalThis.location?.search ?? '', rules = STUDIO_LIGHTS) {
  const q = new URLSearchParams(search ?? '').get('light');
  return rules.names.includes(q) ? q : rules.default;
}
/**
 * A light set's lights (pure: the tests'): { key, rim: { color, intensity, dir }, ambient: { sky, ground, intensity }, fill:
 * { color, intensity, from, priority } or null, env: { hdri, intensity } or null (the sky's map) }. 'sky': render/stage.js
 * STUDIO (the game's), its key, fill and rim scaled by lights (an environment given by useEnvironment: the look bench's
 * older HDRI studio); 'studio': studioLights.json studio.
 */
export function lightSet(name, { lights = 1, rules = STUDIO_LIGHTS } = {}) {
  if (name === 'studio') {
    const S = rules.studio;
    return { name, key: { ...S.key }, rim: { ...S.rim }, ambient: { ...S.ambient }, fill: { ...S.fill }, env: { ...S.env } };
  }
  return {
    name: 'sky',
    key: { color: STUDIO.key.color, intensity: STUDIO.key.intensity * lights, dir: STUDIO.key.dir },
    rim: { color: STUDIO.rim.color, intensity: STUDIO.rim.intensity * lights, dir: STUDIO.rim.dir },
    ambient: { sky: STUDIO.fill.sky, ground: STUDIO.fill.ground, intensity: STUDIO.fill.intensity * lights },
    fill: null,
    env: null,
  };
}

class EditorStage {
  /** opened: what prepareEditorStage opened ({ renderer, path, want, from, reason, auto, surface, nodes }), else WebGL2 made here. */
  constructor(opened = null) {
    this.life = new Owned();
    let r;
    if (opened?.renderer) r = this.renderer = opened.renderer;
    else {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      // (preserveDrawingBuffer: the picture is copied out of a canvas that is never on the screen)
      r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    }
    this.webgpu = isWebGPU(r);
    // (three's shader error check by the rules: on under the dev server, off in a built page; render/shaderChecks.js, WP-RIGLOAD)
    this.shaderChecks = applyShaderChecks(r);
    // (the programs' text the same from one load to the next: the browser's shader cache keeps them, render/shaderText.js, WP-SHADERCACHE)
    installStableShaderText(r);
    this.gpu = { path: this.webgpu ? 'webgpu' : 'webgl', want: opened?.want ?? 'webgl', from: opened?.from ?? 'default', reason: opened?.reason ?? '', auto: opened?.auto ?? null, surface: opened?.surface ?? 'stage', label: rendererLabel(r) };
    // (WebGPU: one invalid draw drops the whole pass, a black view: its errors counted, the first ones kept, S.gpu.errors)
    if (this.webgpu) watchGpuErrors(r, this.gpu);
    r.setPixelRatio(1); // (the views' sizes are in drawing-buffer pixels: each its own pixel ratio)
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = STUDIO.exposure;
    this.setTone();
    r.shadowMap.enabled = true;
    // (the world's: PCF, softened by the light's radius)
    r.shadowMap.type = THREE.PCFShadowMap;
    // (the textured library's looks: the baked layers are the world renderer's, which this context cannot read; every
    // render/pbr.js material it draws, whoever made it, drawn with the stage's copies, read back as asked for: PLAN3 HL)
    // (the world's PBR layers are read back from the renderer that bakes them: the view's own, or on the WebGPU path its
    // hidden WebGL2 baker, render/view.js pbrRenderer; FEAT-332)
    this.pbr = pbrDrawsWith(r, pbrStageContext(), () => globalThis.window?.fire?.view?.pbrRenderer ?? globalThis.window?.fire?.view?.renderer ?? null);
    // (on WebGPU: every classic material through the node materials, the PBR sets sampling the same copies, filled as asked)
    if (this.webgpu && opened?.nodes) {
      const ctx = this.pbr.ctx;
      opened.nodes.installNodeMaterials(r, { ctx, fill: () => this.pbr.fill(), wantAll: () => opened.nodes.PBR_NAMES?.forEach((n) => ctx.want(n)) });
    }
    // (WP-SKIN8: the skin's SSS on WebGPU, render/tslSkinSSS.js StageNodeSSS: made the first time it draws)
    this.NodeSSS = this.webgpu ? opened?.nodes?.StageNodeSSS ?? null : null;
    this.views = new Set();
    this.drawn = 0;
    this.thumbs = 0;
    // the studio: the key, the fill, the rim, the rig's lights; moved into the scene being drawn
    const S = (this.studio = new THREE.Group());
    S.name = 'studio';
    const key = (this.key = new THREE.DirectionalLight(STUDIO.key.color, STUDIO.key.intensity));
    key.castShadow = true;
    key.shadow.mapSize.set(STUDIO.shadow.map, STUDIO.shadow.map);
    key.shadow.bias = STUDIO.shadow.bias;
    key.shadow.normalBias = STUDIO.shadow.normalBias;
    key.shadow.radius = STUDIO.shadow.radius;
    this.fill = new THREE.HemisphereLight(STUDIO.fill.sky, STUDIO.fill.ground, STUDIO.fill.intensity);
    this.rim = new THREE.DirectionalLight(STUDIO.rim.color, STUDIO.rim.intensity);
    S.add(key, key.target, this.fill, this.rim, this.rim.target);
    // (the editor's page has the world's rig: requestLight stays the world's; alone (a lab, rig.html) it is this one)
    this.rig = new LightRig(S, null, { counts: STUDIO.lights, hook: false, register: !theRig() });
    this.env = null;
    // (WP-FACELIGHT, FEAT-358: the light set, 'sky' the game's (the default) or 'studio'; ?light=studio for one visit)
    this.lighting = lightingOf();
    if (this.lighting === 'studio') this.studioEnvironment();
    this.studioEnv = null;
    this.queue = [];
    this.pumping = false;
  }

  /**
   * The world's tone curve on the stage too (render/toneCurve.js, FEAT-371): the page's ?tone= (the look bench's rig
   * close-ups), else Graphics › Tone curve (ui/settings.js, this browser's), else the rules' default; the exposure times
   * the curve's mid-grey factor. settings: the setting to use instead of the saved one.
   */
  setTone(settings) {
    const r = this.renderer;
    let saved = settings;
    if (saved === undefined) {
      try {
        saved = loadSettings().graphics.tone;
      } catch {
        saved = null;
      }
    }
    const T = (this.tone = resolveTone({ url: typeof location !== 'undefined' ? location.search : null, settings: saved }));
    r.toneMapping = THREE[T.three];
    r.toneMappingExposure = STUDIO.exposure * T.exposure;
    return T;
  }

  /** The studio's environment map: the world's sky dome (render/sky.js) at STUDIO.sunEl, clear, over a dark ground, prefiltered (as render/view.js initEnvironment). */
  environment() {
    if (this.env) return this.env;
    const es = new THREE.Scene();
    const sky = new SkyRenderer(new THREE.Scene());
    const U = sky.uniforms;
    const C = skyColors(STUDIO.sunEl);
    U.uZenith.value.copy(C.zenith);
    U.uHorizon.value.copy(C.horizon);
    U.uGlow.value.copy(C.glow);
    U.uGlowK.value = C.glowK;
    U.uSunDir.value.fromArray(STUDIO.key.dir).normalize();
    sunColor(STUDIO.sunEl, U.uSunCol.value);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), sky.dome.material);
    alwaysDrawn(dome, 'the backdrop of the stage: round the camera');
    dome.onBeforeRender = sky.cloudHook;
    es.add(dome);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.045, 0.035), fog: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.2;
    es.add(ground);
    // (clear: the world's cloud cover is the world's)
    const cover = CLOUD_UNIFORMS.uCloudCover.value;
    CLOUD_UNIFORMS.uCloudCover.value = 0;
    const pmrem = makePMREM(this.renderer);
    const rt = pmrem.fromScene(es, 0, 0.1, 100);
    CLOUD_UNIFORMS.uCloudCover.value = cover;
    pmrem.dispose();
    dome.geometry.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    sky.dome.geometry.dispose();
    this.envRT = this.life.own(rt);
    return (this.env = rt.texture);
  }

  /**
   * The studio's environment replaced by another (the look bench's HDRI studio: ui/lookBench.js, AAA A0; a prefiltered
   * texture), or the sky's again (null). intensity: its strength; lights: the key, the fill and the rim scaled by it.
   */
  useEnvironment(tex, { intensity = STUDIO.env, lights = 1 } = {}) {
    this.envOverride = tex ? { tex, intensity } : null;
    this.envLights = tex ? lights : 1;
    this.applyLighting();
  }

  /**
   * (WP-FACELIGHT, FEAT-358) The stage's light set: 'sky' (the game's sun, sky and rim, the default) or 'studio' (a three-point
   * set, src/files/rules/studioLights.json: a warm key, a cool-neutral fill beside the camera from the light rig, a near-white
   * rim, the studio HDRI's soft neutral environment, a low neutral ambient). The stage's own lights only: no compile. → the name.
   */
  setLighting(name) {
    this.lighting = STUDIO_LIGHTS.names.includes(name) ? name : STUDIO_LIGHTS.default;
    if (this.lighting === 'studio') this.studioEnvironment();
    this.applyLighting();
    return this.lighting;
  }
  /** The light set's colours and strengths on the key, the rim and the hemisphere light (their aims are prepare's). */
  applyLighting() {
    const L = (this.lightNow = lightSet(this.lighting, { lights: this.envLights ?? 1 }));
    this.key.color.set(L.key.color);
    this.key.intensity = L.key.intensity;
    this.rim.color.set(L.rim.color);
    this.rim.intensity = L.rim.intensity;
    this.fill.color.set(L.ambient.sky);
    this.fill.groundColor.set(L.ambient.ground);
    this.fill.intensity = L.ambient.intensity;
    return L;
  }
  /** The studio set's environment: its HDRI prefiltered, loaded once (the sky's map meanwhile). → a promise of the texture. */
  studioEnvironment() {
    if (this.studioEnvP) return this.studioEnvP;
    const file = STUDIO_LIGHTS.studio.env.hdri;
    return (this.studioEnvP = import('three/addons/loaders/HDRLoader.js')
      .then(({ HDRLoader }) => new HDRLoader().loadAsync(new URL(`../../${file}`, import.meta.url).href))
      .then((tex) => {
        if (this.disposed) return tex.dispose(), null;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const pm = makePMREM(this.renderer);
        const rt = this.life.own(pm.fromEquirectangular(tex));
        pm.dispose();
        tex.dispose();
        return (this.studioEnv = rt.texture);
      })
      .catch((e) => {
        console.warn('the stage\'s studio environment not loaded:', e);
        return null;
      }));
  }

  /** A view (see the module's comment). opts: { canvas, scene, camera, shadow, pixelRatio (a number or a function), grade (true), env (true), keyDir, dof (WP-PORTRAIT: the lens for its depth of field, render/depthOfField.js; view.dof later too) }. */
  view(opts = {}) {
    const v = new StageView(this, opts);
    this.views.add(v);
    return v;
  }

  /** The studio in scene, lit for view v: its key's shadow round v's subject, the environment, the rig on its camera. */
  prepare(v, scene, camera) {
    if (this.studio.parent !== scene) scene.add(this.studio);
    // (the Rig's vehicles, dragon, phoenix and helicopter hide the stage's other things while they play: never its light)
    this.studio.visible = true;
    // (WP-FACELIGHT, FEAT-358: the light set's; the studio's HDRI once loaded, an environment given by useEnvironment over both)
    const LS = this.lightNow ?? this.applyLighting();
    if (v.env !== false) {
      const studioEnv = LS.env ? this.studioEnv : null;
      scene.environment = this.envOverride?.tex ?? studioEnv ?? this.environment();
      scene.environmentIntensity = this.envOverride?.intensity ?? (studioEnv ? LS.env.intensity : STUDIO.env);
    }
    const sh = v.shadow ?? {};
    const at = typeof sh.at === 'function' ? sh.at() : sh.at;
    const c = at ? (at.isVector3 ? _v.copy(at) : _v.fromArray(at)) : _v.set(0, 0, 0);
    const half = sh.half ?? 8, far = sh.far ?? half * 4;
    const dir = v.keyDir ?? LS.key.dir;
    const k = this.key;
    k.castShadow = sh.cast !== false;
    k.shadow.normalBias = sh.normalBias ?? STUDIO.shadow.normalBias;
    k.shadow.bias = sh.bias ?? STUDIO.shadow.bias;
    k.target.position.copy(c);
    k.position.set(dir[0], dir[1], dir[2]).normalize().multiplyScalar(far * 0.5).add(c);
    const cam = k.shadow.camera;
    if (cam.left !== -half || cam.far !== far || cam.near !== (sh.near ?? 0.5)) {
      Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: sh.near ?? 0.5, far });
      cam.updateProjectionMatrix();
    }
    this.rim.target.position.copy(c);
    // (a view's own rim direction: human.html's studio rim light aimed by its handle, WP-LIGHTUX render/lightAim.js studioDir)
    this.rim.position.fromArray(v.rimDir ?? LS.rim.dir).normalize().multiplyScalar(10).add(c);
    // the rig: the stand-ins under this scene, near this camera
    this.rig.retarget(scene, camera);
    // (the studio set's fill: one of the rig's point lights beside the camera, no falloff; this frame only, asked again each draw)
    if (LS.fill && camera) {
      const F = LS.fill.from;
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      const p = (this._fillP ??= new THREE.Vector3()).setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < 3; i++) p.setComponent(i, p.getComponent(i) + e[i] * F[0] + e[4 + i] * F[1] + e[8 + i] * F[2]);
      this.rig.request({ key: 'studioFill', kind: 'point', pos: [p.x, p.y, p.z], color: LS.fill.color, intensity: LS.fill.intensity, range: 0, decay: 0, priority: LS.fill.priority ?? 2, ttl: 0 });
    }
  }

  /** The blueprint pass's kit (made the first time a view asks for it: the style, the copied frame, the depth target). */
  ensureBlueprint(w, h) {
    const B = (this.bp ??= {});
    B.style ??= this.life.own(new StylePass());
    B.style.renderToScreen = true;
    if (!B.depthRT) {
      B.depthRT = this.life.own(new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h), depthBuffer: true }));
      B.depthMat = this.life.own(new THREE.MeshBasicMaterial({ colorWrite: false }));
    } else if (B.depthRT.width !== w || B.depthRT.height !== h) B.depthRT.setSize(w, h);
    if (!B.frame || B.fw !== w || B.fh !== h) {
      B.frame?.dispose();
      B.frame = this.life.own(new THREE.FramebufferTexture(w, h));
      B.fw = w;
      B.fh = h;
    }
    return B;
  }
  /** The scene's depth for the blueprint's ink (render/cinePost.js renderDepth's pattern: depth only, no points, lines, sprites or glows). */
  renderBlueprintDepth(scene, camera, B) {
    const r = this.renderer;
    const hidden = [];
    scene.traverse((o) => {
      if (o.visible && (o.isPoints || o.isLine || o.isSprite || o.userData.noAO)) hidden.push(o), (o.visible = false);
    });
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const om = scene.overrideMaterial;
    scene.overrideMaterial = B.depthMat;
    r.setRenderTarget(B.depthRT);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    scene.overrideMaterial = om;
    r.shadowMap.autoUpdate = auto;
    for (const o of hidden) o.visible = true;
  }
  /** The frame just drawn (in the stage's canvas, w×h at its foot) through the film's blueprint style, back onto the canvas. */
  blueprintPass(scene, camera, w, h) {
    const r = this.renderer;
    const B = this.ensureBlueprint(w, h);
    r.setRenderTarget(null);
    r.copyFramebufferToTexture(B.frame, 0, 0, w, h);
    this.renderBlueprintDepth(scene, camera, B);
    const s = styleSettings({ style: 'blueprint' }, FILM_LOOK_TIERS.high);
    B.style.set(s, { depth: B.depthRT.depthTexture, camera, size: new THREE.Vector2(w, h), time: performance.now() / 1000, bars: [0, 0] });
    r.setViewport(0, 0, w, h);
    B.style.render(r, null, { texture: B.frame });
    r.setRenderTarget(null);
  }

  /** (WP-HAIRSHADOW) the hair's deep opacity map for this draw: from the key, round the hair near camera; off without the key's shadow. */
  hairDomFor(scene, camera) {
    const k = this.key;
    const on = camera.isPerspectiveCamera && k.castShadow && k.intensity > 0 && LIVE.cascades?.dom?.on;
    if (!on && !this.hairDom) return;
    this.hairDom ??= this.life.own(new HairOpacityMap());
    const d = k.getWorldPosition((this._hdP ??= new THREE.Vector3())).sub(k.target.getWorldPosition((this._hdT ??= new THREE.Vector3()))).normalize();
    this.hairDom.update(this.renderer, { scene, camera, sunDir: d, tier: on ? LIVE.cascades.dom : null });
  }
  /** (WP-FACELIGHT) the key's close map round the nearest figure's head for this draw (render/figureShadow.js): the tier's figure; off without the key's shadow. */
  figShadowFor(scene, camera) {
    const k = this.key;
    const on = camera.isPerspectiveCamera && k.castShadow && k.intensity > 0 && LIVE.cascades?.figure?.on;
    if (!on && !this.figShadow) return;
    this.figShadow ??= this.life.own(new FigureShadowMap());
    const d = k.getWorldPosition((this._hdP ??= new THREE.Vector3())).sub(k.target.getWorldPosition((this._hdT ??= new THREE.Vector3()))).normalize();
    this.figShadow.update(this.renderer, { scene, camera, lightDir: d, tier: on ? LIVE.cascades.figure : null, range: LIVE.faceNear ?? Infinity });
  }
  /** The skin's SSS frame by the path (WebGL render/skinSSS.js, WebGPU render/tslSkinSSS.js): → true when it drew the frame. */
  skinSSSDraw(r, scene, camera, w, h, dof = null) {
    if (!this.webgpu) return stageSkinSSS(this).draw(r, scene, camera, w, h, dof ? this.dof.post(dof, camera) : null);
    if (!this.NodeSSS) return false;
    this.nodeSSS ??= this.life.own(new this.NodeSSS(r));
    return this.nodeSSS.draw(scene, camera, w, h, dof);
  }
  /**
   * (WP-PORTRAIT) The depth of field of view v's lens this frame (v.dof: render/depthOfField.js parseDofParams's, on set by
   * the page: human.html, the Rig, the look bench's rig shots), its focus eased on the nearest figure's eyes; null when off.
   */
  dofFor(v, scene, camera, w) {
    if (!v.dof?.on || !camera?.isPerspectiveCamera) return (v.dofNow = null);
    this.dof ??= this.life.own(new StageDof());
    const now = performance.now();
    const dt = v.dofT ? Math.min(0.25, (now - v.dofT) / 1000) : 0;
    v.dofT = now;
    return this.dof.settingsFor(v, scene, camera, w, LIVE.dof ?? LIVE.name, dt);
  }
  /** Draws scene by camera into the stage's canvas for view v and copies it into v's canvas (its drawing-buffer size). */
  draw(v, scene, camera) {
    const r = this.renderer;
    const w = Math.max(1, v.canvas.width), h = Math.max(1, v.canvas.height);
    const cv = r.domElement;
    // (grown, never shrunk: a canvas resized is its buffers made again)
    if (cv.width < w || cv.height < h) r.setSize(Math.max(cv.width, w), Math.max(cv.height, h), false);
    this.prepare(v, scene, camera);
    v.lastScene = scene;
    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    this.rig.nextFrame();
    this.rig.update();
    // (FEAT-346, WP-HAIRSHADOW: the hair's deep opacity map from the key, the tier's dom: high and ultra; render/hairOpacity.js;
    // WP-GPUNECKHAIR: on the WebGPU path too, its passes render/tslHairDom.js)
    this.hairDomFor(scene, camera);
    // (WP-FACELIGHT: the key's close map round the nearest head, the tier's figure: high and ultra; WebGL only)
    this.figShadowFor(scene, camera);
    r.setRenderTarget(null);
    r.setViewport(0, 0, w, h);
    r.setScissor(0, 0, w, h);
    r.setScissorTest(true);
    // (FEAT-341, AAA A6: the skin's separable SSS on high and ultra by the tier, render/skinSSS.js; else drawn as before)
    // (WebGPU, WP-SKIN8: render/tslSkinSSS.js's node chain, when the canvas is the view's size; else drawn plain)
    // (WP-PORTRAIT: the view's depth of field through the same target, after the SSS: render/depthOfField.js StageDof)
    const dof = this.dofFor(v, scene, camera, w);
    if (!((v.sss !== false || dof) && camera.isPerspectiveCamera && this.skinSSSDraw(r, scene, camera, w, h, dof))) r.render(scene, camera);
    // (a scene compiled in the background: what it queued started after the frame)
    if (this.acScenes?.has(scene)) this.ac.flush();
    r.setScissorTest(false);
    // (a blueprint view (v.blueprint): the picture just drawn through the blueprint style before it is copied out)
    // (GLSL only: on WebGPU the view is drawn plain)
    if (v.blueprint && !this.webgpu) this.blueprintPass(scene, camera, w, h);
    const g = v.ctx;
    g.save();
    g.globalCompositeOperation = 'copy';
    g.filter = v.blueprint || v.grade === false ? 'none' : STUDIO.grade;
    // (WebGL's viewport is from the canvas's foot, WebGPU's from its top)
    g.drawImage(cv, 0, this.webgpu ? 0 : cv.height - h, w, h, 0, 0, w, h);
    g.restore();
    this.drawn++;
  }

  /**
   * A picture of object (a data URL), from a three-quarter view, on the panels' grey: queued, one a
   * frame (the library's grid asks for many). opts: { size, width, height, background, type, quality,
   * frame(box, aspect) → { position, target, radius, fov, near, far } (the camera's place: editor/objectThumb.js) }.
   */
  thumb(object, opts = {}) {
    return new Promise((resolve, reject) => {
      this.queue.push({ object, opts, resolve, reject });
      this.pump();
    });
  }
  pump() {
    if (this.pumping || this.disposed) return;
    this.pumping = true;
    const next = () => {
      const job = this.queue.shift();
      if (!job || this.disposed) return void (this.pumping = false);
      try {
        const url = this.thumbNow(job.object, job.opts);
        // (a look whose layer this picture asked for first: drawn again once the stage's copy of it is in)
        const wait = this.pbr.pending;
        if (wait) wait.then(() => job.resolve(this.disposed ? url : this.thumbNow(job.object, job.opts)), () => job.resolve(url));
        else job.resolve(url);
      } catch (e) {
        job.reject(e);
      }
      // (a frame each; a hidden page's frames do not come: a timer then)
      let done = false;
      const go = () => done || ((done = true), next());
      requestAnimationFrame(go);
      setTimeout(go, 100);
    };
    next();
  }
  /** One picture at once (thumb's step). */
  thumbNow(object, opts = {}) {
    const T = { ...STUDIO.thumb, ...opts };
    this.tv ??= this.view({ canvas: document.createElement('canvas'), pixelRatio: 1, grade: true });
    this.tScene ??= new THREE.Scene();
    const scene = this.tScene;
    scene.background = new THREE.Color(T.background);
    const W = Math.round(T.width ?? T.size), H = Math.round(T.height ?? T.size);
    this.tv.setSize(W, H);
    const parent = object.parent;
    scene.add(object);
    const box = new THREE.Box3().setFromObject(object);
    const sph = box.getBoundingSphere(new THREE.Sphere());
    let rad = Math.max(sph.radius, 1e-3);
    let cam;
    if (typeof T.frame === 'function' && !box.isEmpty()) {
      // (framed by the caller: the whole object's bounds in the narrower view angle, FEAT-270: editor/objectThumb.js)
      const f = T.frame({ min: box.min.toArray(), max: box.max.toArray() }, W / H);
      rad = Math.max(f.radius ?? rad, 1e-3);
      cam = new THREE.PerspectiveCamera(f.fov ?? 30, W / H, f.near ?? rad / 100, f.far ?? rad * 100);
      cam.position.fromArray(f.position);
      sph.center.fromArray(f.target);
    } else {
      cam = new THREE.PerspectiveCamera(30, W / H, rad / 100, rad * 100);
      cam.position.copy(sph.center).addScaledVector(new THREE.Vector3(1, 0.8, 1.35).normalize(), (rad / Math.sin(THREE.MathUtils.degToRad(15))) * 1.02);
    }
    cam.lookAt(sph.center);
    this.tv.shadow = { half: rad * 1.3, near: rad * 0.05, far: rad * 6, at: sph.center.clone() };
    this.draw(this.tv, scene, cam);
    const url = this.tv.canvas.toDataURL(T.type, T.quality);
    scene.remove(object);
    parent?.add(object);
    this.thumbs++;
    return url;
  }

  stats() {
    const cv = this.renderer.domElement;
    return { views: this.views.size, drawn: this.drawn, thumbs: this.thumbs, queued: this.queue.length, canvas: [cv.width, cv.height], rig: this.rig.stats(), memory: { ...this.renderer.info.memory }, programs: this.renderer.info.programs?.length ?? 0, gpu: { ...this.gpu } };
  }

  /**
   * A scene drawn with its new programs compiled in the background (PLAN3 GA): a material three has not
   * drawn yet waits, a plain stand-in drawn in its place, while the driver compiles it on its own
   * threads (render/asyncCompile.js, the world's view does the same); only the scenes asked for (the
   * thumbs, the Rig, the Objects as before). Without KHR_parallel_shader_compile it does nothing. On a cold
   * shader cache it once moved the Groups' stop rather than shortening it (PLAN3 GA); since the figures' own
   * stand-ins (WP-RIGLOAD) it is on there too (WP-FIX13). → its stats.
   */
  compileAsync(scene) {
    this.acScenes ??= new Set();
    this.ac ??= installAsyncCompile(this.renderer, { gate: (s) => this.acScenes.has(s) });
    this.acScenes.add(scene);
    return this.ac.stats;
  }
  dispose() {
    this.disposed = true;
    this.ac?.uninstall?.();
    for (const j of this.queue.splice(0)) j.reject(new Error('the editor stage was disposed'));
    for (const v of [...this.views]) v.dispose();
    this.rig.dispose();
    this.studio.parent?.remove(this.studio);
    this.key.dispose();
    this.rim.dispose();
    this.fill.dispose();
    this.life.free();
    this.renderer.dispose();
    if (this.renderer.domElement?.dataset) this.renderer.domElement.dataset.released = '1'; // (ui/pageLife.js watchGpuContext: on purpose)
    this.renderer.forceContextLoss?.();
  }
}

/**
 * The WebGPU renderer's errors (three's onError) counted into rec.errors ({ n, first: up to 5 messages }), passed on; with
 * the materials drawn plain for too many uniform buffers in a stage (gpuPath.js guardUniformLimit: 'skipped …', WP-GPUSWITCH3).
 */
export function watchGpuErrors(r, rec) {
  const E = (rec.errors = { n: 0, first: [] });
  const prev = typeof r.onError === 'function' ? r.onError.bind(r) : null;
  r.onError = (e) => {
    E.n++;
    if (E.first.length < 5) E.first.push(`${e?.type ?? 'GPUError'}: ${e?.message ?? e}`);
    prev?.(e);
  };
  guardUniformLimit(r, (msg) => {
    E.n++;
    if (E.first.length < 5) E.first.push(msg);
  });
  // (a draw still over the vertex buffers once packed: render/gpuVertexBuffers.js, WP-GPUSWITCH4)
  guardVertexBuffers(r, (msg) => {
    E.n++;
    if (E.first.length < 5) E.first.push(msg);
  });
  return E;
}

/**
 * A view's renderer on the WebGPU path (WP-GPUSWITCH2): the one renderer as the view sees it. three's WebGPURenderer
 * keeps its state on `this` (its class's methods), so a view made by Object.create (the WebGL2 path's) ran those methods
 * on the view: human.html's compileAsync built the head's node materials with the renderer's own render context unset
 * (the view held it) and a render target set through a view (the camp's monitors) stayed on the view. Here every
 * method is bound to the renderer; overrides (the view's own: render, setSize, domElement...) come first; what is set
 * through the view stays the view's (as Object.create's view: never the renderer's). → a Proxy.
 */
export function rendererFacade(target, overrides = {}) {
  const set = new Map();
  const bound = new WeakMap();
  return new Proxy(Object.create(Object.getPrototypeOf(target)), {
    get(_, key) {
      if (Object.prototype.hasOwnProperty.call(overrides, key)) return overrides[key];
      if (set.has(key)) return set.get(key);
      const v = target[key];
      if (typeof v !== 'function') return v;
      if (!bound.has(v)) bound.set(v, v.bind(target));
      return bound.get(v);
    },
    set(_, key, value) {
      set.set(key, value);
      return true;
    },
    has(_, key) {
      return Object.prototype.hasOwnProperty.call(overrides, key) || set.has(key) || key in target;
    },
  });
}

/** One editor view's part of the stage (EditorStage.view). */
class StageView {
  constructor(stage, { canvas = null, scene = null, camera = null, shadow = null, pixelRatio = () => Math.min(globalThis.devicePixelRatio || 1, 1.5), grade = true, env = true, keyDir = null, blueprint = false, dof = null } = {}) {
    this.stage = stage;
    this.canvas = canvas ?? document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.scene = scene;
    this.camera = camera;
    this.shadow = shadow;
    this.ratio = pixelRatio;
    this.grade = grade;
    this.env = env;
    this.keyDir = keyDir;
    this.rimDir = null;
    this.blueprint = !!blueprint;
    // (WP-PORTRAIT: its lens for the depth of field, render/depthOfField.js parseDofParams's with on set; null: none)
    this.dof = dof;
    this.css = [this.canvas.width, this.canvas.height];
    this.raf = 0;
    const R = stage.renderer;
    const v = this;
    // the shared renderer as this view sees it (WebGL2: three's methods are closures over the one renderer; WebGPU: they
    // are its class's, on `this`, so rendererFacade binds them to the one renderer: WP-GPUSWITCH2)
    const own = {
      domElement: { value: this.canvas },
      setSize: { value: (w, h) => v.setSize(w, h) },
      setPixelRatio: { value: (k) => ((v.ratio = k), v.setSize(...v.css)) },
      getPixelRatio: { value: () => v.pixelRatio() },
      getSize: { value: (t = new THREE.Vector2()) => t.set(v.css[0], v.css[1]) },
      getDrawingBufferSize: { value: (t = new THREE.Vector2()) => t.set(v.canvas.width, v.canvas.height) },
      // (into a render target as three draws; to the screen: drawn and copied into this view's canvas)
      render: { value: (scene, camera) => (R.getRenderTarget() ? v.renderTarget(scene, camera) : stage.draw(v, scene, camera)) },
      setAnimationLoop: { value: (fn) => v.setAnimationLoop(fn) },
      dispose: { value: () => v.dispose() },
      forceContextLoss: { value: () => {} },
    };
    if (stage.webgpu) {
      // (renderAsync as render: the frame copied out in the same task, before WebGPU presents and clears its canvas)
      own.renderAsync = { value: async (scene, camera) => this.renderer.render(scene, camera) };
      this.renderer = rendererFacade(R, Object.fromEntries(Object.entries(own).map(([k, d]) => [k, d.value])));
    } else this.renderer = Object.create(R, own);
  }
  /** The blueprint view (the film's blueprint style over this view's picture) on or off. */
  setBlueprint(on = true) {
    this.blueprint = !!on;
    return this.blueprint;
  }
  pixelRatio() {
    return typeof this.ratio === 'function' ? this.ratio() : this.ratio;
  }
  /** Its size on the screen (CSS px): its canvas's drawing buffer that times its pixel ratio. */
  setSize(w, h) {
    this.css = [w, h];
    const k = this.pixelRatio();
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    if (this.canvas.width !== W) this.canvas.width = W;
    if (this.canvas.height !== H) this.canvas.height = H;
  }
  render(scene = this.scene, camera = this.camera) {
    this.stage.draw(this, scene, camera);
  }
  /** Into the render target set (the camp's monitors): lit by the studio too, as three draws it. */
  renderTarget(scene, camera) {
    const S = this.stage;
    if (S.studio.parent !== scene) S.prepare(this, scene, camera);
    S.renderer.render(scene, camera);
  }
  /** fn(t) each frame while set (null: stopped), as three's setAnimationLoop. */
  setAnimationLoop(fn) {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!fn) return;
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop);
      fn(t);
    };
    this.raf = requestAnimationFrame(loop);
  }
  dispose() {
    this.setAnimationLoop(null);
    this.stage.views.delete(this);
    const sc = this.lastScene ?? this.scene;
    if (sc && this.stage.studio.parent === sc) sc.remove(this.stage.studio);
  }
}

let STAGE = null;
/** What prepareEditorStage opened for the next stage made (taken once), and its record (stageGpu). */
let OPENED = null;
let REC = null;
/** The one editor stage (made the first time it is asked for). */
export function editorStage() {
  if (!STAGE || STAGE.disposed) {
    // (the WebGL2 path chosen: nothing opened, its record given for S.gpu)
    STAGE = new EditorStage(OPENED ?? REC);
    OPENED = null;
  }
  return STAGE;
}

/**
 * The stage's path chosen before it is made (WP-GPUSWITCH): surface 'stage' (the editor's, main.js) or 'faces'
 * (human.html), its choice read from render/gpuChoice.js (?stagegpu= over it). WebGL2 chosen: nothing opened now (the
 * stage made as ever when first asked for). WebGPU: the renderer opened and initialised now, its node materials loaded,
 * WebGL2 where there is none. o: { search, storage, nav, loadWebGPU, makeWebGL } (the tests'). → the path's record
 * ({ path, want, from, reason, auto, surface }; the stage made already: its own).
 */
export async function prepareEditorStage(surface = 'stage', o = {}) {
  if (STAGE && !STAGE.disposed) return STAGE.gpu;
  const pick = stageSetting(surface, { search: o.search ?? globalThis.location?.search ?? '', storage: o.storage ?? globalThis.localStorage });
  const rec = { path: 'webgl', want: 'webgl', from: 'default', reason: '', auto: null, surface };
  const w = gpuWanted(pick);
  if (w.want === 'webgl') return (OPENED = null), (REC = { ...rec, from: w.from, label: 'WebGL2' });
  const canvas = o.canvas ?? document.createElement('canvas');
  canvas.width = canvas.height = 1;
  // (no WebGPU: no renderer made here; the stage makes its WebGL2 one on a canvas of its own, as ever)
  const open = await openRenderer(canvas, { antialias: true, preserveDrawingBuffer: true }, { ...pick, nav: o.nav, loadWebGPU: o.loadWebGPU, makeWebGL: async () => null, onWebGPU: (r, W) => setWebGPUModule(W) });
  if (open.path !== 'webgpu') console.warn(`the editor's stage (${surface}): WebGL2 drawn:`, open.reason);
  const nodes = open.path === 'webgpu' ? await (o.loadNodes ?? (() => Promise.all([import('./tslMaterials.js'), import('./pbr.js'), import('./tslSkinSSS.js')]).then(([T, B, K]) => ({ ...T, PBR_NAMES: B.PBR_NAMES, StageNodeSSS: K.StageNodeSSS }))))() : null;
  OPENED = { ...open, surface, nodes };
  return (REC = { ...rec, path: open.path, want: open.want, from: open.from, reason: open.reason, auto: open.auto ?? null, label: open.renderer ? rendererLabel(open.renderer) : 'WebGL2' });
}

/** The stage's path: the stage's own record once made, else what prepareEditorStage chose (null: neither yet). */
export const stageGpu = () => (STAGE && !STAGE.disposed ? STAGE.gpu : REC);
/** The stage if made (else null): the measures. */
export function stageIfMade() {
  return STAGE && !STAGE.disposed ? STAGE : null;
}
/** The editor gone: the stage's renderer, its views, its pictures' queue freed. */
export function disposeEditorStage() {
  STAGE?.dispose();
  STAGE = null;
}
