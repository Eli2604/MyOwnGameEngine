/**
 * Rain on a window pane (PLAN2 C): the drops on a patch of glass (a tile, `size` m square, that
 * the panes wear repeated), simulated:
 *
 *  - drops arrive at the rain's rate (a raindrop ~2 mm across, ~4 mm³; on an upright pane a
 *    share of them by the wind driving the rain against it) and sit where they land as beads;
 *  - beads that touch merge (their volumes add): they grow;
 *  - one grown past what the glass can hold (pinning: a bead of ~2.2 mm radius on an upright
 *    pane, more on a sloping one) runs down, faster the bigger it is, leaving a trail of tiny
 *    beads behind and taking up those in its way (it grows, and runs on faster), in a little
 *    side-to-side wander; off the bottom it is on the next tile down (the tiles repeat);
 *  - after the rain the beads dry away (the small ones first).
 * drops: [{ x, y (m, from the top), r (m), run (m/s, 0: sitting) }].
 */
export const GLASS = {
  size: 0.4, // m: the tile
  dropVol: 4e-9, // m³ of a raindrop
  hold: 0.0022, // m: the radius a bead on an upright pane can hold up
  max: 5000, // beads at most on the tile
};

const vol = (r) => (2 / 3) * Math.PI * r ** 3; // a bead: a half sphere
const rad = (v) => Math.cbrt((v * 3) / (2 * Math.PI));

export class GlassDrops {
  constructor({ size = GLASS.size, slope = 90, seed = 3 } = {}) {
    this.size = size;
    this.slope = slope; // degrees from flat (90: upright)
    this.drops = [];
    this.seed = seed;
    this.acc = 0;
    this.wet = 0; // 0..1 how much of it is covered (drawing)
    this.version = 0;
    this.ran = 0; // drops that have run (a count, for tests)
  }

  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /**
   * A step: rain (mm/h) driven onto it (exposure 0..1: the share of the falling rain that
   * hits it: ~0.15 upright in still air, more in wind, 1 lying flat), drying (m/s of radius lost).
   */
  step(dt, rain = 0, exposure = 0.2, dry = 0) {
    const S = this.size;
    const D = this.drops;
    // arriving: drops per second on the tile
    if (rain > 0 && exposure > 0) {
      this.acc += ((rain / 3.6e6) * exposure * S * S * dt) / GLASS.dropVol;
      while (this.acc >= 1) {
        this.acc -= 1;
        if (D.length >= GLASS.max) D.splice(Math.floor(this.rnd() * D.length), 1);
        // (it splats: a bead the size of the drop or a few smaller ones)
        D.push({ x: this.rnd() * S, y: this.rnd() * S, r: rad(GLASS.dropVol) * (0.6 + 0.5 * this.rnd()), run: 0 });
      }
    }
    // pinning: a sloping pane holds bigger beads (the pull along it is g·sin(slope))
    const g = Math.max(0.05, Math.sin((this.slope * Math.PI) / 180));
    const hold = GLASS.hold / Math.sqrt(g);
    for (const d of D) {
      if (dry > 0) d.r -= dry * dt * (d.run ? 0.2 : 1);
      if (!d.run && d.r > hold) d.run = 1e-3;
      if (d.run) {
        // runs faster the bigger it is past what holds it (a few cm/s for a big drop)
        const v = Math.min(0.25, 0.04 + 40 * (d.r - hold * 0.8)) * g;
        d.run = v;
        d.y += v * dt;
        d.x += (this.rnd() - 0.5) * 0.004 * v * dt * 60;
        // a trail: tiny beads left behind as it goes
        d.trail = (d.trail ?? 0) + v * dt;
        while (d.trail > 0.0025 && D.length < GLASS.max) {
          d.trail -= 0.0025;
          const tr = d.r * 0.36;
          D.push({ x: d.x + (this.rnd() - 0.5) * d.r * 0.3, y: d.y - d.r * 1.2 - d.trail, r: tr, run: 0 });
          d.r = rad(Math.max(0, vol(d.r) - vol(tr)));
        }
        // (a big one leaves a bead hanging where it wobbles: the glass holds only so much in one)
        if (d.r > hold * 1.8 && D.length < GLASS.max) {
          const br = hold * 0.8;
          D.push({ x: d.x + (this.rnd() < 0.5 ? -1 : 1) * d.r, y: d.y - d.r, r: br, run: 0 });
          d.r = rad(Math.max(0, vol(d.r) - vol(br)));
        }
        // it slows to a stop when it has given itself away
        if (d.r < hold * 0.55) d.run = 0;
        if (d.y > S) {
          d.y -= S;
          this.ran++;
        }
        d.x = ((d.x % S) + S) % S;
      }
    }
    // merging: beads that touch (on a coarse grid of cells)
    this.merge();
    // gone: dried away
    let n = 0;
    for (const d of D) if (d.r > 0.00012) D[n++] = d;
    D.length = n;
    let cover = 0;
    for (const d of D) cover += Math.PI * d.r * d.r;
    this.wet = Math.min(1, cover / (S * S));
    this.version++;
  }

  merge() {
    const D = this.drops;
    const S = this.size;
    const cell = 0.008;
    const nc = Math.ceil(S / cell);
    const nd = D.length;
    // (the beads by cell: a linked list per cell)
    if (!this.head || this.head.length !== nc * nc) this.head = new Int32Array(nc * nc);
    if (!this.next || this.next.length < nd) this.next = new Int32Array(Math.max(nd, GLASS.max + 64));
    const head = this.head.fill(-1);
    const next = this.next;
    const cellOf = new Int32Array(nd);
    for (let k = 0; k < nd; k++) {
      const d = D[k];
      const c = Math.min(nc - 1, Math.floor(d.x / cell)) + nc * Math.min(nc - 1, Math.floor(d.y / cell));
      cellOf[k] = c;
      next[k] = head[c];
      head[c] = k;
    }
    const dead = new Uint8Array(nd);
    const half = S / 2;
    for (let k = 0; k < nd; k++) {
      if (dead[k]) continue;
      const d = D[k];
      const cx = cellOf[k] % nc, cy = (cellOf[k] - cx) / nc;
      scan: for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          for (let q = head[((cx + i + nc) % nc) + nc * ((cy + j + nc) % nc)]; q >= 0; q = next[q]) {
            if (q === k || dead[q]) continue;
            const e = D[q];
            let dx = e.x - d.x;
            if (dx < 0) dx = -dx;
            if (dx > half) dx = S - dx;
            let dy = e.y - d.y;
            if (dy < 0) dy = -dy;
            if (dy > half) dy = S - dy;
            const rr = d.r + e.r;
            if (dx * dx + dy * dy > rr * rr * 0.8) continue;
            // the bigger one takes the other (a running one keeps running)
            const keepD = d.r >= e.r;
            const big = keepD ? d : e, small = keepD ? e : d;
            big.r = rad(vol(big.r) + vol(small.r));
            if (small.run && !big.run) big.run = small.run;
            dead[keepD ? q : k] = 1;
            if (!keepD) break scan;
          }
        }
    }
    let n = 0;
    for (let k = 0; k < nd; k++) if (!dead[k]) D[n++] = D[k];
    D.length = n;
  }

  /** Water on the tile (m³). */
  water() {
    let v = 0;
    for (const d of this.drops) v += vol(d.r);
    return v;
  }
}
