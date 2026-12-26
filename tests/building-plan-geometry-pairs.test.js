import test from 'node:test';
import assert from 'node:assert/strict';
import { pairChanges, pairsNotBack } from './geometry/pair-changes.js';
import { parseState } from './geometry/plan-state.js';
import { linesOfRun, parseStored } from './geometry/stored-results.js';

// How the geometry suite compares a drag, a Save and the drags after it, on made-up results: no drag
// is tried here.

const names = ['B'];
const state = (text) => parseState(text, names);
const room = (left, bottom, wall = 'W3') =>
  state(`B ${left},0 W1 0.2; 5,0 W2 0.2; 5,${bottom} ${wall} 0.2; ${left},${bottom} W4 0.2`);
const start = room(0, 3);
const corner = (key, at, by) => [key, { key, kind: 'corner', room: 0, at, by, distance: 0.1 }];
const FIRST = 'B 5,3 down 0.1';
const [LEFT, UP] = ['B 0,0 left 0.1', 'B 0,0 up 0.1'];
const refused = { refusal: 'refused wall_clearance_conflict' };

/** One first drag that leaves `there`, and the two after it. */
const pairs = (there, left, up) => {
  const tried = new Map([corner(LEFT, [0, 0], [-0.1, 0]), corner(UP, [0, 0], [0, -0.1])]);
  const results = new Map([
    [LEFT, left],
    [UP, up],
  ]);
  return {
    start,
    tried: new Map([corner(FIRST, [5, 3], [0, 0.1])]),
    results: new Map([[FIRST, there]]),
    after: new Map(there.state ? [[FIRST, { start: there.state, tried, results }]] : []),
    refusedApart: true,
  };
};
const goes = (...room3) => ({ state: room(...room3) });
const was = pairs(goes(0, 3.1), goes(-0.1, 3.1), goes(-0.2, 3.1));
const told = (now) => pairChanges(was, now, { names }).map(({ key, kind }) => [key, kind]);

test('the same pairs: nothing changed', () => {
  assert.deepEqual(told(pairs(goes(0, 3.1), goes(-0.1, 3.1), goes(-0.2, 3.1))), []);
});

test('a second drag that ends otherwise or is refused is named with the first', () => {
  assert.deepEqual(told(pairs(goes(0, 3.1), refused, goes(-0.3, 3.1))), [
    [`${FIRST}, then ${LEFT}`, 'refused'],
    [`${FIRST}, then ${UP}`, 'result'],
  ]);
});

test('when the first drag ends otherwise, those after it are counted and only refusals listed', () => {
  const now = pairs(goes(0, 3.2), goes(-0.1, 3.2), refused);
  const [first, second, ...others] = pairChanges(was, now, { names });
  assert.equal(first.key, FIRST);
  assert.match(first.now, /; with it, 1 of the 2 drags after it$/);
  assert.deepEqual([second.key, second.kind], [`${FIRST}, then ${UP}`, 'refused']);
  assert.deepEqual(others, []);
});

test('a first drag refused now is one change; refused then and now is with the single drags', () => {
  assert.deepEqual(told(pairs(refused)), [[FIRST, 'refused']]);
  const none = { start, results: new Map(), after: new Map() };
  assert.deepEqual(pairChanges(none, pairs(refused), { names }), []);
});

test('a wall’s name on the first drag doesn’t repeat on every drag after it', () => {
  const named = (left) => goes(left, 3.1, 'W9');
  assert.deepEqual(told(pairs(named(0), named(-0.1), named(-0.2))), [[FIRST, 'names']]);
});

test('a refused first step is listed when its part stores it: a Split', () => {
  const none = { start, results: new Map(), after: new Map() };
  const now = { ...pairs(refused), refusedApart: false };
  assert.deepEqual(
    pairChanges(none, now, { names }).map(({ key, kind, now: is }) => [key, kind, is]),
    [[FIRST, 'drags', refused.refusal]]
  );
});

test('stored as text and read back, a run is the same', () => {
  const run = pairs(goes(0, 3.1), goes(-0.1, 3.1), refused);
  run.results.set(`${FIRST} / back`, goes(0, 3.05));
  run.after.get(FIRST).results.set(`${LEFT} / back`, { refusal: 'gone' });
  const { lines, refused: why } = linesOfRun(run, names);
  assert.deepEqual(
    lines.map((line) => line.split(' > ')[0]),
    ['start', FIRST, '  back', `  ${LEFT}`, '    back']
  );
  assert.deepEqual(why, [[`${FIRST}, then ${UP}`, refused.refusal]]);
  assert.deepEqual(pairChanges(parseStored(lines, why, names), run, { names }), []);
});

test('dragged back: another outline or a refusal, not a wall that is gone or a name', () => {
  const back = (left, up, there = goes(-0.1, 3.1)) => {
    const run = pairs(goes(0, 3.1), { ...there, back: left }, { ...goes(-0.2, 3.1), back: up });
    return pairsNotBack(run, names).map(({ key }) => key);
  };
  assert.deepEqual(back(goes(0, 3.1, 'W9'), { refusal: 'gone' }), []);
  assert.deepEqual(back(goes(0.1, 3.1), refused), [
    `${FIRST}, then ${LEFT}`,
    `${FIRST}, then ${UP}`,
  ]);
  // It changed nothing: there is nothing to return from.
  assert.deepEqual(back(goes(0.1, 3.1), goes(0, 3.1), goes(0, 3.1)), []);
});
