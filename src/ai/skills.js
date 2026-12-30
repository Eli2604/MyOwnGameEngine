import { allows as weaponAllows, handKind, whyNot as weaponWhyNot } from './weapons.js';
import { ARCHETYPES } from './archetypes.js';

/**
 * A human's skill tree: what he has learnt to do.
 *
 * Disciplines (military, kung-fu, capoeira, grappling, kendo, swim, jump, parkour, magic, cloak, equipment, vehicles, tracking, ...),
 * each of nodes; a node unlocks acts (clip and move names: the ones ai/weapons.js, ai/parkour.js,
 * ai/evade.js, ai/melee.js and the rest already use) and may need other nodes first. Its tier
 * (1 basic … 4 master) is what it costs and how experienced it makes him.
 *
 * `m.skills`: the node ids he has (an array, as a scene stores it). A man without one (every
 * soldier before there were trees) can do everything, as before. An archetype (ai/archetypes.js)
 * starts with its disciplines' nodes up to its level (`presetTree`).
 *
 * `can(m, act)`: may he do it now: the weapon in his hands allows it (ai/weapons.js), he has
 * learnt it, and his body lets him (crawling: only what is done lying down; a bad wound to an
 * arm: no two-handed act). `whyNot(m, act)` says which. `levelFromTree`: how experienced his tree
 * makes him (recruit, regular, veteran, elite); `proficiency(m, d)`: how far into a discipline.
 */
export const DISCIPLINES = {
  military: {
    label: 'Military',
    icon: '🎖',
    nodes: {
      firearms: { label: 'Firearms', tier: 1, acts: ['fire', 'reload', 'aim', 'proneAim', 'proneShoot', 'crouchAim', 'crouchFire', 'aimWalk'] },
      grenades: { label: 'Grenades', tier: 1, acts: ['grenade', 'throwGrenade'] },
      knife: { label: 'Knife fighting', tier: 1, acts: ['knife', 'stab'] },
      radio: { label: 'Radio', tier: 1, acts: ['radio'] },
      peek: { label: 'Peeking from cover', tier: 2, acts: ['peekWall', 'leanLeft', 'leanRight', 'sliceLeft', 'sliceRight'], requires: ['firearms'] },
      flashbang: { label: 'Flash-bangs', tier: 2, acts: ['flashbang', 'throwFlash'], requires: ['grenades'] },
      gasGrenade: { label: 'Tear gas', tier: 2, acts: ['gasGrenade'], requires: ['grenades'] },
      throwBack: { label: 'A gas canister thrown back (picked up, lobbed at its thrower)', tier: 4, acts: ['throwBack', 'kickCanister'], requires: ['gasGrenade'] },
      medic: { label: 'First aid, carrying the wounded', tier: 2, acts: ['firstAid', 'liftCasualty', 'dragCasualty', 'fireCarry'] },
      stoneThrow: { label: 'Diversion: a thrown stone', tier: 2, acts: ['stoneThrow'] },
      rope: { label: 'Ropes: rappel, fast rope, zipline', tier: 3, acts: ['rappel', 'rappelQuick', 'fastRope', 'zipline'] },
      breach: { label: 'Room breach', tier: 3, acts: ['breach'], requires: ['flashbang'] },
      windowEntry: { label: 'Window entry off a rope (a glass breaker on the pane, or swinging in feet first)', tier: 4, acts: ['windowEntry', 'rappelHold', 'placeBreaker', 'windowSwing'], requires: ['rope'] },
      c4: { label: 'Explosive breach (C4)', tier: 3, acts: ['dropPack', 'placeCharge', 'packOn', 'detonate'], requires: ['grenades'] },
      mirrorPeek: { label: 'A mirror round the corner', tier: 3, acts: ['mirrorPeek'], requires: ['peek'] },
      takedown: { label: 'Takedown from behind', tier: 4, acts: ['takedown', 'throatCut'], requires: ['knife', 'sneak'] },
      // time slowed, the enemy seen through (sim/focus.js)
      focus: { label: 'Hyper-focus: time slows, the enemy seen through', tier: 4, acts: [], requires: ['firearms'] },
    },
  },
  kungfu: {
    label: 'Kung-fu',
    icon: '🥋',
    nodes: {
      strikes: { label: 'Strikes', tier: 1, acts: ['jab', 'cross', 'hook', 'uppercut'] },
      block: { label: 'Blocks and slips', tier: 1, acts: ['block', 'slip'] },
      kicks: { label: 'Kicks', tier: 2, acts: ['frontKick', 'roundKick', 'lowKick'], requires: ['strikes'] },
      flyingKick: { label: 'Flying kick', tier: 4, acts: ['flyingKick'], requires: ['kicks'] },
      // (close combat beyond the blow: ai/closeCombat.js, PLAN3 ES)
      kickTech: { label: 'Push kick, stomp, a weapon kicked away', tier: 2, acts: ['pushKick', 'stomp', 'kickAway'], requires: ['kicks'] },
      // (the martial arts: ai/martialArts.js, PLAN3 FB)
      horseStance: { label: 'Horse stance (ma bu: wide and low)', tier: 1, acts: ['horseStance'] },
      palmStrikes: { label: 'Palm strike, chain punches', tier: 2, acts: ['palmStrike', 'chainPunch'], requires: ['strikes'] },
      kungfuBlocks: { label: 'Deflecting block (tan sao)', tier: 2, acts: ['tanSao'], requires: ['block'] },
      kungfuKicks: { label: 'Side kick, crescent kick', tier: 3, acts: ['sideKick', 'crescentKick'], requires: ['kicks'] },
      kungfuSweeps: { label: 'Low spinning sweep', tier: 3, acts: ['dragonSweep'], requires: ['kicks', 'horseStance'] },
      tricking: { label: 'Tricking kicks (tornado, 540, butterfly, 360 hook)', tier: 4, acts: ['tornadoKick', 'kick540', 'butterflyKick', 'hook360'], requires: ['kungfuKicks'] },
    },
  },
  // capoeira (ai/martialArts.js, PLAN3 FB): never still, low, the kicks spun from the floor
  capoeira: {
    label: 'Capoeira',
    icon: '🤸',
    nodes: {
      ginga: { label: 'Ginga (the sway: its stance and footwork)', tier: 1, acts: ['ginga'] },
      esquiva: { label: 'Esquiva (under a blow)', tier: 1, acts: ['esquiva'], requires: ['ginga'] },
      au: { label: 'Aú (the cartwheel)', tier: 2, acts: ['au'], requires: ['ginga'] },
      capoeiraKicks: { label: 'Martelo, armada', tier: 2, acts: ['martelo', 'armada'], requires: ['ginga'] },
      rasteira: { label: 'Rasteira (the sweep)', tier: 3, acts: ['rasteira'], requires: ['esquiva'] },
      compasso: { label: 'Meia lua de compasso', tier: 4, acts: ['meiaLua'], requires: ['capoeiraKicks', 'au'] },
    },
  },
  grappling: {
    label: 'Grappling',
    icon: '🤼',
    nodes: {
      clinch: { label: 'Clinch', tier: 1, acts: ['clinch'] },
      throws: { label: 'Throws and sweeps', tier: 2, acts: ['hipThrow', 'shoulderThrow', 'footSweep'], requires: ['clinch'] },
      escape: { label: 'Escapes', tier: 2, acts: ['escape'], requires: ['clinch'] },
      choke: { label: 'Chokes', tier: 3, acts: ['choke'], requires: ['clinch'] },
      // (ai/closeCombat.js, PLAN3 ES: disarms, takedowns, the ground, the counters)
      takedowns: { label: 'Tackle, double-leg takedown', tier: 2, acts: ['tackle', 'doubleLeg'], requires: ['clinch'] },
      groundControl: { label: 'Pinning, turning a man over', tier: 3, acts: ['pin', 'turnOver'], requires: ['takedowns'] },
      disarms: { label: 'Disarms (wrist lock, forearm strike, kick, holster strip)', tier: 3, acts: ['wristLock', 'forearmStrike', 'kickDisarm', 'holsterStrip'], requires: ['clinch'] },
      counters: { label: 'Counters (sprawl, hip block, catching a kick, wrist escape)', tier: 4, acts: ['sprawl', 'hipBlock', 'catchKick', 'wristEscape'], requires: ['clinch'] },
    },
  },
    kendo: {
    label: 'Kendo / swordsmanship',
    icon: '⚔',
    nodes: {
      guard: { label: 'Guard', tier: 1, acts: ['swordGuard'] },
      cut: { label: 'Cuts', tier: 1, acts: ['cut'] },
      thrust: { label: 'Thrusts', tier: 2, acts: ['thrust'], requires: ['guard'] },
      parry: { label: 'Parries', tier: 3, acts: ['parry'], requires: ['guard'] },
      quickDraw: { label: 'The quick draw (iaijutsu)', tier: 4, acts: ['quickDraw'], requires: ['cut'] },
      // (the Agent tab's kit, PLAN3 EV: ai/agentKit.js HAND_WEAPONS throw and dual)
      throwBlade: { label: 'Throwing a blade (a dagger, a hand axe, a spear)', tier: 3, acts: ['throwBlade'], requires: ['cut'] },
      dualWield: { label: 'Two weapons at once (two short swords, katana and wakizashi, sword and dagger)', tier: 4, acts: ['dualWield'], requires: ['parry'] },
    },
  },
  // the ninja (shuriken thrown again and again from a pouch, a blowpipe's silent darts, silent steps, walls run; its acts are its own
  // names, so ACT_NODE keeps them here and not in cloak or parkour, which the ninja also learns)
  ninja: {
    label: 'Ninja',
    icon: '🥷',
    nodes: {
      shuriken: { label: 'Shuriken (the throwing star, thrown again and again)', tier: 2, acts: ['throwShuriken'] },
      silentStep: { label: 'Silent step (no sound on soft ground)', tier: 2, acts: ['silentStep'], requires: ['shuriken'] },
      wallClimb: { label: 'Wall climb (up a wall by hands and feet)', tier: 3, acts: ['wallClimb'], requires: ['shuriken'] },
      rapidThrow: { label: 'Rapid throw (a fan of shuriken, one after another)', tier: 4, acts: ['rapidThrow'], requires: ['shuriken'] },
      // (FEAT-239: the blowpipe, its rig file public/examples/rigs/blowpipe.rig.json; ai/blowpipe.js, sim/darts.js)
      blowpipe: { label: 'Blowpipe (a dart blown without a sound, its tip a sedative)', tier: 2, acts: ['blowpipe', 'blowTake', 'blowShot'] },
    },
  },
  swim: {
    label: 'Swim',
    icon: '🌊',
    nodes: {
      swim: { label: 'Swimming', tier: 1, acts: ['swim'] },
      dive: { label: 'Diving', tier: 2, acts: ['dive'], requires: ['swim'] },
      ditchGear: { label: 'Ditching gear in the water', tier: 2, acts: ['ditchGear'], requires: ['swim'] },
    },
  },
  jump: {
    label: 'Jump',
    icon: '🦘',
    nodes: {
      jump: { label: 'Jumping', tier: 1, acts: ['jump'] },
      drop: { label: 'Drops', tier: 1, acts: ['dropDown'] },
      dropRoll: { label: 'Landing roll', tier: 2, acts: ['dropRoll'], requires: ['drop'] },
      longJump: { label: 'Long jump', tier: 3, acts: ['longJump'], requires: ['jump'] },
    },
  },
  parkour: {
    label: 'Parkour',
    icon: '🧗',
    nodes: {
      vault: { label: 'Vaults', tier: 1, acts: ['vaultSide', 'vaultStep'] },
      roll: { label: 'Rolls', tier: 1, acts: ['rollLeft', 'rollRight', 'rollForward'] },
      dive: { label: 'Dive into cover', tier: 2, acts: ['diveProne'] },
      mantle: { label: 'Mantle', tier: 2, acts: ['mantle'] },
      speedVault: { label: 'Speed vault', tier: 2, acts: ['vaultSpeed'], requires: ['vault'] },
      slide: { label: 'Slide into cover', tier: 2, acts: ['slideCover'] },
      climbJump: { label: 'Jump and climb', tier: 3, acts: ['climbJump'], requires: ['mantle'] },
      rockClimb: { label: 'Rock climbing', tier: 3, acts: ['rockClimb'], requires: ['climbJump'] },
      // (on the rock: ai/climb.js, player/climb.js)
      crimping: { label: 'Crimps and pockets', tier: 3, acts: ['crimp'], requires: ['rockClimb'] },
      overhangs: { label: 'Overhangs', tier: 4, acts: ['overhangClimb'], requires: ['rockClimb'] },
      dyno: { label: 'Dyno (a jump for a hold)', tier: 4, acts: ['dyno'], requires: ['rockClimb'] },
      wallRun: { label: 'Wall run', tier: 4, acts: ['wallRun'], requires: ['climbJump'] },
      // (the wall moves: ai/wallMoves.js, PLAN3 FB)
      ticTac: { label: 'Tic-tac (off one wall to another, to a ledge)', tier: 3, acts: ['ticTac'], requires: ['climbJump'] },
      catLeap: { label: 'Cat leap (a jump to a ledge, the climb-up)', tier: 3, acts: ['catLeap'], requires: ['climbJump'] },
      wallFlip: { label: 'Wall flip', tier: 4, acts: ['wallFlip'], requires: ['wallRun'] },
    },
  },
  magic: {
    label: 'Magic',
    icon: '✨',
    nodes: {
      gust: { label: 'Gust', tier: 1, acts: ['gust'] },
      fireBolt: { label: 'Fire bolt', tier: 2, acts: ['fireBolt'] },
      ward: { label: 'Ward (a wall of mist)', tier: 2, acts: ['ward'] },
      telekinesis: { label: 'Telekinesis', tier: 2, acts: ['telekinesis'] },
      blink: { label: 'Blink', tier: 3, acts: ['blink'], requires: ['ward'] },
      // unseen (ai/magic.js castInvisibility: a shimmer moving, all but gone still; heat and a dog's nose find him)
      invisibility: { label: 'Invisibility (cost 40, 20 s)', tier: 3, acts: ['invisibility'], requires: ['ward'] },
      // a doorway of a wall (a door, a floor) made fluid for a while: walked, thrown and shot through as water (sim/passThrough.js)
      passThrough: { label: 'Pass through a wall (cost 30, 14 s)', tier: 3, acts: ['passThrough'], requires: ['blink'] },
      telekinesisPerson: { label: 'Telekinesis on people', tier: 4, acts: ['telekinesisPerson'], requires: ['telekinesis'] },
      // the spell book (ai/bookMagic.js): pull loose things into the book till they vanish, or the push that sends them the other way; a bubble round himself
      bookPull: { label: 'Spell book: pull objects in, vanish them (cost 25, 3 s)', tier: 3, acts: ['bookPull'], requires: ['telekinesis'] },
      forcePush: { label: 'Force push (cost 25, 4 s)', tier: 3, acts: ['forcePush'], requires: ['telekinesis'] },
      shield: { label: 'Shield round himself (cost 35, 12 s)', tier: 3, acts: ['shield'], requires: ['bookPull', 'ward'] },
      windStorm: { label: 'Storm wind (cost 40, 25 s)', tier: 2, acts: ['windStorm'], requires: ['gust'] },
      fogCall: { label: 'Call the fog (cost 35, 25 s)', tier: 2, acts: ['fogCall'], requires: ['ward'] },
      clearSky: { label: 'Clear the sky (cost 40, 30 s)', tier: 2, acts: ['clearSky'], requires: ['gust'] },
      rainCall: { label: 'Call the rain (cost 45, 30 s)', tier: 3, acts: ['rainCall'], requires: ['windStorm'] },
      snowCall: { label: 'Call the snow (cost 50, 40 s)', tier: 3, acts: ['snowCall'], requires: ['rainCall'] },
      hailCall: { label: 'Call the hail (cost 55, 40 s)', tier: 4, acts: ['hailCall'], requires: ['rainCall'] },
      timeShift: { label: 'Turn the day: dawn, noon, dusk, night (cost 60, 60 s)', tier: 4, acts: ['timeShift'], requires: ['clearSky'] },
      // gravity and time zones (ai/zoneMagic.js: a zone on a point or round him, radius and duration by skill)
      dispel: { label: 'Dispel a zone (cost 15, 3 s)', tier: 2, acts: ['dispel'], requires: ['ward'] },
      weightless: { label: 'Weightless (cost 30, 12 s)', tier: 2, acts: ['weightless'], requires: ['telekinesis'] },
      light: { label: 'Light gravity (cost 20, 10 s)', tier: 2, acts: ['light'], requires: ['telekinesis'] },
      heavy: { label: 'Heavy gravity (cost 30, 12 s)', tier: 3, acts: ['heavy'], requires: ['light'] },
      lift: { label: 'Lift (cost 35, 14 s)', tier: 3, acts: ['lift'], requires: ['weightless'] },
      well: { label: 'Gravity well (cost 40, 16 s)', tier: 4, acts: ['well'], requires: ['heavy'] },
      push: { label: 'Gravity push (cost 35, 14 s)', tier: 4, acts: ['push'], requires: ['lift'] },
      slow: { label: 'Slow time (cost 35, 15 s)', tier: 3, acts: ['slow'], requires: ['blink'] },
      haste: { label: 'Haste (cost 35, 18 s)', tier: 3, acts: ['haste'], requires: ['slow'] },
      stasis: { label: 'Stasis (cost 50, 25 s)', tier: 4, acts: ['stasis'], requires: ['slow'] },
    },
  },
  cloak: {
    label: 'Cloak (stealth)',
    icon: '🥷',
    nodes: {
      sneak: { label: 'Sneaking', tier: 1, acts: ['sneak'] },
      camouflage: { label: 'Camouflage', tier: 2, acts: ['camouflage'] },
      shadow: { label: 'Hiding in shadow', tier: 3, acts: ['hideInShadow'], requires: ['sneak'] },
    },
  },
  // the sniper's branch (user, 2026-11-28: "A sniper is a kind of human, which can handle sniper rifle
  // gear"): not in any archetype's own list, so only a man given it has it (the Sniper agent:
  // ai/agents.js); the scope, the breath held (ai/sway.js), the bipod, the ghillie suit (ai/loadout.js)
  marksman: {
    label: 'Marksman (sniper)',
    icon: '🎯',
    nodes: {
      sniperRifle: { label: 'The sniper rifle (long single shots)', tier: 2, acts: ['sniperRifle'], requires: ['firearms'] },
      sniperScope: { label: 'The telescopic sight: zoom, the mil-dot reticle, range and wind', tier: 2, acts: ['sniperScope', 'scopeZoom'], requires: ['sniperRifle'] },
      bipod: { label: 'The bipod (prone, rested)', tier: 2, acts: ['bipod'], requires: ['sniperRifle'] },
      breathControl: { label: 'Breath control: the reticle steadied for a shot', tier: 3, acts: ['holdBreath'], requires: ['sniperScope'] },
      ghillie: { label: 'The ghillie suit (hard to see in the green)', tier: 3, acts: ['ghillie'], requires: ['sniperRifle', 'camouflage'] },
    },
  },
  equipment: {
    label: 'Equipment',
    icon: '🎒',
    nodes: {
      armour: { label: 'Armour', tier: 1, acts: ['armour'] },
      mask: { label: 'Gas mask', tier: 1, acts: ['mask'] },
      nvg: { label: 'Night vision, thermals', tier: 2, acts: ['nvg'] },
      headcam: { label: 'Helmet camera', tier: 2, acts: ['headcam'] },
      heavyArmour: { label: 'Heavy armour', tier: 3, acts: ['heavyArmour'], requires: ['armour'] },
    },
  },
  // driving and riding (ai/riding.js: he takes the wheel or the bars only of what he has learnt;
  // sim/bikeDynamics.js, operator/rig.js bikeClipPose)
  vehicles: {
    label: 'Vehicles',
    icon: '🏍',
    nodes: {
      bicycle: { label: 'Cycling', tier: 1, acts: ['rideBicycle', 'bikePedal'] },
      car: { label: 'Driving a car', tier: 1, acts: ['driveCar', 'carDrive'] },
      horse: { label: 'Riding a horse', tier: 1, acts: ['rideHorse'] },
      motorcycle: { label: 'Riding a motorcycle', tier: 2, acts: ['rideMotorcycle', 'bikeRide', 'bikeMount', 'bikeFootDown'], requires: ['bicycle'] },
      offroad: { label: 'Off road: standing on the pegs', tier: 2, acts: ['offroad', 'bikeStand'], requires: ['motorcycle'] },
      stunt: { label: 'Stunts: the vault onto a moving bike, wheelies, jumps', tier: 3, acts: ['bikeVault', 'wheelie', 'bikeWheelie', 'bikeJump'], requires: ['motorcycle'] },
      shootWhileRiding: { label: 'Shooting from the saddle', tier: 3, acts: ['shootRiding', 'bikeAim', 'bikeShoot'], requires: ['motorcycle', 'firearms'] },
      // (FEAT-456: the top of a driver's tree who is no soldier, the civilian's elite)
      advancedDriving: { label: 'Advanced driving (the handbrake turn, the J-turn, a skid caught)', tier: 4, acts: ['handbrakeTurn', 'jTurn'], requires: ['car'] },
    },
  },
  // climbing (FEAT-456 WP-SKILLDOOR: the climber's own discipline, ai/archetypes.js climber; on the rock and in the gym:
  // sim/climbGym.js, ai/climbAI.js, ai/topRope.js). The moves on the holds are the parkour discipline's (rockClimb,
  // crimping, overhangs, dyno), which the climber has too; these are the rest of the sport. Its acts are the gym's clips
  // (chalkUp, tieIn, belay) and names of its own.
  climbing: {
    label: 'Climbing',
    icon: '🪢',
    nodes: {
      chalkUp: { label: 'Chalking up, a route read from its foot', tier: 1, acts: ['chalkUp', 'readRoute'] },
      bouldering: { label: 'Bouldering: a problem climbed, dropped off onto the mats', tier: 1, acts: ['boulder', 'dropToMat'] },
      tieIn: { label: 'Tying in (a figure eight), the partner checked', tier: 1, acts: ['tieIn', 'partnerCheck'] },
      belaying: { label: 'Belaying: the rope taken in, a fall held, lowered off', tier: 2, acts: ['belay', 'lowerOff'], requires: ['tieIn'] },
      abseil: { label: 'Abseiling down a face', tier: 2, acts: ['abseil'], requires: ['tieIn'] },
      leadClimbing: { label: 'Leading: the rope clipped into the quickdraws as he goes, a lead fall', tier: 3, acts: ['leadClimb', 'clipRope'], requires: ['belaying', 'rockClimb'] },
      training: { label: 'Training: the hangboard, the campus board, the system board', tier: 3, acts: ['hangboard', 'campus'] },
      multiPitch: { label: 'Multi-pitch: an anchor built, the second brought up, the rope pulled through', tier: 4, acts: ['buildAnchor', 'bringUp', 'pullRope'], requires: ['leadClimbing'] },
    },
  },
  // a vehicle's or a ship's crew at their posts (ai/crewSkills.js: who takes which post, how well
  // he does it: the reload, the lay, the helm, the sails, the damage party). Not in any
  // archetype's own list: a man is given them (an agent's tree, a ship's crew rated, the Story's
  // training: ai/training.js).
  crew: {
    label: 'Crew posts',
    icon: '⚓',
    nodes: {
      helm: { label: 'The helm (steering a ship, a boat: holding a course)', tier: 1, acts: ['takeHelm'] },
      seamanship: { label: 'Seamanship: aloft, the sails set and furled, the yards braced', tier: 1, acts: ['goAloft'] },
      gunnery: { label: 'Gunlaying (a ship\'s gun, a tank\'s, a mounted gun)', tier: 2, acts: ['layGun'] },
      loading: { label: 'Loading (the powder and shot, a tank\'s rounds)', tier: 1, acts: ['loadGun'] },
      tankDriving: { label: 'Driving a tank (the tracks, the gears, the short halt)', tier: 2, acts: ['driveTank'], requires: ['car'] },
      command: { label: 'Commanding a crew (the targets called, the posts kept)', tier: 3, acts: ['commandCrew'], requires: ['radio'] },
      damageControl: { label: 'Damage control: holes plugged, lines spliced, wreckage cut away, the pumps', tier: 2, acts: ['plugHole', 'spliceLine', 'cutAway'] },
      fireParty: { label: 'Fighting a fire aboard (buckets, wet swabs, the hoses)', tier: 1, acts: ['fightFire'] },
    },
  },
  // search and rescue (PLAN3 FR): a rescuer's own; the casualty's care and carries are the military's medic node (its
  // acts are one node's each); a dog's handler works the dog (sim/dogs.js commandDog). Not in any archetype's own list.
  rescue: {
    label: 'Search and rescue',
    icon: '⛑',
    nodes: {
      searchRubble: { label: 'Searching a building or rubble: room by room, calling, listening, marking', tier: 1, acts: ['searchRubble', 'markSearched'] },
      triage: { label: 'Triage: the casualties found sorted by how urgent', tier: 2, acts: ['triage'], requires: ['medic'] },
      dogHandling: { label: 'Handling a search dog: sent to search, its indication read, called back', tier: 2, acts: ['commandDog', 'sendDog'], requires: ['searchRubble'] },
      rescueCommand: { label: 'Leading a rescue team: the search split, the way out kept, the radio', tier: 3, acts: ['leadRescue'], requires: ['searchRubble', 'radio'] },
    },
  },
  // tracking (FEAT-338): reading the path another left and following it (sim/tracking.js, the one core every agent
  // uses: its sign sources, src/files/rules/tracking.json). Each node a source he reads; his proficiency here how far
  // off and how faint. A man without a tree reads the trodden grass as before; a dog its scent by its own tracking
  // skill, a beast by its nose. Archetypes: the horse archer (a hunter of the steppe) high, the ninja and the
  // soldier some (ai/archetypes.js extra).
  tracking: {
    label: 'Tracking',
    icon: '🐾',
    nodes: {
      trailTrace: { label: 'Trail trace: trodden grass read and followed', tier: 1, acts: ['readTrail'] },
      trackTrace: { label: 'Track trace: footprints, paw and hoof prints in mud, sand, soil and snow', tier: 2, acts: ['readTracks'], requires: ['trailTrace'] },
      bloodTrace: { label: 'Blood trace: the drops of a wounded man followed', tier: 2, acts: ['readBlood'], requires: ['trailTrace'] },
      brushTrace: { label: 'Brush trace: twigs broken where someone pushed through', tier: 2, acts: ['readBrush'], requires: ['trailTrace'] },
      castLost: { label: 'Casting round for a lost trail (ahead, to either side, wider)', tier: 3, acts: ['castLost'], requires: ['trackTrace'] },
      scentTrace: { label: 'Scent trace (a man\'s nose: weak beside a dog\'s)', tier: 4, acts: ['readScent'], requires: ['trackTrace'] },
    },
  },
  // the bow (sim/explosions.js the fire arrow: it sticks and sets alight; a ship's deck and sails: src/vehicles/ship/parts.js)
  archery: {
    label: 'Archery',
    icon: '🏹',
    nodes: {
      bow: { label: 'The bow', tier: 1, acts: ['shootBow'] },
      fireArrows: { label: 'Fire arrows (lit, loosed at a deck, a sail, a thatch)', tier: 2, acts: ['fireArrow'], requires: ['bow'] },
      volley: { label: 'Volleys (loosed together, high, onto an area)', tier: 3, acts: ['volley'], requires: ['bow'] },
    },
  },
  // close-order drill and the historic formations (ai/formations.js, sim/formations.js): who stands
  // where (the best in front), who holds when the arrows come, who breaks
  drill: {
    label: 'Drill (close order, the formations)',
    icon: '🛡',
    nodes: {
      closeOrder: { label: 'Close order: forming, dressing the ranks, the step', tier: 1, acts: ['formUp', 'marchInStep'] },
      shieldWall: { label: 'The shield wall (shields locked edge to edge)', tier: 2, acts: ['shieldFront', 'shieldHigh'], requires: ['closeOrder'] },
      testudo: { label: 'The testudo (shields front, sides and overhead; a gap filled)', tier: 3, acts: ['shieldOver', 'shieldSide', 'shieldBack'], requires: ['shieldWall'] },
      pilum: { label: 'The pilum (ranks opened, thrown, closed again)', tier: 2, acts: ['pilumThrow'], requires: ['closeOrder'] },
      pikeDrill: { label: 'Pike drill (levelled by the first five ranks; the wheel)', tier: 2, acts: ['pikeLevel', 'pikeUp'], requires: ['closeOrder'] },
      pikeSquare: { label: 'The pike square (closed to face every side against horse)', tier: 3, acts: ['pikeSquare'], requires: ['pikeDrill'] },
      horseArchery: { label: 'Horse archery (the loop, the feigned retreat, the Parthian shot)', tier: 4, acts: ['horseBow', 'horseBowBack'], requires: ['horse', 'bow'] },
      command: { label: 'Command of a formation (a centurion: the orders given, the line held)', tier: 4, acts: ['giveOrder'], requires: ['closeOrder'] },
    },
  },
};

export const DISCIPLINE_KEYS = Object.keys(DISCIPLINES);
/** Every node by its id: { id, d (its discipline), label, tier, acts, requires }. */
export const NODES = {};
/** The node an act belongs to (an act in none: anyone can do it: walk, run, crouch, side step, crawl...). */
export const ACT_NODE = {};
for (const [d, D] of Object.entries(DISCIPLINES))
  for (const [id, N] of Object.entries(D.nodes)) {
    NODES[id] = { id, d, ...N, requires: N.requires ?? [] };
    for (const a of N.acts) ACT_NODE[a] = id;
  }

const LEVEL_TIER = { recruit: 1, regular: 2, veteran: 3, elite: 4 };
export const TREE_LEVELS = Object.keys(LEVEL_TIER);

/** The tree an archetype starts with at a level: its disciplines' nodes up to the level's tier (and what they need). */
export function presetTree(archetype = 'soldier', level = 'regular') {
  const A = ARCHETYPES[archetype] ?? ARCHETYPES.soldier;
  const top = LEVEL_TIER[level] ?? 2;
  const out = new Set();
  for (const d of A.skills) for (const [id, N] of Object.entries(DISCIPLINES[d]?.nodes ?? {})) if (N.tier <= top) out.add(id);
  for (const id of A.extra ?? []) if (NODES[id] && NODES[id].tier <= Math.max(top, 1)) out.add(id);
  return closeTree([...out]);
}

/** A tree with what its nodes need dropped where that is missing (a node without its prerequisite does not count). */
export function closeTree(ids) {
  const have = new Set(ids.filter((id) => NODES[id]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...have])
      if (!NODES[id].requires.every((r) => have.has(r))) {
        have.delete(id);
        changed = true;
      }
  }
  return [...have];
}

/** Points: the tiers of the nodes he has (a custom node: its cost, ai/customAnims.js). */
export const treePoints = (ids = []) => ids.reduce((s, id) => s + (NODES[id]?.cost ?? NODES[id]?.tier ?? 0), 0);

/** How experienced a tree makes him, for an archetype: the highest level whose preset he (nearly) matches. */
export function levelFromTree(ids, archetype = 'soldier') {
  const pts = treePoints(closeTree(ids ?? []));
  let level = 'recruit';
  for (const L of TREE_LEVELS) if (pts >= treePoints(presetTree(archetype, L)) * 0.9) level = L;
  return level;
}

/** How far into a discipline (0..1: the share of its points he has). */
export function proficiency(m, d) {
  const set = skillSet(m);
  if (!set) return 1;
  const nodes = Object.keys(DISCIPLINES[d]?.nodes ?? {});
  const all = treePoints(nodes);
  return all ? treePoints(nodes.filter((id) => set.has(id))) / all : 0;
}

/** His skills as a set (null: no tree, he can do everything). */
export function skillSet(m) {
  const s = m?.skills;
  if (!s) return null;
  if (s instanceof Set) return s;
  if (m._skillsOf !== s) {
    m._skillsOf = s;
    m._skillSet = new Set(closeTree(s));
  }
  return m._skillSet;
}

/** Has he learnt it? (An act no node holds: anyone can.) */
export function knows(m, act) {
  const node = ACT_NODE[act];
  if (!node) return true;
  const set = skillSet(m);
  if (!set || set.has(node)) return true;
  // (a clip added to a node he has: his own tree's, the Rig's skill tree overlay, ai/agents.js nodeClips)
  for (const [n, L] of Object.entries(m?.nodeClips ?? {})) if (set.has(n) && L.includes(act)) return true;
  return false;
}

/** Acts done lying down (all a man who can only crawl does). */
const LYING = new Set(['crawl', 'proneAim', 'proneShoot', 'fire', 'aim', 'reload', 'radio', 'grenade', 'throwGrenade', 'stab', 'knife', 'firstAid', 'mask']);
/** Acts that need both arms. */
const TWO_HANDED = new Set(['fire', 'reload', 'aim', 'proneAim', 'proneShoot', 'crouchAim', 'crouchFire', 'aimWalk', 'mantle', 'climbJump', 'rockClimb', 'rappel', 'rappelQuick', 'fastRope', 'zipline', 'clinch', 'hipThrow', 'shoulderThrow', 'choke', 'wristLock', 'doubleLeg', 'turnOver', 'liftCasualty', 'fireCarry']);

/** Does his body let him (his wounds: legs out, he only crawls; an arm out, nothing two-handed)? */
export function bodyAllows(m, act) {
  if (m?.dead) return false;
  if (m?.crawling && !LYING.has(act)) return false;
  // (his limbs as physiology has them, sim/physiology.js; else any wound to an arm)
  const armOut = m?.limbs ? Math.min(m.limbs.armL, m.limbs.armR) <= 0.5 : (m?.wounds?.armL ?? 0) > 0 || (m?.wounds?.armR ?? 0) > 0;
  if (armOut && TWO_HANDED.has(act)) return false;
  return true;
}

/** May he do it now: his weapon allows it, he has learnt it, his body lets him. */
export function can(m, act) {
  return weaponAllows(m?.handling ? m.handling : handKind(m ?? {}), act) && knows(m, act) && bodyAllows(m, act);
}

/** Why not (for a message, the rig's greyed buttons): '' when he can. */
export function whyNot(m, act) {
  const wk = m?.handling ? m.handling : handKind(m ?? {});
  if (!weaponAllows(wk, act)) return weaponWhyNot(wk, act);
  if (!knows(m, act)) {
    const N = NODES[ACT_NODE[act]];
    return `Not trained: ${N.label} (${DISCIPLINES[N.d].label})`;
  }
  if (!bodyAllows(m, act)) return m?.crawling ? 'Not while he can only crawl' : 'Not with an arm out of use';
  return '';
}

/** What stands in for an evade move he cannot do (a roll: a side step; a forward roll: a dive into cover). */
const EVADE_FALLBACK = { rollLeft: ['sidestepLeft'], rollRight: ['sidestepRight'], rollForward: ['diveProne'] };
/** The evade move he does for the one wanted, or null (ai/evade.js). */
export function evadeFor(m, want) {
  if (can(m, want)) return want;
  for (const alt of EVADE_FALLBACK[want] ?? []) if (can(m, alt)) return alt;
  return null;
}
