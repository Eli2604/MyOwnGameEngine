import { SPECIES } from './animal.js';
import { PROP_KINDS, PROP_RIGS, propGround } from '../sim/groundProps.js';

/**
 * A thing on the ground that moves and leaves its traces (FEAT-258; sim/groundProps.js): a cart hitched to a horse
 * that walks it round (its load on its wheels, its ruts and the horse's hoof prints deeper for it), a football a man
 * kicks and dribbles (anyone walking into it; you: E at your feet, Shift harder), a crate a man pushes by walking into
 * it or drags (you: E takes hold, E lets go). Each is its 📦 object (props/village/cart, props/ball,
 * props/containers/crate) with its rig file (public/examples/rigs/ground-props.rig.json: its mass, its parts on the
 * ground, its numbers); drawn by render/groundProps.js.
 *   what     cart, ball, crate
 *   cargo    kg in it or on it (−1: its rig file's)
 *   round    a cart: the horse's round, a circle this many m across its middle (0: the horse stands in its shafts)
 *   coat     the horse's coat
 */
const HORSE = SPECIES.horse;
/**
 * A prop's spec for the world (built.groundProps: sim/groundProps.js groundPropsToWorld): kind, cargo (kg; < 0 or none:
 * its rig file's), round (a cart: its horse's round, m across its middle; 0: it stands in its shafts), coat (the horse's),
 * scale (a world's own prop of another size than its rig's). Also what a world's own cart or crate is when it moves
 * (models/villageProp.js a cart, library/models/crate.json; FEAT-246).
 */
export function groundPropSpec(kind, p = {}) {
  kind = PROP_KINDS.includes(kind) ? kind : 'cart';
  const g = { kind, p: [0, 0, 0], yaw: 0, ...(p.cargo >= 0 ? { cargo: p.cargo } : {}), ...(p.scale > 0 && p.scale !== 1 ? { scale: p.scale } : {}) };
  if (kind === 'cart') {
    const T = propGround(PROP_RIGS.cart).T;
    const R = Math.max(0, p.round ?? 16) / 2;
    // (the horse on its round, at its first point, facing along it; the cart behind it in its shafts)
    const route = R > 0 ? Array.from({ length: 16 }, (_, k) => [R * Math.cos((k / 16) * Math.PI * 2), R * Math.sin((k / 16) * Math.PI * 2)]) : null;
    const hx = R, back = (T.hitchCart ?? 1.45) - (T.hitchHorse ?? 0);
    g.p = [hx, 0, -back];
    g.horse = {
      species: 'horse', p: [hx, 0, 0], yaw: 0, coat: HORSE?.coats?.includes(p.coat) ? p.coat : HORSE?.coats?.[0] ?? 'bay', size: 1, range: R + 6,
      health: Math.round(10 + (HORSE?.kg ?? 500) * 1.5), kg: HORSE?.kg ?? 500, seed: 0.5, hunger: 0.5,
      ...(route ? { drive: { route: route.slice(1).concat([route[0]]), speed: T.drive ?? 1.3 } } : {}),
    };
  }
  return g;
}
/** What a moving prop's object builds: no voxels, the prop for the world, its drawing (render/props.js 'groundProp'). */
export const groundPropBuilt = (g) => ({ prims: [], groundProps: [g], props: [{ type: 'groundProp', p: [0, 0, 0] }] });
export default {
  label: 'Cart, ball or crate (moves, leaves traces)',
  params: {
    what: { value: 'cart', options: PROP_KINDS, label: 'What (a cart hitched to a horse, a football, a crate)' },
    cargo: { value: -1, min: -1, max: 1200, step: 5, label: 'Its load (kg; −1: its rig file’s)' },
    round: { value: 16, min: 0, max: 80, step: 1, label: 'A cart: the horse’s round (m across; 0: it stands)' },
    coat: { value: 'bay', options: HORSE?.coats ?? ['bay'], label: 'A cart: the horse’s coat' },
  },
  build(p) {
    return groundPropBuilt(groundPropSpec(p.what, p));
  },
};
