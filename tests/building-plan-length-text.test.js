import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanPresentation,
  parseBuildingPlanLength,
  roundBuildingPlanLength,
} from '../src/index.js';

// Step 4 (T10, T11, 2026-11-30): a length typed on the canvas, in the plan's units, to metres,
// rounded to what the pills show (the centimetre, or the eighth of an inch). Shared by web and
// mobile, and by what a laser meter types in keyboard mode.

const si = (text, locale = 'en') => parseBuildingPlanLength(text, { locale });
const imperial = (text) => parseBuildingPlanLength(text, { measurementSystem: 'imperial' });
const inches = (value) => Number((value * 0.0254).toFixed(6));

test('metres: a point or a comma, with or without a unit, rounded to the centimetre', () => {
  for (const [text, value] of [
    ['4.20', 4.2],
    ['4,20', 4.2],
    [' 4.2 ', 4.2],
    ['.6', 0.6],
    ['3.5 m', 3.5],
    ['3.5M', 3.5],
    ['420 cm', 4.2],
    ['4200mm', 4.2],
    ['0.605', 0.61],
    ['3.456 m', 3.46],
    ['0', 0],
    // Half typed (4a hand test): a trailing point or comma is the number before it.
    ['0.', 0],
    ['4,', 4],
    ['4. m', 4],
  ])
    assert.deepEqual(si(text), { value }, text);
  assert.deepEqual(si('4,2', 'it'), { value: 4.2 });
});

test('metres: anything else is not a length, with an example in the locale', () => {
  for (const text of ['', 'abc', '-1', '4.2.1', '12\' 6"', '1/2', '.', '4..'])
    assert.deepEqual(si(text), { error: 'not_a_length', example: '4.20' }, text);
  assert.deepEqual(si('x', 'it'), { error: 'not_a_length', example: '4,20' });
});

test('feet and inches: the usual ways of writing them, rounded to the eighth of an inch', () => {
  for (const [text, value] of [
    [`12' 6"`, inches(150)],
    [`12'6"`, inches(150)],
    [`12'-6"`, inches(150)],
    [`12' 6`, inches(150)],
    ['12 6', inches(150)],
    [`12' 6 1/2"`, inches(150.5)],
    ['12 6 1/2', inches(150.5)],
    [`12'`, inches(144)],
    [`150"`, inches(150)],
    [`6 1/2"`, inches(6.5)],
    [`6.5"`, inches(6.5)],
    [`1/2"`, inches(0.5)],
    ['12.5', inches(150)],
    ['12', inches(144)],
    ['12′ 6″', inches(150)],
    ['12’ 6”', inches(150)],
    [`12'' `, inches(12)],
    ['3.81 m', 3.81],
    ['381 cm', 3.81],
    ['12.', inches(144)],
    [`12' 6."`, inches(150)],
    [`0.1"`, inches(0.125)],
    [`1' 0 1/16"`, inches(12.125)],
  ])
    assert.deepEqual(imperial(text), { value }, text);
});

test('feet and inches: anything else is not a length', () => {
  for (const text of ['', 'abc', `-12'`, `12' 6" 3`, `1/0"`])
    assert.deepEqual(imperial(text), { error: 'not_a_length', example: `12' 6"` }, text);
});

test('rounding: half a centimetre up, an eighth of an inch to the nearest', () => {
  assert.equal(roundBuildingPlanLength(0.605), 0.61);
  assert.equal(roundBuildingPlanLength(1.005), 1.01);
  assert.equal(roundBuildingPlanLength(2.344), 2.34);
  assert.equal(roundBuildingPlanLength(inches(150.06), 'imperial'), inches(150));
  assert.equal(roundBuildingPlanLength(inches(150.07), 'imperial'), inches(150.125));
});

test("the presentation parses in the form's units and locale", () => {
  const presentation = createBuildingPlanPresentation({ locale: 'it-IT' });
  assert.deepEqual(presentation.parseLength('4,2'), { value: 4.2 });
  assert.deepEqual(presentation.parseLength('x'), { error: 'not_a_length', example: '4,20' });
  const feet = createBuildingPlanPresentation({ measurementSystem: 'imperial' });
  assert.deepEqual(feet.parseLength('12 6'), { value: inches(150) });
});
