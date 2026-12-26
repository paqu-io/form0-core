import { differences } from './differences.js';
import { addResult, dragsOf, tryDrag } from './drags.js';
import { PLANS, openPlan } from './plans.js';
import { readState } from './plan-state.js';

// Single drags: every corner four ways and every wall both ways from a saved plan, back in the same
// entry, back after a Save, and the same drag on the plan mirrored and turned a quarter.

export const SINGLE_DISTANCES = [0.1, 0.3];
/** The long part's: shorter than the walls are thick, about as thick, and past the next room's wall. */
const OTHER_DISTANCES = [0.02, 0.05, 0.15, 0.2, 0.25, 0.5, 0.7, 1.1, 1.5, 1.9];
export const TURNS = ['mirrored', 'quarter'];
/** Turned plans are drawn from other numbers: their results are compared to 0.02 mm. */
const TURNED = 2e-5;

const sameButNames = (a, b, names, skipDoors) =>
  differences(a, b, { names, tolerance: TURNED }).every(
    ({ kind }) => kind === 'names' || (skipDoors && kind === 'door')
  );

/**
 * @param {Object} [options]
 * @param {number[]} [options.distances] metres
 * @param {string[]} [options.turns] the turned plans to try beside the plan as drawn
 * @param {boolean} [options.saved] each drag is also dragged back after a Save
 * @param {boolean} [options.halves] a shared wall is also dragged back in two goes
 * @returns {{ start: Object, tried: Map<string, Object>, results: Map<string, Object> }} `tried`: the
 *   drags by key. `results`: what each leaves; `<key> / back` and `<key> / saved` only when the plan
 *   doesn't return, `<key> / mirrored` and `<key> / quarter` only when it goes otherwise there.
 */
export function singleDrags(
  name,
  slant,
  { distances = SINGLE_DISTANCES, turns = TURNS, saved = true, halves = false } = {}
) {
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
  const tried = dragsOf(start, names, distances);
  for (const [key, drag] of tried) {
    const there = tryDrag(plan, drag, { back: true, halves, saved });
    addResult(results, key, there, start, names);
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

/** Single drags by other distances, and back at once, a shared wall in two goes too. */
export const longDrags = (name, slant) =>
  singleDrags(name, slant, { distances: OTHER_DISTANCES, turns: [], saved: false, halves: true });
