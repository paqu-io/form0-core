import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanPresentation,
  formatBuildingPlanLength,
  parseBuildingPlanLength,
  roundBuildingPlanLength,
} from '../src/index.js';

// Step 4, 4c (T11, 2026-11-30): the canvas's lengths as text, in core so web and mobile share
// them. 4c-3: metres to the centimetre in the locale's decimal sign, the millimetre when there is
// one (4.205); feet and inches to the sixteenth of an inch, the fraction in plain text
// (12' 6 1/2", as typed; the glyphs were hard to read). A pill's text opens in its field and
// parses as is.

const inches = (value) => value * 0.0254;
const imperial = (metres, options = {}) =>
  formatBuildingPlanLength(metres, { measurementSystem: 'imperial', ...options });

test('metres: two decimals in the locale, three when there is a millimetre; the unit when asked', () => {
  assert.equal(formatBuildingPlanLength(4.2), '4.20');
  assert.equal(formatBuildingPlanLength(4.2, { locale: 'it' }), '4,20');
  assert.equal(formatBuildingPlanLength(4.2, { locale: 'it-IT' }), '4,20');
  assert.equal(formatBuildingPlanLength(1234.5), '1234.50');
  assert.equal(formatBuildingPlanLength(3.4683), '3.468');
  assert.equal(formatBuildingPlanLength(4.205, { locale: 'it' }), '4,205');
  assert.equal(formatBuildingPlanLength(4.25), '4.25');
  assert.equal(formatBuildingPlanLength(4.2004), '4.20');
  // Float noise rounds as a typed value does: 1.855 shows 1.855.
  assert.equal(formatBuildingPlanLength(1.8549999999999982), '1.855');
  assert.equal(formatBuildingPlanLength(0), '0.00');
  assert.equal(formatBuildingPlanLength(2.7, { unit: true }), '2.70 m');
});

test('feet and inches: feet, then inches and a plain fraction', () => {
  for (const [metres, text] of [
    [inches(150), `12' 6"`],
    [3.81, `12' 6"`],
    [inches(150.5), `12' 6 1/2"`],
    [inches(144), `12' 0"`],
    [inches(12.125), `1' 0 1/8"`],
    [inches(144.5), `12' 0 1/2"`],
    [inches(6.5), `6 1/2"`],
    [inches(0.5), `1/2"`],
    [0, `0"`],
    [inches(-6.5), `-6 1/2"`],
    [1, `3' 3 3/8"`],
    [0.9, `2' 11 7/16"`],
  ])
    assert.equal(imperial(metres), text, text);
});

test('feet and inches: every sixteenth reduced, rounded to the nearest, carried into feet', () => {
  const fractions = ['', '1/16', '1/8', '3/16', '1/4', '5/16', '3/8', '7/16', '1/2'];
  fractions.forEach((fraction, sixteenths) =>
    assert.equal(imperial(inches(3 + sixteenths / 16)), `3${fraction ? ` ${fraction}` : ''}"`)
  );
  assert.equal(imperial(inches(3 + 15 / 16)), `3 15/16"`);
  assert.equal(imperial(inches(150.03)), `12' 6"`);
  assert.equal(imperial(inches(150.04)), `12' 6 1/16"`);
  // 11.97" is 12" to the sixteenth: a foot.
  assert.equal(imperial(inches(11.97)), `1' 0"`);
  assert.equal(imperial(inches(143.99)), `12' 0"`);
});

test('feet and inches: the marks carry the unit, so none is added', () => {
  assert.equal(imperial(inches(150), { unit: true }), `12' 6"`);
});

test('the fraction glyphs parse, so a pill opens in its field as it reads', () => {
  const parse = (text) => parseBuildingPlanLength(text, { measurementSystem: 'imperial' });
  for (const [text, value] of [
    [`6½"`, inches(6.5)],
    [`12' 6½"`, inches(150.5)],
    [`12' 6 ½"`, inches(150.5)],
    [`12' 0½"`, inches(144.5)],
    [`12' ½"`, inches(144.5)],
    [`½"`, inches(0.5)],
    [`1' 0⅛"`, inches(12.125)],
    [`3⅞"`, inches(3.875)],
    [`12' 6 1⁄2"`, inches(150.5)],
  ])
    assert.deepEqual(parse(text), { value: Number(value.toFixed(6)) }, text);
  assert.deepEqual(parseBuildingPlanLength('4½'), { error: 'not_a_length', example: '4.20' });
});

test('round trip: what a pill shows parses back to the rounded length', () => {
  for (let metres = 0; metres < 15; metres += 0.0371) {
    for (const [measurementSystem, locale] of [
      ['si', 'en'],
      ['si', 'it'],
      ['imperial', 'en'],
    ]) {
      const text = formatBuildingPlanLength(metres, { measurementSystem, locale });
      assert.deepEqual(
        parseBuildingPlanLength(text, { measurementSystem, locale }),
        { value: roundBuildingPlanLength(metres, measurementSystem) },
        `${metres} ${measurementSystem} ${locale}: ${text}`
      );
    }
  }
});

test("the presentation formats in the form's units and locale", () => {
  assert.equal(createBuildingPlanPresentation({ locale: 'it-IT' }).formatLength(4.2), '4,20');
  assert.equal(createBuildingPlanPresentation().formatLength(2.7, { unit: true }), '2.70 m');
  const feet = createBuildingPlanPresentation({ measurementSystem: 'imperial' });
  assert.equal(feet.formatLength(inches(150.5)), `12' 6 1/2"`);
});
