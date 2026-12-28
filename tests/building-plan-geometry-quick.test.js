import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { changesBetween, describeChanges } from './geometry/changes.js';
import { differences } from './geometry/differences.js';
import { dragOnce, dragsOf, tryDrag } from './geometry/drags.js';
import { PARTS } from './geometry/parts.js';
import { PLANS, QUICK_PLANS, openPlan } from './geometry/plans.js';
import { readState } from './geometry/plan-state.js';
import { SAVED_ROOMS } from './geometry/saved-plans.js';
import { singleDrags } from './geometry/singles.js';
import { readStored } from './geometry/stored-results.js';

// A part of the geometry suite (`npm run test:geometry`), under a minute: on 13 of its plans, every
// corner and wall dragged 0.3 m, back, and back after a Save, beside the stored results; and all of its
// saved plans.

const IF_MEANT = 'If this is meant, run npm run test:geometry: it has every plan.';

for (const [name, slant] of QUICK_PLANS)
  test(`${name} ${slant}: every drag of 0.3 m ends as stored`, () => {
    const { names } = PLANS[name];
    const run = singleDrags(name, slant, { distances: [0.3], turns: [] });
    const stored = readStored(`singles/${name}-${slant}`, names);
    const changes = changesBetween(stored, run, { names, partial: true });
    assert.ok(!changes.length, `${describeChanges(changes)}\n\n${IF_MEANT}`);
  });

// Saved plans, all of them.
for (const [part, told] of [
  ['floors', 'every saved floor is worked out again as stored'],
  ['recorded', 'every drag recorded on a saved plan ends as stored'],
])
  test(told, () => {
    const names = SAVED_ROOMS;
    const changes = PARTS[part].compare(readStored(part, names), PARTS[part].run(), { names });
    assert.ok(!changes.length, `${describeChanges(changes)}\n\n${IF_MEANT}`);
  });

test('on GitHub the suite runs every part once', () => {
  const workflow = new URL('../.github/workflows/geometry.yml', import.meta.url);
  const [, jobs] = /\n +parts:\n((?: +- .+\n)+)/.exec(readFileSync(workflow, 'utf8'));
  assert.deepEqual(jobs.match(/\w+/g).sort(), Object.keys(PARTS).sort());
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
