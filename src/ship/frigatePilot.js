/**
 * A sailing master's orders for the frigate (src/ship/frigateSim.js), step by step: what the crew
 * would be told to do, done through the ship's own controls at their hauling rates. The crew AI
 * can follow the same phases and do each order with its men instead.
 *
 *   const P = new Pilot(ship, { route: [[x, z], ...], anchorAt: [x, z], anchor: 'bower.starboard' });
 *   P.step(dt);       // every step after ship.step
 *   P.phase           // 'letGo' | 'riding' | 'weigh' | 'makeSail' | 'cast' | 'sail' | 'home' | 'roundUp' | 'anchored'
 *   P.on              // { underWay(), anchored() }: called as she gets under way and lets go again
 *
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
 *  - anchored: riding to it, head to wind.
 */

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

export class Pilot {
  constructor(ship, { route, anchorAt, anchor = 'bower.starboard', ride = 0, scope = 30, on = {} }) {
    this.ship = ship;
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
    this.phase = a.state === 'stowed' ? 'makeSail' : 'riding';
    this.log = [];
  }

  go(phase) {
    // (a new order: the boats let go of her, a wear left off with her after sails set again)
    this.ship.tow = null;
    if (this.wearing && phase !== 'roundUp') for (const id of AFTER) this.ship.loose(id, 1 / 10);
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
    switch (this.phase) {
      case 'riding':
        if (this.tPhase >= this.ride) {
          s.weigh(this.anchor, 0.6);
          this.go('weigh');
        }
        break;
      case 'weigh':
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
        // (the boats pull across her bow: + heading turns her bow towards +yaw)
        const y = s.body.yaw + this.castSide * (Math.PI / 2);
        s.tow = { at: [22, 0.5, 0], F: [Math.cos(y) * TOW, 0, -Math.sin(y) * TOW] };
        if (Math.abs(off) > (80 * Math.PI) / 180 || this.tPhase > 300) {
          s.tow = null;
          for (const id of SAILS) {
            s.loose(id, 1 / 12);
            if (s.sails[id].hoists) s.hoist(id, 1, 1 / 15);
          }
          s.trim(0.3);
          this.go('sail');
        }
        break;
      }
      case 'sail': {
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
            this.go('home');
            break;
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
          for (const id of Object.keys(s.sails)) s.furl(id, 1 / 8);
          s.braceAll(0, 0.2);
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
          s.letGo(this.anchor, { scope: this.scope });
          this.go('anchored');
          this.on.anchored?.();
        }
        break;
      }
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
      for (const id of AFTER) s.furl(id, 1 / 4);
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
        for (const id of AFTER) s.loose(id, 1 / 10);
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
    if (Math.floor(this.t) !== Math.floor(this.t - dt)) s.trim(0.2);
  }
}
