import { differences } from './differences.js';
import { dragsOf, tryDrag } from './drags.js';
import { PLANS, openPlan } from './plans.js';
import { readState } from './plan-state.js';

// Single drags: every corner four ways and every wall both ways from a saved plan, back in the same
// entry, back after a Save, and the same drag on the plan mirrored and turned a quarter.

export const SINGLE_DISTANCES = [0.1, 0.3];
export const TURNS = ['mirrored', 'quarter'];
/** Turned plans are drawn from other numbers: their results are compared to 0.02 mm. */
const TURNED = 2e-5;

const sameButNames = (a, b, names, skipDoors) =>
  differences(a, b, { names, tolerance: TURNED }).every(
    ({ kind }) => kind === 'names' || (skipDoors && kind === 'door')
  );

/**
 * @returns {{ start: Object, tried: Map<string, Object>, results: Map<string, Object> }} `tried`: the
 *   drags by key. `results`: what each leaves; `<key> / back` and `<key> / saved` only when the plan
 *   doesn't return, `<key> / mirrored` and `<key> / quarter` only when it goes otherwise there.
 */
export function singleDrags(name, slant, { distances = SINGLE_DISTANCES, turns = TURNS } = {}) {
  const { names } = PLANS[name];
  const plan = openPlan(name, slant);
  const start = readState(plan);
  const results = new Map();
  // A door on a wall that turned is measured from the wall's other end in a mirror.
  const turned = turns.map((turn) => {
    const other = openPlan(name, slant, turn);
    const state = readState(other);
    if (!sameButNames(start, state, names, true)) results.set(`start / ${turn}`, { state });
    return { turn, other, skipDoors: !sameButNames(start, state, names, false) };
  });
  const tried = new Map();
  for (const drag of dragsOf(start, names, distances)) {
    const { key } = drag;
    if (tried.has(key)) throw new Error(`${name} ${slant}: two drags are called ${key}`);
    tried.set(key, drag);
    const { back, saved, ...there } = tryDrag(plan, drag, { ways: true });
    results.set(key, there);
    for (const [step, result] of Object.entries({ back, saved }))
      if (result && (result.refusal || differences(start, result.state, { names }).length))
        results.set(`${key} / ${step}`, result);
    for (const { turn, other, skipDoors } of turned) {
      if (results.has(`start / ${turn}`)) continue;
      const result = tryDrag(other, drag);
      const same = there.state && result.state;
      if (
        same
          ? !sameButNames(there.state, result.state, names, skipDoors)
          : there.refusal !== result.refusal
      )
        results.set(`${key} / ${turn}`, result);
    }
  }
  return { start, tried, results };
}
