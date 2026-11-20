/**
 * A sailing master's orders for the frigate (src/ship/frigateSim.js), step by step. Given her
 * crew (src/ship/crew.js), his orders go through it (crewHands: crew.order setSail / furl /
 * brace / letGo / weigh): the men act them out and the sails, yards and capstan move only while
 * they haul and heave. Without one (shipHands) they are done through the ship's own controls at
 * fixed hauling rates. The helm (the helmsman) and the boats' tow are his own either way.
 *
 *   const P = new Pilot(ship, { route: [[x, z], ...], anchorAt: [x, z], anchor: 'bower.starboard', crew, letGo });
 *   P.step(dt);       // every step after ship.step (and the crew's step)
 *   P.phase           // 'letGo' | 'riding' | 'weigh' | 'makeSail' | 'cast' | 'sail' | 'home' | 'roundUp' | 'anchoring' | 'anchored'
 *   P.on              // { underWay(), anchored() }: called as she gets under way and lets go again
 *
 *  - letGo (letGo: true and the anchor at its cathead): let go (scope), riding once it is down;
 *  - riding: at anchor until told (or `ride` s);
 *  - weigh: the capstan manned (0.6 rad/s), the cable hauled in; the anchor aweigh: under way;
 *  - makeSail, cast: head to wind she must be cast off it first: her boats tow her bow round
 *    (ship.tow); fallen off past 80°: the topsails, courses, jib, fore topmast staysail and spanker loosed and sheeted
 *    home, the yards trimmed to the wind;
 * *  - sail: the helmsman steering for each mark of the route in turn (never closer to the wind than
 *    70°: a square-rigger cannot), the yards trimmed as the wind comes round;
 *  - home: past the last mark, across the wind to the anchorage's line (downwind of it: she cannot
 *    work up to windward against her leeway);
 *  - roundUp: on that line, downwind of where she is to anchor: everything clewed up, the
 *    yards squared, the helm put down: she rounds up head to wind and carries her way up to the
 *    spot; slow enough there, let go;
 *  - anchoring: the anchor let go (by the crew: the pawls knocked out, the stopper off);
 *  - anchored: riding to it, head to wind.
 *
 * With the crew, casting takes longer: the boats hold her head off the wind while the topmen loose
 * the sails and the gangs sheet them home; she is let go to sail once her topsails are set.
 */
import { braceFor } from './sails.js';

const CLOSE = (70 * Math.PI) / 180;
const TOW = 30000; // N: her boats towing her head round
const SAILS = ['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'foreCourse', 'mainCourse', 'jib', 'foreTopmastStaysail', 'spanker'];
const AFTER = ['spanker', 'mizzenTopsail']; // (taken in while she wears)

/** Her heading (rad, as `heading`) for a bow pointing along (dx, dz) in the world. */
export const headingOf = (dx, dz) => Math.atan2(-dz, dx);
/** The heading that puts her head to the wind (the weather's dir: where it blows to, degrees). */
export const headToWind = (dirDeg) => {
  const a = (dirDeg * Math.PI) / 180;
  return headingOf(-Math.cos(a), -Math.sin(a));
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** The offset (dx, dz) across the wind (+ to the left of where it blows). */
const acrossWind = (dirDeg, dx, dz) => {
  const a = (dirDeg * Math.PI) / 180;
  return -Math.sin(a) * dx + Math.cos(a) * dz;
};

/** His orders done through the ship's controls at fixed rates (no crew). */
export function shipHands(ship) {
  return {
    crew: null,
    weigh: (id) => ship.weigh(id, 0.6),
    letGo: (id, scope) => ship.letGo(id, { scope }),
    set: (ids, rate = 1 / 12, hoist = true) => {
      for (const id of ids) {
        ship.loose(id, rate);
        if (hoist && ship.sails[id]?.hoists) ship.hoist(id, 1, 1 / 15);
      }
    },
    furl: (ids, rate = 1 / 8) => {
      for (const id of ids) ship.furl(id, rate);
    },
    brace: (angle, rate = 0.2) => ship.braceAll(angle, rate),
    trim: (rate = 0.2) => ship.trim(rate),
    setting: () => false,
  };
}

/**
 * His orders through the crew (src/ship/crew.js crew.order): each a task the men act out. A sail
 * ordered one way while it is being worked the other is countermanded first (its task belayed, or
 * taken out of a program's queue); a trim is ordered only when the yards are well off the wind's
 * brace and no bracing is under way; an order already in hand is not given twice.
 */
export function crewHands(crew) {
  const ship = crew.ship;
  const live = (T) => T && !T.done;
  const sailTasks = (id) => crew.tasks.filter((T) => live(T) && (T.kind === 'setSail' || T.kind === 'furl') && T.sailId === id);
  const programs = () => crew.tasks.filter((T) => live(T) && (T.kind === 'setAll' || T.kind === 'furlAll'));
  /** Being worked to `mode` already ('set' | 'furl')? */
  const working = (id, mode) => sailTasks(id).some((T) => T.mode === mode) || programs().some((P) => P.mode === mode && P.queue.includes(id));
  const countermand = (id, mode) => {
    for (const T of sailTasks(id)) if (T.mode !== mode) T.finish(false, 'countermanded');
    for (const P of programs()) if (P.mode !== mode) P.queue = P.queue.filter((q) => q !== id);
  };
  const sails = (mode, ids) => {
    const want = mode === 'set' ? 1 : 0;
    const todo = ids.filter((id) => {
      const s = ship.sails[id];
      if (!s) return false;
      countermand(id, mode);
      if (working(id, mode)) return false;
      return Math.abs(s.set - want) > 0.001 || (s.hoists && Math.abs(s.hoist - want) > 0.001);
    });
    if (!todo.length) return null;
    if (todo.length === 1) return crew.order(mode === 'set' ? 'setSail' : 'furl', todo[0]);
    return crew.order(mode === 'set' ? 'setAll' : 'furlAll', null, { only: todo, concurrent: 3 });
  };
  const bracing = () => crew.tasks.find((T) => live(T) && T.kind === 'brace');
  const brace = (angle) => {
    const B = bracing();
    if (B && Math.abs(B.angle - angle) < 0.05) return B;
    if (B) B.finish(false, 'countermanded');
    return crew.order('brace', angle);
  };
  return {
    crew,
    weigh: (id) => (crew.tasks.some((T) => live(T) && T.kind === 'weigh') ? null : crew.order('weigh', id)),
    letGo: (id, scope) => (crew.tasks.some((T) => live(T) && T.kind === 'letGo') ? null : crew.order('letGo', id, { scope })),
    set: (ids) => sails('set', ids),
    furl: (ids) => sails('furl', ids),
    brace,
    trim: () => {
      if (bracing()) return null;
      const want = braceFor(ship.state.awaSigned ?? 0);
      const Y = Object.values(ship.yards).find((q) => q.def.mast === 'main') ?? Object.values(ship.yards)[0];
      return Y && Math.abs(Y.brace - want) > 0.15 ? crew.order('brace', want) : null;
    },
    /** Sails still being set (a set program or task under way). */
    setting: () => programs().some((P) => P.mode === 'set') || crew.tasks.some((T) => live(T) && T.kind === 'setSail'),
  };
}

export class Pilot {
  constructor(ship, { route, anchorAt, anchor = 'bower.starboard', ride = 0, scope = 30, on = {}, crew = null, letGo = false, phase = null }) {
    this.ship = ship;
    this.hands = crew ? crewHands(crew) : shipHands(ship);
    this.crew = crew;
    this.route = route;
    this.anchorAt = anchorAt;
    this.anchor = anchor;
    this.ride = ride;
    this.scope = scope;
    this.on = on;
    this.mark = 0;
    this.t = 0;
    this.tPhase = 0;
    const a = ship.anchors[anchor];
    // (phase: 'sail' for a ship already under sail at sea: src/ship/battle.js, a cruise)
    this.phase = phase ?? (a.state === 'stowed' ? (letGo ? 'letGo' : 'makeSail') : 'riding');
    this.log = [];
  }

  /**
   * A new course: steer for these marks ([x, z], world) in turn, from the first (a route's next
   * waypoint, a point to close an enemy on, ...); anchorAt: where to come to anchor after the last
   * (kept if not given). Under way she bears up for it at once; at anchor or making sail, when she
   * gets there.
   */
  goTo(marks, { anchorAt } = {}) {
    this.route = marks.map((m) => [m[0], m[1]]);
    this.mark = 0;
    this.lastAc = null;
    this.lastAcross = null;
    if (anchorAt) this.anchorAt = anchorAt;
    if (['home', 'roundUp'].includes(this.phase)) {
      // (the sails still set or being set: back on her course; furled for rounding up: made again)
      if (this.phase === 'roundUp') this.hands.set(SAILS, 1 / 12);
      this.ship.steer(null);
      this.go('sail');
    }
    return this;
  }
  /** Steer for a bearing (rad, as `heading`): a mark a long way off along it. */
  steerFor(heading, { far = 5000 } = {}) {
    const p = this.ship.state.position ?? this.ship.toWorld([0, 0, 0]);
    return this.goTo([[p[0] + Math.cos(heading) * far, p[2] - Math.sin(heading) * far]]);
  }

  go(phase) {
    // (a new order: the boats let go of her, a wear left off with her after sails set again)
    this.ship.tow = null;
    if (this.wearing && phase !== 'roundUp') this.hands.set(AFTER, 1 / 10, false);
    this.wearing = 0;
    this.phase = phase;
    this.tPhase = 0;
    this.log.push([+this.t.toFixed(1), phase]);
  }

  step(dt) {
    const s = this.ship;
    this.t += dt;
    this.tPhase += dt;
    const a = s.anchors[this.anchor];
    const windHead = headToWind(s.wind.dir ?? 0);
    const H = this.hands;
    switch (this.phase) {
      case 'letGo':
        // (the order given once; riding once the anchor has left the cathead)
        if (a.state === 'stowed') {
          if (!this.letGoT) this.letGoT = H.letGo(this.anchor, this.scope) ?? true;
        } else {
          this.letGoT = null;
          this.go('riding');
        }
        break;
      case 'riding':
        if (this.tPhase >= this.ride) {
          H.weigh(this.anchor);
          this.go('weigh');
        }
        break;
      case 'weigh':
        // (the crew's capstan: a weigh refused or belayed is ordered again)
        if (this.crew && a.state !== 'stowed' && !this.crew.tasks.some((T) => T.kind === 'weigh' && !T.done)) H.weigh(this.anchor);
        // (aweigh: off the bottom, she is under way)
        if (a.state === 'hanging' || a.state === 'stowed') {
          if (!this.underWay) {
            this.underWay = true;
            this.on.underWay?.();
          }
          this.go('makeSail');
        }
        break;
      case 'makeSail':
        if (!this.underWay) {
          this.underWay = true;
          this.on.underWay?.();
        }
        // casting her head off the wind: her boats ahead towing her bow round to the side the
        // first mark is on (a square-rigger head to wind cannot sail off it), the sails still furled
        {
          const p = s.state.position;
          const m = this.route[this.mark];
          const off = wrap(headingOf(m[0] - p[0], m[1] - p[2]) - windHead);
          this.castSide = Math.sign(off || 1);
          s.steer(null);
          s.helm(0);
        }
        this.go('cast');
        break;
      case 'cast': {
        const off = wrap(s.body.yaw - windHead);
        const offWind = Math.abs(off) > (80 * Math.PI) / 180;
        // (the boats pull across her bow: + heading turns her bow towards +yaw; with the crew
        // making sail they hold her there, off the wind, until the topsails draw)
        const y = s.body.yaw + this.castSide * (Math.PI / 2);
        const pull = !this.crew || !this.sailOrdered || Math.abs(off) < (100 * Math.PI) / 180;
        s.tow = pull ? { at: [22, 0.5, 0], F: [Math.cos(y) * TOW, 0, -Math.sin(y) * TOW] } : null;
        if ((offWind || this.tPhase > 300) && !this.sailOrdered) {
          this.sailOrdered = true;
          H.set(SAILS, 1 / 12);
          H.trim(0.3);
        }
        const drawing = !this.crew || ['foreTopsail', 'mainTopsail'].every((id) => s.sails[id].set > 0.7) || this.tPhase > 600;
        if (this.sailOrdered && drawing) {
          s.tow = null;
          this.sailOrdered = false;
          this.go('sail');
        }
        break;
      }
      case 'sail': {
        // (no course: the helm left as it is; past the last mark with nowhere to anchor: on for it)
        if (!this.route.length) break;
        if (this.mark >= this.route.length) this.mark = this.route.length - 1;
        const m = this.route[this.mark];
        const p = s.state.position;
        // (caught aback, making sternway: cast her again)
        if (s.state.surge < -0.3 && this.tPhase > 20) {
          this.phase = 'makeSail';
          break;
        }
        // (a mark is rounded within 60 m of it, or once she is abreast of it across the wind: with her
        // leeway and wearing she makes ground downwind, the marks are reached across it)
        const dm = Math.hypot(m[0] - p[0], m[1] - p[2]);
        const ac = acrossWind(s.wind.dir, m[0] - p[0], m[1] - p[2]);
        const abreast = this.lastAc != null && Math.sign(ac) !== Math.sign(this.lastAc);
        this.lastAc = ac;
        if (dm < 60 || abreast) {
          this.lastAc = null;
          this.mark++;
          if (this.mark >= this.route.length) {
            if (!this.anchorAt) {
              this.mark = this.route.length - 1;
            } else {
              this.go('home');
              break;
            }
          }
        }
        // the course for the mark; to windward of her, close-hauled on the tack she is on (no closer
        // than 70°) until it can be fetched on the other; she goes about by wearing (round before the
        // wind: a square-rigger does not tack through it lightly)
        let want = headingOf(m[0] - p[0], m[1] - p[2]);
        const off = wrap(want - windHead);
        const side = Math.sign(wrap(s.body.yaw - windHead)) || 1;
        const newSide = Math.abs(off) > 0.3 ? Math.sign(off) : side;
        if (Math.abs(off) < CLOSE) want = wrap(windHead + newSide * CLOSE);
        this.course(want, windHead, dt);
        break;
      }
      case 'home': {
        // across the wind (a beam reach) to the anchorage's line downwind of it: a square-rigger
        // cannot work back up to windward against her leeway; on the line, round up
        const p = s.state.position;
        const dx = this.anchorAt[0] - p[0], dz = this.anchorAt[1] - p[2];
        const across = acrossWind(s.wind.dir, dx, dz);
        if (Math.abs(across) < 12 || (this.lastAcross != null && Math.sign(across) !== Math.sign(this.lastAcross))) {
          // round up: everything clewed up, the yards square, her head put to the wind
          H.furl(Object.keys(s.sails), 1 / 8);
          H.brace(0, 0.2);
          s.steer(windHead, 2.5);
          this.go('roundUp');
          break;
        }
        this.lastAcross = across;
        this.course(wrap(windHead + Math.sign(wrap(headingOf(dx, dz) - windHead) || 1) * (Math.PI / 2)), windHead, dt);
        break;
      }
      case 'roundUp': {
        const p = s.state.position;
        const d = Math.hypot(this.anchorAt[0] - p[0], this.anchorAt[1] - p[2]);
        // her way off her (her headway gone: lying across a sea she still drifts down the wind, rolling;
        // the cable will bring her head round), a minute after the helm went down, or over the spot: let go
        if (((s.state.speed < 0.5 || s.state.surge < 0.3) && this.tPhase > 10) || this.tPhase > 60 || d < 8) {
          s.steer(null);
          s.helm(0);
          H.letGo(this.anchor, this.scope);
          this.go('anchoring');
        }
        break;
      }
      case 'anchoring':
        // (let go: off the cathead; the crew's order given again if it was dropped)
        if (a.state !== 'stowed') {
          this.go('anchored');
          this.on.anchored?.();
        } else if (this.crew && !this.crew.tasks.some((T) => T.kind === 'letGo' && !T.done)) H.letGo(this.anchor, this.scope);
        break;
      default:
        break;
    }
  }

  /**
   * Steer for a heading; one on the other side of the wind from hers she goes about to by
   * wearing (round before the wind, away from it first), not through it; the yards trimmed.
   */
  course(want, windHead, dt) {
    const s = this.ship;
    const side = Math.sign(wrap(s.body.yaw - windHead)) || 1;
    const wantSide = Math.sign(wrap(want - windHead)) || 1;
    if (!this.wearing && wantSide !== side && Math.abs(wrap(s.body.yaw - windHead)) < 2.6) {
      this.wearing = side;
      // (to bear away the after sails come in: the spanker brailed up, the mizzen topsail clewed
      // up, so her headsails pay her head off; with them drawing, her weather helm and a sea on
      // her beam hold her up against the rudder)
      this.hands.furl(AFTER, 1 / 4);
      this.wear = { t: 0, best: Math.abs(wrap(s.body.yaw - windHead)), at: 0 };
    }
    if (this.wearing) {
      const down = wrap(windHead + Math.PI);
      const offWind = Math.abs(wrap(s.body.yaw - windHead));
      const W = this.wear;
      W.t += dt;
      if (offWind > W.best + 0.05) (W.best = offWind), (W.at = W.t);
      if (Math.abs(wrap(s.body.yaw - down)) < 0.4) {
        this.wearing = 0;
        s.tow = null;
        this.hands.set(AFTER, 1 / 10, false);
      } else {
        want = wrap(s.body.yaw + this.wearing * 0.6);
        // (rolling in a beam sea she may hang there, the rudder hard over and her head not paying
        // off: her boats tow her bow round, as when she was cast. A stand-in: a seaway's yawing of
        // her hull, src/ship/hullDynamics.js, holds her up harder than a ship was held)
        if (W.t - W.at > 30 || s.tow) {
          const y = s.body.yaw + this.wearing * (Math.PI / 2);
          s.tow = { at: [22, 0.5, 0], F: [Math.cos(y) * TOW, 0, -Math.sin(y) * TOW] };
        }
      }
    }
    s.steer(want);
    if (Math.floor(this.t) !== Math.floor(this.t - dt)) this.hands.trim(0.2);
  }
}
