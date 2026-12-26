import { dragOnce, dragsOf, tryDrag } from './drags.js';
import { PLANS, openPlan } from './plans.js';
import { isSameState, readState } from './plan-state.js';

// Pairs: one drag, a Save, then every drag from the plan it left. The second drag meets what a person
// meets and the single drags don't: steps, points and walls that an earlier drag added.

export const PAIR_DISTANCES = [0.1];
export const pairKey = (first, second) => `${first}, then ${second}`;

/**
 * @param {Object} [options]
 * @param {boolean} [options.back] each second drag is also dragged back at once
 * @returns {{ start: Object, tried: Map<string, Object>, results: Map<string, Object>,
 *   after: Map<string, { start: Object, tried: Map, results: Map }>, refusedApart: boolean }}
 *   `tried` and `results`: the first drags. `after`: by first drag, the plan it left and the drags
 *   from there; none after a drag that is refused or changes nothing. `refusedApart`: the first drags
 *   that are refused are stored with the single drags.
 */
export function pairDrags(name, slant, { back = false } = {}) {
  const { names } = PLANS[name];
  const plan = openPlan(name, slant);
  const start = readState(plan);
  const tried = dragsOf(start, names, PAIR_DISTANCES);
  const results = new Map();
  const after = new Map();
  for (const [key, first] of tried) {
    const { dragged, there } = dragOnce(plan, first);
    results.set(key, there);
    if (!there.state || isSameState(there.state, start)) continue;
    const saved = dragged.copy();
    const from = readState(saved);
    const seconds = dragsOf(from, names, PAIR_DISTANCES);
    after.set(key, {
      start: from,
      tried: seconds,
      results: new Map([...seconds].map(([id, drag]) => [id, tryDrag(saved, drag, { back })])),
    });
  }
  return { start, tried, results, after, refusedApart: true };
}
