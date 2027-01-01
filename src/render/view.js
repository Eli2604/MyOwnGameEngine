import * as THREE from 'three';
import { AB } from '../sim/activity.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VoxelRenderer } from './voxels.js';
import { crewHooks } from './frigateCrew.js';
import { installAsyncCompile } from './asyncCompile.js';
import { installVelocity, velocityFrame } from './velocity.js';
import { applyShaderChecks } from './shaderChecks.js';
import { installStableShaderText } from './shaderText.js';
import { shaderStatsOn, installShaderStats } from './shaderStats.js';
import { isWebGPU, gpuInfo, gpuClassFrom, maxTextures, parallelCompile, programReady, makePMREM, rendererLabel } from './gpuAdapter.js';
import { fitLightCounts, overBudget } from './textureUnits.js';
import { seaEyeStep } from './seaEye.js';
import './lightLoops.js'; // (the point lights' loop kept a loop: every lit shader a fraction of the size)
import { ProbeGI } from './probeGI.js'; // (FEAT-343, AAA A4: the voxel irradiance probes, read by every lit material)
import { FlameRenderer, sceneWhite, flameAdapt, SMOKE_LIT } from './flames.js';
import { SmokeRenderer } from './smoke.js';
import { RainRenderer } from './rain.js';
import { SprayRenderer } from './spray.js';
import { DebrisRenderer } from './debris.js';
import { WorldSurface } from './worldSurface.js';
import { PostFX } from './post.js';
import { resolveTone } from './toneCurve.js';
import { lookNamed } from '../cinema/filmLook.js';
import { installSkinSSS } from './skinSSS.js';
// (FEAT-346, AAA A12: the sun's near cascades, the contact shadows, the cards' shadow pools)
import { NearCascades, CASCADES_INSTALLED } from './shadowCascades.js';
import { installContactShadows } from './contactShadows.js';
import { setCardShadows } from './cardShadows.js';
import { HairOpacityMap } from './hairOpacity.js';
import { FigureShadowMap } from './figureShadow.js';
import { bakePBR, pbrTick, setPBRQuality } from './pbr.js';
import { setMaterialQuality, setMaterialWeather } from './materials.js';
import { presetOf, AUTO_BEST, QUALITY_LEVELS, governFrame, governReset, gpuClass, startLevel, cameraCut, CUT } from './quality.js';
import { applyQualityKnobs } from './qualityApply.js';
import { setFaceView } from '../operator/faceAnim.js';
import { EYE_VIEW, eyeProbeWanted, bindEyeProbe } from '../operator/eyeAim.js';
import { VolumeRenderer } from './volume.js';
import { ParticleSystem, setSharedParticles } from './particles.js';
import { setFlameGain } from './flameLook.js';
import { MarkerRenderer } from './markers.js';
import { edgeGround, edgeMaterial, setEdgeFade, shoreSkirt, edgeRing } from './edgeGround.js';
import { farLand } from './farLand.js';
import { PuddleRenderer } from './puddles.js';
import { IceRenderer } from './ice.js';
import { TorchRenderer } from './torches.js';
import { OssuaryRenderer } from './ossuary.js';
import { VehicleRenderer } from './vehicles.js';
import { FlightRenderer } from './flights.js';
import { HeliRenderer } from './helis.js';
import { TankFx } from './tankFx.js';
import { ImpactFx } from './impactFx.js';
import { HailRenderer } from './hail.js';
import { SpellFx } from './spellFx.js';
import { ZoneFx } from './zoneFx.js';
import { BodyHarmFx } from './bodyHarmFx.js';
import { SpellAreas } from './spellAreas.js';
import { PassThroughRenderer } from './passThrough.js';
import { TyreRenderer } from './tyres.js';
import { timeRateAt } from '../sim/timeZones.js';
import { PropsRenderer } from './props.js';
import { installPartFrames } from './cableFollow.js';
import { WebRenderer } from './webs.js';
import { ClimbRockRenderer } from './climbRock.js';
import { LitterRenderer } from './litter.js';
import { RainPuddleRenderer } from './rainPuddles.js';
import { UnderseaDressing } from './underseaDressing.js';
import { CenoteRenderer } from './cenote.js';
import { updateClouds, CloudRenderer, setCloudLight, setCloudFlash, CLOUD_UNIFORMS } from './clouds.js';
import { cloudCover, stormCoreNear } from '../sim/clouds.js';
import { nightLook, exposureAt } from './nightLight.js';
import { flashEnvelope, flashLight, flashExposure } from './lightningFlash.js';
import { FogBankRenderer, fogAt, TREE_MAT } from './weatherZones.js';
import { gatherLamps, VFOG_RULES } from './froxelFog.js';
import { voxelDecals } from './decals.js';
import { LampRenderer } from './lamps.js';
import { SceneLightRenderer } from './sceneLights.js';
import { BEAM_UNIFORMS, BEAM_SMOKE, beamScatter, setBeamTier, smokeIn } from './lightBeams.js';
import { SurveilRenderer } from './surveil.js';
import { CommandWallRenderer } from './commandWall.js';
import { LaserRenderer } from './laser.js';
import { SoldierFx } from './soldierFx.js';
import { fxOf } from './quality.js';
import { CatapultRenderer } from './catapult.js';
import { FlowerRenderer } from './flowers.js';
import { GroundCoverRenderer } from './groundCover.js';
import { WindowRenderer } from './windows.js';
import { setEdgeDecalTier } from './edgeDecals.js'; // (FEAT-366: the edge decals' tier, near only)
import { BuildingTrim } from './buildingTrim.js'; // (FEAT-345, AAA A13: the buildings' sills, frames, fascia, the rooms behind the glass)
import { GlassLight } from './glassLight.js';
import { updateGlassRain } from './glassRain.js';
import { ShardRenderer } from './shards.js';
import { AnatomyVision } from './anatomyVision.js';
import { DoorRenderer } from './doors.js';
import { TreeRenderer } from './trees.js';
import { pickScene } from './pick.js';
import { vehiclePicker } from './pickVehicles.js';
import { BloodRenderer } from './blood.js';
import { BrassRenderer } from './brass.js';
import { CloseCombatRenderer } from './closeCombat.js';
import { Ocean, shipFoamOf, SEA_WAVES } from './ocean.js';
import { Caustics } from './caustics.js';
import { ArchipelagoRenderer } from './archipelago.js';
import { VolcanoRenderer } from './volcano.js';
import { WaterworksRenderer } from './waterworks.js';
import { WaterForceRenderer } from './waterForce.js';
import { FloatRenderer } from './floats.js';
import { uploadAhead } from './uploadAhead.js';
import { VoyageRenderer } from './voyages.js';
import { CarRenderer } from './cars.js';
import { CityLifeRenderer } from './cityLife.js';
import { CityMarks } from './cityMarks.js';
import { CityProps } from './cityProps.js';
// (FEAT-467: the ambulances' stretchers, the fire crews' hoses far and their water near)
import { RescueGear, hoseSprays } from './rescueGear.js';
import { RouteProps } from './routeProps.js';
import { TransitRenderer } from './transit.js';
import { RouteTrafficRenderer } from './routeTraffic.js';
import { AirportsRenderer } from './airports.js';
import { TrainsRenderer } from './trains.js';
import { TerminalRenderer } from './terminal.js';
import { GateRenderer } from './gates.js';
import { EnemyRenderer } from './enemies.js';
import { DragonRenderer } from './dragon.js';
import { DogRenderer } from './dogs.js';
import { setCoatSeason } from './furShade.js';
import { SeaLifeRenderer } from './seaLife.js';
import { CetaceanRenderer } from './cetaceans.js';
import { ShakeFxRenderer } from './shakeFx.js';
import { NatureFxRenderer } from './natureFx.js';
import { KrakenRenderer } from './kraken.js';
import { GiantSpiderRenderer } from './giantSpider.js';
import { MonkeyRenderer } from './monkeys.js';
import { ApeRenderer } from './apes.js';
import { SubmarineFx } from './submarine.js';
import { AnimalRenderer } from './animals.js';
import { InsectRenderer } from './insects.js';
import { SwarmRenderer } from './swarms.js';
import { insectWeather } from '../sim/insects.js';
import { ThreatMemory, swarmThreatSources } from '../sim/swarmThreats.js';
import { TreeDetailRenderer } from './treeDetail.js';
import { setBarkTier, setBarkWeather } from './barkLook.js';
import { setCrownTier } from './crowns.js';
import { WireRenderer } from './wire.js';
import { LooseRenderer } from './loose.js';
import { FountainJetRenderer } from './fountainJets.js';
import { FurnitureRenderer } from './furniture.js';
import { PhoenixRenderer } from './phoenix.js';
import { PatchRenderer } from './patches.js';
import { SnowRenderer } from './snow.js';
import { GroundMarksRenderer } from './groundMarks.js';
import { GroundDustRenderer } from './groundDust.js';
import { DustLayerRenderer } from './dustLayer.js';
import { setDustLayerTier } from '../sim/dustLayer.js';
import { setDustTier, setDustFocus } from '../sim/groundDust.js';
import { setDebrisTier } from '../sim/crush.js';
import { SandRenderer } from './sand.js';
import { SnowDriftRenderer } from './snowDrift.js';
import { ShoreRenderer } from './shore.js';
import { IvyRenderer } from './ivy.js';
import { WaveSprayRenderer } from './waveSpray.js';
import { windAt, weatherWind } from '../sim/wind.js';
import { BreathRenderer } from './breath.js';
import { CarWinterRenderer } from './carWinter.js';
import { TeaRenderer } from './tea.js';
import { SmithyRenderer } from './smithy.js';
import { MATERIALS } from '../sim/materials.js';
import { SNOW_COVER } from './archipelago.js';
import { HULL_SNOW } from './hull.js';
import { deriveWeather } from '../sim/weather.js';
import { skyState } from '../sim/sky.js';
import { SkyRenderer } from './sky.js';
import { skyLight, skyLightDir, skyLightColor, NIGHT_SKY_K } from './skyLight.js';
import { lod, projection } from './lod.js';
import { InlandWaterRenderer, WATER_UNIFORMS, setWaterWeather, setWaterSun, setWaterSea } from './waterSurface.js';
import { WaterFxRenderer } from './waterFx.js';
import { BubbleRenderer } from './bubbles.js';
import { WaterMirror } from './waterMirror.js';
import { Reflections } from './reflections.js';
import { StirrerRenderer } from './stirrers.js';
import { RopeRenderer } from './ropes.js';
import { SoftRenderer } from './softBodies.js';
import { BodyWeatherFx } from './bodyWeatherFx.js';
import { DetailCull } from './detailCull.js';
import { Culling, alwaysDrawn, eyeView } from './culling.js';
import { EdgeTrees, growTemplate } from './edgeTrees.js';
import { cursor } from '../sim/events.js';
import { RendererSet, renderersOf, gpuOf, sweepGpu, freeThing } from './rendererSet.js';
import { LightRig, RigPointLight } from './lightRig.js';

const SKY_CLEAR = new THREE.Color(0x8fb7dc);
const SKY_GREY = new THREE.Color(0x8d939a);
const SKY_FOG = new THREE.Color(0xb9bec2);
const SKY_STORM = new THREE.Color(0x3b434c);
// a town's glow by night: on the horizon and the clouds' undersides, and in the sky's light (render/nightLight.js)
const CITY_GLOW = new THREE.Color(0x3b2c20);
const CITY_GLOW_HEMI = new THREE.Color(0x8c7258);
// the night sky's own light (stars, airglow, the town's glow on the clouds): what the ground has with
// no moon up, as a moonlight's share; the sky's light by the sun's and the moon's height one rule with the clouds
// page's (render/skyLight.js, src/files/rules/skyLight.json; FEAT-492, WP-PAGESCENES2)
export { NIGHT_SKY_K };
// a fire's light at its own size (its spread) at most this × the daylight (render/view.js updateFireLight)
export const FIRE_NEAR = 1.5;
// a bolt's clock: at most this much of its flicker a frame (render/view.js updateBolts)
export const BOLT_STEP = 0.04;
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The hemisphere light's share kept with the image-based light on: 40 % by day (the environment
 * map carries the sky's light), all of it by night (dayF 0: the night sky's map lights next to nothing).
 */
export function iblHemiShare(dayF = 1) {
  const d = Math.max(0, Math.min(1, dayF));
  return 0.4 + 0.6 * (1 - d);
}

/**
 * Whether the sun's shadow map is drawn this frame: on, every `every` frames, and at once when the
 * fit's centre or size moved by a tenth of its size (st: kept between frames).
 */
export function shadowUpdate(st, on, every, centre, R) {
  if (!on) return false;
  st.n = (st.n ?? 0) + 1;
  const moved = st.R == null || Math.abs(st.R - R) > 0.1 * R || Math.hypot(st.x - centre.x, st.y - centre.y, st.z - centre.z) > 0.1 * R;
  if (every > 1 && !moved && st.n < every) return false;
  st.n = 0;
  st.R = R;
  st.x = centre.x;
  st.y = centre.y;
  st.z = centre.z;
  return true;
}

/** The sun's shadow covers the whole world when its texels there are at most this share of a voxel (shadowFit). */
export const SHADOW_WHOLE_TEXEL = 0.16;

/**
 * How big the sun's shadow map is fitted (PLAN3 DK): { R (m: half its side), whole (the whole world,
 * not round the camera's target) }. `fit` (m) is what the camera's distance asks for, `world` the
 * whole world's (its diagonal × 0.75), `map` the map's texels a side, `h` the voxel (m); st: kept
 * between frames.
 *
 * It followed the camera's distance smoothly (R = dist × 1.3 + 10): dollying in, the map shrank round
 * the target every frame, its texels with it (the shadows' edges swam), and what lay beyond it lost its
 * shadows (the far hills, the trees across the valley lit bright as the camera came down to the
 * ground, dark again going up). Now: where the whole world fits at a fine enough texel (a valley of
 * 1 m voxels on a 2048 map: 0.15 m) the map covers all of it and stays put; elsewhere its size goes
 * in steps of √2 down from the world's, growing at once when the view needs more and shrinking only
 * when it is well over a step too big (no flicker back and forth).
 */
export function shadowFit(st, fit, world, map, h) {
  if ((2 * world) / map <= SHADOW_WHOLE_TEXEL * h) {
    st.k = 0;
    return { R: world, whole: true };
  }
  const RK = (k) => Math.max(12, world / Math.SQRT2 ** k);
  let kMax = 0;
  while (RK(kMax + 1) > 12 && kMax < 24) kMax++;
  let want = 0;
  while (want < kMax && RK(want + 1) >= fit) want++;
  let k = st.k ?? want;
  if (RK(k) < fit) k = want; // (too small: grown at once)
  else if (RK(k) > fit * Math.SQRT2 * 1.15) k = want; // (well over a step too big: shrunk)
  st.k = k;
  return { R: RK(k), whole: false };
}

/**
 * (WP-EYES2, FEAT-494) the view's voxel world for the light at the eyes (operator/eyeAim.js eyeShadow): (x, y, z) in the
 * scene's world → solid (not air, not a fluid); inv the root's inverse (set each frame), step the voxel's size.
 */
function eyeSolidOf(view) {
  const inv = new THREE.Matrix4(), v = new THREE.Vector3();
  const f = (x, y, z) => {
    const w = view.world;
    v.set(x, y, z).applyMatrix4(inv);
    const i = w.voxelAt(v.x, v.y, v.z);
    return i >= 0 && w.mat[i] > 0 && !(MATERIALS[w.mat[i]]?.fluidity >= 0.95);
  };
  f.inv = inv;
  return f;
}
/** A light's shadow drawn or not, without changing its castShadow (that would recompile the shaders). */
function showShadow(l, on) {
  l.shadow.intensity = on ? 1 : 0;
  l.shadow.autoUpdate = on;
}

/**
 * An object whose matrices (its own and all under it) are not updated while it is hidden, and
 * all of them again the frame it is shown (View.skipHiddenMatrices). three.js goes down every
 * child every frame, drawn or not; matrixWorldAutoUpdate does not stop it.
 */
const LAZY = new WeakSet();
const updateMatrixWorld = THREE.Object3D.prototype.updateMatrixWorld;
export function lazyMatrices(o) {
  if (LAZY.has(o) || o.isLight || o.isRigLight || o.isCamera) return;
  LAZY.add(o);
  o.updateMatrixWorld = function (force) {
    if (!this.visible) {
      this.userData.matricesStale = true;
      return;
    }
    if (this.userData.matricesStale) {
      this.userData.matricesStale = false;
      force = true;
    }
    updateMatrixWorld.call(this, force);
  };
}

/**
 * How many places left are kept built (their surface, props, crews and so their shader programs):
 * the tier's (render/quality.js keepPlaces: none on the lowest), never under the floor something
 * playing asks for (the intro movie: its docks kept while it is at sea, so a jump back to them does
 * not mesh and compile them again: 80-110 s on the laptop with the ladder down at the lowest).
 */
export function keptPlaces(tier = 0, floor = 0) {
  return Math.max(tier ?? 0, floor ?? 0);
}

/** How lit the background compile's plain stand-ins are drawn (0..1: render/asyncCompile.js opts.light): by the sky's and the sun's light now. */
export function standInLight(hemi = 1, sun = 1) {
  return Math.min(1, 0.45 * (hemi ?? 1) + 0.4 * (sun ?? 1));
}

/** Owns the three.js scene and all renderers of the simulation state. */
export class View {
  /**
   * opts.renderer: one made already (render/gpuPath.js openRenderer: WebGL2, or WebGPU behind ?gpu=webgpu / Graphics ›
   * Renderer; FEAT-332), opts.gpu: what openRenderer said of it ({ path, want, from, reason }); opts.nodes: the WebGPU
   * path's modules (render/tslMaterials.js, render/nodePost.js), loaded by main.js. Without them: WebGL2, as ever.
   */
  constructor(canvas, opts = {}) {
    this.ocean = new Ocean();
    this.archSpec = null; // the island group round the zone (set by main.js), and the zone's place in it
    this.zoneOrigin = null;
    this.renderer = opts.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true });
    // (three's shader error check by the rules: on under the dev server, off in a built page; render/shaderChecks.js, WP-RIGLOAD)
    applyShaderChecks(this.renderer);
    // (every program's text the same from one load to the next, its SHADER_NAME line the same: the browser's GPU shader
    // cache keyed by the text keeps it; installed first, under the velocity's and ?shaderStats's hooks; WP-SHADERCACHE)
    installStableShaderText(this.renderer);
    // (the WebGPU path: render/gpuPath.js; the GL-only features are skipped on it, render/gpuAdapter.js)
    this.webgpu = isWebGPU(this.renderer);
    // (?shaderStats=1: each program's name, sizes and compile time logged, render/shaderStats.js, WP-SHADERCOST; fire.shaderStats() the table)
    this.shaderStats = !this.webgpu && shaderStatsOn() ? installShaderStats(this.renderer) : null;
    this.gpu = { path: this.webgpu ? 'webgpu' : 'webgl', want: opts.gpu?.want ?? 'webgl', from: opts.gpu?.from ?? 'default', reason: opts.gpu?.reason ?? '', auto: opts.gpu?.auto ?? null, owner: opts.gpu?.owner ?? 'play', label: '' };
    this.nodes = this.webgpu ? opts.nodes : null;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // the velocity target every program writes beside its colour, for the temporal AA (render/velocity.js, render/taa.js;
    // FEAT-339): the WebGL path's; ?taa=0 leaves the TAA off (the tier's SMAA/FXAA), the velocity still written
    // (not where the renderer cannot draw it: no float colour buffers; the TAA then off, render/post.js taaWhyNot)
    if (!this.webgpu) installVelocity(this.renderer);
    const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
    this.taaUrlOff = qs.get('taa') === '0';
    // (the look bench's page, ?bench=: the TAA's history the average of one jitter cycle after the view stops, then held)
    this.taaBench = qs.has('bench');
    this.taaOff = this.taaUrlOff;
    this.renderer.shadowMap.enabled = true;
    // (PCF: its radius, set by the quality, softens the shadows; PCFSoft's kernel is fixed)
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    // the tone curve (render/toneCurve.js, FEAT-371): ACES above unless ?tone=, a film look or Graphics › Tone curve choose
    // another (applyTone, each frame); the eye's exposure kept apart from the curve's mid-grey factor (setExposure)
    this.exposure = 1;
    this.toneUrl = qs;
    this.toneSetting = null; // (main.js: the Graphics setting)
    this.tone = null;
    this.applyTone();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);
    // (the renderer's own canvas: the one asked for, or its fresh copy where WebGPU fell back: render/gpuPath.js)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement ?? canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    this.root = new THREE.Group(); // world coordinates: origin at the grid corner
    this.scene.add(this.root);

    this.hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a3f30, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    // the voxel irradiance probes (FEAT-343, AAA A4: render/probeGI.js): their grid in the scene on every tier (a switch compiles nothing);
    // on WebGPU the grid is read by the node materials (render/tslLook.js probeGI), not put in the scene (three's node lights would take it for a light)
    this.probeGI = new ProbeGI(this.webgpu ? null : this.scene);
    if (this.webgpu) this.nodes?.setProbeGrid?.(this.probeGI.grid);
    // the sky by the time of day: the dome, the stars, the moon (render/sky.js; outdoors)
    this.skyR = new SkyRenderer(this.scene);
    for (const o of [this.skyR.dome, this.skyR.moon]) o.userData.noAO = true;
    // the clouds as a volume, on the levels that have them (render/clouds.js; setQuality)
    this.clouds = new CloudRenderer(this.renderer);
    this.skyR.clouds = this.clouds;
    // every dynamic light from one fixed pool, made now at the start tier's counts and never more:
    // what wants light (the fire, the torches, lamps, flashes, lanterns) asks for it (render/lightRig.js)
    this.fireLight = new RigPointLight(0xff8a3a, 0, 0, 1.6);
    this.fireLight.priority = 3; // (the fire's light first)
    this.root.add(this.fireLight);
    // lights for wall torches and similar small flames (the nearest few get one)
    this.torchLights = [];
    for (let k = 0; k < 8; k++) {
      const l = new RigPointLight(0xffd2a0, 0, 10, 1.7);
      this.root.add(l);
      this.torchLights.push(l);
    }
    this.dark = false;
    this.aoOn = true; // ambient occlusion
    // adaptive quality: slow frames (no graphics card: rendering in software) step the
    // resolution, ambient occlusion and shadows down, fast ones step them back up
    this.adaptive = true;
    this.quality = { level: AUTO_BEST, t0: null, slowFor: 0, fastFor: 0, base: Math.min(window.devicePixelRatio || 1, 2) };
    {
      // (the GPU's name: WEBGL_debug_renderer_info, or WebGPU's adapter info and type: render/gpuAdapter.js)
      const info = gpuInfo(this.renderer);
      // (auto starts by the GPU: high on a discrete one, medium on an integrated one or none: render/quality.js)
      this.gpuClass = gpuClassFrom(info, gpuClass);
      this.gpu.label = rendererLabel(this.renderer);
      this.softwareGpu = this.gpuClass === 'software';
      this.quality.level = startLevel(this.gpuClass);
    }
    // (the material library's tier before the renderers make theirs: its maps are chosen when a material is made, render/materials.js)
    setMaterialQuality(presetOf(this.quality.level));
    // (made at the start tier's counts: the most this session uses; a tier change uses fewer or more of them, never makes any)
    // (its shadow slots fitted to the GPU's texture units: every lit program has every shadow map, render/textureUnits.js, FEAT-280)
    // (the near cascades' atlas, made at the same start tier in setQuality, is one more map in every lit program: on the
    // 780M the terrain asked for 17 with it, FEAT-346)
    const startP = presetOf(this.quality.level);
    const nearMaps = !this.webgpu && CASCADES_INSTALLED && startP.cascades?.near > 0 ? 1 : 0;
    this.lightRig = new LightRig(this.scene, this.camera, { space: this.root, counts: fitLightCounts(startP.lights, maxTextures(this.renderer), undefined, nearMaps) });
    this.torchShadows = true;

    // pushed back in depth so it never fights with the ground surface of the grid (flicker)
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x5b5236, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    this.groundPlane = new THREE.PlaneGeometry(1, 1);
    this.ground = new THREE.Mesh(this.groundPlane, groundMat);
    this.groundPlain = groundMat;
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.root.add(this.ground);

    this.voxels = new VoxelRenderer(this.root);
    this.torches = new TorchRenderer(this.root); // wall torches as objects
    this.ossuary = new OssuaryRenderer(this.root); // walls built of skulls and bones
    this.vehicles = new VehicleRenderer(this.root); // the parked jet
    this.flights = new FlightRenderer(this.root); // flights of jets in formation (ai/flight.js)
    this.helis = new HeliRenderer(this.root); // helicopters (ai/helicopter.js)
    this.spellFx = new SpellFx(this.root); // the spells cast: the staff's glow, bolts, swirling clouds (ai/magic.js)
    this.zoneFx = new ZoneFx(this.root); // gravity and time zones: their shimmering edge, trails, crawling rounds, drops and globes (render/zoneFx.js)
    this.spellAreas = new SpellAreas(this.root); // the spells' circles and areas on the ground, their fluid edge (render/spellAreas.js)
    this.passFluid = new PassThroughRenderer(this.root); // a wall made fluid by the pass-through spell (render/passThrough.js, sim/passThrough.js)
    this.passFluid.setTier(this.preset?.name ?? presetOf(this.quality?.level ?? 1).name);
    this.bodyHarm = new BodyHarmFx(this.root); // severed parts and stumps, crushed and burning men, the unseen's shimmer, your senses (render/bodyHarmFx.js)
    this.tankFx = new TankFx(this.root); // a tank gun's tracers, muzzle blasts and impacts (sim/tankGun.js)
    this.impactFx = new ImpactFx(this.root); // what a bullet throws out of what it strikes: sparks, dust, chips, splinters, dirt, water (sim/ballistics.js)
    this.props = new PropsRenderer(this.root); // masts, radars, deck detail
    this.webs = new WebRenderer(this.root); // spider webs, close up (sim/webs.js)
    this.climbRocks = new ClimbRockRenderer(this.root); // climbing rocks, their faces fine (models/climbRock.js)
    this.litter = new LitterRenderer(this.root); // fallen leaves and petals, flying and lying (sim/foliage.js)
    this.undersea = new UnderseaDressing(this.root); // kelp, sea grass and coral standing on their beds (the CW grounds)
    this.cenoteR = new CenoteRenderer(this.root); // a cenote's roots and vines, the pours over its lip, the sun in its pool (render/cenote.js; PLAN3 EZ)
    this.rainPuddles = new RainPuddleRenderer(this.root); // rain water standing on the ground (sim/rainPuddles.js)
    this.windowsR = new WindowRenderer(this.root); // windows: frames, panes, shards (sim/windows.js)
    this.trimR = new BuildingTrim(this.root); // the voxel buildings' trim by rule and the rooms behind their windows (render/buildingTrim.js)
    this.glassLight = new GlassLight(this.root); // the sun through the windows' glass on the floor, its shafts in dusty or misty air (PLAN3 DM)
    this.flowersR = new FlowerRenderer(this.root); // flowers on the ground (models/vegetation.js)
    this.coverR = null; // mushrooms, grass tufts, wildflowers (sim/groundCover.js; made with the trees' wind, below)
    this.catapultR = new CatapultRenderer(this.root); // catapults: the arm, the bolt, the rope (sim/catapult.js)
    this.soldierFx = new SoldierFx(this.root); // laser designators' beams and dots, signal and illumination flares, glass breakers (render/soldierFx.js)
    this.laserR = new LaserRenderer(this.root); // the laser cutter's beam and sparks, charges on walls (sim/laserCutter.js, sim/acts.js)
    this.lampsR = new LampRenderer(this.root); // flood lights and alarms (sim/alarms.js)
    this.sceneLights = new SceneLightRenderer(this.root); // scene lights (library/models/light.json)
    // every reflecting surface by its distance: planar close up, the probe nearer, the sky's map far off (render/reflections.js, PLAN3 EQ)
    this.reflections = new Reflections(this.renderer);
    this.surveilR = new SurveilRenderer(this.root, this); // security cameras, mirrors, the monitor wall's feeds (sim/surveil.js)
    this.commandWallR = new CommandWallRenderer(this.root, this); // the command post's monitor wall: the headcams (ai/intel.js feeds)
    this.fogBanks = new FogBankRenderer(this.root); // weather zones' fog lying in the valleys (render/weatherZones.js)
    this.shards = new ShardRenderer(this.root); // glass shards falling from a broken pane
    this.vision = new AnatomyVision(this.root); // x-ray (bones) or echo (vessels, organs) through people
    this.doors = new DoorRenderer(this.root); // doors drawn as doors
    this.trees = new TreeRenderer(this.root); // trees: bark and leaves
    this.props.windU = this.trees.windU; // (objects of the library that sway in it: render/statue.js)
    this.volcanoes = new VolcanoRenderer(this.root); // volcanoes: basalt cones, glowing craters
    this.waterworks = new WaterworksRenderer(this.root); // waterfalls, rivers, water wheels (sim/river.js)
    this.waterForceR = new WaterForceRenderer(this.root, this.waterworks); // buckets, butts and troughs with their water, spouts' streams, sluice gates (sim/waterForce.js)
    this.floats = new FloatRenderer(this.root); // rowing boats afloat (sim/buoyancy.js)
    this.voyages = new VoyageRenderer(this.root); // voyages' boats out of this place, their camps' gear (src/world/transport/sea/voyages.js)
    this.cars = new CarRenderer(this.root); // cars on the move (sim/cars.js): wheels turning and steering
    this.cars.reflections = this.reflections; // (their mirrors' glass: render/carMirrors.js)
    this.tyresR = new TyreRenderer(this.root); // the tyres squashed close up, a rim's sparks, the spike strips (render/tyres.js, sim/tyres.js)
    this.tyresR.setTier(this.preset?.name ?? presetOf(this.quality?.level ?? 1).name);
    this.cityLife = new CityLifeRenderer(this.root); // a city's residents far off, its traffic, its lights (src/world/life/life.js)
    this.cityMarks = new CityMarks(this.root); // its road markings, as decals (render/cityMarks.js)
    this.cityProps = new CityProps(this.root); // its street furniture, modelled (render/cityProps.js)
    this.rescueGear = new RescueGear(this.root); // the stretchers and the hoses' plain paths (render/rescueGear.js, FEAT-467)
    this.routeProps = new RouteProps(this.root); // the routes' showcase objects: streetlights, bus stops, stations, signs (render/routeProps.js)
    this.transit = new TransitRenderer(this.root); // the scene's lines running: buses, trams, trains, ferries by their timetables (src/world/transport/routes/service.js)
    this.routeTraffic = new RouteTrafficRenderer(this.root); // the traffic on the routes: each road's density over the day and its mix (render/routeTraffic.js, world/transport/routes/flow.js)
    this.airports = new AirportsRenderer(this.root); // airports laid out, air routes at their height, the flights through their phases (render/airports.js, src/world/transport/air/)
    this.trains = new TrainsRenderer(this.root); // the railway's trains running (src/world/transport/rail/trains.js), the level crossing's lane cars
    this.terminal = new TerminalRenderer(this.root); // a container terminal at work: cranes, straddle carriers, boxes (src/world/transport/port/terminal.js)
    this.gates = new GateRenderer(this.root); // gate arms swinging (sim/gates.js)
    this.blood = new BloodRenderer(this.root); // blood, bullet holes, shots
    this.brass = new BrassRenderer(this.root); // spent cases and dropped magazines, the bullet cam's round (sim/brass.js, sim/camRound.js)
    this.closeCombat = new CloseCombatRenderer(this.root); // knives and pistols on the floor (sim/closeCombat.js, PLAN3 ES)
    this._camLocal = new THREE.Vector3();
    // flames and the extinguisher jet are drawn in a separate overlay pass (after the volumetric smoke)
    this.overlay = new THREE.Scene();
    // the one particle system (render/particles.js): every effect's flames, embers, sparks, flashes, smoke,
    // steam, dust, drops, spray, chips emit into it; drawn in the overlay, soft against the scene's depth
    this.particles = new ParticleSystem(this.overlay, { level: presetOf(this.quality.level).name });
    this.particles.scene = this.scene;
    setSharedParticles(this.particles);
    this.flames = new FlameRenderer(this.overlay, 16000, { particles: this.particles });
    this.smoke = new SmokeRenderer(this.root);
    this.rain = new RainRenderer(this.root);
    this.hail = new HailRenderer(this.root); // hail falling, bouncing, rolling round the eye (sim/hail.js, PLAN3 BQ)
    this.spray = new SprayRenderer(this.overlay);
    // (the WebGPU path: the overlay drawn inside the scene's pass, its particles by their TSL port behind the scene's depth: render/tslFx.js)
    if (this.webgpu) this.scene.add(this.overlay);
    this.debris = new DebrisRenderer(this.root);
    // the voxel world as smooth, textured surfaces (render/worldSurface.js; the cubes are this.voxels)
    this.surface = new WorldSurface(this.root);
    this.volume = new VolumeRenderer(this.renderer);
    this.markers = new MarkerRenderer(this.root);
    this.markers.flames = this.flames;
    this.patches = new PatchRenderer(this.root); // fine detail close up: candles (sim/patches.js)
    this.puddles = new PuddleRenderer(this.root);
    this.ice = new IceRenderer(this.root); // ice on the water (sim/ice.js)
    this.inland = new InlandWaterRenderer(this.root); // the surface of ponds, lakes, the canal (render/waterSurface.js)
    this.caustics = new Caustics(); // the light's net under the water and its flicker over it, on every lit material (render/caustics.js, FEAT-370)
    this.waterFx = new WaterFxRenderer(); // the waves of bodies moving through the water, the blood in it (render/waterFx.js)
    this.bubbles = new BubbleRenderer(this.root); // the air under water rising (sim/waterBody.js w.bubbles), a breath's patches on the surface
    this.bubbles.setTier(this.preset?.name ?? presetOf(this.quality?.level ?? 1).name);
    // water's reflection (the scene mirrored at its level) and refraction (the scene behind it bent) (render/waterMirror.js)
    this.waterMirror = new WaterMirror(this.renderer);
    this.setWaterReflections('planar');
    this.stirrers = new StirrerRenderer(this.root); // whirlpools, wind hoses, wind jets (sim/stirrers.js)
    this.snow = new SnowRenderer(this.root); // snow lying (sim/snow.js)
    this.groundMarks = new GroundMarksRenderer(this.root); // ruts, berms, tracks, prints, wheel spray, boats' wakes (sim/groundMarks.js)
    this.groundDustR = new GroundDustRenderer(this.root); // the dust off the ground as a lit volume (sim/groundDust.js)
    this.dustLayerR = new DustLayerRenderer(this.root); // dust, sand and snow settled on things: live close up, baked far off (sim/dustLayer.js)
    this.sandR = new SandRenderer(this.root); // wind-blown sand: grains skimming, ripples, drifts (sim/sand.js)
    this.snowDriftR = new SnowDriftRenderer(this.root); // blowing snow: a ground blizzard, spindrift off the crests (sim/snowDrift.js)
    this.waveSpray = new WaveSprayRenderer(this.root); // the spray the waves throw off what stands in the sea (sim/waveSpray.js)
    this.breath = new BreathRenderer(this.root); // breath that shows in the cold
    this.bodyWx = new BodyWeatherFx(this.root); // the weather on the people and animals: wet, mud, snow, sweat, wind; drips (sim/bodyWeather.js)
    this.carWinter = new CarWinterRenderer(this.root); // the cars' frost, snow, misted glass and exhaust plumes (sim/carWinter.js, sim/exhaust.js)
    this.tea = new TeaRenderer(this.root); // cups of tea and their steam (sim/tea.js)
    this.smithy = new SmithyRenderer(this.root, this.flames); // a smith at his forge, the blade, the bellows, the shop (sim/smithy.js)
    this.enemies = new EnemyRenderer(this.root, this.flames);
    // (the figures' shaders compiled ahead, for the composer's pass (the scene is drawn into its target at
    // every quality, render/quality.js: never straight to the screen, which was another program each): render/enemies.js warmUp)
    // (three's compileAsync polls each material's program and throws, in a timer, once one of them
    // has no program any more — a material disposed meanwhile: its promise then never settles and
    // the figures stayed the stand-ins for good. Here a material without its program is done, and
    // after 60 s the wait ends anyway.)
    const compileAhead = (obj) => {
      const R = this.renderer;
      let mats;
      try {
        mats = R.compile(obj, this.camera, this.scene);
      } catch {
        return Promise.resolve(); // (compiled when first drawn, then)
      }
      const t0 = performance.now();
      return new Promise((resolve) => {
        const check = () => {
          try {
            for (const m of mats) {
              const prog = R.properties.get(m)?.currentProgram;
              if (!prog || prog.isReady()) mats.delete(m);
            }
          } catch {
            mats.clear(); // (whatever is left: compiled when first drawn)
          }
          if (!mats.size || performance.now() - t0 > 60000) resolve();
          else setTimeout(check, 10);
        };
        check();
      });
    };
    this.enemies.precompile = (obj) => {
      // (the WebGPU path: its pipelines are built as drawn, none polled here)
      if (this.webgpu) return Promise.resolve();
      const R = this.renderer, was = R.getRenderTarget();
      this.ensureComposer();
      R.setRenderTarget(this.composer.readBuffer);
      const job = compileAhead(obj);
      R.setRenderTarget(was);
      return job;
    };
    // (the same for what an area you are walking into will draw: prepareWorld, PLAN3 FU)
    this.precompile = this.enemies.precompile;
    // (with KHR_parallel_shader_compile the compile runs off the page's thread: wait for it, the
    // stand-ins drawn meanwhile; without it compileAsync may never settle, so not for long)
    this.enemies.precompileWait = parallelCompile(this.renderer) ? 90000 : 4000;
    // (WP-SHADERCOST: the warm-up's figure kept till his programs are in, render/enemies.js holdWarm: a material without a program is done)
    this.enemies.programReady = (m) => {
      const p = this.renderer.properties?.get?.(m)?.currentProgram;
      return !p || (p.isReady?.() ?? true);
    };
    // what is drawn with a new material waits (a frame or more) while its program compiles in the
    // background, instead of the page standing still for it (render/asyncCompile.js): a plain
    // stand-in of its colour meanwhile, the loading screen held till they are in (main.js
    // settleScene). On wherever the driver compiles in parallel (KHR_parallel_shader_compile);
    // ?asyncCompile=0 to compile as three does, each program when first drawn, the page waiting
    // (behind the loading screen the scene drawn every this many ms, not every frame: render; ?loadDraw=ms, 0 every frame)
    this.loadDrawMs = Number(new URLSearchParams(globalThis.location?.search ?? '').get('loadDraw') ?? 300) || 0;
    // (not on the WebGPU path: it watches WebGL's programs)
    this.asyncCompile = this.webgpu || /[?&]asyncCompile=0/.test(globalThis.location?.search ?? '') ? null : installAsyncCompile(this.renderer, { gate: (scene) => scene === this.scene, light: () => ({ hemi: this.hemi.intensity, sun: this.sun.intensity, env: this.scene.environment ? this.scene.environmentIntensity ?? 1 : 0 }) });
    // (the crews' and the yards' seamen alike: render/frigateCrew.js warmUp)
    // (a wall made fluid: its slab's program ahead; its voxels hidden once its program is ready: render/passThrough.js)
    this.passFluid.precompile = (obj) => this.enemies.precompile(obj);
    this.passFluid.ready = (m) => programReady(this.renderer, m);
    crewHooks.precompile = (obj) => Promise.race([this.enemies.precompile(obj), new Promise((r) => setTimeout(r, this.enemies.precompileWait))]);
    this.ropes = new RopeRenderer(this.root); // ropes and cables (ai/rope.js): fast ropes, ziplines, rappel ropes
    this.softs = new SoftRenderer(this.root); // soft bodies (sim/softBodies.js; PLAN3 FF): balloons, balls, jelly, a water bed, sandbags
    this.dragons = new DragonRenderer(this.root, this.flames);
    this.dogs = new DogRenderer(this.root); // working dogs: their fur, their gaits (render/dogs.js)
    this.animals = new AnimalRenderer(this.root); // cats, squirrels, rabbits, mice in fur, snakes in scales, birds in feathers: their gaits and acts (render/animals.js)
    this.dogs.shareLimp(this.animals.limp); // (a dog killed in play goes limp under the beasts' cap, in their physics world: render/beastLimp.js, WP-DOGLIMP)
    this.treeDetailR = new TreeDetailRenderer(this.root); // a tree close up: roots, fungi, climbers, moss, lichen, mistletoe, resin (render/treeDetail.js; PLAN3 FJ)
    this.insectsR = new InsectRenderer(this.root); // bees round the flowers and their hive, flies round the herds, the dung and the dead (render/insects.js)
    this.swarms = new SwarmRenderer(this.root); // insects and small fish schools painted on a terrain, posed in the GPU (render/swarms.js, PLAN3 HM d)
    this.seaLife = new SeaLifeRenderer(this.root); // sharks, fish schools, octopuses, jellyfish, crabs, rays; kelp, seagrass, coral (render/seaLife.js)
    this.cetaceans = new CetaceanRenderer(this.root); // dolphins and whales, their splashes, blows and rings (render/cetaceans.js)
    this.natureFx = new NatureFxRenderer(this.root); // a tsunami's flood, a meteor's fireball, a shower's streaks, a comet; the orbit camera shaken (render/natureFx.js, PLAN3 CZ)
    this.shakeFx = new ShakeFxRenderer(this.root); // the ground's tremble and the air's push on grass, trees and water; rotor wash spray, a water blast's dome and plume (render/shakeFx.js)
    this.kraken = new KrakenRenderer(this.root); // the kraken: its body, its arms, its suckers (render/kraken.js)
    this.giantSpiders = new GiantSpiderRenderer(this.root); // the forest's giant spider, its web, its cocoons (render/giantSpider.js)
    this.monkeys = new MonkeyRenderer(this.root); // monkeys in the trees: one skinned mesh for a troop (render/monkeys.js)
    this.apes = new ApeRenderer(this.root); // the great apes: sculpted, a troop behind its silverback (render/apes.js)
    this.subs = new SubmarineFx(this.root); // submarines, their torpedoes, bubbles and blasts; the sea from inside one and under it (render/submarine.js)
    this.wire = new WireRenderer(this.root); // wire on the walls' tops (render/wire.js)
    this.loose = new LooseRenderer(this.root); // what a dragon can snatch and throw (ai/dragonAir.js)
    this.fountainJets = new FountainJetRenderer(this.root); // the garden fountains' basins and nozzles from their file (render/fountainJets.js, FEAT-261)
    this.furnitureR = new FurnitureRenderer(this.root); // the furniture as bodies (sim/furniture.js)
    this.phoenixes = new PhoenixRenderer(this.root, this.flames);
    this.surfaceMode = 'smooth'; // or 'voxels' (Graphics › World surface)
    this.smokeMode = 'particles'; // or 'volumetric'
    this.flashLight = new RigPointLight(0xffd7a0, 0, 0, 1.4);
    this.flashLight.priority = 4; // (a blast's flash over everything else, while it lasts)
    this.root.add(this.flashLight);
    this.flash = null;
    this.raycaster = new THREE.Raycaster();
    this.fireLightOn = true;
    this.time = 0;
    // the material library's textures, baked once on the GPU (render/pbr.js), and the sky's light
    // as an environment map: both there before the first frame (a texture appearing later would
    // compile every lit shader again)
    this.pbrMs = 0;
    // (the WebGPU path: the layers baked by a small hidden WebGL2 renderer, read back into copies its node materials
    // sample, render/tslMaterials.js; the WebGL path bakes on its own renderer, as ever)
    this.pbrRenderer = this.webgpu ? this.initNodePath() : this.renderer;
    bakePBR(this.pbrRenderer, presetOf(this.quality.level).tex)
      .then((ms) => (this.pbrMs = ms))
      .catch((e) => console.warn('pbr bake failed', e));
    this.initEnvironment();
    this.registerRenderers();
    this.setQuality(this.quality.level);
    this.resize();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
  }

  /**
   * Every renderer registered once (render/rendererSet.js): a scene change sets each its world in this
   * order (setWorld(w), or clear() for one re-pointed through its update), the view's dispose frees
   * them all. The steps between them (the props' sun, the ground cover and shore made when first
   * needed, the dust's tier) are steps of the set, in their place. A renderer added to the view is
   * found here by itself (renderersOf: its fields with update, setWorld or dispose), after the ordered ones.
   */
  registerRenderers() {
    const R = (this.renderers = new RendererSet());
    const plain = (...names) => names.forEach((k) => R.add(k, this[k]));
    const none = () => {};
    plain('voxels', 'torches', 'ossuary', 'vehicles', 'flights', 'helis', 'shakeFx', 'natureFx', 'tankFx');
    // (your shield bubble: the player's mage, not a world enemy, follows where you stand: render/spellFx.js)
    R.add('spellFx', this.spellFx, { setWorld: (w) => this.spellFx.setWorld(w, this.playerMageFound?.() ?? null) });
    plain('zoneFx', 'spellAreas', 'passFluid');
    R.add('props', this.props, {
      setWorld: (w) => {
        this.props.sunLight = this.sun; // stained glass: where its light falls, and how bright
        this.props.sunDir = new THREE.Vector3(...this.lightDir(this.weatherNow)).normalize();
        this.props.setWorld(w);
        // (a cable's pins on an object or a part of it follow it as drawn in Play: render/cableFollow.js, WP-CABLES4)
        installPartFrames(w, this.props.group, this.root);
      },
    });
    plain('webs', 'litter', 'rainPuddles', 'undersea', 'cenoteR', 'windowsR', 'glassLight', 'fogBanks', 'lampsR', 'sceneLights', 'surveilR', 'commandWallR', 'laserR', 'soldierFx', 'catapultR', 'flowersR', 'treeDetailR');
    R.add('coverR', { dispose: () => this.coverR?.dispose?.() }, { setWorld: (w) => (this.coverR ??= new GroundCoverRenderer(this.root, this.trees.windU, this.preset)).setWorld(w) });
    // a shore's marram tufts, wrack and shells (render/shore.js; tools/authoring/lands/beach.js beachShore)
    R.add('shoreR', { dispose: () => this.shoreR?.dispose?.() }, {
      setWorld: (w) => {
        if (!(w?.shore || this.shoreR)) return;
        this.shoreR ??= new ShoreRenderer(this.root, this.trees.windU);
        this.shoreR.setDetail(this.preset?.shore ?? 1);
        this.shoreR.setWorld(w);
      },
    });
    // climbing plants: the Terrain mode's Ivy brush, on the ground and up the climb faces it makes (render/ivy.js; world/gen/terrain/ivyPaint.js)
    R.add('ivyR', { dispose: () => this.ivyR?.dispose?.() }, {
      setWorld: (w) => {
        const has = w?.ivy?.vines?.length || w?.climbRocks?.some((r) => r.spec?.ivy);
        if (!(has || this.ivyR)) return;
        this.ivyR ??= new IvyRenderer(this.root);
        this.ivyR.setWorld(w);
      },
    });
    plain('shards', 'vision', 'doors', 'trees', 'volcanoes', 'waterworks', 'waterForceR', 'floats', 'voyages', 'cars', 'cityLife');
    R.add('cityMarks', this.cityMarks, { setWorld: () => this.cityMarks.dispose() });
    R.add('cityProps', this.cityProps, { setWorld: () => this.cityProps.dispose() });
    R.add('rescueGear', this.rescueGear, { setWorld: () => this.rescueGear.dispose() });
    R.add('routeProps', this.routeProps, { setWorld: () => this.routeProps.dispose() });
    R.add('routeTraffic', this.routeTraffic, { setWorld: () => this.routeTraffic.dispose() });
    R.add('airports', this.airports, { setWorld: () => this.airports.dispose() });
    plain('trains', 'terminal', 'gates', 'blood', 'brass', 'closeCombat', 'particles', 'flames', 'patches', 'breath', 'bodyWx', 'carWinter', 'tea', 'smithy', 'snow', 'groundMarks', 'groundDustR');
    R.add('dustTier', {}, { setWorld: (w) => this.preset?.name && setDustTier(w, this.preset.name) });
    R.add('debrisTier', {}, { setWorld: (w) => this.preset?.name && setDebrisTier(w, this.preset.name) });
    plain('dustLayerR');
    R.add('dustLayerTier', {}, { setWorld: (w) => this.preset?.name && setDustLayerTier(w, this.preset.name) });
    plain('sandR', 'snowDriftR', 'smoke');
    R.add('spray', this.spray, { setWorld: (w) => this.spray.setScale(w) });
    plain('surface', 'puddles', 'ice', 'inland', 'bubbles', 'stirrers', 'ropes', 'volume');
    // (set elsewhere: the markers with their list, the sea's spray with the ocean built, the wire as it is drawn)
    for (const k of ['markers', 'waveSpray', 'wire', 'ocean']) R.add(k, this[k], { setWorld: none });
    // the rest (re-pointed through their update: the creatures, the figures, the weather's): reset on a scene change
    const skip = new Set(['controls', 'renderers', 'asyncCompile', 'lightRig', 'post', 'composer']);
    for (const [k, v] of renderersOf(this, skip)) if (!R.byName.has(k) && !R.has(v)) R.add(k, v);
  }

  /** The view gone: every renderer's dispose (render/rendererSet.js), the GPU's memory let go. */
  dispose() {
    this.renderers.dispose();
    setSharedParticles(null);
    freeThing(this.scene);
    freeThing(this.overlay);
    window.removeEventListener('resize', this.onResize);
    this.controls.dispose();
    this.renderer.dispose();
    // (the WebGPU path's node chain and its PBR baker)
    this.post?.free?.();
    this.nodePbr?.baker.dispose();
  }

  /**
   * Image-based light: the sky dome (render/sky.js) and a dark ground under the horizon rendered
   * into a cube and prefiltered (PMREM) as scene.environment: the sky's light from every
   * direction on what faces it, and its reflection on metal, glass and water. Made again when
   * the sky changes (at most every 2 s; always the same size: no shader compiles).
   */
  initEnvironment() {
    this.pmrem = makePMREM(this.renderer);
    const es = new THREE.Scene();
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyR.dome.material);
    alwaysDrawn(this.envDome, "the sky's dome in the environment map's own scene: all round its camera");
    this.envDome.onBeforeRender = this.skyR.cloudHook; // (the flat clouds in the map: render/sky.js)
    es.add(this.envDome);
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(80, 24), new THREE.MeshBasicMaterial({ color: 0x2c281f, fog: false }));
    this.envGround.rotation.x = -Math.PI / 2;
    this.envGround.position.y = -1.2;
    es.add(this.envGround);
    this.envScene = es;
    this.envKey = '';
    this.envT = -1e9;
    this.updateEnvironment(true);
    // (the dome's program as the map draws it, into a target, started now in the background where the browser
    // can: the sky is shown only once a world is in, and its first map then compiled it at once, the page
    // waiting ~1 s on D3D at the first frame; PLAN3 GC)
    if (parallelCompile(this.renderer)) {
      const R = this.renderer, was = R.getRenderTarget(), seen = this.envDome.visible;
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      try {
        this.envDome.visible = true;
        R.setRenderTarget(rt);
        R.compile(es, new THREE.PerspectiveCamera(90, 1, 0.1, 100));
      } catch {
        // (compiled when first drawn, then)
      }
      R.setRenderTarget(was);
      this.envDome.visible = seen;
      rt.dispose();
    }
  }

  /**
   * The smooth surface's program compiled ahead (PLAN3 GC): its chunks are hidden till all are meshed
   * (render/worldSurface.js ready), so the background compile (render/asyncCompile.js) first saw its
   * material then, and its program (the largest of a scene: ~130 k characters, ~26 s on D3D from a cold
   * cache) was the last thing the loading screen waited for. A three-vertex stand-in with a chunk's
   * attributes is compiled with the scene's lights, fog and environment from the first frame (for the
   * composer's target, as the scene is drawn), in the background where the browser can. The fluid
   * wall's slab too (render/passThrough.js warmUp): here, with the scene's fog set.
   */
  precompileWorld() {
    this._preWorld = this.world;
    // (the figures' program first, the slowest of a scene by far, ~40-50 s on D3D from a cold cache: its stand-in
    // compiled before the scene's own programs ask for the driver's threads; render/enemies.js useOperator)
    if (this.world) this.enemies?.useOperator?.(this.world);
    this.passFluid?.warmUp?.();
    const m = this.surface?.material;
    if (!m || !this.world || !this.precompile || !this.asyncCompile?.stats.on) return null;
    const g = new THREE.BufferGeometry();
    const f = (k) => new THREE.BufferAttribute(new Float32Array(3 * k), k);
    for (const [n, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) g.setAttribute(n, f(k));
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const job = this.precompile(mesh);
    Promise.resolve(job).finally(() => g.dispose());
    return job;
  }

  updateEnvironment(force = false) {
    const now = performance.now();
    if (!force && now - this.envT < 2000) return;
    const U = this.skyR.uniforms;
    const sky = this.skyR.group.visible;
    const bg = this.scene.background?.isColor ? this.scene.background : null;
    // (the clouds in it: made again when the sky's cover, their kind or their light changes, not as they drift)
    const cloud = sky ? [U.uCloudCover.value.toFixed(1), U.uCloudScale.value, U.uCloudDark.value.toFixed(1), U.uCloudLight.value.getHexString()] : '';
    const key = [sky, U.uZenith.value.getHexString(), U.uHorizon.value.getHexString(), U.uSunDir.value.toArray().map((v) => v.toFixed(2)), bg?.getHexString(), this.light?.toFixed(2), cloud].join('|');
    if (!force && key === this.envKey) return;
    this.envKey = key;
    this.envT = now;
    this.envDome.visible = sky;
    this.envScene.background = sky ? null : (bg ?? new THREE.Color(0x8fb7dc)).clone();
    // the ground under the horizon: dim, earthy, as lit as the day is
    this.envGround.material.color.setRGB(0.05, 0.045, 0.035).multiplyScalar(0.3 + 0.7 * (this.light ?? 1) * (this.dayF ?? 1));
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
    this.scene.environment = rt.texture;
    this.envRT?.dispose();
    this.envRT = rt;
  }

  /**
   * The sun's shadow fitted round what the camera looks at (not the whole world): finer shadows
   * close up, in steps (shadowFit); or the whole world where it fits at a fine texel. The frustum's
   * centre is held to whole texels in the light's frame, so the shadows do not shimmer as the camera moves.
   */
  fitShadows() {
    if (!this.world || !this.sun.castShadow || !this._sd) return;
    const c = this.cameraLocal();
    const dir = this.camera.getWorldDirection((this._fd ??= new THREE.Vector3()));
    const tg = this.controls.enabled ? this.root.worldToLocal((this._ft ??= new THREE.Vector3()).copy(this.controls.target)) : null;
    const dist = tg ? Math.hypot(tg.x - c[0], tg.y - c[1], tg.z - c[2]) : 12;
    let look = tg ?? (this._ft ??= new THREE.Vector3()).set(c[0] + dir.x * 12, c[1] + dir.y * 12, c[2] + dir.z * 12);
    const sd = this._sd;
    const S = this.sun.shadow;
    // (in steps, or the whole world: shadowFit)
    // (shadowWhole false: never the whole world, fitted only: to compare)
    const fit = shadowFit((this._shadowK ??= {}), Math.max(12, dist * 1.3 + 10), this.diag * 0.75, S.mapSize.x, this.shadowWholeOk === false ? 0 : this.world.h);
    const R = fit.R;
    this.shadowWhole = fit.whole;
    if (fit.whole) {
      const [sx, sy, sz] = this.world.size;
      look = (this._fw ??= new THREE.Vector3()).set(sx / 2, sy * 0.25, sz / 2);
    }
    // (what the shadows reach round the eye: the trees' leaves cast theirs within it, render/trees.js)
    this.shadowReach = this.trees.shadowReach = fit.whole ? Infinity : R + Math.hypot(look.x - c[0], look.z - c[2]);
    const texel = (2 * R) / S.mapSize.x;
    // the light's frame: snap the centre to its texels
    const right = (this._fr ??= new THREE.Vector3()).set(0, 1, 0).cross(sd);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = (this._fu ??= new THREE.Vector3()).copy(sd).cross(right).normalize();
    const a = Math.round(look.dot(right) / texel) * texel;
    const b = Math.round(look.dot(up) / texel) * texel;
    const d = look.dot(sd);
    const centre = (this._fc2 ??= new THREE.Vector3()).copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(sd, d);
    const back = R * 2 + this.diag;
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(sd, back);
    const cam = S.camera;
    if (Math.abs(cam.right - R) > 1e-3 || Math.abs(cam.far - (back + R * 2)) > 1e-3) {
      cam.left = -R;
      cam.right = R;
      cam.top = R;
      cam.bottom = -R;
      cam.near = 0.1;
      cam.far = back + R * 2;
      cam.updateProjectionMatrix();
    }
    // (medium and below: the map drawn every shadowEvery frames, render/quality.js; at once when the
    // fit moved by a tenth of its size: a cut, a fast pan. Between, the map and its matrix are the
    // last drawn, together: a moving thing's shadow a frame behind. The shadow pass was 5-6 % of
    // the frame's CPU, its 2-4 million triangles the GPU's)
    // (FEAT-346, AAA A12: the near cascades round the camera, render/shadowCascades.js; while they carry the detail this
    // map, the far cascade, is drawn every farEvery frames)
    const NC = this.nearCascades, CT = this.cascadeTier;
    if (NC) {
      const want = !!this.nearWanted && S.intensity > 0 && this.sun.intensity > 0;
      if (want !== NC.on) NC.show(want);
    }
    const nearOn = !!NC?.fit(this.camera, sd, this.diag, CT);
    const every = nearOn ? Math.max(this.preset?.shadowEvery ?? 1, CT?.farEvery ?? 1) : (this.preset?.shadowEvery ?? 1);
    S.autoUpdate = shadowUpdate(this._shadowFit ??= {}, S.intensity > 0, every, centre, R);
    if (S.autoUpdate) S.needsUpdate = true;
    // (the screen-space contact shadows: the sun's share of the light by its intensity, render/contactShadows.js)
    this.post?.contact?.set(CT, sd, S.intensity > 0 ? Math.min(1, this.sun.intensity / 2.4) : 0, nearOn ? NC : null, !!this.post.taaOn);
    // (WP-HAIRSHADOW: the hair's deep opacity map from the sun round the hair near the camera, the tier's dom: high and
    // ultra; render/hairOpacity.js. Off: no target, no pass. WP-GPUNECKHAIR: on the WebGPU path too, render/tslHairDom.js)
    const domOn = !!CT?.dom?.on && !this.qualityNoShadows && S.intensity > 0 && this.sun.intensity > 0;
    if (domOn || this.hairDom) (this.hairDom ??= new HairOpacityMap()).update(this.renderer, { scene: this.scene, camera: this.camera, sunDir: sd, tier: domOn ? CT.dom : null });
    // (WP-FACELIGHT: the sun's close map round the nearest figure's head at the close rung, the tier's figure: high and ultra;
    // render/figureShadow.js. Off: no target, no pass, the figure's lookup skipped)
    const figOn = !!CT?.figure?.on && !this.qualityNoShadows && S.intensity > 0 && this.sun.intensity > 0;
    if (figOn || this.figShadow) (this.figShadow ??= new FigureShadowMap()).update(this.renderer, { scene: this.scene, camera: this.camera, lightDir: sd, tier: figOn ? CT.figure : null, range: this.preset?.faceNear ?? Infinity });
  }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fitCanvas();
  }

  /**
   * The chain's size, and TAAU's canvas (FEAT-339): where the tier upscales (render/quality.js taa.upscale) the canvas
   * holds the device's pixels (quality.base) while the renderer, its size and every target stay at the tier's scale;
   * the TAA's last pass resolves up into the whole canvas (render/taa.js TAAPass). Otherwise the canvas is the
   * renderer's, stretched by the page as before.
   */
  fitCanvas() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    const r = this.renderer.getPixelRatio();
    const P = this.preset;
    const base = this.quality?.base ?? r;
    const up = !this.webgpu && !!P?.post && !!P?.taa?.on && !!P.taa.upscale && !this.taaOff && !this.post?.taaWhyNot && !this.post?.taaBroken && base > r + 1e-3;
    if (up) {
      c.width = Math.round(w * base);
      c.height = Math.round(h * base);
    } else if (this.taauOn) this.renderer.setSize(w, h, false);
    this.taauOn = up;
    this.post?.setSize(w, h, r, up ? base : 0);
  }

  /** TAA off where it cannot hold (?taa=0; the cinema's and Play's look passes draw over the screen after the chain). */
  syncTaa() {
    const off = this.taaUrlOff || !!this.taaFailed || !!this.cinema?.active || !!(this.playLook && (this.playLook.look || this.playLook.flare || this.playLook.motionBlur || this.playLook.dof));
    if (off === this.taaOff) return;
    this.taaOff = off;
    this.post?.configure({ ...this.preset, ao: this.preset.ao && this.aoOn, taaOff: off });
    this.fitCanvas();
  }

  /**
   * Ambient occlusion (GTAO, screen space): the light that reaches a crevice, a corner,
   * the gaps between stacked bones is less than on an open face. Rendered through a
   * composer (scene -> AO -> tone mapping); its depth buffer lets the flames and sparks
   * of the overlay pass still hide behind walls.
   */
  ensureComposer() {
    if (this.post) return;
    if (this.webgpu) {
      // the WebGPU path's chain: three's node post-processing (render/nodePost.js)
      this.post = new this.nodes.NodePost(this.renderer, this.scene, this.camera);
      this.post.configure({ ...this.preset, ao: false, taaOff: this.taaOff });
      this.post.setVolumetricFog?.(this.vfogSetting !== false);
      const c = this.renderer.domElement;
      this.post.setSize(c.clientWidth || c.width, c.clientHeight || c.height, this.renderer.getPixelRatio());
      return;
    }
    // the post-processing chain (render/post.js): AO, the flames over it, bloom, tone mapping, grade, AA
    this.post = new PostFX(this.renderer, this.scene, this.camera, this.overlay);
    // (FEAT-341, AAA A6: the skin's separable SSS right after the scene, on high and ultra by the tier: render/skinSSS.js)
    installSkinSSS(this.post);
    // (FEAT-346, AAA A12: the screen-space contact shadows after it, on high and ultra by the tier: render/contactShadows.js)
    installContactShadows(this.post);
    this.composer = this.post.composer;
    this.ao = this.post.ao;
    this.post.beforeOverlay = (depth) => this.overlayDepth(depth);
    this.post.temporal.bench = this.taaBench;
    // (the TAA given up by the chain (render/post.js taaFail): off from now, TAAU's canvas back to the renderer's)
    this.post.onTaaFail = () => {
      this.taaFailed = true;
      this.syncTaa();
    };
    this.post.configure({ ...this.preset, ao: this.preset.ao && this.aoOn, taaOff: this.taaOff });
    // (Graphics › Volumetric fog: render/froxelFog.js, AAA-24)
    this.post.setVolumetricFog(this.vfogSetting !== false);
    this.fitCanvas();
    // (the passes' programs compiling in the background from now: render/post.js precompile)
    if (this.asyncCompile?.stats.on) this.post.precompile();
  }

  /**
   * The particle system's frame (render/particles.js): the scene's light on it (the sun's way and
   * irradiance, the sky's, the fire's light), the fog, the wind; sorted and uploaded.
   */
  updateParticles(dt, sim) {
    const W = sim?.weather ?? this.world?.weather ?? {};
    const e = (this._pEnv ??= { wind: [0, 0, 0], sunDir: new THREE.Vector3(), sun: new THREE.Color(), sky: new THREE.Color(), fire: { pos: new THREE.Vector3(), color: new THREE.Color() }, fog: { color: new THREE.Color(), density: 0 } });
    weatherWind(W, e.wind);
    this.sun.updateMatrixWorld();
    e.sunDir.copy(this.sun.position).sub(this.sun.target.position).normalize();
    e.sun.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    e.sky.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    const F = this.fireLight;
    this.root.localToWorld(e.fire.pos.copy(F.position));
    e.fire.color.copy(F.color).multiplyScalar(F.intensity > 0 ? F.intensity : 0);
    const fog = this.scene.fog;
    if (fog?.isFogExp2) {
      e.fog.color.copy(fog.color);
      e.fog.density = fog.density;
    } else e.fog.density = 0;
    e.camera = this.camera;
    this.camera.updateMatrixWorld();
    this.particles.update(dt, e);
  }

  /**
   * The participating media's one pass (render/media.js; render/post.js groundFog): the fog banks (set by
   * render/weatherZones.js updatePass), the dust's volume (render/groundDust.js's textures), the air grid's
   * smoke where it is drawn as a volume (render/volume.js's textures); the sun, its shadow, the light rig's
   * spot lights, the fire's light; the tier's steps.
   */
  updateMedia(smokeVolume) {
    this.ensureComposer();
    const M = this.post.groundFog;
    M.fogOn = !!this.groundFogOn;
    M.setDust(this.groundDustR.viaMedia ? this.groundDustR : null);
    M.setHaze(this.sandR.haze.viaMedia ? this.sandR.haze : null);
    if (smokeVolume) {
      this.volume.showSteam = this.smoke.showSteam;
      this.volume.density = this.smoke.density;
      this.volume.upload(this.rh ?? 0.5);
      M.setSmoke(this.volume);
    } else M.setSmoke(null);
    if (!M.refresh()) return;
    const P = this.preset;
    // (the banks alone: their own steps, as their pass had (fogSteps): no dearer than it was; with the dust, the
    // haze or the smoke in the march: the tier's mediaSteps)
    const only = M.fogOn && !M.dustOn && !M.hazeOn && !M.smokeOn;
    M.setSteps(only ? Math.max(4, P.fogSteps ?? 8) : Math.max(P.mediaSteps ?? 24, M.smokeOn ? Math.round((P.smokeSteps ?? 96) * 0.4) : 0));
    this.camera.updateMatrixWorld();
    const e = (this._mEnv ??= { sunDir: new THREE.Vector3(), sunCol: new THREE.Color(), skyCol: new THREE.Color(), fire: { pos: new THREE.Vector3(), color: new THREE.Color() } });
    e.sunDir.copy(this.sun.position).sub(this.sun.target.position).normalize();
    e.sunCol.copy(this.sun.color).multiplyScalar(Math.max(0, this.sun.intensity) * (e.sunDir.y > 0 ? 1 : Math.max(0, 1 + e.sunDir.y * 8)));
    e.skyCol.copy(this.hemi.color).multiplyScalar(0.55 * this.hemi.intensity);
    e.fire.pos.copy(this.fireLight.position);
    e.fire.color.copy(this.fireLight.color).multiplyScalar(Math.max(0, this.fireLight.intensity));
    M.setLight({ camera: this.camera, root: this.root, sun: this.sun, sunDir: e.sunDir, sunCol: e.sunCol, skyCol: e.skyCol, rig: this.lightRig, fire: e.fire, time: this.time ?? 0 });
    // (the volume's own pass ran in the frame before: the steps where the banks were alone, their uSteps, kept by the tier)
  }

  /** Graphics › Volumetric fog (ui/settings.js graphics.volumetricFog; AAA-24): off turns the volume off on every tier. */
  setVolumetricFog(on) {
    this.vfogSetting = on !== false;
    this.post?.setVolumetricFog?.(this.vfogSetting);
  }

  /**
   * The ground's height (world m) under the eye, for the fog's height (render/froxelFog.js): the column's top under the
   * trees' crowns (as the fog banks', render/weatherZones.js), looked up again when the eye moved a metre; no world: 1.7 m
   * under the eye.
   */
  fogGroundY(eye) {
    const C = (this._fogG ??= { at: new THREE.Vector3(1e9, 0, 0), y: 0, l: new THREE.Vector3(), w: null });
    if (C.w === this.world && C.at.distanceToSquared(eye) < 1) return C.y;
    C.at.copy(eye);
    C.w = this.world;
    const w = this.world;
    C.y = eye.y - 1.7;
    if (!w?.colTop || !w.mat) return C.y;
    const L = this.root.worldToLocal(C.l.copy(eye));
    const ix = Math.floor(L.x / w.h), iz = Math.floor(L.z / w.h);
    if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return C.y;
    let y = Math.min(w.colTop[ix + w.nx * iz], Math.floor(L.y / w.h));
    while (y > 0) {
      const m = w.mat[ix + w.nx * (y + w.ny * iz)];
      if (m && !TREE_MAT[m]) break;
      y--;
    }
    C.l.set(L.x, (y + 1) * w.h, L.z);
    C.y = this.root.localToWorld(C.l).y;
    return C.y;
  }

  /**
   * The ground in the column at world (x, z) for the volumetric fog's map (WP-FOG2; render/froxelFog.js FogGround): the
   * top of the ground's materials (volumetricFog.json ground.materials: soil, rock, sand, water…) under whatever stands
   * on it (a house, a tree), scanned down at most ground.scan cells; a column with none of them its top solid; NaN
   * outside the world (the ground under the eye there).
   */
  fogGroundAt(x, z) {
    const w = this.world;
    if (!w?.colTop || !w.mat) return NaN;
    const C = (this._fogGA ??= { l: new THREE.Vector3(), ground: null });
    const G = VFOG_RULES.ground;
    C.ground ??= Uint8Array.from(MATERIALS, (m) => (G.materials.includes(m.name) ? 1 : 0));
    const L = this.root.worldToLocal(C.l.set(x, 0, z));
    const ix = Math.floor(L.x / w.h), iz = Math.floor(L.z / w.h);
    if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return NaN;
    const top = w.colTop[ix + w.nx * iz];
    let found = -1, first = -1;
    for (let y = top, k = 0; y >= 0 && k < G.scan; k++, y--) {
      const m = w.mat[ix + w.nx * (y + w.ny * iz)];
      if (!m) continue;
      if (C.ground[m]) {
        found = y;
        break;
      }
      if (first < 0 && !TREE_MAT[m]) first = y;
    }
    const g = found >= 0 ? found : first >= 0 ? first : top;
    C.l.set(L.x, (g + 1) * w.h, L.z);
    return this.root.localToWorld(C.l).y;
  }

  /**
   * The volumetric fog's frame (AAA-24; render/froxelFog.js on WebGL, render/tslFog.js on WebGPU): the weather's medium
   * (outdoors: none of the weather's in a dark place, the haze and the fire's smoke only), the ground's height under the eye
   * and the columns round it (WP-FOG2: fogGroundAt, the map under the cells), the wind, the sun (its shadow map), the sky,
   * the material fog (the carve), the nearest lamps (their shadow maps, WP-FOG2) and the fire.
   */
  updateVolumetricFog() {
    const P = this.post;
    if (!P?.vfogOn) return;
    this.camera.updateMatrixWorld();
    const e = (this._vfEnv ??= { eye: new THREE.Vector3(), sunDir: new THREE.Vector3(), sunCol: new THREE.Color(), skyCol: new THREE.Color(), wind: [0, 0, 0], fire: { pos: new THREE.Vector3(), color: new THREE.Color(), strength: 0 }, lights: [], scratch: {} });
    e.eye.setFromMatrixPosition(this.camera.matrixWorld);
    const W = this.dark ? {} : (this.weatherNow ?? this.world?.weather ?? {});
    weatherWind(W, e.wind);
    e.sunDir.copy(this.sun.position).sub(this.sun.target.position).normalize();
    e.sunCol.copy(this.sun.color).multiplyScalar(Math.max(0, this.sun.intensity) * (e.sunDir.y > 0 ? 1 : Math.max(0, 1 + e.sunDir.y * 8)));
    e.skyCol.copy(this.hemi.color).multiplyScalar(0.55 * this.hemi.intensity);
    const F = this.fireLight;
    this.root.localToWorld(e.fire.pos.copy(F.position));
    e.fire.color.copy(F.color).multiplyScalar(Math.max(0, F.intensity));
    e.fire.strength = Math.max(0, F.intensity) / VFOG_RULES.smoke.ref;
    e.lights.length = 0;
    for (const S of [this.lightRig?.point, this.lightRig?.spot]) for (const s of S ?? []) e.lights.push(s);
    const lamps = gatherLamps(e.lights, e.fire, e.eye, P.vfog?.cfg?.lights ?? P.options?.vfog?.lights ?? 0, e.scratch);
    // (the sun's share of the light: how much of the material fog's light the sun's shadow takes away)
    const sl = e.sunCol.r * 0.2126 + e.sunCol.g * 0.7152 + e.sunCol.b * 0.0722, kl = e.skyCol.r * 0.2126 + e.skyCol.g * 0.7152 + e.skyCol.b * 0.0722;
    // (WP-FOG2: the ground under each cell from a map round the eye, filled from the world's columns)
    e.groundAt ??= (x, z) => this.fogGroundAt(x, z);
    const o = { weather: W, groundY: this.fogGroundY(e.eye), wind: e.wind, time: this.time ?? 0, sun: this.sun, sunDir: e.sunDir, sunCol: e.sunCol, skyCol: e.skyCol, fog: this.scene.fog, sunShare: sl / Math.max(1e-4, sl + kl), lamps, fire: e.fire, eye: e.eye, groundAt: this.world?.colTop ? e.groundAt : null, groundKey: this.world ?? null };
    if (P.vfog?.setScene) P.vfog.setScene(o);
    else P.setFog?.(o);
  }

  /** The flames' and the spray's depth test: a depth texture to test against, or the hardware's. */
  overlayDepth(depth) {
    const res = this.renderer.getDrawingBufferSize((this._res ??= new THREE.Vector2()));
    for (const m of [this.flames.material, this.spray.material]) {
      m.uniforms.uUseDepth.value = depth ? 1 : 0;
      m.uniforms.uDepth.value = depth;
      m.uniforms.uRes.value.copy(res);
    }
  }

  /** Point size scale: pixels per metre at distance 1. */
  pointScale() {
    const h = this.renderer.domElement.height;
    return h / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  /** See into people: 'off', 'xray' (bones), 'echo' (vessels, organs): render/anatomyVision.js. */
  setVision(mode) {
    return this.vision.setMode(mode);
  }

  /**
   * The trees past a scene's edge (its view.edgeTrees, main.js sets this.edgeTreesSpec: { kinds, sides,
   * spacing, depth }), standing on the edge ground at y: each kind grown once in a small world of its
   * own at 0.25 m (the tree model, render/trees.js's build), copied to every spot (render/edgeTrees.js).
   * Fewer on the low tiers (their share). Built after the scene is in (a dynamic import: the simulation's
   * code is not the view's).
   */
  plantEdgeTrees(world, y, yAt = null) {
    this.edgeTrees?.dispose();
    const spec = this.edgeTreesSpec;
    if (!spec || y == null || !this.trees) return;
    const token = (this._edgeTreesFor = world);
    import('../sim/createSimulation.js').then(({ createSimulation }) => {
      if (this._edgeTreesFor !== token || this.world !== world) return;
      const TPL = new Map();
      const grow = (kind) => {
        if (TPL.has(kind)) return TPL.get(kind);
        let it = null;
        try {
          const P = { oak: { height: 11, crownRadius: 4.6, trunkRadius: 0.4, branches: 8 }, birch: { height: 12, crownRadius: 3, trunkRadius: 0.2 }, pine: { height: 14, crownRadius: 3, trunkRadius: 0.3 }, beech: { height: 13, crownRadius: 4.5, trunkRadius: 0.35 } }[kind] ?? {};
          const R = Math.ceil((P.crownRadius ?? 4) + 1.5);
          const sim = createSimulation({ world: { size: [2 * R, (P.height ?? 10) + 3, 2 * R], h: 0.25 }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: kind, ...P, seed: 3 + TPL.size }, x: R, z: R }] });
          const t = sim.world.trees?.[0];
          // (shaded against its own small world: against the scene's, whose voxels at those places are
          // other things, every bark segment was found gone and drawn at no size: crowns floating with
          // no trunks)
          if (t) it = growTemplate(this.trees, sim.world, t);
        } catch (e) {
          console.warn('edge trees: no', kind, e);
        }
        TPL.set(kind, it);
        return it;
      };
      const share = (this.preset?.cover ?? 1) * (spec.share ?? 1);
      this.edgeTrees ??= new EdgeTrees(this.trees);
      this.edgeTrees.build(world, grow, yAt ?? (() => y), { ...spec, share: Math.min(1, share) });
    });
  }

  /**
   * The ground round the world (setWorld): none on a sea or in space; else a plain plane under it (a zone's
   * view.around: open water at its level), or the world's own ground carried on past its edge, at its level and in
   * its stuff, fading into the haze (render/edgeGround.js). An indoor place drawn with the place in the open it is
   * in round it (`surround`, setSurround): the sea at that place's level out to the horizon, nothing else (the
   * corridor's plain ground was a floor over the camp island's beach). Returns the edge ground, if it is one.
   */
  layGround(world) {
    const [sx, sy, sz] = world.size;
    const diag = Math.hypot(sx, sy, sz);
    this.ground.visible = !world.sea && !world.vacuum;
    if (this.ground.geometry !== this.groundPlane) {
      this.ground.geometry.dispose();
      this.ground.geometry = this.groundPlane;
      this.ground.rotation.x = -Math.PI / 2;
    }
    this.ground.scale.set(diag * 12, diag * 12, 1);
    // (a zone's view may say what lies round it: open water at its level, by a place of a world)
    this.ground.position.set(sx / 2, this.groundAround?.y ?? world.h * 0.9, sz / 2);
    this.ground.material = this.groundPlain;
    this.ground.material.color.set(this.groundAround?.color ?? 0x5b5236);
    this.ground.material.roughness = this.groundAround?.color ? 0.35 : 1;
    if (this.surround && this.ground.visible) {
      const far = Math.max(diag * 12, 8000);
      this.ground.scale.set(far, far, 1);
      this.ground.position.y = this.surround.sea;
      this.ground.material.color.set(this.surround.color ?? 0x2d5566);
      this.ground.material.roughness = 0.3;
      this.surface?.setLandAround(false);
      return null;
    }
    const edge = !this.groundAround && this.ground.visible ? edgeGround(world) : null;
    // (the land round the box: the smooth surface's ground carried on past its sides under it, render/worldSurface.js sampleAt)
    this.surface?.setLandAround(!!edge);
    if (edge) {
      this.ground.material = edgeMaterial(this.edgeLayer ?? edge.layer);
      setEdgeFade(this.ground.material, diag);
      // (on the snow lying along the edge as it starts: its top level with the snow in the scene)
      this.ground.position.y = edge.y + (edge.snow ?? 0) - Math.min(0.02, world.h * 0.2);
      // the land to the horizon (FEAT-335, render/farLand.js): a ring round the box, its footprint open (inside it the
      // scene's own ground), carrying on the edge's heights and the land's relief out into the haze, at the tier's
      // density; else (no ring) the flat ring at the edge's level (render/edgeGround.js edgeRing)
      const far = farLand(world, this.preset?.name ?? 'medium', { snow: edge.snow ?? 0, diag });
      this.farLand = far;
      this.farLandTier = this.preset?.name ?? 'medium';
      const g = new THREE.BufferGeometry();
      if (far) {
        g.setAttribute('position', new THREE.Float32BufferAttribute(far.pos, 3));
        g.setIndex(far.idx);
        g.computeVertexNormals();
        this.ground.position.set(0, 0, 0);
        edge.heightAt = far.heightAt;
      } else {
        const ring = edgeRing(sx, sz, diag * 12);
        g.setAttribute('position', new THREE.Float32BufferAttribute(ring.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(ring.pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
        g.setIndex(ring.idx);
      }
      this.ground.geometry = g;
      this.ground.rotation.x = 0;
      this.ground.scale.set(1, 1, 1);
    } else this.farLand = null;
    return edge;
  }

  /**
   * Draw the ground of an indoor place as the sea round the place in the open it is in, drawn round it (main.js
   * updateProxies): s = { sea: the sea's level in this world's frame, color? }, or null (its own ground again).
   * Laid again only when it changes.
   */
  setSurround(s) {
    const was = this.surround ?? null;
    if (was === s || (was && s && was.sea === s.sea && was.color === s.color)) return;
    this.surround = s;
    if (this.world) this.layGround(this.world);
  }

  setWorld(world, cameraOffset, keepCamera = false, markers = []) {
    // (what the last world drew: freed below once the new one is built, what it no longer draws)
    // (where a change of world spends its time, ms: main.js areas, PLAN3 FS)
    const T = (this.setWorldMs = { t0: performance.now() });
    this.sweepNow(); // (one put off from the last change, if it has not run yet)
    // (what the scene draws now: taken on the way to the border for the area made ahead (prepareWorld, a frame of
    // its own), not walked again in the crossing's frame, 5-10 ms; what was added since is only not freed by the sweep)
    const pre = this.preSweep?.world === world && performance.now() - this.preSweep.t < 20000 ? this.preSweep.before : null;
    this.preSweep = null;
    const before = this.world ? pre ?? gpuOf([this.scene, this.overlay]) : null;
    T.gpuOf = performance.now();
    this.world = world;
    this.markers.setMarkers(markers, world);
    // (a crossing into the next area of a world of places: the figures of the area left kept for its people, render/enemies.js; WP-ISLEFRAMES)
    if (keepCamera && this.zoneOrigin) this.enemies.crossTo = world;
    const [sx, sy, sz] = world.size;
    const diag = Math.hypot(sx, sy, sz);
    // every renderer, in its order (registerRenderers)
    this.renderers.setWorld(world);
    T.renderers = performance.now();
    // a world of voxel buildings without the village's drawn ones (the city): its decals read from
    // its voxels, the windows' sills, the walls' tops (render/decals.js voxelDecals)
    this.voxelDecals?.dispose();
    this.voxelDecals = null;
    if (!this.props.decals && world.city) this.voxelDecals = voxelDecals(world, this.props.sunDir ? [this.props.sunDir.x, this.props.sunDir.z] : null);
    T.decals = performance.now();
    this.climbWorld = world;
    cursor(this, 'view').reset(); // (the new world's events from its start)
    this.flash = null;

    // a ship floats in the sea: a water surface around the hull instead of the ground
    if (this.sea) {
      this.root.remove(this.sea);
      this.ocean.dispose();
      this.sea = null;
    }
    if (world.sea) {
      // waves from the weather, colour from the depth to the bottom, surf on the shore and the hull (render/ocean.js)
      // (it reaches beyond the island group round it, to the horizon)
      // (and where frigates sail, out to where they go: a sea battle's ships start a mile apart and fight
      // a kilometre and more from a small place's middle, beyond the edge of a sea of diag * 12)
      this.ocean.extent = Math.max(this.archSpec && this.zoneOrigin ? this.archSpec.extent ?? 2600 : 0, world.frigates?.length || world.props?.some((p) => p.type === 'frigate') ? 2000 : 0);
      this.sea = this.ocean.build(world, diag);
      this.sea.rotation.x = -Math.PI / 2;
      this.sea.position.y = world.sea.level;
      this.root.add(this.sea);
    }
    T.sea = performance.now();
    // the island group round it: the sea floor and the other islands (render/archipelago.js)
    this.archipelago ??= new ArchipelagoRenderer(this.root);
    this.ocean.setBathy(this.archipelago.set(world.sea && !world.vacuum ? this.archSpec : null, this.zoneOrigin, world));
    setWaterSea(world, this.sea ? this.ocean : null); // the floors under the sea see it (render/waterSurface.js)
    // what floats on it rides the waves drawn (sim/buoyancy.js stepFloats: their height over the still sea),
    // at the simulation's own time: a frame's several steps each on the sea as it is then, not on the
    // frame's waves held still and then jumped (a launch read the jump as the water racing past it and
    // swamped, FEAT-49), and the sea drawn on the same clock (render below), at ×40 too (FEAT-47)
    world.waveAt = this.sea ? (x, z) => this.ocean.heightAt(x, z, world.time) : null;
    // (the waves' clock: the waves breaking on the faces in the simulation are the ones you see: sim/waveSpray.js)
    world.waveTime = this.sea ? () => world.time : null;
    // (one sea across the places of a world: the waves' phases from the place's origin in the world of
    // places, here and in the simulation: sim/buoyancy.js waveSpectrum; the frigate carried into the
    // next place finds the same waves under her, the sea drawn round her does not jump)
    if (this.zoneOrigin) world.seaOrigin = [this.zoneOrigin[0], this.zoneOrigin[2]];
    SEA_WAVES.uSeaOrigin.value.set(world.seaOrigin?.[0] ?? 0, world.seaOrigin?.[1] ?? 0);
    T.archipelago = performance.now();
    this.waveSpray.setWorld(world, this.sea ? this.ocean : null);
    const edge = this.layGround(world);
    // trees past the edge, on that ground (a scene's view.edgeTrees: the tank field's tree lines, render/edgeTrees.js)
    T.edge = performance.now();
    this.plantEdgeTrees(world, edge ? edge.y : null, edge?.heightAt ?? null); // (on the far land's heights: render/farLand.js)
    T.edgeTrees = performance.now();
    // a shore's land (a beach, its dunes) carried on past the box's sides, the sea's side left to the
    // ocean: the world's edge no longer a cut through the beach (render/edgeGround.js shoreSkirt)
    if (this.skirt) {
      this.root.remove(this.skirt);
      this.skirt.geometry.dispose();
      this.skirt = null;
    }
    const sk = world.sea && !world.vacuum && !this.archSpec ? shoreSkirt(world) : null;
    // (the sea along it: its floor, its shore's wave and swash carried on past those sides too, render/ocean.js uSkirt)
    this.ocean.uniforms.uSkirt.value.fromArray(sk?.sides ?? [0, 0, 0, 0]);
    if (sk) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(sk.pos, 3));
      g.setIndex(sk.idx);
      g.computeVertexNormals();
      // (the land's own ground, and the strand along the tide's reach in sand: one material each)
      const mats = sk.groups.map((G, k) => (g.addGroup(G.start, G.count, k), edgeMaterial(G.layer)));
      this.skirt = new THREE.Mesh(g, mats);
      for (const m of mats) setEdgeFade(m, diag);
      this.skirt.name = 'shore skirt';
      this.skirt.receiveShadow = true;
      this.root.add(this.skirt);
    }

    T.skirt = performance.now();
    this.camera.near = Math.max(0.002, world.h * 0.3);
    // far enough for the island group and the sea beyond it
    this.farBase = Math.max(diag * 30, (this.ocean.extent ?? 0) * 2.6);
    this.camera.far = this.farBase;
    this.camera.updateProjectionMatrix();
    // (what the camera looks at: the scene's view.target, set by main.js as viewTarget; else the box's middle)
    const target = this.viewTarget ? new THREE.Vector3(...this.viewTarget) : new THREE.Vector3(sx / 2, sy * 0.22, sz / 2);
    const sameSize = this.lastSize && this.lastSize.every((v, k) => Math.abs(v - world.size[k]) < 1e-6);
    this.lastSize = world.size.slice();
    if (!(keepCamera && sameSize)) this.placeCamera(target, cameraOffset);
    this.controls.maxDistance = diag * 6;
    this.controls.update();
    this.sizeShadows(world, diag);
    // the last world's geometries, materials and textures no longer drawn: let go (render/rendererSet.js)
    T.shadows = performance.now();
    // (a few frames later, not in this one: a second walk over the scene's graph and the freeing, 10-22 ms in
    // the frame of a crossing; PLAN3 GF)
    if (before) this.sweepLater = { before, frames: 3 };
    T.sweep = performance.now();
    this.lightRig.reset();
    let last = T.t0;
    for (const k of Object.keys(T)) if (k !== 't0') [T[k], last] = [Math.round(T[k] - last), T[k]];
  }

  /**
   * What setWorld makes for a world, made ahead within ms this frame (the area you are walking into:
   * main.js prepareNext, PLAN3 FU): its trees and grass (render/trees.js prepare) and its sea (its mesh
   * and depth: render/ocean.js prepare), so the frame of the crossing shows them as made. origin: its
   * place in the world of places. Whether all of it is ready.
   */
  prepareWorld(world, origin, ms = 3) {
    if (!world || world === this.world) return true;
    const t0 = performance.now();
    const over = () => performance.now() - t0 >= ms;
    // (one after the other, each at least a step: its props, its trees and grass, its sea; none where
    // the tier keeps no place built, render/quality.js keepPlaces)
    if (this.props.keep > 0) {
      if (!this.props.prepare(world, ms) || over()) return false;
      if (!this.trees.prepare(world, ms - (performance.now() - t0))) return false;
      // (their programs compiled ahead too, as this scene draws them: lit, to the composer's target)
      const K = this.trees.kept?.get(world);
      if (K?.done && !K.compiled && this.precompile) {
        K.compiled = true;
        const P = this.props.kept?.get(world);
        const G = new THREE.Group();
        G.children = [K.holder, ...(P?.children ?? [])]; // (looked through, not re-parented)
        this.precompile(G);
      }
      if (over()) return false;
    }
    if (world.sea && !world.vacuum) {
      const diag = Math.hypot(...world.size);
      const extent = Math.max(this.archSpec && origin ? this.archSpec.extent ?? 2600 : 0, world.frigates?.length || world.props?.some((p) => p.type === 'frigate') ? 2000 : 0);
      if (!this.ocean.prepare(world, diag, extent, ms - (performance.now() - t0))) return false;
    }
    // (WP-ISLEFRAMES, ENG-122: its people's figures and the voyages' boats made ahead too, their programs compiled and
    // the textures of all of it uploaded, so the frames after the crossing draw what was made: prepareAhead)
    if (!this.prepareAhead(world, ms - (performance.now() - t0))) return false;
    // (last, on a frame of its own: what the scene draws, for the crossing's sweep: setWorld; again every 10 s)
    if (this.preSweep?.world !== world || performance.now() - this.preSweep.t > 10000) {
      if (over()) return false;
      this.preSweep = { world, t: performance.now(), before: this.world ? gpuOf([this.scene, this.overlay]) : null };
    }
    return true;
  }

  /**
   * What the area you are walking into will draw first, made ahead a step a frame (WP-ISLEFRAMES, ENG-122; prepareWorld):
   * its people's figures (render/enemies.js prepareFigures: the kinds its people are of, hidden in the pool), the
   * voyages' boats' meshes (render/floats.js prepare: by their params, kept hidden), their programs compiled as the scene
   * draws them (precompile: shown for the call), then the textures of those, of its props and of its trees uploaded
   * (render/uploadAhead.js, a few a frame). → whether all of it is ready.
   */
  prepareAhead(world, ms = 3) {
    const A = (this.ahead ??= {});
    if (A.world !== world) Object.assign(A, { world, figures: false, boats: false, compiled: false, up: false });
    const t0 = performance.now();
    if (!A.figures) A.figures = this.enemies.prepareFigures?.(world, Math.max(0, ms)) ?? true;
    if (!A.figures || performance.now() - t0 >= ms) return false;
    // (its own boats, and the voyages' that may come into it)
    if (!A.boats) A.boats = this.floats.prepare([...(world.floats ?? []).filter((f) => !f.drawnBy).map((f) => f.params ?? {}), ...(this.world?.voyages?.svc?.voyages ?? []).map((V) => V.drawn).filter(Boolean)]);
    if (!A.boats) return false;
    const spares = () => [...[...(this.floats.spares?.values() ?? [])].flat().map((m) => m.group), ...(this.enemies.pool?.free ?? []).map((f) => f.group)];
    if (!A.compiled) {
      A.compiled = true;
      if (this.precompile) {
        const G = new THREE.Group();
        const S = spares();
        G.children = S; // (looked through, not re-parented)
        // (shown for the compile: three compiles only what it would draw)
        const was = S.map((g) => g.visible);
        for (const g of S) g.visible = true;
        try {
          this.precompile(G);
        } finally {
          S.forEach((g, k) => (g.visible = was[k]));
        }
      }
      return false;
    }
    if (!A.up) {
      const K = this.trees.kept?.get(world), P = this.props.kept?.get(world);
      const G = new THREE.Group();
      G.children = [...(K?.holder ? [K.holder] : []), ...(P?.children ?? []), ...spares()];
      A.up = uploadAhead(this.renderer, G);
    }
    return A.up;
  }

  /**
   * Who breathes here (the guards, you in the walk-through), and the air at their mouths:
   * in the cold their breath shows (render/breath.js).
   */
  updateBreath(dt, sim, scale) {
    const w = this.world;
    const B = this.breath;
    B.light = Math.min(1, 0.35 + (this.dark ? 0.5 : this.sun.intensity * 0.4));
    if (w.vacuum) {
      this.tea.update(dt, scale, null, B.light);
      return B.update(dt, this.time, scale, [], () => null);
    }
    const mouths = [];
    for (const e of w.enemies) {
      if (e.dead || e.yaw == null) continue;
      const dir = [Math.sin(e.yaw), 0, Math.cos(e.yaw)];
      const run = ['flee', 'chase', 'charge', 'lure', 'retreat'].includes(e.state);
      // (his breath's rate by his effort when the weather on him knows it: sim/bodyWeather.js heat)
      mouths.push({ id: e, p: [e.p[0] + dir[0] * 0.12, e.p[1] + 1.58, e.p[2] + dir[2] * 0.12], dir, rate: e.bw ? Math.max(e.bw.breath, run ? 0.5 : 0) : run ? 0.55 : 0.28 });
    }
    const pl = sim.ai?.player;
    if (pl?.head && !w.playerHeld) {
      const cam = this.cameraLocal();
      // in the walk-through the camera is your eyes: your breath shows just under them
      if (Math.hypot(cam[0] - pl.head[0], cam[1] - pl.head[1], cam[2] - pl.head[2]) < 0.6) {
        const f = this.camera.getWorldDirection(new THREE.Vector3()).add(this.camera.position);
        const l = this.root.worldToLocal(f);
        const dir = [l.x - cam[0], 0, l.z - cam[2]];
        const n = Math.hypot(dir[0], dir[2]) || 1;
        dir[0] /= n;
        dir[2] /= n;
        const moving = Math.hypot(pl.v?.[0] ?? 0, pl.v?.[2] ?? 0) > 3;
        mouths.push({ id: pl, p: [cam[0] + dir[0] * 0.14, cam[1] - 0.1, cam[2] + dir[2] * 0.14], dir, rate: moving ? 0.5 : 0.25 });
      }
    }
    const rh = this.rh ?? 0.6;
    const air = (p) => {
      const i = w.voxelAt(p[0], p[1], p[2]);
      if (i >= 0 && w.mat[i] && MATERIALS[w.mat[i]].fluidity >= 0.95) return null; // under water
      if (w.sea && !w.vacuum && p[1] < w.sea.level) {
        const [x0, z0, x1, z1] = w.sea.box ?? [0, 0, 0, 0];
        if (!(p[0] > x0 && p[0] < x1 && p[2] > z0 && p[2] < z1)) return null;
      }
      const ax = Math.max(0, Math.min(w.anx - 1, Math.floor(p[0] / w.ah)));
      const ay = Math.max(0, Math.min(w.any - 1, Math.floor(p[1] / w.ah)));
      const az = Math.max(0, Math.min(w.anz - 1, Math.floor(p[2] / w.ah)));
      const a = w.airIdx(ax, ay, az);
      if ((w.o2?.[a] ?? 0.23) < 0.05) return null;
      return { T: w.airT[a], RH: rh, wind: [w.vx[a], w.vy?.[a] ?? 0, w.vz[a]] };
    };
    B.update(dt, this.time, scale, mouths, air);
    this.carWinter.light = B.light;
    this.carWinter.update(dt, w, scale, air, this._sd ? [this._sd.x, this._sd.y, this._sd.z] : null);
    this.snowDriftR.update(dt, this.cameraLocal(), B.light, scale);
    this.tea.update(dt, scale, air, B.light, this.cameraLocal());
  }

  /**
   * Level of detail (render/lod.js): once a frame, the camera as every renderer measures it
   * (in the world's own coordinates), the projection (the view's CSS height, so the adaptive
   * resolution does not change what is drawn) and its frustum, for what is out of view.
   */
  beginLod() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.root.updateMatrixWorld();
    eyeView(cam); // (the eye's frustum for the pools written this frame: render/culling.js EYE)
    const M = (this._lodM ??= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(this.root.matrixWorld);
    const F = (this._lodF ??= new THREE.Frustum()).setFromProjectionMatrix(M);
    const S = (this._lodS ??= new THREE.Sphere());
    const c = this.renderer.domElement;
    const h = c.clientHeight || c.height || 800;
    const fov = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) / (cam.zoom || 1)) * 180) / Math.PI;
    this.lod = lod;
    // (the faces' level of detail: the camera in the scene's metres, the tier's distances, the lens)
    const cw = cam.matrixWorld.elements;
    setFaceView(cw[12], cw[13], cw[14], this.preset ?? presetOf(this.quality.level), fov);
    EYE_VIEW.exposure = this.exposure; // (the eyes' pupils by it too: operator/eyeAim.js, FEAT-348)
    // (WP-EYES2: the voxel world for the eyes' light in shadow: a face indoors dilates; operator/eyeAim.js eyeShadow)
    const ES = this.world?.voxelAt ? (this._eyeSolid ??= eyeSolidOf(this)) : null;
    if (ES) ES.inv.copy(this.root.matrixWorld).invert(), (ES.step = this.world.h);
    EYE_VIEW.solid = ES;
    lod.begin(this.cameraLocal(), projection(h, fov), (x, y, z, r) => F.intersectsSphere(S.set(S.center.set(x, y, z), r)));
  }

  /** The camera's position in the world's own coordinates ([x, y, z]). */
  /** The fewest places left kept built while something plays (keptPlaces): the intro movie asks for its docks. */
  setKeepFloor(n = 0) {
    this.keepFloor = n;
    if (this.surface) this.surface.keep = this.props.keep = this.trees.keep = this.cars.keep = keptPlaces(this.preset?.keepPlaces, n);
  }

  /**
   * The orbit camera kept clear of the sea's surface: with its eye in the surface a crest passing
   * through it split the view down a hard line into the water's underside and the sky (seaSpray in
   * a gale). Within a band about the surface (wider in a higher sea) it is put over the wave there or
   * under it, its target with it: through it the way it was moved (zoomed or orbited down into it: under
   * the water; up: over it), back to its side when a wave comes to it (render/seaEye.js; FEAT-282: it was
   * always lifted back over it, and the camera never got into the sea).
   */
  keepEyeOutOfSea() {
    const sea = this.world?.sea;
    if (!sea || sea.ship || this.world.vacuum || !this.world.waveAt) return;
    const [x, y, z] = this.cameraLocal();
    const Hs = this.ocean.uniforms?.uHs?.value ?? 0;
    const surf = (sea.level ?? 0) + this.world.waveAt(x, z);
    const S = seaEyeStep(y, this._seaEyeY ?? null, surf, Hs, this._seaEyeSide ?? null);
    this._seaEyeSide = S.side;
    this._seaEyeY = y + S.dy;
    if (!S.dy) return;
    this.camera.position.y += S.dy;
    this.controls.target.y += S.dy;
  }

  cameraLocal() {
    const c = this.root.worldToLocal(this._camLocal.copy(this.camera.position));
    return [c.x, c.y, c.z];
  }

  placeCamera(target, cameraOffset) {
    const [sx, sy, sz] = this.world.size;
    this.controls.target.copy(target);
    const off = cameraOffset ? new THREE.Vector3(...cameraOffset) : new THREE.Vector3(sx * 0.6, sy * 0.8, sz * 1.1);
    // scenario camera offsets are given in world coordinates relative to the corner
    this.camera.position.copy(cameraOffset ? off : target.clone().add(off));
  }

  sizeShadows(world, diag) {
    const [sx, , sz] = world.size;
    // sun + shadow frustum sized to the world
    const s = this.sun.shadow.camera;
    const r = diag * 0.75;
    s.left = -r;
    s.right = r;
    s.top = r;
    s.bottom = -r;
    s.near = 0.01;
    s.far = diag * 4;
    s.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = world.h * 0.5;
    this.diag = diag;
    this.placeSun(this.lightDir(this.weatherNow));
  }

  /**
   * The direction the light comes from: outdoors the sun where the sky's clock puts it (sim/sky.js),
   * or the moon when the sun is down and it is up; elsewhere the scene's own (view.sun), or a
   * high sun from the south-east.
   */
  lightDir(weather) {
    const S = weather && !this.dark && weather.sky !== false && Number.isFinite(weather.time) ? skyState(weather) : null;
    if (!S) return this.sunDir ?? [0.6, 1.2, 0.4];
    // (a night with no moon up: the faint light of the night sky from high up (NIGHT_SKY_K), not the
    // sun's from under the horizon: render/skyLight.js)
    return skyLightDir(S);
  }

  /** The sun (the moon) light from a direction: round the world, its shadows over it. */
  placeSun(dir) {
    if (!this.world) return;
    const [sx, , sz] = this.world.size;
    const diag = this.diag;
    const sd = (this._sd ??= new THREE.Vector3()).set(dir[0], dir[1], dir[2]).normalize();
    this.sun.position.set(sx * 0.5 + sd.x * diag * 1.4, sd.y * diag * 1.4, sz * 0.5 + sd.z * diag * 1.4);
    this.sun.target.position.set(sx / 2, 0, sz / 2);
  }

  /**
   * The quality's haze (preset.fog, per m) outdoors, or none where the physical sky's aerial perspective stands in for it
   * (its tiers, a sky with a clock: render/aerialPerspective.js, FEAT-345; on WebGPU render/tslAerial.js).
   */
  hazeOf(P, weather = this.weatherNow) {
    const ap = P?.skyLut?.aerial > 0 && weather && weather.sky !== false && Number.isFinite(weather.time);
    return ap ? 0 : (P?.fog ?? 0);
  }

  applyWeather(weather) {
    const D = deriveWeather(weather);
    // a storm: a gale with rain under a low, dark sky (lightning flashes in render())
    const storm = Math.min(1, Math.max(0, (weather.windSpeed - 11) / 11)) * Math.min(1, 0.4 + weather.rain / 15);
    this.storm = storm;
    const grey = Math.min(1, weather.rain / 12 + weather.fog * 0.6 + storm);
    this.grey = grey;
    this.weatherNow = weather;
    const fogDensity = weather.fog > 0 ? (weather.fog * 3.5) / this.diag : 0.02 / this.diag;
    this.scene.fog = new THREE.FogExp2(0x050505, this.dark ? 0.02 / this.diag : fogDensity);
    // underground / indoor scenes: hardly any daylight
    this.light = (1 - 0.55 * grey) * (1 - 0.45 * storm) * (this.dark ? 0.06 : 1);
    this.fogRaw = this.scene.fog.density;
    // (aerial perspective: outdoors at least the quality's haze, the far islands paler; on the tiers with the physical
    // sky's aerial perspective that instead: render/aerialPerspective.js, FEAT-345)
    if (!this.dark && this.hazeOf(this.preset, weather)) this.scene.fog.density = Math.max(this.fogRaw, this.hazeOf(this.preset, weather));
    this.fogBase = this.scene.fog.density;
    this.spaceT = 0;
    this.rh = D.rh;
    this.applySky(weather);
    if (this.space) this.setSpaceBlend(1);
    else if (this.stars) this.stars.visible = false;
    this.ocean.setWeather(weather, this.scene.background, grey);
    // the water's clarity, turbidity, grease, turbulence (render/waterOptics.js)
    this.waterWeather = weather;
    setWaterWeather(weather);
    this.trees.setWind(D.windX, D.windZ); // the grass bends in it
    if (this.carWinter) this.carWinter.wind = [D.windX, 0, D.windZ]; // (the exhaust plumes drift with it: render/carWinter.js)
    this.trees.setRain(weather.ambient < 0.5 ? 0 : weather.rain ?? 0); // the leaves twitch under the drops
    // the season: the leaves and the grass, a lower and weaker sun in winter
    this.season = weather.season ?? 'summer';
    this.trees.setSeason(this.season, this.snowCover ?? 0);
    // the air at its dew point (saturated: mist, fog, just after rain, a damp still night):
    // dew on the grass and the leaves; below freezing, hoar frost. (They are wetted by it in the
    // simulation too: dead fuels take up water towards what the damp air holds.)
    const sat = Math.max(0, Math.min(1, (D.rh - 0.9) / 0.08));
    const cold = weather.ambient <= 0.5;
    this.trees.setDew(cold ? 0 : sat, cold ? Math.max(sat, weather.ambient < -2 && D.rh > 0.8 ? 0.5 : 0) : 0);
  }

  /**
   * The sky and its light for the time of day (sim/sky.js): outdoors the sun where it stands
   * (its colour low down, its strength through the air), the moon by night (its phase), the
   * sky's colours from day blue through the sunset to the night, the light from the sky and the
   * eye's adaptation (the night dark, never so dark you cannot see); elsewhere (no clock,
   * underground) the scene's own fixed light. Cheap: called each frame while the clock runs.
   */
  /** The eye's exposure (1 by day, wider by night): the renderer's is it times the tone curve's mid-grey factor. */
  setExposure(e) {
    this.exposure = e;
    this.renderer.toneMappingExposure = e * (this.tone?.exposure ?? 1);
  }

  /** The film look's tone curve, while one is drawn: a world camera looked through (its frame's), else Play's view option's. */
  lookTone() {
    if (this.cinema?.active) return this.cinema.frameSettings?.tone ?? null;
    const L = this.playLook?.look && (this.playLookGate?.() ?? true) ? lookNamed(this.playLook.look) : null;
    return L?.tone ?? null;
  }

  /**
   * The tone curve in force (render/toneCurve.js resolveTone: ?tone=, the film look's, Graphics › Tone curve, the rules'
   * default) put on the renderer: its toneMapping (WebGL: post.js's OutputPass and the materials drawn straight to the
   * screen read it; WebGPU: render/nodePost.js's renderOutput, its chain built again by toneChanged) and its exposure
   * times the curve's mid-grey factor. this.tone: { curve, from, exposure, three }.
   */
  applyTone() {
    const T = resolveTone({ url: this.toneUrl, look: this.lookTone(), settings: this.toneSetting });
    const changed = this.tone?.curve !== T.curve;
    this.tone = T;
    if (changed) {
      this.renderer.toneMapping = THREE[T.three];
      this.post?.toneChanged?.();
    }
    this.renderer.toneMappingExposure = this.exposure * T.exposure;
    return T;
  }

  applySky(weather = this.weatherNow) {
    if (!weather) return;
    const grey = this.grey ?? 0;
    const storm = this.storm ?? 0;
    const light = this.light ?? 1;
    const S = !this.dark && weather.sky !== false && Number.isFinite(weather.time) ? skyState(weather) : null;
    this.skyState = S;
    const sunshine = 0.3 + 0.7 * Math.max(0, Math.min(1, weather.sunshine ?? 1));
    const sky = (this._skyC ??= new THREE.Color());
    let dayF = 1; // 1 by day .. 0 at night (the sun 12° under)
    if (S) {
      // (in an eclipse of the sun the sky and its light are those of the sun at S.skyEl: a deep
      // twilight in totality; the sun's own light cut to what comes past the moon, S.sunLight)
      const elSky = S.skyEl ?? S.sun.elevation;
      const cityGlow = this.world?.cityGlow ?? (this.world?.city ? 1 : 0);
      this.skyR.set(S, grey, sky, { city: cityGlow * (1 - smooth(-12, 0, elSky)), W: weather, haze: (this.scene.fog?.density ?? 0) * 200, airHaze: weather.fog ?? 0 });
      // fog and a storm: their grey, as bright as the sky is now
      const lum = Math.min(1, (0.3 * sky.r + 0.59 * sky.g + 0.11 * sky.b) / (0.3 * SKY_CLEAR.r + 0.59 * SKY_CLEAR.g + 0.11 * SKY_CLEAR.b));
      const U = this.skyR.uniforms;
      const fc = (this._fc ??= new THREE.Color());
      for (const c of [U.uZenith.value, U.uHorizon.value]) {
        c.lerp(fc.copy(SKY_FOG).multiplyScalar(lum), weather.fog * 0.7);
        c.lerp(fc.copy(SKY_STORM).multiplyScalar(lum), storm * 0.85);
      }
      // the night as the agents see it (ai/perception.js skyLightOf: the moon, the stars, the cloud), the
      // eye adapted to it; a town's glow on the horizon and the clouds (render/nightLight.js)
      const NL = nightLook({ moonIllumination: S.moon.light ?? S.moon.illumination, moonDir: S.moon.dir, cover: cloudCover(weather), city: cityGlow, aurora: S.aurora?.strength ?? 0 });
      this.nightLight = NL;
      // the sun's, the moon's and the night sky's light, the clouds' and the sky's by their heights (render/skyLight.js,
      // the clouds page's too)
      const SL = skyLight(S, { light, nightHemi: NL.hemi });
      dayF = SL.dayF;
      const glowK = NL.glow * (1 - dayF);
      if (glowK > 0) {
        U.uHorizon.value.lerp(CITY_GLOW, 0.55 * glowK);
        U.uZenith.value.lerp(CITY_GLOW, 0.2 * glowK);
      }
      sky.copy(U.uHorizon.value);
      // the sunlight: fading in and out at the horizon, stronger the higher it stands, golden low down; by night the
      // moon's, never less than the night sky's own (a moonless night, or a magician's conjured one with the moon still
      // under the horizon (tankDuel), was pitch black on the ground)
      this.sun.color.copy(skyLightColor(SL, (this._sc ??= new THREE.Color())));
      this.sun.intensity = 2.4 * light * (1 - 0.6 * weather.fog) * sunshine * SL.sunF;
      this.placeSun(this.lightDir(weather));
      // the clouds' light (render/clouds.js): the sun's above them (not cut by the weather, as the
      // ground's is), by night the moon's or the night sky's own; the sky's colours on them
      // (up there the sun still shines when it has all but set on the ground)
      setCloudLight(this.lightDir(weather), (this._cl ??= new THREE.Color()).copy(this.sun.color).multiplyScalar(SL.cloudK), U.uZenith.value, U.uHorizon.value, SL.cloudWarm);
      this.skyR.group.visible = !(this.spaceT > 0.02);
      // the sky's light: blue by day, a dim blue by night (more under a full moon)
      // (by night as light as the agents' night is: render/nightLight.js; more under the moon, less under cloud)
      this.hemi.intensity = SL.hemi;
      this.hemi.color.set(0x5a6ea8).lerp(CITY_GLOW_HEMI, 0.6 * NL.glow).lerp((this._hc ??= new THREE.Color(0xdfeeff)), dayF);
      // the aurora's green on the snow and the water, a little (render/nightSky.js draws it)
      const aur = (S.aurora?.strength ?? 0) * (1 - dayF) * (1 - 0.85 * cloudCover(weather));
      if (aur > 0.01) {
        const ag = (this._aur ??= new THREE.Color(0x3cff8a));
        this.hemi.color.lerp(ag, 0.18 * aur);
        this.hemi.intensity += 0.08 * aur;
        sky.lerp(ag.clone().multiplyScalar(0.25), 0.12 * aur);
      }
      // the eye adapts: the night is dark, not black (the fires, the torches, the windows stand out);
      // the darker the night, the wider open, within bounds
      this.setExposure(exposureAt(dayF, NL));
    } else {
      this.skyR.group.visible = false;
      sky.copy(SKY_CLEAR).lerp(SKY_GREY, grey).lerp(SKY_FOG, weather.fog * 0.7).lerp(SKY_STORM, storm * 0.85);
      if (this.dark) sky.set(0x050505);
      this.sun.color.set(0xfff2dd);
      // (a lower and weaker sun in winter)
      const sunK = { spring: 0.95, summer: 1, autumn: 0.85, winter: 0.7 }[weather.season ?? 'summer'] ?? 1;
      this.sun.intensity = 2.4 * light * (1 - 0.6 * weather.fog) * sunshine * sunK;
      this.hemi.intensity = this.dark ? 0.32 : 0.9 + 0.3 * light;
      this.hemi.color.set(0xdfeeff);
      this.setExposure(1);
      this.placeSun(this.lightDir(weather));
    }
    this.dayF = dayF;
    this.hemiBase = this.dark ? 0.12 : this.skyState ? this.hemi.intensity : 1.1;
    this.scene.background = sky.clone();
    if (this.scene.fog) this.scene.fog.color.copy(sky);
    this.skyBase = sky.clone();
    // the smoke and mist lit as a matt thing is in this light; the flames' own light against it (render/flames.js)
    const white = sceneWhite(this.sun.intensity, this.hemi.intensity);
    this.smoke.light = SMOKE_LIT * white;
    this.flameK = flameAdapt(white, this.exposure);
    this.smoke.glow = this.volume.adapt = this.flameK;
    setFlameGain(this.flameK); // (the hand-made flames by the same rule: torches, candles, the jester's, the fire bolt's core: render/flameLook.js)
    this.ocean.uniforms.uSky.value.copy(sky);
    WATER_UNIFORMS.uWSky.value.copy(sky);
    if (this.spaceT > 0) {
      // (above the atmosphere: the black sky over it)
      const t = this.spaceT;
      this.spaceT = -1;
      this.setSpaceBlend(t);
    }
  }

  /**
   * The water's light (render/waterSurface.js): the sun as it is now (where it is, its strength,
   * for the glitter and the caustics), the time; ponds' and lakes' surfaces; the whirlpools,
   * wind hoses and jets, and the holes the whirlpools need in the sea.
   */
  updateWater(dt) {
    const U = WATER_UNIFORMS;
    U.uWTime.value = this.time;
    const d = this._sunD ?? (this._sunD = new THREE.Vector3());
    d.copy(this.sun.position).sub(this.sun.target.position);
    if (d.lengthSq() < 1e-9) d.set(0.6, 1.2, 0.4);
    setWaterSun(d, this.sun.color, this.dark ? 0 : this.sun.intensity / 2.4);
    if (!this.world) return;
    // a cenote: what hangs in it, its pours, the sun's patch in its pool and the dark of its passage (render/cenote.js)
    if (this.cenoteR.items.length) {
      const l = d.length() || 1;
      this.cenoteR.update(this.time, { sunDir: [d.x / l, d.y / l, d.z / l], noShadows: !this.preset?.shadows });
    }
    this.inland.update(dt, this.waterWeather);
    // the caustics' window round the eye, their clock, the water's murk and the sea's swells (render/caustics.js, FEAT-370)
    {
      const c = this.cameraLocal(), o = this.root.getWorldPosition((this._caO ??= new THREE.Vector3()));
      this.caustics.update({
        world: this.world,
        columns: this.inland.columns,
        version: this.inland.version,
        eye: [c[0], c[2]],
        origin: [o.x, o.y, o.z],
        time: this.time,
        water: { clarity: U.uWClarity.value, turbidity: U.uWTurbid.value, grease: U.uWGrease.value, turbulence: U.uWTurb.value },
        wind: U.uWWind.value,
        sea: { on: !!this.sea && SEA_WAVES.uSeaOn.value > 0, waves: SEA_WAVES.uWaves.value, time: SEA_WAVES.uTime.value, origin: SEA_WAVES.uSeaOrigin.value },
      });
    }
    // the waves of bodies moving through the water round where the eye looks, the blood in it (render/waterFx.js)
    {
      const c = this.cameraLocal();
      const tg = this.controls.enabled ? this.root.worldToLocal((this._wfx ??= new THREE.Vector3()).copy(this.controls.target)) : null;
      const dir = this.camera.getWorldDirection((this._wfd ??= new THREE.Vector3()));
      const far = Math.min(14, Math.max(4, c[1] - (this.world.sea?.level ?? 0)));
      const f = tg && Math.hypot(tg.x - c[0], tg.z - c[2]) < 60 ? [tg.x, tg.z] : [c[0] + dir.x * far, c[2] + dir.z * far];
      this.waterFx.update(this.world, f, dt);
    }
    this.bubbles.update(this.camera, this.renderer?.domElement?.height ?? 720);
    this.stirrers.update(this.world.time ?? 0);
    if (this.sea) this.ocean.setVortices(this.stirrers.vortices());
  }

  /** Snow on the ground: the islands round the scene, the crowns of the trees, the light it throws back. */
  updateSnowCover() {
    const c = this.snow.cover();
    SNOW_COVER.uSnowCover.value = c;
    // and on a ship's deck drawn round its simulated slice (render/hull.js)
    HULL_SNOW.uHullSnow.value = c;
    HULL_SNOW.uHullSnowDepth.value = this.snow.meanDepth();
    if (Math.abs(c - (this.snowCover ?? 0)) > 0.04 || (c === 0 && this.snowCover > 0)) {
      this.snowCover = c;
      this.trees.setSeason(this.season ?? 'summer', c);
      // snow throws the light back up: a bright ground for the sky light
      this.hemi.groundColor.set(0x4a3f30).lerp(new THREE.Color(0xd8dde4), c * 0.8);
    }
  }

  /** The sea against a ship that settles, lists and trims (water aboard): its level and tilt. */
  updateSea() {
    const s = this.world?.sea;
    if (!this.sea || !s) return;
    const cx = (s.box[0] + s.box[2]) / 2;
    const cz = (s.box[1] + s.box[3]) / 2;
    const sx = s.slopeX ?? 0;
    const sz = s.slopeZ ?? 0;
    // the plane through (cx, level, cz) with slopes sx along x and sz along z
    const n = (this._seaN ??= new THREE.Vector3()).set(-sx, 1, -sz).normalize();
    const tilt = (this._seaQ ??= new THREE.Quaternion()).setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const flat = (this._seaFlat ??= new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    this.sea.quaternion.copy(tilt).multiply(flat);
    // its origin (x = 0, z = 0) lies on that plane
    this.sea.position.set(0, s.level - sx * cx - sz * cz, 0);
  }

  /**
   * In a storm, now and then lightning somewhere in the clouds round the eye: a flicker of two
   * strokes (its light: flashOn, for the frame's draw).
   */
  lightning(dt, weather) {
    // (the sky's flashes: a gale's storm; and the weather's lightning once its clouds have grown into
    // cumulonimbus (sim/clouds.js, PLAN3 DE): most flashes stay inside the cloud, three for each
    // strike to the ground)
    const L = this.cloudL;
    const grown = L && L.cover > 0 ? Math.max(0, Math.min(1, (L.growth - 0.6) / 0.3)) : 0;
    const rate = (this.storm > 0.35 ? 0.06 * this.storm : 0) + (((weather?.lightning ?? 0) * 3) / 60) * grown;
    if (!(rate > 0) || this.dark || this.space || !this.skyBase) {
      this.bolt = null;
      return;
    }
    if (!this.bolt && Math.random() < dt * rate) {
      const c = this.camera.position;
      // (in a storm's core: the deepest of a few places round, where the cloud is thickest)
      const a = Math.random() * Math.PI * 2;
      const r = 300 + Math.random() * 2200;
      const core = L && L.cover > 0 ? stormCoreNear(L, c.x, c.z, 300, 2500) : null;
      const at = core ? [core[0], c.y + CLOUD_UNIFORMS.uCloudBase.value + 300 + 0.2 * (L.thick ?? 0), core[1]] : [c.x + Math.cos(a) * r, c.y + CLOUD_UNIFORMS.uCloudBase.value + 300, c.z + Math.sin(a) * r];
      this.bolt = { t: 0, len: 0.12 + Math.random() * 0.25, at };
    }
    const b = this.bolt;
    if (!b) return;
    b.t += Math.min(dt, BOLT_STEP); // (a stroke a frame at least, however slow the frames)
    if (b.t > b.len) this.bolt = null;
  }

  /**
   * The lightning's light for this frame's draw, over the light there is (render/lightningFlash.js:
   * capped, whatever the exposure): the sun's (the moon's) directional light lent to the flash
   * (from where it is, blue-white, its shadows with it), a little from all round, the sky a
   * little lit, the clouds glowing from inside (render/clouds.js). Returns what flashOff puts back.
   */
  flashOn() {
    let k = 0;
    let at = null;
    if (this.bolt) (k = flashEnvelope(this.bolt.t, this.bolt.len)), (at = this.bolt.at);
    if (this.boltLit > k) (k = this.boltLit), (at = this.boltAt);
    const U = this.skyR.uniforms;
    if (!(k > 0) || this.dark || !at) {
      setCloudFlash(null, 0);
      U.uFlash.value = 0;
      return null;
    }
    // (through a world camera its own exposure lifts the frame again after the tone mapping: the night
    // shots' ×2.5 took a flash's capped light to white on the kraken's wet arms and the smoke round
    // them, spread by the lens's bloom into white blobs: render/lightningFlash.js flashExposure)
    const cineGain = this.cinema?.active ? this.cinema.frameSettings?.final?.gainExp ?? 1 : 1;
    const F = flashLight(k, { exposure: flashExposure(this.exposure, cineGain), sun: this.sun.intensity, hemi: this.hemi.intensity });
    const was = { sun: this.sun.intensity, col: this.sun.color.getHex(), pos: this.sun.position.clone(), bg: this.scene.background, fog: this.scene.fog?.color.getHex() };
    const tint = (this._flashC ??= new THREE.Color(0xcfdcff));
    // (its share of the light now: all of it by night, little at noon)
    const share = F.sun > 0 ? 1 - was.sun / F.sun : 0;
    this.sun.color.lerp(tint, share);
    this.sun.intensity = F.sun;
    this.hemi.intensity = F.hemi;
    // from where the flash is, never from low down (the cloud over the scene lit up)
    const c = this.camera.position;
    const d = (this._flashD ??= new THREE.Vector3()).set(at[0] - c.x, at[1] - c.y, at[2] - c.z).normalize();
    d.y = Math.max(d.y, 0.5);
    if (share > 0.5) this.placeSun([d.x, d.y, d.z]);
    // (under the cloud that hides the sun: the flash comes from under it)
    CLOUD_UNIFORMS.uCloudLift.value = share;
    // (the glow inside the cloud over where the flash is, not under its base where a bolt's channel starts)
    setCloudFlash([at[0], Math.max(at[1], c.y + CLOUD_UNIFORMS.uCloudBase.value + 250), at[2]], F.cloud);
    U.uFlash.value = F.sky;
    if (this.skyBase && this.scene.background?.isColor) this.scene.background = (this._flashBg ??= new THREE.Color()).copy(this.skyBase).lerp(tint, F.sky);
    // (and the haze over the far sea with it: else a black band lay between the lit sea and the lit sky)
    if (this.skyBase && this.scene.fog) this.scene.fog.color.copy(this.skyBase).lerp(tint, F.sky);
    return was;
  }

  flashOff(was) {
    if (!was) return;
    this.sun.intensity = was.sun;
    this.sun.color.setHex(was.col);
    this.sun.position.copy(was.pos);
    this.scene.background = was.bg;
    if (was.fog !== undefined && this.scene.fog) this.scene.fog.color.setHex(was.fog);
    CLOUD_UNIFORMS.uCloudLift.value = 0;
  }

  /**
   * The light a puff of mist or cloud near the ground has now (a colour, 1 a clear noon): the
   * sky's and the sun's (the moon's) together; by night a dim blue. What is drawn unlit (the fog
   * banks' puffs, a spell's swirl of cloud) is tinted with it: they were noon-white at midnight.
   */
  airLight() {
    const c = (this._airC ??= new THREE.Color());
    const s = (this._airS ??= new THREE.Color());
    c.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.5).add(s.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.4)).multiplyScalar(1 / 1.5);
    const m = Math.max(c.r, c.g, c.b);
    return m > 1 ? c.multiplyScalar(1 / m) : c;
  }

  /**
   * The beams in the air this frame (render/lightBeams.js): what the air scatters (the fog, a damp
   * night's mist, the rain, falling snow; by day nothing shows), the haze between them and the eye,
   * the smoke where each runs (the air's grid, in the world's own frame), the motes' clock.
   */
  updateBeams(sim) {
    const W = this.weatherNow ?? {};
    const U = BEAM_UNIFORMS;
    const mist = 0.35 * Math.max(0, Math.min(1, ((this.rh ?? 0.5) - 0.88) / 0.1));
    const cold = (W.ambient ?? 15) <= 0.5;
    // (by day the world round a beam is as bright as it: not seen; indoors and underground, dark)
    const day = this.dark ? 0 : (this.dayF ?? 1) * Math.min(1, (this.light ?? 1) * 1.2);
    // (the dust in the air round the eye: a cloud blown off the settled layer, render/dustLayer.js)
    U.uBeamAir.value = beamScatter({ fog: Math.min(1, (W.fog ?? 0) + mist), rain: cold ? 0 : W.rain ?? 0, snow: cold ? Math.min(1, (W.rain ?? 0) / 8) : 0, dust: this.dustLayerR?.airDust ?? 0, day });
    U.uBeamTime.value = this.time ?? 0;
    U.uBeamFogD.value = this.scene.fog?.density ?? 0;
    BEAM_SMOKE.day = day;
    const w = sim?.world ?? this.world;
    this._beamW = w;
    const v = (this._beamV ??= new THREE.Vector3());
    BEAM_SMOKE.at = w?.smoke && this.root ? (this._beamAt ??= (x, y, z) => (this.root.worldToLocal(v.set(x, y, z)), smokeIn(this._beamW, v.x, v.y, v.z))) : null;
  }

  /** Put the fire light at the centre of the flames, brightness from the heat release. */
  updateFireLight(stats) {
    const w = this.world;
    if (!this.fireLightOn || !w) {
      this.fireLight.intensity = 0;
      return;
    }
    const { flame, ah } = w;
    // wall torches have lights of their own: their flames do not count towards the fire's light
    const torches = w.heaters.filter((h) => h.light).map((h) => h.pos);
    // (the flames' sums change only with the air's step (sim/air.js w.airVersion): not gone over, all
    // of the air's cells, every frame; the flicker below is the frame's)
    let key = `${w.airVersion}|${flame.length}`;
    for (const t of torches) key += `|${t[0]},${t[1]},${t[2]}`;
    const F = (this._fireSums ??= { w: null, key: null });
    if (w.airVersion === undefined || F.w !== w || F.key !== key) this.fireSums(w, torches, F);
    F.w = w;
    F.key = key;
    const { sx, sy, sz, s, sq } = F;
    if (s === 0) {
      this.fireLight.intensity *= 0.9;
      return;
    }
    this.fireLightAt(stats, sx, sy, sz, s, sq, ah);
  }

  /** The flames' sums over the air (into F: sx, sy, sz, s, sq), the torches' own left out. */
  fireSums(w, torches, F) {
    const { flame, anx, any, anz, NA, ah } = w;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let s = 0;
    let sq = 0; // (Σ f·r²: the fire's spread)
    // (a flame is in an awake block of the air, sim/activity.js: only those gone over, once there are blocks)
    const act = w.blockAct, dim = w.blockDim;
    const blocks = act && dim && act.length === dim[0] * dim[1] * dim[2] ? act : null;
    const B = AB;
    const cell = (a, ax, ay, az) => {
      const f = flame[a];
      if (f < 0.1) return;
      if (torches.length) {
        const px = (ax + 0.5) * ah;
        const py = (ay + 0.5) * ah;
        const pz = (az + 0.5) * ah;
        if (torches.some((t) => Math.abs(t[0] - px) < 0.8 && Math.abs(t[2] - pz) < 0.8 && py > t[1] - 0.6 && py < t[1] + 1.2)) return;
      }
      sx += f * ax;
      sy += f * ay;
      sz += f * az;
      s += f;
      sq += f * (ax * ax + ay * ay + az * az);
    };
    if (blocks) {
      const [bx, by] = dim;
      for (let b = 0; b < blocks.length; b++) {
        if (!blocks[b]) continue;
        const X = b % bx, Y = ((b - X) / bx) % by, Z = (b - X - Y * bx) / (bx * by);
        for (let az = Z * B; az < Math.min(anz, Z * B + B); az++)
          for (let ay = Y * B; ay < Math.min(any, Y * B + B); ay++)
            for (let ax = X * B; ax < Math.min(anx, X * B + B); ax++) cell(ax + anx * (ay + any * az), ax, ay, az);
      }
    } else
      for (let a = 0; a < NA; a++) {
        if (flame[a] < 0.1) continue;
        const ax = a % anx;
        const ay = ((a - ax) / anx) % any;
        cell(a, ax, ay, (a - ax - ay * anx) / (anx * any));
      }
    Object.assign(F, { sx, sy, sz, s, sq });
  }

  /** The fire's light from the flames' sums (updateFireLight). */
  fireLightAt(stats, sx, sy, sz, s, sq, ah) {
    const w = this.world;
    this.fireLight.position.set(((sx / s) + 0.5) * ah, ((sy / s) + 1) * ah, ((sz / s) + 0.5) * ah);
    // the reach of its light: the scene (a fire filling ~1/3 of it lights it like daylight), but no
    // more than the fire's own spread calls for (at least 30 m): in a big place (the city, 400 m
    // across) a burning car is not lit as a fire across the whole of it, which washed the streets
    // round it out white
    const spread = ah * Math.sqrt(Math.max(0, sq / s - ((sx / s) ** 2 + (sy / s) ** 2 + (sz / s) ** 2)));
    const reach = Math.min(this.diag, Math.max(30, 6 * spread + 3 * ah));
    // flicker, and scale so a fire filling ~1/3 of its reach lights it like daylight
    const ref = 1e5 * (reach / 10) ** 2;
    const torchW = w.heaters.reduce((q, h) => q + (h.light && h.on ? h.power : 0), 0);
    const k = Math.min(3, Math.sqrt(Math.max(0, stats.hrr - torchW) / ref + s * 0.002));
    const flick = 0.85 + 0.15 * Math.sin(this.time * 17) * Math.sin(this.time * 7.3);
    this.fireLight.intensity = 6 * k * flick * (reach / 3) ** 2;
    // out in daylight a fire (an eruption) lights its surroundings orange, it does not outshine
    // the sun: at most about twice the daylight a third of its reach away
    // (by night as by day: in the dark it is all the light there is)
    if (!this.dark) this.fireLight.intensity = Math.min(this.fireLight.intensity, 2 * Math.max(0.2, this.sun.intensity, 2.4 * (1 - (this.dayF ?? 1))) * (reach / 3) ** 1.6 * flick);
    // underground / indoors: a big fire lights the space up strongly, but not white (a blast's
    // fireball and the flames it starts would otherwise wash the whole place out)
    else this.fireLight.intensity = Math.min(this.fireLight.intensity, 14 * flick);
    // close by: the light is a point at the flames' middle, and the surfaces round a small fire
    // are within a metre of it, where its 1/d^1.6 is many times the daylight: a few hot voxels (a
    // charred trunk glowing) washed the trunk and the ground round it, and the view, out white.
    // At the fire's own size (its spread, a cell) the light it gives is held to FIRE_NEAR × the
    // daylight's (by night the dark's floor of it): a burning patch is lit orange by itself, a big
    // fire still lights its surroundings as before
    const near = Math.max(1.5, spread + ah);
    const day = Math.max(0.6, this.sun.intensity, 2.4 * (1 - (this.dayF ?? 1)));
    this.fireLight.intensity = Math.min(this.fireLight.intensity, FIRE_NEAR * day * near ** 1.6 * flick);
  }

  /**
   * Blend towards space (t = 0 on the ground … 1 above the atmosphere): the sky
   * goes black, the haze thins out, the stars come out, and the view reaches
   * much further (the ground far below, the spaceship far above).
   */
  setSpaceBlend(t) {
    t = Math.max(0, Math.min(1, t));
    if (!this.stars) {
      const n = 2500;
      const pos = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        pos.set([Math.cos(a) * r * 9000, u * 9000, Math.sin(a) * r * 9000], k * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
      alwaysDrawn(this.stars, 'the stars: all round the sky, whatever the camera');
      this.stars.renderOrder = -1;
      this.scene.add(this.stars);
    }
    if (Math.abs(t - (this.spaceT ?? 0)) < 1e-3 && this.stars.visible === t > 0) {
      this.stars.position.copy(this.camera.position);
      return;
    }
    this.spaceT = t;
    this.stars.visible = t > 0.02;
    this.skyR.group.visible = !!this.skyState && t <= 0.02;
    this.stars.material.opacity = t;
    this.stars.position.copy(this.camera.position);
    if (this.skyBase) this.scene.background = this.skyBase.clone().lerp(new THREE.Color(0x000004), t);
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.scene.background);
      this.scene.fog.density = (this.fogBase ?? 0.001) * (1 - t) ** 3;
    }
    const far = t > 0 ? 20000 : this.farBase ?? (this.diag ?? 50) * 30;
    if (this.camera.far !== far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    // no sky light up there: hard sunlight, dark shadows (a little fill so you can see inside)
    this.hemi.intensity = (this.dark ? 0.12 : this.hemiBase ?? 1.1) * (1 - 0.6 * t);
  }

  /**
   * Quality level 0 (full) .. 3: 1 = 75 % resolution, no ambient occlusion; 2 = half
   * resolution, no shadows; 3 = a third of the resolution.
   */
  setQuality(level) {
    const q = this.quality;
    q.level = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, level));
    const P = presetOf(q.level);
    this.preset = P;
    this.lightRig?.setBudget(P.lights); // (how many of the rig's lights this tier uses: never more made)
    this.bubbles?.setTier(P.name); // (a breath's bubbles and their patches: how many, how far, PLAN3 EO)
    // the audit's numbers (render/quality.js LIVE, render/qualityApply.js): the figures' and creatures'
    // detail distances, the leaf cards, the spray, the flames, the mirror's size... (no compile)
    applyQualityKnobs(P);
    // the land to the horizon at the tier's density (render/farLand.js: where it ends and its heights the same)
    if (this.world && this.farLand && this.farLandTier !== P.name) this.layGround(this.world);
    // the grass's fine blades (render/grassFur.js): thinner a level down, none at the lowest two
    this.trees?.setGrassDetail?.((this.grassUser ?? 1) * P.grass);
    this.shoreR?.setDetail(P.shore ?? 1); // (a shore's tufts, wrack and shells: fewer, simpler a level down)
    // the ground's marks and the dust's volume: their reach, counts, the dust's box and slices (render/groundMarks.js MARKS_TIERS, sim/groundDust.js DUST_TIERS)
    this.groundMarks?.setTier(P.name);
    this.groundDustR?.setTier(P.name);
    if (this.world) setDustTier(this.world, P.name);
    if (this.world) setDebrisTier(this.world, P.name); // (what a ram breaks out: sim/crush.js)
    // the settled layer: its grid's cell and how near it is drawn live (render/quality.js TIER_SECTIONS.dustLayer)
    this.dustLayerR?.setTier(P.name);
    // hanging cloth: how near its loose threads show, the holes it keeps, its normals' rate (render/quality.js TIER_SECTIONS.hangCloth)
    this.ropes?.setTier(P.hangCloth);
    if (this.world) setDustLayerTier(this.world, P.name);
    this.commandWallR?.setTier(P.name); // (the headcam feeds' size, how many a frame: render/commandWall.js COMMAND_WALL)
    this.surveilR?.setTier(P.name); // (the monitor feeds' size and rate: render/quality.js SURVEIL_QUALITY)
    this.passFluid?.setTier(P.name); // (a fluid wall's grid, its rings and dents: render/quality.js TIER_SECTIONS.passFluid)
    this.tyresR?.setTier(P.name); // (how near a tyre is squashed where it meets the ground, a rim's sparks: TIER_SECTIONS.tyres)
    // a tree close up: how near its kind's bark shows in the material, how near and on how many trees the growths (TIER_SECTIONS.treeDetail)
    setBarkTier(P.name);
    // the grass's blades a tuft and its clumps' variety; the far trees' impostor distance (src/files/rules/crowns.json)
    setCrownTier(P.name);
    this.treeDetailR?.setTier(P.name);
    this.animals?.setTier?.(P.name); // (the birds' feathers: how near as cards, on how many, the shading's reach: TIER_SECTIONS.feathers; the furred ones' coat cards, src/files/rules/coats.json)
    this.dogs?.setTier?.(P.name); // (the dogs' coat cards: the same, render/coatCards.js)
    this.monkeys?.setCoatTier?.(P.name); // (and the monkeys')
    this.insectsR?.setTier(P.name); // (the bees and flies: how many, how near whole, specks, a shimmer: TIER_SECTIONS.insects)
    this.swarms?.setTier(P.name); // (the painted swarms: instances a species, their reach: render/swarms.js SWARM_TIERS)
    this.caustics?.setTier(P.caustics); // (the caustics under and over the water: TIER_SECTIONS.caustics, FEAT-370)
    this.snow?.setTier(P.snowLook); // (the lying snow's close layer: its detail, near and far, TIER_SECTIONS.snowLook, FEAT-362)
    this.probeGI?.setTier(P.probeGI); // (the irradiance probes: their spacing, rays, budget, lookup: TIER_SECTIONS.probeGI)
    this.reflections?.setTier(P.name); // (every reflecting surface's level by distance, the planar budget, the probe: render/quality.js TIER_SECTIONS.reflect)
    // the trunks round close by (16 sides) on medium and up; low keeps them 8-sided (render/trees.js)
    if (this.trees) this.trees.roundBark = P.roundBark !== false;
    // the soldiers' kit that shows, and the glass shards drawn: by the tier (render/quality.js FX_TIERS)
    this.soldierFx?.setQuality(P);
    this.particles?.setQuality(P); // (the particles' pools, sorting, the distance they thin out from: render/particles.js)
    setBeamTier(P.beam ?? 1); // (the beams of torches, lamps and headlights in the air: render/lightBeams.js)
    this.cars?.setQuality(P); // (the plain cars' shaped bodies: render/carShape.js)
    this.helis?.setQuality?.(P); // (the helicopters' loft and blades: render/heliMesh.js, as fine as the cars')
    this.carWinter?.setQuality(P); // (the frost's pattern, the snow's shape, the plume's puffs: render/carWinter.js)
    this.hail?.setQuality(P);
    this.glassLight?.setQuality(P); // (the shafts' slices: render/glassLight.js, by the beams' tier) // (the hailstones falling and lying at most: render/hail.js)
    this.snowDriftR?.setQuality(P); // (the blowing snow's puffs: render/snowDrift.js)
    if (this.windowsR) this.windowsR.shardMax = fxOf(P).shards;
    setEdgeDecalTier(P.edgeDecals); // (the edge decals' and the trim's seams' far: TIER_SECTIONS.edgeDecals)
    this.trimR?.configure(P); // (the buildings' trim and rooms: TIER_SECTIONS.buildingTrim)
    // the creatures by the tier: the fish of a school drawn and from how far (render/seaLife.js), the apes' sculpt and fur (render/apes.js)
    this.seaLife?.setQuality?.(P);
    this.coverR?.setQuality(P); // (the grass's levels of detail: render/coverLod.js, PLAN3 HG)
    this.undersea?.setQuality(P); // (the sea's plants' and its bed's: the same)
    this.apes?.setQuality?.(P);
    this.sound?.setQuality?.(P); // (the boards' creak: its detail and voices, audio/sound.js; player/walk.js sets view.sound)
    // the textures (render/pbr.js: baked again only for another size), the world's surface
    setPBRQuality(P);
    setMaterialQuality(P); // (the material library: the detail now, the maps of what is made from here on: render/materials.js)
    // (the same size: nothing; smaller: copied from the mips at once; bigger: baked in the background)
    if (this.pbrMs !== undefined) bakePBR(this.pbrRenderer, P.tex, P.aniso).catch((e) => console.warn('pbr bake failed', e));
    if (this.surface) {
      this.surface.budgetMs = P.meshMs;
      this.surface.lodNear = P.lodNear;
      this.surface.roadIceQ = P.roadIce ?? 2; // (the road's water, ice and frost drawn: render/roadIce.js)
      // (how far a gentle slope's terraces are laid onto one ramp: meshed again when it changes)
      if (P.groundRamp && P.groundRamp !== this.surface.ramp) {
        this.surface.ramp = P.groundRamp;
        this.surface.invalidate();
      }
      // (the places left whose surface and props are kept built, hidden: a jump back is not a rebuild)
      this.surface.keep = this.props.keep = this.trees.keep = this.cars.keep = keptPlaces(P.keepPlaces, this.keepFloor);
    }
    // the sun's shadow map: its size (a new map, no compile), its softness
    if (this.sun.shadow.mapSize.x !== P.shadowMap) {
      this.sun.shadow.mapSize.set(P.shadowMap, P.shadowMap);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = P.softness;
    this.post?.configure({ ...P, ao: P.ao && this.aoOn, taaOff: this.taaOff });
    this.waterMirror.every = P.mirrorEvery ?? 1; // (the water's mirror drawn every so many frames: render/waterMirror.js mirrorDue)
    // the clouds: flat or a volume, its steps, its resolution, its range (render/clouds.js; no compile)
    this.clouds?.configure(P);
    this.skyR.configure(P); // (the night sky's stars, meteors, aurora: render/nightSky.js SKY_TIERS)
    if (this.scene.fog && this.fogRaw !== undefined) this.fogBase = this.scene.fog.density = Math.max(this.fogRaw, this.dark ? 0 : this.hazeOf(P, this.weatherNow));
    const scale = P.scale;
    const r = q.base * scale;
    this.renderer.setPixelRatio(r);
    const c = this.renderer.domElement;
    const w = c.clientWidth || c.width;
    const h = c.clientHeight || c.height;
    this.renderer.setSize(w, h, false);
    // (and TAAU's canvas at the device's pixels: fitCanvas)
    this.fitCanvas();
    // the shadows: off in the settings, really off (once: every lit shader recompiles); stepped down
    // by the frame time, only no longer drawn (the shadow pass skipped, its darkening at nothing):
    // a light's castShadow changed at run time recompiled every lit shader in the scene, twice
    // over with the composer's pass, ~20 s in software just as the frames were slow already
    const shadows = P.shadows && !this.forceNoShadows;
    this.sun.castShadow = !this.forceNoShadows;
    showShadow(this.sun, shadows);
    this.qualityNoShadows = !shadows;
    // the sun's near cascades (FEAT-346, AAA A12: render/shadowCascades.js): made at the start tier's count (a light added
    // later would recompile every lit program; none on the tiers without: their programs as before), hidden on a tier
    // without them; the cards' shadow pools with them (render/cardShadows.js)
    const C = (this.cascadeTier = P.cascades);
    if (this.nearCascades === undefined) {
      this.nearCascades = null;
      if (!this.webgpu && CASCADES_INSTALLED && C?.near > 0) {
        this.nearCascades = new NearCascades(C.near, C.tile);
        this.scene.add(this.nearCascades);
      }
    }
    this.nearCascades?.setTile(C?.tile);
    this.nearWanted = shadows && C?.near > 0 && !!this.nearCascades;
    if (!this.nearWanted) this.nearCascades?.show(false);
    setCardShadows(shadows && !!C?.cards && !!this.nearCascades, this.scene);
  }

  /**
   * Water reflections (Graphics, ui/settings.js): 'off' the sky's colour, nothing seen through;
   * 'sky' the bed seen bent through the water, the sky's colour mirrored; 'planar' and the scene
   * mirrored (render/waterMirror.js). Seen through, the water's voxels under its surface are not drawn.
   */
  setWaterReflections(mode) {
    this.waterMirror.setMode(mode);
    this.voxels.seeThroughWater = this.waterMirror.mode !== 'off';
    // (a pond's sheet at its level within its top voxel only where that voxel is not drawn: render/waterSurface.js POND.sink)
    if (this.inland) this.inland.seeThrough = this.voxels.seeThroughWater;
    // (and the smooth surface: render/worldSurface.js waterTop)
    if (this.surface && this.surface.seeThroughWater !== this.voxels.seeThroughWater) {
      this.surface.seeThroughWater = this.voxels.seeThroughWater;
      this.surface.forceAll = true;
    }
  }

  /**
   * Watch the frame time and step the quality down (or back up): each frame's time into the
   * ladder (render/quality.js governFrame: the median of windows of ~2 s, a step down that did not
   * help undone). Left out: the frames while a scene loads behind the loading screen, those that
   * compiled shaders (on a D3D11 GPU the large ones take seconds each while a scene, the figures or
   * a new place come in) and a second after, and those while a place is built in the background
   * (this.placeBusy, set by main.js: the prebuild. The scenery's background jobs are counted: they
   * keep to a few ms a frame, render/worldSurface.js, and in the great forest they ran for minutes).
   */
  governQuality() {
    if (!this.adaptive) return;
    const q = this.quality;
    const now = performance.now() / 1000;
    const ms = q.lastT ? (now - q.lastT) * 1000 : 0;
    q.lastT = now;
    if (this.loadingHold) {
      governReset(q, now); // (and ~20 s after it lifts: the scene settling)
      return;
    }
    // a camera cut: the window forgotten and the next CUT.holdS left out (quality.js cameraCut)
    const cp = this.camera.getWorldPosition((this._gqP ??= new THREE.Vector3()));
    const cd = this.camera.getWorldDirection((this._gqD ??= new THREE.Vector3()));
    if (cameraCut(q, [cp.x, cp.y, cp.z], [cd.x, cd.y, cd.z])) {
      governReset(q);
      q.skipUntil = Math.max(q.skipUntil ?? 0, now + CUT.holdS);
      q.cuts = (q.cuts ?? 0) + 1;
    }
    const progs = this.renderer.info?.programs?.length ?? 0;
    if (progs !== q.progs) {
      q.progs = progs;
      q.skipUntil = now + 1;
    }
    const skip = !ms || now < (q.skipUntil ?? 0) || !!this.placeBusy;
    // (software rendering no higher than medium)
    const to = governFrame(q, ms, now, skip, { top: this.softwareGpu ? AUTO_BEST + 1 : 0 });
    if (to != null) this.setQuality(to);
  }

  /**
   * What the water's mirror (render/waterMirror.js) leaves out: small things, and what is under
   * the water (its near plane is the water's: drawn for nothing). Each was a draw call or many, in a
   * mirror drawn at half the size and rippled, where a pigeon or a door's hinge does not show.
   */
  mirrorSkip() {
    const L = (this._mirrorSkip ??= []);
    L.length = 0;
    // (never a light: the lights the mirror is drawn with must be the frame's, or every material's
    // program is looked up again twice a frame, three.js's lights state changing; a group with a
    // light in it is left out by its other parts)
    // (which have one: looked again every 120 frames)
    if (!this._litCache || ++this._litAge > 120) {
      this._litCache = new Map();
      this._litAge = 0;
    }
    const lit = (o) => {
      let l = this._litCache.get(o);
      if (l === undefined) {
        l = false;
        o.traverse((c) => (l ||= !!c.isLight));
        this._litCache.set(o, l);
      }
      return l;
    };
    const add = (o) => {
      if (o.isLight) return;
      if (!lit(o)) L.push(o);
      else for (const c of o.children) add(c);
    };
    for (const r of [this.animals, this.doors, this.litter, this.blood, this.markers, this.groundMarks, this.flowersR, this.debris, this.furnitureR, this.windowsR, this.seaLife, this.cetaceans, this.kraken, this.giantSpiders, this.monkeys, this.apes, this.sandR, this.shards, this.webs])
      for (const k of ['group', 'mesh', 'points', 'root']) if (r?.[k]?.isObject3D) add(r[k]);
    return L;
  }

  /**
   * What is hidden has its matrices left alone: three.js composes every object's matrix every
   * frame, drawn or not, and the renderers' pools (a helicopter's tracers, a tank's puffs, a
   * flight's jets: 1 500 objects in the village, none in use) were most of it. The renderers'
   * groups and what is directly under them: not updated while hidden, again from the frame they
   * are shown (set here, after the updates, before anything is drawn).
   */
  skipHiddenMatrices() {
    // (three.js forces the whole tree below an object whose matrix it composed: the scene, the
    // root and a renderer's group, none of which moves, are not composed, only what is in them)
    if (this.scene.matrixAutoUpdate || this.root.matrixAutoUpdate) {
      this.scene.matrixAutoUpdate = this.root.matrixAutoUpdate = false;
      this.scene.updateMatrix();
      this.root.updateMatrix();
    }
    for (const g of this.root.children) {
      lazyMatrices(g);
      const p = g.position, q = g.quaternion, s = g.scale;
      const still = p.x === 0 && p.y === 0 && p.z === 0 && q.x === 0 && q.y === 0 && q.z === 0 && q.w === 1 && s.x === 1 && s.y === 1 && s.z === 1;
      const M = (this._stillGroups ??= new WeakSet());
      if (still && g.matrixAutoUpdate) {
        g.matrixAutoUpdate = false;
        g.updateMatrix();
        M.add(g);
      } else if (!still && M.has(g)) {
        // (moved after all: composed every frame again)
        g.matrixAutoUpdate = true;
        g.updateMatrix();
        M.delete(g);
      }
      if (g.visible) for (const c of g.children) lazyMatrices(c);
    }
  }

  /** The last world's geometries and textures no longer drawn let go (setWorld's, put off a few frames). */
  sweepNow() {
    const S = this.sweepLater;
    this.sweepLater = null;
    if (S) this.lastSweep = sweepGpu([this.scene, this.overlay], S.before);
  }

  render(dt, sim) {
    if (this.sweepLater && --this.sweepLater.frames <= 0) this.sweepNow();
    // (the velocity's previous frame: the skeletons' bones and the patches' times as they were last frame; render/velocity.js)
    if (!this.webgpu) velocityFrame();
    const stats = sim.stats;
    this.lightRig.nextFrame(); // (the lights given out again at this frame's first draw: render/lightRig.js)
    // (a program over the GPU's texture units named once in the console, when the programs change: render/textureUnits.js)
    // (WP-SHADERCOST2: only the programs whose compile is done are read, never one still compiling: that read waited for
    // the driver, the pasture's page held 104 s on the figure's; those still compiling looked at again each frame till read)
    const np = this.renderer.info?.programs?.length ?? 0;
    if (np !== this._unitsChecked || this._unitsWaiting) {
      this._unitsChecked = np;
      this._unitsWaiting = overBudget(this.renderer).waiting ?? 0;
    }
    // the material layers asked for since the last frame (render/pbr.js: lazily, cached)
    if (this.pbrMs !== undefined) pbrTick(this.pbrRenderer);
    // (the WebGPU path: the layers its materials asked for read back from the baker, every so often)
    if (this.webgpu) this.nodePbrFill();
    this.governQuality();
    // (a new world: the smooth surface's and the fluid wall's programs started now: precompileWorld)
    if (this._preWorld !== this.world) this.precompileWorld();
    this.time += dt;
    // a world camera looked through, a movie playing (cinema/director.js): the camera put there
    if (this.cinema?.active) this.cinema.update(dt);
    this.applyTone();
    this.natureFx.unshake(this.camera);
    if (this.controls.enabled) this.controls.update();
    // (the ground's tremble on the orbit camera: a quake, a blast near: render/natureFx.js)
    if (this.controls.enabled && !this.cinema?.active && this.world?.shake) this.natureFx.shakeCamera(this.camera, this.world, this.cameraLocal(), this.time);
    this.beginLod();
    // the places you are not in, as they look (render/scenery.js; set by main.js)
    if (this.scenery && this.proxies) this.scenery.update(this.proxies, this, dt);
    this.markers.update(this.time, this.world);
    const smooth = this.surfaceMode === 'smooth';
    const volumetric = this.smokeMode === 'volumetric';
    // (the cubes until the smooth surface has been meshed once)
    const smoothShown = smooth && this.surface.ready;
    if (this.voxels.mesh) this.voxels.mesh.visible = !smoothShown;
    this.updateSea();
    if (this.sea) this.ocean.update(this.world?.time ?? this.time); // (the simulation's clock: world.waveAt)
    if (this.sea && this.controls.enabled && !this.cinema?.active) this.keepEyeOutOfSea();
    // (its fine middle under the camera: a ship a mile out sat on its coarse outer cells)
    if (this.sea) this.ocean.follow(this.cameraLocal(), this.world.sea?.slopeX ?? 0, this.world.sea?.slopeZ ?? 0);
    if (this.sea) this.ocean.updateIce(this.world?.ice);
    // the white water where the ships' hulls meet the sea, their bow waves and wakes (render/ocean.js)
    if (this.sea) this.ocean.setShipFoam(this.world?.frigates?.length ? shipFoamOf(this.world, this.cameraLocal()) : null);
    this.updateWater(dt);
    this.skyR.update(this.camera, this.time, dt);
    // the clouds drifting, their shadows on the world (render/clouds.js)
    this.cloudL = updateClouds(sim.weather, this.world?.time ?? 0, this.skyR.sunDir, sim.cloudLife);
    // weather zones: their fog banks; the fog round the eye by the zone it is in (render/weatherZones.js)
    if (this.world?.weatherZones?.length) {
      this.fogBanks.update(this.time ?? 0, this.renderer?.domElement?.height ?? 800, this.scene.fog?.color, this.airLight());
      const eye = this.root.worldToLocal((this._eyeV ??= new THREE.Vector3()).copy(this.camera.position));
      const f = fogAt(this.world, sim.weather, [eye.x, eye.y, eye.z]);
      // (drawn as a volume, the bank closes round the eye by itself: render/weatherZones.js GroundFogPass)
      if (this.scene.fog && !(this.spaceT > 0.02)) this.scene.fog.density = f == null || this.groundFogOn ? this.fogBase : f > 0 ? (f * 3.5) / this.diag : 0.02 / this.diag;
    }
    this.lightning(dt, sim.weather);
    // underground the torches and the lamp cast the shadows; the whole voxel world going into
    // their six-sided shadow maps would cost far too much (and its walls block the light anyway)
    if (this.voxels.mesh) this.voxels.mesh.castShadow = !(this.dark && this.torchShadows);
    if (!smoothShown) this.voxels.update(this.time);
    if (smooth !== this.surface.visible) this.surface.setVisible(smooth);
    this.surface.mode = this.voxels.mode;
    this.surface.inPlay = !this.loadingHold;
    this.surface.update(this.time, this.camera);
    this.surface.group.visible = smooth && this.surface.ready;
    const scale = this.pointScale();
    this.handleEvents();
    this.smoke.points && (this.smoke.points.visible = this.smoke.enabled && !volumetric);
    this.flames.intensity = (volumetric ? 0.8 : 1) * (this.flameK ?? 1);
    this.particles.intensity = this.flames.intensity; // (every emissive particle by the DY rule, not the flames' alone)
    this.flames.update(dt, scale);
    if (!volumetric) this.smoke.update(scale, this.rh ?? 0.5);
    this.rain.update(dt, this.world, sim.weather, [this.camera.position.x, this.camera.position.y, this.camera.position.z]);
    this.hail.update(dt, this.world, sim.weather, [this.camera.position.x, this.camera.position.y, this.camera.position.z]);
    // the extinguisher / hose and every sprinkler that has gone off
    const sprays = [sim.spray];
    for (const s of this.world.sprinklers) if (s.active) sprays.push({ agent: 'sprinkler', nozzle: s.p, target: [s.p[0], s.p[1] - 2.4, s.p[2]], tank: { remaining: 1 } });
    // (the fire crews' hoses on a city's fire, near the eye: render/rescueGear.js, FEAT-467)
    if (this.world?.city?.fireCrews?.length) sprays.push(...hoseSprays(this.world, this.cameraLocal()));
    this.spray.update(dt, scale, sprays);
    this.debris.update(this.world);
    this.puddles.update();
    this.ice.update();
    this.enemies.update(this.world, this.time);
    // (the line simulation's budget by the tier: sim/lines.js LINE_TIERS)
    if (this.world && this.preset?.name) this.world.lineTier = this.preset.name;
    this.ropes.update(this.camera, { wind: sim.weather?.windSpeed ?? 0, t: this.time, dt, weather: sim.weather });
    this.softs.update(this.world, { t: this.time });
    this.dragons.update(this.world, this.time, dt);
    // (their moods close up by the tier, sim/animalLife.js; the season's coat on every creature: render/furShade.js)
    this.dogs.update(this.world, this.time, dt, this.camera.position);
    setCoatSeason(this.preset?.animalLife?.coat === false ? 0 : (this.world?.coatSeason ?? 0));
    // (the camera: far animals think less often, sim/animals.js, and are drawn cheaply or not at all)
    if (this.world) this.world.eye = [this.camera.position.x, this.camera.position.y, this.camera.position.z];
    this.animals.update(this.world, this.time, dt, this.camera.position, sim);
    // the bees and the flies (sim/insects.js): their budget and reach by the tier, drawn by distance (render/insects.js)
    if (this.world && this.preset?.name) this.world.insectTier = this.preset.name;
    this.insectsR.update(this.world, this.time, this.cameraLocal(), { light: this.breath?.light ?? 1, px: this.pointScale() });
    // the painted insects and fish schools (world.swarms): spawned by the eye, out by the day's weather (once a second)
    if (this.world?.swarms?.length) {
      if (!(this._swarmWxT > this.time - 1) || this._swarmWxT > this.time) (this._swarmWx = sim ? insectWeather(sim) : null), (this._swarmWxT = this.time);
      // (what scares them: swimmers, walkers, boats, sharks, the eye, a splash or a shot; gathered 10 times a second, faded each frame: sim/swarmThreats.js)
      const eye = this.cameraLocal();
      this._swarmThreats ??= new ThreatMemory();
      if (sim && (!(this._swarmThT > this.time - 0.1) || this._swarmThT > this.time)) (this._swarmSrc = swarmThreatSources(sim, eye)), (this._swarmThT = this.time);
      const packed = this._swarmThreats.update(this._swarmSrc ?? [], this.time, eye);
      this._swarmSrc = [];
      this.swarms.update(this.world, this.time, eye, this._swarmWx, packed);
    } else if (this.swarms.list) this.swarms.update(this.world, this.time, this.cameraLocal());
    // the weather on them: wet, mud, snow, sweat and the wind, a few times a second each; drips near the camera
    // the rain on what is made by hand (render/materials.js: wet, glossier, the porous darker; drying after)
    if (this.world) setMaterialWeather(sim?.weather ?? {}, { indoor: !!this.world.indoor || !!this.world.vacuum, dt });
    if (this.world) this.bodyWx.update(dt, sim, { world: this.world, cam: this.cameraLocal(), enemies: this.enemies, dogs: this.dogs, animals: this.animals, apes: this.apes, monkeys: this.monkeys, scale: this.pointScale(), light: this.breath.light ?? 1 });
    this.seaLife.update(this.world, this.time, dt, this.camera.position, this.sea ? this.ocean.uniforms.uHs.value : 0.3);
    {
      // (the wind that carries a blow's mist off: the weather's over the sea, 3 m up)
      const A3 = windAt({ weather: sim.weather }, 0, 3, 0, (this._wind3 ??= {}), { sea: true });
      const wv = [A3.vx, 0, A3.vz];
      if (this.world) this.shakeFx.update(this.world, this.cameraLocal(), this.cetaceans.pool); // (its spray into the splashes' pool, drawn with them)
      if (this.world) this.natureFx.update(this.world, this.cameraLocal(), { far: this.camera.far, sunDir: this.skyR.sunDir ? [this.skyR.sunDir.x, this.skyR.sunDir.y, this.skyR.sunDir.z] : null, time: this.time });
      this.cetaceans.update(this.world, this.time, dt, this.camera.position, { scale: this.pointScale(), sun: { color: this.sun.color, intensity: this.sun.intensity }, amb: (this._cetAmb ??= new THREE.Color()).copy(this.hemi.color).multiplyScalar(0.6 * this.hemi.intensity), wind: [wv[0], wv[2]] });
    }
    if (this.world?.krakens?.length || this.kraken.items.size) {
      // (the kraken; the swell over it on the sea; at night its points of light)
      const kl = (this._krakenLight ??= new THREE.Color()).copy(this.hemi.color).multiplyScalar(0.5 * this.hemi.intensity);
      kl.r = Math.min(0.95, kl.r + this.sun.color.r * 0.3 * this.sun.intensity);
      kl.g = Math.min(0.95, kl.g + this.sun.color.g * 0.3 * this.sun.intensity);
      kl.b = Math.min(0.95, kl.b + this.sun.color.b * 0.3 * this.sun.intensity);
      this.kraken.update(this.world, this.time, dt, this.camera.position, { night: Math.max(0, Math.min(1, 1 - this.sun.intensity / 0.8)), light: kl });
      if (this.sea) this.ocean.setSwells(this.kraken.swells(this.world));
      this.waveSpray.extraFoam = this.kraken.foamSpots();
    } else this.waveSpray.extraFoam = null;
    if (this.world?.giantSpiders?.length || this.world?.monkeys?.length || this.giantSpiders.items.size) {
      // (the forest's creatures: the giant spider, its web and its cocoons; the monkeys)
      const eye = (this._forestEye ??= new THREE.Vector3()).set(...this.cameraLocal());
      const night = Math.max(0, Math.min(1, 1 - this.sun.intensity / 0.8));
      const sd = this.skyR.sunDir;
      this.giantSpiders.update(this.world, this.time, dt, eye, {
        night,
        sun: sd ? (this._forestSun ??= new THREE.Vector3()).set(sd.x ?? sd[0], sd.y ?? sd[1], sd.z ?? sd[2]) : null,
        sunColor: (this._forestSunC ??= new THREE.Color()).copy(this.sun.color).multiplyScalar(Math.min(1.5, this.sun.intensity / 2)),
        amb: (this._forestAmb ??= new THREE.Color()).copy(this.hemi.color).multiplyScalar(0.5 * this.hemi.intensity),
        humidity: sim.weather?.humidity ?? 0.5,
        wind: Math.min(1, (sim.weather?.windSpeed ?? 2) / 8),
        px: 1 / this.pointScale(),
      });
      this.monkeys.update(this.world, this.time, dt, eye);
    }
    if (this.world?.apes?.length || this.world?.apeThrown?.length || this.apes.figs.size) this.apes.update(this.world, this.time, dt, (this._apeEye ??= new THREE.Vector3()).set(...this.cameraLocal()));
    if (this.world?.subs?.length || this.world?.torpedoes?.length || this.subs.active) this.subs.update(this.world, this.time, dt, this.camera, { sea: this.sea, ocean: this.sea ? this.ocean : null, scene: this.scene, scale: this.pointScale(), sky: this.skyR, murkCap: this.murkCap });
    // (the camera's water, the sea's or a lake's murk round it, with no submarine about too)
    else if (this.world) this.subs.cameraWater(this.world, this.camera, { sea: this.sea, scene: this.scene, sky: this.skyR, murkCap: this.murkCap }, this.world.sea?.level ?? 0, this.time);
    // (the sea's spray, and the boats' own on a lake or a river: sim/hullSpray.js)
    if (this.sea || this.world?.floats?.length) this.waveSpray.update(dt, { cam: this.cameraLocal(), weather: sim.weather, sun: { dir: this.skyR.sunDir, color: this.sun.color, intensity: this.sun.intensity }, amb: (this._sprayAmb ??= new THREE.Color()).copy(this.hemi.color).multiplyScalar(0.6 * this.hemi.intensity), scale: this.pointScale(), lens: !this.controls.enabled && !this.cinema?.active });
    if (this.wire.world !== this.world) this.wire.setWorld(this.world);
    this.wire.update();
    this.loose.update(this.world);
    this.fountainJets.update(this.world);
    this.furnitureR.update(this.world, this.camera);
    this.phoenixes.update(this.world, this.time, dt, sim);
    this.patches.update(this.time, sim.patches, this.voxels.mode, dt, scale);
    this.flames.skip = this.patches.coarseSkip;
    this.snow.update(this.time);
    // (the drawn surface the snow lies on, from above: render/snow.js drawBed)
    if (this.snow.mesh) this.snow.drawBed(this.renderer, this.scene, this.surface);
    // (its dust and spray lit as the ground is: by the sun, a little by the sky at night)
    this.groundMarks.light = Math.min(1, 0.08 + 0.6 * this.sun.intensity) * (this.light ?? 1);
    {
      // the marks lit by the sun's way and its share of the light; the dust's volume round the eye
      const camL = this.cameraLocal();
      const sd = this.skyR.sunDir;
      const GM = this.groundMarks;
      if (sd) GM.sun.set(sd.x, sd.y, sd.z).normalize();
      const sunI = Math.max(0, this.sun.intensity) * (sd && sd.y > 0 ? 1 : 0), hemiI = this.hemi.intensity;
      GM.sunK = sunI / (sunI + hemiI * 0.9 + 1e-3);
      GM.update(camL);
      if (this.world) setDustFocus(this.world, camL);
      const wn = this.world?.windNow ?? [0, 0];
      this.groundDustR.update(this.camera, dt, { sunDir: GM.sun, sun: (this._dustSun ??= new THREE.Color()).copy(this.sun.color).multiplyScalar(this.sun.intensity), sky: (this._dustSky ??= new THREE.Color()).copy(this.hemi.color).multiplyScalar(0.55 * this.hemi.intensity), wind: wn });
      // the settled layer: live close up, baked far off; its lifted puffs; the baked cover's uniforms (render/dustLayer.js)
      const fw = this.camera.getWorldDirection((this._dlF ??= new THREE.Vector3()));
      this.dustLayerR.update(camL, dt, { indoor: !!this.world?.indoor, ahead: [camL[0] + fw.x * 0.8, camL[1] + fw.y * 0.8, camL[2] + fw.z * 0.8] });
    }
    this.sandR.update(dt, this.cameraLocal());
    this.updateSnowCover();
    this.updateBreath(dt, sim, scale);
    this.updateFireLight(stats);
    this.updateTorchLights();
    this.torches.update(this.time);
    this.smithy.update(dt, this.time);
    this.vehicles.update(this.time);
    this.flights.update(this.time, dt);
    this.helis.update(this.time, dt);
    this.tankFx.update(dt);
    this.impactFx.update(dt, this.light ?? 1);
    this.spellFx.air = this.airLight(); // (the conjured cloud lit by the light there is: dim by night)
    this.spellFx.update(dt);
    this.zoneFx.update(dt, this.world?.timeZones ? (p) => timeRateAt(this.world, p) : null);
    this.spellAreas.update(dt);
    this.passFluid.update(dt);
    // (after the figures' clips: their severed bones folded, crushed parts, the unseen hidden; the post's senses pass)
    this.bodyHarm.update(dt, { world: this.world, enemies: this.enemies, camera: this.camera, root: this.root, flames: this.flames, post: this.preset?.post && !this.webgpu ? this.post : null, playerSenses: this.playerSenses });
    this.soldierFx.update(dt, this.time ?? 0, { camera: this.camera, dark: this.dark, light: this.light ?? 1, fog: this.weatherNow?.fog ?? 0, rain: this.weatherNow?.rain ?? 0, dust: this.dustLayerR?.airDust ?? 0 });
    this.props.update(dt);
    this.voxelDecals?.update(dt);
    {
      // the webs: in reach of the camera, lit by the sun (render/webs.js)
      const sd = (this._webSun ??= new THREE.Vector3()).copy(this.sun.position).sub(this.sun.target.position).normalize();
      const rs = this.renderer.getDrawingBufferSize((this._webRes ??= new THREE.Vector2()));
      this.webs.update(dt, this.light ?? 1, this.cameraLocal(), { dir: sd, color: this.sun.color }, [rs.x, rs.y]);
    }
    this.flowersR.update();
    this.coverR?.update(this.cameraLocal());
    this.climbRocks.update(this.climbWorld);
    this.litter.update();
    this.rainPuddles.update(dt, this.webgpu ? null : this.renderer, this.cameraLocal()); // (the rain's waves on them near the eye: render/puddleWaves.js)
    this.undersea.update(this.time, this.world, this.cameraLocal(), SEA_WAVES); // (the sea's plants in its current and the waves' surge)
    this.windowsR.update();
    this.trimR.update(this.time ?? 0, this.dark ? 1 : 1 - (this.dayF ?? 1));
    // the sun through the glass (render/glassLight.js): its strength on the ground now (not the moon's)
    const sunUp = !this.dark && (this.skyState?.sun?.elevation ?? (this.skyState ? -1 : 30)) > 0;
    this.glassLight.update(dt, this._sd ? [this._sd.x, this._sd.y, this._sd.z] : [0.3, 1, 0.2], sunUp ? Math.min(1, this.sun.intensity / 2.4) : 0, this.weatherNow ?? {}, this.sun.color, this.rh ?? 0.5);
    this.updateBeams(sim);
    // (the night's tone in the grade: render/post.js; underground and in a dark hall, some of it)
    if (this.post?.grade) this.post.grade.material.uniforms.uNight.value = this.dark ? 0.6 : 1 - (this.dayF ?? 1);
    // (the stars behind the haze and the fog round the eye: render/sky.js)
    this.skyR.starFog(this.scene.fog?.density ?? 0, this.weatherNow?.fog ?? 0);
    // (the aerial perspective: the far land fading to the sky that way, every material's fog: render/sky.js aerial, FEAT-345)
    this.skyR.aerial(!this.dark && !!this.skyState && !(this.spaceT > 0.02), this.weatherNow?.fog ?? 0);
    this.lampsR.update(this.time ?? 0, this.camera);
    {
      // (the lights' schedule: night, hour of the day, season and whether the sun is up)
      const sky = sim?.sky, W = sim?.weather;
      const night = !!(sky ? sky.night > 0.3 || sky.elevation < 2 : this.dark);
      const hour = Number.isFinite(W?.time) ? W.time : Number.isFinite(this.weatherNow?.time) ? this.weatherNow.time : undefined;
      const season = W?.season ?? this.weatherNow?.season ?? this.season;
      this.sceneLights.update(this.time ?? 0, { night, hour, season, sunUp: sky ? sky.elevation > -0.833 : undefined });
    }
    this.surveilR.update(this.time ?? 0, sim);
    this.commandWallR.update(this.time ?? 0);
    this.laserR.update(dt, this.time ?? 0);
    this.catapultR.update(this.time ?? 0);
    updateGlassRain(dt, sim.weather); // the beads on the glass (render/glassRain.js)
    this.shards.update(dt);
    this.vision.update(dt, this.cameraLocal?.());
    this.doors.update(dt);
    // (the camera's direction for the grass fur: only what is in front of it)
    const cd = this.camera.getWorldDirection(this._camDir ?? (this._camDir = new THREE.Vector3()));
    this.trees.fur.camDir = [cd.x, cd.y, cd.z];
    if (this.coverR) this.coverR.camDir = this.trees.fur.camDir; // (and the corn's: render/cornField.js)
    this.trees.update(this.time, this.cameraLocal());
    // the bark's north, damp and windward side; the growths on the nearest trees (render/barkLook.js, render/treeDetail.js)
    setBarkWeather(sim?.weather);
    this.treeDetailR.update(this.world, this.trees, this.time, this.cameraLocal(), { season: this.season ?? 'summer' });
    this.volcanoes.update(this.time);
    this.waterworks.update(dt, this.world.time ?? this.time);
    this.waterForceR.update(dt);
    this.floats.update(dt, this.camera);
    this.voyages.update(dt, this.time);
    this.cars.update(dt, this.camera);
    this.tyresR.update(dt, this.camera, this.cars, this.world);
    if (this.cityLife.world?.city) this.cityLife.update(dt, this.cameraLocal());
    this.cityMarks.update(this.world);
    this.cityProps.update(this.world, this.cameraLocal()); // (the eye: its hydrants' and signs' rungs, FEAT-412)
    this.rescueGear.update(this.world, this.cameraLocal()); // (the eye: the stretchers' rungs, the hoses' paths, FEAT-467)
    this.routeProps.update(this.world);
    this.transit.update(this.world, this.cameraLocal()); // (its world handed over: it was never given one, so nothing was drawn; the camera: an airport's travellers near it, FEAT-272)
    this.routeTraffic.update(this.world, this.cameraLocal());
    this.airports.update(this.world, this.cameraLocal());
    this.trains.update(dt);
    this.terminal.update();
    this.gates.update(dt);
    this.blood.update(this.time);
    this.brass.update(presetOf(this.quality.level).name);
    this.closeCombat.update(this.world);
    this.ossuary.update(this.time, this.root.worldToLocal(this._camLocal.copy(this.camera.position)));
    this.updateFlash(dt);
    this.updateBolts(dt);
    this.updateParticles(dt, sim);
    this.skipHiddenMatrices();
    const r = this.renderer;
    // behind the loading screen the scene is drawn only every loadDrawMs (PLAN3 GC): enough to find what
    // is new and start its programs (render/asyncCompile.js), not every frame. Each draw there was a full
    // frame (the shadow, the post chain, the sky's light) no one saw: the page's thread and the GPU's were
    // busy with them while the surface was meshed and the programs compiled (35 of a cold load's 42 s in
    // frames). Between draws only the compiles are looked at. (?loadDraw=0: every frame drawn)
    if (this.loadingHold && this.loadDrawMs > 0) {
      const t = performance.now();
      if (t - (this._loadDrawAt ?? -Infinity) < this.loadDrawMs) {
        this.asyncCompile?.flush();
        this.warmPrograms();
        return;
      }
      this._loadDrawAt = t;
    } else this._loadDrawAt = -Infinity;
    // (the air grid's smoke as a volume: in the one media pass where the post-processing is on, render/media.js;
    // its own pass, the scene drawn twice, only without it)
    const useVolume = volumetric && this.smoke.enabled && !this.preset.post && !this.webgpu;
    let aoDepth = null;
    let overlayDone = false;
    // the light: the sky's (image-based) and the hemisphere's share of it, the shadow round the view
    this.updateEnvironment();
    this.probeGI?.update(this); // (the probes: a batch traced in the worker, the texture sent: render/probeGI.js)
    const ibl = this.preset.ibl;
    this.scene.environmentIntensity = ibl ? 0.9 : 0;
    const hemiWas = this.hemi.intensity;
    // (the image-based light carries the sky's by day, so the hemisphere's is cut to 40 %; by night the
    // sky dome it is made from is a deep navy that lights almost nothing, and with the hemisphere cut
    // too the ground under a moonless night was black (tankDuel's conjured night): kept whole then)
    if (ibl) this.hemi.intensity = hemiWas * iblHemiShare(this.dayF);
    // lightning's light, for this draw only; the clouds marched for this camera (the levels with them as a volume)
    const flashWas = this.flashOn();
    // (the volume clouds: a GLSL march into WebGL targets, not on the WebGPU path yet: gpuPath.json notPorted)
    if (this.skyR.group.visible && !this.skyR.uniforms.uUnder.value.w && !this.webgpu) {
      this.camera.updateMatrixWorld();
      const db = this.renderer.getDrawingBufferSize((this._cloudRes ??= new THREE.Vector2()));
      this.clouds.render(this.camera, db.x, db.y);
    } else this.clouds.ok = false;
    this.fitShadows();
    // the culling (render/culling.js): the moving things' bounds for every pass's frustum test, and what the
    // voxel world hides from the eye left out of the eye's draws (the shadow pass and the mirrors still draw it)
    this.camera.updateMatrixWorld();
    (this.culling ??= new Culling(this)).hook(this.scene, r, this.camera);
    // (the x-ray and the echo see people through walls, render/anatomyVision.js: nothing hidden behind the world then)
    this.culling.enabled = (this.vision?.mode ?? 'off') === 'off';
    this.culling.update(this.world, this.camera, this.root, this.preset);
    if (this.culling.debug) this.culling.overlay();
    // small things far off left out of this frame (render/detailCull.js; the tier's detailPx, shadowPx):
    // under a pixel or two not drawn, a few pixels across not drawn into the sun's map; put back after
    if (this.preset?.detailPx || this.preset?.shadowPx) {
      this.camera.updateMatrixWorld();
      const db = r.getDrawingBufferSize((this._cullRes ??= new THREE.Vector2()));
      (this.detailCull ??= new DetailCull()).apply(this.scene, this.camera, db.y, { detailPx: this.preset.detailPx, shadowPx: this.preset.shadowPx, shadows: this.sun.shadow.intensity > 0 && this.sun.shadow.autoUpdate });
    }
    // the water's mirror drawn, the copy of the scene behind it armed (render/waterMirror.js)
    // (on the WebGPU path the mirror only, as gpuPath.json sea.mirror has it: render/waterMirror.js; the probes are WebGL cube targets)
    // (WP-SSR2: the window glass and the sea trace their own reflections on the copy it takes, where the tier has it: render/ssr.js)
    this.waterMirror.ssrBlend = !this.webgpu && !!this.preset.post && !!this.post?.ssrBlendOn;
    this.waterMirror.prepare(this, [this.inland.mesh, this.rainPuddles.mesh, this.puddles.mesh, this.sea, this.waterworks.group]);
    // every other reflecting surface's level, the planar ones due (the water's mirror one of the frame's budget), the probe (render/reflections.js)
    // (and, while a close face's tier asks for it, the probe for the eyes' corneas: operator/eyeAim.js, FEAT-348)
    if (!this.webgpu) {
      this.reflections.eyesWant = eyeProbeWanted();
      bindEyeProbe(null); // (not read by the eyes while the probe is drawn into: no feedback loop)
      this.reflections.frame(this, dt);
      bindEyeProbe(this.reflections.eyesWant && this.reflections.probe?.filled >= 6 ? this.reflections.probe.rt.texture : null);
    }
    // the weather zones' fog banks: a volume in the post-processing, else the points
    this.groundDustR.viaMedia = this.sandR.haze.viaMedia = !!this.preset.post;
    if (this.world?.weatherZones?.length) {
      const viaPost = !useVolume && !!this.preset.post && !this.webgpu;
      if (viaPost) this.ensureComposer();
      this.camera.updateMatrixWorld();
      this.groundFogOn = this.fogBanks.updatePass(this.post?.groundFog, viaPost, this.camera, this.root, this.time ?? 0, this.scene.fog?.color, this.preset.fogSteps ?? 12);
    } else if (this.post?.groundFog) this.post.groundFog.enabled = this.groundFogOn = false;
    if (this.preset.post && !this.webgpu) this.updateMedia(volumetric && this.smoke.enabled);
    // the volumetric fog's medium and light (AAA-24: render/froxelFog.js, render/tslFog.js)
    if (this.preset.post && !useVolume) {
      this.ensureComposer();
      this.updateVolumetricFog();
    }
    if (useVolume) {
      this.volume.showSteam = this.smoke.showSteam;
      this.volume.density = this.smoke.density;
      this.volume.render(this.scene, this.camera, this);
    } else if (this.preset.post && this.webgpu) {
      // the WebGPU path: the scene through the node chain (render/nodePost.js); the overlay is in the scene there (its particles' TSL port)
      this.ensureComposer();
      this.post.render();
      overlayDone = true;
    } else if (this.preset.post) {
      // (the flames and spray are drawn inside it, before the bloom: render/post.js)
      this.ensureComposer();
      this.post.ao.enabled = this.preset.ao && this.aoOn;
      this.post.overlayEarly.enabled = !this.post.ao.enabled;
      this.post.overlayLate.enabled = this.post.ao.enabled;
      // (behind the loading screen, while the passes' own programs are still compiling: the scene alone
      // into the composer's target, its programs found and started; drawn now, each pass's program would be
      // waited for at once, the page held: PLAN3 GC)
      if (this.loadingHold && !this.post.programsReady()) {
        r.setRenderTarget(this.composer.readBuffer);
        r.render(this.scene, this.camera);
        r.setRenderTarget(null);
      } else {
        // the TAA (render/taa.js): the cut test, the matrices, the projection's sub-pixel jitter for this frame's draw
        this.syncTaa();
        const T = this.post.temporal;
        const db = r.getDrawingBufferSize((this._taaRes ??= new THREE.Vector2()));
        T.beginFrame(this.camera, db.x, db.y);
        try {
          this.post.render();
        } finally {
          T.endFrame();
        }
      }
      overlayDone = true;
    } else r.render(this.scene, this.camera);
    this.waterMirror.finish();
    this.detailCull?.restore();
    this.culling.finish();
    // overlay: flames, sparks, spray. After the volume (or AO) pass the screen has no depth
    // buffer, so the particles test against the scene depth texture themselves.
    const depth = useVolume ? this.volume.target.depthTexture : aoDepth;
    const res = r.getDrawingBufferSize(this._res ?? (this._res = new THREE.Vector2()));
    for (const m of [this.flames.material, this.spray.material]) {
      m.uniforms.uUseDepth.value = depth ? 1 : 0;
      m.uniforms.uDepth.value = depth;
      m.uniforms.uRes.value.copy(res);
    }
    this.hemi.intensity = hemiWas;
    this.flashOff(flashWas);
    if (!overlayDone && !this.webgpu) {
      r.autoClear = false;
      r.render(this.overlay, this.camera);
      r.autoClear = true;
    }
    // ... and its lens and look over the frame (render/cinePost.js); nothing otherwise
    // (the cinema's lens and looks are WebGL passes: not on the WebGPU path yet)
    if (this.webgpu) {
      // nothing
    } else if (this.cinema?.active) this.cinema.afterRender();
    // ... or Play's view option: a film look, lens flare, motion blur, depth of field over your own view (cinema/director.js renderPlay; PLAN3 EL)
    else if (this.cinema && this.playLook && (this.playLook.look || this.playLook.flare || this.playLook.motionBlur || this.playLook.dof) && (this.playLookGate?.() ?? true)) this.cinema.renderPlay(this.playLook);
    // the programs of what was held back this frame: their compiles started, the ready ones drawn next frame
    this.asyncCompile?.flush();
    this.warmPrograms();
  }

  /**
   * Every so often, what is in the scene and shown but out of the view queued for its programs too
   * (render/asyncCompile.js warm): compiled with the scene's, not when it first comes into view after the
   * scene said it was ready (PLAN3 HJ). About twice a second; a walk of the scene's shown objects.
   */
  /**
   * The WebGPU path's setup (FEAT-332): a small hidden WebGL2 renderer that bakes the PBR layers (render/pbr.js, as on
   * the WebGL path), the copies the node materials sample (pbr.js pbrContext, filled from the baker), and the node
   * materials hooked into the renderer (render/tslMaterials.js). → the baker.
   */
  initNodePath() {
    const N = this.nodes;
    const R = N.RULES.pbrContext;
    const baker = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
    baker.setSize(1, 1, false);
    const size = Math.min(R.maxSize, presetOf(this.quality.level).tex ?? R.maxSize);
    const ctx = N.pbrContext(size);
    this.nodePbr = { ctx, baker, fillEvery: R.fillEveryMs, at: -Infinity, running: null };
    N.installNodeMaterials(this.renderer, {
      ctx,
      fill: () => (this.nodePbr.at = -Infinity),
      // (the voxel surface may show any layer)
      wantAll: () => N.PBR_NAMES.forEach((n) => ctx.want(n)),
    });
    // the aerial perspective in the fog's slot of every node material (render/tslAerial.js: the same uniforms and table
    // as WebGL's fog chunks, render/aerialPerspective.js)
    if (N.aerialFogNode) this.scene.fogNode = N.aerialFogNode(() => this.scene.fog);
    return baker;
  }

  /** The layers the node materials asked for, read back from the baker into their copies (render/pbr.js pbrContextFill). */
  nodePbrFill() {
    const P = this.nodePbr;
    if (!P || P.running) return;
    const t = performance.now();
    if (t - P.at < P.fillEvery) return;
    P.at = t;
    if ([...P.ctx.wanted].every((k) => P.ctx.filled.has(k))) return;
    // (never waiting for a bake: the layers baked read back within a budget a call, the rest at the next; WP-GPUWORLD3)
    const R = this.nodes.RULES.pbrContext;
    P.running = this.nodes
      .pbrContextFill(P.ctx, P.baker, { badExtremeShare: R.badExtremeShare, wait: false, budgetMs: R.fillBudgetMs })
      .catch((e) => console.warn('pbr layers for WebGPU', e))
      .finally(() => (P.running = null));
  }

  warmPrograms() {
    const t = performance.now();
    if (!this.asyncCompile?.warm || t - (this._warmAt ?? -Infinity) < 500) return;
    this._warmAt = t;
    this.asyncCompile.warm(this.scene);
  }

  /** The nearest burning torches each light their surroundings, flickering. */
  updateTorchLights() {
    const w = this.world;
    const [cx, cy, cz] = this.cameraLocal();
    // candles standing together (an altar's, a candelabra's) are one light: a point light a
    // hand's width over a white cloth burns it white (the inverse square), where the dozen
    // flames together light it as a soft glow from over them
    const lit = w.heaters.filter((h) => h.light && h.on);
    const groups = [];
    for (const h of lit) {
      if (h.kind !== 'candle') {
        groups.push({ h, pos: h.pos, n: 1 });
        continue;
      }
      const p = h.patchLive && h.flamePos ? h.flamePos : h.pos;
      const k = Math.min(2, Math.max(0.3, (h.power || 70) / 70));
      let g = groups.find((q) => q.candle && Math.hypot(q.c[0] / q.n - p[0], q.c[1] / q.n - p[1], q.c[2] / q.n - p[2]) < 0.7);
      if (!g) groups.push((g = { h, candle: true, c: [0, 0, 0], n: 0, k: 0 }));
      for (let i = 0; i < 3; i++) g.c[i] += p[i];
      g.n++;
      g.k += k;
    }
    for (const g of groups) if (g.candle) g.pos = [g.c[0] / g.n, g.c[1] / g.n + 0.04 + Math.min(0.3, 0.12 * Math.sqrt(g.n)), g.c[2] / g.n];
    const src = groups.map((g) => ({ ...g, d: Math.hypot(g.pos[0] - cx, g.pos[1] - cy, g.pos[2] - cz) }));
    src.sort((a, b) => a.d - b.d);
    this.torchLights.forEach((l, k) => {
      const s = src[k];
      if (!s) {
        l.intensity = 0;
        return;
      }
      const o2 = w.o2[this.flames.world ? Math.max(0, Math.min(w.NA - 1, w.airIdx(Math.floor(s.h.pos[0] / w.ah), Math.floor((s.h.pos[1] + 0.2) / w.ah), Math.floor(s.h.pos[2] / w.ah)))) : 0] ?? 0.232;
      const f = Math.max(0, Math.min(1, (o2 - 0.135) / 0.097)); // a torch dims and dies as the oxygen goes
      l.position.set(s.pos[0], s.pos[1] + (s.candle ? 0 : 0.25), s.pos[2]);
      // the nearest two cast shadows (bones, skulls, people in the light of a torch)
      // (stepped down by the frame time: kept, only not drawn, as the sun's: setQuality)
      const shadow = this.torchShadows && !this.forceNoShadows && k < 2;
      showShadow(l, shadow && !this.qualityNoShadows);
      if (l.castShadow !== shadow) {
        l.castShadow = shadow;
        l.shadow.mapSize.set(512, 512);
        l.shadow.camera.near = 0.05;
        l.shadow.camera.far = 7;
        l.shadow.bias = -0.003;
        l.shadow.normalBias = 0.02;
        l.shadow.radius = 3;
      }
      // (a candle: a warm pool of light round it, steadier than a torch)
      // a candle gives about a twentieth of a torch's light (its heat release, ~70 W against
      // ~1.5 kW); a dozen of them on an altar together, each at a torch's share, burnt it white
      l.intensity = s.candle ? 0.33 * s.k * f * (0.95 + 0.05 * Math.sin(this.time * 9 + k)) : 6.5 * f * (0.8 + 0.2 * Math.sin(this.time * 13 + k) * Math.sin(this.time * 7.7 + k * 2));
    });
  }

  /** New explosion events: a bright flash and a burst of sparks. */
  handleEvents() {
    const w = this.world;
    if (!w) return;
    for (const e of cursor(this, 'view').read(w)) {
      if (e.type === 'lightning') {
        this.addBolt(e.pos);
        continue;
      }
      // a bullet's strike: what flies out of the face (render/impactFx.js)
      if (e.type === 'bulletImpact' || e.type === 'hailImpact') {
        this.impactFx.event(e);
        continue;
      }
      if (e.type !== 'explosion' || e.name === 'lightning') continue;
      // (under the water: no flash, no burning sparks; its dome and plume are render/shakeFx.js's)
      if (e.under) continue;
      // no white flash where there is no fireball (an eruption: rock and ash, lit by the lava)
      // (its own power where the event gives one: a shell bursting in daylight lights its surroundings, not the whole range)
      if (e.flash !== false) this.flash = { t: 0, pos: e.pos, power: e.flashPower ?? Math.min(4, 0.5 + Math.cbrt(e.energy / 1e5)) };
      const n = Math.min(600, 150 + Math.round(e.energy / 2000));
      for (let k = 0; k < n; k++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(Math.random() * 2 - 1) * 0.8;
        const sp = 4 + Math.random() * 14;
        this.flames.spawn(e.pos[0], e.pos[1], e.pos[2], Math.sin(ph) * Math.cos(th) * sp, Math.abs(Math.cos(ph)) * sp, Math.sin(ph) * Math.sin(th) * sp, 0.6 + Math.random() * 1.6, Math.max(0.01, w.h * 0.25), 1, 1);
      }
    }
  }

  /**
   * A lightning bolt (sim/lightning.js): a jagged, branching channel from the clouds down to
   * where it struck, blue-white, flickering two or three times over a quarter of a second; the
   * sky lights up with it and its light falls on the ground round it.
   */
  addBolt(p) {
    const pts = [];
    // (from the clouds' base, as far up as it is drawn)
    const top = [p[0] + (Math.random() - 0.5) * 60, p[1] + Math.max(180, Math.min(300, CLOUD_UNIFORMS.uCloudBase.value - p[1])), p[2] + (Math.random() - 0.5) * 60];
    const main = [];
    // a stepped leader's path: short straight runs that kink every few metres, wandering
    const n = 70;
    let off = [0, 0];
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      if (k > 0 && k < n) off = [off[0] * 0.9 + (Math.random() - 0.5) * 7, off[1] * 0.9 + (Math.random() - 0.5) * 7];
      const q = [top[0] + (p[0] - top[0]) * u + off[0] * Math.min(1, (1 - u) * 6), top[1] + (p[1] - top[1]) * u, top[2] + (p[2] - top[2]) * u + off[1] * Math.min(1, (1 - u) * 6)];
      main.push(q);
    }
    // (a glowing channel: a thin white core and a wide faint glow round it; GL lines are one pixel)
    const group = new THREE.Group();
    const core = new THREE.MeshBasicMaterial({ color: 0xf4f7ff, transparent: true, opacity: 1, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
    const glow = new THREE.MeshBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.22, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
    const seg = (list, r) => {
      const curve = new THREE.CatmullRomCurve3(list.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.0);
      const n = list.length * 2;
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n, r, 5, false), core));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n, r * 3, 6, false), glow));
      void pts;
    };
    seg(main, 0.18);
    // its branches: forks off the channel that die out in the air
    for (let b = 0; b < 4; b++) {
      const k0 = 8 + Math.floor(Math.random() * 45);
      let q = main[k0].slice();
      const dir = [(Math.random() - 0.5) * 2, -1 - Math.random(), (Math.random() - 0.5) * 2];
      const br = [q];
      for (let k = 0; k < 8; k++) {
        q = [q[0] + dir[0] * 3 + (Math.random() - 0.5) * 3, q[1] + dir[1] * 3, q[2] + dir[2] * 3 + (Math.random() - 0.5) * 3];
        br.push(q);
      }
      seg(br, 0.08);
    }
    group.renderOrder = 4;
    this.root.add(group);
    // (its light: flashOn, from where its channel leaves the cloud; no point light over the strike,
    // which blew what stood near to white)
    (this.bolts ??= []).push({ line: group, t: 0, p, top: this.root.localToWorld(new THREE.Vector3(...top)).toArray() });
    // its light on the ground round it (a moment, bright, not a blast's fireball)
  }

  /**
   * The bolts' strokes on their own clock: the frame's time, but never more than BOLT_STEP a frame,
   * so each stroke is drawn (and lights the scene) for a frame at least however slow the frames are
   * (on the laptop, the intro's storm at a few frames a second missed the strokes, and the flash).
   */
  updateBolts(dt = 1 / 60) {
    this.boltLit = 0;
    if (!this.bolts?.length) return;
    let lit = 0;
    this.bolts = this.bolts.filter((b) => {
      b.t += Math.min(Math.max(0, dt), BOLT_STEP);
      // (boltHold: held on its first stroke, for a still)
      const t = this.boltHold ? 0.01 : b.t;
      if (t > 0.45) {
        this.root.remove(b.line);
        b.line.traverse((o) => o.geometry?.dispose());
        return false;
      }
      // the return strokes: on, off, on again
      const on = t < 0.08 || (t > 0.13 && t < 0.2) || (t > 0.28 && t < 0.33);
      b.line.visible = on;
      if (on && 1 - t / 0.45 > lit) (lit = 1 - t / 0.45), (this.boltAt = b.top);
      return true;
    });
    // (the strokes' light: flashOn)
    this.boltLit = lit;
  }

  updateFlash(dt) {
    const f = this.flash;
    if (!f) {
      this.flashLight.intensity = 0;
      return;
    }
    // (on the clock, not frame time: while a blast is being worked out the frames are slow,
    // and the flash would last for seconds)
    f.t0 ??= performance.now();
    f.t = (performance.now() - f.t0) / 1000;
    const k = Math.max(0, 1 - f.t / 0.8);
    this.flashLight.position.set(...f.pos);
    // (scaled with the scene, up to 60 m: in the city, 400 m across, a grenade's flash is not one
    // that lights all of it)
    this.flashLight.intensity = 400 * f.power * k * k * (Math.min(this.diag, 60) / 3) ** 2;
    if (this.dark) this.flashLight.intensity = Math.min(this.flashLight.intensity, 120 * k * k); // (a flash in a vault: bright, not white-out)
    if (k <= 0) this.flash = null;
  }

  /**
   * Raycast the voxels under a screen point, through whatever draws them (render/pick.js: the
   * voxel cubes or smooth surface, and the meshes drawn over hidden voxels – the wash on the
   * line, scans, trees, grass, the church, torches, doors, the volcano, the camp's turbine; the
   * carrier's hull). Returns { voxel (-1: a thing drawn only), point, normal, cloth?, thing? } or null.
   */
  pick(clientX, clientY) {
    const el = this.renderer.domElement;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const smooth = this.surfaceMode === 'smooth';
    // (the boats and cars: their meshes over their moving bodies' voxels, the people in them: render/pickVehicles.js)
    this.vehiclePick ??= vehiclePicker({ floats: this.floats, cars: this.cars });
    const drawings = [...(this.props.drawings ?? []), this.torches, this.doors, this.volcanoes, this.smithy, this.vehiclePick];
    return pickScene(this.raycaster, { world: this.world, root: this.root, voxels: this.voxels, surface: smooth ? this.surface : null, drawings, trees: this.trees });
  }
}
