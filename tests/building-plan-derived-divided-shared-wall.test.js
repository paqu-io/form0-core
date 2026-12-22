import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, lengthOf, plan, returns } from './helpers/example-rounds.js';

// The shared wall's side dragged into its own room (`widen`, the canvas's policy): the wall widens
// up to 0.5 m, then it is two walls. Back again, it is the one wall it was (chunk 6; 2026-12-22).

const labelAt = (floor, faceId) => {
  const row = floor.rooms.flatMap((room) => room.faces).find((face) => face.id === faceId);
  return floor.walls.find((wall) => wall.id === row?.wallId)?.autoLabel;
};
const near = (a, b) => Math.abs(a - b) < 5e-6;
/** Each room's outline, and its walls by label with their lengths. */
const shown = (floor) =>
  floor.rooms.map((room, index) => ({
    outline: room.vertices.map(({ x, y }) => `${x.toFixed(5)},${y.toFixed(5)}`),
    walls: room.faces
      .map((face) => labelAt(floor, face.id))
      .map((label) => `${label} ${lengthOf(floor, index, label).toFixed(5)}`)
      .sort(),
  }));
const open = (name, answers) => plan(name, 'widen', true, answers);

test('two walls made one again leave no short stretch beside a wall with other answers', () => {
  // W3 (the Bedroom's, left of W3.1) is brick, W3.1 concrete; W5 is Room 2's, right of W3.1.
  for (const room of [0, 1])
    for (const distance of [-0.5, -0.7, -1.1, -1.9])
      returns(open('square', true), room, 'W3.1', distance, `room ${room}, ${distance}`);
  for (const distance of [-0.7, -1.1])
    returns(open('c1', true), 0, 'W3.1', distance, `c1, ${distance}`);
});

test('nor in several goes', () => {
  for (const [room, label, length] of [
    [0, 'W3', 3],
    [1, 'W5', 3],
  ]) {
    const p = open('square', true);
    const face = faceOf(p.floor(), room, 'W3.1');
    const walls = p.floor().walls.length;
    for (const distance of [-0.6, -0.5, 0.4, 0.7]) p.applied(face, distance);
    const found = lengthOf(p.floor(), room, label);
    assert.ok(near(found, length), `${label} ${found}`);
    assert.equal(p.floor().walls.length, walls, label);
  }
});

test('the side being dragged keeps the shared wall’s name when the other side joins its neighbour', () => {
  // Without answers Room 2's side of W3.1 is part of W5 once the walls are apart.
  for (const name of ['square', 'c1'])
    for (const distance of [-0.7, -1.1]) {
      const p = open(name, false);
      const face = faceOf(p.floor(), 0, 'W3.1');
      p.applied(face, distance);
      assert.equal(labelAt(p.floor(), face), 'W3.1', `${name} ${distance} out`);
      const labels = p.floor().walls.map((wall) => wall.autoLabel);
      assert.equal(new Set(labels).size, labels.length, labels.join());
      p.applied(face, -distance);
      // Room 2's row was part of W5's meanwhile: it comes back with another id.
      assert.deepEqual(shown(p.floor()), shown(open(name, false).floor()), `${name} ${distance}`);
    }
});

test('with answers of its own, the other side keeps the name while the walls are apart', () => {
  const p = open('square', true);
  const [dragged, other] = [0, 1].map((room) => faceOf(p.floor(), room, 'W3.1'));
  p.applied(dragged, -0.7);
  assert.equal(labelAt(p.floor(), other), 'W3.1');
  assert.notEqual(labelAt(p.floor(), dragged), 'W3.1');
});
