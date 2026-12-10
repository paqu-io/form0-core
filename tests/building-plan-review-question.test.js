import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewQuestion } from '../src/building-plan/review-question.js';
import { fixture } from './helpers/building-plan-reconciliation.js';
import { sharedFacePair } from './helpers/building-plan-v2.js';

// G32 (2026-12-10): "Review wall changes" said only "1 inherited physical value(s) would change",
// so "Keep previous values" read as "keep the plan as it was". It now names the wall and its
// values as the canvas shows them while asking (the new defaults, G27), and the buttons name each
// result rather than a verb: the value with its default, and the value as before when one changes
// and 'preserve' keeps it.

const labels = (question) => question.buttons.map((button) => button.label);

test('a shared wall moved past its width names the wall and its values, from either room (G32)', () => {
  for (const side of [0, 1]) {
    const f = fixture(0.5, 0.2, { sharedWallDrag: 'move_wall' });
    f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask', sharedWallDrag: 'move_wall' });
    const faceId = sharedFacePair(f.domain.getSnapshot().floors[0])[side];
    const result = f.domain.apply({
      type: 'resize_face',
      floorId: f.floorId,
      faceId,
      distance: side ? 0.3 : -0.3,
    });
    assert.equal(result.status, 'pending');
    const question = result.uiOperations[0].params;
    assert.equal(question.title, 'Review wall changes');
    assert.equal(
      question.message,
      'W8.1 (part of W8) is now an interior wall: its Thickness is shown at the interior default, 200 mm. It was 500 mm.',
      `side ${side}`
    );
    assert.deepEqual(labels(question), [
      '200 mm, interior default',
      '500 mm, as before',
      'Cancel operation',
    ]);
    assert.deepEqual(
      question.buttons.map((button) => button.id),
      ['apply', 'preserve', 'cancel']
    );
  }
});

/** A plan of walls on one floor, for the question alone. */
const plan = (walls) => ({ floors: [{ id: 'floor', walls }] });
const { meta } = fixture(0.5, 0.2);
const specifications = meta.properties;
const current = plan([
  { id: 'w8', autoLabel: 'W8', exposure: 'exterior' },
  { id: 'w5', autoLabel: 'W5', exposure: 'exterior', values: { wall_label: 'North' } },
]);
const candidate = plan([
  { id: 'w8-1', autoLabel: 'W8.1', exposure: 'interior' },
  { id: 'w5', autoLabel: 'W5', exposure: 'exterior', values: { wall_label: 'North' } },
]);
const thickness = {
  floorId: 'floor',
  wallId: 'w8-1',
  fromWallId: 'w8',
  property: 'wall_thickness',
  before: 0.5,
  after: 0.2,
  exposureChanged: true,
};
const height = {
  floorId: 'floor',
  wallId: 'w5',
  fromWallId: 'w5',
  property: 'wall_height',
  before: 3,
  after: 2.7,
  exposureChanged: false,
};
const ask = (inherited, options = {}) =>
  reviewQuestion({
    inherited,
    transfers: [],
    candidate,
    current,
    specifications,
    reseats: true,
    ...options,
  });

test('one value on a wall that keeps its exposure: the wall by its label (G32)', () => {
  const question = ask([height]);
  assert.equal(question.message, "North's Height is shown at the new default, 2.7 m. It was 3 m.");
  assert.deepEqual(labels(question), ['2.7 m, new default', '3 m, as before', 'Cancel operation']);
});

test('several values: each wall and its values listed, the buttons generic (G32)', () => {
  const question = ask([
    thickness,
    height,
    { ...height, property: 'wall_thickness', before: 0.5, after: 0.3 },
  ]);
  assert.equal(
    question.message,
    'These values are shown at their new defaults: W8.1 (part of W8), now interior: Thickness 200 mm (was 500 mm); North: Height 2.7 m (was 3 m), Thickness 300 mm (was 500 mm).'
  );
  assert.deepEqual(labels(question), [
    'New defaults, as shown',
    'Previous values',
    'Cancel operation',
  ]);
});

test('answers to copy too: both sentences, and the buttons copy (G32)', () => {
  const question = ask([thickness], { transfers: [{ wallId: 'w8' }] });
  assert.equal(
    question.message,
    'W8.1 (part of W8) is now an interior wall: its Thickness is shown at the interior default, 200 mm. It was 500 mm. This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.'
  );
  assert.deepEqual(labels(question), [
    '200 mm, interior default, and copy answers',
    '500 mm, as before, and copy answers',
    'Cancel operation',
  ]);
});

test('a width a contact changes, on an edit the previous values do not prepare again: generic buttons (G32)', () => {
  const question = ask([thickness], { reseats: false });
  assert.match(question.message, /^W8\.1 \(part of W8\) is now an interior wall/);
  assert.deepEqual(labels(question), [
    'New defaults, as shown',
    'Previous values',
    'Cancel operation',
  ]);
});
