/**
 * The impact lab's run (library/models/impactLab.json; PLAN3 FD): its loose things hang where they were put
 * until their time (o.lab.t s into the run), then are let go (or thrown: o.lab.v) as rigid bodies
 * (physics/simPhysics.js knockLoose); what they do when they land is the one collision rule's
 * (sim/contact.js, through physics/simPhysics.js contactOutcome). Every o.lab.every s the run starts
 * again: what broke is whole again and hung back in its place (the marks stay, the ground's and the
 * decals: they weather as any do).
 *
 *   stepImpactLab(sim, dt)    every simulation step: nothing in a world without a lab
 *   labState(w)               { run, t, things, broken, dented } for the panel and the tests
 */
export function stepImpactLab(sim, dt) {
  const w = sim.world;
  const L = (w._lab ??= (w.loose ?? []).filter((o) => o.lab));
  if (!L.length || !sim.rigid) return;
  const S = (w.impactLab ??= { t0: w.time, run: 1 });
  const every = L[0].lab.every ?? 45;
  let t = w.time - S.t0;
  if (t >= every) {
    for (const o of L) reset(sim, o);
    S.t0 = w.time;
    S.run++;
    t = 0;
  }
  for (const o of L) {
    o.lab.home ??= o.p.slice();
    if (o.lab.gone || t < o.lab.t) continue;
    o.lab.gone = true;
    sim.rigid.knockLoose(o, (o.lab.v ?? [0, 0, 0]).slice());
  }
}

function reset(sim, o) {
  const b = sim.rigid?.loose.get(o);
  if (b) {
    sim.rigid.physics.removeBody(b);
    sim.rigid.loose.delete(o);
  }
  o.rigid = false;
  o.gone = false;
  o.flying = false;
  o.brokeHow = null;
  o.p = o.lab.home.slice();
  o.rot = [0, 0, 0];
  o.v = [0, 0, 0];
  o.squash = 0;
  if (o.dents?.length) (o.dents = []), (o.dentVer = (o.dentVer ?? 0) + 1);
  o.lab.gone = false;
}

/** Where the lab's run is: { run, t, things, broken (by how), dented }. */
export function labState(w) {
  const L = w._lab ?? (w.loose ?? []).filter((o) => o.lab);
  const broken = {};
  for (const o of L) if (o.brokeHow) broken[o.brokeHow] = (broken[o.brokeHow] ?? 0) + 1;
  return { run: w.impactLab?.run ?? 0, t: w.impactLab ? w.time - w.impactLab.t0 : 0, things: L.length, broken, dented: L.filter((o) => o.dents?.length).length };
}
