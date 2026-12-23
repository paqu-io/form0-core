import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, faceOf, lengthOf, plan, state } from './helpers/example-rounds.js';

// The slanted shared wall W3.1 dragged past the end of the room's own wall W3 beside it (chunk 6, agreed
// 2026-12-22): W3 ends where the two walls stand now, by the rule W3's own drag goes by
// (`building-plan-derived-slanted-step`), whichever of the two was dragged. Before, W3.1's end ran
// along W3, up to 2.7 m, and dragging it back didn't bring W3 back.

const SLOPE = 0.12; // Room 2's side of W3.1, down per metre to the right
const SLANT = Math.hypot(1, SLOPE); // what a distance square to W3.1 makes along y
// The last but one: where W3 is pulled to, the end of W3.1 at Room 2's wall.
const HEIGHTS = [2.9, 2.6, 2.5, 2.42, 2.39, 2.374565147, 2.3];
const DOWN = [0.03, 0.1, 0.3, 0.6];
const POLICIES = [
  ['move_wall', false],
  ['widen', true],
];
const outlined = (floor) =>
  state(floor).map(({ outline }) => ({ outline, corners: [], walls: [] }));
const has = (room, point) =>
  room.vertices.some((v) => Math.hypot(v.x - point.x, v.y - point.y) < 1.5e-4);

/** The Bedroom's side of W3.1 at `x`, once moved `down` square to it: 0.2 m above Room 2's side. */
const sharedAt = (x, down = 0) => 2.6 + (x - 3) * SLOPE + (down - 0.2) * SLANT;

/** W3's height, how far W3.1 went down: W3's end, and its step to W3.1 (or none). */
function stands(p, y, down, told) {
  const [bedroom] = p.floor().rooms;
  const text = `${told}: ${JSON.stringify(bedroom.vertices.map((v) => [v.x, v.y]))}`;
  const [inner, outer] = [sharedAt(3, down), sharedAt(2.8, down)];
  const x = y < outer ? 3 : y > inner ? 2.8 : 2.8 + (y - outer) / SLOPE;
  assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - x) < 1.5e-3, `W3 to x ${x}, ${text}`);
  assert.ok(has(bedroom, { x: 0, y }), text);
  if (y < outer || y > inner) {
    assert.ok(has(bedroom, { x, y }), text);
    assert.ok(has(bedroom, { x, y: sharedAt(x, down) }), `the step's foot, ${text}`);
  }
  // Nothing of the Bedroom's outline runs along W3 beyond its end.
  for (const v of bedroom.vertices)
    if (v.x > 0.01 && v.x < 4.9 && v.y > 1) assert.ok(v.x > x - 2e-3, `past W3's end, ${text}`);
}

test('the slanted W3.1 dragged down past W3: W3 ends where the walls stand', () => {
  for (const [policy, scoped] of POLICIES)
    for (const y of HEIGHTS)
      for (const down of DOWN) {
        const p = plan('c0', policy, scoped, false);
        p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
        p.applied(faceOf(p.floor(), 0, 'W3.1'), down);
        stands(p, y, down, `${policy}, W3 at ${y}, W3.1 down ${down}`);
      }
});

test('and dragged back, both rooms are as they were', () => {
  for (const [policy, scoped] of POLICIES)
    for (const y of HEIGHTS)
      for (const downs of [[0.03], [0.3], [0.1, 0.2], [0.6, -0.3]]) {
        const p = plan('c0', policy, scoped, false);
        p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
        const before = p.floor();
        const shared = faceOf(before, 0, 'W3.1');
        for (const down of downs) p.applied(shared, down);
        const told = `${policy}, W3 at ${y}, W3.1 down ${downs}, back`;
        // With `move_wall` the Bedroom's side moves the wall back too; with `widen`, from Room 2's.
        const back = downs.reduce((sum, down) => sum + down, 0);
        if (policy === 'move_wall') p.applied(shared, -back);
        else p.applied(faceOf(p.floor(), 1, 'W3.1'), back);
        assert.deepEqual(differences(outlined(before), outlined(p.floor())), [], told);
        assert.equal(p.floor().walls.length, before.walls.length, `${told}: walls`);
      }
});

test('dragged up past W3 from Room 2’s side, and back: the same', () => {
  // Refused before: the step stayed where Room 2's wall now goes.
  for (const [policy, scoped] of POLICIES)
    for (const y of [2.39, 2.374565147, 2.33, 2.2])
      for (const up of [0.03, 0.1, 0.3, 0.6]) {
        const p = plan('c0', policy, scoped, false);
        p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
        const before = p.floor();
        const told = `${policy}, W3 at ${y}, W3.1 up ${up}`;
        p.applied(faceOf(before, 1, 'W3.1'), up);
        stands(p, y, -up, told);
        const [room, back] = policy === 'move_wall' ? [1, -up] : [0, up];
        p.applied(faceOf(p.floor(), room, 'W3.1'), back);
        assert.deepEqual(differences(outlined(before), outlined(p.floor())), [], `${told}, back`);
        // 0.1 up with W3 at 2.2 leaves a 24 mm wall, as before: with the slanted drags still to do.
        const leaves = y === 2.2 && up === 0.1 ? 1 : 0;
        assert.equal(p.floor().walls.length, before.walls.length + leaves, `${told}, back: walls`);
      }
});

test('slanted the other way (c1), a shared wall widened and dragged back past its start: the same', () => {
  // Its end lies past the step's line there: x 2.96, the step at Room 2's wall, x 3.
  for (const answers of [false, true])
    for (const [out, back] of [
      [-0.1, 0.15],
      [-0.4, 0.45],
    ]) {
      const p = plan('c1', 'widen', true, answers);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), out);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), back);
      const [bedroom] = p.floor().rooms;
      const told = `${out}, ${back}: ${JSON.stringify(bedroom.vertices.map((v) => [v.x, v.y]))}`;
      // The Bedroom's side as after 0.05 down directly: at x 3, 3.2 − 0.15 × √(1 + 0.12²).
      for (const point of [
        { x: 3, y: 3 },
        { x: 3, y: 3.2 - 0.15 * SLANT },
      ])
        assert.ok(has(bedroom, point), told);
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 3) < 1e-3, told);
    }
});

test('it doesn’t matter which of the two walls went where first', () => {
  for (const [policy, scoped] of POLICIES)
    for (const y of HEIGHTS)
      for (const down of [0.1, 0.6]) {
        const make = () => plan('c0', policy, scoped, false);
        const [first, other] = [make(), make()];
        first.applied(faceOf(first.floor(), 0, 'W3'), y - 3);
        first.applied(faceOf(first.floor(), 0, 'W3.1'), down);
        // W3 well above first: W3.1 never passes it, and W3's own drag ends it.
        other.applied(faceOf(other.floor(), 0, 'W3'), -1);
        other.applied(faceOf(other.floor(), 0, 'W3.1'), down);
        other.applied(faceOf(other.floor(), 0, 'W3'), y - 2);
        const told = `${policy}, W3 at ${y}, W3.1 down ${down}`;
        assert.deepEqual(differences(outlined(other.floor()), outlined(first.floor())), [], told);
        const lengths = (p) => p.floor().rooms.map((room) => room.faces.length);
        assert.deepEqual(lengths(first), lengths(other), `${told}: walls`);
      }
});

test('a hair off a place where W3’s end changes sides, the next drag goes on as from the place', () => {
  // The web page saves lengths to 0.01 mm. Each place: W3's height, how far W3.1 goes down to it.
  const outlineAt = (y, ...downs) => {
    const p = plan('c0', 'move_wall', false, false);
    p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
    for (const down of downs) p.applied(faceOf(p.floor(), 0, 'W3.1'), down);
    return p.floor().rooms.map(({ vertices }) => vertices.map((v) => [v.x, v.y]));
  };
  const close = (a, b) =>
    a.every(
      (room, i) =>
        room.length === b[i].length &&
        room.every(([x, y]) => b[i].some(([p, q]) => Math.hypot(x - p, y - q) < 3e-4))
    );
  for (const [y, x] of [
    [2.42, 3],
    [2.42, 2.8],
    [2.3, 3],
    [2.3, 2.8],
  ])
    for (const off of [-1.4e-4, -5e-6, 5e-6, 1.4e-4]) {
      const land = (y - sharedAt(x)) / SLANT;
      const on = Math.sign(land) * 0.2;
      const [there, direct] = [outlineAt(y, land + off, on), outlineAt(y, land + on)];
      assert.ok(close(there, direct), `W3 at ${y}, x ${x}, ${off} off: ${JSON.stringify(there)}`);
    }
  // W3 itself a hair off the corner.
  for (const off of [-1.4e-4, -5e-6, 5e-6, 1.4e-4])
    for (const down of [0.1, -0.1]) {
      const [there, direct] = [outlineAt(2.374565147 + off, down), outlineAt(2.374565147, down)];
      assert.ok(close(there, direct), `W3 ${off} off, W3.1 ${down}: ${JSON.stringify(there)}`);
    }
});

test('W3 and W3.1 keep their answers, and the step is the same wall’s on the way back', () => {
  for (const [policy, scoped] of POLICIES)
    for (const y of [2.6, 2.42, 2.39]) {
      const p = plan('c0', policy, scoped, true);
      const materials = () =>
        p
          .floor()
          .walls.filter((wall) => ['W3', 'W3.1'].includes(wall.autoLabel))
          .map((wall) => `${wall.autoLabel} ${wall.values?.material}`)
          .sort();
      p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
      const before = materials();
      assert.deepEqual(before, ['W3 W3 brick', 'W3.1 W3.1 concrete']);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.3);
      stands(p, y, 0.3, `${policy} ${y}`);
      assert.deepEqual(materials(), before, `${policy} ${y}, W3.1 down`);
      p.applied(faceOf(p.floor(), 1, 'W3.1'), 0.3);
      assert.deepEqual(materials(), before, `${policy} ${y}, back`);
    }
});
