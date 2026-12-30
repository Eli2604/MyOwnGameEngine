import { AnalogKeys, keysLevel } from '../ui/analog.js';
import { playerVoice } from '../audio/voice.js';
import { focusState, startFocus, stopFocus, stepFocus } from '../sim/focus.js';
import { wireAcross } from '../sim/wire.js';
import { passable, brushThrough, cutPlants } from '../sim/undergrowth.js';
import { laySigns } from '../sim/groundSigns.js';
import { tread, hasGrass } from '../sim/trails.js';
import { wade } from '../sim/wading.js';
import { surgeAt } from '../sim/waveSpray.js';
import { mudAt, mudSlow, stepIn } from '../sim/mud.js';
import { footfall } from '../sim/groundMarks.js';
import { useGroundProp, playerGroundLoad } from '../sim/groundProps.js';
import { laserCut } from '../sim/laserCutter.js';
import { seatNear } from '../sim/acts.js';
import { alarmNear, pressAlarm, lampNear, pressLamp } from '../sim/alarms.js';
import { gravityAt } from '../sim/gravity.js';
import { rustleOf } from '../sim/foliage.js';
import { loadOperatorAssets, OperatorFigure, operatorStub, loadViewModelAssets } from '../operator/rig.js';
import { LIVE as QUALITY_LIVE } from '../render/quality.js';
import { canTakedown } from '../ai/takedown.js';
import * as THREE from 'three';
import { defaultSpawn, spawnFloor } from '../sim/createSimulation.js';
import { SoundScape } from '../audio/sound.js';
import { shakeAt, bodyLanding } from '../sim/impact.js';
import { cameraShake } from '../sim/shake.js';
import { FireAudio } from '../sim/fireAudio.js';
import { F_FALLING } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { toggleDoor, nearestDoor, doorGlassBroken } from '../sim/doors.js';
import { rigObjectNear, operateRigObject, stepRigObjects } from './rigOperate.js';
import { initGates, operateGate } from '../sim/gates.js';
import { drawbridgeNear, useDrawbridge, fountainNear } from '../sim/castleCourt.js';
import { F_BROKEN } from '../sim/world.js';
import { AGENTS } from '../sim/simulation.js';
import { Flight } from './flight.js';
import { keysetLine, canonicalKey } from './rideHud.js';
import { keyName } from '../ui/settings.js';
import { hasMirrors } from '../sim/carMirrors.js';
import { HeliFlight } from './heliFlight.js';
import { BoatRow } from './boatRow.js';
import { PlayerBoard } from '../vehicles/core/boardClip.js';
import { setCueSink } from '../audio/cues.js';
import { cueSinkFor } from '../audio/cueSounds.js';
import { sceneAmbience } from '../audio/ambience.js';
import { CarDrive } from './carDrive.js';
import { BikeRide } from './bikeRide.js';
import { HorseRide } from './horseRide.js';
import { RockClimb } from './climb.js';
import { knows } from '../ai/skills.js';
import { shieldAbsorb } from '../ai/bookMagic.js';
import { ZONE_SPELLS } from '../ai/zoneMagic.js';
import { spellArea, spellAim, areaCost, SPELLS, whyNotSpell } from '../ai/magic.js';
import { dulledState, flashOn, bangOn, dustOn, earDb, dustAt, stepDulledState, DULL } from '../sim/senses.js';
import { pressureAt, suctionAt } from '../sim/vacuum.js';
import { waterStirAt } from '../sim/stirrers.js';
import { startPlunge, stepPlunge, breathOut } from '../sim/waterBody.js';
import { burble } from '../audio/burble.js';
import { shoot, WEAPONS, wound } from '../sim/wounds.js';
import { riotKitNear, riotGearHit } from '../world/life/riot.js';
import { friendlyInLine, friendlyFireOn } from '../ai/friendlyFire.js';
import { probe, moveFor, ability, geoFor, durFor, rootAt, eyeDip } from '../ai/parkour.js';
import { ROLLS, rollAt, rollEyeDip } from '../ai/evade.js';
import { startRope, rappelFrom, nearRope } from '../ai/rope.js';
import { allows, evadeKind, gaitK, whyNot } from '../ai/weapons.js';
import { weaponList, weaponForKey, weaponHudModel, hudCss, keyOf as keyOfWeapon, PLAYER_HUD } from './playerHud.js';
import { makeWeaponHud } from './weaponHud.js';
import { MELEE, resolveMelee, applyMelee, playerMove } from '../ai/melee.js';
import { startThrown, startFlung, stepThrown, THROW_FLIGHT } from '../ai/thrown.js';
import { CLOSE, resolveClose, playerClose, playerCounter } from '../ai/closeCombat.js';
import { landClose, nearestLoose, takeLoose, kickLoose, dropLoose } from '../sim/closeCombat.js';
import { playerMartial } from '../ai/martialArts.js';
import { planWall, startWall, stepWall, wallEye, WALL } from '../ai/wallMoves.js';
import { wallGrip } from '../sim/wallMoves.js';
import { thrownHost, thrownImpact } from '../sim/thrown.js';
import { peekOptions } from '../ai/peek.js';
import { lightSource, TORCH_T } from '../ai/flashlight.js';
import { emitSound, stepNoise, BEAM } from '../ai/perception.js';
import { stepOnBoard, REF_KG } from '../sim/boards.js';
import { playerGear, swimAbility, ditchGear } from '../ai/swim.js';
import { hasSet, stepGas, breathHoldCap, breathRate, diveAbility, waterLoad, packedDiveKit, gearUpTime, finishGearUp, diveKitName, WATER_VIS } from '../ai/dive.js';
import { useSmithy } from '../sim/smithy.js';
import { bargeBlocked, bargeSlowK } from '../sim/crush.js';
import { flameHold, blowOutFlame, relight } from '../sim/flameWind.js';
import { tearWebs } from '../sim/webs.js';
import { gustDust, wipeDust, dustRay } from '../sim/dustLayer.js';
import { gasAt, nearCanister, returnCanister } from '../sim/gas.js';
import { bodySolidAt, bodyFloorAt } from '../sim/walkBodies.js';
import { groundAt } from '../sim/ground.js';
import { passDrag } from '../sim/passThrough.js';
import { rideBody, noteBody, doorNear, throughDoor, cabNear, takeControls, leaveControls, cabStep, trainHint, riderReadout } from './trainRide.js';
import { SubHelm } from './subHelm.js';
import { PlayerArms, glRange } from './arms.js';
import { ScopeView } from './view/scopeView.js';
import { fitViewModel, buildViewModel, reloadPose, deltaToVM, VIEWMODEL_LAYER, supportOffset, vmLeftRest } from './view/viewModel.js';
import { vmTouchOf, stepVmReach, VM_REACH_RULES } from './view/vmReach.js';
import { makeOperatorMaterial } from '../operator/shader.js';
import { nextView } from './view/viewMode.js';
import { pickFollowable, startFollow, stepFollow, followables, reframe } from '../cinema/followCam.js';
import { spawnCamRound } from '../sim/camRound.js';
import { ejectCase, dropMag, portOf, pickUpMag as pickMagOffGround } from '../sim/brass.js';
import { pickShard, shardStab, SHARD_BLADE } from '../sim/glassHurt.js';
import { bladeStroke, tugCloth, clothInWay } from '../sim/clothCut.js';
import { ShardMirror, SHARD_HOLD } from '../render/shardMirror.js';
import { mirrorRayHit, strikeMirror } from '../sim/carMirrors.js';
import { chordDir } from '../sim/bulletFlight.js';
import { weatherWind } from '../sim/wind.js';
import { BALLISTICS } from '../sim/wounds.js';
import { attachToFigure } from '../operator/attachMeshes.js';
import { groundProbeOf } from '../operator/groundIK.js';
import { touchDoor, leanOn, liveTouch, followDoor, HAND_CONTACT_RULES } from '../sim/handContacts.js';
import { cursor } from '../sim/events.js';
import { RigPointLight, RigSpotLight } from '../render/lightRig.js';
import { mat } from '../render/materials.js';
import { dartedNow, dartFade, setDartFade } from './darted.js';

const EYE_STAND = 1.65;
const EYE_CRAWL = 0.7;
const RADIUS = 0.25;
/** Your floor (floorAt): sim/ground.js's rules as a man stands, ice that bears you (40 kg: it gives under more, see update). */
const PLAYER_FLOOR = { through: 'plants', load: 40, from: 0 };
// SCBA: 6.8 l cylinder at 300 bar ≈ 2040 l of free air
const AIR_LITRES = 2040;

/**
 * First-person walk-through as a firefighter wearing breathing apparatus.
 *
 * Controls: click to start (pointer lock), WASD / arrows to move, mouse to look,
 * Shift to hurry, C to crawl (under the smoke the view and the heat are better), Space to
 * vault a low wall, climb onto a ledge in reach or jump down a drop ahead (ai/parkour.js),
 * 1/2/3 select the hose (fog nozzle), a fire torch or a hand grenade; the left
 * mouse button uses it (hold for hose/torch, click to throw). T for the thermal
 * imaging camera (sees through smoke), L for the helmet lamp, Esc to leave.
 * M takes the mask off or puts it back on (a second or so either way: off, you breathe the
 * air round you, smoke and heat and all, and it stings your eyes; on, the cylinder again).
 * 7 (or Q, to swap to it and back) is the rifle: hold the right mouse button to bring it up
 * to your eye, looking along its sight, the view zoomed in a little.
 * Hand-to-hand (ai/melee.js): G punches, V kicks, B throws the man in front of you. Beyond the blow
 * (ai/closeCombat.js): Shift+G takes the knife or pistol out of his hand (a wrist lock close in, a blow
 * to the forearm, a kick from further) or strips his holster; Shift+V a push kick (a weapon at your feet:
 * kicked away); Shift+B a tackle (a double-leg close in); the martial arts with Alt (ai/martialArts.js:
 * Alt+G the palm and the chain punches, Alt+V a kick of the arts, with Shift a tricking kick, Alt+B the
 * sweep, or the cartwheel with nobody in reach); on a man down V stomps, B pins him and again
 * turns him over; G / V / B as his move comes at you counter it (a wrist escape, the kick caught, a
 * sprawl or a hip block). A weapon you take is yours (a knife: G stabs; a pistol: 7); E picks one up.
 * Z shouts ("Hey! Get back!"): a big cat coming at you thinks again if you stand your ground
 * (sim/fear.js; a torch going in your hand, a shot, keep it off better).
 * In deep water: C / Ctrl dives, Space comes up, K ditches kit. Under water the mask's air goes
 * faster the deeper you are (the ambient pressure); without it you hold your breath as long as a
 * soldier would (ai/dive.js breathHoldCap). Diving kit in your pack (the scene's loadout): J puts
 * it on (it takes its time); fins swim you faster, a rebreather or scuba set gives you air under
 * water (ai/dive.js stepGas: the rebreather's oxygen turns toxic below 6 m, the scuba bubbles).
 *
 * The mask view shows the remaining air (consumption depends on effort and
 * heat), the gas temperature at your face, a rough visibility estimate and
 * warnings. Sound: breathing apparatus, fire, gas jet, hose, alarms.
 */
/** The spells U goes through (ai/magic.js, ai/telekinesis.js; the zones: ai/zoneMagic.js). */
export const SPELL_ORDER = ['fireBolt', 'gust', 'ward', 'blink', 'invisibility', 'passThrough', 'telekinesis', 'bookPull', 'forcePush', 'shield', ...Object.keys(ZONE_SPELLS)];
const BASIC_LABEL = { fireBolt: 'fire bolt', gust: 'gust', ward: 'ward (a wall of mist)', blink: 'blink', invisibility: 'invisibility (unseen: a shimmer moving; thermals and dogs find you)', passThrough: 'pass through a wall (look at a wall: a doorway of it fluid for a while; not metal)', telekinesis: 'telekinesis (I: take hold / throw)', bookPull: 'spell book: pull loose things in and vanish them into the book', forcePush: 'force push (things and men away from you; no hold, unlike telekinesis)', shield: 'shield round you (harm is taken by the bubble first)' };
/** What a spell is called where you pick it. */
export const spellLabel = (s) => BASIC_LABEL[s] ?? ZONE_SPELLS[s]?.label ?? s;

/** Your figure's stand-in colour while its program compiles (linear: the camouflage's mid tone). */
export const ME_STAND = [0.2, 0.17, 0.11];

export class Walkthrough {
  constructor(view, hooks) {
    this.view = view;
    this.hooks = hooks; // { getSim, onThermal(bool), sprayAgent }
    this.active = false;
    this.keys = new AnalogKeys(); // (held keys, and how far a gamepad holds them: ui/analog.js)
    this.yaw = 0;
    this.pitch = 0;
    this.crawl = false;
    this.spraying = false;
    this.thermal = false;
    this.tool = 'hose';
    this.throwRequested = false;
    this.maskOn = true; // the face piece on (M takes it off)
    this.maskK = 1; // how far on it is (0 off .. 1 on, sealed)
    this.aimK = 0; // the rifle brought up to the eye (0 .. 1)
    this.sound = new SoundScape();
    // the clips' soundtracks (audio/cues.js) heard in Play and the films, by how far they are from the camera
    setCueSink(cueSinkFor(this.sound, { listener: () => (view?.camera ? view.camera.position.toArray() : null) }));
    // (the sound by the quality tier: render/view.js setQuality passes it on)
    if (view) {
      view.sound = this.sound;
      if (view.preset) this.sound.setQuality(view.preset);
    }
    this.el = {
      mask: document.getElementById('mask'),
      start: document.getElementById('walkStart'),
      hud: document.getElementById('maskHud'),
      fog: document.querySelector('#mask .fog'),
      heat: document.querySelector('#mask .heat'),
      tic: document.querySelector('#mask .tic'),
      canvas: document.getElementById('maskCanvas'),
      burn: document.querySelector('#mask .burn'),
      down: document.getElementById('walkDown'),
    };
    // the mask's own parts (the visor's frame, its misting, what is drawn on it, the camera's
    // picture): they go with it when it comes off; the rest (heat, flames, water) is round you
    if (this.el.mask) {
      const visor = document.createElement('div');
      visor.className = 'visor';
      for (const e of [document.querySelector('#mask .vignette'), this.el.fog, this.el.tic, this.el.canvas]) if (e) visor.appendChild(e);
      this.el.mask.insertBefore(visor, this.el.mask.firstChild);
      this.el.visor = visor;
      const eyes = document.createElement('div');
      eyes.className = 'eyes';
      this.el.mask.insertBefore(eyes, visor);
      this.el.eyes = eyes;
      this.el.cross = document.querySelector('#mask .crosshair');
    }
    this.lamp = new RigSpotLight(0xfff1d6, 0, 25, Math.PI / 6.5, 0.75, 1.6);
    this.lamp.castShadow = true; // the lamp's light throws shadows behind what it hits
    this.lamp.shadow.mapSize.set(1024, 1024);
    this.lamp.shadow.camera.near = 0.1;
    this.lamp.shadow.camera.far = 25;
    this.lamp.shadow.bias = -0.0015;
    this.lamp.shadow.normalBias = 0.02;
    this.lamp.position.set(0.15, 0.1, 0);
    this.lamp.target.position.set(0, 0, -1);
    this.lampOn = true;
    // the flashlight (N, ai/flashlight.js): the rifle's light along the muzzle, or the hand torch
    // from the belt in the left hand when a hand is free (bare hands, the fire torch, a grenade)
    this.flashLamp = new RigSpotLight(0xfff3dc, 0, 32, 0.34, 0.55, 1.6);
    this.flashLamp.target.position.set(0, 0, -1);
    this.flashOn = false;
    this.leanK = 0;
    this.riseK = 0;
    this.stride = 0;
    this.tank = { remaining: 1e9 };
    this.bind();
  }

  bind() {
    const canvas = this.view.renderer.domElement;
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (this.active && !locked) this.pause();
      if (locked) this.el.start.hidden = true;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.active || !this.engaged) return;
      const my = e.movementY * (this.invertY ? -1 : 1);
      if (this.flight) return this.flight.mouse(e.movementX * (this.lookSens ?? 1), my * (this.lookSens ?? 1));
      // (zoomed in along the sight the mouse turns you less: the view moves as fast on screen)
      const s = 0.0022 * (this.view.camera.fov / (this.baseFov ?? 72)) * (this.lookSens ?? 1);
      this.yaw -= e.movementX * s;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - my * s));
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });
    // the wheel while aiming: the optic's zoom levels (player/arms.js; a scope 4×, 8×, 12×)
    document.addEventListener('wheel', (e) => {
      // (the spell's circle while I is held: wider or narrower)
      if (this.active && this.spellAiming) {
        this.spellR = (this.spellR ?? 1) * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
        this.sayCircle();
        return;
      }
      if (!this.active || !this.engaged || this.flight || this.tool !== 'rifle' || !this.aiming) return;
      this.armsNow().zoomStep(e.deltaY < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('mousedown', (e) => {
      // right button: the rifle up to the eye (and the bow drawn along the arrow)
      if (this.active && this.engaged && e.button === 2 && !this.flight && (this.tool === 'rifle' || this.tool === 'bow')) {
        this.aiming = true;
        if (this.tool === 'rifle') this.sound.aim?.(true);
      }
      if (this.active && this.engaged && e.button === 0) {
        if (this.flight) {
          this.flight.fireRequested = true;
          this.flight.clickRequested = true; // (a helicopter: a click is its rockets, Space its gun)
        } else if (this.tool === 'grenade') this.throwRequested = true;
        else if (this.tool === 'bow') this.draw = 0;
        else if (this.tool === 'rifle') this.trigger = true;
        else this.spraying = true;
      }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.aiming) {
        this.aiming = false;
        if (this.tool === 'rifle') this.sound.aim?.(false);
      }
      if (e.button === 0) {
        this.spraying = false;
        this.trigger = false;
        if (this.draw !== undefined) this.loose = true;
      }
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      this.keys.add(e.code);
      if (this.flight) {
        const code = canonicalKey(this.flight.keyset, e.code);
        if (code === 'KeyE') this.flight.tryExit(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
        if (code === 'KeyC' && !e.repeat) this.flight.castOff?.(); // (a boat: cast off / make fast)
        if (code === 'KeyR' && !e.repeat) this.flight.engine?.(); // (a motor boat: pull the cord / switch off)
        if (code === 'KeyX') this.flight.eject();
        if (code === 'Space') this.flight.fireRequested = true;
        if (code === 'KeyF') this.flight.flaresRequested = true;
        if (code === 'KeyG' && !e.repeat) this.flight.ropes?.(); // (a helicopter: the troops down the ropes)
        if (code === 'KeyG' && !e.repeat) this.flight.radioGate?.(); // (a car: radio the base to raise the gate)
        if (code === 'KeyV' && !e.repeat) this.flight.toggleView?.(); // (a boat: your eyes / from outside)
        if (code === 'KeyT' && !e.repeat) this.flight.missile?.(); // (an armed helicopter: a missile at what it has locked)
        return;
      }
      if ((e.code === 'KeyC' || e.code === 'ControlLeft') && !this.swimming) this.toggleCrawl(); // in deep water: dive (held)
      if (e.code === 'KeyK' && !e.repeat && this.swimming) this.ditch(); // in deep water: ditch the heaviest of your kit
      // on land: blow where you look (K), wipe it with your hand (Shift+K): the dust settled on things (sim/dustLayer.js)
      if (e.code === 'KeyK' && !e.repeat && !this.swimming) (e.shiftKey ? this.wipeNow() : this.blowNow());
      if (e.code === 'KeyJ' && !e.repeat && !this.swimming) this.gearUp(); // diving kit in your pack: out and on (ai/dive.js)
      if (e.code === 'KeyT') this.setThermal(!this.thermal);
      // H: from behind your shoulder (you drawn: the operator figure), or your eyes
      if (e.code === 'KeyH' && !e.repeat) this.toggleThird();
      if (e.code === 'KeyZ' && !e.repeat) this.shoutNow = true; // (a shout: sim/fear.js, at the next step)
      // hyper-focus (sim/focus.js): on while you hold it, as long as your reserve lasts
      if (e.code === 'KeyP' && !e.repeat) {
        this.focus ??= focusState();
        if (!this.focus.on && !startFocus(this.focus)) this.say(this.focus.reserve < 1.5 ? 'Not yet: your focus is spent' : '', 1.2);
        else this.say('Hyper-focus', 0.8);
      }
      // magic (ai/magic.js, ai/telekinesis.js, ai/zoneMagic.js): U the next spell (Shift+U the one before), I cast it
      if (e.code === 'KeyU' && !e.repeat) this.nextSpell(e.shiftKey ? -1 : 1);
      if (e.code === 'KeyI' && !e.repeat) this.aimSpell();
      // see into people: x-ray (the bones), echo (the vessels and organs), off (render/anatomyVision.js)
      if (e.code === 'KeyY' && !e.repeat && this.view?.setVision) {
        const order = ['off', 'xray', 'echo'];
        const next = order[(order.indexOf(this.view.vision?.mode ?? 'off') + 1) % order.length];
        this.view.setVision(next);
        this.say({ off: 'Vision: normal', xray: 'Vision: x-ray (the bones)', echo: 'Vision: echo (the vessels and organs)' }[next], 2);
      }
      if (e.code === 'KeyL') this.lampOn = !this.lampOn;
      if (e.code === 'KeyN') this.toggleFlashlight();
      // your weapons (player/playerHud.js: the list from your kit, each on its key as mapped, 1…0 and − by default;
      // src/files/rules/playerHud.json): the same key again does its 'again' (the next grenade, the launcher, the machete)
      const pick = weaponForKey(this.weaponsNow(), e.code);
      if (pick && !e.repeat) this.selectWeapon(pick.id);
      // F7: the bullet cam on your next round (Shift: on the snipers' shots); F8: follow what is in the air (cinema/followCam.js)
      if (e.code === 'F7' && !e.repeat) {
        e.preventDefault?.();
        const w = this.hooks.getSim()?.world;
        if (e.shiftKey && w) {
          w.followSnipers = !w.followSnipers;
          this.say(w.followSnipers ? "Bullet cam on the snipers' shots" : "Bullet cam off the snipers' shots", 2);
        } else {
          const A = this.armsNow();
          A.bulletCam = !A.bulletCam;
          this.say(A.bulletCam ? 'Bullet cam: your next round is followed' : 'Bullet cam off', 2);
        }
      }
      if (e.code === 'F8' && !e.repeat) {
        e.preventDefault?.();
        this.followCam({ target: 'any', toggle: true });
      }
      // Q: to the rifle and back to what you had
      if (e.code === 'KeyQ') {
        if (this.tool === 'rifle') this.tool = this.prevTool ?? 'hose';
        else {
          this.prevTool = this.tool;
          this.tool = 'rifle';
        }
        this.spraying = false;
      }
      if (e.code === 'KeyM') this.toggleMask();
      // R: reload (player/arms.js: in phases, a part-used magazine kept; the launcher's own in its mode)
      if (e.code === 'KeyR' && this.tool === 'rifle' && !e.repeat) this.reloadReq = true;
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyO') this.inert();
      if (e.code === 'KeyF') this.strike();
      // hand-to-hand (ai/melee.js): G punch, V kick, B throw
      if (e.altKey && (e.code === 'KeyG' || e.code === 'KeyV' || e.code === 'KeyB')) e.preventDefault(); // (Alt + the key: the martial arts; not the browser's menu)
      if (!e.repeat && (e.code === 'KeyG' || e.code === 'KeyV' || e.code === 'KeyB') && !this.crawl && !this.swimming && !this.downed) this.melee({ KeyG: 'punch', KeyV: 'kick', KeyB: 'throw' }[e.code]);
      // Space by a low wall, a ledge or a drop ahead: over it, up onto it, down off it
      // (or onto a rope: its top within reach, or your own rigged at a drop too deep to jump: ai/rope.js)
      if (e.code === 'Space' && !this.swimming && !this.crawl && !this.trav && !this.ropeRider && !this.downed) this.parkour();
      // a direction key tapped twice quickly: a combat roll that way (A / D sideways, W forward;
      // W twice with Shift held: a dive to prone)
      if (!e.repeat) {
        const dirKey = { KeyA: 'rollLeft', ArrowLeft: 'rollLeft', KeyD: 'rollRight', ArrowRight: 'rollRight', KeyW: 'rollForward', ArrowUp: 'rollForward' }[e.code];
        const now = performance.now();
        if (dirKey && this.lastTap?.code === e.code && now - this.lastTap.t < 300) {
          this.lastTap = null;
          const hurry = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
          this.roll(dirKey === 'rollForward' && hurry ? 'diveProne' : dirKey);
        } else if (dirKey) this.lastTap = { code: e.code, t: now };
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyP' && this.focus?.on) stopFocus(this.focus);
      // (the spell's circle let go: cast where it is, as wide as you made it)
      if (e.code === 'KeyI' && this.spellAiming) this.castSpell(true);
    });
    document.getElementById('walkGo').addEventListener('click', () => this.resume());
  }

  /**
   * In the game: the pointer locked to the view (mouse and keys), or a gamepad being played with
   * (ui/input.js sets padEngaged), and the game menu not open (ui/gameMenu.js).
   */
  get engaged() {
    if (this.menuOpen) return false;
    return document.pointerLockElement === this.view.renderer.domElement || !!this.padEngaged;
  }

  /** Enter walk mode at the scenario's spawn point (or the world's edge). */
  enter() {
    const sim = this.hooks.getSim();
    const w = sim.world;
    const sp = sim.spawn ?? defaultSpawn(w);
    this.pos = new THREE.Vector3(sp.p[0], 0, sp.p[2]);
    // on the floor at the start point (not on the roof above it: catacombs, below deck)
    this.pos.y = spawnFloor(w, sp.p);
    // yaw 0 = looking along +x
    this.yaw = -Math.PI / 2 - (sp.yaw ?? 0);
    // (a scene that starts you with a knife on you: G slits the cloth ahead of you with it, sim/clothCut.js)
    if (sp.knife) this.ccHeld = 'knife';
    this.pitch = 0;
    this.crawl = false;
    this.air = AIR_LITRES;
    this.startTime = w.time;
    cursor(this, 'walk', { from: 'now' }).reset();
    this.resetBody();
    this.active = true;
    const v = this.view;
    v.controls.enabled = false;
    this.savedFov = v.camera.fov;
    v.camera.fov = this.baseFov ?? 72;
    v.camera.near = 0.05;
    v.camera.updateProjectionMatrix();
    if (!v.camera.parent) v.scene.add(v.camera);
    v.camera.add(this.lamp);
    v.camera.add(this.lamp.target);
    v.camera.add(this.flashLamp);
    v.camera.add(this.flashLamp.target);
    this.el.mask.hidden = false;
    // (the game menu, when there is one, is the start: ui/gameMenu.js)
    if (this.menu) this.menu.open('start');
    else this.el.start.hidden = false;
    // (in a place where you are no firefighter, a city's: no breathing set, no mask, a passenger's
    // readout for the HUD: hooks.civilian, main.js from the place's walkKit)
    this.civilian = !!this.hooks.civilian?.();
    this.maskOn = !this.civilian;
    this.maskK = this.civilian ? 0 : 1;
    if (this.civilian) this.lampOn = false; // (no helmet lamp either: L still lights a torch)
    this.aimK = 0;
    this.aiming = false;
  }

  /**
   * M: the mask off, or back on. Off: unclip the demand valve (the air stops), loosen the
   * straps, pull the face piece off over your head (it hangs on its neck strap); on: the
   * other way, the valve clicked in last. Either takes about a second, and until it is on
   * and sealed you breathe what is round you.
   */
  toggleMask() {
    if (this.downed || this.flight || (this.maskK > 0.05 && this.maskK < 0.95)) return;
    if (this.civilian) return this.say('You have no breathing set here', 2);
    this.maskOn = !this.maskOn;
    this.sound.maskSwap?.(this.maskOn);
    this.arm = { mode: 'mask', t: 0, on: this.maskOn };
    if (this.maskOn) this.say(this.maskBurst ? 'Mask on – but its visor is broken: smoke still gets in' : 'Mask on: breathing from the cylinder', 2.5);
    else this.say('Mask off: you breathe the air round you (M to put it back on)', 3);
  }

  /** Where the sea is coming in (for the sound), the missing hull plating closest to you. */
  breachPos(w) {
    if (!w.hull) return null;
    let best = null;
    let bd = Infinity;
    for (let k = 0; k < w.hull.length; k += 3) {
      const i = w.hull[k];
      if (w.mat[i] && w.mat[i] !== MATERIALS.findIndex((m) => m.name === 'water')) continue;
      const c = w.center(...w.coords(i));
      if (c[1] > w.sea.level) continue;
      const d = Math.hypot(c[0] - this.pos.x, c[2] - this.pos.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** E: open/close the nearest door, or take the nearest extinguisher / hose reel. */
  interact() {
    const sim = this.hooks.getSim();
    const w = sim.world;
    const p = [this.pos.x, this.pos.y + 1.1, this.pos.z];
    // an agent the story has a conversation with: talk to him (story/runner.js, story/dialogueBox.js)
    if (!this.seated && this.hooks.talk?.([this.pos.x, this.pos.y, this.pos.z])) return;
    // a knife or a pistol on the floor (struck or kicked out of a hand: sim/closeCombat.js): yours
    const lw = !this.seated && w.ccLoose?.items.length ? nearestLoose(w, [this.pos.x, this.pos.y, this.pos.z], 1.3) : null;
    if (lw) {
      const got = takeLoose(w, lw);
      if (got) return this.takeWeapon(sim, got.kind, got.rounds);
    }
    // a magazine on the ground with rounds in it, for your gun (sim/brass.js): picked up, one more spare (player/arms.js)
    if (!this.seated && w.brass?.items.length) {
      const A = this.armsNow();
      const M = pickMagOffGround(w, [this.pos.x, this.pos.y + 0.1, this.pos.z], 1.4, { gun: A.gun.kind });
      if (M) {
        A.pickUp(M.rounds);
        return this.say(`Picked up a magazine (${M.rounds} rounds): ${A.gun.spares.length} spare`, 2);
      }
    }
    // a shard of broken glass a hand across (sim/glassHurt.js): picked up, a mirror to look round a
    // corner with (Z / X: held out at arm's length, your head stays in cover)
    if (!this.seated && !this.mirrorShard && w.shards?.length) {
      const q = pickShard(w, [this.pos.x, this.pos.y, this.pos.z], 1.2);
      if (q) {
        this.mirrorShard = { size: q.size, colour: q.colour ?? null };
        return this.say('You pick up a shard of glass: Z / X at a corner holds it out (round the corner in it), G cuts with it', 3);
      }
    }
    // a train (player/trainRide.js): at its controls, E hands them back; at the leading cab's seat, take
    // them; at an open door, through it (in, or out onto the platform)
    if (this.trainCab) {
      leaveControls(this);
      if (this.seated) this.seated.by = null;
      this.seated = null;
      return this.say('You hand the train back to its driver', 2);
    }
    if (!this.seated && w.rail) {
      const here = [this.pos.x, this.pos.y, this.pos.z];
      const C = cabNear(w, here);
      if (C) return this.say(takeControls(this, C), 5);
      const D = doorNear(w, here);
      if (D) return this.say(throughDoor(this, w, D), 2);
    }
    // a submarine (player/subHelm.js): at her helm, take her; by her side (the quay, the water), aboard
    if (!this.seated && w.subs?.length) {
      const r = SubHelm.interact(this, sim);
      if (r) return r === true ? undefined : this.say(r, 3);
    }
    // a gas or smoke canister at your feet: E throws it back the way you look (Shift: a kick, low
    // along the ground); burning, it is hot in your hand (sim/gas.js returnCanister)
    const can = !this.seated ? nearCanister(w, [this.pos.x, this.pos.y, this.pos.z], 1.3) : null;
    if (can) {
      const kick = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const f = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
      const to = [this.pos.x + f[0] * (kick ? 4 : 16), this.pos.y, this.pos.z + f[1] * (kick ? 4 : 16)];
      returnCanister(w, can, null, to, kick ? 'kick' : 'throw', [this.pos.x, this.pos.y, this.pos.z]);
      if (can.burning && !kick) this.hurt?.(2);
      return this.say(kick ? 'You kick the canister away' : 'You throw the canister back', 2);
    }
    // a ball at your feet: kicked the way you look (Shift: booted, lofted); a crate by you: taken hold of to drag, E again
    // lets go (sim/groundProps.js, FEAT-258)
    if (!this.seated && w.groundProps?.length) {
      const said = useGroundProp(w, [this.pos.x, this.pos.y, this.pos.z], this.yaw + Math.PI, this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
      if (said) return this.say(said, 2);
    }
    // a chair, a couch: sit down (your pack off first, if you wear one); up again (sim/acts.js seats)
    if (this.seated) {
      this.seated.by = null;
      this.seated = null;
      return this.say('You get up', 1.5);
    }
    const seat = seatNear(w, [this.pos.x, this.pos.y, this.pos.z], 1.3);
    if (seat) {
      seat.by = 'you';
      this.seated = seat;
      this.pos.x = seat.p[0];
      this.pos.z = seat.p[2];
      this.yaw = Math.atan2(-seat.facing[0], -seat.facing[2]);
      return this.say('You take your pack off and sit down (E: get up)', 3);
    }
    // riot gear (a shield, a helmet) from a riot police van, or the police station's door (src/world/life/riot.js); E again there: back
    const kit = riotKitNear(sim, [this.pos.x, this.pos.y, this.pos.z]);
    if (kit) {
      this.riotGear = this.riotGear ? null : { shield: true, helmet: true };
      return this.say(this.riotGear ? `You take a riot shield and a helmet from the ${kit.kind === 'van' ? 'van' : 'station'} (E here: back)` : 'You hand the shield and the helmet back', 3);
    }
    // an alarm's button, a flood light's switch (sim/alarms.js)
    const ak = alarmNear(w, [this.pos.x, this.pos.y, this.pos.z]);
    if (ak >= 0) {
      const A = w.alarms[ak];
      if (A.active) return this.say('The alarm is already sounding', 2);
      pressAlarm(sim, ak, 'you');
      return this.say(`You set off the ${A.sound}: the guards are coming`, 3);
    }
    const lk = lampNear(w, [this.pos.x, this.pos.y, this.pos.z], 1.2);
    if (lk >= 0) {
      pressLamp(sim, lk);
      return this.say(`The flood light ${w.lamps[lk].switched ? 'on' : 'off'}`, 2);
    }
    // a hatch or ladder to another part of the ship
    const pt = w.portals.find((q) => Math.hypot(q.p[0] - this.pos.x, q.p[2] - this.pos.z) < q.r + 0.8 && Math.abs(q.p[1] - this.pos.y) < 1.5);
    // the docking port: back into the jet docked outside
    if (pt?.to === 'jet') {
      if (!this.orphan?.docked) return this.say('No craft is docked here', 2);
      this.flight = this.orphan;
      this.orphan = null;
      this.spraying = false;
      this.el.mask.hidden = true;
      this.lamp.intensity = 0;
      this.flight.undock();
      return;
    }
    // a rowing boat afloat within reach: into it, at the oars (player/boatRow.js); one that takes you
    // somewhere (its portal): Shift+E to row it yourself
    const boat = BoatRow.near(w, [this.pos.x, this.pos.y + 0.5, this.pos.z]);
    if (boat && (!pt || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))) return this.boardBoat(boat);
    if (pt && this.hooks.onPortal) return this.hooks.onPortal(pt);
    // a rock face in front of you: onto it (player/climb.js)
    const rock = RockClimb.near(w, [this.pos.x, this.pos.y, this.pos.z]);
    if (rock) return this.startClimb(rock);
    // the jet: climb in
    const veh = w.vehicles.find((q) => Math.hypot(q.seat[0] - this.pos.x, q.seat[2] - this.pos.z) < 4.5 && Math.abs(q.base[1] - this.pos.y) < 2);
    if (veh) return this.board(veh);
    // a helicopter on the ground: into the pilot's seat (player/heliFlight.js)
    const heli = this.heliNear(w);
    if (heli) return this.boardHeli(heli);
    // a saddled horse: up into the saddle (player/horseRide.js)
    const horse = HorseRide.near(w, [this.pos.x, this.pos.y, this.pos.z]);
    if (horse) return this.mountHorse(horse);
    // a car: by its front door, into the driver's seat (player/carDrive.js)
    const car = CarDrive.near(w, [this.pos.x, this.pos.y, this.pos.z]);
    if (car) return this.boardCar(car);
    let best = null;
    let bd = 1.7;
    w.pickups.forEach((pk) => {
      if (pk.taken) return;
      const d = Math.hypot(pk.p[0] - p[0], pk.p[1] - p[1], pk.p[2] - p[2]);
      if (d < bd) {
        bd = d;
        best = { pk };
      }
    });
    // the drawbridge's windlass (sim/castleCourt.js): raise it or let it down
    const db = drawbridgeNear(w, p, 1.6);
    if (db) {
      this.sound.door?.();
      return this.say(useDrawbridge(w, db), 3);
    }
    const dk = nearestDoor(w, p, bd);
    // (the drawbridge's own doors are worked by its windlass)
    if (dk >= 0 && !w.doors[dk].name?.startsWith('drawbridge')) best = { door: dk };
    // a placed 📦 object with a rig file (player/rigOperate.js): operated as its file says (its events: E)
    const ro = !best && !this.seated ? rigObjectNear(w, [this.pos.x, this.pos.y, this.pos.z]) : null;
    if (ro) {
      const r = operateRigObject(w, ro, { key: 'E', agent: { health: this.health, maxHealth: 100 }, keys: [...(this.carriedKeys ?? [])] });
      if (r.applied?.agent && Number.isFinite(r.applied.agent.health)) this.health = r.applied.agent.health;
      if (r.ok) this.sound.door?.();
      return this.say(r.said, 3);
    }
    if (!best) {
      // a candle within reach: blow it out (light it again with the fire torch, 2)
      const cd = w.heaters.find((ht) => ht.kind === 'candle' && Math.hypot(ht.pos[0] - p[0], ht.pos[1] - p[1], ht.pos[2] - p[2]) < 1.2);
      if (cd?.on) {
        blowOutFlame(sim, cd, 'breath');
        return this.say('You blow the candle out', 2);
      }
      if (cd) return this.say('The candle is out: light it with the fire torch (2)', 3);
      // a smith's bellows: work the lever (sim/smithy.js)
      const said = useSmithy(sim, p);
      return this.say(said ?? 'Nothing to use here', said ? 3 : undefined);
    }
    if (best.door !== undefined) {
      const d0 = w.doors[best.door];
      if (d0.locked && !d0.open) {
        // a lock that takes a key (the dungeon cell): with the jailer's keys it opens
        if (d0.key) {
          if (!this.carriedKeys?.has(d0.key)) return this.say(`${d0.name}: locked. The jailer carries the key`, 3);
          d0.locked = false;
          toggleDoor(sim, best.door, true);
          this.sound.door?.();
          return this.say(`You turn the jailer's key: ${d0.name} swings open`, 3);
        }
        if (doorGlassBroken(w, best.door)) {
          // reach through the broken glass and open it from the other side
          this.arm = { mode: 'reach', t: 0, door: best.door };
          return this.say('You reach through the broken glass for the handle…', 2);
        }
        return this.say(d0.glass?.length ? 'Locked. Break the glass (F) and reach through' : 'Locked', 3);
      }
      // a gate's barrier (sim/gates.js): raised or lowered as the gate is run, the arm swinging
      const gate = initGates(w).find((g) => g.door === best.door);
      if (gate) {
        if (gate.state === 'broken') return this.say(`${gate.name}: smashed`, 2);
        const up = !(gate.state === 'open' || gate.state === 'opening');
        operateGate(w, gate, up, 'hand');
        this.sound.door?.();
        return this.say(`${gate.name}: ${up ? 'going up' : 'coming down once nothing is under it'}`, 2);
      }
      // (a pressure door with vacuum on one side: the difference holds it shut, sim/doors.js)
      if (!toggleDoor(sim, best.door) && w.doors[best.door].equalize) return this.say(`${w.doors[best.door].name}: the pressure difference holds it shut – its valve hisses open to level it`, 3);
      // (your hand on it as you push it: your figure's palm at its handle, sim/handContacts.js, AAA-23 stage 3)
      touchDoor(w, best.door, this.touchMe());
      const d = w.doors[best.door];
      this.sound.door?.();
      return this.say(`${d.name}: ${d.open ? 'opened' : 'closed'}`, 2);
    }
    const pk = best.pk;
    if (pk.type === 'key') {
      pk.taken = true;
      (this.carriedKeys ??= new Set()).add(pk.key);
      this.say(`You took ${pk.label ?? 'the keys'}`, 3);
    } else if (pk.type === 'extinguisher') {
      pk.taken = true;
      for (const i of pk.voxels) if (w.pickupTag[i]) w.clearVoxel(i);
      this.ext = { agent: pk.agent, tank: { remaining: AGENTS[pk.agent].capacity } };
      this.tool = 'ext';
      this.say(`You took the ${AGENTS[pk.agent].label} extinguisher (key 4)`);
    } else if (pk.type === 'hoseReel') {
      pk.taken = true;
      this.reel = { p: pk.p, length: pk.length ?? 30 };
      this.tool = 'reel';
      this.say(`You run out the hose reel (key 5), ${this.reel.length} m of hose`);
    }
  }

  /** Climb into the jet and fly it (see flight.js). */
  board(vehicle) {
    const sim = this.hooks.getSim();
    this.spraying = false;
    this.arm = null;
    this.flight = new Flight(this, sim, vehicle);
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.view.camera.fov = this.baseFov ?? 72;
    this.view.camera.updateProjectionMatrix();
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
    this.say('W/S throttle (full throttle on deck = catapult), mouse pitch/roll, A/D rudder, Space/click rockets, F flares, X eject', 6);
  }

  /** A helicopter (w.helis, ai/helicopter.js) on the ground within reach of its cockpit, not a wreck: its spec, or null. */
  heliNear(w) {
    return (w.helis ?? []).find((s) => {
      const h = s.ai;
      if (!h || h.crashed || !h.landed) return false;
      const c = h.toWorld([2.4, 0, 0]);
      return Math.hypot(c[0] - this.pos.x, c[2] - this.pos.z) < 4.5 && Math.abs(h.p[1] - this.pos.y) < 2;
    }) ?? null;
  }

  /**
   * U: the next spell (Shift+U: the one before): fire bolt, gust, ward, blink, telekinesis, then the
   * gravity and time spells (ai/zoneMagic.js: weightless, light, heavy, lift, well, push, slow,
   * haste, stasis, dispel), each a zone where you look (I).
   */
  nextSpell(step = 1) {
    const order = SPELL_ORDER;
    const i = order.indexOf(this.spell ?? 'fireBolt');
    this.spell = order[(i + step + order.length) % order.length];
    this.say(`Spell: ${spellLabel(this.spell)} (I: cast; U / Shift+U: the next / the one before)`, 2.5);
  }
  /**
   * I pressed: a spell with a circle (ai/magic.js spellArea) is aimed while I is held: the circle on
   * the ground where you look (w.spellAim, render/spellAreas.js), the wheel its size; let go, cast.
   * One without (telekinesis, the global weather): cast at once.
   */
  aimSpell() {
    const sim = this.hooks.getSim();
    this.spell ??= 'fireBolt';
    const me = sim ? (sim.playerMage ??= { focus: 100, p: [0, 0, 0] }) : null;
    if (!sim || !spellArea(me, this.spell) || this.spell === 'telekinesis') return this.castSpell();
    this.spellAiming = true;
    this.spellR = spellArea(me, this.spell).r0;
    this.say('Aim the circle: the wheel its size, let go of I to cast', 1.5);
  }
  /**
   * The circle's size said as the wheel turns it: its radius, what it costs, your focus, and at its
   * widest that it is the most a full focus pays for (ai/magic.js spellArea: no wider than that).
   */
  sayCircle() {
    const me = this.hooks.getSim()?.playerMage;
    const A = me && spellArea(me, this.spell);
    if (!A) return;
    this.spellR = Math.max(A.rMin, Math.min(A.rMax, this.spellR ?? A.r0));
    const cost = Math.round(SPELLS[this.spell].cost * areaCost(A, this.spellR));
    const most = this.spellR >= A.rMax - 1e-6 ? (A.capped ? ': the widest a full focus pays for' : ': its widest') : '';
    this.say(`Circle ${this.spellR.toFixed(1)} m, ${cost} focus (you have ${Math.round(me.focus ?? 100)})${most}`, 1.2);
  }
  /** Where you look, on the first solid along it (as far as `range`): the point the circle sits on. */
  lookPoint(sim, range = 30) {
    const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const e = this.eyeP ?? new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z);
    const w = sim.world;
    for (let t = 0.5; t <= range; t += 0.2) {
      const q = [e.x + d.x * t, e.y + d.y * t, e.z + d.z * t];
      const i = w.voxelAt(q[0], q[1], q[2]);
      if ((i >= 0 && w.mat[i]) || q[1] < 0) return [e.x + d.x * (t - 0.2), Math.max(0, e.y + d.y * (t - 0.2)), e.z + d.z * (t - 0.2)];
    }
    // (nothing in the way: on the ground under the far end)
    const q = [e.x + d.x * range, e.y + d.y * range, e.z + d.z * range];
    let y = q[1];
    for (; y > 0; y -= 0.2) {
      const i = w.voxelAt(q[0], y, q[2]);
      if (i >= 0 && w.mat[i]) break;
    }
    return [q[0], Math.max(0, y + 0.2), q[2]];
  }
  /** Each frame while aiming: the circle where you look (w.spellAim), clamped to the spell's range and size. */
  stepSpellAim(sim) {
    const w = sim?.world;
    if (!w) return;
    if (!this.spellAiming) {
      if (w.spellAim?.by === 'player') w.spellAim = null;
      return;
    }
    const me = (sim.playerMage ??= { focus: 100, p: [0, 0, 0] });
    me.p = [this.pos.x, this.pos.y, this.pos.z];
    const A = spellArea(me, this.spell);
    if (!A) return (this.spellAiming = false);
    this.spellR = Math.max(A.rMin, Math.min(A.rMax, this.spellR ?? A.r0));
    const aim = spellAim(me, this.spell, this.lookPoint(sim, A.range + 2), this.spellR, w.time ?? 0);
    w.spellAim = { by: 'player', spell: this.spell, at: aim.at, r: aim.r, ok: aim.ok, why: aim.why, cost: aim.cost };
  }
  /** I: cast it where you look (your focus: 100, back by itself); aimed: on its circle. */
  castSpell(aimed = false) {
    const circle = aimed && this.spellAiming ? this.hooks.getSim()?.world?.spellAim : null;
    this.spellAiming = false;
    const sim = this.hooks.getSim();
    if (!sim?.castSpell) return;
    this.spell ??= 'fireBolt';
    const me = (sim.playerMage ??= { focus: 100, p: [0, 0, 0] });
    me.p = [this.pos.x, this.pos.y, this.pos.z];
    // (where you look: the camera's way)
    const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    me.aimDir = [d.x, d.y, d.z];
    me.yaw = Math.atan2(d.x, d.z);
    me.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    // (bookPull takes the things round you, wherever you look; its aim is your eyes, not a circle)
    // (you cast with the walked man's skills: bookPull/forcePush/shield need their nodes, ai/skills.js)
    me.skills = this.me?.skills ?? me.skills;
    if (!knows(me, this.spell)) return this.say(whyNotSpell(me, this.spell, sim.world.time ?? 0) || 'not learnt', 1.5);
    const r = this.spell === 'telekinesis' ? sim.telekinesis(me) : sim.castSpell(me, this.spell, circle?.at ? { dir: me.aimDir, at: circle.at, r: circle.r } : { dir: me.aimDir });
    if (circle) sim.world.spellAim = null;
    if (!r.ok) return this.say(r.why, 1.5);
    if (this.spell === 'blink') this.pos.set(me.p[0], me.p[1], me.p[2]);
    this.say(`${this.spell === 'telekinesis' ? (r.thrown ? 'Thrown' : 'Held') : 'Cast'}: focus ${Math.round(me.focus)}`, 1.2);
  }

  /** H: third person (from behind your shoulder, you drawn) or your eyes. */
  toggleThird() {
    this.setView(nextView(this.third ? 'third' : 'first'), true);
    this.hooks.onView?.(this.third ? 'third' : 'first');
  }
  /**
   * First or third person (player/view/viewMode.js: the game's setting, H / F6): only the camera and what
   * is drawn change; your weapon, gear and what you reach run the same (player/arms.js, eyeP).
   */
  setView(v, announce = false) {
    const third = v === 'third';
    if (third === !!this.third) return;
    this.third = third;
    if (this.arms) this.arms.view = third ? 'third' : 'first';
    if (announce) this.say(this.third ? 'From behind you (H: your eyes)' : 'Your eyes (H: from behind you)', 1.5);
    if (!this.third && this.meFig) this.meFig.group.visible = false;
  }
  /** Your weapon handling (player/arms.js), made from your kit; made again when the kit changes (a loadout, the Rig's attachments). */
  armsNow() {
    // (a pistol you took off a man: yours till it is taken back, player/walk.js takeWeapon)
    const K = this.ccKit ?? this.gear().kit;
    const key = JSON.stringify([K.primary, K.mags, K.attach ?? null]);
    if (!this.arms) this.arms = new PlayerArms(K, { skill: this.me?.skill ?? 'regular', view: this.third ? 'third' : 'first' });
    else if (this.arms.kitKey !== key) this.arms.setKit(K);
    return this.arms;
  }
  /** The weapons you can hold now (player/playerHud.js: from your kit as armsNow reads it, and what the scene gave you). */
  weaponsNow() {
    return weaponList(this.ccKit ?? this.gear().kit, { ext: !!this.ext, reel: !!this.reel });
  }
  /**
   * A weapon of the list into your hands (its key, or its button on the panel: FEAT-225); a gun's
   * slot chosen in your arms (each gun keeps its rounds and magazines: player/arms.js select). The
   * same one again: its 'again' (the next grenade, the launcher and back, the machete).
   */
  selectWeapon(id) {
    const W = this.weaponsNow().find((w) => w.id === id);
    if (!W) return false;
    const again = W.slot ? this.tool === 'rifle' && (this.arms?.slot ?? 'primary') === W.slot : this.tool === W.tool || (W.again === 'machete' && this.tool === 'machete');
    if (W.tool === 'rifle') {
      const A = this.armsNow();
      if (again && W.again === 'launcher') this.say(A.toggleGL().text, 2);
      else if (!again) {
        A.select(W.slot ?? 'primary');
        this.tool = 'rifle';
        if (W.slot === 'sidearm') this.say(`${W.label}: ${A.hud()}`, 1.5);
      }
    } else if (W.again === 'nextGrenade') {
      // again: the next kind (a frag, tear gas, smoke: sim/gas.js)
      if (again) {
        const kinds = PLAYER_HUD.grenades;
        this.nade = kinds[(kinds.indexOf(this.nade ?? kinds[0]) + 1) % kinds.length];
        this.say({ frag: 'Frag grenade', gas: 'Tear-gas grenade (put your mask on: M)', smoke: 'Smoke grenade', stone: 'A stone (throw it to draw a guard away: he hears where it lands)' }[this.nade], 2);
      }
      this.tool = 'grenade';
    } else if (W.again === 'machete') {
      // a spear (click: a thrust; Shift: thrown); again: the machete (it cuts a way through the undergrowth, sim/undergrowth.js)
      if (this.tool === 'spear') {
        this.tool = 'machete';
        this.say('Machete – click: a stroke that cuts the leaves and twigs in front of you (a path stays cut)', 3);
      } else {
        this.tool = 'spear';
        this.say(`Spear – click: a thrust; Shift + click: thrown (${W.keyName} again: a machete)`, 3);
      }
    } else {
      this.tool = W.tool;
      // the laser cutter (hold: it cuts what you aim at, sim/laserCutter.js)
      if (W.tool === 'cutter') this.say('Laser cutter – hold the mouse: it cuts what you aim at (wood fast, steel slowly)', 3);
    }
    this.spraying = false;
    return true;
  }
  /** The weapon panel (player/weaponHud.js) filled for this frame: hidden riding, a civilian's place, downed. */
  drawWeaponHud(w) {
    const show = this.active && !this.flight && !this.civilian && !this.downed;
    if (!show) return this.weaponHud?.show(false);
    this.weaponHud ??= makeWeaponHud((id) => this.selectWeapon(id));
    if (!this.weaponHud) return;
    const css = JSON.stringify(hudCss());
    if (this.weaponHudCss !== css) ((this.weaponHudCss = css), this.weaponHud.restyle());
    this.weaponHud.show(true);
    const note = this.tool === 'bow' && this.draw !== undefined ? `drawing ${Math.round((this.draw / 1.2) * 100)}%` : '';
    this.weaponHud.update(weaponHudModel({ list: this.weaponsNow(), tool: this.tool, arms: this.tool === 'rifle' ? this.armsNow() : this.arms, now: w.time, grenade: this.nade ?? PLAYER_HUD.grenades[0], note }));
  }
  /**
   * The view rides with something in the air (cinema/followCam.js): o.target 'shot' (your next round:
   * the bullet cam), 'any' (the nearest), 'grenade', 'gl', 'rocket', 'arrow', 'drone', 'bullet';
   * o.speed (× real time). Returns false when there is nothing to follow.
   */
  followCam(o = {}) {
    if (this.follow && o.toggle) {
      this.follow = null;
      return false;
    }
    if (o.target === 'shot') {
      this.armsNow().bulletCam = true;
      this.say('Bullet cam: your next round is followed', 2);
      return true;
    }
    const w = this.hooks.getSim()?.world;
    const f = w ? pickFollowable(w, o.target ?? 'any', [this.pos.x, this.pos.y, this.pos.z]) : null;
    if (!f) {
      if (!o.quiet) this.say('Nothing in the air to follow', 1.5);
      return false;
    }
    this.follow = startFollow(f, { speed: o.speed });
    this.say(`Following ${f.label.toLowerCase()} (F8 again: back)`, 2);
    return true;
  }
  /**
   * The third-person view (F6): you as the operator figure (operator/rig.js) at your feet, facing
   * where you look, walking, running, crawling or standing; the camera 2.6 m behind and a little
   * to the right of your head, pulled in where a wall is in the way.
   */
  thirdView(dt, moving, w) {
    if (!this.third) return;
    this.warmOperator();
    // (your figure made with what is in your hands: the rifle's, or bare hands (a loadout of its own,
    // operator/rig.js needsRebuild); both kept once made, the other hidden. It was made unarmed once and
    // given setLoadout('rifle'), which takes a kit, so the rifle never came into your hands)
    const want = this.tool === 'rifle' ? 'rifle' : 'unarmed';
    if (this.meFig && this.meFig.loadout !== want) {
      this.meFig.group.visible = false;
      this.meFig = this.meFigs?.[want] ?? null;
    }
    if (!this.meFig && !this.meFigLoading && this.opAssets) this.meFig = this.makeMeFig(want);
    else if (!this.meFig && !this.meFigLoading) {
      this.meFigLoading = true;
      loadOperatorAssets({ lod: 'game' }).then((A) => {
        this.opAssets = A;
        this.meFigLoading = false;
      }, () => (this.meFigLoading = false));
    }
    // (your eye to the scope: its picture, as in first person; your figure out of the way)
    if (this.scoped) {
      if (this.meFig) this.meFig.group.visible = false;
      return;
    }
    const cam = this.view.camera;
    const head = new THREE.Vector3(this.pos.x, cam.position.y, this.pos.z);
    const back = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let d = 2.6;
    // (not through a wall: as far back as is clear)
    for (let s = 0.3; s <= 2.6; s += 0.1) {
      const q = head.clone().addScaledVector(back, s).addScaledVector(right, 0.45 * (s / 2.6));
      if (w.voxelAt(q.x, q.y, q.z) >= 0 && w.mat[w.voxelAt(q.x, q.y, q.z)]) {
        d = Math.max(0.3, s - 0.25);
        break;
      }
    }
    cam.position.copy(head.clone().addScaledVector(back, d).addScaledVector(right, 0.45 * (d / 2.6)).add(new THREE.Vector3(0, 0.15, 0)));
    const f = this.meFig;
    if (!f) return;
    f.group.visible = true;
    f.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    f.group.rotation.set(0, this.yaw + Math.PI, 0);
    const prev = this.thirdLast ?? [this.pos.x, this.pos.z];
    const sp = Math.hypot(this.pos.x - prev[0], this.pos.z - prev[1]) / Math.max(dt, 1e-3);
    this.thirdLast = [this.pos.x, this.pos.z];
    // what you carry, worn (your loadout: the pack, the helmet, the carrier, the pouches: operator/rig.js setLoadout)
    const K = this.gear().kit;
    const kk = JSON.stringify(K);
    if (f.kitShown !== kk && f.setLoadout) {
      f.kitShown = kk;
      f.setLoadout(K);
      f.outfit = null; // (updateRiotGear puts his outfit back over it)
    }
    // (the weapon in your hands as it is: your primary, what is fitted to it: operator/attachMeshes.js)
    const A = this.tool === 'rifle' ? this.arms : null;
    if (A && f.loadout === 'rifle') {
      const pk = { secondary: 'carbine' }[A.gun.kind] ?? A.gun.kind;
      if (f.setPrimary && f.primaryKind !== pk) f.setPrimary(pk);
      if (f.attachKey !== A.kitKey + pk) {
        f.attachKey = A.kitKey + pk;
        attachToFigure(f, A.gun.attach, pk);
      }
    }
    // what you do, played by your figure from the same state as the first-person view's: the reload's
    // phases, the aim, the shots (player/arms.js), the crawl, the walk and run
    const reloading = !!A?.gun.reload;
    const firing = !!A && (this.armsEv ?? []).some((e) => e.type === 'shot');
    let name = this.crawl ? 'crawl' : !moving || sp < 0.15 ? 'idle' : sp > 2.6 ? 'run' : 'walk';
    if (A && A.aimK > 0.5) name = this.crawl ? (firing ? 'proneShoot' : 'proneAim') : firing || f.shown === 'shoot' && this.trigger ? 'shoot' : moving && sp > 0.15 ? 'aimWalk' : 'aim';
    // (a grenade thrown: the throw, as the first-person view has it go)
    const throwing = w.time - (this.thrownAt ?? -9) < 1.1;
    if (throwing) {
      if (f.shown !== 'throwGrenade') f.play('throwGrenade', { restart: true, fade: 0.1 });
    } else if (reloading) {
      if (f.shown !== 'reload') f.play('reload', { restart: true, fade: 0.12 });
    } else if (f.shown !== name) f.play(name);
    // (yours matched to how you move, your feet held where they are down: operator/motionMatch.js, on the tiers that do)
    f.motionNear = true;
    // (and your feet on the ground under them: operator/groundIK.js, AAA-23; yours the nearest rung, WP-ANIM3)
    f.lodRung = 0;
    f.groundProbe = groundProbeOf(w);
    // (and your hands on what they touch: a door you push open; standing still a while, a wall or a railing beside
    // you: sim/handContacts.js leanOn, the same hook as the people's, operator/handReach.js; AAA-23 stage 3)
    f.handTouch = this.handsOn(w, dt, name === 'idle' && !throwing && !reloading);
    f.update(dt);
  }

  /**
   * What your hands are on now (the contact hook, sim/handContacts.js; your figure in third person, the view model's
   * free hand in first: walk.js updateGun): standing still (idle) a while, a wall or a railing beside you (leanOn); a
   * door you pushed, your hand kept on its leaf as it swings (followDoor, AAA-23 stage 4). → liveTouch of you, or null.
   */
  handsOn(w, dt, idle) {
    const me = this.touchMe();
    this.stillFor = idle ? (this.stillFor ?? 0) + dt : 0;
    if (this.stillFor > HAND_CONTACT_RULES.lean.after && !this.crawl) leanOn(w, me);
    else me.leanSpot = null;
    if (me.doorTouch) followDoor(w, me);
    return liveTouch(me, w.time);
  }

  /**
   * You as the contact hook has a person (sim/handContacts.js: p your feet, yaw your heading as a person's, handTouch
   * what your hands are on), for your figure's hands (operator/handReach.js): kept on the walk, its place set now.
   */
  touchMe() {
    const me = (this.meTouch ??= { p: [0, 0, 0], yaw: 0, handTouch: null });
    me.p[0] = this.pos.x;
    me.p[1] = this.pos.y;
    me.p[2] = this.pos.z;
    me.yaw = this.yaw + Math.PI; // (your figure faces yaw + π: the camera looks down its −z)
    return me;
  }

  /**
   * The figures' program compiling in the background from the walk's start (render/view.js
   * precompile, as render/enemies.js does where there are soldiers), and the figures' assets loading:
   * your figure in third person and your hands in first person are drawn with it. It is a large
   * program (tens of seconds the first time on D3D); started only when you pressed H, your figure
   * was the async compile's flat grey stand-in all that while (render/asyncCompile.js).
   */
  warmOperator() {
    if (this.opWarm || typeof window === 'undefined') return;
    this.opWarm = true;
    const pre = this.view?.enemies?.precompile;
    const stub = pre ? operatorStub() : null;
    if (stub)
      try {
        Promise.resolve(pre(stub)).catch(() => {});
      } catch {
        // (compiled when first drawn, then)
      }
    loadOperatorAssets({ lod: 'game' }).then((A) => (this.opAssets ??= A), () => {});
  }
  /** Your figure (third person) made with what is in your hands ('rifle' | 'unarmed'), kept. */
  makeMeFig(loadout) {
    const f = new OperatorFigure(this.opAssets, { zones: false, loadout });
    // (while its program still compiles: a khaki stand-in, not a grey one: render/asyncCompile.js standColor)
    if (f.mat) f.mat.userData.standColor = ME_STAND;
    f.group.name = 'you';
    f.group.visible = false;
    this.view.scene.add(f.group);
    (this.meFigs ??= {})[loadout] = f;
    return f;
  }

  /** Onto a rock face (player/climb.js): you climb it from behind your shoulder. */
  startClimb(near) {
    const sim = this.hooks.getSim();
    const c = new RockClimb(this, sim, near, { knows: (act) => knows(this.me ?? {}, act) });
    if (c.failed) return this.say(c.failed, 3);
    this.spraying = false;
    this.arm = null;
    this.flight = c;
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
  }

  /** Up into a horse's saddle (see horseRide.js). */
  mountHorse(a) {
    const sim = this.hooks.getSim();
    this.spraying = false;
    this.arm = null;
    this.flight = new HorseRide(this, sim, a);
    if (this.flight.seat < 0) {
      this.flight.dispose();
      this.flight = null;
      return this.say('You cannot get up on it', 2);
    }
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
  }

  /**
   * Into a vehicle by its getting-in clip first (vehicles/core/boardClip.js: the door, the skid, the gunwale
   * step; the Rig's clip), then `then`; false when it has none (in at once).
   */
  boardByClip(o, then) {
    if (!o || this.flight) return false;
    const B = new PlayerBoard(this, this.hooks.getSim(), { ...o, then });
    if (!B.ok) return false;
    this.spraying = false;
    this.arm = null;
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.flight = B;
    return true;
  }

  /** Into a rowing boat, at its oars (see boatRow.js): over its side by its step first. */
  boardBoat(f) {
    if (this.boardByClip(PlayerBoard.forBoat(f), () => this.boardBoatNow(f))) return;
    return this.boardBoatNow(f);
  }
  boardBoatNow(f) {
    const sim = this.hooks.getSim();
    this.spraying = false;
    this.arm = null;
    this.flight = new BoatRow(this, sim, f);
    if (this.flight.seat < 0) {
      this.flight.dispose();
      this.flight = null;
      return this.say('The boat is full', 2);
    }
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
    this.say(`${keysetLine(this.flight.keyset)}, mouse to look, C cast off / make fast, E step ashore (Shift+E: over the side)`, 6);
  }

  /** Into a car's driver's seat and drive it (see carDrive.js): the door opened, in, shut first. */
  boardCar(c) {
    if (this.boardByClip(PlayerBoard.forCar(c), () => this.boardCarNow(c))) return;
    return this.boardCarNow(c);
  }
  boardCarNow(c) {
    const sim = this.hooks.getSim();
    this.spraying = false;
    this.arm = null;
    // (a motorcycle or a bicycle: astride, player/bikeRide.js)
    this.flight = c.bk ? new BikeRide(this, sim, c) : new CarDrive(this, sim, c);
    if (this.flight.seat < 0) {
      this.flight.dispose();
      this.flight = null;
      return this.say('Someone is at the wheel', 2);
    }
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.view.camera.fov = 70;
    this.view.camera.updateProjectionMatrix();
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
    this.say(`${keysetLine(this.flight.keyset)}${hasMirrors(c) ? '  V seat view  Z/X/C mirrors' : ''}, mouse to look${c.burning ? '. IT IS ON FIRE' : c.dead ? `. It will not go: ${c.why ?? 'wrecked'}` : ''}`, 6);
  }

  /** Into the helicopter's pilot seat and fly it (see heliFlight.js): up on the skid and in first. */
  boardHeli(spec) {
    if (this.boardByClip(PlayerBoard.forHeli(spec), () => this.boardHeliNow(spec))) return;
    return this.boardHeliNow(spec);
  }
  boardHeliNow(spec) {
    const sim = this.hooks.getSim();
    this.spraying = false;
    this.arm = null;
    this.flight = new HeliFlight(this, sim, spec);
    if (this.gun) this.gun.visible = false;
    this.aiming = false;
    this.aimK = 0;
    this.view.camera.fov = this.baseFov ?? 72;
    this.view.camera.updateProjectionMatrix();
    this.el.mask.hidden = true;
    this.lamp.intensity = 0;
    this.say(keysetLine(this.flight.keyset), 6);
  }

  /** Back on your feet after flying: next to the parked jet, or ejected at the spawn point. */
  endFlight(msg, at, zone, orphan = null) {
    this.flight = null;
    // after ejecting, the empty jet may still be flying: it carries on until it comes down
    this.orphan = orphan;
    this.el.mask.hidden = false;
    const v = this.view;
    v.camera.up.set(0, 1, 0);
    // after a crash you are brought back to where the jet came from
    if (zone && this.hooks.zones && this.hooks.zones.current() !== zone) this.hooks.zones.activate(zone);
    const sim = this.hooks.getSim();
    const w = sim.world;
    const p = at ?? sim.spawn?.p ?? [w.size[0] * 0.1, 0, w.size[2] / 2];
    this.pos.set(p[0], this.floorAt(p[0], p[2], Math.min(w.size[1], (p[1] ?? 0) + 3)), p[2]);
    this.pitch = 0;
    if (msg) this.say(msg, 5);
  }

  /** Arrive in another zone (after a hatch / ladder) at p, looking along yaw. */
  arrive(p, yaw = 0) {
    const w = this.hooks.getSim().world;
    this.pos.set(p[0], p[1] == null ? spawnFloor(w, p) : this.floorAt(p[0], p[2], Math.min(w.size[1], p[1] + 1.5)), p[2]);
    this.yaw = -Math.PI / 2 - yaw;
    this.pitch = 0;
    this.near = null;
    cursor(this, 'walk', { from: 'now' }).reset(); // another zone, other events
  }

  /** F: strike what is in front of you (helmet, axe handle): glass breaks, loudly. */
  strike() {
    const sim = this.hooks.getSim();
    const w = sim.world;
    if (this.arm && this.arm.mode === 'reach') return;
    this.arm = { mode: 'swing', t: 0 };
    const v = this.view;
    // a car's mirror in front of you within reach: struck (sim/carMirrors.js: a helmet's or a handle's blow, ~40 J)
    {
      const e0 = this.eyeP ?? v.camera.position;
      const f = v.camera.getWorldDirection(new THREE.Vector3());
      let best = null;
      for (const c of w.cars ?? []) {
        const h = mirrorRayHit(c, [e0.x, e0.y, e0.z], [f.x, f.y, f.z], 1.6);
        if (h && (!best || h.t < best.t)) best = { c, ...h };
      }
      if (best) {
        const r = strikeMirror(sim, best.c, best.key, 40, { kind: 'blow', p: best.p, d: [f.x, f.y, f.z] });
        this.sound.glass?.();
        w.noises.push({ p: best.p.slice(), loud: 7, time: w.time, kind: 'strike' });
        return this.say(r?.housing === 'off' ? 'The mirror comes off' : r?.housing === 'hanging' ? 'The mirror smashed: it hangs on its cable' : r?.glass ? `The mirror's glass ${r.glass}` : 'The mirror', 2);
      }
    }
    const rect = v.renderer.domElement.getBoundingClientRect();
    const hit = v.pick(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!hit || hit.voxel < 0) return;
    const head = this.eyeP ?? v.camera.position; // (from your eyes, not the camera: the same in third person)
    if (Math.hypot(hit.point[0] - head.x, hit.point[1] - head.y, hit.point[2] - head.z) > 1.8) return;
    const M = MATERIALS[w.mat[hit.voxel]];
    if (M.shatterTemp !== Infinity) {
      // the pane goes: everything of that glass around the impact
      sim.forSphere(hit.point, 0.45, (i) => {
        if (MATERIALS[w.mat[i]].shatterTemp !== Infinity) w.flags[i] |= 2 | F_BROKEN; // falling
      });
      w.structureDirty = true;
      sim.glassNoise(hit.voxel);
      this.sound.glass?.();
      this.say('The glass shatters', 2);
    } else {
      w.crack[hit.voxel] += 0.15;
      w.noises.push({ p: hit.point, loud: 8, time: w.time, kind: 'strike' });
      this.sound.door?.();
    }
  }

  /**
   * Hand-to-hand (ai/melee.js), as the soldiers fight: what ('punch', 'kick', 'throw') at the
   * nearest man in front of you within reach: punches (a jab and a cross, close in a hook or an
   * uppercut), kicks (front or roundhouse, close in a low kick), throws (hip or shoulder throw
   * close in, a foot sweep a little further out). The move he would make at that distance; out of
   * its reach it misses. Returns the result (or null: nobody there).
   */
  melee(what) {
    const sim = this.hooks.getSim();
    const w = sim?.world;
    if (!w || this.flight || (this.meleeCd ?? 0) > w.time) return null;
    const fwd = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    let best = null, bd = 1.8;
    for (const e of w.enemies ?? []) {
      if (e.dead) continue;
      const dx = e.p[0] - this.pos.x, dz = e.p[2] - this.pos.z, d = Math.hypot(dx, dz);
      if (Math.abs(e.p[1] - this.pos.y) > 1.2 || d >= bd || (dx * fwd[0] + dz * fwd[1]) / (d || 1) < 0.5) continue;
      best = e;
      bd = d;
    }
    // cloth hanging ahead of you and no man within reach (sim/clothCut.js; PLAN3 EX): your blade slits it (a knife, a
    // shard), your bare hands grab it and haul (off its rings, or it rips)
    if (!best && what === 'punch' && w.lines?.length) {
      const meC = { p: [this.pos.x, this.pos.y, this.pos.z], yaw: Math.atan2(fwd[0], fwd[1]), name: 'You', isPlayer: true };
      const hit = clothInWay(w, meC, meC.yaw, 1.15);
      if (hit) {
        this.meleeCd = w.time + 0.7;
        this.arm = { mode: 'swing', t: 0 };
        if (this.ccHeld === 'knife' || this.mirrorShard) {
          // (from where you look: high, a long slit down; lower, a shorter one)
          const top = Math.max(0.9, Math.min(1.95, 1.55 + 1.2 * Math.sin(this.pitch ?? 0)));
          const r = bladeStroke(sim, meC, 'slash', { blade: this.mirrorShard ? 'shard' : 'knife', len: 0.3, dist: hit.d, top, foot: Math.max(0.1, top - 1.25), wear: false });
          this.say(r.cut ? `You slit ${hit.N.name}` : 'The blade finds no cloth', 1.4);
          return { hit: r.cut > 0, cloth: true };
        }
        const N = tugCloth(sim, meC);
        if (N) this.say(`You haul at ${N.name}`, 1.4);
        return { hit: !!N, cloth: true };
      }
    }
    // behind one who has not noticed you, within reach: the takedown (ai/takedown.js), not a punch
    const meT = { p: [this.pos.x, this.pos.y, this.pos.z], yaw: Math.atan2(fwd[0], fwd[1]) };
    if (best && what === 'punch' && canTakedown(meT, best)) {
      this.meleeCd = w.time + 1.2;
      this.arm = { mode: 'swing', t: 0 };
      sim.takedown(null, best);
      this.say('Takedown – silent', 1.5);
      return { hit: true, takedown: true };
    }
    // a shard in your hand (picked up: E): G is a stab or a slash with it, as the men use theirs as a
    // knife (sim/glassHurt.js shardStab: the cut by its edge, a snap on a bone or a plate, your own
    // palm cut bare-handed), within its reach
    if (what === 'punch' && this.mirrorShard) return this.shardStrike(sim, best, bd);
    // close combat beyond the blow (ai/closeCombat.js): a counter, a disarm, a push kick, a takedown, a stomp, a pin
    const cc = this.closeMove(sim, what, best, bd, fwd);
    if (cc !== undefined) return cc;
    // a knife you took: G stabs with it
    if (what === 'punch' && this.ccHeld === 'knife') return this.knifeStab(sim, best, bd);
    const n = (this.meleeN = (this.meleeN ?? 0) + 1);
    const kind = playerMove(what, bd, n);
    this.meleeCd = w.time + MELEE[kind].dur;
    this.arm = { mode: 'swing', t: 0 };
    if (!best) return null;
    const me = { p: [this.pos.x, this.pos.y, this.pos.z], yaw: Math.atan2(fwd[0], fwd[1]) };
    const res = resolveMelee(me, best, kind, bd, { now: w.time });
    if (res.hit) {
      // the damage through the guard AI (its death, its alarm), the daze and the fall here
      if (sim.ai?.damage && res.dmg) sim.ai.damage(best, res.dmg);
      applyMelee(best, { ...res, dmg: sim.ai?.damage ? 0 : res.dmg }, w.time, me, { flight: true });
      w.noises.push({ p: best.p.slice(), loud: 6, time: w.time, kind: 'strike' });
      this.sound.door?.();
    }
    const label = MELEE[kind].label;
    this.say(res.hit ? `${label}${res.blocked ? ' – blocked' : res.down ? ' – he goes down' : ''}` : `${label} – ${res.why || 'missed'}`, 1.2);
    return res;
  }

  /**
   * Close combat beyond the blow (ai/closeCombat.js, sim/closeCombat.js), the key what ('punch' G,
   * 'kick' V, 'throw' B) with Shift or not: first a counter to the move a man is making at you that
   * this key answers in time (G a wrist escape, V the kick caught, B a sprawl or a hip block); then
   * Shift+G a disarm (by the distance: a wrist lock, a forearm strike, a kick; his holster), Shift+V a
   * push kick (a weapon at your feet and nobody near: kicked away), Shift+B a tackle or a double-leg;
   * on a man down V a stomp, B a pin and then the turn-over. Returns the result, or undefined: not
   * one of these (ai/melee.js's punches, kicks and throws then).
   */
  closeMove(sim, what, best, bd, fwd) {
    const w = sim.world, now = w.time;
    const shift = this.keys?.has('ShiftLeft') || this.keys?.has('ShiftRight');
    const pl = sim.ai?.player;
    const key = { punch: 'G', kick: 'V', throw: 'B' }[what];
    for (const e of w.enemies ?? []) {
      if (e.dead || Math.hypot(e.p[0] - this.pos.x, e.p[2] - this.pos.z) > 2.8 || (e.ccAt != null && e.ccOf && e.ccOf !== pl)) continue;
      const c = playerCounter(key, e, now);
      if (c && pl) {
        pl.ccCounter = c;
        pl.ccCounterUntil = now + CLOSE[c].dur;
        this.meleeCd = now + CLOSE[c].dur;
        this.arm = { mode: 'swing', t: 0 };
        this.say(CLOSE[c].label, 1.2);
        return { counter: c };
      }
    }
    const me = { p: [this.pos.x, this.pos.y, this.pos.z], yaw: Math.atan2(fwd[0], fwd[1]), skill: this.me?.skill ?? 'regular', skills: this.me?.skills, ccHeld: this.ccHeld ?? null, health: this.health, name: 'you' };
    const loose = w.ccLoose?.items.length ? nearestLoose(w, me.p, 0.9) : null;
    // the martial arts (ai/martialArts.js, PLAN3 FB): Alt with the key
    if (this.keys?.has('AltLeft') || this.keys?.has('AltRight')) return this.martialMove(sim, what, best, bd, me, shift);
    const want = shift ? { punch: 'disarm', kick: 'pushKick', throw: 'takedown' }[what] : what;
    if (!best && want !== 'pushKick') return undefined;
    const kind = playerClose(want, bd, best, now, { loose: !!loose });
    if (!kind) return undefined;
    this.meleeCd = now + CLOSE[kind].dur;
    this.arm = { mode: 'swing', t: 0 };
    if (kind === 'kickAway') {
      kickLoose(w, loose, fwd, 6);
      this.say(`You kick the ${loose.kind} away across the floor`, 1.5);
      return { kickAway: true };
    }
    if (!best) return this.say(`${CLOSE[kind].label} – nobody there`, 1.2), null;
    const res = resolveClose(me, best, kind, bd, { now });
    const out = landClose(sim, me, best, res);
    if (out.taken) this.takeWeapon(sim, out.taken, me.ccRounds ?? 0);
    // countered: it is you who goes down (or is thrown off)
    if (res.countered && res.back) (w.playerHits ??= []).push({ zone: 'torso', time: now, from: [best.p[0], best.p[1] + 1.3, best.p[2]], weapon: 'fist', melee: res.countered, close: true, down: !!res.back.down, dmg: res.back.dmg ?? 0, drive: res.drive ? [-res.drive[0], -res.drive[1]] : null, push: 0.4 });
    const label = CLOSE[kind].label;
    if (!out.taken) this.say(res.countered ? `${label} – he answers: ${CLOSE[res.countered].label.toLowerCase()}` : res.hit ? `${label}${res.disarm ? ` – the ${res.disarm} ${res.to === 'fly' ? 'flies out of his hand' : 'falls from his hand'}` : res.down ? ' – he goes down' : res.pin ? ' – you hold him down' : ''}` : `${label} – ${res.why || 'missed'}`, 1.6);
    return res;
  }

  /**
   * The martial arts (ai/martialArts.js; PLAN3 FB), Alt held: G the hand (a palm strike, chain punches
   * close in), V a kick (by the distance and what you have learnt: martelo, armada, the meia lua de
   * compasso, a side kick; Shift too: a tricking kick, the 540 first), B the sweep (nobody in reach: the
   * aú, a cartwheel off the line). Through the same landing as the rest (sim/closeCombat.js landClose):
   * a miss out of the air may put you on the floor, a counter turns it on you.
   */
  martialMove(sim, what, best, bd, me, shift) {
    const w = sim.world, now = w.time, pl = sim.ai?.player;
    const kind = playerMartial(what, bd, (k) => knows(me, k), { run: shift, nobody: !best });
    if (!kind) return this.say('Not trained in that', 1.2), null;
    const M = CLOSE[kind];
    this.meleeCd = now + M.dur;
    this.arm = { mode: 'swing', t: 0 };
    if (M.kind === 'evade') {
      this.auSide = -(this.auSide ?? 1);
      if (pl) (pl.ccEvadeFrom = now + M.evade[0]), (pl.ccEvadeUntil = now + M.evade[1]);
      this.roll(this.auSide > 0 ? 'rollRight' : 'rollLeft');
      this.say(M.label, 1.2);
      return { evade: kind };
    }
    if (!best) return this.say(`${M.label} – nobody there`, 1.2), null;
    // (in the middle of it as it lands: in the air, on one leg)
    Object.assign(me, { anim: kind, animT: now - M.hit, animUntil: now + M.dur - M.hit });
    const res = resolveClose(me, best, kind, bd, { now });
    landClose(sim, me, best, res);
    const fell = !!res.whiff?.down;
    if (res.whiff) this.meleeCd += res.whiff.stun;
    if ((res.countered && res.back) || fell) (w.playerHits ??= []).push({ zone: 'torso', time: now, from: [best.p[0], best.p[1] + 1.3, best.p[2]], weapon: 'fist', melee: res.countered ?? kind, close: true, down: fell || !!res.back?.down, dmg: fell ? 3 : res.back?.dmg ?? 0, drive: res.drive ? [-res.drive[0], -res.drive[1]] : null, push: 0.4 });
    this.say(res.countered ? `${M.label} – he answers: ${CLOSE[res.countered].label.toLowerCase()}` : res.hit ? `${M.label}${res.blocked ? ' – blocked' : res.down ? ' – he goes down' : ''}` : `${M.label} – ${fell ? 'you come down badly' : res.why || 'missed'}`, 1.5);
    if (res.hit) {
      w.noises.push({ p: best.p.slice(), loud: 6, time: w.time, kind: 'strike' });
      this.sound.door?.();
    }
    return res;
  }

  /** A knife or a pistol taken (off a man, off the floor): in your hands (the pistol as your gun, 7). */
  takeWeapon(sim, kind, rounds = 0) {
    this.ccHeld = kind;
    if (sim?.ai?.player) sim.ai.player.ccHeld = kind;
    if (kind === 'pistol') {
      this.ccKit = { primary: 'pistol', mags: 0 };
      const A = this.armsNow();
      A.gun.mag = Math.max(0, Math.min(A.gun.size ?? 15, rounds || 0));
      A.gun.spares = [];
      this.tool = 'rifle';
      this.say(`You have his pistol (${A.gun.mag} rounds) – 7`, 2.5);
    } else {
      this.tool = 'fists';
      this.say('You have his knife – G stabs with it', 2.5);
    }
  }
  /** Yours taken off you (a man's disarm): out of your hands, into his or onto the floor. */
  loseWeapon(sim, kind, hit) {
    const w = sim.world;
    if (this.ccHeld !== kind) return false;
    this.ccHeld = null;
    if (sim.ai?.player) sim.ai.player.ccHeld = null;
    if (kind === 'pistol') {
      this.ccKit = null;
      this.tool = 'fists';
    }
    if (hit.to !== 'hand') {
      const d = hit.drive ?? [-Math.sin(this.yaw), -Math.cos(this.yaw)];
      const sp = hit.to === 'fly' ? 4 : 0.6;
      dropLoose(w, kind, [this.pos.x - Math.sin(this.yaw) * 0.35, this.pos.y + 1.1, this.pos.z - Math.cos(this.yaw) * 0.35], [d[0] * sp, hit.to === 'fly' ? 2 : 0.3, d[1] * sp], { rounds: kind === 'pistol' ? this.armsNow?.().gun?.mag ?? 0 : 0 });
    }
    return true;
  }
  /** The knife you took: a stab into the man in front of you (sim/wounds.js: where the plates are not). */
  knifeStab(sim, best, d) {
    const w = sim.world;
    this.meleeCd = w.time + 0.7;
    this.arm = { mode: 'swing', t: 0 };
    if (!best || d > 1.5) return this.say('Stab – missed', 1.2), best ? { hit: false } : null;
    const dx = best.p[0] - this.pos.x, dz = best.p[2] - this.pos.z, l = Math.hypot(dx, dz) || 1;
    const at = [best.p[0] - (dx / l) * 0.15, best.p[1] + 1.1, best.p[2] - (dz / l) * 0.15];
    w.events.push({ type: 'impact', pos: at.slice(), materials: ['steel', 'flesh'], energy: 25, mass: 0.3, speed: 4, radius: 0.002, size: 0.3, sizeA: 0.05, time: w.time, kind: 'stab' });
    wound(sim, best, 'torso', 'knife', at, [dx / l, 0, dz / l], { underArmour: true });
    // (and through what he wears there: his cloak, his coat: sim/clothCut.js)
    bladeStroke(sim, { p: [this.pos.x, this.pos.y, this.pos.z], name: 'You' }, 'stab', { blade: 'knife', target: best });
    this.say('You stab him with his own knife', 1.5);
    return { hit: true, stab: true };
  }

  /**
   * Your shard as a knife (sim/glassHurt.js shardStab, as an agent's): at the man in front of you
   * within its reach (SHARD_BLADE.reach), where it meets him by chance (an arm more often than the
   * neck); it may snap on a bone or a plate (gone from your hand), and bare-handed its edge may cut
   * your own palm. Returns { hit, snapped, selfCut, zone } (or null: nobody there).
   */
  shardStrike(sim, best, d) {
    const w = sim.world;
    this.meleeCd = w.time + 0.7;
    this.arm = { mode: 'swing', t: 0 };
    if (!best || d > SHARD_BLADE.reach + 0.25) {
      this.say('Slash with the shard – missed', 1.2);
      return best ? { hit: false } : null;
    }
    // (you as the agents see you this step, holding it: its snap and your cut are yours)
    const me = sim.ai?.player ?? { p: [this.pos.x, this.pos.y, this.pos.z] };
    me.mirror = 'shard';
    me.mirrorShard = this.mirrorShard;
    me.shardWrapped = !!this.shardWrapped;
    me.gloves = this.gloves !== false; // (your kit's gloves: the edge does not reach your palm)
    const res = shardStab(sim, me, best);
    if (res.hit) {
      w.noises.push({ p: best.p.slice(), loud: 5, time: w.time, kind: 'strike' });
      if (!best.dead) best.lastHitT = w.time;
    }
    if (res.snapped) this.mirrorShard = null;
    this.say(`${res.hit ? `Cut with the shard – ${res.zone}` : 'The shard – it glanced off'}${res.snapped ? ' – it snapped' : ''}${res.selfCut ? ' – your palm is cut' : ''}`, 1.6);
    return res;
  }

  /** O: flood the room you are in with inert gas. */
  inert() {
    const sim = this.hooks.getSim();
    const r = sim.inertRoom([this.pos.x, this.pos.y + 1, this.pos.z]);
    this.say(r.open ? 'Inert gas released, but this space is open: it leaks away' : 'Room flooded with inert gas: the fire will starve (you are on breathing apparatus)', 5);
  }

  /** Is the rifle rested (a wall, a sill, a ledge at chest height in front of you)? For the sway and the bipod (ai/sway.js). */
  restedAim(eye) {
    if (this.crawl) return false;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const y = this.pos.y + eye - 0.42;
    return this.solidAt(this.pos.x + fx * 0.55, y, this.pos.z + fz * 0.55) && !this.solidAt(this.pos.x + fx * 0.55, y + 0.3, this.pos.z + fz * 0.55);
  }
  /**
   * What your weapon handling said this step (player/arms.js), done in the world, the same in either
   * view: a round from your muzzle to what the sight is on (from behind your shoulder, what the
   * crosshair is on: the same point), bent by its drop and the wind at that range
   * (sim/bulletFlight.js chordDir), its case out of the port (sim/brass.js), suppressed or not; the
   * empty magazine dropped (a part-used one kept); a 40 mm round from the launcher; the bullet cam.
   */
  rifleEvents(sim, w, head, aimFwd) {
    const A = this.arms;
    const v = this.view;
    for (const e of this.armsEv) {
      if (e.type === 'say') this.say(e.text, 2);
      else if (e.type === 'reloadStart') this.say(e.tactical ? 'Tactical reload…' : 'Reloading…', Math.min(2, e.total));
      else if (e.type === 'magOut' && !e.kept) {
        // the empty (or speed-dropped) magazine falls from the well at your hip, and lies there
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
        dropMag(w, [head[0] + fx * 0.3 - fz * 0.12, head[1] - 0.45, head[2] + fz * 0.3 + fx * 0.12], [fx * 0.4, -0.6, fz * 0.4], A.gun.kind, e.rounds, { yaw: this.yaw });
      } else if (e.type === 'shot' || e.type === 'gl') {
        const muzzle = [head[0] + aimFwd.x * 0.6, head[1] - 0.12 + aimFwd.y * 0.6, head[2] + aimFwd.z * 0.6];
        // what the sight (the crosshair) is on: the line of sight's point, so the shot is true from behind you too
        const rect = v.renderer?.domElement?.getBoundingClientRect?.();
        const hit = rect && v.pick ? v.pick(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
        let d = [aimFwd.x, aimFwd.y, aimFwd.z];
        let range = 0;
        if (hit?.point) {
          const q = [hit.point[0] - muzzle[0], hit.point[1] - muzzle[1], hit.point[2] - muzzle[2]];
          range = Math.hypot(q[0], q[1], q[2]);
          if (range > 0.8) d = q.map((x) => x / range);
        }
        // the sway or the hip's scatter (player/arms.js offset: yaw right +, pitch up +)
        const [oy, op] = e.offset ?? [0, 0];
        const hl = Math.hypot(d[0], d[2]) || 1;
        const right = [-d[2] / hl, 0, d[0] / hl];
        d = [d[0] + right[0] * oy, d[1] + op, d[2] + right[2] * oy];
        if (e.type === 'gl') {
          // the 40 mm round: a projectile of the world on its arc (sim/explosions.js: a rocket with no motor, it bursts where it strikes)
          const L = Math.hypot(...d) || 1;
          const g = { type: 'rocket', gl: true, burn: 0, p: muzzle.slice(), v: d.map((x) => (x / L) * e.v), resting: false, energy: e.energy, by: 'player' };
          w.projectiles.push(g);
          emitSound(w, { pos: muzzle, loudness_dB: 140, kind: 'gunshot', source: sim.ai?.player ?? null });
          this.kick = 1;
          this.sound.shot?.(900, 76, true);
          if (A.bulletCam) {
            A.bulletCam = false;
            this.follow = startFollow({ kind: 'gl', get: () => (w.projectiles.includes(g) && !g.gone ? { p: g.p.slice(), v: g.v.slice(), landed: !!g.resting } : null) });
          }
          continue;
        }
        // the round's drop and the wind at the range of what is aimed at (a long shot: hold over, as the reticle's dots show)
        if (range > 100) d = chordDir(e.weapon, d, range, { wind: weatherWind(sim.weather), velK: e.velK });
        if (!friendlyFireOn(sim) && friendlyInLine(w, muzzle, d)) {
          // one of yours in the line: the rifle does not go off (friendly fire off: ai/friendlyFire.js)
          A.gun.mag++;
          A.gun.shots--;
          this.say('Check fire: a friendly in your line', 1.2);
          continue;
        }
        // (the gun's name is its round's: the compact 9 mm secondary 'secondary', its own ballistics, report and wound: WP-SIDEARM)
        const weapon = e.weapon;
        const opts = { weapon, ...(e.suppressed ? { suppressed: true, dB: e.dB, velK: e.velK } : {}) };
        if (e.bulletCam) {
          // the bullet cam: a round seen in flight along its path, the hitscan when it arrives (sim/camRound.js)
          const r = spawnCamRound(sim, muzzle, d, opts, { velK: e.velK });
          const f = followables(w).find((x) => x.key === 'r' + r.id);
          if (f) this.follow = startFollow(f);
        } else shoot(sim, muzzle, d, opts);
        // its case out of the port, a thing in the world (sim/brass.js)
        const P = portOf(muzzle, d);
        ejectCase(w, P.port, P.right, e.case, { back: P.back });
        // the kick: the muzzle climbs (less with a foregrip, on the bipod), the gun knocks back in your hands
        this.pitch = Math.min(1.45, this.pitch + e.kick);
        this.yaw += (Math.random() - 0.5) * e.kick * 0.3;
        this.kick = 1;
        this.flashT = 0.05 * (e.flashK ?? 1);
        const B = BALLISTICS[weapon] ?? BALLISTICS.rifle;
        this.sound.shot?.(B.E, B.v * (e.velK ?? 1), !!e.suppressed);
      }
    }
  }
  /**
   * The rifle in your hands (while it is the tool): at the hip, or with the right mouse
   * button up at the eye, its reflex sight's red dot on what you look at. It comes up when
   * you change to it, kicks back with each shot, and tips over while you reload.
   */
  updateGun(dt) {
    if (!this.gun) {
      const g = new THREE.Group();
      const dark = mat('gunmetal', { color: 0x2a2d31, rough: 0.5, emissive: 0x0b0c0d, wear: 0.25 });
      const poly = mat('plasticMatte', { color: 0x3a3d31, rough: 0.85, emissive: 0x0a0b08 });
      const box = (sx, sy, sz, x, y, z, m, rx = 0) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
        b.position.set(x, y, z);
        b.rotation.x = rx;
        g.add(b);
        return b;
      };
      box(0.045, 0.06, 0.26, 0, 0, 0, dark); // receiver
      box(0.052, 0.056, 0.24, 0, -0.002, -0.25, poly); // handguard
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.2, 10), dark);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.004, -0.46);
      g.add(barrel);
      box(0.026, 0.022, 0.05, 0, 0.004, -0.57, dark); // flash hider
      box(0.03, 0.13, 0.055, 0, -0.09, -0.06, dark, 0.22); // magazine
      box(0.03, 0.09, 0.04, 0, -0.07, 0.08, poly, -0.35); // grip
      box(0.04, 0.075, 0.22, 0, -0.012, 0.24, poly); // stock
      box(0.03, 0.01, 0.2, 0, 0.035, -0.02, dark); // the rail
      // the reflex sight: a hood round a tinted glass, the red dot seen in it
      box(0.004, 0.036, 0.05, -0.018, 0.058, -0.03, dark);
      box(0.004, 0.036, 0.05, 0.018, 0.058, -0.03, dark);
      box(0.04, 0.005, 0.05, 0, 0.078, -0.03, dark);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.03), new THREE.MeshBasicMaterial({ color: 0x9fc0ff, transparent: true, opacity: 0.12, depthWrite: false }));
      glass.position.set(0, 0.058, -0.045);
      g.add(glass);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2b1a }));
      dot.position.set(0, 0.058, -0.046);
      g.add(dot);
      // the muzzle flash, and its light on what is round you
      const flash = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      flash.rotation.x = -Math.PI / 2;
      flash.position.set(0, 0.004, -0.66);
      flash.visible = false;
      g.add(flash);
      const fl = new RigPointLight(0xffb060, 0, 8, 2);
      fl.position.set(0, 0.02, -0.7);
      g.add(fl);
      g.visible = false;
      this.view.camera.add(g);
      this.gun = g;
      this.gunFlash = flash;
      this.gunLight = fl;
      g.userData.flash = flash;
      g.userData.flashLight = fl;
      this.gunUp ??= 0;
    }
    const g = this.gun;
    // (in first person: your arms and weapon, its attachments fitted (player/view/viewModel.js); through the scope, its picture instead)
    const want = this.tool === 'rifle' && !this.downed && !this.flight && !this.third && this.arm?.mode !== 'mask' && !this.scoped && !this.follow;
    // (the viewmodel from the figure's sculpt once its assets are in: player/view/viewModel.js buildViewModel;
    // the box model till then)
    if (this.arms && this.opAssets && g.userData.vmKey !== this.arms.viewKey) this.fitSculptVM(g);
    else if (this.arms && !g.userData.vm && g.userData.fitted !== this.arms.viewKey) {
      fitViewModel(g, this.arms.gun.attach, this.arms.gun.kind);
      g.userData.fitted = this.arms.viewKey;
    }
    const vm = g.userData.vm;
    this.gunUp += ((want ? 1 : 0) - this.gunUp) * Math.min(1, dt * 7);
    g.visible = this.gunUp > 0.02;
    if (!g.visible) return;
    this.kick = Math.max(0, (this.kick ?? 0) - dt * 14);
    const a = this.aimK;
    const sway = this.moving ? Math.sin((this.hooks.getSim()?.world.time ?? 0) * 9) * 0.008 * (1 - 0.7 * a) : 0;
    // at the hip -> at the eye (the dot on the line of sight; the sculpted viewmodel's origin is on it)
    // (the viewmodel's own: player/view/viewModel.js VM_HOLD; at the hip far enough out that both hands and
    // the gun are in view, the pistol out at arm's length)
    const hip = vm ? vm.hip ?? [0.12, -0.085, -0.5] : [0.19, -0.2, -0.4];
    const eye = vm ? vm.eye ?? [0, 0, -0.27] : [0, -0.058, -0.4];
    const lower = (1 - this.gunUp) * 0.45;
    // (the reload, through its phases: player/arms.js, ai/weaponState.js; the viewmodel's left hand to the
    // magazine and the pouch, the magazine with it: viewModel.js reloadPose; the box model tips over)
    const RL = this.arms?.gun.reload;
    const rt = RL ? (this.hooks.getSim()?.world.time ?? 0) - RL.start : 0;
    let rl = RL ? Math.sin(Math.min(1, rt / RL.plan.total) * Math.PI) : 0;
    if (vm) {
      const R = reloadPose(RL?.plan ?? null, rt);
      // (a pistol in one hand at the hip, both raised to the eye: viewModel.js supportOffset, PLAN3 ET)
      const so = supportOffset(vm.kind, a);
      vm.bones.left.position.set(...deltaToVM([R.hand[0] + so[0], R.hand[1] + so[1], R.hand[2] + so[2]]));
      vm.bones.mag.position.set(...deltaToVM(R.mag));
      vm.bones.mag.scale.setScalar(vm.hasMag && R.shown ? 1 : 1e-4);
      rl = 0;
      g.userData.cant = R.cant;
    }
    g.position.set(hip[0] + (eye[0] - hip[0]) * a + sway, hip[1] + (eye[1] - hip[1]) * a - lower - 0.06 * rl + Math.abs(sway) * 0.5, hip[2] + (eye[2] - hip[2]) * a + 0.035 * this.kick);
    g.rotation.set(0.05 * this.kick * (1 - 0.5 * a) - 0.35 * rl - lower, 0.06 * (1 - a), 0.5 * rl + (vm ? g.userData.cant ?? 0 : 0));
    if (vm) this.vmHandOn(g, vm, dt, !RL && a < VM_REACH_RULES.aimMax && !this.trigger);
    this.flashT = Math.max(0, (this.flashT ?? 0) - dt);
    if (this.flashK > 0) this.flashK *= Math.exp(-dt / 1.8); // the flashbang's white fades
    this.gunFlash.visible = this.flashT > 0;
    if (this.gunFlash.visible) this.gunFlash.rotation.y = Math.random() * Math.PI;
    this.gunLight.intensity = this.flashT > 0 ? 6 : 0;
  }

  /**
   * The view model's free hand on what your hands touch (AAA-23 stage 4: player/view/vmReach.js): the contact the hook
   * has on you (handsOn: a door you open, a wall or a railing you stand by, a rung), its world point brought into the
   * camera's frame, within the view model's arm (rules viewModel), then into the gun group's (g, the camera's child):
   * the left bone's offset there less where its grip sits (viewModel.js vmLeftRest), blended over the reload's and the
   * pistol's offset by the eased weight. The right hand and the weapon as they are. ok: not aiming, reloading or firing.
   */
  vmHandOn(g, vm, dt, ok) {
    const w = this.hooks.getSim()?.world;
    if (!w) return;
    const T = this.handsOn(w, dt, !this.moving);
    const cam = this.view.camera;
    cam.updateMatrixWorld();
    const v = (this._vmV ??= new THREE.Vector3());
    const S = (this.vmReach ??= { w: 0, p: null, kind: null });
    const k = stepVmReach(S, vmTouchOf(T), (p) => cam.worldToLocal(v.set(p[0], p[1], p[2])).toArray(), dt, ok);
    if (k <= 0 || !S.p) return;
    g.updateMatrix();
    const inv = (this._vmM ??= new THREE.Matrix4()).copy(g.matrix).invert();
    const q = v.set(S.p[0], S.p[1], S.p[2]).applyMatrix4(inv);
    const r = vmLeftRest(vm.kind), b = vm.bones.left.position;
    b.set(b.x + (q.x - r[0] - b.x) * k, b.y + (q.y - r[1] - b.y) * k, b.z + (q.z - r[2] - b.z) * k);
  }

  /**
   * Your weapon in first person from the figure's sculpt (player/view/viewModel.js buildViewModel): the
   * rifle and what is fitted to it, your gloved hands and sleeves, one skinned mesh with the figure's
   * material on its own camera layer; made again when what you carry changes. The box model's parts
   * hidden, the muzzle flash and its light moved to the muzzle.
   */
  fitSculptVM(g) {
    const A = this.arms;
    g.userData.vmKey = A.viewKey;
    const old = g.userData.vm;
    if (old) {
      g.remove(old.group);
      old.mesh.geometry.dispose();
      old.mesh.skeleton?.dispose();
    }
    if (!this.vmMat) {
      this.vmMat = makeOperatorMaterial();
      this.vmMat.userData.standColor = ME_STAND; // (while its program compiles: render/asyncCompile.js)
    }
    // (the ladder's top rung for your arms, PLAN3 ET: on a tier that allows it, the hands, sleeves and rifle sculpted at the
    // finest level, operator/rig.js loadViewModelAssets; built again once they are in)
    if (QUALITY_LIVE.figureLadder?.vmFull && !this.vmAssetsP && this.opAssets)
      this.vmAssetsP = loadViewModelAssets(this.opAssets).then((F) => {
        this.vmAssets = F;
        if (this.gun) this.gun.userData.vmKey = null;
      }, () => {});
    let vm = null;
    try {
      vm = buildViewModel((QUALITY_LIVE.figureLadder?.vmFull && this.vmAssets) || this.opAssets, { kind: A.gun.kind, attach: A.gun.attach ?? {}, mat: this.vmMat });
    } catch (err) {
      console.warn('the viewmodel was not built:', err);
    }
    g.userData.vm = vm;
    const keep = new Set([g.userData.flash, g.userData.flashLight, vm?.group]);
    for (const c of g.children) if (!keep.has(c)) c.visible = !vm;
    if (!vm) return;
    g.add(vm.group);
    this.view.camera.layers.enable(VIEWMODEL_LAYER);
    g.userData.flash?.position.set(vm.muzzle[0], vm.muzzle[1], vm.muzzle[2] - 0.07);
    g.userData.flashLight?.position.set(vm.muzzle[0], vm.muzzle[1], vm.muzzle[2] - 0.1);
  }

  /**
   * Your riot gear in view (src/world/life/riot.js riotKitNear): the shield's clear polycarbonate on your
   * left arm, low before you (its POLICE band), knocked back when something hits it; the helmet's
   * rim at the top of your view and its visor's faint tint. From behind your shoulder (H): the
   * figure in the riot police's outfit (operator/rig.js riotPolice: helmet, visor, armour, shield).
   */
  updateRiotGear(dt) {
    const on = !!this.riotGear && !this.downed && !this.flight;
    if (on && !this.riotMesh) {
      const g = new THREE.Group();
      const band = (() => {
        if (typeof document === 'undefined') return null;
        const cv = document.createElement('canvas');
        cv.width = 256;
        cv.height = 64;
        const x = cv.getContext('2d');
        x.fillStyle = '#101418';
        x.fillRect(0, 0, 256, 64);
        x.fillStyle = '#f2f2f2';
        x.font = 'bold 44px sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText('POLICE', 128, 34);
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })();
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.86, 0.008), mat('glass', { color: 0xc8dcea, opacity: 0.28, rough: 0.08 }));
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.1), new THREE.MeshBasicMaterial({ map: band, color: band ? 0xffffff : 0x101418 }));
      strip.position.set(0, 0.22, 0.006);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.88, 0.006), mat('plasticMatte', { color: 0x1a1d20, wireframe: true }));
      g.add(pane, strip, rim);
      this.view.camera.add(g);
      // the helmet: its rim over your brow, the visor's tint
      const h = new THREE.Group();
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 24, Math.PI), mat('plasticMatte', { color: 0x0d1018, rough: 0.5 }));
      brim.position.set(0, 0.14, -0.2);
      const tint = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshBasicMaterial({ color: 0x8fb4d0, transparent: true, opacity: 0.07, depthWrite: false }));
      tint.position.set(0, 0, -0.16);
      h.add(brim, tint);
      this.view.camera.add(h);
      this.riotMesh = g;
      this.helmetMesh = h;
    }
    if (this.riotMesh) {
      const first = on && !this.third;
      this.riotMesh.visible = first && this.riotGear.shield;
      this.helmetMesh.visible = first && this.riotGear.helmet;
      this.shieldHitT = Math.max(0, (this.shieldHitT ?? 0) - dt);
      const k = this.shieldHitT / 0.25;
      this.riotMesh.position.set(-0.3, -0.36 + 0.02 * k, -0.52 + 0.06 * k);
      this.riotMesh.rotation.set(0.05, 0.35, 0.04);
    }
    // (from behind your shoulder: your figure in the riot police's kit, or back in its own)
    const f = this.meFig;
    if (f && f.outfit !== (on ? 'riotPolice' : 'soldier')) f.setOutfit(on ? { id: 'riotPolice', cloth: [0.06, 0.07, 0.09], mix: 1 } : null);
  }

  /** A gloved forearm in view (only while it does something). */
  updateArm() {
    if (!this.armMesh) {
      const g = new THREE.Group();
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.42), mat('fabric', { color: 0x5a4a22 }));
      sleeve.position.z = -0.21;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.115, 0.04), mat('fabric', { color: 0xd8d860, emissive: 0x303010, maps: false }));
      band.position.z = -0.3;
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.13), mat('leather', { color: 0x1c1c1c, rough: 0.9 }));
      glove.position.z = -0.48;
      g.add(sleeve, band, glove);
      g.visible = false;
      this.view.camera.add(g);
      this.armMesh = g;
    }
    const a = this.arm;
    const g = this.armMesh;
    g.visible = !!a;
    if (!a) return;
    if (a.mode === 'mask') {
      // the hand up to the face piece and with it over the head (off), or down onto the face (on)
      const u = Math.min(1, a.t / 1.1);
      const k = Math.sin(u * Math.PI);
      const lift = a.on ? 1 - u : u;
      g.position.set(0.14 - 0.1 * k, -0.28 + 0.2 * k + 0.25 * lift * k, -0.12 - 0.12 * k);
      g.rotation.set(0.9 * k + 0.6 * lift * k, 0.5 - 0.3 * k, -0.4 * k);
    } else if (a.mode === 'swing') {
      const k = Math.sin(Math.min(1, a.t / 0.45) * Math.PI);
      g.position.set(0.22 - 0.12 * k, -0.25 + 0.05 * k, -0.15 - 0.35 * k);
      g.rotation.set(0.2 * k, 0.3 - 0.4 * k, 0);
    } else {
      // forward through the hole, a turn of the wrist, back
      const t = a.t;
      const out = t < 0.8 ? t / 0.8 : t < 1.5 ? 1 : Math.max(0, 1 - (t - 1.5) / 0.5);
      g.position.set(0.12, -0.12 + 0.05 * out, -0.15 - 0.7 * out);
      g.rotation.set(0, 0, t > 0.9 && t < 1.4 ? Math.sin((t - 0.9) * 12) * 0.6 : 0);
    }
  }

  resetBody() {
    this.health = 100;
    this.onFire = 0; // seconds of burning gear left
    this.mask = 1; // visor integrity
    this.maskBurst = false;
    this.cracks = [];
    this.hits = new Set();
    this.downed = false;
    this.thrownMe = null;
    this.lastHit = 0;
    this.message = '';
    this.messageUntil = 0;
    if (this.el.down) {
      this.el.down.hidden = true;
      // the text of the last death (a dragon's meal has its own)
      if (this.downText) {
        this.el.down.querySelector('h2').textContent = this.downText[0];
        this.el.down.querySelector('p').textContent = this.downText[1];
      }
    }
    if (this.el.jaws) this.el.jaws.style.opacity = '0';
  }

  /** Seized by a dragon: the view from its mouth, past its teeth, while it chews; then dark. */
  inJaws(h, sim, dt) {
    const cam = this.view.camera;
    cam.position.set(h.eye[0], h.eye[1], h.eye[2]);
    cam.up.set(h.up[0], h.up[1], h.up[2]);
    cam.lookAt(h.eye[0] + h.dir[0], h.eye[1] + h.dir[1] - 0.15, h.eye[2] + h.dir[2]);
    cam.up.set(0, 1, 0);
    cam.updateMatrixWorld();
    this.pos.set(h.eye[0], h.eye[1] - 1.6, h.eye[2]);
    if (sim.ai) {
      sim.ai.player = null;
      sim.ai.lamp = null;
    }
    this.spraying = false;
    this.health = Math.max(1, this.health - dt * (h.carry ? 3 : 25)); // its teeth (carried off to be thrown: it only holds you)
    if (!this.el.jaws && this.el.mask) {
      const div = document.createElement('div');
      div.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 55%, rgba(120,0,0,0.15), rgba(40,0,0,0.75) 60%, rgba(0,0,0,0.97))';
      this.el.mask.appendChild(div);
      this.el.jaws = div;
    }
    if (this.el.jaws) this.el.jaws.style.opacity = String(Math.min(1, 0.35 + (h.t / 2.8) * 0.65));
    if (Math.random() < dt * 3) this.sound.crack?.();
    // (what holds you says so: the giant spider's silk, sim/giantSpider.js; else the dragon's jaws)
    if (this.el.hud && h.title) this.el.hud.innerHTML = `<div class="warn">${h.title}</div><div class="msg">${h.msg ?? ''}</div>`;
    else if (this.el.hud) this.el.hud.innerHTML = h.carry ? `<div class="warn">THE DRAGON HAS YOU</div><div class="msg">It carries you off through the air…</div>` : `<div class="warn">THE DRAGON HAS YOU</div><div class="msg">Its teeth close round you, row behind row…</div>`;
  }

  /** Swallowed. */
  devoured() {
    if (this.downed) return;
    this.hurt(1e9);
    const el = this.el.down;
    if (!el) return;
    const h2 = el.querySelector('h2');
    const p = el.querySelector('p');
    if (!h2 || !p) return;
    this.downText ??= [h2.textContent, p.textContent];
    h2.textContent = 'You were devoured';
    p.textContent = 'The dragon caught you in its jaws and swallowed you. On the ground it outruns you: keep your distance, get under a roof (it cannot reach you there, it can only burn you out), or hurt it: fire arrows and rockets, better in the head. Fire does not harm it.';
    if (this.el.jaws) this.el.jaws.style.opacity = '1';
  }

  respawn() {
    const sim = this.hooks.getSim();
    const w = sim.world;
    w.playerHeld = null;
    const sp = sim.spawn ?? defaultSpawn(w);
    this.pos.set(sp.p[0], spawnFloor(w, sp.p), sp.p[2]);
    this.yaw = -Math.PI / 2 - (sp.yaw ?? 0);
    this.air = AIR_LITRES;
    this.crawl = false;
    this.resetBody();
  }

  /** Where the lamp's beam first hits something (up to `range` m), or null. */
  beamSpot(from, dir, range) {
    const w = this.hooks.getSim().world;
    const step = w.h * 0.5;
    for (let d = 0.3; d < range; d += step) {
      const p = [from[0] + dir[0] * d, from[1] + dir[1] * d, from[2] + dir[2] * d];
      if (p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= w.size[0] || p[1] >= w.size[1] || p[2] >= w.size[2]) return null;
      if (this.solidAt(...p)) return [p[0] - dir[0] * step, p[1] - dir[1] * step, p[2] - dir[2] * step];
    }
    return null;
  }

  /** A blue-green murk over the view while your head is under water. */
  setUnderwater(f) {
    if (!this.el.mask) return;
    if (!this.el.under) {
      const d = document.createElement('div');
      d.style.cssText = 'position:absolute;inset:0;pointer-events:none;transition:opacity 0.4s;opacity:0;' +
        'background:radial-gradient(ellipse at 50% 40%, rgba(40,110,120,0.35), rgba(5,30,40,0.92));mix-blend-mode:normal';
      this.el.mask.appendChild(d);
      this.el.under = d;
    }
    this.el.under.style.opacity = f ? '1' : '0';
  }

  /**
   * K: a breath blown where you look (0.7 s: ~16 m/s through pursed lips, leaning in a quarter metre, a round jet
   * that moves dust up to ~0.9 m from the eye; sim/dustLayer.js gustDust): the dust settled there lifts in a little cloud and settles again;
   * what was hidden under it shows.
   */
  blowNow() {
    if (this.blowT > 0.2) return;
    this.blowT = 0.7;
    this.blowN = (this.blowN ?? 0) + 1;
    if (this.blowN === 1) this.say('You blow the dust off', 1.2);
  }

  blowStep(w, dt) {
    const T = 0.7;
    this.blowT = Math.max(0, this.blowT - dt);
    const s = Math.sin(Math.PI * Math.min(1, (T - this.blowT) / T));
    const cam = this.view.camera;
    const e = this.eyeP ?? cam.position;
    const f = cam.getWorldDirection((this._blowF ??= new THREE.Vector3()));
    // (from the mouth: a little under the eye, and leaning in towards what you blow on: a quarter metre)
    gustDust(w, { p: [e.x + f.x * 0.25, e.y - 0.08 + f.y * 0.25, e.z + f.z * 0.25], dir: [f.x, f.y, f.z], speed: 16 * (0.35 + 0.65 * s), r0: 0.016, reach: 1.2, dt });
    this.dustFound(w);
  }

  /** Shift+K: a sweep of your hand over the dust where you look (within reach), across the way you look; a web there torn. */
  wipeNow() {
    const w = this.hooks.getSim()?.world;
    if (!w) return;
    const cam = this.view.camera;
    const e = this.eyeP ?? cam.position;
    const f = cam.getWorldDirection((this._blowF ??= new THREE.Vector3()));
    const hit = dustRay(w, [e.x, e.y, e.z], [f.x, f.y, f.z], 1.15);
    if (!hit) return this.say('Nothing in reach to wipe', 1);
    // (side to side, each stroke the other way)
    const side = (this.wipeSide = -(this.wipeSide || -1));
    const rx = Math.cos(this.yaw) * side, rz = -Math.sin(this.yaw) * side;
    wipeDust(w, [hit.p[0] - rx * 0.16, hit.p[1], hit.p[2] - rz * 0.16], [rx, 0, rz], { r: 0.07, len: 0.32 });
    if (w.webs?.length) tearWebs(w, hit.p, 0.18, 0.15);
    this.arm = { mode: 'swing', t: 0 };
    this.dustFound(w);
  }

  /** What the dust hid, said once when it shows. */
  dustFound(w) {
    for (const P of w.dustLayer?.patches ?? [])
      for (const U of P.under)
        if (U.share > 0.25 && !U.told) {
          U.told = true;
          this.say(`Under the dust: ${U.label.toLowerCase()}`, 3);
        }
  }

  say(text, seconds = 4) {
    const w = this.hooks.getSim().world;
    this.message = text;
    this.messageUntil = w.time + seconds;
  }

  /** A crack in the visor from point (x, y) in 0..1 screen units. */
  addCrack(x, y, size) {
    const lines = [];
    const n = 3 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      let a = Math.random() * Math.PI * 2;
      let px = x;
      let py = y;
      const pts = [[px, py]];
      const segs = 3 + Math.floor(Math.random() * 5);
      for (let s = 0; s < segs; s++) {
        a += (Math.random() - 0.5) * 0.9;
        const l = size * (0.03 + Math.random() * 0.06);
        px += Math.cos(a) * l;
        py += Math.sin(a) * l;
        pts.push([px, py]);
      }
      lines.push(pts);
    }
    this.cracks.push(...lines);
  }

  damageMask(amount, x = 0.3 + Math.random() * 0.4, y = 0.25 + Math.random() * 0.4) {
    if (this.maskBurst) return;
    const before = this.mask;
    this.mask = Math.max(0, this.mask - amount);
    // a new crack every 15 % of integrity lost
    if (Math.floor(before / 0.15) !== Math.floor(this.mask / 0.15)) {
      this.addCrack(x, y, 1 + (1 - this.mask) * 2);
      this.sound.crack?.();
    }
    if (this.mask <= 0) {
      this.maskBurst = true;
      for (let k = 0; k < 4; k++) this.addCrack(0.5 + (Math.random() - 0.5) * 0.3, 0.45 + (Math.random() - 0.5) * 0.3, 3);
      this.say('MASK FAILURE – smoke is getting in, get out!', 8);
    }
  }

  /**
   * The rounds, blows and fragments that hit you since the last frame (sim world.playerHits): on
   * foot, and flying a helicopter (`flying`: no mask to crack, the helmet takes it).
   */
  takeHits(w, flying = false) {
    for (const hit of w.playerHits?.splice(0) ?? []) {
      if (this.downed) continue;
      // riot gear (src/world/life/riot.js riotGearHit): the shield before you takes what comes from the front, the helmet a blow to the head
      const G = riotGearHit(this.riotGear, hit, { p: [this.pos.x, this.pos.y, this.pos.z], dir: [-Math.sin(this.yaw), 0, -Math.cos(this.yaw)] });
      if (G.on === 'shield') {
        this.shieldHitT = 0.25;
        w.events.push({ type: 'impact', pos: [this.pos.x - Math.sin(this.yaw) * 0.5, this.pos.y + 1.3, this.pos.z - Math.cos(this.yaw) * 0.5], materials: [hit.weapon === 'bottle' ? 'glass' : 'stone', 'plastic'], energy: 40, mass: 0.5, speed: 12, radius: 0.04, size: 0.3, time: w.time, kind: 'blow' });
        this.say(hit.weapon === 'bottle' ? 'A bottle smashes on your shield' : 'A stone on your shield', 1.2);
        continue;
      }
      // close combat on you (sim/closeCombat.js landClose): your weapon taken, pushed back, taken down
      if (hit.close) {
        this.closeHit(w, hit, G, flying);
        continue;
      }
      // what hit you matters as much as where (sim/wounds.js WEAPONS; a stone or a bottle thrown: a bruise, a cut)
      const blunt = { stone: 0.3, bottle: 0.4 }[hit.weapon];
      // (a ricochet, a round through a wall: what it has left, hit.dmgK)
      const dmg = ({ head: 45, torso: 25, legs: 15 }[hit.zone] ?? 20) * (blunt ?? WEAPONS[hit.weapon ?? 'rifle']?.dmg ?? 1) * G.mult * (hit.dmgK ?? 1);
      this.hurt(dmg);
      if (G.on === 'helmet') {
        this.say(`Your helmet takes a ${hit.weapon ?? 'blow'}`, 1.2);
        continue;
      }
      if (blunt) {
        this.say(`Hit by a ${hit.weapon} – ${hit.zone}!`, 1.5);
        continue;
      }
      if (hit.zone === 'head' && hit.weapon !== 'fist' && !flying) this.damageMask(0.35, 0.5, 0.4);
      this.say(hit.weapon === 'knife' ? `Stabbed – ${hit.zone}!` : hit.weapon === 'fist' ? (hit.down ? 'Thrown – you hit the ground' : `Struck – ${hit.zone}!`) : `${hit.weapon === 'hail' ? 'Hailstones' : hit.weapon === 'glass' ? 'Cut by glass' : hit.ricochet ? 'A ricochet' : 'You are hit'} – ${hit.zone}!${flying ? ' (through the cockpit)' : ''}`, 2);
      // thrown (ai/melee.js): you go as a body, as the men do (ai/thrown.js): over him or swept back
      if (!flying && hit.down && THROW_FLIGHT[hit.melee] && hit.from && !this.thrownMe && !this.downed) {
        const me = { p: [this.pos.x, this.pos.y, this.pos.z], health: this.health };
        const dx = hit.from[0] - this.pos.x, dz = hit.from[2] - this.pos.z, l = Math.hypot(dx, dz) || 1;
        startThrown(me, hit.melee, [dx / l, dz / l], w.time, { stun: 1.5 });
        this.thrownMe = me;
        this.trav = null;
      }
    }
  }

  /** A close move on you (sim/closeCombat.js): the harm, your weapon taken, a push, down as a body. */
  closeHit(w, hit, G = { mult: 1 }, flying = false) {
    const sim = this.hooks.getSim();
    if (hit.dmg) this.hurt(hit.dmg * (G.mult ?? 1));
    const label = CLOSE[hit.melee]?.label ?? 'A blow';
    if (hit.disarm && this.loseWeapon(sim, hit.disarm, hit)) return this.say(`${label} – your ${hit.disarm} is gone`, 2);
    if (hit.push && hit.drive && !hit.down) {
      const k = Math.min(1, hit.push);
      this.pos.x += hit.drive[0] * k;
      this.pos.z += hit.drive[1] * k;
    }
    if (hit.down && !flying && !this.thrownMe && !this.downed) {
      const d = hit.drive ?? [-Math.sin(this.yaw), -Math.cos(this.yaw)];
      const me = { p: [this.pos.x, this.pos.y, this.pos.z], health: this.health, yaw: this.yaw };
      startFlung(me, { v: [d[0] * 2.2, 0.6, d[1] * 2.2], cause: 'throw', stun: 1.5, spin: 2.2, tilt: -0.3 }, w.time);
      this.thrownMe = me;
      this.trav = null;
    }
    this.say(`${label}${hit.down ? ' – you go down' : ''}`, 1.6);
  }

  /**
   * Thrown (ai/thrown.js on a stand-in for you, sim/thrown.js its impacts): through the air, into
   * a wall or down a drop, rolling to a stop, the view tumbling with you; then you get up.
   */
  thrownStep(sim, dt) {
    const w = sim.world;
    const me = this.thrownMe;
    me.health = this.health;
    const kind = me.thrown?.kind;
    for (const ev of stepThrown(me, dt, thrownHost(sim), w.time)) {
      const harm = thrownImpact(sim, me, kind, ev, (d) => this.hurt(d));
      if (ev.type === 'wall') this.say(`Thrown into the wall${harm > 1 ? ' – it hurts' : ''}`, 1.5);
      else if (ev.type === 'land' && ev.drop > 0.6) this.say(`Thrown down ${ev.drop.toFixed(1)} m`, 1.5);
    }
    const T = me.thrown;
    this.pos.set(me.p[0], me.p[1], me.p[2]);
    const cam = this.view.camera;
    const c = T?.c ?? [me.p[0], me.p[1] + 0.9, me.p[2]];
    const t = w.time - (T?.start ?? w.time);
    // (the view: from your head, tumbling through the air; on your back, looking up)
    const lying = !T || T.phase === 'lying' || T.phase === 'ground';
    cam.position.set(c[0], c[1] + (lying ? 0.15 : 0.5), c[2]);
    cam.rotation.set(lying ? 1.1 : -0.3 + t * 5, this.yaw, lying ? 0.2 : Math.sin(t * 4) * 0.5, 'YXZ');
    cam.updateMatrixWorld();
    if (!T) {
      this.thrownMe = null;
      if (!this.downed) this.say('You get up', 1.2);
    }
  }

  /** Flying a helicopter: the sound from the chase camera (the helicopters, the fire, what happens: audio/sound.js). */
  flightSound(sim) {
    if (!this.sound.running) return;
    const w = sim.world;
    const cam = this.view.camera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    this.sound.update({
      listener: { pos: [cam.position.x, cam.position.y, cam.position.z], forward: [fwd.x, fwd.y, fwd.z], up: [up.x, up.y, up.z] },
      flying: true,
      world: w, // the space around the camera: reverb, echoes, walls between (audio/roomReverb.js)
      fireSources: sim.fireAudio?.sources,
      fireVersion: sim.fireAudio?.version,
      wind: { speed: sim.weather?.windSpeed ?? 0 },
      rain: sim.weather?.rain ?? 0,
      events: w.events,
      helis: (w.helis ?? []).map((s) => s.ai).filter(Boolean),
      // the boats: motor, hull, oars, sail from each one's state (audio/boatSound.js)
      boats: (w.floats ?? []).filter((f) => f.row),
      // the cars: engine, tyres, wind from each one's state (audio/carSound.js)
      cars: w.cars ?? [],
      smithies: w.smithies ?? [], // the quench's sizzle, the bellows' whoosh (audio/smithSound.js)
      effort: 0,
      heat: 0,
      airFraction: 1,
    });
  }

  hurt(amount) {
    if (this.downed) return;
    // (the shield bubble round you takes it first: ai/bookMagic.js, on your playerMage)
    const sim = this.hooks.getSim?.();
    if (sim?.playerMage?.shield && sim.world) amount = shieldAbsorb(sim.magicHost ? sim.magicHost() : { world: sim.world, playerMage: () => sim.playerMage }, sim.playerMage, amount);
    if (!(amount > 0)) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.downed = true;
      this.spraying = false;
      if (this.el.down) this.el.down.hidden = false;
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  /**
   * What the fire does to you this frame: hot gas and radiant heat through the
   * turnout gear, flames that set the gear alight, things falling on your head,
   * running out of air, breathing smoke through a broken mask.
   */
  body(dt, sim, cam, eye) {
    const w = sim.world;
    const pts = [
      [this.pos.x, this.pos.y + 0.25, this.pos.z],
      [this.pos.x, this.pos.y + eye * 0.6, this.pos.z],
      [cam.position.x, cam.position.y, cam.position.z],
    ];
    let gas = w.ambient;
    let flame = 0;
    let rad = 0;
    let smokeC = 0;
    let wet = false;
    for (const p of pts) {
      const a = sim.airCellAt(...p);
      if (a < 0) continue;
      gas = Math.max(gas, w.airT[a]);
      flame = Math.max(flame, w.flame[a]);
      rad = Math.max(rad, w.radField[a]);
      smokeC = Math.max(smokeC, w.smoke[a] / w.ah ** 3);
      const i = w.voxelAt(p[0], p[1] - w.h, p[2]);
      if (i >= 0 && w.waterIn[i] > 0) wet = true;
    }
    // turnout gear: comfortable to ~100 °C gas and ~5 kW/m², harm grows fast above
    let dmg = Math.max(0, (gas - 110) / 45) + Math.max(0, (rad - 6000) / 2500);
    // flames on you: the gear catches fire
    if (flame > 0.35 && this.onFire <= 0 && Math.random() < dt * 2 * flame) {
      this.onFire = 25;
      this.say('YOUR GEAR IS ON FIRE – crawl (C) to roll it out, or get water on you');
    }
    if (this.onFire > 0) {
      dmg += 6;
      // rolling on the floor smothers it, water puts it out
      this.onFire -= dt * (this.crawl && this.moving ? 6 : 1);
      if (wet || this.selfDouse) this.onFire -= dt * 15;
      if (this.onFire <= 0) {
        this.onFire = 0;
        this.say('Fire on your gear is out');
      }
      // flames around you, visible in the scene too
      for (let k = 0; k < 4; k++) this.view.flames.spawn(this.pos.x + (Math.random() - 0.5) * 0.5, this.pos.y + Math.random() * (eye + 0.2), this.pos.z + (Math.random() - 0.5) * 0.5, 0, 1, 0, 0.3, 0.25, 0, 0.8);
    }
    // the visor: polycarbonate softens and crazes in high heat
    const headA = sim.airCellAt(...pts[2]);
    const headT = headA >= 0 ? w.airT[headA] : w.ambient;
    const visorHeat = Math.max(0, (headT - 170) / 700) + Math.max(0, (rad - 14000) / 90000) + (this.onFire > 0 ? 0.03 : 0);
    const sealed = this.sealed !== false;
    if (visorHeat > 0 && sealed) this.damageMask(visorHeat * dt);
    // falling things: tiles, debris, fragments near your head
    const head = pts[2];
    for (const d of w.debris) {
      if (d.flake) continue;
      const dx = d.p[0] - head[0];
      const dy = d.p[1] - head[1];
      const dz = d.p[2] - head[2];
      if (dx * dx + dy * dy + dz * dz < 0.16 && !this.hits.has(d)) {
        this.hits.add(d);
        const m = MATERIALS[d.mat].density * d.dens * w.h ** 3;
        const v = Math.hypot(...d.v);
        const e = Math.min(1, 0.5 * m * v * v / 60);
        this.hurt(5 + 35 * e + (sealed ? 0 : 10));
        if (sealed) this.damageMask(0.1 + 0.6 * e, 0.5 + dx, 0.45 - dy);
        this.say('Hit by flying debris!');
      }
    }
    const above = w.voxelAt(head[0], head[1] + w.h * 0.6, head[2]);
    if (above >= 0 && w.mat[above] && w.flags[above] & F_FALLING && !this.hits.has(above) && w.time - this.lastHit > 1) {
      this.hits.add(above);
      this.lastHit = w.time;
      this.hurt(8);
      this.damageMask(0.15, 0.5, 0.25);
      this.say(`A falling ${MATERIALS[w.mat[above]].label.toLowerCase()} hits your helmet!`);
    }
    if (sealed) {
      // no air, or smoke through a broken mask (CO, irritants)
      if (this.air <= 0) dmg += 8;
      if (this.maskBurst) dmg += Math.min(10, smokeC * 4000);
    } else {
      // the mask off: you breathe what is round you: smoke (CO, irritants), too little
      // oxygen, hot gas that burns the airway (above ~60 °C), and your face takes the heat
      const hc = sim.airCellAt(...pts[2]);
      const o2 = hc >= 0 ? (w.o2[hc] / 0.232) * 20.9 : 20.9;
      dmg += Math.min(14, smokeC * 6000) + Math.max(0, (16 - o2) * 1.5) + Math.max(0, (gas - 60) / 25) + Math.max(0, (rad - 3000) / 4000);
    }
    // tear gas (sim/gas.js): with the mask off (or broken) your eyes stream and you cough; it
    // wears off in a couple of minutes in clean air
    const cs = w.gas ? gasAt(sim, pts[2]) : 0;
    const breathing = sealed && !this.maskBurst ? 0 : cs;
    this.gasDose = (this.gasDose ?? 0) * Math.exp(-dt / 120) + (breathing * dt) / 60;
    this.tears = Math.min(1, Math.max(0, (this.gasDose - 1) / 8));
    if (this.tears > 0.05 && (this.coughAt ?? 0) < w.time) {
      this.coughAt = w.time + 1.8 + Math.random() * 2;
      this.sound.cough?.();
      emitSound(w, { pos: pts[2], loudness_dB: 62, kind: 'cough', source: 'player' });
    }
    if (dmg > 0) this.hurt(dmg * dt);
    // a little recovery in clean, cool air
    else if (this.health < 100 && this.onFire <= 0) this.health = Math.min(100, this.health + dt * 0.5);
    return { gas, rad, flame, smokeC };
  }

  /** How you face p from your head (1 in front .. DULL.flash.behind behind). */
  facingK(p, head) {
    const v = [p[0] - head[0], p[2] - head[2]];
    const L = Math.hypot(v[0], v[1]) || 1;
    const c = (-Math.sin(this.yaw) * v[0] - Math.cos(this.yaw) * v[1]) / L;
    return c > 0.5 ? 1 : c > -0.2 ? DULL.flash.side : DULL.flash.behind;
  }
  /** A bang of dB (at 1 m) d m off: deafened, dizzy close (your ear protection, if the kit has it, takes 25 dB). */
  bangOnMe(dB, d) {
    const st = (this.dulled ??= dulledState());
    const r = bangOn(st, earDb(dB, d) - (this.gear?.()?.kit?.earPro ? 25 : 0));
    if (r.dizzy > 1) this.say('Your head spins – the ground sways', 2.5);
    else if (r.deaf > 4) this.say('Your ears ring – everything sounds far away', 2.5);
  }
  /**
   * Each frame: your dulled senses (the dust where your head is, looked at four times a second: grit,
   * a cough the guards hear), worn off; what they do: the view's sway and wander while dizzy, the
   * screen (render/post.js senses: white, the dust's haze, double sight), the sound muffled and ringing.
   */
  stepSenses(dt, sim, head) {
    const w = sim?.world;
    if (!w) return null;
    const st = (this.dulled ??= dulledState());
    if ((this.dustT = (this.dustT ?? 0) - dt) <= 0) {
      this.dustT = 0.25;
      const k = dustAt(w, head, sim.weather?.windSpeed ?? 0);
      if (k > 0.02 || st.eyes > 0) dustOn(st, k, 0.25, !!this.maskOn);
      else st.dust = 0;
      if (st.dust > DULL.dust.cough && !this.maskOn && (this.coughAt ?? 0) <= (w.time ?? 0)) {
        this.coughAt = (w.time ?? 0) + 1.5 + Math.random() * 1.5;
        st.cough = 0.6;
        emitSound(w, { pos: head.slice(), loudness_dB: 62, kind: 'cough', source: sim.ai?.player ?? null });
        this.say('*cough* – dust in your eyes and throat', 1.2);
      }
    }
    stepDulledState(st, dt);
    this.view.playerSenses = { blind: st.blindNow ?? 0, dust: Math.max(st.dust ?? 0, st.eyes ?? 0), dizzy: st.dizzyNow ?? 0 };
    // dizzy: your aim wanders (the view drifts, unevenly)
    if (st.sway > 0) {
      const t = w.time ?? 0;
      this.yaw += st.sway * 0.5 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1) * dt;
      this.pitch += st.sway * 0.3 * Math.sin(t * 1.3 + 2) * dt;
    }
    return st;
  }

  /** Visor overlay: cracks, glare of bright lights, smoke lit up by the helmet lamp. */
  drawVisor(sim, cam, smokeSigma) {
    const c = this.el.canvas;
    if (!c) return;
    const W = (c.width = c.clientWidth);
    const H = (c.height = c.clientHeight);
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    // blinded by a flashbang: white, fading
    // (and a blindness that lingers after it: sim/senses.js, white fading to a grey veil)
    const bl = this.dulled?.blindNow ?? 0;
    if (this.flashK > 0.01 || bl > 0.01) {
      g.fillStyle = `rgba(255,255,250,${Math.min(1, Math.max(this.flashK ?? 0, bl * 0.85))})`;
      g.fillRect(0, 0, W, H);
    }
    // dust in your eyes: a brown haze, thicker at the edges (sim/senses.js)
    const du = Math.max(this.dulled?.dust ?? 0, this.dulled?.eyes ?? 0);
    if (du > 0.02) {
      const gr = g.createRadialGradient(W / 2, H / 2, W * 0.1, W / 2, H / 2, W * 0.7);
      gr.addColorStop(0, `rgba(176,146,104,${0.35 * du})`);
      gr.addColorStop(1, `rgba(140,112,76,${0.75 * du})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    // the helmet lamp lights up the smoke right in front of you ("white wall")
    if (this.lampOn && smokeSigma > 0.05) {
      const k = Math.min(0.75, 1 - Math.exp(-smokeSigma * 1.5));
      const gr = g.createRadialGradient(W * 0.53, H * 0.45, 0, W * 0.53, H * 0.45, W * 0.6);
      gr.addColorStop(0, `rgba(235,228,210,${k})`);
      gr.addColorStop(1, `rgba(200,195,180,${k * 0.4})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    // glare from bright sources: the fire, the sun when outside, plus a ghost
    // reflection on the curved visor
    const sources = [];
    const fl = this.view.fireLight;
    if (sim.stats.hrr > 2000) sources.push({ p: fl.position.clone(), i: Math.min(1.2, Math.sqrt(sim.stats.hrr / 1e5)), color: [255, 170, 80] });
    const sunDir = this.view.sun.position.clone().sub(this.view.sun.target.position).normalize();
    const w = sim.world;
    const ci = Math.floor(cam.position.x / w.h) + w.nx * Math.floor(cam.position.z / w.h);
    const outside = cam.position.x < 0 || cam.position.z < 0 || cam.position.x > w.size[0] || cam.position.z > w.size[2] || w.colTop[ci] * w.h < cam.position.y;
    if (outside && this.view.sun.intensity > 0.5) sources.push({ p: cam.position.clone().add(sunDir.multiplyScalar(100)), i: 1, color: [255, 245, 225] });
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    for (const s of sources) {
      const to = s.p.clone().sub(cam.position);
      const dist = to.length();
      const facing = to.normalize().dot(fwd);
      if (facing < 0.2) continue;
      const ndc = s.p.clone().project(cam);
      const x = (ndc.x * 0.5 + 0.5) * W;
      const y = (-ndc.y * 0.5 + 0.5) * H;
      const strength = s.i * Math.min(1, 4 / Math.max(1, dist)) * (facing - 0.2) * Math.exp(-smokeSigma * Math.min(dist, 10) * 0.5);
      if (strength < 0.02) continue;
      const [r, gg, b] = s.color;
      const blob = (bx, by, rad, a) => {
        const gr = g.createRadialGradient(bx, by, 0, bx, by, rad);
        gr.addColorStop(0, `rgba(${r},${gg},${b},${a})`);
        gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
        g.fillStyle = gr;
        g.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
      };
      blob(x, y, W * 0.25 * strength + 30, 0.45 * strength);
      // ghost reflected through the visor centre, and a soft sheen across it
      blob(W - x * 0.9, H - y * 0.9, W * 0.06 + 10, 0.25 * strength);
      g.fillStyle = `rgba(${r},${gg},${b},${0.07 * strength})`;
      g.fillRect(0, 0, W, H);
    }
    // cracks: dark core with a light edge
    for (const pts of this.cracks) {
      for (const [style, width] of [['rgba(255,255,255,0.55)', 2.2], ['rgba(20,20,20,0.75)', 1]]) {
        g.strokeStyle = style;
        g.lineWidth = width;
        g.beginPath();
        pts.forEach(([px, py], k) => (k ? g.lineTo(px * W, py * H) : g.moveTo(px * W, py * H)));
        g.stroke();
      }
    }
    if (this.maskBurst) {
      g.fillStyle = 'rgba(60,60,60,0.25)';
      g.fillRect(0, 0, W, H);
    }
  }

  /** Click on the start card: lock the pointer and start the sound (needs a user gesture). */
  resume() {
    // (needs a click: from a deep link the browser refuses until you click, which is fine)
    const lock = this.view.renderer.domElement.requestPointerLock();
    lock?.catch?.(() => {});
    this.sound.start();
    // the fire's sound comes from the simulation's burning regions (sim/fireAudio.js)
    const sim = this.hooks.getSim?.();
    if (sim && !sim.fireAudio) sim.fireAudio = new FireAudio();
  }

  pause() {
    // (talking with an agent: the dialogue box has the pointer, not the menu: story/dialogueBox.js)
    if (this.talking) return this.keys.clear();
    if (this.menu) this.menu.open('pause');
    else this.el.start.hidden = false;
    this.padEngaged = false;
    this.spraying = false;
    this.keys.clear();
  }

  exit() {
    if (!this.active) return;
    this.orphan?.dispose();
    this.orphan = null;
    if (this.flight) {
      this.flight.dispose();
      this.flight = null;
      this.view.camera.up.set(0, 1, 0);
    }
    this.active = false;
    this.weaponHud?.show(false);
    const s0 = this.hooks.getSim();
    if (s0?.ai) s0.ai.player = null;
    if (s0) s0.fireAudio = null;
    this.spraying = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.sound.stop();
    this.setThermal(false);
    const v = this.view;
    v.camera.remove(this.lamp);
    v.camera.remove(this.lamp.target);
    v.camera.remove(this.flashLamp);
    v.camera.remove(this.flashLamp.target);
    const sw = this.hooks.getSim()?.world;
    if (sw) sw.playerBeam = null;
    v.camera.fov = this.savedFov ?? 50;
    if (this.gun) this.gun.visible = false;
    if (this.el.eyes) this.el.eyes.style.opacity = '0';
    v.camera.updateProjectionMatrix();
    v.controls.enabled = true;
    this.el.mask.hidden = true;
    this.el.start.hidden = true;
    this.setUnderwater(0);
    const sim = this.hooks.getSim();
    if (sim) sim.spray = null;
  }

  toggleCrawl() {
    if (this.crawl && this.blocked(this.pos.x, this.pos.z, this.pos.y, EYE_STAND)) return; // no room to stand
    // down on the ground only with what allows it (ai/weapons.js)
    if (!this.crawl && !allows(this.handling(), 'crawl')) {
      this.say(`${whyNot(this.handling(), 'crawl')}: switch tool to crawl`, 1.5);
      return;
    }
    this.crawl = !this.crawl;
  }

  /**
   * The handling of what is in your hands (ai/weapons.js HANDLING): the rifle as the soldiers carry
   * it, the fire torch held out in one hand, else nothing that changes how you move.
   */
  /** You as the flashlight rules see you (ai/flashlight.js): what is in your hands; a torch on the belt. */
  lightGear() {
    return { handling: this.handling(), weaponLight: { rifle: true }, flashlight: true };
  }

  /** N: the flashlight on or off (the rifle's own light, or the hand torch from the belt if a hand is free). */
  toggleFlashlight() {
    const s = lightSource(this.lightGear());
    if (!this.flashOn && !s.src) {
      this.say(s.why || 'No light to use', 3);
      return;
    }
    this.flashOn = !this.flashOn;
    if (this.flashOn && s.src === 'hand' && !this.torchOut) {
      this.torchDraw = TORCH_T.draw; // the torch from the belt first
      this.say('The torch from your belt', 1.5);
    }
  }

  /**
   * The flashlight each frame: from where it is (the rifle's muzzle, low right; the torch in your
   * left hand), along where you look. Swapping to something two-handed (the hose, the bow, the
   * extinguisher) puts the torch away: no light. Published for the AIs (world.playerBeam): it lights
   * what you look at, and gives you away in the dark.
   */
  stepFlashlight(dt, sim) {
    const s = lightSource(this.lightGear());
    if (this.flashOn && !s.src) {
      this.flashOn = false;
      this.say(s.why, 3);
    }
    if (s.src !== 'hand' && this.torchOut) this.torchOut = false;
    if (this.torchDraw > 0) {
      this.torchDraw -= dt;
      if (this.torchDraw <= 0) this.torchOut = true;
    }
    const lit = this.flashOn && !this.downed && (s.src === 'weapon' || (s.src === 'hand' && this.torchOut));
    this.flashLamp.intensity = lit ? 9 : 0;
    if (lit) {
      if (s.src === 'weapon') this.flashLamp.position.set(0.14, -0.16, -0.35);
      else this.flashLamp.position.set(-0.26, -0.22, -0.32);
      this.flashLamp.target.position.set(this.flashLamp.position.x * 0.2, this.flashLamp.position.y * 0.2, -6);
    }
    const w = sim.world;
    if (lit) {
      const cam = this.view.camera;
      const cp = Math.cos(this.pitch);
      const dir = [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
      const ep = this.eyeP ?? cam.position; // (from you, whichever view)
      w.playerBeam = { from: [ep.x, ep.y - 0.15, ep.z], dir, range: BEAM.range, cone: BEAM.cone, owner: 'player', src: s.src };
    } else w.playerBeam = null;
    this.flashLit = lit;
    return lit;
  }

  /**
   * Z / X held: lean out left / right round a corner (as far as there is room: not into a wall);
   * low (C) behind a low wall, Z and X together: rise just enough to look over it (ai/peek.js).
   * Your head goes with it, so the enemy may see it.
   */
  stepLean(dt, locked, eye) {
    const L = locked && this.keys.has('KeyZ'), Rk = locked && this.keys.has('KeyX');
    const both = L && Rk;
    let side = both ? 0 : (Rk ? 1 : 0) - (L ? 1 : 0);
    let rise = 0;
    if (both) {
      const o = peekOptions((x, y, z) => this.solidAt(x, y, z), [this.pos.x, this.pos.y, this.pos.z], [this.pos.x - Math.sin(this.yaw), this.pos.y, this.pos.z - Math.cos(this.yaw)]);
      rise = Math.max(0, (o.over ? o.over.rise : this.crawl ? 1.3 : eye) - eye);
    }
    // (a shard held out as a mirror: at arm's length, low, past the corner; your head stays in
    // cover, a hand's breadth out: what you see round it is in the shard, render/shardMirror.js)
    const shard = !!this.mirrorShard && !both && !!side;
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const room = (want, y, ahead = 0) => {
      for (let d = 0.1; d <= Math.abs(want) + 1e-6; d += 0.1)
        if (this.solidAt(this.pos.x + rx * d * side - Math.sin(this.yaw) * ahead, this.pos.y + y, this.pos.z + rz * d * side - Math.cos(this.yaw) * ahead)) return side * Math.max(0, d - 0.15);
      return want;
    };
    const k = this.crawl ? 0.6 : 1;
    const out = side ? room((shard ? 0.1 : 0.42) * side * k, eye) : 0;
    const hand = shard ? room(SHARD_HOLD.out * side * k, eye - SHARD_HOLD.down, SHARD_HOLD.ahead) : 0;
    this.leanK += (out - this.leanK) * Math.min(1, dt * 9);
    this.riseK += (rise - this.riseK) * Math.min(1, dt * 7);
    this.shardK = (this.shardK ?? 0) + (hand - (this.shardK ?? 0)) * Math.min(1, dt * 7);
    return { out: this.leanK, rise: this.riseK, shard: this.shardK };
  }

  handling() {
    return { rifle: 'rifle', torch: 'handTorch', fists: 'unarmed' }[this.tool] ?? 'none';
  }

  setThermal(on) {
    this.thermal = on;
    this.hooks.onThermal(on);
    if (this.el.tic) this.el.tic.hidden = !on;
  }

  solidAt(x, y, z) {
    const w = this.hooks.getSim().world;
    return this.voxelSolidAt(x, y, z) || (!!w.walkBodies?.length && bodySolidAt(w, x, y, z));
  }
  voxelSolidAt(x, y, z) {
    const w = this.hooks.getSim().world;
    const i = w.voxelAt(x, y, z);
    // water (and other free liquids) is no floor: you wade through it, or swim; frozen over,
    // its ice is (where there is enough of it to stand on: it may still give, see update)
    if (i < 0 || w.mat[i] === 0) return !!w.ice && w.ice.seaBears(w, x, y, z, 40);
    if (MATERIALS[w.mat[i]].fluidity >= 0.95) return !!w.ice && w.ice.bearsAt(w, i, 40);
    // leaves and twigs you push aside (sim/undergrowth.js); a bough stops you
    if (passable(w, i)) return false;
    return true;
  }

  /**
   * Your gear (ai/loadout.js, ai/swim.js): the scene's loadout for you (this.kit, else its playerKit), else the
   * firefighter's own (playerGear: the rifle and its magazines, helmet, radio, grenades; the
   * breathing set about neutral in the water). What it weighs decides how you swim, as for the
   * soldiers: light you swim; heavy you struggle (your wind goes fast, then you go under); too
   * heavy you sink. K in deep water ditches the heaviest of it.
   */
  gear() {
    // (the scene's or the place's playerKit, main.js hooks.playerKit: FEAT-225, a sidearm with its magazines and the rest)
    const kit = this.kit ?? this.hooks.playerKit?.() ?? null;
    if (!this.gearState || this.gearState.src !== kit) this.gearState = Object.assign(playerGear(kit), { src: kit });
    return this.gearState;
  }
  /**
   * J: the diving kit in your pack (the scene's loadout for you: ai/dive.js) out and on, as a
   * soldier gears up at the edge: it takes its time (done in step: gearUpAt). Fins swim you faster
   * under water; a rebreather or scuba set gives you air there instead of your cylinder.
   */
  gearUp() {
    const G = this.gear();
    if (this.gearUpAt) return;
    if (!packedDiveKit(G)) return this.say(G.kit.diveWorn && G.kit.breather !== 'none' ? 'Your diving kit is on' : 'No diving kit in your pack', 2);
    const T = gearUpTime(G);
    this.gearUpAt = (this.hooks.getSim()?.world.time ?? 0) + T;
    this.say(`Gearing up: ${diveKitName(G.kit)} out of your pack (${Math.round(T)} s)`, 3);
  }
  /** Ditch the heaviest of your kit (in deep water, to stay up). */
  ditch() {
    const g = this.gear();
    const what = ditchGear(g);
    if (!what) return this.say('Nothing more to ditch', 2);
    if (g.kit.primary === 'none' && this.tool === 'rifle') this.tool = 'hose';
    const S = swimAbility(g.loadKg, g.fitness);
    this.say(`You ditch your ${what} (${g.loadKg.toFixed(1)} kg left: ${S.cls === 'swims' ? 'you can swim' : S.cls === 'struggles' ? 'still a struggle' : 'still too heavy'})`, 3);
  }

  isWater(x, y, z) {
    const w = this.hooks.getSim().world;
    const i = w.voxelAt(x, y, z);
    return (i >= 0 && w.mat[i] !== 0 && MATERIALS[w.mat[i]].fluidity >= 0.95) || this.inSea(x, y, z);
  }

  /** In the open sea (not a voxel: the sea round an island or a ship, with its waves)? */
  inSea(x, y, z) {
    const w = this.hooks.getSim().world;
    const s = w.sea;
    if (!s || w.vacuum) return false;
    const [x0, z0, x1, z1] = s.box;
    if (x > x0 && x < x1 && z > z0 && z < z1) return false; // inside the hull
    if (w.dryAt?.(x, y, z)) return false; // inside a submarine's pressure hull, however deep she is (src/vehicles/sub/world.js)
    if (y >= this.seaSurface(x, z)) return false;
    const i = w.voxelAt(x, y, z);
    if (w.ice?.seaBears(w, x, y, z, 40)) return false; // (in the ice, not the sea)
    return !(i >= 0 && w.mat[i] !== 0);
  }

  /** The sea surface at (x, z): the still level and the waves on it. */
  seaSurface(x, z) {
    const w = this.hooks.getSim().world;
    return w.sea.level + (this.view?.ocean?.heightAt?.(x, z) ?? 0);
  }

  /** Water standing over the floor at (x, z): depth, its surface, and whether there is air above it. */
  waterAt(x, z, floor) {
    const w = this.hooks.getSim().world;
    const h = w.h;
    let y = floor + h * 0.5;
    while (y < w.size[1] && this.isWater(x, y, z)) y += h;
    let surface = Math.floor((y - h * 0.5) / h) * h;
    const top = surface; // (the top of the water over the floor: under a roof, the roof's underside)
    // the open sea: its surface is the waves', not a voxel's top
    const sea = this.inSea(x, floor + h * 0.5, z);
    if (sea) surface = this.seaSurface(x, z);
    const depth = Math.max(0, surface - floor);
    // (under ice there is no air: what you came through is the hole)
    const air = y < w.size[1] && !this.solidAt(x, y, z) && !this.solidAt(x, y + h, z) && !((w.ice?.at(w, x, z)?.thick ?? 0) > 0.02);
    // (roof: the sea's water full to a roof of rock over it: a flooded cave, a cenote's passage; its underside)
    return { depth, surface, air, roof: !air && sea && !w.sea?.ship && top < surface - 0.3 ? top : null };
  }

  /**
   * Parkour, as the soldiers do it (ai/parkour.js, the same thresholds): what is ahead within
   * 1.4 m where you look: a low wall you vault (Shift held: a speed vault), a ledge you can reach
   * you climb onto (a mantle up to 1.5 m walking, a jump climb up to 2.3 m), a drop you jump
   * down (rolling when it is deep). Hurt (health under 45) you cannot climb.
   */
  parkour() {
    const dir = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    if (this.ropeStart(null)) return true; // a rope's top right here
    // at a run: the wall moves (ai/wallMoves.js), where a wall and the ground ahead give one
    if ((this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.wallStart(dir)) return true;
    const geo = probe((x, y, z) => this.solidAt(x, y, z), [this.pos.x, this.pos.y, this.pos.z], dir, { range: 1.4 });
    if (!geo) return false;
    // a drop too deep to jump: a rope rigged at the edge, down it (as the soldiers rappel)
    if (geo.type === 'down' && geo.h > 3.3 && this.ropeStart(dir)) return true;
    const hurry = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const ab = ability({ health: this.health, handling: this.handling() });
    const kind = moveFor(geo, ab, hurry ? 'run' : 'walk');
    if (!kind) {
      if (geo.type === 'wall' || geo.type === 'up') this.say(geo.type === 'wall' || geo.h > 2.3 ? 'Too high to climb' : ab.wounded ? 'Too hurt to climb that' : 'Cannot get over that', 1.5);
      else if (geo.type === 'down') this.say('Too deep to jump down', 1.5);
      return false;
    }
    // wire along its top (sim/wire.js): you get over, snagged and cut, slowly
    const w = this.hooks.getSim()?.world;
    const wire = w && wireAcross(w, [this.pos.x, 0, this.pos.z], [this.pos.x + dir[0] * 1.6, 0, this.pos.z + dir[1] * 1.6]);
    this.trav = { kind, t: 0, dur: durFor(kind, ab) * (wire ? 2.2 : 1), geo: geoFor(kind, geo), from: [this.pos.x, this.pos.y, this.pos.z], dir };
    if (wire) {
      for (let k = 0; k < (wire.kind === 'razor' ? 3 : 2); k++) (w.playerHits ??= []).push({ zone: k ? 'legs' : 'arms', time: w.time, from: [this.pos.x, this.pos.y + 1, this.pos.z], weapon: 'wire' });
      this.say(wire.kind === 'razor' ? 'Razor wire: it cuts you to pieces as you drag yourself over' : 'Barbed wire: it snags and tears you as you get over', 2.5);
    }
    return true;
  }
  /**
   * The parkour wall moves (ai/wallMoves.js; PLAN3 FB), Space at a run (Shift): a wall beside you: a
   * wall run along it (over a gap ahead, or just along it); a gap with a wall's edge beyond: the cat
   * leap; a ledge too high to climb with a wall beside it: the tic-tac; a wall too high to climb (or
   * any wall with S held): the wall flip. Whether it works: your speed, the wall's grip (its
   * material, wet), what you have learnt; when it does not you fall as a body.
   */
  wallStart(dir) {
    const sim = this.hooks.getSim?.(), w = sim?.world;
    if (!w || this.health < 45) return false;
    const me = { p: [this.pos.x, this.pos.y, this.pos.z], health: this.health, handling: this.handling(), skill: this.me?.skill ?? 'regular', skills: this.me?.skills, name: 'you' };
    const solid = (x, y, z) => this.solidAt(x, y, z);
    const env = { mu: (x, y, z) => wallGrip(sim, x, y, z) };
    const speed = 5;
    let P = this.keys.has('KeyS') ? null : planWall(solid, me, me.p, dir, speed, env, { free: true });
    if (!P) {
      const F = planWall(solid, me, me.p, dir, speed, env, { want: 'wallFlip' });
      if (F && (this.keys.has('KeyS') || F.geo.h > 2.3)) P = F;
    }
    if (!P) return false;
    const W = startWall(me, P, dir, w.time, Math.random);
    this.trav = { wall: true, kind: P.kind, me, W, yaw0: this.yaw, t: 0, dur: P.dur };
    this.say(`${WALL[P.kind].label}${P.odds < 0.5 ? ` – ${P.why || 'a long shot'}` : ''}`, 1.2);
    return true;
  }
  /**
   * Onto a rope (ai/rope.js, as the soldiers go): the top of a fast rope, a rappel rope at an edge or
   * a zipline's high end within reach, or (dir: towards a drop too deep to jump) your own rope tied
   * off at the edge. A stand-in rider in world.ropeRiders is stepped with the soldiers; you go where
   * it goes (step) until it is off the rope. Hit on the rope (world.playerHits), you let go.
   */
  ropeStart(dir) {
    const sim = this.hooks.getSim?.();
    if (!sim || this.ropeRider || this.health < 30) return false;
    const R = { p: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw + Math.PI, player: true, health: this.health, handling: this.handling() };
    const rope = dir ? null : nearRope(sim, R.p);
    const ok = rope ? startRope(sim, R, rope) : dir ? rappelFrom(sim, R, dir) : false;
    if (!ok) return false;
    (sim.world.ropeRiders ??= []).push(R);
    this.ropeRider = R;
    this.ropeHits = sim.world.playerHits?.length ?? 0;
    this.say(R.rope.kind === 'zipline' ? 'On the cable' : R.rope.kind === 'fastrope' ? 'Fast-roping down' : 'Rappelling down the wall', 2);
    return true;
  }
  /**
   * A combat roll (ai/evade.js, as the soldiers roll): sideways out of a line of fire, forward,
   * or a dive to the ground (then you lie flat: C or Ctrl to get up). Not crawling, swimming or hurt.
   */
  roll(kind) {
    if (this.swimming || this.crawl || this.trav || this.downed || this.flight || this.health < 45) return false;
    // what is in your hands may rule the roll out (ai/weapons.js): a crouched side step that way instead, or nothing
    const want = kind;
    kind = evadeKind(this.handling(), kind);
    if (!kind) {
      this.say(whyNot(this.handling(), want), 1.5);
      return false;
    }
    const fwd = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const left = [-Math.cos(this.yaw), Math.sin(this.yaw)];
    this.trav = { kind, t: 0, dur: ROLLS[kind].dur, from: [this.pos.x, this.pos.y, this.pos.z], fwd, left, roll: true };
    return true;
  }
  /** Height of the floor under (x, z), searching down from `from`. */
  floorAt(x, z, from) {
    const w = this.hooks.getSim().world;
    const h = w.h;
    // (sim/ground.js as a man stands, as the soldiers' (ai/enemies.js floorAt): the voxels' floor, or a
    // walk body's (a railway car's, a station's stairs: sim/walkBodies.js) where it is higher; ice that
    // bears you; not the leaves, twigs and tall grass you push through)
    PLAYER_FLOOR.from = from - h * 0.25;
    const g = groundAt(w, x, z, PLAYER_FLOOR);
    if (g) return g.y;
    return Math.max(w.walkBodies?.length ? bodyFloorAt(w, x, z, from) : -Infinity, h);
  }

  /** Your velocity on the ground (m/s, [vx, vz]) since the last frame: your body's push on the others (sim/bodies.js). */
  bodyVel(dt) {
    const p = (this.bodyPrev ??= [this.pos.x, this.pos.z]);
    const v = dt > 1e-4 ? [(this.pos.x - p[0]) / dt, (this.pos.z - p[1]) / dt] : [0, 0];
    p[0] = this.pos.x;
    p[1] = this.pos.z;
    return Math.hypot(v[0], v[1]) < 12 ? v : [0, 0];
  }

  /** Is a body standing at (x, z) on floor y (eye height `eye`) intersecting anything? */
  blocked(x, z, y, eye) {
    const w = this.hooks.getSim().world;
    // (the world's edge holds, unless another area of the world lies past it: then on into it, main.js areaBeyond)
    if ((x < RADIUS || z < RADIUS || x > w.size[0] - RADIUS || z > w.size[2] - RADIUS) && !w.beyond?.(x + Math.sign(x - w.size[0] / 2) * RADIUS, z + Math.sign(z - w.size[2] / 2) * RADIUS)) return true;
    const top = y + eye + 0.12;
    for (let hy = y + 0.45; hy <= top; hy += w.h * 0.5)
      for (const [dx, dz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]]) if (this.solidAt(x + dx, hy, z + dz)) return true;
    return false;
  }

  update(dt) {
    if (!this.active) return;
    this.warmOperator(); // (your figure's and hands' program, from the start: warmOperator)
    this.updateWalk(dt);
    // (the rig objects' animations on: player/rigOperate.js; nothing when none plays)
    const rw = this.hooks.getSim?.()?.world;
    if (rw?.rigObjects?.length) stepRigObjects(rw, dt);
    this.stepFollowCam(dt);
  }
  /**
   * The follow cam (cinema/followCam.js) after the walk's own step: the view put where it rides, the
   * world slowed (main.js takes focusWorld), back to your eyes when it has landed. A sniper's round
   * the world asked to be followed (sim/simulation.js w.camWanted, Shift+F7) is taken up here.
   */
  stepFollowCam(dt) {
    const w = this.hooks.getSim()?.world;
    if (!w) return;
    if (w.camWanted && !this.follow) {
      const f = followables(w).find((x) => x.key === 'r' + w.camWanted);
      w.camWanted = null;
      if (f) this.follow = startFollow(f);
    }
    if (!this.follow) {
      if (this.scope?.shown === 'cam') this.scope.hide();
      return;
    }
    const c = stepFollow(this.follow, Math.min(dt, 0.1));
    // (× hyper-focus's own slowing, written afresh each step by updateWalk when it is about)
    this.focusWorld = (this.focus ? this.focusWorld ?? 1 : 1) * c.timeScale;
    if (c.pos && c.look) {
      const cam = this.view.camera;
      cam.position.set(c.pos[0], c.pos[1], c.pos[2]);
      cam.lookAt(c.look[0], c.look[1], c.look[2]);
      if (Math.abs(cam.fov - (this.baseFov ?? 72)) > 0.01) {
        cam.fov = this.baseFov ?? 72;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
      if (this.gun) this.gun.visible = false;
      (this.scope ??= new ScopeView(this.el.mask)).draw({ kind: 'cam', text: c.ended ? '' : `${this.follow.kind === 'bullet' ? 'Bullet cam' : 'Following'} · ×${c.timeScale.toFixed(c.timeScale < 0.1 ? 2 : 1)}` });
    }
    if (c.done) {
      this.follow = null;
      if (!this.focus) this.focusWorld = 1;
      this.scope?.hide();
    }
  }
  /** The follow cam put again on its target after the world stepped (main.js; cinema/followCam.js reframe). */
  reframeFollow() {
    const c = this.follow ? reframe(this.follow) : null;
    if (!c) return;
    const cam = this.view.camera;
    cam.position.set(c.pos[0], c.pos[1], c.pos[2]);
    cam.lookAt(c.look[0], c.look[1], c.look[2]);
    cam.updateMatrixWorld();
  }
  updateWalk(dt) {
    if (!this.active) return;
    // hyper-focus (sim/focus.js): the world slowed (main.js takes focusWorld), you a little less, the echo vision, sound dulled
    if (this.focus) {
      const R = stepFocus(this.focus, dt);
      this.focusWorld = R.world;
      if (R.vision !== this.focusVision) {
        this.focusVision = R.vision;
        this.view.setVision?.(R.vision ?? 'off');
        this.sound.setDull?.(R.dull);
      }
      dt *= R.self;
    }
    const sim = this.hooks.getSim();
    const w = sim.world;
    const v = this.view;
    dt = Math.min(dt, 0.1);
    const locked = this.engaged;
    if (this.orphan) {
      this.orphan.update(dt, new Set());
      if (this.orphan.done) this.orphan = null;
    }
    if (this.flight) {
      this.flight.update(dt, locked ? this.keys : new Set());
      if (sim.ai) sim.ai.player = null;
      if (this.flight instanceof HeliFlight) {
        // at the controls of a helicopter you are in it: the rounds through your side of the
        // cockpit (ai/helicopter.js hit → heliOccupantHit → host.playerHit) hit you now, not
        // once you are out; down, you let go of the controls (player/heliFlight.js pilotDown)
        this.takeHits(w, true);
        if (this.downed) this.flight.pilotDown();
        // and you hear it (and the others): audio/heliSound.js
        this.flightSound(sim);
      } else if (this.flight instanceof CarDrive) {
        // at the wheel: rounds reach you; down, you fall out of it; you hear it (and the others)
        this.takeHits(w);
        if (this.downed) this.flight.tryExit(true);
        this.flightSound(sim);
      } else if (this.flight instanceof BoatRow) {
        // in a boat: you hear it (and the others) from your thwart
        this.takeHits(w);
        if (this.downed) this.flight.tryExit(true);
        this.flightSound(sim);
      }
      return;
    }
    // in a dragon's jaws: you look out past its teeth, and then it swallows
    if (w.playerHeld && !this.downed) {
      this.inJaws(w.playerHeld, sim, dt);
      return;
    }
    if (this.el.jaws) this.el.jaws.style.opacity = '0';
    // thrown by a dragon (ai/dragonAir.js): tumbling through the air until you hit the ground
    if (w.playerThrown && !this.downed) {
      const T = w.playerThrown;
      const cam = this.view.camera;
      cam.position.set(T.p[0], T.p[1] + 0.6, T.p[2]);
      cam.rotation.set(-0.4 + T.t * 4.5, this.yaw + T.t * 1.5, Math.sin(T.t * 3) * 0.6, 'YXZ');
      cam.updateMatrixWorld();
      this.pos.set(T.p[0], T.p[1] - 0.9, T.p[2]);
      if (sim.ai) sim.ai.player = null;
      return;
    }
    // badly hurt in the city (world/life/ambulance.js, FEAT-471): lying where you fell, then on the paramedics'
    // stretcher, till they have treated you at the ambulance; then you get up, patched up (w.playerHealed)
    if (w.playerHealed && !this.downed) {
      this.health = Math.max(this.health, w.playerHealed.health ?? this.health);
      w.playerHealed = null;
      this.say('The paramedics patch you up', 2);
    }
    if (w.playerRescue && !this.downed) {
      const R = w.playerRescue;
      const cam = this.view.camera;
      this.pos.set(R.p[0], R.p[1], R.p[2]);
      // (on your back, looking up past them; a little higher on the stretcher)
      cam.position.set(R.p[0], R.p[1] + 0.25, R.p[2]);
      cam.rotation.set(1.1, R.yaw + Math.PI, 0.15, 'YXZ');
      cam.updateMatrixWorld();
      if (this.rescuePhase !== R.phase) {
        this.rescuePhase = R.phase;
        this.say(R.phase === 'down' ? 'You are badly hurt: you lie still' : R.phase === 'treat' ? 'The paramedics treat you' : 'On the stretcher', 2);
      }
      if (sim.ai) sim.ai.player = null;
      return;
    }
    this.rescuePhase = null;
    // thrown hand-to-hand: a body through the air until you have stopped and got up
    if (this.thrownMe && !this.downed) {
      this.takeHits(w);
      this.thrownStep(sim, dt);
      return;
    }
    // in a train's car: carried with it (player/trainRide.js); at its controls, the lever and the display
    rideBody(this, w);
    if (this.trainCab) cabStep(this, dt, locked ? this.keys : new Set());
    // hints when you stand at a hatch or next to the jet
    {
      const pt = w.portals.find((q) => Math.hypot(q.p[0] - this.pos.x, q.p[2] - this.pos.z) < q.r + 0.8 && Math.abs(q.p[1] - this.pos.y) < 1.5);
      const veh = w.vehicles.find((q) => Math.hypot(q.seat[0] - this.pos.x, q.seat[2] - this.pos.z) < 4.5 && Math.abs(q.base[1] - this.pos.y) < 2);
      let near = pt ? `E: ${pt.label}` : veh ? 'E: climb into the jet' : this.heliNear(w) ? 'E: fly the helicopter' : (w.cars?.length && CarDrive.near(w, [this.pos.x, this.pos.y, this.pos.z])) ? `E: drive the ${CarDrive.near(w, [this.pos.x, this.pos.y, this.pos.z]).label}` : this.trainCab ? null : trainHint(w, [this.pos.x, this.pos.y, this.pos.z]);
      if (!near && w.subs?.length) near = SubHelm.hint(this, w); // (a submarine's helm, her side; her hatches open for you)
      if (near && near !== this.near) this.say(near, 3);
      this.near = near;
    }

    // --- movement
    // (sitting on a chair: your eye lower, no walking till you get up: E)
    const eye = this.crawl ? EYE_CRAWL : this.seated ? EYE_STAND - 0.5 : EYE_STAND;
    let fx = 0;
    let fz = 0;
    if (locked && !this.seated) {
      // (how far: the gamepad's left stick part way walks slower, ui/analog.js)
      fz += keysLevel(this.keys, 'KeyW', 'ArrowUp') - keysLevel(this.keys, 'KeyS', 'ArrowDown');
      fx += keysLevel(this.keys, 'KeyD', 'ArrowRight') - keysLevel(this.keys, 'KeyA', 'ArrowLeft');
    }
    const hurry = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    // wading: water round the legs holds you back; deeper, you swim (slowly, in full gear)
    const wet = this.water?.depth ?? 0;
    // (swimming: your pace from your load, as the soldiers': ai/swim.js; struggling, a crawl)
    const swimK = this.swimAb ? (this.swimAb.cls === 'swims' ? Math.min(1.25, Math.max(0.5, this.swimAb.speed / 0.6)) : this.swimAb.cls === 'struggles' ? 0.45 : 0.15) : 1;
    // (under water with fins on: faster, ai/dive.js)
    const finK = this.dive > 0.2 && this.gearState?.kit?.diveWorn && this.gearState.kit.fins ? 1.45 : 1;
    // (not 'wade': that is sim/wading.js, called further on in this same function)
    const wadeK = wet < 0.15 ? 1 : this.swimming ? 0.4 * swimK * finK :Math.max(0.3, 1 - 0.5 * Math.min(wet, 1.3));
    // deep snow holds you back too (fresh powder more than a trodden trail: sim/snow.js)
    const sn = this.hooks.getSim()?.world.snow;
    let trudge = 1;
    if (sn) {
      const j = sn.cell(this.pos.x, this.pos.z);
      if (j >= 0 && sn.depth[j] > 0.08) trudge = Math.max(0.45, 1 - 0.9 * sn.depth[j] * (1 - Math.min(1, (sn.rho[j] - 150) / 350)));
    }
    // (and what is in your hands: ai/weapons.js gaitK)
    const gait = gaitK(this.handling(), this.crawl ? 'crawl' : hurry && this.aimK < 0.5 ? 'run' : 'walk');
    // (and the undergrowth you push through: sim/undergrowth.js, last frame's)
    const speed = (this.crawl ? 0.5 : hurry && this.aimK < 0.5 ? 2.2 : 1.2) * gait * wadeK * trudge * (1 - 0.45 * this.aimK) * (this.plantSlow ?? 1) * (this.passSlow ?? 1) * (this.wadeSlow ?? 1) * (this.mudK ?? 1) * ((this.hooks.getSim()?.world.playerBitten ?? -1) > (this.hooks.getSim()?.world.time ?? 0) ? 0.25 : 1) * (this.dartPace ?? 1); // (a dog holding you: sim/dogs.js; a dart in you: player/darted.js)
    const len = Math.hypot(fx, fz);
    let moving = 0;
    let dip = 0;
    if (this.ropeRider) {
      // on a rope or a cable (ai/rope.js steps your stand-in): where it is; a hit and you let go
      const R = this.ropeRider;
      const hits = w.playerHits?.length ?? 0;
      if (hits > this.ropeHits) (R.ropeHit = true), (this.ropeHits = hits);
      this.pos.set(R.p[0], R.p[1], R.p[2]);
      moving = R.rope ? 1 : 0;
      if (!R.rope) {
        w.ropeRiders = (w.ropeRiders ?? []).filter((o) => o !== R);
        this.ropeRider = null;
      }
    } else if (this.trav?.roll) {
      // a roll under way (ai/evade.js): along its path, as far as there is room
      const T = this.trav;
      T.t += dt;
      const u = Math.min(1, T.t / T.dur);
      const [s, f] = rollAt(T.kind, u);
      const nx = T.from[0] + T.fwd[0] * f + T.left[0] * s;
      const nz = T.from[2] + T.fwd[1] * f + T.left[1] * s;
      const fl = this.floorAt(nx, nz, this.pos.y + 0.45);
      if (!T.stopped && fl - this.pos.y <= 0.42 && !this.blocked(nx, nz, fl, EYE_CRAWL)) {
        this.pos.x = nx;
        this.pos.z = nz;
      } else T.stopped = true; // (against something: the roll ends where it is)
      dip = rollEyeDip(T.kind, u);
      moving = 1;
      if (u >= 1) {
        this.trav = null;
        bodyLanding(sim, { p: [this.pos.x, this.pos.y, this.pos.z], name: 'you' }, { speed: T.kind === 'diveProne' ? 3.2 : 2.4, roll: true, name: 'your roll' });
        if (T.kind === 'diveProne') this.crawl = true; // (down flat: the crawl's eye height, as the dip ends)
      }
    } else if (this.trav?.wall) {
      // a wall move under way (ai/wallMoves.js): carried along its path, the flip's half turn with it
      const T = this.trav, me = T.me, W = T.W;
      const st = stepWall(me, dt);
      this.pos.set(me.p[0], me.p[1], me.p[2]);
      this.yaw = T.yaw0 + (me.yaw - W.yaw);
      dip = wallEye(T.kind, Math.min(1, W.t / W.dur), W.geo).dip;
      moving = 1;
      if (st === 'done') {
        this.trav = null;
        this.pos.y = this.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.45);
        bodyLanding(sim, { p: [this.pos.x, this.pos.y, this.pos.z], name: 'you' }, { height: T.kind === 'wallFlip' ? 1.1 : 0.6, name: 'your landing' });
      } else if (st === 'fail') {
        // the foot slipped, the hands missed: down as a body (ai/thrown.js), as the men fall
        this.trav = null;
        const v = W.v ?? [0, 0, 0], a = W.away ?? [0, 0];
        const b = { p: [this.pos.x, this.pos.y, this.pos.z], health: this.health, yaw: this.yaw };
        startFlung(b, { v: [v[0] * 0.6 + a[0] * 1.2, Math.min(1.5, v[1] * 0.5), v[2] * 0.6 + a[1] * 1.2], cause: 'fall', stun: 1.5, spin: 2.2, tilt: -0.5 }, sim.world.time);
        this.thrownMe = b;
        this.say(`${WALL[T.kind].label}: ${W.why} – you fall`, 2);
      }
    } else if (this.trav) {
      // a vault, a climb or a drop under way: carried along its path (ai/parkour.js)
      const T = this.trav;
      T.t += dt;
      const u = Math.min(1, T.t / T.dur);
      const [f, up] = rootAt(T.kind, u, T.geo);
      this.pos.set(T.from[0] + T.dir[0] * f, T.from[1] + up, T.from[2] + T.dir[1] * f);
      dip = eyeDip(T.kind, u);
      moving = 1;
      if (u >= 1) {
        this.trav = null;
        const was = this.pos.y;
        this.pos.y = this.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.45);
        // landing (a drop, the far side of a vault): its force and sound from the height (sim/impact.js)
        const fall = T.kind.startsWith('drop') ? T.geo?.h ?? 1 : Math.max(0, was - this.pos.y) + (T.kind.startsWith('vault') ? 0.5 : 0);
        if (fall > 0.3) bodyLanding(sim, { p: [this.pos.x, this.pos.y, this.pos.z], name: 'you' }, { height: fall, roll: T.kind === 'dropRoll', name: 'your landing' });
      }
    } else if (len > 0) {
      const sy = Math.sin(this.yaw);
      const cy = Math.cos(this.yaw);
      // forward is -z in camera space; yaw rotates about y
      const dx = (-sy * fz + cy * fx) / Math.max(1, len); // (a stick part way: slower)
      const dz = (-cy * fz - sy * fx) / Math.max(1, len);
      // (just through a wall you shouldered: the speed it left you, a moment: sim/crush.js bargeBlocked)
      const me = (this.bargeMe ??= { name: 'you' });
      const step = speed * dt * (me.bargeSlow ? bargeSlowK(me, w.time) : 1);
      let barged = false;
      for (const [ax, az] of [[dx * step, 0], [0, dz * step]]) {
        const nx = this.pos.x + ax;
        const nz = this.pos.z + az;
        // allow stepping up small obstacles (fallen tiles, debris)
        const floor = this.floorAt(nx, nz, this.pos.y + 0.45);
        // (swimming in a hole in the ice, you can haul yourself out onto its edge)
        const ledge = this.swimming && w.ice && Math.abs(floor - (this.water?.surface ?? -9)) < 0.3;
        if (floor - this.pos.y > (ledge ? 2 : 0.42)) continue;
        if (this.blocked(nx, nz, floor, eye)) {
          // a thin wall in your way at a run (plasterboard, a pane, a 2 cm partition): shouldered by the one failure
          // rule (FEAT-363, sim/crush.js bargeBlocked: through, a hole your size, slower by its work; short of it,
          // cracked: the next shove has less to do); at a walk you stop at it
          if (hurry && !barged && !this.crawl && !this.swimming) {
            barged = true;
            me.p = [this.pos.x, this.pos.y, this.pos.z];
            me.mass = 80 + (this.gear().loadKg ?? this.gear().kg ?? 15);
            const B = bargeBlocked(sim, me, [dx, dz], speed);
            if (B?.sheet) this.say(B.through ? `Through the ${B.material} wall` : `The ${B.material} wall cracks – shoulder it again`, 2);
          }
          continue;
        }
        this.pos.x = nx;
        this.pos.z = nz;
      }
      moving = this.crawl ? 0.8 : hurry ? 1 : 0.45;
    }
    this.moving = moving > 0;
    // a hull breach in space: the escaping air drags you towards the hole
    if (w.vacuum && !this.downed) {
      const s = suctionAt(sim, [this.pos.x, this.pos.y + 1, this.pos.z]);
      const pull = 0.12 * dt;
      for (const [ax, az] of [[s[0] * pull, 0], [0, s[2] * pull]]) {
        if (!ax && !az) continue;
        const nx = this.pos.x + Math.max(-0.3, Math.min(0.3, ax));
        const nz = this.pos.z + Math.max(-0.3, Math.min(0.3, az));
        const fl = this.floorAt(nx, nz, this.pos.y + 0.45);
        if (fl - this.pos.y > 0.42 || this.blocked(nx, nz, fl, eye)) continue;
        this.pos.x = nx;
        this.pos.z = nz;
      }
    }
    // in the water, a whirlpool carries you round and draws you in, a river carries you down (sim/stirrers.js)
    if ((this.water?.depth ?? 0) > 0.6 && (w.stirrers?.length || w.rivers?.length)) {
      const c = waterStirAt(w, this.pos.x, this.pos.z);
      const nx = this.pos.x + Math.max(-0.3, Math.min(0.3, c[0] * dt * 0.85));
      const nz = this.pos.z + Math.max(-0.3, Math.min(0.3, c[1] * dt * 0.85));
      const fl = this.floorAt(nx, nz, this.pos.y + 0.45);
      if (fl - this.pos.y <= 0.42 && !this.blocked(nx, nz, fl, eye)) {
        this.pos.x = nx;
        this.pos.z = nz;
      }
    }
    // the sea pouring in through a hole: the jet pushes you away from it
    this.inrush = 0;
    for (const f of w.inflows ?? []) {
      const rx = this.pos.x - f.p[0];
      const ry = this.pos.y + 1 - f.p[1];
      const rz = this.pos.z - f.p[2];
      const along = rx * f.dir[0] + ry * f.dir[1] + rz * f.dir[2];
      if (along < -0.3 || along > 4) continue;
      const lat = Math.hypot(rx - f.dir[0] * along, ry - f.dir[1] * along, rz - f.dir[2] * along);
      if (lat > 0.8 + along * 0.35) continue;
      const push = f.speed * 0.35 * (1 - along / 4);
      this.inrush = Math.max(this.inrush, push);
      const nx = this.pos.x + f.dir[0] * Math.min(0.3, push * dt);
      const nz = this.pos.z + f.dir[2] * Math.min(0.3, push * dt);
      const fl = this.floorAt(nx, nz, this.pos.y + 0.45);
      if (fl - this.pos.y <= 0.42 && !this.blocked(nx, nz, Math.max(fl, this.pos.y), eye)) {
        this.pos.x = nx;
        this.pos.z = nz;
      }
    }
    if (this.inrush > 1.5 && !this.inrushWarned) {
      this.say('The sea is pouring in – the inrush pushes you back', 3);
      this.inrushWarned = true;
    } else if (this.inrush < 0.5) this.inrushWarned = false;
    // on ice: it bears you (about 5 cm does, only just: it creaks and cracks and can give,
    // sooner when you walk than when you stand still; 10 cm is safe), or it gives way
    if (w.ice && !this.downed && !this.swimming) {
      const ice = w.ice.at(w, this.pos.x, this.pos.z);
      if (ice && Math.abs(ice.y - this.pos.y) < 0.15) {
        const r = w.ice.load(w, this.pos.x, this.pos.z, 110, dt, this.moving);
        if (r === 'breaks') {
          this.say('THE ICE GIVES WAY – you are in the water', 4);
          this.sound.iceBreak?.(true);
        } else if (r === 'creaks') {
          if (Math.random() < dt * 1.5) this.sound.iceCreak?.();
          if (w.time > this.messageUntil) this.say(`The ice creaks under you – it is thin (${Math.round(ice.thick * 100)} cm). Get off it`, 2);
        } else if (!this.onIceSaid) {
          this.say(`On the ice (${Math.round(ice.thick * 100)} cm): it holds`, 2.5);
          this.onIceSaid = true;
        }
      } else this.onIceSaid = false;
    }
    // geared up (J): the diving kit on, the pack towed in the dry bag or left here
    if (this.gearUpAt && w.time >= this.gearUpAt) {
      this.gearUpAt = null;
      const r = finishGearUp(this.gear());
      this.say(`Geared up${r.towed ? `, your ${r.towed} towed in the dry bag` : ''}${r.left ? `, your ${r.left} left here` : ''}`, 3);
    }
    const floor = this.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.45);
    // deep water: you float with your head out, as long as there is air above it;
    // with the space full to the ceiling your gear takes you down and you walk the bottom
    this.water = this.waterAt(this.pos.x, this.pos.z, floor);
    // a wave thrown over the causeway, the quay you stand on: its surge round your legs (sim/waveSpray.js)
    if (w.waveSurges?.length && this.water.depth < 0.1) {
      const S = surgeAt(w, this.pos.x, this.pos.z, floor);
      if (S && S.depth > this.water.depth) {
        this.water = { depth: S.depth, surface: floor + S.depth, air: true, surge: true };
        if (!this.surgeSaid) this.say('A wave breaks over you!', 2);
        this.surgeSaid = true;
      } else this.surgeSaid = false;
    }
    // (a flooded cave, PLAN3 EZ: already under and swimming you swim on in under its roof, your head kept below it)
    const roofed = this.water.roof != null && this.swimming && (this.dive ?? 0) > 0.2 && this.water.roof - floor > 1.1;
    this.swimming = this.water.depth > 1.3 && (this.water.air || roofed);
    if (w.ice && this.water.depth > 0.6 && !this.downed && sim.weather.ambient <= 2) {
      this.hurt(dt * (this.sealed ? 0.4 : 0.8));
      if (!this.coldSaid) this.say('The water is ice cold – get out (onto the ice edge, or the bank)', 4);
      this.coldSaid = true;
    } else if (this.water.depth < 0.3) this.coldSaid = false;
    // swimming: at the surface you float with your head out (riding the waves); hold C / Ctrl
    // to dive, Space to come up; under water you swim where you look (W, the mouse). Your
    // gear is about neutral: you drift slowly up when you stop swimming.
    if (this.swimming) {
      if (this.crawl) this.crawl = false;
      // what you carry (ai/swim.js, the soldiers' rule): light you float up; heavy you keep up only
      // while your wind lasts; too heavy you go down (K: ditch the heaviest of your kit)
      const G = this.gear(), S = (this.swimAb = swimAbility(waterLoad(G), G.fitness)); // (worn diving kit about neutral: ai/dive.js)
      this.swimWind = Math.max(0, (this.swimWind ?? 1) - S.drain * (moving ? 1 : 0.6) * dt);
      let vy = S.cls === 'swims' ? 0.25 : S.cls === 'struggles' && this.swimWind > 0 ? 0.04 : -0.35; // drifting up (or down)
      if (S.cls !== 'swims' && !this.heavySaid) {
        this.say(S.cls === 'sinks' ? `Your kit (${G.loadKg.toFixed(0)} kg) drags you under – K to ditch it, piece by piece` : `Heavy in the water (${G.loadKg.toFixed(0)} kg): your wind will not last – K to ditch kit`, 4);
        this.heavySaid = true;
      }
      if (locked && (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight'))) vy -= 1.1;
      if (locked && this.keys.has('Space')) vy += 1.2;
      if (this.dive > 0.2 && fz !== 0) vy += Math.sin(this.pitch) * speed * fz * 1.6;
      const maxDive = Math.max(0, this.water.surface - floor - eye - 0.05);
      const minDive = roofed ? Math.min(maxDive, this.water.surface - this.water.roof + 0.27) : 0;
      this.dive = Math.min(maxDive, Math.max(minDive, (this.dive ?? 0) - vy * dt));
      if (this.dive > 0.05 && !this.diveSaid) {
        this.say('Diving – Space to come up, C / Ctrl to go deeper, W to swim where you look', 4);
        this.diveSaid = true;
      }
    } else {
      this.dive = 0;
      this.heavySaid = false;
      this.swimWind = Math.min(1, (this.swimWind ?? 1) + dt / 30);
    }
    const target = this.swimming ? Math.max(floor, this.water.surface - (eye - 0.12) - this.dive) : floor;
    // a gravity zone (sim/gravity.js): next to no pull, you float (Space up, C down, your drift
    // kept); a weaker or stronger one, you come down slower or faster
    const gz = w.gravityZones ? gravityAt(w, [this.pos.x, this.pos.y + 1, this.pos.z]) : null;
    const gN = gz ? Math.hypot(gz[0], gz[1], gz[2]) : 9.81;
    // falling or jumping into deep water from a height (more than a metre over it): you plunge in by
    // your speed, the water's drag slowing you, and come back up by your lift (what you carry: a heavy
    // load takes you down), with the splash, the cavity, your air in bubbles (sim/waterBody.js)
    if (this.swimming && !this.plunge && !this.trav && !this.ropeRider && this.water.air && this.pos.y - this.water.surface > 1) {
      const S = this.swimAb;
      this.plunge = startPlunge(w, { p: [this.pos.x, this.pos.y + 0.875, this.pos.z], v: [0, 0, 0], mass: 80 + (this.gear().loadKg ?? 0), kitLift: S?.cls === 'sinks' ? -15 : S?.cls === 'struggles' ? -6 : 0, flat: 1, source: 'player' });
    }
    if (this.plunge) {
      const P = this.plunge;
      stepPlunge(w, P, dt);
      // (your feet under your middle; afloat again, the swimming takes you from there)
      this.pos.y = Math.max(floor, P.y - P.h / 2);
      if (P.done || !this.swimming) this.plunge = null;
    } else if (gN < 1.5 && !this.swimming && !this.trav && !this.ropeRider) {
      if (!this.floatSaid) {
        this.say('Weightless – Space to push up, C / Ctrl down; you drift', 4);
        this.floatSaid = true;
      }
      const up = this.keys.has('Space') ? 1 : this.keys.has('KeyC') || this.keys.has('ControlLeft') ? -1 : 0;
      this.floatVy = ((this.floatVy ?? 0) + (up * 2.5 + gz[1]) * dt) * (1 - 0.05 * dt);
      this.pos.y = Math.max(floor, this.pos.y + this.floatVy * dt);
      if (this.pos.y <= floor && this.floatVy < 0) this.floatVy = 0;
    } else if (!this.trav && !this.ropeRider) {
      this.floatVy = 0;
      this.pos.y += (target - this.pos.y) * Math.min(1, dt * (this.dive > 0 ? 6 : this.water.depth > 0.3 ? 2.5 : 10 * Math.sqrt(gN / 9.81))); // settle / fall / float
    }
    noteBody(this, w); // (where you are in the car you stand in: player/trainRide.js)
    const bob = moving ? Math.sin(w.time * 9) * 0.02 : 0;
    const cam = v.camera;
    // a big impact near you (a dragon landing, a crash): the ground shakes, and you with it (sim/impact.js shakeAt)
    this.shake = (this.shake ?? 0) * Math.exp(-dt * 5);
    // (and the ground trembling under you: a tank going by, a rotor low overhead, a blast's wave: sim/shake.js)
    if (w.shake) this.shake = Math.max(this.shake, cameraShake(w, [this.pos.x, this.pos.y, this.pos.z]));
    const sh = this.shake > 0.002 ? this.shake : 0;
    cam.position.set(this.pos.x + (Math.random() - 0.5) * sh * 0.3, this.pos.y + eye - dip + bob + (Math.random() - 0.5) * sh * 0.4, this.pos.z + (Math.random() - 0.5) * sh * 0.3);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    // dizzy (a close bang: sim/senses.js): the view rolls slowly and unevenly, a lurch now and then
    const sway = this.dulled?.sway ?? 0;
    if (sway > 0) {
      cam.rotation.z += sway * (Math.sin(w.time * 1.1) + 0.5 * Math.sin(w.time * 2.7 + 1));
      cam.position.y -= sway * 0.4 * Math.abs(Math.sin(w.time * 0.8));
    }
    // leaning round a corner, rising over a low wall (Z / X): the head goes out, the view tilts a little
    const lean = this.stepLean(dt, locked, eye);
    if (Math.abs(lean.out) > 1e-3 || lean.rise > 1e-3) {
      cam.position.x += Math.cos(this.yaw) * lean.out;
      cam.position.z += -Math.sin(this.yaw) * lean.out;
      cam.position.y += lean.rise - Math.abs(lean.out) * 0.08;
      cam.rotation.z = -lean.out * 0.35;
    }
    // the shard held out round the corner: a real mirror (render/shardMirror.js), the scene drawn
    // from your eye mirrored in it (one of the view's reflecting surfaces: render/reflections.js)
    if (this.mirrorShard || this.shardMirror) {
      this.shardMirror ??= new ShardMirror(cam, this.view.reflections ?? null);
      this.shardMirror.update(this.mirrorShard && !this.third ? (lean.shard ?? 0) - lean.out : 0, this.mirrorShard?.size ?? 0.08, 256);
    }
    // where your eyes are (player/view/viewMode.js): what you breathe, reach, light and shoot from, whichever view
    (this.eyeP ??= new THREE.Vector3()).copy(cam.position);
    this.eyeCam ??= { position: this.eyeP };
    // third person (H): the camera back over your shoulder, you drawn walking where you go
    // (looking through a scope: at your eye in either view)
    this.thirdView(dt, moving, w);
    // what you hold by telekinesis follows where you look (ai/telekinesis.js)
    const mage = this.hooks.getSim()?.playerMage;
    if (mage) {
      // (your mage stands where you stand: the shield bubble and the book's pull hang on him)
      mage.p = [this.pos.x, this.pos.y, this.pos.z];
    }
    if (mage?.tk) {
      const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      mage.p = [this.pos.x, this.pos.y, this.pos.z];
      mage.aimDir = [d.x, d.y, d.z];
    }
    cam.updateMatrixWorld();
    // your footsteps (ai/perception.js): heard by the guards and soldiers, louder running, on stone or metal
    this.stride += Math.hypot(this.pos.x - (this.lastStep?.[0] ?? this.pos.x), this.pos.z - (this.lastStep?.[1] ?? this.pos.z));
    const stepV = this.stride / Math.max(1e-3, w.time - (this.strideT ?? w.time - 1));
    this.lastStep = [this.pos.x, this.pos.z];
    // spider webs in your way tear (sim/webs.js)
    if (w.webs?.length && tearWebs(w, [this.pos.x, this.pos.y + (this.crawl ? 0.3 : 0.9), this.pos.z], 0.3, this.crawl ? 0.3 : 0.9)) this.say('You walk into a spider web', 1.5);
    // your breath on the dust while you blow (K): a short gust from the mouth where you look
    if (this.blowT > 0) this.blowStep(w, dt);
    if (this.stride > (this.crawl ? 0.5 : stepV > 2.2 ? 1.2 : 0.75) && !this.swimming) {
      // (the same rule as the soldiers': ai/perception.js stepNoise: your pace, the ground, your kit's rattle)
      const under = w.voxelAt(this.pos.x, this.pos.y - w.h * 0.5, this.pos.z);
      const surf = (this.water?.depth ?? 0) > 0.3 ? 'water' : w.mud && mudAt(w, this.pos.x, this.pos.z) > 0.35 ? 'mud' : under >= 0 && w.mat[under] ? MATERIALS[w.mat[under]].name : 'soil';
      const N = stepNoise({ speed: this.crawl ? 0.35 : Math.min(5, stepV), crawl: this.crawl, surface: surf, gearDb: this.gear().mob.noiseDb, stealth: !this.crawl && stepV < 0.9 });
      if (N.dB > 0) {
        emitSound(w, { pos: [this.pos.x, this.pos.y, this.pos.z], loudness_dB: N.dB, kind: 'footstep', source: 'player' });
        this.sound.footstep?.(null, { surface: surf, pace: N.pace, step: N.step, rattle: N.rattle, own: true });
        // a board under you (sim/boards.js): it may creak, heard by the guards; one that gave once you tread on its edge sneaking
        stepOnBoard(w, [this.pos.x, this.pos.y, this.pos.z], surf, { pace: N.pace, weight: REF_KG + (this.gear().loadKg ?? 0), source: 'player', knows: (this.knownBoards ??= new Set()), voxel: under });
      }
      this.stride = 0;
      this.strideT = w.time;
    }
    // the leaves and twigs you push through (sim/undergrowth.js): they slow you, part round you and
    // spring back, twigs snap; the rustle and the snaps are heard by the guards as by you
    // wading (sim/wading.js): the current pushes you downstream, past your footing's hold it
    // sweeps you off your feet and carries you; the rings you make, the slosh
    if (!this.swimming && !this.flight && dt > 0 && (this.water?.depth ?? 0) > 0.08) {
      const pw = this.wadePrev ?? [this.pos.x, this.pos.z];
      const v = [(this.pos.x - pw[0]) / dt, (this.pos.z - pw[1]) / dt];
      const R = wade(w, { p: [this.pos.x, this.pos.y, this.pos.z], v: Math.hypot(...v) < 8 ? v : [0, 0], mass: 80 + (this.gear().kg ?? 15), source: 'player', wade: this.wadeSt }, dt);
      this.wadeSt = R.state;
      const nx = this.pos.x + R.drift[0], nz = this.pos.z + R.drift[1];
      if ((R.drift[0] || R.drift[1]) && !this.blocked(nx, nz, this.pos.y, this.crawl ? EYE_CRAWL : EYE_STAND)) {
        this.pos.x = nx;
        this.pos.z = nz;
      }
      if (R.swept && !this.sweptSaid) this.say('The current sweeps you off your feet!', 2.5);
      this.sweptSaid = R.swept;
      this.wadeSlow = R.swept ? 0.15 : 1;
      this.wadePrev = [this.pos.x, this.pos.z];
    } else {
      this.wadeSlow = 1;
      this.wadePrev = null;
    }
    // mud (sim/mud.js): slower, your footprints, the mud on your boots and trousers
    if (w.mud && !this.swimming && !this.flight && dt > 0) {
      const m = mudAt(w, this.pos.x, this.pos.z);
      this.mudK = m > 0.05 ? mudSlow(m) : 1;
      const pm = this.mudPrev ?? [this.pos.x, this.pos.z];
      const dd = Math.hypot(this.pos.x - pm[0], this.pos.z - pm[1]);
      this.mudPrev = [this.pos.x, this.pos.z];
      const before = this.mudSt?.boots ?? 0;
      this.mudSt = stepIn(w, { mud: this.mudSt, crawl: this.crawl, wading: this.water?.depth ?? 0, speed: dd / dt, emit: false }, [this.pos.x, this.pos.y, this.pos.z], Math.atan2(this.pos.x - pm[0], this.pos.z - pm[1]), dd < 2 ? dd : 0, dt);
      if (before < 0.3 && this.mudSt.boots >= 0.3) this.say('Your boots are caked in mud', 2);
      if (before > 0.2 && this.mudSt.boots < 0.05) this.say('The water washes the mud off your boots', 2);
    } else this.mudK = 1;
    // your feet: prints in sand, soil, mud, the grass laid flat (sim/groundMarks.js footfall)
    if (!this.swimming && !this.flight && !this.climbing && dt > 0) {
      const pf = this.feetPrev ?? [this.pos.x, this.pos.z];
      const df = Math.hypot(this.pos.x - pf[0], this.pos.z - pf[1]);
      this.feetPrev = [this.pos.x, this.pos.z];
      if (df < 2) footfall(w, (this.feetSt ??= {}), [this.pos.x, this.pos.y, this.pos.z], Math.atan2(this.pos.x - pf[0], this.pos.z - pf[1]), df, dt, { by: 'player', src: 'player', weight: 80 + (this.gear().kg ?? 15), crawl: this.crawl, foot: this.gear().foot, traction: playerGroundLoad(w).traction });
      // (the small signs of your way a tracker reads: bent grass, kicked leaves, mud splashes, sim/groundSigns.js)
      if (df < 2) laySigns(w, (this.signSt ??= {}), [this.pos.x, this.pos.y, this.pos.z], Math.atan2(this.pos.x - pf[0], this.pos.z - pf[1]), df, df / dt, 'player');
    }
    if ((w.trees?.length || hasGrass(w)) && !this.swimming && !this.flight && dt > 0) {
      const pv = this.plantPrev ?? [this.pos.x, this.pos.z];
      const dd = Math.hypot(this.pos.x - pv[0], this.pos.z - pv[1]);
      const sp = dd / dt;
      this.plantPrev = [this.pos.x, this.pos.z];
      // the grass you tread down: your trail (sim/trails.js; the guards read it)
      if (dd > 1e-3 && dd < 2) tread(w, [this.pos.x, this.pos.y, this.pos.z], Math.atan2(this.pos.x - pv[0], this.pos.z - pv[1]), dd, { source: 'player', weight: 80 + (this.gear().kg ?? 15) });
    }
    // a wall made fluid (sim/passThrough.js): you wade through it; set with you in it, you are pushed out of it
    this.passSlow = w.passCells ? passDrag(w, [this.pos.x, this.pos.y, this.pos.z]) : 1;
    if (w.passPlayerPush) {
      this.pos.x = w.passPlayerPush[0];
      this.pos.z = w.passPlayerPush[2];
      w.passPlayerPush = null;
      this.say('The wall sets round you – pushed out of it', 2);
    }
    // (and a crop field's standing corn: slower, rustling, parting round you; sim/crops.js)
    if ((w.trees?.length || w.crops) && !this.swimming && !this.flight && dt > 0) {
      const sp = Math.hypot(this.pos.x - (this.plantPrevB?.[0] ?? this.pos.x), this.pos.z - (this.plantPrevB?.[1] ?? this.pos.z)) / dt;
      this.plantPrevB = [this.pos.x, this.pos.z];
      const B = brushThrough(w, { p: [this.pos.x, this.pos.y, this.pos.z], speed: sp < 8 ? sp : 0, crawl: this.crawl, source: 'player', brush: this.brush, r: 0.3 }, dt);
      this.brush = B.state;
      this.plantSlow = B.slow;
      for (const s of B.sounds) if (s.kind === 'rustle') this.sound.plant?.(s);
      if (B.leaves + B.twigs > 30 && B.slow < 0.6 && !this.thickSaid) {
        this.thickSaid = true;
        this.say('Thick undergrowth – a machete (0, then 0 again) cuts a way', 3);
      }
    }
    // (the snaps, swishes and chops round you, yours and theirs)
    // the waves breaking on the faces round you (sim/waveSpray.js): heard a long way off
    if (w.waveEvents?.length) {
      for (const e of w.waveEvents) if (e.time > (this.waveHeard ?? -1) && Math.hypot(e.pos[0] - this.pos.x, e.pos[2] - this.pos.z) < 600) this.sound.wave?.(e);
      this.waveHeard = w.waveEvents[w.waveEvents.length - 1].time;
    }
    if (w.plantEvents?.length) {
      for (const e of w.plantEvents) if (e.time > (this.plantHeard ?? -1) && Math.hypot(e.pos[0] - this.pos.x, e.pos[2] - this.pos.z) < (e.range ?? 40)) e.kind === 'burble' ? burble(this.sound, e) : this.sound.plant?.(e); // (a whale's splash, its blow: heard further; a breath's bubbles boiling up: audio/burble.js)
      this.plantHeard = w.plantEvents[w.plantEvents.length - 1].time;
    }
    this.stepFlashlight(dt, sim);
    // the eye adapts: close up to something (an altar cloth a metre off) the lamp's spot would
    // burn white at the brightness that lights a passage 5 m ahead; dimmed with the square of
    // how near what it falls on is (as far as a ~2.5 m look ahead), eased over a few frames
    if (this.lampOn) {
      const cp = Math.cos(this.pitch);
      const dir = [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
      const at = [this.eyeP.x, this.eyeP.y, this.eyeP.z];
      const spot = this.beamSpot(at, dir, 3);
      const d = spot ? Math.hypot(spot[0] - at[0], spot[1] - at[1], spot[2] - at[2]) : 3;
      const k = Math.min(1, Math.max(0.12, ((d + 0.2) / 2.7) ** 1.6));
      this.lampK = (this.lampK ?? k) + (k - (this.lampK ?? k)) * 0.15;
    }
    this.lamp.intensity = this.lampOn ? 8 * this.lampK : 0;

    // --- the arm: swinging a strike, or reaching through broken glass to the handle
    if (this.arm) {
      this.arm.t += dt;
      if (this.arm.mode === 'reach' && this.arm.t > 1.4 && !this.arm.done) {
        this.arm.done = true;
        const d = w.doors[this.arm.door];
        d.locked = false;
        toggleDoor(sim, this.arm.door, true);
        this.sound.door?.();
        this.say(`${d.name}: unlocked from the inside and opened`, 3);
      }
      if (this.arm.t > ({ reach: 2, mask: 1.1 }[this.arm.mode] ?? 0.45)) this.arm = null;
    }
    this.updateArm();

    // --- the mask coming off or going on (sealed only once it is all the way on)
    this.maskK = Math.max(0, Math.min(1, this.maskK + ((this.maskOn ? 1 : -1) * dt) / 1.1));
    const wasSealed = this.sealed;
    this.sealed = this.maskOn && this.maskK >= 1;
    if (this.sealed && wasSealed === false) this.donFog = 1; // put on, it mists up for a moment
    this.donFog = Math.max(0, (this.donFog ?? 0) - dt / 1.8);
    if (this.el.visor) {
      const u = 1 - this.maskK;
      const e = u * u * (3 - 2 * u);
      // off: up over your head, the frame of it passing across your eyes
      this.el.visor.style.transform = e > 0.001 ? `translateY(${(-150 * e).toFixed(1)}%) scale(${(1 + 0.35 * e).toFixed(3)})` : '';
      this.el.visor.style.visibility = e > 0.98 ? 'hidden' : '';
    }
    // --- the rifle up to the eye: the view zooms in a little, along its sight
    // (the rifle: your weapon handling, player/arms.js, the same in either view: aim, fire, reload, the
    // launcher, the optic's zoom, the sway and the breath (Shift held while aiming); its events are
    // acted on below, where your eyes and aim are known)
    const rifleIn = this.tool === 'rifle' && !this.downed && this.arm?.mode !== 'mask';
    if (this.tool === 'rifle') {
      const A = this.armsNow();
      const hurryK = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.armsEv = A.step(dt, w.time, {
        trigger: !!this.trigger && locked && rifleIn,
        aim: !!this.aiming && rifleIn,
        reload: !!this.reloadReq,
        holdBreath: hurryK,
        canFire: rifleIn,
        stance: { prone: !!this.crawl, crouch: false, rested: this.restedAim(eye), moving: !!this.moving, running: !!this.moving && hurryK && A.aimK < 0.5 },
      });
      this.reloadReq = false;
      this.aimK = A.aimK;
    } else {
      this.armsEv = null;
      if (this.arms?.gun.reload) this.arms.holster();
      const wantAim = this.aiming && this.tool === 'bow' && !this.downed && this.arm?.mode !== 'mask';
      this.aimK += ((wantAim ? 1 : 0) - this.aimK) * Math.min(1, dt * 9);
    }
    // the view along the sight: iron sights a little in, a red dot ×1.5, a scope its zoom (its picture over the view)
    const A = this.tool === 'rifle' ? this.arms : null;
    const zoom = A ? A.zoomNow() : 1;
    const base = this.baseFov ?? 72;
    const zf = zoom > 1 ? (2 * Math.atan(Math.tan((base * Math.PI) / 360) / zoom) * 180) / Math.PI : base - (this.tool === 'rifle' ? 24 : 14);
    const fov = base + (zf - base) * this.aimK;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    this.scoped = !!A && A.fx.overlay === 'scope' && this.aimK > 0.85 && !this.follow;
    // (the readout out of the scope's field and the cam's caption: style.css #maskHud.scoped)
    this.el.hud?.classList?.toggle('scoped', this.scoped || !!this.follow);
    const overlay = !A || this.follow ? null : this.scoped ? 'scope' : A.mode === 'gl' ? 'gl' : A.fx.overlay === 'reddot' && this.aimK > 0.85 ? 'reddot' : null;
    if (overlay) {
      // (the reticle where the sway has it: player/arms.js; the launcher's arc at your pitch)
      (this.scope ??= new ScopeView(this.el.mask)).draw({ kind: overlay, k: this.aimK, sway: [A.sway.x, A.sway.y], fov: cam.fov, zoom, breath: A.sway.breath, range: overlay === 'gl' ? glRange(this.pitch + 0.035, 1.5) : null, text: overlay === 'gl' ? '40 mm · leaf sight' : '' });
    } else if (this.scope && this.scope.shown && this.scope.shown !== 'cam') this.scope.hide();
    if (this.el.cross) this.el.cross.style.opacity = String(overlay ? 0 : 1 - (this.tool === 'rifle' ? this.aimK : 0));
    this.updateGun(dt);
    this.updateRiotGear(dt);

    // --- what the fire does to you
    // (what reaches your face: at your eyes, not at a camera behind you)
    const exposure = this.downed ? null : this.body(dt, sim, this.eyeCam, eye);
    // no pressure: your breathing apparatus gives you air, but not pressure
    this.cabinP = w.vacuum ? pressureAt(sim, [this.eyeP.x, this.eyeP.y, this.eyeP.z]) : 1;
    if (this.cabinP < 0.35 && !this.downed) {
      this.hurt((0.35 - this.cabinP) * 25 * dt);
      if (!this.vacWarned) this.say('DECOMPRESSION – get behind a closed door!', 4);
      this.vacWarned = true;
    } else if (this.cabinP > 0.8) this.vacWarned = false;

    // --- conditions at the face
    const head = [this.eyeP.x, this.eyeP.y, this.eyeP.z];
    const a = sim.airCellAt(...head);
    const gasT = a >= 0 ? w.airT[a] : w.ambient;
    const rad = a >= 0 ? w.radField[a] : 0;
    const sigma = a >= 0 ? (8700 * w.smoke[a]) / w.ah ** 3 : 0;
    const visibility = sigma > 1e-3 ? Math.min(99, 3 / sigma) : 99;
    const o2pct = a >= 0 ? (w.o2[a] / 0.232) * 20.9 : 20.9;
    const heat = Math.max(0, Math.min(1, (gasT - 50) / 150 + (rad - 2500) / 10000));
    const steam = a >= 0 ? w.steam[a] / w.ah ** 3 : 0;

    // --- breathing air: litres per minute by effort and heat stress
    // under water: the mask is all the air there is (cold and effort: you breathe harder)
    this.underwater = this.isWater(head[0], head[1], head[2]);
    // (how deep your head is: the demand valve gives air at the pressure round you, 1 bar more each
    // 10 m, so a cylinder goes that much faster deeper: the soldiers' scuba rule, ai/dive.js)
    this.headDepth = this.underwater ? Math.max(0, (this.water?.surface ?? head[1]) - head[1]) : 0;
    // a diving set of your own (the scene's loadout for you, worn: ai/dive.js): under water you breathe from it, not the cylinder
    const G = this.gear();
    const onSet = this.underwater && hasSet(G);
    const lpm = (35 + moving * 45 + heat * 30 + (this.spraying ? 10 : 0) + (this.maskBurst ? 400 : 0) + (this.underwater ? 20 + 15 * (this.swimming ? 1 : 0) : 0)) * (1 + this.headDepth / 10); // a broken mask leaks
    // (the mask off, the cylinder is shut: what you breathe is the air round you)
    this.air = Math.max(0, this.air - ((this.sealed && !onSet ? lpm : 0) / 60) * dt * (sim.world.time > 0 ? 1 : 0));
    const bar = (this.air / AIR_LITRES) * 300;
    this.bubbles = false;
    if (this.underwater && !this.downed) {
      let fromSet = false;
      if (onSet) {
        const g = stepGas(G, dt, this.headDepth, moving);
        if (g.event === 'convulsion') this.say('Oxygen toxicity – you convulse and lose the mouthpiece! Up, now!', 4);
        else if (g.event === 'empty') this.say(`Your ${G.kit.breather === 'scuba' ? 'tank' : 'rebreather'} is empty – up!`, 3);
        fromSet = g.breathing;
        this.bubbles = g.bubbles;
      }
      if (!this.wasUnder) {
        // (a held breath lasts as long as a soldier's would: your fitness, your wind, your health, ai/dive.js)
        this.breathCap = breathHoldCap({ ...G, stamina: this.swimWind ?? 1, health: this.health });
        this.say(fromSet ? `Under water – breathing from your ${G.kit.breather === 'scuba' ? 'scuba set (bubbles)' : 'rebreather (no bubbles; not below 6 m)'}` : this.sealed ? 'Under water – you are breathing from your mask' : `Under water without your mask – hold your breath (~${Math.round(this.breathCap)} s), M to put it on!`, 3);
      }
      // without the mask (or a set) you hold your breath: used faster working hard
      this.breathHeld = this.sealed || fromSet ? 0 : (this.breathHeld ?? 0) + dt * breathRate(diveAbility(G, this.headDepth).effort, moving > 0.1);
      // what you let go as you breathe, as a soldier does (sim/waterBody.js breathOut): your set's or your
      // mask's breath out (the cylinder is open circuit too: bubbles), a held breath's trickle and its
      // burst on your way up; risen, it boils up on the surface where the guards may see it (PLAN3 EO)
      const kind = fromSet ? (G.kit.breather === 'scuba' ? 'scuba' : 'rebreather') : this.sealed && this.air > 0 ? 'scuba' : 'hold';
      const rising = (this.lastHeadDepth ?? this.headDepth) - this.headDepth > 0.15 * dt;
      if (kind === 'scuba') this.bubbles = true;
      breathOut(sim.world, this, head, dt, { kind, effort: Math.min(1.5, 0.2 + moving * (this.maskBurst ? 1.5 : 0.8)), depth: this.headDepth, surface: head[1] + this.headDepth, rising, held: (this.breathHeld ?? 0) / Math.max(1, this.breathCap ?? 30), leak: G.diveGas?.leak ?? 0, seal: !!G.kit?.badSeal });
      this.lastHeadDepth = this.headDepth;
      if ((this.sealed && !fromSet && (this.air <= 0 || this.maskBurst)) || this.breathHeld > (this.breathCap ?? 30)) {
        this.hurt(18 * dt);
        if (w.time > this.messageUntil) this.say('DROWNING – get your head above the water!', 2);
      }
    } else this.breathHeld = 0;
    // the mask off in smoke: it stings your eyes (tears, a blur) and you cough
    const sting = this.sealed || this.downed ? 0 : Math.min(1, sigma * 0.9 + heat * 0.6 + steam * 30);
    this.sting = (this.sting ?? 0) + (sting - (this.sting ?? 0)) * Math.min(1, dt * 2);
    if (this.el.eyes) {
      const s = this.sting;
      this.el.eyes.style.opacity = s > 0.02 ? String(Math.min(0.95, s)) : '0';
      this.el.eyes.style.backdropFilter = s > 0.02 ? `blur(${(1 + 5 * s).toFixed(1)}px)` : 'none';
    }
    if (!this.sealed && !this.downed && !this.underwater && (exposure?.smokeC ?? 0) * 6000 > 0.4 && Math.random() < dt * 0.9) {
      this.sound.cough?.();
      this.pitch = Math.max(-1.45, this.pitch - 0.03);
    }
    this.wasUnder = this.underwater;
    this.setUnderwater(this.underwater ? 1 : 0);

    // --- hose: aim at the centre of the view
    const aimFwd = new THREE.Vector3();
    cam.getWorldDirection(aimFwd);
    const aim = () => {
      const rect = v.renderer.domElement.getBoundingClientRect();
      const hit = v.pick(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return hit ? hit.point : [head[0] + aimFwd.x * 8, head[1] + aimFwd.y * 8, head[2] + aimFwd.z * 8];
    };
    this.selfDouse = this.spraying && locked && this.tool === 'hose' && this.pitch < -1.0;
    if (this.spraying && locked && this.tool === 'hose') {
      const target = aim();
      const nozzle = [head[0] + aimFwd.x * 0.6, head[1] - 0.35 + aimFwd.y * 0.6, head[2] + aimFwd.z * 0.6];
      sim.spray = { agent: 'hose', nozzle, target, radius: 0.8, tank: this.tank };
    } else if (this.spraying && locked && this.tool === 'ext' && this.ext) {
      const target = aim();
      const nozzle = [head[0] + aimFwd.x * 0.5, head[1] - 0.45 + aimFwd.y * 0.5, head[2] + aimFwd.z * 0.5];
      sim.spray = { agent: this.ext.agent, nozzle, target, radius: AGENTS[this.ext.agent].radius, tank: this.ext.tank };
    } else if (this.spraying && locked && this.tool === 'reel' && this.reel) {
      const d = Math.hypot(this.pos.x - this.reel.p[0], this.pos.z - this.reel.p[2]);
      if (d > this.reel.length) {
        sim.spray = null;
        if (w.time > this.messageUntil) this.say('The hose does not reach this far');
      } else {
        const target = aim();
        const nozzle = [head[0] + aimFwd.x * 0.5, head[1] - 0.4 + aimFwd.y * 0.5, head[2] + aimFwd.z * 0.5];
        sim.spray = { agent: 'reel', nozzle, target, radius: AGENTS.reel.radius, tank: { remaining: 1e9 } };
      }
    } else if (sim.spray && ['hose', 'reel'].includes(sim.spray.agent) || (sim.spray && this.ext && sim.spray.tank === this.ext.tank)) sim.spray = null;
    this.torching = false;
    // the laser cutter: held, it cuts what it is aimed at (sim/laserCutter.js)
    if (this.spraying && locked && this.tool === 'cutter') {
      const t = aim();
      const r = laserCut(sim, [head[0], head[1] - 0.3, head[2]], t, dt, { by: 'you' });
      if (r.through && !this.cutSaid) {
        this.say('Cut through', 1.5);
        this.cutSaid = true;
      }
    } else this.cutSaid = false;
    // the machete: a click a stroke along your aim, cutting the plants it meets (sim/undergrowth.js)
    if (this.spraying && locked && this.tool === 'machete') {
      this.spraying = false;
      const t = aim();
      const dir = [t[0] - head[0], t[1] - head[1], t[2] - head[2]];
      const L = Math.hypot(...dir) || 1;
      const r = cutPlants(w, [head[0], head[1] - 0.35, head[2]], dir.map((v) => v / L), { reach: 1.3, radius: 0.45, source: 'player' });
      if (!r.cut) this.sound.whoosh?.([head[0], head[1] - 0.3, head[2]], { gain: 0.35, peak: 900, dur: 0.22 });
    }
    // a spear: a click a thrust at the man in front of you (in reach), with Shift it is thrown
    if (this.spraying && locked && this.tool === 'spear') {
      this.spraying = false;
      const fw = [Math.sin(this.yaw) * -1, 0, Math.cos(this.yaw) * -1];
      const t = aim();
      const dir = [t[0] - head[0], t[1] - head[1], t[2] - head[2]];
      const L = Math.hypot(...dir) || 1;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
        sim.shootArrow([head[0], head[1] - 0.1, head[2]], dir.map((v) => (v / L) * 17));
        const g = w.projectiles?.[w.projectiles.length - 1];
        if (g) g.spear = true;
        this.say('Your spear is thrown', 1.5);
      } else {
        let best = null, bd = 2.4;
        for (const e of w.enemies ?? []) {
          if (e.dead) continue;
          const dx = e.p[0] - this.pos.x, dz = e.p[2] - this.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < bd && (dx * dir[0] + dz * dir[2]) / (d * Math.hypot(dir[0], dir[2]) || 1) > 0.8) (bd = d), (best = e);
        }
        void fw;
        if (best) {
          sim.ai?.damage?.(best, 38);
          this.say('Your spear finds him', 1.5);
        } else this.say('A thrust at nothing', 1);
      }
    }
    if (this.spraying && locked && this.tool === 'torch') {
      // the torch flame reaches ~1 m: it acts where you point, if that is close enough
      const t = aim();
      const d = Math.hypot(t[0] - head[0], t[1] - head[1], t[2] - head[2]);
      const k = Math.min(1, 1.2 / Math.max(d, 0.01));
      const p = [head[0] + (t[0] - head[0]) * k, head[1] - 0.2 + (t[1] - head[1]) * k, head[2] + (t[2] - head[2]) * k];
      sim.holdTorch(p, 12000, 0.15);
      this.torching = true;
      this.torchPos = p;
      // a candle or a wall torch that is out, held in the flame: alight again (sim/flameWind.js)
      for (const ht of w.heaters) if (!ht.on && flameHold(ht) && Math.hypot(ht.pos[0] - p[0], ht.pos[1] - p[1], ht.pos[2] - p[2]) < 0.35) relight(sim, ht);
    }
    // the bow: the longer you draw (up to 1.2 s), the faster the arrow
    if (this.draw !== undefined) this.draw = Math.min(1.2, this.draw + dt);
    if (this.loose) {
      const k = Math.max(0.25, (this.draw ?? 0) / 1.2);
      const v = 15 + 45 * k;
      const from = [head[0] + aimFwd.x * 0.5, head[1] - 0.05 + aimFwd.y * 0.5, head[2] + aimFwd.z * 0.5];
      sim.shootArrow(from, [aimFwd.x * v, aimFwd.y * v, aimFwd.z * v]);
      this.sound.bow?.();
      this.loose = false;
      this.draw = undefined;
    }
    // Z: a shout (an animal coming at you hears it: sim/fear.js shoutNear; the guards too)
    if (this.shoutNow) {
      this.shoutNow = false;
      emitSound(w, { pos: head.slice(), loudness_dB: 90, kind: 'shout', source: 'player' });
      w.events.push({ type: 'shout', pos: head.slice(), time: w.time, name: 'you: "Hey! Get back!"', voice: playerVoice(), by: 'you' });
      this.say('“Hey! Get back!”', 1.5);
    }
    // where you are, for the enemies (they see your head)
    sim.ai.player = this.downed ? null : { p: [this.pos.x, this.pos.y, this.pos.z], head, moving: this.moving, health: this.health, lightOn: !!(this.lampOn || this.flashLit), beam: this.flashLit ? w.playerBeam : null, crouch: this.crawl, foot: this.gear().foot, weight: 80 + (this.gear().loadKg ?? this.gear().kg ?? 15), slide: !!this.slide,
      // (under water: hidden from above beyond what the water lets one see, bubbles from a scuba set: ai/perception.js)
      submerged: this.headDepth ?? 0, waterVis: WATER_VIS, bubbles: !!this.bubbles, bubbleSrc: this,
      // (what the animals heed: you swimming (a shark circles), the fire torch going in your hand (a tiger keeps off): sim/fear.js)
      swimming: !!this.swimming, torch: this.tool === 'torch' && !!this.spraying,
      // (your riot gear, where you face: the rioters see whose side you are on: src/world/life/riot.js)
      riotGear: this.riotGear ?? null, dir: [-Math.sin(this.yaw), 0, -Math.cos(this.yaw)],
      // (how you face and go, what is in your hands: a curtain ahead of you at a walk is drawn aside by your hand, sim/clothCut.js)
      faceYaw: Math.atan2(-Math.sin(this.yaw), -Math.cos(this.yaw)), ccHeld: this.ccHeld ?? null,
      // (your body among the others: sim/bodies.js stepBodies pushes you and is pushed by you; moved only where you can stand)
      v: this.bodyVel(dt), mass: 90 + (this.civilian ? 0 : 20), noBody: !!this.flight || !!this.ropeRider,
      moveBy: (dx, dz) => {
        const nx = this.pos.x + dx, nz = this.pos.z + dz;
        if (this.blocked(nx, nz, this.pos.y, this.crawl ? EYE_CRAWL : EYE_STAND)) return false;
        this.pos.x = nx;
        this.pos.z = nz;
        return true;
      } };
    // the rifle: held trigger fires ~9 rounds a second, 30 to a magazine and 4 spare
    // magazines (ammunition is limited, as for the soldiers), R reloads
    // (player/arms.js: the magazine round by round, its cases out, the reload in phases, the launcher,
    // where the sight is; what it says done here, the same in either view)
    if (this.armsEv?.length) this.rifleEvents(sim, w, head, aimFwd);
    // shots that hit you
    this.takeHits(w);
    // and where your lamp's beam lands (a lit spot where it should be dark gives you away)
    if ((this.lampOn || this.flashLit) && !this.downed) {
      if (!sim.ai.lamp || w.time - sim.ai.lamp.time > 0.3) {
        const spot = this.beamSpot(head, [aimFwd.x, aimFwd.y, aimFwd.z], 25);
        sim.ai.lamp = spot ? { from: head.slice(), spot, time: w.time } : null;
      }
    } else sim.ai.lamp = null;
    // a guard noticed the light
    for (const ev of cursor(this, 'walk', { from: 'now' }).read(sim.world)) {
      if (ev.type === 'shockwave' || (ev.type === 'impact' && ev.energy > 500)) this.shake = Math.max(this.shake ?? 0, shakeAt(ev, Math.hypot(ev.pos[0] - head[0], ev.pos[1] - head[1], ev.pos[2] - head[2])));
      if (ev.type === 'lightSeen') this.say('Someone saw your light and is coming to look – L switches the lamp off', 4);
      // a flashbang in view: blinded for a few seconds
      else if (ev.type === 'flashbang' && !this.downed) {
        const d = Math.hypot(ev.pos[0] - head[0], ev.pos[1] - head[1], ev.pos[2] - head[2]);
        if (d < 14 && sim.ai.sees(head, [ev.pos[0], ev.pos[1] + 0.2, ev.pos[2]])) {
          this.flashK = Math.max(this.flashK ?? 0, 1.15 - d / 14);
          // (blind by how you face it, the sim's rule: sim/senses.js)
          flashOn((this.dulled ??= dulledState()), d, this.facingK(ev.pos, head));
          this.say('FLASHBANG – blinded, ears ringing', 3);
        }
        this.bangOnMe(172, d);
      }
      // a close bang: deafened (the world muffled, ringing), the nearest dizzy (sim/senses.js)
      else if (ev.type === 'explosion' && !ev.under && !this.downed) {
        const d = Math.hypot(ev.pos[0] - head[0], ev.pos[1] - head[1], ev.pos[2] - head[2]);
        this.bangOnMe(ev.name === 'grenade' ? 175 : 180, d);
      }
      // the dragon
      else if (ev.type === 'roar' && !this.downed) this.say('A DRAGON ROARS', 2.5);
      else if (ev.type === 'dragonFire' && !this.downed) {
        // its fire is a burning liquid: it sticks to the gear
        this.onFire = Math.max(this.onFire, 25);
        this.hurt(10);
        this.damageMask(0.06);
        this.say('DRAGON FIRE – your gear is burning: crawl (C) to roll it out, or get water on you', 3);
      } else if (ev.type === 'dragonTail' && !this.downed) {
        // its tail's sweep caught you (ai/dragonWalls.js)
        this.hurt(ev.damage ?? 30);
        this.say('THE DRAGON’S TAIL – it knocks you off your feet', 3);
      } else if (ev.type === 'devoured') this.devoured();
      else if (ev.type === 'playerLanded' && !this.downed) {
        this.hurt(ev.damage ?? 0);
        this.say(ev.water ? 'Thrown into the water' : ev.damage > 40 ? 'THROWN – you hit the ground hard' : 'Thrown – you land and roll', 3);
      }
      // the phoenix in the catacombs
      else if (PHOENIX_TEXT[ev.type] && !this.downed) this.say(typeof PHOENIX_TEXT[ev.type] === 'function' ? PHOENIX_TEXT[ev.type](ev, this) : PHOENIX_TEXT[ev.type], 5);
    }
    if (this.throwRequested) {
      this.throwRequested = false;
      this.thrownAt = w.time; // (your figure throws it too, from behind: thirdView)
      const from = [head[0] + aimFwd.x * 0.4, head[1] - 0.1, head[2] + aimFwd.z * 0.4];
      const vel = [aimFwd.x * 9, aimFwd.y * 9 + 2.5, aimFwd.z * 9];
      if (this.nade === 'gas' || this.nade === 'smoke') sim.throwCanister(this.nade, from, vel);
      else if (this.nade === 'stone') sim.throwStone(from, vel, 'player');
      else sim.throwGrenade(from, vel);
    }

    // --- mask overlay
    if (this.el.fog) this.el.fog.style.opacity = String(Math.min(0.85, steam * 40 + Math.max(0, gasT - 60) / 400 + 0.55 * this.donFog + 0.7 * (this.tears ?? 0)));
    if (this.el.heat) this.el.heat.style.opacity = String(heat * (0.6 + 0.4 * Math.sin(w.time * 6)));
    const mins = this.air / Math.max(1, lpm);
    const warn = [];
    // a blowpipe's dart in you (FEAT-240, player/darted.js): slowed, asleep (the screen black, then you wake), poisoned
    const dart = dartedNow(w);
    this.dartPace = dart.pace;
    if (dart.bite > 0) this.hurt(dart.bite);
    if (dart.warn) warn.push(dart.warn);
    if (dart.woke) this.say('You wake: the dart\'s sleep has worn off', 3);
    if (dart.fade > 0 || this.el.dartFade) setDartFade((this.el.dartFade ??= dartFade()), dart.fade);
    if (bar < 55) warn.push('LOW AIR – WITHDRAW');
    if (this.onFire > 0) warn.push('ON FIRE');
    if (this.health < 30) warn.push('HEALTH CRITICAL');
    if (!this.sealed) {
      if (exposure && exposure.smokeC * 6000 > 0.4) warn.push('MASK OFF – BREATHING SMOKE');
      if ((this.tears ?? 0) > 0.05) warn.push('TEAR GAS – MASK ON (M)');
      if (gasT > 60) warn.push('HOT AIR – IT BURNS YOUR AIRWAY');
      if (o2pct < 17) warn.push('LOW OXYGEN');
    }
    if (this.underwater) warn.push('UNDER WATER – MASK AIR ONLY');
    else if (this.swimming) warn.push('DEEP WATER – SWIMMING');
    if (this.inrush > 1.5) warn.push('INRUSHING SEA');
    const ship = sim.world.sea?.ship;
    if (ship) {
      if (ship.foundering) warn.push('SHIP SINKING – GET OUT');
      else if (Math.abs(ship.heelDeg ?? 0) > 2 || (ship.sunk ?? 0) > 0.15)
        warn.push(`LIST ${Math.abs(ship.heelDeg ?? 0).toFixed(0)}° ${(ship.heelDeg ?? 0) > 0 ? 'STARBOARD' : 'PORT'} · SETTLED ${(ship.sunk ?? 0).toFixed(1)} m`);
    }
    if (w.vacuum && (this.cabinP ?? 1) < 0.95) warn.push(`CABIN PRESSURE ${Math.round((this.cabinP ?? 1) * 100)} %`);
    if (gasT > 100) warn.push('HIGH HEAT');
    if (visibility < 1.5 && !this.thermal) warn.push('ZERO VISIBILITY – use T (thermal camera) or crawl (C)');
    // (each with its key as mapped: player/playerHud.js; the weapon panel beside it, drawWeaponHud)
    const kn = (id) => keyName(keyOfWeapon(id));
    const toolLabel = { hose: `${kn('hose')} HOSE`, torch: `${kn('torch')} FIRE TORCH`, grenade: `${kn('grenade')} GRENADE`, ext: `${kn('ext')} EXTINGUISHER ${this.ext ? this.ext.tank.remaining.toFixed(1) : ''}`, reel: `${kn('reel')} HOSE REEL`, bow: `${kn('bow')} BOW${this.draw !== undefined ? ' – drawing ' + Math.round((this.draw / 1.2) * 100) + '%' : ' (fire arrows)'}`, fists: `${kn('fists')} BARE HANDS (G punch · V kick · B throw)`, rifle: `${kn(this.arms?.slot === 'sidearm' ? 'sidearm' : 'primary')} ${({ rifle: 'RIFLE', carbine: 'CARBINE', secondary: 'COMPACT CARBINE', marksman: 'MARKSMAN RIFLE', mg: 'MACHINE GUN', shotgun: 'SHOTGUN', pistol: 'PISTOL' })[this.arms?.gun.kind] ?? 'RIFLE'} ${this.arms ? this.arms.hud() : ''}${this.arms?.bulletCam ? ' · BULLET CAM' : ''}${this.aimK > 0.5 ? ' · AIMING' : ''}` }[this.tool];
    // the mask off: no display in the visor, only what you know (how you are, what you hold);
    // no firefighter's kit at all (a city's places): a passenger's readout (the train you are on:
    // player/trainRide.js), your health only when you are hurt, what is wrong round you
    const bare = this.maskK < 0.6;
    this.el.hud.classList.toggle('bare', bare);
    if (this.civilian) {
      const ride = riderReadout(this, w);
      const wc = warn.filter((s) => !/MASK|AIR\b|CYLINDER/.test(s));
      this.el.hud.innerHTML = `
      ${this.health < 99 ? `<div class="bars"><span>HEALTH</span><div class="air"><div class="fill" style="width:${this.health.toFixed(0)}%;background:${this.health < 30 ? '#ff4a3a' : this.health < 60 ? '#ffb13a' : '#5fb8ff'}"></div></div></div>` : ''}
      ${ride ? `<div class="row"><span>${ride}</span></div>` : ''}
      ${wc.length ? `<div class="warn">${wc.join(' · ')}</div>` : ''}
      ${w.time < this.messageUntil ? `<div class="msg">${this.message}</div>` : ''}`;
    } else if (bare) {
      this.el.hud.innerHTML = `
      <div class="bars"><span>HEALTH</span><div class="air"><div class="fill" style="width:${this.health.toFixed(0)}%;background:${this.health < 30 ? '#ff4a3a' : this.health < 60 ? '#ffb13a' : '#5fb8ff'}"></div></div></div>
      <div class="row"><span>MASK OFF · M to put it on</span><span>[${toolLabel}]</span></div>
      ${warn.length ? `<div class="warn">${warn.join(' · ')}</div>` : ''}
      ${w.time < this.messageUntil ? `<div class="msg">${this.message}</div>` : ''}`;
    } else this.el.hud.innerHTML = `
      <div class="bars"><span>AIR</span><div class="air"><div class="fill" style="width:${(bar / 3).toFixed(0)}%;background:${bar < 55 ? '#ff4a3a' : bar < 120 ? '#ffb13a' : '#5fd86b'}"></div></div>
      <span>HEALTH</span><div class="air"><div class="fill" style="width:${this.health.toFixed(0)}%;background:${this.health < 30 ? '#ff4a3a' : this.health < 60 ? '#ffb13a' : '#5fb8ff'}"></div></div>
      <span>VISOR</span><div class="air"><div class="fill" style="width:${(this.mask * 100).toFixed(0)}%;background:${this.mask < 0.3 ? '#ff4a3a' : '#c8c8c8'}"></div></div></div>
      <div class="row"><span>AIR ${bar.toFixed(0)} bar · ${mins.toFixed(0)} min</span><span>GAS ${gasT.toFixed(0)} °C</span><span>VIS ${visibility >= 99 ? '>99' : visibility.toFixed(1)} m</span><span>${this.crawl ? 'CRAWLING' : 'STANDING'}</span><span>[${toolLabel}]</span><span>O₂ ${o2pct.toFixed(1)} %</span></div>
      ${warn.length ? `<div class="warn">${warn.join(' · ')}</div>` : ''}
      ${w.time < this.messageUntil ? `<div class="msg">${this.message}</div>` : ''}`;
    if (this.el.burn) this.el.burn.style.opacity = this.onFire > 0 ? String(0.55 + 0.25 * Math.sin(w.time * 20)) : '0';
    this.drawVisor(sim, cam, sigma);
    this.drawWeaponHud(w);

    // --- sound
    let jet = null;
    for (const ht of w.heaters) if (ht.jet && ht.on && ht.label !== 'torch' && !(ht.start !== undefined && w.time < ht.start)) jet = { pos: ht.pos, power: ht.power };
    if (this.torching) jet = { pos: this.torchPos, power: 6e4 };
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const fl = v.fireLight;
    // your senses dulled (sim/senses.js) and a spell's circle while you aim it (ai/magic.js)
    const dull = this.stepSenses(dt, sim, head);
    this.stepSpellAim(sim);
    this.sound.update({
      listener: { pos: head, forward: [fwd.x, fwd.y, fwd.z], up: [up.x, up.y, up.z] },
      deaf: dull ? { k: dull.deafNow ?? 0, ring: dull.ring ?? 0 } : null,
      world: w, // the space around you: reverb, echoes, walls between (audio/roomReverb.js)
      fire: sim.stats.hrr > 0 ? { pos: [fl.position.x, fl.position.y, fl.position.z], hrr: sim.stats.hrr } : null,
      // the fire per region, from the simulation (sim/fireAudio.js), and what carries the sound
      fireSources: sim.fireAudio?.sources,
      fireVersion: sim.fireAudio?.version,
      wind: { speed: sim.weather?.windSpeed ?? 0 },
      rain: sim.weather?.rain ?? 0,
      // the alarms sounding (sim/alarms.js), and the sirens of the city's police cars and fire engines on a call (src/world/life/police.js)
      alarms: [...(w.alarms ?? []).filter((A) => A.active), ...(w.city && !w.city.view ? w.city.cars.filter((c) => c.siren || (c.emergency && c.state === 'drive' && c.kind === 'fire')).map((c) => ({ p: [c.x, w.city.S.y + 1.5, c.z], active: true, sound: 'siren' })) : [])],
      // the trees round you rustling, the leaves skittering (sim/foliage.js; a few times a second)
      rustle: (this.rustleT = (this.rustleT ?? 0) + 1) % 10 === 0 || !this.rustleV ? (this.rustleV = rustleOf(w, head, sim.weather)) : this.rustleV,
      underwater: !!this.underwater,
      indoors: !!sim.world.vacuum || (this.indoorsT = (this.indoorsT ?? 0) + 1) % 30 === 0 ? (this.indoorsV = roofedAt(sim, head)) : this.indoorsV,
      lineOfSight: (a, b) => sim.ai?.sees ? sim.ai.sees(a, [b[0], b[1] + 0.3, b[2]]) : true,
      jet,
      spraying: this.spraying && locked,
      effort: moving,
      heat,
      airFraction: this.air / AIR_LITRES,
      events: w.events,
      onFire: this.onFire > 0,
      maskLeak: this.maskBurst && this.sealed,
      maskOff: !this.sealed,
      enemies: w.enemies,
      // what the place sounds like from what is in it (audio/ambience.js: birds outdoors by day, the murmur of a crowd; nothing military without it)
      ambience: (this.ambT = (this.ambT ?? 0) - dt) > 0 && this.ambV ? this.ambV : ((this.ambT = 2), (this.ambV = sceneAmbience(w, { listener: head, indoors: this.indoorsV, hour: sim.weather?.time, ground: MATERIALS[w.mat[w.voxelAt(this.pos.x, this.pos.y - w.h * 0.5, this.pos.z)] ?? 0]?.name, rain: sim.weather?.rain, wind: sim.weather?.windSpeed }))),
      dragons: w.dragons,
      phoenixes: w.phoenixes,
      // the helicopters: rotor, tail rotor, turbine from each one's state (audio/heliSound.js)
      helis: (w.helis ?? []).map((s) => s.ai).filter(Boolean),
      // the boats: motor, hull, oars, sail from each one's state (audio/boatSound.js)
      boats: (w.floats ?? []).filter((f) => f.row),
      // the cars: engine, tyres, wind from each one's state (audio/carSound.js)
      cars: w.cars ?? [],
      smithies: w.smithies ?? [], // the quench's sizzle, the bellows' whoosh (audio/smithSound.js)
      sprinkler: nearestSprinkler(w, head),
      // the king's feast: the hall's chatter, the minstrels (sim/feast.js)
      feast: (() => {
        const F = (w.feasts ?? []).find((q) => q.state === 'on' && Math.hypot(q.jester.p[0] - head[0], q.jester.p[2] - head[2]) < 40);
        const mn = F?.people?.find((P) => P.role === 'minstrel')?.e;
        return F ? { pos: F.jester.p, music: mn ? { pos: mn.p } : null } : null;
      })(),
      // a climbing gym: its people's voices, the music from its speakers (sim/climbGym.js)
      gym: (() => {
        const G = (w.climbGyms ?? []).find((q) => q.people?.length && Math.hypot(q.nodes.aisleC[0] - head[0], q.nodes.aisleC[2] - head[2]) < 45);
        return G ? { pos: G.nodes.aisleC, n: G.people.length, music: G.closed ? null : { pos: [G.nodes.aisleC[0], G.nodes.aisleC[1] + 9, G.nodes.aisleC[2]] } } : null;
      })(),
      // the castle's fountain: its jets splashing into the pond (sim/castleCourt.js)
      fountain: (() => {
        const F = fountainNear(w, head, 30);
        return F?.on && F.spouts?.[1]?.land ? { pos: F.spouts[1].land, rate: F.spouts.reduce((a, q) => a + q.rate, 0) } : null;
      })(),
      inflow: sim.stats.flooding ? { pos: this.breachPos(w), rate: sim.stats.flooding } : null,
    });
  }
}

/** Under a roof (2.2-10 m above the head): the wind and rain are muffled. */
function roofedAt(sim, p) {
  for (let y = p[1] + 0.8; y < p[1] + 10; y += sim.world.h) if (sim.ai?.solidAt?.(p[0], y, p[2])) return true;
  return false;
}

/** What the walk-through says when the phoenix (ai/phoenix.js) does something. */
const PHOENIX_TEXT = {
  phoenixCalls: (ev, walk) => `A PHOENIX is locked in this cell, calling to you. ${walk.carriedKeys?.has('dungeon') ? "Open the gate with the jailer's key (E)" : 'The jailer on the round outside carries the key'}`,
  phoenixFreed: 'THE PHOENIX IS OUT – lead it to the entrance stairs. Guards will shoot at its light',
  phoenixWaits: (ev) => `The phoenix cannot open doors: open ${ev.door ?? 'the door'} for it`,
  phoenixBurns: 'THE PHOENIX BURSTS INTO FLAME – it will rise again from its ashes',
  phoenixReborn: 'The phoenix rises from its ashes',
  phoenixEscape: 'The phoenix sees the way out and flies up the stairs…',
  phoenixFree: 'THE PHOENIX IS FREE – it has risen out of the catacombs into the open sky',
  keysDropped: "The jailer dropped his keys (E to take them)",
};

function nearestSprinkler(w, p) {
  let best = null;
  let bd = Infinity;
  for (const s of w.sprinklers) {
    if (!s.active) continue;
    const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]);
    if (d < bd) {
      bd = d;
      best = s.p;
    }
  }
  return best;
}
