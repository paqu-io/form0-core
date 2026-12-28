import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fadedTo,
  linePaint,
  surfacePaint,
  view3dBase,
  view3dNote,
} from '../src/building-plan/canvas/internals.js';

// The 3D view's colours, mixed from the plan's four (2026-12-24), and its one line for what isn't
// drawn.

const base = {
  ink: [0, 0, 0],
  card: [255, 255, 255],
  ground: [200, 200, 200],
  accent: [0, 0, 255],
};
const paint = (tone, more = {}) => surfacePaint({ tone, own: false, shade: 0, ...more }, base);
const light = ({ rgb }) => rgb.reduce((sum, value) => sum + value, 0);

test('surfaces: floor the lightest, then walls, bands, beams; tops the darkest', () => {
  const tones = ['floor', 'wall', 'reveal', 'band', 'beam', 'beam_top', 'wall_top'];
  const lights = tones.map((tone) => light(paint(tone)));
  assert.deepEqual(
    [...lights].sort((a, b) => b - a),
    lights
  );
  assert.equal(new Set(lights).size, tones.length);
});
test('surfaces: a face turned away is darker, one of unknown height paler', () => {
  assert.ok(light(paint('wall', { shade: 1 })) < light(paint('wall')));
  assert.ok(light(paint('wall', { unknown: true })) > light(paint('wall')));
});
test("surfaces: the entry's own in the accent, its top whole; glass see-through", () => {
  const [r, , b] = paint('wall', { own: true }).rgb;
  assert.ok(b > r);
  assert.deepEqual(paint('wall_top', { own: true }).rgb, base.accent);
  assert.deepEqual(paint('glass'), { rgb: base.accent, opacity: 0.16 });
  assert.ok(paint('glass', { own: true }).opacity > 0.16);
});
test('surfaces: what stands around lies on the ground, darker than it', () => {
  assert.ok(light(paint('around')) < 600);
  assert.ok(light(paint('footprint')) < light(paint('around')));
});

test('lines: edges darker than the thin ones; own in the accent', () => {
  const line = (tone, own = false) => linePaint({ tone, own }, base);
  assert.ok(line('edge')[0] < line('thin')[0]);
  assert.deepEqual(line('thin', true), base.accent);
});

test('a faded wall: its lines hold longest, then its top, then its faces', () => {
  assert.deepEqual([fadedTo(1, 'wall'), fadedTo(1, 'wall_top'), fadedTo(1, null)], [1, 1, 1]);
  assert.ok(Math.abs(fadedTo(0.1, 'wall') - 0.1) < 0.005);
  assert.ok(fadedTo(0.1, 'wall_top') > fadedTo(0.1, 'wall'));
  assert.ok(fadedTo(0.1, null) > fadedTo(0.1, 'wall_top'));
});

test('what has no height is said once, by name up to three', () => {
  const things = (...names) => ({ floorId: 'f1', notDrawn: names.map((name) => ({ name })) });
  assert.equal(view3dNote(things()), null);
  assert.equal(view3dNote(things('D1')), "D1 isn't drawn until its height is known");
  assert.equal(view3dNote(things('D1', 'W2')), "D1, W2 aren't drawn until their heights are known");
  assert.equal(
    view3dNote(things('a', 'b', 'c', 'd')),
    "4 doors, windows or beams aren't drawn until their heights are known"
  );
});

test('floors without a story elevation: named, or the one shown for all', () => {
  const note = (noLevel, notDrawn = []) => view3dNote({ floorId: 'f1', notDrawn, noLevel });
  const [own, attic] = [
    { id: 'f1', name: 'Upper floor 1' },
    { id: 'f2', name: 'Attic' },
  ];
  assert.equal(note([attic]), "Attic isn't shown until its story elevation is known");
  assert.equal(
    note([attic, { id: 'f3', name: 'Roof' }]),
    "Attic, Roof aren't shown until their story elevations are known"
  );
  assert.equal(note([own]), 'Floors below show once this floor has its story elevation');
  assert.equal(
    note([attic], [{ name: 'D1' }]),
    "D1 isn't drawn until its height is known · Attic isn't shown until its story elevation is known"
  );
});

test('the four come from the plan’s theme, however it writes its colours', () => {
  const theme = {
    symbol: '#000',
    room: 'rgb(255, 255, 255)',
    ground: '#c8c8c8ff',
    accent: '#0000ff',
  };
  assert.deepEqual(view3dBase(theme), base);
});
