import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, near, plan } from './helpers/example-rounds.js';

// A step stays where it stands when the wall beside it moves (chunk 6, unit B; decided 2026-12-21).
// A stretch covered by another wall's end between the shared wall and the step moves with the
// shared wall; the step itself, and the room's wall beyond it, don't move.

const outline = (p, room) => p.floor().rooms[room].vertices.map(({ x, y }) => ({ x, y }));
const shown = (points) => points.map(({ x, y }) => `(${+x.toFixed(3)},${+y.toFixed(3)})`).join(' ');
/** The outline without the vertices that lie straight on it (a station isn't a corner). */
const turns = (points) =>
  points.filter((point, index) => {
    const [a, b] = [points.at(index - 1), points[(index + 1) % points.length]];
    const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
    return Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y) > 1e-5;
  });
const same = (actual, expected, message) =>
  assert.ok(
    actual.length === expected.length && expected.every((q) => actual.some((p) => near(p, q))),
    `${message}: ${shown(actual)}, not ${shown(expected)}`
  );

// Each room's own wall in line with the shared one, dragged: in 0.3 m, its step stands at the shared
// wall's end; out 0.3 m and then in 0.6 m, or only out, 0.2 m past it (outside the other room's wall).
const STEPS = [
  { room: 0, label: 'W3', first: [-0.3], step: { x: 3, y: 2.7 }, line: 3, outward: 1 },
  { room: 0, label: 'W3', first: [0.3, -0.6], step: { x: 2.8, y: 2.7 }, line: 3, outward: 1 },
  { room: 0, label: 'W3', first: [0.3], step: { x: 2.8, y: 3.3 }, line: 3, outward: 1 },
  { room: 1, label: 'W5', first: [-0.3], step: { x: 5, y: 3.5 }, line: 3.2, outward: -1 },
  { room: 1, label: 'W5', first: [0.3, -0.6], step: { x: 5.2, y: 3.5 }, line: 3.2, outward: -1 },
  { room: 1, label: 'W5', first: [0.3], step: { x: 5.2, y: 2.9 }, line: 3.2, outward: -1 },
];

for (const answers of [false, true])
  for (const { room, label, first, step, line, outward } of STEPS)
    test(`${label}'s step (${first.join(', ')}) stays when the shared wall moves${answers ? ', answered' : ''}`, () => {
      for (const distance of [0.2, -0.2, 0.1, -0.1]) {
        const p = plan('square', 'move_wall', false, answers);
        for (const d of first) p.applied(faceOf(p.floor(), room, label), d);
        const before = turns(outline(p, room));
        assert.ok(
          before.some((v) => near(v, step)),
          `the step: ${shown(before)}`
        );
        p.applied(faceOf(p.floor(), room, 'W3.1'), distance);
        const moved = before.map((v) =>
          Math.abs(v.y - line) < 1e-6 ? { x: v.x, y: line + outward * distance } : v
        );
        same(turns(outline(p, room)), moved, `W3.1 ${distance}`);
        p.applied(faceOf(p.floor(), room, 'W3.1'), -distance);
        same(turns(outline(p, room)), before, `W3.1 ${distance} and back`);
      }
    });

test('on a slanted plan too: the room’s wall beyond the step does not move', () => {
  // c1: the shared wall is slanted and W3 straight, so W3's step stands on the straight stretch
  // past the bend where the shared wall ends.
  for (const [first, corners] of [
    [
      [0.3],
      [
        { x: 2.8, y: 3.3 },
        { x: 0, y: 3.3 },
      ],
    ],
    [
      [0.3, -0.6],
      [
        { x: 2.8, y: 2.7 },
        { x: 0, y: 2.7 },
      ],
    ],
  ])
    for (const answers of [false, true]) {
      const p = plan('c1', 'move_wall', false, answers);
      for (const d of first) p.applied(faceOf(p.floor(), 0, 'W3'), d);
      const told = `W3 ${first.join(', ')}${answers ? ', answered' : ''}`;
      for (const distance of [-0.2, 0.2]) {
        p.applied(faceOf(p.floor(), 0, 'W3.1'), distance);
        const after = turns(outline(p, 0));
        for (const corner of corners)
          assert.ok(
            after.some((v) => near(v, corner)),
            `${told}, W3.1 ${distance}: ${shown(after)}`
          );
      }
    }
});

test('Room 2’s step beside the slanted shared wall stays', () => {
  for (const distance of [0.2, -0.2]) {
    const p = plan('c1', 'move_wall', false, false);
    p.applied(faceOf(p.floor(), 1, 'W5'), 0.3);
    const before = turns(outline(p, 1));
    const foot = { x: 5.2, y: 2.634 };
    const step = before.find((v) => Math.hypot(v.x - foot.x, v.y - foot.y) < 1e-3);
    assert.ok(step, shown(before));
    p.applied(faceOf(p.floor(), 1, 'W3.1'), distance);
    const after = turns(outline(p, 1));
    assert.ok(
      after.some((v) => near(v, step)),
      `W3.1 ${distance}: ${shown(after)}`
    );
    p.applied(faceOf(p.floor(), 1, 'W3.1'), -distance);
    same(turns(outline(p, 1)), before, `W3.1 ${distance} and back`);
  }
});

test('a step leaning on the slant stays, and clear of the other room’s wall', () => {
  // c0: the shared wall slants the other way, so the step of Room 2's W5 (0.3 m into the Bedroom's
  // side) leans over the end of the Bedroom's right wall W2 (x 5 to 5.2). Into the Bedroom the step
  // stays and comes back; into Room 2 that wall gets longer, and the step moves only to clear it.
  for (const room of [0, 1])
    for (const distance of [0.1, 0.2]) {
      const p = plan('c0', 'move_wall', false, false);
      p.applied(faceOf(p.floor(), 1, 'W5'), 0.3);
      const before = turns(outline(p, 1));
      const into = room === 0 ? -distance : distance;
      p.applied(faceOf(p.floor(), room, 'W3.1'), into);
      const step = before.find((v) => v.x > 5.21 && v.x < 5.3);
      assert.ok(step, shown(before));
      const after = turns(outline(p, 1));
      assert.ok(
        after.some((v) => near(v, step)),
        `W3.1 ${into}: ${shown(after)}`
      );
      p.applied(faceOf(p.floor(), room, 'W3.1'), -into);
      same(turns(outline(p, 1)), before, `W3.1 ${into} and back`);
      p.applied(faceOf(p.floor(), room, 'W3.1'), -into);
      const inside = outline(p, 1).filter((v) => v.x > 5 + 1e-4 && v.x < 5.2 - 1e-4 && v.y < 3.6);
      assert.deepEqual(inside, [], `W3.1 ${-into}: inside W2`);
    }
});

test('the step stays under the default policy too, where the shared wall gets thicker', () => {
  // `widen` (what the canvas uses): dragged into its own room, only that room's side moves.
  for (const [name, first] of [
    ['square', [0.4, -0.8]],
    ['c1', [0.4]],
  ]) {
    const p = plan(name, 'widen', true, false);
    // Each drag in an entry of its own: in one entry, W3 dragged back past its start steps at the
    // shared wall's end, as a direct drag does (past-start.test.js), not 0.2 m past it.
    for (const d of first) {
      p.applied(faceOf(p.floor(), 0, 'W3'), d);
      assert.equal(p.session.acceptScope('entry').status, 'accepted');
      assert.equal(p.session.beginScope({ id: 'entry' }).status, 'opened');
    }
    const y = 3 + first.reduce((sum, d) => sum + d, 0);
    p.applied(faceOf(p.floor(), 0, 'W3.1'), -0.2);
    const after = turns(outline(p, 0));
    for (const corner of [
      { x: 2.8, y },
      { x: 0, y },
    ])
      assert.ok(
        after.some((v) => near(v, corner)),
        `${name}: ${shown(after)}`
      );
  }
});
