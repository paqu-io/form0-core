import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanPresentation,
  formatBuildingPlanLength,
  parseBuildingPlanLength,
  roundBuildingPlanLength,
} from '../src/index.js';

// Step 4, 4c (T11, 2026-11-30): the canvas's lengths as text, in core so web and mobile share
// them. Metres to the centimetre in the locale's decimal sign; feet and inches to the eighth of an
// inch, the fraction as one glyph (12' 6½"). A pill's text opens in its field and parses as is.

const inches = (value) => value * 0.0254;
const imperial = (metres, options = {}) =>
  formatBuildingPlanLength(metres, { measurementSystem: 'imperial', ...options });

test('metres: two decimals in the locale, no grouping; the unit when asked', () => {
  assert.equal(formatBuildingPlanLength(4.2), '4.20');
  assert.equal(formatBuildingPlanLength(4.2, { locale: 'it' }), '4,20');
  assert.equal(formatBuildingPlanLength(4.2, { locale: 'it-IT' }), '4,20');
  assert.equal(formatBuildingPlanLength(1234.5), '1234.50');
  assert.equal(formatBuildingPlanLength(3.4683), '3.47');
  // Float noise rounds as a typed value does: 1.855 shows 1.86, as 1.855 typed is.
  assert.equal(formatBuildingPlanLength(1.8549999999999982), '1.86');
  assert.equal(formatBuildingPlanLength(0), '0.00');
  assert.equal(formatBuildingPlanLength(2.7, { unit: true }), '2.70 m');
});

test('feet and inches: feet, then inches with the eighth as a glyph', () => {
  for (const [metres, text] of [
    [inches(150), `12' 6"`],
    [3.81, `12' 6"`],
    [inches(150.5), `12' 6½"`],
    [inches(144), `12' 0"`],
    [inches(12.125), `1' 0⅛"`],
    [inches(144.5), `12' 0½"`],
    [inches(6.5), `6½"`],
    [inches(0.5), `½"`],
    [0, `0"`],
    [inches(-6.5), `-6½"`],
  ])
    assert.equal(imperial(metres), text, text);
});

test('feet and inches: every eighth reduced, rounded to the nearest, carried into feet', () => {
  const glyphs = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
  glyphs.forEach((glyph, eighths) => assert.equal(imperial(inches(3 + eighths / 8)), `3${glyph}"`));
  assert.equal(imperial(inches(150.06)), `12' 6"`);
  assert.equal(imperial(inches(150.07)), `12' 6⅛"`);
  // 11.97" is 12" to the eighth: a foot.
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
  assert.equal(feet.formatLength(inches(150.5)), `12' 6½"`);
});
