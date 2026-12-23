/**
 * Members operating a machine (PLAN3 GO, FEAT-192): a clip's acts (its events at their phases:
 * src/ai/crews/crewClips.js acts, the custom clips' events) drive an object's rig pivots and controls by
 * name, so a gun's drill, the capstan's pawls, a brace, and later a crane's axes or a turret's
 * traverse are worked the same way: the man's clip passes its act, the binding says what it does
 * to the machine. Pure logic, no three.js.
 *
 * A machine: { controls: { name: (...args) => result }, pivots: { name: pivot } }; a pivot
 * { value, min?, max?, set?(v), get?() } (get/set: the value lives on the object itself).
 * machineOf(obj) builds it from an object's own controls and pivots (obj.machine, else
 * obj.controls / obj.pivots), or takes { controls, pivots } as given.
 *
 * A binding (data, as a group file or a clip table carries it):
 *   { act, control, args }     the control called (with args, then the caller's)
 *   { act, pivot, set }        the pivot set to a value
 *   { act, pivot, by }         the pivot moved by an amount (clamped to its min, max)
 *   { act, pivot, rate }       drivePivot: moved at rate a second while the act's clip plays
 *
 *   operate(machine, binding, ...args)     do it: → the control's result, or { ok, value } (a pivot)
 *   actHandlers(machine, bindings, extra)  a plan step's `on` table: { [act]: (m, st) => operate(...) }
 *                                          (extra: { [act]: (m, st, r) => … } after it, with its result)
 *   actsOf(clips, id, u0, u1)              a clip's acts passed going from u0 to u1 (any clip table)
 *   drivePivot(machine, name, rate, dt)    a continuous drive (men at a capstan, on a crank)
 *   pivotValue(machine, name)              where a pivot is now
 */

const clampTo = (v, P) => {
  if (typeof v !== 'number') return v;
  const a = P.min ?? -Infinity, b = P.max ?? Infinity;
  return v < a ? a : v > b ? b : v;
};

/** A machine from an object (its own, its controls and pivots) or as given. */
export function machineOf(obj) {
  if (!obj) return { controls: {}, pivots: {} };
  if (obj.machine) return obj.machine;
  return { controls: obj.controls ?? {}, pivots: obj.pivots ?? {} };
}

export function pivotValue(machine, name) {
  const P = machine?.pivots?.[name];
  if (!P) return undefined;
  return typeof P.get === 'function' ? P.get() : P.value;
}

function setPivot(P, v) {
  const w = clampTo(v, P);
  if (typeof P.set === 'function') P.set(w);
  else P.value = w;
  return w;
}

/** Do what a binding says to the machine (see the top). */
export function operate(machine, binding, ...args) {
  if (!binding) return { ok: false, reason: 'no binding' };
  if (binding.control) {
    const f = machine?.controls?.[binding.control];
    if (typeof f !== 'function') return { ok: false, reason: `no control ${binding.control}` };
    const r = f(...(binding.args ?? []), ...args);
    machine.log?.push({ act: binding.act ?? null, control: binding.control, ok: r?.ok !== false });
    return r ?? { ok: true };
  }
  if (binding.pivot) {
    const P = machine?.pivots?.[binding.pivot];
    if (!P) return { ok: false, reason: `no pivot ${binding.pivot}` };
    let value;
    if (Object.hasOwn(binding, 'set')) value = setPivot(P, binding.set);
    else if (binding.by != null) value = setPivot(P, (pivotValue(machine, binding.pivot) ?? 0) + binding.by);
    else return { ok: false, reason: 'a pivot binding sets it or moves it by' };
    machine.log?.push({ act: binding.act ?? null, pivot: binding.pivot, value });
    return { ok: true, value };
  }
  return { ok: false, reason: 'a binding names a control or a pivot' };
}

/** A plan step's `on` (its clip's acts → the bindings): each act operates the machine, then extra's, with the result. */
export function actHandlers(machine, bindings = [], extra = {}) {
  const on = {};
  for (const b of bindings) {
    if (!b?.act) continue;
    const prev = on[b.act];
    on[b.act] = (m, st) => {
      prev?.(m, st);
      const r = operate(machine, b, ...(typeof b.with === 'function' ? b.with(m, st) : []));
      extra[b.act]?.(m, st, r);
      return r;
    };
  }
  for (const [act, f] of Object.entries(extra)) if (!on[act]) on[act] = (m, st) => f(m, st, null);
  return on;
}

/** A clip's acts passed from u0 to u1 (a table of clips: { id: { acts: [{ u, act }] } }). */
export function actsOf(clips, id, u0, u1) {
  const C = clips?.[id];
  if (!C?.acts?.length) return [];
  return C.acts.filter((a) => a.u > u0 && a.u <= u1);
}

/** A pivot driven at a rate (a second) for dt: its new value. */
export function drivePivot(machine, name, rate, dt) {
  const P = machine?.pivots?.[name];
  if (!P || !(dt > 0) || !rate) return pivotValue(machine, name);
  return setPivot(P, (pivotValue(machine, name) ?? 0) + rate * dt);
}
