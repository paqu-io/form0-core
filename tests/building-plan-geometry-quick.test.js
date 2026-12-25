import test from 'node:test';
import assert from 'node:assert/strict';
import { changesBetween, describeChanges } from './geometry/changes.js';
import { PLANS, QUICK_PLANS } from './geometry/plans.js';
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
