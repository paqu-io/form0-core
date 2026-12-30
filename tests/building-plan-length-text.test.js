import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanPresentation,
  parseBuildingPlanLength,
  roundBuildingPlanLength,
} from '../src/index.js';

// Step 4 (T10, T11, 2026-11-30): a length typed on the canvas, in the plan's units, to metres,
// rounded to what the pills can show: the millimetre, or the sixteenth of an inch (4c-3; was the
// centimetre and the eighth). Shared by web and mobile, and by what a laser meter types in
// keyboard mode.

const si = (text, locale = 'en') => parseBuildingPlanLength(text, { locale });
const imperial = (text) => parseBuildingPlanLength(text, { measurementSystem: 'imperial' });
const inches = (value) => Number((value * 0.0254).toFixed(6));

test('metres: a point or a comma, with or without a unit, rounded to the millimetre', () => {
  for (const [text, value] of [
    ['4.20', 4.2],
    ['4,20', 4.2],
    [' 4.2 ', 4.2],
    ['.6', 0.6],
    ['3.5 m', 3.5],
    ['3.5M', 3.5],
    ['420 cm', 4.2],
    ['4200mm', 4.2],
    ['4205 mm', 4.205],
    ['0.605', 0.605],
    ['3.456 m', 3.456],
    ['3.4567', 3.457],
    ['420.5 cm', 4.205],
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

test('feet and inches: the usual ways of writing them, rounded to the sixteenth of an inch', () => {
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
    // A fraction of two figures is one fraction, not 1 5/16" (2026-12-30).
    [`15/16"`, inches(15 / 16)],
    [`11/16"`, inches(11 / 16)],
    [`6 13/16"`, inches(6 + 13 / 16)],
    [`12' 11/16"`, inches(144 + 11 / 16)],
    [`12' 0 15/16`, inches(144 + 15 / 16)],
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
    [`1' 0 1/16"`, inches(12.0625)],
    [`12' 6 5/16"`, inches(150.3125)],
    [`0.03"`, 0],
  ])
    assert.deepEqual(imperial(text), { value }, text);
});

test('feet and inches: anything else is not a length', () => {
  for (const text of ['', 'abc', `-12'`, `12' 6" 3`, `1/0"`])
    assert.deepEqual(imperial(text), { error: 'not_a_length', example: `12' 6"` }, text);
});

test('rounding: half a millimetre up, a sixteenth of an inch to the nearest', () => {
  assert.equal(roundBuildingPlanLength(0.6055), 0.606);
  assert.equal(roundBuildingPlanLength(1.0005), 1.001);
  assert.equal(roundBuildingPlanLength(2.3444), 2.344);
  assert.equal(roundBuildingPlanLength(4.2), 4.2);
  assert.equal(roundBuildingPlanLength(inches(150.03), 'imperial'), inches(150));
  assert.equal(roundBuildingPlanLength(inches(150.04), 'imperial'), inches(150.0625));
});

test("the presentation parses in the form's units and locale", () => {
  const presentation = createBuildingPlanPresentation({ locale: 'it-IT' });
  assert.deepEqual(presentation.parseLength('4,2'), { value: 4.2 });
  assert.deepEqual(presentation.parseLength('x'), { error: 'not_a_length', example: '4,20' });
  const feet = createBuildingPlanPresentation({ measurementSystem: 'imperial' });
  assert.deepEqual(feet.parseLength('12 6'), { value: inches(150) });
});
