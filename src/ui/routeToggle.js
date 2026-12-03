/**
 * The 🧗 Routes toggle (PLAN3 DP): the climbers' planned routes in the view (render/climbRoute.js),
 * one setting for the editor's Scene tools and the Rig's bar, kept in this browser.
 *   climbRouteView.on / .set(v) / .listeners     routeToggleButton() → a button kept in step with it
 */
export const climbRouteView = {
  on: (() => {
    try {
      return globalThis.localStorage?.getItem('climbRouteView') === '1';
    } catch {
      return false;
    }
  })(),
  set(v) {
    this.on = !!v;
    try {
      globalThis.localStorage?.setItem('climbRouteView', v ? '1' : '0');
    } catch {}
    for (const f of this.listeners) f(this.on);
  },
  listeners: new Set(),
};

/** A toggle button for the routes (its 'on' class kept with the setting, wherever it is changed). */
export function routeToggleButton() {
  const b = document.createElement('button');
  b.className = 'climbRoutes';
  b.textContent = '🧗 Routes';
  b.title = "Show the climbers' planned routes: a numbered line over the holds he will take (hands orange, feet blue, the crux red, R a rest) and ghosts of him in the positions he expects (Help: Climbing routes)";
  const sync = (on) => b.classList.toggle('on', on);
  sync(climbRouteView.on);
  climbRouteView.listeners.add(sync);
  b.onclick = () => climbRouteView.set(!climbRouteView.on);
  return b;
}
