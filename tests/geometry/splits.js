import { addResult, dragsOf, outcomeOf, tryDrag } from './drags.js';
import { lengthOf, longestSides, readState } from './plan-state.js';
import { PLANS, openPlan } from './plans.js';

// Splits: a wall divided at a point, then every drag from there, each back at once. A Split's way back
// is Rejoin.

const SPLIT_DISTANCES = [0.1];
const FROM_ENDS = 0.5;

/** Every wall divided near each end and in the middle. A shared wall is divided for both its rooms. */
function splitsOf(state, names) {
  const seen = new Set();
  const splits = state.rooms.flatMap(({ sides }, room) =>
    longestSides(sides)
      .filter(({ wall }) => !seen.has(wall) && seen.add(wall))
      .flatMap((side) => {
        const length = lengthOf(side);
        const { a, b, wall } = side;
        return [FROM_ENDS, length / 2, length - FROM_ENDS]
          .filter((offset) => offset > 0 && offset < length)
          .map((offset) => {
            const at = ['x', 'y'].map((axis) => a[axis] + ((b[axis] - a[axis]) * offset) / length);
            const key = `${names[room]} split ${at.map((value) => +value.toFixed(3)).join()}`;
            return [key, { key, kind: 'split', room, at, distance: 0, wall, offset }];
          });
      })
  );
  return new Map(splits);
}

const cutIdOf = (plan) =>
  plan
    .floor()
    .rooms.flatMap(({ vertices }) => vertices)
    .find(({ editingCutId }) => editingCutId)?.editingCutId;

/**
 * @returns {{ start: Object, tried: Map<string, Object>, results: Map<string, Object>,
 *   after: Map<string, { start: Object, tried: Map, results: Map }> }} `tried` and `results`: the
 *   Splits, `<key> / back` when Rejoin doesn't give the plan back. `after`: by Split, the divided plan
 *   and the drags from there, `<key> / back` when the plan doesn't return.
 */
export function splitDrags(name, slant) {
  const { names } = PLANS[name];
  const plan = openPlan(name, slant);
  const start = readState(plan);
  const tried = splitsOf(start, names);
  const results = new Map();
  const after = new Map();
  for (const [key, { room, at, offset }] of tried) {
    const divided = plan.copy();
    const faceId = divided.faceAt(room, at).id;
    const there = outcomeOf(divided, { type: 'split_face', faceId, offset });
    if (there.refusal) {
      results.set(key, there);
      continue;
    }
    const saved = divided.copy();
    const back = outcomeOf(divided, { type: 'rejoin_cut', cutId: cutIdOf(divided) });
    addResult(results, key, { ...there, back }, start, names);
    const drags = dragsOf(there.state, names, SPLIT_DISTANCES);
    const from = { start: there.state, tried: drags, results: new Map() };
    for (const [id, drag] of drags)
      addResult(from.results, id, tryDrag(saved, drag, { back: true }), there.state, names);
    after.set(key, from);
  }
  return { start, tried, results, after };
}
