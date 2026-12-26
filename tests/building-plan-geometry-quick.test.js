import test from 'node:test';
import assert from 'node:assert/strict';
import { changesBetween, describeChanges } from './geometry/changes.js';
import { differences } from './geometry/differences.js';
import { dragOnce, dragsOf, tryDrag } from './geometry/drags.js';
import { PLANS, QUICK_PLANS, openPlan } from './geometry/plans.js';
import { readState } from './geometry/plan-state.js';
import { singleDrags } from './geometry/singles.js';
import { readStored } from './geometry/stored-results.js';

// A part of the geometry suite (`npm run test:geometry`), half a minute: on 13 of its plans, every
// corner and wall dragged 0.3 m, back, and back after a Save, beside the stored results.

for (const [name, slant] of QUICK_PLANS)
  test(`${name} ${slant}: every drag of 0.3 m ends as stored`, () => {
    const { names } = PLANS[name];
    const run = singleDrags(name, slant, { distances: [0.3], turns: [] });
    const stored = readStored(`singles/${name}-${slant}`, names);
    const changes = changesBetween(stored, run, { names, partial: true });
    assert.ok(
      !changes.length,
      `${describeChanges(changes)}\n\nIf this is meant, run npm run test:geometry: it has every plan.`
    );
  });

test('dragged back, a step of 2 mm is grabbed, not the slanted wall beside it', () => {
  const { names } = PLANS.two;
  const dragFrom = (plan, key) => dragsOf(readState(plan), names, [0.1]).get(key);
  const plan = openPlan('two', 'up0.1');
  const { dragged } = dragOnce(plan, dragFrom(plan, 'B 5,2.96 left 0.1'));
  const saved = dragged.copy();
  const { state, back } = tryDrag(saved, dragFrom(saved, 'R2 wall 5,3.159 out 0.1'), {
    back: true,
  });
  assert.ok(state);
  assert.deepEqual(differences(readState(saved), back.state, { names }), []);
});
