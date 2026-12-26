import test from 'node:test';
import assert from 'node:assert/strict';
import { changesBetween } from './geometry/changes.js';
import { parseState, stateText } from './geometry/plan-state.js';

// What the geometry suite counts as a changed result (decided 2026-12-25), on made-up results: no
// drag is tried here.

const names = ['B', 'R2'];
const START =
  'B 0,0 W1 0.2; 5,0 W2 0.2; 5,3 W3.1 0.2 R2; 3,3s W3 0.2; 0,3 W4 0.2 | ' +
  'R2 3,3.2 W3.1 0.2 B; 5,3.2s W5 0.2; 8,3.2 W6 0.2; 8,6.2 W7 0.2; 3,6.2 W8 0.2 | door1 4.05,3.1 W3.1';
const start = parseState(START, names);
const KEY = 'B 0,0 up 0.1';
const drag = { key: KEY, kind: 'corner', room: 0, at: [0, 0], by: [0, -0.1], distance: 0.1 };
/** The start with some text replaced, as a result. */
const goes = (...replaced) => ({
  state: parseState(
    replaced.reduce((text, [from, to]) => {
      assert.ok(text.includes(from), from);
      return text.replace(from, to);
    }, START),
    names
  ),
});
const DRAGGED = ['B 0,0 W1', 'B 0,-0.1 W1'];
const side = (steps) => ({
  start,
  tried: new Map([[KEY, drag]]),
  results: new Map(
    Object.entries(steps).map(([step, of]) => [step ? `${KEY} / ${step}` : KEY, of])
  ),
});
const kinds = (was, now, options) =>
  changesBetween(side(was), side(now), { names, ...options }).map(({ kind }) => kind);

test('a state read back from its text is the same', () => {
  assert.equal(stateText(start, names), START);
});

test('0.02 mm or more is another result, less is not', () => {
  const was = { '': goes(DRAGGED) };
  assert.deepEqual(kinds(was, { '': goes(DRAGGED, ['8,6.2 W7', '8,6.20001 W7']) }), []);
  assert.deepEqual(kinds(was, { '': goes(DRAGGED, ['8,6.2 W7', '8,6.2001 W7']) }), ['wrong']);
  assert.deepEqual(kinds(was, { '': goes(['B 0,0 W1', 'B 0,-0.1001 W1']) }), ['result']);
});

test('a new refusal, another reason, and a drag that goes now', () => {
  const refused = { '': { refusal: 'refused wall_clearance_conflict' } };
  assert.deepEqual(kinds({ '': goes(DRAGGED) }, refused), ['refused']);
  assert.deepEqual(kinds(refused, { '': { refusal: 'refused overlapping_rooms' } }), ['reason']);
  assert.deepEqual(kinds(refused, { '': goes(DRAGGED) }), ['better']);
  assert.deepEqual(kinds(refused, refused), []);
});

test('a wall’s thickness, the room beyond it, and a door count; a name is listed apart', () => {
  const was = { '': goes(DRAGGED) };
  const now = (...replaced) => kinds(was, { '': goes(DRAGGED, ...replaced) });
  assert.deepEqual(now(['W7 0.2', 'W7 0.25']), ['wrong']);
  assert.deepEqual(now(['W5 0.2', 'W5 0.2 B']), ['result']);
  assert.deepEqual(now(['door1 4.05', 'door1 4.06']), ['wrong']);
  assert.deepEqual(now(['W7 0.2', 'W9 0.2']), ['names']);
});

test('a wall’s answer counts, and one that is on no wall any more looks wrong', () => {
  const answered = ['W3 0.2', 'W3 brick/paint 0.2'];
  const was = { '': goes(DRAGGED, answered) };
  assert.equal(stateText(was[''].state, names).includes('3,3s W3 brick/paint 0.2;'), true);
  assert.deepEqual(kinds(was, was), []);
  assert.deepEqual(kinds(was, { '': goes(DRAGGED, answered, ['W5 0.2', 'W5 brick 0.2']) }), [
    'result',
  ]);
  const lost = { ...side({ '': goes(DRAGGED) }), start: goes(answered).state };
  const [change] = changesBetween({ ...side(was), start: lost.start }, lost, { names });
  assert.equal(change.kind, 'wrong');
  assert.deepEqual(change.wrong, [
    'the answer brick is on no wall any more',
    'the answer paint is on no wall any more',
  ]);
});

test('a Split point that is gone, with the outline as it was', () => {
  const divided = { '': goes(DRAGGED, ['5,3 W3.1', '5,3x W3.1']) };
  assert.deepEqual(kinds(divided, { '': goes(DRAGGED) }), ['result']);
});

test('an outline that starts at another corner is the same', () => {
  const turned = ['B 0,-0.1 W1 0.2; 5,0 W2 0.2; ', 'B 5,0 W2 0.2; '];
  const last = ['0,3 W4 0.2 |', '0,3 W4 0.2; 0,-0.1 W1 0.2 |'];
  assert.deepEqual(kinds({ '': goes(DRAGGED) }, { '': goes(DRAGGED, turned, last) }), []);
});

test('the ways back: none stored means the plan returns', () => {
  const there = { '': goes(DRAGGED) };
  const off = goes(['8,6.2 W7', '8,6.3 W7']);
  assert.deepEqual(kinds(there, { ...there, saved: off }), ['stays']);
  assert.deepEqual(kinds({ ...there, saved: off }, { ...there, saved: off }), []);
  assert.deepEqual(kinds({ ...there, back: { refusal: 'gone' } }, there), ['better']);
  assert.deepEqual(kinds(there, { ...there, back: goes(['W7 0.2', 'W9 0.2']) }), ['names']);
  // It didn't return before either: another result, not a new fault.
  const further = goes(['8,6.2 W7', '8,6.4 W7']);
  assert.deepEqual(kinds({ ...there, saved: off }, { ...there, saved: further }), ['result']);
  const refused = { refusal: 'refused overlapping_rooms' };
  assert.deepEqual(kinds({ ...there, saved: off }, { ...there, saved: refused }), ['refused']);
  assert.deepEqual(kinds(there, { ...there, saved: refused }), ['stays']);
});

test('a turned plan that goes otherwise, unless only the plan as drawn was tried', () => {
  const there = { '': goes(DRAGGED) };
  const otherwise = { ...there, mirrored: goes(['B 0,0 W1', 'B 0,-0.3 W1']) };
  assert.deepEqual(kinds(there, otherwise), ['turned']);
  assert.deepEqual(kinds(otherwise, there), ['better']);
  assert.deepEqual(kinds(otherwise, there, { partial: true }), []);
});
