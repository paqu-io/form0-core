import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createBuildingPlanPresentation,
  expandBuildingPlanSchema,
  keepsBuildingPlanFieldDraft,
  typeInBuildingPlanField,
} from '../src/index.js';

// The plan's own number fields in a form in feet and inches (the user, 2026-12-30): they show and
// take what the drawing does, `8' 10"`, where a browser's number box made 810 of it. The value stays
// a number of metres and the field a NumericField; every other number field is as it was.

const meta = expandBuildingPlanSchema({
  form: {
    elements: [
      { type: 'BuildingPlanSection', key: 'plan', data_name: 'plan', node_overrides: {} },
      { type: 'NumericField', key: 'cost', data_name: 'cost', label: 'Cost' },
    ],
  },
}).buildingPlanMeta[0];
const field = (node, name) => meta.repeatablesByNodeKey[node].fieldsByOriginalDataName[name].field;
const height = field('floors', 'floor_structural_clear_height');
const elevation = field('floors', 'floor_elevation');
const thickness = field('walls', 'wall_thickness');
const area = field('rooms', 'room_area');
const presents = (measurementSystem, locale = 'en') =>
  createBuildingPlanPresentation({ metadata: [meta], measurementSystem, locale });
const feet = presents('imperial');
const metres = presents('si');
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test('only the lengths and thicknesses of a plan in feet and inches take them', () => {
  const cost = { type: 'NumericField', key: 'cost', data_name: 'cost' };
  assert.deepEqual([height, thickness, area, cost].map(feet.readsFeet), [true, true, false, false]);
  assert.deepEqual([height, thickness, area, cost].map(metres.readsFeet), Array(4).fill(false));
  assert.deepEqual([height, thickness, area, cost].map(feet.measureOf), [
    'length',
    'thickness',
    'area',
    null,
  ]);
});

test('a height is shown and typed as on the drawing', () => {
  assert.equal(feet.fieldText(height, 2.6924), `8' 10"`);
  assert.equal(feet.fieldText(height, null), '');
  assert.equal(feet.fieldText(elevation, -2.4384), `-8' 0"`);
  for (const [typed, expected] of [
    [`8' 10"`, 2.6924],
    [`8'10`, 2.6924],
    ['8 10', 2.6924],
    ['8 ft 10 in', 2.6924],
    [`6' 8 1/2”`, 2.0447],
    ['6.5', 1.9812],
    ['6,5', 1.9812],
    ['80"', 2.032],
    ['0', 0],
  ])
    close(feet.readField(height, typed), expected);
  close(feet.readField(height, '2.7 m'), 2.700338);
  close(feet.readField(elevation, `-8' 6"`), -2.5908);
});

test('a thickness is in inches, its mark or not', () => {
  assert.equal(feet.fieldText(thickness, 0.123825), `4 7/8"`);
  assert.equal(feet.fieldText(thickness, 0.015875), `5/8"`);
  assert.equal(feet.fieldText(thickness, 0.3556), `14"`);
  assert.equal(feet.fieldText(thickness, 0), `0"`);
  for (const typed of ['4 7/8"', '4 7/8', '4.875', '4,875', '4 7/8 in'])
    close(feet.readField(thickness, typed), 0.123825);
  close(feet.readField(thickness, '5/8'), 0.015875);
  close(feet.readField(thickness, `1' 2"`), 0.3556);
  close(feet.readField(thickness, '100 mm'), 0.100012);
});

test('half an inch can start with its point', () => {
  close(feet.readField(thickness, '.5'), 0.0127);
  close(feet.readField(thickness, ',5'), 0.0127);
  close(feet.readField(height, `8' 10.5"`), 2.7051);
});

test('what is no length yet is told from an empty field', () => {
  for (const text of ['', ' ', '-']) assert.equal(feet.readField(height, text), null);
  for (const text of ['abc', `8' 10 1/`, '8 1 0 2', `8' 10" x`, '1/0"'])
    assert.equal(feet.readField(height, text), undefined, text);
});

test('what a field shows reads back as itself', () => {
  for (let sixteenths = 0; sixteenths <= 16 * 12 * 12; sixteenths += 5) {
    const value = (sixteenths * 0.0254) / 16;
    close(feet.readField(height, feet.fieldText(height, value)), value);
    close(feet.readField(thickness, feet.fieldText(thickness, value)), value);
  }
});

test('in metres a field shows and takes the number it did, half a millimetre of thickness too', () => {
  assert.equal(metres.fieldText(height, 2.7), '2.7');
  assert.equal(metres.fieldText(thickness, 0.12), '120');
  assert.equal(metres.fieldText(thickness, 0.0125), '12.5');
  close(metres.readField(thickness, '12.5'), 0.0125);
  close(metres.readField(height, '2.705'), 2.705);
  assert.equal(metres.readField(height, ''), null);
  assert.equal(metres.readField(height, `8' 10"`), undefined);
});

test("a text that can't be read has its message, with a length as the field takes it", () => {
  assert.equal(feet.unreadField(height), `Not a length: type it like 8' 6"`);
  assert.equal(feet.unreadField(thickness), `Not a length: type it like 4 1/2"`);
  for (const [of, text] of [
    [height, `8' 6"`],
    [thickness, `4 1/2"`],
  ])
    assert.equal(feet.fieldText(of, feet.readField(of, text)), text);
});

/** Types a text a character at a time, the form answering each with the value it keeps. */
function type(text, presentation, of, value = null) {
  let [now, draft] = [value, null];
  const shown = [];
  for (let length = 1; length <= text.length; length += 1) {
    const read = (typed) => presentation.readField(of, typed);
    const press = typeInBuildingPlanField(text.slice(0, length), { value: now, draft, read });
    if (press.changed) now = press.value;
    draft = keepsBuildingPlanFieldDraft(press.draft, now);
    shown.push(draft ? draft.text : presentation.fieldText(of, now));
  }
  return { shown, value: now, draft };
}

test('a field keeps what is typed in it as it is typed, and the last length it understood', () => {
  const steps = (text) => Array.from(text, (_, index) => text.slice(0, index + 1));
  for (const [text, presentation, of, expected] of [
    ['62.55', metres, thickness, 0.06255],
    ['4.875', feet, thickness, 0.123825],
    [`8' 10"`, feet, height, 2.6924],
    [`8' 10 1/`, feet, height, 2.6924],
  ]) {
    const typed = type(text, presentation, of);
    assert.deepEqual(typed.shown, steps(text));
    close(typed.value, expected);
  }
  assert.equal(type('abc', feet, height, 2.6924).value, 2.6924);
});

test('a value from elsewhere takes the place of what was typed', () => {
  const { draft } = type(`8'`, feet, height);
  assert.equal(keepsBuildingPlanFieldDraft(draft, 2.4384), draft);
  assert.equal(keepsBuildingPlanFieldDraft(draft, 3), null);
});
